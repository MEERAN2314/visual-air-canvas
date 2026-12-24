import { dist, newId, type Box, type Item, type Point, type Stroke, type TextItem, type Vec } from './types'

/** Rough glyph width; good enough for selection boxes and hit tests. */
export const textBox = (t: TextItem): { w: number; h: number } => ({
  w: Math.max(...t.text.split('\n').map((l) => l.length), 1) * t.size * 0.55,
  h: t.text.split('\n').length * t.size * 1.2,
})

const corners = (t: TextItem): Vec[] => {
  const { w, h } = textBox(t)
  const c = Math.cos(t.rotation)
  const s = Math.sin(t.rotation)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const px = (i * w) / 2
    const py = (j * h) / 2
    return { x: t.x + px * c - py * s, y: t.y + px * s + py * c }
  })
}

export function bounds(items: Item[]): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const it of items) {
    const pad = it.kind === 'stroke' ? it.size / 2 : 0
    for (const p of it.kind === 'stroke' ? it.points : corners(it)) {
      x0 = Math.min(x0, p.x - pad)
      y0 = Math.min(y0, p.y - pad)
      x1 = Math.max(x1, p.x + pad)
      y1 = Math.max(y1, p.y + pad)
    }
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export const inBox = (p: Vec, b: Box, pad = 0) =>
  p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad

export function distToSegment(p: Vec, a: Vec, b: Vec) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

/** Topmost item within reach of the point, if any. */
export function hitTest(items: Item[], p: Vec, reach = 18): Item | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]
    if (it.kind === 'text') {
      const { w, h } = textBox(it)
      const c = Math.cos(-it.rotation)
      const s = Math.sin(-it.rotation)
      const dx = p.x - it.x
      const dy = p.y - it.y
      if (Math.abs(dx * c - dy * s) < w / 2 + 6 && Math.abs(dx * s + dy * c) < h / 2 + 6) return it
      continue
    }
    const r = it.size / 2 + reach
    const pts = it.points
    if (pts.length === 1 ? dist(p, pts[0]) < r : pts.some((q, j) => j > 0 && distToSegment(p, pts[j - 1], q) < r))
      return it
  }
  return null
}

export type Similarity = { scale: number; angle: number; from: Vec; to: Vec }

/** Scale and rotate around `from`, then move `from` to `to`. */
export function transformItem(it: Item, { scale, angle, from, to }: Similarity): Item {
  const c = Math.cos(angle) * scale
  const s = Math.sin(angle) * scale
  const map = (p: Vec) => ({
    x: to.x + (p.x - from.x) * c - (p.y - from.y) * s,
    y: to.y + (p.x - from.x) * s + (p.y - from.y) * c,
  })
  return it.kind === 'text'
    ? { ...it, ...map(it), size: it.size * scale, rotation: it.rotation + angle }
    : { ...it, size: it.size * scale, points: it.points.map((p) => ({ ...p, ...map(p), z: p.z * scale })) }
}

/** The move + scale + rotate that carries finger pair a1,b1 onto a2,b2. */
export function twoPointSimilarity(a1: Vec, b1: Vec, a2: Vec, b2: Vec): Similarity {
  const mid = (a: Vec, b: Vec) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const ang = (a: Vec, b: Vec) => Math.atan2(b.y - a.y, b.x - a.x)
  return {
    scale: Math.max(0.1, Math.min(10, dist(a2, b2) / Math.max(dist(a1, b1), 1))),
    angle: ang(a2, b2) - ang(a1, b1),
    from: mid(a1, b1),
    to: mid(a2, b2),
  }
}

/** Evens out small jumps in position and depth, keeping both ends in place. */
export function smooth(points: Point[], passes = 4): Point[] {
  let out = points
  for (let n = 0; n < passes; n++) {
    out = out.map((p, i) => {
      const [a, b] = [out[i - 1], out[i + 1]]
      if (!a || !b) return p
      const mean = (u: number, v: number, w: number) => (u + v * 2 + w) / 4
      return { ...p, x: mean(a.x, p.x, b.x), y: mean(a.y, p.y, b.y), z: mean(a.z, p.z, b.z) }
    })
  }
  return out
}

/** Adds points so no gap is longer than `step`; lets the eraser cut long straight edges. */
export function densify(points: Point[], step = 8): Point[] {
  const out: Point[] = []
  points.forEach((p, i) => {
    const a = points[i - 1]
    if (a) {
      const k = Math.ceil(Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) / step)
      for (let j = 1; j < k; j++) {
        const f = j / k
        const mix = (u: number, v: number) => u + (v - u) * f
        out.push({ x: mix(a.x, p.x), y: mix(a.y, p.y), z: mix(a.z, p.z), t: mix(a.t, p.t) })
      }
    }
    out.push(p)
  })
  return out
}

/**
 * Rubs out everything within r of the segment a→b, splitting strokes where it cuts them.
 * `see` maps a point to where it appears on screen, for erasing in a turned 3D view.
 */
export function eraseAlong(items: Item[], a: Vec, b: Vec, r: number, see: (p: Point) => Vec = (p) => p): Item[] {
  let changed = false
  const out = items.flatMap((it): Item[] => {
    if (it.kind === 'text') {
      const at = { ...it, ...see({ x: it.x, y: it.y, z: 0, t: 0 }) }
      if (!hitTest([at], b, r)) return [it]
      changed = true
      return []
    }
    const gone = (p: Point) => distToSegment(see(p), a, b) < r + it.size / 2
    const pts = densify(it.points)
    if (!pts.some(gone)) return [it]
    changed = true
    const pieces: Stroke[] = []
    let run: Point[] = []
    const flush = () => {
      if (run.length > 1) {
        const t0 = run[0].t
        pieces.push({ ...it, id: newId(), points: run.map((p) => ({ ...p, t: p.t - t0 })) })
      }
      run = []
    }
    for (const p of pts) gone(p) ? flush() : run.push(p)
    flush()
    return pieces
  })
  return changed ? out : items
}
