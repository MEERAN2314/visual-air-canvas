import { dist, type Vec } from './types'

/** Drawing tools shared by the superpower effects. */
export type Ctx = CanvasRenderingContext2D

export const TAU = Math.PI * 2
export const rand = (a: number, b: number) => a + Math.random() * (b - a)
export const clamp01 = (n: number) => Math.max(0, Math.min(1, n))
export const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 3
/** Overshoots a little, then settles: makes things feel like they snap into place. */
export const spring = (t: number) => 1 - 2 ** (-9 * clamp01(t)) * Math.cos(clamp01(t) * 10)
export const unit = (a: Vec, b: Vec): Vec => {
  const d = dist(a, b) || 1
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d }
}
export const polar = (c: Vec, a: number, r: number): Vec => ({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r })
/** The same "random" 0..1 for the same number, for shapes that must not change between frames. */
export const fixed = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** Soft round glows, drawn once per colour and stamped. Much cheaper than canvas shadows. */
const stamps = new Map<string, HTMLCanvasElement>()
function stamp(color: string) {
  let g = stamps.get(color)
  if (!g) {
    g = document.createElement('canvas')
    g.width = g.height = 128
    const c = g.getContext('2d')!
    const grad = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, color)
    grad.addColorStop(0.35, `${color}88`)
    grad.addColorStop(1, `${color}00`)
    c.fillStyle = grad
    c.fillRect(0, 0, 128, 128)
    stamps.set(color, g)
  }
  return g
}

export function glow(ctx: Ctx, color: string, x: number, y: number, r: number, alpha = 1) {
  if (r <= 0 || alpha <= 0.003) return
  ctx.globalAlpha = clamp01(alpha)
  ctx.drawImage(stamp(color), x - r, y - r, r * 2, r * 2)
  ctx.globalAlpha = 1
}

/** A glow stretched along a direction: flame tongues, light streaks, lens flares. */
export function streak(ctx: Ctx, color: string, x: number, y: number, long: number, wide: number, angle: number, alpha = 1) {
  if (long <= 0 || wide <= 0 || alpha <= 0.003) return
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.globalAlpha = clamp01(alpha)
  ctx.drawImage(stamp(color), -long, -wide, long * 2, wide * 2)
  ctx.restore()
}

/** A line with a wide halo and a hot core. */
export function beam(ctx: Ctx, color: string, width: number, alpha: number, shape: () => void, core = '#ffffff') {
  if (alpha <= 0.003 || width <= 0) return
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const [w, a, c] of [[7, 0.07, color], [3.6, 0.18, color], [1.9, 0.45, color], [0.9, 0.95, core]] as const) {
    ctx.strokeStyle = c
    ctx.lineWidth = width * w
    ctx.globalAlpha = clamp01(alpha * a)
    ctx.beginPath()
    shape()
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

export const follow = (ctx: Ctx, pts: Vec[]) => pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x, p.y))

/** Jagged path between two points: repeatedly pushes midpoints sideways. */
export function bolt(a: Vec, b: Vec, rough = 0.16): Vec[] {
  let pts = [a, b]
  let push = dist(a, b) * rough
  while (push > 3) {
    pts = pts.flatMap((p, i) => {
      const q = pts[i + 1]
      if (!q) return [p]
      const n = unit(p, q)
      const o = rand(-push, push)
      return [p, { x: (p.x + q.x) / 2 - n.y * o, y: (p.y + q.y) / 2 + n.x * o }]
    })
    push *= 0.52
  }
  return pts
}

// ---- Particles ----

type Kind = 'fire' | 'ember' | 'spark' | 'shard' | 'snow' | 'pull'
type Spark = {
  kind: Kind; x: number; y: number; vx: number; vy: number
  born: number; life: number; size: number; color: string; spin: number
}
const MAX = 1200
const FLAME = ['#ffe08a', '#ffb02e', '#ff7a14', '#ea3f10', '#8a1c0c']
const DRAG: Record<Kind, number> = { fire: 1.3, ember: 0.7, spark: 2.2, shard: 1.7, snow: 0.8, pull: 0 }
const WEIGHT: Record<Kind, number> = { fire: -120, ember: -90, spark: 320, shard: 160, snow: 60, pull: 0 }

export class Sparks {
  private list: Spark[] = []
  constructor(private calm: boolean) {}
  get busy() {
    return this.list.length > 20
  }

  add(kind: Kind, at: Vec, v: Vec, now: number, life: number, size: number, color = '') {
    if (this.list.length >= MAX) this.list.shift()
    this.list.push({ kind, x: at.x, y: at.y, vx: v.x, vy: v.y, born: now, life, size, color, spin: rand(0, TAU) })
  }

  /** How many to add this frame for a steady rate per second, whatever the frame rate. */
  count(perSecond: number, dt: number) {
    const n = perSecond * dt * (this.calm ? 0.5 : 1)
    return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0)
  }

  /** Throws sparks out in every direction. */
  burst(at: Vec, n: number, slow: number, fast: number, now: number, colors: string[], size = 12) {
    for (let i = this.calm ? n / 2 : n; i > 0; i--) {
      const a = rand(0, TAU)
      const v = rand(slow, fast)
      this.add('spark', at, { x: Math.cos(a) * v, y: Math.sin(a) * v }, now, rand(350, 1000), rand(size * 0.35, size), colors[Math.floor(rand(0, colors.length))])
    }
  }

  paint(ctx: Ctx, now: number, dt: number) {
    this.list = this.list.filter((s) => now - s.born < s.life)
    for (const s of this.list) {
      const t = clamp01((now - s.born) / s.life)
      const keep = 1 - Math.min(dt * DRAG[s.kind], 1)
      s.vx *= keep
      s.vy = s.vy * keep + WEIGHT[s.kind] * dt
      s.x += s.vx * dt
      s.y += s.vy * dt
      if (s.kind === 'fire') {
        // Tongues: stretched the way they move, licking from side to side.
        const x = s.x + Math.sin(now / 95 + s.spin) * s.size * 0.22 * (0.3 + t)
        const color = FLAME[Math.min(FLAME.length - 1, Math.floor(t * FLAME.length))]
        const wide = s.size * (1 - t * 0.7)
        streak(ctx, color, x, s.y, wide * 1.8, wide * 0.72, Math.atan2(s.vy, s.vx), Math.min(t * 7, 1) * (1 - t) * 0.42)
      } else if (s.kind === 'ember') {
        const x = s.x + Math.sin(now / 160 + s.spin) * 9
        const blink = 0.6 + 0.4 * Math.sin(now / 60 + s.spin * 3)
        glow(ctx, '#ff8a1f', x, s.y, s.size * 2.2, (1 - t) * 0.6 * blink)
        glow(ctx, '#ffe08a', x, s.y, s.size * 0.8, (1 - t) * blink)
      } else if (s.kind === 'shard') {
        const a = s.spin + t * 4
        ctx.globalAlpha = (1 - t) * 0.85
        ctx.fillStyle = s.color
        ctx.beginPath()
        follow(ctx, [polar(s, a, s.size), polar(s, a + 1.8, s.size * 0.35), polar(s, a + Math.PI, s.size * 0.7), polar(s, a - 1.8, s.size * 0.35)])
        ctx.fill()
        // One face catches the light as it turns.
        ctx.globalAlpha = (1 - t) * Math.max(0, Math.sin(a * 2))
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        follow(ctx, [polar(s, a, s.size), polar(s, a + 1.8, s.size * 0.35), polar(s, a + Math.PI, s.size * 0.7)])
        ctx.fill()
        ctx.globalAlpha = 1
      } else if (s.kind === 'snow') {
        const x = s.x + Math.sin(now / 300 + s.spin) * 14
        ctx.globalAlpha = Math.min(t * 5, 1) * (1 - t)
        ctx.strokeStyle = s.color
        ctx.lineWidth = 1.4
        ctx.beginPath()
        for (let i = 0; i < 3; i++) {
          const a = s.spin + now / 900 + (i * Math.PI) / 3
          ctx.moveTo(x - Math.cos(a) * s.size, s.y - Math.sin(a) * s.size)
          ctx.lineTo(x + Math.cos(a) * s.size, s.y + Math.sin(a) * s.size)
        }
        ctx.stroke()
        ctx.globalAlpha = 1
      } else {
        const speed = Math.hypot(s.vx, s.vy)
        const long = Math.max(s.size, speed * 0.028)
        streak(ctx, s.color, s.x, s.y, long, s.size * 0.55, Math.atan2(s.vy, s.vx), 1 - t)
        glow(ctx, '#ffffff', s.x, s.y, s.size * 0.5, (1 - t) * 0.8)
      }
    }
  }
}
