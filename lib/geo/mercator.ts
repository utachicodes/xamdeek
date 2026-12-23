// Web Mercator (EPSG:3857 / MapLibre's coordinate space).
// x, y in [0, 1] across the world; z in the same mercator units.

import { degToRad, radToDeg, wrapLongitude } from './geodesy'

export const MERCATOR_RADIUS = 6378137
export const EARTH_CIRCUMFERENCE = 2 * Math.PI * MERCATOR_RADIUS

export interface MercatorPoint {
  x: number
  y: number
  z: number
}

/** Length of one metre in mercator units at a given latitude. */
export function meterInMercatorUnits(lat: number): number {
  return 1 / (EARTH_CIRCUMFERENCE * Math.cos(degToRad(lat)))
}

export function circumferenceAtLatitude(lat: number): number {
  return EARTH_CIRCUMFERENCE * Math.cos(degToRad(lat))
}

export function lngLatToMercator(lng: number, lat: number, altitude = 0): MercatorPoint {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat))
  const sinLat = Math.sin(degToRad(clampedLat))
  return {
    x: (wrapLongitude(lng) + 180) / 360,
    y: 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI),
    z: altitude * meterInMercatorUnits(clampedLat),
  }
}

export function mercatorToLngLat(x: number, y: number, z = 0): { lng: number; lat: number; altitude: number } {
  const lng = x * 360 - 180
  const lat = radToDeg(2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2)
  return { lng, lat, altitude: z / meterInMercatorUnits(lat) }
}
