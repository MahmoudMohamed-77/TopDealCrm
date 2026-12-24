import type { Lead, LeadOrigin } from '../types';

/**
 * Lead origin rules (Top Deal):
 * - The sales manager (Seif El-Din) distributes leads — to a team leader or straight to a rep — in
 *   the distribution sheet («العملاء»); a team leader (Abdo / Farah) re-assigns his team's leads.
 * - Any client found in that sheet is DISTRIBUTED, even when the rep also logged it in his report.
 * - Everything a rep brings himself (Facebook, WhatsApp, a call, a referral) is his OWN lead.
 */
const fold = (v: unknown) =>
  String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');

export function getLeadOrigin(lead: Pick<Lead, 'lead_origin' | 'assigned_by_name' | 'assigned_sales_name'>): LeadOrigin {
  if (lead.lead_origin) return lead.lead_origin;
  // CRM / Firestore leads: assigned by someone other than the rep himself = distributed.
  const by = fold(lead.assigned_by_name);
  const to = fold(lead.assigned_sales_name);
  return by && to && by !== to ? 'DISTRIBUTED' : 'OWN';
}

/** Reads a sheet "source / المصدر" cell. Returns null when it says nothing usable. */
export function classifySourceCell(raw: string): { origin: LeadOrigin; channel: string } | null {
  const v = fold(raw);
  if (!v || v === '-' || v === '—') return null;
  if (/توزيع|موزع|distribut|سيف الدين|seif eldin|saif eldin|مانجر|manager/.test(v)) {
    return { origin: 'DISTRIBUTED', channel: raw.trim() };
  }
  if (/فيس|face|fb|^ف ب$/.test(v)) return { origin: 'OWN', channel: 'فيسبوك' };
  if (/واتس|whats|wa\b/.test(v)) return { origin: 'OWN', channel: 'واتساب' };
  if (/انستا|insta/.test(v)) return { origin: 'OWN', channel: 'انستجرام' };
  if (/تيك|tiktok/.test(v)) return { origin: 'OWN', channel: 'تيك توك' };
  if (/شخصي|بنفسي|self|معارف|ترشيح|referral|اتصل|مكالمه|call|زياره|walk/.test(v)) {
    return { origin: 'OWN', channel: raw.trim() };
  }
  return null;
}

export const LEAD_ORIGIN_LABELS: Record<LeadOrigin, string> = {
  OWN: 'ليدز شخصية',
  DISTRIBUTED: 'موزّعة',
};
