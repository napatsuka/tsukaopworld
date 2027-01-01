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
