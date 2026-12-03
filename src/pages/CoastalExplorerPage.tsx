import {
  CheckCircle2,
  CloudSun,
  Compass,
  Download,
  Droplets,
  Eye,
  EyeOff,
  FileUp,
  History,
  Info,
  Layers,
  Link2,
  MapPin,
  Maximize2,
  Mountain,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Ruler,
  Satellite,
  Search,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  Square,
  Sun,
  Target,
  Thermometer,
  Trash2,
  Wind,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BASEMAP_CATALOG,
  CoastalMap,
  DEFAULT_BASEMAP_STYLE,
  type BasemapId,
  type IdentifiedFeature,
  type LayerOpacities,
  type LayerVisibility,
  type MapToolMode,
  type UsgsLandsatBand,
} from '../components/CoastalMap.tsx';
import { api } from '../lib/api.ts';
import { exportSuitabilityMapPng } from '../lib/exporters.ts';
import type { SpectralLayerId } from '../lib/spectralTileEngine.ts';
import { EGYPT_COASTAL_GOVERNORATES, getGovernorateById } from '../shared/governorates.ts';
import { t } from '../shared/i18n.ts';
import { CRITERION_CATEGORIES } from '../shared/mcda.ts';
import type {
  AnalysisRun,
  BasemapStyleOptions,
  CandidateSite,
  CoastalClimateReport,
  CoastalGovernorate,
  CriterionCategoryKey,
  DemProfilePoint,
  DemSymbologyMode,
  ExclusionConstraint,
  GovernorateSuitabilityResult,
  GovernorateSuitabilityWeights,
  HydrologyAnalysisSummary,
  Language,
  NasaPowerEgyptRow,
  ProjectSettings,
  SpatialDataset,
  StudyRegion,
  SuitabilityClass,
  TemporalViewState,
  WaybackRelease,
} from '../shared/types.ts';

interface CoastalExplorerPageProps {
  lang: Language;
  settings: ProjectSettings;
  regions: StudyRegion[];
  sites: CandidateSite[];
  constraints: ExclusionConstraint[];
  datasets: SpatialDataset[];
  runs: AnalysisRun[];
  onRefresh: () => Promise<void>;
}

const BASEMAP_SWATCHES: Record<BasemapId, string> = {
  esri_hybrid: 'linear-gradient(135deg, #16324A 0%, #2B4C3F 50%, #9E8A68 100%)',
  esri_imagery: 'linear-gradient(135deg, #0D2538 0%, #1F4037 55%, #8C7853 100%)',
  esri_dark_gray: 'linear-gradient(135deg, #1E242B 0%, #2C343E 55%, #12161B 100%)',
  esri_topo: 'linear-gradient(135deg, #A3C4BC 0%, #E7DFC6 55%, #C6B497 100%)',
  esri_ocean: 'linear-gradient(135deg, #0E4D78 0%, #3E89B4 55%, #D8D2C0 100%)',
  esri_terrain: 'linear-gradient(135deg, #6B8E78 0%, #C8B89A 55%, #8C735B 100%)',
  carto_dark: 'linear-gradient(135deg, #0F172A 0%, #1E293B 100%)',
  osm_standard: 'linear-gradient(135deg, #AAD3DF 0%, #F2EFE9 55%, #CDEBB0 100%)',
};

export function CoastalExplorerPage({
  lang,
  settings,
  regions,
  sites,
  constraints,
  datasets,
  runs,
  onRefresh,
}: CoastalExplorerPageProps) {
  const mode = settings.operating_mode;
  const modeSites = sites.filter((s) => s.data_mode === mode);
  const modeConstraints = constraints.filter((c) => c.data_mode === mode);
  const modeDatasets = datasets.filter((d) => d.data_mode === mode);
  const modeRuns = runs.filter((r) => r.data_mode === mode);

  const [selectedRunId, setSelectedRunId] = useState<string>(modeRuns[0]?.id || runs[0]?.id || '');
  const activeRun = modeRuns.find((r) => r.id === selectedRunId) || modeRuns[0] || null;

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(false);
  const [leftTab, setLeftTab] = useState<'layers' | 'basemaps' | 'data'>('layers');
  const [styleStudioOpen, setStyleStudioOpen] = useState(true);

  // Default to Esri Satellite Hybrid with Hillshade & crisp cartographic enhancement
  const [basemap, setBasemap] = useState<BasemapId>('esri_hybrid');
  const [basemapStyle, setBasemapStyle] = useState<BasemapStyleOptions>(DEFAULT_BASEMAP_STYLE);
  const [wmsUrl, setWmsUrl] = useState('');
  const [wmsLayers, setWmsLayers] = useState('');

  const [visibility, setVisibility] = useState<LayerVisibility>({
    governorateBoundaries: true,
    regions: true,
    sites: true,
    suitabilityGrid: true,
    governorateGrid: true,
    constraints: true,
    demLayer: true,
    wadisLayer: true,
    watershedsLayer: true,
    hydroReferenceLayer: true,
    hydroshedsWadisLayer: true,
    climateLayer: true,
    lulcLayer: false,
    usgsLandsatLayer: false,
    sentinel2Layer: false,
    landsatThermalLayer: false,
    emissionsLayer: false,
    uploadedDatasets: true,
  });

  const [opacities, setOpacities] = useState<LayerOpacities>({
    suitabilityGrid: 0.65,
    constraints: 0.72,
    sites: 0.85,
    demLayer: 0.68,
    wadisLayer: 0.96,
    watershedsLayer: 0.58,
    eoLayer: 0.72,
  });

  const [demSymbology, setDemSymbology] = useState<DemSymbologyMode>('elevation');
  const [showDemContours, setShowDemContours] = useState<boolean>(true);
  const [eoDate, setEoDate] = useState<string>('2025-07-15');
  const [sentinelYear, setSentinelYear] = useState<string>('2025');
  const [lulcYear, setLulcYear] = useState<string>('2025');
  const [usgsBand, setUsgsBand] = useState<UsgsLandsatBand>('natural');
  const [hydroShedsStats, setHydroShedsStats] = useState<{
    wadisCount: number;
    basinsCount: number;
    loading: boolean;
  }>({ wadisCount: 0, basinsCount: 0, loading: false });
  const [spectralOverlay, setSpectralOverlay] = useState<SpectralLayerId | 'none'>('none');
  const [visualPreset, setVisualPreset] = useState<
    'hybrid' | 'dem3d' | 'hydrology' | 'slope' | 'suitability' | 'gee_eo'
  >('hybrid');
  const [rightTab, setRightTab] = useState<
    'suitability' | 'climate' | 'hydrology' | 'inspector' | 'summary'
  >('hydrology');

  // Selected Egyptian Coastal Governorate + Live GIS MCDA Suitability Studio
  const [selectedGovId, setSelectedGovId] = useState<string>('gov-red-sea');
  const selectedGovernorate: CoastalGovernorate | null = selectedGovId
    ? getGovernorateById(selectedGovId) || null
    : null;
  const [govWeights, setGovWeights] = useState<GovernorateSuitabilityWeights>({
    terrain_dem: 20,
    hydrology_flood: 15,
    climate_nasa_power: 15,
    coastal_proximity: 15,
    accessibility: 5,
    land_cover_lulc: 10,
    satellite_spectral: 10,
    air_emissions_quality: 10,
  });
  const [govSuitability, setGovSuitability] = useState<GovernorateSuitabilityResult | null>(null);
  const [govSuitabilityLoading, setGovSuitabilityLoading] = useState(false);

  // Google Earth-Style Esri Wayback Temporal Change Detection (2014–2026) — Linked Directly to Basemap
  const [waybackReleases, setWaybackReleases] = useState<WaybackRelease[]>([]);
  const [temporal, setTemporal] = useState<TemporalViewState>({
    enabled: false,
    activeReleaseId: '',
    compareMode: false,
    beforeReleaseId: '',
    swipePercent: 50,
  });
  const [isPlayingTimelapse, setIsPlayingTimelapse] = useState(false);

  // Live NASA POWER (All Egypt + Active Coordinate), D8/HydroSHEDS Hydrology & Live 12.5m DEM Profile
  const [climateCoords, setClimateCoords] = useState<{ lat: number; lng: number }>({
    lat: 26.795,
    lng: 33.94,
  });
  const [climateReport, setClimateReport] = useState<CoastalClimateReport | null>(null);
  const [climateLoading, setClimateLoading] = useState(false);
  const [nasaEgyptRows, setNasaEgyptRows] = useState<NasaPowerEgyptRow[]>([]);
  const [nasaEgyptLoading, setNasaEgyptLoading] = useState(false);

  const [hydroSummary, setHydroSummary] = useState<HydrologyAnalysisSummary | null>(null);
  const [hydroLoading, setHydroLoading] = useState(false);

  const [demProfile, setDemProfile] = useState<DemProfilePoint[]>([]);
  const [demProfileRes, setDemProfileRes] = useState<string>('12.5m ALOS PALSAR RTC');
  const [demProfileLoading, setDemProfileLoading] = useState(false);

  const [hiddenDatasetIds, setHiddenDatasetIds] = useState<string[]>([]);
  const [bindingId, setBindingId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Quick Upload & Bind DEM / Wadis Drawer
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadPreset, setUploadPreset] = useState<'dem' | 'wadis' | 'other'>('dem');
  const [uploadCategory, setUploadCategory] = useState<CriterionCategoryKey | 'reference'>('terrain');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadName, setUploadName] = useState('');
  const [uploadSource, setUploadSource] = useState('');
  const [uploadCrs, setUploadCrs] = useState('EPSG:4326');
  const [autoBind, setAutoBind] = useState(true);
  const [uploading, setUploading] = useState(false);

  const [toolMode, setToolMode] = useState<MapToolMode>('identify');
  const [classFilter, setClassFilter] = useState<'all' | SuitabilityClass>('all');
  const [minScoreFilter, setMinScoreFilter] = useState(1.0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [flyToTarget, setFlyToTarget] = useState<{
    center: [number, number];
    zoom: number;
    nonce: number;
  } | null>(null);
  const [fitBoundsTarget, setFitBoundsTarget] = useState<{
    bbox: [number, number, number, number];
    nonce: number;
  } | null>(null);

  const [identified, setIdentified] = useState<IdentifiedFeature | null>(null);
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [measureStats, setMeasureStats] = useState<{
    mode: MapToolMode;
    points: number;
    distanceKm: number;
    areaKm2: number;
  } | null>(null);
  const [clearMeasureNonce, setClearMeasureNonce] = useState(0);

  const flyTo = (center: [number, number], zoom: number) => {
    setFlyToTarget({ center, zoom, nonce: Date.now() });
  };

  // Load Esri Wayback Historical Satellite Releases (2014–2026)
  useEffect(() => {
    let active = true;
    api
      .getWaybackReleases()
      .then((res) => {
        if (!active || !res.releases.length) return;
        setWaybackReleases(res.releases);
        setTemporal((prev) => ({
          ...prev,
          beforeReleaseId: prev.beforeReleaseId || res.releases[0].id,
          activeReleaseId: prev.activeReleaseId || res.releases[res.releases.length - 1].id,
        }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Timelapse Play/Pause Loop across Historical Satellite Years
  useEffect(() => {
    if (!isPlayingTimelapse || !temporal.enabled || waybackReleases.length < 2) return;
    const timer = window.setInterval(() => {
      setTemporal((prev) => {
        const idx = waybackReleases.findIndex((r) => r.id === prev.activeReleaseId);
        const nextIdx = idx < 0 || idx >= waybackReleases.length - 1 ? 0 : idx + 1;
        return { ...prev, activeReleaseId: waybackReleases[nextIdx].id };
      });
    }, 1450);
    return () => window.clearInterval(timer);
  }, [isPlayingTimelapse, temporal.enabled, waybackReleases]);

  // Load Live NASA POWER + Open-Meteo Coastal Climate for active coordinates
  const loadClimate = useCallback(async (lat: number, lng: number) => {
    setClimateCoords({ lat, lng });
    setClimateLoading(true);
    try {
      const report = await api.getCoastalClimate(lat, lng);
      setClimateReport(report);
    } catch {
      // Keep existing report if offline
    } finally {
      setClimateLoading(false);
    }
  }, []);

  // Load Live NASA POWER Climatology Matrix for All 11 Egyptian Coastal Governorates
  const loadNasaEgypt = useCallback(async () => {
    setNasaEgyptLoading(true);
    try {
      const res = await api.getNasaPowerEgypt();
      setNasaEgyptRows(res.rows);
    } catch {
      // ignore transient error
    } finally {
      setNasaEgyptLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClimate(26.795, 33.94);
    loadNasaEgypt();
  }, [loadClimate, loadNasaEgypt]);

  // Load D8 + HydroSHEDS + GloFAS Hydrological Analysis Summary (scoped to selected governorate if chosen)
  const loadHydrology = useCallback(async (govId?: string | null) => {
    setHydroLoading(true);
    try {
      const summary = await api.runHydrologyAnalysis(mode, govId || undefined);
      setHydroSummary(summary);
    } catch {
      // ignore transient error
    } finally {
      setHydroLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    loadHydrology(selectedGovId || null);
  }, [loadHydrology, selectedGovId, datasets.length]);

  // Run Live GIS MCDA Suitability Analysis for a Selected Coastal Governorate
  const handleRunGovSuitability = useCallback(
    async (govId: string, weightsOverride?: GovernorateSuitabilityWeights) => {
      if (!govId) return;
      setGovSuitabilityLoading(true);
      try {
        const res = await api.runGovernorateSuitability(govId, weightsOverride || govWeights);
        setGovSuitability(res);
        setVisibility((v) => ({ ...v, governorateGrid: true }));
      } catch (err) {
        setStatusBanner({
          type: 'err',
          text: err instanceof Error ? err.message : 'Unable to run governorate suitability analysis.',
        });
      } finally {
        setGovSuitabilityLoading(false);
      }
    },
    [govWeights]
  );

  // Select Coastal Governorate -> Zoom, Refresh Climate, Hydrology, DEM Profile & Clear/Run Suitability
  const handleSelectGovernorate = useCallback(
    (govId: string, autoRunSuitability = false) => {
      setSelectedGovId(govId);
      if (!govId) {
        setGovSuitability(null);
        flyTo([28.0, 31.8], 6);
        return;
      }
      const gov = getGovernorateById(govId);
      if (!gov) return;
      setFitBoundsTarget({ bbox: gov.bbox, nonce: Date.now() });
      loadClimate(gov.center[0], gov.center[1]);
      setDemProfileLoading(true);
      api
        .getDemProfile(gov.center[0], gov.center[1], gov.coast_type)
        .then((res) => {
          setDemProfile(res.points);
          setDemProfileRes(res.resolution);
        })
        .catch(() => {})
        .finally(() => setDemProfileLoading(false));

      if (autoRunSuitability) {
        handleRunGovSuitability(gov.id);
      } else {
        setGovSuitability(null);
      }
    },
    [loadClimate, handleRunGovSuitability]
  );

  // 1-Click WOW Visual Showcase Presets (3D DEM + Contours, Flash-Flood Hydrology, Slope, GIS MCDA, GEE Satellite, Hybrid)
  const applyVisualPreset = useCallback(
    (preset: 'hybrid' | 'dem3d' | 'hydrology' | 'slope' | 'suitability' | 'gee_eo') => {
      setVisualPreset(preset);
      setIsPlayingTimelapse(false);
      setTemporal((prev) => ({ ...prev, enabled: false, compareMode: false }));
      if (preset !== 'gee_eo') {
        setSpectralOverlay('none');
      }

      if (preset === 'dem3d') {
        setBasemap('esri_dark_gray');
        setDemSymbology('elevation');
        setShowDemContours(true);
        setVisibility((v) => ({
          ...v,
          demLayer: true,
          wadisLayer: true,
          watershedsLayer: false,
          hydroReferenceLayer: false,
          suitabilityGrid: false,
          governorateGrid: false,
          constraints: false,
          sites: true,
        }));
        setOpacities((o) => ({ ...o, demLayer: 0.88, wadisLayer: 0.92 }));
        flyTo([27.15, 33.75], 7);
      } else if (preset === 'hydrology') {
        setBasemap('esri_dark_gray');
        setDemSymbology('twi');
        setVisibility((v) => ({
          ...v,
          demLayer: true,
          wadisLayer: true,
          watershedsLayer: true,
          hydroReferenceLayer: true,
          suitabilityGrid: false,
          governorateGrid: false,
          constraints: false,
          sites: true,
        }));
        setOpacities((o) => ({ ...o, demLayer: 0.78, wadisLayer: 1.0, watershedsLayer: 0.68 }));
        setRightTab('hydrology');
        setRightOpen(true);
        flyTo([26.45, 34.05], 7);
      } else if (preset === 'slope') {
        setBasemap('esri_dark_gray');
        setDemSymbology('slope');
        setVisibility((v) => ({
          ...v,
          demLayer: true,
          wadisLayer: true,
          watershedsLayer: false,
          hydroReferenceLayer: false,
          suitabilityGrid: false,
          governorateGrid: false,
        }));
        setOpacities((o) => ({ ...o, demLayer: 0.85, wadisLayer: 0.88 }));
        flyTo([27.4, 33.8], 7);
      } else if (preset === 'suitability') {
        setBasemap('esri_hybrid');
        setDemSymbology('elevation');
        setVisibility((v) => ({
          ...v,
          demLayer: true,
          wadisLayer: true,
          watershedsLayer: true,
          governorateGrid: true,
          suitabilityGrid: true,
          constraints: true,
          sites: true,
        }));
        setOpacities((o) => ({ ...o, demLayer: 0.45, watershedsLayer: 0.45 }));
        setRightTab('suitability');
        setRightOpen(true);
        if (selectedGovId && !govSuitability) {
          handleRunGovSuitability(selectedGovId);
        }
      } else if (preset === 'gee_eo') {
        setBasemap('esri_imagery');
        setVisibility((v) => ({
          ...v,
          demLayer: false,
          wadisLayer: false,
          watershedsLayer: false,
          hydroReferenceLayer: false,
          suitabilityGrid: false,
          governorateGrid: false,
          constraints: true,
          sites: true,
          hydroshedsWadisLayer: true,
          lulcLayer: true,
          usgsLandsatLayer: true,
          sentinel2Layer: false,
          landsatThermalLayer: false,
          emissionsLayer: false,
        }));
        setSpectralOverlay('none');
        setOpacities((o) => ({ ...o, eoLayer: 0.78 }));
        setLeftOpen(true);
        setLeftTab('layers');
      } else {
        setBasemap('esri_hybrid');
        setDemSymbology('elevation');
        setShowDemContours(true);
        setVisibility((v) => ({
          ...v,
          demLayer: true,
          wadisLayer: true,
          watershedsLayer: true,
          hydroReferenceLayer: true,
          hydroshedsWadisLayer: true,
          suitabilityGrid: true,
          governorateGrid: true,
          constraints: true,
          sites: true,
          lulcLayer: false,
          usgsLandsatLayer: false,
          sentinel2Layer: false,
          landsatThermalLayer: false,
          emissionsLayer: false,
        }));
        setOpacities((o) => ({ ...o, demLayer: 0.68, wadisLayer: 0.96, watershedsLayer: 0.58 }));
      }
    },
    [selectedGovId, govSuitability, handleRunGovSuitability]
  );

  // Load 12.5m DEM Coastal-to-Inland Elevation Profile whenever a candidate site is selected
  useEffect(() => {
    const site = modeSites.find((s) => s.id === selectedSiteId);
    if (!site) return;
    let active = true;
    setDemProfileLoading(true);
    api
      .getDemProfile(site.centroid[0], site.centroid[1], site.coast_type)
      .then((res) => {
        if (active) {
          setDemProfile(res.points);
          setDemProfileRes(res.resolution);
        }
      })
      .catch(() => {
        if (active) setDemProfile([]);
      })
      .finally(() => {
        if (active) setDemProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSiteId, modeSites]);

  // Initial DEM profile for default Red Sea governorate on first load
  useEffect(() => {
    if (demProfile.length === 0 && !selectedSiteId && selectedGovernorate) {
      api
        .getDemProfile(
          selectedGovernorate.center[0],
          selectedGovernorate.center[1],
          selectedGovernorate.coast_type
        )
        .then((res) => {
          setDemProfile(res.points);
          setDemProfileRes(res.resolution);
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;

    const coordMatch = q.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lng = Number(coordMatch[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        flyTo([lat, lng], 12);
        setSearchMessage(`Centered on ${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`);
        return;
      }
    }

    const foundSite = modeSites.find(
      (s) =>
        s.name_en.toLowerCase().includes(q.toLowerCase()) ||
        s.name_ar.includes(q) ||
        s.site_code.toLowerCase() === q.toLowerCase()
    );
    if (foundSite) {
      setSelectedSiteId(foundSite.id);
      flyTo(foundSite.centroid, 12);
      setSearchMessage(`${foundSite.site_code}: ${lang === 'ar' ? foundSite.name_ar : foundSite.name_en}`);
      return;
    }

    const foundRegion = regions.find(
      (r) => r.name_en.toLowerCase().includes(q.toLowerCase()) || r.name_ar.includes(q)
    );
    if (foundRegion) {
      flyTo(foundRegion.center, foundRegion.zoom);
      setSearchMessage(lang === 'ar' ? foundRegion.name_ar : foundRegion.name_en);
      return;
    }

    setSearchMessage(lang === 'ar' ? 'لم يتم العثور على موقع مطابق.' : 'No matching location or coordinate found.');
  };

  const toggleLayer = (key: keyof LayerVisibility) => {
    setVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleDatasetVisible = (id: string) => {
    setHiddenDatasetIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBindDataset = async (ds: SpatialDataset) => {
    setBindingId(ds.id);
    setStatusBanner(null);
    try {
      const res = await api.bindDataset(ds.id);
      await onRefresh();
      setStatusBanner({
        type: 'ok',
        text:
          lang === 'ar'
            ? `تم ربط "${ds.name}" بنجاح: تم تحديث ${res.updated_sites_count} موقع وربط ${res.linked_criteria_count} معيار.`
            : `Bound "${ds.name}": ${res.summary}`,
      });
      if (ds.bbox) {
        setFitBoundsTarget({ bbox: ds.bbox, nonce: Date.now() });
      }
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to bind dataset.',
      });
    } finally {
      setBindingId(null);
    }
  };

  const handleQuickUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;
    setUploading(true);
    setStatusBanner(null);
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      fd.append('name', uploadName.trim() || uploadFile.name.replace(/\.[^.]+$/, ''));
      fd.append('category', uploadCategory);
      fd.append(
        'data_source',
        uploadSource.trim() ||
          (uploadPreset === 'dem'
            ? 'User DEM Raster / Elevation Layer'
            : uploadPreset === 'wadis'
              ? 'User Wadi & Flash-Flood Drainage Network'
              : 'User Geospatial Layer')
      );
      fd.append('acquisition_date', new Date().toISOString().slice(0, 10));
      fd.append('spatial_resolution', uploadPreset === 'dem' ? 'DEM Raster / Native' : 'Vector / Native');
      fd.append('crs', uploadCrs);
      fd.append('data_mode', mode);
      fd.append('metadata_notes', `Uploaded directly via Coastal GIS Explorer (${uploadPreset}).`);

      const created = await api.uploadDataset(fd);

      // Ensure corresponding layer group is turned ON
      if (uploadCategory === 'terrain' || created.format === 'DEM') {
        setVisibility((v) => ({ ...v, demLayer: true }));
      } else if (uploadCategory === 'hydrological') {
        setVisibility((v) => ({ ...v, wadisLayer: true }));
      } else {
        setVisibility((v) => ({ ...v, uploadedDatasets: true }));
      }

      let msg =
        lang === 'ar'
          ? `تم رفع "${created.name}" (${created.processing_status}).`
          : `Uploaded "${created.name}" (${created.processing_status}).`;

      if (autoBind && created.quality_status !== 'rejected' && created.processing_status !== 'failed') {
        const bindRes = await api.bindDataset(created.id);
        msg =
          lang === 'ar'
            ? `تم رفع وربط "${created.name}": تم تحديث مؤشرات ${bindRes.updated_sites_count} موقع وربط ${bindRes.linked_criteria_count} معيار ملاءمة.`
            : `Uploaded & Bound "${created.name}": ${bindRes.summary}`;
      }

      await onRefresh();
      if (created.bbox) {
        setFitBoundsTarget({ bbox: created.bbox, nonce: Date.now() });
      }
      setStatusBanner({ type: 'ok', text: msg });
      setUploadFile(null);
      setUploadName('');
      setUploadSource('');
      setUploadModalOpen(false);
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Upload failed.',
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="relative h-[calc(100vh-56px)] min-h-[600px] w-full overflow-hidden bg-[var(--nexus-canvas)]">
      {/* 100% Full-Bleed Edge-to-Edge Interactive Coastal Map Canvas */}
      <div className="absolute inset-0 z-0">
        <CoastalMap
          lang={lang}
          regions={regions}
          sites={modeSites}
          constraints={modeConstraints}
          datasets={modeDatasets}
          activeRun={activeRun}
          selectedGovernorate={selectedGovernorate}
          governorateSuitability={govSuitability}
          basemap={basemap}
          basemapStyle={basemapStyle}
          demSymbology={demSymbology}
          showDemContours={showDemContours}
          waybackReleases={waybackReleases}
          temporal={temporal}
          onSwipeChange={(pct) => setTemporal((prev) => ({ ...prev, swipePercent: pct }))}
          onSelectClimatePoint={(lat, lng) => {
            loadClimate(lat, lng);
            setRightTab('climate');
            setRightOpen(true);
          }}
          selectedClimateCoords={climateCoords}
          eoDate={eoDate}
          sentinelYear={sentinelYear}
          lulcYear={lulcYear}
          usgsBand={usgsBand}
          spectralOverlay={spectralOverlay}
          onHydroShedsStats={setHydroShedsStats}
          wmsUrl={wmsUrl}
          wmsLayers={wmsLayers}
          visibility={visibility}
          opacities={opacities}
          hiddenDatasetIds={hiddenDatasetIds}
          toolMode={toolMode}
          classFilter={classFilter}
          minScoreFilter={minScoreFilter}
          flyToTarget={flyToTarget}
          fitBoundsTarget={fitBoundsTarget}
          selectedSiteId={selectedSiteId}
          onIdentify={(feat) => {
            setIdentified(feat);
            if (feat.siteId) {
              setSelectedSiteId(feat.siteId);
              const found = modeSites.find((s) => s.id === feat.siteId);
              if (found) loadClimate(found.centroid[0], found.centroid[1]);
            }
            if (feat.kind === 'climate') {
              setRightTab('climate');
            } else {
              setRightTab('inspector');
            }
            setRightOpen(true);
          }}
          onMeasureUpdate={(res) => setMeasureStats(res)}
          clearMeasureNonce={clearMeasureNonce}
          heightClass="h-full"
        />
      </div>

      {/* Floating Observatory Top Command Dock (Zero Boxed Bars) */}
      <div className="absolute top-3 inset-x-3 z-[475] pointer-events-none flex items-center justify-between gap-2">
        {/* Start Floating Glass Island: Layers Drawer + Governorate Selector + Coast Jump */}
        <div className="pointer-events-auto flex items-center gap-1.5 bg-[var(--nexus-glass)] backdrop-blur-xl border border-[var(--nexus-border)] rounded-2xl p-1.5 shadow-[var(--nexus-shadow)] shrink-0">
          <button
            onClick={() => setLeftOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
              leftOpen
                ? 'border-[var(--nexus-accent)]/40 bg-[var(--nexus-accent-soft)] text-[var(--nexus-accent)]'
                : 'border-transparent text-[var(--nexus-muted)] hover:text-[var(--nexus-text)] hover:bg-[var(--nexus-hover)]'
            }`}
            title={lang === 'ar' ? 'إظهار/إخفاء لوحة الطبقات' : 'Toggle Layers Panel'}
          >
            {leftOpen ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{lang === 'ar' ? 'الطبقات' : 'Layers'}</span>
          </button>

          {/* Egyptian Coastal Governorate Selector (11 Governorates) */}
          <div className="flex items-center gap-1.5 bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-[var(--nexus-accent)]/50 rounded-xl px-2.5 py-1.5 transition-colors">
            <MapPin className="w-3.5 h-3.5 text-[var(--nexus-accent)] shrink-0" />
            <select
              value={selectedGovId}
              onChange={(e) => {
                handleSelectGovernorate(e.target.value, false);
                if (e.target.value) {
                  setRightTab('suitability');
                  setRightOpen(true);
                }
              }}
              aria-label={lang === 'ar' ? 'اختر المحافظة الساحلية' : 'Select Coastal Governorate'}
              className="bg-transparent text-xs text-[var(--nexus-text)] font-medium focus:outline-none cursor-pointer max-w-[160px]"
            >
              <option value="" className="bg-[var(--nexus-surface)] text-[var(--nexus-text)]">
                {lang === 'ar' ? 'كل المحافظات (11)' : 'All Governorates (11)'}
              </option>
              <optgroup
                label={lang === 'ar' ? 'ساحل البحر الأحمر وخليج السويس والعقبة' : 'Red Sea & Gulfs'}
                className="bg-[var(--nexus-surface)] text-[var(--nexus-accent)]"
              >
                {EGYPT_COASTAL_GOVERNORATES.filter((g) => g.coast_type === 'red_sea').map((g) => (
                  <option key={g.id} value={g.id} className="bg-[var(--nexus-surface)] text-[var(--nexus-text)]">
                    {lang === 'ar' ? `${g.name_ar} (${g.coastline_km} كم)` : `${g.name_en} (${g.coastline_km} km)`}
                  </option>
                ))}
              </optgroup>
              <optgroup
                label={lang === 'ar' ? 'ساحل البحر المتوسط والدلتا' : 'Mediterranean Coast'}
                className="bg-[var(--nexus-surface)] text-[var(--nexus-teal)]"
              >
                {EGYPT_COASTAL_GOVERNORATES.filter((g) => g.coast_type === 'mediterranean').map((g) => (
                  <option key={g.id} value={g.id} className="bg-[var(--nexus-surface)] text-[var(--nexus-text)]">
                    {lang === 'ar' ? `${g.name_ar} (${g.coastline_km} كم)` : `${g.name_en} (${g.coastline_km} km)`}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Study Region Quick Jump */}
          <div className="hidden xl:flex items-center bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-0.5 text-[11px]">
            <button
              onClick={() => handleSelectGovernorate('')}
              className={`px-2 py-1 rounded-lg whitespace-nowrap transition-colors ${
                !selectedGovId
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
              }`}
            >
              {lang === 'ar' ? 'مصر' : 'All'}
            </button>
            <button
              onClick={() => flyTo([26.2, 34.2], 7)}
              className="px-2 py-1 rounded-lg text-[var(--nexus-muted)] hover:text-[var(--nexus-accent)] whitespace-nowrap transition-colors"
            >
              {lang === 'ar' ? 'الأحمر' : 'Red Sea'}
            </button>
            <button
              onClick={() => flyTo([31.2, 29.4], 7)}
              className="px-2 py-1 rounded-lg text-[var(--nexus-muted)] hover:text-[var(--nexus-teal)] whitespace-nowrap transition-colors"
            >
              {lang === 'ar' ? 'المتوسط' : 'Med'}
            </button>
          </div>

          {/* Compact Search Coordinates / Sites */}
          <form
            onSubmit={handleSearch}
            className="hidden 2xl:flex items-center bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] focus-within:border-[var(--nexus-accent)]/60 rounded-xl px-2.5 py-1.5 transition-colors"
          >
            <Search className="w-3.5 h-3.5 text-[var(--nexus-muted)] me-1.5 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'إحداثيات أو موقع' : 'Search or lat, lng'}
              className="bg-transparent text-xs text-[var(--nexus-text)] placeholder:text-[var(--nexus-muted)] focus:outline-none w-28"
            />
          </form>
        </div>

        {/* Center Floating Glass Island: 5-Mode Visual Showcase Presets (Zero Double-Decking) */}
        {!temporal.enabled && (
          <div className="pointer-events-auto hidden lg:flex items-center gap-1 bg-[var(--nexus-glass)] backdrop-blur-xl border border-[var(--nexus-border)] rounded-2xl p-1 shadow-[var(--nexus-shadow)] overflow-x-auto max-w-[46%]">
            <button
              type="button"
              onClick={() => applyVisualPreset('dem3d')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap transition-colors ${
                visualPreset === 'dem3d'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-text-soft)] hover:bg-[var(--nexus-hover)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <Mountain className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'DEM 3D' : '3D DEM'}
            </button>
            <button
              type="button"
              onClick={() => applyVisualPreset('hydrology')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap transition-colors ${
                visualPreset === 'hydrology'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-text-soft)] hover:bg-[var(--nexus-hover)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <Droplets className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'الهيدرولوجيا' : 'Hydrology'}
            </button>
            <button
              type="button"
              onClick={() => applyVisualPreset('slope')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap transition-colors ${
                visualPreset === 'slope'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-text-soft)] hover:bg-[var(--nexus-hover)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'الميول' : 'Slope°'}
            </button>
            <button
              type="button"
              onClick={() => applyVisualPreset('suitability')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap transition-colors ${
                visualPreset === 'suitability'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-text-soft)] hover:bg-[var(--nexus-hover)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'الملاءمة' : 'MCDA'}
            </button>
            <button
              type="button"
              onClick={() => applyVisualPreset('gee_eo')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap transition-colors ${
                visualPreset === 'gee_eo'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-text-soft)] hover:bg-[var(--nexus-hover)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <Satellite className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'GEE / فضائي' : 'GEE / EO'}
            </button>
            <button
              type="button"
              onClick={() => applyVisualPreset('hybrid')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap transition-colors ${
                visualPreset === 'hybrid'
                  ? 'bg-[var(--nexus-elevated)] text-[var(--nexus-text)] border border-[var(--nexus-border-strong)] font-semibold'
                  : 'text-[var(--nexus-text-soft)] hover:bg-[var(--nexus-hover)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'هجين' : 'Hybrid'}
            </button>
            <span className="h-4 w-px bg-[var(--nexus-border)] mx-0.5 shrink-0" />
            <button
              type="button"
              onClick={() => toggleLayer('hydroshedsWadisLayer')}
              title={
                lang === 'ar'
                  ? 'تشغيل/إيقاف طبقة أودية وأحواض WWF HydroSHEDS مباشرة على الخريطة'
                  : 'Toggle Live WWF HydroSHEDS Wadis & Basins on Map'
              }
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-[10.5px] font-mono whitespace-nowrap transition-colors border ${
                visibility.hydroshedsWadisLayer
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 font-semibold'
                  : 'border-transparent text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#00F5FF]" />
              {lang === 'ar' ? 'HydroSHEDS' : 'HydroSHEDS'}
            </button>
            <button
              type="button"
              onClick={() => toggleLayer('lulcLayer')}
              title={
                lang === 'ar'
                  ? 'تشغيل/إيقاف طبقة الغطاء الأرضي Esri Living Atlas 10m مباشرة على الخريطة'
                  : 'Toggle Live Esri Living Atlas 10m Land Cover on Map'
              }
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-[10.5px] font-mono whitespace-nowrap transition-colors border ${
                visibility.lulcLayer
                  ? 'bg-purple-500/20 border-purple-400 text-purple-300 font-semibold'
                  : 'border-transparent text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
              {lang === 'ar' ? 'LivingAtlas' : 'LivingAtlas'}
            </button>
            <button
              type="button"
              onClick={() => toggleLayer('usgsLandsatLayer')}
              title={
                lang === 'ar'
                  ? 'تشغيل/إيقاف مرئيات USGS EarthExplorer Landsat مباشرة على الخريطة'
                  : 'Toggle Live USGS EarthExplorer Landsat Imagery on Map'
              }
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-[10.5px] font-mono whitespace-nowrap transition-colors border ${
                visibility.usgsLandsatLayer
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 font-semibold'
                  : 'border-transparent text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              {lang === 'ar' ? 'USGS' : 'USGS'}
            </button>
          </div>
        )}

        {/* End Floating Glass Island: Tools + Wayback + Upload + Export + Analysis Studio Toggle */}
        <div className="pointer-events-auto flex items-center gap-1.5 bg-[var(--nexus-glass)] backdrop-blur-xl border border-[var(--nexus-border)] rounded-2xl p-1.5 shadow-[var(--nexus-shadow)] shrink-0">
          <div className="hidden md:flex items-center bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-0.5 text-[11px]">
            <button
              onClick={() => setToolMode('identify')}
              title={lang === 'ar' ? 'استعلام عن المعالم' : 'Identify Features'}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg whitespace-nowrap transition-colors ${
                toolMode === 'identify'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setToolMode('measure_distance')}
              title={lang === 'ar' ? 'قياس المسافة' : 'Measure Distance'}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg whitespace-nowrap transition-colors ${
                toolMode === 'measure_distance'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setToolMode('measure_area')}
              title={lang === 'ar' ? 'قياس المساحة' : 'Measure Area'}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg whitespace-nowrap transition-colors ${
                toolMode === 'measure_area'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <Square className="w-3.5 h-3.5" />
            </button>
          </div>

          {toolMode !== 'identify' && (
            <button
              onClick={() => {
                setClearMeasureNonce((n) => n + 1);
                setMeasureStats(null);
              }}
              className="p-1.5 rounded-xl border border-[var(--nexus-border)] bg-[var(--nexus-elevated)] text-[var(--nexus-muted)] hover:text-[var(--nexus-text)] transition-colors"
              title={lang === 'ar' ? 'مسح القياس' : 'Clear Measurement'}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={() => {
              setTemporal((prev) => {
                const nextEnabled = !prev.enabled;
                if (nextEnabled) setBasemap('esri_hybrid');
                if (!nextEnabled) setIsPlayingTimelapse(false);
                return { ...prev, enabled: nextEnabled };
              });
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-xl border whitespace-nowrap transition-colors ${
              temporal.enabled
                ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] border-[var(--nexus-accent)] font-semibold'
                : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-text-soft)] hover:border-[var(--nexus-accent)]/50 hover:text-[var(--nexus-accent)]'
            }`}
            title={
              lang === 'ar'
                ? 'عرض التغيرات الزمنية لصور الأقمار الصناعية (1985–2026) — USGS EarthExplorer & Esri Wayback'
                : 'Historical Satellite Epochs (1985–2026) — USGS EarthExplorer & Esri Wayback'
            }
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">85–26</span>
          </button>

          <button
            onClick={() => {
              setUploadPreset('dem');
              setUploadCategory('terrain');
              setUploadModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] hover:bg-[var(--nexus-accent-hover)] transition-colors whitespace-nowrap"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'رفع DEM' : 'Upload'}</span>
          </button>

          <button
            onClick={() => {
              if (activeRun) {
                exportSuitabilityMapPng(activeRun, activeRun.scenario_name_en);
              }
            }}
            disabled={!activeRun}
            title={lang === 'ar' ? 'تصدير الخريطة PNG' : 'Export PNG Map'}
            className="hidden sm:inline-flex items-center justify-center p-1.5 rounded-xl bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text-soft)] hover:text-[var(--nexus-accent)] disabled:opacity-40 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <a
            href={api.getStudyAreaExportUrl('all', 'shapefile')}
            download
            title={lang === 'ar' ? 'تصدير مناطق الدراسة Shapefile (.zip)' : 'Export Study Areas as ESRI Shapefile ZIP'}
            className="hidden xl:inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[10.5px] font-mono text-[var(--nexus-text-soft)] hover:text-[#22C55E] hover:border-[#22C55E]/60 transition-colors whitespace-nowrap"
          >
            SHP
          </a>
          <a
            href={api.getStudyAreaExportUrl('all', 'kmz')}
            download
            title={lang === 'ar' ? 'تصدير مناطق الدراسة Google Earth KMZ' : 'Export Study Areas as Google Earth KMZ'}
            className="hidden xl:inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[10.5px] font-mono text-[var(--nexus-text-soft)] hover:text-[#38BDF8] hover:border-[#38BDF8]/60 transition-colors whitespace-nowrap"
          >
            KMZ
          </a>

          <button
            onClick={() => setRightOpen((v) => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-xl border whitespace-nowrap transition-colors ${
              rightOpen
                ? 'border-[var(--nexus-accent)]/40 bg-[var(--nexus-accent-soft)] text-[var(--nexus-accent)] font-semibold'
                : 'border-[var(--nexus-border)] bg-[var(--nexus-elevated)] text-[var(--nexus-text-soft)] hover:text-[var(--nexus-text)]'
            }`}
          >
            {rightOpen
              ? lang === 'ar'
                ? 'إغلاق التحليل'
                : 'Close Studio'
              : lang === 'ar'
                ? 'لوحة التحليل'
                : 'Studio'}
          </button>
        </div>
      </div>

      {/* Floating Status / Binding Confirmation Toast */}
      {statusBanner && (
        <div
          className={`absolute top-[68px] left-1/2 -translate-x-1/2 z-[485] max-w-xl px-4 py-2.5 rounded-2xl text-xs flex items-center justify-between gap-3 border backdrop-blur-xl shadow-[var(--nexus-shadow)] ${
            statusBanner.type === 'ok'
              ? 'bg-[var(--nexus-glass)] border-emerald-500/40 text-emerald-400'
              : 'bg-[var(--nexus-glass)] border-rose-500/40 text-rose-400'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            {statusBanner.text}
          </span>
          <button onClick={() => setStatusBanner(null)} className="text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Floating Left 3-Tab Cartography & Layers Glass Card */}
      {leftOpen && (
        <aside className="absolute top-[68px] bottom-4 start-3 z-[470] w-[288px] rounded-2xl bg-[var(--nexus-glass)] backdrop-blur-xl border border-[var(--nexus-border)] shadow-[var(--nexus-shadow)] flex flex-col min-h-0 overflow-hidden text-xs">
          {/* Clean 3-Tab Bar: Layers | Basemaps | Data */}
          <div className="grid grid-cols-3 border-b border-[var(--nexus-border)] bg-[var(--nexus-surface)]/80 shrink-0">
              {(
                [
                  ['layers', lang === 'ar' ? 'الطبقات' : 'Layers', Layers],
                  ['basemaps', lang === 'ar' ? 'الأساس' : 'Basemap', Compass],
                  ['data', lang === 'ar' ? 'بياناتي' : 'Data', FileUp],
                ] as const
              ).map(([tabKey, label, Icon]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setLeftTab(tabKey)}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2 border-b-2 transition-colors whitespace-nowrap ${
                    leftTab === tabKey
                      ? 'border-[var(--nexus-accent)] text-[var(--nexus-text)] bg-[var(--nexus-surface)] font-semibold'
                      : 'border-transparent text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${leftTab === tabKey ? 'text-[var(--nexus-accent)]' : ''}`} />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
              {searchMessage && (
                <div className="px-3 py-2 rounded-lg bg-[var(--nexus-accent-soft)] border border-[var(--nexus-accent)]/30 text-[var(--nexus-accent)] flex items-center justify-between gap-2">
                  <span className="truncate">{searchMessage}</span>
                  <button
                    type="button"
                    onClick={() => setSearchMessage(null)}
                    className="text-[var(--nexus-muted)] hover:text-[var(--nexus-text)] shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              {/* LEFT TAB 1: LAYERS & LIVE DEM ENGINE */}
              {leftTab === 'layers' && (
                <div className="space-y-4">
                  {/* Live 16-Bit DEM Terrain Engine Card */}
                  <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleLayer('demLayer')}
                        className="flex items-center gap-2 text-[var(--nexus-text)] font-semibold hover:text-[var(--nexus-accent)] transition-colors text-start"
                      >
                        {visibility.demLayer ? (
                          <Eye className="w-3.5 h-3.5 text-[var(--nexus-accent)] shrink-0" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 text-[var(--nexus-muted)] shrink-0" />
                        )}
                        <span>{lang === 'ar' ? 'نموذج الارتفاعات 3D DEM' : 'Live 3D DEM Terrain'}</span>
                      </button>
                      <span className="font-mono tabular-nums text-[10px] text-[var(--nexus-muted)]">
                        {Math.round((opacities.demLayer ?? 0.68) * 100)}%
                      </span>
                    </div>

                    {visibility.demLayer && (
                      <>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={opacities.demLayer ?? 0.68}
                          onChange={(e) =>
                            setOpacities((prev) => ({ ...prev, demLayer: Number(e.target.value) }))
                          }
                          className="w-full"
                        />

                        {/* 4-Way Real-Time DEM Analytical Mode Selector */}
                        <div className="grid grid-cols-4 gap-1 bg-[var(--nexus-canvas)] p-1 rounded-lg border border-[var(--nexus-border)]">
                          {(
                            [
                              ['elevation', lang === 'ar' ? 'الارتفاع' : 'Elev'],
                              ['slope', lang === 'ar' ? 'الانحدار' : 'Slope'],
                              ['aspect', lang === 'ar' ? 'الاتجاه' : 'Aspect'],
                              ['twi', lang === 'ar' ? 'جريان' : 'TWI'],
                            ] as const
                          ).map(([mKey, mLabel]) => (
                            <button
                              key={mKey}
                              type="button"
                              onClick={() => setDemSymbology(mKey)}
                              className={`py-1 px-1 rounded-md text-[10.5px] transition-colors whitespace-nowrap ${
                                demSymbology === mKey
                                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                                  : 'text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
                              }`}
                            >
                              {mLabel}
                            </button>
                          ))}
                        </div>

                        {demSymbology === 'elevation' && (
                          <label className="flex items-center justify-between pt-1 text-[11px] text-[var(--nexus-text-soft)] cursor-pointer">
                            <span>{lang === 'ar' ? 'إظهار خطوط الكنتور' : 'Dynamic Contour Lines'}</span>
                            <input
                              type="checkbox"
                              checked={showDemContours}
                              onChange={(e) => setShowDemContours(e.target.checked)}
                              className="accent-[var(--nexus-accent)]"
                            />
                          </label>
                        )}
                      </>
                    )}
                  </div>

                  {/* Remote Sensing & GEE Dated Layers: LULC, Sentinel-2, USGS Landsat LST, Emissions & Spectral Indices */}
                  <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--nexus-text)] text-[11.5px] flex items-center gap-1.5">
                        <Satellite className="w-3.5 h-3.5 text-[var(--nexus-teal)]" />
                        {lang === 'ar'
                          ? 'GEE والغطاء الأرضي والمرئيات المؤرخة'
                          : 'GEE, LULC & Dated Satellite Layers'}
                      </span>
                      <span className="font-mono tabular-nums text-[10px] text-[var(--nexus-muted)]">
                        {Math.round((opacities.eoLayer ?? 0.68) * 100)}%
                      </span>
                    </div>

                    {/* Acquisition Dates & Epochs Row (1985–2026) */}
                    <div className="grid grid-cols-3 gap-1 text-[10px] font-mono">
                      <div>
                        <span className="block text-[9px] text-[var(--nexus-muted)] mb-0.5">Living Atlas</span>
                        <select
                          value={lulcYear}
                          onChange={(e) => setLulcYear(e.target.value)}
                          className="w-full bg-[var(--nexus-canvas)] border border-[var(--nexus-border)] rounded-md px-1 py-1 text-[var(--nexus-text)]"
                        >
                          {['2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018', '2017'].map((yr) => (
                            <option key={yr} value={yr}>
                              {yr}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <span className="block text-[9px] text-[var(--nexus-muted)] mb-0.5">USGS / S2</span>
                        <select
                          value={sentinelYear}
                          onChange={(e) => setSentinelYear(e.target.value)}
                          className="w-full bg-[var(--nexus-canvas)] border border-[var(--nexus-border)] rounded-md px-1 py-1 text-[var(--nexus-text)]"
                        >
                          {[
                            '2026', '2025', '2024', '2023', '2022', '2021', '2020', '2018', '2015',
                            '2010', '2005', '2000', '1995', '1990', '1985',
                          ].map((yr) => (
                            <option key={yr} value={yr}>
                              {yr}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <span className="block text-[9px] text-[var(--nexus-muted)] mb-0.5">LST / S5P</span>
                        <input
                          type="date"
                          value={eoDate}
                          min="1985-01-01"
                          max="2026-12-31"
                          onChange={(e) => setEoDate(e.target.value)}
                          className="w-full bg-[var(--nexus-canvas)] border border-[var(--nexus-border)] rounded-md px-1 py-0.5 text-[9.5px] text-[var(--nexus-text)]"
                        />
                      </div>
                    </div>

                    {/* Direct 1-Click Live Map Feed Toggles: HydroSHEDS Wadis + Living Atlas LULC + USGS Landsat */}
                    <div className="space-y-1.5">
                      {(
                        [
                          [
                            'hydroshedsWadisLayer',
                            lang === 'ar' ? 'أودية وأحواض HydroSHEDS (حي)' : 'WWF HydroSHEDS Wadis (Live)',
                            '#00F5FF',
                            hydroShedsStats.loading
                              ? '...'
                              : visibility.hydroshedsWadisLayer
                                ? `${hydroShedsStats.wadisCount}w`
                                : 'OFF',
                          ],
                          [
                            'lulcLayer',
                            lang === 'ar' ? 'غطاء أرضي Living Atlas 10m' : 'Esri Living Atlas LULC 10m',
                            '#C084FC',
                            lulcYear,
                          ],
                          [
                            'usgsLandsatLayer',
                            lang === 'ar' ? 'مرئيات USGS Landsat (حي)' : 'USGS EarthExplorer Landsat',
                            '#22C55E',
                            `${sentinelYear}·${usgsBand.slice(0, 3).toUpperCase()}`,
                          ],
                          [
                            'sentinel2Layer',
                            lang === 'ar' ? 'مرئيات Sentinel-2 Cloudless' : 'Sentinel-2 Cloudless 10m',
                            '#10B981',
                            sentinelYear,
                          ],
                          [
                            'landsatThermalLayer',
                            lang === 'ar' ? 'حراري Landsat/GIBS' : 'Landsat / GIBS LST',
                            '#F97316',
                            eoDate,
                          ],
                          [
                            'emissionsLayer',
                            lang === 'ar' ? 'انبعاثات Sentinel-5P' : 'S5P / Aerosol Plume',
                            '#A855F7',
                            eoDate,
                          ],
                        ] as Array<[keyof LayerVisibility, string, string, string]>
                      ).map(([eoKey, eoLabel, dotColor, dateBadge]) => (
                        <button
                          key={eoKey}
                          type="button"
                          onClick={() => toggleLayer(eoKey)}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-start transition-colors ${
                            visibility[eoKey]
                              ? 'bg-[var(--nexus-canvas)] border-[var(--nexus-accent)]/60 text-[var(--nexus-text)]'
                              : 'border-transparent hover:bg-[var(--nexus-canvas)]/60 text-[var(--nexus-muted)]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            {visibility[eoKey] ? (
                              <Eye className="w-3.5 h-3.5 text-[var(--nexus-accent)] shrink-0" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5 text-[var(--nexus-muted)] shrink-0" />
                            )}
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: dotColor }}
                            />
                            <span
                              className={`truncate text-[11px] ${
                                visibility[eoKey] ? 'text-[var(--nexus-text)] font-medium' : 'text-[var(--nexus-muted)]'
                              }`}
                            >
                              {eoLabel}
                            </span>
                          </span>
                          <span className="font-mono text-[9.5px] text-[var(--nexus-teal)] shrink-0">
                            {dateBadge}
                          </span>
                        </button>
                      ))}
                    </div>

                    {/* USGS Landsat Multispectral Band Composite Selector (Visible when USGS Landsat is active) */}
                    {visibility.usgsLandsatLayer && (
                      <div className="pt-1.5 border-t border-[var(--nexus-border)] space-y-1">
                        <div className="text-[9.5px] text-[var(--nexus-muted)] flex items-center justify-between">
                          <span>{lang === 'ar' ? 'نطاقات مرئية USGS Landsat:' : 'USGS Landsat Band Composite:'}</span>
                          <span className="font-mono text-emerald-400">{sentinelYear}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1 text-[9.5px] font-mono">
                          {(
                            [
                              ['natural', lang === 'ar' ? 'طبيعي RGB' : 'Natural'],
                              ['cir', lang === 'ar' ? 'أشعة CIR' : 'Color IR'],
                              ['geology', lang === 'ar' ? 'جيولوجيا' : 'Geology'],
                              ['bathymetric', lang === 'ar' ? 'شعاب/عمق' : 'Bathy'],
                              ['swir', 'SWIR'],
                              ['agriculture', lang === 'ar' ? 'زراعة' : 'Agri'],
                            ] as Array<[UsgsLandsatBand, string]>
                          ).map(([bId, bLbl]) => (
                            <button
                              key={bId}
                              type="button"
                              onClick={() => setUsgsBand(bId)}
                              className={`py-1 rounded border transition-colors ${
                                usgsBand === bId
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 font-semibold'
                                  : 'bg-[var(--nexus-canvas)] border-[var(--nexus-border)] text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
                              }`}
                            >
                              {bLbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Quick Live GEE Spectral Index Overlay Selector (16 Indices) */}
                    <div className="pt-1.5 border-t border-[var(--nexus-border)] space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-[var(--nexus-muted)]">
                        <span>{lang === 'ar' ? 'طبقات المؤشرات الطيفية والانبعاثات (16 مؤشر):' : 'GEE Spectral & Emissions (16):'}</span>
                        {spectralOverlay !== 'none' && (
                          <button
                            type="button"
                            onClick={() => setSpectralOverlay('none')}
                            className="text-[var(--nexus-accent)] hover:underline"
                          >
                            {lang === 'ar' ? 'إيقاف' : 'Clear'}
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-1 text-[9.5px] font-mono">
                        {(
                          [
                            ['ndvi', 'NDVI'],
                            ['evi', 'EVI'],
                            ['msavi2', 'MSAVI2'],
                            ['st_lst', 'ST °C'],
                            ['ndwi', 'NDWI'],
                            ['mndwi', 'MNDWI'],
                            ['awei', 'AWEI'],
                            ['ndbi', 'NDBI'],
                            ['ndsi_salinity', 'NDSI'],
                            ['bsi', 'BSI'],
                            ['savi', 'SAVI'],
                            ['nbr', 'NBR'],
                            ['sar_vv', 'SAR'],
                            ['emissions_no2', 'NO₂'],
                            ['emissions_pm25', 'PM₂.₅'],
                            ['aod_dust', 'AOD'],
                          ] as Array<[SpectralLayerId, string]>
                        ).map(([id, lbl]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setSpectralOverlay((prev) => (prev === id ? 'none' : id))}
                            className={`py-1 rounded-md border transition-colors ${
                              spectralOverlay === id
                                ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] border-[var(--nexus-accent)] font-semibold'
                                : 'bg-[var(--nexus-canvas)] border-[var(--nexus-border)] text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Reference Portals: Esri Living Atlas, Mapscaping HydroSHEDS, USGS EarthExplorer (Direct Map + Portal Links) */}
                    <div className="pt-1.5 border-t border-[var(--nexus-border)] space-y-1">
                      <div className="text-[9.5px] text-[var(--nexus-muted)]">
                        {lang === 'ar' ? 'روابط المصادر الأصلية:' : 'Source Portals:'}
                      </div>
                      <div className="grid grid-cols-3 gap-1 text-[9px] font-mono">
                        <a
                          href="https://livingatlas.arcgis.com/landcoverexplorer/#mapCenter=33.94%2C26.79%2C8.00&mode=step&timeExtent=2017%2C2025&year=2025"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-1.5 py-1 rounded bg-[var(--nexus-canvas)] border border-[var(--nexus-border)] text-[var(--nexus-text-soft)] hover:border-[var(--nexus-accent)] hover:text-[var(--nexus-accent)] text-center truncate"
                          title="Esri Living Atlas 10m Land Cover Explorer (2017–2025)"
                        >
                          LivingAtlas
                        </a>
                        <a
                          href="https://mapscaping.com/download_hydrosheds_data/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-1.5 py-1 rounded bg-[var(--nexus-canvas)] border border-[var(--nexus-border)] text-[var(--nexus-text-soft)] hover:border-[var(--nexus-teal)] hover:text-[var(--nexus-teal)] text-center truncate"
                          title="WWF HydroSHEDS Basins & Rivers Portal (Mapscaping)"
                        >
                          HydroSHEDS
                        </a>
                        <a
                          href="https://earthexplorer.usgs.gov/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-1.5 py-1 rounded bg-[var(--nexus-canvas)] border border-[var(--nexus-border)] text-[var(--nexus-text-soft)] hover:border-emerald-400 hover:text-emerald-400 text-center truncate"
                          title="USGS EarthExplorer Landsat Archive (1985–2026)"
                        >
                          USGS EE
                        </a>
                      </div>
                    </div>

                    {(visibility.lulcLayer ||
                      visibility.usgsLandsatLayer ||
                      visibility.sentinel2Layer ||
                      visibility.landsatThermalLayer ||
                      visibility.emissionsLayer ||
                      spectralOverlay !== 'none') && (
                      <input
                        type="range"
                        min={0.15}
                        max={1}
                        step={0.05}
                        value={opacities.eoLayer ?? 0.72}
                        onChange={(e) =>
                          setOpacities((prev) => ({ ...prev, eoLayer: Number(e.target.value) }))
                        }
                        className="w-full"
                      />
                    )}
                  </div>

                  {/* Clean Hairline List of Operational GIS Layers */}
                  <div className="divide-y divide-[var(--nexus-border)]">
                    {(
                      [
                        [
                          'governorateBoundaries',
                          lang === 'ar' ? 'حدود المحافظات الساحلية (11 محافظة)' : 'Egypt Governorate Boundaries (11)',
                          null,
                        ],
                        [
                          'wadisLayer',
                          lang === 'ar' ? 'الأودية والسيول (Strahler 1–5)' : 'All-Egypt Wadis (Strahler 1–5)',
                          'wadisLayer',
                        ],
                        [
                          'watershedsLayer',
                          lang === 'ar' ? 'أحواض التصريف ومراوح السيول (D8)' : 'D8 Watersheds & Flood Fans',
                          'watershedsLayer',
                        ],
                        [
                          'hydroReferenceLayer',
                          lang === 'ar' ? 'شبكة HydroSHEDS العالمية' : 'Esri World Hydro / HydroSHEDS',
                          null,
                        ],
                        [
                          'governorateGrid',
                          lang === 'ar' ? 'شبكة ملاءمة المحافظة المختارة' : 'Governorate GIS Suitability Grid',
                          'suitabilityGrid',
                        ],
                        [
                          'climateLayer',
                          lang === 'ar' ? 'محطات NASA POWER (11 محافظة)' : 'NASA POWER Stations (11)',
                          null,
                        ],
                        [
                          'suitabilityGrid',
                          lang === 'ar' ? 'شبكة ملاءمة المواقع المرشحة' : 'Candidate Suitability Raster',
                          'suitabilityGrid',
                        ],
                        ['constraints', lang === 'ar' ? 'مناطق الاستبعاد والقيود' : 'Exclusion Masks', 'constraints'],
                        ['sites', lang === 'ar' ? 'حدود المواقع المرشحة' : 'Candidate Site Envelopes', 'sites'],
                        ['regions', lang === 'ar' ? 'أقاليم الدراسة الساحلية' : 'Coastal Study Regions', null],
                        ['uploadedDatasets', lang === 'ar' ? 'طبقات متجهية أخرى' : 'Other Uploaded Layers', null],
                      ] as Array<[keyof LayerVisibility, string, keyof LayerOpacities | null]>
                    ).map(([key, label, opKey]) => (
                      <div key={key} className="py-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            onClick={() => toggleLayer(key)}
                            className="flex items-center gap-2 text-[var(--nexus-text)] hover:text-[var(--nexus-accent)] text-start transition-colors min-w-0"
                          >
                            {visibility[key] ? (
                              <Eye className="w-3.5 h-3.5 text-[var(--nexus-accent)] shrink-0" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5 text-[var(--nexus-muted)] shrink-0" />
                            )}
                            <span
                              className={`truncate ${
                                visibility[key] ? 'text-[var(--nexus-text)]' : 'text-[var(--nexus-muted)]'
                              }`}
                            >
                              {label}
                            </span>
                          </button>
                          {opKey && visibility[key] && (
                            <span className="font-mono tabular-nums text-[10px] text-[var(--nexus-muted)] shrink-0">
                              {Math.round((opacities[opKey] ?? 0.5) * 100)}%
                            </span>
                          )}
                        </div>
                        {opKey && visibility[key] && (
                          <input
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={opacities[opKey] ?? 0.5}
                            onChange={(e) =>
                              setOpacities((prev) => ({ ...prev, [opKey]: Number(e.target.value) }))
                            }
                            className="w-full"
                          />
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Active Analysis Run & Spatial Filter */}
                  <div className="border-t border-[var(--nexus-border)] pt-3.5 space-y-2.5">
                    <div className="font-semibold text-[var(--nexus-text)]">
                      {lang === 'ar' ? 'تصفية نتائج الملاءمة' : 'Suitability Run & Filter'}
                    </div>
                    <select
                      value={activeRun?.id || ''}
                      onChange={(e) => setSelectedRunId(e.target.value)}
                      className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2.5 py-2 text-[var(--nexus-text)] focus:outline-none focus:border-[var(--nexus-accent)]"
                    >
                      {modeRuns.map((r) => (
                        <option key={r.id} value={r.id} className="bg-[var(--nexus-surface)]">
                          {r.id} · {lang === 'ar' ? r.scenario_name_ar : r.scenario_name_en}
                        </option>
                      ))}
                      {modeRuns.length === 0 && (
                        <option value="" className="bg-[var(--nexus-surface)]">
                          No runs in current mode
                        </option>
                      )}
                    </select>

                    <select
                      value={classFilter}
                      onChange={(e) => setClassFilter(e.target.value as 'all' | SuitabilityClass)}
                      className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2.5 py-2 text-[var(--nexus-text)] focus:outline-none focus:border-[var(--nexus-accent)]"
                    >
                      <option value="all" className="bg-[var(--nexus-surface)]">
                        {lang === 'ar' ? 'جميع فئات الملاءمة' : 'All Suitability Classes'}
                      </option>
                      <option value="highly_suitable" className="bg-[var(--nexus-surface)]">
                        {t('highly_suitable', lang)}
                      </option>
                      <option value="moderately_suitable" className="bg-[var(--nexus-surface)]">
                        {t('moderately_suitable', lang)}
                      </option>
                      <option value="low_suitability" className="bg-[var(--nexus-surface)]">
                        {t('low_suitability', lang)}
                      </option>
                      <option value="excluded" className="bg-[var(--nexus-surface)]">
                        {t('excluded', lang)}
                      </option>
                    </select>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[11px] text-[var(--nexus-muted)]">
                        <span>{lang === 'ar' ? 'الحد الأدنى لدرجة الملاءمة' : 'Min WLC Score'}</span>
                        <span className="font-mono tabular-nums text-[var(--nexus-accent)]">
                          {minScoreFilter.toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={4.8}
                        step={0.2}
                        value={minScoreFilter}
                        onChange={(e) => setMinScoreFilter(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* LEFT TAB 2: ESRI BASEMAPS, WAYBACK EPOCHS & CARTOGRAPHY STUDIO */}
              {leftTab === 'basemaps' && (
                <div className="space-y-4">
                  <div className="space-y-2.5">
                    <div className="font-semibold text-[var(--nexus-text)] flex items-center justify-between">
                      <span>{lang === 'ar' ? 'خرائط أساس Esri' : 'Esri ArcGIS Basemaps'}</span>
                      <span className="font-mono text-[10px] text-[var(--nexus-muted)]">8 styles</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(Object.keys(BASEMAP_CATALOG) as BasemapId[]).map((id) => {
                        const meta = BASEMAP_CATALOG[id];
                        const active = basemap === id && !temporal.enabled;
                        return (
                          <button
                            key={id}
                            onClick={() => {
                              setBasemap(id);
                              if (id !== 'esri_hybrid' && id !== 'esri_imagery') {
                                setIsPlayingTimelapse(false);
                                setTemporal((prev) => ({ ...prev, enabled: false }));
                              }
                            }}
                            className={`p-2 rounded-xl border text-start transition-colors flex flex-col gap-1.5 ${
                              active
                                ? 'bg-[var(--nexus-accent-soft)] border-[var(--nexus-accent)] text-white font-medium'
                                : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-muted)] hover:border-[var(--nexus-border-strong)] hover:text-[var(--nexus-text)]'
                            }`}
                          >
                            <div
                              className="h-5 w-full rounded-md border border-white/10"
                              style={{ background: BASEMAP_SWATCHES[id] }}
                            />
                            <span className="truncate text-[11px] leading-tight">
                              {lang === 'ar' ? meta.label_ar : meta.label_en}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Linked USGS EarthExplorer & Esri Wayback Satellite Epochs (1985–2026) */}
                  {waybackReleases.length > 0 && (
                    <div className="border-t border-[var(--nexus-border)] pt-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--nexus-text)] flex items-center gap-1.5">
                          <History className="w-3.5 h-3.5 text-amber-400" />
                          {lang === 'ar' ? 'المرئيات الزمنية (1985–2026)' : 'Satellite Epochs (1985–2026)'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setBasemap('esri_hybrid');
                            setTemporal((prev) => ({
                              ...prev,
                              enabled: true,
                              compareMode: !prev.compareMode,
                            }));
                          }}
                          className={`text-[10.5px] px-2 py-0.5 rounded-md border transition-colors ${
                            temporal.enabled && temporal.compareMode
                              ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] border-[var(--nexus-accent)] font-semibold'
                              : 'border-[var(--nexus-border)] text-[var(--nexus-text-soft)] hover:border-[var(--nexus-accent)]/60'
                          }`}
                        >
                          {lang === 'ar' ? 'مقارنة ستارة' : 'Swipe'}
                        </button>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5 font-mono text-[10.5px] tabular-nums">
                        <button
                          type="button"
                          onClick={() => {
                            setIsPlayingTimelapse(false);
                            setBasemap('esri_hybrid');
                            setTemporal((prev) => ({ ...prev, enabled: false, compareMode: false }));
                          }}
                          className={`py-1.5 rounded-lg border text-center transition-colors ${
                            !temporal.enabled
                              ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] border-[var(--nexus-accent)] font-bold'
                              : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
                          }`}
                        >
                          {lang === 'ar' ? 'حالي' : 'Live'}
                        </button>
                        {waybackReleases.map((rel) => {
                          const isActiveEpoch =
                            temporal.enabled && temporal.activeReleaseId === rel.id;
                          return (
                            <button
                              key={rel.id}
                              type="button"
                              onClick={() => {
                                setIsPlayingTimelapse(false);
                                setBasemap('esri_hybrid');
                                setTemporal((prev) => ({
                                  ...prev,
                                  enabled: true,
                                  activeReleaseId: rel.id,
                                }));
                              }}
                              title={`${rel.date} — ${rel.title}`}
                              className={`py-1.5 rounded-lg border text-center transition-colors ${
                                isActiveEpoch
                                  ? 'bg-amber-400 text-[#060A12] border-amber-300 font-bold'
                                  : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-text-soft)] hover:border-amber-400/50 hover:text-amber-200'
                              }`}
                            >
                              {rel.year}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Cartographic Enhancement Studio */}
                  <div className="border-t border-[var(--nexus-border)] pt-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <button
                        onClick={() => setStyleStudioOpen((v) => !v)}
                        className="font-semibold text-[var(--nexus-text)] flex items-center gap-1.5 hover:text-[var(--nexus-accent)] transition-colors"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
                        {lang === 'ar' ? 'تحسينات العرض الكارتوجرافي' : 'Cartographic Styling'}
                      </button>
                      <button
                        onClick={() => setBasemapStyle(DEFAULT_BASEMAP_STYLE)}
                        className="text-[10.5px] text-[var(--nexus-muted)] hover:text-[var(--nexus-accent)] inline-flex items-center gap-1 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {lang === 'ar' ? 'إعادة ضبط' : 'Reset'}
                      </button>
                    </div>

                    {styleStudioOpen && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <label className="flex items-center gap-2 text-[var(--nexus-text-soft)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={basemapStyle.showHillshade}
                              onChange={(e) =>
                                setBasemapStyle((s) => ({ ...s, showHillshade: e.target.checked }))
                              }
                              className="accent-[var(--nexus-accent)]"
                            />
                            <span>{lang === 'ar' ? 'تظليل تضاريس' : 'Hillshade'}</span>
                          </label>
                          <label className="flex items-center gap-2 text-[var(--nexus-text-soft)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={basemapStyle.showReferenceLabels}
                              onChange={(e) =>
                                setBasemapStyle((s) => ({
                                  ...s,
                                  showReferenceLabels: e.target.checked,
                                }))
                              }
                              className="accent-[var(--nexus-accent)]"
                            />
                            <span>{lang === 'ar' ? 'تسميات Esri' : 'Labels'}</span>
                          </label>
                          <label className="flex items-center gap-2 text-[var(--nexus-text-soft)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={basemapStyle.showRoadsOverlay}
                              onChange={(e) =>
                                setBasemapStyle((s) => ({
                                  ...s,
                                  showRoadsOverlay: e.target.checked,
                                }))
                              }
                              className="accent-[var(--nexus-accent)]"
                            />
                            <span>{lang === 'ar' ? 'شبكة الطرق' : 'Roads'}</span>
                          </label>
                          <label className="flex items-center gap-2 text-[var(--nexus-text-soft)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={basemapStyle.showGraticule}
                              onChange={(e) =>
                                setBasemapStyle((s) => ({ ...s, showGraticule: e.target.checked }))
                              }
                              className="accent-[var(--nexus-accent)]"
                            />
                            <span>{lang === 'ar' ? 'شبكة الإحداثيات' : 'Lat/Lng Grid'}</span>
                          </label>
                        </div>

                        <div className="space-y-2.5 pt-2 border-t border-[var(--nexus-border)]">
                          {basemapStyle.showHillshade && (
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] text-[var(--nexus-muted)]">
                                <span>{lang === 'ar' ? 'قوة التظليل' : 'Hillshade Depth'}</span>
                                <span className="font-mono tabular-nums text-[var(--nexus-accent)]">
                                  {Math.round(basemapStyle.hillshadeOpacity * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.1}
                                max={0.85}
                                step={0.05}
                                value={basemapStyle.hillshadeOpacity}
                                onChange={(e) =>
                                  setBasemapStyle((s) => ({
                                    ...s,
                                    hillshadeOpacity: Number(e.target.value),
                                  }))
                                }
                                className="w-full"
                              />
                            </div>
                          )}

                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-[var(--nexus-muted)]">
                              <span>{lang === 'ar' ? 'السطوع' : 'Brightness'}</span>
                              <span className="font-mono tabular-nums text-[var(--nexus-text-soft)]">
                                {Math.round(basemapStyle.brightness * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.55}
                              max={1.35}
                              step={0.05}
                              value={basemapStyle.brightness}
                              onChange={(e) =>
                                setBasemapStyle((s) => ({
                                  ...s,
                                  brightness: Number(e.target.value),
                                }))
                              }
                              className="w-full"
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-[var(--nexus-muted)]">
                              <span>{lang === 'ar' ? 'التباين' : 'Contrast'}</span>
                              <span className="font-mono tabular-nums text-[var(--nexus-text-soft)]">
                                {Math.round(basemapStyle.contrast * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.75}
                              max={1.45}
                              step={0.05}
                              value={basemapStyle.contrast}
                              onChange={(e) =>
                                setBasemapStyle((s) => ({
                                  ...s,
                                  contrast: Number(e.target.value),
                                }))
                              }
                              className="w-full"
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-[var(--nexus-muted)]">
                              <span>{lang === 'ar' ? 'التشبع اللوني' : 'Saturation'}</span>
                              <span className="font-mono tabular-nums text-[var(--nexus-text-soft)]">
                                {Math.round(basemapStyle.saturation * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={1.55}
                              step={0.05}
                              value={basemapStyle.saturation}
                              onChange={(e) =>
                                setBasemapStyle((s) => ({
                                  ...s,
                                  saturation: Number(e.target.value),
                                }))
                              }
                              className="w-full"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* LEFT TAB 3: UPLOADED SPATIAL DATASETS, SITES & WMS */}
              {leftTab === 'data' && (
                <div className="space-y-4">
                  {/* Bound & Uploaded Spatial Datasets */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--nexus-text)]">
                        {lang === 'ar' ? 'البيانات المكانية والربط' : 'Datasets & Binding'}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--nexus-muted)]">
                        {modeDatasets.length}
                      </span>
                    </div>

                    <div className="divide-y divide-[var(--nexus-border)] border border-[var(--nexus-border)] rounded-xl bg-[var(--nexus-elevated)]">
                      {modeDatasets.map((ds) => {
                        const isHidden = hiddenDatasetIds.includes(ds.id);
                        const canBind =
                          ds.processing_status !== 'failed' && ds.quality_status !== 'rejected';
                        return (
                          <div key={ds.id} className="p-2.5 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <button
                                onClick={() => toggleDatasetVisible(ds.id)}
                                className="flex items-start gap-2 text-start min-w-0 flex-1"
                              >
                                {isHidden ? (
                                  <EyeOff className="w-3.5 h-3.5 text-[var(--nexus-muted)] shrink-0 mt-0.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5 text-[var(--nexus-accent)] shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0">
                                  <div className="text-[var(--nexus-text)] font-medium truncate text-[11.5px]">
                                    {ds.name}
                                  </div>
                                  <div className="text-[10px] text-[var(--nexus-muted)] font-mono mt-0.5">
                                    {ds.format} · {ds.category}
                                  </div>
                                </div>
                              </button>
                              {ds.bbox && (
                                <button
                                  onClick={() =>
                                    setFitBoundsTarget({ bbox: ds.bbox!, nonce: Date.now() })
                                  }
                                  className="p-1 text-[var(--nexus-muted)] hover:text-[var(--nexus-accent)] shrink-0"
                                  title={lang === 'ar' ? 'تقريب على النطاق' : 'Zoom to Extent'}
                                >
                                  <Maximize2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[10.5px] truncate ${
                                  ds.is_bound_to_analysis ? 'text-emerald-400' : 'text-[var(--nexus-muted)]'
                                }`}
                              >
                                {ds.is_bound_to_analysis
                                  ? lang === 'ar'
                                    ? 'مربوط بمحرك التحليل'
                                    : 'Bound to MCDA'
                                  : lang === 'ar'
                                    ? 'غير مربوط بعد'
                                    : 'Not bound'}
                              </span>
                              <button
                                onClick={() => handleBindDataset(ds)}
                                disabled={!canBind || bindingId === ds.id}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[10.5px] text-[var(--nexus-accent)] hover:border-[var(--nexus-accent)]/50 disabled:opacity-40 whitespace-nowrap transition-colors"
                              >
                                <Link2 className="w-3 h-3" />
                                {bindingId === ds.id
                                  ? lang === 'ar'
                                    ? 'جاري الربط...'
                                    : 'Binding...'
                                  : lang === 'ar'
                                    ? 'ربط بالتحليل'
                                    : 'Bind'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      {modeDatasets.length === 0 && (
                        <div className="p-4 text-center text-[11px] text-[var(--nexus-muted)]">
                          {lang === 'ar'
                            ? 'لا توجد بيانات مرفوعة بعد — اضغط "رفع DEM/أودية" بالأعلى.'
                            : 'No uploaded datasets yet — use Upload GIS above.'}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Candidate Sites Jump List */}
                  <div className="border-t border-[var(--nexus-border)] pt-3.5 space-y-2">
                    <div className="font-semibold text-[var(--nexus-text)]">
                      {lang === 'ar' ? 'الانتقال لموقع مرشح' : 'Candidate Sites'}
                    </div>
                    <div className="space-y-1">
                      {modeSites.map((s) => (
                        <button
                          key={s.id}
                          onClick={() => {
                            setSelectedSiteId(s.id);
                            flyTo(s.centroid, 12);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-start transition-colors ${
                            selectedSiteId === s.id
                              ? 'bg-[var(--nexus-accent-soft)] text-[var(--nexus-accent)] font-medium'
                              : 'hover:bg-[var(--nexus-elevated)] text-[var(--nexus-text-soft)]'
                          }`}
                        >
                          <span className="truncate flex items-center gap-2">
                            <MapPin className="w-3 h-3 shrink-0" />
                            {lang === 'ar' ? s.name_ar : s.name_en}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--nexus-muted)] ms-2">
                            {s.site_code}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* External OGC WMS Overlay */}
                  <div className="border-t border-[var(--nexus-border)] pt-3.5 space-y-2">
                    <div className="font-semibold text-[var(--nexus-text)]">
                      {lang === 'ar' ? 'طبقة OGC WMS خارجية' : 'External OGC WMS'}
                    </div>
                    <input
                      type="url"
                      value={wmsUrl}
                      onChange={(e) => setWmsUrl(e.target.value)}
                      placeholder="https://.../wms"
                      className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2.5 py-1.5 text-[var(--nexus-text)] placeholder:text-[var(--nexus-muted)] focus:outline-none focus:border-[var(--nexus-accent)]"
                    />
                    <input
                      type="text"
                      value={wmsLayers}
                      onChange={(e) => setWmsLayers(e.target.value)}
                      placeholder="layer_name"
                      className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2.5 py-1.5 text-[var(--nexus-text)] placeholder:text-[var(--nexus-muted)] focus:outline-none focus:border-[var(--nexus-accent)]"
                    />
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}

      {/* Floating Google Earth-Style Historical Satellite Time-Slider & Before/After Swipe Bar */}
      {temporal.enabled && waybackReleases.length > 0 && (
        <div className="absolute top-[68px] left-1/2 -translate-x-1/2 z-[476] w-[min(92%,640px)] bg-[var(--nexus-glass)] backdrop-blur-xl border border-[var(--nexus-accent)]/40 rounded-2xl px-4 py-3 shadow-[var(--nexus-shadow)] text-xs space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPlayingTimelapse((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-400 text-[#060A12] font-semibold hover:bg-amber-300"
                  >
                    {isPlayingTimelapse ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {isPlayingTimelapse
                      ? lang === 'ar'
                        ? 'إيقاف'
                        : 'Pause'
                      : lang === 'ar'
                        ? 'تشغيل زمني'
                        : 'Timelapse'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setTemporal((prev) => ({ ...prev, compareMode: !prev.compareMode }))
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border transition-colors ${
                      temporal.compareMode
                        ? 'bg-[var(--nexus-teal)] text-[var(--nexus-accent-fg)] border-[var(--nexus-teal)] font-semibold'
                        : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-teal)]'
                    }`}
                  >
                    <SplitSquareHorizontal className="w-3.5 h-3.5" />
                    {lang === 'ar' ? 'مقارنة ستارة (قبل / بعد)' : 'Swipe Compare'}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                    {(() => {
                      const activeRel =
                        waybackReleases.find((r) => r.id === temporal.activeReleaseId) ||
                        waybackReleases[waybackReleases.length - 1];
                      return `${activeRel.year} (${activeRel.date})`;
                    })()}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlayingTimelapse(false);
                      setTemporal((prev) => ({ ...prev, enabled: false }));
                    }}
                    className="p-1 text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]"
                    title={lang === 'ar' ? 'إغلاق العارض الزمني' : 'Close Temporal Viewer'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Chronological Slider 1985–2026 (USGS EarthExplorer + Esri Wayback) */}
              <div className="space-y-1">
                <input
                  type="range"
                  min={0}
                  max={waybackReleases.length - 1}
                  step={1}
                  value={Math.max(
                    0,
                    waybackReleases.findIndex((r) => r.id === temporal.activeReleaseId)
                  )}
                  onChange={(e) => {
                    const rel = waybackReleases[Number(e.target.value)];
                    if (rel) {
                      setIsPlayingTimelapse(false);
                      setTemporal((prev) => ({ ...prev, activeReleaseId: rel.id }));
                    }
                  }}
                  className="w-full accent-amber-400 h-1.5 cursor-pointer"
                />
                <div className="flex justify-between font-mono text-[9px] text-[var(--nexus-muted)] tabular-nums">
                  {waybackReleases.map((r, i) => (
                    <span
                      key={r.id}
                      className={
                        r.id === temporal.activeReleaseId
                          ? 'text-amber-300 font-bold'
                          : i % 2 === 0 || i === waybackReleases.length - 1
                            ? 'text-[var(--nexus-muted)]'
                            : 'hidden sm:inline text-[var(--nexus-muted)]'
                      }
                    >
                      {r.year}
                    </span>
                  ))}
                </div>
              </div>

              {/* Before / After Epoch Pickers when Swipe Mode is Active */}
              {temporal.compareMode && (
                <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-[var(--nexus-border)] text-[11px]">
                  <label className="flex items-center gap-2">
                    <span className="text-amber-300 whitespace-nowrap font-medium">
                      {lang === 'ar' ? 'قبل (يسار):' : 'Before (Left):'}
                    </span>
                    <select
                      value={temporal.beforeReleaseId}
                      onChange={(e) =>
                        setTemporal((prev) => ({ ...prev, beforeReleaseId: e.target.value }))
                      }
                      className="flex-1 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded px-2 py-1 text-[var(--nexus-text)] font-mono text-[11px]"
                    >
                      {waybackReleases.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.year} ({r.date})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2">
                    <span className="text-[var(--nexus-teal)] whitespace-nowrap font-medium">
                      {lang === 'ar' ? 'بعد (يمين):' : 'After (Right):'}
                    </span>
                    <select
                      value={temporal.activeReleaseId}
                      onChange={(e) =>
                        setTemporal((prev) => ({ ...prev, activeReleaseId: e.target.value }))
                      }
                      className="flex-1 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded px-2 py-1 text-[var(--nexus-text)] font-mono text-[11px]"
                    >
                      {waybackReleases.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.year} ({r.date})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
        </div>
      )}

      {/* Floating Right Contextual 5-Tab Analysis Studio Glass Card */}
      {rightOpen && (
        <aside className="absolute top-[68px] bottom-4 end-3 z-[470] w-[336px] rounded-2xl bg-[var(--nexus-glass)] backdrop-blur-xl border border-[var(--nexus-border)] shadow-[var(--nexus-shadow)] flex flex-col min-h-0 overflow-hidden text-xs">
          {/* Clean 5-Tab Bar */}
          <div className="grid grid-cols-5 border-b border-[var(--nexus-border)] bg-[var(--nexus-surface)]/80 shrink-0">
              {(
                [
                  ['suitability', lang === 'ar' ? 'الملاءمة' : 'MCDA', Target],
                  ['climate', 'NASA', CloudSun],
                  ['hydrology', lang === 'ar' ? 'الأودية' : 'Hydro', Droplets],
                  ['inspector', lang === 'ar' ? 'الفحص' : 'Inspect', Info],
                  ['summary', lang === 'ar' ? 'الملخص' : 'Summary', Layers],
                ] as const
              ).map(([tabKey, label, Icon]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setRightTab(tabKey)}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 border-b-2 transition-colors whitespace-nowrap ${
                    rightTab === tabKey
                      ? 'border-[var(--nexus-accent)] text-[var(--nexus-text)] bg-[var(--nexus-surface)] font-semibold'
                      : 'border-transparent text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${rightTab === tabKey ? 'text-[var(--nexus-accent)]' : ''}`} />
                  <span className="text-[10px]">{label}</span>
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {toolMode !== 'identify' && (
                <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-teal)]/50 rounded p-3 space-y-1.5">
                  <div className="font-semibold text-[var(--nexus-teal)]">
                    {toolMode === 'measure_distance'
                      ? lang === 'ar'
                        ? 'أداة قياس المسافة الجيوديسية'
                        : 'Geodesic Distance Measurement'
                      : lang === 'ar'
                        ? 'أداة قياس المساحة الجيوديسية'
                        : 'Geodesic Area Measurement'}
                  </div>
                  <p className="text-[var(--nexus-muted)]">
                    {lang === 'ar'
                      ? 'انقر على الخريطة لإضافة نقاط القياس.'
                      : 'Click vertices on the map to compute geodesic measurements.'}
                  </p>
                  {measureStats && (
                    <div className="grid grid-cols-2 gap-2 pt-1 font-mono tabular-nums">
                      <div>
                        <div className="text-[var(--nexus-muted)] text-[10px]">Perimeter / Dist</div>
                        <div className="text-sm text-[var(--nexus-text)] font-semibold">{measureStats.distanceKm} km</div>
                      </div>
                      {toolMode === 'measure_area' && (
                        <div>
                          <div className="text-[var(--nexus-muted)] text-[10px]">Polygon Area</div>
                          <div className="text-sm text-[#22C55E] font-semibold">{measureStats.areaKm2} km²</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 0: GOVERNORATE GIS MCDA SPATIAL SUITABILITY STUDIO */}
              {rightTab === 'suitability' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between border-b border-[var(--nexus-border)] pb-2">
                    <div className="font-semibold text-[var(--nexus-text)] flex items-center gap-1.5">
                      <Target className="w-4 h-4 text-[#22C55E]" />
                      {lang === 'ar'
                        ? 'تحليل الملاءمة المكانية (GIS MCDA)'
                        : 'Governorate GIS MCDA Studio'}
                    </div>
                    <span className="font-mono text-[10px] text-[#22C55E]">WLC 1–5</span>
                  </div>

                  {/* Coastal Governorate Selector inside Studio */}
                  <div className="space-y-1.5">
                    <label className="block text-[10px] text-[var(--nexus-muted)]">
                      {lang === 'ar'
                        ? 'اختر المحافظة الساحلية المراد تحليلها (11 محافظة):'
                        : 'Target Egyptian Coastal Governorate (11):'}
                    </label>
                    <select
                      value={selectedGovId}
                      onChange={(e) => handleSelectGovernorate(e.target.value, false)}
                      className="w-full bg-[var(--nexus-elevated)] border border-amber-400/50 rounded px-2.5 py-1.5 text-[var(--nexus-text)] text-xs font-medium"
                    >
                      <option value="">
                        {lang === 'ar' ? '— اختر محافظة ساحلية —' : '— Choose a Coastal Governorate —'}
                      </option>
                      {EGYPT_COASTAL_GOVERNORATES.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.code} · {lang === 'ar' ? g.name_ar : g.name_en} ({g.coastline_km} km)
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedGovernorate ? (
                    <>
                      <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-amber-300">
                            {lang === 'ar'
                              ? selectedGovernorate.name_ar
                              : selectedGovernorate.name_en}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--nexus-muted)] tabular-nums">
                            {selectedGovernorate.coastline_km} km · {selectedGovernorate.coastal_area_km2.toLocaleString()} km²
                          </span>
                        </div>
                        <div className="text-[10px] text-[var(--nexus-muted)]">
                          {lang === 'ar'
                            ? selectedGovernorate.hubs_ar
                            : selectedGovernorate.hubs_en}
                        </div>
                      </div>

                      {/* Adjustable 8-Factor MCDA Criterion Weights (DEM + Hydro + NASA POWER + LULC + Sentinel/Landsat + Emissions) */}
                      <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5 space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[var(--nexus-text)]">
                            {lang === 'ar' ? 'أوزان معايير الملاءمة (8 محاور MCDA)' : '8-Factor MCDA Criterion Weights'}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--nexus-accent)] tabular-nums">
                            {govWeights.terrain_dem +
                              govWeights.hydrology_flood +
                              govWeights.climate_nasa_power +
                              govWeights.coastal_proximity +
                              govWeights.accessibility +
                              (govWeights.land_cover_lulc ?? 0) +
                              (govWeights.satellite_spectral ?? 0) +
                              (govWeights.air_emissions_quality ?? 0)}
                            %
                          </span>
                        </div>

                        {(
                          [
                            ['terrain_dem', lang === 'ar' ? 'تضاريس DEM 12.5m (الارتفاع والانحدار)' : 'DEM 12.5m Terrain & Slope', '#22C55E'],
                            ['hydrology_flood', lang === 'ar' ? 'الأمان الهيدرولوجي والبعد عن الأودية' : 'Hydrology & Wadi Flood Safety', '#06B6D4'],
                            ['climate_nasa_power', lang === 'ar' ? 'مناخ وطاقة شمسية (NASA POWER)' : 'NASA POWER Climate & Solar', '#F59E0B'],
                            ['coastal_proximity', lang === 'ar' ? 'القرب من الساحل وحرم البحر' : 'Coastal Proximity & Setback', '#38BDF8'],
                            ['land_cover_lulc', lang === 'ar' ? 'الغطاء والاستخدام الأرضي (ESA LULC 10m)' : 'Land Cover / Land Use (ESA 10m)', '#D4A373'],
                            ['satellite_spectral', lang === 'ar' ? 'مرئيات Sentinel-1/2 و USGS Landsat' : 'Sentinel-1/2 & USGS Landsat', '#10B981'],
                            ['air_emissions_quality', lang === 'ar' ? 'جودة الهواء والانبعاثات (CAMS/S5P)' : 'Air Quality & Emissions (S5P)', '#A855F7'],
                            ['accessibility', lang === 'ar' ? 'سهولة الوصول والمحاور العمرانية' : 'Accessibility & Urban Hubs', '#A78BFA'],
                          ] as const
                        ).map(([wKey, wLabel, accent]) => (
                          <div key={wKey} className="space-y-0.5">
                            <div className="flex justify-between text-[10px]">
                              <span className="text-[var(--nexus-text-soft)]">{wLabel}</span>
                              <span className="font-mono tabular-nums" style={{ color: accent }}>
                                {govWeights[wKey] ?? 0}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={45}
                              step={5}
                              value={govWeights[wKey] ?? 0}
                              onChange={(e) =>
                                setGovWeights((prev) => ({
                                  ...prev,
                                  [wKey]: Number(e.target.value),
                                }))
                              }
                              className="w-full h-1 accent-[var(--nexus-accent)]"
                            />
                          </div>
                        ))}

                        <button
                          type="button"
                          onClick={() => handleRunGovSuitability(selectedGovernorate.id)}
                          disabled={govSuitabilityLoading}
                          className="w-full mt-1 py-2 px-3 rounded bg-[#22C55E] text-[#052E16] font-semibold hover:bg-[#4ADE80] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          {govSuitabilityLoading ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          {govSuitabilityLoading
                            ? lang === 'ar'
                              ? 'جاري التحليل (DEM + LULC + Sentinel + الانبعاثات)...'
                              : 'Running 8-Factor Live GIS MCDA...'
                            : lang === 'ar'
                              ? 'تشغيل تحليل الملاءمة المكانية المتكامل (8 محاور)'
                              : 'Run 8-Factor GIS MCDA Suitability'}
                        </button>
                      </div>

                      {/* Computed Governorate Suitability Breakdown & Top 5 Zones */}
                      {govSuitability && govSuitability.governorate_id === selectedGovernorate.id && (
                        <div className="space-y-3">
                          <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                            <div className="bg-[var(--nexus-elevated)] border border-[#22C55E]/40 rounded p-2">
                              <div className="text-[10px] text-[#22C55E]">
                                {lang === 'ar' ? 'ملائم جداً' : 'Highly Suitable'}
                              </div>
                              <div className="text-sm font-semibold text-[var(--nexus-text)]">
                                {govSuitability.summary.highly_suitable_pct}%
                              </div>
                              <div className="text-[10px] text-[var(--nexus-muted)]">
                                {govSuitability.summary.highly_suitable_km2} km²
                              </div>
                            </div>
                            <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-accent)]/40 rounded p-2">
                              <div className="text-[10px] text-[var(--nexus-accent)]">
                                {lang === 'ar' ? 'متوسط الملاءمة' : 'Moderate'}
                              </div>
                              <div className="text-sm font-semibold text-[var(--nexus-text)]">
                                {govSuitability.summary.moderately_suitable_pct}%
                              </div>
                              <div className="text-[10px] text-[var(--nexus-muted)]">
                                {govSuitability.summary.moderately_suitable_km2} km²
                              </div>
                            </div>
                            <div className="bg-[var(--nexus-elevated)] border border-amber-400/40 rounded p-2">
                              <div className="text-[10px] text-amber-400">
                                {lang === 'ar' ? 'ملاءمة منخفضة' : 'Low Suitability'}
                              </div>
                              <div className="text-sm font-semibold text-[var(--nexus-text)]">
                                {govSuitability.summary.low_suitability_pct}%
                              </div>
                              <div className="text-[10px] text-[var(--nexus-muted)]">
                                {govSuitability.summary.low_suitability_km2} km²
                              </div>
                            </div>
                            <div className="bg-[var(--nexus-elevated)] border border-red-500/40 rounded p-2">
                              <div className="text-[10px] text-red-400">
                                {lang === 'ar' ? 'مستبعد (سيول/تضاريس)' : 'Excluded'}
                              </div>
                              <div className="text-sm font-semibold text-[var(--nexus-text)]">
                                {govSuitability.summary.excluded_pct}%
                              </div>
                              <div className="text-[10px] text-[var(--nexus-muted)]">
                                {govSuitability.summary.excluded_km2} km²
                              </div>
                            </div>
                          </div>

                          <div className="text-[10px] font-mono text-[var(--nexus-muted)] flex items-center justify-between bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl px-2.5 py-1.5">
                            <span>
                              {lang === 'ar' ? 'متوسط درجة الملاءمة:' : 'Mean WLC:'}{' '}
                              <strong className="text-[var(--nexus-text)]">{govSuitability.mean_score}/5</strong>
                            </span>
                            <span>{govSuitability.cells.length} cells · {govSuitability.total_analyzed_km2} km²</span>
                          </div>

                          {govSuitability.cells.length > 0 && (() => {
                            const ndvis = govSuitability.cells.map((c) => c.ndvi).filter((v): v is number => typeof v === 'number');
                            const lsts = govSuitability.cells.map((c) => c.lst_c).filter((v): v is number => typeof v === 'number');
                            const airScores = govSuitability.cells.map((c) => c.emissions_score).filter((v): v is number => typeof v === 'number');
                            const meanNdvi = ndvis.length ? (ndvis.reduce((a, b) => a + b, 0) / ndvis.length).toFixed(3) : '—';
                            const meanLst = lsts.length ? (lsts.reduce((a, b) => a + b, 0) / lsts.length).toFixed(1) : '—';
                            const meanAir = airScores.length ? (airScores.reduce((a, b) => a + b, 0) / airScores.length).toFixed(2) : '—';
                            const domLulc = govSuitability.cells[0]?.lulc_class || 'Bare / Sparse Coastal';
                            return (
                              <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5 space-y-1 text-[10px] font-mono tabular-nums">
                                <div className="text-[var(--nexus-accent)] font-sans font-semibold text-[10.5px]">
                                  {lang === 'ar'
                                    ? 'ملخص الاستشعار والانبعاثات المدمج في الملاءمة'
                                    : 'Integrated EO, LULC & Emissions Summary'}
                                </div>
                                <div className="grid grid-cols-2 gap-1.5 text-[var(--nexus-text-soft)]">
                                  <span className="truncate">LULC: {domLulc}</span>
                                  <span>Air Score: {meanAir}/5</span>
                                  <span>S2 NDVI: {meanNdvi}</span>
                                  <span>Landsat LST: {meanLst}°C</span>
                                </div>
                              </div>
                            );
                          })()}

                          {/* Top 5 Recommended Zones inside the Governorate */}
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-semibold text-[var(--nexus-text)]">
                              {lang === 'ar'
                                ? 'أفضل 5 نطاقات مرشحة للتنمية السياحية'
                                : 'Top 5 Recommended Coastal Zones'}
                            </div>
                            {govSuitability.top_zones.map((z) => (
                              <button
                                key={z.cell_id}
                                type="button"
                                onClick={() => flyTo([z.lat, z.lng], 12)}
                                className="w-full text-start bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-[#22C55E] rounded p-2 space-y-0.5 transition-colors"
                              >
                                <div className="flex items-center justify-between font-mono tabular-nums">
                                  <span className="text-[#22C55E] font-semibold">
                                    #{z.rank} · {z.cell_id}
                                  </span>
                                  <span className="text-[var(--nexus-text)] font-bold">{z.score.toFixed(2)} / 5</span>
                                </div>
                                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--nexus-muted)] tabular-nums">
                                  <span>
                                    Elev {z.elevation_m}m · Slope {z.slope_deg}°
                                  </span>
                                  <span>Wadi {z.wadi_distance_km} km</span>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="p-3.5 text-[var(--nexus-muted)] bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl leading-relaxed">
                      {lang === 'ar'
                        ? 'اختر أي محافظة من المحافظات الساحلية المصرية الـ 11 بالأعلى لتشغيل تحليل الملاءمة المكانية GIS المتكامل.'
                        : 'Select any of Egypt’s 11 coastal governorates above to run live GIS MCDA spatial suitability analysis.'}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 1: FEATURE INSPECTOR + 12.5m DEM ELEVATION PROFILE */}
              {rightTab === 'inspector' && (
                <div className="space-y-4">
                  <div className="space-y-2.5">
                    <div className="font-semibold text-[var(--nexus-text)] border-b border-[var(--nexus-border)] pb-2">
                      {lang === 'ar'
                        ? 'فحص السمات (المواقع · الأودية · DEM 12.5m)'
                        : 'Feature Inspector (Sites · Wadis · DEM 12.5m)'}
                    </div>

                    {identified ? (
                      <div className="space-y-3">
                        <div>
                          <div className="text-sm font-semibold text-[var(--nexus-text)]">{identified.title}</div>
                          {identified.subtitle && (
                            <div className="text-[11px] text-[var(--nexus-accent)] font-mono mt-0.5">
                              {identified.subtitle}
                            </div>
                          )}
                        </div>

                        <div className="divide-y divide-[var(--nexus-border)] border border-[var(--nexus-border)] rounded bg-[var(--nexus-elevated)]">
                          {Object.entries(identified.attributes).map(([k, v]) => (
                            <div key={k} className="px-3 py-2 flex items-center justify-between gap-2">
                              <span className="text-[var(--nexus-muted)]">{k}</span>
                              <span className="font-mono tabular-nums text-[var(--nexus-text)] text-end">
                                {v === null || v === undefined ? t('no_data', lang) : String(v)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="p-3.5 text-[var(--nexus-muted)] bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl leading-relaxed">
                        {lang === 'ar'
                          ? 'انقر على أي خلية ملاءمة GIS، أو وادي، أو حوض تصريف D8، أو مصب سيل، أو نطاق DEM 12.5m على الخريطة لعرض سماته.'
                          : 'Click any GIS suitability cell, Wadi channel, D8 Watershed, Pour Point, or ALOS 12.5m DEM zone on the map to inspect its attributes.'}
                      </div>
                    )}
                  </div>

                  {/* 12.5m ALOS PALSAR DEM Elevation Cross-Section Profile */}
                  <div className="border-t border-[var(--nexus-border)] pt-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="font-semibold text-[var(--nexus-text)] flex items-center gap-1.5">
                        <Mountain className="w-3.5 h-3.5 text-[#22C55E]" />
                        {lang === 'ar'
                          ? 'المقطع العرضي للارتفاع (DEM 12.5m)'
                          : '12.5m DEM Elevation Profile'}
                      </div>
                      <span className="font-mono text-[10px] text-[#22C55E]">{demProfileRes}</span>
                    </div>

                    {demProfileLoading ? (
                      <div className="p-4 text-center text-[var(--nexus-muted)] bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl">
                        {lang === 'ar' ? 'جاري استخراج المقطع التضاريسي...' : 'Sampling 12.5m DEM profile...'}
                      </div>
                    ) : demProfile.length > 0 ? (
                      <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5 space-y-2">
                        <div className="flex justify-between text-[10px] text-[var(--nexus-muted)] font-mono">
                          <span>{lang === 'ar' ? 'الشاطئ (0 كم)' : 'Shoreline (0 km)'}</span>
                          <span>
                            Max: {Math.max(...demProfile.map((p) => p.elevation_m)).toFixed(1)}m · Max Slope:{' '}
                            {Math.max(...demProfile.map((p) => p.slope_deg)).toFixed(1)}°
                          </span>
                        </div>
                        <div className="h-36 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={demProfile} margin={{ top: 5, right: 6, left: -20, bottom: 0 }}>
                              <defs>
                                <linearGradient id="demElevFill" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#22C55E" stopOpacity={0.55} />
                                  <stop offset="95%" stopColor="#0D9488" stopOpacity={0.05} />
                                </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" />
                              <XAxis
                                dataKey="distance_km"
                                tick={{ fill: '#94A3B8', fontSize: 9 }}
                                tickFormatter={(v) => `${v}k`}
                              />
                              <YAxis tick={{ fill: '#94A3B8', fontSize: 9 }} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: 'var(--nexus-surface)',
                                  border: '1px solid var(--nexus-border)',
                                  fontSize: '11px',
                                }}
                                formatter={(value, name) => [
                                  name === 'elevation_m' ? `${value ?? 0} m` : `${value ?? 0}°`,
                                  name === 'elevation_m' ? 'Elevation' : 'Slope',
                                ]}
                              />
                              <Area
                                type="monotone"
                                dataKey="elevation_m"
                                stroke="#22C55E"
                                strokeWidth={2}
                                fill="url(#demElevFill)"
                              />
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 text-[var(--nexus-muted)] bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl text-[11px]">
                        {lang === 'ar'
                          ? 'اختر أي موقع مرشح من الخريطة أو القائمة لرسم المقطع التضاريسي بدقة 12.5 متر من الساحل للداخل.'
                          : 'Select any candidate site to plot its coastal-to-inland 12.5m DEM elevation cross-section.'}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: LIVE NASA POWER (ALL EGYPT) + OPEN-METEO COASTAL CLIMATE */}
              {rightTab === 'climate' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between border-b border-[var(--nexus-border)] pb-2">
                    <div className="font-semibold text-[var(--nexus-text)] flex items-center gap-1.5">
                      <CloudSun className="w-4 h-4 text-amber-400" />
                      {lang === 'ar' ? 'مناخ NASA POWER لكل مصر' : 'NASA POWER Egypt Climate'}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        loadClimate(climateCoords.lat, climateCoords.lng);
                        loadNasaEgypt();
                      }}
                      disabled={climateLoading || nasaEgyptLoading}
                      className="text-[10px] text-[var(--nexus-accent)] hover:text-[var(--nexus-text)] inline-flex items-center gap-1"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${climateLoading || nasaEgyptLoading ? 'animate-spin' : ''}`}
                      />
                      {lang === 'ar' ? 'تحديث' : 'Refresh'}
                    </button>
                  </div>

                  {/* Quick Governorate / Station Selector */}
                  <div>
                    <label className="block text-[10px] text-[var(--nexus-muted)] mb-1">
                      {lang === 'ar'
                        ? 'اختر محافظة ساحلية لاستعلام NASA POWER المباشر:'
                        : 'Select Coastal Governorate for Live NASA POWER:'}
                    </label>
                    <select
                      value={`${climateCoords.lat.toFixed(3)},${climateCoords.lng.toFixed(3)}`}
                      onChange={(e) => {
                        const [latStr, lngStr] = e.target.value.split(',');
                        const lat = Number(latStr);
                        const lng = Number(lngStr);
                        if (Number.isFinite(lat) && Number.isFinite(lng)) {
                          loadClimate(lat, lng);
                          flyTo([lat, lng], 9);
                        }
                      }}
                      className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2 py-1.5 text-[var(--nexus-text)] text-xs"
                    >
                      {EGYPT_COASTAL_GOVERNORATES.map((g) => (
                        <option
                          key={g.id}
                          value={`${g.center[0].toFixed(3)},${g.center[1].toFixed(3)}`}
                        >
                          {g.code} · {lang === 'ar' ? g.name_ar : g.name_en}
                        </option>
                      ))}
                      {modeSites.map((s) => (
                        <option
                          key={s.id}
                          value={`${s.centroid[0].toFixed(3)},${s.centroid[1].toFixed(3)}`}
                        >
                          {s.site_code} · {lang === 'ar' ? s.name_ar : s.name_en}
                        </option>
                      ))}
                    </select>
                  </div>

                  {climateReport ? (
                    <>
                      <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--nexus-text)]">
                            {lang === 'ar'
                              ? climateReport.station_name_ar
                              : climateReport.station_name_en}
                          </span>
                          <span
                            className={`text-[10px] font-mono ${
                              climateReport.nasa_power_verified ? 'text-[#22C55E]' : 'text-amber-400'
                            }`}
                          >
                            {climateReport.nasa_power_verified
                              ? 'LIVE NASA POWER'
                              : climateReport.is_live
                                ? 'LIVE Open-Meteo'
                                : 'Climatology'}
                          </span>
                        </div>
                        <div className="text-[10px] text-[var(--nexus-muted)]">
                          {lang === 'ar'
                            ? climateReport.climate_zone_ar
                            : climateReport.climate_zone_en}
                        </div>
                        {climateReport.nasa_power_params && (
                          <div className="pt-1 border-t border-[var(--nexus-border)] grid grid-cols-3 gap-1.5 font-mono text-[10px] tabular-nums text-[var(--nexus-text-soft)]">
                            <div>
                              <span className="text-[var(--nexus-muted)]">T2M:</span>{' '}
                              {climateReport.nasa_power_params.t2m_ann}°C
                            </div>
                            <div>
                              <span className="text-[var(--nexus-muted)]">RH2M:</span>{' '}
                              {climateReport.nasa_power_params.rh2m_ann}%
                            </div>
                            <div>
                              <span className="text-[var(--nexus-muted)]">WS10M:</span>{' '}
                              {climateReport.nasa_power_params.ws10m_ann_kmh} km/h
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Live Current Weather KPIs */}
                      <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                        <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                          <div className="flex items-center gap-1 text-[10px] text-amber-400">
                            <Thermometer className="w-3 h-3" />
                            {lang === 'ar' ? 'الحرارة الآن' : 'Current Temp'}
                          </div>
                          <div className="text-base font-semibold text-[var(--nexus-text)] mt-0.5">
                            {climateReport.current.temp_c}°C
                          </div>
                          <div className="text-[10px] text-[var(--nexus-muted)]">
                            {lang === 'ar' ? 'المتوسط السنوي' : 'Annual'}: {climateReport.annual_summary.mean_temp_c}°C
                          </div>
                        </div>

                        <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                          <div className="flex items-center gap-1 text-[10px] text-[var(--nexus-accent)]">
                            <Wind className="w-3 h-3" />
                            {lang === 'ar' ? 'الرياح الساحلية' : 'Coastal Wind'}
                          </div>
                          <div className="text-base font-semibold text-[var(--nexus-text)] mt-0.5">
                            {climateReport.current.wind_kmh} km/h
                          </div>
                          <div className="text-[10px] text-[var(--nexus-muted)]">
                            Dir: {climateReport.current.wind_dir_deg}° · {climateReport.current.pressure_hpa} hPa
                          </div>
                        </div>

                        <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                          <div className="flex items-center gap-1 text-[10px] text-[var(--nexus-teal)]">
                            <Droplets className="w-3 h-3" />
                            {lang === 'ar' ? 'الرطوبة والأمطار' : 'Humidity & Rain'}
                          </div>
                          <div className="text-base font-semibold text-[var(--nexus-text)] mt-0.5">
                            {climateReport.current.humidity_pct}%
                          </div>
                          <div className="text-[10px] text-[var(--nexus-muted)]">
                            {climateReport.annual_summary.annual_precip_mm} mm/yr
                          </div>
                        </div>

                        <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                          <div className="flex items-center gap-1 text-[10px] text-amber-300">
                            <Sun className="w-3 h-3" />
                            {lang === 'ar' ? 'الإشعاع الشمسي' : 'Solar Potential'}
                          </div>
                          <div className="text-base font-semibold text-[var(--nexus-text)] mt-0.5">
                            {climateReport.annual_summary.mean_solar_kwh_m2} kWh
                          </div>
                          <div className="text-[10px] text-[var(--nexus-muted)]">
                            UV: {climateReport.current.uv_index} · /m²/day
                          </div>
                        </div>
                      </div>

                      {/* 12-Month Temperature & Precipitation Chart */}
                      <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5 space-y-1.5">
                        <div className="text-[11px] font-semibold text-[var(--nexus-text)]">
                          {lang === 'ar'
                            ? 'المناخ الشهري: الحرارة (°C) والأمطار (مم)'
                            : '12-Month Climatology: Temp (°C) & Rain (mm)'}
                        </div>
                        <div className="h-44 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart
                              data={climateReport.monthly_climatology}
                              margin={{ top: 6, right: 4, left: -22, bottom: 0 }}
                            >
                              <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" />
                              <XAxis
                                dataKey={lang === 'ar' ? 'month_ar' : 'month'}
                                tick={{ fill: '#94A3B8', fontSize: 9 }}
                              />
                              <YAxis yAxisId="temp" tick={{ fill: '#F59E0B', fontSize: 9 }} />
                              <YAxis
                                yAxisId="rain"
                                orientation="right"
                                tick={{ fill: '#38BDF8', fontSize: 9 }}
                              />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: 'var(--nexus-surface)',
                                  border: '1px solid var(--nexus-border)',
                                  fontSize: '11px',
                                }}
                              />
                              <Bar
                                yAxisId="rain"
                                dataKey="precip_mm"
                                name={lang === 'ar' ? 'الأمطار (مم)' : 'Precip (mm)'}
                                fill="#38BDF8"
                                fillOpacity={0.75}
                                barSize={10}
                              />
                              <Line
                                yAxisId="temp"
                                type="monotone"
                                dataKey="max_temp_c"
                                name={lang === 'ar' ? 'العظمى (°C)' : 'Max °C'}
                                stroke="#F97316"
                                strokeWidth={1.8}
                                dot={false}
                              />
                              <Line
                                yAxisId="temp"
                                type="monotone"
                                dataKey="mean_temp_c"
                                name={lang === 'ar' ? 'المتوسط (°C)' : 'Mean °C'}
                                stroke="#FACC15"
                                strokeWidth={2}
                                dot={{ r: 2 }}
                              />
                            </ComposedChart>
                          </ResponsiveContainer>
                        </div>
                      </div>

                      {/* Tourism Comfort & Planning Suitability Summary */}
                      <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3 space-y-2.5">
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-[var(--nexus-text-soft)]">
                              {lang === 'ar' ? 'مؤشر الراحة السياحية السنوي' : 'Annual Tourism Comfort Index'}
                            </span>
                            <span className="font-mono font-semibold text-[#22C55E]">
                              {climateReport.annual_summary.mean_tourism_comfort} / 100
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-[var(--nexus-elevated)] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#22C55E]"
                              style={{
                                width: `${Math.min(100, climateReport.annual_summary.mean_tourism_comfort)}%`,
                              }}
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5 text-[11px] border-t border-[var(--nexus-border)] pt-2">
                          <div className="flex justify-between gap-2">
                            <span className="text-[var(--nexus-muted)]">
                              {lang === 'ar' ? 'أفضل شهور السياحة:' : 'Peak Tourism Season:'}
                            </span>
                            <span className="text-[var(--nexus-text)] text-end font-medium">
                              {lang === 'ar'
                                ? climateReport.annual_summary.best_tourism_months_ar
                                : climateReport.annual_summary.best_tourism_months_en}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-[var(--nexus-muted)]">
                              {lang === 'ar' ? 'خطورة السيول المطرية:' : 'Flash-Flood Rain Risk:'}
                            </span>
                            <span
                              className={`font-mono font-semibold ${
                                climateReport.annual_summary.flash_flood_rain_risk === 'High'
                                  ? 'text-red-400'
                                  : climateReport.annual_summary.flash_flood_rain_risk === 'Moderate'
                                    ? 'text-amber-400'
                                    : 'text-[#22C55E]'
                              }`}
                            >
                              {climateReport.annual_summary.flash_flood_rain_risk}
                            </span>
                          </div>
                          <div className="text-[10px] text-[var(--nexus-muted)] pt-1">
                            {lang === 'ar'
                              ? climateReport.annual_summary.solar_suitability_ar
                              : climateReport.annual_summary.solar_suitability_en}
                          </div>
                        </div>
                      </div>
                      {/* All-Egypt 11-Governorate NASA POWER Climatology Matrix */}
                      <div className="space-y-1.5 border-t border-[var(--nexus-border)] pt-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[var(--nexus-text)]">
                            {lang === 'ar'
                              ? 'مقارنة NASA POWER لكل محافظات مصر الساحلية (11)'
                              : 'All-Egypt Coastal NASA POWER Matrix (11)'}
                          </span>
                          <span className="font-mono text-[9px] text-[#22C55E]">LaRC API</span>
                        </div>
                        {nasaEgyptRows.length > 0 ? (
                          <div className="space-y-1 max-h-56 overflow-y-auto pe-0.5">
                            {nasaEgyptRows.map((row) => (
                              <button
                                key={row.governorate_id}
                                type="button"
                                onClick={() => {
                                  handleSelectGovernorate(row.governorate_id, false);
                                }}
                                className={`w-full text-start bg-[var(--nexus-elevated)] border rounded p-2 transition-colors ${
                                  selectedGovId === row.governorate_id
                                    ? 'border-amber-400 bg-[var(--nexus-accent-soft)]'
                                    : 'border-[var(--nexus-border)] hover:border-[var(--nexus-accent)]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[var(--nexus-text)] font-medium truncate">
                                    {row.code} · {lang === 'ar' ? row.name_ar : row.name_en}
                                  </span>
                                  <span className="font-mono text-[10px] text-amber-300 tabular-nums shrink-0">
                                    {row.t2m_ann}°C · {row.solar_ann_kwh} kWh
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--nexus-muted)] tabular-nums mt-0.5">
                                  <span>
                                    Rain {row.precip_ann_mm}mm · RH {row.rh2m_ann}% · Wind {row.ws10m_kmh} km/h
                                  </span>
                                  <span className="text-[#22C55E]">TCI {row.tourism_comfort_idx}</span>
                                </div>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="p-2.5 text-center text-[11px] text-[var(--nexus-muted)] bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl">
                            {lang === 'ar'
                              ? 'جاري سحب بيانات NASA POWER لجميع المحافظات الساحلية...'
                              : 'Loading live NASA POWER matrix for Egypt...'}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="p-4 text-center text-[var(--nexus-muted)] bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl">
                      {lang === 'ar' ? 'جاري تحميل بيانات المناخ...' : 'Loading coastal climate data...'}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: D8 + HYDROSHEDS + GLOFAS HYDROLOGICAL ANALYSIS */}
              {rightTab === 'hydrology' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between border-b border-[var(--nexus-border)] pb-2">
                    <div className="font-semibold text-[var(--nexus-text)] flex items-center gap-1.5">
                      <Droplets className="w-4 h-4 text-[#00F5FF]" />
                      {lang === 'ar'
                        ? 'الهيدرولوجيا (HydroSHEDS · D8 · GloFAS)'
                        : 'HydroSHEDS · D8 · GloFAS Hydrology'}
                    </div>
                    <button
                      type="button"
                      onClick={() => loadHydrology(selectedGovId || null)}
                      disabled={hydroLoading}
                      className="text-[10px] text-[var(--nexus-accent)] hover:text-[var(--nexus-text)] inline-flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${hydroLoading ? 'animate-spin' : ''}`} />
                      {lang === 'ar' ? 'تحديث' : 'Re-run'}
                    </button>
                  </div>

                  {hydroSummary ? (
                    <>
                      {/* External Hydrological Provider & Live Copernicus GloFAS Strip */}
                      <div className="bg-[var(--nexus-elevated)] border border-cyan-500/35 rounded p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono text-[var(--nexus-teal)] truncate">
                            {hydroSummary.hydro_provider || 'WWF HydroSHEDS v1.1 + Copernicus GloFAS'}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleLayer('hydroReferenceLayer')}
                            className={`text-[10px] px-1.5 py-0.5 rounded border whitespace-nowrap ${
                              visibility.hydroReferenceLayer
                                ? 'bg-[var(--nexus-teal)] text-[var(--nexus-accent-fg)] border-[#06B6D4] font-semibold'
                                : 'border-[var(--nexus-border)] text-[var(--nexus-text-soft)]'
                            }`}
                          >
                            {visibility.hydroReferenceLayer
                              ? lang === 'ar'
                                ? 'طبقة HydroSHEDS مفعلة'
                                : 'HydroSHEDS ON'
                              : lang === 'ar'
                                ? 'إظهار HydroSHEDS'
                                : 'Show HydroSHEDS'}
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono text-[var(--nexus-text-soft)] tabular-nums">
                          <span>
                            {selectedGovernorate
                              ? lang === 'ar'
                                ? `النطاق: ${selectedGovernorate.name_ar}`
                                : `Scope: ${selectedGovernorate.name_en}`
                              : lang === 'ar'
                                ? 'النطاق: كل سواحل مصر'
                                : 'Scope: All Egypt Coasts'}
                          </span>
                          {hydroSummary.glofas_discharge_m3s !== null &&
                            hydroSummary.glofas_discharge_m3s !== undefined && (
                              <span className="text-amber-300">
                                GloFAS: {hydroSummary.glofas_discharge_m3s} m³/s
                              </span>
                            )}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                        <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                          <div className="text-[10px] text-[#00F5FF]">
                            {lang === 'ar' ? 'مجاري الأودية' : 'Wadi Channels'}
                          </div>
                          <div className="text-base font-semibold text-[var(--nexus-text)]">
                            {hydroSummary.total_wadis}
                          </div>
                          <div className="text-[10px] text-[var(--nexus-muted)]">
                            {hydroSummary.total_stream_length_km} km total
                          </div>
                        </div>
                        <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                          <div className="text-[10px] text-amber-400">
                            {lang === 'ar' ? 'الأحواض والمصبات' : 'Basins & Outlets'}
                          </div>
                          <div className="text-base font-semibold text-[var(--nexus-text)]">
                            {hydroSummary.total_basins} / {hydroSummary.pour_points_count}
                          </div>
                          <div className="text-[10px] text-[var(--nexus-muted)]">
                            {hydroSummary.total_basin_area_km2.toLocaleString()} km²
                          </div>
                        </div>
                      </div>

                      {/* Strahler Stream Orders 1-5 Breakdown */}
                      <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5 space-y-2">
                        <div className="text-[11px] font-semibold text-[var(--nexus-text)]">
                          {lang === 'ar'
                            ? 'توزيع رتب ستراهلر (Strahler 1–5 · مشتق من DEM 12.5m)'
                            : 'Strahler Stream Order Distribution (12.5m DEM)'}
                        </div>
                        <div className="space-y-1.5">
                          {hydroSummary.strahler_counts.map((sc) => {
                            const maxLen = Math.max(
                              1,
                              ...hydroSummary.strahler_counts.map((x) => x.length_km)
                            );
                            const pct = Math.max(6, Math.round((sc.length_km / maxLen) * 100));
                            const barColor =
                              sc.order >= 5
                                ? '#00F5FF'
                                : sc.order === 4
                                  ? '#06B6D4'
                                  : sc.order === 3
                                    ? '#22D3EE'
                                    : sc.order === 2
                                      ? '#38BDF8'
                                      : '#7DD3FC';
                            return (
                              <div key={sc.order} className="space-y-0.5">
                                <div className="flex justify-between text-[10px] font-mono tabular-nums">
                                  <span style={{ color: barColor }}>
                                    {lang === 'ar' ? `رتبة ${sc.order}` : `Order ${sc.order}`} ({sc.count})
                                  </span>
                                  <span className="text-[var(--nexus-text-soft)]">{sc.length_km} km</span>
                                </div>
                                <div className="h-1.5 bg-[var(--nexus-elevated)] rounded-full overflow-hidden">
                                  <div
                                    className="h-full"
                                    style={{ width: `${pct}%`, backgroundColor: barColor }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* High-Hazard D8 Watershed Basins */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-[var(--nexus-text)]">
                          {lang === 'ar'
                            ? 'أحواض التصريف وذروة التصريف (Q Peak)'
                            : 'D8 Watershed Basins & Peak Discharge'}
                        </div>
                        <div className="space-y-1.5 max-h-52 overflow-y-auto pe-0.5">
                          {hydroSummary.basins.slice(0, 8).map((b) => (
                            <div
                              key={b.code}
                              className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[var(--nexus-text)] font-medium truncate">
                                  {lang === 'ar' ? b.name_ar : b.name_en}
                                </span>
                                <span
                                  className={`font-mono text-[10px] font-semibold shrink-0 ${
                                    b.hazard_class.includes('Very High')
                                      ? 'text-rose-400'
                                      : b.hazard_class.includes('High')
                                        ? 'text-orange-400'
                                        : b.hazard_class.includes('Moderate')
                                          ? 'text-amber-400'
                                          : 'text-sky-400'
                                  }`}
                                >
                                  {b.peak_discharge_m3s} m³/s
                                </span>
                              </div>
                              <div className="flex justify-between font-mono text-[10px] text-[var(--nexus-muted)]">
                                <span>{b.area_km2} km² · Dd {b.drainage_density}</span>
                                <span>CN {b.runoff_cn} · Rb {b.bifurcation_ratio}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Candidate Site Wadi Proximity Exposure */}
                      <div className="space-y-1.5 border-t border-[var(--nexus-border)] pt-2.5">
                        <div className="text-[11px] font-semibold text-[var(--nexus-text)]">
                          {lang === 'ar'
                            ? 'تعرّض المواقع المرشحة لمخرات السيول'
                            : 'Candidate Site Flood Exposure'}
                        </div>
                        <div className="space-y-1">
                          {hydroSummary.site_hydrology.map((sh) => {
                            const siteObj = modeSites.find((s) => s.id === sh.site_id);
                            return (
                              <button
                                key={sh.site_id}
                                type="button"
                                onClick={() => {
                                  if (siteObj) {
                                    setSelectedSiteId(siteObj.id);
                                    flyTo(siteObj.centroid, 12);
                                  }
                                }}
                                className="w-full text-start bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-[var(--nexus-teal)] rounded p-2 space-y-0.5"
                              >
                                <div className="flex justify-between items-center gap-1">
                                  <span className="text-[var(--nexus-text)] font-medium truncate">
                                    {sh.site_code} · {lang === 'ar' ? sh.site_name_ar : sh.site_name_en}
                                  </span>
                                  <span
                                    className={`font-mono text-[10px] font-semibold ${
                                      sh.distance_km < 1.5
                                        ? 'text-rose-400'
                                        : sh.distance_km < 3
                                          ? 'text-amber-400'
                                          : 'text-[#22C55E]'
                                    }`}
                                  >
                                    {sh.distance_km} km
                                  </span>
                                </div>
                                <div className="text-[10px] text-[var(--nexus-muted)] truncate">
                                  {lang === 'ar' ? sh.nearest_wadi_ar : sh.nearest_wadi_en} (Ord {sh.strahler_order})
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="p-4 text-center text-[var(--nexus-muted)] bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl">
                      {lang === 'ar' ? 'جاري تشغيل التحليل الهيدرولوجي...' : 'Running D8 hydrology analysis...'}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: ACTIVE ANALYSIS SUMMARY */}
              {rightTab === 'summary' && (
                <div className="space-y-3">
                  {activeRun ? (
                    <>
                      <div className="font-semibold text-[var(--nexus-text)] border-b border-[var(--nexus-border)] pb-2">
                        {lang === 'ar' ? 'ملخص التحليل النشط' : 'Active Analysis Summary'}
                      </div>
                      <div className="text-[11px] text-[var(--nexus-muted)]">
                        {lang === 'ar' ? activeRun.scenario_name_ar : activeRun.scenario_name_en}
                      </div>
                      <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                        <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] p-2.5 rounded">
                          <div className="text-[10px] text-[#22C55E]">Highly Suitable</div>
                          <div className="text-sm font-semibold text-[var(--nexus-text)]">
                            {activeRun.class_summary.highly_suitable_pct}%
                          </div>
                          <div className="text-[10px] text-[var(--nexus-muted)]">
                            {activeRun.class_summary.highly_suitable_km2} km²
                          </div>
                        </div>
                        <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] p-2.5 rounded">
                          <div className="text-[10px] text-[var(--nexus-accent)]">Moderately</div>
                          <div className="text-sm font-semibold text-[var(--nexus-text)]">
                            {activeRun.class_summary.moderately_suitable_pct}%
                          </div>
                          <div className="text-[10px] text-[var(--nexus-muted)]">
                            {activeRun.class_summary.moderately_suitable_km2} km²
                          </div>
                        </div>
                        <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] p-2.5 rounded">
                          <div className="text-[10px] text-[#F59E0B]">Low Suitability</div>
                          <div className="text-sm font-semibold text-[var(--nexus-text)]">
                            {activeRun.class_summary.low_suitability_pct}%
                          </div>
                          <div className="text-[10px] text-[var(--nexus-muted)]">
                            {activeRun.class_summary.low_suitability_km2} km²
                          </div>
                        </div>
                        <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] p-2.5 rounded">
                          <div className="text-[10px] text-[#EF4444]">Excluded</div>
                          <div className="text-sm font-semibold text-[var(--nexus-text)]">
                            {activeRun.class_summary.excluded_pct}%
                          </div>
                          <div className="text-[10px] text-[var(--nexus-muted)]">
                            {activeRun.class_summary.excluded_km2} km²
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="p-4 text-[var(--nexus-muted)] bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl">
                      {lang === 'ar'
                        ? 'لا توجد نتائج تحليل في الوضع الحالي.'
                        : 'No active analysis run in current mode.'}
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

      {/* Quick Upload & Bind DEM / Wadis Modal */}
      {uploadModalOpen && (
        <div className="fixed inset-0 z-[1000] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleQuickUpload}
            className="w-full max-w-lg bg-[var(--nexus-surface)] border border-[var(--nexus-border-strong)] rounded-2xl p-6 space-y-4 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--nexus-border)] pb-3.5">
              <div className="font-semibold text-sm text-[var(--nexus-text)] flex items-center gap-2">
                <FileUp className="w-4 h-4 text-[var(--nexus-accent)]" />
                {lang === 'ar'
                  ? 'رفع وربط بياناتك الخاصة (DEM · الأودية · طبقات GIS)'
                  : 'Upload & Bind Your Own DEM / Wadis / GIS Data'}
              </div>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="p-1 rounded-lg text-[var(--nexus-muted)] hover:text-[var(--nexus-text)] hover:bg-[var(--nexus-hover)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Data Type Preset */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setUploadPreset('dem');
                  setUploadCategory('terrain');
                }}
                className={`p-2 rounded border text-center ${
                  uploadPreset === 'dem'
                    ? 'bg-[var(--nexus-elevated)] border-[var(--nexus-accent)] text-white font-semibold'
                    : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-muted)]'
                }`}
              >
                <div>DEM / Elevation</div>
                <div className="text-[10px] text-[var(--nexus-muted)]">.tif · .tiff · .geojson</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadPreset('wadis');
                  setUploadCategory('hydrological');
                }}
                className={`p-2 rounded border text-center ${
                  uploadPreset === 'wadis'
                    ? 'bg-[var(--nexus-elevated)] border-[var(--nexus-teal)] text-white font-semibold'
                    : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-muted)]'
                }`}
              >
                <div>{lang === 'ar' ? 'الأودية والسيول' : 'Wadis & Drainage'}</div>
                <div className="text-[10px] text-[var(--nexus-muted)]">.zip (SHP) · .geojson · .kml</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadPreset('other');
                  setUploadCategory('coastal');
                }}
                className={`p-2 rounded border text-center ${
                  uploadPreset === 'other'
                    ? 'bg-[var(--nexus-elevated)] border-[var(--nexus-accent)] text-white font-semibold'
                    : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-muted)]'
                }`}
              >
                <div>{lang === 'ar' ? 'طبقة أخرى' : 'Other GIS Layer'}</div>
                <div className="text-[10px] text-[var(--nexus-muted)]">.geojson · .zip · .csv · .gpkg</div>
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[var(--nexus-text-soft)] mb-1">
                  {lang === 'ar' ? 'اختر الملف المكاني *' : 'Select Geospatial File *'}
                </label>
                <input
                  type="file"
                  required
                  accept=".geojson,.json,.zip,.csv,.kml,.tif,.tiff,.gpkg"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setUploadFile(f);
                    if (f && !uploadName) setUploadName(f.name.replace(/\.[^.]+$/, ''));
                  }}
                  className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)] file:me-3 file:py-1 file:px-3 file:rounded file:border-0 file:bg-[var(--nexus-elevated)] file:text-[var(--nexus-accent)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--nexus-muted)] mb-1">
                    {lang === 'ar' ? 'اسم الطبقة' : 'Layer Name'}
                  </label>
                  <input
                    value={uploadName}
                    onChange={(e) => setUploadName(e.target.value)}
                    placeholder={uploadPreset === 'dem' ? 'Red Sea DEM 30m' : 'Wadi Drainage Network'}
                    className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-1.5 text-[var(--nexus-text)]"
                  />
                </div>
                <div>
                  <label className="block text-[var(--nexus-muted)] mb-1">
                    {lang === 'ar' ? 'الفئة التحليلية' : 'MCDA Category'}
                  </label>
                  <select
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value as CriterionCategoryKey | 'reference')}
                    className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-1.5 text-[var(--nexus-text)]"
                  >
                    {CRITERION_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {lang === 'ar' ? c.label_ar : c.label_en}
                      </option>
                    ))}
                    <option value="reference">Reference Layer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--nexus-muted)] mb-1">
                    {lang === 'ar' ? 'مصدر البيانات' : 'Data Source'}
                  </label>
                  <input
                    value={uploadSource}
                    onChange={(e) => setUploadSource(e.target.value)}
                    placeholder="SRTM / ALOS / ArcGIS Hydro"
                    className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-1.5 text-[var(--nexus-text)]"
                  />
                </div>
                <div>
                  <label className="block text-[var(--nexus-muted)] mb-1">CRS</label>
                  <select
                    value={uploadCrs}
                    onChange={(e) => setUploadCrs(e.target.value)}
                    className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-1.5 text-[var(--nexus-text)] font-mono"
                  >
                    <option value="EPSG:4326">EPSG:4326 (WGS84)</option>
                    <option value="EPSG:32636">EPSG:32636 (UTM 36N)</option>
                    <option value="EPSG:32635">EPSG:32635 (UTM 35N)</option>
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2 bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoBind}
                  onChange={(e) => setAutoBind(e.target.checked)}
                  className="accent-[#22C55E] mt-0.5"
                />
                <div className="leading-relaxed">
                  <div className="text-[var(--nexus-text)] font-medium">
                    {lang === 'ar'
                      ? 'ربط تلقائي بالمواقع المرشحة ومحرك التحليل (MCDA)'
                      : 'Auto-Bind to Candidate Sites & MCDA Engine'}
                  </div>
                  <div className="text-[11px] text-[var(--nexus-muted)]">
                    {lang === 'ar'
                      ? 'يحسب تلقائياً المسافات الجيوديسية عن الأودية أو الارتفاع والانحدار من DEM ويربطها بمعايير الملاءمة فوراً.'
                      : 'Automatically computes geodesic Wadi distances or samples DEM elevation/slope onto candidate sites and links matching criteria.'}
                  </div>
                </div>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--nexus-border)]">
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="px-3.5 py-2 rounded border border-[var(--nexus-border)] text-[var(--nexus-text-soft)] hover:text-[var(--nexus-text)]"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={uploading || !uploadFile}
                className="px-4 py-2 rounded bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold hover:bg-[var(--nexus-accent-hover)] disabled:opacity-40"
              >
                {uploading
                  ? lang === 'ar'
                    ? 'جاري الرفع والربط...'
                    : 'Uploading & Binding...'
                  : lang === 'ar'
                    ? 'رفع وعرض على الخريطة'
                    : 'Upload & Render on Map'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
