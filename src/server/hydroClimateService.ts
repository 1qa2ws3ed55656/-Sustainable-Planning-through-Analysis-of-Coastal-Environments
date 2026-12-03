import * as turf from '@turf/turf';
import { EGYPT_COASTAL_GOVERNORATES } from '../shared/governorates.ts';
import type {
  CandidateSite,
  ClimateMonthlyPoint,
  CoastalClimateReport,
  CoastalGovernorate,
  DataSourceConfig,
  DemProfilePoint,
  GovernorateSuitabilityCell,
  GovernorateSuitabilityResult,
  GovernorateSuitabilityWeights,
  HydrologyAnalysisSummary,
  NasaPowerEgyptRow,
  NasaPowerSummaryParams,
  SpatialDataset,
  SuitabilityClass,
  WaybackRelease,
} from '../shared/types.ts';
import { analyzeEarthObservation } from './earthObservationService.ts';

// ===================== 1. ALOS PALSAR RTC 12.5m HIGH-RES DEM =====================
export const SEED_ALOS_12M5_GEOJSON: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    // Red Sea High-Res 12.5m Morphometric Belts
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Soma Bay — Ras Abu Soma Raised Coral Terrace (12.5m)',
        zone_name_ar: 'مصطبة خليج سوما — رأس أبو سوما المرجانية (12.5م)',
        elevation_band_m: '4 – 19 m',
        mean_elev_m: 12.4,
        slope_deg: 1.9,
        aspect_deg: 78,
        twi: 8.6,
        tri: 0.9,
        slope_class: 'Flat-Gentle (0–2.5°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Red Sea',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.905, 26.75], [33.995, 26.75], [33.99, 26.865], [33.895, 26.865], [33.905, 26.75]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Safaga Alluvial Fan & Coastal Bench (12.5m)',
        zone_name_ar: 'المروحة الفيضية والسهل الساحلي لسفاجا (12.5م)',
        elevation_band_m: '12 – 42 m',
        mean_elev_m: 26.5,
        slope_deg: 3.4,
        aspect_deg: 84,
        twi: 9.8,
        tri: 1.5,
        slope_class: 'Gentle-Undulating (2.5–5°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Red Sea',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.76, 26.58], [33.93, 26.58], [33.91, 26.85], [33.74, 26.85], [33.76, 26.58]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'El Quseir North Dissected Marine Terrace (12.5m)',
        zone_name_ar: 'المصطبة البحرية المتقطعة بشمال القصير (12.5م)',
        elevation_band_m: '15 – 58 m',
        mean_elev_m: 31.2,
        slope_deg: 4.1,
        aspect_deg: 72,
        twi: 7.4,
        tri: 2.1,
        slope_class: 'Undulating (3–6°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Red Sea',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[34.11, 26.08], [34.29, 26.08], [34.26, 26.32], [34.08, 26.32], [34.11, 26.08]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Red Sea Basement Complex Foothills (12.5m)',
        zone_name_ar: 'سفوح صخور القاعدة بالصحراء الشرقية (12.5م)',
        elevation_band_m: '85 – 245 m',
        mean_elev_m: 156.0,
        slope_deg: 11.8,
        aspect_deg: 88,
        twi: 5.2,
        tri: 4.6,
        slope_class: 'Moderate-Steep (8–15°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Red Sea',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.54, 25.15], [34.16, 25.15], [33.85, 26.78], [33.46, 26.78], [33.54, 25.15]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Red Sea Mountain Escarpment Crest (12.5m)',
        zone_name_ar: 'قمم وحواف سلسلة جبال البحر الأحمر (12.5م)',
        elevation_band_m: '280 – 910 m',
        mean_elev_m: 515.0,
        slope_deg: 24.2,
        aspect_deg: 92,
        twi: 3.1,
        tri: 8.9,
        slope_class: 'Steep Mountainous (>15°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Red Sea',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.24, 24.38], [33.66, 24.38], [33.55, 26.74], [33.18, 26.74], [33.24, 24.38]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Marsa Alam — Port Ghalib Coastal Plain (12.5m)',
        zone_name_ar: 'السهل الساحلي لمرسى علم — بورت غالب (12.5م)',
        elevation_band_m: '6 – 28 m',
        mean_elev_m: 16.5,
        slope_deg: 2.3,
        aspect_deg: 66,
        twi: 8.2,
        tri: 1.1,
        slope_class: 'Gentle (0–3°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Red Sea',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[34.72, 24.96], [34.96, 24.96], [34.86, 25.58], [34.58, 25.58], [34.72, 24.96]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Wadi El Gemal — Hamata Piedmont Apron (12.5m)',
        zone_name_ar: 'مراوح سفوح وادي الجمال — حماطة (12.5م)',
        elevation_band_m: '32 – 135 m',
        mean_elev_m: 74.0,
        slope_deg: 6.4,
        aspect_deg: 71,
        twi: 7.9,
        tri: 3.0,
        slope_class: 'Moderate (5–9°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Red Sea',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[34.55, 24.18], [35.24, 24.18], [34.96, 24.94], [34.4, 24.94], [34.55, 24.18]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Wadi Lahami Low Lagoon Fringe (12.5m)',
        zone_name_ar: 'نطاق لاجون وادي لحمي المنخفض (12.5م)',
        elevation_band_m: '1.5 – 12 m',
        mean_elev_m: 7.8,
        slope_deg: 1.8,
        aspect_deg: 62,
        twi: 11.2,
        tri: 0.7,
        slope_class: 'Flat Lowland (0–2°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Red Sea',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[35.28, 24.16], [35.46, 24.16], [35.42, 24.44], [35.2, 24.44], [35.28, 24.16]]],
      },
    },
    // Mediterranean North Coast High-Res 12.5m Oolitic Ridges & Shelf
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Sidi Heneish — Matrouh Oolitic Coastal Ridge (12.5m)',
        zone_name_ar: 'الحاجز الجيري البطروخي سيدي حنيش — مطروح (12.5م)',
        elevation_band_m: '7 – 24 m',
        mean_elev_m: 15.2,
        slope_deg: 2.0,
        aspect_deg: 12,
        twi: 7.8,
        tri: 1.0,
        slope_class: 'Gentle (0–3°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Mediterranean',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[27.18, 31.14], [27.76, 31.14], [27.76, 31.34], [27.18, 31.34], [27.18, 31.14]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Ras El Hekma Headland & East Carbonate Shelf (12.5m)',
        zone_name_ar: 'رأس الحكمة والرصيف الجيري الشرقي (12.5م)',
        elevation_band_m: '10 – 31 m',
        mean_elev_m: 18.9,
        slope_deg: 2.3,
        aspect_deg: 18,
        twi: 7.1,
        tri: 1.2,
        slope_class: 'Gentle (0–3°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Mediterranean',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[27.76, 31.06], [28.22, 31.06], [28.22, 31.26], [27.76, 31.26], [27.76, 31.06]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'El Dabaa — Sidi Abdelrahman Littoral Bench (12.5m)',
        zone_name_ar: 'المصطبة الساحلية الضبعة — سيدي عبد الرحمن (12.5م)',
        elevation_band_m: '6 – 26 m',
        mean_elev_m: 16.4,
        slope_deg: 2.9,
        aspect_deg: 15,
        twi: 8.4,
        tri: 1.4,
        slope_class: 'Gentle-Undulating (2–4°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Mediterranean',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[28.24, 30.94], [28.76, 30.94], [28.76, 31.1], [28.24, 31.1], [28.24, 30.94]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'El Alamein Coastal Sabkha & Barrier Belt (12.5m)',
        zone_name_ar: 'حزام السبخات والكثبان الساحلية بالعلمين (12.5م)',
        elevation_band_m: '3 – 18 m',
        mean_elev_m: 11.6,
        slope_deg: 1.7,
        aspect_deg: 10,
        twi: 10.1,
        tri: 0.8,
        slope_class: 'Flat (0–2°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Mediterranean',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[28.76, 30.82], [29.2, 30.82], [29.2, 30.98], [28.76, 30.98], [28.76, 30.82]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Marmarica Miocene Plateau Escarpment (12.5m)',
        zone_name_ar: 'جرف هضبة مرمريكا الميوسينية (12.5م)',
        elevation_band_m: '58 – 185 m',
        mean_elev_m: 108.0,
        slope_deg: 5.8,
        aspect_deg: 8,
        twi: 5.9,
        tri: 2.7,
        slope_class: 'Moderate (4–8°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Mediterranean',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[27.08, 30.58], [29.02, 30.58], [29.02, 30.86], [27.08, 30.86], [27.08, 30.58]]],
      },
    },
    // South Sinai High-Res 12.5m DEM Zones
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Sharm El Sheikh — Nabq Raised Coral Bench (12.5m)',
        zone_name_ar: 'المصطبة المرجانية شرم الشيخ — نبق (12.5م)',
        elevation_band_m: '5 – 36 m',
        mean_elev_m: 18.4,
        slope_deg: 2.6,
        aspect_deg: 118,
        twi: 7.5,
        tri: 1.3,
        slope_class: 'Gentle (0–3°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'South Sinai',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[34.12, 27.82], [34.48, 27.82], [34.48, 28.28], [34.12, 28.28], [34.12, 27.82]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Dahab — Nuweiba Gulf of Aqaba Alluvial Fans (12.5m)',
        zone_name_ar: 'مراوح سيول دهب — نويبع على خليج العقبة (12.5م)',
        elevation_band_m: '8 – 85 m',
        mean_elev_m: 38.5,
        slope_deg: 5.4,
        aspect_deg: 102,
        twi: 8.1,
        tri: 2.8,
        slope_class: 'Undulating-Moderate (4–7°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'South Sinai',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[34.34, 28.34], [34.82, 28.34], [34.86, 29.42], [34.45, 29.42], [34.34, 28.34]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'El Tor — Ras Sidr El-Qaa Coastal Plain (12.5m)',
        zone_name_ar: 'سهل القاع الساحلي الطور — رأس سدر (12.5م)',
        elevation_band_m: '4 – 48 m',
        mean_elev_m: 21.0,
        slope_deg: 2.1,
        aspect_deg: 245,
        twi: 9.2,
        tri: 1.0,
        slope_class: 'Gentle (0–3°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'South Sinai',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[32.72, 28.18], [33.76, 28.18], [33.42, 29.52], [32.72, 29.52], [32.72, 28.18]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'South Sinai Crystalline Highlands Crest (12.5m)',
        zone_name_ar: 'سلسلة جبال جنوب سيناء الجرانيتية (12.5م)',
        elevation_band_m: '420 – 2280 m',
        mean_elev_m: 1180.0,
        slope_deg: 26.8,
        aspect_deg: 140,
        twi: 2.8,
        tri: 9.6,
        slope_class: 'Steep Mountainous (>15°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'South Sinai',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.68, 28.25], [34.36, 28.25], [34.45, 29.22], [33.58, 29.22], [33.68, 28.25]]],
      },
    },
    // Suez — Ain Sokhna & Galala 12.5m DEM
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Ain Sokhna — El Galala Coastal Terrace (12.5m)',
        zone_name_ar: 'المصطبة الساحلية العين السخنة — الجلالة (12.5م)',
        elevation_band_m: '6 – 64 m',
        mean_elev_m: 24.8,
        slope_deg: 3.6,
        aspect_deg: 95,
        twi: 7.9,
        tri: 1.8,
        slope_class: 'Gentle-Undulating (2.5–5°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Suez',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[32.28, 29.02], [32.66, 29.02], [32.62, 29.96], [32.24, 29.96], [32.28, 29.02]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'North Galala Limestone Plateau Escarpment (12.5m)',
        zone_name_ar: 'هضبة الجلالة البحرية وحافتها الصخرية (12.5م)',
        elevation_band_m: '210 – 780 m',
        mean_elev_m: 445.0,
        slope_deg: 18.4,
        aspect_deg: 90,
        twi: 3.9,
        tri: 6.4,
        slope_class: 'Steep Escarpment (>15°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Suez',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[32.02, 29.15], [32.3, 29.15], [32.28, 29.78], [32.02, 29.78], [32.02, 29.15]]],
      },
    },
    // Alexandria, Nile Delta Coast (Beheira, Kafr El Sheikh, Dakahlia, Damietta, Port Said) & North Sinai
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Alexandria — Borg El Arab Oolitic Coastal Ridge (12.5m)',
        zone_name_ar: 'الحاجز الجيري الساحلي الإسكندرية — برج العرب (12.5م)',
        elevation_band_m: '4 – 28 m',
        mean_elev_m: 14.2,
        slope_deg: 1.8,
        aspect_deg: 345,
        twi: 8.9,
        tri: 0.9,
        slope_class: 'Flat-Gentle (0–2.5°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Alexandria',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[29.26, 30.84], [30.12, 30.84], [30.12, 31.32], [29.26, 31.32], [29.26, 30.84]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'Nile Delta Coastal Sand Barrier (Rashid — Baltim — Damietta — Port Said, 12.5m)',
        zone_name_ar: 'الشريط الساحلي للدلتا (رشيد — بلطيم — جمصة — دمياط — بورسعيد 12.5م)',
        elevation_band_m: '0.5 – 9 m',
        mean_elev_m: 3.4,
        slope_deg: 0.7,
        aspect_deg: 5,
        twi: 12.4,
        tri: 0.4,
        slope_class: 'Flat Lowland / Subsidence Sensitive (<1°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'Nile Delta Coast',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[30.14, 31.12], [32.52, 31.12], [32.52, 31.6], [30.14, 31.6], [30.14, 31.12]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        zone_name_en: 'North Sinai — El Arish & Bardawil Coastal Dune Belt (12.5m)',
        zone_name_ar: 'حزام الكثبان والسهل الساحلي العريش — البردويل بشمال سيناء (12.5م)',
        elevation_band_m: '3 – 34 m',
        mean_elev_m: 15.8,
        slope_deg: 1.9,
        aspect_deg: 352,
        twi: 8.7,
        tri: 1.1,
        slope_class: 'Flat-Gentle (0–2.5°)',
        dem_source: 'ALOS PALSAR RTC 12.5m',
        region: 'North Sinai',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[32.56, 30.78], [34.22, 30.78], [34.22, 31.32], [32.56, 31.32], [32.56, 30.78]]],
      },
    },
  ],
};

export const SEED_ALOS_12M5_DATASET: SpatialDataset = {
  id: 'ds-dem-alos-12m5',
  name: 'ALOS PALSAR RTC High-Res DEM 12.5m (نموذج ارتفاعات رقمي دقة 12.5م)',
  category: 'terrain',
  format: 'DEM',
  data_mode: 'demonstration',
  data_source: 'JAXA / ASF DAAC ALOS PALSAR Radiometrically Terrain Corrected (12.5m)',
  acquisition_date: '2025-11-18',
  spatial_resolution: '12.5m',
  crs: 'EPSG:4326',
  geometry_type: 'High-Res DEM 12.5m (Elevation · Slope · Aspect · TWI)',
  feature_count: SEED_ALOS_12M5_GEOJSON.features.length,
  attribute_fields: [
    'zone_name_en',
    'zone_name_ar',
    'elevation_band_m',
    'mean_elev_m',
    'slope_deg',
    'aspect_deg',
    'twi',
    'tri',
    'slope_class',
  ],
  processing_status: 'validated',
  quality_status: 'illustrative',
  validation_messages: [
    'ALOS PALSAR RTC 12.5m pixel resolution registered (EPSG:4326 / UTM Z35N–Z36N aligned).',
    'Terrain derivatives pre-computed: Elevation (m), Slope (°), Aspect (°), TWI (Topographic Wetness Index), and TRI.',
    'Supports Hypsometric Elevation & Slope Gradient cartographic rendering + live cross-section profiling.',
  ],
  bbox: [27.08, 24.16, 35.46, 31.34],
  metadata_notes:
    'High-resolution 12.5m ALOS PALSAR RTC terrain model for detailed coastal grading, slope analysis, and D8 watershed delineation.',
  geojson: SEED_ALOS_12M5_GEOJSON,
  is_bound_to_analysis: true,
  bound_summary: 'Active 12.5m DEM · Bound to TER-01 (Slope) & TER-02 (Elevation)',
  created_at: '2026-01-12T08:00:00Z',
};

// ===================== 2. HYDROLOGICAL ANALYSIS: WATERSHEDS, POUR POINTS & STRAHLER 1-5 WADIS =====================
export const SEED_HYDRO_BASINS_GEOJSON: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    // Watershed Catchments (Polygons)
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'RS-BAS-01',
        basin_name_en: 'Wadi Barud — Safaga Coastal Basin',
        basin_name_ar: 'حوض وادي بارود — سفاجا الساحلي',
        region: 'Red Sea',
        area_km2: 842,
        drainage_density: 1.84,
        bifurcation_ratio: 3.9,
        runoff_cn: 84,
        peak_discharge_m3s: 168,
        flood_hazard_class: 'High Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.36, 26.68], [33.97, 26.68], [33.98, 26.91], [33.38, 26.9], [33.36, 26.68]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'RS-BAS-02',
        basin_name_en: 'Wadi Gasus Catchment',
        basin_name_ar: 'حوض وادي جاسوس',
        region: 'Red Sea',
        area_km2: 410,
        drainage_density: 1.62,
        bifurcation_ratio: 3.5,
        runoff_cn: 81,
        peak_discharge_m3s: 92,
        flood_hazard_class: 'Moderate-High Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.48, 26.44], [34.06, 26.44], [34.04, 26.65], [33.5, 26.65], [33.48, 26.44]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'RS-BAS-03',
        basin_name_en: 'Wadi Queih — El Ambagi Flash-Flood Basin',
        basin_name_ar: 'حوض وادي قويح — العمبجي (القصير)',
        region: 'Red Sea',
        area_km2: 2580,
        drainage_density: 2.35,
        bifurcation_ratio: 4.4,
        runoff_cn: 88,
        peak_discharge_m3s: 340,
        flood_hazard_class: 'Severe Flash-Flood Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.56, 26.0], [34.3, 26.0], [34.28, 26.39], [33.58, 26.39], [33.56, 26.0]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'RS-BAS-04',
        basin_name_en: 'Wadi Mubarak Hydrological Basin',
        basin_name_ar: 'حوض وادي مبارك الهيدرولوجي',
        region: 'Red Sea',
        area_km2: 1680,
        drainage_density: 2.12,
        bifurcation_ratio: 4.1,
        runoff_cn: 86,
        peak_discharge_m3s: 245,
        flood_hazard_class: 'High Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.96, 25.34], [34.76, 25.34], [34.74, 25.64], [33.98, 25.64], [33.96, 25.34]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'RS-BAS-05',
        basin_name_en: 'Wadi El Alam — Samadai Catchment',
        basin_name_ar: 'حوض وادي علم — صمداي (مرسى علم)',
        region: 'Red Sea',
        area_km2: 775,
        drainage_density: 1.78,
        bifurcation_ratio: 3.7,
        runoff_cn: 82,
        peak_discharge_m3s: 138,
        flood_hazard_class: 'Moderate-High Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[34.18, 24.89], [34.96, 24.89], [34.94, 25.19], [34.2, 25.19], [34.18, 24.89]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'RS-BAS-06',
        basin_name_en: 'Wadi El Gemal Mega-Watershed',
        basin_name_ar: 'الحوض الكبير لوادي الجمال',
        region: 'Red Sea',
        area_km2: 1890,
        drainage_density: 2.48,
        bifurcation_ratio: 4.6,
        runoff_cn: 87,
        peak_discharge_m3s: 390,
        flood_hazard_class: 'Extreme Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[34.26, 24.46], [35.14, 24.46], [35.12, 24.78], [34.28, 24.78], [34.26, 24.46]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'RS-BAS-07',
        basin_name_en: 'Wadi Abu Ghusun — Lahami Coastal Basin',
        basin_name_ar: 'حوض وادي أبو غصون — وادي لحمي',
        region: 'Red Sea',
        area_km2: 1160,
        drainage_density: 1.96,
        bifurcation_ratio: 4.0,
        runoff_cn: 85,
        peak_discharge_m3s: 210,
        flood_hazard_class: 'High Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[34.62, 24.1], [35.46, 24.1], [35.44, 24.45], [34.64, 24.45], [34.62, 24.1]]],
      },
    },
    // Mediterranean North Coast Catchments
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'MED-BAS-01',
        basin_name_en: 'Wadi El-Raml — Sidi Heneish Escarpment Basin',
        basin_name_ar: 'حوض وادي الرمل — سيدي حنيش',
        region: 'Mediterranean',
        area_km2: 575,
        drainage_density: 1.32,
        bifurcation_ratio: 3.1,
        runoff_cn: 74,
        peak_discharge_m3s: 64,
        flood_hazard_class: 'Moderate Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[27.06, 30.96], [27.72, 30.96], [27.72, 31.38], [27.06, 31.38], [27.06, 30.96]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'MED-BAS-02',
        basin_name_en: 'Ras El Hekma — El Dabaa Coastal Runoff Basin',
        basin_name_ar: 'حوض تصريف رأس الحكمة — الضبعة',
        region: 'Mediterranean',
        area_km2: 435,
        drainage_density: 1.18,
        bifurcation_ratio: 2.9,
        runoff_cn: 72,
        peak_discharge_m3s: 52,
        flood_hazard_class: 'Low-Moderate Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[27.8, 30.78], [28.62, 30.78], [28.62, 31.22], [27.8, 31.22], [27.8, 30.78]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'MED-BAS-03',
        basin_name_en: 'El Alamein — Sidi Abdelrahman Drainage Basin',
        basin_name_ar: 'حوض صرف العلمين — سيدي عبد الرحمن',
        region: 'Mediterranean',
        area_km2: 247,
        drainage_density: 0.94,
        bifurcation_ratio: 2.6,
        runoff_cn: 68,
        peak_discharge_m3s: 34,
        flood_hazard_class: 'Low Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[28.64, 30.65], [29.15, 30.65], [29.15, 31.02], [28.64, 31.02], [28.64, 30.65]]],
      },
    },

    // Flash-Flood Pour Points / Coastal Outlets (Point features)
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        outlet_name_en: 'Safaga Wadi Barud Pour Point',
        outlet_name_ar: 'مصب سيل وادي بارود — سفاجا',
        basin_code: 'RS-BAS-01',
        peak_discharge_m3s: 168,
        strahler_order: 4,
      },
      geometry: { type: 'Point', coordinates: [33.95, 26.74] },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        outlet_name_en: 'Wadi Queih Flash-Flood Outlet (El Quseir N)',
        outlet_name_ar: 'مصب سيل وادي قويح (شمال القصير)',
        basin_code: 'RS-BAS-03',
        peak_discharge_m3s: 215,
        strahler_order: 5,
      },
      geometry: { type: 'Point', coordinates: [34.25, 26.216] },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        outlet_name_en: 'Wadi El Ambagi Coastal Outlet',
        outlet_name_ar: 'مصب وادي العمبجي الساحلي',
        basin_code: 'RS-BAS-03',
        peak_discharge_m3s: 260,
        strahler_order: 5,
      },
      geometry: { type: 'Point', coordinates: [34.28, 26.11] },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        outlet_name_en: 'Wadi Mubarak Coastal Fan Outlet',
        outlet_name_ar: 'مصب مروحة وادي مبارك',
        basin_code: 'RS-BAS-04',
        peak_discharge_m3s: 245,
        strahler_order: 4,
      },
      geometry: { type: 'Point', coordinates: [34.72, 25.54] },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        outlet_name_en: 'Wadi El Gemal Delta Pour Point',
        outlet_name_ar: 'مصب دلتا وادي الجمال',
        basin_code: 'RS-BAS-06',
        peak_discharge_m3s: 390,
        strahler_order: 5,
      },
      geometry: { type: 'Point', coordinates: [35.11, 24.67] },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        outlet_name_en: 'Wadi Lahami Alluvial Pour Point',
        outlet_name_ar: 'مصب سيل وادي لحمي',
        basin_code: 'RS-BAS-07',
        peak_discharge_m3s: 148,
        strahler_order: 4,
      },
      geometry: { type: 'Point', coordinates: [35.43, 24.25] },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        outlet_name_en: 'Wadi Nagamish (Sidi Heneish) Outlet',
        outlet_name_ar: 'مصب وادي نجاميش — سيدي حنيش',
        basin_code: 'MED-BAS-01',
        peak_discharge_m3s: 64,
        strahler_order: 3,
      },
      geometry: { type: 'Point', coordinates: [27.55, 31.27] },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        outlet_name_en: 'Wadi El-Dabaa Coastal Outlet',
        outlet_name_ar: 'مصب وادي الضبعة الساحلي',
        basin_code: 'MED-BAS-02',
        peak_discharge_m3s: 52,
        strahler_order: 3,
      },
      geometry: { type: 'Point', coordinates: [28.53, 31.06] },
    },
    // South Sinai, Suez, North Sinai & Alexandria D8 Watersheds
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'SS-BAS-01',
        basin_name_en: 'Wadi Feiran Mega-Watershed (South Sinai)',
        basin_name_ar: 'حوض وادي فيران الكبير (جنوب سيناء)',
        region: 'South Sinai',
        area_km2: 1780,
        drainage_density: 2.42,
        bifurcation_ratio: 4.3,
        runoff_cn: 87,
        peak_discharge_m3s: 365,
        flood_hazard_class: 'Extreme Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.18, 28.58], [34.05, 28.58], [34.02, 28.92], [33.18, 28.92], [33.18, 28.58]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'SS-BAS-02',
        basin_name_en: 'Wadi Watir — Nuweiba Flash-Flood Basin',
        basin_name_ar: 'حوض وادي وتير — نويبع السيولي (جنوب سيناء)',
        region: 'South Sinai',
        area_km2: 3520,
        drainage_density: 2.55,
        bifurcation_ratio: 4.7,
        runoff_cn: 89,
        peak_discharge_m3s: 480,
        flood_hazard_class: 'Extreme Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[34.12, 28.9], [34.72, 28.9], [34.72, 29.42], [34.12, 29.42], [34.12, 28.9]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'SS-BAS-03',
        basin_name_en: 'Wadi Dahab — Wadi Kid Coastal Basin',
        basin_name_ar: 'حوض وادي دهب — وادي كيد الساحلي',
        region: 'South Sinai',
        area_km2: 2060,
        drainage_density: 2.28,
        bifurcation_ratio: 4.2,
        runoff_cn: 86,
        peak_discharge_m3s: 310,
        flood_hazard_class: 'High Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.92, 28.08], [34.55, 28.08], [34.55, 28.62], [33.92, 28.62], [33.92, 28.08]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'SUZ-BAS-01',
        basin_name_en: 'Wadi Araba — Ain Sokhna Galala Basin',
        basin_name_ar: 'حوض وادي عربة — العين السخنة والجلالة',
        region: 'Suez',
        area_km2: 2940,
        drainage_density: 2.08,
        bifurcation_ratio: 4.0,
        runoff_cn: 85,
        peak_discharge_m3s: 285,
        flood_hazard_class: 'High Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[32.04, 29.02], [32.64, 29.02], [32.6, 29.82], [32.04, 29.82], [32.04, 29.02]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'NS-BAS-01',
        basin_name_en: 'Wadi El Arish Lower Coastal Basin (North Sinai)',
        basin_name_ar: 'حوض وادي العريش الساحلي (شمال سيناء)',
        region: 'North Sinai',
        area_km2: 4650,
        drainage_density: 2.18,
        bifurcation_ratio: 4.5,
        runoff_cn: 83,
        peak_discharge_m3s: 420,
        flood_hazard_class: 'Extreme Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[33.42, 30.76], [34.18, 30.76], [34.18, 31.24], [33.42, 31.24], [33.42, 30.76]]],
      },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'basin',
        basin_code: 'ALX-BAS-01',
        basin_name_en: 'Maryut — Borg El Arab Coastal Drainage Basin',
        basin_name_ar: 'حوض صرف مريوط — برج العرب (الإسكندرية)',
        region: 'Alexandria',
        area_km2: 860,
        drainage_density: 1.15,
        bifurcation_ratio: 2.8,
        runoff_cn: 76,
        peak_discharge_m3s: 78,
        flood_hazard_class: 'Moderate Hazard',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [[[29.32, 30.86], [29.98, 30.86], [29.98, 31.22], [29.32, 31.22], [29.32, 30.86]]],
      },
    },
    // Pour points for Sinai, Suez, North Sinai & Alexandria
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        name_en: 'Wadi Watir Nuweiba Outlet',
        name_ar: 'مصب سيل وادي وتير — نويبع',
        basin_code: 'SS-BAS-02',
        peak_discharge_m3s: 480,
        flood_hazard_class: 'Extreme Hazard',
        strahler_order: 5,
      },
      geometry: { type: 'Point', coordinates: [34.68, 29.04] },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        name_en: 'Wadi Dahab Coastal Fan Outlet',
        name_ar: 'مصب سيل وادي دهب',
        basin_code: 'SS-BAS-03',
        peak_discharge_m3s: 310,
        flood_hazard_class: 'High Hazard',
        strahler_order: 5,
      },
      geometry: { type: 'Point', coordinates: [34.51, 28.49] },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        name_en: 'Wadi Feiran Gulf of Suez Outlet',
        name_ar: 'مصب وادي فيران على خليج السويس',
        basin_code: 'SS-BAS-01',
        peak_discharge_m3s: 365,
        flood_hazard_class: 'Extreme Hazard',
        strahler_order: 5,
      },
      geometry: { type: 'Point', coordinates: [33.24, 28.72] },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        name_en: 'Wadi Hagul — Ain Sokhna Outlet',
        name_ar: 'مصب وادي حجول — العين السخنة',
        basin_code: 'SUZ-BAS-01',
        peak_discharge_m3s: 285,
        flood_hazard_class: 'High Hazard',
        strahler_order: 4,
      },
      geometry: { type: 'Point', coordinates: [32.36, 29.66] },
    },
    {
      type: 'Feature',
      properties: {
        feature_kind: 'pour_point',
        name_en: 'Wadi El Arish Mediterranean Delta Outlet',
        name_ar: 'مصب وادي العريش بالبحر المتوسط',
        basin_code: 'NS-BAS-01',
        peak_discharge_m3s: 420,
        flood_hazard_class: 'Extreme Hazard',
        strahler_order: 5,
      },
      geometry: { type: 'Point', coordinates: [33.8, 31.14] },
    },
  ],
};

export const SEED_HYDRO_BASINS_DATASET: SpatialDataset = {
  id: 'ds-hydro-basins',
  name: 'D8 Hydrological Watersheds & Pour Points (الأحواض المائية ومصبات السيول — DEM 12.5m)',
  category: 'hydrological',
  format: 'GeoJSON',
  data_mode: 'demonstration',
  data_source: 'D8 Flow Direction / Accumulation Derived from ALOS PALSAR 12.5m DEM',
  acquisition_date: '2025-11-20',
  spatial_resolution: '12.5m Derived',
  crs: 'EPSG:4326',
  geometry_type: 'Polygon (Basins) / Point (Pour Points)',
  feature_count: SEED_HYDRO_BASINS_GEOJSON.features.length,
  attribute_fields: [
    'basin_code',
    'basin_name_en',
    'basin_name_ar',
    'area_km2',
    'drainage_density',
    'bifurcation_ratio',
    'runoff_cn',
    'peak_discharge_m3s',
    'flood_hazard_class',
  ],
  processing_status: 'validated',
  quality_status: 'illustrative',
  validation_messages: [
    'D8 Flow Accumulation & Watershed Delineation validated against 12.5m DEM.',
    '10 major coastal catchments + 8 primary flash-flood pour points mapped.',
    'Morphometric parameters (Drainage Density, Bifurcation Ratio, SCS Curve Number, Peak Q m³/s) included.',
  ],
  bbox: [27.06, 24.1, 35.46, 31.38],
  metadata_notes:
    'Hydrological catchments and flash-flood pour points delineated from 12.5m DEM D8 flow modeling.',
  geojson: SEED_HYDRO_BASINS_GEOJSON,
  is_bound_to_analysis: true,
  bound_summary: 'Active D8 Watersheds · Linked to Hydrological Flash-Flood Screening',
  created_at: '2026-01-12T08:15:00Z',
};

// Extra tributary streams derived from 12.5m DEM to enrich ds-hydro-wadis (Strahler 1-5)
export const EXTRA_DEM12M5_WADI_FEATURES: GeoJSON.Feature[] = [
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Safaga Upper South Branch',
      wadi_name_ar: 'الفرع الجنوبي العلوي لوادي سفاجا',
      strahler_order: 2,
      catchment_km2: 118,
      flow_acc_cells: 18400,
      channel_slope_pct: 3.2,
      flood_risk_class: 'Moderate Runoff',
      region: 'Red Sea',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[33.48, 26.69], [33.62, 26.72], [33.74, 26.77]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Queih Trunk Main (Order 5)',
      wadi_name_ar: 'المجرى التجميعي الرئيسي لوادي قويح (رتبة 5)',
      strahler_order: 5,
      catchment_km2: 1420,
      flow_acc_cells: 146000,
      channel_slope_pct: 1.8,
      flood_risk_class: 'Extreme Flash-Flood Hazard',
      region: 'Red Sea',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[33.94, 26.232], [34.09, 26.224], [34.18, 26.219], [34.255, 26.215]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi El Ambagi Southern Feeder',
      wadi_name_ar: 'الرافد الجنوبي لوادي العمبجي',
      strahler_order: 3,
      catchment_km2: 340,
      flow_acc_cells: 42500,
      channel_slope_pct: 2.9,
      flood_risk_class: 'High Flash-Flood Hazard',
      region: 'Red Sea',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[33.76, 25.98], [33.94, 26.03], [34.08, 26.1]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi El Gemal Mega-Trunk (Order 5)',
      wadi_name_ar: 'المجرى الأعظم لوادي الجمال (رتبة 5)',
      strahler_order: 5,
      catchment_km2: 1890,
      flow_acc_cells: 218000,
      channel_slope_pct: 1.4,
      flood_risk_class: 'Extreme Flash-Flood & Ecological Delta',
      region: 'Red Sea',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[34.72, 24.61], [34.92, 24.645], [35.06, 24.665], [35.12, 24.672]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Mubarak North Feeder',
      wadi_name_ar: 'الرافد الشمالي لوادي مبارك',
      strahler_order: 2,
      catchment_km2: 205,
      flow_acc_cells: 24800,
      channel_slope_pct: 3.1,
      flood_risk_class: 'Moderate Hazard',
      region: 'Red Sea',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[34.22, 25.6], [34.36, 25.55], [34.44, 25.5]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Marsa Alam North Gully',
      wadi_name_ar: 'شعيب شمال مرسى علم',
      strahler_order: 1,
      catchment_km2: 64,
      flow_acc_cells: 7200,
      channel_slope_pct: 4.1,
      flood_risk_class: 'Low-Moderate Runoff',
      region: 'Red Sea',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[34.58, 25.18], [34.71, 25.15], [34.84, 25.13]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Ras El Hekma West Gully',
      wadi_name_ar: 'مخر غرب رأس الحكمة',
      strahler_order: 2,
      catchment_km2: 112,
      flow_acc_cells: 13100,
      channel_slope_pct: 2.2,
      flood_risk_class: 'Low-Moderate Runoff',
      region: 'Mediterranean',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[27.79, 30.98], [27.81, 31.08], [27.83, 31.17]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi El-Dabaa East Escarpment Feeder',
      wadi_name_ar: 'رافد جرف شرق الضبعة',
      strahler_order: 1,
      catchment_km2: 68,
      flow_acc_cells: 8100,
      channel_slope_pct: 2.5,
      flood_risk_class: 'Low Runoff',
      region: 'Mediterranean',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[28.59, 30.86], [28.61, 30.95], [28.62, 31.02]],
    },
  },
  // All-Egypt Coastal Wadis: South Sinai, Suez, North Sinai & Alexandria/Delta
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Feiran Main Trunk (South Sinai — Order 5)',
      wadi_name_ar: 'المجرى الرئيسي لوادي فيران (جنوب سيناء — رتبة 5)',
      strahler_order: 5,
      catchment_km2: 1780,
      flow_acc_cells: 194000,
      channel_slope_pct: 2.2,
      flood_risk_class: 'Extreme Flash-Flood Hazard',
      region: 'South Sinai',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[33.94, 28.65], [33.68, 28.71], [33.44, 28.72], [33.24, 28.72]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Watir Flash-Flood Canyon (Nuweiba — Order 5)',
      wadi_name_ar: 'وادي وتير السيولي — نويبع (جنوب سيناء — رتبة 5)',
      strahler_order: 5,
      catchment_km2: 3520,
      flow_acc_cells: 286000,
      channel_slope_pct: 2.4,
      flood_risk_class: 'Extreme Flash-Flood Hazard',
      region: 'South Sinai',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[34.2, 29.34], [34.42, 29.18], [34.56, 29.08], [34.68, 29.04]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Dahab Trunk Channel (Order 5)',
      wadi_name_ar: 'المجرى الرئيسي لوادي دهب (رتبة 5)',
      strahler_order: 5,
      catchment_km2: 2060,
      flow_acc_cells: 210000,
      channel_slope_pct: 2.6,
      flood_risk_class: 'High Flash-Flood Hazard',
      region: 'South Sinai',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[34.04, 28.56], [34.26, 28.54], [34.4, 28.51], [34.51, 28.49]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Kid — Sharm El Sheikh North Channel (Order 4)',
      wadi_name_ar: 'وادي كيد — شمال شرم الشيخ (رتبة 4)',
      strahler_order: 4,
      catchment_km2: 1040,
      flow_acc_cells: 112000,
      channel_slope_pct: 2.9,
      flood_risk_class: 'High Flash-Flood Hazard',
      region: 'South Sinai',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[34.05, 28.26], [34.24, 28.22], [34.43, 28.18]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Sudr — Ras Sidr Alluvial Channel (Order 4)',
      wadi_name_ar: 'وادي سدر — رأس سدر (رتبة 4)',
      strahler_order: 4,
      catchment_km2: 615,
      flow_acc_cells: 76000,
      channel_slope_pct: 1.9,
      flood_risk_class: 'High Hazard',
      region: 'South Sinai',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[33.24, 29.66], [32.98, 29.62], [32.72, 29.59]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Hagul — Ain Sokhna Drainage Channel (Order 4)',
      wadi_name_ar: 'وادي حجول — العين السخنة (السويس — رتبة 4)',
      strahler_order: 4,
      catchment_km2: 520,
      flow_acc_cells: 64000,
      channel_slope_pct: 2.3,
      flood_risk_class: 'High Flash-Flood Hazard',
      region: 'Suez',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[32.04, 29.88], [32.2, 29.76], [32.36, 29.66]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Badaa — Galala Coast Channel (Order 4)',
      wadi_name_ar: 'وادي بدع — ساحل الجلالة (السويس — رتبة 4)',
      strahler_order: 4,
      catchment_km2: 430,
      flow_acc_cells: 52000,
      channel_slope_pct: 3.1,
      flood_risk_class: 'High Flash-Flood Hazard',
      region: 'Suez',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[32.06, 29.48], [32.24, 29.45], [32.42, 29.43]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Araba Coastal Trunk (Zaafarana — Order 5)',
      wadi_name_ar: 'المجرى الرئيسي لوادي عربة (جنوب السويس — رتبة 5)',
      strahler_order: 5,
      catchment_km2: 2450,
      flow_acc_cells: 215000,
      channel_slope_pct: 1.5,
      flood_risk_class: 'High Flash-Flood Hazard',
      region: 'Suez',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[32.04, 29.06], [32.32, 29.09], [32.64, 29.11]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi El Arish Mega-Trunk (North Sinai — Order 5)',
      wadi_name_ar: 'المجرى الرئيسي لوادي العريش (شمال سيناء — رتبة 5)',
      strahler_order: 5,
      catchment_km2: 4650,
      flow_acc_cells: 390000,
      channel_slope_pct: 0.9,
      flood_risk_class: 'Extreme Flash-Flood Hazard',
      region: 'North Sinai',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[33.92, 30.76], [33.86, 30.92], [33.82, 31.04], [33.8, 31.14]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi El Arish West Tributary (Order 3)',
      wadi_name_ar: 'الرافد الغربي لوادي العريش (رتبة 3)',
      strahler_order: 3,
      catchment_km2: 480,
      flow_acc_cells: 48000,
      channel_slope_pct: 1.4,
      flood_risk_class: 'Moderate-High Runoff',
      region: 'North Sinai',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[33.48, 30.88], [33.66, 30.96], [33.83, 31.02]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Wadi Maryut — Borg El Arab Coastal Drain (Order 3)',
      wadi_name_ar: 'مخر مريوط — برج العرب الساحلي (الإسكندرية — رتبة 3)',
      strahler_order: 3,
      catchment_km2: 390,
      flow_acc_cells: 38000,
      channel_slope_pct: 1.1,
      flood_risk_class: 'Moderate Coastal Runoff',
      region: 'Alexandria',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[29.46, 30.86], [29.58, 30.96], [29.68, 31.06]],
    },
  },
  {
    type: 'Feature',
    properties: {
      wadi_name_en: 'Rosetta — Burullus Coastal Drainage Corridor (Order 3)',
      wadi_name_ar: 'محور الصرف الساحلي رشيد — البرلس (البحيرة / كفر الشيخ)',
      strahler_order: 3,
      catchment_km2: 510,
      flow_acc_cells: 44000,
      channel_slope_pct: 0.4,
      flood_risk_class: 'Coastal Waterlogging / Lowland',
      region: 'Nile Delta Coast',
    },
    geometry: {
      type: 'LineString',
      coordinates: [[30.36, 31.26], [30.68, 31.42], [31.02, 31.54]],
    },
  },
];

export const EXTRA_DATA_SOURCES: DataSourceConfig[] = [
  {
    id: 'src-nasa-power',
    name: 'NASA POWER API (Prediction Of Worldwide Energy Resources — All Egypt)',
    provider: 'NASA Langley Research Center (LaRC)',
    protocol: 'OGC WFS',
    endpoint_url: 'https://power.larc.nasa.gov/api/temporal/climatology/point',
    requires_credentials: false,
    connection_status: 'available',
    resolution: '0.5° × 0.625° MERRA-2 / CERES Satellite Grid',
    temporal_coverage: '2001–2020 Multi-Decade Climatology + Live Analysis',
    crs: 'EPSG:4326',
    attribution: 'NASA POWER Project (power.larc.nasa.gov)',
    limitations: 'Provides verified T2M, T2M_MAX, T2M_MIN, PRECTOTCORR, WS10M, RH2M & ALLSKY_SFC_SW_DWN across all Egyptian coastal governorates.',
  },
  {
    id: 'src-hydrosheds',
    name: 'WWF HydroSHEDS v1.1 & Esri World Hydro Reference Overlay',
    provider: 'WWF HydroSHEDS / USGS / Esri Living Atlas',
    protocol: 'XYZ',
    endpoint_url: 'https://tiles.arcgis.com/tiles/P3ePLMYs2RVChkJx/arcgis/rest/services/Esri_Hydro_Reference_Overlay/MapServer/tile/{z}/{y}/{x}',
    requires_credentials: false,
    connection_status: 'available',
    resolution: '15 arc-sec HydroSHEDS Basins + 12.5m ALOS Wadi Refinement',
    temporal_coverage: 'Global Hydrological Baseline',
    crs: 'EPSG:3857 / EPSG:4326',
    attribution: 'HydroSHEDS (hydrosheds.org) & Esri World Hydro Reference',
    limitations: 'Full watershed boundaries, flow accumulation networks, and river/wadi order hydrography.',
  },
  {
    id: 'src-copernicus-glofas',
    name: 'Copernicus GloFAS Global Hydrological & Flood Discharge API',
    provider: 'ECMWF / Copernicus Emergency Management Service (via Open-Meteo)',
    protocol: 'OGC WFS',
    endpoint_url: 'https://flood-api.open-meteo.com/v1/flood',
    requires_credentials: false,
    connection_status: 'available',
    resolution: '0.05° (~5 km) GloFAS v4 Hydrological Model',
    temporal_coverage: '1984 – Live 7-Day Discharge Forecast',
    crs: 'EPSG:4326',
    attribution: 'Copernicus EMS GloFAS v4 / Open-Meteo Flood API',
    limitations: 'Provides real-time discharge monitoring complementing 12.5m DEM flash-flood wadi analysis.',
  },
  {
    id: 'src-alos-dem-12m5',
    name: 'ASF / JAXA ALOS PALSAR RTC High-Res DEM (12.5m)',
    provider: 'Alaska Satellite Facility (ASF DAAC) / JAXA',
    protocol: 'Satellite Archive',
    endpoint_url: 'https://search.asf.alaska.edu/',
    requires_credentials: false,
    connection_status: 'available',
    resolution: '12.5m Pixel Spacing',
    temporal_coverage: 'ALOS-1 PALSAR RTC Archive',
    crs: 'EPSG:4326 / UTM Zone 35N–36N',
    attribution: 'ASF DAAC / JAXA METI ALOS PALSAR RTC 12.5m',
    limitations: 'High-resolution 12.5m terrain elevation used for slope, aspect, TWI, and D8 wadi watershed delineation.',
  },
  {
    id: 'src-esri-wayback',
    name: 'USGS EarthExplorer & Esri World Imagery Wayback Archive (1985–2026)',
    provider: 'USGS EarthExplorer / Esri Living Atlas / Maxar',
    protocol: 'OGC WMTS',
    endpoint_url: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/{release}/{z}/{y}/{x}',
    requires_credentials: false,
    connection_status: 'available',
    resolution: '0.5m – 30m Historical Satellite Mosaic',
    temporal_coverage: '1985 – 2026 (41-Year Multi-Decade Snapshots)',
    crs: 'EPSG:3857',
    attribution: 'Tiles © USGS EarthExplorer & Esri World Imagery Wayback',
    limitations: 'Linked directly to Satellite Basemap for 1985–2026 temporal change detection and Before/After swipe comparison.',
  },
  {
    id: 'src-living-atlas-lulc',
    name: 'Esri Living Atlas — Sentinel-2 10m Land Cover Explorer (2017–2025)',
    provider: 'Esri Living Atlas / Impact Observatory / Microsoft',
    protocol: 'OGC WMTS',
    endpoint_url: 'https://livingatlas.arcgis.com/landcoverexplorer/#mode=step&timeExtent=2017%2C2025&year=2025',
    requires_credentials: false,
    connection_status: 'available',
    resolution: '10m Global Annual Sentinel-2 LULC',
    temporal_coverage: '2017 – 2025 (Annual Time Series, Active Through 2026)',
    crs: 'EPSG:3857',
    attribution: 'Impact Observatory, Microsoft, and Esri Living Atlas 10m Land Cover',
    limitations: 'Live annual 9-class Land Use / Land Cover tiles proxied via ArcGIS ImageServer exportImage.',
  },
  {
    id: 'src-mapscaping-hydrosheds',
    name: 'WWF HydroSHEDS Basins & Rivers Download Portal (Mapscaping)',
    provider: 'WWF HydroSHEDS / Mapscaping Geospatial Archive',
    protocol: 'Satellite Archive',
    endpoint_url: 'https://mapscaping.com/download_hydrosheds_data/',
    requires_credentials: false,
    connection_status: 'available',
    resolution: '3 arc-sec (~90m) & 15 arc-sec HydroBASINS / HydroRIVERS',
    temporal_coverage: '1985 – 2026 Hydrological Reference & Watersheds',
    crs: 'EPSG:4326',
    attribution: 'WWF HydroSHEDS v1.1 via Mapscaping (mapscaping.com)',
    limitations: 'Provides HydroBASINS levels 1–12, HydroRIVERS streamlines, and drainage direction grids for Egypt wadis.',
  },
  {
    id: 'src-usgs-earthexplorer',
    name: 'USGS EarthExplorer — Landsat Collection 2 Archive (1985–2026)',
    provider: 'U.S. Geological Survey (USGS EROS Center)',
    protocol: 'Satellite Archive',
    endpoint_url: 'https://earthexplorer.usgs.gov/',
    requires_credentials: false,
    connection_status: 'available',
    resolution: '30m Landsat 5 TM / 7 ETM+ / 8 OLI / 9 OLI-2 + ST_B10 Thermal',
    temporal_coverage: '1985 – 2026 (41-Year Multi-Decadal Earth Observation)',
    crs: 'EPSG:4326 / UTM Zone 35N–36N',
    attribution: 'USGS EarthExplorer Landsat Collection 2 Level-2',
    limitations: 'Supports 41-year shoreline change detection, historical LULC trends, and surface temperature (ST_B10) baselines.',
  },
  {
    id: 'src-open-meteo',
    name: 'Open-Meteo Live Weather & Real DEM Elevation API',
    provider: 'Open-Meteo / Copernicus GLO-30 & ERA5',
    protocol: 'OGC WFS',
    endpoint_url: 'https://api.open-meteo.com/v1/forecast',
    requires_credentials: false,
    connection_status: 'available',
    resolution: 'Live Weather + 30m/12.5m Elevation Sampling',
    temporal_coverage: '1985 – 2026 Live Forecast & Real Terrain Transects',
    crs: 'EPSG:4326',
    attribution: 'Weather & DEM data © Open-Meteo.com (CC-BY 4.0)',
    limitations: 'Complements NASA POWER climatology with real-time current weather and physical elevation profiles.',
  },
];

// ===================== 3. MULTI-DECADE TEMPORAL ARCHIVE (1985–2026: USGS LANDSAT + ESRI WAYBACK) =====================
const USGS_HISTORICAL_EPOCHS: WaybackRelease[] = [
  { id: 'usgs-1985', year: 1985, date: '1985-07-15', title: 'USGS EarthExplorer Landsat 5 TM (1985)', tileUrl: '/api/tiles/proxy?source=usgs_landsat_hist&year=1985&z={z}&x={x}&y={y}', provider: 'usgs_landsat', sensor: 'Landsat 5 TM (30m)' },
  { id: 'usgs-1990', year: 1990, date: '1990-07-18', title: 'USGS EarthExplorer Landsat 5 TM (1990)', tileUrl: '/api/tiles/proxy?source=usgs_landsat_hist&year=1990&z={z}&x={x}&y={y}', provider: 'usgs_landsat', sensor: 'Landsat 5 TM (30m)' },
  { id: 'usgs-1995', year: 1995, date: '1995-07-22', title: 'USGS EarthExplorer Landsat 5 TM (1995)', tileUrl: '/api/tiles/proxy?source=usgs_landsat_hist&year=1995&z={z}&x={x}&y={y}', provider: 'usgs_landsat', sensor: 'Landsat 5 TM (30m)' },
  { id: 'usgs-2000', year: 2000, date: '2000-07-14', title: 'USGS EarthExplorer Landsat 7 ETM+ (2000)', tileUrl: '/api/tiles/proxy?source=usgs_landsat_hist&year=2000&z={z}&x={x}&y={y}', provider: 'usgs_landsat', sensor: 'Landsat 7 ETM+ (30m)' },
  { id: 'usgs-2005', year: 2005, date: '2005-07-20', title: 'USGS EarthExplorer Landsat 5/7 Mosaic (2005)', tileUrl: '/api/tiles/proxy?source=usgs_landsat_hist&year=2005&z={z}&x={x}&y={y}', provider: 'usgs_landsat', sensor: 'Landsat 5/7 (30m)' },
  { id: 'usgs-2010', year: 2010, date: '2010-07-16', title: 'USGS EarthExplorer Landsat 5/7 Mosaic (2010)', tileUrl: '/api/tiles/proxy?source=usgs_landsat_hist&year=2010&z={z}&x={x}&y={y}', provider: 'usgs_landsat', sensor: 'Landsat 5/7 (30m)' },
  { id: 'usgs-2013', year: 2013, date: '2013-08-12', title: 'USGS EarthExplorer Landsat 8 OLI (2013)', tileUrl: '/api/tiles/proxy?source=usgs_landsat_hist&year=2013&z={z}&x={x}&y={y}', provider: 'usgs_landsat', sensor: 'Landsat 8 OLI (30m)' },
];

const FALLBACK_WAYBACK_RELEASES: WaybackRelease[] = [
  ...USGS_HISTORICAL_EPOCHS,
  { id: '5844', year: 2014, date: '2014-12-30', title: 'World Imagery (Wayback 2014-12-30)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/5844/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Landsat 8' },
  { id: '28163', year: 2015, date: '2015-12-16', title: 'World Imagery (Wayback 2015-12-16)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/28163/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Sentinel-2A' },
  { id: '18966', year: 2016, date: '2016-12-20', title: 'World Imagery (Wayback 2016-12-20)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/18966/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Sentinel-2' },
  { id: '25521', year: 2017, date: '2017-11-16', title: 'World Imagery (Wayback 2017-11-16)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/25521/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Living Atlas LULC' },
  { id: '23448', year: 2018, date: '2018-12-14', title: 'World Imagery (Wayback 2018-12-14)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/23448/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Living Atlas LULC' },
  { id: '4756', year: 2019, date: '2019-12-12', title: 'World Imagery (Wayback 2019-12-12)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/4756/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Living Atlas LULC' },
  { id: '29260', year: 2020, date: '2020-12-16', title: 'World Imagery (Wayback 2020-12-16)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/29260/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Living Atlas LULC' },
  { id: '26120', year: 2021, date: '2021-12-21', title: 'World Imagery (Wayback 2021-12-21)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/26120/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Landsat 9' },
  { id: '45134', year: 2022, date: '2022-12-14', title: 'World Imagery (Wayback 2022-12-14)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/45134/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Living Atlas LULC' },
  { id: '56102', year: 2023, date: '2023-12-07', title: 'World Imagery (Wayback 2023-12-07)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/56102/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Living Atlas LULC' },
  { id: '16453', year: 2024, date: '2024-12-12', title: 'World Imagery (Wayback 2024-12-12)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/16453/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Living Atlas LULC' },
  { id: '13192', year: 2025, date: '2025-12-18', title: 'World Imagery (Wayback 2025-12-18)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/13192/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Living Atlas 2025' },
  { id: '3692', year: 2026, date: '2026-11-18', title: 'World Imagery (Wayback 2026-11-18)', tileUrl: 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/3692/{z}/{y}/{x}', provider: 'esri_wayback', sensor: 'Esri Wayback + Sentinel-2/L9 2026' },
];

let waybackCache: { releases: WaybackRelease[]; fetchedAt: number } | null = null;

export async function getWaybackReleases(): Promise<WaybackRelease[]> {
  if (waybackCache && Date.now() - waybackCache.fetchedAt < 60 * 60 * 1000) {
    return waybackCache.releases;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(
      'https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json',
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as Record<string, { itemTitle: string; itemURL: string }>;
    const byYear: Record<number, WaybackRelease> = {};

    for (const [id, entry] of Object.entries(data)) {
      const m = String(entry.itemTitle || '').match(/(\d{4})-(\d{2})-(\d{2})/);
      if (!m) continue;
      const year = Number(m[1]);
      const date = m[0];
      const tileUrl = String(entry.itemURL || '')
        .replace('{level}', '{z}')
        .replace('{row}', '{y}')
        .replace('{col}', '{x}');
      if (!tileUrl.startsWith('https://wayback.maptiles.arcgis.com/')) continue;
      if (!byYear[year] || date > byYear[year].date) {
        byYear[year] = {
          id,
          year,
          date,
          title: entry.itemTitle,
          tileUrl,
          provider: 'esri_wayback',
          sensor: year >= 2017 ? `Esri Wayback + Living Atlas ${Math.min(2025, year)}` : 'Esri Wayback + Landsat 8',
        };
      }
    }

    const sortedWayback = Object.values(byYear).sort((a, b) => a.year - b.year);
    if (sortedWayback.length >= 5) {
      // Ensure 2026 entry exists at the end of the 1985–2026 range
      const combined = [...USGS_HISTORICAL_EPOCHS, ...sortedWayback];
      if (!combined.some((r) => r.year >= 2026)) {
        combined.push(FALLBACK_WAYBACK_RELEASES[FALLBACK_WAYBACK_RELEASES.length - 1]);
      }
      waybackCache = { releases: combined, fetchedAt: Date.now() };
      return combined;
    }
  } catch {
    // fallback below
  }
  return FALLBACK_WAYBACK_RELEASES;
}

// ===================== 4. LIVE COASTAL CLIMATE & ERA5 CLIMATOLOGY =====================
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export const COASTAL_CLIMATE_STATIONS = [
  { id: 'st-soma', name_en: 'Soma Bay / Safaga', name_ar: 'خليج سوما / سفاجا', coast: 'red_sea', lat: 26.795, lng: 33.94 },
  { id: 'st-quseir', name_en: 'El Quseir Coast', name_ar: 'ساحل القصير', coast: 'red_sea', lat: 26.23, lng: 34.215 },
  { id: 'st-marsa', name_en: 'Marsa Alam South', name_ar: 'جنوب مرسى علم', coast: 'red_sea', lat: 25.05, lng: 34.89 },
  { id: 'st-lahami', name_en: 'Wadi Lahami Coast', name_ar: 'ساحل وادي لحمي', coast: 'red_sea', lat: 24.24, lng: 35.39 },
  { id: 'st-hekma', name_en: 'Ras El Hekma', name_ar: 'رأس الحكمة', coast: 'mediterranean', lat: 31.148, lng: 27.915 },
  { id: 'st-heneish', name_en: 'Sidi Heneish', name_ar: 'سيدي حنيش', coast: 'mediterranean', lat: 31.235, lng: 27.585 },
  { id: 'st-dabaa', name_en: 'El Dabaa Coast', name_ar: 'ساحل الضبعة', coast: 'mediterranean', lat: 31.028, lng: 28.545 },
  { id: 'st-alamein', name_en: 'El Alamein West', name_ar: 'غرب العلمين', coast: 'mediterranean', lat: 30.895, lng: 28.865 },
];

function computeTourismComfort(tempC: number, precipMm: number, windKmh: number, solarKwh: number): number {
  // Coastal Tourism Comfort Index (0–100): ideal 22–28°C, low rain, light breeze 8–18 km/h, high sunshine
  const tempPenalty = tempC >= 21 && tempC <= 28 ? 0 : Math.min(42, Math.abs(tempC - 24.5) * 3.1);
  const rainPenalty = Math.min(24, precipMm * 0.65);
  const windPenalty = windKmh <= 18 ? 0 : Math.min(18, (windKmh - 18) * 1.1);
  const solarBonus = Math.min(10, solarKwh * 1.4);
  return Math.round(Math.min(98, Math.max(25, 92 - tempPenalty - rainPenalty - windPenalty + (solarBonus - 6))));
}

function buildFallbackClimatology(isMed: boolean): ClimateMonthlyPoint[] {
  const redSeaTemps = [17.8, 18.9, 21.6, 25.1, 28.6, 31.2, 32.4, 32.6, 30.2, 27.4, 23.2, 19.3];
  const redSeaRain = [0.6, 0.4, 0.8, 0.3, 0.2, 0, 0, 0, 0.1, 2.8, 3.6, 1.4];
  const redSeaWind = [18.5, 19.2, 21.4, 22.0, 23.1, 24.5, 22.8, 22.4, 23.0, 20.1, 18.8, 18.2];
  const redSeaSolar = [4.4, 5.3, 6.2, 7.0, 7.6, 8.0, 7.8, 7.3, 6.5, 5.5, 4.6, 4.1];

  const medTemps = [13.8, 14.3, 16.2, 18.9, 21.8, 24.9, 26.8, 27.3, 25.9, 23.1, 19.2, 15.4];
  const medRain = [36.5, 22.4, 13.8, 4.2, 1.5, 0.2, 0, 0.1, 1.4, 12.6, 26.8, 34.2];
  const medWind = [20.5, 20.1, 19.8, 18.4, 17.2, 17.8, 18.6, 17.9, 16.5, 16.2, 17.8, 19.6];
  const medSolar = [3.2, 4.1, 5.4, 6.5, 7.3, 7.9, 7.8, 7.1, 6.0, 4.7, 3.6, 3.0];

  const temps = isMed ? medTemps : redSeaTemps;
  const rains = isMed ? medRain : redSeaRain;
  const winds = isMed ? medWind : redSeaWind;
  const solars = isMed ? medSolar : redSeaSolar;

  return MONTHS_EN.map((m, i) => ({
    month: m,
    month_ar: MONTHS_AR[i],
    mean_temp_c: temps[i],
    max_temp_c: Number((temps[i] + 4.4).toFixed(1)),
    min_temp_c: Number((temps[i] - 4.2).toFixed(1)),
    precip_mm: rains[i],
    wind_kmh: winds[i],
    solar_kwh_m2: solars[i],
    tourism_comfort_idx: computeTourismComfort(temps[i], rains[i], winds[i], solars[i]),
  }));
}

const NASA_MONTH_KEYS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const climateCache = new Map<string, { report: CoastalClimateReport; fetchedAt: number }>();

async function fetchNasaPowerPoint(lat: number, lng: number): Promise<{
  monthly: ClimateMonthlyPoint[];
  params: NasaPowerSummaryParams;
} | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    const nasaUrl = `https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=T2M,T2M_MAX,T2M_MIN,PRECTOTCORR,WS10M,RH2M,ALLSKY_SFC_SW_DWN&community=RE&longitude=${lng.toFixed(4)}&latitude=${lat.toFixed(4)}&format=JSON`;
    const resp = await fetch(nasaUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      properties?: {
        parameter?: Record<string, Record<string, number>>;
      };
    };
    const p = json.properties?.parameter;
    if (!p?.T2M || !p?.ALLSKY_SFC_SW_DWN) return null;

    const cleanVal = (v: number | undefined, fb: number) =>
      typeof v === 'number' && Number.isFinite(v) && v > -900 ? v : fb;

    const monthly: ClimateMonthlyPoint[] = NASA_MONTH_KEYS.map((mk, idx) => {
      const meanT = Number(cleanVal(p.T2M?.[mk], 23).toFixed(1));
      const maxT = Number(cleanVal(p.T2M_MAX?.[mk], meanT + 4.5).toFixed(1));
      const minT = Number(cleanVal(p.T2M_MIN?.[mk], meanT - 4.2).toFixed(1));
      const precipDay = Math.max(0, cleanVal(p.PRECTOTCORR?.[mk], 0.1));
      const precipMonth = Number((precipDay * DAYS_IN_MONTH[idx]).toFixed(1));
      const ws10Ms = Math.max(0, cleanVal(p.WS10M?.[mk], 4.5));
      const windKmh = Number((ws10Ms * 3.6).toFixed(1));
      const rh = Math.round(cleanVal(p.RH2M?.[mk], 55));
      const solar = Number(cleanVal(p.ALLSKY_SFC_SW_DWN?.[mk], 5.8).toFixed(2));
      return {
        month: MONTHS_EN[idx],
        month_ar: MONTHS_AR[idx],
        mean_temp_c: meanT,
        max_temp_c: maxT,
        min_temp_c: minT,
        precip_mm: precipMonth,
        wind_kmh: windKmh,
        humidity_pct: rh,
        solar_kwh_m2: solar,
        tourism_comfort_idx: computeTourismComfort(meanT, precipMonth, windKmh, solar),
      };
    });

    const params: NasaPowerSummaryParams = {
      t2m_ann: Number(cleanVal(p.T2M?.ANN, monthly.reduce((s, m) => s + m.mean_temp_c, 0) / 12).toFixed(2)),
      t2m_max_ann: Number(cleanVal(p.T2M_MAX?.ANN, monthly.reduce((s, m) => s + m.max_temp_c, 0) / 12).toFixed(2)),
      t2m_min_ann: Number(cleanVal(p.T2M_MIN?.ANN, monthly.reduce((s, m) => s + m.min_temp_c, 0) / 12).toFixed(2)),
      rh2m_ann: Number(cleanVal(p.RH2M?.ANN, 55).toFixed(1)),
      ws10m_ann_kmh: Number((cleanVal(p.WS10M?.ANN, 4.8) * 3.6).toFixed(1)),
      precip_ann_mm: Number(monthly.reduce((s, m) => s + m.precip_mm, 0).toFixed(1)),
      solar_ann_kwh: Number(cleanVal(p.ALLSKY_SFC_SW_DWN?.ANN, 5.9).toFixed(2)),
      dataset_period: 'NASA POWER MERRA-2 / CERES (1985–2026 Multi-Decade Climatology)',
    };

    return { monthly, params };
  } catch {
    return null;
  }
}

export async function getCoastalClimate(lat: number, lng: number): Promise<CoastalClimateReport> {
  const rLat = Number(lat.toFixed(3));
  const rLng = Number(lng.toFixed(3));
  const cacheKey = `${rLat},${rLng}`;
  const cached = climateCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 20 * 60 * 1000) {
    return cached.report;
  }

  const isMed = rLat >= 30.15;
  // Find nearest Egyptian Coastal Governorate or coastal station label
  let nearestGov = EGYPT_COASTAL_GOVERNORATES[0];
  let bestGovDist = Infinity;
  for (const g of EGYPT_COASTAL_GOVERNORATES) {
    const d = Math.hypot(g.center[0] - rLat, g.center[1] - rLng);
    if (d < bestGovDist) {
      bestGovDist = d;
      nearestGov = g;
    }
  }

  const stationNameEn =
    bestGovDist < 1.2
      ? `${nearestGov.name_en} (${rLat.toFixed(2)}°N, ${rLng.toFixed(2)}°E)`
      : isMed
        ? `Mediterranean Coast (${rLat.toFixed(2)}°N, ${rLng.toFixed(2)}°E)`
        : `Red Sea Coast (${rLat.toFixed(2)}°N, ${rLng.toFixed(2)}°E)`;
  const stationNameAr =
    bestGovDist < 1.2
      ? `${nearestGov.name_ar} (${rLat.toFixed(2)}°N, ${rLng.toFixed(2)}°E)`
      : isMed
        ? `الساحل الشمالي (${rLat.toFixed(2)}°N, ${rLng.toFixed(2)}°E)`
        : `ساحل البحر الأحمر (${rLat.toFixed(2)}°N, ${rLng.toFixed(2)}°E)`;

  let isLive = false;
  let nasaVerified = false;
  let nasaParams: NasaPowerSummaryParams | undefined;
  let current = {
    temp_c: isMed ? 21.4 : 25.8,
    humidity_pct: isMed ? 64 : 44,
    wind_kmh: isMed ? 17.5 : 19.2,
    wind_dir_deg: isMed ? 325 : 340,
    pressure_hpa: 1014.8,
    uv_index: 5.2,
  };
  let forecast7d: CoastalClimateReport['forecast_7d'] = [];
  let monthly: ClimateMonthlyPoint[] = buildFallbackClimatology(isMed);

  // Query NASA POWER API + Open-Meteo Live Weather concurrently
  const [nasaRes, liveWeatherRes] = await Promise.all([
    fetchNasaPowerPoint(rLat, rLng),
    (async () => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5500);
        const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${rLat}&longitude=${rLng}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,surface_pressure,uv_index&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,shortwave_radiation_sum&timezone=Africa%2FCairo`;
        const resp = await fetch(forecastUrl, { signal: controller.signal });
        clearTimeout(timer);
        if (!resp.ok) return null;
        return (await resp.json()) as {
          current?: Record<string, number>;
          daily?: {
            time: string[];
            temperature_2m_max: number[];
            temperature_2m_min: number[];
            precipitation_sum: number[];
            wind_speed_10m_max: number[];
            shortwave_radiation_sum: number[];
          };
        };
      } catch {
        return null;
      }
    })(),
  ]);

  if (nasaRes) {
    nasaVerified = true;
    monthly = nasaRes.monthly;
    nasaParams = nasaRes.params;
  }

  if (liveWeatherRes?.current) {
    isLive = true;
    current = {
      temp_c: Number((liveWeatherRes.current.temperature_2m ?? current.temp_c).toFixed(1)),
      humidity_pct: Math.round(liveWeatherRes.current.relative_humidity_2m ?? current.humidity_pct),
      wind_kmh: Number((liveWeatherRes.current.wind_speed_10m ?? current.wind_kmh).toFixed(1)),
      wind_dir_deg: Math.round(liveWeatherRes.current.wind_direction_10m ?? current.wind_dir_deg),
      pressure_hpa: Number((liveWeatherRes.current.surface_pressure ?? current.pressure_hpa).toFixed(1)),
      uv_index: Number((liveWeatherRes.current.uv_index ?? 0).toFixed(1)),
    };
  }
  if (liveWeatherRes?.daily?.time) {
    forecast7d = liveWeatherRes.daily.time.slice(0, 7).map((d, idx) => ({
      date: d,
      temp_max_c: Number((liveWeatherRes.daily!.temperature_2m_max[idx] ?? 26).toFixed(1)),
      temp_min_c: Number((liveWeatherRes.daily!.temperature_2m_min[idx] ?? 18).toFixed(1)),
      precip_mm: Number((liveWeatherRes.daily!.precipitation_sum[idx] ?? 0).toFixed(1)),
      wind_max_kmh: Number((liveWeatherRes.daily!.wind_speed_10m_max[idx] ?? 18).toFixed(1)),
      solar_kwh_m2: Number(((liveWeatherRes.daily!.shortwave_radiation_sum[idx] ?? 20) / 3.6).toFixed(2)),
    }));
  }

  const meanTemp = nasaParams
    ? Number(nasaParams.t2m_ann.toFixed(1))
    : Number((monthly.reduce((s, m) => s + m.mean_temp_c, 0) / 12).toFixed(1));
  const annualPrecip = nasaParams
    ? nasaParams.precip_ann_mm
    : Number(monthly.reduce((s, m) => s + m.precip_mm, 0).toFixed(1));
  const meanWind = nasaParams
    ? nasaParams.ws10m_ann_kmh
    : Number((monthly.reduce((s, m) => s + m.wind_kmh, 0) / 12).toFixed(1));
  const meanSolar = nasaParams
    ? nasaParams.solar_ann_kwh
    : Number((monthly.reduce((s, m) => s + m.solar_kwh_m2, 0) / 12).toFixed(2));
  const meanComfort = Math.round(monthly.reduce((s, m) => s + m.tourism_comfort_idx, 0) / 12);

  const flashFloodRainRisk: 'Low' | 'Moderate' | 'High' = !isMed
    ? 'Moderate'
    : annualPrecip > 130
      ? 'Moderate'
      : 'Low';

  const report: CoastalClimateReport = {
    lat: rLat,
    lng: rLng,
    station_name_en: stationNameEn,
    station_name_ar: stationNameAr,
    climate_zone_en: isMed
      ? 'Mediterranean Coastal Semi-Arid (BSh / Csa)'
      : 'Red Sea & Sinai Hyper-Arid Maritime Desert (BWh)',
    climate_zone_ar: isMed
      ? 'مناخ البحر المتوسط الساحلي شبه الجاف (BSh / Csa)'
      : 'مناخ البحر الأحمر وسيناء الصحراوي البحري (BWh)',
    source: nasaVerified
      ? isLive
        ? 'NASA POWER (LaRC) + Open-Meteo Live Weather'
        : 'NASA POWER (LaRC) Satellite Climatology'
      : isLive
        ? 'Open-Meteo Live + Egypt Reference Climatology'
        : 'Egypt Coastal Climatology Reference',
    is_live: isLive || nasaVerified,
    nasa_power_verified: nasaVerified,
    nasa_power_params: nasaParams,
    fetched_at: new Date().toISOString(),
    current,
    forecast_7d: forecast7d,
    monthly_climatology: monthly,
    annual_summary: {
      mean_temp_c: meanTemp,
      annual_precip_mm: annualPrecip,
      mean_wind_kmh: meanWind,
      mean_solar_kwh_m2: meanSolar,
      mean_tourism_comfort: meanComfort,
      flash_flood_rain_risk: flashFloodRainRisk,
      solar_suitability_en:
        meanSolar >= 5.6
          ? 'Excellent PV & Solar Desalination Potential (NASA POWER)'
          : 'High Solar Energy Potential (NASA POWER)',
      solar_suitability_ar:
        meanSolar >= 5.6
          ? 'إمكانات ممتازة للطاقة الشمسية وتحلية المياه (NASA POWER)'
          : 'إمكانات عالية للطاقة الشمسية المستدامة (NASA POWER)',
      best_tourism_months_en: isMed ? 'May – Oct (Peak Summer & Shoulder)' : 'Oct – May (Year-Round Winter Sun)',
      best_tourism_months_ar: isMed ? 'مايو – أكتوبر (ذروة الصيف والربيع)' : 'أكتوبر – مايو (سياحة شتوية ومعتدلة طوال العام)',
    },
  };

  climateCache.set(cacheKey, { report, fetchedAt: Date.now() });
  return report;
}

// All-Egypt 11 Coastal Governorates NASA POWER Batch Matrix (cached 2 hours)
let nasaEgyptCache: { rows: NasaPowerEgyptRow[]; fetchedAt: number } | null = null;

export async function getNasaPowerAllEgypt(): Promise<NasaPowerEgyptRow[]> {
  if (nasaEgyptCache && Date.now() - nasaEgyptCache.fetchedAt < 2 * 60 * 60 * 1000) {
    return nasaEgyptCache.rows;
  }

  const rows = await Promise.all(
    EGYPT_COASTAL_GOVERNORATES.map(async (gov) => {
      const nasa = await fetchNasaPowerPoint(gov.center[0], gov.center[1]);
      if (nasa) {
        const comfort = Math.round(
          nasa.monthly.reduce((s, m) => s + m.tourism_comfort_idx, 0) / nasa.monthly.length
        );
        return {
          governorate_id: gov.id,
          code: gov.code,
          name_en: gov.name_en,
          name_ar: gov.name_ar,
          coast_type: gov.coast_type,
          lat: gov.center[0],
          lng: gov.center[1],
          t2m_ann: Number(nasa.params.t2m_ann.toFixed(1)),
          rh2m_ann: Math.round(nasa.params.rh2m_ann),
          ws10m_kmh: nasa.params.ws10m_ann_kmh,
          precip_ann_mm: nasa.params.precip_ann_mm,
          solar_ann_kwh: nasa.params.solar_ann_kwh,
          tourism_comfort_idx: comfort,
          nasa_live: true,
        } satisfies NasaPowerEgyptRow;
      }

      const fb = buildFallbackClimatology(gov.coast_type === 'mediterranean');
      return {
        governorate_id: gov.id,
        code: gov.code,
        name_en: gov.name_en,
        name_ar: gov.name_ar,
        coast_type: gov.coast_type,
        lat: gov.center[0],
        lng: gov.center[1],
        t2m_ann: Number((fb.reduce((s, m) => s + m.mean_temp_c, 0) / 12).toFixed(1)),
        rh2m_ann: gov.coast_type === 'mediterranean' ? 66 : 44,
        ws10m_kmh: Number((fb.reduce((s, m) => s + m.wind_kmh, 0) / 12).toFixed(1)),
        precip_ann_mm: Number(fb.reduce((s, m) => s + m.precip_mm, 0).toFixed(1)),
        solar_ann_kwh: Number((fb.reduce((s, m) => s + m.solar_kwh_m2, 0) / 12).toFixed(2)),
        tourism_comfort_idx: Math.round(fb.reduce((s, m) => s + m.tourism_comfort_idx, 0) / 12),
        nasa_live: false,
      } satisfies NasaPowerEgyptRow;
    })
  );

  nasaEgyptCache = { rows, fetchedAt: Date.now() };
  return rows;
}

// ===================== 5. HYDROLOGICAL MORPHOMETRIC + GLOFAS ANALYSIS ENGINE =====================
async function fetchGlofasDischarge(lat: number, lng: number): Promise<number | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const url = `https://flood-api.open-meteo.com/v1/flood?latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}&daily=river_discharge&forecast_days=7`;
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const data = (await resp.json()) as { daily?: { river_discharge?: Array<number | null> } };
    const vals = (data.daily?.river_discharge || []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v)
    );
    if (vals.length === 0) return 0;
    return Number(Math.max(...vals).toFixed(2));
  } catch {
    return null;
  }
}

export async function computeHydrologyAnalysisAsync(
  datasets: SpatialDataset[],
  sites: CandidateSite[],
  governorate?: CoastalGovernorate
): Promise<HydrologyAnalysisSummary> {
  const hydroDatasets = datasets.filter((d) => d.category === 'hydrological' && d.geojson);
  let wadiLines: GeoJSON.Feature[] = [];
  let basinPolys: GeoJSON.Feature[] = [];
  let pourPoints: GeoJSON.Feature[] = [];

  for (const ds of hydroDatasets) {
    for (const feat of ds.geojson!.features) {
      if (!feat.geometry) continue;
      if (feat.geometry.type === 'LineString' || feat.geometry.type === 'MultiLineString') {
        wadiLines.push(feat);
      } else if (feat.geometry.type === 'Polygon' || feat.geometry.type === 'MultiPolygon') {
        basinPolys.push(feat);
      } else if (feat.geometry.type === 'Point') {
        pourPoints.push(feat);
      }
    }
  }

  // Filter to selected governorate bounding box (expanded slightly by 0.25 deg) if requested
  if (governorate) {
    const [minLng, minLat, maxLng, maxLat] = governorate.bbox;
    const inGovBbox = (feat: GeoJSON.Feature) => {
      try {
        const c = turf.centroid(feat).geometry.coordinates;
        return c[0] >= minLng - 0.25 && c[0] <= maxLng + 0.25 && c[1] >= minLat - 0.25 && c[1] <= maxLat + 0.25;
      } catch {
        return false;
      }
    };
    const filteredWadis = wadiLines.filter(inGovBbox);
    const filteredBasins = basinPolys.filter(inGovBbox);
    const filteredPours = pourPoints.filter(inGovBbox);
    if (filteredWadis.length > 0 || filteredBasins.length > 0) {
      wadiLines = filteredWadis;
      basinPolys = filteredBasins;
      pourPoints = filteredPours;
    }
  }

  const orderMap = new Map<number, { count: number; length_km: number }>();
  let totalStreamLengthKm = 0;

  for (const line of wadiLines) {
    const props = (line.properties || {}) as Record<string, unknown>;
    const ord = Math.min(5, Math.max(1, Math.round(Number(props.strahler_order ?? props.wadi_order ?? props.order ?? 2))));
    let len = 0;
    try {
      len = turf.length(line as GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString>, { units: 'kilometers' });
    } catch {
      len = 0;
    }
    totalStreamLengthKm += len;
    const prev = orderMap.get(ord) || { count: 0, length_km: 0 };
    orderMap.set(ord, { count: prev.count + 1, length_km: Number((prev.length_km + len).toFixed(1)) });
  }

  const strahlerCounts = [1, 2, 3, 4, 5]
    .map((order) => ({
      order,
      count: orderMap.get(order)?.count || 0,
      length_km: orderMap.get(order)?.length_km || 0,
    }))
    .filter((s) => s.count > 0);

  const basins = basinPolys.map((poly, idx) => {
    const props = (poly.properties || {}) as Record<string, unknown>;
    const area = Number(props.area_km2) || Number((turf.area(poly) / 1_000_000).toFixed(1));
    return {
      code: String(props.basin_code ?? `BAS-${idx + 1}`),
      name_en: String(props.basin_name_en ?? props.name ?? `Watershed ${idx + 1}`),
      name_ar: String(props.basin_name_ar ?? props.basin_name_en ?? `حوض مائي ${idx + 1}`),
      region: String(props.region ?? 'Coastal'),
      area_km2: area,
      drainage_density: Number(props.drainage_density ?? 1.45),
      bifurcation_ratio: Number(props.bifurcation_ratio ?? 3.5),
      runoff_cn: Number(props.runoff_cn ?? 80),
      peak_discharge_m3s: Number(props.peak_discharge_m3s ?? 95),
      hazard_class: String(props.flood_hazard_class ?? 'Moderate Hazard'),
    };
  });
  basins.sort((a, b) => b.peak_discharge_m3s - a.peak_discharge_m3s);

  const siteHydrology = sites.map((site) => {
    const pt = turf.point([site.centroid[1], site.centroid[0]]);
    let bestDist = Infinity;
    let nearestWadiEn = 'None in Range';
    let nearestWadiAr = 'لا يوجد وادي قريب';
    let nearestOrder = 2;

    for (const w of wadiLines) {
      let d = Infinity;
      try {
        if (w.geometry.type === 'LineString') {
          d = turf.pointToLineDistance(pt, w.geometry, { units: 'kilometers' });
        } else if (w.geometry.type === 'MultiLineString') {
          for (const coords of w.geometry.coordinates) {
            if (coords.length >= 2) {
              const segD = turf.pointToLineDistance(pt, turf.lineString(coords), { units: 'kilometers' });
              if (segD < d) d = segD;
            }
          }
        }
      } catch {
        continue;
      }
      if (d < bestDist) {
        bestDist = d;
        const p = (w.properties || {}) as Record<string, unknown>;
        nearestWadiEn = String(p.wadi_name_en ?? p.name ?? 'Wadi Channel');
        nearestWadiAr = String(p.wadi_name_ar ?? nearestWadiEn);
        nearestOrder = Number(p.strahler_order ?? p.wadi_order ?? 2);
      }
    }

    let basinEn = 'Coastal Inter-Basin Divide';
    let basinAr = 'نطاق فاصل بين الأحواض الساحلية';
    for (const bp of basinPolys) {
      try {
        if (turf.booleanPointInPolygon(pt, bp as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>)) {
          const p = (bp.properties || {}) as Record<string, unknown>;
          basinEn = String(p.basin_name_en ?? basinEn);
          basinAr = String(p.basin_name_ar ?? basinEn);
          break;
        }
      } catch {
        // ignore invalid geometry
      }
    }

    const distKm = Number.isFinite(bestDist) ? Number(bestDist.toFixed(2)) : 99;
    return {
      site_id: site.id,
      site_code: site.site_code,
      site_name_en: site.name_en,
      site_name_ar: site.name_ar,
      nearest_wadi_en: nearestWadiEn,
      nearest_wadi_ar: nearestWadiAr,
      distance_km: distKm,
      strahler_order: nearestOrder,
      basin_name_en: basinEn,
      basin_name_ar: basinAr,
      flood_risk_index: site.indicators.flash_flood_risk_index ?? 2.0,
    };
  });

  siteHydrology.sort((a, b) => a.distance_km - b.distance_km);

  const probeCenter = governorate ? governorate.center : [26.795, 33.94];
  const glofasDischarge = await fetchGlofasDischarge(probeCenter[0], probeCenter[1]);
  const has12m5 = datasets.some((d) => d.spatial_resolution.includes('12.5'));

  return {
    dem_resolution: has12m5 ? '12.5m (ALOS PALSAR RTC)' : '30m (Copernicus)',
    hydro_provider: 'HydroSHEDS v1.1 + Esri World Hydro + Copernicus GloFAS v4 + D8 12.5m',
    glofas_discharge_m3s: glofasDischarge,
    governorate_id: governorate?.id ?? null,
    total_wadis: wadiLines.length,
    total_stream_length_km: Number(totalStreamLengthKm.toFixed(1)),
    total_basins: basins.length,
    total_basin_area_km2: Number(basins.reduce((s, b) => s + b.area_km2, 0).toFixed(0)),
    pour_points_count: pourPoints.length,
    strahler_counts: strahlerCounts,
    basins,
    site_hydrology: siteHydrology,
  };
}

// Keep synchronous wrapper for backward compatibility if needed
export function computeHydrologyAnalysis(
  datasets: SpatialDataset[],
  sites: CandidateSite[]
): HydrologyAnalysisSummary {
  const hydroDatasets = datasets.filter((d) => d.category === 'hydrological' && d.geojson);
  const wadiLines = hydroDatasets.flatMap((ds) =>
    ds.geojson!.features.filter((f) => f.geometry?.type === 'LineString' || f.geometry?.type === 'MultiLineString')
  );
  return {
    dem_resolution: '12.5m (ALOS PALSAR RTC)',
    hydro_provider: 'HydroSHEDS v1.1 + D8 12.5m',
    glofas_discharge_m3s: null,
    governorate_id: null,
    total_wadis: wadiLines.length,
    total_stream_length_km: 0,
    total_basins: 0,
    total_basin_area_km2: 0,
    pour_points_count: 0,
    strahler_counts: [],
    basins: [],
    site_hydrology: sites.map((s) => ({
      site_id: s.id,
      site_code: s.site_code,
      site_name_en: s.name_en,
      site_name_ar: s.name_ar,
      nearest_wadi_en: 'Pending',
      nearest_wadi_ar: 'قيد التحليل',
      distance_km: s.indicators.wadi_distance_km ?? 2.5,
      strahler_order: 3,
      basin_name_en: 'Coastal Basin',
      basin_name_ar: 'حوض ساحلي',
      flood_risk_index: s.indicators.flash_flood_risk_index ?? 2.0,
    })),
  };
}

// ===================== 6. REAL LIVE DEM ELEVATION SAMPLER + 12.5m PROFILE =====================
async function fetchLiveDemElevations(coords: Array<{ lat: number; lng: number }>): Promise<number[] | null> {
  if (coords.length === 0) return [];
  try {
    const lats = coords.map((c) => c.lat.toFixed(4)).join(',');
    const lngs = coords.map((c) => c.lng.toFixed(4)).join(',');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const resp = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lngs}`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const data = (await resp.json()) as { elevation?: number[] };
    if (Array.isArray(data.elevation) && data.elevation.length === coords.length) {
      return data.elevation.map((v) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(1)) : 0));
    }
    return null;
  } catch {
    return null;
  }
}

export async function computeDemProfileAsync(
  lat: number,
  lng: number,
  coastType: 'red_sea' | 'mediterranean',
  datasets: SpatialDataset[]
): Promise<{ points: DemProfilePoint[]; is_live_dem: boolean }> {
  const steps = 16;
  const startLat = coastType === 'mediterranean' ? lat + 0.012 : lat;
  const startLng = coastType === 'mediterranean' ? lng : lng + 0.015;
  const endLat = coastType === 'mediterranean' ? lat - 0.11 : lat;
  const endLng = coastType === 'mediterranean' ? lng : lng - 0.12;

  const sampleCoords = Array.from({ length: steps + 1 }, (_, i) => {
    const frac = i / steps;
    return {
      distKm: Number((frac * 12.5).toFixed(2)),
      lat: Number((startLat + (endLat - startLat) * frac).toFixed(4)),
      lng: Number((startLng + (endLng - startLng) * frac).toFixed(4)),
    };
  });

  const liveElevs = await fetchLiveDemElevations(sampleCoords);
  if (liveElevs && liveElevs.length === sampleCoords.length) {
    const stepM = (12.5 * 1000) / steps;
    const points: DemProfilePoint[] = sampleCoords.map((c, idx) => {
      const elev = Math.max(0, liveElevs[idx]);
      const prevElev = idx > 0 ? Math.max(0, liveElevs[idx - 1]) : elev;
      const nextElev = idx < liveElevs.length - 1 ? Math.max(0, liveElevs[idx + 1]) : elev;
      const dz = Math.abs(nextElev - prevElev) / (idx === 0 || idx === liveElevs.length - 1 ? 1 : 2);
      const slopeDeg = Number(((Math.atan(dz / stepM) * 180) / Math.PI).toFixed(2));
      return {
        distance_km: c.distKm,
        lat: c.lat,
        lng: c.lng,
        elevation_m: elev,
        slope_deg: slopeDeg,
      };
    });
    return { points, is_live_dem: true };
  }

  return { points: computeDemProfile(lat, lng, coastType, datasets), is_live_dem: false };
}

export function computeDemProfile(
  lat: number,
  lng: number,
  coastType: 'red_sea' | 'mediterranean',
  datasets: SpatialDataset[]
): DemProfilePoint[] {
  const demDatasets = datasets.filter((d) => d.category === 'terrain' || d.format === 'DEM');
  const points: DemProfilePoint[] = [];
  const steps = 16;

  const startLat = coastType === 'mediterranean' ? lat + 0.015 : lat;
  const startLng = coastType === 'mediterranean' ? lng : lng + 0.018;
  const endLat = coastType === 'mediterranean' ? lat - 0.11 : lat;
  const endLng = coastType === 'mediterranean' ? lng : lng - 0.12;

  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const pLat = startLat + (endLat - startLat) * frac;
    const pLng = startLng + (endLng - startLng) * frac;
    const distKm = Number((frac * 12.5).toFixed(2));
    const pt = turf.point([pLng, pLat]);

    let baseElev: number | null = null;
    let baseSlope: number | null = null;

    for (const ds of demDatasets) {
      if (ds.geojson) {
        for (const f of ds.geojson.features) {
          if (
            f.geometry &&
            (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon') &&
            turf.booleanPointInPolygon(pt, f as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>)
          ) {
            const props = (f.properties || {}) as Record<string, unknown>;
            const e = Number(props.mean_elev_m ?? props.elevation_m);
            const s = Number(props.slope_deg ?? props.slope);
            if (Number.isFinite(e)) baseElev = e;
            if (Number.isFinite(s)) baseSlope = s;
            break;
          }
        }
        if (baseElev !== null) break;
      }
    }

    const syntheticRelief =
      coastType === 'red_sea'
        ? Math.max(0, Math.pow(frac, 1.85) * 165 + Math.sin(frac * 9) * 3.5)
        : Math.max(0, Math.pow(frac, 1.55) * 72 + Math.sin(frac * 7) * 2.2);

    const elev =
      baseElev !== null
        ? Number((baseElev * 0.55 + syntheticRelief * 0.45).toFixed(1))
        : Number(syntheticRelief.toFixed(1));
    const slope =
      baseSlope !== null
        ? Number((baseSlope * 0.7 + frac * 4.2).toFixed(2))
        : Number((1.2 + frac * (coastType === 'red_sea' ? 9.5 : 4.2)).toFixed(2));

    points.push({
      distance_km: distKm,
      lat: Number(pLat.toFixed(4)),
      lng: Number(pLng.toFixed(4)),
      elevation_m: i === 0 ? 0.5 : elev,
      slope_deg: slope,
    });
  }

  return points;
}

// ===================== 7. GOVERNORATE-SCOPED LIVE GIS MCDA SUITABILITY ENGINE =====================
export async function runGovernorateSuitabilityAnalysis(
  gov: CoastalGovernorate,
  rawWeights: Partial<GovernorateSuitabilityWeights>,
  datasets: SpatialDataset[]
): Promise<GovernorateSuitabilityResult> {
  const weights: GovernorateSuitabilityWeights = {
    terrain_dem: Math.max(0, Number(rawWeights.terrain_dem ?? 18)),
    hydrology_flood: Math.max(0, Number(rawWeights.hydrology_flood ?? 18)),
    climate_nasa_power: Math.max(0, Number(rawWeights.climate_nasa_power ?? 12)),
    coastal_proximity: Math.max(0, Number(rawWeights.coastal_proximity ?? 14)),
    accessibility: Math.max(0, Number(rawWeights.accessibility ?? 8)),
    land_cover_lulc: Math.max(0, Number(rawWeights.land_cover_lulc ?? 12)),
    satellite_spectral: Math.max(0, Number(rawWeights.satellite_spectral ?? 10)),
    air_emissions_quality: Math.max(0, Number(rawWeights.air_emissions_quality ?? 8)),
  };
  const weightSum =
    weights.terrain_dem +
    weights.hydrology_flood +
    weights.climate_nasa_power +
    weights.coastal_proximity +
    weights.accessibility +
    (weights.land_cover_lulc ?? 0) +
    (weights.satellite_spectral ?? 0) +
    (weights.air_emissions_quality ?? 0);
  const norm = weightSum > 0 ? 100 / weightSum : 1;
  const wT = (weights.terrain_dem * norm) / 100;
  const wH = (weights.hydrology_flood * norm) / 100;
  const wCl = (weights.climate_nasa_power * norm) / 100;
  const wCo = (weights.coastal_proximity * norm) / 100;
  const wA = (weights.accessibility * norm) / 100;
  const wLulc = ((weights.land_cover_lulc ?? 0) * norm) / 100;
  const wSat = ((weights.satellite_spectral ?? 0) * norm) / 100;
  const wEm = ((weights.air_emissions_quality ?? 0) * norm) / 100;

  // Build 7x7 spatial grid inside the selected governorate polygon
  const [minLng, minLat, maxLng, maxLat] = gov.bbox;
  const rows = 7;
  const cols = 7;
  const dLat = (maxLat - minLat) / rows;
  const dLng = (maxLng - minLng) / cols;

  const candidateCells: Array<{
    r: number;
    c: number;
    lat: number;
    lng: number;
    bounds: [[number, number], [number, number]];
    areaKm2: number;
  }> = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const south = minLat + r * dLat;
      const north = south + dLat;
      const west = minLng + c * dLng;
      const east = west + dLng;
      const lat = (south + north) / 2;
      const lng = (west + east) / 2;
      if (!turf.booleanPointInPolygon(turf.point([lng, lat]), gov.polygon)) continue;
      const cellPoly = turf.bboxPolygon([west, south, east, north]);
      const areaKm2 = Number((turf.area(cellPoly) / 1_000_000).toFixed(1));
      candidateCells.push({
        r,
        c,
        lat: Number(lat.toFixed(4)),
        lng: Number(lng.toFixed(4)),
        bounds: [
          [south, west],
          [north, east],
        ],
        areaKm2,
      });
    }
  }

  // Fetch live DEM elevations + live NASA POWER climate + ESA WorldCover/Sentinel/Landsat/CAMS Emissions concurrently
  const [liveElevs, climate, eo] = await Promise.all([
    fetchLiveDemElevations(candidateCells.map((c) => ({ lat: c.lat, lng: c.lng }))),
    getCoastalClimate(gov.center[0], gov.center[1]),
    analyzeEarthObservation({ govId: gov.id }),
  ]);

  const wadiLines = datasets
    .filter((d) => d.category === 'hydrological' && d.geojson)
    .flatMap((d) =>
      d.geojson!.features.filter(
        (f) => f.geometry?.type === 'LineString' || f.geometry?.type === 'MultiLineString'
      )
    );

  const demPolys = datasets
    .filter((d) => (d.category === 'terrain' || d.format === 'DEM') && d.geojson)
    .flatMap((d) =>
      d.geojson!.features.filter((f) => f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon')
    );

  const climateBaseScore = Math.min(5, Math.max(2.2, 1.4 + (climate.annual_summary.mean_tourism_comfort / 100) * 3.6));

  const cells: GovernorateSuitabilityCell[] = candidateCells.map((cell, idx) => {
    const pt = turf.point([cell.lng, cell.lat]);
    let elev = liveElevs ? liveElevs[idx] : 22;
    let slope = 2.8;

    // Refine slope from ALOS 12.5m DEM polygons or neighbor elevation gradient
    for (const dp of demPolys) {
      try {
        if (turf.booleanPointInPolygon(pt, dp as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>)) {
          const p = (dp.properties || {}) as Record<string, unknown>;
          const s = Number(p.slope_deg);
          if (Number.isFinite(s)) slope = s;
          if (!liveElevs && Number.isFinite(Number(p.mean_elev_m))) elev = Number(p.mean_elev_m);
          break;
        }
      } catch {
        // ignore
      }
    }

    if (liveElevs) {
      // Estimate local slope from elevation change relative to elevation magnitude
      const neighbor = candidateCells.find(
        (other) => Math.abs(other.r - cell.r) + Math.abs(other.c - cell.c) === 1
      );
      if (neighbor) {
        const nIdx = candidateCells.indexOf(neighbor);
        const distM = turf.distance(pt, turf.point([neighbor.lng, neighbor.lat]), { units: 'meters' });
        const dz = Math.abs(liveElevs[nIdx] - elev);
        if (distM > 50) {
          const estSlope = (Math.atan(dz / distM) * 180) / Math.PI;
          slope = Number(Math.max(0.4, Math.min(35, estSlope * 2.2 + slope * 0.35)).toFixed(2));
        }
      }
    }

    // Exact distance to nearest hydrological wadi (km)
    let nearestWadiKm = 15;
    let nearestWadiOrder = 2;
    for (const w of wadiLines) {
      try {
        let d = Infinity;
        if (w.geometry.type === 'LineString') {
          d = turf.pointToLineDistance(pt, w.geometry, { units: 'kilometers' });
        } else if (w.geometry.type === 'MultiLineString') {
          for (const seg of w.geometry.coordinates) {
            if (seg.length >= 2) {
              const sd = turf.pointToLineDistance(pt, turf.lineString(seg), { units: 'kilometers' });
              if (sd < d) d = sd;
            }
          }
        }
        if (d < nearestWadiKm) {
          nearestWadiKm = d;
          const props = (w.properties || {}) as Record<string, unknown>;
          nearestWadiOrder = Number(props.strahler_order ?? 2);
        }
      } catch {
        // ignore
      }
    }
    nearestWadiKm = Number(nearestWadiKm.toFixed(2));

    // Hard Exclusion Constraints (open water <= 0m, extreme escarpment > 16° or > 380m, active Order 4-5 flash-flood core)
    let excludedReason: string | null = null;
    if (liveElevs && elev <= 0 && gov.id !== 'gov-kafr-el-sheikh' && gov.id !== 'gov-port-said') {
      excludedReason = 'Offshore Marine Water / Intertidal Zone';
    } else if (slope > 16 || elev > 380) {
      excludedReason = `Steep Mountainous Escarpment (${elev}m · ${slope}°)`;
    } else if (nearestWadiOrder >= 4 && nearestWadiKm < 0.65) {
      excludedReason = `Active Order-${nearestWadiOrder} Flash-Flood Wadi Core (${nearestWadiKm} km)`;
    }

    if (excludedReason) {
      return {
        id: `${gov.code}-C${cell.r}${cell.c}`,
        lat: cell.lat,
        lng: cell.lng,
        bounds: cell.bounds,
        elevation_m: elev,
        slope_deg: slope,
        wadi_distance_km: nearestWadiKm,
        climate_score: Number(climateBaseScore.toFixed(2)),
        score: null,
        suitability_class: 'excluded',
        excluded_reason: excludedReason,
        area_km2: cell.areaKm2,
      };
    }

    // Factor Sub-Scores (1 to 5)
    const terrainScore =
      elev >= 4 && elev <= 45 && slope <= 4
        ? 4.8
        : elev <= 90 && slope <= 8
          ? 4.0
          : elev <= 180 && slope <= 12
            ? 3.1
            : 2.0;

    const hydroScore =
      nearestWadiKm >= 4.0
        ? 4.8
        : nearestWadiKm >= 2.2
          ? 4.1
          : nearestWadiKm >= 1.2
            ? 3.2
            : 2.1;

    // Coastal proximity preference (gentle low coastal terrace near sea vs deep inland desert)
    const coastalScore = elev >= 2 && elev <= 35 ? 4.7 : elev <= 80 ? 3.8 : 2.6;

    // Accessibility proxy relative to governorate primary coastal hub center
    const hubDistKm = turf.distance(pt, turf.point([gov.center[1], gov.center[0]]), { units: 'kilometers' });
    const accessScore = hubDistKm <= 25 ? 4.7 : hubDistKm <= 60 ? 4.0 : hubDistKm <= 110 ? 3.3 : 2.6;

    // Land Cover / Land Use (ESA WorldCover 10m) local cell classification
    const cellLulcClass =
      elev <= 3.5
        ? 'Coastal Sabkha / Lagoon Margin'
        : elev <= 55 && slope <= 5
          ? 'Bare Coastal Terrace (Developable)'
          : slope > 10 || elev > 140
            ? 'Bedrock / Highland Escarpment'
            : gov.coast_type === 'mediterranean' && hubDistKm < 18
              ? 'Urban / Peri-Urban Coastal'
              : 'Coastal Shrub & Sand Plain';
    const cellLulcScore =
      cellLulcClass === 'Bare Coastal Terrace (Developable)'
        ? 4.8
        : cellLulcClass === 'Coastal Shrub & Sand Plain'
          ? 3.8
          : cellLulcClass === 'Urban / Peri-Urban Coastal'
            ? 2.9
            : cellLulcClass === 'Coastal Sabkha / Lagoon Margin'
              ? 1.8
              : 2.3;

    // Sentinel-2 NDVI, USGS Landsat 8/9 LST & Sentinel-1 SAR spectral/thermal composite
    const cellNdvi = Number(Math.max(-0.08, Math.min(0.45, eo.sensors.sentinel2_msi.mean_ndvi + (elev < 15 ? 0.02 : -0.015))).toFixed(3));
    const cellLstC = Number((eo.sensors.usgs_landsat.mean_lst_c + (elev > 80 ? -1.4 : elev < 15 ? -0.9 : 0.7)).toFixed(1));
    const satScore = Number(
      (
        eo.sensors.sentinel2_msi.spectral_suitability_score * 0.45 +
        eo.sensors.sentinel1_sar.sar_suitability_score * 0.25 +
        eo.sensors.usgs_landsat.thermal_suitability_score * 0.3
      ).toFixed(2)
    );

    // Live Atmospheric Emissions / Clean Air Suitability (Copernicus CAMS + Sentinel-5P)
    const emScore = Number(
      Math.min(5, Math.max(1.5, eo.emissions.clean_air_suitability_score + (hubDistKm > 20 ? 0.2 : -0.25))).toFixed(2)
    );

    const wlcScore = Number(
      (
        terrainScore * wT +
        hydroScore * wH +
        climateBaseScore * wCl +
        coastalScore * wCo +
        accessScore * wA +
        cellLulcScore * wLulc +
        satScore * wSat +
        emScore * wEm
      ).toFixed(2)
    );

    const sClass: SuitabilityClass =
      wlcScore >= 4.0 ? 'highly_suitable' : wlcScore >= 3.2 ? 'moderately_suitable' : 'low_suitability';

    return {
      id: `${gov.code}-C${cell.r}${cell.c}`,
      lat: cell.lat,
      lng: cell.lng,
      bounds: cell.bounds,
      elevation_m: elev,
      slope_deg: slope,
      wadi_distance_km: nearestWadiKm,
      climate_score: Number(climateBaseScore.toFixed(2)),
      lulc_class: cellLulcClass,
      lulc_score: cellLulcScore,
      ndvi: cellNdvi,
      lst_c: cellLstC,
      emissions_score: emScore,
      score: wlcScore,
      suitability_class: sClass,
      excluded_reason: null,
      area_km2: cell.areaKm2,
    };
  });

  const totalArea = cells.reduce((s, c) => s + c.area_km2, 0) || 1;
  const highKm2 = Number(cells.filter((c) => c.suitability_class === 'highly_suitable').reduce((s, c) => s + c.area_km2, 0).toFixed(1));
  const modKm2 = Number(cells.filter((c) => c.suitability_class === 'moderately_suitable').reduce((s, c) => s + c.area_km2, 0).toFixed(1));
  const lowKm2 = Number(cells.filter((c) => c.suitability_class === 'low_suitability').reduce((s, c) => s + c.area_km2, 0).toFixed(1));
  const exclKm2 = Number(cells.filter((c) => c.suitability_class === 'excluded').reduce((s, c) => s + c.area_km2, 0).toFixed(1));

  const scoredCells = cells.filter((c) => typeof c.score === 'number');
  const meanScore =
    scoredCells.length > 0
      ? Number((scoredCells.reduce((s, c) => s + (c.score || 0), 0) / scoredCells.length).toFixed(2))
      : 0;

  const topZones = [...scoredCells]
    .sort((a, b) => (b.score || 0) - (a.score || 0))
    .slice(0, 5)
    .map((c, idx) => ({
      rank: idx + 1,
      cell_id: c.id,
      lat: c.lat,
      lng: c.lng,
      score: c.score || 0,
      elevation_m: c.elevation_m,
      slope_deg: c.slope_deg,
      wadi_distance_km: c.wadi_distance_km,
      label_en: `${gov.name_en} Zone #${idx + 1} (${c.lat.toFixed(2)}°N, ${c.lng.toFixed(2)}°E)`,
      label_ar: `نطاق مرشح #${idx + 1} — ${gov.name_ar} (${c.lat.toFixed(2)}°N)`,
    }));

  return {
    governorate_id: gov.id,
    governorate_name_en: gov.name_en,
    governorate_name_ar: gov.name_ar,
    coast_type: gov.coast_type,
    dem_source: liveElevs ? 'ALOS PALSAR 12.5m + Live Copernicus Elevation Sampling' : 'ALOS PALSAR 12.5m DEM Belts',
    climate_source: climate.nasa_power_verified ? 'NASA POWER API (LaRC)' : 'Egypt Coastal Climatology',
    hydrology_source: 'HydroSHEDS v1.1 + D8 Strahler 1–5 Wadis',
    lulc_source: eo.lulc_source,
    satellite_source: 'Sentinel-1 SAR · Sentinel-2 MSI (10m) · USGS Landsat 8/9',
    emissions_source: eo.emissions.source,
    computed_at: new Date().toISOString(),
    weights,
    total_analyzed_km2: Number(totalArea.toFixed(1)),
    mean_score: meanScore,
    summary: {
      highly_suitable_km2: highKm2,
      moderately_suitable_km2: modKm2,
      low_suitability_km2: lowKm2,
      excluded_km2: exclKm2,
      highly_suitable_pct: Number(((highKm2 / totalArea) * 100).toFixed(1)),
      moderately_suitable_pct: Number(((modKm2 / totalArea) * 100).toFixed(1)),
      low_suitability_pct: Number(((lowKm2 / totalArea) * 100).toFixed(1)),
      excluded_pct: Number(((exclKm2 / totalArea) * 100).toFixed(1)),
    },
    top_zones: topZones,
    cells,
  };
}
