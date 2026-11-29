/**
 * Cursor physics: a critically damped spring chases the target, so the cursor
 * eases in when you start moving and glides to a stop (no overshoot) — like a car.
 */
export class CursorSim {
  x = 0
  y = 0
  private vx = 0
  private vy = 0

  snap(x: number, y: number): void {
    this.x = x
    this.y = y
    this.vx = this.vy = 0
  }

  /** drag: 0 = nearly direct, 1 = heavy. Returns true if the cursor is still moving. */
  step(tx: number, ty: number, dt: number, drag: number): boolean {
    const w = 60 * Math.pow(0.1, drag) // natural frequency, 60 → 6 rad/s
    const n = Math.max(1, Math.ceil(dt / 0.004))
    const h = dt / n
    for (let i = 0; i < n; i++) {
      this.vx += (w * w * (tx - this.x) - 2 * w * this.vx) * h
      this.vy += (w * w * (ty - this.y) - 2 * w * this.vy) * h
      this.x += this.vx * h
      this.y += this.vy * h
    }
    return (
      Math.abs(tx - this.x) > 2e-5 ||
      Math.abs(ty - this.y) > 2e-5 ||
      Math.abs(this.vx) > 1e-4 ||
      Math.abs(this.vy) > 1e-4
    )
  }
}
