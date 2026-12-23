// Per-building geometry: footprint (with holes) -> walls -> simplified roof.
// Everything is generated in the MapLibre-aligned rendering frame.

import {
  BufferGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Path,
  Shape,
  Vector2,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { signedArea } from '@/lib/geo/polygon'
import type { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import type { BuildingRecord, BuildingSourceProperties, HeightInfo } from '@/reconstruction/types/Building'
import { buildGableRoof, buildPyramidRoof, roofHeightFor, roofKindFor } from './RoofBuilder'

export const FLOOR_HEIGHT_M = 3.0
export const DEFAULT_BUILDING_HEIGHT_M = 3.2
export const MAX_BUILDING_HEIGHT_M = 300

export interface BuildingPalette {
  wall: [number, number, number]
  roof: [number, number, number]
}

export interface HeightDerivationOptions {
  floorHeightM?: number
  defaultHeightM?: number
}

function toNumber(value: string | number | undefined): number | null {
  if (value === undefined) return null
  const cleaned = String(value).replace(',', '.').replace(/[^\d.]/g, '')
  const n = Number.parseFloat(cleaned)
  return Number.isFinite(n) ? n : null
}

function validHeight(n: number | null): n is number {
  return n !== null && n >= 1 && n <= MAX_BUILDING_HEIGHT_M
}

/**
 * Height with provenance. OSM tags are declarative, never surveyed.
 * Order: explicit height tag -> levels x assumed floor height -> default.
 */
export function deriveHeight(
  properties: BuildingSourceProperties,
  options: HeightDerivationOptions = {},
): HeightInfo {
  const floorHeight = options.floorHeightM ?? FLOOR_HEIGHT_M
  const defaultHeight = options.defaultHeightM ?? DEFAULT_BUILDING_HEIGHT_M
  const levels = properties.levelsTag ?? toNumber(properties['building:levels'])
  const heightTag = properties.heightTagM ?? toNumber(properties.height)

  if (validHeight(heightTag)) {
    return {
      heightM: heightTag,
      source: 'osm-height',
      verification: 'declared',
      confidence: 0.7,
      levels: levels !== null && levels >= 1 ? levels : null,
      note: 'Hauteur déclarée dans OSM. Donnée déclarative, non arpentée.',
    }
  }
  if (levels !== null && levels >= 1 && levels <= 100) {
    return {
      heightM: Math.round(levels * floorHeight * 10) / 10,
      source: 'osm-levels',
      verification: 'estimated',
      confidence: 0.55,
      levels,
      note: `Hauteur estimée: ${levels} niveau(x) × ${floorHeight.toFixed(1)} m (hauteur d’étage supposée).`,
    }
  }
  return {
    heightM: defaultHeight,
    source: 'estimated-default',
    verification: 'estimated',
    confidence: 0.2,
    levels: null,
    note: 'Hauteur par défaut: aucune hauteur ni niveau dans OSM. Estimation, pas une mesure.',
  }
}

export function buildingUse(properties: BuildingSourceProperties): string {
  return (
    properties['building:use'] ??
    properties.amenity ??
    properties.healthcare ??
    properties.shop ??
    properties.office ??
    properties.building ??
    'non renseigné'
  )
}

export function buildingPalette(use: string): BuildingPalette {
  const u = use.toLowerCase()
  if (u.includes('school') || u.includes('education') || u.includes('college')) {
    return { wall: [0.66, 0.56, 0.38], roof: [0.32, 0.25, 0.17] }
  }
  if (u.includes('hospital') || u.includes('clinic') || u.includes('health') || u.includes('doctor')) {
    return { wall: [0.58, 0.65, 0.62], roof: [0.24, 0.32, 0.3] }
  }
  if (u.includes('mosque') || u.includes('church') || u.includes('religious') || u.includes('worship')) {
    return { wall: [0.66, 0.6, 0.5], roof: [0.29, 0.26, 0.22] }
  }
  if (u.includes('commercial') || u.includes('shop') || u.includes('market') || u.includes('office')) {
    return { wall: [0.61, 0.57, 0.5], roof: [0.27, 0.25, 0.22] }
  }
  if (u.includes('industrial') || u.includes('warehouse')) {
    return { wall: [0.52, 0.54, 0.52], roof: [0.22, 0.24, 0.23] }
  }
  return { wall: [0.63, 0.56, 0.45], roof: [0.26, 0.21, 0.17] }
}

function hashString(value: string): number {
  let hash = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) / 4294967295
}

function dedupePoints(points: Vector2[], tolerance = 1e-4): Vector2[] {
  const out: Vector2[] = []
  for (const point of points) {
    const previous = out[out.length - 1]
    if (previous && Math.abs(previous.x - point.x) < tolerance && Math.abs(previous.y - point.y) < tolerance) {
      continue
    }
    out.push(point)
  }
  const first = out[0]
  const last = out[out.length - 1]
  if (first && last && out.length > 1 && Math.abs(first.x - last.x) < tolerance && Math.abs(first.y - last.y) < tolerance) {
    out.pop()
  }
  return out
}

/** WGS84 ring -> Shape-space points [east, north] in metres. */
export function projectRing(ring: [number, number][], cs: CoordinateSystem): Vector2[] {
  const points: Vector2[] = []
  for (const [lng, lat] of ring) {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue
    const p = cs.toMapScene({ lng, lat })
    points.push(new Vector2(p.x, -p.z))
  }
  return dedupePoints(points)
}

function planarArea(points: Vector2[]): number {
  return signedArea(points.map((p) => [p.x, p.y] as [number, number]))
}

function pointInPoints(point: Vector2, ring: Vector2[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i]!
    const b = ring[j]!
    const intersects =
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y || Number.EPSILON) + a.x
    if (intersects) inside = !inside
  }
  return inside
}

export interface BuildingGeometryOptions {
  /** Height of the footprint in the rendering frame (already exaggerated). */
  baseY: number
  buildingIndex: number
}

/**
 * Builds one building. Returns null when the footprint is degenerate after
 * validation (too few points, zero area).
 */
export function buildBuildingGeometry(
  record: BuildingRecord,
  cs: CoordinateSystem,
  options: BuildingGeometryOptions,
): BufferGeometry | null {
  const outer = projectRing(record.outerRing, cs)
  if (outer.length < 3 || Math.abs(planarArea(outer)) < 1) return null

  const holes: Vector2[][] = []
  for (const hole of record.holes) {
    const points = projectRing(hole, cs)
    if (points.length >= 3 && Math.abs(planarArea(points)) > 1 && pointInPoints(points[0]!, outer)) {
      holes.push(points)
    }
  }

  const shape = new Shape(outer)
  for (const hole of holes) shape.holes.push(new Path(hole))

  const roofKind = roofKindFor(record.properties['roof:shape'])
  const roofHeight = roofHeightFor(record.height.heightM, record.properties['roof:shape'])
  const wallHeight = Math.max(1, record.height.heightM - roofHeight)

  const walls = new ExtrudeGeometry(shape, {
    depth: wallHeight,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1,
  })
  walls.rotateX(-Math.PI / 2)
  walls.deleteAttribute('uv')

  const palette = buildingPalette(record.use)
  const variation = 0.94 + hashString(record.id) * 0.1
  const wallColor: [number, number, number] = [
    Math.min(1, palette.wall[0] * variation),
    Math.min(1, palette.wall[1] * variation),
    Math.min(1, palette.wall[2] * variation),
  ]

  const applyColors = (geometry: BufferGeometry, roof: boolean) => {
    const normals = geometry.getAttribute('normal')
    const count = geometry.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i += 1) {
      const isRoof = roof || normals.getY(i) > 0.5
      const color = isRoof ? palette.roof : wallColor
      colors[i * 3] = color[0]
      colors[i * 3 + 1] = color[1]
      colors[i * 3 + 2] = color[2]
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  }

  const applyIndex = (geometry: BufferGeometry) => {
    const count = geometry.getAttribute('position').count
    geometry.setAttribute(
      'aBuildingIndex',
      new Float32BufferAttribute(new Float32Array(count).fill(options.buildingIndex), 1),
    )
  }

  applyColors(walls, false)
  applyIndex(walls)

  const parts: BufferGeometry[] = [walls]

  if (roofHeight > 0) {
    const roofPoints = outer.map((p) => [p.x, p.y] as [number, number])
    const roof =
      roofKind === 'gable'
        ? buildGableRoof(roofPoints, wallHeight, roofHeight)
        : roofKind === 'pyramid'
          ? buildPyramidRoof(roofPoints, wallHeight, roofHeight)
          : null
    if (roof) {
      applyColors(roof, true)
      applyIndex(roof)
      parts.push(roof)
    }
  }

  const merged = mergeGeometries(parts, false)
  if (!merged) return null
  merged.translate(0, options.baseY, 0)
  merged.computeBoundingSphere()
  return merged
}
