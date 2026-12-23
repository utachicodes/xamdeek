// WGS84 geodesy: geodetic <-> ECEF <-> local tangent plane (ENU).
// Pure functions, no browser or Three.js dependency. Tested in tests/geo.test.ts.

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface Geodetic {
  lng: number
  lat: number
  /** Height in metres, in whatever vertical reference the caller documents. */
  height: number
}

export interface Enu {
  east: number
  north: number
  up: number
}

export interface LngLat {
  lng: number
  lat: number
}

export const WGS84 = Object.freeze({
  a: 6378137,
  f: 1 / 298.257223563,
  b: 6378137 * (1 - 1 / 298.257223563),
  get e2() {
    return this.f * (2 - this.f)
  },
})

export const DEG_TO_RAD = Math.PI / 180
export const RAD_TO_DEG = 180 / Math.PI

export function degToRad(degrees: number): number {
  return degrees * DEG_TO_RAD
}

export function radToDeg(radians: number): number {
  return radians * RAD_TO_DEG
}

export function wrapLongitude(lng: number): number {
  let value = lng
  while (value > 180) value -= 360
  while (value < -180) value += 360
  return value
}

export function geodeticToEcef({ lng, lat, height }: Geodetic): Vec3 {
  const { a, e2 } = WGS84
  const phi = degToRad(lat)
  const lambda = degToRad(lng)
  const sinPhi = Math.sin(phi)
  const cosPhi = Math.cos(phi)
  const n = a / Math.sqrt(1 - e2 * sinPhi * sinPhi)
  return {
    x: (n + height) * cosPhi * Math.cos(lambda),
    y: (n + height) * cosPhi * Math.sin(lambda),
    z: (n * (1 - e2) + height) * sinPhi,
  }
}

export function ecefToGeodetic({ x, y, z }: Vec3): Geodetic {
  const { a, b, e2 } = WGS84
  const p = Math.hypot(x, y)
  const lng = radToDeg(Math.atan2(y, x))

  if (p < 1e-9) {
    // Exactly on the polar axis: longitude is undefined, use 0.
    const lat = z >= 0 ? 90 : -90
    return { lng: 0, lat, height: Math.abs(z) - b }
  }

  let lat = Math.atan2(z, p * (1 - e2))
  let height = 0
  for (let i = 0; i < 10; i += 1) {
    const sinPhi = Math.sin(lat)
    const n = a / Math.sqrt(1 - e2 * sinPhi * sinPhi)
    height = p / Math.cos(lat) - n
    const next = Math.atan2(z, p * (1 - (e2 * n) / (n + height)))
    if (Math.abs(next - lat) < 1e-14) {
      lat = next
      break
    }
    lat = next
  }
  return { lng, lat: radToDeg(lat), height }
}

/**
 * Geodetic point -> East/North/Up metres relative to origin.
 * This is the local tangent plane used by the 3D scene.
 */
export function geodeticToEnu(point: Geodetic, origin: Geodetic): Enu {
  const p = geodeticToEcef(point)
  const o = geodeticToEcef(origin)
  const dx = p.x - o.x
  const dy = p.y - o.y
  const dz = p.z - o.z
  const phi = degToRad(origin.lat)
  const lambda = degToRad(origin.lng)
  const sinPhi = Math.sin(phi)
  const cosPhi = Math.cos(phi)
  const sinLambda = Math.sin(lambda)
  const cosLambda = Math.cos(lambda)
  return {
    east: -sinLambda * dx + cosLambda * dy,
    north: -sinPhi * cosLambda * dx - sinPhi * sinLambda * dy + cosPhi * dz,
    up: cosPhi * cosLambda * dx + cosPhi * sinLambda * dy + sinPhi * dz,
  }
}

export function enuToGeodetic(enu: Enu, origin: Geodetic): Geodetic {
  const o = geodeticToEcef(origin)
  const phi = degToRad(origin.lat)
  const lambda = degToRad(origin.lng)
  const sinPhi = Math.sin(phi)
  const cosPhi = Math.cos(phi)
  const sinLambda = Math.sin(lambda)
  const cosLambda = Math.cos(lambda)
  const dx = -sinLambda * enu.east - sinPhi * cosLambda * enu.north + cosPhi * cosLambda * enu.up
  const dy = cosLambda * enu.east - sinPhi * sinLambda * enu.north + cosPhi * sinLambda * enu.up
  const dz = cosPhi * enu.north + sinPhi * enu.up
  return ecefToGeodetic({ x: o.x + dx, y: o.y + dy, z: o.z + dz })
}

/** Great-circle distance for display and coarse filtering (not a geodetic solve). */
export function haversineMeters(a: LngLat, b: LngLat): number {
  const radius = 6371008.8
  const dLat = degToRad(b.lat - a.lat)
  const dLng = degToRad(b.lng - a.lng)
  const lat1 = degToRad(a.lat)
  const lat2 = degToRad(b.lat)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Destination point from a start point, bearing (deg, clockwise from north) and distance. */
export function destinationPoint(start: LngLat, bearingDeg: number, distanceM: number): LngLat {
  const radius = 6371008.8
  const delta = distanceM / radius
  const theta = degToRad(bearingDeg)
  const phi1 = degToRad(start.lat)
  const lambda1 = degToRad(start.lng)
  const phi2 = Math.asin(Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta))
  const lambda2 =
    lambda1 +
    Math.atan2(Math.sin(theta) * Math.sin(delta) * Math.cos(phi1), Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2))
  return { lng: wrapLongitude(radToDeg(lambda2)), lat: radToDeg(phi2) }
}
