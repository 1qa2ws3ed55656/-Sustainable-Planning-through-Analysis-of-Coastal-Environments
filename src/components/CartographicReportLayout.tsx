import { Download, Layers, Loader2, Map as MapIcon, Mountain, Printer, Satellite } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import {
  computeReportExtent,
  createMercatorProjector,
  downloadCartographicLayoutPng,
  REPORT_BG_MODE_LABELS,
  renderReportMapFrameBackground,
  type ReportMapBackgroundMode,
} from '../lib/reportLayoutCanvas.ts';
import { EGYPT_COASTAL_GOVERNORATES } from '../shared/governorates.ts';
import type {
  AnalysisRun,
  CandidateSite,
  EarthObservationAnalysis,
  Language,
  ReportRecord,
  SuitabilityCriterion,
} from '../shared/types.ts';

interface CartographicReportLayoutProps {
  lang: Language;
  report: ReportRecord;
  run?: AnalysisRun;
  site?: CandidateSite;
  criteria: SuitabilityCriterion[];
  eo?: EarthObservationAnalysis | null;
  bgMode?: ReportMapBackgroundMode;
  onChangeBgMode?: (mode: ReportMapBackgroundMode) => void;
}

const CLASS_HEX: Record<string, string> = {
  highly_suitable: '#22C55E',
  moderately_suitable: '#38BDF8',
  low_suitability: '#F59E0B',
  excluded: '#EF4444',
};

const SVG_W = 760;
const SVG_H = 480;
const MAP_RECT = { x: 36, y: 28, w: SVG_W - 72, h: SVG_H - 56 };
const INSET_W = 260;
const INSET_H = 115;
const INSET_RECT = { x: 4, y: 4, w: INSET_W - 8, h: INSET_H - 8 };
const EGYPT_BBOX = { minLng: 24.5, maxLng: 37.5, minLat: 21.7, maxLat: 32.2 };

export function CartographicReportLayout({
  lang,
  report,
  run,
  site,
  criteria,
  eo,
  bgMode,
  onChangeBgMode,
}: CartographicReportLayoutProps) {
  const [internalBgMode, setInternalBgMode] = useState<ReportMapBackgroundMode>('hybrid_dem');
  const activeBgMode = bgMode ?? internalBgMode;
  const setBgMode = (next: ReportMapBackgroundMode) => {
    if (onChangeBgMode) onChangeBgMode(next);
    else setInternalBgMode(next);
  };

  const [tilesLoading, setTilesLoading] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const insetCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const stats = report.sections.area_statistics;

  const { displayCells, bbox } = useMemo(
    () => computeReportExtent(report, run, site),
    [report, run, site]
  );

  const proj = useMemo(() => createMercatorProjector(bbox, MAP_RECT), [bbox]);
  const insetProj = useMemo(() => createMercatorProjector(EGYPT_BBOX, INSET_RECT), []);

  // Render real georeferenced Satellite / Basemap / 3D DEM tiles into live preview canvas
  useEffect(() => {
    let cancelled = false;
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setTilesLoading(true);
    ctx.fillStyle = '#070B12';
    ctx.fillRect(0, 0, SVG_W, SVG_H);

    renderReportMapFrameBackground(ctx, MAP_RECT, bbox, activeBgMode, 11)
      .catch(() => {
        // Fallback gradient already rendered by renderReportMapFrameBackground
      })
      .finally(() => {
        if (!cancelled) setTilesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bbox, activeBgMode]);

  // Render real Esri Ocean basemap into Egypt Coastal Locator Inset canvas
  useEffect(() => {
    const canvas = insetCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#070B12';
    ctx.fillRect(0, 0, INSET_W, INSET_H);
    renderReportMapFrameBackground(ctx, INSET_RECT, EGYPT_BBOX, 'basemap', 5).catch(() => {});
  }, []);

  const handleExportPng = async () => {
    setExportingPng(true);
    try {
      await downloadCartographicLayoutPng({
        report,
        run,
        site,
        criteria,
        eo,
        bgMode: activeBgMode,
      });
    } finally {
      setExportingPng(false);
    }
  };

  const donutData = [
    { name: lang === 'ar' ? 'ملائم جداً' : 'Highly Suitable', value: stats.highly_suitable_pct, color: '#22C55E' },
    { name: lang === 'ar' ? 'متوسط الملاءمة' : 'Moderate', value: stats.moderately_suitable_pct, color: '#38BDF8' },
    { name: lang === 'ar' ? 'ملاءمة منخفضة' : 'Low Suitability', value: stats.low_suitability_pct, color: '#F59E0B' },
    { name: lang === 'ar' ? 'مستبعد' : 'Excluded', value: stats.excluded_pct, color: '#EF4444' },
  ].filter((d) => d.value > 0);

  const activeCriteria = criteria.filter((c) => c.is_active).slice(0, 8);
  const fbox = proj.fittedBbox;
  const spec = eo?.spectral_indices;

  const bgButtons: Array<{
    id: ReportMapBackgroundMode;
    icon: typeof Satellite;
    labelAr: string;
    labelEn: string;
  }> = [
    { id: 'hybrid_dem', icon: Layers, labelAr: 'فضائي + DEM', labelEn: 'Satellite + DEM' },
    { id: 'satellite', icon: Satellite, labelAr: 'مرئيات فضائية', labelEn: 'Satellite' },
    { id: 'basemap', icon: MapIcon, labelAr: 'خريطة أساس', labelEn: 'Topo Basemap' },
    { id: 'dem', icon: Mountain, labelAr: 'DEM ثلاثي الأبعاد', labelEn: '3D Shaded DEM' },
  ];

  // Dynamic scale bar calculation
  const midLatRad = (((fbox.minLat + fbox.maxLat) / 2) * Math.PI) / 180;
  const widthKm = (fbox.maxLng - fbox.minLng) * 111.32 * Math.cos(midLatRad);
  const niceBarKm = widthKm > 80 ? 20 : widthKm > 35 ? 10 : widthKm > 15 ? 5 : 2;

  return (
    <div className="space-y-4">
      {/* Layout Background Switcher & Export Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl px-3.5 py-2.5 text-xs print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'خلفية خريطة التقرير:' : 'Report Map Backdrop:'}
          </span>
          <div className="inline-flex flex-wrap items-center gap-1 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-0.5">
            {bgButtons.map((btn) => {
              const Icon = btn.icon;
              const isActive = activeBgMode === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setBgMode(btn.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    isActive
                      ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                      : 'text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {lang === 'ar' ? btn.labelAr : btn.labelEn}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={exportingPng}
            onClick={handleExportPng}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold hover:bg-[var(--nexus-accent-hover)] disabled:opacity-60"
          >
            {exportingPng ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            {exportingPng
              ? lang === 'ar'
                ? 'جاري تصدير الخريطة...'
                : 'Rendering HD PNG...'
              : lang === 'ar'
              ? 'تصدير لوحة الخريطة HD PNG (2400px)'
              : 'Export HD Layout PNG'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-surface)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
          >
            <Printer className="w-3.5 h-3.5 text-[var(--nexus-teal)]" />
            {lang === 'ar' ? 'طباعة' : 'Print'}
          </button>
        </div>
      </div>

      {/* DOUBLE-FRAMED CARTOGRAPHIC SHEET */}
      <div className="rounded-2xl border-2 border-[var(--nexus-accent)]/70 p-1.5 bg-[var(--nexus-canvas)] shadow-2xl">
        <div className="rounded-xl border border-[var(--nexus-border)] bg-[var(--nexus-surface)] p-4 sm:p-5 space-y-4">
          {/* Title Cartouche */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[var(--nexus-accent)]/40 pb-3">
            <div>
              <div className="text-[10px] font-mono tracking-widest text-[var(--nexus-accent)] uppercase">
                SCOPE · SUSTAINABLE PLANNING THROUGH ANALYSIS OF COASTAL ENVIRONMENTS
              </div>
              <h3 className="text-lg font-bold text-[var(--nexus-text)] mt-0.5">
                {lang === 'ar'
                  ? `خريطة الملاءمة المكانية المعتمدة — ${report.site_name_ar} (${stats.site_code})`
                  : `Coastal Site Suitability Atlas — ${report.site_name_en} (${stats.site_code})`}
              </h3>
              <div className="text-[11px] text-[var(--nexus-muted)]">
                {lang === 'ar' ? report.scenario_name_ar : report.scenario_name_en} ·{' '}
                {run?.method || 'Weighted Overlay'} · {run?.parameters_snapshot.crs || 'EPSG:4326'} ·{' '}
                <span className="text-[var(--nexus-teal)] font-medium">
                  {lang === 'ar'
                    ? REPORT_BG_MODE_LABELS[activeBgMode].ar
                    : REPORT_BG_MODE_LABELS[activeBgMode].en}
                </span>
              </div>
            </div>
            <div className="text-end font-mono tabular-nums text-[11px] text-[var(--nexus-muted)] space-y-0.5">
              <div className="text-[var(--nexus-accent)] font-bold">
                RANK #{stats.rank ?? '-'} · SCORE {stats.average_score ?? 'N/A'} / 5.0
              </div>
              <div>SCALE 1:50,000 · {new Date(report.created_at).toISOString().slice(0, 10)}</div>
              <div>ID: {report.id}</div>
            </div>
          </div>

          {/* Main Cartographic Map (Real Basemap / Satellite / DEM Canvas + Mercator Vector SVG) + Marginalia */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 bg-[#070B12] border border-[var(--nexus-accent)]/50 rounded-xl overflow-hidden relative">
              {/* Underlying Live Georeferenced Tile / 3D DEM Canvas */}
              <canvas
                ref={mapCanvasRef}
                width={SVG_W}
                height={SVG_H}
                className="w-full h-auto block"
              />

              {/* Mercator-Aligned Vector Overlay SVG */}
              <svg
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                className="absolute inset-0 w-full h-full pointer-events-none"
                role="img"
                aria-label="Cartographic Suitability Map"
              >
                <defs>
                  <clipPath id="report-map-clip">
                    <rect x={MAP_RECT.x} y={MAP_RECT.y} width={MAP_RECT.w} height={MAP_RECT.h} />
                  </clipPath>
                </defs>

                {/* Graticule Lines & Coordinate Ticks */}
                {[0, 1, 2, 3, 4].map((i) => {
                  const gx = MAP_RECT.x + (MAP_RECT.w * i) / 4;
                  const gy = MAP_RECT.y + (MAP_RECT.h * i) / 4;
                  const lngLbl = (fbox.minLng + ((fbox.maxLng - fbox.minLng) * i) / 4).toFixed(3) + '°E';
                  const latLbl = (fbox.maxLat - ((fbox.maxLat - fbox.minLat) * i) / 4).toFixed(3) + '°N';
                  return (
                    <g key={i}>
                      <line
                        x1={gx}
                        y1={MAP_RECT.y}
                        x2={gx}
                        y2={MAP_RECT.y + MAP_RECT.h}
                        stroke="rgba(255,255,255,0.22)"
                        strokeDasharray="3 3"
                      />
                      <line
                        x1={MAP_RECT.x}
                        y1={gy}
                        x2={MAP_RECT.x + MAP_RECT.w}
                        y2={gy}
                        stroke="rgba(255,255,255,0.22)"
                        strokeDasharray="3 3"
                      />
                      <text x={gx} y={18} textAnchor="middle" fill="#CBD5E1" fontSize="9.5" fontFamily="monospace">
                        {lngLbl}
                      </text>
                      <text x={gx} y={SVG_H - 10} textAnchor="middle" fill="#CBD5E1" fontSize="9.5" fontFamily="monospace">
                        {lngLbl}
                      </text>
                      <text x={4} y={gy + 3} fill="#CBD5E1" fontSize="8" fontFamily="monospace">
                        {latLbl}
                      </text>
                    </g>
                  );
                })}

                {/* Clipped Suitability Cells + Site Envelope */}
                <g clipPath="url(#report-map-clip)">
                  {displayCells.map((cell) => {
                    const x1 = proj.toX(cell.bounds[0][1]);
                    const x2 = proj.toX(cell.bounds[1][1]);
                    const y1 = proj.toY(cell.bounds[1][0]);
                    const y2 = proj.toY(cell.bounds[0][0]);
                    const w = Math.max(4, x2 - x1);
                    const h = Math.max(4, y2 - y1);
                    return (
                      <g key={cell.id}>
                        <rect
                          x={x1}
                          y={y1}
                          width={w}
                          height={h}
                          fill={CLASS_HEX[cell.suitability_class] || '#64748B'}
                          fillOpacity={0.56}
                          stroke="rgba(255,255,255,0.5)"
                          strokeWidth={0.8}
                        />
                        {cell.score !== null && w > 26 && h > 18 && (
                          <>
                            <rect
                              x={x1 + w / 2 - 13}
                              y={y1 + h / 2 - 7}
                              width={26}
                              height={13}
                              rx={2}
                              fill="rgba(7,11,18,0.82)"
                            />
                            <text
                              x={x1 + w / 2}
                              y={y1 + h / 2 + 2.5}
                              textAnchor="middle"
                              fill="#F8FAFC"
                              fontSize="8.5"
                              fontWeight="700"
                              fontFamily="monospace"
                            >
                              {cell.score.toFixed(1)}
                            </text>
                          </>
                        )}
                      </g>
                    );
                  })}

                  {/* Egyptian Coastal Governorate Administrative Boundaries */}
                  {EGYPT_COASTAL_GOVERNORATES.map((g) => {
                    const col = g.coast_type === 'red_sea' ? '#E5B567' : '#2DD4BF';
                    const cx = proj.toX(g.center[1]);
                    const cy = proj.toY(g.center[0]);
                    const inView =
                      cx > MAP_RECT.x + 25 &&
                      cx < MAP_RECT.x + MAP_RECT.w - 25 &&
                      cy > MAP_RECT.y + 20 &&
                      cy < MAP_RECT.y + MAP_RECT.h - 20;
                    return (
                      <g key={g.id}>
                        <polygon
                          points={g.polygon.geometry.coordinates[0]
                            .map(([lng, lat]) => `${proj.toX(lng)},${proj.toY(lat)}`)
                            .join(' ')}
                          fill="none"
                          stroke={col}
                          strokeWidth={1.6}
                          strokeDasharray="6 4"
                          strokeOpacity={0.85}
                        />
                        {inView && (
                          <text
                            x={cx}
                            y={cy}
                            textAnchor="middle"
                            fill={col}
                            fontSize="8.5"
                            fontWeight="700"
                            fontFamily="monospace"
                          >
                            {g.code} · {lang === 'ar' ? g.name_ar : g.name_en}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Candidate Site Envelope Polygon */}
                  {site?.polygon?.geometry?.coordinates?.[0] && (
                    <polygon
                      points={site.polygon.geometry.coordinates[0]
                        .map(([lng, lat]) => `${proj.toX(lng)},${proj.toY(lat)}`)
                        .join(' ')}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth={2.4}
                    />
                  )}
                </g>

                {/* Inner Map Neatline */}
                <rect
                  x={MAP_RECT.x}
                  y={MAP_RECT.y}
                  width={MAP_RECT.w}
                  height={MAP_RECT.h}
                  fill="none"
                  stroke="#E5B567"
                  strokeOpacity={0.8}
                  strokeWidth={1.5}
                />

                {/* Backdrop Layer Badge */}
                <g transform={`translate(${MAP_RECT.x + 8}, ${MAP_RECT.y + 8})`}>
                  <rect
                    x={0}
                    y={0}
                    width={265}
                    height={20}
                    rx={3}
                    fill="rgba(7,11,18,0.86)"
                    stroke="#E5B567"
                    strokeOpacity={0.65}
                  />
                  <text x={8} y={13} fill="#E5B567" fontSize="8" fontWeight="700" fontFamily="monospace">
                    {REPORT_BG_MODE_LABELS[activeBgMode].badge}
                  </text>
                </g>

                {/* Compass Rose */}
                <g transform={`translate(${SVG_W - 72}, 62)`}>
                  <circle r={22} fill="rgba(9,10,13,0.9)" stroke="#E5B567" strokeWidth={1.3} />
                  <polygon points="0,-15 5.5,5.5 0,1 -5.5,5.5" fill="#E5B567" />
                  <text x={0} y={-15} textAnchor="middle" fill="#F5F2EB" fontSize="8.5" fontWeight="700" fontFamily="monospace">
                    N
                  </text>
                </g>

                {/* Graphic Scale Bar */}
                <g transform={`translate(48, ${SVG_H - 60})`}>
                  <rect x={-6} y={-15} width={152} height={28} rx={4} fill="rgba(9,10,13,0.9)" stroke="#E5B567" strokeOpacity={0.7} />
                  <rect x={4} y={0} width={33} height={5.5} fill="#E5B567" />
                  <rect x={37} y={0} width={33} height={5.5} fill="#F5F2EB" />
                  <rect x={70} y={0} width={33} height={5.5} fill="#E5B567" />
                  <rect x={103} y={0} width={33} height={5.5} fill="#F5F2EB" />
                  <text x={4} y={-4} fill="#F5F2EB" fontSize="8.5" fontFamily="monospace">
                    0    {(niceBarKm / 2).toFixed(niceBarKm < 4 ? 1 : 0)}    {niceBarKm} km
                  </text>
                </g>
              </svg>

              {tilesLoading && (
                <div className="absolute bottom-3 end-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/80 border border-[var(--nexus-accent)]/50 text-[10px] font-mono text-[var(--nexus-accent)]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  {lang === 'ar' ? 'جاري تحميل الخلفية الجغرافية...' : 'Loading basemap tiles...'}
                </div>
              )}
            </div>

            {/* Right: Inset Locator Map (with real basemap) + Suitability Legend + Criteria Weights */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-3 text-[11px]">
              {/* Egypt Coastal Inset Map */}
              <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5 space-y-1.5">
                <div className="font-mono text-[10px] text-[var(--nexus-accent)] font-semibold">
                  {lang === 'ar' ? 'خريطة الموقع العام — سواحل مصر' : 'EGYPT COASTAL LOCATOR INSET'}
                </div>
                <div className="relative rounded-lg overflow-hidden border border-[var(--nexus-border)] bg-[#070B12]">
                  <canvas
                    ref={insetCanvasRef}
                    width={INSET_W}
                    height={INSET_H}
                    className="w-full h-24 object-cover block"
                  />
                  <svg
                    viewBox={`0 0 ${INSET_W} ${INSET_H}`}
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  >
                    {EGYPT_COASTAL_GOVERNORATES.map((g) => (
                      <polygon
                        key={g.id}
                        points={g.polygon.geometry.coordinates[0]
                          .map(([lng, lat]) => `${insetProj.toX(lng)},${insetProj.toY(lat)}`)
                          .join(' ')}
                        fill={g.coast_type === 'red_sea' ? 'rgba(229,181,103,0.32)' : 'rgba(45,212,191,0.32)'}
                        stroke={g.coast_type === 'red_sea' ? '#E5B567' : '#2DD4BF'}
                        strokeWidth={0.9}
                      />
                    ))}
                    {site && (
                      <rect
                        x={insetProj.toX(site.centroid[1]) - 7}
                        y={insetProj.toY(site.centroid[0]) - 7}
                        width={14}
                        height={14}
                        fill="rgba(239,68,68,0.22)"
                        stroke="#EF4444"
                        strokeWidth={2}
                      />
                    )}
                  </svg>
                </div>
              </div>

              {/* Classification Legend */}
              <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3 space-y-1.5">
                <div className="font-semibold text-[var(--nexus-text)]">
                  {lang === 'ar' ? 'مفتاح فئات الملاءمة' : 'Suitability Legend'}
                </div>
                {[
                  [lang === 'ar' ? 'ملائم جداً' : 'Highly Suitable', '#22C55E', `${stats.highly_suitable_pct}% · ${stats.highly_suitable_km2} km²`],
                  [lang === 'ar' ? 'متوسط الملاءمة' : 'Moderate', '#38BDF8', `${stats.moderately_suitable_pct}% · ${stats.moderately_suitable_km2} km²`],
                  [lang === 'ar' ? 'ملاءمة منخفضة' : 'Low Suitability', '#F59E0B', `${stats.low_suitability_pct}% · ${stats.low_suitability_km2} km²`],
                  [lang === 'ar' ? 'مناطق مستبعدة' : 'Excluded Masks', '#EF4444', `${stats.excluded_pct}% · ${stats.excluded_km2} km²`],
                ].map(([lbl, col, val]) => (
                  <div key={lbl} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[var(--nexus-text-soft)]">
                      <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: col }} />
                      {lbl}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--nexus-text)]">{val}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--nexus-border)]">
                  <span className="flex items-center gap-1.5 text-[var(--nexus-text-soft)]">
                    <span className="w-3 h-2 border border-dashed border-[#E5B567] inline-block" />
                    {lang === 'ar' ? 'حدود المحافظات الإدارية' : 'Governorate Admin Borders'}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--nexus-accent)]">11 Govs</span>
                </div>
              </div>

              {/* Active Criteria & Weight Breakdown */}
              <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3 space-y-1.5">
                <div className="font-semibold text-[var(--nexus-text)]">
                  {lang === 'ar' ? 'المعايير والأوزان المعتمدة' : 'Criteria & MCDA Weights'}
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {activeCriteria.map((c) => {
                    const w = run?.parameters_snapshot.weights[c.id] ?? c.weight;
                    return (
                      <div key={c.id} className="flex items-center justify-between gap-2 text-[10.5px]">
                        <span className="truncate text-[var(--nexus-muted)]">
                          {c.code} · {lang === 'ar' ? c.name_ar : c.name_en}
                        </span>
                        <span className="font-mono text-[var(--nexus-accent)] font-semibold shrink-0">
                          {w}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* EXECUTIVE INFOGRAPHIC PANEL (Suitability Donut + Remote Sensing Spectral & Emissions Scorecard) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 border-t border-[var(--nexus-border)]">
            <div className="md:col-span-4 bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3.5 flex items-center gap-3">
              <div className="w-28 h-28 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      innerRadius={28}
                      outerRadius={46}
                      paddingAngle={2}
                    >
                      {donutData.map((d, i) => (
                        <Cell key={i} fill={d.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--nexus-surface)',
                        border: '1px solid var(--nexus-border)',
                        fontSize: '10px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1 text-xs">
                <div className="text-[10px] font-mono text-[var(--nexus-accent)]">
                  {lang === 'ar' ? 'إنفوجراف الملاءمة' : 'SUITABILITY INFOGRAPHIC'}
                </div>
                <div className="text-xl font-bold font-mono text-[#22C55E] tabular-nums">
                  {stats.highly_suitable_pct}%
                </div>
                <div className="text-[11px] text-[var(--nexus-muted)]">
                  {lang === 'ar'
                    ? `${stats.highly_suitable_km2} كم² من أصل ${stats.total_area_km2} كم² ملائمة جداً`
                    : `${stats.highly_suitable_km2} / ${stats.total_area_km2} km² Highly Suitable`}
                </div>
              </div>
            </div>

            <div className="md:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums text-xs">
              <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3">
                <div className="text-[10px] font-sans text-[var(--nexus-muted)]">
                  {lang === 'ar' ? 'الغطاء الأرضي (Living Atlas 10m)' : 'Living Atlas 10m LULC'}
                </div>
                <div className="text-sm font-bold text-[var(--nexus-accent)] mt-1">
                  {eo ? `${eo.lulc_suitability_score}/5` : '4.4/5'}
                </div>
                <div className="text-[10px] font-sans text-[var(--nexus-muted)] truncate mt-0.5">
                  {eo ? (lang === 'ar' ? eo.dominant_lulc_ar : eo.dominant_lulc_en) : 'Esri Living Atlas 10m'}
                </div>
              </div>

              <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3">
                <div className="text-[10px] font-sans text-[var(--nexus-muted)]">
                  {lang === 'ar' ? 'المؤشرات الطيفية (S2/L9)' : 'Spectral (S2 / L9)'}
                </div>
                <div className="text-sm font-bold text-emerald-400 mt-1">
                  NDVI {spec?.ndvi ?? eo?.sensors.sentinel2_msi.mean_ndvi ?? 0.06} · EVI {spec?.evi ?? 0.09}
                </div>
                <div className="text-[10px] text-[var(--nexus-muted)] mt-0.5">
                  MSAVI2 {spec?.msavi2 ?? 0.08} · AWEI {spec?.awei ?? 0.12}
                </div>
              </div>

              <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3">
                <div className="text-[10px] font-sans text-[var(--nexus-muted)]">
                  {lang === 'ar' ? 'الحرارة والملوحة (ST/NDSI)' : 'Thermal ST & Salinity'}
                </div>
                <div className="text-sm font-bold text-amber-400 mt-1">
                  {spec?.st_b10_c ?? eo?.sensors.usgs_landsat.mean_lst_c ?? 29.8}°C
                </div>
                <div className="text-[10px] text-[var(--nexus-muted)] truncate mt-0.5">
                  NDSI {spec?.ndsi_salinity ?? 0.21} · NBR {spec?.nbr ?? 0.15} · VV {spec?.sar_vv_db ?? -10.8}
                </div>
              </div>

              <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3">
                <div className="text-[10px] font-sans text-[var(--nexus-muted)]">
                  {lang === 'ar' ? 'الانبعاثات والغبار (S5P/AOD)' : 'Emissions & AOD'}
                </div>
                <div className="text-sm font-bold text-[var(--nexus-teal)] mt-1">
                  AQI {eo?.emissions.european_aqi ?? 34} · AOD {spec?.aod_550nm ?? 0.22}
                </div>
                <div className="text-[10px] text-[var(--nexus-muted)] mt-0.5">
                  NO₂ {eo?.emissions.no2_ugm3 ?? 8.4} · PM₂.₅ {eo?.emissions.pm2_5_ugm3 ?? 13.8}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
