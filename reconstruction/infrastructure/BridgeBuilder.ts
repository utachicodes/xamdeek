// Bridge representation for LOD1.
//
// OSM says "this is a bridge"; it does not give a deck elevation or structure.
// We therefore never invent a bridge height: the road is drawn with a small
// schematic lift and a distinct colour, and the inspector says so explicitly.

import type { RoadProperties } from '@/reconstruction/types/Infrastructure'

export const SCHEMATIC_BRIDGE_LIFT_M = 0.8

export function isBridge(properties: RoadProperties): boolean {
  return Boolean(properties.bridge && properties.bridge !== 'no')
}

export function bridgeLiftM(properties: RoadProperties): number {
  return isBridge(properties) ? SCHEMATIC_BRIDGE_LIFT_M : 0
}

export function bridgeNote(properties: RoadProperties): string | null {
  if (!isBridge(properties)) return null
  return "Pont OSM. Élévation de tablier non documentée: le calage vertical est schématique, pas une cote d'ouvrage."
}
