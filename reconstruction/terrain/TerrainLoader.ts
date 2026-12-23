// Decode processed terrain tiles (Int16 little-endian height grids).

import type { TerrainManifest } from '@/lib/data/types'
import type { TerrainTile } from '@/reconstruction/types/Terrain'
import type { AssetLoader } from '@/reconstruction/tiles/AssetLoader'

export class TerrainFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TerrainFormatError'
  }
}

export function decodeHeightGrid(
  buffer: ArrayBuffer,
  width: number,
  height: number,
  heightScale: number,
  heightOffset: number,
): Float32Array {
  const expectedBytes = width * height * 2
  if (buffer.byteLength !== expectedBytes) {
    throw new TerrainFormatError(
      `Grille de terrain invalide: ${buffer.byteLength} octets reçus, ${expectedBytes} attendus (${width}x${height} Int16).`,
    )
  }
  const view = new DataView(buffer)
  const heights = new Float32Array(width * height)
  for (let i = 0; i < heights.length; i += 1) {
    heights[i] = view.getInt16(i * 2, true) * heightScale + heightOffset
  }
  return heights
}

export class TerrainLoader {
  constructor(private readonly assets: AssetLoader) {}

  async loadTile(manifest: TerrainManifest, tileIndex: number): Promise<TerrainTile> {
    const meta = manifest.tiles[tileIndex]
    if (!meta) throw new TerrainFormatError(`Tuile de terrain ${tileIndex} absente du manifeste.`)
    const buffer = await this.assets.loadBinary(meta.url)
    const heights = decodeHeightGrid(
      buffer,
      meta.width,
      meta.height,
      manifest.heightScale,
      manifest.heightOffset,
    )
    return { meta, heights }
  }

  async loadAll(manifest: TerrainManifest): Promise<TerrainTile[]> {
    const tiles: TerrainTile[] = []
    for (let i = 0; i < manifest.tiles.length; i += 1) {
      tiles.push(await this.loadTile(manifest, i))
    }
    return tiles
  }
}
