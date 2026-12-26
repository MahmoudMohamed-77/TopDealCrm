import { parseCsvToGrid } from '../src/utils/adminMotherCsvParser.js';
import { isServiceAccountConfigured, readWorkbookWithServiceAccount } from './googleServiceAccount.js';

const SHEET_FETCH_TIMEOUT_MS = 15_000;

export interface PublicSheetTabData {
  title: string;
  rows: string[][];
}

export interface PublicWorkbookResponse {
  spreadsheetId: string;
  spreadsheetTitle: string;
  locale: string;
  tabs: PublicSheetTabData[];
  fetchedAt: string;
  /** Mother DB only: cells coloured as duplicate (pink) / error (red) by the sheet itself */
  cellFlags?: Array<{ title: string; cells: Array<{ row: number; col: number; kind: 'dup' | 'err' }> }>;
}

export class PublicSheetHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function extractGoogleSpreadsheetId(raw: string): {
  spreadsheetId: string | null;
  gid: string | null;
  isPublishedWeb: boolean;
} {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { spreadsheetId: null, gid: null, isPublishedWeb: false };
  const gidMatch = trimmed.match(/[?&#]gid=(\d+)/i);
  const gid = gidMatch ? gidMatch[1] : null;
  const pubMatch = trimmed.match(/\/spreadsheets\/d\/e\/(2PACX-[a-zA-Z0-9-_]{20,160})/);
  if (pubMatch) {
    return { spreadsheetId: pubMatch[1], gid, isPublishedWeb: true };
  }
  if (/^2PACX-[a-zA-Z0-9-_]{20,160}$/.test(trimmed)) {
    return { spreadsheetId: trimmed, gid, isPublishedWeb: true };
  }
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,120})/);
  if (urlMatch) {
    return { spreadsheetId: urlMatch[1], gid, isPublishedWeb: false };
  }
  if (/^[a-zA-Z0-9-_]{20,120}$/.test(trimmed)) {
    return { spreadsheetId: trimmed, gid, isPublishedWeb: false };
  }
  return { spreadsheetId: null, gid: null, isPublishedWeb: false };
}

function decodeJsStringLiteral(raw: string): string {
  return raw
    .replace(/\\x([0-9A-Fa-f]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u([0-9A-Fa-f]{4})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\');
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractTabsFromHtmlView(
  html: string,
  fallbackGid: string | null
): Array<{ title: string; gid: string }> {
  const tabs: Array<{ title: string; gid: string }> = [];
  const seenGids = new Set<string>();

  // Pattern 1: Google htmlview script pushes items.push({name: "...", ..., gid: "..."})
  const pushRegex = /items\.push\(\s*\{[^}]*?name\s*:\s*"((?:\\.|[^"\\])*)"[^}]*?gid\s*:\s*"(\d+)"/g;
  let m: RegExpExecArray | null;
  while ((m = pushRegex.exec(html)) !== null) {
    const title = decodeJsStringLiteral(m[1]).trim();
    const gid = m[2];
    if (title && gid && !seenGids.has(gid)) {
      seenGids.add(gid);
      tabs.push({ title, gid });
    }
  }

  // Pattern 2: sheet-menu <li><a href="#gid=...">Title</a></li>
  if (tabs.length === 0) {
    const menuRegex = /id="sheet-button-(\d+)"[^>]*>.*?<a[^>]*>([\s\S]*?)<\/a>/gi;
    while ((m = menuRegex.exec(html)) !== null) {
      const gid = m[1];
      const title = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '')).trim();
      if (title && gid && !seenGids.has(gid)) {
        seenGids.add(gid);
        tabs.push({ title, gid });
      }
    }
  }

  if (tabs.length === 0) {
    tabs.push({ title: 'Dashboard', gid: fallbackGid || '0' });
  }

  return tabs.slice(0, 30);
}

export async function fetchPublicGoogleWorkbook(
  urlOrId: string,
  opts: { allowServiceAccount?: boolean } = {}
): Promise<PublicWorkbookResponse> {
  const { spreadsheetId, gid: fallbackGid, isPublishedWeb } = extractGoogleSpreadsheetId(urlOrId);
  if (!spreadsheetId) {
    throw new PublicSheetHttpError(
      400,
      'رابط Google Sheet غير صالح. تأكد من نسخ الرابط الكامل لجدول البيانات.'
    );
  }

  // 1) Service account (reads PRIVATE sheets shared with it — no user login needed).
  let serviceAccountError: string | null = null;
  // Only for verified staff requests — never for anonymous callers.
  if (opts.allowServiceAccount && !isPublishedWeb && isServiceAccountConfigured()) {
    try {
      return await readWorkbookWithServiceAccount(spreadsheetId);
    } catch (err) {
      serviceAccountError = err instanceof Error ? err.message : String(err);
    }
  }
  try {
    return await fetchViaPublicLink(spreadsheetId, fallbackGid, isPublishedWeb);
  } catch (err) {
    // Prefer the clearer service-account message (e.g. "share it with ... as Editor").
    if (serviceAccountError && err instanceof PublicSheetHttpError) {
      throw new PublicSheetHttpError(err.status, serviceAccountError);
    }
    throw err;
  }
}

/** 2) Zero-login fallback for sheets shared as "Anyone with the link". */
async function fetchViaPublicLink(
  spreadsheetId: string,
  fallbackGid: string | null,
  isPublishedWeb: boolean
): Promise<PublicWorkbookResponse> {

  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
  };

  const viewUrl = isPublishedWeb
    ? `https://docs.google.com/spreadsheets/d/e/${encodeURIComponent(spreadsheetId)}/pubhtml`
    : `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/htmlview`;

  const htmlRes = await fetch(viewUrl, {
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(SHEET_FETCH_TIMEOUT_MS),
  });

  if (
    htmlRes.url.includes('accounts.google.com') ||
    htmlRes.status === 401 ||
    htmlRes.status === 403
  ) {
    throw new PublicSheetHttpError(
      403,
      'هذا الشيت خاص ولا يسمح بالقراءة بدون تسجيل دخول. افتح الشيت في Google Sheets ← Share ← غيّر General access إلى Anyone with the link (Viewer)، أو أضف النطاق في Firebase Authorized Domains.'
    );
  }

  if (htmlRes.status === 404) {
    throw new PublicSheetHttpError(404, 'لم يتم العثور على جدول البيانات في Google Sheets.');
  }

  if (!htmlRes.ok) {
    throw new PublicSheetHttpError(
      502,
      `تعذر الاتصال بـ Google Sheets لقراءة التبويبات (${htmlRes.status}).`
    );
  }

  const html = await htmlRes.text();
  if (html.includes('accounts.google.com/ServiceLogin') || html.includes('Sign in - Google Accounts')) {
    throw new PublicSheetHttpError(
      403,
      'هذا الشيت مقفول بصلاحيات خاصة. اجعل مشاركته "Anyone with the link → Viewer" أو سجّل الدخول بحساب Google بعد إضافة النطاق في Firebase.'
    );
  }

  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : 'Master Data Center';
  const spreadsheetTitle = rawTitle.replace(/\s*[-–|]\s*Google\s+(?:Sheets|جداول بيانات).*$/i, '').trim() || 'Master Data Center';

  const tabRefs = extractTabsFromHtmlView(html, fallbackGid);

  // Fetch a CSV URL and return its grid, or null if Google refused / returned HTML.
  const fetchCsvGrid = async (csvUrl: string): Promise<string[][] | null> => {
    const csvRes = await fetch(csvUrl, {
      headers,
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(SHEET_FETCH_TIMEOUT_MS),
    });
    if (!csvRes.ok || csvRes.url.includes('accounts.google.com')) return null;
    const csvText = await csvRes.text();
    const head = csvText.trimStart();
    if (head.startsWith('<!DOCTYPE') || head.startsWith('<html')) return null;
    return parseCsvToGrid(csvText);
  };

  // Cache-buster so Google never hands back a stale CSV between 60s polls.
  const bust = `&_ts=${Date.now()}`;

  const tabResults = await Promise.allSettled(
    tabRefs.map(async (tab): Promise<PublicSheetTabData> => {
      const gid = encodeURIComponent(tab.gid);
      const id = encodeURIComponent(spreadsheetId);
      if (isPublishedWeb) {
        const rows = await fetchCsvGrid(
          `https://docs.google.com/spreadsheets/d/e/${id}/pub?gid=${gid}&single=true&output=csv${bust}`
        );
        return { title: tab.title, rows: rows ?? [] };
      }
      // Prefer /export: it returns the exact displayed cell values. The gviz endpoint
      // infers a single type per column and blanks "minority" cells (e.g. a text note in
      // a numeric column) and can merge header rows — which made counts drift from the sheet.
      const exported = await fetchCsvGrid(
        `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}${bust}`
      );
      if (exported) return { title: tab.title, rows: exported };
      const viaGviz = await fetchCsvGrid(
        `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=0&gid=${gid}${bust}`
      );
      return { title: tab.title, rows: viaGviz ?? [] };
    })
  );

  const tabs: PublicSheetTabData[] = tabResults
    .filter((r): r is PromiseFulfilledResult<PublicSheetTabData> => r.status === 'fulfilled')
    .map((r) => r.value);

  if (tabs.length === 0 || tabs.every((t) => t.rows.length === 0)) {
    throw new PublicSheetHttpError(
      403,
      'تعذر استخراج بيانات الصفوف من الشيت. تأكد أن الشيت مضبوط على "Anyone with the link → Viewer" أو سجّل الدخول بـ Google.'
    );
  }

  return {
    spreadsheetId,
    spreadsheetTitle,
    locale: 'en_US',
    tabs,
    fetchedAt: new Date().toISOString(),
  };
}
