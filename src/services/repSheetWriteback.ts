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
