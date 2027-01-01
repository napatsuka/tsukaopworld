import { clamp, mulberry, smooth } from '../core/math';
import { AIR, ISLAND } from './layout';

/** The shape of the land around the flat, built-up plates: beaches, headlands, islets and the hills to the west and north. */
const SEA = -1.6, lat = new Float32Array(65536), lr = mulberry(77); for (let i = 0; i < 65536; i++) lat[i] = lr();
export const noise = (x: number, z: number) => { const a = Math.floor(x), b = Math.floor(z), u = x - a, v = z - b, p = u * u * u * (u * (u * 6 - 15) + 10), q = v * v * v * (v * (v * 6 - 15) + 10), L = (i: number, j: number) => lat[((i & 255) << 8) | (j & 255)]; return (L(a, b) * (1 - p) + L(a + 1, b) * p) * (1 - q) + (L(a, b + 1) * (1 - p) + L(a + 1, b + 1) * p) * q; };
/** Ridged noise whose detail fades in the valleys, which reads as eroded rock. */
const ridge = (x: number, z: number) => { let s = 0, a = .55, w = 1, f = 1; for (let o = 0; o < 5; o++) { let n = 1 - Math.abs(noise(x * f + o * 17.3, z * f - o * 9.1) * 2 - 1); n *= n * w; w = clamp(n * 1.9, 0, 1); s += n * a; a *= .48; f *= 2.07; } return s; };
export function mountain(x: number, z: number) {
  const dx = Math.max(-540 - x, 0), dz = Math.max(-540 - z, 0), d = Math.hypot(dx, dz); if (d === 0) return -99; const wx = x + (noise(x * .009, z * .009) - .5) * 90, wz = z + (noise(x * .009 + 40, z * .009) - .5) * 90, R = ridge(wx * .0042, wz * .0042), hill = noise(x * .02, z * .02), up = smooth(10, 330, d);
  const w = (noise(x * .012 + 7, z * .012) - .5) * 190, fall = (1 - smooth(500, 760, z + w)) * (1 - smooth(420, 720, x + w)) * smooth(-1490, -1230, x + w * .7) * smooth(-1490, -1230, z + w * .7); return -8 + (8 + up * (46 + R * 205) + smooth(0, 40, d) * (hill * 14 - 2) + smooth(20, 90, d) * noise(x * .06, z * .06) * 5) * fall;
}
/** Islets: centre, radius, height of the hill. */
export const ISLETS: [number, number, number, number][] = [[700, -345, 52, 7], [1395, -190, 150, 52], [712, 420, 34, 4], [205, 905, 105, 34], [905, -520, 70, 16]];
const PLATES: { r: number[]; w: (cx: number, cz: number, ax: number, az: number) => number }[] = [
  { r: [-540, -540, 516, 520], w: (cx, cz, ax, az) => { const e = 71 + 34 * (noise(cz * .0085 + 3, 1.5) - .42) + 14 * (noise(cz * .03, 8) - .5), s = 5 + 205 * smooth(170, 335, cx) * (1 - .6 * smooth(400, 530, cx)) * (.75 + .5 * noise(cx * .014, 5)), n = 20 + 45 * smooth(300, 500, cx), side = az > 0 ? s : az < 0 ? n : e, k = ax * ax / (ax * ax + az * az || 1); return cx < 516 ? side : e * k + side * (1 - k); } },
  { r: [ISLAND.x0, ISLAND.z0, ISLAND.x1, ISLAND.z1], w: (cx, cz, ax, az) => { const a = Math.atan2(az, ax || 1e-6), open = cx <= ISLAND.x0 && cz > -86 && cz < 84 ? 0 : 1; return 7 + 46 * open * noise(Math.cos(a) * 1.7 + cx * .013, Math.sin(a) * 1.7 + cz * .013); } },
  { r: [AIR.x0, AIR.z0, AIR.x1, AIR.z1], w: (cx, cz, ax, az) => { const a = Math.atan2(az, ax || 1e-6); return 8 + 62 * Math.pow(noise(Math.cos(a) + cx * .009 + 20, Math.sin(a) + cz * .012), 1.3); } },
];
/** How far (x, z) lies inside the shoreline in metres (negative = out at sea) and how much hill there is. */
export function coast(x: number, z: number) {
  let s = -999, h = 0; const rough = 13 * (noise(x * .034 + 50, z * .034) - .5) + 5 * (noise(x * .11, z * .11 + 9) - .5);
  for (const { r, w } of PLATES) { const cx = clamp(x, r[0], r[2]), cz = clamp(z, r[1], r[3]), d = Math.hypot(x - cx, z - cz); if (d > 330) continue; const W = w(cx, cz, x - cx, z - cz), q = W - d + rough * Math.min(1, W / 40) * smooth(0, 25, d); if (q > s) { s = q; h = smooth(26, 100, q) * smooth(18, 85, d) * (5 + 15 * noise(x * .017, z * .017 + 3)); } }
  for (const [ix, iz, R, H] of ISLETS) { const dx = x - ix, dz = z - iz, d = Math.hypot(dx, dz); if (d > R + 130) continue; const a = Math.atan2(dz, dx), q = R * (.62 + .62 * noise(Math.cos(a) * 1.4 + ix, Math.sin(a) * 1.4 + iz)) - d + rough * .8; if (q > s) { s = q; h = smooth(8, R * .85, q) * H * (.55 + .8 * noise(x * .025, z * .025)); } }
  return { s, h };
}
/** Terrain height outside the plates. */
export function groundAt(x: number, z: number) { const c = coast(x, z); return Math.max(c.s > 0 ? SEA + 1.5 * (1 - Math.exp(-c.s / 20)) + c.h : Math.max(-9.4, SEA + c.s * .085), mountain(x, z)); }
export const onPlate = (x: number, z: number, m = 0) => PLATES.some(({ r }) => x > r[0] + m && x < r[2] - m && z > r[1] + m && z < r[3] - m);
/** 1 where the ground is beach, 0 where it is overgrown. */
export function sandy(x: number, z: number) { const c = coast(x, z); if (x > 500 && x < 640 && z > -560 && z < 530) return 1; if (x < -540 || z < -540) { let sea = false; for (const [a, b] of [[80, 0], [-80, 0], [0, 80], [0, -80]]) if (!onPlate(x + a, z + b) && groundAt(x + a, z + b) < SEA) sea = true; return sea ? 1 : 0; } return 1 - smooth(-7, 7, c.s - 22 - 34 * noise(x * .022 + 11, z * .022)); }
/** Distance from the waterline for the sea shader, packed into bytes: 128 = shore, one step = 0.75 m. */
export const COAST = { x0: -1640, z0: -1640, w: 3500, h: 2940, step: 7 };
export function coastMap() {
  const W = COAST.w / COAST.step, H = COAST.h / COAST.step, d = new Uint8Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = COAST.x0 + (i + .5) * COAST.step, z = COAST.z0 + (j + .5) * COAST.step; let s = coast(x, z).s; if (x < -540 || z < -540) { const m = mountain(x, z); s = Math.max(s, (m - SEA) * 12); } d[j * W + i] = clamp(128 + s / .75, 0, 255); } return { d, W, H };
}
