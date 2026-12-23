// Flood depth visualisation and exposure analysis.
//
// The depth field can be a real LISFLOOD-FP output in the future; the shipped
// sample is synthetic and every surface that consumes it must keep the
// `synthetic` flag. No hydrological calculation happens here: this module only
// samples a depth raster and intersects it with building footprints.

import {
  BufferGeometry,
  Float32BufferAttribute,
  GreaterEqualDepth,
  Group,
  Mesh,
  MeshStandardMaterial,
} from 'three'
import type { FloodSampleMeta } from '@/lib/data/types'
import type { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import type { ElevationSampler } from '@/reconstruction/terrain/ElevationSampler'
import type { BuildingManager } from '@/reconstruction/buildings/BuildingManager'
import type { AssetLoader } from '@/reconstruction/tiles/AssetLoader'

export interface FloodStats {
  synthetic: boolean
  wetCells: number
  maxDepthM: number
  exposedBuildings: number
  totalBuildings: number
}

export interface FloodGrid {
  meta: FloodSampleMeta
  depth: Float32Array
}

export function decodeDepthGrid(buffer: ArrayBuffer, meta: FloodSampleMeta): Float32Array {
  const expected = meta.width * meta.height * 2
  if (buffer.byteLength !== expected) {
    throw new Error(
      `Grille d’inondation invalide: ${buffer.byteLength} octets, ${expected} attendus (${meta.width}x${meta.height}).`,
    )
  }
  const view = new DataView(buffer)
  const depth = new Float32Array(meta.width * meta.height)
  for (let i = 0; i < depth.length; i += 1) {
    depth[i] = Math.max(0, view.getInt16(i * 2, true) * meta.depthScale)
  }
  return depth
}

interface GridPosition {
  x: number
  y: number
}

function gridPosition(meta: FloodSampleMeta, lng: number, lat: number): GridPosition | null {
  const [w, s, e, n] = meta.bounds
  if (lng < w || lng > e || lat < s || lat > n) return null
  return {
    x: ((lng - w) / (e - w)) * meta.width - 0.5,
    y: ((n - lat) / (n - s)) * meta.height - 0.5,
  }
}

/** Bilinear depth sample; 0 outside the grid. */
export function depthAt(meta: FloodSampleMeta, depth: Float32Array, lng: number, lat: number): number {
  const position = gridPosition(meta, lng, lat)
  if (!position) return 0
  const x = Math.min(meta.width - 1, Math.max(0, position.x))
  const y = Math.min(meta.height - 1, Math.max(0, position.y))
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const x1 = Math.min(meta.width - 1, x0 + 1)
  const y1 = Math.min(meta.height - 1, y0 + 1)
  const tx = x - x0
  const ty = y - y0
  const d00 = depth[y0 * meta.width + x0] ?? 0
  const d10 = depth[y0 * meta.width + x1] ?? d00
  const d01 = depth[y1 * meta.width + x0] ?? d00
  const d11 = depth[y1 * meta.width + x1] ?? d01
  const top = d00 * (1 - tx) + d10 * tx
  const bottom = d01 * (1 - tx) + d11 * tx
  return top * (1 - ty) + bottom * ty
}

/** Maximum depth over a footprint ring (vertices, edge midpoints, centroid). */
export function maxDepthOverRing(
  meta: FloodSampleMeta,
  depth: Float32Array,
  ring: [number, number][],
): number {
  if (ring.length === 0) return 0
  let max = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < ring.length; i += 1) {
    const point = ring[i]!
    const next = ring[(i + 1) % ring.length]!
    cx += point[0]
    cy += point[1]
    max = Math.max(max, depthAt(meta, depth, point[0], point[1]))
    max = Math.max(max, depthAt(meta, depth, (point[0] + next[0]) / 2, (point[1] + next[1]) / 2))
  }
  max = Math.max(max, depthAt(meta, depth, cx / ring.length, cy / ring.length))
  return max
}

const SHALLOW: [number, number, number] = [0.68, 0.8, 0.85]
const MID: [number, number, number] = [0.39, 0.62, 0.72]
const DEEP: [number, number, number] = [0.05, 0.28, 0.45]

function waterColor(depth: number, maxDepth: number): [number, number, number] {
  const t = Math.min(1, depth / Math.max(0.1, maxDepth))
  const [a, b, local] = t < 0.5 ? [SHALLOW, MID, t * 2] : [MID, DEEP, (t - 0.5) * 2]
  return [
    a[0] + (b[0] - a[0]) * local,
    a[1] + (b[1] - a[1]) * local,
    a[2] + (b[2] - a[2]) * local,
  ]
}

export interface WaterSurface {
  geometry: BufferGeometry | null
  wetCells: number
}

/** Water surface = terrain elevation + depth, cell by cell. */
export function buildWaterGeometry(
  grid: FloodGrid,
  cs: CoordinateSystem,
  sampler: ElevationSampler,
  exaggeration: number,
  threshold = 0.03,
): WaterSurface {
  const { meta, depth } = grid
  const [west, south, east, north] = meta.bounds
  const positions: number[] = []
  const colors: number[] = []
  let wetCells = 0

  const vertex = (row: number, col: number): { lng: number; lat: number; ground: number; depth: number } | null => {
    const lng = west + ((col + 0.5) / meta.width) * (east - west)
    const lat = north - ((row + 0.5) / meta.height) * (north - south)
    const sample = sampler.sample(lng, lat)
    if (!sample) return null
    return { lng, lat, ground: sample.elevation, depth: depth[row * meta.width + col] ?? 0 }
  }

  for (let row = 0; row < meta.height - 1; row += 1) {
    for (let col = 0; col < meta.width - 1; col += 1) {
      const a = vertex(row, col)
      const b = vertex(row, col + 1)
      const c = vertex(row + 1, col)
      const d = vertex(row + 1, col + 1)
      if (!a || !b || !c || !d) continue
      if (Math.max(a.depth, b.depth, c.depth, d.depth) <= threshold) continue
      wetCells += 1
      const corners = [a, b, c, d]
      for (const index of [0, 2, 1, 1, 2, 3]) {
        const corner = corners[index]!
        const point = cs.toMapScene({
          lng: corner.lng,
          lat: corner.lat,
          elevation: corner.ground * exaggeration,
        })
        positions.push(point.x, point.y + corner.depth, point.z)
        const [r, g, bl] = waterColor(corner.depth, meta.maxDepthM)
        colors.push(r, g, bl)
      }
    }
  }

  if (positions.length === 0) return { geometry: null, wetCells }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return { geometry, wetCells }
}

export class FloodManager {
  readonly group = new Group()
  private grid: FloodGrid | null = null
  private mesh: Mesh | null = null
  private exaggeration = 1
  private wetCells = 0
  private exposed = new Map<string, number>()
  private readonly material = new MeshStandardMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.62,
    roughness: 0.25,
    metalness: 0,
    depthWrite: false,
    depthFunc: GreaterEqualDepth,
    // Analysis overlay: water extent must stay readable above the dense
    // building fabric. It is not a physical surface for occlusion.
    depthTest: false,
  })

  constructor(
    private readonly cs: CoordinateSystem,
    private readonly sampler: ElevationSampler,
    private readonly buildings: BuildingManager,
  ) {
    this.group.name = 'flood'
    this.group.visible = false
  }

  async load(meta: FloodSampleMeta, assets: AssetLoader): Promise<FloodStats> {
    const buffer = await assets.loadBinary(meta.url)
    this.grid = { meta, depth: decodeDepthGrid(buffer, meta) }
    this.rebuild()
    this.recomputeExposure()
    return this.getStats()
  }

  setExaggeration(value: number): void {
    this.exaggeration = value
    if (this.grid) this.rebuild()
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible
  }

  get visible(): boolean {
    return this.group.visible
  }

  onBuildingsChanged(): void {
    if (this.grid) this.recomputeExposure()
  }

  isExposed(buildingId: string): boolean {
    return this.exposed.has(buildingId)
  }

  depthForBuilding(buildingId: string): number {
    return this.exposed.get(buildingId) ?? 0
  }

  depthAt(lng: number, lat: number): number {
    return this.grid ? depthAt(this.grid.meta, this.grid.depth, lng, lat) : 0
  }

  getStats(): FloodStats {
    return {
      synthetic: this.grid?.meta.synthetic ?? true,
      wetCells: this.wetCells,
      maxDepthM: this.grid?.meta.maxDepthM ?? 0,
      exposedBuildings: this.exposed.size,
      totalBuildings: this.buildings.getStats().buildings,
    }
  }

  private rebuild(): void {
    if (!this.grid) return
    if (this.mesh) {
      this.group.remove(this.mesh)
      this.mesh.geometry.dispose()
      this.mesh = null
    }
    const surface = buildWaterGeometry(this.grid, this.cs, this.sampler, this.exaggeration)
    this.wetCells = surface.wetCells
    if (!surface.geometry) return
    this.mesh = new Mesh(surface.geometry, this.material)
    this.mesh.name = 'flood-water-surface'
    this.mesh.renderOrder = 10
    // Same MapLibre projection constraint as the terrain.
    this.mesh.frustumCulled = false
    this.group.add(this.mesh)
  }

  private recomputeExposure(): void {
    this.exposed.clear()
    if (!this.grid) return
    for (const record of this.buildings.allRecords()) {
      const max = maxDepthOverRing(this.grid.meta, this.grid.depth, record.outerRing)
      if (max >= 0.1) this.exposed.set(record.id, max)
    }
  }

  dispose(): void {
    if (this.mesh) {
      this.mesh.geometry.dispose()
      this.group.remove(this.mesh)
      this.mesh = null
    }
    this.material.dispose()
    this.exposed.clear()
    this.grid = null
  }
}
