// Shared, clearly synthetic fixtures for unit tests only.
// They are never shipped as geographic data.

import { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import type { BuildingRecord, BuildingSourceProperties } from '@/reconstruction/types/Building'
import type { TerrainTile } from '@/reconstruction/types/Terrain'
import { deriveHeight } from '@/reconstruction/buildings/BuildingGeometry'

export const DAKAR = { lng: -17.3906, lat: 14.7645 }

export const METERS_PER_DEG_LAT = 111132
export function metersPerDegLng(lat = DAKAR.lat): number {
  return 111320 * Math.cos((lat * Math.PI) / 180)
}

export function makeCoordinateSystem(lat = DAKAR.lat, lng = DAKAR.lng): CoordinateSystem {
  return new CoordinateSystem({ lng, lat, elevation: 0 })
}

/** Square ring in WGS84, size in metres, counter-clockwise in (lng, lat). */
export function squareRing(
  centerLng: number,
  centerLat: number,
  sizeM: number,
): [number, number][] {
  const dLat = sizeM / 2 / METERS_PER_DEG_LAT
  const dLng = sizeM / 2 / metersPerDegLng(centerLat)
  return [
    [centerLng - dLng, centerLat - dLat],
    [centerLng + dLng, centerLat - dLat],
    [centerLng + dLng, centerLat + dLat],
    [centerLng - dLng, centerLat + dLat],
    [centerLng - dLng, centerLat - dLat],
  ]
}

/** 4 x 4 terrain tile covering ~200 m around Dakar. */
export function makeTerrainTile(heights: number[]): TerrainTile {
  const sizeM = 200
  const halfLat = sizeM / 2 / METERS_PER_DEG_LAT
  const halfLng = sizeM / 2 / metersPerDegLng()
  const bounds: [number, number, number, number] = [
    DAKAR.lng - halfLng,
    DAKAR.lat - halfLat,
    DAKAR.lng + halfLng,
    DAKAR.lat + halfLat,
  ]
  const values = heights.length === 16 ? heights : Array.from({ length: 16 }, (_, i) => i)
  return {
    meta: {
      id: 'test-tile',
      bounds,
      width: 4,
      height: 4,
      url: '',
      minElevation: Math.min(...values),
      maxElevation: Math.max(...values),
    },
    heights: Float32Array.from(values),
  }
}

export function makeBuilding(overrides: Partial<BuildingRecord> = {}): BuildingRecord {
  const properties: BuildingSourceProperties = {
    id: 'osm-way-1',
    osmType: 'way',
    osmId: 1,
    sourceId: 'osm-pikine',
    ...(overrides.properties ?? {}),
  }
  const base: BuildingRecord = {
    id: 'osm-way-1',
    tileId: 'b-0-0',
    properties,
    outerRing: squareRing(DAKAR.lng, DAKAR.lat, 10),
    holes: [],
    centroid: { lng: DAKAR.lng, lat: DAKAR.lat },
    groundElevation: 10,
    height: deriveHeight(properties),
    use: 'yes',
  }
  return { ...base, ...overrides, properties }
}
