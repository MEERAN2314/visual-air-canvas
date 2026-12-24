/**
 * Moves the whole picture. Kicks are single hits that spring back; rumbles last only as long as
 * they are asked for every frame.
 */
export class Shaker {
  private x = { p: 0, v: 0 }
  private y = { p: 0, v: 0 }
  private turn = { p: 0, v: 0 }
  private zoom = { p: 0, v: 0 }
  private want = { size: 0, hz: 10, ax: 1, ay: 1 }
  private rumbling = { size: 0, hz: 10, ax: 1, ay: 1 }
  private phase = 0

  /** `off` when the person's system asks for reduced motion. */
  constructor(private off: boolean) {}

  /** Speeds: stage units, radians and scale per second. */
  kick(x: number, y: number, turn = 0, zoom = 0) {
    this.x.v += x
    this.y.v += y
    this.turn.v += turn
    this.zoom.v += zoom
  }

  /** `size` in stage units. The strongest rumble asked for in a frame wins. */
  rumble(size: number, hz: number, ax = 1, ay = 1) {
    if (size > this.want.size) this.want = { size, hz, ax, ay }
  }

  /** CSS transform for this frame. */
  step(dt: number): string {
    if (this.off) return ''
    const r = this.rumbling
    if (this.want.size) Object.assign(r, this.want, { size: r.size + (this.want.size - r.size) * Math.min(dt * 14, 1) })
    else r.size *= Math.exp(-dt * 9)
    this.want = { size: 0, hz: 10, ax: 1, ay: 1 }
    this.phase += dt * r.hz * Math.PI * 2

    const h = dt / 2
    for (let i = 0; i < 2; i++) {
      for (const s of [this.x, this.y, this.turn, this.zoom]) {
        s.v += (-560 * s.p - 17 * s.v) * h
        s.p += s.v * h
      }
    }
    const cap = (n: number, max: number) => Math.max(-max, Math.min(max, n))
    const a = this.phase
    const x = cap(this.x.p, 60) + r.size * r.ax * (Math.sin(a) + 0.5 * Math.sin(a * 1.73 + 1))
    const y = cap(this.y.p, 45) + r.size * r.ay * (Math.sin(a * 1.21 + 2) + 0.5 * Math.sin(a * 1.9))
    const turn = cap(this.turn.p, 0.05)
    const zoom = cap(this.zoom.p, 0.12)
    if (Math.abs(x) + Math.abs(y) < 0.15 && Math.abs(turn) < 0.0003 && Math.abs(zoom) < 0.0005) return ''
    // Enlarge just enough that the picture's edges never come into view.
    const cover = 1 + 2 * Math.max(Math.abs(x) / 1280, Math.abs(y) / 720) + Math.abs(turn) * 1.8 + Math.max(zoom, 0)
    return `translate(${(x / 12.8).toFixed(3)}%, ${(y / 7.2).toFixed(3)}%) rotate(${turn.toFixed(4)}rad) scale(${cover.toFixed(4)})`
  }
}
