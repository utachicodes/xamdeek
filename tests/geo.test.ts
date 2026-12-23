import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import {
  WGS84,
  destinationPoint,
  ecefToGeodetic,
  enuToGeodetic,
  geodeticToEcef,
  geodeticToEnu,
} from '@/lib/geo/geodesy'
import { lngLatToMercator, mercatorToLngLat, meterInMercatorUnits } from '@/lib/geo/mercator'
import { fromUtm, toUtm } from '@/lib/geo/utm'
import { convertHeight, VerticalDatumError } from '@/lib/geo/vertical'
import { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'

const DAKAR = { lng: -17.3906, lat: 14.7645 }

describe('WGS84 geodetic <-> ECEF', () => {
  it('places (0,0,0) at the equator on the ellipsoid', () => {
    const p = geodeticToEcef({ lng: 0, lat: 0, height: 0 })
    expect(p.x).toBeCloseTo(WGS84.a, 6)
    expect(p.y).toBeCloseTo(0, 6)
    expect(p.z).toBeCloseTo(0, 6)
  })

  it('places the north pole at the semi-minor axis', () => {
    const p = geodeticToEcef({ lng: 0, lat: 90, height: 0 })
    expect(p.x).toBeCloseTo(0, 6)
    expect(p.z).toBeCloseTo(WGS84.b, 6)
  })

  it('round-trips representative points', () => {
    const points = [
      { lng: -17.3906, lat: 14.7645, height: 12.3 },
      { lng: 2.3522, lat: 48.8566, height: 35 },
      { lng: 0, lat: 0, height: -10 },
      { lng: 179.9, lat: -45.2, height: 1000 },
    ]
    for (const point of points) {
      const back = ecefToGeodetic(geodeticToEcef(point))
      expect(back.lng).toBeCloseTo(point.lng, 9)
      expect(back.lat).toBeCloseTo(point.lat, 9)
      expect(back.height).toBeCloseTo(point.height, 4)
    }
  })
})

describe('local tangent plane (ENU)', () => {
  it('puts the origin at (0,0,0)', () => {
    const enu = geodeticToEnu({ ...DAKAR, height: 0 }, { ...DAKAR, height: 0 })
    expect(enu.east).toBeCloseTo(0, 6)
    expect(enu.north).toBeCloseTo(0, 6)
    expect(enu.up).toBeCloseTo(0, 6)
  })

  it('measures east, north and up with the right signs', () => {
    const eastPoint = destinationPoint(DAKAR, 90, 500)
    const east = geodeticToEnu({ ...eastPoint, height: 0 }, { ...DAKAR, height: 0 })
    expect(east.east).toBeGreaterThan(490)
    expect(east.east).toBeLessThan(510)
    expect(Math.abs(east.north)).toBeLessThan(1)

    const northPoint = destinationPoint(DAKAR, 0, 500)
    const north = geodeticToEnu({ ...northPoint, height: 0 }, { ...DAKAR, height: 0 })
    expect(north.north).toBeGreaterThan(490)
    expect(north.north).toBeLessThan(510)

    const up = geodeticToEnu({ ...DAKAR, height: 10 }, { ...DAKAR, height: 0 })
    expect(up.up).toBeCloseTo(10, 3)
  })

  it('round-trips ENU -> geodetic', () => {
    const origin = { ...DAKAR, height: 12 }
    for (const enu of [
      { east: 250, north: -400, up: 7 },
      { east: -900, north: 1200, up: -3 },
    ]) {
      const back = enuToGeodetic(enu, origin)
      const again = geodeticToEnu(back, origin)
      expect(again.east).toBeCloseTo(enu.east, 4)
      expect(again.north).toBeCloseTo(enu.north, 4)
      expect(again.up).toBeCloseTo(enu.up, 4)
    }
  })
})

describe('UTM zone 28N (EPSG:32628)', () => {
  // Reference values computed with proj4 (independent implementation) on 2026-12-23.
  const references = [
    { lon: -17.3906, lat: 14.7645, easting: 242648.1078, northing: 1633647.7293 },
    { lon: -17.4, lat: 14.75, easting: 241618.5302, northing: 1632053.5586 },
    { lon: -17.38, lat: 14.78, easting: 243807.9728, northing: 1635351.2403 },
    { lon: -16.5, lat: 15.5, easting: 339103.7619, northing: 1714192.3673 },
  ]

  it('matches independent reference values to the centimetre', () => {
    for (const ref of references) {
      const utm = toUtm(ref.lon, ref.lat, { zone: 28, northern: true })
      expect(utm.easting).toBeCloseTo(ref.easting, 1)
      expect(utm.northing).toBeCloseTo(ref.northing, 1)
    }
  })

  it('puts the central meridian at the false easting', () => {
    const utm = toUtm(-15, 0, { zone: 28, northern: true })
    expect(utm.easting).toBeCloseTo(500000, 3)
    expect(utm.northing).toBeCloseTo(0, 3)
  })

  it('round-trips to sub-millimetre', () => {
    for (const point of [
      { lng: -17.3906, lat: 14.7645 },
      { lng: -17.1, lat: 14.9 },
      { lng: -16.2, lat: 15.2 },
    ]) {
      const utm = toUtm(point.lng, point.lat, { zone: 28, northern: true })
      const back = fromUtm(utm.easting, utm.northing, { zone: 28, northern: true })
      expect(back.lng).toBeCloseTo(point.lng, 8)
      expect(back.lat).toBeCloseTo(point.lat, 8)
    }
  })

  it('handles the southern hemisphere false northing', () => {
    const utm = toUtm(-15, -10, { zone: 28, northern: false })
    expect(utm.northing).toBeGreaterThan(8_000_000)
    expect(utm.northing).toBeLessThan(10_000_000)
    const back = fromUtm(utm.easting, utm.northing, { zone: 28, northern: false })
    expect(back.lat).toBeCloseTo(-10, 8)
  })
})

describe('Web Mercator', () => {
  it('maps (0,0) to the centre of the world square', () => {
    const m = lngLatToMercator(0, 0, 0)
    expect(m.x).toBeCloseTo(0.5, 12)
    expect(m.y).toBeCloseTo(0.5, 12)
  })

  it('places northern latitudes above the centre', () => {
    expect(lngLatToMercator(0, 45, 0).y).toBeLessThan(0.5)
  })

  it('round-trips lng/lat/altitude', () => {
    const m = lngLatToMercator(-17.3906, 14.7645, 20)
    const back = mercatorToLngLat(m.x, m.y, m.z)
    expect(back.lng).toBeCloseTo(-17.3906, 9)
    expect(back.lat).toBeCloseTo(14.7645, 9)
    expect(back.altitude).toBeCloseTo(20, 6)
  })

  it('has one metre = 1 / circumference at the equator', () => {
    expect(meterInMercatorUnits(0)).toBeCloseTo(1 / (2 * Math.PI * 6378137), 15)
  })
})

describe('CoordinateSystem', () => {
  const cs = new CoordinateSystem({ ...DAKAR, elevation: 12 }, {
    verticalReference: { kind: 'orthometric', name: 'DEM source', undulationM: -30 },
  })

  it('maps the origin to the scene origin', () => {
    const p = cs.toScene({ ...DAKAR, elevation: 12 })
    expect(p.x).toBeCloseTo(0, 6)
    expect(p.y).toBeCloseTo(0, 6)
    expect(p.z).toBeCloseTo(0, 6)
  })

  it('uses x east and z south (negative north)', () => {
    const east = cs.toScene(destinationPoint(DAKAR, 90, 500))
    expect(east.x).toBeGreaterThan(490)
    expect(Math.abs(east.z)).toBeLessThan(1)

    const north = cs.toScene(destinationPoint(DAKAR, 0, 500))
    expect(north.z).toBeLessThan(-490)
    expect(Math.abs(north.x)).toBeLessThan(1)
  })

  it('maps elevation differences to y', () => {
    const p = cs.toScene({ ...DAKAR, elevation: 22 })
    expect(p.y).toBeCloseTo(10, 3)
  })

  it('round-trips geographic -> scene -> geographic', () => {
    for (const point of [
      { lng: -17.395, lat: 14.76, elevation: 5 },
      { lng: -17.385, lat: 14.77, elevation: 18 },
    ]) {
      const back = cs.toGeographic(cs.toScene(point))
      expect(back.lng).toBeCloseTo(point.lng, 9)
      expect(back.lat).toBeCloseTo(point.lat, 9)
      expect(back.height).toBeCloseTo(point.elevation ?? 0, 4)
    }
  })

  it('converts to and from UTM 28N', () => {
    const utm = cs.toUTM(DAKAR)
    expect(utm.zone).toBe(28)
    expect(utm.easting).toBeCloseTo(242648.1078, 1)
    const back = cs.fromUTM(utm.easting, utm.northing, 12)
    expect(back.lng).toBeCloseTo(DAKAR.lng, 8)
    expect(back.lat).toBeCloseTo(DAKAR.lat, 8)
  })

  it('keeps the mercator matrix identical to localToMercator()', () => {
    const matrix = cs.sceneToMercatorMatrix()
    for (const point of [
      { x: 0, y: 0, z: 0 },
      { x: 500, y: 10, z: -300 },
      { x: -900, y: -2, z: 1200 },
    ]) {
      const out = new Vector3(point.x, point.y, point.z).applyMatrix4(matrix)
      const expected = cs.localToMercator(point)
      expect(out.x).toBeCloseTo(expected.x, 12)
      expect(out.y).toBeCloseTo(expected.y, 12)
      expect(out.z).toBeCloseTo(expected.z, 12)
    }
  })

  it('places map-frame points exactly on their mercator coordinates', () => {
    const matrix = cs.sceneToMercatorMatrix()
    for (const point of [
      { lng: DAKAR.lng, lat: DAKAR.lat, elevation: 12 },
      { lng: -17.395, lat: 14.76, elevation: 5 },
      { lng: -17.385, lat: 14.77, elevation: 18 },
      { lng: -17.398, lat: 14.757, elevation: 1 },
    ]) {
      const scene = cs.toMapScene(point)
      const viaMatrix = new Vector3(scene.x, scene.y, scene.z).applyMatrix4(matrix)
      const expected = cs.toMercator(point)
      expect(viaMatrix.x).toBeCloseTo(expected.x, 12)
      expect(viaMatrix.y).toBeCloseTo(expected.y, 12)
      expect(viaMatrix.z).toBeCloseTo(expected.z, 12)
    }
  })

  it('round-trips the map frame', () => {
    const point = { lng: -17.385, lat: 14.77, elevation: 18 }
    const back = cs.fromMapScene(cs.toMapScene(point))
    expect(back.lng).toBeCloseTo(point.lng, 9)
    expect(back.lat).toBeCloseTo(point.lat, 9)
    expect(back.height).toBeCloseTo(point.elevation, 4)
  })

  it('keeps the map frame within 1% of true ground metres across the pilot', () => {
    const north = { lng: DAKAR.lng, lat: DAKAR.lat + 0.008, elevation: 0 }
    const trueMeters = Math.abs(cs.toScene(north).z)
    const mapMeters = Math.abs(cs.toMapScene(north).z)
    const relative = Math.abs(mapMeters - trueMeters) / trueMeters
    expect(relative).toBeLessThan(0.01)
    // At the origin both frames coincide.
    const origin = cs.toScene({ ...DAKAR, elevation: 12 })
    expect(origin.x).toBeCloseTo(0, 6)
    expect(origin.z).toBeCloseTo(0, 6)
  })
})

describe('vertical references', () => {
  const ortho = { kind: 'orthometric' as const, name: 'EGM96', undulationM: -30 }
  const ellip = { kind: 'ellipsoidal' as const, name: 'WGS84', undulationM: -30 }

  it('is the identity within the same reference', () => {
    expect(convertHeight(12.5, ortho, ortho)).toBe(12.5)
  })

  it('converts orthometric <-> ellipsoidal when the undulation is known', () => {
    expect(convertHeight(12.5, ortho, ellip)).toBeCloseTo(-17.5, 9)
    expect(convertHeight(-17.5, ellip, ortho)).toBeCloseTo(12.5, 9)
  })

  it('refuses to guess a missing undulation', () => {
    const unknownEllipsoidal = { kind: 'ellipsoidal' as const, name: 'inconnu' }
    expect(() => convertHeight(1, ortho, unknownEllipsoidal)).toThrow(VerticalDatumError)
    expect(() => convertHeight(1, { kind: 'unknown', name: '?' }, ortho)).toThrow(VerticalDatumError)
    // Same kind never needs an undulation.
    expect(convertHeight(1, ortho, { kind: 'orthometric', name: 'autre' })).toBe(1)
  })
})
