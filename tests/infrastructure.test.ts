import { describe, expect, it } from 'vitest'
import type { GeoJsonFeature, LineStringGeometry, PointGeometry } from '@/lib/data/geojson'
import { buildRibbonGeometry } from '@/reconstruction/infrastructure/ribbon'
import { buildRoadLines } from '@/reconstruction/infrastructure/RoadBuilder'
import { buildFacilities } from '@/reconstruction/infrastructure/FacilityBuilder'
import type { FacilityProperties, RoadProperties } from '@/reconstruction/types/Infrastructure'
import { ElevationSampler } from '@/reconstruction/terrain/ElevationSampler'
import { DAKAR, makeCoordinateSystem, makeTerrainTile, metersPerDegLng } from './helpers'

const sampler = new ElevationSampler([makeTerrainTile(Array(16).fill(10))])
const cs = makeCoordinateSystem()

function roadFeature(): GeoJsonFeature<LineStringGeometry, RoadProperties> {
  const half = 50 / metersPerDegLng()
  return {
    type: 'Feature',
    geometry: {
      type: 'LineString',
      coordinates: [
        [DAKAR.lng - half, DAKAR.lat],
        [DAKAR.lng + half, DAKAR.lat],
      ],
    },
    properties: {
      id: 'road-1',
      osmType: 'way',
      osmId: 1,
      sourceId: 'osm-pikine',
      kind: 'road',
      lengthM: 100,
      highway: 'residential',
    },
  }
}

describe('road ribbons', () => {
  it('builds a mesh following the line with the class width', () => {
    const result = buildRibbonGeometry(buildRoadLines([roadFeature()]), cs, sampler, 1)
    expect(result.geometry).not.toBeNull()
    expect(result.keys).toEqual(['road-1'])
    const position = result.geometry!.getAttribute('position')
    expect(position.count).toBe(4)
    let minZ = Infinity
    let maxZ = -Infinity
    for (let i = 0; i < position.count; i += 1) {
      minZ = Math.min(minZ, position.getZ(i))
      maxZ = Math.max(maxZ, position.getZ(i))
    }
    expect(maxZ - minZ).toBeGreaterThan(4)
    expect(maxZ - minZ).toBeLessThan(8)
    const normal = result.geometry!.getAttribute('normal')
    for (let i = 0; i < normal.count; i += 1) expect(normal.getY(i)).toBeGreaterThan(0.9)
    const attribute = result.geometry!.getAttribute('aFeatureIndex')
    for (let i = 0; i < attribute.count; i += 1) expect(attribute.getX(i)).toBe(0)
  })

  it('skips lines that fall outside the terrain instead of inventing elevation', () => {
    const feature = roadFeature()
    feature.geometry.coordinates = [
      [0, 0],
      [0.001, 0.001],
    ]
    const result = buildRibbonGeometry(buildRoadLines([feature]), cs, sampler, 1)
    expect(result.geometry).toBeNull()
    expect(result.skipped).toBe(1)
  })
})

describe('facility markers', () => {
  function facility(id: string, lng: number, lat: number): GeoJsonFeature<PointGeometry, FacilityProperties> {
    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lng, lat] },
      properties: {
        id,
        osmType: 'node',
        osmId: Number(id.split('-')[1] ?? 1),
        sourceId: 'osm-pikine',
        category: 'hospital',
      },
    }
  }

  it('creates one instance per mappable facility', () => {
    const built = buildFacilities([facility('n-1', DAKAR.lng, DAKAR.lat), facility('n-2', DAKAR.lng + 0.0005, DAKAR.lat + 0.0005)], cs, sampler, 1)
    expect(built.mesh).not.toBeNull()
    expect(built.mesh!.count).toBe(2)
    expect(built.keys).toEqual(['n-1', 'n-2'])
    expect(built.mesh!.instanceColor).not.toBeNull()
  })

  it('skips facilities outside terrain coverage', () => {
    const built = buildFacilities([facility('n-3', 0, 0)], cs, sampler, 1)
    expect(built.mesh).toBeNull()
    expect(built.skipped).toBe(1)
  })
})
