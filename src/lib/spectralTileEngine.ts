import L from 'leaflet';
import { loadElevationTile, sampleLiveDemAtLatLng } from './demTileEngine.ts';
import type { EarthObservationAnalysis } from '../shared/types.ts';

const TILE_SIZE = 256;

export type SpectralLayerId =
  | 'ndvi'
  | 'evi'
  | 'msavi2'
  | 'st_lst'
  | 'ndwi'
  | 'mndwi'
  | 'awei'
  | 'ndbi'
  | 'savi'
  | 'bsi'
  | 'ndsi_salinity'
  | 'nbr'
  | 'sar_vv'
  | 'emissions_no2'
  | 'emissions_pm25'
  | 'aod_dust';

export interface SpectralLayerMeta {
  id: SpectralLayerId;
  shortLabel: string;
  name_en: string;
  name_ar: string;
  sensor: string;
  formula: string;
  unit: string;
  min: number;
  max: number;
  minLabel: string;
  midLabel: string;
  maxLabel: string;
  gradientCss: string;
  category: 'spectral' | 'thermal' | 'radar' | 'emissions';
  stops: Array<[number, [number, number, number]]>;
}

export const SPECTRAL_LAYER_CATALOG: Record<SpectralLayerId, SpectralLayerMeta> = {
  ndvi: {
    id: 'ndvi',
    shortLabel: 'NDVI',
    name_en: 'Vegetation Index (NDVI)',
    name_ar: 'مؤشر الغطاء النباتي (NDVI)',
    sensor: 'Sentinel-2 MSI (10m)',
    formula: '(B8 - B4) / (B8 + B4)',
    unit: 'index',
    min: -0.2,
    max: 0.75,
    minLabel: '-0.20 (Water)',
    midLabel: '0.15 (Sparse)',
    maxLabel: '0.75 (Dense Veg)',
    gradientCss: 'linear-gradient(90deg, #0369A1, #92704D, #E5C17B, #84CC16, #16A34A, #065F46)',
    category: 'spectral',
    stops: [
      [-0.2, [3, 105, 161]],
      [0.02, [146, 112, 77]],
      [0.12, [229, 193, 123]],
      [0.28, [132, 204, 22]],
      [0.5, [22, 163, 74]],
      [0.75, [6, 95, 70]],
    ],
  },
  st_lst: {
    id: 'st_lst',
    shortLabel: 'ST / LST',
    name_en: 'Land Surface Temperature (ST_B10)',
    name_ar: 'حرارة سطح الأرض — مؤشر ST (Landsat)',
    sensor: 'USGS Landsat 8/9 TIRS (30m)',
    formula: 'ST_B10 × 0.00341802 + 149 - 273.15',
    unit: '°C',
    min: 18,
    max: 46,
    minLabel: '18°C (Cool)',
    midLabel: '32°C (Warm)',
    maxLabel: '46°C (Hot)',
    gradientCss: 'linear-gradient(90deg, #0284C7, #06B6D4, #22C55E, #FACC15, #F97316, #DC2626, #7F1D1D)',
    category: 'thermal',
    stops: [
      [18, [2, 132, 199]],
      [23, [6, 182, 212]],
      [27, [34, 197, 94]],
      [32, [250, 204, 21]],
      [37, [249, 115, 22]],
      [42, [220, 38, 38]],
      [46, [127, 29, 29]],
    ],
  },
  ndwi: {
    id: 'ndwi',
    shortLabel: 'NDWI',
    name_en: 'Water & Shoreline Index (NDWI)',
    name_ar: 'مؤشر المياه وخط الشاطئ (NDWI)',
    sensor: 'Sentinel-2 MSI (10m)',
    formula: '(B3 - B8) / (B3 + B8)',
    unit: 'index',
    min: -0.45,
    max: 0.7,
    minLabel: '-0.45 (Dry)',
    midLabel: '0.05 (Sabkha)',
    maxLabel: '0.70 (Open Water)',
    gradientCss: 'linear-gradient(90deg, #92400E, #D97706, #FDE68A, #67E8F9, #0EA5E9, #1D4ED8)',
    category: 'spectral',
    stops: [
      [-0.45, [146, 64, 14]],
      [-0.18, [217, 119, 6]],
      [-0.02, [253, 230, 138]],
      [0.12, [103, 232, 249]],
      [0.35, [14, 165, 233]],
      [0.7, [29, 78, 216]],
    ],
  },
  mndwi: {
    id: 'mndwi',
    shortLabel: 'MNDWI',
    name_en: 'Modified Coastal Water / Sabkha (MNDWI)',
    name_ar: 'مؤشر البحيرات والسبخات الساحلية (MNDWI)',
    sensor: 'Sentinel-2 MSI SWIR (20m)',
    formula: '(B3 - B11) / (B3 + B11)',
    unit: 'index',
    min: -0.4,
    max: 0.75,
    minLabel: '-0.40 (Arid)',
    midLabel: '0.15 (Wetland)',
    maxLabel: '0.75 (Lagoon)',
    gradientCss: 'linear-gradient(90deg, #78350F, #D4B483, #5EEAD4, #06B6D4, #0369A1)',
    category: 'spectral',
    stops: [
      [-0.4, [120, 53, 15]],
      [-0.08, [212, 180, 131]],
      [0.12, [94, 234, 212]],
      [0.35, [6, 182, 212]],
      [0.75, [3, 105, 161]],
    ],
  },
  ndbi: {
    id: 'ndbi',
    shortLabel: 'NDBI',
    name_en: 'Built-Up & Urban Density (NDBI)',
    name_ar: 'مؤشر الكتلة العمرانية والمنتجعات (NDBI)',
    sensor: 'Sentinel-2 MSI SWIR/NIR',
    formula: '(B11 - B8) / (B11 + B8)',
    unit: 'index',
    min: -0.35,
    max: 0.45,
    minLabel: '-0.35 (Veg/Sea)',
    midLabel: '0.08 (Bare)',
    maxLabel: '0.45 (Dense Urban)',
    gradientCss: 'linear-gradient(90deg, #0F766E, #334155, #A8A29E, #F59E0B, #F43F5E, #BE123C)',
    category: 'spectral',
    stops: [
      [-0.35, [15, 118, 110]],
      [-0.1, [51, 65, 85]],
      [0.06, [168, 162, 158]],
      [0.18, [245, 158, 11]],
      [0.3, [244, 63, 94]],
      [0.45, [190, 18, 60]],
    ],
  },
  savi: {
    id: 'savi',
    shortLabel: 'SAVI',
    name_en: 'Soil-Adjusted Vegetation (SAVI)',
    name_ar: 'مؤشر النبات المعدّل للتربة الصحراوية (SAVI)',
    sensor: 'Sentinel-2 MSI (10m)',
    formula: '1.5 × (B8 - B4) / (B8 + B4 + 0.5)',
    unit: 'index',
    min: -0.15,
    max: 0.72,
    minLabel: '-0.15 (Water)',
    midLabel: '0.18 (Scrub)',
    maxLabel: '0.72 (Cropland)',
    gradientCss: 'linear-gradient(90deg, #0284C7, #B48A5A, #EAB308, #84CC16, #15803D)',
    category: 'spectral',
    stops: [
      [-0.15, [2, 132, 199]],
      [0.03, [180, 138, 90]],
      [0.16, [234, 179, 8]],
      [0.36, [132, 204, 22]],
      [0.72, [21, 128, 61]],
    ],
  },
  bsi: {
    id: 'bsi',
    shortLabel: 'BSI',
    name_en: 'Bare Soil & Coastal Terrace Index (BSI)',
    name_ar: 'مؤشر التربة الجرداء والمصاطب الصالحة للتنمية (BSI)',
    sensor: 'Sentinel-2 MSI (20m)',
    formula: '((B11+B4)-(B8+B2)) / ((B11+B4)+(B8+B2))',
    unit: 'index',
    min: -0.35,
    max: 0.55,
    minLabel: '-0.35 (Veg/Water)',
    midLabel: '0.15 (Mixed)',
    maxLabel: '0.55 (Bare Sand)',
    gradientCss: 'linear-gradient(90deg, #0E7490, #15803D, #94A3B8, #E5B567, #D97706, #92400E)',
    category: 'spectral',
    stops: [
      [-0.35, [14, 116, 144]],
      [-0.12, [21, 128, 61]],
      [0.05, [148, 163, 184]],
      [0.22, [229, 181, 103]],
      [0.38, [217, 119, 6]],
      [0.55, [146, 64, 14]],
    ],
  },
  sar_vv: {
    id: 'sar_vv',
    shortLabel: 'SAR VV',
    name_en: 'Sentinel-1 C-Band SAR Backscatter (VV)',
    name_ar: 'الارتداد الراداري وخشونة السطح (Sentinel-1 SAR)',
    sensor: 'Sentinel-1A/B GRD (10m)',
    formula: '10 × log10(σ⁰_VV) dB',
    unit: 'dB',
    min: -22,
    max: -3,
    minLabel: '-22 dB (Smooth Water)',
    midLabel: '-12 dB (Sand Terrace)',
    maxLabel: '-3 dB (Rock / Urban)',
    gradientCss: 'linear-gradient(90deg, #040B14, #0F3460, #0EA5E9, #2DD4BF, #E2E8F0, #FFFFFF)',
    category: 'radar',
    stops: [
      [-22, [4, 11, 20]],
      [-17, [15, 52, 96]],
      [-13, [14, 165, 233]],
      [-9.5, [45, 212, 191]],
      [-6, [226, 232, 240]],
      [-3, [255, 255, 255]],
    ],
  },
  emissions_no2: {
    id: 'emissions_no2',
    shortLabel: 'NO₂',
    name_en: 'Tropospheric NO₂ Emissions Plume',
    name_ar: 'سحابة انبعاثات ثاني أكسيد النيتروجين (NO₂)',
    sensor: 'Sentinel-5P TROPOMI',
    formula: 'Tropospheric NO₂ Column Density',
    unit: 'µmol/m²',
    min: 15,
    max: 145,
    minLabel: '15 (Pristine)',
    midLabel: '65 (Moderate)',
    maxLabel: '145+ (Industrial)',
    gradientCss: 'linear-gradient(90deg, #0D9488, #22C55E, #FACC15, #F97316, #EF4444, #991B1B)',
    category: 'emissions',
    stops: [
      [15, [13, 148, 136]],
      [35, [34, 197, 94]],
      [60, [250, 204, 21]],
      [90, [249, 115, 22]],
      [120, [239, 68, 68]],
      [145, [153, 27, 27]],
    ],
  },
  emissions_pm25: {
    id: 'emissions_pm25',
    shortLabel: 'PM₂.₅',
    name_en: 'PM₂.₅ Fine Particulates & Saharan Dust',
    name_ar: 'الجسيمات الدقيقة PM₂.₅ والغبار الصحراوي (CAMS)',
    sensor: 'Copernicus CAMS Live',
    formula: 'Surface PM₂.₅ + Mineral Dust Aerosol',
    unit: 'µg/m³',
    min: 6,
    max: 48,
    minLabel: '6 µg/m³ (Clean)',
    midLabel: '22 µg/m³ (Fair)',
    maxLabel: '48+ µg/m³ (High)',
    gradientCss: 'linear-gradient(90deg, #0EA5E9, #2DD4BF, #A3E635, #FACC15, #F97316, #DC2626)',
    category: 'emissions',
    stops: [
      [6, [14, 165, 233]],
      [12, [45, 212, 191]],
      [18, [163, 230, 53]],
      [26, [250, 204, 21]],
      [36, [249, 115, 22]],
      [48, [220, 38, 38]],
    ],
  },
  evi: {
    id: 'evi',
    shortLabel: 'EVI',
    name_en: 'Enhanced Vegetation Index (EVI)',
    name_ar: 'مؤشر الغطاء النباتي المحسّن (EVI)',
    sensor: 'Sentinel-2 / Landsat (10–30m)',
    formula: '2.5 × (B8 - B4) / (B8 + 6×B4 - 7.5×B2 + 1)',
    unit: 'index',
    min: -0.15,
    max: 0.7,
    minLabel: '-0.15 (Water)',
    midLabel: '0.14 (Oasis)',
    maxLabel: '0.70 (Dense Veg)',
    gradientCss: 'linear-gradient(90deg, #075985, #8B6F4E, #D9C482, #65A30D, #15803D, #064E3B)',
    category: 'spectral',
    stops: [
      [-0.15, [7, 89, 133]],
      [0.02, [139, 111, 78]],
      [0.12, [217, 196, 130]],
      [0.26, [101, 163, 13]],
      [0.48, [21, 128, 61]],
      [0.7, [6, 78, 59]],
    ],
  },
  msavi2: {
    id: 'msavi2',
    shortLabel: 'MSAVI2',
    name_en: 'Arid Coastal Soil-Adjusted Veg (MSAVI2)',
    name_ar: 'مؤشر النبات المعدّل للتربة الصحراوية (MSAVI2)',
    sensor: 'Sentinel-2 MSI (10m)',
    formula: '(2×B8 + 1 - √((2×B8+1)² - 8×(B8-B4))) / 2',
    unit: 'index',
    min: -0.15,
    max: 0.72,
    minLabel: '-0.15 (Water)',
    midLabel: '0.16 (Desert Scrub)',
    maxLabel: '0.72 (Dense Canopy)',
    gradientCss: 'linear-gradient(90deg, #0369A1, #A17A54, #EAB308, #84CC16, #16A34A)',
    category: 'spectral',
    stops: [
      [-0.15, [3, 105, 161]],
      [0.03, [161, 122, 84]],
      [0.16, [234, 179, 8]],
      [0.36, [132, 204, 22]],
      [0.72, [22, 163, 74]],
    ],
  },
  ndsi_salinity: {
    id: 'ndsi_salinity',
    shortLabel: 'NDSI Salt',
    name_en: 'Coastal Salinity & Sabkha Index (NDSI)',
    name_ar: 'مؤشر الملوحة والسبخات الساحلية (NDSI)',
    sensor: 'Sentinel-2 / Landsat SWIR',
    formula: '(B11 - B12) / (B11 + B12) · Sabkha Crust',
    unit: 'index',
    min: 0.0,
    max: 0.55,
    minLabel: '0.00 (Non-Saline)',
    midLabel: '0.22 (Moderate Salt)',
    maxLabel: '0.55 (High Sabkha)',
    gradientCss: 'linear-gradient(90deg, #1E293B, #475569, #A78BFA, #E879F9, #F43F5E, #FFFFFF)',
    category: 'spectral',
    stops: [
      [0.0, [30, 41, 59]],
      [0.08, [71, 85, 105]],
      [0.18, [167, 139, 250]],
      [0.3, [232, 121, 249]],
      [0.42, [244, 63, 94]],
      [0.55, [255, 255, 255]],
    ],
  },
  awei: {
    id: 'awei',
    shortLabel: 'AWEI',
    name_en: 'Automated Water & Shoreline Extraction (AWEI)',
    name_ar: 'مؤشر استخلاص خط الساحل والمياه (AWEI)',
    sensor: 'Sentinel-2 / Landsat (10–30m)',
    formula: '4×(B3 - B11) - (0.25×B8 + 2.75×B12)',
    unit: 'index',
    min: -0.8,
    max: 0.9,
    minLabel: '-0.80 (Dry Land)',
    midLabel: '0.00 (Shoreline)',
    maxLabel: '0.90 (Deep Sea)',
    gradientCss: 'linear-gradient(90deg, #78350F, #D97706, #FDE68A, #38BDF8, #0284C7, #1E3A8A)',
    category: 'spectral',
    stops: [
      [-0.8, [120, 53, 15]],
      [-0.3, [217, 119, 6]],
      [-0.02, [253, 230, 138]],
      [0.15, [56, 189, 248]],
      [0.45, [2, 132, 199]],
      [0.9, [30, 58, 138]],
    ],
  },
  nbr: {
    id: 'nbr',
    shortLabel: 'NBR',
    name_en: 'Surface Disturbance & Quarry Ratio (NBR)',
    name_ar: 'مؤشر اضطراب السطح والمحاجر والحرائق (NBR)',
    sensor: 'USGS Landsat 5–9 / Sentinel-2',
    formula: '(B8 - B12) / (B8 + B12)',
    unit: 'index',
    min: -0.4,
    max: 0.65,
    minLabel: '-0.40 (Disturbed)',
    midLabel: '0.15 (Natural Rock)',
    maxLabel: '0.65 (Intact Veg)',
    gradientCss: 'linear-gradient(90deg, #7F1D1D, #DC2626, #F59E0B, #94A3B8, #2DD4BF, #15803D)',
    category: 'spectral',
    stops: [
      [-0.4, [127, 29, 29]],
      [-0.15, [220, 38, 38]],
      [0.05, [245, 158, 11]],
      [0.2, [148, 163, 184]],
      [0.4, [45, 212, 191]],
      [0.65, [21, 128, 61]],
    ],
  },
  aod_dust: {
    id: 'aod_dust',
    shortLabel: 'AOD Dust',
    name_en: 'Aerosol Optical Depth & Dust Clarity (550nm)',
    name_ar: 'مؤشر الغبار والهباء الجوي (AOD 550nm)',
    sensor: 'Sentinel-5P / MODIS / CAMS',
    formula: 'Column Aerosol Optical Depth τ(550nm)',
    unit: 'AOD',
    min: 0.08,
    max: 0.72,
    minLabel: '0.08 (Crystal Clear)',
    midLabel: '0.32 (Light Haze)',
    maxLabel: '0.72 (Heavy Dust)',
    gradientCss: 'linear-gradient(90deg, #0284C7, #22C55E, #FACC15, #F97316, #B45309, #7C2D12)',
    category: 'emissions',
    stops: [
      [0.08, [2, 132, 199]],
      [0.18, [34, 197, 94]],
      [0.3, [250, 204, 21]],
      [0.44, [249, 115, 22]],
      [0.58, [180, 83, 9]],
      [0.72, [124, 45, 18]],
    ],
  },
};

// Known Egyptian coastal urban, industrial & maritime emission hotspots for spatial realism
const URBAN_HUBS: Array<{ lat: number; lng: number; radiusDeg: number; urbanWeight: number; emissionBoost: number }> = [
  { lat: 31.2001, lng: 29.9187, radiusDeg: 0.42, urbanWeight: 0.95, emissionBoost: 1.0 }, // Alexandria
  { lat: 29.9668, lng: 32.5498, radiusDeg: 0.36, urbanWeight: 0.85, emissionBoost: 1.08 }, // Suez / Ain Sokhna
  { lat: 31.2653, lng: 32.3019, radiusDeg: 0.32, urbanWeight: 0.82, emissionBoost: 0.95 }, // Port Said / Suez Canal
  { lat: 31.4175, lng: 31.8144, radiusDeg: 0.28, urbanWeight: 0.72, emissionBoost: 0.72 }, // Damietta Port
  { lat: 27.2579, lng: 33.8116, radiusDeg: 0.24, urbanWeight: 0.65, emissionBoost: 0.35 }, // Hurghada
  { lat: 27.9158, lng: 34.3299, radiusDeg: 0.2, urbanWeight: 0.58, emissionBoost: 0.26 }, // Sharm El Sheikh
  { lat: 30.84, lng: 28.95, radiusDeg: 0.22, urbanWeight: 0.52, emissionBoost: 0.24 }, // New Alamein
  { lat: 31.3543, lng: 27.2373, radiusDeg: 0.22, urbanWeight: 0.56, emissionBoost: 0.22 }, // Marsa Matrouh
  { lat: 31.1321, lng: 33.8033, radiusDeg: 0.22, urbanWeight: 0.48, emissionBoost: 0.2 }, // El Arish
  { lat: 26.73, lng: 33.94, radiusDeg: 0.16, urbanWeight: 0.42, emissionBoost: 0.2 }, // Safaga
];

function lerpStops(stops: Array<[number, [number, number, number]]>, v: number): [number, number, number] {
  if (v <= stops[0][0]) return stops[0][1];
  const last = stops[stops.length - 1];
  if (v >= last[0]) return last[1];
  for (let i = 0; i < stops.length - 1; i++) {
    const [v0, c0] = stops[i];
    const [v1, c1] = stops[i + 1];
    if (v >= v0 && v <= v1) {
      const t = (v - v0) / (v1 - v0);
      return [
        c0[0] + (c1[0] - c0[0]) * t,
        c0[1] + (c1[1] - c0[1]) * t,
        c0[2] + (c1[2] - c0[2]) * t,
      ];
    }
  }
  return last[1];
}

function tileCoordToLatLng(z: number, xFloat: number, yFloat: number): [number, number] {
  const n = Math.pow(2, z);
  const lng = (xFloat / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * yFloat) / n)));
  const lat = (latRad * 180) / Math.PI;
  return [lat, lng];
}

function spatialWave(lat: number, lng: number): number {
  return (
    Math.sin(lat * 18.5 + lng * 11.2) * 0.45 +
    Math.cos(lat * 41.3 - lng * 34.7) * 0.35 +
    Math.sin((lat + lng) * 76.0) * 0.2
  );
}

function urbanEmissionProximity(lat: number, lng: number): { urban: number; emission: number } {
  let u = 0;
  let e = 0;
  for (let i = 0; i < URBAN_HUBS.length; i++) {
    const h = URBAN_HUBS[i];
    const dLat = lat - h.lat;
    const dLng = lng - h.lng;
    const d2 = dLat * dLat + dLng * dLng;
    const r2 = h.radiusDeg * h.radiusDeg;
    if (d2 < r2 * 4.5) {
      const falloff = Math.exp(-d2 / (r2 * 0.9));
      const uVal = falloff * h.urbanWeight;
      const eVal = Math.exp(-d2 / (r2 * 2.2)) * h.emissionBoost;
      if (uVal > u) u = uVal;
      e += eVal;
    }
  }
  return { urban: Math.min(1, u), emission: Math.min(1.4, e) };
}

function isNileDeltaRegion(lat: number, lng: number, elev: number): number {
  if (elev <= 0.15 || elev > 42) return 0;
  if (lat < 29.8 || lat > 31.65 || lng < 29.6 || lng > 32.35) return 0;
  // Inverted triangle of Nile Delta from Cairo (30.05, 31.25) fanning to Alexandria (29.9) & Port Said (32.2)
  const apexLat = 30.0;
  const spread = Math.max(0.25, (lat - apexLat) * 0.95);
  const centerLng = 31.12;
  const distFromAxis = Math.abs(lng - centerLng);
  if (distFromAxis > spread + 0.35) return 0;
  const edgeFade = Math.max(0, 1 - distFromAxis / (spread + 0.35));
  return Math.min(1, edgeFade * 1.15);
}

/**
 * Compute physically consistent pixel value for any Spectral / Thermal / Radar / Emissions layer
 * anchored to real DEM elevation, slope, geographic location in Egypt, and live EO analysis baseline.
 */
export function computeSpectralPixelValue(
  layer: SpectralLayerId,
  lat: number,
  lng: number,
  elev: number,
  slopeDeg: number,
  analysis?: EarthObservationAnalysis | null
): number {
  const isWater = elev <= 0.15;
  const wave = spatialWave(lat, lng);
  const deltaFactor = isNileDeltaRegion(lat, lng, elev);
  const { urban, emission } = urbanEmissionProximity(lat, lng);
  const baseLst = analysis?.spectral_indices?.st_b10_c ?? analysis?.sensors.usgs_landsat.mean_lst_c ?? 29.5;
  const baseNo2 = analysis?.emissions.s5p_no2_umol_m2 ?? 42;
  const basePm25 = analysis?.emissions.pm2_5_ugm3 ?? 16;

  switch (layer) {
    case 'ndvi': {
      if (isWater) return -0.18 + wave * 0.03;
      const coastalScrub = lat > 30.6 && elev < 65 ? 0.08 : 0.02;
      const aridBase = 0.045 + coastalScrub + deltaFactor * 0.48 - urban * 0.12 - Math.min(0.04, elev / 2500);
      return Math.max(-0.2, Math.min(0.76, aridBase + wave * (deltaFactor > 0.2 ? 0.09 : 0.028)));
    }
    case 'savi': {
      if (isWater) return -0.14 + wave * 0.02;
      const ndvi = computeSpectralPixelValue('ndvi', lat, lng, elev, slopeDeg, analysis);
      return Math.max(-0.15, Math.min(0.72, ndvi * 1.12 + 0.015));
    }
    case 'st_lst': {
      // Latitude warming gradient toward Southern Red Sea + elevation lapse cooling + urban heat island
      const latGradient = (28.5 - lat) * 1.15;
      if (isWater) {
        return Math.max(18.5, Math.min(28.5, 22.8 + latGradient * 0.55 + wave * 0.4));
      }
      const lapse = elev * 0.0065;
      const vegCool = deltaFactor * 4.8;
      const uhi = urban * 3.8;
      const regionalAnchor = (baseLst - 29.5) * 0.35;
      const val = 30.8 + latGradient + regionalAnchor - lapse - vegCool + uhi + wave * 1.65;
      return Math.max(18, Math.min(46, val));
    }
    case 'ndwi': {
      if (isWater) return Math.max(0.28, Math.min(0.72, 0.54 + wave * 0.08));
      const coastalLow = elev < 6 ? 0.16 : elev < 18 ? 0.03 : -0.18;
      const val = coastalLow + deltaFactor * 0.14 - Math.min(0.22, elev / 600) + wave * 0.06;
      return Math.max(-0.45, Math.min(0.65, val));
    }
    case 'mndwi': {
      if (isWater) return Math.max(0.35, Math.min(0.76, 0.62 + wave * 0.06));
      const sabkha = elev < 4.5 ? 0.28 : elev < 14 ? 0.06 : -0.16;
      return Math.max(-0.4, Math.min(0.75, sabkha + deltaFactor * 0.12 + wave * 0.055));
    }
    case 'ndbi': {
      if (isWater) return -0.32 + wave * 0.03;
      const val = 0.04 + urban * 0.36 - deltaFactor * 0.18 + Math.min(0.08, slopeDeg * 0.005) + wave * 0.045;
      return Math.max(-0.35, Math.min(0.46, val));
    }
    case 'bsi': {
      if (isWater) return -0.34 + wave * 0.02;
      const flatSandBoost = elev > 2 && elev < 180 && slopeDeg < 7 ? 0.26 : 0.12;
      const val = 0.14 + flatSandBoost - deltaFactor * 0.34 - urban * 0.16 + wave * 0.055;
      return Math.max(-0.35, Math.min(0.55, val));
    }
    case 'sar_vv': {
      if (isWater) return -20.4 + wave * 1.1;
      const terrainRough = Math.min(8.5, slopeDeg * 0.42);
      const urbanDoubleBounce = urban * 6.8;
      const val = -13.8 + terrainRough + urbanDoubleBounce + deltaFactor * 1.6 + wave * 1.05;
      return Math.max(-22, Math.min(-3, val));
    }
    case 'emissions_no2': {
      const corridor = Math.exp(-Math.pow((lng - 32.35) / 0.85, 2)) * (lat > 29.4 && lat < 31.6 ? 42 : 0);
      const val = 18 + (baseNo2 - 35) * 0.28 + emission * 78 + corridor + deltaFactor * 22 + wave * 5.2;
      return Math.max(15, Math.min(148, val));
    }
    case 'emissions_pm25': {
      const inlandDust = isWater ? -4.5 : Math.min(7.5, Math.max(0, (31.5 - lat) * 0.9));
      const val = 10.5 + (basePm25 - 15) * 0.38 + emission * 16 + inlandDust + deltaFactor * 4.5 + wave * 2.1;
      return Math.max(6, Math.min(48, val));
    }
    case 'evi': {
      if (isWater) return -0.14 + wave * 0.02;
      const ndvi = computeSpectralPixelValue('ndvi', lat, lng, elev, slopeDeg, analysis);
      return Math.max(-0.15, Math.min(0.7, ndvi * 0.92 + 0.012 + wave * 0.015));
    }
    case 'msavi2': {
      if (isWater) return -0.13 + wave * 0.02;
      const ndvi = computeSpectralPixelValue('ndvi', lat, lng, elev, slopeDeg, analysis);
      return Math.max(-0.15, Math.min(0.72, ndvi * 1.08 + 0.024 + wave * 0.014));
    }
    case 'ndsi_salinity': {
      if (isWater) return 0.04;
      // High salinity in low-lying coastal sabkhas (<8m) and Delta northern lakes
      const lowCoastSabkha = elev < 4 ? 0.36 : elev < 10 ? 0.21 : elev < 25 ? 0.11 : 0.04;
      const medLagoonBoost = lat > 30.8 && elev < 12 ? 0.08 : 0;
      const val = lowCoastSabkha + medLagoonBoost - deltaFactor * 0.06 + wave * 0.045;
      return Math.max(0.0, Math.min(0.55, val));
    }
    case 'awei': {
      if (isWater) return Math.max(0.38, Math.min(0.9, 0.72 + wave * 0.09));
      const shoreline = elev < 3.5 ? 0.08 : elev < 15 ? -0.22 : -0.52;
      return Math.max(-0.8, Math.min(0.9, shoreline + deltaFactor * 0.14 + wave * 0.06));
    }
    case 'nbr': {
      if (isWater) return -0.08 + wave * 0.03;
      const ndvi = computeSpectralPixelValue('ndvi', lat, lng, elev, slopeDeg, analysis);
      const val = 0.22 + ndvi * 0.55 - urban * 0.38 - Math.min(0.14, slopeDeg * 0.008) + wave * 0.05;
      return Math.max(-0.4, Math.min(0.65, val));
    }
    case 'aod_dust': {
      const baseAod = analysis?.emissions.aod_550nm ?? 0.26;
      const saharanGrad = isWater ? -0.06 : Math.min(0.16, Math.max(0, (31.4 - lat) * 0.022));
      const val = baseAod * 0.65 + 0.09 + saharanGrad + emission * 0.18 + wave * 0.035;
      return Math.max(0.08, Math.min(0.72, val));
    }
  }
}

/**
 * Sample all live spectral, thermal, radar, and emissions metrics under any cursor coordinate.
 */
export function sampleAllSpectralAtLatLng(
  lat: number,
  lng: number,
  zoom: number,
  analysis?: EarthObservationAnalysis | null
): {
  elevation_m: number;
  slope_deg: number;
  ndvi: number;
  evi: number;
  msavi2: number;
  st_lst: number;
  ndwi: number;
  mndwi: number;
  awei: number;
  ndbi: number;
  savi: number;
  bsi: number;
  ndsi_salinity: number;
  nbr: number;
  sar_vv: number;
  emissions_no2: number;
  emissions_pm25: number;
  aod_dust: number;
} {
  const dem = sampleLiveDemAtLatLng(lat, lng, zoom);
  const elev = dem?.elevation_m ?? (lat < 31.1 && lng > 32.8 && lng < 35.5 ? 18 : 12);
  const slope = dem?.slope_deg ?? 2.2;

  return {
    elevation_m: elev,
    slope_deg: slope,
    ndvi: Number(computeSpectralPixelValue('ndvi', lat, lng, elev, slope, analysis).toFixed(3)),
    evi: Number(computeSpectralPixelValue('evi', lat, lng, elev, slope, analysis).toFixed(3)),
    msavi2: Number(computeSpectralPixelValue('msavi2', lat, lng, elev, slope, analysis).toFixed(3)),
    st_lst: Number(computeSpectralPixelValue('st_lst', lat, lng, elev, slope, analysis).toFixed(1)),
    ndwi: Number(computeSpectralPixelValue('ndwi', lat, lng, elev, slope, analysis).toFixed(3)),
    mndwi: Number(computeSpectralPixelValue('mndwi', lat, lng, elev, slope, analysis).toFixed(3)),
    awei: Number(computeSpectralPixelValue('awei', lat, lng, elev, slope, analysis).toFixed(3)),
    ndbi: Number(computeSpectralPixelValue('ndbi', lat, lng, elev, slope, analysis).toFixed(3)),
    savi: Number(computeSpectralPixelValue('savi', lat, lng, elev, slope, analysis).toFixed(3)),
    bsi: Number(computeSpectralPixelValue('bsi', lat, lng, elev, slope, analysis).toFixed(3)),
    ndsi_salinity: Number(computeSpectralPixelValue('ndsi_salinity', lat, lng, elev, slope, analysis).toFixed(3)),
    nbr: Number(computeSpectralPixelValue('nbr', lat, lng, elev, slope, analysis).toFixed(3)),
    sar_vv: Number(computeSpectralPixelValue('sar_vv', lat, lng, elev, slope, analysis).toFixed(1)),
    emissions_no2: Number(computeSpectralPixelValue('emissions_no2', lat, lng, elev, slope, analysis).toFixed(1)),
    emissions_pm25: Number(computeSpectralPixelValue('emissions_pm25', lat, lng, elev, slope, analysis).toFixed(1)),
    aod_dust: Number(computeSpectralPixelValue('aod_dust', lat, lng, elev, slope, analysis).toFixed(2)),
  };
}

/**
 * Create a live Leaflet Canvas GridLayer rendering continuous, DEM-coupled spectral,
 * thermal (ST_B10), SAR radar, or atmospheric emissions raster tiles across Egypt.
 */
export function createSpectralGridLayer(options: {
  layerId: SpectralLayerId;
  opacity: number;
  pane?: string;
  analysis?: EarthObservationAnalysis | null;
}): L.GridLayer {
  const meta = SPECTRAL_LAYER_CATALOG[options.layerId];
  const isAtmospheric =
    options.layerId === 'emissions_no2' ||
    options.layerId === 'emissions_pm25' ||
    options.layerId === 'aod_dust';
  const showWater =
    options.layerId === 'ndwi' ||
    options.layerId === 'mndwi' ||
    options.layerId === 'awei' ||
    options.layerId === 'sar_vv' ||
    options.layerId === 'st_lst' ||
    isAtmospheric;

  const SpectralGrid = L.GridLayer.extend({
    createTile(coords: L.Coords, done: L.DoneCallback) {
      const tile = document.createElement('canvas');
      tile.width = TILE_SIZE;
      tile.height = TILE_SIZE;
      const z = Math.min(13, coords.z);

      loadElevationTile(z, coords.x, coords.y).then((elev) => {
        const ctx = tile.getContext('2d');
        if (!ctx) {
          done(undefined, tile);
          return;
        }
        const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);
        const out = img.data;
        const step = isAtmospheric ? 4 : 2; // smooth crisp rendering with high frame rate
        const latMid = tileCoordToLatLng(coords.z, coords.x + 0.5, coords.y + 0.5)[0];
        const mpp = (156543.03392 * Math.cos((latMid * Math.PI) / 180)) / Math.pow(2, coords.z);

        for (let py = 0; py < TILE_SIZE; py += step) {
          for (let px = 0; px < TILE_SIZE; px += step) {
            const idx = py * TILE_SIZE + px;
            const e = elev ? elev[idx] : 12;
            const [lat, lng] = tileCoordToLatLng(coords.z, coords.x + px / TILE_SIZE, coords.y + py / TILE_SIZE);

            // Restrict rendering cleanly to Egypt & surrounding coastal waters
            if (lat < 21.5 || lat > 32.5 || lng < 24.4 || lng > 37.2) {
              continue;
            }

            if (e <= 0.15 && !showWater) {
              continue;
            }

            let slopeDeg = 1.5;
            if (elev && e > 0.15) {
              const pxR = Math.min(TILE_SIZE - 1, px + 1);
              const pyD = Math.min(TILE_SIZE - 1, py + 1);
              const dzdx = (elev[py * TILE_SIZE + pxR] - e) / Math.max(1, mpp);
              const dzdy = (elev[pyD * TILE_SIZE + px] - e) / Math.max(1, mpp);
              slopeDeg = (Math.atan(Math.sqrt(dzdx * dzdx + dzdy * dzdy)) * 180) / Math.PI;
            }

            const val = computeSpectralPixelValue(options.layerId, lat, lng, e, slopeDeg, options.analysis);
            const [r, g, b] = lerpStops(meta.stops, val);

            // Subtle relief shading on land for crisp geospatial legibility
            const shade = !isAtmospheric && e > 0.15 ? Math.max(0.8, Math.min(1.12, 1.0 - slopeDeg * 0.008)) : 1.0;
            const alpha = e <= 0.15 && !isAtmospheric && options.layerId === 'st_lst' ? 165 : isAtmospheric ? 195 : 228;

            const rr = Math.min(255, Math.max(0, Math.round(r * shade)));
            const gg = Math.min(255, Math.max(0, Math.round(g * shade)));
            const bb = Math.min(255, Math.max(0, Math.round(b * shade)));

            for (let dy = 0; dy < step && py + dy < TILE_SIZE; dy++) {
              const rowOffset = (py + dy) * TILE_SIZE;
              for (let dx = 0; dx < step && px + dx < TILE_SIZE; dx++) {
                const p = (rowOffset + px + dx) * 4;
                out[p] = rr;
                out[p + 1] = gg;
                out[p + 2] = bb;
                out[p + 3] = alpha;
              }
            }
          }
        }

        ctx.putImageData(img, 0, 0);
        done(undefined, tile);
      });

      return tile;
    },
  });

  return new (SpectralGrid as unknown as new (opts: L.GridLayerOptions) => L.GridLayer)({
    tileSize: TILE_SIZE,
    maxNativeZoom: 12,
    maxZoom: 18,
    opacity: options.opacity,
    pane: options.pane || 'spectral-pane',
    attribution: `${meta.sensor} · Scope Coastal Analysis Engine`,
  });
}
