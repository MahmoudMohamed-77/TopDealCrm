/**
 * Each sales rep's own report Google Sheet (their "database") + inspections Google Form.
 * Shared by the browser app and the server:
 *   - the app syncs every rep's sheet every 60s
 *   - the server writes app entries back into the right rep's sheet and checks who may write.
 *
 * `login_emails` = the Google accounts the rep signs in with (Firebase Auth).
 */
import type { TeamId } from '../types.ts';

export interface RepReportSheet {
  rep_key: string;
  sales_email: string;
  sales_name: string;
  team_id: TeamId;
  login_emails: string[];
  report_sheet_id: string;
  inspection_form_url: string;
}

const sheet = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

export const REP_REPORT_SHEETS: RepReportSheet[] = [
  {
    rep_key: 'abdo_taha',
    sales_email: 'abdo@topdeal.investments',
    sales_name: 'Abdo Taha',
    team_id: 'abdo',
    login_emails: ['abdohasan002024@gmail.com'],
    report_sheet_id: '1RQ3Ovj0KWewasDtf3qYMgtAH4WrN8T_jgKxfwMHicWg',
    inspection_form_url: '',
  },
  {
    rep_key: 'adam',
    sales_email: 'adam@topdeal.investments',
    sales_name: 'Adam',
    team_id: 'farah',
    login_emails: ['essamadam238@gmail.com'],
    report_sheet_id: '13VzLYZmSZkgu4uoh_wnv7Tc_Ojd7G4wDmYpbTIQz28E',
    inspection_form_url: 'https://docs.google.com/forms/d/1bcLQ9D5zBE5UPnRRT8ehHYUc5lgfunaI6Cr-b3LOPGk/edit',
  },
  {
    rep_key: 'ahmed_desouky',
    sales_email: 'desoky@topdeal.investments',
    sales_name: 'Ahmed desoky',
    team_id: 'abdo',
    login_emails: ['a7med7azem30@gmail.com'],
    report_sheet_id: '1xdGfaSDPiwRhOZqDW1zlgX1hF73lGZBy_YsAVOO--n0',
    inspection_form_url: 'https://docs.google.com/forms/d/1PmTwfIWWX0JZpfE_fApuirVdIQN60vsUi-9ZjncQj0k/edit',
  },
  {
    rep_key: 'farah_hammam',
    sales_email: 'farah@topdeal.investments',
    sales_name: 'Farah Hammam',
    team_id: 'farah',
    login_emails: ['farahsayed801@gmail.com'],
    report_sheet_id: '1JNQ2WaM7IRGhXfZoZNN5aJotsukEM9mCprEX8CmWx3Y',
    inspection_form_url: 'https://docs.google.com/forms/d/1tN73O7M1J-uRdlLPf-u6SIffXRuDnvo265f-kD56sgg/edit',
  },
  {
    rep_key: 'jana_ahmed',
    sales_email: 'jana@topdeal.investments',
    sales_name: 'Jana Ahmed',
    team_id: 'abdo',
    login_emails: ['janaahmedtopdeal@gmail.com'],
    report_sheet_id: '1ROuAEG6RrMMyvKQ7tbdanL0YJWVIUa4CiYcUzNJonaQ',
    inspection_form_url: 'https://docs.google.com/forms/d/1dNglzxuXcG3LEjpH50GXaPZDzEoQ5mLUDrpfc1YYulE/edit',
  },
  {
    rep_key: 'mohamed_ayman',
    sales_email: 'ayman@topdeal.investments',
    sales_name: 'M.Ayman',
    team_id: 'abdo',
    login_emails: ['mohamedaymantopdeal@gmail.com'],
    report_sheet_id: '1ZLVk0pF4qiXPL5wZDFxDU7w4v6Aqcku2itM9Et0RFa8',
    inspection_form_url: 'https://docs.google.com/forms/d/1O7TsntdI3_wL43-85HUYenWCBbCgsRctl3uUsiG7YCo/edit',
  },
  {
    rep_key: 'm_ismail',
    sales_email: 'ismail@topdeal.investments',
    sales_name: 'M.Ismail',
    team_id: 'independent',
    login_emails: ['mohamedismailtopdeal@gmail.com'],
    report_sheet_id: '1zQIVWV6D0t7cN2xDSu7wS_ej29ek3_rFsQWNzoKZRDg',
    inspection_form_url: 'https://docs.google.com/forms/d/1VVSKN-wN2oMiSZhGiR0fHXu6BvAuOz5T_rbJ7kEkSCQ/edit',
  },
  {
    rep_key: 'mahmoud_tawfik',
    sales_email: 'mahmoud@topdeal.investments',
    sales_name: 'Mahmoud Tawfik',
    team_id: 'farah',
    login_emails: ['mahmoudtawfi22@gmail.com'],
    report_sheet_id: '1rOZkPXiyExlB_UFKsYCj8U3JTtrZU23uyIrACa8_jBQ',
    inspection_form_url: 'https://docs.google.com/forms/d/1wXMzkSwo05RMGMeq3z75B1EMnLgRnBxUH3Sl12QI7kM/edit',
  },
  {
    rep_key: 'mahmoud_maher',
    sales_email: 'maher@topdeal.investments',
    sales_name: 'Mahmoud Maher',
    team_id: 'independent',
    login_emails: ['mahmoudmaherfouad@gmail.com'],
    report_sheet_id: '1gmn53Ti1xhOlmJCViDX2toSnAzli4C_RO0f1VHU62Rs',
    inspection_form_url: 'https://docs.google.com/forms/d/1Ypl36gSE8bY39v1RbIwqJOXUIl9T_cqQFKtM7jFRdv4/edit',
  },
  {
    rep_key: 'mohamed_mahmoud',
    sales_email: 'mohamed.m@topdeal.investments',
    sales_name: 'Mohamed Mahmoud',
    team_id: 'abdo',
    login_emails: ['solumanmohamed672@gmail.com'],
    report_sheet_id: '1pzg3WW4Jx2ok-a2yXvx-tne2yQm6KTKbPfUKvbjpgM0',
    inspection_form_url: 'https://docs.google.com/forms/d/1ywVDDtj6S4ZX5-xiHApk2ktDqgH3RBmG68puh3P1-Ow/edit',
  },
  {
    rep_key: 'muhra_ehab',
    sales_email: 'muhra@topdeal.investments',
    sales_name: 'Muhra',
    team_id: 'farah',
    login_emails: ['muhraehabtopdeal9078@gmail.com'],
    report_sheet_id: '1w7lcbZjInq6_b_AxYDVePXf9cc4jJF6rRVplcLoAbKg',
    inspection_form_url: 'https://docs.google.com/forms/d/17PCY8XyvXhKwo6VOU7LcD1CZXCC3po5ydzUvK4BlXj8/edit',
  },
  {
    rep_key: 'shaimaa',
    sales_email: 'shimaa@topdeal.investments',
    sales_name: 'Shimaa',
    team_id: 'abdo',
    login_emails: ['shimaamahmoudtopdeal@gmail.com'],
    report_sheet_id: '10iX4SuMxsBaWQRUupirrftGvH2B2YhIWIDLK5vPtp4k',
    inspection_form_url: 'https://docs.google.com/forms/d/1tkCVP3qUyEV4gY0nG_HuI2o-je0EL8HdpnSZOYR967c/edit',
  },
  {
    // Seif Ahmed (sales rep, no team leader). Seif El-Din (sales manager) has no report of his
    // own; he writes into any rep's sheet through SHEET_WRITE_ADMIN_EMAILS.
    rep_key: 'seif_ahmed',
    sales_email: 'seif.ahmed@topdeal.investments',
    sales_name: 'saif',
    team_id: 'independent',
    login_emails: [],
    report_sheet_id: '1RkFHLA6RtPRcawjkzb4RZ7-09w9kmfXi9GVA_Zg2BhI',
    inspection_form_url: 'https://docs.google.com/forms/d/1gjmIbXGDZq6Y1LIDjsgLxIMzPRBZf184gEgfK9qMjMI/edit',
  },
];

export function repReportSheetUrl(rep: RepReportSheet): string {
  return sheet(rep.report_sheet_id);
}

/** Accounts that may write into ANY rep's sheet (CEO / admins / sales manager). */
export const SHEET_WRITE_ADMIN_EMAILS = [
  'topdealrealestate1@gmail.com',
  'm.abdelgelilalitopdeal@gmail.com',
  'seifbibo00@gmail.com',
];

/** Team leaders may write into their own team members' sheets. */
export const TEAM_LEADER_LOGIN_EMAILS: Record<string, TeamId> = {
  'abdohasan002024@gmail.com': 'abdo',
  'farahsayed801@gmail.com': 'farah',
};

export function canLoginEmailWriteRepSheet(loginEmail: string, rep: RepReportSheet): boolean {
  const e = loginEmail.trim().toLowerCase();
  if (!e) return false;
  if (SHEET_WRITE_ADMIN_EMAILS.includes(e)) return true;
  if (rep.login_emails.map((x) => x.toLowerCase()).includes(e)) return true;
  const leaderTeam = TEAM_LEADER_LOGIN_EMAILS[e];
  return Boolean(leaderTeam && leaderTeam === rep.team_id);
}

/** May add / edit / delete / archive rows in ANY rep's report mirror. */
export const REPORT_MIRROR_EDIT_ADMINS = ['m.abdelgelilalitopdeal@gmail.com'];
/** See every rep's report mirror, change nothing (CEO Emad, sales manager Seif El-Din). */
export const REPORT_MIRROR_VIEW_ONLY = ['topdealrealestate1@gmail.com', 'seifbibo00@gmail.com'];

/**
 * The in-app mirror of a rep's report sheet:
 *  - the rep himself and the admin: edit (add, modify, delete, archive);
 *  - the CEO and the sales manager: view only;
 *  - a team leader: view only, for his own team members (he follows them from the team page);
 *  - anyone else: nothing.
 */
export function reportMirrorAccess(loginEmail: string, rep: RepReportSheet): 'edit' | 'view' | 'none' {
  const e = loginEmail.trim().toLowerCase();
  if (!e) return 'none';
  if (REPORT_MIRROR_EDIT_ADMINS.includes(e)) return 'edit';
  if (rep.login_emails.map((x) => x.toLowerCase()).includes(e)) return 'edit';
  if (REPORT_MIRROR_VIEW_ONLY.includes(e)) return 'view';
  const leaderTeam = TEAM_LEADER_LOGIN_EMAILS[e];
  if (leaderTeam && leaderTeam === rep.team_id) return 'view';
  return 'none';
}

/**
 * Is this signed-in account the owner of the report with `targetSalesEmail`?
 * Reps sign in with Gmail while reports use @topdeal.investments aliases, so match both.
 */
export function isLoginEmailForSalesEmail(loginEmail: string, targetSalesEmail: string): boolean {
  const e = loginEmail.trim().toLowerCase();
  const t = targetSalesEmail.trim().toLowerCase();
  if (!e || !t) return false;
  if (e === t) return true;
  const rep = REP_REPORT_SHEETS.find((r) => r.sales_email.toLowerCase() === t);
  return Boolean(rep && rep.login_emails.some((x) => x.toLowerCase() === e));
}
