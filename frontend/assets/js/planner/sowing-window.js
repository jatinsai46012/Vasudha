// Finds the best sowing dates.

'use strict';

// Best sowing window scan
function scan(D, crop, ctx, from) {
  var res = [],
    k;
  for (k = 0; k < 52; k++) {
    var s = from + k * 7 * DAY,
      A = analyze(D, crop, ctx, s, false);
    res.push(A ? { ms: s, med: A.med, p20: A.p20, bad: A.bad, lim: A.lim } : { ms: s, med: null });
  }
  return res;
}
