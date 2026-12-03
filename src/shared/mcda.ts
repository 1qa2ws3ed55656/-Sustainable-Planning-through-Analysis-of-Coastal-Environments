import type {
  AHPResult,
  ClassificationInterval,
  ClassificationThresholds,
  CriterionCategoryKey,
  SuitabilityClass,
} from './types.ts';

export const CRITERION_CATEGORIES: Array<{
  key: CriterionCategoryKey;
  label_en: string;
  label_ar: string;
  short_en: string;
  short_ar: string;
}> = [
  {
    key: 'terrain',
    label_en: 'Terrain and Topography',
    label_ar: 'التضاريس والطوبوغرافيا',
    short_en: 'Terrain',
    short_ar: 'التضاريس',
  },
  {
    key: 'coastal',
    label_en: 'Coastal Characteristics',
    label_ar: 'الخصائص الساحلية',
    short_en: 'Coastal',
    short_ar: 'الساحل',
  },
  {
    key: 'environmental',
    label_en: 'Environmental Conditions',
    label_ar: 'الظروف البيئية',
    short_en: 'Environment',
    short_ar: 'البيئة',
  },
  {
    key: 'hydrological',
    label_en: 'Hydrological Conditions',
    label_ar: 'الظروف الهيدرولوجية',
    short_en: 'Hydrology',
    short_ar: 'الهيدرولوجيا',
  },
  {
    key: 'transportation',
    label_en: 'Transportation Accessibility',
    label_ar: 'إمكانية الوصول والمواصلات',
    short_en: 'Transport',
    short_ar: 'المواصلات',
  },
  {
    key: 'urban_services',
    label_en: 'Urban and Service Accessibility',
    label_ar: 'العمران والخدمات',
    short_en: 'Services',
    short_ar: 'الخدمات',
  },
  {
    key: 'infrastructure',
    label_en: 'Infrastructure Availability',
    label_ar: 'توافر البنية التحتية',
    short_en: 'Infrastructure',
    short_ar: 'البنية التحتية',
  },
  {
    key: 'legal_ownership',
    label_en: 'Land Ownership and Legal Constraints',
    label_ar: 'الملكية والقيود القانونية',
    short_en: 'Legal',
    short_ar: 'القانونية',
  },
];

export const SUITABILITY_SCALE_LABELS: Record<
  1 | 2 | 3 | 4 | 5,
  { en: string; ar: string; color: string }
> = {
  1: { en: 'Very Low Suitability', ar: 'ملاءمة منخفضة جداً', color: '#EF4444' },
  2: { en: 'Low Suitability', ar: 'ملاءمة منخفضة', color: '#F97316' },
  3: { en: 'Moderate Suitability', ar: 'ملاءمة متوسطة', color: '#F59E0B' },
  4: { en: 'High Suitability', ar: 'ملاءمة عالية', color: '#38BDF8' },
  5: { en: 'Very High Suitability', ar: 'ملاءمة عالية جداً', color: '#22C55E' },
};

export const CLASS_COLORS: Record<SuitabilityClass, string> = {
  highly_suitable: '#22C55E',
  moderately_suitable: '#38BDF8',
  low_suitability: '#F59E0B',
  excluded: '#EF4444',
};

// Saaty Random Consistency Index (RI) for matrix sizes n = 1..15
const SAATY_RI: Record<number, number> = {
  1: 0.0,
  2: 0.0,
  3: 0.58,
  4: 0.9,
  5: 1.12,
  6: 1.24,
  7: 1.32,
  8: 1.41,
  9: 1.45,
  10: 1.49,
  11: 1.51,
  12: 1.48,
  13: 1.56,
  14: 1.57,
  15: 1.59,
};

/**
 * Reclassify a measured numeric value into the 1-5 suitability scale using user-defined intervals.
 * Strictly returns null when value is null/undefined/NaN (missing data != zero).
 */
export function reclassifyValue(
  value: number | null | undefined,
  intervals: ClassificationInterval[]
): number | null {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return null;
  }
  if (!intervals || intervals.length === 0) {
    return null;
  }
  for (const interval of intervals) {
    if (value >= interval.min && value <= interval.max) {
      return interval.score;
    }
  }
  // Clamp gracefully to boundary interval when outside explicit range
  const sorted = [...intervals].sort((a, b) => a.min - b.min);
  if (value < sorted[0].min) return sorted[0].score;
  return sorted[sorted.length - 1].score;
}

/**
 * Normalize weights so that active weights sum to 100.00%
 */
export function normalizeWeights(rawWeights: Record<string, number>): Record<string, number> {
  const entries = Object.entries(rawWeights).filter(([, w]) => Number.isFinite(w) && w > 0);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  const normalized: Record<string, number> = {};
  if (total <= 0) {
    const keys = Object.keys(rawWeights);
    const equal = keys.length > 0 ? 100 / keys.length : 0;
    for (const k of keys) normalized[k] = Number(equal.toFixed(4));
    return normalized;
  }
  for (const [k, w] of Object.entries(rawWeights)) {
    normalized[k] = w > 0 ? Number(((w / total) * 100).toFixed(4)) : 0;
  }
  return normalized;
}

/**
 * Classify a WLC suitability score (1.0 - 5.0) into discrete suitability classes.
 */
export function classifySuitabilityScore(
  score: number | null,
  isExcluded: boolean,
  thresholds: ClassificationThresholds
): SuitabilityClass {
  if (isExcluded || score === null) return 'excluded';
  if (score >= thresholds.highly_suitable_min) return 'highly_suitable';
  if (score >= thresholds.moderately_suitable_min) return 'moderately_suitable';
  return 'low_suitability';
}

/**
 * Analytical Hierarchy Process (AHP) solver using principal eigenvector power iteration.
 */
export function computeAHP(
  categories: CriterionCategoryKey[],
  matrix: number[][]
): AHPResult {
  const n = categories.length;
  if (n === 0 || matrix.length !== n) {
    throw new Error('AHP matrix dimensions must match category count.');
  }

  // Power iteration for principal right eigenvector
  let v = new Array<number>(n).fill(1 / n);
  for (let iter = 0; iter < 60; iter++) {
    const next = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let j = 0; j < n; j++) {
        sum += (matrix[i][j] || 1) * v[j];
      }
      next[i] = sum;
    }
    const norm = next.reduce((acc, x) => acc + x, 0);
    if (norm === 0) break;
    v = next.map((x) => x / norm);
  }

  // Compute lambda_max = average of (A * v)_i / v_i
  let lambdaSum = 0;
  for (let i = 0; i < n; i++) {
    let av = 0;
    for (let j = 0; j < n; j++) {
      av += (matrix[i][j] || 1) * v[j];
    }
    lambdaSum += v[i] > 0 ? av / v[i] : 0;
  }
  const lambdaMax = lambdaSum / n;
  const ci = n > 1 ? Math.max(0, (lambdaMax - n) / (n - 1)) : 0;
  const ri = SAATY_RI[n] ?? 1.49;
  const cr = ri > 0 ? ci / ri : 0;

  const weights = {} as Record<CriterionCategoryKey, number>;
  categories.forEach((cat, idx) => {
    weights[cat] = Number((v[idx] * 100).toFixed(2));
  });

  return {
    categories,
    matrix,
    weights,
    lambda_max: Number(lambdaMax.toFixed(4)),
    ci: Number(ci.toFixed(4)),
    ri,
    cr: Number(cr.toFixed(4)),
    is_consistent: cr < 0.1,
  };
}

/**
 * Convert WGS84 Lat/Lng to UTM Easting/Northing (Zones 35N & 36N cover Egypt).
 */
export function wgs84ToUtm(lat: number, lng: number): {
  zone: number;
  hemisphere: 'N' | 'S';
  easting: number;
  northing: number;
  epsg: string;
} {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const k0 = 0.9996;
  const e = Math.sqrt(f * (2 - f));
  const ePrimeSq = (e * e) / (1 - e * e);

  const zone = Math.floor((lng + 180) / 6) + 1;
  const lon0 = ((zone - 1) * 6 - 180 + 3) * (Math.PI / 180);
  const phi = lat * (Math.PI / 180);
  const lam = lng * (Math.PI / 180);

  const N = a / Math.sqrt(1 - e * e * Math.sin(phi) * Math.sin(phi));
  const T = Math.tan(phi) * Math.tan(phi);
  const C = ePrimeSq * Math.cos(phi) * Math.cos(phi);
  const A = Math.cos(phi) * (lam - lon0);

  const M =
    a *
    ((1 - (e * e) / 4 - (3 * Math.pow(e, 4)) / 64 - (5 * Math.pow(e, 6)) / 256) * phi -
      ((3 * e * e) / 8 + (3 * Math.pow(e, 4)) / 32 + (45 * Math.pow(e, 6)) / 1024) * Math.sin(2 * phi) +
      ((15 * Math.pow(e, 4)) / 256 + (45 * Math.pow(e, 6)) / 1024) * Math.sin(4 * phi) -
      ((35 * Math.pow(e, 6)) / 3072) * Math.sin(6 * phi));

  const easting =
    k0 *
      N *
      (A +
        ((1 - T + C) * Math.pow(A, 3)) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * ePrimeSq) * Math.pow(A, 5)) / 120) +
    500000.0;

  let northing =
    k0 *
    (M +
      N *
        Math.tan(phi) *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * ePrimeSq) * Math.pow(A, 6)) / 720));

  const hemisphere: 'N' | 'S' = lat >= 0 ? 'N' : 'S';
  if (lat < 0) northing += 10000000.0;

  return {
    zone,
    hemisphere,
    easting: Math.round(easting),
    northing: Math.round(northing),
    epsg: `EPSG:${hemisphere === 'N' ? 32600 + zone : 32700 + zone}`,
  };
}
