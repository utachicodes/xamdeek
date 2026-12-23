// Tiny trailing-edge throttle for high-frequency map events.

export function throttle<Args extends unknown[]>(
  fn: (...args: Args) => void,
  waitMs: number,
): (...args: Args) => void {
  let last = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: Args | null = null

  return (...args: Args) => {
    const now = Date.now()
    const elapsed = now - last
    pending = args
    if (elapsed >= waitMs) {
      last = now
      fn(...args)
      pending = null
    } else if (!timer) {
      timer = setTimeout(() => {
        timer = null
        last = Date.now()
        if (pending) {
          fn(...pending)
          pending = null
        }
      }, waitMs - elapsed)
    }
  }
}
