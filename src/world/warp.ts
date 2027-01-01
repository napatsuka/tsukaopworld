import * as THREE from 'three';

/**
 * The city is simulated on a plain street grid, but drawn through a smooth, angle-preserving map of the plane. Streets sweep in long
 * curves on screen while driving, walking and shooting keep working in simple straight coordinates. Because angles are kept and heights
 * are scaled along, everything looks undistorted from close up.
 */
const MX = 200, L = 1000, R = 1450, T = 500, C0 = [Math.cos(-.16), Math.sin(-.16)];
const A: [number, number][] = [[.091, .01], [.438, -.061], [-.374, -.049], [.09, .105]]; // derivative: 1 + A0 u + A1 u^2 + ...

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n)), v2 = (a: number[], k = 1) => `vec2(${f(a[0] * k)},${f(a[1] * k)})`;
export const WARP_GLSL = /* glsl */`
#ifndef WARP_FN
#define WARP_FN
vec2 cM(vec2 a,vec2 b){ return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x); }
float wS(float r){ return r>${f(R)}?(${f(R)}+(r-${f(R)})/(1.+(r-${f(R)})/${f(T)}))/r:1.; }
vec2 wP(vec2 u){ return cM(cM(u,u),${v2(A[0], 1 / 2)}+cM(u,${v2(A[1], 1 / 3)}+cM(u,${v2(A[2], 1 / 4)}+cM(u,${v2(A[3], 1 / 5)})))); }
vec2 wU(vec2 p){ vec2 q=p-vec2(${f(MX)},0.); return q*wS(length(q))/${f(L)}; }
vec2 wD(vec2 p){ vec2 u=wU(p); return cM(${v2(C0)},vec2(1.,0.)+cM(u,${v2(A[0])}+cM(u,${v2(A[1])}+cM(u,${v2(A[2])}+cM(u,${v2(A[3])}))))); }
float wK(vec2 p){ return min(length(wD(p)),1.4)/(1.+max(0.,length(p-vec2(${f(MX)},0.))-${f(R)})/${f(T)}); }
vec3 warp(vec3 p){ vec2 q=cM(${v2(C0)},p.xz+${f(L)}*wP(wU(p.xz))); return vec3(q.x,p.y*wK(p.xz),q.y); }
/* Same as warp(p)-warp(c), but without cancelling large numbers, so nothing jitters up close. */
vec3 warpRel(vec3 p,vec3 c){ vec2 d=p.xz-c.xz, qp=p.xz-vec2(${f(MX)},0.), qc=c.xz-vec2(${f(MX)},0.); float sp=wS(length(qp)), sc=wS(length(qc)); vec2 u=qc*sc/${f(L)}, h=(d*sp+qc*(sp-sc))/${f(L)}, h2=cM(h,h);
  vec2 a0=${v2(A[0], 1 / 2)}, a1=${v2(A[1], 1 / 3)}, a2=${v2(A[2], 1 / 4)}, a3=${v2(A[3], 1 / 5)}, u2=cM(u,u), u3=cM(u2,u);
  vec2 k1=2.*cM(a0,u)+3.*cM(a1,u2)+4.*cM(a2,u3)+5.*cM(a3,cM(u2,u2)), k2=a0+3.*cM(a1,u)+6.*cM(a2,u2)+10.*cM(a3,u3), k3=a1+4.*cM(a2,u)+10.*cM(a3,u2), k4=a2+5.*cM(a3,u);
  vec2 g=cM(h,k1)+cM(h2,k2+cM(h,k3)+cM(h2,k4+cM(h,a3))); vec2 q=cM(${v2(C0)},d+${f(L)}*g); float lc=wK(c.xz), lp=wK(p.xz); return vec3(q.x,(p.y-c.y)*lp+c.y*(lp-lc),q.y); }
vec3 warpDir(vec3 n,vec2 at){ vec2 w=normalize(wD(at)); return vec3(cM(n.xz,w),n.y).xzy; }
#ifdef FLATSEA
#define warp(p) (p)
#define warpDir(n,at) (n)
#endif
#endif
`;
/** View-space position of a point given in city coordinates, for hand-written vertex shaders. */
export const VIEW_GLSL = '#include <common>\nvec4 viewPos(vec3 p){ return projectionMatrix[3][3]==1.?viewMatrix*vec4(warp(p),1.):vec4(mat3(viewMatrix)*warpRel(p,cameraPosition),1.); }\n';
type P2 = [number, number];
const mul = (a: P2, b: P2): P2 => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
function uOf(x: number, z: number): P2 { const q = x - MX, r = Math.hypot(q, z), t = r - R, s = (t > 0 ? (R + t / (1 + t / T)) / r : 1) / L; return [q * s, z * s]; }
/** City coordinates to drawn coordinates. */
export function warp(x: number, z: number): P2 { const u = uOf(x, z); let s: P2 = [0, 0]; for (let k = A.length - 1; k >= 0; k--) { s = mul(s, u); s[0] += A[k][0] / (k + 2); s[1] += A[k][1] / (k + 2); } s = mul(mul(u, u), s); return mul(C0 as P2, [x + L * s[0], z + L * s[1]]); }
/** Local turn and scale: `k` is the scale, `a` the angle added to a heading measured from +z towards +x. */
export function warpAt(x: number, z: number) { const u = uOf(x, z); let s: P2 = [0, 0]; for (let k = A.length - 1; k >= 0; k--) { s[0] += A[k][0]; s[1] += A[k][1]; s = mul(s, u); } s = mul(C0 as P2, [1 + s[0], s[1]]); return { k: Math.min(1.4, Math.hypot(s[0], s[1])) / (1 + Math.max(0, Math.hypot(x - MX, z) - R) / T), a: -Math.atan2(s[1], s[0]) }; }
/** Drawn coordinates back to city coordinates; a nearby guess makes it quicker. */
export function unwarp(X: number, Z: number, gx = X, gz = Z): P2 { let x = gx, z = gz; for (let i = 0; i < 14; i++) { const [fx, fz] = warp(x, z), ex = X - fx, ez = Z - fz; if (ex * ex + ez * ez < 1e-6) break; const w = warpAt(x, z), c = Math.cos(w.a) / w.k, s = Math.sin(w.a) / w.k; x += ex * c - ez * s; z += ex * s + ez * c; } return [x, z]; }

/** City points along a line that is straight on screen, `step` metres apart, starting at `o` in direction `d`. */
export function sightLine(o: THREE.Vector3, d: THREE.Vector3, range: number, step = 14) {
  const w = warpAt(o.x, o.z), [X, Z] = warp(o.x, o.z), c = Math.cos(w.a), s = Math.sin(w.a), dx = (d.x * c + d.z * s) * w.k, dz = (d.z * c - d.x * s) * w.k, Y = o.y * w.k, out = [o.clone()]; let x = o.x, z = o.z;
  for (let t = 0; t < range;) { t = Math.min(range, t + step); [x, z] = unwarp(X + dx * t, Z + dz * t, x + d.x * step, z + d.z * step); out.push(new THREE.Vector3(x, (Y + d.y * w.k * t) / warpAt(x, z).k, z)); } return out;
}

let done = false;
/** Teaches three's built-in shaders, culling and lights about the curved city. Call once before any material is compiled. */
export function installWarp(scene: THREE.Scene, main: THREE.Camera) {
  if (!done) {
    done = true; const C = THREE.ShaderChunk as Record<string, string>; C.common += WARP_GLSL;
    C.project_vertex = C.project_vertex.replace('mvPosition = modelViewMatrix * mvPosition;', `mvPosition = modelMatrix * mvPosition; vec3 simP = mvPosition.xyz;
      #ifdef FLATSEA
      mvPosition=viewMatrix*vec4(simP,1.);
      #else
      mvPosition=projectionMatrix[3][3]==1.?viewMatrix*vec4(warp(simP),1.):vec4(mat3(viewMatrix)*warpRel(simP,cameraPosition),1.);
      #endif
      #if defined(STANDARD) && !defined(FLAT_SHADED)
      transformedNormal=mat3(viewMatrix)*warpDir((vec4(transformedNormal,0.)*viewMatrix).xyz,simP.xz); vNormal=normalize(transformedNormal);
      #endif`);
    C.worldpos_vertex = C.worldpos_vertex.replace('worldPosition = modelMatrix * worldPosition;', 'worldPosition = modelMatrix * worldPosition; worldPosition.xyz = warp(worldPosition.xyz);');
    const S = new THREE.Sphere(); THREE.Frustum.prototype.intersectsObject = function (o: THREE.Object3D) { const m = o as THREE.InstancedMesh, g = m.geometry; if (m.boundingSphere !== undefined) { if (m.boundingSphere === null) m.computeBoundingSphere(); S.copy(m.boundingSphere!); } else { if (!g.boundingSphere) g.computeBoundingSphere(); S.copy(g.boundingSphere!); } S.applyMatrix4(o.matrixWorld); const w = warpAt(S.center.x, S.center.z), [X, Z] = warp(S.center.x, S.center.z); S.center.set(X, S.center.y * w.k, Z); S.radius *= w.k * (1.02 + S.radius * .0012); return this.intersectsSphere(S); };
  }
  const Q = new THREE.Matrix4(), V = new THREE.Vector3(), turn = (m: THREE.Matrix4) => { V.setFromMatrixPosition(m); const w = warpAt(V.x, V.z), [X, Z] = warp(V.x, V.z); m.setPosition(0, 0, 0).premultiply(Q.makeRotationY(w.a)).setPosition(X, V.y * w.k, Z); };
  scene.onBeforeRender = (_r, s, cam) => {
    s.traverseVisible(o => { const l = o as THREE.SpotLight; if (l.isLight && !(l as any).isHemisphereLight && !(l as any).isDirectionalLight) { turn(l.matrixWorld); if (l.target) turn(l.target.matrixWorld); } });
    if (cam === main) { const m = cam.matrixWorldInverse.copy(cam.matrixWorld); turn(m); m.invert(); }
  };
}
