/**
 * Monthly points (later paid as a cash bonus). Each item is counted on its own:
 * a rep earns an item's points only in a month where he reached its minimum ("satisfied").
 * Visible to the admin, the CEO (Emad) and the sales manager (Seif El-Din) only.
 */
export type PointsMetric = 'data' | 'visits' | 'clients';

export interface PointsRule {
  key: PointsMetric;
  label: string;
  /** minimum in the month before any point counts */
  threshold: number;
  /** points per unit */
  points: number;
}

export const POINTS_RULES: PointsRule[] = [
  { key: 'data', label: 'الداتا', threshold: 10, points: 10 },
  { key: 'visits', label: 'المعاينات', threshold: 15, points: 15 },
  { key: 'clients', label: 'العملاء', threshold: 100, points: 10 },
];

/**
 * Once the minimum is reached:
 *  - 'all'   → every unit counts (20 visits × 15 = 300)
 *  - 'above' → only the units above the minimum count ((20 − 15) × 15 = 75)
 */
export const POINTS_MODE: 'all' | 'above' = 'all';

/** Bonus in EGP for each point. Only earned points count — an item below its minimum gives 0 points, so 0 EGP. */
export const EGP_PER_POINT = 1;

export interface PointsLine {
  rule: PointsRule;
  value: number;
  satisfied: boolean;
  points: number;
}

export function computePoints(values: Record<PointsMetric, number>): { lines: PointsLine[]; total: number } {
  const lines = POINTS_RULES.map((rule) => {
    const value = Math.max(0, Math.floor(values[rule.key] || 0));
    const satisfied = value >= rule.threshold;
    const units = !satisfied ? 0 : POINTS_MODE === 'all' ? value : value - rule.threshold;
    return { rule, value, satisfied, points: units * rule.points };
  });
  return { lines, total: lines.reduce((s, l) => s + l.points, 0) };
}
