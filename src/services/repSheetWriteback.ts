/**
 * Browser side of "the sheet is the database": every lead / inspection entered in the CRM is
 * appended to the rep's own report Google Sheet through the server (service account).
 */
import { REP_REPORT_SHEETS } from '../data/repReportSheets';
import { auth } from './firebaseClient';

export type RepSheetWriteResult = { ok: true; tab: string } | { ok: false; error: string };

export async function appendEntryToRepSheet(
  kind: 'inspection' | 'lead',
  salesEmail: string,
  data: Record<string, string | number>
): Promise<RepSheetWriteResult> {
  const rep = REP_REPORT_SHEETS.find(
    (r) => r.sales_email.toLowerCase() === salesEmail.trim().toLowerCase()
  );
  if (!rep) return { ok: false, error: 'لا يوجد ريبورت شيت مربوط بهذا السيلز.' };
  const user = auth.currentUser;
  if (!user) return { ok: false, error: 'سجّل الدخول بحساب Google لحفظ البيانات في الشيت.' };
  try {
    const token = await user.getIdToken();
    const res = await fetch('/api/sheets/rep-append', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ rep_key: rep.rep_key, kind, data }),
    });
    const json = (await res.json().catch(() => ({}))) as { tab?: string; error?: string };
    if (!res.ok) return { ok: false, error: json.error || `خطأ ${res.status}` };
    return { ok: true, tab: json.tab || '' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'تعذر الاتصال بالسيرفر.' };
  }
}

/** Instant, auto-approved owner phone for a unit (looked up server-side in the mother sheet). */
export async function revealUnitOwnerPhone(
  unitCode: string,
  reason: string
): Promise<{ ok: true; phone: string; ownerName: string } | { ok: false; error: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, error: 'سجّل الدخول بحساب Google لعرض رقم المالك.' };
  try {
    const token = await user.getIdToken();
    const res = await fetch('/api/units/owner-phone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ unit_code: unitCode, reason }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      owner_phone?: string;
      owner_name?: string;
      error?: string;
    };
    if (!res.ok || !json.owner_phone) return { ok: false, error: json.error || `خطأ ${res.status}` };
    return { ok: true, phone: json.owner_phone, ownerName: json.owner_name || '' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'تعذر الاتصال بالسيرفر.' };
  }
}

export interface RepMainReportGrid {
  tab: string;
  values: string[][];
  headerIdx: number;
  lockedCols: number[];
  formulaCells: Array<[number, number]>;
  fetchedAt: string;
}

async function repKeyAndToken(salesEmail: string): Promise<{ repKey: string; token: string } | { error: string }> {
  const rep = REP_REPORT_SHEETS.find((r) => r.sales_email.toLowerCase() === salesEmail.trim().toLowerCase());
  if (!rep) return { error: 'لا يوجد ريبورت شيت مربوط بهذا السيلز.' };
  const user = auth.currentUser;
  if (!user) return { error: 'سجّل الدخول بحساب Google لفتح الشيت.' };
  return { repKey: rep.rep_key, token: await user.getIdToken() };
}

/** The rep's Main Report tab exactly as in the sheet (+ which cells are formulas). */
export async function fetchRepMainReportGrid(salesEmail: string, fresh = false): Promise<RepMainReportGrid> {
  const a = await repKeyAndToken(salesEmail);
  if ('error' in a) throw new Error(a.error);
  const res = await fetch(`/api/sheets/rep-grid?rep_key=${encodeURIComponent(a.repKey)}${fresh ? '&fresh=1' : ''}`, {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${a.token}` },
  });
  const json = (await res.json().catch(() => ({}))) as RepMainReportGrid & { error?: string };
  if (!res.ok) throw new Error(json.error || `خطأ ${res.status}`);
  return json;
}

/** Edits one Main Report cell in the rep's sheet (refused if the cell changed meanwhile). */
export async function updateRepMainReportCell(
  salesEmail: string,
  cell: { row: number; col: number; value: string; expected: string }
): Promise<{ ok: true } | { ok: false; error: string; conflict?: boolean }> {
  const a = await repKeyAndToken(salesEmail);
  if ('error' in a) return { ok: false, error: a.error };
  try {
    const res = await fetch('/api/sheets/rep-cell', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.token}` },
      body: JSON.stringify({ rep_key: a.repKey, ...cell }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return { ok: false, error: json.error || `خطأ ${res.status}`, conflict: res.status === 409 };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'تعذر الاتصال بالسيرفر.' };
  }
}

// ---------------------------------------------------------------------------------------------
// In-app mirror of the rep's whole report sheet (visible tabs, same columns / dropdowns / archive).
// ---------------------------------------------------------------------------------------------
export interface RepBookColumnRule {
  kind: 'list' | 'checkbox';
  options: string[];
  strict: boolean;
}
export interface RepBookTab {
  title: string;
  structured: boolean;
  values: string[][];
  headerIdx: number;
  width: number;
  lockedCols: number[];
  formulaCells: Array<[number, number]>;
  validations: Record<string, RepBookColumnRule>;
  suggestions: Record<string, string[]>;
  archive: { col: number; to: string } | null;
  fetchedAt: string;
  /** Google refused the read (quota): this is the last copy read */
  stale?: boolean;
}
export interface RepBook {
  rep_key: string;
  sheet_title: string;
  sheet_url: string;
  access: 'edit' | 'view';
  tabs: Array<{ title: string; gid: number }>;
  tab?: RepBookTab;
}

export async function fetchRepBook(salesEmail: string, tab = '', fresh = false): Promise<RepBook> {
  const k = await repKeyAndToken(salesEmail);
  if ('error' in k) throw new Error(k.error);
  const q = new URLSearchParams({ rep_key: k.repKey });
  if (tab) q.set('tab', tab);
  if (fresh) q.set('fresh', '1');
  const res = await fetch(`/api/sheets/rep-book?${q}`, {
    headers: { Authorization: `Bearer ${k.token}` },
    cache: 'no-store',
  });
  const body = (await res.json().catch(() => ({}))) as RepBook & { error?: string };
  if (!res.ok) throw new Error(body.error || `تعذر فتح الشيت (${res.status})`);
  return body;
}

export type RepBookOp =
  | { op: 'set'; tab: string; row: number; col: number; value: string; expected: string }
  | { op: 'add'; tab: string; values: Record<number, string> }
  | { op: 'delete' | 'archive'; tab: string; row: number; expectedRow: string[] };

export async function runRepBookOp(
  salesEmail: string,
  op: RepBookOp
): Promise<{ ok: boolean; error?: string; conflict?: boolean }> {
  const k = await repKeyAndToken(salesEmail);
  if ('error' in k) return { ok: false, error: k.error };
  const res = await fetch('/api/sheets/rep-op', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k.token}` },
    body: JSON.stringify({ rep_key: k.repKey, ...op }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) return { ok: false, error: body.error || `فشل الحفظ (${res.status})`, conflict: res.status === 409 };
  return { ok: true };
}
