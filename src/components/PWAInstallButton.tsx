import { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
}

export function PWAInstallButton({ compact = false, fullWidth = false }: PWAInstallButtonProps) {
  const { canPromptNatively, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Auto-hide once running as an installed standalone mobile app
  if (isInstalled) return null;

  const handleClick = async () => {
    if (canPromptNatively) {
      await promptInstall();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="تثبيت تطبيق توب ديل على الموبايل"
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/12 hover:bg-[#D4AF37]/22 text-[#9c7d1d] dark:text-[#E5C158] font-bold transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-2.5 py-2 text-xs' : 'px-3 py-2 text-xs'
        } ${fullWidth ? 'w-full' : ''}`}
      >
        {canPromptNatively ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className={compact ? 'hidden sm:inline' : ''}>تثبيت التطبيق</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => setShowGuideModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-[#1E293B]/60">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#0F172A] border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4 text-[#D4AF37]" />
                </div>
                <div>
                  <h2
                    id="pwa-install-guide-title"
                    className="text-sm font-extrabold text-slate-900 dark:text-white"
                  >
                    تثبيت تطبيق Top Deal على هاتفك
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    يعمل كتطبيق موبايل مستقل بدون متصفح
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="إغلاق"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isIOS ? (
                <div className="space-y-3">
                  <p className="font-bold text-slate-900 dark:text-white">
                    لتثبيت التطبيق على iPhone / iPad (Safari):
                  </p>
                  <ol className="space-y-2.5">
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                        1
                      </span>
                      <span>
                        اضغط على زر المشاركة <Share className="w-3.5 h-3.5 inline text-[#D4AF37] mx-0.5" /> في أسفل متصفح Safari.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                        2
                      </span>
                      <span>
                        اختر <strong className="text-slate-900 dark:text-white">إضافة إلى الشاشة الرئيسية</strong>{' '}
                        <PlusSquare className="w-3.5 h-3.5 inline text-[#D4AF37] mx-0.5" /> (Add to Home Screen).
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                        3
                      </span>
                      <span>
                        اضغط <strong className="text-slate-900 dark:text-white">إضافة (Add)</strong> — ستظهر أيقونة Top Deal مباشرة على شاشة هاتفك.
                      </span>
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="font-bold text-slate-900 dark:text-white">
                    لتثبيت التطبيق على Android (Chrome) أو الكمبيوتر:
                  </p>
                  <ol className="space-y-2.5">
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                        1
                      </span>
                      <span>افتح قائمة المتصفح (النقاط الثلاث ⋮ في الأعلى) أو أيقونة التثبيت بشريط العنوان.</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[#D4AF37]/20 text-[#9c7d1d] dark:text-[#D4AF37] font-mono-tabular font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                        2
                      </span>
                      <span>
                        اختر <strong className="text-slate-900 dark:text-white">تثبيت التطبيق</strong> (Install App / Add to Home Screen).
                      </span>
                    </li>
                  </ol>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="w-full py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A] text-xs font-extrabold cursor-pointer transition-colors"
              >
                فهمت
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
