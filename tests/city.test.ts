import { describe, expect, it } from 'vitest';
import { ADJ, NODES, PLACES, findPath, lightFor, makeBlocks, nearestEdge, nodeId, overLand, routePoints } from '../src/world/layout';
import { starsFor } from '../src/systems/stars';
import { rayMan } from '../src/systems/ray';
import * as THREE from 'three';

describe('road graph', () => {
  it('connects every junction, including the island', () => { for (const n of NODES) expect(findPath(NODES[0], n).length).toBeGreaterThan(0); });
  it('is symmetric', () => { ADJ.forEach((l, a) => l.forEach(b => expect(ADJ[b]).toContain(a))); });
  it('uses a causeway to reach the island', () => { const p = findPath(nodeId(10, 0), nodeId(12, 5)); expect(p.some((n, i) => i > 0 && n >= nodeId(11, 0) && p[i - 1] < nodeId(11, 0))).toBe(true); });
  it('ends routes at the destination', () => { const r = routePoints(488, 40, ...PLACES.villa); expect(r[r.length - 1]).toEqual(PLACES.villa); });
});
describe('city layout', () => {
  const blocks = makeBlocks();
  it('has no overlapping blocks', () => { for (const a of blocks) for (const b of blocks) if (a !== b) expect(a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1).toBe(false); });
  it('keeps every place on land and close to a road', () => { for (const [x, z] of Object.values(PLACES)) { expect(overLand(x, z)).toBe(true); expect(nearestEdge(x, z).d).toBeLessThan(16); } });
});
it('never gives crossing directions green together', () => { for (const n of NODES) for (let t = 0; t < 44; t += .5) expect(lightFor(n, true, t) !== 'r' && lightFor(n, false, t) !== 'r').toBe(false); });
it('maps heat to stars', () => { expect([0, 9, 10, 45, 100, 180, 290, 420, 999].map(starsFor)).toEqual([0, 0, 1, 2, 3, 4, 5, 6, 6]); });
it('hits people only where they stand', () => { const o = new THREE.Vector3(0, 1.4, 0), d = new THREE.Vector3(0, 0, 1); expect(rayMan(o, d, new THREE.Vector3(0, 0, 10))).toBeCloseTo(9.66, 1); expect(rayMan(o, d, new THREE.Vector3(1, 0, 10))).toBe(-1); expect(rayMan(o, d, new THREE.Vector3(0, 0, -10))).toBe(-1); });
