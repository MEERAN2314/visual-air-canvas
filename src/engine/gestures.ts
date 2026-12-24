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
