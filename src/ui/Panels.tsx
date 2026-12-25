import { useId, useState, type ReactNode } from 'react'
import { convertHandwriting, getEngine, openSlides, playGuess, playTrace, setBackground, stopPowers, toggleVoice } from '../actions'
import type { Background } from '../engine/types'
import { endLesson, offerLesson, startLesson } from '../features/lessons'
import { set, useStore, type State } from '../store'
import { toggleFullscreen } from './Trays'

export function PanelView() {
  const panel = useStore((s) => s.panel)
  if (!panel) return null
  const { title, body: Body } = PANELS[panel]
  return (
    <aside
      data-ui aria-label={title}
      className="absolute right-[7.6cqw] top-1/2 flex max-h-[92%] w-[min(19rem,60cqw)] -translate-y-1/2 flex-col gap-3 overflow-auto rounded-2xl bg-white p-4 text-[15px] *:shrink-0 leading-snug shadow-xl"
    >
      <h2 className="text-lg font-bold">{title}</h2>
      <Body />
    </aside>
  )
}

const Note = ({ children }: { children: ReactNode }) => <p className="text-sm text-ink/70">{children}</p>

type Flag = { [K in keyof State]: State[K] extends boolean ? K : never }[keyof State]
function Toggle({ flag, label, note }: { flag: Flag; label: string; note?: string }) {
  const on = useStore((s) => s[flag])
  return (
    <button
      role="switch" aria-checked={on} onClick={() => set({ [flag]: !on })}
      className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-left"
    >
      <span><b className="font-semibold">{label}</b>{note && <span className="block text-sm text-ink/70">{note}</span>}</span>
      <span className={`h-6 w-10 flex-none rounded-full p-0.5 ${on ? 'bg-pen' : 'bg-ink/30'}`}>
        <span className={`block h-5 w-5 rounded-full bg-white transition-transform ${on ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  )
}

function BackgroundPanel() {
  const { background, camera } = useStore()
  const options: [Background, string][] = [
    ['webcam', 'Camera'], ['whiteboard', 'Whiteboard'], ['blackboard', 'Blackboard'], ['transparent', 'Transparent'],
  ]
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {options.map(([id, name]) => (
          <button key={id} className="btn" aria-pressed={background === id} onClick={() => setBackground(id)}>{name}</button>
        ))}
      </div>
      <Toggle flag="saveBackground" label="Include in saved picture" note="Off saves just the ink, on a clear background." />
      <button
        className="btn" disabled={camera === 'loading'}
        onClick={() => (camera === 'on' ? getEngine().stopCamera() : void getEngine().startCamera())}
      >
        {camera === 'on' ? 'Turn camera off' : camera === 'loading' ? 'Starting camera…' : 'Turn camera on'}
      </button>
    </>
  )
}

function SlidesPanel() {
  const id = useId()
  return (
    <>
      <Note>Draw over a PDF or pictures. Each slide keeps its own drawing until you close the slides.</Note>
      <label htmlFor={id} data-air className="btn go">Choose files</label>
      <input
        id={id} type="file" accept="application/pdf,image/*" multiple className="sr-only"
        onChange={(e) => { void openSlides([...(e.target.files ?? [])]); e.target.value = '' }}
      />
      <Note>For PowerPoint or Keynote, export to PDF first.</Note>
      <button className="btn" onClick={toggleFullscreen}>Full screen</button>
    </>
  )
}

function ReplayPanel() {
  const { empty, replaying } = useStore()
  const [speed, setSpeed] = useState(2)
  const play = (record: boolean) => { if (useStore.getState().powers) stopPowers(); getEngine().startReplay(speed, record); set({ panel: null }) }
  return (
    <>
      <Note>Watch your drawing appear stroke by stroke.</Note>
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 5].map((n) => (
          <button key={n} className="btn" aria-pressed={speed === n} onClick={() => setSpeed(n)}>{n}×</button>
        ))}
      </div>
      <button className="btn go" disabled={empty || replaying} onClick={() => play(false)}>Play</button>
      <button className="btn" disabled={empty || replaying} onClick={() => play(true)}>Save as video</button>
      <Note>The video shows only your drawing, never the camera picture.</Note>
    </>
  )
}

function DepthPanel() {
  const { view3d, spin, slides, game, camera, depthStrength, powers } = useStore()
  const id = useId()
  const e = getEngine
  const face = (yaw: number, pitch: number) => () => { set({ spin: false }); e().setView({ yaw, pitch, zoom: 1 }) }
  if (!view3d) {
    const blocked = !!slides || !!game
    return (
      <>
        <Note>Draw in real space. Reach towards the camera to draw nearer, pull back to draw farther. Pinch with your other hand to turn the space.</Note>
        <button className="btn go" disabled={blocked} onClick={() => { if (powers) stopPowers(); e().set3d(true); set({ panel: null }); offerLesson('depth') }}>
          Start 3D drawing
        </button>
        {blocked && <Note>Close the {slides ? 'slides' : 'game'} to draw in 3D.</Note>}
      </>
    )
  }
  return (
    <>
      <button className="btn go" onClick={() => startLesson('depth')}>Show me how</button>
      <h3 className="font-semibold">Look from</h3>
      <div className="grid grid-cols-3 gap-2">
        <button className="btn" onClick={face(0, 0)}>Front</button>
        <button className="btn" onClick={face(-Math.PI / 2, 0)}>Side</button>
        <button className="btn" onClick={face(0, -1.5)}>Top</button>
        <button className="btn" onClick={() => e().setView({ ...e().view, zoom: e().view.zoom * 1.25 })} aria-label="Zoom in">+</button>
        <button className="btn" onClick={() => e().setView({ ...e().view, zoom: e().view.zoom / 1.25 })} aria-label="Zoom out">−</button>
        <button className="btn" aria-pressed={spin} onClick={() => set({ spin: !spin })}>Spin</button>
      </div>
      <h3 className="font-semibold">Add a shape</h3>
      <div className="grid grid-cols-3 gap-2">
        <button className="btn" onClick={() => e().addSolid('cube')}>Cube</button>
        <button className="btn" onClick={() => e().addSolid('ball')}>Ball</button>
        <button className="btn !px-1" onClick={() => e().addSolid('pyramid')}>Pyramid</button>
      </div>
      {camera === 'on' && (
        <>
          <label htmlFor={id} className="font-semibold">Depth strength</label>
          <input
            id={id} type="range" min={0.4} max={2} step={0.1} value={depthStrength} className="accent-pen"
            onChange={(ev) => set({ depthStrength: +ev.target.value })}
          />
          <button className="btn" onClick={() => e().centreDepth()}>Use my hand’s distance as the middle</button>
        </>
      )}
      <button className="btn" onClick={() => { endLesson(); e().set3d(false) }}>Back to flat drawing</button>
    </>
  )
}

function HelpPanel() {
  const { view3d, drawWith, slides, game, powers } = useStore()
  const rows: [string, string][] = [
    [drawWith === 'point' ? 'Pointer finger up' : 'Thumb touches pointer finger', 'Draw, or use the chosen tool'],
    [drawWith === 'point' ? 'Raise a second finger' : 'Fingers apart', 'Lift the pen'],
    ['Open palm', 'Erase'],
    ['Fist', 'Pause'],
    ['Hold over a button', 'Press it'],
    ...(view3d
      ? ([['Other hand: pinch and move', 'Turn and tilt the space, even while you draw'], ['Other hand: fist, move up or down', 'Zoom in or out'], ['Reach forward or pull back', 'Draw nearer or farther'], ['Mouse', 'Scroll for depth, right-drag to turn']] as [string, string][])
      : ([['Pinch with both hands', 'With the arrow tool: resize and rotate']] as [string, string][])),
  ]
  return (
    <>
      <button className="btn go" onClick={() => { if (powers) stopPowers(); startLesson('basics') }}>Practise the basics</button>
      <button
        className="btn" onClick={() => { if (powers) stopPowers(); if (!view3d) getEngine().set3d(true); startLesson('depth') }}
        disabled={!view3d && !!(slides || game)}
      >
        Practise 3D drawing
      </button>
      <dl className="grid gap-2">
        {rows.map(([a, b]) => <div key={a}><dt className="font-semibold">{a}</dt><dd className="text-sm text-ink/70">{b}</dd></div>)}
      </dl>
      <Note>Press the lightning button for superpowers. The hand signs appear along the bottom.</Note>
      <Note>For the best tracking, light your hand from the front and keep it fully in view.</Note>
    </>
  )
}

function GamesPanel() {
  const { slides, busy } = useStore()
  return (
    <>
      <button className="btn go" disabled={!!slides || !!busy} onClick={() => void playGuess()}>Guess my drawing</button>
      <Note>You get a word and a minute. Draw it well enough for the computer to guess.</Note>
      <button className="btn go" disabled={!!slides || !!busy} onClick={() => playTrace()}>Trace letters</button>
      <Note>Colour in each letter and number, from A to 9.</Note>
      <Note>{slides ? 'Close the slides to play.' : 'Your own drawing is kept and comes back when you finish.'}</Note>
    </>
  )
}

function VoicePanel() {
  const { voice, heard } = useStore()
  return (
    <>
      <button className="btn go" disabled={voice === 'loading'} onClick={() => void toggleVoice()}>
        {voice === 'on' ? 'Stop listening' : voice === 'loading' ? 'Loading speech…' : 'Start listening'}
      </button>
      {voice === 'on' && <p>Last heard: <b>{heard || 'nothing yet'}</b></p>}
      <Note>
        Say a colour, a brush, or: draw, eraser, select, undo, redo, clear, bigger, smaller, save, replay, whiteboard,
        blackboard, camera, next, previous. You can join them, like “red neon”.
      </Note>
      <Note>Speech is understood on this computer. Nothing is sent anywhere. English only.</Note>
    </>
  )
}

function SettingsPanel() {
  const { sensitivity, empty, busy, drawWith } = useStore()
  const id = useId()
  return (
    <>
      <Toggle flag="shapes" label="Tidy shapes" note="Rough circles, boxes, triangles and lines become clean ones." />
      <button className="btn" disabled={empty || !!busy} onClick={() => void convertHandwriting()}>Turn handwriting into text</button>
      <h3 className="font-semibold">Draw by</h3>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn" aria-pressed={drawWith === 'pinch'} onClick={() => set({ drawWith: 'pinch' })}>Pinching</button>
        <button className="btn" aria-pressed={drawWith === 'point'} onClick={() => set({ drawWith: 'point' })}>Pointing</button>
      </div>
      <Note>{drawWith === 'point' ? 'Draws while only your pointer finger is up. Raise a second finger to lift the pen.' : 'Draws while your thumb touches your pointer finger.'}</Note>
      <label htmlFor={id} className="font-semibold">Pinch sensitivity</label>
      <input
        id={id} type="range" min={0} max={1} step={0.05} value={sensitivity} className="accent-pen"
        onChange={(e) => set({ sensitivity: +e.target.value })}
      />
      <Note>Raise it if pinches are missed. Lower it if lines start by accident.</Note>
      <Toggle flag="palmErases" label="Open palm erases" />
      <Toggle flag="leftHanded" label="Draw with left hand" note="Used when both hands are in view." />
      <Toggle flag="showHands" label="Show hand points" />
    </>
  )
}

const PANELS = {
  background: { title: 'Background', body: BackgroundPanel },
  slides: { title: 'Slides', body: SlidesPanel },
  replay: { title: 'Replay', body: ReplayPanel },
  depth: { title: '3D drawing', body: DepthPanel },
  games: { title: 'Games', body: GamesPanel },
  voice: { title: 'Voice commands', body: VoicePanel },
  settings: { title: 'Settings', body: SettingsPanel },
  help: { title: 'How to use', body: HelpPanel },
}
