import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Search,
  User,
  XCircle,
} from 'lucide-react';
import { PRESENTATION_EMPLOYEES_DIRECTORY } from '../data/topdealDefaults';
import {
  TEAM_LABELS_AR,
  type CreatePresentationBookingPayload,
  type DemoUserProfile,
  type PresentationBooking,
  type PresentationBookingStatus,
  type PropertyUnit,
} from '../types';

interface PresentationBookingTabProps {
  currentUser: DemoUserProfile;
  teamUsers: DemoUserProfile[];
  bookings: PresentationBooking[];
  units: PropertyUnit[];
  loading: boolean;
  onCreateBooking: (payload: CreatePresentationBookingPayload) => Promise<PresentationBooking | void>;
  onUpdateBookingStatus: (bookingId: string, status: PresentationBookingStatus) => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
  /** bookings come from the presentation Google Sheet: status = uploaded to Drive or not (no manual تمت/إلغاء) */
  sheetMode?: boolean;
}

const WEEKDAYS_SAT_FIRST = [
  'السبت',
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
];

const ARABIC_MONTH_NAMES = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const QUICK_CAIRO_SLOTS = ['11:00', '13:00', '15:00', '17:00', '19:00', '21:00'];

function getTodayCairoKey(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const m = parts.find((p) => p.type === 'month')?.value || '12';
    const d = parts.find((p) => p.type === 'day')?.value || '16';
    return `${y}-${m}-${d}`;
  } catch {
    return '2026-12-16';
  }
}

function formatDateKeyArabic(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dateObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const weekday = new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    timeZone: 'Africa/Cairo',
  }).format(dateObj);
  const monthName = ARABIC_MONTH_NAMES[m - 1] || '';
  return `${weekday}، ${d} ${monthName} ${y}`;
}

function formatTime12hAr(time24: string): string {
  if (!time24 || !time24.includes(':')) return '—';
  const [hhRaw, mmRaw] = time24.split(':').map(Number);
  if (!Number.isFinite(hhRaw) || !Number.isFinite(mmRaw)) return time24;
  const suffix = hhRaw >= 12 ? 'م' : 'ص';
  const h12 = hhRaw % 12 === 0 ? 12 : hhRaw % 12;
  return `${String(h12).padStart(2, '0')}:${String(mmRaw).padStart(2, '0')} ${suffix}`;
}

function buildBookingCalendarUrl(booking: {
  date_key: string;
  time_slot: string;
  unit_code: string;
  employee_name: string;
  client_name?: string;
  notes?: string;
}): string {
  const cleanDate = booking.date_key.replace(/-/g, '');
  const [hh, mm] = booking.time_slot.split(':').map(Number);
  const startH = String(hh || 12).padStart(2, '0');
  const startM = String(mm || 0).padStart(2, '0');
  const endHourNum = ((hh || 12) + 1) % 24;
  const endH = String(endHourNum).padStart(2, '0');
  const startIso = `${cleanDate}T${startH}${startM}00`;
  const endIso = `${cleanDate}T${endH}${startM}00`;
  const title = `برزنتيشن توب ديل — ${booking.unit_code}${
    booking.client_name ? ` (${booking.client_name})` : ''
  }`;
  const details = `الموظف: ${booking.employee_name}\nكود الوحدة: ${booking.unit_code}\nالتوقيت: القاهرة\n${
    booking.notes || ''
  }`.trim();
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${startIso}/${endIso}`,
    ctz: 'Africa/Cairo',
    details,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

const STATUS_BADGE: Record<PresentationBookingStatus, { label: string; cls: string }> = {
  CONFIRMED: {
    label: 'مؤكد',
    cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  COMPLETED: {
    label: 'تم البرزنتيشن',
    cls: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  CANCELLED: {
    label: 'ملغي',
    cls: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  },
};

export function PresentationBookingTab({
  currentUser,
  teamUsers,
  bookings,
  units,
  loading,
  onCreateBooking,
  onUpdateBookingStatus,
  onToast,
  sheetMode = false,
}: PresentationBookingTabProps) {
  const todayKey = useMemo(() => getTodayCairoKey(), []);
  const [initY, initM] = todayKey.split('-').map(Number);

  const [calYear, setCalYear] = useState(initY || 2026);
  const [calMonth, setCalMonth] = useState(initM || 12);
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [timeSlot, setTimeSlot] = useState('');
  const [unitCode, setUnitCode] = useState('');
  const [clientName, setClientName] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastCreated, setLastCreated] = useState<PresentationBooking | null>(null);

  // Schedule filters
  const [dateScope, setDateScope] = useState<'ALL' | 'SELECTED_DAY'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PresentationBookingStatus>('ALL');
  const [employeeFilter, setEmployeeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const badgeFor = (b: PresentationBooking) => {
    if (!sheetMode) return STATUS_BADGE[b.status];
    if (b.status === 'COMPLETED') return { ...STATUS_BADGE.COMPLETED, label: 'تم البرزنتيشن (اترفع)' };
    if (b.date_key < todayKey) return { label: 'Missing', cls: STATUS_BADGE.CANCELLED.cls };
    return STATUS_BADGE.CONFIRMED;
  };

  const isManagerOrAdmin =
    currentUser.role === 'CEO' ||
    currentUser.role === 'ADMIN' ||
    currentUser.org_role === 'SALES_MANAGER';

  const mappedEmployee =
    PRESENTATION_EMPLOYEES_DIRECTORY[currentUser.email.trim().toLowerCase()];
  const bookingDisplayName = mappedEmployee?.name || currentUser.display_name;

  // Build calendar cells (Saturday = column 0 .. Friday = column 6)
  const calendarCells = useMemo(() => {
    const firstDayUtc = new Date(Date.UTC(calYear, calMonth - 1, 1, 12, 0, 0));
    const jsDay = firstDayUtc.getUTCDay(); // 0=Sun..6=Sat
    const satFirstOffset = (jsDay + 1) % 7; // Sat=0, Sun=1..Fri=6
    const daysInMonth = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();

    const cells: Array<{ day: number | null; dateKey: string | null }> = [];
    for (let i = 0; i < satFirstOffset; i++) {
      cells.push({ day: null, dateKey: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${calYear}-${String(calMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, dateKey });
    }
    return cells;
  }, [calYear, calMonth]);

  const activeBookingsByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of bookings) {
      if (b.status === 'CANCELLED') continue;
      map.set(b.date_key, (map.get(b.date_key) || 0) + 1);
    }
    return map;
  }, [bookings]);

  const matchedUnit = useMemo(() => {
    const normalized = unitCode.trim().toUpperCase();
    if (!normalized) return null;
    return units.find((u) => u.code.trim().toUpperCase() === normalized) || null;
  }, [unitCode, units]);

  const slotConflict = useMemo(() => {
    const codeClean = unitCode.trim().toUpperCase();
    if (!selectedDateKey || !timeSlot || !codeClean) return null;
    return (
      bookings.find(
        (b) =>
          b.status === 'CONFIRMED' &&
          b.date_key === selectedDateKey &&
          b.time_slot === timeSlot &&
          b.unit_code.trim().toUpperCase() === codeClean
      ) || null
    );
  }, [bookings, selectedDateKey, timeSlot, unitCode]);

  const sameSlotTimeCount = useMemo(() => {
    if (!selectedDateKey || !timeSlot) return 0;
    return bookings.filter(
      (b) => b.status === 'CONFIRMED' && b.date_key === selectedDateKey && b.time_slot === timeSlot
    ).length;
  }, [bookings, selectedDateKey, timeSlot]);

  const canSubmit = Boolean(selectedDateKey && timeSlot && unitCode.trim().length >= 2);

  const handlePrevMonth = () => {
    if (calMonth === 1) {
      setCalMonth(12);
      setCalYear((y) => y - 1);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 12) {
      setCalMonth(1);
      setCalYear((y) => y + 1);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDateKey) {
      onToast('اختر اليوم من تقويم المواعيد أولاً', 'error');
      return;
    }
    if (!timeSlot) {
      onToast('اختر الساعة والدقيقة بتوقيت القاهرة', 'error');
      return;
    }
    const cleanCode = unitCode.trim().toUpperCase();
    if (cleanCode.length < 2) {
      onToast('كود الوحدة مطلوب لتأكيد حجز البرزنتيشن', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const created = await onCreateBooking({
        date_key: selectedDateKey,
        time_slot: timeSlot,
        unit_code: cleanCode,
        client_name: clientName.trim() || undefined,
        notes: notes.trim(),
      });
      if (created) {
        setLastCreated(created);
      }
      setUnitCode('');
      setClientName('');
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  };

  const visibleBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings.filter((b) => {
      if (!isManagerOrAdmin) {
        const isMine = b.employee_email.toLowerCase() === currentUser.email.toLowerCase();
        const isMyTeam =
          currentUser.org_role === 'TEAM_LEADER' && b.team_id === currentUser.team_id;
        if (!isMine && !isMyTeam) return false;
      }
      if (dateScope === 'SELECTED_DAY' && b.date_key !== selectedDateKey) return false;
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      if (employeeFilter !== 'ALL' && b.employee_email.toLowerCase() !== employeeFilter) {
        return false;
      }
      if (q) {
        const hay = `${b.unit_code} ${b.employee_name} ${b.client_name || ''} ${b.notes} ${b.booking_code}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    bookings,
    isManagerOrAdmin,
    currentUser.email,
    currentUser.org_role,
    currentUser.team_id,
    dateScope,
    selectedDateKey,
    statusFilter,
    employeeFilter,
    searchQuery,
  ]);

  const kpis = useMemo(() => {
    const todayConfirmed = bookings.filter(
      (b) => b.date_key === todayKey && b.status === 'CONFIRMED'
    ).length;
    const totalConfirmed = bookings.filter((b) => b.status === 'CONFIRMED').length;
    const myBookings = bookings.filter(
      (b) =>
        b.employee_email.toLowerCase() === currentUser.email.toLowerCase() &&
        b.status !== 'CANCELLED'
    ).length;
    const completed = bookings.filter((b) => b.status === 'COMPLETED').length;
    return { todayConfirmed, totalConfirmed, myBookings, completed };
  }, [bookings, todayKey, currentUser.email]);

  const employeeFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of teamUsers) {
      if (u.role === 'VIEWER') continue;
      map.set(u.email.toLowerCase(), u.display_name);
    }
    for (const b of bookings) {
      const em = b.employee_email.toLowerCase();
      if (!map.has(em)) map.set(em, b.employee_name);
    }
    return Array.from(map.entries()).map(([email, name]) => ({ email, name }));
  }, [teamUsers, bookings]);

  return (
    <div className="space-y-6">
      {/* Header & KPI Strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-[#D4AF37] mb-1">
            تنظيم مواعيد المكتب والمعاينات · بتوقيت القاهرة (Africa/Cairo)
          </p>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            حجز البرزنتيشن والمواعيد
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            اختار اليوم من التقويم والساعة بتوقيت القاهرة واكتب كود الوحدة المطلوبة لتأكيد الحجز.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              مواعيد اليوم
            </div>
            <div className="text-lg font-extrabold font-mono-tabular text-slate-900 dark:text-white">
              {kpis.todayConfirmed}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              مؤكدة قادمة
            </div>
            <div className="text-lg font-extrabold font-mono-tabular text-emerald-600 dark:text-emerald-400">
              {kpis.totalConfirmed}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              حجوزاتي
            </div>
            <div className="text-lg font-extrabold font-mono-tabular text-[#9c7d1d] dark:text-[#D4AF37]">
              {kpis.myBookings}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              تم تنفيذها
            </div>
            <div className="text-lg font-extrabold font-mono-tabular text-sky-600 dark:text-sky-400">
              {kpis.completed}
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Banner after Booking */}
      {lastCreated && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm space-y-0.5">
              <div className="font-extrabold text-slate-900 dark:text-white">
                تم تأكيد حجز البرزنتيشن ({lastCreated.booking_code}) للوحدة {lastCreated.unit_code}
              </div>
              <div className="text-slate-600 dark:text-slate-300">
                {formatDateKeyArabic(lastCreated.date_key)} · الساعة{' '}
                <span className="font-mono-tabular font-bold">{lastCreated.time_slot}</span> بتوقيت القاهرة
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={buildBookingCalendarUrl(lastCreated)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>إضافة لـ Google Calendar</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={() => setLastCreated(null)}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              إخفاء
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Booking Builder (RTL: Calendar on Right, Time & Summary on Left) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Calendar Card (Right in RTL) */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4 sm:p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                تقويم المواعيد
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                اختار اليوم من التقويم
              </p>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#D4AF37]/15 text-[#9c7d1d] dark:text-[#D4AF37]">
              اليوم: {todayKey}
            </span>
          </div>

          {/* Month Navigation */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="الشهر السابق"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              {ARABIC_MONTH_NAMES[calMonth - 1]} <span className="font-mono-tabular">{calYear}</span>
            </div>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="الشهر التالي"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-700 dark:text-slate-200 hover:border-[#D4AF37] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center">
            {WEEKDAYS_SAT_FIRST.map((dayName) => (
              <div
                key={dayName}
                className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 py-1"
              >
                {dayName}
              </div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {calendarCells.map((cell, idx) => {
              if (!cell.day || !cell.dateKey) {
                return <div key={`empty_${idx}`} className="min-h-[48px] sm:min-h-[54px]" />;
              }
              const isPast = cell.dateKey < todayKey;
              const isSelected = cell.dateKey === selectedDateKey;
              const isToday = cell.dateKey === todayKey;
              const dayBookingsCount = activeBookingsByDay.get(cell.dateKey) || 0;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  disabled={isPast}
                  onClick={() => setSelectedDateKey(cell.dateKey!)}
                  className={`relative min-h-[48px] sm:min-h-[54px] rounded-xl flex flex-col items-center justify-center font-mono-tabular text-sm font-bold transition-all border cursor-pointer disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-[#0F172A] dark:bg-[#D4AF37] text-white dark:text-[#0F172A] border-[#0F172A] dark:border-[#D4AF37] shadow-md scale-[1.02]'
                      : isPast
                        ? 'bg-slate-100/80 dark:bg-[#0F172A]/40 text-slate-400 dark:text-slate-600 border-transparent'
                        : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-500/20'
                  }`}
                >
                  <span>{cell.day}</span>
                  {dayBookingsCount > 0 && (
                    <span
                      className={`mt-0.5 px-1.5 rounded-full text-[10px] leading-tight font-extrabold ${
                        isSelected
                          ? 'bg-[#D4AF37] dark:bg-[#0F172A] text-[#0F172A] dark:text-[#D4AF37]'
                          : 'bg-emerald-600 text-white'
                      }`}
                    >
                      {dayBookingsCount}
                    </span>
                  )}
                  {isToday && !isSelected && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] absolute top-1.5 left-1.5" />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Time Picker & Summary Form (Left in RTL) */}
        <form
          onSubmit={handleConfirmBooking}
          className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4 sm:p-6 shadow-xs space-y-4"
        >
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              اختار الساعة
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              بتوقيت القاهرة • اختار الساعة والدقيقة
            </p>
          </div>

          {/* Cairo Time Picker */}
          <div className="space-y-2">
            <div className="relative">
              <Clock className="w-4 h-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="time"
                required
                aria-label="اختار الساعة بتوقيت القاهرة"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                dir="ltr"
                className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 rounded-xl border border-[#D4AF37]/60 bg-slate-50 dark:bg-[#0F172A] text-sm font-mono-tabular font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            {/* Quick Tap Cairo Time Slots for Mobile */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CAIRO_SLOTS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setTimeSlot(slot)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular font-bold border cursor-pointer transition-colors ${
                    timeSlot === slot
                      ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0F172A]'
                      : 'bg-slate-50 dark:bg-[#0F172A] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#D4AF37]'
                  }`}
                >
                  {slot}
                </button>
              ))}
            </div>
          </div>

          {/* Booking Summary Card (ملخص الحجز) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F172A]/80 p-4 space-y-2">
            <div className="text-sm font-extrabold text-slate-900 dark:text-white">
              ملخص الحجز
            </div>
            <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">الموظف:</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {bookingDisplayName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">التاريخ:</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {formatDateKeyArabic(selectedDateKey)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">الساعة:</span>
                <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                  {timeSlot ? `${timeSlot} (${formatTime12hAr(timeSlot)})` : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">التوقيت:</span>
                <span className="font-bold text-slate-900 dark:text-white">القاهرة</span>
              </div>
            </div>
          </div>

          {/* Required Unit Code */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-slate-800 dark:text-slate-200">
              كود الوحدة اللي هتنزل عليها (مطلوب)
            </label>
            <input
              type="text"
              required
              list="topdeal-booking-unit-codes"
              value={unitCode}
              onChange={(e) => setUnitCode(e.target.value.toUpperCase())}
              placeholder="FDK400501"
              dir="ltr"
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-sm font-mono-tabular font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
            <datalist id="topdeal-booking-unit-codes">
              {units.slice(0, 50).map((u) => (
                <option key={u.code} value={u.code}>
                  {u.code} — {u.district} ({u.area_sqm}م²)
                </option>
              ))}
            </datalist>
            {matchedUnit && (
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {matchedUnit.district} · {matchedUnit.area_sqm}م² · {matchedUnit.finishing}
                </span>
              </div>
            )}
          </div>

          {/* Optional Client Name */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              اسم العميل (اختياري)
            </label>
            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="مثال: أ. محمد عبدالرحمن"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          {/* Optional Notes */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-slate-800 dark:text-slate-200">
              ملاحظات (اختياري)
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="اكتب أي تفاصيل إضافية"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          {/* Conflict / Slot Occupancy Warning */}
          {slotConflict && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 font-bold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                تنبيه تعارض: الكود {slotConflict.unit_code} محجوز بالفعل يوم {slotConflict.date_key} الساعة{' '}
                {slotConflict.time_slot} بواسطة {slotConflict.employee_name}.
              </span>
            </div>
          )}
          {!slotConflict && sameSlotTimeCount > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 flex items-center gap-2 text-[11px] text-amber-800 dark:text-amber-200 font-bold">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                يوجد {sameSlotTimeCount} موعد برزنتيشن آخر في نفس الساعة ({timeSlot}) بتاريخ {selectedDateKey}.
              </span>
            </div>
          )}

          {/* Confirm CTA */}
          <button
            type="submit"
            disabled={!canSubmit || submitting}
            className={`w-full min-h-[48px] rounded-xl text-sm font-extrabold transition-colors cursor-pointer disabled:cursor-not-allowed ${
              canSubmit && !submitting
                ? 'bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F172A]'
                : 'bg-slate-400/70 dark:bg-slate-700 text-white dark:text-slate-400'
            }`}
          >
            {submitting ? 'جاري تأكيد الحجز...' : 'تأكيد حجز الموعد'}
          </button>
        </form>
      </div>

      {/* Bookings Schedule Table / Mobile Cards */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              {isManagerOrAdmin
                ? `جدول حجوزات البرزنتيشن لجميع الفريق (${visibleBookings.length})`
                : `مواعيد البرزنتيشن المحجوزة (${visibleBookings.length})`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              متابعة فورية لمواعيد البرزنتيشن بتوقيت القاهرة وحالات التنفيذ
            </p>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDateScope('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  dateScope === 'ALL'
                    ? 'bg-slate-900 dark:bg-[#D4AF37] text-white dark:text-[#0F172A]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                كل الأيام
              </button>
              <button
                type="button"
                onClick={() => setDateScope('SELECTED_DAY')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  dateScope === 'SELECTED_DAY'
                    ? 'bg-slate-900 dark:bg-[#D4AF37] text-white dark:text-[#0F172A]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                يوم {selectedDateKey}
              </button>
            </div>

            {(['ALL', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                  statusFilter === st
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#9c7d1d] dark:text-[#D4AF37]'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {st === 'ALL' ? 'الكل' : STATUS_BADGE[st].label}
              </button>
            ))}

            {isManagerOrAdmin && (
              <select
                aria-label="تصفية حسب الموظف"
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">كل الموظفين</option>
                {employeeFilterOptions.map((emp) => (
                  <option key={emp.email} value={emp.email}>
                    {emp.name}
                  </option>
                ))}
              </select>
            )}

            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بكود الوحدة أو الموظف..."
                className="w-full pr-8 pl-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-20 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : visibleBookings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            لا توجد حجوزات برزنتيشن مطابقة للفلتر الحالي.
          </div>
        ) : (
          <>
            {/* Mobile Cards (< md) */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {visibleBookings.map((b) => {
                const badge = badgeFor(b);
                const canModify =
                  isManagerOrAdmin ||
                  b.employee_email.toLowerCase() === currentUser.email.toLowerCase();
                return (
                  <article
                    key={b.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A]/60 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-mono-tabular text-sm font-extrabold text-[#9c7d1d] dark:text-[#D4AF37]"
                        dir="ltr"
                      >
                        {b.unit_code}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-200 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-bold">
                        <User className="w-3.5 h-3.5 text-[#D4AF37]" />
                        {b.employee_name}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono-tabular">
                        {b.date_key}
                        {b.time_slot ? ` · ${b.time_slot}` : ''}
                      </span>
                    </div>
                    {b.client_name && (
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        العميل: <strong>{b.client_name}</strong>
                      </div>
                    )}
                    {b.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {b.notes}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <a
                        href={buildBookingCalendarUrl(b)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        <Calendar className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>التقويم</span>
                      </a>
                      {!sheetMode && canModify && b.status === 'CONFIRMED' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onUpdateBookingStatus(b.id, 'COMPLETED')}
                            className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>تمت</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateBookingStatus(b.id, 'CANCELLED')}
                            className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 text-xs font-bold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>إلغاء</span>
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3 font-bold">التاريخ والساعة (القاهرة)</th>
                    <th className="py-2.5 px-3 font-bold">كود الوحدة</th>
                    <th className="py-2.5 px-3 font-bold">الموظف</th>
                    <th className="py-2.5 px-3 font-bold">الفريق</th>
                    <th className="py-2.5 px-3 font-bold">العميل / الملاحظات</th>
                    <th className="py-2.5 px-3 font-bold">الحالة</th>
                    <th className="py-2.5 px-3 font-bold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleBookings.map((b) => {
                    const badge = badgeFor(b);
                    const canModify =
                      isManagerOrAdmin ||
                      b.employee_email.toLowerCase() === currentUser.email.toLowerCase();
                    return (
                      <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-[#0F172A]/40">
                        <td className="py-3 px-3 font-mono-tabular whitespace-nowrap">
                          <div className="font-bold text-slate-900 dark:text-white">{b.date_key}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {b.time_slot ? `${b.time_slot} (${formatTime12hAr(b.time_slot)})` : '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono-tabular font-extrabold text-[#9c7d1d] dark:text-[#D4AF37]" dir="ltr">
                          {b.unit_code}
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                          {b.employee_name}
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                          {TEAM_LABELS_AR[b.team_id]}
                        </td>
                        <td className="py-3 px-3 max-w-xs">
                          {b.client_name && (
                            <div className="font-bold text-slate-800 dark:text-slate-200">
                              {b.client_name}
                            </div>
                          )}
                          <div className="text-slate-500 dark:text-slate-400 truncate">
                            {b.notes || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5">
                            <a
                              href={buildBookingCalendarUrl(b)}
                              target="_blank"
                              rel="noreferrer"
                              title="إضافة إلى Google Calendar"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#D4AF37] font-bold text-slate-700 dark:text-slate-200"
                            >
                              <Calendar className="w-3.5 h-3.5 text-[#D4AF37]" />
                            </a>
                            {!sheetMode && canModify && b.status === 'CONFIRMED' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onUpdateBookingStatus(b.id, 'COMPLETED')}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                                >
                                  تمت
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onUpdateBookingStatus(b.id, 'CANCELLED')}
                                  className="px-2.5 py-1.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 font-bold cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
