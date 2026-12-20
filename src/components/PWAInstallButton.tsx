import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  Share,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
}

function getInstallShareUrl(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin;
}

interface InstallGuideModalProps {
  open: boolean;
  onClose: () => void;
  canPromptNatively: boolean;
  isIOS: boolean;
  isInAppBrowser: boolean;
  onPromptInstall: () => Promise<boolean>;
}

function InstallGuideModal({
  open,
  onClose,
  canPromptNatively,
  isIOS,
  isInAppBrowser,
  onPromptInstall,
}: InstallGuideModalProps) {
  const [platformTab, setPlatformTab] = useState<'android' | 'ios'>(isIOS ? 'ios' : 'android');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const appUrl = getInstallShareUrl();
  const whatsappText = encodeURIComponent(
    `تطبيق توب ديل للاستثمار العقاري (Top Deal Hub):\nافتح الرابط في Chrome للأندرويد أو Safari للآيفون واضغط "تثبيت التطبيق":\n${appUrl}`
  );
  const whatsappHref = `https://wa.me/?text=${whatsappText}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Top Deal Hub — تطبيق توب ديل',
          text: 'افتح الرابط على Chrome أو Safari لتثبيت تطبيق توب ديل على موبايلك:',
          url: appUrl,
        });
        return;
      } catch {
        // User cancelled native share; ignore
      }
    }
    await handleCopy();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0 bg-slate-50/80 dark:bg-[#1E293B]/60">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-[#1E293B]/60 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#F9F5F2] border border-[#C6A664]/45 flex items-center justify-center shrink-0">
              <img
                src="/pwa-192x192.png"
                alt="Top Deal Investments"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h2
                id="pwa-install-guide-title"
                className="text-sm font-extrabold text-slate-900 dark:text-white"
              >
                تثبيت تطبيق Top Deal على الموبايل
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                يعمل كتطبيق مستقل على Android و iPhone بدون متصفح
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {isInAppBrowser && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-800 dark:text-amber-200 font-semibold leading-relaxed">
              أنت تفتح الرابط من داخل متصفح واتساب أو فيسبوك. لتثبيت التطبيق على الشاشة الرئيسية:
              اضغط قائمة النقاط (⋮) أو زر المتصفح واختر{' '}
              <strong>الفتح في Chrome</strong> (للأندرويد) أو <strong>Open in Safari</strong>{' '}
              (للآيفون).
            </div>
          )}

          {canPromptNatively && (
            <button
              type="button"
              onClick={async () => {
                const accepted = await onPromptInstall();
                if (accepted) onClose();
              }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>تثبيت التطبيق الآن بضغطة واحدة</span>
            </button>
          )}

          {/* Platform selector */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#1E293B] border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setPlatformTab('android')}
              className={`min-h-[38px] rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                platformTab === 'android'
                  ? 'bg-[#D4AF37] text-[#0F172A]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Android (أندرويد)
            </button>
            <button
              type="button"
              onClick={() => setPlatformTab('ios')}
              className={`min-h-[38px] rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                platformTab === 'ios'
                  ? 'bg-[#D4AF37] text-[#0F172A]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              iPhone / iPad (آيفون)
            </button>
          </div>

          {platformTab === 'android' ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1E293B]/60 p-3.5 space-y-2.5">
              <p className="font-extrabold text-slate-900 dark:text-white">
                خطوات التثبيت على هواتف Android (عبر Google Chrome):
              </p>
              <ol className="space-y-2">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    افتح رابط التطبيق في متصفح <strong className="text-slate-900 dark:text-white">Google Chrome</strong> (وليس داخل واتساب مباشرة).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    اضغط قائمة النقاط الثلاث{' '}
                    <MoreVertical className="w-3.5 h-3.5 inline text-[#D4AF37]" /> أعلى يسار/يمين
                    المتصفح.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    اختر <strong className="text-slate-900 dark:text-white">تثبيت التطبيق (Install app)</strong> أو{' '}
                    <strong className="text-slate-900 dark:text-white">الإضافة إلى الشاشة الرئيسية</strong> — سينزل كتطبيق مستقل بأيقونة Top Deal.
                  </span>
                </li>
              </ol>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1E293B]/60 p-3.5 space-y-2.5">
              <p className="font-extrabold text-slate-900 dark:text-white">
                خطوات التثبيت على هواتف iPhone / iPad (عبر Safari):
              </p>
              <ol className="space-y-2">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    افتح الرابط في متصفح <strong className="text-slate-900 dark:text-white">Safari</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    اضغط زر المشاركة <Share className="w-3.5 h-3.5 inline text-[#D4AF37] mx-0.5" /> في أسفل المتصفح.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    اختر <strong className="text-slate-900 dark:text-white">إضافة إلى الشاشة الرئيسية</strong>{' '}
                    <PlusSquare className="w-3.5 h-3.5 inline text-[#D4AF37] mx-0.5" /> ثم{' '}
                    <strong className="text-slate-900 dark:text-white">إضافة (Add)</strong>.
                  </span>
                </li>
              </ol>
            </div>
          )}

          {/* Share / Copy App Link for Team Phones */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B]/40 p-3 space-y-2.5">
            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              إرسال رابط تثبيت التطبيق لهواتف الفريق:
            </div>
            <div
              dir="ltr"
              className="px-2.5 py-2 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 text-[11px] font-mono-tabular text-slate-600 dark:text-slate-300 truncate"
            >
              {appUrl}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:border-[#D4AF37] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-[#D4AF37]" />}
                <span>{copied ? 'تم النسخ' : 'نسخ الرابط'}</span>
              </button>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>إرسال على واتساب</span>
              </a>
            </div>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-bold cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>مشاركة سريعة عبر الموبايل</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer transition-colors"
          >
            فهمت
          </button>
        </div>
      </div>
    </div>
  );
}

export function PWAInstallButton({ compact = false, fullWidth = false }: PWAInstallButtonProps) {
  const { canPromptNatively, isInstalled, isIOS, isInAppBrowser, promptInstall } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Auto-hide once running as an installed standalone mobile app
  if (isInstalled) return null;

  const handleClick = async () => {
    if (canPromptNatively) {
      const ok = await promptInstall();
      if (ok) return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="تثبيت تطبيق توب ديل على الموبايل"
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl lg:rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/12 hover:bg-[#D4AF37]/22 text-[#9c7d1d] dark:text-[#E5C158] font-bold transition-colors cursor-pointer whitespace-nowrap min-h-[38px] lg:min-h-[36px] ${
          compact ? 'px-2.5 py-1.5 text-[11px] sm:text-xs' : 'px-3 py-2 text-xs'
        } ${fullWidth ? 'w-full' : ''}`}
      >
        {canPromptNatively ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{compact ? 'تثبيت' : 'تثبيت التطبيق'}</span>
      </button>

      <InstallGuideModal
        open={showGuideModal}
        onClose={() => setShowGuideModal(false)}
        canPromptNatively={canPromptNatively}
        isIOS={isIOS}
        isInAppBrowser={isInAppBrowser}
        onPromptInstall={promptInstall}
      />
    </>
  );
}

export function MobileInstallBanner() {
  const { canPromptNatively, isInstalled, isIOS, isAndroid, isInAppBrowser, promptInstall } =
    usePWAInstall();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('topdeal_mobile_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem('topdeal_mobile_banner_dismissed', '1');
    } catch {
      // Ignore storage restrictions
    }
  };

  const handleAction = async () => {
    if (canPromptNatively) {
      const ok = await promptInstall();
      if (ok) return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <div className="lg:hidden border-b border-[#D4AF37]/30 bg-[#D4AF37]/10">
        <div className="max-w-[1360px] mx-auto px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span className="text-[11px] font-bold text-slate-800 dark:text-amber-100 truncate">
              {isIOS
                ? 'أضف Top Deal للشاشة الرئيسية على الآيفون'
                : isAndroid
                  ? 'ثبّت تطبيق Top Deal مباشرة على هاتفك الأندرويد'
                  : 'استخدم Top Deal كتطبيق موبايل على أندرويد أو آيفون'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleAction}
              className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
            >
              {canPromptNatively ? 'تثبيت الآن' : 'طريقة التثبيت'}
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="إخفاء الشريط"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <InstallGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        canPromptNatively={canPromptNatively}
        isIOS={isIOS}
        isInAppBrowser={isInAppBrowser}
        onPromptInstall={promptInstall}
      />
    </>
  );
}
