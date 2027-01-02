import * as THREE from 'three';
import { COAST, coastMap } from './land';
import { VIEW_GLSL } from './warp';
import { leafAtlas, surfaces } from './textures';

/** Uniforms shared by every world shader; updated once per frame by Sky. */
export const U = {
  uNight: { value: 0 }, uTime: { value: 0 }, uWet: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(.3, .35, .4) },
  uIndoor: { value: 0 }, uRoomN: { value: 0 }, uRoomA: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }, uRoomB: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }, uRoomL: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }, uRoomW: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }, uRoomC: { value: new THREE.Color(1, .8, .56) },
  uCoast: { value: null as THREE.Texture | null }, tAlb: { value: null as THREE.Texture | null }, tNrm: { value: null as THREE.Texture | null },
};
export function initSurfaces() { const s = surfaces(); U.tAlb.value = s.albedo; U.tNrm.value = s.normal; const c = coastMap(), t = new THREE.DataTexture(c.d, c.W, c.H, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; U.uCoast.value = t; }

export const NOISE = /* glsl */`
uniform float uNight, uTime, uWet; uniform vec3 uSunDir, uSunCol, uAmb; uniform sampler2DArray tAlb, tNrm;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float boxm(vec2 p, vec2 a, vec2 b, vec2 w){ vec2 s=smoothstep(a-w,a+w,p)*(1.-smoothstep(b-w,b+w,p)); return s.x*s.y; }
// Tangent frame from screen derivatives: works for any mapping without stored tangents.
vec3 frameN(vec3 N, vec3 eye, vec2 uv, vec2 nxy){ vec3 q0=dFdx(eye), q1=dFdy(eye); vec2 s0=dFdx(uv), s1=dFdy(uv); vec3 a=cross(q1,N), b=cross(N,q0); vec3 T=a*s0.x+b*s1.x, B=a*s0.y+b*s1.y; float d=max(dot(T,T),dot(B,B)); return d<1e-14?N:normalize(N+(T*nxy.x+B*nxy.y)*inversesqrt(d)); }
vec3 bumpN(vec3 N, vec3 eye, float h){ vec3 q0=dFdx(eye), q1=dFdy(eye), r1=cross(q1,N), r2=cross(N,q0); float det=dot(q0,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*N-g); }
`;
/** Rooms: each zone is a box with one lamp and one window. Anything inside a zone is lit by it, so light never leaks through walls. */
const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const ROOM = /* glsl */`
uniform float uIndoor; uniform int uRoomN; uniform vec4 uRoomA[10], uRoomB[10], uRoomL[10], uRoomW[10]; uniform vec3 uRoomC;
vec3 roomLight(vec3 P, vec3 N, inout float inside){
  vec3 E=vec3(0.); if(uRoomN<1) return E;
  for(int i=0;i<10;i++){ if(i>=uRoomN) break; vec3 a=uRoomA[i].xyz-.12, b=uRoomB[i].xyz+.12; vec3 q=max(max(a-P,P-b),0.); float o=dot(q,q); if(o>5.||q.y>.3) continue; bool own=o<1e-4; if(own) inside=1.; float edge=own?1.:.3*exp(-o*1.1);
    vec3 d; float r2,w; if(uRoomB[i].w>.5){ ${PHONE ? '/* one wide lamp instead of four: a phone works this out for every point of the picture */ d=vec3((a.x+b.x)*.5,uRoomL[i].y,(a.z+b.z)*.5)-P; r2=dot(d,d); w=max(0.,(dot(d*inversesqrt(r2+1e-4),N)+.45)/1.45); E+=uRoomC*uRoomL[i].w*edge*(w*4.1/(1.+r2*.15)+.112);' : `vec2 h=(b.xz-a.xz)*.25; vec3 c=vec3((a.x+b.x)*.5,uRoomL[i].y,(a.z+b.z)*.5); for(int k=0;k<4;k++){ d=c+vec3(k<2?-h.x:h.x,0.,(k==0||k==2)?-h.y:h.y)-P; r2=dot(d,d); w=max(0.,(dot(d*inversesqrt(r2+1e-4),N)+.45)/1.45); E+=uRoomC*uRoomL[i].w*edge*(w*1.25/(1.+r2*.26)+.028); }`} }
    else { d=uRoomL[i].xyz-P; r2=dot(d,d); w=max(0.,(dot(d*inversesqrt(r2+1e-4),N)+.45)/1.45); E+=uRoomC*uRoomL[i].w*edge*(w*3.7/(1.+r2*.42)+.11); }
    d=uRoomW[i].xyz-P; r2=dot(d,d); w=max(0.,(dot(d*inversesqrt(r2+1e-4),N)+.35)/1.35); E+=(uAmb*1.15+uSunCol*.2)*uRoomW[i].w*edge*(w*3.1/(1.+r2*.34)+.09); }
  return E;
}
`;
const ROOMLIT = /* glsl */`
#include <lights_fragment_end>
{ vec2 wd=wD(cameraPosition.xz), wc=vec2(wd.x,-wd.y)/dot(wd,wd); float wl=length(wd); vec3 rP=(vec4(-vViewPosition,0.)*viewMatrix).xyz, rN=(vec4(normal,0.)*viewMatrix).xyz; rP=cameraPosition+vec3(cM(rP.xz,wc),rP.y/wl).xzy; rN=vec3(cM(rN.xz,wc*wl),rN.y).xzy; float ins=gIn; bool act=false; vec3 rE=roomLight(rP,rN,ins); 
  if(gIn>.5&&rE==vec3(0.)) rE=uRoomC*(uNight*.95+.1);
  if(ins>.5){ float k=mix(.26,.85,uIndoor); reflectedLight.indirectDiffuse*=k; reflectedLight.indirectSpecular*=k*.9; }
  reflectedLight.directDiffuse+=rE*material.diffuseColor*.32*(1.-.6*gMetal); reflectedLight.indirectSpecular+=rE*mix(vec3(.04),diffuseColor.rgb,gMetal)*(gMetal>.5?.34:.25)*(1.-gRough); }
`;
/** Lets any other standard material pick up the room light. */
export const litRoom = (s: { uniforms: any; fragmentShader: string }, own = false) => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace('void main() {', (own ? 'uniform float uNight; uniform vec3 uSunCol,uAmb;' : '') + ROOM + 'const float gIn=0.,gMetal=0.,gRough=.75;\nvoid main() {').replace('#include <lights_fragment_end>', ROOMLIT); };
/** Hooks shared by our MeshStandard/Physical shaders: `color` sets diffuseColor + g* variables. */
export function hook(s: { uniforms: any; vertexShader: string; fragmentShader: string }, decl: string, vert: string, color: string, normal: string) {
  Object.assign(s.uniforms, U);
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${decl}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${vert}`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${decl.replace(/attribute[^;]+;/g, '')}\n${(NOISE + ROOM).replace('uniform float uNight, uTime, uWet;', decl.includes('uniform float uTime') ? 'uniform float uNight, uWet;' : 'uniform float uNight, uTime, uWet;')}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n float gRough=roughness, gMetal=0.; vec3 gEmis=vec3(0.); vec2 gUv=vec2(0.), gN=vec2(0.); float gH=0.; float gIn=0.;\n${color}`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gMetal;')
    .replace('#include <normal_fragment_maps>', normal).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gEmis;').replace('#include <lights_fragment_end>', ROOMLIT);
}
const MAPN = 'if(gN.x!=0.||gN.y!=0.) normal=frameN(normal,-vViewPosition,gUv,gN);';
function patch(m: THREE.MeshStandardMaterial, key: string, vert: string, color: string) {
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = s => hook(s, 'attribute vec4 aData; attribute vec2 aCell; varying vec4 vDat; varying vec2 vCell; varying vec3 vWp, vNo; uniform float uTime;', `vDat=aData; vCell=aCell; vNo=normal; vWp=(modelMatrix*vec4(position,1.)).xyz;\n${vert}`, color, MAPN);
  return m;
}

/** One material for every building and prop. The style is stored per vertex, so each block is one draw call. */
export const cityMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), 'city8', '', /* glsl */`
  int st=int(vDat.z+.5); gIn=vCell.x<.5?1.:0.; float seed=vDat.w; vec3 base=diffuseColor.rgb; vec3 No=normalize(vNo), an=abs(No);
  bool fac=((st>=1&&st<=4)||st==13||st==14)&&an.y<.9&&!(st>=13&&min(vCell.x,vCell.y)<1.2); // small things of brick or concrete have no windows either; no windows in a floor or a lid: there is no sideways to look at
  vec2 wuv=an.y>.6?vWp.xz:(an.x>an.z?vec2(vWp.z,vWp.y):vWp.xy); float lay=0., sc=.42, ns=.7; bool tex=true;
  if(st==13){lay=1.;sc=.625;ns=1.;} else if(st==14||st==1){lay=2.;sc=.3;} else if(st==8){lay=4.;sc=.42;ns=.8;} else if(st==9){lay=5.;sc=.55;ns=1.1;} else if(st==10){lay=6.;sc=.4;ns=.8;}
  else if(st==11||st==18){lay=11.;sc=.3;ns=.4;} else if(st==12){lay=2.;sc=.24;} else if(st==15){lay=9.;sc=.8;ns=1.1;} else if(st==16){lay=10.;sc=.5;} else if(st==17){lay=7.;sc=.07;ns=1.2;} else if(st==19){lay=8.;sc=.7;ns=1.;} else if(st==20){lay=0.;sc=1.6;ns=.5;} else if(st==22||st==40||st==35){lay=0.;sc=.45;ns=.1;} else if(st==29){lay=0.;sc=1.1;ns=.9;} else if(st==31){lay=1.;sc=.625;ns=1.;} else if(st==30){lay=0.;sc=.5;ns=.25; } else if(st==32){lay=0.;ns=.05;}
  if(st==2||st==3||st==4) ns=.2; // smooth render, not pebble-dash
  if(tex){
    gUv=wuv*sc; vec4 A=texture(tAlb,vec3(gUv,lay)); vec4 Nn=texture(tNrm,vec3(gUv,lay)); vec3 mul=A.rgb*2.;
    if(st==9||st==17||st==10){ vec4 A2=texture(tAlb,vec3(gUv*.13+.37,lay)); mul*=mix(vec3(1.),A2.rgb*2.,.6); }
    bool sleek=(st>=5&&st<=6)||(st>=25&&st<=28)||st==33||st==34||st==39||st==42; // print, glass, polished metal: only a hint of the plaster relief
    if(sleek){ mul=mix(vec3(1.),mul,.12); ns=.035; }
    diffuseColor.rgb=base*mul; gRough=A.a; gN=(Nn.xy*2.-1.)*ns;
  }
  float macro=vn(vWp.xz*.07+vWp.y*.05);
  if(fac){
    vec2 uv=vDat.xy, id=floor(uv), f=fract(uv), cell=max(vCell,vec2(.2)), w=fwidth(uv)*.75+1e-4; float far=smoothstep(.3,.85,max(w.x,w.y));
    // weathering: rain streaks, soot near the pavement
    float str=vn(vec2(dot(vWp.xz,vec2(1.))*2.6,vWp.y*.16)); diffuseColor.rgb*=(.84+.24*macro)*(1.-.2*smoothstep(.5,.85,str))*(.62+.38*smoothstep(.1,1.5,vWp.y));
    vec2 a,b; float dep=.2;
    if(st==1){a=vec2(.035,.05);b=vec2(.965,.95);dep=.05;} else if(st==3){a=vec2(.1,.3);b=vec2(.9,.8);dep=.16;} else if(st==4){a=vec2(.04,.05);b=vec2(.96,.72);dep=.24;} else {a=vec2(.25,.24);b=vec2(.75,.8);}
    float r1=h21(id+floor(seed*977.)), r2=h21(id.yx*1.7+floor(seed*331.)+7.), r3=fract(r1*7.31+r2*3.7); float area=(b.x-a.x)*(b.y-a.y);
    vec3 V=normalize(cameraPosition-vWp), T=normalize(cross(vec3(0.,1.,0.),No)); vec3 rd=vec3(-dot(V,T),-V.y,max(dot(V,No),.06)); vec2 sl=rd.xy/rd.z;
    float open=boxm(f,a,b,w); vec2 pr=f+sl*dep/cell; float inside=boxm(pr,a,b,w);
    // horizontal mouldings and sills
    if(st!=1&&st!=4){ float band=smoothstep(.93,.95,f.y)*(1.-far); diffuseColor.rgb*=1.-.25*band; float sill=boxm(f,vec2(a.x-.05,a.y-.07),vec2(b.x+.05,a.y),w)*(1.-far); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.62,.6,.56),base,.3),sill); float under=boxm(f,vec2(a.x-.05,a.y-.16),vec2(b.x+.05,a.y-.07),w)*(1.-far); diffuseColor.rgb*=1.-.45*under; float lin=boxm(f,vec2(a.x-.03,b.y),vec2(b.x+.03,b.y+.06),w)*(1.-far)*step(.4,fract(seed*5.1)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.6,.58,.54),lin); }
    if(st==3){ float bd=smoothstep(.86,.88,f.y)*(1.-far); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.86,.83,.77),base*.55,step(.5,fract(seed*7.3))),bd*.85); }
    if(st==4){ float fa=smoothstep(.75,.77,f.y); diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.05,.06,.065),vec3(.2,.13,.08),fract(seed*5.7)),fa*.8); }
    // reveal around the recessed window
    vec3 reveal=diffuseColor.rgb*(st==1?.4:.48); 
    vec2 gp=(pr-a)*cell, gs=(b-a)*cell; float fw=st==1?.045:st==4?.07:.06; vec2 e=min(gp,gs-gp); float frame=1.-smoothstep(fw,fw+.012+w.x*cell.x,min(e.x,e.y));
    float mull=0.; if(st==4){ mull=1.-smoothstep(.025,.035,abs(gp.x-gs.x*.5)); } else if(st==1){ mull=1.-smoothstep(.02,.03,abs(gp.y-gs.y*.3)); } else { mull=max(1.-smoothstep(.02,.032,abs(gp.x-gs.x*.5)),st==3?0.:1.-smoothstep(.02,.032,abs(gp.y-gs.y*.52))); } frame=max(frame,mull)*(1.-far);
    vec3 fc=st==1?vec3(.07,.08,.085):st==4?vec3(.06):mix(vec3(.62,.61,.58),vec3(.09,.085,.08),step(.55,fract(seed*3.3)));
    // interior mapping: a virtual room behind every pane
    float rdp=st==4?7.:4.2; vec3 ro=vec3(pr*cell,0.), rs=vec3(cell,rdp); vec3 dir=vec3(rd.xy,rd.z); vec3 th=vec3((dir.x>0.?rs.x-ro.x:-ro.x)/(abs(dir.x)<1e-4?1e-4:dir.x),(dir.y>0.?rs.y-ro.y:-ro.y)/(abs(dir.y)<1e-4?1e-4:dir.y),rdp/dir.z); float tm=min(th.x,min(th.y,th.z)); vec3 hp=ro+dir*tm;
    vec3 wallC=mix(vec3(.52,.47,.4),mix(vec3(.4,.46,.47),vec3(.55,.5,.38),step(.5,r3)),step(.4,r2)); vec3 room=wallC; float hz=clamp(hp.z/rdp,0.,1.);
    if(tm==th.y) room=dir.y>0.?vec3(.62):vec3(.2,.13,.08); else if(tm==th.z){ vec2 q=hp.xy/cell; room=wallC*.85; room=mix(room,vec3(.12,.08,.06),boxm(q,vec2(.12,0.),vec2(.12+.3*r3,.34+.25*r1),vec2(.01))); room=mix(room,vec3(.5,.2,.1)*(.4+r2),boxm(q,vec2(.55,.5),vec2(.82,.74),vec2(.01))); if(st==4){ float sh=step(.62,fract(q.y*6.)); room=mix(vec3(.6,.52,.42),mix(vec3(.16,.1,.07),vec3(h21(floor(q*vec2(26.,6.))+id),h21(floor(q*vec2(26.,6.))+id+3.),h21(floor(q*vec2(26.,6.))+id+9.))*.3+vec3(.34,.3,.25)*h21(floor(q*vec2(26.,6.))+id+5.),step(fract(q.y*6.),.55)),.85); } }
    float lamp=exp(-length(hp-vec3(cell.x*.5,cell.y*.95,rdp*.5))*.42); float litR=st==4?1.:step(st==1?.55:.52,r1); vec3 lc=mix(vec3(1.,.66,.36),vec3(.85,.92,1.),step(st==1?.45:.8,r3));
    vec3 inDay=room*(1.-hz*.72)*uAmb*.32; vec3 inNight=room*lc*lamp*2.1*litR; float on=max(uNight,st==4?.42:st==1?.12:0.); vec3 inner=inDay*(1.-uNight*.9)+inNight*on;
    // curtains and blinds
    if(st!=4){ float cu=st==1?0.:step(.45,r2)*(1.-smoothstep(.0,.02,min(gp.x,gs.x-gp.x)-gs.x*(.08+.16*r3))); float bl=step(.7,r3)*step(1.-r1*.75,gp.y/gs.y); float cl=max(cu,bl); vec3 cc=mix(vec3(.5,.47,.41),vec3(.36,.37,.36),r1)*(.8+.2*sin(gp.x*70.)*(1.-bl))*(bl>.5?.75+.25*step(.35,fract(gp.y*16.)):1.); inner=mix(inner,cc*(uAmb*.45*(1.-uNight*.9)+lc*litR*on*.5),cl*(1.-far)); }
    float fres=pow(1.-clamp(dot(V,No),0.,1.),4.); inner*=1.-.8*fres;
    vec3 gl=st==1?mix(vec3(.2,.27,.3),mix(vec3(.3,.31,.3),vec3(.13,.2,.25),step(.5,fract(seed*2.3))),fract(seed*3.7)):vec3(.13,.145,.15);
    float win=mix(open*inside,area,far), rev=open*(1.-inside)*(1.-far); float glassM=win*(1.-frame);
    diffuseColor.rgb=mix(mix(diffuseColor.rgb,reveal,rev),fc,win*frame); diffuseColor.rgb=mix(diffuseColor.rgb,gl,glassM);
    vec3 avg=mix(vec3(.3,.27,.23)*uAmb*.2,lc*.42*mix(.45,litR,.6)*on,uNight); gEmis=mix(inner,avg,far)*glassM; gRough=mix(gRough,.045,glassM); gMetal=glassM; gRough=mix(gRough,.45,win*frame);
    gN=mix(gN,(vec2(r1,r2)-.5)*(st==1?.022:.03)+(vec2(vn(vWp.xy*.8+vWp.z),vn(vWp.zy*.8+vWp.x))-.5)*.012,win); gN+=1e-5;
  } else if(st==5){ gEmis=base*(.2+3.2*uNight); diffuseColor.rgb=base*.7; gRough=.35; }
  else if(st==6){ gEmis=base*9.*uNight; gRough=.3; }
  else if(st==42){ gEmis=base*(.1+1.5*uNight); gRough=.6; }
  else if(st==8){ diffuseColor.rgb*=(.8+.3*macro); float gum=smoothstep(.8,.86,vn(vWp.xz*6.3)); diffuseColor.rgb*=1.-.13*gum; float pud=smoothstep(.5,.66,vn(vWp.xz*.3+3.)); float wt=uWet*(.5+.5*pud); diffuseColor.rgb*=1.-.45*wt; gRough=mix(gRough,.12,wt*.85); gN*=1.-pud*uWet; }
  else if(st==10){ float wetS=smoothstep(-1.0,-1.75,vWp.y); diffuseColor.rgb*=mix(1.,.5,wetS)*(.88+.2*macro); gRough=mix(gRough,.25,wetS); }
  else if(st==11){ float fw=fwidth(vDat.x*3.2), k=vDat.x*3.2; float on=1.-smoothstep(.3,1.,fw); diffuseColor.rgb*=.86+.16*sin(k*6.283)*on; gMetal=.25; gUv=vDat.xy; gN=vec2(cos(k*6.283)*.62*on,0.)+1e-5; diffuseColor.rgb*=1.-.3*smoothstep(.55,.85,vn(vec2(vDat.x*2.,vDat.y*.3+seed*9.))); }
  else if(st==18){ gMetal=.55; }
  else if(st==17){ float gr=smoothstep(.55,.8,No.y+.2*macro); vec4 G=mix(texture(tAlb,vec3(vWp.xz*.05,5.)),texture(tAlb,vec3(vWp.xz*.3,5.)),.5); diffuseColor.rgb=mix(vec3(.33,.27,.21)*texture(tAlb,vec3(wuv*.05,7.)).rgb*2.,base*G.rgb*2.,gr);  if(seed>.05){ float sd=smoothstep(.3,.7,seed+(vn(vWp.xz*.35)-.5)*.5)*(1.-smoothstep(.0,.42,vWp.y+(macro-.5)*.5+(vn(vWp.xz*.9)-.5)*.3))*smoothstep(.75,.93,No.y); vec4 D=texture(tAlb,vec3(vWp.xz*.4,6.)); vec3 sc3=vec3(.67,.51,.27)*mix(D.rgb*2.,vec3(1.),.35)*(.88+.2*macro); float wetS=smoothstep(-1.0,-1.6,vWp.y); sc3*=mix(1.,.5,wetS); diffuseColor.rgb=mix(diffuseColor.rgb,sc3,sd); gRough=mix(gRough,mix(.95,.25,wetS),sd); gN*=1.-.7*sd; } }
  else if(st>=20){ vec2 q=vDat.xy; float fz=length(fwidth(wuv)); float fine=1.-smoothstep(.004,.02,fz), mid=1.-smoothstep(.02,.12,fz);
    if(st==20){ vec2 t=wuv*260.; float wv=sin(t.x)*sin(t.y); diffuseColor.rgb=mix(base,diffuseColor.rgb,.45)*(1.+.13*wv*fine)*(.9+.2*vn(wuv*9.)); gRough=.96; gH=wv*.0006*fine; vec3 v=normalize(cameraPosition-vWp); diffuseColor.rgb*=1.+.35*pow(1.-abs(dot(v,No)),3.); }
    else if(st==21){ bool fl=an.y>.9; vec2 p=fl?vWp.zx:(vCell.y>0.&&abs(No.y)<.5?vec2(vWp.y,dot(vWp.xz,vec2(1.))):wuv); vec2 c=vec2(p.x/1.25,p.y/.135); float row=floor(c.y); c.x+=h21(vec2(row,3.))*3.; vec2 id=vec2(floor(c.x),row), f=fract(c); float t=fl?h21(id):.5; vec2 g=vec2(p.x*2.2+t*17.,p.y*38.+t*9.); float gr=vn(g+vec2(0.,vn(g*.35)*2.6))*.6+vn(g*vec2(2.,4.))*.25*fine+vn(vec2(p.x*.7,p.y*7.)+t*5.)*.3; diffuseColor.rgb=base*(.62+.55*gr)*(.78+.44*t); if(fl){ float e=min(min(f.x,1.-f.x)*1.25,min(f.y,1.-f.y)*.135); diffuseColor.rgb*=mix(1.,.45+.55*smoothstep(.0008,.0028,e),mid); } gRough=.3+.22*gr; }
    else if(st==22){ diffuseColor.rgb=mix(base,diffuseColor.rgb,.35); gRough=.9; }
    else if(st==35){ float s=fract(wuv.x/.16); float l=smoothstep(.47,.5,abs(s-.5)+.02); vec2 c=vec2(fract(wuv.x/.16)-.5,fract(wuv.y/.24+floor(wuv.x/.16)*.5)-.5); float d=length(c*vec2(1.,1.4)); float m=smoothstep(.3,.28,d)-smoothstep(.2,.18,d)+smoothstep(.09,.07,d)+l; diffuseColor.rgb=mix(base,diffuseColor.rgb,.3)*mix(1.,.8,clamp(m,0.,1.)*mid); gRough=.82; }
    else if(st==23||st==37){ vec2 z=st==23?vec2(.45):vec2(.2,.1); vec2 c=wuv/z; if(st==37) c.x+=floor(c.y)*.5; vec2 f=fract(c); float t=h21(floor(c)); vec2 e2=min(f,1.-f)*z; float e=min(e2.x,e2.y), g=st==23?.004:.002; float m=mix(1.,smoothstep(g*.5,g*1.2+fz*.7,e),1.-smoothstep(z.y*.05,z.y*.2,fz)); t=mix(t,.5,1.-mid); diffuseColor.rgb=mix(base*.55,base*(.93+.1*t)*(st==23?.9+.18*vn(wuv*5.+t*9.):1.),m); gRough=mix(.85,st==23?.22:.12,m); gUv=wuv; gN=(vec2(t,fract(t*7.))-.5)*.03*m; }
    else if(st==24){ vec2 p=wuv+seed*3.; float v=abs(vn(p*1.7+vn(p*3.1)*2.2)-.5); float a=1.-smoothstep(0.,.028,v), v2=abs(vn(p*5.+vn(p*7.)*1.5)-.5); diffuseColor.rgb=base*(1.-.2*a*vn(p*2.3+5.)-.07*(1.-smoothstep(0.,.03,v2)))*(.92+.14*vn(p*2.)); if(an.y>.9&&vCell.x<.5&&vWp.y<.6){ vec2 f=fract(wuv/.8); float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y))*.8; diffuseColor.rgb*=mix(1.,.6+.4*smoothstep(.001,.004,e),mid); } gRough=.13; }
    else if(st==25){ gRough=.6; float b=step(.72,q.y/.26)-step(.8,q.y/.26); diffuseColor.rgb=mix(base,vec3(.7,.58,.3),clamp(b,0.,1.)*.6*step(.4,h21(floor(base.rg*999.)))); }
    else if(st==26){ float t=uTime*.6+seed*30.; vec2 u=q; float sc2=floor(t*.35+seed*7.); vec3 a=.5+.5*cos(vec3(0.,2.1,4.2)+sc2*2.4+u.y*2.), b=.5+.5*cos(vec3(1.,3.,5.)+sc2*1.7); float hill=step(u.y,.35+.1*sin(u.x*7.+sc2)+.06*sin(u.x*17.+t*.3)); vec3 p=mix(mix(vec3(.25,.45,.7),a,.45),b*.35,hill); float man=smoothstep(.16,.13,length((u-vec2(.5+.12*sin(t*.7),.5))*vec2(1.6,1.)))+boxm(u,vec2(.38+.12*sin(t*.7),0.),vec2(.62+.12*sin(t*.7),.38),vec2(.01)); p=mix(p,vec3(.55,.36,.26)*(.6+.6*b),clamp(man,0.,1.)*step(.5,fract(sc2*.37))); p=mix(p,vec3(.75,.12,.1),boxm(u,vec2(.04,.05),vec2(.6,.14),vec2(.003))*step(.35,fract(sc2*.61))); p*=.85+.15*sin(u.y*500.)*fine; gEmis=p*(.85+.15*sin(t*9.))*1.15; diffuseColor.rgb=vec3(.01); gRough=.1; }
    else if(st==27){ float s1=h21(vec2(seed*91.,3.)), s2=h21(vec2(seed*37.,5.)), s3=h21(vec2(seed*13.,9.)); vec2 u=q; vec3 a=.5+.45*cos(6.28*(vec3(0.,.12,.3)+s1)), b=.45+.4*cos(6.28*(vec3(0.,.3,.6)+s2)), c; if(s3<.4){ float h=.42+.12*sin(u.x*5.+s1*9.)+.05*sin(u.x*13.+s2*9.); c=mix(mix(vec3(.95,.72,.45),vec3(.35,.5,.62),smoothstep(.4,1.,u.y)),mix(a*.5,vec3(.12,.2,.2),.4),smoothstep(h+.01,h-.01,u.y)); c=mix(c,mix(b*.5,vec3(.1,.13,.1),.5),smoothstep(.01,-.01,u.y-.22-.06*sin(u.x*4.+s3*30.))); c=mix(c,vec3(1.,.9,.65),smoothstep(.09,.08,length((u-vec2(.3+.4*s1,.72))*vec2(1.2,1.)))); } else if(s3<.75){ c=vec3(.88,.84,.76); for(int i=0;i<5;i++){ float k=float(i); vec2 p=vec2(h21(vec2(k,s1*9.)),h21(vec2(k+4.,s2*9.))); float r=.08+.2*h21(vec2(k,s3*7.)); vec3 cc=mix(a,b,h21(vec2(k,2.)))*.8; float m=mod(k,2.)<.5?smoothstep(r,r-.008,length(u-p)):boxm(u,p-r,p+r*vec2(.4,1.),vec2(.004)); c=mix(c,cc,m*.9); } } else { float n=vn(u*4.+s1*30.+vn(u*9.)*2.); c=mix(a,b,n); c=mix(c,vec3(.95,.9,.8),smoothstep(.62,.7,vn(u*7.+s2*20.))); } c*=.85+.2*vn(u*160.); diffuseColor.rgb=c*c*.85; gRough=.55; }
    else if(st==28){ float h=h21(floor(base.rg*511.)+floor(vWp.xz*5.)); float y=fract(q.y*(q.y>1.?1.:4.)); vec3 c2=mix(vec3(.85,.82,.74),vec3(.9,.7,.15),step(.6,h)); float bnd=step(.32,y)-step(.66,y); diffuseColor.rgb=mix(base,c2,bnd*.85*mid); float tx=step(.45,h21(floor(vec2(dot(wuv,vec2(70.,0.)),wuv.y*110.))))*bnd*step(.42,y)*step(y,.56); diffuseColor.rgb=mix(diffuseColor.rgb,base*.35,tx*fine); gRough=.32; }
    else if(st==29){ float n=vn(wuv*420.)*fine+.5*(1.-fine); diffuseColor.rgb=mix(base,diffuseColor.rgb,.6)*(.72+.56*n); gRough=1.; }
    else if(st==30){ float y=vWp.y/.17, f=fract(y); float w=fwidth(y); float on=1.-smoothstep(.25,.8,w); diffuseColor.rgb=mix(base,diffuseColor.rgb,.55)*(1.-.45*smoothstep(.12,.0,f)*on)*(.93+.12*h21(vec2(floor(y),seed*9.))); diffuseColor.rgb*=(.86+.2*macro)*(.72+.28*smoothstep(.1,1.2,vWp.y)); gH=0.; gUv=vec2(dot(vWp.xz,vec2(1.)),vWp.y); gN=vec2(0.,-.22*on)+1e-5; gRough=.62; }
    else if(st==31){ diffuseColor.rgb*=(.84+.24*macro)*(.7+.3*smoothstep(.1,1.4,vWp.y)); }
    else if(st==32){ gRough=.3; diffuseColor.rgb=base*(.97+.06*vn(wuv*14.)); }
    else if(st==33){ gRough=.2+.1*vn(wuv*vec2(4.,60.)); gMetal=.92; }
    else if(st==34){ gEmis=base*(gIn>.5?mix(.5,3.4,max(uNight,.35)):3.); gRough=.4; }
    else if(st==36){ float f=sin(dot(vWp.xz,vec2(1.))*70.); diffuseColor.rgb=base*(.86+.14*f*mid); gRough=.95; gEmis=base*(uAmb*.12+uSunCol*.05)*(1.-uNight*.8); }
    else if(st==38){ vec2 u=abs(q-.5)*2.; float e=max(u.x,u.y); vec2 g=q*vec2(9.,7.); vec2 f=abs(fract(g)-.5); float dm=step(f.x+f.y,.3), dm2=step(f.x+f.y,.15); vec3 c=mix(base,vec3(.78,.7,.55),dm*.8); c=mix(c,base*.3,dm2); c=mix(c,vec3(.75,.68,.54),step(.86,e)-step(.9,e)); c=mix(c,base*.45,step(.9,e)); diffuseColor.rgb=c*(.75+.45*vn(wuv*300.)*fine+.2*(1.-fine)); gRough=1.; }
    else if(st==39){ gRough=.04; gMetal=.95; diffuseColor.rgb=vec3(.72,.76,.76); }
    else if(st==40){ vec2 f=fract(wuv/.6); float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y))*.6; diffuseColor.rgb=mix(base,diffuseColor.rgb,.3)*mix(1.,.72+.28*smoothstep(.004,.012,e),mid); gRough=.95; }
    else if(st==41){ vec2 g=vec2(q.x*26.,q.y*6.); float ln=step(.25,fract(g.y))*step(fract(g.y),.7); float ch=step(.4,vn(vec2(g.x*2.5,floor(g.y)*9.+seed*40.)))*step(.35,vn(q*vec2(120.,60.)))*ln*step(.06,q.x)*step(q.x,h21(vec2(floor(g.y),seed))*.5+.45); diffuseColor.rgb=mix(base*(.9+.4*vn(q*9.)),vec3(.82,.8,.72),ch*.85); gRough=.9; }
  }
  else if(st==0){ diffuseColor.rgb=mix(base,diffuseColor.rgb,.55); gRough=min(gRough,.72); gN*=.35; }
`);
// Buildings and props have no underside, so cast shadows from the lit faces; otherwise shadows detach from their base.
cityMat.shadowSide = THREE.FrontSide;

/** Clear window panes for buildings you can walk into. */
export const paneMat = new THREE.MeshStandardMaterial({ color: 0x1a2422, roughness: .04, metalness: 0, transparent: true, opacity: .17, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.2 });

/** Roads: markings are analytic so they stay sharp. aData = (across, along, length, type). */
export const roadMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), 'road2', '', /* glsl */`
  float u=vDat.x, v=vDat.y, len=vDat.z; int ty=int(vDat.w+.5); vec2 P=vWp.xz; gUv=P*.5;
  vec4 A=texture(tAlb,vec3(gUv,3.)), A2=texture(tAlb,vec3(P*.061+.3,3.)), Nn=texture(tNrm,vec3(gUv,3.));
  float n=vn(P*.18), n2=vn(P*3.1), n3=vn(P*.9+20.); vec3 asp=vec3(.105,.104,.102)*A.rgb*2.*mix(vec3(1.),A2.rgb*2.,.8); gRough=A.a; gN=(Nn.xy*2.-1.)*.75;
  // repair patches, tar-sealed cracks, oil along the lane centre, polished wheel tracks
  vec2 pc=floor(P/vec2(5.3,7.1)); float ph=h21(pc); vec2 pf=fract(P/vec2(5.3,7.1)); float pat=step(.87,ph)*boxm(pf,vec2(.12,.2),vec2(.62,.8),vec2(.006)); asp*=1.-.34*pat; // cracks run along and across the lane in jagged lines of limited length, with alligator patches where the surface has given way
  vec2 cc=floor(vec2(P.x/4.7,P.y/11.)), cf=vec2(P.x-(cc.x+.5)*4.7,fract(P.y/11.)); float ch=h21(cc+3.), jag=(vn(vec2(P.y*.9,ch*40.))-.5)*1.5+(vn(vec2(P.y*5.,ch*9.))-.5)*.22; float cr=(1.-smoothstep(.004,.016,abs(cf.x+jag-(ch-.5)*2.)))*step(.62,ch)*smoothstep(.02,.1,cf.y)*smoothstep(.98,.8,cf.y);
  vec2 dc=floor(vec2(P.x/13.,P.y/6.3)), df=vec2(fract(P.x/13.),P.y-(dc.y+.5)*6.3); float dh=h21(dc+11.), jg=(vn(vec2(P.x*.9,dh*31.))-.5)*1.3+(vn(vec2(P.x*5.,dh*7.))-.5)*.2; cr=max(cr,(1.-smoothstep(.004,.014,abs(df.y+jg)))*step(.72,dh)*smoothstep(.1,.25,df.x)*smoothstep(.9,.7,df.x));
  vec2 ac=floor(P/9.); float ap=smoothstep(.3,.2,length(fract(P/9.)-.5)+(n2-.5)*.12)*step(.93,h21(ac+7.)); if(ap>.01){ vec2 q=P*5.; vec2 ip=floor(q), fr=fract(q); float d1=9., d2=9.; for(int i=0;i<9;i++){ vec2 o=vec2(float(i%3)-1.,float(i/3)-1.); vec2 e=o+vec2(h21(ip+o),h21(ip+o+31.))-fr; float dd=dot(e,e); if(dd<d1){d2=d1;d1=dd;}else d2=min(d2,dd); } cr=max(cr,(1.-smoothstep(.02,.09,sqrt(d2)-sqrt(d1)))*ap*.8); }
  asp*=1.-.5*cr; gRough=mix(gRough,.7,cr*.5);
  float mark=0., yel=0.; float wu=fwidth(u)+.001, wv=fwidth(v)+.001;
  #define LINE(p,c,h,w) (1.-smoothstep(h-w*.5,h+w*.5+.01,abs((p)-(c))))
  if(ty!=1){
    float d=min(v,len-v), au=abs(u); float mid=ty==2?1.:smoothstep(5.,5.2,d); yel=(LINE(au,.16,.055,wu))*mid;
    mark=max(mark, LINE(au,(ty==2?6.9:5.35),.06,wu)*mid*(ty==2?1.:step(.45,fract(v/5.))));
    if(ty==0){
      float cw=smoothstep(1.2-wv,1.2+wv,d)*(1.-smoothstep(4.-wv,4.+wv,d))*step(au,7.4); float ss=fract(u/1.1), fw=fwidth(u/1.1); mark=max(mark,cw*mix(smoothstep(.0,.08+fw,ss)*(1.-smoothstep(.55,.63+fw,ss)),.55,smoothstep(.4,1.,fw)));
      bool app=(v<len*.5)?(u<0.):(u>0.); if(app) mark=max(mark,LINE(d,4.95,.22,wv)*step(au,5.3)*step(.2,au));
      asp*=1.-.5*smoothstep(7.55,7.95,au)*(.6+.4*n2);
    }
    float tr=min(abs(au-2.3),abs(au-3.9)); asp*=1.+.14*(1.-smoothstep(.1,.55,tr)); gRough-=.12*(1.-smoothstep(.1,.5,tr)); asp*=1.-.3*(1.-smoothstep(.0,.5,abs(au-3.1)))*smoothstep(.35,.7,vn(vec2(u*1.5,v*.22)));
    vec2 mh=vec2(au-1.6,mod(v,37.)-18.); float mr=length(mh); if(ty==0&&u>0.){ float mc=1.-smoothstep(.33,.34,mr); float rg=smoothstep(.29,.3,mr)*mc; asp=mix(asp,vec3(.09,.085,.08)*(.7+.6*step(.5,fract(mh.x*9.))*step(.5,fract(mh.y*9.))),mc); asp*=1.-.6*rg; gRough=mix(gRough,.45,mc); gMetal=.6*mc; mark*=1.-mc; }
  }
  float wear=smoothstep(.18,.6,A.r*.9+n2*.35-.12)*(.62+.38*n); diffuseColor.rgb=mix(asp,vec3(.6,.6,.57)*(.75+.5*A.r),mark*wear); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.4,.06)*(.75+.5*A.r),yel*wear);
  float pud=smoothstep(.45,.62,vn(P*.11+5.)); float wet=uWet*(.45+.55*pud); diffuseColor.rgb*=1.-.55*wet; gRough=mix(gRough,.04,wet*.92); gN*=1.-.95*pud*uWet; gN+=1e-5;
`);

/** Water with procedural ripples; the environment map gives it the sky's colour. */
const water = (flat: boolean, pond = false) => {
  const m = new THREE.MeshStandardMaterial({ color: 0x06323b, roughness: .08, metalness: 0 }); if (flat) m.defines = { ...m.defines, FLATSEA: '' }; if (pond) { m.defines = { ...m.defines, POND: '' }; m.transparent = true; m.opacity = .86; }
  m.customProgramCacheKey = () => 'water3';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; uniform sampler2D uCoast;\n${NOISE}
      float wh(vec2 p){ float t=uTime; vec2 q=p+vec2(vn(p*.08+t*.05),vn(p*.08-t*.04))*6.; return vn(q*.13+vec2(t*.2,t*.09))*1.7+vn(q*vec2(.42,.55)-vec2(t*.33,-t*.18))*.62+vn(q*1.3+vec2(-t*.5,t*.55))*.2+vn(q*3.7+vec2(t*.9,t*.4))*.055; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 cu=(vWp.xz-vec2(${COAST.x0}.,${COAST.z0}.))/vec2(${COAST.w}.,${COAST.h}.); float sx=(cu.x>0.&&cu.y>0.&&cu.x<1.&&cu.y<1.)?(.502-texture2D(uCoast,cu).r)*191.:95.; 
#ifdef FLATSEA
sx=95.;
#endif
float inZ=1.-smoothstep(70.,90.,sx); float sh=(1.-smoothstep(0.,72.,sx))*inZ; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.09,.36,.35),sh*.8);
        float wob=vn(vWp.xz*.08)*7.+vn(vWp.xz*.35)*1.6; float fo=sin(sx*.32+uTime*.7+wob); float lace=smoothstep(.35,.75,vn(vWp.xz*1.1+wob)*.6+vn(vWp.xz*4.3)*.4); float foam=smoothstep(.55,1.,fo)*(1.-smoothstep(4.,40.,sx))*inZ*step(-16.,sx)*lace; float crest=smoothstep(1.98,2.25,wh(vWp.xz))*.45*smoothstep(.3,.8,lace)*(1.-smoothstep(40.,190.,length(cameraPosition-vWp))); foam=max(foam,crest*(1.-sh)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86),foam*.9);
#ifdef POND
foam=0.; diffuseColor.rgb=mix(vec3(.05,.1,.065),vec3(.085,.13,.07),vn(vWp.xz*.4));
#endif`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.7,foam);')
      .replace('#include <normal_fragment_maps>', `float dist=length(cameraPosition-vWp), e=.16, k=.62/(1.+dist*.011);
#ifdef POND
k*=.16;
#endif
 float h0=wh(vWp.xz); vec3 nw=normalize(vec3(-(wh(vWp.xz+vec2(e,0.))-h0)/e*k,1.,-(wh(vWp.xz+vec2(0.,e))-h0)/e*k)); normal=normalize(mat3(viewMatrix)*warpDir(nw,vWp.xz));`);
  };
  return m;
};
export const waterMat = water(false);
export const pondMat = water(false, true);
/** The same sea in drawn coordinates, for the open ocean where the warp would fold over. */
export const oceanMat = water(true);

/** Leaves: alpha-cut cards lit with crown normals plus light shining through. */
export function makeLeafMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: leafAtlas(), alphaTest: .42, side: THREE.DoubleSide, roughness: .92, envMapIntensity: .55, vertexColors: true }); m.customProgramCacheKey = () => 'leaf2'; m.shadowSide = THREE.DoubleSide;
  const sway = `float am=max(0.,position.y-2.)*.011+length(position.xz)*.012; float ph=uTime*1.25+dot(instanceMatrix[3].xz,vec2(.2,.31)); transformed.x+=sin(ph+position.y*.3)*am; transformed.z+=cos(ph*.83+position.x)*am; transformed.y+=sin(ph*2.3+position.x*2.+position.z)*length(position.xz)*.012;`;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>\n${sway}`);
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'if(vColor.r>1.6){ diffuseColor.rgb=(dot(diffuseColor.rgb,vec3(.3,.6,.1))*.8+.055)*vColor.rgb; } else {\n#include <color_fragment>\n}').replace('#include <common>', '#include <common>\nuniform vec3 uSunDir,uSunCol; uniform float uNight;').replace('#include <normal_fragment_maps>', 'normal=normalize(vNormal);').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse*=vec3(.66,.64,.42);').replace('#include <emissivemap_fragment>', 'vec3 Ls=normalize((viewMatrix*vec4(uSunDir,0.)).xyz); float bk=max(0.,dot(normalize(-vViewPosition),Ls)); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.15,1.1,.45)*uSunCol*(.05+.22*bk*bk);'); };
  return m;
}

/** Additive light pools on the ground beneath lamps and in front of headlights. */
export function makePoolMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: U.uNight }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: VIEW_GLSL + `varying vec2 vUv; varying vec3 vC; void main(){ vUv=uv; vC=vec3(1.);
      #ifdef USE_INSTANCING_COLOR
      vC=instanceColor;
      #endif
      vec4 p=vec4(position,1.);
      #ifdef USE_INSTANCING
      p=instanceMatrix*p;
      #endif
      gl_Position=projectionMatrix*viewPos((modelMatrix*p).xyz); }`,
    fragmentShader: `uniform float uNight; varying vec2 vUv; varying vec3 vC; void main(){ float d=length(vUv-.5)*2.; float a=pow(max(0.,1.-d),2.); gl_FragColor=vec4(vC*a*uNight,1.); }`,
  });
}
