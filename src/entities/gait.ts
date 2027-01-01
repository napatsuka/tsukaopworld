import * as THREE from 'three';
import { TAU, angDiff, clamp, damp, lerp, smooth } from '../core/math';
import type { HumanState } from './humans';

/** Smoothed motion of one person, kept between frames. */
export class Motion {
  v = 0; sp = 0; acc = 0; turn = 0; /** Where the legs walk to, seen from the body; never past sideways: beyond that the steps run in reverse. */ dir = 0; back = false; rev = 0; /** Shorter steps to the side. */ st = 1; /** Only the upper body changes its pose, the legs keep running. */ up = false; yaw = NaN; still = 0; pose = ''; blend = 0; span = .16; start = false;
  /** Last drawn pose: local bone turns, the pelvis in the world and the joints in the world. */
  q = Array.from({ length: 16 }, () => new THREE.Quaternion()); q0 = Array.from({ length: 16 }, () => new THREE.Quaternion()); hip = new THREE.Vector3(); hip0 = new THREE.Vector3(); world = new THREE.Matrix4(); j = new Float32Array(54); drawn = false;
}
/** A push that travels through the upper body: where it landed (0 legs, 1 torso, 2 head) and from where, in body space. */
export interface Flinch { t: number; part: number; zone?: string; side?: number; x: number; z: number; k: number }

/** Length of two steps in metres at a given speed. */
export const strideOf = (v: number) => lerp(.68 + .5 * v, Math.min(.9 + .46 * v, 3.1 + v * .12), smooth(2.2, 3.6, v));
export function animate(h: HumanState, dt: number) {
  const m = (h.mo ??= new Motion()); if (dt <= 0) return; if (Number.isNaN(m.yaw)) m.yaw = h.yaw; const a = clamp((h.speed - m.v) / dt, -12, 12); m.v = h.speed; m.acc += (a - m.acc) * damp(7, dt); m.turn += (clamp(angDiff(m.yaw, h.yaw) / dt * h.speed / 9.8, -.32, .32) - m.turn) * damp(8, dt); m.yaw = h.yaw; m.sp += (h.speed - m.sp) * damp(16, dt); { const w = angDiff(0, h.dir ?? 0), a = Math.abs(w); if (m.back ? a < 1.4 : a > 1.8) m.back = !m.back; m.dir += ((m.back ? w - Math.sign(w) * Math.PI : w) - m.dir) * damp(11, dt); m.rev += ((m.back ? 1 : 0) - m.rev) * damp(9, dt); m.st += (1 - .28 * Math.abs(Math.sin(m.dir)) - .15 * m.rev - (h.pose === 'aim' ? .14 : 0) - m.st) * damp(12, dt); } m.still = h.speed < .2 && h.pose === 'move' ? m.still + dt : 0;
  h.phase = (h.phase + (m.back ? -1 : 1) * h.speed * dt * TAU / strideOf(h.speed) / m.st * (h.pose === 'air' ? .12 : 1)) % TAU; if (h.phase < 0) h.phase += TAU; if (h.flinch && (h.flinch.t += dt) > .7) h.flinch = undefined; if (h.wound && (h.wound.t += dt) > 14) h.wound = undefined; if (h.hunch) h.hunch = Math.max(0, h.hunch - dt * .05); if (h.flinch && h.flinch.t > .7) h.flinch = undefined; m.blend = Math.max(0, m.blend - dt); if (h.pose !== m.pose) { if (m.pose) { m.span = h.pose === 'rise' ? .55 : m.pose === 'rise' ? .5 : h.pose === 'dive' || h.pose === 'chute' ? .45 : h.pose === 'air' ? .11 : .15; m.blend = m.span; m.start = true; m.up = FEET.has(m.pose) && FEET.has(h.pose); } m.pose = h.pose; }
}
const FEET = new Set(['move', 'aim', 'punch', 'throw', 'talk', 'hands']);
const HEEL = -.055, BALL = .125;
export interface Foot { x: number; y: number; a: number; load: number }
const place = (x: number, a: number, ah: number, o: Foot) => { const c = Math.cos(a), s = Math.sin(a), p = a > 0 ? HEEL : BALL; o.x = x + p - c * p - s * ah; o.y = -s * p + c * ah; o.a = a; return o; };
const F1: Foot = { x: 0, y: 0, a: 0, load: 0 }, F2: Foot = { x: 0, y: 0, a: 0, load: 0 };
export const dutyOf = (v: number, r: number) => Math.min(lerp(.62, .285, r), lerp(9, .93, r) / strideOf(v));
/** Ankle position along the walking direction for cycle position p. While on the ground the foot moves exactly with it, and rolls from heel to ball. */
export function footAt(p: number, v: number, r: number, S: number, ah: number, out: Foot) {
  p -= Math.floor(p); const du = dutyOf(v, r), D = S * du, xf = D * lerp(.44, .37, r), k = clamp(v / .9, 0, 1), a0 = lerp(.34, .1, r) * k, a1 = -lerp(.8, 1.0, r) * k;
  if (p < du) { const u = p / du; place(xf - u * D, u < .3 ? a0 * (1 - smooth(0, .2, u)) : a1 * smooth(lerp(.55, .46, r), 1, u) ** 1.25, ah, out); out.load = smooth(0, .15, u) * (1 - smooth(.8, 1, u)); return out; }
  // the swinging leg follows measured joint angles, fitted between the place it leaves the ground and the place it lands
  const w = (p - du) / (1 - du), A = place(xf - D, a1, ah, F1), B = place(xf, a0, ah, F2), t = lerp(.62, .37, r), q = joint(lerp(t, 1, w), r, J1), q0 = joint(t, r, J2), q1 = joint(1, r, J3), f = lerp(D / Math.max(.2, q1.x - q0.x), .92, r), g = lerp(1, 1 + clamp(v - 5, -1.5, 3) * .1, r) * k;
  out.x = lerp(A.x, B.x, w) + (q.x - lerp(q0.x, q1.x, w)) * f; out.a = lerp(A.a, B.a, w) + (q.a - lerp(q0.a, q1.a, w)) * k; const low = -Math.sin(out.a) * (out.a > 0 ? HEEL : BALL) + Math.cos(out.a) * ah + .012 * Math.sin(Math.PI * w); out.y = Math.max(low, lerp(A.y, B.y, w) + (q.y - lerp(q0.y, q1.y, w)) * g); out.load = 0; return out;
}
/** Joint angles over one cycle that starts with the heel touching down, in degrees: thigh forward, knee bend, toes up. [percent, value] */
type Curve = [number, number][]; const table = (c: Curve) => { const n = c.length - 1, at = (i: number) => { const k = ((i % n) + n) % n; return [c[k][0] + (i - k) / n * 100, c[k][1]]; }; return Float32Array.from({ length: 101 }, (_, x) => { let i = 0; while (i < n - 1 && c[i + 1][0] <= x) i++; const [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)], h = d[0] - b[0], u = (x - b[0]) / h, m0 = (d[1] - a[1]) / (d[0] - a[0]) * h, m1 = (e[1] - b[1]) / (e[0] - b[0]) * h, u2 = u * u, u3 = u2 * u; return ((2 * u3 - 3 * u2 + 1) * b[1] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * d[1] + (u3 - u2) * m1) * Math.PI / 180; }); };
const WALK = [[[0, 22], [10, 20], [20, 12], [30, 3], [40, -5], [50, -11], [60, -6], [70, 12], [80, 23], [90, 26], [100, 22]], [[0, 4], [7, 13], [15, 19], [25, 14], [40, 6], [50, 10], [60, 34], [67, 55], [73, 62], [80, 54], [90, 22], [95, 8], [100, 4]], [[0, 0], [6, -5], [20, 4], [40, 10], [48, 7], [55, -5], [62, -18], [70, -9], [80, 1], [90, 2], [100, 0]]].map(c => table(c as Curve));
const RUN = [[[0, 38], [10, 34], [20, 19], [30, 3], [37, -8], [45, -14], [52, -8], [62, 12], [72, 36], [82, 50], [91, 48], [100, 38]], [[0, 18], [8, 35], [15, 42], [24, 32], [37, 18], [46, 42], [56, 80], [66, 104], [74, 104], [82, 80], [91, 38], [100, 18]], [[0, 4], [10, 17], [18, 24], [28, 6], [37, -22], [46, -17], [60, 0], [80, 6], [100, 4]]].map(c => table(c as Curve));
const look = (T: Float32Array, p: number) => { const x = clamp(p, 0, 1) * 100, i = Math.min(99, Math.floor(x)); return lerp(T[i], T[i + 1], x - i); }, J1 = { x: 0, y: 0, a: 0 }, J2 = { x: 0, y: 0, a: 0 }, J3 = { x: 0, y: 0, a: 0 };
function joint(p: number, r: number, o: { x: number; y: number; a: number }) { const th = lerp(look(WALK[0], p), look(RUN[0], p), r), kn = lerp(look(WALK[1], p), look(RUN[1], p), r), an = lerp(look(WALK[2], p), look(RUN[2], p), r); o.x = .43 * Math.sin(th) + .42 * Math.sin(th - kn); o.y = -.43 * Math.cos(th) - .42 * Math.cos(th - kn); o.a = th - kn + an; return o; }
/** Turn of the pelvis with the steps: the hip of the leg in front goes with it. */
export const pelvis = (p: number, r: number) => -Math.cos(p * TAU) * lerp(.075, .13, r);
const RIDE = 32, rides = new Map<string, Float32Array>(), F3: Foot = { x: 0, y: 0, a: 0, load: 0 };
/** Height of the pelvis over half a cycle. Both legs reach the ground at every moment, and the path is worked out ahead so that it bends softly instead of dropping when a heel lands. `leg` is the leg length, `up` the pelvis above the hip joint, `top` the standing height. */
export function ride(p: number, v: number, r: number, S: number, ah: number, leg: number, up: number, top: number) {
  const vq = Math.round(v * 20) / 20, sq = Math.round(S * 50) / 50, key = vq + '/' + sq + '/' + leg.toFixed(3); let T = rides.get(key);
  if (!T) {
    const rq = smooth(2.2, 3.6, vq), du = dutyOf(vq, rq), lim = new Float32Array(RIDE);
    for (let i = 0; i < RIDE; i++) { const ph = i / RIDE / 2; let y = top - lerp(.012, .02, rq); for (const s of [0, 1]) { const q = footAt(ph + s * .5, vq, rq, sq, ah, F3), pf = (ph + s * .5) % 1, sw = (pf - du) / (1 - du), hx = q.x + (s ? -1 : 1) * Math.sin(pelvis(ph, rq)) * .09; y = Math.min(y, q.y + up + Math.sqrt(Math.max(.05, (leg * .996) ** 2 - hx * hx)) + (sw > 0 ? smooth(0, .3, sw) * (1 - smooth(.8, 1, sw)) * .5 : 0)); } lim[i] = y; }
    // walking vaults over the standing leg, running sinks into it: both are smooth waves, set as high as the legs allow
    const wave = (amp: number, at: number) => { const w = lim.map((_, i) => Math.cos((i / RIDE / 2 - at) * TAU * 2) * amp); let c = 9; for (let i = 0; i < RIDE; i++) c = Math.min(c, lim[i] - w[i]); return w.map(x => x + c); }, a = wave(clamp(vq * .015, 0, .024), du / 2), b = wave(-.03, du / 2);
    T = a.map((y, i) => lerp(y, b[i], rq)); if (rides.size > 6000) rides.clear(); rides.set(key, T);
  }
  const x = (p - Math.floor(p)) * 2 * RIDE, i = Math.floor(x); return lerp(T[i % RIDE], T[(i + 1) % RIDE], x - i);
}
