import { Check } from 'lucide-react'
import { endLesson, nextStep, stepsOf } from '../features/lessons'
import { useStore } from '../store'

const TITLE = { basics: 'Learn the basics', depth: 'Learn 3D drawing' }

export function LessonCard() {
  const lesson = useStore((s) => s.lesson)
  const camera = useStore((s) => s.camera)
  useStore((s) => s.drawWith) // the wording depends on it
  if (!lesson) return null
  const steps = stepsOf(lesson.id)
  const step = steps[lesson.step]
  if (!step) return null
  const last = lesson.step === steps.length - 1
  return (
    <section
      data-ui aria-label={TITLE[lesson.id]}
      className="absolute left-1/2 top-[1.4cqw] flex w-[min(46cqw,34rem)] -translate-x-1/2 flex-col gap-[.7cqw] rounded-2xl bg-sun p-[1.3cqw] text-[clamp(11px,1.35cqw,17px)] leading-snug shadow-lg"
    >
      <p className="font-semibold">{TITLE[lesson.id]}, step {lesson.step + 1} of {steps.length}</p>
      <p aria-live="polite" className="text-[1.08em]">
        {lesson.praise ? <b className="inline-flex items-center gap-1.5"><Check size={20} strokeWidth={3} /> That’s it!</b>
          : camera === 'on' ? step.hand : step.mouse}
      </p>
      <div className="flex gap-2">
        <button className="btn !min-h-0 !bg-white" onClick={nextStep}>{last ? 'Done' : 'Skip step'}</button>
        {!last && <button className="btn !min-h-0 !bg-transparent" onClick={endLesson}>Close guide</button>}
      </div>
    </section>
  )
}
