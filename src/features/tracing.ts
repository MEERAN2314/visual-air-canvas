import { FONT } from '../engine/render'
import { STAGE_H, STAGE_W, type Item, type Vec } from '../engine/types'

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('')
const SIZE = 480
const REACH = 42

function paint(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, letter: string) {
  ctx.font = `700 ${SIZE}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(letter, STAGE_W / 2, STAGE_H / 2)
}

export class LetterGuide {
  private inside: Uint8ClampedArray
  private spots: Vec[] = []
  constructor(readonly letter: string) {
    const ctx = new OffscreenCanvas(STAGE_W, STAGE_H).getContext('2d')!
    paint(ctx, letter)
    this.inside = ctx.getImageData(0, 0, STAGE_W, STAGE_H).data
    for (let y = 0; y < STAGE_H; y += 12)
      for (let x = 0; x < STAGE_W; x += 12) if (this.has(x, y)) this.spots.push({ x, y })
  }
  private has(x: number, y: number) {
    return x >= 0 && y >= 0 && x < STAGE_W && y < STAGE_H && this.inside[(Math.round(y) * STAGE_W + Math.round(x)) * 4 + 3] > 100
  }
  draw = (ctx: CanvasRenderingContext2D) => {
    ctx.save()
    ctx.fillStyle = 'rgba(36,87,245,.16)'
    paint(ctx, this.letter)
    ctx.setLineDash([10, 12])
    ctx.lineWidth = 3
    ctx.strokeStyle = 'rgba(36,87,245,.7)'
    ctx.strokeText(this.letter, STAGE_W / 2, STAGE_H / 2)
    ctx.restore()
  }
  /** coverage: how much of the letter is filled in. neat: how much of the ink is on the letter. */
  score(items: Item[]) {
    const pts = items.flatMap((i) => (i.kind === 'stroke' ? i.points : []))
    if (!pts.length) return { coverage: 0, neat: 1 }
    const hit = this.spots.filter((s) => pts.some((p) => Math.abs(p.x - s.x) < REACH && Math.hypot(p.x - s.x, p.y - s.y) < REACH))
    return {
      coverage: hit.length / this.spots.length,
      neat: pts.filter((p) => this.has(p.x, p.y)).length / pts.length,
    }
  }
}
