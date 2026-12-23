// Module-level runtime references. Kept outside React/Zustand because the
// MapLibre map and the TwinEngine are imperative, non-serialisable objects.

import type { Map as MapLibreMap } from 'maplibre-gl'

let map: MapLibreMap | null = null

export function registerMap(next: MapLibreMap | null): void {
  map = next
}

export function getMap(): MapLibreMap | null {
  return map
}
