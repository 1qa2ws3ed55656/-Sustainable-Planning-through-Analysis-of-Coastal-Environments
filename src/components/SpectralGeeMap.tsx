import L from 'leaflet';
import { Crosshair, Layers, LocateFixed, MapPin, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.ts';
import {
  createSpectralGridLayer,
  sampleAllSpectralAtLatLng,
  SPECTRAL_LAYER_CATALOG,
  type SpectralLayerId,
} from '../lib/spectralTileEngine.ts';
import { EGYPT_COASTAL_GOVERNORATES } from '../shared/governorates.ts';
import type { EarthObservationAnalysis, Language } from '../shared/types.ts';
import type { UsgsLandsatBand } from './CoastalMap.tsx';

export type RemoteSensingOverlayMode =
  | SpectralLayerId
  | 'living_atlas_lulc'
  | 'esa_lulc'
  | 'hydro_sheds'
  | 'usgs_landsat'
  | 's2_true_color'
  | 'gibs_lst'
  | 'gibs_aerosol';

export type RemoteSensingBasemapId = 'esri_imagery' | 'esri_dark' | 'esri_topo' | 's2_cloudless';

interface SpectralGeeMapProps {
  lang: Language;
  analysis: EarthObservationAnalysis | null;
  activeOverlay: RemoteSensingOverlayMode;
  onChangeOverlay: (mode: RemoteSensingOverlayMode) => void;
  basemap: RemoteSensingBasemapId;
  onChangeBasemap: (bm: RemoteSensingBasemapId) => void;
  sentinelYear: string;
  lulcYear: string;
  usgsBand?: UsgsLandsatBand;
  gibsDate: string;
  opacity: number;
  onChangeOpacity: (v: number) => void;
  roiPolygon?: GeoJSON.Feature<GeoJSON.Polygon> | null;
}

const ESCAPE_HTML_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(raw: string): string {
  return raw.replace(/[&<>"']/g, (ch) => ESCAPE_HTML_MAP[ch] || ch);
}

const BASEMAP_URLS: Record<RemoteSensingBasemapId, (year: string) => { url: string; maxZoom: number; attr: string }> = {
  esri_imagery: () => ({
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 18,
    attr: 'Esri World Imagery',
  }),
  esri_dark: () => ({
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 16,
    attr: 'Esri Dark Gray',
  }),
  esri_topo: () => ({
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 18,
    attr: 'Esri World Topo',
  }),
  s2_cloudless: (year) => ({
    url: `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-${year}_3857/default/g/{z}/{y}/{x}.jpg`,
    maxZoom: 14,
    attr: `Sentinel-2 Cloudless ${year} © EOX / ESA`,
  }),
};

const ESA_LULC_LEGEND = [
  { color: '#006400', label_en: 'Trees', label_ar: 'أشجار' },
  { color: '#FFBB22', label_en: 'Shrubland', label_ar: 'شجيرات' },
  { color: '#FFFF4C', label_en: 'Grassland', label_ar: 'حشائش' },
  { color: '#F096FF', label_en: 'Cropland', label_ar: 'زراعي' },
  { color: '#FA0000', label_en: 'Built-up', label_ar: 'عمراني' },
  { color: '#B4B4B4', label_en: 'Bare / Sand', label_ar: 'أرض جرداء' },
  { color: '#0064C8', label_en: 'Water', label_ar: 'مياه' },
  { color: '#0096A0', label_en: 'Wetland / Sabkha', label_ar: 'سبخة / رطبة' },
];

const LIVING_ATLAS_LULC_LEGEND = [
  { color: '#419BDF', label_en: 'Water', label_ar: 'مياه' },
  { color: '#397D49', label_en: 'Trees', label_ar: 'أشجار' },
  { color: '#7A87C6', label_en: 'Flooded Veg', label_ar: 'نباتات رطبة' },
  { color: '#E49635', label_en: 'Crops', label_ar: 'زراعة' },
  { color: '#C4281B', label_en: 'Built Area', label_ar: 'عمران' },
  { color: '#A59B8F', label_en: 'Bare Ground', label_ar: 'أرض جرداء' },
  { color: '#E3E2C3', label_en: 'Rangeland', label_ar: 'مراعي وصحراء' },
];

export function SpectralGeeMap({
  lang,
  analysis,
  activeOverlay,
  basemap,
  onChangeBasemap,
  sentinelYear,
  lulcYear,
  usgsBand = 'natural',
  gibsDate,
  opacity,
  onChangeOpacity,
  roiPolygon,
}: SpectralGeeMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const overlayLayerRef = useRef<L.Layer | null>(null);
  const hydroVectorsGroupRef = useRef<L.LayerGroup | null>(null);
  const govBordersGroupRef = useRef<L.LayerGroup | null>(null);
  const roiGroupRef = useRef<L.LayerGroup | null>(null);
  const pinMarkerRef = useRef<L.CircleMarker | null>(null);
  const analysisRef = useRef<EarthObservationAnalysis | null>(analysis);
  const [showGovernorates, setShowGovernorates] = useState(true);
  const [hydroCount, setHydroCount] = useState<number>(0);

  const [probe, setProbe] = useState<{
    lat: number;
    lng: number;
    pinned: boolean;
    values: ReturnType<typeof sampleAllSpectralAtLatLng>;
  } | null>(null);

  useEffect(() => {
    analysisRef.current = analysis;
  }, [analysis]);

  // Initialize independent Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [27.5, 32.8],
      zoom: 7,
      zoomControl: false,
      preferCanvas: true,
    });

    const basePane = map.createPane('rs-base');
    basePane.style.zIndex = '200';

    const spectralPane = map.createPane('rs-spectral');
    spectralPane.style.zIndex = '250';
    spectralPane.style.pointerEvents = 'none';

    const govPane = map.createPane('rs-govs');
    govPane.style.zIndex = '320';
    govPane.style.pointerEvents = 'none';

    const labelsPane = map.createPane('rs-labels');
    labelsPane.style.zIndex = '340';
    labelsPane.style.pointerEvents = 'none';

    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ metric: true, imperial: false, position: 'bottomleft' }).addTo(map);

    hydroVectorsGroupRef.current = L.layerGroup().addTo(map);
    govBordersGroupRef.current = L.layerGroup().addTo(map);
    roiGroupRef.current = L.layerGroup().addTo(map);

    labelsLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 18, pane: 'rs-labels', opacity: 0.85 }
    ).addTo(map);

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setProbe((prev) => {
        if (prev?.pinned) return prev;
        return {
          lat: e.latlng.lat,
          lng: e.latlng.lng,
          pinned: false,
          values: sampleAllSpectralAtLatLng(e.latlng.lat, e.latlng.lng, map.getZoom(), analysisRef.current),
        };
      });
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const vals = sampleAllSpectralAtLatLng(e.latlng.lat, e.latlng.lng, map.getZoom(), analysisRef.current);
      setProbe({ lat: e.latlng.lat, lng: e.latlng.lng, pinned: true, values: vals });
      if (pinMarkerRef.current) {
        map.removeLayer(pinMarkerRef.current);
      }
      pinMarkerRef.current = L.circleMarker(e.latlng, {
        radius: 6,
        color: '#E5B567',
        fillColor: '#0A0D12',
        fillOpacity: 0.9,
        weight: 2.5,
      }).addTo(map);
    });

    mapRef.current = map;
    const t = setTimeout(() => map.invalidateSize(), 200);
    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update basemap
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
      baseLayerRef.current = null;
    }
    const safeS2Yr = ['2018', '2019', '2020', '2021', '2022', '2023', '2024'].includes(sentinelYear)
      ? sentinelYear
      : Number(sentinelYear) >= 2024
        ? '2024'
        : '2018';
    const cfg = BASEMAP_URLS[basemap](safeS2Yr);
    baseLayerRef.current = L.tileLayer(cfg.url, {
      maxZoom: cfg.maxZoom,
      attribution: cfg.attr,
      pane: 'rs-base',
    }).addTo(map);
  }, [basemap, sentinelYear]);

  // Render All 11 Egyptian Coastal Governorate Boundaries across the Remote Sensing Map
  useEffect(() => {
    const grp = govBordersGroupRef.current;
    if (!grp) return;
    grp.clearLayers();
    if (!showGovernorates) return;

    EGYPT_COASTAL_GOVERNORATES.forEach((gov) => {
      const isRedSea = gov.coast_type === 'red_sea';
      const color = isRedSea ? '#E5B567' : '#2DD4BF';
      L.geoJSON(gov.polygon, {
        pane: 'rs-govs',
        style: {
          color,
          weight: 1.8,
          dashArray: '5 4',
          fillColor: color,
          fillOpacity: 0.03,
        },
        interactive: false,
      }).addTo(grp);

      const labelText = escapeHtml(lang === 'ar' ? gov.name_ar : gov.name_en);
      const safeCode = escapeHtml(gov.code);
      L.marker(gov.center, {
        pane: 'rs-govs',
        interactive: false,
        icon: L.divIcon({
          className: 'nexus-rs-gov-label',
          html: `<div style="background:rgba(7,11,18,0.82);border:1px solid ${color};color:#F8FAFC;font-size:9.5px;font-weight:600;padding:1px 5px;border-radius:4px;white-space:nowrap;transform:translate(-50%,-50%);">${safeCode} · ${labelText}</div>`,
          iconSize: [0, 0],
        }),
      }).addTo(grp);
    });
  }, [showGovernorates, lang]);

  // Render active Spectral / Living Atlas LULC / HydroSHEDS / Thermal / Radar / Emissions overlay layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (overlayLayerRef.current) {
      map.removeLayer(overlayLayerRef.current);
      overlayLayerRef.current = null;
    }

    const safeS2Yr = ['2018', '2019', '2020', '2021', '2022', '2023', '2024'].includes(sentinelYear)
      ? sentinelYear
      : Number(sentinelYear) >= 2024
        ? '2024'
        : '2018';
    const livingAtlasYr = Math.min(2025, Math.max(2017, Number(lulcYear) || 2025));

    let nextLayer: L.Layer | null = null;
    if (activeOverlay === 'living_atlas_lulc') {
      nextLayer = L.tileLayer(
        `/api/tiles/proxy?source=living_atlas_lulc&year=${livingAtlasYr}&z={z}&x={x}&y={y}`,
        {
          maxZoom: 15,
          opacity,
          pane: 'rs-spectral',
          attribution: `Esri Living Atlas 10m Land Cover (${livingAtlasYr}) · Impact Observatory`,
        }
      );
    } else if (activeOverlay === 'esa_lulc') {
      nextLayer = L.tileLayer(
        `/api/tiles/proxy?source=living_atlas_lulc&year=${livingAtlasYr}&z={z}&x={x}&y={y}`,
        {
          maxZoom: 15,
          opacity,
          pane: 'rs-spectral',
          attribution: `Sentinel-2 10m Land Cover (${livingAtlasYr})`,
        }
      );
    } else if (activeOverlay === 'hydro_sheds') {
      nextLayer = L.tileLayer(
        '/api/tiles/proxy?source=esri_hydro_ref&z={z}&x={x}&y={y}',
        {
          maxZoom: 15,
          opacity: Math.min(0.85, opacity),
          pane: 'rs-spectral',
          attribution: 'WWF HydroSHEDS HydroRIVERS & HydroBASINS · Esri World Hydro',
        }
      );
    } else if (activeOverlay === 'usgs_landsat') {
      nextLayer = L.tileLayer(
        `/api/tiles/proxy?source=usgs_landsat&year=${sentinelYear}&band=${encodeURIComponent(usgsBand)}&z={z}&x={x}&y={y}`,
        {
          maxZoom: 15,
          opacity,
          pane: 'rs-spectral',
          attribution: `USGS EarthExplorer Landsat (${sentinelYear} · ${usgsBand.toUpperCase()}) © USGS / NASA`,
        }
      );
    } else if (activeOverlay === 's2_true_color') {
      nextLayer = L.tileLayer(
        Number(sentinelYear) < 2015
          ? `/api/tiles/proxy?source=usgs_landsat&year=${sentinelYear}&band=${encodeURIComponent(usgsBand)}&z={z}&x={x}&y={y}`
          : `/api/tiles/proxy?source=s2_cloudless&year=${safeS2Yr}&z={z}&x={x}&y={y}`,
        {
          maxZoom: 15,
          opacity,
          pane: 'rs-spectral',
          attribution:
            Number(sentinelYear) < 2015
              ? `USGS EarthExplorer Landsat Archive (${sentinelYear})`
              : `Sentinel-2 Cloudless ${sentinelYear} © EOX / ESA`,
        }
      );
    } else if (activeOverlay === 'gibs_lst') {
      nextLayer = L.tileLayer(
        `/api/tiles/proxy?source=gibs_lst&date=${gibsDate}&z={z}&x={x}&y={y}`,
        {
          maxZoom: 12,
          maxNativeZoom: 7,
          opacity,
          pane: 'rs-spectral',
          attribution: `NASA GIBS Land Surface Temp (${gibsDate})`,
        }
      );
    } else if (activeOverlay === 'gibs_aerosol') {
      nextLayer = L.tileLayer(
        `/api/tiles/proxy?source=gibs_aerosol&date=${gibsDate}&z={z}&x={x}&y={y}`,
        {
          maxZoom: 12,
          maxNativeZoom: 6,
          opacity,
          pane: 'rs-spectral',
          attribution: `NASA GIBS Aerosol Plume (${gibsDate})`,
        }
      );
    } else {
      nextLayer = createSpectralGridLayer({
        layerId: activeOverlay,
        opacity,
        pane: 'rs-spectral',
        analysis,
      });
    }

    if (nextLayer) {
      nextLayer.addTo(map);
      overlayLayerRef.current = nextLayer;
    }
  }, [activeOverlay, sentinelYear, lulcYear, usgsBand, gibsDate, analysis]);

  // Live WWF HydroSHEDS HydroRIVERS Wadi Vectors + HydroBASINS Polygons when HydroSHEDS layer is active
  useEffect(() => {
    const map = mapRef.current;
    const grp = hydroVectorsGroupRef.current;
    if (!map || !grp) return;

    if (activeOverlay !== 'hydro_sheds') {
      grp.clearLayers();
      setHydroCount(0);
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const loadHydro = async () => {
      const b = map.getBounds();
      const zoom = map.getZoom();
      const bbox: [number, number, number, number] = [
        Math.max(24.4, Math.min(37.2, b.getWest())),
        Math.max(21.8, Math.min(32.2, b.getSouth())),
        Math.max(24.4, Math.min(37.2, b.getEast())),
        Math.max(21.8, Math.min(32.2, b.getNorth())),
      ];
      if (bbox[2] - bbox[0] < 0.05 || bbox[3] - bbox[1] < 0.05) return;
      const minOrder = zoom <= 6 ? 4 : zoom <= 8 ? 3 : zoom <= 10 ? 2 : 1;

      try {
        const [wadisFc, basinsFc] = await Promise.all([
          api.getHydroShedsWadis(bbox, minOrder),
          api.getHydroShedsBasins(bbox).catch(() => ({ type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection)),
        ]);
        if (cancelled) return;
        grp.clearLayers();
        if (basinsFc.features.length > 0) {
          L.geoJSON(basinsFc, {
            style: {
              color: '#06B6D4',
              weight: 1.1,
              dashArray: '4 4',
              fillColor: '#06B6D4',
              fillOpacity: 0.04,
            },
          }).addTo(grp);
        }
        if (wadisFc.features.length > 0) {
          L.geoJSON(wadisFc, {
            style: (feat) => {
              const ord = Number((feat?.properties as Record<string, unknown>)?.ORD_STRA ?? 2);
              return {
                color: ord >= 5 ? '#00F5FF' : ord === 4 ? '#22D3EE' : ord === 3 ? '#38BDF8' : '#60A5FA',
                weight: ord >= 5 ? 3.2 : ord === 4 ? 2.4 : ord === 3 ? 1.8 : 1.25,
                opacity: 0.94,
              };
            },
            onEachFeature: (feat, lyr) => {
              const p = (feat.properties || {}) as Record<string, unknown>;
              lyr.bindTooltip(
                `HydroSHEDS #${p.HYRIV_ID ?? ''} · Order ${p.ORD_STRA ?? '-'} · ${Number(p.LENGTH_KM ?? 0).toFixed(1)} km`,
                { sticky: true }
              );
            },
          }).addTo(grp);
        }
        setHydroCount(wadisFc.features.length);
      } catch {
        // ignore transient error
      }
    };

    const sched = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!cancelled) loadHydro();
      }, 360);
    };

    loadHydro();
    map.on('moveend', sched);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      map.off('moveend', sched);
    };
  }, [activeOverlay, analysis]);

  // Smooth opacity update without regenerating tiles
  useEffect(() => {
    const lyr = overlayLayerRef.current as (L.GridLayer | L.TileLayer) | null;
    if (lyr && typeof lyr.setOpacity === 'function') {
      lyr.setOpacity(opacity);
    }
  }, [opacity]);

  // Draw ROI polygon / bbox and fit map cleanly to target region
  useEffect(() => {
    const map = mapRef.current;
    const grp = roiGroupRef.current;
    if (!map || !grp || !analysis) return;
    grp.clearLayers();

    if (roiPolygon) {
      L.geoJSON(roiPolygon, {
        style: {
          color: '#E5B567',
          weight: 2.5,
          dashArray: '8 5',
          fillColor: '#E5B567',
          fillOpacity: 0.04,
        },
        interactive: false,
      }).addTo(grp);
    } else {
      const [minLng, minLat, maxLng, maxLat] = analysis.bbox;
      L.rectangle(
        [
          [minLat, minLng],
          [maxLat, maxLng],
        ],
        {
          color: '#E5B567',
          weight: 2.2,
          dashArray: '8 5',
          fillOpacity: 0.03,
          interactive: false,
        }
      ).addTo(grp);
    }

    const [minLng, minLat, maxLng, maxLat] = analysis.bbox;
    map.fitBounds(
      [
        [minLat, minLng],
        [maxLat, maxLng],
      ],
      { padding: [36, 36], maxZoom: 12 }
    );

    // Seed initial probe at ROI centroid
    setProbe({
      lat: analysis.lat,
      lng: analysis.lng,
      pinned: false,
      values: sampleAllSpectralAtLatLng(analysis.lat, analysis.lng, 9, analysis),
    });
  }, [analysis, roiPolygon]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map || !analysis) return;
    const [minLng, minLat, maxLng, maxLat] = analysis.bbox;
    map.fitBounds(
      [
        [minLat, minLng],
        [maxLat, maxLng],
      ],
      { padding: [36, 36], maxZoom: 12 }
    );
  };

  const clearPin = () => {
    if (pinMarkerRef.current && mapRef.current) {
      mapRef.current.removeLayer(pinMarkerRef.current);
      pinMarkerRef.current = null;
    }
    setProbe((prev) => (prev ? { ...prev, pinned: false } : null));
  };

  const isSpectralEngine = activeOverlay in SPECTRAL_LAYER_CATALOG;
  const activeMeta = isSpectralEngine
    ? SPECTRAL_LAYER_CATALOG[activeOverlay as SpectralLayerId]
    : null;

  const activeAcquisitionBadge =
    activeOverlay === 'living_atlas_lulc'
      ? `Esri Living Atlas 10m LULC (${Math.min(2025, Math.max(2017, Number(lulcYear) || 2025))})`
      : activeOverlay === 'esa_lulc'
        ? `ESA WorldCover 10m (${lulcYear})`
        : activeOverlay === 'hydro_sheds'
          ? 'WWF HydroSHEDS Basins & Rivers (Mapscaping)'
          : activeOverlay === 's2_true_color'
            ? Number(sentinelYear) < 2015
              ? `USGS EarthExplorer Landsat (${sentinelYear})`
              : `Sentinel-2 Cloudless (${sentinelYear})`
            : activeOverlay === 'gibs_lst'
              ? `NASA GIBS LST (${gibsDate})`
              : activeOverlay === 'gibs_aerosol'
                ? `NASA GIBS Aerosol (${gibsDate})`
                : `${activeMeta?.sensor || ''} · ${analysis?.date_window?.start_date || '1985'} → ${analysis?.date_window?.end_date || '2026'}`;

  return (
    <div className="relative rounded-2xl overflow-hidden border border-[var(--nexus-border)] bg-[#06090F] h-[590px] w-full">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Top-Left Floating Map Control Bar: Basemap + Governorate Borders + Opacity + Recenter */}
      <div className="absolute top-3 start-3 z-[450] flex flex-wrap items-center gap-2 max-w-[calc(100%-64px)]">
        <div className="flex items-center gap-1 bg-[var(--nexus-surface)]/92 backdrop-blur-md border border-[var(--nexus-border)] rounded-xl p-1 text-[11px] shadow-lg">
          <Layers className="w-3.5 h-3.5 text-[var(--nexus-accent)] ms-1.5 me-0.5 shrink-0" />
          {(
            [
              ['esri_imagery', lang === 'ar' ? 'فضائي Esri' : 'Esri Sat'],
              ['s2_cloudless', `S2 ${sentinelYear}`],
              ['esri_dark', lang === 'ar' ? 'داكن GIS' : 'Dark GIS'],
              ['esri_topo', lang === 'ar' ? 'طبوغرافي' : 'Topo'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeBasemap(id)}
              className={`px-2 py-1 rounded-lg transition-colors font-medium ${
                basemap === id
                  ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                  : 'text-[var(--nexus-text-soft)] hover:text-[var(--nexus-text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowGovernorates((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium shadow-lg backdrop-blur-md transition-colors ${
            showGovernorates
              ? 'bg-[var(--nexus-accent)]/20 border-[var(--nexus-accent)] text-[var(--nexus-accent)]'
              : 'bg-[var(--nexus-surface)]/92 border-[var(--nexus-border)] text-[var(--nexus-muted)]'
          }`}
        >
          <MapPin className="w-3.5 h-3.5" />
          {lang === 'ar' ? 'حدود المحافظات' : 'Governorates'}
        </button>

        <div className="flex items-center gap-2 bg-[var(--nexus-surface)]/92 backdrop-blur-md border border-[var(--nexus-border)] rounded-xl px-2.5 py-1.5 text-[11px] shadow-lg">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--nexus-teal)] shrink-0" />
          <input
            type="range"
            min={0.15}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => onChangeOpacity(Number(e.target.value))}
            className="w-16 accent-[var(--nexus-accent)]"
          />
          <span className="font-mono text-[var(--nexus-text)] w-8 text-end">
            {Math.round(opacity * 100)}%
          </span>
        </div>

        <button
          type="button"
          onClick={handleRecenter}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--nexus-surface)]/92 backdrop-blur-md border border-[var(--nexus-border)] text-[11px] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)] shadow-lg"
          title={lang === 'ar' ? 'توسيط على منطقة الدراسة' : 'Zoom to Study ROI'}
        >
          <LocateFixed className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
          {lang === 'ar' ? 'نطاق الدراسة' : 'Fit ROI'}
        </button>
      </div>

      {/* Bottom-Left Active Spectral / LULC Legend & Acquisition Date */}
      <div className="absolute bottom-8 start-3 z-[450] bg-[var(--nexus-surface)]/94 backdrop-blur-md border border-[var(--nexus-border)] rounded-xl p-3 max-w-[330px] shadow-xl text-[11px]">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="font-bold text-[var(--nexus-text)] truncate">
            {activeMeta
              ? lang === 'ar'
                ? activeMeta.name_ar
                : activeMeta.name_en
              : activeOverlay === 'living_atlas_lulc'
                ? lang === 'ar'
                  ? `الغطاء الأرضي Esri Living Atlas 10m (${Math.min(2025, Math.max(2017, Number(lulcYear) || 2025))})`
                  : `Esri Living Atlas 10m LULC (${Math.min(2025, Math.max(2017, Number(lulcYear) || 2025))})`
                : activeOverlay === 'esa_lulc'
                  ? lang === 'ar'
                    ? `الغطاء الأرضي ESA WorldCover (${lulcYear})`
                    : `ESA WorldCover 10m LULC (${lulcYear})`
                  : activeOverlay === 'hydro_sheds'
                    ? lang === 'ar'
                      ? 'أحواض وشبكات WWF HydroSHEDS الهيدرولوجية'
                      : 'WWF HydroSHEDS Basins & Rivers Network'
                    : activeOverlay === 's2_true_color'
                      ? `Satellite True Color (${sentinelYear})`
                      : activeOverlay === 'gibs_lst'
                        ? lang === 'ar'
                          ? `حرارة السطح NASA GIBS (${gibsDate})`
                          : `NASA GIBS Thermal LST (${gibsDate})`
                        : lang === 'ar'
                          ? `سحب الهباء والانبعاثات (${gibsDate})`
                          : `NASA GIBS Aerosol Plume (${gibsDate})`}
          </span>
        </div>

        <div className="font-mono text-[10px] text-[var(--nexus-teal)] mb-2">
          {activeAcquisitionBadge}
        </div>

        {activeMeta ? (
          <>
            <div
              className="h-2.5 rounded-full w-full border border-white/10"
              style={{ background: activeMeta.gradientCss }}
            />
            <div className="flex justify-between font-mono text-[9.5px] text-[var(--nexus-muted)] mt-1">
              <span>{activeMeta.minLabel}</span>
              <span>{activeMeta.midLabel}</span>
              <span>{activeMeta.maxLabel}</span>
            </div>
            <div className="font-mono text-[9.5px] text-[var(--nexus-muted)] mt-1.5 pt-1.5 border-t border-[var(--nexus-border)]">
              {activeMeta.formula}
            </div>
          </>
        ) : activeOverlay === 'living_atlas_lulc' || activeOverlay === 'esa_lulc' ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
            {(activeOverlay === 'living_atlas_lulc' ? LIVING_ATLAS_LULC_LEGEND : ESA_LULC_LEGEND).map((item) => (
              <div key={item.label_en} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-[var(--nexus-text-soft)] truncate">
                  {lang === 'ar' ? item.label_ar : item.label_en}
                </span>
              </div>
            ))}
          </div>
        ) : activeOverlay === 'hydro_sheds' ? (
          <div className="space-y-1 text-[10px] text-[var(--nexus-text-soft)]">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-[#00F5FF] inline-block" />
                {lang === 'ar' ? 'أودية WWF HydroSHEDS حية' : 'Live WWF HydroRIVERS Wadis'}
              </span>
              <span className="font-mono text-[#00F5FF] font-bold">{hydroCount}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-2 border border-dashed border-[#06B6D4] inline-block" />
              <span>{lang === 'ar' ? 'أحواض التصريف HydroBASINS L7' : 'WWF HydroBASINS Level 7'}</span>
            </div>
          </div>
        ) : activeOverlay === 'usgs_landsat' ? (
          <div className="text-[10px] text-[var(--nexus-text-soft)]">
            {lang === 'ar'
              ? `مرئية حية من USGS EarthExplorer Landsat (${sentinelYear}) — تركيب نطاقات: ${usgsBand.toUpperCase()}`
              : `Live USGS EarthExplorer Landsat (${sentinelYear}) — Composite: ${usgsBand.toUpperCase()}`}
          </div>
        ) : (
          <div className="text-[10px] text-[var(--nexus-muted)]">
            {lang === 'ar'
              ? 'طبقة مرجعية حقيقية مؤرخة — انقر على أي نقطة على الخريطة لقراءة المؤشرات الطيفية والانبعاثات.'
              : 'Live dated reference layer — hover or click anywhere on the map to sample live spectral & emissions values.'}
          </div>
        )}
      </div>

      {/* Bottom-Right Live Pixel Spectral & Emissions Inspector HUD */}
      {probe && (
        <div className="absolute bottom-3 end-3 z-[450] bg-[var(--nexus-surface)]/94 backdrop-blur-md border border-[var(--nexus-border)] rounded-xl p-3 w-[270px] shadow-xl text-[10.5px]">
          <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-[var(--nexus-border)]">
            <span className="flex items-center gap-1.5 font-semibold text-[var(--nexus-accent)]">
              <Crosshair className="w-3.5 h-3.5" />
              {probe.pinned
                ? lang === 'ar'
                  ? 'نقطة فحص مثبّتة'
                  : 'Pinned Pixel Probe'
                : lang === 'ar'
                  ? 'قراءة طيفية فورية'
                  : 'Live Pixel Inspector'}
            </span>
            {probe.pinned ? (
              <button
                type="button"
                onClick={clearPin}
                className="text-[10px] text-[var(--nexus-muted)] hover:text-[var(--nexus-text)] underline"
              >
                {lang === 'ar' ? 'إلغاء التثبيت' : 'Unpin'}
              </button>
            ) : (
              <span className="font-mono text-[9.5px] text-[var(--nexus-muted)]">
                {probe.lat.toFixed(4)}°N, {probe.lng.toFixed(4)}°E
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5 font-mono tabular-nums">
            <div className="bg-[var(--nexus-elevated)] rounded-lg px-2 py-1 border border-[var(--nexus-border)]">
              <div className="text-[9px] text-[var(--nexus-muted)]">NDVI / EVI</div>
              <div className="font-bold text-emerald-400">{probe.values.ndvi}</div>
            </div>
            <div className="bg-[var(--nexus-elevated)] rounded-lg px-2 py-1 border border-[var(--nexus-border)]">
              <div className="text-[9px] text-[var(--nexus-muted)]">ST / LST</div>
              <div className="font-bold text-amber-400">{probe.values.st_lst}°C</div>
            </div>
            <div className="bg-[var(--nexus-elevated)] rounded-lg px-2 py-1 border border-[var(--nexus-border)]">
              <div className="text-[9px] text-[var(--nexus-muted)]">AWEI / NDWI</div>
              <div className="font-bold text-sky-400">{probe.values.awei}</div>
            </div>
            <div className="bg-[var(--nexus-elevated)] rounded-lg px-2 py-1 border border-[var(--nexus-border)]">
              <div className="text-[9px] text-[var(--nexus-muted)]">NDBI</div>
              <div className="font-bold text-rose-400">{probe.values.ndbi}</div>
            </div>
            <div className="bg-[var(--nexus-elevated)] rounded-lg px-2 py-1 border border-[var(--nexus-border)]">
              <div className="text-[9px] text-[var(--nexus-muted)]">NDSI Salt</div>
              <div className="font-bold text-fuchsia-400">{probe.values.ndsi_salinity}</div>
            </div>
            <div className="bg-[var(--nexus-elevated)] rounded-lg px-2 py-1 border border-[var(--nexus-border)]">
              <div className="text-[9px] text-[var(--nexus-muted)]">NBR / BSI</div>
              <div className="font-bold text-[var(--nexus-accent)]">{probe.values.nbr}</div>
            </div>
            <div className="bg-[var(--nexus-elevated)] rounded-lg px-2 py-1 border border-[var(--nexus-border)]">
              <div className="text-[9px] text-[var(--nexus-muted)]">NO₂ S5P</div>
              <div className="font-bold text-orange-400">{probe.values.emissions_no2}</div>
            </div>
            <div className="bg-[var(--nexus-elevated)] rounded-lg px-2 py-1 border border-[var(--nexus-border)]">
              <div className="text-[9px] text-[var(--nexus-muted)]">AOD / PM₂.₅</div>
              <div className="font-bold text-cyan-300">{probe.values.aod_dust}</div>
            </div>
            <div className="bg-[var(--nexus-elevated)] rounded-lg px-2 py-1 border border-[var(--nexus-border)]">
              <div className="text-[9px] text-[var(--nexus-muted)]">DEM / SAR</div>
              <div className="font-bold text-[var(--nexus-text)]">{probe.values.elevation_m}m</div>
            </div>
          </div>
          <div className="text-[9.5px] text-[var(--nexus-muted)] mt-1.5 text-center">
            {lang === 'ar'
              ? 'حرّك المؤشر أو انقر لتثبيت القراءة الطيفية والانبعاثات'
              : 'Hover or click anywhere to pin pixel spectral & emissions values'}
          </div>
        </div>
      )}
    </div>
  );
}
