// Passes raw microphone samples to the page in ~128 ms blocks.
class MicTap extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buf = new Float32Array(Math.round(sampleRate * 0.128))
    this.n = 0
  }
  process([input]) {
    const ch = input[0]
    if (ch) {
      for (const v of ch) {
        this.buf[this.n++] = v
        if (this.n === this.buf.length) {
          this.port.postMessage(this.buf.slice())
          this.n = 0
        }
      }
    }
    return true
  }
}
registerProcessor('mic-tap', MicTap)
