// Shared geospatial helpers for the data-ingestion scripts.
// Keep this dependency-free: scripts must run on plain Node.

export const PILOT = {
  id: 'pikine-centre',
  name: 'Pikine centre (zone pilote)',
  commune: 'Pikine',
  // ~1.8 km square around central Pikine. Not an administrative boundary.
  bbox: [-17.398873167796612, 14.7565, -17.382326832203386, 14.7725],
  center: [-17.3906, 14.7645],
  displayCrs: 'EPSG:4326',
  workingCrs: 'EPSG:32628',
}

export function tile2lon(x, z) {
  return (x / 2 ** z) * 360 - 180
}

export function tile2lat(y, z) {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))
}

export function lngLatToTile(lng, lat, z) {
  const n = 2 ** z
  const x = Math.floor(((lng + 180) / 360) * n)
  const latRad = (lat * Math.PI) / 180
  const y = Math.floor(((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n)
  return { z, x, y }
}

export function tileBounds(z, x, y) {
  const west = tile2lon(x, z)
  const east = tile2lon(x + 1, z)
  const north = tile2lat(y, z)
  const south = tile2lat(y + 1, z)
  return [west, south, east, north]
}

/** Mean meters per degree of latitude on the WGS84 ellipsoid. */
const METERS_PER_DEG_LAT = 111_132.95

export function metersPerDegreeLon(lat) {
  return METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180)
}

export function bboxCenter([w, s, e, n]) {
  return [(w + e) / 2, (s + n) / 2]
}

export function bboxSizeMeters([w, s, e, n]) {
  const lat = (s + n) / 2
  return {
    width: (e - w) * metersPerDegreeLon(lat),
    height: (n - s) * METERS_PER_DEG_LAT,
  }
}

export function pointInBbox([lng, lat], [w, s, e, n]) {
  return lng >= w && lng <= e && lat >= s && lat <= n
}

export function roundCoord(value) {
  // ~1 cm at Dakar's latitude.
  return Math.round(value * 1e7) / 1e7
}

export function roundRing(ring) {
  const out = ring.map(([lng, lat]) => [roundCoord(lng), roundCoord(lat)])
  // GeoJSON rings must be closed.
  const first = out[0]
  const last = out[out.length - 1]
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) out.push([...first])
  return out
}

/** Even-odd centroid for a simple ring (adequate for labels and tiling). */
export function ringCentroid(ring) {
  let twiceArea = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < ring.length - 1; i += 1) {
    const a = ring[i]
    const b = ring[i + 1]
    if (!a || !b) continue
    const cross = a[0] * b[1] - b[0] * a[1]
    twiceArea += cross
    cx += (a[0] + b[0]) * cross
    cy += (a[1] + b[1]) * cross
  }
  if (Math.abs(twiceArea) < 1e-12) {
    const first = ring[0] ?? [0, 0]
    return [first[0], first[1]]
  }
  return [cx / (3 * twiceArea), cy / (3 * twiceArea)]
}

export function lineLengthMeters(coords) {
  let total = 0
  for (let i = 1; i < coords.length; i += 1) {
    const a = coords[i - 1]
    const b = coords[i]
    if (!a || !b) continue
    const lat = ((a[1] + b[1]) / 2) * (Math.PI / 180)
    const dx = (b[0] - a[0]) * metersPerDegreeLon(lat)
    const dy = (b[1] - a[1]) * METERS_PER_DEG_LAT
    total += Math.hypot(dx, dy)
  }
  return total
}

export function isoDate(offsetDays = 0) {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + offsetDays)
  return d.toISOString().slice(0, 10)
}

export function nowIso() {
  return new Date().toISOString()
}

export async function fetchWithRetry(url, { attempts = 3, timeoutMs = 60_000, init = {} } = {}) {
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: {
          'User-Agent': 'xamdeek/0.1 (open-source geospatial research; contact: local)',
          ...init.headers,
        },
      })
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
      return response
    } catch (error) {
      lastError = error
      if (attempt < attempts) await new Promise((r) => setTimeout(r, 1500 * attempt))
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError
}
