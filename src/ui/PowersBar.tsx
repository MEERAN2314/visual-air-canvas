import { ChevronDown, Download, Hand, X } from 'lucide-react'
import { useState } from 'react'
import { getEngine, stopPowers } from '../actions'
import type { Power } from '../engine/poses'
import { useStore } from '../store'

/** Bits are thumb, index, middle, ring, little finger. */
const SIGNS: { id: Power; name: string; how: string; hands: string[]; color: string }[] = [
  { id: 'fire', name: 'Fire', how: 'Make a fist', hands: ['00000'], color: '#ff8a1f' },
  { id: 'blast', name: 'Shockwave', how: 'Fist, then open', hands: ['00000', '11111'], color: '#ffd21f' },
  { id: 'shield', name: 'Shield', how: 'Open palm', hands: ['11111'], color: '#ffb35c' },
  { id: 'lightning', name: 'Lightning', how: 'Point, thumb in', hands: ['01000'], color: '#8fb0ff' },
  { id: 'laser', name: 'Laser', how: 'Point, thumb out', hands: ['11000'], color: '#ff7a96' },
  { id: 'ice', name: 'Ice', how: 'Two fingers', hands: ['01100'], color: '#a6e8ff' },
  { id: 'claws', name: 'Claws', how: 'Three fingers', hands: ['01110'], color: '#7dffc4' },
  { id: 'web', name: 'Web', how: 'First and little', hands: ['01001'], color: '#ffffff' },
  { id: 'aura', name: 'Hero aura', how: 'Thumbs up', hands: ['10000'], color: '#ffd21f' },
  { id: 'kame', name: 'Kamehameha', how: 'Join hands, then push', hands: ['11111', '11111'], color: '#7fd8ff' },
  { id: 'bullets', name: 'Bullets', how: 'Flick finger off thumb', hands: ['01000'], color: '#6fe6ff' },
]

function Sign({ fingers }: { fingers: string }) {
  const [thumb, ...rest] = [...fingers].map((f) => f === '1')
  return (
    <svg viewBox="0 0 28 32" className="h-[2.3cqw] w-auto flex-none" fill="currentColor" aria-hidden>
      {rest.map((up, i) => (
        <rect key={i} x={7 + i * 5} y={up ? [4, 2, 3, 6][i] : 14} width="4" height={up ? 18 : 6} rx="2" />
      ))}
      <rect x="7" y="17" width="19" height="13" rx="5" />
      {thumb ? <rect x="1" y="12" width="4.5" height="14" rx="2.2" transform="rotate(-28 3 24)" /> : <rect x="6" y="20" width="12" height="4.5" rx="2.2" stroke="#16181d" strokeWidth="1.2" />}
    </svg>
  )
}

export function PowersBar() {
  const active = useStore((s) => s.activePowers).split(' ')
  const [open, setOpen] = useState(true)
  const button = 'btn !min-h-0 !bg-white !px-[.8cqw] !py-[.5cqw] text-ink whitespace-nowrap'
  return (
    <div data-ui className="absolute bottom-[1.4cqw] left-[1.4cqw] flex max-w-[90cqw] items-stretch gap-[.6cqw] rounded-2xl bg-ink p-[.6cqw] text-white shadow-lg">
      {open && (
        <ul className="grid grid-cols-6 gap-[.25cqw]" aria-label="Hand signs">
          {SIGNS.map((s) => {
            const on = active.includes(s.id)
            return (
              <li
                key={s.id} aria-current={on || undefined}
                className="flex w-[12.6cqw] items-center gap-[.4cqw] rounded-lg px-[.5cqw] py-[.4cqw] leading-tight transition-colors"
                style={on ? { background: s.color, color: '#16181d' } : undefined}
              >
                <span className="flex">{s.hands.map((h, i) => <Sign key={i} fingers={h} />)}</span>
                <span className="min-w-0">
                  <b className="block text-[clamp(8px,1.05cqw,14px)]">{s.name}</b>
                  <span className="block text-[clamp(7px,.92cqw,12px)]">{s.how}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      <div className={`flex justify-center gap-[.35cqw] text-[clamp(8px,1cqw,14px)] ${open ? 'flex-col' : ''}`}>
        <button className={button} onClick={() => void getEngine().savePng()}><Download size={15} /> Photo</button>
        <button className={button} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <><ChevronDown size={15} /> Hide</> : <><Hand size={15} /> Hand signs</>}
        </button>
        <button className={button} onClick={stopPowers}><X size={15} /> Exit</button>
      </div>
    </div>
  )
}
