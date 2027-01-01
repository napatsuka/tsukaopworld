import * as THREE from 'three';
import { sightLine } from '../world/warp';
import { G } from '../game';
import { C } from '../core/cheatState';
import { rayMan } from './ray';
import { GRP } from '../core/physics';
import { weaponGeo, weaponMat } from '../entities/weaponModels';
import { HARM, jointsOf, rayBody, type Part } from './body';
import { fireGadget, throwSticky, updateGadgets } from './gadgets';
import type { Player } from '../entities/player';
import type { Npc } from '../entities/npcs';
import type { Vehicle } from '../entities/vehicle';

export interface Weapon { name: string; clip: number; rate: number; dmg: number; spread: number; pellets: number; auto: boolean; reload: number; range: number; k: number; kick: number; mode?: 'rocket' | 'grenade' | 'melee' | 'taser' | 'flame' | 'sticky' | 'grapple' | 'gravity' | 'firework' | 'blast' | 'hole' | 'homing' | 'rail' | 'bolt' | 'molotov' | 'saw' | 'freeze' | 'strike'; /** Nobody hears it. */ quiet?: boolean; zoom?: number; /** Never runs out. */ free?: boolean; /** Seconds the barrels need to get going. */ spin?: number; /** Shown in the weapon list. */ note?: string }
export const WEAPONS: Weapon[] = [
  { name: '素手', clip: 0, rate: .36, dmg: 22, spread: 0, pellets: 1, auto: false, reload: 0, range: 1.7, k: 0, kick: 0 },
  { name: 'ピストル', clip: 12, rate: .2, dmg: 28, spread: .009, pellets: 1, auto: false, reload: 1.1, range: 110, k: 1, kick: .016 },
  { name: 'サブマシンガン', clip: 30, rate: .085, dmg: 17, spread: .022, pellets: 1, auto: true, reload: 1.6, range: 90, k: 2, kick: .009 },
  { name: 'ショットガン', clip: 6, rate: .75, dmg: 15, spread: .055, pellets: 9, auto: false, reload: 2, range: 42, k: 3, kick: .05 },
  { name: 'アサルトライフル', clip: 30, rate: .1, dmg: 26, spread: .012, pellets: 1, auto: true, reload: 1.9, range: 150, k: 4, kick: .011 },
  { name: 'スナイパーライフル', clip: 5, rate: 1.15, dmg: 170, spread: .0004, pellets: 1, auto: false, reload: 2.6, range: 450, k: 5, kick: .05, zoom: 11 },
  { name: 'ロケットランチャー', clip: 1, rate: .9, dmg: 0, spread: .004, pellets: 0, auto: false, reload: 2.2, range: 260, k: 6, kick: .05, mode: 'rocket' },
  { name: 'グレネード', clip: 1, rate: .75, dmg: 0, spread: 0, pellets: 0, auto: false, reload: .35, range: 40, k: 7, kick: 0, mode: 'grenade' },
  { name: 'バット', clip: 0, rate: .62, dmg: 62, spread: 0, pellets: 0, auto: false, reload: 0, range: 2.3, k: 8, kick: 0, mode: 'melee' },
  { name: '日本刀', clip: 0, rate: .48, dmg: 120, spread: 0, pellets: 0, auto: false, reload: 0, range: 2.6, k: 9, kick: 0, mode: 'melee', note: '前の敵をまとめて斬る' },
  { name: 'スタンガン', clip: 4, rate: .8, dmg: 0, spread: 0, pellets: 0, auto: false, reload: 1.3, range: 16, k: 10, kick: .01, mode: 'taser', note: 'しびれさせて倒す。車も止まる' },
  { name: 'ミニガン', clip: 200, rate: .038, dmg: 19, spread: .02, pellets: 1, auto: true, reload: 3, range: 140, k: 11, kick: .005, spin: .55, note: '回り始めたら止まらない' },
  { name: '火炎放射器', clip: 120, rate: .05, dmg: 0, spread: 0, pellets: 0, auto: true, reload: 2.4, range: 11, k: 12, kick: 0, mode: 'flame', note: '人も車も燃え上がる' },
  { name: '粘着爆弾', clip: 1, rate: .7, dmg: 0, spread: 0, pellets: 0, auto: false, reload: .3, range: 40, k: 13, kick: 0, mode: 'sticky', note: '投げてくっつけ、リロードで爆破' },
  { name: 'グラップルフック', clip: 0, rate: .45, dmg: 0, spread: 0, pellets: 0, auto: false, reload: 0, range: 120, k: 14, kick: .01, mode: 'grapple', free: true, note: '屋上へ飛び移る。人は引き寄せる' },
  { name: 'グラビティガン', clip: 0, rate: .5, dmg: 0, spread: 0, pellets: 0, auto: false, reload: 0, range: 32, k: 15, kick: 0, mode: 'gravity', free: true, note: '押し続けて車や人を浮かせ、離して投げる' },
  { name: '花火ランチャー', clip: 5, rate: .4, dmg: 0, spread: 0, pellets: 0, auto: false, reload: 1.8, range: 60, k: 16, kick: .03, mode: 'firework', note: '空でも地上でも大輪が咲く' },
  { name: '衝撃波キャノン', clip: 6, rate: .9, dmg: 0, spread: 0, pellets: 0, auto: false, reload: 2, range: 17, k: 17, kick: .06, mode: 'blast', note: 'まとめて吹き飛ばす。足元に撃つと大ジャンプ' },
  { name: 'ブラックホール砲', clip: 1, rate: 1.2, dmg: 0, spread: 0, pellets: 0, auto: false, reload: 2.6, range: 60, k: 18, kick: .05, mode: 'hole', note: '周りを吸い込んでから爆発する' },
  { name: 'マグナム', clip: 6, rate: .42, dmg: 95, spread: .006, pellets: 1, auto: false, reload: 1.8, range: 140, k: 19, kick: .06, note: '一発が重い大口径リボルバー' },
  { name: 'ライトマシンガン', clip: 100, rate: .07, dmg: 30, spread: .017, pellets: 1, auto: true, reload: 3.6, range: 160, k: 20, kick: .009, note: '100発をばらまける' },
  { name: 'オートショットガン', clip: 12, rate: .2, dmg: 12, spread: .06, pellets: 8, auto: true, reload: 2.6, range: 36, k: 21, kick: .035, note: '引きっぱなしで連射' },
  { name: '消音ピストル', clip: 14, rate: .22, dmg: 34, spread: .006, pellets: 1, auto: false, reload: 1.2, range: 90, k: 22, kick: .01, quiet: true, note: '銃声で通報されない' },
  { name: 'ホーミングランチャー', clip: 1, rate: 1, dmg: 0, spread: 0, pellets: 0, auto: false, reload: 2.4, range: 260, k: 23, kick: .05, mode: 'homing', note: 'ヘリや車を追いかける' },
  { name: 'レールガン', clip: 4, rate: 1, dmg: 260, spread: 0, pellets: 0, auto: false, reload: 2.4, range: 400, k: 24, kick: .07, mode: 'rail', zoom: 18, note: '一直線に全部つらぬく' },
  { name: '爆裂クロスボウ', clip: 5, rate: .6, dmg: 0, spread: 0, pellets: 0, auto: false, reload: 2.2, range: 120, k: 25, kick: .012, mode: 'bolt', quiet: true, note: '刺さった矢が爆発する' },
  { name: '火炎瓶', clip: 1, rate: .75, dmg: 0, spread: 0, pellets: 0, auto: false, reload: .35, range: 40, k: 26, kick: 0, mode: 'molotov', note: '割れて一面が火の海になる' },
  { name: 'チェーンソー', clip: 0, rate: .1, dmg: 24, spread: 0, pellets: 0, auto: true, reload: 0, range: 2.1, k: 27, kick: .003, mode: 'saw', free: true, note: '押し続けて振り回す。車も切れる' },
  { name: '冷凍銃', clip: 100, rate: .05, dmg: 0, spread: 0, pellets: 0, auto: true, reload: 2.2, range: 12, k: 28, kick: 0, mode: 'freeze', note: '凍らせてから撃つと砕ける' },
  { name: '空爆信号', clip: 1, rate: 1.2, dmg: 0, spread: 0, pellets: 0, auto: false, reload: .6, range: 40, k: 29, kick: 0, mode: 'strike', note: '投げた場所に爆撃機を呼ぶ' },
];
/** Small enough to use through a car window. */
export const carOk = (k: number) => k <= 2 || k === 19 || k === 22;
export const thrown = (w: Weapon) => w.mode === 'grenade' || w.mode === 'sticky' || w.mode === 'molotov' || w.mode === 'strike';
/** Loadout for a new game. */
export const START = { ammo: [0, 120, 240, 48, 240, 30, 8, 9, 0, 0, 24, 1000, 600, 11, 0, 0, 25, 30, 6, 60, 400, 72, 84, 7, 20, 25, 9, 0, 600, 3], clip: [0, 12, 30, 6, 30, 5, 1, 1, 0, 0, 4, 200, 120, 1, 0, 0, 5, 6, 1, 6, 100, 12, 14, 1, 4, 5, 1, 0, 100, 1] };

interface Shot { mesh: THREE.Mesh; v: THREE.Vector3; life: number; rocket: boolean; /** Where a homing rocket is headed. */ aim?: () => THREE.Vector3 | null }
const shots: Shot[] = []; let rocketGeo: THREE.BufferGeometry, nadeGeo: THREE.BufferGeometry;
export function launch(p: THREE.Vector3, v: THREE.Vector3, rocket: boolean, aim?: Shot['aim']) { rocketGeo ??= weaponGeo(30); nadeGeo ??= weaponGeo(7); const mesh = new THREE.Mesh(rocket ? rocketGeo : nadeGeo, weaponMat); mesh.castShadow = true; mesh.position.copy(p); mesh.lookAt(p.clone().add(v)); G.scene.add(mesh); shots.push({ mesh, v, life: rocket ? (aim ? 8 : 5) : 2.4, rocket, aim }); }
export function updateShots(dt: number) {
  updateGadgets(dt);
  for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i], p = s.mesh.position; s.life -= dt; const to = s.aim?.(); if (to) { const w = to.sub(p), l = w.length(); s.v.lerp(w.multiplyScalar(52 / (l || 1)), 1 - Math.exp(-5.5 * dt)); s.mesh.lookAt(p.clone().add(s.v)); } if (!s.rocket) s.v.y -= 15 * dt; const l = s.v.length(), d = s.v.clone().divideScalar(l || 1), r = trace(p, d, l * dt + .15, G.player.car); let boom = s.life <= 0;
    if (s.rocket) { if (r.npc || r.hit || p.y < -1.5 || G.police.heliNear(p)) { p.copy(r.point); boom = true; } else { p.addScaledVector(s.v, dt); G.fx.trail(p.x - d.x * .6, p.y - d.y * .6, p.z - d.z * .6); } }
    else { if (r.hit && !r.npc) { const n = r.hit.normal, k = s.v.x * n.x + s.v.y * n.y + s.v.z * n.z; if (k < 0) { s.v.x = (s.v.x - 1.45 * k * n.x) * .68; s.v.y = (s.v.y - 1.45 * k * n.y) * .68; s.v.z = (s.v.z - 1.45 * k * n.z) * .68; if (-k > 2) G.audio.ui('click'); } } p.addScaledVector(s.v, dt); s.mesh.rotation.x += dt * Math.min(12, l * 2); }
    if (boom) { G.scene.remove(s.mesh); shots.splice(i, 1); explode(p.x, p.y, p.z, true, s.rocket ? 280 : 170); } }
}
/** Released at the peak of the throwing motion. */
export function throwGrenade(p: Player) { const tm = WEAPONS[p.weapon].mode; if (tm === 'sticky' || tm === 'molotov' || tm === 'strike') { throwSticky(p, tm); return; } const d = G.cam.dir, f = new THREE.Vector3(p.pos.x + Math.sin(G.cam.yaw) * .4 - Math.cos(G.cam.yaw) * .3, p.pos.y + 1.8, p.pos.z + Math.cos(G.cam.yaw) * .4 + Math.sin(G.cam.yaw) * .3); launch(f, new THREE.Vector3(d.x * 17, d.y * 17 + 5.5, d.z * 17), false); G.audio.punch(false); }
export function vehicleOf(handle: number): Vehicle | undefined { return G.veh.list.find(v => v.collider.handle === handle); }

export function trace(o: THREE.Vector3, d: THREE.Vector3, range: number, skip?: Npc | Vehicle | null, hitPlayer = false) {
  const ex = skip && 'body' in skip ? (skip as Vehicle).body : undefined, h = G.ph.castFull(o.x, o.y, o.z, d.x, d.y, d.z, range, GRP.STATIC | GRP.CAR | GRP.PROP | GRP.POST, ex); let t = h ? h.timeOfImpact : range, npc: Npc | null = null, part: Part | undefined, player = false; for (const n of G.npcs.list) { if (n === skip || n.gone || n.inCar) continue; const c = n.rag ? n.rag.centre : n.pos, wx = c.x - o.x, wz = c.z - o.z, al = wx * d.x + wz * d.z; if (al < -1.5 || wx * wx + wz * wz - al * al / (d.x * d.x + d.z * d.z + 1e-6) > 2.2) continue; const j = jointsOf(n), q = j ? rayBody(o, d, j, G.input.touch ? .06 : .015) : null, k = j ? (q ? q.t : -1) : rayMan(o, d, n.pos, n.state === 'down' || n.state === 'dead' ? .9 : n.pose === 'cower' ? 1.1 : 1.8); if (k >= 0 && k < t) { t = k; npc = n; part = q ?? undefined; } }
  if (hitPlayer && !G.player.car) { const k = rayMan(o, d, G.player.pos); if (k >= 0 && k < t) { t = k; npc = null; player = true; } } return { t, npc, part, player, hit: h, point: o.clone().addScaledVector(d, t), vehicle: !npc && !player && h ? vehicleOf(h.collider.handle) : undefined };
}
function impact(r: ReturnType<typeof trace>, d: THREE.Vector3, dmg: number, by: 'player' | 'npc') {
  if (r.npc) { G.fx.hit(r.point.x, r.point.y, r.point.z, d.x, d.z); const part = r.part ?? { zone: r.point.y > r.npc.pos.y + 1.52 ? 'head' as const : 'chest' as const, side: 0 }, was = r.npc.hp > 0, head = part.zone === 'head'; if (head) G.fx.hit(r.point.x, r.point.y, r.point.z, d.x * 1.8, d.z * 1.8); G.npcs.hurt(r.npc, dmg * HARM[part.zone], by === 'player', d, false, r.point, Math.min(6.5, Math.max(1.3, dmg * .085)), part); if (by === 'player') { G.hud.hitmark(r.npc.hp <= 0, part.zone); if (was && r.npc.hp <= 0 && head && r.npc.kind !== 'actor') { G.hud.headshot(); G.audio.ding(); } } } else if (r.vehicle) { const n = r.hit!.normal; G.fx.sparks(r.point.x, r.point.y, r.point.z, 4, n.x, n.z); hurtCar(r.vehicle, dmg * .42, by === 'player'); if (by === 'player') G.hud.hitmark(false); } else if (r.hit) { const n = r.hit.normal; G.fx.puff(r.point.x + n.x * .05, r.point.y, r.point.z + n.z * .05); const b = r.hit.collider.parent(); if (b?.isDynamic()) b.applyImpulseAtPoint({ x: d.x * 30, y: 12, z: d.z * 30 }, r.point, true); }
}
/** What the crosshair rests on: the straight line on screen is slightly bent in city coordinates. */
function sight(o: THREE.Vector3, d: THREE.Vector3, range: number, skip?: Npc | Vehicle | null) { const l = sightLine(o, d, range); for (let i = 1; i < l.length; i++) { const v = l[i].clone().sub(l[i - 1]), n = v.length(), r = trace(l[i - 1], v.divideScalar(n), n, skip); if (r.npc || r.hit) return r.point; } return l[l.length - 1]; }
export function shoot(p: Player, w: Weapon) {
  const c = G.camera.position, base = G.cam.dir.clone(), from = new THREE.Vector3(), skip = p.car;
  // Convert the crosshair ray to a muzzle ray. Without precise aim, snap to the best target near the reticle.
  const o = c.clone().addScaledVector(base, p.car ? 5 : Math.max(0, c.distanceTo(p.pos.clone().setY(p.pos.y + 1.5)) - .2)); let aimAt = sight(o, base, w.range, skip);
  if (!p.aiming || G.input.touch || G.input.pad) { let best: THREE.Vector3 | null = null, bs = G.input.touch ? (G.settings.assist === false ? 0 : p.aiming ? .16 : .32) : .13; for (const n of G.npcs.list) { if (n.gone || n.inCar || n.state === 'dead' || (n.kind === 'ped' && !p.aiming && w.mode !== 'taser')) continue; const J = jointsOf(n); for (const q of n.rag ? [15] : p.aiming ? [4, 15, 9, 10] : [15]) { const at = J ? new THREE.Vector3(J[q * 3], J[q * 3 + 1] + (q === 15 ? .12 : 0), J[q * 3 + 2]) : n.pos.clone().setY(n.pos.y + 1.2), v = at.clone().sub(o), l = v.length(); if (l > w.range) continue; const a = base.angleTo(v); if (a < bs && G.ph.clear(o.x, o.y, o.z, at.x, at.y, at.z)) { bs = a; best = at; } } } if (best) aimAt = best; }
  { const h = G.police.helis.length ? G.police.sightHeli(sightLine(o, base, Math.max(w.range, 150))) : null; if (h && h.a < (G.input.touch ? .2 : p.aiming ? .035 : .07)) aimAt = h.at; }
  if (p.car) from.copy(p.car.pos).setY(p.car.pos.y + 1.25); else from.set(p.pos.x + Math.sin(G.cam.yaw) * .55 - Math.cos(G.cam.yaw) * .22, p.pos.y + 1.42, p.pos.z + Math.cos(G.cam.yaw) * .55 + Math.sin(G.cam.yaw) * .22);
  const dir = aimAt.sub(from).normalize(); if (dir.dot(base) < .2) dir.copy(base); const sp = w.spread * (p.aiming ? 1 : 2) * (1 + p.speed * .04);
  if (w.mode && w.mode !== 'rocket' && fireGadget(p, w, from, dir)) { G.cam.recoil += w.kick; return; }
  if (w.mode === 'rocket') { launch(from.clone().addScaledVector(dir, .7), dir.clone().multiplyScalar(46), true); for (let i = 0; i < 8; i++) G.fx.smoke(from.x - dir.x * (1 + i * .2), from.y, from.z - dir.z * (1 + i * .2), .6, .8); }
  if (p.state.gun === w.k && !p.car && !p.scoped) G.fx.muzzle(G.hum.muzzle.distanceTo(from) < 2.5 ? G.hum.muzzle : from); else if (!p.scoped) G.fx.muzzle(from.clone().addScaledVector(dir, .3));
  for (let i = 0; i < w.pellets; i++) { const d = dir.clone(); d.x += (Math.random() - .5) * sp * 2; d.y += (Math.random() - .5) * sp * 2; d.z += (Math.random() - .5) * sp * 2; d.normalize(); const r = trace(from, d, w.range, skip), up = G.police.helis.length ? G.police.hitHeli(from, d, w.dmg, r.t >= w.range - .5 ? Math.max(w.range, 160) : r.t) : null; G.fx.tracer(from.clone().addScaledVector(d, .4), up ?? r.point); if (!up) impact(r, d, w.dmg, 'player'); }
  G.audio.shot(w.k); G.cam.recoil += w.kick; if (w.quiet) G.npcs.scare(p.pos, 5, .6); else { G.npcs.scare(p.pos, 45, 1); G.police.crime(3, p.pos, true, 90); }
}
export function npcShoot(n: Npc, dmg: number, spread: number) {
  const from = new THREE.Vector3(n.pos.x + Math.sin(n.yaw) * .5, n.pos.y + 1.42, n.pos.z + Math.cos(n.yaw) * .5), p = G.player, t = p.pos.clone(); t.y += p.car ? .9 : 1.15; const d = t.sub(from).normalize(), sp = spread * (1 + p.speed * .1); d.x += (Math.random() - .5) * sp; d.y += (Math.random() - .5) * sp * .6; d.z += (Math.random() - .5) * sp; d.normalize(); const r = trace(from, d, 80, n, true); G.fx.muzzle(from); G.fx.tracer(from, r.point); G.audio.shot(1, from.x, from.z); if (r.player) p.damage(dmg, n.pos); else if (r.vehicle) { G.fx.sparks(r.point.x, r.point.y, r.point.z, 3); hurtCar(r.vehicle, dmg * .5, false); if (r.vehicle === p.car && Math.random() < .3) p.damage(dmg * .5, n.pos); }
}
export function melee(p: Player) { let hit = false; const dmg = WEAPONS[p.weapon].dmg; if (p.weapon >= 8) { const c = G.veh.nearest(p.pos, 3.4, v => v.touches(p.pos, 1.3)); if (c) { hit = true; setTimeout(() => { hurtCar(c, 14, true); G.audio.crash(6, c.pos.x, c.pos.z); G.fx.sparks(p.pos.x + Math.sin(p.yaw), p.pos.y + 1, p.pos.z + Math.cos(p.yaw), 6); }, 200); } } for (const n of G.npcs.list) { if (n.gone || n.inCar || n.state === 'dead') continue; const dx = n.pos.x - p.pos.x, dz = n.pos.z - p.pos.z, d = Math.hypot(dx, dz); if (d < WEAPONS[p.weapon].range + .05 && (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / (d || 1) > .35) { if (!hit) p.yaw = Math.atan2(dx, dz); setTimeout(() => { G.audio.punch(true); G.fx.hit(n.pos.x, n.pos.y + 1.4, n.pos.z); G.npcs.hurt(n, dmg, true, new THREE.Vector3(dx / d, .1, dz / d), p.weapon !== 9, new THREE.Vector3(n.pos.x, n.pos.y + 1.45, n.pos.z), dmg > 40 ? 5 : 2.6); }, p.weapon >= 8 ? 200 : 110); hit = true; if (p.weapon !== 9) break; } } if (!hit) G.audio.punch(false); else G.police.crime(4, p.pos, true); }

export function hurtCar(v: Vehicle, n: number, byPlayer: boolean) { if (v.dead || (C.car && v === G.player.car)) return; if (byPlayer) v.lastHitByPlayer = G.time; v.hp -= n; if (v.hp <= 0) { v.hp = 0; v.dead = true; v.fire = 2.2; v.throttle = 0; if (v === G.player.car) G.hud.toast('エンジンが燃えている! すぐに降りろ!'); } }
export function explode(x: number, y: number, z: number, byPlayer: boolean, power = 90) {
  G.fx.boom(x, y, z); G.audio.boom(x, z); const c = new THREE.Vector3(x, y, z); if (byPlayer) G.police.blastHelis(c, power); for (const n of G.npcs.list) { const d = n.pos.distanceTo(c); if (d < 8 && !n.gone) { G.npcs.hurt(n, 160 * (1 - d / 9), byPlayer, n.pos.clone().sub(c).normalize(), true, undefined, .5); G.npcs.blast(n, c, 7.5 * (1 - d / 10)); } } const pd = G.player.pos.distanceTo(c); if (pd < 8.5) { G.player.damage(120 * (1 - pd / 9), c); if (pd < 6.5) G.player.fall(G.player.vel, 1.5)?.blast(c, 7 * (1 - pd / 9)); }
  for (const v of G.veh.list) { const d = v.pos.distanceTo(c); if (d < 9 && d > .1) { const k = v.spec.mass * 9 * (1 - d / 10); v.body.applyImpulse({ x: (v.pos.x - x) / d * k, y: k * .7, z: (v.pos.z - z) / d * k }, true); hurtCar(v, power * (1 - d / 10), byPlayer); } } G.npcs.scare(c, 60, 1); if (byPlayer) G.police.crime(22, c, true);
}
/** Crash damage, burning and exploding cars. */
export function updateCars(dt: number) { for (const v of [...G.veh.list]) { if (v.impact > 0) { const p = v.impact * (v.spec.fly ? v.impact > 13 ? 4 : 1.6 : 1); G.audio.crash(p, v.pos.x, v.pos.z); v.local(0, .6, v.speed >= 0 ? v.spec.half[2] : -v.spec.half[2], T); G.fx.sparks(T.x, T.y, T.z, Math.min(14, p | 0)); hurtCar(v, (p - 4) * (v === G.player.car ? .85 : 1.15), v === G.player.car); if (v === G.player.car) { G.fx.shake = Math.max(G.fx.shake, Math.min(.8, p / 26)); if (p > 13) G.player.damage(Math.min(75, (p - 13) * 1.5)); } v.ai && (v.ai.shock = 1.2); } if (v.dead && v.fire > 0) { v.fire -= dt; if (v.fire <= 0) { const mine = v === G.player.car; if (mine) G.player.leave(true); explode(v.pos.x, v.pos.y + .5, v.pos.z, G.time - v.lastHitByPlayer < 25); v.body.applyImpulse({ x: 0, y: v.spec.mass * 6, z: 0 }, true); v.driver = 'none'; v.siren = false; if (mine) G.player.damage(200); } } } }
const T = new THREE.Vector3();
