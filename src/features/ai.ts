import { bounds } from '../engine/geometry'
import { rasterize } from '../engine/render'
import type { Item, Stroke } from '../engine/types'
import type { AiRequest } from './ai.worker'

let worker: Worker | null = null
let next = 0
const waiting = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>()

function ask<T>(req: AiRequest): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id)
      waiting.delete(data.id)
      if (data.error) w?.reject(new Error(data.error))
      else w?.resolve(data.ok as never)
    }
    worker.onerror = (e) => {
      waiting.forEach((w) => w.reject(new Error(e.message)))
      waiting.clear()
      worker = null
    }
  }
  const id = next++
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker!.postMessage({ id, req })
  })
}

export const load = (what: 'guess' | 'read' | 'listen') => ask<void>({ do: 'load', what })
export const listen = (audio: Float32Array) => ask<string>({ do: 'listen', audio })

/** The model's top three ideas of what the drawing shows, out of the given words. */
export function guess(items: Item[], among: string[], line = 14, pad = 14) {
  // Draw large then shrink, so 28×28 lines come out evenly grey instead of broken.
  const big = rasterize(items, 280, 280, { ink: '#fff', paper: '#000', line, pad })
  const small = new OffscreenCanvas(28, 28).getContext('2d')!
  small.imageSmoothingQuality = 'high'
  small.drawImage(big, 0, 0, 28, 28)
  const { data } = small.getImageData(0, 0, 28, 28)
  return ask<string[]>({ do: 'guess', among, pixels: Float32Array.from({ length: 784 }, (_, i) => data[i * 4] / 255) })
}

/** Groups strokes into written lines, top to bottom. */
export function groupLines(strokes: Stroke[]): Stroke[][] {
  const boxed = strokes.map((s) => ({ s, b: bounds([s])! })).sort((a, b) => a.b.y - b.b.y)
  const tall = boxed.map((x) => x.b.h).sort((a, b) => a - b)[Math.floor(boxed.length * 0.75)] ?? 0
  const lines: { top: number; bottom: number; list: Stroke[] }[] = []
  for (const { s, b } of boxed) {
    const line = lines.find((l) => {
      const overlap = Math.min(l.bottom, b.y + b.h) - Math.max(l.top, b.y)
      // Small negative overlap still counts, for dots and crossbars.
      return overlap > (b.h < tall * 0.4 ? -tall * 0.4 : Math.min(b.h, l.bottom - l.top) * 0.35)
    })
    if (line) {
      line.list.push(s)
      line.top = Math.min(line.top, b.y)
      line.bottom = Math.max(line.bottom, b.y + b.h)
    } else lines.push({ top: b.y, bottom: b.y + b.h, list: [s] })
  }
  return lines.sort((a, b) => a.top - b.top).map((l) => l.list)
}

export async function readHandwriting(strokes: Stroke[]) {
  const out: string[] = []
  for (const line of groupLines(strokes)) {
    const b = bounds(line)!
    const h = 128
    const w = Math.round(Math.min(Math.max((b.w / Math.max(b.h, 1)) * 88 + 40, 160), 1400))
    const c = rasterize(line, w, h, { ink: '#1a1a1a', paper: '#fff', line: 5, pad: 20 })
    const image = c.getContext('2d')!.getImageData(0, 0, w, h)
    const text = await ask<string>({ do: 'read', image })
    if (text) out.push(text)
  }
  return out.join('\n')
}
