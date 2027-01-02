import * as THREE from 'three';

/** Surface styles understood by the city shader (see materials.ts). */
export const S = { PLAIN: 0, GLASS: 1, RESI: 2, DECO: 3, SHOP: 4, NEON: 5, LAMP: 6, LEAF: 7, PAVE: 8, GRASS: 9, SAND: 10, CORR: 11, ROOF: 12, BRICK: 13, CONC: 14, TILE: 15, WOOD: 16, ROCK: 17, METAL: 18, BARK: 19,
  FABRIC: 20, PARQUET: 21, PLASTER: 22, FLOORT: 23, MARBLE: 24, BOOK: 25, SCREEN: 26, ART: 27, LABEL: 28, CARPET: 29, SIDING: 30, BRICKP: 31, GLOSS: 32, CHROME: 33, BULB: 34, WALLPAPER: 35, CURTAIN: 36, WALLT: 37, RUG: 38, MIRROR: 39, CEIL: 40, CHALK: 41, LANTERN: 42 } as const;

const _c = new THREE.Color();
type V3 = [number, number, number];
type Col = number | string;

/** The graphics card keeps its own copy: once a shape that never changes has been sent, ours is let go. For the city that is 400 MB less to look after. */
function gone(this: THREE.BufferAttribute) { (this as { array: unknown }).array = null; }
export function sendOnce(g: THREE.BufferGeometry) { for (const a of [...Object.values(g.attributes), g.index]) (a as THREE.BufferAttribute | null)?.onUpload(gone); return g; }
/** Unit shapes that are used thousands of times, worked out once. */
interface Shape { p: number[]; n: number[]; i: number[] }
const ico: Shape[] = [], round: Shape[] = [];
function icoOf(k: number) { if (ico[k]) return ico[k]; const g = new THREE.IcosahedronGeometry(1, k), a = g.attributes.position, seen = new Map<string, number>(), o: Shape = { p: [], n: [], i: [] }; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), key = x.toFixed(4) + y.toFixed(4) + z.toFixed(4); let j = seen.get(key); if (j === undefined) { seen.set(key, j = o.p.length / 3); o.p.push(x, y, z); } o.i.push(j); } g.dispose(); return (ico[k] = o); }
function roundOf(k: number) { if (round[k]) return round[k]; const s = k * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, s, s, s), a = g.attributes.position, h = .5 / s, o: Shape = { p: [], n: [], i: Array.from(g.index!.array) }, c = (v: number) => v - Math.sign(v) * h; for (let i = 0; i < a.count; i++) { const x = c(a.getX(i)), y = c(a.getY(i)), z = c(a.getZ(i)), l = Math.hypot(x, y, z); o.n.push(x / l, y / l, z / l); o.p.push(Math.sign(a.getX(i)), Math.sign(a.getY(i)), Math.sign(a.getZ(i))); } g.dispose(); return (round[k] = o); }

/** Accumulates low-poly geometry with vertex colour + a vec4 (u, v, style, seed) per vertex. */
export class GeoBuilder {
  pos: number[] = []; nor: number[] = []; col: number[] = []; dat: number[] = []; cel: number[] = []; idx: number[] = [];
  get empty() { return this.idx.length === 0; }

  vert(p: V3, n: V3, c: THREE.Color, u: number, v: number, s: number, seed: number, cw = 1, ch = 1) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(c.r, c.g, c.b); this.dat.push(u, v, s, seed); this.cel.push(cw, ch);
    return this.pos.length / 3 - 1;
  }
  /** Long faces are cut into strips, so that they can follow the curves of the drawn city (see warp.ts). */
  quad(a: V3, b: V3, c: V3, d: V3, color: Col, style = 0, seed = 0, uw = 1, vh = 1, cw = 1, ch = 1) {
    const lu = Math.max(Math.hypot(b[0] - a[0], b[2] - a[2]), Math.hypot(c[0] - d[0], c[2] - d[2])), lv = Math.max(Math.hypot(d[0] - a[0], d[2] - a[2]), Math.hypot(c[0] - b[0], c[2] - b[2])), nu = Math.ceil(lu / 17), nv = Math.ceil(lv / 17);
    if (nu > 1 || nv > 1) { const P = (u: number, v: number): V3 => [0, 1, 2].map(k => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v) as V3; const m = Math.max(1, nu), n = Math.max(1, nv);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], N: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], q = Math.hypot(...N) || 1; N[0] /= q; N[1] /= q; N[2] /= q; _c.set(color); const s = this.pos.length / 3;
      for (let j = 0; j <= n; j++) for (let i = 0; i <= m; i++) this.vert(P(i / m, j / n), N, _c, uw * i / m, vh * j / n, style, seed, cw, ch); for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const k = s + j * (m + 1) + i; this.idx.push(k, k + 1, k + m + 2, k, k + m + 2, k + m + 1); } return; }
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const n: V3 = [nx, ny, nz]; _c.set(color);
    const i = this.vert(a, n, _c, 0, 0, style, seed, cw, ch);
    this.vert(b, n, _c, uw, 0, style, seed, cw, ch); this.vert(c, n, _c, uw, vh, style, seed, cw, ch); this.vert(d, n, _c, 0, vh, style, seed, cw, ch);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tri(a: V3, b: V3, c: V3, color: Col, style = 0, seed = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; const n: V3 = [nx / l, ny / l, nz / l]; _c.set(color);
    const i = this.vert(a, n, _c, 0, 0, style, seed); this.vert(b, n, _c, 1, 0, style, seed); this.vert(c, n, _c, .5, 1, style, seed);
    this.idx.push(i, i + 1, i + 2);
  }
  /** Box standing on y=y0. `cell`/`floor` = window spacing in metres for facade styles. */
  box(cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, color: Col,
      o: { style?: number; seed?: number; rot?: number; top?: Col; topStyle?: number; cell?: number; floor?: number; taper?: number; bottom?: boolean } = {}) {
    const hx = sx / 2, hz = sz / 2, y1 = y0 + sy, t = o.taper ?? 1, cs = Math.cos(o.rot ?? 0), sn = Math.sin(o.rot ?? 0);
    const P = (x: number, y: number, z: number): V3 => [cx + x * cs + z * sn, y, cz - x * sn + z * cs];
    const st = o.style ?? 0, sd = o.seed ?? 0, fac = (st >= 1 && st <= 4) || st === 13 || st === 14;
    const nu = (w: number) => fac ? Math.max(1, Math.round(w / (o.cell ?? 3.2))) : w, nv = fac ? Math.max(1, Math.round(sy / (o.floor ?? 3.4))) : sy;
    const x1 = hx * t, z1 = hz * t;
    this.quad(P(-hx, y0, hz), P(hx, y0, hz), P(x1, y1, z1), P(-x1, y1, z1), color, st, sd, nu(sx), nv, sx / nu(sx), sy / nv);
    this.quad(P(hx, y0, -hz), P(-hx, y0, -hz), P(-x1, y1, -z1), P(x1, y1, -z1), color, st, sd + .13, nu(sx), nv, sx / nu(sx), sy / nv);
    this.quad(P(hx, y0, hz), P(hx, y0, -hz), P(x1, y1, -z1), P(x1, y1, z1), color, st, sd + .29, nu(sz), nv, sz / nu(sz), sy / nv);
    this.quad(P(-hx, y0, -hz), P(-hx, y0, hz), P(-x1, y1, z1), P(-x1, y1, -z1), color, st, sd + .41, nu(sz), nv, sz / nu(sz), sy / nv);
    this.quad(P(-x1, y1, z1), P(x1, y1, z1), P(x1, y1, -z1), P(-x1, y1, -z1), o.top ?? color, o.topStyle ?? (fac ? S.ROOF : st), sd, sx, sz);
    if (o.bottom) this.quad(P(-hx, y0, -hz), P(hx, y0, -hz), P(hx, y0, hz), P(-hx, y0, hz), color, st, sd, sx, sz);
  }
  cyl(cx: number, y0: number, cz: number, r0: number, r1: number, h: number, seg: number, color: Col, style = 0, seed = 0, ox = 0, oz = 0) {
    _c.set(color); const c = _c.clone(), base = this.pos.length / 3, sl = (r0 - r1) / h;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), n: V3 = [x, sl, z];
      this.vert([cx + x * r0, y0, cz + z * r0], n, c, i, 0, style, seed); this.vert([cx + ox + x * r1, y0 + h, cz + oz + z * r1], n, c, i, h, style, seed);
      if (i < seg) { const k = base + i * 2; this.idx.push(k, k + 1, k + 3, k, k + 3, k + 2); }
    }
    if (r1 > .02) { const m = this.vert([cx + ox, y0 + h, cz + oz], [0, 1, 0], c, 0, 0, style, seed); const f = this.pos.length / 3;
      for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; this.vert([cx + ox + Math.cos(a) * r1, y0 + h, cz + oz + Math.sin(a) * r1], [0, 1, 0], c, 0, 0, style, seed); if (i < seg) this.idx.push(m, f + i + 1, f + i); } }
  }
  ball(cx: number, cy: number, cz: number, r: number, color: Col, style = 0, seed = 0, sy = 1, detail = 1) {
    const g = icoOf(detail), b = this.pos.length / 3; _c.set(color); const c = _c;
    for (let i = 0; i < g.p.length; i += 3) {
      const u = g.p[i], w = g.p[i + 1], q = g.p[i + 2], x = u * r, y = w * r, z = q * r;
      // cheap lumpy silhouette so foliage doesn't read as spheres
      const k = style === S.LEAF ? 1 + .16 * Math.sin(x * 3.1 / r + seed * 40) * Math.cos(z * 2.7 / r + seed * 17) : 1;
      this.vert([cx + x * k, cy + y * k * sy, cz + z * k], [u, w, q], c, w * .5 + .5, 0, style, seed);
    }
    for (const i of g.i) this.idx.push(b + i);
  }
  /** Filled rubbish bag: sagging, creased and tied at the neck. */
  sack(x: number, y: number, z: number, R: number, color: Col, seed: number) {
    const A = 26, prof = [[.0, 0], [.72, .0], [.96, .1], [1.04, .32], [.98, .62], [.8, .92], [.52, 1.16], [.24, 1.32], [.1, 1.42], [.08, 1.47], [.2, 1.6], [.3, 1.7]], n = prof.length, P = (i: number, j: number): V3 => { const a = i / A * 6.28319, [r, h] = prof[j], up = h / 1.47, k = 1 + .09 * Math.sin(a * 2 + seed) + .05 * Math.sin(a * 3 + seed * 2.3 + h * 3) + (.03 + .1 * up * up) * Math.sin(a * 9 + Math.sin(h * 5 + seed) * 1.6) + .035 * Math.sin(a * 5 - h * 7 + seed); return [x + Math.cos(a) * r * R * k, y + R * h * (1 + .05 * Math.sin(a * 2 + seed * 3)), z + Math.sin(a) * r * R * k]; };
    _c.set(color); const c = _c.clone(), b = this.pos.length / 3; for (let j = 0; j < n; j++) for (let i = 0; i <= A; i++) { const p = P(i, j), u = P(i + 1, j), v = P(i - 1, j), s = P(i, Math.min(n - 1, j + 1)), t = P(i, Math.max(0, j - 1)), d = [u[0] - v[0], u[1] - v[1], u[2] - v[2]], e = [s[0] - t[0], s[1] - t[1], s[2] - t[2]], N: V3 = [e[1] * d[2] - e[2] * d[1], e[2] * d[0] - e[0] * d[2], e[0] * d[1] - e[1] * d[0]], l = Math.hypot(...N) || 1; this.vert(p, l < 1e-7 ? [0, -1, 0] : [N[0] / l, N[1] / l, N[2] / l], c, 0, 0, S.GLOSS, .5); if (j < n - 1 && i < A) { const k = b + j * (A + 1) + i, m = k + A + 1; this.idx.push(k, m, k + 1, k + 1, m, m + 1); if (j > n - 4) this.idx.push(k, k + 1, m, k + 1, m + 1, m); } }
  }
  /** One folded leaf of length l and half width w, growing from (x, y, z) along (dx, dy, dz). */
  leaf(x: number, y: number, z: number, dx: number, dy: number, dz: number, l: number, w: number, color: Col, shade = 1) {
    const q = Math.hypot(dx, dy, dz) || 1; dx /= q; dy /= q; dz /= q; let sx = dz, sz = -dx; const h = Math.hypot(sx, sz); if (h < .05) { sx = 1; sz = 0; } else { sx /= h; sz /= h; }
    const ux = dy * sz, uy = dz * sx - dx * sz, uz = -dy * sx, up = uy < 0 ? -1 : 1, n: V3 = [dx * .5 + ux * up * .7, dy * .5 + uy * up * .7 + .25, dz * .5 + uz * up * .7]; _c.set(color).multiplyScalar(shade); const c = _c, m = .45 * l, f = w * .35 * up, b = this.pos.length / 3;
    this.vert([x, y, z], n, c, 0, 0, S.LEAF, .5); this.vert([x + dx * m + sx * w + ux * f, y + dy * m + uy * f, z + dz * m + sz * w + uz * f], n, c, 0, 0, S.LEAF, .5); this.vert([x + dx * l, y + dy * l - l * .12, z + dz * l], n, c, 0, 0, S.LEAF, .5); this.vert([x + dx * m - sx * w + ux * f, y + dy * m + uy * f, z + dz * m - sz * w + uz * f], n, c, 0, 0, S.LEAF, .5);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2);
  }
  /** Box with round edges, turned by `cs`/`sn`, standing around (x, y, z). */
  soft(x: number, y: number, z: number, w: number, h: number, d: number, r: number, seg: number, cs: number, sn: number, color: Col, style = 0, seed = 0) {
    const t = roundOf(seg), b = this.pos.length / 3, X = w / 2 - r, Y = h / 2 - r, Z = d / 2 - r; _c.set(color); const { r: R, g: G, b: B } = _c;
    for (let i = 0; i < t.n.length; i += 3) { const nx = t.n[i], ny = t.n[i + 1], nz = t.n[i + 2], px = t.p[i] * X + nx * r, py = t.p[i + 1] * Y + ny * r, pz = t.p[i + 2] * Z + nz * r; this.pos.push(x + px * cs + pz * sn, y + py, z - px * sn + pz * cs); this.nor.push(nx * cs + nz * sn, ny, nz * cs - nx * sn); this.col.push(R, G, B); this.dat.push(0, 0, style, seed); this.cel.push(1, 1); }
    for (const i of t.i) this.idx.push(b + i);
  }
  /** Thin beam between two points. */
  beam(a: V3, b: V3, w: number, color: Col, style = 0) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), up = Math.abs(d.y) > d.length() * .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3().crossVectors(d, up).normalize().multiplyScalar(w / 2), t = new THREE.Vector3().crossVectors(s, d).normalize().multiplyScalar(w / 2);
    const q = (p: V3, i: number, j: number): V3 => [p[0] + s.x * i + t.x * j, p[1] + s.y * i + t.y * j, p[2] + s.z * i + t.z * j];
    const k: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const m = k[i], n = k[(i + 1) % 4]; this.quad(q(a, m[0], m[1]), q(b, m[0], m[1]), q(b, n[0], n[1]), q(a, n[0], n[1]), color, style); }
  }
  /** Lets go of the working arrays; closures may keep the builder itself alive. */
  clear() { this.pos = []; this.nor = []; this.col = []; this.dat = []; this.cel = []; this.idx = []; }
  /** Same as `build` with short normals and colours: a quarter less memory, for everything that makes up the city. */
  buildSmall() { const g = this.build(), sh = (a: number[], k: number, T: typeof Int16Array | typeof Uint16Array) => { const o = new T(a.length); for (let i = 0; i < a.length; i++) o[i] = Math.round(Math.max(k > 40000 ? 0 : -1, Math.min(1, a[i])) * k); return new THREE.BufferAttribute(o, 3, true); }; g.setAttribute('normal', sh(this.nor, 32767, Int16Array)); g.setAttribute('color', sh(this.col, 65535, Uint16Array)); return g; }
  /** What `d` draws belongs inside a building and gets no daylight. */
  indoors(d: (g: GeoBuilder) => void) { const a = this.cel.length; d(this); for (let i = a; i < this.cel.length; i += 2) this.cel[i] = 0; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aData', new THREE.Float32BufferAttribute(this.dat, 4));
    g.setAttribute('aCell', new THREE.Float32BufferAttribute(this.cel, 2)); g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}

type Step = (g: GeoBuilder) => void;
/** Writes down what is to be built instead of building it, so that the work can be spread over many pictures. */
export class Plan extends GeoBuilder {
  steps: Step[] = [];
  override get empty() { return !this.steps.length; }
  /** Builds steps `from` to `to` for real. */
  play(g: GeoBuilder, from = 0, to = this.steps.length) { for (let i = from; i < Math.min(to, this.steps.length); i++) this.steps[i](g); }
  override vert(): number { throw new Error('a plan has no points to refer to'); }
  override indoors(d: (g: GeoBuilder) => void) { const p = new Plan(); d(p); for (const s of p.steps) this.steps.push(g => g.indoors(s)); }
  override quad(...a: Parameters<GeoBuilder['quad']>) { this.steps.push(g => g.quad(...a)); }
  override tri(...a: Parameters<GeoBuilder['tri']>) { this.steps.push(g => g.tri(...a)); }
  override box(...a: Parameters<GeoBuilder['box']>) { this.steps.push(g => g.box(...a)); }
  override cyl(...a: Parameters<GeoBuilder['cyl']>) { this.steps.push(g => g.cyl(...a)); }
  override ball(...a: Parameters<GeoBuilder['ball']>) { this.steps.push(g => g.ball(...a)); }
  override sack(...a: Parameters<GeoBuilder['sack']>) { this.steps.push(g => g.sack(...a)); }
  override leaf(...a: Parameters<GeoBuilder['leaf']>) { this.steps.push(g => g.leaf(...a)); }
  override soft(...a: Parameters<GeoBuilder['soft']>) { this.steps.push(g => g.soft(...a)); }
  override beam(...a: Parameters<GeoBuilder['beam']>) { this.steps.push(g => g.beam(...a)); }
}
