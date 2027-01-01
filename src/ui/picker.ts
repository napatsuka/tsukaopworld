import * as THREE from 'three';
import { G } from '../game';
import { C } from '../core/cheatState';
import { WEAPONS, carOk } from '../systems/combat';
import { HOLD, weaponGeo } from '../entities/weaponModels';

const cache = new Map<number, string>();
/** Side view of a weapon, painted once from its real model. */
export function weaponIcon(k: number) {
  const had = cache.get(k); if (had) return had; const W = 260, H = 110, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!;
  if (!k) { x.strokeStyle = '#fff3dc'; x.lineWidth = 7; x.lineJoin = 'round'; x.beginPath(); x.roundRect(92, 28, 70, 50, 14); x.moveTo(110, 28); x.lineTo(110, 52); x.moveTo(127, 28); x.lineTo(127, 52); x.moveTo(144, 28); x.lineTo(144, 52); x.moveTo(92, 60); x.lineTo(76, 46); x.stroke(); }
  else {
    const g = weaponGeo(k), P = g.attributes.position, N = g.attributes.normal, K = g.attributes.color, I = g.index!, tall = HOLD[k] === 'bat', flat = HOLD[k] === 'throw', q = (i: number) => (tall ? [P.getY(i), P.getZ(i), P.getX(i)] : flat ? [P.getX(i), P.getY(i), P.getZ(i)] : [P.getZ(i), P.getY(i), P.getX(i)]); let a = 1e9, b = -1e9, d = 1e9, e = -1e9; for (let i = 0; i < P.count; i++) { const [u, v] = q(i); a = Math.min(a, u); b = Math.max(b, u); d = Math.min(d, v); e = Math.max(e, v); }
    const s = Math.min((W - 24) / (b - a), (H - 18) / (e - d), 420), ox = W / 2 - (a + b) / 2 * s, oy = H / 2 + (d + e) / 2 * s, tri: [number, number[]][] = []; for (let i = 0; i < I.count; i += 3) { const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; tri.push([q(t[0])[2] + q(t[1])[2] + q(t[2])[2], t]); } const dir = tall || flat ? 1 : -1; tri.sort((m, n) => (m[0] - n[0]) * dir); const col = new THREE.Color();
    for (const [, t] of tri) { const ny = N.getY(t[0]), nx = Math.abs(N.getX(t[0])); col.setRGB(K.getX(t[0]), K.getY(t[0]), K.getZ(t[0])); const l = .75 + ny * .35 + nx * .25; col.multiplyScalar(l).addScalar(.085 + Math.max(0, ny) * .1); x.fillStyle = x.strokeStyle = '#' + col.getHexString(); x.lineWidth = .7; x.beginPath(); t.forEach((i, j) => { const [u, v] = q(i); j ? x.lineTo(ox + u * s, oy - v * s) : x.moveTo(ox + u * s, oy - v * s); }); x.closePath(); x.fill(); x.stroke(); } g.dispose();
  } const u = c.toDataURL(); cache.set(k, u); return u;
}
export const owned = (k: number) => { const p = G.player, w = WEAPONS[k]; return k === 0 || w.mode === 'melee' || !!w.free || C.ammo || p.ammo[k] + p.clip[k] > 0; };
export const rounds = (k: number) => { const p = G.player, w = WEAPONS[k]; return !w.clip ? '' : C.ammo ? '∞' : `${p.clip[k]} / ${p.ammo[k]}`; };
/** All weapons at a glance. */
export function drawPicker(box: HTMLElement, done: () => void) {
  const p = G.player; box.innerHTML = ''; const h = document.createElement('h2'); h.textContent = '武器'; box.append(h); const g = document.createElement('div'); g.className = 'wgrid'; box.append(g);
  WEAPONS.forEach((w, k) => { const b = document.createElement('button'), no = !owned(k) || (!!p.car && !carOk(k)); b.className = k === p.weapon ? 'on' : ''; b.disabled = no; const im = document.createElement('img'); im.src = weaponIcon(k); im.alt = ''; const n = document.createElement('span'); n.textContent = w.name; const r = document.createElement('b'); r.textContent = owned(k) ? rounds(k) : '弾なし'; const s = document.createElement('small'); s.textContent = p.car && !carOk(k) ? '車の中では使えない' : w.note ?? ''; b.append(im, n, r, s); b.onclick = () => { p.weapon = k; p.reload = 0; G.audio.ui('click'); done(); }; g.append(b); if (k === p.weapon) setTimeout(() => b.focus()); });
  const x = document.createElement('button'); x.className = 'pri'; x.textContent = '閉じる'; x.onclick = done; box.append(x);
}
