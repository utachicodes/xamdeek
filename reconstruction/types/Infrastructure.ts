// Domain types for roads, drainage and public facilities.

export type RoadKind = 'road' | 'railway'

export interface RoadProperties {
  id: string
  osmType: string
  osmId: number
  sourceId: string
  kind: RoadKind
  lengthM: number
  centroid?: [number, number]
  highway?: string
  railway?: string
  name?: string
  surface?: string
  oneway?: string
  maxspeed?: string
  bridge?: string
  tunnel?: string
  layer?: string
  access?: string
  sidewalk?: string
  lanes?: string
}

export interface DrainageProperties {
  id: string
  osmType: string
  osmId: number
  sourceId: string
  lengthM: number
  centroid?: [number, number]
  waterway?: string
  man_made?: string
  name?: string
  covered?: string
  tunnel?: string
  width?: string
  intermittent?: string
  layer?: string
}

export type FacilityCategory =
  | 'school'
  | 'hospital'
  | 'clinic'
  | 'doctors'
  | 'pharmacy'
  | 'marketplace'
  | 'police'
  | 'fire_station'
  | 'townhall'
  | 'drinking_water'
  | 'water_tap'
  | 'community_centre'
  | 'place_of_worship'
  | 'dentist'
  | 'nursing_home'
  | 'fuel'
  | 'bank'
  | 'bar'
  | 'cinema'
  | 'other'

export interface FacilityProperties {
  id: string
  osmType: string
  osmId: number
  sourceId: string
  category: string
  amenity?: string
  healthcare?: string
  name?: string
  operator?: string
  'addr:housenumber'?: string
  'addr:street'?: string
  'addr:district'?: string
  emergency?: string
  religion?: string
  opening_hours?: string
}

export interface FacilityRecord {
  id: string
  lng: number
  lat: number
  properties: FacilityProperties
}

export interface LineFeatureProperties {
  id: string
  [key: string]: unknown
}
