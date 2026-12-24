import {
  Box, ChevronLeft, CircleHelp, ChevronRight, Download, Eraser, Gamepad2, Image, Maximize, Mic, MousePointer2, Pencil,
  Play, Presentation, Redo2, Rotate3d, Settings, Trash2, Type, Undo2, X, type LucideIcon,
} from 'lucide-react'
import { closeSlides, convertHandwriting, edit, getEngine, goToSlide } from '../actions'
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
    </div>
  )
}
