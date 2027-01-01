import * as THREE from 'three';
import { warp } from './warp';
import { U } from './materials';
import { C } from '../core/cheatState';
import { lerp, smooth, damp } from '../core/math';

interface Key { h: number; top: number; mid: number; hor: number; sun: number; si: number; amb: number; exp: number }
// Hand-tuned palette over the day. The sun rises inland and sets over the ocean.
const KEYS: Key[] = [
  { h: 0, top: 0x050a1c, mid: 0x0b1a35, hor: 0x1c2f4c, sun: 0x8fb0ff, si: .38, amb: .5, exp: 1.12 },
  { h: 5, top: 0x0a1330, mid: 0x1f3154, hor: 0x4b4a63, sun: 0x8fb0ff, si: .25, amb: .5, exp: 1.1 },
  { h: 6.4, top: 0x35608f, mid: 0x8fa9b8, hor: 0xf2b27c, sun: 0xffb27a, si: 1.6, amb: .7, exp: 1.02 },
  { h: 8.5, top: 0x2470b8, mid: 0x6fb2dc, hor: 0xd4e6e6, sun: 0xffeccf, si: 3.2, amb: .9, exp: .92 },
  { h: 13, top: 0x1c68b8, mid: 0x5cabdf, hor: 0xc9e4ec, sun: 0xfff6e6, si: 3.8, amb: 1, exp: .88 },
  { h: 16.5, top: 0x2a6bae, mid: 0x7db4d2, hor: 0xf0dfbd, sun: 0xffe0ae, si: 3.4, amb: .92, exp: .92 },
  { h: 18.2, top: 0x2f4f86, mid: 0xc98f86, hor: 0xffb05c, sun: 0xff9a4d, si: 2.6, amb: .75, exp: 1 },
  { h: 19.3, top: 0x1d2a5a, mid: 0x7a4f78, hor: 0xf07a4e, sun: 0xff7038, si: .9, amb: .6, exp: 1.08 },
  { h: 20.3, top: 0x0a1230, mid: 0x22264f, hor: 0x5a3d5c, sun: 0x8fb0ff, si: .3, amb: .5, exp: 1.12 },
  { h: 24, top: 0x050a1c, mid: 0x0b1a35, hor: 0x1c2f4c, sun: 0x8fb0ff, si: .38, amb: .5, exp: 1.12 },
];
/** Tiling 3D value noise for the clouds. */
function noise3() { const N = 32, d = new Uint8Array(N ** 3); let s = 7; for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s >>> 24; } const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; }
const A = new THREE.Color(), B = new THREE.Color();
const mix = (out: THREE.Color, a: number, b: number, t: number) => out.copy(A.set(a)).lerp(B.set(b), t);

export class Sky {
  hour = 16.8; exposure = 1; rain = 0; rainTarget = 0; flash = 0;
  sun = new THREE.DirectionalLight(0xffffff, 3);
  hemi = new THREE.HemisphereLight(0xffffff, 0x8a7a66, 1);
  sunDir = new THREE.Vector3(); fog = new THREE.FogExp2(0xffffff, .0011);
  dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private pmrem: THREE.PMREMGenerator; private envScene = new THREE.Scene(); private envRT?: THREE.WebGLRenderTarget; private envHour = -99; private envRain = 0;
  private nextWeather = 300; private lightning = 6;
  onThunder: () => void = () => {};

  constructor(private scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sd: { value: this.sunDir }, night: U.uNight, time: U.uTime, rain: { value: 0 }, disc: { value: 1 }, bake: { value: 0 }, t3: { value: noise3() }, eye: { value: new THREE.Vector3() }, vol: { value: 1 } },
      vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 top,mid,hor,sunC,sd; uniform float night,time,rain,disc,bake,vol; uniform highp sampler3D t3; uniform vec3 eye;
        float dn(vec3 p,float lod){ vec3 w=vec3(time*5.,0.,time*2.); vec3 q=(p+w)*.00006; float cover=mix(.585,.36,rain)-.2*(texture(t3,vec3(q.x*2.6,.37,q.z*2.6)).r-.5); float hh=clamp((p.y-900.)/950.,0.,1.); q=(p+w)*vec3(.0000335,.00005,.0000335); float f=texture(t3,q).r*.56+texture(t3,q*2.7+.31).r*.27+texture(t3,q*6.9+.12).r*.12; if(lod<.5) f+=texture(t3,q*17.+.7).r*.075; else f+=.037; float sh=smoothstep(0.,.12,hh)*(1.-smoothstep(.35,1.,hh)); return clamp((f-cover-(1.-sh)*.2)*7.,0.,1.); }
        float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.;a*=.5;}return s;}
        /** Points of many magnitudes with a faint tint; never smaller than a pixel so that they do not flicker. */
        vec3 stars(vec3 v){ vec2 q=v.xz/(1.+v.y)*2.; float w=max(length(dFdx(q)),length(dFdy(q))); vec3 o=vec3(0.); for(int k=0;k<2;k++){ float g=k==0?46.:120.; vec2 u=q*g, id=floor(u), f=fract(u); float r=h(id+float(k)*17.); if(r<(k==0?.9:.84)) continue; vec2 c0=vec2(h(id+3.1),h(id+7.7))*.7+.15; float e=length(f-c0)/g, mg=pow(h(id+11.3),k==0?7.:4.), sz=max(w*.75,.00042+.0005*mg); float tw=.8+.2*sin(time*(2.+r*5.)+r*90.); o+=mix(vec3(1.,.82,.62),vec3(.72,.84,1.),h(id+5.))*exp(-e*e/(sz*sz)*1.4)*(k==0?.10+1.5*mg:.05+.35*mg)*tw; } return o; }
        void main(){ vec3 v=normalize(d); float y=max(v.y,0.);
          vec3 c=mix(hor,mid,smoothstep(0.,.22,y)); c=mix(c,top,smoothstep(.12,.75,y));
          float s=max(dot(v,sd),0.); float day=1.-night;
          c+=sunC*(pow(s,6.)*.16+pow(s,60.)*.35)*(1.-rain*.8);
          c+=sunC*disc*smoothstep(night>.6?.99965:.9991,night>.6?.9998:.9995,s)*(night>.6?2.5:9.)*(1.-rain);
          if(v.y>.012&&vol>.5){ float a0=(900.-eye.y)/v.y, a1=min((1850.-eye.y)/v.y,a0+3000.); float st=(a1-a0)/40.; float jt=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); jt=.5+(jt-.5)*.6; float T=1., L=0., am=0.; vec3 o=vec3(eye.x,eye.y,eye.z); for(int i=0;i<40;i++){ vec3 p=o+v*(a0+(float(i)+jt)*st); float de=dn(p,0.); if(de>.01){ float sd1=dn(p+sd*120.,1.)+dn(p+sd*330.,1.)*1.6; float li=exp(-sd1*1.5)*.85+exp(-sd1*.35)*.24; float ab=1.-exp(-de*st*.0062); L+=T*ab*li; am+=T*ab*(.55+.45*clamp((p.y-900.)/700.,0.,1.)); T*=1.-ab; if(T<.03) break; } }
            float ph=.75+1.5*pow(s,8.); vec3 cc=sunC*L*ph*(night>.6?.12:.95)*(1.-rain*.8)+mix(mid,hor,.45)*am*mix(.62,.5,rain)*(night>.6?.55:1.); cc=mix(cc,vec3(.26,.29,.33)*(1.-T)*(day*.8+.12),rain*.6); float far=smoothstep(.012,.13,v.y); if(night>.05&&bake<.5) c+=stars(v)*night*T*smoothstep(.02,.35,v.y); float cir=smoothstep(.5,.85,fbm(vec2(v.x,v.z*2.6)/(v.y+.2)*1.3+time*.002))*.28*smoothstep(.05,.3,v.y); c=mix(c,hor*.6+sunC*.5*day+.05*day,cir*(1.-rain)); c=mix(c,c*T+cc,far); }
          else if(v.y>.0&&vol<.5){ vec2 q=v.xz/(v.y+.16); float cl=fbm(q*1.15+time*.006); float cov=mix(.5,.2,rain); float m=smoothstep(cov,cov+.32,cl)*smoothstep(.0,.16,v.y);
            float shade=fbm(q*1.15+sd.xz*.12+time*.006); vec3 lit=mix(hor*1.05+sunC*.25*day,mid*.85,smoothstep(.35,.8,shade)); lit=mix(lit,vec3(.26,.29,.33)*(day*.8+.12),rain*.85);
            c=mix(c,lit,m*mix(.8,.95,rain));
            if(night>.05&&bake<.5) c+=stars(v)*night*(1.-m)*smoothstep(.02,.35,v.y); }
          if(bake>.5){ float az=atan(v.x,v.z)*9.; float id=floor(az); float hh=.1+.5*pow(h(vec2(id,3.)),1.6); if(v.y<hh&&v.y>-.02&&fract(az)>.06){ vec3 wc=mix(vec3(.34,.3,.26),vec3(.2,.23,.26),h(vec2(id,9.)))*(hor*.7+sunC*.35*day); float wn=step(.4,fract(v.y*42.))*step(.35,fract(az*7.)); wc=mix(wc,mix(mid*.45,vec3(1.,.7,.4)*.9*step(.5,h(floor(vec2(az*7.,v.y*42.)))),night),wn*.8); c=mix(wc,c,.12); } else if(v.y<=0.) c=(hor*.35+sunC*.22*day)*vec3(.32,.31,.3); }
          gl_FragColor=vec4(c,1.); }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 20), mat); this.dome.frustumCulled = false; this.dome.renderOrder = -1;
    scene.add(this.dome, this.sun, this.sun.target, this.hemi); scene.fog = this.fog;
    this.sun.castShadow = true; this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = .06;
    const c = this.sun.shadow.camera; c.near = 1; c.far = 520;
    this.setShadow(2048, 95);
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }
  shadowSpan = 95;
  setShadow(size: number, span: number) {
    this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); (this.sun.shadow as any).map = null;
    const c = this.sun.shadow.camera; c.left = c.bottom = -span; c.right = c.top = span; c.updateProjectionMatrix(); this.shadowSpan = span;
  }
  get night() { return U.uNight.value; }

  weather(rain: 0 | 1) { this.rainTarget = rain; this.nextWeather = 420; }
  update(dt: number, focus: THREE.Vector3, advance = true, drawn = false) {
    if (advance && !C.clock) this.hour = (this.hour + dt / 60) % 24; // one in-game hour per real minute
    U.uTime.value += dt;
    (u0 => { u0.eye.value.set(focus.x, 20, focus.z); })(this.dome.material.uniforms); this.nextWeather -= dt;
    if (this.nextWeather < 0) { this.rainTarget = this.rainTarget > 0 ? 0 : 1; this.nextWeather = this.rainTarget ? 90 + Math.random() * 80 : 260 + Math.random() * 240; }
    this.rain = lerp(this.rain, this.rainTarget, damp(.12, dt)); U.uWet.value = lerp(U.uWet.value, this.rain > .3 ? 1 : 0, damp(.08, dt));
    const h = this.hour; let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = smooth(0, 1, (h - a.h) / (b.h - a.h)), u = this.dome.material.uniforms, r = this.rain;
    U.uNight.value = Math.max(1 - smooth(5.6, 6.8, h) + smooth(18.3, 19.7, h), r * .35); if (U.uNight.value > 1) U.uNight.value = 1;
    const isNight = h < 5.7 || h > 19.75;
    // Sun travels from -x to +x; the moon takes the opposite arc.
    const p = isNight ? ((h + 24 - 19.75) % 24) / 9.95 : (h - 5.7) / 14.05, el = Math.sin(p * Math.PI), az = -Math.cos(p * Math.PI);
    this.sunDir.set(az, Math.max(.05, el * .95), .42).normalize();
    mix(u.top.value, a.top, b.top, t); mix(u.mid.value, a.mid, b.mid, t); mix(u.hor.value, a.hor, b.hor, t); mix(u.sunC.value, a.sun, b.sun, t);
    const day = 1 - U.uNight.value; const grey = new THREE.Color(.42, .47, .52).multiplyScalar(.1 + .75 * (h > 6 && h < 19 ? 1 : 0.1));
    for (const k of ['top', 'mid', 'hor']) u[k].value.lerp(grey, r * .72);
    u.rain.value = r; void day;
    this.flash = Math.max(0, this.flash - dt * 4);
    if (r > .7) { this.lightning -= dt; if (this.lightning < 0) { this.lightning = 9 + Math.random() * 18; this.flash = 1; setTimeout(() => this.onThunder(), 600 + Math.random() * 1500); } }
    this.sun.color.copy(u.sunC.value); this.sun.intensity = lerp(a.si, b.si, t) * 1.2 * (1 - r * .75) + this.flash * 5;
    // Fade the key light where sun and moon swap so shadows never jump.
    this.sun.intensity *= smooth(0, .035, p) * (1 - smooth(.965, 1, p));
    this.hemi.color.copy(u.mid.value).lerp(new THREE.Color(1, .97, .92), .6); this.hemi.groundColor.copy(u.hor.value).multiplyScalar(.45); this.hemi.intensity = lerp(a.amb, b.amb, t) * .82 + this.flash;
    this.fog.color.copy(u.hor.value).lerp(u.mid.value, .35); this.fog.density = lerp(.00044, .0032, r);
    this.exposure = lerp(a.exp, b.exp, t) * 1.74; U.uSunDir.value.copy(this.sunDir); U.uSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * .5); U.uAmb.value.copy(this.hemi.color).multiplyScalar(.35 + lerp(a.amb, b.amb, t) * .75);
    // Follow the focus, snapped to shadow texels to stop shimmering.
    const step = this.shadowSpan * 2 / this.sun.shadow.mapSize.x * 8, [wx, wz] = drawn ? [focus.x, focus.z] : warp(focus.x, focus.z), fx = Math.round(wx / step) * step, fz = Math.round(wz / step) * step;
    this.sun.target.position.set(fx, 0, fz); this.sun.position.set(fx, 0, fz).addScaledVector(this.sunDir, 260);
    if (Math.abs(h - this.envHour) > .22 || Math.abs(r - this.envRain) > .2) this.bakeEnv();
  }
  private bakeEnv() {
    this.envHour = this.hour; this.envRain = this.rain;
    const u = this.dome.material.uniforms; u.disc.value = 0; u.bake.value = 1;
    this.scene.remove(this.dome); this.envScene.add(this.dome);
    const old = this.envRT; this.envRT = this.pmrem.fromScene(this.envScene, 0, .1, 2000);
    this.scene.environment = this.envRT.texture; this.scene.environmentIntensity = .68; old?.dispose();
    this.envScene.remove(this.dome); this.scene.add(this.dome); u.disc.value = 1; u.bake.value = 0;
  }
}
