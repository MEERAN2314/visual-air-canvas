import type { Item } from './types'

export type Timeline = { total: number; at: (ms: number) => Item[] }

/** Plays strokes back in order at `speed`, with idle time between strokes cut to a short beat. */
export function buildTimeline(items: Item[], speed = 2): Timeline {
  let clock = 0
  const slots = items.map((item) => {
    const own = item.kind === 'stroke' ? item.points[item.points.length - 1].t : 400
    const length = Math.min(Math.max(own / speed, 120), 4000)
    const slot = { item, start: clock, length }
    clock += length + 90
    return slot
  })
  return {
    total: clock,
    at: (ms) =>
      slots.flatMap(({ item, start, length }): Item[] => {
        if (ms < start) return []
        if (ms >= start + length || item.kind === 'text') return [item]
        const last = item.points[item.points.length - 1].t
        const f = (ms - start) / length
        const points = last > 0
          ? item.points.filter((p) => p.t <= last * f)
          : item.points.slice(0, Math.ceil(item.points.length * f))
        return points.length ? [{ ...item, points }] : []
      }),
  }
}
