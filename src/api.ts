import type {
  AiMatchRequestPayload,
  AiMatchRequestResponse,
  AuthBootstrapStatus,
  AuthSessionResponse,
  BuyerRequestPayload,
  CreateSalesFormPayload,
  CreateTeamUserPayload,
  DashboardSummary,
  DemoUserProfile,
  Lead,
  LeadStatus,
  MasterDatabasePayload,
  PageKey,
  PhoneAccessRequest,
  PhoneTargetType,
  PropertyUnit,
  SalesFormItem,
  SalesRangeAllocation,
  SellerUnitPayload,
  UnitStatus,
  UserRole,
  WhatsAppMatchBotRequest,
  WhatsAppMatchBotResponse,
} from './types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export interface AuthContextHeader {
  token: string;
  previewUserId?: string | null;
}

async function apiFetch<T>(
  path: string,
  auth?: AuthContextHeader | null,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE}${path}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (auth?.token) {
    headers['Authorization'] = `Bearer ${auth.token}`;
  }
  if (auth?.previewUserId) {
    headers['X-Preview-User-Id'] = auth.previewUserId;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let message = 'حدث خطأ أثناء الاتصال بالخادم.';
    try {
      const errBody = await res.json();
      if (errBody?.error) message = errBody.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const topDealApi = {
  getAuthStatus() {
    return apiFetch<AuthBootstrapStatus>('/api/auth/status');
  },

  bootstrapAdmin(payload: { email: string; password: string; apply_to_team: boolean }) {
    return apiFetch<AuthSessionResponse>('/api/auth/bootstrap', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  loginWithEmail(payload: { email: string; password: string }) {
    return apiFetch<AuthSessionResponse>('/api/auth/login', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMe(auth: AuthContextHeader) {
    return apiFetch<{ user: DemoUserProfile; impersonated_user: DemoUserProfile | null }>(
      '/api/auth/me',
      auth
    );
  },

  getUsers(auth: AuthContextHeader) {
    return apiFetch<{ users: DemoUserProfile[] }>('/api/users', auth);
  },

  createUser(auth: AuthContextHeader, payload: CreateTeamUserPayload) {
    return apiFetch<DemoUserProfile>('/api/users', auth, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateUser(
    auth: AuthContextHeader,
    userId: string,
    payload: {
      role?: UserRole;
      allowed_pages?: PageKey[];
      is_active?: boolean;
      display_name?: string;
      title_ar?: string;
      password?: string;
      responder_form_url?: string;
    }
  ) {
    return apiFetch<DemoUserProfile>(`/api/users/${userId}`, auth, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getMasterDatabase(auth: AuthContextHeader) {
    return apiFetch<MasterDatabasePayload>('/api/master-db', auth);
  },

  updateAllocation(
    auth: AuthContextHeader,
    allocationId: string,
    payload: {
      connection_status?: 'Connected' | 'Not Connected';
      responder_form_url?: string;
    }
  ) {
    return apiFetch<SalesRangeAllocation>(`/api/master-db/allocations/${allocationId}`, auth, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getForms(auth: AuthContextHeader) {
    return apiFetch<{ results: SalesFormItem[] }>('/api/forms', auth);
  },

  createForm(auth: AuthContextHeader, payload: CreateSalesFormPayload) {
    return apiFetch<SalesFormItem>('/api/forms', auth, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteForm(auth: AuthContextHeader, formId: string) {
    return apiFetch<{ deleted: boolean; id: string }>(`/api/forms/${formId}`, auth, {
      method: 'DELETE',
    });
  },

  getUnits(auth: AuthContextHeader) {
    return apiFetch<{ results: PropertyUnit[]; count: number; role: UserRole }>('/api/units', auth);
  },

  createUnit(auth: AuthContextHeader, payload: SellerUnitPayload) {
    return apiFetch<PropertyUnit>('/api/units', auth, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateUnit(
    auth: AuthContextHeader,
    unitId: number,
    payload: { status?: UnitStatus; is_featured?: boolean }
  ) {
    return apiFetch<PropertyUnit>(`/api/units/${unitId}`, auth, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getLeads(auth: AuthContextHeader) {
    return apiFetch<{ results: Lead[]; count: number; role: UserRole }>('/api/leads', auth);
  },

  createLead(auth: AuthContextHeader, payload: BuyerRequestPayload) {
    return apiFetch<Lead>('/api/leads', auth, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateLeadStatus(auth: AuthContextHeader, leadId: number, status: LeadStatus) {
    return apiFetch<Lead>(`/api/leads/${leadId}`, auth, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  getPhoneRequests(auth: AuthContextHeader) {
    return apiFetch<{ results: PhoneAccessRequest[]; pending_count: number }>(
      '/api/phone-requests',
      auth
    );
  },

  createPhoneRequest(
    auth: AuthContextHeader,
    payload: { target_type: PhoneTargetType; target_ref: string; reason: string }
  ) {
    return apiFetch<PhoneAccessRequest>('/api/phone-requests', auth, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  approvePhoneRequest(auth: AuthContextHeader, requestId: number) {
    return apiFetch<PhoneAccessRequest>(`/api/phone-requests/${requestId}/approve`, auth, {
      method: 'POST',
    });
  },

  rejectPhoneRequest(auth: AuthContextHeader, requestId: number) {
    return apiFetch<PhoneAccessRequest>(`/api/phone-requests/${requestId}/reject`, auth, {
      method: 'POST',
    });
  },

  getDashboard(auth: AuthContextHeader, month = 12, year = 2026) {
    return apiFetch<DashboardSummary>(
      `/api/dashboard?month=${encodeURIComponent(String(month))}&year=${encodeURIComponent(String(year))}`,
      auth
    );
  },

  updateDashboardSqc(
    auth: AuthContextHeader,
    payload: {
      month: number;
      year: number;
      row_id: string;
      ads: number;
      data: number | null;
      clients: number | null;
      visits: number | null;
    }
  ) {
    return apiFetch<DashboardSummary>('/api/dashboard/sqc', auth, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  matchRequestWithAi(payload: AiMatchRequestPayload) {
    return apiFetch<AiMatchRequestResponse>('/api/ai/match-request', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  runWhatsAppMatchBot(payload: WhatsAppMatchBotRequest) {
    return apiFetch<WhatsAppMatchBotResponse>('/api/whatsapp/matching-bot', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
