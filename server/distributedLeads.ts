/**
 * Distributed leads: the sales manager's distribution sheet («العملاء» tab) is the database.
 *
 *   Seif El-Din (sales manager) / admin  → add leads, assign to anyone (a leader or a rep)
 *   team leader (Abdo / Farah)           → re-assign the leads on his team to one of his members
 *   rep                                  → sees the leads assigned to him
 *   CEO                                  → sees everything (view only)
 *
 * The assignee is written in «تعيين يدوي» (a dropdown — only its own names are written); the
 * sheet's formula column «السيلز المسؤول (تلقائي)» follows it by itself and is never touched.
 */
import { REP_REPORT_SHEETS, REPORT_MIRROR_EDIT_ADMINS, TEAM_LEADER_LOGIN_EMAILS, type RepReportSheet } from '../src/data/repReportSheets.js';
import { SALES_CONTACTS } from '../src/data/salesContacts.js';
import type { TeamId } from '../src/types.js';
import {
  appendRowByHeaders,
  normHeader,
  readSpreadsheetLayout,
  readTabGridFull,
  readTabValues,
  SheetsAccessError,
  updateCellChecked,
  type ColumnValidation,
} from './googleServiceAccount.js';
import { AuthError, verifyFirebaseIdToken } from './firebaseTokenVerify.js';

type Result = { status: number; json: Record<string, unknown> };

const SHEET_ID = (process.env.DISTRIBUTION_SHEET_ID || '1FiGGF0RCrweX_twi6gggWxZPoIWIIv-T8hUfAwfmciY').trim();
const LEADS_GID = Number(process.env.DISTRIBUTION_LEADS_GID || 1784496343);
export const DISTRIBUTION_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=${LEADS_GID}`;

/** Who hands out leads: the sales manager (Seif El-Din) + the admin. */
const DISTRIBUTOR_EMAILS = ['seifbibo00@gmail.com', ...REPORT_MIRROR_EDIT_ADMINS];
/** Sees every lead, changes nothing. */
const VIEW_ALL_EMAILS = ['topdealrealestate1@gmail.com'];

// ---------------------------------------------------------------- columns

type Field =
  | 'num'
  | 'date'
  | 'name'
  | 'phone'
  | 'looking'
  | 'location'
  | 'finishing'
  | 'budget'
  | 'source'
  | 'manual'
  | 'responsible'
  | 'sent'
  | 'status'
  | 'feedback'
  | 'followup'
  | 'alert'
  | 'deal';

const PATTERNS: Array<[Field, RegExp]> = [
  ['manual', /تعيين يدوي/],
  ['responsible', /السيلز المس(ؤ|ئ)ول/],
  ['feedback', /اخر فيدباك/],
  ['phone', /رقم الموبايل|^الموبايل|^موبايل|^رقم التليفون/],
  ['num', /^رقم$|^م$/],
  ['date', /تاريخ التسجيل|^التاريخ$/],
  ['name', /اسم العميل/],
  ['looking', /بيدور علي/],
  ['location', /^location|^المنطقه|^الموقع/],
  ['finishing', /التشطيب/],
  ['budget', /الميزانيه/],
  ['source', /^المصدر/],
  ['sent', /تم الارسال/],
  ['status', /حاله العميل/],
  ['followup', /موعد المتابعه/],
  ['alert', /^التنبيه/],
  ['deal', /قيمه الصفقه/],
];

function mapColumns(header: string[]): Partial<Record<Field, number>> {
  const out: Partial<Record<Field, number>> = {};
  const used = new Set<number>();
  const norm = header.map((h) => normHeader(h));
  for (const [f, re] of PATTERNS) {
    const c = norm.findIndex((h, i) => h && !used.has(i) && re.test(h));
    if (c !== -1) {
      out[f] = c;
      used.add(c);
    }
  }
  return out;
}

/** last 10 digits of an Egyptian mobile ("01002136021 ", " 1092300079", "+20 100…" → "1002136021") */
export const phoneKey = (v: string) => {
  const d = String(v || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : d;
};
const fold = (v: string) =>
  normHeader(v)
    .replace(/[.\s_-]+/g, '')
    .trim();

// ---------------------------------------------------------------- who is who

export interface Assignee {
  label: string; // exactly as in the sheet's dropdown
  rep_key: string | null;
  sales_name: string;
  sales_email: string | null;
  team_id: TeamId | null;
  is_leader: boolean;
}

const leaderTeamOfRep = (rep: RepReportSheet): TeamId | null => {
  for (const [email, team] of Object.entries(TEAM_LEADER_LOGIN_EMAILS)) {
    if (rep.login_emails.some((x) => x.toLowerCase() === email)) return team;
  }
  return null;
};

/**
 * Sheet name → rep. Tries the rep's own name, then the phone in «فريق المبيعات», then the
 * aliases of the sales directory (e.g. "Shaimaa" → Shimaa, "Mahmoud" → Mahmoud Tawfik).
 */
function resolveName(label: string, teamPhones: Map<string, string>): RepReportSheet | null {
  const k = fold(label);
  if (!k) return null;
  const byName = REP_REPORT_SHEETS.find((r) => fold(r.sales_name) === k);
  if (byName) return byName;
  const contactMatches = (names: string[]) =>
    REP_REPORT_SHEETS.find((r) => names.some((n) => fold(n) === fold(r.sales_name))) || null;
  const phone = teamPhones.get(k);
  if (phone) {
    const c = SALES_CONTACTS.find((x) => phoneKey(x.phone) === phone);
    if (c) {
      const rep = contactMatches([c.name, ...(c.aliases || [])]);
      if (rep) return rep;
    }
  }
  const c = SALES_CONTACTS.find((x) => fold(x.name) === k || (x.aliases || []).some((a) => fold(a) === k));
  return c ? contactMatches([c.name, ...(c.aliases || [])]) : null;
}

type Role = 'distributor' | 'viewer' | 'leader' | 'rep';
interface Who {
  email: string;
  role: Role;
  team: TeamId | null;
  rep: RepReportSheet | null;
}

async function whoIs(authorization: string): Promise<Who | Result> {
  const user = await verifyFirebaseIdToken(authorization);
  const email = (user.email || '').toLowerCase();
  const rep = REP_REPORT_SHEETS.find((r) => r.login_emails.some((x) => x.toLowerCase() === email)) || null;
  if (DISTRIBUTOR_EMAILS.includes(email)) return { email, role: 'distributor', team: null, rep };
  if (VIEW_ALL_EMAILS.includes(email)) return { email, role: 'viewer', team: null, rep };
  const leaderTeam = TEAM_LEADER_LOGIN_EMAILS[email];
  if (leaderTeam) return { email, role: 'leader', team: leaderTeam, rep };
  if (rep) return { email, role: 'rep', team: rep.team_id, rep };
  return { status: 403, json: { error: 'ليس لديك صلاحية على الليدز الموزعة.' } };
}

// ---------------------------------------------------------------- read

export interface DistributedLead {
  row: number; // 0-based grid row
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
  assignee: Assignee | null;
  status: string;
  feedback: string;
  followup: string;
  alert: string;
  deal: string;
}

interface Board {
  tab: string;
  headerIdx: number;
  cols: Partial<Record<Field, number>>;
  rows: DistributedLead[];
  assignees: Assignee[];
  options: Partial<Record<Field, string[]>>;
  fetched_at: string;
}

const cache: { at: number; board: Board | null } = { at: 0, board: null };
const CACHE_MS = 45_000;

export async function readBoard(fresh: boolean): Promise<Board> {
  if (!fresh && cache.board && Date.now() - cache.at < CACHE_MS) return cache.board;
  const layout = await readSpreadsheetLayout(SHEET_ID, fresh);
  const tab =
    layout.tabs.find((t) => t.sheetId === LEADS_GID) || layout.tabs.find((t) => normHeader(t.title) === 'العملاء');
  if (!tab) throw new SheetsAccessError(422, 'مش لاقي تاب «العملاء» في شيت التوزيع.');
  const teamTab = layout.tabs.find((t) => normHeader(t.title).includes('فريق المبيعات'));

  const [g, team] = await Promise.all([
    readTabGridFull(SHEET_ID, tab.title),
    teamTab ? readTabValues(SHEET_ID, teamTab.title).catch(() => [] as string[][]) : Promise.resolve([] as string[][]),
  ]);
  if (g.headerIdx === -1) throw new SheetsAccessError(422, 'مش لاقي صف العناوين في تاب «العملاء».');
  const cols = mapColumns(g.values[g.headerIdx] || []);
  if (cols.name === undefined || cols.phone === undefined) {
    throw new SheetsAccessError(422, 'تاب «العملاء» ناقصه عمود «اسم العميل» أو «رقم الموبايل».');
  }

  // «فريق المبيعات»: name → WhatsApp number (helps resolve short names like "Shaimaa")
  const teamPhones = new Map<string, string>();
  const th = (team[0] || []).map((h) => normHeader(h));
  const nameCol = th.findIndex((h) => /اسم السيلز/.test(h));
  const phoneCol = th.findIndex((h) => /رقم واتساب/.test(h));
  if (nameCol !== -1 && phoneCol !== -1) {
    for (const r of team.slice(1)) if (r[nameCol] && r[phoneCol]) teamPhones.set(fold(r[nameCol]), phoneKey(r[phoneCol]));
  }

  const manualOpts = cols.manual !== undefined ? g.validations[cols.manual] : undefined;
  const labels = new Set<string>(manualOpts?.kind === 'list' ? manualOpts.options : []);
  const assigneeOf = new Map<string, Assignee>();
  const toAssignee = (label: string): Assignee => {
    const key = fold(label);
    const hit = assigneeOf.get(key);
    if (hit) return hit;
    const rep = resolveName(label, teamPhones);
    const a: Assignee = {
      label: label.trim(),
      rep_key: rep?.rep_key || null,
      sales_name: rep?.sales_name || label.trim(),
      sales_email: rep?.sales_email || null,
      team_id: rep?.team_id || null,
      is_leader: rep ? Boolean(leaderTeamOfRep(rep)) : false,
    };
    assigneeOf.set(key, a);
    return a;
  };
  for (const l of labels) toAssignee(l);

  const at = (r: number, f: Field) => {
    const c = cols[f];
    return c === undefined ? '' : String(g.values[r]?.[c] ?? '').trim();
  };
  const rows: DistributedLead[] = [];
  for (let r = g.headerIdx + 1; r < g.values.length; r++) {
    const name = at(r, 'name');
    const phone = at(r, 'phone');
    if (!name && !phone) continue; // pre-dated empty rows
    const label = at(r, 'manual') || at(r, 'responsible');
    rows.push({
      row: r,
      num: at(r, 'num'),
      date: at(r, 'date'),
      name,
      phone,
      phone_key: phoneKey(phone),
      looking: at(r, 'looking'),
      location: at(r, 'location'),
      finishing: at(r, 'finishing'),
      budget: at(r, 'budget'),
      source: at(r, 'source'),
      manual: at(r, 'manual'),
      assignee: label ? toAssignee(label) : null,
      status: at(r, 'status'),
      feedback: at(r, 'feedback'),
      followup: at(r, 'followup'),
      alert: at(r, 'alert'),
      deal: at(r, 'deal'),
    });
  }

  const options: Partial<Record<Field, string[]>> = {};
  for (const f of ['looking', 'location', 'finishing', 'source'] as Field[]) {
    const c = cols[f];
    const v: ColumnValidation | undefined = c !== undefined ? g.validations[c] : undefined;
    if (v?.kind === 'list') options[f] = v.options;
  }

  const board: Board = {
    tab: tab.title,
    headerIdx: g.headerIdx,
    cols,
    rows,
    assignees: [...labels].map((l) => toAssignee(l)),
    options,
    fetched_at: new Date().toISOString(),
  };
  cache.at = Date.now();
  cache.board = board;
  return board;
}

// ---------------------------------------------------------------- scope

const isMine = (who: Who, a: Assignee | null) =>
  Boolean(a && who.rep && a.rep_key === who.rep.rep_key);
const onTeam = (who: Who, a: Assignee | null) => Boolean(a && who.team && a.team_id === who.team);

function canSee(who: Who, l: DistributedLead): boolean {
  if (who.role === 'distributor' || who.role === 'viewer') return true;
  if (who.role === 'leader') return isMine(who, l.assignee) || onTeam(who, l.assignee);
  return isMine(who, l.assignee);
}

/** Names this user may assign a lead to. */
function assignTargets(who: Who, board: Board): Assignee[] {
  if (who.role === 'distributor') return board.assignees;
  if (who.role === 'leader') return board.assignees.filter((a) => isMine(who, a) || onTeam(who, a));
  return [];
}

function canReassign(who: Who, l: DistributedLead): boolean {
  if (who.role === 'distributor') return true;
  if (who.role === 'leader') return isMine(who, l.assignee) || onTeam(who, l.assignee);
  return false;
}

function sheetError(err: unknown): Result {
  if (err instanceof AuthError) return { status: 401, json: { error: err.message } };
  if (err instanceof SheetsAccessError) {
    if (err.status === 403)
      return {
        status: 403,
        json: { error: 'شيت التوزيع مش متشارك مع حساب الخدمة — اعمله Share كـ Editor.' },
      };
    return { status: err.status, json: { error: err.message } };
  }
  return { status: 500, json: { error: err instanceof Error ? err.message : 'تعذر قراءة شيت التوزيع.' } };
}

export async function readDistributedLeads(authorization: string, opts: { fresh?: boolean }): Promise<Result> {
  try {
    const who = await whoIs(authorization);
    if ('status' in who) return who;
    let board: Board;
    let stale = false;
    try {
      board = await readBoard(Boolean(opts.fresh));
    } catch (err) {
      if (err instanceof SheetsAccessError && err.status === 429 && cache.board) {
        board = cache.board;
        stale = true;
      } else throw err;
    }
    const rows = board.rows.filter((l) => canSee(who, l)).map((l) => ({ ...l, can_assign: canReassign(who, l) }));
    return {
      status: 200,
      json: {
        sheet_url: DISTRIBUTION_SHEET_URL,
        role: who.role,
        team: who.team,
        rows,
        assign_targets: assignTargets(who, board),
        can_add: who.role === 'distributor',
        options: board.options,
        fetched_at: board.fetched_at,
        stale,
      },
    };
  } catch (err) {
    return sheetError(err);
  }
}

/** Phone keys of every distributed lead (for marking the reps' own report rows as distributed). */
export async function distributedPhoneKeys(): Promise<string[]> {
  const board = await readBoard(false);
  return board.rows.map((r) => r.phone_key).filter(Boolean);
}

// ---------------------------------------------------------------- write

export type DistributedOpBody =
  | { op: 'assign'; row: number; expected_phone: string; expected_label: string; to: string }
  | { op: 'status'; row: number; expected_phone: string; status: string }
  | {
      op: 'feedback';
      row: number;
      expected_phone: string;
      text: string;
      status?: string;
      /** "YYYY-MM-DDTHH:mm" (Cairo) or "" to leave the follow-up date as it is */
      followup?: string;
    }
  | {
      op: 'add';
      name: string;
      phone: string;
      looking?: string;
      location?: string;
      finishing?: string;
      budget?: string;
      source?: string;
      to?: string;
      dryRun?: boolean;
    };

function todaySheetDate(): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  return `${p.day}/${p.month}/${p.year}`;
}

function cairoNowSheet(): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** Who may work a lead: its holder, his team leader, the sales manager / admin. */
function canWork(who: Who, l: DistributedLead): boolean {
  if (who.role === 'distributor') return true;
  if (who.role === 'leader') return isMine(who, l.assignee) || onTeam(who, l.assignee);
  if (who.role === 'rep') return isMine(who, l.assignee);
  return false;
}

/** The value as the dropdown writes it (the sheet's lists are strict). */
function pickOption(options: string[] | undefined, value: string | undefined): string {
  const v = String(value || '').trim();
  if (!v) return '';
  if (!options || !options.length) return v;
  return options.find((o) => o === v) || options.find((o) => fold(o) === fold(v)) || '';
}

export async function distributedOp(authorization: string, body: DistributedOpBody): Promise<Result> {
  try {
    const who = await whoIs(authorization);
    if ('status' in who) return who;
    if (who.role === 'viewer') return { status: 403, json: { error: 'صلاحيتك على الليدز مشاهدة بس.' } };

    // ---- status / feedback: the lead's holder, his leader, the sales manager
    if (body?.op === 'status' || body?.op === 'feedback') {
      const board = await readBoard(true);
      const lead = board.rows.find((l) => l.row === body.row);
      if (!lead || lead.phone_key !== phoneKey(body.expected_phone)) {
        return { status: 409, json: { error: 'الصف اتغير في الشيت — حدّث وحاول تاني.', conflict: true } };
      }
      if (!canWork(who, lead)) return { status: 403, json: { error: 'الليد ده مش متوزع عليك.' } };
      const setCell = async (f: Field, value: string, current: string) => {
        const col = board.cols[f];
        if (col === undefined || value === current) return;
        await updateCellChecked({ spreadsheetId: SHEET_ID, tabTitle: board.tab, row: lead.row, col, value, expected: current });
      };
      if (body.op === 'feedback') {
        const text = String(body.text || '').trim();
        if (text) {
          // the sheet's own flow: a line in «سجل المتابعات» (date + lead number + what happened) —
          // «آخر فيدباك من السيلز (تلقائي)» picks it up by itself
          const layout = await readSpreadsheetLayout(SHEET_ID);
          const logTab = layout.tabs.find((t) => normHeader(t.title).includes('سجل المتابعات'));
          if (!logTab) return { status: 422, json: { error: 'مش لاقي تاب «سجل المتابعات» في الشيت.' } };
          const head = ((await readTabValues(SHEET_ID, logTab.title))[0] || []).map((h) => normHeader(h));
          const cDate = head.findIndex((h) => /^التاريخ/.test(h));
          const cNum = head.findIndex((h) => /رقم الليد/.test(h));
          const cText = head.findIndex((h) => /الفيدباك/.test(h));
          if (cDate === -1 || cNum === -1 || cText === -1 || !lead.num) {
            return { status: 422, json: { error: 'أعمدة «سجل المتابعات» مش زي المتوقع (التاريخ / رقم الليد / الفيدباك).' } };
          }
          await appendRowByHeaders({
            spreadsheetId: SHEET_ID,
            tabTitle: logTab.title,
            fields: {},
            byColumn: { [cDate]: cairoNowSheet(), [cNum]: lead.num, [cText]: text },
            anchorCols: [cDate, cNum],
          });
        }
        const fu = String(body.followup || '');
        const m = fu.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
        if (m) await setCell('followup', `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`, lead.followup);
      }
      if (body.status) await setCell('status', String(body.status).trim(), lead.status);
      cache.at = 0;
      return { status: 200, json: { ok: true } };
    }

    if (who.role === 'rep') return { status: 403, json: { error: 'التوزيع لمدير المبيعات والتيم ليدر بس.' } };

    if (body?.op === 'assign') {
      const board = await readBoard(true);
      const lead = board.rows.find((l) => l.row === body.row);
      if (!lead || lead.phone_key !== phoneKey(body.expected_phone)) {
        return { status: 409, json: { error: 'الصف اتغير في الشيت — حدّث وحاول تاني.', conflict: true } };
      }
      if (!canReassign(who, lead)) return { status: 403, json: { error: 'الليد ده مش على فريقك.' } };
      const target = assignTargets(who, board).find((a) => a.label === body.to);
      if (!target) return { status: 403, json: { error: 'مش مسموح توزع على الاسم ده.' } };
      if (board.cols.manual === undefined) return { status: 422, json: { error: 'مفيش عمود «تعيين يدوي» في الشيت.' } };
      await updateCellChecked({
        spreadsheetId: SHEET_ID,
        tabTitle: board.tab,
        row: lead.row,
        col: board.cols.manual,
        value: target.label,
        expected: body.expected_label ?? lead.manual,
      });
      cache.at = 0;
      return { status: 200, json: { ok: true, to: target } };
    }

    if (body?.op === 'add') {
      if (who.role !== 'distributor') return { status: 403, json: { error: 'إضافة الليدز لمدير المبيعات بس.' } };
      const name = String(body.name || '').trim();
      const key = phoneKey(body.phone);
      if (!name || key.length !== 10) return { status: 422, json: { error: 'اسم العميل ورقم موبايل صحيح مطلوبين.' } };
      const board = await readBoard(true);
      const dup = board.rows.find((l) => l.phone_key === key);
      if (dup) {
        return {
          status: 200,
          json: { ok: true, duplicate: true, row: dup.row, num: dup.num, assignee: dup.assignee?.sales_name || dup.manual },
        };
      }
      const target = body.to ? board.assignees.find((a) => a.label === body.to) : undefined;
      if (body.to && !target) return { status: 422, json: { error: 'اسم السيلز مش موجود في قائمة «تعيين يدوي».' } };

      const c = board.cols;
      const byColumn: Record<number, string> = {};
      const put = (f: Field, v: string) => {
        if (c[f] !== undefined && v) byColumn[c[f]!] = v;
      };
      put('date', todaySheetDate());
      put('name', name);
      put('phone', `0${key}`);
      put('looking', pickOption(board.options.looking, body.looking));
      put('location', pickOption(board.options.location, body.location));
      put('finishing', pickOption(board.options.finishing, body.finishing));
      put('budget', String(body.budget || '').replace(/[^\d.]/g, ''));
      put('source', pickOption(board.options.source, body.source));
      if (target) put('manual', target.label);
      const out = await appendRowByHeaders({
        spreadsheetId: SHEET_ID,
        tabTitle: board.tab,
        fields: {},
        byColumn,
        // empty rows already carry a date: the next free row is the first one with no name / phone
        anchorCols: [c.name!, c.phone!],
        dryRun: Boolean(body.dryRun),
      });
      if (!body.dryRun) cache.at = 0;
      return { status: 200, json: { ok: true, row: out.row, ...(body.dryRun ? { plan: out.plan } : {}) } };
    }

    return { status: 400, json: { error: 'عملية غير معروفة.' } };
  } catch (err) {
    return sheetError(err);
  }
}
