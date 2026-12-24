import { STAGE_H, STAGE_W, type Vec } from './types'

export type Landmark = { x: number; y: number; z: number }
/** 'aim' is only the pointer finger up; it is reported only when drawing by pointing. */
export type Gesture = 'point' | 'aim' | 'pinch' | 'palm' | 'fist'
export type DrawWith = 'pinch' | 'point'

export type HandReading = {
  gesture: Gesture
  /** Tip of the pointer finger, mirrored, in stage units. */
  pen: Vec
  palm: Vec
  /** 0 = fingers touching, 1 = at the point where a pinch starts. */
  openness: number
}

const FINGERS = [
  [5, 6, 8],
  [9, 10, 12],
  [13, 14, 16],
  [17, 18, 20],
] as const

/** Landmarks are 0..1 of the camera frame; scale to stage units and mirror like a selfie. */
/**
 * The camera picture is enlarged and cropped to fill the stage. Moves a landmark the same way,
 * so it stays on the finger you see whatever the camera's shape.
 */
export function fitToStage(l: Landmark, camW: number, camH: number): Landmark {
  const k = Math.max(STAGE_W / camW, STAGE_H / camH)
  const sx = (camW * k) / STAGE_W
  const sy = (camH * k) / STAGE_H
  return { x: 0.5 + (l.x - 0.5) * sx, y: 0.5 + (l.y - 0.5) * sy, z: l.z * sx }
}

const PALM = [0, 5, 9, 13, 17]
const FOCAL = 1000 // typical webcam, in stage units
/**
 * Roughly how far the hand is from the camera, in metres. Compares the palm on screen with its
 * real-world size, both seen from the camera, so tilting the hand doesn't look like moving it.
 */
export function handDistance(l: Landmark[], world?: Landmark[]) {
  if (!world?.length) return (FOCAL * 0.09) / (d3(l[0], l[9]) || 1)
  const spread = (pts: Vec[]) => {
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length
    return Math.sqrt(pts.reduce((s, p) => s + (p.x - cx) ** 2 + (p.y - cy) ** 2, 0))
  }
  return (FOCAL * spread(PALM.map((i) => world[i]))) / (spread(PALM.map((i) => toStage(l[i]))) || 1)
}

export const toStage = (l: Landmark): Vec => ({ x: (1 - l.x) * STAGE_W, y: l.y * STAGE_H })

const d3 = (a: Landmark, b: Landmark) =>
  Math.hypot((a.x - b.x) * STAGE_W, (a.y - b.y) * STAGE_H, (a.z - b.z) * STAGE_W)

/** Thumb-to-index gap relative to palm length, so it doesn't depend on distance to the camera. */
export const pinchRatio = (l: Landmark[]) => d3(l[4], l[8]) / (d3(l[0], l[9]) || 1)

/** sensitivity 0..1: higher means the fingers don't need to be as close to count as a pinch. */
const pinchStart = (sensitivity: number) => 0.16 + sensitivity * 0.24

export const isFist = (l: Landmark[]) =>
  FINGERS.every(([, pip, tip]) => d3(l[tip], l[0]) < d3(l[pip], l[0])) &&
  d3(l[8], l[5]) < 0.65 * d3(l[0], l[9])

export const isAim = (l: Landmark[]) => {
  const reach = FINGERS.map(([, pip, tip]) => d3(l[tip], l[0]) / d3(l[pip], l[0]))
  return reach[0] > 1.15 && reach.slice(1).every((r) => r < 1.05)
}

export const isPalm = (l: Landmark[]) =>
  FINGERS.every(([, pip, tip]) => d3(l[tip], l[0]) > 1.18 * d3(l[pip], l[0])) &&
  d3(l[4], l[5]) > 0.42 * d3(l[0], l[9])

/**
 * Turns noisy per-frame hand landmarks into a steady gesture.
 * Pinch uses two thresholds (close to start, clearly open to stop) so lines don't break,
 * and palm/fist must hold for a few frames before they count.
 */
export class GestureReader {
  private current: Gesture = 'point'
  private candidate: Gesture = 'point'
  private frames = 0

  reset() {
    this.current = this.candidate = 'point'
    this.frames = 0
  }

  read(l: Landmark[], sensitivity: number, drawWith: DrawWith = 'pinch'): HandReading {
    const next = this.settle(this.classify(l, sensitivity, drawWith))
    const w = toStage(l[0])
    const m = toStage(l[9])
    return {
      gesture: next,
      pen: toStage(l[8]),
      palm: { x: (w.x + m.x * 2) / 3, y: (w.y + m.y * 2) / 3 },
      openness: pinchRatio(l) / pinchStart(sensitivity),
    }
  }

  private classify(l: Landmark[], sensitivity: number, drawWith: DrawWith): Gesture {
    const start = pinchStart(sensitivity)
    if (isFist(l)) return 'fist'
    if (drawWith === 'point' && isAim(l)) return 'aim'
    if (pinchRatio(l) < (this.current === 'pinch' ? start * 1.5 : start)) return 'pinch'
    return isPalm(l) ? 'palm' : 'point'
  }

  private settle(g: Gesture) {
    if (g === this.current) {
      this.frames = 0
      this.candidate = g
      return g
    }
    this.frames = g === this.candidate ? this.frames + 1 : 1
    this.candidate = g
    const needed = g === 'palm' || g === 'fist' ? 5 : 2
    if (this.frames >= needed) {
      this.current = g
      this.frames = 0
    }
    return this.current
  }
}
