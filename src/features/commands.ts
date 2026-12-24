import type { Background, Brush, Tool } from '../engine/types'

export const COLORS = [
  { name: 'black', hex: '#16181d' },
  { name: 'white', hex: '#ffffff' },
  { name: 'red', hex: '#e5322d' },
  { name: 'orange', hex: '#ff8a1f' },
  { name: 'yellow', hex: '#ffd21f' },
  { name: 'green', hex: '#1fa35c' },
  { name: 'blue', hex: '#2457f5' },
  { name: 'pink', hex: '#ff5fa2' },
] as const

export type Command =
  | { do: 'undo' | 'redo' | 'clear' | 'save' | 'replay' | 'bigger' | 'smaller' | 'next' | 'previous' }
  | { do: 'color'; value: string }
  | { do: 'brush'; value: Brush }
  | { do: 'tool'; value: Tool }
  | { do: 'background'; value: Background }

// Extra spellings are how the speech model actually mishears these words.
const WORDS: [RegExp, Command][] = [
  [/\b(undo|(on|un) do)\b/, { do: 'undo' }],
  [/\bredo\b/, { do: 'redo' }],
  [/\bclear\b/, { do: 'clear' }],
  [/\bsave\b/, { do: 'save' }],
  [/\b(replay|play back)\b/, { do: 'replay' }],
  [/\b(bigger|thicker|sicker)\b/, { do: 'bigger' }],
  [/\b(smaller|thinner)\b/, { do: 'smaller' }],
  [/\bnext\b/, { do: 'next' }],
  [/\b(previous|back)\b/, { do: 'previous' }],
  [/\bwhite ?board\b/, { do: 'background', value: 'whiteboard' }],
  [/\b(black|chalk) ?board\b/, { do: 'background', value: 'blackboard' }],
  [/\b(camera|webcam)\b/, { do: 'background', value: 'webcam' }],
  [/\b(eraser?|rubber)\b/, { do: 'tool', value: 'erase' }],
  [/\b(select|move)\b/, { do: 'tool', value: 'select' }],
  [/\bdraw\b/, { do: 'tool', value: 'draw' }],
  [/\bpen\b/, { do: 'brush', value: 'pen' }],
  [/\b(marker|maka|marca)\b/, { do: 'brush', value: 'marker' }],
  [/\b(neon|nian|ninn?)\b/, { do: 'brush', value: 'neon' }],
  [/\bcalligraphy\b/, { do: 'brush', value: 'calligraphy' }],
  [/\brainbow\b/, { do: 'brush', value: 'rainbow' }],
]

/** Finds the commands in a spoken phrase, in the order they were said: "red neon" gives two. */
export function parseCommands(speech: string): Command[] {
  let text = speech.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ')
  // More than a few words is conversation, not a command.
  if (text.trim().split(' ').length > 6) return []
  const found: { at: number; cmd: Command }[] = []
  const take = (re: RegExp, cmd: Command) => {
    const m = re.exec(text)
    if (!m) return
    found.push({ at: m.index, cmd })
    text = text.slice(0, m.index) + ' '.repeat(m[0].length) + text.slice(m.index + m[0].length)
  }
  for (const [re, cmd] of WORDS) take(re, cmd)
  for (const c of COLORS) take(new RegExp(`\\b${c.name}\\b`), { do: 'color', value: c.hex })
  return found.sort((a, b) => a.at - b.at).map((f) => f.cmd)
}
