// Turns a validated building GeoJSON tile into one merged, pickable mesh.
//
// One draw call per tile. Per-vertex "aBuildingIndex" lets a raycast hit map
// back to the exact building record.

import { EdgesGeometry, LineBasicMaterial, LineSegments, Mesh, type BufferGeometry, type Material } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ringCentroid } from '@/lib/geo/polygon'
import type { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import type { ElevationSampler } from '@/reconstruction/terrain/ElevationSampler'
import type {
  BuildingBuildStats,
  BuildingRecord,
  RawBuildingTile,
} from '@/reconstruction/types/Building'
import { buildBuildingGeometry, buildingUse, deriveHeight } from './BuildingGeometry'

export interface BuiltBuildingTile {
  id: string
  mesh: Mesh | null
  records: BuildingRecord[]
  keys: string[]
  stats: BuildingBuildStats
}

export class BuildingBuilder {
  private readonly edgeMaterial = new LineBasicMaterial({
    color: 0x4a4034,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  })

  constructor(
    private readonly cs: CoordinateSystem,
    private readonly sampler: ElevationSampler,
    private readonly material: Material,
  ) {}

  build(tile: RawBuildingTile, exaggeration: number): BuiltBuildingTile {
    const records: BuildingRecord[] = []
    const keys: string[] = []
    const geometries: BufferGeometry[] = []
    let skipped = 0

    for (const feature of tile.features) {
      const coordinates = feature.geometry.coordinates
      const outer = coordinates[0]
      if (!outer || outer.length < 4) {
        skipped += 1
        continue
      }
      const outerRing = outer
        .filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
        .map((p) => [p[0]!, p[1]!] as [number, number])
      if (outerRing.length < 4) {
        skipped += 1
        continue
      }
      const holes = coordinates
        .slice(1)
        .map((ring) =>
          ring
            .filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
            .map((p) => [p[0]!, p[1]!] as [number, number]),
        )
        .filter((ring) => ring.length >= 4)

      const [lng, lat] = ringCentroid(outerRing)
      const sample = this.sampler.sample(lng, lat)
      if (!sample) {
        skipped += 1
        continue
      }

      const height = deriveHeight(feature.properties)
      const record: BuildingRecord = {
        id: feature.properties.id,
        tileId: tile.meta.id,
        properties: feature.properties,
        outerRing,
        holes,
        centroid: { lng, lat },
        groundElevation: sample.elevation,
        height,
        use: buildingUse(feature.properties),
      }

      const baseY = this.cs.toMapScene({
        lng,
        lat,
        elevation: sample.elevation * exaggeration,
      }).y

      const geometry = buildBuildingGeometry(record, this.cs, {
        baseY,
        buildingIndex: keys.length,
      })
      if (!geometry) {
        skipped += 1
        continue
      }
      records.push(record)
      keys.push(record.id)
      geometries.push(geometry)
    }

    let mesh: Mesh | null = null
    let vertices = 0
    let triangles = 0
    if (geometries.length > 0) {
      const merged = mergeGeometries(geometries, false)
      if (!merged) throw new Error(`Fusion géométrique impossible pour la tuile ${tile.meta.id}.`)
      for (const geometry of geometries) geometry.dispose()
      merged.computeBoundingSphere()
      mesh = new Mesh(merged, this.material)
      mesh.name = `buildings-${tile.meta.id}`
      mesh.userData.tileId = tile.meta.id
      // See TerrainBuilder: Three.js frustum culling is incompatible with the
      // MapLibre projection matrix. Loaded-tile extent is the bound instead.
      mesh.frustumCulled = false
      // Crease outlines give LOD1 massing readable depth without textures.
      const edges = new EdgesGeometry(merged, 32)
      const outlines = new LineSegments(edges, this.edgeMaterial)
      outlines.name = `building-edges-${tile.meta.id}`
      outlines.frustumCulled = false
      mesh.add(outlines)
      vertices = merged.getAttribute('position').count
      triangles = vertices / 3
    }

    return {
      id: tile.meta.id,
      mesh,
      records,
      keys,
      stats: { buildings: records.length, skipped, vertices, triangles },
    }
  }

  dispose(): void {
    this.edgeMaterial.dispose()
  }
}
