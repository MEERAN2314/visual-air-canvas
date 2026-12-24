import { isAim, isFist, isPalm, type Landmark } from './gestures'

/** Hand signs used by Powers mode. */
export type Pose = 'fist' | 'palm' | 'point' | 'gun' | 'web' | 'ice' | 'claws' | 'thumb' | 'flick' | 'none'
export type Power =
  | 'fire' | 'blast' | 'shield' | 'lightning' | 'laser' | 'web' | 'ice'
  | 'claws' | 'aura' | 'kame' | 'bullets'

const len = (a: Landmark, b: Landmark) => Math.hypot((a.x - b.x) * 16, (a.y - b.y) * 9, (a.z - b.z) * 16)
/** Which of index, middle, ring and pinky are straight. */
const straight = (l: Landmark[]) =>
  [[6, 8], [10, 12], [14, 16], [18, 20]].map(([pip, tip]) => len(l[tip], l[0]) > 1.12 * len(l[pip], l[0]))
/** Thumb stuck well out from the hand, rather than resting on it. */
const thumbOut = (l: Landmark[]) => len(l[4], l[5]) > 0.7 * len(l[0], l[9])

/** Gap between thumb and pointer fingertips, relative to the palm. */
export const flickGap = (l: Landmark[]) => len(l[4], l[8]) / (len(l[0], l[9]) || 1)
/** Pointer finger loaded against the thumb. In a fist the fingertip is tucked in, so that doesn't count. */
export const flickReady = (l: Landmark[]) => flickGap(l) < 0.32 && len(l[8], l[5]) > 0.48 * len(l[0], l[9])

export function readPose(l: Landmark[]): Pose {
  if (flickReady(l)) return 'flick'
  const out = thumbOut(l)
  if (isFist(l)) return out ? 'thumb' : 'fist'
  if (isPalm(l)) return 'palm'
  const [index, middle, ring, pinky] = straight(l)
  if (index && !middle && !ring && pinky) return 'web'
  if (index && middle && !ring && !pinky) return 'ice'
  if (index && middle && ring && !pinky) return 'claws'
  if (isAim(l)) return out ? 'gun' : 'point'
  return 'none'
}
