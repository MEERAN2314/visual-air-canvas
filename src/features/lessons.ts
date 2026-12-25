import { get, set } from '../store'

export type LessonId = 'basics' | 'depth'
/** Things a person can do that a lesson step waits for. */
export type Deed = 'hand' | 'draw' | 'erase' | 'press' | 'depth' | 'turn' | 'move'
type Step = { wait: Deed; hand: string; mouse: string; /** Only makes sense with a camera. */ handOnly?: boolean }

const draw = () => (get().drawWith === 'point' ? 'Point with only your pointer finger up' : 'Touch your thumb to your pointer finger')
const lift = () => (get().drawWith === 'point' ? 'Raise a second finger' : 'Open them')

const LESSONS: Record<LessonId, () => Step[]> = {
  basics: () => [
    { wait: 'hand', handOnly: true, hand: 'Hold one hand up, about an arm’s length from the camera. A ring will appear on your pointer finger.', mouse: '' },
    { wait: 'draw', hand: `${draw()} and move your hand to draw. ${lift()} to stop.`, mouse: 'Hold the mouse button and drag to draw a line.' },
    { wait: 'erase', hand: 'Now show an open palm, fingers spread, and wipe it across your line to erase.', mouse: 'Choose the eraser on the left, then drag across your line.' },
    { wait: 'press', handOnly: true, hand: 'Hold your finger over any colour at the bottom until the ring fills. That presses it.', mouse: '' },
  ],
  depth: () => [
    { wait: 'depth', hand: `${draw()} and draw while moving your hand towards the camera, then away. The Near–Far gauge shows your depth.`, mouse: 'Drag to draw, and scroll while you drag. The Near–Far gauge shows your depth.' },
    { wait: 'turn', hand: 'Now your other hand: pinch and move it to turn the space. Make a fist and move it up or down to zoom. You can keep drawing meanwhile.', mouse: 'Hold the right mouse button and drag to turn your drawing. Pinch the trackpad, or hold Ctrl and scroll, to zoom.' },
    { wait: 'move', hand: 'Choose the arrow on the left. Then pinch a line and move your hand to carry it, also nearer or farther.', mouse: 'Choose the arrow on the left, then drag a line. Scroll while dragging to push it farther away.' },
  ],
}

export const stepsOf = (id: LessonId) => LESSONS[id]().filter((s) => !s.handOnly || get().camera === 'on')

const key = (id: LessonId) => `air-canvas-lesson-${id}`
const seen = (id: LessonId) => {
  try {
    return localStorage.getItem(key(id)) === 'done'
  } catch {
    return false
  }
}

export function startLesson(id: LessonId) {
  clearTimeout(timer)
  set({ lesson: { id, step: 0, praise: false }, panel: null })
  if (id === 'basics' && get().hands) did('hand')
}
/** Starts a lesson by itself, but only until it has been finished or closed once. */
export const offerLesson = (id: LessonId) => void (seen(id) || startLesson(id))

export function endLesson() {
  const l = get().lesson
  if (!l) return
  clearTimeout(timer)
  try {
    localStorage.setItem(key(l.id), 'done')
  } catch {
    // Private browsing: the lesson will simply be offered again.
  }
  set({ lesson: null })
}

export function nextStep() {
  const l = get().lesson
  if (!l) return
  clearTimeout(timer)
  if (l.step + 1 >= stepsOf(l.id).length) endLesson()
  else set({ lesson: { ...l, step: l.step + 1, praise: false } })
}

let timer = 0
/** The engine reports what the person just did; the lesson moves on if that was the step's goal. */
export function did(deed: Deed) {
  const l = get().lesson
  if (!l || l.praise || stepsOf(l.id)[l.step]?.wait !== deed) return
  set({ lesson: { ...l, praise: true } })
  timer = window.setTimeout(nextStep, 1300)
}
