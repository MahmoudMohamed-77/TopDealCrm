/**
 * Runs the data bot on the company WhatsApp number through Baileys (WhatsApp Web protocol, no Meta account).
 *  - First start: a QR code is printed in the server terminal → on the bot phone: WhatsApp → Linked devices → Link a device.
 *  - The session is kept in .wa-session/ (gitignored) so later restarts reconnect without a QR.
 *  - Only unit-template messages (with "🆔 Code: …") from private chats get a reply; everything else is ignored,
 *    so normal chats on that number are left alone.
 * Needs a long-running Node process (npm run dev / a VPS) — it cannot run on Vercel serverless functions.
 */
import fs from 'node:fs';
import path from 'node:path';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  isJidBroadcast,
  isJidGroup,
  isLidUser,
  useMultiFileAuthState,
  type WAMessage,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { handleDataBotMessage } from './whatsappDataBot.js';
import { isMatchPhone, matchReplyFor } from './whatsappMatchReply.js';

const SESSION_DIR = path.resolve(process.cwd(), '.wa-session');

export interface BaileysBotStatus {
  state: 'off' | 'connecting' | 'qr' | 'open' | 'logged_out';
  qr: string | null;
  me: string | null;
  handled: number;
  lastError: string | null;
}
const status: BaileysBotStatus = { state: 'off', qr: null, me: null, handled: 0, lastError: null };
export const getBaileysBotStatus = (): BaileysBotStatus => ({ ...status });

function messageText(msg: WAMessage): string {
  const m = msg.message;
  if (!m) return '';
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    m.ephemeralMessage?.message?.extendedTextMessage?.text ||
    m.ephemeralMessage?.message?.conversation ||
    ''
  );
}

let started = false;

export async function startBaileysDataBot(): Promise<void> {
  if (started) return;
  started = true;
  const dryRun = process.env.WHATSAPP_BOT_DRY_RUN === '1';
  const logger = pino({ level: process.env.WHATSAPP_BOT_LOG || 'warn' });

  const connect = async (): Promise<void> => {
    status.state = 'connecting';
    const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
    const sock = makeWASocket({
      auth: state,
      logger,
      browser: Browsers.ubuntu('TopDeal Data Bot'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      ...(version ? { version } : {}),
    });
    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (u) => {
      if (u.qr) {
        status.state = 'qr';
        status.qr = u.qr;
        console.log('\n[WhatsApp bot] امسح الـ QR من موبايل رقم البوت: واتساب → الأجهزة المرتبطة → ربط جهاز\n');
        qrcode.generate(u.qr, { small: true });
      }
      if (u.connection === 'open') {
        status.state = 'open';
        status.qr = null;
        status.lastError = null;
        status.me = sock.user?.id?.split(':')[0]?.split('@')[0] || null;
        console.log(`[WhatsApp bot] متصل على ${status.me}${dryRun ? ' (وضع التجربة — مش هيكتب في الشيت)' : ''}`);
      }
      if (u.connection === 'close') {
        const code = (u.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        status.lastError = u.lastDisconnect?.error?.message || null;
        if (code === DisconnectReason.loggedOut) {
          // Unlinked from the phone: drop the old session and show a fresh QR.
          status.state = 'logged_out';
          console.warn('[WhatsApp bot] الجهاز اتفصل من الموبايل — هيظهر QR جديد.');
          fs.rmSync(SESSION_DIR, { recursive: true, force: true });
          setTimeout(() => void connect(), 3_000);
        } else if (code === DisconnectReason.connectionReplaced) {
          status.state = 'off';
          console.warn('[WhatsApp bot] نسخة تانية من البوت فتحت بنفس الجلسة — النسخة دي وقفت.');
        } else {
          status.state = 'connecting';
          setTimeout(() => void connect(), 5_000);
        }
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        try {
          const jid = msg.key.remoteJid || '';
          if (msg.key.fromMe || !jid || isJidGroup(jid) || isJidBroadcast(jid)) continue;
          const text = messageText(msg);
          if (!text) continue;

          // Newer chats arrive with a privacy id (@lid) instead of the phone number.
          let phoneJid = jid;
          if (isLidUser(jid)) {
            phoneJid =
              msg.key.remoteJidAlt ||
              (await sock.signalRepository.lidMapping.getPNForLID(jid).catch(() => null)) ||
              jid;
          }
          const senderPhone = phoneJid.split('@')[0].split(':')[0];

          const result = await handleDataBotMessage({ text, senderPhone, dryRun });
          if (!result) {
            // Not a unit template: allowed numbers get a matching reply for their client request.
            if (isMatchPhone(senderPhone)) {
              const reply = await matchReplyFor(text).catch((err) => `❌ مقدرتش أعمل مطابقة دلوقتي: ${err instanceof Error ? err.message : String(err)}`);
              if (reply) {
                status.handled += 1;
                console.log(`[WhatsApp bot] ${senderPhone}: matching — ${reply.split('\n')[0]}`);
                await sock.sendMessage(jid, { text: reply }, { quoted: msg });
              }
            }
            continue;
          }
          status.handled += 1;
          console.log(`[WhatsApp bot] ${senderPhone}: ${result.ok ? 'OK' : 'refused'} — ${result.reply.split('\n')[0]}`);
          await sock.sendMessage(jid, { text: result.reply }, { quoted: msg });
        } catch (err) {
          console.error('[WhatsApp bot] message error:', err);
        }
      }
    });
  };

  await connect();
}
