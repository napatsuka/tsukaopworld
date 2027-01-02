import * as THREE from 'three';
import { G } from '../game';

/** Phones: less is drawn where nobody can see the difference. */
export const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const lean = () => TOUCH && G.settings.quality !== 'high';
/** 0 to 2: how much more has to go because the phone still can't keep up. */
export const ease = { level: 0 };
const SIZE = [1, .4, .14];
/** Sorts a mesh's triangles into four groups, the largest first, so that from afar only the front part of the list is drawn. Returns where each group ends. */
export function bySize(g: THREE.BufferGeometry) {
  const ix = g.index!, a = ix.array as Uint32Array, p = g.attributes.position.array, n = a.length / 3, k = new Uint8Array(n), c = [0, 0, 0, 0];
  for (let t = 0; t < n; t++) { const i = a[t * 3] * 3, j = a[t * 3 + 1] * 3, l = a[t * 3 + 2] * 3, ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2], vx = p[l] - p[i], vy = p[l + 1] - p[i + 1], vz = p[l + 2] - p[i + 2], s = Math.sqrt(Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)), q = s > SIZE[0] ? 0 : s > SIZE[1] ? 1 : s > SIZE[2] ? 2 : 3; k[t] = q; c[q]++; }
  const at = [0, c[0], c[0] + c[1], c[0] + c[1] + c[2]], ends = [at[1] * 3, at[2] * 3, at[3] * 3, n * 3], o = new (a.constructor as Uint32ArrayConstructor)(a.length); for (let t = 0; t < n; t++) { const d = at[k[t]]++ * 3; o[d] = a[t * 3]; o[d + 1] = a[t * 3 + 1]; o[d + 2] = a[t * 3 + 2]; } ix.array = o; return ends;
}
interface Block { m: THREE.Mesh; ends: number[]; s: THREE.Sphere; near: boolean }
interface Trees { m: THREE.InstancedMesh; lods: THREE.BufferGeometry[]; s: THREE.Sphere }
const blocks: Block[] = [], trees: Trees[] = [];
export function addBlock(m: THREE.Mesh) {
  const g = m.geometry, ends = bySize(g); g.computeBoundingSphere(); const b: Block = { m, ends, s: g.boundingSphere!, near: true }; blocks.push(b); let keep = 0;
  m.onBeforeShadow = () => { keep = g.drawRange.count; if (lean()) g.setDrawRange(0, Math.min(keep, ends[b.near ? 2 : 1])); }; m.onAfterShadow = () => g.setDrawRange(0, keep);
}
export const addTrees = (m: THREE.InstancedMesh, lods: THREE.BufferGeometry[]) => { trees.push({ m, lods, s: m.boundingSphere! }); };
let t = 0; const was = new THREE.Vector3(1e9, 0, 0);
export function updateLean(dt: number, c: THREE.Vector3) {
  if (!TOUCH || ((t -= dt) > 0 && was.distanceToSquared(c) < 400)) return; t = .3; was.copy(c); const on = lean(), f = [1, .75, .5][ease.level] * (G.settings.quality === 'mid' ? 1.6 : 1);
  for (const b of blocks) { const d = (b.s.center.distanceTo(c) - b.s.radius) / f; b.near = d < 0 && !ease.level; b.m.geometry.setDrawRange(0, !on ? Infinity : b.ends[d > 320 ? 0 : d > 130 ? 1 : d > 45 ? 2 : 3]); }
  for (const q of trees) { const d = (q.s.center.distanceTo(c) - q.s.radius) / f; q.m.geometry = q.lods[!on ? 0 : d > 15 ? 2 : 1]; }
}
