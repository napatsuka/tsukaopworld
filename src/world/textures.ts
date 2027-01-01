import * as THREE from 'three';
import { mulberry } from '../core/math';

/** Surface layers in the generated PBR texture arrays. */
export const L = { PLASTER: 0, BRICK: 1, CONCRETE: 2, ASPHALT: 3, PAVING: 4, GRASS: 5, SAND: 6, ROCK: 7, BARK: 8, TILE: 9, WOOD: 10, METAL: 11 } as const;
const N = 512, M = N - 1, LAYERS = 12;

/** Tileable value-noise fbm, normalised to 0..1. */
function fbm(freq: number, oct: number, seed: number, fy = freq): Float32Array {
  const out = new Float32Array(N * N); let amp = 1, sum = 0;
  for (let o = 0; o < oct; o++) {
    const fx = Math.min(freq << o, N), fz = Math.min(fy << o, N), r = mulberry(seed * 131 + o * 7), lat = new Float32Array(fx * fz); for (let i = 0; i < lat.length; i++) lat[i] = r();
    for (let y = 0; y < N; y++) { const v = y / N * fz, iy = v | 0, ty = v - iy, sy = ty * ty * (3 - 2 * ty), a = iy * fx, b = ((iy + 1) % fz) * fx; for (let x = 0; x < N; x++) { const u = x / N * fx, ix = u | 0, tx = u - ix, sx = tx * tx * (3 - 2 * tx), jx = (ix + 1) % fx, p = lat[a + ix] + (lat[a + jx] - lat[a + ix]) * sx, q = lat[b + ix] + (lat[b + jx] - lat[b + ix]) * sx; out[y * N + x] += (p + (q - p) * sy) * amp; } }
    sum += amp; amp *= .55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum; return out;
}
const st = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface Surfaces { albedo: THREE.DataArrayTexture; normal: THREE.DataArrayTexture }
let cache: Surfaces | null = null;
/** Builds every surface at start-up: rgb = colour multiplier (0.5 = unchanged), a = roughness; second array = normal.xy + cavity. */
export function surfaces(): Surfaces {
  if (cache) return cache;
  const A = new Uint8Array(N * N * 4 * LAYERS), B = new Uint8Array(N * N * 4 * LAYERS), n1 = fbm(3, 7, 1), n2 = fbm(12, 6, 2), n3 = fbm(64, 4, 3), n4 = fbm(256, 2, 4), str = fbm(48, 4, 5, 4), hor = fbm(3, 5, 6, 40); const rnd = mulberry(99), cell = new Float32Array(4096); for (let i = 0; i < 4096; i++) cell[i] = rnd();
  const layer = (k: number, bump: number, f: (i: number, x: number, y: number, o: number[]) => void) => {
    const h = new Float32Array(N * N), o = [0, 0, 0, 0, 0], a = k * N * N * 4;
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { f(i, x / N, y / N, o); h[i] = o[4]; for (let c = 0; c < 4; c++) A[a + i * 4 + c] = Math.min(255, Math.max(0, o[c] * (c < 3 ? 127.5 : 255))); }
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const dx = (h[y * N + ((x + 1) & M)] - h[y * N + ((x - 1) & M)]) * bump, dy = (h[((y + 1) & M) * N + x] - h[((y - 1) & M) * N + x]) * bump, l = 1 / Math.hypot(dx, dy, 1); B[a + i * 4] = 127.5 - dx * l * 127.5; B[a + i * 4 + 1] = 127.5 - dy * l * 127.5; B[a + i * 4 + 2] = Math.min(255, Math.max(0, h[i] * 255)); B[a + i * 4 + 3] = 255; }
  };
  const set = (o: number[], r: number, g: number, b: number, ro: number, h: number) => { o[0] = r; o[1] = g; o[2] = b; o[3] = ro; o[4] = h; };
  layer(L.PLASTER, 5, (i, _x, _y, o) => { const s = .84 + .32 * n1[i], c = 1 - .22 * st(.6, .72, n2[i]) * st(.5, .7, n1[i]); set(o, s * c, s * c * .99, s * c * .97, .86 + .1 * n3[i], .5 + (n3[i] - .5) * .5 + (n4[i] - .5) * .25); });
  layer(L.BRICK, 7, (i, x, y, o) => { const v = y * 24, r = v | 0, u = x * 8 + (r & 1) * .5, c = (u | 0) % 8, fx = u % 1, fy = v % 1, e = Math.min(fx, 1 - fx) * 3.1, d = Math.min(e, Math.min(fy, 1 - fy)) + (n3[i] - .5) * .09, m = st(.05, .13, d), t = cell[(r * 37 + c * 101) & 4095], k = (.68 + .55 * t) * (.8 + .4 * n2[i]) * (.86 + .28 * n4[i]); const w = t > .9 ? .72 : 1; set(o, (1.32 + .1 * n1[i]) * (1 - m) + k * w * m, 1.3 * (1 - m) + k * w * .97 * m, 1.26 * (1 - m) + k * w * .95 * m, .9, m * .7 + n3[i] * .25); });
  layer(L.CONCRETE, 5, (i, x, y, o) => { const s = .72 + .52 * n1[i] + .12 * (n4[i] - .5), pit = 1 - st(.7, .78, n3[i]), j = Math.min(1, Math.min(Math.abs(x - .5), Math.min(x, 1 - x)) * 170, Math.min(Math.abs(y - .5), Math.min(y, 1 - y)) * 170), q = st(.2, 1, j); set(o, s * (.75 + .25 * pit) * (.7 + .3 * q), s * (.75 + .25 * pit) * (.7 + .3 * q), s * .98 * (.75 + .25 * pit) * (.7 + .3 * q), .84, .4 + pit * .2 + q * .3 + n3[i] * .12); });
  layer(L.ASPHALT, 9, (i, _x, _y, o) => { const g = n4[i], sp = st(.72, .86, g) * .75 - st(.3, .18, g) * .35, s = .82 + .36 * n1[i] + sp + .2 * (n3[i] - .5); set(o, s, s * .995, s * .98, .82 + .14 * n3[i], .5 * g + .3 * n3[i]); });
  layer(L.PAVING, 6, (i, x, y, o) => { const u = x * 3, v = y * 3, fx = u % 1, fy = v % 1, d = Math.min(fx, 1 - fx, fy, 1 - fy), m = st(.006, .02, d), t = cell[((u | 0) * 17 + (v | 0) * 53 + 9) & 4095], s = (.82 + .22 * t) * (.8 + .4 * n1[i]) * (.92 + .16 * n4[i]) * (1 - .25 * st(.62, .75, n2[i])); set(o, s * (.45 + .55 * m), s * (.44 + .56 * m), s * (.42 + .58 * m), .84, m * .6 + n4[i] * .16 + n3[i] * .1); });
  { // grass: thousands of short blades splatted into a height/colour field
    const h = new Float32Array(N * N), t = new Float32Array(N * N), r = mulberry(5); for (let k = 0; k < 26000; k++) { let x = r() * N, y = r() * N; const a = r() * 6.28, l = 7 + r() * 12, c = r(), dx = Math.cos(a), dy = Math.sin(a); for (let q = 0; q < l; q++) { const i = ((y | 0) & M) * N + ((x | 0) & M), z = q / l * .8 + c * .2; if (z > h[i]) { h[i] = z; t[i] = c; } x = (x + dx + N) % N; y = (y + dy + N) % N; } }
    layer(L.GRASS, 3.4, (i, _x, _y, o) => { const s = (.38 + .85 * h[i]) * (.72 + .5 * n1[i]), dry = t[i] * .35 + st(.5, .8, n2[i]) * .3; set(o, s * (.86 + dry * .75), s * (1 + dry * .14), s * (.72 + dry * .15), .92, h[i] * .8); });
  }
  layer(L.SAND, 7, (i, _x, _y, o) => { const r = hor[i], s = .86 + .2 * n1[i] + .16 * (n4[i] - .5); set(o, s, s * .985, s * .95, .94, r * .7 + n4[i] * .16); });
  layer(L.ROCK, 12, (i, _x, _y, o) => { const r = 1 - Math.abs(n1[i] * 2 - 1), q = 1 - Math.abs(n2[i] * 2 - 1), s = .55 + .5 * r * q + .3 * n3[i]; set(o, s, s * .97, s * .92, .93, r * .5 + q * .4); });
  layer(L.BARK, 10, (i, _x, _y, o) => { const s = .5 + .85 * str[i] + .15 * (n4[i] - .5); set(o, s, s * .97, s * .93, .92, str[i]); });
  layer(L.TILE, 7, (i, x, y, o) => { const u = x * 5, v = y * 4, fx = u % 1, fy = v % 1, c = Math.sin(fx * Math.PI), t = cell[((u | 0) * 31 + (v | 0) * 7) & 4095], e = st(0, .1, fy) * st(0, .12, Math.min(fx, 1 - fx)), s = (.7 + .45 * t) * (.8 + .4 * n2[i]) * (.35 + .65 * e); set(o, s, s * .98, s * .95, .8, c * .6 + (1 - fy) * .3); });
  layer(L.WOOD, 7, (i, _x, y, o) => { const v = y * 8, fy = v % 1, m = st(.02, .07, Math.min(fy, 1 - fy)), t = cell[((v | 0) * 91) & 4095], s = (.7 + .42 * t) * (.72 + .56 * hor[i]) * (.25 + .75 * m); set(o, s, s * .98, s * .94, .8, m * .5 + hor[i] * .3); });
  layer(L.METAL, 3, (i, _x, _y, o) => { const r = st(.63, .72, n2[i]) * st(.48, .6, n1[i]), s = .88 + .24 * n1[i]; set(o, s * (1 - r) + r * .75, s * (1 - r) + r * .42, s * (1 - r) + r * .26, .42 + .45 * r + .12 * n3[i], .5 + (n3[i] - .5) * .1 + r * .14); });
  const mk = (d: Uint8Array) => { const t = new THREE.DataArrayTexture(d, N, N, LAYERS); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  return (cache = { albedo: mk(A), normal: mk(B) });
}

/** Alpha-cut foliage atlas: palm frond (top), two leaf clusters (bottom). */
export function leafAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d')!, r = mulberry(31);
  const leaf = (px: number, py: number, a: number, l: number, w: number, col: string) => { x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = col; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * .4, -w, l, 0); x.quadraticCurveTo(l * .4, w, 0, 0); x.fill(); x.strokeStyle = 'rgba(210,225,150,.35)'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, 0); x.lineTo(l * .9, 0); x.stroke(); x.restore(); };
  for (let i = 0; i < 118; i++) { const t = i / 118, px = 20 + t * 975, L = 235 * Math.pow(Math.sin(Math.min(1, t * 1.25 + .16) * Math.PI * .62), .7) * (1 - Math.pow(t, 4) * .55); for (const s of [-1, 1]) leaf(px, 256, s * (1.18 - t * .75 + r() * .1), L * (.86 + r() * .2), 5.4, `hsl(${74 + r() * 20},${36 + r() * 14}%,${21 + r() * 15}%)`); }
  x.strokeStyle = '#8d8a4c'; x.lineWidth = 9; x.beginPath(); x.moveTo(0, 256); x.lineTo(800, 256); x.stroke(); x.lineWidth = 4; x.beginPath(); x.moveTo(780, 256); x.lineTo(1000, 256); x.stroke();
  for (let k = 0; k < 2; k++) { const ox = 256 + k * 512, oy = 768; x.save(); x.beginPath(); x.rect(k * 512 + 2, 514, 508, 508); x.clip(); x.strokeStyle = '#4b3a28'; for (let b = 0; b < 9; b++) { const a = b / 9 * 6.28 + r(); x.lineWidth = 2.6; x.beginPath(); x.moveTo(ox, oy); x.quadraticCurveTo(ox + Math.cos(a) * 90, oy + Math.sin(a) * 70, ox + Math.cos(a + .3) * 200, oy + Math.sin(a + .3) * 200); x.stroke(); } for (let i = 0; i < 1050; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 212; leaf(ox + Math.cos(a) * d, oy + Math.sin(a) * d, a + (r() - .5) * 2.4, 19 + r() * 17, 5.5 + r() * 3.5, `hsl(${(k ? 82 : 92) + r() * 24},${32 + r() * 18}%,${15 + (i / 1050) * 17 + r() * 8}%)`); } x.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; return t;
}
