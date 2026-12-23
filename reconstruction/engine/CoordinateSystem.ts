// The single source of truth for geographic <-> Three.js coordinates.
//
// Two horizontal frames, one module (see docs/COORDINATES.md):
//
// 1. Analytical frame - true local tangent plane (ENU metres on WGS84),
//    x = east, y = up, z = south. Used for measurements, tests, ingestion and
//    the backend. UTM 28N (EPSG:32628) is available for metric GIS work.
//
// 2. Rendering frame - MapLibre-aligned local metres. Each geographic point is
//    projected to Web Mercator and expressed relative to the scene origin using
//    the origin's mercator scale. This keeps 3D geometry exactly on top of the
//    2D map (no drift at the pilot edges). Web Mercator is spherical, so this
//    frame differs from true ground metres by a conformal factor of at most
//    ~0.7% across the pilot; analytical distances must use frame 1.
//
// Heights are in the caller's vertical reference, treated consistently; no
// geoid conversion is applied implicitly (see lib/geo/vertical.ts).
//
// MapLibre's mercator space is (x east, y south, z up). The scene is mapped
// there by sceneToMercatorMatrix(), which includes the necessary Y flip.

import { Matrix4, Vector3 } from 'three'
import { enuToGeodetic, geodeticToEnu, haversineMeters, type Geodetic } from '@/lib/geo/geodesy'
import {
  lngLatToMercator,
  mercatorToLngLat,
  meterInMercatorUnits,
  type MercatorPoint,
} from '@/lib/geo/mercator'
import { fromUtm, toUtm, type UtmCoordinate } from '@/lib/geo/utm'
import { UNKNOWN_VERTICAL, type VerticalReference } from '@/lib/geo/vertical'

export interface GeoPoint {
  lng: number
  lat: number
  /** Metres in the declared vertical reference. Omitted = origin plane (0). */
  elevation?: number
}

/** Three.js scene-local metres: x east, y up, z south. */
export interface ScenePoint {
  x: number
  y: number
  z: number
}

export interface CoordinateSystemOptions {
  verticalReference?: VerticalReference
  utmZone?: number
  utmNorthern?: boolean
}

export class CoordinateSystem {
  readonly origin: Geodetic
  readonly utmZone: number
  readonly utmNorthern: boolean
  readonly verticalReference: VerticalReference

  constructor(origin: GeoPoint, options: CoordinateSystemOptions = {}) {
    if (!Number.isFinite(origin.lng) || !Number.isFinite(origin.lat)) {
      throw new Error('CoordinateSystem: origin must be finite lng/lat')
    }
    this.origin = { lng: origin.lng, lat: origin.lat, height: origin.elevation ?? 0 }
    this.utmZone = options.utmZone ?? 28
    this.utmNorthern = options.utmNorthern ?? this.origin.lat >= 0
    this.verticalReference = options.verticalReference ?? UNKNOWN_VERTICAL
  }

  /** Geographic -> scene-local metres (x east, y up, z south). */
  toScene(point: GeoPoint): ScenePoint {
    const enu = geodeticToEnu(
      { lng: point.lng, lat: point.lat, height: point.elevation ?? 0 },
      this.origin,
    )
    return { x: enu.east, y: enu.up, z: -enu.north }
  }

  /** Scene-local metres -> geographic (elevation in the declared vertical ref). */
  toGeographic(point: ScenePoint): Geodetic {
    return enuToGeodetic({ east: point.x, north: -point.z, up: point.y }, this.origin)
  }

  /**
   * Rendering frame: geographic -> MapLibre-aligned local metres.
   * Guarantees that 3D objects sit exactly on their 2D map footprints.
   */
  toMapScene(point: GeoPoint): ScenePoint {
    const m = this.toMercator(point)
    const o = this.mercatorOrigin
    const s = this.metersPerMercatorUnit
    return { x: (m.x - o.x) / s, y: (m.z - o.z) / s, z: (m.y - o.y) / s }
  }

  /** Inverse of toMapScene(). */
  fromMapScene(point: ScenePoint): Geodetic {
    const o = this.mercatorOrigin
    const s = this.metersPerMercatorUnit
    const { lng, lat, altitude } = mercatorToLngLat(
      o.x + point.x * s,
      o.y + point.z * s,
      o.z + point.y * s,
    )
    return { lng, lat, height: altitude }
  }

  toUTM(point: GeoPoint): UtmCoordinate {
    return toUtm(point.lng, point.lat, { zone: this.utmZone, northern: this.utmNorthern })
  }

  fromUTM(easting: number, northing: number, elevation = 0): GeoPoint {
    const { lng, lat } = fromUtm(easting, northing, {
      zone: this.utmZone,
      northern: this.utmNorthern,
    })
    return { lng, lat, elevation }
  }

  toMercator(point: GeoPoint): MercatorPoint {
    return lngLatToMercator(point.lng, point.lat, point.elevation ?? 0)
  }

  get mercatorOrigin(): MercatorPoint {
    return lngLatToMercator(this.origin.lng, this.origin.lat, this.origin.height)
  }

  get metersPerMercatorUnit(): number {
    return meterInMercatorUnits(this.origin.lat)
  }

  /**
   * Matrix mapping scene-local coordinates into MapLibre mercator coordinates.
   * Kept numerically identical to localToMercator() (asserted in tests).
   */
  sceneToMercatorMatrix(): Matrix4 {
    const o = this.mercatorOrigin
    const s = this.metersPerMercatorUnit
    return new Matrix4()
      .makeTranslation(o.x, o.y, o.z)
      .scale(new Vector3(s, -s, s))
      .multiply(new Matrix4().makeRotationX(Math.PI / 2))
  }

  /** Explicit form of the same mapping, used as the test oracle. */
  localToMercator(point: ScenePoint): MercatorPoint {
    const o = this.mercatorOrigin
    const s = this.metersPerMercatorUnit
    // scene (east, up, south) -> mercator (east, south, up)
    return { x: o.x + point.x * s, y: o.y + point.z * s, z: o.z + point.y * s }
  }

  distanceMeters(a: GeoPoint, b: GeoPoint): number {
    return haversineMeters(a, b)
  }
}
