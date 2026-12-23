// Load building footprint tiles and validate their GeoJSON envelope.

import type { GeoJsonFeatureCollection, PolygonGeometry } from '@/lib/data/geojson'
import type { BuildingTileMeta } from '@/lib/data/types'
import type { AssetLoader } from '@/reconstruction/tiles/AssetLoader'
import type { BuildingSourceProperties, RawBuildingTile } from '@/reconstruction/types/Building'

export class BuildingDataError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BuildingDataError'
  }
}

export class BuildingLoader {
  constructor(private readonly assets: AssetLoader) {}

  async loadTile(meta: BuildingTileMeta): Promise<RawBuildingTile> {
    const collection = await this.assets.loadJson<
      GeoJsonFeatureCollection<PolygonGeometry, BuildingSourceProperties>
    >(meta.url)
    if (collection.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
      throw new BuildingDataError(`Tuile ${meta.id}: FeatureCollection attendue.`)
    }
    const features = collection.features.filter((feature) => {
      const ring = feature.geometry?.coordinates?.[0]
      return (
        feature.geometry?.type === 'Polygon' &&
        Array.isArray(ring) &&
        ring.length >= 4 &&
        typeof feature.properties?.id === 'string'
      )
    })
    return { meta, features }
  }
}
