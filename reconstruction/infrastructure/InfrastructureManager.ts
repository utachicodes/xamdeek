// Owns road, drainage and facility layers: build, visibility, picking.

import {
  GreaterEqualDepth,
  Group,
  Mesh,
  MeshStandardMaterial,
  type InstancedMesh,
  type Material,
  type Raycaster,
} from 'three'
import type { GeoJsonFeature, LineStringGeometry, PointGeometry } from '@/lib/data/geojson'
import { polylineMidpoint } from '@/lib/geo/polygon'
import type { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import type { ElevationSampler } from '@/reconstruction/terrain/ElevationSampler'
import type {
  DrainageProperties,
  FacilityProperties,
  FacilityRecord,
  RoadProperties,
} from '@/reconstruction/types/Infrastructure'
import { buildDrainageLines } from './DrainageBuilder'
import { buildFacilities } from './FacilityBuilder'
import { buildRoadLines } from './RoadBuilder'
import { buildRibbonGeometry } from './ribbon'

export type InfrastructureLayer = 'roads' | 'drainage' | 'facilities'

export interface InfrastructureCounts {
  roads: number
  drainage: number
  facilities: number
  bridges: number
  railways: number
}

function lineMaterial(): Material {
  return new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    depthFunc: GreaterEqualDepth,
  })
}

export class InfrastructureManager {
  readonly group = new Group()
  private readonly roadsGroup = new Group()
  private readonly drainageGroup = new Group()
  private readonly facilitiesGroup = new Group()
  private readonly roadMaterial = lineMaterial()
  private readonly drainageMaterial = lineMaterial()
  private roadMesh: Mesh | null = null
  private drainageMesh: Mesh | null = null
  private facilityMesh: InstancedMesh | null = null
  private roadKeys: string[] = []
  private drainageKeys: string[] = []
  private facilityKeys: string[] = []
  private roadRecords = new Map<string, RoadProperties>()
  private drainageRecords = new Map<string, DrainageProperties>()
  private facilityRecords = new Map<string, FacilityRecord>()
  private rawRoads: GeoJsonFeature<LineStringGeometry, RoadProperties>[] = []
  private rawDrainage: GeoJsonFeature<LineStringGeometry, DrainageProperties>[] = []
  private rawFacilities: GeoJsonFeature<PointGeometry, FacilityProperties>[] = []
  private exaggeration = 1

  constructor(
    private readonly cs: CoordinateSystem,
    private readonly sampler: ElevationSampler,
  ) {
    this.group.name = 'infrastructure'
    this.roadsGroup.name = 'roads'
    this.drainageGroup.name = 'drainage'
    this.facilitiesGroup.name = 'facilities'
    this.group.add(this.roadsGroup, this.drainageGroup, this.facilitiesGroup)
  }

  setRoads(features: GeoJsonFeature<LineStringGeometry, RoadProperties>[], exaggeration = this.exaggeration): void {
    this.exaggeration = exaggeration
    this.rawRoads = features.map((feature) => ({
      ...feature,
      properties: {
        ...feature.properties,
        centroid:
          feature.properties.centroid ??
          polylineMidpoint(feature.geometry.coordinates.map(([lng, lat]) => [lng!, lat!] as [number, number])) ??
          undefined,
      },
    }))
    if (this.roadMesh) {
      this.roadsGroup.remove(this.roadMesh)
      this.roadMesh.geometry.dispose()
      this.roadMesh = null
    }
    this.roadRecords = new Map(this.rawRoads.map((f) => [f.properties.id, f.properties]))
    const lines = buildRoadLines(this.rawRoads)
    const result = buildRibbonGeometry(lines, this.cs, this.sampler, exaggeration)
    this.roadKeys = result.keys
    if (result.geometry) {
      this.roadMesh = new Mesh(result.geometry, this.roadMaterial)
      this.roadMesh.name = 'road-lines'
      this.roadMesh.frustumCulled = false
      this.roadsGroup.add(this.roadMesh)
    }
  }

  setDrainage(features: GeoJsonFeature<LineStringGeometry, DrainageProperties>[], exaggeration = this.exaggeration): void {
    this.exaggeration = exaggeration
    this.rawDrainage = features.map((feature) => ({
      ...feature,
      properties: {
        ...feature.properties,
        centroid:
          feature.properties.centroid ??
          polylineMidpoint(feature.geometry.coordinates.map(([lng, lat]) => [lng!, lat!] as [number, number])) ??
          undefined,
      },
    }))
    if (this.drainageMesh) {
      this.drainageGroup.remove(this.drainageMesh)
      this.drainageMesh.geometry.dispose()
      this.drainageMesh = null
    }
    this.drainageRecords = new Map(this.rawDrainage.map((f) => [f.properties.id, f.properties]))
    const lines = buildDrainageLines(this.rawDrainage)
    const result = buildRibbonGeometry(lines, this.cs, this.sampler, exaggeration)
    this.drainageKeys = result.keys
    if (result.geometry) {
      this.drainageMesh = new Mesh(result.geometry, this.drainageMaterial)
      this.drainageMesh.name = 'drainage-lines'
      this.drainageMesh.frustumCulled = false
      this.drainageGroup.add(this.drainageMesh)
    }
  }

  setFacilities(
    features: GeoJsonFeature<PointGeometry, FacilityProperties>[],
    exaggeration = this.exaggeration,
  ): void {
    this.exaggeration = exaggeration
    this.rawFacilities = features
    if (this.facilityMesh) {
      this.facilitiesGroup.remove(this.facilityMesh)
      this.facilityMesh.geometry.dispose()
      this.facilityMesh.dispose()
      this.facilityMesh = null
    }
    const built = buildFacilities(features, this.cs, this.sampler, exaggeration)
    this.facilityKeys = built.keys
    this.facilityRecords = new Map(built.records.map((r) => [r.id, r]))
    if (built.mesh) {
      this.facilityMesh = built.mesh
      this.facilityMesh.frustumCulled = false
      this.facilitiesGroup.add(built.mesh)
    }
  }

  rebuild(exaggeration: number): void {
    this.exaggeration = exaggeration
    if (this.rawRoads.length > 0) this.setRoads(this.rawRoads, exaggeration)
    if (this.rawDrainage.length > 0) this.setDrainage(this.rawDrainage, exaggeration)
    if (this.rawFacilities.length > 0) this.setFacilities(this.rawFacilities, exaggeration)
  }

  pickRoad(raycaster: Raycaster): RoadProperties | null {
    if (!this.roadMesh) return null
    const hit = raycaster.intersectObject(this.roadMesh, false)[0]
    if (!hit?.face) return null
    const attribute = this.roadMesh.geometry.getAttribute('aFeatureIndex')
    const index = Math.round(attribute.getX(hit.face.a))
    const key = this.roadKeys[index]
    return key ? (this.roadRecords.get(key) ?? null) : null
  }

  pickDrainage(raycaster: Raycaster): DrainageProperties | null {
    if (!this.drainageMesh) return null
    const hit = raycaster.intersectObject(this.drainageMesh, false)[0]
    if (!hit?.face) return null
    const attribute = this.drainageMesh.geometry.getAttribute('aFeatureIndex')
    const index = Math.round(attribute.getX(hit.face.a))
    const key = this.drainageKeys[index]
    return key ? (this.drainageRecords.get(key) ?? null) : null
  }

  pickFacility(raycaster: Raycaster): FacilityRecord | null {
    if (!this.facilityMesh) return null
    const hit = raycaster.intersectObject(this.facilityMesh, false)[0]
    if (hit?.instanceId === undefined) return null
    const key = this.facilityKeys[hit.instanceId]
    return key ? (this.facilityRecords.get(key) ?? null) : null
  }

  getFacility(id: string): FacilityRecord | undefined {
    return this.facilityRecords.get(id)
  }

  getRoad(id: string): RoadProperties | undefined {
    return this.roadRecords.get(id)
  }

  getDrainage(id: string): DrainageProperties | undefined {
    return this.drainageRecords.get(id)
  }

  allRoads(): RoadProperties[] {
    return [...this.roadRecords.values()]
  }

  setLayerVisible(layer: InfrastructureLayer, visible: boolean): void {
    if (layer === 'roads') this.roadsGroup.visible = visible
    else if (layer === 'drainage') this.drainageGroup.visible = visible
    else this.facilitiesGroup.visible = visible
  }

  get counts(): InfrastructureCounts {
    const roads = [...this.roadRecords.values()]
    return {
      roads: roads.length,
      drainage: this.drainageRecords.size,
      facilities: this.facilityRecords.size,
      bridges: roads.filter((r) => r.bridge && r.bridge !== 'no').length,
      railways: roads.filter((r) => r.kind === 'railway').length,
    }
  }

  dispose(): void {
    this.roadMesh?.geometry.dispose()
    this.drainageMesh?.geometry.dispose()
    this.facilityMesh?.geometry.dispose()
    this.facilityMesh?.dispose()
    this.roadMaterial.dispose()
    this.drainageMaterial.dispose()
  }
}
