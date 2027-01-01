// Centre-parted, layered mid-length hair, grown as strand cards over the measured skull.
const { sin, cos, PI, max, min, hypot, abs } = Math, D = PI / 180;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], nrm = a => { const l = hypot(...a) || 1; return a.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix = (a, b, t) => a + (b - a) * t, cl = (x, a = 0, b = 1) => max(a, min(b, x)), ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const slerp = (a, b, t) => { const w = Math.acos(cl(dot(a, b), -1, 1)); if (w < 1e-4) return a; return nrm(add(a.map(x => x * sin((1 - t) * w)), b, sin(t * w))); };
/** Polar direction: th from straight up, ph from straight ahead towards the side sx. */
const dir = (th, ph, sx) => [sx * sin(th * D) * sin(ph * D), cos(th * D), sin(th * D) * cos(ph * D)];
export const COLS = 5; // four strand cards and one opaque strip in the texture
/** head: skull and face vertices, eye: height and depth of the eyes, all in the source units (decimetres). */
export function curtain(head, faces, eyeY, eyeZ, zc) {
  let s = 77; const R = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646, rr = (a, b) => a + (b - a) * R(), C = [0, eyeY + .18, zc];
  const rel = head.map(p => add(p, C, -1)), un = rel.map(nrm), ln = rel.map(p => hypot(...p)); const memo = new Map();
  const rad = d => { const k = d.map(x => Math.round(x * 40)).join(); let r = memo.get(k); if (r === undefined) { let w = 0, a = 0; for (let i = 0; i < un.length; i++) { const c = dot(un[i], d); if (c > .965) { const e = ((c - .965) / .035) ** 3 + 1e-6; w += e; a += e * ln[i]; } } r = w ? a / w : 1; memo.set(k, r); } return r; };
  /** A point `off` above the scalp; under the ears the hair hangs instead of following the jaw. */
  const at = (d, off) => { const lim = -.12; if (d[1] >= lim) return add(C, d, rad(d) + off); const h = hypot(d[0], d[2]) || 1e-3, f = nrm([d[0] / h, lim, d[2] / h]), r0 = rad(f) + off, y0 = f[1] * r0, y = y0 + (d[1] - lim) * 1.75, back = cl(-d[2] / h), rh = hypot(f[0], f[2]) * r0 * (1 - .20 * back * ss(0, 1.1, y0 - y) - .06 * ss(0, .8, y0 - y)); return [C[0] + d[0] / h * rh, C[1] + y, C[2] + d[2] / h * rh]; };
  const pos = [], nor = [], fc = [], card = (a, b, o) => { const N = o.seg ?? 10, col = Math.floor(R() * 4), base = pos.length, W = 4, bow = rr(-.05, .05), ph = R() * 6, flip = R() < .5; let last = null; const pt = t => { const d = slerp(a, b, t); const off = o.off * (.6 + .4 * ss(0, .16, t)) + o.lift * sin(PI * cl(t * 1.35 + .02)) ** 1.2 * (t < .74 ? 1 : 0) + (o.flick ?? 0) * ss(.72, 1, t) ** 2 + .025 * sin(t * 7 + ph); return at(d, off); };
    for (let i = 0; i <= N; i++) { const t = i / N, p = pt(t), q = pt(min(1, t + .03)), q0 = pt(max(0, t - .03)), T = nrm(add(q, q0, -1)), n0 = nrm(add(p, [C[0], min(C[1], p[1]), C[2]], -1)), side = nrm(cross(T, n0)), n = nrm(cross(side, T)), w = o.w * (.75 + .35 * sin(PI * cl(t * .9 + .1))) * (1 - .82 * ss(.5, 1, t)); for (let k = 0; k <= W; k++) { const e = k / W - .5, m = add(add(p, side, e * w + bow * sin(PI * t) * w), n, -(e * e) * w * w * .55); pos.push([...m, 0]); nor.push(nrm(add(add(n0.map(x => x * .75), n, .35), side, e * .9))); const u = (col + (flip ? 1 - k / W : k / W) * .96 + .02) / COLS; pos[pos.length - 1] = m; uv.push([u, .01 + t * .98]); } }
    void last; for (let i = 0; i < N; i++) for (let k = 0; k < W; k++) { const q = base + i * (W + 1) + k; fc.push([q, q + 1, q + W + 2, q + W + 1]); } }, uv = [];
  // roots along the parting (u: 0 front hairline, 1 behind the crown) and where each lock ends
  const rootA = u => mix(54, -48, u), root = (u, sx, side) => { const a = rootA(u) * D, b = side * D; return nrm([sx * sin(b), cos(b) * cos(a), cos(b) * sin(a)]); };
  const end = (u, sx, j) => { const ph = u < .5 ? mix(47, 97, ss(-.12, .5, u)) : mix(96, 176, (u - .5) / .5), th = u < .2 ? mix(106, 104, u / .2) : u < .5 ? mix(104, 98, (u - .2) / .3) : mix(98, 121, ss(.5, .9, u)); return dir(th + j, ph, sx); };
  for (const sx of [1, -1]) {
    for (const [lay, off, n, w, short] of [[0, .04, 28, .40, 0], [1, .085, 32, .34, 7], [2, .125, 36, .28, 15], [3, .165, 34, .19, 24], [4, .19, 22, .10, 30]]) for (let i = 0; i < n; i++) { const u = cl((i + rr(-.3, .3)) / (n - 1)), fr = 1 - ss(.0, .3, u); card(root(u, sx, rr(1.2, 4)), end(u, sx, -short * rr(.35, 1.3) + rr(-5, 5)), { off, lift: .09 + .10 * fr + lay * .012, w: w * rr(.8, 1.15), flick: mix(.03, .02, ss(.5, 1, u)) + (u < .3 ? -.02 : 0) + rr(-.05, .08) + lay * .012, seg: 11 }); }
    // under layers rooted lower down keep the sides and the neck full
    for (let i = 0; i < 44; i++) { const u = cl(.27 + .73 * (i + rr(-.3, .3)) / 43), e = end(u, sx, rr(-9, 6)), m = slerp(root(u, sx, 3), e, rr(.42, .6)); card(m, e, { off: .035, lift: .015, w: .34 * rr(.8, 1.1), flick: rr(-.02, .03), seg: 6 }); }
    // a few loose strands across the forehead
    for (const [ph, th, off] of [[20, 92, .13], [30, 100, .16], [40, 106, .19]]) card(root(0, sx, 2), dir(th + rr(-3, 3), ph + rr(-3, 3), sx), { off, lift: .24, w: .12, flick: -.04, seg: 10 });
  }
  // scalp cap: hides the skin between the locks
  const inside = p => { const d = nrm(add(p, C, -1)), th = Math.acos(d[1]) / D, ph = abs(Math.atan2(d[0], d[2])) / D; return th < (ph < 50 ? 50 + 4 * ss(0, 50, ph) : ph < 78 ? mix(54, 82, (ph - 50) / 28) : ph < 108 ? 84 : mix(84, 118, ss(108, 145, ph))); }, idx = new Map(), cv = i => { let k = idx.get(i); if (k === undefined) { k = pos.length; idx.set(i, k); const d = nrm(add(head[i], C, -1)); pos.push(add(head[i], d, .035)); nor.push(d); uv.push([(4 + .1 + .8 * (Math.atan2(d[0], d[2]) / PI * .5 + .5)) / COLS, cl(Math.acos(d[1]) / PI)]); } return k; };
  for (const f of faces) if (f.every(i => i >= 0 && inside(head[i]))) fc.push(f.map(cv));
  return { pos, nor, uv, fc };
}
