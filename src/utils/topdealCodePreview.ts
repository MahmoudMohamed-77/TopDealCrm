import type {
  FinishingType,
  LocationCategory,
  OrientationType,
  SalesRangeAllocation,
} from '../types.js';

export const TOPDEAL_WHATSAPP_BOT_DISPLAY = '+201099517779';
export const TOPDEAL_WHATSAPP_BOT_WA = '201099517779';

/**
 * Number part of a unit code as the sheets write it: block + sequence for sequences below 1000
 * (100000 + 674 → 100674), and block digits followed by the sequence from 1000 up
 * (100000, 1152 → 1001152) — e.g. FA1001152 in M.Ismail's range.
 */
export function topDealCodeNumber(baseBlock: number, sequenceNumber: number): string {
  return sequenceNumber >= 1000
    ? `${Math.floor(baseBlock / 1000)}${sequenceNumber}`
    : String(baseBlock + sequenceNumber);
}

export function computeTopDealCodePreview(params: {
  locationCategory: LocationCategory;
  unitType: string;
  finishing: FinishingType;
  orientation: OrientationType;
  sequenceNumber: number;
}): { code: string; baseFormula: string } {
  const isFinished = params.finishing === 'متشطب';
  const isBack = params.orientation === 'خلفي';
  const type = params.unitType;

  let prefix = '';
  let baseBlock = 100000;

  if (type === 'فيلا مستقلة' || type === 'تاون هاوس') {
    prefix = isFinished ? 'VF' : 'V';
    baseBlock = 100000;
  } else if (type === 'عمارة كاملة') {
    prefix = 'P';
    baseBlock = 100000;
  } else if (type === 'أرض') {
    prefix = 'G';
    baseBlock = 100000;
  } else if (type === 'تجاري') {
    prefix = isFinished ? 'COF' : 'CO';
    baseBlock = 100000;
  } else if (params.locationCategory === 'إسكان') {
    prefix = isFinished ? 'FH' : 'H';
    baseBlock = 100000;
  } else if (type === 'دوبلكس') {
    if (params.locationCategory === 'كمبوند') {
      prefix = isFinished ? 'FDK' : 'DK';
      baseBlock = 400000;
    } else if (params.locationCategory === 'أحياء') {
      prefix = isFinished ? 'DFA' : 'DA';
      baseBlock = isBack ? 600000 : 500000;
    } else {
      prefix = isFinished ? 'DF' : 'D';
      baseBlock = isBack ? 800000 : 700000;
    }
  } else if (params.locationCategory === 'كمبوند') {
    prefix = isFinished ? 'KF' : 'K';
    baseBlock = 300000;
  } else if (params.locationCategory === 'أحياء') {
    prefix = isFinished ? 'FA' : 'A';
    baseBlock = isBack ? 200000 : 100000;
  } else {
    prefix = isFinished ? 'F' : '';
    baseBlock = isBack ? 200000 : 100000;
  }

  return {
    code: `${prefix}${topDealCodeNumber(baseBlock, params.sequenceNumber)}`,
    baseFormula: `${prefix}${baseBlock}`,
  };
}

export function computeNextSalesSequence(
  allocation: Pick<SalesRangeAllocation, 'range_start' | 'range_end' | 'used_slots'> | undefined,
  existingUnits: ReadonlyArray<{ code: string }> = []
): number {
  if (!allocation) {
    return 801 + (existingUnits.length % 40);
  }

  let maxSeqInRange = allocation.range_start - 1;
  for (const unit of existingUnits) {
    const match = (unit.code || '').trim().match(/(\d+)$/);
    if (!match) continue;
    const rawNum = Number.parseInt(match[1], 10);
    if (!Number.isFinite(rawNum)) continue;
    const seq = rawNum >= 100000 ? rawNum % 100000 : rawNum;
    if (seq >= allocation.range_start && seq <= allocation.range_end && seq > maxSeqInRange) {
      maxSeqInRange = seq;
    }
  }

  const slotCandidate = allocation.range_start + Math.max(0, allocation.used_slots);
  const unitCandidate = maxSeqInRange >= allocation.range_start ? maxSeqInRange + 1 : allocation.range_start;
  return Math.min(allocation.range_end, Math.max(allocation.range_start, slotCandidate, unitCandidate));
}

export interface WhatsAppTemplateInput {
  code: string;
  salesName: string;
  rangeLabel?: string;
  locationCategory: LocationCategory;
  unitType: string;
  finishing: FinishingType;
  orientation: OrientationType;
  district: string;
  areaSqm: string;
  rooms: string;
  bathrooms: string;
  floor: string;
  priceEgp: string;
  driveUrl?: string;
  notes?: string;
  ownerName?: string;
  ownerPhone?: string;
  linkedFormUrl?: string;
}

export function buildWhatsAppStandardTemplate(input: WhatsAppTemplateInput): string {
  const numericPrice = Number(input.priceEgp);
  const formattedPrice =
    Number.isFinite(numericPrice) && numericPrice > 0
      ? numericPrice >= 1_000_000
        ? `${(numericPrice / 1_000_000).toFixed(numericPrice % 1_000_000 === 0 ? 0 : 2)}M EGP`
        : `${numericPrice.toLocaleString('en-US')} EGP`
      : input.priceEgp.trim() || '—';

  const lines = [
    `🏡 ${input.unitType} للبيع | ${input.district}`,
    `🔹 ${input.locationCategory} • ${input.finishing} • ${input.orientation} • المساحة: ${input.areaSqm || '—'}م²`,
    `🛏️ ${input.rooms || '3'} غرف • ${input.bathrooms || '2'} حمام • ${input.floor || 'الدور الثاني'}`,
    `🆔 Code: ${input.code} | 💰 Price: ${formattedPrice}`,
    `👤 Sales: ${input.salesName}${input.rangeLabel ? ` (${input.rangeLabel})` : ''}`,
    // Filled by the rep before sending; the bot writes them to the sheet ("؟" = not filled).
    `🙋 المالك: ${input.ownerName?.trim() || '؟'}`,
    `📞 رقم المالك: ${input.ownerPhone?.trim() || '؟'}`,
    `⚙️ مياه: ؟ • كهرباء: ؟ • غاز: ؟ • اسانسير: ؟ • جراج: ؟ • توكيل: ؟`,
  ];

  if (input.notes?.trim()) {
    lines.push(`📝 التفاصيل: ${input.notes.trim()}`);
  }

  if (input.driveUrl?.trim()) {
    lines.push(`📸 Photos & Videos:\n${input.driveUrl.trim()}`);
  } else {
    lines.push(`📸 Photos & Videos:\n[أرفق الصور أو لينك جوجل درايف هنا]`);
  }

  if (input.linkedFormUrl?.trim()) {
    lines.push(`🔗 Form Sync:\n${input.linkedFormUrl.trim()}`);
  }

  return lines.join('\n');
}

export function buildWhatsAppBotUrl(message: string): string {
  return `https://wa.me/${TOPDEAL_WHATSAPP_BOT_WA}?text=${encodeURIComponent(message)}`;
}

