import { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { MobileInstallBanner, PWAInstallButton } from './PWAInstallButton';
import { TopDealLogo } from './TopDealLogo';

interface LoginScreenProps {
  darkMode: boolean;
  onToggleDark: () => void;
  onEmailSignIn: (payload: { email: string; password: string }) => Promise<void>;
  onEmailRegister: (payload: { email: string; password: string }) => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  unauthorizedAccount?: { email: string; displayName: string } | null;
  onSignOutUnauthorized?: () => Promise<void>;
  onEnterPreview?: () => void;
}

export function LoginScreen({
  darkMode,
  onToggleDark,
  onEmailSignIn,
  onEmailRegister,
  onPasswordReset,
  onGoogleSignIn,
  unauthorizedAccount,
  onSignOutUnauthorized,
  onEnterPreview,
}: LoginScreenProps) {
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const isUnauthorizedDomainError = Boolean(
    error && (error.includes('Authorized Domains') || error.includes('unauthorized-domain'))
  );
  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

  const handleCopyDomain = async () => {
    if (!currentHost) return;
    try {
      await navigator.clipboard.writeText(currentHost);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2200);
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError('يرجى إدخال البريد الإلكتروني.');
      return;
    }

    if (mode === 'REGISTER') {
      if (password.length < 6) {
        setError('يرجى إدخال كلمة مرور لا تقل عن 6 أحرف.');
        return;
      }
      if (password !== confirmPassword) {
        setError('كلمتا المرور غير متطابقتين.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'REGISTER') {
        await onEmailRegister({ email: trimmedEmail, password });
      } else {
        await onEmailSignIn({ email: trimmedEmail, password });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetClick = async () => {
    setError(null);
    setInfoMessage(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError('أدخل بريدك الإلكتروني أولاً ثم اضغط "نسيت كلمة المرور؟".');
      return;
    }
    setSubmitting(true);
    try {
      await onPasswordReset(trimmedEmail);
      setInfoMessage(`تم إرسال رابط إعادة تعيين كلمة المرور إلى ${trimmedEmail}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال رابط إعادة التعيين.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleClick = async () => {
    setError(null);
    setInfoMessage(null);
    setGoogleSubmitting(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر حساب Google. حاول مرة أخرى.'
      );
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Minimal Header */}
      <header className="px-6 py-4 flex items-center justify-between max-w-5xl w-full mx-auto gap-3">
        <TopDealLogo />
        <div className="flex items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي'}
            className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] text-slate-700 dark:text-[#D4AF37] hover:border-[#D4AF37] transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <MobileInstallBanner />

      {/* Main Centered Login Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-7 sm:p-9 shadow-sm">
          {unauthorizedAccount ? (
            <div className="space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400">
                <ShieldAlert className="w-4 h-4" />
                <span>بانتظار تفعيل الصلاحيات من الإدارة</span>
              </div>

              <div>
                <h1 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  الحساب غير مضاف بعد إلى فريق توب ديل
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
                  تم تسجيل دخولك بنجاح، ولكن هذا البريد غير مدرج في قائمة الصلاحيات النشطة لدى
                  الإدارة.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] p-4 space-y-1">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {unauthorizedAccount.displayName}
                </div>
                <div
                  className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400"
                  dir="ltr"
                >
                  {unauthorizedAccount.email}
                </div>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                اطلب من المدير التنفيذي أو الأدمن إضافة هذا البريد في صفحة{' '}
                <strong className="text-slate-800 dark:text-slate-200">المستخدمين والصلاحيات</strong>{' '}
                وتحديد الصفحات المسموحة لك.
              </p>

              <button
                type="button"
                onClick={onSignOutUnauthorized}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-slate-800 dark:text-white text-sm font-bold transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>تسجيل الدخول بحساب آخر</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-bold text-[#9c7d1d] dark:text-[#D4AF37] mb-2">
                  <ShieldCheck className="w-4 h-4" />
                  <span>تسجيل الدخول الآمن بالبريد الإلكتروني وكلمة المرور</span>
                </div>
                <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  مرحباً بك في Top Deal Hub
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  {mode === 'LOGIN'
                    ? 'أدخل بريدك الإلكتروني وكلمة المرور للوصول إلى حسابك في بوابة توب ديل.'
                    : 'للمرة الأولى فقط: اختر كلمة مرور لبريدك المسجّل لدى إدارة توب ديل.'}
                </p>
              </div>

              {/* Mode Switcher: Login vs First-Time Activation */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setMode('LOGIN');
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                    mode === 'LOGIN'
                      ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#D4AF37] shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  تسجيل الدخول
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('REGISTER');
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                    mode === 'REGISTER'
                      ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-[#D4AF37] shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  تفعيل حساب لأول مرة
                </button>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-700 dark:text-rose-300 leading-relaxed space-y-2.5">
                  {isUnauthorizedDomainError ? (
                    <>
                      <div>
                        هذا النطاق غير مضاف بعد في{' '}
                        <span dir="ltr" className="inline-block font-mono-tabular">
                          Firebase Authorized Domains
                        </span>
                        . أضفه من إعدادات مشروع{' '}
                        <span dir="ltr" className="inline-block font-mono-tabular">
                          {firebaseConfig.projectId}
                        </span>{' '}
                        ثم حاول تسجيل الدخول عبر Google مرة أخرى.
                      </div>
                      {currentHost && (
                        <div className="flex flex-wrap items-center gap-2">
                          <code
                            dir="ltr"
                            className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#0F172A] border border-rose-500/30 text-[11px] font-mono-tabular text-slate-900 dark:text-slate-100 break-all"
                          >
                            {currentHost}
                          </code>
                          <button
                            type="button"
                            onClick={handleCopyDomain}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            {copiedDomain ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span>تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>نسخ النطاق</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <a
                          href={firebaseAuthSettingsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>فتح إعدادات Firebase Auth</span>
                        </a>
                        <span className="text-[11px] font-medium text-rose-700/90 dark:text-rose-200/90">
                          أو استخدم البريد وكلمة المرور بالأعلى.
                        </span>
                      </div>
                    </>
                  ) : (
                    error
                  )}
                </div>
              )}

              {infoMessage && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-700 dark:text-emerald-300 leading-relaxed">
                  {infoMessage}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-email"
                    className="text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    البريد الإلكتروني
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@gmail.com"
                      className="w-full pr-10 pl-4 py-3 text-sm font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="login-password"
                      className="text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      {mode === 'REGISTER' ? 'اختر كلمة المرور' : 'كلمة المرور'}
                    </label>
                    {mode === 'LOGIN' && (
                      <button
                        type="button"
                        onClick={handleResetClick}
                        className="text-[11px] font-bold text-[#9c7d1d] dark:text-[#D4AF37] hover:underline cursor-pointer"
                      >
                        نسيت كلمة المرور؟
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      dir="ltr"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pr-10 pl-11 py-3 text-sm font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'REGISTER' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="confirm-password"
                      className="text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      تأكيد كلمة المرور
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        dir="ltr"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pr-10 pl-4 py-3 text-sm font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || googleSubmitting}
                  className="w-full py-3.5 px-5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-sm font-extrabold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? 'جاري التحقق...'
                    : mode === 'REGISTER'
                      ? 'تفعيل الحساب والدخول'
                      : 'تسجيل الدخول'}
                </button>
              </form>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                </div>
                <div className="relative flex justify-center text-[11px]">
                  <span className="bg-white dark:bg-[#1E293B] px-3 text-slate-400 font-semibold">
                    أو الدخول السريع
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting || googleSubmitting}
                onClick={handleGoogleClick}
                className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:border-[#D4AF37] text-slate-800 dark:text-slate-100 text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{googleSubmitting ? 'جاري التحقق...' : 'Sign in with Google'}</span>
              </button>

              {onEnterPreview && (
                <button
                  type="button"
                  onClick={onEnterPreview}
                  className="w-full py-2.5 px-4 rounded-xl border border-dashed border-[#D4AF37]/60 bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] text-xs font-extrabold transition-colors cursor-pointer"
                >
                  فتح المعاينة المباشرة بدون تسجيل دخول
                </button>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
