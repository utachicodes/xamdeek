import { describe, expect, it } from 'vitest'
import type { FloodSampleMeta } from '@/lib/data/types'
import { buildWaterGeometry, decodeDepthGrid, depthAt, maxDepthOverRing } from '@/reconstruction/analysis/FloodManager'
import { ElevationSampler } from '@/reconstruction/terrain/ElevationSampler'
import { makeCoordinateSystem, makeTerrainTile } from './helpers'

const terrain = makeTerrainTile(Array(16).fill(10))
const sampler = new ElevationSampler([terrain])
const cs = makeCoordinateSystem()
const [west, south, east, north] = terrain.meta.bounds

const meta: FloodSampleMeta = {
  sourceId: 'synthetic-test',
  synthetic: true,
  label: 'test',
  depthEncoding: 'int16le',
  depthScale: 0.01,
  url: '',
  bounds: terrain.meta.bounds,
  width: 4,
  height: 4,
  maxDepthM: 1,
}

const depth = Float32Array.from([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 0.5, 0.2, 0.1, 0, 0])

function centreLng(col: number): number {
  return west + ((col + 0.5) / 4) * (east - west)
}
function centreLat(row: number): number {
  return north - ((row + 0.5) / 4) * (north - south)
}

describe('flood depth decoding', () => {
  it('decodes centimetres to metres and rejects wrong sizes', () => {
    const buffer = new ArrayBuffer(8)
    const view = new DataView(buffer)
    view.setInt16(0, 125, true)
    view.setInt16(2, -10, true)
    view.setInt16(4, 0, true)
    view.setInt16(6, 50, true)
    const decoded = decodeDepthGrid(buffer, { ...meta, width: 2, height: 2 })
    expect(decoded[0]).toBeCloseTo(1.25, 5)
    expect(decoded[1]).toBe(0) // negative depths are clamped, never meaningful
    expect(decoded[3]).toBeCloseTo(0.5, 5)
    expect(() => decodeDepthGrid(new ArrayBuffer(4), { ...meta, width: 2, height: 2 })).toThrow(/invalide/i)
  })
})

describe('flood sampling', () => {
  it('returns the cell value at a pixel centre', () => {
    expect(depthAt(meta, depth, centreLng(1), centreLat(1))).toBeCloseTo(0.5, 5)
  })

  it('interpolates bilinearly between cells', () => {
    const lng = west + 0.25 * (east - west) // halfway between the centres of col 0 and col 1
    expect(depthAt(meta, depth, lng, centreLat(0))).toBeCloseTo(0.05, 5)
  })

  it('returns 0 outside the grid instead of inventing water', () => {
    expect(depthAt(meta, depth, 0, 0)).toBe(0)
  })

  it('finds the maximum over a footprint ring', () => {
    const ring: [number, number][] = [
      [centreLng(1), centreLat(1)],
      [centreLng(2), centreLat(1)],
      [centreLng(2), centreLat(2)],
      [centreLng(1), centreLat(2)],
      [centreLng(1), centreLat(1)],
    ]
    expect(maxDepthOverRing(meta, depth, ring)).toBeGreaterThanOrEqual(0.5)
  })
})

describe('water surface', () => {
  it('builds triangles only where depth exceeds the threshold', () => {
    const uniform = Float32Array.from({ length: 16 }, () => 0.5)
    const surface = buildWaterGeometry({ meta, depth: uniform }, cs, sampler, 1)
    expect(surface.wetCells).toBe(9)
    expect(surface.geometry).not.toBeNull()
    expect(surface.geometry!.getAttribute('position').count).toBe(9 * 6)
    expect(surface.geometry!.getAttribute('color').count).toBe(9 * 6)
  })

  it('produces no geometry for a dry grid', () => {
    const dry = new Float32Array(16)
    const surface = buildWaterGeometry({ meta, depth: dry }, cs, sampler, 1)
    expect(surface.wetCells).toBe(0)
    expect(surface.geometry).toBeNull()
  })

  it('keeps the water surface above the terrain', () => {
    const uniform = Float32Array.from({ length: 16 }, () => 0.5)
    const geometry = buildWaterGeometry({ meta, depth: uniform }, cs, sampler, 1).geometry!
    const position = geometry.getAttribute('position')
    for (let i = 0; i < position.count; i += 1) {
      expect(position.getY(i)).toBeGreaterThan(10)
    }
  })
})
