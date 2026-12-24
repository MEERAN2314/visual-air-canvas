import { beam, bolt, clamp01, easeOut, fixed, follow, glow, polar, rand, Sparks, spring, streak, TAU, unit, type Ctx } from './fx'
import { toStage, type Landmark } from './gestures'
import { flickGap, flickReady, PoseReader, type Pose, type Power } from './poses'
import { drawFitted } from './render'
import { Shaker } from './shake'
import { dist, STAGE_H, STAGE_W, type Vec } from './types'

type Hand = {
  reader: PoseReader
  pose: Pose
  since: number
  /** 0..1, builds while a fist is held. */
  charge: number
  fistEnded: number
  webAt: number
  seen: number
  points: Vec[]
  palm: Vec
  /** Wrist to knuckles, on screen. */
  size: number
  /** Width against length: below 1 when the hand is turned sideways. */
  turn: number
  aim: Vec
  /** Stage units per second. */
  speed: Vec
  /** When the pointer finger was first and last held against the thumb. */
  loadedFrom: number
  loadedAt: number
  shotAt: number
}
const newHand = (): Hand => ({
  reader: new PoseReader(), pose: 'none', since: 0, charge: 0, fistEnded: -1e9, webAt: -1e9, seen: -1e9, points: [],
  palm: { x: 0, y: 0 }, size: 0, turn: 1, aim: { x: 0, y: -1 }, speed: { x: 0, y: 0 }, loadedFrom: 0, loadedAt: -1e9, shotAt: -1e9,
})

type Ring = Vec & { born: number; force: number }
type Web = { from: Vec; to: Vec; born: number; seed: number; landed: boolean }
type Shot = { from: Vec; to: Vec; born: number }
type Hole = Vec & { r: number; born: number; seed: number; cracks: Vec[][] }
type Wave = { born: number; ended: number; /** On-screen direction, or null when pushed straight at the camera. */ dir: Vec | null }
type Slash = { a: Vec; b: Vec; born: number }

const LOST_MS = 220
const HOLE_MS = 15000
const QUIET_MS = 650 // after a flick the hand is open; don't raise a shield straight away
const WARM = ['#ffd66b', '#ff9a24', '#ff6a14']

/** Watches hands for signs and paints the matching superpowers. Knows nothing about drawing. */
export class Powers {
  private hands = [newHand(), newHand()]
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  private sparks = new Sparks(this.calm)
  private rings: Ring[] = []
  readonly shaker = new Shaker(this.calm)
  private webs: Web[] = []
  private shots: Shot[] = []
  private holes: Hole[] = []
  private slashes: Slash[] = []
  private bolts: { at: number; paths: { pts: Vec[]; main: boolean }[]; ends: Vec[] } = { at: 0, paths: [], ends: [] }
  private last = 0
  private dark = 0
  private frost = 0
  private aura = 0
  private auraAt: Vec = { x: STAGE_W / 2, y: STAGE_H / 2 }
  // Kamehameha
  private kame = 0
  private kameSeen = -1e9
  private kameFull = 0
  private kameCool = 0
  private kameAt: Vec = { x: STAGE_W / 2, y: STAGE_H / 2 }
  /** Where the hands were, and how big, while charging: a push is measured against this. */
  private kameFrom: Vec = this.kameAt
  private kameSize = 100
  private wave: Wave | null = null

  constructor(private video: HTMLVideoElement) {}

  // ---- Fire: a closed fist ----

  private paintFire(ctx: Ctx, h: Hand, now: number, dt: number) {
    h.charge = Math.min(1, h.charge + dt / 1.4)
    const heat = 0.45 + h.charge * 0.55
    const flicker = 1 + Math.sin(now / 43) * 0.07 + Math.sin(now / 71) * 0.06
    glow(ctx, '#ff5a1c', h.palm.x, h.palm.y - h.size * 0.3, h.size * 2.6 * heat * flicker, 0.38)
    glow(ctx, '#ffb02e', h.palm.x, h.palm.y, h.size * 0.9 * heat * flicker, 0.14)
    const drift = { x: -h.speed.x * 0.22, y: -h.speed.y * 0.22 } // flames trail behind a moving hand
    for (let i = this.sparks.count(250 * heat, dt); i > 0; i--) {
      const p = h.points[Math.floor(rand(0, h.points.length))]
      const at = { x: p.x + rand(-0.15, 0.15) * h.size, y: p.y + rand(-0.08, 0.16) * h.size }
      const v = { x: rand(-45, 45) + drift.x, y: rand(-3.2, -1.1) * h.size * heat + drift.y }
      this.sparks.add('fire', at, v, now, rand(380, 900), h.size * rand(0.14, 0.36) * heat)
    }
    for (let i = this.sparks.count(34 * heat, dt); i > 0; i--) {
      const at = { x: h.palm.x + rand(-0.5, 0.5) * h.size, y: h.palm.y - rand(0, 0.6) * h.size }
      this.sparks.add('ember', at, { x: rand(-130, 130) + drift.x, y: rand(-380, -140) }, now, rand(900, 2000), rand(3, 7))
    }
    if (h.charge < 1) return
    // Fully charged: ready to release a shockwave.
    const pulse = (now % 700) / 700
    beam(ctx, '#ff9a24', 3 * (1 - pulse) + 0.5, 1 - pulse, () => ctx.arc(h.palm.x, h.palm.y, h.size * (0.7 + pulse * 1.1), 0, TAU))
  }

  // ---- Shockwave: fist, then open the hand ----

  private blast(h: Hand, now: number) {
    this.rings.push({ ...h.palm, born: now, force: h.charge })
    this.sparks.burst(h.palm, 70 + h.charge * 110, 250, 1700 * h.charge, now, WARM, 15)
    for (let i = 0; i < 20; i++) {
      const a = rand(0, TAU)
      this.sparks.add('ember', h.palm, { x: Math.cos(a) * rand(100, 600), y: Math.sin(a) * rand(100, 600) }, now, rand(900, 1900), rand(4, 9))
    }
    this.shaker.kick(rand(-500, 500), 900 * h.charge, rand(-0.6, 0.6), 2.6 * h.charge)
    h.charge = 0
  }

  private paintBlast(ctx: Ctx, now: number) {
    for (const r of this.rings) {
      const t = (now - r.born) / 1000
      if (!this.calm) glow(ctx, '#ffd98a', r.x, r.y, 240 + t * 1000, (1 - t) ** 4 * 0.75 * r.force)
      this.rays(ctx, r, '#ffb35c', 22, easeOut(t * 1.4) * 760 * r.force, (1 - t) ** 2 * 0.5, r.born)
      for (const [delay, color, weight] of [[0, '#ff9a24', 11], [0.07, '#ff5a1c', 6], [0.16, '#ffd98a', 3.5]] as const) {
        const k = t - delay
        if (k <= 0) continue
        beam(ctx, color, weight * (1 - k) + 0.6, (1 - k) ** 2, () => ctx.arc(r.x, r.y, easeOut(k * 1.2) * (420 + 520 * r.force), 0, TAU))
      }
    }
  }

  /** Shafts of light around a point, uneven but steady from frame to frame. */
  private rays(ctx: Ctx, at: Vec, color: string, n: number, long: number, alpha: number, seed: number) {
    if (long < 2) return
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + fixed(i + (seed % 97)) * 0.5
      const l = long * (0.45 + 0.55 * fixed(i * 3 + (seed % 89)))
      const m = polar(at, a, l * 0.55)
      streak(ctx, color, m.x, m.y, l * 0.55, 5 + 12 * fixed(i * 7), a, alpha)
    }
  }

}
