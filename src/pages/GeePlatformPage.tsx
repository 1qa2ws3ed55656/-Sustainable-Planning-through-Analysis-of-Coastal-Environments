import {
  Check,
  Columns2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Globe2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Satellite,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { api } from '../lib/api.ts';
import { EGYPT_COASTAL_GOVERNORATES } from '../shared/governorates.ts';
import type {
  CandidateSite,
  Language,
  NavPageId,
  ProjectSettings,
} from '../shared/types.ts';

interface GeeAppDefinition {
  id: 'space-p1' | 'coastal-sustainable';
  code: string;
  url: string;
  title_en: string;
  title_ar: string;
  subtitle_en: string;
  subtitle_ar: string;
  accent: string;
  tags: string[];
}

export const USER_GEE_APPS: GeeAppDefinition[] = [
  {
    id: 'coastal-sustainable',
    code: 'GEE-APP-01',
    url: 'https://ee-yuosefibrahim032.projects.earthengine.app/view/sustainable-planning-through-analysis-of-coastal-environment',
    title_en: 'Sustainable Planning through Analysis of Coastal Environment',
    title_ar: 'التخطيط المستدام من خلال تحليل البيئات الساحلية (GEE App)',
    subtitle_en:
      'Interactive Google Earth Engine coastal planning app covering shoreline dynamics, spectral indices, and environmental suitability layers.',
    subtitle_ar:
      'تطبيق Google Earth Engine التفاعلي للتخطيط الساحلي المستدام، يغطي ديناميكيات خط الساحل والمؤشرات الطيفية وطبقات الملاءمة البيئية.',
    accent: '#E5B567',
    tags: ['Coastal Planning', 'GEE Interactive UI', 'Sentinel / Landsat', 'Scope Core App'],
  },
  {
    id: 'space-p1',
    code: 'GEE-APP-02',
    url: 'https://ee-yuosefibrahim032.projects.earthengine.app/view/s-p-a-c-e-p1',
    title_en: 'S P A C E - p1 Coastal Earth Observation App',
    title_ar: 'تطبيق S P A C E - p1 للتحليل الفضائي والمكاني الساحلي',
    subtitle_en:
      'Dedicated Earth Engine spatial analysis application (S P A C E - p1) for multi-temporal satellite monitoring and coastal assessment.',
    subtitle_ar:
      'تطبيق Google Earth Engine المتخصص (S P A C E - p1) للرصد الفضائي متعدد الفترات الزمنية والتقييم المكاني الساحلي.',
    accent: '#2DD4BF',
    tags: ['S P A C E - p1', 'Multi-Temporal EO', 'Cloud Compute', 'ee-yuosefibrahim032'],
  },
];

interface GeePlatformPageProps {
  lang: Language;
  settings: ProjectSettings;
  sites: CandidateSite[];
  onNavigate: (page: NavPageId) => void;
}

export function GeePlatformPage({
  lang,
  settings,
  sites,
  onNavigate,
}: GeePlatformPageProps) {
  const [selectedAppId, setSelectedAppId] = useState<GeeAppDefinition['id']>('coastal-sustainable');
  const [viewLayout, setViewLayout] = useState<'single' | 'split'>('single');
  const [expandedViewport, setExpandedViewport] = useState(false);
  const [reloadNonce, setReloadNonce] = useState<Record<string, number>>({
    'coastal-sustainable': 1,
    'space-p1': 1,
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bridgeGovId, setBridgeGovId] = useState(EGYPT_COASTAL_GOVERNORATES[0]?.id || 'gov-red-sea');
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const activeApp = useMemo(
    () => USER_GEE_APPS.find((app) => app.id === selectedAppId) || USER_GEE_APPS[0],
    [selectedAppId]
  );

  const bridgeGov = useMemo(
    () => EGYPT_COASTAL_GOVERNORATES.find((g) => g.id === bridgeGovId) || EGYPT_COASTAL_GOVERNORATES[0],
    [bridgeGovId]
  );

  const modeSitesCount = useMemo(
    () => sites.filter((s) => s.data_mode === settings.operating_mode).length,
    [sites, settings.operating_mode]
  );

  const roiSnippet = useMemo(() => {
    if (!bridgeGov) return '';
    const [minLng, minLat, maxLng, maxLat] = bridgeGov.bbox;
    return `// Scope GEE ROI Bridge — ${bridgeGov.name_en} (${bridgeGov.code})
var roi = ee.Geometry.Rectangle([${minLng}, ${minLat}, ${maxLng}, ${maxLat}]);
Map.centerObject(roi, 8);
Map.addLayer(roi, {color: 'E5B567'}, '${bridgeGov.name_en}');`;
  }, [bridgeGov]);

  const handleReload = (id: GeeAppDefinition['id']) => {
    setReloadNonce((prev) => ({ ...prev, [id]: (prev[id] || 1) + 1 }));
  };

  const handleCopyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyRoiSnippet = async () => {
    if (!roiSnippet) return;
    try {
      await navigator.clipboard.writeText(roiSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const frameHeightClass = expandedViewport
    ? 'h-[calc(100vh-140px)] min-h-[680px]'
    : viewLayout === 'split'
      ? 'h-[640px]'
      : 'h-[720px]';

  return (
    <div className="space-y-5">
      {/* Top Specialized GEE Studio Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[var(--nexus-accent)] uppercase tracking-wider">
            <Globe2 className="w-3.5 h-3.5" />
            <span>GOOGLE EARTH ENGINE LIVE APPS STUDIO · ee-yuosefibrahim032</span>
          </div>
          <h1 className="text-xl font-bold text-[var(--nexus-text)]">
            {lang === 'ar'
              ? 'منصة Google Earth Engine المتخصصة — التطبيقات السحابية المباشرة'
              : 'Dedicated Google Earth Engine (GEE) Live Apps Studio'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] max-w-3xl">
            {lang === 'ar'
              ? 'تشغيل واستعراض تطبيقات Google Earth Engine التفاعلية مباشرةً داخل مشروع Scope، مع وضع التركيز الفردي أو المقارنة المتزامنة جنباً إلى جنب وربط حدود المحافظات الساحلية.'
              : 'Run and inspect your live Google Earth Engine web applications directly inside Scope, with single-focus and split side-by-side modes plus coastal ROI geometry bridging.'}
          </p>
        </div>

        {/* Layout & Navigation Actions */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center p-0.5 rounded-xl bg-[var(--nexus-surface)] border border-[var(--nexus-border)]">
            <button
              type="button"
              onClick={() => setViewLayout('single')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                viewLayout === 'single'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'عرض تطبيق واحد' : 'Single Focus'}
            </button>
            <button
              type="button"
              onClick={() => setViewLayout('split')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                viewLayout === 'split'
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'عرض التطبيقين معاً' : 'Side-by-Side'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExpandedViewport((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--nexus-surface)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)] transition-colors"
          >
            {expandedViewport ? (
              <Minimize2 className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
            )}
            {expandedViewport
              ? lang === 'ar'
                ? 'الحجم القياسي'
                : 'Standard Height'
              : lang === 'ar'
                ? 'توسيع العرض'
                : 'Expand Viewport'}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('earth-observation')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-teal)] transition-colors"
          >
            <Satellite className="w-3.5 h-3.5 text-[var(--nexus-teal)]" />
            {lang === 'ar' ? 'مختبر المؤشرات الطيفية' : 'Spectral Lab'}
          </button>
        </div>
      </div>

      {/* App Selector Cards (2 Live GEE Apps) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {USER_GEE_APPS.map((app) => {
          const isSelected = viewLayout === 'single' && selectedAppId === app.id;
          return (
            <div
              key={app.id}
              className={`rounded-2xl border p-4 transition-all ${
                isSelected || viewLayout === 'split'
                  ? 'bg-[var(--nexus-surface)] border-[var(--nexus-accent)]/70 shadow-sm'
                  : 'bg-[var(--nexus-surface)] border-[var(--nexus-border)] hover:border-[var(--nexus-accent)]/50'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAppId(app.id);
                    if (viewLayout === 'split') setViewLayout('single');
                  }}
                  className="text-start min-w-0 flex-1 space-y-1"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="font-mono text-[10.5px] font-bold px-2 py-0.5 rounded-md border"
                      style={{
                        color: app.accent,
                        borderColor: `${app.accent}55`,
                        backgroundColor: `${app.accent}18`,
                      }}
                    >
                      {app.code}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-mono text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      GEE LIVE
                    </span>
                    {isSelected && (
                      <span className="text-[10.5px] font-semibold text-[var(--nexus-accent)]">
                        {lang === 'ar' ? '· مفتوح الآن' : '· Active'}
                      </span>
                    )}
                  </div>

                  <h2 className="text-sm font-bold text-[var(--nexus-text)] leading-snug">
                    {lang === 'ar' ? app.title_ar : app.title_en}
                  </h2>
                  <p className="text-[11.5px] text-[var(--nexus-muted)] leading-relaxed">
                    {lang === 'ar' ? app.subtitle_ar : app.subtitle_en}
                  </p>
                </button>

                {/* Per-App Quick Controls */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleReload(app.id)}
                    title={lang === 'ar' ? 'إعادة تحميل التطبيق' : 'Reload GEE App'}
                    className="p-2 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-muted)] hover:text-[var(--nexus-accent)] hover:border-[var(--nexus-accent)] transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(app.id, app.url)}
                    title={lang === 'ar' ? 'نسخ رابط التطبيق' : 'Copy GEE App URL'}
                    className="p-2 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-muted)] hover:text-[var(--nexus-accent)] hover:border-[var(--nexus-accent)] transition-colors"
                  >
                    {copiedId === app.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <a
                    href={app.url}
                    target="_blank"
                    rel="noreferrer"
                    title={lang === 'ar' ? 'فتح في نافذة مستقلة' : 'Open in new tab'}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[11px] font-medium text-[var(--nexus-text)] hover:border-[var(--nexus-accent)] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
                    <span className="hidden sm:inline">{lang === 'ar' ? 'فتح' : 'Open'}</span>
                  </a>
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-[var(--nexus-border)] flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono text-[var(--nexus-muted)]">
                <span className="truncate max-w-full" dir="ltr">
                  {app.url}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {app.tags.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded-md bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[10px]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Interactive GEE Viewport (Single Focus OR Dual Split Comparison) */}
      {viewLayout === 'single' ? (
        <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border-strong)] rounded-2xl overflow-hidden shadow-[var(--nexus-shadow)]">
          {/* Embedded Window Bar */}
          <div className="px-4 py-2.5 bg-[var(--nexus-elevated)] border-b border-[var(--nexus-border)] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: activeApp.accent }}
              />
              <span className="font-bold text-[var(--nexus-text)] truncate">
                {lang === 'ar' ? activeApp.title_ar : activeApp.title_en}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleReload(activeApp.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--nexus-surface)] border border-[var(--nexus-border)] text-[11px] text-[var(--nexus-text-soft)] hover:border-[var(--nexus-accent)]"
              >
                <RefreshCw className="w-3 h-3 text-[var(--nexus-accent)]" />
                {lang === 'ar' ? 'تحديث' : 'Reload'}
              </button>
              <a
                href={activeApp.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold text-[11px] hover:bg-[var(--nexus-accent-hover)]"
              >
                <ExternalLink className="w-3 h-3" />
                {lang === 'ar' ? 'فتح بملء الشاشة' : 'Full Tab'}
              </a>
            </div>
          </div>

          <div className={`w-full bg-[#090C12] ${frameHeightClass}`}>
            <iframe
              key={`${activeApp.id}-${reloadNonce[activeApp.id] || 1}`}
              src={activeApp.url}
              title={activeApp.title_en}
              className="w-full h-full border-0"
              loading="eager"
              referrerPolicy="no-referrer-when-downgrade"
              allow="geolocation; clipboard-read; clipboard-write; fullscreen"
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {USER_GEE_APPS.map((app) => (
            <div
              key={app.id}
              className="bg-[var(--nexus-surface)] border border-[var(--nexus-border-strong)] rounded-2xl overflow-hidden shadow-[var(--nexus-shadow)] flex flex-col"
            >
              <div className="px-3.5 py-2 bg-[var(--nexus-elevated)] border-b border-[var(--nexus-border)] flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: app.accent }}
                  />
                  <span className="font-bold text-[var(--nexus-text)] truncate">
                    {lang === 'ar' ? app.title_ar : app.title_en}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleReload(app.id)}
                    className="p-1.5 rounded-md bg-[var(--nexus-surface)] border border-[var(--nexus-border)] text-[var(--nexus-muted)] hover:text-[var(--nexus-accent)]"
                    title={lang === 'ar' ? 'تحديث' : 'Reload'}
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                  <a
                    href={app.url}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1.5 rounded-md bg-[var(--nexus-surface)] border border-[var(--nexus-border)] text-[var(--nexus-accent)] hover:border-[var(--nexus-accent)]"
                    title={lang === 'ar' ? 'فتح في نافذة جديدة' : 'Open in new tab'}
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              <div className={`w-full bg-[#090C12] ${frameHeightClass}`}>
                <iframe
                  key={`${app.id}-${reloadNonce[app.id] || 1}`}
                  src={app.url}
                  title={app.title_en}
                  className="w-full h-full border-0"
                  loading="eager"
                  referrerPolicy="no-referrer-when-downgrade"
                  allow="geolocation; clipboard-read; clipboard-write; fullscreen"
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Study Area ROI Bridge & Spatial Export Strip for GEE Workflows */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center text-xs">
        <div className="lg:col-span-5 space-y-1.5">
          <div className="font-bold text-[var(--nexus-text)] flex items-center gap-2">
            <Compass className="w-4 h-4 text-[var(--nexus-accent)]" />
            {lang === 'ar'
              ? 'جسر ربط مناطق الدراسة مع Google Earth Engine'
              : 'Study Area ROI Bridge for Google Earth Engine'}
          </div>
          <p className="text-[11px] text-[var(--nexus-muted)] leading-relaxed">
            {lang === 'ar'
              ? `اختر أي محافظة ساحلية لنسخ حدودها البرمجية (ee.Geometry) أو تنزيل ${modeSitesCount} موقع مرشح بصيغة GEE Script أو Shapefile أو GeoJSON لاستخدامها مباشرة في مشاريع Earth Engine.`
              : `Select any coastal governorate to copy its ee.Geometry bounds or export all ${modeSitesCount} candidate sites directly as a GEE FeatureCollection script, Shapefile, or GeoJSON.`}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <select
              value={bridgeGovId}
              onChange={(e) => setBridgeGovId(e.target.value)}
              className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2.5 py-1.5 text-[var(--nexus-text)] font-medium"
            >
              {EGYPT_COASTAL_GOVERNORATES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.code} · {lang === 'ar' ? g.name_ar : g.name_en}
                </option>
              ))}
            </select>
            <a
              href={api.getStudyAreaExportUrl('all', 'gee')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold hover:bg-[var(--nexus-accent-hover)]"
            >
              <Download className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'تصدير GEE.js' : 'Export GEE.js'}
            </a>
            <a
              href={api.getStudyAreaExportUrl('all', 'shapefile')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
            >
              <Download className="w-3.5 h-3.5 text-[var(--nexus-teal)]" />
              SHP
            </a>
            <button
              type="button"
              onClick={() => onNavigate('explorer')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
            >
              <Compass className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
              {lang === 'ar' ? 'مستكشف الخرائط' : 'GIS Explorer'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 bg-[#090C12] border border-[var(--nexus-border)] rounded-xl p-3 font-mono text-[11px] text-emerald-300 relative" dir="ltr">
          <button
            type="button"
            onClick={handleCopyRoiSnippet}
            className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white text-[10.5px]"
          >
            {copiedSnippet ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            {copiedSnippet ? 'Copied' : 'Copy ROI'}
          </button>
          <pre className="overflow-x-auto leading-relaxed pr-20">{roiSnippet}</pre>
        </div>
      </div>
    </div>
  );
}
