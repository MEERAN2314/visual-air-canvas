import { Camera, Mouse } from 'lucide-react'
import { getEngine } from '../actions'
import { offerLesson } from '../features/lessons'
import { set, useStore } from '../store'

export function Start() {
  const camera = useStore((s) => s.camera)
  const notice = useStore((s) => s.notice)
  const enter = () => { set({ started: true }); offerLesson('basics') }
  const begin = async () => {
    await getEngine().startCamera()
    if (useStore.getState().camera === 'on') enter()
  }
  return (
    <section data-ui className="absolute inset-0 overflow-auto bg-sun">
      <svg viewBox="0 0 1280 720" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <path
          className="demo-line"
          pathLength={1}
          d="M560 610C700 640 760 380 860 250S1040 110 1050 230 900 520 990 540s170-190 210-330"
          fill="none" stroke="#2457f5" strokeWidth="58" strokeLinecap="round"
        />
        <circle cx="1200" cy="210" r="46" fill="none" stroke="#fff" strokeWidth="9" />
        <circle cx="1200" cy="210" r="12" fill="#16181d" />
      </svg>
      <div className="relative flex min-h-full max-w-[34rem] flex-col justify-center gap-[2.2cqw] p-[5cqw]">
        <h1 className="text-[clamp(26px,6.4cqw,84px)] font-bold leading-[.95] tracking-tight">Draw in the air</h1>
        <p className="max-w-[26rem] text-[clamp(13px,1.5cqw,19px)] leading-normal">
          Hold a hand up to your camera. <b>Pinch</b> thumb and finger to draw, <b>let go</b> to lift the pen,{' '}
          <b>open your palm</b> to erase and <b>make a fist</b> to pause.
        </p>
        <div className="flex flex-wrap gap-3">
          <button className="btn !bg-ink px-5 text-white" onClick={begin} disabled={camera === 'loading'}>
            <Camera size={19} /> {camera === 'loading' ? 'Starting camera…' : 'Start camera'}
          </button>
          <button className="btn !bg-white px-5" onClick={enter}>
            <Mouse size={19} /> Use a mouse
          </button>
        </div>
        <p className="max-w-[26rem] text-[clamp(12px,1.1cqw,14px)]" role="status">
          {notice || 'The camera picture is processed on this computer and never sent anywhere.'}
        </p>
      </div>
    </section>
  )
}
