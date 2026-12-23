// Build a self-hosted basemap image from the real DEM: hypsometric tint +
// hillshade. No third-party tile service, no usage-policy problem, works offline.

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { PUBLIC_DATA, ensureDir, readManifest, updateManifest } from './lib/manifest.mjs'

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

const LOW = [228, 222, 207]
const MID = [206, 204, 185]
const HIGH = [176, 186, 165]

function elevationColor(elevation, min, max) {
  const t = clamp((elevation - min) / Math.max(0.001, max - min), 0, 1)
  return t < 0.5 ? mix(LOW, MID, t * 2) : mix(MID, HIGH, (t - 0.5) * 2)
}

async function main() {
  const manifest = await readManifest()
  const terrain = manifest.terrain
  const tile = terrain?.tiles?.[0]
  if (!terrain || !tile) throw new Error('Terrain absent: exécutez d’abord pnpm data:dem.')

  const raw = await readFile(join(PUBLIC_DATA, tile.url.replace('/data/', '')))
  const heights = new Float32Array(tile.width * tile.height)
  for (let i = 0; i < heights.length; i += 1) {
    heights[i] = raw.readInt16LE(i * 2) * terrain.heightScale + terrain.heightOffset
  }

  const [west, south, east, north] = tile.bounds
  const pixelX = ((east - west) / tile.width) * (Math.PI / 180) * 6378137 * Math.cos((((south + north) / 2) * Math.PI) / 180)
  const pixelY = ((north - south) / tile.height) * (Math.PI / 180) * 6378137

  const png = new PNG({ width: tile.width, height: tile.height })
  const min = tile.minElevation
  const max = tile.maxElevation
  const azimuth = (315 * Math.PI) / 180
  const altitude = (45 * Math.PI) / 180

  for (let row = 0; row < tile.height; row += 1) {
    for (let col = 0; col < tile.width; col += 1) {
      const at = (r, c) => heights[clamp(r, 0, tile.height - 1) * tile.width + clamp(c, 0, tile.width - 1)]
      const dzdx = (at(row, col + 1) - at(row, col - 1)) / (2 * pixelX)
      const dzdy = (at(row + 1, col) - at(row - 1, col)) / (2 * pixelY)
      const slope = Math.atan(Math.hypot(dzdx, dzdy))
      const aspect = Math.atan2(dzdy, -dzdx)
      const shade = clamp(
        Math.sin(altitude) * Math.cos(slope) +
          Math.cos(altitude) * Math.sin(slope) * Math.cos(azimuth - aspect),
        0,
        1,
      )
      const tint = elevationColor(at(row, col), min, max)
      const elevation = at(row, col)
      const contour =
        Math.floor(elevation / 5) !== Math.floor(at(row, col + 1) / 5) ||
        Math.floor(elevation / 5) !== Math.floor(at(row + 1, col) / 5)
      const light = (0.52 + 0.58 * shade) * (contour ? 0.86 : 1)
      const index = (row * tile.width + col) * 4
      png.data[index] = clamp(Math.round(tint[0] * light), 0, 255)
      png.data[index + 1] = clamp(Math.round(tint[1] * light), 0, 255)
      png.data[index + 2] = clamp(Math.round(tint[2] * light), 0, 255)
      png.data[index + 3] = 255
    }
  }

  const relative = 'basemap/terrain-hillshade.png'
  await ensureDir(join(PUBLIC_DATA, 'basemap'))
  await writeFile(join(PUBLIC_DATA, relative), PNG.sync.write(png))

  await updateManifest((next) => {
    next.basemap = {
      sourceId: terrain.sourceId,
      url: `/data/${relative}`,
      bounds: tile.bounds,
      width: tile.width,
      height: tile.height,
      attribution: '© OpenStreetMap contributors · MNT AWS Terrarium / Mapzen',
    }
  })
  console.log(`[basemap] ${relative} (${tile.width}x${tile.height})`)
}

main().catch((error) => {
  console.error('[basemap] failed:', error)
  process.exitCode = 1
})
