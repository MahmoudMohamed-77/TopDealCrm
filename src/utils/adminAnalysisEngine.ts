import type { Lead, PropertyUnit, SalesRangeAllocation } from '../types';

export type AnalysisTableId =
  | 'duplicates'
  | 'data_errors'
  | 'withdrawal_summary'
  | 'sold_units'
  | 'missing_photos_sales'
  | 'units_per_sales'
  | 'company_totals'
  | 'brokers'
  | 'units_without_photos'
  | 'shared_data'
  | 'price_sqm_districts'
  | 'price_sqm_zones'
  | 'withdrawal_detailed';

export interface DuplicateRow {
  groupKey: string;
  matchReason: string;
  ownerPhone: string;
  ownerName: string;
  unitCount: number;
  codes: string[];
  districts: string[];
  salesAgents: string[];
  units: PropertyUnit[];
}

export interface DataErrorRow {
  unit: PropertyUnit;
  severity: 'عالي' | 'متوسط';
  errors: string[];
}

export interface WithdrawalSummaryRow {
  salesName: string;
  rangeLabel: string;
  totalUnits: number;
  staleOrHaltedCount: number;
  errorUnitsCount: number;
  missingPhotosCount: number;
  warningLevel: 'طبيعي' | 'تنبيه متابعة' | 'إنذار سحب';
  reasonSummary: string;
}

export interface MissingPhotosBySalesRow {
  salesName: string;
  totalUnits: number;
  withPhotos: number;
  missingPhotos: number;
  completionPct: number;
}

export interface UnitsPerSalesRow {
  salesName: string;
  rangeLabel: string;
  capacity: number;
  totalUnits: number;
  available: number;
  sold: number;
  halted: number;
  featured: number;
  finished: number;
  halfFinished: number;
  totalValueEgp: number;
  utilizationPct: number;
}

export interface CompanyTotalBreakdownRow {
  category: string;
  total: number;
  available: number;
  sold: number;
  halted: number;
  finished: number;
  halfFinished: number;
  avgPriceEgp: number;
  totalValueEgp: number;
}

export interface BrokerRow {
  phone: string;
  ownerNames: string[];
  unitCount: number;
  codes: string[];
  districts: string[];
  salesAgents: string[];
  units: PropertyUnit[];
}

export interface SharedDataRow {
  sharedKey: string;
  sharedType: 'نفس رقم المالك مع أكثر من سيلز' | 'نفس العقار مع أكثر من سيلز';
  ownerPhone: string;
  district: string;
  salesAgents: string[];
  codes: string[];
  units: PropertyUnit[];
}

export interface PricePerSqmRow {
  district: string;
  locationCategory: string;
  unitCount: number;
  minPricePerSqm: number;
  avgPricePerSqm: number;
  maxPricePerSqm: number;
  finishedAvgSqm: number | null;
  halfFinishedAvgSqm: number | null;
}

export interface WithdrawalDetailRow {
  unit: PropertyUnit;
  salesName: string;
  daysOld: number;
  warningType: 'إنذار سحب' | 'تنبيه متابعة';
  issues: string[];
  recommendedAction: string;
}

export interface AdminAnalysisReport {
  availableSalesNames: string[];
  duplicates: DuplicateRow[];
  dataErrors: DataErrorRow[];
  withdrawalSummary: WithdrawalSummaryRow[];
  soldUnits: PropertyUnit[];
  missingPhotosBySales: MissingPhotosBySalesRow[];
  unitsPerSales: UnitsPerSalesRow[];
  companyTotals: {
    totalUnits: number;
    availableUnits: number;
    soldUnits: number;
    haltedUnits: number;
    featuredUnits: number;
    totalLeads: number;
    totalPortfolioValueEgp: number;
    avgPricePerSqmEgp: number;
    byCategory: CompanyTotalBreakdownRow[];
  };
  brokers: BrokerRow[];
  unitsWithoutPhotos: PropertyUnit[];
  sharedData: SharedDataRow[];
  priceSqmDistricts: PricePerSqmRow[];
  priceSqmZones: PricePerSqmRow[];
  withdrawalDetailed: WithdrawalDetailRow[];
}

function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return '';
  const digits = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '');
  if (digits.startsWith('20') && digits.length === 12) return `0${digits.slice(2)}`;
  return digits;
}

function isValidEgyptPhone(phone: string): boolean {
  return /^01[0125]\d{8}$/.test(phone);
}

function hasRealPhotos(unit: PropertyUnit): boolean {
  const cover = (unit.cover_image_url || '').trim();
  const gallery = (unit.gallery_urls || []).filter((g) => Boolean(g && g.trim()));
  if (!cover && gallery.length === 0) return false;
  // Treat units with only 1 generic default asset or empty gallery as missing full photos
  if (gallery.length < 2) return false;
  return true;
}

function daysSince(iso: string): number {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((Date.now() - t) / (1000 * 60 * 60 * 24)));
}

function buildPricePerSqmRows(units: PropertyUnit[]): PricePerSqmRow[] {
  const byDistrict = new Map<string, PropertyUnit[]>();
  for (const u of units) {
    if (u.area_sqm <= 0 || u.price_egp <= 0) continue;
    const key = u.district.trim() || 'غير محدد';
    const arr = byDistrict.get(key) || [];
    arr.push(u);
    byDistrict.set(key, arr);
  }

  const rows: PricePerSqmRow[] = [];
  for (const [district, list] of byDistrict.entries()) {
    const prices = list.map((u) => Math.round(u.price_egp / u.area_sqm));
    const finishedPrices = list
      .filter((u) => u.finishing === 'متشطب')
      .map((u) => Math.round(u.price_egp / u.area_sqm));
    const halfPrices = list
      .filter((u) => u.finishing === 'نصف تشطيب')
      .map((u) => Math.round(u.price_egp / u.area_sqm));

    const avg = (arr: number[]) =>
      arr.length > 0 ? Math.round(arr.reduce((s, n) => s + n, 0) / arr.length) : null;

    rows.push({
      district,
      locationCategory: list[0]?.location_category || 'أحياء',
      unitCount: list.length,
      minPricePerSqm: Math.min(...prices),
      avgPricePerSqm: avg(prices) || 0,
      maxPricePerSqm: Math.max(...prices),
      finishedAvgSqm: avg(finishedPrices),
      halfFinishedAvgSqm: avg(halfPrices),
    });
  }

  rows.sort((a, b) => b.avgPricePerSqm - a.avgPricePerSqm);
  return rows;
}

export function computeAdminAnalysis(
  allUnits: PropertyUnit[],
  allocations: SalesRangeAllocation[],
  leads: Lead[],
  selectedSalesFilter: string
): AdminAnalysisReport {
  const salesNameSet = new Set<string>();
  for (const u of allUnits) {
    if (u.assigned_sales_name) salesNameSet.add(u.assigned_sales_name);
  }
  for (const a of allocations) {
    if (a.sales_name) salesNameSet.add(a.sales_name);
  }
  const availableSalesNames = Array.from(salesNameSet).sort((a, b) => a.localeCompare(b));

  const filterKey = selectedSalesFilter.trim().toLowerCase();
  const units =
    filterKey && filterKey !== 'all'
      ? allUnits.filter((u) => u.assigned_sales_name.toLowerCase() === filterKey)
      : allUnits;

  const filteredAllocations =
    filterKey && filterKey !== 'all'
      ? allocations.filter((a) => a.sales_name.toLowerCase() === filterKey)
      : allocations;

  // 1. جدول الدوبلكيت (Duplicates by phone OR identical district + area + floor + price)
  const phoneGroups = new Map<string, PropertyUnit[]>();
  const specGroups = new Map<string, PropertyUnit[]>();

  for (const u of units) {
    const phone = normalizePhone(u.owner_phone);
    if (phone.length >= 8) {
      const arr = phoneGroups.get(phone) || [];
      arr.push(u);
      phoneGroups.set(phone, arr);
    }
    const specKey = `${u.district.trim().toLowerCase()}|${u.area_sqm}|${u.floor.trim().toLowerCase()}|${u.price_egp}`;
    const sArr = specGroups.get(specKey) || [];
    sArr.push(u);
    specGroups.set(specKey, sArr);
  }

  const duplicates: DuplicateRow[] = [];
  const seenDuplicateSets = new Set<string>();

  for (const [phone, list] of phoneGroups.entries()) {
    if (list.length < 2) continue;
    const setId = list
      .map((u) => u.code)
      .sort()
      .join(',');
    seenDuplicateSets.add(setId);
    duplicates.push({
      groupKey: `phone_${phone}`,
      matchReason: 'تكرار رقم المالك',
      ownerPhone: phone,
      ownerName: list.find((u) => u.owner_name)?.owner_name || 'غير مسجل',
      unitCount: list.length,
      codes: list.map((u) => u.code),
      districts: Array.from(new Set(list.map((u) => u.district))),
      salesAgents: Array.from(new Set(list.map((u) => u.assigned_sales_name))),
      units: list,
    });
  }

  for (const [specKey, list] of specGroups.entries()) {
    if (list.length < 2) continue;
    const setId = list
      .map((u) => u.code)
      .sort()
      .join(',');
    if (seenDuplicateSets.has(setId)) continue;
    duplicates.push({
      groupKey: `spec_${specKey}`,
      matchReason: 'تطابق المنطقة والمساحة والدور والسعر',
      ownerPhone: normalizePhone(list[0]?.owner_phone) || '—',
      ownerName: list[0]?.owner_name || 'غير مسجل',
      unitCount: list.length,
      codes: list.map((u) => u.code),
      districts: Array.from(new Set(list.map((u) => u.district))),
      salesAgents: Array.from(new Set(list.map((u) => u.assigned_sales_name))),
      units: list,
    });
  }

  // 2. جدول الأخطاء في البيانات (Data Errors)
  const dataErrors: DataErrorRow[] = [];
  for (const u of units) {
    const errors: string[] = [];
    const phone = normalizePhone(u.owner_phone);
    if (!phone) {
      errors.push('رقم المالك مفقود');
    } else if (!isValidEgyptPhone(phone)) {
      errors.push(`رقم المالك غير مكتمل أو بصيغة غير صحيحة (${u.owner_phone})`);
    }
    if (!u.owner_name || u.owner_name.includes('غير مسجل') || u.owner_name.length < 3) {
      errors.push('اسم المالك غير واضح أو مفقود');
    }
    if (u.price_egp <= 0) {
      errors.push('السعر يساوي صفر أو غير محدد');
    } else if (u.area_sqm > 0 && u.price_egp / u.area_sqm < 4000) {
      errors.push('سعر المتر أقل من المنطقي (< 4,000 ج.م) — راجع الأصفار');
    }
    if (u.area_sqm < 35) {
      errors.push('المساحة غير منطقية (< 35 م²)');
    }
    if (!u.code || u.code.length < 3 || !/\d/.test(u.code)) {
      errors.push('كود الوحدة غير مطابق لنظام التكويد');
    }
    if (!u.district || u.district === 'مدينة الشروق') {
      errors.push('لم يتم تحديد الحي/الكمبوند بدقة داخل الشروق');
    }
    if (!u.floor) {
      errors.push('الدور غير محدد');
    }

    if (errors.length > 0) {
      const high = !phone || !isValidEgyptPhone(phone) || u.price_egp <= 0;
      dataErrors.push({
        unit: u,
        severity: high ? 'عالي' : 'متوسط',
        errors,
      });
    }
  }

  // 4. جدول الوحدات المتباعة (Sold & Halted Units)
  const soldUnits = units.filter((u) => u.status === 'مباع' || u.status === 'إيقاف بيع');

  // 9. جدول الوحدات من غير صور (Units Without Photos)
  const unitsWithoutPhotos = units.filter((u) => !hasRealPhotos(u));

  // 8. جدول البروكر (Brokers: Same owner phone listed on >= 2 different units)
  const brokers: BrokerRow[] = [];
  for (const [phone, list] of phoneGroups.entries()) {
    if (list.length < 2) continue;
    brokers.push({
      phone,
      ownerNames: Array.from(new Set(list.map((u) => u.owner_name || 'غير مسجل'))),
      unitCount: list.length,
      codes: list.map((u) => u.code),
      districts: Array.from(new Set(list.map((u) => u.district))),
      salesAgents: Array.from(new Set(list.map((u) => u.assigned_sales_name))),
      units: list,
    });
  }
  brokers.sort((a, b) => b.unitCount - a.unitCount);

  // 10. جدول الداتا المشتركة (Shared Data across >= 2 DIFFERENT sales agents)
  const sharedData: SharedDataRow[] = [];
  const seenShared = new Set<string>();
  for (const [phone, list] of phoneGroups.entries()) {
    const agents = Array.from(new Set(list.map((u) => u.assigned_sales_name).filter(Boolean)));
    if (agents.length >= 2) {
      seenShared.add(phone);
      sharedData.push({
        sharedKey: `shared_phone_${phone}`,
        sharedType: 'نفس رقم المالك مع أكثر من سيلز',
        ownerPhone: phone,
        district: Array.from(new Set(list.map((u) => u.district))).join(' / '),
        salesAgents: agents,
        codes: list.map((u) => u.code),
        units: list,
      });
    }
  }
  for (const [specKey, list] of specGroups.entries()) {
    const agents = Array.from(new Set(list.map((u) => u.assigned_sales_name).filter(Boolean)));
    if (agents.length >= 2) {
      const firstPhone = normalizePhone(list[0]?.owner_phone);
      if (firstPhone && seenShared.has(firstPhone)) continue;
      sharedData.push({
        sharedKey: `shared_spec_${specKey}`,
        sharedType: 'نفس العقار مع أكثر من سيلز',
        ownerPhone: firstPhone || '—',
        district: list[0]?.district || '—',
        salesAgents: agents,
        codes: list.map((u) => u.code),
        units: list,
      });
    }
  }

  // 5 & 6. Per-Sales Missing Photos & Analytical Count of Units Per Sales
  const salesMap = new Map<string, PropertyUnit[]>();
  for (const a of filteredAllocations) {
    if (!salesMap.has(a.sales_name)) salesMap.set(a.sales_name, []);
  }
  for (const u of units) {
    const name = u.assigned_sales_name || 'غير محدد';
    const arr = salesMap.get(name) || [];
    arr.push(u);
    salesMap.set(name, arr);
  }

  const missingPhotosBySales: MissingPhotosBySalesRow[] = [];
  const unitsPerSales: UnitsPerSalesRow[] = [];
  const withdrawalSummary: WithdrawalSummaryRow[] = [];
  const withdrawalDetailed: WithdrawalDetailRow[] = [];

  const errorByUnitId = new Map<number, string[]>();
  for (const e of dataErrors) {
    errorByUnitId.set(e.unit.id, e.errors);
  }

  for (const [salesName, list] of salesMap.entries()) {
    const alloc = allocations.find(
      (a) => a.sales_name.toLowerCase() === salesName.toLowerCase()
    );
    const capacity = alloc ? alloc.range_end - alloc.range_start + 1 : 50;
    const rangeLabel = alloc ? `${alloc.range_start}–${alloc.range_end}` : '—';

    const total = list.length;
    const missingPhotos = list.filter((u) => !hasRealPhotos(u)).length;
    const withPhotos = total - missingPhotos;
    const completionPct = total > 0 ? Math.round((withPhotos / total) * 100) : 100;

    if (total > 0 || alloc) {
      missingPhotosBySales.push({
        salesName,
        totalUnits: total,
        withPhotos,
        missingPhotos,
        completionPct,
      });
    }

    const available = list.filter((u) => u.status === 'متاح').length;
    const sold = list.filter((u) => u.status === 'مباع').length;
    const halted = list.filter((u) => u.status === 'إيقاف بيع').length;
    const featured = list.filter((u) => u.is_featured).length;
    const finished = list.filter((u) => u.finishing === 'متشطب').length;
    const halfFinished = list.filter((u) => u.finishing === 'نصف تشطيب').length;
    const totalValueEgp = list.reduce((sum, u) => sum + (u.price_egp || 0), 0);
    const usedForPct = Math.max(total, alloc?.used_slots ?? 0);

    if (total > 0 || alloc) {
      unitsPerSales.push({
        salesName,
        rangeLabel,
        capacity,
        totalUnits: total,
        available,
        sold,
        halted,
        featured,
        finished,
        halfFinished,
        totalValueEgp,
        utilizationPct: Math.min(100, Math.round((usedForPct / capacity) * 100)),
      });
    }

    // 3 & 13. Withdrawal & Follow-Up Warnings (Summary + Detailed)
    let staleOrHaltedCount = 0;
    let errorUnitsCount = 0;

    for (const u of list) {
      const ageDays = daysSince(u.created_at);
      const unitErrors = errorByUnitId.get(u.id) || [];
      const issues: string[] = [];

      if (u.status === 'إيقاف بيع') {
        issues.push('الوحدة بحالة "إيقاف بيع" وتحتاج مراجعة المالك');
      }
      if (ageDays >= 30 && u.status === 'متاح') {
        issues.push(`مرّ ${ageDays} يوماً بدون تحديث الحالة أو السعر`);
      }
      if (unitErrors.length > 0) {
        errorUnitsCount++;
        issues.push(...unitErrors);
      }
      if (!hasRealPhotos(u)) {
        issues.push('صور الوحدة ناقصة');
      }

      if (issues.length > 0) {
        if (ageDays >= 30 || u.status === 'إيقاف بيع') staleOrHaltedCount++;
        const isCritical = ageDays >= 45 || u.status === 'إيقاف بيع' || unitErrors.length >= 2;
        withdrawalDetailed.push({
          unit: u,
          salesName,
          daysOld: ageDays,
          warningType: isCritical ? 'إنذار سحب' : 'تنبيه متابعة',
          issues,
          recommendedAction: isCritical
            ? 'سحب أو إعادة توزيع الوحدة بعد مراجعة السيلز'
            : 'متابعة السيلز لاستكمال البيانات وتحديث السعر',
        });
      }
    }

    if (total > 0 || (alloc && alloc.connection_status === 'Connected')) {
      let warningLevel: 'طبيعي' | 'تنبيه متابعة' | 'إنذار سحب' = 'طبيعي';
      let reasonSummary = 'الداتا مكتملة ومحدّثة';
      if (total === 0 && alloc?.connection_status === 'Connected') {
        warningLevel = 'إنذار سحب';
        reasonSummary = 'نطاق متصل بدون أي وحدات مسجلة حتى الآن';
      } else if (staleOrHaltedCount >= 2 || errorUnitsCount >= 2) {
        warningLevel = 'إنذار سحب';
        reasonSummary = `${errorUnitsCount} أخطاء بيانات و ${staleOrHaltedCount} وحدات متوقفة/قديمة`;
      } else if (staleOrHaltedCount >= 1 || errorUnitsCount >= 1 || missingPhotos >= 1) {
        warningLevel = 'تنبيه متابعة';
        reasonSummary = `يتطلب استكمال ${missingPhotos} صور / ${errorUnitsCount} ملاحظات بيانات`;
      }

      withdrawalSummary.push({
        salesName,
        rangeLabel,
        totalUnits: total,
        staleOrHaltedCount,
        errorUnitsCount,
        missingPhotosCount: missingPhotos,
        warningLevel,
        reasonSummary,
      });
    }
  }

  unitsPerSales.sort((a, b) => b.totalUnits - a.totalUnits);
  missingPhotosBySales.sort((a, b) => b.missingPhotos - a.missingPhotos);
  const levelOrder = { 'إنذار سحب': 0, 'تنبيه متابعة': 1, طبيعي: 2 };
  withdrawalSummary.sort(
    (a, b) => levelOrder[a.warningLevel] - levelOrder[b.warningLevel] || b.totalUnits - a.totalUnits
  );
  withdrawalDetailed.sort((a, b) => {
    const o = { 'إنذار سحب': 0, 'تنبيه متابعة': 1 };
    return o[a.warningType] - o[b.warningType] || b.daysOld - a.daysOld;
  });

  // 7. جدول إجمالي عدد الوحدات في الشركة
  const categories = ['كمبوند', 'أحياء', 'مناطق', 'إسكان'] as const;
  const byCategory: CompanyTotalBreakdownRow[] = categories.map((cat) => {
    const list = units.filter((u) => u.location_category === cat);
    const totalValueEgp = list.reduce((s, u) => s + (u.price_egp || 0), 0);
    return {
      category: cat,
      total: list.length,
      available: list.filter((u) => u.status === 'متاح').length,
      sold: list.filter((u) => u.status === 'مباع').length,
      halted: list.filter((u) => u.status === 'إيقاف بيع').length,
      finished: list.filter((u) => u.finishing === 'متشطب').length,
      halfFinished: list.filter((u) => u.finishing === 'نصف تشطيب').length,
      avgPriceEgp: list.length > 0 ? Math.round(totalValueEgp / list.length) : 0,
      totalValueEgp,
    };
  });

  const pricedUnits = units.filter((u) => u.area_sqm > 0 && u.price_egp > 0);
  const avgPricePerSqmEgp =
    pricedUnits.length > 0
      ? Math.round(
          pricedUnits.reduce((sum, u) => sum + u.price_egp / u.area_sqm, 0) / pricedUnits.length
        )
      : 0;

  // 11. جدول تحليل سعر المتر لأحياء
  const priceSqmDistricts = buildPricePerSqmRows(
    units.filter((u) => u.location_category === 'أحياء')
  );

  // 12. جدول تحليل سعر المتر لمناطق (مناطق + كمبوند + إسكان)
  const priceSqmZones = buildPricePerSqmRows(
    units.filter((u) => u.location_category !== 'أحياء')
  );

  return {
    availableSalesNames,
    duplicates,
    dataErrors,
    withdrawalSummary,
    soldUnits,
    missingPhotosBySales,
    unitsPerSales,
    companyTotals: {
      totalUnits: units.length,
      availableUnits: units.filter((u) => u.status === 'متاح').length,
      soldUnits: units.filter((u) => u.status === 'مباع').length,
      haltedUnits: units.filter((u) => u.status === 'إيقاف بيع').length,
      featuredUnits: units.filter((u) => u.is_featured).length,
      totalLeads: leads.length,
      totalPortfolioValueEgp: units.reduce((s, u) => s + (u.price_egp || 0), 0),
      avgPricePerSqmEgp,
      byCategory,
    },
    brokers,
    unitsWithoutPhotos,
    sharedData,
    priceSqmDistricts,
    priceSqmZones,
    withdrawalDetailed,
  };
}
