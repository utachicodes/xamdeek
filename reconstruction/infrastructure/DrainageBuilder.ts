// Drainage traces from OSM waterways / drains.
//
// OSM gives the alignment, not invert levels, pipe diameters or capacity. The
// ribbon is a surface trace: underground or covered segments are drawn with a
// distinct colour and the inspector states that depth is unknown.

import type { GeoJsonFeature, LineStringGeometry } from '@/lib/data/geojson'
import type { DrainageProperties } from '@/reconstruction/types/Infrastructure'
import type { RibbonLine } from './ribbon'

export function drainageWidthM(properties: DrainageProperties): number {
  const declared = Number.parseFloat(properties.width ?? '')
  if (Number.isFinite(declared)) return Math.min(15, Math.max(0.5, declared))
  const type = (properties.waterway ?? properties.man_made ?? '').toLowerCase()
  if (type === 'canal') return 5
  if (type === 'stream' || type === 'river') return 3
  if (type === 'ditch') return 1.2
  if (type === 'drain') return 1
  return 1
}

export function isCoveredDrain(properties: DrainageProperties): boolean {
  return properties.covered === 'yes' || properties.covered === 'partially' || Boolean(properties.tunnel)
}

export function drainageColor(properties: DrainageProperties): [number, number, number] {
  return isCoveredDrain(properties) ? [0.55, 0.65, 0.7] : [0.22, 0.48, 0.62]
}

export function buildDrainageLines(
  features: GeoJsonFeature<LineStringGeometry, DrainageProperties>[],
): RibbonLine[] {
  const lines: RibbonLine[] = []
  for (const feature of features) {
    const coords = feature.geometry.coordinates
    if (!Array.isArray(coords) || coords.length < 2) continue
    lines.push({
      id: feature.properties.id,
      coords: coords.map(([lng, lat]) => [lng!, lat!] as [number, number]),
      widthM: drainageWidthM(feature.properties),
      liftM: 0.15,
      color: drainageColor(feature.properties),
    })
  }
  return lines
}
