// Shared feature-selection types across the 2D map and the 3D twin.

export type FeatureKind = 'building' | 'road' | 'drainage' | 'facility' | 'flood'

export interface FeatureRef {
  kind: FeatureKind
  id: string
}

export type Provenance = 'osm-tag' | 'derived' | 'estimated' | 'model-output' | 'synthetic'

export interface InspectorField {
  key: string
  value: string
  provenance?: Provenance
}

export interface InspectorModel {
  kind: FeatureKind
  id: string
  title: string
  subtitle?: string
  fields: InspectorField[]
  coordinates: { lng: number; lat: number } | null
  sourceName: string | null
  licence: string | null
  confidence: number | null
  notes: string[]
}
