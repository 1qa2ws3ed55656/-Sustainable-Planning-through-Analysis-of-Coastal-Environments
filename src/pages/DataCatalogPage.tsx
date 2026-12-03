import { AlertTriangle, CheckCircle2, Download, FileUp, Link2, Trash2, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import { CRITERION_CATEGORIES } from '../shared/mcda.ts';
import type {
  CriterionCategoryKey,
  Language,
  ProjectSettings,
  SpatialDataset,
} from '../shared/types.ts';

interface DataCatalogPageProps {
  lang: Language;
  settings: ProjectSettings;
  datasets: SpatialDataset[];
  onRefresh: () => Promise<void>;
}

export function DataCatalogPage({ lang, settings, datasets, onRefresh }: DataCatalogPageProps) {
  const mode = settings.operating_mode;
  const modeDatasets = datasets.filter((d) => d.data_mode === mode);

  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<CriterionCategoryKey | 'reference'>('coastal');
  const [dataSource, setDataSource] = useState('');
  const [acqDate, setAcqDate] = useState(new Date().toISOString().slice(0, 10));
  const [resolution, setResolution] = useState('10m / Vector');
  const [crs, setCrs] = useState('EPSG:4326');
  const [notes, setNotes] = useState('');
  const [uploading, setUploading] = useState(false);
  const [bindingId, setBindingId] = useState<string | null>(null);
  const [bindMessage, setBindMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedDataset, setSelectedDataset] = useState<SpatialDataset | null>(
    modeDatasets[0] || null
  );

  useEffect(() => {
    setSelectedDataset((prev) => {
      if (prev && modeDatasets.some((d) => d.id === prev.id)) {
        return modeDatasets.find((d) => d.id === prev.id) || null;
      }
      return modeDatasets[0] || null;
    });
  }, [mode, datasets]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Please select a geospatial file (.geojson, .zip, .csv, .kml, .tif, .gpkg).');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('name', name.trim() || file.name);
      fd.append('category', category);
      fd.append('data_source', dataSource.trim() || 'User Uploaded Geospatial Dataset');
      fd.append('acquisition_date', acqDate);
      fd.append('spatial_resolution', resolution);
      fd.append('crs', crs);
      fd.append('data_mode', mode);
      fd.append('metadata_notes', notes.trim());

      const created = await api.uploadDataset(fd);
      setSelectedDataset(created);
      setFile(null);
      setName('');
      setDataSource('');
      setNotes('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload or validation failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadSampleGeoJSON = () => {
    const sample = {
      type: 'FeatureCollection',
      crs: { type: 'name', properties: { name: 'EPSG:4326' } },
      features: [
        {
          type: 'Feature',
          properties: {
            site_name: 'Safaga Coastal Field Survey Point',
            elevation_m: 15.2,
            slope_deg: 2.6,
            shoreline_m: 290,
          },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [33.935, 26.71],
                [33.965, 26.71],
                [33.965, 26.735],
                [33.935, 26.735],
                [33.935, 26.71],
              ],
            ],
          },
        },
      ],
    };
    const blob = new Blob([JSON.stringify(sample, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'egypt_red_sea_sample.geojson';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadSampleWadiGeoJSON = () => {
    const sampleWadis = {
      type: 'FeatureCollection',
      crs: { type: 'name', properties: { name: 'EPSG:4326' } },
      features: [
        {
          type: 'Feature',
          properties: {
            wadi_name_en: 'Wadi Custom Safaga Branch',
            wadi_name_ar: 'وادي سفاجا الفرعي المخصص',
            strahler_order: 3,
            catchment_km2: 380,
            flood_risk_class: 'High Flash-Flood Hazard',
          },
          geometry: {
            type: 'LineString',
            coordinates: [
              [33.62, 26.78],
              [33.78, 26.77],
              [33.91, 26.76],
              [33.96, 26.75],
            ],
          },
        },
        {
          type: 'Feature',
          properties: {
            wadi_name_en: 'Wadi Custom Marsa Alam Wash',
            wadi_name_ar: 'مخر سيل مرسى علم المخصص',
            strahler_order: 4,
            catchment_km2: 920,
            flood_risk_class: 'Severe Flash-Flood Hazard',
          },
          geometry: {
            type: 'LineString',
            coordinates: [
              [34.38, 25.09],
              [34.62, 25.11],
              [34.81, 25.12],
              [34.89, 25.125],
            ],
          },
        },
      ],
    };
    const blob = new Blob([JSON.stringify(sampleWadis, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'egypt_custom_wadis_sample.geojson';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleBindDataset = async (ds: SpatialDataset) => {
    setBindingId(ds.id);
    setError(null);
    setBindMessage(null);
    try {
      const res = await api.bindDataset(ds.id);
      setSelectedDataset(res.dataset);
      setBindMessage(
        lang === 'ar'
          ? `تم ربط "${ds.name}" بنجاح: تم تحديث مؤشرات ${res.updated_sites_count} موقع وربط ${res.linked_criteria_count} معيار ملاءمة.`
          : `Bound "${ds.name}": ${res.summary}`
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Binding failed.');
    } finally {
      setBindingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteDataset(id);
    if (selectedDataset?.id === id) setSelectedDataset(null);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'فهرس وإدارة البيانات المكانية' : 'Spatial Data Catalog & Validation Pipeline'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1">
            {lang === 'ar'
              ? 'رفع والتحقق من ملفات DEM (GeoTIFF) وشبكات الأودية (Shapefile ZIP / GeoJSON / KML) وربطها مباشرة بمحرك الملاءمة المكانية والمواقع المرشحة.'
              : 'Upload and validate DEM (GeoTIFF), Wadi drainage networks (Shapefile ZIP, GeoJSON, KML), GeoPackage, and CSV datasets — then bind them directly to candidate sites & MCDA criteria.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleDownloadSampleWadiGeoJSON}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-teal)]"
          >
            <Download className="w-3.5 h-3.5 text-[var(--nexus-teal)]" />
            {lang === 'ar' ? 'قالب أودية GeoJSON' : 'Sample Wadis GeoJSON'}
          </button>
          <button
            onClick={handleDownloadSampleGeoJSON}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
          >
            <Download className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
            {lang === 'ar' ? 'قالب DEM / موقع GeoJSON' : 'Sample Site/DEM GeoJSON'}
          </button>
        </div>
      </div>

      {bindMessage && (
        <div className="p-3 rounded-md bg-[#0D2322] border border-[#22C55E]/40 text-xs text-[#86EFAC] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{bindMessage}</span>
        </div>
      )}

      {/* Upload & Validation Form */}
      <form
        onSubmit={handleUpload}
        className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <div className="font-semibold text-sm text-[var(--nexus-text)] flex items-center gap-2">
            <FileUp className="w-4 h-4 text-[var(--nexus-accent)]" />
            {lang === 'ar' ? 'رفع مجموعة بيانات مكانية جديدة' : 'Upload & Validate Geospatial Dataset'}
          </div>
          <span className="font-mono text-[11px] text-[var(--nexus-muted)]">
            Target Mode: {mode.toUpperCase()} · Max 20 MB
          </span>
        </div>

        {error && (
          <div className="p-2.5 rounded bg-red-950/60 border border-red-700 text-red-200">{error}</div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2">
            <label className="block text-[var(--nexus-muted)] mb-1">
              Geospatial File (.geojson, .zip Shapefile, .csv, .kml, .tif/.tiff, .gpkg) *
            </label>
            <input
              type="file"
              accept=".geojson,.json,.zip,.csv,.kml,.tif,.tiff,.gpkg"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setFile(f);
                if (f && !name) setName(f.name.replace(/\.[^.]+$/, ''));
              }}
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-1.5 text-[var(--nexus-text)] file:me-3 file:py-1 file:px-3 file:rounded file:border-0 file:bg-[var(--nexus-elevated)] file:text-[var(--nexus-accent)] file:text-xs"
            />
          </div>
          <div>
            <label className="block text-[var(--nexus-muted)] mb-1">Dataset Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Marsa Alam DEM 30m"
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
            />
          </div>
          <div>
            <label className="block text-[var(--nexus-muted)] mb-1">Suitability Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CriterionCategoryKey | 'reference')}
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
            >
              {CRITERION_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {lang === 'ar' ? c.label_ar : c.label_en}
                </option>
              ))}
              <option value="reference">Reference / Base Layer</option>
            </select>
          </div>
          <div>
            <label className="block text-[var(--nexus-muted)] mb-1">Data Source / Authority</label>
            <input
              value={dataSource}
              onChange={(e) => setDataSource(e.target.value)}
              placeholder="e.g., Sentinel-2 ESA / EEAA / Field Survey"
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
            />
          </div>
          <div>
            <label className="block text-[var(--nexus-muted)] mb-1">Declared CRS</label>
            <select
              value={crs}
              onChange={(e) => setCrs(e.target.value)}
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)] font-mono"
            >
              <option value="EPSG:4326">EPSG:4326 (WGS84 Geographic)</option>
              <option value="EPSG:32636">EPSG:32636 (WGS84 / UTM Zone 36N — Red Sea)</option>
              <option value="EPSG:32635">EPSG:32635 (WGS84 / UTM Zone 35N — West Med)</option>
              <option value="EPSG:3857">EPSG:3857 (Web Mercator)</option>
            </select>
          </div>
          <div>
            <label className="block text-[var(--nexus-muted)] mb-1">Acquisition Date</label>
            <input
              type="date"
              value={acqDate}
              onChange={(e) => setAcqDate(e.target.value)}
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)] font-mono"
            />
          </div>
          <div>
            <label className="block text-[var(--nexus-muted)] mb-1">Spatial Resolution</label>
            <input
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
              placeholder="30m / 10m / Vector"
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
            />
          </div>
          <div>
            <label className="block text-[var(--nexus-muted)] mb-1">Metadata Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Preprocessing history, datum notes..."
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={uploading || !file}
            className="px-4 py-2 rounded-md bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium hover:bg-[var(--nexus-accent-hover)] disabled:opacity-40"
          >
            {uploading
              ? lang === 'ar'
                ? 'جاري الفحص والتحقق...'
                : 'Validating Dataset...'
              : lang === 'ar'
                ? 'رفع والتحقق المكاني'
                : 'Upload & Validate'}
          </button>
        </div>
      </form>

      {/* Datasets Catalog Table + Validation Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--nexus-border)] flex items-center justify-between">
            <div className="text-sm font-semibold text-[var(--nexus-text)]">
              {lang === 'ar' ? 'البيانات المكانية المسجلة' : 'Cataloged Datasets'} ({modeDatasets.length})
            </div>
            <div className="text-xs text-[var(--nexus-muted)] font-mono">{mode.toUpperCase()}</div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)] bg-[var(--nexus-elevated)]/60">
                  <th className="py-2.5 px-4 text-start font-medium">Dataset</th>
                  <th className="py-2.5 px-3 text-start font-medium">Format</th>
                  <th className="py-2.5 px-3 text-start font-medium">CRS</th>
                  <th className="py-2.5 px-3 text-end font-medium">Features</th>
                  <th className="py-2.5 px-3 text-start font-medium">Status</th>
                  <th className="py-2.5 px-3 text-end font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nexus-border)]/70">
                {modeDatasets.map((ds) => (
                  <tr
                    key={ds.id}
                    onClick={() => setSelectedDataset(ds)}
                    className={`cursor-pointer transition-colors ${
                      selectedDataset?.id === ds.id ? 'bg-[var(--nexus-elevated)]' : 'hover:bg-[var(--nexus-elevated)]/50'
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[var(--nexus-text)]">{ds.name}</div>
                      <div className="text-[11px] text-[var(--nexus-muted)]">
                        {ds.category} · {ds.acquisition_date} · {ds.spatial_resolution}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[var(--nexus-text-soft)]">{ds.format}</td>
                    <td className="py-2.5 px-3 font-mono text-[var(--nexus-accent)]">{ds.crs}</td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums text-[var(--nexus-text-soft)]">
                      {ds.feature_count.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          ds.quality_status === 'verified'
                            ? 'text-[#22C55E]'
                            : ds.quality_status === 'illustrative'
                              ? 'text-[var(--nexus-accent)]'
                              : ds.quality_status === 'warning'
                                ? 'text-[#F59E0B]'
                                : 'text-[#EF4444]'
                        }`}
                      >
                        {ds.quality_status === 'rejected' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : ds.quality_status === 'warning' ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {ds.processing_status} / {ds.quality_status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleBindDataset(ds);
                          }}
                          disabled={
                            bindingId === ds.id ||
                            ds.processing_status === 'failed' ||
                            ds.quality_status === 'rejected'
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] transition-colors disabled:opacity-40 whitespace-nowrap ${
                            ds.is_bound_to_analysis
                              ? 'bg-[#0D2322] border-[#22C55E]/50 text-[#22C55E] hover:border-[#22C55E]'
                              : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-accent)] hover:border-[var(--nexus-accent)]'
                          }`}
                          title={lang === 'ar' ? 'ربط بالتحليل والمواقع المرشحة' : 'Bind to Sites & MCDA'}
                        >
                          <Link2 className="w-3 h-3" />
                          {bindingId === ds.id
                            ? '...'
                            : ds.is_bound_to_analysis
                              ? lang === 'ar'
                                ? 'إعادة ربط'
                                : 'Re-Bind'
                              : lang === 'ar'
                                ? 'ربط بالتحليل'
                                : 'Bind'}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(ds.id);
                          }}
                          className="p-1 text-[var(--nexus-muted)] hover:text-[#EF4444]"
                          title="Remove dataset"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {modeDatasets.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[var(--nexus-muted)]">
                      {lang === 'ar'
                        ? 'لا توجد بيانات مرفوعة في الوضع البحثي بعد. قم برفع ملف GeoJSON أو Shapefile أو GeoTIFF أعلاه.'
                        : 'No datasets uploaded in Research Mode yet. Upload a validated geospatial file above.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Metadata & Validation Inspector */}
        <div className="xl:col-span-4 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-4 text-xs">
          <div className="font-semibold text-sm text-[var(--nexus-text)] border-b border-[var(--nexus-border)] pb-2.5">
            {lang === 'ar' ? 'تقرير التحقق والميتاداتا' : 'Validation & Metadata Inspector'}
          </div>
          {selectedDataset ? (
            <div className="space-y-3">
              <div>
                <div className="text-[var(--nexus-text)] font-semibold text-sm">{selectedDataset.name}</div>
                <div className="text-[var(--nexus-muted)] mt-0.5">{selectedDataset.data_source}</div>
              </div>

              <div className="divide-y divide-[var(--nexus-border)] border border-[var(--nexus-border)] rounded bg-[var(--nexus-elevated)]">
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-[var(--nexus-muted)]">Geometry</span>
                  <span className="font-mono text-[var(--nexus-text)]">{selectedDataset.geometry_type}</span>
                </div>
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-[var(--nexus-muted)]">CRS</span>
                  <span className="font-mono text-[var(--nexus-accent)]">{selectedDataset.crs}</span>
                </div>
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-[var(--nexus-muted)]">Resolution</span>
                  <span className="font-mono text-[var(--nexus-text)]">{selectedDataset.spatial_resolution}</span>
                </div>
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-[var(--nexus-muted)]">Acquired</span>
                  <span className="font-mono text-[var(--nexus-text)]">{selectedDataset.acquisition_date}</span>
                </div>
                <div className="px-3 py-2">
                  <div className="text-[var(--nexus-muted)] mb-1">Bounding Box (WGS84)</div>
                  <div className="font-mono text-[11px] text-[var(--nexus-text)]">
                    {selectedDataset.bbox ? `[${selectedDataset.bbox.join(', ')}]` : 'Not georeferenced'}
                  </div>
                </div>
                <div className="px-3 py-2">
                  <div className="text-[var(--nexus-muted)] mb-1">Attribute Fields</div>
                  <div className="font-mono text-[11px] text-[var(--nexus-text)]">
                    {selectedDataset.attribute_fields.length > 0
                      ? selectedDataset.attribute_fields.join(' · ')
                      : 'None'}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--nexus-border)]">
                <button
                  onClick={() => handleBindDataset(selectedDataset)}
                  disabled={
                    bindingId === selectedDataset.id ||
                    selectedDataset.processing_status === 'failed' ||
                    selectedDataset.quality_status === 'rejected'
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold hover:bg-[var(--nexus-accent-hover)] disabled:opacity-40"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {bindingId === selectedDataset.id
                    ? lang === 'ar'
                      ? 'جاري الحساب والربط المكاني...'
                      : 'Computing Spatial Binding...'
                    : lang === 'ar'
                      ? 'ربط هذه الطبقة بالمواقع المرشحة ومحرك MCDA'
                      : 'Bind Dataset to Candidate Sites & MCDA'}
                </button>
                {selectedDataset.bound_summary && (
                  <div className="text-[11px] text-[#22C55E] font-mono bg-[var(--nexus-elevated)] border border-[#22C55E]/30 rounded p-2">
                    {selectedDataset.bound_summary}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-[var(--nexus-text-soft)] font-medium">Validation Log</div>
                <ul className="space-y-1 text-[var(--nexus-muted)] bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3">
                  {selectedDataset.validation_messages.map((m, i) => (
                    <li key={i} className="leading-relaxed">
                      • {m}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="text-[var(--nexus-muted)]">Select a dataset to inspect its validation report.</div>
          )}
        </div>
      </div>
    </div>
  );
}
