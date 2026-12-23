// Typed client for the xamdeek geospatial API (FastAPI backend).
// The API is optional: when it is unreachable, callers show an explicit
// "service not running" state instead of pretending features work.

export interface EngineCapability {
  id: string
  status: 'available' | 'unavailable' | 'not-configured'
  description?: string
  requires?: string[]
}

export interface Scenario {
  id: string
  name: string
  description: string
  commune_id: string | null
  parameters: Record<string, unknown>
  created_at: string
}

export interface RunOutputs {
  model: { name: string; version: string; kind: string; hydrologicalModel: boolean }
  labels: { sourceId: string | null; synthetic: boolean; label: string | null }[]
  thresholds: { depthThresholdM: number }
  summary: Record<string, number | boolean>
  exposedBuildings: { id: string; tile: string; maxDepthM: number; areaM2: number }[]
  affectedFacilities: { id: string; name: string | null; category: string | null; depthM: number }[]
  caveats: string[]
}

export interface Run {
  id: string
  scenario_id: string
  run_type: string
  status: 'queued' | 'running' | 'succeeded' | 'failed'
  model_version: string
  parameters: Record<string, unknown>
  inputs: Record<string, unknown>
  outputs: RunOutputs | null
  error: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
}

export interface CompareResult {
  a: Run
  b: Run
  comparable: boolean
  reason: string | null
  deltas: {
    metrics?: Record<string, { a: number; b: number; delta: number }>
    thresholdsEqual?: boolean
    synthetic?: boolean
  }
}

export type ReportCategory = 'flood' | 'waste' | 'water' | 'lighting' | 'other'
export type DepthClass = 'none' | 'low' | 'medium' | 'high'

export interface CitizenReport {
  id: string
  category: ReportCategory
  lon: number
  lat: number
  description: string
  observed_at: string | null
  depth_class: DepthClass | null
  channel: 'web' | 'sms' | 'ussd'
  status: 'received' | 'verified' | 'rejected'
  contact: string | null
  inside_pilot: boolean
  created_at: string
}

export interface Page<T> {
  items: T[]
  total: number
  limit: number
  offset: number
  next: number | null
}

export interface NewReport {
  category: ReportCategory
  lon: number
  lat: number
  description: string
  depth_class?: DepthClass
}

export interface AccessFacility {
  id: string
  name: string | null
  category: string
  lon: number
  lat: number
  travel_minutes: number
}

export interface AccessResult {
  mode: 'walk' | 'transit'
  minutes: number
  origin: { lon: number; lat: number }
  snapped: { lon: number; lat: number; distance_m: number } | null
  speed_kmh: number | null
  reachable: { nodes: number; networkKm: number; networkTotalKm: number }
  facilities: AccessFacility[]
  facilities_by_category: Record<string, number>
  population: { reason?: string } | null
  engine: Record<string, unknown>
  caveats: string[]
  sources: string[]
}

export interface ApiErrorDetail {
  code?: string
  message?: string
  requirements?: string[]
  [key: string]: unknown
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly detail: ApiErrorDetail | string | null,
  ) {
    super(
      typeof detail === 'string'
        ? detail
        : detail?.message ?? (status === 0 ? 'API non joignable.' : `Erreur API (${status}).`),
    )
    this.name = 'ApiError'
  }
}

const DEFAULT_BASE_URL = 'http://localhost:8000'
const REQUEST_TIMEOUT_MS = 20_000

export function apiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_XAMDEEK_API_URL
  return (configured && configured.length > 0 ? configured : DEFAULT_BASE_URL).replace(/\/+$/, '')
}

async function request<T>(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<T> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(`${apiBaseUrl()}${path}`, {
      method: init.method ?? 'GET',
      headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    })
    const text = await response.text()
    const payload: unknown = text.length > 0 ? JSON.parse(text) : null
    if (!response.ok) {
      const detail =
        payload && typeof payload === 'object' && 'detail' in payload
          ? (payload as { detail: ApiErrorDetail | string }).detail
          : null
      throw new ApiError(response.status, detail)
    }
    return payload as T
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(0, 'API non joignable. Démarrez le service avec pnpm backend:dev.')
  } finally {
    clearTimeout(timeout)
  }
}

export const api = {
  engines: () => request<{ engines: EngineCapability[] }>('/engines'),
  scenarios: () => request<Scenario[]>('/scenarios'),
  createScenario: (payload: { name: string; description?: string; commune_id?: string }) =>
    request<Scenario>('/scenarios', { method: 'POST', body: payload }),
  runs: (scenarioId: string) => request<Run[]>(`/scenarios/${encodeURIComponent(scenarioId)}/runs`),
  createExposureRun: (scenarioId: string, depthThresholdM: number) =>
    request<Run>(`/scenarios/${encodeURIComponent(scenarioId)}/runs`, {
      method: 'POST',
      body: { run_type: 'exposure', parameters: { depth_threshold_m: depthThresholdM } },
    }),
  compare: (a: string, b: string) =>
    request<CompareResult>(`/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`),
  reports: (limit = 8) => request<Page<CitizenReport>>(`/reports?limit=${limit}`),
  createReport: (payload: NewReport) => request<CitizenReport>('/reports', { method: 'POST', body: payload }),
  walkAccess: (lon: number, lat: number, minutes: number) =>
    request<AccessResult>(
      `/access?lon=${encodeURIComponent(lon)}&lat=${encodeURIComponent(lat)}&mode=walk&minutes=${minutes}`,
    ),
}
