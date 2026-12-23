// Terrain material factory. Vertex colours carry the elevation ramp; lighting
// comes from the scene's hemisphere + directional lights.

import { GreaterEqualDepth, MeshStandardMaterial, type Texture } from 'three'

export interface TerrainMaterialOptions {
  wireframe?: boolean
  opacity?: number
  /** Optional basemap texture; when set, vertex colours are disabled. */
  map?: Texture
}

export function createTerrainMaterial(options: TerrainMaterialOptions = {}): MeshStandardMaterial {
  return new MeshStandardMaterial({
    map: options.map ?? null,
    color: options.map ? 0xd4d0c3 : 0xffffff,
    vertexColors: options.map ? false : true,
    roughness: 0.96,
    metalness: 0,
    wireframe: options.wireframe ?? false,
    transparent: options.opacity !== undefined && options.opacity < 1,
    opacity: options.opacity ?? 1,
    depthWrite: true,
    // MapLibre's projection uses a reversed depth range (near = 1, far = 0).
    depthFunc: GreaterEqualDepth,
  })
}
