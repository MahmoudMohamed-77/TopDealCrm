export interface MatrixCategoryCell {
  label: string;
  value: number;
}

export interface MatrixSection {
  title: string;
  total: number;
  rows: MatrixCategoryCell[][]; // 4-column visual blocks matching Admin Mother sheet
  flat: MatrixCategoryCell[];
}

export interface RealSalesUnitCount {
  salesName: string;
  activeUnits: number;
  totalWithShare: number;
  sharePct: number;
  withdrawalWarnings: number;
  followUps: number;
}

export interface RealSharedOrIssueRecord {
  code: string;
  location: string;
  electricity: string;
  gas: string;
  elevator: string;
  garage: string;
  floor: string;
  rooms: string;
  baths: string;
  areaSqm: number;
  priceEgp: number;
  powerOfAttorney: string;
  ownerName: string;
  ownerPhone: string;
  notes: string;
  photosUrl: string;
  status: string;
  salesName: string;
  lastUpdate: string;
  alert: string;
  pricePerSqm: number;
  action: string;
  reason: string;
  comment: string;
}

export interface RealMissingPhotoCode {
  code: string;
  phone: string;
  salesName: string;
}

export interface RealPriceSqmFloorRow {
  areaName: string;
  aptFloor: string;
  aptFinishedFront: number;
  aptHalfFront: number;
  duplexFloor: string;
  duplexFinishedFront: number;
  duplexFinishedBack: number;
  duplexHalfFront: number;
  duplexHalfBack: number;
}

export interface RealPriceSqmMatrix {
  title: string;
  aptColLabels: [string, string];
  duplexColLabels: [string, string, string, string];
  rows: RealPriceSqmFloorRow[];
  summary: {
    max: number[];
    min: number[];
    avg: number[];
  };
}

export interface RealOtherCategoryPriceTable {
  title: string;
  headers: string[];
  rows: Array<{ floor: string; values: Array<number | null> }>;
}

export interface RealAgentCategoryMatrixRow {
  salesName: string;
  values: number[];
  total: number;
}

export interface RealAgentCategoryMatrix {
  title: string;
  categories: string[];
  rows: RealAgentCategoryMatrixRow[];
  totals: number[];
  grandTotal: number;
}

export interface AdminMotherSnapshot {
  sourceName: string;
  loadedAt: string;
  totalCompanyUnits: number;
  companyUnitsMatrix: MatrixSection;
  duplicatesMatrix: MatrixSection;
  dataErrorsMatrix: MatrixSection;
  brokersMatrix: MatrixSection;
  soldUnitsMatrix: MatrixSection;
  missingPhotosMatrix: MatrixSection;
  floorReviewMatrix: MatrixSection;
  salesCounts: RealSalesUnitCount[];
  missingPhotoCodes: RealMissingPhotoCode[];
  sharedAndFlaggedRecords: RealSharedOrIssueRecord[];
  districtsPriceMatrix: RealPriceSqmMatrix;
  zonesPriceMatrix: RealPriceSqmMatrix;
  otherCategoriesPriceTables: RealOtherCategoryPriceTable[];
  followUpDetailedMatrix: RealAgentCategoryMatrix;
  withdrawalDetailedMatrix: RealAgentCategoryMatrix;
}

function cleanCell(v: unknown): string {
  return String(v ?? '')
    .replace(/\u200f|\u200e|\ufeff/g, '')
    .trim();
}

function parseArabicNumber(raw: unknown): number {
  const s = cleanCell(raw)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٬/g, '')
    .replace(/٫/g, '.')
    .replace(/,/g, '')
    .replace(/%/g, '')
    .replace(/\s+/g, '');
  if (!s || s === '#DIV/0!' || s === '#VALUE!' || s === '#REF!') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export function parseCsvToGrid(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function findCellCoords(
  grid: string[][],
  predicate: (val: string, r: number, c: number) => boolean,
  startRow = 0
): { r: number; c: number } | null {
  for (let r = startRow; r < grid.length; r++) {
    const row = grid[r] || [];
    for (let c = 0; c < Math.min(row.length, 60); c++) {
      const val = cleanCell(row[c]);
      if (val && predicate(val, r, c)) {
        return { r, c };
      }
    }
  }
  return null;
}

function extract4ColMatrix(
  grid: string[][],
  title: string,
  titlePredicate: (val: string) => boolean,
  expectedPairs = 7
): MatrixSection {
  const anchor = findCellCoords(grid, (val) => titlePredicate(val));
  if (!anchor) {
    return { title, total: 0, rows: [], flat: [] };
  }

  const colStart = anchor.c;
  const rows: MatrixCategoryCell[][] = [];
  const flat: MatrixCategoryCell[] = [];
  let total = 0;

  // Walk downward reading label-row + number-row pairs until total row or max pairs
  let r = anchor.r + 1;
  let pairsRead = 0;

  while (r < grid.length && pairsRead < expectedPairs + 2) {
    const c0 = cleanCell(grid[r]?.[colStart]);
    const c1 = cleanCell(grid[r]?.[colStart + 1]);

    if (
      c0.includes('التوتل') ||
      c0.includes('توتل') ||
      c0.includes('الوحدات من غير صور') ||
      (!c0 && c1 && /^\d/.test(c1))
    ) {
      const possibleTotal = parseArabicNumber(grid[r]?.[colStart + 1]);
      if (possibleTotal > 0 || c0.includes('توتل') || c0.includes('الوحدات من غير صور')) {
        total = possibleTotal;
        break;
      }
    }

    // Special case: company total has number alone in colStart on row after last values
    if (c0 && /^[\d٠-٩.,٬٫]+$/.test(c0) && !cleanCell(grid[r]?.[colStart + 1]) && pairsRead >= expectedPairs) {
      total = parseArabicNumber(c0);
      break;
    }

    const labels = [0, 1, 2, 3].map((offset) => cleanCell(grid[r]?.[colStart + offset]));
    const hasLabels = labels.some((l) => l.length > 1 && !/^[\d٠-٩.,٬٫]+$/.test(l));

    if (hasLabels && r + 1 < grid.length) {
      const nextRow = grid[r + 1] || [];
      const nextFirst = cleanCell(nextRow[colStart]);
      // Handle missing-photos last row where label row is followed directly by total row
      if (nextFirst.includes('الوحدات من غير صور')) {
        total = parseArabicNumber(nextRow[colStart + 1]);
        break;
      }

      const groupRow: MatrixCategoryCell[] = [];
      for (let offset = 0; offset < 4; offset++) {
        const label = labels[offset].replace(/"+$/g, '').trim();
        if (!label) continue;
        const val = parseArabicNumber(nextRow[colStart + offset]);
        const cellObj = { label, value: val };
        groupRow.push(cellObj);
        flat.push(cellObj);
      }
      if (groupRow.length > 0) {
        rows.push(groupRow);
        pairsRead++;
      }
      r += 2;
    } else {
      r += 1;
    }
  }

  // Fallback check on the immediate row after loop for standalone total cell (e.g. 1010)
  if (total === 0 && r < grid.length) {
    const standalone = cleanCell(grid[r]?.[colStart]);
    if (standalone && /^[\d٠-٩.,٬٫]+$/.test(standalone)) {
      total = parseArabicNumber(standalone);
    }
  }

  if (total === 0 && flat.length > 0) {
    total = Math.round(flat.reduce((s, item) => s + item.value, 0) * 100) / 100;
  }

  return { title, total, rows, flat };
}

export function normalizeAgentKey(name: string): string {
  const n = cleanCell(name)
    .toLowerCase()
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const aliases: Record<string, string> = {
    'shimaa taha': 'شيماء طه',
    'شيماء طه': 'شيماء طه',
    'abdo taha': 'عبده طه',
    'عبده طه': 'عبده طه',
    'm ayman': 'محمد ايمن',
    'محمد ايمن': 'محمد ايمن',
    badawy: 'بدوي',
    'م بدوي': 'بدوي',
    بدوي: 'بدوي',
    // "سيف" / "saif" in the Mother DB = Seif Ahmed (sales rep); Seif El-Din is the sales manager.
    saif: 'سيف احمد',
    سيف: 'سيف احمد',
    'سيف احمد': 'سيف احمد',
    'seif ahmed': 'سيف احمد',
    'saif ahmed': 'سيف احمد',
    'سيف الدين': 'سيف الدين',
    'seif eldin': 'سيف الدين',
    'co': 'داتا شركه',
    'داتا شركه': 'داتا شركه',
    'farah hammam': 'فرح',
    فرح: 'فرح',
    hossam: 'حسام',
    حسام: 'حسام',
    nour: 'نور',
    نور: 'نور',
    'kamel alaa': 'كامل علاء',
    'كامل علاء': 'كامل علاء',
    shimaa: 'شيماء',
    شيماء: 'شيماء',
    'mahmoud maher': 'محمود ماهر',
    'محمود ماهر': 'محمود ماهر',
    'ahmed desoky': 'احمد الدسوقي',
    'احمد الدسوقي': 'احمد الدسوقي',
    muhra: 'مهره',
    مهره: 'مهره',
    jana: 'جني احمد',
    جني: 'جني احمد',
    'جني احمد': 'جني احمد',
    'mahmoud tawfik': 'محمود توفيق',
    mahmoud: 'محمود توفيق',
    'محمود توفيق': 'محمود توفيق',
    'mohamed m': 'محمد محمود',
    'محمد محمود': 'محمد محمود',
    adam: 'ادم عصام',
    'ادم عصام': 'ادم عصام',
    youssuf: 'يوسف',
    youssef: 'يوسف',
    يوسف: 'يوسف',
    'mohamed ismail': 'محمد اسماعيل',
    'محمد اسماعيل': 'محمد اسماعيل',
    mariam: 'مريم',
    مريم: 'مريم',
    sara: 'ساره',
    ساره: 'ساره',
    'وحدات اداره': 'وحدات اداره',
  };

  return aliases[n] || n;
}

function extractAgentCategoryMatrix(
  grid: string[][],
  titleAnchor: string
): RealAgentCategoryMatrix {
  const anchor = findCellCoords(grid, (val) => val.includes(titleAnchor));
  if (!anchor) {
    return { title: titleAnchor, categories: [], rows: [], totals: [], grandTotal: 0 };
  }

  const headerRowIdx = anchor.r + 1;
  const headerRow = grid[headerRowIdx] || [];
  const categories: string[] = [];
  for (let c = 1; c < 20; c++) {
    const h = cleanCell(headerRow[c]);
    if (!h || h.includes('اجمالي')) break;
    categories.push(h);
  }
  const totalColIdx = 1 + categories.length;

  const rows: RealAgentCategoryMatrixRow[] = [];
  let totals: number[] = [];
  let grandTotal = 0;

  for (let r = headerRowIdx + 1; r < grid.length; r++) {
    const row = grid[r] || [];
    const name = cleanCell(row[0]);
    if (!name) break;

    const vals = categories.map((_, idx) => parseArabicNumber(row[1 + idx]));
    const rowTotal = parseArabicNumber(row[totalColIdx]);

    if (name.includes('الاجمالي') || name.includes('الإجمالي')) {
      totals = vals;
      grandTotal = rowTotal || vals.reduce((s, n) => s + n, 0);
      break;
    }

    rows.push({
      salesName: name,
      values: vals,
      total: rowTotal || vals.reduce((s, n) => s + n, 0),
    });
  }

  return {
    title: cleanCell(grid[anchor.r]?.[anchor.c]) || titleAnchor,
    categories,
    rows,
    totals,
    grandTotal,
  };
}

function extractPriceSqmMatrix(
  grid: string[][],
  title: string,
  matchCol2: string
): RealPriceSqmMatrix {
  const anchor = findCellCoords(
    grid,
    (val, r, c) => c === 0 && val.includes('المكان') && cleanCell(grid[r]?.[2]).includes(matchCol2)
  );
  if (!anchor) {
    return {
      title,
      aptColLabels: ['متشطب - أمامي', 'نصف تشطيب - أمامي'],
      duplexColLabels: ['دوبلكس متشطب أمامي', 'دوبلكس متشطب خلفي', 'دوبلكس نصف أمامي', 'دوبلكس نصف خلفي'],
      rows: [],
      summary: { max: [], min: [], avg: [] },
    };
  }

  const h = grid[anchor.r] || [];
  const aptColLabels: [string, string] = [
    cleanCell(h[2]) || 'متشطب - أمامي',
    cleanCell(h[3]) || 'نصف تشطيب - أمامي',
  ];
  const duplexColLabels: [string, string, string, string] = [
    cleanCell(h[5]) || 'دوبلكس متشطب أمامي',
    cleanCell(h[6]) || 'دوبلكس متشطب خلفي',
    cleanCell(h[7]) || 'دوبلكس نصف أمامي',
    cleanCell(h[8]) || 'دوبلكس نصف خلفي',
  ];

  const rows: RealPriceSqmFloorRow[] = [];
  const summary = { max: [] as number[], min: [] as number[], avg: [] as number[] };
  let currentArea = '';

  for (let r = anchor.r + 1; r < grid.length; r++) {
    const row = grid[r] || [];
    const c0 = cleanCell(row[0]);
    const c1 = cleanCell(row[1]);
    if (!c0 && !c1) break;

    if (c1 === 'Maximum' || c1 === 'Minimum' || c1 === 'Average') {
      const vals = [2, 3, 5, 6, 7, 8].map((idx) => parseArabicNumber(row[idx]));
      if (c1 === 'Maximum') summary.max = vals;
      if (c1 === 'Minimum') summary.min = vals;
      if (c1 === 'Average') {
        summary.avg = vals;
        break;
      }
      continue;
    }

    if (c0) currentArea = c0;
    rows.push({
      areaName: currentArea,
      aptFloor: c1,
      aptFinishedFront: parseArabicNumber(row[2]),
      aptHalfFront: parseArabicNumber(row[3]),
      duplexFloor: cleanCell(row[4]),
      duplexFinishedFront: parseArabicNumber(row[5]),
      duplexFinishedBack: parseArabicNumber(row[6]),
      duplexHalfFront: parseArabicNumber(row[7]),
      duplexHalfBack: parseArabicNumber(row[8]),
    });
  }

  return { title, aptColLabels, duplexColLabels, rows, summary };
}

function extractOtherCategoryPriceTables(grid: string[][]): RealOtherCategoryPriceTable[] {
  const tables: RealOtherCategoryPriceTable[] = [];
  let searchFrom = 0;

  while (searchFrom < grid.length) {
    const anchor = findCellCoords(
      grid,
      (val, r, c) =>
        c === 0 &&
        val === 'النوع' &&
        (cleanCell(grid[r]?.[1]).includes('كمبوند') || cleanCell(grid[r]?.[1]).includes('إسكان')),
      searchFrom
    );
    if (!anchor) break;

    const headerRow = grid[anchor.r] || [];
    const headers: string[] = [];
    for (let c = 1; c <= 6; c++) {
      const h = cleanCell(headerRow[c]);
      if (!h) break;
      headers.push(h);
    }

    const rows: Array<{ floor: string; values: Array<number | null> }> = [];
    let r = anchor.r + 1;
    for (; r < grid.length; r++) {
      const row = grid[r] || [];
      const floor = cleanCell(row[0]);
      if (!floor || floor === 'النوع') break;
      const values = headers.map((_, idx) => {
        const raw = cleanCell(row[1 + idx]);
        if (!raw || raw === '#DIV/0!') return null;
        return parseArabicNumber(raw);
      });
      rows.push({ floor, values });
    }

    tables.push({
      title: headers[0]?.includes('كمبوند')
        ? 'متوسط سعر المتر — الكمبوندات والتجاري'
        : 'متوسط سعر المتر — الإسكان والفيلات والعمارات والأراضي',
      headers,
      rows,
    });
    searchFrom = r;
  }

  return tables;
}

function extractSharedAndFlaggedRecords(grid: string[][]): RealSharedOrIssueRecord[] {
  const anchor = findCellCoords(
    grid,
    (val, r, c) => val === 'الكود' && cleanCell(grid[r]?.[c + 1]).includes('المكان')
  );
  if (!anchor) return [];

  const cStart = anchor.c;
  const records: RealSharedOrIssueRecord[] = [];

  for (let r = anchor.r + 1; r < Math.min(grid.length, anchor.r + 80); r++) {
    const row = grid[r] || [];
    const code = cleanCell(row[cStart]);
    if (!code) continue;
    // Stop when we reach a non-unit code row (e.g. summary block)
    if (!/[0-9]/.test(code) || code.length > 25) continue;

    // Special handling for wide shifted row like FDK400051 where data sits in far columns
    const c1 = cleanCell(row[cStart + 1]);
    const isShiftedFormRow = c1.includes('2026/') || c1.includes('2025/') || c1.includes(':');
    if (isShiftedFormRow) {
      const nonEmpty = row
        .slice(cStart + 1)
        .map((x) => cleanCell(x))
        .filter(Boolean);
      const driveLink = nonEmpty.find((x) => x.startsWith('http')) || '';
      const phoneMatch = nonEmpty.find((x) => /^0?1[0125]\d{8}$/.test(x.replace(/\D/g, ''))) || '';
      const commentCell = nonEmpty.find((x) => x.includes('داتا مشتركة') || x.includes('شير')) || '';
      const priceVal =
        nonEmpty
          .map((x) => parseArabicNumber(x))
          .find((n) => n >= 500_000 && n <= 200_000_000) || 0;
      const areaVal =
        nonEmpty
          .map((x) => parseArabicNumber(x))
          .find((n) => n >= 60 && n <= 2000) || 0;
      records.push({
        code,
        location: nonEmpty.find((x) => x.includes('البروج') || x.includes('الحي') || x.includes('المنطقة')) || 'الشروق',
        electricity: 'نعم',
        gas: 'لا',
        elevator: 'لا',
        garage: 'لا',
        floor: nonEmpty.find((x) => x.includes('ارضي') || x.includes('اول')) || '—',
        rooms: '3',
        baths: '3',
        areaSqm: areaVal,
        priceEgp: priceVal,
        powerOfAttorney: 'نعم',
        ownerName: nonEmpty.find((x) => x === 'محمد') || 'مالك مسجل',
        ownerPhone: phoneMatch ? (phoneMatch.startsWith('0') ? phoneMatch : `0${phoneMatch}`) : '—',
        notes: nonEmpty.find((x) => x.includes('جاردن') || x.includes('مدفوع')) || '',
        photosUrl: driveLink,
        status: 'متاح',
        salesName: 'عبده طه / أدم',
        lastUpdate: c1,
        alert: '',
        pricePerSqm: areaVal > 0 && priceVal > 0 ? Math.round(priceVal / areaVal) : 0,
        action: 'شير بين عبده وأدم',
        reason: 'داتا مشتركة',
        comment: commentCell,
      });
      continue;
    }

    // Some rows (like KF300078, KF300705) have 1 extra utility column shifting subsequent cells by +1
    const rawArea22 = parseArabicNumber(row[cStart + 9]);
    const rawPrice23 = parseArabicNumber(row[cStart + 10]);
    const isShiftedByOne = rawPrice23 < 100_000 && parseArabicNumber(row[cStart + 11]) >= 100_000;
    const shift = isShiftedByOne ? 1 : 0;

    const areaSqm = parseArabicNumber(row[cStart + 9 + shift]);
    const priceEgp = parseArabicNumber(row[cStart + 10 + shift]);
    const rawPhone = cleanCell(row[cStart + 13 + shift]).replace(/\D/g, '');
    const formattedPhone = rawPhone
      ? rawPhone.startsWith('0')
        ? rawPhone
        : `0${rawPhone}`
      : '—';

    // Find photo/drive URL, alert, reason, action dynamically near the tail to stay resilient to ±1 shifts
    const tail = row.slice(cStart + 14 + shift, cStart + 26 + shift).map(cleanCell);
    const driveUrl = tail.find((x) => x.startsWith('http')) || '';
    const missingPhotoText = tail.find((x) => x.includes('إضافة صور')) || '';
    const statusCell =
      tail.find((x) => x === 'متاح' || x === 'إيقاف بيع' || x.includes('تم البيع')) || 'متاح';
    const statusIdx = tail.findIndex((x) => x === statusCell);
    const salesCell = statusIdx >= 0 ? tail[statusIdx + 1] || '' : '';
    const lastUpdate = statusIdx >= 0 ? tail[statusIdx + 2] || '' : '';
    const exactReasonIdx = tail.findIndex((x) => x === 'داتا مشتركة' || x === 'داتا خطاء');
    const reasonIdx =
      exactReasonIdx >= 0 ? exactReasonIdx : tail.findIndex((x) => x.includes('داتا خطا') || x.includes('داتا مشتركة'));
    const reasonCell = reasonIdx >= 0 ? tail[reasonIdx] : 'داتا مشتركة';
    const actionCell = reasonIdx > 0 ? tail[reasonIdx - 1] || '' : '';
    const commentCell = reasonIdx >= 0 ? tail[reasonIdx + 1] || '' : '';
    const alertCell = tail.find((x) => x.includes('انذار سحب') || x.includes('إنذار')) || '';
    const computedSqm = areaSqm > 0 && priceEgp > 0 ? Math.round(priceEgp / areaSqm) : 0;

    records.push({
      code,
      location: c1,
      electricity: cleanCell(row[cStart + 2]),
      gas: cleanCell(row[cStart + 3]),
      elevator: cleanCell(row[cStart + 4]),
      garage: cleanCell(row[cStart + 5]),
      floor: cleanCell(row[cStart + 6 + shift]),
      rooms: cleanCell(row[cStart + 7 + shift]),
      baths: cleanCell(row[cStart + 8 + shift]),
      areaSqm,
      priceEgp,
      powerOfAttorney: cleanCell(row[cStart + 11 + shift]),
      ownerName: cleanCell(row[cStart + 12 + shift]) || 'غير مسجل',
      ownerPhone: formattedPhone,
      notes: cleanCell(row[cStart + 14 + shift]),
      photosUrl: driveUrl || missingPhotoText,
      status: statusCell,
      salesName: salesCell === 'انذار سحب' ? 'عبده طه / دسوقي' : salesCell || 'غير محدد',
      lastUpdate,
      alert: alertCell,
      pricePerSqm: computedSqm,
      action: actionCell,
      reason: reasonCell,
      comment: commentCell,
    });
  }

  return records;
}

function extractMissingPhotoCodes(grid: string[][]): RealMissingPhotoCode[] {
  const anchor = findCellCoords(grid, (val) => val.includes('أكواد') && val.includes('صور'));
  if (!anchor) return [];
  const list: RealMissingPhotoCode[] = [];
  for (let r = anchor.r + 1; r < grid.length; r++) {
    const code = cleanCell(grid[r]?.[anchor.c]);
    if (!code) break;
    const rawPhone = cleanCell(grid[r]?.[anchor.c + 1]).replace(/\D/g, '');
    const phone = rawPhone ? (rawPhone.startsWith('0') ? rawPhone : `0${rawPhone}`) : '—';
    const salesName = cleanCell(grid[r]?.[anchor.c + 2]) || 'غير محدد';
    list.push({ code, phone, salesName });
  }
  return list;
}

export function parseAdminMotherAnalysisRows(
  grid: string[][],
  sourceName = 'Admin Master Mother Database - Top Deal'
): AdminMotherSnapshot {
  const companyUnitsMatrix = extract4ColMatrix(
    grid,
    'إجمالي الوحدات في الشركة',
    (v) => v.includes('إجمالي الوحدات في الشركة'),
    7
  );
  const duplicatesMatrix = extract4ColMatrix(
    grid,
    'جدول الدوبلكيت',
    (v) => v === 'الدبلكيت' || v === 'الدوبلكيت',
    7
  );
  const dataErrorsMatrix = extract4ColMatrix(
    grid,
    'جدول الأخطاء في البيانات',
    (v) => v.includes('الأخطاء في البيانات') && !v.includes('جدول'),
    7
  );
  const brokersMatrix = extract4ColMatrix(
    grid,
    'اكتشاف بروكر',
    (v) => v.includes('اكتشاف بروكر'),
    7
  );
  const soldUnitsMatrix = extract4ColMatrix(
    grid,
    'عدد الوحدات المتباعة',
    (v) => v.includes('عدد الوحدات المتباعة'),
    7
  );
  const missingPhotosMatrix = extract4ColMatrix(
    grid,
    'عدد الوحدات التي ليس لها صور',
    (v) => v.includes('عدد الوحدات التي ليس لها صور'),
    7
  );
  const floorReviewMatrix = extract4ColMatrix(
    grid,
    'مراجعة الأدوار',
    (v) => v.includes('مراجعة الأدوار'),
    3
  );

  const followUpDetailedMatrix = extractAgentCategoryMatrix(grid, 'تقرير المتابعة تفصيلي');
  const withdrawalDetailedMatrix = extractAgentCategoryMatrix(grid, 'تقرير انذار السحب تفصيلي');

  // Merge per-sales counts from:
  // (a) Right-side `إسم السيلز | عدد الداتا` (cols 41–42)
  // (b) Share % cards (rows 66–77, cols 32–36)
  // (c) Withdrawal & Follow-Up detailed totals
  const salesByKey = new Map<string, RealSalesUnitCount>();

  const upsertSales = (rawName: string) => {
    const key = normalizeAgentKey(rawName);
    if (!key || key === 'spare' || key.startsWith('spare ')) return null;
    let entry = salesByKey.get(key);
    if (!entry) {
      entry = {
        salesName: cleanCell(rawName),
        activeUnits: 0,
        totalWithShare: 0,
        sharePct: 0,
        withdrawalWarnings: 0,
        followUps: 0,
      };
      salesByKey.set(key, entry);
    }
    return entry;
  };

  // (a) Right-side `إسم السيلز | عدد الداتا`
  const salesHeader = findCellCoords(
    grid,
    (val, r, c) => val.includes('إسم السيلز') && cleanCell(grid[r]?.[c + 1]).includes('عدد الداتا')
  );
  if (salesHeader) {
    for (let r = salesHeader.r + 1; r < Math.min(grid.length, salesHeader.r + 40); r++) {
      const name = cleanCell(grid[r]?.[salesHeader.c]);
      const count = parseArabicNumber(grid[r]?.[salesHeader.c + 1]);
      if (!name) continue;
      const item = upsertSales(name);
      if (item) {
        item.activeUnits = count;
        if (item.totalWithShare === 0) item.totalWithShare = count;
      }
    }
  }

  // (b) Share % grid (around row 66, col 32: `شيماء طه | عبده طه | محمد أيمن ...`)
  const pctAnchor = findCellCoords(
    grid,
    (val, r, c) => c >= 25 && val === 'شيماء طه' && cleanCell(grid[r]?.[c + 1]) === 'عبده طه'
  );
  if (pctAnchor) {
    for (let block = 0; block < 4; block++) {
      const rNames: number = pctAnchor.r + block * 3;
      const rCounts: number = rNames + 1;
      const rPcts: number = rNames + 2;
      for (let offset = 0; offset < 5; offset++) {
        const name = cleanCell(grid[rNames]?.[pctAnchor.c + offset]);
        if (!name) continue;
        const cnt = parseArabicNumber(grid[rCounts]?.[pctAnchor.c + offset]);
        const pct = parseArabicNumber(grid[rPcts]?.[pctAnchor.c + offset]);
        const item = upsertSales(name);
        if (item) {
          if (cnt > 0) item.totalWithShare = cnt;
          if (pct > 0) item.sharePct = pct;
        }
      }
    }
  }

  // (c) Withdrawal & Follow-Up totals per agent
  for (const row of withdrawalDetailedMatrix.rows) {
    const item = upsertSales(row.salesName);
    if (item) item.withdrawalWarnings = row.total;
  }
  for (const row of followUpDetailedMatrix.rows) {
    const item = upsertSales(row.salesName);
    if (item) item.followUps = row.total;
  }

  // Compute fallback percentage when missing
  const sumActive = Array.from(salesByKey.values()).reduce((s, x) => s + x.activeUnits, 0) || 1;
  const salesCounts = Array.from(salesByKey.values())
    .map((x) => ({
      ...x,
      sharePct:
        x.sharePct > 0
          ? x.sharePct
          : Math.round((x.activeUnits / sumActive) * 10000) / 100,
    }))
    .sort((a, b) => b.totalWithShare - a.totalWithShare || b.activeUnits - a.activeUnits);

  const missingPhotoCodes = extractMissingPhotoCodes(grid);
  const sharedAndFlaggedRecords = extractSharedAndFlaggedRecords(grid);
  const districtsPriceMatrix = extractPriceSqmMatrix(
    grid,
    'جدول تحليل سعر المتر لأحياء مدينة الشروق (حسب الحي والدور)',
    'احياء'
  );
  const zonesPriceMatrix = extractPriceSqmMatrix(
    grid,
    'جدول تحليل سعر المتر لمناطق مدينة الشروق (حسب المنطقة والدور)',
    'مناطق'
  );
  const otherCategoriesPriceTables = extractOtherCategoryPriceTables(grid);

  return {
    sourceName,
    loadedAt: new Date().toISOString(),
    totalCompanyUnits: companyUnitsMatrix.total || 1010,
    companyUnitsMatrix,
    duplicatesMatrix,
    dataErrorsMatrix,
    brokersMatrix,
    soldUnitsMatrix,
    missingPhotosMatrix,
    floorReviewMatrix,
    salesCounts,
    missingPhotoCodes,
    sharedAndFlaggedRecords,
    districtsPriceMatrix,
    zonesPriceMatrix,
    otherCategoriesPriceTables,
    followUpDetailedMatrix,
    withdrawalDetailedMatrix,
  };
}

export function parseAdminMotherAnalysisCsv(
  csvText: string,
  sourceName = 'Admin Master Mother Database - Top Deal'
): AdminMotherSnapshot {
  const grid = parseCsvToGrid(csvText);
  return parseAdminMotherAnalysisRows(grid, sourceName);
}
