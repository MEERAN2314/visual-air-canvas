import { get, notify, set, useStore } from '../store'
import { Doc } from './document'
import { bounds, eraseAlong, hitTest, inBox, smooth, transformItem, twoPointSimilarity } from './geometry'
import { did } from '../features/lessons'
import { GestureReader, handDistance, toStage, type HandReading } from './gestures'
import { OneEuro } from './oneEuro'
import { BOARD, drawFitted, drawItem } from './render'
import { depthOf, drawDepthCue, drawFloor, paint3d, seeItems } from './render3d'
import { Powers } from './powers'
import { buildTimeline, type Timeline } from './replay'
import { recognizeShape } from './shapes'
import { solid, type Solid } from './solids'
import { Tracker, type TrackedHand } from './tracker'
import { dist, newId, STAGE_H, STAGE_W, type Box, type Item, type Point, type Stroke, type Vec } from './types'
import { FRONT, project, unproject, type View } from './view'

const PIXELS = 1.5 // canvas resolution per stage unit
const LOST_MS = 220 // keep a stroke alive this long if tracking blinks
const DWELL_MS = 900
const PALM_RADIUS = 48
const MAX_DEPTH = 400
const HOOK_MS = 160 // how far back a release can trim the end of a line

type Action = 'draw' | 'erase' | 'select' | 'orbit'
type Session =
  | { kind: 'draw'; stroke: Stroke; start: number }
  | { kind: 'erase'; last: Vec; radius: number }
  | { kind: 'move'; from: Vec; base: Item[] }
  | { kind: 'carry'; from: Vec; depth: number; hit: number; base: Item[] } // moving things in 3D
  | { kind: 'spin'; from: Vec; centre: Vec; base: Item[] }
  | { kind: 'marquee'; from: Vec; to: Vec }
  | { kind: 'orbit'; from: Vec; view: View }
  | { kind: 'idle' } // pressed, but on a button or a finished gesture: wait for release

type Hand = {
  reader: GestureReader
  fx: OneEuro
  fy: OneEuro
  fz: OneEuro
  seen: number
  pos: Vec
  /** Metres from the camera. */
  away: number
  /** When the pinch began to open, if it has. */
  loose: number | null
  reading: HandReading | null
  landmarks: TrackedHand['landmarks']
  hover: { el: HTMLElement; since: number; done: boolean } | null
  pressed: boolean
}

const newHand = (): Hand => ({
  reader: new GestureReader(),
  // Tuned so a still finger is steady and a moving one is followed within about a frame.
  fx: new OneEuro(2.2, 0.03),
  fy: new OneEuro(2.2, 0.03),
  fz: new OneEuro(1, 12),
  seen: 0,
  pos: { x: 0, y: 0 },
  away: 0,
  loose: null,
  reading: null,
  landmarks: [],
  hover: null,
  pressed: false,
})

export type Layers = {
  stage: HTMLElement
  /** Holds the picture layers but not the buttons, so shaking never moves what you're pressing. */
  world: HTMLElement
  video: HTMLVideoElement
  back: HTMLCanvasElement
  ink: HTMLCanvasElement
  fx: HTMLCanvasElement
  top: HTMLCanvasElement
}

/**
 * Runs outside React. Every frame it reads the camera, turns hands (or the mouse) into
 * drawing actions, and repaints only the layers that changed.
 */
export class Engine {
  readonly doc = new Doc()
  view: View = FRONT
  /** Selected item ids. */
  private selection = new Set<string>()
  private session: Session | null = null
  private twoHand: { a: Vec; b: Vec; base: Item[] } | null = null
  /** The second hand holding the 3D space: pinched to turn it, or a fist to zoom. */
  private grab: { mode: 'turn' | 'zoom'; at: Vec; moved: boolean } | null = null
  /** The drawing hand has been seen, so a lone hand of the other side must be the helper. */
  private knowsMain = false
  private main = newHand()
  private other = newHand()
  private tracker: Tracker | null = null
  private stream: MediaStream | null = null
  private mouse: { pos: Vec; down: boolean } | null = null
  private mouseDepth = 0
  /** Hand distance that counts as the middle; taken from the first 3D stroke. */
  private depthRef = 0
  private last = 0
  private slide: { src: CanvasImageSource; w: number; h: number } | null = null
  private guide: ((ctx: CanvasRenderingContext2D) => void) | null = null
  private powers: Powers | null = null
  private lastShake = 0
  private replay: { line: Timeline; start: number; onEnd?: () => void; canvas?: HTMLCanvasElement } | null = null
  private inkDirty = true
  private backDirty = true
  private raf = 0
  private off: (() => void)[] = []
  private ctx: Record<'back' | 'ink' | 'fx' | 'top', CanvasRenderingContext2D>

  constructor(private el: Layers) {
    const prep = (c: HTMLCanvasElement, k = PIXELS) => {
      c.width = STAGE_W * k
      c.height = STAGE_H * k
      const ctx = c.getContext('2d')!
      ctx.scale(k, k)
      return ctx
    }
    this.ctx = { back: prep(el.back), ink: prep(el.ink), fx: prep(el.fx, 1), top: prep(el.top) }
    this.doc.onChange = () => {
      this.inkDirty = true
      this.publish()
    }
    this.listen()
    let bg = get().background
    this.off.push(
      useStore.subscribe(() => {
        if (get().background !== bg) {
          bg = get().background
          this.backDirty = this.inkDirty = true
        }
      }),
    )
    const loop = (now: number) => {
      this.frame(now)
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.stopCamera()
    this.tracker?.close()
    this.off.forEach((f) => f())
  }

  // ---- Camera ----

  async startCamera() {
    if (get().camera !== 'off') return
    set({ camera: 'loading' })
    try {
      const [stream] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        }),
        this.tracker ?? Tracker.load().then((t) => (this.tracker = t)),
      ])
      this.stream = stream
      this.el.video.srcObject = stream
      await this.el.video.play()
      set({ camera: 'on', background: get().slides ? get().background : 'webcam' })
    } catch (e) {
      this.stopCamera()
      const name = e instanceof DOMException ? e.name : ''
      notify(
        name === 'NotAllowedError'
          ? 'Camera access is blocked. Allow it from the address bar, then try again.'
          : name === 'NotFoundError'
            ? 'No camera found. You can still draw with the mouse.'
            : name === 'NotReadableError'
              ? 'Another app is using the camera. Close it, then try again.'
              : 'Hand tracking could not load. Run "npm run setup", then reload.',
      )
      console.error(e)
    }
  }

  stopCamera() {
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    this.el.video.srcObject = null
    this.main = newHand()
    this.other = newHand()
    this.endSession()
    this.twoHand = this.grab = null
    this.knowsMain = false
    if (this.powers) this.setPowers(false)
    set({ camera: 'off', hands: 0, ...(get().background === 'webcam' ? { background: 'whiteboard' } : {}) })
  }

  // ---- Commands used by the UI ----

  setSlide(slide: Engine['slide']) {
    this.slide = slide
    this.backDirty = true
  }
  /** Something painted under the ink, such as a letter to trace. */
  setGuide(guide: Engine['guide']) {
    this.guide = guide
    this.backDirty = true
  }
  set3d(on: boolean) {
    this.endSession()
    this.grab = null
    this.view = FRONT
    this.depthRef = this.mouseDepth = 0
    this.select([])
    set({ view3d: on, tool: 'draw', spin: false })
    this.inkDirty = this.backDirty = true
  }
  setPowers(on: boolean) {
    this.settle()
    this.select([])
    this.powers = on ? new Powers(this.el.video) : null
    this.ctx.fx.clearRect(0, 0, STAGE_W, STAGE_H)
    this.el.world.style.transform = ''
    set({ powers: on, activePowers: '' })
  }
  setView(view: View) {
    this.view = {
      yaw: view.yaw,
      pitch: Math.max(-1.5, Math.min(1.5, view.pitch)),
      zoom: Math.max(0.4, Math.min(3, view.zoom)),
    }
    this.inkDirty = this.backDirty = true
  }

  /** Makes the hand's current distance the middle of the depth range. */
  centreDepth() {
    this.depthRef = this.main.reading ? this.main.away : 0
    this.mouseDepth = 0
  }
  addSolid(kind: Solid) {
    this.settle()
    const { color, size, brush } = get()
    const at = unproject({ x: STAGE_W / 2, y: STAGE_H / 2 - 20 }, 0, this.view)
    const item: Stroke = { kind: 'stroke', id: newId(), color, size, brush, points: solid(kind, at) }
    this.doc.add(item)
    set({ tool: 'select' })
    this.select([item.id])
  }

  select(ids: string[]) {
    this.selection = new Set(ids)
    this.publish()
  }
  get selected() {
    return this.doc.items.filter((i) => this.selection.has(i.id))
  }
  deleteSelected() {
    this.doc.commit(this.doc.items.filter((i) => !this.selection.has(i.id)))
  }
  /** Finish whatever is in progress before the document is changed from outside. */
  settle() {
    this.endSession()
    this.twoHand = null
  }

  startReplay(speed: number, record = false) {
    this.settle()
    if (!this.doc.items.length || this.replay) return
    this.select([])
    this.replay = { line: buildTimeline(this.doc.items, speed), start: performance.now() }
    set({ replaying: true, recording: record })
    if (record) this.recordReplay()
  }
  stopReplay() {
    const r = this.replay
    this.replay = null
    this.inkDirty = true
    set({ replaying: false, recording: false })
    r?.onEnd?.()
  }

  private recordReplay() {
    const canvas = document.createElement('canvas')
    canvas.width = STAGE_W
    canvas.height = STAGE_H
    const type = ['video/mp4;codecs=avc1.42E01F', 'video/webm;codecs=vp9', 'video/webm'].find((t) =>
      MediaRecorder.isTypeSupported(t),
    )
    this.replay!.canvas = canvas
    this.paintRecording()
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 8e6 })
    const parts: Blob[] = []
    rec.ondataavailable = (e) => parts.push(e.data)
    rec.onstop = () => {
      const mp4 = type?.startsWith('video/mp4')
      download(new Blob(parts, { type: rec.mimeType }), `air-canvas-replay.${mp4 ? 'mp4' : 'webm'}`)
      notify('Replay video saved to your downloads.')
    }
    this.replay!.onEnd = () => rec.stop()
    rec.start(500)
  }

  /** The replay video never includes the camera picture. */
  private paintRecording() {
    const ctx = this.replay!.canvas!.getContext('2d')!
    const bg = get().background
    ctx.fillStyle = bg === 'whiteboard' ? BOARD.whiteboard : BOARD.blackboard
    ctx.fillRect(0, 0, STAGE_W, STAGE_H)
    if (this.slide) drawFitted(ctx, this.slide.src, this.slide.w, this.slide.h)
    ctx.drawImage(this.el.ink, 0, 0, STAGE_W, STAGE_H)
  }

  async savePng() {
    this.settle()
    this.frame(performance.now())
    const c = document.createElement('canvas')
    c.width = STAGE_W * PIXELS
    c.height = STAGE_H * PIXELS
    const ctx = c.getContext('2d')!
    ctx.scale(PIXELS, PIXELS)
    const { background, saveBackground } = get()
    if (saveBackground) {
      if (background === 'webcam') {
        const v = this.el.video
        drawFitted(ctx, v, v.videoWidth, v.videoHeight, { cover: true, mirror: true })
      }
      ctx.drawImage(this.el.back, 0, 0, STAGE_W, STAGE_H)
    }
    ctx.drawImage(this.el.ink, 0, 0, STAGE_W, STAGE_H)
    if (this.powers) ctx.drawImage(this.el.fx, 0, 0, STAGE_W, STAGE_H)
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'))
    if (!blob) return notify('The picture could not be saved. Try again.')
    download(blob, 'air-canvas.png')
    notify('Picture saved to your downloads.')
  }

  // ---- Mouse and touch ----

  private listen() {
    const { stage } = this.el
    const at = (e: PointerEvent): Vec => {
      const r = stage.getBoundingClientRect()
      return { x: ((e.clientX - r.left) / r.width) * STAGE_W, y: ((e.clientY - r.top) / r.height) * STAGE_H }
    }
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      stage.addEventListener(type, fn, opts)
      this.off.push(() => stage.removeEventListener(type, fn))
    }
    const onUi = (e: Event) => !!(e.target as HTMLElement).closest('[data-ui]')
    on('pointerdown', (e) => {
      const turn = e.button === 2 && get().view3d
      if (onUi(e) || (e.button !== 0 && !turn) || !get().started) return
      stage.setPointerCapture(e.pointerId)
      this.mouse = { pos: at(e), down: true }
      this.begin(turn ? 'orbit' : this.toolAction(), at(e), this.mouseDepth, false)
    })
    on('pointermove', (e) => {
      if (this.mouse?.down) {
        // Every intermediate position, so fast strokes stay smooth.
        const steps = e.getCoalescedEvents?.() ?? []
        for (const c of steps.length ? steps : [e]) this.move(at(c), this.mouseDepth)
        this.mouse.pos = at(e)
      } else this.mouse = onUi(e) || e.pointerType === 'touch' ? null : { pos: at(e), down: false }
    })
    const up = () => {
      if (this.mouse?.down) this.endSession()
      this.mouse = null
    }
    on('contextmenu', (e) => !onUi(e) && get().view3d && e.preventDefault())
    on('pointerup', up)
    on('pointercancel', up)
    on('pointerleave', () => !this.mouse?.down && (this.mouse = null))
    on(
      'wheel',
      (e) => {
        if (!get().view3d || onUi(e)) return
        e.preventDefault()
        // Browsers report a trackpad pinch as a wheel event with ctrlKey set.
        if (e.ctrlKey) {
          this.setView({ ...this.view, zoom: this.view.zoom * Math.exp(-e.deltaY * 0.01) })
          return did('turn')
        }
        this.mouseDepth = clampDepth(this.mouseDepth - e.deltaY * 0.5)
        if (this.mouse?.down) this.move(this.mouse.pos, this.mouseDepth)
      },
      { passive: false },
    )
  }

  // ---- Drawing actions, shared by hands and mouse ----

  private toolAction(): Action {
    const { tool, view3d } = get()
    return tool === 'orbit' && !view3d ? 'select' : tool
  }

  private begin(action: Action, p: Vec, depth: number, palm: boolean) {
    this.endSession()
    if (this.replay) return
    const s = get()
    if (action === 'draw') {
      this.select([])
      const at = s.view3d ? unproject(p, depth, this.view) : { ...p, z: 0 }
      this.session = {
        kind: 'draw',
        start: performance.now(),
        stroke: { kind: 'stroke', id: newId(), brush: s.brush, color: s.color, size: s.size, points: [{ ...at, t: 0 }] },
      }
    } else if (action === 'erase') {
      this.session = { kind: 'erase', last: p, radius: palm ? PALM_RADIUS : 12 + s.size }
      this.move(p, depth)
    } else if (action === 'orbit') {
      this.session = { kind: 'orbit', from: p, view: this.view }
    } else if (s.view3d) {
      const base = this.doc.items
      const hit = hitTest(seeItems(base, this.view), p, 24)
      if (hit && !this.selection.has(hit.id)) this.select([hit.id])
      if (!hit) this.select([])
      const own = hit && base.find((i) => i.id === hit.id)
      this.session = own ? { kind: 'carry', from: p, depth, hit: depthOf(own, this.view), base } : { kind: 'idle' }
    } else {
      const box = bounds(this.selected)
      const base = this.doc.items
      if (box && dist(p, handleOf(box)) < 30) {
        this.session = { kind: 'spin', from: p, base, centre: { x: box.x + box.w / 2, y: box.y + box.h / 2 } }
        return
      }
      const hit = hitTest(base, p)
      if (hit && !this.selection.has(hit.id)) this.select([hit.id])
      this.session =
        hit || (box && inBox(p, box)) ? { kind: 'move', from: p, base } : { kind: 'marquee', from: p, to: p }
    }
  }

  private move(p: Vec, depth: number) {
    const s = this.session
    if (!s) return
    const apply = (base: Item[], fn: (i: Item) => Item) =>
      this.doc.preview(base.map((i) => (this.selection.has(i.id) ? fn(i) : i)))
    switch (s.kind) {
      case 'draw': {
        const pts = s.stroke.points
        const last = pts[pts.length - 1]
        const at = get().view3d ? unproject(p, depth, this.view) : { ...p, z: 0 }
        if (dist(at, last) + Math.abs(at.z - last.z) > 1.5) pts.push({ ...at, t: performance.now() - s.start })
        return
      }
      case 'erase': {
        const items = this.doc.items
        const next = get().view3d
          ? eraseAlong(items, s.last, p, s.radius, (q) => project(q, this.view))
          : eraseAlong(items, s.last, p, s.radius)
        if (next !== items) this.doc.preview(next)
        s.last = p
        return
      }
      case 'move':
        return apply(s.base, (i) => transformItem(i, { scale: 1, angle: 0, from: s.from, to: p }))
      case 'carry': {
        const a = unproject(s.from, s.hit, this.view)
        const b = unproject(p, s.hit + depth - s.depth, this.view)
        return apply(s.base, (i) =>
          i.kind === 'text'
            ? { ...i, x: i.x + b.x - a.x, y: i.y + b.y - a.y }
            : { ...i, points: i.points.map((q) => ({ ...q, x: q.x + b.x - a.x, y: q.y + b.y - a.y, z: q.z + b.z - a.z })) },
        )
      }
      case 'spin': {
        const t = twoPointSimilarity(s.centre, s.from, s.centre, p)
        return apply(s.base, (i) => transformItem(i, { ...t, from: s.centre, to: s.centre }))
      }
      case 'marquee':
        s.to = p
        return
      case 'orbit':
        this.setView({ ...s.view, yaw: s.view.yaw + (p.x - s.from.x) * 0.006, pitch: s.view.pitch - (p.y - s.from.y) * 0.006 })
    }
  }

  /** `cut`: drop points drawn after this many ms, where the fingers were already letting go. */
  private endSession(cut = Infinity) {
    const s = this.session
    this.session = null
    if (!s) return
    if (s.kind === 'draw') {
      const kept = s.stroke.points.filter((p, i) => i === 0 || p.t <= cut)
      s.stroke.points = get().view3d ? smooth(kept) : kept
      if (kept.length > 5) did('draw')
      if (get().view3d && spanZ(kept, this.view) > 90) did('depth')
      const clean = get().shapes && !get().view3d ? recognizeShape(s.stroke.points) : null
      this.doc.add(clean ? { ...s.stroke, points: clean.points } : s.stroke)
    } else if (s.kind === 'marquee') {
      const box = toBox(s.from, s.to)
      this.select(
        this.doc.items
          .filter((i) => {
            const b = bounds([i])!
            return b.x < box.x + box.w && b.x + b.w > box.x && b.y < box.y + box.h && b.y + b.h > box.y
          })
          .map((i) => i.id),
      )
    } else if (s.kind === 'orbit') {
      if (s.view !== this.view) did('turn')
    } else if (s.kind === 'erase' || s.kind === 'move' || s.kind === 'spin' || s.kind === 'carry') {
      const before = this.doc.items
      const changed = s.kind === 'erase' ? this.doc.hasPreview : before !== s.base
      this.doc.commit()
      if (changed) did(s.kind === 'erase' ? 'erase' : 'move')
    }
  }

  // ---- Hands ----

  private updateHands(found: TrackedHand[], now: number) {
    const { leftHanded, sensitivity, drawWith } = get()
    let [a, b]: (TrackedHand | undefined)[] = found
    const mainSide = leftHanded ? 'Left' : 'Right'
    const pen = (h: TrackedHand) => toStage(h.landmarks[8])
    if (a && b) {
      // Never swap hands in the middle of a stroke, or when the model gives both the same side.
      const byPlace = this.session !== null || a.side === b.side
      const swap = byPlace
        ? dist(pen(b), this.main.pos) < dist(pen(a), this.main.pos)
        : this.grab
          ? dist(pen(a), this.other.pos) < dist(pen(b), this.other.pos)
          : a.side !== mainSide
      if (swap) [a, b] = [b, a]
    } else if (a && get().view3d && this.isHelper(a, pen(a), mainSide)) [a, b] = [undefined, a]
    if (a?.side === mainSide) this.knowsMain = true
    const feed = (h: Hand, t: TrackedHand | undefined) => {
      if (!t) {
        if (h.reading && now - h.seen > LOST_MS) {
          h.reading = null
          h.hover = null
          for (const f of [h.fx, h.fy, h.fz]) f.reset()
          h.reader.reset()
        }
        return
      }
      h.seen = now
      h.landmarks = t.landmarks
      h.reading = h.reader.read(t.landmarks, sensitivity, drawWith)
      h.pos = { x: h.fx.filter(h.reading.pen.x, now), y: h.fy.filter(h.reading.pen.y, now) }
      h.away = h.fz.filter(handDistance(t.landmarks, t.world), now)
    }
    feed(this.main, a)
    feed(this.other, b)
    // A hand that is over a button presses it instead of using a power.
    this.powers?.see([a, b].map((t, i) => (t && ![this.main, this.other][i].hover ? t.landmarks : null)), now)
    set({ hands: found.length })
    if (found.length) did('hand')
  }

  /** With one hand in view in 3D, tells whether it is the one that turns the space, not the one that draws. */
  private isHelper(h: TrackedHand, pen: Vec, mainSide: TrackedHand['side']) {
    const { main, other } = this
    const otherSide = this.knowsMain && h.side !== mainSide
    // Tracking may have just dropped one of two hands: the one left is whichever was here.
    if (main.reading && other.reading) return dist(pen, other.pos) < dist(pen, main.pos)
    if (main.reading) return otherSide && dist(pen, main.pos) > 300
    return this.grab !== null || otherSide
  }

  /** Second hand in 3D. Leaves the drawing hand alone, so both can work at once. */
  private turnSpace(now: number, overUi: boolean) {
    const { other } = this
    const r = other.reading
    const mode = r?.gesture === 'pinch' ? 'turn' : r?.gesture === 'fist' ? 'zoom' : null
    if (this.grab && this.grab.mode !== mode) {
      if (this.grab.moved) did('turn')
      this.grab = null
    }
    if (!r || !mode || this.replay || this.session?.kind === 'orbit') {
      this.grab = null
      return
    }
    if (!this.grab) {
      // A pinch that began on a button only presses it, even if it then slides off.
      if (!overUi && !(mode === 'turn' && other.pressed)) this.grab = { mode, at: r.palm, moved: false }
      return
    }
    // Follow the palm, which stays steady while the fingers close and open.
    const g = this.grab
    const k = 1 - Math.exp(-Math.min(now - this.last, 100) / 55)
    const to = { x: g.at.x + (r.palm.x - g.at.x) * k, y: g.at.y + (r.palm.y - g.at.y) * k }
    if (!g.moved) {
      // A resting fist shouldn't zoom, so that needs a clearer move to begin.
      if (dist(r.palm, g.at) < (mode === 'zoom' ? 32 : 8)) return
      g.moved = true
      g.at = r.palm
      return
    }
    const { yaw, pitch, zoom } = this.view
    if (mode === 'turn') this.setView({ yaw: yaw + (to.x - g.at.x) * 0.006, pitch: pitch - (to.y - g.at.y) * 0.006, zoom })
    else this.setView({ yaw, pitch, zoom: zoom * Math.exp((g.at.y - to.y) * 0.005) })
    g.at = to
  }

  /** Lets a hand press on-screen buttons: pinch on one, or hover until the ring fills. */
  private touchUi(h: Hand, now: number): boolean {
    const r = this.el.stage.getBoundingClientRect()
    const at = document.elementFromPoint(
      r.left + (h.pos.x / STAGE_W) * r.width,
      r.top + (h.pos.y / STAGE_H) * r.height,
    )
    const button = at?.closest<HTMLElement>('button:not(:disabled), a[href], label[data-air]') ?? null
    const pinching = h.reading?.gesture === 'pinch'
    if (!button || !this.el.stage.contains(button)) {
      h.hover = null
      return !!at?.closest('[data-ui]')
    }
    if (h.hover?.el !== button) h.hover = { el: button, since: now, done: false }
    const pressed = pinching && !h.pressed
    if (!h.hover.done && (pressed || now - h.hover.since > DWELL_MS)) {
      h.hover.done = true
      button.click()
      did('press')
    }
    return true
  }

  private runHands(now: number) {
    const { main, other } = this
    if (this.powers) {
      for (const h of [main, other]) {
        if (h.reading) this.touchUi(h, now)
        h.pressed = h.reading?.gesture === 'pinch'
      }
      return
    }
    const g = main.reading?.gesture
    // 'aim' appears only when the person chose to draw by pointing.
    const mainPinch = g === 'pinch' || g === 'aim'
    const otherPinch = other.reading?.gesture === 'pinch'
    // A hand that is turning the space may pass over buttons without pressing them.
    if (this.grab) other.hover = null
    const overUi = other.reading && !this.grab ? this.touchUi(other, now) : false

    const { view3d } = get()
    if (view3d) this.turnSpace(now, overUi)

    // Both hands pinching on a flat drawing: resize and rotate the selection.
    const bothPinch = g === 'pinch' && otherPinch && !overUi && !this.replay
    if (bothPinch && !view3d && this.toolAction() === 'select') {
      if (!this.twoHand) {
        // One hand always lands first; don't leave the dot or box it started.
        const s = this.session
        if (s?.kind === 'marquee' || (s?.kind === 'draw' && now - s.start < 500)) this.session = null
        this.endSession()
        if (!this.selection.size) this.select(this.doc.items.map((i) => i.id))
        this.twoHand = { a: main.pos, b: other.pos, base: this.doc.items }
      }
      const { a, b, base } = this.twoHand
      const t = twoPointSimilarity(a, b, main.pos, other.pos)
      this.doc.preview(base.map((i) => (this.selection.has(i.id) ? transformItem(i, t) : i)))
      main.pressed = other.pressed = true
      return
    }
    if (this.twoHand) {
      this.twoHand = null
      this.doc.commit()
      this.session = { kind: 'idle' }
    }
    other.pressed = otherPinch

    const busy = this.session && this.session.kind !== 'idle'
    const palm = g === 'palm' && get().palmErases
    if (!main.reading) {
      if (this.session && !this.mouse?.down) this.endSession()
      main.pressed = false
      return
    }
    if (this.mouse?.down) return
    const onUi = busy ? false : this.touchUi(main, now)
    if (busy) main.hover = null

    if (mainPinch && !onUi) this.depthRef ||= main.away
    const depth = this.handDepth()
    // Letting go pulls the fingertip aside before the pinch counts as open. Remember when that
    // began, so the little hook it draws can be cut off.
    if (g !== 'pinch' || main.reading.openness > 1) main.loose ??= now
    else main.loose = null
    const action = mainPinch ? this.toolAction() : palm ? 'erase' : null
    const at = palm ? main.reading.palm : main.pos

    if (!action) {
      const s = this.session
      if (s?.kind === 'draw' && get().drawWith === 'pinch' && main.loose) {
        this.endSession(Math.max(main.loose, now - HOOK_MS) - s.start)
      } else if (s) this.endSession()
    } else if (!this.session) {
      if (onUi) {
        if (mainPinch) this.session = { kind: 'idle' }
      } else this.begin(action, at, depth, palm)
    } else if (this.session.kind === 'erase' && this.session.radius === PALM_RADIUS && !palm) {
      this.endSession()
    } else this.move(at, depth)
    main.pressed = mainPinch
  }

  /** 3D depth of the drawing hand: 20 cm either way covers the whole range. */
  private handDepth() {
    return this.depthRef ? clampDepth((this.main.away - this.depthRef) * 2000 * get().depthStrength) : 0
  }

  // ---- Painting ----

  private frame(now: number) {
    if (get().camera === 'on' && this.tracker) {
      const found = this.tracker.detect(this.el.video)
      if (found) this.updateHands(found, now)
      this.runHands(now)
    }
    if (this.replay) {
      this.inkDirty = true
      if (now - this.replay.start > this.replay.line.total + 700) this.stopReplay()
    }
    if (get().spin && get().view3d && !this.session && !this.grab) {
      this.setView({ ...this.view, yaw: this.view.yaw + Math.min(now - this.last, 50) * 0.0006 })
    }
    this.last = now
    if (this.backDirty) this.paintBack()
    if (this.inkDirty) this.paintInk(now)
    if (this.replay?.canvas) this.paintRecording()
    if (this.powers) {
      const dt = Math.min((now - this.lastShake) / 1000, 0.05)
      set({ activePowers: this.powers.paint(this.ctx.fx, now).join(' ') })
      this.el.world.style.transform = this.powers.shaker.step(dt)
    }
    this.lastShake = now
    this.paintTop(now)
  }

  private paintBack() {
    this.backDirty = false
    const ctx = this.ctx.back
    ctx.clearRect(0, 0, STAGE_W, STAGE_H)
    const bg = get().background
    if (bg === 'whiteboard' || bg === 'blackboard') {
      ctx.fillStyle = BOARD[bg]
      ctx.fillRect(0, 0, STAGE_W, STAGE_H)
    }
    if (this.slide) drawFitted(ctx, this.slide.src, this.slide.w, this.slide.h)
    if (get().view3d) drawFloor(ctx, this.view, bg !== 'whiteboard' && bg !== 'transparent')
    this.guide?.(ctx)
  }

  private paintInk(now: number) {
    this.inkDirty = false
    const ctx = this.ctx.ink
    ctx.clearRect(0, 0, STAGE_W, STAGE_H)
    const items = this.replay ? this.replay.line.at(now - this.replay.start) : this.doc.items
    if (get().view3d) paint3d(ctx, items, this.view, this.board())
    else for (const it of items) drawItem(ctx, it)
  }

  private board() {
    const bg = get().background
    return bg === 'whiteboard' || bg === 'blackboard' ? BOARD[bg] : null
  }

  private paintTop(now: number) {
    const ctx = this.ctx.top
    ctx.clearRect(0, 0, STAGE_W, STAGE_H)
    const s = this.session
    if (s?.kind === 'draw') {
      if (get().view3d) paint3d(ctx, [s.stroke], this.view, this.board(), false)
      else drawItem(ctx, s.stroke)
    }
    this.paintSelection(ctx)
    if (this.mouse && get().tool === 'erase') ring(ctx, this.mouse.pos, 12 + get().size)
    const inSpace = get().view3d && (s?.kind === 'draw' || s?.kind === 'carry' || (!s && get().tool === 'draw'))
    if (inSpace && !this.twoHand && !this.replay) {
      const pen = this.mouse
        ? { at: this.mouse.pos, depth: this.mouseDepth }
        : this.main.reading && !this.main.hover && this.main.reading.gesture !== 'fist'
          ? { at: this.main.pos, depth: this.handDepth() }
          : null
      if (pen) {
        if (this.mouse) ring(ctx, pen.at, 8)
        drawDepthCue(ctx, pen.at, pen.depth, unproject(pen.at, pen.depth, this.view), this.view)
      }
    }
    for (const h of [this.other, this.main]) if (h.reading) this.paintHand(ctx, h, now)
  }

  private paintSelection(ctx: CanvasRenderingContext2D) {
    const s = this.session
    ctx.save()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#2457f5'
    if (s?.kind === 'marquee') {
      const b = toBox(s.from, s.to)
      ctx.fillStyle = 'rgba(36,87,245,.1)'
      ctx.fillRect(b.x, b.y, b.w, b.h)
      ctx.strokeRect(b.x, b.y, b.w, b.h)
    }
    const flat = !get().view3d
    const box = this.replay ? null : bounds(flat ? this.selected : seeItems(this.selected, this.view))
    if (box) {
      ctx.setLineDash([8, 6])
      ctx.strokeRect(box.x - 10, box.y - 10, box.w + 20, box.h + 20)
      ctx.setLineDash([])
      if (!flat) return ctx.restore()
      const h = handleOf(box)
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.arc(h.x, h.y, 11, 0, 7)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }

  private paintHand(ctx: CanvasRenderingContext2D, h: Hand, now: number) {
    if (this.powers && !h.hover) return
    const r = h.reading!
    const isMain = h === this.main
    ctx.save()
    if (get().showHands) {
      ctx.fillStyle = isMain ? '#2457f5' : '#ff8a1f'
      for (const l of h.landmarks) {
        const p = toStage(l)
        ctx.beginPath()
        ctx.arc(p.x, p.y, 4, 0, 7)
        ctx.fill()
      }
    }
    if (!isMain && get().view3d && (r.gesture === 'fist' || (r.gesture === 'pinch' && this.grab))) {
      grip(ctx, r.gesture === 'fist' ? r.palm : h.pos, r.gesture === 'pinch', !!this.grab?.moved)
    } else if (r.gesture === 'fist') {
      // Paused: two bars.
      ctx.fillStyle = '#fff'
      ctx.strokeStyle = '#16181d'
      ctx.lineWidth = 2
      for (const x of [-9, 3]) {
        ctx.beginPath()
        ctx.roundRect(r.palm.x + x, r.palm.y - 11, 6, 22, 2)
        ctx.fill()
        ctx.stroke()
      }
    } else if (isMain && r.gesture === 'palm' && get().palmErases && !h.hover) ring(ctx, r.palm, PALM_RADIUS)
    else {
      const color = isMain && get().tool === 'draw' ? get().color : '#ffffff'
      // The ring closes in as the fingers do, showing how near you are to a pinch.
      const down = r.gesture === 'pinch' || r.gesture === 'aim'
      const radius = down ? 7 : 9 + Math.min(r.openness, 3) * 7
      ring(ctx, h.pos, radius)
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(h.pos.x, h.pos.y, down ? 6 : 3.5, 0, 7)
      ctx.fill()
      if (h.hover && !h.hover.done) {
        ctx.strokeStyle = '#2457f5'
        ctx.lineWidth = 6
        ctx.beginPath()
        ctx.arc(h.pos.x, h.pos.y, 32, -Math.PI / 2, -Math.PI / 2 + ((now - h.hover.since) / DWELL_MS) * Math.PI * 2)
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  private publish() {
    const ids = new Set(this.doc.items.map((i) => i.id))
    for (const id of this.selection) if (!ids.has(id)) this.selection.delete(id)
    set({
      canUndo: this.doc.canUndo,
      canRedo: this.doc.canRedo,
      empty: this.doc.items.length === 0,
      selected: this.selection.size,
    })
  }
}

const toBox = (a: Vec, b: Vec): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
})
const clampDepth = (d: number) => Math.max(-MAX_DEPTH, Math.min(MAX_DEPTH, d))
const spanZ = (pts: Point[], v: View) => {
  const d = pts.map((p) => project(p, v).depth)
  return Math.max(...d) - Math.min(...d)
}
const handleOf = (b: Box): Vec => ({ x: b.x + b.w + 10, y: b.y + b.h + 10 })

/** White ring with a dark edge: visible on any background. */
function ring(ctx: CanvasRenderingContext2D, p: Vec, r: number) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(p.x, p.y, r, 0, 7)
  ctx.lineWidth = 5
  ctx.strokeStyle = 'rgba(22,24,29,.65)'
  ctx.stroke()
  ctx.lineWidth = 2.5
  ctx.strokeStyle = '#fff'
  ctx.stroke()
  ctx.restore()
}

/** Cursor of the hand holding the 3D space: arrows four ways to turn, or up and down to zoom. */
function grip(ctx: CanvasRenderingContext2D, p: Vec, turn: boolean, on: boolean) {
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.beginPath()
  ctx.arc(0, 0, 27, 0, 7)
  ctx.fillStyle = on ? '#2457f5' : 'rgba(22,24,29,.8)'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = '#fff'
  ctx.stroke()
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let i = 0; i < 4; i++) {
    if (turn || i % 2 === 0) {
      ctx.moveTo(0, -4)
      ctx.lineTo(0, -17)
      ctx.moveTo(-5, -12)
      ctx.lineTo(0, -17)
      ctx.lineTo(5, -12)
    }
    ctx.rotate(Math.PI / 2)
  }
  ctx.stroke()
  ctx.restore()
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
