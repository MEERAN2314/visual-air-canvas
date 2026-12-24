/** One Euro filter: heavy smoothing when slow (no jitter), light when fast (no lag). */
export class OneEuro {
  private x: number | null = null
  private dx = 0
  private t = 0
  constructor(
    private minCutoff = 1.6,
    private beta = 0.012,
    private dCutoff = 1,
  ) {}

  reset() {
    this.x = null
    this.dx = 0
  }

  filter(value: number, tMs: number) {
    if (this.x === null) {
      this.x = value
      this.t = tMs
      return value
    }
    const dt = Math.max((tMs - this.t) / 1000, 1e-3)
    this.t = tMs
    const a = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
    this.dx += a(this.dCutoff) * ((value - this.x) / dt - this.dx)
    this.x += a(this.minCutoff + this.beta * Math.abs(this.dx)) * (value - this.x)
    return this.x
  }
}
