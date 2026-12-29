// Scores the crops for one field.

'use strict';

// Scoring
function areaAc(v, u) {
  return u === 'ha' ? v * 2.4711 : u === 'gu' ? v / 40 : v;
}
/* nitrogen-fixing pulses & groundnut — rebuild soil nitrogen for whatever follows */
var LEGUMES = { 'Bengal gram': 1, 'Red gram': 1, 'Black gram': 1, 'Green gram': 1, Groundnut: 1 };
function rotationFactor(c, ctx) {
  var prev = ctx.prevCrop;
  if (!prev) return 1;
  if (prev === c.n) return 0.62; /* same crop again: pest/disease carry-over, nutrient fatigue */
  if (LEGUMES[prev] && !LEGUMES[c.n]) return 1.08; /* legume residue feeds the next, hungrier crop */
  if (LEGUMES[prev] && LEGUMES[c.n]) return 0.9; /* pulse-on-pulse: shared pests, little rotation benefit */
  return 1;
}
function fertFactor(c, ctx) {
  var f = ctx.fert;
  if (f === 'chemical')
    return 0.9 + 0.2 * c.heal; /* chemical-only history: nudge toward soil-restoring crops */
  if (f === 'organic') return 1.05; /* organic matter lifts the field for anything grown next */
  if (f === 'both') return 1.02;
  return 1; /* none / not answered: no adjustment */
}
function score(c, ctx) {
  var sf = c.s[ctx.soil],
    se = c.se[ctx.season] || 0,
    av = WATER[ctx.water].a;
  var wf = c.w <= av ? 1 : clamp(1 - (c.w - av) / 2.6, 0, 1);
  if (c.w <= 1.4 && av >= 3.5) wf = Math.min(wf, 0.92);
  var g = 0;
  if (ctx.goal === 'income') g = clamp(net(c, 1) / 22000, 0, 1);
  else if (ctx.goal === 'safe') g = 1 - c.risk;
  else if (ctx.goal === 'short') g = clamp(1 - (c.dur - 70) / 260, 0, 1);
  else g = c.heal;
  var raw = 0.33 * sf + 0.25 * se + 0.25 * wf + 0.17 * g;
  if (se < 0.3) raw *= 0.45;
  if (wf < 0.35) raw *= 0.6;
  var rot = rotationFactor(c, ctx),
    ff = fertFactor(c, ctx);
  raw *= rot * ff;
  return { v: clamp(raw, 0, 1), sf: sf, se: se, wf: wf, g: g, rot: rot, ff: ff };
}
function net(c, ac) {
  var y = (c.yld[0] + c.yld[1]) / 2,
    gross = y * c.price,
    perYear = c.dur > 400 ? 365 / c.dur : 1;
  return (gross - c.cost) * perYear * ac;
}
function rank(ctx) {
  var r = CROPS.map(function (c) {
    var s = score(c, ctx);
    return { c: c, s: s.v, d: s };
  });
  r.sort(function (a, b) {
    return b.s - a.s;
  });
  return r;
}
/* one short line on how this field's own history nudged this crop's rank */
function histNote(c, ctx, d) {
  if (ctx.prevCrop === c.n)
    return 'Grown here last season too — rotating away would cut pest and disease carry-over.';
  if (ctx.prevCrop && LEGUMES[ctx.prevCrop] && !LEGUMES[c.n])
    return 'Follows ' + ctx.prevCrop + ' — its residual nitrogen gives this crop a head start.';
  if (ctx.prevCrop && LEGUMES[ctx.prevCrop] && LEGUMES[c.n])
    return 'Another pulse right after ' + ctx.prevCrop + ' — shares pests, so rotation benefit is small.';
  if (ctx.fert === 'chemical' && c.heal >= 0.7)
    return 'Chemical-only fertiliser history here — this crop helps rebuild soil health.';
  if (ctx.fert === 'organic') return 'Organic matter already in the field gives this crop a fertility boost.';
  return '';
}
