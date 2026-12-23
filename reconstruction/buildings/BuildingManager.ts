// Owns the building meshes, the id -> record index, picking and highlight.

import {
  Group,
  LineBasicMaterial,
  LineSegments,
  EdgesGeometry,
  type Material,
  type Mesh,
  type Raycaster,
} from 'three'
import type { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import type { ElevationSampler } from '@/reconstruction/terrain/ElevationSampler'
import type {
  BuildingBuildStats,
  BuildingRecord,
  RawBuildingTile,
} from '@/reconstruction/types/Building'
import { BuildingBuilder } from './BuildingBuilder'
import { buildBuildingGeometry } from './BuildingGeometry'

export interface BuildingManagerStats {
  tiles: number
  buildings: number
  skipped: number
  vertices: number
  triangles: number
}

export class BuildingManager {
  readonly group = new Group()
  readonly highlightGroup = new Group()
  private readonly accentMaterial = new LineBasicMaterial({
    color: 0x0f6b61,
    depthTest: false,
    transparent: true,
  })
  private readonly records = new Map<string, BuildingRecord>()
  private readonly tileMeshes = new Map<string, Mesh>()
  private readonly tileKeys = new Map<string, string[]>()
  private readonly tileSkipped = new Map<string, number>()
  private readonly rawTiles = new Map<string, RawBuildingTile>()
  private readonly builder: BuildingBuilder
  private highlighted: LineSegments | null = null
  private exaggeration = 1
  private stats: BuildingManagerStats = {
    tiles: 0,
    buildings: 0,
    skipped: 0,
    vertices: 0,
    triangles: 0,
  }

  constructor(
    private readonly cs: CoordinateSystem,
    sampler: ElevationSampler,
    material: Material,
  ) {
    this.builder = new BuildingBuilder(cs, sampler, material)
    this.group.name = 'buildings'
    this.highlightGroup.name = 'building-highlight'
    this.group.add(this.highlightGroup)
  }

  addTile(tile: RawBuildingTile, exaggeration = this.exaggeration): BuildingBuildStats {
    this.exaggeration = exaggeration
    this.rawTiles.set(tile.meta.id, tile)
    const existing = this.tileMeshes.get(tile.meta.id)
    if (existing) {
      this.group.remove(existing)
      existing.geometry.dispose()
      this.tileMeshes.delete(tile.meta.id)
    }
    for (const record of this.records.values()) {
      if (record.tileId === tile.meta.id) this.records.delete(record.id)
    }

    const built = this.builder.build(tile, exaggeration)
    if (built.mesh) {
      this.group.add(built.mesh)
      this.tileMeshes.set(built.id, built.mesh)
      this.tileKeys.set(built.id, built.keys)
      this.tileSkipped.set(built.id, built.stats.skipped)
    }
    for (const record of built.records) this.records.set(record.id, record)
    this.recomputeStats()
    return built.stats
  }

  removeTile(tileId: string): void {
    const mesh = this.tileMeshes.get(tileId)
    if (mesh) {
      this.group.remove(mesh)
      mesh.geometry.dispose()
    }
    this.tileMeshes.delete(tileId)
    this.tileKeys.delete(tileId)
    this.tileSkipped.delete(tileId)
    this.rawTiles.delete(tileId)
    for (const record of this.records.values()) {
      if (record.tileId === tileId) this.records.delete(record.id)
    }
    this.recomputeStats()
  }

  /** Rebuild every loaded tile after a vertical-exaggeration change. */
  rebuild(exaggeration: number): void {
    this.exaggeration = exaggeration
    const tiles = [...this.rawTiles.values()]
    for (const tile of tiles) this.addTile(tile, exaggeration)
  }

  getRecord(id: string): BuildingRecord | undefined {
    return this.records.get(id)
  }

  allRecords(): BuildingRecord[] {
    return [...this.records.values()]
  }

  pick(raycaster: Raycaster): BuildingRecord | null {
    const meshes = [...this.tileMeshes.values()]
    if (meshes.length === 0) return null
    const hits = raycaster.intersectObjects(meshes, false)
    for (const hit of hits) {
      const mesh = hit.object as Mesh
      const keys = this.tileKeys.get(mesh.userData.tileId as string)
      const face = hit.face
      const indexAttribute = mesh.geometry.getAttribute('aBuildingIndex')
      if (!keys || !face || !indexAttribute) continue
      const index = Math.round(indexAttribute.getX(face.a))
      const key = keys[index]
      if (key) return this.records.get(key) ?? null
    }
    return null
  }

  highlight(id: string): BuildingRecord | null {
    this.clearHighlight()
    const record = this.records.get(id)
    if (!record) return null
    const baseY = this.cs.toMapScene({
      lng: record.centroid.lng,
      lat: record.centroid.lat,
      elevation: record.groundElevation * this.exaggeration,
    }).y
    // Imported lazily to keep this module's top-level imports focused.
    const geometry = this.buildHighlightGeometry(record, baseY)
    if (!geometry) return null
    const edges = new EdgesGeometry(geometry, 25)
    geometry.dispose()
    const lines = new LineSegments(edges, this.accentMaterial)
    lines.renderOrder = 999
    this.highlightGroup.add(lines)
    this.highlighted = lines
    return record
  }

  private buildHighlightGeometry(record: BuildingRecord, baseY: number) {
    return buildBuildingGeometry(record, this.cs, { baseY, buildingIndex: 0 })
  }

  clearHighlight(): void {
    if (!this.highlighted) return
    this.highlightGroup.remove(this.highlighted)
    this.highlighted.geometry.dispose()
    this.highlighted = null
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible
  }

  getStats(): BuildingManagerStats {
    return { ...this.stats }
  }

  private recomputeStats(): void {
    this.stats = {
      tiles: this.tileMeshes.size,
      buildings: this.records.size,
      skipped: 0,
      vertices: 0,
      triangles: 0,
    }
    for (const skipped of this.tileSkipped.values()) this.stats.skipped += skipped
    for (const mesh of this.tileMeshes.values()) {
      const count = mesh.geometry.getAttribute('position').count
      this.stats.vertices += count
      this.stats.triangles += count / 3
    }
  }

  dispose(): void {
    this.clearHighlight()
    for (const mesh of this.tileMeshes.values()) mesh.geometry.dispose()
    this.builder.dispose()
    this.tileMeshes.clear()
    this.tileKeys.clear()
    this.records.clear()
    this.rawTiles.clear()
    this.accentMaterial.dispose()
  }
}
