// Domain types for reconstructed terrain.

import type { Bounds, TerrainTileMeta } from '@/lib/data/types'

export interface TerrainTile {
  meta: TerrainTileMeta
  /** Metres, row-major from north to south. */
  heights: Float32Array
}

export interface ElevationSample {
  elevation: number
  lng: number
  lat: number
  /** Bilinear interpolation was clamped at a tile edge. */
  clamped: boolean
}

export interface TerrainBuildOptions {
  /** Visual vertical exaggeration. 1 = true elevation. */
  exaggeration: number
  /** Downsample step for the mesh grid (1 = every DEM cell). */
  step?: number
}

export interface TerrainStats {
  minElevation: number
  maxElevation: number
  meanElevation: number
  tileCount: number
  bounds: Bounds | null
}
