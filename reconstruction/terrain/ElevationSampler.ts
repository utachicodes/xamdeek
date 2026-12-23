// Bilinear elevation queries over loaded terrain tiles.
//
// Georeferencing: tile bounds are pixel edges; sample values sit at pixel
// centres. Grid coordinate = (fraction across bounds) * size - 0.5.

import type { Bounds } from '@/lib/data/types'
import type { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import type { ElevationSample, TerrainStats, TerrainTile } from '@/reconstruction/types/Terrain'

function contains([w, s, e, n]: Bounds, lng: number, lat: number): boolean {
  return lng >= w && lng <= e && lat >= s && lat <= n
}

export class ElevationSampler {
  readonly tiles: TerrainTile[]

  constructor(tiles: TerrainTile[]) {
    if (tiles.length === 0) throw new Error('ElevationSampler: aucune tuile de terrain.')
    this.tiles = tiles
  }

  sample(lng: number, lat: number): ElevationSample | null {
    for (const tile of this.tiles) {
      const { bounds, width, height } = tile.meta
      if (!contains(bounds, lng, lat)) continue
      const [w, s, e, n] = bounds
      const gx = ((lng - w) / (e - w)) * width - 0.5
      const gy = ((n - lat) / (n - s)) * height - 0.5
      const clamped = gx < 0 || gy < 0 || gx > width - 1 || gy > height - 1
      const x = Math.min(width - 1, Math.max(0, gx))
      const y = Math.min(height - 1, Math.max(0, gy))
      const x0 = Math.floor(x)
      const y0 = Math.floor(y)
      const x1 = Math.min(width - 1, x0 + 1)
      const y1 = Math.min(height - 1, y0 + 1)
      const tx = x - x0
      const ty = y - y0
      const h00 = tile.heights[y0 * width + x0] ?? 0
      const h10 = tile.heights[y0 * width + x1] ?? h00
      const h01 = tile.heights[y1 * width + x0] ?? h00
      const h11 = tile.heights[y1 * width + x1] ?? h01
      const top = h00 * (1 - tx) + h10 * tx
      const bottom = h01 * (1 - tx) + h11 * tx
      return { elevation: top * (1 - ty) + bottom * ty, lng, lat, clamped }
    }
    return null
  }

  /** Sample at a rendering-frame position (x east, z south). */
  sampleAtScene(cs: CoordinateSystem, x: number, z: number): ElevationSample | null {
    const { lng, lat } = cs.fromMapScene({ x, y: 0, z })
    return this.sample(lng, lat)
  }

  get stats(): TerrainStats {
    let min = Infinity
    let max = -Infinity
    let sum = 0
    let count = 0
    let bounds: Bounds | null = null
    for (const tile of this.tiles) {
      for (const value of tile.heights) {
        if (value < min) min = value
        if (value > max) max = value
        sum += value
        count += 1
      }
      const [w, s, e, n] = tile.meta.bounds
      bounds = bounds
        ? [Math.min(bounds[0], w), Math.min(bounds[1], s), Math.max(bounds[2], e), Math.max(bounds[3], n)]
        : [w, s, e, n]
    }
    return {
      minElevation: min,
      maxElevation: max,
      meanElevation: count > 0 ? sum / count : 0,
      tileCount: this.tiles.length,
      bounds,
    }
  }
}
