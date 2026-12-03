import {
  Activity,
  Calendar,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Flame,
  Globe2,
  Layers,
  Map as MapIcon,
  Radar,
  RefreshCw,
  Satellite,
  Sparkles,
  Thermometer,
  Wind,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { UsgsLandsatBand } from '../components/CoastalMap.tsx';
import {
  SpectralGeeMap,
  type RemoteSensingBasemapId,
  type RemoteSensingOverlayMode,
} from '../components/SpectralGeeMap.tsx';
import { api } from '../lib/api.ts';
import { EGYPT_COASTAL_GOVERNORATES } from '../shared/governorates.ts';
import type {
  CandidateSite,
  EarthObservationAnalysis,
  EgyptEoMatrixRow,
  Language,
  NavPageId,
  ProjectSettings,
} from '../shared/types.ts';

interface RemoteSensingGeePageProps {
  lang: Language;
  settings: ProjectSettings;
  sites: CandidateSite[];
  onNavigate?: (page: NavPageId) => void;
}

const GEE_COLLECTIONS = [
  { id: 'S2_SR', label: 'Sentinel-2 MSI (10m)', sub: 'COPERNICUS/S2_SR_HARMONIZED' },
  { id: 'S1_GRD', label: 'Sentinel-1 SAR (10m)', sub: 'COPERNICUS/S1_GRD' },
  { id: 'LC09_L2', label: 'USGS Landsat 8/9', sub: 'LANDSAT/LC09/C02/T1_L2' },
  { id: 'ESA_WORLDCOVER', label: 'ESA WorldCover 10m', sub: 'ESA/WorldCover/v200' },
  { id: 'S5P_EMISSIONS', label: 'Sentinel-5P Emissions', sub: 'COPERNICUS/S5P/OFFL/L3_NO2' },
  { id: 'ALOS_DEM', label: 'DEM & Slope', sub: 'NASA/NASADEM_HGT/001' },
];

interface WorkbenchLayerOption {
  id: RemoteSensingOverlayMode;
  group: 'spectral' | 'imagery' | 'emissions';
  code: string;
  label_en: string;
  label_ar: string;
  sub: string;
  accent: string;
}

const WORKBENCH_LAYERS: WorkbenchLayerOption[] = [
  { id: 'ndvi', group: 'spectral', code: 'NDVI', label_en: 'Vegetation Index', label_ar: 'مؤشر الغطاء النباتي', sub: 'Sentinel-2 · 10m', accent: '#22C55E' },
  { id: 'evi', group: 'spectral', code: 'EVI', label_en: 'Enhanced Vegetation', label_ar: 'الغطاء النباتي المحسّن', sub: 'S2 / Landsat 1985–2026', accent: '#16A34A' },
  { id: 'msavi2', group: 'spectral', code: 'MSAVI2', label_en: 'Arid Soil Veg', label_ar: 'نبات التربة الصحراوية', sub: 'Coastal Desert Index', accent: '#84CC16' },
  { id: 'st_lst', group: 'spectral', code: 'ST / LST', label_en: 'Surface Temp (ST_B10)', label_ar: 'حرارة السطح (مؤشر ST)', sub: 'USGS Landsat 5–9 · °C', accent: '#F97316' },
  { id: 'ndwi', group: 'spectral', code: 'NDWI', label_en: 'Water & Shoreline', label_ar: 'المياه وخط الشاطئ', sub: 'Sentinel-2 B3/B8', accent: '#0EA5E9' },
  { id: 'mndwi', group: 'spectral', code: 'MNDWI', label_en: 'Lagoons & Sabkha', label_ar: 'البحيرات والسبخات', sub: 'Sentinel-2 SWIR', accent: '#06B6D4' },
  { id: 'awei', group: 'spectral', code: 'AWEI', label_en: 'Shoreline Extraction', label_ar: 'استخلاص خط الساحل', sub: 'Automated Water Feyisa', accent: '#38BDF8' },
  { id: 'ndbi', group: 'spectral', code: 'NDBI', label_en: 'Built-Up & Resorts', label_ar: 'العمران والمنتجعات', sub: 'Sentinel-2 B11/B8', accent: '#F43F5E' },
  { id: 'ndsi_salinity', group: 'spectral', code: 'NDSI Salt', label_en: 'Salinity & Sabkha Risk', label_ar: 'الملوحة والسبخات الساحلية', sub: 'Geotechnical Risk', accent: '#E879F9' },
  { id: 'bsi', group: 'spectral', code: 'BSI', label_en: 'Bare Sand Terraces', label_ar: 'التربة الجرداء للتنمية', sub: 'Developable Plains', accent: '#E5B567' },
  { id: 'savi', group: 'spectral', code: 'SAVI', label_en: 'Soil-Adjusted Veg', label_ar: 'النبات المعدّل للتربة', sub: 'Arid Coast L=0.5', accent: '#A3E635' },
  { id: 'nbr', group: 'spectral', code: 'NBR', label_en: 'Surface Disturbance', label_ar: 'اضطراب السطح والمحاجر', sub: 'Landsat 5–9 / S2', accent: '#EF4444' },
  { id: 'living_atlas_lulc', group: 'imagery', code: 'ATLAS 10m', label_en: 'Esri Living Atlas LULC', label_ar: 'غطاء أرضي Living Atlas', sub: 'Annual 2017–2025 Live', accent: '#C084FC' },
  { id: 'hydro_sheds', group: 'imagery', code: 'HydroSHEDS', label_en: 'HydroSHEDS Wadis/Basins', label_ar: 'أودية وأحواض HydroSHEDS', sub: 'WWF Live Vectors', accent: '#00F5FF' },
  { id: 'usgs_landsat', group: 'imagery', code: 'USGS SAT', label_en: 'USGS Landsat Imagery', label_ar: 'مرئيات USGS Landsat', sub: '1985–2026 · 6 Bands', accent: '#22C55E' },
  { id: 'sar_vv', group: 'imagery', code: 'SAR VV', label_en: 'Sentinel-1 Radar', label_ar: 'رادار Sentinel-1 (VV)', sub: 'C-Band Roughness dB', accent: '#0EA5E9' },
  { id: 's2_true_color', group: 'imagery', code: 'S2 RGB', label_en: 'Sentinel-2 Cloudless', label_ar: 'مرئية Sentinel-2 10م', sub: 'Copernicus Cloudless', accent: '#2DD4BF' },
  { id: 'gibs_lst', group: 'imagery', code: 'GIBS LST', label_en: 'NASA Thermal Archive', label_ar: 'حراري NASA مؤرخ', sub: 'Daily Dated Tile', accent: '#FB923C' },
  { id: 'emissions_no2', group: 'emissions', code: 'NO₂', label_en: 'NO₂ Plume (S5P)', label_ar: 'انبعاثات NO₂ (S5P)', sub: 'TROPOMI µmol/m²', accent: '#F59E0B' },
  { id: 'emissions_pm25', group: 'emissions', code: 'PM₂.₅', label_en: 'PM₂.₅ & Dust (CAMS)', label_ar: 'جسيمات PM₂.₅ والغبار', sub: 'Copernicus CAMS', accent: '#14B8A6' },
  { id: 'aod_dust', group: 'emissions', code: 'AOD 550', label_en: 'Dust & Aerosol Clarity', label_ar: 'مؤشر الغبار AOD', sub: '550nm Optical Depth', accent: '#F97316' },
  { id: 'gibs_aerosol', group: 'emissions', code: 'AEROSOL', label_en: 'NASA Aerosol Plume', label_ar: 'سحب الهباء الجوي', sub: 'OMPS Dated Tile', accent: '#EC4899' },
];

const EPOCH_YEARS_1985_2026 = [
  '2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018', '2017',
  '2015', '2013', '2010', '2005', '2000', '1995', '1990', '1985',
];

const LIVING_ATLAS_LULC_YEARS = [
  '2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018', '2017',
];

export function RemoteSensingGeePage({
  lang,
  settings,
  sites,
  onNavigate,
}: RemoteSensingGeePageProps) {
  const modeSites = useMemo(
    () => sites.filter((s) => s.data_mode === settings.operating_mode),
    [sites, settings.operating_mode]
  );

  const [targetKind, setTargetKind] = useState<'governorate' | 'site'>('governorate');
  const [selectedGovId, setSelectedGovId] = useState('gov-red-sea');
  const [selectedSiteId, setSelectedSiteId] = useState(modeSites[0]?.id || '');

  const [startDate, setStartDate] = useState('1985-01-01');
  const [endDate, setEndDate] = useState('2026-12-31');
  const [cloudPct, setCloudPct] = useState(15);

  // Interactive Dedicated Map State
  const [activeOverlay, setActiveOverlay] = useState<RemoteSensingOverlayMode>('ndvi');
  const [basemap, setBasemap] = useState<RemoteSensingBasemapId>('esri_imagery');
  const [overlayOpacity, setOverlayOpacity] = useState(0.76);
  const [sentinelYear, setSentinelYear] = useState('2025');
  const [lulcYear, setLulcYear] = useState<string>('2025');
  const [usgsBand, setUsgsBand] = useState<UsgsLandsatBand>('natural');
  const [gibsDate, setGibsDate] = useState('2025-07-15');

  const [analysis, setAnalysis] = useState<EarthObservationAnalysis | null>(null);
  const [matrix, setMatrix] = useState<EgyptEoMatrixRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [matrixLoading, setMatrixLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Optional collapsible GEE Script Export Modal (not shown by default — analysis first!)
  const [showGeeModal, setShowGeeModal] = useState(false);
  const [geeLang, setGeeLang] = useState<'js' | 'python'>('js');
  const [selectedCollections, setSelectedCollections] = useState<string[]>(
    GEE_COLLECTIONS.map((c) => c.id)
  );
  const [customScript, setCustomScript] = useState<{ js: string; python: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Keep selectedSiteId valid when mode changes
  useEffect(() => {
    if (modeSites.length > 0 && !modeSites.some((s) => s.id === selectedSiteId)) {
      setSelectedSiteId(modeSites[0].id);
    }
  }, [modeSites, selectedSiteId]);

  const activeRoiPolygon = useMemo<GeoJSON.Feature<GeoJSON.Polygon> | null>(() => {
    if (targetKind === 'site') {
      return modeSites.find((s) => s.id === selectedSiteId)?.polygon || null;
    }
    return EGYPT_COASTAL_GOVERNORATES.find((g) => g.id === selectedGovId)?.polygon || null;
  }, [targetKind, selectedGovId, selectedSiteId, modeSites]);

  const runAnalysis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.analyzeEarthObservation(
        targetKind === 'site' && selectedSiteId
          ? { siteId: selectedSiteId, startDate, endDate, cloudPct }
          : { govId: selectedGovId, startDate, endDate, cloudPct }
      );
      setAnalysis(res);
      setCustomScript({ js: res.gee_js_script, python: res.gee_python_script });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Earth Observation analysis.');
    } finally {
      setLoading(false);
    }
  }, [targetKind, selectedGovId, selectedSiteId, startDate, endDate, cloudPct]);

  useEffect(() => {
    runAnalysis();
  }, [runAnalysis]);

  useEffect(() => {
    let active = true;
    setMatrixLoading(true);
    api
      .getEgyptEoMatrix()
      .then((res) => {
        if (active) setMatrix(res.rows);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setMatrixLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleToggleCollection = async (colId: string) => {
    const next = selectedCollections.includes(colId)
      ? selectedCollections.filter((c) => c !== colId)
      : [...selectedCollections, colId];
    if (next.length === 0) return;
    setSelectedCollections(next);
    if (analysis) {
      try {
        const res = await api.generateGeeScript({
          name: analysis.name_en,
          bbox: analysis.bbox,
          startDate,
          endDate,
          cloudPct,
          collections: next,
        });
        setCustomScript(res);
      } catch {
        // keep current
      }
    }
  };

  const activeCode =
    geeLang === 'js'
      ? customScript?.js || analysis?.gee_js_script || ''
      : customScript?.python || analysis?.gee_python_script || '';

  const handleCopyScript = async () => {
    if (!activeCode) return;
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadScript = () => {
    if (!activeCode || !analysis) return;
    const ext = geeLang === 'js' ? 'js' : 'py';
    const blob = new Blob([activeCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Scope_GEE_${analysis.target_id}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 800);
  };

  // Safe fallback for spectral_indices if reading cached/older payloads
  const sp = analysis?.spectral_indices || {
    ndvi: analysis?.sensors.sentinel2_msi.mean_ndvi ?? 0.08,
    savi: Number(((analysis?.sensors.sentinel2_msi.mean_ndvi ?? 0.08) * 1.15).toFixed(3)),
    msavi2: Number(((analysis?.sensors.sentinel2_msi.mean_ndvi ?? 0.08) * 1.09 + 0.02).toFixed(3)),
    evi: Number(((analysis?.sensors.sentinel2_msi.mean_ndvi ?? 0.08) * 0.92).toFixed(3)),
    ndwi: analysis?.sensors.sentinel2_msi.mean_ndwi ?? -0.1,
    mndwi: analysis?.sensors.sentinel2_msi.mean_mndwi ?? 0.22,
    awei: 0.04,
    ndbi: analysis?.sensors.sentinel2_msi.mean_ndbi ?? 0.16,
    bsi: 0.24,
    ndsi_salinity: 0.09,
    nbr: 0.21,
    st_b10_c: analysis?.sensors.usgs_landsat.mean_lst_c ?? 29.5,
    lst_min_c: Number(((analysis?.sensors.usgs_landsat.mean_lst_c ?? 29.5) - 8.2).toFixed(1)),
    lst_max_c: analysis?.sensors.usgs_landsat.summer_peak_lst_c ?? 39.2,
    albedo: analysis?.sensors.usgs_landsat.surface_albedo ?? 0.28,
    sar_vv_db: analysis?.sensors.sentinel1_sar.mean_vv_db ?? -11.2,
    sar_vh_db: analysis?.sensors.sentinel1_sar.mean_vh_db ?? -18.5,
    sar_rvi: 0.34,
    aod_550nm: analysis?.emissions.aod_550nm ?? 0.26,
    coastal_erosion_idx: 0.24,
  };

  return (
    <div className="space-y-6">
      {/* Page Header & Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <div className="text-[11px] font-mono text-[var(--nexus-accent)] uppercase tracking-wider">
            ESA WorldCover 10m · Sentinel-1/2 · USGS Landsat 8/9 (ST_B10) · Sentinel-5P CAMS · Interactive GEE Lab
          </div>
          <h1 className="text-xl font-bold text-[var(--nexus-text)] mt-1">
            {lang === 'ar'
              ? 'مختبر الاستشعار عن بُعد، المؤشرات الطيفية الكاملة والانبعاثات الجوية (GEE)'
              : 'Interactive Remote Sensing, Full Spectral Indices & Atmospheric Emissions Lab'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1 max-w-3xl">
            {lang === 'ar'
              ? 'خريطة استشعار عن بُعد مستقلة بالكامل لتشغيل وعرض المؤشرات الطيفية والحرارية (NDVI · ST/LST · NDWI · MNDWI · NDBI · SAVI · BSI · SAR VV) وخرائط الغطاء الأرضي 10م والانبعاثات الجوية (NO₂ · PM₂.₅ · SO₂ · O₃) مباشرةً بالتواريخ.'
              : 'Dedicated interactive Earth Observation map & analytics workbench — visually run and inspect NDVI, Landsat ST_B10 Surface Temperature, NDWI, MNDWI, NDBI, SAVI, BSI, Sentinel-1 SAR, 10m LULC, and live Sentinel-5P/CAMS emissions.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('gee-platform')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 font-semibold hover:bg-emerald-500/25 transition-colors"
            >
              <Globe2 className="w-3.5 h-3.5 text-emerald-400" />
              {lang === 'ar' ? 'فتح منصة GEE المباشرة (2 Apps)' : 'Open Live GEE Apps (2)'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowGeeModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)] transition-colors"
          >
            <Code2 className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
            {lang === 'ar' ? 'تصدير كود GEE (اختياري)' : 'GEE Script (Optional)'}
          </button>
          <a
            href={api.getStudyAreaExportUrl('all', 'shapefile')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold hover:bg-[var(--nexus-accent-hover)] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'تصدير Shapefile' : 'Shapefile'}
          </a>
          <a
            href={api.getStudyAreaExportUrl('all', 'kmz')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)] transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[var(--nexus-teal)]" />
            KMZ
          </a>
          <button
            type="button"
            onClick={runAnalysis}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[var(--nexus-accent)] ${loading ? 'animate-spin' : ''}`} />
            {lang === 'ar' ? 'تشغيل التحليل' : 'Run Analysis'}
          </button>
        </div>
      </div>

      {/* Interactive Target ROI, Acquisition Date & Cloud Mask Control Bar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-4 text-xs">
        <div className="md:col-span-2">
          <label className="block text-[var(--nexus-muted)] mb-1">
            {lang === 'ar' ? 'نطاق الدراسة' : 'Study Scope'}
          </label>
          <div className="grid grid-cols-2 bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setTargetKind('governorate')}
              className={`py-1.5 rounded-md transition-colors ${
                targetKind === 'governorate'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-muted)]'
              }`}
            >
              {lang === 'ar' ? 'محافظة' : 'Gov'}
            </button>
            <button
              type="button"
              onClick={() => setTargetKind('site')}
              className={`py-1.5 rounded-md transition-colors ${
                targetKind === 'site'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-muted)]'
              }`}
            >
              {lang === 'ar' ? 'موقع مرشح' : 'Site'}
            </button>
          </div>
        </div>

        <div className="md:col-span-3">
          <label className="block text-[var(--nexus-muted)] mb-1">
            {targetKind === 'governorate'
              ? lang === 'ar'
                ? 'المحافظة الساحلية (11 محافظة)'
                : 'Egyptian Coastal Governorate'
              : lang === 'ar'
                ? 'الموقع الساحلي المرشح'
                : 'Candidate Site'}
          </label>
          {targetKind === 'governorate' ? (
            <select
              value={selectedGovId}
              onChange={(e) => setSelectedGovId(e.target.value)}
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2.5 py-2 text-[var(--nexus-text)] font-medium"
            >
              {EGYPT_COASTAL_GOVERNORATES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.code} · {lang === 'ar' ? g.name_ar : g.name_en}
                </option>
              ))}
            </select>
          ) : (
            <select
              value={selectedSiteId}
              onChange={(e) => setSelectedSiteId(e.target.value)}
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2.5 py-2 text-[var(--nexus-text)] font-medium"
            >
              {modeSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.site_code} · {lang === 'ar' ? s.name_ar : s.name_en}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="md:col-span-3">
          <label className="block text-[var(--nexus-muted)] mb-1">
            {lang === 'ar' ? 'الفترة الزمنية للرصد الفضائي (1985–2026)' : 'Satellite Acquisition Window (1985–2026)'}
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              min="1985-01-01"
              max="2026-12-31"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2 py-1.5 text-[var(--nexus-text)] font-mono text-[11px]"
            />
            <input
              type="date"
              min="1985-01-01"
              max="2026-12-31"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2 py-1.5 text-[var(--nexus-text)] font-mono text-[11px]"
            />
          </div>
        </div>

        <div className="md:col-span-2">
          <label className="block text-[var(--nexus-muted)] mb-1">
            {lang === 'ar' ? 'تاريخ الرصد / الحقبة (1985–2026)' : 'Imagery Date / Epoch (1985–2026)'}
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={gibsDate}
              min="1985-01-01"
              max="2026-12-31"
              onChange={(e) => setGibsDate(e.target.value)}
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-1.5 py-1.5 text-[var(--nexus-text)] font-mono text-[10.5px]"
            />
            <select
              value={sentinelYear}
              onChange={(e) => setSentinelYear(e.target.value)}
              className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-1.5 py-1.5 text-[var(--nexus-text)] font-mono text-[10.5px]"
              title="Satellite Epoch (1985–2026)"
            >
              {EPOCH_YEARS_1985_2026.map((yr) => (
                <option key={yr} value={yr}>
                  {Number(yr) < 2015 ? `L5/7 ${yr}` : `S2 ${yr}`}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="md:col-span-2">
          <label className="block text-[var(--nexus-muted)] mb-1">
            {lang === 'ar' ? `السحب (${cloudPct}%) · Living Atlas` : `Cloud (${cloudPct}%) · Living Atlas`}
          </label>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={5}
              max={40}
              step={5}
              value={cloudPct}
              onChange={(e) => setCloudPct(Number(e.target.value))}
              className="flex-1 accent-[var(--nexus-accent)]"
            />
            <select
              value={lulcYear}
              onChange={(e) => setLulcYear(e.target.value)}
              className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-1.5 py-1 text-[var(--nexus-text)] font-mono text-[10.5px]"
              title="Esri Living Atlas 10m LULC Year (2017–2026)"
            >
              {LIVING_ATLAS_LULC_YEARS.map((yr) => (
                <option key={yr} value={yr}>
                  LULC {yr}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Connected Live Data Portals Strip — Directly Streams Data onto Map + Keeps External Portal Links */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
        <div
          className={`flex items-center justify-between gap-2 bg-[var(--nexus-surface)] border rounded-xl px-3.5 py-2.5 transition-colors ${
            activeOverlay === 'living_atlas_lulc'
              ? 'border-purple-400 bg-purple-500/10 shadow-sm'
              : 'border-[var(--nexus-border)] hover:border-purple-400/60'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveOverlay('living_atlas_lulc')}
            className="min-w-0 text-start flex-1"
          >
            <div className="font-semibold text-[var(--nexus-text)] truncate flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-purple-400 shrink-0" />
              {lang === 'ar' ? 'Esri Living Atlas — الغطاء الأرضي 10م' : 'Esri Living Atlas — 10m Land Cover'}
            </div>
            <div className="text-[10.5px] text-[var(--nexus-muted)] font-mono mt-0.5">
              {activeOverlay === 'living_atlas_lulc'
                ? lang === 'ar'
                  ? `✓ معروض حالياً على الخريطة (${lulcYear})`
                  : `✓ Active on Map (${lulcYear})`
                : lang === 'ar'
                  ? 'انقر لعرض طبقة Land Cover على الخريطة'
                  : 'Click to load 10m Land Cover on map'}
            </div>
          </button>
          <a
            href={`https://livingatlas.arcgis.com/landcoverexplorer/#mapCenter=${analysis?.lng?.toFixed(3) ?? '33.812'}%2C${analysis?.lat?.toFixed(3) ?? '27.258'}%2C10.00&mode=step&timeExtent=2017%2C2025&year=${Math.min(2025, Math.max(2017, Number(lulcYear) || 2025))}`}
            target="_blank"
            rel="noreferrer"
            title="Open Esri Living Atlas Portal"
            className="p-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-purple-400 hover:border-purple-400 shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div
          className={`flex items-center justify-between gap-2 bg-[var(--nexus-surface)] border rounded-xl px-3.5 py-2.5 transition-colors ${
            activeOverlay === 'hydro_sheds'
              ? 'border-cyan-400 bg-cyan-500/10 shadow-sm'
              : 'border-[var(--nexus-border)] hover:border-cyan-400/60'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveOverlay('hydro_sheds')}
            className="min-w-0 text-start flex-1"
          >
            <div className="font-semibold text-[var(--nexus-text)] truncate flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
              {lang === 'ar' ? 'WWF HydroSHEDS — أودية وأحواض مصر' : 'WWF HydroSHEDS — Live Wadis & Basins'}
            </div>
            <div className="text-[10.5px] text-[var(--nexus-muted)] font-mono mt-0.5">
              {activeOverlay === 'hydro_sheds'
                ? lang === 'ar'
                  ? '✓ شبكة أودية HydroRIVERS معروضة حياً'
                  : '✓ Live HydroRIVERS & HydroBASINS Active'
                : lang === 'ar'
                  ? 'انقر لعرض طبقة الأودية على الخريطة'
                  : 'Click to load HydroSHEDS wadis on map'}
            </div>
          </button>
          <a
            href="https://mapscaping.com/download_hydrosheds_data/"
            target="_blank"
            rel="noreferrer"
            title="Open HydroSHEDS Data Portal"
            className="p-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-cyan-400 hover:border-cyan-400 shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div
          className={`flex items-center justify-between gap-2 bg-[var(--nexus-surface)] border rounded-xl px-3.5 py-2.5 transition-colors ${
            activeOverlay === 'usgs_landsat'
              ? 'border-emerald-400 bg-emerald-500/10 shadow-sm'
              : 'border-[var(--nexus-border)] hover:border-emerald-400/60'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveOverlay('usgs_landsat')}
            className="min-w-0 text-start flex-1"
          >
            <div className="font-semibold text-[var(--nexus-text)] truncate flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              {lang === 'ar' ? 'USGS EarthExplorer — مرئيات لاندسات' : 'USGS EarthExplorer — Landsat Imagery'}
            </div>
            <div className="text-[10.5px] text-[var(--nexus-muted)] font-mono mt-0.5">
              {activeOverlay === 'usgs_landsat'
                ? lang === 'ar'
                  ? `✓ مرئية USGS معروضة (${sentinelYear} · ${usgsBand.toUpperCase()})`
                  : `✓ USGS Landsat Active (${sentinelYear} · ${usgsBand.toUpperCase()})`
                : lang === 'ar'
                  ? 'انقر لعرض مرئيات USGS على الخريطة (1985–2026)'
                  : 'Click to load USGS Landsat imagery (1985–2026)'}
            </div>
          </button>
          <a
            href="https://earthexplorer.usgs.gov/"
            target="_blank"
            rel="noreferrer"
            title="Open USGS EarthExplorer Portal"
            className="p-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-emerald-400 hover:border-emerald-400 shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* USGS Landsat Band Composite Bar when USGS Imagery is Active */}
      {activeOverlay === 'usgs_landsat' && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--nexus-surface)] border border-emerald-500/40 rounded-xl px-3.5 py-2 text-xs">
          <span className="font-semibold text-emerald-400">
            {lang === 'ar'
              ? `تركيب نطاقات مرئية USGS Landsat (${sentinelYear}):`
              : `USGS EarthExplorer Landsat Band Composite (${sentinelYear}):`}
          </span>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
            {(
              [
                ['natural', lang === 'ar' ? 'ألوان طبيعية (RGB)' : 'Natural Color'],
                ['cir', lang === 'ar' ? 'تحت الحمراء (CIR)' : 'Color Infrared'],
                ['geology', lang === 'ar' ? 'جيولوجيا وأودية' : 'Geology (SWIR)'],
                ['bathymetric', lang === 'ar' ? 'شعاب ومياه ضحلة' : 'Bathymetric'],
                ['swir', 'SWIR'],
                ['agriculture', lang === 'ar' ? 'زراعة' : 'Agriculture'],
              ] as Array<[UsgsLandsatBand, string]>
            ).map(([bId, bLbl]) => (
              <button
                key={bId}
                type="button"
                onClick={() => setUsgsBand(bId)}
                className={`px-2.5 py-1 rounded-lg border transition-colors ${
                  usgsBand === bId
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold'
                    : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-text-soft)] hover:border-emerald-400/60'
                }`}
              >
                {bLbl}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* ===================== DEDICATED INDEPENDENT REMOTE SENSING & EMISSIONS MAP WORKBENCH ===================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Left Interactive Analysis Layer Selector Workbench */}
        <div className="xl:col-span-4 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-4 flex flex-col justify-between space-y-3 max-h-[560px] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-[var(--nexus-border)] pb-2.5">
            <div className="flex items-center gap-2">
              <MapIcon className="w-4 h-4 text-[var(--nexus-accent)]" />
              <h2 className="text-xs font-bold text-[var(--nexus-text)]">
                {lang === 'ar'
                  ? 'تشغيل التحليلات الطيفية والانبعاثات على الخريطة'
                  : 'Run Spectral, Thermal & Emissions Layers on Map'}
              </h2>
            </div>
            <span className="text-[10px] font-mono text-[var(--nexus-teal)]">LIVE</span>
          </div>

          {/* Group 1: Full Spectral & Thermal (ST_B10) Indices */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--nexus-muted)] flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-[var(--nexus-accent)]" />
              {lang === 'ar' ? 'المؤشرات الطيفية والحرارية (Sentinel-2 & Landsat ST)' : 'Spectral & Thermal Indices (S2 & Landsat ST)'}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {WORKBENCH_LAYERS.filter((l) => l.group === 'spectral').map((item) => {
                const isActive = activeOverlay === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveOverlay(item.id)}
                    className={`text-start p-2 rounded-xl border transition-all ${
                      isActive
                        ? 'bg-[var(--nexus-accent)]/15 border-[var(--nexus-accent)] shadow-sm'
                        : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] hover:border-[var(--nexus-accent)]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="font-mono text-[11px] font-bold"
                        style={{ color: isActive ? 'var(--nexus-accent)' : item.accent }}
                      >
                        {item.code}
                      </span>
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.accent }} />
                    </div>
                    <div className="text-[11px] font-medium text-[var(--nexus-text)] truncate mt-0.5">
                      {lang === 'ar' ? item.label_ar : item.label_en}
                    </div>
                    <div className="text-[9.5px] text-[var(--nexus-muted)] truncate">{item.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Group 2: Radar, LULC & Dated Satellite Mosaics */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--nexus-muted)] flex items-center gap-1.5">
              <Satellite className="w-3 h-3 text-sky-400" />
              {lang === 'ar' ? 'الغطاء الأرضي والرادار والمرئيات المؤرخة' : 'LULC 10m, Sentinel-1 SAR & Dated Imagery'}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {WORKBENCH_LAYERS.filter((l) => l.group === 'imagery').map((item) => {
                const isActive = activeOverlay === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveOverlay(item.id)}
                    className={`text-start p-2 rounded-xl border transition-all ${
                      isActive
                        ? 'bg-[var(--nexus-accent)]/15 border-[var(--nexus-accent)] shadow-sm'
                        : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] hover:border-[var(--nexus-accent)]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="font-mono text-[11px] font-bold"
                        style={{ color: isActive ? 'var(--nexus-accent)' : item.accent }}
                      >
                        {item.code}
                      </span>
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.accent }} />
                    </div>
                    <div className="text-[11px] font-medium text-[var(--nexus-text)] truncate mt-0.5">
                      {lang === 'ar' ? item.label_ar : item.label_en}
                    </div>
                    <div className="text-[9.5px] text-[var(--nexus-muted)] truncate">{item.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Group 3: Atmospheric Emissions Plumes */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--nexus-muted)] flex items-center gap-1.5">
              <Wind className="w-3 h-3 text-[var(--nexus-teal)]" />
              {lang === 'ar' ? 'خرائط الانبعاثات الجوية والغبار (Sentinel-5P · CAMS)' : 'Atmospheric Emissions Plumes (S5P · CAMS)'}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {WORKBENCH_LAYERS.filter((l) => l.group === 'emissions').map((item) => {
                const isActive = activeOverlay === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveOverlay(item.id)}
                    className={`text-start p-2 rounded-xl border transition-all ${
                      isActive
                        ? 'bg-[var(--nexus-accent)]/15 border-[var(--nexus-accent)] shadow-sm'
                        : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] hover:border-[var(--nexus-accent)]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="font-mono text-[10.5px] font-bold"
                        style={{ color: isActive ? 'var(--nexus-accent)' : item.accent }}
                      >
                        {item.code}
                      </span>
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.accent }} />
                    </div>
                    <div className="text-[10px] font-medium text-[var(--nexus-text)] truncate mt-0.5">
                      {lang === 'ar' ? item.label_ar : item.label_en}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Dedicated Independent Remote Sensing Map */}
        <div className="xl:col-span-8">
          <SpectralGeeMap
            lang={lang}
            analysis={analysis}
            activeOverlay={activeOverlay}
            onChangeOverlay={setActiveOverlay}
            basemap={basemap}
            onChangeBasemap={setBasemap}
            sentinelYear={sentinelYear}
            lulcYear={lulcYear}
            usgsBand={usgsBand}
            gibsDate={gibsDate}
            opacity={overlayOpacity}
            onChangeOpacity={setOverlayOpacity}
            roiPolygon={activeRoiPolygon}
          />
        </div>
      </div>

      {analysis && (
        <>
          {/* ===================== FULL SPECTRAL INDICES & THERMAL (ST_B10) SCORECARD ===================== */}
          <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nexus-border)] pb-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[var(--nexus-accent)]" />
                <div>
                  <h2 className="text-sm font-bold text-[var(--nexus-text)]">
                    {lang === 'ar'
                      ? `المؤشرات الطيفية والحرارية والرادارية الكاملة — ${analysis.name_ar}`
                      : `Complete Spectral, Thermal (ST_B10) & SAR Indices — ${analysis.name_en}`}
                  </h2>
                  <p className="text-[11px] text-[var(--nexus-muted)]">
                    {lang === 'ar'
                      ? 'اضغط على أي مؤشر لعرض طبقته التحليلية مباشرةً على خريطة الاستشعار عن بُعد أعلاه.'
                      : 'Click any spectral index card to visualize its live continuous raster layer on the dedicated map above.'}
                  </p>
                </div>
              </div>
              <div className="font-mono text-xs text-[var(--nexus-accent)] font-bold">
                {lang === 'ar' ? 'درجة الملاءمة الفضائية:' : 'Composite EO Score:'}{' '}
                {analysis.composite_eo_suitability.toFixed(2)} / 5.0
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-3 font-mono tabular-nums text-xs">
              {(
                [
                  { id: 'ndvi', label: 'NDVI', ar: 'الغطاء النباتي', val: sp.ndvi.toFixed(3), sub: 'S2 (B8-B4)/(B8+B4)', color: '#22C55E' },
                  { id: 'evi', label: 'EVI', ar: 'النبات المحسّن', val: sp.evi.toFixed(3), sub: '2.5(NIR-R)/(NIR+6R-7.5B+1)', color: '#16A34A' },
                  { id: 'msavi2', label: 'MSAVI2', ar: 'نبات الصحراء الساحلية', val: sp.msavi2.toFixed(3), sub: 'Modified Soil-Adjusted', color: '#84CC16' },
                  { id: 'st_lst', label: 'ST_B10 / LST', ar: 'حرارة السطح (مؤشر ST)', val: `${sp.st_b10_c}°C`, sub: `${sp.lst_min_c}° – ${sp.lst_max_c}°C`, color: '#F97316' },
                  { id: 'ndwi', label: 'NDWI', ar: 'المياه والشاطئ', val: sp.ndwi.toFixed(3), sub: 'S2 (B3-B8)/(B3+B8)', color: '#0EA5E9' },
                  { id: 'mndwi', label: 'MNDWI', ar: 'السبخات والبحيرات', val: sp.mndwi.toFixed(3), sub: 'S2 (B3-B11)/(B3+B11)', color: '#06B6D4' },
                  { id: 'awei', label: 'AWEI', ar: 'استخلاص خط الساحل', val: sp.awei.toFixed(3), sub: `Erosion Idx ${sp.coastal_erosion_idx}`, color: '#38BDF8' },
                  { id: 'ndbi', label: 'NDBI', ar: 'الكثافة العمرانية', val: sp.ndbi.toFixed(3), sub: 'S2 (B11-B8)/(B11+B8)', color: '#F43F5E' },
                  { id: 'ndsi_salinity', label: 'NDSI Salt', ar: 'الملوحة والسبخات', val: sp.ndsi_salinity.toFixed(3), sub: 'Coastal Sabkha Risk', color: '#E879F9' },
                  { id: 'bsi', label: 'BSI', ar: 'المصاطب الرملية الجرداء', val: sp.bsi.toFixed(3), sub: 'Developable Bare Terrace', color: '#E5B567' },
                  { id: 'savi', label: 'SAVI', ar: 'النبات المعدّل للتربة', val: sp.savi.toFixed(3), sub: 'Soil-Adjusted L=0.5', color: '#A3E635' },
                  { id: 'nbr', label: 'NBR', ar: 'اضطراب السطح والمحاجر', val: sp.nbr.toFixed(3), sub: '(NIR-SWIR2)/(NIR+SWIR2)', color: '#EF4444' },
                  { id: 'sar_vv', label: 'SAR VV / VH', ar: 'رادار Sentinel-1', val: `${sp.sar_vv_db} dB`, sub: `VH ${sp.sar_vh_db} · RVI ${sp.sar_rvi}`, color: '#38BDF8' },
                  { id: 'emissions_no2', label: 'S5P NO₂', ar: 'عمود انبعاثات NO₂', val: `${analysis.emissions.s5p_no2_umol_m2}`, sub: `µmol/m² · Surf ${analysis.emissions.no2_ugm3}`, color: '#F59E0B' },
                  { id: 'emissions_pm25', label: 'AQI / PM₂.₅', ar: 'جودة الهواء والغبار', val: `AQI ${analysis.emissions.european_aqi}`, sub: `PM₂.₅ ${analysis.emissions.pm2_5_ugm3} µg/m³`, color: '#2DD4BF' },
                  { id: 'aod_dust', label: 'AOD 550nm', ar: 'مؤشر الغبار والهباء', val: `${sp.aod_550nm}`, sub: `Dust ${analysis.emissions.dust_ugm3} µg/m³`, color: '#FB923C' },
                ] as Array<{ id: RemoteSensingOverlayMode; label: string; ar: string; val: string; sub: string; color: string }>
              ).map((card) => {
                const selected = activeOverlay === card.id;
                return (
                  <button
                    key={card.label}
                    type="button"
                    onClick={() => setActiveOverlay(card.id)}
                    className={`text-start p-3 rounded-xl border transition-all ${
                      selected
                        ? 'bg-[var(--nexus-accent)]/12 border-[var(--nexus-accent)] ring-1 ring-[var(--nexus-accent)]/40'
                        : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] hover:border-[var(--nexus-accent)]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[var(--nexus-text)]">{card.label}</span>
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: card.color }} />
                    </div>
                    <div className="text-[10.5px] font-sans text-[var(--nexus-muted)] truncate mt-0.5">
                      {card.ar}
                    </div>
                    <div className="text-lg font-bold mt-1.5" style={{ color: card.color }}>
                      {card.val}
                    </div>
                    <div className="text-[9.5px] text-[var(--nexus-muted)] truncate mt-0.5">
                      {card.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ===================== 41-YEAR MULTI-DECADE CHANGE DETECTION CHART (1985–2026) ===================== */}
          {analysis.decadal_change_series && analysis.decadal_change_series.length > 0 && (
            <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nexus-border)] pb-3">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[var(--nexus-accent)]" />
                  <div>
                    <h2 className="text-sm font-bold text-[var(--nexus-text)]">
                      {lang === 'ar'
                        ? `التغير الزماني طويل المدى (1985–2026) — USGS Landsat 5/7/8/9 + Esri Living Atlas 10m`
                        : `41-Year Multi-Decade Change Analysis (1985–2026) — USGS EarthExplorer + Living Atlas 10m`}
                    </h2>
                    <p className="text-[11px] text-[var(--nexus-muted)]">
                      {lang === 'ar'
                        ? 'تتبع تطور حرارة السطح (ST °C)، التمدد العمراني (%)، وتغير خط الشاطئ بالمتر عبر 41 عاماً.'
                        : 'Tracks surface temperature (ST °C), coastal built-up expansion (%), and shoreline shift (m) across 41 years.'}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[10.5px] text-[var(--nexus-teal)]">
                  1985 → 2026 (12 Epochs)
                </span>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={analysis.decadal_change_series}
                    margin={{ top: 10, right: 16, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" />
                    <XAxis dataKey="year" tick={{ fill: '#94A3B8', fontSize: 10.5 }} />
                    <YAxis yAxisId="temp" tick={{ fill: '#F97316', fontSize: 10 }} domain={['auto', 'auto']} unit="°" />
                    <YAxis yAxisId="pct" orientation="right" tick={{ fill: '#38BDF8', fontSize: 10 }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--nexus-surface)',
                        border: '1px solid var(--nexus-border)',
                        color: 'var(--nexus-text)',
                        borderRadius: '10px',
                        fontSize: '11px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      yAxisId="pct"
                      dataKey="built_up_pct"
                      name={lang === 'ar' ? 'العمران والمنتجعات (%)' : 'Built-Up Share (%)'}
                      fill="#38BDF8"
                      fillOpacity={0.55}
                      radius={[4, 4, 0, 0]}
                    />
                    <Line
                      yAxisId="temp"
                      type="monotone"
                      dataKey="st_lst_c"
                      name={lang === 'ar' ? 'حرارة السطح ST (°C)' : 'Surface Temp ST (°C)'}
                      stroke="#F97316"
                      strokeWidth={2.5}
                      dot={{ r: 3.5 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* ===================== 12-MONTH NDVI & ST/LST THERMAL TREND + DATED SATELLITE SCENES ===================== */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Monthly Spectral & ST/LST Composed Chart */}
            <div className="xl:col-span-7 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--nexus-border)] pb-3">
                <div className="flex items-center gap-2">
                  <Thermometer className="w-4 h-4 text-amber-400" />
                  <h2 className="text-sm font-bold text-[var(--nexus-text)]">
                    {lang === 'ar'
                      ? 'السلسلة الزمنية الشهرية لحرارة السطح (ST/LST °C) ومؤشر الغطاء النباتي (NDVI)'
                      : '12-Month Surface Temperature (ST_B10 °C) vs Vegetation Index (NDVI) Trend'}
                  </h2>
                </div>
                <span className="font-mono text-[10px] text-[var(--nexus-muted)]">
                  Albedo {sp.albedo}
                </span>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={analysis.monthly_spectral_series || []}
                    margin={{ top: 10, right: 12, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" />
                    <XAxis
                      dataKey={lang === 'ar' ? 'month_ar' : 'month'}
                      tick={{ fill: '#94A3B8', fontSize: 10 }}
                    />
                    <YAxis
                      yAxisId="temp"
                      tick={{ fill: '#F97316', fontSize: 10 }}
                      domain={[12, 48]}
                      unit="°"
                    />
                    <YAxis
                      yAxisId="idx"
                      orientation="right"
                      tick={{ fill: '#22C55E', fontSize: 10 }}
                      domain={[-0.1, 0.6]}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--nexus-surface)',
                        border: '1px solid var(--nexus-border)',
                        color: 'var(--nexus-text)',
                        borderRadius: '10px',
                        fontSize: '11px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Area
                      yAxisId="temp"
                      type="monotone"
                      dataKey="st_lst_c"
                      name={lang === 'ar' ? 'حرارة السطح ST/LST (°C)' : 'Surface Temp ST_B10 (°C)'}
                      stroke="#F97316"
                      fill="#F97316"
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                    <Line
                      yAxisId="idx"
                      type="monotone"
                      dataKey="ndvi"
                      name="Sentinel-2 NDVI"
                      stroke="#22C55E"
                      strokeWidth={2.4}
                      dot={{ r: 3 }}
                    />
                    <Line
                      yAxisId="idx"
                      type="monotone"
                      dataKey="ndwi"
                      name="NDWI"
                      stroke="#0EA5E9"
                      strokeWidth={1.8}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Dated Satellite Acquisitions Catalog */}
            <div className="xl:col-span-5 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--nexus-border)] pb-3">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[var(--nexus-teal)]" />
                  <h2 className="text-sm font-bold text-[var(--nexus-text)]">
                    {lang === 'ar'
                      ? 'كتالوج المرئيات الفضائية المؤرخة (Sentinel · Landsat · WorldCover)'
                      : 'Dated Satellite Scene Acquisitions'}
                  </h2>
                </div>
                <span className="font-mono text-[10px] text-[var(--nexus-accent)]">
                  {(analysis.acquired_scenes || []).length} {lang === 'ar' ? 'مرئيات' : 'scenes'}
                </span>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto pe-1">
                {(analysis.acquired_scenes || []).map((sc) => (
                  <div
                    key={sc.id}
                    className="p-2.5 rounded-xl bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[var(--nexus-text)]">{sc.sensor}</span>
                      <span className="font-mono text-[10.5px] text-[var(--nexus-accent)] font-semibold">
                        {sc.date}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--nexus-text-soft)]">
                      {lang === 'ar' ? sc.product_ar : sc.product_en}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[var(--nexus-muted)] pt-0.5">
                      <span>{sc.resolution_m}m · {sc.band_info}</span>
                      <span>
                        {sc.cloud_pct === null
                          ? 'All-Weather'
                          : `${lang === 'ar' ? 'سحب' : 'Cloud'} ${sc.cloud_pct}%`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ===================== SECTION 1: LAND COVER (LULC 10m) & MULTI-SENSOR INTELLIGENCE ===================== */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--nexus-border)] pb-3">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[var(--nexus-accent)]" />
                  <h2 className="text-sm font-bold text-[var(--nexus-text)]">
                    {lang === 'ar'
                      ? 'توزيع الغطاء الأرضي واستخدامات الأراضي (LULC 10m)'
                      : 'Land Cover & Land Use Distribution (10m LULC)'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveOverlay('esa_lulc')}
                  className="text-[10.5px] font-mono text-[var(--nexus-accent)] hover:underline"
                >
                  {lang === 'ar' ? 'عرض على الخريطة ↑' : 'Show on Map ↑'}
                </button>
              </div>

              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analysis.land_cover}
                      dataKey="share_pct"
                      nameKey={lang === 'ar' ? 'name_ar' : 'name_en'}
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={88}
                      paddingAngle={2}
                    >
                      {analysis.land_cover.map((entry) => (
                        <Cell key={entry.code} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--nexus-surface)',
                        border: '1px solid var(--nexus-border)',
                        color: 'var(--nexus-text)',
                        borderRadius: '10px',
                        fontSize: '11px',
                      }}
                      formatter={(val) => [`${val ?? 0}%`, lang === 'ar' ? 'النسبة' : 'Share']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-1.5 text-xs">
                {analysis.land_cover.map((lc) => (
                  <div
                    key={lc.code}
                    className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: lc.color }}
                      />
                      <span className="truncate text-[var(--nexus-text)]">
                        {lang === 'ar' ? lc.name_ar : lc.name_en}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono tabular-nums shrink-0 text-[11px]">
                      <span className="text-[var(--nexus-muted)]">{lc.area_km2} km²</span>
                      <span className="text-[var(--nexus-text)] font-semibold w-10 text-end">
                        {lc.share_pct}%
                      </span>
                      <span className="text-[var(--nexus-accent)] w-8 text-end">
                        {lc.suitability_score.toFixed(1)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Multi-Sensor Satellite Intelligence Cards + Bar Chart */}
            <div className="xl:col-span-7 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--nexus-border)] pb-3">
                <div className="flex items-center gap-2">
                  <Satellite className="w-4 h-4 text-[var(--nexus-teal)]" />
                  <h2 className="text-sm font-bold text-[var(--nexus-text)]">
                    {lang === 'ar'
                      ? 'تحليلات المستشعرات الفضائية (Sentinel-1 SAR · Sentinel-2 MSI · USGS Landsat 8/9)'
                      : 'Multi-Sensor Satellite Intelligence (Sentinel-1 SAR · Sentinel-2 MSI · USGS Landsat 8/9)'}
                  </h2>
                </div>
                <span className="font-mono text-[10px] text-[var(--nexus-teal)]">
                  BBOX [{analysis.bbox.map((v) => v.toFixed(2)).join(', ')}]
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {/* Sentinel-2 MSI */}
                <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[var(--nexus-text)] flex items-center gap-1.5">
                      <Globe2 className="w-3.5 h-3.5 text-emerald-400" />
                      Sentinel-2 MSI
                    </span>
                    <span className="font-mono text-[10px] text-emerald-400">10m</span>
                  </div>
                  <div className="divide-y divide-[var(--nexus-border)] font-mono tabular-nums text-[11px]">
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">NDVI / SAVI</span>
                      <span className="text-emerald-400">{sp.ndvi} / {sp.savi}</span>
                    </div>
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">NDWI / MNDWI</span>
                      <span className="text-[var(--nexus-teal)]">{sp.ndwi} / {sp.mndwi}</span>
                    </div>
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">NDBI / BSI</span>
                      <span className="text-[var(--nexus-text)]">{sp.ndbi} / {sp.bsi}</span>
                    </div>
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">Water Clarity</span>
                      <span className="text-emerald-400">{analysis.sensors.sentinel2_msi.coastal_water_clarity_idx}%</span>
                    </div>
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">Cloud Cover</span>
                      <span className="text-[var(--nexus-text)]">{analysis.sensors.sentinel2_msi.cloud_cover_pct}%</span>
                    </div>
                  </div>
                </div>

                {/* Sentinel-1 SAR */}
                <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[var(--nexus-text)] flex items-center gap-1.5">
                      <Radar className="w-3.5 h-3.5 text-sky-400" />
                      Sentinel-1 SAR
                    </span>
                    <span className="font-mono text-[10px] text-sky-400">C-Band 10m</span>
                  </div>
                  <div className="divide-y divide-[var(--nexus-border)] font-mono tabular-nums text-[11px]">
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">VV Backscatter</span>
                      <span className="text-[var(--nexus-text)]">{analysis.sensors.sentinel1_sar.mean_vv_db} dB</span>
                    </div>
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">VH Backscatter</span>
                      <span className="text-[var(--nexus-text)]">{analysis.sensors.sentinel1_sar.mean_vh_db} dB</span>
                    </div>
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">VH/VV · RVI</span>
                      <span className="text-sky-400">{analysis.sensors.sentinel1_sar.vh_vv_ratio} · {sp.sar_rvi}</span>
                    </div>
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">Coherence</span>
                      <span className="text-emerald-400">
                        {(analysis.sensors.sentinel1_sar.shoreline_coherence * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                  <p className="text-[10.5px] text-[var(--nexus-muted)] leading-snug pt-1">
                    {lang === 'ar'
                      ? analysis.sensors.sentinel1_sar.surface_roughness_ar
                      : analysis.sensors.sentinel1_sar.surface_roughness_en}
                  </p>
                </div>

                {/* USGS Landsat 8/9 */}
                <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[var(--nexus-text)] flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5 text-amber-400" />
                      USGS Landsat 8/9
                    </span>
                    <span className="font-mono text-[10px] text-amber-400">ST_B10 · 30m</span>
                  </div>
                  <div className="divide-y divide-[var(--nexus-border)] font-mono tabular-nums text-[11px]">
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">Mean ST / LST</span>
                      <span className="text-amber-400">{sp.st_b10_c}°C</span>
                    </div>
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">Min / Peak LST</span>
                      <span className="text-rose-400">{sp.lst_min_c}° / {sp.lst_max_c}°C</span>
                    </div>
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">Surface Albedo</span>
                      <span className="text-[var(--nexus-text)]">{sp.albedo}</span>
                    </div>
                    <div className="py-1 flex justify-between">
                      <span className="text-[var(--nexus-muted)]">WRS-2 Path/Row</span>
                      <span className="text-[var(--nexus-accent)]">{analysis.sensors.usgs_landsat.wrs2_path_row}</span>
                    </div>
                  </div>
                  <p className="text-[10.5px] text-[var(--nexus-muted)] leading-snug pt-1">
                    {lang === 'ar'
                      ? analysis.sensors.usgs_landsat.thermal_stress_ar
                      : analysis.sensors.usgs_landsat.thermal_stress_en}
                  </p>
                </div>
              </div>

              {/* Multi-Criterion Earth Observation Suitability Bar Chart */}
              <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-4 space-y-2">
                <div className="text-xs font-semibold text-[var(--nexus-text)]">
                  {lang === 'ar'
                    ? 'مساهمة مؤشرات الاستشعار عن بُعد والانبعاثات في الملاءمة المكانية (مقياس 1–5)'
                    : 'Remote Sensing & Emissions Sub-Scores Contributing to Spatial Suitability (1–5)'}
                </div>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { label: lang === 'ar' ? 'الغطاء LULC' : 'WorldCover LULC', score: analysis.lulc_suitability_score },
                        { label: lang === 'ar' ? 'طيفي S2' : 'Sentinel-2 Spectral', score: analysis.sensors.sentinel2_msi.spectral_suitability_score },
                        { label: lang === 'ar' ? 'رادار S1' : 'Sentinel-1 SAR', score: analysis.sensors.sentinel1_sar.sar_suitability_score },
                        { label: lang === 'ar' ? 'حراري ST' : 'Landsat ST/LST', score: analysis.sensors.usgs_landsat.thermal_suitability_score },
                        { label: lang === 'ar' ? 'نقاء الهواء' : 'Air Quality S5P', score: analysis.emissions.clean_air_suitability_score },
                      ]}
                      margin={{ top: 8, right: 16, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" />
                      <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                      <YAxis domain={[0, 5]} tick={{ fill: '#94A3B8', fontSize: 10 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--nexus-surface)',
                          border: '1px solid var(--nexus-border)',
                          color: 'var(--nexus-text)',
                          borderRadius: '10px',
                          fontSize: '11px',
                        }}
                      />
                      <Bar dataKey="score" radius={[6, 6, 0, 0]} barSize={34}>
                        {['#E5B567', '#22C55E', '#38BDF8', '#F59E0B', '#2DD4BF'].map((c, idx) => (
                          <Cell key={idx} fill={c} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>

          {/* ===================== SECTION 2: ATMOSPHERIC EMISSIONS & AIR QUALITY ANALYTICS ===================== */}
          <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--nexus-border)] pb-3">
              <div className="flex items-center gap-2">
                <Wind className="w-4 h-4 text-[var(--nexus-teal)]" />
                <div>
                  <h2 className="text-sm font-bold text-[var(--nexus-text)]">
                    {lang === 'ar'
                      ? 'تحليلات الانبعاثات الجوية وجودة الهواء (Sentinel-5P TROPOMI · Copernicus CAMS)'
                      : 'Atmospheric Emissions & Air Quality Analytics (Sentinel-5P TROPOMI · Copernicus CAMS)'}
                  </h2>
                  <div className="text-[11px] text-[var(--nexus-muted)]">
                    {analysis.emissions.source} ·{' '}
                    {lang === 'ar' ? analysis.emissions.aqi_grade_ar : analysis.emissions.aqi_grade_en}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-xs">
                <button
                  type="button"
                  onClick={() => setActiveOverlay('emissions_no2')}
                  className="px-2.5 py-1 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-amber-400 hover:border-amber-400"
                >
                  {lang === 'ar' ? 'خريطة سحابة NO₂ ↑' : 'Map NO₂ Plume ↑'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveOverlay('emissions_pm25')}
                  className="px-2.5 py-1 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-teal)] hover:border-[var(--nexus-teal)]"
                >
                  {lang === 'ar' ? 'خريطة PM₂.₅ والغبار ↑' : 'Map PM₂.₅ Plume ↑'}
                </button>
                <span className="text-emerald-400 font-semibold">
                  {lang === 'ar' ? 'توافق السياحة الخضراء:' : 'Green Tourism:'}{' '}
                  {analysis.emissions.green_tourism_compliance_pct}%
                </span>
                <span className="text-[var(--nexus-accent)]">
                  CO₂e: {analysis.emissions.co2_intensity_t_km2_yr} t/km²/yr
                </span>
              </div>
            </div>

            {/* Pollutant Concentrations Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 font-mono tabular-nums text-xs">
              {[
                ['PM₂.₅', `${analysis.emissions.pm2_5_ugm3}`, 'µg/m³', '#2DD4BF'],
                ['PM₁₀', `${analysis.emissions.pm10_ugm3}`, 'µg/m³', '#38BDF8'],
                ['NO₂', `${analysis.emissions.no2_ugm3}`, 'µg/m³', '#F59E0B'],
                ['SO₂', `${analysis.emissions.so2_ugm3}`, 'µg/m³', '#F97316'],
                ['CO', `${analysis.emissions.co_ugm3}`, 'µg/m³', '#A78BFA'],
                ['O₃', `${analysis.emissions.o3_ugm3}`, 'µg/m³', '#22C55E'],
                ['Dust', `${analysis.emissions.dust_ugm3}`, 'µg/m³', '#E5B567'],
                ['S5P NO₂ Col', `${analysis.emissions.s5p_no2_umol_m2}`, 'µmol/m²', '#EC4899'],
              ].map(([k, val, unit, color]) => (
                <div
                  key={k}
                  className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3"
                >
                  <div className="text-[10px] text-[var(--nexus-muted)]">{k}</div>
                  <div className="text-base font-bold mt-0.5" style={{ color }}>
                    {val}
                  </div>
                  <div className="text-[10px] text-[var(--nexus-muted)]">{unit}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* 24-Hour Live CAMS Atmospheric Profile */}
              <div className="lg:col-span-7 bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-4 space-y-2">
                <div className="text-xs font-semibold text-[var(--nexus-text)]">
                  {lang === 'ar'
                    ? 'التغير الساعي المباشر لملوثات الهواء (PM₂.₅ · NO₂ · O₃)'
                    : 'Live Diurnal Atmospheric Emissions Curve (PM₂.₅ · NO₂ · O₃)'}
                </div>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={analysis.emissions.hourly_profile}
                      margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" />
                      <XAxis dataKey="hour" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                      <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--nexus-surface)',
                          border: '1px solid var(--nexus-border)',
                          color: 'var(--nexus-text)',
                          borderRadius: '10px',
                          fontSize: '11px',
                        }}
                      />
                      <Area type="monotone" dataKey="o3" name="O₃ (µg/m³)" stroke="#22C55E" fill="#22C55E" fillOpacity={0.14} />
                      <Area type="monotone" dataKey="pm2_5" name="PM₂.₅ (µg/m³)" stroke="#2DD4BF" fill="#2DD4BF" fillOpacity={0.22} />
                      <Area type="monotone" dataKey="no2" name="NO₂ (µg/m³)" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.22} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Sectoral Emissions Attribution */}
              <div className="lg:col-span-5 bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-4 space-y-3">
                <div className="text-xs font-semibold text-[var(--nexus-text)]">
                  {lang === 'ar'
                    ? 'تحليل مصادر الانبعاثات الجوية بالقطاع الساحلي'
                    : 'Coastal Emissions Sector Attribution'}
                </div>
                <div className="space-y-3">
                  {analysis.emissions.sector_breakdown.map((sec) => (
                    <div key={sec.sector_en} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[var(--nexus-text-soft)]">
                          {lang === 'ar' ? sec.sector_ar : sec.sector_en}
                        </span>
                        <span className="font-mono font-semibold text-[var(--nexus-text)] tabular-nums">
                          {sec.share_pct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--nexus-canvas)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${sec.share_pct}%`, backgroundColor: sec.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="pt-2 border-t border-[var(--nexus-border)] text-[11px] text-[var(--nexus-muted)] leading-relaxed">
                  {lang === 'ar'
                    ? `عمق الهباء الجوي (AOD 550nm): ${analysis.emissions.aod_550nm} — مؤشر مباشر لتقييم صفاء الأفق السياحي وكفاءة الطاقة الشمسية.`
                    : `Aerosol Optical Depth (AOD 550nm): ${analysis.emissions.aod_550nm} — informs coastal visibility & resort solar efficiency.`}
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ===================== ALL-EGYPT 11 COASTAL GOVERNORATES EO & EMISSIONS MATRIX ===================== */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--nexus-border)] pb-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--nexus-text)]">
              {lang === 'ar'
                ? 'مقارنة المحافظات الساحلية المصرية الـ 11 — الغطاء الأرضي والمؤشرات الطيفية والانبعاثات'
                : 'All-Egypt 11 Coastal Governorates — LULC, Spectral Indices & Atmospheric Emissions Matrix'}
            </h2>
            <p className="text-[11px] text-[var(--nexus-muted)]">
              {lang === 'ar'
                ? 'اضغط على أي محافظة لتحديث الخريطة المستقلة والتحليلات الطيفية فوراً.'
                : 'Click any governorate row to fly the dedicated Remote Sensing Map and recalculate all spectral & emissions analytics.'}
            </p>
          </div>
          {matrixLoading && (
            <span className="text-[11px] font-mono text-[var(--nexus-accent)]">
              {lang === 'ar' ? 'جاري التحديث...' : 'Syncing CAMS...'}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start border-collapse">
            <thead>
              <tr className="border-b border-[var(--nexus-border)] text-[10.5px] text-[var(--nexus-muted)] font-mono">
                <th className="py-2 px-2 text-start">{lang === 'ar' ? 'المحافظة' : 'Governorate'}</th>
                <th className="py-2 px-2 text-start">{lang === 'ar' ? 'الغطاء السائد' : 'Dominant LULC'}</th>
                <th className="py-2 px-2 text-end">Bare %</th>
                <th className="py-2 px-2 text-end">NDVI</th>
                <th className="py-2 px-2 text-end">ST/LST °C</th>
                <th className="py-2 px-2 text-end">SAR VV</th>
                <th className="py-2 px-2 text-end">AQI</th>
                <th className="py-2 px-2 text-end">PM₂.₅</th>
                <th className="py-2 px-2 text-end">NO₂</th>
                <th className="py-2 px-2 text-end">{lang === 'ar' ? 'الملاءمة' : 'EO Score'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nexus-border)] font-mono tabular-nums">
              {matrix.map((row) => {
                const isSelected = targetKind === 'governorate' && selectedGovId === row.governorate_id;
                return (
                  <tr
                    key={row.governorate_id}
                    onClick={() => {
                      setTargetKind('governorate');
                      setSelectedGovId(row.governorate_id);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[var(--nexus-accent)]/12' : 'hover:bg-[var(--nexus-elevated)]'
                    }`}
                  >
                    <td className="py-2 px-2 font-sans font-semibold text-[var(--nexus-text)]">
                      {lang === 'ar' ? row.name_ar : row.name_en}
                    </td>
                    <td className="py-2 px-2 font-sans text-[11px] text-[var(--nexus-text-soft)] max-w-[180px] truncate">
                      {lang === 'ar' ? row.dominant_lulc_ar : row.dominant_lulc_en}
                    </td>
                    <td className="py-2 px-2 text-end text-[var(--nexus-accent)]">{row.bare_developable_pct}%</td>
                    <td className="py-2 px-2 text-end text-emerald-400">{row.ndvi.toFixed(3)}</td>
                    <td className="py-2 px-2 text-end text-amber-400">{row.lst_c}°</td>
                    <td className="py-2 px-2 text-end text-sky-400">{row.sar_vv_db}</td>
                    <td className="py-2 px-2 text-end font-semibold text-[var(--nexus-text)]">{row.european_aqi}</td>
                    <td className="py-2 px-2 text-end text-[var(--nexus-teal)]">{row.pm2_5}</td>
                    <td className="py-2 px-2 text-end text-orange-400">{row.no2}</td>
                    <td className="py-2 px-2 text-end font-bold text-[var(--nexus-accent)]">
                      {row.composite_eo_score.toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ===================== OPTIONAL GEE SCRIPT EXPORT MODAL (SECONDARY / ON-DEMAND ONLY) ===================== */}
      {showGeeModal && analysis && (
        <div className="fixed inset-0 z-[1200] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--nexus-border)]">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-[var(--nexus-accent)]" />
                <h3 className="text-sm font-bold text-[var(--nexus-text)]">
                  {lang === 'ar'
                    ? `تصدير سكريبت Google Earth Engine — ${analysis.name_ar}`
                    : `Optional Google Earth Engine Script Export — ${analysis.name_en}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGeeModal(false)}
                className="p-1.5 rounded-lg text-[var(--nexus-muted)] hover:text-[var(--nexus-text)] hover:bg-[var(--nexus-elevated)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setGeeLang('js')}
                    className={`px-3 py-1 rounded-md font-mono text-[11px] ${
                      geeLang === 'js'
                        ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                        : 'text-[var(--nexus-muted)]'
                    }`}
                  >
                    GEE JavaScript
                  </button>
                  <button
                    type="button"
                    onClick={() => setGeeLang('python')}
                    className={`px-3 py-1 rounded-md font-mono text-[11px] ${
                      geeLang === 'python'
                        ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                        : 'text-[var(--nexus-muted)]'
                    }`}
                  >
                    Python (geemap)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyScript}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadScript}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {geeLang === 'js' ? '.js' : '.py'}
                  </button>
                  <a
                    href="https://code.earthengine.google.com/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-teal)] hover:border-[var(--nexus-teal)]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    GEE Code Editor
                  </a>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {GEE_COLLECTIONS.map((col) => {
                  const active = selectedCollections.includes(col.id);
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => handleToggleCollection(col.id)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono transition-colors ${
                        active
                          ? 'bg-[var(--nexus-accent)]/15 border-[var(--nexus-accent)] text-[var(--nexus-accent)]'
                          : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-muted)]'
                      }`}
                    >
                      {col.label}
                    </button>
                  );
                })}
              </div>

              <pre
                dir="ltr"
                className="bg-[#06090F] border border-[var(--nexus-border)] rounded-xl p-4 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-[380px] leading-relaxed"
              >
                {activeCode}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
