// Turns the village data into a searchable list.

'use strict';

// Places index
var PLACES = (window.PLACES = []),
  READY = false;
function buildIndex() {
  var blocks = RAW.split('\u001f'),
    i,
    j,
    b,
    lines,
    p;
  for (i = 0; i < blocks.length; i++) {
    lines = blocks[i].split('\n');
    for (j = 0; j < lines.length; j++) {
      p = lines[j].split('|');
      if (p.length < 5) continue;
      PLACES.push({
        n: p[0],
        la: +p[1],
        lo: +p[2],
        dv: DIV[+p[3]] || '',
        s: +p[4],
        d: i,
        o: +p[5],
        k: 'Village'
      });
    }
  }
  var cl = CITYRAW.split('\n');
  for (i = 0; i < cl.length; i++) {
    p = cl[i].split('|');
    if (p.length < 7) continue;
    PLACES.push({
      n: p[0],
      la: +p[1],
      lo: +p[2],
      dv: DIV[+p[3]] || '',
      s: +p[4],
      d: +p[5],
      o: +p[7],
      k: p[6]
    });
  }
  for (i = 0; i < PLACES.length; i++) PLACES[i].q = PLACES[i].n.toLowerCase();
  READY = true;
  $('#cVill').textContent = fmt(PLACES.length - cl.length);
  $('#cTown').textContent = fmt(cl.length);
}
function search(term, dfil) {
  var t = term.toLowerCase().trim(),
    out = [],
    i,
    p,
    ix;
  if (t.length < 2) return out;
  for (i = 0; i < PLACES.length; i++) {
    p = PLACES[i];
    if (dfil !== '' && p.d !== +dfil) continue;
    ix = p.q.indexOf(t);
    if (ix < 0) continue;
    out.push([ix === 0 ? 0 : 1, p.k === 'Village' ? 1 : 0, p.q.length, p]);
    if (out.length > 2600) break;
  }
  out.sort(function (a, b) {
    return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  });
  var unique = [],
    seen = Object.create(null);
  for (i = 0; i < out.length && unique.length < 40; i++) {
    p = out[i][3];
    if (seen[p.q]) continue;
    seen[p.q] = true;
    unique.push(p);
  }
  return unique;
}
