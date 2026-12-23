// Copy MapLibre's worker next to the app so its URL is stable under bundlers.
// The worker is a generated asset: never edit public/maplibre by hand.

import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname.replace(/\/$/, '')
const packageJson = JSON.parse(await readFile(join(root, 'node_modules/maplibre-gl/package.json'), 'utf8'))
const source = join(root, 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs')
const destinationDir = join(root, 'public/maplibre')
await mkdir(destinationDir, { recursive: true })
await copyFile(source, join(destinationDir, 'maplibre-gl-worker.mjs'))
console.log(`[maplibre] worker ${packageJson.version} -> public/maplibre/maplibre-gl-worker.mjs`)
