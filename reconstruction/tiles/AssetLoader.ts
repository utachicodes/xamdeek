// Fetch + cache geospatial assets. Tracks status and byte size so the UI can
// report real loading activity instead of pretending.

export type AssetKind = 'json' | 'binary'
export type AssetStatus = 'loading' | 'loaded' | 'error'

export interface AssetRecord {
  url: string
  kind: AssetKind
  status: AssetStatus
  bytes: number
  startedAt: number
  finishedAt?: number
  error?: string
}

export class AssetError extends Error {
  constructor(
    readonly url: string,
    message: string,
  ) {
    super(`Asset ${url}: ${message}`)
    this.name = 'AssetError'
  }
}

export class AssetLoader {
  private readonly cache = new Map<string, Promise<unknown>>()
  private readonly records = new Map<string, AssetRecord>()

  constructor(
    private readonly fetcher: typeof fetch = (input, init) => globalThis.fetch(input, init),
  ) {}

  private async fetchBuffer(url: string, kind: AssetKind): Promise<ArrayBuffer> {
    const record: AssetRecord = {
      url,
      kind,
      status: 'loading',
      bytes: 0,
      startedAt: Date.now(),
    }
    this.records.set(url, record)
    try {
      const response = await this.fetcher(url)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const buffer = await response.arrayBuffer()
      record.status = 'loaded'
      record.bytes = buffer.byteLength
      record.finishedAt = Date.now()
      return buffer
    } catch (error) {
      record.status = 'error'
      record.error = error instanceof Error ? error.message : String(error)
      record.finishedAt = Date.now()
      throw new AssetError(url, record.error)
    }
  }

  private load<T>(url: string, kind: AssetKind, parse: (buffer: ArrayBuffer) => T): Promise<T> {
    const key = `${kind}:${url}`
    const cached = this.cache.get(key)
    if (cached) return cached as Promise<T>
    const promise = this.fetchBuffer(url, kind).then(parse)
    this.cache.set(key, promise)
    promise.catch(() => this.cache.delete(key))
    return promise
  }

  loadJson<T>(url: string): Promise<T> {
    return this.load(url, 'json', (buffer) => JSON.parse(new TextDecoder().decode(buffer)) as T)
  }

  loadBinary(url: string): Promise<ArrayBuffer> {
    return this.load(url, 'binary', (buffer) => buffer)
  }

  getRecords(): AssetRecord[] {
    return [...this.records.values()]
  }

  get totalBytes(): number {
    let total = 0
    for (const record of this.records.values()) total += record.bytes
    return total
  }

  clear(): void {
    this.cache.clear()
    this.records.clear()
  }
}
