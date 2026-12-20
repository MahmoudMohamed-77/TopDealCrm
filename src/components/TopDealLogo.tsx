export function TopDealLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3 shrink-0 select-none">
      <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#F9F5F2] border border-[#C6A664]/45 shadow-xs flex items-center justify-center shrink-0 p-1">
        <img
          src="/logo-top-deal-mark.png"
          alt="Top Deal Investments"
          width={36}
          height={36}
          className="w-full h-full object-contain"
        />
      </div>
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            TOP DEAL <span className="text-[#B89552] dark:text-[#D4AF37]">INVESTMENTS</span>
          </div>
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            توب ديل للاستثمار العقاري
          </div>
        </div>
      )}
    </div>
  );
}
