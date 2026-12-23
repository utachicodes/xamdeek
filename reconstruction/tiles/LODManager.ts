// Level-of-detail policy.
//
// Honest status: LOD 1 (footprint + height massing) plus declared roof shapes
// (pyramid/gable) is generated in this version. LOD 2 (building parts,
// facade detail) and LOD 3 (photogrammetry) are declared so the architecture
// can accept them, but nothing pretends to produce them.
// See docs/LIMITATIONS.md.

export type LodLevel = 1 | 2 | 3

export const IMPLEMENTED_LOD: readonly LodLevel[] = [1]

export interface LodPolicy {
  /** Distance in metres from the camera focus to the tile. */
  levelForDistance(distanceM: number): LodLevel
}

export class LODManager implements LodPolicy {
  levelForDistance(_distanceM: number): LodLevel {
    // Detail levels beyond LOD1 are not generated yet; always request LOD1.
    return 1
  }

  isImplemented(level: LodLevel): boolean {
    return IMPLEMENTED_LOD.includes(level)
  }

  status(level: LodLevel): 'implemented' | 'planned' {
    return this.isImplemented(level) ? 'implemented' : 'planned'
  }
}
