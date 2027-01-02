import * as THREE from 'three';
import { G } from '../game';
import { cityMat, paneMat, U } from '../world/materials';
import { Door, Place, RoomKind, Use, doorGeo, furnish } from '../world/interior';
import { GeoBuilder, Plan, sendOnce } from '../world/geo';
import { lean } from './lean';
import { VENUES, VenueKind } from '../world/venues';
import { RAPIER, G_STATIC } from '../core/physics';
import { CAST, copLook, lookOf, randomLook } from '../entities/humans';
import type { Npc } from '../entities/npcs';
import { angDiff, clamp, damp, lerp } from '../core/math';

interface Live { mesh: THREE.Mesh | null; cols: RAPIER.Collider[]; people: Npc[]; warned: number }
interface Shut extends Door { col: RAPIER.Collider; far: number }
const LABEL: Record<string, string> = { ...Object.fromEntries(Object.entries(VENUES).map(([k, v]) => [k, v.label])), house: '民家', cafe: 'カフェ', bar: 'バー', mart: '売店', clothes: '洋品店', music: 'レコード店', hotel: 'ホテル', laundry: 'コインランドリー', guns: '銃砲店', bank: '銀行', hospital: '病院', police: '警察署', villa: 'ヴィラ', stairs: '階段室' };
const HELLO: Record<string, string[]> = { ...Object.fromEntries(Object.entries(VENUES).map(([k, v]) => [k, v.hello])), cafe: ['いらっしゃい。好きな席にどうぞ。', '焼きたてだよ。'], bar: ['やあ、何にする?', '騒ぎはごめんだよ。'], mart: ['いらっしゃいませ。', '冷たいのは奥だよ。'], clothes: ['その服、そろそろ替えどきじゃない?', 'ゆっくり見ていって。'], music: ['今日はいい盤が入ってるよ。'], hotel: ['ようこそ。お部屋のご用意ができます。'], guns: ['撃つなら外でな。', '弾は足りてるか?'], bank: ['お次の方、どうぞ。'], hospital: ['どこか痛みますか?'], police: ['ご用件は?'] };
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), SC = new THREE.Vector3(), C = new THREE.Color();
const MAXD = 160;

/** Everything about walking into buildings: doors, furniture streaming, room light, residents and things to use. */
export class Rooms {
  inside: Place | null = null; indoor = 0; seated: Use | null = null; live = new Map<Place, Live>(); private near: { p: Place; d: number }[] = []; private doors: Shut[]; private nearDoors: Shut[] = []; private leaf: THREE.InstancedMesh[]; private pane: THREE.InstancedMesh; private t = 0; private used = new Map<string, number>(); private active: Place | null = null; private hinted = false; private last = new THREE.Vector3(1e6, 0, 0);
  constructor(scene: THREE.Scene) {
    this.doors = G.city.doors.map(d => { const c = RAPIER.ColliderDesc.cuboid(d.w / 2, d.h / 2, .05).setTranslation(d.cx, d.y + d.h / 2, d.cz).setRotation({ x: 0, y: Math.sin(d.yaw / 2), z: 0, w: Math.cos(d.yaw / 2) }).setCollisionGroups(G_STATIC); return Object.assign(d, { col: G.ph.world.createCollider(c), far: 0 }); });
    this.leaf = [0, 1].map(k => { const m = new THREE.InstancedMesh(doorGeo(k as 0 | 1), cityMat, MAXD); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.setColorAt(0, C.set(1, 1, 1)); scene.add(m); return m; });
    const pg = new THREE.PlaneGeometry(.86, .87).translate(.5, .525, 0); this.pane = new THREE.InstancedMesh(pg, paneMat, MAXD); this.pane.frustumCulled = false; this.pane.count = 0; this.pane.renderOrder = 3; scene.add(this.pane);
  }
  private box(p: Place, x: number, z: number) { const [a, b] = p.f.inv(x, z), q = p.bounds; return Math.max(q[0] - a, a - q[1], q[2] - b, b - q[3]); }
  /** The building around a point, if any. */
  at(x: number, y: number, z: number, m = 0) { for (const n of this.near) if (y > n.p.f.y - .6 && y < n.p.f.y + n.p.top && this.box(n.p, x, z) < m) return n.p; return null; }
  /** Somewhere outside to come back to when a save is loaded. */
  safe() { const p = this.inside; return p ? { x: p.door[0] + Math.sin(p.f.yaw) * 2, z: p.door[2] + Math.cos(p.f.yaw) * 2 } : null; }

  // Furniture is put together a little in every picture: a whole house at once would make the game stop for a moment.
  private jobs: Generator<void>[] = []; private busy = new Set<object>();
  private work(ms: number) { const t = performance.now(); while (this.jobs.length) { const j = this.jobs[0]; if (j.next().done) this.jobs.splice(this.jobs.indexOf(j), 1); if (performance.now() - t > ms) break; } }
  private *build(p: Place, l: Live): Generator<void> {
    if (this.live.get(p) !== l) return; for (const c of l.cols) G.ph.world.removeCollider(c, false); const { plan, cols } = furnish(p, G.ph), g = new GeoBuilder(); l.cols = cols; yield; for (let i = 0; i < plan.steps.length; i += 24) { plan.play(g, i, i + 24); yield; if (this.live.get(p) !== l) return; } const geo = g.build(), c = geo.attributes.aCell as THREE.BufferAttribute; for (let i = 0; i < c.count; i++) c.setX(i, 0);
    const mesh = new THREE.Mesh(sendOnce(geo), cityMat); mesh.castShadow = !lean(); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; if (l.mesh) { G.scene.remove(l.mesh); l.mesh.geometry.dispose(); } G.scene.add(l.mesh = mesh);
  }
  private open(p: Place) { const l: Live = { mesh: null, cols: [], people: [], warned: 0 }; this.live.set(p, l); this.jobs.unshift(this.fill(p, l)); }
  private *fill(p: Place, l: Live): Generator<void> {
    yield* this.build(p, l); if (this.live.get(p) !== l) return; yield; const shop = p.kind !== 'house' && p.kind !== 'villa', h = G.sky.hour, home = h < 8 || h > 18.5 ? .8 : .5; if (p.home || (this.used.get('gone' + p.seed) ?? -1) > G.time) return;
    for (const s of p.spots) { if (this.live.get(p) !== l) return; if (!s.clerk && Math.random() > (shop ? .75 : home)) continue; const [x, y, z] = p.f.P(s.x, s.y, s.z), n = G.npcs.add('ped', x, z, y); n.look = randomLook(); n.yaw = p.f.yaw + s.yaw; n.home = n.pos.clone(); n.state = 'idle'; n.seat = s.seat; n.resident = true; n.clerk = !!s.clerk; if (s.clerk && p.kind === 'police') n.look = copLook(); if (s.clerk && p.kind === 'hospital') n.look = { ...lookOf(Math.random() < .5 ? CAST.casual : CAST.slim), top: '#e4eeed', bottom: '#8fb0b0', shoe: '#e4e4e0', style: 0 }; l.people.push(n); yield; }
  }
  private close(p: Place) { const l = this.live.get(p); if (!l) return; if (l.mesh) { G.scene.remove(l.mesh); l.mesh.geometry.dispose(); } for (const c of l.cols) G.ph.world.removeCollider(c, false); for (const n of l.people) { if (n.state === 'dead') this.used.set('gone' + p.seed, G.time + 600); n.gone = true; } this.live.delete(p); }
  private redo(p: Place) { const l = this.live.get(p); if (l) this.jobs.unshift(this.build(p, l)); }
  /** Small things on the outside of a building. */
  private *dressUp(q: (typeof G.city.details)[number]): Generator<void> { this.busy.add(q); const g = new GeoBuilder(), first = !q.seen; q.seen = true; for (const d of q.draws) { const plan = new Plan(); d(plan, first); yield; for (let i = 0; i < plan.steps.length; i += 24) { plan.play(g, i, i + 24); yield; } } const m = new THREE.Mesh(sendOnce(g.buildSmall()), cityMat); yield; m.castShadow = !lean(); m.receiveShadow = true; m.matrixAutoUpdate = false; G.scene.add(q.mesh = m); this.busy.delete(q); }

  update(dt: number) {
    const pl = G.player, f = pl.focus, cam = G.camera.position; let rush = false; this.t -= dt;
    if (this.t < 0) {
      this.t = .2; this.near = []; for (const p of G.city.places) { const dx = p.f.x - f.x, dz = p.f.z - f.z; if (dx * dx + dz * dz > 8100) continue; const up = Math.max(0, p.f.y - 1 - f.y, f.y - p.f.y - p.top); this.near.push({ p, d: Math.max(0, this.box(p, f.x, f.z)) + up * .8 }); } this.near.sort((a, b) => a.d - b.d);
      let opened = false; const low = G.settings.quality === 'low', reach = low ? 14 : 30, cap = low ? 3 : 9, want = this.near.filter(n => n.d < reach).slice(0, cap); for (const p of [...this.live.keys()]) { const n = this.near.find(q => q.p === p); if (!n || n.d > reach + 14 || (this.live.size > cap && !want.includes(n))) this.close(p); }
      if (!pl.car || pl.speed < 9) { const n = want.find(q => !this.live.has(q.p)); if (n) { this.open(n.p); opened = true; } }
      for (const r of G.city.rooms) { const v = Math.hypot(r.x - cam.x, r.z - cam.z) - r.r < (low ? 40 : 85); r.mesh.visible = v && !(lean() && this.indoor > .5 && Math.hypot(r.x - cam.x, r.z - cam.z) - r.r > 14); r.glass.visible = Math.hypot(r.x - cam.x, r.z - cam.z) - r.r < 190; }
      const todo = !pl.car || pl.speed < 32; const jump = Math.hypot(f.x - this.last.x, f.z - this.last.z) > 45; rush = jump; this.last.copy(f); const wait: { q: (typeof G.city.details)[number]; v: number }[] = []; for (const q of G.city.details) { const v = Math.hypot(q.x - cam.x, q.z - cam.z) - q.r; if (q.mesh) { if (v > (low ? 55 : 115)) { G.scene.remove(q.mesh); q.mesh.geometry.dispose(); q.mesh = null; } } else if (v < (low ? 32 : 80) && !this.busy.has(q)) wait.push({ q, v }); }
      wait.sort((a, b) => a.v - b.v); if (wait.length && !jump && wait[0].v < 25) this.t = .08; if (todo && (!opened || jump) && (jump || this.jobs.length < 3)) for (const { q } of wait.slice(0, jump ? 14 : 1)) this.jobs.push(this.dressUp(q));
      this.nearDoors = []; const lim = low ? 70 : 120; for (const d of this.doors) { const q = Math.abs(d.cx - cam.x) + Math.abs(d.cz - cam.z); d.far = q + Math.abs(d.y - cam.y); if (q < lim * 1.4) this.nearDoors.push(d); else if (d.open) { d.open = 0; d.col.setEnabled(true); } } this.nearDoors.sort((p, q) => p.far - q.far); for (const d of this.nearDoors.splice(MAXD * 1.8)) if (d.open) { d.open = 0; d.col.setEnabled(true); }
    }
    this.inside = pl.car ? null : this.at(pl.pos.x, pl.pos.y + .3, pl.pos.z); if (this.jobs.length) this.work(rush ? 1e9 : this.inside && !this.live.get(this.inside)?.mesh ? 6 : lean() ? 2 : 4); this.swing(dt);
    const lp = this.inside && this.live.get(this.inside); if (this.inside && lp) this.visit(this.inside, lp, dt); if (this.seated) this.sitting(); if (this.up) this.down();
  }
  private swing(dt: number) {
    const pl = G.player, cam = G.camera.position; const n = [0, 0]; let pn = 0;
    for (const d of this.nearDoors) {
      const who = (x: number, y: number, z: number, r: number) => Math.abs(y - d.y) < 2.2 && Math.hypot(x - d.cx, z - d.cz) < r; let hit = !pl.car && who(pl.pos.x, pl.pos.y, pl.pos.z, 1.75); if (!hit && d.open > .02) hit = who(cam.x, cam.y - 1, cam.z, 1.1); if (!hit) for (const q of G.npcs.list) if (q.speed > .5 && who(q.pos.x, q.pos.y, q.pos.z, 1.2)) { hit = true; if (d.open < .02) d.dir = Math.sin(d.yaw) * (q.pos.x - d.cx) + Math.cos(d.yaw) * (q.pos.z - d.cz) > 0 ? 1 : -1; break; }
      if (hit && d.open < .02) { if (!pl.car && who(pl.pos.x, pl.pos.y, pl.pos.z, 1.75)) { d.dir = Math.sin(d.yaw) * (pl.pos.x - d.cx) + Math.cos(d.yaw) * (pl.pos.z - d.cz) > 0 ? 1 : -1; G.audio.ui('door'); } d.col.setEnabled(false); }
      const was = d.open; d.open = lerp(d.open, hit ? 1 : 0, damp(hit ? 7 : 4, dt)); if (!hit && d.open < .02 && was >= .02) { d.open = 0; d.col.setEnabled(true); }
      const k = d.type; if (n[k] >= MAXD) continue; Q.setFromAxisAngle(UP, d.yaw + d.dir * d.open * 1.62); M.compose(V.set(d.x, d.y + .012, d.z), Q, SC.set(d.w, d.h - .02, 1)); this.leaf[k].setMatrixAt(n[k], M); this.leaf[k].setColorAt(n[k], C.set(d.tint)); n[k]++; if (k) this.pane.setMatrixAt(pn++, M);
    }
    this.leaf.forEach((m, k) => { m.visible = n[k] > 0; m.count = n[k]; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }); this.pane.visible = pn > 0; this.pane.count = pn; this.pane.instanceMatrix.needsUpdate = true;
  }

  /** Runs after the camera and sky so that eyes adapt to being indoors. */
  light(dt: number) {
    const c = G.camera.position, at = this.at(c.x, c.y, c.z, .05); this.indoor = lerp(this.indoor, at ? 1 : 0, damp(at ? 5 : 7, dt)); if (this.indoor < .002) this.indoor = 0; const k = this.indoor, n = G.sky.night; U.uIndoor.value = k;
    G.sky.hemi.intensity *= lerp(1, .42, k); G.scene.environmentIntensity = lerp(.55, .2, k); G.sky.exposure *= lerp(1, lerp(1.42, 1.02, n), k); G.fx.indoor = k;
    const p = at ?? this.inside ?? this.near[0]?.p ?? null; this.active = p; if (!p) { U.uRoomN.value = 0; return; } const shop = p.kind !== 'house' && p.kind !== 'villa', on = shop ? lerp(.8, 1.05, n) : lerp(.38, 1.05, n);
    const zs = p.zones; U.uRoomN.value = Math.min(10, zs.length); U.uRoomC.value.set(p.kind === 'hospital' || p.kind === 'mart' || p.kind === 'laundry' || p.kind === 'police' || p.kind === 'stairs' || VENUES[p.kind as VenueKind]?.cold ? '#dfe8ee' : p.kind === 'bar' ? '#ffb070' : '#ffcf9a'); const big = clamp(p.w * p.d / 60, 1, 2.1), pw = (shop ? big * 1.5 : 1.15) * (VENUES[p.kind as VenueKind]?.dim ? .62 : 1) * (p.top > 5 ? 1.8 : 1);
    zs.slice(0, 10).forEach((z, i) => { const a = p.f.P(z.x0, z.y, z.z0), b = p.f.P(z.x1, z.y + z.h, z.z1); U.uRoomA.value[i].set(Math.min(a[0], b[0]), a[1], Math.min(a[2], b[2]), 0); U.uRoomB.value[i].set(Math.max(a[0], b[0]), b[1], Math.max(a[2], b[2]), p.w * p.d > 60 && p.kind !== 'house' ? 1 : 0); const l = p.f.P(...z.lamp), w = p.f.P(...z.win); U.uRoomL.value[i].set(l[0], l[1], l[2], on * pw); U.uRoomW.value[i].set(w[0], w[1], w[2], shop ? big * 1.2 : 1); });
  }

  // ---- what happens inside --------------------------------------------------
  private visit(p: Place, l: Live, dt: number) {
    const pl = G.player, own = !!p.home, priv = (p.kind === 'house' || p.kind === 'villa') && !own; if (!this.hinted) { this.hinted = true; G.hud.toast('家や店の中では、家具や棚のそばで E を押せる'); }
    const awake = l.people.filter(n => n.state !== 'dead' && n.state !== 'down');
    for (const n of awake) { if (n.state !== 'idle') continue; const d = n.pos.distanceTo(pl.pos); if (pl.aiming && d < 9) { n.seat = 'hands'; if (n.pos.y - p.f.y < .35) n.yaw += angDiff(n.yaw, Math.atan2(pl.pos.x - n.pos.x, pl.pos.z - n.pos.z)) * damp(6, dt); } else if (n.seat === 'hands') n.seat = null; else if (n.seat !== 'sit' && d < 5) n.yaw += angDiff(n.yaw, Math.atan2(pl.pos.x - n.pos.x, pl.pos.z - n.pos.z)) * damp(3, dt); }
    if (!l.warned && awake.length) { l.warned = .001; const say = (t: string) => { if (!G.missions.active) G.hud.say(priv ? '住人' : '店員', t, 3); }; if (priv) say(['ちょっと、あなた誰!? 出ていって!', '人の家に勝手に入るな!', 'え、どちらさま…?'][Math.floor(Math.random() * 3)]); else { const h = HELLO[p.kind]; if (h) say(h[Math.floor(Math.random() * h.length)]); } }
    if (priv && awake.length && l.warned && l.warned < 14) { const w = l.warned; l.warned += dt; if (w < 13 && l.warned >= 13) { l.warned = 99; G.hud.toast('住人が警察に通報した'); G.police.crime(14, pl.pos); } }
    if (this.seated || pl.dead || G.busy) return; const [lx, lz] = p.f.inv(pl.pos.x, pl.pos.z), ly = pl.pos.y - p.f.y; let best: Use | null = null, bd = 1.15; for (const u of p.uses) { if (Math.abs(ly - u.y) > 1.2) continue; const d = Math.hypot(u.x - lx, u.z - lz); if (d < bd) { bd = d; best = u; } } if (!best) return;
    const act = this.action(p, l, best, awake); if (!act) return; G.hud.prompt('E  ' + act[0]); if (G.input.hit('use')) act[1]();
  }
  private once(k: string, s: number) { if ((this.used.get(k) ?? -1) > G.time) return false; this.used.set(k, G.time + s); return true; }
  private action(p: Place, l: Live, u: Use, awake: Npc[]): [string, () => void] | null {
    const pl = G.player, key = `${p.seed}${u.kind}${u.x.toFixed(1)}${u.y}`, spent = (this.used.get(key) ?? -1) > G.time, priv = p.kind === 'house' || p.kind === 'villa';
    switch (u.kind) {
      case 'sit': return ['座る', () => { this.seated = u; const [x, y, z] = p.f.P(u.x, u.y, u.z); pl.place(x, y, z, p.f.yaw + (u.yaw ?? 0)); pl.sitting = true; }];
      case 'tv': return [p.tv ? 'テレビを消す' : 'テレビをつける', () => { p.tv = !p.tv; this.redo(p); G.audio.ui('click'); }];
      case 'bed': return awake.length && !p.home ? ['ベッドで休む(住人がいて休めない)', () => G.audio.ui('bad')] : G.missions.active || G.police.stars ? ['ベッドで休む(いまは休めない)', () => G.audio.ui('bad')] : ['ベッドで6時間休む', () => G.hud.fade(() => { G.sky.hour = (G.sky.hour + 6) % 24; pl.heal(100); G.missions.save(true); })];
      case 'fridge': if (spent) return null; return p.kind === 'mart' ? ['飲み物を買う  $4', () => { if (pl.money < 4) { G.audio.ui('bad'); return; } pl.money -= 4; pl.heal(20); pl.stamina = 1; G.audio.ui('cash'); G.hud.toast('冷たい炭酸水  体力 +20'); }] : ['冷蔵庫のものを食べる', () => { this.once(key, 240); pl.heal(40); G.audio.ui('pick'); G.hud.toast(['残りもののパエリア', 'ひと切れのピザ', '冷えたマンゴー', '誰かのプリン'][Math.floor(p.seed * 97) % 4] + '  体力 +40'); if (awake.length && priv) G.police.crime(4, pl.pos, true); }];
      case 'wardrobe': return p.kind === 'clothes' ? ['服を着替える  $60', () => { if (pl.money < 60) { G.hud.toast('お金が足りない'); G.audio.ui('bad'); return; } pl.money -= 60; this.dress(); G.audio.ui('cash'); }] : ['着替える', () => { this.dress(); G.audio.ui('pick'); }];
      case 'loot': { if (spent) return null; const bank = p.kind === 'bank', n = bank ? 1400 + Math.floor(Math.random() * 1800) : p.kind === 'villa' ? 300 + Math.floor(Math.random() * 500) : 25 + Math.floor(Math.random() * 190); return [bank ? '金庫をこじ開ける' : '引き出しを探る', () => { if (bank) { G.crimes.vault(() => { this.once(key, 1500); for (const q of awake) { q.seat = null; q.state = 'cower'; q.timer = 14; } }); return; } this.once(key, 900); const guns = Math.random() < .25; G.crimes.log('burglary', guns ? 0 : n); if (guns) { pl.ammo[1] += 24; pl.ammo[2] += 40; G.hud.toast('弾薬を見つけた'); G.audio.ui('pick'); } else { pl.money += n; G.hud.toast(`+$${n.toLocaleString()}`); G.audio.ui('cash'); } if (awake.length) { G.police.crime(16, pl.pos); G.hud.toast('見られた! 通報された'); } }]; }
      case 'register': { if (spent) return null; return ['レジの金を奪う', () => { this.once(key, 600); const n = p.kind === 'bank' ? 500 + Math.floor(Math.random() * 600) : 60 + Math.floor(Math.random() * 280); pl.money += n; G.hud.toast(`+$${n}`); G.audio.ui('cash'); G.crimes.log('robbery', n); G.police.crime(p.kind === 'police' ? 120 : 34, pl.pos); for (const q of awake) { q.seat = null; q.state = 'cower'; q.timer = 12; } }]; }
      case 'counter': { if (!awake.some(n => n.clerk)) return null; const t: Partial<Record<RoomKind, string>> = { guns: '武器を買う', ramen: '注文する', izakaya: '注文する', bakery: 'パンを買う', cinema: 'ポップコーンを買う', florist: '花束を買う  $30', barber: '髪を切る  $40', books: '本を買う  $15', office: '用件を伝える', arcade: 'スタッフと話す', karaoke: 'スタッフと話す', terminal: '運航状況を聞く', cafe: '注文する', bar: '注文する', mart: '買い物をする', clothes: '新しい服を買う  $60', hotel: '部屋を借りる', hospital: '治療を受ける  $50', police: '罰金を払う', music: 'おすすめを聴く' }; const n = t[p.kind]; if (!n) return null;
        return [n, () => { if (this.venue(p)) return; if (p.kind === 'guns') G.world.open('guns', 'アルメリア'); else if (p.kind === 'cafe' || p.kind === 'bar' || p.kind === 'mart') G.world.open(p.kind === 'cafe' ? 'food' : p.kind, p.name); else if (p.kind === 'hotel') G.world.open('home', p.name); else if (p.kind === 'music') G.hud.toast('♪ ' + G.audio.nextStation()); else if (p.kind === 'police') { const c = G.police.stars * 400; if (!c) G.hud.toast('手配はされていない'); else if (pl.money < c || G.police.minStars) { G.hud.toast(`$${c} 必要だ`); G.audio.ui('bad'); } else { pl.money -= c; G.police.clear(); G.hud.toast(`罰金 $${c} で手配が解けた`); G.audio.ui('cash'); } } else { const c = p.kind === 'hospital' ? 50 : 60; if (pl.money < c) { G.hud.toast('お金が足りない'); G.audio.ui('bad'); return; } if (p.kind === 'hospital') { if (pl.health >= 100) { G.hud.toast('どこも悪くないようだ'); return; } pl.heal(100); G.hud.toast('すっかり良くなった'); } else this.dress(); pl.money -= c; G.audio.ui('cash'); } }]; }
    }
    void l; const pay = (c: number) => { if (pl.money < c) { G.hud.toast('お金が足りない'); G.audio.ui('bad'); return false; } pl.money -= c; return true; }, one = (a: string[]) => a[Math.floor(Math.random() * a.length)];
    switch (u.kind) {
      case 'lift': return ['エレベーターで屋上へ', () => this.ride(p)];
      case 'play': return ['ゲームで遊ぶ  $2', () => { if (!pay(2)) return; G.audio.ui('pick'); const q = Math.random(); if (q < .12) { pl.money += 25; G.audio.ui('cash'); G.hud.toast('大当たり! 景品を換金  +$25'); } else G.hud.toast(one(['ハイスコアまであと少し!', 'ぬいぐるみが滑り落ちた…', '3面のボスにやられた', 'アームの力が弱すぎる']) + ''); }];
      case 'sing': return ['一曲歌う', () => { G.hud.toast(`♪ 採点  ${60 + Math.floor(Math.random() * 40)}点`); pl.heal(10); G.audio.ui('ok'); for (const q of awake) if (q.seat !== 'sit') q.seat = 'talk'; }];
      case 'cut': return ['髪を整える  $40', () => pay(40) && this.cut()];
      case 'read': return ['本を手に取る', () => G.hud.toast(one(['『空の飛び方』 速度が100km/hを超えたらSpaceで機首を上げる', '『屋上散歩』 高いビルのオフィスやホテルには屋上へのエレベーターがある', '『落下傘入門』 高い所から落ちたら、空中でSpace', '『街の歩き方』 公園の北西に小さな神社がある', '『警察24時』 塗装店に入れば、見られていない限り手配が消える', '『海と金のカモメ』 街のどこかに22体の像']))];
      case 'train': if (spent) return null; return ['トレーニングする', () => { this.once(key, 60); pl.stamina = 1; pl.fit = G.time + 300; G.audio.ui('ok'); G.hud.toast('体が温まった  5分間 スタミナが減りにくい'); }];
      case 'watch': return G.missions.active || G.police.stars ? null : ['映画を観る  $12', () => { if (pay(12)) G.hud.fade(() => { G.sky.hour = (G.sky.hour + 2) % 24; pl.heal(50); G.hud.toast(one(['『潮騒の用心棒』 渋い一本だった', '『カモメ大戦争』 予算は少なめだが熱い', '『最終便』 思わず泣いた'])); }); }];
      case 'pray': if (spent) return null; return ['お参りする  $1', () => { if (!pay(1)) return; this.once(key, 30); G.audio.ui('ok'); const q = Math.random(); if (q < .2) { pl.heal(100); G.hud.toast('大吉  体力が全回復した'); } else if (q < .5) { pl.armor = Math.min(100, pl.armor + 15); G.hud.toast('吉  ご加護を感じる  アーマー +15'); } else G.hud.toast(one(['小吉  海の方角に縁あり', '末吉  運転は慎重に', '凶  今日は手配に注意'])); }];
      case 'crate': if (spent) return null; return ['木箱をこじ開ける', () => { this.once(key, 900); pl.ammo[1] += 40; pl.ammo[2] += 60; pl.ammo[4] += 60; pl.ammo[7] += 2; G.hud.toast('弾薬と手榴弾を見つけた'); G.audio.ui('pick'); if (awake.length) G.police.crime(16, pl.pos); }];
      case 'ticket': return ['飛行チャレンジの受付', () => G.air.offer()];
    } return null;
  }
  /** Counters of the newer venues. Returns true when handled. */
  private venue(p: Place) {
    const pl = G.player, pay = (c: number) => { if (pl.money < c) { G.hud.toast('お金が足りない'); G.audio.ui('bad'); return false; } pl.money -= c; G.audio.ui('cash'); return true; };
    switch (p.kind) { case 'ramen': case 'izakaya': case 'bakery': case 'cinema': G.world.open(p.kind, p.name); return true; case 'florist': if (pay(30)) { pl.heal(5); G.hud.toast('季節の花束を受け取った'); } return true; case 'barber': if (pay(40)) this.cut(); return true; case 'books': if (pay(15)) G.hud.toast('『パルメラ湾の歩き方』を買った'); return true; case 'terminal': G.hud.toast('駐機場の飛行機は自由に操縦できる。滑走路は南側'); return true; case 'office': G.hud.say('受付', '担当者は席を外しております。屋上は開放中です。', 3); return true; case 'arcade': G.hud.say('店員', '壁ぎわの筐体、どれでも遊べますよ。', 3); return true; case 'karaoke': G.hud.say('店員', '奥の部屋、空いてます。', 3); return true; } return false;
  }
  private cut() { const k = G.player.state.look; k.hair = ['#0b0908', '#1a100b', '#2b1a10', '#4a2c18', '#8a5a2c', '#c8a060', '#6a6a70'][Math.floor(Math.random() * 7)]; G.hud.fade(() => G.hud.toast('さっぱりした')); }
  private ride(p: Place) { const pl = G.player, [x, y, z] = p.roof!; G.audio.ui('click'); G.hud.fade(() => { this.up = p; pl.place(x, y + .06, z, G.ph.clear(x, y + 1, z, x + 1.9, y + 1, z) && !G.ph.clear(x, y + 1, z, x - 2.6, y + 1, z) ? Math.PI / 2 : -Math.PI / 2); G.cam.yaw = pl.yaw; G.cam.snap(); G.hud.toast('屋上  端から飛んでも、空中でSpaceを押せばパラシュートが開く'); }); }
  /** Way back down from a roof. */
  private up: Place | null = null;
  private down() { const p = this.up!, pl = G.player, [x, y, z] = p.roof!; if (pl.car || pl.pos.y < y - 3) { this.up = null; return; } if (Math.hypot(pl.pos.x - x, pl.pos.z - z) > 1.6 || pl.dead || G.busy) return; G.hud.prompt('E  エレベーターで降りる'); if (G.input.hit('use')) { G.audio.ui('click'); G.hud.fade(() => { this.up = null; const q = p.kind === 'stairs' ? p.f.P(0, .05, -.95) : p.f.P(p.w / 2 - 1.2, .05, -p.d + 1.3); pl.place(q[0], q[1], q[2], p.f.yaw); G.cam.yaw = p.f.yaw; G.cam.snap(); }); } }
  private dress() { const s = G.player.state, was = s.look.cast, men = [CAST.hero, CAST.salary, CAST.student, CAST.slim, CAST.gang].filter(c => c !== was), r = lookOf(men[Math.floor(Math.random() * men.length)]), k = s.look; s.look = { ...r, tone: k.tone, hair: k.hair, scale: 1 }; G.hud.toast('着替えた'); }
  private sitting() { const i = G.input, pl = G.player; G.hud.prompt('E  立つ'); if (i.hit('use') || i.hit('jump') || Math.hypot(i.moveX, i.moveY) > .4 || pl.dead) { const u = this.seated!, p = this.inside; this.seated = null; pl.sitting = false; if (p) { const y = p.f.yaw + (u.yaw ?? 0); pl.place(pl.pos.x + Math.sin(y) * .55, p.f.y + u.y + .08, pl.pos.z + Math.cos(y) * .55, y); } } }
  name() { const p = this.inside; return p ? (p.name && p.kind !== 'villa' ? p.name : LABEL[p.kind]) : ''; }
}
