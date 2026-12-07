import type {
  CodeMatrixEntry,
  FinishingType,
  LocationCategory,
  OrientationType,
  PrefixLegendItem,
  SalesRangeAllocation,
} from '../src/types.ts';

export const DEFAULT_RESPONDER_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSeJLDzeVE_fBCmrzuPuLATTdf_j3-9TDUBzy2d94I0iq9vBPg/viewform?usp=sharing&ouid=100707890957697454037';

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
  {
    group: 'أحياء',
    label_ar: 'أحياء - متشطب - أمامي',
    base_code: 'FA100000',
    example_mahmoud: 'FA100801',
    location_category: 'أحياء',
    unit_type: 'شقة سكنية',
    finishing: 'متشطب',
    orientation: 'أمامي',
  },
  {
    group: 'أحياء',
    label_ar: 'أحياء - متشطب - خلفي',
    base_code: 'FA200000',
    example_mahmoud: 'FA200801',
    location_category: 'أحياء',
    unit_type: 'شقة سكنية',
    finishing: 'متشطب',
    orientation: 'خلفي',
  },
  {
    group: 'أحياء',
    label_ar: 'أحياء - نصف تشطيب - أمامي',
    base_code: 'A100000',
    example_mahmoud: 'A100801',
    location_category: 'أحياء',
    unit_type: 'شقة سكنية',
    finishing: 'نصف تشطيب',
    orientation: 'أمامي',
  },
  {
    group: 'أحياء',
    label_ar: 'أحياء - نصف تشطيب - خلفي',
    base_code: 'A200000',
    example_mahmoud: 'A200801',
    location_category: 'أحياء',
    unit_type: 'شقة سكنية',
    finishing: 'نصف تشطيب',
    orientation: 'خلفي',
  },
  {
    group: 'مناطق',
    label_ar: 'مناطق - متشطب - أمامي',
    base_code: 'F100000',
    example_mahmoud: 'F100801',
    location_category: 'مناطق',
    unit_type: 'شقة سكنية',
    finishing: 'متشطب',
    orientation: 'أمامي',
  },
  {
    group: 'مناطق',
    label_ar: 'مناطق - متشطب - خلفي',
    base_code: 'F200000',
    example_mahmoud: 'F200801',
    location_category: 'مناطق',
    unit_type: 'شقة سكنية',
    finishing: 'متشطب',
    orientation: 'خلفي',
  },
  {
    group: 'مناطق',
    label_ar: 'مناطق - نصف تشطيب - أمامي',
    base_code: '100000',
    example_mahmoud: '100801',
    location_category: 'مناطق',
    unit_type: 'شقة سكنية',
    finishing: 'نصف تشطيب',
    orientation: 'أمامي',
  },
  {
    group: 'مناطق',
    label_ar: 'مناطق - نصف تشطيب - خلفي',
    base_code: '200000',
    example_mahmoud: '200801',
    location_category: 'مناطق',
    unit_type: 'شقة سكنية',
    finishing: 'نصف تشطيب',
    orientation: 'خلفي',
  },
  {
    group: 'كمبوندات',
    label_ar: 'كمبوندات - متشطب',
    base_code: 'KF300000',
    example_mahmoud: 'KF300801',
    location_category: 'كمبوند',
    unit_type: 'شقة سكنية',
    finishing: 'متشطب',
    orientation: 'أمامي',
  },
  {
    group: 'كمبوندات',
    label_ar: 'كمبوندات - نصف تشطيب',
    base_code: 'K300000',
    example_mahmoud: 'K300801',
    location_category: 'كمبوند',
    unit_type: 'شقة سكنية',
    finishing: 'نصف تشطيب',
    orientation: 'أمامي',
  },
  {
    group: 'كمبوندات دوبلكسات',
    label_ar: 'كمبوند - دوبلكس - متشطب',
    base_code: 'FDK400000',
    example_mahmoud: 'FDK400801',
    location_category: 'كمبوند',
    unit_type: 'دوبلكس',
    finishing: 'متشطب',
    orientation: 'أمامي',
  },
  {
    group: 'كمبوندات دوبلكسات',
    label_ar: 'كمبوند - دوبلكس - نصف تشطيب',
    base_code: 'DK400000',
    example_mahmoud: 'DK400801',
    location_category: 'كمبوند',
    unit_type: 'دوبلكس',
    finishing: 'نصف تشطيب',
    orientation: 'أمامي',
  },
  {
    group: 'دوبلكس أحياء',
    label_ar: 'دوبلكس أحياء - متشطب - أمامي',
    base_code: 'DFA500000',
    example_mahmoud: 'DFA500801',
    location_category: 'أحياء',
    unit_type: 'دوبلكس',
    finishing: 'متشطب',
    orientation: 'أمامي',
  },
  {
    group: 'دوبلكس أحياء',
    label_ar: 'دوبلكس أحياء - متشطب - خلفي',
    base_code: 'DFA600000',
    example_mahmoud: 'DFA600801',
    location_category: 'أحياء',
    unit_type: 'دوبلكس',
    finishing: 'متشطب',
    orientation: 'خلفي',
  },
  {
    group: 'دوبلكس أحياء',
    label_ar: 'دوبلكس أحياء - نصف تشطيب - أمامي',
    base_code: 'DA500000',
    example_mahmoud: 'DA500801',
    location_category: 'أحياء',
    unit_type: 'دوبلكس',
    finishing: 'نصف تشطيب',
    orientation: 'أمامي',
  },
  {
    group: 'دوبلكس أحياء',
    label_ar: 'دوبلكس أحياء - نصف تشطيب - خلفي',
    base_code: 'DA600000',
    example_mahmoud: 'DA600801',
    location_category: 'أحياء',
    unit_type: 'دوبلكس',
    finishing: 'نصف تشطيب',
    orientation: 'خلفي',
  },
  {
    group: 'دوبلكسات مناطق',
    label_ar: 'دوبلكس مناطق - متشطب - أمامي',
    base_code: 'DF700000',
    example_mahmoud: 'DF700801',
    location_category: 'مناطق',
    unit_type: 'دوبلكس',
    finishing: 'متشطب',
    orientation: 'أمامي',
  },
  {
    group: 'دوبلكسات مناطق',
    label_ar: 'دوبلكس مناطق - متشطب - خلفي',
    base_code: 'DF800000',
    example_mahmoud: 'DF800801',
    location_category: 'مناطق',
    unit_type: 'دوبلكس',
    finishing: 'متشطب',
    orientation: 'خلفي',
  },
  {
    group: 'دوبلكسات مناطق',
    label_ar: 'دوبلكس مناطق - نصف تشطيب - أمامي',
    base_code: 'D700000',
    example_mahmoud: 'D700801',
    location_category: 'مناطق',
    unit_type: 'دوبلكس',
    finishing: 'نصف تشطيب',
    orientation: 'أمامي',
  },
  {
    group: 'دوبلكسات مناطق',
    label_ar: 'دوبلكس مناطق - نصف تشطيب - خلفي',
    base_code: 'D800000',
    example_mahmoud: 'D800801',
    location_category: 'مناطق',
    unit_type: 'دوبلكس',
    finishing: 'نصف تشطيب',
    orientation: 'خلفي',
  },
  {
    group: 'تجاري وإسكان',
    label_ar: 'تجاري متشطب',
    base_code: 'COF100000',
    example_mahmoud: 'COF100801',
    location_category: 'مناطق',
    unit_type: 'تجاري',
    finishing: 'متشطب',
    orientation: 'أمامي',
  },
  {
    group: 'تجاري وإسكان',
    label_ar: 'تجاري نصف تشطيب',
    base_code: 'CO100000',
    example_mahmoud: 'CO100801',
    location_category: 'مناطق',
    unit_type: 'تجاري',
    finishing: 'نصف تشطيب',
    orientation: 'أمامي',
  },
  {
    group: 'تجاري وإسكان',
    label_ar: 'إسكان - متشطب',
    base_code: 'FH100000',
    example_mahmoud: 'FH100801',
    location_category: 'إسكان',
    unit_type: 'شقة سكنية',
    finishing: 'متشطب',
    orientation: 'أمامي',
  },
  {
    group: 'تجاري وإسكان',
    label_ar: 'إسكان - نصف تشطيب',
    base_code: 'H100000',
    example_mahmoud: 'H100801',
    location_category: 'إسكان',
    unit_type: 'شقة سكنية',
    finishing: 'نصف تشطيب',
    orientation: 'أمامي',
  },
  {
    group: 'عمارات وفيلات وأراضي',
    label_ar: 'فيلا متشطب',
    base_code: 'VF100000',
    example_mahmoud: 'VF100801',
    location_category: 'أحياء',
    unit_type: 'فيلا مستقلة',
    finishing: 'متشطب',
    orientation: 'أمامي',
  },
  {
    group: 'عمارات وفيلات وأراضي',
    label_ar: 'فيلا نصف تشطيب',
    base_code: 'V100000',
    example_mahmoud: 'V100801',
    location_category: 'أحياء',
    unit_type: 'فيلا مستقلة',
    finishing: 'نصف تشطيب',
    orientation: 'أمامي',
  },
  {
    group: 'عمارات وفيلات وأراضي',
    label_ar: 'عمارات',
    base_code: 'P100000',
    example_mahmoud: 'P100801',
    location_category: 'أحياء',
    unit_type: 'عمارة كاملة',
    finishing: 'نصف تشطيب',
    orientation: 'أمامي',
  },
  {
    group: 'عمارات وفيلات وأراضي',
    label_ar: 'أراضي',
    base_code: 'G100000',
    example_mahmoud: 'G100801',
    location_category: 'أحياء',
    unit_type: 'أرض',
    finishing: 'نصف تشطيب',
    orientation: 'أمامي',
  },
];

function buildResponderLink(agentSlug: string): string {
  return `${DEFAULT_RESPONDER_FORM_URL}&entry.sales=${encodeURIComponent(agentSlug)}`;
}

export function createInitialSalesAllocations(): SalesRangeAllocation[] {
  const rows: Array<[string, string, number, number, 'Connected' | 'Not Connected', number, string?]> = [
    ['shimaa taha', 'shimaa taha', 1, 50, 'Connected', 24],
    ['Abdo Taha', 'Abdo Taha', 51, 100, 'Connected', 19],
    ['M.Ayman', 'M.Ayman', 101, 150, 'Connected', 31, 'mohamed_ayman'],
    ['Badawy', 'Badawy', 151, 200, 'Connected', 22],
    ['saif', 'saif', 201, 250, 'Connected', 38, 'seif_eldin'],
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
    ['Mahmoud Tawfik', 'Mahmoud Tawfik', 801, 850, 'Connected', 29, 'mahmoud_sales'],
    ['Mohamed M', 'Mohamed M', 851, 900, 'Connected', 15],
    ['Administration', 'Administration', 901, 950, 'Not Connected', 12, 'mahmoud_admin'],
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

  return rows.map(([name, report, start, end, status, used, demoUserId]) => ({
    id: `range_${start}_${end}`,
    sales_name: name,
    report_label: report,
    range_start: start,
    range_end: end,
    used_slots: used,
    connection_status: status,
    responder_form_url:
      name === 'Mahmoud Tawfik' ? DEFAULT_RESPONDER_FORM_URL : buildResponderLink(name),
    demo_user_id: demoUserId,
  }));
}

export function resolveTopDealBasePrefix(params: {
  locationCategory: LocationCategory;
  unitType: string;
  finishing: FinishingType;
  orientation: OrientationType;
}): { prefix: string; baseBlock: number } {
  const isFinished = params.finishing === 'متشطب';
  const isBack = params.orientation === 'خلفي';
  const type = params.unitType;

  if (type === 'فيلا مستقلة' || type === 'تاون هاوس') {
    return { prefix: isFinished ? 'VF' : 'V', baseBlock: 100000 };
  }
  if (type === 'عمارة كاملة') {
    return { prefix: 'P', baseBlock: 100000 };
  }
  if (type === 'أرض') {
    return { prefix: 'G', baseBlock: 100000 };
  }
  if (type === 'تجاري') {
    return { prefix: isFinished ? 'COF' : 'CO', baseBlock: 100000 };
  }
  if (params.locationCategory === 'إسكان') {
    return { prefix: isFinished ? 'FH' : 'H', baseBlock: 100000 };
  }
  if (type === 'دوبلكس') {
    if (params.locationCategory === 'كمبوند') {
      return { prefix: isFinished ? 'FDK' : 'DK', baseBlock: 400000 };
    }
    if (params.locationCategory === 'أحياء') {
      return {
        prefix: isFinished ? 'DFA' : 'DA',
        baseBlock: isBack ? 600000 : 500000,
      };
    }
    return {
      prefix: isFinished ? 'DF' : 'D',
      baseBlock: isBack ? 800000 : 700000,
    };
  }

  // Apartments / Garden / Penthouse
  if (params.locationCategory === 'كمبوند') {
    return { prefix: isFinished ? 'KF' : 'K', baseBlock: 300000 };
  }
  if (params.locationCategory === 'أحياء') {
    return {
      prefix: isFinished ? 'FA' : 'A',
      baseBlock: isBack ? 200000 : 100000,
    };
  }
  // مناطق
  return {
    prefix: isFinished ? 'F' : '',
    baseBlock: isBack ? 200000 : 100000,
  };
}

export function generateTopDealUnitCode(params: {
  locationCategory: LocationCategory;
  unitType: string;
  finishing: FinishingType;
  orientation: OrientationType;
  sequenceNumber: number;
}): string {
  const { prefix, baseBlock } = resolveTopDealBasePrefix(params);
  return `${prefix}${baseBlock + params.sequenceNumber}`;
}
