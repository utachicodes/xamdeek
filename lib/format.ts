// Display formatting shared by the workspace panels.

const number = new Intl.NumberFormat('fr-FR')

export function formatNumber(value: number): string {
  return number.format(value)
}

export function formatMeters(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'non renseigné'
  return `${value.toFixed(digits).replace('.', ',')} m`
}

export function formatPercent(value: number): string {
  return `${Math.round(value * 100)} %`
}

export function formatDate(value?: string | null): string {
  if (!value) return 'non renseigné'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(date)
}

export function bboxSizeKm([w, s, e, n]: [number, number, number, number]): { width: number; height: number; areaKm2: number } {
  const midLat = (s + n) / 2
  const width = (e - w) * 111.32 * Math.cos((midLat * Math.PI) / 180)
  const height = (n - s) * 111.132
  return { width, height, areaKm2: width * height }
}

export function metersPerPixel(zoom: number, lat: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom
}
