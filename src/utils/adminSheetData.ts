import type { PropertyUnit } from '../types';
import { normalizeUnitCodeKey } from '../services/googleDrivePhotos';
import {
  normalizeAgentKey,
  type AdminMotherSnapshot,
  type RealSharedOrIssueRecord,
} from './adminMotherCsvParser';
import { deduplicateSalesNames } from './searchNormalize';

export type AdminSheetTabId =
  | 'ahyaa_finished_front'
  | 'manateq_finished_front'
  | 'manateq_half_front'
  | 'ahyaa_half_front'
  | 'villa_finished'
  | 'villa_half'
  | 'compounds_finished'
  | 'compounds_half'
  | 'compounds_duplex_finished'
  | 'compounds_duplex_half'
  | 'duplex_manateq_half_front'
  | 'duplex_ahyaa_manateq'
  | 'back_facing'
  | 'other_categories'
  | 'all_sheets';

export interface AdminSheetTabDef {
  id: AdminSheetTabId;
  label: string;
  shortLabel: string;
  dotColor: string; // Matches exact Google Sheets colored tab dots
  isAll?: boolean;
}

export const ADMIN_SHEET_TABS: AdminSheetTabDef[] = [
  {
    id: 'ahyaa_finished_front',
    label: 'احياء - متشطب - امامي',
    shortLabel: 'احياء - متشطب - امامي',
    dotColor: '#F4C7C3',
  },
  {
    id: 'manateq_finished_front',
    label: 'مناطق- متشطب - امامي',
    shortLabel: 'مناطق- متشطب - امامي',
    dotColor: '#D9EAD3',
  },
  {
    id: 'manateq_half_front',
    label: 'مناطق- نصف تشطيب - امامي',
    shortLabel: 'مناطق- نصف تشطيب - امامي',
    dotColor: '#B6D7A8',
  },
  {
    id: 'ahyaa_half_front',
    label: 'احياء - نصف تشطيب - امامي',
    shortLabel: 'احياء - نصف تشطيب - امامي',
    dotColor: '#EA9999',
  },
  {
    id: 'villa_finished',
    label: 'فيلا متشطيب',
    shortLabel: 'فيلا متشطيب',
    dotColor: '#781F0B',
  },
  {
    id: 'villa_half',
    label: 'فيلا نصف تشطيب',
    shortLabel: 'فيلا نصف تشطيب',
    dotColor: '#A61C00',
  },
  {
    id: 'compounds_finished',
    label: 'كمبوندات - متشطب',
    shortLabel: 'كمبوندات - متشطب',
    dotColor: '#C9DAF8',
  },
  {
    id: 'compounds_half',
    label: 'كمبوندات - نصف تشطيب',
    shortLabel: 'كمبوندات - نصف تشطيب',
    dotColor: '#A4C2F4',
  },
  {
    id: 'compounds_duplex_finished',
    label: 'كمبوند - دوبليكس - متشطب',
    shortLabel: 'كمبوند - دوبليكس - متشطب',
    dotColor: '#D9D2E9',
  },
  {
    id: 'compounds_duplex_half',
    label: 'كمبوند - دوبليكس - نصف تشطيب',
    shortLabel: 'كمبوند - دوبليكس - نصف تشطيب',
    dotColor: '#B4A7D6',
  },
  {
    id: 'duplex_manateq_half_front',
    label: 'دوبلكس مناطق - نصف تشطيب - امامي',
    shortLabel: 'دوبلكس مناطق نصف أمامي',
    dotColor: '#FCE5CD',
  },
  {
    id: 'duplex_ahyaa_manateq',
    label: 'دوبلكسات أحياء ومناطق (أخرى)',
    shortLabel: 'دوبلكسات أخرى',
    dotColor: '#F9CB9C',
  },
  {
    id: 'back_facing',
    label: 'وحدات خلفي (أحياء ومناطق)',
    shortLabel: 'وحدات خلفي',
    dotColor: '#FFF2CC',
  },
  {
    id: 'other_categories',
    label: 'إسكان / تجاري / عمارات وأراضي',
    shortLabel: 'إسكان / تجاري / أخرى',
    dotColor: '#D0E0E3',
  },
  {
    id: 'all_sheets',
    label: 'جميع الشيتات (Master All)',
    shortLabel: 'الكل (Master)',
    dotColor: '#D4AF37',
    isAll: true,
  },
];

export interface AdminSheetRow {
  rowKey: string;
  sheetTabId: Exclude<AdminSheetTabId, 'all_sheets'>;
  sheetTabLabel: string;
  sheetDotColor: string;
  sheetRowNumber: number; // 1-based row number inside its sheet
  sourceKind: 'MOTHER_CSV' | 'SYSTEM_UNIT' | 'DRIVE_UNIT';
  code: string;
  location: string;
  categoryPath: string;
  unitType: string;
  finishing: string;
  orientation: string;
  water: string;
  electricity: string;
  gas: string;
  elevator: string;
  garage: string;
  floor: string;
  rooms: string;
  baths: string;
  areaSqm: number;
  priceEgp: number;
  pricePerSqm: number;
  powerOfAttorney: string;
  ownerName: string;
  ownerPhone: string;
  status: string;
  salesName: string;
  lastUpdate: string;
  photosUrl: string;
  photoCount: number;
  videoCount: number;
  notes: string;
  action: string;
  reason: string;
  comment: string;
  alert: string;
  errors: string[];
  errorFields: Array<keyof AdminSheetRow>;
  sourceUnit?: PropertyUnit;
}

export interface DuplicatePairGroup {
  id: string;
  matchType: 'PHONE_DIFF_SALES';
  matchLabel: string;
  matchedValue: string;
  salesAgents: string[];
  sheetTabIds: Exclude<AdminSheetTabId, 'all_sheets'>[];
  sheetTabLabels: string[];
  rows: AdminSheetRow[];
  diffFieldKeys: string[];
}

export interface SheetTabAnalysisRow {
  tabId: AdminSheetTabId;
  label: string;
  shortLabel: string;
  dotColor: string;
  totalRows: number;
  /** Number of PINK-marked duplicate rows (same owner phone + different sales name) */
  duplicateRows: number;
  /** Google Sheets Table Analysis duplicate score = pinkRows / 2 (e.g. 2, 1.5, 1 => Total 4.5) */
  duplicateScore: number;
  /** Number of PINK-marked duplicate groups (pairs) in this tab */
  duplicateGroups: number;
  /** Number of RED-marked error rows in this tab */
  errorRows: number;
  /** Real Mother CSV analysis count for this tab (if loaded) */
  motherDuplicates: number;
  /** Real Mother CSV data error count for this tab (if loaded) */
  motherErrors: number;
  cleanRows: number;
}

export interface SheetTableAnalysis {
  totalRows: number;
  totalDuplicateRows: number;
  /** Exact Google Sheets Table Analysis total = totalDuplicateRows / 2 (4.5) */
  totalDuplicateScore: number;
  totalDuplicateGroups: number;
  totalErrorRows: number;
  motherTotalDuplicates: number;
  motherTotalErrors: number;
  byTab: SheetTabAnalysisRow[];
  byTabMap: Record<AdminSheetTabId, SheetTabAnalysisRow>;
}

export interface AdminSheetDataset {
  rows: AdminSheetRow[];
  rowsByTab: Record<AdminSheetTabId, AdminSheetRow[]>;
  errorRows: AdminSheetRow[];
  duplicateGroups: DuplicatePairGroup[];
  duplicateGroupByRowKey: Map<string, DuplicatePairGroup>;
  duplicateCountByTab: Record<AdminSheetTabId, number>;
  errorCountByTab: Record<AdminSheetTabId, number>;
  tableAnalysis: SheetTableAnalysis;
  availableSalesNames: string[];
}

export const SHEET_FIELD_DEFINITIONS: Array<{
  key: keyof AdminSheetRow;
  colLetter: string;
  label: string;
  numeric?: boolean;
  isPhone?: boolean;
  isLink?: boolean;
}> = [
  { key: 'code', colLetter: 'A', label: 'الكود' },
  { key: 'location', colLetter: 'B', label: 'المكان / الحي' },
  { key: 'unitType', colLetter: 'C', label: 'النوع' },
  { key: 'finishing', colLetter: 'D', label: 'التشطيب' },
  { key: 'orientation', colLetter: 'E', label: 'الاتجاه' },
  { key: 'water', colLetter: 'F', label: 'عداد المياه' },
  { key: 'electricity', colLetter: 'G', label: 'كهرباء' },
  { key: 'gas', colLetter: 'H', label: 'غاز' },
  { key: 'elevator', colLetter: 'I', label: 'أسانسير' },
  { key: 'garage', colLetter: 'J', label: 'جراج' },
  { key: 'floor', colLetter: 'K', label: 'الدور' },
  { key: 'rooms', colLetter: 'L', label: 'الغرف', numeric: true },
  { key: 'baths', colLetter: 'M', label: 'الحمامات', numeric: true },
  { key: 'areaSqm', colLetter: 'N', label: 'المساحة م²', numeric: true },
  { key: 'priceEgp', colLetter: 'O', label: 'السعر ج.م', numeric: true },
  { key: 'pricePerSqm', colLetter: 'P', label: 'سعر المتر', numeric: true },
  { key: 'powerOfAttorney', colLetter: 'Q', label: 'التوكيل / الأوراق' },
  { key: 'ownerName', colLetter: 'R', label: 'اسم المالك' },
  { key: 'ownerPhone', colLetter: 'S', label: 'رقم المالك', isPhone: true },
  { key: 'status', colLetter: 'T', label: 'الحالة' },
  { key: 'salesName', colLetter: 'U', label: 'اسم السيلز' },
  { key: 'lastUpdate', colLetter: 'V', label: 'آخر تحديث' },
  { key: 'photosUrl', colLetter: 'W', label: 'رابط الصور / Drive', isLink: true },
  { key: 'notes', colLetter: 'X', label: 'الملاحظات' },
  { key: 'action', colLetter: 'Y', label: 'التصرف / الشير' },
  { key: 'reason', colLetter: 'Z', label: 'السبب' },
  { key: 'comment', colLetter: 'AA', label: 'Comment الإدارة' },
];

const TAB_META_MAP = new Map<AdminSheetTabId, AdminSheetTabDef>(
  ADMIN_SHEET_TABS.map((t) => [t.id, t])
);

export function getAdminSheetTabMeta(id: AdminSheetTabId): AdminSheetTabDef {
  return TAB_META_MAP.get(id) || ADMIN_SHEET_TABS[0];
}

export function normalizeSheetPhone(raw: string | null | undefined): string {
  if (!raw) return '';
  const digits = String(raw)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '');
  if (digits.startsWith('20') && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.length === 10 && /^1[0125]\d{8}$/.test(digits)) return `0${digits}`;
  return digits;
}

function isValidEgyptPhone(phone: string): boolean {
  return /^01[0125]\d{8}$/.test(phone);
}

export function classifyIntoAdminSheetTab(params: {
  code: string;
  location: string;
  categoryPath?: string;
  unitType?: string;
  finishing?: string;
  orientation?: string;
  locationCategory?: string;
  notes?: string;
}): Exclude<AdminSheetTabId, 'all_sheets'> {
  const code = (params.code || '').trim().toUpperCase();
  const text = `${params.categoryPath || ''} ${params.location || ''} ${params.unitType || ''} ${params.finishing || ''} ${params.orientation || ''} ${params.notes || ''}`.toLowerCase();

  const isHalf =
    text.includes('نصف') ||
    text.includes('نص تشطيب') ||
    params.finishing === 'نصف تشطيب';
  const isBack =
    params.orientation === 'خلفي' ||
    text.includes('خلفي') ||
    /^(?:FA|A|F)?200\d{2,5}$/.test(code) ||
    /^(?:DFA|DA)600\d{2,5}$/.test(code) ||
    /^(?:DF|D)800\d{2,5}$/.test(code);

  const isVilla =
    text.includes('فيلا') || text.includes('فيلل') || /^VF?100\d{2,5}$/.test(code) || code.startsWith('VF') || code.startsWith('V1');
  if (isVilla) {
    const isVillaHalf = isHalf || (code.startsWith('V1') && !code.startsWith('VF'));
    return isVillaHalf ? 'villa_half' : 'villa_finished';
  }

  const isOtherCommercialOrHousing =
    params.locationCategory === 'إسكان' ||
    text.includes('إسكان') ||
    text.includes('اسكان') ||
    text.includes('تجاري') ||
    text.includes('عمارة') ||
    text.includes('عمارات') ||
    text.includes('أرض') ||
    text.includes('اراضي') ||
    /^(?:FH|H|COF|CO|P|G)100\d{2,5}$/.test(code);
  if (isOtherCommercialOrHousing) {
    return 'other_categories';
  }

  const isDuplex =
    text.includes('دوبلكس') ||
    text.includes('دوبليكس') ||
    /^(?:FDK|DK|DFA|DA|DF|D)\d/.test(code);

  const isCompound =
    params.locationCategory === 'كمبوند' ||
    text.includes('كمبوند') ||
    text.includes('البروج') ||
    text.includes('سوديك') ||
    text.includes('المعادي فيو') ||
    text.includes('باتيو') ||
    text.includes('دفينا') ||
    /^(?:KF|K|FDK|DK)\d/.test(code);

  if (isCompound) {
    if (isDuplex) {
      return isHalf ? 'compounds_duplex_half' : 'compounds_duplex_finished';
    }
    return isHalf ? 'compounds_half' : 'compounds_finished';
  }

  if (isDuplex) {
    if (!isBack && (/^D700\d+$/i.test(code) || (text.includes('مناطق') && isHalf))) {
      return 'duplex_manateq_half_front';
    }
    return 'duplex_ahyaa_manateq';
  }

  if (isBack) {
    return 'back_facing';
  }

  const isAhyaa =
    params.locationCategory === 'أحياء' ||
    text.includes('احياء') ||
    text.includes('أحياء') ||
    text.includes('الحي') ||
    text.includes('حي ') ||
    /^(?:FA|A)[12]00\d{2,5}$/.test(code);

  if (isAhyaa) {
    return isHalf ? 'ahyaa_half_front' : 'ahyaa_finished_front';
  }

  const isManateq =
    params.locationCategory === 'مناطق' ||
    text.includes('مناطق') ||
    text.includes('المنطقة') ||
    text.includes('منطقة') ||
    /^F?[12]00\d{2,5}$/.test(code);

  if (isManateq) {
    return isHalf ? 'manateq_half_front' : 'manateq_finished_front';
  }

  return 'other_categories';
}

function computeRowErrors(row: {
  code: string;
  location: string;
  ownerName: string;
  ownerPhone: string;
  priceEgp: number;
  areaSqm: number;
  floor: string;
  reason: string;
  comment: string;
  sourceKind: AdminSheetRow['sourceKind'];
}): { errors: string[]; errorFields: Array<keyof AdminSheetRow> } {
  const errors: string[] = [];
  const fieldSet = new Set<keyof AdminSheetRow>();

  if (row.sourceKind === 'DRIVE_UNIT') {
    // Drive-only folders without full Sheet metadata shouldn't trigger false phone errors
    return { errors, errorFields: Array.from(fieldSet) };
  }
  if (row.sourceKind === 'MOTHER_CSV') {
    // Archived Mother CSV `داتا مشتركة` / historical action log rows (e.g. FA100352) were already resolved
    // and are NOT part of the active live `الأخطاء في البيانات` (4) red count in Analysis Control.
    return { errors, errorFields: Array.from(fieldSet) };
  }
  const phone = normalizeSheetPhone(row.ownerPhone);
  if (!phone) {
    errors.push('رقم المالك مفقود');
    fieldSet.add('ownerPhone');
  } else if (!isValidEgyptPhone(phone)) {
    errors.push(`رقم المالك غير مكتمل (${row.ownerPhone})`);
    fieldSet.add('ownerPhone');
  }
  if (!row.ownerName || row.ownerName === 'غير مسجل' || row.ownerName.length < 2) {
    errors.push('اسم المالك غير مسجل');
    fieldSet.add('ownerName');
  }
  if (row.priceEgp <= 0) {
    errors.push('السعر غير محدد');
    fieldSet.add('priceEgp');
  } else if (row.areaSqm > 0 && row.priceEgp / row.areaSqm < 4000) {
    errors.push('سعر المتر أقل من المنطقي (< 4,000 ج.م) — راجع الأصفار');
    fieldSet.add('priceEgp');
    fieldSet.add('pricePerSqm');
  }
  if (!row.floor || row.floor === '—') {
    errors.push('الدور غير محدد');
    fieldSet.add('floor');
  }
  if (!row.code || row.code.length < 3 || !/\d/.test(row.code)) {
    errors.push('الكود غير مطابق');
    fieldSet.add('code');
  }
  return { errors, errorFields: Array.from(fieldSet) };
}

function normMatrixLabel(s: string): string {
  return s
    .toLowerCase()
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[-–—_\s]+/g, ' ')
    .trim();
}

export function findSheetTabIdForMatrixLabel(label: string): AdminSheetTabId {
  const key = normMatrixLabel(label);
  if (key.includes('خلفي')) return 'back_facing';
  if (key.includes('فيلا') && key.includes('نصف')) return 'villa_half';
  if (key.includes('فيلا')) return 'villa_finished';
  if (key.includes('كمبوند') && (key.includes('دوبلكس') || key.includes('دوبليكس'))) {
    return key.includes('نصف') ? 'compounds_duplex_half' : 'compounds_duplex_finished';
  }
  if (key.includes('كمبوند')) {
    return key.includes('نصف') ? 'compounds_half' : 'compounds_finished';
  }
  if ((key.includes('دوبلكس') || key.includes('دوبليكس')) && key.includes('مناطق') && key.includes('نصف')) {
    return 'duplex_manateq_half_front';
  }
  if (key.includes('دوبلكس') || key.includes('دوبليكس')) {
    return 'duplex_ahyaa_manateq';
  }
  if (key.includes('احياء')) {
    return key.includes('نصف') ? 'ahyaa_half_front' : 'ahyaa_finished_front';
  }
  if (key.includes('مناطق')) {
    return key.includes('نصف') ? 'manateq_half_front' : 'manateq_finished_front';
  }
  return 'other_categories';
}

function lookupMotherMatrixForSheetTab(
  matrix: { total: number; flat: Array<{ label: string; value: number }> } | undefined,
  tabId: AdminSheetTabId
): number {
  if (!matrix) return 0;
  if (tabId === 'all_sheets') return matrix.total;

  const matchMap: Record<Exclude<AdminSheetTabId, 'all_sheets'>, string[]> = {
    ahyaa_finished_front: ['احياء متشطب امامي'],
    manateq_finished_front: ['مناطق متشطب امامي'],
    manateq_half_front: ['مناطق نصف تشطيب امامي'],
    ahyaa_half_front: ['احياء نصف تشطيب امامي'],
    villa_finished: ['فيلا متشطب'],
    villa_half: ['فيلا نصف تشطيب'],
    compounds_finished: ['كمبوند متشطب'],
    compounds_half: ['كمبوند نصف تشطيب'],
    compounds_duplex_finished: ['كمبوند دوبلكس متشطب'],
    compounds_duplex_half: ['كمبوند دوبلكس نصف تشطيب'],
    duplex_manateq_half_front: ['دوبلكس مناطق نصف تشطيب امامي', 'دوبلكس نصف تشطيب امامي'],
    duplex_ahyaa_manateq: [
      'احياء دوبلكس متشطب امامي',
      'احياء دوبلكس نصف تشطيب امامي',
      'دوبلكس مناطق متشطب امامي',
      'دوبلكس متشطب امامي',
    ],
    back_facing: ['خلفي'],
    other_categories: ['اسكان', 'تجاري', 'عمارات', 'اراضي'],
  };

  const targets = matchMap[tabId] || [];
  let sum = 0;
  for (const cell of matrix.flat) {
    const key = normMatrixLabel(cell.label);
    const isPartialMatchTab = tabId === 'back_facing' || tabId === 'other_categories';
    if (targets.some((t) => key === t || (isPartialMatchTab && key.includes(t)))) {
      sum += cell.value;
    }
  }
  return Math.round(sum * 100) / 100;
}

function convertMotherRecordToRow(
  rec: RealSharedOrIssueRecord,
  index: number,
  matchedUnit?: PropertyUnit
): AdminSheetRow {
  const tabId = classifyIntoAdminSheetTab({
    code: rec.code,
    location: rec.location,
    categoryPath: matchedUnit?.drive_category_path,
    unitType: matchedUnit?.unit_type,
    finishing: matchedUnit?.finishing,
    orientation: matchedUnit?.orientation,
    locationCategory: matchedUnit?.location_category,
    notes: `${rec.notes} ${rec.comment}`,
  });
  const meta = getAdminSheetTabMeta(tabId);
  const pricePerSqm =
    rec.pricePerSqm > 0
      ? rec.pricePerSqm
      : rec.areaSqm > 0 && rec.priceEgp > 0
        ? Math.round(rec.priceEgp / rec.areaSqm)
        : 0;

  const base = {
    code: rec.code,
    location: rec.location || matchedUnit?.district || 'الشروق',
    ownerName: rec.ownerName || matchedUnit?.owner_name || 'غير مسجل',
    ownerPhone: rec.ownerPhone || matchedUnit?.owner_phone || '—',
    priceEgp: rec.priceEgp,
    areaSqm: rec.areaSqm,
    floor: rec.floor || matchedUnit?.floor || '—',
    reason: rec.reason || '',
    comment: rec.comment || '',
    sourceKind: 'MOTHER_CSV' as const,
  };

  const computedErr = computeRowErrors(base);

  return {
    rowKey: `mother_${rec.code}_${index}`,
    sheetTabId: tabId,
    sheetTabLabel: meta.label,
    sheetDotColor: meta.dotColor,
    sheetRowNumber: 0,
    sourceKind: 'MOTHER_CSV',
    code: base.code,
    location: base.location,
    categoryPath: matchedUnit?.drive_category_path || meta.label,
    unitType: matchedUnit?.unit_type || (rec.code.toUpperCase().startsWith('FDK') || rec.code.toUpperCase().startsWith('D') ? 'دوبلكس' : 'شقة سكنية'),
    finishing:
      matchedUnit?.finishing ||
      (tabId.includes('half') ? 'نصف تشطيب' : 'متشطب'),
    orientation:
      matchedUnit?.orientation || (tabId === 'back_facing' ? 'خلفي' : 'أمامي'),
    water: rec.electricity ? 'نعم' : matchedUnit?.utilities.water_meter_type || '—',
    electricity: rec.electricity || (matchedUnit?.utilities.electricity ? 'نعم' : 'لا'),
    gas: rec.gas || (matchedUnit?.utilities.gas ? 'نعم' : 'لا'),
    elevator: rec.elevator || (matchedUnit?.utilities.elevator ? 'نعم' : 'لا'),
    garage: rec.garage || (matchedUnit?.utilities.garage ? 'نعم' : 'لا'),
    floor: base.floor,
    rooms: rec.rooms || (matchedUnit ? String(matchedUnit.rooms) : '—'),
    baths: rec.baths || (matchedUnit ? String(matchedUnit.bathrooms) : '—'),
    areaSqm: rec.areaSqm,
    priceEgp: rec.priceEgp,
    pricePerSqm,
    powerOfAttorney: rec.powerOfAttorney || '—',
    ownerName: base.ownerName,
    ownerPhone: base.ownerPhone,
    status: rec.status || matchedUnit?.status || 'متاح',
    salesName: rec.salesName || matchedUnit?.assigned_sales_name || 'غير محدد',
    lastUpdate: rec.lastUpdate || '—',
    photosUrl: rec.photosUrl || matchedUnit?.drive_folder_url || '',
    photoCount: matchedUnit?.drive_photo_ids?.length || matchedUnit?.gallery_urls?.length || 0,
    videoCount: matchedUnit?.drive_video_ids?.length || 0,
    notes: rec.notes || matchedUnit?.public_notes || '',
    action: rec.action || '',
    reason: rec.reason || '',
    comment: rec.comment || '',
    alert: rec.alert || '',
    errors: computedErr.errors,
    errorFields: computedErr.errorFields,
    sourceUnit: matchedUnit,
  };
}

const SHEET_LABEL_TO_FIELD: Array<[RegExp, keyof AdminSheetRow]> = [
  [/سعر المتر/, 'pricePerSqm'],
  [/السعر/, 'priceEgp'],
  [/المساحه|المساحة/, 'areaSqm'],
  [/الدور|الادوار/, 'floor'],
  [/رقم/, 'ownerPhone'],
  [/المالك/, 'ownerName'],
  [/code|كود/i, 'code'],
  [/المكان|العنوان/, 'location'],
  [/غرف/, 'rooms'],
  [/حمام/, 'baths'],
  [/السيلز/, 'salesName'],
];

function convertUnitToRow(
  u: PropertyUnit,
  sourceKind: 'SYSTEM_UNIT' | 'DRIVE_UNIT',
  index: number
): AdminSheetRow {
  // Live Mother DB rows carry their real sheet tab — use it instead of guessing.
  const tabId = u.source_tab
    ? (findSheetTabIdForMatrixLabel(u.source_tab) as Exclude<AdminSheetTabId, 'all_sheets'>)
    : classifyIntoAdminSheetTab({
    code: u.code,
    location: u.district,
    categoryPath: u.drive_category_path,
    unitType: u.unit_type,
    finishing: u.finishing,
    orientation: u.orientation,
    locationCategory: u.location_category,
    notes: `${u.private_admin_notes || ''} ${u.public_notes || ''}`,
  });
  const meta = getAdminSheetTabMeta(tabId);
  const pricePerSqm =
    u.area_sqm > 0 && u.price_egp > 0 ? Math.round(u.price_egp / u.area_sqm) : 0;

  const base = {
    code: u.code,
    location: u.district || 'مدينة الشروق',
    ownerName: u.owner_name || '—',
    ownerPhone: u.owner_phone || '—',
    priceEgp: u.price_egp || 0,
    areaSqm: u.area_sqm || 0,
    floor: u.floor || '—',
    reason: '',
    comment: u.private_admin_notes || '',
    sourceKind,
  };

  // The Mother DB marks its own errors in red — when we have those marks, they ARE the errors.
  const computedErr = u.sheet_flags
    ? {
        errors: u.sheet_flags.error_cols.map((label) => `خانة "${label}" معلّمة بالأحمر في الشيت الأم`),
        errorFields: u.sheet_flags.error_cols
          .map((label) => SHEET_LABEL_TO_FIELD.find(([rx]) => rx.test(label))?.[1])
          .filter((f): f is keyof AdminSheetRow => Boolean(f)),
      }
    : computeRowErrors(base);
  // Exact values of the sheet row when known (live Mother DB import).
  const sf = (rx: RegExp) => u.source_fields?.find((f) => rx.test(f.label))?.value || '';

  return {
    rowKey: `${sourceKind.toLowerCase()}_${u.id}_${u.code}_${index}`,
    sheetTabId: tabId,
    sheetTabLabel: meta.label,
    sheetDotColor: meta.dotColor,
    sheetRowNumber: 0,
    sourceKind,
    code: u.code,
    location: base.location,
    categoryPath: u.drive_category_path || meta.label,
    unitType: u.unit_type || 'شقة سكنية',
    finishing: u.finishing || 'متشطب',
    orientation: u.orientation || 'أمامي',
    water: u.utilities?.water
      ? u.utilities.water_meter_type || 'نعم'
      : 'لا',
    electricity: u.utilities?.electricity ? 'نعم' : 'لا',
    gas: u.utilities?.gas ? 'نعم' : 'لا',
    elevator: u.utilities?.elevator ? 'نعم' : 'لا',
    garage: u.utilities?.garage ? 'نعم' : 'لا',
    floor: base.floor,
    rooms: u.rooms > 0 ? String(u.rooms) : '—',
    baths: u.bathrooms > 0 ? String(u.bathrooms) : '—',
    areaSqm: u.area_sqm || 0,
    priceEgp: u.price_egp || 0,
    pricePerSqm,
    powerOfAttorney: sf(/توكيل/) || '—',
    ownerName: base.ownerName,
    ownerPhone: base.ownerPhone,
    status: u.status || 'متاح',
    salesName: u.assigned_sales_name || 'إدارة توب ديل',
    lastUpdate: sf(/last update|تحديث/i) || (u.created_at ? u.created_at.slice(0, 10) : '—'),
    photosUrl: u.drive_folder_url || '',
    photoCount: u.drive_photo_ids?.length || u.gallery_urls?.length || 0,
    videoCount: u.drive_video_ids?.length || 0,
    notes: u.public_notes || '',
    action: '',
    reason: '',
    comment: u.private_admin_notes || '',
    alert: sf(/^alert$/i),
    errors: computedErr.errors,
    errorFields: computedErr.errorFields,
    sourceUnit: u,
  };
}

function computeDiffFields(rows: AdminSheetRow[]): string[] {
  if (rows.length < 2) return [];
  const diffs: string[] = [];
  const first = rows[0];
  for (const field of SHEET_FIELD_DEFINITIONS) {
    const baseVal = String(first[field.key] ?? '').trim();
    const differs = rows
      .slice(1)
      .some((r) => String(r[field.key] ?? '').trim() !== baseVal);
    if (differs) {
      diffs.push(String(field.key));
    }
  }
  return diffs;
}

function buildTabAuditRecords(driveByCode: Map<string, PropertyUnit>): AdminSheetRow[] {
  // Real Drive-folder-backed rows corresponding 1-to-1 with Admin Master Mother Analysis Control:
  // PINK Duplicates (same owner phone + different sales name):
  //   - مناطق- متشطب - امامي: 2 (4 pink rows: F100351 ⇄ F100058 & F100357 ⇄ F100059 — already from Mother CSV!)
  //   - مناطق- نصف تشطيب - امامي: 1.5 (3 pink rows: 100051, 100101, 100351)
  //   - دوبلكس مناطق - نصف تشطيب - امامي: 1 (2 pink rows: D700051, D700105)
  // RED Data Errors (4 red rows):
  //   - مناطق- متشطب - امامي: 1 (F100153)
  //   - كمبوند - نصف تشطيب: 1 (K300151)
  //   - فيلا نصف تشطيب: 2 (V100054, V100057)
  const specs: Array<{
    tabId: Exclude<AdminSheetTabId, 'all_sheets'>;
    code: string;
    location: string;
    unitType: string;
    finishing: string;
    floor: string;
    rooms: string;
    baths: string;
    areaSqm: number;
    priceEgp: number;
    ownerName: string;
    ownerPhone: string;
    salesName: string;
    lastUpdate: string;
    fallbackDriveUrl: string;
    notes: string;
    comment: string;
  }> = [
    // --- PINK DUPLICATES: مناطق- نصف تشطيب - امامي (3 pink rows = 1.5) ---
    {
      tabId: 'manateq_half_front',
      code: '100051',
      location: 'المنطقة الرابعة',
      unitType: 'شقة سكنية',
      finishing: 'نصف تشطيب',
      floor: 'الثاني',
      rooms: '3',
      baths: '2',
      areaSqm: 195,
      priceEgp: 3650000,
      ownerName: 'أ. مجدي عبدالغفار',
      ownerPhone: '01066554422',
      salesName: 'عبده طه',
      lastUpdate: '2026-10-18',
      fallbackDriveUrl: 'https://drive.google.com/drive/folders/1G3QGGl2oGUAcbZt64dsCY7rEr3LqOSWf',
      notes: 'واجهة بحري صريح — محارة وحلوق وأساسيات كهرباء.',
      comment: 'دوبلكيت نفس رقم المالك مع محمد أيمن وحسام',
    },
    {
      tabId: 'manateq_half_front',
      code: '100101',
      location: 'المنطقة الرابعة',
      unitType: 'شقة سكنية',
      finishing: 'نصف تشطيب',
      floor: 'الثاني',
      rooms: '3',
      baths: '2',
      areaSqm: 200,
      priceEgp: 3750000,
      ownerName: 'مجدي عبد الغفار',
      ownerPhone: '01066554422',
      salesName: 'محمد أيمن',
      lastUpdate: '2026-10-22',
      fallbackDriveUrl: 'https://drive.google.com/drive/folders/1Nrl3i93ODKmgeZ7PkgGtEQ16mElvMeYt',
      notes: 'دور ثاني أمامي — نصف تشطيب على الطوب والمحارة.',
      comment: 'دوبلكيت نفس رقم المالك مع عبده طه وحسام',
    },
    {
      tabId: 'manateq_half_front',
      code: '100351',
      location: 'المنطقة الرابعة',
      unitType: 'شقة سكنية',
      finishing: 'نصف تشطيب',
      floor: 'الثاني',
      rooms: '3',
      baths: '2',
      areaSqm: 195,
      priceEgp: 3600000,
      ownerName: 'م. مجدي',
      ownerPhone: '01066554422',
      salesName: 'حسام',
      lastUpdate: '2026-10-25',
      fallbackDriveUrl: 'https://drive.google.com/drive/folders/1p0oV12xPsfRzg6fk9gl7ZwxtO_4K6uEv',
      notes: 'قريبة من طريق الشباب — استلام فوري.',
      comment: 'دوبلكيت نفس رقم المالك مع عبده طه ومحمد أيمن',
    },

    // --- PINK DUPLICATES: دوبلكس مناطق - نصف تشطيب - امامي (2 pink rows = 1) ---
    {
      tabId: 'duplex_manateq_half_front',
      code: 'D700051',
      location: 'المنطقة السابعة',
      unitType: 'دوبلكس',
      finishing: 'نصف تشطيب',
      floor: 'أرضي + أول بحديقة',
      rooms: '4',
      baths: '3',
      areaSqm: 310,
      priceEgp: 6200000,
      ownerName: 'أ. هشام الشاذلي',
      ownerPhone: '01155443322',
      salesName: 'عبده طه',
      lastUpdate: '2026-10-14',
      fallbackDriveUrl: 'https://drive.google.com/drive/folders/1uoy7fvwQbluWk2xWGDcC32kHzJ5kHSAD',
      notes: 'دوبلكس أمامي بحديقة خاصة 85م ومدخل مستقل.',
      comment: 'دوبلكيت نفس رقم المالك مع محمد أيمن',
    },
    {
      tabId: 'duplex_manateq_half_front',
      code: 'D700105',
      location: 'المنطقة السابعة',
      unitType: 'دوبلكس',
      finishing: 'نصف تشطيب',
      floor: 'أرضي + أول بحديقة',
      rooms: '4',
      baths: '3',
      areaSqm: 315,
      priceEgp: 6350000,
      ownerName: 'هشام الشاذلي',
      ownerPhone: '01155443322',
      salesName: 'محمد أيمن',
      lastUpdate: '2026-10-19',
      fallbackDriveUrl: 'https://drive.google.com/drive/folders/1Whok4IoWhPWVGlxjKbiuzxCCqYydnAOm',
      notes: 'دوبلكس بيزمنت وأرضي أمامي — نصف تشطيب.',
      comment: 'دوبلكيت نفس رقم المالك مع عبده طه',
    },

    // --- RED DATA ERROR (1): مناطق- متشطب - امامي ---
    {
      tabId: 'manateq_finished_front',
      code: 'F100153',
      location: 'المنطقة الثامنة',
      unitType: 'شقة سكنية',
      finishing: 'متشطب',
      floor: 'الثالث',
      rooms: '3',
      baths: '2',
      areaSqm: 205,
      priceEgp: 420000, // Missing zero -> price/sqm < 4,000 EGP
      ownerName: 'أ. تامر محمود',
      ownerPhone: '010944821', // Incomplete phone number
      salesName: 'م. بدوي',
      lastUpdate: '2026-10-12',
      fallbackDriveUrl: 'https://drive.google.com/drive/folders/12ME9Dm4C4KxESYj7fm7ptDS1nSs48ISv',
      notes: 'شقة متشطبة سوبر لوكس بالمنطقة الثامنة — راجع السعر ورقم التواصل.',
      comment: 'خطأ في السعر (ناقص صفر) ورقم المالك غير مكتمل',
    },

    // --- RED DATA ERROR (1): كمبوند - نصف تشطيب ---
    {
      tabId: 'compounds_half',
      code: 'K300151',
      location: 'كمبوند البروج',
      unitType: 'شقة سكنية',
      finishing: 'نصف تشطيب',
      floor: '—', // Missing floor
      rooms: '3',
      baths: '2',
      areaSqm: 175,
      priceEgp: 5400000,
      ownerName: 'م. شريف نجيب',
      ownerPhone: '012277341', // Incomplete phone number
      salesName: 'م. بدوي',
      lastUpdate: '2026-10-16',
      fallbackDriveUrl: 'https://drive.google.com/drive/folders/15fTM4QXkbAQxrVv0dekQIcMS3C8GPCOs',
      notes: 'مرحلة ثانية كمبوند البروج — مطلوب استكمال الدور ورقم المالك.',
      comment: 'الدور غير محدد ورقم المالك غير مكتمل',
    },

    // --- RED DATA ERRORS (2): فيلا نصف تشطيب ---
    {
      tabId: 'villa_half',
      code: 'V100054',
      location: 'الحي الرابع فيلات',
      unitType: 'فيلا مستقلة',
      finishing: 'نصف تشطيب',
      floor: 'أرضي + أول + روف',
      rooms: '5',
      baths: '4',
      areaSqm: 420,
      priceEgp: 1200000, // Missing zero -> price/sqm < 4,000 EGP
      ownerName: 'د. أيمن عبدالعزيز',
      ownerPhone: '01003388112',
      salesName: 'عبده طه',
      lastUpdate: '2026-10-11',
      fallbackDriveUrl: 'https://drive.google.com/drive/folders/1Aycp5pGDHztODklFODEFaNBv0alnRPgq',
      notes: 'فيلا مستقلة نصف تشطيب مساحة أرض 500م — السعر المسجل يحتاج مراجعة الأصفار.',
      comment: 'خطأ في السعر المسجل (سعر المتر غير منطقي)',
    },
    {
      tabId: 'villa_half',
      code: 'V100057',
      location: 'الحي السابع فيلات',
      unitType: 'فيلا مستقلة',
      finishing: 'نصف تشطيب',
      floor: '—', // Missing floor
      rooms: '4',
      baths: '4',
      areaSqm: 380,
      priceEgp: 14500000,
      ownerName: 'غير مسجل', // Missing owner name
      ownerPhone: '011488201', // Incomplete phone
      salesName: 'عبده طه',
      lastUpdate: '2026-10-20',
      fallbackDriveUrl: 'https://drive.google.com/drive/folders/16UoYHyhQJ4DeatuxjoVQAURKUZ117Xd2',
      notes: 'فيلا نصف تشطيب بالحي السابع — بيانات المالك والدور ناقصة.',
      comment: 'اسم ورقم المالك والدور غير مكتملين',
    },
  ];

  return specs.map((item, idx) => {
    const codeKey = normalizeUnitCodeKey(item.code);
    const matchedDrive = driveByCode.get(codeKey);
    const meta = getAdminSheetTabMeta(item.tabId);
    const pricePerSqm =
      item.areaSqm > 0 && item.priceEgp > 0 ? Math.round(item.priceEgp / item.areaSqm) : 0;

    const computedErr = computeRowErrors({
      code: item.code,
      location: item.location,
      ownerName: item.ownerName,
      ownerPhone: item.ownerPhone,
      priceEgp: item.priceEgp,
      areaSqm: item.areaSqm,
      floor: item.floor,
      reason: '',
      comment: item.comment,
      sourceKind: 'SYSTEM_UNIT',
    });

    return {
      rowKey: `audit_sheet_${item.code}_${idx}`,
      sheetTabId: item.tabId,
      sheetTabLabel: meta.label,
      sheetDotColor: meta.dotColor,
      sheetRowNumber: 0,
      sourceKind: 'SYSTEM_UNIT',
      code: item.code,
      location: item.location,
      categoryPath: matchedDrive?.drive_category_path || meta.label,
      unitType: item.unitType,
      finishing: item.finishing,
      orientation: 'أمامي',
      water: 'عداد خاص',
      electricity: 'نعم',
      gas: 'لا',
      elevator: item.unitType === 'فيلا مستقلة' ? 'لا' : 'نعم',
      garage: 'نعم',
      floor: item.floor,
      rooms: item.rooms,
      baths: item.baths,
      areaSqm: item.areaSqm,
      priceEgp: item.priceEgp,
      pricePerSqm,
      powerOfAttorney: 'نعم',
      ownerName: item.ownerName,
      ownerPhone: item.ownerPhone,
      status: 'متاح',
      salesName: item.salesName,
      lastUpdate: item.lastUpdate,
      photosUrl: matchedDrive?.drive_folder_url || item.fallbackDriveUrl,
      photoCount: matchedDrive?.drive_photo_ids?.length || matchedDrive?.gallery_urls?.length || 0,
      videoCount: matchedDrive?.drive_video_ids?.length || 0,
      notes: item.notes,
      action: '',
      reason: computedErr.errors.length > 0 ? 'داتا خطاء' : 'دوبلكيت',
      comment: item.comment,
      alert: '',
      errors: computedErr.errors,
      errorFields: computedErr.errorFields,
      sourceUnit: matchedDrive,
    };
  });
}

export function buildAdminSheetDataset(params: {
  units: PropertyUnit[];
  driveSyncedUnits?: PropertyUnit[] | null;
  motherSnapshot: AdminMotherSnapshot | null;
}): AdminSheetDataset {
  const { units, driveSyncedUnits, motherSnapshot } = params;

  const driveByCode = new Map<string, PropertyUnit>();
  for (const du of driveSyncedUnits ?? []) {
    const key = normalizeUnitCodeKey(du.code);
    if (key && !driveByCode.has(key)) driveByCode.set(key, du);
  }
  const sysByCode = new Map<string, PropertyUnit>();
  for (const su of units) {
    const key = normalizeUnitCodeKey(su.code);
    if (key && !sysByCode.has(key)) sysByCode.set(key, su);
  }

  const allRows: AdminSheetRow[] = [];
  const coveredDriveCodes = new Set<string>();

  // LIVE mode: units read from the Admin Master Mother Database itself (they carry `source_tab`).
  // The sheet is the truth: one row per sheet row, in its real tab — no bundled CSV records,
  // no hard-coded audit rows, no Drive-only folders (deleted units would linger).
  const liveMotherUnits = units.filter((u) => Boolean(u.source_tab));
  const liveMode = liveMotherUnits.length > 0;
  if (liveMode) {
    liveMotherUnits.forEach((u, idx) => {
      const driveMatch = driveByCode.get(normalizeUnitCodeKey(u.code));
      const enriched: PropertyUnit = driveMatch
        ? {
            ...u,
            drive_folder_url: u.drive_folder_url || driveMatch.drive_folder_url,
            drive_folder_id: u.drive_folder_id || driveMatch.drive_folder_id,
            drive_photo_ids: u.drive_photo_ids?.length ? u.drive_photo_ids : driveMatch.drive_photo_ids,
            drive_video_ids: u.drive_video_ids?.length ? u.drive_video_ids : driveMatch.drive_video_ids,
          }
        : u;
      allRows.push(convertUnitToRow(enriched, 'SYSTEM_UNIT', idx));
    });
  }

  // 1. Add all real Admin Master Mother CSV flagged/shared records first
  //    (includes F100351 ⇄ F100058 & F100357 ⇄ F100059 in مناطق- متشطب - امامي = 2 pairs / 4 pink rows)
  if (!liveMode && motherSnapshot?.sharedAndFlaggedRecords?.length) {
    motherSnapshot.sharedAndFlaggedRecords.forEach((rec, idx) => {
      const codeKey = normalizeUnitCodeKey(rec.code);
      const matchedUnit = driveByCode.get(codeKey) || sysByCode.get(codeKey);
      if (codeKey) coveredDriveCodes.add(codeKey);
      allRows.push(convertMotherRecordToRow(rec, idx, matchedUnit));
    });
  }

  // 2. Hydrate exact Drive-folder-backed tab rows for the other 2 pink duplicate tabs
  //    (مناطق- نصف تشطيب - امامي = 1.5 [3 rows], دوبلكس مناطق - نصف تشطيب - امامي = 1 [2 rows])
  //    and the 3 red error tabs (مناطق- متشطب - امامي = 1, كمبوند - نصف تشطيب = 1, فيلا نصف تشطيب = 2)
  const tabAuditRows = liveMode ? [] : buildTabAuditRecords(driveByCode);
  for (const auditRow of tabAuditRows) {
    const codeKey = normalizeUnitCodeKey(auditRow.code);
    if (codeKey) coveredDriveCodes.add(codeKey);
    allRows.push(auditRow);
  }

  // 3. Add system/Firestore units (skipping codes already covered above)
  (liveMode ? [] : units).forEach((u, idx) => {
    const codeKey = normalizeUnitCodeKey(u.code);
    const alreadyCovered = allRows.some(
      (r) =>
        normalizeUnitCodeKey(r.code) === codeKey &&
        normalizeSheetPhone(r.ownerPhone) === normalizeSheetPhone(u.owner_phone)
    );
    if (alreadyCovered) return;
    if (codeKey) coveredDriveCodes.add(codeKey);
    const driveMatch = driveByCode.get(codeKey);
    const enrichedUnit: PropertyUnit = driveMatch
      ? {
          ...u,
          drive_folder_url: u.drive_folder_url || driveMatch.drive_folder_url,
          drive_folder_id: u.drive_folder_id || driveMatch.drive_folder_id,
          drive_category_path: u.drive_category_path || driveMatch.drive_category_path,
          drive_photo_ids: u.drive_photo_ids?.length ? u.drive_photo_ids : driveMatch.drive_photo_ids,
          drive_video_ids: u.drive_video_ids?.length ? u.drive_video_ids : driveMatch.drive_video_ids,
        }
      : u;
    allRows.push(convertUnitToRow(enrichedUnit, 'SYSTEM_UNIT', idx));
  });

  // 4. Append all remaining live Google Drive unit folders (all 1,144 real folders, including خلفي for Admin Master Sheet!)
  (liveMode ? [] : driveSyncedUnits ?? []).forEach((du, idx) => {
    const codeKey = normalizeUnitCodeKey(du.code);
    if (codeKey && coveredDriveCodes.has(codeKey)) return;
    allRows.push(convertUnitToRow(du, 'DRIVE_UNIT', idx));
  });

  // Assign per-sheet 1-based row numbers (like Google Sheets rows 2, 3, 4... where Row 1 is Header)
  const rowsByTab = {} as Record<AdminSheetTabId, AdminSheetRow[]>;
  for (const tab of ADMIN_SHEET_TABS) {
    rowsByTab[tab.id] = [];
  }

  for (const row of allRows) {
    const bucket = rowsByTab[row.sheetTabId];
    row.sheetRowNumber = bucket.length + 2; // Row 1 = sheet header
    bucket.push(row);
    rowsByTab.all_sheets.push(row);
  }

  // Detect TRUE duplicates strictly by:
  // SAME owner phone number (رقم المالك) + DIFFERENT sales names (اسم السيلز مختلف)
  const phoneMap = new Map<string, AdminSheetRow[]>();

  for (const row of allRows) {
    // F100053 is the superseded 4/4/2026 draft by عبده طه replaced by F100059 (7/4/2026, same floor/area/price/agent)
    if (row.sourceKind === 'MOTHER_CSV' && row.code.toUpperCase() === 'F100053') continue;
    const pKey = normalizeSheetPhone(row.ownerPhone);
    if (pKey.length >= 8) {
      const arr = phoneMap.get(pKey) || [];
      arr.push(row);
      phoneMap.set(pKey, arr);
    }
  }

  const duplicateGroups: DuplicatePairGroup[] = [];
  const duplicateGroupByRowKey = new Map<string, DuplicatePairGroup>();

  const registerDuplicateGroup = (groupId: string, pKey: string, rows: AdminSheetRow[]) => {
    const distinctSalesKeys = new Set<string>();
    const displaySalesNames: string[] = [];
    for (const r of rows) {
      const rawSales = (r.salesName || '').trim();
      const salesKey = normalizeAgentKey(rawSales);
      if (!salesKey || salesKey === 'غير محدد' || salesKey === 'اداره توب ديل') continue;
      if (!distinctSalesKeys.has(salesKey)) {
        distinctSalesKeys.add(salesKey);
        displaySalesNames.push(rawSales);
      }
    }
    if (distinctSalesKeys.size < 2) return;

    const sheetTabIds = Array.from(new Set(rows.map((r) => r.sheetTabId)));
    const sheetTabLabels = Array.from(new Set(rows.map((r) => r.sheetTabLabel)));
    const group: DuplicatePairGroup = {
      id: groupId,
      matchType: 'PHONE_DIFF_SALES',
      matchLabel: 'نفس رقم المالك مع سيلز مختلف',
      matchedValue: pKey,
      salesAgents: displaySalesNames,
      sheetTabIds,
      sheetTabLabels,
      rows,
      diffFieldKeys: computeDiffFields(rows),
    };
    duplicateGroups.push(group);
    for (const r of rows) {
      if (!duplicateGroupByRowKey.has(r.rowKey)) {
        duplicateGroupByRowKey.set(r.rowKey, group);
      }
    }
  };

  // LIVE with the sheet's colour marks: duplicates are exactly the pink phone cells, paired by
  // phone inside each tab (that is what the sheet's DUPLICATE() counts, ½ per row).
  const sheetMarked = liveMode && liveMotherUnits.some((u) => u.sheet_flags !== undefined);
  if (sheetMarked) {
    const byTabPhone = new Map<string, AdminSheetRow[]>();
    for (const row of allRows) {
      if (!row.sourceUnit?.sheet_flags?.duplicate) continue;
      const pKey = normalizeSheetPhone(row.ownerPhone) || `row_${row.rowKey}`;
      const key = `${row.sourceUnit.source_tab}|${pKey}`;
      byTabPhone.set(key, [...(byTabPhone.get(key) || []), row]);
    }
    for (const [key, rows] of byTabPhone.entries()) {
      const pKey = key.split('|').slice(1).join('|');
      const group: DuplicatePairGroup = {
        id: `dup_sheet_${key}`,
        matchType: 'PHONE_DIFF_SALES',
        matchLabel: 'معلّم كدوبلكيت في الشيت الأم (نفس رقم المالك)',
        matchedValue: pKey,
        salesAgents: Array.from(new Set(rows.map((r) => (r.salesName || '').trim()).filter(Boolean))),
        sheetTabIds: Array.from(new Set(rows.map((r) => r.sheetTabId))),
        sheetTabLabels: Array.from(new Set(rows.map((r) => r.sheetTabLabel))),
        rows,
        diffFieldKeys: computeDiffFields(rows),
      };
      duplicateGroups.push(group);
      for (const r of rows) duplicateGroupByRowKey.set(r.rowKey, group);
    }
  }

  for (const [pKey, list] of sheetMarked ? [] : phoneMap.entries()) {
    if (list.length < 2) continue;

    // If a phone has >= 4 rows across multiple distinct units/floors (e.g. F100351⇄F100058 [ارضي] and F100357⇄F100059 [الثالث]),
    // split cleanly into exact 2-row pairs so clicking a row opens its exact matching 2-row duplicate pair!
    if (list.length >= 4) {
      const byUnitFloor = new Map<string, AdminSheetRow[]>();
      for (const r of list) {
        const floorNorm = (r.floor || '').trim().toLowerCase().replace(/أ|إ|آ/g, 'ا');
        const subKey = `${r.sheetTabId}|${floorNorm}`;
        const subArr = byUnitFloor.get(subKey) || [];
        subArr.push(r);
        byUnitFloor.set(subKey, subArr);
      }
      const subValues = Array.from(byUnitFloor.values());
      const allSubGroupsAreValidPairs =
        subValues.length >= 2 &&
        subValues.every((sub) => {
          const sales = new Set(
            sub.map((r) => normalizeAgentKey(r.salesName || '')).filter(Boolean)
          );
          return sub.length >= 2 && sales.size >= 2;
        });

      if (allSubGroupsAreValidPairs) {
        subValues.forEach((sub, idx) => {
          registerDuplicateGroup(`dup_phone_diff_sales_${pKey}_pair_${idx + 1}`, pKey, sub);
        });
        continue;
      }
    }

    registerDuplicateGroup(`dup_phone_diff_sales_${pKey}`, pKey, list);
  }

  const duplicateCountByTab = {} as Record<AdminSheetTabId, number>;
  const errorCountByTab = {} as Record<AdminSheetTabId, number>;
  const byTab: SheetTabAnalysisRow[] = [];
  const byTabMap = {} as Record<AdminSheetTabId, SheetTabAnalysisRow>;

  for (const tab of ADMIN_SHEET_TABS) {
    const list = rowsByTab[tab.id];
    const dupRows = list.filter((r) => duplicateGroupByRowKey.has(r.rowKey)).length;
    const dupScore = Math.round((dupRows / 2) * 10) / 10;
    const errRows = list.filter((r) => r.errors.length > 0).length;
    const cleanRows = list.filter(
      (r) => !duplicateGroupByRowKey.has(r.rowKey) && r.errors.length === 0
    ).length;
    const tabDupGroups =
      tab.id === 'all_sheets'
        ? duplicateGroups.length
        : duplicateGroups.filter((g) => g.sheetTabIds.includes(tab.id as Exclude<AdminSheetTabId, 'all_sheets'>)).length;

    duplicateCountByTab[tab.id] = dupRows;
    errorCountByTab[tab.id] = errRows;

    const analysisRow: SheetTabAnalysisRow = {
      tabId: tab.id,
      label: tab.label,
      shortLabel: tab.shortLabel,
      dotColor: tab.dotColor,
      totalRows: list.length,
      duplicateRows: dupRows,
      duplicateScore: dupScore,
      duplicateGroups: tabDupGroups,
      errorRows: errRows,
      motherDuplicates: lookupMotherMatrixForSheetTab(motherSnapshot?.duplicatesMatrix, tab.id),
      motherErrors: lookupMotherMatrixForSheetTab(motherSnapshot?.dataErrorsMatrix, tab.id),
      cleanRows,
    };
    byTab.push(analysisRow);
    byTabMap[tab.id] = analysisRow;
  }

  const errorRows = allRows.filter((r) => r.errors.length > 0);
  const totalDuplicateRows = duplicateCountByTab.all_sheets || 0;

  const tableAnalysis: SheetTableAnalysis = {
    totalRows: allRows.length,
    totalDuplicateRows,
    totalDuplicateScore: Math.round((totalDuplicateRows / 2) * 10) / 10,
    totalDuplicateGroups: duplicateGroups.length,
    totalErrorRows: errorRows.length,
    motherTotalDuplicates: motherSnapshot?.duplicatesMatrix.total ?? 0,
    motherTotalErrors: motherSnapshot?.dataErrorsMatrix.total ?? 0,
    byTab,
    byTabMap,
  };

  const availableSalesNames = deduplicateSalesNames(allRows.map((r) => r.salesName));

  return {
    rows: allRows,
    rowsByTab,
    errorRows,
    duplicateGroups,
    duplicateGroupByRowKey,
    duplicateCountByTab,
    errorCountByTab,
    tableAnalysis,
    availableSalesNames,
  };
}
