import * as THREE from 'three';
import { GeoBuilder } from '../world/geo';
import { hook, U } from '../world/materials';
import { clamp, lerp, smooth } from '../core/math';
import { word } from './gear';

export type CarType = 'sedan' | 'taxi' | 'police' | 'sports' | 'suv' | 'van' | 'pickup' | 'muscle' | 'swat' | 'plane' | 'jet';
type Station = [z: number, halfW: number, yBottom: number, yShoulder: number, yTop: number, topK: number];
type Cabin = [zBaseR: number, zRoofR: number, zRoofF: number, zBaseF: number, yBase: number, yRoof: number, wBase: number, wRoof: number];
export interface CarSpec { name: string; half: [number, number, number]; mass: number; max: number; accel: number; grip: number; steer: number; hp: number; wheelR: number; wheelZ: [number, number]; body: Station[]; cabin: Cabin; value: number; /** half distance between the main wheels */ track?: number; fly?: { stall: number; thrust: number; wing: [number, number, number]; prop?: [number, number] } }

const SEDAN: Station[] = [[-2.3, .86, .34, .82, .95, .78], [-2.16, .9, .28, .86, 1, .82], [-1.3, .92, .25, .84, 1, .84], [0, .93, .25, .82, .97, .84], [1.1, .92, .25, .78, .92, .82], [1.95, .9, .26, .75, .87, .82], [2.28, .86, .3, .7, .79, .78]];
const sedan: CarSpec = { name: 'ブリーザ', half: [.93, .58, 2.3], mass: 1300, max: 40, accel: 10, grip: 8, steer: .62, hp: 100, wheelR: .34, wheelZ: [-1.38, 1.42], body: SEDAN, cabin: [-1.78, -1.02, .18, 1, .92, 1.43, .79, .61], value: 300 };
export const SPECS = {
  sedan,
  taxi: { ...sedan, name: 'タクシー', max: 41, value: 200 },
  police: { ...sedan, name: 'パトロール', max: 50, accel: 14, grip: 9.5, hp: 150, mass: 1500, value: 0 },
  sports: { name: 'バラクーダ R', half: [.98, .5, 2.25], mass: 1200, max: 60, accel: 17, grip: 11, steer: .6, hp: 95, wheelR: .35, wheelZ: [-1.36, 1.4], body: [[-2.24, .92, .3, .78, .9, .82], [-2.05, .96, .24, .82, .95, .84], [-1.25, .99, .2, .82, .92, .82], [-.1, .94, .2, .72, .82, .84], [1, .97, .2, .75, .83, .82], [1.75, .95, .19, .7, .79, .82], [2.24, .88, .2, .56, .64, .78]], cabin: [-1.7, -.72, .05, 1.05, .8, 1.2, .76, .54], value: 2400 },
  muscle: { name: 'トルナード', half: [.97, .56, 2.4], mass: 1450, max: 52, accel: 15, grip: 7, steer: .6, hp: 110, wheelR: .36, wheelZ: [-1.42, 1.5], body: [[-2.4, .91, .32, .82, .96, .82], [-2.2, .93, .28, .86, .99, .84], [-1.3, .97, .24, .86, .99, .84], [0, .95, .24, .8, .94, .86], [1.1, .96, .24, .82, .95, .84], [2.1, .93, .26, .78, .9, .84], [2.4, .91, .28, .76, .86, .86]], cabin: [-1.75, -.95, -.05, .72, .92, 1.36, .78, .6], value: 1500 },
  suv: { name: 'モンターニャ', half: [1, .72, 2.35], mass: 1900, max: 40, accel: 9.5, grip: 7, steer: .58, hp: 140, wheelR: .42, wheelZ: [-1.42, 1.45], body: [[-2.34, .9, .5, .95, 1.1, .88], [-2.2, .97, .38, 1, 1.14, .9], [-1.2, 1, .34, 1, 1.14, .9], [.2, 1, .34, .98, 1.12, .9], [1.2, .99, .34, .96, 1.1, .88], [2.05, .97, .36, .93, 1.07, .87], [2.34, .94, .4, .89, 1, .86]], cabin: [-2.25, -2, .35, 1.02, 1.08, 1.78, .86, .74], value: 700 },
  van: { name: 'カルガ', half: [1.02, .95, 2.6], mass: 2200, max: 34, accel: 7, grip: 6, steer: .55, hp: 150, wheelR: .38, wheelZ: [-1.65, 1.7], body: [[-2.6, .98, .4, 1.8, 2.1, .9], [-2.5, 1.02, .34, 1.85, 2.16, .9], [-1, 1.02, .32, 1.85, 2.18, .9], [.72, 1.02, .32, 1.8, 2.14, .9], [1.02, 1.01, .32, 1.05, 1.18, .9], [2.3, .98, .34, .98, 1.1, .88], [2.6, .95, .38, .92, 1.02, .86]], cabin: [.4, .6, .92, 1.75, 1.05, 2.02, .93, .82], value: 400 },
  pickup: { name: 'ランチェロ', half: [1, .65, 2.6], mass: 1800, max: 42, accel: 10, grip: 6.5, steer: .56, hp: 140, wheelR: .42, wheelZ: [-1.6, 1.65], body: [[-2.6, .94, .5, .9, 1.06, .96], [-2.45, .99, .4, .94, 1.08, .97], [-1, 1, .36, .94, 1.08, .97], [0, 1, .36, .96, 1.1, .9], [1.2, .99, .36, .94, 1.08, .88], [2.25, .97, .38, .93, 1.05, .87], [2.6, .94, .42, .89, .98, .86]], cabin: [-.72, -.55, .5, 1.18, 1.04, 1.72, .86, .74], value: 600 },
  swat: { name: 'SWAT 装甲車', half: [1.2, 1.2, 3.1], mass: 4600, max: 38, accel: 9, grip: 7.5, steer: .52, hp: 520, wheelR: .52, wheelZ: [-1.95, 2.0], body: [[-3.1, 1.12, .62, 2.35, 2.62, .9], [-3, 1.17, .56, 2.4, 2.68, .9], [-1.2, 1.18, .52, 2.4, 2.7, .9], [.6, 1.18, .52, 2.36, 2.66, .9], [.98, 1.16, .52, 1.42, 1.58, .92], [2.6, 1.12, .54, 1.34, 1.46, .92], [3.1, 1.06, .6, 1.24, 1.34, .9]], cabin: [.3, .5, 1.12, 1.72, 1.45, 2.52, 1.04, .95], value: 0 },
} as unknown as Record<CarType, CarSpec>;

Object.assign(SPECS, {
  plane: { name: 'カモメ 172', half: [.62, .78, 3.3], mass: 1050, max: 64, accel: 8, grip: 7, steer: .5, hp: 90, wheelR: .24, wheelZ: [-.45, 1.75], track: 1.12, body: [], cabin: [-.9, -.8, .8, 1.3, 1.62, 2.25, .6, .55], value: 0, fly: { stall: 27, thrust: 7.6, wing: [5.5, 2.24, .1], prop: [1.2, 2.86] } },
  jet: { name: 'シオカゼ J1', half: [.86, .98, 5.2], mass: 3600, max: 112, accel: 14, grip: 8, steer: .45, hp: 130, wheelR: .3, wheelZ: [-1.1, 3.4], track: 1.35, body: [], cabin: [2.4, 2.6, 3.6, 4.2, 1.86, 2.5, .72, .6], value: 0, fly: { stall: 38, thrust: 12.5, wing: [6.3, 1.15, -1] } },
} as unknown as Partial<Record<CarType, CarSpec>>);

const cr = (a: number, b: number, c: number, d: number, t: number) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
export function grid(nu: number, nv: number, f: (u: number, v: number) => [number, number, number], closed = false) {
  const p: number[] = [], ix: number[] = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) p.push(...f(i / nu, j / nv));
  const w = nv + 1; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; ix.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals();
  if (closed) { const n = g.attributes.normal; for (let i = 0; i <= nu; i++) { const a = i * w, b = a + nv, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; for (const k of [a, b]) n.setXYZ(k, x / l, y / l, z / l); } }
  return g;
}
/** Lower body: stations are splined lengthwise and the section is a B-spline, so there is not one hard polygon edge. */
function bodyGeo(st: Station[]) {
  const Z0 = st[0][0], Z1 = st[st.length - 1][0], at = (z: number) => { let i = 0; while (i < st.length - 2 && st[i + 1][0] < z) i++; const t = clamp((z - st[i][0]) / (st[i + 1][0] - st[i][0]), 0, 1), q = (k: number) => st[clamp(k, 0, st.length - 1)]; return [1, 2, 3, 4, 5].map(c => { const a = q(i - 1)[c], b = q(i)[c], d = q(i + 1)[c], e = q(i + 2)[c]; return clamp(cr(a, b, d, e, t), Math.min(b, d) - .02, Math.max(b, d) + .02); }); };
  const NU = 72, NV = 60;
  return grid(NU, NV, (u, v) => {
    const cu = .5 - .5 * Math.cos(u * Math.PI), z = lerp(Z0, Z1, lerp(u, cu, .55)), [w0, yb, ys, yt, k] = at(z), e = Math.min(z - Z0, Z1 - z), cap = u <= 0 || u >= 1; const ez = clamp(1 - e / .3, 0, 1), rnd = Math.sqrt(1 - ez * ez * .5), w = w0 * lerp(.89, 1, (rnd - .707) / .293) * (cap ? .98 : 1);
    const my = (yb + ys) / 2, sq = (y: number) => my + (y - my) * lerp(.93, 1, (rnd - .707) / .293);
    const poly: [number, number][] = [[0, yb], [w * .7, yb], [w * .93, yb + .02], [w * .99, yb + .14], [w * 1.012, lerp(yb, ys, .5)], [w * 1.0, ys - .1], [w * .995, ys], [w * lerp(k, 1, .42), yt - .012], [w * k, yt + .004], [w * k * .55, yt + .03], [0, yt + .042]];
    const N = poly.length - 1, s = v * 2, side = s <= 1 ? 1 : -1, t = (s <= 1 ? s : 2 - s) * N, i = Math.min(N - 1, Math.floor(t)), f = t - i, P = (j: number): [number, number] => j < 0 ? [-poly[-j][0], poly[-j][1]] : j > N ? [-poly[2 * N - j][0], poly[2 * N - j][1]] : poly[j];
    const b = [(1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f * f + 4) / 6, (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6, f ** 3 / 6]; let x = 0, y = 0; for (let q = 0; q < 4; q++) { const [a, c] = P(i - 1 + q); x += a * b[q]; y += c * b[q]; }
    return [x * side, sq(y), z];
  }, true);
}
/** Closes the nose and tail. */
function capGeo(g: THREE.BufferGeometry, nu: number, nv: number) {
  const P = g.attributes.position, p: number[] = [], n: number[] = [], ix: number[] = []; for (const i of [0, nu]) { const s = i ? 1 : -1, b = p.length / 3; let cx = 0, cy = 0, cz = 0; for (let j = 0; j < nv; j++) { const k = i * (nv + 1) + j; cx += P.getX(k); cy += P.getY(k); cz += P.getZ(k); } cx /= nv; cy /= nv; cz /= nv;
    for (const r of [1, .5, 0]) for (let j = 0; j <= nv; j++) { const k = i * (nv + 1) + j; p.push(lerp(cx, P.getX(k), r), lerp(cy, P.getY(k), r), cz + s * (1 - r * r) * .035); n.push((P.getX(k) - cx) * r * .16, (P.getY(k) - cy) * r * .3, s); }
    for (let r = 0; r < 2; r++) for (let j = 0; j < nv; j++) { const a = b + r * (nv + 1) + j, c = a + nv + 1; if (s > 0) ix.push(a, a + 1, c + 1, a, c + 1, c); else ix.push(a, c + 1, a + 1, a, c, c + 1); } }
  return { p, n, ix };
}
/** Greenhouse shell: rounded plan, curved glass. The shader decides what is glass and what is pillar. */
function cabinGeo(c: Cabin) {
  const [zBR, zRR, zRF, zBF, yB, yR, wB, wR] = c; return grid(22, 88, (v, u) => {
    const t = Math.min(1, v / .8), top = clamp((v - .8) / .2, 0, 1), a = -u * Math.PI * 2, ct = Math.cos(a), sn = Math.sin(a), n = 7, k = 1 / Math.pow(Math.abs(ct) ** n + Math.abs(sn) ** n, 1 / n), bul = Math.sin(t * Math.PI) * .028; const zr = lerp(zBR, zRR, t) - bul, zf = lerp(zBF, zRF, t) + bul, w = lerp(wB, wR, t) + bul, cz = (zr + zf) / 2, hz = (zf - zr) / 2, sh = top ? Math.cos(top * Math.PI / 2) : 1, rf = top ? 1 - (1 - sh) : 1;
    return [ct * k * w * rf, lerp(yB - .05, yR - .045, t) + (top ? Math.sin(top * Math.PI / 2) * .06 : 0), cz + sn * k * hz * rf];
  }, true);
}
export const flat = (g: THREE.BufferGeometry, part: number) => { g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1)); return g; };
export function join(l: THREE.BufferGeometry[]) { const p: number[] = [], n: number[] = [], a: number[] = [], ix: number[] = []; for (const g of l) { const b = p.length / 3; p.push(...g.attributes.position.array as any); n.push(...g.attributes.normal.array as any); a.push(...g.attributes.aPart.array as any); for (const i of g.index!.array as any) ix.push(b + i); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); o.setAttribute('aPart', new THREE.Float32BufferAttribute(a, 1)); o.setIndex(ix); o.computeBoundingSphere(); return o; }
export const strip = (b: GeoBuilder) => { const g = b.build(), d = g.getAttribute('aData'), glow = new Float32Array(d.count); for (let i = 0; i < d.count; i++) glow[i] = d.getZ(i); g.deleteAttribute('aData'); g.deleteAttribute('aCell'); g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1)); return g; };
const plain = (b: GeoBuilder) => { const g = b.build(); for (const k of ['aData', 'aCell', 'color']) g.deleteAttribute(k); return flat(g, 2); };
export const push = (b: GeoBuilder, g: THREE.BufferGeometry, col: string, x = 0, y = 0, z = 0) => { const c = new THREE.Color(col), P = g.attributes.position, N = g.attributes.normal, o = b.pos.length / 3; for (let i = 0; i < P.count; i++) b.vert([P.getX(i) + x, P.getY(i) + y, P.getZ(i) + z], [N.getX(i), N.getY(i), N.getZ(i)], c, 0, 0, 0, 0); if (g.index) for (const i of g.index.array as any) b.idx.push(o + i); else for (let i = 0; i < P.count; i++) b.idx.push(o + i); };

/** Glow codes stored in the style channel of the detail mesh. */
const RED = 3, BLUE = 4, SIGN = 6;
export const wheelOf = (t: CarType): [number, number] => { const s = seatOf(t), c = SPECS[t].cabin; return [c[4] - .02 - s[1], Math.min(c[3] - .55, s[2] + .52) - s[2]]; };
export const seatOf = (t: CarType): [number, number, number] => { const [zBR, , , zBF, yB, yR, wB] = SPECS[t].cabin; return [wB * .5, Math.min(yR - 1.3, yB - .72), t === 'van' ? 1.08 : t === 'swat' ? .95 : t === 'pickup' ? .0 : Math.min((zBR + zBF) / 2 + .12, zBF - .98)]; };

export function buildCar(type: CarType) {
  const s = SPECS[type], [zBR, zRR, zRF, zBF, yB, yR, wB, wR] = s.cabin, p = new GeoBuilder(), d = new GeoBuilder(), hz = s.half[2], W = s.half[0], rear = s.body[0], front = s.body[s.body.length - 1], dk = '#121415', yb = s.body[3][2];
  const body = bodyGeo(s.body), cp = capGeo(body, 72, 60), cap = new THREE.BufferGeometry(); cap.setAttribute('position', new THREE.Float32BufferAttribute(cp.p, 3)); cap.setAttribute('normal', new THREE.Float32BufferAttribute(cp.n, 3)); cap.setIndex(cp.ix); cap.normalizeNormals();
  const cab = cabinGeo(s.cabin), glass = flat(cab.clone(), 1);
  // wheel housings seen through the arches
  for (const z of s.wheelZ) { const w = new THREE.CylinderGeometry(s.wheelR + .07, s.wheelR + .07, W * 2 - .1, 28, 1, true).rotateZ(Math.PI / 2); const ix = w.index!.array as any; for (let i = 0; i < ix.length; i += 3) { const q = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = q; } push(d, w, '#060707', 0, s.wheelR + .01, z); d.box(0, s.wheelR - .03, z, W * 1.6, .07, .09, '#1b1d1e'); for (const k of [-1, 1]) { const lip = new THREE.TorusGeometry(s.wheelR + .066, .017, 8, 36, Math.PI * 1.02).rotateZ(-Math.PI * .01).rotateY(Math.PI / 2); push(p, lip, '#fff', k * (W - .012), s.wheelR + .01, z); } }
  // interior
  const fl = yb + .12, cz = seatOf(type)[2]; d.box(0, fl, (zBR + zBF) / 2, wB * 1.86, .05, zBF - zBR - .1, '#0d0e0f'); const seat = type === 'taxi' ? '#2a2620' : ['#26231f', '#3a2c22', '#1c1f22'][type.length % 3];
  for (const k of [-1, 1]) { const x = k * wB * .5; d.box(x, fl, cz + .02, .5, yB - fl - .32, .52, seat, { taper: .94 }); d.box(x, yB - .36, cz - .27, .48, .62, .13, seat, { taper: .86, rot: 0 }); d.box(x, yB + .27, cz - .29, .25, .17, .09, seat, { taper: .85 }); }
  if (zBR < cz - 1) { d.box(0, fl, cz - .92, wB * 1.7, yB - fl - .3, .5, seat); d.box(0, yB - .34, Math.max(cz - 1.2, zBR + .35), wB * 1.66, .5, .13, seat, { taper: .93 }); } if (type !== 'van' && type !== 'swat') d.box(0, yB - .05, zBR + .2, wB * 1.7, .04, .42, '#17191a');
  d.box(0, yB - .22, zBF - .3, wB * 1.88, .22, .5, '#17191a', { taper: .92 }); const ring = new THREE.TorusGeometry(.18, .017, 8, 26).rotateX(-.42); push(d, ring, '#0d0e0f', wB * .5, yB - .02, Math.min(zBF - .55, cz + .52)); d.beam([wB * .5, yB - .02, Math.min(zBF - .55, cz + .52)], [wB * .5, yB - .12, zBF - .3], .05, '#0d0e0f'); d.box(0, yR - .16, zRF - .02, .22, .06, .03, '#0d0e0f');
  // bumpers, mirrors, trim, plates
  for (const k of [-1, 1]) { const m = new THREE.SphereGeometry(1, 18, 12).scale(.115, .075, .06); push(p, m, '#fff', k * (wB + .21), yB + .085, zBF - .3); d.box(k * (wB + .21), yB + .035, zBF - .352, .18, .1, .012, '#8e999e', { style: 5 }); p.beam([k * (wB - .02), yB + .02, zBF - .27], [k * (wB + .14), yB + .06, zBF - .29], .035, '#fff');
    const hd = [-.42, zBR < -1.5 && type !== 'sports' && type !== 'muscle' ? -1.12 : 9]; for (const z of hd) if (z < 5) { const hb = new THREE.CapsuleGeometry(.014, .13, 4, 8).rotateX(Math.PI / 2); push(p, hb, '#fff', k * (W + .002), (yb + yB) / 2 + .2, z + .1); }
    const ex = new THREE.CylinderGeometry(.038, .038, .14, 14, 1, true).rotateX(Math.PI / 2); push(d, ex, '#b8bcbd', k * rear[1] * .62, rear[2] - .055, -hz + .02); push(d, new THREE.CircleGeometry(.034, 12).rotateY(Math.PI), '#020202', k * rear[1] * .62, rear[2] - .055, -hz + .01); }
  d.box(0, yb - .045, 0, W * 1.7, .1, hz * 1.72, dk); d.box(0, (rear[2] + rear[3]) / 2 + .02, -hz - .05, .46, .13, .02, '#dcdad0'); d.box(0, (rear[2] + rear[3]) / 2 + .055, -hz - .056, .34, .06, .01, '#26395a'); d.box(0, front[2] + .02, hz + .03, .46, .12, .025, '#dcdad0'); d.box(0, front[2] + .05, hz + .04, .34, .06, .02, '#26395a');
  for (const k of [-.3, .28]) d.beam([k, yB + .012, zBF + .02], [k + .42, yB + .1, zBF - .06], .014, '#0a0a0a');
  if (type === 'sports') { for (const k of [-1, 1]) p.box(k * .62, .92, -1.98, .05, .2, .2, '#fff'); const w = new THREE.SphereGeometry(1, 28, 10).scale(.93, .028, .2); push(p, w, '#fff', 0, 1.13, -2.03); d.box(0, .17, hz - .2, 1.5, .03, .42, dk); for (let i = -2; i <= 2; i++) d.box(i * .22, .2, -hz + .1, .02, .16, .3, dk); }
  if (type === 'muscle') { const sc = new THREE.SphereGeometry(1, 24, 12).scale(.3, .08, .52); push(p, sc, '#fff', 0, .95, 1.25); d.box(0, .97, 1.7, .36, .045, .04, dk); }
  if (type === 'suv') { for (const k of [-1, 1]) d.beam([k * .68, yR + .07, zRR + .2], [k * .68, yR + .07, zRF - .1], .04, '#9a9fa0'); for (const k of [-1, 1]) d.box(k * (W - .02), yb - .03, .02, .1, .07, 1.9, dk); }
  if (type === 'pickup') { d.box(0, 1.125, -1.62, 1.66, .02, 1.6, '#0b0c0c'); for (const k of [-1, 1]) p.box(k * .9, 1.06, -1.62, .13, .2, 1.8, '#fff'); p.box(0, 1.06, -2.5, 1.9, .2, .1, '#fff'); }
  if (type === 'taxi') { d.box(0, yR + .02, -.42, .72, .19, .26, '#ffd98a', { style: SIGN, taper: .86 }); d.box(0, yR + .0, -.42, .8, .04, .32, dk); }
  if (type === 'police') { d.box(0, yR + .02, -.4, 1.16, .05, .32, dk); for (const k of [-1, 1]) { d.box(k * .33, yR + .065, -.4, .48, .1, .27, k < 0 ? '#8c0f0a' : '#0a2a8c', { style: k < 0 ? RED : BLUE, taper: .9 }); } d.box(0, yR + .065, -.4, .16, .1, .25, '#c9cdcd'); for (const k of [-.45, .45]) d.beam([k, .3, hz + .1], [k, .74, hz + .06], .07, dk); d.beam([-.62, .5, hz + .1], [.62, .5, hz + .1], .07, dk); d.beam([-.55, .7, hz + .07], [.55, .7, hz + .07], .06, dk); }
  if (type === 'swat') {
    const top = 2.7, st = '#1a1e22'; for (const k of [-.8, .8]) d.beam([k, .5, hz + .22], [k, 1.25, hz + .16], .1, dk); for (const y of [.52, .82, 1.12]) d.beam([-.98, y, hz + .2], [.98, y, hz + .2], .085, dk); d.box(0, .52, hz + .16, 1.7, .34, .06, st);
    d.cyl(0, top, -1.1, .48, .48, .1, 24, st); d.cyl(0, top + .1, -1.1, .38, .42, .06, 24, dk); for (const k of [-1, 1]) { d.beam([k * .86, top + .06, -2.7], [k * .86, top + .06, .3], .05, dk); for (const z of [-2.7, -1.7, -.7, .3]) d.beam([k * .86, top - .08, z], [k * .86, top + .06, z], .04, dk);
      d.box(k * .42, top + .02, .42, .52, .11, .24, k < 0 ? '#8c0f0a' : '#0a2a8c', { style: k < 0 ? RED : BLUE, taper: .9 }); d.box(k * .7, 2.36, -hz - .02, .2, .08, .04, k < 0 ? '#8c0f0a' : '#0a2a8c', { style: k < 0 ? RED : BLUE });
      for (const z of [-2.35, -1.55, -.75]) { d.box(k * (W + .0), 1.92, z, .05, .22, .5, '#0a0f12'); d.box(k * (W + .015), 1.95, z, .05, .035, .3, '#2a3238'); } d.box(k * (W + .06), .55, .1, .24, .06, 1.7, dk); d.beam([k * (W + .03), 1.0, .55], [k * (W + .03), 1.7, .55], .035, dk); word(d, 'SWAT', k * (W + .025), 1.36, -1.45, .34, 1, '#e9ecee', k); word(d, 'POLICE', k * (W + .025), .98, -1.45, .17, 1, '#e9ecee', k); }
    d.box(0, 1.5, -hz - .02, .03, 1.7, .03, dk); for (const k of [-1, 1]) { d.box(k * .14, 1.3, -hz - .05, .05, .32, .05, '#8b9298'); d.box(k * .5, 1.95, -hz - .02, .5, .26, .03, '#0a0f12'); } word(d, 'SWAT', 0, 1.62, -hz - .06, .2, -1); d.box(0, .5, -hz - .16, 1.7, .07, .3, dk);
  }
  const uni = { cW: { value: new THREE.Vector4(s.wheelZ[0], s.wheelZ[1], s.wheelR + .01, s.wheelR + .066) }, cZ: { value: new THREE.Vector4(zBR, zRR, zRF, zBF) }, cY: { value: new THREE.Vector4(yB, yR, wB, wR) }, cF: { value: new THREE.Vector4(front[1], front[2], front[3], hz) }, cR: { value: new THREE.Vector4(rear[1], rear[2], rear[3], W) }, cT: { value: ['sedan', 'taxi', 'police', 'sports', 'suv', 'van', 'pickup', 'muscle'].indexOf(type === 'swat' ? 'van' : type) } };
  return { paint: join([flat(body, 0), flat(cap, 0), flat(cab, 1), plain(p)]), glass, detail: strip(d), paintMat: makePaint(uni), glassMat: makeGlass(uni) };
}

export function buildWheel() {
  const g = new GeoBuilder(), v2 = (a: number[][]) => a.map(q => new THREE.Vector2(q[0], q[1])); // x = radius, y = outward (unit = half width -.5..+.5)
  push(g, new THREE.LatheGeometry(v2([[.66, -.5], [.8, -.52], [.94, -.47], [.99, -.36], [1, -.2], [1, .2], [.99, .36], [.94, .47], [.8, .52], [.7, .49], [.66, .44]]), 44), '#141414');
  push(g, new THREE.LatheGeometry(v2([[.7, .47], [.685, .52], [.655, .5], [.63, .38], [.6, .1], [.6, -.45]]), 44), '#c9cdce');
  for (const y of [-.12, .12]) push(g, new THREE.TorusGeometry(1, .006, 4, 44).rotateX(Math.PI / 2), '#050505', 0, y, 0);
  g.cyl(0, -.05, 0, .46, .46, .12, 32, '#7d7f80'); g.cyl(0, -.3, 0, .6, .6, .06, 28, '#0a0a0a'); g.box(-.33, -.12, .2, .2, .3, .36, '#6b1712');
  for (let i = 0; i < 10; i++) { const a = (i + (i % 2 ? -.17 : .17)) / 10 * Math.PI * 2; g.beam([Math.cos(a) * .1, .4, Math.sin(a) * .1], [Math.cos(a) * .64, .44, Math.sin(a) * .64], .082, '#c9cdce'); }
  push(g, new THREE.LatheGeometry(v2([[0, .52], [.09, .5], [.15, .45], [.17, .3]]).reverse(), 24), '#c9cdce'); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + .3; g.cyl(Math.cos(a) * .115, .42, Math.sin(a) * .115, .022, .022, .07, 6, '#55595b'); }
  const o = strip(g); o.deleteAttribute('aGlow'); return o.rotateZ(-Math.PI / 2); // outer face towards +x
}

const DECL = 'attribute float aPart; attribute vec4 iState; varying float vPart; varying vec4 vS; varying vec3 vL, vLn; varying vec3 vWp; uniform float uTime; uniform vec4 cW,cZ,cY,cF,cR; uniform float cT;';
const GLS = /* glsl */`
  float tt=clamp((vL.y-cY.x)/(cY.y-.05-cY.x),0.,1.), zR=mix(cZ.x,cZ.y,tt), zF=mix(cZ.w,cZ.z,tt); float gA=0., px=fwidth(vL.z)+fwidth(vL.y)+.002; vec3 an=abs(normalize(vLn));
  if(vPart>.5&&vPart<1.5){ float yy=smoothstep(cY.x+.02,cY.x+.02+px,vL.y)*(1.-smoothstep(cY.y-.075-px,cY.y-.075,vL.y)); float wx=mix(cY.z,cY.w,tt);
    if(an.x>.62&&an.x>an.z){ float mid=(cZ.y+cZ.z)*.5-.1; bool two=cT==3.||cT==7.||cT==6.||cT==5.; float d=min(zF-vL.z-.06,vL.z-zR-(cT==4.?.12:.1)); gA=smoothstep(0.,px,d)*yy; if(!two) gA*=smoothstep(.035,.035+px,abs(vL.z-mid)); }
    else if(an.z>.35) gA=smoothstep(0.,px,wx-.075-abs(vL.x))*yy; }`;
/** Body paint. Lamps, grille, shut lines, arches and liveries are drawn from the local position, so they follow the curved panels exactly. */
function makePaint(uni: any) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .38, metalness: .0, clearcoat: 1, clearcoatRoughness: .035, side: THREE.DoubleSide }); m.shadowSide = THREE.FrontSide; m.customProgramCacheKey = () => 'carpaint2';
  m.onBeforeCompile = s => { Object.assign(s.uniforms, uni); hook(s, DECL, 'vPart=aPart; vS=iState; vL=position; vLn=normal; vWp=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;', `
    vec3 ln=normalize(vLn); float cc=1.; vec3 paint=diffuseColor.rgb; gRough=.4; gMetal=.28; float dead=step(.5,vS.w); ${GLS}
    if(vPart<.5&&abs(vL.x)>cR.w*.62){ float q=min(length(vL.zy-vec2(cW.x,cW.z)),length(vL.zy-vec2(cW.y,cW.z))); if(q<cW.w) discard; }
    if(gA>.5) discard;
    if(!gl_FrontFacing){ diffuseColor.rgb=vec3(.035); gRough=.95; gMetal=0.; cc=0.; }
    else {
      // livery
      if(cT==2.&&vPart<.5&&abs(vL.z+.12)<.98&&ln.y<.75) paint=mix(vec3(.72),vec3(.02,.05,.16),step(abs(vL.y-.56),.028));
      if(cT==2.&&vPart>.5&&vPart<1.5&&vL.y>cY.y-.1) paint=vec3(.72);
      if(cT==1.&&vPart<.5&&abs(vL.y-.62)<.055&&abs(ln.x)>.6){ vec2 c=floor(vec2(vL.z,vL.y-.62)/.055); paint=mix(paint,vec3(.015),mod(c.x+c.y,2.)); }
      if(cT==7.){ float st=smoothstep(.1,.105,abs(vL.x))*(1.-smoothstep(.3,.305,abs(vL.x)))*step(.3,ln.y+abs(ln.z)*.6); paint=mix(paint,vec3(.62,.6,.55),st*step(.6,vL.y)); }
      diffuseColor.rgb=paint; float flk=vn(vL.xz*420.)*vn(vL.yz*390.); diffuseColor.rgb*=.94+.16*flk;
      if(vPart<.5){
        float w=.0026+fwidth(vL.z)*.35, wy=.0026+fwidth(vL.y)*.35, seam=0.; bool two=cT==3.||cT==7.||cT==6.||cT==5.; float f0=min(cZ.w-.08,cW.y-cW.w-.06), r0=max(two?-.62:-1.08,cW.x+cW.w*.72), sill=cF.y>.0?.12+cR.y*.0+.24:.36;
        if(abs(ln.x)>.45){ float yin=step(sill,vL.y)*step(vL.y,cY.x+.1); float slope=(vL.y-.6)*.12; seam=max(seam,(1.-smoothstep(w,w*2.,abs(vL.z-f0+slope)))*yin); seam=max(seam,(1.-smoothstep(w,w*2.,abs(vL.z-r0-slope)))*yin); if(!two) seam=max(seam,(1.-smoothstep(w,w*2.,abs(vL.z+.02-(cZ.y+cZ.z)*.5+.08)))*yin); seam=max(seam,(1.-smoothstep(wy,wy*2.,abs(vL.y-sill)))*step(r0,vL.z)*step(vL.z,f0)); float low=1.-smoothstep(sill-.12,sill-.09,vL.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018),low*(cT==4.||cT==6.?1.:.75)); cc*=1.-low*.8; 
          if(cT!=5.){ float cap=length(vec2(vL.z-(cW.x+.05),vL.y-(cY.x-.17)))-.075; if(vL.x<0.) seam=max(seam,1.-smoothstep(w,w*2.,abs(cap))); } }
        float wx=.0026+fwidth(vL.x)*.35; if(ln.y>.5&&vL.z>cZ.w+.05&&vL.z<cF.w-.2) seam=max(seam,1.-smoothstep(wx,wx*2.,abs(abs(vL.x)-cF.x*.8+(vL.z-cZ.w)*.05))); if(ln.y>.4) seam=max(seam,1.-smoothstep(w,w*2.,abs(vL.z-cF.w+.17))); if(cT!=6.&&cT!=5.&&ln.y>.5&&vL.z<cZ.x+.02) seam=max(seam,1.-smoothstep(wx,wx*2.,abs(abs(vL.x)-cR.x*.78)));
        diffuseColor.rgb*=1.-.85*seam; cc*=1.-seam;
        // front: lamps + grille + intake
        float ax=abs(vL.x), pe=fwidth(vL.x)+fwidth(vL.y)+.002; if(vL.z>cF.w-.5){ float hh=cF.z-cF.y, yc=cF.z-(cT==3.?.03:.07)*1.-hh*.06, ex=ax/cF.x; float bh=(cT==4.||cT==6.||cT==5.)?.085:cT==7.?.07:.055; float dy=abs(vL.y-yc-(ex-.75)*(cT==3.?.12:.05)); float inx=smoothstep(.56,.56+pe,ex-(cT==3.?-.04:0.)); float hl=inx*(1.-smoothstep(bh-pe,bh,dy))*step(cF.w-.42+.1*(1.-ex),vL.z);
          if(hl>.01){ vec2 lp=vec2((ex-.79)*cF.x,vL.y-yc-(ex-.75)*.05); float a=length(lp-vec2(-.07,0.)), b=length(lp-vec2(.07,0.)); float pr=1.-smoothstep(.036,.042,min(a,b)); float drl=1.-smoothstep(.008,.013,abs(dy-bh+.018)); vec3 lens=mix(vec3(.1,.11,.115),vec3(.55),smoothstep(.042,.05,min(a,b))*(1.-smoothstep(.05,.058,min(a,b)))); diffuseColor.rgb=mix(diffuseColor.rgb,lens,hl); gRough=mix(gRough,.12,hl); gMetal=mix(gMetal,.4,hl); gEmis+=hl*(1.-dead)*(vec3(1.,.95,.85)*(pr*(.1+(.6+7.*uNight)*vS.x)+drl*(.12+1.6*vS.x))); }
          float gy=(yc-.02-cF.y)*.5; float gc=cF.y+gy*(cT==3.?.75:1.05); float g=(1.-smoothstep(.5,.5+pe,ex))*(1.-smoothstep(gy*.62-pe,gy*.62,abs(vL.y-gc)))*step(.35,ln.z); float bars=smoothstep(.25,.4,abs(fract(vL.y*(cT==4.||cT==6.?22.:38.))-.5)); vec3 gcq=mix(vec3(.012),vec3(cT==4.||cT==6.||cT==5.?.35:.07),bars); diffuseColor.rgb=mix(diffuseColor.rgb,gcq,g); gRough=mix(gRough,.45,g); cc*=1.-g; float rim=(1.-smoothstep(.004,.009,abs(max((ex-.5)*cF.x,abs(vL.y-gc)-gy*.62))))*step(.35,ln.z); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62),rim); gMetal=mix(gMetal,1.,rim); gRough=mix(gRough,.15,rim); float bp=(1.-smoothstep(cF.y+.03,cF.y+.045,vL.y)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.02),bp); cc*=1.-bp; }
        if(vL.z<-cF.w+.42){ float ex=ax/cR.x, top=cR.z, yc=cT==5.?mix(cR.y,cR.z,.5):mix(cR.y,cR.z,.74); float bh=cT==5.?.3:(cT==4.||cT==6.)?.14:cT==3.?.035:.065; float lo=cT==5.?.86:(cT==3.||cT==7.)?.16:.55; float tl=smoothstep(lo,lo+pe,ex)*(1.-smoothstep(bh-pe,bh,abs(vL.y-yc)))*step(vL.z,-cF.w+.36-.1*(1.-ex)); if(tl>.01){ float inn=abs(fract(ax*9.)-.5); float ring=smoothstep(.55,.9,abs(vL.y-yc)/bh); vec3 rc=mix(vec3(.22,.008,.006),vec3(.42,.4,.38),step(ex,lo+.09)*step(abs(vL.y-yc),bh*.4)); diffuseColor.rgb=mix(diffuseColor.rgb,rc,tl); gRough=mix(gRough,.12,tl); gEmis+=tl*(1.-dead)*vec3(1.,.035,.015)*((.35+.65*ring+.2*inn)*(1.1*vS.x*max(.25,uNight)+3.2*vS.y)); }
          float bp=(1.-smoothstep(cR.y+.05,cR.y+.065,vL.y))*step(.3,-ln.z); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.02),bp); cc*=1.-bp; }
      } else if(vPart<1.5){ float edge=step(vL.y,cY.y-.05); float side=step(.62,an.x)*step(an.z,an.x); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.015),edge*(side>.5?step(abs(vL.z-(cZ.y+cZ.z)*.5+.1),.3)*step(cZ.x+.35,vL.z):smoothstep(.2,.0,cY.z-.0-abs(vL.x))*0.+step(abs(vL.x),mix(cY.z,cY.w,tt)-.05))); }
      float dirt=smoothstep(.75,.18,vL.y)*(.35+.65*vn(vL.xy*9.+vL.z*5.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.145,.12),dirt*.2); gRough+=dirt*.16; cc*=1.-dirt*.45;
      if(dead>.5){ diffuseColor.rgb=vec3(.02,.018,.016)*(1.+vn(vL.xz*9.)*2.); gRough=.95; gMetal=0.; cc=0.; }
    }`, ''); s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.clearcoat*=cc; material.clearcoatRoughness=mix(material.clearcoatRoughness,.12,uWet*.0);'); };
  return m;
}
/** Tinted glass drawn over the interior, only where the paint shader left a hole. */
function makeGlass(uni: any) {
  const m = new THREE.MeshStandardMaterial({ color: 0x0c1213, roughness: .03, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.6 }); m.customProgramCacheKey = () => 'carglass';
  m.onBeforeCompile = s => { Object.assign(s.uniforms, uni); hook(s, DECL, 'vPart=aPart; vS=iState; vL=position; vLn=normal; vWp=vec3(0.);', `${GLS}
    if(gA<.5) discard; float fr=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),3.); diffuseColor.a=mix(.44,.96,fr); if(an.x>.6&&vL.z<(cZ.y+cZ.z)*.5-.1) diffuseColor.a=max(diffuseColor.a,.74); if(vS.w>.5){ diffuseColor.a=.9; gRough=.9; }`, ''); };
  return m;
}
export const wheelMat = (() => { const m = new THREE.MeshStandardMaterial({ vertexColors: true }); m.customProgramCacheKey = () => 'wheel'; m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float mk=smoothstep(.12,.4,max(vColor.r,vColor.g)); float roughnessFactor=mix(.88,.24,mk);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mk*.92;'); }; return m; })();
export const detailMat = (() => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: .05 }); m.customProgramCacheKey = () => 'cardetail2';
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; attribute vec4 iState; varying float vG; varying vec4 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=aGlow; vS=iState;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight,uTime; varying float vG; varying vec4 vS;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness; int gk=int(vG+.5); if(gk==5) roughnessFactor=.04; if(gk==3||gk==4) roughnessFactor=.15;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gk==5?1.:metalness;')
      .replace('#include <emissivemap_fragment>', `float bl=step(.5,fract(uTime*2.6)), fl=step(.45,fract(uTime*10.));
        if(gk==3) totalEmissiveRadiance+=vec3(1.,.04,.02)*5.*vS.z*bl*fl; if(gk==4) totalEmissiveRadiance+=vec3(.04,.16,1.)*6.*vS.z*(1.-bl)*fl; if(gk==7) totalEmissiveRadiance+=vec3(1.,.05,.03)*(.4+2.*uNight)*vS.x; if(gk==8) totalEmissiveRadiance+=vec3(.05,1.,.25)*(.4+2.*uNight)*vS.x; if(gk==9) totalEmissiveRadiance+=vec3(1.,.95,.85)*(.6+3.*uNight)*vS.x; if(gk==6) totalEmissiveRadiance+=vec3(1.,.7,.25)*(.2+1.6*uNight)*vS.x;`); };
  return m;
})();
void smooth;
