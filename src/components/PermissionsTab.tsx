import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  KeyRound,
  Lock,
  Mail,
  Plus,
  Save,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { BOOTSTRAPPED_CEO_EMAIL } from '../services/firebaseClient';
import {
  ALL_PAGE_DEFINITIONS,
  ROLE_DEFAULT_PAGES,
  ROLE_LABELS_AR,
  VIEWER_ALLOWED_PAGES,
  type CreateTeamUserPayload,
  type DemoUserProfile,
  type PageKey,
  type UserRole,
} from '../types';

interface PermissionsTabProps {
  users: DemoUserProfile[];
  currentUser: DemoUserProfile;
  loading: boolean;
  onCreateUser: (payload: CreateTeamUserPayload) => Promise<void>;
  onUpdateUser: (
    userId: string,
    payload: {
      role?: UserRole;
      allowed_pages?: PageKey[];
      is_active?: boolean;
    }
  ) => Promise<void>;
  onSendPasswordReset?: (email: string) => Promise<void>;
  onPreviewAsUser?: (userId: string) => void;
}

const ROLE_TIERS: Array<{
  role: UserRole;
  title: string;
  subtitle: string;
  accent: string;
}> = [
  {
    role: 'CEO',
    title: '1. المدير التنفيذي (CEO)',
    subtitle: 'صلاحية كاملة للوحة المتابعة، أرقام الملاك، الموافقات، وإدارة صلاحيات جميع الأعضاء',
    accent: 'text-[#D4AF37]',
  },
  {
    role: 'ADMIN',
    title: '2. مدير العمليات والأدمن (Admin)',
    subtitle: 'إدارة كاملة للمخزون والعملاء والموافقة على الأرقام وتوزيع نطاقات السيلز والصفحات',
    accent: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    role: 'SALES',
    title: '3. فريق المبيعات (Sales)',
    subtitle: 'وصول محدد للصفحات المختارة، أرقام الملاك محمية بطلب موافقة، وأرقام عملائه الموزعين متاحة مباشرة',
    accent: 'text-sky-600 dark:text-sky-400',
  },
  {
    role: 'VIEWER',
    title: '4. مشاهد وحدات فقط (Viewer / عميل)',
    subtitle: 'للعملاء أو الضيوف لمشاهدة الوحدات والصور والأسعار فقط بالبريد الإلكتروني — بدون أرقام ملاك أو ليدز أو صفحات إدارية',
    accent: 'text-violet-600 dark:text-violet-400',
  },
];

export function PermissionsTab({
  users,
  currentUser,
  loading,
  onCreateUser,
  onUpdateUser,
  onSendPasswordReset,
  onPreviewAsUser,
}: PermissionsTabProps) {
  const [draftRoles, setDraftRoles] = useState<Record<string, UserRole>>({});
  const [draftPages, setDraftPages] = useState<Record<string, PageKey[]>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [resettingEmail, setResettingEmail] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Add user modal state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('SALES');
  const [newTitle, setNewTitle] = useState('استشاري مبيعات');
  const [newResponderUrl, setNewResponderUrl] = useState('');
  const [newPages, setNewPages] = useState<PageKey[]>([...ROLE_DEFAULT_PAGES.SALES]);
  const [creating, setCreating] = useState(false);

  const isPrimaryCeo = (u: DemoUserProfile) =>
    u.email.trim().toLowerCase() === BOOTSTRAPPED_CEO_EMAIL;

  const getEffectiveRole = (u: DemoUserProfile): UserRole => draftRoles[u.id] ?? u.role;
  const getEffectivePages = (u: DemoUserProfile): PageKey[] => draftPages[u.id] ?? u.allowed_pages;

  const isDirty = (u: DemoUserProfile) => {
    const roleChanged = draftRoles[u.id] !== undefined && draftRoles[u.id] !== u.role;
    const pages = draftPages[u.id];
    const pagesChanged =
      pages !== undefined &&
      (pages.length !== u.allowed_pages.length ||
        pages.some((p) => !u.allowed_pages.includes(p)));
    return roleChanged || pagesChanged;
  };

  const isAdminOnlyPage = (pageKey: PageKey) =>
    pageKey === 'admin_sheet' || pageKey === 'admin_analysis' || pageKey === 'admin_audit';

  const isPageBlockedForRole = (pageKey: PageKey, role: UserRole) => {
    if (role === 'VIEWER') return !VIEWER_ALLOWED_PAGES.includes(pageKey);
    if (role === 'SALES') return isAdminOnlyPage(pageKey);
    return false;
  };

  const toggleUserPage = (u: DemoUserProfile, pageKey: PageKey) => {
    if (isPrimaryCeo(u) && pageKey === 'permissions') return;
    if (isPageBlockedForRole(pageKey, getEffectiveRole(u))) return;
    const current = getEffectivePages(u);
    const exists = current.includes(pageKey);
    const next = exists ? current.filter((p) => p !== pageKey) : [...current, pageKey];
    if (next.length === 0) return;
    setDraftPages((prev) => ({ ...prev, [u.id]: next }));
  };

  const applyRoleTemplate = (u: DemoUserProfile, role: UserRole) => {
    if (isPrimaryCeo(u) && role !== 'CEO') return;
    if (role === 'CEO' && currentUser.role !== 'CEO') return;
    setDraftRoles((prev) => ({ ...prev, [u.id]: role }));
    setDraftPages((prev) => ({ ...prev, [u.id]: [...ROLE_DEFAULT_PAGES[role]] }));
  };

  const handleSaveUser = async (u: DemoUserProfile) => {
    setSavingId(u.id);
    try {
      const nextRole = getEffectiveRole(u);
      const nextPages = getEffectivePages(u).filter((p) => !isPageBlockedForRole(p, nextRole));
      await onUpdateUser(u.id, {
        role: nextRole,
        allowed_pages: nextPages.length > 0 ? nextPages : [...ROLE_DEFAULT_PAGES[nextRole]],
      });
      setDraftRoles((prev) => {
        const copy = { ...prev };
        delete copy[u.id];
        return copy;
      });
      setDraftPages((prev) => {
        const copy = { ...prev };
        delete copy[u.id];
        return copy;
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleActive = async (u: DemoUserProfile) => {
    if (isPrimaryCeo(u)) return;
    setSavingId(u.id);
    try {
      await onUpdateUser(u.id, { is_active: !u.is_active });
    } finally {
      setSavingId(null);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await onCreateUser({
        display_name: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        password: newPassword.trim() || undefined,
        role: newRole,
        title_ar: newTitle.trim(),
        allowed_pages: (() => {
          const filtered = newPages.filter((p) => !isPageBlockedForRole(p, newRole));
          return filtered.length > 0 ? filtered : [...ROLE_DEFAULT_PAGES[newRole]];
        })(),
        responder_form_url: newResponderUrl.trim() || undefined,
      });
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('SALES');
      setNewTitle('استشاري مبيعات');
      setNewResponderUrl('');
      setNewPages([...ROLE_DEFAULT_PAGES.SALES]);
      setAddOpen(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#D4AF37] mb-1">
            التحكم في الحسابات · البريد الإلكتروني وكلمة المرور + صلاحيات الصفحات
          </p>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            إدارة المستخدمين وصلاحيات الصفحات
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            أضف حساب كل عضو بالبريد الإلكتروني وكلمة المرور وحدد الصفحات المسموحة له بدقة.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
        >
          <UserPlus className="w-4 h-4" />
          <span>إضافة مستخدم بالبريد الإلكتروني</span>
        </button>
      </div>

      {/* 4 Role Tiers Overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {ROLE_TIERS.map((tier) => {
          const count = users.filter((u) => u.role === tier.role).length;
          return (
            <div
              key={tier.role}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-sm font-extrabold ${tier.accent}`}>{tier.title}</span>
                <span className="font-mono-tabular text-xs font-bold text-slate-500 dark:text-slate-400">
                  {count} مستخدم
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {tier.subtitle}
              </p>
            </div>
          );
        })}
      </div>

      {/* Per-Person Permission Cards */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {users.map((user) => {
            const effRole = getEffectiveRole(user);
            const effPages = getEffectivePages(user);
            const dirty = isDirty(user);
            const primaryCeo = isPrimaryCeo(user);
            const lockedForNonCeo = user.role === 'CEO' && currentUser.role !== 'CEO';

            return (
              <section
                key={user.id}
                className={`rounded-xl border bg-white dark:bg-[#1E293B] p-5 space-y-4 transition-colors ${
                  dirty ? 'border-[#D4AF37]' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* User Identity & Role Controls Row */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                        {user.display_name}
                      </h2>
                      <span className="text-xs text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400"
                        dir="ltr"
                      >
                        {user.email}
                      </span>
                      {!user.is_active && (
                        <span className="text-xs font-bold text-rose-500">· الحساب موقوف</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                      <span>{user.title_ar}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        الصفحات المسموحة:{' '}
                        <strong className="font-mono-tabular text-slate-900 dark:text-white">
                          {effPages.length} / {ALL_PAGE_DEFINITIONS.length}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Role Selector + Quick Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800"
                      role="group"
                      aria-label={`اختيار دور ${user.display_name}`}
                    >
                      {(['CEO', 'ADMIN', 'SALES', 'VIEWER'] as const).map((r) => {
                        const disabled =
                          lockedForNonCeo ||
                          (primaryCeo && r !== 'CEO') ||
                          (r === 'CEO' && currentUser.role !== 'CEO');
                        return (
                          <button
                            key={r}
                            type="button"
                            disabled={disabled}
                            onClick={() => applyRoleTemplate(user, r)}
                            className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              effRole === r
                                ? 'bg-[#D4AF37] text-[#0F172A]'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {r === 'VIEWER' ? 'VIEWER' : r}
                          </button>
                        );
                      })}
                    </div>

                    {currentUser.role === 'CEO' &&
                      user.id !== currentUser.id &&
                      user.is_active &&
                      onPreviewAsUser && (
                        <button
                          type="button"
                          onClick={() => onPreviewAsUser(user.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                          <span>معاينة صفحاته</span>
                        </button>
                      )}

                    {!primaryCeo && !lockedForNonCeo && (
                      <button
                        type="button"
                        disabled={savingId === user.id}
                        onClick={() => handleToggleActive(user)}
                        className={`px-3 py-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          user.is_active
                            ? 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-500 hover:text-rose-500'
                            : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {user.is_active ? 'إيقاف الحساب' : 'تفعيل الحساب'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Per-Person Allowed Pages Checkboxes */}
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>الصفحات التي يراها {user.display_name} بعد تسجيل الدخول:</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {ALL_PAGE_DEFINITIONS.map((page) => {
                      const blockedForRole = isPageBlockedForRole(page.key, effRole);
                      const checked = effPages.includes(page.key) && !blockedForRole;
                      const isLockedPage =
                        lockedForNonCeo ||
                        (primaryCeo && page.key === 'permissions') ||
                        blockedForRole;
                      return (
                        <button
                          key={page.key}
                          type="button"
                          disabled={isLockedPage}
                          onClick={() => toggleUserPage(user, page.key)}
                          title={
                            blockedForRole
                              ? effRole === 'VIEWER'
                                ? 'حساب المشاهد (Viewer) مخصص لعرض الوحدات فقط'
                                : 'صفحة التحليلات الإدارية مخصصة للأدمن والمدير التنفيذي فقط'
                              : undefined
                          }
                          className={`text-right p-3 rounded-lg border transition-colors flex items-start gap-2.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            checked
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A]/60 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded mt-0.5 flex items-center justify-center shrink-0 border ${
                              checked
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-400 dark:border-slate-600'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-bold truncate">
                              {page.label_ar}
                            </span>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                              {blockedForRole
                                ? effRole === 'VIEWER'
                                  ? 'مقفول للمشاهد — عرض الوحدات فقط'
                                  : 'مقفول للسيلز — للأدمن والمدير التنفيذي فقط'
                                : page.description_ar}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Password Reset & Save Row */}
                {!lockedForNonCeo && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    {onSendPasswordReset ? (
                      <button
                        type="button"
                        disabled={resettingEmail === user.email}
                        onClick={async () => {
                          setResettingEmail(user.email);
                          try {
                            await onSendPasswordReset(user.email);
                          } finally {
                            setResettingEmail(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-xs font-bold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>
                          {resettingEmail === user.email
                            ? 'جاري الإرسال...'
                            : 'إرسال رابط تعيين كلمة مرور'}
                        </span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        تسجيل الدخول بالبريد وكلمة المرور
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={!dirty || savingId === user.id}
                      onClick={() => handleSaveUser(user)}
                      className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
                        dirty
                          ? 'bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A]'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {dirty ? (
                        <Save className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {savingId === user.id
                          ? 'جاري الحفظ...'
                          : dirty
                            ? 'حفظ تعديلات الصلاحيات'
                            : 'محفوظ'}
                      </span>
                    </button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Add New Team Member Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => setAddOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-[#1E293B]/60">
              <div className="flex items-center gap-2.5">
                <UserPlus className="w-5 h-5 text-[#D4AF37]" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    إضافة عضو جديد بحساب الشركة (Google)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    سيدخل العضو مباشرة بحساب Google هذا ويرى الصفحات المحددة له فقط
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    الاسم الكامل *
                  </label>
                  <div className="relative">
                    <UserCheck className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="مثال: Farah Hammam"
                      className="w-full pr-9 pl-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    بريد Google الخاص بالعضو *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      dir="ltr"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="member@gmail.com"
                      className="w-full pr-9 pl-3 py-2.5 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    كلمة المرور المبدئية (6 أحرف+)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="password"
                      minLength={6}
                      dir="ltr"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="اختياري أو 6 أحرف+"
                      className="w-full pr-9 pl-3 py-2.5 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    المستوى الوظيفي (4 مستويات) *
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => {
                      const role = e.target.value as UserRole;
                      setNewRole(role);
                      setNewPages([...ROLE_DEFAULT_PAGES[role]]);
                      setNewTitle(ROLE_LABELS_AR[role]);
                    }}
                    className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                  >
                    <option value="SALES">Sales — فريق المبيعات</option>
                    <option value="VIEWER">Viewer — مشاهد وحدات فقط (عميل / ضيف)</option>
                    <option value="ADMIN">Admin — مدير عمليات</option>
                    {currentUser.role === 'CEO' && <option value="CEO">CEO — مدير تنفيذي</option>}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    المسمى الوظيفي
                  </label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>

              {newRole !== 'VIEWER' && (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    رابط فورم تسجيل الداتا الخاص به (Google Form Responder Link — اختياري)
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={newResponderUrl}
                    onChange={(e) => setNewResponderUrl(e.target.value)}
                    placeholder="https://docs.google.com/forms/d/e/.../viewform"
                    className="w-full px-3 py-2.5 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1E293B] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              )}

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  اختر الصفحات التي سيراها هذا المستخدم:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ALL_PAGE_DEFINITIONS.map((page) => {
                    const blockedForRole = isPageBlockedForRole(page.key, newRole);
                    const checked = newPages.includes(page.key) && !blockedForRole;
                    return (
                      <button
                        key={page.key}
                        type="button"
                        disabled={blockedForRole}
                        onClick={() => {
                          if (blockedForRole) return;
                          setNewPages((prev) => {
                            if (prev.includes(page.key)) {
                              const next = prev.filter((p) => p !== page.key);
                              return next.length ? next : prev;
                            }
                            return [...prev, page.key];
                          });
                        }}
                        className={`text-right p-2.5 rounded-lg border text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                          checked
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-slate-900 dark:text-white'
                            : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                            checked
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-slate-400 dark:border-slate-600'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span className="truncate">
                          {page.label_ar}
                          {blockedForRole
                            ? newRole === 'VIEWER'
                              ? ' (للفريق فقط)'
                              : ' (أدمن فقط)'
                            : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold disabled:opacity-60 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{creating ? 'جاري الحفظ...' : 'تفعيل الحساب وحفظ الصلاحيات'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
