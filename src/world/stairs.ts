import { S } from './geo';
import { Rng, pick, range } from '../core/math';
import { GRP, groups, Physics } from '../core/physics';
import { Frame, Kit, Place, Shell, Zone, addDoor, art, wall, wallCol } from './interior';

/** Footprint of a stair tower, in metres. */
export const CORE_W = 2.9, CORE_D = 6, LOGGIA = 1.9;
const FRONT = -1.62, RUN = 3.05, BACK = FRONT - RUN;
const post = groups(GRP.POST, 0xffff);
type Pt = [number, number, number];
const prism = (ph: Physics, f: Frame, x0: number, x1: number, a: [number, number], b: [number, number], lo: number, hi: number, g?: number) => { const q: number[] = []; for (const x of [x0, x1]) for (const [z, y] of [a, b]) for (const e of [lo, hi]) q.push(...f.P(x, y + e, z)); ph.hull(q, g); };

const hw = CORE_W / 2 - .12, inner = '#d8d3c6', rail = '#2c3032';
/** Steps, handrails, lamps and floor numbers: only drawn for towers near the player. */
function drawFlights(k: Kit, m: 1 | -1, lv: number[], top: number) {
  const zb = -CORE_D + .12, last = lv.length - 1;
  const flight = (e: number, z0: number, z1: number, y0: number, y1: number) => {
    const n = Math.max(2, Math.round((y1 - y0) / .185)), h = (y1 - y0) / n, d = (z1 - z0) / n, xa = e > 0 ? .06 : -hw, xb = e > 0 ? hw : -.06, x = (xa + xb) / 2, w = xb - xa, u = Math.sign(d);
    for (let i = 0; i < n; i++) { const z = z0 + (i + .5) * d, y = y0 + (i + 1) * h; k.box(x, y - h - .05, z, w, h + .05, Math.abs(d) + .01, '#c6c1b5', S.FLOORT); k.box(x, y - .03, z - d / 2 - u * .012, w, .034, .05, '#4a4d4c', S.METAL); if (i % 2 === 0) k.box(e * .03 + 0, y, z, .022, .86, .022, rail, S.METAL); }
    const A: Pt = [xa, y0 - .16, z0], B: Pt = [xb, y0 - .16, z0], C: Pt = [xb, y1 - .24, z1], D: Pt = [xa, y1 - .24, z1]; u < 0 ? k.quad(A, D, C, B, inner, S.PLASTER) : k.quad(A, B, C, D, inner, S.PLASTER); if (u < 0) k.quad(A, B, C, D, inner, S.PLASTER); else k.quad(A, D, C, B, inner, S.PLASTER);
    k.beam([e * .03, y0 + h + .9, z0], [e * .03, y1 + .9, z1], .055, '#6a4a34', S.PARQUET); k.beam([e * (hw - .06), y0 + h + .9, z0], [e * (hw - .06), y1 + .9, z1], .045, '#6a4a34', S.PARQUET);
  };
  for (let i = 0; i <= last; i++) { const y = lv[i], y1 = i < last ? lv[i + 1] : top, half = (y + y1) / 2;
    if (i < last) { flight(-m, FRONT, BACK, y, half); flight(m, BACK, FRONT, half, y1); k.box(0, y1 - .24, -.8, 1, .035, .16, '#f4f1e6', S.BULB); k.box(0, half - .24, (zb + BACK) / 2, .16, .035, .9, '#f4f1e6', S.BULB); }
    else { k.box(-m * hw / 2, y + 1, FRONT + .03, hw - .02, .05, .05, rail, S.METAL); k.box(-m * hw / 2, y + .5, FRONT + .03, hw - .02, .03, .03, rail, S.METAL); for (let q = 0; q <= 6; q++) k.box(-m * (q / 6 * (hw - .08) + .04), y, FRONT + .03, .022, 1, .022, rail, S.METAL);  k.box(0, y1 - .06, -2, .16, .035, 1.4, '#f4f1e6', S.BULB); }
    k.box(-m * (hw - .005), y + 1.35, -.8, .02, .42, .42, ['#2f6a8a', '#b8562c', '#3f7a4c', '#7a4a86', '#b8902c', '#2f7a80', '#8c2f3a', '#4a5a6a'][i % 8], S.GLOSS); for (let q = 0; q <= i; q++) k.box(-m * (hw - .02), y + 1.4 + (q % 4) * .08, -.92 + Math.floor(q / 4) * .16, .012, .045, .1, '#f4f1e6', S.GLOSS);
  }
}

/**
 * A real stairwell: two flights per storey round a landing, street door below, side doors on to the
 * gallery (level 1) and the roof (last level when `roof`). Origin: middle of its facade, z = 0 is the
 * front plane, `m` = side (local x) on which the rest of the building lies.
 */
export function buildCore(s: Shell, f: Frame, m: 1 | -1, lv: number[], top: number, roof: boolean, o: { color: string; skin: number; seed: number; frame: string }): Place {
  const out = new Kit(s.g, f, o.seed), { ph } = s, last = lv.length - 1, zb = -CORE_D + .12, stone = '#b4aea2', mid = '#9d988c', zones: Zone[] = [];
  const slab = (x0: number, x1: number, z0: number, z1: number, y: number) => { out.box((x0 + x1) / 2, y - .2, (z0 + z1) / 2, x1 - x0, .2, z1 - z0, mid, S.FLOORT); ph.box(...f.P((x0 + x1) / 2, y - .1, (z0 + z1) / 2), x1 - x0, .2, z1 - z0, f.yaw); };
  slab(-hw, hw, zb, 0, 0); s.later(g => drawFlights(new Kit(g, f, o.seed), m, lv, top));
  // one flight: z0 -> z1 while climbing y0 -> y1 in lane e (-1 | 1)
  const flight = (e: number, z0: number, z1: number, y0: number, y1: number) => {
    const xa = e > 0 ? .06 : -hw, xb = e > 0 ? hw : -.06, u = Math.sign(z1 - z0);
    prism(ph, f, xa, xb, [z0 - u * .12, y0], [z1, y1], -.18, 0); prism(ph, f, e * .03 - .025, e * .03 + .025, [z0, y0], [z1, y1], 0, 1.05, post);
  };
  for (let i = 0; i <= last; i++) {
    const y = lv[i], y1 = i < last ? lv[i + 1] : top, exit = i === 1 || (roof && i === last), h = y1 - y, half = (y + y1) / 2;
    if (i) slab(-hw, hw, FRONT, -.02, y);
    if (i < last) { flight(-m, FRONT, BACK, y, half); slab(-hw, hw, zb, BACK, half); flight(m, BACK, FRONT, half, y1); }
    else { prism(ph, f, Math.min(0, -m * hw), Math.max(0, -m * hw), [FRONT, y], [FRONT + .05, y], 0, 1.05, post); }
    // side towards the building, with a door where there is somewhere to go
    const op = exit ? [{ a: -1.42, b: -.42, y0: y, y1: y + 2.12, door: true }] : [], y00 = i ? y - .2 : -.05, y11 = i < last ? y1 - .2 : top;
    if (exit) { for (const kk of [[out, m * (CORE_W / 2 - .03), o.color, o.skin], [out, m * (CORE_W / 2 - .09), inner, S.PLASTER]] as [Kit, number, string, number][]) { kk[0].box(kk[1], y00, (-1.42 - CORE_D) / 2, .06, y11 - y00, CORE_D - 1.42, kk[2], kk[3]); kk[0].box(kk[1], y00, -.21, .06, y11 - y00, .42, kk[2], kk[3]); kk[0].box(kk[1], y + 2.12, -.92, .06, y11 - y - 2.12, 1, kk[2], kk[3]); kk[0].box(kk[1], y00, -.92, .06, y - y00, 1, kk[2], kk[3]); }
      const d = f.sub(m * (CORE_W / 2 - .06), y, -.92, m * Math.PI / 2); addDoor(s, d, 0, 0, 1, 2.12, 0, i === last ? '#6f7c80' : '#7a8a84'); const q = new Kit(s.g, d, o.seed); for (const e of [-1, 1]) q.box(e * .53, 0, 0, .07, 2.17, .17, rail, S.METAL); q.box(0, 2.12, 0, 1.13, .07, .17, rail, S.METAL); q.box(0, 2.42, .08, .3, .1, .1, '#fff0c8', S.LAMP); q.box(0, 2.28, -.09, .52, .17, .03, '#1f8a4c', S.BULB);
    } else { out.box(m * (CORE_W / 2 - .03), y00, -CORE_D / 2, .06, y11 - y00, CORE_D, o.color, o.skin); out.box(m * (CORE_W / 2 - .09), y00, -CORE_D / 2, .06, y11 - y00, CORE_D, inner, S.PLASTER); }
    wallCol(ph, f, 'z', m * (CORE_W / 2 - .06), -CORE_D, 0, y00, y11, .12, op);
    // glazed front
    const g0 = i ? y + .12 : 2.42, g1 = y1 - (i < last ? .24 : .1); new Kit(s.glass, f, o.seed).panel(0, g0, -.1, hw * 2, g1 - g0, '#ffffff', 0); if (i) out.box(0, y - .24, -.09, hw * 2, .38, .16, o.frame, S.GLOSS); for (const x of [-hw / 3, hw / 3]) out.box(x, g0, -.1, .055, g1 - g0, .1, o.frame, S.GLOSS); if (g1 - g0 > 1.6) out.box(0, g0 + 1.02, -.1, hw * 2, .05, .1, o.frame, S.GLOSS);
    zones.push({ x0: -hw, x1: hw, z0: zb, z1: 0, y, h: h - .02, lamp: [0, y + h - .7, -2.2], win: [0, y + 1.6, -.6] });
  }
  // street door
  const dw = 1.15; for (const e of [-1, 1]) { const w = hw - dw / 2, x = e * (dw / 2 + w / 2); out.box(x, -.05, -.1, w, .5, .2, o.frame, S.GLOSS); new Kit(s.glass, f, o.seed).panel(x, .45, -.1, w, 1.9, '#ffffff', 0); out.box(e * (dw / 2 + .02), 0, -.1, .06, 2.4, .12, o.frame, S.GLOSS); ph.box(...f.P(x, 1.2, -.1), w, 2.5, .16, f.yaw); out.box(e * (CORE_W / 2 - .06), -.05, -.06, .12, top + .05, .22, stone, S.ROOF); }
  out.box(0, 2.35, -.1, hw * 2, .08, .14, o.frame, S.GLOSS); addDoor(s, f, 0, -.1, dw, 2.35, 1, o.frame); out.box(0, 2.42, .3, 1.9, .07, .95, '#3a3f41', S.METAL); out.box(0, 2.4, .3, .5, .02, .12, '#fff0c8', S.LAMP); ph.box(...f.P(0, (2.35 + top) / 2, -.08), CORE_W, top - 2.35, .16, f.yaw);
  // outer side and back
  for (const [x, c, st] of [[-m * (CORE_W / 2 - .03), o.color, o.skin], [-m * (CORE_W / 2 - .09), inner, S.PLASTER]] as [number, string, number][]) out.box(x, -.05, -CORE_D / 2, .06, top + .05, CORE_D, c, st); ph.box(...f.P(-m * (CORE_W / 2 - .06), top / 2, -CORE_D / 2), .12, top + .1, CORE_D, f.yaw);
  out.box(0, -.05, -CORE_D + .03, CORE_W, top + .05, .06, o.color, o.skin); out.box(0, -.05, -CORE_D + .09, CORE_W - .1, top + .05, .06, inner, S.PLASTER); ph.box(...f.P(0, top / 2, -CORE_D + .06), CORE_W, top + .1, .12, f.yaw);
  out.box(0, top - .02, -CORE_D / 2, CORE_W + (roof ? .3 : -.02), roof ? .2 : .02, CORE_D + (roof ? .3 : -.02), roof ? '#8a877f' : inner, roof ? S.ROOF : S.PLASTER, { bottom: true }); ph.box(...f.P(0, top + .08, -CORE_D / 2), CORE_W, .2, CORE_D, f.yaw);
  void wall; const P: Place = { kind: 'stairs', name: '', f, w: CORE_W, d: CORE_D, two: false, seed: o.seed, zones: zones.slice(0, 10), uses: [], spots: [], door: f.P(0, 0, .1), tv: false, bounds: [-CORE_W / 2, CORE_W / 2, -CORE_D, 0], top, m, lv }; s.places.push(P); return P;
}

/** Letter boxes, notices and the lift: streamed in like other furniture. */
export function furnishCore(p: Place, k: Kit, r: Rng) {
  const m = p.m!, a = k.at(m * (hw - .01), -2.35, -m * Math.PI / 2);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const x = -.6 + i * .4, y = .75 + j * .3; if (y > 1.4) continue; a.box(x, y, .06, .37, .27, .12, '#aeb2b0', S.CHROME); a.box(x, y + .19, .125, .24, .025, .01, '#1c1e1f'); }
  for (const y of p.lv!.slice(0, 2)) { if (!p.roof) break; const l = k.at(-m * (hw - .01), -.85, m * Math.PI / 2, y); l.box(0, 0, 0, 1.2, 2.3, .06, '#6a6e6e', S.GLOSS); for (const e of [-1, 1]) l.box(e * .26, .02, .035, .49, 2.1, .02, '#a4a9a9', S.GLOSS); l.box(.68, 1.1, .03, .1, .2, .03, '#2a2a2a', S.GLOSS); l.ball(.68, 1.22, .05, .018, '#ffb040', S.BULB, 1, 1); p.uses.push({ kind: 'lift', x: -m * .3, y, z: -.85 }); }
  p.lv!.forEach((y, i) => { if (i && r() < .7) art(k.at(m * (hw - .01), -2.6, -m * Math.PI / 2, y), 0, 1.25, 0, .6, .8, '#5a5e60'); if (i < p.lv!.length - 1 && r() < .5) { const c = k.at(m * .8, -CORE_D + .5, 0, (y + p.lv![i + 1]) / 2); c.soft(0, 0, 0, .42, .34, .34, pick(r, ['#a8845a', '#7a8a94', '#b04a3a']), S.LABEL, .02, 1); if (r() < .5) c.cyl(-.45, 0, .05, .11, .13, .36, '#3a6a4a', S.GLOSS); } });
}

/** What people leave on a roof: washing, pots, a table and chairs, lights on a string. */
export function roofLife(k: Kit, x0: number, x1: number, z0: number, z1: number, r: Rng) {
  const W = x1 - x0, D = z1 - z0; if (W < 5 || D < 5) return; const X = (t: number) => x0 + W * t, Z = (t: number) => z0 + D * t;
  { const x = X(.3), z = Z(.35); for (const e of [-1, 1]) { k.beam([x + e * 1.7, 0, z], [x + e * 1.7, 2, z], .05, '#b8bcbc', S.CHROME); k.beam([x + e * 1.7, 2, z - .5], [x + e * 1.7, 2, z + .5], .04, '#b8bcbc', S.CHROME); } for (const e of [-1, 1]) { k.beam([x - 1.8, 2.02, z + e * .42], [x + 1.8, 2.02, z + e * .42], .025, '#d8dcdc', S.CHROME); let u = -1.55; while (u < 1.4) { const w = range(r, .4, 1), h = range(r, .55, 1.3), c = pick(r, ['#f0eee6', '#dfe6ea', '#8fb0c0', '#c8685a', '#e0c88a', '#4a5a78', '#f0eee6']), zz = z + e * .42, a: Pt = [x + u, 2 - h, zz + .05], b: Pt = [x + u + w, 2 - h, zz - .04], cc: Pt = [x + u + w, 2, zz], d: Pt = [x + u, 2, zz]; if (r() < .8) { k.quad(a, b, cc, d, c, S.CURTAIN); k.quad(b, a, d, cc, c, S.CURTAIN); } u += w + .08; } } }
  { const x = X(.72), z = Z(.62), c = pick(r, ['#c8503c', '#2f7a80', '#e8dcc0', '#d8a23a']); k.cyl(x, .7, z, .5, .5, .035, '#d8d4c8', S.GLOSS, 22); k.cyl(x, 0, z, .24, .03, .7, '#3a3f41', S.METAL, 14); k.solid(x, 0, z, .7, .74, .7); k.cyl(x, .7, z, .025, .025, 1.75, '#d8d4c8', S.GLOSS, 8); k.cyl(x, 2.1, z, 1.35, .05, .42, c, S.FABRIC, 10); for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(), q = k.at(x + Math.sin(a) * .95, z + Math.cos(a) * .95, a + Math.PI); q.box(0, .42, 0, .44, .04, .42, '#e8e6de', S.GLOSS); q.box(0, .46, -.2, .44, .44, .03, '#e8e6de', S.GLOSS); for (const e of [-1, 1]) for (const g of [-1, 1]) q.box(e * .19, 0, g * .18, .03, .42, .03, '#c8c6be', S.GLOSS); } }
  for (let i = 0; i < 5; i++) { const x = X(.12 + i * .19), z = z0 + .75; k.box(x, 0, z, .9, .38, .4, pick(r, ['#8a5a3c', '#6f7472', '#a8a094']), S.GLOSS); for (let q = 0; q < 16; q++) { const a = r() * 6.3, h = range(r, .25, .65), c = pick(r, ['#3f6b35', '#527a3c', '#6a8a3c', '#2f5a30']), bx = x + range(r, -.35, .35); k.beam([bx, .36, z + range(r, -.1, .1)], [bx + Math.cos(a) * .16, .36 + h, z + Math.sin(a) * .16], .035, c, S.LEAF); if (r() < .3) k.ball(bx + Math.cos(a) * .16, .38 + h, z + Math.sin(a) * .16, .045, pick(r, ['#d8485a', '#e8b83a', '#f0ece0', '#b05ac0']), 0, 1, 1); } }
  { const z = Z(.62), y = 2.7; const a: Pt = [X(.45), y, z - 1.7], b: Pt = [Math.min(x1 - .4, X(.98)), y, z + 1.4]; for (const p of [a, b]) k.beam([p[0], 0, p[2]], p, .05, '#3a3f41', S.METAL); let q: Pt = a; for (let i = 1; i <= 12; i++) { const t = i / 12, n: Pt = [a[0] + (b[0] - a[0]) * t, y - Math.sin(t * Math.PI) * .45, a[2] + (b[2] - a[2]) * t]; k.beam(q, n, .012, '#22262a'); k.ball(n[0], n[1] - .07, n[2], .045, '#ffdf9a', S.LAMP, 1, 1); q = n; } }
}
