// Combo chaining: traversal moves within the window add to the count; the count multiplies XP a little.
export const COMBO_WINDOW = 1.5;    // s between moves (paused while a move is in progress or you're running fast)
export const COMBO_RUN = 2.9;       // m/s: moving at least this fast keeps the window from running down
export const MULT_STEP = 0.1, MULT_MAX = 1.5;
export const IDLE_RESET = 0.5;      // s standing still ends the combo

export class Combo {
  constructor() { this.count = 0; this.timer = 0; this.idleT = 0; this.best = 0; this.moves = []; this.onChange = null; this.onLost = null; this.lostCount = 0; }
  get mult() { return Math.min(MULT_MAX, 1 + MULT_STEP * Math.max(0, this.count - 1)); }
  add(move) {
    if (this.count > 0 && this.timer > 0) this.count++;
    else { this.count = 1; this.moves = []; }
    this.timer = COMBO_WINDOW; this.idleT = 0; this.moves.push(move);
    this.best = Math.max(this.best, this.count);
    if (this.onChange) this.onChange(this.count, move);
  }
  end(reason = 'timeout') {
    const c = this.count;
    this.count = 0; this.timer = 0; this.idleT = 0; this.moves = [];
    if (c >= 2) { this.lostCount++; if (this.onLost) this.onLost(c, reason); }
    else if (this.onChange) this.onChange(0, null);
  }
  update(dt, { inMove, speed }) {
    if (this.count === 0) return;
    if (inMove || speed >= COMBO_RUN) { this.idleT = 0; return; }
    if (speed < 0.3) this.idleT += dt; else this.idleT = 0;
    this.timer -= dt;
    if (this.idleT >= IDLE_RESET) this.end('idle');
    else if (this.timer <= 0) this.end('timeout');
  }
}
