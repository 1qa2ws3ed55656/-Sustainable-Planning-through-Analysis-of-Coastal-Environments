import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CRITERION_CATEGORIES } from '../shared/mcda.ts';
import type {
  AnalysisRun,
  CandidateSite,
  Language,
  ProjectSettings,
} from '../shared/types.ts';

interface SiteComparisonPageProps {
  lang: Language;
  settings: ProjectSettings;
  sites: CandidateSite[];
  runs: AnalysisRun[];
}

const SERIES_COLORS = ['#38BDF8', '#22C55E', '#F59E0B', '#A78BFA', '#22D3EE'];

export function SiteComparisonPage({
  lang,
  settings,
  sites,
  runs,
}: SiteComparisonPageProps) {
  const mode = settings.operating_mode;
  const modeSites = sites.filter((s) => s.data_mode === mode);
  const modeRuns = runs.filter((r) => r.data_mode === mode);

  const [selectedRunId, setSelectedRunId] = useState(modeRuns[0]?.id || runs[0]?.id || '');
  const activeRun = modeRuns.find((r) => r.id === selectedRunId) || modeRuns[0] || null;

  const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>(() =>
    (activeRun?.site_results.slice(0, 3).map((r) => r.site_id) || modeSites.slice(0, 3).map((s) => s.id))
  );

  useEffect(() => {
    const validIds = new Set(modeSites.map((s) => s.id));
    setSelectedSiteIds((prev) => {
      const kept = prev.filter((id) => validIds.has(id));
      if (kept.length > 0) return kept;
      return activeRun?.site_results.slice(0, 3).map((r) => r.site_id) || modeSites.slice(0, 3).map((s) => s.id);
    });
  }, [mode, sites, activeRun]);

  const toggleSite = (id: string) => {
    setSelectedSiteIds((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : prev.length < 5
          ? [...prev, id]
          : prev
    );
  };

  const comparedSites = modeSites.filter((s) => selectedSiteIds.includes(s.id));

  // Radar Chart across all 8 criteria groups
  const radarData = CRITERION_CATEGORIES.map((cat) => {
    const row: Record<string, string | number> = {
      category: lang === 'ar' ? cat.short_ar : cat.short_en,
    };
    comparedSites.forEach((s) => {
      const sr = activeRun?.site_results.find((r) => r.site_id === s.id);
      row[s.site_code] = sr?.category_scores[cat.key] ?? 0;
    });
    return row;
  });

  // Area composition Bar Chart
  const areaBarData = comparedSites.map((s) => {
    const sr = activeRun?.site_results.find((r) => r.site_id === s.id);
    return {
      site: s.site_code,
      Highly: sr?.highly_suitable_km2 ?? 0,
      Moderate: sr?.moderately_suitable_km2 ?? 0,
      Low: sr?.low_suitability_km2 ?? 0,
      Excluded: sr?.excluded_km2 ?? 0,
    };
  });

  const fmt = (val: number | null | undefined, unit = '') =>
    val === null || val === undefined ? 'Missing' : `${val}${unit}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'المقارنة الكمية للمواقع الساحلية المرشحة' : 'Candidate Site Quantitative Comparison'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1">
            {lang === 'ar'
              ? 'اختر حتى 5 مواقع ساحلية لمقارنة أدائها عبر المجموعات الثمانية ومخططات الرادار والمساحات والمؤشرات الميدانية.'
              : 'Select up to 5 coastal candidate sites to compare 8-domain radar profiles, suitability area distributions, and measured indicators.'}
          </p>
        </div>

        <select
          value={activeRun?.id || ''}
          onChange={(e) => setSelectedRunId(e.target.value)}
          className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded px-3 py-2 text-xs text-[var(--nexus-text)]"
        >
          {modeRuns.map((r) => (
            <option key={r.id} value={r.id}>
              {r.id} · {lang === 'ar' ? r.scenario_name_ar : r.scenario_name_en}
            </option>
          ))}
        </select>
      </div>

      {/* Site Selector Bar */}
      <div className="flex flex-wrap items-center gap-2 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-3 text-xs">
        <span className="text-[var(--nexus-muted)] me-1">
          {lang === 'ar' ? 'المواقع المختارة (حتى 5):' : 'Select Sites (max 5):'}
        </span>
        {modeSites.map((s) => {
          const active = selectedSiteIds.includes(s.id);
          return (
            <button
              key={s.id}
              onClick={() => toggleSite(s.id)}
              className={`px-3 py-1.5 rounded border transition-colors ${
                active
                  ? 'bg-[var(--nexus-elevated)] border-[var(--nexus-accent)] text-white font-medium'
                  : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
              }`}
            >
              <span className="font-mono text-[var(--nexus-accent)] me-1">{s.site_code}</span>
              {lang === 'ar' ? s.name_ar : s.name_en}
            </button>
          );
        })}
      </div>

      {/* Charts Row: Radar Chart + Area Composition Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'مخطط الرادار للمعايير الثمانية (1–5)' : '8-Domain Multi-Criteria Radar Profile (1–5)'}
          </h2>
          <div className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid stroke="var(--nexus-border)" />
                <PolarAngleAxis dataKey="category" stroke="#94A3B8" fontSize={11} />
                <PolarRadiusAxis domain={[0, 5]} stroke="#475569" fontSize={10} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--nexus-surface)',
                    borderColor: '#334155',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {comparedSites.map((s, idx) => (
                  <Radar
                    key={s.id}
                    name={`${s.site_code} ${lang === 'ar' ? s.name_ar : s.name_en}`}
                    dataKey={s.site_code}
                    stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                    fill={SERIES_COLORS[idx % SERIES_COLORS.length]}
                    fillOpacity={0.18}
                  />
                ))}
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'توزيع مساحات الملاءمة حسب الموقع (كم²)' : 'Suitability Area Composition by Candidate Site (km²)'}
          </h2>
          <div className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={areaBarData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" />
                <XAxis dataKey="site" stroke="#94A3B8" fontSize={12} />
                <YAxis stroke="#94A3B8" fontSize={12} unit=" km²" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--nexus-surface)',
                    borderColor: '#334155',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Highly" stackId="a" fill="#22C55E" />
                <Bar dataKey="Moderate" stackId="a" fill="#38BDF8" />
                <Bar dataKey="Low" stackId="a" fill="#F59E0B" />
                <Bar dataKey="Excluded" stackId="a" fill="#EF4444" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Full Quantitative Comparison Table */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--nexus-border)] text-sm font-semibold text-[var(--nexus-text)]">
          {lang === 'ar' ? 'المصفوفة الكمية التفصيلية للمواقع المرشحة' : 'Full Quantitative Indicator Matrix'}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)] bg-[var(--nexus-elevated)]/60">
                <th className="py-2.5 px-4 text-start font-medium">Indicator / Metric</th>
                {comparedSites.map((s) => (
                  <th key={s.id} className="py-2.5 px-4 text-end font-medium text-[var(--nexus-text)]">
                    <div>{s.site_code}</div>
                    <div className="text-[11px] font-normal text-[var(--nexus-muted)]">
                      {lang === 'ar' ? s.name_ar : s.name_en}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nexus-border)]/70 font-mono tabular-nums">
              {[
                {
                  label: 'Scenario Rank',
                  fn: (s: CandidateSite) => {
                    const sr = activeRun?.site_results.find((r) => r.site_id === s.id);
                    return sr?.rank ? `#${sr.rank}` : 'N/A';
                  },
                },
                {
                  label: 'Average Suitability Score (1–5)',
                  fn: (s: CandidateSite) => {
                    const sr = activeRun?.site_results.find((r) => r.site_id === s.id);
                    return sr?.average_score !== null && sr?.average_score !== undefined
                      ? sr.average_score.toFixed(2)
                      : 'Missing';
                  },
                },
                {
                  label: 'Total Envelope Area (km²)',
                  fn: (s: CandidateSite) => `${s.area_km2}`,
                },
                {
                  label: 'Highly Suitable Area',
                  fn: (s: CandidateSite) => {
                    const sr = activeRun?.site_results.find((r) => r.site_id === s.id);
                    return sr ? `${sr.highly_suitable_km2} km² (${sr.highly_suitable_pct}%)` : '—';
                  },
                },
                {
                  label: 'Excluded Area (Hard Mask)',
                  fn: (s: CandidateSite) => {
                    const sr = activeRun?.site_results.find((r) => r.site_id === s.id);
                    return sr ? `${sr.excluded_km2} km² (${sr.excluded_pct}%)` : '—';
                  },
                },
                {
                  label: 'Mean Elevation / Slope',
                  fn: (s: CandidateSite) =>
                    `${fmt(s.indicators.mean_elevation_m, 'm')} / ${fmt(s.indicators.mean_slope_deg, '°')}`,
                },
                {
                  label: 'Shoreline Distance / Erosion',
                  fn: (s: CandidateSite) =>
                    `${fmt(s.indicators.shoreline_distance_m, 'm')} / ${fmt(s.indicators.shoreline_change_m_yr, ' m/yr')}`,
                },
                {
                  label: 'Coastal Sensitivity (1–5)',
                  fn: (s: CandidateSite) => fmt(s.indicators.coastal_sensitivity_index),
                },
                {
                  label: 'Flash Flood Exposure (1–5)',
                  fn: (s: CandidateSite) => fmt(s.indicators.flash_flood_risk_index),
                },
                {
                  label: 'Protected Area Separation',
                  fn: (s: CandidateSite) => fmt(s.indicators.protected_area_distance_km, ' km'),
                },
                {
                  label: 'Highway / Airport Distance',
                  fn: (s: CandidateSite) =>
                    `${fmt(s.indicators.major_road_distance_km, ' km')} / ${fmt(s.indicators.airport_distance_km, ' km')}`,
                },
                {
                  label: 'Settlement / Tourism Cluster',
                  fn: (s: CandidateSite) =>
                    `${fmt(s.indicators.settlement_distance_km, ' km')} / ${fmt(s.indicators.tourism_cluster_distance_km, ' km')}`,
                },
                {
                  label: 'Electricity / Water Grid',
                  fn: (s: CandidateSite) =>
                    `${fmt(s.indicators.electricity_grid_distance_km, ' km')} / ${fmt(s.indicators.water_network_distance_km, ' km')}`,
                },
                {
                  label: 'Telecom Coverage',
                  fn: (s: CandidateSite) => fmt(s.indicators.telecom_coverage_pct, '%'),
                },
                {
                  label: 'Data Completeness',
                  fn: (s: CandidateSite) => `${s.data_completeness_pct}%`,
                },
              ].map((row) => (
                <tr key={row.label} className="hover:bg-[var(--nexus-elevated)]/40">
                  <td className="py-2.5 px-4 font-sans text-[var(--nexus-text-soft)]">{row.label}</td>
                  {comparedSites.map((s) => (
                    <td key={s.id} className="py-2.5 px-4 text-end text-[var(--nexus-text)]">
                      {row.fn(s)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
