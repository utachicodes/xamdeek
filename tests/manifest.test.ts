import { describe, expect, it } from 'vitest'
import { ManifestError, parseManifest } from '@/lib/data/manifest'

const valid = {
  schemaVersion: 1,
  generatedAt: '2026-12-23T00:00:00.000Z',
  pilot: {
    id: 'pikine-centre',
    name: 'Pikine centre',
    commune: 'Pikine',
    bbox: [-17.3988, 14.7565, -17.3823, 14.7725],
    center: [-17.3906, 14.7645],
    displayCrs: 'EPSG:4326',
    workingCrs: 'EPSG:32628',
  },
  sources: [],
  terrain: {
    sourceId: 'dem',
    encoding: 'int16le',
    heightScale: 0.1,
    heightOffset: 0,
    rows: 'north-to-south',
    nativeResolutionM: 30,
    pixelResolutionM: 9.2,
    tiles: [
      {
        id: 't',
        bounds: [-17.4023, 14.7536, -17.3804, 14.7749],
        width: 256,
        height: 256,
        url: '/data/terrain/t.bin',
        minElevation: 0,
        maxElevation: 24,
      },
    ],
  },
  layers: {},
}

describe('manifest validation', () => {
  it('accepts a well-formed manifest', () => {
    const manifest = parseManifest(valid)
    expect(manifest.pilot?.commune).toBe('Pikine')
    expect(manifest.terrain?.tiles).toHaveLength(1)
  })

  it('rejects an unsupported schema version', () => {
    expect(() => parseManifest({ ...valid, schemaVersion: 2 })).toThrow(ManifestError)
  })

  it('rejects a manifest without terrain', () => {
    expect(() => parseManifest({ ...valid, terrain: null })).toThrow(/terrain/i)
  })

  it('rejects invalid tile bounds', () => {
    const broken = {
      ...valid,
      terrain: { ...valid.terrain, tiles: [{ ...valid.terrain.tiles[0], bounds: [1, 2, 3] }] },
    }
    expect(() => parseManifest(broken)).toThrow(/bounds/i)
  })

  it('rejects a non-object', () => {
    expect(() => parseManifest('nope')).toThrow(ManifestError)
  })
})
