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
