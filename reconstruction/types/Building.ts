// Domain types for reconstructed buildings.

export type HeightSource = 'osm-height' | 'osm-levels' | 'estimated-default'

export type Verification = 'declared' | 'estimated'

export interface HeightInfo {
  heightM: number
  source: HeightSource
  verification: Verification
  confidence: number
  levels: number | null
  /** Human-readable justification, shown in the inspector. */
  note: string
}

/** Normalised OSM building properties (see scripts/ingest-osm.mjs). */
export interface BuildingSourceProperties {
  id: string
  osmType: 'way' | 'node' | 'relation'
  osmId: number
  sourceId: string
  name?: string
  building?: string
  'building:use'?: string
  'building:levels'?: string
  height?: string
  'roof:shape'?: string
  'roof:levels'?: string
  'roof:material'?: string
  'addr:housenumber'?: string
  'addr:street'?: string
  'addr:district'?: string
  amenity?: string
  healthcare?: string
  shop?: string
  office?: string
  operator?: string
  religion?: string
  construction?: string
  levelsTag?: number
  heightTagM?: number
}

export interface BuildingRecord {
  id: string
  tileId: string
  properties: BuildingSourceProperties
  /** Outer ring in WGS84, closed. */
  outerRing: [number, number][]
  /** Inner rings (holes) in WGS84, closed. */
  holes: [number, number][][]
  centroid: { lng: number; lat: number }
  groundElevation: number
  height: HeightInfo
  use: string
}

export type LodLevel = 1 | 2 | 3

export interface BuildingTile {
  id: string
  bounds: [number, number, number, number]
  records: BuildingRecord[]
}

export interface RawBuildingTile {
  meta: import('@/lib/data/types').BuildingTileMeta
  features: import('@/lib/data/geojson').GeoJsonFeature<import('@/lib/data/geojson').PolygonGeometry, BuildingSourceProperties>[]
}

export interface BuildingBuildStats {
  buildings: number
  skipped: number
  vertices: number
  triangles: number
}
