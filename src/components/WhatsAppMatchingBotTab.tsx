import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Building2,
  Check,
  Copy,
  ExternalLink,
  Eye,
  Loader2,
  MessageCircle,
  Send,
  Settings2,
  SlidersHorizontal,
} from 'lucide-react';
import { topDealApi } from '../api';
import {
  EL_SHOROUK_DISTRICTS,
  type AiMatchCandidateUnit,
  type MatchPriorityWeights,
  type PropertyUnit,
  type WhatsAppMatchBotResponse,
} from '../types';
import { formatEgp } from '../utils/format';
import { DriveImage } from './DriveImage';

interface WhatsAppMatchingBotTabProps {
  units: PropertyUnit[];
  onSelectUnit: (unit: PropertyUnit) => void;
  onToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

interface BotChatTurn {
  id: string;
  requestText: string;
  weightsSnapshot: { price_pct: number; location_pct: number; rooms_pct: number };
  response: WhatsAppMatchBotResponse;
  timestamp: string;
}

const MATCH_BOT_PHONE_STORAGE_KEY = 'topdeal_matching_bot_phone_v1';

const WEIGHT_PRESETS: Array<{ label: string; weights: MatchPriorityWeights }> = [
  { label: 'متوازن (40/35/25)', weights: { price: 40, location: 35, rooms: 25 } },
  { label: 'أولوية السعر (60%)', weights: { price: 60, location: 25, rooms: 15 } },
  { label: 'أولوية الموقع (55%)', weights: { price: 30, location: 55, rooms: 15 } },
  { label: 'أولوية الغرف (50%)', weights: { price: 25, location: 25, rooms: 50 } },
];

const QUICK_PROMPTS = [
  'شقة متشطبة في كمبوند البروج أو سوديك 3 غرف بسعر 6 مليون',
  'شقة في الحي السابع أو الثامن 3 غرف حدود 4.5 مليون',
  'دوبلكس أو فيلا بحديقة في الشروق 4 غرف حدود 11 مليون',
];

function toCompactUnit(unit: PropertyUnit): AiMatchCandidateUnit {
  return {
    id: unit.id,
    code: unit.code,
    title: unit.title,
    unit_type: unit.unit_type,
    location_category: unit.location_category,
    district: unit.district,
    finishing: unit.finishing,
    status: unit.status,
    area_sqm: unit.area_sqm,
    floor: unit.floor,
    rooms: unit.rooms,
    bathrooms: unit.bathrooms,
    price_egp: unit.price_egp,
    down_payment_egp: unit.down_payment_egp,
    installment_years: unit.installment_years,
    is_featured: unit.is_featured,
    public_notes: unit.public_notes || '',
  };
}

function normalizeWeightsPct(w: MatchPriorityWeights) {
  const p = Math.max(0, w.price);
  const l = Math.max(0, w.location);
  const r = Math.max(0, w.rooms);
  const sum = p + l + r;
  if (sum <= 0) return { price_pct: 40, location_pct: 35, rooms_pct: 25 };
  const price_pct = Math.round((p / sum) * 100);
  const location_pct = Math.round((l / sum) * 100);
  const rooms_pct = Math.max(0, 100 - price_pct - location_pct);
  return { price_pct, location_pct, rooms_pct };
}

export function WhatsAppMatchingBotTab({
  units,
  onSelectUnit,
  onToast,
}: WhatsAppMatchingBotTabProps) {
  const [weights, setWeights] = useState<MatchPriorityWeights>({
    price: 40,
    location: 35,
    rooms: 25,
  });
  const [messageInput, setMessageInput] = useState('');
  const [budgetMInput, setBudgetMInput] = useState('');
  const [districtInput, setDistrictInput] = useState('');
  const [roomsInput, setRoomsInput] = useState('');
  const [typeInput, setTypeInput] = useState('');
  const [finishingInput, setFinishingInput] = useState('');
  const [areaInput, setAreaInput] = useState('');
  const [bathsInput, setBathsInput] = useState('');
  const [showStructured, setShowStructured] = useState(false);

  const [showBotConfig, setShowBotConfig] = useState(false);
  const [matchingBotPhone, setMatchingBotPhone] = useState<string>(() => {
    try {
      return localStorage.getItem(MATCH_BOT_PHONE_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [turns, setTurns] = useState<BotChatTurn[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const normWeights = useMemo(() => normalizeWeightsPct(weights), [weights]);

  // Real district / type names from the inventory (sorted by how many units each has).
  const districtOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of units) {
      const d = String(u.district || '').trim();
      if (d) counts.set(d, (counts.get(d) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => d);
  }, [units]);
  const typeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const u of units) if (u.unit_type) set.add(String(u.unit_type).trim());
    return [...set];
  }, [units]);

  const unitById = useMemo(() => {
    const map = new Map<number, PropertyUnit>();
    for (const u of units) map.set(u.id, u);
    return map;
  }, [units]);

  const unitByCode = useMemo(() => {
    const map = new Map<string, PropertyUnit>();
    for (const u of units) map.set(u.code.trim().toUpperCase(), u);
    return map;
  }, [units]);

  const webhookUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/api/whatsapp/webhook';
    return `${window.location.origin}/api/whatsapp/webhook`;
  }, []);

  const handleSaveBotPhone = (val: string) => {
    setMatchingBotPhone(val);
    try {
      localStorage.setItem(MATCH_BOT_PHONE_STORAGE_KEY, val);
    } catch {
      // Ignore storage errors
    }
  };

  const handleCopyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      onToast(`تم نسخ ${label}`, 'success');
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      onToast('تعذر النسخ التلقائي', 'error');
    }
  };

  const handleSendToBot = async (overrideMessage?: string) => {
    const text = (overrideMessage ?? messageInput).trim();
    const hasStructured =
      Boolean(budgetMInput.trim()) ||
      Boolean(districtInput) ||
      Boolean(roomsInput.trim()) ||
      Boolean(typeInput) ||
      Boolean(finishingInput) ||
      Boolean(areaInput.trim()) ||
      Boolean(bathsInput.trim());

    if (text.length < 2 && !hasStructured) {
      setErrorMsg('اكتب مواصفات الطلب (السعر أو المنطقة أو عدد الغرف) قبل الإرسال للبوت.');
      return;
    }

    const composedText =
      text ||
      [
        typeInput || '',
        districtInput ? `المنطقة: ${districtInput}` : '',
        finishingInput || '',
        budgetMInput ? `السعر: ${budgetMInput} مليون` : '',
        areaInput ? `${areaInput} متر` : '',
        roomsInput ? `${roomsInput} غرف` : '',
        bathsInput ? `${bathsInput} حمام` : '',
      ]
        .filter(Boolean)
        .join(' · ');

    setSending(true);
    setErrorMsg(null);
    try {
      const response = await topDealApi.runWhatsAppMatchBot({
        message: composedText,
        budget_egp: budgetMInput.trim()
          ? Math.round(Number(budgetMInput) * 1_000_000)
          : undefined,
        district: districtInput || undefined,
        rooms: roomsInput.trim() ? Number(roomsInput) : undefined,
        unit_type: typeInput || undefined,
        finishing: finishingInput || undefined,
        area_sqm: areaInput.trim() ? Number(areaInput) : undefined,
        bathrooms: bathsInput.trim() ? Number(bathsInput) : undefined,
        weights,
        units: units.map(toCompactUnit),
        use_ai: true,
      });

      const now = new Date();
      const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;

      setTurns((prev) => [
        ...prev,
        {
          id: `turn_${Date.now()}`,
          requestText: composedText,
          weightsSnapshot: response.normalized_weights,
          response,
          timestamp: timeLabel,
        },
      ]);

      if (!overrideMessage) {
        setMessageInput('');
      }
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر الاتصال ببوت المطابقة.');
    } finally {
      setSending(false);
    }
  };

  const whatsappForwardHref = useMemo(() => {
    const body = [
      messageInput.trim() || 'طلب مطابقة وحدة في الشروق',
      districtInput ? `الموقع: ${districtInput}` : '',
      budgetMInput ? `الميزانية: ${budgetMInput} مليون` : '',
      roomsInput ? `عدد الغرف: ${roomsInput}` : '',
      typeInput ? `النوع: ${typeInput}` : '',
      finishingInput ? `التشطيب: ${finishingInput}` : '',
      areaInput ? `المساحة: ${areaInput} متر` : '',
      bathsInput ? `الحمامات: ${bathsInput}` : '',
      `#سعر:${normWeights.price_pct} #موقع:${normWeights.location_pct} #غرف:${normWeights.rooms_pct}`,
    ]
      .filter(Boolean)
      .join('\n');

    const cleanDigits = matchingBotPhone.replace(/\D/g, '');
    const waNumber = cleanDigits
      ? cleanDigits.startsWith('2')
        ? cleanDigits
        : `2${cleanDigits}`
      : '';

    return waNumber
      ? `https://wa.me/${waNumber}?text=${encodeURIComponent(body)}`
      : `https://wa.me/?text=${encodeURIComponent(body)}`;
  }, [messageInput, districtInput, budgetMInput, roomsInput, typeInput, finishingInput, areaInput, bathsInput, normWeights, matchingBotPhone]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Bot className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>بوت واتساب المطابقة الذكية</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            بوت واتساب تاني مخصص لمطابقة الطلبات من قاعدة البيانات (
            <span className="font-mono-tabular font-bold">{units.length}</span> وحدة) بأولوية
            السعر والموقع وعدد الغرف
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowBotConfig((v) => !v)}
          className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 ${
            showBotConfig
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 hover:border-emerald-500'
          }`}
        >
          <Settings2 className="w-4 h-4" />
          <span>ربط رقم واتساب والـ Webhook</span>
        </button>
      </div>

      {/* 2nd WhatsApp Bot Connection Drawer */}
      {showBotConfig && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                رقم بوت واتساب المطابقة التاني (اختياري لفتح الشات مباشرة)
              </label>
              <input
                type="tel"
                dir="ltr"
                value={matchingBotPhone}
                onChange={(e) => handleSaveBotPhone(e.target.value)}
                placeholder="+2010xxxxxxxx"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                رابط Webhook لربط واتساب التاني بقاعدة البيانات مباشرة
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  dir="ltr"
                  value={webhookUrl}
                  className="flex-1 min-h-[44px] px-3 py-2 text-xs font-mono-tabular rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-700 dark:text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => handleCopyText('webhook', webhookUrl, 'رابط Webhook')}
                  className="min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copiedId === 'webhook' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>نسخ</span>
                </button>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            يدعم الرابط رسائل Meta WhatsApp Cloud API و Twilio و Evolution/n8n/Make، ويمكن إرسال
            الأوزان داخل رسالة الواتساب مباشرة مثل:{' '}
            <span dir="ltr" className="font-mono-tabular font-bold">
              #سعر:50 #موقع:30 #غرف:20
            </span>
          </p>
        </div>
      )}

      {/* Priority Weights Panel */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
            أوزان الأولوية للمطابقة (Weight Priority)
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {WEIGHT_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setWeights(preset.weights)}
                className="px-2.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] hover:border-[#D4AF37] text-[11px] font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* Price Weight */}
          <div className="rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/70 dark:border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-800 dark:text-slate-100">أولوية السعر (أو قريب)</span>
              <span className="font-mono-tabular text-emerald-600 dark:text-emerald-400">
                {normWeights.price_pct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={weights.price}
              aria-label="وزن أولوية السعر"
              onChange={(e) => setWeights((prev) => ({ ...prev, price: Number(e.target.value) }))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          </div>

          {/* Location Weight */}
          <div className="rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/70 dark:border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-800 dark:text-slate-100">أولوية الموقع (أو مجاور)</span>
              <span className="font-mono-tabular text-sky-600 dark:text-sky-400">
                {normWeights.location_pct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={weights.location}
              aria-label="وزن أولوية الموقع"
              onChange={(e) =>
                setWeights((prev) => ({ ...prev, location: Number(e.target.value) }))
              }
              className="w-full accent-sky-600 cursor-pointer"
            />
          </div>

          {/* Rooms Weight */}
          <div className="rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/70 dark:border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-800 dark:text-slate-100">أولوية عدد الغرف</span>
              <span className="font-mono-tabular text-[#9c7d1d] dark:text-[#D4AF37]">
                {normWeights.rooms_pct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={weights.rooms}
              aria-label="وزن أولوية عدد الغرف"
              onChange={(e) => setWeights((prev) => ({ ...prev, rooms: Number(e.target.value) }))}
              className="w-full accent-[#D4AF37] cursor-pointer"
            />
          </div>
        </div>
      </section>

      {/* WhatsApp Bot Chat Area */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#1E293B]">
        {/* WhatsApp-style Header Strip */}
        <div className="px-4 py-3 bg-[#075E54] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold truncate">
                بوت مطابقة الطلبات — Top Deal Database
              </div>
              <div className="text-[11px] text-emerald-100 truncate">
                يبحث في {units.length} وحدة · يرتب حسب السعر ({normWeights.price_pct}%) · الموقع (
                {normWeights.location_pct}%) · الغرف ({normWeights.rooms_pct}%)
              </div>
            </div>
          </div>

          <a
            href={whatsappForwardHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <span>فتح على واتساب</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Chat Canvas */}
        <div className="p-3.5 sm:p-5 bg-[#EFEAE2] dark:bg-[#0B141A] min-h-[260px] max-h-[58vh] overflow-y-auto space-y-4">
          {turns.length === 0 ? (
            <div className="max-w-xl mx-auto rounded-2xl bg-white dark:bg-[#202C33] p-4 shadow-xs space-y-3 text-xs sm:text-sm text-slate-800 dark:text-slate-100">
              <div className="font-extrabold text-emerald-700 dark:text-emerald-400">
                أهلاً بك في بوت مطابقة الطلبات التاني!
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                ابعت مواصفات طلب العميل (السعر، المنطقة، عدد الغرف)، أو اختر أحد الأمثلة السريعة
                بالأسفل، وهيرجعلك بأفضل الوحدات من قاعدة البيانات مرتبة حسب أوزان الأولوية.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      setMessageInput(q);
                      void handleSendToBot(q);
                    }}
                    className="text-right text-[11px] font-bold px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111B21] hover:border-emerald-500 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn) => (
              <div key={turn.id} className="space-y-3">
                {/* Outgoing User Bubble */}
                <div className="flex justify-start">
                  <div className="max-w-[88%] sm:max-w-[75%] rounded-2xl rounded-tr-sm bg-[#D9FDD3] dark:bg-[#005C4B] text-slate-900 dark:text-white px-3.5 py-2.5 shadow-xs space-y-1">
                    <p className="text-xs sm:text-sm font-bold leading-relaxed">
                      {turn.requestText}
                    </p>
                    <div className="text-[10px] text-slate-600 dark:text-emerald-100/80 flex flex-wrap items-center gap-2 font-mono-tabular">
                      <span>{turn.timestamp}</span>
                      <span>·</span>
                      <span>
                        أوزان: سعر {turn.weightsSnapshot.price_pct}% · موقع{' '}
                        {turn.weightsSnapshot.location_pct}% · غرف {turn.weightsSnapshot.rooms_pct}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Incoming Bot Reply Bubble */}
                <div className="flex justify-end">
                  <div className="w-full sm:max-w-[92%] rounded-2xl rounded-tl-sm bg-white dark:bg-[#202C33] text-slate-900 dark:text-slate-100 p-3.5 sm:p-4 shadow-xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                        {turn.response.engine_mode === 'GEMINI_PLUS_WEIGHTED_DB'
                          ? 'بوت المطابقة (Gemini AI + قاعدة البيانات)'
                          : 'بوت المطابقة الوزني (قاعدة البيانات)'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            `reply_${turn.id}`,
                            turn.response.whatsapp_reply_text,
                            'رد الواتساب الكامل'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#111B21] hover:bg-slate-200 dark:hover:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {copiedId === `reply_${turn.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>نسخ رد البوت للواتساب</span>
                      </button>
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>{turn.response.summary_ar}</span>
                    </div>

                    {turn.response.ai_notice && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 rounded-xl px-3 py-2">
                        {turn.response.ai_notice}
                      </div>
                    )}

                    {/* Matched Database Units */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                      {turn.response.matches.map((m) => {
                        const unit =
                          unitById.get(m.unit_id) ||
                          unitByCode.get(m.unit_code.trim().toUpperCase()) ||
                          null;
                        if (!unit) return null;

                        const singleWaText = encodeURIComponent(
                          `*${unit.code}* — ${unit.title}\nالمنطقة: ${unit.district}\nالسعر: ${
                            unit.price_egp > 0 ? formatEgp(unit.price_egp) : 'عند التواصل'
                          }\nالمساحة: ${unit.area_sqm}م² · الغرف: ${unit.rooms} · التشطيب: ${
                            unit.finishing
                          }\nنسبة التطابق: ${m.total_score}%${
                            unit.drive_folder_url ? `\nالصور: ${unit.drive_folder_url}` : ''
                          }`
                        );

                        return (
                          <div
                            key={`${turn.id}_${unit.id}`}
                            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#111B21] p-3 space-y-2.5"
                          >
                            <div className="flex items-start gap-2.5">
                              <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0 flex items-center justify-center">
                                {unit.cover_image_url ? (
                                  <DriveImage
                                    src={unit.cover_image_url}
                                    alt={unit.title}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Building2 className="w-5 h-5 text-slate-400" />
                                )}
                              </div>

                              <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-mono-tabular font-extrabold text-[#9c7d1d] dark:text-[#D4AF37]">
                                      {unit.code} · {unit.status}
                                    </div>
                                    <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                      {unit.title}
                                    </div>
                                  </div>
                                  <div className="text-left shrink-0">
                                    <div className="text-sm font-black font-mono-tabular text-emerald-600 dark:text-emerald-400">
                                      {m.total_score}%
                                    </div>
                                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                      {m.match_tier}
                                    </div>
                                  </div>
                                </div>

                                <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 flex flex-wrap gap-x-1.5">
                                  <span className="font-bold text-slate-900 dark:text-white">
                                    {unit.price_egp > 0
                                      ? formatEgp(unit.price_egp)
                                      : 'السعر عند التواصل'}
                                  </span>
                                  <span>·</span>
                                  <span>{unit.district}</span>
                                  <span>·</span>
                                  <span className="font-mono-tabular">{unit.rooms} غرف</span>
                                  {unit.area_sqm > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono-tabular">{unit.area_sqm}م²</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Score Breakdown by Weight */}
                            <div className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-300 bg-white dark:bg-[#202C33] rounded-lg px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 border border-slate-200/70 dark:border-slate-700/70">
                              <span>سعر: {m.price_score}%</span>
                              <span>موقع: {m.location_score}%</span>
                              <span>غرف: {m.rooms_score}%</span>
                              {m.unit_type_score !== undefined && <span>نوع: {m.unit_type_score}%</span>}
                              {m.finishing_score !== undefined && <span>تشطيب: {m.finishing_score}%</span>}
                              {m.area_score !== undefined && <span>مساحة: {m.area_score}%</span>}
                              {m.bathrooms_score !== undefined && <span>حمامات: {m.bathrooms_score}%</span>}
                            </div>

                            <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                              {m.why_match}
                              {m.tradeoff_note ? ` — (${m.tradeoff_note})` : ''}
                            </p>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => onSelectUnit(unit)}
                                className="min-h-[38px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-[#D4AF37] dark:hover:bg-[#c5a02e] text-white dark:text-[#0F172A] text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>عرض الوحدة</span>
                              </button>

                              <a
                                href={`https://wa.me/?text=${singleWaText}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[38px] px-2.5 rounded-lg bg-[#18C75A] hover:bg-[#14ad4d] text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>ابعتها واتساب</span>
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Optional Quick Criteria Bar + WhatsApp Chat Composer */}
        <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1E293B] space-y-2.5">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowStructured((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer min-h-[32px]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                {showStructured
                  ? 'إخفاء الحقول السريعة'
                  : 'فلاتر: النوع، الموقع، التشطيب، السعر، المساحة، الغرف، الحمامات (اختياري)'}
              </span>
            </button>
          </div>

          {showStructured && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                aria-label="نوع الوحدة"
                value={typeInput}
                onChange={(e) => setTypeInput(e.target.value)}
                className="min-h-[42px] px-3 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">أي نوع</option>
                {typeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                aria-label="التشطيب"
                value={finishingInput}
                onChange={(e) => setFinishingInput(e.target.value)}
                className="min-h-[42px] px-3 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">أي تشطيب</option>
                <option value="متشطب">متشطب</option>
                <option value="نصف تشطيب">نصف تشطيب</option>
              </select>

              <select
                aria-label="الموقع المطلوب"
                value={districtInput}
                onChange={(e) => setDistrictInput(e.target.value)}
                className="min-h-[42px] px-3 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">أي موقع في الشروق</option>
                {(districtOptions.length ? districtOptions : EL_SHOROUK_DISTRICTS).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <input
                type="number"
                step="0.1"
                min={0}
                dir="ltr"
                value={budgetMInput}
                onChange={(e) => setBudgetMInput(e.target.value)}
                placeholder="السعر بالمليون (مثال 5.5)"
                className="min-h-[42px] px-3 text-xs font-mono-tabular font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />

              <input
                type="number"
                min={1}
                max={12}
                dir="ltr"
                value={roomsInput}
                onChange={(e) => setRoomsInput(e.target.value)}
                placeholder="عدد الغرف (مثال 3)"
                className="min-h-[42px] px-3 text-xs font-mono-tabular font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />

              <input
                type="number"
                min={1}
                max={10}
                dir="ltr"
                value={bathsInput}
                onChange={(e) => setBathsInput(e.target.value)}
                placeholder="عدد الحمامات (مثال 2)"
                className="min-h-[42px] px-3 text-xs font-mono-tabular font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />

              <input
                type="number"
                min={30}
                dir="ltr"
                value={areaInput}
                onChange={(e) => setAreaInput(e.target.value)}
                placeholder="المساحة م² (مثال 150)"
                className="min-h-[42px] px-3 text-xs font-mono-tabular font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendToBot();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
              placeholder="اكتب الطلب للبوت (مثال: شقة في البروج 3 غرف حدود 6 مليون)..."
              className="flex-1 min-h-[46px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={sending}
              className="min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-60"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>ابعت للبوت</span>
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
