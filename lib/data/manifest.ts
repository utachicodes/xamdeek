// Runtime validation for the generated manifest.
// A malformed manifest must fail loudly, not render an empty twin silently.

import type { Bounds, TwinManifest } from './types'

function isBounds(value: unknown): value is Bounds {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n))
  )
}

export class ManifestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ManifestError'
  }
}

export function parseManifest(value: unknown): TwinManifest {
  if (!value || typeof value !== 'object') throw new ManifestError('Manifeste invalide: objet attendu.')
  const manifest = value as Partial<TwinManifest>
  if (manifest.schemaVersion !== 1) throw new ManifestError('Manifeste invalide: schemaVersion 1 attendu.')
  if (!manifest.pilot) throw new ManifestError('Manifeste invalide: zone pilote absente.')
  if (!isBounds(manifest.pilot.bbox)) throw new ManifestError('Manifeste invalide: bbox pilote invalide.')
  if (!Array.isArray(manifest.sources)) throw new ManifestError('Manifeste invalide: sources absentes.')
  if (!manifest.terrain || !Array.isArray(manifest.terrain.tiles) || manifest.terrain.tiles.length === 0) {
    throw new ManifestError('Manifeste invalide: aucun terrain.')
  }
  for (const tile of manifest.terrain.tiles) {
    if (!isBounds(tile.bounds)) throw new ManifestError(`Terrain ${tile.id}: bounds invalides.`)
    if (tile.width <= 0 || tile.height <= 0) throw new ManifestError(`Terrain ${tile.id}: dimensions invalides.`)
    if (!tile.url) throw new ManifestError(`Terrain ${tile.id}: url absente.`)
  }
  if (!manifest.layers || typeof manifest.layers !== 'object') {
    throw new ManifestError('Manifeste invalide: layers absents.')
  }
  return manifest as TwinManifest
}
