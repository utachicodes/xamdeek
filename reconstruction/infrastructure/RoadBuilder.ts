// Road and railway ribbon preparation from real OSM geometries.

import type { GeoJsonFeature, LineStringGeometry } from '@/lib/data/geojson'
import type { RoadKind, RoadProperties } from '@/reconstruction/types/Infrastructure'
import { bridgeLiftM } from './BridgeBuilder'
import type { RibbonLine } from './ribbon'

const ROAD_WIDTHS: Record<string, number> = {
  motorway: 16,
  trunk: 14,
  primary: 12,
  secondary: 10,
  tertiary: 8,
  residential: 6,
  unclassified: 6,
  living_street: 5,
  service: 4,
  track: 3,
  footway: 2,
  path: 2,
  pedestrian: 4,
  steps: 2,
  busway: 7,
  rail: 3,
}

const ROAD_COLORS: Record<string, [number, number, number]> = {
  primary: [0.72, 0.66, 0.55],
  secondary: [0.76, 0.71, 0.61],
  tertiary: [0.79, 0.75, 0.66],
  residential: [0.82, 0.79, 0.72],
  service: [0.85, 0.83, 0.77],
  footway: [0.75, 0.72, 0.65],
  path: [0.75, 0.72, 0.65],
  steps: [0.7, 0.67, 0.6],
  rail: [0.42, 0.41, 0.38],
}

export function roadWidthM(highway: string | undefined, kind: RoadKind): number {
  if (kind === 'railway') return 3
  const width = highway ? ROAD_WIDTHS[highway] : undefined
  return width ?? 5
}

export function roadColor(highway: string | undefined, kind: RoadKind): [number, number, number] {
  if (kind === 'railway') return [0.42, 0.41, 0.38]
  return (highway && ROAD_COLORS[highway]) || [0.8, 0.77, 0.7]
}

export function buildRoadLines(
  features: GeoJsonFeature<LineStringGeometry, RoadProperties>[],
): RibbonLine[] {
  const lines: RibbonLine[] = []
  for (const feature of features) {
    const coords = feature.geometry.coordinates
    if (!Array.isArray(coords) || coords.length < 2) continue
    const properties = feature.properties
    lines.push({
      id: properties.id,
      coords: coords.map(([lng, lat]) => [lng!, lat!] as [number, number]),
      widthM: roadWidthM(properties.highway, properties.kind),
      liftM: 0.35 + bridgeLiftM(properties),
      color: roadColor(properties.highway, properties.kind),
    })
  }
  return lines
}
