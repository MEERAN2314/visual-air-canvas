import { useEffect, useRef } from 'react'
import { attachEngine, edit, getEngine, goToSlide, stepSize, stopPowers } from '../actions'
import { Engine } from '../engine/engine'
import { get, set, useStore } from '../store'
import { GameBar } from './GameBar'
import { LessonCard } from './LessonCard'
import { PanelView } from './Panels'
import { PowersBar } from './PowersBar'
import { Start } from './Start'
import { ColorTray, MenuTray, SelectionBar, SlideBar, Status, ToolTray } from './Trays'

export function App() {
  const stage = useRef<HTMLDivElement>(null)
  const world = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const back = useRef<HTMLCanvasElement>(null)
  const ink = useRef<HTMLCanvasElement>(null)
  const fx = useRef<HTMLCanvasElement>(null)
  const top = useRef<HTMLCanvasElement>(null)
  const started = useStore((s) => s.started)
  const background = useStore((s) => s.background)
  const powers = useStore((s) => s.powers)

  useEffect(() => {
    const engine = new Engine({
      stage: stage.current!, world: world.current!, video: video.current!, back: back.current!, ink: ink.current!, fx: fx.current!, top: top.current!,
    })
    attachEngine(engine)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      engine.dispose()
    }
  }, [])

  return (
    <main className="grid h-full place-items-center">
      <div ref={stage} className="stage relative overflow-hidden">
        <div ref={world} className="layer">
          <video
            ref={video}
            muted
            playsInline
            className="layer -scale-x-100 object-cover"
            style={{ visibility: background === 'webcam' ? 'visible' : 'hidden' }}
          />
          {background === 'transparent' && <div className="layer checker" />}
          <canvas ref={back} className="layer" />
          <canvas ref={ink} className="layer" />
          <canvas ref={fx} className="layer" />
        </div>
        {started && (
          <>
            {powers ? <PowersBar /> : <><ToolTray /><ColorTray /></>}
            <MenuTray />
            <PanelView />
            <Status />
            <SelectionBar />
            <SlideBar />
            <GameBar />
            <LessonCard />
          </>
        )}
        {/* Above the controls, so a hand's cursor stays visible on top of buttons. */}
        <canvas ref={top} className="layer" />
        {!started && <Start />}
      </div>
    </main>
  )
}

function onKey(e: KeyboardEvent) {
  if (!get().started || (e.target as HTMLElement).closest('input, textarea, select')) return
  const cmd = e.metaKey || e.ctrlKey
  const key = e.key.toLowerCase()
  const run = (fn: () => void) => {
    e.preventDefault()
    fn()
  }
  if (cmd && key === 'z') return run(() => edit(e.shiftKey ? 'redo' : 'undo'))
  if (cmd && key === 'y') return run(() => edit('redo'))
  if (cmd && key === 's') return run(() => void getEngine().savePng())
  if (cmd || e.altKey) return
  if (key === 'd') set({ tool: 'draw' })
  else if (key === 'e') set({ tool: 'erase' })
  else if (key === 'v') set({ tool: 'select' })
  else if (key === 't' && get().view3d) set({ tool: 'orbit' })
  else if (key === '[') stepSize(-1)
  else if (key === ']') stepSize(1)
  else if (key === 'arrowright') void goToSlide(1)
  else if (key === 'arrowleft') void goToSlide(-1)
  else if (key === 'escape') {
    if (get().replaying) getEngine().stopReplay()
    else if (get().powers && !get().panel) stopPowers()
    else set({ panel: null })
  }
  else if (key === 'delete' || key === 'backspace') getEngine().deleteSelected()
}
