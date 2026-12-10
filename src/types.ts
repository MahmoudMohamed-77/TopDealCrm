export type UserRole = 'CEO' | 'ADMIN' | 'SALES' | 'VIEWER';

export const VIEWER_ALLOWED_PAGES: PageKey[] = ['featured', 'finished', 'half_finished'];

export const ROLE_LABELS_AR: Record<UserRole, string> = {
  CEO: 'مدير تنفيذي',
  ADMIN: 'أدمن',
  SALES: 'مبيعات',
  VIEWER: 'مشاهد وحدات',
};

export type PageKey =
  | 'dashboard'
  | 'admin_sheet'
  | 'admin_audit'
  | 'admin_analysis'
  | 'featured'
  | 'finished'
  | 'half_finished'
  | 'leads'
  | 'phone_requests'
  | 'master_db'
  | 'permissions';

export interface PageDefinition {
  key: PageKey;
  label_ar: string;
  description_ar: string;
}

export const ALL_PAGE_DEFINITIONS: PageDefinition[] = [
  {
    key: 'dashboard',
    label_ar: 'لوحة المتابعة التنفيذية',
    description_ar: 'مؤشرات الأداء وقيمة المحفظة وتقرير كفاءة المبيعات SQC',
  },
  {
    key: 'admin_sheet',
    label_ar: 'شيت الداتا الأم (أدمن فقط)',
    description_ar: 'عرض بستايل Google Sheets لتبويبات الداتا الأم ومقارنة صفوف الدوبلكيت',
  },
  {
    key: 'admin_audit',
    label_ar: 'الدوبلكيت والأخطاء (أدمن فقط)',
    description_ar: 'شاشة Analysis Control لمراجعة التكرارات وأخطاء البيانات لكل تبويبات الشيت',
  },
  {
    key: 'admin_analysis',
    label_ar: 'التحليلات الإدارية (أدمن فقط)',
    description_ar: '13 جدول تحليلي: الدوبلكيت، الأخطاء، البروكر، إنذارات السحب، وسعر المتر',
  },
  {
    key: 'featured',
    label_ar: 'وحدات مميزة',
    description_ar: 'أقوى الفرص الحصرية الجاهزة للمعاينة في الشروق',
  },
  {
    key: 'finished',
    label_ar: 'وحدات متشطبة',
    description_ar: 'كتالوج الوحدات المتشطبة استلام فوري',
  },
  {
    key: 'half_finished',
    label_ar: 'نصف تشطيب',
    description_ar: 'كتالوج وحدات النصف تشطيب والفرص الاستثمارية',
  },
  {
    key: 'leads',
    label_ar: 'الليدز والعملاء (CRM)',
    description_ar: 'إدارة العملاء المحتملين ومراحل المعاينة والبيع',
  },
  {
    key: 'phone_requests',
    label_ar: 'طلبات إظهار الأرقام',
    description_ar: 'الموافقة على كشف أرقام الملاك والعملاء أو متابعة الطلبات',
  },
  {
    key: 'master_db',
    label_ar: 'الأكواد ونطاقات السيلز',
    description_ar: 'جدول نطاقات السيلز الرقمية ومولّد الأكواد وروابط الفورم',
  },
  {
    key: 'permissions',
    label_ar: 'المستخدمين والصلاحيات',
    description_ar: 'إضافة الحسابات بالبريد الإلكتروني وتحديد الصفحات المسموحة لكل شخص',
  },
];

export const ROLE_DEFAULT_PAGES: Record<UserRole, PageKey[]> = {
  CEO: [
    'dashboard',
    'admin_sheet',
    'admin_audit',
    'admin_analysis',
    'featured',
    'finished',
    'half_finished',
    'leads',
    'phone_requests',
    'master_db',
    'permissions',
  ],
  ADMIN: [
    'dashboard',
    'admin_sheet',
    'admin_audit',
    'admin_analysis',
    'featured',
    'finished',
    'half_finished',
    'leads',
    'phone_requests',
    'master_db',
    'permissions',
  ],
  SALES: ['featured', 'finished', 'half_finished', 'leads', 'phone_requests', 'master_db'],
  VIEWER: ['featured', 'finished', 'half_finished'],
};

export interface DemoUserProfile {
  id: string;
  username: string;
  email: string;
  display_name: string;
  role: UserRole;
  sales_alias: string;
  title_ar: string;
  allowed_pages: PageKey[];
  is_active: boolean;
  range_start?: number;
  range_end?: number;
  responder_form_url?: string;
}

export interface AuthBootstrapStatus {
  setup_required: boolean;
  admin_email_hint: string;
  seeded_emails: Array<{
    email: string;
    display_name: string;
    role: UserRole;
    title_ar: string;
  }>;
}

export interface AuthSessionResponse {
  token: string;
  user: DemoUserProfile;
  impersonated_user?: DemoUserProfile | null;
}

export interface CreateTeamUserPayload {
  email: string;
  password?: string;
  display_name: string;
  role: UserRole;
  title_ar: string;
  allowed_pages: PageKey[];
  range_start?: number;
  range_end?: number;
  responder_form_url?: string;
}

export type SalesFormMode = 'GOOGLE_FORM' | 'INTERNAL_UNIT' | 'INTERNAL_LEAD';

export interface SalesFormItem {
  id: string;
  title: string;
  description: string;
  mode: SalesFormMode;
  form_url: string | null;
  assigned_user_id: string | 'ALL';
  assigned_user_name: string;
  created_by_name: string;
  created_at: string;
}

export interface CreateSalesFormPayload {
  title: string;
  description: string;
  mode: SalesFormMode;
  form_url?: string;
  assigned_user_id: string | 'ALL';
}

export type FinishingType = 'متشطب' | 'نصف تشطيب';
export type UnitStatus = 'متاح' | 'إيقاف بيع' | 'مباع';
export type LeadStatus = 'جديد' | 'متابعة' | 'معاينة' | 'تم البيع';
export type PhoneRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type PhoneTargetType = 'UNIT' | 'LEAD';

export type LocationCategory = 'أحياء' | 'مناطق' | 'كمبوند' | 'إسكان';
export type OrientationType = 'أمامي' | 'خلفي';
export type WaterMeterType = 'عداد عمومي' | 'عداد خاص' | 'لا يوجد';
export type PriceRating = 'سعر مميز' | 'سعر عادي (في المتوسط)' | 'سعر مرتفع';

export interface UnitUtilities {
  water: boolean;
  water_meter_type?: WaterMeterType;
  electricity: boolean;
  gas: boolean;
  elevator: boolean;
  garage: boolean;
}

export interface DriveMediaItem {
  id: string;
  name: string;
  kind: 'image' | 'video';
  url: string;
  thumbnailUrl: string;
  previewUrl: string;
  webViewLink?: string;
}

export interface PropertyUnit {
  id: number;
  code: string;
  title: string;
  unit_type: string;
  location_category: LocationCategory;
  orientation: OrientationType;
  district: string;
  finishing: FinishingType;
  is_featured: boolean;
  status: UnitStatus;
  price_rating: PriceRating;
  area_sqm: number;
  floor: string;
  rooms: number;
  bathrooms: number;
  price_egp: number;
  down_payment_egp: number;
  installment_years: number;
  utilities: UnitUtilities;
  public_notes: string;
  private_admin_notes: string | null;
  owner_name: string | null;
  owner_phone: string | null;
  phone_unlocked: boolean;
  phone_request_status: PhoneRequestStatus | null;
  assigned_sales_id: string;
  assigned_sales_name: string;
  cover_image_url: string;
  gallery_urls: string[];
  drive_folder_url?: string;
  drive_folder_id?: string;
  drive_category_path?: string;
  drive_photo_ids?: string[];
  drive_video_ids?: string[];
  drive_media?: DriveMediaItem[];
  created_at: string;
}

export interface Lead {
  id: number;
  ref_code: string;
  client_name: string;
  client_phone: string | null;
  phone_unlocked: boolean;
  phone_request_status: PhoneRequestStatus | null;
  interest_district: string;
  budget_egp: number;
  status: LeadStatus;
  assigned_sales_id: string;
  assigned_sales_name: string;
  notes: string;
  created_at: string;
}

export interface PhoneAccessRequest {
  id: number;
  request_code: string;
  requested_by_id: string;
  requested_by_name: string;
  target_type: PhoneTargetType;
  target_ref: string;
  target_label: string;
  reason: string;
  status: PhoneRequestStatus;
  decided_by_name: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface SalesSqcMetric {
  sales_id: string;
  display_name: string;
  sales_alias: string;
  ads: number;
  data_entries: number;
  clients: number;
  visits: number;
  closed_deals: number;
  sales_volume_egp: number;
  sqc_score: number;
}

export interface SalesRangeAllocation {
  id: string;
  sales_name: string;
  report_label: string;
  range_start: number;
  range_end: number;
  used_slots: number;
  connection_status: 'Connected' | 'Not Connected';
  responder_form_url: string;
  demo_user_id?: string;
}

export interface CodeMatrixEntry {
  group: string;
  label_ar: string;
  base_code: string;
  example_mahmoud: string;
  location_category: LocationCategory;
  unit_type: string;
  finishing: FinishingType;
  orientation: OrientationType;
}

export interface PrefixLegendItem {
  letter: string;
  meaning_ar: string;
  description: string;
}

export interface MasterDatabasePayload {
  allocations: SalesRangeAllocation[];
  prefix_legend: PrefixLegendItem[];
  code_matrix: CodeMatrixEntry[];
  default_responder_form_url: string;
}

export interface LeadsPerSalesRow {
  id: string;
  sales_name: string;
  distributor_first_transfer: number;
  distributor_transferred_to: number | null;
  distributor_holding_now: number;
  mother_base_clients: number;
  mother_base_interested: number;
  previews_visits: number;
}

export interface SqcReportRow {
  id: string;
  sales_r: string;
  sales_d: string;
  ads: number;
  data: number | null;
  clients: number | null;
  visits: number | null;
  empty_label?: string;
}

export interface DashboardSummary {
  month: number;
  year: number;
  available_years: number[];
  // Exact 7 Master Data Center KPIs
  distributor_leads: number;
  mother_base_clients: number;
  previews: number;
  sqc_ads: number;
  sqc_data: number;
  sqc_clients: number;
  sqc_visits: number;
  // Supporting executive counts
  pending_phone_requests: number;
  total_units: number;
  available_units: number;
  featured_units: number;
  total_leads: number;
  // Exact Master Data Center Tables & Chart datasets
  leads_per_sales: LeadsPerSalesRow[];
  leads_totals: {
    distributor_first_transfer: number;
    distributor_transferred_to: number;
    distributor_holding_now: number;
    mother_base_clients: number;
    mother_base_interested: number;
    previews_visits: number;
  };
  sqc_report: SqcReportRow[];
  sqc_totals: {
    ads: number;
    data: number;
    clients: number;
    visits: number;
  };
}

export interface BuyerRequestPayload {
  client_name: string;
  client_phone: string;
  interest_district: string;
  budget_egp: number;
  notes: string;
  assigned_sales_email?: string;
  assigned_sales_name?: string;
}

export interface SellerUnitPayload {
  district: string;
  location_category: LocationCategory;
  orientation: OrientationType;
  unit_type: string;
  finishing: FinishingType;
  area_sqm: number;
  floor: string;
  rooms: number;
  bathrooms: number;
  price_egp: number;
  owner_name: string;
  owner_phone: string;
  public_notes: string;
  is_featured?: boolean;
  utilities: UnitUtilities;
  sales_range_id?: string;
}

export const EL_SHOROUK_DISTRICTS = [
  'كمبوند البروج',
  'سوديك إيست',
  'المعادي فيو',
  'كمبوند دفينا',
  'الحي الأول',
  'الحي الثاني غرب',
  'الحي الرابع',
  'الحي السابع',
  'الحي الثامن',
  'الحي التاسع',
  'حي النادي',
  'المنطقة الثانية',
  'المنطقة الرابعة',
  'المنطقة الخامسة',
] as const;
