import { expect, test } from 'vitest';
import { Pace, Sharpness, pixelRatio } from '../src/core/sharp';

const run = (s: Sharpness, sec: number, frame: (k: number) => number) => { for (let t = 0; t < sec;) { const f = frame(s.scale); s.step(f); t += f; } return s.scale; };
test('a phone is as sharp on its side as upright, and sharper at higher quality', () => {
  const a = pixelRatio(390, 760, 3, 'low', true), b = pixelRatio(844, 351, 3, 'low', true); expect(Math.abs(a - b)).toBeLessThan(.05); expect(b).toBeGreaterThan(1.7);
  expect(pixelRatio(844, 351, 3, 'mid', true)).toBeGreaterThan(b); expect(pixelRatio(844, 351, 3, 'high', true)).toBeGreaterThan(pixelRatio(844, 351, 3, 'mid', true)); expect(pixelRatio(844, 351, 1.5, 'high', true)).toBe(1.5);
});
test('a 30 Hz battery mode keeps the full picture', () => expect(run(new Sharpness(.64, 1 / 28), 120, () => 1 / 30)).toBe(1));
test('slow because of the processor: fewer pixels do not help, so they come back', () => expect(run(new Sharpness(.64, 1 / 28), 60, () => 1 / 20)).toBe(1));
test('slow because of the pixels: goes down, but never below the floor', () => { const s = run(new Sharpness(.64, 1 / 28), 60, k => .06 * k * k); expect(s).toBeLessThan(.8); expect(s).toBeGreaterThanOrEqual(.64); });
test('recovers when the load is gone', () => { const s = new Sharpness(.55, 1 / 40); run(s, 20, k => .05 * k * k); expect(s.scale).toBeLessThan(.9); expect(run(s, 200, () => 1 / 60)).toBe(1); });
const pace = (p: Pace, sec: number, frame: () => number, stuck = false) => { for (let t = 0; t < sec;) { const f = Math.max(frame(), 1 / p.cap); p.step(f, stuck); t += f; } return p; };
test('a 120 Hz screen gets 60 pictures a second, and 30 once 60 is too much', () => { const p = new Pace(); expect(p.early(8.3)).toBe(true); expect(p.early(16.6)).toBe(false); pace(p, 20, () => 1 / 41); expect(p.cap).toBe(30); expect(p.early(16.7)).toBe(true); expect(p.early(33.2)).toBe(false); });
test('a phone that holds 60 keeps 60, and a cooled one gets it back', () => { expect(pace(new Pace(), 300, () => 1 / 60).cap).toBe(60); const p = pace(new Pace(), 20, () => 1 / 35); expect(pace(p, 140, () => 1 / 90).cap).toBe(60); });
test('detail goes only when 30 is too much and a coarser picture does not help', () => { expect(pace(new Pace(), 60, () => 1 / 31, true).level).toBe(0); expect(pace(new Pace(), 60, () => 1 / 20, false).level).toBe(0); expect(pace(new Pace(), 60, () => 1 / 20, true).level).toBe(2); });
