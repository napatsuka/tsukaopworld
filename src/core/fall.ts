/** Health lost on landing at `v` metres per second. Up to a high wall nothing happens, from the second floor it hurts, and from about the sixth nobody walks away. */
export function fallDamage(v: number, water = false, spring = false) { const safe = water ? 22 : spring ? 20 : 11, x = (v - safe) / (water ? 17 : 9.5); return x <= 0 ? 0 : 100 * x ** 1.35; }
