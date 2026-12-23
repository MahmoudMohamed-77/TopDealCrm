import { REP_REPORT_SHEETS, repReportSheetUrl } from './repReportSheets.ts';
import { topDealCodeNumber } from '../utils/topdealCodePreview.ts';
import type {
  CodeMatrixEntry,
  DemoUserProfile,
  FinishingType,
  Lead,
  LeadsPerSalesRow,
  LocationCategory,
  OrientationType,
  PrefixLegendItem,
  PresentationBooking,
  PropertyUnit,
  SalesEvaluationItem,
  SalesInspectionEntry,
  SalesRangeAllocation,
  SalesReportFixedConfig,
  SalesTaskItem,
  SqcReportRow,
  TeamId,
  TeamInspectionRecord,
  TeamPerformanceRepRow,
} from '../types.ts';

export const DEFAULT_RESPONDER_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSeJLDzeVE_fBCmrzuPuLATTdf_j3-9TDUBzy2d94I0iq9vBPg/viewform?usp=sharing&ouid=100707890957697454037';

export const DEFAULT_FARAH_SHEET_ID = '1kswmTcnTylsk436UPzN-c1duklon9hANeslIIUfElog';
export const DEFAULT_FARAH_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1kswmTcnTyIsk436UPzN-c1dukIon9hANEslIIUfEIog/edit';
export const DEFAULT_ABDO_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1z0jlPU3xwJNQcl12imP226TDVWJFhvEpmBfRa3g19mc/edit';

/**
 * Old sheet IDs that were saved with typos (l ↔ I). Any saved link that still holds one
 * (localStorage / Firestore app_meta / sales_report_configs) is silently repaired.
 */
const BROKEN_SHEET_ID_FIXES: Record<string, string> = {
  '1kswmTcnTylsk436UPzN-c1duklon9hANeslIIUfElog': '1kswmTcnTyIsk436UPzN-c1dukIon9hANEslIIUfEIog',
};

export function repairKnownSheetUrl(url: string | undefined | null): string {
  let out = String(url || '').trim();
  for (const [bad, good] of Object.entries(BROKEN_SHEET_ID_FIXES)) {
    if (out.includes(bad)) out = out.split(bad).join(good);
  }
  return out;
}

export const IMG_LIVING = '/src/assets/images/shorouk_luxury_living_1796560041409.jpg';
export const IMG_FACADE = '/src/assets/images/shorouk_compound_facade_1796560042065.jpg';
export const IMG_VILLA = '/src/assets/images/shorouk_villa_pool_1796560044158.jpg';
export const IMG_KITCHEN = '/src/assets/images/shorouk_modern_kitchen_1796560044361.jpg';
export const IMG_MASTER = '/src/assets/images/shorouk_master_suite_1796560044184.jpg';
export const IMG_HALF = '/src/assets/images/shorouk_halffinished_interior_1796560044876.jpg';

export const TOP_DEAL_PREFIX_LEGEND: PrefixLegendItem[] = [
  { letter: 'A', meaning_ar: 'أحياء', description: 'وحدات الأحياء السكنية في مدينة الشروق' },
  { letter: 'F', meaning_ar: 'متشطب', description: 'تشطيب كامل / سوبر لوكس / ألترا لوكس' },
  { letter: 'K', meaning_ar: 'كمبوند', description: 'البروج، سوديك إيست، المعادي فيو، دفينا' },
  { letter: 'CO', meaning_ar: 'تجاري', description: 'محلات، مكاتب إدارية، عيادات' },
  { letter: 'P', meaning_ar: 'عمارات', description: 'عمارات كاملة للبيع والاستثمار' },
  { letter: 'G', meaning_ar: 'أراضي', description: 'قطع أراضي سكنية وتجارية بالشروق' },
  { letter: 'V', meaning_ar: 'فيلا كاملة', description: 'فيلات مستقلة وتاون هاوس وتوين هاوس' },
  { letter: 'H', meaning_ar: 'إسكان', description: 'وحدات الإسكان والمشاريع القومية' },
  { letter: 'D', meaning_ar: 'دوبلكس', description: 'دوبلكسات أحياء، مناطق، أو كمبوندات' },
];

export const TOP_DEAL_CODE_MATRIX: CodeMatrixEntry[] = [
  { group: 'أحياء', label_ar: 'أحياء - متشطب - أمامي', base_code: 'FA100000', example_mahmoud: 'FA100801', location_category: 'أحياء', unit_type: 'شقة سكنية', finishing: 'متشطب', orientation: 'أمامي' },
  { group: 'أحياء', label_ar: 'أحياء - متشطب - خلفي', base_code: 'FA200000', example_mahmoud: 'FA200801', location_category: 'أحياء', unit_type: 'شقة سكنية', finishing: 'متشطب', orientation: 'خلفي' },
  { group: 'أحياء', label_ar: 'أحياء - نصف تشطيب - أمامي', base_code: 'A100000', example_mahmoud: 'A100801', location_category: 'أحياء', unit_type: 'شقة سكنية', finishing: 'نصف تشطيب', orientation: 'أمامي' },
  { group: 'أحياء', label_ar: 'أحياء - نصف تشطيب - خلفي', base_code: 'A200000', example_mahmoud: 'A200801', location_category: 'أحياء', unit_type: 'شقة سكنية', finishing: 'نصف تشطيب', orientation: 'خلفي' },
  { group: 'مناطق', label_ar: 'مناطق - متشطب - أمامي', base_code: 'F100000', example_mahmoud: 'F100801', location_category: 'مناطق', unit_type: 'شقة سكنية', finishing: 'متشطب', orientation: 'أمامي' },
  { group: 'مناطق', label_ar: 'مناطق - متشطب - خلفي', base_code: 'F200000', example_mahmoud: 'F200801', location_category: 'مناطق', unit_type: 'شقة سكنية', finishing: 'متشطب', orientation: 'خلفي' },
  { group: 'مناطق', label_ar: 'مناطق - نصف تشطيب - أمامي', base_code: '100000', example_mahmoud: '100801', location_category: 'مناطق', unit_type: 'شقة سكنية', finishing: 'نصف تشطيب', orientation: 'أمامي' },
  { group: 'مناطق', label_ar: 'مناطق - نصف تشطيب - خلفي', base_code: '200000', example_mahmoud: '200801', location_category: 'مناطق', unit_type: 'شقة سكنية', finishing: 'نصف تشطيب', orientation: 'خلفي' },
  { group: 'كمبوندات', label_ar: 'كمبوندات - متشطب', base_code: 'KF300000', example_mahmoud: 'KF300801', location_category: 'كمبوند', unit_type: 'شقة سكنية', finishing: 'متشطب', orientation: 'أمامي' },
  { group: 'كمبوندات', label_ar: 'كمبوندات - نصف تشطيب', base_code: 'K300000', example_mahmoud: 'K300801', location_category: 'كمبوند', unit_type: 'شقة سكنية', finishing: 'نصف تشطيب', orientation: 'أمامي' },
  { group: 'كمبوندات دوبلكسات', label_ar: 'كمبوند - دوبلكس - متشطب', base_code: 'FDK400000', example_mahmoud: 'FDK400801', location_category: 'كمبوند', unit_type: 'دوبلكس', finishing: 'متشطب', orientation: 'أمامي' },
  { group: 'كمبوندات دوبلكسات', label_ar: 'كمبوند - دوبلكس - نصف تشطيب', base_code: 'DK400000', example_mahmoud: 'DK400801', location_category: 'كمبوند', unit_type: 'دوبلكس', finishing: 'نصف تشطيب', orientation: 'أمامي' },
  { group: 'دوبلكس أحياء', label_ar: 'دوبلكس أحياء - متشطب - أمامي', base_code: 'DFA500000', example_mahmoud: 'DFA500801', location_category: 'أحياء', unit_type: 'دوبلكس', finishing: 'متشطب', orientation: 'أمامي' },
  { group: 'دوبلكس أحياء', label_ar: 'دوبلكس أحياء - متشطب - خلفي', base_code: 'DFA600000', example_mahmoud: 'DFA600801', location_category: 'أحياء', unit_type: 'دوبلكس', finishing: 'متشطب', orientation: 'خلفي' },
  { group: 'دوبلكس أحياء', label_ar: 'دوبلكس أحياء - نصف تشطيب - أمامي', base_code: 'DA500000', example_mahmoud: 'DA500801', location_category: 'أحياء', unit_type: 'دوبلكس', finishing: 'نصف تشطيب', orientation: 'أمامي' },
  { group: 'دوبلكس أحياء', label_ar: 'دوبلكس أحياء - نصف تشطيب - خلفي', base_code: 'DA600000', example_mahmoud: 'DA600801', location_category: 'أحياء', unit_type: 'دوبلكس', finishing: 'نصف تشطيب', orientation: 'خلفي' },
  { group: 'دوبلكسات مناطق', label_ar: 'دوبلكس مناطق - متشطب - أمامي', base_code: 'DF700000', example_mahmoud: 'DF700801', location_category: 'مناطق', unit_type: 'دوبلكس', finishing: 'متشطب', orientation: 'أمامي' },
  { group: 'دوبلكسات مناطق', label_ar: 'دوبلكس مناطق - متشطب - خلفي', base_code: 'DF800000', example_mahmoud: 'DF800801', location_category: 'مناطق', unit_type: 'دوبلكس', finishing: 'متشطب', orientation: 'خلفي' },
  { group: 'دوبلكسات مناطق', label_ar: 'دوبلكس مناطق - نصف تشطيب - أمامي', base_code: 'D700000', example_mahmoud: 'D700801', location_category: 'مناطق', unit_type: 'دوبلكس', finishing: 'نصف تشطيب', orientation: 'أمامي' },
  { group: 'دوبلكسات مناطق', label_ar: 'دوبلكس مناطق - نصف تشطيب - خلفي', base_code: 'D800000', example_mahmoud: 'D800801', location_category: 'مناطق', unit_type: 'دوبلكس', finishing: 'نصف تشطيب', orientation: 'خلفي' },
  { group: 'تجاري وإسكان', label_ar: 'تجاري متشطب', base_code: 'COF100000', example_mahmoud: 'COF100801', location_category: 'مناطق', unit_type: 'تجاري', finishing: 'متشطب', orientation: 'أمامي' },
  { group: 'تجاري وإسكان', label_ar: 'تجاري نصف تشطيب', base_code: 'CO100000', example_mahmoud: 'CO100801', location_category: 'مناطق', unit_type: 'تجاري', finishing: 'نصف تشطيب', orientation: 'أمامي' },
  { group: 'تجاري وإسكان', label_ar: 'إسكان - متشطب', base_code: 'FH100000', example_mahmoud: 'FH100801', location_category: 'إسكان', unit_type: 'شقة سكنية', finishing: 'متشطب', orientation: 'أمامي' },
  { group: 'تجاري وإسكان', label_ar: 'إسكان - نصف تشطيب', base_code: 'H100000', example_mahmoud: 'H100801', location_category: 'إسكان', unit_type: 'شقة سكنية', finishing: 'نصف تشطيب', orientation: 'أمامي' },
  { group: 'عمارات وفيلات وأراضي', label_ar: 'فيلا متشطب', base_code: 'VF100000', example_mahmoud: 'VF100801', location_category: 'أحياء', unit_type: 'فيلا مستقلة', finishing: 'متشطب', orientation: 'أمامي' },
  { group: 'عمارات وفيلات وأراضي', label_ar: 'فيلا نصف تشطيب', base_code: 'V100000', example_mahmoud: 'V100801', location_category: 'أحياء', unit_type: 'فيلا مستقلة', finishing: 'نصف تشطيب', orientation: 'أمامي' },
  { group: 'عمارات وفيلات وأراضي', label_ar: 'عمارات', base_code: 'P100000', example_mahmoud: 'P100801', location_category: 'أحياء', unit_type: 'عمارة كاملة', finishing: 'نصف تشطيب', orientation: 'أمامي' },
  { group: 'عمارات وفيلات وأراضي', label_ar: 'أراضي', base_code: 'G100000', example_mahmoud: 'G100801', location_category: 'أحياء', unit_type: 'أرض', finishing: 'نصف تشطيب', orientation: 'أمامي' },
];

export function generateTopDealUnitCode(params: {
  locationCategory: LocationCategory;
  unitType: string;
  finishing: FinishingType;
  orientation: OrientationType;
  sequenceNumber: number;
}): string {
  const isFinished = params.finishing === 'متشطب';
  const isBack = params.orientation === 'خلفي';
  const type = params.unitType;

  let prefix = '';
  let baseBlock = 100000;

  if (type === 'فيلا مستقلة' || type === 'تاون هاوس') {
    prefix = isFinished ? 'VF' : 'V';
  } else if (type === 'عمارة كاملة') {
    prefix = 'P';
  } else if (type === 'أرض') {
    prefix = 'G';
  } else if (type === 'تجاري') {
    prefix = isFinished ? 'COF' : 'CO';
  } else if (params.locationCategory === 'إسكان') {
    prefix = isFinished ? 'FH' : 'H';
  } else if (type === 'دوبلكس') {
    if (params.locationCategory === 'كمبوند') {
      prefix = isFinished ? 'FDK' : 'DK';
      baseBlock = 400000;
    } else if (params.locationCategory === 'أحياء') {
      prefix = isFinished ? 'DFA' : 'DA';
      baseBlock = isBack ? 600000 : 500000;
    } else {
      prefix = isFinished ? 'DF' : 'D';
      baseBlock = isBack ? 800000 : 700000;
    }
  } else if (params.locationCategory === 'كمبوند') {
    prefix = isFinished ? 'KF' : 'K';
    baseBlock = 300000;
  } else if (params.locationCategory === 'أحياء') {
    prefix = isFinished ? 'FA' : 'A';
    baseBlock = isBack ? 200000 : 100000;
  } else {
    prefix = isFinished ? 'F' : '';
    baseBlock = isBack ? 200000 : 100000;
  }

  return `${prefix}${topDealCodeNumber(baseBlock, params.sequenceNumber)}`;
}

export function resolveSalesTeamByName(rawName: string): TeamId {
  const n = (rawName || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');

  if (
    n.includes('abdo') ||
    n.includes('عبده') ||
    n.includes('shimaa') ||
    n.includes('شيماء') ||
    n.includes('ayman') ||
    n.includes('ايمن') ||
    n.includes('mohamed m') ||
    n.includes('محمد محمود') ||
    n.includes('jana') ||
    n.includes('جني') ||
    n.includes('جنى') ||
    n.includes('desoky') ||
    n.includes('دسوقي')
  ) {
    return 'abdo';
  }

  if (
    n.includes('farah') ||
    n.includes('فرح') ||
    n.includes('tawfik') ||
    n.includes('توفيق') ||
    n === 'mahmoud' ||
    n.includes('adam') ||
    n.includes('ادم') ||
    n.includes('muhra') ||
    n.includes('مهره')
  ) {
    return 'farah';
  }

  return 'independent';
}

export function createSeedTeamMembers(): Omit<DemoUserProfile, 'id' | 'username'>[] {
  return [
    {
      email: 'topdealrealestate1@gmail.com',
      display_name: 'م. عماد الهواري',
      role: 'CEO',
      sales_alias: 'CEO',
      title_ar: 'المدير التنفيذي',
      team_id: 'independent',
      org_role: 'SALES_MANAGER',
      allowed_pages: [
        'dashboard',
        'team_follow_up',
        'sales_reports',
        'presentation_booking',
        'admin_sheet',
        'admin_audit',
        'admin_analysis',
        'featured',
        'finished',
        'half_finished',
        'leads',
        'ai_matcher',
        'phone_requests',
        'master_db',
        'permissions',
      ],
      can_add_sales_leads: true,
      allowed_report_emails: ['ALL'],
      is_active: true,
    },
    {
      email: 'admin@topdeal.investments',
      display_name: 'Mahmoud - Admin',
      role: 'ADMIN',
      sales_alias: 'Administration',
      title_ar: 'مدير العمليات والبيانات',
      team_id: 'independent',
      org_role: 'SALES_MANAGER',
      allowed_pages: [
        'dashboard',
        'team_follow_up',
        'sales_reports',
        'presentation_booking',
        'admin_sheet',
        'admin_audit',
        'admin_analysis',
        'featured',
        'finished',
        'half_finished',
        'leads',
        'ai_matcher',
        'phone_requests',
        'master_db',
        'permissions',
      ],
      can_add_sales_leads: true,
      allowed_report_emails: ['ALL'],
      is_active: true,
      range_start: 901,
      range_end: 950,
      responder_form_url: DEFAULT_RESPONDER_FORM_URL,
    },
    {
      email: 'saif@topdeal.investments',
      display_name: 'م. سيف الدين',
      role: 'SALES',
      // NB: the sheets' "saif" is Seif Ahmed (sales rep), not the sales manager.
      sales_alias: 'Seif Eldin',
      title_ar: 'مدير المبيعات (يوزّع الليدز ويتابع فريق عبده + فريق فرح + بدون فريق)',
      team_id: 'independent',
      org_role: 'SALES_MANAGER',
      allowed_pages: [
        'leads',
        'team_follow_up',
        'sales_reports',
        'presentation_booking',
        'featured',
        'finished',
        'half_finished',
        'ai_matcher',
        'phone_requests',
        'master_db',
      ],
      can_add_sales_leads: true,
      allowed_report_emails: ['ALL'],
      is_active: true,
      responder_form_url: DEFAULT_RESPONDER_FORM_URL,
    },
    {
      email: 'seif.ahmed@topdeal.investments',
      display_name: 'سيف أحمد',
      role: 'SALES',
      sales_alias: 'saif',
      title_ar: 'استشاري مبيعات — بدون فريق (نطاق 201–250)',
      team_id: 'independent',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 201,
      range_end: 250,
      responder_form_url: `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=saif`,
    },
    {
      email: 'abdo@topdeal.investments',
      display_name: 'Abdo Taha',
      role: 'SALES',
      sales_alias: 'Abdo Taha',
      title_ar: 'تيم ليدر — فريق عبده (نطاق 51–100)',
      team_id: 'abdo',
      org_role: 'TEAM_LEADER',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'half_finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: true,
      is_active: true,
      range_start: 51,
      range_end: 100,
      responder_form_url: `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=Abdo%20Taha`,
    },
    {
      email: 'farah@topdeal.investments',
      display_name: 'Farah Hammam',
      role: 'SALES',
      sales_alias: 'Farah Hammam',
      title_ar: 'تيم ليدر — فريق فرح (نطاق 301–350)',
      team_id: 'farah',
      org_role: 'TEAM_LEADER',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'half_finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: true,
      is_active: true,
      range_start: 301,
      range_end: 350,
      responder_form_url: `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=Farah%20Hammam`,
    },
    {
      email: 'mahmoud@topdeal.investments',
      display_name: 'Mahmoud Tawfik',
      role: 'SALES',
      sales_alias: 'Mahmoud Tawfik',
      title_ar: 'استشاري مبيعات — فريق فرح (نطاق 801–850)',
      team_id: 'farah',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'half_finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 801,
      range_end: 850,
      responder_form_url: DEFAULT_RESPONDER_FORM_URL,
    },
    {
      email: 'adam@topdeal.investments',
      display_name: 'أدم عصام',
      role: 'SALES',
      sales_alias: 'Adam',
      title_ar: 'استشاري مبيعات — فريق فرح (نطاق 1051–1100)',
      team_id: 'farah',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'half_finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 1051,
      range_end: 1100,
      responder_form_url: `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=Adam`,
    },
    {
      email: 'muhra@topdeal.investments',
      display_name: 'مهره',
      role: 'SALES',
      sales_alias: 'Muhra',
      title_ar: 'استشاري مبيعات — فريق فرح (نطاق 651–700)',
      team_id: 'farah',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'half_finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 651,
      range_end: 700,
    },
    {
      email: 'shimaa@topdeal.investments',
      display_name: 'شيماء',
      role: 'SALES',
      sales_alias: 'Shimaa',
      title_ar: 'استشاري مبيعات — فريق عبده (نطاق 501–550)',
      team_id: 'abdo',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'half_finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 501,
      range_end: 550,
    },
    {
      email: 'ayman@topdeal.investments',
      display_name: 'M.Ayman (محمد أيمن)',
      role: 'SALES',
      sales_alias: 'M.Ayman',
      title_ar: 'استشاري مبيعات — فريق عبده (نطاق 101–150)',
      team_id: 'abdo',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 101,
      range_end: 150,
      responder_form_url: `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=M.Ayman`,
    },
    {
      email: 'mohamed.m@topdeal.investments',
      display_name: 'محمد محمود',
      role: 'SALES',
      sales_alias: 'Mohamed M',
      title_ar: 'استشاري مبيعات — فريق عبده (نطاق 851–900)',
      team_id: 'abdo',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 851,
      range_end: 900,
    },
    {
      email: 'jana@topdeal.investments',
      display_name: 'جنى أحمد',
      role: 'SALES',
      sales_alias: 'Jana Ahmed',
      title_ar: 'استشاري مبيعات — فريق عبده (نطاق 701–750)',
      team_id: 'abdo',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 701,
      range_end: 750,
    },
    {
      email: 'desoky@topdeal.investments',
      display_name: 'أحمد دسوقي',
      role: 'SALES',
      sales_alias: 'Ahmed desoky',
      title_ar: 'استشاري مبيعات — فريق عبده (نطاق 601–650)',
      team_id: 'abdo',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 601,
      range_end: 650,
    },
    {
      email: 'maher@topdeal.investments',
      display_name: 'محمود ماهر',
      role: 'SALES',
      sales_alias: 'Mahmoud Maher',
      title_ar: 'استشاري مبيعات — بدون فريق (نطاق 551–600)',
      team_id: 'independent',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 551,
      range_end: 600,
    },
    {
      email: 'ismail@topdeal.investments',
      display_name: 'محمد إسماعيل',
      role: 'SALES',
      sales_alias: 'M.Ismail',
      title_ar: 'استشاري مبيعات — بدون فريق (نطاق 1151–1200)',
      team_id: 'independent',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 1151,
      range_end: 1200,
    },
    {
      email: 'kamel@topdeal.investments',
      display_name: 'كامل علاء',
      role: 'SALES',
      sales_alias: 'Kamel Alaa',
      title_ar: 'استشاري مبيعات — بدون فريق (نطاق 451–500)',
      team_id: 'independent',
      org_role: 'SALES_REP',
      allowed_pages: ['sales_reports', 'leads', 'ai_matcher', 'presentation_booking', 'featured', 'finished', 'phone_requests', 'master_db'],
      can_add_sales_leads: false,
      is_active: true,
      range_start: 451,
      range_end: 500,
    },
    {
      email: 'client.viewer@topdeal.investments',
      display_name: 'ضيف — عرض الوحدات',
      role: 'VIEWER',
      sales_alias: 'Viewer',
      title_ar: 'مشاهد وحدات (عميل / ضيف)',
      team_id: 'independent',
      allowed_pages: ['featured', 'finished', 'half_finished'],
      is_active: true,
    },
  ];
}

export function createSeedSalesAllocations(): Array<SalesRangeAllocation & { assigned_email?: string }> {
  const rows: Array<[string, string, number, number, 'Connected' | 'Not Connected', number, string?]> = [
    ['shimaa taha', 'shimaa taha', 1, 50, 'Connected', 24],
    ['Abdo Taha', 'Abdo Taha', 51, 100, 'Connected', 19],
    ['M.Ayman', 'M.Ayman', 101, 150, 'Connected', 31, 'ayman@topdeal.investments'],
    ['Badawy', 'Badawy', 151, 200, 'Connected', 22],
    ['saif', 'saif', 201, 250, 'Connected', 38, 'seif.ahmed@topdeal.investments'],
    ['CO.', 'CO.', 251, 300, 'Connected', 14],
    ['Farah Hammam', 'Farah Hammam', 301, 350, 'Connected', 27],
    ['Hossam', 'Hossam', 351, 400, 'Connected', 18],
    ['Nour', 'Nour', 401, 450, 'Not Connected', 4],
    ['Kamel Alaa', 'Kamel Alaa', 451, 500, 'Connected', 21],
    ['Shimaa', 'Shimaa', 501, 550, 'Connected', 16],
    ['Mahmoud Maher', 'Mahmoud Maher', 551, 600, 'Connected', 25],
    ['Ahmed desoky', 'Ahmed desoky', 601, 650, 'Connected', 20],
    ['Muhra', 'Muhra', 651, 700, 'Not Connected', 0],
    ['Jana Ahmed', 'Jana Ahmed', 701, 750, 'Not Connected', 6],
    ['Spare 3', 'available', 751, 800, 'Not Connected', 0],
    ['Mahmoud Tawfik', 'Mahmoud Tawfik', 801, 850, 'Connected', 29, 'mahmoud@topdeal.investments'],
    ['Mohamed M', 'Mohamed M', 851, 900, 'Connected', 15],
    ['Administration', 'Administration', 901, 950, 'Not Connected', 12, 'admin@topdeal.investments'],
    ['spare', 'available', 951, 1000, 'Not Connected', 0],
    ['Spare 4', 'Spare4', 1001, 1050, 'Not Connected', 0],
    ['Adam', 'Adam', 1051, 1100, 'Connected', 17],
    ['YOUSEF', 'YOUSEF', 1101, 1150, 'Connected', 23],
    ['M.Ismail', 'M.Ismail', 1151, 1200, 'Connected', 19],
    ['spare 5', 'available', 1201, 1250, 'Connected', 5],
    ['spare (ola report)', 'ola report', 1251, 1300, 'Not Connected', 8],
    ['spare 9', 'available', 1301, 1350, 'Not Connected', 0],
    ['COLD DATA', 'available', 1351, 1400, 'Not Connected', 34],
  ];

  return rows.map(([name, report, start, end, status, used, assignedEmail]) => ({
    id: `range_${start}_${end}`,
    sales_name: name,
    report_label: report,
    range_start: start,
    range_end: end,
    used_slots: used,
    connection_status: status,
    responder_form_url:
      name === 'Mahmoud Tawfik'
        ? DEFAULT_RESPONDER_FORM_URL
        : `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=${encodeURIComponent(name)}`,
    assigned_email: assignedEmail,
  }));
}

export interface SeedUnitItem extends Omit<PropertyUnit, 'phone_unlocked' | 'phone_request_status'> {
  doc_id: string;
  assigned_sales_email: string;
  owner_name: string;
  owner_phone: string;
  private_admin_notes: string;
}

export function createSeedUnits(): SeedUnitItem[] {
  return [
    {
      doc_id: 'unit_kf300801',
      id: 1,
      code: 'KF300801',
      title: 'شقة ألترا سوبر لوكس بفيو لاندسكيب مفتوح',
      unit_type: 'شقة سكنية',
      location_category: 'كمبوند',
      orientation: 'أمامي',
      district: 'كمبوند البروج',
      finishing: 'متشطب',
      is_featured: true,
      status: 'متاح',
      price_rating: 'سعر مميز',
      area_sqm: 165,
      floor: 'الدور الثاني',
      rooms: 3,
      bathrooms: 2,
      price_egp: 6850000,
      down_payment_egp: 4200000,
      installment_years: 4,
      utilities: { water: true, water_meter_type: 'عداد خاص', electricity: true, gas: true, elevator: true, garage: true },
      public_notes: 'استلام فوري بالمرحلة الأولى فيو بحيرة صناعية وحدائق، تشطيب شركة إمكان مصر بالتكييفات والمطبخ.',
      private_admin_notes: 'المالك جاد جداً ومستعد للتفاوض حتى 6.65 مليون كاش — عمولة 1.5% مؤكدة.',
      owner_name: 'أ. طارق المنشاوي',
      owner_phone: '01004589211',
      assigned_sales_id: 'mahmoud_topdeal_investments',
      assigned_sales_email: 'mahmoud@topdeal.investments',
      assigned_sales_name: 'Mahmoud Tawfik',
      cover_image_url: IMG_LIVING,
      gallery_urls: [IMG_LIVING, IMG_KITCHEN, IMG_MASTER, IMG_FACADE],
      created_at: '2026-11-28T10:15:00Z',
    },
    {
      doc_id: 'unit_kf300201',
      id: 2,
      code: 'KF300201',
      title: 'شقة كورنر بحري تطل على البوليفارد والحديقة المركزية',
      unit_type: 'شقة سكنية',
      location_category: 'كمبوند',
      orientation: 'أمامي',
      district: 'سوديك إيست',
      finishing: 'متشطب',
      is_featured: true,
      status: 'متاح',
      price_rating: 'سعر مميز',
      area_sqm: 185,
      floor: 'الدور الثالث',
      rooms: 3,
      bathrooms: 3,
      price_egp: 8400000,
      down_payment_egp: 5100000,
      installment_years: 5,
      utilities: { water: true, water_meter_type: 'عداد خاص', electricity: true, gas: true, elevator: true, garage: true },
      public_notes: 'موقع مميز قريب من النادي الرياضي ومدخل طريق السويس، تشطيب حديث بأرضيات بورسلين إسباني.',
      private_admin_notes: 'المفتاح موجود بمكتب توب ديل الشروق للمعاينات اليومية.',
      owner_name: 'م. حازم الشربيني',
      owner_phone: '01018874320',
      assigned_sales_id: 'saif_topdeal_investments',
      assigned_sales_email: 'saif@topdeal.investments',
      assigned_sales_name: 'م. سيف الدين',
      cover_image_url: IMG_FACADE,
      gallery_urls: [IMG_FACADE, IMG_LIVING, IMG_MASTER, IMG_KITCHEN],
      created_at: '2026-11-29T09:00:00Z',
    },
    {
      doc_id: 'unit_vf100801',
      id: 3,
      code: 'VF100801',
      title: 'تاون هاوس كورنر بحديقة خاصة وحمام سباحة',
      unit_type: 'تاون هاوس',
      location_category: 'كمبوند',
      orientation: 'أمامي',
      district: 'كمبوند دفينا',
      finishing: 'متشطب',
      is_featured: true,
      status: 'متاح',
      price_rating: 'سعر عادي (في المتوسط)',
      area_sqm: 285,
      floor: 'أرضي + أول + روف',
      rooms: 4,
      bathrooms: 4,
      price_egp: 14900000,
      down_payment_egp: 14900000,
      installment_years: 0,
      utilities: { water: true, water_meter_type: 'عداد خاص', electricity: true, gas: true, elevator: false, garage: true },
      public_notes: 'مساحة أرض 340م وحديقة مزروعة بالكامل مع حمام سباحة خاص، مطبخ أمريكي مفتوح وتكييف مركزي.',
      private_admin_notes: 'المالك مسافر دبي الأسبوع القادم ويفضل إنهاء التعاقد بتوكيل رسمي.',
      owner_name: 'د. شريف عبدالمقصود',
      owner_phone: '01223490811',
      assigned_sales_id: 'mahmoud_topdeal_investments',
      assigned_sales_email: 'mahmoud@topdeal.investments',
      assigned_sales_name: 'Mahmoud Tawfik',
      cover_image_url: IMG_VILLA,
      gallery_urls: [IMG_VILLA, IMG_LIVING, IMG_KITCHEN, IMG_MASTER],
      created_at: '2026-11-30T14:20:00Z',
    },
    {
      doc_id: 'unit_kf300105',
      id: 4,
      code: 'KF300105',
      title: 'شقة أرضي بحديقة خاصة 70م بتشطيب فندقي',
      unit_type: 'شقة بحديقة',
      location_category: 'كمبوند',
      orientation: 'أمامي',
      district: 'المعادي فيو',
      finishing: 'متشطب',
      is_featured: true,
      status: 'متاح',
      price_rating: 'سعر مميز',
      area_sqm: 158,
      floor: 'أرضي بحديقة',
      rooms: 3,
      bathrooms: 2,
      price_egp: 5950000,
      down_payment_egp: 3800000,
      installment_years: 3,
      utilities: { water: true, water_meter_type: 'عداد عمومي', electricity: true, gas: true, elevator: true, garage: true },
      public_notes: 'مدخل خاص للحديقة، تطل على الممشى الرئيسي للمعادي فيو أمام مدينتي مباشرة.',
      private_admin_notes: 'يوجد قسط صيانة مدفوع بالكامل والوديعة خالصة.',
      owner_name: 'أ. نيفين الجندي',
      owner_phone: '01119044521',
      assigned_sales_id: 'ayman_topdeal_investments',
      assigned_sales_email: 'ayman@topdeal.investments',
      assigned_sales_name: 'M.Ayman (محمد أيمن)',
      cover_image_url: IMG_KITCHEN,
      gallery_urls: [IMG_KITCHEN, IMG_LIVING, IMG_FACADE, IMG_MASTER],
      created_at: '2026-12-01T11:30:00Z',
    },
    {
      doc_id: 'unit_fa100801',
      id: 5,
      code: 'FA100801',
      title: 'شقة فاخرة بالحي السابع فيلات بحري صريح',
      unit_type: 'شقة سكنية',
      location_category: 'أحياء',
      orientation: 'أمامي',
      district: 'الحي السابع',
      finishing: 'متشطب',
      is_featured: true,
      status: 'متاح',
      price_rating: 'سعر مميز',
      area_sqm: 210,
      floor: 'الدور الأول علوي',
      rooms: 3,
      bathrooms: 3,
      price_egp: 5400000,
      down_payment_egp: 5400000,
      installment_years: 0,
      utilities: { water: true, water_meter_type: 'عداد خاص', electricity: true, gas: true, elevator: true, garage: true },
      public_notes: 'عمارة كلاسيكية فخمة واجهة حجر هاشمي، خطوات من محور جمال عبدالناصر والجامعة البريطانية.',
      private_admin_notes: 'أوراق التخصيص والتوكيلات سليمة ومراجعة قانونياً.',
      owner_name: 'أ. خالد السعدني',
      owner_phone: '01092234150',
      assigned_sales_id: 'mahmoud_topdeal_investments',
      assigned_sales_email: 'mahmoud@topdeal.investments',
      assigned_sales_name: 'Mahmoud Tawfik',
      cover_image_url: IMG_MASTER,
      gallery_urls: [IMG_MASTER, IMG_LIVING, IMG_KITCHEN],
      created_at: '2026-12-01T16:10:00Z',
    },
    {
      doc_id: 'unit_k300802',
      id: 6,
      code: 'K300802',
      title: 'شقة نصف تشطيب بالمرحلة الثانية كمبوند البروج',
      unit_type: 'شقة سكنية',
      location_category: 'كمبوند',
      orientation: 'أمامي',
      district: 'كمبوند البروج',
      finishing: 'نصف تشطيب',
      is_featured: true,
      status: 'متاح',
      price_rating: 'سعر مميز',
      area_sqm: 170,
      floor: 'الدور الثاني',
      rooms: 3,
      bathrooms: 2,
      price_egp: 5600000,
      down_payment_egp: 3400000,
      installment_years: 5,
      utilities: { water: true, water_meter_type: 'عداد عمومي', electricity: true, gas: false, elevator: true, garage: true },
      public_notes: 'محارة وحلوق وأساسيات كهرباء وسباكة، فيو مباشر على الحديقة المركزية وبأقل من سعر الشركة الحالي.',
      private_admin_notes: 'متبقي 2.2 مليون أقساط ربع سنوية مع المطور حتى 2030.',
      owner_name: 'م. وليد الزيات',
      owner_phone: '01099887766',
      assigned_sales_id: 'mahmoud_topdeal_investments',
      assigned_sales_email: 'mahmoud@topdeal.investments',
      assigned_sales_name: 'Mahmoud Tawfik',
      cover_image_url: IMG_HALF,
      gallery_urls: [IMG_HALF, IMG_FACADE],
      created_at: '2026-12-04T09:00:00Z',
    },
    {
      doc_id: 'unit_dk400203',
      id: 7,
      code: 'DK400203',
      title: 'دوبلكس بروف خاص نصف تشطيب في سوديك إيست',
      unit_type: 'دوبلكس',
      location_category: 'كمبوند',
      orientation: 'أمامي',
      district: 'سوديك إيست',
      finishing: 'نصف تشطيب',
      is_featured: true,
      status: 'متاح',
      price_rating: 'سعر عادي (في المتوسط)',
      area_sqm: 225,
      floor: 'الرابع + روف',
      rooms: 3,
      bathrooms: 3,
      price_egp: 7850000,
      down_payment_egp: 4900000,
      installment_years: 4,
      utilities: { water: true, water_meter_type: 'عداد خاص', electricity: true, gas: false, elevator: true, garage: true },
      public_notes: 'استلام فوري نصف تشطيب مع روف خاص 65م ومظلة خشبية معتمدة، فيو بانورامي غير مجروح.',
      private_admin_notes: 'التنازل في مقر شركة سوديك التجمع الخامس.',
      owner_name: 'أ. رانيا المهدي',
      owner_phone: '01007654128',
      assigned_sales_id: 'saif_topdeal_investments',
      assigned_sales_email: 'saif@topdeal.investments',
      assigned_sales_name: 'م. سيف الدين',
      cover_image_url: IMG_HALF,
      gallery_urls: [IMG_HALF, IMG_FACADE, IMG_VILLA],
      created_at: '2026-12-04T11:20:00Z',
    },
    {
      doc_id: 'unit_a100801',
      id: 8,
      code: 'A100801',
      title: 'شقة نصف تشطيب مساحة عائلية بالحي السابع أمامي',
      unit_type: 'شقة سكنية',
      location_category: 'أحياء',
      orientation: 'أمامي',
      district: 'الحي السابع',
      finishing: 'نصف تشطيب',
      is_featured: false,
      status: 'متاح',
      price_rating: 'سعر مميز',
      area_sqm: 205,
      floor: 'الدور الأول علوي',
      rooms: 3,
      bathrooms: 3,
      price_egp: 4100000,
      down_payment_egp: 2800000,
      installment_years: 2,
      utilities: { water: true, water_meter_type: 'عداد عمومي', electricity: true, gas: true, elevator: true, garage: true },
      public_notes: 'عمارة حديثة واجهة مودرن ومدخل رخام مستورد، باب مصفح وألوميتال واجهات راكب بالفعل.',
      private_admin_notes: 'يوجد تسهيلات مباشرة مع المطور لمدة سنتين بدون فوائد.',
      owner_name: 'شركة النخيل للمقاولات (أ. سامح)',
      owner_phone: '01122334455',
      assigned_sales_id: 'mahmoud_topdeal_investments',
      assigned_sales_email: 'mahmoud@topdeal.investments',
      assigned_sales_name: 'Mahmoud Tawfik',
      cover_image_url: IMG_HALF,
      gallery_urls: [IMG_HALF, IMG_FACADE],
      created_at: '2026-12-04T13:45:00Z',
    },
  ];
}

export interface SeedLeadItem extends Omit<Lead, 'phone_unlocked' | 'phone_request_status'> {
  doc_id: string;
  assigned_sales_email: string;
  client_phone: string;
}

export function createSeedLeads(): SeedLeadItem[] {
  return [
    {
      doc_id: 'lead_td_2',
      id: 2,
      ref_code: '#2',
      client_name: 'شريف',
      client_phone: '01223242860',
      interest_district: 'كمبوند البروج',
      budget_egp: 7200000,
      status: 'تفاوض',
      assigned_sales_id: 'farah_topdeal_investments',
      assigned_sales_email: 'farah@topdeal.investments',
      assigned_sales_name: 'Farah Hammam',
      team_id: 'farah',
      assigned_by_name: 'م. سيف الدين',
      is_hot: true,
      is_near: true,
      next_followup_at: '2026-12-18T23:35',
      next_followup_type: 'متابعة',
      unit_summary: 'شقة • كمبوند البروج • متشطب • 7.2 مليون',
      lead_date: '2026-12-15',
      source_sheet: 'farah',
      notes: 'طلب معاينة وتم التفاوض على السعر النهائي مع المالك.',
      feedback_history: [
        {
          id: 'fb_2_3',
          text: 'طلب معاينة',
          status: 'تفاوض',
          author_name: 'Farah Hammam',
          created_at: '2026-12-15T10:36:00Z',
        },
        {
          id: 'fb_2_2',
          text: 'تم إرسال فيديوهات الشقة والعميل أبدى اهتماماً كبيراً.',
          status: 'متابعة',
          author_name: 'Farah Hammam',
          created_at: '2026-12-13T14:20:00Z',
        },
        {
          id: 'fb_2_1',
          text: 'مكالمة تأهيل أولى — يبحث عن استلام فوري.',
          status: 'جديد',
          author_name: 'Farah Hammam',
          created_at: '2026-12-10T11:00:00Z',
        },
      ],
      created_at: '2026-12-10T11:00:00Z',
    },
    {
      doc_id: 'lead_td_1',
      id: 1,
      ref_code: '#1',
      client_name: 'نورهان',
      client_phone: '01002136021',
      interest_district: 'الحي الثالث شرق',
      budget_egp: 4500000,
      status: 'متابعة',
      assigned_sales_id: 'farah_topdeal_investments',
      assigned_sales_email: 'farah@topdeal.investments',
      assigned_sales_name: 'Farah Hammam',
      team_id: 'farah',
      assigned_by_name: 'م. سيف الدين',
      is_hot: false,
      is_near: false,
      next_followup_at: null,
      next_followup_type: null,
      unit_summary: 'شقة • الحي الثالث شرق • متشطب • 4.5 مليون',
      lead_date: '2026-12-15',
      source_sheet: 'farah',
      notes: 'كنا وصلنا للأوراق بس الأونر مرضيتش تنزل فـ رجعنا نتابع تاني نحاول ننزلهم معاينة.',
      feedback_history: [
        {
          id: 'fb_1_1',
          text: 'كنا وصلنا للأوراق بس الأونر مرضيتش تنزل فـ رجعنا نتابع تاني نحاول ننزلهم معاينة',
          status: 'متابعة',
          author_name: 'Farah Hammam',
          created_at: '2026-12-05T15:02:00Z',
        },
      ],
      created_at: '2026-12-05T15:02:00Z',
    },
    {
      doc_id: 'lead_td_9041',
      id: 3,
      ref_code: '#9041',
      client_name: 'محمد أحمد عبدالرحمن',
      client_phone: '01003459821',
      interest_district: 'كمبوند البروج',
      budget_egp: 7500000,
      status: 'جديد',
      assigned_sales_id: 'mahmoud_topdeal_investments',
      assigned_sales_email: 'mahmoud@topdeal.investments',
      assigned_sales_name: 'Mahmoud Tawfik',
      team_id: 'farah',
      assigned_by_name: 'Farah Hammam',
      is_hot: true,
      is_near: true,
      next_followup_at: '2026-12-17T16:00',
      next_followup_type: 'مكالمة',
      unit_summary: 'شقة • كمبوند البروج • متشطب • 7.5 مليون',
      lead_date: '2026-12-16',
      source_sheet: 'farah',
      notes: 'يبحث عن شقة 3 غرف متشطبة استلام فوري قريبة من المدارس الدولية (مرشح لوحدة KF300801).',
      feedback_history: [
        {
          id: 'fb_3_1',
          text: 'كلمته ومهتم — طلب صور وفيديو للوحدة KF300801',
          status: 'جديد',
          author_name: 'Mahmoud Tawfik',
          created_at: '2026-12-16T09:30:00Z',
        },
      ],
      created_at: '2026-12-16T09:15:00Z',
    },
    {
      doc_id: 'lead_td_8820',
      id: 4,
      ref_code: '#8820',
      client_name: 'كريم طارق الجبالي',
      client_phone: '01009988776',
      interest_district: 'سوديك إيست',
      budget_egp: 12000000,
      status: 'معاينة',
      assigned_sales_id: 'adam_topdeal_investments',
      assigned_sales_email: 'adam@topdeal.investments',
      assigned_sales_name: 'أدم عصام',
      team_id: 'farah',
      assigned_by_name: 'Farah Hammam',
      is_hot: true,
      is_near: true,
      next_followup_at: '2026-12-17T15:00',
      next_followup_type: 'معاينة',
      unit_summary: 'دوبلكس • سوديك إيست • نصف تشطيب • 12 مليون',
      lead_date: '2026-12-16',
      source_sheet: 'farah',
      notes: 'معاينة مؤكدة الساعة 3 عصراً — مهتم بشقة KF300201 ودوبلكس DK400203.',
      feedback_history: [
        {
          id: 'fb_4_1',
          text: 'طلب معاينة مؤكدة لوحدات سوديك إيست',
          status: 'معاينة',
          author_name: 'أدم عصام',
          created_at: '2026-12-16T10:15:00Z',
        },
      ],
      created_at: '2026-12-16T10:15:00Z',
    },
    {
      doc_id: 'lead_td_9104',
      id: 5,
      ref_code: '#9104',
      client_name: 'د. حسام الدين الشناوي',
      client_phone: '01025678901',
      interest_district: 'كمبوند دفينا',
      budget_egp: 15500000,
      status: 'معاينة',
      assigned_sales_id: 'ayman_topdeal_investments',
      assigned_sales_email: 'ayman@topdeal.investments',
      assigned_sales_name: 'M.Ayman (محمد أيمن)',
      team_id: 'abdo',
      assigned_by_name: 'Abdo Taha',
      is_hot: true,
      is_near: true,
      next_followup_at: '2026-12-17T14:00',
      next_followup_type: 'معاينة',
      unit_summary: 'تاون هاوس • كمبوند دفينا • متشطب • 15.5 مليون',
      lead_date: '2026-12-16',
      source_sheet: 'abdo',
      notes: 'عميل كاش يبحث عن تاون هاوس بحمام سباحة خاص — مرشح قوي لوحدة VF100801.',
      feedback_history: [
        {
          id: 'fb_5_1',
          text: 'طلب معاينة مع المهندس المسؤول في الموقع',
          status: 'معاينة',
          author_name: 'M.Ayman (محمد أيمن)',
          created_at: '2026-12-16T11:45:00Z',
        },
      ],
      created_at: '2026-12-16T11:45:00Z',
    },
    {
      doc_id: 'lead_td_9112',
      id: 6,
      ref_code: '#9112',
      client_name: 'م. سارة العشري',
      client_phone: '01228765432',
      interest_district: 'المعادي فيو',
      budget_egp: 6100000,
      status: 'معاينة',
      assigned_sales_id: 'shimaa_topdeal_investments',
      assigned_sales_email: 'shimaa@topdeal.investments',
      assigned_sales_name: 'شيماء',
      team_id: 'abdo',
      assigned_by_name: 'Abdo Taha',
      is_hot: false,
      is_near: true,
      next_followup_at: '2026-12-18T13:00',
      next_followup_type: 'معاينة',
      unit_summary: 'شقة بحديقة • المعادي فيو • متشطب • 6.1 مليون',
      lead_date: '2026-12-15',
      source_sheet: 'abdo',
      notes: 'تفضل دور أرضي بحديقة، تم إرسال صور وحدة KF300105 على الواتساب.',
      feedback_history: [
        {
          id: 'fb_6_1',
          text: 'كلمته ومهتم — تأكيد ميعاد معاينة المعادي فيو',
          status: 'معاينة',
          author_name: 'شيماء',
          created_at: '2026-12-15T16:20:00Z',
        },
      ],
      created_at: '2026-12-15T16:20:00Z',
    },
    {
      doc_id: 'lead_td_8955',
      id: 7,
      ref_code: '#8955',
      client_name: 'أ. وائل عبدالحميد',
      client_phone: '01094561234',
      interest_district: 'حي النادي',
      budget_egp: 7400000,
      status: 'معاينة',
      assigned_sales_id: 'kamel_topdeal_investments',
      assigned_sales_email: 'kamel@topdeal.investments',
      assigned_sales_name: 'كامل علاء',
      team_id: 'independent',
      assigned_by_name: 'م. سيف الدين',
      is_hot: false,
      is_near: false,
      next_followup_at: '2026-12-19T17:00',
      next_followup_type: 'معاينة',
      unit_summary: 'دوبلكس • حي النادي • متشطب • 7.4 مليون',
      lead_date: '2026-12-16',
      source_sheet: 'crm',
      notes: 'عضو بنادي هليوبوليس الشروق ويرغب في دوبلكس قريب من البوابة الرئيسية.',
      feedback_history: [
        {
          id: 'fb_7_1',
          text: 'تم تنسيق معاينة حي النادي غداً',
          status: 'معاينة',
          author_name: 'كامل علاء',
          created_at: '2026-12-16T10:10:00Z',
        },
      ],
      created_at: '2026-12-16T10:10:00Z',
    },
    {
      doc_id: 'lead_td_8991',
      id: 8,
      ref_code: '#8991',
      client_name: 'أ. رامي السعيد',
      client_phone: '01114567890',
      interest_district: 'الحي السابع',
      budget_egp: 4900000,
      status: 'متابعة',
      assigned_sales_id: 'maher_topdeal_investments',
      assigned_sales_email: 'maher@topdeal.investments',
      assigned_sales_name: 'محمود ماهر',
      team_id: 'independent',
      assigned_by_name: 'م. سيف الدين',
      is_hot: false,
      is_near: true,
      next_followup_at: '2026-12-17T18:30',
      next_followup_type: 'متابعة',
      unit_summary: 'شقة • الحي السابع • نصف تشطيب • 4.9 مليون',
      lead_date: '2026-12-16',
      source_sheet: 'crm',
      notes: 'هيفكر في عرض الحي السابع ويؤكد يوم الخميس.',
      feedback_history: [
        {
          id: 'fb_8_1',
          text: 'هيفكر في السعر وطلب مقارنة بشقة 205م',
          status: 'متابعة',
          author_name: 'محمود ماهر',
          created_at: '2026-12-16T12:15:00Z',
        },
      ],
      created_at: '2026-12-16T12:15:00Z',
    },
    {
      doc_id: 'lead_td_8740',
      id: 9,
      ref_code: '#8740',
      client_name: 'م. عمر الشاذلي',
      client_phone: '01006543218',
      interest_district: 'الحي الرابع',
      budget_egp: 20000000,
      status: 'تم البيع',
      assigned_sales_id: 'ismail_topdeal_investments',
      assigned_sales_email: 'ismail@topdeal.investments',
      assigned_sales_name: 'محمد إسماعيل',
      team_id: 'independent',
      assigned_by_name: 'م. سيف الدين',
      is_hot: false,
      is_near: false,
      next_followup_at: null,
      next_followup_type: null,
      unit_summary: 'فيلا • الحي الرابع • متشطب • 20 مليون',
      lead_date: '2026-12-12',
      source_sheet: 'crm',
      notes: 'تم إغلاق التعاقد على وحدة الحي التاسع ويبحث حالياً عن فيلا استثمارية لعائلته.',
      feedback_history: [
        {
          id: 'fb_9_1',
          text: 'تم البيع وتوقيع العقد الابتدائي',
          status: 'تم البيع',
          author_name: 'محمد إسماعيل',
          created_at: '2026-12-12T13:00:00Z',
        },
      ],
      created_at: '2026-12-12T13:00:00Z',
    },
  ];
}

export function createSeedSalesTasks(): SalesTaskItem[] {
  return [
    {
      id: 'task_1',
      title: 'متابعة عملاء البروج Hot قبل نهاية الأسبوع',
      description: 'الاتصال بالعميل #2 شريف والعميل #9041 لتأكيد مواعيد المعاينات وتجهيز العروض البديلة.',
      assigned_to_email: 'mahmoud@topdeal.investments',
      assigned_to_name: 'Mahmoud Tawfik',
      team_id: 'farah',
      assigned_by_email: 'farah@topdeal.investments',
      assigned_by_name: 'Farah Hammam',
      due_date: '2026-12-17',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      lead_ref: '#9041',
      created_at: '2026-12-16T09:00:00Z',
      updated_at: '2026-12-16T09:30:00Z',
    },
    {
      id: 'task_2',
      title: 'تأكيد معاينات سوديك إيست والحي السابع',
      description: 'مراجعة مفاتيح الوحدات مع الإدارة وتأكيد حضور العميل #8820 الساعة 3 عصراً.',
      assigned_to_email: 'adam@topdeal.investments',
      assigned_to_name: 'أدم عصام',
      team_id: 'farah',
      assigned_by_email: 'farah@topdeal.investments',
      assigned_by_name: 'Farah Hammam',
      due_date: '2026-12-16',
      priority: 'HIGH',
      status: 'PENDING',
      lead_ref: '#8820',
      created_at: '2026-12-16T08:30:00Z',
      updated_at: '2026-12-16T08:30:00Z',
    },
    {
      id: 'task_3',
      title: 'رفع فيدباك الـ 10 معاينات الخاصة بفريق عبده',
      description: 'تحديث نتائج المعاينات على السيستم وشيت abdo-lead-report قبل اجتماع الساعة 6 مساءً.',
      assigned_to_email: 'ayman@topdeal.investments',
      assigned_to_name: 'M.Ayman (محمد أيمن)',
      team_id: 'abdo',
      assigned_by_email: 'abdo@topdeal.investments',
      assigned_by_name: 'Abdo Taha',
      due_date: '2026-12-16',
      priority: 'HIGH',
      status: 'DONE',
      lead_ref: '#9104',
      created_at: '2026-12-15T14:00:00Z',
      updated_at: '2026-12-16T11:00:00Z',
    },
    {
      id: 'task_4',
      title: 'مراجعة عملاء محمود ماهر ومحمد إسماعيل (بدون فريق)',
      description: 'جرد العملاء المفتوحين لـ محمود ماهر ومحمد إسماعيل وكامل علاء وتحديد أولويات المعاينات.',
      assigned_to_email: 'maher@topdeal.investments',
      assigned_to_name: 'محمود ماهر',
      team_id: 'independent',
      assigned_by_email: 'saif@topdeal.investments',
      assigned_by_name: 'م. سيف الدين',
      due_date: '2026-12-17',
      priority: 'MEDIUM',
      status: 'PENDING',
      lead_ref: '#8991',
      created_at: '2026-12-16T10:00:00Z',
      updated_at: '2026-12-16T10:00:00Z',
    },
  ];
}

export function createSeedSalesEvaluations(): SalesEvaluationItem[] {
  return [
    {
      id: 'eval_l2l_abdo',
      target_email: 'abdo@topdeal.investments',
      target_name: 'Abdo Taha',
      team_id: 'abdo',
      evaluator_email: 'saif@topdeal.investments',
      evaluator_name: 'م. سيف الدين',
      evaluator_role_label: 'مدير المبيعات',
      rating: 5,
      note: 'أداء ممتاز من فريق عبده في تحويل العملاء إلى معاينات (18 معاينة حتى الآن، خاصة محمد أيمن 10 معاينات). مطلوب التركيز مع أحمد دسوقي لرفع المعاينات.',
      eval_type: 'LEADER_TO_LEADER',
      date_key: '2026-12-16',
      created_at: '2026-12-16T11:30:00Z',
    },
    {
      id: 'eval_l2l_farah',
      target_email: 'farah@topdeal.investments',
      target_name: 'Farah Hammam',
      team_id: 'farah',
      evaluator_email: 'saif@topdeal.investments',
      evaluator_name: 'م. سيف الدين',
      evaluator_role_label: 'مدير المبيعات',
      rating: 4,
      note: 'متابعة قوية من فرح لشيت Farah_lead_report وتغطية إعلانات عالية (175 إعلان). التركيز هذا الأسبوع على تحويل عملاء محمود توفيق (46 عميل) إلى معاينات فعلية.',
      eval_type: 'LEADER_TO_LEADER',
      date_key: '2026-12-16',
      created_at: '2026-12-16T11:45:00Z',
    },
    {
      id: 'eval_sales_ayman',
      target_email: 'ayman@topdeal.investments',
      target_name: 'M.Ayman (محمد أيمن)',
      team_id: 'abdo',
      evaluator_email: 'abdo@topdeal.investments',
      evaluator_name: 'Abdo Taha',
      evaluator_role_label: 'تيم ليدر فريق عبده',
      rating: 5,
      note: 'أعلى نسبة تحويل معاينات في الفريق (40% — 10 معاينات من 25 عميل) وسرعة التزام بتسجيل الفيدباك.',
      eval_type: 'SALES_REVIEW',
      date_key: '2026-12-16',
      created_at: '2026-12-16T10:20:00Z',
    },
    {
      id: 'eval_sales_adam',
      target_email: 'adam@topdeal.investments',
      target_name: 'أدم عصام',
      team_id: 'farah',
      evaluator_email: 'farah@topdeal.investments',
      evaluator_name: 'Farah Hammam',
      evaluator_role_label: 'تيم ليدر فريق فرح',
      rating: 4,
      note: 'التزام ممتاز بمتابعة عملاء سوديك إيست والروف وتنفيذ 3 معاينات بنسبة 10%.',
      eval_type: 'SALES_REVIEW',
      date_key: '2026-12-16',
      created_at: '2026-12-16T10:40:00Z',
    },
  ];
}

export function createSeedTeamRepPerformance(): TeamPerformanceRepRow[] {
  return [
    { id: 'rep_shimaa', sales_name: 'شيماء', email: 'shimaa@topdeal.investments', team_id: 'abdo', leader_name: 'Abdo Taha', ads: 84, data: 7, clients: 51, visits: 5, hot_count: 2, open_leads_count: 12 },
    { id: 'rep_ayman', sales_name: 'محمد أيمن', email: 'ayman@topdeal.investments', team_id: 'abdo', leader_name: 'Abdo Taha', ads: 40, data: 14, clients: 25, visits: 10, hot_count: 3, open_leads_count: 9 },
    { id: 'rep_mohamed_m', sales_name: 'محمد محمود', email: 'mohamed.m@topdeal.investments', team_id: 'abdo', leader_name: 'Abdo Taha', ads: 17, data: 1, clients: 7, visits: 1, hot_count: 1, open_leads_count: 5 },
    { id: 'rep_jana', sales_name: 'جنى أحمد', email: 'jana@topdeal.investments', team_id: 'abdo', leader_name: 'Abdo Taha', ads: 20, data: 9, clients: 46, visits: 2, hot_count: 2, open_leads_count: 11 },
    { id: 'rep_desoky', sales_name: 'أحمد دسوقي', email: 'desoky@topdeal.investments', team_id: 'abdo', leader_name: 'Abdo Taha', ads: 0, data: 6, clients: 0, visits: 0, hot_count: 0, open_leads_count: 3 },
    { id: 'rep_mahmoud_tawfik', sales_name: 'محمود توفيق', email: 'mahmoud@topdeal.investments', team_id: 'farah', leader_name: 'Farah Hammam', ads: 123, data: 3, clients: 46, visits: 1, hot_count: 2, open_leads_count: 14 },
    { id: 'rep_adam', sales_name: 'أدم عصام', email: 'adam@topdeal.investments', team_id: 'farah', leader_name: 'Farah Hammam', ads: 52, data: 1, clients: 31, visits: 3, hot_count: 2, open_leads_count: 10 },
    { id: 'rep_muhra', sales_name: 'مهره', email: 'muhra@topdeal.investments', team_id: 'farah', leader_name: 'Farah Hammam', ads: 0, data: 0, clients: 0, visits: 0, hot_count: 0, open_leads_count: 2 },
    { id: 'rep_maher', sales_name: 'محمود ماهر', email: 'maher@topdeal.investments', team_id: 'independent', leader_name: 'م. سيف الدين (مباشر)', ads: 0, data: 4, clients: 32, visits: 0, hot_count: 1, open_leads_count: 8 },
    { id: 'rep_ismail', sales_name: 'محمد إسماعيل', email: 'ismail@topdeal.investments', team_id: 'independent', leader_name: 'م. سيف الدين (مباشر)', ads: 0, data: 0, clients: 0, visits: 0, hot_count: 0, open_leads_count: 4 },
    { id: 'rep_kamel', sales_name: 'كامل علاء', email: 'kamel@topdeal.investments', team_id: 'independent', leader_name: 'م. سيف الدين (مباشر)', ads: 12, data: 0, clients: 0, visits: 1, hot_count: 0, open_leads_count: 3 },
  ];
}

export function createSeedInspections(): TeamInspectionRecord[] {
  return [
    { id: 'insp_1', date_key: '2026-12-16', sales_name: 'محمد أيمن', team_id: 'abdo', client_name: 'د. حسام الدين الشناوي', client_phone: '01025678901', district: 'كمبوند دفينا', unit_code: 'VF100801', notes: 'معاينة تاون هاوس بحمام سباحة خاص — عميل كاش', status: 'مؤكدة اليوم', source: 'abdo_sheet' },
    { id: 'insp_2', date_key: '2026-12-16', sales_name: 'أدم عصام', team_id: 'farah', client_name: 'كريم طارق الجبالي', client_phone: '01009988776', district: 'سوديك إيست', unit_code: 'DK400203', notes: 'معاينة دوبلكس + شقة 185م في سوديك إيست', status: 'مؤكدة اليوم', source: 'farah_sheet' },
    { id: 'insp_3', date_key: '2026-12-15', sales_name: 'شيماء', team_id: 'abdo', client_name: 'م. سارة العشري', client_phone: '01228765432', district: 'المعادي فيو', unit_code: 'KF300105', notes: 'معاينة شقة أرضي بحديقة 70م', status: 'تمت بنجاح', source: 'abdo_sheet' },
    { id: 'insp_4', date_key: '2026-12-16', sales_name: 'كامل علاء', team_id: 'independent', client_name: 'أ. وائل عبدالحميد', client_phone: '01094561234', district: 'حي النادي', notes: 'معاينة دوبلكس قريب من نادي هليوبوليس الشروق', status: 'قيد المتابعة', source: 'crm' },
    { id: 'insp_5', date_key: '2026-12-15', sales_name: 'محمود توفيق', team_id: 'farah', client_name: 'م. شريف', client_phone: '01223242860', district: 'كمبوند البروج', unit_code: 'KF300801', notes: 'معاينة فيو البحيرة والمرحلة الأولى', status: 'في مرحلة التفاوض', source: 'farah_sheet' },
    { id: 'insp_6', date_key: '2026-12-14', sales_name: 'محمد محمود', team_id: 'abdo', client_name: 'أ. طارق سمير', district: 'الحي السابع', unit_code: 'FA100801', notes: 'معاينة شقة 210م بحري صريح', status: 'تمت بنجاح', source: 'abdo_sheet' },
    { id: 'insp_7', date_key: '2026-12-13', sales_name: 'جنى أحمد', team_id: 'abdo', client_name: 'أ. ندى حسن', district: 'كمبوند البروج', notes: 'معاينة شقة 160م المرحلة الثانية', status: 'تمت بنجاح', source: 'abdo_sheet' },
  ];
}

export interface MonthlyDashboardSeed {
  month: number;
  year: number;
  leads_per_sales: LeadsPerSalesRow[];
  sqc_report: SqcReportRow[];
}

export function createSeedMonthlyDashboards(): Record<string, MonthlyDashboardSeed> {
  const dec2026Leads: LeadsPerSalesRow[] = [
    { id: 'lps_adam', sales_name: 'ادم عصام', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 2 },
    { id: 'lps_shimaa', sales_name: 'شيماء', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 1, mother_base_interested: 0, previews_visits: 2 },
    { id: 'lps_farah', sales_name: 'فرح', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 2, mother_base_interested: 2, previews_visits: 0 },
    { id: 'lps_kamel', sales_name: 'كامل علاء', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 1 },
    { id: 'lps_maher', sales_name: 'ماهر', distributor_first_transfer: 1, distributor_transferred_to: 0, distributor_holding_now: 1, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 0 },
    { id: 'lps_ayman', sales_name: 'محمد ايمن', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 6, mother_base_interested: 0, previews_visits: 6 },
    { id: 'lps_mohamed_m', sales_name: 'محمد محمود', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 1 },
    { id: 'lps_mahmoud_tawfik', sales_name: 'محمود توفيق', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 8, mother_base_interested: 8, previews_visits: 0 },
    { id: 'lps_blank', sales_name: 'Blank / unknown name', distributor_first_transfer: 1, distributor_transferred_to: null, distributor_holding_now: 1, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 0 },
  ];

  const dec2026Sqc: SqcReportRow[] = [
    { id: 'sqc_shimaa_taha', sales_r: 'shimaa taha', sales_d: 'shimaa taha', ads: 0, data: null, clients: null, visits: null },
    { id: 'sqc_abdo_taha', sales_r: 'Abdo Taha', sales_d: 'Abdo Taha', ads: 0, data: 2, clients: 16, visits: null },
    { id: 'sqc_saif', sales_r: 'saif', sales_d: 'saif', ads: 115, data: 3, clients: 53, visits: 5 },
    { id: 'sqc_youssef', sales_r: 'YOUSSEF', sales_d: 'YOUSSEF', ads: 0, data: 0, clients: 0, visits: 0 },
    { id: 'sqc_farah', sales_r: 'Farah Hammam', sales_d: 'Farah Hammam', ads: 12, data: 9, clients: 24, visits: 8 },
    { id: 'sqc_hossam', sales_r: 'Hossam', sales_d: 'Hossam', ads: 0, data: 2, clients: null, visits: null },
    { id: 'sqc_kamel', sales_r: 'Kamel Alaa', sales_d: 'Kamel Alaa', ads: 116, data: 9, clients: null, visits: 8 },
    { id: 'sqc_mohamed_m', sales_r: 'Mohamed M', sales_d: 'Mohamed M', ads: 17, data: 1, clients: 27, visits: 5 },
    { id: 'sqc_mahmoud_maher', sales_r: 'Mahmoud Maher', sales_d: 'Mahmoud Maher', ads: 0, data: 5, clients: null, visits: null },
    { id: 'sqc_ahmed_desoky', sales_r: 'Ahmed desoky', sales_d: 'Ahmed desoky', ads: 147, data: 17, clients: 12, visits: 2 },
    { id: 'sqc_jana', sales_r: 'Jana Ahmed', sales_d: 'Jana Ahmed', ads: 9, data: 11, clients: 17, visits: null },
    { id: 'sqc_mahmoud', sales_r: 'Mahmoud', sales_d: 'Mahmoud', ads: 216, data: 6, clients: 162, visits: 14 },
    { id: 'sqc_spare_1', sales_r: 'Spare', sales_d: 'Spare', ads: 0, data: null, clients: null, visits: null },
    { id: 'sqc_adam', sales_r: 'Adam', sales_d: 'Adam', ads: 130, data: 4, clients: 107, visits: 15 },
    { id: 'sqc_muhra', sales_r: 'Muhra', sales_d: 'Muhra', ads: 0, data: 2, clients: 19, visits: null },
    { id: 'sqc_shimaa', sales_r: 'Shimaa', sales_d: 'Shimaa', ads: 85, data: 12, clients: 33, visits: 5 },
    { id: 'sqc_nour', sales_r: 'Nour', sales_d: 'Nour', ads: 0, data: 1, clients: null, visits: null },
    { id: 'sqc_m_ahmed', sales_r: 'M.Ahmed', sales_d: 'M.Ahmed', ads: 0, data: null, clients: null, visits: null },
    { id: 'sqc_m_ayman', sales_r: 'M.Ayman', sales_d: 'M.Ayman', ads: 88, data: 14, clients: 74, visits: 8 },
    { id: 'sqc_spare_2', sales_r: 'spare', sales_d: 'spare', ads: 0, data: null, clients: null, visits: null, empty_label: 'فارغ' },
  ];

  const nov2026Leads: LeadsPerSalesRow[] = [
    { id: 'lps_adam', sales_name: 'ادم عصام', distributor_first_transfer: 2, distributor_transferred_to: 1, distributor_holding_now: 1, mother_base_clients: 4, mother_base_interested: 3, previews_visits: 3 },
    { id: 'lps_shimaa', sales_name: 'شيماء', distributor_first_transfer: 1, distributor_transferred_to: 0, distributor_holding_now: 1, mother_base_clients: 3, mother_base_interested: 2, previews_visits: 2 },
    { id: 'lps_farah', sales_name: 'فرح', distributor_first_transfer: 2, distributor_transferred_to: 0, distributor_holding_now: 2, mother_base_clients: 5, mother_base_interested: 4, previews_visits: 1 },
    { id: 'lps_kamel', sales_name: 'كامل علاء', distributor_first_transfer: 1, distributor_transferred_to: 0, distributor_holding_now: 1, mother_base_clients: 2, mother_base_interested: 1, previews_visits: 2 },
    { id: 'lps_maher', sales_name: 'ماهر', distributor_first_transfer: 3, distributor_transferred_to: 1, distributor_holding_now: 2, mother_base_clients: 1, mother_base_interested: 1, previews_visits: 1 },
    { id: 'lps_ayman', sales_name: 'محمد ايمن', distributor_first_transfer: 2, distributor_transferred_to: 0, distributor_holding_now: 2, mother_base_clients: 8, mother_base_interested: 5, previews_visits: 5 },
    { id: 'lps_mohamed_m', sales_name: 'محمد محمود', distributor_first_transfer: 1, distributor_transferred_to: 0, distributor_holding_now: 1, mother_base_clients: 2, mother_base_interested: 1, previews_visits: 1 },
    { id: 'lps_mahmoud_tawfik', sales_name: 'محمود توفيق', distributor_first_transfer: 3, distributor_transferred_to: 0, distributor_holding_now: 3, mother_base_clients: 11, mother_base_interested: 9, previews_visits: 4 },
    { id: 'lps_blank', sales_name: 'Blank / unknown name', distributor_first_transfer: 0, distributor_transferred_to: null, distributor_holding_now: 0, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 0 },
  ];

  const nov2026Sqc: SqcReportRow[] = [
    { id: 'sqc_shimaa_taha', sales_r: 'shimaa taha', sales_d: 'shimaa taha', ads: 0, data: null, clients: null, visits: null },
    { id: 'sqc_abdo_taha', sales_r: 'Abdo Taha', sales_d: 'Abdo Taha', ads: 0, data: null, clients: null, visits: null },
    { id: 'sqc_saif', sales_r: 'saif', sales_d: 'saif', ads: 14, data: 2, clients: 5, visits: 2 },
    { id: 'sqc_youssef', sales_r: 'YOUSSEF', sales_d: 'YOUSSEF', ads: 0, data: 0, clients: 0, visits: 0 },
    { id: 'sqc_farah', sales_r: 'Farah Hammam', sales_d: 'Farah Hammam', ads: 6, data: 1, clients: 2, visits: 1 },
    { id: 'sqc_hossam', sales_r: 'Hossam', sales_d: 'Hossam', ads: 0, data: 1, clients: null, visits: null },
    { id: 'sqc_kamel', sales_r: 'Kamel Alaa', sales_d: 'Kamel Alaa', ads: 11, data: 2, clients: 2, visits: 1 },
    { id: 'sqc_mohamed_m', sales_r: 'Mohamed M', sales_d: 'Mohamed M', ads: 4, data: 1, clients: 2, visits: 1 },
    { id: 'sqc_mahmoud_maher', sales_r: 'Mahmoud Maher', sales_d: 'Mahmoud Maher', ads: 0, data: 1, clients: null, visits: null },
    { id: 'sqc_ahmed_desoky', sales_r: 'Ahmed desoky', sales_d: 'Ahmed desoky', ads: 12, data: 3, clients: 2, visits: 1 },
    { id: 'sqc_jana', sales_r: 'Jana Ahmed', sales_d: 'Jana Ahmed', ads: 3, data: 1, clients: 1, visits: null },
    { id: 'sqc_mahmoud', sales_r: 'Mahmoud', sales_d: 'Mahmoud', ads: 18, data: 3, clients: 6, visits: 2 },
    { id: 'sqc_adam', sales_r: 'Adam', sales_d: 'Adam', ads: 9, data: 1, clients: 4, visits: 2 },
    { id: 'sqc_shimaa', sales_r: 'Shimaa', sales_d: 'Shimaa', ads: 7, data: 1, clients: 2, visits: 1 },
    { id: 'sqc_m_ayman', sales_r: 'M.Ayman', sales_d: 'M.Ayman', ads: 8, data: 2, clients: 3, visits: 1 },
  ];

  const sep2026Leads: LeadsPerSalesRow[] = [
    { id: 'lps_adam_1', sales_name: 'ادم', distributor_first_transfer: 10, distributor_transferred_to: 0, distributor_holding_now: 10, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 0 },
    { id: 'lps_adam', sales_name: 'ادم عصام', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 2, mother_base_interested: 1, previews_visits: 3 },
    { id: 'lps_saif', sales_name: 'سيف', distributor_first_transfer: 20, distributor_transferred_to: 0, distributor_holding_now: 20, mother_base_clients: 16, mother_base_interested: 16, previews_visits: 4 },
    { id: 'lps_shimaa', sales_name: 'شيماء', distributor_first_transfer: 10, distributor_transferred_to: 0, distributor_holding_now: 10, mother_base_clients: 4, mother_base_interested: 0, previews_visits: 6 },
    { id: 'lps_shimaa_taha', sales_name: 'شيماء طه', distributor_first_transfer: 10, distributor_transferred_to: 0, distributor_holding_now: 10, mother_base_clients: 20, mother_base_interested: 18, previews_visits: 4 },
    { id: 'lps_abdo_taha', sales_name: 'عبده طه', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 9 },
    { id: 'lps_farah', sales_name: 'فرح', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 6, mother_base_interested: 6, previews_visits: 1 },
    { id: 'lps_kamel', sales_name: 'كامل علاء', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 10 },
    { id: 'lps_mazen', sales_name: 'مازن', distributor_first_transfer: 20, distributor_transferred_to: 0, distributor_holding_now: 20, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 0 },
    { id: 'lps_mohamed', sales_name: 'محمد', distributor_first_transfer: 10, distributor_transferred_to: 0, distributor_holding_now: 10, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 0 },
    { id: 'lps_mohamed_ismail', sales_name: 'محمد اسماعيل', distributor_first_transfer: 10, distributor_transferred_to: 0, distributor_holding_now: 10, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 0 },
    { id: 'lps_ayman', sales_name: 'محمد أيمن', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 31, mother_base_interested: 29, previews_visits: 14 },
    { id: 'lps_mohamed_m', sales_name: 'محمد محمود', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 28, mother_base_interested: 11, previews_visits: 8 },
    { id: 'lps_mahmoud_1', sales_name: 'محمود', distributor_first_transfer: 21, distributor_transferred_to: 0, distributor_holding_now: 21, mother_base_clients: 0, mother_base_interested: 0, previews_visits: 0 },
    { id: 'lps_mahmoud_tawfik', sales_name: 'محمود توفيق', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 13, mother_base_interested: 8, previews_visits: 3 },
    { id: 'lps_maher', sales_name: 'محمود ماهر', distributor_first_transfer: 0, distributor_transferred_to: 0, distributor_holding_now: 0, mother_base_clients: 2, mother_base_interested: 2, previews_visits: 0 },
    { id: 'lps_nour', sales_name: 'نور', distributor_first_transfer: 10, distributor_transferred_to: 0, distributor_holding_now: 10, mother_base_clients: 12, mother_base_interested: 7, previews_visits: 10 },
    { id: 'lps_blank', sales_name: 'Blank / unknown name', distributor_first_transfer: 29, distributor_transferred_to: null, distributor_holding_now: 29, mother_base_clients: 3, mother_base_interested: 3, previews_visits: 0 },
  ];

  const sep2026Sqc: SqcReportRow[] = [
    { id: 'sqc_shimaa_taha', sales_r: 'shimaa taha', sales_d: 'shimaa taha', ads: 196, data: 4, clients: 20, visits: 4 },
    { id: 'sqc_abdo_taha', sales_r: 'Abdo Taha', sales_d: 'Abdo Taha', ads: 59, data: 35, clients: 3, visits: 9 },
    { id: 'sqc_saif', sales_r: 'saif', sales_d: 'saif', ads: 86, data: 4, clients: 16, visits: 4 },
    { id: 'sqc_youssef', sales_r: 'YOUSSEF', sales_d: 'YOUSSEF', ads: 0, data: 0, clients: 0, visits: 0 },
    { id: 'sqc_farah', sales_r: 'Farah Hammam', sales_d: 'Farah Hammam', ads: 23, data: null, clients: 6, visits: 1 },
    { id: 'sqc_sep_rest', sales_r: 'باقي الفريق (اضغط مزامنة الشيت)', sales_d: 'باقي الفريق', ads: 841, data: 36, clients: 96, visits: 55 },
  ];

  return {
    '2026_12': { month: 12, year: 2026, leads_per_sales: dec2026Leads, sqc_report: dec2026Sqc },
    '2026_11': { month: 11, year: 2026, leads_per_sales: nov2026Leads, sqc_report: nov2026Sqc },
    '2026_09': { month: 9, year: 2026, leads_per_sales: sep2026Leads, sqc_report: sep2026Sqc },
  };
}

export function buildLocalPreviewDashboard(
  month: number,
  year: number,
  counts: {
    pending_phone_requests: number;
    total_units: number;
    available_units: number;
    featured_units: number;
    total_leads: number;
  }
) {
  const all = createSeedMonthlyDashboards();
  const baseTemplate = all['2026_12'];

  let leads_per_sales: LeadsPerSalesRow[];
  let sqc_report: SqcReportRow[];

  if (month === 0) {
    // Aggregate all seeded months that belong to the selected year
    const yearSeeds = Object.values(all).filter((s) => s.year === year);
    if (yearSeeds.length === 0) {
      leads_per_sales = baseTemplate.leads_per_sales.map((r) => ({
        ...r,
        distributor_first_transfer: 0,
        distributor_transferred_to: r.distributor_transferred_to === null ? null : 0,
        distributor_holding_now: 0,
        mother_base_clients: 0,
        mother_base_interested: 0,
        previews_visits: 0,
      }));
      sqc_report = baseTemplate.sqc_report.map((r) => ({
        ...r,
        ads: 0,
        data: 0,
        clients: 0,
        visits: 0,
      }));
    } else {
      const leadsMap = new Map<string, LeadsPerSalesRow>();
      for (const seed of yearSeeds) {
        for (const r of seed.leads_per_sales) {
          const existing = leadsMap.get(r.id);
          if (!existing) {
            leadsMap.set(r.id, { ...r });
          } else {
            existing.distributor_first_transfer += r.distributor_first_transfer;
            existing.distributor_transferred_to =
              existing.distributor_transferred_to === null && r.distributor_transferred_to === null
                ? null
                : (existing.distributor_transferred_to ?? 0) + (r.distributor_transferred_to ?? 0);
            existing.distributor_holding_now += r.distributor_holding_now;
            existing.mother_base_clients += r.mother_base_clients;
            existing.mother_base_interested += r.mother_base_interested;
            existing.previews_visits += r.previews_visits;
          }
        }
      }

      const sqcMap = new Map<string, SqcReportRow>();
      for (const seed of yearSeeds) {
        for (const r of seed.sqc_report) {
          const existing = sqcMap.get(r.id);
          if (!existing) {
            sqcMap.set(r.id, { ...r });
          } else {
            existing.ads += r.ads;
            existing.data =
              existing.data === null && r.data === null
                ? null
                : (existing.data ?? 0) + (r.data ?? 0);
            existing.clients =
              existing.clients === null && r.clients === null
                ? null
                : (existing.clients ?? 0) + (r.clients ?? 0);
            existing.visits =
              existing.visits === null && r.visits === null
                ? null
                : (existing.visits ?? 0) + (r.visits ?? 0);
          }
        }
      }

      leads_per_sales = Array.from(leadsMap.values());
      sqc_report = Array.from(sqcMap.values());
    }
  } else {
    const key = `${year}_${String(month).padStart(2, '0')}`;
    const exactSeed = all[key];
    leads_per_sales = exactSeed
      ? exactSeed.leads_per_sales
      : baseTemplate.leads_per_sales.map((r) => ({
          ...r,
          distributor_first_transfer: 0,
          distributor_transferred_to: r.distributor_transferred_to === null ? null : 0,
          distributor_holding_now: 0,
          mother_base_clients: 0,
          mother_base_interested: 0,
          previews_visits: 0,
        }));
    sqc_report = exactSeed
      ? exactSeed.sqc_report
      : baseTemplate.sqc_report.map((r) => ({
          ...r,
          ads: 0,
          data: 0,
          clients: 0,
          visits: 0,
        }));
  }

  const leads_totals = {
    distributor_first_transfer: leads_per_sales.reduce((s, r) => s + r.distributor_first_transfer, 0),
    distributor_transferred_to: leads_per_sales.reduce(
      (s, r) => s + (r.distributor_transferred_to ?? 0),
      0
    ),
    distributor_holding_now: leads_per_sales.reduce((s, r) => s + r.distributor_holding_now, 0),
    mother_base_clients: leads_per_sales.reduce((s, r) => s + r.mother_base_clients, 0),
    mother_base_interested: leads_per_sales.reduce((s, r) => s + r.mother_base_interested, 0),
    previews_visits: leads_per_sales.reduce((s, r) => s + r.previews_visits, 0),
  };

  const sqc_totals = {
    ads: sqc_report.reduce((s, r) => s + r.ads, 0),
    data: sqc_report.reduce((s, r) => s + (r.data ?? 0), 0),
    clients: sqc_report.reduce((s, r) => s + (r.clients ?? 0), 0),
    visits: sqc_report.reduce((s, r) => s + (r.visits ?? 0), 0),
  };

  return {
    month,
    year,
    available_years: [2025, 2026, 2027],
    distributor_leads: leads_totals.distributor_first_transfer,
    mother_base_clients: leads_totals.mother_base_clients,
    previews: leads_totals.previews_visits,
    sqc_ads: sqc_totals.ads,
    sqc_data: sqc_totals.data,
    sqc_clients: sqc_totals.clients,
    sqc_visits: sqc_totals.visits,
    pending_phone_requests: counts.pending_phone_requests,
    total_units: counts.total_units,
    available_units: counts.available_units,
    featured_units: counts.featured_units,
    total_leads: counts.total_leads,
    leads_per_sales,
    leads_totals,
    sqc_report,
    sqc_totals,
  };
}

export function createLocalPreviewAuditExtras(): SeedUnitItem[] {
  return [];
}

export const PRESENTATION_EMPLOYEES_DIRECTORY: Record<
  string,
  { name: string; role: 'admin' | 'employee'; team_id: TeamId; org_role: 'SALES_MANAGER' | 'TEAM_LEADER' | 'SALES_REP' }
> = {
  'essamadam238@gmail.com': { name: 'Adam', role: 'employee', team_id: 'farah', org_role: 'SALES_REP' },
  'solumanmohamed672@gmail.com': { name: 'Mohamed Mahmoud', role: 'employee', team_id: 'abdo', org_role: 'SALES_REP' },
  'm.abdelgelilalitopdeal@gmail.com': { name: 'Mahmoud_Ali', role: 'admin', team_id: 'independent', org_role: 'SALES_MANAGER' },
  'seifbibo00@gmail.com': { name: 'Seif eldin', role: 'admin', team_id: 'independent', org_role: 'SALES_MANAGER' },
  'abdohasan002024@gmail.com': { name: 'Abdo Hasan', role: 'employee', team_id: 'abdo', org_role: 'TEAM_LEADER' },
  'janaahmedtopdeal@gmail.com': { name: 'Jana Ahmed', role: 'employee', team_id: 'abdo', org_role: 'SALES_REP' },
  'shimaamahmoudtopdeal@gmail.com': { name: 'Shimaa Mahmoud', role: 'employee', team_id: 'abdo', org_role: 'SALES_REP' },
  'mahmoudtawfi22@gmail.com': { name: 'Mahmoud Tawfi', role: 'employee', team_id: 'farah', org_role: 'SALES_REP' },
  'muhraehabtopdeal9078@gmail.com': { name: 'Muhra Ehab', role: 'employee', team_id: 'farah', org_role: 'SALES_REP' },
  'farahsayed801@gmail.com': { name: 'Farah Sayed', role: 'employee', team_id: 'farah', org_role: 'TEAM_LEADER' },
  'mohamedismailtopdeal@gmail.com': { name: 'M.Ismail', role: 'employee', team_id: 'independent', org_role: 'SALES_REP' },
  'mahmoudmaherfouad@gmail.com': { name: 'Mahmoud Maher', role: 'employee', team_id: 'independent', org_role: 'SALES_REP' },
  'mohamedaymantopdeal@gmail.com': { name: 'M.Ayman', role: 'employee', team_id: 'abdo', org_role: 'SALES_REP' },
  'a7med7azem30@gmail.com': { name: 'Ahmed desoky', role: 'employee', team_id: 'abdo', org_role: 'SALES_REP' },
};

export function createSeedPresentationBookings(): PresentationBooking[] {
  return [
    {
      id: 'pb_seed_1',
      booking_code: 'PB-1001',
      employee_email: 'mahmoudtawfi22@gmail.com',
      employee_name: 'Mahmoud Tawfi',
      team_id: 'farah',
      date_key: '2026-12-16',
      time_slot: '15:00',
      timezone: 'Africa/Cairo',
      unit_code: 'FDK400501',
      client_name: 'أ. محمد عبدالرحمن',
      notes: 'برزنتيشن + عرض تشطيب كمبوند البروج وسوديك إيست',
      status: 'CONFIRMED',
      created_at: '2026-12-16T09:15:00Z',
      updated_at: '2026-12-16T09:15:00Z',
    },
    {
      id: 'pb_seed_2',
      booking_code: 'PB-1002',
      employee_email: 'shimaamahmoudtopdeal@gmail.com',
      employee_name: 'Shimaa Mahmoud',
      team_id: 'abdo',
      date_key: '2026-12-17',
      time_slot: '13:30',
      timezone: 'Africa/Cairo',
      unit_code: 'KF300801',
      client_name: 'م. سارة العشري',
      notes: 'معاينة ومراجعة عرض السعر النهائي مع التيم ليدر',
      status: 'CONFIRMED',
      created_at: '2026-12-16T10:30:00Z',
      updated_at: '2026-12-16T10:30:00Z',
    },
    {
      id: 'pb_seed_3',
      booking_code: 'PB-1003',
      employee_email: 'essamadam238@gmail.com',
      employee_name: 'Adam',
      team_id: 'farah',
      date_key: '2026-12-18',
      time_slot: '17:00',
      timezone: 'Africa/Cairo',
      unit_code: 'DK400203',
      client_name: 'أ. كريم طارق',
      notes: 'برزنتيشن وحدات دوبلكس سوديك إيست بتوقيت القاهرة',
      status: 'CONFIRMED',
      created_at: '2026-12-16T11:00:00Z',
      updated_at: '2026-12-16T11:00:00Z',
    },
  ];
}

export function toGoogleFormViewUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  const idMatch = trimmed.match(/\/forms\/d\/([a-zA-Z0-9_-]+)/);
  if (idMatch?.[1]) {
    return `https://docs.google.com/forms/d/${idMatch[1]}/viewform`;
  }
  return trimmed;
}

export function toGoogleFormEditUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  const idMatch = trimmed.match(/\/forms\/d\/([a-zA-Z0-9_-]+)/);
  if (idMatch?.[1]) {
    return `https://docs.google.com/forms/d/${idMatch[1]}/edit?usp=drive_web&ouid=100707890957697454037`;
  }
  return trimmed;
}

const RAW_SALES_REPORT_CONFIGS: SalesReportFixedConfig[] = [
  {
    rep_key: 'abdo_taha',
    sales_email: 'abdo@topdeal.investments',
    sales_name: 'Abdo Taha',
    display_name_ar: 'Abdo Taha (تيم ليدر فريق عبده)',
    team_id: 'abdo',
    range_start: 51,
    range_end: 100,
    inspection_form_url: '',
    report_sheet_url: '',
    is_fixed: true,
  },
  {
    rep_key: 'adam',
    sales_email: 'adam@topdeal.investments',
    sales_name: 'Adam',
    display_name_ar: 'أدم عصام (Adam)',
    team_id: 'farah',
    range_start: 1051,
    range_end: 1100,
    inspection_form_url: 'https://docs.google.com/forms/d/1bcLQ9D5zBE5UPnRRT8ehHYUc5lgfunaI6Cr-b3LOPGk/edit',
    report_sheet_url: '',
    is_fixed: true,
  },
  {
    rep_key: 'ahmed_desouky',
    sales_email: 'desoky@topdeal.investments',
    sales_name: 'Ahmed desoky',
    display_name_ar: 'أحمد دسوقي (Ahmed Desouky)',
    team_id: 'abdo',
    range_start: 601,
    range_end: 650,
    inspection_form_url: 'https://docs.google.com/forms/d/1PmTwfIWWX0JZpfE_fApuirVdIQN60vsUi-9ZjncQj0k/edit',
    report_sheet_url: '',
    is_fixed: true,
  },
  {
    rep_key: 'farah_hammam',
    sales_email: 'farah@topdeal.investments',
    sales_name: 'Farah Hammam',
    display_name_ar: 'Farah Hammam (تيم ليدر فريق فرح)',
    team_id: 'farah',
    range_start: 301,
    range_end: 350,
    inspection_form_url: 'https://docs.google.com/forms/d/1tN73O7M1J-uRdlLPf-u6SIffXRuDnvo265f-kD56sgg/edit',
    report_sheet_url: DEFAULT_FARAH_SHEET_URL,
    is_fixed: true,
  },
  {
    rep_key: 'jana_ahmed',
    sales_email: 'jana@topdeal.investments',
    sales_name: 'Jana Ahmed',
    display_name_ar: 'جنى أحمد (Jana Ahmed)',
    team_id: 'abdo',
    range_start: 701,
    range_end: 750,
    inspection_form_url: 'https://docs.google.com/forms/d/1dNglzxuXcG3LEjpH50GXaPZDzEoQ5mLUDrpfc1YYulE/edit',
    report_sheet_url: '',
    is_fixed: true,
  },
  {
    rep_key: 'mohamed_ayman',
    sales_email: 'ayman@topdeal.investments',
    sales_name: 'M.Ayman',
    display_name_ar: 'محمد أيمن (M.Ayman)',
    team_id: 'abdo',
    range_start: 101,
    range_end: 150,
    inspection_form_url: 'https://docs.google.com/forms/d/1O7TsntdI3_wL43-85HUYenWCBbCgsRctl3uUsiG7YCo/edit?usp=drive_web&ouid=100707890957697454037',
    report_sheet_url: '',
    is_fixed: true,
  },
  {
    rep_key: 'm_ismail',
    sales_email: 'ismail@topdeal.investments',
    sales_name: 'M.Ismail',
    display_name_ar: 'محمد إسماعيل (M.Ismail)',
    team_id: 'independent',
    range_start: 1151,
    range_end: 1200,
    inspection_form_url: 'https://docs.google.com/forms/d/1VVSKN-wN2oMiSZhGiR0fHXu6BvAuOz5T_rbJ7kEkSCQ/edit?usp=drive_web&ouid=100707890957697454037',
    report_sheet_url: '',
    is_fixed: true,
  },
  {
    rep_key: 'mahmoud_tawfik',
    sales_email: 'mahmoud@topdeal.investments',
    sales_name: 'Mahmoud Tawfik',
    display_name_ar: 'محمود توفيق (Mahmoud Tawfik)',
    team_id: 'farah',
    range_start: 801,
    range_end: 850,
    inspection_form_url: 'https://docs.google.com/forms/d/1wXMzkSwo05RMGMeq3z75B1EMnLgRnBxUH3Sl12QI7kM/edit?usp=drive_web&ouid=100707890957697454037',
    report_sheet_url: '',
    is_fixed: true,
  },
  {
    rep_key: 'mahmoud_maher',
    sales_email: 'maher@topdeal.investments',
    sales_name: 'Mahmoud Maher',
    display_name_ar: 'محمود ماهر (Mahmoud Maher)',
    team_id: 'independent',
    range_start: 551,
    range_end: 600,
    inspection_form_url: 'https://docs.google.com/forms/d/1Ypl36gSE8bY39v1RbIwqJOXUIl9T_cqQFKtM7jFRdv4/edit?usp=drive_web&ouid=100707890957697454037',
    report_sheet_url: '',
    is_fixed: true,
  },
  {
    rep_key: 'mohamed_mahmoud',
    sales_email: 'mohamed.m@topdeal.investments',
    sales_name: 'Mohamed M',
    display_name_ar: 'محمد محمود (Mohamed Mahmoud)',
    team_id: 'abdo',
    range_start: 851,
    range_end: 900,
    inspection_form_url: 'https://docs.google.com/forms/d/1ywVDDtj6S4ZX5-xiHApk2ktDqgH3RBmG68puh3P1-Ow/edit?usp=drive_web&ouid=100707890957697454037',
    report_sheet_url: '',
    is_fixed: true,
  },
  {
    rep_key: 'muhra_ehab',
    sales_email: 'muhra@topdeal.investments',
    sales_name: 'Muhra',
    display_name_ar: 'مهره إيهاب (Muhra)',
    team_id: 'farah',
    range_start: 651,
    range_end: 700,
    inspection_form_url: 'https://docs.google.com/forms/d/17PCY8XyvXhKwo6VOU7LcD1CZXCC3po5ydzUvK4BlXj8/edit?usp=drive_web&ouid=100707890957697454037',
    report_sheet_url: '',
    is_fixed: true,
  },
  {
    rep_key: 'shaimaa',
    sales_email: 'shimaa@topdeal.investments',
    sales_name: 'Shimaa',
    display_name_ar: 'شيماء (Shaimaa)',
    team_id: 'abdo',
    range_start: 501,
    range_end: 550,
    inspection_form_url: 'https://docs.google.com/forms/d/1tkCVP3qUyEV4gY0nG_HuI2o-je0EL8HdpnSZOYR967c/edit?usp=drive_web&ouid=100707890957697454037',
    report_sheet_url: '',
    is_fixed: true,
  },
  {
    rep_key: 'seif_ahmed',
    sales_email: 'seif.ahmed@topdeal.investments',
    sales_name: 'saif',
    display_name_ar: 'سيف أحمد (Saif)',
    team_id: 'independent',
    range_start: 201,
    range_end: 250,
    inspection_form_url: 'https://docs.google.com/forms/d/1gjmIbXGDZq6Y1LIDjsgLxIMzPRBZf184gEgfK9qMjMI/edit?usp=drive_web&ouid=100707890957697454037',
    report_sheet_url: '',
    is_fixed: true,
  },
];

/** Fixed per-rep configs, with each rep's own report sheet + inspections form attached. */
export const SALES_REPORT_FIXED_CONFIGS: SalesReportFixedConfig[] = RAW_SALES_REPORT_CONFIGS.map((c) => {
  const rep = REP_REPORT_SHEETS.find((r) => r.rep_key === c.rep_key);
  if (!rep) return c;
  return {
    ...c,
    report_sheet_url: repReportSheetUrl(rep),
    inspection_form_url: rep.inspection_form_url || c.inspection_form_url,
  };
});

export function createSeedSalesInspections(): SalesInspectionEntry[] {
  return [
    {
      id: 'sinsp_1',
      sales_email: 'ayman@topdeal.investments',
      sales_name: 'M.Ayman (محمد أيمن)',
      team_id: 'abdo',
      client_phone: '01025678901',
      unit_code_or_details: 'VF100801 — تاون هاوس كمبوند دفينا',
      transport_mode: 'العميل',
      paid_amount_egp: 0,
      date_key: '2026-12-16',
      notes: 'دخول العميل الوحدة ومعاينة كاملة مع المالك',
      status: 'CONFIRMED',
      created_by_email: 'ayman@topdeal.investments',
      created_by_name: 'M.Ayman (محمد أيمن)',
      created_at: '2026-12-16T10:15:00Z',
      updated_at: '2026-12-16T10:15:00Z',
    },
    {
      id: 'sinsp_2',
      sales_email: 'adam@topdeal.investments',
      sales_name: 'أدم عصام',
      team_id: 'farah',
      client_phone: '01009988776',
      unit_code_or_details: 'DK400203 — دوبلكس سوديك إيست تبع محمود توفيق',
      transport_mode: 'اوبر',
      paid_amount_egp: 165,
      date_key: '2026-12-16',
      notes: 'أوبر رايح وجاي — المنطقة الثالثة وسوديك إيست',
      status: 'CONFIRMED',
      created_by_email: 'adam@topdeal.investments',
      created_by_name: 'أدم عصام',
      created_at: '2026-12-16T11:30:00Z',
      updated_at: '2026-12-16T11:30:00Z',
    },
    {
      id: 'sinsp_3',
      sales_email: 'mahmoud@topdeal.investments',
      sales_name: 'Mahmoud Tawfik',
      team_id: 'farah',
      client_phone: '01223242860',
      unit_code_or_details: 'KF300801 — شقة البروج بحري مفتوح',
      transport_mode: 'مره مع العميل ومره مع الاوبر',
      paid_amount_egp: 95,
      date_key: '2026-12-15',
      notes: 'معاينة م. شريف فيو البحيرة — مرحلة تفاوض',
      status: 'COMPLETED',
      created_by_email: 'mahmoud@topdeal.investments',
      created_by_name: 'Mahmoud Tawfik',
      created_at: '2026-12-15T14:20:00Z',
      updated_at: '2026-12-15T14:20:00Z',
    },
    {
      id: 'sinsp_4',
      sales_email: 'shimaa@topdeal.investments',
      sales_name: 'شيماء',
      team_id: 'abdo',
      client_phone: '01228765432',
      unit_code_or_details: 'KF300105 — شقة المعادي فيو أرضي بحديقة',
      transport_mode: 'العميل',
      paid_amount_egp: 0,
      date_key: '2026-12-15',
      notes: 'دخول العميلة الشقة وتصوير الملاحظات',
      status: 'COMPLETED',
      created_by_email: 'shimaa@topdeal.investments',
      created_by_name: 'شيماء',
      created_at: '2026-12-15T13:00:00Z',
      updated_at: '2026-12-15T13:00:00Z',
    },
    {
      id: 'sinsp_5',
      sales_email: 'jana@topdeal.investments',
      sales_name: 'جنى أحمد',
      team_id: 'abdo',
      client_phone: '01114567890',
      unit_code_or_details: 'K300701 — شقة البروج 160م نصف تشطيب',
      transport_mode: 'اوبر',
      paid_amount_egp: 120,
      date_key: '2026-12-14',
      notes: 'عميل جاي من مدينة نصر لمعاينة البروج',
      status: 'COMPLETED',
      created_by_email: 'jana@topdeal.investments',
      created_by_name: 'جنى أحمد',
      created_at: '2026-12-14T16:10:00Z',
      updated_at: '2026-12-14T16:10:00Z',
    },
  ];
}




