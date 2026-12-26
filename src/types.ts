import { isLoginEmailForSalesEmail } from './data/repReportSheets.js';

export type UserRole = 'CEO' | 'ADMIN' | 'SALES' | 'VIEWER';

export const VIEWER_ALLOWED_PAGES: PageKey[] = ['featured', 'finished', 'half_finished'];

export const ROLE_LABELS_AR: Record<UserRole, string> = {
  CEO: 'مدير تنفيذي',
  ADMIN: 'أدمن',
  SALES: 'مبيعات',
  VIEWER: 'مشاهد وحدات',
};

export type TeamId = 'abdo' | 'farah' | 'independent';
export type OrgRole = 'SALES_MANAGER' | 'TEAM_LEADER' | 'SALES_REP';

export const TEAM_LABELS_AR: Record<TeamId, string> = {
  abdo: 'فريق عبده',
  farah: 'فريق فرح',
  independent: 'بدون فريق',
};

export const ORG_ROLE_LABELS_AR: Record<OrgRole, string> = {
  SALES_MANAGER: 'مدير مبيعات',
  TEAM_LEADER: 'تيم ليدر',
  SALES_REP: 'سيلز',
};

export type PageKey =
  | 'dashboard'
  | 'team_follow_up'
  | 'sales_reports'
  | 'presentation_booking'
  | 'admin_sheet'
  | 'admin_audit'
  | 'admin_analysis'
  | 'featured'
  | 'finished'
  | 'half_finished'
  | 'leads'
  | 'ai_matcher'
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
    key: 'team_follow_up',
    label_ar: 'متابعة القادة والفريق',
    description_ar: 'مخصصة للأدمن، مدير المبيعات (م. سيف الدين)، والمدير التنفيذي (م. عماد الهواري)',
  },
  {
    key: 'sales_reports',
    label_ar: 'تقارير ومعاينات السيلز',
    description_ar: 'تقرير ومعاينات ثابتة لكل سيلز (معايناتك مقوية جيبك، Main Report، Sales Lead، دليل السيلز) بمزامنة لحظية',
  },
  {
    key: 'presentation_booking',
    label_ar: 'حجز البرزنتيشن',
    description_ar: 'تقويم حجز مواعيد البرزنتيشن والمعاينات بتوقيت القاهرة وكود الوحدة',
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
    description_ar: 'متابعة عملاء السيلز، الفيدباك، المواعيد وتوزيع التيم ليدر',
  },
  {
    key: 'ai_matcher',
    label_ar: 'بوت مطابقة الطلبات (واتساب)',
    description_ar: 'بوت واتساب تاني لمطابقة الطلبات من قاعدة البيانات حسب أوزان السعر والموقع وعدد الغرف',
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
    description_ar: 'إضافة الحسابات بالبريد الإلكتروني وتحديد الصفحات والفرق المسموحة لكل شخص',
  },
];

export const ROLE_DEFAULT_PAGES: Record<UserRole, PageKey[]> = {
  CEO: [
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
  ADMIN: [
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
  SALES: [
    'sales_reports',
    'leads',
    'ai_matcher',
    'presentation_booking',
    'featured',
    'finished',
    'half_finished',
    'phone_requests',
    'master_db',
  ],
  VIEWER: ['featured', 'finished', 'half_finished'],
};

export function canAccessTeamFollowUp(
  user: Pick<DemoUserProfile, 'role' | 'org_role'> | null | undefined
): boolean {
  if (!user) return false;
  return user.role === 'CEO' || user.role === 'ADMIN' || user.org_role === 'SALES_MANAGER';
}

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
  team_id?: TeamId;
  org_role?: OrgRole;
  range_start?: number;
  range_end?: number;
  responder_form_url?: string;
  can_add_sales_leads?: boolean;
  allowed_report_emails?: string[];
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
  team_id?: TeamId;
  org_role?: OrgRole;
  range_start?: number;
  range_end?: number;
  responder_form_url?: string;
  can_add_sales_leads?: boolean;
  allowed_report_emails?: string[];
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
export type LeadStatus =
  | 'جديد'
  | 'متابعة'
  | 'معاينة'
  | 'تفاوض'
  | 'تم البيع'
  | 'غير مهتم'
  | 'ميزانية قليلة';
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
  /** Every filled column of the unit's row in the Admin Master Mother Database (no owner PII). */
  source_fields?: Array<{ label: string; value: string }>;
  /** 0-based row of this unit in its Mother DB tab */
  sheet_row?: number;
  /** The Mother DB's own marks: pink phone cell = duplicate, red cells = data errors (header labels) */
  sheet_flags?: { duplicate: boolean; error_cols: string[] };
  /** Tab of the mother database the unit came from. */
  source_tab?: string;
  /** False when the sheet has no utilities columns (then the utilities block is hidden, not guessed). */
  utilities_known?: boolean;
  created_at: string;
}

export interface LeadFeedbackEntry {
  id: string;
  text: string;
  status: LeadStatus;
  author_name: string;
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
  is_hot?: boolean;
  is_near?: boolean;
  next_followup_at?: string | null;
  next_followup_type?: string | null;
  unit_summary?: string;
  feedback_history?: LeadFeedbackEntry[];
  team_id?: TeamId;
  assigned_by_name?: string;
  lead_date?: string;
  source_sheet?: 'farah' | 'abdo' | 'crm';
  /** True once a CRM-created lead was also written into the rep's Google Sheet. */
  sheet_synced?: boolean;
  /**
   * OWN = the rep brought it himself (Facebook page, WhatsApp, someone contacted him…) and logged it
   * in his report. DISTRIBUTED = handed out by the sales manager. Missing → see getLeadOrigin().
   */
  lead_origin?: LeadOrigin;
  /** How it came in, e.g. "فيسبوك" / "واتساب" / "Main Leads" (shown as a sub-filter). */
  origin_channel?: string;
}

export type LeadOrigin = 'OWN' | 'DISTRIBUTED';

export type TaskPriority = 'HIGH' | 'MEDIUM' | 'LOW';
export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE';

export interface SalesTaskItem {
  id: string;
  title: string;
  description: string;
  assigned_to_email: string;
  assigned_to_name: string;
  team_id: TeamId;
  assigned_by_email: string;
  assigned_by_name: string;
  due_date: string;
  priority: TaskPriority;
  status: TaskStatus;
  lead_ref?: string | null;
  created_at: string;
  updated_at: string;
}

export type EvaluationType = 'SALES_REVIEW' | 'LEADER_TO_LEADER';

export interface SalesEvaluationItem {
  id: string;
  target_email: string;
  target_name: string;
  team_id: TeamId;
  evaluator_email: string;
  evaluator_name: string;
  evaluator_role_label: string;
  rating: number;
  note: string;
  eval_type: EvaluationType;
  date_key: string;
  created_at: string;
}

export interface TeamInspectionRecord {
  id: string;
  date_key: string;
  sales_name: string;
  team_id: TeamId;
  client_name: string;
  client_phone?: string;
  district: string;
  unit_code?: string;
  notes: string;
  status: string;
  source: 'farah_sheet' | 'abdo_sheet' | 'crm';
  /** Resolved rep email (from sheet name → team user / alias hints). Used for exact matching. */
  sales_email?: string;
}

export interface TeamPerformanceRepRow {
  id: string;
  sales_name: string;
  email?: string;
  team_id: TeamId;
  leader_name?: string;
  ads: number;
  data: number;
  clients: number;
  visits: number;
  hot_count: number;
  open_leads_count: number;
  /** Where the numbers came from: the rep's live Google Sheet dashboard, counted CRM records, or demo seed. */
  data_source?: 'sheet' | 'records' | 'seed';
  /** Month/year the sheet Dashboard was set to when these numbers were read. */
  sheet_month?: number;
  sheet_year?: number;
}

export type PresentationBookingStatus = 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';

export interface PresentationBooking {
  id: string;
  booking_code: string;
  employee_email: string;
  employee_name: string;
  team_id: TeamId;
  date_key: string; // YYYY-MM-DD
  time_slot: string; // HH:mm (Cairo time)
  timezone: 'Africa/Cairo';
  unit_code: string;
  client_name?: string;
  notes: string;
  status: PresentationBookingStatus;
  created_at: string;
  updated_at: string;
}

export interface CreatePresentationBookingPayload {
  date_key: string;
  time_slot: string;
  unit_code: string;
  client_name?: string;
  notes: string;
}

export type TransportMode = 'العميل' | 'اوبر' | 'مره مع العميل ومره مع الاوبر';
export type SalesInspectionStatus = 'CONFIRMED' | 'PENDING_REVIEW' | 'COMPLETED';

export interface SalesInspectionEntry {
  id: string;
  sales_email: string;
  sales_name: string;
  team_id: TeamId;
  client_phone: string;
  unit_code_or_details: string;
  transport_mode: TransportMode;
  paid_amount_egp: number;
  date_key: string; // YYYY-MM-DD
  notes: string;
  status: SalesInspectionStatus;
  created_by_email: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
  /** True once the entry was also written into the rep's Google Sheet. */
  sheet_synced?: boolean;
}

export interface CreateSalesInspectionPayload {
  sales_email: string;
  sales_name: string;
  team_id: TeamId;
  client_phone: string;
  unit_code_or_details: string;
  transport_mode: TransportMode;
  paid_amount_egp: number;
  date_key: string;
  notes: string;
}

export interface SalesReportFixedConfig {
  rep_key: string;
  sales_email: string;
  sales_name: string;
  display_name_ar: string;
  team_id: TeamId;
  range_start: number;
  range_end: number;
  inspection_form_url: string;
  report_sheet_url: string;
  is_fixed: true;
  updated_at?: string;
}

export function canViewSalesReport(
  user: Pick<DemoUserProfile, 'role' | 'org_role' | 'email' | 'team_id' | 'allowed_report_emails'> | null | undefined,
  targetEmail: string,
  targetTeamId: TeamId
): boolean {
  if (!user) return false;
  if (user.role === 'VIEWER') return false;
  if (user.role === 'CEO' || user.role === 'ADMIN' || user.org_role === 'SALES_MANAGER') {
    return true;
  }
  const normalizedTarget = targetEmail.trim().toLowerCase();
  // Own report: same email, or the rep's Gmail login mapped to their @topdeal alias
  if (isLoginEmailForSalesEmail(user.email, normalizedTarget)) return true;
  if (user.allowed_report_emails?.includes('ALL')) return true;
  if (
    user.allowed_report_emails?.some(
      (em) => em.trim().toLowerCase() === normalizedTarget
    )
  ) {
    return true;
  }
  if (user.org_role === 'TEAM_LEADER' && user.team_id && user.team_id === targetTeamId) {
    return true;
  }
  return false;
}

export function canAddSalesLeadsToReport(
  user: Pick<
    DemoUserProfile,
    'role' | 'org_role' | 'email' | 'team_id' | 'can_add_sales_leads' | 'allowed_report_emails'
  > | null | undefined,
  targetEmail: string,
  targetTeamId: TeamId
): boolean {
  if (!user) return false;
  if (user.role === 'VIEWER') return false;
  if (user.role === 'CEO' || user.role === 'ADMIN' || user.org_role === 'SALES_MANAGER') {
    return true;
  }
  if (!canViewSalesReport(user, targetEmail, targetTeamId)) return false;
  // A rep can always add to their OWN report (the CRM replaces their sheet for data entry).
  if (isLoginEmailForSalesEmail(user.email, targetEmail)) return true;
  if (user.can_add_sales_leads === true) return true;
  if (user.org_role === 'TEAM_LEADER' && user.team_id === targetTeamId) return true;
  return false;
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
  /** Main Report sheet columns (optional, written to the rep's sheet). */
  finishing?: string;
  request_type?: string;
  floor?: string;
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

export interface AiMatchCandidateUnit {
  id: number;
  code: string;
  title: string;
  unit_type: string;
  location_category: string;
  district: string;
  finishing: string;
  status: string;
  area_sqm: number;
  floor: string;
  rooms: number;
  bathrooms: number;
  price_egp: number;
  down_payment_egp: number;
  installment_years: number;
  is_featured: boolean;
  public_notes: string;
}

export interface AiMatchRequestPayload {
  request_text: string;
  client_name?: string;
  interest_district?: string;
  budget_egp?: number;
  finishing?: string;
  unit_type?: string;
  min_area_sqm?: number;
  rooms?: number;
  units: AiMatchCandidateUnit[];
}

export interface AiMatchedUnitResult {
  unit_id: number;
  unit_code: string;
  match_score: number;
  match_tier: 'تطابق مثالي' | 'تطابق قوي' | 'بديل مقترح';
  why_match: string;
  tradeoff_note: string;
}

export interface AiMatchRequestResponse {
  summary_ar: string;
  extracted_criteria_ar: string;
  matches: AiMatchedUnitResult[];
  candidate_count: number;
  model: string;
}

export interface MatchPriorityWeights {
  price: number;
  location: number;
  rooms: number;
}

export interface WeightedMatchedUnitResult {
  unit_id: number;
  unit_code: string;
  total_score: number;
  price_score: number;
  location_score: number;
  rooms_score: number;
  /** Only present when the request asked for that criterion. */
  unit_type_score?: number;
  finishing_score?: number;
  area_score?: number;
  bathrooms_score?: number;
  match_tier: 'تطابق مثالي' | 'تطابق قوي' | 'بديل قريب';
  why_match: string;
  tradeoff_note: string;
}

export interface WhatsAppMatchBotRequest {
  message: string;
  budget_egp?: number;
  district?: string;
  rooms?: number;
  finishing?: string;
  unit_type?: string;
  area_sqm?: number;
  bathrooms?: number;
  location_category?: string;
  weights: MatchPriorityWeights;
  units?: AiMatchCandidateUnit[];
  use_ai?: boolean;
}

export interface WhatsAppMatchBotResponse {
  summary_ar: string;
  parsed_criteria: {
    budget_egp: number | null;
    district: string | null;
    rooms: number | null;
    finishing: string | null;
    unit_type: string | null;
    area_sqm: number | null;
    bathrooms: number | null;
    location_category: string | null;
  };
  normalized_weights: {
    price_pct: number;
    location_pct: number;
    rooms_pct: number;
  };
  matches: WeightedMatchedUnitResult[];
  whatsapp_reply_text: string;
  total_scanned: number;
  engine_mode: 'GEMINI_PLUS_WEIGHTED_DB' | 'WEIGHTED_DB_ONLY';
  ai_notice?: string;
}


