import { STAGE_H, STAGE_W, type Vec } from './types'

/** Orbit camera for 3D drawings. At yaw = pitch = 0, points with z = 0 land exactly where they were drawn. */
export type View = { yaw: number; pitch: number; zoom: number }
export const FRONT: View = { yaw: 0, pitch: 0, zoom: 1 }

const F = 900
const CX = STAGE_W / 2
const CY = STAGE_H / 2
export type Vec3 = Vec & { z: number }

export function project(p: Vec3, v: View): Vec & { w: number; depth: number } {
  const x = p.x - CX
  const y = p.y - CY
  const x1 = x * Math.cos(v.yaw) + p.z * Math.sin(v.yaw)
  const z1 = -x * Math.sin(v.yaw) + p.z * Math.cos(v.yaw)
  const y2 = y * Math.cos(v.pitch) - z1 * Math.sin(v.pitch)
  const z2 = y * Math.sin(v.pitch) + z1 * Math.cos(v.pitch)
  const w = (v.zoom * F) / Math.max(F + z2, 80)
  return { x: CX + x1 * w, y: CY + y2 * w, w, depth: z2 }
}

/** Where in the drawing a screen position at a given distance is: the inverse of `project`. */
export function unproject(s: Vec, depth: number, v: View): Vec3 {
  const k = (F + depth) / F / v.zoom
  const x1 = (s.x - CX) * k
  const y2 = (s.y - CY) * k
  const y = y2 * Math.cos(v.pitch) + depth * Math.sin(v.pitch)
  const z1 = -y2 * Math.sin(v.pitch) + depth * Math.cos(v.pitch)
  return {
    x: CX + x1 * Math.cos(v.yaw) - z1 * Math.sin(v.yaw),
    y: CY + y,
    z: x1 * Math.sin(v.yaw) + z1 * Math.cos(v.yaw),
  }
}
