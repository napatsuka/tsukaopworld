import * as THREE from 'three';
import { GeoBuilder, S } from '../world/geo';
import { cityMat } from '../world/materials';
import { grid, push } from './carModels';
import { word } from './gear';

/** Fuselage stations from tail to nose: z, half width, bottom, top. */
const SEC: [number, number, number, number][] = [[-7.1, .1, .5, .78], [-5.5, .15, .32, .78], [-3.6, .26, .02, .86], [-2.6, .55, -.5, 1.05], [-1.7, .92, -.95, 1.2], [-.6, 1.08, -1.12, 1.25], [.6, 1.08, -1.14, 1.22], [1.5, 1, -1.08, 1.0], [2.3, .8, -.92, .56], [2.95, .46, -.68, .08], [3.2, .06, -.4, -.24]];
const cr = (a: number, b: number, c: number, d: number, t: number) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
function hull(z: number, a: number, off = 0): [number, number, number] {
  let i = 0; while (i < SEC.length - 2 && SEC[i + 1][0] < z) i++; const t = Math.min(1, Math.max(0, (z - SEC[i][0]) / (SEC[i + 1][0] - SEC[i][0]))), q = (k: number) => SEC[Math.min(SEC.length - 1, Math.max(0, k))], at = (c: number) => cr(q(i - 1)[c], q(i)[c], q(i + 1)[c], q(i + 2)[c], t), w = Math.max(.03, at(1)) + off, y0 = at(2) - off, y1 = at(3) + off, c = Math.cos(a), s = Math.sin(a), n = 2.7, k = 1 / Math.pow(Math.abs(c) ** n + Math.abs(s) ** n, 1 / n);
  return [-s * k * w, (y0 + y1) / 2 + c * k * (y1 - y0) / 2, z];
}
const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .34, metalness: .35 }), glass = new THREE.MeshStandardMaterial({ color: '#0a1218', roughness: .08, metalness: .6 }), disc = new THREE.MeshBasicMaterial({ color: '#0b0d0f', transparent: true, opacity: .13, depthWrite: false, side: THREE.DoubleSide });
/** Angle 0 is the roof, positive towards +x. */
const panel = (z0: number, z1: number, a0: number, a1: number, off: number, nu = 14, nv = 14) => grid(nu, nv, (u, v) => hull(z0 + (z1 - z0) * u, a0 + (a1 - a0) * v, off));
export function buildHeli(swat: boolean) {
  const b = new GeoBuilder(), l = new GeoBuilder(), g = new GeoBuilder(), c = swat ? '#101316' : '#16253c', w = swat ? '#23282d' : '#eceae2', dk = '#1b1e21', st = '#5c6367', PI = Math.PI;
  push(b, grid(70, 44, (u, v) => hull(-7.1 + 10.3 * u, v * PI * 2), true), c); for (const s of [-1, 1]) { const p = (z0: number, z1: number, a0: number, a1: number, o: number, n = 14) => s > 0 ? panel(z0, z1, a0, a1, o, n, n) : panel(z0, z1, -a1, -a0, o, n, n);
    push(b, p(-3.4, 2.6, 1.72, 2.25, .008, 30), w); push(g, p(.95, 2.35, .32, 1.62, .014), '#fff'); push(g, p(-.35, .72, .95, 1.62, .014), '#fff'); push(g, p(-1.45, -.55, .98, 1.6, .014), '#fff'); push(b, p(.78, .86, .5, 2.5, .012, 8), dk); push(b, p(-.5, -.42, .7, 2.5, .012, 8), dk);
    // skids
    b.beam([s * 1.12, -1.78, -1.7], [s * 1.12, -1.78, 1.9], .1, dk); b.beam([s * 1.12, -1.78, 1.9], [s * 1.1, -1.55, 2.3], .09, dk); for (const z of [-1, 1]) { b.beam([s * .5, -1.05, z], [s * .95, -1.35, z], .1, dk); b.beam([s * .95, -1.35, z], [s * 1.12, -1.78, z], .09, dk); }
    b.box(s * .55, .6, -5.9, 1.0, .05, .5, w); b.box(s * 1.06, .4, -5.9, .05, .55, .62, c); push(b, new THREE.CylinderGeometry(.17, .2, 1.1, 18, 1, true).rotateX(PI / 2), '#33383b', s * .42, 1.42, -1.75); push(b, new THREE.CircleGeometry(.16, 18).rotateY(PI), '#050505', s * .42, 1.42, -2.28);
    word(b, 'POLICE', s * 1.115, swat ? -.32 : -.3, -.35, .26, 1, swat ? '#dfe3e6' : '#16253c', s); }
  push(g, panel(2.42, 3.02, -1.5, 1.5, .014), '#fff'); push(b, panel(.9, 2.6, -.035, .035, .02, 14, 2), dk);
  // engine cowling, mast, fin, ducted tail rotor
  push(b, new THREE.SphereGeometry(1, 30, 18).scale(.66, .46, 1.75), c, 0, 1.22, -.75); b.box(0, 1.2, .95, .7, .22, .1, '#050607'); b.cyl(0, 1.6, -.4, .13, .09, .5, 14, st); push(b, new THREE.SphereGeometry(.2, 18, 12).scale(1, .5, 1), st, 0, 2.08, -.4); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + .3; b.beam([Math.cos(a) * .24, 1.72, -.4 + Math.sin(a) * .24], [Math.cos(a) * .2, 2.04, -.4 + Math.sin(a) * .2], .03, '#8d9499'); }
  const fin = (p: [number, number][], col: string, t: number) => { const sh = new THREE.Shape(p.map(q => new THREE.Vector2(q[0], q[1]))); push(b, new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 1 }).rotateY(-PI / 2).translate(t / 2, 0, 0), col); }; fin([[-6.3, .6], [-7.25, 2.05], [-7.7, 2.05], [-7.35, .55], [-7.5, -.25], [-7.2, -.25], [-6.9, .5]], w, .09); b.beam([0, .72, -7.05], [.32, .72, -7.05], .12, st);
  // belly: camera ball and searchlight
  push(b, new THREE.SphereGeometry(.24, 20, 14), dk, 0, -1.28, 1.75); push(b, new THREE.CircleGeometry(.1, 14).rotateX(-.3), '#3b5360', 0, -1.27, 2.0); push(b, new THREE.CylinderGeometry(.17, .13, .34, 18).rotateX(PI / 2 - .5), dk, .5, -1.32, 1.15); l.box(.5, -1.46, 1.33, .22, .1, .1, '#fff6dc', { style: S.NEON }); l.box(0, -1.2, -.6, .2, .1, .2, '#ff2a1c', { style: S.NEON }); l.box(1.13, -.2, 0, .04, .08, .12, '#ff2a1c', { style: S.NEON }); l.box(-1.13, -.2, 0, .04, .08, .12, '#22e06a', { style: S.NEON }); l.box(0, 2.05, -7.5, .06, .08, .1, '#ffffff', { style: S.NEON });
  if (swat) for (const s of [-1, 1]) { b.box(s * 1.2, -1.16, -.3, .3, .05, 2, dk); b.beam([s * 1.08, 1.12, -.9], [s * 1.35, 1.16, -.9], .07, st); }
  const m = [new THREE.Mesh(b.build(), paint), new THREE.Mesh(g.build(), glass), new THREE.Mesh(l.build(), cityMat)]; m[0].castShadow = true;
  const blade = (r: number, w0: number, n: number, col: string) => { const q = new GeoBuilder(); for (let i = 0; i < n; i++) { const a = i / n * PI * 2, k = new THREE.BoxGeometry(r - .25, .035, w0).translate((r + .25) / 2, 0, 0).rotateX(.08).rotateY(a); push(q, k, col); } return q.build(); };
  const rotor = new THREE.Group(); rotor.add(new THREE.Mesh(blade(5.4, .27, 4, '#202427'), paint), new THREE.Mesh(new THREE.CircleGeometry(5.4, 48).rotateX(-PI / 2), disc)); rotor.position.set(0, 2.12, -.4); const tail = new THREE.Group(); tail.add(new THREE.Mesh(blade(.95, .13, 2, '#202427').rotateZ(PI / 2), paint), new THREE.Mesh(new THREE.CircleGeometry(.95, 28).rotateY(PI / 2), disc)); tail.position.set(.36, .72, -7.05);
  return { body: m, rotor, tail };
}
