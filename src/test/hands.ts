import type { Landmark } from '../engine/gestures'

/** Synthetic hand, fingers up, in camera coordinates. `curl` folds fingers; `pinch` joins thumb and index. */
export function hand(pose: 'palm' | 'fist' | 'pinch' | 'point' | 'web' | 'ice', gap = 0): Landmark[] {
  const px = (x: number, y: number): Landmark => ({ x: x / 1280, y: y / 720, z: 0 })
  const l: Landmark[] = [px(640, 600), px(590, 570), px(555, 530), px(530, 495), px(505, 465)]
  ;[590, 630, 670, 705].forEach((x, i) => {
    const up = pose === 'palm' || (pose === 'web' && i % 3 === 0) || (pose === 'ice' && i < 2) || (pose === 'point' && i === 0) || (pose === 'pinch' && i > 0)
    const y = [470, 460, 468, 485][i]
    l.push(px(x, y))
    if (up) l.push(px(x, y - 55), px(x, y - 90), px(x, y - 120))
    else l.push(px(x, y - 40), px(x, y - 5), px(x, y + 25))
  })
  if (pose === 'pinch') {
    l[8] = px(545, 420)
    l[7] = px(565, 405)
    l[6] = px(585, 415)
    l[4] = px(545 - gap, 420)
  }
  if (pose === 'fist') l[4] = px(600, 480)
  return l
}
