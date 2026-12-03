export type Language = 'en' | 'ar';
export type AppMode = 'demonstration' | 'research';
export type UserRole = 'admin' | 'analyst' | 'reviewer' | 'viewer';

export type NavPageId =
  | 'overview'
  | 'explorer'
  | 'gee-platform'
  | 'earth-observation'
  | 'study-areas'
  | 'data-catalog'
  | 'criteria'
  | 'analysis'
  | 'constraints'
  | 'scenarios'
  | 'sensitivity'
  | 'comparison'
  | 'results'
  | 'reports'
  | 'data-sources'
  | 'settings';

export type CriterionCategoryKey =
  | 'terrain'
  | 'coastal'
  | 'environmental'
  | 'hydrological'
  | 'transportation'
  | 'urban_services'
  | 'infrastructure'
  | 'legal_ownership';

export interface ClassificationInterval {
  score: 1 | 2 | 3 | 4 | 5;
  label_en: string;
  label_ar: string;
  min: number;
  max: number;
  unit: string;
}

export interface StudyRegion {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  coast_type: 'red_sea' | 'mediterranean';
  area_km2: number;
  coastline_km: number;
  crs: string;
  center: [number, number]; // [lat, lng]
  zoom: number;
  bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  description_en: string;
  description_ar: string;
  geojson: GeoJSON.Feature<GeoJSON.Polygon>;
}

export interface CandidatePhysicalIndicators {
  mean_elevation_m: number | null;
  mean_slope_deg: number | null;
  terrain_ruggedness_index: number | null;
  shoreline_distance_m: number | null;
  shoreline_change_m_yr: number | null; // negative = erosion, positive = accretion
  coastal_sensitivity_index: number | null; // 1 (low risk) to 5 (extreme risk)
  protected_area_distance_km: number | null;
  vegetation_ndvi: number | null;
  habitat_sensitivity_score: number | null; // 1 (low) to 5 (critical)
  wadi_distance_km: number | null;
  flash_flood_risk_index: number | null; // 1 (low) to 5 (high)
  flow_accumulation_index: number | null;
  major_road_distance_km: number | null;
  airport_distance_km: number | null;
  seaport_distance_km: number | null;
  settlement_distance_km: number | null;
  tourism_cluster_distance_km: number | null;
  electricity_grid_distance_km: number | null;
  water_network_distance_km: number | null;
  telecom_coverage_pct: number | null;
  land_availability_index: number | null; // 1 to 5 (requires authoritative cadastre)
  legal_restriction_status: 'unverified_illustrative' | 'verified_clear' | 'partial_restriction' | 'prohibited';
}

export interface CandidateSite {
  id: string;
  region_id: string;
  site_code: string;
  name_en: string;
  name_ar: string;
  governorate_en: string;
  governorate_ar: string;
  coast_type: 'red_sea' | 'mediterranean';
  data_mode: AppMode;
  area_km2: number;
  centroid: [number, number]; // [lat, lng]
  polygon: GeoJSON.Feature<GeoJSON.Polygon>;
  indicators: CandidatePhysicalIndicators;
  data_completeness_pct: number;
  source_notes: string;
  created_at: string;
}

export interface RasterPreviewGrid {
  width: number;
  height: number;
  bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  minVal: number;
  maxVal: number;
  unit: string;
  values: Array<number | null>; // row-major north-to-south
}

export interface BasemapStyleOptions {
  brightness: number; // 0.6 to 1.4
  contrast: number; // 0.7 to 1.5
  saturation: number; // 0 to 1.6
  showReferenceLabels: boolean;
  showRoadsOverlay: boolean;
  showHillshade: boolean;
  hillshadeOpacity: number; // 0.1 to 0.85
  showGraticule: boolean;
}

export type DemSymbologyMode = 'elevation' | 'slope' | 'aspect' | 'twi';

export interface CoastalGovernorate {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  coast_type: 'red_sea' | 'mediterranean';
  center: [number, number]; // [lat, lng]
  zoom: number;
  bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  coastline_km: number;
  coastal_area_km2: number;
  hubs_en: string;
  hubs_ar: string;
  polygon: GeoJSON.Feature<GeoJSON.Polygon>;
}

export interface WaybackRelease {
  id: string;
  year: number;
  date: string;
  title: string;
  tileUrl: string;
  provider?: 'usgs_landsat' | 'esri_wayback';
  sensor?: string;
}

export interface TemporalViewState {
  enabled: boolean;
  activeReleaseId: string;
  compareMode: boolean;
  beforeReleaseId: string;
  swipePercent: number; // 5 to 95
}

export interface ClimateMonthlyPoint {
  month: string;
  month_ar: string;
  mean_temp_c: number;
  max_temp_c: number;
  min_temp_c: number;
  precip_mm: number;
  wind_kmh: number;
  humidity_pct?: number;
  solar_kwh_m2: number;
  tourism_comfort_idx: number;
}

export interface NasaPowerSummaryParams {
  t2m_ann: number;
  t2m_max_ann: number;
  t2m_min_ann: number;
  rh2m_ann: number;
  ws10m_ann_kmh: number;
  precip_ann_mm: number;
  solar_ann_kwh: number;
  dataset_period: string;
}

export interface CoastalClimateReport {
  lat: number;
  lng: number;
  station_name_en: string;
  station_name_ar: string;
  climate_zone_en: string;
  climate_zone_ar: string;
  source: string;
  is_live: boolean;
  nasa_power_verified: boolean;
  nasa_power_params?: NasaPowerSummaryParams;
  fetched_at: string;
  current: {
    temp_c: number;
    humidity_pct: number;
    wind_kmh: number;
    wind_dir_deg: number;
    pressure_hpa: number;
    uv_index: number;
  };
  forecast_7d: Array<{
    date: string;
    temp_max_c: number;
    temp_min_c: number;
    precip_mm: number;
    wind_max_kmh: number;
    solar_kwh_m2: number;
  }>;
  monthly_climatology: ClimateMonthlyPoint[];
  annual_summary: {
    mean_temp_c: number;
    annual_precip_mm: number;
    mean_wind_kmh: number;
    mean_solar_kwh_m2: number;
    mean_tourism_comfort: number;
    flash_flood_rain_risk: 'Low' | 'Moderate' | 'High';
    solar_suitability_en: string;
    solar_suitability_ar: string;
    best_tourism_months_en: string;
    best_tourism_months_ar: string;
  };
}

export interface NasaPowerEgyptRow {
  governorate_id: string;
  code: string;
  name_en: string;
  name_ar: string;
  coast_type: 'red_sea' | 'mediterranean';
  lat: number;
  lng: number;
  t2m_ann: number;
  rh2m_ann: number;
  ws10m_kmh: number;
  precip_ann_mm: number;
  solar_ann_kwh: number;
  tourism_comfort_idx: number;
  nasa_live: boolean;
}

export interface HydrologyAnalysisSummary {
  dem_resolution: string;
  hydro_provider: string;
  glofas_discharge_m3s: number | null;
  governorate_id: string | null;
  total_wadis: number;
  total_stream_length_km: number;
  total_basins: number;
  total_basin_area_km2: number;
  pour_points_count: number;
  strahler_counts: Array<{ order: number; count: number; length_km: number }>;
  basins: Array<{
    code: string;
    name_en: string;
    name_ar: string;
    region: string;
    area_km2: number;
    drainage_density: number;
    bifurcation_ratio: number;
    runoff_cn: number;
    peak_discharge_m3s: number;
    hazard_class: string;
  }>;
  site_hydrology: Array<{
    site_id: string;
    site_code: string;
    site_name_en: string;
    site_name_ar: string;
    nearest_wadi_en: string;
    nearest_wadi_ar: string;
    distance_km: number;
    strahler_order: number;
    basin_name_en: string;
    basin_name_ar: string;
    flood_risk_index: number;
  }>;
}

export interface GovernorateSuitabilityWeights {
  terrain_dem: number; // %
  hydrology_flood: number; // %
  climate_nasa_power: number; // %
  coastal_proximity: number; // %
  accessibility: number; // %
  land_cover_lulc?: number; // % (ESA WorldCover / Sentinel-2 LULC)
  satellite_spectral?: number; // % (Sentinel-1 SAR / Sentinel-2 / Landsat 8-9 LST)
  air_emissions_quality?: number; // % (Sentinel-5P / CAMS Atmospheric Emissions)
}

export interface GovernorateSuitabilityCell {
  id: string;
  lat: number;
  lng: number;
  bounds: [[number, number], [number, number]];
  elevation_m: number;
  slope_deg: number;
  wadi_distance_km: number;
  climate_score: number;
  lulc_class?: string;
  lulc_score?: number;
  ndvi?: number;
  lst_c?: number;
  emissions_score?: number;
  score: number | null;
  suitability_class: SuitabilityClass;
  excluded_reason: string | null;
  area_km2: number;
}

export interface GovernorateSuitabilityResult {
  governorate_id: string;
  governorate_name_en: string;
  governorate_name_ar: string;
  coast_type: 'red_sea' | 'mediterranean';
  dem_source: string;
  climate_source: string;
  hydrology_source: string;
  lulc_source?: string;
  satellite_source?: string;
  emissions_source?: string;
  computed_at: string;
  weights: GovernorateSuitabilityWeights;
  total_analyzed_km2: number;
  mean_score: number;
  summary: {
    highly_suitable_pct: number;
    moderately_suitable_pct: number;
    low_suitability_pct: number;
    excluded_pct: number;
    highly_suitable_km2: number;
    moderately_suitable_km2: number;
    low_suitability_km2: number;
    excluded_km2: number;
  };
  top_zones: Array<{
    rank: number;
    cell_id: string;
    lat: number;
    lng: number;
    score: number;
    elevation_m: number;
    slope_deg: number;
    wadi_distance_km: number;
    label_en: string;
    label_ar: string;
  }>;
  cells: GovernorateSuitabilityCell[];
}

export interface LandCoverClassStat {
  code: number;
  name_en: string;
  name_ar: string;
  color: string;
  area_km2: number;
  share_pct: number;
  suitability_score: number; // 1-5
  tourism_compatibility_en: string;
  tourism_compatibility_ar: string;
}

export interface SatelliteSensorMetrics {
  sentinel2_msi: {
    collection_id: string;
    resolution_m: number;
    acquisition_window: string;
    cloud_cover_pct: number;
    mean_ndvi: number;
    mean_ndwi: number;
    mean_mndwi: number;
    mean_ndbi: number;
    coastal_water_clarity_idx: number; // 0-100
    spectral_suitability_score: number; // 1-5
  };
  sentinel1_sar: {
    collection_id: string;
    resolution_m: number;
    polarization: string;
    mean_vv_db: number;
    mean_vh_db: number;
    vh_vv_ratio: number;
    surface_roughness_en: string;
    surface_roughness_ar: string;
    shoreline_coherence: number; // 0-1
    sar_suitability_score: number; // 1-5
  };
  usgs_landsat: {
    collection_id: string;
    resolution_m: number;
    wrs2_path_row: string;
    mean_lst_c: number;
    summer_peak_lst_c: number;
    surface_albedo: number;
    thermal_stress_en: string;
    thermal_stress_ar: string;
    thermal_suitability_score: number; // 1-5
  };
}

export interface AtmosphericEmissionsReport {
  source: string;
  is_live: boolean;
  fetched_at: string;
  european_aqi: number;
  aqi_grade_en: string;
  aqi_grade_ar: string;
  pm2_5_ugm3: number;
  pm10_ugm3: number;
  no2_ugm3: number;
  so2_ugm3: number;
  co_ugm3: number;
  o3_ugm3: number;
  dust_ugm3: number;
  aod_550nm: number;
  s5p_no2_umol_m2: number;
  s5p_so2_umol_m2: number;
  co2_intensity_t_km2_yr: number;
  clean_air_suitability_score: number; // 1-5
  green_tourism_compliance_pct: number; // 0-100
  sector_breakdown: Array<{
    sector_en: string;
    sector_ar: string;
    share_pct: number;
    color: string;
  }>;
  hourly_profile: Array<{
    hour: string;
    pm2_5: number;
    no2: number;
    o3: number;
    aqi: number;
  }>;
}

export interface SpectralIndicesSummary {
  ndvi: number;          // Normalized Difference Vegetation Index (S2 B8-B4)
  savi: number;          // Soil-Adjusted Vegetation Index (L=0.5)
  msavi2: number;        // Modified Soil-Adjusted Vegetation Index (Arid Coasts)
  evi: number;           // Enhanced Vegetation Index
  ndwi: number;          // McFeeters Water Index (S2 B3-B8)
  mndwi: number;         // Modified NDWI (S2 B3-B11)
  awei: number;          // Automated Water Extraction & Shoreline Index (Feyisa)
  ndbi: number;          // Normalized Difference Built-up Index (S2 B11-B8)
  bsi: number;           // Bare Soil Index (developable desert terrace)
  ndsi_salinity: number; // Coastal Sabkha / Salinity Index
  nbr: number;           // Normalized Surface Disturbance / Burn Ratio
  st_b10_c: number;      // USGS Landsat 5/7/8/9 Surface Temperature ST_B10 (°C)
  lst_min_c: number;     // Coolest winter / shoreline LST (°C)
  lst_max_c: number;     // Summer peak LST (°C)
  albedo: number;        // Broadband surface albedo
  sar_vv_db: number;     // Sentinel-1 C-Band VV Backscatter (dB)
  sar_vh_db: number;     // Sentinel-1 C-Band VH Backscatter (dB)
  sar_rvi: number;       // Radar Vegetation / Roughness Index (0-1)
  aod_550nm: number;     // Aerosol Optical Depth / Dust Clarity Index (550nm)
  coastal_erosion_idx: number; // Multi-decade (1985–2026) shoreline dynamics index (0–1)
}

export interface DecadalChangePoint {
  year: number;
  sensor: string;
  st_lst_c: number;
  ndvi: number;
  ndbi: number;
  bare_terrace_pct: number;
  built_up_pct: number;
  shoreline_shift_m: number;
}

export interface MonthlySpectralPoint {
  month: string;
  month_ar: string;
  ndvi: number;
  st_lst_c: number;
  ndwi: number;
  pm2_5: number;
  no2: number;
}

export interface SatelliteSceneRecord {
  id: string;
  sensor: string;
  collection: string;
  date: string;
  resolution_m: number;
  cloud_pct: number | null;
  product_en: string;
  product_ar: string;
  band_info: string;
}

export interface EarthObservationAnalysis {
  target_id: string;
  target_type: 'governorate' | 'site' | 'point';
  name_en: string;
  name_ar: string;
  coast_type: 'red_sea' | 'mediterranean';
  lat: number;
  lng: number;
  bbox: [number, number, number, number];
  area_km2: number;
  date_window: {
    start_date: string;
    end_date: string;
    max_cloud_pct: number;
  };
  lulc_source: string;
  land_cover: LandCoverClassStat[];
  dominant_lulc_en: string;
  dominant_lulc_ar: string;
  lulc_suitability_score: number;
  spectral_indices: SpectralIndicesSummary;
  monthly_spectral_series: MonthlySpectralPoint[];
  decadal_change_series: DecadalChangePoint[];
  acquired_scenes: SatelliteSceneRecord[];
  sensors: SatelliteSensorMetrics;
  emissions: AtmosphericEmissionsReport;
  composite_eo_suitability: number; // 1-5
  gee_js_script: string;
  gee_python_script: string;
}

export interface EgyptEoMatrixRow {
  governorate_id: string;
  code: string;
  name_en: string;
  name_ar: string;
  coast_type: 'red_sea' | 'mediterranean';
  dominant_lulc_en: string;
  dominant_lulc_ar: string;
  bare_developable_pct: number;
  ndvi: number;
  lst_c: number;
  sar_vv_db: number;
  european_aqi: number;
  pm2_5: number;
  no2: number;
  so2: number;
  clean_air_score: number;
  composite_eo_score: number;
  is_live_cams: boolean;
}

export interface DemProfilePoint {
  distance_km: number;
  lat: number;
  lng: number;
  elevation_m: number;
  slope_deg: number;
}

export interface SpatialDataset {
  id: string;
  name: string;
  category: CriterionCategoryKey | 'reference';
  format: 'GeoJSON' | 'Shapefile ZIP' | 'GeoPackage' | 'GeoTIFF' | 'CSV' | 'KML/KMZ' | 'DEM';
  data_mode: AppMode;
  data_source: string;
  acquisition_date: string;
  spatial_resolution: string;
  crs: string;
  geometry_type: string;
  feature_count: number;
  attribute_fields: string[];
  processing_status: 'uploaded' | 'validated' | 'reprojected' | 'clipped' | 'failed';
  quality_status: 'verified' | 'warning' | 'rejected' | 'illustrative';
  validation_messages: string[];
  bbox: [number, number, number, number] | null;
  metadata_notes: string;
  geojson?: GeoJSON.FeatureCollection | null;
  raster_preview?: RasterPreviewGrid | null;
  is_bound_to_analysis?: boolean;
  bound_summary?: string;
  created_at: string;
}

export interface SuitabilityCriterion {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  category: CriterionCategoryKey;
  description_en: string;
  description_ar: string;
  input_dataset_id: string | null;
  input_dataset_name: string;
  indicator_key: keyof CandidatePhysicalIndicators;
  evaluation_method: 'Distance Classification' | 'Terrain Derivative' | 'Index Reclassification' | 'Binary Mask' | 'Network Proximity';
  direction: 'benefit' | 'cost';
  weight: number; // raw percentage weight
  weight_source: 'user_defined' | 'ahp_derived' | 'illustrative';
  is_active: boolean;
  is_exclusion: boolean;
  intervals: ClassificationInterval[];
  data_source: string;
  data_quality: 'verified' | 'illustrative' | 'missing';
  processing_status: 'ready' | 'needs_dataset' | 'reclassified';
}

export interface ExclusionConstraint {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  constraint_type: 'protected_area' | 'coastal_setback' | 'flash_flood' | 'restricted_land' | 'ecological_habitat';
  authority_source: string;
  buffer_meters: number;
  is_active: boolean;
  is_verified_authoritative: boolean;
  data_mode: AppMode;
  area_km2: number;
  region_id: string;
  documentation_en: string;
  documentation_ar: string;
  geojson: GeoJSON.Feature<GeoJSON.Polygon>;
}

export interface ClassificationThresholds {
  highly_suitable_min: number; // e.g., 4.0
  moderately_suitable_min: number; // e.g., 3.0
}

export interface ScenarioConfig {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  description_en: string;
  description_ar: string;
  is_preset: boolean;
  weight_method: 'user_defined' | 'ahp' | 'illustrative';
  category_weights: Record<CriterionCategoryKey, number>;
  criterion_weights: Record<string, number>;
  active_constraint_ids: string[];
  thresholds: ClassificationThresholds;
  created_at: string;
}

export type SuitabilityClass = 'highly_suitable' | 'moderately_suitable' | 'low_suitability' | 'excluded';

export interface SuitabilityGridCell {
  id: string;
  site_id: string;
  row: number;
  col: number;
  lat: number;
  lng: number;
  bounds: [[number, number], [number, number]]; // [[south, west], [north, east]]
  score: number | null; // null if excluded or missing data
  suitability_class: SuitabilityClass;
  excluded_by: string | null;
  area_km2: number;
  criterion_scores: Record<string, number | null>;
}

export interface SiteEvaluationResult {
  site_id: string;
  site_code: string;
  site_name_en: string;
  site_name_ar: string;
  coast_type: 'red_sea' | 'mediterranean';
  governorate_en: string;
  governorate_ar: string;
  rank: number | null;
  total_area_km2: number;
  highly_suitable_km2: number;
  moderately_suitable_km2: number;
  low_suitability_km2: number;
  excluded_km2: number;
  highly_suitable_pct: number;
  moderately_suitable_pct: number;
  low_suitability_pct: number;
  excluded_pct: number;
  average_score: number | null;
  category_scores: Record<CriterionCategoryKey, number | null>;
  criterion_scores: Record<string, number | null>;
  data_completeness_pct: number;
  exclusion_triggers: string[];
  missing_criteria: string[];
}

export interface AnalysisLogEntry {
  step: number;
  step_name: string;
  status: 'completed' | 'warning' | 'skipped' | 'failed';
  timestamp: string;
  message: string;
}

export interface AnalysisRun {
  id: string;
  scenario_id: string;
  scenario_name_en: string;
  scenario_name_ar: string;
  region_filter: 'all' | 'red_sea' | 'mediterranean';
  data_mode: AppMode;
  method: 'WLC' | 'Weighted Overlay' | 'AHP-WLC';
  grid_resolution_m: number;
  status: 'completed' | 'failed';
  created_at: string;
  total_study_area_km2: number;
  total_cells: number;
  class_summary: {
    highly_suitable_km2: number;
    moderately_suitable_km2: number;
    low_suitability_km2: number;
    excluded_km2: number;
    highly_suitable_pct: number;
    moderately_suitable_pct: number;
    low_suitability_pct: number;
    excluded_pct: number;
  };
  site_results: SiteEvaluationResult[];
  grid_cells: SuitabilityGridCell[];
  logs: AnalysisLogEntry[];
  warnings: string[];
  parameters_snapshot: {
    weights: Record<string, number>;
    active_constraints: string[];
    thresholds: ClassificationThresholds;
    crs: string;
  };
}

export interface AHPResult {
  categories: CriterionCategoryKey[];
  matrix: number[][];
  weights: Record<CriterionCategoryKey, number>; // percentage summing to 100
  lambda_max: number;
  ci: number;
  ri: number;
  cr: number;
  is_consistent: boolean;
}

export interface SensitivityDeltaRow {
  category: CriterionCategoryKey;
  perturbation_pct: number;
  top_site_id: string | null;
  top_site_name_en: string;
  top_site_name_ar: string;
  rank_changes: number;
  highly_suitable_km2: number;
  highly_suitable_delta_km2: number;
  site_scores: Record<string, number | null>;
  site_ranks: Record<string, number | null>;
}

export interface SensitivityAnalysisResult {
  scenario_id: string;
  base_top_site_id: string | null;
  base_highly_suitable_km2: number;
  base_scores: Record<string, number | null>;
  base_ranks: Record<string, number | null>;
  perturbations: SensitivityDeltaRow[];
  category_sensitivity_index: Array<{
    category: CriterionCategoryKey;
    max_score_swing: number;
    max_area_swing_km2: number;
    rank_flips: number;
  }>;
}

export interface DataSourceConfig {
  id: string;
  name: string;
  provider: string;
  protocol: 'OGC WMS' | 'OGC WFS' | 'OGC WMTS' | 'XYZ' | 'GEE' | 'Official Registry' | 'Satellite Archive';
  endpoint_url: string;
  requires_credentials: boolean;
  connection_status: 'available' | 'unavailable_unconfigured' | 'sample_mode_only';
  resolution: string;
  temporal_coverage: string;
  crs: string;
  attribution: string;
  limitations: string;
}

export interface ReportRecord {
  id: string;
  analysis_run_id: string;
  site_id: string;
  site_name_en: string;
  site_name_ar: string;
  scenario_name_en: string;
  scenario_name_ar: string;
  data_mode: AppMode;
  created_at: string;
  generated_by: string;
  sections: {
    executive_summary: string;
    study_area_description: string;
    data_sources_summary: string;
    data_quality_assessment: string;
    criteria_methodology: string;
    weighting_methodology: string;
    exclusion_constraints_summary: string;
    area_statistics: SiteEvaluationResult;
    environmental_coastal_risks: string;
    accessibility_evaluation: string;
    infrastructure_assessment: string;
    scenario_comparison_notes: string;
    sensitivity_summary: string;
    advantages: string[];
    limitations: string[];
    recommendation: string;
    references: string[];
    disclaimer: string;
  };
}

export interface AuditLogEntry {
  id: number;
  user_email: string;
  role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  created_at: string;
}

export interface ProjectSettings {
  project_code: string;
  project_name_en: string;
  project_name_ar: string;
  operating_mode: AppMode;
  default_crs: string;
  working_crs: string;
  grid_resolution_m: number;
  organization_en: string;
  organization_ar: string;
}

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  organization: string;
}
