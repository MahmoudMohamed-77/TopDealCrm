import type { LeadsPerSalesRow, SqcReportRow } from '../src/types.ts';

export interface MonthlyDashboardDataset {
  month: number;
  year: number;
  leads_per_sales: LeadsPerSalesRow[];
  sqc_report: SqcReportRow[];
}

export function createInitialMonthlyDashboards(): Record<string, MonthlyDashboardDataset> {
  // Dec 2026 — exact Leads per sales rows from Master Data Center + full 20-rep SQC report (935 / 98 / 544 / 70)
  const dec2026Leads: LeadsPerSalesRow[] = [
    {
      id: 'lps_adam',
      sales_name: 'ادم عصام',
      distributor_first_transfer: 0,
      distributor_transferred_to: 0,
      distributor_holding_now: 0,
      mother_base_clients: 0,
      mother_base_interested: 0,
      previews_visits: 2,
    },
    {
      id: 'lps_shimaa',
      sales_name: 'شيماء',
      distributor_first_transfer: 0,
      distributor_transferred_to: 0,
      distributor_holding_now: 0,
      mother_base_clients: 1,
      mother_base_interested: 0,
      previews_visits: 2,
    },
    {
      id: 'lps_farah',
      sales_name: 'فرح',
      distributor_first_transfer: 0,
      distributor_transferred_to: 0,
      distributor_holding_now: 0,
      mother_base_clients: 2,
      mother_base_interested: 2,
      previews_visits: 0,
    },
    {
      id: 'lps_kamel',
      sales_name: 'كامل علاء',
      distributor_first_transfer: 0,
      distributor_transferred_to: 0,
      distributor_holding_now: 0,
      mother_base_clients: 0,
      mother_base_interested: 0,
      previews_visits: 1,
    },
    {
      id: 'lps_maher',
      sales_name: 'ماهر',
      distributor_first_transfer: 1,
      distributor_transferred_to: 0,
      distributor_holding_now: 1,
      mother_base_clients: 0,
      mother_base_interested: 0,
      previews_visits: 0,
    },
    {
      id: 'lps_ayman',
      sales_name: 'محمد ايمن',
      distributor_first_transfer: 0,
      distributor_transferred_to: 0,
      distributor_holding_now: 0,
      mother_base_clients: 6,
      mother_base_interested: 0,
      previews_visits: 6,
    },
    {
      id: 'lps_mohamed_m',
      sales_name: 'محمد محمود',
      distributor_first_transfer: 0,
      distributor_transferred_to: 0,
      distributor_holding_now: 0,
      mother_base_clients: 0,
      mother_base_interested: 0,
      previews_visits: 1,
    },
    {
      id: 'lps_mahmoud_tawfik',
      sales_name: 'محمود توفيق',
      distributor_first_transfer: 0,
      distributor_transferred_to: 0,
      distributor_holding_now: 0,
      mother_base_clients: 8,
      mother_base_interested: 8,
      previews_visits: 0,
    },
    {
      id: 'lps_blank',
      sales_name: 'Blank / unknown name',
      distributor_first_transfer: 1,
      distributor_transferred_to: null,
      distributor_holding_now: 1,
      mother_base_clients: 0,
      mother_base_interested: 0,
      previews_visits: 0,
    },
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

  // Nov 2026 — compact mid-month snapshot matching Screenshot 1 KPI totals (92 Ads / 19 Data / 29 Clients / 12 Visits)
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

  // Oct 2026
  const oct2026Leads: LeadsPerSalesRow[] = dec2026Leads.map((r, i) => ({
    ...r,
    distributor_first_transfer: i % 3 === 0 ? 2 : 1,
    distributor_holding_now: i % 3 === 0 ? 1 : 0,
    mother_base_clients: Math.max(r.mother_base_clients + (i % 2), 1),
    mother_base_interested: Math.max(r.mother_base_interested, 1),
    previews_visits: r.previews_visits + 1,
  }));

  const oct2026Sqc: SqcReportRow[] = dec2026Sqc.map((r) => ({
    ...r,
    ads: Math.round(r.ads * 0.72),
    data: r.data !== null ? Math.max(Math.round(r.data * 0.8), 0) : null,
    clients: r.clients !== null ? Math.max(Math.round(r.clients * 0.75), 0) : null,
    visits: r.visits !== null ? Math.max(Math.round(r.visits * 0.8), 0) : null,
  }));

  return {
    '2026-12': { month: 12, year: 2026, leads_per_sales: dec2026Leads, sqc_report: dec2026Sqc },
    '2026-11': { month: 11, year: 2026, leads_per_sales: nov2026Leads, sqc_report: nov2026Sqc },
    '2026-10': { month: 10, year: 2026, leads_per_sales: oct2026Leads, sqc_report: oct2026Sqc },
  };
}
