import { expect, test } from 'vitest';
import { Sharpness, pixelRatio } from '../src/core/sharp';

const run = (s: Sharpness, sec: number, frame: (k: number) => number) => { for (let t = 0; t < sec;) { const f = frame(s.scale); s.step(f); t += f; } return s.scale; };
test('a phone is as sharp on its side as upright, and sharper at higher quality', () => {
  const a = pixelRatio(390, 760, 3, 'low', true), b = pixelRatio(844, 351, 3, 'low', true); expect(Math.abs(a - b)).toBeLessThan(.05); expect(b).toBeGreaterThan(1.7);
  expect(pixelRatio(844, 351, 3, 'mid', true)).toBeGreaterThan(b); expect(pixelRatio(844, 351, 3, 'high', true)).toBeGreaterThan(pixelRatio(844, 351, 3, 'mid', true)); expect(pixelRatio(844, 351, 1.5, 'high', true)).toBe(1.5);
});
test('a 30 Hz battery mode keeps the full picture', () => expect(run(new Sharpness(.64, 1 / 28), 120, () => 1 / 30)).toBe(1));
test('slow because of the processor: fewer pixels do not help, so they come back', () => expect(run(new Sharpness(.64, 1 / 28), 60, () => 1 / 20)).toBe(1));
test('slow because of the pixels: goes down, but never below the floor', () => { const s = run(new Sharpness(.64, 1 / 28), 60, k => .06 * k * k); expect(s).toBeLessThan(.8); expect(s).toBeGreaterThanOrEqual(.64); });
test('recovers when the load is gone', () => { const s = new Sharpness(.55, 1 / 40); run(s, 20, k => .05 * k * k); expect(s.scale).toBeLessThan(.9); expect(run(s, 200, () => 1 / 60)).toBe(1); });
