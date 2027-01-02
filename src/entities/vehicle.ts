import * as THREE from 'three';
import { Physics, RAPIER, GRP, groups, SEA } from '../core/physics';
import { CarSpec, CarType, SPECS, buildCar, buildWheel, detailMat, wheelMat } from './carModels';
import { buildPlane, buildProp, discMat } from './planeModels';
import { clamp, damp, lerp } from '../core/math';
import { C } from '../core/cheatState';
import { makePoolMaterial } from '../world/materials';
import { G } from '../game';
import { lean } from '../systems/lean';

export const PAINTS = ['#8e1712', '#d7d6d1', '#0c0d0f', '#5f666b', '#1a3352', '#a5a9aa', '#2b2e31', '#c4c2b8', '#24402f', '#5a1420', '#77695a', '#c98a1c', '#134a55'];
export type Driver = 'none' | 'player' | 'ai' | 'cop' | 'racer' | 'target';
const MAX = 34;
const V = new THREE.Vector3(), W = new THREE.Vector3(), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), QS = new THREE.Quaternion(), EU = new THREE.Euler();

export class Vehicle {
  spec: CarSpec; body: RAPIER.RigidBody; collider: RAPIER.Collider; pos = new THREE.Vector3(); quat = new THREE.Quaternion(); fwd = new THREE.Vector3(0, 0, 1); left = new THREE.Vector3(1, 0, 0); up = new THREE.Vector3(0, 1, 0); vel = new THREE.Vector3();
  throttle = 0; steer = 0; handbrake = false; private steerA = 0; driver: Driver = 'none'; hp: number; color = new THREE.Color(); siren = false; dead = false; fire = 0; speed = 0; lateral = 0; grounded = 0; air = 0; flipT = 0; mission = false; parked = false; removed = false; sunk = 0; locked = false;
  impact = 0; private pv = new THREE.Vector3(); private comp = [0, 0, 0, 0]; private spin = 0; private roll = 0; private pitch = 0; braking = false; ai: any = null; boost = 1; /** Seconds without power after a shock. */ stun = 0; /** Aircraft: throttle lever 0..1 and nose command -1..1. */ power = 0; nose = 0; stalled = false; outside = false; private rotor = 0; lastHitByPlayer = -99; idle = 0;
  constructor(public type: CarType, x: number, y: number, z: number, public yaw: number, color: string, private ph: Physics) {
    this.spec = SPECS[type]; this.hp = this.spec.hp; this.color.set(color); const [hx, hy, hz] = this.spec.half, m = this.spec.mass;
    this.body = ph.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }).setAngularDamping(.6).setCcdEnabled(type === 'sports' || !!this.spec.fly)
      .setAdditionalMassProperties(m, { x: 0, y: .32, z: 0 }, { x: m * 1.5, y: m * 1.7, z: m * .62 }, { x: 0, y: 0, z: 0, w: 1 }));
    this.collider = ph.world.createCollider(RAPIER.ColliderDesc.roundCuboid(hx - .12, hy - .12, hz - .12, .12).setTranslation(0, .34 + hy, 0).setDensity(0).setFriction(.15).setRestitution(.12).setCollisionGroups(groups(GRP.CAR, 0xffff)), this.body);
    const w = this.spec.fly?.wing; if (w) ph.world.createCollider(RAPIER.ColliderDesc.cuboid(w[0], .07, .55).setTranslation(0, w[1], w[2]).setDensity(0).setFriction(.3).setCollisionGroups(groups(GRP.CAR, 0xffff)), this.body);
    this.sync();
  }
  sync() {
    const t = this.body.translation(), r = this.body.rotation(), v = this.body.linvel(); this.pos.set(t.x, t.y, t.z); this.quat.set(r.x, r.y, r.z, r.w); this.vel.set(v.x, v.y, v.z);
    this.fwd.set(0, 0, 1).applyQuaternion(this.quat); this.left.set(1, 0, 0).applyQuaternion(this.quat); this.up.set(0, 1, 0).applyQuaternion(this.quat); this.yaw = Math.atan2(this.fwd.x, this.fwd.z); this.speed = this.vel.dot(this.fwd); this.lateral = this.vel.dot(this.left);
  }
  get inWater() { return this.pos.y < SEA + .3; }
  /** Arcade model: ray suspension + direct control of slip and yaw. */
  step(dt: number, wet: number) {
    if (this.stun > 0) { this.stun -= dt; this.throttle = 0; this.steer = 0; } this.impact = 0; const dv = V.copy(this.vel).sub(this.pv); dv.y *= .4; const j = dv.length(); if (j > 4.2 && this.idle > .3) this.impact = j; this.idle += dt;
    const b = this.body; if (b.isSleeping() && !this.throttle && this.driver === 'none') { this.pv.copy(this.vel); return; }
    const s = this.spec, m = s.mass, rest = .34, maxL = rest + s.wheelR; this.grounded = 0; const wx = s.track ?? s.half[0] - .16;
    const imp: [number, number, number, number][] = [];
    for (let i = 0; i < 4; i++) {
      const ww = s.fly && i > 1 ? .3 : wx; V.set(i & 1 ? ww : -ww, rest + s.wheelR * .0 + .32, s.wheelZ[i >> 1]).applyQuaternion(this.quat).add(this.pos);
      const L = maxL + .02, h = this.ph.cast(V.x, V.y, V.z, -this.up.x, -this.up.y, -this.up.z, L + .1, GRP.STATIC);
      const c = h >= 0 ? clamp(rest + .32 + .12 - h, 0, .5) : 0; this.comp[i] = lerp(this.comp[i], h >= 0 ? clamp(rest + .32 - h, -.12, .25) : -.12, damp(22, dt));
      if (c > 0) { this.grounded++; const av = b.angvel(), rx = V.x - this.pos.x, ry = V.y - this.pos.y, rz = V.z - this.pos.z, vy = (this.vel.x + av.y * rz - av.z * ry) * this.up.x + (this.vel.y + av.z * rx - av.x * rz) * this.up.y + (this.vel.z + av.x * ry - av.y * rx) * this.up.z;
        const f = Math.max(0, m * 42 * c - m * 3.6 * vy) * dt; imp.push([V.x, V.y, V.z, f]); }
    }
    this.steerA = lerp(this.steerA, this.steer, damp(this.driver === 'player' ? 7 : 12, dt));
    if (this.inWater) { this.sunk += dt; b.setLinvel({ x: this.vel.x * (1 - dt * 1.6), y: Math.max(this.vel.y * (1 - 3 * dt), -1.4), z: this.vel.z * (1 - dt * 1.6) }, true); this.throttle = 0; this.pv.copy(this.vel); return; }
    if (s.fly) { this.fly(dt, imp); return; }
    if (this.grounded >= 2) {
      this.air = 0; const f = this.fwd, l = this.left, sp = this.speed, thr = this.dead ? 0 : this.throttle, tb = C.turbo && this.driver === 'player' ? 1.6 : 1, top = s.max * this.boost * tb; let a = 0; this.braking = false;
      if (thr > 0) a = sp < -.5 ? 26 : s.accel * this.boost * tb * thr * clamp(1.08 - sp / top, 0, 1) * (sp < 8 ? 1 : 1 - .3 * clamp((sp - 8) / 40, 0, 1)); else if (thr < 0) a = sp > .8 ? 26 * thr : 7 * thr * clamp(1 + sp / 11, 0, 1);
      if ((thr < 0 && sp > .8) || (thr > 0 && sp < -.5) || this.handbrake) this.braking = true;
      if (this.handbrake) a = -Math.sign(sp) * Math.min(Math.abs(sp) / dt, 9); else if (!thr) a = -Math.sign(sp) * Math.min(Math.abs(sp) / dt, this.driver === 'none' ? 9 : 1.6 + Math.abs(sp) * .05);
      const gripK = (1 - wet * .3), g = (this.handbrake ? 1.5 : s.grip) * gripK, cap = (this.handbrake ? 10 : 30) * gripK * dt; const dl = clamp(-this.lateral * (1 - Math.exp(-g * dt)), -cap, cap);
      b.applyImpulse({ x: (f.x * a * dt + l.x * dl) * m, y: (f.y * a * dt + l.y * dl) * m, z: (f.z * a * dt + l.z * dl) * m }, true);
      const maxS = s.steer / (1 + Math.pow(Math.abs(sp) / 17, 1.35)), wb = s.wheelZ[1] - s.wheelZ[0]; let yr = sp * Math.tan(this.steerA * maxS) / wb; if (this.handbrake) yr *= 1.55; yr = clamp(yr, -2.6, 2.6);
      const av = b.angvel(), cur = av.x * this.up.x + av.y * this.up.y + av.z * this.up.z, d = (yr - cur) * damp(this.handbrake ? 5 : 11, dt); b.setAngvel({ x: av.x + this.up.x * d, y: av.y + this.up.y * d, z: av.z + this.up.z * d }, true);
      this.roll = lerp(this.roll, clamp(-yr * sp * .0032, -.07, .07), damp(6, dt)); this.pitch = lerp(this.pitch, clamp(-a * .0022, -.035, .05), damp(6, dt));
    } else { this.air += dt; this.roll *= 1 - 3 * dt; this.pitch *= 1 - 3 * dt; const av = b.angvel(); b.setAngvel({ x: av.x * (1 - 1.5 * dt), y: av.y, z: av.z * (1 - 1.5 * dt) }, true); }
    for (const [x, y, z, f] of imp) b.applyImpulseAtPoint({ x: this.up.x * f, y: this.up.y * f, z: this.up.z * f }, { x, y, z }, true);
    if (this.up.y < .35 && this.vel.length() < 3) { this.flipT += dt; if (this.flipT > 1.6) this.righten(); } else this.flipT = 0;
    const v = b.linvel(); this.pv.set(v.x, v.y, v.z); this.spin += this.speed / s.wheelR * dt * (this.handbrake ? 0 : 1);
  }
  /** Arcade flight: attitude is commanded and self-levels, speed and height trade against each other, and lift fades below stall speed. */
  private fly(dt: number, imp: [number, number, number, number][]) {
    const s = this.spec, F = s.fly!, b = this.body, m = s.mass, f = this.fwd, l = this.left, sp = this.speed, live = this.driver !== 'none' && !this.dead; if (!live) { this.power = Math.max(0, this.power - dt * .5); this.nose = -.25; this.steer = 0; }
    const lift = clamp(sp / F.stall, 0, 1) ** 2, bank = Math.asin(clamp(l.y, -1, 1)), pit = Math.asin(clamp(f.y, -1, 1)), ground = this.grounded >= 2, drag = F.thrust / (s.max * s.max); let a = F.thrust * this.power - drag * sp * Math.abs(sp) - 9.8 * f.y * (ground ? 0 : 1), up = 20 * lift; this.stalled = !ground && sp < F.stall * .86; this.braking = false; this.rotor += dt * (live ? 26 + this.power * 60 : this.power * 60);
    const R = 1900; this.outside = Math.abs(this.pos.x - 330) > R || Math.abs(this.pos.z) > R - 300 || this.pos.y > 520; const av = b.angvel(); let wx = av.x, wy = av.y, wz = av.z;
    if (ground) {
      this.air = 0; if (this.throttle < 0 && this.power < .03) { this.braking = true; a = sp > .4 ? -10 : this.throttle < 0 && sp > -3 ? -2.5 : 0; } else if (this.power < .02) a -= Math.sign(sp) * Math.min(Math.abs(sp) / dt, 1.4); if (!live) a = -Math.sign(sp) * Math.min(Math.abs(sp) / dt, 5);
      const dl = clamp(-this.lateral * (1 - Math.exp(-s.grip * dt)), -.5, .5); b.applyImpulse({ x: (f.x * a * dt + l.x * dl) * m, y: 0, z: (f.z * a * dt + l.z * dl) * m }, true);
      const yr = clamp(sp * Math.tan(this.steerA * s.steer / (1 + (Math.abs(sp) / 13) ** 1.5)) / (s.wheelZ[1] - s.wheelZ[0]), -.9, .9), k = damp(9, dt); wy = lerp(wy, yr, k); if (this.nose > .1 && sp > F.stall * .96) { up += 7 * this.nose; const q = -.55 * this.nose; wx = lerp(wx, l.x * q, k); wz = lerp(wz, l.z * q, k); }
    } else {
      this.air += dt; const q = clamp(sp / (F.stall * .75), .12, 1), dive = (1 - lift) * .7; let steer = this.steerA, nose = this.nose; if (this.outside && live) { steer = clamp(Math.sin(Math.atan2(330 - this.pos.x, -this.pos.z) - this.yaw) * 2 + (Math.cos(Math.atan2(330 - this.pos.x, -this.pos.z) - this.yaw) < 0 ? .8 : 0), -1, 1); if (this.pos.y > 500) nose = Math.min(nose, -.2); }
      const h = this.ph.cast(this.pos.x, this.pos.y, this.pos.z, 0, -1, 0, 9), tb = -steer * .98, tp = (nose > 0 ? nose * .48 : nose * .5) - dive; if (h > 0 && h < 6 && live && nose > -.5 && sp > F.stall * .7) up += clamp((-2 - this.vel.y) * 6, 0, 16);
      const yr = -Math.sin(bank) * 30 / Math.max(sp, 24), rr = clamp((tb - bank) * 2.6, -1.7, 1.7), pr = clamp((tp - pit) * 1.9, -.95, .95), k = damp(7 * q, dt); wx = lerp(wx, f.x * rr - l.x * pr, k); wy = lerp(wy, yr + f.y * rr - l.y * pr, k); wz = lerp(wz, f.z * rr - l.z * pr, k);
      const pd = 1 - Math.exp(-dt * 2.6 * lift), v = this.vel; b.applyImpulse({ x: (f.x * a * dt - (v.x - f.x * sp) * pd) * m, y: (f.y * a * dt - (v.y - f.y * sp) * pd) * m, z: (f.z * a * dt - (v.z - f.z * sp) * pd) * m }, true);
    }
    b.applyImpulse({ x: 0, y: Math.min(up, 28) * dt * m, z: 0 }, true); if (live || !ground) b.setAngvel({ x: wx, y: wy, z: wz }, true); this.roll = this.pitch = 0;
    for (const [x, y, z, q] of imp) b.applyImpulseAtPoint({ x: 0, y: q, z: 0 }, { x, y, z }, true);
    if (this.up.y < .35 && this.vel.length() < 3) { this.flipT += dt; if (this.flipT > 2.5) this.righten(); } else this.flipT = 0; const v = b.linvel(); this.pv.set(v.x, v.y, v.z); this.spin += this.speed / s.wheelR * dt * (ground ? 1 : .2);
  }
  /** Height above whatever is below. */
  get height() { const h = this.ph.cast(this.pos.x, this.pos.y + .2, this.pos.z, 0, -1, 0, 700); return h < 0 ? Math.max(0, this.pos.y - SEA) : Math.min(h, Math.max(0, this.pos.y - SEA)); }
  propMatrix(out: THREE.Matrix4) { const p = this.spec.fly!.prop!; out.compose(V.copy(this.pos), this.quat, ONE); return out.multiply(M2.makeRotationZ(this.rotor).setPosition(0, p[0], p[1])); }
  righten() { this.flipT = 0; this.place(this.pos.x, this.pos.y + .8, this.pos.z, this.yaw); }
  place(x: number, y: number, z: number, yaw: number) { this.body.setTranslation({ x, y, z }, true); this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true); this.pv.set(0, 0, 0); this.idle = 0; this.sync(); }
  setSpeed(v: number) { this.body.setLinvel({ x: this.fwd.x * v, y: 0, z: this.fwd.z * v }, true); this.pv.set(this.fwd.x * v, 0, this.fwd.z * v); this.idle = 0; this.sync(); }
  visual(out: THREE.Matrix4) { QS.setFromEuler(EU.set(this.pitch, 0, this.roll)); return out.compose(V.copy(this.pos), this.quat, ONE).multiply(M2.compose(W.set(0, 0, 0), QS, ONE)); }
  wheelMatrix(i: number, out: THREE.Matrix4) {
    const s = this.spec, r = s.wheelR, L = i & 1, w = s.fly ? .15 : .24, nz = s.fly && i > 1, x = (nz ? .07 : s.track ?? s.half[0] - .1) * (L ? 1 : -1); QS.setFromEuler(EU.set(this.spin * (L ? 1 : -1), 0, 0)); const st = i >> 1 && !(s.fly && this.grounded < 2) ? this.steerA * .5 : 0;
    out.compose(V.copy(this.pos), this.quat, ONE); M2.makeRotationY(st + (L ? 0 : Math.PI)).setPosition(x, r + this.comp[i] - .0, s.wheelZ[i >> 1]); return out.multiply(M2).multiply(M2.compose(W.set(0, 0, 0), QS, new THREE.Vector3(w, r, r)));
  }
  local(x: number, y: number, z: number, out = new THREE.Vector3()) { return out.set(x, y, z).applyQuaternion(this.quat).add(this.pos); }
  /** Is a point inside the car's footprint (plus margin)? */
  touches(p: THREE.Vector3, m: number) { V.copy(p).sub(this.pos); return Math.abs(V.dot(this.left)) < this.spec.half[0] + m && Math.abs(V.dot(this.fwd)) < this.spec.half[2] + m && Math.abs(V.y) < 2; }
}

export class Vehicles {
  list: Vehicle[] = []; private m = {} as Record<CarType, { paint: THREE.InstancedMesh; glass: THREE.InstancedMesh; detail: THREE.InstancedMesh; state: THREE.InstancedBufferAttribute }>; private wheels: THREE.InstancedMesh; private beams: THREE.InstancedMesh; private prop!: THREE.InstancedMesh; private disc!: THREE.InstancedMesh;
  constructor(private ph: Physics, scene: THREE.Scene) {
    for (const t of Object.keys(SPECS) as CarType[]) { const g = SPECS[t].fly ? buildPlane(t) : buildCar(t), paint = new THREE.InstancedMesh(g.paint, g.paintMat, MAX), glass = new THREE.InstancedMesh(g.glass, g.glassMat, MAX), state = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); for (const q of [g.detail, g.paint, g.glass]) q.setAttribute('iState', state); const detail = new THREE.InstancedMesh(g.detail, detailMat, MAX);
      for (const m of [paint, detail, glass]) { m.castShadow = m !== glass; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); } paint.setColorAt(0, new THREE.Color()); detail.setColorAt(0, new THREE.Color(1, 1, 1)); this.m[t] = { paint, detail, glass, state }; glass.renderOrder = 4; }
    const pg = buildProp(); this.prop = new THREE.InstancedMesh(pg.blades, detailMat, 16); this.disc = new THREE.InstancedMesh(pg.disc, discMat, 16); for (const m of [this.prop, this.disc]) { m.frustumCulled = false; m.count = 0; scene.add(m); } this.prop.castShadow = true; this.disc.renderOrder = 5;
    this.wheels = new THREE.InstancedMesh(buildWheel(), wheelMat, 400); this.wheels.castShadow = true; this.wheels.frustumCulled = false; scene.add(this.wheels);
    this.beams = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), makePoolMaterial(), 100); this.beams.frustumCulled = false; this.beams.renderOrder = 3; this.beams.setColorAt(0, new THREE.Color()); scene.add(this.beams);
  }
  spawn(type: CarType, x: number, z: number, yaw: number, color?: string, y = .15) { const c = color ?? (type === 'taxi' ? '#d99a12' : type === 'police' ? '#0a0c10' : PAINTS[Math.floor(Math.random() * PAINTS.length)]); const v = new Vehicle(type, x, y, z, yaw, c, this.ph); this.list.push(v); return v; }
  remove(v: Vehicle) { if (v.removed) return; v.removed = true; this.ph.world.removeRigidBody(v.body); this.list.splice(this.list.indexOf(v), 1); }
  step(dt: number, wet: number) { for (const v of this.list) v.step(dt, wet); }
  sync() { for (const v of this.list) v.sync(); }
  nearest(p: THREE.Vector3, r: number, f: (v: Vehicle) => boolean = () => true) { let b: Vehicle | null = null, bd = r; for (const v of this.list) { const d = v.pos.distanceTo(p); if (d < bd && f(v)) { bd = d; b = v; } } return b; }
  render() {
    const n = {} as Record<CarType, number>; let w = 0, bm = 0, np = 0, nd = 0; const dark = new THREE.Color('#1a1817'), c = new THREE.Color(), few = lean(), eye = G.camera.position, look = few ? G.camera.getWorldDirection(new THREE.Vector3()) : V;
    for (const t of Object.keys(this.m) as CarType[]) this.m[t].detail.castShadow = !few; this.wheels.castShadow = !few;
    for (const v of this.list) { let far = 0; if (few) { far = v.pos.distanceTo(eye); if (far > 260 || (far > 22 && V.copy(v.pos).sub(eye).dot(look) < far * .25)) continue; } const i = n[v.type] ?? 0; if (i >= MAX) continue; n[v.type] = i + 1; const r = this.m[v.type]; v.visual(M); r.paint.setMatrixAt(i, M); r.detail.setMatrixAt(i, M); r.glass.setMatrixAt(i, M); r.paint.setColorAt(i, v.dead ? dark : c.copy(v.color).lerp(dark, .35 * (1 - clamp(v.hp / v.spec.hp, 0, 1)))); r.detail.setColorAt(i, v.dead ? dark : c.setRGB(1, 1, 1));
      const on = v.driver !== 'none' && !v.dead; r.state.setXYZW(i, on ? 1 : 0, on && v.braking ? 1 : 0, v.siren && !v.dead ? 1 : 0, v.dead ? 1 : 0); for (let k = 0; k < 4 && w < 400 && far < 120; k++) this.wheels.setMatrixAt(w++, v.wheelMatrix(k, M));
      if (v.spec.fly?.prop && np < 16) { v.propMatrix(M); this.prop.setMatrixAt(np++, M); if (v.driver !== 'none') this.disc.setMatrixAt(nd++, M); }
      if (on && bm < 100 && v.up.y > .8 && !v.spec.fly) { M.compose(V.copy(v.pos).addScaledVector(v.fwd, v.spec.half[2] + 6).setY(v.pos.y + .06), v.quat, W.set(6, 1, 13)); this.beams.setMatrixAt(bm, M); this.beams.setColorAt(bm++, c.setRGB(.42, .38, .28)); } }
    for (const t of Object.keys(this.m) as CarType[]) { const r = this.m[t], k = n[t] ?? 0; r.paint.visible = r.detail.visible = r.glass.visible = k > 0; if (!k) continue; r.paint.count = r.detail.count = r.glass.count = k; r.glass.instanceMatrix.needsUpdate = r.paint.instanceMatrix.needsUpdate = r.detail.instanceMatrix.needsUpdate = r.state.needsUpdate = true; if (r.paint.instanceColor) r.paint.instanceColor.needsUpdate = r.detail.instanceColor!.needsUpdate = true; }
    this.prop.visible = np > 0; this.disc.visible = nd > 0; this.wheels.visible = w > 0; this.beams.visible = bm > 0; this.prop.count = np; this.disc.count = nd; this.prop.instanceMatrix.needsUpdate = this.disc.instanceMatrix.needsUpdate = true; this.wheels.count = w; this.wheels.instanceMatrix.needsUpdate = true; this.beams.count = bm; this.beams.instanceMatrix.needsUpdate = true; if (this.beams.instanceColor) this.beams.instanceColor.needsUpdate = true;
  }
}
