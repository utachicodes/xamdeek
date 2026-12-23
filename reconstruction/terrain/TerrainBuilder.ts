// Terrain mesh generation. Pure geometry function + a manager for the scene.

import { BufferGeometry, Float32BufferAttribute, Group, Mesh, type Material, type MeshStandardMaterial } from 'three'
import type { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import type { TerrainBuildOptions, TerrainTile } from '@/reconstruction/types/Terrain'

export interface TerrainGeometryStats {
  vertices: number
  triangles: number
}

export interface BuiltTerrain {
  geometry: BufferGeometry
  stats: TerrainGeometryStats
}

export const TERRAIN_COLORS = {
  low: [0.83, 0.81, 0.73] as const,
  mid: [0.71, 0.75, 0.64] as const,
  high: [0.56, 0.64, 0.52] as const,
}

function blend(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  return [
    a[0]! + (b[0]! - a[0]!) * t,
    a[1]! + (b[1]! - a[1]!) * t,
    a[2]! + (b[2]! - a[2]!) * t,
  ]
}

export function terrainColor(elevation: number, min: number, max: number): [number, number, number] {
  const span = Math.max(0.001, max - min)
  const t = Math.min(1, Math.max(0, (elevation - min) / span))
  return t < 0.5 ? blend(TERRAIN_COLORS.low, TERRAIN_COLORS.mid, t * 2) : blend(TERRAIN_COLORS.mid, TERRAIN_COLORS.high, (t - 0.5) * 2)
}

/**
 * Build one terrain tile mesh in the rendering frame (MapLibre-aligned).
 * Vertices sit at DEM pixel centres; the mesh is a regular grid in X/Z.
 */
export function buildTerrainGeometry(
  tile: TerrainTile,
  cs: CoordinateSystem,
  options: TerrainBuildOptions,
): BuiltTerrain {
  const { width, height, bounds } = tile.meta
  const [west, south, east, north] = bounds
  const step = Math.max(1, Math.floor(options.step ?? 1))
  const exaggeration = options.exaggeration
  const cols = Math.floor((width - 1) / step) + 1
  const rows = Math.floor((height - 1) / step) + 1

  const positions = new Float32Array(cols * rows * 3)
  const colors = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)

  let min = Infinity
  let max = -Infinity
  for (const value of tile.heights) {
    if (value < min) min = value
    if (value > max) max = value
  }

  let p = 0
  let c = 0
  let uv = 0
  for (let row = 0; row < rows; row += 1) {
    const sourceRow = Math.min(height - 1, row * step)
    const lat = north - ((sourceRow + 0.5) / height) * (north - south)
    for (let col = 0; col < cols; col += 1) {
      const sourceCol = Math.min(width - 1, col * step)
      const lng = west + ((sourceCol + 0.5) / width) * (east - west)
      const elevation = tile.heights[sourceRow * width + sourceCol] ?? 0
      const point = cs.toMapScene({ lng, lat, elevation: elevation * exaggeration })
      positions[p] = point.x
      positions[p + 1] = point.y
      positions[p + 2] = point.z
      p += 3
      const [r, g, b] = terrainColor(elevation, min, max)
      colors[c] = r
      colors[c + 1] = g
      colors[c + 2] = b
      c += 3
      uvs[uv] = col / (cols - 1)
      uvs[uv + 1] = row / (rows - 1)
      uv += 2
    }
  }

  const indices: number[] = []
  for (let row = 0; row < rows - 1; row += 1) {
    for (let col = 0; col < cols - 1; col += 1) {
      const a = row * cols + col
      const b = a + 1
      const d = a + cols
      const e = d + 1
      // Upward-facing winding in (x east, z south, y up).
      indices.push(a, d, b, b, d, e)
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()

  return {
    geometry,
    stats: { vertices: cols * rows, triangles: indices.length / 3 },
  }
}

export interface TerrainManagerOptions {
  exaggeration: number
  material: Material
}

export class TerrainManager {
  readonly group = new Group()
  private mesh: Mesh | null = null
  private tile: TerrainTile | null = null
  private stats: TerrainGeometryStats | null = null

  constructor(
    private readonly cs: CoordinateSystem,
    private readonly options: TerrainManagerOptions,
  ) {
    this.group.name = 'terrain'
  }

  setTile(tile: TerrainTile): TerrainGeometryStats {
    this.tile = tile
    return this.rebuild()
  }

  setExaggeration(exaggeration: number): TerrainGeometryStats | null {
    this.options.exaggeration = exaggeration
    return this.tile ? this.rebuild() : null
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible
  }

  get geometryStats(): TerrainGeometryStats | null {
    return this.stats
  }

  private rebuild(): TerrainGeometryStats {
    if (!this.tile) throw new Error('TerrainManager: aucune tuile chargée.')
    if (this.mesh) {
      this.group.remove(this.mesh)
      this.mesh.geometry.dispose()
    }
    const built = buildTerrainGeometry(this.tile, this.cs, {
      exaggeration: this.options.exaggeration,
    })
    this.mesh = new Mesh(built.geometry, this.options.material)
    this.mesh.name = `terrain-${this.tile.meta.id}`
    this.mesh.receiveShadow = false
    // MapLibre's projection matrix does not produce a frustum that Three.js
    // can extract, so per-mesh Three culling would reject everything.
    // Geographic extent is bounded by tile loading instead.
    this.mesh.frustumCulled = false
    this.group.add(this.mesh)
    this.stats = built.stats
    return built.stats
  }

  dispose(): void {
    if (this.mesh) {
      this.mesh.geometry.dispose()
      const material = this.mesh.material
      if (Array.isArray(material)) {
        for (const entry of material) entry.dispose()
      } else {
        ;(material as MeshStandardMaterial).map?.dispose()
        material.dispose()
      }
      this.group.remove(this.mesh)
      this.mesh = null
    }
    this.tile = null
    this.stats = null
  }
}
