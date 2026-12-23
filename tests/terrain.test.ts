import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { ElevationSampler } from '@/reconstruction/terrain/ElevationSampler'
import { decodeHeightGrid } from '@/reconstruction/terrain/TerrainLoader'
import { buildTerrainGeometry } from '@/reconstruction/terrain/TerrainBuilder'
import { DAKAR, makeCoordinateSystem, makeTerrainTile } from './helpers'

describe('terrain decoding', () => {
  it('decodes Int16 little-endian with scale and offset', () => {
    const buffer = new ArrayBuffer(8)
    const view = new DataView(buffer)
    view.setInt16(0, 123, true)
    view.setInt16(2, -45, true)
    view.setInt16(4, 0, true)
    view.setInt16(6, 3000, true)
    const grid = decodeHeightGrid(buffer, 2, 2, 0.1, 0)
    expect(grid[0]).toBeCloseTo(12.3, 5)
    expect(grid[1]).toBeCloseTo(-4.5, 5)
    expect(grid[2]).toBe(0)
    expect(grid[3]).toBeCloseTo(300, 5)
  })

  it('rejects a buffer with the wrong size', () => {
    expect(() => decodeHeightGrid(new ArrayBuffer(6), 2, 2, 0.1, 0)).toThrow(/invalide/i)
  })
})

describe('ElevationSampler', () => {
  const tile = makeTerrainTile([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])
  const sampler = new ElevationSampler([tile])

  it('bilinearly interpolates at the centre (pixel-centre convention)', () => {
    // Centre -> grid (1.5, 1.5) -> mean(5, 6, 9, 10) = 7.5
    expect(sampler.sample(DAKAR.lng, DAKAR.lat)?.elevation).toBeCloseTo(7.5, 6)
  })

  it('returns null outside coverage instead of inventing a height', () => {
    expect(sampler.sample(0, 0)).toBeNull()
  })

  it('clamps at the tile edge and says so', () => {
    const [w, s, e, n] = tile.meta.bounds
    const sample = sampler.sample(w + (e - w) * 0.0001, n - (n - s) * 0.0001)
    expect(sample).not.toBeNull()
    expect(sample?.clamped).toBe(true)
  })

  it('reports real statistics', () => {
    const stats = sampler.stats
    expect(stats.minElevation).toBe(0)
    expect(stats.maxElevation).toBe(15)
    expect(stats.meanElevation).toBeCloseTo(7.5, 6)
    expect(stats.tileCount).toBe(1)
  })
})

describe('terrain mesh', () => {
  const cs = makeCoordinateSystem()

  it('builds one vertex per DEM cell and two triangles per quad', () => {
    const built = buildTerrainGeometry(makeTerrainTile([]), cs, { exaggeration: 1 })
    expect(built.stats.vertices).toBe(16)
    expect(built.stats.triangles).toBe(18)
    const position = built.geometry.getAttribute('position')
    expect(position.count).toBe(16)
  })

  it('has upward face winding', () => {
    const built = buildTerrainGeometry(makeTerrainTile(Array(16).fill(8)), cs, { exaggeration: 1 })
    const normal = built.geometry.getAttribute('normal')
    for (let i = 0; i < normal.count; i += 1) {
      expect(normal.getY(i)).toBeGreaterThan(0.99)
    }
  })

  it('maps rows to south and columns to east', () => {
    const built = buildTerrainGeometry(makeTerrainTile(Array(16).fill(8)), cs, { exaggeration: 1 })
    const position = built.geometry.getAttribute('position')
    const [w, , e] = makeTerrainTile([]).meta.bounds
    const westX = position.getX(0)
    const eastX = position.getX(3)
    expect(eastX).toBeGreaterThan(westX)
    const northZ = position.getZ(0)
    const southZ = position.getZ(12)
    expect(southZ).toBeGreaterThan(northZ)
    // Tile is centred on the coordinate-system origin.
    expect((westX + eastX) / 2).toBeCloseTo(0, 0)
    expect(Number.isFinite(w) && Number.isFinite(e)).toBe(true)
  })

  it('applies vertical exaggeration only to elevation', () => {
    const flat = makeTerrainTile(Array(16).fill(10))
    const normal = buildTerrainGeometry(flat, cs, { exaggeration: 1 }).geometry.getAttribute('position')
    const exaggerated = buildTerrainGeometry(flat, cs, { exaggeration: 2 }).geometry.getAttribute('position')
    // Horizontal positions unchanged, vertical doubles.
    const a = new Vector3(normal.getX(5), normal.getY(5), normal.getZ(5))
    const b = new Vector3(exaggerated.getX(5), exaggerated.getY(5), exaggerated.getZ(5))
    expect(b.x).toBeCloseTo(a.x, 6)
    expect(b.z).toBeCloseTo(a.z, 6)
    expect(b.y).toBeCloseTo(a.y * 2, 3)
  })

  it('supports downsampling', () => {
    const built = buildTerrainGeometry(makeTerrainTile([]), cs, { exaggeration: 1, step: 2 })
    expect(built.stats.vertices).toBe(4)
    expect(built.stats.triangles).toBe(2)
  })
})
