// Validate every processed geospatial artefact before it is trusted.
//
// Offline by default: structure, counts, geometry validity, grid alignment,
// provenance. With --online it also cross-checks the DEM at the pilot centre
// against an independent elevation service (reported, not treated as truth).
//
// Writes public/data/quality.json and exits 1 on errors.

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PILOT } from './lib/geo.mjs'
import { PUBLIC_DATA, readManifest, updateManifest } from './lib/manifest.mjs'

const ONLINE = process.argv.includes('--online')
const errors = []
const warnings = []
const checks = []

function check(name, condition, message) {
  checks.push({ name, ok: Boolean(condition), message: condition ? null : message })
  if (!condition) errors.push(`${name}: ${message}`)
  return Boolean(condition)
}

function warn(name, condition, message) {
  checks.push({ name, ok: Boolean(condition), message: condition ? null : message, warning: !condition })
  if (!condition) warnings.push(`${name}: ${message}`)
}

function dataPath(url) {
  if (!url || !url.startsWith('/data/')) throw new Error(`URL de données invalide: ${url}`)
  return join(PUBLIC_DATA, url.slice('/data/'.length))
}

async function readJson(url) {
  return JSON.parse(await readFile(dataPath(url), 'utf8'))
}

function bboxOfCoordinates(coordinates, acc = [Infinity, Infinity, -Infinity, -Infinity]) {
  if (typeof coordinates[0] === 'number') {
    acc[0] = Math.min(acc[0], coordinates[0])
    acc[1] = Math.min(acc[1], coordinates[1])
    acc[2] = Math.max(acc[2], coordinates[0])
    acc[3] = Math.max(acc[3], coordinates[1])
    return acc
  }
  for (const part of coordinates) bboxOfCoordinates(part, acc)
  return acc
}

function intersects(a, b) {
  return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3])
}

function ringValid(ring) {
  if (!Array.isArray(ring) || ring.length < 4) return false
  for (const point of ring) {
    if (!Array.isArray(point) || point.length < 2) return false
    if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) return false
    if (Math.abs(point[0]) > 180 || Math.abs(point[1]) > 90) return false
  }
  const first = ring[0]
  const last = ring[ring.length - 1]
  return first[0] === last[0] && first[1] === last[1]
}

function sampleTerrain(tile, heights, lng, lat) {
  const [w, s, e, n] = tile.bounds
  if (lng < w || lng > e || lat < s || lat > n) return null
  const gx = Math.min(tile.width - 1, Math.max(0, ((lng - w) / (e - w)) * tile.width - 0.5))
  const gy = Math.min(tile.height - 1, Math.max(0, ((n - lat) / (n - s)) * tile.height - 0.5))
  const x0 = Math.floor(gx)
  const y0 = Math.floor(gy)
  const x1 = Math.min(tile.width - 1, x0 + 1)
  const y1 = Math.min(tile.height - 1, y0 + 1)
  const tx = gx - x0
  const ty = gy - y0
  const at = (r, c) => heights[r * tile.width + c]
  const top = at(y0, x0) * (1 - tx) + at(y0, x1) * tx
  const bottom = at(y1, x0) * (1 - tx) + at(y1, x1) * tx
  return top * (1 - ty) + bottom * ty
}

async function validateTerrain(manifest) {
  const terrain = manifest.terrain
  if (!check('terrain.present', Boolean(terrain), 'aucun terrain dans le manifeste')) return null
  check('terrain.source', manifest.sources.some((source) => source.id === terrain.sourceId), 'source du MNT absente du catalogue')
  let loaded = null
  for (const tile of terrain.tiles) {
    const buffer = await readFile(dataPath(tile.url))
    check(`terrain.${tile.id}.bytes`, buffer.length === tile.width * tile.height * 2, `${buffer.length} octets au lieu de ${tile.width * tile.height * 2}`)
    const heights = new Float32Array(tile.width * tile.height)
    let min = Infinity
    let max = -Infinity
    for (let i = 0; i < heights.length; i += 1) {
      heights[i] = buffer.readInt16LE(i * 2) * terrain.heightScale + terrain.heightOffset
      min = Math.min(min, heights[i])
      max = Math.max(max, heights[i])
    }
    check(`terrain.${tile.id}.min`, Math.abs(min - tile.minElevation) <= 0.11, `${min} vs ${tile.minElevation}`)
    check(`terrain.${tile.id}.max`, Math.abs(max - tile.maxElevation) <= 0.11, `${max} vs ${tile.maxElevation}`)
    const pilotInside =
      tile.bounds[0] <= PILOT.bbox[0] && tile.bounds[1] <= PILOT.bbox[1] && tile.bounds[2] >= PILOT.bbox[2] && tile.bounds[3] >= PILOT.bbox[3]
    check(`terrain.${tile.id}.coversPilot`, pilotInside, 'la tuile MNT ne couvre pas la zone pilote')
    loaded = { tile, heights, min, max }
  }
  return loaded
}

async function validateBuildings(manifest) {
  const buildings = manifest.layers.buildings
  if (!check('buildings.present', Boolean(buildings), 'couche bâtiments absente du manifeste')) return
  const ids = new Set()
  let count = 0
  for (const tile of buildings.tiles) {
    const collection = await readJson(tile.url)
    check(`buildings.${tile.id}.type`, collection.type === 'FeatureCollection', 'FeatureCollection attendue')
    check(`buildings.${tile.id}.count`, collection.features.length === tile.count, `${collection.features.length} vs ${tile.count}`)
    for (const feature of collection.features) {
      const ring = feature.geometry?.coordinates?.[0]
      if (!ringValid(ring)) {
        errors.push(`buildings.${tile.id}: anneau invalide pour ${feature.properties?.id}`)
        continue
      }
      for (const hole of feature.geometry.coordinates.slice(1)) {
        if (!ringValid(hole)) errors.push(`buildings.${tile.id}: trou invalide pour ${feature.properties?.id}`)
      }
      const bbox = bboxOfCoordinates(feature.geometry.coordinates)
      warn(`buildings.${tile.id}.inPilot`, intersects(bbox, PILOT.bbox), `emprise hors zone pilote: ${feature.properties?.id}`)
      if (ids.has(feature.properties.id)) errors.push(`buildings: identifiant dupliqué ${feature.properties.id}`)
      ids.add(feature.properties.id)
      count += 1
    }
  }
  check('buildings.total', count === buildings.count, `${count} vs ${buildings.count}`)
  check('buildings.uniqueIds', ids.size === count, 'identifiants non uniques')
}

async function validateLayer(manifest, layerId, geometryTypes) {
  const meta = manifest.layers[layerId]
  if (!check(`${layerId}.present`, Boolean(meta), `couche ${layerId} absente`)) return
  const collection = await readJson(meta.url)
  check(`${layerId}.type`, collection.type === 'FeatureCollection', 'FeatureCollection attendue')
  check(`${layerId}.count`, collection.features.length === meta.count, `${collection.features.length} vs ${meta.count}`)
  const ids = new Set()
  for (const feature of collection.features) {
    const type = feature.geometry?.type
    if (!geometryTypes.includes(type)) errors.push(`${layerId}: géométrie ${type} inattendue`)
    if (!ids.has(feature.properties?.id)) ids.add(feature.properties?.id)
    else errors.push(`${layerId}: identifiant dupliqué ${feature.properties?.id}`)
    if (type === 'LineString') {
      const coordinates = feature.geometry.coordinates
      if (coordinates.length < 2) errors.push(`${layerId}: ligne trop courte ${feature.properties?.id}`)
      for (const [lng, lat] of coordinates) {
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) errors.push(`${layerId}: coordonnée non finie`)
      }
    }
    if (type === 'Point') {
      const [lng, lat] = feature.geometry.coordinates
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) errors.push(`${layerId}: coordonnée non finie`)
      warn(`${layerId}.inPilot`, lng >= PILOT.bbox[0] && lng <= PILOT.bbox[2] && lat >= PILOT.bbox[1] && lat <= PILOT.bbox[3], `point hors zone pilote: ${feature.properties?.id}`)
    }
  }
}

async function validateFlood(manifest, terrain) {
  const flood = manifest.layers.floodSample
  if (!flood) {
    warn('flood.present', false, 'aucun échantillon d’inondation installé')
    return
  }
  const buffer = await readFile(dataPath(flood.url))
  check('flood.bytes', buffer.length === flood.width * flood.height * 2, `${buffer.length} octets au lieu de ${flood.width * flood.height * 2}`)
  let max = 0
  for (let i = 0; i < flood.width * flood.height; i += 1) {
    max = Math.max(max, buffer.readInt16LE(i * 2) * flood.depthScale)
  }
  check('flood.maxDepth', Math.abs(max - flood.maxDepthM) <= 0.011, `${max.toFixed(3)} vs ${flood.maxDepthM}`)
  check('flood.syntheticFlag', flood.synthetic === true, 'un échantillon non validé doit rester marqué synthétique')
  if (terrain) {
    const aligned = flood.bounds.every((value, index) => Math.abs(value - terrain.tile.bounds[index]) < 1e-9) && flood.width === terrain.tile.width && flood.height === terrain.tile.height
    check('flood.alignedWithTerrain', aligned, 'la grille de profondeur n’est pas alignée sur le MNT')
  }
}

async function validateBasemap(manifest, terrain) {
  const basemap = manifest.basemap
  if (!basemap) {
    warn('basemap.present', false, 'aucune basemap générée')
    return
  }
  const buffer = await readFile(dataPath(basemap.url))
  check('basemap.bytes', buffer.length > 1000, 'image de basemap suspecte')
  if (terrain) {
    const aligned = basemap.bounds.every((value, index) => Math.abs(value - terrain.tile.bounds[index]) < 1e-9)
    check('basemap.alignedWithTerrain', aligned, 'la basemap ne couvre pas la même emprise que le MNT')
  }
}

async function validateProvenance(manifest) {
  for (const source of manifest.sources) {
    check(`source.${source.id}.licence`, typeof source.licence === 'string' && source.licence.length > 0, 'licence absente')
    check(`source.${source.id}.provider`, typeof source.provider === 'string' && source.provider.length > 0, 'fournisseur absent')
    check(`source.${source.id}.confidence`, typeof source.confidence === 'number' && source.confidence >= 0 && source.confidence <= 1, 'confiance hors [0,1]')
  }
  check('pilot.workingCrs', manifest.pilot?.workingCrs === 'EPSG:32628', 'CRS de travail attendu EPSG:32628')
  check('pilot.displayCrs', manifest.pilot?.displayCrs === 'EPSG:4326', 'CRS d’affichage attendu EPSG:4326')
}

async function onlineCrossCheck(terrain) {
  if (!terrain) return null
  const [lng, lat] = PILOT.center
  const url = `https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`
  const response = await fetch(url, { headers: { 'User-Agent': 'xamdeek/0.1 (data validation)' } })
  if (!response.ok) {
    warn('online.elevation', false, `service d’altitude indisponible (HTTP ${response.status})`)
    return null
  }
  const payload = await response.json()
  const independent = Array.isArray(payload.elevation) ? payload.elevation[0] : null
  const local = sampleTerrain(terrain.tile, terrain.heights, lng, lat)
  if (typeof independent !== 'number' || local === null) {
    warn('online.elevation', false, 'réponse d’altitude inexploitable')
    return null
  }
  const delta = Math.abs(independent - local)
  warn('online.elevationAgreement', delta <= 30, `écart de ${delta.toFixed(1)} m avec la source indépendante`)
  return { independent, local: Number(local.toFixed(2)), delta: Number(delta.toFixed(2)), note: 'Croisement indicatif: sources et résolutions différentes.' }
}

async function main() {
  const manifest = await readManifest()
  check('manifest.schema', manifest.schemaVersion === 1, 'schemaVersion 1 attendu')
  check('manifest.pilot', Boolean(manifest.pilot), 'zone pilote absente')
  await validateProvenance(manifest)
  const terrain = await validateTerrain(manifest)
  await validateBuildings(manifest)
  await validateLayer(manifest, 'roads', ['LineString', 'MultiLineString'])
  await validateLayer(manifest, 'drainage', ['LineString', 'MultiLineString'])
  await validateLayer(manifest, 'facilities', ['Point'])
  await validateFlood(manifest, terrain)
  await validateBasemap(manifest, terrain)
  const online = ONLINE ? await onlineCrossCheck(terrain) : null

  const quality = {
    generatedAt: new Date().toISOString(),
    online,
    stats: {
      buildings: manifest.layers.buildings?.count ?? 0,
      roads: manifest.layers.roads?.count ?? 0,
      drainage: manifest.layers.drainage?.count ?? 0,
      facilities: manifest.layers.facilities?.count ?? 0,
      terrainElevationM: terrain ? { min: terrain.min, max: terrain.max } : null,
    },
    checks: checks.length,
    errors,
    warnings,
  }
  await writeFile(join(PUBLIC_DATA, 'quality.json'), `${JSON.stringify(quality, null, 2)}\n`, 'utf8')
  await updateManifest((next) => {
    next.quality = {
      generatedAt: quality.generatedAt,
      checks: quality.checks,
      errors,
      warnings,
      stats: quality.stats,
      online,
    }
  })

  console.log(`[validate] ${checks.length} vérifications · ${errors.length} erreur(s) · ${warnings.length} avertissement(s)`)
  for (const warning of warnings.slice(0, 8)) console.log(`  avertissement: ${warning}`)
  for (const error of errors.slice(0, 12)) console.error(`  ERREUR: ${error}`)
  if (online) console.log(`[validate] altitude: locale ${online.local} m · indépendante ${online.independent} m · écart ${online.delta} m`)
  process.exitCode = errors.length > 0 ? 1 : 0
}

main().catch((error) => {
  console.error('[validate] failed:', error)
  process.exitCode = 1
})
