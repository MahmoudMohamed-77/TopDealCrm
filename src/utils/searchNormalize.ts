import { normalizeAgentKey } from './adminMotherCsvParser';

const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

/**
 * Converts Arabic-Indic and Persian digits (٠-٩ / ۰-۹) to standard ASCII digits (0-9).
 */
export function normalizeDigits(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

/**
 * Normalizes Arabic & Latin text for tolerant, predictable search filtering:
 * - Converts Arabic-Indic digits to ASCII digits
 * - Strips Arabic diacritics (tashkeel) and tatweel (ـ)
 * - Unifies Alef variants (أ/إ/آ/ٱ -> ا), Teh Marbuta (ة -> ه), Alef Maksura (ى -> ي)
 * - Normalizes punctuation separators (- _ / \) and collapses whitespace
 */
export function normalizeSearchText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return normalizeDigits(raw)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // tashkeel + tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[-_/\\,،]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts only ASCII digits (after normalizing Arabic-Indic digits).
 */
export function extractDigits(raw: unknown): string {
  return normalizeDigits(raw).replace(/\D/g, '');
}

/**
 * Checks whether a haystack string matches a user search query.
 * Supports:
 * - Case-insensitive & Arabic-normalized matching
 * - Multi-word queries (all space-separated terms must match anywhere in haystack)
 * - Digit-only matching for formatted phone numbers / numeric unit codes (e.g. 012-2230-4636 vs 01222304636)
 */
export function matchesSearchText(haystack: string, query: string): boolean {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return true;

  const normHaystack = normalizeSearchText(haystack);
  if (normHaystack.includes(normQuery)) return true;

  // Multi-word AND matching (e.g., "حي اول متشطب" matches "الحي الأول - شقة متشطبة")
  const tokens = normQuery.split(' ').filter(Boolean);
  if (tokens.length > 1 && tokens.every((tok) => normHaystack.includes(tok))) {
    return true;
  }

  // Digit-only phone / code fallback (e.g., "012-2230-4636" or "٠١٢٢٢٣٠٤٦٣٦" matches "01222304636")
  const queryDigits = extractDigits(query);
  if (queryDigits.length >= 4 && !/[a-z\u0621-\u064A]/i.test(normQuery)) {
    const haystackDigits = extractDigits(haystack);
    if (haystackDigits.includes(queryDigits)) return true;
  }

  return false;
}

/**
 * Convenience helper to test a search query across multiple fields.
 */
export function matchesAnyField(fields: Array<unknown>, query: string): boolean {
  if (!query || !query.trim()) return true;
  const combined = fields
    .filter((f) => f !== null && f !== undefined && f !== '')
    .map((f) => String(f))
    .join(' ');
  return matchesSearchText(combined, query);
}

/**
 * Normalizes and matches a candidate sales agent name against a selected sales filter value.
 * Handles 'ALL', Arabic hamza/ta-marbuta/yaa differences, English↔Arabic aliases via normalizeAgentKey,
 * and composite agent labels (e.g. "عبده طه / شيماء طه").
 */
export function matchesSalesAgent(
  candidate: string | null | undefined,
  selectedSales: string | null | undefined
): boolean {
  const rawFilter = (selectedSales || '').trim();
  if (!rawFilter || rawFilter.toUpperCase() === 'ALL') return true;

  const rawCandidate = (candidate || '').trim();
  if (!rawCandidate) return false;

  const filterKey = normalizeAgentKey(rawFilter);
  const candidateKey = normalizeAgentKey(rawCandidate);
  if (filterKey && candidateKey && filterKey === candidateKey) return true;

  // Handle composite/shared sales strings like "عبده طه / شيماء طه" or "عبده طه + سيف"
  const parts = rawCandidate
    .split(/[/+&،,]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1 && parts.some((p) => normalizeAgentKey(p) === filterKey)) {
    return true;
  }

  // Normalized text fallback
  const normFilter = normalizeSearchText(rawFilter);
  const normCandidate = normalizeSearchText(rawCandidate);
  if (normFilter && normCandidate === normFilter) return true;
  if (filterKey && normCandidate.includes(filterKey)) return true;

  return false;
}

/**
 * Deduplicates sales agent names by normalized key while keeping the cleanest Arabic display label.
 */
export function deduplicateSalesNames(names: Array<string | null | undefined>): string[] {
  const byKey = new Map<string, string>();
  for (const raw of names) {
    const trimmed = (raw || '').trim();
    if (!trimmed || trimmed === 'غير محدد') continue;
    const key = normalizeAgentKey(trimmed);
    if (!key) continue;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, trimmed);
    } else {
      // Prefer Arabic display label over Latin alias
      const existingHasArabic = /[\u0600-\u06FF]/.test(existing);
      const currentHasArabic = /[\u0600-\u06FF]/.test(trimmed);
      if (!existingHasArabic && currentHasArabic) {
        byKey.set(key, trimmed);
      }
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b, 'ar'));
}
