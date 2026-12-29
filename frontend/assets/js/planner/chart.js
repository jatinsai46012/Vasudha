// Month by month rain and heat chart.

'use strict';

// Month-by-month chart
function monthStat(D, y, m, y0) {
  var C = D.C,
    rs = [],
    a = [],
    b = [],
    Y,
    i;
  for (Y = C.y0; Y <= C.y1; Y++) {
    var yy = Y + (y - y0),
      i0 = Math.round((utc(yy, m, 1) - C.t0) / DAY),
      n = dim(yy, m);
    if (i0 < 0 || i0 + n > C.n) continue;
    var s = 0,
      x = 0,
      z = 0;
    for (i = 0; i < n; i++) {
      s += C.r[i0 + i];
      x += C.tx[i0 + i];
      z += C.tn[i0 + i];
    }
    rs.push(s);
    a.push(x / n);
    b.push(z / n);
  }
  var key = y + '-' + p2(m + 1),
    s2 = D.S && D.S.m[key],
    rf = s2 ? s2.rf : 1,
    dT = s2 ? s2.dT : 0;
  rs = rs.map(function (v) {
    return v * rf;
  });
  return {
    r20: pct(rs, 0.2),
    r50: pct(rs, 0.5),
    r80: pct(rs, 0.8),
    tx: mean(a) + dT,
    tn: mean(b) + dT,
    lean: s2 ? (s2.rawRf >= 1.1 ? 'wet' : s2.rawRf <= 0.9 ? 'dry' : '') : '',
    n: rs.length
  };
}
function drawChart(host, A, D) {
  var S_ = A.S_,
    sd = new Date(A.sow),
    y0 = sd.getUTCFullYear(),
    m0 = sd.getUTCMonth() - 1;
  if (m0 < 0) {
    m0 = 11;
    y0--;
  }
  var start = utc(y0, m0, 1),
    ed = new Date(A.sow + S_.H * DAY);
  var nM = Math.min(14, Math.max(6, (ed.getUTCFullYear() - y0) * 12 + ed.getUTCMonth() - m0 + 2));
  var ml = 44,
    mr = 44,
    mt = 22,
    mb = 74,
    W = 1000,
    pw = W - ml - mr,
    slot = pw / nM,
    Ht = 340,
    ph = Ht - mt - mb;
  var ms = [],
    k,
    mx = 0,
    anyLean = false;
  for (k = 0; k < nM; k++) {
    var m = (m0 + k) % 12,
      y = y0 + Math.floor((m0 + k) / 12),
      st = monthStat(D, y, m, y0);
    st.y = y;
    st.m = m;
    ms.push(st);
    if (st.r80 > mx) mx = st.r80;
    if (st.lean) anyLean = true;
  }
  mx = Math.max(100, Math.ceil((mx * 1.1) / 50) * 50);
  var T0 = 15,
    T1 = 45;
  var svg = svgEl('svg', {
    viewBox: '0 0 ' + W + ' ' + Ht,
    role: 'img',
    'aria-label': 'Month by month rainfall and temperature outlook with crop stages'
  });
  svg.style.minWidth = Math.min(W, 760) + 'px';
  function X(i) {
    return ml + i * slot;
  }
  function YR(v) {
    return mt + ph - (v / mx) * ph;
  }
  function YT(v) {
    return mt + ph - ((v - T0) / (T1 - T0)) * ph;
  }
  var g = svgEl('g', {});
  svg.appendChild(g);
  [0, 0.5, 1].forEach(function (f) {
    var yy = mt + ph - f * ph;
    g.appendChild(
      svgEl('line', {
        x1: ml,
        x2: ml + pw,
        y1: yy,
        y2: yy,
        stroke: 'rgba(248,241,228,.12)',
        'stroke-width': 1
      })
    );
    var l = svgEl('text', { x: ml - 6, y: yy + 3, 'text-anchor': 'end', 'font-size': 9, fill: '#9fc3d8' });
    l.textContent = r0(mx * f);
    g.appendChild(l);
    var l2 = svgEl('text', {
      x: ml + pw + 6,
      y: yy + 3,
      'text-anchor': 'start',
      'font-size': 9,
      fill: '#ffb185'
    });
    l2.textContent = r0(T0 + (T1 - T0) * f) + '°';
    g.appendChild(l2);
  });
  var u1 = svgEl('text', { x: ml - 6, y: mt - 8, 'text-anchor': 'end', 'font-size': 9, fill: '#9fc3d8' });
  u1.textContent = 'mm';
  g.appendChild(u1);
  var pts = [],
    pts2 = [];
  ms.forEach(function (s, i) {
    var cx = X(i) + slot / 2,
      bw = Math.min(slot * 0.5, 46),
      top = YR(s.r50);
    var bar = svgEl('rect', {
      x: cx - bw / 2,
      y: top,
      width: bw,
      height: Math.max(1, mt + ph - top),
      rx: 3,
      fill: '#7fb7d6',
      'fill-opacity': 0.78
    });
    var tt = svgEl('title', {});
    tt.textContent =
      MON[s.m] +
      ' ' +
      s.y +
      ': typical rain ' +
      r0(s.r50) +
      ' mm (dry year ' +
      r0(s.r20) +
      ', wet year ' +
      r0(s.r80) +
      '); avg max ' +
      s.tx.toFixed(1) +
      '°C, min ' +
      s.tn.toFixed(1) +
      '°C' +
      (s.lean ? '; seasonal model leans ' + s.lean + 'er' : '');
    bar.appendChild(tt);
    g.appendChild(bar);
    g.appendChild(
      svgEl('line', {
        x1: cx,
        x2: cx,
        y1: YR(s.r20),
        y2: YR(s.r80),
        stroke: 'rgba(248,241,228,.6)',
        'stroke-width': 1.3
      })
    );
    g.appendChild(
      svgEl('line', {
        x1: cx - 4,
        x2: cx + 4,
        y1: YR(s.r80),
        y2: YR(s.r80),
        stroke: 'rgba(248,241,228,.6)',
        'stroke-width': 1.3
      })
    );
    g.appendChild(
      svgEl('line', {
        x1: cx - 4,
        x2: cx + 4,
        y1: YR(s.r20),
        y2: YR(s.r20),
        stroke: 'rgba(248,241,228,.6)',
        'stroke-width': 1.3
      })
    );
    var v = svgEl('text', {
      x: cx,
      y: Math.min(YR(s.r80), top) - 5,
      'text-anchor': 'middle',
      'font-size': 9.5,
      fill: '#f8f1e4'
    });
    v.textContent = r0(s.r50) + (s.lean === 'wet' ? ' ▲' : s.lean === 'dry' ? ' ▼' : '');
    g.appendChild(v);
    var lb = svgEl('text', {
      x: cx,
      y: mt + ph + 14,
      'text-anchor': 'middle',
      'font-size': 10.5,
      fill: '#f8f1e4',
      'fill-opacity': 0.85
    });
    lb.textContent = MON[s.m] + (s.m === 0 || i === 0 ? ' ’' + String(s.y).slice(2) : '');
    g.appendChild(lb);
    pts.push(cx + ',' + YT(s.tx));
    pts2.push(cx + ',' + YT(s.tn));
  });
  g.appendChild(
    svgEl('polyline', {
      points: pts.join(' '),
      fill: 'none',
      stroke: '#ff7a3d',
      'stroke-width': 2,
      'stroke-linejoin': 'round'
    })
  );
  g.appendChild(
    svgEl('polyline', {
      points: pts2.join(' '),
      fill: 'none',
      stroke: '#ffc46b',
      'stroke-width': 1.4,
      'stroke-dasharray': '4 3',
      opacity: 0.8
    })
  );
  ms.forEach(function (s, i) {
    g.appendChild(svgEl('circle', { cx: X(i) + slot / 2, cy: YT(s.tx), r: 2.6, fill: '#ff7a3d' }));
  });
  /* crop stage band */
  var cols = ['#8fb056', '#5f9b43', '#ffc46b', '#ff7a3d'],
    by = mt + ph + 26;
  function DX(ms_) {
    var d = new Date(ms_),
      idx = (d.getUTCFullYear() - y0) * 12 + d.getUTCMonth() - m0;
    return ml + (idx + (d.getUTCDate() - 1) / dim(d.getUTCFullYear(), d.getUTCMonth())) * slot;
  }
  S_.st.forEach(function (s, i) {
    var x1 = DX(A.sow + s.a * DAY),
      x2 = DX(A.sow + s.b * DAY);
    var r = svgEl('rect', {
      x: x1,
      y: by,
      width: Math.max(2, x2 - x1 - 1.5),
      height: 20,
      rx: 4,
      fill: cols[i % 4],
      'fill-opacity': 0.9
    });
    var t = svgEl('title', {});
    t.textContent = i + 1 + '. ' + s.n + ' · ' + fD(A.sow + s.a * DAY) + ' → ' + fD(A.sow + (s.b - 1) * DAY);
    r.appendChild(t);
    g.appendChild(r);
    if (x2 - x1 > 22) {
      var tx = svgEl('text', {
        x: (x1 + x2) / 2,
        y: by + 14,
        'text-anchor': 'middle',
        'font-size': 10,
        'font-weight': 700,
        fill: '#120e0a'
      });
      tx.textContent = String(i + 1);
      g.appendChild(tx);
    }
  });
  [
    [A.sow, 'Sow'],
    [A.sow + S_.H * DAY, S_.per ? 'Review' : 'Harvest']
  ].forEach(function (mk) {
    var x = DX(mk[0]);
    if (x < ml || x > ml + pw) return;
    g.appendChild(
      svgEl('line', {
        x1: x,
        x2: x,
        y1: mt,
        y2: by + 24,
        stroke: '#f8f1e4',
        'stroke-width': 1,
        'stroke-dasharray': '3 3',
        opacity: 0.7
      })
    );
    var t = svgEl('text', { x: x, y: by + 38, 'text-anchor': 'middle', 'font-size': 9.5, fill: '#f8f1e4' });
    t.textContent = mk[1];
    g.appendChild(t);
  });
  var wrap = el('div', 'wp-chart');
  wrap.appendChild(svg);
  host.appendChild(wrap);
  var lg = el('div', 'wp-legend');
  [
    ['#7fb7d6', 'Typical monthly rain (mm) · whisker = dry-to-wet year'],
    ['#ff7a3d', 'Average daytime high · dashed = night low'],
    ['#8fb056', 'Numbered bands = crop stages (1–' + S_.st.length + ')']
  ].forEach(function (l) {
    var s = el('span');
    var i = el('i');
    i.style.background = l[0];
    s.appendChild(i);
    s.appendChild(document.createTextNode(l[1]));
    lg.appendChild(s);
  });
  host.appendChild(lg);
  var note = D.hist
    ? 'Beyond about two weeks no one can forecast individual rainy days, so the bars show what typically happens here (median of the last ' +
      A.n +
      ' years)'
    : "Bars use VASUDHA's built-in regional climate (live history could not be loaded)";
  if (D.S && anyLean)
    note += ', nudged by the ECMWF seasonal outlook where it leans wetter (▲) or drier (▼) than normal';
  else if (D.S) note += '. The seasonal model shows no strong wet/dry lean for these months';
  host.appendChild(el('p', 'wp-foot', note + '.'));
}
