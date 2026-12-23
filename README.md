<div align="center">

# xamdeek

**Geospatial digital twin of Dakar.** 3D reconstruction, flooding, mobility and public services, built on real data with explicit provenance.

[![Next.js](https://img.shields.io/badge/Next.js-16.5-black?logo=nextdotjs)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Three.js](https://img.shields.io/badge/Three.js-0.188-black?logo=threedotjs)](https://threejs.org)
[![MapLibre](https://img.shields.io/badge/MapLibre_GL-6.23-295da8)](https://maplibre.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.9+-009688?logo=fastapi)](https://fastapi.tiangolo.com)
[![PostGIS](https://img.shields.io/badge/PostGIS-target_schema-336791?logo=postgresql&logoColor=white)](https://postgis.net)
[![Data](https://img.shields.io/badge/data-OSM_ODbL_%2B_AWS_DEM-6b8e23)](docs/DATA-SOURCES.md)

<a href="#overview">Overview</a> · <a href="#quick-start">Quick start</a> · <a href="#verification">Verification</a> · <a href="#documentation">Docs</a>

</div>

---

<div align="center">

### Overview

A 3D digital twin of Pikine, Dakar: 6 667 OSM building footprints, roads, 91 facilities and a 30 m DEM,
rendered with Three.js inside MapLibre. The analytical core is shared by three modules: flooding,
mobility and public services. Every layer carries source, licence, CRS, vertical reference and confidence.

**Honesty is a feature.** Missing attributes stay null. Synthetic inputs are labelled synthetic, all the way
into run outputs. Analyses that need engines not installed here (LISFLOOD-FP hydrology, r5py transit)
are refused with an explicit reason, never approximated.

</div>

## Quick start

```bash
pnpm install
pnpm data:all        # build public/data from the local raw extracts
pnpm dev             # http://localhost:3000

python3 -m pip install -r backend/requirements-dev.txt
pnpm backend:dev     # http://localhost:8000/docs
```

Demo access: `demo@xamdeek.sn` / `xamdeek`. This is a local demo gate, not server authentication.

## Verification

```bash
pnpm typecheck       # TypeScript strict
pnpm test            # Vitest: geodesy, terrain, buildings, tiles, flood, selection
pnpm build           # production Next.js build
pnpm backend:test    # pytest: API, repository, exposure, accessibility, reports
pnpm data:validate   # manifest, counts, geometry, grid alignment, provenance
```

## Structure

| Path | Contents |
| --- | --- |
| `app/` | Next.js routes: landing `/`, twin `/workspace` |
| `components/workspace/` | Map viewports, inspector, module panels, controls |
| `reconstruction/` | Three.js engine: terrain, buildings, infrastructure, tiles, selection, analysis |
| `lib/` | Geodesy, Web Mercator, UTM 28N, i18n, API client, formatting |
| `backend/` | FastAPI service, PostGIS target schema, pytest suite |
| `scripts/` | Data ingestion and validation |
| `public/data/` | Processed immutable artefacts plus the provenance manifest |

## Coordinates

EPSG:4326 for storage and display, EPSG:32628 (UTM 28N) for metric work.
Two horizontal frames are documented and tested: a true local tangent plane for analytics
and a MapLibre-aligned frame for rendering. Vertical conversions are refused unless a geoid
undulation is explicitly available.

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [Coordinates](docs/COORDINATES.md) · [Data sources](docs/DATA-SOURCES.md) · [Limitations](docs/LIMITATIONS.md) · [Backend](backend/README.md)

<div align="center">

Data: OpenStreetMap contributors (ODbL) and AWS Terrarium / Mapzen terrain tiles.
ANAT datasets are not bundled; redistribution terms must be verified first.

</div>
