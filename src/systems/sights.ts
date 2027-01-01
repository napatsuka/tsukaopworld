import * as THREE from 'three';
import { G } from '../game';
import { GRP, RAPIER, groups } from '../core/physics';
import { cityMat, paneMat } from '../world/materials';
import { RAIL, TOWER, carriage } from '../world/quarters';

/** Trains on the elevated line, the lift of the lattice tower and the big screens. */
const CARS = 3, LEN = 17.4, FLOOR = .32 + .68;
interface Train { x: number; v: number; dir: 1 | -1; side: 1 | -1; stop: number; wait: number; cars: THREE.Group[]; bodies: RAPIER.RigidBody[] }
export class Sights {
  private trains: Train[] = []; private ride: { t: Train; x: number; z: number; s: number } | null = null; private ctx: CanvasRenderingContext2D; private tex: THREE.CanvasTexture; private adT = 0; private at = 0;
  constructor(scene: THREE.Scene) {
    const models = ([1, 0, -1] as const).map(k => { const m = carriage(k); return [m.body.buildSmall(), m.glass.build()] as const; });
    for (const side of [1, -1] as const) { const cars: THREE.Group[] = [], bodies: RAPIER.RigidBody[] = []; for (let i = 0; i < CARS; i++) { const g = new THREE.Group(), [b, q] = models[i], m = new THREE.Mesh(b, cityMat), p = new THREE.Mesh(q, paneMat); m.castShadow = m.receiveShadow = true; p.renderOrder = 3; g.add(m, p); scene.add(g); cars.push(g); const o = G.ph.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()); G.ph.world.createCollider(RAPIER.ColliderDesc.cuboid(8.5, 1.45, 1.4).setCollisionGroups(groups(GRP.POST, 0xffff)), o); bodies.push(o); } this.trains.push({ x: side > 0 ? -300 : 330, v: 0, dir: side, side, stop: side > 0 ? 1 : 1, wait: 0, cars, bodies }); }
    const c = G.city.screenCanvas; this.ctx = c.getContext('2d')!; this.tex = G.city.screenTex; this.draw(0);
  }
  /** Where the passengers stand is known to the camera and the player's own movement. */
  get riding() { return !!this.ride; }
  private move(t: Train, dt: number) {
    if (t.wait > 0) { t.wait -= dt; t.v = 0; if (t.wait <= 0) { t.stop += t.dir; if (t.stop < 0 || t.stop >= RAIL.stops.length) { t.dir = -t.dir as 1 | -1; t.stop += t.dir * 2; } if (this.near(t)) G.audio.doors(); } }
    else { const goal = RAIL.stops[t.stop], d = Math.abs(goal - t.x), want = Math.min(21, Math.sqrt(2 * 1.5 * Math.max(0, d - .04)) + .12); t.v += Math.max(-2.4 * dt, Math.min(1.6 * dt, want - t.v)); t.x += Math.sign(goal - t.x) * Math.min(d, t.v * dt); if (d < .12) { t.x = goal; t.wait = 9; if (this.near(t)) G.audio.doors(); } }
    t.cars.forEach((g, i) => { const x = t.x + (1 - i) * LEN; g.position.set(x, RAIL.y + .92, RAIL.z + t.side * 2.2); t.bodies[i].setNextKinematicTranslation({ x, y: RAIL.y + 2.5, z: RAIL.z + t.side * 2.2 }); t.bodies[i].setEnabled(this.ride?.t !== t); });
  }
  private near(t: Train) { return Math.hypot(G.player.pos.x - t.x, G.player.pos.z - RAIL.z) < 90; }
  update(dt: number) {
    const p = G.player, i = G.input; for (const t of this.trains) { this.move(t, dt); const d = Math.hypot(Math.max(0, Math.abs(p.pos.x - t.x) - 25), p.pos.y - RAIL.y, p.pos.z - RAIL.z); G.audio.train(t.side, t.v / 21, d); }
    if (this.ride) {
      const r = this.ride, t = r.t; r.s += dt; if (p.dead || p.car) { this.ride = null; return; } r.x = Math.max(-24, Math.min(24, r.x + p.vel.x * dt * .35)); r.z = Math.max(-.65, Math.min(.65, r.z + p.vel.z * dt * .35)); this.place(t.x + r.x, RAIL.y + .92 + .33, RAIL.z + t.side * 2.2 + r.z);
      if (t.wait > .4 && r.s > .6) { G.hud.prompt(`E  ${RAIL.names[t.stop]}で降りる`); if (i.hit('use')) { this.ride = null; this.place(t.x + r.x, RAIL.y + 1.2, RAIL.z + t.side * 5.6); } } else G.hud.prompt(`次は ${RAIL.names[t.stop]}`); return;
    }
    if (p.car || p.dead) return; const up = p.pos.y > RAIL.y + .6 && p.pos.y < RAIL.y + 3;
    if (up) for (const t of this.trains) if (t.wait > .8 && Math.abs(p.pos.x - t.x) < 25 && Math.abs(p.pos.z - RAIL.z - t.side * 5.3) < 1.7) { G.hud.prompt('E  電車に乗る'); if (i.hit('use')) { this.ride = { t, x: p.pos.x - t.x, z: 0, s: 0 }; p.weapon = 0; } return; }
    const tx = p.pos.x - TOWER.x, tz = p.pos.z - TOWER.z; if (Math.abs(tx) < 2.2 && tz > 2 && tz < 7.4) { if (p.pos.y < 3 && tz > 4) { G.hud.prompt('E  展望台へ上がる'); if (i.hit('use')) this.lift(TOWER.x, TOWER.deck + .15, TOWER.z + 4); } else if (Math.abs(p.pos.y - TOWER.deck) < 2) { G.hud.prompt('E  地上へ降りる'); if (i.hit('use')) this.lift(TOWER.x, .3, TOWER.z + 6.4); } }
    this.adT -= dt; this.at += dt; if (this.adT < 0 && Math.hypot(p.pos.x, p.pos.z) < 260) { this.adT = G.settings.quality === 'low' ? .33 : .1; this.draw(this.at); }
  }
  private place(x: number, y: number, z: number) { const p = G.player; p.pos.set(x, y, z); p.body.setTranslation({ x, y: y + .89, z }, true); p.body.setNextKinematicTranslation({ x, y: y + .89, z }); p.airTime = 0; p.vel.y = 0; }
  private lift(x: number, y: number, z: number) { G.audio.ui('click'); G.hud.fade(() => this.place(x, y, z)); }
  /** Three made-up commercials, 512 x 384 each, side by side. */
  private draw(t: number) {
    const x = this.ctx, H = 384, W = 512, box = (i: number, f: () => void) => { x.save(); x.translate(i * W, 0); x.beginPath(); x.rect(0, 0, W, H); x.clip(); f(); x.restore(); }, text = (s: string, px: number, py: number, size: number, c: string, font = '"Zen Kaku Gothic New", sans-serif') => { x.font = `900 ${size}px ${font}`; x.fillStyle = c; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, px, py); };
    const soda = () => { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a9fd8'); g.addColorStop(1, '#0a3f9c'); x.fillStyle = g; x.fillRect(0, 0, W, H); for (let i = 0; i < 46; i++) { const y = H - (t * (40 + i % 7 * 16) + i * 53) % (H + 40), px = (i * 97) % W + Math.sin(t * 2 + i) * 9; x.beginPath(); x.arc(px, y, 4 + i % 5 * 3, 0, 7); x.fillStyle = '#ffffff40'; x.fill(); } x.save(); x.translate(130, 205 + Math.sin(t * 1.6) * 10); x.rotate(Math.sin(t * .9) * .16); x.fillStyle = '#e8f6ff'; x.beginPath(); x.roundRect(-58, -125, 116, 250, 22); x.fill(); x.fillStyle = '#ff5a4a'; x.fillRect(-58, -40, 116, 90); text('潮', 0, 6, 74, '#fff'); x.restore(); text('潮風', 350, 130, 92, '#fff', '"Dela Gothic One"'); text('ソーダ', 350, 225, 78, '#ffe45a', '"Dela Gothic One"'); text('はじける、夏。', 350, 310, 34, '#d8f2ff'); };
    const gull = () => { x.fillStyle = '#ffd23f'; x.fillRect(0, 0, W, H); for (let i = 0; i < 14; i++) { x.fillStyle = '#ffbe1a'; x.beginPath(); x.moveTo(W / 2, 170); const a = i / 7 * Math.PI + t * .3; x.lineTo(W / 2 + Math.cos(a) * 600, 170 + Math.sin(a) * 600); x.lineTo(W / 2 + Math.cos(a + .22) * 600, 170 + Math.sin(a + .22) * 600); x.fill(); } const w = Math.sin(t * 7) * 46; x.save(); x.translate(W / 2, 165 + Math.sin(t * 2) * 12); x.fillStyle = '#fff'; x.strokeStyle = '#23303a'; x.lineWidth = 7; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(s * 40, 0); x.quadraticCurveTo(s * 110, -70 - w, s * 200, -10 + w); x.quadraticCurveTo(s * 110, 10, s * 40, 34); x.fill(); x.stroke(); } x.beginPath(); x.ellipse(0, 10, 66, 74, 0, 0, 7); x.fill(); x.stroke(); x.fillStyle = '#23303a'; for (const s of [-1, 1]) { x.beginPath(); x.arc(s * 24, -10, Math.sin(t * 1.3) > .96 ? 2 : 8, 0, 7); x.fill(); } x.fillStyle = '#ff8a2a'; x.beginPath(); x.moveTo(-16, 8); x.lineTo(16, 8); x.lineTo(0, 34); x.fill(); x.stroke(); x.restore(); x.fillStyle = '#12766f'; x.fillRect(0, 292, W, 92); text('KAMOME MART', W / 2, 340, 50, '#fff', '"Barlow Condensed", sans-serif'); };
    const night = () => { x.fillStyle = '#12081f'; x.fillRect(0, 0, W, H); for (let i = 0; i < 32; i++) { const h = 60 + Math.abs(Math.sin(t * 3 + i * .7) * Math.cos(t * 1.7 + i)) * 210; x.fillStyle = `hsl(${(i * 9 + t * 60) % 360} 90% 60%)`; x.fillRect(i * 16 + 2, H - h, 12, h); } text('星祭 2027', W / 2, 105, 78, '#fff'); text('ビーチ野外ライブ', W / 2, 180, 42, '#ff9ad8'); const s = '  8月8日 夕方6時  パルメラビーチ特設ステージ  '; x.font = '900 34px "Zen Kaku Gothic New", sans-serif'; x.textAlign = 'left'; const l = x.measureText(s).width; x.fillStyle = '#ffe45a'; for (let i = 0; i < 3; i++) x.fillText(s, i * l - (t * 90) % l, 245); };
    const ads = [soda, gull, night], k = Math.floor(t / 8); for (let i = 0; i < 3; i++) box(i, ads[(i + k) % 3]); this.tex.needsUpdate = true;
  }
}
