// Simplified roof massing.
//
// Declared OSM roof shapes are honoured when a massing approximation is
// defensible: hipped/pyramid/dome/cone -> pyramid over the convex hull;
// gabled/half-hipped -> gable over the oriented bounding box. Skillion and
// unknown shapes stay flat: the declared shape is shown in the inspector and
// no slope is invented. This is an approximation, documented in
// docs/LIMITATIONS.md - not a measured roof.

import { BufferGeometry, Float32BufferAttribute } from 'three'
import { convexHull } from '@/lib/geo/polygon'

const PITCHED_SHAPES = new Set(['hipped', 'pyramid', 'pyramidal', 'dome', 'cone'])
const GABLE_SHAPES = new Set(['gabled', 'gable', 'half-hipped'])

export type RoofKind = 'flat' | 'pyramid' | 'gable'

export function roofKindFor(roofShape: string | undefined): RoofKind {
  const shape = (roofShape ?? '').toLowerCase()
  if (PITCHED_SHAPES.has(shape)) return 'pyramid'
  if (GABLE_SHAPES.has(shape)) return 'gable'
  return 'flat'
}

export function isPitchedRoofSupported(roofShape: string | undefined): boolean {
  return roofKindFor(roofShape) !== 'flat'
}

/** Roof height to subtract from the declared total height (0 when unsupported). */
export function roofHeightFor(totalHeightM: number, roofShape: string | undefined): number {
  if (!isPitchedRoofSupported(roofShape)) return 0
  return Math.min(2.5, Math.max(0.8, totalHeightM * 0.15))
}

/**
 * Pyramid roof from hull edges to an apex.
 * Input points are [x, north] in scene metres. Output sits at eaveY, Y-up,
 * with z south (so north input is negated).
 */
export function buildPyramidRoof(
  points: [number, number][],
  eaveY: number,
  roofHeight: number,
): BufferGeometry | null {
  const hull = convexHull(points)
  if (hull.length < 3) return null
  const cx = hull.reduce((sum, p) => sum + p[0], 0) / hull.length
  const cy = hull.reduce((sum, p) => sum + p[1], 0) / hull.length
  const apex: [number, number, number] = [cx, eaveY + roofHeight, -cy]
  const positions: number[] = []

  for (let i = 0; i < hull.length; i += 1) {
    const a = hull[i]!
    const b = hull[(i + 1) % hull.length]!
    let A: [number, number, number] = [a[0], eaveY, -a[1]]
    let B: [number, number, number] = [b[0], eaveY, -b[1]]

    const ab: [number, number, number] = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]
    const ap: [number, number, number] = [apex[0] - A[0], apex[1] - A[1], apex[2] - A[2]]
    const normal: [number, number, number] = [
      ab[1] * ap[2] - ab[2] * ap[1],
      ab[2] * ap[0] - ab[0] * ap[2],
      ab[0] * ap[1] - ab[1] * ap[0],
    ]
    const midX = (A[0] + B[0]) / 2
    const midZ = (A[2] + B[2]) / 2
    const outward = normal[0] * (midX - cx) + normal[2] * (midZ - -cy)
    if (outward < 0) {
      const temp = A
      A = B
      B = temp
    }
    positions.push(...A, ...B, ...apex)
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

/**
 * Gable roof over the footprint's oriented bounding box.
 * The ridge follows the principal axis; the OBB may overhang concave
 * footprints (documented massing approximation, not a measured roof).
 */
export function buildGableRoof(
  points: [number, number][],
  eaveY: number,
  roofHeight: number,
): BufferGeometry | null {
  const hull = convexHull(points)
  if (hull.length < 3 || roofHeight <= 0) return null
  const cx = hull.reduce((sum, p) => sum + p[0], 0) / hull.length
  const cy = hull.reduce((sum, p) => sum + p[1], 0) / hull.length

  let cxx = 0
  let cyy = 0
  let cxy = 0
  for (const [x, y] of hull) {
    const dx = x - cx
    const dy = y - cy
    cxx += dx * dx
    cyy += dy * dy
    cxy += dx * dy
  }
  const theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy)
  const ax = Math.cos(theta)
  const ay = Math.sin(theta)
  const px = -ay
  const py = ax

  let umin = Infinity
  let umax = -Infinity
  let vmin = Infinity
  let vmax = -Infinity
  for (const [x, y] of hull) {
    const dx = x - cx
    const dy = y - cy
    const u = dx * ax + dy * ay
    const v = dx * px + dy * py
    if (u < umin) umin = u
    if (u > umax) umax = u
    if (v < vmin) vmin = v
    if (v > vmax) vmax = v
  }
  if (umax - umin < 1 || vmax - vmin < 0.5) return null

  const corner = (u: number, v: number): [number, number] => [
    cx + ax * u + px * v,
    cy + ay * u + py * v,
  ]
  const vmid = (vmin + vmax) / 2
  const toScene = (point: [number, number], y: number): [number, number, number] => [point[0], y, -point[1]]

  const A = toScene(corner(umin, vmin), eaveY)
  const B = toScene(corner(umax, vmin), eaveY)
  const C = toScene(corner(umax, vmax), eaveY)
  const D = toScene(corner(umin, vmax), eaveY)
  const R0 = toScene(corner(umin, vmid), eaveY + roofHeight)
  const R1 = toScene(corner(umax, vmid), eaveY + roofHeight)

  const positions: number[] = []
  const push = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    const ab: [number, number, number] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const ac: [number, number, number] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const normal: [number, number, number] = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ]
    const midX = (a[0] + b[0] + c[0]) / 3
    const midZ = (a[2] + b[2] + c[2]) / 3
    const outward = normal[0] * (midX - cx) + normal[2] * (midZ - -cy)
    if (outward >= 0) positions.push(...a, ...b, ...c)
    else positions.push(...a, ...c, ...b)
  }

  // Long slopes.
  push(A, R0, R1)
  push(A, R1, B)
  push(C, R1, R0)
  push(C, R0, D)
  // Gable ends.
  push(D, R0, A)
  push(B, R1, C)

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}
