// Small polygon helpers shared by the 3D builders and the inspector.

export type Ring = [number, number][]

export function closeRing(ring: Ring): Ring {
  const first = ring[0]
  const last = ring[ring.length - 1]
  if (!first || !last) return ring
  if (first[0] === last[0] && first[1] === last[1]) return ring
  return [...ring, [first[0], first[1]]]
}

/** Remove consecutive duplicates (and the closing duplicate if requested). */
export function cleanRing(ring: Ring, tolerance = 1e-9): Ring {
  const out: Ring = []
  for (const point of ring) {
    const previous = out[out.length - 1]
    if (previous && Math.abs(previous[0] - point[0]) < tolerance && Math.abs(previous[1] - point[1]) < tolerance) {
      continue
    }
    out.push([point[0], point[1]])
  }
  const first = out[0]
  const last = out[out.length - 1]
  if (first && last && out.length > 1 && Math.abs(first[0] - last[0]) < tolerance && Math.abs(first[1] - last[1]) < tolerance) {
    out.pop()
  }
  return out
}

/** Signed area in coordinate units squared; positive = counter-clockwise. */
export function signedArea(ring: Ring): number {
  let area = 0
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    area += a[0] * b[1] - b[0] * a[1]
  }
  return area / 2
}

export function ringCentroid(ring: Ring): [number, number] {
  const closed = closeRing(ring)
  let twiceArea = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < closed.length - 1; i += 1) {
    const a = closed[i]!
    const b = closed[i + 1]!
    const cross = a[0] * b[1] - b[0] * a[1]
    twiceArea += cross
    cx += (a[0] + b[0]) * cross
    cy += (a[1] + b[1]) * cross
  }
  if (Math.abs(twiceArea) < 1e-12) {
    const first = closed[0] ?? [0, 0]
    return [first[0], first[1]]
  }
  return [cx / (3 * twiceArea), cy / (3 * twiceArea)]
}

export function pointInRing(point: [number, number], ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i]!
    const b = ring[j]!
    const intersects =
      a[1] > point[1] !== b[1] > point[1] &&
      point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1] || Number.EPSILON) + a[0]
    if (intersects) inside = !inside
  }
  return inside
}

export function ringBbox(ring: Ring): [number, number, number, number] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of ring) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return [minX, minY, maxX, maxY]
}

/** Midpoint by length along a polyline (WGS84 degrees). */
export function polylineMidpoint(coords: [number, number][]): [number, number] | null {
  if (coords.length === 0) return null
  if (coords.length === 1) return [coords[0]![0], coords[0]![1]]
  const lengths: number[] = []
  let total = 0
  for (let i = 1; i < coords.length; i += 1) {
    const a = coords[i - 1]!
    const b = coords[i]!
    const lat = ((a[1] + b[1]) / 2) * (Math.PI / 180)
    const dx = (b[0] - a[0]) * 111320 * Math.cos(lat)
    const dy = (b[1] - a[1]) * 111132
    const length = Math.hypot(dx, dy)
    lengths.push(length)
    total += length
  }
  if (total === 0) return [coords[0]![0], coords[0]![1]]
  let target = total / 2
  for (let i = 0; i < lengths.length; i += 1) {
    const length = lengths[i]!
    if (target <= length) {
      const a = coords[i]!
      const b = coords[i + 1]!
      const t = length === 0 ? 0 : target / length
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    }
    target -= length
  }
  const last = coords[coords.length - 1]!
  return [last[0], last[1]]
}
/**
 * Andrew's monotone chain convex hull. Input/returned points are [x, y].
 * Returned hull is counter-clockwise with no repeated endpoint.
 */
export function convexHull(points: [number, number][]): [number, number][] {
  if (points.length <= 2) return [...points]
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: [number, number][] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: [number, number][] = []
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const p = sorted[i]!
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}
