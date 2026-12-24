import { densify } from './geometry'
import type { Point } from './types'
import type { Vec3 } from './view'

export type Solid = 'cube' | 'ball' | 'pyramid'

/** Wireframe outline as one continuous line, so it moves, erases and replays like any stroke. */
export function solid(kind: Solid, at: Vec3, r = 110): Point[] {
  let path: number[][]
  if (kind === 'cube') {
    // Visits all 12 edges; bits of each number pick the corner.
    path = [0, 1, 3, 2, 0, 4, 5, 1, 5, 7, 3, 7, 6, 2, 6, 4].map((c) => [c & 1, (c >> 1) & 1, c >> 2].map((b) => b * 2 - 1))
  } else if (kind === 'pyramid') {
    const [a, b, c, d] = [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]]
    const top = [0, -1, 0]
    path = [a, b, c, d, a, top, b, c, top, d]
  } else {
    const arc = (n: number, f: (c: number, s: number) => number[]) =>
      Array.from({ length: n + 1 }, (_, i) => f(Math.cos((i / 48) * Math.PI * 2), Math.sin((i / 48) * Math.PI * 2)))
    path = [
      ...arc(48, (c, s) => [c, 0, s]),
      ...arc(60, (c, s) => [c, s, 0]), // one and a quarter turns, ending where the last ring starts
      ...arc(48, (c, s) => [0, c, s]),
    ]
  }
  const pts = densify(path.map(([x, y, z]) => ({ x: at.x + x * r, y: at.y + y * r, z: at.z + z * r, t: 0 })), 10)
  return pts.map((p, i) => ({ ...p, t: i * 8 }))
}
