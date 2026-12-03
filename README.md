# Scope — Sustainable Planning through Analysis of Coastal Environments

Scope is a bilingual coastal GIS and site-suitability planning application for Egypt's Red Sea and Mediterranean coasts. It combines an Express API, a React/Vite frontend, and a local SQLite database.

## Run locally

**Prerequisites:** Node.js and npm.

```bash
npm install
npm run dev
```

The application listens on `http://localhost:3000`. Optional server configuration is documented in [`.env.example`](.env.example).

## Verify and build

```bash
npm test
npm run lint
npm run build
```

See [`DEPLOYMENT.md`](DEPLOYMENT.md) for production run and PostGIS setup details.
