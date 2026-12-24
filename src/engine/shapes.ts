import { densify, distToSegment } from './geometry'
import { dist, type Point, type Vec } from './types'

export type ShapeName = 'line' | 'circle' | 'ellipse' | 'triangle' | 'rectangle'
export type Shape = { name: ShapeName; points: Point[] }

const pathLength = (p: Vec[]) => p.reduce((s, q, i) => (i ? s + dist(p[i - 1], q) : 0), 0)

function resample(pts: Vec[], n: number): Vec[] {
  const step = pathLength(pts) / (n - 1)
  const out = [pts[0]]
  let carry = 0
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1]
    let d = dist(a, pts[i])
    while (d > 0 && carry + d >= step) {
      const f = (step - carry) / d
      a = { x: a.x + (pts[i].x - a.x) * f, y: a.y + (pts[i].y - a.y) * f }
      out.push(a)
      d = dist(a, pts[i])
      carry = 0
    }
    carry += d
  }
  while (out.length < n) out.push(pts[pts.length - 1])
  return out.slice(0, n)
}

/** Ramer–Douglas–Peucker simplification. */
function simplify(pts: Vec[], eps: number): Vec[] {
  let far = 0
  let max = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = distToSegment(pts[i], pts[0], pts[pts.length - 1])
    if (d > max) [max, far] = [d, i]
  }
  if (max <= eps) return [pts[0], pts[pts.length - 1]]
  return [...simplify(pts.slice(0, far + 1), eps).slice(0, -1), ...simplify(pts.slice(far), eps)]
}

/** Corners of a closed loop. Starts from the point farthest out, which is always a corner. */
function polygonCorners(loop: Vec[], c: Vec, eps: number): Vec[] {
  let s = 0
  loop.forEach((p, i) => dist(p, c) > dist(loop[s], c) && (s = i))
  const turned = [...loop.slice(s), ...loop.slice(0, s), loop[s]]
  let out = simplify(turned, eps).slice(0, -1)
  // Merge corners that landed almost on top of each other, and drop nearly straight ones.
  out = out.filter((p, i) => i === 0 || dist(p, out[i - 1]) > eps * 2.5)
  return out.filter((p, i) => {
    const a = out[(i + out.length - 1) % out.length]
    const b = out[(i + 1) % out.length]
    const turn = Math.atan2(b.y - p.y, b.x - p.x) - Math.atan2(p.y - a.y, p.x - a.x)
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.4
  })
}

const meanError = (pts: Vec[], poly: Vec[]) =>
  pts.reduce(
    (s, p) => s + Math.min(...poly.map((a, i) => distToSegment(p, a, poly[(i + 1) % poly.length]))),
    0,
  ) / pts.length

/** Box that fits the loop at the given angle. */
function rectAt(pts: Vec[], angle: number): Vec[] {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const u = pts.map((p) => p.x * c + p.y * s).sort((a, b) => a - b)
  const v = pts.map((p) => -p.x * s + p.y * c).sort((a, b) => a - b)
  // Percentiles rather than extremes, so one wobble doesn't inflate the box.
  const q = (a: number[], f: number) => a[Math.round((a.length - 1) * f)]
  let [u0, u1, v0, v1] = [q(u, 0.08), q(u, 0.92), q(v, 0.08), q(v, 0.92)]
  const [w, h] = [u1 - u0, v1 - v0]
  if (Math.min(w, h) / Math.max(w, h) > 0.88) {
    const side = (w + h) / 2
    const [cu, cv] = [(u0 + u1) / 2, (v0 + v1) / 2]
    ;[u0, u1, v0, v1] = [cu - side / 2, cu + side / 2, cv - side / 2, cv + side / 2]
  }
  return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([a, b]) => ({ x: a * c - b * s, y: a * s + b * c }))
}

const snapAngle = (a: number) => {
  const q = Math.PI / 2
  const near = Math.round(a / q) * q
  return Math.abs(a - near) < 0.14 ? near : a
}

/** Recognises a rough shape and returns a clean one, or null if it's just a scribble. */
export function recognizeShape(raw: Point[]): Shape | null {
  const len = pathLength(raw)
  if (raw.length < 4 || len < 60) return null
  const total = raw[raw.length - 1].t
  const finish = (name: ShapeName, outline: Vec[]): Shape => {
    const pts = densify(outline.map((p) => ({ ...p, z: 0, t: 0 })))
    return { name, points: pts.map((p, i) => ({ ...p, t: (total * i) / Math.max(pts.length - 1, 1) })) }
  }

  const a = raw[0]
  const b = raw[raw.length - 1]
  const gap = dist(a, b)
  if (gap / len > 0.93 && raw.every((p) => distToSegment(p, a, b) < gap * 0.07)) {
    const angle = Math.atan2(b.y - a.y, b.x - a.x)
    const snapped = snapAngle(angle)
    if (snapped === angle) return finish('line', [a, b])
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    const dx = (Math.cos(snapped) * gap) / 2
    const dy = (Math.sin(snapped) * gap) / 2
    return finish('line', [{ x: m.x - dx, y: m.y - dy }, { x: m.x + dx, y: m.y + dy }])
  }
  if (gap / len > 0.16) return null

  const loop = resample([...raw, a], 97).slice(0, 96)
  const c = {
    x: loop.reduce((s, p) => s + p.x, 0) / loop.length,
    y: loop.reduce((s, p) => s + p.y, 0) / loop.length,
  }
  const radius = loop.reduce((s, p) => s + dist(p, c), 0) / loop.length

  // Ellipse from the second moments: for points spread along an ellipse, variance ≈ axis²/2.
  let xx = 0, yy = 0, xy = 0
  for (const p of loop) {
    xx += (p.x - c.x) ** 2 / loop.length
    yy += (p.y - c.y) ** 2 / loop.length
    xy += ((p.x - c.x) * (p.y - c.y)) / loop.length
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2
  const spread = Math.hypot(xx - yy, 2 * xy)
  let rx = Math.sqrt(xx + yy + spread)
  let ry = Math.sqrt(Math.max(xx + yy - spread, 1))
  const round = ry / rx > 0.82
  if (round) rx = ry = (rx + ry) / 2
  const tilt = round ? 0 : snapAngle(angle)
  const ellipse = Array.from({ length: 73 }, (_, i) => {
    const th = (i / 72) * Math.PI * 2
    const ex = Math.cos(th) * rx
    const ey = Math.sin(th) * ry
    return { x: c.x + ex * Math.cos(tilt) - ey * Math.sin(tilt), y: c.y + ex * Math.sin(tilt) + ey * Math.cos(tilt) }
  })

  const options: { name: ShapeName; outline: Vec[]; err: number }[] = [
    { name: round ? 'circle' : 'ellipse', outline: ellipse, err: meanError(loop, ellipse) },
  ]
  const k = polygonCorners(loop, c, radius * 0.2)
  if (k.length === 3) options.push({ name: 'triangle', outline: [...k, k[0]], err: meanError(loop, k) })
  if (k.length === 4) {
    const e = k.map((p, i) => ({ p, q: k[(i + 1) % 4] })).sort((m, n) => dist(n.p, n.q) - dist(m.p, m.q))[0]
    const r = rectAt(loop, snapAngle(Math.atan2(e.q.y - e.p.y, e.q.x - e.p.x)))
    options.push({ name: 'rectangle', outline: [...r, r[0]], err: meanError(loop, r) })
  }
  const best = options.sort((m, n) => m.err - n.err)[0]
  return best.err < radius * 0.09 ? finish(best.name, best.outline) : null
}
