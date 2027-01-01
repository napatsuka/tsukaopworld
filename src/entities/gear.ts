import * as THREE from 'three';
import { GeoBuilder } from '../world/geo';
import { push } from './carModels';
import type { Rig } from './people';

/** Kit worn by the special unit. 0 helmet (head bone), 1 vest (chest bone), 2 shield (chest bone), 3 knee pad (shin bone). */
export function gearGeo(k: number, r: Rig) {
  const g = new GeoBuilder(), BL = '#15181b', DK = '#0c0e10', GR = '#23282d', up = r.neck.y - r.chest.y, z0 = r.neck.z - r.chest.z;
  const cap = (rx: number, ry: number, rz: number, x: number, y: number, z: number, c: string, t = Math.PI * .5, p0 = 0, p1 = Math.PI * 2) => push(g, new THREE.SphereGeometry(1, 30, 18, p0, p1, 0, t).scale(rx, ry, rz), c, x, y, z);
  if (k === 0) {
    const y = .168, z = .042; cap(.118, .128, .142, 0, y, z, BL, Math.PI * .56); push(g, new THREE.TorusGeometry(1, .06, 8, 36).rotateX(Math.PI / 2).scale(.118, .12, .142), DK, 0, y - .018, z); for (const s of [-1, 1]) { g.box(s * .109, y - .085, z - .012, .022, .085, .075, BL, { taper: .85 }); g.box(s * .12, y - .02, z + .005, .012, .022, .11, GR); g.beam([s * .1, y - .07, z + .02], [s * .045, y - .19, z + .06], .012, DK); }
    g.box(0, y + .03, z + .136, .05, .04, .02, GR); push(g, new THREE.CapsuleGeometry(.032, .085, 6, 14).rotateZ(Math.PI / 2).scale(1, 1, .75), DK, 0, y - .05, z + .098); push(g, new THREE.CapsuleGeometry(.024, .085, 6, 14).rotateZ(Math.PI / 2).scale(1, 1, .5), '#3a4a52', 0, y - .05, z + .117); g.box(0, y - .07, z - .002, .216, .035, .2, DK); push(g, new THREE.SphereGeometry(1, 28, 18).scale(.081, .115, .1), '#101215', 0, y - .098, z + .004); push(g, new THREE.CylinderGeometry(.062, .075, .1, 20, 1, true), '#101215', 0, y - .2, z - .03); g.box(0, y + .05, z - .134, .05, .035, .012, GR);
  } else if (k === 1) {
    const y = up * .45, z = z0 * .5; const tube = (a: number, b: number, c: string, k: number) => push(g, new THREE.LatheGeometry([[.94, a], [1, a + .012], [1.02, (a + b) / 2], [.98, b - .02], [.93, b]].map(q => new THREE.Vector2(q[0], q[1])), 40).scale(.19 * k, 1, .16 * k), c, 0, y, z + .008); tube(-.2, .03, BL, 1); for (let i = 0; i < 4; i++) tube(-.185 + i * .052, -.17 + i * .052, GR, 1.02);
    for (const s of [1, -1]) { const p = new THREE.CylinderGeometry(.14, .165, .15, 20, 1, false, -.85, 1.7).scale(1, 1, .92); if (s < 0) p.rotateY(Math.PI); push(g, p, BL, 0, y + .09, z - s * .004); for (const k of [-1, 1]) { g.beam([k * .08, y + .13, z + s * .115], [k * .092, y + .178, z + s * .055], .036, BL); g.beam([k * .092, y + .178, z + s * .055], [k * .095, y + .19, z], .036, BL); } }
    for (let i = -1; i <= 1; i++) { g.box(i * .082, y - .155, z + .175, .068, .115, .036, GR); g.box(i * .082, y - .05, z + .177, .07, .022, .04, DK); } g.box(.085, y + .04, z + .152, .05, .09, .035, DK); g.beam([.1, y + .12, z + .15], [.115, y + .23, z + .09], .008, DK);
    word(g, 'SWAT', 0, y + .02, z - .166, .034, -1); word(g, 'SWAT', -.02, y + .06, z + .164, .018, 1);
  } else if (k === 2) {
    const n = 12, w = .29, y0 = up - 1.06, y1 = up + .24, zz = .47, P = (i: number, y: number, o: number): [number, number, number] => { const a = (i / n - .5) * 2; return [a * w + .05, y, zz - a * a * .075 + o]; }; for (let i = 0; i < n; i++) { const win = (a: number, b: number, c: string) => { g.quad(P(i, a, .012), P(i + 1, a, .012), P(i + 1, b, .012), P(i, b, .012), c); g.quad(P(i + 1, a, -.012), P(i, a, -.012), P(i, b, -.012), P(i + 1, b, -.012), c); }, mid = i > 1 && i < n - 2; win(y0, y1 - .36, BL); win(y1 - .36, y1 - .13, mid ? '#9fc4d0' : BL); win(y1 - .13, y1, BL); g.quad(P(i, y1, .012), P(i + 1, y1, .012), P(i + 1, y1, -.012), P(i, y1, -.012), GR); }
    word(g, 'POLICE', .05, y0 + .55, zz + .02, .05, 1); for (const i of [0, n]) g.beam(P(i, y0, 0), P(i, y1, 0), .024, GR); g.beam([-.12, up - .3, .4], [.2, up - .3, .4], .03, DK);
  } else { push(g, new THREE.SphereGeometry(1, 16, 12).scale(.062, .085, .035), DK, 0, -.005, .062); g.box(0, -.32, .052, .085, .24, .03, DK, { taper: 1.1 }); }
  return g.build();
}
const FONT: Record<string, string[]> = { S: ['1111', '1000', '1111', '0001', '1111'], W: ['10001', '10001', '10101', '10101', '01010'], A: ['0110', '1001', '1111', '1001', '1001'], T: ['111', '010', '010', '010', '010'], P: ['1110', '1001', '1110', '1000', '1000'], O: ['0110', '1001', '1001', '1001', '0110'], L: ['100', '100', '100', '100', '111'], I: ['1', '1', '1', '1', '1'], C: ['0111', '1000', '1000', '1000', '0111'], E: ['111', '100', '110', '100', '111'], B: ['1110', '1001', '1110', '1001', '1110'], N: ['1001', '1101', '1011', '1001', '1001'], K: ['1001', '1010', '1100', '1010', '1001'], H: ['1001', '1001', '1111', '1001', '1001'] };
/** Block letters. `dir` 1 faces +z, -1 faces -z; `side` turns them to face ±x. */
export function word(g: GeoBuilder, t: string, x: number, y: number, z: number, h: number, dir: number, c = '#e9ecee', side = 0) {
  const u = h / 5, w = [...t].reduce((a, q) => a + (FONT[q]?.[0].length ?? 2) + 1, -1) * u; let q = -w / 2; for (const ch of t) { const f = FONT[ch]; if (!f) { q += 3 * u; continue; } f.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '1') { let n = 1; while (row[i + n] === '1') n++; const a = q + (i + n / 2) * u, yy = y + (4 - j) * u - h / 2; if (side) g.box(x, yy, z - a * side, .006, u * 1.02, n * u, c); else g.box(x + a * dir, yy, z, n * u, u * 1.02, .006, c); i += n; } }); q += (f[0].length + 1) * u; }
}
export const shieldMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .3, side: THREE.DoubleSide });
