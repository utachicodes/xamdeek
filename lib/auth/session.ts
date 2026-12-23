// Demo-only session gate.
//
// This is NOT authentication: there is no identity service, no password
// hashing and no server check. It keeps the demo workspace behind a simple
// entry screen and is replaced by a real auth provider before any deployment
// that handles personal data.

export interface Session {
  email: string
  name: string
  method: 'demo' | 'password'
  createdAt: string
}

const STORAGE_KEY = 'xamdeek.session.v1'

export const DEMO_CREDENTIALS = {
  email: 'demo@xamdeek.sn',
  password: 'xamdeek',
} as const

export function readSession(): Session | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Session>
    if (typeof parsed.email !== 'string' || typeof parsed.createdAt !== 'string') return null
    return {
      email: parsed.email,
      name: typeof parsed.name === 'string' ? parsed.name : parsed.email,
      method: parsed.method === 'demo' ? 'demo' : 'password',
      createdAt: parsed.createdAt,
    }
  } catch {
    return null
  }
}

export function saveSession(session: Session): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
}

export function clearSession(): void {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(STORAGE_KEY)
}

export function demoSession(): Session {
  return {
    email: DEMO_CREDENTIALS.email,
    name: 'Démonstration',
    method: 'demo',
    createdAt: new Date().toISOString(),
  }
}
