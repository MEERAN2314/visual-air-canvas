import { useEffect, useState } from 'react'
import { edit, endGame, FILLED, nextLetter, playGuess } from '../actions'
import { useStore, type Game } from '../store'

export function GameBar() {
  const game = useStore((s) => s.game)
  if (!game) return null
  return (
    <div data-ui className="absolute left-1/2 top-[1.4cqw] flex w-max max-w-[84cqw] -translate-x-1/2 flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-2xl bg-sun px-4 py-2 text-[clamp(12px,1.4cqw,18px)] font-semibold shadow-lg">
      {game.kind === 'guess' ? <Guess game={game} /> : <Trace game={game} />}
      <button className="btn !bg-white" onClick={endGame}>Finish</button>
    </div>
  )
}

function Guess({ game }: { game: Extract<Game, { kind: 'guess' }> }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [])
  const left = Math.max(0, Math.ceil((game.endsAt - now) / 1000))
  const playing = game.result === 'playing'
  return (
    <>
      <span>
        {game.result === 'won' ? <>Guessed it: <b>{game.word}</b>!</>
          : game.result === 'lost' ? <>Time’s up. It was <b>{game.word}</b>.</>
          : <>Draw <b className="text-[1.3em]">{game.word}</b></>}
      </span>
      {playing && <span className="tabular-nums">{left}s</span>}
      {playing && <span className="font-normal">{game.guesses.length ? `Is it ${game.guesses.join(', ')}?` : 'Waiting for your first line…'}</span>}
      <span>Score {game.score}</span>
      <button className="btn go" onClick={() => void playGuess()}>{playing ? 'Skip' : 'Next word'}</button>
    </>
  )
}

function Trace({ game }: { game: Extract<Game, { kind: 'trace' }> }) {
  return (
    <>
      <span>
        {game.done ? <>Great <b>{game.letter}</b>!</>
          : game.coverage > FILLED ? 'All filled, but a bit outside the lines. Clear it and try again.'
          : <>Colour in the <b>{game.letter}</b></>}
      </span>
      <progress value={Math.min(game.coverage / FILLED, 1)} aria-label="Letter filled in" className="h-3 w-[14cqw] accent-pen" />
      <button className="btn !bg-white" onClick={() => edit('clear')}>Clear</button>
      <button className={`btn ${game.done ? 'go' : '!bg-white'}`} onClick={() => nextLetter(game.letter)}>
        {game.done ? 'Next' : 'Skip'}
      </button>
    </>
  )
}
