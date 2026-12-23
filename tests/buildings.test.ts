import { describe, expect, it } from 'vitest'
import { Box3 } from 'three'
import {
  buildBuildingGeometry,
  deriveHeight,
  projectRing,
} from '@/reconstruction/buildings/BuildingGeometry'
import { buildGableRoof, buildPyramidRoof, roofHeightFor, roofKindFor } from '@/reconstruction/buildings/RoofBuilder'
import { DAKAR, makeBuilding, makeCoordinateSystem, squareRing } from './helpers'
import { signedArea } from '@/lib/geo/polygon'

const cs = makeCoordinateSystem()

function bounds(geometry: ReturnType<typeof buildBuildingGeometry>) {
  if (!geometry) throw new Error('geometry expected')
  geometry.computeBoundingBox()
  return geometry.boundingBox ?? new Box3()
}

describe('height provenance', () => {
  it('trusts an explicit OSM height but marks it declared, not surveyed', () => {
    const info = deriveHeight({ id: 'x', osmType: 'way', osmId: 1, sourceId: 's', heightTagM: 12.5 })
    expect(info.heightM).toBe(12.5)
    expect(info.source).toBe('osm-height')
    expect(info.verification).toBe('declared')
    expect(info.confidence).toBeGreaterThan(0.6)
    expect(info.note).toMatch(/non arpentée/i)
  })

  it('derives from levels with an explicit floor-height assumption', () => {
    const info = deriveHeight({ id: 'x', osmType: 'way', osmId: 1, sourceId: 's', levelsTag: 3 })
    expect(info.heightM).toBeCloseTo(9, 5)
    expect(info.source).toBe('osm-levels')
    expect(info.verification).toBe('estimated')
    expect(info.note).toMatch(/supposée/i)
  })

  it('falls back to a labelled default and never claims a measurement', () => {
    const info = deriveHeight({ id: 'x', osmType: 'way', osmId: 1, sourceId: 's' })
    expect(info.source).toBe('estimated-default')
    expect(info.verification).toBe('estimated')
    expect(info.confidence).toBeLessThan(0.3)
  })

  it('ignores invalid tags', () => {
    const info = deriveHeight({ id: 'x', osmType: 'way', osmId: 1, sourceId: 's', heightTagM: 0, levelsTag: 2 })
    expect(info.source).toBe('osm-levels')
  })
})

describe('footprint projection', () => {
  it('projects a 10 m square to ~100 m²', () => {
    const ring = squareRing(DAKAR.lng, DAKAR.lat, 10)
    const points = projectRing(ring, cs)
    expect(points).toHaveLength(4)
    const area = Math.abs(signedArea(points.map((p) => [p.x, p.y] as [number, number])))
    expect(area).toBeGreaterThan(95)
    expect(area).toBeLessThan(105)
  })

  it('drops duplicate points', () => {
    const ring = squareRing(DAKAR.lng, DAKAR.lat, 10)
    const withDuplicates: [number, number][] = [ring[0]!, ring[0]!, ...ring.slice(1)]
    expect(projectRing(withDuplicates, cs)).toHaveLength(4)
  })
})

describe('building geometry', () => {
  it('extrudes a footprint to its height above the ground', () => {
    const record = makeBuilding()
    const geometry = buildBuildingGeometry(record, cs, { baseY: 10, buildingIndex: 3 })
    const box = bounds(geometry)
    expect(box.min.y).toBeCloseTo(10, 3)
    expect(box.max.y).toBeCloseTo(10 + record.height.heightM, 3)
    const count = geometry!.getAttribute('position').count
    expect(geometry!.getAttribute('color').count).toBe(count)
    const index = geometry!.getAttribute('aBuildingIndex')
    expect(index.count).toBe(count)
    for (let i = 0; i < index.count; i += 1) expect(index.getX(i)).toBe(3)
  })

  it('supports holes and does not cap over them', () => {
    const outer = squareRing(DAKAR.lng, DAKAR.lat, 20)
    const hole = squareRing(DAKAR.lng, DAKAR.lat, 5)
    const record = makeBuilding({ outerRing: outer, holes: [hole] })
    const geometry = buildBuildingGeometry(record, cs, { baseY: 0, buildingIndex: 0 })
    expect(geometry).not.toBeNull()
    const position = geometry!.getAttribute('position')
    geometry!.computeBoundingBox()
    const topY = geometry!.boundingBox!.max.y
    const holePoints = projectRing(hole, cs)
    const holeCenter = {
      x: holePoints.reduce((sum, p) => sum + p.x, 0) / holePoints.length,
      y: holePoints.reduce((sum, p) => sum + p.y, 0) / holePoints.length,
    }
    let verticesInsideHoleOnTop = 0
    for (let i = 0; i < position.count; i += 1) {
      if (Math.abs(position.getY(i) - topY) > 0.01) continue
      const x = position.getX(i)
      const z = position.getZ(i)
      // Hole in (x, -z) shape space; holeCenter is in shape space.
      const inside =
        Math.abs(x - holeCenter.x) < 2 &&
        Math.abs(-z - holeCenter.y) < 2
      if (inside) verticesInsideHoleOnTop += 1
    }
    expect(verticesInsideHoleOnTop).toBe(0)
  })

  it('adds a supported pitched roof without exceeding the declared height', () => {
    const record = makeBuilding({
      properties: {
        id: 'osm-way-1',
        osmType: 'way',
        osmId: 1,
        sourceId: 'osm-pikine',
        'roof:shape': 'hipped',
      },
      height: deriveHeight({ id: 'x', osmType: 'way', osmId: 1, sourceId: 's', heightTagM: 9 }),
    })
    const geometry = buildBuildingGeometry(record, cs, { baseY: 0, buildingIndex: 0 })
    const box = bounds(geometry)
    expect(box.max.y).toBeCloseTo(9, 2)
  })

  it('rejects degenerate footprints instead of drawing junk', () => {
    const ring: [number, number][] = [
      [DAKAR.lng, DAKAR.lat],
      [DAKAR.lng + 0.00001, DAKAR.lat],
      [DAKAR.lng, DAKAR.lat],
      [DAKAR.lng + 0.00001, DAKAR.lat],
    ]
    const record = makeBuilding({ outerRing: ring })
    expect(buildBuildingGeometry(record, cs, { baseY: 0, buildingIndex: 0 })).toBeNull()
  })
})

describe('roof massing', () => {
  it('classifies declared roof shapes and only builds supported ones', () => {
    expect(roofHeightFor(10, 'hipped')).toBeGreaterThan(0)
    expect(roofHeightFor(10, 'gabled')).toBeGreaterThan(0)
    expect(roofHeightFor(10, 'skillion')).toBe(0)
    expect(roofHeightFor(10, undefined)).toBe(0)
    expect(roofKindFor('gabled')).toBe('gable')
    expect(roofKindFor('hipped')).toBe('pyramid')
    expect(roofKindFor('flat')).toBe('flat')
  })

  it('keeps the eave at the given height and the apex above it', () => {
    const square: [number, number][] = [
      [-5, -5],
      [5, -5],
      [5, 5],
      [-5, 5],
    ]
    const roof = buildPyramidRoof(square, 4, 1.5)
    expect(roof).not.toBeNull()
    roof!.computeBoundingBox()
    expect(roof!.boundingBox!.min.y).toBeCloseTo(4, 5)
    expect(roof!.boundingBox!.max.y).toBeCloseTo(5.5, 5)
  })

  it('builds a gable roof with a ridge along the long axis', () => {
    const elongated: [number, number][] = [
      [-10, -3],
      [10, -3],
      [10, 3],
      [-10, 3],
    ]
    const roof = buildGableRoof(elongated, 4, 2)
    expect(roof).not.toBeNull()
    roof!.computeBoundingBox()
    expect(roof!.boundingBox!.min.y).toBeCloseTo(4, 5)
    expect(roof!.boundingBox!.max.y).toBeCloseTo(6, 5)
    // 6 triangles, non-indexed.
    expect(roof!.getAttribute('position').count).toBe(18)
    const position = roof!.getAttribute('position')
    let ridgeVertices = 0
    for (let i = 0; i < position.count; i += 1) {
      if (Math.abs(position.getY(i) - 6) < 1e-6) ridgeVertices += 1
    }
    expect(ridgeVertices).toBeGreaterThan(0)
  })
})
