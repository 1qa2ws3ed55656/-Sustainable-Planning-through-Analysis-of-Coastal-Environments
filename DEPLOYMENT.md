# NEXUS COAST 360 — Installation & Deployment Guide

## Architecture Overview
- **Frontend**: React 19 + TypeScript + Tailwind CSS + Leaflet Interactive Web GIS + Recharts + Bilingual English (LTR) / Arabic (RTL).
- **Backend**: Node.js + Express (`server.ts`) running server-side MCDA, Weighted Overlay spatial rasterization (`@turf/turf`), Saaty AHP eigenvector solver, geospatial file validation (GeoJSON, Shapefile ZIP, CSV, KML, GeoTIFF, GeoPackage), and binary GeoTIFF/GeoJSON/Excel/PDF exports.
- **Database**: Embedded SQLite (`data/nexus_coast_360.db`) for zero-configuration deployment, paired with a full PostgreSQL + PostGIS DDL blueprint (`/db/postgis_schema.sql`) for enterprise multi-user geospatial clusters.

## Local Development
```bash
npm install
npm run dev
```
The full-stack Express + Vite application listens on `http://localhost:3000`.

Run focused tests and the TypeScript check before building:
```bash
npm test
npm run lint
```

## Production Build & Run
```bash
npm run build
NODE_ENV=production npm start
```

## Production Hosting with Persistent SQLite

The root [`render.yaml`](render.yaml) configures a single-instance Render web service in Frankfurt, with the SQLite database stored on a 1 GB persistent disk mounted at `/var/data`. The service uses `/api/health` for deployment health checks.

To deploy, create a **Blueprint** in the Render Dashboard, connect this GitHub repository on the `main` branch, review the service and current pricing, then apply the Blueprint. A persistent disk requires a paid Render web service; do not remove the disk or change `DATA_DIR`, or database writes will not persist across restarts. Keep the service at one instance because SQLite is not configured for multi-instance writes.

After the first deploy, open the service URL and initialize the administrator through the app's one-time setup flow. Keep the administrator password private; do not commit it or add it to the Blueprint.

## Enterprise PostgreSQL + PostGIS Migration
1. Provision PostgreSQL 15+ with `postgis` and `postgis_raster` extensions enabled.
2. Execute `/db/postgis_schema.sql` to create all 12 core spatial tables with `GIST` spatial indexes (`EPSG:4326` / `EPSG:32636`).
3. Configure external OGC WMS/WFS/WMTS, Copernicus Sentinel-2, or Google Earth Engine credentials in server environment variables before switching projects to **Research Mode**.

## Scientific Operating Modes
- **Demonstration Mode**: Preloaded with clearly labeled illustrative Red Sea and Mediterranean coastal datasets so planners can evaluate the complete 15-step workflow immediately.
- **Research Mode**: Strictly isolates user-uploaded and validated geospatial datasets without mixing illustrative records or fabricating missing measurements.
