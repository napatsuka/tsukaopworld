import * as THREE from 'three';
import { VIEW_GLSL } from '../world/warp';
import { GeoBuilder } from '../world/geo';
import { clamp, lerp } from '../core/math';
import { grid, join, flat, strip, push, SPECS, CarType } from './carModels';

/** Fuselage section: z, half width, centre height, half height, squareness. */
type Sec = [number, number, number, number, number];
interface Shape { sec: Sec[]; span: number; wingY: number; wingZ: number; chord: [number, number]; sweep: number; dihedral: number; tailZ: number; tailY: number; tailSpan: number; finH: number; /** side glass: z from, z to, y from, y to */ side: [number, number, number, number]; /** windshield: z from, z to, y from */ front: [number, number, number]; round: boolean }
const SHAPES: Record<string, Shape> = {
  plane: { sec: [[-4.1, .06, 1.62, .1, 2], [-3.2, .2, 1.52, .26, 2.2], [-1.6, .42, 1.42, .5, 2.8], [-.6, .6, 1.4, .8, 3.4], [.6, .62, 1.38, .82, 3.6], [1.25, .6, 1.3, .66, 3], [1.9, .54, 1.22, .48, 2.6], [2.5, .44, 1.2, .4, 2.4], [2.78, .26, 1.2, .26, 2]], span: 5.5, wingY: 2.2, wingZ: .25, chord: [1.6, 1.12], sweep: .1, dihedral: .035, tailZ: -3.6, tailY: 1.68, tailSpan: 1.75, finH: 1.45, side: [-1.0, .82, 1.5, 2.02], front: [.7, 1.5, 1.6], round: false },
  jet: { sec: [[-5.9, .1, 2.0, .16, 2], [-4.8, .36, 1.9, .42, 2], [-3.2, .72, 1.75, .74, 2], [-1.4, .86, 1.68, .88, 2], [1.6, .86, 1.68, .88, 2], [3.4, .8, 1.64, .82, 2], [4.4, .62, 1.52, .62, 2], [5.3, .34, 1.4, .34, 2], [5.75, .07, 1.36, .08, 2]], span: 6.3, wingY: 1.05, wingZ: -.5, chord: [2.6, 1], sweep: 1.7, dihedral: .07, tailZ: -5.2, tailY: 4, tailSpan: 2.2, finH: 2.2, side: [-1.9, 3.0, 1.72, 2.08], front: [3.45, 4.5, 1.78], round: true },
};
const cat = (a: number, b: number, c: number, d: number, t: number) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
function hull(s: Shape, grow = 0) {
  const S = s.sec, at = (z: number) => { let i = 0; while (i < S.length - 2 && S[i + 1][0] < z) i++; const t = clamp((z - S[i][0]) / (S[i + 1][0] - S[i][0]), 0, 1), q = (k: number) => S[clamp(k, 0, S.length - 1)]; return [1, 2, 3, 4].map(c => cat(q(i - 1)[c], q(i)[c], q(i + 1)[c], q(i + 2)[c], t)); }; const Z0 = S[0][0], Z1 = S[S.length - 1][0];
  return grid(84, 56, (u, v) => { const z = lerp(Z0, Z1, u), [w, y, h, n] = at(z), a = v * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), p = 2 / Math.max(2, n); return [Math.sign(c) * Math.abs(c) ** p * (Math.max(.02, w) + grow), y + Math.sign(q) * Math.abs(q) ** p * (Math.max(.02, h) + grow), z]; }, true);
}
/** Lifting surface with a real aerofoil section. dir: where the span points. */
function foil(root: THREE.Vector3, tip: THREE.Vector3, c0: number, c1: number, th: number, up: THREE.Vector3) {
  const N = 18, g = grid(10, N * 2, (u, v) => { const o = root.clone().lerp(tip, Math.min(1, u * 1.03)), c = lerp(c0, c1, u) * (u > .95 ? .82 : 1), i = v * 2, x = i <= 1 ? 1 - i : i - 1, xc = x * x * .6 + x * .4, t = 5 * th * (u > .97 ? .35 : 1) * (.2969 * Math.sqrt(xc) - .126 * xc - .3516 * xc * xc + .2843 * xc ** 3 - .1036 * xc ** 4) * c, s = i <= 1 ? 1 : -.72; o.addScaledVector(up, t * s); return [o.x, o.y, o.z + c * (.3 - xc)]; }); return g;
}
const part = (g: THREE.BufferGeometry, p: number, uni = false) => { void uni; return flat(g, p); };

export function buildPlane(type: CarType) {
  const s = SHAPES[type], spec = SPECS[type], jet = type === 'jet', V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), up = V(0, 1, 0), P: THREE.BufferGeometry[] = [], d = new GeoBuilder(), dk = '#17191b';
  P.push(part(hull(s), 0)); const wt = (e: number) => V(e * s.span, s.wingY + s.span * s.dihedral, s.wingZ - s.sweep);
  for (const e of [-1, 1]) { P.push(part(foil(V(e * (jet ? .3 : .05), s.wingY, s.wingZ), wt(e), s.chord[0], s.chord[1], .13, up), 2)); P.push(part(foil(V(0, s.tailY, s.tailZ), V(e * s.tailSpan, s.tailY + .03, s.tailZ - s.sweep * .35), jet ? 1.25 : 1.05, .72, .1, up), 2));
    if (jet) P.push(part(foil(wt(e).add(V(0, -.02, 0)), wt(e).add(V(e * .22, .75, -.7)), .95, .45, .09, V(e, .2, 0)), 1)); }
  P.push(part(foil(V(0, s.sec[1][2] + (jet ? .2 : .1), s.tailZ + (jet ? .75 : .15)), V(0, s.sec[1][2] + s.finH, s.tailZ - (jet ? .25 : .3)), jet ? 2.1 : 1.35, jet ? 1.2 : .7, .1, V(1, 0, 0)), 1));
  // engines and nose
  if (jet) for (const e of [-1, 1]) { const n = new THREE.LatheGeometry([[.3, 1.0], [.4, .96], [.44, .8], [.45, .1], [.4, -.7], [.27, -1.15]].map(q => new THREE.Vector2(q[0], q[1])), 30).rotateX(Math.PI / 2).translate(e * 1.36, 2.2, -3.4); P.push(part(n, 0)); push(d, new THREE.CylinderGeometry(.31, .31, 1.9, 26, 1, true).rotateX(Math.PI / 2), '#0b0c0d', e * 1.36, 2.2, -3.3); push(d, new THREE.CircleGeometry(.31, 26), '#24282b', e * 1.36, 2.2, -2.75); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; d.beam([e * 1.36, 2.2, -2.72], [e * 1.36 + Math.cos(a) * .3, 2.2 + Math.sin(a) * .3, -2.72], .035, '#5c6266'); } push(d, new THREE.ConeGeometry(.09, .22, 16).rotateX(Math.PI / 2), '#c8ccce', e * 1.36, 2.2, -2.6); push(d, new THREE.CircleGeometry(.27, 20).rotateY(Math.PI), '#050505', e * 1.36, 2.2, -4.5); const py = new THREE.BoxGeometry(.7, .12, 1.3); push(d, py, '#dcdcd6', e * .9, 2.12, -3.4); }
  else { d.box(0, .92, 2.62, .7, .16, .12, '#0b0c0d'); for (const e of [-1, 1]) { d.box(e * .24, 1.28, 2.73, .2, .13, .05, '#0b0c0d'); d.beam([e * .3, .85, 2], [e * .34, .74, 1.7], .06, '#8a8e90'); d.beam([e * .56, 1.02, .2], [e * 3, s.wingY + .02, .2], .1, '#e4e2da'); } }
  // landing gear: legs only, tyres are drawn with the shared wheels
  const [zm, zn] = spec.wheelZ, r = spec.wheelR, tr = spec.track!; for (const e of [-1, 1]) { d.beam([e * (jet ? .75 : .4), jet ? 1.0 : .82, zm], [e * tr, r + .04, zm], jet ? .1 : .075, '#c4c8c8'); if (!jet) push(d, new THREE.SphereGeometry(1, 18, 12).scale(.13, .17, .4), '#e8e6de', e * tr, r + .13, zm - .02); } d.beam([0, 1, zn + .05], [0, r + .1, zn], .08, '#c4c8c8');
  // cabin
  const [z0, z1, yb] = s.front; const cab = spec.cabin, sx = cab[6] * .5, sy = Math.min(cab[5] - 1.3, cab[4] - .72), sz = Math.min((cab[0] + cab[3]) / 2 + .12, cab[3] - .98), seat = jet ? '#8a7a62' : '#3a2c22'; d.box(0, sy - .02, jet ? .8 : -.1, s.sec[4][1] * 1.62, .04, jet ? 6.6 : 2.4, '#1b1c1e');
  const chairs: [number, number][] = [[1, sz], [-1, sz]]; if (jet) for (let i = 0; i < 4; i++) for (const e of [-1, 1]) chairs.push([e, 1.4 - i * 1]); else for (const e of [-1, 1]) chairs.push([e, sz - .95]); for (const [e, z] of chairs) { d.box(e * sx, sy, z + .02, .44, .34, .46, seat, { taper: .94 }); d.box(e * sx, sy + .3, z - .25, .42, .62, .12, seat, { taper: .86 }); }
  d.box(0, yb - .32, z0 - .02, s.sec[4][1] * 1.5, .3, .3, '#141517', { taper: .94 }); for (let i = 0; i < 6; i++) d.box(-.38 + i * .15, yb - .2, z0 - .175, .1, .1, .01, '#3f6a5c', { style: 6 }); for (const e of [-1, 1]) { d.beam([e * sx, yb - .2, z0 - .2], [e * sx, yb - .22, z0 - .4], .03, dk); d.beam([e * sx - .15, yb - .2, z0 - .4], [e * sx + .15, yb - .2, z0 - .4], .035, dk); }
  // lights: red left wing, green right wing, white tail, beacon
  const L = wt(1), Rr = wt(-1); d.box(L.x + (jet ? .2 : .02), L.y + .02, L.z, .08, .06, .16, '#ff2a1c', { style: 7 }); d.box(Rr.x - (jet ? .2 : .02), Rr.y + .02, Rr.z, .08, .06, .16, '#22e06a', { style: 8 }); d.box(0, s.sec[0][2], s.sec[0][0] - .05, .07, .07, .06, '#ffffff', { style: 9 }); d.box(0, s.sec[1][2] + s.finH, s.tailZ - .5, .07, .1, .16, '#ff2a1c', { style: 3 }); d.box(0, s.sec[7][2] - (jet ? .3 : .34), s.sec[7][0] - .2, .16, .1, .12, '#fff6dc', { style: 9 });
  const uni = { pS: { value: new THREE.Vector4(...s.side) }, pF: { value: new THREE.Vector4(z0, z1, yb, jet ? 1 : 0) }, pL: { value: new THREE.Vector4(s.span, s.wingY, s.wingZ, s.sec[4][2]) } };
  return { paint: join(P), glass: part(hull(s, -.006), 0), detail: strip(d), paintMat: paintMat(uni), glassMat: glassMat(uni) };
}
/** Spinner and blades; the second geometry is the blur disc. */
export function buildProp() { const b = new GeoBuilder(); push(b, new THREE.SphereGeometry(.17, 20, 14).scale(1, 1, 1.5), '#d8d8d4', 0, 0, .02); for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const a = .16 + i * .13, w = .13 - Math.abs(i - 2) * .012; b.box(0, 0, 0, .001, .001, .001, '#111'); b.quad([-w / 2, e * a, .02 + (.05 - i * .006)], [w / 2, e * a, .02 - (.05 - i * .006)], [w / 2, e * (a + .131), .02 - (.045 - i * .006)], [-w / 2, e * (a + .131), .02 + (.045 - i * .006)], i > 4 ? '#d8b020' : '#1a1b1d'); b.quad([-w / 2, e * (a + .131), .02 + (.045 - i * .006)], [w / 2, e * (a + .131), .02 - (.045 - i * .006)], [w / 2, e * a, .02 - (.05 - i * .006)], [-w / 2, e * a, .02 + (.05 - i * .006)], i > 4 ? '#d8b020' : '#1a1b1d'); } const g = strip(b); g.setAttribute('iState', new THREE.InstancedBufferAttribute(new Float32Array(16 * 4), 4)); return { blades: g, disc: new THREE.CircleGeometry(.98, 40) }; }
export const discMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: VIEW_GLSL + 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*viewPos((modelMatrix*instanceMatrix*vec4(position,1.)).xyz); }', fragmentShader: 'varying vec2 p; void main(){ float r=length(p); float a=.13+.1*smoothstep(.82,.86,r)*smoothstep(.98,.93,r); vec3 c=mix(vec3(.05),vec3(.6,.45,.08),smoothstep(.85,.88,r)); gl_FragColor=vec4(c,a*smoothstep(.98,.95,r)*smoothstep(.1,.2,r)); }' });

const VS = 'attribute float aPart; attribute vec4 iState; varying float vPart; varying vec4 vS; varying vec3 vL, vLn;';
const MASK = /* glsl */`uniform vec4 pS,pF,pL; varying float vPart; varying vec4 vS; varying vec3 vL, vLn;
float windowMask(){ if(vPart>.5) return 0.; vec3 n=abs(normalize(vLn)); float ax=abs(vL.x), e=.012;
  float f=smoothstep(pF.x,pF.x+e,vL.z)*(1.-smoothstep(pF.y-e,pF.y,vL.z))*smoothstep(pF.z,pF.z+e,vL.y-(vL.z-pF.x)*-.12)*smoothstep(.02,.03,ax)*(1.-smoothstep(pF.y-.34,pF.y-.32,vL.z)*step(.45,n.x)*0.);
  float s;
  if(pF.w>.5){ float c=mod(vL.z-pS.x,.72)-.36; float r=length(max(abs(vec2(c,vL.y-(pS.z+pS.w)*.5))-vec2(.08,.09),0.)); s=(1.-smoothstep(.07,.08,r))*step(pS.x,vL.z)*step(vL.z,pS.y); }
  else { float m=step(.05,abs(vL.z-(pS.x+pS.y)*.5+.12)); s=smoothstep(pS.x,pS.x+e,vL.z)*(1.-smoothstep(pS.y-e,pS.y,vL.z))*smoothstep(pS.z,pS.z+e,vL.y)*(1.-smoothstep(pS.w-e,pS.w,vL.y))*m; }
  return max(f*step(vL.y,99.),s*step(.4,n.x)); }`;
const vert = (s: { vertexShader: string }) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VS).replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart=aPart; vS=iState; vL=position; vLn=normal;'); };
function paintMat(uni: any) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .34, metalness: .1, clearcoat: .9, clearcoatRoughness: .06, side: THREE.DoubleSide }); m.shadowSide = THREE.FrontSide; m.customProgramCacheKey = () => 'planepaint';
  m.onBeforeCompile = s => { Object.assign(s.uniforms, uni); vert(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + MASK).replace('#include <color_fragment>', `
    if(windowMask()>.5) discard; vec3 tint=vColor.rgb, base=vec3(.78,.78,.75); vec3 c=base; float sw=fwidth(vL.y)+.002;
    if(vPart<.5){ float y=vL.y-pL.w+.12-max(0.,-vL.z-1.)*.1; c=mix(c,tint,smoothstep(-.16-sw,-.16,y)*(1.-smoothstep(.1,.1+sw,y))); c=mix(c,vec3(.03),smoothstep(-.25-sw,-.25,y)*(1.-smoothstep(-.21,-.21+sw,y))); float seam=min(min(abs(mod(vL.z+3.,1.1)-.55),9.),9.); c*=1.-.35*(1.-smoothstep(.002,.006+fwidth(vL.z),seam)); }
    else if(vPart<1.5) c=mix(tint,base,step(.0,sin(vL.y*2.6+vL.z*2.-1.))*0.+smoothstep(.0,.01,-abs(vL.z*.5+vL.y-1.1)+.12)); 
    else { float u=abs(vL.x)/pL.x; c=mix(c,tint,step(.86,u)); float hz=abs(vL.x)>.8?1.:0.; float rib=abs(fract(vL.x*2.2)-.5); c*=1.-.22*smoothstep(.485,.5,rib)*hz; float ail=abs(vL.z-(pL.z-(pF.w>.5?1.35:.72)*(1.-u*.0)-(pF.w>.5?1.6*u*.55:.05*u))); c*=1.-.6*(1.-smoothstep(.006,.012+fwidth(vL.z),ail))*step(.12,u)*step(u,.93); }
    if(!gl_FrontFacing&&vPart<.5) c=vec3(.16,.155,.15); diffuseColor.rgb=vS.w>.5?vec3(.025):c;`); };
  return m;
}
function glassMat(uni: any) {
  const m = new THREE.MeshStandardMaterial({ color: 0x0e1618, roughness: .04, transparent: true, depthWrite: false, envMapIntensity: 1.5 }); m.customProgramCacheKey = () => 'planeglass';
  m.onBeforeCompile = s => { Object.assign(s.uniforms, uni); vert(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + MASK).replace('#include <color_fragment>', 'if(windowMask()<.5) discard; float fr=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),3.); diffuseColor=vec4(.02,.035,.04,mix(.3,.92,fr));'); };
  return m;
}
