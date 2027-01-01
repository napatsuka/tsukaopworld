import * as THREE from 'three';
import { G } from '../game';
import type { Vehicle } from '../entities/vehicle';
import type { CarType } from '../entities/carModels';
import { GeoBuilder } from '../world/geo';
import { U } from '../world/materials';
import { clamp, damp, lerp } from '../core/math';

const SLOTS: { type: CarType; x: number; z: number; yaw: number; color: string; v?: Vehicle }[] = [
  { type: 'plane', x: 1006, z: 392, yaw: 0, color: '#b8281c' }, { type: 'plane', x: 1030, z: 392, yaw: 0, color: '#1a4a8a' }, { type: 'plane', x: 1054, z: 392, yaw: 0, color: '#d08a1c' }, { type: 'jet', x: 1096, z: 388, yaw: 0, color: '#1c2a3a' }, { type: 'jet', x: 1130, z: 388, yaw: 0, color: '#6a1420' }, { type: 'plane', x: 1190, z: 340, yaw: Math.PI, color: '#2a6a4a' },
];
/** Sight-seeing course over the city: x, height, z. */
const RINGS: [number, number, number][] = [[1240, 45, 470], [1000, 80, 200], [780, 70, 0], [708, 55, 0], [560, 60, -230], [330, 120, -330], [120, 130, -200], [-140, 190, -40], [-300, 150, 180], [-120, 110, 420], [200, 80, 540], [560, 60, 480], [800, 40, 470]];

/** Ram-air parachute: nine inflated cells over an arch, open at the nose (+z), with lines, slider and risers. */
function wingCanopy() {
  const CELLS = 9, SUB = 8, N = CELLS * SUB, CH = [[0, .04], [.015, .1], [.05, .145], [.12, .18], [.24, .2], [.4, .19], [.58, .15], [.78, .09], [1, .012], [.8, -.004], [.6, -.012], [.4, -.014], [.22, -.008], [.1, .004], [.035, .016], [0, .04]], MAIN = ['#e4572e', '#f4efe2', '#e4572e', '#e4572e', '#f4efe2', '#e4572e', '#e4572e', '#f4efe2', '#e4572e'];
  const p: number[] = [], c: number[] = [], idx: number[] = [], col = new THREE.Color(), K = CH.length, at = (u: number, t: number, h: number, puff: number): [number, number, number] => { const a = (u - .5) * 2.15, ch = 2.9 * (1 - .34 * Math.pow(Math.abs(u - .5) * 2, 3)), r = 4.15 + (h * ch + puff); return [Math.sin(a) * r, 2.15 + Math.cos(a) * r, 1.15 - (2.9 - ch) * .3 - t * ch]; };
  for (let s = 0; s < CELLS; s++) for (let i = 0; i <= SUB; i++) for (let k = 0; k < K; k++) { const u = (s * SUB + i) / N, [t, h] = CH[k], b = Math.sin(i / SUB * Math.PI), up = k < 9; p.push(...at(u, t, h, Math.pow(b, .7) * (up ? .11 * (1 - t * .75) : -.045 * (1 - t * .6)))); col.set(k === 0 || k === K - 1 || k === K - 2 ? '#2a120c' : MAIN[s]).multiplyScalar(i === 0 || i === SUB ? .72 : up ? 1 : .8); c.push(col.r, col.g, col.b); }
  for (let s = 0; s < CELLS; s++) for (let i = 0; i < SUB; i++) for (let k = 0; k < K - 1; k++) { const a = (s * (SUB + 1) + i) * K + k, b = a + K; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  for (const e of [0, 1]) { const m = p.length / 3; for (let k = 0; k < K; k++) { const [t, h] = CH[k]; p.push(...at(e, t, h, 0)); col.set('#c8431f'); c.push(col.r, col.g, col.b); } for (let k = 1; k < K - 2; k++) idx.push(m, m + k, m + k + 1); for (const [t0, t1] of [[.02, .9]]) { const q = p.length / 3; for (const [t, d] of [[t0, 0], [t1, 0], [.7, -.42], [.15, -.5]]) { const [x, y, z] = at(e, t, 0, d); p.push(x, y, z); col.set('#f4efe2'); c.push(col.r, col.g, col.b); } idx.push(q, q + 1, q + 2, q, q + 2, q + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(idx); g.computeVertexNormals();
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, side: THREE.DoubleSide }); cloth.customProgramCacheKey = () => 'cloth'; cloth.onBeforeCompile = s => { s.uniforms.uSunCol = U.uSunCol; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunCol;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*diffuseColor.rgb*uSunCol*.11;'); };
  const w = new GeoBuilder(), SL = 2.55; for (let s = 0; s <= CELLS; s++) { const e = s < CELLS / 2 ? -1 : 1; for (const [t, f] of [[.06, .07], [.34, .03], [.62, -.03], [.9, -.08]]) { const a = at(s / CELLS, t, -.005, 0), j: [number, number, number] = [e * .24, SL, f]; w.beam(a, j, .009, '#e6e2d6'); } } for (const e of [-1, 1]) for (const f of [.07, -.07]) { w.beam([e * .24, SL, f], [e * .19, 1.5, f * .6], .026, '#20242a'); } for (const e of [-1, 1]) w.beam([e * .24, SL, -.08], [e * .36, 2.05, .1], .01, '#e0b030');
  w.quad([-.27, SL, .14], [.27, SL, .14], [.27, SL + .02, -.14], [-.27, SL + .02, -.14], '#c8431f'); w.quad([-.27, SL - .004, -.14], [.27, SL - .004, -.14], [.27, SL - .004, .14], [-.27, SL - .004, .14], '#a83618');
  const o = new THREE.Group(), m = new THREE.Mesh(g, cloth), l = new THREE.Mesh(w.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 })); m.castShadow = true; o.add(m, l); return o;
}

/** Parked aircraft, the ring course and the parachute canopy. */
export class Airfield {
  private t = 0; private ring: THREE.Mesh; private next: THREE.Mesh; at = -1; private clock = 0; best = 0; private canopy: THREE.Group; private k = 0; private hinted = 0; goal: { x: number; z: number } | null = null;
  constructor(scene: THREE.Scene) {
    const mk = (c: number, o: number) => { const m = new THREE.Mesh(new THREE.TorusGeometry(13, .8, 12, 56), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, toneMapped: false })); m.visible = false; scene.add(m); return m; }; this.ring = mk(0xffb52e, .95); this.next = mk(0x9fe8ff, .35);
this.canopy = wingCanopy(); this.canopy.visible = false; scene.add(this.canopy);
  }
  private loose: { m: THREE.Group; v: THREE.Vector3; t: number }[] = [];
  /** Cut away: the empty canopy collapses and drifts off on its own. */
  release() { if (this.k < .1) return; const m = this.canopy.clone(), p = G.player; G.scene.add(m); this.loose.push({ m, v: new THREE.Vector3(p.vel.x * .3, 1.5, p.vel.z * .3), t: 0 }); this.k = 0; }
  offer() { const p = G.player; if (G.missions.active) { G.hud.toast('ミッション中は受けられない'); return; } G.hud.menu('遊覧飛行チャレンジ', [{ label: this.at >= 0 ? '最初からやり直す' : '参加する', note: `飛行機で空の輪を${RINGS.length}個くぐる  賞金 $3,000${this.best ? `  自己ベスト ${this.best.toFixed(1)}秒` : ''}`, cost: 0, act: () => { this.at = 0; this.clock = 0; void p; return '駐機場の飛行機に乗り込もう'; } }, { label: 'やめる', note: '挑戦中の飛行を取り消す', cost: 0, act: () => { this.at = -1; return '取り消した'; } }]); }
  private fill() {
    const f = G.player.focus; for (const s of SLOTS) { const v = s.v; if (v && !v.removed && !v.dead && v.pos.distanceTo(new THREE.Vector3(s.x, 1, s.z)) < 6) continue; const d = Math.hypot(f.x - s.x, f.z - s.z); if (d > 700 || (v && !v.removed && d < 140) || G.veh.list.some(o => Math.hypot(o.pos.x - s.x, o.pos.z - s.z) < 9)) continue; if (G.veh.list.filter(o => o.spec.fly).length > 10) continue; s.v = G.veh.spawn(s.type, s.x, s.z, s.yaw, s.color, .1); }
    for (const v of [...G.veh.list]) if (v.spec.fly && v !== G.player.car && v !== G.player.lastCar && !SLOTS.some(s => s.v === v && Math.hypot(v.pos.x - s.x, v.pos.z - s.z) < 9) && v.pos.distanceTo(f) > (v.dead ? 120 : 420)) G.veh.remove(v); else if (v.spec.fly && v === G.player.lastCar && v !== G.player.car && v.pos.distanceTo(f) > 700) G.veh.remove(v); if (f.x < 500 && !G.player.car?.spec.fly) for (const s of SLOTS) if (s.v && !s.v.removed && s.v !== G.player.lastCar && Math.hypot(f.x - s.x, f.z - s.z) > 760) G.veh.remove(s.v);
  }
  update(dt: number) {
    this.t -= dt; if (this.t < 0) { this.t = .7; this.fill(); } const p = G.player, car = p.car;
    if (car?.spec.fly && !car.dead) { const kmh = Math.abs(car.speed) * 3.6, vr = Math.round(car.spec.fly.stall * 3.6 / 10) * 10; if (car.grounded > 1 && car.power < .1 && kmh < 5 && this.hinted < 1) { this.hinted = 1; } if (car.grounded > 1 && car.power > .05 && G.time - p.lastAir > 6) G.hud.prompt(kmh > vr ? (G.input.touch ? 'スティックを手前に引いて離陸' : 'Space  離陸') : `滑走中  ${vr} km/h で離陸できる`); else if (car.grounded < 2) { p.lastAir = G.time; if (car.stalled) G.hud.prompt('失速!  機首を下げて出力を上げる'); else if (car.outside) G.hud.prompt('空域の外に出た  街へ引き返す'); } }
    // ring course
    this.goal = null; const on = this.at >= 0 && this.at < RINGS.length; this.ring.visible = on; this.next.visible = on && this.at + 1 < RINGS.length; if (on) { if (this.at > 0 || car?.spec.fly) this.clock += dt; const place = (m: THREE.Mesh, i: number) => { const [x, y, z] = RINGS[i], [a, , b] = i ? RINGS[i - 1] : [1100, 0, 470]; m.position.set(x, y, z); m.rotation.set(0, Math.atan2(x - a, z - b), 0); }; place(this.ring, this.at); if (this.next.visible) place(this.next, this.at + 1); this.ring.scale.setScalar(1 + Math.sin(G.time * 4) * .03); this.goal = { x: RINGS[this.at][0], z: RINGS[this.at][2] };
      if (car?.spec.fly && this.ring.position.distanceTo(car.pos) < 14.5) { this.at++; G.audio.ui('ok'); G.hud.big(`${this.at} / ${RINGS.length}`); if (this.at === RINGS.length) { const first = !this.best; this.best = first ? this.clock : Math.min(this.best, this.clock); const r = first ? 3000 : 1000; p.money += r; G.hud.passed(`遊覧飛行チャレンジ  ${this.clock.toFixed(1)}秒`, r); this.at = -1; } } }
    for (const l of this.loose) { l.t += dt; l.v.multiplyScalar(1 - dt * .5); l.v.y += (-2.6 - l.v.y) * damp(1, dt); l.m.position.addScaledVector(l.v, dt); l.m.rotation.x += dt * .5; l.m.rotation.z += dt * .35; const s = Math.max(.25, 1 - l.t * .3); l.m.scale.set(s, .4 + .3 * Math.sin(l.t * 5) * s, 1); if (l.t > 9 || l.m.position.y < 0) G.scene.remove(l.m); } this.loose = this.loose.filter(l => l.m.parent);
    if (p.chute && G.time - p.openAt > .8 && G.time - p.openAt < 6) G.hud.prompt('Space  切り離して飛び降りる');
    // canopy
    this.k = lerp(this.k, p.chute ? 1 : 0, damp(p.chute ? 5 : 9, dt)); this.canopy.visible = this.k > .03; if (this.canopy.visible) { this.canopy.position.copy(p.pos); this.canopy.rotation.set(clamp(p.speed * .025, 0, .3), p.yaw, Math.sin(G.time * 1.3) * .06, 'YXZ'); this.canopy.scale.set(this.k, .35 + .65 * this.k, this.k); }
  }
}
