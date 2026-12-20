import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { IncomingHttpHeaders } from 'http';

export type WebhookSourceType = 'master' | 'farah' | 'abdo' | 'sales_rep' | 'form';

export interface WebhookWorkbookTab {
  title: string;
  rows: string[][];
}

export interface WebhookWorkbookSnapshot {
  source_type: WebhookSourceType;
  key: string;
  spreadsheetId: string;
  spreadsheetTitle: string;
  salesEmail?: string;
  salesName?: string;
  locale: string;
  tabs: WebhookWorkbookTab[];
  fetchedAt: string;
  seq: number;
}

export interface WebhookSheetEvent {
  seq: number;
  receivedAt: string;
  source_type: WebhookSourceType;
  spreadsheet_id?: string;
  spreadsheet_title?: string;
  tab_title?: string;
  sales_email?: string;
  sales_name?: string;
  event_type: 'workbook_snapshot' | 'row_edit' | 'form_submit' | 'batch_rows';
  rows: Record<string, string>[];
}

const MAX_EVENTS = 300;
const MAX_TABS_PER_WORKBOOK = 35;
const MAX_ROWS_PER_TAB = 6000;
const MAX_COLS_PER_ROW = 50;
const PERSIST_STATE_PATH = path.join(os.tmpdir(), 'topdeal_sheets_webhook_state.json');

let stateLoaded = false;
let eventSeq = 0;
let lastUpdatedAt: string | null = null;
const workbookSnapshots = new Map<string, WebhookWorkbookSnapshot>();
const recentEvents: WebhookSheetEvent[] = [];

function ensureStateLoaded() {
  if (stateLoaded) return;
  stateLoaded = true;
  try {
    if (!fs.existsSync(PERSIST_STATE_PATH)) return;
    const raw = fs.readFileSync(PERSIST_STATE_PATH, 'utf8');
    if (!raw) return;
    const parsed = JSON.parse(raw) as {
      eventSeq?: number;
      lastUpdatedAt?: string | null;
      workbooks?: Array<[string, WebhookWorkbookSnapshot]>;
      events?: WebhookSheetEvent[];
    };
    if (typeof parsed.eventSeq === 'number' && Number.isFinite(parsed.eventSeq)) {
      eventSeq = parsed.eventSeq;
    }
    if (typeof parsed.lastUpdatedAt === 'string' || parsed.lastUpdatedAt === null) {
      lastUpdatedAt = parsed.lastUpdatedAt;
    }
    if (Array.isArray(parsed.workbooks)) {
      for (const entry of parsed.workbooks) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && entry[1]) {
          workbookSnapshots.set(entry[0], entry[1]);
        }
      }
    }
    if (Array.isArray(parsed.events)) {
      recentEvents.push(...parsed.events.slice(-MAX_EVENTS));
    }
  } catch {
    // Ignore corrupted or inaccessible tmp state
  }
}

function persistState() {
  try {
    const tmpWritePath = `${PERSIST_STATE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(
      tmpWritePath,
      JSON.stringify({
        eventSeq,
        lastUpdatedAt,
        workbooks: Array.from(workbookSnapshots.entries()),
        events: recentEvents.slice(-MAX_EVENTS),
      }),
      'utf8'
    );
    fs.renameSync(tmpWritePath, PERSIST_STATE_PATH);
  } catch {
    // Ignore non-writable tmp environments
  }
}

function clampText(val: unknown, maxLen = 500): string {
  const s = String(val ?? '').trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifySheetsWebhookSecret(headers: IncomingHttpHeaders): {
  ok: boolean;
  status?: number;
  error?: string;
} {
  const expected = (process.env.SHEETS_WEBHOOK_SECRET || '').trim();
  if (!expected) {
    return { ok: true };
  }
  const headerSecret = clampText(headers['x-webhook-secret'], 256);
  const authHeader = clampText(headers.authorization, 300);
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const candidate = headerSecret || bearer;
  if (!candidate || !timingSafeMatch(candidate, expected)) {
    return {
      ok: false,
      status: 401,
      error: 'غير مصرح: رمز SHEETS_WEBHOOK_SECRET غير صحيح أو مفقود.',
    };
  }
  return { ok: true };
}

function sanitizeRowGrid(rawRows: unknown): string[][] {
  if (!Array.isArray(rawRows)) return [];
  const out: string[][] = [];
  const rowCap = Math.min(rawRows.length, MAX_ROWS_PER_TAB);
  for (let r = 0; r < rowCap; r++) {
    const rawRow = rawRows[r];
    if (!Array.isArray(rawRow)) continue;
    const colCap = Math.min(rawRow.length, MAX_COLS_PER_ROW);
    const cleanedRow: string[] = [];
    for (let c = 0; c < colCap; c++) {
      cleanedRow.push(clampText(rawRow[c], 400));
    }
    out.push(cleanedRow);
  }
  return out;
}

function sanitizeRecordRows(rawRows: unknown): Record<string, string>[] {
  if (!Array.isArray(rawRows)) return [];
  const out: Record<string, string>[] = [];
  const cap = Math.min(rawRows.length, 500);
  for (let i = 0; i < cap; i++) {
    const item = rawRows[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const cleanObj: Record<string, string> = {};
    const entries = Object.entries(item as Record<string, unknown>).slice(0, MAX_COLS_PER_ROW);
    for (const [k, v] of entries) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const cleanKey = clampText(k, 80);
      if (!cleanKey) continue;
      cleanObj[cleanKey] = clampText(v, 500);
    }
    if (Object.keys(cleanObj).length > 0) {
      out.push(cleanObj);
    }
  }
  return out;
}

function normalizeSourceType(raw: unknown): WebhookSourceType {
  const s = clampText(raw, 40).toLowerCase();
  if (s === 'master' || s === 'dashboard') return 'master';
  if (s === 'farah') return 'farah';
  if (s === 'abdo') return 'abdo';
  if (s === 'form') return 'form';
  return 'sales_rep';
}

export function ingestSheetsWebhookPayload(body: unknown): {
  seq: number;
  receivedAt: string;
  source_type: WebhookSourceType;
  tabsCount: number;
  eventsAdded: number;
} {
  ensureStateLoaded();
  const payload =
    body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};

  const sourceType = normalizeSourceType(payload.source_type ?? payload.sourceType);
  const spreadsheetId =
    clampText(payload.spreadsheet_id ?? payload.spreadsheetId, 160) || `webhook_${sourceType}`;
  const spreadsheetTitle =
    clampText(payload.spreadsheet_title ?? payload.spreadsheetTitle, 160) ||
    (sourceType === 'master'
      ? 'Master Data Center'
      : sourceType === 'farah'
        ? 'Farah_lead_report'
        : sourceType === 'abdo'
          ? 'abdo-lead-report'
          : 'تقرير السيلز');
  const salesEmail = clampText(payload.sales_email ?? payload.salesEmail, 140).toLowerCase();
  const salesName = clampText(payload.sales_name ?? payload.salesName, 120);
  const tabTitle = clampText(payload.tab_title ?? payload.tabTitle, 100);

  const nowIso = new Date().toISOString();
  eventSeq += 1;
  lastUpdatedAt = nowIso;

  let tabsCount = 0;
  if (Array.isArray(payload.tabs) && payload.tabs.length > 0) {
    const cleanTabs: WebhookWorkbookTab[] = [];
    for (const rawTab of payload.tabs.slice(0, MAX_TABS_PER_WORKBOOK)) {
      if (!rawTab || typeof rawTab !== 'object') continue;
      const tObj = rawTab as Record<string, unknown>;
      const title = clampText(tObj.title ?? tObj.name, 100) || `Tab ${cleanTabs.length + 1}`;
      const rows = sanitizeRowGrid(tObj.rows);
      cleanTabs.push({ title, rows });
    }
    if (cleanTabs.length > 0) {
      tabsCount = cleanTabs.length;
      const snapKey =
        sourceType === 'sales_rep'
          ? `sales_rep:${salesEmail || salesName || spreadsheetId}`
          : sourceType;
      workbookSnapshots.set(snapKey, {
        source_type: sourceType,
        key: snapKey,
        spreadsheetId,
        spreadsheetTitle,
        salesEmail: salesEmail || undefined,
        salesName: salesName || undefined,
        locale: 'en_US',
        tabs: cleanTabs,
        fetchedAt: nowIso,
        seq: eventSeq,
      });
    }
  }

  let eventsAdded = 0;
  const recordRows = sanitizeRecordRows(payload.rows);
  const singleRow =
    payload.row && typeof payload.row === 'object' && !Array.isArray(payload.row)
      ? sanitizeRecordRows([payload.row])
      : [];
  const combinedRows = recordRows.length > 0 ? recordRows : singleRow;

  const rawEventType = clampText(payload.event_type ?? payload.eventType, 40).toLowerCase();
  const eventType: WebhookSheetEvent['event_type'] =
    rawEventType === 'form_submit'
      ? 'form_submit'
      : rawEventType === 'row_edit'
        ? 'row_edit'
        : tabsCount > 0 && combinedRows.length === 0
          ? 'workbook_snapshot'
          : 'batch_rows';

  const ev: WebhookSheetEvent = {
    seq: eventSeq,
    receivedAt: nowIso,
    source_type: sourceType,
    spreadsheet_id: spreadsheetId,
    spreadsheet_title: spreadsheetTitle,
    tab_title: tabTitle || undefined,
    sales_email: salesEmail || undefined,
    sales_name: salesName || undefined,
    event_type: eventType,
    rows: combinedRows,
  };
  recentEvents.push(ev);
  if (recentEvents.length > MAX_EVENTS) {
    recentEvents.splice(0, recentEvents.length - MAX_EVENTS);
  }
  eventsAdded = 1;
  persistState();

  return {
    seq: eventSeq,
    receivedAt: nowIso,
    source_type: sourceType,
    tabsCount,
    eventsAdded,
  };
}

export function getSheetsWebhookSnapshot(sinceSeqRaw?: string) {
  ensureStateLoaded();
  const sinceSeq = Number(sinceSeqRaw);
  const validSince = Number.isFinite(sinceSeq) && sinceSeq > 0 ? sinceSeq : 0;

  const master = workbookSnapshots.get('master') || null;
  const farah = workbookSnapshots.get('farah') || null;
  const abdo = workbookSnapshots.get('abdo') || null;
  const salesReps = Array.from(workbookSnapshots.values()).filter(
    (s) => s.source_type === 'sales_rep'
  );

  const filteredEvents =
    validSince > 0 ? recentEvents.filter((e) => e.seq > validSince) : recentEvents.slice(-50);

  return {
    seq: eventSeq,
    lastUpdatedAt,
    secretRequired: Boolean((process.env.SHEETS_WEBHOOK_SECRET || '').trim()),
    workbooks: {
      master: master && master.seq > validSince ? master : validSince === 0 ? master : null,
      farah: farah && farah.seq > validSince ? farah : validSince === 0 ? farah : null,
      abdo: abdo && abdo.seq > validSince ? abdo : validSince === 0 ? abdo : null,
      salesReps: salesReps.filter((s) => (validSince === 0 ? true : s.seq > validSince)),
    },
    events: filteredEvents,
  };
}
