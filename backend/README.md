# xamdeek API

FastAPI geospatial backend for the xamdeek digital twin (Pikine pilot,
Dakar, Senegal). It serves the same immutable processed artefacts the
frontend consumes, and persists scenarios, model runs and citizen reports.

No geographic value is invented. Missing attributes stay `null`, synthetic
inputs keep a `synthetic: true` flag all the way into run outputs, and
analyses that need an engine this deployment does not have are refused with
an explicit `engine_unavailable` error.

## Run

```bash
# from the repository root
python3 -m pip install -r backend/requirements-dev.txt
pnpm backend:dev          # uvicorn backend.app.main:app --reload --port 8000
pnpm backend:test         # python3 -m pytest backend/tests -q
```

The API needs the processed data in `public/data` (generate it with
`pnpm data:all`). OpenAPI docs: <http://localhost:8000/docs>.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `XAMDEEK_DATA_DIR` | `public/data` | Immutable processed geospatial artefacts |
| `XAMDEEK_VAR_DIR` | `backend/var` | Runtime state (SQLite database) |
| `XAMDEEK_DATABASE` | `backend/var/xamdeek.sqlite3` | Scenario/run/report storage |
| `XAMDEEK_CORS_ORIGINS` | `http://localhost:3000,...` | Comma-separated allowed origins |

No secret is read from a file in the repository.

## Layout

```text
backend/
├── app/
│   ├── main.py            # application factory, error handlers, /healthz
│   ├── config.py          # environment-driven settings
│   ├── geo.py             # UTM 28N, bbox, ring area, centroid (pure Python)
│   ├── repository.py      # read-only dataset access (PostGIS seam)
│   ├── storage.py         # SQLite persistence for scenarios/runs/reports
│   ├── access.py          # Dijkstra accessibility on the OSM road graph
│   ├── analysis/
│   │   ├── flood.py       # int16 depth-grid decoding + bilinear sampling
│   │   └── exposure.py     # exposure run (intersection, not hydrology)
│   └── routers/           # catalogue, features, scenarios, analysis, reports
├── sql/schema.sql         # target PostGIS schema
└── tests/                 # 52 tests, local fixtures, no network
```

## Endpoints

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/healthz` | Service + manifest availability |
| GET | `/layers` | Layer catalogue, `synthetic` flag included |
| GET | `/tiles/{layer}/{z}/{x}/{y}` | Vector tile, z=0 on the 4x4 pilot grid (row 0 = south); bbox filter, geometries not clipped |
| GET | `/communes`, `/communes/{id}` | Pilot commune(s) |
| GET | `/buildings` | Paginated (`limit` ≤ 200, `offset`, `bbox`); never unbounded |
| GET | `/buildings/{id}` | Single footprint + attributes + UTM footprint area |
| GET | `/infrastructure` | Roads, railways and drainage; `kind`, `bbox`, pagination |
| GET | `/facilities` | Facilities; `category`, `bbox`, pagination |
| GET | `/3d/assets` | Terrain, vector, depth-grid and basemap assets with byte sizes |
| GET | `/3d/tiles/{path}` | Binary asset serving, path-traversal safe |
| POST | `/scenarios` | Create a scenario |
| GET | `/scenarios`, `/scenarios/{id}` | List/read scenarios |
| POST | `/scenarios/{id}/runs` | Execute a run (`exposure` only) |
| GET | `/scenarios/{id}/runs` | Run history |
| GET | `/runs/{id}` | Run with inputs, outputs, status and timestamps |
| GET | `/compare?a=&b=` | Metric deltas between two successful runs |
| GET | `/access` | Walking accessibility (`mode=walk`); `transit` is 503 |
| GET | `/engines` | Available vs unavailable analysis engines |
| POST | `/reports` | Citizen report (web now, `sms`/`ussd` channels accepted) |
| GET | `/reports`, `/reports/{id}` | Filter by category/status/bbox, paginated |

## Runs and reproducibility

A run row stores: run type, model version (`exposure-v1`), parameters,
input provenance (source ids, manifest date, SHA-256 of the depth grid,
building tiles, roads and facilities files), status timestamps, and the full
output summary. Re-running the same parameters on the same data yields the
same summary (tested).

`exposure` intersects a depth grid with real footprints, road centrelines and
facilities. It is **not** a hydrological model. Intervention run types
(`flood_intervention`, …) return `409 engine_unavailable` with the required
engine list instead of fabricating water depths.

## Honest limits

- **Hydrology**: no LISFLOOD-FP engine is configured; no rainfall/runoff model
  runs here.
- **Transit accessibility**: requires GTFS + r5py; returns `503`.
- **Walking accessibility**: real Dijkstra over mapped OSM roads at an
  assumed 5 km/h, no slopes, sidewalks, signals or observed traffic.
- **Population served**: no population dataset is present, so it is `null`.
- **Depth field**: the shipped sample is synthetic demonstration data,
  labelled as such in every output. Replace it with a real LISFLOOD-FP output
  of the same int16 encoding and the pipeline carries it unchanged.
- **PostGIS**: not provisioned here; `sql/schema.sql` is the migration
  target. The API reads GeoJSON through `Repository`, so routers do not
  change when storage moves to Postgres.

## Data pipeline

Raw data stays immutable under `data/raw/` (gitignored). Ingestion scripts in
`scripts/` validate and convert it into `public/data/` plus a manifest with
provenance (provider, licence, retrieval date, CRS, vertical datum,
confidence). See the root repository docs and `public/data/manifest.json`.

ANAT / Géo Sénégal datasets (Dakar Bâti 2019, MNT 5 m, Voirie 2019, Réseaux
2019, Altimétrie) are not bundled: their redistribution terms must be
verified before any public or commercial deployment. Drop them in
`data/raw/`, extend the ingestion scripts, and the frontend and API pick them
up through the manifest.
