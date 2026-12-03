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

## Enterprise PostgreSQL + PostGIS Migration
1. Provision PostgreSQL 15+ with `postgis` and `postgis_raster` extensions enabled.
2. Execute `/db/postgis_schema.sql` to create all 12 core spatial tables with `GIST` spatial indexes (`EPSG:4326` / `EPSG:32636`).
3. Configure external OGC WMS/WFS/WMTS, Copernicus Sentinel-2, or Google Earth Engine credentials in server environment variables before switching projects to **Research Mode**.

## Scientific Operating Modes
- **Demonstration Mode**: Preloaded with clearly labeled illustrative Red Sea and Mediterranean coastal datasets so planners can evaluate the complete 15-step workflow immediately.
- **Research Mode**: Strictly isolates user-uploaded and validated geospatial datasets without mixing illustrative records or fabricating missing measurements.
