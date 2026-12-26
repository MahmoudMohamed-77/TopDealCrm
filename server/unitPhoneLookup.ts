/**
 * Instant owner-phone reveal (auto-approved): a signed-in staff member asks for a unit's owner
 * phone, the server looks it up in the Admin Master Mother Database with the service account and
 * returns it immediately. Phones are never shipped to sales browsers in bulk.
 *
 * Env: MASTER_MOTHER_SHEET_ID (or MASTER_MOTHER_SHEET_URL) = the Admin Master Mother Database.
 */
import { AuthError, verifyFirebaseIdToken } from './firebaseTokenVerify.js';
import { normHeader, readWorkbookWithServiceAccount, SheetsAccessError } from './googleServiceAccount.js';
import type { PublicWorkbookResponse } from './publicSheetsProxy.js';
import { isStaffEmail, motherSheetId } from './workbookAccess.js';

let workbookCache: { at: number; wb: PublicWorkbookResponse } | null = null;

async function getMotherWorkbook(): Promise<PublicWorkbookResponse> {
  const id = motherSheetId();
  if (!id) throw new SheetsAccessError(503, 'رابط Admin Master Mother Database غير مضبوط على السيرفر.');
  if (workbookCache && Date.now() - workbookCache.at < 60_000) return workbookCache.wb;
  const wb = await readWorkbookWithServiceAccount(id);
  workbookCache = { at: Date.now(), wb };
  return wb;
}

const normCode = (v: string) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Finds a unit's owner phone/name in the mother workbook (pure — no auth, used by the route and tests). */
export function findOwnerPhoneInWorkbook(
  wb: PublicWorkbookResponse,
  unitCode: string
): { owner_phone: string; owner_name: string; tab: string } | null {
  const code = normCode(unitCode);
  for (const tab of wb.tabs) {
    const rows = tab.rows;
    // Header rows can sit anywhere (e.g. "Analysis Control" embeds a table at row ~40).
    for (let h = 0; h < rows.length; h++) {
      const header = (rows[h] || []).map(normHeader);
      const codeCol = header.findIndex((x) => /^(code|codes|كود|الكود)\s*:?$/.test(x));
      if (codeCol === -1) continue;
      const phoneCol = header.findIndex((x) =>
        ['رقم التواصل', 'رقم تواصل', 'تواصل', 'رقم المالك', 'تليفون', 'موبايل', 'الهاتف', 'phone'].some((p) => x.includes(p))
      );
      if (phoneCol === -1) continue;
      const ownerCol = header.findIndex((x) => x.includes('اسم المالك') || x.startsWith('المالك') || x.includes('owner'));
      for (let r = h + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        if (normCode(row[codeCol]) !== code) continue;
        return {
          owner_phone: String(row[phoneCol] || '').trim(),
          owner_name: ownerCol !== -1 ? String(row[ownerCol] || '').trim() : '',
          tab: tab.title.trim(),
        };
      }
    }
  }
  return null;
}

export async function lookupUnitOwnerPhone(
  authorization: string,
  body: { unit_code?: string; reason?: string }
): Promise<{ status: number; json: Record<string, unknown> }> {
  try {
    const user = await verifyFirebaseIdToken(authorization);
    if (!isStaffEmail(user.email)) {
      return { status: 403, json: { error: 'هذا الحساب غير مصرح له بعرض أرقام الملاك.' } };
    }
    const code = normCode(String(body.unit_code || ''));
    if (code.length < 3) return { status: 400, json: { error: 'كود الوحدة غير صالح.' } };

    const wb = await getMotherWorkbook();
    const hit = findOwnerPhoneInWorkbook(wb, code);
    if (hit) {
      if (!hit.owner_phone) return { status: 404, json: { error: 'لا يوجد رقم مالك مسجل لهذه الوحدة في الشيت الأم.' } };
      console.log(
        `[phone-reveal] ${new Date().toISOString()} ${user.email} → ${code} — ${String(body.reason || '').slice(0, 120)}`
      );
      return { status: 200, json: { ok: true, ...hit } };
    }
    return { status: 404, json: { error: 'لم يتم العثور على هذا الكود في Admin Master Mother Database.' } };
  } catch (err) {
    if (err instanceof AuthError) return { status: 401, json: { error: err.message } };
    if (err instanceof SheetsAccessError) return { status: err.status, json: { error: err.message } };
    return { status: 500, json: { error: err instanceof Error ? err.message : 'تعذر جلب الرقم.' } };
  }
}
