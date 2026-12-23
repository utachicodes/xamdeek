// Explicit vertical-reference handling.
//
// Rule: never silently mix heights from different vertical datums. If a
// conversion needs a geoid undulation we do not have, we refuse instead of
// guessing. See docs/COORDINATES.md.

export type VerticalDatumKind = 'orthometric' | 'ellipsoidal' | 'unknown'

export interface VerticalReference {
  kind: VerticalDatumKind
  /** Human-readable datum name, e.g. "EGM96", "WGS84 ellipsoid". */
  name: string
  /** Geoid model used, when known. */
  geoidModel?: string
  /** Geoid undulation N in metres (h_ellipsoidal = H_orthometric + N). */
  undulationM?: number
}

export const UNKNOWN_VERTICAL: VerticalReference = { kind: 'unknown', name: 'non documenté' }

export class VerticalDatumError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'VerticalDatumError'
  }
}

/**
 * Convert a height between vertical references.
 * Same kind -> identity. Different kind -> requires an undulation value.
 */
export function convertHeight(value: number, from: VerticalReference, to: VerticalReference): number {
  if (from.kind === to.kind) return value
  if (from.kind === 'unknown' || to.kind === 'unknown') {
    throw new VerticalDatumError(
      `Conversion verticale impossible: référence inconnue (${from.name} -> ${to.name}).`,
    )
  }
  if (from.undulationM === undefined || to.undulationM === undefined) {
    throw new VerticalDatumError(
      `Conversion verticale impossible sans ondulation du géoïde (${from.name} -> ${to.name}).`,
    )
  }
  // Normalise to ellipsoidal height, then to the target.
  const ellipsoidal = from.kind === 'orthometric' ? value + from.undulationM : value
  return to.kind === 'orthometric' ? ellipsoidal - to.undulationM : ellipsoidal
}

export function describeVerticalReference(reference: VerticalReference): string {
  if (reference.kind === 'unknown') return `Vertical: ${reference.name}`
  const undulation =
    reference.undulationM === undefined ? 'ondulation inconnue' : `N=${reference.undulationM.toFixed(2)} m`
  return `Vertical: ${reference.name} (${reference.kind}, ${undulation})`
}
