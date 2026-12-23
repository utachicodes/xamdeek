// Imperative TwinEngine handle shared by sibling UI panels (search, focus).

import type { TwinEngine } from '@/reconstruction/engine/TwinEngine'

let engine: TwinEngine | null = null

export function registerTwinEngine(next: TwinEngine | null): void {
  engine = next
}

export function getTwinEngine(): TwinEngine | null {
  return engine
}
