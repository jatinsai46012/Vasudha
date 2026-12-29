// Clouds, birds, crops and farmers of the home picture.

'use strict';

// Scene population
function populate() {
  var n,
    i,
    g,
    x,
    y,
    s,
    dens = PERF ? 0.4 : 1;
  /* stars */
  g = $('#stars');
  g.textContent = '';
  n = Math.round(46 * dens);
  for (i = 0; i < n; i++) {
    x = Math.random() * 1600;
    y = Math.random() * 300;
    var c = svgEl('circle', {
      cx: x.toFixed(0),
      cy: y.toFixed(0),
      r: (Math.random() * 1.3 + 0.4).toFixed(1),
      fill: '#fff6e2'
    });
    c.setAttribute('class', 'star');
    c.style.animationDelay = -Math.random() * 4 + 's';
    c.style.opacity = (0.1 + Math.random() * 0.5).toFixed(2);
    g.appendChild(c);
  }
  /* treeline */
  g = $('#treeline');
  g.textContent = '';
  for (i = 0; i < Math.round(26 * (PERF ? 0.6 : 1)); i++) {
    x = -20 + i * (1640 / 26) + Math.random() * 24;
    y = 706 + Math.sin(i * 0.9) * 6;
    s = 0.4 + Math.random() * 0.38;
    var tw = svgEl('g', {
      transform: 'translate(' + x.toFixed(0) + ' ' + y.toFixed(0) + ') scale(' + s.toFixed(2) + ')'
    });
    var t = svgEl('g', {});
    tw.appendChild(t);
    t.appendChild(svgEl('path', { d: 'M0 0v-18', stroke: '#0e2214', 'stroke-width': '3' }));
    t.appendChild(svgEl('ellipse', { cx: '0', cy: '-25', rx: '12', ry: '14', fill: '#12291a' }));
    t.appendChild(svgEl('ellipse', { cx: '-7', cy: '-18', rx: '9', ry: '9', fill: '#16321f' }));
    t.appendChild(
      svgEl('path', {
        d: 'M6 -33c5 3 7 8 6 13',
        stroke: '#3d5e27',
        'stroke-width': '1.6',
        fill: 'none',
        opacity: '.7'
      })
    );
    if (!PERF) {
      t.setAttribute('class', 'stalk');
      t.style.setProperty('--a1', '-.8deg');
      t.style.setProperty('--a2', '.8deg');
      t.style.animationDuration = (5 + Math.random() * 3).toFixed(1) + 's';
      t.style.animationDelay = (-(x / 1600) * 5).toFixed(2) + 's';
    }
    g.appendChild(tw);
  }
  /* field rows (perspective) */
  g = $('#rows');
  g.textContent = '';
  for (i = 0; i < 20; i++) {
    var t0 = i / 19,
      yy = 758 + t0 * t0 * 138,
      sw = 0.8 + t0 * 3.2;
    g.appendChild(
      svgEl('path', {
        d:
          'M-60 ' +
          yy.toFixed(0) +
          'C300 ' +
          (yy - 13).toFixed(0) +
          ' 900 ' +
          (yy + 9).toFixed(0) +
          ' 1660 ' +
          (yy - 16).toFixed(0),
        fill: 'none',
        stroke: '#3d5e27',
        'stroke-width': sw.toFixed(1),
        opacity: (0.2 + t0 * 0.36).toFixed(2)
      })
    );
  }
  /* crops — staged growth, wind wave travels left→right */
  g = $('#crops');
  g.textContent = '';
  g.setAttribute('class', PERF || RM ? '' : 'gusty');
  var cols = PERF ? 16 : 30;
  for (i = 0; i < cols; i++) {
    var t1 = i / (cols - 1);
    x = -30 + t1 * 1660 + (i % 2 ? 16 : 0);
    y = 792 + Math.sin(i * 0.7) * 8 + (i % 3) * 10;
    s = 0.55 + (i % 4) * 0.16;
    var stage = i % 9;
    var sw2 = svgEl('g', {
      transform: 'translate(' + x.toFixed(0) + ' ' + y.toFixed(0) + ') scale(' + s.toFixed(2) + ')'
    });
    var st = svgEl('g', {});
    sw2.appendChild(st);
    st.setAttribute('class', RM ? '' : 'grown');
    st.style.animationDelay =
      (t1 * 1.2 + (i % 5) * 0.1).toFixed(2) + 's,' + ((-(x + 40) / 1680) * 4.6).toFixed(2) + 's';
    st.style.setProperty('--a1', (-1.4 - (i % 3) * 0.5).toFixed(1) + 'deg');
    st.style.setProperty('--a2', (1.4 + ((i + 1) % 3) * 0.5).toFixed(1) + 'deg');
    if (stage < 2) {
      st.appendChild(
        svgEl('path', { d: 'M0 0v-12', stroke: '#6aa84f', 'stroke-width': '2.4', 'stroke-linecap': 'round' })
      );
      st.appendChild(svgEl('path', { d: 'M0 -8c-6-1-9-5-9-10 5 0 9 4 9 10Z', fill: '#8fb056' }));
    } else if (stage < 5) {
      st.appendChild(
        svgEl('path', { d: 'M0 0v-30', stroke: '#5f9b43', 'stroke-width': '2.6', 'stroke-linecap': 'round' })
      );
      st.appendChild(svgEl('path', { d: 'M0 -16c-10-2-15-8-15-16 9 0 15 7 15 16Z', fill: '#6aa84f' }));
      st.appendChild(svgEl('path', { d: 'M0 -22c10-2 14-8 14-15-9 0-14 6-14 15Z', fill: '#8fb056' }));
    } else {
      st.appendChild(
        svgEl('path', { d: 'M0 0v-44', stroke: '#7f9c3e', 'stroke-width': '2.6', 'stroke-linecap': 'round' })
      );
      st.appendChild(svgEl('path', { d: 'M0 -24c-11-2-16-9-16-17 10 0 16 7 16 17Z', fill: '#8aa347' }));
      st.appendChild(svgEl('path', { d: 'M0 -30c11-2 15-9 15-16-10 0-15 7-15 16Z', fill: '#9cb155' }));
      st.appendChild(svgEl('path', { d: 'M0 -44c7-4 9-12 6-20-6 4-8 12-6 20Z', fill: '#e8c46a' }));
      st.appendChild(svgEl('path', { d: 'M0 -44c-7-4-9-12-6-20 6 4 8 12 6 20Z', fill: '#d9b25a' }));
    }
    g.appendChild(sw2);
  }
  /* grass tufts on the soil lip */
  g = $('#tufts');
  g.textContent = '';
  for (i = 0; i < (PERF ? 8 : 16); i++) {
    x = -10 + i * (1640 / 16) + Math.random() * 40;
    y = 803 + Math.sin(i * 1.3) * 3;
    s = 0.7 + Math.random() * 0.6;
    var tw2 = svgEl('g', {
      transform: 'translate(' + x.toFixed(0) + ' ' + y.toFixed(0) + ') scale(' + s.toFixed(2) + ')'
    });
    var tf = svgEl('path', {
      d: 'M0 0c-3-8-2-16 1-22M0 0c1-8 3-14 8-18M0 0c-1-8-6-12-10-14M0 0c2-6 6-9 11-10',
      stroke: '#4f7a2f',
      'stroke-width': '1.6',
      fill: 'none',
      'stroke-linecap': 'round'
    });
    if (!RM) {
      tf.setAttribute('class', 'tuft');
      tf.style.setProperty('--a1', '-6deg');
      tf.style.setProperty('--a2', '6deg');
      tf.style.animationDelay = (-(x / 1600) * 2.6).toFixed(2) + 's';
    }
    tw2.appendChild(tf);
    g.appendChild(tw2);
  }
  /* roots under the soil line */
  g = $('#roots');
  g.textContent = '';
  for (i = 0; i < (PERF ? 8 : 16); i++) {
    x = -20 + i * (1640 / (PERF ? 8 : 16)) + Math.random() * 30;
    var r = svgEl('path', {
      d:
        'M' +
        x.toFixed(0) +
        ' 812c-3 12 2 18-1 30M' +
        x.toFixed(0) +
        ' 816c5 6 7 13 6 22M' +
        x.toFixed(0) +
        ' 816c-6 7-8 14-7 24',
      fill: 'none',
      stroke: '#8a5a33',
      'stroke-width': '1.1',
      'stroke-linecap': 'round',
      opacity: '.3'
    });
    if (!RM) {
      r.setAttribute('class', 'root');
      r.style.animationDelay = 1 + i * 0.12 + 's';
    }
    g.appendChild(r);
  }
  g = $('#clods');
  g.textContent = '';
  for (i = 0; i < (PERF ? 10 : 24); i++) {
    x = Math.random() * 1640 - 20;
    y = 810 + Math.random() * 82;
    g.appendChild(
      svgEl('ellipse', {
        cx: x.toFixed(0),
        cy: y.toFixed(0),
        rx: (3 + Math.random() * 7).toFixed(1),
        ry: (2 + Math.random() * 4).toFixed(1),
        fill: Math.random() > 0.5 ? '#6b4326' : '#3a2417',
        opacity: (0.3 + Math.random() * 0.35).toFixed(2)
      })
    );
  }
  /* birds: one V-formation flock + two loners */
  g = $('#lBirds');
  g.textContent = '';
  if (!RM) {
    flock(g, 260, 300, 1, PERF ? 3 : 5, PERF ? 110 : 74, -20);
    if (!PERF) {
      flock(g, 900, 190, 0.7, 1, 96, -50);
      flock(g, 120, 420, 0.85, 1, 120, -30);
    }
  }
  /* fireflies */
  g = $('#lBugs');
  g.textContent = '';
  if (!PERF) {
    for (i = 0; i < 7; i++) {
      var bw = svgEl('g', {
        transform:
          'translate(' +
          (Math.random() * 1600).toFixed(0) +
          ' ' +
          (740 + Math.random() * 120).toFixed(0) +
          ')'
      });
      var bu = svgEl('g', {});
      bw.appendChild(bu);
      bu.setAttribute('class', 'bug');
      bu.style.animationDuration = (4 + Math.random() * 5).toFixed(1) + 's';
      bu.style.animationDelay = -Math.random() * 6 + 's';
      var gl = svgEl('circle', { r: '1.8', fill: '#ffe6b8' });
      gl.style.animationDelay = (-Math.random() * 2.2).toFixed(2) + 's';
      bu.appendChild(gl);
      g.appendChild(bw);
    }
  }
  /* tumbling leaves */
  g = $('#lLeaves');
  g.textContent = '';
  if (!PERF && !RM) {
    for (i = 0; i < 9; i++) {
      var lw = svgEl('g', {
        transform:
          'translate(' +
          (Math.random() * 1600).toFixed(0) +
          ' ' +
          (560 + Math.random() * 180).toFixed(0) +
          ')'
      });
      var lf = svgEl('path', { d: 'M0 0c5-3 7-9 4-14-5 3-7 9-4 14Z', fill: i % 2 ? '#c2853a' : '#9cb155' });
      lw.appendChild(lf);
      lf.setAttribute('class', 'leafx');
      lf.style.setProperty('--fx', (40 + Math.random() * 140).toFixed(0) + 'px');
      lf.style.animationDuration = (9 + Math.random() * 9).toFixed(1) + 's';
      lf.style.animationDelay = -Math.random() * 12 + 's';
      g.appendChild(lw);
    }
  }
  /* dust puffs where the hoe strikes */
  g = $('#lDust');
  g.textContent = '';
  if (!RM) {
    for (i = 0; i < (PERF ? 3 : 7); i++) {
      var d = svgEl('circle', {
        cx: (722 + Math.random() * 16).toFixed(0),
        cy: (804 + Math.random() * 4).toFixed(0),
        r: (2 + Math.random() * 3.5).toFixed(1),
        fill: '#c9a373',
        opacity: '0'
      });
      d.setAttribute('class', 'dust');
      d.style.setProperty('--dx2', -14 - Math.random() * 36 + 'px');
      d.style.animationDelay = (Math.random() * 0.16).toFixed(2) + 's';
      g.appendChild(d);
    }
  }
}
function flock(g, cx, cy, s, n, dur, delay) {
  var grp = svgEl('g', {});
  grp.setAttribute('class', 'bird-grp');
  grp.style.animationDuration = dur + 's';
  grp.style.animationDelay = delay + 's';
  var offs = [
    [0, 0],
    [-30, 15],
    [30, 15],
    [-60, 30],
    [60, 30]
  ];
  for (var i = 0; i < n; i++) {
    var o = offs[i];
    var w = svgEl('g', {
      transform:
        'translate(' +
        (cx + o[0] * s).toFixed(0) +
        ' ' +
        (cy + o[1] * s).toFixed(0) +
        ') scale(' +
        s.toFixed(2) +
        ')'
    });
    var bb = svgEl('g', {});
    bb.setAttribute('class', 'bob-b');
    bb.style.animationDelay = -i * 0.23 + 's';
    var wl = svgEl('g', {});
    wl.setAttribute('class', 'wl');
    wl.style.animationDelay = -i * 0.09 + 's';
    wl.appendChild(
      svgEl('path', {
        d: 'M0 0c-5-5-9-6-15-3',
        fill: 'none',
        stroke: '#221d36',
        'stroke-width': '1.9',
        'stroke-linecap': 'round'
      })
    );
    var wr = svgEl('g', {});
    wr.setAttribute('class', 'wr');
    wr.style.animationDelay = -i * 0.09 + 's';
    wr.appendChild(
      svgEl('path', {
        d: 'M0 0c5-5 9-6 15-3',
        fill: 'none',
        stroke: '#221d36',
        'stroke-width': '1.9',
        'stroke-linecap': 'round'
      })
    );
    bb.appendChild(wl);
    bb.appendChild(wr);
    bb.appendChild(
      svgEl('path', { d: 'M-2.4 0h4.8', stroke: '#221d36', 'stroke-width': '2.4', 'stroke-linecap': 'round' })
    );
    w.appendChild(bb);
    grp.appendChild(w);
  }
  g.appendChild(grp);
}
