// Single writer for public/data/manifest.json.
// Every ingest step updates its own section; nothing is silently overwritten.

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { nowIso } from './geo.mjs'

export const ROOT = new URL('../..', import.meta.url).pathname.replace(/\/$/, '')
export const PUBLIC_DATA = join(ROOT, 'public', 'data')
export const RAW_DATA = join(ROOT, 'data', 'raw')
export const MANIFEST_PATH = join(PUBLIC_DATA, 'manifest.json')

const EMPTY_MANIFEST = {
  schemaVersion: 1,
  generatedAt: null,
  pilot: null,
  sources: [],
  terrain: null,
  layers: {},
}

export async function readManifest() {
  try {
    return JSON.parse(await readFile(MANIFEST_PATH, 'utf8'))
  } catch {
    return structuredClone(EMPTY_MANIFEST)
  }
}

export async function updateManifest(mutator) {
  const manifest = await readManifest()
  mutator(manifest)
  manifest.generatedAt = nowIso()
  await mkdir(dirname(MANIFEST_PATH), { recursive: true })
  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  return manifest
}

export function upsertSource(manifest, source) {
  const index = manifest.sources.findIndex((s) => s.id === source.id)
  if (index >= 0) manifest.sources[index] = { ...manifest.sources[index], ...source }
  else manifest.sources.push(source)
  return manifest
}

export async function writeJson(relativePath, value) {
  const path = join(PUBLIC_DATA, relativePath)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value)}\n`, 'utf8')
  return relativePath
}

export async function ensureDir(path) {
  await mkdir(path, { recursive: true })
  return path
}
