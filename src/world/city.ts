import * as THREE from 'three';
import { GeoBuilder, S, sendOnce } from './geo';
import { Frame, Kit, Place, Door, RoomKind, Shell, buildHouse, buildShop } from './interior';
import { CORE_D, CORE_W, LOGGIA, buildCore, roofLife } from './stairs';
import { condenser, frontage, pole, wires, kerb } from './street';
import { paneMat, cityMat, roadMat, waterMat, pondMat, oceanMat, makePoolMaterial, U } from './materials';
import { ADJ, AIR, Block, EDGES, ISLAND, NODES, PARK_LANE, PLACES, ROAD_HALF, PROMENADES, XS, ZS, promenadeRect, hasLight, lightFor, makeBlocks, nodeX, nodeZ, Pt } from './layout';
import { VIEW_GLSL } from './warp';
import { coast, groundAt, noise, onPlate, sandy } from './land';
import { Physics, RAPIER, GRP, groups, SEA } from '../core/physics';
import { mulberry, pick, range, Rng, smooth, clamp } from '../core/math';
import { Foliage } from './foliage';
import { TOUCH, addBlock } from '../systems/lean';
import { gate, painted, promenade, quarterBlock, quarterOf, railClear, railway, scramble, streetTree, tower } from './quarters';
import { SIGNS, signAtlas, signIndex, signUV } from './signs';

export interface ParkSpot { x: number; z: number; yaw: number }
export interface Footprint { x: number; z: number; w: number; d: number; h: number; kind: string }
interface Prop { body: RAPIER.RigidBody; mesh: THREE.InstancedMesh; i: number; home: THREE.Matrix4 }

const PASTEL = ['#d9b8a2', '#d8c9a3', '#a9bfb4', '#cfa28c', '#b4c3c6', '#d6d0c2', '#c9aea5', '#bcc4a8'];
const BRICK = ['#86503d', '#9a7359', '#74493c', '#a8957c', '#7c4334', '#96705a', '#6a5046'];
const CONCR = ['#a39e94', '#8f8c86', '#b3aa9a', '#99938a', '#a8a49d'];
const TOWER = ['#5b6b73', '#8a8f91', '#3f4d55', '#b7b2a6', '#6d7f86', '#a59a8a'];
const HOUSE = ['#d8d0bf', '#c4b394', '#a9b8b4', '#c79f84', '#aeb69b', '#d3bd90', '#c9ccc8'];
const ROOFS = ['#9a4f38', '#84432f', '#5a5a5c', '#8a6248', '#6a4a3c'];

const i0 = (r: Rng) => (r() < .5 ? 0 : 1);
/** What you find behind each kind of sign. */
const INSIDE: Record<string, RoomKind> = { PELICANO: 'bar', 'CAFE MAREA': 'cafe', 'LUNA DINER': 'cafe', 'CORAL HOTEL': 'hotel', 'HOTEL ZENIT': 'hotel', 'VINYL 88': 'music', 'TACO SOL': 'cafe', 'AGAVE BAR': 'bar', OPTICA: 'clothes', 'PALMERA BANK': 'bank', ARMERIA: 'guns', 'KAMOME MART': 'mart', 'らーめん 潮': 'ramen', HOSPITAL: 'hospital', POLICIA: 'police', 'MOTEL ROSADO': 'hotel', 'SURF & CO': 'clothes', 'BODEGA 24': 'mart', 'CINE ASTRO': 'cinema', FARMACIA: 'mart', LAVANDERIA: 'laundry', 'CLUB ORILLA': 'bar', VILLA: 'villa', '居酒屋 灯': 'izakaya', 'ゲーム ピコ': 'arcade', 'カラオケ 星': 'karaoke', '理容ハマ': 'barber', 'なぎさ書店': 'books', 'JIM KAIZO': 'gym', '港商事': 'office', 'アオバ塾': 'school', '花 すみれ': 'florist', 'パン工房 ムギ': 'bakery', 'PALMERA AIRPORT': 'terminal', '倉庫 7': 'depot' };
const UPSTAIRS = ['PELICANO', 'AGAVE BAR', 'VINYL 88', 'CAFE MAREA', 'SURF & CO', '居酒屋 灯', 'ゲーム ピコ', 'カラオケ 星', '理容ハマ', 'なぎさ書店', 'JIM KAIZO', '港商事', 'アオバ塾'];
const SHOPFRONTS = Object.keys(INSIDE).filter(n => !['HOSPITAL', 'POLICIA', 'PALMERA BANK', 'VILLA', 'CLUB ORILLA', 'PALMERA AIRPORT', '倉庫 7'].includes(n));
const DECKS = ['#6d6a65', '#8d8a84', '#a8a196', '#57565a', '#8a5a48', '#b9b4aa', '#6f7f6a', '#9a7560', '#c9c5bb', '#5f6c74'];
export class City {
  places: Place[] = []; /** Stair towers. */ cores: Place[] = []; /** Small things per building, streamed by `Rooms`. */ details: { x: number; z: number; r: number; draws: ((g: GeoBuilder, first: boolean) => void)[]; mesh: THREE.Mesh | null; seen: boolean }[] = []; draws: ((g: GeoBuilder, first: boolean) => void)[] = []; doors: Door[] = []; rooms: { mesh: THREE.Mesh; glass: THREE.Mesh; x: number; z: number; r: number }[] = []; private room = new GeoBuilder(); private glass = new GeoBuilder();
  shell(g: GeoBuilder): Shell { return { g, room: this.room, glass: this.glass, ph: this.ph, doors: this.doors, places: this.places, later: d => this.draws.push(g => { const a = g.cel.length; d(g); for (let i = a; i < g.cel.length; i += 2) g.cel[i] = 0; }) }; }
  /** Room walls are kept apart from the street mesh: they never cast sun shadows and are hidden when far away. */
  private flushRooms() { if (this.room.empty) return; const rm = this.room; for (let i = 0; i < rm.cel.length; i += 2) rm.cel[i] = 0; const mesh = this.add(rm, false)!, glass = this.add(this.glass, false, paneMat)!; glass.receiveShadow = false; glass.renderOrder = 3; rm.clear(); this.glass.clear(); const s = mesh.geometry.boundingSphere!; this.rooms.push({ mesh, glass, x: s.center.x, z: s.center.z, r: s.radius }); this.room = new GeoBuilder(); this.glass = new GeoBuilder(); }
  group = new THREE.Group(); blocks: Block[] = makeBlocks(); parking: ParkSpot[] = []; footprints: Footprint[] = [];
  ramps: { x: number; z: number; r: number }[] = [];
  benches: { x: number; z: number; yaw: number }[] = [];
  private props: Prop[] = []; lamps: number[][] = []; private lights!: THREE.InstancedMesh; private lightInfo: { n: number; h: boolean; k: number }[] = []; private lightT = 0;
  foliage = new Foliage(); private cur: Block | null = null;
  private wheel = new THREE.Group(); /** Moving pictures, drawn by `Sights`. */ screenCanvas = Object.assign(document.createElement('canvas'), { width: 1536, height: 384 }); screenTex!: THREE.CanvasTexture; private scr = { p: [] as number[], n: [] as number[], u: [] as number[], i: [] as number[] }; private scrMat!: THREE.MeshStandardMaterial; private signPos: number[] = []; private signUv: number[] = []; private signNor: number[] = []; private signIdx: number[] = [];
  private frames = new GeoBuilder();
  private signMat!: THREE.MeshStandardMaterial; private beacon = new THREE.Group();
  private spots = new Map<string, [number, number, number][]>();

  constructor(public ph: Physics, scene: THREE.Scene) { scene.add(this.group); }

  add(b: GeoBuilder, cast = true, mat: THREE.Material = cityMat) {
    if (b.empty) return; const m = new THREE.Mesh(sendOnce(b.buildSmall()), mat); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; if (TOUCH) addBlock(m); this.group.add(m); return m;
  }
  async build(progress: (p: number) => Promise<void>) {
    this.ground(); this.roads(); this.coast(); await progress(.15);
    let k = 0;
    for (const b of this.blocks) { this.block(b); if (++k % 20 === 0) await progress(.15 + .65 * k / this.blocks.length); }
    this.cur = null; this.airfield(); this.flushRooms(); railway(this); { const g = new GeoBuilder(); tower(this, g); scramble(g); for (const [x, z] of [[300, 250], [400, 250], [350 - 50, 450]]) gate(this, new Kit(g, new Frame(x, .1, z, 0), .3), 17.4, '龍門街'); this.add(g); } this.terrain(); this.promenades(); this.foliage.build(this.group); this.trafficLights(); this.makePools(); this.makeProps(); this.makeSigns(); await progress(.9);
  }

  // ---- ground, roads, coast -------------------------------------------------
  private ground() {
    const p = this.ph, g = new GeoBuilder();
    p.box(-11, -5, 0, 1058, 10, 1040); // mainland, top at y=0
    g.quad([-540, -.06, 520], [518, -.06, 520], [518, -.06, -540], [-540, -.06, -540], '#62713f', S.GRASS, 0, 1058, 1060);
    g.quad([-540, -9, 520], [518, -9, 520], [518, -.06, 520], [-540, -.06, 520], '#7d7a73', S.ROOF);
    p.box((ISLAND.x0 + ISLAND.x1) / 2, -5, (ISLAND.z0 + ISLAND.z1) / 2, ISLAND.x1 - ISLAND.x0, 10, ISLAND.z1 - ISLAND.z0);
    g.box((ISLAND.x0 + ISLAND.x1) / 2, -9, (ISLAND.z0 + ISLAND.z1) / 2, ISLAND.x1 - ISLAND.x0, 8.95, ISLAND.z1 - ISLAND.z0, '#8f8a80', { style: S.ROOF, top: '#5d7a3c', topStyle: S.GRASS });
    p.box(0, -13, 0, 6000, 8, 6000); // sea floor, top at -9
    this.add(g, false);
  }
  private roadQuad(g: GeoBuilder, x0: number, z0: number, x1: number, z1: number, horizontal: boolean, type: number) {
    const w = new THREE.Color(1, 1, 1), len = horizontal ? x1 - x0 : z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const v = (x: number, z: number) => horizontal ? g.vert([x, 0, z], [0, 1, 0], w, z - cz, x - x0, len, type) : g.vert([x, 0, z], [0, 1, 0], w, -(x - cx), z - z0, len, type);
const n = Math.max(1, Math.ceil(len / 13)); for (let i = 0; i < n; i++) { const p = i / n, q = (i + 1) / n, ax = horizontal ? x0 + len * p : x0, bx = horizontal ? x0 + len * q : x1, az = horizontal ? z0 : z0 + len * p, bz = horizontal ? z1 : z0 + len * q, a = v(ax, bz); v(bx, bz); v(bx, az); v(ax, az); g.idx.push(a, a + 1, a + 2, a, a + 2, a + 3); }
  }
  private roads() {
    const g = new GeoBuilder(), r = ROAD_HALF;
    for (const n of NODES) this.roadQuad(g, nodeX(n) - r, nodeZ(n) - r, nodeX(n) + r, nodeZ(n) + r, true, 1);
    for (const e of EDGES) {
      const x = nodeX(e.a), z = nodeZ(e.a), bridge = e.len > 200;
      if (e.horizontal) this.roadQuad(g, x + r, z - r, nodeX(e.b) - r, z + r, true, bridge ? 2 : 0); else this.roadQuad(g, x - r, z + r, x + r, nodeZ(e.b) - r, false, 0);
      if (bridge) this.bridge(x + 16, nodeX(e.b) - 22, z);
    }
    const m = this.add(g, false, roadMat); if (m) m.receiveShadow = true;
    // outer verge pavement so perimeter roads have two sides
    const v = new GeoBuilder();
    const strip = (x0: number, z0: number, x1: number, z1: number) => { v.box((x0 + x1) / 2, -.05, (z0 + z1) / 2, x1 - x0, .2, z1 - z0, '#969188', { style: S.PAVE }); this.ph.box((x0 + x1) / 2, .05, (z0 + z1) / 2, x1 - x0, .2, z1 - z0); };
    strip(-516, -516, -508, 516); strip(-508, -516, 508, -508); strip(-508, 508, 508, 516); strip(508, -516, 516, -110); strip(508, -90, 516, 90); strip(508, 110, 516, 290); strip(508, 310, 516, 516);
    strip(1068, -216, 1076, 116); strip(844, -216, 852, -110); strip(844, -90, 852, 90); strip(844, 90, 852, 91); strip(852, -216, 1068, -208); strip(852, 108, 1068, 116);
    // guard rails: west + north against the hills, south against the harbour
    const rail = (x0: number, z0: number, x1: number, z1: number, wall: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 6);
      v.beam([x0, .85, z0], [x1, .85, z1], .16, '#a9adab', S.METAL); v.beam([x0, .5, z0], [x1, .5, z1], .1, '#a9adab', S.METAL);
      for (let i = 0; i <= n; i++) v.box(x0 + (x1 - x0) * i / n, 0, z0 + (z1 - z0) * i / n, .14, .95, .14, '#8f9492');
      this.ph.box((x0 + x1) / 2, wall / 2, (z0 + z1) / 2, Math.max(.3, x1 - x0), wall, Math.max(.3, z1 - z0));
    };
    rail(-516, -516, -516, 516, 14); rail(-516, -516, 516, -516, 14); rail(-516, 516, 188, 516, 1.2); rail(841, -221, 841, -111, 1.2); rail(841, -89, 841, 89, 1.2); rail(841, 111, 841, 121, 1.2); rail(841, -221, 1087, -221, 1.2); rail(841, 121, 1087, 121, 1.2);
    this.add(v);
  }
  private bridge(x0: number, x1: number, z: number) {
    const g = new GeoBuilder(), cx = (x0 + x1) / 2, w = 9.4;
    this.ph.box(cx, -.6, z, x1 - x0 + 40, 1.2, w * 2);
    g.box(cx, -1.3, z, x1 - x0, 1.24, w * 2, '#a29d93', { style: S.ROOF });
    for (const s of [-1, 1]) {
      g.box(cx, 0, z + s * (w - .3), x1 - x0, .8, .4, '#aaa59b', { style: S.ROOF }); this.ph.box(cx, .6, z + s * (w - .3), x1 - x0, 1.2, .5);
      g.beam([x0, 1.15, z + s * (w - .3)], [x1, 1.15, z + s * (w - .3)], .12, '#d9674a');
      for (const px of [cx - 62, cx + 62]) {
        g.box(px, -10, z + s * (w + .6), 3, 52, 1.6, '#c2bdb2', { taper: .55, style: S.ROOF }); this.ph.box(px, 5, z + s * (w + .6), 3, 30, 1.6);
        g.box(px, 40, z + s * (w + .6), 1, 1, 1, '#ff3b30', { style: S.LAMP });
        for (let i = 1; i <= 7; i++) for (const d of [-1, 1]) if (Math.abs(px + d * i * 8.5 - cx) < 130) g.beam([px, 42 - i * 3, z + s * (w + .3)], [px + d * i * 8.5, .8, z + s * (w - .3)], .13, '#f4efe2');
      }
    }
    for (const px of [cx - 62, cx + 62]) g.box(px, 33, z, 1.6, 1.6, w * 2, '#efe8d8');
    for (let x = x0 + 14; x < x1; x += 34) { for (const s of [-1, 1]) this.lamp(g, x, z + s * (w - .4), 0, -s); g.box(x, -10, z, 2.4, 9, 12, '#96918a', { style: S.ROOF }); }
    this.add(g);
  }
  private coast() {
    const g = new GeoBuilder(), p = this.ph;
    const rng = mulberry(77);
    for (let z = -490; z < 500; z += 13) {
      if (Math.abs(z) < 16 || Math.abs(Math.abs(z) - 100) < 16 || Math.abs(z - 300) < 16) continue;
      if (rng() < .8) this.palm(g, 521 + rng() * 5, z, rng);
      const n = 1 + Math.floor(rng() * 2);
      for (let k = 0; k < n; k++) { const x = 534 + rng() * 26, zz = z + rng() * 9, c = pick(rng, ['#e4572e', '#1b9aaa', '#f2c14e', '#f6efe0', '#2e8b6f']);
        const y = groundAt(x, zz); g.box(x + 1.3, y + .1, zz, 1.9, .08, .85, pick(rng, ['#f6efe0', '#1b9aaa', '#e98a6d']), {});
        if (rng() < .65) { g.cyl(x, y - .25, zz, .04, .04, 2.85, 5, '#f4f1e6'); for (let s = 0; s < 8; s++) { const a = s / 8 * Math.PI * 2, b = (s + 1) / 8 * Math.PI * 2; g.tri([x, y + 2.6, zz], [x + Math.cos(b) * 1.6, y + 2, zz + Math.sin(b) * 1.6], [x + Math.cos(a) * 1.6, y + 2, zz + Math.sin(a) * 1.6], s % 2 ? c : '#fbf6ea'); g.tri([x, y + 2.58, zz], [x + Math.cos(a) * 1.6, y + 1.98, zz + Math.sin(a) * 1.6], [x + Math.cos(b) * 1.6, y + 1.98, zz + Math.sin(b) * 1.6], c); } } }
    }
    for (const z of [-380, -210, -50, 60, 190, 330, 440]) { // lifeguard huts
      const c = pick(rng, ['#e4572e', '#1b9aaa', '#f2c14e']);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(552 + a * 1.3, -.5, z + b * 1.3, .18, 2.2, .18, '#f6efe0');
      g.box(552, 1.6, z, 3.6, .15, 3.6, '#f6efe0'); g.box(552, 1.75, z, 2.4, 2, 2.4, c); g.box(552, 3.75, z, 3.4, .2, 3.4, '#fbf6ea'); g.beam([550, 1.6, z], [546.5, -.1, z], .5, '#f6efe0'); p.box(552, 1.5, z, 3, 4, 3);
    }
    // pier with arcade booths and a turning Ferris wheel
    g.box(624, -.05, 0, 216, .35, 18, '#8a6a4c', { style: S.WOOD }); p.box(624, -.2, 0, 216, 1, 18);
    p.hull([512, 0, -9, 516, .3, -9, 512, 0, 9, 516, .3, 9, 520, .3, -9, 520, .3, 9, 520, 0, -9, 520, 0, 9]);
    for (let x = 540; x < 730; x += 14) for (const s of [-1, 1]) { g.cyl(x, -10, s * 8, .35, .35, 10, 6, '#5d4836', S.BARK); if (x > 560) this.lamp(g, x, s * 8.4, 0, -s, 3.6); }
    for (const s of [-1, 1]) { g.beam([530, 1.2, s * 8.8], [731, 1.2, s * 8.8], .12, '#f6efe0'); p.box(631, .8, s * 8.9, 202, 1.3, .2); }
    const booths = ['TACO SOL', 'SURF & CO', 'CINE ASTRO', 'LUNA DINER'];
    booths.forEach((n, i) => { const x = 585 + i * 19, s = i % 2 ? 1 : -1; g.box(x, .3, s * 5.6, 8, 3.2, 4.6, PASTEL[i], { style: S.SHOP, cell: 4, floor: 3.2 }); g.box(x, 3.5, s * 5.6, 8.8, .25, 5.6, '#e4572e'); p.box(x, 2, s * 5.6, 8, 4, 4.6); this.sign(n, x, 4.3, s * (5.6 - 2.4), 7, 1.3, s > 0 ? Math.PI : 0); });
    const w = new GeoBuilder(), R = 15, N = 14;
    for (const s of [-1.4, 1.4]) for (let i = 0; i < N * 2; i++) { const a = i / N * Math.PI, b = (i + 1) / N * Math.PI; for (const q of [R, R * .82]) w.beam([Math.cos(a) * q, Math.sin(a) * q, s], [Math.cos(b) * q, Math.sin(b) * q, s], .2, q === R ? '#ffcf7a' : '#ff8a5c', S.NEON); if (i % 2 === 0) w.beam([0, 0, s], [Math.cos(a) * R, Math.sin(a) * R, s], .14, '#fbf6ea'); }
    this.wheel.position.set(708, 18.2, 0); const wm = new THREE.Mesh(w.build(), cityMat); wm.castShadow = true; this.wheel.add(wm); this.group.add(this.wheel);
    for (let i = 0; i < N; i++) { const c = new GeoBuilder(); c.box(0, -2.1, 0, 1.8, 1.3, 2.2, ['#e4572e', '#1b9aaa', '#f2c14e'][i % 3]); c.box(0, -.3, 0, 2, .15, 2.4, '#fbf6ea'); for (const s of [-1, 1]) c.beam([s * .8, -.8, 0], [s * .8, -.25, 0], .1, '#fbf6ea'); const m = new THREE.Mesh(c.build(), cityMat); m.position.set(Math.cos(i / N * Math.PI * 2) * R, Math.sin(i / N * Math.PI * 2) * R, 0); m.userData.g = 1; m.castShadow = true; this.wheel.add(m); }
    for (const s of [-1, 1]) for (const d of [-7, 7]) g.beam([708 + d, .2, s * 3.4], [708, 18.2, s * 2], .5, '#fbf6ea');
    p.box(708, 3, 0, 9, 6, 6);
    // sea
    const sea = new THREE.Mesh(new THREE.RingGeometry(.01, 1470, 96, 26).rotateX(-Math.PI / 2), waterMat); sea.position.set(200, SEA, 0); this.group.add(sea);
    const far = new THREE.Mesh(new THREE.CircleGeometry(9500, 96).rotateX(-Math.PI / 2), oceanMat); far.position.set(600, SEA - 1.6, 300); far.frustumCulled = false; this.group.add(far);
    // lighthouse beyond the island plus yachts
    const lx = 1080, lz = -212; g.box(lx + 14, -9, lz, 34, 9, 26, '#8b8577', { taper: .8 }); g.cyl(lx + 14, 0, lz, 4, 2.6, 26, 14, '#fbf6ea'); for (const y of [5, 13, 21]) g.cyl(lx + 14, y, lz, 3.75 - y * .053, 3.6 - y * .053, 3, 14, '#d9472b'); g.cyl(lx + 14, 26, lz, 3.4, 3.4, .4, 14, '#4a4f52'); g.cyl(lx + 14, 26.4, lz, 1.7, 1.7, 3, 10, '#fff2c0', S.NEON); g.cyl(lx + 14, 29.4, lz, 2.4, .1, 2, 14, '#d9472b'); p.post(lx + 14, lz, 4, 30); p.box(lx + 14, -4.5, lz, 30, 9, 24);
    const bm = new THREE.Mesh(new THREE.ConeGeometry(16, 170, 20, 1, true).translate(0, -85, 0).rotateZ(Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U }, vertexShader: VIEW_GLSL + 'varying float a; void main(){ a=position.x/170.; gl_Position=projectionMatrix*viewPos((modelMatrix*vec4(position,1.)).xyz); }', fragmentShader: 'uniform float uNight; varying float a; void main(){ gl_FragColor=vec4(vec3(1.,.9,.65)*.16*uNight*(1.-a)*(1.-a),1.); }' }));
    this.beacon.position.set(lx + 14, 28, lz); this.beacon.add(bm); this.group.add(this.beacon);
    for (let i = 0; i < 9; i++) this.yacht(g, 800 - (i % 3) * 26, -40 + i * 13 - 20, 10 + (i * 7 % 5) * 1.6, i);
    for (let i = 0; i < 6; i++) this.yacht(g, 1166 + (i % 2) * 24, -150 + i * 44, 13 + i % 3 * 3, i + 3);
    for (let i = 0; i < 3; i++) { const x = -330 + i * 210, z = 548; this.ship(g, x, z, i); }
    this.add(g);
  }
  private yacht(g: GeoBuilder, x: number, z: number, l: number, k: number) {
    const w = l * .27, y = SEA - .3, c = k % 3 === 1 ? '#17364a' : '#fbfaf5';
    const a: [number, number, number][] = [[x - l / 2, y + 1.7, z - w / 2], [x + l * .22, y + 1.8, z - w / 2], [x + l * .55, y + 2.2, z], [x + l * .22, y + 1.8, z + w / 2], [x - l / 2, y + 1.7, z + w / 2]];
    for (let i = 0; i < 5; i++) { const p = a[i], q = a[(i + 1) % 5]; g.quad([q[0] * .94 + x * .06, y, q[2] * .6 + z * .4], [p[0] * .94 + x * .06, y, p[2] * .6 + z * .4], p, q, c); }
    g.quad(a[4], a[3], a[1], a[0], '#a37a50', S.WOOD); g.tri(a[3], a[2], a[1], '#a37a50', S.WOOD);
    g.box(x - l * .08, y + 1.75, z, l * .5, 1.1, w * .72, '#fbfaf5', { taper: .85 }); g.box(x - l * .06, y + 2.05, z, l * .5, .5, w * .73, '#10242c'); g.box(x - l * .12, y + 2.85, z, l * .3, .8, w * .55, '#fbfaf5', { taper: .8 });
    this.ph.box(x, y + 1, z, l, 2.4, w);
  }
  private ship(g: GeoBuilder, x: number, z: number, k: number) {
    const c = ['#7a2418', '#17364a', '#2b5748'][k], r = mulberry(k + 5);
    g.box(x, SEA - 1, z, 92, 7.5, 17, c, { style: S.METAL }); g.quad([x + 46, SEA - 1, z + 8.5], [x + 58, 7, z], [x + 58, 7.2, z], [x + 46, 5.9, z + 8.5], c); g.tri([x + 46, SEA - 1, z + 8.5], [x + 58, 6.5, z], [x + 46, 5.9, z + 8.5], c); g.tri([x + 58, 6.5, z], [x + 46, SEA - 1, z - 8.5], [x + 46, 5.9, z - 8.5], c); g.tri([x + 46, 5.9, z + 8.5], [x + 58, 6.5, z], [x + 46, 5.9, z - 8.5], '#55595a');
    g.box(x - 38, 4.9, z, 10, 14, 14, '#f1ece0', { style: S.RESI, floor: 2.8, cell: 2.4 }); g.box(x - 38, 18.9, z, 4, 5, 4, c);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { const n = 1 + Math.floor(r() * 3); for (let h = 0; h < n; h++) g.box(x - 22 + i * 13, 5 + h * 2.6, z - 5 + j * 5, 12, 2.5, 4.4, pick(r, ['#b5452f', '#2d6a80', '#c9a13b', '#4d7a57', '#8c8f8e']), { style: S.CORR }); }
    this.ph.box(x, 2, z, 92, 9, 17);
  }

  // ---- street furniture -----------------------------------------------------
  lamp(g: GeoBuilder, x: number, z: number, dx: number, dz: number, h = 7) {
    const y = .15, c = '#3c4245'; g.cyl(x, y, z, .19, .15, .5, 12, c, S.METAL); g.cyl(x, y + .5, z, .095, .06, h - .7, 10, c, S.METAL); const P = (t: number): [number, number, number] => [x + dx * 1.9 * t, y + h - .25 + Math.sin(t * 1.57) * .55, z + dz * 1.9 * t]; for (let i = 0; i < 4; i++) g.beam(P(i / 4), P((i + 1) / 4), .075, c, S.METAL);
    g.box(x + dx * 2.05, y + h + .25, z + dz * 2.05, dx ? .85 : .3, .1, dz ? .85 : .3, c, { style: S.METAL, taper: .8 }); g.box(x + dx * 2.1, y + h + .215, z + dz * 2.1, dx ? .6 : .22, .04, dz ? .6 : .22, '#ffd59a', { style: S.LAMP, bottom: true });
    this.lamps.push([x + dx * 2.2, z + dz * 2.2, h]);
  }
  private palm(_g: GeoBuilder, x: number, z: number, r: Rng, h = range(r, 6.5, 11), collide = true, y = .05) { this.foliage.add('palm', x, y, z, r() * 6.28, h / 9); if (collide) this.ph.post(x, z, .28, 6 + y); }
  private tree(_g: GeoBuilder, x: number, z: number, r: Rng, s = range(r, .8, 1.25), y = .1, tint?: [number, number, number]) { this.foliage.add('tree', x, y, z, r() * 6.28, s, tint); this.ph.post(x, z, .25, 4 + Math.max(0, y)); }
  private spot(kind: string, x: number, y: number, z: number) { let l = this.spots.get(kind); if (!l) this.spots.set(kind, l = []); l.push([x, y, z]); }

  /** What is sold behind a sign. */
  inside(n: string) { return INSIDE[n]; }
  /** Hands pending street detail to the streamer. */
  flushDetails(x: number, z: number, r: number) { if (this.draws.length) { this.details.push({ x, z, r, draws: this.draws, mesh: null, seen: false }); this.draws = []; } }
  screen(x: number, y: number, z: number, w: number, h: number, yaw: number, k: number) { const c = Math.cos(yaw), s = Math.sin(yaw), q = this.scr, b = q.p.length / 3; for (const [a, e] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { q.p.push(x + a * w / 2 * c, y + e * h / 2, z - a * w / 2 * s); q.n.push(s, 0, c); q.u.push((k + (a + 1) / 2 * .998 + .001) / 3, (e + 1) / 2); } q.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  sign(name: string | number, x: number, y: number, z: number, w: number, h: number, yaw: number, tall = false) {
    const i = typeof name === 'string' ? signIndex(name) : name, [u0, v0, u1, v1] = signUV(i), c = Math.cos(yaw), s = Math.sin(yaw), b = this.signPos.length / 3; this.frames.box(x - s * .1, y - h / 2 - .08, z - c * .1, w + .18, h + .16, .16, '#2a2c2e', { rot: yaw, style: S.METAL, bottom: true });
    for (const [a, q, u, v] of tall ? [[-1, -1, u1, v0], [1, -1, u1, v1], [1, 1, u0, v1], [-1, 1, u0, v0]] : [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]) { this.signPos.push(x + a * w / 2 * c, y + q * h / 2, z - a * w / 2 * s); this.signNor.push(s, 0, c); this.signUv.push(u, v); }
    this.signIdx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  building(g: GeoBuilder, x: number, z: number, w: number, d: number, h: number, color: string, style: number, r: Rng, o: { unit?: string; face?: number; dx?: number; uw?: number; ud?: number; shop?: boolean; cell?: number; floor?: number; kind?: string; low?: boolean } = {}) {
    this.signed = false; let row: Place[] = []; const seed = r(), y = .15; let base = y; const cell = o.cell ?? 3.2, fl = o.floor ?? 3.4, stone = pick(r, ['#b5ab98', '#a39c8f', '#8d877c', '#c2bbab']);
    if (style === S.RESI) { const q = r(); if (BRICK.includes(color)) style = S.BRICK; else if (CONCR.includes(color)) style = S.CONC; else if (q < .15) { style = S.CONC; color = pick(r, CONCR); } }
    const b = this.cur, faces = b ? [x - w / 2 - b.x0, b.x1 - x - w / 2, z - d / 2 - b.z0, b.z1 - z - d / 2].map((q, f) => (q < 9 ? f : -1)).filter(f => f >= 0) : [];
    // box placed on a facade: u along the wall, out = distance from it
    const kind = o.unit ? INSIDE[o.unit] : undefined, uf = o.face ?? -1; let half = 0;
    // a second floor of shops behind an open gallery, reached by a stair tower at one end of the facade
    const e0 = o.shop ? .15 : 0, FA = uf < 2 ? d : w, FD = uf < 2 ? w : d, up = !!kind && !!o.shop && FA - CORE_W >= 7.4 && FD >= 13 && (h >= 11 || !!o.low), sd: 1 | -1 = seed * 531 % 1 < .5 ? 1 : -1; if (up && o.low && h < 12) h = 8.25;
    const F0 = new Frame(uf === 0 ? x - w / 2 - e0 : uf === 1 ? x + w / 2 + e0 : x, .2, uf === 2 ? z - d / 2 - e0 : uf === 3 ? z + d / 2 + e0 : z, [-Math.PI / 2, Math.PI / 2, Math.PI, 0][uf] ?? 0), H2 = h - 8.25, n2 = Math.max(1, Math.round(H2 / fl)), walk = up && (H2 < 1 || n2 <= 5), cx0 = sd * (FA / 2 - CORE_W / 2);
    const inCore = (X: number, Z: number, m = 0, yy = 0) => { if (!up || (!walk && yy > 8.3)) return false; const [a, b] = F0.inv(X, Z); return Math.abs(a - cx0) < CORE_W / 2 + m && b > -e0 - CORE_D - m && b < 3; };
    const on = (f: number, u: number, yy: number, out: number, su: number, sy: number, so: number, c: string, st: number = S.PLAIN) => inCore(f < 2 ? x + (f ? 1 : -1) * w / 2 : x + u, f < 2 ? z + u : z + (f > 2 ? 1 : -1) * d / 2, su / 2 - .05, yy) ? undefined : f < 2 ? g.box(x + (f ? 1 : -1) * (w / 2 + out + so / 2), yy, z + u, so, sy, su, c, { style: st, bottom: true }) : g.box(x + u, yy, z + (f > 2 ? 1 : -1) * (d / 2 + out + so / 2), su, sy, so, c, { style: st, bottom: true });
    if (kind) { // the ground floor gets a real, walk-in shop
      const e = o.shop ? .15 : 0, A = uf < 2 ? d : w, E = (uf < 2 ? w : d) + e * 2, f = new Frame(uf === 0 ? x - w / 2 - e : uf === 1 ? x + w / 2 + e : x, .2, uf === 2 ? z - d / 2 - e : uf === 3 ? z + d / 2 + e : z, [-Math.PI / 2, Math.PI / 2, Math.PI, 0][uf]);
      const T = A + e * 2, TU = up ? T - e - CORE_W : T, off = up ? -sd * (e + CORE_W) / 2 : 0, n = o.shop ? clamp(Math.floor(TU / (up ? 8 : 8.6)), 1, 5) : 1, W = TU / n, q = mulberry(Math.floor(seed * 1e6) + 3), names: string[] = [];
      for (let i = 0; i < n; i++) { let nm = o.unit!; if (i !== n >> 1) do nm = pick(q, SHOPFRONTS); while (names.includes(nm) || nm === o.unit || nm === 'CORAL HOTEL'); names.push(nm); } if (h > 26 && n > 1 && !names.some(m => INSIDE[m] === 'office' || INSIDE[m] === 'hotel')) names[n > 2 ? 2 : 0] = '港商事';
      names.forEach((nm, i) => { const c = off + (i - (n - 1) / 2) * W, uf2 = f.sub(c, 0, 0); row.push(buildShop(this.shell(g), uf2, W, E, INSIDE[nm], nm, mulberry(Math.floor(seed * 1e6) + i * 77), { w: n > 1 ? Math.min(W - .6, 12.5) : o.uw, d: n > 1 ? Math.min(11.5, o.ud ?? 10.5) : o.ud, dx: o.dx, color, style: o.shop ? S.SHOP : style, cell: o.shop ? 4.6 : cell, h: 4.2 })); if (n > 1 || up) { const s = uf2.P(0, up ? 4.86 : 5.25, .42), sw = Math.min(W * .78, up ? 5.4 : 8); this.sign(nm, s[0], s[1], s[2], sw, sw / 5.4, f.yaw); } }); this.signed = n > 1 || up; half = n > 1 || up ? T : row[0].w / 2;
      if (up) {
        const k = new Kit(g, f, seed), wu = (A - CORE_W) / n, x0 = sd > 0 ? -A / 2 : -A / 2 + CORE_W, x1 = x0 + A - CORE_W, Y = 4.15, back = -E + e, cw0 = cx0 - CORE_W / 2, cw1 = cx0 + CORE_W / 2;
        const solid = (a: number, b: number, z0: number, z1: number, yy: number, hh: number, c: string, st: number, ce: number, ff: number) => { k.box((a + b) / 2, yy, (z0 + z1) / 2, b - a, hh, z1 - z0, c, st, { cell: ce, floor: ff, top: '#77736b', bottom: false }); this.ph.box(...f.P((a + b) / 2, yy + hh / 2, (z0 + z1) / 2), b - a, hh, z1 - z0, f.yaw); };
        solid(sd > 0 ? cw0 : cw0 - e, sd > 0 ? cw1 + e : cw1, -E, -e - CORE_D, -.05, 4.2, color, S.SHOP, 4.6, 4.2); solid(sd > 0 ? cw1 : cw0 - e, sd > 0 ? cw1 + e : cw0, -e - CORE_D, 0, -.05, 4.2, stone, S.ROOF, 1, 1); solid(cw0, cw1, back, -e - CORE_D, Y, 4.05, color, style, cell, 4.05);
        const nm2 = UPSTAIRS.filter(q2 => !names.includes(q2)), par = pick(q, [color, stone, '#4a5052', '#d8d2c4']); for (let i = 0; i < n; i++) { const nm = nm2.splice(Math.floor(q() * nm2.length), 1)[0], uu = f.sub(x0 + (i + .5) * wu, Y, -e - LOGGIA), p = buildShop(this.shell(g), uu, wu, E - 2 * e - LOGGIA, INSIDE[nm], nm, mulberry(Math.floor(seed * 1e6) + 500 + i * 77), { w: Math.min(wu - .6, 12.5), d: 10.5, color, style, cell, h: 4.05 }); p.up = true; const s = uu.P(0, 3.3, .1), sw = Math.min(3, wu * .5); this.sign(nm, s[0], s[1], s[2], sw, sw / 5.4, f.yaw); }
        const xm = (x0 + x1) / 2, L = x1 - x0; k.box(xm, Y - .3, -e - LOGGIA / 2, L, .31, LOGGIA, '#a5a199', S.FLOORT); this.ph.box(...f.P(xm, Y - .2, -e - LOGGIA / 2), L, .4, LOGGIA, f.yaw); k.flat(x0, x1, -e - LOGGIA, -e, Y + 4.03, '#d0cbbf', S.PLASTER, false);
        k.box(xm, Y - .05, -e - .08, L, 1.05, .16, par, S.ROOF); k.box(xm, Y + 1, -e - .08, L, .07, .24, '#8a8d8b', S.METAL); this.ph.box(...f.P(xm, Y + .5, -e - .08), L, 1.1, .16, f.yaw); const xe = sd > 0 ? x0 + .1 : x1 - .1; k.box(xe, Y, -e - LOGGIA / 2, .2, 4.05, LOGGIA, color, S.ROOF); this.ph.box(...f.P(xe, Y + 2, -e - LOGGIA / 2), .2, 4, LOGGIA, f.yaw);
        for (let i = 0; i <= n; i++) { k.box(clamp(x0 + i * wu, x0 + .18, x1 - .18), Y, -e - .18, .34, 4.05, .34, stone, S.ROOF); if (i < n) for (const t of [.27, .73]) k.box(x0 + (i + t) * wu, Y + 3.97, -e - LOGGIA / 2, .34, .05, .34, '#ffe6b8', S.LAMP, { bottom: true }); }
        { const ds = row.map(p => f.inv(p.door[0], p.door[2])[0]).filter((_, i) => i < n); const sq = Math.floor(seed * 1e6) + 33; this.draws.push((g2, first) => frontage(new Kit(g2, f, seed, [], first ? this.ph : null), (sd > 0 ? -T / 2 : -T / 2 + e + CORE_W), W, n, [...ds, cx0], mulberry(sq))); }
        // tenants of the floor above, on blades beside the stairs
        row.length = n; for (let i = 0; i < Math.min(n, 3); i++) { const p = this.places[this.places.length - n + i], bx = sd > 0 ? cw0 + .06 : cw1 - .06, by = Y + 1.62 + i * .62; for (const yw of [-1, 1]) { const s = f.P(bx + yw * .2, by, -e + 1.02); this.sign(p.name, s[0], s[1], s[2], 1.9, .5, f.yaw + yw * Math.PI / 2); } k.beam([bx, by, -e - .1], [bx, by, -e + .2], .05, '#2a2c2e', S.METAL); }
        const lv = [0, Y]; if (walk) { lv.push(8.2); if (H2 >= 1) for (let i = 1; i <= n2; i++) lv.push(8.2 + H2 / n2 * i); } const fc = pick(q, ['#23282a', '#3a2a20', '#4a5a5c', '#d8d3c6']);
        const core = buildCore(this.shell(g), f.sub(cx0, 0, -e), -sd as 1 | -1, lv, walk ? lv[lv.length - 1] + 2.7 : 8.2, walk, { color, skin: style === S.BRICK ? S.BRICKP : S.PLAIN, seed, frame: fc }); this.cores.push(core); row.push(core);
      }
    }
    const ring = (yy: number, hh: number, q: number) => { for (const s of [-1, 1]) { g.box(x, yy, z + s * (d / 2 + q / 2), w + q * 2, hh, q, stone, { style: S.ROOF, bottom: true }); g.box(x + s * (w / 2 + q / 2), yy, z, q, hh, d, stone, { style: S.ROOF, bottom: true }); } };
    if (o.shop) {
      if (!kind) g.box(x, y, z, w + .3, 4.2, d + .3, color, { style: S.SHOP, seed, cell: 4.6, floor: 4.2, top: '#77736b' }); base = y + 4.2; if (up) ring(base - .1, .28, .375); else g.box(x, base - .1, z, w + .75, .28, d + .75, stone, { style: S.ROOF, bottom: true });
      for (const f of faces) { const L = f < 2 ? d : w, n = Math.max(1, Math.round((L + .3) / 4.6)), cw = (L + .3) / n, ac = pick(r, ['#5e2a22', '#28443c', '#2d3b4c', '#6b5a3a', '#3b3a38']);
        for (let i = 0; i <= n; i++) if (f !== uf || Math.abs(-L / 2 - .15 + i * cw) > half + .15) on(f, -L / 2 - .15 + i * cw, y, .15, .42, 4.1, .12, stone, S.ROOF);
        for (let i = 0; i < n; i++) { const u = -L / 2 - .15 + (i + .5) * cw; if (f === uf && Math.abs(u) < half + cw * .5) continue; if (r() < .42) { const s = f % 2 ? 1 : -1, e = (f < 2 ? w : d) / 2 + .2, a = cw * .44, q = (uu: number, yy: number, out: number): [number, number, number] => f < 2 ? [x + s * (e + out), yy, z + uu] : [x + uu, yy, z + s * (e + out)], k = (f === 1 || f === 2) ? -1 : 1; g.quad(q(u - a * k, 2.75, 1.35), q(u + a * k, 2.75, 1.35), q(u + a * k, 3.5, 0), q(u - a * k, 3.5, 0), ac); g.quad(q(u + a * k, 2.75, 1.35), q(u - a * k, 2.75, 1.35), q(u - a * k, 3.5, 0), q(u + a * k, 3.5, 0), ac); g.quad(q(u - a * k, 2.52, 1.35), q(u + a * k, 2.52, 1.35), q(u + a * k, 2.76, 1.35), q(u - a * k, 2.76, 1.35), ac); }
          } }
    }
    if (kind && !o.shop) base = y + 4.2;
    if (up) base = y + 8.25;
    const H = h - (base - y), nv = Math.max(1, Math.round(H / fl)), fh = H / nv, deck = DECKS[Math.floor(seed * 997) % DECKS.length], flatTop = up && H < 1, K0 = new Kit(g, F0, seed), row0 = sd > 0 ? -FA / 2 : -FA / 2 + CORE_W, zb = -e0 - FD;
    if (walk) for (const [a, b, z0, z1] of [[row0, row0 + FA - CORE_W, zb, -e0], [cx0 - CORE_W / 2, cx0 + CORE_W / 2, zb, -e0 - CORE_D]]) { const yy = (flatTop ? base - .12 : base) - .2, hh = flatTop ? .13 : H; K0.box((a + b) / 2, yy, (z0 + z1) / 2, b - a, hh, z1 - z0, color, flatTop ? S.ROOF : style, { cell, floor: fl, top: deck, topStyle: S.ROOF, bottom: false }); this.ph.box(...F0.P((a + b) / 2, yy + hh - (flatTop ? .2 : hh / 2), (z0 + z1) / 2), b - a, flatTop ? .4 : hh, z1 - z0, F0.yaw); }
    else g.box(x, base, z, w, H, d, color, { style, seed, cell, floor: fl, top: deck });
    const glass = style === S.GLASS, t = y + h;
    if (!glass) {
      if (walk) { ring(t - .55, .22, .175); ring(t - .33, .27, .4); } else { g.box(x, t - .55, z, w + .35, .22, d + .35, stone, { style: S.ROOF, bottom: true }); g.box(x, t - .33, z, w + .8, .27, d + .8, stone, { style: S.ROOF, bottom: true }); }
      if (r() < .5 && !flatTop) for (const a of [-1, 1]) for (const c of [-1, 1]) if (!inCore(x + a * (w / 2 - .25), z + c * (d / 2 - .25), .2, base)) g.box(x + a * (w / 2 - .25), base, z + c * (d / 2 - .25), .75, H - .5, .75, stone, { style: S.ROOF });
      const mode = r();
      for (const f of flatTop ? [] : faces) { const L = f < 2 ? d : w, n = Math.max(1, Math.round(L / cell)), cw = L / n, U = (i: number) => -L / 2 + (i + .5) * cw;
        if (style === S.BRICK && mode < .5 && nv > 2) { const c0 = Math.floor(n / 2), u = U(c0), c = '#2e2a28'; for (let k = 1; k < nv; k++) { const yy = base + k * fh; on(f, u, yy, 0, cw * 1.7, .07, 1.15, c, S.METAL); for (const q of [.5, .95]) on(f, u, yy + q, 1.1, cw * 1.7, .045, .045, c, S.METAL); for (const q of [-.85, 0, .85]) on(f, u + q * cw, yy, 1.1, .045, 1, .045, c, S.METAL); for (const q of [-.84, .84]) on(f, u + q * cw, yy + .93, 0, .045, .045, 1.12, c, S.METAL); if (k < nv - 1) for (const e of [.45, .85]) { const s = f % 2 ? 1 : -1, D = (f < 2 ? w : d) / 2 + e, u0 = u + (k % 2 ? -.6 : .6) * cw, u1 = u + (k % 2 ? .6 : -.6) * cw; g.beam(f < 2 ? [x + s * D, yy, z + u0] : [x + u0, yy, z + s * D], f < 2 ? [x + s * D, yy + fh, z + u1] : [x + u1, yy + fh, z + s * D], .07, c, S.METAL); } } }
        else if (style !== S.BRICK && mode < .62 && h > 10) { const every = r() < .5 ? 1 : 2, rail = r() < .5, c = rail ? '#33383a' : color; for (let k = 1; k < nv; k++) for (let i = i0(r); i < n; i += every + 1) { const yy = base + k * fh; on(f, U(i), yy, 0, cw * .96, .16, 1.35, stone, S.ROOF); if (rail) { for (const q of [.35, .65, 1.0]) on(f, U(i), yy + q, 1.28, cw * .96, .045, .045, c, S.METAL); for (const q of [-.47, -.24, 0, .24, .47]) on(f, U(i) + q * cw, yy + .15, 1.28, .035, .9, .035, c, S.METAL); for (const q of [-.47, .47]) on(f, U(i) + q * cw, yy + 1, 0, .045, .045, 1.3, c, S.METAL); } else { on(f, U(i), yy + .16, 1.25, cw * .96, .9, .1, c); for (const q of [-.46, .46]) on(f, U(i) + q * cw, yy + .16, 0, .1, .9, 1.25, c); } } }
        if (style !== S.DECO) for (let k = 0; k < nv; k++) for (let i = 0; i < n; i++) if (r() < .1) { const yy = base + (k + .1) * fh; on(f, U(i), yy, 0, .72, .42, .36, '#a5a6a2', S.METAL); on(f, U(i), yy + .05, .36, .6, .32, .01, '#4c4f50', S.METAL); }
        const pu = -L / 2 + .2; on(f, pu, base, 0, .1, H - .4, .1, '#6a6863', S.METAL); }
    } else for (const f of [0, 1, 2, 3]) { const L = f < 2 ? d : w; for (const s of [-1, 1]) on(f, s * (L / 2 - .2), base, 0, .45, H, .12, '#53585a', S.METAL); }
    if (walk) { const pc = glass ? '#53585a' : stone, wal = (a: number, b: number, z0: number, z1: number) => { K0.box((a + b) / 2, t - .2, (z0 + z1) / 2, b - a, .95, z1 - z0, pc, S.ROOF); this.ph.box(...F0.P((a + b) / 2, t + .27, (z0 + z1) / 2), b - a, 1, z1 - z0, F0.yaw); }, A = FA / 2; wal(row0, row0 + FA - CORE_W, -e0 - .25, -e0); wal(-A, A, zb, zb + .25); wal(sd > 0 ? -A : A - .25, sd > 0 ? -A + .25 : A, zb + .25, -e0 - .25); wal(sd > 0 ? A - .25 : -A, sd > 0 ? A : -A + .25, zb + .25, -e0 - CORE_D); }
    else for (const s of [-1, 1]) { g.box(x, t, z + s * (d / 2 - .15), w, .8, .3, glass ? '#53585a' : stone, { style: S.ROOF }); g.box(x + s * (w / 2 - .15), t, z, .3, .8, d - .6, glass ? '#53585a' : stone, { style: S.ROOF }); }
    const bx = x + range(r, -w * .25, w * .25), bz = z + range(r, -d * .25, d * .25); if (!walk) { g.box(bx, t, bz, 3.2, 2.6, 4, stone, { style: S.ROOF }); g.box(bx + 1.62, t, bz, .04, 2.1, .95, '#4a4038', { style: S.METAL }); this.ph.box(bx, t + 1.3, bz, 3.2, 2.6, 4); } else if (o.low || !o.kind && style !== S.DECO) this.draws.push((g2, first) => roofLife(new Kit(g2, F0.sub(0, t - .2, 0), seed, [], first ? this.ph : null), row0 + .5, row0 + FA - CORE_W - .5, zb + .6, -e0 - CORE_D * .55, mulberry(Math.floor(seed * 1e6) + 9))); if (walk) this.draws.push((g2, first) => { const q = mulberry(Math.floor(seed * 1e6) + 21), kk = new Kit(g2, F0.sub(0, t - .2, 0), seed, [], first ? this.ph : null), nc = 3 + Math.floor(q() * 4); for (let i = 0; i < nc; i++) condenser(kk.at(row0 + 1.2 + i * 1.15 + (sd < 0 ? 0 : 0), -e0 - .7, Math.PI)); if (q() < .6) { const tx = row0 + (sd > 0 ? 2 : FA - CORE_W - 2), tz = zb + 2, u = kk.at(tx, tz); for (const a of [-1, 1]) for (const c of [-1, 1]) u.beam([a * .75, 0, c * .75], [a * .75, 1.2, c * .75], .08, '#7a7d7c', S.METAL); u.box(0, 1.2, 0, 1.8, .08, 1.8, '#7a7d7c', S.METAL); u.cyl(0, 1.28, 0, .85, .85, 1.5, '#d8d6c8', S.GLOSS, 22); u.cyl(0, 2.78, 0, .87, .2, .22, '#c8c6b8', S.GLOSS, 22); u.solid(0, 0, 0, 1.8, 2.9, 1.8); } }); const rx = Math.min(bx + 3.7, x + w / 2 - .9);
    const n = 2 + Math.floor(r() * 3); for (let i = 0; i < n; i++) { const X = x + range(r, -w * .36, w * .36), Z = z + range(r, -d * .36, d * .36), W = range(r, 1.2, 2.4); if (walk ? inCore(X, Z, 3.4) || o.low : Math.abs(X - rx) < 3 && Math.abs(Z - bz) < 2.6) continue; this.ph.box(X, t + .65, Z, W, 1.3, W * .8); g.box(X, t + .2, Z, W, 1.1, W * .8, '#a2a4a1', { style: S.METAL }); g.cyl(X, t + 1.3, Z, W * .3, W * .3, .14, 14, '#3e4243', S.METAL); g.beam([X, t + .35, Z], [X + range(r, -3, 3), t + .35, Z], .28, '#8f918e', S.METAL); }
    for (let i = 0; i < 3; i++) g.cyl(x + range(r, -w * .4, w * .4), t, z + range(r, -d * .4, d * .4), .11, .11, range(r, .6, 1.4), 8, '#8a8b88', S.METAL); if (r() < .4) { const X = x + w * .3, Z = z - d * .3; g.cyl(X, t, Z, .04, .03, range(r, 3, 6), 5, '#6b6e6d', S.METAL); for (const q of [2, 2.4, 2.8]) g.beam([X - .6, t + q, Z], [X + .6, t + q, Z], .03, '#6b6e6d', S.METAL); }
    if (up) { if (!walk) this.ph.box(x, base + H / 2, z, w, H, d); } else if (kind) this.ph.box(x, y + 4.2 + (h - 4.2) / 2, z, w, h - 4.2, d); else this.ph.box(x, y + h / 2, z, w + (o.shop ? .3 : 0), h, d + (o.shop ? .3 : 0)); this.footprints.push({ x, z, w, d, h, kind: o.kind ?? 'b' });
    if (this.draws.length) { this.details.push({ x, z, r: Math.hypot(w, d) / 2, draws: this.draws, mesh: null, seen: false }); this.draws = []; } if (up && !walk) row[row.length - 1].roof = [rx, t, bz]; if (h > 14 && !walk) { const p = row.find(p => p.kind === 'hotel') ?? row.find(p => p.kind === 'office'); if (p) p.roof = [rx, t, bz]; } return row;
  }

  // ---- blocks ---------------------------------------------------------------
  private block(b: Block) {
    this.cur = b; const g = new GeoBuilder(), r = mulberry(b.i * 131 + b.j * 977 + 5), w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const soft = b.type === 'houses' || b.type === 'park' || b.type === 'villa';
    g.box(cx, -.1, cz, w, .25, d, b.type === 'port' ? '#807d76' : b.type === 'deco' ? '#b09a8a' : '#969188', { style: S.PAVE }); for (const s of [-1, 1]) { g.box(cx, -.1, cz + s * (d / 2 - .08), w + .02, .262, .2, '#a9a69f', { style: S.ROOF }); g.box(cx + s * (w / 2 - .08), -.1, cz, .2, .262, d + .02, '#a9a69f', { style: S.ROOF }); } this.ph.box(cx, -.35, cz, w, 1, d);
    if (soft) g.box(cx, .1, cz, w - 10, .07, d - 10, '#5d7a3c', { style: S.GRASS });
    // lamps, trees and small props around the edge
    const sides: [number, number, number, number, number, number][] = [[b.x0 + .9, b.z0, 0, 1, -1, 0], [b.x1 - .9, b.z0, 0, 1, 1, 0], [b.x0, b.z0 + .9, 1, 0, 0, -1], [b.x0, b.z1 - .9, 1, 0, 0, 1]];
    const seats: [number, number, number][] = [], first = this.places.length;
    for (const [sx, sz, ax, az, nx, nz] of sides) {
      const L = ax ? w : d, n = Math.round(L / 28);
      for (let k = 0; k < n; k++) { const t = (k + .5) / n * L; if (railClear(sx + ax * t, sz + az * t)) this.lamp(g, sx + ax * t, sz + az * t, nx, nz); }
      for (let k = 1; k < n; k++) { const t = k / n * L, x = sx + ax * t, z = sz + az * t; if (this.nearPlace(x, z, 7) || !railClear(x, z)) continue; const st = streetTree(b); if (b.type === 'park') this.tree(g, x, z, r); else if (st && r() < (b.type === 'port' && !quarterOf(b.i, b.j) ? .3 : .9)) st[0] === 'palm' ? this.palm(g, x, z, r) : this.tree(g, x, z, r, undefined, .1, st[1]); }
      for (let k = 0; k < 3; k++) { const t = range(r, 9, L - 9), x = sx + ax * t - nx * .1, z = sz + az * t - nz * .1; if (!this.nearPlace(x, z, 4) && railClear(x, z)) this.spot(pick(r, ['bin', 'hydrant', 'news', 'bin', 'cone', 'crate']), x, .15, z); }
      if (ax && Math.abs(sz - 200) > 12 && !['brick', 'paris', 'china', 'row'].includes(quarterOf(b.i, b.j) ?? '') && (b.type === 'mid' || quarterOf(b.i, b.j) === 'neon' || b.type === 'houses' && nz < 0)) { const q = mulberry(b.i * 37 + b.j * 101 + (nz > 0 ? 7 : 0)), k = new Kit(g, new Frame(sx, .15, sz - nz * .25, 0), .3), at = [L * .03, L * .27, L * .5, L * .74, L * .97]; at.forEach((t, i) => { if (Math.abs(t - L / 2) < 6 && this.nearPlace(sx + t, sz, 6)) return; pole(k.at(t, 0), q); this.ph.post(sx + t, sz - nz * .25, .18, 9); if (i) wires(k, at[i - 1], t); }); }
      if (r() < .8) { const t = range(r, 12, L - 12), x = sx + ax * t - nx * 3.4, z = sz + az * t - nz * 3.4, yaw = Math.atan2(nx, nz); if (!this.nearPlace(x, z, 5)) seats.push([x, z, yaw]); }
      // everything along the kerb, streamed like the rest of the small things
      if (b.type !== 'park' && b.type !== 'airport' && b.type !== 'villa') { const f = new Frame(sx + ax * L / 2, .15, sz + az * L / 2, Math.atan2(nx, nz)), taken: number[] = []; for (let k = 1; k < n * 2; k++) taken.push(k / (2 * n) * L - L / 2); const busy = b.type === 'downtown' || b.type === 'mid' || b.type === 'deco' || b.type === 'marina', id = b.i * 131 + b.j * 17 + (ax ? 0 : 5) + (nx + nz > 0 ? 3 : 0); this.draws.push((g2, first) => { const near = Object.values(PLACES).map(p => f.inv(p[0], p[1])).filter(p => Math.abs(p[1]) < 9).map(p => p[0]), at = (x: number) => { const p = f.P(x, 0, 0); return railClear(p[0], p[2]); }; kerb(new Kit(g2, f, .4, [], first ? this.ph : null), L, (x, m) => taken.every(t => Math.abs(t - x) > m + .35) && near.every(t => Math.abs(t - x) > m + 5) && at(x), busy, mulberry(id)); }); this.flushDetails(f.x, f.z, L / 2); }
      // parking bays
      if (b.type !== 'park') for (let k = 0; k < 9; k++) { const t = 11 + k * (L - 22) / 8; if (r() < .42) this.parking.push({ x: sx + ax * t + nx * (.9 + ROAD_HALF - PARK_LANE), z: sz + az * t + nz * (.9 + ROAD_HALF - PARK_LANE), yaw: ax ? (nz < 0 ? -Math.PI / 2 : Math.PI / 2) * -1 : (nx < 0 ? Math.PI : 0) }); }
    }
    const Q = quarterOf(b.i, b.j); if (Q && Q !== 'row' && quarterBlock(this, Q, g, b, r, cx, cz, SHOPFRONTS)) this.flushRooms(); else {
    ({ downtown: this.downtown, mid: this.mid, deco: this.deco, houses: this.houses, port: this.portBlock, park: this.parkBlock, villa: this.villas, marina: this.marina, airport: this.airport } as const)[b.type].call(this, g, b, r, cx, cz); this.flushRooms(); }
    // benches go in last so that none of them stands in front of an entrance
    for (const [x, z, yaw] of seats) if (this.places.slice(first).every(p => Math.hypot(p.door[0] - x, p.door[2] - z) > 3.2)) this.bench(g, x, z, yaw);
    this.add(g); g.clear();
  }
  nearPlace(x: number, z: number, d: number) { for (const p of Object.values(PLACES)) if (Math.hypot(p[0] - x, p[1] - z) < d) return true; return false; }
  bench(g: GeoBuilder, x: number, z: number, yaw: number) {
    g.box(x, .55, z, 1.8, .08, .5, '#7d5636', { rot: yaw, style: S.WOOD }); const s = Math.sin(yaw), c = Math.cos(yaw); g.box(x - s * .27, .7, z - c * .27, 1.8, .42, .07, '#7d5636', { rot: yaw, style: S.WOOD }); for (const k of [-.7, .7]) g.box(x + c * k, .15, z - s * k, .1, .42, .45, '#38454a', { rot: yaw });
    this.ph.box(x, .45, z, 1.8, .6, .5, yaw); this.benches.push({ x, z, yaw });
  }
  /** Storefront sign on the side of the building that faces the nearest road. */
  private signed = false;
  private face(b: Block, x: number, z: number, w: number, d: number) { return [[Math.abs(x - w / 2 - b.x0), 0], [Math.abs(b.x1 - x - w / 2), 1], [Math.abs(z - d / 2 - b.z0), 2], [Math.abs(b.z1 - z - d / 2), 3]].sort((a, c) => a[0] - c[0])[0][1]; }
  private storefront(b: Block, x: number, z: number, w: number, d: number, i: number | string, y = 5.45) {
    if (this.signed) return;
    const f = this.face(b, x, z, w, d), W = Math.min(f < 2 ? d : w, 11) * .8;
    if (f === 0) this.sign(i, x - w / 2 - .5, y, z, W, W / 5.4, -Math.PI / 2); else if (f === 1) this.sign(i, x + w / 2 + .5, y, z, W, W / 5.4, Math.PI / 2); else if (f === 2) this.sign(i, x, y, z - d / 2 - .5, W, W / 5.4, Math.PI); else this.sign(i, x, y, z + d / 2 + .5, W, W / 5.4, 0);
  }
  special(b: Block): [string, number, string] | null {
    // hand-placed landmarks: sign, height, colour
    const m: Record<string, [string, number, string]> = { '5,5': ['PALMERA BANK', 22, '#d9cfb4'], '7,6': ['HOSPITAL', 30, '#eceae2'], '4,7': ['POLICIA', 18, '#8fa0b0'], '7,7': ['ARMERIA', 14, '#7d6f66'], '3,7': ['ARMERIA', 13, '#8d5a4a'], '8,8': ['LUNA DINER', 10, '#f3c9b0'], '5,6': ['CAFE MAREA', 40, '#b7b2a6'] };
    return m[`${b.i},${b.j}`] ?? null;
  }
  private downtown(g: GeoBuilder, b: Block, r: Rng, cx: number, cz: number) {
    const sp = this.special(b), big = !sp && (b.i === 6 && b.j === 5 || r() < .5);
    if (big) {
      const twist = b.i === 6 && b.j === 5, h = twist ? 150 : range(r, 95, 165), w = twist ? 30 : range(r, 34, 44), c = twist ? '#7f9aa8' : pick(r, TOWER);
      const nm = pick(r, SHOPFRONTS), ps = this.building(g, cx, cz, 60, 60, 11, '#cfc7b6', S.GLASS, r, { shop: true, cell: 3.4, unit: nm, face: this.face(b, cx, cz, 60, 60), uw: 14, ud: 12 });
      const s = r(), y = 11; let ww = w, yy = y; const tiers = 1 + Math.floor(r() * 3), cell = pick(r, [1.7, 2.6, 3.6]), fin = r() < .5;
      if (twist) { const n = 36, hh = (h - y) / n; for (let i = 0; i < n; i++) { const a = i / n * 1.75; g.box(cx, yy, cz, ww, hh, ww, i % 2 ? c : '#8fa9b5', { style: S.GLASS, seed: s, cell: 2.5, floor: hh, rot: a, top: '#8a9296' }); g.box(cx, yy + hh - .12, cz, ww + .7, .14, ww + .7, '#d8dcdc', { rot: a, style: S.GLOSS, bottom: true }); if (i % 3 === 1) this.ph.box(cx, yy + hh / 2, cz, ww, hh * 3, ww, a); yy += hh; } ww *= .78; } else
      for (let i = 0; i < tiers; i++) { const hh = (h - y) / tiers; g.box(cx, yy, cz, ww, hh, ww, c, { style: S.GLASS, seed: s, cell, floor: 3.6, top: '#5d6467' }); if (fin) for (let u = -ww / 2 + 1.5; u < ww / 2; u += 3) for (const e of [-1, 1]) { g.box(cx + u, yy, cz + e * (ww / 2 + .25), .28, hh + .8, .5, '#c4c9ca', { style: S.METAL }); g.box(cx + e * (ww / 2 + .25), yy, cz + u, .5, hh + .8, .28, '#c4c9ca', { style: S.METAL }); } this.ph.box(cx, yy + hh / 2, cz, ww, hh, ww); yy += hh; ww *= .78; }
      this.footprints.push({ x: cx, z: cz, w, d: w, h, kind: 'tower' });
      { const p = ps.find(p => p.kind === 'hotel' || p.kind === 'office') ?? ps[ps.length - 1]; if (p) { const q = ww / .78 * .5 - 5; g.box(cx + q, yy, cz + q, 3.2, 2.7, 3.2, '#8a8f91', { style: S.ROOF }); g.box(cx + q - 1.62, yy, cz + q, .04, 2.1, .95, '#4a4038', { style: S.METAL }); this.ph.box(cx + q, yy + 1.35, cz + q, 3.2, 2.7, 3.2); p.roof = [cx + q - 3.6, yy, cz + q]; } }
      const cc = pick(r, ['#5fe0c8', '#ff9a4d', '#ffe0a0']); for (const k of [-1, 1]) { const q = ww / .78 / 2 + .15; g.box(cx, yy - .8, cz + k * q, q * 2, .5, .2, cc, { style: S.NEON }); g.box(cx + k * q, yy - .8, cz, .2, .5, q * 2, cc, { style: S.NEON }); }
      g.cyl(cx, yy, cz, .4, .08, 22, 6, '#b9bdbb'); g.box(cx, yy + 22, cz, .6, .6, .6, '#ff3b30', { style: S.LAMP });
      for (const [px, pz] of [[-33.5, -33.5], [33.5, -33.5], [33.5, 33.5], [-33.5, 33.5]]) if (!this.nearPlace(cx + px, cz + pz, 6)) this.palm(g, cx + px, cz + pz, r, 7);
      this.storefront(b, cx, cz, 60, 60, nm);
    } else for (const ix of [-1, 1]) for (const iz of [-1, 1]) {
      const w = range(r, 27, 33), d = range(r, 27, 33), h = range(r, 28, 88), x = cx + ix * (35 - w / 2), z = cz + iz * (35 - d / 2), glass = r() < .6;
      if (sp && iz < 0) { if (ix < 0) this.landmark(g, b, sp, cx, cz - 18, 62, 30, r); continue; }
      const nm = pick(r, SHOPFRONTS); this.building(g, x, z, w, d, h, pick(r, glass ? TOWER : [...BRICK, ...CONCR, ...PASTEL]), glass ? S.GLASS : S.RESI, r, { shop: true, cell: glass ? 2.6 : 3.3, kind: h > 60 ? 'tower' : 'b', unit: nm, face: this.face(b, x, z, w, d), uw: range(r, 9, 13) });
      this.storefront(b, x, z, w, d, nm);
    }
  }
  landmark(g: GeoBuilder, b: Block, [name, h, c]: [string, number, string], x: number, z: number, w: number, d: number, r: Rng) {
    this.building(g, x, z, w, d, h, c, S.RESI, r, { cell: 3.4, floor: 3.8, unit: name, face: 2, dx: 2.1, uw: name === 'PALMERA BANK' || name === 'HOSPITAL' || name === 'POLICIA' ? 15 : 12, ud: 12 }); void b;
    const zf = z - d / 2; for (let i = -3; i <= 3; i++) g.cyl(x + i * 4.2, .15, zf - 1.6, .45, .38, 6.2, 20, '#c9c3b5', S.ROOF); g.box(x, 6.35, zf - 1.3, 30, 1, 3.2, '#c9c3b5', { style: S.ROOF, bottom: true }); this.sign(name, x, 8.6, zf - .3, 15, 2.8, Math.PI);
  }
  private mid(g: GeoBuilder, b: Block, r: Rng, cx: number, cz: number) {
    const sp = this.special(b);
    for (const iz of [-1, 1]) {
      if (sp && iz < 0) { this.landmark(g, b, sp, cx, cz - 21, 58, 26, r); continue; }
      let x = b.x0 + 6; while (x < b.x1 - 14) {
        let w = range(r, 13, 23); if (b.x1 - 6 - x - w < 12) w = b.x1 - 6 - x; const d = range(r, 22, 29), h = range(r, 9, 27), X = x + w / 2, Z = cz + iz * (36 - d / 2);
        const nm = pick(r, SHOPFRONTS); this.building(g, X, Z, w - .5, d, h, pick(r, r() < .5 ? BRICK : r() < .35 ? CONCR : PASTEL), r() < .75 ? S.RESI : S.DECO, r, { shop: true, cell: range(r, 2.7, 3.6), unit: nm, face: this.face(b, X, Z, w, d), uw: range(r, 8.5, 11.5), low: true });
        this.storefront(b, X, Z, w, d, nm); if (h > 18 && r() < .4) this.waterTower(g, X, .15 + h, Z); x += w;
      }
    }
    for (let i = 0; i < 3; i++) this.spot('crate', cx + range(r, -30, 30), .15, cz + range(r, -4, 4));
  }
  waterTower(g: GeoBuilder, x: number, y: number, z: number) { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(x + a, y, z + b, .16, 2.4, .16, '#4a3b30', { style: S.METAL }); g.cyl(x, y + 2.3, z, 1.7, 1.6, 2.6, 20, '#77583f', S.BARK); for (const q of [2.6, 3.4, 4.3]) g.cyl(x, y + q, z, 1.72, 1.71, .07, 20, '#3a3432', S.METAL); g.cyl(x, y + 4.9, z, 1.9, .1, 1.1, 20, '#4a3f38', S.METAL); }
  private deco(g: GeoBuilder, b: Block, r: Rng, cx: number, cz: number) {
    const isGarage = false; void isGarage; const n = 3, D = (b.z1 - b.z0 - 10) / n;
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
      const z = b.z0 + 5 + D * (k + .5), w = 29, d = D - 2.4, x = cx + s * (36 - w / 2), h = s > 0 ? range(r, 14, 34) : range(r, 11, 22), c = pick(r, PASTEL);
      const hot = (p: readonly number[]) => Math.hypot(p[0] - x - w / 2, p[1] - z) < 26, nm = s > 0 && hot(PLACES.home) ? 'CORAL HOTEL' : s > 0 && hot(PLACES.food1) ? 'TACO SOL' : pick(r, SHOPFRONTS);
      this.building(g, x, z, w, d, h, c, S.DECO, r, { shop: true, cell: 3.1, floor: 3.5, unit: nm, face: this.face(b, x, z, w, d), uw: Math.min(d - 3, range(r, 9, 12)) }); this.storefront(b, x, z, w, d, nm);
      if (s > 0) { // stepped crown + neon fin facing the sea
        const nc = pick(r, ['#ff7a59', '#4fe3cf', '#ffd166', '#7fd1ff', '#ff9fb0']), X = x + w / 2;
        g.box(x + 4, .15 + h, z, w * .55, 3.2, d * .5, c); this.ph.box(x + 4, h + 1.75, z, w * .55, 3.2, d * .5); g.box(x + 6, 3.35 + h, z, w * .3, 2.4, d * .25, c); for (const q of [3.2, 5.4]) g.box(x + (q < 4 ? 4 : 6), .15 + h + q - .2, z, w * (q < 4 ? .55 : .3) + .4, .2, d * (q < 4 ? .5 : .25) + .4, '#c9c3b5', { style: S.ROOF });
        g.box(X + .45, 6, z, .9, h, 1.5, '#d3cdbf'); for (const q of [-.85, .85]) g.box(X + .5, 6.4, z + q, .5, h - .6, .12, nc, { style: S.NEON });
        for (const y of [h * .55, h * .8]) g.box(X + .1, y, z, .12, .18, d * .94, nc, { style: S.NEON });
        g.box(X + 1.5, 3.9, z, 3, .25, d * .7, '#d3cdbf', { bottom: true });
      }
    }
  }
  private houses(g: GeoBuilder, b: Block, r: Rng, cx: number, cz: number) {
    const row = quarterOf(b.i, b.j) === 'row', n = row ? 6 : 4, W = (b.x1 - b.x0 - 12) / n;
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
      const x = b.x0 + 6 + W * (k + .5), z = cz + s * 20, two = row || r() < .7, w = row ? range(r, 11.3, 11.8) : two ? range(r, 11.2, 12.6) : range(r, 10.6, 12.2), d = range(r, 10, 12), h = two ? 5.9 : 2.95, c = pick(r, row ? ['#e8a090', '#8fc0c8', '#f0d078', '#a8c090', '#c8a0c0', '#f0e4cc', '#88a8d0', '#e0a868'] : HOUSE), roof = pick(r, ROOFS);
      if (this.nearPlace(x, cz + s * 40, 6)) { /* keep access clear */ }
      buildHouse(this.shell(g), new Frame(x, .3, z, s > 0 ? 0 : Math.PI), w, d, two, c, roof, mulberry(Math.floor(r() * 1e6))); this.footprints.push({ x, z, w, d, h, kind: 'house' });
      if (row) { painted(this, new Kit(g, new Frame(x, .3, z, s > 0 ? 0 : Math.PI), .3), w, d, h, c, r); if (k % 2) this.tree(g, x + W / 2, z + s * 13, r, range(r, .6, .85)); continue; }
      g.box(x - 3.4, .15, z - s * (d / 2 + 5), 6, .1, 3.6, '#e9e2d0'); if (r() < .5) g.box(x - 3.4, .2, z - s * (d / 2 + 5), 5, .08, 2.7, '#2aa7b5');
      for (let q = 0; q < 3; q++) this.foliage.add('bush', x + s * range(r, -w / 2 + 3.9, 0), .1, z + s * (d / 2 + .8), r() * 6, range(r, .9, 1.4));
      if (r() < .75) this.tree(g, x + W * .42, z + s * range(r, 2, 10), r, range(r, .7, 1)); else this.palm(g, x + W * .42, z + s * 6, r);
      for (const e of [-1, 1]) g.box(x + e * W / 2, .15, z - s * 6, .1, 1.3, 26, '#b9a88c', { style: S.WOOD });
    }
    g.box(cx, .15, cz, b.x1 - b.x0 - 12, 1.5, .12, '#b9a88c', { style: S.WOOD }); this.ph.box(cx, .8, cz, b.x1 - b.x0 - 12, 1.6, .2);
  }
  private portBlock(g: GeoBuilder, b: Block, r: Rng, cx: number, cz: number) {
    const cols = ['#b5452f', '#2d6a80', '#c9a13b', '#4d7a57', '#8c8f8e', '#d0672f'];
    if ((b.i + b.j) % 2 === 0) for (const s of [-1, 1]) {
      const c = pick(r, ['#9fa8a6', '#7d98a3', '#b08d6a', '#a8553f']), z = cz + s * 20, h = 10; const dp = buildShop(this.shell(g), new Frame(cx, .2, z + s * 13, s > 0 ? 0 : Math.PI), 64, 26, 'depot', '倉庫 7', mulberry(b.i * 97 + b.j * 31 + s), { w: 22, d: 19, dx: 0, color: c, style: S.CORR, cell: 4, h, sh: 6.6 }); void dp; this.sign('倉庫 7', cx, 4.6, z + s * 13.25, 8, 1.48, s > 0 ? 0 : Math.PI); this.ph.box(cx, h + 1, z, 64, 2, 26); this.footprints.push({ x: cx, z, w: 64, d: 26, h, kind: 'port' });
      g.quad([cx - 32.4, 10.1, z + 13.4], [cx + 32.4, 10.1, z + 13.4], [cx + 32.4, 13.4, z], [cx - 32.4, 13.4, z], '#7f8785', S.CORR); g.quad([cx + 32.4, 10.1, z - 13.4], [cx - 32.4, 10.1, z - 13.4], [cx - 32.4, 13.4, z], [cx + 32.4, 13.4, z], '#7f8785', S.CORR); g.tri([cx + 32, 10.1, z + 13], [cx + 32, 10.1, z - 13], [cx + 32, 13.3, z], c); g.tri([cx - 32, 10.1, z - 13], [cx - 32, 10.1, z + 13], [cx - 32, 13.3, z], c);
      for (let i = -2; i <= 2; i++) { if (Math.abs(i) < 2) continue; g.box(cx + i * 12, .15, z + s * 13.05, 6.5, 6, .15, '#5d6b6c', { style: S.CORR }); g.box(cx + i * 12, 7, z + s * 13.2, 1.2, .3, .5, '#ffd59a', { style: S.LAMP, bottom: true }); this.lamps.push([cx + i * 12, z + s * 15, 8]); }
    } else {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) { if (r() < .3 || (i === 1 && j === 2)) continue; const x = cx - 27 + i * 18, z = cz - 26 + j * 13, n = 1 + Math.floor(r() * 3); for (let k = 0; k < n; k++) g.box(x, .15 + k * 2.6, z, 12.2, 2.55, 2.5, pick(r, cols), { style: S.CORR }); if (r() < .6) { g.box(x, .15, z + 2.7, 12.2, 2.55, 2.5, pick(r, cols), { style: S.CORR }); this.ph.box(x, 1.4, z + 2.7, 12.2, 2.6, 2.5); } this.ph.box(x, .15 + n * 1.3, z, 12.2, n * 2.6, 2.5); this.footprints.push({ x, z, w: 12, d: 2.5, h: 3, kind: 'port' }); }
      if (b.j === 9) { const x = cx, z = b.z1 - 8; for (const s of [-1, 1]) for (const t of [-1, 1]) { g.box(x + s * 8, 0, z + t * 5, 1, 30, 1, '#b0562c', { style: S.METAL }); this.ph.box(x + s * 8, 8, z + t * 5, 1, 16, 1); } for (const s of [-1, 1]) g.beam([x + s * 3, 30, z - 14], [x + s * 3, 30, z + 46], 1.2, '#d9672f'); g.box(x, 29, z, 20, 1.6, 12, '#d9672f'); g.beam([x, 42, z], [x, 31, z + 44], .3, '#d9672f'); g.box(x, 30, z, 1.4, 12, 1.4, '#d9672f'); g.box(x, 26.5, z + 24, 4, 2.4, 3, '#e9e2d0'); }
    }
    for (let i = 0; i < 6; i++) this.spot('crate', cx + range(r, -34, 34), .15, cz + range(r, -3.5, 3.5));
  }
  /** Garden pond: a grassy bank with stones, a muddy bed you can wade through, reeds and water lilies. */
  pond: { x: number; z: number; in: (x: number, z: number) => boolean } | null = null;
  private pondAt(g: GeoBuilder, px: number, pz: number, r: Rng) {
    const N = 48, K = (a: number) => 1 + .06 * Math.sin(a * 2 + 1) + .05 * Math.sin(a * 3 + .4), P = (i: number, k: number, y: number): [number, number, number] => { const a = i / N * Math.PI * 2, q = K(a); return [px + Math.cos(a) * 23 * q * k, y, pz + Math.sin(a) * 17 * q * k]; };
    const W = .42, ring = [[.9, .16, '#3a3526', S.SAND], [.985, .47, '#4d4a33', S.SAND], [1.03, .52, '#5f7d3a', S.GRASS], [1.13, .15, '#5f7d3a', S.GRASS]] as const;
    for (let i = 0; i < N; i++) { for (let j = 0; j < 3; j++) g.quad(P(i, ring[j][0], ring[j][1]), P(i + 1, ring[j][0], ring[j][1]), P(i + 1, ring[j + 1][0], ring[j + 1][1]), P(i, ring[j + 1][0], ring[j + 1][1]), ring[j][2], ring[j][3]); g.tri([px, .165, pz], P(i + 1, .91, .165), P(i, .91, .165), '#3a3526', S.SAND); if (i % 2 === 0) this.ph.hull([i, i + 2].flatMap(q => ring.flatMap(([k, y]) => P(q, k, y)).concat(P(q, .9, .05), P(q, 1.13, .05)))); }
    for (let i = 0; i < 58; i++) { const a = r() * 48, p = P(a, range(r, .97, 1.06), 0), s = Math.pow(r(), 2.2) * .62 + .16; g.ball(p[0], .38, p[2], s, pick(r, ['#8a857b', '#77736a', '#9a948a', '#6c6a60']), S.ROCK, r(), .62, 2); }
    for (let c = 0; c < 11; c++) { const a = r() * 48; for (let i = 0; i < 34; i++) { const p = P(a + range(r, -.9, .9), range(r, .9, .985), 0), h = range(r, .7, 1.5), t = r() * 6.28; g.leaf(p[0], .2, p[2], Math.cos(t) * .22, 1, Math.sin(t) * .22, h, .018, pick(r, ['#5d7a34', '#6e8a3c', '#7d8a46', '#4c6a2e']), .9); if (i % 8 === 0) { g.cyl(p[0], .2, p[2], .006, .005, h * .95, 5, '#8a8a50'); g.cyl(p[0], .2 + h * .8, p[2], .02, .02, .16, 7, '#5a3a22'); } } }
    for (let c = 0; c < 7; c++) { const a = r() * 48, k = range(r, .45, .8); for (let i = 0; i < 9; i++) { const q = P(a, k, 0), x = q[0] + range(r, -1.5, 1.5), z = q[2] + range(r, -1.5, 1.5), R = range(r, .16, .32), t = r() * 6, col = pick(r, ['#4f7a3a', '#3f6a34', '#62883c']); for (let j = 0; j < 11; j++) { const u = t + j * .53, v = u + .53; g.tri([x, W + .012, z], [x + Math.cos(v) * R, W + .018, z + Math.sin(v) * R], [x + Math.cos(u) * R, W + .018, z + Math.sin(u) * R], col, S.LEAF); } if (i % 4 === 0) for (let j = 0; j < 12; j++) { const u = j * 2.4, e = j < 7 ? .35 : 1.3; g.leaf(x, W + .03, z, Math.cos(u), e, Math.sin(u), .12, .028, j % 3 ? '#f3c6d6' : '#fbeef2', 1.1); } } }
    const sh = new THREE.Shape(Array.from({ length: N }, (_, i) => { const p = P(i, .975, 0); return new THREE.Vector2(p[0] - px, -(p[2] - pz)); })), m = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), pondMat); m.position.set(px, W, pz); m.receiveShadow = true; this.group.add(m);
    this.pond = { x: px, z: pz, in: (x, z) => { const u = (x - px) / 23, v = (z - pz) / 17; return Math.hypot(u, v) < K(Math.atan2(v, u)) * .965; } };
  }
  private parkBlock(g: GeoBuilder, b: Block, r: Rng, cx: number, cz: number) {
    g.box(cx, .16, cz, 6, .03, b.z1 - b.z0 - 8, '#b3a88f', { style: S.PAVE }); g.box(cx, .165, cz, b.x1 - b.x0 - 8, .03, 6, '#b3a88f', { style: S.PAVE });
    g.cyl(cx, .12, cz, 13, 13, .1, 32, '#b3a88f', S.PAVE); g.cyl(cx, .15, cz, 6.2, 6, .7, 24, '#efe8d8'); g.cyl(cx, .8, cz, 5.5, 5.5, .08, 24, '#2aa7b5'); g.cyl(cx, .8, cz, .8, .5, 2.6, 10, '#efe8d8'); g.cyl(cx, 3.2, cz, .4, 2.2, .5, 16, '#efe8d8'); this.ph.post(cx, cz, 6.1, 1.2);
    const px = cx + 48, pz = cz + 44; this.pondAt(g, px, pz, r);
    this.shrine(g, cx - 46, cz - 40);
    for (let i = 0; i < 95; i++) { const x = range(r, b.x0 + 8, b.x1 - 8), z = range(r, b.z0 + 8, b.z1 - 8); if (Math.abs(x - cx + 46) < 14 && z > cz - 58 && z < cz - 4) continue; if (Math.abs(x - cx) < 6 || Math.abs(z - cz) < 6 || Math.hypot(x - cx, z - cz) < 16 || Math.hypot((x - px) / 27, (z - pz) / 22) < 1 || Math.hypot(x - 154, z + 246) < 23 || (x < cx - 25 && z > cz + 25 && x > cx - 75)) continue; r() < .8 ? this.tree(g, x, z, r) : this.palm(g, x, z, r); }
    for (const [x, z, y] of [[cx + 9, cz + 9, -2.4], [cx - 9, cz + 9, 2.4], [cx + 9, cz - 9, -.8], [cx - 9, cz - 9, .8]]) this.bench(g, x, z, y);
    this.ramp(g, cx - 66, cz + 42, Math.PI / 2, 6, 11, 2.7); this.ramp(g, cx - 30, cz + 42, -Math.PI / 2, 6, 11, 2.7);
  }
  /** Small shrine in the park: approach, torii, lanterns and a hall you can step into. */
  private shrine(g: GeoBuilder, x: number, z: number) {
    const red = '#b8341c', f = new Frame(x, .5, z, 0), wd = '#6a4028'; g.box(x, .1, z - 4.6, 14, .38, 13.4, '#a8a298', { style: S.ROOF }); this.ph.box(x, .3, z - 4.6, 14, .36, 13.4); for (const [i, y] of [[0, .2], [1, .1]]) { g.box(x, .1, z + 2.35 + i * .4, 5, y + .08, .42, '#a8a298', { style: S.ROOF }); } this.ph.hull([-2.5, 2.5].flatMap(q => [x + q, .1, z + 3.2, x + q, .48, z + 2.1, x + q, .1, z + 2.1]));
    buildShop(this.shell(g), f, 9.4, 8.4, 'shrine', '潮風神社', mulberry(808), { w: 8.4, d: 7.2, dx: 0, color: '#d8ceb4', style: S.PLASTER, cell: 3, h: 3.9 }); g.box(x, 4.4, z - 4.2, 10.4, .3, 9.4, wd, { style: S.WOOD, bottom: true }); this.ph.box(x, 5.2, z - 4.2, 9.4, 1.6, 8.4);
    // sweeping tiled roof
    const N = 8, prof = (t: number) => 4.6 + Math.pow(1 - t, 1.7) * 3.1, C = '#3c4246'; for (const s of [-1, 1]) for (let i = 0; i < N; i++) { const a = i / N, b = (i + 1) / N, za = z - 4.2 + s * a * 6.6, zb = z - 4.2 + s * b * 6.6, ya = prof(a), yb = prof(b), w = 6.6; s > 0 ? g.quad([x - w, yb, zb], [x + w, yb, zb], [x + w, ya, za], [x - w, ya, za], C, S.TILE) : g.quad([x + w, yb, zb], [x - w, yb, zb], [x - w, ya, za], [x + w, ya, za], C, S.TILE); s > 0 ? g.quad([x + w, yb - .16, zb], [x - w, yb - .16, zb], [x - w, ya - .16, za], [x + w, ya - .16, za], wd, S.WOOD) : g.quad([x - w, yb - .16, zb], [x + w, yb - .16, zb], [x + w, ya - .16, za], [x - w, ya - .16, za], wd, S.WOOD); for (const e of [-1, 1]) g.beam([x + e * w, ya - .06, za], [x + e * w, yb - .06, zb], .2, wd, S.WOOD); }
    g.box(x, 7.6, z - 4.2, 13.6, .34, .5, C, { style: S.TILE }); for (const e of [-1, 1]) { for (const k of [-1, 1]) g.beam([x + e * 5.6, 7.7, z - 4.2], [x + e * 5.6, 8.9, z - 4.2 + k * 1], .16, wd, S.WOOD); g.tri([x + e * 4.7, 4.6, z - 4.2 + e * 4.1], [x + e * 4.7, 4.6, z - 4.2 - e * 4.1], [x + e * 4.7, 7.4, z - 4.2], '#d8ceb4', S.PLASTER); for (const zz of [z + .9]) { g.cyl(x + e * 4.2, .48, zz, .17, .16, 4.2, 14, wd, S.WOOD); this.ph.post(x + e * 4.2, zz, .2, 5); } } g.beam([x - 4.2, 3.7, z + .9], [x + 4.2, 3.7, z + .9], .34, '#c8b070', S.FABRIC);
    // approach, lanterns, torii
    g.box(x, .16, z + 17, 3.6, .035, 27, '#b8b2a4', { style: S.PAVE }); for (let k = 0; k < 3; k++) for (const e of [-1, 1]) { const X = x + e * 3.1, Z = z + 7 + k * 7; g.box(X, .15, Z, .8, .25, .8, '#9a958a', { style: S.ROOF }); g.cyl(X, .4, Z, .17, .15, 1.1, 10, '#9a958a', S.ROOF); g.box(X, 1.5, Z, .62, .12, .62, '#9a958a', { style: S.ROOF }); g.box(X, 1.62, Z, .4, .4, .4, '#ffdca0', { style: S.LAMP }); g.box(X, 2.02, Z, .9, .28, .9, '#8a857a', { style: S.ROOF, taper: .35 }); this.ph.post(X, Z, .35, 2.2); }
    for (const Z of [z + 11, z + 26]) { for (const e of [-1, 1]) { g.cyl(x + e * 2.5, .15, Z, .24, .19, 4.9, 18, red); g.cyl(x + e * 2.5, .15, Z, .3, .3, .5, 18, '#26282a'); this.ph.post(x + e * 2.5, Z, .26, 5); } g.box(x, 3.95, Z, 6.1, .3, .24, red, { bottom: true }); g.box(x, 4.95, Z, 7, .32, .34, red, { bottom: true }); g.box(x, 5.27, Z, 7.5, .16, .5, '#26282a', { bottom: true }); g.box(x, 4.25, Z, .5, .7, .16, '#26282a'); }
    this.footprints.push({ x, z: z - 4.2, w: 9.4, d: 8.4, h: 7, kind: 'house' });
  }
  private villas(g: GeoBuilder, b: Block, r: Rng, cx: number, cz: number) {
    for (const s of [-1, 1]) { const z = cz + s * 20, x = cx - 6, c = '#f4efe4';
      const vf = new Frame(x, .2, z + s * 7.5, s > 0 ? 0 : Math.PI); buildShop(this.shell(g), vf, 26, 15, 'villa', 'VILLA', mulberry(Math.floor(r() * 1e6)), { w: 20, d: 12.5, dx: 0, color: c, style: S.GLASS, cell: 3.2, h: 4 }); g.box(x, .1, z + s * 11, 3, .07, 7, '#d8d0be', { style: S.PAVE }); g.box(x - 5, 4.15, z, 17, 3.6, 12, c, { style: S.GLASS, cell: 2.8, floor: 3.6, seed: r(), top: '#d8cdb8' }); g.box(x + 1, 4.1, z, 30, .35, 18, c); g.box(x - 5, 7.7, z, 20, .35, 15, c); this.ph.box(x - 5, 6, z, 17, 3.9, 12); this.ph.box(x, 4.2, z, 26, .35, 15); this.footprints.push({ x, z, w: 26, d: 15, h: 8, kind: 'house' });
      g.box(x + 24, .16, z, 12, .1, 18, '#e9dcc2', { style: S.PAVE }); g.box(x + 24, .22, z, 7, .08, 13, '#2aa7b5'); g.box(x + 24, .2, z, 7.6, .08, 13.6, '#fbf6ea'); for (let k = 0; k < 4; k++) this.palm(g, x + 32, z - 9 + k * 6, r, range(r, 6, 9)); for (let k = 0; k < 3; k++) this.palm(g, x - 18, z - 8 + k * 8, r);
    }
  }
  /** Terminal block: hall facing the apron side road, control tower, car park. */
  private airport(g: GeoBuilder, b: Block, r: Rng, cx: number, cz: number) {
    const f = new Frame(cx + 32, .2, cz, Math.PI / 2), h = 8.4, W = 62, D = 26; buildShop(this.shell(g), f, W, D, 'terminal', 'PALMERA AIRPORT', mulberry(4242), { w: 42, d: 19, dx: -5, color: '#c9cfd0', style: S.GLASS, cell: 3, h, sh: 6.6, glass: 6.2 }); this.ph.box(cx + 32 - D / 2, h + .6, cz, D, 1, W);
    const top = (x: number, yy: number): [number, number] => [x, yy]; const N = 14; for (let i = 0; i < N; i++) { const u = (q: number) => top(cx + 32 + 5 - q * (D + 8), h + .3 + Math.sin(q * Math.PI * .8 + .35) * 2.6), [xa, ya] = u(i / N), [xb, yb] = u((i + 1) / N), z0 = cz - W / 2 - 2, z1 = cz + W / 2 + 2; g.quad([xb, yb, z1], [xa, ya, z1], [xa, ya, z0], [xb, yb, z0], '#e6e8e6', S.METAL); g.quad([xa, ya - .35, z1], [xb, yb - .35, z1], [xb, yb - .35, z0], [xa, ya - .35, z0], '#c4c8c8', S.METAL); g.quad([xa, h - .1, z1 - 2.05], [xb, h - .1, z1 - 2.05], [xb, yb - .3, z1 - 2.05], [xa, ya - .3, z1 - 2.05], '#4a6068', S.GLOSS); g.quad([xb, h - .1, z0 + 2.05], [xa, h - .1, z0 + 2.05], [xa, ya - .3, z0 + 2.05], [xb, yb - .3, z0 + 2.05], '#4a6068', S.GLOSS); g.box((xa + xb) / 2, (ya + yb) / 2 - .4, z1, Math.abs(xb - xa) + .05, .5, .16, '#f2f3f0', { style: S.METAL, bottom: true }); g.box((xa + xb) / 2, (ya + yb) / 2 - .4, z0, Math.abs(xb - xa) + .05, .5, .16, '#f2f3f0', { style: S.METAL, bottom: true }); }
    for (let i = 0; i < 7; i++) { const z = cz - 27 + i * 9; g.cyl(cx + 35.6, .15, z, .2, .2, h + 1, 14, '#e4e6e4', S.METAL); this.ph.post(cx + 35.6, z, .22, 8); } this.sign('PALMERA AIRPORT', cx + 32.35, 7.35, cz, 15, 1.9, Math.PI / 2); this.footprints.push({ x: cx + 19, z: cz, w: D, d: W, h, kind: 'air' });
    // control tower
    const tx = cx - 26, tz = cz - 26; g.cyl(tx, .15, tz, 2.7, 2.1, 27, 28, '#d8dad4', S.ROOF); g.cyl(tx, 27, tz, 2.2, 4.4, 1.6, 28, '#c4c8c4', S.ROOF); g.cyl(tx, 28.6, tz, 4.2, 4.9, 3, 20, '#22353c', S.GLOSS); for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283; g.beam([tx + Math.cos(a) * 4.22, 28.6, tz + Math.sin(a) * 4.22], [tx + Math.cos(a) * 4.92, 31.6, tz + Math.sin(a) * 4.92], .12, '#e8eae6', S.METAL); } g.cyl(tx, 31.6, tz, 5.3, 5.1, .7, 28, '#e8eae6', S.ROOF); g.cyl(tx, 32.3, tz, .1, .06, 6, 8, '#c8402c', S.METAL); g.box(tx, 38.2, tz, .4, .4, .4, '#ff3b30', { style: S.LAMP }); this.ph.box(tx, 14, tz, 4.6, 28, 4.6); this.ph.box(tx, 30, tz, 8.6, 5, 8.6); this.footprints.push({ x: tx, z: tz, w: 6, d: 6, h: 33, kind: 'tower' });
    g.box(cx - 17, .155, cz + 8, 30, .02, 50, '#4a4c4e', { style: S.ROOF }); for (let i = 0; i < 12; i++) for (const e of [-1, 1]) { g.box(cx - 17 + e * 9, .18, cz - 14 + i * 4, 5, .006, .12, '#e8e8e2'); if (i < 11 && r() < .5) this.parking.push({ x: cx - 17 + e * 9, z: cz - 12 + i * 4, yaw: e * Math.PI / 2 }); }
    for (let i = 0; i < 6; i++) this.palm(g, cx + 38.6, cz - 33 + i * 13.2, r, 7);
  }
  /** Reclaimed land with runway, taxiways, apron and hangars. */
  private airfield() {
    const g = new GeoBuilder(), tar = new GeoBuilder(), A = AIR, w = A.x1 - A.x0, d = A.z1 - A.z0, cx = (A.x0 + A.x1) / 2, cz = (A.z0 + A.z1) / 2, [rx0, rz0, rx1, rz1] = A.run, [ax0, az0, ax1, az1] = A.apron, rz = (rz0 + rz1) / 2; this.ph.box(cx, -5, cz, w, 10, d); g.box(cx, -9, cz, w, 8.93, d, '#8f8a80', { style: S.ROOF, top: '#66763f', topStyle: S.GRASS });
    const slab = (x0: number, z0: number, x1: number, z1: number, c: string, y = 0, st: number = S.ROOF) => g.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], c, st, 0, x1 - x0, z1 - z0), mark = (x0: number, z0: number, x1: number, z1: number, c = '#e6e6de') => slab(x0, z0, x1, z1, c, .035, S.PLAIN);
    const asphalt = (x0: number, z0: number, x1: number, z1: number) => this.roadQuad(tar, x0, z0, x1, z1, true, 1); asphalt(rx0, rz0, rx1, rz1); slab(ax0, az0, ax1, az1, '#a09d95'); slab(968, 300, ax0, 420, '#a09d95'); for (const x of [900, 1106, 1300]) asphalt(x - 9, x === 1106 ? az1 : 436, x + 9, rz0); asphalt(891, 418, ax0, 436); asphalt(ax1, 418, 1309, 436); this.add(tar, false, roadMat);
    for (let x = rx0 + 60; x < rx1 - 60; x += 30) mark(x, rz - .45, x + 16, rz + .45); for (const [x, s] of [[rx0 + 8, 1], [rx1 - 8, -1]]) { for (let i = -5; i <= 5; i++) if (i) mark(Math.min(x, x + s * 24), rz + i * 2.5 - .8, Math.max(x, x + s * 24), rz + i * 2.5 + .8); for (const e of [-1, 1]) mark(Math.min(x + s * 90, x + s * 116), rz + e * 6 - 1.6, Math.max(x + s * 90, x + s * 116), rz + e * 6 + 1.6); } for (const z of [rz0 + 1, rz1 - 1.4]) mark(rx0, z, rx1, z + .4); for (const x of [900, 1106, 1300]) mark(x - .15, 428, x + .15, rz0, '#e0b030'); mark(900, 426.8, 1300, 427.1, '#e0b030'); for (const x of [1006, 1030, 1054, 1096, 1130]) { mark(x - .12, 384, x + .12, 427, '#e0b030'); mark(x - 3, 383.8, x + 3, 384.1, '#e0b030'); }
    for (let x = rx0; x <= rx1; x += 26) for (const z of [rz0 - 1.2, rz1 + 1.2]) { g.box(x, 0, z, .18, .3, .18, '#fff1c8', { style: S.LAMP }); } for (let i = 0; i < 10; i++) for (const [x, c] of [[rx0 - 2, '#54ff9a'], [rx1 + 2, '#ff4a3a']] as [number, string][]) g.box(x, 0, rz - 14 + i * 3.1, .2, .3, .2, c, { style: S.LAMP });
    for (const x of [996, 1040, 1084, 1128, 1172, 1216]) { this.lamp(g, x, 366, 0, 1, 11); }
    // hangars: open arches you can taxi into
    [1012, 1056, 1144].forEach((x, k) => { const Wd = 17, L = 30, z0 = 296, H = 9.5, n = 16, c = ['#8fa3a8', '#a8a08e', '#7d8f86'][k], P = (t: number, z: number, o = 0): [number, number, number] => [x + Math.cos(t) * (Wd + o), Math.pow(Math.sin(t), .75) * (H + o), z]; for (let i = 0; i < n; i++) { const a = i / n * Math.PI, b = (i + 1) / n * Math.PI; g.quad(P(a, z0 + L, .3), P(a, z0, .3), P(b, z0, .3), P(b, z0 + L, .3), c, S.CORR); g.quad(P(a, z0), P(a, z0 + L), P(b, z0 + L), P(b, z0), '#b4b8b4', S.CORR); g.tri([x, 0, z0], P(b, z0, .3), P(a, z0, .3), c, S.CORR); g.tri([x, 0, z0 + .1], P(a, z0 + .1), P(b, z0 + .1), '#b4b8b4', S.CORR); g.quad(P(a, z0 + L), P(a, z0 + L, .3), P(b, z0 + L, .3), P(b, z0 + L), '#e2ded2', S.METAL); if (i % 2 === 0) for (const z of [z0 + 6, z0 + 14, z0 + 22]) g.beam(P(a, z, -.25), P(i / n * Math.PI + 2 / n * Math.PI, z, -.25), .22, '#6a7074', S.METAL); const m = (a + b) / 2, q = P(m, z0 + L / 2, .15), len = Math.hypot(P(b, 0)[0] - P(a, 0)[0], P(b, 0)[1] - P(a, 0)[1]), ang = Math.atan2(P(b, 0)[1] - P(a, 0)[1], P(b, 0)[0] - P(a, 0)[0]); this.ph.world.createCollider(RAPIER.ColliderDesc.cuboid(len / 2, .15, L / 2).setTranslation(...q).setRotation({ x: 0, y: 0, z: Math.sin(ang / 2), w: Math.cos(ang / 2) }).setCollisionGroups(groups(GRP.STATIC, 0xffff))); }
      this.ph.box(x, H / 2, z0, Wd * 2, H, .3); slab(x - Wd, z0, x + Wd, z0 + L, '#8a8882', .02); for (const e of [-1, 1]) { for (let i = 0; i < 3; i++) { g.box(x + e * 13.4, 0, z0 + 3 + i * 2.2, 1.4, 1, 1.9, ['#b8392c', '#3a5a78', '#c8902c'][i], { style: S.METAL }); this.ph.box(x + e * 13.4, .5, z0 + 3 + i * 2.2, 1.4, 1, 1.9); } g.box(x + e * 6, 8.2, z0 + 15, .5, .15, 12, '#fff2d8', { style: S.LAMP, bottom: true }); } this.lamps.push([x, z0 + 15, 9]); this.footprints.push({ x, z: z0 + L / 2, w: Wd * 2, d: L, h: H, kind: 'air' }); for (let i = 0; i < 4; i++) g.cyl(x - 9 + i * .8, .02, z0 + 1.6, .32, .32, .95, 16, i % 2 ? '#2a5a8a' : '#b8392c', S.METAL); });
    // windsock, fuel truck, tyres, boundary rail
    g.cyl(1250, 0, 446, .09, .06, 7, 10, '#e4e4de', S.METAL); this.ph.post(1250, 446, .1, 7); for (let i = 0; i < 5; i++) g.cyl(1250 + .3 + i * .62, 6.6 - i * .12, 446, .3 - i * .035, .3 - i * .035, .01, 10, '#e4572e'); for (let i = 0; i < 5; i++) g.beam([1250 + i * .7, 6.75 - i * .1, 446], [1250.7 + i * .7, 6.65 - i * .1, 446], .55 - i * .07, i % 2 ? '#f4f0e4' : '#e4572e', S.FABRIC);
    g.box(1216, .5, 330, 2.3, .4, 7, '#26282a', { style: S.METAL }); g.box(1216, .9, 332.6, 2.2, 1.7, 1.7, '#e8e6de'); g.box(1216, 1.5, 333.47, 1.9, .8, .02, '#1a2226', { style: S.GLOSS }); g.beam([1216, 1.95, 331], [1216, 1.95, 326.8], 1.9, '#d8a020', S.METAL); for (const e of [-1, 1]) for (const z of [327.6, 329, 332.6]) g.ball(1216 + e * 1.05, .5, z, .5, '#17181a', 0, 0, 1, 2); this.ph.box(1216, 1.4, 330, 2.4, 2.8, 7.4);
    const rail = (x0: number, z0: number, x1: number, z1: number) => { for (const y of [.5, .9]) g.beam([x0, y, z0], [x1, y, z1], .09, '#a9adab', S.METAL); const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 7); for (let i = 0; i <= n; i++) g.box(x0 + (x1 - x0) * i / n, -.1, z0 + (z1 - z0) * i / n, .12, 1.05, .12, '#8f9492'); this.ph.box((x0 + x1) / 2, .5, (z0 + z1) / 2, Math.max(.2, x1 - x0), 1, Math.max(.2, z1 - z0)); }; rail(A.x0 + 1, A.z0 + 1, A.x0 + 1, 289); rail(A.x0 + 1, 311, A.x0 + 1, 440); rail(A.x0 + 1, A.z0 + 1, 1240, A.z0 + 1); rail(1240, A.z0 + 1, 1240, 414);
    this.add(g);
  }
  private marina(g: GeoBuilder, b: Block, r: Rng, cx: number, cz: number) { this.building(g, cx + 8, cz, 40, 30, 12, '#f6efe0', S.DECO, r, { shop: true, unit: 'CLUB ORILLA', face: 0, uw: 14, ud: 13 }); this.sign('CLUB ORILLA', cx - 12.3, 8, cz, 16, 3, -Math.PI / 2); for (let i = 0; i < 6; i++) this.palm(g, cx - 28, cz - 30 + i * 12, r); }

  private ramp(g: GeoBuilder, x: number, z: number, yaw: number, w: number, l: number, h: number, y = .1) {
    const c = Math.cos(yaw), s = Math.sin(yaw), P = (a: number, yy: number, b: number): [number, number, number] => [x + a * c + b * s, y + yy, z - a * s + b * c], pts: number[] = [], W = w / 2, L = l / 2;
    const a = P(-W, 0, -L), b = P(W, 0, -L), d = P(W, h, L), e = P(-W, h, L), f = P(W, 0, L), i = P(-W, 0, L);
    g.quad(a, e, d, b, '#e0a23a', S.PLAIN); g.quad(i, f, d, e, '#8a5a34'); g.tri(b, d, f, '#8a5a34'); g.tri(a, i, e, '#8a5a34'); for (let k = 0; k < 3; k++) { const t = .2 + k * .28; g.quad(P(-W * .7, h * t + .03, -L + l * t), P(0, h * (t + .1) + .03, -L + l * (t + .1)), P(W * .7, h * t + .03, -L + l * t), P(0, h * (t + .03) + .03, -L + l * (t + .03)), '#fbf6ea'); g.quad(P(0, h * (t + .03) + .03, -L + l * (t + .03)), P(W * .7, h * t + .03, -L + l * t), P(0, h * (t + .1) + .03, -L + l * (t + .1)), P(-W * .7, h * t + .03, -L + l * t), '#fbf6ea'); }
    for (const q of [a, b, d, e, f, i]) pts.push(...q); this.ph.hull(pts); this.ramps.push({ x, z, r: Math.max(w, l) });
  }
  /** One continuous landscape around the built-up plates: a coarse grid in the hills, a finer one along the shore. */
  private terrain() {
    const cs = ['#5c6f3a', '#667341', '#6f7446'].map(c => new THREE.Color(c)), cr = new THREE.Color('#7d7058'), tc = new THREE.Color(), hills = (x: number, z: number) => x < -540 || z < -540;
    for (const fine of [false, true]) {
      const st = fine ? 7 : 14, g = new GeoBuilder(), id = new Map<string, number>(), hs = new Map<string, number>(), H = (x: number, z: number) => { const k = x + ',' + z; let y = hs.get(k); if (y === undefined) hs.set(k, y = onPlate(x, z, 4) ? -1.9 : groundAt(x, z)); return y; };
      const V = (x: number, z: number) => { const k = x + ',' + z; let i = id.get(k); if (i === undefined) { const y = H(x, z), e = 5, nx = groundAt(x - e, z) - groundAt(x + e, z), nz = groundAt(x, z - e) - groundAt(x, z + e), l = Math.hypot(nx, e * 2, nz); tc.copy(cs[0]).lerp(cs[2], noise(x * .02 + 9, z * .02)).lerp(cs[1], noise(x * .07, z * .07) * .6).lerp(cr, smooth(105, 205, y + (noise(x * .03, z * .03) - .5) * 70)); i = g.vert([x, y, z], [nx / l, e * 2 / l, nz / l], tc, 0, 0, S.ROCK, sandy(x, z)); id.set(k, i); } return i; };
      const flush = () => { if (g.empty) return; this.add(g, false); this.ph.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(g.pos), new Uint32Array(g.idx)).setCollisionGroups(groups(GRP.STATIC, 0xffff)).setFriction(.7)); g.pos = []; g.nor = []; g.col = []; g.dat = []; g.cel = []; g.idx = []; id.clear(); };
      const x0 = fine ? -540 : -1520, z0 = fine ? -540 : -1520, x1 = fine ? 1720 : 902, z1 = fine ? 1070 : 902, T = 280; for (let X = x0; X < x1; X += T) for (let Z = z0; Z < z1; Z += T) { for (let x = X; x < X + T; x += st) for (let z = Z; z < Z + T; z += st) { if (hills(x + 1, z + 1) === fine) continue; if (onPlate(x, z) && onPlate(x + st, z + st) && onPlate(x, z + st) && onPlate(x + st, z)) continue; if (Math.max(H(x, z), H(x + st, z), H(x, z + st), H(x + st, z + st)) < -5) continue; const a = V(x, z + st), b = V(x + st, z + st), c = V(x + st, z), d = V(x, z); g.idx.push(a, b, c, a, c, d); } flush(); }
    }
    const rr = mulberry(12); for (let i = 0; i < 1500; i++) { const west = rr() < .5, x = west ? -545 - Math.pow(rr(), 1.4) * 230 : -520 + rr() * 1040, z = west ? -520 + rr() * 1040 : -545 - Math.pow(rr(), 1.4) * 230, y = groundAt(x, z); if (y > .3) this.foliage.add('tree', x, y - .3, z, rr() * 6, .9 + rr() * .7); }
    // woods on the headland and the islets, palms closer to the water, rocks where the shore is short
    const near = (x: number, z: number) => onPlate(x, z, -3) || Math.abs(x - 624) < 118 && Math.abs(z) < 16 || x > 508 && x < 850 && [-100, 100, 300].some(q => Math.abs(z - q) < 15); let trees = 0, rocks = 0; const g = new GeoBuilder();
    for (let i = 0; i < 26000 && (trees < 620 || rocks < 420); i++) { const x = -540 + rr() * 2230, z = -540 + rr() * 1580; if (near(x, z)) continue; const { s, h } = coast(x, z); if (s < -3) continue; if (s < 3.5 && rocks < 420 && noise(x * .03, z * .03) > .52) { const r = .5 + rr() * rr() * 2.4; g.ball(x, groundAt(x, z), z, r, '#7d786e', S.ROCK, rr(), .7, 1); if (r > 1) this.ph.box(x, groundAt(x, z), z, r * 1.5, r * 1.2, r * 1.5); rocks++; } else if (s > 13 && trees < 620) { if (h > 2.2 && noise(x * .03 + 5, z * .03) > .34) { this.tree(g, x, z, rr, .8 + rr() * .7, groundAt(x, z) - .1); trees++; } else if (rr() < .16 && x > 520) { this.palm(g, x, z, rr, undefined, true, groundAt(x, z) - .05); trees++; } } }
    this.add(g);
    const f = new GeoBuilder(); for (const [z, a] of [[250, 0], [-290, Math.PI]]) this.ramp(f, 542, z, a, 7, 12, 3, groundAt(542, z) - .02); this.ramp(f, -450, 455, Math.PI / 2, 7, 12, 3.2, .15); this.ramp(f, 520, 480, 0, 6, 10, 2.4, .1); this.add(f);
  }

  /** Former street segments: paving, a strip of lawn with trees, benches and planters. */
  private promenades() {
    const g = new GeoBuilder(), r = mulberry(404); for (const p of PROMENADES) {
      const [x0, z0, x1, z1] = promenadeRect(p), h = !!p[2], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, L = h ? w : d, at = (t: number, o: number): [number, number] => h ? [cx + t, cz + o] : [cx + o, cz + t]; this.cur = null;
      g.box(cx, -.1, cz, w + .1, .245, d + .1, '#a59a8a', { style: S.PAVE }); this.ph.box(cx, -.35, cz, w, 1, d); this.parking = this.parking.filter(q => q.x < x0 - 1 || q.x > x1 + 1 || q.z < z0 - 1 || q.z > z1 + 1);
      for (const e of [-1, 1]) { const [bx, bz] = at(e * (L / 2 - .1), 0); g.box(bx, -.1, bz, h ? .22 : d, .262, h ? w * 0 + d : .22, '#a9a69f', { style: S.ROOF }); }
      if (!promenade(this, g, p, cx, cz, L, r)) for (let k = 0; k < 4; k++) { const t = (k - 1.5) * L / 4.3, [lx, lz] = at(t, 0), a = L / 4.3 - 5; g.box(lx, .1, lz, h ? a : 4.4, .16, h ? 4.4 : a, '#b8b0a2', { style: S.ROOF, top: '#5d7a3c', topStyle: S.GRASS }); this.ph.box(lx, .13, lz, h ? a : 4.4, .26, h ? 4.4 : a); for (const q of [-.3, .3]) { const [tx, tz] = at(t + q * a, (r() - .5) * 1.6); if (r() < .75) this.tree(g, tx, tz, r); else this.palm(g, tx, tz, r); } const [sx, sz] = at(t + (r() - .5) * 4, 3.3 * (k % 2 ? 1 : -1)); this.bench(g, sx, sz, h ? (k % 2 ? 0 : Math.PI) : (k % 2 ? Math.PI / 2 : -Math.PI / 2)); }
      for (const t of [-L / 2 + 2, L / 2 - 2]) for (const o of [-5, -2.5, 0, 2.5, 5]) { const [bx, bz] = at(t, o); g.cyl(bx, .1, bz, .13, .12, .85, 10, '#3c4245', S.METAL); this.ph.post(bx, bz, .15, 1); }
    }
    this.add(g);
  }

  // ---- instanced bits -------------------------------------------------------
  private trafficLights() {
    const g = new GeoBuilder(); const items: { x: number; y: number; z: number; n: number; h: boolean; k: number }[] = [];
    for (const n of NODES) { if (!hasLight(n)) continue; for (const m of ADJ[n]) {
      const dx = Math.sign(nodeX(n) - nodeX(m)), dz = Math.sign(nodeZ(n) - nodeZ(m)), rx = -dz, rz = dx, X = nodeX(n), Z = nodeZ(n), px = X + dx * 8.9 + rx * 8.9, pz = Z + dz * 8.9 + rz * 8.9;
      g.cyl(px, 0, pz, .12, .09, 6.2, 6, '#3c4245', S.METAL); this.ph.post(px, pz, .14, 6); const hx = X + dx * 8.9 + rx * 3.2, hz = Z + dz * 8.9 + rz * 3.2; g.beam([px, 6, pz], [hx, 6, hz], .1, '#3c4245', S.METAL); g.box(hx, 5.1, hz, dx ? .28 : .5, 1.5, dz ? .28 : .5, '#22272a'); for (let k = 0; k < 3; k++) g.box(hx - dx * .2, 6.42 - k * .45, hz - dz * .2, dx ? .3 : .4, .04, dz ? .3 : .4, '#22272a');
      for (let k = 0; k < 3; k++) items.push({ x: hx - dx * .16, y: 6.3 - k * .45, z: hz - dz * .16, n, h: dx !== 0, k });
    } }
    this.add(g); this.lights = new THREE.InstancedMesh(new THREE.SphereGeometry(.17, TOUCH ? 5 : 8, TOUCH ? 3 : 6), new THREE.MeshBasicMaterial({ toneMapped: false }), items.length); const m = new THREE.Matrix4(), c = new THREE.Color(0);
    items.forEach((t, i) => { this.lights.setMatrixAt(i, m.makeTranslation(t.x, t.y, t.z)); this.lights.setColorAt(i, c); this.lightInfo.push(t); }); this.lights.frustumCulled = false; this.group.add(this.lights);
  }
  private makePools() {
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), makePoolMaterial(), this.lamps.length), mt = new THREE.Matrix4(), c = new THREE.Color(.34, .21, .1);
    this.lamps.forEach(([x, z, h], i) => { const s = h * 2.5; m.setMatrixAt(i, mt.makeScale(s, 1, s).setPosition(x, .2, z)); m.setColorAt(i, c); }); m.frustumCulled = false; m.renderOrder = 2; this.group.add(m);
  }
  private makeProps() {
    const defs: Record<string, { b: (g: GeoBuilder) => void; h: [number, number, number]; m: number }> = {
      bin: { b: g => { g.cyl(0, -.5, 0, .3, .34, .95, 10, '#2f5a50'); g.cyl(0, .45, 0, .37, .3, .1, 10, '#20403a'); }, h: [.32, .5, .32], m: 25 },
      hydrant: { b: g => { g.cyl(0, -.4, 0, .16, .15, .6, 8, '#c8392b'); g.ball(0, .24, 0, .17, '#c8392b', 0, 0, 1, 1); g.box(0, -.02, 0, .5, .13, .13, '#d9b23a'); }, h: [.2, .4, .2], m: 40 },
      news: { b: g => { g.box(0, -.55, 0, .5, 1.1, .42, '#1b7f8c'); g.box(0, .1, .215, .38, .32, .02, '#dfe9ea'); }, h: [.25, .55, .22], m: 20 },
      cone: { b: g => { g.box(0, -.35, 0, .48, .05, .48, '#e2552b'); g.cyl(0, -.3, 0, .17, .04, .65, 10, '#e2552b'); g.cyl(0, -.08, 0, .115, .085, .15, 10, '#fbf6ea'); }, h: [.2, .35, .2], m: 3 },
      crate: { b: g => { g.box(0, -.4, 0, .8, .8, .8, '#b08a55'); for (const s of [-1, 1]) { g.box(0, -.4, s * .41, .82, .12, .04, '#8a6a3f'); g.box(0, .28, s * .41, .82, .12, .04, '#8a6a3f'); } }, h: [.4, .4, .4], m: 12 },
    };
    for (const [k, l] of this.spots) { const d = defs[k], g = new GeoBuilder(); d.b(g); const mesh = new THREE.InstancedMesh(g.build(), cityMat, l.length); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      l.forEach(([x, y, z], i) => { const body = this.ph.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y + d.h[1] + .01, z).setSleeping(true).setLinearDamping(.3).setAngularDamping(.6)); this.ph.world.createCollider(RAPIER.ColliderDesc.cuboid(...d.h).setMass(d.m).setFriction(.7).setCollisionGroups(groups(GRP.PROP, 0xffff)), body); const home = new THREE.Matrix4().makeTranslation(x, y + d.h[1] + .01, z); mesh.setMatrixAt(i, home); this.props.push({ body, mesh, i, home }); }); this.group.add(mesh); }
  }
  private makeSigns() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.signPos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.signNor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.signUv, 2)); g.setIndex(this.signIdx);
    this.add(this.frames); const t = signAtlas(); this.signMat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0, roughness: .45 }); const m = new THREE.Mesh(g, this.signMat); m.receiveShadow = true; this.group.add(m);
    const s = new THREE.BufferGeometry(), q = this.scr, tx = this.screenTex = new THREE.CanvasTexture(this.screenCanvas); tx.colorSpace = THREE.SRGBColorSpace; tx.generateMipmaps = false; tx.minFilter = THREE.LinearFilter; s.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3)); s.setAttribute('normal', new THREE.Float32BufferAttribute(q.n, 3)); s.setAttribute('uv', new THREE.Float32BufferAttribute(q.u, 2)); s.setIndex(q.i); this.scrMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissiveMap: tx, emissive: 0xffffff, roughness: .3 }); this.group.add(new THREE.Mesh(s, this.scrMat));
  }

  private _m = new THREE.Matrix4(); private _p = new THREE.Vector3(); private _q = new THREE.Quaternion(); private _s = new THREE.Vector3(1, 1, 1);
  update(dt: number, time: number) {
    for (const p of this.props) { if (p.body.isSleeping()) continue; const t = p.body.translation(), r = p.body.rotation(); if (t.y < -6) { p.body.setLinvel({ x: 0, y: 0, z: 0 }, false); p.body.sleep(); continue; } p.mesh.setMatrixAt(p.i, this._m.compose(this._p.set(t.x, t.y, t.z), this._q.set(r.x, r.y, r.z, r.w), this._s)); p.mesh.instanceMatrix.needsUpdate = true; }
    this.lightT -= dt; if (this.lightT < 0) { this.lightT = .25; const c = new THREE.Color(); this.lightInfo.forEach((l, i) => { const s = lightFor(l.n, l.h, time), on = (l.k === 0 && s === 'r') || (l.k === 1 && s === 'y') || (l.k === 2 && s === 'g'); this.lights.setColorAt(i, on ? c.setRGB(...([[3.2, .22, .12], [3, 1.6, .1], [.2, 2.4, .8]] as [number, number, number][])[l.k]) : c.setRGB(...([[.06, .01, .01], [.06, .04, .01], [.01, .05, .02]] as [number, number, number][])[l.k])); }); this.lights.instanceColor!.needsUpdate = true; }
    this.wheel.rotation.z += dt * .07; for (const c of this.wheel.children) if (c.userData.g) c.rotation.z = -this.wheel.rotation.z; this.beacon.rotation.y += dt * .5; this.beacon.visible = U.uNight.value > .1;
    this.signMat.emissiveIntensity = clamp(U.uNight.value * 1.1, .06, 2); this.scrMat.emissiveIntensity = .75 + U.uNight.value * .35;
  }
}
