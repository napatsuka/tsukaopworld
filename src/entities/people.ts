import * as THREE from 'three';

type V3 = [number, number, number];
interface Lod { c: number; i: number; ix: number; p: number; n: number; u: number; b: number; w: number; t: number; k: number; m: number }
export type Dye = Partial<Record<'top' | 'bottom' | 'outer' | 'acc' | 'shoe' | 'hat' | 'hair' | 'tone', string[]>>;
interface Cast { id: string; fem: boolean; J: Record<string, V3>; lods: Lod[]; group?: string; dye?: Dye }
const M4 = () => new THREE.Matrix4(), v = (p: V3) => new THREE.Vector3(...p);
/** Joint positions, bind matrices and finger hinges of one person. */
export class Rig {
  inv: THREE.Matrix4[] = Array.from({ length: 16 }, M4); hip: THREE.Vector3; spine: THREE.Vector3; chest: THREE.Vector3; neck: THREE.Vector3; sh: THREE.Vector3[]; leg: THREE.Vector3[]; arm: number; fore: number; thigh: number; shin: number; ankle: number; fem: boolean; geos: THREE.BufferGeometry[]; id: string; /** Where this person is met (beach, street, fashion) and the colours of their clothes. */ group?: string; dye?: Dye;
  /** Per hand: knuckle, middle-joint and thumb hinges (origin, axis). */
  hinge: { o: THREE.Vector3; a: THREE.Vector3 }[][] = [];
  constructor(c: Cast, geos: THREE.BufferGeometry[]) {
    const J = c.J, bind = this.inv.map(() => M4()); this.id = c.id; this.group = c.group; this.dye = c.dye; this.fem = c.fem; this.geos = geos; this.hip = v(J.hips); this.spine = v(J.spine); this.chest = v(J.chest); this.neck = v(J.neck); this.sh = [v(J.shL), v(J.shR)]; this.leg = [v(J.lgL), v(J.lgR)];
    const len = (a: string, b: string) => v(J[a]).distanceTo(v(J[b])); this.arm = len('shL', 'elL'); this.fore = len('elL', 'wrL'); this.thigh = len('lgL', 'knL'); this.shin = len('knL', 'anL'); this.ankle = J.anL[1];
    const fr = (o: V3, to: V3, zh: THREE.Vector3) => { const y = v(o).sub(v(to)).normalize(), x = new THREE.Vector3().crossVectors(y, zh).normalize(), z = new THREE.Vector3().crossVectors(x, y); return M4().makeBasis(x, y, z).setPosition(...o); }, F = new THREE.Vector3(0, 0, 1);
    [this.hip, this.spine, this.chest, this.neck].forEach((p, i) => bind[i].setPosition(p)); ['L', 'R'].forEach((s, k) => {
      const a = 4 + k * 3, l = 10 + k * 3, thumb = v(J['k2' + s]).sub(v(J['k5' + s])).normalize(); bind[a] = fr(J['sh' + s], J['el' + s], F); bind[a + 1] = fr(J['el' + s], J['wr' + s], F); bind[a + 2] = fr(J['wr' + s], J['k3' + s], thumb); bind[l] = fr(J['lg' + s], J['kn' + s], F); bind[l + 1] = fr(J['kn' + s], J['an' + s], F); bind[l + 2].setPosition(...J['an' + s]);
      const mid = (n: string) => ['2', '3', '4', '5'].reduce((q, f) => q.addScaledVector(v(J[n + f + s]), .25), new THREE.Vector3()), tip = v(J['tip' + s]), w = v(J['wr' + s]), k0 = mid('k'), k1 = mid('p'), ax = v(J['k2' + s]).sub(v(J['k5' + s])).normalize(); const turn = (o: THREE.Vector3, x: THREE.Vector3, g: number, p: THREE.Vector3) => p.clone().sub(o).applyAxisAngle(x, g).add(o); if (turn(k0, ax, .6, tip).distanceTo(w) > turn(k0, ax, -.6, tip).distanceTo(w)) ax.negate();
      const t = v(J['t1' + s]), tt = v(J['tt' + s]), ta = v(J['k3' + s]).sub(w).normalize(), pinky = turn(k0, ax, 1.2, v(J['p4' + s])); if (turn(t, ta, .5, tt).distanceTo(pinky) > turn(t, ta, -.5, tt).distanceTo(pinky)) ta.negate(); this.hinge.push([{ o: k0, a: ax }, { o: k1, a: ax }, { o: t, a: ta }]);
    }); /* arms hang from lower shoulders than the ones they were modelled with, half raised */ for (const s of this.sh) { s.y -= .03; s.x *= .97; } bind.forEach((b, i) => this.inv[i].copy(b).invert());
  }
}
export const LAYERS = 37, NLAYERS = 11;
export interface People { rigs: Rig[]; albedo: THREE.DataArrayTexture; normal: THREE.DataArrayTexture; scale: [number, number, number] }

const url = (f: string) => `${import.meta.env.BASE_URL}people/${f}`;
const pixels = async (f: string, size: number) => { const r = await fetch(url(f)); if (!r.ok || !r.headers.get('content-type')?.startsWith('image')) return null; const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', resizeWidth: size, resizeHeight: size, resizeQuality: 'high' }), c = new OffscreenCanvas(size, size), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(b, 0, 0); b.close(); return x.getImageData(0, 0, size, size).data; };
/** Lettering worn on the back of police vests. */
function decals(size: number) { const c = new OffscreenCanvas(size, size), x = c.getContext('2d')!; x.scale(size / 1024, size / 1024); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '900 230px "Zen Kaku Gothic New","Hiragino Sans","Noto Sans JP","Meiryo",sans-serif'; x.fillText('警 察', 512, 420); x.font = '900 170px Arial,sans-serif'; x.fillText('POLICE', 512, 640, 760); return x.getImageData(0, 0, size, size).data; }

async function pack(file: string) {
  const r = await fetch(url(file)); if (!r.ok || !r.body) throw Error(file + ': ' + r.status); const buf = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), hl = new DataView(buf).getUint32(0, true), man = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as { casts: Cast[]; pos: number; blink: number; talk: number }, o = 4 + hl;
  const rigs = man.casts.map(c => new Rig(c, c.lods.map(l => { const g = new THREE.BufferGeometry(), at = (k: string, a: ArrayBufferView, s: number, nm: boolean) => g.setAttribute(k, new THREE.BufferAttribute(a as any, s, nm)); at('position', new Int16Array(buf, o + l.p, l.c * 4), 4, true); at('normal', new Int8Array(buf, o + l.n, l.c * 4), 4, true); at('aUv', new Uint16Array(buf, o + l.u, l.c * 2), 2, true); at('aB', new Uint8Array(buf, o + l.b, l.c * 4), 4, false); at('aW', new Uint8Array(buf, o + l.w, l.c * 4), 4, true); at('aT', new Uint8Array(buf, o + l.t, l.c * 4), 4, false); at('aK', new Int8Array(buf, o + l.k, l.c * 4), 4, true); at('aM', new Int8Array(buf, o + l.m, l.c * 4), 4, true); g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, o + l.ix, l.i), 1)); return g; })));
  return { rigs, man };
}
/** The larger crowd arrives in the background while the game is already running. */
export const loadCrowd = async () => (await pack('crowd.pak')).rigs;
/** Loads the people baked by tools/people. `low` halves the texture size. */
export async function loadPeople(low: boolean, progress: (k: number) => void): Promise<People> {
  const size = low ? 512 : 1024, ns = low ? 256 : 512, A = new Uint8Array(size * size * 4 * LAYERS), N = new Uint8Array(ns * ns * 4 * NLAYERS).fill(128); let n = 0; const step = () => progress(++n / (LAYERS + NLAYERS + 1)), two = (i: number) => String(i).padStart(2, '0');
  const mesh = pack('people.pak').then(p => { step(); return p; });
  await Promise.all([...Array.from({ length: LAYERS }, async (_, i) => { const d = i === 19 ? decals(size) : await pixels(`t${two(i)}.webp`, size); if (d) A.set(d, i * size * size * 4); step(); }), ...Array.from({ length: NLAYERS }, async (_, i) => { const d = await pixels(`n${two(i)}.webp`, ns); if (d) N.set(d, i * ns * ns * 4); step(); })]);
  const tex = (d: Uint8Array, s: number, l: number) => { const t = new THREE.DataArrayTexture(d, s, s, l); t.format = THREE.RGBAFormat; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = low ? 2 : 8; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null as any; t.onUpdate = null as any; }; return t; };
  const albedo = tex(A, size, LAYERS), normal = tex(N, ns, NLAYERS); albedo.colorSpace = THREE.SRGBColorSpace;
  const { rigs, man } = await mesh; return { rigs, albedo, normal, scale: [man.pos, man.blink, man.talk] };
}
