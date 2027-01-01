import { G } from '../game';
import { ADJ, EDGES, LANE, hasLight, lightFor, nodeX, nodeZ } from '../world/layout';
import type { Vehicle } from '../entities/vehicle';
import type { CarType } from '../entities/carModels';
import { angDiff, clamp } from '../core/math';

export interface LaneAi { a: number; b: number; c: number; s: number; stuck: number; ignore: number; shock: number; cruise: number; horn: number; rev: number; look?: any }
const TYPES: CarType[] = ['sedan', 'sedan', 'sedan', 'taxi', 'suv', 'suv', 'van', 'pickup', 'muscle', 'sports'];
const D = (a: number, b: number) => [Math.sign(nodeX(b) - nodeX(a)), Math.sign(nodeZ(b) - nodeZ(a))];
/** Shared low-level driver: aims at a point at a target speed. */
export function steerTo(v: Vehicle, x: number, z: number, speed: number) { const d = angDiff(v.yaw, Math.atan2(x - v.pos.x, z - v.pos.z)); v.steer = clamp(d * 2.1, -1, 1); const e = speed - v.speed; v.throttle = clamp(e * .45, -1, 1); if (speed < .3 && v.speed < .8) { v.throttle = 0; v.handbrake = true; } else v.handbrake = false; return d; }

export class Traffic {
  max = 20; maxParked = 14; private t = 0; private taken = new Map<number, Vehicle>();
  private pick(prev: number, at: number) { const o = ADJ[at].filter(n => n !== prev); return o.length ? o[Math.floor(Math.random() * o.length)] : prev; }
  /** Position `s` metres after node a, following the right lane and curving through node b. */
  private point(ai: LaneAi, s: number): [number, number] {
    const [dx, dz] = D(ai.a, ai.b), len = Math.abs(nodeX(ai.b) - nodeX(ai.a)) + Math.abs(nodeZ(ai.b) - nodeZ(ai.a)), ax = nodeX(ai.a) - dz * LANE, az = nodeZ(ai.a) + dx * LANE; if (s < len - 8) return [ax + dx * s, az + dz * s];
    const [ex, ez] = D(ai.b, ai.c), bx = nodeX(ai.b), bz = nodeZ(ai.b), p0 = [ax + dx * (len - 8), az + dz * (len - 8)], p2 = [bx + ex * 8 - ez * LANE, bz + ez * 8 + ex * LANE], uturn = ex === -dx && ez === -dz, p1 = uturn ? [bx + dx * 6, bz + dz * 6] : ex === dx && ez === dz ? [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2] : dx ? [p2[0], p0[1]] : [p0[0], p2[1]], u = (s - len + 8) / 16;
    if (u > 1) return [p2[0] + ex * (u - 1) * 16, p2[1] + ez * (u - 1) * 16]; const w = 1 - u; return [w * w * p0[0] + 2 * w * u * p1[0] + u * u * p2[0], w * w * p0[1] + 2 * w * u * p1[1] + u * u * p2[1]];
  }
  private free(x: number, z: number, r = 9) { return !G.veh.list.some(v => Math.abs(v.pos.x - x) < r && Math.abs(v.pos.z - z) < r); }
  /** Puts one particular vehicle into the traffic not far from the player. */
  send(type: CarType, color?: string) { const f = G.player.focus; for (let k = 0; k < 120; k++) { const e = EDGES[Math.floor(Math.random() * EDGES.length)], flip = Math.random() < .5, a = flip ? e.b : e.a, b = flip ? e.a : e.b, s = 14 + Math.random() * (e.len - 34), ai: LaneAi = { a, b, c: this.pick(a, b), s, stuck: 0, ignore: 0, shock: 0, cruise: 10, horn: 0, rev: 0 }, [x, z] = this.point(ai, s), d = Math.hypot(x - f.x, z - f.z); if (d < 70 || d > 175 || (this.seen(x, z) && d < 130) || !this.free(x, z, 12)) continue; const [dx, dz] = D(a, b), v = G.veh.spawn(type, x, z, Math.atan2(dx, dz), color); v.driver = 'ai'; v.ai = ai; v.setSpeed(8); return v; } return null; }
  private seen(x: number, z: number) { const c = G.camera, d = Math.hypot(x - c.position.x, z - c.position.z), a = Math.abs(angDiff(G.cam.yaw, Math.atan2(x - c.position.x, z - c.position.z))); return a < .8 && d < 150; }
  private spawn() {
    const f = G.player.focus, n = G.veh.list.filter(v => v.driver === 'ai').length; if (n >= this.max) return;
    for (let k = 0; k < 40; k++) { const e = EDGES[Math.floor(Math.random() * EDGES.length)], flip = Math.random() < .5, a = flip ? e.b : e.a, b = flip ? e.a : e.b, s = 14 + Math.random() * (e.len - 34), ai: LaneAi = { a, b, c: this.pick(a, b), s, stuck: 0, ignore: 0, shock: 0, cruise: 10 + Math.random() * 5, horn: 0, rev: 0 }, [x, z] = this.point(ai, s), d = Math.hypot(x - f.x, z - f.z); if (d < 45 || d > 165 || (this.seen(x, z) && d < 150) || !this.free(x, z, 11)) continue; const [dx, dz] = D(a, b), v = G.veh.spawn(TYPES[Math.floor(Math.random() * TYPES.length)], x, z, Math.atan2(dx, dz)); v.driver = 'ai'; v.ai = ai; v.setSpeed(8); return; }
  }
  private park() {
    const f = G.player.focus, ps = G.city.parking; for (const [i, v] of this.taken) if (v.removed || v.driver !== 'none' || !v.parked) this.taken.delete(i); if (this.taken.size >= this.maxParked) return;
    for (let k = 0; k < 60; k++) { const i = Math.floor(Math.random() * ps.length), q = ps[i], d = Math.hypot(q.x - f.x, q.z - f.z); if (this.taken.has(i) || d > 95 || d < 20 || (d < 80 && this.seen(q.x, q.z)) || !this.free(q.x, q.z, 6) || G.city.nearPlace(q.x, q.z, 5.2)) continue; const v = G.veh.spawn(TYPES[(i * 7 + 3) % TYPES.length], q.x, q.z, q.yaw, undefined, .02); v.parked = true; this.taken.set(i, v); return; }
  }
  update(dt: number) {
    this.t -= dt; const f = G.player.focus; if (this.t < 0) { this.t = .18; this.spawn(); this.park(); for (const v of [...G.veh.list]) { if (v === G.player.car || v.mission || (v.spec.fly && v.pos.y > -7)) continue; const d = v.pos.distanceTo(f), far = v === G.player.lastCar ? 260 : v.driver === 'ai' ? 205 : v.driver === 'cop' ? 190 : 150; if (d > far || (v.dead && d > 70) || (v.pos.y < -7)) G.veh.remove(v); } }
    for (const v of G.veh.list) if (v.driver === 'ai' && !v.dead) this.drive(v, v.ai, dt);
  }
  private drive(v: Vehicle, ai: LaneAi, dt: number) {
    const [dx, dz] = D(ai.a, ai.b), len = Math.abs(nodeX(ai.b) - nodeX(ai.a)) + Math.abs(nodeZ(ai.b) - nodeZ(ai.a)), s = (v.pos.x - nodeX(ai.a)) * dx + (v.pos.z - nodeZ(ai.a)) * dz; if (s < len - 8) ai.s = s; else ai.s += Math.max(0, v.speed) * dt;
    if (ai.s > len + 8) { const c = ai.c; ai.a = ai.b; ai.b = c; ai.c = this.pick(ai.a, ai.b); ai.s = 8; return; }
    const [ex, ez] = D(ai.b, ai.c), turn = ex !== dx || ez !== dz; let tgt = ai.cruise * (len > 200 ? 1.5 : 1) * (1 - G.sky.rain * .2); const left = len - 8 - ai.s; if (turn && left < 22) tgt = Math.min(tgt, 5.2 + Math.max(0, left) * .32);
    const stop = len - 14.2 - ai.s, sig = hasLight(ai.b) ? lightFor(ai.b, dx !== 0, G.time) : 'g'; if (sig !== 'g' && stop > -1.5 && (sig === 'r' || stop > v.speed * .8)) tgt = Math.min(tgt, Math.max(0, stop) * .75);
    let blocked = false; ai.ignore -= dt; if (ai.ignore <= 0) { const look = 7 + v.speed * 1.3; for (const o of G.veh.list) { if (o === v) continue; const rx = o.pos.x - v.pos.x, rz = o.pos.z - v.pos.z, f = rx * v.fwd.x + rz * v.fwd.z, l = rx * v.left.x + rz * v.left.z, gap = f - v.spec.half[2] - o.spec.half[2]; if (f > 0 && gap < look && Math.abs(l + (v.steer * f * .12)) < 1.75) { const ov = Math.max(0, o.vel.x * v.fwd.x + o.vel.z * v.fwd.z); tgt = Math.min(tgt, ov + (gap - 2.2) * .8); blocked = true; } }
      const man = (x: number, y: number, z: number) => { const rx = x - v.pos.x, rz = z - v.pos.z, f = rx * v.fwd.x + rz * v.fwd.z, l = rx * v.left.x + rz * v.left.z; if (f > 0 && f < look + 3 && Math.abs(l) < 1.5 && Math.abs(y - v.pos.y) < 2) { tgt = Math.min(tgt, (f - v.spec.half[2] - 2) * .7); blocked = true; } }; if (!G.player.car) man(G.player.pos.x, G.player.pos.y, G.player.pos.z); for (const n of G.npcs.list) if (!n.inCar && n.state !== 'dead' && Math.abs(n.pos.x - v.pos.x) < 24 && Math.abs(n.pos.z - v.pos.z) < 24) man(n.pos.x, n.pos.y, n.pos.z); }
    if (ai.shock > 0) { ai.shock -= dt; tgt = Math.min(tgt, 2); } tgt = Math.max(0, tgt); const waiting = v.speed < .7 && (sig === 'g' || stop < -1 || stop > 9); ai.stuck = waiting ? ai.stuck + dt : 0; ai.horn -= dt; if (blocked && ai.stuck > 2.5 && ai.horn < 0) { ai.horn = 3 + Math.random() * 5; G.audio.horn(v.pos.x, v.pos.z, 330 + (v.spec.mass % 7) * 22); } if (ai.stuck > 8) { ai.ignore = 2; ai.stuck = 5; ai.rev = Math.random() < .5 ? 1 : 0; } if (ai.stuck > 4.9 && ai.ignore < 0 && !this.seen(v.pos.x, v.pos.z) && v.pos.distanceTo(G.player.focus) > 60) { G.veh.remove(v); return; }
    const la = 5 + v.speed * .45, [tx, tz] = this.point(ai, ai.s + la), ad = steerTo(v, tx, tz, tgt); if (ai.rev > 0) { ai.rev -= dt; v.throttle = -.7; v.steer *= -1; v.handbrake = false; } if (Math.abs(ad) > 1.6 && v.speed < 2 && tgt > 1) { v.throttle = .6; }
  }
}
