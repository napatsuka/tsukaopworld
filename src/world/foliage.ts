import * as THREE from 'three';
import { GeoBuilder, S } from './geo';
import { cityMat, makeLeafMaterial } from './materials';
import { mulberry } from '../core/math';
import { TOUCH, addTrees } from '../systems/lean';

type Kind = 'palm' | 'tree' | 'bush';
interface Spot { k: number; x: number; y: number; z: number; r: number; s: number; t?: [number, number, number] }
const VAR: Kind[] = ['palm', 'palm', 'palm', 'tree', 'tree', 'bush'];
class Cards { p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; i: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, c: number) { const l = Math.hypot(nx, ny, nz) || 1; this.p.push(x, y, z); this.n.push(nx / l, ny / l, nz / l); this.u.push(u, v); this.c.push(c, c, c * .96); return this.p.length / 3 - 1; }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; } }

/** Each variant is modelled once and instanced per map tile, so far-away tiles are culled. */
export class Foliage {
  private spots: Spot[] = [];
  add(kind: Kind, x: number, y: number, z: number, r: number, s: number, t?: [number, number, number]) { const o = VAR.map((k, i) => (k === kind ? i : -1)).filter(i => i >= 0); this.spots.push({ k: o[Math.floor(Math.abs(Math.sin(x * 12.9 + z * 78.2)) * 997) % o.length], x, y, z, r, s, t }); }
  private lod = 0;
  private palm(seed: number) {
    const r = mulberry(seed), w = new GeoBuilder(), c = new Cards(), H = 8 + seed % 3, lx = (r() - .5) * 1.6, lz = (r() - .5) * 1.6; let px = 0, pz = 0, y = -.2; const seg = [14, 8, 4][this.lod], side = [10, 6, 4][this.lod]; for (let i = 0; i < seg; i++) { const t = (i + 1) / seg, nx = lx * t * t, nz = lz * t * t, h = (H + .2) / seg; w.cyl(px, y, pz, (i ? .175 : .3) - .055 * t, .165 - .055 * t, h + .01, side, i % 2 ? '#86796a' : '#7a6d5f', S.BARK, 0, nx - px, nz - pz); px = nx; pz = nz; y += h; }
    w.cyl(px, y - .5, pz, .15, .24, .75, side, '#6d5a3f', S.BARK); const n = 30;
    for (let f = 0; f < n; f++) { const a = f * 2.39996 + r() * .3, up = 1.25 - f / n * 2.05, L = 2.7 + r() * .7, wd = [.62, .8, 1.15][this.lod], dead = f > n - 4, sg = 6; let x = px, yy = y + .15, z = pz, el = up; const rows: number[][] = []; for (let i = 0; i <= sg; i++) { const t = i / sg, ca = Math.cos(a), sa = Math.sin(a), dr = wd * .32; const mk = (s: number) => c.v(x - sa * wd * s, yy - Math.abs(s) * dr, z + ca * wd * s, ca * .45 - sa * s * .5, .85, sa * .45 + ca * s * .5, t, s * .5 * .49 + .75, dead ? 1.1 : .62 + t * .38 + r() * .1); rows.push([mk(-1), mk(0), mk(1)]); const st = L / sg; x += Math.cos(el) * ca * st; z += Math.cos(el) * sa * st; yy += Math.sin(el) * st; el -= .27 + t * .16; } const hop = this.lod ? 2 : 1; if (f % (this.lod + 1)) continue; for (let i = 0; i < sg; i += hop) for (let k = 0; k < 2; k++) { const A = rows[i], B = rows[i + hop]; c.i.push(A[k], A[k + 1], B[k + 1], A[k], B[k + 1], B[k]); } }
    return [w, c] as const;
  }
  private crown(c: Cards, r: () => number, cx: number, cy: number, cz: number, R: number, n: number, k: number) { for (let i = 0; i < n; i++) { const a = r() * 6.283, v = r() * 1.7 - .7, q = Math.sqrt(Math.max(0, 1 - v * v)), d = R * (.48 + .64 * Math.sqrt(r())), ox = Math.cos(a) * q, oz = Math.sin(a) * q, x = cx + ox * d, y = cy + v * d * .8, z = cz + oz * d, s0 = R * (.36 + r() * .2); let s = s0; const t1 = new THREE.Vector3(r() - .5, r() - .5, r() - .5).normalize(), nn = new THREE.Vector3(ox, v + .3, oz).normalize().addScaledVector(t1, .8).normalize(), T = new THREE.Vector3().crossVectors(nn, t1).normalize(), B = new THREE.Vector3().crossVectors(nn, T), sh = .5 + .5 * Math.min(1, d / R) * (.62 + .38 * (v * .5 + .5)), b = c.p.length / 3, hop = [1, 2, 5][this.lod]; if (i % hop) continue; s *= [1, 1.34, 1.95][this.lod]; for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.v(x + (T.x * u + B.x * w) * s, y + (T.y * u + B.y * w) * s, z + (T.z * u + B.z * w) * s, ox, v + .35, oz, (u * .5 + .5) * .49 + (k ? .505 : .005), (w * .5 + .5) * .49 + .005, sh); c.i.push(b, b + 1, b + 2, b, b + 2, b + 3); } }
  private tree(seed: number) { const r = mulberry(seed), w = new GeoBuilder(), c = new Cards(); w.cyl(0, -.2, 0, .24, .15, 2.6, [10, 6, 4][this.lod], '#665646', S.BARK); const k = seed % 2; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + r(), R = 1 + r() * .7, h = 3.4 + r() * 1.9, x = Math.cos(a) * R, z = Math.sin(a) * R; w.beam([0, 2.1, 0], [x * .9, h, z * .9], .1, '#665646', S.BARK); this.crown(c, r, x, h + .3, z, 1.35 + r() * .35, 46, k); } this.crown(c, r, 0, 5.3, 0, 1.6, 56, k); return [w, c] as const; }
  build(group: THREE.Group) {
    const leaf = makeLeafMaterial(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color(); const make = (lod: number) => { this.lod = lod; return VAR.map((k, i) => { if (k === 'palm') return this.palm(i + 7); if (k === 'tree') return this.tree(i + 20); const c = new Cards(); this.crown(c, mulberry(4), 0, .32, 0, .62, 64, 0); return [new GeoBuilder(), c] as const; }).map(([w, c]) => [w.empty ? null : w.build(), c.geo()] as const); }, all = (TOUCH ? [0, 1, 2] : [0]).map(make), geos = all[0];
    const tiles = new Map<string, Spot[]>(); for (const s of this.spots) { const key = `${s.k},${Math.floor(s.x / 200)},${Math.floor(s.z / 200)}`; (tiles.get(key) ?? tiles.set(key, []).get(key)!).push(s); }
    for (const l of tiles.values()) geos[l[0].k].forEach((g, j) => { if (!g) return; const m = new THREE.InstancedMesh(g, j ? leaf : cityMat, l.length); l.forEach((s, i) => { m.setMatrixAt(i, M.compose(new THREE.Vector3(s.x, s.y, s.z), Q.setFromAxisAngle(Y, s.r), new THREE.Vector3(s.s, s.s, s.s))); const v = .82 + Math.abs(Math.sin(s.x * 3.3 + s.z)) * .34; const q = j && s.t; m.setColorAt(i, q ? C.setRGB(v * q[0], v * q[1], v * q[2]) : C.setRGB(v, v, v * .96)); }); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.computeBoundingSphere(); if (TOUCH) addTrees(m, all.map(q => q[l[0].k][j]!)); group.add(m); });
  }
}
