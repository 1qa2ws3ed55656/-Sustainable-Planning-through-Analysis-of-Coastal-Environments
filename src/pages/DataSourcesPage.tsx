import { CheckCircle2, Globe, Plus, Radio, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import type { DataSourceConfig, Language } from '../shared/types.ts';

interface DataSourcesPageProps {
  lang: Language;
  dataSources: DataSourceConfig[];
  onRefresh: () => Promise<void>;
}

export function DataSourcesPage({ lang, dataSources, onRefresh }: DataSourcesPageProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [provider, setProvider] = useState('');
  const [protocol, setProtocol] = useState<DataSourceConfig['protocol']>('OGC WMS');
  const [endpoint, setEndpoint] = useState('');
  const [crs, setCrs] = useState('EPSG:4326');
  const [attribution, setAttribution] = useState('');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [probeResult, setProbeResult] = useState<
    Record<string, { reachable: boolean; detail: string }>
  >({});
  const [error, setError] = useState<string | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.addDataSource({
        name: name.trim(),
        provider: provider.trim(),
        protocol,
        endpoint_url: endpoint.trim(),
        crs,
        attribution: attribution.trim() || provider.trim(),
        requires_credentials: protocol === 'GEE',
      });
      setShowAdd(false);
      setName('');
      setProvider('');
      setEndpoint('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register OGC data source.');
    }
  };

  const handleProbe = async (src: DataSourceConfig) => {
    setTestingId(src.id);
    try {
      const res = await api.testOgcEndpoint(src.endpoint_url, src.protocol);
      setProbeResult((prev) => ({
        ...prev,
        [src.id]: {
          reachable: res.reachable,
          detail: res.reachable
            ? `HTTP ${res.http_status} (${res.content_type})`
            : res.error || `HTTP ${res.http_status || 'Unavailable'}`,
        },
      }));
    } catch (err) {
      setProbeResult((prev) => ({
        ...prev,
        [src.id]: {
          reachable: false,
          detail: err instanceof Error ? err.message : 'Probe failed',
        },
      }));
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
            {lang === 'ar'
              ? 'مصادر البيانات والميتاداتا والربط مع خدمات OGC'
              : 'Remote Sensing Data Sources, Provenance & OGC Connectors'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1">
            {lang === 'ar'
              ? 'ربط وتوثيق Sentinel-2 و Landsat و DEM و Google Earth Engine وخدمات OGC WMS/WFS/WMTS مع الشفافية الكاملة حول توفر الاتصال.'
              : 'Integration registry for Sentinel-2, Landsat, Copernicus DEM, Egyptian official registries, Google Earth Engine, and OGC WMS/WFS/WMTS/XYZ endpoints.'}
          </p>
        </div>

        <button
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] hover:bg-[var(--nexus-accent-hover)]"
        >
          <Plus className="w-4 h-4" />
          {lang === 'ar' ? 'إضافة خدمة OGC / XYZ' : 'Register OGC / XYZ Service'}
        </button>
      </div>

      {/* Transparency Statement */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-4 flex items-start gap-3 text-xs text-[var(--nexus-text-soft)]">
        <ShieldAlert className="w-4 h-4 text-[var(--nexus-accent)] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {lang === 'ar'
            ? 'لا تعرض المنصة أي بيانات محاكاة على أنها رصد فضائي حقيقي. المصادر التي تتطلب مفاتيح وصول (مثل Sentinel-2 Copernicus أو Google Earth Engine) تُوسم بوضوح كـ "غير مُهيأة" حتى يتم ربط بيانات الاعتماد على الخادم أو رفع ملفات GeoTIFF الموثقة في فهرس البيانات.'
            : 'Zero Fabricated Satellite Observations: External archives requiring credentials (Copernicus Sentinel-2, USGS Landsat, Google Earth Engine, Official Egyptian Registries) are explicitly marked Unavailable/Unconfigured until credentials are supplied on the server or verified GeoTIFF/Shapefile assets are uploaded.'}
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-950/60 border border-red-700 text-xs text-red-200">{error}</div>
      )}

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="bg-[var(--nexus-surface)] border border-[var(--nexus-accent)]/50 rounded-lg p-5 space-y-3 text-xs"
        >
          <div className="font-semibold text-sm text-[var(--nexus-text)]">Register Custom OGC / XYZ Spatial Service</div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Service Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., GEBCO Coastal Bathymetry WMS"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Provider / Agency *</label>
              <input
                required
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="e.g., GEBCO / NOAA / GeoServer"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Protocol</label>
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as DataSourceConfig['protocol'])}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              >
                <option value="OGC WMS">OGC WMS</option>
                <option value="OGC WFS">OGC WFS</option>
                <option value="OGC WMTS">OGC WMTS</option>
                <option value="XYZ">XYZ Tiles</option>
                <option value="GEE">Google Earth Engine</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[var(--nexus-muted)] mb-1">Endpoint URL *</label>
              <input
                required
                type="url"
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                placeholder="https://example.org/geoserver/wms"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 font-mono text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">CRS</label>
              <input
                value={crs}
                onChange={(e) => setCrs(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 font-mono text-[var(--nexus-text)]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3.5 py-2 rounded border border-[var(--nexus-border)] text-[var(--nexus-text-soft)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium"
            >
              Save Connector
            </button>
          </div>
        </form>
      )}

      {/* Registry Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {dataSources.map((src) => {
          const probe = probeResult[src.id];
          return (
            <div
              key={src.id}
              className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-3 text-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-[var(--nexus-accent)] text-[11px]">
                    {src.protocol} · {src.crs} · {src.resolution}
                  </div>
                  <h2 className="text-sm font-semibold text-[var(--nexus-text)] mt-0.5">{src.name}</h2>
                  <div className="text-[var(--nexus-muted)] mt-0.5">{src.provider}</div>
                </div>
                <div className="text-end shrink-0">
                  <span
                    className={`font-medium ${
                      src.connection_status === 'available'
                        ? 'text-[#22C55E]'
                        : src.connection_status === 'sample_mode_only'
                          ? 'text-[#F59E0B]'
                          : 'text-[var(--nexus-muted)]'
                    }`}
                  >
                    {src.connection_status === 'available'
                      ? 'Available'
                      : src.connection_status === 'sample_mode_only'
                        ? 'Sample Mode Only'
                        : 'Unavailable (Credentials Required)'}
                  </span>
                </div>
              </div>

              <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl px-3 py-2 font-mono text-[11px] text-[var(--nexus-text-soft)] break-all">
                {src.endpoint_url}
              </div>

              <div className="space-y-1 text-[var(--nexus-muted)]">
                <div>
                  <span className="text-[var(--nexus-text-soft)]">Temporal Coverage:</span> {src.temporal_coverage}
                </div>
                <div>
                  <span className="text-[var(--nexus-text-soft)]">Attribution:</span> {src.attribution}
                </div>
                <div>
                  <span className="text-[var(--nexus-text-soft)]">Limitations:</span> {src.limitations}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--nexus-border)]">
                {probe ? (
                  <span
                    className={`inline-flex items-center gap-1.5 font-mono text-[11px] ${
                      probe.reachable ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                    }`}
                  >
                    {probe.reachable ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Radio className="w-3.5 h-3.5" />}
                    {probe.detail}
                  </span>
                ) : (
                  <span className="text-[11px] text-[var(--nexus-muted)]">
                    {src.requires_credentials ? 'Requires server environment credentials' : 'Public open tile/service endpoint'}
                  </span>
                )}

                {src.endpoint_url.startsWith('http') && !src.endpoint_url.includes('{z}') && (
                  <button
                    onClick={() => handleProbe(src)}
                    disabled={testingId === src.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
                  >
                    <Globe className="w-3 h-3 text-[var(--nexus-accent)]" />
                    {testingId === src.id ? 'Testing...' : 'Test Endpoint'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
