import { describe, expect, it } from 'vitest';
import { dutyOf, footAt, ride, strideOf, type Foot } from '../src/entities/gait';
import { smooth } from '../src/core/math';

const foot = (p: number, v: number): Foot => footAt(p, v, smooth(2.2, 3.6, v), strideOf(v), .08, { x: 0, y: 0, a: 0, load: 0 });
describe('gait', () => {
  it('moves a flat foot backwards exactly as fast as the body moves forward', () => { for (const v of [1.4, 5.3, 7.4]) { const S = strideOf(v), r = smooth(2.2, 3.6, v), p = dutyOf(v, r) * .35, d = .01; expect((foot(p, v).x - foot(p + d, v).x) / (d * S)).toBeCloseTo(1, 3); expect(foot(p, v).y).toBeCloseTo(.08, 3); } });
  it('never jumps between frames', () => { for (const v of [.5, 1.4, 3, 5.3, 7.4]) for (let i = 0; i < 400; i++) { const a = foot(i / 400, v), b = foot((i + 1) / 400, v); expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(.06); } });
  it('carries the body without a jolt', () => { for (const v of [.8, 1.55, 2, 2.6, 3.2, 4.5, 6.4, 9]) { const h = Array.from({ length: 60 }, (_, i) => ride(i * v / strideOf(v) / 60, v, smooth(2.2, 3.6, v), strideOf(v), .08, .85, .02, .95)); for (let i = 2; i < 60; i++) expect(Math.abs(h[i] - 2 * h[i - 1] + h[i - 2])).toBeLessThan(.008); expect(Math.max(...h) - Math.min(...h)).toBeLessThan(.09); expect(Math.min(...h)).toBeGreaterThan(.83); } });
  it('has both feet off the ground at some point only when running', () => { const air = (v: number) => dutyOf(v, smooth(2.2, 3.6, v)) < .5; expect(air(1.4)).toBe(false); expect(air(5.3)).toBe(true); });
});
