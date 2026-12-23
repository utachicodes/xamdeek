// Manifest and layer metadata shared with the ingestion scripts.
// Shape mirrors public/data/manifest.json (schemaVersion 1).

export type Bounds = [west: number, south: number, east: number, north: number]

export interface DataSource {
  id: string
  name: string
  provider: string
  sourceUrl?: string
  licence: string
  retrievedAt?: string
  crs?: string
  verticalDatum?: string
  confidence: number
  description?: string
}

export interface PilotArea {
  id: string
  name: string
  commune: string
  bbox: Bounds
  center: [lng: number, lat: number]
  displayCrs: string
  workingCrs: string
}

export interface TerrainTileMeta {
  id: string
  bounds: Bounds
  width: number
  height: number
  url: string
  minElevation: number
  maxElevation: number
  pilotStats?: {
    minElevation: number
    maxElevation: number
    meanElevation: number
  }
}

export interface TerrainManifest {
  sourceId: string
  encoding: 'int16le'
  heightScale: number
  heightOffset: number
  rows: 'north-to-south'
  nativeResolutionM: number
  pixelResolutionM: number
  tiles: TerrainTileMeta[]
}

export interface BuildingTileMeta {
  id: string
  bounds: Bounds
  count: number
  url: string
}

export interface BuildingsLayerMeta {
  sourceId: string
  count: number
  tileScheme: string
  rejected: {
    unclosedBuildingRings: number
    shortBuildingRings: number
    shortRoadLines: number
  }
  tiles: BuildingTileMeta[]
}

export interface SimpleLayerMeta {
  sourceId: string
  count: number
  url: string
  [key: string]: unknown
}

export interface FloodSampleMeta {
  sourceId: string
  synthetic: true
  label: string
  depthEncoding: 'int16le'
  depthScale: number
  url: string
  bounds: Bounds
  width: number
  height: number
  maxDepthM: number
}

export interface TwinLayers {
  buildings?: BuildingsLayerMeta
  roads?: SimpleLayerMeta
  drainage?: SimpleLayerMeta
  facilities?: SimpleLayerMeta
  floodSample?: FloodSampleMeta
}

export interface TwinManifest {
  schemaVersion: number
  generatedAt: string | null
  pilot: PilotArea | null
  sources: DataSource[]
  terrain: TerrainManifest | null
  basemap?: BasemapMeta
  layers: TwinLayers
  quality?: DataQualitySummary
}

export interface DataQualitySummary {
  generatedAt: string
  checks: number
  errors: string[]
  warnings: string[]
  stats: Record<string, unknown>
  online?: {
    independent: number
    local: number
    delta: number
    note: string
  } | null
}

export interface BasemapMeta {
  sourceId: string
  url: string
  bounds: Bounds
  width: number
  height: number
  attribution: string
}

export interface SourceStatus {
  source: DataSource
  /** Whether the source's data is actually present in public/data. */
  installed: boolean
}
