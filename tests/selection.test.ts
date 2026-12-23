import { describe, expect, it } from 'vitest'
import { MeshStandardMaterial, Raycaster, Vector3 } from 'three'
import { BuildingManager } from '@/reconstruction/buildings/BuildingManager'
import { ElevationSampler } from '@/reconstruction/terrain/ElevationSampler'
import type { RawBuildingTile } from '@/reconstruction/types/Building'
import { DAKAR, makeCoordinateSystem, makeTerrainTile, squareRing } from './helpers'

function rawTile(id = 'b-0-0'): RawBuildingTile {
  return {
    meta: { id, bounds: [-17.3989, 14.7565, -17.3823, 14.7725], count: 1, url: '' },
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [squareRing(DAKAR.lng, DAKAR.lat, 10)] },
        properties: { id: 'osm-way-1', osmType: 'way', osmId: 1, sourceId: 'osm-pikine' },
      },
    ],
  }
}

describe('3D building selection', () => {
  const cs = makeCoordinateSystem()
  const sampler = new ElevationSampler([makeTerrainTile(Array(16).fill(10))])

  it('maps a raycast hit back to its building record', () => {
    const manager = new BuildingManager(cs, sampler, new MeshStandardMaterial())
    const stats = manager.addTile(rawTile(), 1)
    expect(stats.buildings).toBe(1)
    expect(manager.getStats().tiles).toBe(1)

    const record = manager.getRecord('osm-way-1')
    expect(record).toBeDefined()
    expect(record!.groundElevation).toBeCloseTo(10, 0)

    const raycaster = new Raycaster(new Vector3(0, 500, 0), new Vector3(0, -1, 0))
    expect(manager.pick(raycaster)?.id).toBe('osm-way-1')

    const miss = new Raycaster(new Vector3(5000, 500, 5000), new Vector3(0, -1, 0))
    expect(manager.pick(miss)).toBeNull()
  })

  it('highlights and clears a selected building', () => {
    const manager = new BuildingManager(cs, sampler, new MeshStandardMaterial())
    manager.addTile(rawTile(), 1)
    expect(manager.highlight('osm-way-1')?.id).toBe('osm-way-1')
    expect(manager.highlightGroup.children.length).toBe(1)
    manager.clearHighlight()
    expect(manager.highlightGroup.children.length).toBe(0)
    expect(manager.highlight('unknown')).toBeNull()
  })

  it('replaces a tile instead of duplicating it', () => {
    const manager = new BuildingManager(cs, sampler, new MeshStandardMaterial())
    manager.addTile(rawTile(), 1)
    manager.addTile(rawTile(), 2)
    expect(manager.getStats().tiles).toBe(1)
    expect(manager.getStats().buildings).toBe(1)
  })
})
