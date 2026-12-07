import type { PropertyUnit } from '../types';

export function formatEgp(amount: number): string {
  return `${new Intl.NumberFormat('en-US').format(Math.round(amount))} ج.م`;
}

export function formatMillionsEgp(amount: number): string {
  const millions = amount / 1_000_000;
  return `${millions.toFixed(1)} مليون ج.م`;
}

export function formatArabicDateTime(iso: string): string {
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return iso;
  }
}

export function buildWhatsAppUnitPitch(unit: PropertyUnit): string {
  const utilitiesList: string[] = [];
  if (unit.utilities.electricity) utilitiesList.push('كهرباء');
  if (unit.utilities.water) utilitiesList.push('مياه');
  if (unit.utilities.gas) utilitiesList.push('غاز طبيعي');
  if (unit.utilities.elevator) utilitiesList.push('أسانسير');
  if (unit.utilities.garage) utilitiesList.push('جراج خاص');

  const paymentLine =
    unit.installment_years > 0
      ? `المقدم: ${formatEgp(unit.down_payment_egp)} | المتبقي تقسيط على ${unit.installment_years} سنوات`
      : 'نظام الدفع: كاش واستلام فوري';

  return [
    `✨ *عرض عقاري من توب ديل للاستثمار العقاري — مدينة الشروق*`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `🏷️ *كود الوحدة:* ${unit.code}`,
    `📍 *الموقع:* ${unit.district}`,
    `🏠 *النوع والتشطيب:* ${unit.unit_type} — ${unit.finishing}`,
    `📐 *المساحة:* ${unit.area_sqm} م² | *الدور:* ${unit.floor}`,
    `🛏️ *التقسيم:* ${unit.rooms} غرف نوم + ${unit.bathrooms} حمام`,
    `💰 *السعر الإجمالي:* ${formatEgp(unit.price_egp)}`,
    `💳 ${paymentLine}`,
    utilitiesList.length ? `✅ *المرافق:* ${utilitiesList.join(' • ')}` : '',
    `📝 *التفاصيل:* ${unit.public_notes}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `لحجز معاينة في مدينة الشروق تواصل معنا الآن — Top Deal Investments`,
  ]
    .filter(Boolean)
    .join('\n');
}
