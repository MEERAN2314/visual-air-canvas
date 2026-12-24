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

/** Cuts a stroke into short lit tube pieces that can be sorted against every other stroke. */
function tube(ctx: Ctx, s: Stroke, haze: Rgb | null, out: { depth: number; draw: () => void }[]) {
  const pts = s.points
  let along = 0
  for (let i = 0; i < Math.max(pts.length - 1, 1); i += CHUNK) {
    // One segment of overlap hides the seams between pieces.
    const piece = pts.slice(Math.max(i - 1, 0), i + CHUNK + 1)
    const mid = piece[piece.length >> 1]
    for (let j = 1; j < piece.length; j++) along += Math.hypot(piece[j].x - piece[j - 1].x, piece[j].y - piece[j - 1].y)
    let color = s.brush === 'rainbow' ? hue((along * 0.6) % 360) : rgb(s.color)
    // Far things fade towards the board, which reads as distance.
    if (haze) color = mix(color, haze, Math.max(0, Math.min(0.55, mid.z / 900)))
    const width = Math.max(s.size * (mid.w ?? 1), 0.6)
    // Light comes from the top left. Shift highlights sideways only: a shift along the line
    // would leave a dark sliver at the end of every piece.
    const a = piece[0]
    const b = piece[piece.length - 1]
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const n = { x: (a.y - b.y) / len, y: (b.x - a.x) / len }
    const lit = -(n.x + n.y)
    const first = i === 0
    const last = i + CHUNK >= pts.length - 1
    out.push({
      depth: mid.z,
      draw: () => {
        ctx.lineJoin = 'round'
        const layers: [Rgb, number, number][] = [
          [mix(color, [0, 0, 0], 0.32), 1, 0],
          [color, 0.74, 0.07],
          [mix(color, [255, 255, 255], 0.5), 0.24, 0.17],
        ]
        for (const [c, k, shift] of layers) {
          ctx.strokeStyle = ctx.fillStyle = css(c)
          ctx.lineWidth = width * k
          ctx.lineCap = pts.length === 1 ? 'round' : 'butt'
          const [dx, dy] = [n.x * lit * width * shift, n.y * lit * width * shift]
          path(ctx, piece, dx, dy)
          for (const end of [first && piece[0], last && piece[piece.length - 1]]) {
            if (!end) continue
            ctx.beginPath()
            ctx.arc(end.x + dx, end.y + dy, (width * k) / 2, 0, 7)
            ctx.fill()
          }
        }
      },
    })
  }
}

/** Paints a 3D drawing: floor shadows first, then everything from far to near. */
export function paint3d(ctx: Ctx, items: Item[], v: View, board: string | null, shadows = true) {
  ctx.save()
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(0,0,0,.13)'
  for (const it of items) {
    if (it.kind !== 'stroke' || !shadows) continue
    const flat = it.points.map((p) => project({ x: p.x, y: FLOOR, z: p.z }, v))
    ctx.lineWidth = Math.max(1, it.size * flat[flat.length >> 1].w)
    path(ctx, flat)
  }
  const haze = board ? rgb(board) : null
  const queue: { depth: number; draw: () => void }[] = []
  for (const it of items) {
    const { item, depth } = see(it, v)
    if (item.kind === 'stroke' && (item.brush === 'pen' || item.brush === 'rainbow')) tube(ctx, item, haze, queue)
    // See-through and glowing brushes are drawn whole: overlapping pieces would look blotchy.
    else queue.push({ depth, draw: () => drawItem(ctx, item) })
  }
  queue.sort((a, b) => b.depth - a.depth).forEach((q) => q.draw())
  ctx.restore()
}

export function drawFloor(ctx: Ctx, v: View, dark: boolean) {
  ctx.save()
  ctx.strokeStyle = dark ? 'rgba(255,255,255,.22)' : 'rgba(22,24,29,.16)'
  ctx.lineWidth = 1
  const seg = (a: Vec3, b: Vec3) => path(ctx, [project(a, v), project(b, v)])
  const c = STAGE_W / 2
  for (let i = -5; i <= 5; i++) {
    seg({ x: c + i * 100, y: FLOOR, z: -500 }, { x: c + i * 100, y: FLOOR, z: 500 })
    seg({ x: c - 500, y: FLOOR, z: i * 100 }, { x: c + 500, y: FLOOR, z: i * 100 })
  }
  ctx.restore()
}

/** Shows where the pen is in space: a line down to its spot on the floor, and a near–far gauge. */
export function drawDepthCue(ctx: Ctx, at: Vec, depth: number, world: Vec3, v: View) {
  const foot = project({ ...world, y: FLOOR }, v)
  ctx.save()
  ctx.setLineDash([3, 6])
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(36,87,245,.7)'
  path(ctx, [at, foot])
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.ellipse(foot.x, foot.y, 14 * foot.w, 6 * foot.w, 0, 0, 7)
  ctx.stroke()

  const x = at.x > STAGE_W - 200 ? at.x - 70 : at.x + 56
  const h = 84
  const y = Math.max(20, Math.min(STAGE_H - h - 20, at.y - h / 2))
  ctx.fillStyle = 'rgba(22,24,29,.82)'
  ctx.beginPath()
  ctx.roundRect(x - 10, y - 20, 54, h + 40, 10)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.font = '600 13px "Instrument Sans Variable", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('Far', x + 17, y - 5)
  ctx.fillText('Near', x + 17, y + h + 14)
  ctx.fillStyle = 'rgba(255,255,255,.35)'
  ctx.fillRect(x + 15, y + 2, 4, h - 4)
  ctx.fillStyle = '#ffd21f'
  ctx.beginPath()
  ctx.arc(x + 17, y + h / 2 - (depth / 400) * (h / 2 - 6), 7, 0, 7)
  ctx.fill()
  ctx.restore()
}
