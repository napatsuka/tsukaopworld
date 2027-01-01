/** Pure data about the city: grid lines, blocks, the road graph and path finding. No rendering here. */
export const ROAD_HALF = 8;
export const LANE = 3.1;
export const PARK_LANE = 6.6;
export const XS = [-500, -400, -300, -200, -100, 0, 100, 200, 300, 400, 500, 860, 960, 1060];
export const ZS = [-500, -400, -300, -200, -100, 0, 100, 200, 300, 400, 500];
export const NX = XS.length, NZ = ZS.length;
export const MAIN_LAST = 10; // last mainland x line (the beach boulevard)
export const ISLAND = { x0: 838, x1: 1090, z0: -224, z1: 124 };
/** Airport on reclaimed land south of the marina island: outline, runway and apron as [x0, z0, x1, z1]. */
export const AIR = { x0: 838, x1: 1580, z0: 278, z1: 512, run: [862, 454, 1556, 486], apron: [976, 288, 1236, 440] };
export const MAIN = { x0: -516, x1: 580, z0: -516, z1: 516 };

export type District = 'downtown' | 'mid' | 'deco' | 'houses' | 'port' | 'park' | 'villa' | 'marina' | 'airport';
export interface Block { x0: number; z0: number; x1: number; z1: number; type: District; i: number; j: number }

const PARK = { i0: 5, i1: 6, j0: 2, j1: 3 };
const inPark = (i: number, j: number) => i >= PARK.i0 && i <= PARK.i1 && j >= PARK.j0 && j <= PARK.j1;

export function districtOf(i: number, j: number): District {
  if (i === 11 && j === 8) return 'airport';
  if (i >= 11) return i === 12 && j === 4 ? 'marina' : 'villa';
  if (inPark(i, j)) return 'park';
  if (i === 9) return 'deco';
  if (i <= 4 && j >= 8) return 'port';
  if (i >= 3 && i <= 7 && j >= 4 && j <= 6) return 'downtown';
  if (j <= 1 || (i <= 1 && j <= 6)) return 'houses';
  return 'mid';
}

export function makeBlocks(): Block[] {
  const out: Block[] = [];
  const r = ROAD_HALF;
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ - 1; j++) {
    if (i === 10) continue;
    if (i >= 11 && (j < 3 || j > 5) && !(i === 11 && j === 8)) continue;
    if (inPark(i, j)) {
      if (i === PARK.i0 && j === PARK.j0)
        out.push({ x0: XS[i] + r, z0: ZS[j] + r, x1: XS[PARK.i1 + 1] - r, z1: ZS[PARK.j1 + 1] - r, type: 'park', i, j });
      continue;
    }
    out.push({ x0: XS[i] + r, z0: ZS[j] + r, x1: XS[i + 1] - r, z1: ZS[j + 1] - r, type: districtOf(i, j), i, j });
  }
  return out;
}

export const nodeId = (i: number, j: number) => i * NZ + j;
export const nodeX = (n: number) => XS[Math.floor(n / NZ)];
export const nodeZ = (n: number) => ZS[n % NZ];

/** Street segments turned into tree-lined promenades, [x index, z index, runs east-west], which breaks up the regular grid. */
export const PROMENADES: [number, number, 0 | 1][] = [[1, 1, 1], [5, 1, 1], [1, 3, 1], [3, 3, 1], [3, 4, 1], [1, 6, 1], [8, 6, 1], [0, 8, 1], [4, 9, 1], [2, 0, 0], [3, 1, 0], [3, 6, 0], [3, 8, 0], [4, 3, 0], [4, 9, 0], [4, 1, 0], [6, 7, 0], [6, 1, 0], [8, 9, 0], [9, 2, 0], [9, 0, 0]];
export const promenadeRect = ([i, j, h]: [number, number, 0 | 1]) => h ? [XS[i] + ROAD_HALF, ZS[j] - ROAD_HALF, XS[i + 1] - ROAD_HALF, ZS[j] + ROAD_HALF] : [XS[i] - ROAD_HALF, ZS[j] + ROAD_HALF, XS[i] + ROAD_HALF, ZS[j + 1] - ROAD_HALF];
function hasEdge(i: number, j: number, i2: number, j2: number): boolean {
  if (PROMENADES.some(p => p[0] === i && p[1] === j && (p[2] ? i2 > i : j2 > j))) return false;
  if (i2 >= NX || j2 >= NZ) return false;
  if (i >= 11 && (j < 3 || j2 > 6) && !(j >= 8 && j2 <= 9 && i2 <= 12)) return false;
  if (i === 10 && i2 === 11) return j === 4 || j === 6 || j === 8; // the causeways
  // Roads removed so the park is one large block.
  if (i === i2 && i > PARK.i0 && i <= PARK.i1 && j >= PARK.j0 && j <= PARK.j1) return false;
  if (j === j2 && j > PARK.j0 && j <= PARK.j1 && i >= PARK.i0 && i <= PARK.i1) return false;
  return true;
}

export interface Edge { a: number; b: number; horizontal: boolean; len: number }
export const EDGES: Edge[] = [];
export const ADJ: number[][] = Array.from({ length: NX * NZ }, () => []);
for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
  for (const [di, dj] of [[1, 0], [0, 1]]) {
    if (!hasEdge(i, j, i + di, j + dj)) continue;
    const a = nodeId(i, j), b = nodeId(i + di, j + dj);
    EDGES.push({ a, b, horizontal: di === 1, len: di ? XS[i + 1] - XS[i] : ZS[j + 1] - ZS[j] });
    ADJ[a].push(b); ADJ[b].push(a);
  }
}
export const NODES = ADJ.map((l, n) => (l.length ? n : -1)).filter(n => n >= 0);

export function nearestNode(x: number, z: number): number {
  let best = NODES[0], bd = Infinity;
  for (const n of NODES) { const d = (nodeX(n) - x) ** 2 + (nodeZ(n) - z) ** 2; if (d < bd) { bd = d; best = n; } }
  return best;
}

/** Closest road edge to a point, and the projected position on it. */
export function nearestEdge(x: number, z: number) {
  let best = EDGES[0], bd = Infinity, bx = 0, bz = 0;
  for (const e of EDGES) {
    const ax = nodeX(e.a), az = nodeZ(e.a), cx = nodeX(e.b), cz = nodeZ(e.b);
    const px = Math.min(Math.max(x, ax), cx), pz = Math.min(Math.max(z, az), cz);
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) { bd = d; best = e; bx = px; bz = pz; }
  }
  return { edge: best, x: bx, z: bz, d: Math.sqrt(bd) };
}

/** Dijkstra on the (small) road graph. Returns node ids including both ends, or [] if unreachable. */
export function findPath(from: number, to: number): number[] {
  if (from === to) return [from];
  const dist = new Map<number, number>([[from, 0]]), prev = new Map<number, number>(), open = new Set([from]);
  while (open.size) {
    let cur = -1, cd = Infinity;
    for (const n of open) { const d = dist.get(n)!; if (d < cd) { cd = d; cur = n; } }
    if (cur === to) break;
    open.delete(cur);
    for (const n of ADJ[cur]) {
      const d = cd + Math.abs(nodeX(n) - nodeX(cur)) + Math.abs(nodeZ(n) - nodeZ(cur));
      if (d < (dist.get(n) ?? Infinity)) { dist.set(n, d); prev.set(n, cur); open.add(n); }
    }
  }
  if (!prev.has(to)) return [];
  const path = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0])!);
  return path;
}

/** Road route between two arbitrary points as a polyline for the GPS. */
export function routePoints(x: number, z: number, tx: number, tz: number): [number, number][] {
  const s = nearestEdge(x, z), t = nearestEdge(tx, tz);
  if (s.edge === t.edge) return [[x, z], [s.x, s.z], [t.x, t.z], [tx, tz]];
  let best: number[] = [], bl = Infinity;
  for (const a of [s.edge.a, s.edge.b]) for (const b of [t.edge.a, t.edge.b]) {
    const p = findPath(a, b);
    if (!p.length) continue;
    let l = Math.hypot(nodeX(a) - s.x, nodeZ(a) - s.z) + Math.hypot(nodeX(b) - t.x, nodeZ(b) - t.z);
    for (let k = 1; k < p.length; k++) l += Math.abs(nodeX(p[k]) - nodeX(p[k - 1])) + Math.abs(nodeZ(p[k]) - nodeZ(p[k - 1]));
    if (l < bl) { bl = l; best = p; }
  }
  return [[x, z], [s.x, s.z], ...best.map(n => [nodeX(n), nodeZ(n)] as [number, number]), [t.x, t.z], [tx, tz]];
}

export function overLand(x: number, z: number): boolean {
  if (x > MAIN.x0 - 60 && x < MAIN.x1 && z > MAIN.z0 && z < MAIN.z1) return true;
  if (x > ISLAND.x0 && x < ISLAND.x1 && z > ISLAND.z0 && z < ISLAND.z1) return true;
  if (x > AIR.x0 && x < AIR.x1 && z > AIR.z0 && z < AIR.z1) return true;
  return x > 500 && x < 860 && (Math.abs(z - ZS[8]) < 9 || Math.abs(z - ZS[4]) < 9 || Math.abs(z - ZS[6]) < 9);
}

/** North-south roads get green in phase 0, east-west in phase 1, with an all-red gap. */
export function lightFor(node: number, horizontal: boolean, time: number): 'g' | 'y' | 'r' {
  const i = Math.floor(node / NZ), j = node % NZ;
  const t = (time + ((i + j) % 2) * 11) % 22, u = horizontal ? (t + 11) % 22 : t;
  return u < 8 ? 'g' : u < 10 ? 'y' : 'r';
}
export const hasLight = (n: number) => ADJ[n].length >= 3;

export type Pt = [number, number];
/** Places the story and shops use. Markers for cars sit in the parking lane; markers on foot sit on the pavement. */
export const PLACES = {
  start: [494 - 6, 40] as Pt,
  garage: [300 + PARK_LANE, 340] as Pt,
  spray1: [200 - PARK_LANE, 240] as Pt,
  spray2: [-300 + PARK_LANE, -140] as Pt,
  spray3: [960 + PARK_LANE, -60] as Pt,
  guns1: [250, 200 + 11] as Pt,
  guns2: [-150, 300 - 11] as Pt,
  food1: [488, -150] as Pt,
  food2: [50, 200 - 11] as Pt,
  food3: [350, 300 + 11] as Pt,
  home: [488, 160] as Pt,
  bank: [50, 100 - 11] as Pt,
  hospital: [250, 100 + 11] as Pt,
  police: [-50, 200 + 11] as Pt,
  port: [-250, 400 + PARK_LANE] as Pt,
  marina: [960 + PARK_LANE, -20] as Pt,
  villa: [1060 - PARK_LANE, 60] as Pt,
  pier: [512, 0] as Pt,
  airport: [960 - PARK_LANE, 350] as Pt,
};
