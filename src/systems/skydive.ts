import * as THREE from 'three';
import { G } from '../game';
import { GeoBuilder, S } from '../world/geo';
import { cityMat } from '../world/materials';
import { discMat } from '../entities/planeModels';
import { clamp, lerp, smooth } from '../core/math';
import { Marker } from './pickups';

type P3 = [number, number, number];
const CY = 2, FLOOR = CY - 1.2, SEC: [number, number, number][] = [[11.4, .12, -.35], [11.1, .55, -.3], [10.2, 1.12, -.16], [8.9, 1.62, -.04], [7.2, 1.96, 0], [5, 2.05, 0], [-4, 2.05, 0], [-6.4, 1.86, .18], [-8.8, 1.36, .66], [-11, .8, 1.16], [-13, .32, 1.55]];
/** A four-engined transport with its tail ramp down. Nose towards +z, a walk-in hold inside. */
function transport() {
  const g = new GeoBuilder(), at = (z: number) => { let i = 0; while (i < SEC.length - 2 && SEC[i + 1][0] > z) i++; const [a, ra, ya] = SEC[i], [b, rb, yb] = SEC[i + 1], t = clamp((z - a) / (b - a), 0, 1), s = t * t * (3 - 2 * t); return [lerp(ra, rb, i < 3 ? Math.sqrt(t) * .4 + t * .6 : s), lerp(ya, yb, s)]; };
  const P = (z: number, a: number, k = 1): P3 => { const [r, y] = at(z); return [Math.cos(a) * r * k, CY + y + Math.sin(a) * r * k, z]; }, N = 36, zs: number[] = []; for (let z = 11.4; z > -13; z -= z > 8.8 ? .3 : .7) zs.push(z); zs.push(-13);
  for (let i = 0; i < zs.length - 1; i++) for (let k = 0; k < N; k++) { const z0 = zs[i], z1 = zs[i + 1], a0 = (k / N) * Math.PI * 2 - Math.PI / 2, a1 = ((k + 1) / N) * Math.PI * 2 - Math.PI / 2, up = Math.sin((a0 + a1) / 2), side = Math.abs(Math.cos((a0 + a1) / 2)); if (z1 < -4.2 && z1 > -10.4 && up < -.22) continue;
    const glass = z0 < 9.95 && z1 > 8.7 && up > .28 && up < .74 && side > .1, col = glass ? '#0c1418' : up > .12 && up < .3 ? '#e07a3a' : up < -.45 ? '#8f979c' : '#e9e7e0'; g.quad(P(z1, a0), P(z1, a1), P(z0, a1), P(z0, a0), col, S.GLOSS); if (z0 < 6 && z1 > -11) g.quad(P(z0, a0, .94), P(z0, a1, .94), P(z1, a1, .94), P(z1, a0, .94), (i % 3) ? '#7d857f' : '#5d655f', S.METAL); }
  { const [, y] = at(-10.5), c: P3 = [0, CY + y, -10.5]; for (let k = 0; k < N; k++) { const a = k / N * 6.2832, b = (k + 1) / N * 6.2832; g.tri(c, P(-10.5, a, .95), P(-10.5, b, .95), '#565e58', S.METAL); g.tri(c, P(-10.5, b, .95), P(-10.5, a, .95), '#565e58', S.METAL); } }
  // hold: floor, ramp, ribs, benches, cargo and lamps
  g.box(0, FLOOR - .12, .9, 3.04, .12, 10.4, '#4a4f50', { style: S.METAL, bottom: true }); g.quad([-1.45, FLOOR, -4.3], [1.45, FLOOR, -4.3], [1.3, FLOOR - .32, -8.4], [-1.3, FLOOR - .32, -8.4], '#565c5e', S.METAL); g.quad([-1.3, FLOOR - .46, -8.4], [1.3, FLOOR - .46, -8.4], [1.45, FLOOR - .16, -4.3], [-1.45, FLOOR - .16, -4.3], '#8f979c', S.METAL); for (const e of [-1, 1]) { g.beam([e * 1.38, FLOOR + .02, -4.3], [e * 1.25, FLOOR - .28, -8.4], .09, '#e0b030'); g.beam([e * 1.72, FLOOR + 1.9, -5.2], [e * 1.3, FLOOR - .2, -7.6], .05, '#c4c8c8', S.CHROME); g.box(e * 1.36, FLOOR, .6, .46, .42, 8, '#6a3a28', { style: S.FABRIC }); for (let z = -3; z < 5; z += 1) g.beam([e * 1.7, FLOOR + .42, z], [e * 1.62, FLOOR + 1.5, z], .04, '#b8482c', S.FABRIC); }
  g.quad([-1.3, FLOOR - .32, -8.4], [1.3, FLOOR - .32, -8.4], [1.3, FLOOR - .46, -8.4], [-1.3, FLOOR - .46, -8.4], '#e0b030'); for (let z = -3.6; z < 6; z += 1.6) { g.box(0, CY + 1.76, z, .5, .06, .22, '#fff1d6', { style: S.LAMP, bottom: true }); } g.box(0, FLOOR, 4.6, 1.3, 1.2, 1.5, '#7a6a48', { style: S.WOOD }); g.box(0, FLOOR, 5.9, 2.5, 2.7, .1, '#6c746f', { style: S.METAL }); for (const e of [-1, 1]) g.box(e * .9, CY + 1.35, -4.6, .12, .12, .12, '#38ff7a', { style: S.LAMP });
  // lifting surfaces with an aerofoil section
  const AF = [[1, 0], [.72, .055], [.4, .095], [.16, .08], [.03, .035], [0, 0], [.03, -.022], [.2, -.045], [.5, -.04], [.8, -.018]], wing = (a: P3, b: P3, c0: number, c1: number, n: P3, col: string, m = 7) => { const Q = (t: number, k: number): P3 => { const [x, y] = AF[k % AF.length], c = lerp(c0, c1, t); return [a[0] + (b[0] - a[0]) * t + n[0] * y * c, a[1] + (b[1] - a[1]) * t + n[1] * y * c, a[2] + (b[2] - a[2]) * t + c * (.3 - x)]; }, flip = b[0] - a[0] < 0; for (let i = 0; i < m; i++) for (let k = 0; k < AF.length; k++) { const p = Q(i / m, k), q = Q((i + 1) / m, k), r = Q((i + 1) / m, k + 1), s = Q(i / m, k + 1); flip ? g.quad(p, q, r, s, col, S.GLOSS) : g.quad(s, r, q, p, col, S.GLOSS); } for (let k = 1; k < AF.length - 1; k++) { const o = Q(1, 0), p = Q(1, k), q = Q(1, k + 1); flip ? g.tri(o, p, q, col) : g.tri(o, q, p, col); } };
  g.box(0, CY + 1.7, 1.1, 2.6, .75, 4.6, '#e9e7e0', { style: S.GLOSS, taper: .8 }); for (const e of [-1, 1]) { wing([e * .6, CY + 2.2, 1.5], [e * 15.5, CY + 2.55, 1.1], 3.7, 1.7, [0, 1.3, 0], '#dcdbd4', 12); wing([0, CY + 6.7, -12.6], [e * 5.2, CY + 6.8, -12.9], 2.3, 1.3, [0, 1, 0], '#e9e7e0'); for (const [x, y] of [[4.6, CY + 2.02], [9.2, CY + 2.14]]) { const R: [number, number][] = [[4.35, .1], [4.2, .3], [3.7, .52], [2.6, .6], [.6, .52], [-.9, .2], [-1.1, .05]]; for (let i = 0; i < R.length - 1; i++) for (let k = 0; k < 18; k++) { const q = (j: number, a: number): P3 => [e * x + Math.cos(a) * R[j][1], y - .12 + Math.sin(a) * R[j][1], R[j][0]], a0 = k / 18 * 6.2832, a1 = (k + 1) / 18 * 6.2832; g.quad(q(i + 1, a0), q(i + 1, a1), q(i, a1), q(i, a0), i < 2 ? '#3a4044' : i === 2 ? '#e07a3a' : '#dcdbd4', S.GLOSS); } } g.box(e * 15.5, CY + 2.5, 1, .3, .14, .4, e > 0 ? '#ff2a1c' : '#22e06a', { style: S.LAMP }); }
  wing([0, CY + 2, -10.6], [0, CY + 6.9, -12.7], 4.6, 2.4, [1, 0, 0], '#e07a3a'); wing([0, CY + 2, -10.6], [0, CY + 6.9, -12.7], 4.6, 2.4, [-1, 0, 0], '#e07a3a'); return g.build();
}

const DROP = { x: 236, z: -40, y: 600 }, YAW = 1.42, SPEED = 38, HOME = { x: 488, z: 40 };
/** Opening of a new game: a ride in the hold, the leap, free fall and the landing by the beach. */
export class Skydive {
  phase: 'off' | 'ride' | 'hold' | 'fall' = 'off'; private t = 0; private g: THREE.Group | null = null; private props!: THREE.InstancedMesh; private mark: Marker | null = null; private T = new THREE.Vector3(); private wait = 0; private late = false; private puff = 0; private said = 0; private done: () => void = () => {};
  get active() { return this.phase !== 'off'; }
  begin(done: () => void) {
    this.done = done; this.phase = 'ride'; this.t = 0; this.wait = 0; this.said = 0; const g = this.g = new THREE.Group(), m = new THREE.Mesh(transport(), cityMat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); this.props = new THREE.InstancedMesh(new THREE.CircleGeometry(2.05, 48), discMat, 4); [[4.6, 2.02], [9.2, 2.14], [-4.6, 2.02], [-9.2, 2.14]].forEach(([x, y], i) => this.props.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, CY + y - .12, 4.25))); this.props.frustumCulled = false; g.add(this.props); g.rotation.y = YAW; G.scene.add(g); G.player.stage = { speed: 0 }; this.fly(0); this.stand(-1.2); G.cam.cut = () => this.shoot(); G.hud.show(true);
  }
  private fly(dt: number) { this.t += dt; const g = this.g!, s = (this.t - 9) * SPEED; g.position.set(DROP.x + Math.sin(YAW) * s, DROP.y + Math.sin(this.t * .7) * .5, DROP.z + Math.cos(YAW) * s); g.rotation.set(Math.sin(this.t * .5) * .008, YAW, Math.sin(this.t * .63) * .02, 'YXZ'); g.updateMatrixWorld(); }
  private local(x: number, y: number, z: number, o = new THREE.Vector3()) { return o.set(x, y, z).applyMatrix4(this.g!.matrixWorld); }
  private stand(z: number) { const q = this.local(0, FLOOR - Math.max(0, -4.3 - z) * .078, z, this.T); G.player.place(q.x, q.y, q.z, YAW + Math.PI); }
  private shoot() {
    const c = G.camera, sh = Math.sin(G.time * 31) * .006, look = (a: THREE.Vector3, b: THREE.Vector3, f: number) => { c.position.copy(a); c.lookAt(b); if (c.fov !== f || c.near !== .2 || c.far !== 7000) { c.fov = f; c.near = .2; c.far = 7000; c.updateProjectionMatrix(); } }; if (!this.g) return;
    if (this.phase === 'ride' && this.t < 4.4) { const k = this.t / 4.4; look(this.local(lerp(17, 12, k), lerp(8, 4.6, k), lerp(20, 6, k)), this.local(0, 1.6, lerp(1, -4, k)), 50); } else { const k = smooth(4.4, 8.5, this.t); look(this.local(.42 + sh, FLOOR + 1.72 + sh, lerp(3.2, -3.6, k)), this.local(0, FLOOR + lerp(1.1, .5, k), -12), 62); } G.cam.dir.set(0, 0, 1).applyQuaternion(c.quaternion).negate();
  }
  private leap() {
    const p = G.player; this.phase = 'fall'; this.stand(-8.6); p.stage = null; p.vel.set(Math.sin(YAW) * 14, 2.4, Math.cos(YAW) * 14); p.airTime = .3; p.onGround = false; const a = Math.atan2(HOME.x - p.pos.x, HOME.z - p.pos.z); p.yaw = a; G.cam.cut = null; G.cam.yaw = a; G.cam.pitch = .62; G.cam.snap(); G.audio.ui('door'); G.hud.map.way = { ...HOME }; this.mark = new Marker('#ffd23f', 7).at(HOME.x, HOME.z, .1); G.hud.objective(G.input.touch ? '黄色い目印へ向かって降下する ・ ジャンプでパラシュート' : '黄色い目印へ向かって降下する ・ Space でパラシュート');
  }
  /** Straight to the street, as after a landing. */
  skip() { if (!this.active) return; G.player.stage = null; G.cam.cut = null; G.player.teleport(HOME.x, HOME.z, Math.PI / 2); G.player.chute = false; this.finish(); }
  private finish() { this.phase = 'off'; if (this.g) this.drop(); this.mark?.dispose(); this.mark = null; G.audio.plane = 0; G.hud.map.way = null; G.hud.objective(''); this.done(); }
  private drop() { if (!this.g) return; G.scene.remove(this.g); (this.g.children[0] as THREE.Mesh).geometry.dispose(); this.props.dispose(); this.g = null; }
  update(dt: number) {
    if (!this.active) return; const p = G.player, i = G.input, go = i.hit('jump') || i.hit('use') || i.hit('fire'); if (this.g) { this.fly(dt); const d = this.g.position.distanceTo(p.pos); G.audio.plane = this.phase === 'fall' ? clamp(1 - d / 400, 0, 1) * .8 : this.t < 4.4 ? .8 : 1; if (this.phase === 'fall' && d > 1400) this.drop(); }
    if (this.phase === 'ride' || this.phase === 'hold') {
      if (i.hit('enter')) { G.hud.fade(() => this.skip()); return; } if (!this.said && this.t > .8) { this.said = 1; G.hud.say('パイロット', 'パルメラ・シティの上空だ。準備はいいか?', 3.2); } if (this.said === 1 && this.t > 5) { this.said = 2; G.hud.say('パイロット', 'ランプは開いてる。いつでも行け。楽しんでこいよ!', 3.6); }
      if (this.phase === 'ride') { const k = clamp((this.t - 4.4) / 3.9, 0, 1); this.stand(lerp(-1.2, -7.7, k)); p.stage = { speed: k > 0 && k < 1 ? 1.65 : 0 }; if (go && this.t > .6 && this.t < 4.4) this.t = 4.4; else if (k >= 1 || (go && this.t > 5)) { this.phase = 'hold'; p.stage = { speed: 0 }; if (go) { this.leap(); return; } } }
      else { this.stand(-7.7); this.wait += dt; if (go || this.wait > 8) { this.leap(); return; } }
      G.hud.prompt(this.t < 4.4 ? 'F  スキップして街から始める' : 'Space  飛び降りる'); return;
    }
    // free fall: wisps of cloud rush past, nobody else opens the canopy: too late is too late
    const h = p.pos.y - Math.max(0, G.ph.cast(p.pos.x, p.pos.y, p.pos.z, 0, -1, 0, 1200) < 0 ? 0 : p.pos.y - G.ph.cast(p.pos.x, p.pos.y, p.pos.z, 0, -1, 0, 1200)); this.puff -= dt; if (!p.chute && h > 260 && this.puff < 0) { this.puff = .07; const a = Math.random() * 6.28, r = 7 + Math.random() * 26; G.fx.smokeP.emit(p.pos.x + p.vel.x + Math.cos(a) * r, p.pos.y - 46 - Math.random() * 30, p.pos.z + p.vel.z + Math.sin(a) * r, 0, 0, 0, 1.7, 8, 13, .96, .97, 1, .16); }
    if (!p.chute && !p.dead && !p.onGround && !p.swimming && h < 340) { G.hud.prompt(h < 180 ? 'Space  今すぐパラシュートを開け!' : 'Space  パラシュートを開く'); if (h < 180 && !this.late) { this.late = true; G.audio.ui('bad'); G.hud.toast('このままでは墜落する!'); } } if (p.dead || p.swimming || (p.onGround && !p.chute)) this.finish();
  }
}
