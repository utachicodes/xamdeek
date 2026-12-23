-- xamdeek target PostGIS schema (production path).
--
-- The pilot API currently reads the immutable GeoJSON artefacts in
-- public/data through backend/app/repository.py (file-backed). This schema is
-- the migration target for the same contract; routers are storage-agnostic.
--
-- CRS policy: geometries are STORED in EPSG:4326 (the web/display truth,
-- matching every imported dataset as delivered). METRIC operations use
-- EPSG:32628 (UTM 28N), either through ST_Transform in queries or through the
-- expression indexes below. Never treat lon/lat as metres.
--
-- Apply with: psql "$DATABASE_URL" -f backend/sql/schema.sql

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS data_sources (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    provider        TEXT NOT NULL,
    source_url      TEXT,
    licence         TEXT NOT NULL,
    retrieved_at    DATE,
    crs             TEXT,
    vertical_datum  TEXT,
    confidence      REAL NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
    description     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS communes (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    commune         TEXT NOT NULL,
    department      TEXT,
    geometry        geometry(MultiPolygon, 4326) NOT NULL,
    center          geometry(Point, 4326) NOT NULL,
    working_crs     TEXT NOT NULL DEFAULT 'EPSG:32628',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS communes_geom_gix ON communes USING GIST (geometry);
CREATE INDEX IF NOT EXISTS communes_utm_gix ON communes USING GIST (ST_Transform(geometry, 32628));

CREATE TABLE IF NOT EXISTS population_cells (
    id              TEXT PRIMARY KEY,
    commune_id      TEXT REFERENCES communes(id),
    source_id       TEXT REFERENCES data_sources(id),
    population      INTEGER CHECK (population >= 0),
    geometry        geometry(Polygon, 4326) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS population_cells_geom_gix ON population_cells USING GIST (geometry);

CREATE TABLE IF NOT EXISTS buildings (
    id              TEXT PRIMARY KEY,               -- source identifier, never regenerated
    source_id       TEXT REFERENCES data_sources(id),
    commune_id      TEXT REFERENCES communes(id),
    geometry        geometry(MultiPolygon, 4326) NOT NULL,
    height_m        REAL CHECK (height_m > 0),      -- NULL when unknown: never invented
    height_source   TEXT,                          -- surveyed | osm_declared | estimated
    floors          INTEGER CHECK (floors > 0),
    building_use    TEXT,
    roof_type       TEXT,
    confidence      REAL CHECK (confidence >= 0 AND confidence <= 1),
    attributes      JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS buildings_geom_gix ON buildings USING GIST (geometry);
CREATE INDEX IF NOT EXISTS buildings_utm_gix ON buildings USING GIST (ST_Transform(geometry, 32628));
CREATE INDEX IF NOT EXISTS buildings_source_idx ON buildings (source_id);

CREATE TABLE IF NOT EXISTS road_segments (
    id              TEXT PRIMARY KEY,
    source_id       TEXT REFERENCES data_sources(id),
    commune_id      TEXT REFERENCES communes(id),
    kind            TEXT NOT NULL,                 -- road | railway | bridge | path
    highway         TEXT,
    surface         TEXT,
    oneway          BOOLEAN,
    lanes           SMALLINT,
    length_m        REAL CHECK (length_m >= 0),     -- computed in EPSG:32628
    geometry        geometry(LineString, 4326) NOT NULL,
    attributes      JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS road_segments_geom_gix ON road_segments USING GIST (geometry);
CREATE INDEX IF NOT EXISTS road_segments_utm_gix ON road_segments USING GIST (ST_Transform(geometry, 32628));

CREATE TABLE IF NOT EXISTS drainage_nodes (
    id              TEXT PRIMARY KEY,
    source_id       TEXT REFERENCES data_sources(id),
    node_type       TEXT NOT NULL,                 -- inlet | manhole | pump | outfall | basin
    capacity_m3s   REAL CHECK (capacity_m3s >= 0),
    condition       TEXT,
    geometry        geometry(Point, 4326) NOT NULL,
    attributes      JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS drainage_nodes_geom_gix ON drainage_nodes USING GIST (geometry);

CREATE TABLE IF NOT EXISTS drainage_links (
    id              TEXT PRIMARY KEY,
    source_id       TEXT REFERENCES data_sources(id),
    from_node       TEXT REFERENCES drainage_nodes(id),
    to_node         TEXT REFERENCES drainage_nodes(id),
    link_type       TEXT NOT NULL,                 -- channel | pipe | culvert
    width_m         REAL CHECK (width_m > 0),
    depth_m         REAL CHECK (depth_m > 0),
    capacity_m3s   REAL CHECK (capacity_m3s >= 0),
    geometry        geometry(LineString, 4326) NOT NULL,
    attributes      JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS drainage_links_geom_gix ON drainage_links USING GIST (geometry);

CREATE TABLE IF NOT EXISTS facilities (
    id              TEXT PRIMARY KEY,
    source_id       TEXT REFERENCES data_sources(id),
    commune_id      TEXT REFERENCES communes(id),
    category        TEXT NOT NULL,                 -- hospital | clinic | school | market | water_point | other
    name            TEXT,
    verified_at     DATE,
    geometry        geometry(Point, 4326) NOT NULL,
    attributes      JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS facilities_geom_gix ON facilities USING GIST (geometry);

CREATE TABLE IF NOT EXISTS rainfall_observations (
    id              TEXT PRIMARY KEY,
    station         TEXT NOT NULL,
    observed_at     TIMESTAMPTZ NOT NULL,
    depth_mm        REAL NOT NULL CHECK (depth_mm >= 0),
    duration_min    INTEGER CHECK (duration_min > 0),
    source_id       TEXT REFERENCES data_sources(id),
    geometry        geometry(Point, 4326)
);

CREATE TABLE IF NOT EXISTS citizen_reports (
    id              TEXT PRIMARY KEY,
    category        TEXT NOT NULL CHECK (category IN ('flood', 'waste', 'water', 'lighting', 'other')),
    channel         TEXT NOT NULL CHECK (channel IN ('web', 'sms', 'ussd')),
    status          TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'verified', 'rejected')),
    description     TEXT NOT NULL,
    observed_at     TIMESTAMPTZ,
    depth_class     TEXT CHECK (depth_class IN ('none', 'low', 'medium', 'high')),
    contact         TEXT,
    geometry        geometry(Point, 4326) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS citizen_reports_geom_gix ON citizen_reports USING GIST (geometry);
CREATE INDEX IF NOT EXISTS citizen_reports_created_idx ON citizen_reports (created_at DESC);

CREATE TABLE IF NOT EXISTS scenarios (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    commune_id      TEXT REFERENCES communes(id),
    parameters      JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS model_runs (
    id              TEXT PRIMARY KEY,
    scenario_id     TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
    run_type        TEXT NOT NULL,                 -- exposure | flood_intervention | …
    status          TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'unavailable')),
    model_version   TEXT NOT NULL,
    parameters      JSONB NOT NULL DEFAULT '{}'::jsonb,
    inputs          JSONB NOT NULL DEFAULT '{}'::jsonb,   -- provenance + sha256 hashes
    outputs         JSONB,
    error           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at      TIMESTAMPTZ,
    finished_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS model_runs_scenario_idx ON model_runs (scenario_id, created_at DESC);

CREATE TABLE IF NOT EXISTS flood_cells (
    id              TEXT PRIMARY KEY,
    run_id          TEXT NOT NULL REFERENCES model_runs(id) ON DELETE CASCADE,
    depth_m         REAL NOT NULL CHECK (depth_m >= 0),
    ground_m        REAL,                          -- NULL when terrain unknown
    geometry        geometry(Polygon, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS flood_cells_geom_gix ON flood_cells USING GIST (geometry);
CREATE INDEX IF NOT EXISTS flood_cells_run_idx ON flood_cells (run_id);

CREATE TABLE IF NOT EXISTS asset_3d_metadata (
    id              TEXT PRIMARY KEY,
    layer           TEXT NOT NULL,
    kind            TEXT NOT NULL,                 -- vector | terrain | raster-depth | mesh | pointcloud
    lod             SMALLINT NOT NULL DEFAULT 0,
    source_id       TEXT REFERENCES data_sources(id),
    bounds          geometry(Polygon, 4326),
    url             TEXT NOT NULL,
    byte_size       BIGINT,
    synthetic       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS asset_3d_metadata_bounds_gix ON asset_3d_metadata USING GIST (bounds);

-- GTFS (Standard GTFS tables). Times are seconds since midnight, as specified.
CREATE TABLE IF NOT EXISTS gtfs_agency (
    agency_id       TEXT PRIMARY KEY,
    agency_name     TEXT NOT NULL,
    agency_url      TEXT,
    agency_timezone TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS gtfs_stops (
    stop_id         TEXT PRIMARY KEY,
    stop_name       TEXT,
    geometry        geometry(Point, 4326)
);
CREATE TABLE IF NOT EXISTS gtfs_routes (
    route_id        TEXT PRIMARY KEY,
    agency_id       TEXT REFERENCES gtfs_agency(agency_id),
    route_short_name TEXT,
    route_type      INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS gtfs_trips (
    trip_id         TEXT PRIMARY KEY,
    route_id        TEXT REFERENCES gtfs_routes(route_id),
    service_id      TEXT NOT NULL,
    shape_id        TEXT
);
CREATE TABLE IF NOT EXISTS gtfs_stop_times (
    trip_id         TEXT REFERENCES gtfs_trips(trip_id),
    stop_id         TEXT REFERENCES gtfs_stops(stop_id),
    stop_sequence   INTEGER NOT NULL,
    arrival_s       INTEGER,
    departure_s     INTEGER,
    PRIMARY KEY (trip_id, stop_sequence)
);
CREATE INDEX IF NOT EXISTS gtfs_stops_geom_gix ON gtfs_stops USING GIST (geometry);
