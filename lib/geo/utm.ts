// UTM (Transverse Mercator) forward/inverse, WGS84.
// Formulas: Snyder, "Map Projections - A Working Manual" (USGS PP 1395).
// Default zone 28N = EPSG:32628, the project's metric working CRS.
// Independent reference values are checked in tests/geo.test.ts.

import { WGS84, degToRad, radToDeg } from './geodesy'

export interface UtmCoordinate {
  easting: number
  northing: number
  zone: number
  northern: boolean
}

export interface UtmOptions {
  zone?: number
  northern?: boolean
}

const K0 = 0.9996
const FALSE_EASTING = 500000
const FALSE_NORTHING_SOUTH = 10_000_000

export function utmZoneForLongitude(lng: number): number {
  return Math.min(60, Math.max(1, Math.floor((lng + 180) / 6) + 1))
}

export function centralMeridian(zone: number): number {
  return (zone - 1) * 6 - 180 + 3
}

function meridianArc(phi: number): number {
  const { a, e2 } = WGS84
  const e4 = e2 * e2
  const e6 = e4 * e2
  return (
    a *
    ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi))
  )
}

export function toUtm(lng: number, lat: number, options: UtmOptions = {}): UtmCoordinate {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) throw new Error('toUtm: invalid coordinates')
  if (lat < -80 || lat > 84) throw new Error('toUtm: latitude outside UTM domain (-80..84)')
  const zone = options.zone ?? utmZoneForLongitude(lng)
  const northern = options.northern ?? lat >= 0
  const { a, e2 } = WGS84
  const ep2 = e2 / (1 - e2)

  const phi = degToRad(lat)
  const lambda = degToRad(lng)
  const lambda0 = degToRad(centralMeridian(zone))

  const sinPhi = Math.sin(phi)
  const cosPhi = Math.cos(phi)
  const tanPhi = Math.tan(phi)
  const n = a / Math.sqrt(1 - e2 * sinPhi * sinPhi)
  const t = tanPhi * tanPhi
  const c = ep2 * cosPhi * cosPhi
  const A = cosPhi * (lambda - lambda0)

  const A2 = A * A
  const A3 = A2 * A
  const A4 = A3 * A
  const A5 = A4 * A
  const A6 = A5 * A

  const easting =
    FALSE_EASTING +
    K0 *
      n *
      (A + ((1 - t + c) * A3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * ep2) * A5) / 120)

  const northingBase =
    K0 *
    (meridianArc(phi) +
      n *
        tanPhi *
        (A2 / 2 +
          ((5 - t + 9 * c + 4 * c * c) * A4) / 24 +
          ((61 - 58 * t + t * t + 600 * c - 330 * ep2) * A6) / 720))

  const northing = northern ? northingBase : northingBase + FALSE_NORTHING_SOUTH
  return { easting, northing, zone, northern }
}

export function fromUtm(easting: number, northing: number, options: UtmOptions = {}): { lng: number; lat: number } {
  const zone = options.zone ?? 28
  const northern = options.northern ?? true
  const { a, e2 } = WGS84
  const ep2 = e2 / (1 - e2)
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2))

  const x = easting - FALSE_EASTING
  const y = northern ? northing : northing - FALSE_NORTHING_SOUTH

  const m = y / K0
  const mu = m / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256))
  const mu2 = 2 * mu
  const mu4 = 4 * mu
  const mu6 = 6 * mu
  const mu8 = 8 * mu

  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(mu2) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(mu4) +
    ((151 * e1 ** 3) / 96) * Math.sin(mu6) +
    ((1097 * e1 ** 4) / 512) * Math.sin(mu8)

  const sinPhi1 = Math.sin(phi1)
  const cosPhi1 = Math.cos(phi1)
  const tanPhi1 = Math.tan(phi1)

  const c1 = ep2 * cosPhi1 * cosPhi1
  const t1 = tanPhi1 * tanPhi1
  const n1 = a / Math.sqrt(1 - e2 * sinPhi1 * sinPhi1)
  const r1 = (a * (1 - e2)) / (1 - e2 * sinPhi1 * sinPhi1) ** 1.5
  const d = x / (n1 * K0)

  const d2 = d * d
  const d3 = d2 * d
  const d4 = d3 * d
  const d5 = d4 * d
  const d6 = d5 * d

  const latRad =
    phi1 -
    ((n1 * tanPhi1) / r1) *
      (d2 / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d6) / 720)

  const lngRad =
    degToRad(centralMeridian(zone)) +
    (d -
      ((1 + 2 * t1 + c1) * d3) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d5) / 120) /
      cosPhi1

  return { lng: radToDeg(lngRad), lat: radToDeg(latRad) }
}
