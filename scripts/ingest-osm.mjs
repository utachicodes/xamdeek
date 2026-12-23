// Ingest OpenStreetMap data for the pilot area via the Overpass API.
//
// Stages: RAW (immutable Overpass JSON) -> VALIDATION -> CLEANED GeoJSON
// (buildings tiled, roads, drainage, facilities) + provenance manifest.
//
// Heights are NOT derived here. The runtime derives them with explicit
// provenance (osm tag / levels estimate / default estimate).

import { readFile, writeFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import {
  PILOT,
  fetchWithRetry,
  isoDate,
  roundRing,
  ringCentroid,
  pointInBbox,
  bboxSizeMeters,
  lineLengthMeters,
} from './lib/geo.mjs'
import {
  PUBLIC_DATA,
  RAW_DATA,
  ensureDir,
  updateManifest,
  upsertSource,
  writeJson,
} from './lib/manifest.mjs'

const SOURCE_ID = 'osm-pikine'
const GRID = 4 // 4 x 4 building tiles across the pilot bbox
const REFRESH = process.argv.includes('--refresh')

const TAG_WHITELIST = {
  building: [
    'name',
    'building',
    'building:use',
    'building:levels',
    'height',
    'min_height',
    'roof:shape',
    'roof:levels',
    'roof:material',
    'addr:housenumber',
    'addr:street',
    'addr:district',
    'amenity',
    'healthcare',
    'shop',
    'office',
    'operator',
    'religion',
    'construction',
  ],
  road: [
    'highway',
    'railway',
    'name',
    'surface',
    'oneway',
    'maxspeed',
    'bridge',
    'tunnel',
    'layer',
    'access',
    'sidewalk',
    'lanes',
    'tracktype',
  ],
  drainage: ['waterway', 'man_made', 'name', 'covered', 'tunnel', 'width', 'intermittent', 'layer'],
  facility: [
    'amenity',
    'healthcare',
    'name',
    'operator',
    'addr:housenumber',
    'addr:street',
    'addr:district',
    'emergency',
    'religion',
    'opening_hours',
  ],
}

async function exists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

function overpassQuery(bbox) {
  const box = bbox.join(',')
  return `[out:json][timeout:180];
(
  way["building"](${box});
  way["highway"](${box});
  way["railway"](${box});
  way["waterway"](${box});
  way["man_made"~"^(drain|water_tap|wastewater_plant)$"](${box});
  node["amenity"~"^(school|hospital|clinic|doctors|marketplace|pharmacy|police|fire_station|townhall|drinking_water|community_centre)$"](${box});
  way["amenity"~"^(school|hospital|clinic|marketplace|police|fire_station|townhall|community_centre)$"](${box});
  node["healthcare"](${box});
  way["healthcare"](${box});
  node["man_made"="water_tap"](${box});
);
out body;
>;
out skel qt;`
}

function pickTags(tags, whitelist) {
  const out = {}
  if (!tags) return out
  for (const key of whitelist) {
    if (tags[key] !== undefined) out[key] = tags[key]
  }
  return out
}

function parseNumber(value) {
  if (value === undefined || value === null) return null
  const cleaned = String(value).replace(',', '.').replace(/[^\d.]/g, '')
  const n = Number.parseFloat(cleaned)
  return Number.isFinite(n) ? n : null
}

function wayCoords(way, nodes) {
  const coords = []
  for (const nodeId of way.nodes ?? []) {
    const node = nodes.get(nodeId)
    if (node) coords.push([node.lon, node.lat])
  }
  return coords
}

function isClosed(coords) {
  if (coords.length < 4) return false
  const first = coords[0]
  const last = coords[coords.length - 1]
  return first[0] === last[0] && first[1] === last[1]
}

function closeRing(coords) {
  if (coords.length < 3) return coords
  const first = coords[0]
  const last = coords[coords.length - 1]
  if (first[0] === last[0] && first[1] === last[1]) return coords
  // Repair only trivial gaps: the ring must already be a polygon in spirit.
  return [...coords, first]
}

function tileGrid(bbox) {
  const [w, s, e, n] = bbox
  const tiles = []
  for (let row = 0; row < GRID; row += 1) {
    for (let col = 0; col < GRID; col += 1) {
      const tileW = w + ((e - w) * col) / GRID
      const tileE = w + ((e - w) * (col + 1)) / GRID
      const tileS = s + ((n - s) * row) / GRID
      const tileN = s + ((n - s) * (row + 1)) / GRID
      tiles.push({
        id: `b-${row}-${col}`,
        row,
        col,
        bounds: [tileW, tileS, tileE, tileN],
        features: [],
      })
    }
  }
  return tiles
}

function tileForPoint(lng, lat, bbox) {
  const [w, s, e, n] = bbox
  const col = Math.min(GRID - 1, Math.max(0, Math.floor(((lng - w) / (e - w)) * GRID)))
  const row = Math.min(GRID - 1, Math.max(0, Math.floor(((lat - s) / (n - s)) * GRID)))
  return `b-${row}-${col}`
}

function feature(geometry, properties) {
  return { type: 'Feature', geometry, properties }
}

function collection(features) {
  return { type: 'FeatureCollection', features }
}

async function main() {
  const bbox = PILOT.bbox
  const rawDir = join(RAW_DATA, 'osm')
  await ensureDir(rawDir)
  const rawPath = join(rawDir, 'overpass-pikine-centre.json')
  const metaPath = join(rawDir, 'overpass-pikine-centre.meta.json')
  const query = overpassQuery(bbox)

  let raw
  if (!REFRESH && (await exists(rawPath))) {
    console.log(`[osm] reusing immutable raw file ${rawPath}`)
    raw = JSON.parse(await readFile(rawPath, 'utf8'))
    if (!(await exists(metaPath))) {
      const { stat } = await import('node:fs/promises')
      const info = await stat(rawPath)
      await writeFile(
        metaPath,
        JSON.stringify(
          {
            source: 'OpenStreetMap via Overpass API',
            endpoint: 'https://overpass-api.de/api/interpreter',
            bbox,
            retrievedAt: info.mtime.toISOString(),
            osmBaseTimestamp: raw.osm3s?.timestamp_osm_base ?? null,
            query,
            licence: 'ODbL 1.0',
            note: 'Meta reconstructed from the immutable raw file mtime.',
          },
          null,
          2,
        ),
        'utf8',
      )
    }
  } else {
    console.log('[osm] querying Overpass API ...')
    const body = new URLSearchParams({ data: query }).toString()
    const response = await fetchWithRetry('https://overpass-api.de/api/interpreter', {
      timeoutMs: 240_000,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      },
    })
    raw = await response.json()
    await writeFile(rawPath, JSON.stringify(raw), 'utf8')
    await writeFile(
      metaPath,
      JSON.stringify(
        {
          source: 'OpenStreetMap via Overpass API',
          endpoint: 'https://overpass-api.de/api/interpreter',
          bbox,
          retrievedAt: new Date().toISOString(),
          query,
          licence: 'ODbL 1.0',
        },
        null,
        2,
      ),
      'utf8',
    )
    console.log(`[osm] raw saved (${raw.elements.length} elements)`)
  }

  const nodes = new Map()
  const ways = []
  for (const element of raw.elements) {
    if (element.type === 'node') nodes.set(element.id, { lon: element.lon, lat: element.lat, tags: element.tags })
    else if (element.type === 'way') ways.push(element)
  }

  const buildings = []
  const roads = []
  const drainage = []
  const facilities = []
  const rejected = { unclosedBuildingRings: 0, shortBuildingRings: 0, shortRoadLines: 0 }

  for (const way of ways) {
    const tags = way.tags ?? {}
    const coords = wayCoords(way, nodes)
    if (coords.length < 2) continue

    if (tags.building) {
      let ring = coords
      if (!isClosed(ring)) {
        // A way tagged building should be closed. Only repair if the gap is
        // geometrically trivial (< ~2 m); otherwise reject and count it.
        const first = ring[0]
        const last = ring[ring.length - 1]
        const gapM = Math.hypot((first[0] - last[0]) * 111320 * Math.cos((first[1] * Math.PI) / 180), (first[1] - last[1]) * 111132)
        if (gapM < 2) ring = closeRing(ring)
        else {
          rejected.unclosedBuildingRings += 1
          continue
        }
      }
      if (ring.length < 4) {
        rejected.shortBuildingRings += 1
        continue
      }
      const rounded = roundRing(ring)
      const [clng, clat] = ringCentroid(rounded)
      const properties = {
        id: `osm-way-${way.id}`,
        osmType: 'way',
        osmId: way.id,
        sourceId: SOURCE_ID,
        ...pickTags(tags, TAG_WHITELIST.building),
      }
      const rawHeight = parseNumber(tags.height)
      const rawLevels = parseNumber(tags['building:levels'])
      if (rawHeight !== null) properties.heightTagM = rawHeight
      if (rawLevels !== null) properties.levelsTag = rawLevels
      buildings.push({ feature: feature({ type: 'Polygon', coordinates: [rounded] }, properties), tile: tileForPoint(clng, clat, bbox) })
      continue
    }

    if (tags.highway || tags.railway) {
      if (coords.length < 2) {
        rejected.shortRoadLines += 1
        continue
      }
      const properties = {
        id: `osm-way-${way.id}`,
        osmType: 'way',
        osmId: way.id,
        sourceId: SOURCE_ID,
        kind: tags.railway && !tags.highway ? 'railway' : 'road',
        lengthM: Math.round(lineLengthMeters(coords) * 10) / 10,
        ...pickTags(tags, TAG_WHITELIST.road),
      }
      roads.push(feature({ type: 'LineString', coordinates: coords.map(([lng, lat]) => [Math.round(lng * 1e7) / 1e7, Math.round(lat * 1e7) / 1e7]) }, properties))
      continue
    }

    if (tags.waterway || tags.man_made === 'drain') {
      const properties = {
        id: `osm-way-${way.id}`,
        osmType: 'way',
        osmId: way.id,
        sourceId: SOURCE_ID,
        lengthM: Math.round(lineLengthMeters(coords) * 10) / 10,
        ...pickTags(tags, TAG_WHITELIST.drainage),
      }
      drainage.push(feature({ type: 'LineString', coordinates: coords.map(([lng, lat]) => [Math.round(lng * 1e7) / 1e7, Math.round(lat * 1e7) / 1e7]) }, properties))
    }
  }

  // Facilities: tagged nodes and way centroids.
  for (const element of raw.elements) {
    const tags = element.tags ?? {}
    const isFacility =
      tags.amenity ||
      tags.healthcare ||
      (element.type === 'node' && tags.man_made === 'water_tap')
    if (!isFacility) continue

    let lng
    let lat
    if (element.type === 'node') {
      lng = element.lon
      lat = element.lat
    } else if (element.type === 'way') {
      const coords = wayCoords(element, nodes)
      if (coords.length < 3) continue
      ;[lng, lat] = ringCentroid(coords)
    } else continue
    if (!pointInBbox([lng, lat], bbox)) continue

    const category =
      tags.amenity ??
      tags.healthcare ??
      (tags.man_made === 'water_tap' ? 'water_tap' : 'other')
    facilities.push(
      feature(
        { type: 'Point', coordinates: [Math.round(lng * 1e7) / 1e7, Math.round(lat * 1e7) / 1e7] },
        {
          id: `osm-${element.type}-${element.id}`,
          osmType: element.type,
          osmId: element.id,
          sourceId: SOURCE_ID,
          category,
          ...pickTags(tags, TAG_WHITELIST.facility),
        },
      ),
    )
  }

  // De-duplicate facilities by id.
  const seenFacilities = new Set()
  const uniqueFacilities = facilities.filter((f) => {
    if (seenFacilities.has(f.properties.id)) return false
    seenFacilities.add(f.properties.id)
    return true
  })

  // --- write buildings by tile ---------------------------------------------
  const tiles = tileGrid(bbox)
  const byId = new Map(tiles.map((t) => [t.id, t]))
  for (const { feature: f, tile } of buildings) {
    byId.get(tile)?.features.push(f)
  }
  const tileMeta = []
  for (const tile of tiles) {
    const relative = `buildings/${tile.id}.geojson`
    await writeJson(relative, collection(tile.features))
    tileMeta.push({
      id: tile.id,
      bounds: tile.bounds,
      count: tile.features.length,
      url: `/data/${relative}`,
    })
  }

  const roadsRelative = await writeJson('infrastructure/roads.geojson', collection(roads))
  const drainageRelative = await writeJson('infrastructure/drainage.geojson', collection(drainage))
  const facilitiesRelative = await writeJson('infrastructure/facilities.geojson', collection(uniqueFacilities))

  const bridges = roads.filter((r) => r.properties.bridge && r.properties.bridge !== 'no').length
  const railways = roads.filter((r) => r.properties.kind === 'railway').length
  const coveredDrains = drainage.filter((d) => d.properties.covered === 'yes' || d.properties.tunnel).length

  await updateManifest((manifest) => {
    manifest.pilot = { ...PILOT, bbox: PILOT.bbox, center: PILOT.center }
    upsertSource(manifest, {
      id: SOURCE_ID,
      name: 'OpenStreetMap – extrait zone pilote Pikine',
      provider: '© OpenStreetMap contributors',
      sourceUrl: 'https://www.openstreetmap.org/',
      licence: 'ODbL 1.0',
      retrievedAt: isoDate(),
      crs: 'EPSG:4326',
      verticalDatum: 'non applicable (2D)',
      confidence: 0.7,
      description:
        'Emprises bâties, voiries, voies ferrées, réseaux d’eau et équipements. Complétude OSM variable selon le quartier; les hauteurs OSM sont déclaratives, pas arpentées.',
    })
    manifest.layers.buildings = {
      sourceId: SOURCE_ID,
      count: buildings.length,
      tileScheme: `${GRID}x${GRID} geographic grid, row 0 = south`,
      rejected,
      tiles: tileMeta,
    }
    manifest.layers.roads = {
      sourceId: SOURCE_ID,
      count: roads.length,
      bridges,
      railways,
      url: `/data/${roadsRelative}`,
    }
    manifest.layers.drainage = {
      sourceId: SOURCE_ID,
      count: drainage.length,
      covered: coveredDrains,
      url: `/data/${drainageRelative}`,
    }
    manifest.layers.facilities = {
      sourceId: SOURCE_ID,
      count: uniqueFacilities.length,
      url: `/data/${facilitiesRelative}`,
    }
  })

  const size = bboxSizeMeters(bbox)
  console.log(
    `[osm] pilot ${(size.width / 1000).toFixed(2)} x ${(size.height / 1000).toFixed(2)} km: ` +
      `${buildings.length} buildings (${rejected.unclosedBuildingRings} unclosed rejected), ` +
      `${roads.length} road/rail lines (${bridges} bridges), ${drainage.length} drainage lines, ${uniqueFacilities.length} facilities`,
  )
}

main().catch((error) => {
  console.error('[osm] failed:', error)
  process.exitCode = 1
})
