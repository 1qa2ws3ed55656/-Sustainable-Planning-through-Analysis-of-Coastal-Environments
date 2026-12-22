import { ArrowLeft, ArrowRight, Compass, Layers, Play, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { t } from '../shared/i18n.ts';
import type {
  AnalysisRun,
  CandidateSite,
  ExclusionConstraint,
  Language,
  NavPageId,
  ProjectSettings,
  SpatialDataset,
  StudyRegion,
} from '../shared/types.ts';

interface ExecutiveOverviewPageProps {
  lang: Language;
  settings: ProjectSettings;
  regions: StudyRegion[];
  sites: CandidateSite[];
  datasets: SpatialDataset[];
  constraints: ExclusionConstraint[];
  runs: AnalysisRun[];
  onNavigate: (page: NavPageId) => void;
}

const HERO_IMAGE_SRC = '/src/assets/images/red_sea_coastal_hero_1795566143198.jpg';

export function ExecutiveOverviewPage({
  lang,
  settings,
  regions,
  sites,
  datasets,
  constraints,
  runs,
  onNavigate,
}: ExecutiveOverviewPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const mode = settings.operating_mode;
  const modeSites = sites.filter((s) => s.data_mode === mode);
  const modeDatasets = datasets.filter((d) => d.data_mode === mode);
  const validatedDatasets = modeDatasets.filter(
    (d) =>
      d.processing_status === 'validated' ||
      d.processing_status === 'reprojected' ||
      d.processing_status === 'clipped'
  );
  const modeConstraints = constraints.filter((c) => c.data_mode === mode && c.is_active);
  const latestRun = runs.find((r) => r.data_mode === mode) || runs[0] || null;
  const topSite = latestRun?.site_results[0] || null;

  const totalStudyCorridorKm2 = regions.reduce((s, r) => s + r.area_km2, 0);
  const totalCoastlineKm = regions.reduce((s, r) => s + r.coastline_km, 0);
  const totalExcludedMaskKm2 = modeConstraints.reduce((s, c) => s + c.area_km2, 0);

  const classChartData = latestRun
    ? [
        {
          name: lang === 'ar' ? 'ملائم جداً' : 'Highly Suitable',
          km2: latestRun.class_summary.highly_suitable_km2,
          pct: latestRun.class_summary.highly_suitable_pct,
          color: '#10B981',
        },
        {
          name: lang === 'ar' ? 'ملائم متوسط' : 'Moderately Suitable',
          km2: latestRun.class_summary.moderately_suitable_km2,
          pct: latestRun.class_summary.moderately_suitable_pct,
          color: '#E5B567',
        },
        {
          name: lang === 'ar' ? 'منخفض الملاءمة' : 'Low Suitability',
          km2: latestRun.class_summary.low_suitability_km2,
          pct: latestRun.class_summary.low_suitability_pct,
          color: '#F59E0B',
        },
        {
          name: lang === 'ar' ? 'مستبعد' : 'Excluded',
          km2: latestRun.class_summary.excluded_km2,
          pct: latestRun.class_summary.excluded_pct,
          color: '#F43F5E',
        },
      ]
    : [];

  const DirectionalArrow = lang === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <div className="space-y-7">
      {/* Editorial Coastal Topography Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--nexus-border)] bg-[#0A0B0E] min-h-[275px] flex items-end shadow-[var(--nexus-shadow)]">
        {!heroImgFailed ? (
          <img
            src={HERO_IMAGE_SRC}
            alt={
              lang === 'ar'
                ? 'تصوير جوي لساحل البحر الأحمر وتضاريس الأودية الجبلية في مصر'
                : 'Aerial coastal topography of Egypt Red Sea mountains, branching wadis, and coral bays'
            }
            referrerPolicy="no-referrer"
            decoding="async"
            fetchPriority="high"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-75"
          />
        ) : (
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse at 75% 30%, rgba(229,181,103,0.22) 0%, rgba(10,11,14,0.96) 65%)',
            }}
          />
        )}

        {/* Measured warm obsidian directional contrast scrim */}
        <div
          className="absolute inset-0"
          style={{
            background:
              lang === 'ar'
                ? 'linear-gradient(270deg, rgba(9,10,13,0.95) 0%, rgba(9,10,13,0.82) 52%, rgba(9,10,13,0.32) 100%)'
                : 'linear-gradient(90deg, rgba(9,10,13,0.95) 0%, rgba(9,10,13,0.82) 52%, rgba(9,10,13,0.32) 100%)',
          }}
        />
        <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#090A0D]/90 to-transparent" />

        <div className="relative z-10 w-full p-6 lg:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-300">
              <span className="font-mono text-[#E5B567] font-medium">{settings.project_code}</span>
              <span className="text-stone-500" aria-hidden="true">
                ·
              </span>
              <span>
                {mode === 'demonstration' ? t('mode_demo', lang) : t('mode_research', lang)}
              </span>
              <span className="text-stone-500" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-stone-400">
                {settings.default_crs} / {settings.working_crs}
              </span>
            </div>

            <h1 className="text-2xl lg:text-[32px] font-bold text-white tracking-tight leading-snug">
              {lang === 'ar' ? settings.project_name_ar : settings.project_name_en}
            </h1>

            <div className="text-xs font-medium text-[#E5B567]/95 tracking-wide">
              {lang === 'ar'
                ? 'Sustainable planning through analysis of coastal environments'
                : 'التخطيط المستدام من خلال تحليل البيئات الساحلية'}
            </div>

            <p className="text-sm text-stone-300/90 leading-relaxed max-w-xl">
              {lang === 'ar'
                ? 'منظومة تحليل مكاني واستشعار عن بُعد لتقييم ومقارنة المواقع الساحلية الأكثر ملاءمة للتخطيط المستدام على سواحل البحر الأحمر والبحر المتوسط في مصر.'
                : 'Evidence-based Web GIS, Remote Sensing, and Multi-Criteria Decision Analysis platform for sustainable coastal planning along Egypt’s Red Sea and Mediterranean corridors.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={() => onNavigate('explorer')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-xl bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] hover:bg-[var(--nexus-accent-hover)] transition-colors whitespace-nowrap shadow-lg"
            >
              <Compass className="w-4 h-4" />
              {lang === 'ar' ? 'فتح الخريطة التفاعلية' : 'Open GIS Explorer'}
            </button>
            <button
              onClick={() => onNavigate('gee-platform')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-xl bg-black/55 backdrop-blur-md border border-emerald-400/35 text-emerald-300 hover:border-emerald-400 transition-colors whitespace-nowrap"
            >
              <Compass className="w-3.5 h-3.5 text-emerald-400" />
              {lang === 'ar' ? 'منصة GEE المباشرة' : 'GEE Live Apps'}
            </button>
            <button
              onClick={() => onNavigate('analysis')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-xl bg-black/55 backdrop-blur-md border border-white/20 text-white hover:border-[#E5B567]/70 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 text-[#E5B567]" />
              {t('run_analysis', lang)}
            </button>
          </div>
        </div>
      </section>

      {/* Unified 5-Column Full-Width KPI Strip */}
      <section className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-[var(--nexus-border)]">
          <div className="p-5 space-y-1.5">
            <div className="text-xs text-[var(--nexus-muted)]">{t('total_study_area', lang)}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-[var(--nexus-text)] flex items-baseline gap-1.5">
              <span>{totalStudyCorridorKm2.toLocaleString()}</span>
              <span className="text-xs font-normal text-[var(--nexus-muted)]">km²</span>
            </div>
            <div className="text-xs text-[var(--nexus-muted)] font-mono tabular-nums">
              {totalCoastlineKm.toLocaleString()} km · 2 {lang === 'ar' ? 'أقاليم' : 'regions'}
            </div>
          </div>

          <div className="p-5 space-y-1.5">
            <div className="text-xs text-[var(--nexus-muted)]">{t('candidate_sites', lang)}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-[var(--nexus-text)]">
              {modeSites.length}
            </div>
            <div className="text-xs text-[var(--nexus-muted)] font-mono tabular-nums">
              {modeSites.filter((s) => s.coast_type === 'red_sea').length}{' '}
              {lang === 'ar' ? 'البحر الأحمر' : 'Red Sea'} ·{' '}
              {modeSites.filter((s) => s.coast_type === 'mediterranean').length}{' '}
              {lang === 'ar' ? 'المتوسط' : 'Med'}
            </div>
          </div>

          <div className="p-5 space-y-1.5">
            <div className="text-xs text-[var(--nexus-muted)]">{t('spatial_datasets', lang)}</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-[var(--nexus-text)] flex items-baseline gap-1">
              <span>{validatedDatasets.length}</span>
              <span className="text-sm font-normal text-[var(--nexus-muted)]">
                / {modeDatasets.length}
              </span>
            </div>
            <div className="text-xs text-[var(--nexus-muted)]">
              {lang === 'ar' ? 'طبقات موثقة وجاهزة' : 'Validated for spatial overlay'}
            </div>
          </div>

          <div className="p-5 space-y-1.5">
            <div className="text-xs text-[var(--nexus-muted)]">{t('analysis_status', lang)}</div>
            <div
              className="text-2xl font-semibold"
              style={{ color: 'var(--nexus-success)' }}
            >
              {latestRun ? t('completed', lang) : lang === 'ar' ? 'قيد الانتظار' : 'Pending'}
            </div>
            <div className="text-xs text-[var(--nexus-muted)] font-mono tabular-nums truncate">
              {latestRun ? `${latestRun.method} · ${latestRun.total_cells} cells` : '15-step workflow'}
            </div>
          </div>

          <div className="p-5 space-y-1.5">
            <div className="text-xs text-[var(--nexus-muted)]">{t('top_ranked_site', lang)}</div>
            <div className="text-lg font-semibold text-[var(--nexus-accent)] truncate pt-0.5">
              {topSite ? (lang === 'ar' ? topSite.site_name_ar : topSite.site_name_en) : '—'}
            </div>
            <div className="text-xs text-[var(--nexus-muted)] font-mono tabular-nums">
              {topSite
                ? `${topSite.site_code} · ${topSite.average_score?.toFixed(2) ?? 'N/A'} / 5.00`
                : lang === 'ar'
                  ? 'لا توجد نتائج بعد'
                  : 'No evaluated sites'}
            </div>
          </div>
        </div>
      </section>

      {/* Main Analytical Split: Suitability Distribution + Environmental Constraints */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Suitability Distribution Chart */}
        <section className="lg:col-span-7 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--nexus-text)]">
                {lang === 'ar'
                  ? 'توزيع مساحات فئات الملاءمة المكانية'
                  : 'Suitability Class Area Distribution'}
              </h2>
              <p className="text-xs text-[var(--nexus-muted)] mt-1">
                {latestRun
                  ? `${lang === 'ar' ? latestRun.scenario_name_ar : latestRun.scenario_name_en} · ${latestRun.total_study_area_km2} km²`
                  : lang === 'ar'
                    ? 'قم بتشغيل التحليل المكاني لعرض توزيع الفئات'
                    : 'Run spatial suitability analysis to compute class area totals'}
              </p>
            </div>
            <button
              onClick={() => onNavigate('results')}
              className="text-xs text-[var(--nexus-accent)] hover:underline inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'خرائط النتائج' : 'View Maps'}
              <DirectionalArrow className="w-3.5 h-3.5" />
            </button>
          </div>

          {latestRun && classChartData.length > 0 ? (
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classChartData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke="var(--nexus-muted)"
                    tick={{ fill: 'var(--nexus-muted)', fontSize: 11 }}
                    axisLine={{ stroke: 'var(--nexus-border)' }}
                    tickLine={false}
                  />
                  <YAxis
                    stroke="var(--nexus-muted)"
                    tick={{ fill: 'var(--nexus-muted)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    unit=" km²"
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--nexus-hover)' }}
                    contentStyle={{
                      backgroundColor: 'var(--nexus-surface)',
                      border: '1px solid var(--nexus-border)',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: 'var(--nexus-text)',
                    }}
                  />
                  <Bar dataKey="km2" radius={[8, 8, 0, 0]} maxBarSize={54}>
                    {classChartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[250px] flex items-center justify-center text-sm text-[var(--nexus-muted)] border border-dashed border-[var(--nexus-border)] rounded-xl">
              {lang === 'ar'
                ? 'لا توجد نتائج تحليل بعد في هذا الوضع.'
                : 'No completed analysis run in current mode yet.'}
            </div>
          )}

          {latestRun && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[var(--nexus-border)] text-xs">
              {classChartData.map((item) => (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center gap-2 text-[var(--nexus-muted)]">
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate">{item.name}</span>
                  </div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[var(--nexus-text)]">
                    {item.km2}{' '}
                    <span className="text-[var(--nexus-muted)] font-normal text-xs">
                      km² ({item.pct}%)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Environmental & Legal Constraints Panel */}
        <section className="lg:col-span-5 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[var(--nexus-text)]">
                {lang === 'ar'
                  ? 'القيود البيئية ومناطق الاستبعاد'
                  : 'Environmental & Exclusion Constraints'}
              </h2>
              <ShieldAlert className="w-4 h-4 text-[var(--nexus-accent)] shrink-0" />
            </div>

            <p className="text-xs text-[var(--nexus-muted)] leading-relaxed">
              {lang === 'ar'
                ? 'تُطبق طبقات الاستبعاد كأقنعة ثنائية مستقلة بحيث لا يمكن لأي منطقة محمية أو مخر سيل نشط أن يُصنّف كموقع ملائم.'
                : 'Independent binary exclusion masks ensure protected marine zones and active wadi channels can never be scored as suitable.'}
            </p>

            <div className="grid grid-cols-2 gap-4 py-3 border-y border-[var(--nexus-border)]">
              <div>
                <div className="text-xs text-[var(--nexus-muted)]">
                  {lang === 'ar' ? 'طبقات الاستبعاد النشطة' : 'Active Exclusion Masks'}
                </div>
                <div className="text-2xl font-semibold font-mono tabular-nums text-[var(--nexus-text)] mt-1">
                  {modeConstraints.length}
                </div>
              </div>
              <div className="border-s border-[var(--nexus-border)] ps-4">
                <div className="text-xs text-[var(--nexus-muted)]">
                  {lang === 'ar' ? 'إجمالي نطاقات الحماية' : 'Total Masked Envelope'}
                </div>
                <div
                  className="text-2xl font-semibold font-mono tabular-nums mt-1"
                  style={{ color: 'var(--nexus-danger)' }}
                >
                  {totalExcludedMaskKm2.toFixed(1)}{' '}
                  <span className="text-xs font-normal text-[var(--nexus-muted)]">km²</span>
                </div>
              </div>
            </div>

            <div className="divide-y divide-[var(--nexus-border)]">
              {modeConstraints.slice(0, 4).map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="text-[var(--nexus-text)] font-medium truncate">
                      {lang === 'ar' ? c.name_ar : c.name_en}
                    </div>
                    <div className="text-[var(--nexus-muted)] font-mono text-[11px] mt-0.5">
                      {c.code} · {c.buffer_meters}m {lang === 'ar' ? 'حرم' : 'buffer'}
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-[var(--nexus-text-soft)] shrink-0">
                    {c.area_km2} km²
                  </div>
                </div>
              ))}
              {modeConstraints.length === 0 && (
                <div className="py-6 text-center text-xs text-[var(--nexus-muted)]">
                  {lang === 'ar'
                    ? 'لا توجد قيود مرفوعة في الوضع البحثي بعد.'
                    : 'No uploaded exclusion constraints in Research Mode yet.'}
                </div>
              )}
            </div>
          </div>

          <button
            onClick={() => onNavigate('constraints')}
            className="w-full py-2.5 px-4 text-xs font-medium rounded-xl bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-border-strong)] transition-colors flex items-center justify-center gap-2"
          >
            <Layers className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
            {lang === 'ar' ? 'إدارة خرائط القيود والاستبعاد' : 'Configure Exclusion Layers'}
          </button>
        </section>
      </div>

      {/* Latest Ranked Candidate Sites Table */}
      <section className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--nexus-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--nexus-text)]">
              {lang === 'ar'
                ? 'ترتيب المواقع الساحلية المرشحة للتنمية'
                : 'Candidate Coastal Site Rankings'}
            </h2>
            <div className="text-xs text-[var(--nexus-muted)] mt-0.5 font-mono tabular-nums">
              {latestRun
                ? `Run ${latestRun.id} · ${new Date(latestRun.created_at).toLocaleDateString()} · ${latestRun.parameters_snapshot.crs}`
                : 'No run executed yet'}
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <button
              onClick={() => onNavigate('comparison')}
              className="text-[var(--nexus-muted)] hover:text-[var(--nexus-text)] transition-colors whitespace-nowrap"
            >
              {lang === 'ar' ? 'مقارنة شاملة' : 'Compare Sites'}
            </button>
            <span className="opacity-20" aria-hidden="true">
              |
            </span>
            <button
              onClick={() => onNavigate('reports')}
              className="text-[var(--nexus-accent)] hover:underline font-medium whitespace-nowrap"
            >
              {lang === 'ar' ? 'توليد تقارير PDF' : 'Generate PDF Reports'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)] bg-[var(--nexus-elevated)]/40">
                <th className="py-3 px-5 text-start font-medium">{t('rank', lang)}</th>
                <th className="py-3 px-5 text-start font-medium">
                  {lang === 'ar' ? 'الموقع المرشح' : 'Candidate Site'}
                </th>
                <th className="py-3 px-5 text-start font-medium">
                  {lang === 'ar' ? 'الساحل' : 'Coast'}
                </th>
                <th className="py-3 px-5 text-end font-medium">{t('score', lang)} (1–5)</th>
                <th className="py-3 px-5 text-end font-medium">
                  {lang === 'ar' ? 'المساحة' : 'Total km²'}
                </th>
                <th className="py-3 px-5 text-end font-medium">
                  {lang === 'ar' ? 'ملائم جداً' : 'Highly Suitable'}
                </th>
                <th className="py-3 px-5 text-end font-medium">
                  {lang === 'ar' ? 'مستبعد' : 'Excluded'}
                </th>
                <th className="py-3 px-5 text-end font-medium">
                  {lang === 'ar' ? 'الاكتمال' : 'Completeness'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nexus-border)]">
              {latestRun && latestRun.site_results.length > 0 ? (
                latestRun.site_results.map((sr) => {
                  const scorePct =
                    sr.average_score !== null ? Math.min(100, (sr.average_score / 5) * 100) : 0;
                  return (
                    <tr
                      key={sr.site_id}
                      onClick={() => onNavigate('explorer')}
                      className="hover:bg-[var(--nexus-hover)] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-5 font-mono tabular-nums font-semibold text-[var(--nexus-accent)]">
                        {sr.rank ? `#${sr.rank}` : '—'}
                      </td>
                      <td className="py-3 px-5">
                        <div className="font-medium text-[var(--nexus-text)]">
                          {lang === 'ar' ? sr.site_name_ar : sr.site_name_en}
                        </div>
                        <div className="text-[11px] text-[var(--nexus-muted)] font-mono mt-0.5">
                          {sr.site_code} · {lang === 'ar' ? sr.governorate_ar : sr.governorate_en}
                        </div>
                      </td>
                      <td className="py-3 px-5 text-[var(--nexus-text-soft)]">
                        {sr.coast_type === 'red_sea' ? t('red_sea', lang) : t('mediterranean', lang)}
                      </td>
                      <td className="py-3 px-5 text-end">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <div className="w-16 h-1.5 bg-[var(--nexus-elevated)] rounded-full overflow-hidden hidden sm:block">
                            <div
                              className="h-full bg-[var(--nexus-accent)] rounded-full"
                              style={{ width: `${scorePct}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-[var(--nexus-text)]">
                            {sr.average_score !== null ? sr.average_score.toFixed(2) : 'N/A'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-5 text-end font-mono tabular-nums text-[var(--nexus-text-soft)]">
                        {sr.total_area_km2} km²
                      </td>
                      <td
                        className="py-3 px-5 text-end font-mono tabular-nums"
                        style={{ color: 'var(--nexus-success)' }}
                      >
                        {sr.highly_suitable_pct}%{' '}
                        <span className="text-[var(--nexus-muted)]">
                          ({sr.highly_suitable_km2} km²)
                        </span>
                      </td>
                      <td
                        className="py-3 px-5 text-end font-mono tabular-nums"
                        style={{ color: 'var(--nexus-danger)' }}
                      >
                        {sr.excluded_pct}%
                      </td>
                      <td className="py-3 px-5 text-end font-mono tabular-nums text-[var(--nexus-text-soft)]">
                        {sr.data_completeness_pct}%
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[var(--nexus-muted)]">
                    {lang === 'ar'
                      ? 'لا توجد نتائج مواقع في الوضع الحالي. قم بإضافة مواقع وتشغيل التحليل المكاني.'
                      : 'No site evaluations available in the current mode. Upload datasets or run spatial analysis.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
