import * as THREE from 'three';
import { TAU, clamp, lerp, smooth } from '../core/math';
import { Flinch, Foot, Motion, dutyOf, footAt, pelvis, ride, strideOf } from './gait';
import type { Rag } from '../systems/ragdoll';
import { NOISE, U, litRoom } from '../world/materials';
import type { Dye, People, Rig } from './people';
import { G } from '../game';
import { FORE, HOLD, MUZZLE, weaponGeo, weaponMat } from './weaponModels';
import { gearGeo, shieldMat } from './gear';

const B = { HIPS: 0, SPINE: 1, CHEST: 2, HEAD: 3, UL: 4, FL: 5, HL: 6, UR: 7, FR: 8, HR: 9, TL: 10, TR: 13 } as const;
/** Everyone baked by tools/people/casts.mjs, in the same order. */
export const CAST = { hero: 0, police: 1, salary: 2, boss: 3, student: 4, slim: 5, uncle: 6, worker: 7, grandpa: 8, gang: 9, office: 10, girl: 11, summer: 12, mother: 13, grandma: 14, runner: 15, manager: 16, policew: 17, casual: 18 } as const;
/** cast picks the person (body, face, hair, cut of the clothes); the rest are dyes. style: 0 plain, 1 border stripes, 2 check, 3 police vest. */
export interface Look { cast: number; tone: string; hair: string; top: string; bottom: string; shoe: string; hat: string; scale: number; style: number; outer?: string; acc?: string; /** 1 helmet and vest, 2 vest only, 3 with a shield. */ gear?: number }
export type Pose = 'move' | 'sit' | 'drive' | 'aim' | 'punch' | 'throw' | 'down' | 'cower' | 'swim' | 'air' | 'talk' | 'hands' | 'rise' | 'dive' | 'chute';
export interface HumanState { pos: THREE.Vector3; yaw: number; look: Look; pose: Pose; phase: number; speed: number; aimPitch: number; t: number; fall: number; gun: number; lean?: number; hidden?: boolean; base?: THREE.Matrix4; wheel?: [number, number]; id?: number; /** Way of travel relative to the body, for side steps. */ dir?: number; mo?: Motion; rag?: Rag; flinch?: Flinch; /** 0-1: how badly one leg drags; `lame` says which, 1 = right. */ limp?: number; lame?: number; /** 0-1, folded over a belly wound. */ hunch?: number; /** Holds this spot with a hand for a while. */ wound?: { zone: string; side: number; t: number }; /** Progress of getting up. */ rise?: number; /** Upward speed while in the air. */ vy?: number; /** 0-1, knees bent before a jump or after a landing. */ dip?: number }


const p = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const BLACK = ['#0b0908', '#0e0b0a', '#120d0b', '#0a0a0c'], BROWN = ['#23140d', '#2e1a10', '#3b2415', '#4a2f1c'], GREY = ['#6f6c69', '#8d8a86', '#4b4846'];
const DENIM = ['#1c2a42', '#253a58', '#15181f', '#3d5674', '#0f1218'], TEE = ['#e9e7e1', '#15171b', '#1d2b46', '#7d8a83', '#8c3530', '#c9b48e', '#4d5b4a', '#b7c4cf', '#d8a7a0', '#5b4a63', '#2f5a63', '#c98d3a'], SHIRT = ['#dfe5ec', '#aebfd4', '#e8e4da', '#c7a9ad', '#7f94ae', '#9fb3a4'], SUIT = ['#14161b', '#1a2233', '#2b2d31', '#23262e', '#3a3835'], COAT = ['#4a4c3a', '#1b2331', '#6a5a43', '#17181b', '#54382a', '#39424a'], SKIRT = ['#17181c', '#1d2536', '#4a4038', '#5c5f66', '#6d5a4a'];
const LEATHER = ['#0d0c0c', '#141111', '#3b2215', '#241812'], SNEAK = ['#d9d7d1', '#c9c7c2', '#1b1c1f', '#6f747a', '#8f2f2b', '#2a3b5c'];
const WEIGHT: [keyof typeof CAST, number][] = [['salary', 5], ['boss', 2.5], ['student', 3], ['slim', 3], ['uncle', 2.5], ['worker', 1], ['grandpa', 2], ['gang', .8], ['office', 3.5], ['girl', 3.5], ['summer', 2], ['mother', 3], ['grandma', 2], ['runner', 2], ['manager', 3], ['casual', 3]];
const SUM = WEIGHT.reduce((a, w) => a + w[1], 0);
export const lookOf = (cast: number): Look => {
  const c = Object.keys(CAST)[cast] as keyof typeof CAST, old = c === 'grandpa' || c === 'grandma', mid = c === 'boss' || c === 'uncle' || c === 'mother' || c === 'salary', suit = c === 'salary' || c === 'boss', tee = c === 'student' || c === 'uncle' || c === 'slim' || c === 'girl' || c === 'summer' || c === 'mother' || c === 'runner' || c === 'casual', dressy = c === 'office' || c === 'manager' || c === 'grandma', k = .9 + Math.random() * .16, w = Math.random() * .05;
  const l: Look = { cast, tone: '#' + new THREE.Color(Math.min(1, k), Math.min(1, k * (1 - w * .5)), k * (1 - w)).getHexString(), hair: old ? p(GREY) : c === 'boss' ? p([...BLACK, GREY[2]]) : Math.random() < (mid ? .12 : .38) ? p(BROWN) : p(BLACK), top: suit ? p(SUIT) : c === 'hero' || c === 'gang' ? p(COAT) : tee ? p(TEE) : p(SHIRT), bottom: dressy ? p(SKIRT) : c === 'worker' ? p(['#2d4668', '#3c4a3f', '#56606b']) : p(DENIM), shoe: suit || dressy || c === 'worker' || c === 'gang' ? p(LEATHER) : p(SNEAK), hat: c === 'worker' ? p(['#e9e6dc', '#d9a520', '#2f6aa8']) : '#141c2c', scale: .975 + Math.random() * .05, style: tee && Math.random() < .3 ? (Math.random() < .65 ? 1 : 2) : 0 };
  if (suit) l.bottom = l.top; if (c === 'hero') Object.assign(l, { ...HERO, tone: l.tone, scale: 1 }); return l;
};
/** People who joined with the crowd pack, by the place they belong to. */
export const GROUPS: Record<string, { cast: number; fem: boolean; dye: Dye }[]> = {};
const dyed = (g: { cast: number; fem: boolean; dye: Dye }, plain = false): Look => { const d = g.dye, one = (a?: string[], z = '#808080') => (!a ? z : plain || Math.random() < .5 ? a[0] : p(a)), k = d.top && Math.random() < .5 && !plain ? 1 : 0, set = (a?: string[]) => (a ? a[Math.min(k, a.length - 1)] : undefined), top = g.fem || !d.top ? one(d.top) : set(d.top)!; const outer = one(d.outer, top); return { cast: g.cast, tone: one(d.tone, '#fff'), hair: one(d.hair, '#120c0a'), top, bottom: d.bottom ? (d.outer && d.bottom.join() === d.outer.join() ? outer : one(d.bottom)) : top, shoe: one(d.shoe), hat: one(d.hat, '#101012'), outer, acc: one(d.acc ?? d.hat, '#1a1614'), scale: plain ? 1 : .985 + Math.random() * .03, style: 0 }; };
/** Colours for one of the crowd; `plain` gives the first choice of every list. */
export const crowdLook = (group: string, i?: number, plain = false): Look | null => { const l = GROUPS[group]; if (!l?.length) return null; const r = dyed(l[i ?? Math.floor(Math.random() * l.length)], plain); return r; };
export const randomLook = (fem?: boolean): Look => { if (GROUPS.fashion && Math.random() < .72) { const l = [...GROUPS.fashion, ...GROUPS.street, ...GROUPS.street].filter(g => fem === undefined || g.fem === fem); if (l.length) { return dyed(p(l)); } } for (;;) { let r = Math.random() * SUM; for (const [n, w] of WEIGHT) if ((r -= w) < 0) { if (fem !== undefined && fem !== CAST[n] >= 10) break; return lookOf(CAST[n]); } } };
const cop = (cast: number): Look => ({ ...lookOf(cast), top: '#7f9dc0', bottom: '#141c2c', shoe: '#0a0a0b', hat: '#141c2c', hair: BLACK[0], style: 3 });
export const swatLook = (shield = false): Look => ({ ...cop(CAST.slim), hair: '#0b0a0a', top: '#1b1f24', bottom: '#15181b', shoe: '#0a0a0b', hat: '#101214', style: 0, gear: shield ? 3 : 1 });
export const COP: Look = cop(CAST.police), copLook = () => cop(Math.random() < .25 ? CAST.policew : CAST.police);
export const thugLook = (): Look => { const s = GROUPS.street?.filter(g => !g.fem); if (s && Math.random() < .65) return dyed(p(s)); const c = p([CAST.gang, CAST.gang, CAST.boss, CAST.slim]), l = lookOf(c); return c === CAST.boss ? { ...l, top: '#0f1013', bottom: '#0f1013' } : { ...l, top: p(['#17181b', '#2a1015', '#1d2025']), bottom: '#101216', style: 0 }; };
export const HERO: Look = { cast: CAST.hero, tone: '#fff6ef', hair: '#241710', top: '#978d80', bottom: '#14151a', shoe: '#cbc4b6', hat: '#e6e4de', scale: 1, style: 4 };

const ROWS = 160, COLS = 74, C = new THREE.Color(), NB = 22;
const VERT = /* glsl */`
  uniform sampler2D tB; uniform vec3 uScale; attribute vec2 aUv; attribute vec4 aB, aW, aT, aK, aM; attribute float aI; varying vec2 vU; varying vec3 vP; varying vec2 vM; flat varying vec4 vT; flat varying int vI; vec3 hP,hN;
  mat3x4 bm(float f,int r){ int b=int(f+.5)*3; return mat3x4(texelFetch(tB,ivec2(b,r),0),texelFetch(tB,ivec2(b+1,r),0),texelFetch(tB,ivec2(b+2,r),0)); }
  void human(vec3 p,vec3 n){ int r=int(aI+.5); vI=r; vT=aT; vU=aUv; vM=vec2(aK.w,aM.w); p*=uScale.x; vP=p; p+=aK.xyz*uScale.y*texelFetch(tB,ivec2(66,r),0).a+aM.xyz*uScale.z*texelFetch(tB,ivec2(67,r),0).a; if(texelFetch(tB,ivec2(68,r),0).a>2.5&&aT.x>.5&&aT.x<1.5&&abs(p.x)<.215) p+=n*.012;
    mat3x4 M=bm(aB.x,r)*aW.x+bm(aB.y,r)*aW.y; if(aW.z+aW.w>.0001) M+=bm(aB.z,r)*aW.z+bm(aB.w,r)*aW.w; hP=vec4(p,1.)*M; hN=normalize(vec4(n,0.)*M); }
`;
const DECL = /* glsl */`
  uniform sampler2D tB; uniform highp sampler2DArray tA, tN; varying vec2 vU; varying vec3 vP; varying vec2 vM; flat varying vec4 vT; flat varying int vI; float hH,gR,gM,gSkin,gHair; vec3 gT; vec3 gW; float gCloth, gAniso;
  vec4 par(int c){ return texelFetch(tB,ivec2(66+c,vI),0); }
  /** Fabrics drawn in the garment's own space. id: surface code from tools/people/crowd.mjs, k: dye, q: flat position in metres, n0: rest normal. */
  void cloth(int id, vec3 k, vec3 skin, vec2 q, vec3 n0, float fp, float fz, inout vec3 col){
    float near=1.-smoothstep(.25,.7,fp*170.), mid=1.-smoothstep(.25,.7,fp*45.), L=dot(col,vec3(.3,.6,.1))/max(.001,dot(k,vec3(.3,.6,.1)));
    if(id==1){ gCloth=0.; float g=vn(q*420.)*.5+vn(q*900.)*.5, cr=abs(vn(q*vec2(95.,150.)+vn(q*40.)*2.)-.5); col=k*mix(1.,L,.7)*(.85+.4*vn(q*22.)); col+=.006*smoothstep(.08,.0,cr)*near; gR=.36+.14*vn(q*30.)+.08*(1.-near); hH+=(g*.00022*near-smoothstep(.12,.0,cr)*.00025*near)*fz; hH+=(vn(vP.xy*vec2(22.,9.)+vP.z*12.)-.5)*.004*mid; }
    else if(id==2){ gCloth=0.; gM=.85; float cr=vn(q*vec2(34.,52.)+vn(q*14.)*2.5); col=k*1.25*mix(1.,L,.5); gR=.30+.12*cr; hH+=(cr-.5)*.0016*mid+(vn(q*800.)-.5)*.0001*near; }
    else if(id==3){ float a=vn(q*15.)+vn(q*31.)*.5, b=vn(q*17.+9.)+vn(q*36.+3.)*.5; vec3 c=k; if(a>.92) c=k*.32; else if(b>.95) c=k*1.75; else if(a<.52) c=k*.62; col=c*L; }
    else if(id==4||id==22){ vec2 p=q*(id==4?11.:15.), f=abs(fract(p)-.5); vec2 w=smoothstep(.27,.25,f), t=smoothstep(.035,.02,abs(f-.42)); float tw=mix(.5,step(.5,fract((q.x+q.y)*330.)),near); col=k*L*mix(1.,.42,mix(w.x,w.y,tw)*.7+w.x*w.y*.3); col=mix(col,vec3(.62,.64,.55)*L,max(t.x,t.y)*(id==4?.35:.55)); }
    else if(id==5){ vec2 w=step(.5,fract(q*56.)); float m=(w.x+w.y)*.5; m=mix(.5,m,1.-smoothstep(.3,.9,fp*56.)); col=mix(vec3(.78,.74,.68),k,m)*L; }
    else if(id==6){ float s=smoothstep(-.05,.05,abs(fract(q.y*38.)-.5)-.33); s=mix(.34,s,1.-smoothstep(.4,1.,fp*38.)); col=mix(k,vec3(.80,.80,.78),s)*L; }
    else if(id==7){ vec2 c=floor(q*13.); float h=h21(c); vec2 f=fract(q*13.)-.5-(vec2(h,h21(c+5.))-.5)*.35; float a=atan(f.y,f.x)+h*6.28, r=length(f), leaf=smoothstep(.02,-.02,r-.40*pow(abs(cos(a*3.5)),.7)*(.75+.25*cos(a)))*step(.06,r); float vein=smoothstep(.0,.05,abs(sin(a*3.5))*r); col=mix(k*(.85+.3*vn(q*20.)),mix(vec3(.72,.66,.44),vec3(.82,.78,.62),h)*mix(.75,1.,vein),leaf*step(.22,h))*L; }
    else if(id==8){ float s=smoothstep(.09,.04,abs(fract(q.x*62.)-.5)); s*=1.-smoothstep(.3,.9,fp*62.); col+=vec3(.10,.10,.11)*s*step(L,2.2); }
    else if(id==9){ float s=abs(fract(q.x*165.)-.5)*2.; col=k*L*mix(.86,mix(.62,1.08,s),near); hH+=s*.0007*near*fz; }
    else if(id==10){ vec2 g=q*150.; g.x+=.5*mod(floor(g.y),2.); vec2 f=fract(g)-.5; float d=length(f*vec2(1.,1.15)); col=k*L*mix(.88,mix(1.12,.55,smoothstep(.28,.5,d)),mid); hH+=-d*.0022*mid*fz; }
    else if(id==11){ vec2 c=floor(q*24.); float h=h21(c), h2=h21(c+3.); vec2 f=fract(q*24.)-.5-(vec2(h,h2)-.5)*.4; float a=atan(f.y,f.x)+h*6., r=length(f), pe=smoothstep(.03,-.03,r-.27*(.62+.38*cos(a*5.))), on=step(.45,h2)*(1.-smoothstep(.5,1.4,fp*24.)); col=mix(k*L,vec3(.86,.83,.76)*L,pe*on); col=mix(col,vec3(.72,.42,.10)*L,smoothstep(.075,.05,r)*on); }
    else if(id==12){ float s=sin(q.y*560.+vn(q*vec2(60.,16.))*5.); col=k*L*mix(.9,.84+.2*s,near); hH+=(s*.0005+vn(q*vec2(170.,60.))*.0012)*near*fz; }
    else if(id==13||id==14){ float wash=smoothstep(.35,.75,vn(q*vec2(9.,3.5)+3.)*.6+n0.z*.35+.1), tw=mix(.5,fract((q.x+q.y*.6)*620.),1.-smoothstep(.2,.5,fp*620.)); col=mix(k*.8,k*1.45+.012,wash)*mix(1.,L,.85)*(.9+.2*tw)*(.92+.16*vn(q*220.)); if(id==14&&n0.z>.2){ vec2 c=vec2(abs(q.x)-.155,q.y-.50); float r=length(c*vec2(1.,1.25))+(vn(q*60.)-.5)*.05, r2=length(vec2(q.x-.13,q.y-.70)*vec2(1.,1.9))+(vn(q*70.)-.5)*.04; r=min(r,r2+.015); float ho=smoothstep(.066,.058,r), th=smoothstep(.45,.6,vn(vec2(q.x*26.,q.y*330.))); col=mix(col,vec3(.6,.62,.64),smoothstep(.085,.066,r)*.6); col=mix(col,mix(skin*.85,vec3(.66,.68,.70),th*.75),ho); hH-=ho*(1.-th)*.002; } }
    else if(id==15){ gCloth=0.; col=k*1.1; gR=.42; hH+=(vn(q*vec2(60.,26.))-.5)*.0026*mid; }
    else if(id==16){ float s=step(.55,abs(n0.x)); float d=min(abs(vP.z+.012),abs(vP.z-.018)); col=mix(k*L,vec3(.78),s*smoothstep(.0065,.005,d)); gR=.7; }
    else if(id==17){ col=mix(skin,k,.72); gR=.6; }
    else if(id==18){ float a=vn(q*7.)*.6+vn(q*19.)*.4; col=mix(col,vec3(.13,.09,.055),smoothstep(.42,.75,a)*.55); col*=.85+.25*vn(q*60.); }
    else if(id==19){ float f=vn(q*310.)*.5+vn(q*vec2(120.,420.))*.5; col*=mix(1.,.8+.4*f,near); hH+=f*.0004*near*fz; gR=.95; }
    else if(id==20){ vec2 r=mat2(.7071,.7071,-.7071,.7071)*q*62.; vec2 f=abs(fract(r)-.5); float ln=smoothstep(.36,.42,max(f.x,f.y)); ln=mix(.42,ln,1.-smoothstep(.3,.9,fp*62.)); col=mix(skin,k,ln); }
    else if(id==21){ float y=vP.y-1.255; float lo=smoothstep(.001,-.001,y); col=mix(col,mix(col*2.6+.03,vec3(.62),step(dot(k,vec3(.33)),.02)),lo*step(-.062-.25*step(.02,dot(k,vec3(.33))),y)); gR=.62; hH+=(vn(q*vec2(40.,18.))-.5)*.0016*mid; }
    else if(id==23){ vec2 g=vec2(q.x*150.,q.y*110.); float v=abs(fract(g.y+abs(fract(g.x)-.5))-.5)*2.; col=k*L*mix(.88,.68+.42*v,near)*(.9+.2*vn(q*130.)); hH+=v*.0008*near*fz; gR=.95; }
    else if(id==24){ gR=.52; hH+=(vn(q*vec2(26.,40.))-.5)*.0009*mid; }
  }
`;
const FRAG = /* glsl */`
  int part=int(vT.x+.5); vec3 col=vec3(.5); float al=1.; vec4 t=vec4(1.); vec2 du=dFdx(vU), dv=dFdy(vU); hH=0.; gM=0.; gSkin=0.; gHair=0.; gT=vec3(0.,1.,0.); int pat=int(vT.w+.5); vec3 px=dFdx(vP), py=dFdy(vP), n0=cross(px,py); n0/=max(1e-9,length(n0)); if(!gl_FrontFacing) n0=-n0; if(vT.y<250.) t=textureGrad(tA,vec3(vU,vT.y),du,dv); else if(part!=4) t=vec4(vec3(.4),1.); float fz=1.-smoothstep(1.5,7.,vViewPosition.z); vec3 seed=par(5).aaa; hH=0.; gR=.6; gW=vec3(0.); gCloth=0.; gAniso=0.; vec3 Nv=normalize(vNormal), Vv=normalize(vViewPosition);
  if(part==0){ gSkin=1.; col=t.rgb*par(0).rgb; float lum=dot(col,vec3(.3,.6,.1)); col=mix(vec3(lum),col,.80)*1.28; float fu=max(length(du),length(dv)), p1=1.-smoothstep(.2,.55,fu*620.), p2=1.-smoothstep(.2,.55,fu*1500.), po=.5+(vn(vU*620.)-.5)*.6*p1+(vn(vU*1500.)-.5)*.4*p2; hH+=po*.00016*fz; col*=1.+(po-.5)*.07*fz; float oil=smoothstep(.12,.0,abs(vP.x))*step(1.35,vP.y); gR=mix(.56,.44,oil)+(.5-po)*.12*fz;
    if(vM.x>.02){ float hn=vn(vU*vec2(1500.,620.))*.6+vn(vU*vec2(420.,900.)+7.)*.4, f=smoothstep(.30,.95,vM.x+(hn-.5)*.75*fz+.05); col=mix(col,par(4).rgb*.8+.004,f*.86); hH+=hn*f*.0006*fz; gR=mix(gR,.7,f); }
    if(vM.x<-.02){ float l=smoothstep(.05,.7,-vM.x); col=mix(col,vec3(.50,.17,.15)*(.80+lum*.45),l*.66); gR=mix(gR,.33,l); }
    if(pat==1&&abs(vP.x)>.20&&vP.y>1.0&&vP.y<1.60){ vec2 q=vec2(vP.x+vP.z*.7,vP.y-vP.z*.4); float a=vn(q*30.)+vn(q*64.)*.5, b=vn(q*42.+8.), ln=max(smoothstep(.07,.02,abs(a-.75)),smoothstep(.62,.72,b)*.75)*smoothstep(.35,.5,vn(q*9.+2.)); col=mix(col,vec3(.022,.028,.034),ln*.72); }
    gW=col*vec3(1.,.28,.16)*pow(1.-max(0.,dot(Nv,Vv)),2.5)*.10*uAmb; }
  else if(part==1||part==2||part==8||part>=16){ gCloth=1.; gR=.88; if(part==8) col=t.rgb; else { vec4 k=par(part>=16?part-10:part); if(part==1&&int(par(2).a+.5)==4) t.rgb=vec3(mix(.4,t.g,.38)); col=k.rgb*t.rgb/.4; int st=int(par(2).a+.5);
      if(part==1&&st==1){ float s=smoothstep(.0,.0015,abs(fract(vP.y*19.)-.5)/19.-.013); col*=mix(1.,.0,0.); col=mix(vec3(.62,.61,.58)*t.rgb/.4,col,s); }
      else if(st==4){ if(part==2) col=k.rgb*mix(vec3(1.),t.rgb/.4,.35); else { float f=vn(vP.xy*vec2(34.,7.)+vP.z*20.)*.6+vn(vP.xy*vec2(150.,40.)+vP.z*90.)*.4; col*=mix(vec3(.80,.82,.86),vec3(1.2,1.12,1.0),f); hH+=(vn(vP.xy*vec2(420.,420.)+vP.z*300.)-.5)*.0005*fz*(1.-smoothstep(.2,.6,max(length(dFdx(vP)),length(dFdy(vP)))*420.)); } }
      else if(part==1&&st==2){ vec2 q=abs(fract(vP.xy*15.)-.5); col*=mix(1.,.55,step(.27,q.x)*.6+step(.27,q.y)*.6); }
      else if(part==1&&st==3&&abs(vP.x)<.2){ float hem=smoothstep(.0,.002,vP.y-1.)*smoothstep(.0,.004,.196-abs(vP.x)); vec3 vest=vec3(.012,.018,.035)*(t.rgb/.4*.4+.6); vec2 q=vec2(.5-vP.x*sign(vP.z)*-1.*2.6,.5+(1.29-vP.y)*3.4); float dc=0.; if(vP.z<0.) dc=textureLod(tA,vec3(q.x,q.y,19.),clamp(log2(max(length(dFdx(vP)),length(dFdy(vP)))*2.6*1024.),0.,8.)).a*step(abs(q.x-.5),.49)*step(abs(q.y-.5),.49); vest=mix(vest,vec3(.75),dc); if(vP.z>0.){ float pk=smoothstep(.002,.0,abs(max(abs(abs(vP.x)-.085)-.045,abs(vP.y-1.21)-.05))); vest*=1.-.5*pk; hH-=pk*.002; float zip=smoothstep(.003,.001,abs(vP.x)); vest=mix(vest,vec3(.1),zip); } col=mix(col,vest,hem); hH+=hem*.006; } }
    float fp=max(length(px),length(py)); vec2 fq=abs(n0.x)>max(abs(n0.z),.45)?vP.zy:abs(n0.y)>.85?vP.xz:vP.xy; if(pat>0) cloth(pat,par(part>=16?part-10:part==8?1:part).rgb,par(0).rgb*vec3(.62,.40,.29),fq,n0,fp,fz,col); if(vT.z>250.&&pat!=1&&pat!=2){ float w=1.-smoothstep(.2,.6,fp*30.); hH+=(vn(vP.xy*vec2(26.,9.)+vP.z*13.)*.0030+vn(vP.xy*vec2(9.,30.)+vP.z*21.)*.0018)*w*(vT.y>250.&&pat!=24&&pat!=9&&pat!=12&&pat!=10?1.:.25); } hH+=(vn(vP.xy*vec2(900.,900.)+vP.z*700.)-.5)*.00009*fz*fz*(1.-smoothstep(.2,.6,fp*900.)); }
  else if(part==3){ col=par(3).rgb*t.rgb/(vT.y<250.?.35:.4); gR=mix(.62,.34,step(dot(par(3).rgb,vec3(.33)),.06)); }
  else if(part==4){ float g=t.r/.3; col=par(4).rgb*clamp(mix(1.,g,1.35),.12,3.); al=t.a; gR=.56; gAniso=1.; gHair=1.; col+=par(4).rgb*.25*max(0.,g-1.); }
  else if(part==5){ t=textureGrad(tA,vec3(vec2(.25)+(vU-.25)*1.16,vT.y),du,dv); col=t.rgb*vec3(.86,.84,.83); float ir=step(col.g*1.6,col.r); col=mix(col,vec3(col.r*.62,col.g*.72,col.b*.75)+.006,ir); col*=mix(.45,1.,smoothstep(.0,.35,dot(Nv,Vv))); gR=.05; }
  else if(part==6){ al=min(1.,t.a*1.05); col=mix(par(0).rgb*vec3(.16,.09,.06),par(4).rgb,.55); gR=.8; }
  else if(part==7){ al=t.a*.66; col=vec3(.012,.009,.008); gR=.7; }
  else if(part==9){ col=vec3(.10,.02,.018); gR=.4; }
  else if(part==10){ if(par(1).a<.12) discard; col=vec3(.62,.57,.5); gR=.25; }
  else if(part==11){ col=vec3(.012); gR=.16; }
  else if(part==12){ col=par(5).rgb; gR=dot(par(5).rgb,vec3(.33))>.1?.3:.85; if(gR>.5) hH+=vn(vP.xz*700.+vP.y*500.)*.0003*fz; }
  else if(part==14){ gCloth=1.; gR=.9; col=par(pat>0||vT.y>250.?5:5).rgb*mix(vec3(1.),t.rgb/.4,.8); hH+=(vn(vP.xy*vec2(1100.,1100.))-.5)*.00005*fz*fz*(1.-smoothstep(.2,.6,max(length(dFdx(vP)),length(dFdy(vP)))*1100.)); }
  else if(part==15){ col=vec3(.62,.63,.65); gR=.22; }
  else { col=vec3(.75,.52,.16); gR=.3; }
  if(vT.y<250.&&(part==4||part==6||part==7)){ vec2 q=max(abs(du),abs(dv))*float(textureSize(tA,0).x); al*=1.+max(0.,log2(max(q.x,q.y)))*.3; }
  diffuseColor=vec4(col,al);
`;
const NORM = /* glsl */`
  if(vT.z<250.){ vec3 n=texture(tN,vec3(vU,vT.z)).xyz*2.-1.; if(int(vT.x+.5)==1&&int(par(2).a+.5)==4) n.xy*=.45; vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition); vec2 s0=dFdx(vec2(vU.x,1.-vU.y)), s1=dFdy(vec2(vU.x,1.-vU.y)); vec3 q1p=cross(q1,normal), q0p=cross(normal,q0), T=q1p*s0.x+q0p*s1.x, Bt=q1p*s0.y+q0p*s1.y; float d=max(dot(T,T),dot(Bt,Bt)), sc=d==0.?0.:inversesqrt(d); normal=normalize(T*(n.x*1.3*sc)+Bt*(n.y*1.3*sc)+normal*max(n.z,.2)); }
  normal=bumpN(normal,-vViewPosition,hH);
  if(part==4){ vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition); vec3 Tn=q1*dFdx(vU.y)*0.+q1*dFdx(vU.x)-q0*dFdy(vU.x); float l=length(Tn); if(l>1e-9) gT=Tn/l; gT=normalize(gT-normal*dot(gT,normal)); }
  if(gAniso>.5){ float g=texture(tA,vec3(vU,vT.y)).r; normal=normalize(normal+vec3(0.,(g-.3)*1.6,0.)); }
`;
/** Light bleeds red through skin at the shadow edge; hair glints along its strands. */
const LIGHTS = THREE.ShaderChunk.lights_physical_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
  if(gHair>.5){ vec3 l=directLight.direction, h=normalize(l+geometryViewDir); float tl=dot(gT,l), w=saturate(dot(geometryNormal,l)*.65+.35), a=dot(normalize(gT+geometryNormal*.07),h), b=dot(normalize(gT-geometryNormal*.12),h), s1=pow(max(0.,1.-a*a),70.), s2=pow(max(0.,1.-b*b),11.); reflectedLight.directDiffuse+=directLight.color*w*sqrt(max(0.,1.-tl*tl))*BRDF_Lambert(material.diffuseContribution)*1.25; reflectedLight.directSpecular+=directLight.color*w*(s1*.022+s2*material.diffuseContribution*.42); return; }`).replace('vec3 irradiance = dotNL * directLight.color;', 'vec3 irradiance = (gSkin>.5?saturate((vec3(dot(geometryNormal,directLight.direction))+vec3(.17,.07,.04))/vec3(1.17,1.07,1.04)):vec3(dotNL)) * directLight.color * (gSkin>.5?.86:1.);').replace('reflectedLight.directSpecular += irradiance * specularBRDF', 'reflectedLight.directSpecular += dotNL * directLight.color * specularBRDF');
const PAR = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14], QA = new THREE.Quaternion(), FT: Foot[] = [{ x: 0, y: 0, a: 0, load: 0 }, { x: 0, y: 0, a: 0, load: 0 }];
type M4 = THREE.Matrix4; const m4 = () => new THREE.Matrix4(), T1 = m4(), T2 = m4(), E = new THREE.Euler(), v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tr = (x: number, y: number, z: number) => T1.makeTranslation(x, y, z), rot = (x: number, y = 0, z = 0) => T2.makeRotationFromEuler(E.set(x, y, z));
interface Batch { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; row: THREE.InstancedBufferAttribute; n: number }

export class Humans {
  private data = new Float32Array(ROWS * COLS * 4); private tex = new THREE.DataTexture(this.data, COLS, ROWS, THREE.RGBAFormat, THREE.FloatType); private n = 0; private body: Batch[][] = []; private gear: THREE.InstancedMesh[] = []; private ge = [0, 0, 0, 0]; private guns: THREE.InstancedMesh[] = []; private gn: number[] = [];
  private bone: M4[] = Array.from({ length: 16 }, m4); private skin: M4[] = Array.from({ length: NB }, m4); private root = m4(); private W = m4(); muzzle = v3();
  constructor(scene: THREE.Scene, private ppl: People) {
    const u = { tB: { value: this.tex }, tA: { value: ppl.albedo }, tN: { value: ppl.normal }, uScale: { value: v3(...ppl.scale) } }, mat = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, alphaTest: .4, alphaToCoverage: true }); mat.customProgramCacheKey = () => 'people2';
    const vs = (s: { vertexShader: string; uniforms: any }) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <begin_vertex>', 'vec3 transformed=hP;'); };
    mat.onBeforeCompile = s => { vs(s); Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <shadowmap_vertex>', 'worldPosition.xyz+=normalize(hN)*.025+uSunDir*.045;\n#include <shadowmap_vertex>').replace('attribute vec2 aUv;', 'uniform vec3 uSunDir; attribute vec2 aUv;').replace('#include <beginnormal_vertex>', 'human(position,normal); vec3 objectNormal=hN;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE + DECL).replace('#include <color_fragment>', FRAG).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gM;').replace('#include <lights_physical_pars_fragment>', LIGHTS).replace('#include <aomap_fragment>', 'float hAO=clamp(vM.y,0.,1.); hAO=mix(gSkin>.5?.42:.22,1.,hAO); if(vT.x>4.5&&vT.x<7.5||vT.x>8.5&&vT.x<10.5) hAO=mix(.7,1.,hAO); reflectedLight.indirectDiffuse*=gSkin>.5?pow(vec3(hAO),vec3(.84,1.,1.06)):vec3(hAO); reflectedLight.indirectSpecular*=hAO*hAO; reflectedLight.directDiffuse*=mix(.72,1.,hAO); reflectedLight.directSpecular*=mix(.3,1.,hAO);').replace('#include <normal_fragment_maps>', NORM).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gW*(1.-uIndoor*.7);'); litRoom(s); };
    const dep = new THREE.MeshDepthMaterial(); dep.customProgramCacheKey = () => 'peopled'; dep.onBeforeCompile = s => { vs(s); s.vertexShader = s.vertexShader.replace('vec3 transformed=hP;', 'human(position,vec3(0.,1.,0.)); vec3 transformed=hP;'); };
    const mk = (g: THREE.BufferGeometry): Batch => { const geo = new THREE.InstancedBufferGeometry(); geo.index = g.index; for (const k of Object.keys(g.attributes)) geo.setAttribute(k, g.attributes[k]); const row = new THREE.InstancedBufferAttribute(new Float32Array(ROWS), 1); geo.setAttribute('aI', row); geo.instanceCount = 0; const mesh = new THREE.Mesh(geo, mat); mesh.customDepthMaterial = dep; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false; scene.add(mesh); return { mesh, geo, row, n: 0 }; };
    this.mk = mk; this.body = ppl.rigs.map(r => r.geos.map(mk)); this.body[0][0].mesh.visible = true;
    for (let k = 1; k < HOLD.length; k++) { const m = new THREE.InstancedMesh(weaponGeo(k), weaponMat, k < 3 ? 80 : 6); m.frustumCulled = false; m.castShadow = true; m.count = 0; scene.add(m); this.guns[k] = m; }
    this.gear = [0, 1, 2, 3].map(k => { const m = new THREE.InstancedMesh(gearGeo(k, ppl.rigs[CAST.slim]), k === 2 ? shieldMat : weaponMat, k === 3 ? 80 : 40); m.frustumCulled = false; m.castShadow = k !== 2; m.receiveShadow = true; m.count = 0; if (k === 2) m.renderOrder = 4; scene.add(m); return m; });
  }
  private mk!: (g: THREE.BufferGeometry) => Batch;
  /** Adds people who arrive after the start. */
  join(rigs: Rig[]) { this.ppl.rigs.push(...rigs); for (const r of rigs) { this.body.push(r.geos.map(this.mk)); if (r.group) (GROUPS[r.group] ??= []).push({ cast: this.body.length - 1, fem: r.fem, dye: r.dye! }); } }
  private each(f: (b: Batch) => void) { for (const c of this.body) for (const b of c) f(b); }
  begin() { this.n = 0; this.ge.fill(0); this.gn = Array(HOLD.length).fill(0); this.each(b => (b.n = 0)); }
  end() { this.tex.needsUpdate = true; this.each(b => { b.geo.instanceCount = b.n; b.mesh.visible = b.n > 0; if (b.n) b.row.needsUpdate = true; }); for (let k = 1; k < HOLD.length; k++) { this.guns[k].visible = this.gn[k] > 0; this.guns[k].count = this.gn[k]; this.guns[k].instanceMatrix.needsUpdate = true; } this.gear.forEach((m, k) => { m.visible = this.ge[k] > 0; m.count = this.ge[k]; m.instanceMatrix.needsUpdate = true; }); }
  private put(b: Batch, r: number) { b.row.setX(b.n++, r); }
  /** Two-bone IK in root space. The wrist frame is given by `hand`. */
  private ik(rg: Rig, sx: number, hand: M4, pole: THREE.Vector3) {
    const b = sx > 0 ? B.UL : B.UR, S = rg.sh[sx > 0 ? 0 : 1].clone().sub(rg.chest).applyMatrix4(this.bone[B.CHEST]), Tg = v3().setFromMatrixPosition(hand), D = Tg.clone().sub(S), L = rg.arm + rg.fore; let d = D.length(); if (d > L * .995) { D.multiplyScalar(L * .995 / d); d = L * .995; Tg.copy(S).add(D); hand.setPosition(Tg); }
    const dir = D.clone().divideScalar(d), a = (rg.arm ** 2 - rg.fore ** 2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, rg.arm ** 2 - a * a)), pl = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize(), El = S.clone().addScaledVector(dir, a).addScaledVector(pl, h);
    const u = El.clone().sub(S).normalize(), f = Tg.clone().sub(El).normalize(), x = v3().crossVectors(f, u); if (x.lengthSq() < 1e-6) x.set(1, 0, 0); x.normalize(); const set = (m: M4, d2: THREE.Vector3, o: THREE.Vector3) => { const y = d2.clone().negate(), z = v3().crossVectors(x, y); m.makeBasis(x, y, z).setPosition(o); };
    set(this.bone[b], u, S); set(this.bone[b + 1], f, El); this.bone[b + 2].copy(hand);
  }
  /** Wrist frame from finger direction and thumb direction. */
  private wrist(pos: THREE.Vector3, fin: THREE.Vector3, thumb: THREE.Vector3) { const y = fin.clone().normalize().negate(), x = v3().crossVectors(y, thumb).normalize(), z = v3().crossVectors(x, y); return m4().makeBasis(x, y, z).setPosition(pos); }

  rig(h: HumanState) { return this.ppl.rigs[h.look.cast] ?? this.ppl.rigs[0]; }
  /** Leg from the hip to a planted or swinging foot. */
  private leg(rg: Rig, s: number, j: number, T: THREE.Vector3, turn: number, pitch: number) {
    const b = this.bone, H = rg.leg[s].clone().sub(rg.hip).applyMatrix4(b[0]), D = T.clone().sub(H), L = rg.thigh + rg.shin; let d = D.length(); if (d > L * .999) { D.multiplyScalar(L * .999 / d); d = L * .999; T.copy(H).add(D); } const u0 = D.clone().divideScalar(d), a = (rg.thigh ** 2 - rg.shin ** 2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, rg.thigh ** 2 - a * a)), pole = v3(Math.sin(turn), 0, Math.cos(turn)); pole.addScaledVector(u0, -pole.dot(u0)).normalize(); const K = H.clone().addScaledVector(u0, a).addScaledVector(pole, h), x = v3().crossVectors(pole, u0).normalize();
    const set = (m: M4, p: THREE.Vector3, q: THREE.Vector3) => { const y = p.clone().sub(q).normalize(); m.makeBasis(x, y, v3().crossVectors(x, y)).setPosition(p); }; set(b[j], H, K); set(b[j + 1], K, T); T2.makeRotationFromEuler(E.set(pitch, turn, 0, 'YXZ')); E.order = 'XYZ'; b[j + 2].copy(T2).setPosition(T);
  }
  /** Remembers the pose just drawn, for blends and for falling over from it. */
  private keep(h: HumanState) {
    const m = h.mo; if (!m) return; const b = this.bone, j = m.j; for (let i = 0; i < 16; i++) { m.q[i].setFromRotationMatrix(b[i]); } for (let i = 15; i > 0; i--) m.q[i].premultiply(QA.copy(m.q[PAR[i]]).invert()); m.hip.setFromMatrixPosition(b[0]); m.world.multiplyMatrices(this.root, b[0]); m.drawn = true;
    const P = v3(), at = (k: number, i: number, x = 0, y = 0, z = 0) => { P.set(x, y, z).applyMatrix4(b[i]).applyMatrix4(this.root); j[k * 3] = P.x; j[k * 3 + 1] = P.y; j[k * 3 + 2] = P.z; }; for (const s of [0, 1]) { at(s, 10 + s * 3); at(2 + s, 4 + s * 3); at(5 + s, 5 + s * 3); at(7 + s, 6 + s * 3); at(9 + s, 11 + s * 3); at(11 + s, 12 + s * 3); at(13 + s, 12 + s * 3, 0, -.06, .13); } at(4, 3, 0, .13, .02); at(15, 1);
  }
  /** Eases from the last pose into the current one. */
  private ease(m: Motion, W: M4 | null) {
    const b = this.bone; if (m.start) { m.start = false; m.q.forEach((q, i) => m.q0[i].copy(q)); T1.copy(this.root).invert().multiply(m.world); T1.decompose(m.hip0, m.q0[0], P0); } const k = smooth(0, 1, 1 - m.blend / m.span), q = Array.from({ length: 16 }, (_, i) => new THREE.Quaternion().setFromRotationMatrix(b[i])), lp = b.map((x, i) => (i ? v3().setFromMatrixPosition(x).applyMatrix4(T1.copy(b[PAR[i]]).invert()) : v3().setFromMatrixPosition(x))); if (W) W.premultiply(T1.copy(b[B.HR]).invert()); for (let i = 15; i > 0; i--) q[i].premultiply(QA.copy(q[PAR[i]]).invert());
    for (let i = 0; i < 16; i++) { const legs = m.up && (i === 0 || i > 9); if (!legs) q[i].copy(QA.copy(m.q0[i]).slerp(q[i], k)); if (!i && !legs) lp[0].lerpVectors(m.hip0, lp[0], k); b[i].makeRotationFromQuaternion(q[i]).setPosition(lp[i]); if (i) b[i].premultiply(b[PAR[i]]); } if (W) W.premultiply(b[B.HR]);
  }

  draw(h: HumanState, cam?: THREE.Vector3) {
    if (h.hidden || this.n >= ROWS) return; const L = h.look, rg = this.ppl.rigs[L.cast] ?? this.ppl.rigs[0]; if (h.rag) { this.root.makeScale(L.scale, L.scale, L.scale); h.rag.bones(rg, this.bone, L.scale); this.keep(h); this.upload(h, rg, .3, false, cam); return; }
    const J = { hipY: rg.hip.y, shY: rg.sh[0].y }, mo = h.mo, v = mo ? mo.sp : h.speed, run = smooth(2.2, 3.6, v), mv = smooth(.05, .9, v), g = h.gun, hd = HOLD[g] ?? 'none', long = hd === 'two' || hd === 'shoulder' || hd === 'hip', ph = h.phase / TAU, S = strideOf(v) / L.scale * (mo?.st ?? 1), du = dutyOf(v, run), s = Math.sin(h.phase), wv = (o: number) => Math.cos((ph - o) * TAU), limp = h.limp ?? 0;
    // arms swing against the legs, a little late, with the elbow opening on the way back
    const am = lerp(.1 + v * .13, .5 + clamp(v - 4, 0, 5) * .05, run) * mv, al = wv(.04), ar = -al, el = lerp(.2, 1.5, run) * mv + .17, ev = lerp(.16, .2, run) * mv, gr = g ? 1 - .35 * run : 1; let aL = [al * am + run * .2 - .03, .07 + run * .09, -el + al * ev], aR = [ar * am * gr + run * .2 - .03, -.07 - run * .09, -el + ar * ev * gr];
    let lL = [0, 0, 0], lR = [0, 0, 0], feet = true; const lean = clamp((mo?.acc ?? 0) * .02, -.16, .22) + (h.lean ?? 0), bank = (mo?.turn ?? 0) * .8;
    const ah = rg.leg[0].y - rg.thigh - rg.shin, LL = rg.thigh + rg.shin; let hipY = mv > 0 ? lerp(J.hipY, ride(ph, v, run, S, ah, LL, rg.hip.y - rg.leg[0].y, J.hipY), mv) : J.hipY, bend = (run * lerp(.12, .2, clamp((v - 4.5) / 4, 0, 1)) + mv * .035) * (1 - 1.3 * (mo?.rev ?? 0)) + lean, twist = 0, headX = -bend * .8, headY = 0, tilt = 0, legOut = .035; const hunch = h.hunch ?? 0; if (hunch) { bend += hunch * .42; headX -= hunch * .15; hipY -= hunch * .035; }
    const gp = pelvis(ph, run) * mv, gc = wv(.03) * lerp(.075, .2, run) * mv, roll = wv(du / 2) * lerp(.045, .06, run) * mv, id = h.id ?? 0, rest = Math.sin(h.t * .31 + id * 2) * (1 - mv), idle = Math.sin(h.t * 1.7) * .014 * (1 - mv); let sway = wv(du / 2) * lerp(.022, .012, run) * mv + rest * .034, pz = 0; bend += idle; aL[0] += idle * 2; aR[0] += idle; if (mv < .5) { headY += (Math.sin(h.t * .37 + id) * .2 + Math.sin(h.t * .93 + id * 3) * .06) * (1 - mv * 2); headX += Math.sin(h.t * .53 + id) * .04 * (1 - mv * 2); }
    let fw = [.03, -.02], wide = [.105, .105], out = [.14, .2];
    let two = false, grip = g ? 1 : lerp(.27, .75, run * mv), drive = false;
    switch (h.pose) {
      case 'rise': hipY = J.hipY * .5; bend = .8; headX = -.35; fw = [.24, -.3]; wide = [.12, .1]; out = [.1, .1]; aL = [-1.0, .2, -.35]; aR = [-.75, -.25, -.2]; sway = 0; break;
      case 'sit': feet = false; hipY = .43; bend = -.06; twist = 0; headX = .04; lL = [-1.42, 1.32, .05]; lR = [-1.42, 1.28, .05]; aL = [-.62, .06, -.75]; aR = [-.62, -.06, -.75]; legOut = .1; break;
      case 'drive': feet = false; hipY = .43; bend = -.2; twist = 0; headX = .16; headY = Math.sin(h.t * .4 + (h.id ?? 0)) * .1; lL = [-1.72, .42, .25]; lR = [-1.7, .34, .25]; legOut = .06; drive = true; grip = .9; break;
      case 'aim': bend = run * .1; two = true; twist = hd === 'one' ? 0 : hd === 'hip' ? -.3 : -.55; headY = -twist; headX = h.aimPitch * -.6 - bend; fw = [.2, -.17]; wide = [.12, .13]; out = [.1, .5]; hipY -= .035 * (1 - mv); sway = 0; break;
      case 'punch': { const k = Math.sin(clamp(h.t, 0, 1) * Math.PI); if (hd === 'bat') { const q = clamp(h.t, 0, 1), sw = q < .3 ? -q / .3 : -1 + (q - .3) / .3 * 2; aR = [-1.5, -.5 + clamp(sw, -1, 1) * .5, -.5]; twist = clamp(sw, -1, 1) * .8; aL = [-1, .2, -1.2]; headY = -twist * .8; } else { aR = [-1.5 * k - .5, -.08, -1.7 + 1.62 * k]; aL = [-.95, .2, -1.95]; twist = .6 * k; headY = -twist; grip = 1; } bend = .14; fw = [.2, -.18]; hipY -= .03 * (1 - mv); break; }
      case 'throw': { const q = clamp(h.t, 0, 1), k = q < .4 ? q / .4 : 1 - (q - .4) / .35; aR = [q < .4 ? lerp(-.6, -3.3, k) : lerp(-.7, -3.3, clamp(k, 0, 1)), -.3, -1.3 * clamp(k, .1, 1)]; aL = [-1.1, .3, -.5]; twist = -.45 * k; bend = .1 - .2 * k; break; }
      case 'cower': feet = false; hipY = .4 * rg.hip.y / .95; bend = .75; lL = [-2.0, 2.35, .2]; lR = [-2.0, 2.35, .2]; aL = [-2.3, .3, -2.1]; aR = [-2.3, -.3, -2.1]; headX = .4; break;
      case 'hands': aL = [-2.85, .35, -.5]; aR = [-2.85, -.35, -.5]; break;
      case 'swim': feet = false; bend = .25; hipY = .15; tilt = 1.15; aL = [-2.4 + s * .9, .3, -.3]; aR = [-2.4 - s * .9, -.3, -.3]; lL = [s * .4, .2, .8]; lR = [-s * .4, .2, .8]; headX = -1; break;
      case 'air': { feet = false; const up = clamp((h.vy ?? 0) / 4.5, -1, 1), rise = smooth(-.5, .8, up), fm = clamp(v / 4, 0, 1), first = Math.cos(h.phase) < 0, lead = [lerp(-.42, -.62, rise) * lerp(.45, 1.5, fm), lerp(.45, 1.15, rise), lerp(.05, .35, rise)], trail = [lerp(-.12, lerp(-.2, .5, fm), rise), lerp(.3, lerp(.55, .75, fm), rise), lerp(.1, .55, rise)], fwd = [lerp(-.35, -1.05, rise), lerp(.5, .22, rise), -.95], rear = [lerp(-.1, lerp(-.9, .55, fm), rise), lerp(.55, .3, rise), -.8]; [lL, lR] = first ? [lead, trail] : [trail, lead]; aL = first ? rear : fwd; aR = first ? [...fwd] : [...rear]; aR[1] *= -1; bend = .1 + fm * .1 + (1 - rise) * .1; headX = -bend * .5; legOut = .05; sway = 0; break; }
      case 'dive': { feet = false; tilt = 1.36 + Math.sin(h.t * 1.3) * .05; hipY = .15; const q = Math.sin(h.t * 2.1) * .07, sp = clamp(v / 14, 0, 1); bend = -.34; headX = -.62; aL = [-1.2 + q, lerp(1.15, .5, sp), -.85]; aR = [-1.2 - q, -lerp(1.15, .5, sp), -.85]; if (sp > .5) { aL = [.35 + q, .55, -.2]; aR = [.35 - q, -.55, -.2]; } lL = [.12 + q, lerp(.85, .3, sp), .9]; lR = [.12 - q, lerp(.95, .35, sp), .9]; legOut = .2; grip = .15; sway = 0; break; }
      case 'chute': { feet = false; const q = Math.sin(h.t * 1.1) * .06; aL = [-2.75 + q, .3, -.5]; aR = [-2.75 - q, -.3, -.5]; lL = [-.32 + q, .5, .3]; lR = [-.18 - q, .62, .35]; legOut = .07; bend = .06; headX = .12; grip = 1; sway = 0; break; }
      case 'talk': aR = [-.62 + Math.sin(h.t * 3) * .22, -.18, -1.3 + Math.sin(h.t * 4.3) * .3]; headY = Math.sin(h.t * .8) * .15; break;
      case 'down': feet = false; aL = [-.4, 1.0, -.6]; aR = [.3, -1.2, -.5]; lL = [-.4, .6, .5]; lR = [.12, .3, .5]; bend = .05; break;
    }
    if ((h.pose === 'move' || h.pose === 'air' || h.pose === 'talk') && long) two = true; if (h.flinch) { const q = h.flinch, e = Math.sin(Math.min(1, q.t / .5) * Math.PI) * Math.exp(-q.t * 3) * 1.9 * q.k; if (q.part === 2) { headX += q.z * .8 * e; headY += q.x * .7 * e; bend += q.z * .22 * e; } else if (q.part === 1) { bend += q.z * .42 * e; twist += q.x * .55 * e; headX -= q.z * .25 * e; aL[0] -= .5 * e; aR[0] -= .35 * e; aL[2] -= .7 * e; } if (q.zone === 'arm') { const S1 = q.side ? -1 : 1, A = q.side ? aR : aL; twist -= S1 * .75 * e; A[0] += .9 * e; A[1] += S1 * .7 * e; sway += S1 * .03 * e; } else if (q.zone === 'belly') { bend += .6 * e; hipY -= .07 * e; headX -= .2 * e; } else if (q.zone === 'chest') { bend += q.z * .2 * e; aR[2] -= .7 * e; aL[1] += .25 * e; aR[1] -= .25 * e; } if (q.part) { /* legs hold */ } else { hipY -= .15 * e; bend += .34 * e; sway += (q.side ? -1 : 1) * .06 * e; } } const wd0 = h.wound, wk = wd0 && h.pose === 'move' && (!g || !long) ? smooth(0, .22, wd0.t) * (1 - smooth(11, 14, wd0.t)) : 0; if (wd0 && wk > 0 && wd0.zone === 'arm') { const A = wd0.side ? aR : aL; A[0] = lerp(A[0], .08 + (wd0.side ? ar : al) * .12 * mv, wk); A[1] = lerp(A[1], wd0.side ? -.1 : .1, wk); A[2] = lerp(A[2], -.35, wk); }
    const f = h.pose === 'down' ? h.fall : 0, k = h.base ? .95 : L.scale, wd = k, R = this.root;
    if (h.base) R.copy(h.base); else R.makeRotationY(h.yaw).setPosition(h.pos.x, h.pos.y + f * .13, h.pos.z); if (f) R.multiply(rot(-f * Math.PI / 2)); if (tilt) R.multiply(rot(tilt)); R.scale(v3(wd, k, wd));
    const b = this.bone, off = (m: M4, a: THREE.Vector3, o: THREE.Vector3) => m.multiply(tr(a.x - o.x, a.y - o.y, a.z - o.z)); const dd = (mo?.dir ?? 0) * mv, hy = dd * .5, sd = Math.sin(dd), cd = Math.cos(dd);
    const dip = h.dip ?? 0; if (dip) { hipY -= dip * .3; bend += dip * .75; headX -= dip * .5; aL[0] += dip * 1.3; aR[0] += dip * 1.3; aL[1] += dip * .3; aR[1] -= dip * .3; }
    if (feet) for (const i of [0, 1]) { const q = footAt(ph + i * .5, v, run, S, ah, FT[i]), a0 = h.pose === 'rise' && i ? -.95 : 0; if (mv < 1) { q.x = lerp(fw[i], q.x, mv); q.y = lerp(ah + (a0 ? .11 : 0), q.y, mv); q.a = lerp(a0, q.a, mv); } if (limp && i === (h.lame ?? 1)) { q.y -= (q.y - ah) * limp * .5; hipY -= q.load * limp * .045; } const hx = Math.hypot(q.x + (i ? -1 : 1) * Math.sin(gp) * .09, .02), lim = q.y + rg.hip.y - rg.leg[0].y + Math.sqrt(Math.max(.05, (LL * .996) ** 2 - hx * hx)); const pf = (ph + i * .5) % 1, sw = (pf - du) / (1 - du); lims[i] = lim + (sw > 0 ? smooth(0, .3, sw) * (1 - smooth(.8, 1, sw)) * mv * .5 : 0); }
    if (feet) for (const lim of lims) { const over = hipY - lim; if (over > -.008) hipY -= over > .008 ? over : (over + .008) ** 2 / .032; }
    b[0].makeTranslation(sway, hipY, rg.hip.z + pz).multiply(rot(bend * .15, -twist * .3 + gp + hy, sway * .5 + roll - bank)); off(b[1].copy(b[0]), rg.spine, rg.hip).multiply(rot(bend * .42, twist * .6 + (gc - gp - hy) * .45, -sway - roll * .7 + bank * .3)); off(b[2].copy(b[1]), rg.chest, rg.spine).multiply(rot(bend * .43, twist * .7 + (gc - gp - hy) * .55, -roll * .5 + sway * .3 + bank * .2)); off(b[3].copy(b[2]), rg.neck, rg.chest).multiply(rot(headX, headY - gc, -roll * -.2 + bank * .4));
    for (const [sx, A, q, i, j, s2] of [[1, aL, lL, B.UL, B.TL, 0], [-1, aR, lR, B.UR, B.TR, 1]] as [number, number[], number[], number, number, number][]) {
      off(b[i].copy(b[2]), rg.sh[s2], rg.chest).multiply(rot(A[0], 0, A[1])); b[i + 1].copy(b[i]).multiply(tr(0, -rg.arm, 0)).multiply(rot(A[2])); b[i + 2].copy(b[i + 1]).multiply(tr(0, -rg.fore, 0)).multiply(rot(-.08));
      if (feet) { const ft = FT[s2], wd2 = lerp(wide[s2], lerp(.082, .05, run), mv), tx = sx * wd2 * cd + sd * ft.x, tz = cd * ft.x - sx * wd2 * sd + rg.leg[s2].z, ty = lerp(sx * out[s2], sx * lerp(.12, .05, run), mv) + dd * .85; this.leg(rg, s2, j, v3(tx, ft.y, tz), ty, -ft.a); continue; }
      off(b[j].copy(b[0]), rg.leg[s2], rg.hip).multiply(rot(q[0], 0, sx * legOut)); b[j + 1].copy(b[j]).multiply(tr(0, -rg.thigh, 0)).multiply(rot(q[1])); b[j + 2].copy(b[j + 1]).multiply(tr(0, -rg.shin, 0)).multiply(rot(clamp(q[2] ?? 0, -.7, .9), 0, -sx * legOut));
    }
    const pk = L.cast === 0 && mo && !long && h.pose === 'move' ? smooth(1.6, 2.5, mo.still) * (1 - mv) : 0; if (pk > .01) { const H = v3().setFromMatrixPosition(b[B.HL]), Tg = v3(.168, -.035, .045).applyMatrix4(b[0]); this.ik(rg, 1, this.wrist(H.lerp(Tg, pk), v3(-.12 * pk, -1, .3 * pk), v3(-.35 * pk, .25 * pk, 1)), v3(.75, -.1, -1)); }
    if (wd0 && wk > .01 && wd0.zone !== 'head') { // a hand goes to the wound
      const s = wd0.side, S1 = s ? -1 : 1, left = g || wd0.zone === 'arm' ? (wd0.zone === 'arm' ? s === 1 : true) : s === 0, sx = left ? 1 : -1, up = rg.sh[0].y - rg.chest.y; if (!(g && !left)) { const Tg = wd0.zone === 'arm' ? v3(S1 * -.02, -rg.arm * .5, .075).applyMatrix4(b[s ? B.UR : B.UL]) : wd0.zone === 'chest' ? v3(S1 * .06, up - .1, .17).applyMatrix4(b[2]) : wd0.zone === 'belly' ? v3(S1 * .03, .04, .16).applyMatrix4(b[1]) : v3(S1 * .02, -rg.thigh * .32, .11).applyMatrix4(b[s ? B.TR : B.TL]), H = v3().setFromMatrixPosition(b[left ? B.HL : B.HR]).lerp(Tg, wk); this.ik(rg, sx, this.wrist(H, v3(-sx, wd0.zone === 'leg' ? -1 : .15, .25), v3(-sx * .1, 1, .3)), v3(sx * .9, -.6, -.3)); } }
    const W = this.W; let hold = false, show = g > 0 && h.pose !== 'sit' && h.pose !== 'drive' && h.pose !== 'cower' && h.pose !== 'hands' && h.pose !== 'swim' && h.pose !== 'dive' && h.pose !== 'chute';
    if (h.pose === 'drive' && drive) { const [wy, wz] = h.wheel ?? [.8, .5]; for (const sx of [1, -1]) this.ik(rg, sx, this.wrist(v3(sx * .16, wy - .02, wz - .1), v3(-sx * .25, .5, .8), v3(-sx * .5, .7, -.2)), v3(sx * .6, -1, -.1)); }
    else if (two && show) {
      const aim = h.pose === 'aim', pit = aim ? -h.aimPitch : g === 6 ? -.15 : hd === 'hip' ? .2 : .42; T2.makeRotationFromEuler(E.set(pit, aim || g === 6 ? 0 : hd === 'hip' ? .25 : .62, 0, 'YXZ')); E.order = 'XYZ'; const O = hd === 'hip' ? v3(-.17, -.4, .16) : hd === 'one' ? v3(-.035, .035, .47) : g === 6 ? v3(-.17, .0, .1) : v3(-.115, -.035, .235), bob = aim ? idle * .3 : Math.sin(h.phase * 2) * .012 * mv;
      if (aim || g === 6 || hd === 'hip') O.applyMatrix4(T2).add(v3(0, J.shY + .015 + (hipY - J.hipY) + bob, .02 + bend * .3)); else O.set(-.13, 1.08 + (hipY - J.hipY) + bob, .2 + bend * .25);
      W.copy(T2).setPosition(O); const fw = v3(0, 0, 1).transformDirection(W), up = v3(0, 1, 0).transformDirection(W), rt = v3(1, 0, 0).transformDirection(W), at = (x: number, y: number, z: number) => v3(x, y, z).applyMatrix4(W);
      this.ik(rg, -1, this.wrist(at(-.024, -.04, -.085), fw.clone().addScaledVector(up, -.1), up), v3(-.75, -1, -.15)); const fg = FORE[g]; if (fg) this.ik(rg, 1, this.wrist(at(.035, fg[0] - .035, fg[1] - .07), fw.clone().addScaledVector(rt, -.45), rt.clone().addScaledVector(up, .5)), v3(.55, -1, .1)); else this.ik(rg, 1, this.wrist(at(.045, -.055, -.055), fw.clone().addScaledVector(rt, -.55), up), v3(.75, -1, -.15));
      hold = true;
    }
    if (mo && mo.blend > 0 && mo.drawn && !h.base) this.ease(mo, hold ? W : null);
    if (hold) W.premultiply(R); else if (show) { const Hn = b[B.HR]; const x = v3(), y = v3(), z = v3(); Hn.extractBasis(x, y, z); W.makeBasis(x, z, y.clone().negate()).setPosition(v3(.022, -.085, .03).applyMatrix4(Hn)).premultiply(R); }
    if (show) { if (!(hd === 'throw' && h.pose === 'throw' && h.t > .5)) { const m = this.guns[g], i = this.gn[g]; if (i < m.instanceMatrix.count) { m.setMatrixAt(i, W); this.gn[g]++; } } this.muzzle.set(0, MUZZLE[g][0], MUZZLE[g][1]).applyMatrix4(W); }
    this.keep(h); this.upload(h, rg, grip, show, cam);
  }
  private upload(h: HumanState, rg: Rig, grip: number, show: boolean, cam?: THREE.Vector3) {
    const L = h.look, R = this.root, b = this.bone, r = this.n++, o = r * COLS * 4, D = this.data, K = this.skin; for (let i = 0; i < 16; i++) K[i].multiplyMatrices(R, b[i]).multiply(rg.inv[i]);
    for (const s2 of [0, 1]) { const g = s2 && h.gun && show ? 1 : grip, H = K[6 + s2 * 3], [k0, k1, th] = rg.hinge[s2], t = 16 + s2 * 3; hinge(K[t].copy(H), k0, .3 + g * .95); hinge(K[t + 1].copy(K[t]), k1, .32 + g * 1.1); hinge(K[t + 2].copy(H), th, .28 + g * .35); }
    for (let i = 0; i < NB; i++) { const e = K[i].elements, q = o + i * 12; for (let w = 0; w < 3; w++) { D[q + w * 4] = e[w]; D[q + w * 4 + 1] = e[4 + w]; D[q + w * 4 + 2] = e[8 + w]; D[q + w * 4 + 3] = e[12 + w]; } }
    if (L.gear) { const at = (k: number, i: number) => { if (this.ge[k] < this.gear[k].instanceMatrix.count) this.gear[k].setMatrixAt(this.ge[k]++, T1.multiplyMatrices(R, b[i])); }; if (L.gear !== 2) at(0, B.HEAD); at(1, B.CHEST); for (const i of [B.TL + 1, B.TR + 1]) at(3, i); if (L.gear === 3 && !h.rag) at(2, B.CHEST); }
    const pr = (i: number, col: string, a: number) => { C.set(col); const q = o + (66 + i) * 4; D[q] = C.r; D[q + 1] = C.g; D[q + 2] = C.b; D[q + 3] = a; }, id = h.id ?? 0, bt = (G.time + id * 1.7) % (2.8 + (id % 1) * 2.4), blink = h.rag ? (h.rag.pain > 0 ? .55 : h.rag.dead ? .9 : .5) : h.pose === 'down' && h.fall > .9 ? .85 : bt < .16 ? Math.sin(bt / .16 * Math.PI) : 0;
    const talk = h.pose === 'talk' ? Math.max(0, Math.sin(h.t * 11 + id)) * (.35 + .35 * Math.sin(h.t * 3.1)) * (Math.sin(h.t * .8 + id * 3) > 0 ? 1 : 0) : h.pose === 'cower' ? .5 : 0;
    pr(0, L.tone, blink); pr(1, L.top, talk); pr(2, L.bottom, L.style); pr(3, L.shoe, 0); pr(4, L.hair, 0); pr(5, L.hat, id); pr(6, L.outer ?? L.top, 0); pr(7, L.acc ?? L.hat, 0);
    const d2 = cam ? cam.distanceToSquared(h.pos) : 0, l = !cam ? 0 : d2 < 64 ? 0 : d2 < 620 ? 1 : 2; this.put(this.body[this.ppl.rigs.indexOf(rg)][l], r);
  }
}
const lims = [9, 9], P0 = v3(), HM = m4(), hinge = (m: M4, h: { o: THREE.Vector3; a: THREE.Vector3 }, a: number) => m.multiply(HM.makeTranslation(h.o)).multiply(HM.makeRotationAxis(h.a, a)).multiply(HM.makeTranslation(-h.o.x, -h.o.y, -h.o.z));
