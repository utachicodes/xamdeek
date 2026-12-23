// Facility markers as one InstancedMesh, coloured by real OSM category.

import {
  Color,
  GreaterEqualDepth,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector3,
} from 'three'
import type { GeoJsonFeature, PointGeometry } from '@/lib/data/geojson'
import type { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import type { ElevationSampler } from '@/reconstruction/terrain/ElevationSampler'
import type { FacilityProperties, FacilityRecord } from '@/reconstruction/types/Infrastructure'

export interface BuiltFacilities {
  mesh: InstancedMesh | null
  keys: string[]
  records: FacilityRecord[]
  skipped: number
}

const CATEGORY_COLORS: Record<string, string> = {
  hospital: '#a12d2d',
  clinic: '#b04a3a',
  doctors: '#b04a3a',
  dentist: '#b04a3a',
  pharmacy: '#3f7a5a',
  nursing_home: '#8a5a5a',
  school: '#9a6b1f',
  university: '#9a6b1f',
  marketplace: '#a06a2c',
  townhall: '#4a5a6a',
  police: '#3f4f66',
  fire_station: '#a33a2a',
  drinking_water: '#2b6f8f',
  water_tap: '#2b6f8f',
  place_of_worship: '#6a5a7a',
  fuel: '#7a6a3a',
  bank: '#4a6a5a',
  community_centre: '#5a6a4a',
  cinema: '#6a4a5a',
  bar: '#7a5a3a',
}

export function facilityColor(category: string): Color {
  return new Color(CATEGORY_COLORS[category] ?? '#6a6a62')
}

export function facilityMarkerScale(category: string): number {
  if (['hospital', 'school', 'university', 'marketplace', 'townhall'].includes(category)) return 8
  if (['clinic', 'doctors', 'pharmacy', 'police', 'fire_station', 'water_tap'].includes(category)) return 6
  return 5
}

export function buildFacilities(
  features: GeoJsonFeature<PointGeometry, FacilityProperties>[],
  cs: CoordinateSystem,
  sampler: ElevationSampler,
  exaggeration: number,
): BuiltFacilities {
  const records: FacilityRecord[] = []
  const placements: { scale: number; color: Color; position: Vector3 }[] = []
  let skipped = 0

  for (const feature of features) {
    const [lng, lat] = feature.geometry.coordinates
    if (lng === undefined || lat === undefined) {
      skipped += 1
      continue
    }
    const sample = sampler.sample(lng, lat)
    if (!sample) {
      skipped += 1
      continue
    }
    const point = cs.toMapScene({ lng, lat, elevation: sample.elevation * exaggeration })
    const scale = facilityMarkerScale(feature.properties.category)
    records.push({ id: feature.properties.id, lng, lat, properties: feature.properties })
    placements.push({
      scale,
      color: facilityColor(feature.properties.category),
      position: new Vector3(point.x, point.y + scale, point.z),
    })
  }

  if (records.length === 0) {
    return { mesh: null, keys: [], records, skipped }
  }

  const geometry = new OctahedronGeometry(1, 0)
  const material = new MeshStandardMaterial({
    roughness: 0.45,
    metalness: 0.1,
    depthFunc: GreaterEqualDepth,
  })
  const mesh = new InstancedMesh(geometry, material, records.length)
  mesh.name = 'facilities'
  const matrix = new Matrix4()
  const quaternion = new Quaternion()
  placements.forEach((placement, index) => {
    matrix.compose(
      placement.position,
      quaternion,
      new Vector3(placement.scale, placement.scale * 1.6, placement.scale),
    )
    mesh.setMatrixAt(index, matrix)
    mesh.setColorAt(index, placement.color)
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  return { mesh, keys: records.map((r) => r.id), records, skipped }
}
