import { bounds } from './geometry'
import { STAGE_H, STAGE_W, type Background, type Item, type Point, type Stroke } from './types'

type Ctx = CanvasRenderingContext2D
export const FONT = '"Instrument Sans Variable", system-ui, sans-serif'
export const BOARD: Record<Exclude<Background, 'webcam' | 'transparent'>, string> = {
  whiteboard: '#fbfbf9',
  blackboard: '#1d2b26',
}

function trace(ctx: Ctx, p: Point[]) {
  ctx.beginPath()
  ctx.moveTo(p[0].x, p[0].y)
  if (p.length === 1) ctx.lineTo(p[0].x + 0.01, p[0].y)
  for (let i = 1; i < p.length - 1; i++) {
    ctx.quadraticCurveTo(p[i].x, p[i].y, (p[i].x + p[i + 1].x) / 2, (p[i].y + p[i + 1].y) / 2)
  }
  if (p.length > 1) ctx.lineTo(p[p.length - 1].x, p[p.length - 1].y)
}

/** One pass along the stroke. Splits into segments only when 3D gives it a varying width. */
function line(ctx: Ctx, p: Point[], width: number) {
  if (p[0].w === undefined) {
    ctx.lineWidth = width
    trace(ctx, p)
    ctx.stroke()
    return
  }
  if (p.length === 1) {
    ctx.lineWidth = width * p[0].w
    trace(ctx, p)
    ctx.stroke()
  }
  for (let i = 1; i < p.length; i++) {
    ctx.lineWidth = width * (p[i].w ?? 1)
    ctx.beginPath()
    ctx.moveTo(p[i - 1].x, p[i - 1].y)
    ctx.lineTo(p[i].x, p[i].y)
    ctx.stroke()
  }
}

function drawStroke(ctx: Ctx, s: Stroke) {
  const p = s.points
  if (!p.length) return
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.strokeStyle = ctx.fillStyle = s.color
  switch (s.brush) {
    case 'pen':
      return line(ctx, p, s.size)
    case 'marker': {
      ctx.globalAlpha = 0.45
      // One path even in 3D: overlapping see-through segments would look blotchy.
      ctx.lineWidth = s.size * 2.4 * (p[p.length >> 1].w ?? 1)
      trace(ctx, p)
      ctx.stroke()
      return
    }
    case 'neon':
      for (const [k, a] of [[5, 0.07], [3.4, 0.12], [2.2, 0.22]]) {
        ctx.globalAlpha = a
        ctx.lineWidth = s.size * k * (p[p.length >> 1].w ?? 1)
        trace(ctx, p)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      line(ctx, p, s.size)
      ctx.strokeStyle = '#fff'
      ctx.globalAlpha = 0.9
      return line(ctx, p, s.size * 0.4)
    case 'calligraphy': {
      // A flat nib held at 45°: sweep a slanted edge along the path.
      ctx.lineWidth = Math.max(1, s.size * 0.14)
      const nib = (q: Point) => s.size * 0.62 * (q.w ?? 1)
      for (let i = 0; i < p.length; i++) {
        const a = p[Math.max(i - 1, 0)]
        const b = p[i]
        const [m, n] = [nib(a), nib(b)]
        ctx.beginPath()
        ctx.moveTo(a.x - m, a.y + m)
        ctx.lineTo(a.x + m, a.y - m)
        ctx.lineTo(b.x + n, b.y - n)
        ctx.lineTo(b.x - n, b.y + n)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
      return
    }
    case 'rainbow': {
      let along = 0
      for (let i = p.length > 1 ? 1 : 0; i < p.length; i++) {
        const a = p[Math.max(i - 1, 0)]
        along += Math.hypot(p[i].x - a.x, p[i].y - a.y)
        ctx.strokeStyle = `hsl(${(along * 0.6) % 360} 90% 55%)`
        ctx.lineWidth = s.size * (p[i].w ?? 1)
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(p[i].x + 0.01, p[i].y)
        ctx.stroke()
      }
    }
  }
}

export function drawItem(ctx: Ctx, it: Item) {
  ctx.save()
  if (it.kind === 'stroke') drawStroke(ctx, it)
  else {
    ctx.translate(it.x, it.y)
    ctx.rotate(it.rotation)
    ctx.fillStyle = it.color
    ctx.font = `600 ${it.size}px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const lines = it.text.split('\n')
    lines.forEach((l, i) => ctx.fillText(l, 0, (i - (lines.length - 1) / 2) * it.size * 1.2))
  }
  ctx.restore()
}

/** Draws a source to fill the stage (cover) or fit inside it (contain). */
export function drawFitted(
  ctx: Ctx,
  src: CanvasImageSource,
  w: number,
  h: number,
  { cover = false, mirror = false } = {},
) {
  if (!w || !h) return
  const k = (cover ? Math.max : Math.min)(STAGE_W / w, STAGE_H / h)
  ctx.save()
  if (mirror) {
    ctx.translate(STAGE_W, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(src, (STAGE_W - w * k) / 2, (STAGE_H - h * k) / 2, w * k, h * k)
  ctx.restore()
}

/** Draws items scaled to fit a small canvas, for the handwriting and guessing models. */
export function rasterize(items: Item[], w: number, h: number, opts: { ink: string; paper: string; line: number; pad: number }) {
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d') as unknown as Ctx
  ctx.fillStyle = opts.paper
  ctx.fillRect(0, 0, w, h)
  const b = bounds(items)
  if (!b) return canvas
  const k = Math.min((w - opts.pad * 2) / Math.max(b.w, 1), (h - opts.pad * 2) / Math.max(b.h, 1))
  ctx.translate(w / 2, h / 2)
  ctx.scale(k, k)
  ctx.translate(-b.x - b.w / 2, -b.y - b.h / 2)
  for (const it of items) {
    if (it.kind === 'stroke') drawItem(ctx, { ...it, brush: 'pen', color: opts.ink, size: opts.line / k })
  }
  return canvas
}
