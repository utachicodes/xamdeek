// Minimal GeoJSON types (no external dependency).

export interface PolygonGeometry {
  type: 'Polygon'
  coordinates: number[][][]
}

export interface LineStringGeometry {
  type: 'LineString'
  coordinates: number[][]
}

export interface PointGeometry {
  type: 'Point'
  coordinates: number[]
}

export interface GeoJsonFeature<G, P> {
  type: 'Feature'
  geometry: G
  properties: P
  id?: string | number
}

export interface GeoJsonFeatureCollection<G, P> {
  type: 'FeatureCollection'
  features: GeoJsonFeature<G, P>[]
}

export type GeomGeometry = PolygonGeometry | LineStringGeometry | PointGeometry
