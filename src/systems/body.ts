import * as THREE from 'three';
import type { HumanState } from '../entities/humans';

/** Where a shot landed on the body; side 0 is the person's left, 1 the right. */
export type Zone = 'head' | 'chest' | 'belly' | 'arm' | 'leg';
export interface Part { zone: Zone; side: number }
// Joints as in ragdoll.ts: 0-1 hips, 2-3 shoulders, 4 head, 5-6 elbows, 7-8 wrists, 9-10 knees, 11-12 ankles, 13-14 toes, 15 waist.
const SEG: [number, number, number, Zone, number][] = [[4, 4, .15, 'head', 0], [2, 3, .13, 'chest', 0], [2, 15, .15, 'chest', 0], [3, 15, .15, 'chest', 1], [0, 15, .15, 'belly', 0], [1, 15, .15, 'belly', 1], [0, 1, .13, 'belly', 0]];
for (const s of [0, 1]) SEG.push([2 + s, 5 + s, .075, 'arm', s], [5 + s, 7 + s, .065, 'arm', s], [s, 9 + s, .105, 'leg', s], [9 + s, 11 + s, .085, 'leg', s], [11 + s, 13 + s, .065, 'leg', s]);
const A = new THREE.Vector3(), B = new THREE.Vector3(), W = new THREE.Vector3();
/** Ray against the drawn body: distance and the part it meets first, or null. */
export function rayBody(o: THREE.Vector3, d: THREE.Vector3, j: ArrayLike<number>, grow = 0): (Part & { t: number }) | null {
  let best: (Part & { t: number }) | null = null;
  for (const [a, b, r0, zone, side] of SEG) {
    const r = r0 + grow; A.set(j[a * 3], j[a * 3 + 1], j[a * 3 + 2]); B.set(j[b * 3], j[b * 3 + 1], j[b * 3 + 2]).sub(A); W.copy(o).sub(A);
    const e = B.lengthSq(), f = B.dot(W), c = d.dot(W), g = d.dot(B), q = e - g * g; let u = e < 1e-6 ? 0 : q > 1e-6 ? (f - g * c) / q : 0; u = u < 0 ? 0 : u > 1 ? 1 : u; const t = u * g - c; if (t < 0) continue;
    const m = W.addScaledVector(d, t).addScaledVector(B, -u).lengthSq(); if (m > r * r) continue; const h = Math.max(.01, t - Math.sqrt(r * r - m)); if (!best || h < best.t) best = { t: h, zone, side };
  }
  return best;
}
/** Joints of a person as they were last drawn, if that is recent enough to trust. */
export function jointsOf(h: HumanState) { if (h.rag) return h.rag.p; const m = h.mo; return m?.drawn && Math.abs((m.j[0] + m.j[3]) / 2 - h.pos.x) < .7 && Math.abs((m.j[2] + m.j[5]) / 2 - h.pos.z) < .7 && Math.abs(m.j[1] - h.pos.y) < 2 ? m.j : null; }
/** How much each part hurts. */
export const HARM: Record<Zone, number> = { head: 4.5, chest: 1.25, belly: 1, arm: .5, leg: .55 };
