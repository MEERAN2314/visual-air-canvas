/** All drawing happens in a fixed 1280×720 space, whatever the window size. */
export const STAGE_W = 1280
export const STAGE_H = 720

export type Vec = { x: number; y: number }
/** z is depth in stage units (0 = where the stroke started), t is ms since the stroke began. */
export type Point = Vec & {
  z: number
  t: number
  /** Width multiplier, only set on points projected from the 3D view. */
  w?: number
}

export type Brush = 'pen' | 'marker' | 'neon' | 'calligraphy' | 'rainbow'
export type Tool = 'draw' | 'erase' | 'select' | 'orbit'
export type Background = 'webcam' | 'whiteboard' | 'blackboard' | 'transparent'

export type Stroke = {
  kind: 'stroke'
  id: string
  points: Point[]
  color: string
  size: number
  brush: Brush
}
export type TextItem = {
  kind: 'text'
  id: string
  text: string
  /** Centre of the text. */
  x: number
  y: number
  size: number
  rotation: number
  color: string
}
export type Item = Stroke | TextItem

export type Box = { x: number; y: number; w: number; h: number }

let n = 0
export const newId = () => `${Date.now().toString(36)}-${(n++).toString(36)}`
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y)
