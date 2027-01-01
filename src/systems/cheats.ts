import { G } from '../game';
import { WEAPONS } from './combat';
import { C, saveCheats, type Cheat } from '../core/cheatState';
import type { CarType } from '../entities/carModels';

/** Everything the cheat page of the options offers. */
export const TOGGLES: [Cheat, string, string][] = [
  ['god', '無敵', 'ダメージを受けず、はねられても倒れない'], ['ammo', '弾数無限', '全武器を使えて、リロードも不要'], ['car', '車が壊れない', '運転中の乗り物が傷つかない'], ['peace', '手配されない', '何をしても警察が来ない'], ['stamina', 'スタミナ無限', 'いつまでも全力疾走できる'], ['speed', '超高速ダッシュ', '走る速さが約2倍になる'], ['jump', 'スーパージャンプ', '屋根まで跳べて、着地も平気'], ['power', '一撃で倒す', '銃・拳・バットの威力が大幅に上がる'], ['turbo', '車のターボ', '運転中の車の加速と最高速が上がる'], ['slow', 'スローモーション', '時間がゆっくり流れる'], ['clock', '時刻を止める', '好きな時間帯のまま遊べる'],
];
export const CARS: [CarType, string][] = [['sports', 'スポーツカー'], ['muscle', 'マッスルカー'], ['suv', 'SUV'], ['pickup', 'ピックアップ'], ['police', 'パトカー'], ['taxi', 'タクシー'], ['van', 'バン']];

export function setCheat(k: Cheat, on: boolean) { C[k] = on; saveCheats(); if (k === 'peace' && on) G.police.clear(); if (k === 'god' && on) G.player.heal(100); if (k === 'ammo' && on) fillAmmo(); }
export function fillAmmo() { const p = G.player; WEAPONS.forEach((w, i) => { if (!w.clip) return; p.clip[i] = w.clip; p.ammo[i] = Math.max(p.ammo[i], w.clip === 1 ? 50 : w.clip * 20); }); return '全武器の弾を補充した'; }
const outside = () => !G.rooms.inside && !G.intro.active && !G.player.dead && !G.player.state.rag;
/** Puts a vehicle on free ground next to the player. */
export function spawnCar(type: CarType) {
  if (!outside()) return '今いる場所では出せない'; const p = G.player, f = p.focus, y0 = p.yaw;
  for (const r of [6, 9, 13]) for (let i = 0; i < 12; i++) { const a = y0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .5, x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r, side = (k: number, l: number) => { const px = x + Math.sin(y0) * l + Math.cos(y0) * k, pz = z + Math.cos(y0) * l - Math.sin(y0) * k, h = G.ph.cast(px, f.y + 3, pz, 0, -1, 0, 6); return h > 0 && h < 5 ? f.y + 3 - h : NaN; };
    const hs = [side(0, 0), side(1.1, 2.4), side(-1.1, 2.4), side(1.1, -2.4), side(-1.1, -2.4)]; if (hs.some(h => !(h > -.5)) || Math.max(...hs) - Math.min(...hs) > .4) continue; if (!G.ph.clear(f.x, f.y + 1.4, f.z, x, f.y + 1.4, z) || G.veh.list.some(v => Math.hypot(v.pos.x - x, v.pos.z - z) < 5.4) || G.npcs.list.some(n => Math.hypot(n.pos.x - x, n.pos.z - z) < 2.6)) continue;
    const v = G.veh.spawn(type, x, z, y0, undefined, Math.max(...hs) + .15); v.parked = true; p.lastCar = v; return `${v.spec.name} を近くに用意した`; }
  return '近くに置ける場所がない。広い所で試して';
}
/** Straight into the air at the controls of a plane. */
export function fly(type: 'plane' | 'jet') {
  if (!outside()) return '今いる場所では乗れない'; const p = G.player, f = p.focus.clone(), yaw = p.car ? p.car.yaw : p.yaw; if (p.car) p.leave(true); const v = G.veh.spawn(type, f.x, f.z, yaw, undefined, Math.max(f.y, 0) + 170), sp = v.spec.max * .75; v.body.setLinvel({ x: Math.sin(yaw) * sp, y: 0, z: Math.cos(yaw) * sp }, true); p.chute = false; p.enter(v); v.power = .85; p.lastAir = G.time; G.cam.yaw = yaw; G.cam.snap(); return `${v.spec.name} で上空へ`;
}
export function toWaypoint() { const w = G.hud.map.way; if (!w) return '先に地図で目的地を選んで'; if (!outside()) return '今いる場所では使えない'; if (G.missions.active) return 'ミッション中は使えない'; G.player.teleport(w.x, w.z); const h = G.ph.cast(w.x, 90, w.z, 0, -1, 0, 100); if (h > 0) G.player.place(w.x, 90 - h + .05, w.z); G.hud.map.way = null; return '目的地へ移動した'; }
export function skydive() { if (!outside()) return '今いる場所では使えない'; if (G.missions.active) return 'ミッション中は使えない'; if (G.player.car) G.player.leave(true); G.intro.begin(() => {}); return ''; }
