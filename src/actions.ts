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

// ---- Powers ----

export async function startPowers() {
  if (get().slides) return notify('Close the slides to use powers.')
  if (get().camera !== 'on') await engine.startCamera()
  if (get().camera !== 'on') return
  endLesson()
  endGame()
  engine.stopReplay()
  if (get().view3d) engine.set3d(false)
  engine.setPowers(true)
  set({ background: 'webcam', panel: null })
}
export const stopPowers = () => engine.setPowers(false)

// ---- Slides ----

let deck: Deck | null = null

export async function openSlides(files: File[]) {
  if (!files.length) return
  set({ busy: 'Opening slides…' })
  try {
    const next = await openDeck(files)
    await next.get(0)
    endGame()
    endLesson()
    if (get().powers) stopPowers()
    if (get().view3d) engine.set3d(false)
    closeSlides()
    deck = next
    set({ slides: { index: 0, count: next.count }, panel: null })
    if (get().background === 'webcam') set({ background: 'whiteboard' })
    await showSlide(0)
  } catch (e) {
    console.error(e)
    notify('That file could not be opened. Use a PDF or an image. Export PowerPoint files to PDF first.')
  } finally {
    set({ busy: '' })
  }
}

async function showSlide(index: number) {
  const d = deck
  if (!d) return
  engine.settle()
  set({ slides: { index, count: d.count } })
  engine.doc.goTo(index + 1) // page 0 is the drawing made without slides
  const slide = await d.get(index)
  if (deck === d && get().slides?.index === index) engine.setSlide(slide)
}

export async function goToSlide(by: 1 | -1) {
  const s = get().slides
  if (!s) return
  const index = s.index + by
  if (index >= 0 && index < s.count) await showSlide(index)
}

export function closeSlides() {
  if (!deck) return
  deck.close()
  deck = null
  engine.settle()
  engine.setSlide(null)
  engine.doc.dropSlides()
  set({ slides: null })
}

// ---- Handwriting ----

export async function convertHandwriting() {
  if (get().busy) return
  engine.settle()
  const chosen = get().selected ? engine.selected : engine.doc.items
  const strokes = chosen.filter((i): i is Stroke => i.kind === 'stroke')
  if (!strokes.length) return notify('Write something first, then convert it.')
  set({ busy: 'Reading your handwriting…' })
  try {
    const text = await ai.readHandwriting(strokes)
    if (!text) return notify('No words found. Try writing larger, on one line.')
    const b = bounds(strokes)!
    const lines = text.split('\n')
    const widest = Math.max(...lines.map((l) => l.length))
    const item: TextItem = {
      kind: 'text',
      id: newId(),
      text,
      x: b.x + b.w / 2,
      y: b.y + b.h / 2,
      size: Math.max(18, Math.min(b.h / lines.length, (b.w / widest) * 1.9, 140)),
      rotation: 0,
      color: strokes[0].color,
    }
    const gone = new Set(strokes.map((s) => s.id))
    engine.doc.commit([...engine.doc.items.filter((i) => !gone.has(i.id)), item])
    set({ tool: 'select' })
    engine.select([item.id])
  } catch (e) {
    console.error(e)
    notify('The handwriting model could not load. Run "npm run setup", then try again.')
  } finally {
    set({ busy: '' })
  }
}

// ---- Voice ----

let stopListening: (() => void) | null = null

export async function toggleVoice() {
  if (get().voice === 'loading') return
  if (stopListening) {
    stopListening()
    stopListening = null
    return set({ voice: 'off', heard: '' })
  }
  set({ voice: 'loading' })
  try {
    stopListening = await startVoice((text) => {
      if (!stopListening) return
      const commands = parseCommands(text)
      set({ heard: text })
      if (commands.length) {
        commands.forEach(runCommand)
        notify(`Heard “${text.replace(/[.!?]+$/, '')}”`)
      }
    })
    set({ voice: 'on' })
  } catch (e) {
    console.error(e)
    set({ voice: 'off' })
    notify(
      e instanceof DOMException
        ? 'The microphone is blocked or missing. Allow it from the address bar, then try again.'
        : 'The speech model could not load. Run "npm run setup", then try again.',
    )
  }
}

// ---- Games ----

const GAME_PAGE = -1
/** Share of a letter that has to be coloured in. */
export const FILLED = 0.82
const ROUND_MS = 60_000
/** All of these are labels the guessing model knows. */
export const WORDS = [
  'apple', 'banana', 'bicycle', 'book', 'butterfly', 'candle', 'car', 'cat', 'chair', 'clock', 'cloud', 'crown',
  'cup', 'diamond', 'door', 'envelope', 'eye', 'eyeglasses', 'fish', 'flower', 'hammer', 'hat', 'house', 'ice cream',
  'key', 'ladder', 'leaf', 'light bulb', 'lightning', 'moon', 'mountain', 'mushroom', 'pants', 'pencil', 'pizza',
  'rainbow', 'sailboat', 'scissors', 'smiley face', 'snail', 'snowman', 'spider', 'star', 'sun', 'sword', 't-shirt',
  'table', 'tree', 'umbrella', 'wheel',
]
let ticking = 0
let guide: LetterGuide | null = null

function enterGame() {
  endLesson()
  if (get().powers) stopPowers()
  clearInterval(ticking)
  engine.stopReplay()
  if (get().view3d) engine.set3d(false)
  engine.settle()
  engine.doc.goTo(GAME_PAGE)
  engine.doc.clear()
  set({ panel: null, tool: 'draw' })
}

export async function playGuess() {
  if (get().busy) return
  set({ busy: 'Loading the guessing game…' })
  try {
    await ai.load('guess')
  } catch (e) {
    console.error(e)
    return notify('The guessing model could not load. Run "npm run setup", then try again.')
  } finally {
    set({ busy: '' })
  }
  const before = get().game
  const score = before?.kind === 'guess' ? before.score : 0
  enterGame()
  guide = null
  engine.setGuide(null)
  const pool = WORDS.filter((w) => before?.kind !== 'guess' || w !== before.word)
  const word = pool[Math.floor(Math.random() * pool.length)]
  set({ game: { kind: 'guess', word, endsAt: Date.now() + ROUND_MS, guesses: [], result: 'playing', score } })

  let seen = engine.doc.items
  let thinking = false
  ticking = window.setInterval(async () => {
    const g = get().game
    if (g?.kind !== 'guess' || g.result !== 'playing') return clearInterval(ticking)
    if (Date.now() > g.endsAt) return set({ game: { ...g, result: 'lost' } })
    const items = engine.doc.items
    if (thinking || items === seen || !items.length) return
    seen = items
    thinking = true
    const guesses = await ai.guess(items, WORDS).catch(() => [])
    thinking = false
    const now = get().game
    if (now?.kind !== 'guess' || now.word !== word || now.result !== 'playing') return
    const won = guesses[0] === word
    set({ game: { ...now, guesses, result: won ? 'won' : 'playing', score: now.score + (won ? 1 : 0) } })
  }, 500)
}

export function playTrace(letter = LETTERS[0]) {
  enterGame()
  guide = new LetterGuide(letter)
  engine.setGuide(guide.draw)
  set({ size: SIZES[3], game: { kind: 'trace', letter, coverage: 0, neat: 1, done: false } })
  let seen = engine.doc.items
  ticking = window.setInterval(() => {
    const g = get().game
    if (g?.kind !== 'trace' || !guide) return clearInterval(ticking)
    if (engine.doc.items === seen) return
    seen = engine.doc.items
    const s = guide.score(seen)
    set({ game: { ...g, ...s, done: s.coverage > FILLED && s.neat > 0.6 } })
  }, 250)
}

export const nextLetter = (from: string, by = 1) =>
  playTrace(LETTERS[(LETTERS.indexOf(from) + by + LETTERS.length) % LETTERS.length])

export function endGame() {
  if (!get().game) return
  clearInterval(ticking)
  guide = null
  engine.settle()
  engine.setGuide(null)
  engine.doc.goTo(0)
  set({ game: null })
}
