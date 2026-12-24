import { create } from 'zustand'
import type { DrawWith } from './engine/gestures'
import type { LessonId } from './features/lessons'
import type { Background, Brush, Tool } from './engine/types'

export type Panel = 'background' | 'slides' | 'replay' | 'depth' | 'games' | 'voice' | 'settings' | 'help' | null
export type Loading = 'off' | 'loading' | 'on'
export type Game =
  | { kind: 'guess'; word: string; endsAt: number; guesses: string[]; result: 'playing' | 'won' | 'lost'; score: number }
  | { kind: 'trace'; letter: string; coverage: number; neat: number; done: boolean }
  | null

export type State = {
  started: boolean
  camera: Loading
  tool: Tool
  brush: Brush
  color: string
  size: number
  background: Background
  panel: Panel
  /** Settings */
  shapes: boolean
  sensitivity: number
  drawWith: DrawWith
  leftHanded: boolean
  /** How strongly hand distance changes 3D depth. */
  depthStrength: number
  palmErases: boolean
  showHands: boolean
  saveBackground: boolean
  /** Reported by the engine */
  canUndo: boolean
  canRedo: boolean
  empty: boolean
  selected: number
  hands: number
  view3d: boolean
  spin: boolean
  powers: boolean
  /** Powers in use right now, space separated. */
  activePowers: string
  lesson: { id: LessonId; step: number; praise: boolean } | null
  replaying: boolean
  recording: boolean
  slides: { index: number; count: number } | null
  game: Game
  voice: Loading
  heard: string
  busy: string
  notice: string
}

export const SIZES = [4, 8, 16, 30]

export const useStore = create<State>(() => ({
  started: false,
  camera: 'off',
  tool: 'draw',
  brush: 'pen',
  color: '#2457f5',
  size: 8,
  background: 'whiteboard',
  panel: null,
  shapes: false,
  sensitivity: 0.5,
  drawWith: 'pinch',
  leftHanded: false,
  depthStrength: 1,
  palmErases: true,
  showHands: false,
  saveBackground: true,
  canUndo: false,
  canRedo: false,
  empty: true,
  selected: 0,
  hands: 0,
  view3d: false,
  spin: false,
  powers: false,
  activePowers: '',
  lesson: null,
  replaying: false,
  recording: false,
  slides: null,
  game: null,
  voice: 'off',
  heard: '',
  busy: '',
  notice: '',
}))

export const get = useStore.getState
/** Skips the update when nothing changed, so the 60 fps loop can call it freely. */
export function set(patch: Partial<State>) {
  const s = get()
  if (Object.entries(patch).some(([k, v]) => s[k as keyof State] !== v)) useStore.setState(patch)
}

let timer = 0
export function notify(notice: string) {
  clearTimeout(timer)
  set({ notice })
  timer = window.setTimeout(() => set({ notice: '' }), 3500)
}
