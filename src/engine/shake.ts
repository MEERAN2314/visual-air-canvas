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
}
