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
