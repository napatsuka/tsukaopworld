/** What a vertex belongs to; the shader colours each part from the person's own palette. */
export const PARTS = { SKIN: 0, TOP: 1, BOTTOM: 2, SHOE: 3, HAIR: 4, EYE: 5, BROW: 6, LASH: 7, FIXED: 8, MOUTH: 9, TEETH: 10, GLOSS: 11, HAT: 12, GOLD: 13, UNDER: 14, SILVER: 15, OUTER: 16, ACC: 17 };
const { TOP, BOTTOM, FIXED } = PARTS, lum = c => c[0] * .3 + c[1] * .6 + c[2] * .1;
/** Garment piece -> part. Arguments: connected piece (largest first), height, texture colour. */
const OUTFITS = {
  male_casualsuit01: (_, y) => (y < 1.75 ? BOTTOM : TOP), male_casualsuit02: k => (k ? BOTTOM : TOP), male_casualsuit03: k => (k ? BOTTOM : TOP), male_casualsuit04: k => (k ? TOP : BOTTOM), male_casualsuit05: k => (k === 1 ? BOTTOM : k === 2 ? FIXED : TOP), male_casualsuit06: k => (k ? BOTTOM : TOP),
  male_elegantsuit01: (k, _, c) => (k === 1 ? BOTTOM : lum(c) > 92 ? FIXED : TOP), male_worksuit01: k => (k === 0 ? BOTTOM : k === 1 ? TOP : FIXED), female_casualsuit01: k => (k ? BOTTOM : TOP), female_casualsuit02: k => (k === 1 ? TOP : BOTTOM), female_elegantsuit01: k => (k ? BOTTOM : TOP), female_sportsuit01: k => (k ? BOTTOM : TOP),
};
export const L = Object.keys(OUTFITS); const M = (id, age, outfit, hair, face, o = {}) => ({ id, age, outfit, outfitLayer: L.indexOf(outfit), partOf: OUTFITS[outfit], hair, face, skin: (o.fem ? 1 : 0) + (age < .25 ? 0 : age < .6 ? 2 : 4), brow: o.fem ? 2 : 1, height: o.fem ? 1.58 : 1.71, shoes: 'shoes01', ...o });
const F = (id, age, outfit, hair, face, o = {}) => M(id, age, outfit, hair, face, { fem: true, shoes: 'shoes02', ...o });
export const CASTS = [
  M('hero', .04, 'male_casualsuit05', 'curtain', { 'head-oval': .3, 'head-rectangular': .22, 'head-fat-decr': .55, 'chin-width-decr': .12, 'chin-triangle': .12, 'chin-prominent-incr': .35, 'chin-jaw-drop-incr': .12, 'cheek-volume-decr': .65, 'cheek-bones-incr': .3, 'eyebrows-trans-up': .0, 'eyebrows-angle-up': .5, 'eye-scale-incr': .32, 'eye-height2-incr': .42, 'eye-corner2-up': .3, 'eye-epicanthus-out': .2, 'nose-scale-horiz-decr': .45, 'nose-scale-vert-incr': .12, 'nose-width1-decr': .3, 'nose-width2-decr': .4, 'nose-width3-decr': .45, 'nose-scale-depth-incr': .2, 'mouth-angles-up': .12, 'mouth-upperlip-volume-decr': .45, 'mouth-scale-horiz-decr': .1, 'neck-scale-horiz-incr': .15 }, { fat: -.3, muscle: .5, height: 1.82, brow: 4, smile: .2, shoes: 'shoes02', open: true, jewels: true }),
  M('police', .15, 'male_casualsuit01', 'short04', { 'head-square': .35, 'nose-width1-incr': .2, 'eye-epicanthus-in': .3 }, { muscle: .3, height: 1.74, brow: 3, hat: 'police' }),
  M('salary', .32, 'male_elegantsuit01', 'short04', { 'head-rectangular': .35, 'eye-bag-incr': .3, 'mouth-scale-horiz-incr': .2, 'nose-scale-horiz-incr': .2 }, { glasses: true, height: 1.70, brow: 4 }),
  M('boss', .62, 'male_elegantsuit01', 'short02', { 'head-round': .4, 'head-fat-incr': .3, 'nose-width3-incr': .4, 'mouth-laugh-lines-in': .5 }, { fat: .35, height: 1.67, brow: 5 }),
  M('student', .0, 'male_casualsuit04', 'short01', { 'head-triangular': .3, 'eye-scale-incr': .2, 'nose-point-up': .3, 'chin-height-decr': .3 }, { muscle: -.35, height: 1.70, brow: 2, shoes: 'shoes02' }),
  M('slim', .05, 'male_casualsuit02', 'short02', { 'head-oval': .5, 'eye-corner2-up': .35, 'nose-width1-decr': .3, 'mouth-lowerlip-volume-incr': .3 }, { fat: -.35, height: 1.75, brow: 10, shoes: 'shoes02' }),
  M('uncle', .4, 'male_casualsuit06', 'short04', { 'head-round': .6, 'head-fat-incr': .5, 'eye-scale-decr': .25, 'nose-width3-incr': .5, 'chin-width-incr': .4 }, { fat: .6, height: 1.68, brow: 8, shoes: 'shoes02' }),
  M('worker', .3, 'male_worksuit01', 'short04', { 'head-square': .5, 'cheek-bones-incr': .4, 'eye-epicanthus-in': .4, 'nose-hump-incr': .3 }, { muscle: .4, height: 1.69, hat: 'helmet', shoes: 'shoes03', brow: 3 }),
  M('grandpa', .85, 'male_casualsuit03', 'short02', { 'head-rectangular': .3, 'eye-bag-incr': .5, 'cheek-volume-decr': .4 }, { fat: -.15, height: 1.63, glasses: true, brow: 5 }),
  M('gang', .22, 'male_casualsuit05', 'short01', { 'head-diamond': 0, 'head-square': .4, 'cheek-bones-incr': .5, 'eye-height2-decr': .35, 'eyebrows-angle-down': .5, 'chin-prominent-incr': .4 }, { muscle: .5, height: 1.75, brow: 12, shoes: 'shoes03' }),
  F('office', .12, 'female_elegantsuit01', 'bob02', { 'head-oval': .5, 'eye-scale-incr': .2, 'nose-scale-horiz-decr': .2, 'mouth-upperlip-volume-incr': .2 }, { shoes: 'shoes01', height: 1.59, bangs: .2 }),
  F('girl', .0, 'female_casualsuit01', 'long01', { 'head-round': .3, 'eye-scale-incr': .35, 'nose-point-up': .2, 'chin-width-decr': .3 }, { fat: -.2, height: 1.60, brow: 4 }),
  F('summer', .0, 'female_casualsuit02', 'ponytail01', { 'head-triangular': .3, 'eye-corner2-up': .25, 'mouth-scale-horiz-incr': .2 }, { height: 1.62, brow: 10 }),
  F('mother', .35, 'female_casualsuit01', 'short03', { 'head-round': .4, 'eye-epicanthus-in': .3, 'cheek-volume-incr': .2 }, { fat: .2, height: 1.57, brow: 2, bangs: .28 }),
  F('grandma', .82, 'female_elegantsuit01', 'bob02', { 'head-round': .4, 'eye-bag-incr': .4, 'mouth-laugh-lines-in': .4 }, { fat: .2, height: 1.50, shoes: 'shoes01', brow: 5, glasses: true, bangs: .34 }),
  F('runner', .05, 'female_casualsuit01', 'ponytail01', { 'head-diamond': 0, 'cheek-bones-incr': .4, 'eye-height2-decr': .1, 'nose-width2-decr': .3 }, { muscle: .4, height: 1.63, brow: 3 }),
  F('manager', .28, 'female_elegantsuit01', 'long01', { 'head-rectangular': .25, 'eye-corner2-up': .3, 'nose-scale-vert-incr': .2 }, { shoes: 'shoes01', height: 1.61, brow: 4 }),
  F('policew', .1, 'male_casualsuit01', 'ponytail01', { 'head-oval': .4, 'eye-epicanthus-in': .2 }, { shoes: 'shoes01', height: 1.63, brow: 2, hat: 'police' }),
  F('casual', .18, 'male_casualsuit02', 'braid01', { 'head-round': .5, 'eye-scale-incr': .15, 'nose-width1-incr': .2, 'mouth-lowerlip-volume-incr': .3 }, { height: 1.56, brow: 12 }),
];
for (const c of CASTS) delete c.face['head-diamond'];
