import {
  DEFAULT_RESPONDER_FORM_URL,
  IMG_FACADE,
  IMG_HALF,
  IMG_LIVING,
  IMG_VILLA,
  type SeedUnitItem,
} from '../data/topdealDefaults';
import type {
  FinishingType,
  LocationCategory,
  OrientationType,
  SalesRangeAllocation,
  UnitStatus,
} from '../types';
import {
  extractSpreadsheetId,
  fetchMasterWorkbookFromGoogleSheets,
  fetchPublicGoogleWorkbookFromServer,
  type LoadedSheetTab,
} from './googleSheetsMaster';
import {
  parseAdminMotherAnalysisRows,
  type AdminMotherSnapshot,
} from '../utils/adminMotherCsvParser';
import {
  extractDriveFolderId,
  normalizeUnitCodeKey,
  type DriveUnitFolderEntry,
} from './googleDrivePhotos';

function norm(v: unknown): string {
  return String(v ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

function normLower(v: unknown): string {
  return norm(v).toLowerCase();
}

function toNumber(v: unknown): number | null {
  const s = norm(v)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[,،\s]/g, '')
    .replace(/[^\d.-]/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseBoolYes(v: unknown): boolean {
  const s = normLower(v);
  return (
    s.includes('نعم') ||
    s.includes('موجود') ||
    s.includes('عداد') ||
    s === 'yes' ||
    s === 'true' ||
    s === '1'
  );
}

function inferMetaFromTabOrCode(
  tabTitle: string,
  code: string,
  rowLocation: string,
  rowFinishing: string,
  rowOrientation: string,
  rowType: string
): {
  location_category: LocationCategory;
  finishing: FinishingType;
  orientation: OrientationType;
  unit_type: string;
} {
  const combined = `${tabTitle} ${rowLocation} ${rowFinishing} ${rowOrientation} ${rowType}`.toLowerCase();
  const cUpper = code.toUpperCase();

  let location_category: LocationCategory = 'أحياء';
  if (combined.includes('كمبوند') || cUpper.startsWith('K') || cUpper.includes('DK')) {
    location_category = 'كمبوند';
  } else if (combined.includes('إسكان') || combined.includes('اسكان') || cUpper.startsWith('H') || cUpper.startsWith('FH')) {
    location_category = 'إسكان';
  } else if (combined.includes('مناطق') || combined.includes('منطقة') || /^F?[12]00/.test(cUpper)) {
    location_category = 'مناطق';
  }

  let finishing: FinishingType = 'متشطب';
  if (combined.includes('نصف') || combined.includes('طوب')) {
    finishing = 'نصف تشطيب';
  } else if (combined.includes('متشطب') || combined.includes('سوبر') || cUpper.includes('F')) {
    finishing = 'متشطب';
  }

  let orientation: OrientationType = 'أمامي';
  if (combined.includes('خلفي') || /[268]00\d{2,3}$/.test(cUpper)) {
    orientation = 'خلفي';
  }

  let unit_type = norm(rowType) || 'شقة سكنية';
  if (combined.includes('فيلا') || cUpper.startsWith('V')) {
    unit_type = 'فيلا مستقلة';
  } else if (combined.includes('دوبلكس') || cUpper.startsWith('D') || cUpper.startsWith('FD')) {
    unit_type = 'دوبلكس';
  } else if (combined.includes('تجاري') || cUpper.startsWith('CO')) {
    unit_type = 'تجاري';
  } else if (combined.includes('أرض') || combined.includes('اراضي') || cUpper.startsWith('G')) {
    unit_type = 'أرض';
  } else if (combined.includes('عمارة') || combined.includes('عمارات') || cUpper.startsWith('P')) {
    unit_type = 'عمارة كاملة';
  } else if (unit_type === 'شقة') {
    unit_type = 'شقة سكنية';
  }

  return { location_category, finishing, orientation, unit_type };
}

function parseAllocationsFromTab(
  tab: LoadedSheetTab
): Array<SalesRangeAllocation & { assigned_email?: string }> {
  const rows = tab.rows;
  let headerIdx = -1;
  let colName = -1;
  let colFrom = -1;
  let colTo = -1;
  let colConn = -1;
  let colReport = -1;
  let colUrl = -1;

  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const r = rows[i].map(normLower);
    const idxName = r.findIndex((c) => c.includes('اسم السيلز') || c === 'sales' || c.includes('السيلز'));
    const idxFrom = r.findIndex((c) => c === 'من' || c === 'from' || c.includes('range start'));
    const idxTo = r.findIndex((c) => c === 'الى' || c === 'إلى' || c === 'to' || c.includes('range end'));

    if (idxName !== -1 && idxFrom !== -1 && idxTo !== -1) {
      headerIdx = i;
      colName = idxName;
      colFrom = idxFrom;
      colTo = idxTo;
      colConn = r.findIndex((c) => c.includes('الاتصال') || c.includes('connect') || c.includes('status'));
      colReport = r.findIndex((c) => c.includes('ريبورت') || c.includes('report'));
      colUrl = r.findIndex((c) => c.includes('form') || c.includes('link') || c.includes('رابط'));
      break;
    }
  }

  if (headerIdx === -1) return [];

  const parsed: Array<SalesRangeAllocation & { assigned_email?: string }> = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const name = norm(r[colName]);
    const start = toNumber(r[colFrom]);
    const end = toNumber(r[colTo]);
    if (!name || start === null || end === null || start < 1 || end < start) continue;

    const connRaw = colConn !== -1 ? normLower(r[colConn]) : '';
    const isConnected = connRaw === 'connected' || connRaw === 'متصل';
    const report = colReport !== -1 ? norm(r[colReport]) || name : name;
    const rawUrl = colUrl !== -1 ? norm(r[colUrl]) : '';
    const formUrl = rawUrl.startsWith('http')
      ? rawUrl
      : `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=${encodeURIComponent(name)}`;

    parsed.push({
      id: `range_${start}_${end}`,
      sales_name: name,
      report_label: report,
      range_start: start,
      range_end: end,
      used_slots: 0,
      connection_status: isConnected ? 'Connected' : 'Not Connected',
      responder_form_url: formUrl,
    });
  }

  return parsed;
}

export interface DrivePhotoIndex {
  byCode: Map<string, DriveUnitFolderEntry>;
  byId: Map<string, DriveUnitFolderEntry>;
}

function parseUnitsFromTab(
  tab: LoadedSheetTab,
  startNumericId: number,
  allocations: SalesRangeAllocation[],
  driveIndex?: DrivePhotoIndex,
  /** the sheet's own colour marks for this tab (undefined = not available) */
  tabFlags?: Array<{ row: number; col: number; kind: 'dup' | 'err' }>
): SeedUnitItem[] {
  const rows = tab.rows;
  if (rows.length < 2) return [];

  let headerIdx = -1;
  let colCode = -1;

  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const r = rows[i].map(normLower);
    const idxCode = r.findIndex(
      (c) => c === 'code' || c === 'كود' || c.includes('الكود') || c.includes('code')
    );
    if (idxCode !== -1) {
      headerIdx = i;
      colCode = idxCode;
      break;
    }
  }

  if (headerIdx === -1) return [];
  const header = rows[headerIdx].map(normLower);
  const findCol = (preds: string[]) =>
    header.findIndex((h) => preds.some((p) => h.includes(p)));

  const colType = findCol(['نوع الوحدة', 'type', 'نوع العقار']);
  const colLocation = findCol(['الموقع', 'location']);
  const colDistrict = findCol(['المكان', 'العنوان', 'الشقة في منطقة', 'المنطقة', 'الحي', 'الكمبوند', 'district', 'منطقة']);
  const colOrientation = findCol(['الاتجاه', 'الواجهة', 'orientation']);
  const colFinishing = findCol(['التشطيب', 'نوع الشقة', 'finishing']);
  const colWater = findCol(['ميا', 'water']);
  const colElec = findCol(['كهرب', 'electric']);
  const colGas = findCol(['غاز', 'gas']);
  const colElevator = findCol(['اسانسير', 'أسانسير', 'مصعد', 'elevator']);
  const colGarage = findCol(['جراج', 'garage']);
  const colFloor = findCol(['الدور', 'عدد الادوار', 'الادوار', 'floor']);
  const colRooms = findCol(['غرفة', 'غرف', 'rooms']);
  const colBaths = findCol(['حمام', 'bath']);
  const colArea = findCol(['المساحة', 'مساحة', 'area']);
  const colPrice = findCol(['السعر النهائي', 'السعر', 'سعر', 'price']);
  const colOwnerName = findCol(['اسم المالك', 'المالك', 'owner name', 'owner']);
  const colOwnerPhone = findCol(['رقم التواصل', 'رقم تواصل', 'رقم المالك', 'التليفون', 'الموبايل', 'الهاتف', 'phone', 'رقم']);
  const colNotes = findCol(['ملاحظات', 'تفاصيل', 'notes', 'وصف']);
  const colStatus = findCol(['الحالة', 'status']);
  const colPhotos = findCol(['صور', 'الصور', 'photos', 'photo', 'drive', 'رابط الصور']);
  // Exact "اسم السيلز" first — "المعلومات الخاصة بالسيلز" also contains "السيلز" but is a notes column.
  const colSales = (() => {
    for (const p of ['اسم السيلز', 'sales name', 'السيلز', 'sales']) {
      const i = header.findIndex((h) => h.includes(p) && !h.includes('المعلومات'));
      if (i !== -1) return i;
    }
    return -1;
  })();
  const colFeaturedOrRating = findCol(['تقييم', 'مميز', 'لقطة', 'featured', 'rating']);

  const units: SeedUnitItem[] = [];
  let counter = startNumericId;

  for (let i = headerIdx + 1; i < rows.length && units.length < 1500; i++) {
    const r = rows[i];
    const code = norm(r[colCode]);
    if (!code || code.length < 3 || !/[0-9]/.test(code)) continue;

    const rowLocation = colLocation !== -1 ? norm(r[colLocation]) : '';
    const rowFinishing = colFinishing !== -1 ? norm(r[colFinishing]) : '';
    const rowOrientation = colOrientation !== -1 ? norm(r[colOrientation]) : '';
    const rowType = colType !== -1 ? norm(r[colType]) : '';

    const meta = inferMetaFromTabOrCode(
      tab.title,
      code,
      rowLocation,
      rowFinishing,
      rowOrientation,
      rowType
    );

    const district =
      (colDistrict !== -1 ? norm(r[colDistrict]) : '') || rowLocation || 'مدينة الشروق';
    // No invented values: a missing field stays 0 / empty and is shown as "—".
    const area = (colArea !== -1 ? toNumber(r[colArea]) : null) || 0;
    const rawPrice = (colPrice !== -1 ? toNumber(r[colPrice]) : null) || 0;
    const priceEgp = rawPrice > 0 && rawPrice < 500 ? Math.round(rawPrice * 1_000_000) : rawPrice;
    const rooms = (colRooms !== -1 ? toNumber(r[colRooms]) : null) || 0;
    const baths = (colBaths !== -1 ? toNumber(r[colBaths]) : null) || 0;
    const floor = (colFloor !== -1 ? norm(r[colFloor]) : '') || '—';
    const ownerName = (colOwnerName !== -1 ? norm(r[colOwnerName]) : '') || 'مالك مسجل من الماستر شيت';
    const ownerPhone = (colOwnerPhone !== -1 ? norm(r[colOwnerPhone]) : '') || 'غير مسجل بالشيت';
    const publicNotes = colNotes !== -1 ? norm(r[colNotes]) : '';

    // Every filled column of the row, with its real header — except owner PII and links.
    const privateCols = new Set([colOwnerName, colOwnerPhone].filter((c) => c !== -1));
    const sourceFields: Array<{ label: string; value: string }> = [];
    rows[headerIdx].forEach((rawHeader, ci) => {
      const label = norm(rawHeader);
      const value = norm(r[ci]);
      if (!label || !value || privateCols.has(ci)) return;
      const lh = label.toLowerCase();
      if (value.includes('http') || /رقم|تواصل|مالك|تليفون|موبايل|هاتف|phone|mobile|whats|واتس/.test(lh)) return;
      if (/^•+$/.test(value)) return; // redacted on the server for non-admins
      sourceFields.push({ label, value });
    });
    const utilitiesKnown = [colWater, colElec, colGas, colElevator, colGarage].some((c) => c !== -1);

    const statusRaw = colStatus !== -1 ? normLower(r[colStatus]) : '';
    const status: UnitStatus = statusRaw.includes('مباع')
      ? 'مباع'
      : statusRaw.includes('ايقاف') || statusRaw.includes('إيقاف')
        ? 'إيقاف بيع'
        : 'متاح';

    // Match sales allocation by explicit Sales column or trailing 3-4 digits of code
    const explicitSales = colSales !== -1 ? norm(r[colSales]) : '';
    const seqMatch = code.match(/(\d{3,4})$/);
    const seqNum = seqMatch ? Number(seqMatch[1]) % 1000 : 0;
    const matchedAlloc = allocations.find(
      (a) =>
        (explicitSales && a.sales_name.toLowerCase() === explicitSales.toLowerCase()) ||
        (seqNum >= a.range_start && seqNum <= a.range_end)
    );

    // Extract Google Drive photo link from the row (either in dedicated Photos column or any cell containing drive.google.com)
    let rawPhotoCell = colPhotos !== -1 ? norm(r[colPhotos]) : '';
    if (!rawPhotoCell.includes('drive.google.com')) {
      const anyDriveCell = r.find((cell) => String(cell ?? '').includes('drive.google.com'));
      if (anyDriveCell) rawPhotoCell = norm(anyDriveCell);
    }
    const urlMatch = rawPhotoCell.match(/https?:\/\/[^\s"'<>]+/);
    const rowDriveUrl = urlMatch ? urlMatch[0] : undefined;
    const rowDriveFolderId = extractDriveFolderId(rowDriveUrl || rawPhotoCell) || undefined;

    // Match against scanned Google Drive folder index (by exact folder ID first, then by normalized unit code)
    const codeKey = normalizeUnitCodeKey(code);
    const driveEntry =
      (rowDriveFolderId ? driveIndex?.byId.get(rowDriveFolderId) : undefined) ||
      driveIndex?.byCode.get(codeKey);

    const fallbackCover =
      meta.unit_type === 'فيلا مستقلة'
        ? IMG_VILLA
        : meta.finishing === 'نصف تشطيب'
          ? IMG_HALF
          : meta.location_category === 'كمبوند'
            ? IMG_FACADE
            : IMG_LIVING;

    const cover = driveEntry?.coverPhotoUrl || fallbackCover;
    const gallery =
      driveEntry && driveEntry.photoUrls.length > 0 ? driveEntry.photoUrls : [fallbackCover];

    const ratingRaw = colFeaturedOrRating !== -1 ? normLower(r[colFeaturedOrRating]) : '';
    const isFeatured =
      ratingRaw.includes('مميز') ||
      ratingRaw.includes('لقطة') ||
      ratingRaw.includes('تحت السوق') ||
      ratingRaw === 'yes' ||
      ratingRaw === 'true' ||
      (meta.location_category === 'كمبوند' && meta.finishing === 'متشطب') ||
      meta.unit_type === 'فيلا مستقلة';

    const priceRating: 'سعر مميز' | 'سعر عادي (في المتوسط)' | 'سعر مرتفع' =
      ratingRaw.includes('لقطة') || ratingRaw.includes('تحت السوق') || ratingRaw.includes('مميز')
        ? 'سعر مميز'
        : ratingRaw.includes('فوق') || ratingRaw.includes('عالي') || ratingRaw.includes('مرتفع')
          ? 'سعر مرتفع'
          : 'سعر عادي (في المتوسط)';

    const cleanDocId = `sheet_${code.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    units.push({
      doc_id: cleanDocId,
      id: counter++,
      code,
      title: `${meta.unit_type} ${area}م² ${meta.finishing} — ${district}`,
      unit_type: meta.unit_type,
      location_category: meta.location_category,
      orientation: meta.orientation,
      district,
      finishing: meta.finishing,
      is_featured: isFeatured,
      status,
      price_rating: priceRating,
      area_sqm: Math.max(0, Math.min(50000, area)),
      floor,
      rooms: Math.max(0, Math.min(50, rooms)),
      bathrooms: Math.max(0, Math.min(30, baths)),
      price_egp: Math.max(0, Math.min(1_000_000_000, priceEgp)),
      down_payment_egp: Math.max(0, Math.min(1_000_000_000, priceEgp)),
      installment_years: 0,
      utilities: {
        water: colWater !== -1 ? parseBoolYes(r[colWater]) : false,
        water_meter_type:
          colWater !== -1
            ? norm(r[colWater]).includes('خاص')
              ? 'عداد خاص'
              : norm(r[colWater]).includes('عموم')
                ? 'عداد عمومي'
                : undefined
            : undefined,
        electricity: colElec !== -1 ? parseBoolYes(r[colElec]) : false,
        gas: colGas !== -1 ? parseBoolYes(r[colGas]) : false,
        elevator: colElevator !== -1 ? parseBoolYes(r[colElevator]) : false,
        garage: colGarage !== -1 ? parseBoolYes(r[colGarage]) : false,
      },
      public_notes: publicNotes,
      source_fields: sourceFields,
      source_tab: tab.title,
      sheet_row: i,
      sheet_flags: tabFlags
        ? {
            duplicate: tabFlags.some((f) => f.row === i && f.kind === 'dup'),
            error_cols: tabFlags
              .filter((f) => f.row === i && f.kind === 'err')
              .map((f) => norm(rows[headerIdx][f.col]) || `عمود ${f.col + 1}`),
          }
        : undefined,
      utilities_known: utilitiesKnown,
      private_admin_notes: `مستورد من تبويب ${tab.title} — رقم المالك معزول للأدمن فقط.`,
      owner_name: ownerName,
      owner_phone: ownerPhone,
      assigned_sales_id: matchedAlloc?.id || 'range_801_850',
      assigned_sales_email: 'topdealrealestate1@gmail.com',
      assigned_sales_name: explicitSales || matchedAlloc?.sales_name || 'إدارة توب ديل',
      cover_image_url: cover,
      gallery_urls: gallery,
      drive_folder_url: driveEntry?.webViewLink || rowDriveUrl,
      drive_folder_id: driveEntry?.folderId || rowDriveFolderId,
      drive_photo_ids: driveEntry?.photoIds,
      created_at: new Date().toISOString(),
    });
  }

  return units;
}

export interface ParsedMasterMotherWorkbook {
  spreadsheetTitle: string;
  tabsScanned: number;
  allocations: Array<SalesRangeAllocation & { assigned_email?: string }>;
  units: SeedUnitItem[];
  motherSnapshot?: AdminMotherSnapshot;
}

export async function readMasterMotherDatabaseSheet(
  sheetUrlOrId: string,
  accessToken?: string | null,
  driveIndex?: DrivePhotoIndex
): Promise<ParsedMasterMotherWorkbook> {
  const spreadsheetId = extractSpreadsheetId(sheetUrlOrId);
  if (!spreadsheetId) {
    throw new Error('يرجى لصق رابط شيت Admin Master Mother Database الصحيح.');
  }

  let workbook;
  if (accessToken) {
    try {
      workbook = await fetchMasterWorkbookFromGoogleSheets(spreadsheetId, accessToken);
    } catch {
      workbook = await fetchPublicGoogleWorkbookFromServer(sheetUrlOrId);
    }
  } else {
    workbook = await fetchPublicGoogleWorkbookFromServer(sheetUrlOrId);
  }
  return parseMasterMotherWorkbook(workbook, driveIndex);
}

/** Pure parser of an already-read mother workbook (also used by tests). */
type MotherCellFlags = Array<{ title: string; cells: Array<{ row: number; col: number; kind: 'dup' | 'err' }> }>;
/** Last colour marks seen for the mother sheet: a sync whose colour read failed reuses them, so the
 *  duplicate / error counts don't jump to the app's own (broader) rule for one sync. */
let lastMotherCellFlags: { key: string; flags: MotherCellFlags } | null = null;

export function parseMasterMotherWorkbook(
  workbook: {
    spreadsheetTitle: string;
    tabs: Array<{ title: string; rows: string[][] }>;
    cellFlags?: Array<{ title: string; cells: Array<{ row: number; col: number; kind: 'dup' | 'err' }> }>;
  },
  driveIndex?: DrivePhotoIndex
): ParsedMasterMotherWorkbook {
  const flagsKey = workbook.spreadsheetTitle;
  if (workbook.cellFlags) lastMotherCellFlags = { key: flagsKey, flags: workbook.cellFlags };
  else if (lastMotherCellFlags?.key === flagsKey) workbook = { ...workbook, cellFlags: lastMotherCellFlags.flags };
  // 1. Parse sales range allocations (prefer Index tab first)
  let allocations: Array<SalesRangeAllocation & { assigned_email?: string }> = [];
  const orderedTabs = [...workbook.tabs].sort((a, b) => {
    const aIdx = a.title.toLowerCase().includes('index') ? 0 : 1;
    const bIdx = b.title.toLowerCase().includes('index') ? 0 : 1;
    return aIdx - bIdx;
  });

  for (const tab of orderedTabs) {
    const found = parseAllocationsFromTab(tab);
    if (found.length > allocations.length) {
      allocations = found;
    }
  }

  // 2. Parse ALL real property units across inventory tabs (preserve duplicate codes with unique doc_ids; up to 3,000 units)
  const units: SeedUnitItem[] = [];
  const codeSeenCount = new Map<string, number>();
  let nextId = 100;

  for (const tab of workbook.tabs) {
    const lower = tab.title.toLowerCase();
    if (lower.includes('index') || lower.includes('analysis') || lower.includes('dashboard')) {
      continue;
    }
    const tabFlags = workbook.cellFlags
      ? workbook.cellFlags.find((f) => f.title === tab.title)?.cells ?? []
      : undefined;
    const parsed = parseUnitsFromTab(tab, nextId, allocations, driveIndex, tabFlags);
    for (const u of parsed) {
      if (units.length >= 3000) break;
      const key = u.code.toUpperCase();
      const count = (codeSeenCount.get(key) || 0) + 1;
      codeSeenCount.set(key, count);
      const docId = count > 1 ? `${u.doc_id}_dup${count}` : u.doc_id;
      units.push({
        ...u,
        doc_id: docId,
        id: nextId++,
      });
    }
  }

  // Update used_slots counts from imported units
  for (const alloc of allocations) {
    const matchedCount = units.filter((u) => u.assigned_sales_name === alloc.sales_name).length;
    if (matchedCount > 0) {
      alloc.used_slots = matchedCount;
    }
  }

  // Parse live Analysis Control tab into AdminMotherSnapshot when present
  const analysisTab = workbook.tabs.find((t) =>
    t.title.toLowerCase().includes('analysis')
  );
  const motherSnapshot = analysisTab
    ? parseAdminMotherAnalysisRows(
        analysisTab.rows.map((r) => r.map((c) => String(c ?? ''))),
        `${workbook.spreadsheetTitle} — ${analysisTab.title}`
      )
    : undefined;

  return {
    spreadsheetTitle: workbook.spreadsheetTitle,
    tabsScanned: workbook.tabs.length,
    allocations,
    units,
    motherSnapshot,
  };
}

/** Guests (VIEWER): the mother sheet's units through the server's allow-listed guest endpoint (no owner data). */
export async function readGuestCatalogUnits(driveIndex?: DrivePhotoIndex): Promise<SeedUnitItem[]> {
  const res = await fetch('/api/sheets/guest-catalog', { cache: 'no-store' });
  const data = (await res.json()) as {
    spreadsheetTitle: string;
    tabs: Array<{ title: string; rows: string[][] }>;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || 'تعذر تحميل الوحدات.');
  return parseMasterMotherWorkbook(data, driveIndex).units;
}
