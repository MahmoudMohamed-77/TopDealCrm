/**
 * Browser side of the presentation follow-up (booking sheet × marketing Drive folder).
 * See server/presentationBoard.ts.
 */
import { auth } from './firebaseClient';
import { REP_REPORT_SHEETS } from '../data/repReportSheets';
import { PRESENTATION_EMPLOYEES_DIRECTORY } from '../data/topdealDefaults';
import type { PresentationBooking, TeamId } from '../types';

export type PresentationField =
  | 'date'
  | 'time'
  | 'client'
  | 'notes'
  | 'montageStatus'
  | 'montageNotes'
  | 'editor'
  | 'publisher';

export interface PresentationCell {
  sid: string;
  tab: string;
  row: number;
  col: number;
  value: string;
  locked: boolean;
}

export interface PresentationRow {
  key: string;
  tab: string;
  row: number;
  code: string;
  date: string;
  date_key: string;
  time: string;
  booked_at: string;
  employee: string;
  email: string;
  client: string;
  notes: string;
  done: boolean;
  folder: { name: string; url: string; modified: string } | null;
  files_count: number | null;
  uploaded_by: string;
  first_upload: string;
  last_upload: string;
  montage_status: string;
  montage_notes: string;
  editor: string;
  publisher: string;
  cells: Partial<Record<PresentationField, PresentationCell>>;
  can_edit: boolean;
}

export interface PresentationBoard {
  sheet_url: string;
  marketing_sheet_url: string | null;
  folder_url: string;
  tabs: { booking: string | null; matched: string | null; missing: string | null };
  booking_gid: number | null;
  rows: PresentationRow[];
  unbooked: Array<{ name: string; url: string; modified: string }>;
  options: Partial<Record<PresentationField, string[]>>;
  folders_count: number;
  fetched_at: string;
  stale?: boolean;
  role: 'admin' | 'manager' | 'staff';
  can_edit_montage: boolean;
}

async function token(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('سجّل الدخول بحساب Google لفتح متابعة البرزنتيشن.');
  return user.getIdToken();
}

// One shared request at a time (the page and the dashboard may ask together).
let inFlight: Promise<PresentationBoard> | null = null;

export async function fetchPresentationBoard(fresh = false): Promise<PresentationBoard> {
  if (inFlight && !fresh) return inFlight;
  const run = (async () => {
    const res = await fetch(`/api/sheets/presentation-board${fresh ? '?fresh=1' : ''}`, {
      headers: { Authorization: `Bearer ${await token()}` },
      cache: 'no-store',
    });
    const body = (await res.json().catch(() => ({}))) as PresentationBoard & { error?: string };
    if (!res.ok) throw new Error(body.error || `تعذر فتح شيت البرزنتيشن (${res.status})`);
    return body;
  })();
  inFlight = run;
  try {
    return await run;
  } finally {
    if (inFlight === run) inFlight = null;
  }
}

export async function setPresentationCell(
  key: string,
  field: PresentationField,
  value: string,
  expected: string
): Promise<{ ok: boolean; error?: string; conflict?: boolean }> {
  try {
    const res = await fetch('/api/sheets/presentation-op', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` },
      body: JSON.stringify({ op: 'set', key, field, value, expected }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; conflict?: boolean };
    if (!res.ok) return { ok: false, error: body.error || `خطأ ${res.status}`, conflict: res.status === 409 || body.conflict };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'تعذر الحفظ.' };
  }
}

/** Writes a booking made in the app into the booking sheet (no-op when the same code+date is there). */
export async function addPresentationToSheet(entry: {
  code: string;
  date_key: string;
  time?: string;
  employee: string;
  email: string;
  client?: string;
  notes?: string;
}): Promise<{ ok: boolean; error?: string; duplicate?: boolean; tab?: string }> {
  try {
    const res = await fetch('/api/sheets/presentation-op', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` },
      body: JSON.stringify({ op: 'add', ...entry }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; duplicate?: boolean; tab?: string };
    if (!res.ok) return { ok: false, error: body.error || `خطأ ${res.status}` };
    return { ok: true, duplicate: body.duplicate, tab: body.tab };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'تعذر الكتابة في الشيت.' };
  }
}

// ---------------------------------------------------------------- sheet rows → booking list


export function teamOfEmail(email: string): TeamId | null {
  const e = email.toLowerCase();
  const rep = REP_REPORT_SHEETS.find(
    (r) => r.sales_email.toLowerCase() === e || r.login_emails.some((x) => x.toLowerCase() === e)
  );
  if (rep) return rep.team_id;
  return PRESENTATION_EMPLOYEES_DIRECTORY[e]?.team_id || null;
}

/**
 * The booking sheet as the app's booking list. Status comes from Drive:
 * uploaded → COMPLETED ("تم البرزنتيشن"), otherwise CONFIRMED (shown as Missing once its day passed).
 */
export function boardToBookings(board: PresentationBoard): PresentationBooking[] {
  return board.rows
    .filter((r) => r.date_key)
    .map((r) => ({
      id: `sheet:${r.key}`,
      booking_code: r.code,
      employee_email: r.email,
      employee_name: r.employee || r.email,
      team_id: teamOfEmail(r.email) || 'independent',
      date_key: r.date_key,
      time_slot: r.time,
      timezone: 'Africa/Cairo' as const,
      unit_code: r.code,
      notes: r.notes === '---' ? '' : r.notes,
      status: r.done ? ('COMPLETED' as const) : ('CONFIRMED' as const),
      created_at: r.booked_at,
      updated_at: r.booked_at,
    }));
}
