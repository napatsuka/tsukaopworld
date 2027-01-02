/** Pixels the phone draws per level of quality. A budget, not a factor, so that turning the phone never changes how sharp it looks. */
const BUDGET = { low: 1.05e6, mid: 1.45e6, high: 2.1e6 };
export type Quality = keyof typeof BUDGET;
/** Drawn pixels per CSS pixel, before the adjustment below. */
export function pixelRatio(w: number, h: number, dpr: number, q: Quality, touch: boolean) {
  if (!touch) return Math.min(dpr, q === 'high' ? 1.5 : q === 'mid' ? 1 : .8);
  return Math.min(dpr, Math.max(1, Math.sqrt(BUDGET[q] / Math.max(1, w * h))));
}
/** Lowers the drawn resolution while the machine can't keep up. If fewer pixels bring nothing (a 30 Hz battery mode, a busy processor) the picture gets its sharpness back. */
export class Sharpness {
  scale = 1; private t = 0; private n = 0; private before = 0; private good = 0; private rest = 0; private top = 1; private raised = 99;
  constructor(private min = .55, private limit = 1 / 40) {}
  /** Fewer pixels can't help any further. */
  get stuck() { return this.rest > 0 || this.scale <= this.min + .001; }
  /** One frame of `raw` seconds. True when the scale has changed. */
  step(raw: number) {
    if (raw >= .2) return false; this.t += raw; this.n++; this.raised += raw; this.rest = Math.max(0, this.rest - raw); if (this.t < 2.5) return false;
    const avg = this.t / this.n, old = this.scale; this.t = this.n = 0;
    if (this.before && avg > this.before * .94) { this.scale = Math.min(this.top, this.scale + .12); this.before = 0; this.rest = 90; this.good = 0; return this.scale !== old; }
    this.before = 0;
    if (avg > this.limit) { this.good = 0; if (this.rest > 0 || this.scale <= this.min + .001) return false; if (this.raised < 12) this.top = Math.max(this.min, this.scale - .12); this.before = avg; this.scale = Math.max(this.min, this.scale - .12); }
    else if ((this.good += 2.5) >= 25 && this.scale < this.top) { this.good = 0; this.raised = 0; this.scale = Math.min(this.top, this.scale + .12); }
    return this.scale !== old;
  }
}
/** Keeps a phone cool. Never more than 60 pictures a second, and an even 30 once 60 can't be held: a phone that runs flat out gets hot, and a hot phone gets slower and slower. */
export class Pace {
  cap = 60; /** Steps of detail given up, 0 to 2. */ level = 0; private t = 0; private n = 0; private bad = 0; private held = 0; private wait = 120;
  /** Is it too early to draw the next picture? `ms` since the last one. */
  early(ms: number) { return ms < 1000 / this.cap - 4; }
  /** One drawn frame. `stuck`: a coarser picture can't help any more. True when the level has changed. */
  step(raw: number, stuck: boolean) {
    if (raw >= .2) return false; this.t += raw; this.n++; if (this.t < 3) return false; const avg = this.t / this.n; this.t = this.n = 0;
    if (this.cap === 60) { this.bad = avg > 1 / 48 ? this.bad + 1 : 0; if (this.bad > 1) { this.cap = 30; this.bad = this.held = 0; } return false; }
    this.held += 3; if (avg > 1 / 27) { this.held = 0; if (stuck && ++this.bad > 2 && this.level < 2) { this.bad = 0; this.level++; return true; } return false; }
    this.bad = 0; if (this.held >= this.wait && this.level === 0) { this.cap = 60; this.held = 0; this.wait *= 2; } return false;
  }
}
