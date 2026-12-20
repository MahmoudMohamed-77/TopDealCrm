/**
 * Featured-unit nominations ("الوحدات المميزة").
 *
 * Any sales rep stars a catalog unit as featured (with reasons + a note).
 * Any reviewer — the sales manager (Seif El-Din) or a team leader (Abdo / Farah) —
 * approves or rejects it. Once approved the unit shows to EVERY sales rep on the
 * featured page.
 *
 * Doc id = `<unit_code>__<email_key>` → one nomination per rep per unit.
 * Security is enforced in firestore.rules (/featured_nominations).
 */
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, emailToKey, handleFirestoreError, OperationType } from './firebaseClient';
import type { DemoUserProfile, PropertyUnit, TeamId } from '../types';

export const FEATURED_REASONS = ['الموقع', 'السعر', 'المساحة', 'التشطيب', 'الدور / الإطلالة'] as const;

export type NominationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface FeaturedNomination {
  id: string;
  unit_code: string;
  unit_id: string;
  unit_title: string;
  unit_facts: string;
  nominated_by_email: string;
  nominated_by_name: string;
  team_id: TeamId;
  reasons: string[];
  note: string;
  status: NominationStatus;
  reviewed_by_name: string;
  reviewed_by_email: string;
  review_note: string;
  created_at: string;
  reviewed_at: string | null;
}

const COLL = 'featured_nominations';

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

function iso(v: unknown): string {
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (typeof v === 'string') return v;
  return new Date().toISOString();
}

export function normalizeUnitCode(code: string): string {
  return code.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
}

export function nominationId(unitCode: string, email: string): string {
  return `${normalizeUnitCode(unitCode)}__${emailToKey(email.toLowerCase())}`;
}

function teamOf(user: DemoUserProfile): TeamId {
  return user.team_id === 'abdo' || user.team_id === 'farah' ? user.team_id : 'independent';
}

/** Can this user review (approve / reject) a given nomination? Mirrors firestore.rules. */
export function canReviewNomination(user: DemoUserProfile, n: FeaturedNomination): boolean {
  if (n.nominated_by_email === user.email.toLowerCase()) return false;
  return isNominationReviewer(user);
}

export function isNominationReviewer(user: DemoUserProfile): boolean {
  return (
    user.role === 'CEO' ||
    user.role === 'ADMIN' ||
    user.org_role === 'SALES_MANAGER' ||
    user.org_role === 'TEAM_LEADER'
  );
}

function fromDoc(id: string, d: Record<string, unknown>): FeaturedNomination {
  const status = d.status === 'APPROVED' || d.status === 'REJECTED' ? d.status : 'PENDING';
  const team = d.team_id === 'abdo' || d.team_id === 'farah' ? d.team_id : 'independent';
  return {
    id,
    unit_code: str(d.unit_code, 40),
    unit_id: str(d.unit_id, 128),
    unit_title: str(d.unit_title, 200),
    unit_facts: str(d.unit_facts, 200),
    nominated_by_email: str(d.nominated_by_email, 160).toLowerCase(),
    nominated_by_name: str(d.nominated_by_name, 120),
    team_id: team,
    reasons: Array.isArray(d.reasons) ? d.reasons.filter((r): r is string => typeof r === 'string') : [],
    note: str(d.note, 600),
    status,
    reviewed_by_name: str(d.reviewed_by_name, 120),
    reviewed_by_email: str(d.reviewed_by_email, 160),
    review_note: str(d.review_note, 600),
    created_at: iso(d.created_at),
    reviewed_at: d.reviewed_at ? iso(d.reviewed_at) : null,
  };
}

/**
 * Live nominations the signed-in user may see. Each query matches one branch of the
 * read rule (Firestore rejects a list query that the rules can't prove safe):
 * approved (everyone), own, own team (team leader), everything (manager / admin).
 */
export function subscribeFeaturedNominations(
  realUser: DemoUserProfile,
  onChange: (rows: FeaturedNomination[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const coll = collection(db, COLL);
  const email = realUser.email.toLowerCase();
  const isAll = isNominationReviewer(realUser);

  const queries = isAll
    ? [query(coll, limit(1000))]
    : [
        query(coll, where('status', '==', 'APPROVED'), limit(1000)),
        ...(realUser.role === 'VIEWER' ? [] : [query(coll, where('nominated_by_email', '==', email), limit(300))]),
      ];

  const buckets = queries.map(() => new Map<string, FeaturedNomination>());
  const emit = () => {
    const merged = new Map<string, FeaturedNomination>();
    buckets.forEach((b) => b.forEach((v, k) => merged.set(k, v)));
    onChange([...merged.values()].sort((a, b) => b.created_at.localeCompare(a.created_at)));
  };

  const unsubs = queries.map((q, i) =>
    onSnapshot(
      q,
      (snap) => {
        const m = new Map<string, FeaturedNomination>();
        snap.docs.forEach((d) => m.set(d.id, fromDoc(d.id, d.data())));
        buckets[i] = m;
        emit();
      },
      (err) => onError?.(err)
    )
  );
  return () => unsubs.forEach((u) => u());
}

export function unitFactsText(u: PropertyUnit): string {
  const price = u.price_egp > 0 ? `${u.price_egp.toLocaleString('en-US')} ج.م` : 'السعر عند التواصل';
  const area = u.area_sqm > 0 ? ` · ${u.area_sqm} م²` : '';
  return `${price}${area} · ${u.district}`.slice(0, 200);
}

export async function nominateFeaturedUnit(params: {
  unit: PropertyUnit;
  reasons: string[];
  note: string;
  realUser: DemoUserProfile;
  firebaseUid: string;
}): Promise<void> {
  const { unit, realUser } = params;
  const code = normalizeUnitCode(unit.code);
  const email = realUser.email.toLowerCase();
  const id = nominationId(code, email);
  const ref = doc(db, COLL, id);
  try {
    // A rejected nomination is cleared first so the rep can nominate again.
    const prev = await getDoc(ref);
    if (prev.exists()) {
      const st = prev.data().status;
      if (st === 'PENDING') throw new Error('الوحدة دي مترشحة منك بالفعل وبانتظار المراجعة');
      if (st === 'APPROVED') throw new Error('الوحدة دي مميزة بالفعل');
      await deleteDoc(ref);
    }
    await setDoc(ref, {
      unit_code: code,
      unit_id: String(unit.id).slice(0, 128),
      unit_title: str(unit.title || `${unit.unit_type} — ${unit.district}`, 200),
      unit_facts: unitFactsText(unit),
      nominated_by_uid: params.firebaseUid,
      nominated_by_email: email,
      nominated_by_email_key: emailToKey(email),
      nominated_by_name: str(realUser.display_name, 120),
      team_id: realUser.role === 'CEO' && !realUser.team_id ? 'independent' : teamOf(realUser),
      reasons: params.reasons.slice(0, 6).map((r) => str(r, 40)),
      note: str(params.note.trim(), 600),
      status: 'PENDING',
      reviewed_by_name: '',
      reviewed_by_email: '',
      review_note: '',
      created_at: serverTimestamp(),
      reviewed_at: null,
    });
  } catch (error) {
    if (error instanceof Error && !('code' in error)) throw error;
    handleFirestoreError(error, OperationType.CREATE, `${COLL}/${id}`);
  }
}

export async function reviewFeaturedNomination(
  nominationDocId: string,
  decision: 'APPROVED' | 'REJECTED',
  comment: string,
  reviewer: DemoUserProfile
): Promise<void> {
  try {
    await updateDoc(doc(db, COLL, nominationDocId), {
      status: decision,
      reviewed_by_name: str(reviewer.display_name, 120),
      reviewed_by_email: reviewer.email.toLowerCase(),
      review_note: str(comment.trim() || (decision === 'APPROVED' ? 'تم الاعتماد' : ''), 600),
      reviewed_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLL}/${nominationDocId}`);
  }
}

export async function withdrawFeaturedNomination(nominationDocId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, COLL, nominationDocId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLL}/${nominationDocId}`);
  }
}
