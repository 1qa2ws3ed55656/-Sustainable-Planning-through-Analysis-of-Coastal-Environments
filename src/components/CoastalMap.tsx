import * as turf from '@turf/turf';
import L from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.ts';
import { createLiveDemGridLayer, sampleLiveDemAtLatLng } from '../lib/demTileEngine.ts';
import {
  createSpectralGridLayer,
  SPECTRAL_LAYER_CATALOG,
  type SpectralLayerId,
} from '../lib/spectralTileEngine.ts';
import { EGYPT_COASTAL_GOVERNORATES } from '../shared/governorates.ts';
import { CLASS_COLORS, wgs84ToUtm } from '../shared/mcda.ts';
import type {
  AnalysisRun,
  BasemapStyleOptions,
  CandidateSite,
  CoastalGovernorate,
  DemSymbologyMode,
  ExclusionConstraint,
  GovernorateSuitabilityResult,
  Language,
  SpatialDataset,
  StudyRegion,
  SuitabilityClass,
  SuitabilityGridCell,
  TemporalViewState,
  WaybackRelease,
} from '../shared/types.ts';

export type MapToolMode = 'identify' | 'measure_distance' | 'measure_area';

export type BasemapId =
  | 'esri_hybrid'
  | 'esri_imagery'
  | 'esri_dark_gray'
  | 'esri_topo'
  | 'esri_ocean'
  | 'esri_terrain'
  | 'carto_dark'
  | 'osm_standard';

export const DEFAULT_BASEMAP_STYLE: BasemapStyleOptions = {
  brightness: 0.94,
  contrast: 1.08,
  saturation: 1.05,
  showReferenceLabels: true,
  showRoadsOverlay: false,
  showHillshade: true,
  hillshadeOpacity: 0.32,
  showGraticule: false,
};

export type UsgsLandsatBand = 'natural' | 'cir' | 'geology' | 'bathymetric' | 'swir' | 'agriculture';

export interface LayerVisibility {
  governorateBoundaries?: boolean;
  regions: boolean;
  sites: boolean;
  suitabilityGrid: boolean;
  governorateGrid?: boolean;
  constraints: boolean;
  demLayer: boolean;
  wadisLayer: boolean;
  watershedsLayer?: boolean;
  hydroReferenceLayer?: boolean;
  hydroshedsWadisLayer?: boolean;
  climateLayer?: boolean;
  lulcLayer?: boolean;
  usgsLandsatLayer?: boolean;
  sentinel2Layer?: boolean;
  landsatThermalLayer?: boolean;
  emissionsLayer?: boolean;
  uploadedDatasets: boolean;
}

export interface LayerOpacities {
  suitabilityGrid: number;
  constraints: number;
  sites: number;
  demLayer: number;
  wadisLayer: number;
  watershedsLayer?: number;
  eoLayer?: number;
}

export interface IdentifiedFeature {
  kind:
    | 'site'
    | 'cell'
    | 'governorate_cell'
    | 'governorate'
    | 'constraint'
    | 'region'
    | 'dataset'
    | 'wadi'
    | 'dem'
    | 'watershed'
    | 'pour_point'
    | 'climate';
  title: string;
  subtitle?: string;
  attributes: Record<string, string | number | null>;
  siteId?: string;
}

interface CoastalMapProps {
  lang: Language;
  regions: StudyRegion[];
  sites: CandidateSite[];
  constraints: ExclusionConstraint[];
  datasets: SpatialDataset[];
  activeRun: AnalysisRun | null;
  selectedGovernorate?: CoastalGovernorate | null;
  governorateSuitability?: GovernorateSuitabilityResult | null;
  basemap: BasemapId;
  basemapStyle?: BasemapStyleOptions;
  demSymbology?: DemSymbologyMode;
  showDemContours?: boolean;
  waybackReleases?: WaybackRelease[];
  temporal?: TemporalViewState;
  onSwipeChange?: (pct: number) => void;
  onSelectClimatePoint?: (lat: number, lng: number, label?: string) => void;
  selectedClimateCoords?: { lat: number; lng: number } | null;
  eoDate?: string;
  sentinelYear?: string;
  lulcYear?: string;
  usgsBand?: UsgsLandsatBand;
  spectralOverlay?: SpectralLayerId | 'none';
  onHydroShedsStats?: (stats: { wadisCount: number; basinsCount: number; loading: boolean }) => void;
  wmsUrl?: string;
  wmsLayers?: string;
  visibility: LayerVisibility;
  opacities: LayerOpacities;
  hiddenDatasetIds?: string[];
  toolMode: MapToolMode;
  classFilter: 'all' | SuitabilityClass;
  minScoreFilter: number;
  flyToTarget: { center: [number, number]; zoom: number; nonce: number } | null;
  fitBoundsTarget?: { bbox: [number, number, number, number]; nonce: number } | null;
  selectedSiteId?: string | null;
  onIdentify?: (feature: IdentifiedFeature) => void;
  onMeasureUpdate?: (result: { mode: MapToolMode; points: number; distanceKm: number; areaKm2: number }) => void;
  clearMeasureNonce?: number;
  heightClass?: string;
}

interface BasemapConfig {
  url: string;
  referenceUrl?: string;
  attribution: string;
  maxZoom: number;
  label_en: string;
  label_ar: string;
  isEsri: boolean;
}

export const ESRI_REFERENCE_LABELS_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
export const ESRI_REFERENCE_ROADS_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}';
export const ESRI_HILLSHADE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}';
export const ESRI_HYDRO_REFERENCE_URL =
  'https://tiles.arcgis.com/tiles/P3ePLMYs2RVChkJx/arcgis/rest/services/Esri_Hydro_Reference_Overlay/MapServer/tile/{z}/{y}/{x}';
export const ESA_WORLDCOVER_WMS_URL = 'https://services.terrascope.be/wms/v2';
export const SENTINEL2_CLOUDLESS_URL =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg';
export const NASA_GIBS_LST_URL =
  'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_Land_Surface_Temp_Day/default/2024-07-15/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png';
export const NASA_GIBS_EMISSIONS_URL =
  'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/OMPS_Aerosol_Index/default/2024-07-15/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png';

export const BASEMAP_CATALOG: Record<BasemapId, BasemapConfig> = {
  esri_hybrid: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    referenceUrl: ESRI_REFERENCE_LABELS_URL,
    attribution: 'Tiles &copy; Esri &mdash; Maxar, Earthstar Geographics, GIS User Community',
    maxZoom: 18,
    label_en: 'Esri Satellite Hybrid',
    label_ar: 'Esri فضائية هجينة',
    isEsri: true,
  },
  esri_imagery: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Maxar, Earthstar Geographics',
    maxZoom: 18,
    label_en: 'Esri World Imagery',
    label_ar: 'Esri مرئيات فضائية',
    isEsri: true,
  },
  esri_dark_gray: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    referenceUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; HERE, Garmin, OpenStreetMap',
    maxZoom: 16,
    label_en: 'Esri Dark Gray GIS',
    label_ar: 'Esri رمادي داكن GIS',
    isEsri: true,
  },
  esri_topo: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; USGS, NOAA, Intermap',
    maxZoom: 18,
    label_en: 'Esri World Topo',
    label_ar: 'Esri طبوغرافي عالمي',
    isEsri: true,
  },
  esri_ocean: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}',
    referenceUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; GEBCO, NOAA, National Geographic',
    maxZoom: 13,
    label_en: 'Esri Ocean Bathymetry',
    label_ar: 'Esri أعماق وسواحل',
    isEsri: true,
  },
  esri_terrain: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}',
    referenceUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Reference_Overlay/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; USGS, NOAA, NPS',
    maxZoom: 13,
    label_en: 'Esri Terrain Relief',
    label_ar: 'Esri تضاريس وارتفاعات',
    isEsri: true,
  },
  carto_dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19,
    label_en: 'CARTO Dark Matter',
    label_ar: 'CARTO داكن قياسي',
    isEsri: false,
  },
  osm_standard: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
    label_en: 'OpenStreetMap',
    label_ar: 'خريطة الشوارع المفتوحة',
    isEsri: false,
  },
};

function escapeHtml(raw: string): string {
  return raw.replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch)
  );
}

/**
 * Scientific hypsometric color ramp for DEM elevation values (meters ASL)
 */
function demElevationColor(elevM: number): string {
  if (elevM <= 12) return '#0D9488'; // Low coastal terrace (teal)
  if (elevM <= 30) return '#22C55E'; // Optimal coastal bench (green)
  if (elevM <= 70) return '#A3E635'; // Mid terrace (yellow-green)
  if (elevM <= 140) return '#EAB308'; // Foothills (amber)
  if (elevM <= 260) return '#EA580C'; // Piedmont slopes (orange)
  if (elevM <= 450) return '#B91C1C'; // Highland ridges (crimson)
  return '#E2E8F0'; // Mountain peaks (slate-white)
}

function normalizedDemColor(val: number, minVal: number, maxVal: number): string {
  if (maxVal <= minVal) return demElevationColor(val);
  // If values look like realistic coastal meters (0..2500), use physical breaks; else percentile ramp
  if (minVal >= -50 && maxVal <= 2500 && maxVal > 15) {
    return demElevationColor(val);
  }
  const t = (val - minVal) / (maxVal - minVal);
  if (t < 0.18) return '#0D9488';
  if (t < 0.36) return '#22C55E';
  if (t < 0.54) return '#A3E635';
  if (t < 0.72) return '#EAB308';
  if (t < 0.88) return '#EA580C';
  return '#B91C1C';
}

function demSlopeColor(slopeDeg: number): string {
  if (slopeDeg <= 2.5) return '#10B981'; // Flat / Ideal grading
  if (slopeDeg <= 5.0) return '#84CC16'; // Gentle coastal bench
  if (slopeDeg <= 10.0) return '#EAB308'; // Moderate slope
  if (slopeDeg <= 15.0) return '#F97316'; // Steep piedmont
  return '#DC2626'; // Escarpment / High grading cost
}

function demTwiColor(twi: number): string {
  if (twi >= 11.0) return '#1D4ED8'; // High wetness / runoff accumulation
  if (twi >= 9.0) return '#0EA5E9'; // Moderate-high wetness
  if (twi >= 7.0) return '#22D3EE'; // Moderate drainage
  if (twi >= 5.0) return '#A3E635'; // Well-drained coastal bench
  return '#F59E0B'; // Dry highland ridge
}

function watershedHazardColor(hazard: string): string {
  const h = hazard.toLowerCase();
  if (h.includes('very high') || h.includes('extreme')) return '#F43F5E';
  if (h.includes('high')) return '#F97316';
  if (h.includes('moderate')) return '#F59E0B';
  return '#0EA5E9';
}

export const EGYPT_COASTAL_CLIMATE_STATIONS: Array<{
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  coast: 'red_sea' | 'mediterranean';
  lat: number;
  lng: number;
}> = [
  { id: 'clm-soma', code: 'RS-SM', name_en: 'Soma Bay / Safaga', name_ar: 'سوما باي / سفاجا', coast: 'red_sea', lat: 26.795, lng: 33.94 },
  { id: 'clm-quseir', code: 'RS-QS', name_en: 'El Quseir Coast', name_ar: 'ساحل القصير', coast: 'red_sea', lat: 26.105, lng: 34.28 },
  { id: 'clm-marsa', code: 'RS-MA', name_en: 'Marsa Alam South', name_ar: 'مرسى علم الجنوبي', coast: 'red_sea', lat: 25.07, lng: 34.89 },
  { id: 'clm-lahami', code: 'RS-LH', name_en: 'Wadi Lahami / Berenice', name_ar: 'وادي لحمي / برنيس', coast: 'red_sea', lat: 24.22, lng: 35.42 },
  { id: 'clm-hekma', code: 'MD-RH', name_en: 'Ras El Hekma', name_ar: 'رأس الحكمة', coast: 'mediterranean', lat: 31.18, lng: 27.84 },
  { id: 'clm-heneish', code: 'MD-SH', name_en: 'Sidi Heneish', name_ar: 'سيدي حنيش', coast: 'mediterranean', lat: 31.22, lng: 27.62 },
  { id: 'clm-dabaa', code: 'MD-DB', name_en: 'El Dabaa / Ghazala', name_ar: 'الضبعة / غزالة', coast: 'mediterranean', lat: 31.04, lng: 28.44 },
  { id: 'clm-alamein', code: 'MD-AL', name_en: 'El Alamein Coast', name_ar: 'ساحل العلمين', coast: 'mediterranean', lat: 30.86, lng: 28.95 },
];

export function CoastalMap({
  lang,
  regions,
  sites,
  constraints,
  datasets,
  activeRun,
  selectedGovernorate = null,
  governorateSuitability = null,
  basemap,
  basemapStyle = DEFAULT_BASEMAP_STYLE,
  demSymbology = 'elevation',
  showDemContours = true,
  waybackReleases = [],
  temporal,
  onSwipeChange,
  onSelectClimatePoint,
  selectedClimateCoords,
  eoDate = '2025-07-15',
  sentinelYear = '2025',
  lulcYear = '2025',
  usgsBand = 'natural',
  spectralOverlay = 'none',
  onHydroShedsStats,
  wmsUrl,
  wmsLayers,
  visibility,
  opacities,
  hiddenDatasetIds = [],
  toolMode,
  classFilter,
  minScoreFilter,
  flyToTarget,
  fitBoundsTarget,
  selectedSiteId,
  onIdentify,
  onMeasureUpdate,
  clearMeasureNonce = 0,
  heightClass = 'h-full min-h-[540px]',
}: CoastalMapProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const svgFlowRendererRef = useRef<L.SVG | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const waybackAfterLayerRef = useRef<L.TileLayer | null>(null);
  const waybackBeforeLayerRef = useRef<L.TileLayer | null>(null);
  const hillshadeLayerRef = useRef<L.TileLayer | null>(null);
  const liveDemLayerRef = useRef<L.GridLayer | null>(null);
  const hydroRefLayerRef = useRef<L.TileLayer | null>(null);
  const refLabelsLayerRef = useRef<L.TileLayer | null>(null);
  const refRoadsLayerRef = useRef<L.TileLayer | null>(null);
  const lulcLayerRef = useRef<L.TileLayer | null>(null);
  const usgsLandsatLayerRef = useRef<L.TileLayer | null>(null);
  const sentinel2LayerRef = useRef<L.TileLayer | null>(null);
  const landsatThermalLayerRef = useRef<L.TileLayer | null>(null);
  const emissionsLayerRef = useRef<L.TileLayer | null>(null);
  const spectralOverlayLayerRef = useRef<L.GridLayer | null>(null);
  const wmsLayerRef = useRef<L.TileLayer.WMS | null>(null);

  const graticuleGroupRef = useRef<L.LayerGroup | null>(null);
  const regionsGroupRef = useRef<L.LayerGroup | null>(null);
  const allGovsGroupRef = useRef<L.LayerGroup | null>(null);
  const govBoundaryGroupRef = useRef<L.LayerGroup | null>(null);
  const demGroupRef = useRef<L.LayerGroup | null>(null);
  const watershedsGroupRef = useRef<L.LayerGroup | null>(null);
  const hydroshedsGroupRef = useRef<L.LayerGroup | null>(null);
  const wadisGroupRef = useRef<L.LayerGroup | null>(null);
  const datasetsGroupRef = useRef<L.LayerGroup | null>(null);
  const sitesGroupRef = useRef<L.LayerGroup | null>(null);
  const gridGroupRef = useRef<L.LayerGroup | null>(null);
  const govGridGroupRef = useRef<L.LayerGroup | null>(null);
  const constraintsGroupRef = useRef<L.LayerGroup | null>(null);
  const climateGroupRef = useRef<L.LayerGroup | null>(null);
  const measureGroupRef = useRef<L.LayerGroup | null>(null);

  const toolModeRef = useRef<MapToolMode>(toolMode);
  const measurePointsRef = useRef<L.LatLng[]>([]);
  const onMeasureUpdateRef = useRef(onMeasureUpdate);
  const onIdentifyRef = useRef(onIdentify);
  const onSelectClimatePointRef = useRef(onSelectClimatePoint);
  const onHydroShedsStatsRef = useRef(onHydroShedsStats);
  const swipePercentRef = useRef<number>(temporal?.swipePercent ?? 50);

  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number }>({
    lat: 27.6,
    lng: 32.8,
  });
  const [cursorDem, setCursorDem] = useState<{ elevation_m: number; slope_deg: number } | null>(
    null
  );
  const [draggingSwipe, setDraggingSwipe] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);

  useEffect(() => {
    toolModeRef.current = toolMode;
  }, [toolMode]);

  useEffect(() => {
    onMeasureUpdateRef.current = onMeasureUpdate;
  }, [onMeasureUpdate]);

  useEffect(() => {
    onIdentifyRef.current = onIdentify;
  }, [onIdentify]);

  useEffect(() => {
    onSelectClimatePointRef.current = onSelectClimatePoint;
  }, [onSelectClimatePoint]);

  useEffect(() => {
    onHydroShedsStatsRef.current = onHydroShedsStats;
  }, [onHydroShedsStats]);

  useEffect(() => {
    swipePercentRef.current = temporal?.swipePercent ?? 50;
  }, [temporal?.swipePercent]);

  // Initialize Leaflet Map once with layered cartographic panes
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [28.0, 31.8],
      zoom: 6,
      zoomControl: false,
      preferCanvas: true,
    });

    // Dedicated panes so CSS visual adjustments ONLY touch base/wayback imagery, never labels/vectors
    const basemapPane = map.createPane('basemap-styled');
    basemapPane.style.zIndex = '200';

    const waybackAfterPane = map.createPane('wayback-after-pane');
    waybackAfterPane.style.zIndex = '204';

    const waybackBeforePane = map.createPane('wayback-before-pane');
    waybackBeforePane.style.zIndex = '206';

    const hillshadePane = map.createPane('hillshade-pane');
    hillshadePane.style.zIndex = '220';
    hillshadePane.style.pointerEvents = 'none';
    hillshadePane.style.mixBlendMode = 'multiply';

    const demRasterPane = map.createPane('dem-raster-pane');
    demRasterPane.style.zIndex = '245';
    demRasterPane.style.pointerEvents = 'none';

    const eoRasterPane = map.createPane('eo-raster-pane');
    eoRasterPane.style.zIndex = '255';
    eoRasterPane.style.pointerEvents = 'none';

    const hydroRefPane = map.createPane('hydro-reference-pane');
    hydroRefPane.style.zIndex = '350';
    hydroRefPane.style.pointerEvents = 'none';

    const referencePane = map.createPane('reference-overlay');
    referencePane.style.zIndex = '360';
    referencePane.style.pointerEvents = 'none';

    const graticulePane = map.createPane('graticule-pane');
    graticulePane.style.zIndex = '380';
    graticulePane.style.pointerEvents = 'none';

    svgFlowRendererRef.current = L.svg({ padding: 0.5 });

    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ metric: true, imperial: false, position: 'bottomleft' }).addTo(map);

    graticuleGroupRef.current = L.layerGroup().addTo(map);
    regionsGroupRef.current = L.layerGroup().addTo(map);
    allGovsGroupRef.current = L.layerGroup().addTo(map);
    govBoundaryGroupRef.current = L.layerGroup().addTo(map);
    demGroupRef.current = L.layerGroup().addTo(map);
    watershedsGroupRef.current = L.layerGroup().addTo(map);
    hydroshedsGroupRef.current = L.layerGroup().addTo(map);
    datasetsGroupRef.current = L.layerGroup().addTo(map);
    wadisGroupRef.current = L.layerGroup().addTo(map);
    sitesGroupRef.current = L.layerGroup().addTo(map);
    gridGroupRef.current = L.layerGroup().addTo(map);
    govGridGroupRef.current = L.layerGroup().addTo(map);
    constraintsGroupRef.current = L.layerGroup().addTo(map);
    climateGroupRef.current = L.layerGroup().addTo(map);
    measureGroupRef.current = L.layerGroup().addTo(map);

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
      const sampled = sampleLiveDemAtLatLng(e.latlng.lat, e.latlng.lng, map.getZoom());
      setCursorDem(sampled);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const mode = toolModeRef.current;
      if (mode === 'identify') return;

      const pts = [...measurePointsRef.current, e.latlng];
      measurePointsRef.current = pts;
      const mg = measureGroupRef.current;
      if (!mg) return;
      mg.clearLayers();

      pts.forEach((p) => {
        L.circleMarker(p, {
          radius: 4,
          color: '#22D3EE',
          fillColor: '#0B1220',
          fillOpacity: 1,
          weight: 2,
        }).addTo(mg);
      });

      let distanceKm = 0;
      let areaKm2 = 0;

      if (pts.length >= 2) {
        const coords = pts.map((p) => [p.lng, p.lat]);
        const line = turf.lineString(coords);
        distanceKm = Number(turf.length(line, { units: 'kilometers' }).toFixed(3));
        L.polyline(pts, { color: '#22D3EE', weight: 2.5, dashArray: '6, 4' }).addTo(mg);
      }

      if (mode === 'measure_area' && pts.length >= 3) {
        const ring = [...pts.map((p) => [p.lng, p.lat]), [pts[0].lng, pts[0].lat]];
        const poly = turf.polygon([ring]);
        areaKm2 = Number((turf.area(poly) / 1_000_000).toFixed(3));
        L.polygon(pts, {
          color: '#22D3EE',
          fillColor: '#22D3EE',
          fillOpacity: 0.18,
          weight: 2,
        }).addTo(mg);
      }

      onMeasureUpdateRef.current?.({
        mode,
        points: pts.length,
        distanceKm,
        areaKm2,
      });
    });

    mapRef.current = map;

    const resizeTimer = setTimeout(() => map.invalidateSize(), 200);
    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Clear measurements when requested or when returning to identify mode
  useEffect(() => {
    measurePointsRef.current = [];
    measureGroupRef.current?.clearLayers();
  }, [clearMeasureNonce, toolMode]);

  // Update Esri / Basemap Tile Layer + Reference Labels & Roads + Hillshade
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
      baseLayerRef.current = null;
    }
    if (refLabelsLayerRef.current) {
      map.removeLayer(refLabelsLayerRef.current);
      refLabelsLayerRef.current = null;
    }
    if (refRoadsLayerRef.current) {
      map.removeLayer(refRoadsLayerRef.current);
      refRoadsLayerRef.current = null;
    }
    if (hillshadeLayerRef.current) {
      map.removeLayer(hillshadeLayerRef.current);
      hillshadeLayerRef.current = null;
    }

    const cfg = BASEMAP_CATALOG[basemap] || BASEMAP_CATALOG.esri_hybrid;
    baseLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      pane: 'basemap-styled',
    }).addTo(map);

    // Esri World Elevation Hillshade blend
    if (basemapStyle.showHillshade) {
      hillshadeLayerRef.current = L.tileLayer(ESRI_HILLSHADE_URL, {
        maxZoom: 16,
        opacity: basemapStyle.hillshadeOpacity,
        pane: 'hillshade-pane',
        attribution: 'Elevation &copy; Esri',
      }).addTo(map);
    }

    // Esri Reference Boundaries & Place Names
    if (basemapStyle.showReferenceLabels) {
      const labelUrl = cfg.referenceUrl || (cfg.isEsri ? ESRI_REFERENCE_LABELS_URL : undefined);
      if (labelUrl) {
        refLabelsLayerRef.current = L.tileLayer(labelUrl, {
          maxZoom: cfg.maxZoom,
          pane: 'reference-overlay',
        }).addTo(map);
      }
    }

    // Optional Esri World Transportation (Roads) Overlay
    if (basemapStyle.showRoadsOverlay) {
      refRoadsLayerRef.current = L.tileLayer(ESRI_REFERENCE_ROADS_URL, {
        maxZoom: 18,
        opacity: 0.78,
        pane: 'reference-overlay',
      }).addTo(map);
    }
  }, [
    basemap,
    basemapStyle.showReferenceLabels,
    basemapStyle.showRoadsOverlay,
    basemapStyle.showHillshade,
    basemapStyle.hillshadeOpacity,
  ]);

  // Apply real-time CSS cartographic enhancement filters exclusively on basemap & Wayback panes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const filterCss = `brightness(${basemapStyle.brightness}) contrast(${basemapStyle.contrast}) saturate(${basemapStyle.saturation})`;
    ['basemap-styled', 'wayback-after-pane', 'wayback-before-pane'].forEach((paneName) => {
      const pane = map.getPane(paneName);
      if (pane) pane.style.filter = filterCss;
    });
  }, [basemapStyle.brightness, basemapStyle.contrast, basemapStyle.saturation]);

  // Google Earth-Style Esri Wayback Historical Satellite Imagery & Pan-Accurate Split-Screen Swipe Curtain
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const applySwipeClip = () => {
      const beforeLayer = waybackBeforeLayerRef.current;
      if (!beforeLayer) return;
      const container = beforeLayer.getContainer();
      if (!container) return;
      const nw = map.containerPointToLayerPoint([0, 0]);
      const se = map.containerPointToLayerPoint(map.getSize());
      const clipX = nw.x + (se.x - nw.x) * (swipePercentRef.current / 100);
      container.style.clip = `rect(${nw.y}px, ${clipX}px, ${se.y}px, ${nw.x}px)`;
    };

    if (waybackAfterLayerRef.current) {
      map.removeLayer(waybackAfterLayerRef.current);
      waybackAfterLayerRef.current = null;
    }
    if (waybackBeforeLayerRef.current) {
      map.removeLayer(waybackBeforeLayerRef.current);
      waybackBeforeLayerRef.current = null;
    }

    if (!temporal?.enabled || waybackReleases.length === 0) {
      return;
    }

    const activeRel =
      waybackReleases.find((r) => r.id === temporal.activeReleaseId) ||
      waybackReleases[waybackReleases.length - 1];

    if (activeRel) {
      waybackAfterLayerRef.current = L.tileLayer(activeRel.tileUrl, {
        attribution: `Esri World Imagery Wayback (${activeRel.date})`,
        maxZoom: 18,
        pane: 'wayback-after-pane',
      }).addTo(map);
    }

    if (temporal.compareMode) {
      const beforeRel =
        waybackReleases.find((r) => r.id === temporal.beforeReleaseId) || waybackReleases[0];
      if (beforeRel) {
        const beforeLayer = L.tileLayer(beforeRel.tileUrl, {
          attribution: `Esri Wayback Before (${beforeRel.date})`,
          maxZoom: 18,
          pane: 'wayback-before-pane',
        }).addTo(map);
        waybackBeforeLayerRef.current = beforeLayer;
        applySwipeClip();
        beforeLayer.on('load', applySwipeClip);
        map.on('move zoom resize', applySwipeClip);
        return () => {
          map.off('move zoom resize', applySwipeClip);
        };
      }
    }
  }, [
    temporal?.enabled,
    temporal?.activeReleaseId,
    temporal?.compareMode,
    temporal?.beforeReleaseId,
    waybackReleases,
  ]);

  // Update Swipe Clip instantaneously while dragging divider without recreating tile layers
  useEffect(() => {
    const map = mapRef.current;
    const beforeLayer = waybackBeforeLayerRef.current;
    if (!map || !beforeLayer || !temporal?.enabled || !temporal.compareMode) return;
    const container = beforeLayer.getContainer();
    if (!container) return;
    const nw = map.containerPointToLayerPoint([0, 0]);
    const se = map.containerPointToLayerPoint(map.getSize());
    const clipX = nw.x + (se.x - nw.x) * (temporal.swipePercent / 100);
    container.style.clip = `rect(${nw.y}px, ${clipX}px, ${se.y}px, ${nw.x}px)`;
  }, [temporal?.swipePercent, temporal?.enabled, temporal?.compareMode]);

  // Pointer drag handling for Before/After Swipe Handle
  useEffect(() => {
    if (!draggingSwipe) return;
    const handleMove = (e: PointerEvent) => {
      const el = wrapperRef.current;
      if (!el || !onSwipeChange) return;
      const rect = el.getBoundingClientRect();
      const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.max(5, Math.min(95, Math.round(rawPct * 10) / 10));
      onSwipeChange(clamped);
    };
    const handleUp = () => setDraggingSwipe(false);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [draggingSwipe, onSwipeChange]);

  // Geographic Graticule Grid (Lat/Lng 2-degree lines across Egypt)
  useEffect(() => {
    const group = graticuleGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!basemapStyle.showGraticule) return;

    const lineStyle: L.PolylineOptions = {
      color: '#94A3B8',
      weight: 0.7,
      opacity: 0.35,
      dashArray: '3 5',
      interactive: false,
      pane: 'graticule-pane',
    };

    for (let lng = 24; lng <= 38; lng += 2) {
      L.polyline(
        [
          [21.5, lng],
          [32.5, lng],
        ],
        lineStyle
      ).addTo(group);
      L.marker([31.85, lng], {
        pane: 'graticule-pane',
        interactive: false,
        icon: L.divIcon({
          className: 'nexus-grat-lbl',
          html: `<div style="color:rgba(148,163,184,0.75);font-size:10px;font-family:'JetBrains Mono',monospace;transform:translate(-50%,-50%);white-space:nowrap;">${lng}°E</div>`,
          iconSize: [0, 0],
        }),
      }).addTo(group);
    }
    for (let lat = 22; lat <= 32; lat += 2) {
      L.polyline(
        [
          [lat, 24],
          [lat, 38],
        ],
        lineStyle
      ).addTo(group);
      L.marker([lat, 25.1], {
        pane: 'graticule-pane',
        interactive: false,
        icon: L.divIcon({
          className: 'nexus-grat-lbl',
          html: `<div style="color:rgba(148,163,184,0.75);font-size:10px;font-family:'JetBrains Mono',monospace;transform:translate(-50%,-50%);white-space:nowrap;">${lat}°N</div>`,
          iconSize: [0, 0],
        }),
      }).addTo(group);
    }
  }, [basemapStyle.showGraticule]);

  // Live Esri World Hydro Reference Overlay (HydroSHEDS Global River & Basin Network)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (hydroRefLayerRef.current) {
      map.removeLayer(hydroRefLayerRef.current);
      hydroRefLayerRef.current = null;
    }
    if (visibility.hydroReferenceLayer) {
      hydroRefLayerRef.current = L.tileLayer(ESRI_HYDRO_REFERENCE_URL, {
        maxZoom: 14,
        opacity: 0.78,
        pane: 'hydro-reference-pane',
        attribution: 'Hydrology &copy; Esri / WWF HydroSHEDS',
      }).addTo(map);
    }
  }, [visibility.hydroReferenceLayer]);

  // Live WWF HydroSHEDS HydroRIVERS Wadi/River Network & HydroBASINS Level 7 Vector Stream
  useEffect(() => {
    const map = mapRef.current;
    const group = hydroshedsGroupRef.current;
    if (!map || !group) return;

    if (!visibility.hydroshedsWadisLayer) {
      group.clearLayers();
      onHydroShedsStatsRef.current?.({ wadisCount: 0, basinsCount: 0, loading: false });
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const loadHydroShedsForView = async () => {
      const b = map.getBounds();
      const zoom = map.getZoom();
      const bbox: [number, number, number, number] = [
        Math.max(24.4, Math.min(37.2, b.getWest())),
        Math.max(21.8, Math.min(32.2, b.getSouth())),
        Math.max(24.4, Math.min(37.2, b.getEast())),
        Math.max(21.8, Math.min(32.2, b.getNorth())),
      ];
      if (bbox[2] - bbox[0] < 0.05 || bbox[3] - bbox[1] < 0.05) return;
      const minOrder = zoom <= 6 ? 4 : zoom <= 8 ? 3 : zoom <= 10 ? 2 : 1;

      onHydroShedsStatsRef.current?.({ wadisCount: 0, basinsCount: 0, loading: true });
      try {
        const [wadisFc, basinsFc] = await Promise.all([
          api.getHydroShedsWadis(bbox, minOrder),
          api.getHydroShedsBasins(bbox).catch(() => ({ type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection)),
        ]);
        if (cancelled) return;
        group.clearLayers();

        // Draw WWF HydroBASINS Level 7 Polygons first (subtle translucent outlines)
        if (basinsFc.features.length > 0) {
          L.geoJSON(basinsFc, {
            style: {
              color: '#06B6D4',
              weight: 1.1,
              dashArray: '4 4',
              opacity: Math.min(0.65, opacities.wadisLayer * 0.65),
              fillColor: '#06B6D4',
              fillOpacity: 0.03,
            },
            onEachFeature: (feat, lyr) => {
              const p = (feat.properties || {}) as Record<string, unknown>;
              lyr.on('click', () => {
                if (toolModeRef.current !== 'identify') return;
                onIdentifyRef.current?.({
                  kind: 'watershed',
                  title: lang === 'ar' ? `حوض HydroSHEDS #${p.HYBAS_ID ?? ''}` : `WWF HydroBASINS #${p.HYBAS_ID ?? ''}`,
                  subtitle: `WWF HydroSHEDS Level 7 · Pfafstetter ${p.PFAF_ID ?? '-'}`,
                  attributes: {
                    'Source': 'WWF HydroSHEDS (HydroBASINS L7)',
                    'Basin ID (HYBAS_ID)': String(p.HYBAS_ID ?? '-'),
                    'Pfafstetter Code': String(p.PFAF_ID ?? '-'),
                    'Sub-Basin Area (km²)': Number(p.SUB_AREA ?? 0).toFixed(1),
                    'Upstream Area (km²)': Number(p.UP_AREA ?? 0).toFixed(1),
                    'Distance to Sea/Sink (km)': Number(p.DIST_SINK ?? 0).toFixed(1),
                  },
                });
              });
            },
          }).addTo(group);
        }

        // Draw WWF HydroRIVERS Wadi & Stream Channels weighted by real Strahler Order (ORD_STRA)
        if (wadisFc.features.length > 0) {
          L.geoJSON(wadisFc, {
            style: (feat) => {
              const p = (feat?.properties || {}) as Record<string, unknown>;
              const ord = Number(p.ORD_STRA ?? 2);
              const color =
                ord >= 5 ? '#00F5FF' : ord === 4 ? '#22D3EE' : ord === 3 ? '#38BDF8' : ord === 2 ? '#60A5FA' : '#93C5FD';
              const weight = ord >= 5 ? 3.2 : ord === 4 ? 2.4 : ord === 3 ? 1.8 : ord === 2 ? 1.3 : 0.95;
              return {
                color,
                weight,
                opacity: Math.min(0.96, opacities.wadisLayer),
                lineCap: 'round',
              };
            },
            onEachFeature: (feat, lyr) => {
              const p = (feat.properties || {}) as Record<string, unknown>;
              const ord = Number(p.ORD_STRA ?? 1);
              lyr.on('click', () => {
                if (toolModeRef.current !== 'identify') return;
                onIdentifyRef.current?.({
                  kind: 'wadi',
                  title:
                    lang === 'ar'
                      ? `مجرى وادي HydroSHEDS #${p.HYRIV_ID ?? ''} (رتبة ${ord})`
                      : `WWF HydroSHEDS Wadi #${p.HYRIV_ID ?? ''} (Order ${ord})`,
                  subtitle: `WWF HydroRIVERS Africa · Strahler Order ${ord}`,
                  attributes: {
                    'Source': 'WWF HydroSHEDS (HydroRIVERS v1.0)',
                    'Reach ID (HYRIV_ID)': String(p.HYRIV_ID ?? '-'),
                    'Strahler Order (ORD_STRA)': ord,
                    'Channel Length (km)': Number(p.LENGTH_KM ?? 0).toFixed(2),
                    'Catchment Area (km²)': Number(p.CATCH_SKM ?? 0).toFixed(1),
                    'Upstream Drainage (km²)': Number(p.UPLAND_SKM ?? 0).toFixed(1),
                    'Avg Discharge (m³/s)': Number(p.DIS_AV_CMS ?? 0).toFixed(3),
                    'Distance to Outlet (km)': Number(p.DIST_DN_KM ?? 0).toFixed(1),
                  },
                });
              });
            },
          }).addTo(group);
        }

        onHydroShedsStatsRef.current?.({
          wadisCount: wadisFc.features.length,
          basinsCount: basinsFc.features.length,
          loading: false,
        });
      } catch {
        if (!cancelled) {
          onHydroShedsStatsRef.current?.({ wadisCount: 0, basinsCount: 0, loading: false });
        }
      }
    };

    const scheduleLoad = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!cancelled) loadHydroShedsForView();
      }, 360);
    };

    loadHydroShedsForView();
    map.on('moveend', scheduleLoad);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      map.off('moveend', scheduleLoad);
    };
  }, [visibility.hydroshedsWadisLayer, opacities.wadisLayer, lang]);

  // Live Dated Earth Observation & GEE Overlays: Esri Living Atlas 10m LULC (2017–2026), USGS EarthExplorer Landsat (1985–2026), Sentinel-2, Thermal LST, Emissions & 16 Live Spectral Indices
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const eoOpacity = opacities.eoLayer ?? 0.68;
    const parsedSatYear = Number.parseInt(sentinelYear, 10);
    const safeSatYear = Number.isInteger(parsedSatYear) ? Math.min(2026, Math.max(1985, parsedSatYear)) : 2025;
    const parsedLulcYear = Number.parseInt(lulcYear, 10);
    const safeLulcYear = Number.isInteger(parsedLulcYear) ? Math.min(2026, Math.max(2017, parsedLulcYear)) : 2025;
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(eoDate) ? eoDate : '2025-07-15';

    if (usgsLandsatLayerRef.current) {
      map.removeLayer(usgsLandsatLayerRef.current);
      usgsLandsatLayerRef.current = null;
    }
    if (visibility.usgsLandsatLayer) {
      usgsLandsatLayerRef.current = L.tileLayer(
        `/api/tiles/proxy?source=usgs_landsat&year=${safeSatYear}&band=${encodeURIComponent(usgsBand)}&z={z}&x={x}&y={y}`,
        {
          maxZoom: 15,
          opacity: eoOpacity,
          pane: 'eo-raster-pane',
          attribution: `USGS EarthExplorer Landsat (${safeSatYear} · ${usgsBand.toUpperCase()}) &copy; USGS / NASA`,
        }
      ).addTo(map);
    }

    if (sentinel2LayerRef.current) {
      map.removeLayer(sentinel2LayerRef.current);
      sentinel2LayerRef.current = null;
    }
    if (visibility.sentinel2Layer) {
      const satSource = safeSatYear < 2015 ? 'usgs_landsat' : 's2_cloudless';
      sentinel2LayerRef.current = L.tileLayer(
        `/api/tiles/proxy?source=${satSource}&year=${safeSatYear}&band=${encodeURIComponent(usgsBand)}&z={z}&x={x}&y={y}`,
        {
          maxZoom: 15,
          opacity: eoOpacity,
          pane: 'eo-raster-pane',
          attribution:
            safeSatYear < 2015
              ? `USGS EarthExplorer Landsat Archive (${safeSatYear}) &copy; USGS / NASA`
              : `Sentinel-2 Cloudless 10m (${safeSatYear}) &copy; EOX / Copernicus ESA`,
        }
      ).addTo(map);
    }

    if (lulcLayerRef.current) {
      map.removeLayer(lulcLayerRef.current);
      lulcLayerRef.current = null;
    }
    if (visibility.lulcLayer) {
      lulcLayerRef.current = L.tileLayer(
        `/api/tiles/proxy?source=living_atlas_lulc&year=${safeLulcYear}&z={z}&x={x}&y={y}`,
        {
          maxZoom: 15,
          opacity: eoOpacity,
          pane: 'eo-raster-pane',
          attribution: `Esri Living Atlas 10m Land Cover (${safeLulcYear}) — Impact Observatory / Sentinel-2`,
        }
      ).addTo(map);
    }

    if (landsatThermalLayerRef.current) {
      map.removeLayer(landsatThermalLayerRef.current);
      landsatThermalLayerRef.current = null;
    }
    if (visibility.landsatThermalLayer) {
      landsatThermalLayerRef.current = L.tileLayer(
        `/api/tiles/proxy?source=gibs_lst&date=${encodeURIComponent(safeDate)}&z={z}&x={x}&y={y}`,
        {
          maxZoom: 12,
          maxNativeZoom: 7,
          opacity: eoOpacity,
          pane: 'eo-raster-pane',
          attribution: `Thermal LST (${safeDate}) &copy; NASA GIBS / USGS Landsat-MODIS`,
        }
      ).addTo(map);
    }

    if (emissionsLayerRef.current) {
      map.removeLayer(emissionsLayerRef.current);
      emissionsLayerRef.current = null;
    }
    if (visibility.emissionsLayer) {
      emissionsLayerRef.current = L.tileLayer(
        `/api/tiles/proxy?source=gibs_aerosol&date=${encodeURIComponent(safeDate)}&z={z}&x={x}&y={y}`,
        {
          maxZoom: 12,
          maxNativeZoom: 6,
          opacity: Math.min(0.82, eoOpacity),
          pane: 'eo-raster-pane',
          attribution: `Aerosol & Emissions (${safeDate}) &copy; NASA GIBS / Sentinel-5P`,
        }
      ).addTo(map);
    }

    if (spectralOverlayLayerRef.current) {
      map.removeLayer(spectralOverlayLayerRef.current);
      spectralOverlayLayerRef.current = null;
    }
    if (spectralOverlay && spectralOverlay !== 'none') {
      spectralOverlayLayerRef.current = createSpectralGridLayer({
        layerId: spectralOverlay,
        opacity: eoOpacity,
        pane: 'eo-raster-pane',
      }).addTo(map);
    }
  }, [
    visibility.usgsLandsatLayer,
    visibility.sentinel2Layer,
    visibility.lulcLayer,
    visibility.landsatThermalLayer,
    visibility.emissionsLayer,
    eoDate,
    sentinelYear,
    lulcYear,
    usgsBand,
    spectralOverlay,
    opacities.eoLayer,
  ]);

  // Optional OGC WMS Overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (wmsLayerRef.current) {
      map.removeLayer(wmsLayerRef.current);
      wmsLayerRef.current = null;
    }
    if (wmsUrl && wmsUrl.trim().startsWith('http') && wmsLayers && wmsLayers.trim()) {
      wmsLayerRef.current = L.tileLayer.wms(wmsUrl.trim(), {
        layers: wmsLayers.trim(),
        format: 'image/png',
        transparent: true,
        opacity: 0.72,
      });
      wmsLayerRef.current.addTo(map);
    }
  }, [wmsUrl, wmsLayers]);

  // FlyTo Target
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;
    map.flyTo(flyToTarget.center, flyToTarget.zoom, { duration: 0.85 });
  }, [flyToTarget]);

  // FitBounds Target (e.g., zoom to uploaded DEM or Wadi bounding box)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitBoundsTarget) return;
    const [minX, minY, maxX, maxY] = fitBoundsTarget.bbox;
    map.fitBounds(
      [
        [minY, minX],
        [maxY, maxX],
      ],
      { padding: [36, 36], maxZoom: 13 }
    );
  }, [fitBoundsTarget]);

  // Render Study Regions
  useEffect(() => {
    const group = regionsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!visibility.regions) return;

    regions.forEach((r) => {
      const layer = L.geoJSON(r.geojson, {
        style: {
          color: r.coast_type === 'red_sea' ? '#38BDF8' : '#22D3EE',
          weight: 1.6,
          dashArray: '6 5',
          fillColor: r.coast_type === 'red_sea' ? '#38BDF8' : '#22D3EE',
          fillOpacity: 0.04,
        },
      });
      layer.on('click', () => {
        if (toolModeRef.current !== 'identify') return;
        onIdentifyRef.current?.({
          kind: 'region',
          title: lang === 'ar' ? r.name_ar : r.name_en,
          subtitle: r.code,
          attributes: {
            Coast: r.coast_type === 'red_sea' ? 'Red Sea' : 'Mediterranean',
            'Area (km²)': r.area_km2,
            'Coastline (km)': r.coastline_km,
            CRS: r.crs,
          },
        });
      });
      layer.addTo(group);
    });
  }, [regions, visibility.regions, lang]);

  // Continuous Real-Time Pixel-Level 16-bit Shaded-Relief DEM Raster Engine across ALL of Egypt
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (liveDemLayerRef.current) {
      map.removeLayer(liveDemLayerRef.current);
      liveDemLayerRef.current = null;
    }
    if (!visibility.demLayer) return;

    const gridLayer = createLiveDemGridLayer({
      mode: demSymbology,
      showContours: showDemContours,
      opacity: opacities.demLayer,
      pane: 'dem-raster-pane',
    });
    gridLayer.addTo(map);
    liveDemLayerRef.current = gridLayer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibility.demLayer, demSymbology, showDemContours]);

  // Smoothly update Live DEM Raster opacity without re-fetching tiles
  useEffect(() => {
    if (liveDemLayerRef.current) {
      liveDemLayerRef.current.setOpacity(opacities.demLayer);
    }
  }, [opacities.demLayer]);

  // Render Uploaded GeoTIFF DEMs & Interactive ALOS 12.5m Morphometric Inspection Polygons
  useEffect(() => {
    const group = demGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!visibility.demLayer) return;

    const demDatasets = datasets.filter(
      (d) =>
        (d.category === 'terrain' || d.format === 'DEM') &&
        !hiddenDatasetIds.includes(d.id)
    );

    demDatasets.forEach((ds) => {
      // 1) Live Uploaded GeoTIFF Raster Preview Grid
      if (ds.raster_preview) {
        const rp = ds.raster_preview;
        const [minX, minY, maxX, maxY] = rp.bbox;
        const dx = (maxX - minX) / rp.width;
        const dy = (maxY - minY) / rp.height;

        for (let r = 0; r < rp.height; r++) {
          for (let c = 0; c < rp.width; c++) {
            const val = rp.values[r * rp.width + c];
            if (val === null || !Number.isFinite(val)) continue;
            const north = maxY - r * dy;
            const south = north - dy;
            const west = minX + c * dx;
            const east = west + dx;
            const fillColor = normalizedDemColor(val, rp.minVal, rp.maxVal);

            const rect = L.rectangle(
              [
                [south, west],
                [north, east],
              ],
              {
                stroke: false,
                fillColor,
                fillOpacity: opacities.demLayer,
              }
            );
            rect.on('click', () => {
              if (toolModeRef.current !== 'identify') return;
              onIdentifyRef.current?.({
                kind: 'dem',
                title: ds.name,
                subtitle: `DEM GeoTIFF · ${ds.crs}`,
                attributes: {
                  'Elevation (m)': val,
                  'DEM Range (m)': `${rp.minVal} – ${rp.maxVal}`,
                  Resolution: ds.spatial_resolution,
                  'Bound to MCDA': ds.is_bound_to_analysis ? 'Yes (TER-01 / TER-02)' : 'Not Yet Bound',
                  Source: ds.data_source,
                },
              });
            });
            rect.addTo(group);
          }
        }
        return;
      }

      // 2) Vector Hypsometric DEM Zones / ALOS PALSAR 12.5m Derivatives (Elevation, Slope, OR TWI Wetness)
      if (ds.geojson && ds.geojson.features.length > 0) {
        const layer = L.geoJSON(ds.geojson, {
          style: (feature) => {
            const props = (feature?.properties || {}) as Record<string, unknown>;
            const elev = Number(props.mean_elev_m ?? props.elevation_m ?? props.elev ?? props.z ?? 25);
            const slope = Number(props.slope_deg ?? props.slope ?? 3.5);
            const twi = Number(props.twi ?? 7.5);
            const color =
              demSymbology === 'slope'
                ? demSlopeColor(Number.isFinite(slope) ? slope : 3.5)
                : demSymbology === 'twi'
                  ? demTwiColor(Number.isFinite(twi) ? twi : 7.5)
                  : demElevationColor(Number.isFinite(elev) ? elev : 25);
            return {
              color,
              weight: 1.1,
              dashArray: '4 4',
              fillColor: color,
              fillOpacity: 0.07,
            };
          },
          onEachFeature: (feature, leafletLayer) => {
            leafletLayer.on('click', () => {
              if (toolModeRef.current !== 'identify') return;
              const props = (feature.properties || {}) as Record<string, unknown>;
              const title =
                (lang === 'ar' ? props.zone_name_ar : props.zone_name_en) ||
                props.name ||
                ds.name;
              const symLabel =
                demSymbology === 'slope'
                  ? 'Slope Derivative (°)'
                  : demSymbology === 'twi'
                    ? 'Topographic Wetness Index (TWI)'
                    : 'Hypsometric Elevation (m)';
              onIdentifyRef.current?.({
                kind: 'dem',
                title: String(title),
                subtitle: `DEM ${ds.spatial_resolution} · ${symLabel}`,
                attributes: {
                  'DEM Resolution': ds.spatial_resolution,
                  'Elevation Band': String(props.elevation_band_m ?? props.mean_elev_m ?? 'N/A'),
                  'Mean Elevation (m)': Number(props.mean_elev_m ?? props.elevation_m ?? 0) || null,
                  'Mean Slope (°)': Number(props.slope_deg ?? props.slope ?? 0) || null,
                  'Slope Class': String(props.slope_class ?? 'Derived'),
                  'Aspect (°)': props.aspect_deg !== undefined ? Number(props.aspect_deg) : null,
                  'TWI (Wetness)': props.twi !== undefined ? Number(props.twi) : null,
                  'TRI (Ruggedness)': props.tri !== undefined ? Number(props.tri) : null,
                  'Bound to MCDA': ds.is_bound_to_analysis ? 'Active (TER-01 / TER-02)' : 'Unbound',
                },
              });
            });
          },
        });
        layer.addTo(group);
        return;
      }

      // 3) Georeferenced GeoTIFF Extent Footprint (when compressed TIFF has bbox without raw preview)
      if (ds.bbox) {
        const [minX, minY, maxX, maxY] = ds.bbox;
        const rect = L.rectangle(
          [
            [minY, minX],
            [maxY, maxX],
          ],
          {
            color: '#F59E0B',
            weight: 2,
            dashArray: '6 4',
            fillColor: '#EAB308',
            fillOpacity: opacities.demLayer * 0.2,
          }
        );
        rect.on('click', () => {
          if (toolModeRef.current !== 'identify') return;
          onIdentifyRef.current?.({
            kind: 'dem',
            title: ds.name,
            subtitle: `GeoTIFF DEM Footprint · ${ds.crs}`,
            attributes: {
              Geometry: ds.geometry_type,
              Resolution: ds.spatial_resolution,
              Extent: `[${ds.bbox?.join(', ')}]`,
              'Bound to MCDA': ds.is_bound_to_analysis ? 'Yes' : 'No',
            },
          });
        });
        rect.addTo(group);
      }
    });
  }, [datasets, visibility.demLayer, opacities.demLayer, demSymbology, hiddenDatasetIds, lang]);

  // Render D8 Watershed Catchments (Labeled Hazard Polygons) & Flash-Flood Pour Points (with Alluvial Impact Fans)
  useEffect(() => {
    const group = watershedsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (visibility.watershedsLayer === false) return;

    const hydroDatasets = datasets.filter(
      (d) =>
        d.category === 'hydrological' &&
        d.geojson &&
        d.geojson.features.length > 0 &&
        !hiddenDatasetIds.includes(d.id)
    );

    const wsOpacity = opacities.watershedsLayer ?? 0.56;

    hydroDatasets.forEach((ds) => {
      const basinPolygons = ds.geojson!.features.filter(
        (f) => f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon'
      );
      if (basinPolygons.length > 0) {
        const basinLayer = L.geoJSON(
          { type: 'FeatureCollection', features: basinPolygons } as GeoJSON.FeatureCollection,
          {
            style: (feature) => {
              const props = (feature?.properties || {}) as Record<string, unknown>;
              const hazard = String(props.flood_hazard_class ?? props.flood_risk_class ?? 'Moderate');
              const color = watershedHazardColor(hazard);
              return {
                color,
                weight: 2.2,
                dashArray: '7 4',
                fillColor: color,
                fillOpacity: wsOpacity * 0.4,
              };
            },
            onEachFeature: (feature, leafletLayer) => {
              leafletLayer.on('click', () => {
                if (toolModeRef.current !== 'identify') return;
                const props = (feature.properties || {}) as Record<string, unknown>;
                const title =
                  (lang === 'ar' ? props.basin_name_ar : props.basin_name_en) ||
                  props.name ||
                  ds.name;
                onIdentifyRef.current?.({
                  kind: 'watershed',
                  title: String(title),
                  subtitle:
                    lang === 'ar'
                      ? `حوض تصريف D8 · ${String(props.basin_code ?? '')}`
                      : `D8 Watershed Catchment · ${String(props.basin_code ?? '')}`,
                  attributes: {
                    'Basin Code': String(props.basin_code ?? '—'),
                    'Area (km²)': Number(props.area_km2 ?? 0) || null,
                    'Drainage Density (km/km²)': Number(props.drainage_density ?? 0) || null,
                    'Bifurcation Ratio (Rb)': Number(props.bifurcation_ratio ?? 0) || null,
                    'SCS Runoff CN': Number(props.runoff_cn ?? 0) || null,
                    'Peak Discharge (m³/s)': Number(props.peak_discharge_m3s ?? 0) || null,
                    'Flood Hazard': String(props.flood_hazard_class ?? 'Moderate'),
                  },
                });
              });
            },
          }
        );
        basinLayer.addTo(group);

        // Crisp Basin Name + Peak Discharge Callout Labels at Centroid
        basinPolygons.forEach((bf) => {
          try {
            const props = (bf.properties || {}) as Record<string, unknown>;
            const center = turf.centroid(bf).geometry.coordinates;
            const hazard = String(props.flood_hazard_class ?? 'Moderate');
            const color = watershedHazardColor(hazard);
            const nameRaw =
              (lang === 'ar' ? props.basin_name_ar : props.basin_name_en) ||
              props.basin_code ||
              '';
            const qVal = Number(props.peak_discharge_m3s ?? 0);
            const safeTitle = escapeHtml(String(nameRaw));
            const safeMeta = escapeHtml(qVal > 0 ? `Q=${qVal} m³/s` : hazard);
            L.marker([center[1], center[0]], {
              interactive: false,
              icon: L.divIcon({
                className: 'nexus-basin-label',
                html: `<div style="transform:translate(-50%,-50%);text-align:center;pointer-events:none;">
                  <div style="background:rgba(8,14,26,0.82);border:1px solid ${color};color:#F8FAFC;font-size:9.5px;font-weight:600;padding:1px 5px;border-radius:3px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.55);">${safeTitle} <span style="color:${color};font-family:'JetBrains Mono',monospace;">${safeMeta}</span></div>
                </div>`,
                iconSize: [0, 0],
              }),
            }).addTo(group);
          } catch {
            // skip malformed geometry centroid
          }
        });
      }

      const pourPoints = ds.geojson!.features.filter((f) => f.geometry?.type === 'Point');
      pourPoints.forEach((f) => {
        const coords = (f.geometry as GeoJSON.Point).coordinates;
        if (!coords || coords.length < 2) return;
        const props = (f.properties || {}) as Record<string, unknown>;
        const qPeak = Number(props.peak_discharge_m3s ?? 0);
        const hazard = String(props.flood_hazard_class ?? 'High');
        const dotColor = watershedHazardColor(hazard);
        const title =
          (lang === 'ar'
            ? props.outlet_name_ar ?? props.name_ar
            : props.outlet_name_en ?? props.name_en) ||
          props.name ||
          'Flash-Flood Pour Point';
        const safeQ = escapeHtml(qPeak > 0 ? `${qPeak} m³/s` : 'Outlet');

        // Coastal Flash-Flood Alluvial Fan Impact Zone (concentric circles scaled by Q Peak)
        const outerRadiusM = Math.min(6200, Math.max(1800, qPeak * 15));
        L.circle([coords[1], coords[0]], {
          radius: outerRadiusM,
          color: dotColor,
          weight: 1.4,
          dashArray: '4 4',
          fillColor: dotColor,
          fillOpacity: wsOpacity * 0.24,
          interactive: false,
        }).addTo(group);

        L.circle([coords[1], coords[0]], {
          radius: outerRadiusM * 0.45,
          color: dotColor,
          weight: 1.5,
          fillColor: dotColor,
          fillOpacity: wsOpacity * 0.42,
          interactive: false,
        }).addTo(group);

        const marker = L.marker([coords[1], coords[0]], {
          icon: L.divIcon({
            className: 'nexus-pour-point',
            html: `<div style="position:relative;display:flex;align-items:center;gap:4px;transform:translate(-50%,-50%);cursor:pointer;">
              <div class="nexus-pour-ring" style="position:absolute;left:5px;top:50%;width:22px;height:22px;border-radius:9999px;border:1.5px solid ${dotColor};pointer-events:none;"></div>
              <div style="width:11px;height:11px;background:${dotColor};border:2px solid #0B1220;transform:rotate(45deg);box-shadow:0 0 10px ${dotColor};position:relative;z-index:2;"></div>
              <span style="background:rgba(11,18,32,0.92);border:1px solid ${dotColor};color:#F8FAFC;font-size:9.5px;font-family:'JetBrains Mono',monospace;font-weight:700;padding:1px 5px;border-radius:3px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.6);">⚡ ${safeQ}</span>
            </div>`,
            iconSize: [0, 0],
          }),
        });
        marker.on('click', () => {
          if (toolModeRef.current !== 'identify') return;
          onIdentifyRef.current?.({
            kind: 'pour_point',
            title: String(title),
            subtitle:
              lang === 'ar'
                ? 'مصب سيل هيدرولوجي ونطاق غمر ساحلي (D8 Pour Point)'
                : 'D8 Hydrological Flash-Flood Pour Point & Alluvial Fan',
            attributes: {
              'Basin Code': String(props.basin_code ?? '—'),
              'Peak Discharge (m³/s)': qPeak || null,
              'Flood Impact Radius (km)': Number((outerRadiusM / 1000).toFixed(1)),
              'Flood Hazard': hazard,
              'Latitude': Number(coords[1].toFixed(4)),
              'Longitude': Number(coords[0].toFixed(4)),
            },
          });
        });
        marker.addTo(group);
      });
    });
  }, [datasets, visibility.watershedsLayer, opacities.watershedsLayer, hiddenDatasetIds, lang]);

  // Render Hydrological Wadi & Flash-Flood Drainage Networks with Glowing Strahler 1–5 + Animated Flow Pulses
  useEffect(() => {
    const group = wadisGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!visibility.wadisLayer) return;

    const wadiDatasets = datasets.filter(
      (d) =>
        d.category === 'hydrological' &&
        d.geojson &&
        d.geojson.features.length > 0 &&
        !hiddenDatasetIds.includes(d.id)
    );

    wadiDatasets.forEach((ds) => {
      const lineFeatures = ds.geojson!.features.filter(
        (f) => f.geometry?.type === 'LineString' || f.geometry?.type === 'MultiLineString'
      );
      if (lineFeatures.length === 0) return;
      const lineFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: lineFeatures };

      // 1) Wide luminous outer glow + dark casing beneath streams so Strahler 1–5 POP over Satellite & DEM
      const casingLayer = L.geoJSON(lineFc, {
        style: (feature) => {
          const props = (feature?.properties || {}) as Record<string, unknown>;
          const order = Number(
            props.strahler_order ?? props.wadi_order ?? props.order ?? props.grid_code ?? props.STREAM_ORD ?? 2
          );
          return {
            color: '#030712',
            weight: order >= 5 ? 8.8 : order === 4 ? 6.8 : order === 3 ? 5.0 : 3.2,
            opacity: opacities.wadisLayer * 0.72,
            interactive: false,
          };
        },
      });
      casingLayer.addTo(group);

      // 2) Core Hydrological Channel colored by Strahler Stream Order (1–5)
      const streamLayer = L.geoJSON(lineFc, {
        style: (feature) => {
          const props = (feature?.properties || {}) as Record<string, unknown>;
          const order = Number(
            props.strahler_order ?? props.wadi_order ?? props.order ?? props.grid_code ?? props.STREAM_ORD ?? 2
          );
          if (order >= 5) {
            return {
              color: '#00F5FF',
              weight: 4.6,
              opacity: opacities.wadisLayer,
            };
          }
          if (order === 4) {
            return {
              color: '#06B6D4',
              weight: 3.6,
              opacity: opacities.wadisLayer,
            };
          }
          if (order === 3) {
            return {
              color: '#22D3EE',
              weight: 2.6,
              opacity: opacities.wadisLayer * 0.96,
            };
          }
          if (order === 2) {
            return {
              color: '#38BDF8',
              weight: 1.9,
              opacity: opacities.wadisLayer * 0.9,
            };
          }
          return {
            color: '#7DD3FC',
            weight: 1.4,
            dashArray: '4 3',
            opacity: opacities.wadisLayer * 0.84,
          };
        },
        onEachFeature: (feature, leafletLayer) => {
          leafletLayer.on('click', () => {
            if (toolModeRef.current !== 'identify') return;
            const props = (feature.properties || {}) as Record<string, unknown>;
            const name =
              (lang === 'ar' ? props.wadi_name_ar : props.wadi_name_en) ||
              props.wadi_name_en ||
              props.name ||
              props.NAME ||
              ds.name;
            const order =
              props.strahler_order ??
              props.wadi_order ??
              props.order ??
              props.grid_code ??
              props.STREAM_ORD ??
              props.ORD_STRA ??
              'Detected';
            onIdentifyRef.current?.({
              kind: 'wadi',
              title: String(name),
              subtitle:
                lang === 'ar'
                  ? `شبكة الأودية ومخرات السيول · رتبة ${order}`
                  : `Wadi Drainage Channel · Strahler Order ${order}`,
              attributes: {
                'Wadi (AR)': String(props.wadi_name_ar ?? '—'),
                'Wadi (EN)': String(props.wadi_name_en ?? props.name ?? '—'),
                'Strahler Order': String(order),
                'Catchment (km²)': Number(props.catchment_km2 ?? 0) || null,
                'Flood Hazard': String(props.flood_risk_class ?? 'Active Drainage Line'),
                'DEM Derived': ds.spatial_resolution,
                Dataset: ds.name,
                'Bound to MCDA': ds.is_bound_to_analysis ? 'Active (HYD-01 / HYD-02)' : 'Not Bound',
              },
            });
          });
        },
      });
      streamLayer.addTo(group);

      // 3) Animated Downstream Flash-Flood Flow Pulses on Major Trunks (Strahler 3–5) via SVG renderer
      const majorTrunks = lineFeatures.filter((f) => {
        const props = (f.properties || {}) as Record<string, unknown>;
        const order = Number(
          props.strahler_order ?? props.wadi_order ?? props.order ?? props.grid_code ?? 2
        );
        return order >= 3;
      });
      if (majorTrunks.length > 0 && svgFlowRendererRef.current) {
        const flowAnimLayer = L.geoJSON(
          { type: 'FeatureCollection', features: majorTrunks } as GeoJSON.FeatureCollection,
          {
            style: (feature) => {
              const props = (feature?.properties || {}) as Record<string, unknown>;
              const order = Number(props.strahler_order ?? props.wadi_order ?? props.order ?? 3);
              return {
                renderer: svgFlowRendererRef.current!,
                color: '#E0F2FE',
                weight: order >= 5 ? 2.2 : order === 4 ? 1.8 : 1.3,
                dashArray: '8 16',
                opacity: opacities.wadisLayer * 0.9,
                className: 'nexus-wadi-flow-anim',
                interactive: false,
              };
            },
          }
        );
        flowAnimLayer.addTo(group);
      }
    });
  }, [datasets, visibility.wadisLayer, opacities.wadisLayer, hiddenDatasetIds, lang]);

  // Render All 11 Egyptian Coastal Governorate Administrative Boundaries & Floating Labels
  useEffect(() => {
    const group = allGovsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (visibility.governorateBoundaries === false) return;

    EGYPT_COASTAL_GOVERNORATES.forEach((gov) => {
      const isSelected = selectedGovernorate?.id === gov.id;
      const borderColor = gov.coast_type === 'red_sea' ? '#E5B567' : '#2DD4BF';
      const poly = L.geoJSON(gov.polygon, {
        style: {
          color: borderColor,
          weight: isSelected ? 1.2 : 1.7,
          dashArray: '6 4',
          opacity: isSelected ? 0.35 : 0.82,
          fillColor: borderColor,
          fillOpacity: isSelected ? 0.01 : 0.04,
        },
      });
      poly.on('click', () => {
        if (toolModeRef.current !== 'identify') return;
        onIdentifyRef.current?.({
          kind: 'governorate',
          title: lang === 'ar' ? gov.name_ar : gov.name_en,
          subtitle: `${gov.code} · ${gov.coast_type === 'red_sea' ? 'Red Sea Coast' : 'Mediterranean Coast'}`,
          attributes: {
            'Governorate (AR)': gov.name_ar,
            'Governorate (EN)': gov.name_en,
            'Coastline (km)': gov.coastline_km,
            'Coastal Zone Area (km²)': gov.coastal_area_km2,
            'Major Hubs': lang === 'ar' ? gov.hubs_ar : gov.hubs_en,
          },
        });
      });
      poly.addTo(group);

      if (!isSelected) {
        const safeName = escapeHtml(lang === 'ar' ? gov.name_ar : gov.name_en);
        const safeCode = escapeHtml(gov.code);
        L.marker(gov.center, {
          interactive: false,
          icon: L.divIcon({
            className: 'nexus-all-gov-lbl',
            html: `<div style="background:rgba(11,18,32,0.78);border:1px solid ${borderColor};color:#E2E8F0;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:600;white-space:nowrap;transform:translate(-50%,-50%);box-shadow:0 2px 6px rgba(0,0,0,0.45);">${safeCode} · ${safeName}</div>`,
            iconSize: [0, 0],
          }),
        }).addTo(group);
      }
    });
  }, [visibility.governorateBoundaries, selectedGovernorate, lang]);

  // Render Selected Egyptian Coastal Governorate Boundary & Highlight
  useEffect(() => {
    const group = govBoundaryGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!selectedGovernorate) return;

    const polyLayer = L.geoJSON(selectedGovernorate.polygon, {
      style: {
        color: '#F59E0B',
        weight: 2.6,
        dashArray: '8 4',
        fillColor: '#F59E0B',
        fillOpacity: 0.06,
      },
    });
    polyLayer.on('click', () => {
      if (toolModeRef.current !== 'identify') return;
      onIdentifyRef.current?.({
        kind: 'governorate',
        title: lang === 'ar' ? selectedGovernorate.name_ar : selectedGovernorate.name_en,
        subtitle: `${selectedGovernorate.code} · ${selectedGovernorate.coast_type === 'red_sea' ? 'Red Sea Coast' : 'Mediterranean Coast'}`,
        attributes: {
          'Governorate (AR)': selectedGovernorate.name_ar,
          'Governorate (EN)': selectedGovernorate.name_en,
          'Coastline (km)': selectedGovernorate.coastline_km,
          'Coastal Zone Area (km²)': selectedGovernorate.coastal_area_km2,
          'Major Hubs':
            lang === 'ar' ? selectedGovernorate.hubs_ar : selectedGovernorate.hubs_en,
        },
      });
    });
    polyLayer.addTo(group);

    const safeGovName = escapeHtml(lang === 'ar' ? selectedGovernorate.name_ar : selectedGovernorate.name_en);
    const safeGovCode = escapeHtml(selectedGovernorate.code);
    L.marker(selectedGovernorate.center, {
      interactive: false,
      icon: L.divIcon({
        className: 'nexus-gov-badge',
        html: `<div style="background:rgba(11,18,32,0.92);border:1.5px solid #F59E0B;color:#FDE68A;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600;white-space:nowrap;transform:translate(-50%,-145%);box-shadow:0 3px 10px rgba(0,0,0,0.55);">${safeGovCode} · ${safeGovName}</div>`,
        iconSize: [0, 0],
      }),
    }).addTo(group);
  }, [selectedGovernorate, lang]);

  // Render Live Governorate GIS MCDA Suitability Grid & Top 5 Recommended Coastal Zones
  useEffect(() => {
    const group = govGridGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (visibility.governorateGrid === false || !governorateSuitability) return;

    governorateSuitability.cells.forEach((cell) => {
      if (classFilter !== 'all' && cell.suitability_class !== classFilter) return;
      if (cell.score !== null && cell.score < minScoreFilter && cell.suitability_class !== 'excluded') return;

      const color = CLASS_COLORS[cell.suitability_class];
      const rect = L.rectangle(cell.bounds, {
        color,
        weight: 0.7,
        fillColor: color,
        fillOpacity: Math.min(0.85, opacities.suitabilityGrid * 0.85),
      });
      rect.on('click', () => {
        if (toolModeRef.current !== 'identify') return;
        onIdentifyRef.current?.({
          kind: 'governorate_cell',
          title:
            lang === 'ar'
              ? `خلية ملاءمة ${cell.id} — ${governorateSuitability.governorate_name_ar}`
              : `GIS Suitability Cell ${cell.id} — ${governorateSuitability.governorate_name_en}`,
          subtitle: `GIS MCDA · ${cell.suitability_class.replace('_', ' ').toUpperCase()}`,
          attributes: {
            'WLC Score (1–5)': cell.score,
            'Suitability Class': cell.suitability_class.replace('_', ' '),
            'DEM 12.5m Elevation (m)': cell.elevation_m,
            'DEM Slope (°)': cell.slope_deg,
            'Nearest Wadi (km)': cell.wadi_distance_km,
            'NASA POWER Climate Score': cell.climate_score,
            'LULC Class (ESA 10m)': cell.lulc_class || 'Bare / Sparse Coastal',
            'LULC Suitability (1–5)': cell.lulc_score ?? null,
            'Sentinel-2 NDVI': cell.ndvi ?? null,
            'USGS Landsat LST (°C)': cell.lst_c ?? null,
            'Air / Emissions Score (1–5)': cell.emissions_score ?? null,
            'Cell Area (km²)': cell.area_km2,
            'Excluded By': cell.excluded_reason || 'None',
            'Center Lat': cell.lat,
            'Center Lng': cell.lng,
          },
        });
      });
      rect.addTo(group);
    });

    // Plot Top 5 Recommended Zones as numbered cyan/emerald targets
    governorateSuitability.top_zones.slice(0, 5).forEach((z) => {
      const safeRank = escapeHtml(`#${z.rank}`);
      const safeScore = escapeHtml(z.score.toFixed(2));
      const marker = L.marker([z.lat, z.lng], {
        icon: L.divIcon({
          className: 'nexus-top-zone',
          html: `<div style="display:flex;align-items:center;gap:4px;transform:translate(-50%,-50%);cursor:pointer;">
            <div style="background:#22C55E;color:#052E16;font-weight:800;font-size:10px;font-family:'JetBrains Mono',monospace;padding:1px 5px;border-radius:3px;border:1.5px solid #0B1220;box-shadow:0 2px 8px rgba(34,197,94,0.65);">${safeRank}</div>
            <span style="background:rgba(11,18,32,0.92);border:1px solid #22C55E;color:#DCFCE7;font-size:10px;font-family:'JetBrains Mono',monospace;padding:1px 5px;border-radius:3px;white-space:nowrap;">${safeScore}/5</span>
          </div>`,
          iconSize: [0, 0],
        }),
      });
      marker.on('click', () => {
        if (toolModeRef.current !== 'identify') return;
        onIdentifyRef.current?.({
          kind: 'governorate_cell',
          title: lang === 'ar' ? `منطقة مرشحة ${safeRank} (${z.cell_id})` : `Recommended Zone ${safeRank} (${z.cell_id})`,
          subtitle: `${governorateSuitability.governorate_name_en} · GIS MCDA Top Ranked`,
          attributes: {
            Rank: `#${z.rank}`,
            'WLC Suitability Score': z.score,
            'DEM Elevation (m)': z.elevation_m,
            'DEM Slope (°)': z.slope_deg,
            'Wadi Distance (km)': z.wadi_distance_km,
            Latitude: z.lat,
            Longitude: z.lng,
          },
        });
      });
      marker.addTo(group);
    });
  }, [
    governorateSuitability,
    visibility.governorateGrid,
    opacities.suitabilityGrid,
    classFilter,
    minScoreFilter,
    lang,
  ]);

  // Render All 11 Egyptian Coastal Governorates NASA POWER Climate Stations
  useEffect(() => {
    const group = climateGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!visibility.climateLayer) return;

    EGYPT_COASTAL_GOVERNORATES.forEach((gov) => {
      const [lat, lng] = gov.center;
      const isSelected =
        selectedClimateCoords &&
        Math.abs(selectedClimateCoords.lat - lat) < 0.12 &&
        Math.abs(selectedClimateCoords.lng - lng) < 0.12;
      const safeLabel = escapeHtml(lang === 'ar' ? gov.name_ar : gov.name_en);
      const safeCode = escapeHtml(gov.code);

      const marker = L.marker([lat, lng], {
        icon: L.divIcon({
          className: 'nexus-climate-station',
          html: `<div style="display:flex;align-items:center;gap:4px;transform:translate(-50%,-50%);cursor:pointer;">
            <div style="width:11px;height:11px;border-radius:9999px;background:${isSelected ? '#F59E0B' : '#38BDF8'};border:2px solid #0B1220;box-shadow:0 0 9px ${isSelected ? '#F59E0B' : '#38BDF8'};"></div>
            <span style="background:rgba(11,18,32,0.92);border:1px solid ${isSelected ? '#F59E0B' : '#38BDF8'};color:#F8FAFC;font-size:10px;padding:1px 6px;border-radius:4px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.45);">${safeCode} · ${safeLabel}</span>
          </div>`,
          iconSize: [0, 0],
        }),
      });

      marker.on('click', () => {
        if (toolModeRef.current !== 'identify') return;
        onSelectClimatePointRef.current?.(lat, lng, lang === 'ar' ? gov.name_ar : gov.name_en);
        onIdentifyRef.current?.({
          kind: 'climate',
          title: lang === 'ar' ? gov.name_ar : gov.name_en,
          subtitle:
            lang === 'ar'
              ? 'محطة مناخ NASA POWER + Open-Meteo'
              : 'NASA POWER + Open-Meteo Coastal Station',
          attributes: {
            Code: gov.code,
            Coast: gov.coast_type === 'red_sea' ? 'Red Sea' : 'Mediterranean',
            'Coastline (km)': gov.coastline_km,
            Latitude: lat,
            Longitude: lng,
          },
        });
      });

      marker.addTo(group);
    });
  }, [visibility.climateLayer, selectedClimateCoords, lang]);

  // Render Other Uploaded Vector Datasets (non-DEM, non-Wadi)
  useEffect(() => {
    const group = datasetsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!visibility.uploadedDatasets) return;

    datasets
      .filter(
        (d) =>
          d.category !== 'terrain' &&
          d.category !== 'hydrological' &&
          d.format !== 'DEM' &&
          d.geojson &&
          d.geojson.features.length > 0 &&
          !hiddenDatasetIds.includes(d.id)
      )
      .forEach((ds) => {
        const layerColor =
          ds.category === 'environmental'
            ? '#10B981'
            : ds.category === 'transportation'
              ? '#F59E0B'
              : ds.category === 'infrastructure'
                ? '#EC4899'
                : '#A78BFA';

        const layer = L.geoJSON(ds.geojson!, {
          style: {
            color: layerColor,
            weight: 2,
            fillColor: layerColor,
            fillOpacity: 0.16,
          },
          pointToLayer: (_f, latlng) =>
            L.circleMarker(latlng, {
              radius: 5,
              color: layerColor,
              fillColor: layerColor,
              fillOpacity: 0.85,
              weight: 1.5,
            }),
        });
        layer.on('click', () => {
          if (toolModeRef.current !== 'identify') return;
          onIdentifyRef.current?.({
            kind: 'dataset',
            title: ds.name,
            subtitle: `${ds.format} · ${ds.crs}`,
            attributes: {
              Category: ds.category,
              Features: ds.feature_count,
              Status: ds.processing_status,
              Quality: ds.quality_status,
              'Bound to Analysis': ds.is_bound_to_analysis ? 'Yes' : 'No',
              Source: ds.data_source,
            },
          });
        });
        layer.addTo(group);
      });
  }, [datasets, visibility.uploadedDatasets, hiddenDatasetIds]);

  // Render Candidate Sites
  useEffect(() => {
    const group = sitesGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!visibility.sites) return;

    sites.forEach((site) => {
      const evalRes = activeRun?.site_results.find((r) => r.site_id === site.id);
      const isSelected = selectedSiteId === site.id;

      const poly = L.geoJSON(site.polygon, {
        style: {
          color: isSelected ? '#F8FAFC' : '#38BDF8',
          weight: isSelected ? 3 : 2,
          fillColor: '#38BDF8',
          fillOpacity: opacities.sites * 0.16,
        },
      });

      poly.on('click', () => {
        if (toolModeRef.current !== 'identify') return;
        onIdentifyRef.current?.({
          kind: 'site',
          siteId: site.id,
          title: lang === 'ar' ? site.name_ar : site.name_en,
          subtitle: `${site.site_code} · ${lang === 'ar' ? site.governorate_ar : site.governorate_en}`,
          attributes: {
            Mode: site.data_mode.toUpperCase(),
            Rank: evalRes?.rank ? `#${evalRes.rank}` : 'Not Ranked',
            'Mean Score': evalRes?.average_score ?? null,
            'Total Area (km²)': site.area_km2,
            'Highly Suitable (%)': evalRes?.highly_suitable_pct ?? null,
            'Excluded (%)': evalRes?.excluded_pct ?? null,
            'Elevation (m)': site.indicators.mean_elevation_m,
            'Slope (°)': site.indicators.mean_slope_deg,
            'Wadi Distance (km)': site.indicators.wadi_distance_km,
            'Flood Risk (1-5)': site.indicators.flash_flood_risk_index,
            'Shoreline Dist (m)': site.indicators.shoreline_distance_m,
            'Highway Dist (km)': site.indicators.major_road_distance_km,
            'Data Completeness (%)': site.data_completeness_pct,
          },
        });
      });

      poly.addTo(group);

      const safeCode = escapeHtml(site.site_code);
      const marker = L.marker(site.centroid, {
        icon: L.divIcon({
          className: 'nexus-site-label',
          html: `<div style="background:rgba(11,18,32,0.92);border:1px solid ${isSelected ? '#22D3EE' : '#475569'};color:#F1F5F9;padding:2px 6px;border-radius:4px;font-size:11px;font-family:'JetBrains Mono',monospace;white-space:nowrap;transform:translate(-50%,-50%);box-shadow:0 2px 6px rgba(0,0,0,0.45);">${safeCode}${evalRes?.average_score ? ` · ${evalRes.average_score.toFixed(2)}` : ''}</div>`,
          iconSize: [0, 0],
        }),
        interactive: false,
      });
      marker.addTo(group);
    });
  }, [sites, activeRun, visibility.sites, opacities.sites, selectedSiteId, lang]);

  // Render Suitability Raster Grid Cells
  useEffect(() => {
    const group = gridGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!visibility.suitabilityGrid || !activeRun) return;

    activeRun.grid_cells.forEach((cell: SuitabilityGridCell) => {
      if (classFilter !== 'all' && cell.suitability_class !== classFilter) return;
      if (cell.score !== null && cell.score < minScoreFilter && cell.suitability_class !== 'excluded') return;

      const color = CLASS_COLORS[cell.suitability_class];
      const rect = L.rectangle(cell.bounds, {
        color,
        weight: 0.4,
        fillColor: color,
        fillOpacity: opacities.suitabilityGrid,
      });

      rect.on('click', () => {
        if (toolModeRef.current !== 'identify') return;
        const attrs: Record<string, string | number | null> = {
          'Cell ID': cell.id,
          'Suitability Class': cell.suitability_class.replace('_', ' '),
          'WLC Score': cell.score,
          'Cell Area (km²)': cell.area_km2,
          'Center Lat': cell.lat,
          'Center Lng': cell.lng,
          'Excluded By': cell.excluded_by || 'None',
        };
        onIdentifyRef.current?.({
          kind: 'cell',
          siteId: cell.site_id,
          title: `Raster Cell ${cell.id}`,
          subtitle: activeRun.scenario_name_en,
          attributes: attrs,
        });
      });

      rect.addTo(group);
    });
  }, [activeRun, visibility.suitabilityGrid, opacities.suitabilityGrid, classFilter, minScoreFilter]);

  // Render Independent Exclusion Constraints
  useEffect(() => {
    const group = constraintsGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!visibility.constraints) return;

    constraints
      .filter((c) => c.is_active)
      .forEach((c) => {
        const layer = L.geoJSON(c.geojson, {
          style: {
            color: '#EF4444',
            weight: 1.6,
            dashArray: '4 4',
            fillColor: '#EF4444',
            fillOpacity: opacities.constraints * 0.42,
          },
        });
        layer.on('click', () => {
          if (toolModeRef.current !== 'identify') return;
          onIdentifyRef.current?.({
            kind: 'constraint',
            title: lang === 'ar' ? c.name_ar : c.name_en,
            subtitle: `${c.code} · Hard Exclusion Mask`,
            attributes: {
              Type: c.constraint_type.replace('_', ' '),
              'Buffer (m)': c.buffer_meters,
              'Area (km²)': c.area_km2,
              Authority: c.authority_source,
              Verified: c.is_verified_authoritative ? 'Authoritative' : 'Illustrative Placeholder',
            },
          });
        });
        layer.addTo(group);
      });
  }, [constraints, visibility.constraints, opacities.constraints, lang]);

  const utm = wgs84ToUtm(cursorCoords.lat, cursorCoords.lng);
  const currentBasemapMeta = BASEMAP_CATALOG[basemap] || BASEMAP_CATALOG.esri_hybrid;

  const activeWayback = temporal?.enabled
    ? waybackReleases.find((r) => r.id === temporal.activeReleaseId) ||
      waybackReleases[waybackReleases.length - 1]
    : null;
  const beforeWayback =
    temporal?.enabled && temporal.compareMode
      ? waybackReleases.find((r) => r.id === temporal.beforeReleaseId) || waybackReleases[0]
      : null;

  return (
    <div ref={wrapperRef} className={`relative w-full ${heightClass} overflow-hidden bg-[#080E1A]`}>
      <div
        ref={containerRef}
        className={`w-full h-full ${toolMode !== 'identify' ? 'cursor-crosshair' : ''}`}
      />

      {/* Interactive Before / After Temporal Swipe Divider Handle */}
      {temporal?.enabled && temporal.compareMode && beforeWayback && activeWayback && (
        <div
          className="absolute top-0 bottom-0 z-[460] pointer-events-none"
          style={{ left: `${temporal.swipePercent}%` }}
        >
          <div className="absolute top-0 bottom-0 -left-[1px] w-[2px] bg-[var(--nexus-accent)] shadow-[0_0_12px_rgba(229,181,103,0.75)]" />
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              setDraggingSwipe(true);
            }}
            className="pointer-events-auto absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-[var(--nexus-glass)] backdrop-blur-xl border-2 border-[var(--nexus-accent)] text-[var(--nexus-accent)] shadow-[var(--nexus-shadow)] flex items-center justify-center cursor-ew-resize select-none hover:bg-[var(--nexus-elevated)]"
            title={lang === 'ar' ? 'اسحب للمقارنة بين السنتين' : 'Drag to compare Before vs After'}
          >
            <span className="font-mono text-xs font-bold tracking-tighter">◄►</span>
          </button>

          {/* Floating Before / After Epoch Badges */}
          <div className="absolute top-28 right-3 bg-[var(--nexus-glass)] backdrop-blur-xl border border-[var(--nexus-accent)]/60 text-[var(--nexus-accent)] px-2.5 py-1 rounded-xl text-[11px] font-mono tabular-nums whitespace-nowrap shadow-[var(--nexus-shadow)]">
            ← {lang === 'ar' ? 'قبل' : 'BEFORE'}: {beforeWayback.year} ({beforeWayback.date})
          </div>
          <div className="absolute top-28 left-3 bg-[var(--nexus-glass)] backdrop-blur-xl border border-[var(--nexus-teal)]/60 text-[var(--nexus-teal)] px-2.5 py-1 rounded-xl text-[11px] font-mono tabular-nums whitespace-nowrap shadow-[var(--nexus-shadow)]">
            {lang === 'ar' ? 'بعد' : 'AFTER'}: {activeWayback.year} ({activeWayback.date}) →
          </div>
        </div>
      )}

      {/* Floating Bottom-Center Observatory HUD: North Compass + Live Cursor DEM/Coords + Expandable Map Legend (Zero overlap with floating side drawers) */}
      <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-[465] flex flex-col items-center gap-2 max-w-[92%]">
        {/* Expandable Multi-Layer Cartographic Legend Popover */}
        {legendOpen && (
          <div className="w-[min(90vw,540px)] bg-[var(--nexus-glass)] backdrop-blur-xl border border-[var(--nexus-border)] px-4 py-3 rounded-2xl text-[11px] text-[var(--nexus-text)] shadow-[var(--nexus-shadow)] space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[var(--nexus-text)] text-xs">
                  {lang === 'ar' ? 'مفتاح الطبقات والرموز الكارتوجرافية' : 'Cartographic Layer Legend'}
                </span>
                <span className="text-[10px] font-mono text-[var(--nexus-muted)]">
                  {temporal?.enabled && activeWayback
                    ? `Wayback ${activeWayback.year}`
                    : lang === 'ar'
                      ? currentBasemapMeta.label_ar
                      : currentBasemapMeta.label_en}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLegendOpen(false)}
                className="text-[11px] text-[var(--nexus-muted)] hover:text-[var(--nexus-accent)] transition-colors"
              >
                {lang === 'ar' ? 'إغلاق' : 'Close'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--nexus-border)]">
              {visibility.demLayer && (
                <div className="space-y-1.5">
                  <div className="font-medium text-[var(--nexus-accent)] text-[10.5px]">
                    {demSymbology === 'slope'
                      ? lang === 'ar'
                        ? 'الانحدار الحقيقي (Slope °)'
                        : 'DEM Slope Gradient (°)'
                      : demSymbology === 'aspect'
                        ? lang === 'ar'
                          ? 'اتجاه الميول (Aspect 360°)'
                          : 'DEM Aspect (N/E/S/W)'
                        : demSymbology === 'twi'
                          ? lang === 'ar'
                            ? 'الجريان وتعمق الأودية (TWI)'
                            : 'DEM Hydro Flow & TWI'
                          : lang === 'ar'
                            ? `الارتفاعات 3D DEM ${showDemContours ? '+ كنتور' : ''}`
                            : `3D DEM Relief ${showDemContours ? '+ Contours' : ''}`}
                  </div>
                  <div
                    className="h-2 w-full rounded-full border border-white/10"
                    style={{
                      background:
                        demSymbology === 'slope'
                          ? 'linear-gradient(90deg, #10B981 0%, #84CC16 22%, #FACC15 48%, #F97316 74%, #EF4444 100%)'
                          : demSymbology === 'aspect'
                            ? 'linear-gradient(90deg, #06B6D4 0%, #10B981 25%, #F59E0B 50%, #A855F7 75%, #06B6D4 100%)'
                            : demSymbology === 'twi'
                              ? 'linear-gradient(90deg, #1E293B 0%, #0F4C81 35%, #0284C7 68%, #00F5FF 100%)'
                              : 'linear-gradient(90deg, #0D9488 0%, #22C55E 16%, #A3E635 32%, #FACC15 48%, #F97316 64%, #DC2626 80%, #F8FAFC 100%)',
                    }}
                  />
                  <div className="flex justify-between font-mono text-[9.5px] text-[var(--nexus-muted)] tabular-nums">
                    {demSymbology === 'slope' ? (
                      <>
                        <span>0°</span>
                        <span>3°</span>
                        <span>7°</span>
                        <span>15°</span>
                        <span>25°+</span>
                      </>
                    ) : demSymbology === 'aspect' ? (
                      <>
                        <span>N</span>
                        <span>E</span>
                        <span>S</span>
                        <span>W</span>
                        <span>N</span>
                      </>
                    ) : demSymbology === 'twi' ? (
                      <>
                        <span>{lang === 'ar' ? 'قمة جافة' : 'Ridge'}</span>
                        <span>{lang === 'ar' ? 'جريان' : 'Runoff'}</span>
                        <span className="text-[var(--nexus-teal)]">
                          {lang === 'ar' ? 'مجرى وادي' : 'Wadi Flow'}
                        </span>
                      </>
                    ) : (
                      <>
                        <span>0m</span>
                        <span>55m</span>
                        <span>280m</span>
                        <span>750m</span>
                        <span>2000m+</span>
                      </>
                    )}
                  </div>
                </div>
              )}

              {visibility.wadisLayer && (
                <div className="space-y-1.5">
                  <div className="font-medium text-[var(--nexus-teal)] text-[10.5px]">
                    {lang === 'ar' ? 'الأودية وجريان السيول (Strahler)' : 'Flowing Wadis (Strahler 1–5)'}
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-[var(--nexus-text-soft)]">
                    <div className="flex items-center gap-1.5">
                      <span className="w-4 h-[3px] bg-[#00F5FF] inline-block rounded-full shrink-0" />
                      <span>{lang === 'ar' ? 'رتبة 5' : 'Order 5'}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-4 h-[2.5px] bg-[#06B6D4] inline-block rounded-full shrink-0" />
                      <span>{lang === 'ar' ? 'رتبة 4' : 'Order 4'}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-4 h-[2px] bg-[#22D3EE] inline-block rounded-full shrink-0" />
                      <span>{lang === 'ar' ? 'رتبة 3' : 'Order 3'}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-4 h-[1.5px] bg-[#7DD3FC] inline-block shrink-0" />
                      <span>{lang === 'ar' ? 'رتبة 1–2' : 'Order 1–2'}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--nexus-border)] text-[10px] text-[var(--nexus-text-soft)]">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#22C55E] inline-block" />
                  <span>{lang === 'ar' ? 'ملائم جداً' : 'High'}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#38BDF8] inline-block" />
                  <span>{lang === 'ar' ? 'متوسط' : 'Moderate'}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#F59E0B] inline-block" />
                  <span>{lang === 'ar' ? 'منخفض' : 'Low'}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-[#EF4444] inline-block" />
                  <span>{lang === 'ar' ? 'مستبعد' : 'Excluded'}</span>
                </span>
              </div>
              {visibility.governorateBoundaries !== false && (
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3.5 h-2.5 border border-dashed border-[#E5B567] bg-[#E5B567]/15 inline-block rounded-xs" />
                    <span>{lang === 'ar' ? 'حدود محافظات البحر الأحمر' : 'Red Sea Gov. Borders'}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3.5 h-2.5 border border-dashed border-[#2DD4BF] bg-[#2DD4BF]/15 inline-block rounded-xs" />
                    <span>{lang === 'ar' ? 'حدود المتوسط' : 'Med Gov. Borders'}</span>
                  </span>
                </div>
              )}
              {visibility.hydroshedsWadisLayer && (
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3.5 h-0.5 bg-[#00F5FF] inline-block" />
                    <span>{lang === 'ar' ? 'أودية HydroSHEDS حية' : 'WWF HydroSHEDS Wadis'}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-2.5 border border-dashed border-[#06B6D4] inline-block rounded-xs" />
                    <span>{lang === 'ar' ? 'أحواض HydroBASINS' : 'HydroBASINS L7'}</span>
                  </span>
                </div>
              )}
              {visibility.watershedsLayer !== false && (
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-2.5 border border-dashed border-[#F97316] bg-[#F97316]/30 inline-block rounded-xs" />
                    <span>{lang === 'ar' ? 'حوض D8' : 'D8 Basin'}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full border border-[#F43F5E] bg-[#F43F5E]/40 inline-block" />
                    <span>{lang === 'ar' ? 'مصب سيل' : 'Flood Fan'}</span>
                  </span>
                </div>
              )}
            </div>

            {(visibility.lulcLayer ||
              visibility.usgsLandsatLayer ||
              visibility.sentinel2Layer ||
              visibility.landsatThermalLayer ||
              visibility.emissionsLayer ||
              (spectralOverlay && spectralOverlay !== 'none')) && (
              <div className="space-y-2 pt-2 border-t border-[var(--nexus-border)] text-[10px] text-[var(--nexus-text-soft)]">
                <div className="flex flex-wrap items-center gap-2.5">
                  {visibility.lulcLayer && (
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#A59B8F] inline-block" />
                      <span>
                        {lang === 'ar'
                          ? `الغطاء الأرضي Living Atlas 10m (${lulcYear})`
                          : `Esri Living Atlas LULC 10m (${lulcYear})`}
                      </span>
                    </span>
                  )}
                  {visibility.usgsLandsatLayer && (
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#22C55E] inline-block" />
                      <span>
                        {lang === 'ar'
                          ? `مرئيات USGS Landsat (${sentinelYear} · ${usgsBand.toUpperCase()})`
                          : `USGS Landsat (${sentinelYear} · ${usgsBand.toUpperCase()})`}
                      </span>
                    </span>
                  )}
                  {visibility.sentinel2Layer && (
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981] inline-block" />
                      <span>
                        {lang === 'ar'
                          ? `مرئيات ${Number(sentinelYear) < 2015 ? 'USGS Landsat' : 'Sentinel-2'} (${sentinelYear})`
                          : `${Number(sentinelYear) < 2015 ? 'USGS Landsat' : 'Sentinel-2'} (${sentinelYear})`}
                      </span>
                    </span>
                  )}
                  {visibility.landsatThermalLayer && (
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#F97316] inline-block" />
                      <span>
                        {lang === 'ar'
                          ? `حرارة السطح Landsat/GIBS (${eoDate})`
                          : `Thermal LST (${eoDate})`}
                      </span>
                    </span>
                  )}
                  {visibility.emissionsLayer && (
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#A855F7] inline-block" />
                      <span>
                        {lang === 'ar'
                          ? `الانبعاثات والهباء S5P (${eoDate})`
                          : `Atmospheric Aerosol (${eoDate})`}
                      </span>
                    </span>
                  )}
                </div>
                {visibility.lulcLayer && (
                  <div className="grid grid-cols-4 gap-1 pt-1 border-t border-[var(--nexus-border)] text-[9px]">
                    {[
                      ['#419BDF', lang === 'ar' ? 'مياه' : 'Water'],
                      ['#397D49', lang === 'ar' ? 'أشجار' : 'Trees'],
                      ['#E49635', lang === 'ar' ? 'زراعة' : 'Crops'],
                      ['#C4281B', lang === 'ar' ? 'عمران' : 'Built'],
                      ['#A59B8F', lang === 'ar' ? 'جرداء' : 'Bare'],
                      ['#E3E2C3', lang === 'ar' ? 'مراعي' : 'Range'],
                      ['#7A87C6', lang === 'ar' ? 'رطبة' : 'Flooded'],
                    ].map(([col, lbl]) => (
                      <span key={lbl} className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: col }} />
                        <span className="truncate">{lbl}</span>
                      </span>
                    ))}
                  </div>
                )}
                {spectralOverlay && spectralOverlay !== 'none' && SPECTRAL_LAYER_CATALOG[spectralOverlay] && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between font-mono text-[9.5px]">
                      <span className="text-[var(--nexus-accent)] font-semibold">
                        GEE · {lang === 'ar' ? SPECTRAL_LAYER_CATALOG[spectralOverlay].name_ar : SPECTRAL_LAYER_CATALOG[spectralOverlay].name_en}
                      </span>
                      <span className="text-[var(--nexus-teal)]">{eoDate}</span>
                    </div>
                    <div
                      className="h-2 rounded-full border border-white/10"
                      style={{ background: SPECTRAL_LAYER_CATALOG[spectralOverlay].gradientCss }}
                    />
                    <div className="flex justify-between font-mono text-[9px] text-[var(--nexus-muted)]">
                      <span>{SPECTRAL_LAYER_CATALOG[spectralOverlay].minLabel}</span>
                      <span>{SPECTRAL_LAYER_CATALOG[spectralOverlay].midLabel}</span>
                      <span>{SPECTRAL_LAYER_CATALOG[spectralOverlay].maxLabel}</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Compact Single-Row Floating Telemetry & Legend Bar */}
        <div className="flex items-center gap-2.5 bg-[var(--nexus-glass)] backdrop-blur-xl border border-[var(--nexus-border)] px-3.5 py-1.5 rounded-2xl text-[11px] font-mono tabular-nums text-[var(--nexus-text-soft)] shadow-[var(--nexus-shadow)]">
          {/* Mini Compass Rose */}
          <svg viewBox="0 0 36 36" className="w-5 h-5 shrink-0" aria-label="North Arrow">
            <circle cx="18" cy="18" r="15" fill="none" stroke="var(--nexus-border)" strokeWidth="1.5" />
            <polygon points="18,4 22.5,18 18,15.2" fill="var(--nexus-accent)" />
            <polygon points="18,4 13.5,18 18,15.2" fill="var(--nexus-text)" />
            <polygon points="18,32 21,18 18,20.5" fill="var(--nexus-muted)" />
            <polygon points="18,32 15,18 18,20.5" fill="var(--nexus-muted)" opacity="0.6" />
          </svg>

          {cursorDem && (
            <>
              <span className="text-[var(--nexus-accent)] font-semibold whitespace-nowrap">
                DEM {cursorDem.elevation_m}m
              </span>
              <span className="text-[var(--nexus-teal)] whitespace-nowrap">
                {cursorDem.slope_deg}°
              </span>
              <span className="opacity-25">|</span>
            </>
          )}

          <span className="whitespace-nowrap">
            {cursorCoords.lat.toFixed(4)}°N, {cursorCoords.lng.toFixed(4)}°E
          </span>

          <span className="opacity-25 hidden lg:inline">|</span>
          <span className="text-[var(--nexus-muted)] hidden lg:inline whitespace-nowrap">
            {utm.epsg}
          </span>

          <span className="opacity-25">|</span>
          <button
            type="button"
            onClick={() => setLegendOpen((v) => !v)}
            className={`font-sans text-[11px] font-medium px-2 py-0.5 rounded-lg transition-colors whitespace-nowrap ${
              legendOpen
                ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)]'
                : 'text-[var(--nexus-text)] hover:text-[var(--nexus-accent)]'
            }`}
          >
            {lang === 'ar' ? 'مفتاح الخريطة' : 'Legend'}
          </button>
        </div>
      </div>
    </div>
  );
}
