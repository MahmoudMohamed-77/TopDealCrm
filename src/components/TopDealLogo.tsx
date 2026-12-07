export function TopDealLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3 shrink-0 select-none">
      <svg
        width="38"
        height="38"
        viewBox="0 0 44 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect
          x="1"
          y="1"
          width="42"
          height="42"
          rx="10"
          className="fill-[#D4AF37]/12 stroke-[#D4AF37]/50"
          strokeWidth="1.25"
        />
        <path
          d="M11 32V18.5L22 10L33 18.5V32"
          stroke="#D4AF37"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M17 32V21.5H27V32"
          stroke="#D4AF37"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M22 10V21.5"
          stroke="#D4AF37"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <rect x="20.2" y="25.5" width="3.6" height="6.5" rx="0.8" fill="#D4AF37" />
      </svg>
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            TOP DEAL <span className="text-[#D4AF37]">HUB</span>
          </div>
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            توب ديل للاستثمار العقاري
          </div>
        </div>
      )}
    </div>
  );
}
