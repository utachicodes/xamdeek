// Shared ribbon geometry for roads and drainage: follows the real OSM line,
// width in metres, draped on the terrain, per-vertex feature index for picking.

import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import type { ElevationSampler } from '@/reconstruction/terrain/ElevationSampler'

export interface RibbonLine {
  id: string
  coords: [number, number][]
  widthM: number
  liftM: number
  color: [number, number, number]
}

export interface RibbonResult {
  geometry: BufferGeometry | null
  keys: string[]
  skipped: number
}

interface Projected {
  x: number
  y: number
  z: number
}

export function buildRibbonGeometry(
  lines: RibbonLine[],
  cs: CoordinateSystem,
  sampler: ElevationSampler,
  exaggeration: number,
): RibbonResult {
  const positions: number[] = []
  const colors: number[] = []
  const featureIndices: number[] = []
  const indices: number[] = []
  const keys: string[] = []
  let skipped = 0
  let vertexOffset = 0

  for (const line of lines) {
    const projected: Projected[] = []
    for (const [lng, lat] of line.coords) {
      const sample = sampler.sample(lng, lat)
      if (!sample) continue
      const p = cs.toMapScene({ lng, lat, elevation: sample.elevation * exaggeration })
      projected.push({ x: p.x, y: p.y + line.liftM, z: p.z })
    }
    if (projected.length < 2) {
      skipped += 1
      continue
    }
    const featureIndex = keys.length
    keys.push(line.id)
    const half = line.widthM / 2
    const leftIndices: number[] = []
    const rightIndices: number[] = []

    for (let i = 0; i < projected.length; i += 1) {
      const current = projected[i]!
      const previous = projected[Math.max(0, i - 1)]!
      const next = projected[Math.min(projected.length - 1, i + 1)]!
      let dx = next.x - previous.x
      let dz = next.z - previous.z
      const length = Math.hypot(dx, dz)
      if (length < 1e-6) {
        dx = 1
        dz = 0
      } else {
        dx /= length
        dz /= length
      }
      // Left normal in XZ.
      const nx = -dz
      const nz = dx
      const left = { x: current.x + nx * half, y: current.y, z: current.z + nz * half }
      const right = { x: current.x - nx * half, y: current.y, z: current.z - nz * half }
      for (const point of [left, right]) {
        positions.push(point.x, point.y, point.z)
        colors.push(...line.color)
        featureIndices.push(featureIndex)
      }
      leftIndices.push(vertexOffset)
      rightIndices.push(vertexOffset + 1)
      vertexOffset += 2
    }

    for (let i = 0; i < projected.length - 1; i += 1) {
      const l0 = leftIndices[i]!
      const r0 = rightIndices[i]!
      const l1 = leftIndices[i + 1]!
      const r1 = rightIndices[i + 1]!
      pushTriangle(l0, r0, l1)
      pushTriangle(r0, r1, l1)
    }
  }

  function pushTriangle(a: number, b: number, c: number): void {
    const ax = positions[a * 3]!
    const az = positions[a * 3 + 2]!
    const bx = positions[b * 3]!
    const bz = positions[b * 3 + 2]!
    const cx = positions[c * 3]!
    const cz = positions[c * 3 + 2]!
    // Y component of (b-a) x (c-a): ensure upward-facing winding.
    const normalY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az)
    if (normalY >= 0) indices.push(a, b, c)
    else indices.push(a, c, b)
  }

  if (positions.length === 0) return { geometry: null, keys, skipped }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('aFeatureIndex', new Float32BufferAttribute(featureIndices, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return { geometry, keys, skipped }
}
