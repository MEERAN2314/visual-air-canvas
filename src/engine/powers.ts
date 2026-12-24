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
  private frostLines = growFrost()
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

  // ---- Reading hands ----

  /** Feed new camera results. `null` means that hand is busy, for example pressing a button. */
  see(found: (Landmark[] | null)[], now: number) {
    this.hands.forEach((h, i) => {
      const l = found[i]
      if (!l) return
      const fresh = now - h.seen > LOST_MS || !h.points.length
      const gap = Math.max((now - h.seen) / 1000, 0.01)
      if (fresh) {
        h.reader = new PoseReader()
        h.loadedAt = -1e9
      }
      h.seen = now
      const old = h.points
      const pts = l.map(toStage)
      // Light smoothing: effects are big and glowing, so they need calm more than precision.
      h.points = fresh ? pts : pts.map((p, j) => ({ x: old[j].x + (p.x - old[j].x) * 0.65, y: old[j].y + (p.y - old[j].y) * 0.65 }))
      const p = h.points
      const palm = { x: (p[0].x + p[5].x + p[9].x + p[17].x) / 4, y: (p[0].y + p[5].y + p[9].y + p[17].y) / 4 }
      h.speed = fresh ? { x: 0, y: 0 } : { x: (palm.x - h.palm.x) / gap, y: (palm.y - h.palm.y) / gap }
      h.palm = palm
      h.size = Math.max(dist(p[0], p[9]), dist(p[5], p[17]) * 1.2, 40)
      h.turn = Math.max(0.4, Math.min(1, dist(p[5], p[17]) / (0.62 * h.size)))
      h.aim = unit(p[0], p[9])
      this.change(h, h.reader.read(l), now)
      if (h.pose === 'claws' && !fresh && Math.hypot(h.speed.x, h.speed.y) > 900) {
        this.shaker.kick(h.speed.x * 0.12, h.speed.y * 0.12, Math.sign(h.speed.x) * 0.12)
        for (const tip of [8, 12, 16]) {
          const reach = this.bladeLength(h, now)
          const at = (q: Vec[]) => ({ x: q[tip].x + h.aim.x * reach * 0.8, y: q[tip].y + h.aim.y * reach * 0.8 })
          this.slashes.push({ a: at(old), b: at(p), born: now })
        }
      }
      this.watchFlick(h, l, now)
    })
  }

  private change(h: Hand, pose: Pose, now: number) {
    if (pose === h.pose) return
    if (h.pose === 'fist') h.fistEnded = now
    else if (pose === 'fist' && now - h.fistEnded > 600) h.charge = 0
    if (pose === 'palm' && now - h.fistEnded < 600 && h.charge > 0.3) this.blast(h, now)
    if (pose === 'claws') this.sparks.burst(h.points[12], 24, 100, 600, now, ['#7dffc4'], 8)
    h.pose = pose
    h.since = now
    if (now - h.shotAt < QUIET_MS) return
    // Each power arrives with its own knock.
    if (pose === 'palm') this.shaker.kick(0, 260, 0, 0.5)
    else if (pose === 'fist') this.shaker.kick(0, -240, 0, 0.3)
    else if (pose === 'claws') this.shaker.kick(-h.aim.x * 380, -h.aim.y * 380, 0.25)
    else if (pose === 'ice') this.shaker.kick(-h.aim.x * 220, -h.aim.y * 220, 0, 0.2)
    else if (pose === 'thumb') this.shaker.kick(0, -620, 0, 1.1)
  }

  /** The finger springs off the thumb: loaded a moment ago, wide open now. */
  private watchFlick(h: Hand, l: Landmark[], now: number) {
    if (flickReady(l)) {
      if (now - h.loadedAt > 200) h.loadedFrom = now
      h.loadedAt = now
      return
    }
    const quick = now - h.loadedAt < 280 && h.loadedAt - h.loadedFrom > 60
    if (!quick || now - h.shotAt < 250 || flickGap(l) < 0.6) return
    h.shotAt = now
    h.loadedAt = -1e9
    const tip = h.points[8]
    const d = unit(h.points[5], tip)
    const a = Math.atan2(d.y, d.x)
    for (let i = 0; i < 3; i++) {
      const to = polar(tip, a + rand(-0.45, 0.45), rand(170, 460))
      // Keep holes on the picture, clear of the toolbars.
      this.shots.push({
        from: tip,
        to: { x: Math.max(60, Math.min(STAGE_W - 130, to.x)), y: Math.max(60, Math.min(STAGE_H - 170, to.y)) },
        born: now + i * 75,
      })
    }
    this.sparks.burst(tip, 26, 150, 800, now, ['#9ff3ff', '#4fd8ff'], 9)
    this.shaker.kick(-d.x * 260, -d.y * 260)
  }


  // ---- One frame ----

  /** Paints one frame and returns the powers in use. Runs for every screen refresh. */
  paint(ctx: Ctx, now: number): Power[] {
    const dt = Math.min(Math.max((now - this.last) / 1000, 0), 0.05)
    this.last = now
    const live = this.hands.filter((h) => now - h.seen < LOST_MS && h.points.length)
    for (const h of this.hands) if (!live.includes(h) && h.pose !== 'none') this.change(h, 'none', now)
    const used = new Set<Power>()
    const doing = (pose: Pose) => live.filter((h) => h.pose === pose)

    const pushing = this.updateKame(live, now, dt)
    if (pushing) used.add('kame')
    this.rings = this.rings.filter((r) => now - r.born < 1000)
    this.holes = this.holes.filter((o) => now - o.born < HOLE_MS)

    ctx.save()
    ctx.clearRect(0, 0, STAGE_W, STAGE_H)
    this.bendPicture(ctx, now)
    // Dim the picture while a power is on, so light looks like light.
    const active = live.some((h) => h.pose !== 'none') || this.sparks.busy || pushing
    this.dark += ((active ? 0.45 : 0.12) - this.dark) * Math.min(dt * 5, 1)
    ctx.fillStyle = `rgba(6,8,20,${this.dark})`
    ctx.fillRect(-40, -40, STAGE_W + 80, STAGE_H + 80)
    this.paintWebs(ctx, now)

    ctx.globalCompositeOperation = 'lighter'
    const cheer = doing('thumb')
    if (cheer.length) used.add('aura')
    this.paintAura(ctx, cheer, now, dt)
    if (pushing) this.paintKame(ctx, live, now, dt)

    // Hands busy with a Kamehameha, or that just flicked, do nothing else.
    const free = live.filter((h) => !pushing && now - h.shotAt > QUIET_MS)
    for (const h of free) {
      if (h.pose !== 'fist' && h.pose !== 'palm') h.charge = Math.max(0, h.charge - dt)
      if (h.pose === 'fist') used.add('fire'), this.paintFire(ctx, h, now, dt)
      if (h.pose === 'palm') used.add('shield'), this.paintShield(ctx, h, now, dt)
      if (h.pose === 'gun') used.add('laser'), this.paintLaser(ctx, h, now, dt)
      if (h.pose === 'ice') used.add('ice'), this.paintIce(ctx, h, now, dt)
      if (h.pose === 'claws') used.add('claws'), this.paintClaws(ctx, h, now)
      if (h.pose === 'flick') used.add('bullets'), this.paintLoaded(ctx, h, now)
      if (h.pose === 'web') {
        used.add('web')
        if (now - h.webAt > 1000) this.shootWeb(h, now)
      }
    }
    const zapping = free.filter((h) => h.pose === 'point')
    if (zapping.length) used.add('lightning'), this.paintLightning(ctx, zapping, now, dt)

    this.paintSlashes(ctx, now)
    this.sparks.paint(ctx, now, dt)
    if (this.rings.length) used.add('blast'), this.paintBlast(ctx, now)
    if (this.shots.length) used.add('bullets'), this.paintShots(ctx, now)
    ctx.globalCompositeOperation = 'source-over'

    const cold = used.has('ice')
    this.frost += ((cold ? 1 : 0) - this.frost) * Math.min(dt * (cold ? 0.8 : 1.4), 1)
    this.paintFrost(ctx)
    this.paintHoles(ctx, now)
    ctx.restore()
    this.rumble(used, free, now)
    return [...used]
  }

  /** Shock fronts push the camera picture outwards, like heat haze or glass. */
  private bendPicture(ctx: Ctx, now: number) {
    const v = this.video
    if (this.calm || !v.videoWidth) return
    const fronts = this.rings.map((r) => ({ x: r.x, y: r.y, t: (now - r.born) / 1000, reach: 420 + 520 * r.force }))
    if (this.wave) fronts.push({ ...this.kameAt, t: (now - this.wave.born) / 900, reach: 1100 })
    for (const f of fronts) {
      if (f.t <= 0 || f.t >= 1) continue
      const r = easeOut(f.t * 1.2) * f.reach
      for (const [width, zoom] of [[90, 0.035], [48, 0.07]]) {
        const k = 1 + zoom * (1 - f.t)
        ctx.save()
        ctx.beginPath()
        ctx.arc(f.x, f.y, r + width / 2, 0, TAU)
        ctx.arc(f.x, f.y, Math.max(r - width / 2, 0), 0, TAU)
        ctx.clip('evenodd')
        ctx.translate(f.x, f.y)
        ctx.scale(k, k)
        ctx.translate(-f.x, -f.y)
        drawFitted(ctx, v, v.videoWidth, v.videoHeight, { cover: true, mirror: true })
        ctx.restore()
      }
    }
  }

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

  // ---- Shield: an open palm ----

  private paintShield(ctx: Ctx, h: Hand, now: number, dt: number) {
    const age = (now - h.since) / 1000
    const R = Math.min(h.size * 1.75, 250)
    const t = now / 1000
    const w = R / 200
    const O = { x: 0, y: 0 }
    ctx.save()
    // Lies flat against the hand: leans with it and narrows as it turns.
    ctx.translate(h.palm.x, h.palm.y)
    ctx.rotate(Math.atan2(h.aim.y, h.aim.x) + Math.PI / 2)
    ctx.scale(h.turn, 1)
    glow(ctx, '#ff8a1f', 0, 0, R * 1.6 * easeOut(age * 2.5), 0.3 + 0.06 * Math.sin(t * 5))
    // Each layer waits its turn, then springs out and draws itself round.
    const layer = (delay: number, spin: number, width: number, alpha: number, shape: (r: number, k: number) => void) => {
      const k = clamp01((age - delay) * 2.2)
      if (!k) return
      ctx.save()
      ctx.rotate(t * spin + (1 - easeOut(k)) * 2.5)
      const r = R * spring(k)
      beam(ctx, '#ff9a2e', width * w, alpha * k, () => shape(r, k), '#fff1cf')
      ctx.restore()
    }
    const poly = (n: number, r: number, skip = 1, turn = 0) =>
      follow(ctx, Array.from({ length: n + 1 }, (_, i) => polar(O, turn + ((i * skip) / n) * TAU, r)))
    layer(0, 0.25, 3.2, 1, (r, k) => ctx.arc(0, 0, r, 0, TAU * easeOut(k)))
    layer(0.08, -0.25, 1.6, 0.85, (r, k) => ctx.arc(0, 0, r * 0.84, 0, TAU * easeOut(k)))
    layer(0.12, 0.35, 1.8, 0.85, (r) => { poly(4, r * 0.84); poly(4, r * 0.84, 1, TAU / 8) })
    layer(0.2, -0.6, 2, 0.9, (r, k) => ctx.arc(0, 0, r * 0.52, 0, TAU * easeOut(k)))
    layer(0.26, 0.9, 1.4, 0.8, (r) => poly(7, r * 0.52, 3))
    layer(0.34, -1.4, 1.6, 0.9, (r) => { ctx.arc(0, 0, r * 0.2, 0, TAU); poly(3, r * 0.2); poly(3, r * 0.2, 1, Math.PI) })
    // Made-up runes between the two outer rings.
    layer(0.3, 0.25, 1.5, 0.95, (r) => {
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU
        for (let j = 0; j < 3; j++) {
          const from = polar(O, a + (fixed(i * 9 + j) - 0.5) * 0.13, r * (0.87 + 0.1 * fixed(i * 5 + j * 3)))
          const to = polar(O, a + (fixed(i * 4 + j * 7) - 0.5) * 0.13, r * (0.87 + 0.1 * fixed(i * 11 + j)))
          ctx.moveTo(from.x, from.y)
          ctx.lineTo(to.x, to.y)
        }
      }
    })
    // A glint that runs around the rim.
    const glint = polar(O, t * 2.4, R * spring(age * 2.2))
    glow(ctx, '#ffd98a', glint.x, glint.y, 44 * w, 0.9)
    ctx.restore()
    for (let i = this.sparks.count(age < 0.5 ? 320 : 110, dt); i > 0; i--) {
      const a = rand(0, TAU)
      const rim = polar(h.palm, a, R * (0.7 + 0.3 * h.turn))
      const v = { x: -Math.sin(a) * 300 + rand(-70, 70), y: Math.cos(a) * 300 + rand(-70, 70) }
      this.sparks.add('spark', rim, v, now, rand(250, 750), rand(4, 9), WARM[i % 3])
    }
  }

  // ---- Lightning: one pointing finger, or both hands ----

  private paintLightning(ctx: Ctx, hands: Hand[], now: number, dt: number) {
    const tips = hands.map((h) => h.points[8])
    if (now - this.bolts.at > 60) {
      const paths: { pts: Vec[]; main: boolean }[] = []
      const ends: Vec[] = []
      const fork = (main: Vec[], angle: number, reach: number, depth: number) => {
        for (let b = 0; b < (depth ? 3 : 2); b++) {
          const from = main[Math.floor(main.length * rand(0.15, 0.85))]
          const off = angle + rand(0.3, 0.9) * (Math.random() < 0.5 ? -1 : 1)
          const far = reach * rand(0.2, 0.42)
          const pts = bolt(from, polar(from, off, far), 0.2)
          paths.push({ pts, main: false })
          if (depth) fork(pts, off, far, depth - 1)
        }
      }
      if (tips.length === 2) {
        const a = Math.atan2(tips[1].y - tips[0].y, tips[1].x - tips[0].x)
        for (let i = 0; i < 3; i++) {
          const pts = bolt(tips[0], tips[1], 0.14)
          paths.push({ pts, main: true })
          if (!i) fork(pts, a, dist(tips[0], tips[1]) * 0.6, 0)
        }
      } else {
        const d = unit(hands[0].points[6], hands[0].points[8])
        for (let i = 0; i < 2; i++) {
          const a = Math.atan2(d.y, d.x) + rand(-0.15, 0.15)
          const reach = rand(460, 700)
          const pts = bolt(tips[0], polar(tips[0], a, reach))
          paths.push({ pts, main: true })
          ends.push(pts[pts.length - 1])
          fork(pts, a, reach, 1)
        }
      }
      this.bolts = { at: now, paths, ends }
      // A sharp crack every few strikes, in a random direction.
      if (Math.random() < 0.4) this.shaker.kick(rand(-420, 420), rand(-420, 420), rand(-0.15, 0.15))
    }
    // Each strike is brightest as it lands, then thins out until the next.
    const fade = 1 - (now - this.bolts.at) / 130
    for (const p of this.bolts.paths) {
      beam(ctx, '#4f7dff', (p.main ? 3.8 : 1.6) * (0.6 + fade * 0.4), (p.main ? 1 : 0.65) * fade, () => follow(ctx, p.pts), '#eaf1ff')
    }
    for (const e of this.bolts.ends) {
      glow(ctx, '#4f7dff', e.x, e.y, 120, fade * 0.6)
      if (Math.random() < 0.3) this.sparks.burst(e, 5, 100, 500, now, ['#a9c4ff'], 8)
    }
    for (const tip of tips) {
      const throb = 1 + Math.sin(now / 38) * 0.18
      glow(ctx, '#4f7dff', tip.x, tip.y, 150 * throb, 0.8)
      glow(ctx, '#ffffff', tip.x, tip.y, 32 * throb, 1)
      streak(ctx, '#8fb0ff', tip.x, tip.y, 190 * throb, 9, 0, 0.7)
      // Small arcs crawl around the fingertip.
      for (let i = 0; i < 3; i++) {
        const a = rand(0, TAU)
        const arc = bolt(polar(tip, a, 12), polar(tip, a + rand(0.6, 1.6), rand(38, 78)), 0.25)
        beam(ctx, '#6f97ff', 1.1, 0.7, () => follow(ctx, arc))
      }
      for (let i = this.sparks.count(80, dt); i > 0; i--) {
        this.sparks.add('spark', tip, { x: rand(-480, 480), y: rand(-480, 480) }, now, rand(120, 400), rand(4, 9), '#8fb0ff')
      }
    }
  }

  // ---- Laser: finger gun, thumb out and pointer finger straight ----

  private paintLaser(ctx: Ctx, h: Hand, now: number, dt: number) {
    const tip = h.points[8]
    const d = unit(h.points[5], tip)
    const age = (now - h.since) / 1000
    // Recoil on the frame the beam breaks out.
    if (age >= 0.4 && age - dt < 0.4) this.shaker.kick(-d.x * 900, -d.y * 900, d.x * 0.2, 0.8)
    if (age < 0.4) {
      // Charging: light is drawn in before the beam fires.
      const k = age / 0.4
      glow(ctx, '#ff2d55', tip.x, tip.y, 130 * k, 0.8)
      glow(ctx, '#ffffff', tip.x, tip.y, 34 * k, 1)
      beam(ctx, '#ff4d73', 2, k, () => ctx.arc(tip.x, tip.y, 95 * (1 - k) + 8, 0, TAU))
      return
    }
    // Reach the nearest edge of the picture along the pointing direction.
    const toEdge = (p: number, v: number, max: number) => (v > 0.001 ? (max - p) / v : v < -0.001 ? -p / v : Infinity)
    const reach = Math.max(0, Math.min(toEdge(tip.x, d.x, STAGE_W), toEdge(tip.y, d.y, STAGE_H), 1600))
    const end = { x: tip.x + d.x * reach * easeOut((age - 0.4) * 7), y: tip.y + d.y * reach * easeOut((age - 0.4) * 7) }
    const hum = 1 + Math.sin(now / 22) * 0.12
    beam(ctx, '#ff2d55', 9 * hum, 1, () => follow(ctx, [tip, end]), '#fff0f3')
    // A coil of light winds around the beam.
    const n = { x: -d.y, y: d.x }
    for (const side of [0, Math.PI]) {
      const coil = Array.from({ length: Math.floor(dist(tip, end) / 9) + 2 }, (_, i) => {
        const along = Math.min(i * 9, dist(tip, end))
        const off = Math.sin(along / 34 - now / 45 + side) * 17 * Math.min(along / 80, 1)
        return { x: tip.x + d.x * along + n.x * off, y: tip.y + d.y * along + n.y * off }
      })
      beam(ctx, '#ff7a96', 1.5, 0.75, () => follow(ctx, coil))
    }
    glow(ctx, '#ff2d55', tip.x, tip.y, 120 * hum, 0.8)
    glow(ctx, '#ffffff', tip.x, tip.y, 38, 1)
    glow(ctx, '#ff2d55', end.x, end.y, 250 * hum, 0.85)
    glow(ctx, '#ffffff', end.x, end.y, 72 * hum, 1)
    streak(ctx, '#ff8aa3', end.x, end.y, 330 * hum, 14, 0, 0.7)
    for (let i = this.sparks.count(200, dt); i > 0; i--) {
      const a = Math.atan2(-d.y, -d.x) + rand(-1.3, 1.3)
      const v = rand(200, 1000)
      this.sparks.add('spark', end, { x: Math.cos(a) * v, y: Math.sin(a) * v }, now, rand(250, 750), rand(5, 13), i % 2 ? '#ff5a78' : '#ffc27a')
    }
  }

  // ---- Ice: two fingers up ----

  private paintIce(ctx: Ctx, h: Hand, now: number, dt: number) {
    const [a, b] = [h.points[8], h.points[12]]
    const from = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    const d = unit({ x: (h.points[5].x + h.points[9].x) / 2, y: (h.points[5].y + h.points[9].y) / 2 }, from)
    const angle = Math.atan2(d.y, d.x)
    const puff = 1 + Math.sin(now / 120) * 0.1
    for (let i = 1; i <= 4; i++) {
      const m = polar(from, angle, i * 95)
      streak(ctx, '#5fc8f5', m.x, m.y, 150 * puff, 34 + i * 26, angle, 0.26 - i * 0.045)
    }
    for (const p of [a, b]) {
      glow(ctx, '#7fdcff', p.x, p.y, 95 * puff, 0.8)
      glow(ctx, '#ffffff', p.x, p.y, 22, 0.9)
      // A six-armed crystal turns on each fingertip.
      const r = 40 * spring((now - h.since) / 500)
      beam(ctx, '#7fdcff', 1.7, 0.9, () => {
        for (let i = 0; i < 6; i++) {
          const arm = now / 1300 + (i / 6) * TAU
          follow(ctx, [p, polar(p, arm, r)])
          const knot = polar(p, arm, r * 0.6)
          for (const s of [-0.8, 0.8]) follow(ctx, [knot, polar(knot, arm + s, r * 0.32)])
        }
      })
    }
    for (let i = this.sparks.count(170, dt); i > 0; i--) {
      const t = angle + rand(-0.4, 0.4)
      const v = rand(320, 1050)
      const shard = Math.random() < 0.55
      this.sparks.add(shard ? 'shard' : 'spark', from, { x: Math.cos(t) * v, y: Math.sin(t) * v }, now, rand(600, 1500), shard ? rand(8, 26) : rand(4, 10), '#bdefff')
    }
    for (let i = this.sparks.count(26, dt); i > 0; i--) {
      this.sparks.add('snow', { x: rand(0, STAGE_W), y: rand(-20, STAGE_H * 0.6) }, { x: rand(-30, 30), y: rand(30, 110) }, now, rand(1800, 3600), rand(5, 12), '#e6f8ff')
    }
  }

  private paintFrost(ctx: Ctx) {
    const f = this.frost
    if (f < 0.02) return
    const g = ctx.createRadialGradient(STAGE_W / 2, STAGE_H / 2, 320, STAGE_W / 2, STAGE_H / 2, 780)
    g.addColorStop(0, 'rgba(200,240,255,0)')
    g.addColorStop(1, `rgba(214,244,255,${0.7 * f})`)
    ctx.fillStyle = g
    ctx.fillRect(-40, -40, STAGE_W + 80, STAGE_H + 80)
    // Ice ferns creep in from the edges.
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#f2fbff'
    for (const [width, main] of [[2.6, true], [1.2, false]] as const) {
      ctx.globalAlpha = Math.min(f * 1.4, 0.85)
      ctx.lineWidth = width
      ctx.beginPath()
      for (const s of this.frostLines) {
        if (s.main !== main || s.at > f) continue
        const k = clamp01((f - s.at) * 14)
        ctx.moveTo(s.a.x, s.a.y)
        ctx.lineTo(s.a.x + (s.b.x - s.a.x) * k, s.a.y + (s.b.y - s.a.y) * k)
      }
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  // ---- Web: index and little finger up ----

  private shootWeb(h: Hand, now: number) {
    h.webAt = now
    const to = {
      x: Math.max(120, Math.min(STAGE_W - 120, h.palm.x + h.aim.x * 720)),
      y: Math.max(110, Math.min(STAGE_H - 110, h.palm.y + h.aim.y * 720)),
    }
    this.webs.push({ from: h.points[0], to, born: now, seed: Math.random(), landed: false })
    this.shaker.kick(-h.aim.x * 420, -h.aim.y * 420)
    if (this.webs.length > 6) this.webs.shift()
  }

  private paintWebs(ctx: Ctx, now: number) {
    this.webs = this.webs.filter((w) => now - w.born < 4800)
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const w of this.webs) {
      const age = now - w.born
      const fly = easeOut(age / 190)
      const fade = clamp01((4800 - age) / 900)
      // The strand lets go soon after it lands; the web stays on the screen a while.
      const strand = clamp01((1100 - age) / 350)
      const n = unit(w.from, w.to)
      const tip = { x: w.from.x + (w.to.x - w.from.x) * fly, y: w.from.y + (w.to.y - w.from.y) * fly }
      ctx.strokeStyle = '#f4f7ff'
      // Threads whip about, twisting around each other, and go taut when they land.
      const slack = 26 * Math.exp(-age / 260) + 3
      for (let i = 0; i < 6 && strand; i++) {
        const pts = Array.from({ length: 25 }, (_, j) => {
          const k = j / 24
          const off = Math.sin(k * 15 + age / 45 + i * 1.05) * slack * Math.sin(k * Math.PI)
          return { x: w.from.x + (tip.x - w.from.x) * k - n.y * off, y: w.from.y + (tip.y - w.from.y) * k + n.x * off }
        })
        ctx.globalAlpha = strand * (i ? 0.6 : 1)
        ctx.lineWidth = i ? 1.6 : 3.6
        ctx.beginPath()
        follow(ctx, pts)
        ctx.stroke()
      }
      if (fly < 1) {
        // The flying glob opens up as it nears the glass.
        ctx.fillStyle = '#ffffff'
        ctx.globalAlpha = 1
        ctx.beginPath()
        ctx.arc(tip.x, tip.y, 5 + fly * 16, 0, TAU)
        ctx.fill()
        continue
      }
      if (!w.landed) {
        w.landed = true
        this.shaker.kick(n.x * 700, n.y * 700, n.x * 0.15, 0.7)
      }
      const R = 165 * spring((age - 190) / 700)
      const spokes = 13
      const at = (i: number, k: number) => {
        const s = i % spokes
        const a = w.seed * TAU + (s / spokes) * TAU + (fixed(s + w.seed * 50) - 0.5) * 0.2
        // Hangs a little lower as it lets go.
        const sag = (1 - fade) * 40 * k
        const p = polar(w.to, a, R * (0.76 + 0.3 * fixed(s * 3 + w.seed * 70)) * k)
        return { x: p.x, y: p.y + sag }
      }
      ctx.globalAlpha = fade * 0.95
      ctx.lineWidth = 2.6
      ctx.beginPath()
      for (let i = 0; i < spokes; i++) follow(ctx, [w.to, at(i, 1.06)])
      ctx.stroke()
      ctx.lineWidth = 1.7
      ctx.beginPath()
      for (const k of [0.16, 0.32, 0.5, 0.69, 0.9]) {
        for (let i = 0; i < spokes; i++) {
          const [p, q] = [at(i, k), at(i + 1, k)]
          ctx.moveTo(p.x, p.y)
          ctx.quadraticCurveTo(w.to.x + ((p.x + q.x) / 2 - w.to.x) * 0.8, w.to.y + ((p.y + q.y) / 2 - w.to.y) * 0.8, q.x, q.y)
        }
      }
      ctx.stroke()
      // Dew on the crossings.
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      for (let i = 0; i < spokes; i++) {
        const p = at(i, [0.32, 0.5, 0.69, 0.9][i % 4])
        ctx.moveTo(p.x + 3, p.y)
        ctx.arc(p.x, p.y, 3, 0, TAU)
      }
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // ---- Claws: three fingers up ----

  private bladeLength(h: Hand, now: number) {
    return h.size * 1.9 * spring((now - h.since) / 450)
  }

  private paintClaws(ctx: Ctx, h: Hand, now: number) {
    const long = this.bladeLength(h, now)
    const wide = h.size * 0.075
    ;[[5, 8], [9, 12], [13, 16]].forEach(([base, tip], i) => {
      const p = h.points[tip]
      const d = unit(h.points[base], p)
      const n = { x: -d.y, y: d.x }
      const curve = (i - 1) * long * 0.05
      const end = { x: p.x + d.x * long + n.x * curve, y: p.y + d.y * long + n.y * curve }
      const mid = { x: p.x + d.x * long * 0.5 + n.x * curve * 0.2, y: p.y + d.y * long * 0.5 + n.y * curve * 0.2 }
      const blade = (k: number) => {
        ctx.beginPath()
        ctx.moveTo(p.x - n.x * wide * k, p.y - n.y * wide * k)
        ctx.quadraticCurveTo(mid.x - n.x * wide * k, mid.y - n.y * wide * k, end.x, end.y)
        ctx.quadraticCurveTo(mid.x + n.x * wide * k, mid.y + n.y * wide * k, p.x + n.x * wide * k, p.y + n.y * wide * k)
        ctx.closePath()
        ctx.fill()
      }
      for (const [k, alpha, color] of [[3, 0.12, '#1fe08a'], [1.8, 0.3, '#1fe08a'], [1, 0.75, '#8dffcf'], [0.4, 1, '#ffffff']] as const) {
        ctx.globalAlpha = alpha
        ctx.fillStyle = color
        blade(k)
      }
      ctx.globalAlpha = 1
      // A gleam slides up each blade in turn.
      const g = ((now / 1100 + i * 0.16) % 1.6) / 1
      if (g < 1) glow(ctx, '#eafff5', p.x + d.x * long * g, p.y + d.y * long * g, 26 * (1 - g * 0.5), 0.9)
      glow(ctx, '#1fe08a', p.x, p.y, h.size * 0.45, 0.6)
    })
  }

  /** Glowing cuts left behind by a fast swipe. */
  private paintSlashes(ctx: Ctx, now: number) {
    this.slashes = this.slashes.filter((s) => now - s.born < 650)
    for (const s of this.slashes) {
      const k = 1 - (now - s.born) / 650
      beam(ctx, '#1fe08a', 6 * k + 0.4, k, () => follow(ctx, [s.a, s.b]), '#eafff5')
    }
  }

  // ---- Hero aura: thumbs up ----

  private paintAura(ctx: Ctx, hands: Hand[], now: number, dt: number) {
    this.aura += ((hands.length ? 1 : 0) - this.aura) * Math.min(dt * (hands.length ? 2.4 : 4), 1)
    if (hands[0]) this.auraAt = hands[0].points[4]
    const k = this.aura
    if (k < 0.02) return
    const c = this.auraAt
    ctx.save()
    ctx.translate(c.x, c.y)
    ctx.rotate(now / 5200)
    this.rays(ctx, { x: 0, y: 0 }, '#ffc21f', 26, 1000 * k, 0.24 * k, 5)
    ctx.restore()
    glow(ctx, '#ffb81f', c.x, c.y, 330 * k * (1 + Math.sin(now / 140) * 0.06), 0.6)
    glow(ctx, '#fff4c9', c.x, c.y, 58 * k, 1)
    streak(ctx, '#ffe9a3', c.x, c.y, 380 * k, 11, 0, 0.8 * k)
    for (let i = 0; i < 3; i++) {
      const t = (now / 1500 + i / 3) % 1
      beam(ctx, '#ffc21f', 4 * (1 - t) + 0.5, (1 - t) * k, () => ctx.arc(c.x, c.y, easeOut(t) * 430, 0, TAU))
    }
    // Curtains of light climb the whole picture.
    for (let i = 0; i < 38; i++) {
      const x = ((i + 0.5) / 38) * STAGE_W + Math.sin(now / 700 + i) * 14
      const t = (now / (900 + fixed(i) * 900) + fixed(i * 3)) % 1
      streak(ctx, i % 3 ? '#ffb81f' : '#fff0b8', x, STAGE_H * (1.1 - t * 1.15), 150 + 130 * fixed(i * 7), 4 + 9 * fixed(i * 2), Math.PI / 2, Math.sin(t * Math.PI) * 0.5 * k)
    }
    if (hands.length) {
      for (let i = this.sparks.count(45, dt); i > 0; i--) {
        this.sparks.add('ember', { x: rand(0, STAGE_W), y: STAGE_H + 10 }, { x: rand(-30, 30), y: rand(-520, -220) }, now, rand(1100, 2300), rand(3, 8))
      }
    }
  }

  // ---- Shake that lasts as long as the power does ----

  private rumble(used: Set<Power>, hands: Hand[], now: number) {
    const s = this.shaker
    if (used.has('fire')) s.rumble(0.6 + 3 * Math.max(0, ...hands.filter((h) => h.pose === 'fist').map((h) => h.charge)), 9)
    if (used.has('laser') && hands.some((h) => h.pose === 'gun' && now - h.since > 400)) s.rumble(3.2, 26)
    if (used.has('ice')) s.rumble(1.3, 15, 1, 0.15) // a shiver
    if (used.has('aura')) s.rumble(4.5 * this.aura, 7, 0.25, 1) // the ground trembling upwards
    if (this.wave && !this.wave.ended) s.rumble(13, 17)
    else if (used.has('kame')) s.rumble(0.8 + 6 * this.kame, 8 + 9 * this.kame)
  }

  // ---- Kamehameha: hands together to charge, then push ----

  /** Returns whether the hands are taken up by a Kamehameha. */
  private updateKame(live: Hand[], now: number, dt: number): boolean {
    const two = live.length === 2 ? live : null
    const size = two ? (two[0].size + two[1].size) / 2 : this.kameSize
    const gap = two ? dist(two[0].palm, two[1].palm) : Infinity
    const mid = two ? { x: (two[0].palm.x + two[1].palm.x) / 2, y: (two[0].palm.y + two[1].palm.y) / 2 } : this.kameAt
    const glide = (a: Vec, k: number) => ({ x: a.x + (mid.x - a.x) * Math.min(k, 1), y: a.y + (mid.y - a.y) * Math.min(k, 1) })

    if (this.wave) {
      const age = now - this.wave.born
      this.kameAt = glide(this.kameAt, dt * 14)
      const held = two && gap < size * 3
      if (!this.wave.ended && age > 1100 && (!held || age > 3600)) this.wave.ended = now
      if (this.wave.ended && now - this.wave.ended > 450) {
        this.wave = null
        this.kame = 0
        this.kameCool = now + 900
      }
      return true
    }
    const cupped =
      two !== null && now > this.kameCool && gap < size * 1.7 &&
      two.every((h) => h.pose === 'palm' || h.pose === 'none' || h.pose === 'fist') && !two.every((h) => h.pose === 'fist')
    if (!cupped) {
      // Cupped hands hide each other, so tracking often drops one. Hold the charge for a moment.
      if (now - this.kameSeen < 500 && this.kame > 0.1) return true
      this.kame = 0
      return false
    }
    if (!this.kame) {
      this.kameAt = this.kameFrom = mid
      this.kameSize = size
    }
    this.kameSeen = now
    this.kame = Math.min(1, this.kame + dt / 1.6)
    if (this.kame < 1) this.kameFull = now
    const pushed = { x: mid.x - this.kameFrom.x, y: mid.y - this.kameFrom.y }
    const far = Math.hypot(pushed.x, pushed.y)
    const thrust = size > this.kameSize * 1.25 || far > this.kameSize * 0.9
    const opened = now - this.kameFull > 350 && two.every((h) => h.pose === 'palm')
    this.kameAt = glide(this.kameAt, dt * 16)
    if (this.kame > 0.5 && (thrust || opened)) {
      const dir = far > this.kameSize * 0.7 ? { x: pushed.x / far, y: pushed.y / far } : null
      this.wave = { born: now, ended: 0, dir }
      this.kameAt = mid
      this.sparks.burst(mid, 200, 300, 2200, now, ['#ffffff', '#8fe3ff', '#3fa9ff'], 17)
      this.shaker.kick(dir ? -dir.x * 1500 : 0, dir ? -dir.y * 1500 : 700, rand(-0.5, 0.5), 3.4)
    } else {
      // Slow drifting while charging isn't a push.
      const k = this.kame < 0.5 ? dt * 6 : dt * 0.8
      this.kameFrom = glide(this.kameFrom, k)
      this.kameSize += (size - this.kameSize) * Math.min(k, 1)
    }
    return true
  }

  private paintKame(ctx: Ctx, hands: Hand[], now: number, dt: number) {
    const c = this.kameAt
    const w = this.wave
    const k = this.kame
    const power = w ? (w.ended ? clamp01(1 - (now - w.ended) / 450) : 1) : k
    const throb = 1 + Math.sin(now / (70 - 30 * k)) * (0.04 + 0.05 * k)
    const R = Math.min(this.kameSize, 220) * (w ? 0.75 : 0.18 + 0.5 * k) * power ** 0.4 * throb
    if (w) this.paintWave(ctx, w, power, now, dt)

    glow(ctx, '#1f6bff', c.x, c.y, R * 4.2, 0.65 * power)
    glow(ctx, '#45c4ff', c.x, c.y, R * 2.2, 0.85 * power)
    this.rays(ctx, c, '#6fd0ff', 20, R * (2 + 3.5 * k), 0.5 * k * power, Math.floor(now / 80))
    for (let i = 0; i < 7; i++) {
      const m = polar(c, now / (210 + i * 40) + i * 2.4, R * 0.5 * Math.abs(Math.sin(now / 400 + i * 1.7)))
      glow(ctx, i % 2 ? '#45c4ff' : '#a8ecff', m.x, m.y, R * 0.7, 0.4 * power)
    }
    glow(ctx, '#ffffff', c.x, c.y, R * 1.05, power)
    streak(ctx, '#c8f0ff', c.x, c.y, R * 5, 8 + 10 * k, 0, 0.7 * power)
    for (let i = 0; i < Math.round(k * 5); i++) {
      const a = rand(0, TAU)
      const arc = bolt(polar(c, a, R * 0.8), polar(c, a + rand(-0.7, 0.7), R * rand(1.5, 2.7)), 0.24)
      beam(ctx, '#4fb4ff', 1.6, 0.8 * power, () => follow(ctx, arc))
    }
    for (const h of hands) glow(ctx, '#45a8ff', h.palm.x, h.palm.y, h.size * 1.2, 0.35 * power)
    if (w) return
    for (let i = 0; i < 3; i++) {
      const t = 1 - ((now / 900 + i / 3) % 1)
      beam(ctx, '#45c4ff', 2.2, (1 - t) * k * 0.8, () => ctx.arc(c.x, c.y, R + t * 330, 0, TAU))
    }
    for (let i = this.sparks.count(80 + 240 * k, dt); i > 0; i--) {
      const a = rand(0, TAU)
      const r = R + rand(150, 420)
      const life = rand(300, 650)
      const v = (-r / life) * 1000
      this.sparks.add('pull', polar(c, a, r), { x: Math.cos(a) * v, y: Math.sin(a) * v }, now, life, rand(5, 12), '#8fe3ff')
    }
  }

  private paintWave(ctx: Ctx, w: Wave, power: number, now: number, dt: number) {
    const c = this.kameAt
    const age = (now - w.born) / 1000
    const hum = 1 + Math.sin(now / 24) * 0.08
    if (!w.dir) {
      // Straight at the camera: the light swells and rings rush outwards past the viewer.
      const open = easeOut(age * 2.4)
      glow(ctx, '#1f6bff', c.x, c.y, (300 + 900 * open) * hum, 0.8 * power)
      glow(ctx, '#45c4ff', c.x, c.y, (160 + 520 * open) * hum, 0.75 * power)
      glow(ctx, '#ffffff', c.x, c.y, (90 + (this.calm ? 90 : 240) * open) * hum, 0.95 * power)
      this.rays(ctx, c, '#a8ecff', 40, 500 + 900 * open, 0.55 * power, Math.floor(now / 60))
      for (let i = 0; i < 6; i++) {
        const t = (now / 620 + i / 6) % 1
        beam(ctx, '#8fe3ff', 3 + 15 * t, (1 - t) * 0.8 * power * open, () => ctx.arc(c.x, c.y, 60 + t * t * 950, 0, TAU))
      }
      for (let i = this.sparks.count(240, dt); i > 0; i--) {
        const a = rand(0, TAU)
        const v = rand(700, 2000)
        this.sparks.add('spark', polar(c, a, 70), { x: Math.cos(a) * v, y: Math.sin(a) * v }, now, rand(300, 700), rand(7, 17), '#9fe6ff')
      }
      return
    }
    const d = w.dir
    const n = { x: -d.y, y: d.x }
    const long = 1700 * easeOut(age * 3)
    const at = (along: number, off = 0) => ({ x: c.x + d.x * along + n.x * off, y: c.y + d.y * along + n.y * off })
    // Rippling edges, wider the farther it travels.
    const half = (along: number, k: number) =>
      (44 + along * 0.075 + Math.sin(along / 42 - now / 38) * 7 + Math.sin(along / 17 - now / 21) * 4) * k * power * hum * Math.min(1, 0.45 + along / 160)
    for (const [k, alpha, color] of [[2.6, 0.16, '#1f6bff'], [1.75, 0.3, '#2f8bff'], [1.15, 0.6, '#6fd0ff'], [0.68, 0.95, '#ffffff']] as const) {
      const steps = Array.from({ length: Math.ceil(long / 24) + 1 }, (_, i) => Math.min(i * 24, long))
      ctx.globalAlpha = alpha * power
      ctx.fillStyle = color
      ctx.beginPath()
      follow(ctx, [...steps.map((s) => at(s, half(s, k))), ...steps.reverse().map((s) => at(s, -half(s, k)))])
      ctx.closePath()
      ctx.fill()
    }
    ctx.globalAlpha = 1
    const head = at(long)
    glow(ctx, '#6fd0ff', head.x, head.y, 420 * power, 0.9)
    // Rings slide along the beam, and lightning crawls over it.
    const angle = Math.atan2(d.y, d.x)
    for (let i = 0; i < 5; i++) {
      const along = ((now / 480 + i / 5) % 1) * long
      const p = at(along)
      beam(ctx, '#8fe3ff', 3, 0.7 * power, () => ctx.ellipse(p.x, p.y, 16 + along * 0.03, Math.max(half(along, 2), 1), angle, 0, TAU))
    }
    for (let i = 0; i < 3; i++) {
      const s = rand(0, Math.max(long - 260, 1))
      const side = Math.random() < 0.5 ? -1 : 1
      const arc = bolt(at(s, half(s, 1.2) * side), at(s + rand(140, 260), half(s, 1.8) * side), 0.22)
      beam(ctx, '#4fb4ff', 1.8, 0.85 * power, () => follow(ctx, arc))
    }
    for (let i = this.sparks.count(280, dt); i > 0; i--) {
      const s = rand(0, long)
      const v = rand(600, 1700)
      const out = rand(-260, 260)
      this.sparks.add('spark', at(s, rand(-60, 60)), { x: d.x * v + n.x * out, y: d.y * v + n.y * out }, now, rand(250, 650), rand(6, 14), '#9fe6ff')
    }
  }

  // ---- Bullets: flick the pointer finger off the thumb ----

  /** Loaded: energy gathers where finger and thumb touch. */
  private paintLoaded(ctx: Ctx, h: Hand, now: number) {
    const p = { x: (h.points[4].x + h.points[8].x) / 2, y: (h.points[4].y + h.points[8].y) / 2 }
    const k = easeOut((now - h.since) / 500)
    const throb = 1 + Math.sin(now / 55) * 0.15
    glow(ctx, '#19b9ff', p.x, p.y, 95 * k * throb, 0.9)
    glow(ctx, '#ffffff', p.x, p.y, 24 * k * throb, 1)
    for (let i = 0; i < 3; i++) {
      const dot = polar(p, now / 130 + (i / 3) * TAU, 36 * k)
      glow(ctx, '#9ff3ff', dot.x, dot.y, 13, 1)
    }
  }

  private paintShots(ctx: Ctx, now: number) {
    this.shots = this.shots.filter((s) => {
      const t = (now - s.born) / 190
      if (t < 0) return true
      if (t >= 1) {
        this.hit(s, now)
        return false
      }
      // Grows as it nears the glass.
      const p = { x: s.from.x + (s.to.x - s.from.x) * t, y: s.from.y + (s.to.y - s.from.y) * t }
      const a = Math.atan2(s.to.y - s.from.y, s.to.x - s.from.x)
      const r = 9 + 24 * t
      const tail = polar(p, a + Math.PI, r * 2.4)
      streak(ctx, '#19b9ff', tail.x, tail.y, r * 4.5, r * 0.8, a, 0.9)
      glow(ctx, '#19b9ff', p.x, p.y, r * 3, 0.9)
      glow(ctx, '#ffffff', p.x, p.y, r, 1)
      return true
    })
  }

  /** A bullet reaches the glass: punch a hole and crack it. */
  private hit(s: Shot, now: number) {
    const r = rand(13, 21)
    const n = Math.floor(rand(9, 14))
    const cracks = Array.from({ length: n }, (_, i) => {
      let a = (i / n) * TAU + rand(-0.2, 0.2)
      let p = polar({ x: 0, y: 0 }, a, r * 0.9)
      const pts = [p]
      const steps = Math.floor(rand(3, 6))
      const step = (r * rand(2, 6.5)) / steps
      for (let j = 0; j < steps; j++) {
        a += rand(-0.32, 0.32)
        p = polar(p, a, step)
        pts.push(p)
      }
      return pts
    })
    this.holes.push({ ...s.to, r, born: now, seed: rand(0, 1000), cracks })
    if (this.holes.length > 24) this.holes.shift()
    this.sparks.burst(s.to, 26, 150, 950, now, ['#ffffff', '#6fe0ff'], 9)
    for (let i = 0; i < 12; i++) {
      const a = rand(0, TAU)
      const v = rand(120, 620)
      this.sparks.add('shard', s.to, { x: Math.cos(a) * v, y: Math.sin(a) * v - 120 }, now, rand(500, 1100), rand(5, 15), '#dff6ff')
    }
    const d = unit(s.from, s.to)
    this.shaker.kick(d.x * 520, d.y * 520, rand(-0.3, 0.3), 0.9)
  }

  private paintHoles(ctx: Ctx, now: number) {
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const o of this.holes) {
      const age = now - o.born
      const show = clamp01((HOLE_MS - age) / 1500)
      const k = easeOut(age / 170)
      ctx.save()
      ctx.translate(o.x, o.y)
      // Bruised glass around the hole.
      const haze = ctx.createRadialGradient(0, 0, o.r * 0.6, 0, 0, o.r * 3)
      haze.addColorStop(0, 'rgba(235,246,255,.5)')
      haze.addColorStop(1, 'rgba(235,246,255,0)')
      ctx.globalAlpha = show
      ctx.fillStyle = haze
      ctx.beginPath()
      ctx.arc(0, 0, o.r * 3, 0, TAU)
      ctx.fill()

      const web = () => {
        ctx.beginPath()
        for (const c of o.cracks) follow(ctx, c.map((p) => ({ x: p.x * k, y: p.y * k })))
        // Short links between neighbouring cracks make the broken rings.
        o.cracks.forEach((c, i) => {
          const next = o.cracks[(i + 1) % o.cracks.length]
          for (const ring of [1, 2]) {
            if (fixed(o.seed + i * 3 + ring) < 0.3 || !c[ring] || !next[ring]) continue
            follow(ctx, [{ x: c[ring].x * k, y: c[ring].y * k }, { x: next[ring].x * k, y: next[ring].y * k }])
          }
        })
        ctx.stroke()
      }
      // Dark line with a bright one beside it: the edge of the crack catching light.
      ctx.globalAlpha = show * 0.6
      ctx.strokeStyle = '#05070c'
      ctx.lineWidth = 2.4
      ctx.save()
      ctx.translate(1.2, 1.4)
      web()
      ctx.restore()
      ctx.globalAlpha = show * 0.95
      ctx.strokeStyle = '#f4fbff'
      ctx.lineWidth = 1.2
      web()

      const rim = (scale: number, salt: number) => {
        ctx.beginPath()
        follow(ctx, Array.from({ length: 13 }, (_, i) =>
          polar({ x: 0, y: 0 }, (i / 13) * TAU, o.r * scale * (0.78 + 0.4 * fixed(o.seed + i + salt)))))
        ctx.closePath()
      }
      ctx.globalAlpha = show
      ctx.fillStyle = '#e4f3fb'
      rim(1.28, 0)
      ctx.fill()
      ctx.fillStyle = '#9db4c2'
      rim(1.1, 40)
      ctx.fill()
      const deep = ctx.createRadialGradient(o.r * 0.2, o.r * 0.25, 0, 0, 0, o.r)
      deep.addColorStop(0, '#000000')
      deep.addColorStop(1, '#0b0f16')
      ctx.fillStyle = deep
      rim(0.92, 80)
      ctx.fill()
      ctx.restore()
      // Still hot from the hit.
      const heat = 1 - age / 1100
      if (heat > 0) {
        ctx.globalCompositeOperation = 'lighter'
        glow(ctx, '#19b9ff', o.x, o.y, o.r * 6 * heat + 10, heat * 0.9)
        ctx.globalCompositeOperation = 'source-over'
      }
    }
    ctx.globalAlpha = 1
  }
}

/** Fern-like ice cracks growing in from the edges. `at` is how frosty it must be before each appears. */
function growFrost() {
  const out: { a: Vec; b: Vec; at: number; main: boolean }[] = []
  const grow = (from: Vec, angle: number, long: number, at: number, depth: number) => {
    let p = from
    const steps = depth === 2 ? 9 : 4
    for (let i = 0; i < steps; i++) {
      angle += rand(-0.16, 0.16)
      const q = polar(p, angle, long / steps)
      const when = at + (i / steps) * (depth === 2 ? 0.6 : 0.16)
      out.push({ a: p, b: q, at: when, main: depth === 2 })
      if (depth) for (const side of [-1, 1]) grow(q, angle + side * rand(0.7, 1), long * (0.34 - i * 0.026), when + 0.04, depth - 1)
      p = q
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + rand(-0.12, 0.12)
    // Start on the picture's edge, heading for the middle.
    const k = Math.min(STAGE_W / 2 / Math.abs(Math.cos(a) || 1e-6), STAGE_H / 2 / Math.abs(Math.sin(a) || 1e-6))
    grow(polar({ x: STAGE_W / 2, y: STAGE_H / 2 }, a, k + 8), a + Math.PI + rand(-0.3, 0.3), rand(130, 260), rand(0.05, 0.25), 2)
  }
  return out
}
