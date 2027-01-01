import { describe, expect, it } from 'vitest';
import { fallDamage } from '../src/core/fall';

describe('fall damage', () => {
  it('spares jumps and low walls', () => { for (const v of [0, 5.5, 9, 11]) expect(fallDamage(v)).toBe(0); });
  it('hurts from a roof and kills from a tower', () => { expect(fallDamage(15)).toBeGreaterThan(20); expect(fallDamage(15)).toBeLessThan(50); expect(fallDamage(21)).toBeGreaterThanOrEqual(100); expect(fallDamage(50)).toBeGreaterThan(100); });
  it('is softer in water but not from the sky', () => { expect(fallDamage(20, true)).toBe(0); expect(fallDamage(50, true)).toBeGreaterThan(100); });
});
