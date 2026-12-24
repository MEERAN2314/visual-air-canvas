import { describe, expect, it } from 'vitest'
import { Doc } from '../engine/document'
import { bounds, densify, eraseAlong, hitTest, transformItem, twoPointSimilarity } from '../engine/geometry'
import { fitToStage, GestureReader, handDistance } from '../engine/gestures'
import { PoseReader, readPose } from '../engine/poses'
import { OneEuro } from '../engine/oneEuro'
import { buildTimeline } from '../engine/replay'
import { solid } from '../engine/solids'
import { project, unproject } from '../engine/view'
import { recognizeShape } from '../engine/shapes'
import type { Point, Stroke, Vec } from '../engine/types'
import { parseCommands } from '../features/commands'
import { hand } from './hands'

const stroke = (pts: Vec[], id = 's'): Stroke => ({
  kind: 'stroke', id, color: '#000', size: 6, brush: 'pen',
  points: pts.map((p, i) => ({ ...p, z: 0, t: i * 16 })),
})
/** Repeatable wobble so results don't change between runs. */
const wobble = (pts: Vec[], amount: number): Point[] =>
  pts.map((p, i) => ({
    x: p.x + Math.sin(i * 1.7) * amount, y: p.y + Math.cos(i * 2.3) * amount, z: 0, t: i * 16,
  }))
const poly = (corners: Vec[]) =>
  densify([...corners, corners[0]].map((p) => ({ ...p, z: 0, t: 0 })), 10)
const arc = (rx: number, ry: number, turn = Math.PI * 2) =>
  Array.from({ length: 60 }, (_, i) => ({ x: 600 + Math.cos((i / 59) * turn) * rx, y: 350 + Math.sin((i / 59) * turn) * ry }))

describe('gestures', () => {
  const settle = (r: GestureReader, l: ReturnType<typeof hand>, frames = 6) => {
    let g = r.read(l, 0.5).gesture
    for (let i = 1; i < frames; i++) g = r.read(l, 0.5).gesture
    return g
  }
  it.each(['palm', 'fist', 'pinch', 'point'] as const)('recognises %s', (pose) => {
    expect(settle(new GestureReader(), hand(pose))).toBe(pose)
  })
  it('keeps a pinch while fingers drift slightly apart, but would not start one there', () => {
    const drift = hand('pinch', 50)
    expect(settle(new GestureReader(), drift)).not.toBe('pinch')
    const r = new GestureReader()
    settle(r, hand('pinch'))
    expect(settle(r, drift)).toBe('pinch')
  })
  it('ignores a one-frame glitch', () => {
    const r = new GestureReader()
    settle(r, hand('pinch'))
    expect(r.read(hand('fist'), 0.5).gesture).toBe('pinch')
  })
  it('draws by pointing: one finger draws, an open hand does not', () => {
    const r = new GestureReader()
    const settled = (l: ReturnType<typeof hand>) => {
      for (let i = 0; i < 6; i++) r.read(l, 0.5, 'point')
      return r.read(l, 0.5, 'point').gesture
    }
    expect(settled(hand('point'))).toBe('aim')
    const two = hand('point')
    const open = hand('palm')
    for (const i of [10, 11, 12]) two[i] = open[i]
    expect(settled(two)).toBe('point')
  })
  it('keeps landmarks on the finger when a 4:3 camera is cropped to 16:9', () => {
    // 640x480 is shown at 1280x960, losing 120 stage units at the top and bottom.
    const p = fitToStage({ x: 0.25, y: 0.25, z: 0 }, 640, 480)
    expect(p.x * 1280).toBeCloseTo(320)
    expect(p.y * 720).toBeCloseTo(120)
    expect(fitToStage({ x: 0.3, y: 0.7, z: 0 }, 1280, 720)).toEqual({ x: 0.3, y: 0.7, z: 0 })
  })
  it('does not mistake a tilted hand for one farther away', () => {
    const world = [[0, 0], [-0.03, -0.08], [0, -0.09], [0.02, -0.085], [0.04, -0.075]]
    const see = (away: number, tilt: number) => {
      const w = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }))
      const l = w.map((p) => ({ ...p }))
      ;[0, 5, 9, 13, 17].forEach((i, k) => {
        const [x, y] = [world[k][0], world[k][1] * Math.cos(tilt)]
        w[i] = { x, y, z: world[k][1] * Math.sin(tilt) }
        l[i] = { x: 0.5 + (x * 1000) / away / 1280, y: 0.5 + (y * 1000) / away / 720, z: 0 }
      })
      return handDistance(l, w)
    }
    expect(see(0.5, 0)).toBeCloseTo(0.5)
    expect(see(0.5, 1)).toBeCloseTo(0.5)
    expect(see(0.7, 0.5)).toBeCloseTo(0.7)
  })
  it('puts the pen on the pointer fingertip, mirrored', () => {
    expect(new GestureReader().read(hand('pinch'), 0.5).pen.x).toBeCloseTo(1280 - 545)
  })
})

describe('power signs', () => {
  it.each(['palm', 'fist', 'point', 'web', 'ice'] as const)('recognises %s', (pose) => {
    expect(readPose(hand(pose))).toBe(pose)
  })
  it('waits for a sign to hold before switching', () => {
    const r = new PoseReader()
    for (let i = 0; i < 4; i++) r.read(hand('fist'))
    expect(r.read(hand('web'))).toBe('fist')
    r.read(hand('web'))
    expect(r.read(hand('web'))).toBe('web')
  })
})

describe('smoothing', () => {
  it('cuts jitter on a still hand', () => {
    const f = new OneEuro()
    const out = Array.from({ length: 60 }, (_, i) => f.filter(100 + (i % 2 ? 3 : -3), i * 33)).slice(20)
    expect(Math.max(...out) - Math.min(...out)).toBeLessThan(2.5)
  })
  it('stays close to a fast finger', () => {
    const f = new OneEuro(2.2, 0.03) // as used by the engine
    let gap = 0
    for (let i = 0; i < 30; i++) gap = i * 30 - f.filter(i * 30, i * 33) // 900 units a second
    expect(gap).toBeLessThan(8)
  })
})

describe('shapes', () => {
  it.each([
    ['circle', wobble(arc(120, 118), 4)],
    ['ellipse', wobble(arc(220, 100), 4)],
    ['rectangle', wobble(poly([{ x: 300, y: 200 }, { x: 620, y: 206 }, { x: 616, y: 400 }, { x: 298, y: 396 }]), 4)],
    ['triangle', wobble(poly([{ x: 500, y: 150 }, { x: 680, y: 430 }, { x: 330, y: 420 }]), 4)],
    ['line', wobble(densify([{ x: 100, y: 100, z: 0, t: 0 }, { x: 500, y: 330, z: 0, t: 0 }]), 2)],
  ])('cleans up a rough %s', (name, pts) => {
    expect(recognizeShape(pts)?.name).toBe(name)
  })
  it('leaves other drawings alone', () => {
    expect(recognizeShape(wobble(arc(120, 120, Math.PI), 3))).toBeNull()
    const spiral = Array.from({ length: 120 }, (_, i) => ({ x: 600 + Math.cos(i / 8) * i, y: 350 + Math.sin(i / 8) * i }))
    expect(recognizeShape(wobble(spiral, 0))).toBeNull()
    const star = Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 ? 60 : 150
      return { x: 600 + Math.cos(i * 0.628) * r, y: 350 + Math.sin(i * 0.628) * r }
    })
    expect(recognizeShape(wobble(poly(star), 0))).toBeNull()
  })
})

describe('document', () => {
  it('undoes, redoes, and groups a drag into one step', () => {
    const d = new Doc()
    const a = stroke([{ x: 0, y: 0 }], 'a')
    d.add(a)
    d.preview([{ ...a, size: 7 }])
    d.preview([{ ...a, size: 9 }])
    d.commit()
    d.undo()
    expect(d.items).toEqual([a])
    d.redo()
    expect((d.items[0] as Stroke).size).toBe(9)
    d.undo()
    d.undo()
    expect(d.items).toEqual([])
    expect(d.canUndo).toBe(false)
  })
  it('keeps separate drawings per slide', () => {
    const d = new Doc()
    d.add(stroke([{ x: 0, y: 0 }]))
    d.goTo(1)
    expect(d.items).toHaveLength(0)
    d.goTo(0)
    expect(d.items).toHaveLength(1)
  })
})

describe('geometry', () => {
  const line = stroke([{ x: 0, y: 0 }, { x: 200, y: 0 }])
  it('splits a stroke where the eraser crosses it', () => {
    const out = eraseAlong([line], { x: 100, y: -50 }, { x: 100, y: 50 }, 10)
    expect(out).toHaveLength(2)
    expect(bounds([out[0]])!.w).toBeLessThan(100)
  })
  it('returns the same array when nothing was erased', () => {
    const items = [line]
    expect(eraseAlong(items, { x: 0, y: 300 }, { x: 10, y: 300 }, 10)).toBe(items)
  })
  it('hits and misses', () => {
    expect(hitTest([line], { x: 100, y: 5 })).toBe(line)
    expect(hitTest([line], { x: 100, y: 90 })).toBeNull()
  })
  it('scales with two hands', () => {
    const s = twoPointSimilarity({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 200 })
    const out = transformItem(line, s) as Stroke
    expect(out.points[1].x).toBeCloseTo(0)
    expect(out.points[1].y).toBeCloseTo(400)
  })
})

describe('3D', () => {
  const view = { yaw: 0.7, pitch: -0.4, zoom: 1.6 }
  it('draws exactly under the pen in a turned, zoomed view', () => {
    const q = project(unproject({ x: 400, y: 500 }, 120, view), view)
    expect(q.x).toBeCloseTo(400)
    expect(q.y).toBeCloseTo(500)
    expect(q.depth).toBeCloseTo(120)
  })
  it('makes solids with real depth, as unbroken lines', () => {
    for (const kind of ['cube', 'ball', 'pyramid'] as const) {
      const p = solid(kind, { x: 640, y: 360, z: 0 })
      const z = p.map((q) => q.z)
      expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(200)
      for (let i = 1; i < p.length; i++) {
        expect(Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y, p[i].z - p[i - 1].z)).toBeLessThan(16)
      }
    }
  })
  it('erases where things appear on screen', () => {
    const line = stroke([{ x: 540, y: 360 }, { x: 740, y: 360 }])
    const at = project({ x: 700, y: 360, z: 0 }, view)
    const out = eraseAlong([line], at, at, 8, (p) => project(p, view))
    expect(out).toHaveLength(2)
  })
})

describe('replay', () => {
  it('reveals strokes in order and ends complete', () => {
    const items = [stroke(arc(50, 50), 'a'), stroke(arc(50, 50), 'b')]
    const t = buildTimeline(items)
    expect(t.at(100)).toHaveLength(1)
    expect((t.at(100)[0] as Stroke).points.length).toBeLessThan(60)
    expect(t.at(t.total)).toEqual(items)
  })
})

describe('voice commands', () => {
  it('understands phrases', () => {
    expect(parseCommands('Red neon.')).toEqual([{ do: 'color', value: '#e5322d' }, { do: 'brush', value: 'neon' }])
    expect(parseCommands(' Undo!')).toEqual([{ do: 'undo' }])
    expect(parseCommands('White board')).toEqual([{ do: 'background', value: 'whiteboard' }])
  })
  it('accepts common mishearings', () => {
    expect(parseCommands('On Do.')).toEqual([{ do: 'undo' }])
    expect(parseCommands('Red Ninn.')).toHaveLength(2)
  })
  it('ignores conversation', () => {
    expect(parseCommands('thank you for watching')).toEqual([])
    expect(parseCommands('I think we should clear up the red one later today')).toEqual([])
  })
})
