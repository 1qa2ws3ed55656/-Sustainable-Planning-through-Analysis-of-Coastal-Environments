-- NEXUS COAST 360 — Production PostgreSQL + PostGIS Spatial Schema
-- Compatible with PostgreSQL 15+ and PostGIS 3.4+
-- Coordinate Reference Systems: WGS84 (EPSG:4326) & Egypt UTM Zone 36N (EPSG:32636)

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_raster;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'analyst', 'reviewer', 'viewer')),
  password_hash TEXT NOT NULL,
  organization TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE projects (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  description_en TEXT,
  description_ar TEXT,
  operating_mode TEXT NOT NULL DEFAULT 'demonstration' CHECK (operating_mode IN ('research', 'demonstration')),
  default_crs TEXT NOT NULL DEFAULT 'EPSG:4326',
  working_crs TEXT NOT NULL DEFAULT 'EPSG:32636',
  cell_resolution_m INTEGER NOT NULL DEFAULT 250,
  owner_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE study_regions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  coast_type TEXT NOT NULL CHECK (coast_type IN ('red_sea', 'mediterranean')),
  area_km2 DOUBLE PRECISION NOT NULL,
  coastline_km DOUBLE PRECISION NOT NULL,
  crs TEXT NOT NULL DEFAULT 'EPSG:4326',
  geom GEOMETRY(MultiPolygon, 4326),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_study_regions_geom ON study_regions USING GIST (geom);

CREATE TABLE candidate_sites (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  region_id UUID NOT NULL REFERENCES study_regions(id) ON DELETE CASCADE,
  site_code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  governorate_en TEXT NOT NULL,
  governorate_ar TEXT NOT NULL,
  data_mode TEXT NOT NULL CHECK (data_mode IN ('research', 'demonstration')),
  area_km2 DOUBLE PRECISION NOT NULL,
  centroid_lat DOUBLE PRECISION NOT NULL,
  centroid_lng DOUBLE PRECISION NOT NULL,
  geom GEOMETRY(Polygon, 4326),
  physical_indicators JSONB NOT NULL DEFAULT '{}'::jsonb,
  data_completeness_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  source_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_candidate_sites_geom ON candidate_sites USING GIST (geom);

CREATE TABLE spatial_datasets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('GeoJSON', 'Shapefile ZIP', 'GeoPackage', 'GeoTIFF', 'CSV', 'KML/KMZ', 'DEM')),
  data_mode TEXT NOT NULL CHECK (data_mode IN ('research', 'demonstration')),
  data_source TEXT NOT NULL,
  acquisition_date DATE,
  spatial_resolution TEXT,
  crs TEXT NOT NULL,
  geometry_type TEXT,
  attribute_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  processing_status TEXT NOT NULL CHECK (processing_status IN ('uploaded', 'validated', 'reprojected', 'clipped', 'failed')),
  quality_status TEXT NOT NULL CHECK (quality_status IN ('verified', 'warning', 'rejected', 'illustrative')),
  validation_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  bbox GEOMETRY(Polygon, 4326),
  storage_uri TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  uploaded_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE suitability_criteria (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  category_key TEXT NOT NULL CHECK (category_key IN (
    'terrain', 'coastal', 'environmental', 'hydrological',
    'transportation', 'urban_services', 'infrastructure', 'legal_ownership'
  )),
  description_en TEXT,
  description_ar TEXT,
  input_dataset_id UUID REFERENCES spatial_datasets(id) ON DELETE SET NULL,
  evaluation_method TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('benefit', 'cost')),
  weight DOUBLE PRECISION NOT NULL CHECK (weight >= 0 AND weight <= 100),
  weight_source TEXT NOT NULL DEFAULT 'user_defined' CHECK (weight_source IN ('user_defined', 'ahp_derived', 'illustrative')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_exclusion BOOLEAN NOT NULL DEFAULT FALSE,
  classification_intervals JSONB NOT NULL DEFAULT '[]'::jsonb,
  data_source TEXT,
  data_quality TEXT,
  processing_status TEXT DEFAULT 'ready',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE exclusion_constraints (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  constraint_type TEXT NOT NULL,
  authority_source TEXT NOT NULL,
  buffer_meters DOUBLE PRECISION NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_verified_authoritative BOOLEAN NOT NULL DEFAULT FALSE,
  data_mode TEXT NOT NULL CHECK (data_mode IN ('research', 'demonstration')),
  geom GEOMETRY(MultiPolygon, 4326),
  documentation TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE scenarios (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  description_en TEXT,
  description_ar TEXT,
  is_preset BOOLEAN NOT NULL DEFAULT FALSE,
  weight_method TEXT NOT NULL CHECK (weight_method IN ('user_defined', 'ahp')),
  criteria_weights JSONB NOT NULL,
  active_constraint_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  classification_thresholds JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE analysis_runs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  scenario_id UUID NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  region_filter TEXT NOT NULL DEFAULT 'all',
  data_mode TEXT NOT NULL CHECK (data_mode IN ('research', 'demonstration')),
  method TEXT NOT NULL CHECK (method IN ('WLC', 'Weighted Overlay', 'AHP-WLC')),
  grid_resolution_m INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  parameters JSONB NOT NULL,
  processing_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
  validation_warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary_stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  executed_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE site_rankings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  analysis_run_id UUID NOT NULL REFERENCES analysis_runs(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES candidate_sites(id) ON DELETE CASCADE,
  rank_position INTEGER NOT NULL,
  average_score DOUBLE PRECISION,
  highly_suitable_km2 DOUBLE PRECISION NOT NULL DEFAULT 0,
  moderately_suitable_km2 DOUBLE PRECISION NOT NULL DEFAULT 0,
  low_suitability_km2 DOUBLE PRECISION NOT NULL DEFAULT 0,
  excluded_km2 DOUBLE PRECISION NOT NULL DEFAULT 0,
  category_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  data_completeness_pct DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE reports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  analysis_run_id UUID NOT NULL REFERENCES analysis_runs(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES candidate_sites(id) ON DELETE CASCADE,
  title_en TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  report_payload JSONB NOT NULL,
  generated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_email TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
