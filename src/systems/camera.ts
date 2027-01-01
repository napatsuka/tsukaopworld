import * as THREE from 'three';
import { G } from '../game';
import { angDiff, clamp, damp, lerp } from '../core/math';
import { GRP } from '../core/physics';

export class ChaseCam {
  yaw = Math.PI; pitch = .12; dist = 4; aim = 0; private look = new THREE.Vector3(); private pos = new THREE.Vector3(); private d = 4; mode = 0; dir = new THREE.Vector3(); recoil = 0; private init = false;
  snap() { this.init = false; } /** Replaces the chase camera during cutscenes. */ cut: (() => void) | null = null;
  update(dt: number) {
    if (this.cut) { this.cut(); return; }
    const p = G.player, i = G.input, car = p.car, inv = G.settings.invert ? -1 : 1, zoom = p.aiming && !car && p.weapon === 5, ls = p.scoped ? .16 : p.aiming ? .6 : 1; this.yaw -= i.lookX * ls; this.pitch = clamp(this.pitch + i.lookY * inv * ls, -1.42, 1.25); this.recoil *= 1 - damp(9, dt);
    this.aim = lerp(this.aim, p.aiming ? 1 : 0, damp(12, dt)); let yaw = this.yaw, tx: number, ty: number, tz: number, dist: number, side = 0;
    if (car) {
      const sp = Math.abs(car.speed); if (G.time - i.lastLook > 1.4 && !p.aiming) { const back = car.speed < -3; const want = car.vel.length() > 4 ? Math.atan2(car.vel.x, car.vel.z) : car.yaw + (back ? Math.PI : 0); this.yaw += angDiff(this.yaw, want) * damp(sp > 2 ? 3.4 : 1.2, dt); this.pitch = lerp(this.pitch, car.spec.fly && car.grounded < 2 ? .13 - Math.asin(clamp(car.fwd.y, -1, 1)) * .75 : .16, damp(2, dt)); }
      if (i.is('back')) yaw = car.yaw + Math.PI; else yaw = this.yaw; const h = car.spec.half[1] * 2; tx = car.pos.x; ty = car.pos.y + h + .35; tz = car.pos.z; dist = lerp([5.4, 7.5, 3.6][this.mode] + car.spec.half[2] * .55 + sp * .03 + (car.spec.fly ? [4.5, 9, 1.5][this.mode] : 0), 4.2, this.aim); side = this.aim * .9;
    } else { tx = p.pos.x; ty = p.pos.y + (p.state.rag ? .75 : lerp(1.5, 1.62, this.aim)); tz = p.pos.z; const inn = G.rooms.inside ? 1 : 0; dist = lerp(inn ? [2.1, 2.7, 1.5][this.mode] : [3.9, 5.6, 2.6][this.mode], zoom ? .1 : inn ? 1.25 : 1.75, this.aim); if (p.sitting) { ty = p.pos.y + 1.15; } if (p.state.pose === 'dive' || p.chute) { dist = p.chute ? [7.5, 11, 5][this.mode] : [5.2, 7.5, 3.6][this.mode]; ty = p.pos.y + (p.chute ? 2.2 : .75); } side = lerp(inn ? .42 : .35, zoom ? 0 : p.weapon === 6 ? .95 : .55, this.aim); }
    const t = this.look; if (!this.init) t.set(tx, ty, tz); else { const k = damp(car ? 22 : 18, dt); t.x = lerp(t.x, tx, k); t.y = lerp(t.y, ty, damp(car ? 11 : 13, dt)); t.z = lerp(t.z, tz, k); if (car) { t.x = tx; t.z = tz; } }
    const pt = this.pitch - this.recoil, cp = Math.cos(pt), dx = Math.sin(yaw) * cp, dy = -Math.sin(pt), dz = Math.cos(yaw) * cp; this.dir.set(dx, dy, dz); const op = Math.max(pt, car ? -.3 : -.42), oc = Math.cos(op), bx = Math.sin(yaw) * oc, by = -Math.sin(op), bz = Math.cos(yaw) * oc; /* looking up, the camera stays behind the shoulder and only tilts */ const rx = -Math.cos(yaw), rz = Math.sin(yaw); let ox = t.x, oz = t.z; const sc = side > .05 ? G.ph.cast(t.x, t.y, t.z, rx, 0, rz, side + .25, GRP.STATIC) : -1, sd = sc >= 0 ? Math.max(0, sc - .25) : side; ox += rx * sd; oz += rz * sd;
    const h = G.ph.cast(ox, t.y, oz, -bx, -by, -bz, dist + .35, G.rooms.inside ? GRP.STATIC | GRP.POST : GRP.STATIC), want = h >= 0 ? Math.max(Math.min(.5, dist), h - (G.rooms.inside ? .2 : .3)) : dist; this.d = !this.init || want < this.d ? want : lerp(this.d, want, damp(4, dt)); this.init = true;
    this.pos.set(ox - bx * this.d, Math.max(t.y - by * this.d, .3 + (t.x > 585 && t.x < 838 || G.player.pos.y < -.5 ? -1.6 : 0)), oz - bz * this.d); const s = G.fx.shake * .35, c = G.camera, far = this.pos.y > 120 ? 7000 : 2600, nr = car?.spec.fly || p.chute || this.pos.y > 30 ? .7 : .15; if (c.near !== nr || c.far !== far) { c.near = nr; c.far = far; c.updateProjectionMatrix(); } c.position.copy(this.pos); c.position.x += Math.sin(G.time * 61) * s; c.position.y += Math.sin(G.time * 73) * s; c.lookAt(this.pos.x + dx, this.pos.y + dy, this.pos.z + dz);
    const sp = car ? clamp(Math.abs(car.speed) / 55, 0, 1) : 0, fov = lerp((G.rooms.inside ? 70 : 62) + sp * 17, zoom ? (p.scoped ? 11 : 30) : 46, this.aim) + (p.state.pose === 'dive' ? clamp(-p.vel.y / 74, 0, 1) * 20 : 0); if (Math.abs(c.fov - fov) > .05) { c.fov = lerp(c.fov, fov, damp(7, dt)); c.updateProjectionMatrix(); }
  }
  title(t: number) { const a = t * .035 + 1.2, c = G.camera; c.position.set(560 + Math.cos(a) * 150, 34 + Math.sin(t * .11) * 10, 20 + Math.sin(a) * 210); c.lookAt(430 + Math.sin(t * .05) * 40, 26, Math.sin(t * .04) * 60); if (c.fov !== 52) { c.fov = 52; c.updateProjectionMatrix(); } }
}
