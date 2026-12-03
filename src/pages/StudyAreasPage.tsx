import { Code2, Download, FileSpreadsheet, Globe2, Layers, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import { EGYPT_COASTAL_GOVERNORATES } from '../shared/governorates.ts';
import { t } from '../shared/i18n.ts';
import type {
  CandidateSite,
  Language,
  ProjectSettings,
  StudyRegion,
} from '../shared/types.ts';

interface StudyAreasPageProps {
  lang: Language;
  settings: ProjectSettings;
  regions: StudyRegion[];
  sites: CandidateSite[];
  onRefresh: () => Promise<void>;
}

export function StudyAreasPage({
  lang,
  settings,
  regions,
  sites,
  onRefresh,
}: StudyAreasPageProps) {
  const mode = settings.operating_mode;
  const modeSites = sites.filter((s) => s.data_mode === mode);

  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportScope, setExportScope] = useState<'all' | 'regions' | 'governorates' | 'sites'>('all');

  const [regionId, setRegionId] = useState('reg-red-sea');
  const [siteCode, setSiteCode] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [govEn, setGovEn] = useState('Red Sea');
  const [lat, setLat] = useState('25.85');
  const [lng, setLng] = useState('34.42');
  const [slope, setSlope] = useState('3.2');
  const [elevation, setElevation] = useState('16.0');
  const [shorelineM, setShorelineM] = useState('280');
  const [roadKm, setRoadKm] = useState('2.5');
  const [floodIdx, setFloodIdx] = useState('2.2');
  const [sourceNotes, setSourceNotes] = useState('');

  const handleCreateSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const parseOptional = (v: string): number | null => {
        if (!v.trim()) return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      };
      await api.saveSite({
        region_id: regionId,
        site_code: siteCode.trim() || undefined,
        name_en: nameEn.trim(),
        name_ar: nameAr.trim() || nameEn.trim(),
        governorate_en: govEn.trim() || (regionId === 'reg-mediterranean' ? 'Matrouh' : 'Red Sea'),
        governorate_ar: regionId === 'reg-mediterranean' ? 'مطروح' : 'البحر الأحمر',
        data_mode: mode,
        lat: Number(lat),
        lng: Number(lng),
        source_notes:
          sourceNotes.trim() ||
          (mode === 'research'
            ? 'Research Mode — Field/survey coordinates supplied by researcher.'
            : 'Demonstration Mode — User-defined illustrative candidate polygon.'),
        indicators: {
          mean_elevation_m: parseOptional(elevation),
          mean_slope_deg: parseOptional(slope),
          terrain_ruggedness_index: parseOptional(slope) !== null ? Number((Number(slope) * 0.5).toFixed(2)) : null,
          shoreline_distance_m: parseOptional(shorelineM),
          shoreline_change_m_yr: null,
          coastal_sensitivity_index: mode === 'demonstration' ? 2.5 : null,
          protected_area_distance_km: mode === 'demonstration' ? 22.0 : null,
          vegetation_ndvi: mode === 'demonstration' ? 0.05 : null,
          habitat_sensitivity_score: mode === 'demonstration' ? 2.4 : null,
          wadi_distance_km: mode === 'demonstration' ? 3.2 : null,
          flash_flood_risk_index: parseOptional(floodIdx),
          flow_accumulation_index: mode === 'demonstration' ? 2.1 : null,
          major_road_distance_km: parseOptional(roadKm),
          airport_distance_km: mode === 'demonstration' ? 45.0 : null,
          seaport_distance_km: mode === 'demonstration' ? 28.0 : null,
          settlement_distance_km: mode === 'demonstration' ? 14.0 : null,
          tourism_cluster_distance_km: mode === 'demonstration' ? 7.0 : null,
          electricity_grid_distance_km: mode === 'demonstration' ? 3.0 : null,
          water_network_distance_km: mode === 'demonstration' ? 4.0 : null,
          telecom_coverage_pct: mode === 'demonstration' ? 88 : null,
          land_availability_index: mode === 'demonstration' ? 3.8 : null,
          legal_restriction_status: 'unverified_illustrative',
        },
      });
      setShowForm(false);
      setNameEn('');
      setNameAr('');
      setSiteCode('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save site.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteSite(id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete site.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'إدارة مناطق الدراسة والمواقع المرشحة' : 'Study Area & Candidate Site Management'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1">
            {lang === 'ar'
              ? 'إدارة نطاقي البحر الأحمر والبحر المتوسط وتعريف مضلعات المواقع الساحلية المرشحة بحساب المساحة الجيوديسية.'
              : 'Manage Egyptian Red Sea and Mediterranean coastal corridors and define candidate site envelopes with geodesic area computation.'}
          </p>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] hover:bg-[var(--nexus-accent-hover)]"
        >
          <Plus className="w-4 h-4" />
          {lang === 'ar' ? 'إضافة موقع مرشح' : 'Add Candidate Site'}
        </button>
      </div>

      {/* Multi-Format GIS Export Hub for ALL Defined Study Areas */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-accent)]/40 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[var(--nexus-text)] flex items-center gap-2">
              <Download className="w-4 h-4 text-[var(--nexus-accent)]" />
              {lang === 'ar'
                ? 'مركز تصدير جميع مناطق الدراسة والمحافظات والمواقع (GIS Multi-Format Export)'
                : 'Multi-Format Spatial Export Center — All Study Areas'}
            </div>
            <p className="text-xs text-[var(--nexus-muted)] mt-0.5">
              {lang === 'ar'
                ? 'اسحب كافة حدود مناطق الدراسة والمحافظات الساحلية الـ 11 والمواقع المرشحة بصيغة Shapefile (ZIP) أو Google Earth KMZ أو KML أو GeoJSON أو CSV+WKT أو كود Google Earth Engine.'
                : 'Download all defined coastal study regions, 11 coastal governorates, and candidate site polygons directly as ESRI Shapefile ZIP, Google Earth KMZ, KML, GeoJSON, CSV + WKT, or GEE FeatureCollection.'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg p-1 text-[11px]">
            {(
              [
                ['all', lang === 'ar' ? 'الكل (حزمة شاملة)' : 'All Layers'],
                ['regions', lang === 'ar' ? 'الأقاليم (2)' : 'Regions (2)'],
                ['governorates', lang === 'ar' ? 'المحافظات (11)' : 'Governorates (11)'],
                ['sites', lang === 'ar' ? `المواقع (${modeSites.length})` : `Sites (${modeSites.length})`],
              ] as const
            ).map(([scKey, scLbl]) => (
              <button
                key={scKey}
                type="button"
                onClick={() => setExportScope(scKey)}
                className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                  exportScope === scKey
                    ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                    : 'text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
                }`}
              >
                {scLbl}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          {(
            [
              ['shapefile', 'ESRI Shapefile', '.zip (.shp/.dbf/.prj)', Layers, '#22C55E'],
              ['kmz', 'Google Earth KMZ', '.kmz (Styled)', Globe2, '#38BDF8'],
              ['kml', 'Google Earth KML', '.kml (XML)', Globe2, '#06B6D4'],
              ['geojson', 'GeoJSON RFC 7946', '.geojson (WGS84)', Layers, '#E5B567'],
              ['csv', 'CSV + WKT Table', '.csv (Excel/QGIS)', FileSpreadsheet, '#F59E0B'],
              ['gee', 'GEE FeatureColl', '.gee.js (Earth Engine)', Code2, '#A855F7'],
            ] as const
          ).map(([fmt, title, sub, Icon, accent]) => (
            <a
              key={fmt}
              href={api.getStudyAreaExportUrl(exportScope, fmt)}
              download
              className="group bg-[var(--nexus-elevated)] hover:bg-[var(--nexus-hover)] border border-[var(--nexus-border)] hover:border-[var(--nexus-accent)]/60 rounded-xl p-3 flex flex-col justify-between gap-2 transition-colors"
            >
              <div className="flex items-center justify-between">
                <Icon className="w-4 h-4" style={{ color: accent }} />
                <Download className="w-3.5 h-3.5 text-[var(--nexus-muted)] group-hover:text-[var(--nexus-accent)] transition-colors" />
              </div>
              <div>
                <div className="font-semibold text-[var(--nexus-text)] text-[11.5px]">{title}</div>
                <div className="font-mono text-[10px] text-[var(--nexus-muted)] mt-0.5">{sub}</div>
              </div>
            </a>
          ))}
        </div>
      </div>

      {/* Study Regions Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {regions.map((r) => (
          <div key={r.id} className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-[var(--nexus-accent)]">{r.code} · {r.crs}</div>
                <h2 className="text-base font-semibold text-[var(--nexus-text)] mt-0.5">
                  {lang === 'ar' ? r.name_ar : r.name_en}
                </h2>
              </div>
              <div className="text-end font-mono tabular-nums text-xs text-[var(--nexus-text-soft)]">
                <div>{r.area_km2.toLocaleString()} km²</div>
                <div className="text-[var(--nexus-muted)]">{r.coastline_km} km coast</div>
              </div>
            </div>
            <p className="text-xs text-[var(--nexus-muted)] leading-relaxed">
              {lang === 'ar' ? r.description_ar : r.description_en}
            </p>
            <div className="text-[11px] font-mono tabular-nums text-[var(--nexus-muted)] pt-2 border-t border-[var(--nexus-border)]">
              BBOX: [{r.bbox.join(', ')}] · Center: {r.center[0]}°N, {r.center[1]}°E
            </div>
          </div>
        ))}
      </div>

      {/* Add Candidate Site Form */}
      {showForm && (
        <form
          onSubmit={handleCreateSite}
          className="bg-[var(--nexus-surface)] border border-[var(--nexus-accent)]/50 rounded-lg p-5 space-y-4 text-xs"
        >
          <div className="font-semibold text-sm text-[var(--nexus-text)]">
            {lang === 'ar'
              ? `تعريف موقع ساحلي مرشح جديد (${mode === 'research' ? 'الوضع البحثي' : 'وضع العرض'})`
              : `Define New Candidate Site (${mode === 'research' ? 'Research Mode' : 'Demonstration Mode'})`}
          </div>
          {error && <div className="p-2.5 rounded bg-red-950/60 border border-red-700 text-red-200">{error}</div>}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Study Region</label>
              <select
                value={regionId}
                onChange={(e) => {
                  setRegionId(e.target.value);
                  if (e.target.value === 'reg-mediterranean') {
                    setLat('31.10');
                    setLng('28.15');
                    setGovEn('Matrouh');
                  } else {
                    setLat('25.85');
                    setLng('34.42');
                    setGovEn('Red Sea');
                  }
                }}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              >
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name_en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Site Name (English) *</label>
              <input
                required
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="e.g., Safaga South Terrace"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Site Name (Arabic)</label>
              <input
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder="مثال: مصطبة جنوب سفاجا"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Site Code</label>
              <input
                value={siteCode}
                onChange={(e) => setSiteCode(e.target.value)}
                placeholder="RS-05 / MED-05"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Centroid Latitude (°N)</label>
              <input
                type="number"
                step="0.0001"
                required
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Centroid Longitude (°E)</label>
              <input
                type="number"
                step="0.0001"
                required
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)] font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-2 border-t border-[var(--nexus-border)]">
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Mean Slope (°)</label>
              <input
                type="number"
                step="0.1"
                value={slope}
                onChange={(e) => setSlope(e.target.value)}
                placeholder="Leave blank if missing"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-1.5 text-[var(--nexus-text)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Elevation (m ASL)</label>
              <input
                type="number"
                step="0.5"
                value={elevation}
                onChange={(e) => setElevation(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-1.5 text-[var(--nexus-text)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Shoreline Dist (m)</label>
              <input
                type="number"
                value={shorelineM}
                onChange={(e) => setShorelineM(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-1.5 text-[var(--nexus-text)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Highway Dist (km)</label>
              <input
                type="number"
                step="0.1"
                value={roadKm}
                onChange={(e) => setRoadKm(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-1.5 text-[var(--nexus-text)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Flood Risk (1–5)</label>
              <input
                type="number"
                step="0.1"
                min="1"
                max="5"
                value={floodIdx}
                onChange={(e) => setFloodIdx(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-1.5 text-[var(--nexus-text)] font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[var(--nexus-muted)] mb-1">Source & Provenance Notes</label>
            <input
              value={sourceNotes}
              onChange={(e) => setSourceNotes(e.target.value)}
              placeholder="Document survey date, DEM source, or legal verification status"
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3.5 py-2 rounded border border-[var(--nexus-border)] text-[var(--nexus-text-soft)] hover:text-[var(--nexus-text)]"
            >
              {t('cancel', lang)}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium hover:bg-[var(--nexus-accent-hover)] disabled:opacity-50"
            >
              {saving ? 'Saving...' : t('save', lang)}
            </button>
          </div>
        </form>
      )}

      {/* Candidate Sites Table */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--nexus-border)] flex items-center justify-between">
          <div className="text-sm font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'سجل المواقع المرشحة النشطة' : 'Registered Candidate Sites'} ({modeSites.length})
          </div>
          <div className="text-xs text-[var(--nexus-muted)] font-mono">
            {mode === 'demonstration' ? 'DEMONSTRATION MODE' : 'RESEARCH MODE'}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)] bg-[var(--nexus-elevated)]/60">
                <th className="py-2.5 px-4 text-start font-medium">Code</th>
                <th className="py-2.5 px-4 text-start font-medium">Site Name</th>
                <th className="py-2.5 px-4 text-start font-medium">Coast</th>
                <th className="py-2.5 px-4 text-end font-medium">Area (km²)</th>
                <th className="py-2.5 px-4 text-end font-medium">Centroid (WGS84)</th>
                <th className="py-2.5 px-4 text-end font-medium">Completeness</th>
                <th className="py-2.5 px-4 text-start font-medium">Provenance</th>
                <th className="py-2.5 px-4 text-end font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nexus-border)]/70">
              {modeSites.map((s) => (
                <tr key={s.id} className="hover:bg-[var(--nexus-elevated)]/50">
                  <td className="py-2.5 px-4 font-mono text-[var(--nexus-accent)] font-medium">{s.site_code}</td>
                  <td className="py-2.5 px-4">
                    <div className="text-[var(--nexus-text)] font-medium">{lang === 'ar' ? s.name_ar : s.name_en}</div>
                    <div className="text-[11px] text-[var(--nexus-muted)]">{lang === 'ar' ? s.governorate_ar : s.governorate_en}</div>
                  </td>
                  <td className="py-2.5 px-4 text-[var(--nexus-text-soft)]">
                    {s.coast_type === 'red_sea' ? t('red_sea', lang) : t('mediterranean', lang)}
                  </td>
                  <td className="py-2.5 px-4 text-end font-mono tabular-nums text-[var(--nexus-text)]">{s.area_km2}</td>
                  <td className="py-2.5 px-4 text-end font-mono tabular-nums text-[var(--nexus-text-soft)]">
                    {s.centroid[0].toFixed(3)}°N, {s.centroid[1].toFixed(3)}°E
                  </td>
                  <td className="py-2.5 px-4 text-end font-mono tabular-nums text-[var(--nexus-text)]">
                    {s.data_completeness_pct}%
                  </td>
                  <td className="py-2.5 px-4 text-[var(--nexus-muted)] max-w-xs truncate">{s.source_notes}</td>
                  <td className="py-2.5 px-4 text-end">
                    <button
                      onClick={() => handleDelete(s.id)}
                      className="p-1.5 rounded text-[var(--nexus-muted)] hover:text-[#EF4444] hover:bg-red-950/30"
                      title="Delete Candidate Site"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {modeSites.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-[var(--nexus-muted)]">
                    {lang === 'ar'
                      ? 'لا توجد مواقع مسجلة في الوضع البحثي بعد. استخدم زر إضافة موقع مرشح.'
                      : 'No candidate sites registered in Research Mode yet. Click "Add Candidate Site" to define one.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 11 Egyptian Coastal Governorates Bounding Polygons & Direct Export */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--nexus-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[var(--nexus-text)]">
              {lang === 'ar'
                ? 'نطاقات المحافظات الساحلية المصرية المعرّفة في المنصة (11 محافظة)'
                : 'Defined Egyptian Coastal Governorates Study Envelopes (11)'}
            </div>
            <div className="text-[11px] text-[var(--nexus-muted)] mt-0.5">
              {lang === 'ar'
                ? 'مضمنة تلقائياً في حزم تصدير Shapefile و KMZ و GeoJSON و Google Earth Engine.'
                : 'Automatically included in Shapefile ZIP, KMZ, KML, GeoJSON, CSV+WKT, and GEE export packages.'}
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <a
              href={api.getStudyAreaExportUrl('governorates', 'shapefile')}
              download
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-[#22C55E] text-[var(--nexus-text)]"
            >
              <Download className="w-3.5 h-3.5 text-[#22C55E]" />
              SHP (.zip)
            </a>
            <a
              href={api.getStudyAreaExportUrl('governorates', 'kmz')}
              download
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-[#38BDF8] text-[var(--nexus-text)]"
            >
              <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
              KMZ
            </a>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)] bg-[var(--nexus-elevated)]/60">
                <th className="py-2.5 px-4 text-start font-medium">Code</th>
                <th className="py-2.5 px-4 text-start font-medium">{lang === 'ar' ? 'المحافظة الساحلية' : 'Governorate'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{lang === 'ar' ? 'الساحل' : 'Coast'}</th>
                <th className="py-2.5 px-4 text-end font-medium">{lang === 'ar' ? 'طول الساحل (كم)' : 'Coastline (km)'}</th>
                <th className="py-2.5 px-4 text-end font-medium">{lang === 'ar' ? 'نطاق الدراسة (كم²)' : 'Coastal Area (km²)'}</th>
                <th className="py-2.5 px-4 text-start font-medium">{lang === 'ar' ? 'المحاور الرئيسية' : 'Key Coastal Hubs'}</th>
                <th className="py-2.5 px-4 text-end font-medium">BBOX (WGS84)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nexus-border)]/70">
              {EGYPT_COASTAL_GOVERNORATES.map((g) => (
                <tr key={g.id} className="hover:bg-[var(--nexus-elevated)]/50">
                  <td className="py-2 px-4 font-mono text-[var(--nexus-accent)] font-medium">{g.code}</td>
                  <td className="py-2 px-4 font-medium text-[var(--nexus-text)]">
                    {lang === 'ar' ? g.name_ar : g.name_en}
                  </td>
                  <td className="py-2 px-4 text-[var(--nexus-text-soft)]">
                    {g.coast_type === 'red_sea' ? t('red_sea', lang) : t('mediterranean', lang)}
                  </td>
                  <td className="py-2 px-4 text-end font-mono tabular-nums text-[var(--nexus-text)]">
                    {g.coastline_km}
                  </td>
                  <td className="py-2 px-4 text-end font-mono tabular-nums text-[var(--nexus-text-soft)]">
                    {g.coastal_area_km2.toLocaleString()}
                  </td>
                  <td className="py-2 px-4 text-[var(--nexus-muted)]">
                    {lang === 'ar' ? g.hubs_ar : g.hubs_en}
                  </td>
                  <td className="py-2 px-4 text-end font-mono text-[10.5px] text-[var(--nexus-muted)] tabular-nums">
                    [{g.bbox.join(', ')}]
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
