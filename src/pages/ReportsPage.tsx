import { AlertTriangle, Download, FileSpreadsheet, FileText, Globe2, Layers, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CartographicReportLayout } from '../components/CartographicReportLayout.tsx';
import { api } from '../lib/api.ts';
import { exportAnalysisToExcel, exportReportToPdf } from '../lib/exporters.ts';
import type { ReportMapBackgroundMode } from '../lib/reportLayoutCanvas.ts';
import { t } from '../shared/i18n.ts';
import type {
  AnalysisRun,
  CandidateSite,
  EarthObservationAnalysis,
  Language,
  ProjectSettings,
  ReportRecord,
  SuitabilityCriterion,
} from '../shared/types.ts';

interface ReportsPageProps {
  lang: Language;
  settings: ProjectSettings;
  sites: CandidateSite[];
  runs: AnalysisRun[];
  criteria: SuitabilityCriterion[];
  reports: ReportRecord[];
  onRefresh: () => Promise<void>;
}

export function ReportsPage({
  lang,
  settings,
  sites,
  runs,
  criteria,
  reports,
  onRefresh,
}: ReportsPageProps) {
  const mode = settings.operating_mode;
  const modeRuns = runs.filter((r) => r.data_mode === mode);
  const modeSites = sites.filter((s) => s.data_mode === mode);

  const [selectedRunId, setSelectedRunId] = useState(modeRuns[0]?.id || runs[0]?.id || '');
  const [selectedSiteId, setSelectedSiteId] = useState(modeSites[0]?.id || '');
  const [generating, setGenerating] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [reportMapBgMode, setReportMapBgMode] = useState<ReportMapBackgroundMode>('hybrid_dem');
  const [activeReport, setActiveReport] = useState<ReportRecord | null>(reports[0] || null);
  const [eoReport, setEoReport] = useState<EarthObservationAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!modeRuns.some((r) => r.id === selectedRunId)) {
      setSelectedRunId(modeRuns[0]?.id || '');
    }
    if (!modeSites.some((s) => s.id === selectedSiteId)) {
      setSelectedSiteId(modeSites[0]?.id || '');
    }
  }, [mode, runs, sites]);

  // Fetch live Earth Observation (ESA WorldCover LULC, Sentinel-1/2, USGS Landsat 8/9, CAMS/S5P Emissions) for active report site
  useEffect(() => {
    if (!activeReport?.site_id) {
      setEoReport(null);
      return;
    }
    let active = true;
    api
      .analyzeEarthObservation({ siteId: activeReport.site_id })
      .then((res) => {
        if (active) setEoReport(res);
      })
      .catch(() => {
        if (active) setEoReport(null);
      });
    return () => {
      active = false;
    };
  }, [activeReport?.site_id]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const rpt = await api.generateReport(selectedRunId, selectedSiteId);
      setActiveReport(rpt);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate report.');
    } finally {
      setGenerating(false);
    }
  };

  const activeRun = runs.find((r) => r.id === (activeReport?.analysis_run_id || selectedRunId));
  const activeSite = sites.find((s) => s.id === activeReport?.site_id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'توليد تقارير نظم المعلومات الجغرافية الآلية (17 قسماً)' : 'Automated 17-Section GIS Analytical Reports'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1">
            {lang === 'ar'
              ? 'إنشاء تقارير علمية شاملة لكل موقع مرشح تشمل المنهجية، مصادر البيانات، إحصاءات المساحات، المخاطر الساحلية، والتوصيات مع التصدير إلى PDF و Excel.'
              : 'Generate comprehensive scientific suitability reports per candidate site with full provenance, statistical breakdowns, risk evaluations, disclaimer, and PDF/Excel export.'}
          </p>
        </div>
      </div>

      {/* Report Generator Controls */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-4 flex flex-wrap items-end gap-3 text-xs">
        <div className="flex-1 min-w-[220px]">
          <label className="block text-[var(--nexus-muted)] mb-1">Analysis Run</label>
          <select
            value={selectedRunId}
            onChange={(e) => setSelectedRunId(e.target.value)}
            className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
          >
            {modeRuns.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id} · {lang === 'ar' ? r.scenario_name_ar : r.scenario_name_en}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 min-w-[220px]">
          <label className="block text-[var(--nexus-muted)] mb-1">Candidate Site</label>
          <select
            value={selectedSiteId}
            onChange={(e) => setSelectedSiteId(e.target.value)}
            className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
          >
            {modeSites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.site_code} · {lang === 'ar' ? s.name_ar : s.name_en}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={handleGenerate}
          disabled={generating || !selectedRunId || !selectedSiteId}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium hover:bg-[var(--nexus-accent-hover)] disabled:opacity-40"
        >
          <FileText className="w-4 h-4" />
          {generating ? 'Generating...' : lang === 'ar' ? 'توليد تقرير الموقع' : 'Generate Site Report'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded bg-red-950/60 border border-red-700 text-xs text-red-200">{error}</div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Saved Reports Archive */}
        <div className="xl:col-span-4 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-4 space-y-3 text-xs">
          <div className="font-semibold text-sm text-[var(--nexus-text)] border-b border-[var(--nexus-border)] pb-2">
            {lang === 'ar' ? 'أرشيف التقارير المحفوظة' : 'Generated Report Archive'} ({reports.length})
          </div>
          <div className="space-y-2 max-h-[620px] overflow-y-auto">
            {reports.map((rpt) => (
              <button
                key={rpt.id}
                onClick={() => setActiveReport(rpt)}
                className={`w-full text-start p-3 rounded border transition-colors ${
                  activeReport?.id === rpt.id
                    ? 'bg-[var(--nexus-elevated)] border-[var(--nexus-accent)]'
                    : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] hover:border-[var(--nexus-border)]'
                }`}
              >
                <div className="font-medium text-[var(--nexus-text)]">
                  {lang === 'ar' ? rpt.site_name_ar : rpt.site_name_en}
                </div>
                <div className="text-[11px] text-[var(--nexus-muted)] mt-0.5">
                  {lang === 'ar' ? rpt.scenario_name_ar : rpt.scenario_name_en}
                </div>
                <div className="text-[10px] font-mono text-[var(--nexus-muted)] mt-1">
                  {rpt.id} · {rpt.data_mode.toUpperCase()} · {new Date(rpt.created_at).toLocaleString()}
                </div>
              </button>
            ))}
            {reports.length === 0 && (
              <div className="text-[var(--nexus-muted)] py-6 text-center">
                Generate your first automated site report using the selector above.
              </div>
            )}
          </div>
        </div>

        {/* 17-Section Structured Report Reader */}
        <div className="xl:col-span-8 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-6 space-y-5 text-xs">
          {activeReport ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
                <div>
                  <div className="font-mono text-[var(--nexus-accent)] text-[11px]">
                    {activeReport.id} · {activeReport.data_mode.toUpperCase()} MODE · {activeReport.sections.area_statistics.site_code}
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--nexus-text)] mt-1">
                    {lang === 'ar' ? activeReport.site_name_ar : activeReport.site_name_en}
                  </h2>
                  <div className="text-[var(--nexus-muted)] mt-0.5">
                    {lang === 'ar' ? activeReport.scenario_name_ar : activeReport.scenario_name_en} · Generated by {activeReport.generated_by}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    disabled={exportingPdf}
                    onClick={async () => {
                      setExportingPdf(true);
                      try {
                        await exportReportToPdf(activeReport, activeRun, {
                          site: activeSite,
                          criteria,
                          eo: eoReport,
                          bgMode: reportMapBgMode,
                        });
                      } finally {
                        setExportingPdf(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold hover:bg-[var(--nexus-accent-hover)] disabled:opacity-60"
                  >
                    {exportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    {exportingPdf
                      ? lang === 'ar'
                        ? 'جاري تجهيز PDF بالخريطة...'
                        : 'Building Atlas PDF...'
                      : t('export_pdf', lang)}
                  </button>
                  {activeRun && (
                    <button
                      onClick={() => exportAnalysisToExcel(activeRun, criteria)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[#22C55E]"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-[#22C55E]" />
                      {t('export_excel', lang)}
                    </button>
                  )}
                  <a
                    href={api.getStudyAreaExportUrl('all', 'shapefile')}
                    download
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[#22C55E]"
                  >
                    <Layers className="w-3.5 h-3.5 text-[#22C55E]" />
                    SHP (.zip)
                  </a>
                  <a
                    href={api.getStudyAreaExportUrl('all', 'kmz')}
                    download
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[#38BDF8]"
                  >
                    <Globe2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                    KMZ
                  </a>
                </div>
              </div>

              {/* Production-Grade Cartographic Map Layout + Executive Infographics */}
              <CartographicReportLayout
                lang={lang}
                report={activeReport}
                run={activeRun}
                site={activeSite}
                criteria={criteria}
                eo={eoReport}
                bgMode={reportMapBgMode}
                onChangeBgMode={setReportMapBgMode}
              />

              <div className="space-y-4 leading-relaxed text-[var(--nexus-text-soft)]">
                {[
                  ['01. Executive Summary', activeReport.sections.executive_summary],
                  ['02. Study Area Description', activeReport.sections.study_area_description],
                  ['03. Data Sources & Acquisition Dates', activeReport.sections.data_sources_summary],
                  ['04. Data Quality Assessment', activeReport.sections.data_quality_assessment],
                  ['05. Spatial Criteria & Evaluation Methods', activeReport.sections.criteria_methodology],
                  ['06. Weighting Methodology', activeReport.sections.weighting_methodology],
                  ['07. Exclusion Constraints', activeReport.sections.exclusion_constraints_summary],
                ].map(([heading, body]) => (
                  <div key={heading} className="space-y-1">
                    <h3 className="text-[var(--nexus-text)] font-semibold">{heading}</h3>
                    <p className="text-[var(--nexus-text-soft)]">{body}</p>
                  </div>
                ))}

                {/* 08-09 Area Statistics Table */}
                <div className="space-y-2">
                  <h3 className="text-[var(--nexus-text)] font-semibold">08–09. Suitability Map Summary & Area Statistics</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums">
                    <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                      <div className="text-[#22C55E] text-[10px]">Highly Suitable</div>
                      <div className="text-sm font-semibold text-[var(--nexus-text)]">
                        {activeReport.sections.area_statistics.highly_suitable_km2} km² ({activeReport.sections.area_statistics.highly_suitable_pct}%)
                      </div>
                    </div>
                    <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                      <div className="text-[var(--nexus-accent)] text-[10px]">Moderately Suitable</div>
                      <div className="text-sm font-semibold text-[var(--nexus-text)]">
                        {activeReport.sections.area_statistics.moderately_suitable_km2} km² ({activeReport.sections.area_statistics.moderately_suitable_pct}%)
                      </div>
                    </div>
                    <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                      <div className="text-[#F59E0B] text-[10px]">Low Suitability</div>
                      <div className="text-sm font-semibold text-[var(--nexus-text)]">
                        {activeReport.sections.area_statistics.low_suitability_km2} km² ({activeReport.sections.area_statistics.low_suitability_pct}%)
                      </div>
                    </div>
                    <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5">
                      <div className="text-[#EF4444] text-[10px]">Excluded Areas</div>
                      <div className="text-sm font-semibold text-[var(--nexus-text)]">
                        {activeReport.sections.area_statistics.excluded_km2} km² ({activeReport.sections.area_statistics.excluded_pct}%)
                      </div>
                    </div>
                  </div>
                </div>

                {[
                  ['10. Environmental & Coastal Risks', activeReport.sections.environmental_coastal_risks],
                  ['11. Accessibility Evaluation', activeReport.sections.accessibility_evaluation],
                  ['12. Infrastructure Assessment', activeReport.sections.infrastructure_assessment],
                  ['13. Scenario Comparison', activeReport.sections.scenario_comparison_notes],
                  ['14. Sensitivity Analysis', activeReport.sections.sensitivity_summary],
                ].map(([heading, body]) => (
                  <div key={heading} className="space-y-1">
                    <h3 className="text-[var(--nexus-text)] font-semibold">{heading}</h3>
                    <p className="text-[var(--nexus-text-soft)]">{body}</p>
                  </div>
                ))}

                {/* 15 Advantages & Limitations */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3.5 space-y-1.5">
                    <h3 className="text-[#22C55E] font-semibold">15A. Key Advantages</h3>
                    <ul className="space-y-1 text-[var(--nexus-text-soft)]">
                      {activeReport.sections.advantages.map((a, i) => (
                        <li key={i}>• {a}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3.5 space-y-1.5">
                    <h3 className="text-[#F59E0B] font-semibold">15B. Limitations & Verification Gaps</h3>
                    <ul className="space-y-1 text-[var(--nexus-text-soft)]">
                      {activeReport.sections.limitations.map((l, i) => (
                        <li key={i}>• {l}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="space-y-1">
                  <h3 className="text-[var(--nexus-text)] font-semibold">16. Final Analytical Recommendation</h3>
                  <p className="text-[var(--nexus-text)] bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3">
                    {activeReport.sections.recommendation}
                  </p>
                </div>

                <div className="space-y-1">
                  <h3 className="text-[var(--nexus-text)] font-semibold">17. References & Data Provenance</h3>
                  <ul className="space-y-1 text-[var(--nexus-muted)]">
                    {activeReport.sections.references.map((ref, i) => (
                      <li key={i}>[{i + 1}] {ref}</li>
                    ))}
                  </ul>
                </div>

                {/* Mandatory Scientific Disclaimer */}
                <div className="bg-amber-950/30 border border-amber-700/60 rounded p-3.5 flex items-start gap-2.5 text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F59E0B]" />
                  <div>
                    <div className="font-semibold">{t('disclaimer_title', lang)}</div>
                    <p className="mt-1 text-amber-100/90">{activeReport.sections.disclaimer}</p>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="py-16 text-center text-[var(--nexus-muted)]">
              Select an archive report or generate a new 17-section GIS suitability report.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
