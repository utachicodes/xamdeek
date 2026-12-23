// Ingest real terrain for the pilot area from AWS Open Data "Terrain Tiles"
// (Terrarium-encoded PNG, Mapzen/Amazon Public Datasets).
//
// Terrarium encoding: elevation_m = (R * 256 + G + B / 256) - 32768.
// The tiles are a global ~30 m composite (SRTM and friends). They are NOT the
// ANAT Dakar MNT 5 m product; see docs/DATA-SOURCES.md.

import { readFile, writeFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import {
  PILOT,
  fetchWithRetry,
  isoDate,
  lngLatToTile,
  tileBounds,
  bboxCenter,
  metersPerDegreeLon,
} from './lib/geo.mjs'
import { PUBLIC_DATA, RAW_DATA, ensureDir, updateManifest, upsertSource } from './lib/manifest.mjs'

const ZOOM = 14
const SOURCE_ID = 'aws-terrarium-dem'
const HEIGHT_SCALE = 0.1 // Int16 storage: 0.1 m resolution, ±3276 m range.

function terrariumElevation(r, g, b) {
  return r * 256 + g + b / 256 - 32768
}

async function exists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function main() {
  const [lng, lat] = bboxCenter(PILOT.bbox)
  const tile = lngLatToTile(lng, lat, ZOOM)
  const tileId = `z${tile.z}-x${tile.x}-y${tile.y}`
  const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${tile.z}/${tile.x}/${tile.y}.png`

  const rawDir = join(RAW_DATA, 'dem')
  await ensureDir(rawDir)
  const rawPath = join(rawDir, `terrarium-${tileId}.png`)

  if (!(await exists(rawPath))) {
    console.log(`[dem] downloading ${url}`)
    const response = await fetchWithRetry(url)
    await writeFile(rawPath, Buffer.from(await response.arrayBuffer()))
    console.log(`[dem] raw saved to ${rawPath}`)
  } else {
    console.log(`[dem] reusing immutable raw file ${rawPath}`)
  }

  const png = PNG.sync.read(await readFile(rawPath))
  const { width, height } = png
  const values = new Float32Array(width * height)
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < width * height; i += 1) {
    const r = png.data[i * 4]
    const g = png.data[i * 4 + 1]
    const b = png.data[i * 4 + 2]
    const elevation = terrariumElevation(r, g, b)
    values[i] = elevation
    if (elevation < min) min = elevation
    if (elevation > max) max = elevation
  }

  // Stats restricted to the pilot bbox (row-major, north -> south).
  const bounds = tileBounds(tile.z, tile.x, tile.y)
  const [w, s, e, n] = bounds
  const [pw, ps, pe, pn] = PILOT.bbox
  let pmin = Infinity
  let pmax = -Infinity
  let psum = 0
  let pcount = 0
  for (let row = 0; row < height; row += 1) {
    const latOfRow = n - ((row + 0.5) / height) * (n - s)
    if (latOfRow < ps || latOfRow > pn) continue
    for (let col = 0; col < width; col += 1) {
      const lngOfCol = w + ((col + 0.5) / width) * (e - w)
      if (lngOfCol < pw || lngOfCol > pe) continue
      const value = values[row * width + col]
      if (value < pmin) pmin = value
      if (value > pmax) pmax = value
      psum += value
      pcount += 1
    }
  }

  const outDir = 'terrain'
  await ensureDir(join(PUBLIC_DATA, outDir))
  const bin = Buffer.alloc(values.length * 2)
  for (let i = 0; i < values.length; i += 1) {
    bin.writeInt16LE(Math.round(values[i] / HEIGHT_SCALE), i * 2)
  }
  const binRelative = `${outDir}/${tileId}.bin`
  await writeFile(join(PUBLIC_DATA, binRelative), bin)

  const pixelResolutionM = ((e - w) / width) * metersPerDegreeLon((s + n) / 2)

  await updateManifest((manifest) => {
    manifest.pilot = {
      ...PILOT,
      bbox: PILOT.bbox,
      center: PILOT.center,
    }
    upsertSource(manifest, {
      id: SOURCE_ID,
      name: 'AWS Terrain Tiles (Terrarium)',
      provider: 'AWS Open Data / Mapzen Terrain Tiles',
      sourceUrl: 'https://registry.opendata.aws/terrain-tiles/',
      licence: 'Mixed open data; attribution Mapzen/AWS Open Data (see docs)',
      retrievedAt: isoDate(),
      crs: 'EPSG:4326 (horizontal)',
      verticalDatum: 'orthométrique approximatif (SRTM/EGM96), non transformé',
      confidence: 0.6,
      description:
        'MNT mondial ~30 m, tuile Terrarium z14. Résolution native ~30 m, suréchantillonnée. Ce n’est pas le MNT ANAT 5 m.',
    })
    manifest.terrain = {
      sourceId: SOURCE_ID,
      encoding: 'int16le',
      heightScale: HEIGHT_SCALE,
      heightOffset: 0,
      rows: 'north-to-south',
      nativeResolutionM: 30,
      pixelResolutionM: Math.round(pixelResolutionM * 100) / 100,
      tiles: [
        {
          id: tileId,
          bounds,
          width,
          height,
          url: `/data/${binRelative}`,
          minElevation: Math.round(min * 10) / 10,
          maxElevation: Math.round(max * 10) / 10,
          pilotStats: {
            minElevation: Math.round(pmin * 10) / 10,
            maxElevation: Math.round(pmax * 10) / 10,
            meanElevation: Math.round((psum / Math.max(pcount, 1)) * 10) / 10,
          },
        },
      ],
    }
  })

  console.log(
    `[dem] ${tileId}: ${width}x${height}, elevation ${min.toFixed(1)}..${max.toFixed(1)} m; pilot ${pmin.toFixed(1)}..${pmax.toFixed(1)} m`,
  )
}

main().catch((error) => {
  console.error('[dem] failed:', error)
  process.exitCode = 1
})
