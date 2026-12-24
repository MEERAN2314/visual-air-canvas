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
