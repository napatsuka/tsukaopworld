import * as THREE from 'three';
import { litRoom, U } from './materials';
import type { City } from './city';
import type { Block } from './layout';
import { mulberry } from '../core/math';

const CELL = .5, MAX = 24000;
/** Real blades of grass on lawns, kept in a disc around the camera. */
export class Grass {
  mesh: THREE.Mesh; private geo: THREE.InstancedBufferGeometry; private a: THREE.InstancedBufferAttribute; private masks = new Map<Block, { w: number; h: number; d: Uint8Array } | null>(); private lx = 1e9; private lz = 1e9; radius = 30; step = .34;
  constructor(scene: THREE.Scene, private city: City) {
    const p: number[] = [], h: number[] = [], idx: number[] = [], r = mulberry(8); for (let i = 0; i < 6; i++) { const a = i * 1.05 + r() * .5, q = .05 + r() * .13, x = Math.cos(a * 2.3) * q, z = Math.sin(a * 2.3) * q, w = .008 + r() * .005, ht = .1 + r() * .11, l = .05 + r() * .09, c = Math.cos(a), s = Math.sin(a), b = p.length / 3; p.push(x - c * w, 0, z - s * w, x + c * w, 0, z + s * w, x - c * w * .7 - s * l * .35, ht * .6, z - s * w * .7 + c * l * .35, x + c * w * .7 - s * l * .35, ht * .6, z + s * w * .7 + c * l * .35, x - s * l, ht, z + c * l); h.push(0, 0, .6, .6, 1); idx.push(b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 4); }
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1)); g.setIndex(idx); this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.a); g.instanceCount = 0;
    const m = new THREE.MeshStandardMaterial({ roughness: .75, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'grass';
    m.onBeforeCompile = s => { litRoom(s, true); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aP; attribute float aH; uniform float uTime; varying float vH, vS;')
      .replace('#include <begin_vertex>', `float gf=fract(aP.w), gd=distance(aP.xz,cameraPosition.xz); float gs=(.75+.6*gf)*(1.-smoothstep(${(this.radius * .6).toFixed(1)},${this.radius.toFixed(1)},gd)); float ga=aP.w*6.283; mat2 gr=mat2(cos(ga),sin(ga),-sin(ga),cos(ga)); vec3 transformed=position*vec3(1.+gd*.05,gs,1.+gd*.05); transformed.xz=gr*transformed.xz; float gw=sin(uTime*1.7+aP.x*.5+aP.z*.35)*.5+sin(uTime*3.1+aP.x*1.3)*.25; transformed.xz+=vec2(.05,.035)*gw*aH*aH; transformed+=aP.xyz; vH=aH; vS=fract(aP.w*7.13);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH, vS;').replace('#include <color_fragment>', 'diffuseColor.rgb=mix(mix(vec3(.045,.085,.018),vec3(.16,.25,.05),vH),vec3(.3,.29,.1),step(.86,vS)*.6)*(.75+.5*vS);').replace('#include <normal_fragment_maps>', 'normal=normalize(vNormal);').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); };
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; scene.add(this.mesh); void U;
  }
  private mask(b: Block) {
    let m = this.masks.get(b); if (m !== undefined) return m; if (b.type !== 'houses' && b.type !== 'park' && b.type !== 'villa') { this.masks.set(b, null); return null; }
    const w = Math.ceil((b.x1 - b.x0) / CELL), h = Math.ceil((b.z1 - b.z0) / CELL), d = new Uint8Array(w * h), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; const near = this.city.places.filter(p => p.f.x > b.x0 && p.f.x < b.x1 && p.f.z > b.z0 && p.f.z < b.z1);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = b.x0 + (i + .5) * CELL, z = b.z0 + (j + .5) * CELL; if (x < b.x0 + 5.2 || x > b.x1 - 5.2 || z < b.z0 + 5.2 || z > b.z1 - 5.2) continue; let ok = 1;
      if (b.type === 'park') { const px = cx + 48, pz = cz + 44; if (Math.hypot(x - 154, z + 246) < 21.3 || Math.abs(x - cx) < 3.3 || Math.abs(z - cz) < 3.3 || Math.hypot(x - cx, z - cz) < 13.4 || Math.hypot((x - px) / 26.5, (z - pz) / 22.5) < 1 || (x < cx - 22 && z > cz + 20) || (Math.abs(x - cx + 46) < 2.1 && z > cz - 38 && z < cz - 8) || (Math.abs(x - cx + 46) < 7.2 && z > cz - 52 && z < cz - 36)) ok = 0; }
      else for (const p of near) { const [u, v] = p.f.inv(x, z); if (p.kind === 'house') { const a = p.w / 2, e = p.d / 2; if ((Math.abs(u) < a + .3 && Math.abs(v) < e + .3) || (v > 0 && Math.abs(u - 1.8) < 1 && v < e + 8.6) || (Math.abs(u - 1.8) < 1.9 && v > 0 && v < e + 2.1) || (Math.abs(u + a - 2) < 1.8 && v > 0 && v < e + 10.3) || (Math.abs(u + 1) < 1.3 && v < 0 && v > -e - 1.5) || (v < -e - 2.9 && v > -e - 7.2 && Math.abs(Math.abs(u) - 3.4) < 3.4)) { ok = 0; break; } } else if (Math.abs(u) < 32 && v > -17 && v < 2 || (Math.abs(u) < 1.8 && v < 9 && v > 0)) { ok = 0; break; } }
      d[j * w + i] = ok;
    }
    this.masks.set(b, m = { w, h, d }); return m;
  }
  update(c: THREE.Vector3, on: boolean) {
    this.mesh.visible = on && c.y < 25; if (!this.mesh.visible) return; if (Math.hypot(c.x - this.lx, c.z - this.lz) < 2.2) return; this.lx = c.x; this.lz = c.z; const R = this.radius, s = this.step, A = this.a.array as Float32Array; let n = 0;
    const near = this.city.blocks.filter(b => b.x1 > c.x - R && b.x0 < c.x + R && b.z1 > c.z - R && b.z0 < c.z + R);
    for (const b of near) { const m = this.mask(b); if (!m) continue; const i0 = Math.ceil(Math.max(b.x0, c.x - R) / s), i1 = Math.floor(Math.min(b.x1 - .01, c.x + R) / s), j0 = Math.ceil(Math.max(b.z0, c.z - R) / s), j1 = Math.floor(Math.min(b.z1 - .01, c.z + R) / s);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { let q = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; q -= Math.floor(q); let q2 = Math.sin(i * 269.5 + j * 183.3) * 43758.5453; q2 -= Math.floor(q2); const x = (i + q - .5) * s, z = (j + q2 - .5) * s, dx = x - c.x, dz = z - c.z, d2 = dx * dx + dz * dz; if (d2 > R * R || (d2 > R * R * .3 && q2 > .62)) continue; const u = Math.floor((x - b.x0) / CELL), v = Math.floor((z - b.z0) / CELL); if (u < 0 || v < 0 || u >= m.w || v >= m.h || !m.d[v * m.w + u]) continue; if (n >= MAX) break; const o = n++ * 4; A[o] = x; A[o + 1] = .165; A[o + 2] = z; A[o + 3] = q; } }
    this.geo.instanceCount = n; this.a.needsUpdate = true;
  }
}
