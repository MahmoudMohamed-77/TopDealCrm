import { parseCsvToGrid } from '../src/utils/adminMotherCsvParser.ts';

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
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,120})/);
  if (urlMatch) {
    return { spreadsheetId: urlMatch[1], gid, isPublishedWeb: false };
  }
  if (/^2PACX-[a-zA-Z0-9-_]{20,160}$/.test(trimmed)) {
    return { spreadsheetId: trimmed, gid, isPublishedWeb: true };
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

  // Pattern 1: Google htmlview / pubhtml script pushes items.push({name: "...", ..., gid: "..."})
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

async function fetchWithTimeout(url: string, headers: Record<string, string>, timeoutMs = 15000) {
  return fetch(url, {
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function fetchPublicGoogleWorkbook(
  urlOrId: string
): Promise<PublicWorkbookResponse> {
  const { spreadsheetId, gid: fallbackGid, isPublishedWeb } = extractGoogleSpreadsheetId(urlOrId);
  if (!spreadsheetId) {
    throw new PublicSheetHttpError(
      400,
      'رابط Google Sheet غير صالح. تأكد من نسخ الرابط الكامل لجدول البيانات.'
    );
  }

  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
  };

  const fetchTabCsv = async (gid: string): Promise<string[][]> => {
    const candidates = isPublishedWeb
      ? [
          `https://docs.google.com/spreadsheets/d/e/${encodeURIComponent(
            spreadsheetId
          )}/pub?gid=${encodeURIComponent(gid)}&single=true&output=csv`,
          `https://docs.google.com/spreadsheets/d/e/${encodeURIComponent(
            spreadsheetId
          )}/pub?output=csv`,
        ]
      : [
          `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
            spreadsheetId
          )}/gviz/tq?tqx=out:csv&gid=${encodeURIComponent(gid)}`,
          `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
            spreadsheetId
          )}/export?format=csv&gid=${encodeURIComponent(gid)}`,
        ];

    for (const csvUrl of candidates) {
      try {
        const csvRes = await fetchWithTimeout(csvUrl, headers);
        if (!csvRes.ok || csvRes.url.includes('accounts.google.com')) continue;
        const csvText = await csvRes.text();
        const trimmed = csvText.trimStart();
        if (!trimmed || trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html')) continue;
        const parsed = parseCsvToGrid(csvText);
        if (parsed.length > 0) return parsed;
      } catch {
        // Try next export URL
      }
    }
    return [];
  };

  const htmlViewUrl = isPublishedWeb
    ? `https://docs.google.com/spreadsheets/d/e/${encodeURIComponent(spreadsheetId)}/pubhtml`
    : `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/htmlview`;

  const htmlRes = await fetchWithTimeout(htmlViewUrl, headers);

  if (
    htmlRes.url.includes('accounts.google.com') ||
    htmlRes.status === 401 ||
    htmlRes.status === 403
  ) {
    throw new PublicSheetHttpError(
      403,
      'هذا الشيت خاص ولا يسمح بالقراءة بدون تسجيل دخول. افتح الشيت في Google Sheets ← Share ← غيّر General access إلى Anyone with the link (Viewer)، أو سجّل الدخول بحساب Google.'
    );
  }

  if (htmlRes.status === 404) {
    throw new PublicSheetHttpError(
      404,
      'لم يتم العثور على جدول البيانات في Google Sheets (الرابط غير موجود أو محذوف).'
    );
  }

  if (!htmlRes.ok) {
    const fallbackRows = await fetchTabCsv(fallbackGid || '0');
    if (fallbackRows.length > 0) {
      return {
        spreadsheetId,
        spreadsheetTitle: 'Google Sheet',
        locale: 'en_US',
        tabs: [{ title: 'Sheet1', rows: fallbackRows }],
        fetchedAt: new Date().toISOString(),
      };
    }
    throw new PublicSheetHttpError(
      502,
      `تعذر الاتصال بـ Google Sheets لقراءة التبويبات (${htmlRes.status}).`
    );
  }

  const html = await htmlRes.text();
  if (html.includes('accounts.google.com/ServiceLogin') || html.includes('Sign in - Google Accounts')) {
    throw new PublicSheetHttpError(
      403,
      'هذا الشيت مقفول بصلاحيات خاصة. اجعل مشاركته "Anyone with the link → Viewer" أو سجّل الدخول بحساب Google.'
    );
  }

  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : 'Master Data Center';
  const spreadsheetTitle =
    rawTitle.replace(/\s*[-–|]\s*Google\s+(?:Sheets|جداول بيانات).*$/i, '').trim() ||
    'Master Data Center';

  const tabRefs = extractTabsFromHtmlView(html, fallbackGid);

  const tabResults = await Promise.allSettled(
    tabRefs.map(async (tab): Promise<PublicSheetTabData> => ({
      title: tab.title,
      rows: await fetchTabCsv(tab.gid),
    }))
  );

  const tabs: PublicSheetTabData[] = tabResults
    .filter((r): r is PromiseFulfilledResult<PublicSheetTabData> => r.status === 'fulfilled')
    .map((r) => r.value);

  if (tabs.length === 0 || tabs.every((t) => t.rows.length === 0)) {
    throw new PublicSheetHttpError(
      403,
      'تعذر استخراج بيانات الصفوف من الشيت. تأكد أن الشيت مضبوط على "Anyone with the link → Viewer" أو سجّل الدخول بحساب Google.'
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
