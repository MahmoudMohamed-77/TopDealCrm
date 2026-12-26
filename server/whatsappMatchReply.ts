/**
 * WhatsApp matching replies: a client request (free text) from an allowed number → best units from the Mother sheet.
 * Units come from the guest catalog (allow-listed columns, no owner data), cached for 5 minutes.
 * Allowed senders: WHATSAPP_MATCH_PHONES (comma-separated, any format; matched on the last 10 digits).
 */
import { readGuestCatalogWorkbook } from './workbookAccess.js';
import { parseMasterMotherWorkbook } from '../src/services/masterMotherImporter.js';
import { runWhatsAppMatchingBot } from './whatsappMatchBot.js';

const last10 = (p: string) => String(p || '').replace(/\D/g, '').slice(-10);

export function isMatchPhone(senderPhone: string): boolean {
  const s = last10(senderPhone);
  if (!s) return false;
  return (process.env.WHATSAPP_MATCH_PHONES || '')
    .split(',')
    .map(last10)
    .some((p) => p && p === s);
}

let cache: { at: number; units: Array<Record<string, unknown>> } | null = null;
const TTL_MS = 5 * 60_000;

async function catalogUnits() {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.units;
  try {
    const wb = await readGuestCatalogWorkbook();
    const units = parseMasterMotherWorkbook(wb).units.map((u, i) => ({ ...u, id: i + 1 }));
    cache = { at: Date.now(), units };
    return units;
  } catch (err) {
    if (cache) return cache.units; // stale beats nothing (e.g. 429)
    throw err;
  }
}

/** Reply text for a matching request, or null when the message is too short to be a request. */
export async function matchReplyFor(text: string): Promise<string | null> {
  const msg = String(text || '').trim();
  if (msg.length < 4) return null;
  const units = await catalogUnits();
  const result = await runWhatsAppMatchingBot({
    message: msg,
    weights: { price: 40, location: 35, rooms: 25 },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    units: units as any,
    use_ai: true,
  });
  if (!result.matches?.length) {
    return '🔎 مفيش وحدات مطابقة للطلب ده دلوقتي. جرّب تكتب المنطقة والميزانية وعدد الغرف (مثال: شقة 3 غرف الحي الأول 4 مليون).';
  }
  return result.whatsapp_reply_text;
}
