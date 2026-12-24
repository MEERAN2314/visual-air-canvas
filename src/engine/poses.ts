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
