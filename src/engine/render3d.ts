import { drawItem } from './render'
import { STAGE_H, STAGE_W, type Item, type Point, type Stroke, type Vec } from './types'
import { project, type Vec3, type View } from './view'

type Ctx = CanvasRenderingContext2D
export const FLOOR = STAGE_H - 60
const CHUNK = 6 // segments shaded and depth-sorted together

type Rgb = [number, number, number]
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const mix = (a: Rgb, b: Rgb, f: number) => a.map((v, i) => v + (b[i] - v) * f) as Rgb
const css = (c: Rgb) => `rgb(${c.map(Math.round).join(' ')})`
function hue(h: number): Rgb {
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return 255 * (0.55 - 0.42 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return [f(0), f(8), f(4)]
}

/** The item as it appears on screen, plus its average distance. */
function see(it: Item, v: View): { item: Item; depth: number } {
  if (it.kind === 'text') {
    const q = project({ x: it.x, y: it.y, z: 0 }, v)
    return { item: { ...it, x: q.x, y: q.y, size: it.size * q.w }, depth: q.depth }
  }
  let depth = 0
  const points = it.points.map((p): Point => {
    const q = project(p, v)
    depth += q.depth / it.points.length
    return { x: q.x, y: q.y, z: q.depth, t: p.t, w: q.w }
  })
  return { item: { ...it, points }, depth }
}
export const seeItems = (items: Item[], v: View) => items.map((i) => see(i, v).item)
export const depthOf = (it: Item, v: View) => see(it, v).depth

function path(ctx: Ctx, p: Vec[], dx = 0, dy = 0) {
  ctx.beginPath()
  ctx.moveTo(p[0].x + dx, p[0].y + dy)
  for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x + dx, p[i].y + dy)
  if (p.length === 1) ctx.lineTo(p[0].x + dx + 0.01, p[0].y + dy)
  ctx.stroke()
}
