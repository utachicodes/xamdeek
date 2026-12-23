// Generate a SYNTHETIC depth field for interface development only.
//
// This is NOT a hydrological simulation. It is a smooth, deterministic field
// shaped by a fake drainage axis and a pond, aligned with the real terrain
// grid. Every UI surface that displays it must label it as synthetic.

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PUBLIC_DATA, ensureDir, readManifest, updateManifest, upsertSource } from './lib/manifest.mjs'
import { isoDate } from './lib/geo.mjs'

const SOURCE_ID = 'synthetic-flood-demo'

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

async function main() {
  const manifest = await readManifest()
  const terrain = manifest.terrain
  const tile = terrain?.tiles?.[0]
  if (!terrain || !tile) throw new Error('Terrain absent: exécutez d’abord pnpm data:dem.')

  const raw = await readFile(join(PUBLIC_DATA, tile.url.replace('/data/', '')))
  const [west, south, east, north] = tile.bounds
  const { width, height } = tile
  const heights = new Float32Array(width * height)
  for (let i = 0; i < heights.length; i += 1) {
    heights[i] = raw.readInt16LE(i * 2) * terrain.heightScale + terrain.heightOffset
  }

  const depth = new Float32Array(width * height)
  let maxDepth = 0
  const pondLng = west + (east - west) * 0.58
  const pondLat = south + (north - south) * 0.42

  for (let row = 0; row < height; row += 1) {
    const lat = north - ((row + 0.5) / height) * (north - south)
    for (let col = 0; col < width; col += 1) {
      const lng = west + ((col + 0.5) / width) * (east - west)
      const u = (lng - west) / (east - west)
      const v = (lat - south) / (north - south)
      const ground = heights[row * width + col]

      // Fake drainage axis, south-west -> north-east.
      const axisLat = south + (north - south) * (0.2 + 0.6 * u)
      const distanceToAxisM = Math.abs(lat - axisLat) * 111132
      const channel = Math.max(0, 1 - distanceToAxisM / 130) * 0.5

      // Pond around a low point.
      const pond =
        Math.exp(-(((lng - pondLng) / (east - west) / 0.12) ** 2) - ((lat - pondLat) / (north - south) / 0.1) ** 2) * 0.85

      // Low terrain holds more fake water.
      const lowland = Math.max(0, (14 - ground) / 14) * 0.3

      const value = clamp(channel + pond + lowland - 0.18, 0, 1.4)
      depth[row * width + col] = value
      if (value > maxDepth) maxDepth = value
    }
  }

  const buffer = Buffer.alloc(depth.length * 2)
  for (let i = 0; i < depth.length; i += 1) {
    buffer.writeInt16LE(Math.round(depth[i] * 100), i * 2)
  }

  await ensureDir(join(PUBLIC_DATA, 'flood'))
  const relative = 'flood/sample-depth.bin'
  await writeFile(join(PUBLIC_DATA, relative), buffer)

  await updateManifest((next) => {
    upsertSource(next, {
      id: SOURCE_ID,
      name: 'Échantillon synthétique d’inondation (démonstration)',
      provider: 'xamdeek',
      sourceUrl: undefined,
      licence: 'Données synthétiques – aucun usage décisionnel',
      retrievedAt: isoDate(),
      crs: 'EPSG:4326 (grille alignée sur le MNT)',
      verticalDatum: 'non applicable',
      confidence: 0,
      description:
        'Champ de profondeur fictif pour tester l’interface de visualisation. Ce n’est pas une sortie LISFLOOD-FP ni une simulation hydrologique.',
    })
    next.layers.floodSample = {
      sourceId: SOURCE_ID,
      synthetic: true,
      label: 'Démonstration synthétique – pas une simulation hydrologique',
      depthEncoding: 'int16le',
      depthScale: 0.01,
      url: `/data/${relative}`,
      bounds: tile.bounds,
      width,
      height,
      maxDepthM: Math.round(maxDepth * 100) / 100,
    }
  })

  console.log(`[flood-sample] ${relative}: profondeur max ${maxDepth.toFixed(2)} m (SYNTHÉTIQUE)`)
}

main().catch((error) => {
  console.error('[flood-sample] failed:', error)
  process.exitCode = 1
})
