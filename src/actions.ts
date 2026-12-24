import type { Engine } from './engine/engine'
import { bounds } from './engine/geometry'
import { newId, type Background, type Stroke, type TextItem } from './engine/types'
import * as ai from './features/ai'
import { parseCommands, type Command } from './features/commands'
import { openDeck, type Deck } from './features/slides'
import { endLesson } from './features/lessons'
import { LETTERS, LetterGuide } from './features/tracing'
import { startVoice } from './features/voice'
import { get, notify, set, SIZES } from './store'

let engine!: Engine
export const attachEngine = (e: Engine) => (engine = e)
export const getEngine = () => engine

// ---- Everyday ----

export function edit(what: 'undo' | 'redo' | 'clear') {
  engine.settle()
  engine.doc[what]()
}

export function stepSize(by: 1 | -1) {
  const i = SIZES.indexOf(get().size) + by
  if (SIZES[i]) set({ size: SIZES[i] })
}

/** Switches board, and swaps black and white ink so it stays visible. */
export function setBackground(background: Background) {
  if (background === 'webcam' && get().camera === 'off') return void engine.startCamera()
  const dark = '#16181d'
  const { color } = get()
  if (background === 'blackboard' && color === dark) set({ color: '#ffffff' })
  if (background === 'whiteboard' && color === '#ffffff') set({ color: dark })
  set({ background })
}

export function runCommand(c: Command) {
  switch (c.do) {
    case 'undo':
    case 'redo':
    case 'clear':
      return edit(c.do)
    case 'save':
      return void engine.savePng()
    case 'replay':
      return engine.startReplay(2)
    case 'bigger':
      return stepSize(1)
    case 'smaller':
      return stepSize(-1)
    case 'next':
      return void goToSlide(1)
    case 'previous':
      return void goToSlide(-1)
    case 'color':
      return set({ color: c.value, tool: 'draw' })
    case 'brush':
      return set({ brush: c.value, tool: 'draw' })
    case 'tool':
      return set({ tool: c.value })
    case 'background':
      return setBackground(c.value)
  }
}
