/* Kisan Bot face rig
   A human-style face drawn on the visor: eyes with iris, pupil and lids, brows,
   lips with teeth and tongue, blush and tears. Every expression is a set of
   numbers; the face moves between them on springs, so moods melt into each other.
   It also blinks, glances around, breathes life into pauses and moves its lips
   when it speaks. Mood names are read from the svg's data-emo attribute. */
(function (w, d) {
  'use strict';
  if (w.BHFace) return;
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }
  function f1(v) {
    return Math.round(v * 10) / 10;
  }

  /* ti/to  upper lid height at the inner / outer side      lo  lower lid (minus = cheeks push it up)
     by/bi/bo  brow height, inner end, outer end   ba  brow arch
     mw  half mouth width   mc  corners (minus = up)   mu  middle of the lips   mo  how far the mouth opens   ms  one-sided smile
     ir iris size  pu pupil size  gx/gy resting gaze  bl blush  hr/hy head roll and drop */
  var BASE = {
    ti: 15.5,
    to: 15,
    lo: 13,
    by: 0,
    bi: 0,
    bo: 2.2,
    ba: -5,
    mw: 11,
    mc: -2.4,
    mu: 3.4,
    mo: 0,
    ms: 0,
    ir: 1,
    pu: 1,
    gx: 0,
    gy: 0,
    bl: 0.28,
    hr: 0,
    hy: 0,
    wink: 0
  };
  var M = {
    idle: {},
    medium: { mc: -0.5, mu: 1, mw: 10 },
    listen: { by: -2, bi: -1, ti: 16.5, to: 16, mw: 10, mc: -2, mu: 3, hr: 5, pu: 1.1 },
    watch: { by: -4.5, ti: 18, to: 17.5, lo: 14.5, mw: 6, mc: 0.5, mu: 0, mo: 3.6, pu: 1.12, hr: 3 },
    curious: {
      by: -3,
      bi: -2,
      ti: 17,
      to: 16,
      mw: 7,
      mc: 0,
      mu: 0.6,
      mo: 1.6,
      ms: 2.4,
      pu: 1.18,
      hr: -9,
      asym: 1
    },
    happy: {
      ti: 13,
      to: 11.5,
      lo: 3.5,
      by: -4,
      bi: -1,
      bo: 1.2,
      ba: -6.5,
      mw: 15.5,
      mc: -5,
      mu: 1.6,
      mo: 10.5,
      bl: 0.75,
      pu: 1.12
    },
    wel: {
      ti: 9.5,
      to: 8,
      lo: -5.4,
      by: -5,
      bi: -1,
      bo: 1,
      ba: -7,
      mw: 16.5,
      mc: -5.5,
      mu: 1.4,
      mo: 12,
      bl: 0.85,
      hy: -3
    },
    strong: {
      ti: 11.5,
      to: 10,
      lo: 4.6,
      by: -1,
      bi: 3.4,
      bo: -1.6,
      ba: -3.4,
      mw: 14,
      mc: -4.6,
      mu: 3.2,
      mo: 3.4,
      ms: 1.4,
      bl: 0.5,
      hy: -4
    },
    laugh: {
      ti: 8.5,
      to: 7,
      lo: -5.8,
      by: -6,
      bi: -2,
      bo: 1.6,
      ba: -7.5,
      mw: 17,
      mc: -6,
      mu: 0.6,
      mo: 16,
      bl: 1,
      hr: -6,
      hy: -4,
      tear: 1
    },
    love: {
      ti: 15.5,
      to: 14,
      lo: 7.5,
      by: -5,
      bi: -4,
      bo: 2,
      ba: -5.5,
      mw: 12,
      mc: -5.4,
      mu: 4.6,
      mo: 1.2,
      bl: 1.15,
      hr: 6,
      sym: 'heart'
    },
    shy: {
      ti: 10.5,
      to: 9.5,
      lo: 8,
      by: -1.5,
      bi: -4.6,
      bo: 2.6,
      ba: -3,
      mw: 7,
      mc: -3.4,
      mu: 2.4,
      ms: 1.6,
      bl: 1.4,
      gx: 6.5,
      gy: 5.5,
      hr: 9,
      hy: 3,
      pu: 1.15
    },
    wink: {
      ti: 14.5,
      to: 13.5,
      lo: 9,
      by: -3.5,
      bi: 0,
      ba: -6,
      mw: 13.5,
      mc: -5,
      mu: 4.6,
      ms: 2.8,
      mo: 2.2,
      bl: 0.6,
      hr: -7,
      wink: 1
    },
    smirk: {
      ti: 11,
      to: 11,
      lo: 9.5,
      by: -1,
      bi: 1.6,
      ba: -4,
      mw: 10.5,
      mc: -1,
      mu: 2.2,
      ms: 4.2,
      bl: 0.35,
      gx: 3,
      hr: -4,
      asym: 1
    },
    proud: {
      ti: 7.5,
      to: 7,
      lo: 5,
      by: -5.4,
      bi: 0,
      bo: 1,
      ba: -5.6,
      mw: 12,
      mc: -4,
      mu: 4,
      bl: 0.5,
      hr: 0,
      hy: -6
    },
    talk: { by: -1.8, ti: 15, to: 14.5, lo: 11, mw: 12, mc: -2.6, mu: 1.8, bl: 0.4 },
    think: {
      ti: 14,
      to: 14.5,
      lo: 11.5,
      by: -1.5,
      bi: 1,
      mw: 6.5,
      mc: 0.4,
      mu: -1.2,
      ms: 1.8,
      gx: 5.5,
      gy: -7,
      hr: 7,
      asym: 1,
      pu: 0.92
    },
    wow: {
      ti: 19,
      to: 19,
      lo: 16.5,
      by: -9,
      bi: -1,
      bo: 1.6,
      ba: -7,
      mw: 7.4,
      mc: 1.4,
      mu: -3.4,
      mo: 14,
      ir: 0.86,
      pu: 0.8,
      bl: 0.4,
      hy: -3
    },
    scared: {
      ti: 18.5,
      to: 16.5,
      lo: 15.5,
      by: -7,
      bi: -6,
      bo: 4,
      ba: -2,
      mw: 12.5,
      mc: 3.6,
      mu: -1.6,
      mo: 5.6,
      ir: 0.74,
      pu: 0.62,
      bl: 0.05,
      hy: 3,
      shake: 1,
      teeth: 1
    },
    weak: {
      ti: 13.5,
      to: 11,
      lo: 11.5,
      by: -3,
      bi: -5.4,
      bo: 3.6,
      ba: -2,
      mw: 9,
      mc: 2.4,
      mu: -1,
      mo: 0.6,
      ms: -1,
      bl: 0.2,
      hr: 4,
      wob: 1
    },
    sad: {
      ti: 13,
      to: 9.5,
      lo: 11,
      by: -3,
      bi: -7,
      bo: 4.4,
      ba: -1,
      mw: 9.5,
      mc: 3.8,
      mu: -2.6,
      gy: 4.5,
      bl: 0.15,
      hr: 6,
      hy: 4,
      pu: 1.15,
      wet: 1
    },
    cry: {
      ti: 9,
      to: 6,
      lo: 8,
      by: -3,
      bi: -8.4,
      bo: 5,
      ba: 0,
      mw: 12,
      mc: 4.6,
      mu: -3.4,
      mo: 7,
      bl: 0.6,
      hr: 4,
      hy: 4,
      tear: 2
    },
    angry: {
      ti: 7.5,
      to: 13.5,
      lo: 10.5,
      by: 3,
      bi: 6.4,
      bo: -4.4,
      ba: -1,
      mw: 10,
      mc: 3.6,
      mu: -1.8,
      bl: 0.75,
      pu: 0.82,
      hr: -3,
      hy: 2,
      steam: 1
    },
    pout: {
      ti: 11,
      to: 12.5,
      lo: 11,
      by: 1.4,
      bi: 3.6,
      bo: -1,
      ba: -2,
      mw: 5.4,
      mc: 1.6,
      mu: -2.8,
      bl: 0.85,
      gx: -5,
      gy: 1,
      hr: 8
    },
    dizzy: {
      ti: 15,
      to: 15,
      lo: 13,
      by: -4,
      bi: -3,
      bo: 3,
      ba: -4,
      mw: 9.5,
      mc: 0.6,
      mu: 0.6,
      mo: 5,
      bl: 0.6,
      sym: 'spiral',
      wob: 1,
      sway: 1
    },
    relief: {
      ti: 3,
      to: 2.4,
      lo: 2.4,
      by: -5,
      bi: -4.6,
      bo: 2.6,
      ba: -4,
      mw: 6,
      mc: -0.6,
      mu: 0,
      mo: 5,
      bl: 0.5,
      hy: 3
    },
    yawn: {
      ti: 3.4,
      to: 2.2,
      lo: 3,
      by: -6.4,
      bi: -4,
      bo: 2.6,
      ba: -5,
      mw: 8.4,
      mc: 2,
      mu: -5,
      mo: 19,
      bl: 0.4,
      hr: -5,
      hy: -4,
      tear: 0.6
    },
    sleep: {
      ti: -1.2,
      to: -1.2,
      lo: 3.4,
      by: 0.6,
      bi: -1.6,
      bo: 2.4,
      ba: -3.4,
      mw: 5,
      mc: 0.4,
      mu: 0.6,
      mo: 3.2,
      bl: 0.45,
      hr: 11,
      hy: 6
    },
    star: {
      ti: 18,
      to: 17,
      lo: 12,
      by: -7,
      bi: -2,
      ba: -7,
      mw: 15,
      mc: -5,
      mu: 1,
      mo: 11,
      bl: 0.8,
      sym: 'star',
      hy: -4
    },
    email: { by: -2, bi: 0.4, ti: 14, to: 14, lo: 11, mw: 9.4, mc: -1.4, mu: 1.8, gx: 5, hr: -6, asym: 1 },
    phone: { by: -3, ti: 16.5, to: 16, lo: 12.5, mw: 11.4, mc: -3.6, mu: 4, hr: 7 },
    password: { ti: -1, to: -1, lo: 2, by: -2, bi: -3.4, bo: 2.6, mw: 9, mc: -1, mu: 2, bl: 1, wob: 0.6 },
    peek: { ti: 13, to: 12, lo: 8, by: -5, bi: -1, ba: -6, mw: 10, mc: -4, mu: 4, ms: 2, bl: 1, wink: 1 },
    held: {
      ti: 18.5,
      to: 18,
      lo: 15,
      by: -8,
      bi: -3,
      bo: 2.4,
      ba: -6,
      mw: 9,
      mc: 0.6,
      mu: -2,
      mo: 11,
      ir: 0.88,
      pu: 0.84,
      bl: 0.5,
      gy: 6
    }
  };
  var KEYS = [
    'ti',
    'to',
    'lo',
    'by',
    'bi',
    'bo',
    'ba',
    'mw',
    'mc',
    'mu',
    'mo',
    'ms',
    'ir',
    'pu',
    'gx',
    'gy',
    'bl',
    'hr',
    'hy',
    'wink'
  ];
  /* brows lead, eyes follow, the mouth comes last: the way a real face changes */
  var STIFF = {
    by: 340,
    bi: 340,
    bo: 340,
    ba: 300,
    ti: 280,
    to: 280,
    lo: 240,
    mw: 190,
    mc: 190,
    mu: 190,
    mo: 230,
    ms: 170,
    ir: 200,
    pu: 90,
    gx: 420,
    gy: 420,
    bl: 30,
    hr: 90,
    hy: 90,
    wink: 420
  };
  var EX = [124, 176],
    EY = 141,
    HW = 19.5;

  /* -------------------------------------------------- drawing parts */
  function markup(p) {
    function eye(s, cx) {
      return (
        '<g class="ey ey-' +
        s +
        '"><clipPath id="' +
        p +
        'E' +
        s +
        '"><path class="ey-c"/></clipPath>' +
        '<g clip-path="url(#' +
        p +
        'E' +
        s +
        ')"><rect x="' +
        (cx - 24) +
        '" y="' +
        (EY - 26) +
        '" width="48" height="52" fill="url(#' +
        p +
        'Scl)"/>' +
        '<g class="ey-i"><circle cx="' +
        cx +
        '" cy="' +
        EY +
        '" r="12.4" fill="url(#' +
        p +
        'Iris)"/><circle cx="' +
        cx +
        '" cy="' +
        EY +
        '" r="11.8" stroke="#083b63" stroke-width="1.5"/>' +
        '<path d="M' +
        (cx - 8) +
        ' ' +
        (EY + 4.5) +
        ' a9 9 0 0 0 16 0" stroke="#c9fbff" stroke-width="2" stroke-linecap="round" opacity=".55"/>' +
        '<circle class="ey-p" cx="' +
        cx +
        '" cy="' +
        EY +
        '" r="5.9" fill="#04111f"/></g>' +
        '<path class="ey-h" d="M' +
        cx +
        ' ' +
        (EY - 5) +
        ' c-4 -8 -15 -5 -15 3 c0 7 9 11 15 16 c6 -5 15 -9 15 -16 c0 -8 -11 -11 -15 -3 Z" fill="#ff5f7e"/>' +
        '<path class="ey-s" d="M' +
        cx +
        ' ' +
        (EY - 14) +
        ' l4 8.8 9.6 1.1 -7.1 6.6 1.9 9.5 -8.4 -4.7 -8.4 4.7 1.9 -9.5 -7.1 -6.6 9.6 -1.1 Z" fill="#ffc46b" stroke="#ff9d5c" stroke-width="1.2" stroke-linejoin="round"/>' +
        '<path class="ey-z" d="M' +
        cx +
        ' ' +
        EY +
        ' m0 0 a2 2 0 0 1 4 0 a4 4 0 0 1 -8 0 a6 6 0 0 1 12 0 a8 8 0 0 1 -16 0 a10 10 0 0 1 20 0" stroke="#0b3a5e" stroke-width="2.6" stroke-linecap="round"/>' +
        '<g class="ey-l"><ellipse cx="' +
        (cx - 4.2) +
        '" cy="' +
        (EY - 5) +
        '" rx="3.6" ry="4.4" fill="#fff"/><circle cx="' +
        (cx + 4.4) +
        '" cy="' +
        (EY + 4) +
        '" r="1.9" fill="#fff" opacity=".9"/></g>' +
        '<path class="ey-w" d="M' +
        (cx - 20) +
        ' ' +
        (EY + 26) +
        ' v-12 q10 4 20 0 t20 0 v12 Z" fill="#9fe6ff" opacity=".85"/>' +
        '<path class="ey-d" stroke="#0a2a45" stroke-width="7" opacity=".34"/></g>' +
        '<path class="ey-b" stroke="#8df1ff" stroke-width="1.7" stroke-linecap="round" opacity=".6"/>' +
        '<path class="ey-t" stroke="#b8f7ff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></g>'
      );
    }
    return (
      '<g class="face">' +
      '<g class="fc-bl"><ellipse class="ck" cx="102" cy="165" rx="11" ry="6.5" fill="url(#' +
      p +
      'Blush)"/><ellipse class="ck" cx="198" cy="165" rx="11" ry="6.5" fill="url(#' +
      p +
      'Blush)"/></g>' +
      '<g filter="url(#' +
      p +
      'Glow)">' +
      eye('l', EX[0]) +
      eye('r', EX[1]) +
      '<path class="bw bw-l" stroke="#a6f5ff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path class="bw bw-r" stroke="#a6f5ff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M146.5 157.5 q3.5 2.6 7 0" stroke="#8df1ff" stroke-width="1.8" stroke-linecap="round" opacity=".42"/>' +
      '<clipPath id="' +
      p +
      'Mo"><path class="mo-c"/></clipPath><g clip-path="url(#' +
      p +
      'Mo)"><path class="mo-f" fill="#3b0d1e"/><ellipse class="mo-t" rx="9" ry="6.5" fill="#ff7088"/><path class="mo-w" stroke="#ffffff" stroke-width="10.5"/><path class="mo-g" stroke="#ffffff" stroke-width="5.4"/></g>' +
      '<path class="mo-o" stroke="#b8f7ff" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round"/></g>' +
      '<g class="tears" fill="#8fe0ff"><path class="tr tr-l" d="M108 153 c4 6 5 9 0 12 c-5 -3 -4 -6 0 -12 Z"/><path class="tr tr-r" d="M192 153 c4 6 5 9 0 12 c-5 -3 -4 -6 0 -12 Z"/></g>' +
      '</g>'
    );
  }
  function defs(p) {
    function st(l) {
      return l
        .map(function (q) {
          return (
            '<stop offset="' +
            q[0] +
            '" stop-color="' +
            q[1] +
            '"' +
            (q[2] != null ? ' stop-opacity="' + q[2] + '"' : '') +
            '/>'
          );
        })
        .join('');
    }
    return (
      '<linearGradient id="' +
      p +
      'Scl" x1="0" y1="0" x2="0" y2="1">' +
      st([
        [0, '#d2f3fb'],
        [0.45, '#ffffff'],
        [1, '#e2f8ff']
      ]) +
      '</linearGradient>' +
      '<radialGradient id="' +
      p +
      'Iris" cx=".5" cy=".62" r=".62">' +
      st([
        [0, '#a8fbff'],
        [0.4, '#39c9ee'],
        [0.78, '#1481bb'],
        [1, '#0a4c80']
      ]) +
      '</radialGradient>' +
      '<radialGradient id="' +
      p +
      'Blush">' +
      st([
        [0, '#ff7f93', 0.95],
        [0.6, '#ff7f93', 0.4],
        [1, '#ff7f93', 0]
      ]) +
      '</radialGradient>'
    );
  }

  /* -------------------------------------------------- the rig */
  function attach(svg) {
    function q(s) {
      return svg.querySelector(s);
    }
    var E = ['l', 'r'].map(function (s) {
      var g = q('.ey-' + s);
      return {
        c: g.querySelector('.ey-c'),
        t: g.querySelector('.ey-t'),
        b: g.querySelector('.ey-b'),
        d: g.querySelector('.ey-d'),
        i: g.querySelector('.ey-i'),
        p: g.querySelector('.ey-p'),
        l: g.querySelector('.ey-l'),
        h: g.querySelector('.ey-h'),
        s: g.querySelector('.ey-s'),
        z: g.querySelector('.ey-z'),
        w: g.querySelector('.ey-w')
      };
    });
    var BW = [q('.bw-l'), q('.bw-r')],
      mC = q('.mo-c'),
      mF = q('.mo-f'),
      mO = q('.mo-o'),
      mT = q('.mo-t'),
      mW = q('.mo-w'),
      mG = q('.mo-g'),
      ck = svg.querySelectorAll('.ck'),
      tr = [q('.tr-l'), q('.tr-r')],
      head = q('.head');
    if (!mO || !head) return null;
    var P = {},
      V = {},
      mood = '',
      cur = BASE,
      t = 0,
      blink = 0,
      nextBlink = rnd(1.4, 3),
      dbl = false,
      sac = { x: 0, y: 0, n: 0 },
      speak = 0,
      vis = null,
      visN = 0,
      sd = {},
      extra = {},
      was = {};
    KEYS.forEach(function (k) {
      P[k] = BASE[k];
      V[k] = 0;
    });
    function set(el, k, v) {
      var id = k + (el._f || (el._f = Math.random()));
      if (was[id] === v) return;
      was[id] = v;
      el.setAttribute(k, v);
    }
    function sty(el, k, v) {
      var id = 's' + k + (el._f || (el._f = Math.random()));
      if (was[id] === v) return;
      was[id] = v;
      el.style[k] = v;
    }
    function pose(name) {
      var m = M[name] || M.idle,
        o = {};
      for (var k in BASE) o[k] = m[k] == null ? BASE[k] : m[k];
      for (k in m) if (!(k in BASE)) o[k] = m[k];
      return o;
    }

    /* the shapes of a talking mouth */
    var VIS = [
      { mw: 11, mo: 11 },
      { mw: 15, mo: 6 },
      { mw: 7, mo: 10 },
      { mw: 10, mo: 0.6 },
      { mw: 13, mo: 8 },
      { mw: 9, mo: 4 },
      { mw: 12, mo: 2 }
    ];

    function draw() {
      var sym = cur.sym || '',
        wob = cur.wob ? Math.sin(t * 9) * 0.9 * cur.wob : 0,
        i;
      for (i = 0; i < 2; i++) {
        var e = E[i],
          cx = EX[i],
          s = i ? 1 : -1,
          as = cur.asym ? (i ? -1 : 1) : 0;
        var shut = blink;
        if (P.wink > 0.02 && i) shut = Math.max(shut, clamp(P.wink, 0, 1));
        var ti = P.ti + as * 1.6,
          to = P.to + as * 1.6,
          lo = P.lo;
        ti = ti * (1 - shut) + -1.6 * shut;
        to = to * (1 - shut) + -1.6 * shut;
        lo = lo * (1 - shut) + 3 * shut;
        /* inner and outer corners: the outer one sits a little higher, like a real eye */
        var xi = cx - s * HW,
          xo = cx + s * HW,
          yi = EY + 1.6,
          yo = EY - 0.6;
        var a = f1(xi) + ' ' + f1(yi),
          b = f1(xo) + ' ' + f1(yo);
        var top =
            'C' +
            f1(xi + s * 5) +
            ' ' +
            f1(EY - ti * 1.33) +
            ' ' +
            f1(xo - s * 5) +
            ' ' +
            f1(EY - to * 1.33) +
            ' ' +
            b,
          low =
            'C' +
            f1(xo - s * 6) +
            ' ' +
            f1(EY + lo * 1.33) +
            ' ' +
            f1(xi + s * 6) +
            ' ' +
            f1(EY + lo * 1.33) +
            ' ' +
            a;
        var gap = (ti + to) / 2 + lo,
          closed = gap < 2.4;
        set(e.c, 'd', closed ? 'M0 0' : 'M' + a + top + low + 'Z');
        set(e.d, 'd', closed ? 'M0 0' : 'M' + a + top);
        set(
          e.t,
          'd',
          'M' +
            a +
            (closed
              ? 'C' +
                f1(xi + s * 6) +
                ' ' +
                f1(EY - ((ti + to) / 2 - lo) * 0.66) +
                ' ' +
                f1(xo - s * 6) +
                ' ' +
                f1(EY - ((ti + to) / 2 - lo) * 0.66) +
                ' ' +
                b
              : top)
        );
        set(e.b, 'd', closed ? 'M0 0' : 'M' + b + low);
        var gx = clamp(P.gx + sac.x + (extra.x || 0), -9, 9),
          gy = clamp(P.gy + sac.y + (extra.y || 0), -8.5, 8.5),
          sh = cur.shake ? Math.sin(t * 60 + i) * 0.7 : 0;
        var plain = !sym;
        sty(e.i, 'display', plain ? '' : 'none');
        sty(e.l, 'display', sym === 'spiral' ? 'none' : '');
        sty(e.h, 'display', sym === 'heart' ? '' : 'none');
        sty(e.s, 'display', sym === 'star' ? '' : 'none');
        sty(e.z, 'display', sym === 'spiral' ? '' : 'none');
        if (plain) {
          set(
            e.i,
            'transform',
            'translate(' +
              f1(gx + sh + cx * (1 - P.ir)) +
              ' ' +
              f1(gy + EY * (1 - P.ir)) +
              ') scale(' +
              P.ir.toFixed(2) +
              ')'
          );
          set(e.p, 'r', f1(5.9 * P.pu));
        } else if (sym === 'spiral')
          set(e.z, 'transform', 'rotate(' + Math.round(t * 420 * (i ? -1 : 1)) + ' ' + cx + ' ' + EY + ')');
        else {
          var be = 0.84 + 0.12 * Math.sin(t * 7.5);
          set(
            sym === 'heart' ? e.h : e.s,
            'transform',
            'translate(' + f1(cx * (1 - be)) + ' ' + f1(EY * (1 - be)) + ') scale(' + be.toFixed(2) + ')'
          );
        }
        set(e.l, 'transform', 'translate(' + f1(gx * 0.72) + ' ' + f1(gy * 0.72) + ')');
        set(
          e.w,
          'transform',
          'translate(0 ' + f1(cur.wet || cur.tear > 1 ? -2 + Math.sin(t * 3) * 1.2 : 16) + ')'
        );
        /* brow */
        var y0 = 117 + P.by + as * -3.2 + shut * 1.2,
          bx0 = cx - s * 15,
          bx1 = cx + s * 16.5;
        set(
          BW[i],
          'd',
          'M' +
            f1(bx0) +
            ' ' +
            f1(y0 + P.bi) +
            'Q' +
            f1(cx + s * 3) +
            ' ' +
            f1(y0 + P.ba + (P.bi + P.bo) / 2) +
            ' ' +
            f1(bx1) +
            ' ' +
            f1(y0 + P.bo)
        );
      }
      /* mouth */
      var mw = P.mw,
        my = 172,
        op = Math.max(0, P.mo),
        xl = 150 - mw,
        xr = 150 + mw,
        yl = my + P.mc + Math.max(0, -P.ms) + wob,
        yr = my + P.mc - Math.max(0, P.ms) - wob;
      var cu = my + P.mu * 1.5,
        cl = my + P.mu * 1.5 + op * 1.9,
        up =
          'M' +
          f1(xl) +
          ' ' +
          f1(yl) +
          'C' +
          f1(xl + mw * 0.55) +
          ' ' +
          f1(cu) +
          ' ' +
          f1(xr - mw * 0.55) +
          ' ' +
          f1(cu) +
          ' ' +
          f1(xr) +
          ' ' +
          f1(yr);
      var dn =
          'C' +
          f1(xr - mw * 0.3) +
          ' ' +
          f1(cl) +
          ' ' +
          f1(xl + mw * 0.3) +
          ' ' +
          f1(cl) +
          ' ' +
          f1(xl) +
          ' ' +
          f1(yl) +
          'Z',
        open = op > 0.7;
      set(mO, 'd', open ? up + dn : up);
      set(mC, 'd', open ? up + dn : 'M0 0');
      set(mF, 'd', open ? up + dn : 'M0 0');
      set(mW, 'd', open && op > 2.5 ? up : 'M0 0');
      sty(mW, 'opacity', cur.teeth || op > 4 ? '1' : '.0');
      set(
        mG,
        'd',
        cur.teeth
          ? 'M' +
              f1(xl) +
              ' ' +
              f1(yl + 1) +
              'C' +
              f1(xl + mw * 0.3) +
              ' ' +
              f1(cl) +
              ' ' +
              f1(xr - mw * 0.3) +
              ' ' +
              f1(cl) +
              ' ' +
              f1(xr) +
              ' ' +
              f1(yr + 1)
          : 'M0 0'
      );
      set(mT, 'cx', f1(150));
      set(mT, 'cy', f1(my + P.mu * 1.1 + op * 1.24 + 3.5));
      set(mT, 'rx', f1(mw * 0.62));
      /* blush, tears, head */
      for (i = 0; i < ck.length; i++) sty(ck[i], 'opacity', String(f1(clamp(P.bl, 0, 1))));
      var tn = cur.tear || 0;
      for (i = 0; i < 2; i++) {
        if (!tn) {
          sty(tr[i], 'opacity', '0');
          continue;
        }
        var k = (t * (tn > 1 ? 1.1 : 0.62) + i * 0.47) % 1;
        sty(tr[i], 'opacity', String(f1(Math.sin(k * Math.PI))));
        set(tr[i], 'transform', 'translate(' + (i ? 1 : -1) * f1(k * 5) + ' ' + f1(-6 + k * 26) + ')');
      }
      var sw = cur.sway ? Math.sin(t * 4.2) * 9 : 0,
        sk = cur.shake ? Math.sin(t * 46) * 1.2 : 0,
        breathe = Math.sin(t * 1.7) * 0.8;
      sty(head, 'rotate', f1(P.hr + sw + (extra.hr || 0)) + 'deg');
      sty(head, 'translate', f1((extra.hx || 0) + sk) + 'px ' + f1(P.hy + breathe + (extra.hy || 0)) + 'px');
    }

    return {
      moods: M,
      /* gaze and head turn asked for by the pilot, in drawing units */
      look: function (x, y, hx, hy, hr) {
        extra.x = x;
        extra.y = y;
        extra.hx = hx || 0;
        extra.hy = hy || 0;
        extra.hr = hr || 0;
      },
      say: function (ms) {
        speak = ms / 1000;
        visN = 0;
      },
      hush: function () {
        speak = 0;
      },
      blink: function () {
        nextBlink = 0;
      },
      snap: function () {
        mood = svg.getAttribute('data-emo') || 'idle';
        cur = pose(mood);
        KEYS.forEach(function (k) {
          P[k] = cur[k];
          V[k] = 0;
        });
        blink = 0;
        sac.x = sac.y = 0;
        extra = {};
        draw();
      },
      step: function (dt) {
        t += dt;
        var m = svg.getAttribute('data-emo') || 'idle',
          k,
          i;
        if (m !== mood) {
          mood = m;
          cur = pose(m);
          if (Math.random() < 0.6 && nextBlink > 0.2) nextBlink = 0.02;
        } /* people blink when their mood shifts */
        var T = cur,
          talkNow = speak > 0 || mood === 'talk';
        if (speak > 0) speak -= dt;
        if (talkNow) {
          visN -= dt;
          if (visN <= 0) {
            vis = VIS[(Math.random() * VIS.length) | 0];
            visN = rnd(0.075, 0.15);
            if (Math.random() < 0.08) {
              vis = VIS[3];
              visN = 0.2;
            }
          }
        }
        for (i = 0; i < KEYS.length; i++) {
          k = KEYS[i];
          var g = T[k];
          if (talkNow && vis) {
            if (k === 'mo') g = vis.mo + T.mo * 0.15;
            else if (k === 'mw') g = vis.mw * 0.7 + T.mw * 0.3;
            else if (k === 'by') g = T.by + (vis.mo > 9 ? -1.6 : 0);
          }
          var st = STIFF[k] * (talkNow && (k === 'mo' || k === 'mw') ? 3.2 : 1);
          V[k] +=
            ((g - P[k]) * st -
              V[k] * 2 * Math.sqrt(st) * (k === 'by' || k === 'mc' || k === 'hr' ? 0.62 : 0.86)) *
            dt;
          P[k] += V[k] * dt;
        }
        /* blinking: quick down, a little slower up, now and then twice */
        nextBlink -= dt;
        if (nextBlink <= 0) {
          var ph = -nextBlink;
          blink = ph < 0.07 ? ph / 0.07 : ph < 0.1 ? 1 : ph < 0.22 ? 1 - (ph - 0.1) / 0.12 : 0;
          if (ph > 0.22) {
            blink = 0;
            nextBlink = !dbl && Math.random() < 0.2 ? 0.09 : rnd(1.7, 5.2);
            dbl = nextBlink < 0.1;
          }
        }
        /* tiny eye jumps while looking around */
        sac.n -= dt;
        if (sac.n <= 0) {
          sac.n = rnd(0.5, 2.1);
          var big = !extra.x && !extra.y && Math.random() < 0.4;
          sac.tx = rnd(-1, 1) * (big ? 6 : 1.1);
          sac.ty = rnd(-1, 1) * (big ? 3 : 0.8);
          if (big && Math.random() < 0.4) nextBlink = Math.min(nextBlink, 0.03);
        }
        sac.x += ((sac.tx || 0) - sac.x) * Math.min(1, dt * 26);
        sac.y += ((sac.ty || 0) - sac.y) * Math.min(1, dt * 26);
        draw();
      }
    };
  }
  w.BHFace = { markup: markup, defs: defs, attach: attach, moods: Object.keys(M) };
})(window, document);
