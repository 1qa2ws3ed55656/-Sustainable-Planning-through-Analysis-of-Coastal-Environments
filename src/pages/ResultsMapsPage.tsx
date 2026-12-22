import { Download, FileSpreadsheet, Image, Layers } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CoastalMap } from '../components/CoastalMap.tsx';
import {
  exportAnalysisToExcel,
  exportGeoPackageBundle,
  exportSuitabilityMapPng,
} from '../lib/exporters.ts';
import { t } from '../shared/i18n.ts';
import type {
  AnalysisRun,
  CandidateSite,
  ExclusionConstraint,
  Language,
  ProjectSettings,
  SpatialDataset,
  StudyRegion,
  SuitabilityCriterion,
} from '../shared/types.ts';

interface ResultsMapsPageProps {
  lang: Language;
  settings: ProjectSettings;
  regions: StudyRegion[];
  sites: CandidateSite[];
  constraints: ExclusionConstraint[];
  datasets: SpatialDataset[];
  criteria: SuitabilityCriterion[];
  runs: AnalysisRun[];
}

export function ResultsMapsPage({
  lang,
  settings,
  regions,
  sites,
  constraints,
  datasets,
  criteria,
  runs,
}: ResultsMapsPageProps) {
  const mode = settings.operating_mode;
  const modeRuns = runs.filter((r) => r.data_mode === mode);
  const [selectedRunId, setSelectedRunId] = useState(modeRuns[0]?.id || runs[0]?.id || '');
  const activeRun = modeRuns.find((r) => r.id === selectedRunId) || modeRuns[0] || null;

  useEffect(() => {
    if (!modeRuns.some((r) => r.id === selectedRunId)) {
      setSelectedRunId(modeRuns[0]?.id || '');
    }
  }, [mode, runs, selectedRunId, modeRuns]);
  const [flyTo, setFlyTo] = useState<{ center: [number, number]; zoom: number; nonce: number } | null>(null);

  const modeSites = sites.filter((s) => s.data_mode === mode);
  const modeConstraints = constraints.filter((c) => c.data_mode === mode);
  const modeDatasets = datasets.filter((d) => d.data_mode === mode);
  const [resultsBasemap, setResultsBasemap] = useState<'esri_hybrid' | 'esri_dark_gray' | 'esri_ocean' | 'esri_topo'>('esri_hybrid');
  const [showWadis, setShowWadis] = useState(true);
  const [showWatersheds, setShowWatersheds] = useState(true);
  const [showDem, setShowDem] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'النتائج وخرائط الملاءمة وتصدير البيانات المكانية' : 'Results, Suitability Maps & Geospatial Exports'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1">
            {lang === 'ar'
              ? 'استعراض خرائط الملاءمة المصنفة فوق خرائط Esri ArcGIS مع طبقات الأودية و DEM وتصدير GeoJSON و GeoTIFF (.tif) و GeoPackage وجداول Excel.'
              : 'Inspect classified spatial suitability surfaces over Esri ArcGIS basemaps with Wadi & DEM overlays, and export GeoJSON, EPSG:4326 GeoTIFF (.tif), GeoPackage, Excel, and PNG.'}
          </p>
        </div>

        <select
          value={activeRun?.id || ''}
          onChange={(e) => setSelectedRunId(e.target.value)}
          className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded px-3 py-2 text-xs text-[var(--nexus-text)]"
        >
          {modeRuns.map((r) => (
            <option key={r.id} value={r.id}>
              {r.id} · {lang === 'ar' ? r.scenario_name_ar : r.scenario_name_en} ({new Date(r.created_at).toLocaleDateString()})
            </option>
          ))}
          {modeRuns.length === 0 && <option value="">No runs available</option>}
        </select>
      </div>

      {activeRun ? (
        <>
          {/* Direct Export Action Bar + Quick Esri Basemap & Wadi/DEM Switch */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/runs/${encodeURIComponent(activeRun.id)}/export/geojson`}
                download
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
              >
                <Download className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
                {t('export_geojson', lang)}
              </a>
              <a
                href={`/api/runs/${encodeURIComponent(activeRun.id)}/export/geotiff`}
                download
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
              >
                <Layers className="w-3.5 h-3.5 text-[var(--nexus-teal)]" />
                {t('export_geotiff', lang)}
              </a>
              <button
                onClick={() => exportGeoPackageBundle(activeRun)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
              >
                <Download className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
                {t('export_geopackage', lang)}
              </button>
              <button
                onClick={() => exportAnalysisToExcel(activeRun, criteria)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[#22C55E]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#22C55E]" />
                {t('export_excel', lang)}
              </button>
              <button
                onClick={() => exportSuitabilityMapPng(activeRun, activeRun.scenario_name_en)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium hover:bg-[var(--nexus-accent-hover)]"
              >
                <Image className="w-3.5 h-3.5" />
                {t('export_map_png', lang)}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={resultsBasemap}
                onChange={(e) =>
                  setResultsBasemap(e.target.value as 'esri_hybrid' | 'esri_dark_gray' | 'esri_ocean' | 'esri_topo')
                }
                className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-1.5 text-[var(--nexus-text)]"
              >
                <option value="esri_hybrid">Esri Satellite Hybrid</option>
                <option value="esri_dark_gray">Esri Dark Gray GIS</option>
                <option value="esri_ocean">Esri Ocean Bathymetry</option>
                <option value="esri_topo">Esri World Topo</option>
              </select>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showWadis}
                  onChange={(e) => setShowWadis(e.target.checked)}
                  className="accent-[#22D3EE]"
                />
                <span>{lang === 'ar' ? 'الأودية' : 'Wadis'}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showWatersheds}
                  onChange={(e) => setShowWatersheds(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>{lang === 'ar' ? 'الأحواض D8' : 'Watersheds'}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDem}
                  onChange={(e) => setShowDem(e.target.checked)}
                  className="accent-[#22C55E]"
                />
                <span>DEM 12.5m</span>
              </label>
            </div>
          </div>

          {/* Interactive Result Map + Ranked Quick Zoom */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-8 border border-[var(--nexus-border)] rounded-lg overflow-hidden h-[500px]">
              <CoastalMap
                lang={lang}
                regions={regions}
                sites={modeSites}
                constraints={modeConstraints}
                datasets={modeDatasets}
                activeRun={activeRun}
                basemap={resultsBasemap}
                visibility={{
                  regions: true,
                  sites: true,
                  suitabilityGrid: true,
                  constraints: true,
                  demLayer: showDem,
                  wadisLayer: showWadis,
                  watershedsLayer: showWatersheds,
                  climateLayer: false,
                  uploadedDatasets: false,
                }}
                opacities={{
                  suitabilityGrid: 0.72,
                  constraints: 0.65,
                  sites: 0.9,
                  demLayer: 0.35,
                  wadisLayer: 0.92,
                  watershedsLayer: 0.38,
                }}
                toolMode="identify"
                classFilter="all"
                minScoreFilter={1}
                flyToTarget={flyTo}
                heightClass="h-full"
              />
            </div>

            <div className="xl:col-span-4 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-4 space-y-4 overflow-y-auto max-h-[500px] text-xs">
              <div>
                <div className="font-semibold text-sm text-[var(--nexus-text)]">
                  {lang === 'ar' ? 'تصنيف المساحات والترتيب' : 'Suitability Classes & Site Zoom'}
                </div>
                <div className="text-[var(--nexus-muted)] font-mono text-[11px] mt-0.5">
                  {activeRun.total_cells} cells · {activeRun.total_study_area_km2} km²
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                  <div className="text-[#22C55E] text-[10px]">Highly Suitable</div>
                  <div className="text-base font-semibold text-[var(--nexus-text)]">{activeRun.class_summary.highly_suitable_pct}%</div>
                  <div className="text-[var(--nexus-muted)] text-[10px]">{activeRun.class_summary.highly_suitable_km2} km²</div>
                </div>
                <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                  <div className="text-[var(--nexus-accent)] text-[10px]">Moderately Suitable</div>
                  <div className="text-base font-semibold text-[var(--nexus-text)]">{activeRun.class_summary.moderately_suitable_pct}%</div>
                  <div className="text-[var(--nexus-muted)] text-[10px]">{activeRun.class_summary.moderately_suitable_km2} km²</div>
                </div>
                <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                  <div className="text-[#F59E0B] text-[10px]">Low Suitability</div>
                  <div className="text-base font-semibold text-[var(--nexus-text)]">{activeRun.class_summary.low_suitability_pct}%</div>
                  <div className="text-[var(--nexus-muted)] text-[10px]">{activeRun.class_summary.low_suitability_km2} km²</div>
                </div>
                <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                  <div className="text-[#EF4444] text-[10px]">Excluded Areas</div>
                  <div className="text-base font-semibold text-[var(--nexus-text)]">{activeRun.class_summary.excluded_pct}%</div>
                  <div className="text-[var(--nexus-muted)] text-[10px]">{activeRun.class_summary.excluded_km2} km²</div>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[var(--nexus-border)]">
                <div className="text-[var(--nexus-text-soft)] font-medium">Click Site to Zoom Satellite Raster</div>
                {activeRun.site_results.map((sr) => {
                  const siteObj = modeSites.find((s) => s.id === sr.site_id);
                  return (
                    <button
                      key={sr.site_id}
                      onClick={() => {
                        if (siteObj) setFlyTo({ center: siteObj.centroid, zoom: 13, nonce: Date.now() });
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-[var(--nexus-accent)] text-start"
                    >
                      <div className="min-w-0">
                        <div className="text-[var(--nexus-text)] font-medium truncate">
                          <span className="font-mono text-[var(--nexus-accent)] me-1.5">#{sr.rank ?? '-'}</span>
                          {lang === 'ar' ? sr.site_name_ar : sr.site_name_en}
                        </div>
                        <div className="text-[10px] text-[var(--nexus-muted)] font-mono">
                          High: {sr.highly_suitable_pct}% · Excl: {sr.excluded_pct}%
                        </div>
                      </div>
                      <span className="font-mono font-semibold text-[#22C55E] ms-2">
                        {sr.average_score?.toFixed(2) ?? 'N/A'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-10 text-center text-sm text-[var(--nexus-muted)]">
          No analysis runs found in {mode} mode. Run Suitability Analysis first to generate spatial maps and exports.
        </div>
      )}
    </div>
  );
}
