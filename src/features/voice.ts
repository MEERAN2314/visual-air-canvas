import { listen, load } from './ai'

const RATE = 16000

function resample(input: Float32Array, from: number) {
  const out = new Float32Array(Math.floor((input.length * RATE) / from))
  for (let i = 0; i < out.length; i++) {
    // Average the source samples each output covers, which also filters out aliasing.
    const a = Math.floor((i * from) / RATE)
    const b = Math.max(a + 1, Math.floor(((i + 1) * from) / RATE))
    let sum = 0
    for (let j = a; j < b; j++) sum += input[j] ?? 0
    out[i] = sum / (b - a)
  }
  return out
}

/** Listens for short phrases and reports each one as text. Returns a function that stops listening. */
export async function startVoice(onPhrase: (text: string) => void): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
  })
  const ctx = new AudioContext()
  const stop = () => {
    stream.getTracks().forEach((t) => t.stop())
    void ctx.close()
  }
  try {
    await Promise.all([load('listen'), ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}mic-worklet.js`)])
  } catch (e) {
    stop()
    throw e
  }
  const tap = new AudioWorkletNode(ctx, 'mic-tap', { numberOfOutputs: 0 })
  ctx.createMediaStreamSource(stream).connect(tap)

  let floor = 0.004 // running estimate of background noise
  let phrase: Float32Array[] = []
  let quiet = 0
  let talking = false
  let busy = false
  tap.port.onmessage = async ({ data }: MessageEvent<Float32Array>) => {
    const level = Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length)
    const loud = level > Math.max(0.012, floor * 3)
    if (!loud) floor = floor * 0.95 + level * 0.05
    phrase.push(data)
    if (loud) {
      talking = true
      quiet = 0
    } else quiet++
    // Keep a little audio from before speech so first sounds aren't clipped.
    if (!talking) return void (phrase = phrase.slice(-3))
    if (quiet < 4 && phrase.length < 40) return
    const all = phrase
    phrase = []
    talking = false
    if (busy || all.length - quiet < 4) return
    busy = true
    const joined = new Float32Array(all.reduce((s, c) => s + c.length, 0))
    all.reduce((at, c) => (joined.set(c, at), at + c.length), 0)
    try {
      onPhrase(await listen(resample(joined, ctx.sampleRate)))
    } catch (e) {
      console.error(e)
    } finally {
      busy = false
    }
  }
  return stop
}
