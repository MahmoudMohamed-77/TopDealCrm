/**
 * Browser side of the distributed leads (sales manager's distribution sheet). See
 * server/distributedLeads.ts.
 */
import { auth } from './firebaseClient';
import type { Lead, LeadStatus, TeamId } from '../types';

export interface LeadAssignee {
  label: string;
  rep_key: string | null;
  sales_name: string;
  sales_email: string | null;
  team_id: TeamId | null;
  is_leader: boolean;
}

export interface DistributedLead {
  row: number;
  num: string;
  date: string;
  name: string;
  phone: string;
  phone_key: string;
  looking: string;
  location: string;
  finishing: string;
  budget: string;
  source: string;
  manual: string;
  assignee: LeadAssignee | null;
  status: string;
  feedback: string;
  followup: string;
  alert: string;
  deal: string;
  can_assign: boolean;
}

export interface DistributedBoard {
  sheet_url: string;
  role: 'distributor' | 'viewer' | 'leader' | 'rep';
  team: TeamId | null;
  rows: DistributedLead[];
  assign_targets: LeadAssignee[];
  can_add: boolean;
  options: { looking?: string[]; location?: string[]; finishing?: string[]; source?: string[] };
  fetched_at: string;
  stale?: boolean;
}

/** Last 10 digits of an Egyptian mobile — same key the server uses. */
export const phoneKey = (v: string | null | undefined) => {
  const d = String(v || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : d;
};

async function token(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('سجّل الدخول بحساب Google لفتح الليدز الموزعة.');
  return user.getIdToken();
}

let inFlight: Promise<DistributedBoard> | null = null;

export async function fetchDistributedLeads(fresh = false): Promise<DistributedBoard> {
  if (inFlight && !fresh) return inFlight;
  const run = (async () => {
    const res = await fetch(`/api/sheets/distributed-leads${fresh ? '?fresh=1' : ''}`, {
      headers: { Authorization: `Bearer ${await token()}` },
      cache: 'no-store',
    });
    const body = (await res.json().catch(() => ({}))) as DistributedBoard & { error?: string };
    if (!res.ok) throw new Error(body.error || `تعذر فتح شيت التوزيع (${res.status})`);
    return body;
  })();
  inFlight = run;
  try {
    return await run;
  } finally {
    if (inFlight === run) inFlight = null;
  }
}

async function op<T>(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string; conflict?: boolean } & T> {
  try {
    const res = await fetch('/api/sheets/distributed-op', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token()}` },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string; conflict?: boolean } & T;
    if (!res.ok) return { ...json, ok: false, error: json.error || `خطأ ${res.status}`, conflict: res.status === 409 };
    return { ...json, ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'تعذر الاتصال بالسيرفر.' } as { ok: boolean; error?: string } & T;
  }
}

export function assignDistributedLead(lead: DistributedLead, to: string) {
  return op<{ to?: LeadAssignee }>({
    op: 'assign',
    row: lead.row,
    expected_phone: lead.phone,
    expected_label: lead.manual,
    to,
  });
}

export function addDistributedLead(entry: {
  name: string;
  phone: string;
  looking?: string;
  location?: string;
  finishing?: string;
  budget?: string;
  source?: string;
  to?: string;
}) {
  return op<{ duplicate?: boolean; assignee?: string; num?: string; row?: number }>({ op: 'add', ...entry });
}

export function setDistributedStatus(lead: DistributedLead, status: string) {
  return op<object>({ op: 'status', row: lead.row, expected_phone: lead.phone, status });
}

export function sendDistributedFeedback(
  lead: DistributedLead,
  entry: { text: string; status?: string; followup?: string | null }
) {
  return op<object>({
    op: 'feedback',
    row: lead.row,
    expected_phone: lead.phone,
    text: entry.text,
    status: entry.status,
    followup: entry.followup || '',
  });
}

// ---------------------------------------------------------------- sheet row → app lead card

/** The sheet's «حالة العميل» words ↔ the app's lead statuses. */
export function sheetStatusToApp(s: string): LeadStatus {
  const v = s.trim();
  if (!v || v === 'جديد') return 'جديد';
  if (/تم البيع/.test(v)) return 'تم البيع';
  if (/معاين/.test(v)) return 'معاينة';
  if (/تفاوض/.test(v)) return 'تفاوض';
  if (/ميزاني/.test(v)) return 'ميزانية قليلة';
  if (/ملغ|مش مهتم|غير مهتم/.test(v)) return 'غير مهتم';
  return 'متابعة';
}

export function appStatusToSheet(s: LeadStatus): string {
  switch (s) {
    case 'جديد':
      return 'جديد';
    case 'متابعة':
      return 'تم التواصل';
    case 'معاينة':
      return 'معاينة';
    case 'تفاوض':
      return 'تفاوض';
    case 'تم البيع':
      return 'تم البيع';
    default:
      return 'ملغي'; // غير مهتم / ميزانية قليلة — the reason stays in the feedback line
  }
}

/** "24/11/2026" / "11/12/2026 22:00" → "2026-11-24" / "2026-12-11T22:00" */
function sheetDateIso(raw: string): string {
  const m = String(raw || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return '';
  const d = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return m[4] ? `${d}T${m[4].padStart(2, '0')}:${m[5]}` : d;
}

export type DistributedLeadCard = Lead & { doc_id: string; dist_row: number };

export function distributedToLeads(board: DistributedBoard): DistributedLeadCard[] {
  return board.rows.map((r) => {
    // the sheet writes thousands with dots: "4.200.000" / "4500.000" = millions
    const rawBudget = String(r.budget).replace(/[,\s]/g, '');
    const budget =
      (/^\d+(\.\d{3})+$/.test(rawBudget) ? Number(rawBudget.replace(/\./g, '')) : Number(rawBudget.replace(/[^\d.]/g, ''))) || 0;
    const date = sheetDateIso(r.date);
    const fu = sheetDateIso(r.followup);
    return {
      doc_id: `dist_${r.row}`,
      dist_row: r.row,
      id: 500000 + r.row,
      ref_code: `#${r.num || r.row}`,
      client_name: r.name || '—',
      client_phone: r.phone || null,
      phone_unlocked: true,
      phone_request_status: null,
      interest_district: r.location,
      budget_egp: budget,
      status: sheetStatusToApp(r.status),
      assigned_sales_id: r.assignee?.rep_key || r.assignee?.label || '',
      assigned_sales_email: r.assignee?.sales_email || '',
      assigned_sales_name: r.assignee?.sales_name || 'غير موزع',
      notes: r.feedback,
      created_at: date ? `${date.slice(0, 10)}T00:00:00` : '',
      lead_date: date.slice(0, 10),
      next_followup_at: fu && fu.includes('T') ? fu : fu ? `${fu}T10:00` : null,
      unit_summary: [r.looking, r.finishing, r.location, budget ? `${budget.toLocaleString('en-US')} ج` : '']
        .filter(Boolean)
        .join(' • '),
      team_id: r.assignee?.team_id || 'independent',
      assigned_by_name: 'سيف الدين',
      lead_origin: 'DISTRIBUTED' as const,
      origin_channel: r.source || 'شيت التوزيع',
      feedback_history: [],
    } as DistributedLeadCard;
  });
}
