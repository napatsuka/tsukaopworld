import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { G } from '../game';

/** The mapped area, in drawn coordinates (see warp.ts). */
export const MAP = { x0: -880, z0: -950, w: 2880, h: 1920 };
const TILE = 160, UP = 1500;
/** Photographs the finished city from above, tile by tile, at two in the afternoon. */
export async function photographCity(r: THREE.WebGLRenderer, ppm: number, step: (p: number) => Promise<void>) {
  const W = MAP.w * ppm, H = MAP.h * ppm, S = TILE * ppm, scene = G.scene, cam = new THREE.OrthographicCamera(-TILE / 2, TILE / 2, TILE / 2, -TILE / 2, UP - 420, UP + 40), tile = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, samples: 4 }), out = new THREE.WebGLRenderTarget(S, S, { depthBuffer: false }), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!;
  const grade = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: tile.texture }, e: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform float e; void main(){ vec3 c=texture2D(t,vec2(u.x,1.-u.y)).rgb*e; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2)); float l=dot(c,vec3(.3,.6,.1)); gl_FragColor=vec4(mix(vec3(l),c,1.12),1.); }' }));
  const hidden = scene.children.filter(o => o.visible && o !== G.city.group && !(o as THREE.Light).isLight && o !== G.sky.sun.target), span = G.sky.shadowSpan, size = G.sky.sun.shadow.mapSize.x, hour = G.sky.hour, den = G.sky.fog.density, f = new THREE.Vector3(), px = new Uint8Array(S * S * 4), jobs: [number, number][] = [];
  for (let z = MAP.z0; z < MAP.z0 + MAP.h; z += TILE) for (let x = MAP.x0; x < MAP.x0 + MAP.w; x += TILE) jobs.push([x, z]);
  G.sky.setShadow(ppm > 1 ? 2048 : 1024, 130); cam.up.set(0, 0, -1); let t0 = performance.now(), n = 0; const shot = () => { hidden.forEach(o => (o.visible = false)); G.sky.dome.visible = false; };
  for (const [x, z] of jobs) {
    shot(); G.sky.hour = 14; f.set(x + TILE / 2, 0, z + TILE / 2); G.sky.update(0, f, false, true); G.sky.dome.visible = false; G.sky.fog.density = 0; cam.position.set(f.x, UP, f.z); cam.lookAt(f); cam.updateMatrixWorld(); (grade.material as THREE.ShaderMaterial).uniforms.e.value = G.sky.exposure * .95;
    r.setRenderTarget(tile); r.clear(); r.render(scene, cam); r.setRenderTarget(out); grade.render(r); r.readRenderTargetPixels(out, 0, 0, S, S, px); c.putImageData(new ImageData(new Uint8ClampedArray(px), S, S), (x - MAP.x0) * ppm, (z - MAP.z0) * ppm); n++; if (performance.now() - t0 > 40) { r.setRenderTarget(null); await step(n / jobs.length); t0 = performance.now(); }
  }
  r.setRenderTarget(null); hidden.forEach(o => (o.visible = true)); G.sky.dome.visible = true; G.sky.hour = hour; G.sky.fog.density = den; G.sky.setShadow(size, span); tile.dispose(); out.dispose(); grade.dispose(); return cv;
}
