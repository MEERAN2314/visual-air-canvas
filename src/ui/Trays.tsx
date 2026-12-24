import {
  Box, ChevronLeft, CircleHelp, ChevronRight, Download, Eraser, Gamepad2, Image, Maximize, Mic, MousePointer2, Pencil,
  Play, Presentation, Redo2, Rotate3d, Settings, Trash2, Type, Undo2, X, Zap, type LucideIcon,
} from 'lucide-react'
import { closeSlides, convertHandwriting, edit, getEngine, goToSlide, startPowers, stopPowers } from '../actions'
import type { Brush, Tool } from '../engine/types'
import { COLORS } from '../features/commands'
import { get, set, SIZES, useStore, type Panel } from '../store'

type KeyProps = {
  label: string
  icon: LucideIcon
  onClick: () => void
  pressed?: boolean
  expanded?: boolean
  disabled?: boolean
}
export const Key = ({ label, icon: Icon, onClick, pressed, expanded, disabled }: KeyProps) => (
  <button
    className="key" aria-label={label} title={label} onClick={onClick}
    aria-pressed={pressed} aria-expanded={expanded} disabled={disabled}
  >
    <Icon strokeWidth={2.2} />
  </button>
)
const Gap = () => <span className="m-[calc(var(--u)*.08)] bg-line p-px" />

export function ToolTray() {
  const { tool, view3d, canUndo, canRedo, empty } = useStore()
  const pick = (t: Tool) => () => set({ tool: t })
  return (
    <div data-ui className="tray left-[1.4cqw] top-1/2 -translate-y-1/2 flex-col" role="toolbar" aria-label="Tools">
      <Key label="Draw (D)" icon={Pencil} pressed={tool === 'draw'} onClick={pick('draw')} />
      <Key label="Erase (E)" icon={Eraser} pressed={tool === 'erase'} onClick={pick('erase')} />
      <Key label="Select and move (V)" icon={MousePointer2} pressed={tool === 'select'} onClick={pick('select')} />
      {view3d && <Key label="Turn the view (T)" icon={Rotate3d} pressed={tool === 'orbit'} onClick={pick('orbit')} />}
      <Gap />
      <Key label="Undo" icon={Undo2} disabled={!canUndo} onClick={() => edit('undo')} />
      <Key label="Redo" icon={Redo2} disabled={!canRedo} onClick={() => edit('redo')} />
      <Key label="Clear all" icon={Trash2} disabled={empty} onClick={() => edit('clear')} />
      <Gap />
      <Key label="Save picture" icon={Download} onClick={() => void getEngine().savePng()} />
    </div>
  )
}

const WAVE = 'M4 17C9 4 14 6 16 14s7 6 12-5'
const BRUSHES: { id: Brush; label: string }[] = [
  { id: 'pen', label: 'Pen' },
  { id: 'marker', label: 'Marker' },
  { id: 'neon', label: 'Neon' },
  { id: 'calligraphy', label: 'Calligraphy' },
  { id: 'rainbow', label: 'Rainbow' },
]
function BrushIcon({ id }: { id: Brush }) {
  const line = { d: WAVE, fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const }
  return (
    <svg viewBox="0 0 32 22" className="!h-auto !w-[64%]">
      {id === 'pen' && <path {...line} strokeWidth="3" />}
      {id === 'marker' && <path {...line} strokeWidth="8" opacity=".45" />}
      {id === 'neon' && (
        <>
          <path {...line} strokeWidth="9" opacity=".25" />
          <path {...line} strokeWidth="4" />
          <path {...line} strokeWidth="1.4" stroke="#fff" />
        </>
      )}
      {id === 'calligraphy' &&
        [-2, -1, 0, 1, 2].map((o) => <path key={o} {...line} strokeWidth="1.4" transform={`translate(${o} ${-o})`} />)}
      {id === 'rainbow' && (
        <>
          <defs>
            <linearGradient id="rb">
              {['#e5322d', '#ffb01f', '#1fa35c', '#2457f5', '#c04bff'].map((c, i) => (
                <stop key={c} offset={i / 4} stopColor={c} />
              ))}
            </linearGradient>
          </defs>
          <path {...line} strokeWidth="5" stroke="url(#rb)" />
        </>
      )}
    </svg>
  )
}

export function ColorTray() {
  const { color, size, brush } = useStore()
  return (
    <div data-ui className="tray bottom-[1.8cqw] left-1/2 -translate-x-1/2" role="toolbar" aria-label="Pen">
      {COLORS.map((c) => (
        <button
          key={c.hex} className="key swatch !w-[calc(var(--u)*.78)]" aria-label={`${c.name} ink`} title={c.name}
          aria-pressed={color === c.hex} onClick={() => set({ color: c.hex, tool: 'draw' })}
        >
          <span className="h-[calc(var(--u)*.48)] w-[calc(var(--u)*.48)] rounded-full border border-black/15" style={{ background: c.hex }} />
        </button>
      ))}
      <Gap />
      {SIZES.map((n, i) => (
        <button
          key={n} className="key !w-[calc(var(--u)*.72)]" aria-pressed={size === n} onClick={() => set({ size: n })}
          aria-label={['Fine', 'Medium', 'Thick', 'Extra thick'][i]} title={['Fine', 'Medium', 'Thick', 'Extra thick'][i]}
        >
          <span className="rounded-full bg-current" style={{ width: `calc(var(--u) * ${0.1 + i * 0.13})`, aspectRatio: 1 }} />
        </button>
      ))}
      <Gap />
      {BRUSHES.map((b) => (
        <button
          key={b.id} className="key" aria-label={b.label} title={b.label} aria-pressed={brush === b.id}
          onClick={() => set({ brush: b.id, tool: 'draw' })}
        >
          <BrushIcon id={b.id} />
        </button>
      ))}
    </div>
  )
}

const MENU: { id: Exclude<Panel, null>; label: string; icon: LucideIcon }[] = [
  { id: 'background', label: 'Background', icon: Image },
  { id: 'slides', label: 'Slides', icon: Presentation },
  { id: 'replay', label: 'Replay', icon: Play },
  { id: 'depth', label: '3D drawing', icon: Box },
  { id: 'games', label: 'Games', icon: Gamepad2 },
  { id: 'voice', label: 'Voice commands', icon: Mic },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'help', label: 'How to use', icon: CircleHelp },
]
export function MenuTray() {
  const { panel, powers, camera } = useStore()
  return (
    <div data-ui className="tray right-[1.4cqw] top-1/2 -translate-y-1/2 flex-col" role="toolbar" aria-label="More">
      <Key label="Superpowers" icon={Zap} pressed={powers} disabled={camera === 'loading'} onClick={() => (powers ? stopPowers() : void startPowers())} />
      <Gap />
      {MENU.map((m) => (
        <Key
          key={m.id} label={m.label} icon={m.icon} expanded={panel === m.id}
          onClick={() => set({ panel: get().panel === m.id ? null : m.id })}
        />
      ))}
    </div>
  )
}

export function Status() {
  const { busy, notice, camera, hands, replaying, recording, voice, game, lesson } = useStore()
  const text =
    busy || notice ||
    (recording ? 'Recording the replay…' : replaying ? 'Replaying' : camera === 'on' && !hands && !lesson ? 'Hold a hand up to the camera' : '')
  return (
    <div className={`pointer-events-none absolute left-[1.4cqw] ${game ? 'top-[9cqw]' : 'top-[1.8cqw]'} flex flex-wrap gap-2 text-[clamp(12px,1.25cqw,16px)] font-semibold`}>
      <p role="status" className={text ? `${lesson ? 'max-w-[24cqw]' : 'max-w-[46cqw]'} rounded-lg bg-ink px-3 py-1.5 text-white` : 'sr-only'}>{text}</p>
      {voice === 'on' && (
        <p className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5"><Mic size={15} /> Listening</p>
      )}
      {replaying && (
        <button data-ui className="pointer-events-auto rounded-lg bg-white px-3 py-1.5" onClick={() => getEngine().stopReplay()}>
          Stop
        </button>
      )}
    </div>
  )
}

export function SelectionBar() {
  const { selected, busy, view3d } = useStore()
  if (!selected) return null
  return (
    <div data-ui className="tray bottom-[8.4cqw] left-1/2 -translate-x-1/2 text-[clamp(11px,1.25cqw,16px)]">
      {!view3d && <button className="btn whitespace-nowrap" disabled={!!busy} onClick={() => void convertHandwriting()}><Type size={18} /> Turn into text</button>}
      <button className="btn whitespace-nowrap" onClick={() => getEngine().deleteSelected()}><Trash2 size={18} /> Delete</button>
    </div>
  )
}

export function SlideBar() {
  const slides = useStore((s) => s.slides)
  if (!slides) return null
  return (
    <div data-ui className="tray right-[1.4cqw] top-[1.4cqw] items-center text-[clamp(12px,1.3cqw,17px)] font-semibold">
      <Key label="Previous slide" icon={ChevronLeft} disabled={slides.index === 0} onClick={() => void goToSlide(-1)} />
      <span className="min-w-[5em] text-center tabular-nums">{slides.index + 1} of {slides.count}</span>
      <Key label="Next slide" icon={ChevronRight} disabled={slides.index === slides.count - 1} onClick={() => void goToSlide(1)} />
      <Key label="Full screen" icon={Maximize} onClick={toggleFullscreen} />
      <Key label="Close slides" icon={X} onClick={closeSlides} />
    </div>
  )
}

export const toggleFullscreen = () =>
  void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})
