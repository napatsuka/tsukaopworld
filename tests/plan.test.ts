import { expect, test } from 'vitest';
import { GeoBuilder, Plan } from '../src/world/geo';

/** Everything the furniture makers use. */
const draw = (g: GeoBuilder) => {
  g.box(1, 0, 2, 3, 1, 2, '#aa8844', { style: 16, rot: .4, bottom: true }); g.quad([0, 0, 0], [40, 0, 0], [40, 3, 0], [0, 3, 0], '#ffffff', 22, .5); g.tri([0, 0, 0], [1, 0, 0], [0, 1, 0], '#ff0000');
  g.cyl(0, 0, 0, .2, .1, 1, 12, '#00ff00', 18); g.ball(1, 1, 1, .3, '#0000ff', 7, .2); g.sack(0, 0, 0, .4, '#111111', 2); g.leaf(0, 1, 0, .2, 1, .1, .5, .1, '#3a7a2a'); g.soft(0, 1, 0, 1, .5, 1, .1, 2, 1, 0, '#888888', 20); g.beam([0, 0, 0], [1, 2, 0], .05, '#cccccc', 33); g.indoors(q => { q.box(0, 0, 0, 1, 1, 1, '#dddddd'); q.ball(0, 0, 0, 1, '#dddddd'); });
};
test('furniture built bit by bit is the same as furniture built at once', () => {
  const a = new GeoBuilder(), b = new GeoBuilder(), p = new Plan(); draw(a); draw(p); expect(p.empty).toBe(false); expect(p.steps.length).toBe(11);
  for (let i = 0; i < p.steps.length; i += 2) p.play(b, i, i + 2);
  for (const k of ['pos', 'nor', 'col', 'dat', 'cel', 'idx'] as const) expect(b[k]).toEqual(a[k]);
});
