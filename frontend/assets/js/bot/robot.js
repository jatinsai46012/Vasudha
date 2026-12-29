/* VASUDHA Kisan Bot: flight + flame engine
   One engine for every page. The bot has no legs: it hovers on a rocket
   nozzle and two side pods, banks into turns, and flies laps of the page.

     var bot = BHBot.create({ size: fn, area: fn, back: 3, front: 26 });
     bot.hover(x, y | fn)      stay at a point (fn is re-read every frame)
     bot.flyTo(x, y, opt, cb)  curved flight to a point
     bot.lap(opt, cb)          one full lap around the page edge
     bot.loop(cb) bot.spin()   loop-the-loop, barrel spin
     bot.eight(cb)             figure eight around the current spot
     bot.beam(el, ms)          scan light from the face to an element
     bot.say(html, emo, ms)    speech bubble; the lips move with it
     bot.react(mood, ms)       a short expression, then back to the mood before
   The robot feels the cursor by itself: it looks and leans towards it, enjoys
   being stroked, and can be picked up, carried, shaken, dropped and thrown.
   Everything stops for prefers-reduced-motion and the app Motion switch. */
(function (w, d) {
  'use strict';
  if (w.BHBot) return;

  var TAU = Math.PI * 2;
  var mq = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function lerp(a, b, k) {
    return a + (b - a) * k;
  }
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }
  function ease(k) {
    return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  }
  function isStill() {
    return !!(mq.matches || (d.body && d.body.classList.contains('rm')));
  }
  function isLite() {
    return !!(
      (d.body && d.body.classList.contains('perf')) ||
      (navigator.hardwareConcurrency || 8) <= 2 ||
      (navigator.deviceMemory || 8) <= 2
    );
  }

  /* ---------------------------------------------------------- artwork
     White ceramic shell, glass visor with LED eyes, jointed arms with real
     fingers, a seed-core in the chest and the VASUDHA sprout as antenna.
     Each arm is shoulder > forearm > hand, so CSS can pose every joint. */
  var uid = 0;
  function art(cls, id) {
    var p = 'kb' + ++uid;
    function u(n) {
      return 'url(#' + p + n + ')';
    }
    function lg(n, x1, y1, x2, y2, st) {
      return (
        '<linearGradient id="' +
        p +
        n +
        '" x1="' +
        x1 +
        '" y1="' +
        y1 +
        '" x2="' +
        x2 +
        '" y2="' +
        y2 +
        '">' +
        stops(st) +
        '</linearGradient>'
      );
    }
    function rg(n, at, st) {
      return '<radialGradient id="' + p + n + '" ' + at + '>' + stops(st) + '</radialGradient>';
    }
    function stops(st) {
      return st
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
    var LN = '#66789a'; /* one thin seam colour everywhere */

    function finger(x, y, len, cls2) {
      return (
        '<g class="fg ' +
        cls2 +
        '" style="transform-origin:' +
        x +
        'px ' +
        y +
        'px">' +
        '<rect x="' +
        (x - 2.9) +
        '" y="' +
        (y - 1.5) +
        '" width="5.8" height="' +
        len * 0.6 +
        '" rx="2.7" fill="' +
        u('Shell') +
        '" stroke="' +
        LN +
        '" stroke-width=".9"/>' +
        '<rect x="' +
        (x - 2.7) +
        '" y="' +
        (y + len * 0.42) +
        '" width="5.4" height="' +
        len * 0.62 +
        '" rx="2.7" fill="#26344f" stroke="#1a2438" stroke-width=".7"/>' +
        '</g>'
      );
    }
    /* drawn once for the left side; the right side is a mirror image */
    function arm(side) {
      return (
        '<g class="armw armw-' +
        side +
        '"' +
        (side === 'r' ? ' transform="translate(300 0) scale(-1 1)"' : '') +
        '><g class="upper">' +
        '<path d="M88 231 L63 256" stroke="#22304b" stroke-width="12" stroke-linecap="round"/>' +
        '<path d="M82 226 C88 231 87 238 81 243 L69 254 C64 258 57 255 57 249 C57 246 58 244 60 242 L72 229 C75 225 79 224 82 226 Z" fill="' +
        u('Shell') +
        '" stroke="' +
        LN +
        '" stroke-width="1.3"/>' +
        '<path d="M76 230 L63 244" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".9"/>' +
        '<g class="fore">' +
        '<path d="M60 258 L49 286" stroke="#22304b" stroke-width="9" stroke-linecap="round"/>' +
        '<path d="M53 262 C57 258 66 259 67 265 C67 274 62 284 58 289 C54 292 44 290 43 285 C43 278 48 267 53 262 Z" fill="' +
        u('Shell') +
        '" stroke="' +
        LN +
        '" stroke-width="1.3"/>' +
        '<path d="M53 267 C49 273 47 279 47 284" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".9"/>' +
        '<path class="strip" d="M62 268 C61 274 58 281 55 285" fill="none" stroke="#ffb04d" stroke-width="2.2" stroke-linecap="round"/>' +
        '<g class="hand"><g transform="translate(49 288) scale(1.34) translate(-49 -288)"><g class="thumb" style="transform-origin:57px 296px"><path d="M56 295 C61 296 64 300 64.5 305" fill="none" stroke="' +
        LN +
        '" stroke-width="7.4" stroke-linecap="round"/><path d="M56 295 C61 296 64 300 64.5 305" fill="none" stroke="#e6ecf6" stroke-width="5.6" stroke-linecap="round"/><path d="M64 302.5 L64.5 305.5" stroke="#26344f" stroke-width="5.2" stroke-linecap="round"/></g>' +
        finger(42.6, 303, 14.5, 'f1') +
        finger(49.2, 304.5, 16, 'f2') +
        finger(55.8, 303, 14, 'f3') +
        '<path d="M40 291 H58 C60.5 291 61 294 60.5 297 L59 304.5 C58.5 307 40.5 307 39.5 304.5 L37.8 297 C37.4 294 38 291 40 291 Z" fill="' +
        u('Shell') +
        '" stroke="' +
        LN +
        '" stroke-width="1.2"/>' +
        '<circle cx="49.2" cy="298.5" r="3.5" fill="#26344f"/><circle class="palm" cx="49.2" cy="298.5" r="1.9" fill="#7fe9ff"/>' +
        '<rect x="39.5" y="285.5" width="19" height="6.5" rx="3" fill="#26344f"/><path d="M43 288.7 h12" stroke="#ffb04d" stroke-width="1.3" stroke-linecap="round"/></g></g>' +
        '</g>' +
        '<circle cx="61.5" cy="257" r="7.6" fill="' +
        u('Metal') +
        '" stroke="#1a2438" stroke-width="1"/><circle cx="61.5" cy="257" r="3" fill="#ffb04d"/>' +
        '</g>' +
        '<circle cx="89" cy="230" r="13" fill="' +
        u('Shell') +
        '" stroke="' +
        LN +
        '" stroke-width="1.3"/><circle cx="87" cy="230" r="6.8" fill="' +
        u('Metal') +
        '"/><circle class="joint" cx="87" cy="230" r="2.6" fill="#7fe9ff"/>' +
        '</g>'
      );
    }
    function pod(side) {
      return (
        '<g class="pod pod-' +
        side +
        '"><g' +
        (side === 'r' ? ' transform="translate(300 0) scale(-1 1)"' : '') +
        '>' +
        '<path d="M114 292 L100 296" stroke="#22304b" stroke-width="9" stroke-linecap="round"/>' +
        '<path d="M90 296 C78 304 68 318 66 336 C74 333 84 328 90 324 Z" fill="' +
        u('Shell') +
        '" stroke="' +
        LN +
        '" stroke-width="1.3" stroke-linejoin="round"/>' +
        '<path d="M70.5 323 C68 328 66.5 332 66 336 C70 334.5 74 332.7 78 330.7 Z" fill="#ff8a3d"/>' +
        '<path d="M97 280 C105 280 109 286 109 294 V318 H85 V294 C85 286 89 280 97 280 Z" fill="' +
        u('Shell') +
        '" stroke="' +
        LN +
        '" stroke-width="1.3"/>' +
        '<path d="M90.5 291 V311" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/>' +
        '<rect class="pod-led" x="94" y="300" width="11" height="3.6" rx="1.8" fill="#ffb04d"/>' +
        '<path d="M87 318 H107 L111 333 H83 Z" fill="' +
        u('Noz') +
        '" stroke="#131f35" stroke-width="1.2" stroke-linejoin="round"/>' +
        '<ellipse class="noz-hot" cx="97" cy="333" rx="13" ry="3.4" fill="' +
        u('Hot') +
        '"/></g></g>'
      );
    }
    var svg =
      '<svg class="kbot ' +
      (cls || '') +
      '"' +
      (id ? ' id="' + id + '"' : '') +
      ' data-emo="idle" viewBox="0 0 300 360" fill="none" role="img" aria-label="Kisan Bot, a flying farm robot with rocket flames"><defs>' +
      lg('Shell', 0.2, 0, 0.75, 1, [
        [0, '#ffffff'],
        [0.42, '#eef2f9'],
        [0.74, '#c6d0e2'],
        [1, '#93a3bf']
      ]) +
      rg('Head', 'cx=".36" cy=".2" r=".95"', [
        [0, '#ffffff'],
        [0.4, '#f1f4fa'],
        [0.72, '#c9d3e4'],
        [1, '#8394b2']
      ]) +
      lg('Metal', 0, 0, 1, 1, [
        [0, '#8ea2c4'],
        [0.45, '#3a4b6b'],
        [1, '#18233a']
      ]) +
      lg('Glass', 0.2, 0, 0.7, 1, [
        [0, '#1b3152'],
        [0.4, '#0a1628'],
        [1, '#050c18']
      ]) +
      lg('Eye', 0, 0, 0, 1, [
        [0, '#e6fdff'],
        [0.45, '#8df1ff'],
        [1, '#35c6f4']
      ]) +
      rg('Bud', 'cx=".4" cy=".35" r=".75"', [
        [0, '#fff2cf'],
        [0.5, '#ffb04d'],
        [1, '#ff6f2e']
      ]) +
      lg('Leaf', 0, 0, 1, 1, [
        [0, '#c4e38c'],
        [0.55, '#7fb04a'],
        [1, '#3f7a34']
      ]) +
      rg('Core', 'cx=".5" cy=".5" r=".5"', [
        [0, '#fffbe6'],
        [0.35, '#ffd27a'],
        [0.75, '#ff8a3d'],
        [1, '#a33a14']
      ]) +
      rg('Fall', 'cx=".5" cy=".5" r=".5"', [
        [0, '#0a1428', 0.6],
        [1, '#0a1428', 0]
      ]) +
      lg('Under', 0, 0, 0, 1, [
        [0, '#ff8a3d', 0],
        [1, '#ff8a3d', 0.95]
      ]) +
      lg('Noz', 0, 0, 1, 0, [
        [0, '#131f35'],
        [0.28, '#7188ab'],
        [0.5, '#33465f'],
        [0.8, '#4d6285'],
        [1, '#101a2d']
      ]) +
      rg('Aqua', '', [
        [0, '#2f9fd4', 0.55],
        [0.55, '#1f7fb0', 0.28],
        [1, '#1f7fb0', 0]
      ]) +
      rg('Sun', '', [
        [0, '#ffd27a', 0.85],
        [0.45, '#ffb04d', 0.35],
        [1, '#ffb04d', 0]
      ]) +
      rg('Hot', '', [
        [0, '#ffffff'],
        [0.35, '#fff0b8'],
        [0.7, '#ffb04d'],
        [1, '#ff6a2b']
      ]) +
      w.BHFace.defs(p) +
      '<clipPath id="' +
      p +
      'Vis"><path d="M150 95 C194 95 213 109 213 143 C213 179 194 195 150 195 C106 195 87 179 87 143 C87 109 106 95 150 95 Z"/></clipPath>' +
      '<filter id="' +
      p +
      'Glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '</defs><g class="bob">' +
      '<path class="ring-b" d="M42 268 A108 21 0 0 1 258 268" stroke="#7fe9ff" stroke-width="2" stroke-linecap="round"/>' +
      '<g class="hull"><g class="still-flame"><path d="M122 346 Q112 384 150 420 Q188 384 178 346 Z" fill="#ff7a3d" opacity=".8"/><path d="M132 346 Q126 376 150 400 Q174 376 168 346 Z" fill="#ffc46b"/><path d="M141 346 Q138 366 150 380 Q162 366 159 346 Z" fill="#fff6d8"/><path d="M87 333 Q85 352 97 364 Q109 352 107 333 Z M193 333 Q191 352 203 364 Q215 352 213 333 Z" fill="#ff9d5c"/></g>' +
      pod('l') +
      pod('r') +
      '<path d="M116 294 H184 L176 322 H124 Z" fill="' +
      u('Metal') +
      '" stroke="#131f35" stroke-width="1.3"/>' +
      '<path d="M121 303 Q150 309 179 303 M123 311 Q150 317 177 311" stroke="#0f1a2e" stroke-width="2"/>' +
      '<path class="hull-line" d="M122 307 Q150 313 178 307" stroke="#ffb04d" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M122 320 H178 Q184 333 191 344 Q150 355 109 344 Q116 333 122 320 Z" fill="' +
      u('Noz') +
      '" stroke="#0f1a2e" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M119 328 Q150 334 181 328 M114 336.5 Q150 345 186 336.5" stroke="#9fb2d1" stroke-width="1.2" opacity=".55"/>' +
      '<ellipse class="noz-hot" cx="150" cy="346" rx="37" ry="7.2" fill="' +
      u('Hot') +
      '"/></g>' +
      /* neck and torso */
      '<path d="M134 200 H166 V218 H134 Z" fill="' +
      u('Metal') +
      '"/><path d="M134 206 h32 M134 211.5 h32" stroke="#0f1a2e" stroke-width="1.6"/>' +
      '<path class="torso" d="M103 213 C122 207 178 207 197 213 C209 217 213 230 210 246 C207 263 201 280 193 292 C188 300 172 303 150 303 C128 303 112 300 107 292 C99 280 93 263 90 246 C87 230 91 217 103 213 Z" fill="' +
      u('Shell') +
      '" stroke="' +
      LN +
      '" stroke-width="1.4"/>' +
      '<ellipse cx="150" cy="213" rx="46" ry="9" fill="' +
      u('Fall') +
      '"/>' +
      '<path d="M99 225 C97 236 99 250 104 264" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".95"/>' +
      '<g class="chest"><path d="M112 222 C132 231 168 231 188 222" stroke="' +
      LN +
      '" stroke-width="1.2"/><path d="M106 274 C126 284 174 284 194 274" stroke="' +
      LN +
      '" stroke-width="1.2"/>' +
      '<circle cx="150" cy="254" r="22" fill="#101b30" stroke="' +
      LN +
      '" stroke-width="1.4"/><circle class="core-ring" cx="150" cy="254" r="17.5" stroke="#7fe9ff" stroke-width="2.2" stroke-dasharray="9 4.75"/>' +
      '<circle class="core" cx="150" cy="254" r="12" fill="' +
      u('Core') +
      '"/><g class="sprout"><path d="M150 262 V252" stroke="#2f5d22" stroke-width="2" stroke-linecap="round"/><path d="M150 257 C144.5 256.5 142 253 142 248 C147.5 248.5 150 252 150 257 Z" fill="#3f7a34"/><path d="M150 255 C155.5 254.5 158.5 251 158.5 245.5 C152.5 246 150 250 150 255 Z" fill="#2f6a2c"/></g>' +
      '<g class="bars" fill="#7fe9ff"><rect x="181" y="247" width="3" height="7" rx="1.5"/><rect x="186" y="243" width="3" height="11" rx="1.5"/><rect x="191" y="239" width="3" height="15" rx="1.5"/></g>' +
      '</g>' +
      '<path class="under-glow" d="M92 256 C96 270 100 282 107 292 C112 300 128 303 150 303 C172 303 188 300 193 292 C200 282 204 270 208 256 C196 272 176 282 150 282 C124 282 104 272 92 256 Z" fill="' +
      u('Under') +
      '"/>' +
      arm('l') +
      arm('r') +
      /* head */
      '<g class="head">' +
      '<g class="tuft"><path d="M150 84 V60" stroke="#5c8f3d" stroke-width="4" stroke-linecap="round"/><g class="lf lf-l"><path d="M149 72 C135 71 126 61 125 46 C140 47 149 57 149 72 Z" fill="' +
      u('Leaf') +
      '" stroke="#3b6b2c" stroke-width="1"/><path d="M147 69 C141 63 135 57 130 51" stroke="#e4f5c4" stroke-width="1.2" opacity=".8"/></g><g class="lf lf-r"><path d="M151 68 C166 67 176 56 177 40 C161 41 151 52 151 68 Z" fill="' +
      u('Leaf') +
      '" stroke="#3b6b2c" stroke-width="1"/><path d="M153 65 C160 58 167 51 172 45" stroke="#e4f5c4" stroke-width="1.2" opacity=".8"/></g><circle class="bulb-halo" cx="150" cy="54" r="17" fill="' +
      u('Sun') +
      '"/><circle class="antenna-bulb" cx="150" cy="54" r="6.5" fill="' +
      u('Bud') +
      '"/></g>' +
      '<g class="earw earw-l"><g class="ear ear-l"><rect x="62" y="121" width="24" height="46" rx="12" fill="' +
      u('Metal') +
      '" stroke="#131f35" stroke-width="1.2"/><rect x="58" y="127" width="15" height="34" rx="7.5" fill="' +
      u('Shell') +
      '" stroke="' +
      LN +
      '" stroke-width="1.2"/><path class="ear-led" d="M65.5 136 V152" stroke="#ffb04d" stroke-width="3.4" stroke-linecap="round"/></g></g>' +
      '<g class="earw earw-r"><g class="ear ear-r"><rect x="214" y="121" width="24" height="46" rx="12" fill="' +
      u('Metal') +
      '" stroke="#131f35" stroke-width="1.2"/><rect x="227" y="127" width="15" height="34" rx="7.5" fill="' +
      u('Shell') +
      '" stroke="' +
      LN +
      '" stroke-width="1.2"/><path class="ear-led" d="M234.5 136 V152" stroke="#ffb04d" stroke-width="3.4" stroke-linecap="round"/></g></g>' +
      '<path class="skull" d="M150 79 C200 79 226 98 226 142 C226 184 202 207 150 207 C98 207 74 184 74 142 C74 98 100 79 150 79 Z" fill="' +
      u('Head') +
      '" stroke="' +
      LN +
      '" stroke-width="1.4"/>' +
      '<path d="M96 96 C108 87 128 84 146 84" stroke="#fff" stroke-width="4.6" stroke-linecap="round"/>' +
      '<path d="M137 80 C136 86 136 92 138 98 M163 80 C164 86 164 92 162 98" stroke="' +
      LN +
      '" stroke-width="1" opacity=".7"/>' +
      '<g class="visor"><path d="M150 91 C197 91 217 106 217 143 C217 182 197 199 150 199 C103 199 83 182 83 143 C83 106 103 91 150 91 Z" fill="' +
      u('Metal') +
      '"/><path d="M150 95 C194 95 213 109 213 143 C213 179 194 195 150 195 C106 195 87 179 87 143 C87 109 106 95 150 95 Z" fill="' +
      u('Glass') +
      '"/>' +
      '<g clip-path="' +
      u('Vis') +
      '">' +
      '<ellipse class="face-light" cx="150" cy="150" rx="70" ry="52" fill="' +
      u('Aqua') +
      '" opacity=".6"/>' +
      '<g class="led">' +
      w.BHFace.markup(p) +
      '</g>' +
      '<rect class="scan" x="86" y="95" width="128" height="5" fill="rgba(140,235,255,.4)"/>' +
      '<g class="covers"><path d="M82 90 H150 V200 H82 Z" fill="' +
      u('Shell') +
      '"/><path d="M150 90 H218 V200 H150 Z" fill="' +
      u('Shell') +
      '"/><path d="M150 98 V192" stroke="#26344f" stroke-width="2.4"/><path d="M94 128 H206 M94 162 H206" stroke="' +
      LN +
      '" stroke-width="1.2"/><path d="M118 145 h16 M166 145 h16" stroke="#35c6f4" stroke-width="4" stroke-linecap="round"/></g>' +
      '<path d="M97 114 C105 104 122 100 142 100 C126 104 108 112 99 130 C94 127 94 119 97 114 Z" fill="#fff" opacity=".14"/><path class="visor-shine" d="M92 192 L124 100 H140 L108 192 Z" fill="rgba(255,255,255,.14)"/>' +
      '</g><path d="M203 166 C196 182 178 190 156 191" stroke="#7fe9ff" stroke-width="1.6" stroke-linecap="round" opacity=".5"/></g>' +
      '<path class="sweat" d="M229 94 q8 12 0 19 q-8 -7 0 -19 Z" fill="#9fd8ff"/>' +
      '</g>' +
      '<path class="ring-f" d="M258 268 A108 21 0 0 1 42 268" stroke="#ffc46b" stroke-width="2.2" stroke-linecap="round"/>' +
      '<g class="sparks" fill="#ffe08a"><path d="M34 84 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4 Z"/><path d="M262 76 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 Z"/><path d="M104 34 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 Z"/><path d="M206 28 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 Z"/></g>' +
      '<g class="signal" stroke="#8ff3ff" stroke-width="2.6" stroke-linecap="round"><path d="M116 34 a46 46 0 0 0 0 42"/><path d="M184 34 a46 46 0 0 1 0 42"/></g>' +
      '<g class="holo holo-mail" stroke="#7fe9ff" stroke-width="2.6" stroke-linejoin="round"><rect x="254" y="184" width="36" height="25" rx="5"/><path d="M256 188 l16 12 l16 -12"/></g>' +
      '<g class="holo holo-phone" stroke="#7fe9ff" stroke-width="2.6" stroke-linecap="round"><rect x="262" y="172" width="22" height="36" rx="5"/><path d="M269 202 h8"/></g>' +
      '<g class="holo holo-note" stroke="#ffd98a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M262 94 v-24 l16 -5 v24"/><circle cx="257" cy="96" r="5.5" fill="#ffd98a" stroke="none"/><circle cx="273" cy="91" r="5.5" fill="#ffd98a" stroke="none"/></g>' +
      '<g class="holo holo-heart" fill="#ff8f9c"><path d="M262 118 c-5 -8 -16 -4 -16 4 c0 8 10 13 16 18 c6 -5 16 -10 16 -18 c0 -8 -11 -12 -16 -4 Z"/></g>' +
      '<g class="zzz" fill="#ffd98a" font-family="Arial, Helvetica, sans-serif" font-weight="700"><text x="222" y="84" font-size="15">z</text><text x="236" y="64" font-size="21">z</text><text x="252" y="40" font-size="28">Z</text></g>' +
      '</g></svg>';
    return svg;
  }

  /* ---------------------------------------------------------- sprites */
  function blob(r, g, b, core) {
    var c = d.createElement('canvas');
    c.width = c.height = 64;
    var x = c.getContext('2d'),
      gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',1)');
    gr.addColorStop(core || 0.28, 'rgba(' + r + ',' + g + ',' + b + ',.62)');
    gr.addColorStop(0.62, 'rgba(' + r + ',' + g + ',' + b + ',.16)');
    gr.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    return c;
  }
  var FIRE = null,
    BLUE = null,
    SMOKE = null,
    GLOW = null,
    GOLD = null;
  function sprites() {
    if (FIRE) return;
    var stops = [
      [0, 255, 252, 236],
      [0.14, 255, 238, 176],
      [0.32, 255, 198, 84],
      [0.56, 255, 128, 36],
      [0.8, 224, 66, 22],
      [1, 120, 28, 30]
    ];
    FIRE = [];
    for (var i = 0; i < 18; i++) {
      var t = i / 17,
        a = stops[0],
        b = stops[stops.length - 1];
      for (var j = 0; j < stops.length - 1; j++)
        if (t >= stops[j][0] && t <= stops[j + 1][0]) {
          a = stops[j];
          b = stops[j + 1];
          break;
        }
      var k = b[0] === a[0] ? 0 : (t - a[0]) / (b[0] - a[0]);
      FIRE.push(
        blob(
          Math.round(lerp(a[1], b[1], k)),
          Math.round(lerp(a[2], b[2], k)),
          Math.round(lerp(a[3], b[3], k))
        )
      );
    }
    BLUE = blob(120, 205, 255);
    SMOKE = blob(118, 122, 150, 0.4);
    GLOW = blob(255, 140, 50, 0.2);
    GOLD = blob(255, 214, 130);
  }

  /* --------------------------------------------------------- the pilot */
  function create(opt) {
    opt = opt || {};
    sprites();
    var layer = d.createElement('div');
    layer.className = 'kb-layer';
    layer.setAttribute('aria-hidden', 'true');
    var cv = d.createElement('canvas');
    cv.className = 'kb-fire';
    layer.appendChild(cv);
    var body = d.createElement('div');
    body.className = 'kb-body';
    layer.appendChild(body);
    var svg = opt.svg || null;
    if (svg) body.appendChild(svg);
    else {
      body.innerHTML = art(opt.cls, opt.id);
      svg = body.firstChild;
    }
    d.body.appendChild(layer);
    var bubble = null,
      bubIn = null;
    if (opt.bubble !== false) {
      bubble = d.createElement('div');
      bubble.className = 'kb-say';
      bubble.setAttribute('role', 'status');
      bubble.setAttribute('aria-live', 'polite');
      bubIn = d.createElement('span');
      bubble.appendChild(bubIn);
      d.body.appendChild(bubble);
    }
    var ctx = cv.getContext('2d'),
      lens = w.Pace.lens(cv);
    var rig = w.BHFace.attach(svg);
    var popEl = d.createElement('span');
    popEl.className = 'kb-pop';
    body.appendChild(popEl);
    var viewH = opt.viewH || 360;

    var S = {
      x: -300,
      y: -300,
      vx: 0,
      vy: 0,
      gx: -300,
      gy: -300,
      gvx: 0,
      gvy: 0,
      z: 1,
      gz: 1,
      roll: 0,
      vr: 0,
      rollSet: null,
      yaw: 0,
      pit: 0,
      spin: 0,
      spinV: 0,
      thrust: 0,
      boost: 0,
      w: 100,
      h: 120,
      t: 0,
      on: false,
      docked: false,
      plan: null,
      back: false,
      asleep: false,
      lookX: null,
      lookY: null,
      sq: 0,
      sqv: 0
    };
    var Q = isLite() ? 0.6 : 1,
      DPR = 1,
      vw = 0,
      vh = 0;
    var raf = 0,
      last = 0,
      slow = 0,
      frames = 0;
    var pool = [],
      dirty = null,
      trail = [],
      rings = [],
      beam = null;
    var jets = [
      { ox: 0, oy: 346, w: 58, r: 1, acc: 0 },
      { ox: -53, oy: 333, w: 20, r: 0.42, acc: 0 },
      { ox: 53, oy: 333, w: 20, r: 0.42, acc: 0 }
    ];

    function size() {
      vw = w.innerWidth || 360;
      vh = w.innerHeight || 640;
      S.w = opt.size ? opt.size() : clamp(vw * 0.105, 84, 146);
      S.h = (S.w * viewH) / 300;
      body.style.setProperty('--bw', S.w + 'px');
      body.style.width = S.w + 'px';
      body.style.height = S.h + 'px';
      DPR = Math.min(w.devicePixelRatio || 1, Q >= 1 ? 1.5 : 1);
      dirty = null;
    }
    function area() {
      if (opt.area) return opt.area(S);
      var p = S.w * 0.62;
      return { l: p, r: vw - p, t: 60 + S.h * 0.5, b: vh - S.h * 0.86 };
    }

    /* -------------------- plans: each one moves the goal point (gx, gy, gz) */
    function goal(x, y, dt) {
      if (dt > 0) {
        S.gvx = clamp((x - S.gx) / dt, -2600, 2600);
        S.gvy = clamp((y - S.gy) / dt, -2600, 2600);
      }
      S.gx = x;
      S.gy = y;
    }
    function setBack(on) {
      on = !!on && opt.back != null;
      if (S.back === on) return;
      S.back = on;
      layer.style.zIndex = on ? opt.back : opt.front || 26;
      layer.classList.toggle('back', on);
    }
    function setPlan(p) {
      var old = S.plan;
      S.plan = p;
      S.rollSet = null;
      S.docked = false;
      body.classList.remove('kb-tap');
      if (old && old.cancel) old.cancel();
      if (isStill() && p && p.snap) p.snap();
      kick();
    }
    function planHover(at, o) {
      o = o || {};
      var t0 = S.t,
        sx = S.x,
        sy = S.y,
        live = false;
      function pt() {
        return typeof at === 'function' ? at() : at;
      }
      return {
        name: 'hover',
        at: at,
        o: o,
        step: function (dt) {
          var p = pt(),
            k = Math.min(1, (S.t - t0) / 0.5),
            a = S.asleep ? 0.45 : 1;
          var bx = Math.sin(S.t * 1.05) * S.w * 0.075 * a,
            by = Math.sin(S.t * 2.1) * S.w * 0.06 * a;
          var gx = p.x + bx,
            gy = p.y + by;
          if (k < 1) {
            gx = lerp(sx, gx, ease(k));
            gy = lerp(sy, gy, ease(k));
          }
          goal(gx, gy, dt);
          S.gz = p.z || o.z || 1;
          if (!live && k >= 1 && Math.abs(S.x - p.x) + Math.abs(S.y - p.y) < S.w * 0.4) {
            live = true;
            S.docked = true;
            setBack(false);
            if (opt.canTap ? opt.canTap() : true) body.classList.add('kb-tap');
            if (o.cb) {
              var f = o.cb;
              o.cb = null;
              f();
            }
          }
        },
        snap: function () {
          var p = pt();
          S.x = S.gx = p.x;
          S.y = S.gy = p.y;
          S.z = S.gz = p.z || o.z || 1;
          setBack(false);
          S.docked = true;
          body.classList.add('kb-tap');
          if (o.cb) {
            var f = o.cb;
            o.cb = null;
            setTimeout(f, 30);
          }
        }
      };
    }
    function planTo(x, y, o, cb) {
      o = o || {};
      var at =
        typeof x === 'function'
          ? x
          : function () {
              return { x: x, y: y, z: o.z || 1 };
            };
      var p0 = { x: S.x, y: S.y, z: S.z },
        e = at(),
        dx = e.x - p0.x,
        dy = e.y - p0.y,
        dist = Math.sqrt(dx * dx + dy * dy);
      var dur = o.ms ? o.ms / 1000 : clamp(dist / (o.speed || 620), 0.55, 2.3),
        t0 = S.t;
      var bul = (o.arc == null ? 0.24 : o.arc) * dist * (dx * dy > 0 ? -1 : 1);
      if (dist > 220) S.boost = Math.max(S.boost, 0.8);
      return {
        name: 'to',
        at: at,
        o: o,
        cb: cb,
        step: function (dt) {
          var k = Math.min(1, (S.t - t0) / dur),
            q = ease(k),
            en = at();
          var nx = -(en.y - p0.y) / (dist || 1),
            ny = (en.x - p0.x) / (dist || 1),
            b = Math.sin(q * Math.PI) * bul;
          goal(lerp(p0.x, en.x, q) + nx * b, lerp(p0.y, en.y, q) + ny * b, dt);
          S.gz = lerp(p0.z, en.z || o.z || 1, q);
          if (o.back && k < 0.7) setBack(true);
          else setBack(false);
          if (k >= 1) {
            setPlan(planHover(at, { z: en.z || o.z || 1, cb: cb }));
          }
        },
        snap: function () {
          setPlan(planHover(at, { z: o.z || 1, cb: cb }));
        }
      };
    }
    /* a rounded lap that hugs the page edge; the far side is smaller and can pass behind the content */
    function planLap(o, cb) {
      o = o || {};
      var a = o.area || area(),
        n = 160,
        pts = [],
        len = 0,
        i;
      var cx = (a.l + a.r) / 2,
        cy = (a.t + a.b) / 2,
        A = Math.max(30, (a.r - a.l) / 2),
        B = Math.max(30, (a.b - a.t) / 2),
        e = 2 / (o.square || 2.7);
      for (i = 0; i <= n; i++) {
        var th = (i / n) * TAU,
          c = Math.cos(th),
          s = Math.sin(th);
        var px = cx + A * (c < 0 ? -1 : 1) * Math.pow(Math.abs(c), e),
          py = cy + B * (s < 0 ? -1 : 1) * Math.pow(Math.abs(s), e);
        if (i) len += Math.sqrt(Math.pow(px - pts[i - 1].x, 2) + Math.pow(py - pts[i - 1].y, 2));
        pts.push({ x: px, y: py, l: len, dep: 0.5 + 0.5 * s });
      }
      function at(l) {
        l = ((l % len) + len) % len;
        var lo = 0,
          hi = n;
        while (hi - lo > 1) {
          var m = (lo + hi) >> 1;
          if (pts[m].l <= l) lo = m;
          else hi = m;
        }
        var p = pts[lo],
          q = pts[hi],
          k = (l - p.l) / (q.l - p.l || 1);
        return { x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), dep: lerp(p.dep, q.dep, k) };
      }
      var best = 0,
        bd = 1e9;
      for (i = 0; i < n; i++) {
        var dd = Math.pow(pts[i].x - S.x, 2) + Math.pow(pts[i].y - S.y, 2);
        if (dd < bd) {
          bd = dd;
          best = i;
        }
      }
      var dir = o.dir || (Math.random() < 0.5 ? 1 : -1),
        laps = o.laps || 1,
        total = len * laps;
      var T = clamp(len / (o.speed || 560), 3.6, 9.5) * laps,
        t0 = S.t,
        l0 = pts[best].l,
        join = { x: S.x, y: S.y, z: S.z };
      S.boost = Math.max(S.boost, 1.2);
      if (!o.quiet) shock(S.x, S.y + S.h * 0.5, 0.7);
      return {
        name: 'lap',
        cb: cb,
        step: function (dt) {
          var k = Math.min(1, (S.t - t0) / T),
            ramp = 0.12,
            q;
          q =
            k < ramp
              ? (k * k) / (2 * ramp)
              : k > 1 - ramp
                ? 1 - ramp - Math.pow(1 - k, 2) / (2 * ramp)
                : k - ramp / 2;
          q /= 1 - ramp;
          var p = at(l0 + dir * total * q),
            j = Math.min(1, (S.t - t0) / 0.9),
            jj = ease(j);
          goal(lerp(join.x, p.x, jj), lerp(join.y, p.y, jj), dt);
          S.gz = lerp(join.z, lerp(o.far || 0.6, o.near || 1.14, p.dep), jj);
          setBack(jj > 0.9 && k < 0.97 && p.dep < 0.4);
          if (k >= 1) {
            setBack(false);
            if (cb) cb();
            if (S.plan === this) setPlan(planHover({ x: S.x, y: S.y }));
          }
        },
        snap: function () {
          if (cb) setTimeout(cb, 30);
        }
      };
    }
    function planLoop(cb) {
      var a = area(),
        R = clamp(S.w * 0.95, 60, 150),
        dir = S.x > (a.l + a.r) / 2 ? -1 : 1,
        t0 = S.t,
        T = 1.25;
      var cx = clamp(S.x, a.l + R * 0.5, a.r - R * 0.5),
        cy = clamp(S.y - R, a.t + R * 0.4, a.b),
        sx = S.x,
        sy = S.y;
      S.boost = Math.max(S.boost, 1.6);
      shock(S.x, S.y + S.h * 0.5, 0.9);
      return {
        name: 'loop',
        cb: cb,
        step: function (dt) {
          var k = Math.min(1, (S.t - t0) / T),
            th = ease(k) * TAU,
            j = Math.min(1, k * 5);
          goal(lerp(sx, cx + Math.sin(th) * R * dir, j), lerp(sy, cy + Math.cos(th) * R, j), dt);
          S.rollSet = -th * dir;
          if (k >= 1) {
            S.roll = S.roll % TAU;
            if (S.roll > Math.PI) S.roll -= TAU;
            if (S.roll < -Math.PI) S.roll += TAU;
            S.rollSet = null;
            if (cb) cb();
            if (S.plan === this) setPlan(planHover({ x: S.x, y: S.y }));
          }
        },
        snap: function () {
          if (cb) setTimeout(cb, 30);
        }
      };
    }
    function planEight(cb) {
      var a = area(),
        t0 = S.t,
        T = 3.2,
        rx = Math.min(S.w * 2.1, (a.r - a.l) / 2),
        ry = Math.min(S.w * 0.85, (a.b - a.t) / 2),
        sx = S.x,
        sy = S.y;
      var cx = clamp(S.x, a.l + rx, a.r - rx),
        cy = clamp(S.y, a.t + ry, a.b - ry);
      S.boost = Math.max(S.boost, 0.9);
      return {
        name: 'eight',
        cb: cb,
        step: function (dt) {
          var k = Math.min(1, (S.t - t0) / T),
            th = ease(k) * TAU,
            j = Math.min(1, k * 4);
          goal(lerp(sx, cx + Math.sin(th) * rx, j), lerp(sy, cy + Math.sin(th * 2) * ry, j), dt);
          S.gz = 1 + 0.14 * Math.cos(th * 2) - 0.14;
          if (k >= 1) {
            if (cb) cb();
            if (S.plan === this) setPlan(planHover({ x: S.x, y: S.y }));
          }
        },
        snap: function () {
          if (cb) setTimeout(cb, 30);
        }
      };
    }

    /* -------------------- particles */
    function part(kind, x, y, vx, vy, life, s) {
      var p;
      if (pool.length > 620) return null;
      p = {
        k: kind,
        x: x,
        y: y,
        vx: vx,
        vy: vy,
        a: 0,
        l: life,
        s: s,
        r: Math.random() * TAU,
        vr: rnd(-4, 4),
        c: Math.random()
      };
      pool.push(p);
      return p;
    }
    function shock(x, y, power) {
      if (isStill()) return;
      rings.push({ x: x, y: y, a: 0, l: 0.75, p: power || 1 });
      burst(x, y, Math.round(12 * (power || 1) * Q));
    }
    function burst(x, y, n, up) {
      if (isStill()) return;
      for (var i = 0; i < n; i++) {
        var a = rnd(0, TAU),
          v = rnd(60, 330);
        part(1, x, y, Math.cos(a) * v, Math.sin(a) * v - (up || 40), rnd(0.35, 0.95), rnd(1, 2.4));
      }
      kick();
    }
    function seeds(x, y, n) {
      if (isStill()) return;
      for (var i = 0; i < n; i++) {
        var a = rnd(0, TAU),
          v = rnd(40, 220);
        part(3, x, y, Math.cos(a) * v, Math.sin(a) * v - 90, rnd(1, 2.1), rnd(3, 6));
      }
      kick();
    }
    function emit(dt) {
      var k = (S.w / 300) * S.z,
        cr = Math.cos(S.roll),
        sr = Math.sin(S.roll),
        cy = Math.cos(S.spin);
      var speed = Math.sqrt(S.vx * S.vx + S.vy * S.vy),
        pw = S.thrust;
      for (var i = 0; i < jets.length; i++) {
        var j = jets[i],
          ox = j.ox * k * cy,
          oy = (j.oy - viewH / 2) * k;
        var x = S.x + ox * cr - oy * sr,
          y = S.y + ox * sr + oy * cr;
        if (j.x == null) {
          j.px = x;
          j.py = y;
        } else {
          j.px = j.x;
          j.py = j.y;
        }
        j.x = x;
        j.y = y;
        j.dx = -sr;
        j.dy = cr;
        j.ww = j.w * k;
        if (Math.abs(x - j.px) + Math.abs(y - j.py) > 260) {
          j.px = x;
          j.py = y;
        }
        j.acc += dt * 135 * j.r * Q * (0.75 + pw * 0.5);
        while (j.acc > 1) {
          j.acc -= 1;
          var q = Math.random(),
            sp = rnd(170, 330) * k * 2.4 * (0.65 + pw * 0.55),
            side = Math.random() - 0.5;
          part(
            0,
            lerp(j.px, x, q) + cr * side * j.ww * 0.62,
            lerp(j.py, y, q) + sr * side * j.ww * 0.62,
            j.dx * sp + S.vx * 0.3 - cr * side * 30 * k,
            j.dy * sp + S.vy * 0.3 - sr * side * 30 * k,
            rnd(0.2, 0.42) * (0.75 + pw * 0.3),
            j.ww * rnd(0.6, 1.05)
          );
        }
      }
      var m = jets[0];
      if (Math.random() < dt * (9 + pw * 16) * Q)
        part(
          1,
          m.x,
          m.y,
          m.dx * rnd(120, 330) + rnd(-70, 70) + S.vx * 0.4,
          m.dy * rnd(120, 330) + rnd(-40, 40) + S.vy * 0.4,
          rnd(0.35, 0.9),
          rnd(0.9, 2)
        );
      if (speed > 260 && Math.random() < dt * 16 * Q)
        part(
          3,
          m.x,
          m.y,
          S.vx * 0.12 + rnd(-40, 40),
          S.vy * 0.12 + rnd(-20, 50),
          rnd(1, 2),
          rnd(2.4, 5) * (0.6 + k)
        );
      if (!opt.light && S.boost > 0.5 && Math.random() < dt * 26 * Q)
        part(
          2,
          m.x + m.dx * m.ww,
          m.y + m.dy * m.ww,
          m.dx * 60 + rnd(-24, 24),
          m.dy * 60 + rnd(-24, 24),
          rnd(0.7, 1.3),
          m.ww * rnd(1, 1.7)
        );
      trail.push({ x: m.x, y: m.y, s: clamp((speed - 180) / 520, 0, 1) * (0.5 + S.z * 0.5), a: 0 });
      if (trail.length > 44) trail.shift();
    }
    function plume(j, L, W, tipx, tipy, stops) {
      var ax = -j.dy,
        ay = j.dx,
        x = j.x,
        y = j.y,
        mx = x + j.dx * L * 0.35,
        my = y + j.dy * L * 0.35;
      var g = ctx.createLinearGradient(x, y, tipx, tipy);
      for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x + ax * W * 0.5, y + ay * W * 0.5);
      ctx.bezierCurveTo(
        mx + ax * W * 0.82,
        my + ay * W * 0.82,
        lerp(mx, tipx, 0.62) + ax * W * 0.3,
        lerp(my, tipy, 0.62) + ay * W * 0.3,
        tipx,
        tipy
      );
      ctx.bezierCurveTo(
        lerp(mx, tipx, 0.62) - ax * W * 0.3,
        lerp(my, tipy, 0.62) - ay * W * 0.3,
        mx - ax * W * 0.82,
        my - ay * W * 0.82,
        x - ax * W * 0.5,
        y - ay * W * 0.5
      );
      ctx.closePath();
      ctx.fill();
    }
    function paint(dt) {
      var x0 = 1e9,
        y0 = 1e9,
        x1 = -1e9,
        y1 = -1e9,
        i,
        p,
        t,
        s;
      function grow(x, y, r) {
        if (x - r < x0) x0 = x - r;
        if (y - r < y0) y0 = y - r;
        if (x + r > x1) x1 = x + r;
        if (y + r > y1) y1 = y + r;
      }
      var add = opt.light ? 'source-over' : 'lighter',
        m = jets[0],
        box = dirty ? dirty.slice() : [S.x, S.y, S.x, S.y];
      if (m.x != null) {
        box[0] = Math.min(box[0], m.x - m.ww * 3);
        box[1] = Math.min(box[1], m.y - m.ww * 3);
        box[2] = Math.max(box[2], m.x + m.ww * 3);
        box[3] = Math.max(box[3], m.y + m.ww * 3);
      }
      lens.aim(box, vw, vh, DPR);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.setTransform(DPR, 0, 0, DPR, -lens.x * DPR, -lens.y * DPR);
      /* smoke */
      ctx.globalCompositeOperation = 'source-over';
      for (i = 0; i < pool.length; i++) {
        p = pool[i];
        if (p.k !== 2) continue;
        t = p.a / p.l;
        s = p.s * (0.7 + t * 2.2);
        ctx.globalAlpha = 0.1 * Math.sin(Math.PI * Math.min(1, t + 0.12));
        ctx.drawImage(SMOKE, p.x - s, p.y - s, s * 2, s * 2);
        grow(p.x, p.y, s);
      }
      ctx.globalCompositeOperation = add;
      /* light ribbon behind fast flight */
      if (trail.length > 3) {
        ctx.lineCap = 'butt';
        for (i = 2; i < trail.length; i++) {
          p = trail[i];
          var o = trail[i - 1],
            f = i / trail.length;
          if (p.s < 0.03) continue;
          ctx.globalAlpha = f * f * p.s * 0.34;
          ctx.strokeStyle = f > 0.72 ? '#ffc46b' : f > 0.4 ? '#ff9d5c' : '#8fb056';
          ctx.lineWidth = Math.max(0.6, f * f * S.w * 0.13 * p.s);
          ctx.beginPath();
          ctx.moveTo(o.x, o.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          grow(p.x, p.y, 14);
          grow(o.x, o.y, 14);
        }
      }
      if (m.x != null && S.on) {
        /* warm light around the nozzle */
        s = m.ww * (2.6 + S.thrust * 1.1);
        ctx.globalAlpha = (opt.light ? 0.2 : 0.3) * (0.85 + Math.random() * 0.15);
        ctx.drawImage(GLOW, m.x - s, m.y - s, s * 2, s * 2);
        grow(m.x, m.y, s);
        /* shaped plumes: the tip lags behind, so the flame bends as the bot turns */
        var old = trail[Math.max(0, trail.length - 6)] || m;
        for (i = 0; i < jets.length; i++) {
          var j = jets[i],
            fl = 0.9 + Math.random() * 0.2,
            L = j.ww * (i ? 2.0 : 1.55) * (0.55 + S.thrust * 0.8) * fl;
          var lx = clamp((old.x - m.x) * 0.55, -L, L),
            ly = clamp((old.y - m.y) * 0.55, -L, L);
          var tx = j.x + j.dx * L + lx,
            ty = j.y + j.dy * L + ly;
          ctx.globalAlpha = opt.light ? 0.85 : 0.75;
          plume(j, L, j.ww * 0.95, tx, ty, [
            [0, 'rgba(255,170,70,.85)'],
            [0.45, 'rgba(255,112,34,.6)'],
            [1, 'rgba(230,50,20,0)']
          ]);
          ctx.globalAlpha = 0.9;
          plume(j, L * 0.72, j.ww * 0.66, lerp(j.x, tx, 0.72), lerp(j.y, ty, 0.72), [
            [0, 'rgba(255,240,190,.95)'],
            [0.5, 'rgba(255,196,80,.75)'],
            [1, 'rgba(255,140,40,0)']
          ]);
          plume(j, L * 0.4, j.ww * 0.42, lerp(j.x, tx, 0.42), lerp(j.y, ty, 0.42), [
            [0, 'rgba(190,232,255,1)'],
            [0.45, 'rgba(255,255,255,.95)'],
            [1, 'rgba(255,230,150,0)']
          ]);
          grow(tx, ty, j.ww);
          grow(j.x, j.y, j.ww * 1.5);
        }
      }
      /* flame, sparks, seeds */
      for (i = 0; i < pool.length; i++) {
        p = pool[i];
        t = p.a / p.l;
        if (p.k === 0) {
          s = p.s * (0.62 + t * 0.55) * (1 - t * t * t);
          ctx.globalAlpha = Math.pow(1 - t, 1.25) * (opt.light ? 0.7 : 0.62);
          ctx.drawImage(
            FIRE[Math.min(17, (t * 17 + (opt.light ? 3 : 0)) | 0)],
            p.x - s,
            p.y - s,
            s * 2,
            s * 2
          );
          grow(p.x, p.y, s);
        } else if (p.k === 1) {
          ctx.globalAlpha = 1 - t;
          ctx.strokeStyle = p.c > 0.6 ? '#fff0b8' : p.c > 0.25 ? '#ffc46b' : '#ff8a3d';
          ctx.lineWidth = p.s * (1 - t * 0.6);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
          ctx.stroke();
          grow(p.x, p.y, 16);
        } else if (p.k === 3) {
          ctx.globalAlpha = (1 - t) * 0.95;
          ctx.fillStyle = p.c > 0.66 ? '#ffd98a' : p.c > 0.33 ? '#b5d27a' : '#8fb056';
          var c = Math.cos(p.r),
            q = Math.sin(p.r),
            n = p.s,
            fl2 = 0.35 + 0.65 * Math.abs(Math.cos(p.r * 1.7));
          ctx.beginPath();
          ctx.moveTo(p.x + c * n, p.y + q * n);
          ctx.quadraticCurveTo(p.x - q * n * fl2, p.y + c * n * fl2, p.x - c * n, p.y - q * n);
          ctx.quadraticCurveTo(p.x + q * n * fl2, p.y - c * n * fl2, p.x + c * n, p.y + q * n);
          ctx.fill();
          grow(p.x, p.y, n * 2);
        }
      }
      for (i = 0; i < pool.length; i++) {
        p = pool[i];
        if (p.k !== 5) continue;
        t = p.a / p.l;
        var hs = p.s * (t < 0.2 ? t * 5 : 1),
          hx = p.x + Math.sin(p.a * 5 + p.r) * 7;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1 - t * t;
        ctx.fillStyle = p.c > 0.5 ? '#ff6f8e' : '#ff9db0';
        ctx.beginPath();
        ctx.moveTo(hx, p.y + hs);
        ctx.bezierCurveTo(hx - hs * 1.7, p.y - hs * 0.1, hx - hs * 0.8, p.y - hs * 1.3, hx, p.y - hs * 0.42);
        ctx.bezierCurveTo(hx + hs * 0.8, p.y - hs * 1.3, hx + hs * 1.7, p.y - hs * 0.1, hx, p.y + hs);
        ctx.fill();
        grow(hx, p.y, hs * 2.4);
      }
      if (S.on && svg.getAttribute('data-emo') === 'dizzy') {
        var hh = S.h * S.z,
          qx = S.x + Math.sin(S.roll) * hh * 0.44,
          qy = S.y - Math.cos(S.roll) * hh * 0.44;
        ctx.globalCompositeOperation = 'source-over';
        for (i = 0; i < 5; i++) {
          var an = S.t * 4.4 + (i * TAU) / 5,
            sx = qx + Math.cos(an) * S.w * 0.46,
            sy = qy + Math.sin(an) * S.w * 0.13,
            ss = S.w * (0.05 + 0.022 * Math.sin(an));
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = i % 2 ? '#ffc46b' : '#8ff3ff';
          ctx.beginPath();
          for (var v = 0; v < 10; v++) {
            var rr2 = v % 2 ? ss * 0.42 : ss,
              va = (v * Math.PI) / 5 - Math.PI / 2 + S.t;
            ctx.lineTo(sx + Math.cos(va) * rr2, sy + Math.sin(va) * rr2);
          }
          ctx.closePath();
          ctx.fill();
          grow(sx, sy, ss + 3);
        }
      }
      ctx.globalCompositeOperation = add;
      /* shock rings */
      for (i = 0; i < rings.length; i++) {
        p = rings[i];
        t = p.a / p.l;
        var e = 1 - Math.pow(1 - t, 3),
          rr = S.w * (0.2 + e * 1.5 * p.p);
        ctx.globalAlpha = (1 - t) * 0.7;
        ctx.lineWidth = 1 + (1 - t) * 5;
        ctx.strokeStyle = '#ffc46b';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rr, rr * 0.3, 0, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = (1 - t) * 0.35;
        ctx.strokeStyle = '#7fe9ff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rr * 0.72, rr * 0.22, 0, 0, TAU);
        ctx.stroke();
        grow(p.x, p.y, rr + 8);
      }
      /* scan beam */
      if (beam) {
        t = beam.a / beam.l;
        var r = beam.el.getBoundingClientRect();
        if (t >= 1 || !r.width) {
          beam.el.classList.remove('kb-scanned');
          beam = null;
        } else {
          var ex = S.x + Math.sin(S.roll) * S.h * 0.08,
            ey = S.y - Math.cos(S.roll) * S.h * 0.08,
            al = Math.min(1, t * 6, (1 - t) * 6),
            sw = r.top + r.height * (0.5 - 0.5 * Math.cos(t * Math.PI * 4));
          var side = ex < r.left ? r.left : ex > r.right ? r.right : (r.left + r.right) / 2,
            bg = ctx.createLinearGradient(ex, ey, side, sw);
          bg.addColorStop(0, 'rgba(143,243,255,.42)');
          bg.addColorStop(1, 'rgba(143,243,255,.05)');
          ctx.globalAlpha = al * 0.8;
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(r.left, sw - 14);
          ctx.lineTo(r.right, sw - 14);
          ctx.lineTo(r.right, sw + 14);
          ctx.lineTo(r.left, sw + 14);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = al;
          ctx.strokeStyle = '#bff9ff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(r.left, sw);
          ctx.lineTo(r.right, sw);
          ctx.stroke();
          grow(r.left, r.top, 20);
          grow(r.right, r.bottom, 20);
          grow(ex, ey, 10);
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      dirty = x1 > x0 ? [x0, y0, x1, y1] : null;
    }
    function move(dt) {
      var i, p;
      for (i = pool.length - 1; i >= 0; i--) {
        p = pool[i];
        p.a += dt;
        if (p.a >= p.l) {
          pool[i] = pool[pool.length - 1];
          pool.pop();
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.k === 0) {
          p.vx *= 1 - 2.2 * dt;
          p.vy *= 1 - 2.2 * dt;
        } else if (p.k === 1) {
          p.vy += 420 * dt;
          p.vx *= 1 - 1.2 * dt;
        } else if (p.k === 5) {
          p.vy *= 1 - 0.6 * dt;
          p.vx *= 1 - dt;
        } else if (p.k === 2) {
          p.vx *= 1 - 1.5 * dt;
          p.vy = p.vy * (1 - 1.5 * dt) - 14 * dt;
        } else {
          p.vy += 95 * dt;
          p.vy *= 1 - 1.1 * dt;
          p.vx = p.vx * (1 - 1.1 * dt) + Math.sin(p.r) * 26 * dt;
          p.r += p.vr * dt;
        }
      }
      for (i = rings.length - 1; i >= 0; i--) {
        rings[i].a += dt;
        if (rings[i].a >= rings[i].l) rings.splice(i, 1);
      }
      if (beam) beam.a += dt;
    }

    /* -------------------- the robot feels the cursor */
    var I = {
      px: null,
      py: 0,
      vx: 0,
      vy: 0,
      at: 0,
      touch: false,
      near: 0,
      over: false,
      overT: 0,
      pet: 0,
      lx: 0,
      ly: 0,
      down: null,
      held: false,
      moved: false,
      lock: 0,
      old: null,
      ask: null,
      rx: null,
      rxT: 0,
      base: 'idle',
      cool: 0,
      calm: 5,
      gaze: null,
      flips: [],
      dir: 0,
      line: 0,
      then: null,
      hug: 0
    };
    function any(a) {
      return a[(Math.random() * a.length) | 0];
    }
    function react(m, ms) {
      if (isStill()) return;
      var cur = svg.getAttribute('data-emo') || 'idle';
      if (!(I.rx && cur === I.rx)) I.base = cur;
      I.rx = m;
      I.rxT = (ms || 1200) / 1000;
      if (cur !== m) svg.setAttribute('data-emo', m);
      kick();
    }
    function chain(list) {
      var a = list.shift();
      if (!a) return;
      I.then = list.length ? list : null;
      react(a[0], a[1]);
      if (a[2]) speakUp(a[2]);
    }
    function pop(t) {
      if (isStill()) return;
      popEl.textContent = t;
      popEl.classList.remove('on');
      void popEl.offsetWidth;
      popEl.classList.add('on');
    }
    function speakUp(t) {
      if (opt.mute && opt.mute()) return;
      say(t, null, 2300);
    }
    function hearts(n) {
      for (var i = 0; i < n; i++)
        part(
          5,
          S.x + rnd(-0.4, 0.4) * S.w,
          S.y - S.h * rnd(0.05, 0.4),
          rnd(-40, 40),
          rnd(-120, -50),
          rnd(0.9, 1.7),
          S.w * rnd(0.045, 0.1)
        );
    }
    function squeeze(v) {
      S.sqv += v;
    }
    /* flights asked for while someone holds the robot wait until it is free again */
    function ask(make, force) {
      if (!force && (I.held || I.lock > 0 || I.hug > 0) && !isStill()) {
        I.ask = make;
        return;
      }
      if (force) {
        I.held = false;
        I.lock = I.hug = 0;
      }
      I.ask = I.old = null;
      setPlan(make());
    }
    function free() {
      I.lock = 0;
      var a = I.ask,
        o = I.old;
      I.ask = I.old = null;
      if (a) return setPlan(a());
      if (!o) return;
      if (o.name === 'hover')
        setPlan(planTo(typeof o.at === 'function' ? o.at : o.at.x, o.at.y, { z: o.at.z || o.o.z }, o.o.cb));
      else if (o.name === 'to') setPlan(planTo(o.at, 0, o.o, o.cb));
      else {
        setPlan(planHover({ x: S.x, y: S.y }));
        if (o.cb) o.cb();
      }
    }
    function interrupt() {
      if (!I.old && S.plan && !S.plan.own) I.old = S.plan;
    }
    function park(sec) {
      var a = area();
      I.lock = sec;
      setPlan(planHover({ x: clamp(S.x, a.l, a.r), y: clamp(S.y, a.t, a.b), z: 1 }));
      S.docked = true;
      body.classList.add('kb-tap');
    }

    function grab() {
      interrupt();
      I.held = true;
      I.lock = 0;
      I.t = 0;
      I.flips = [];
      I.high = false;
      d.body.classList.add('kb-holding');
      setBack(false);
      hush();
      setPlan({ name: 'held', own: true, step: carried, snap: function () {} });
      layer.style.zIndex = Math.max(opt.front || 26, 60);
      react('held', 900);
      pop('!');
      squeeze(3.4);
      burst(S.x, S.y - S.h * 0.4, 8);
      speakUp(
        any(['Whoa! You lifted me!', 'Hey! Careful with my sprout!', 'Up, up and away!', 'Oh! Strong hands!'])
      );
      I.line = 2.4;
    }
    /* hangs from the cursor by its sprout and swings like a real weight */
    function carried(dt) {
      I.t += dt;
      var L = S.h * S.z * 0.4,
        pax = clamp((I.vx - (I.ovx || 0)) / dt, -6500, 6500),
        sp = Math.sqrt(I.vx * I.vx + I.vy * I.vy);
      I.ovx = I.vx;
      S.vr += ((pax * Math.cos(S.roll) - 2700 * Math.sin(S.roll)) / L - S.vr * 3.6) * dt;
      S.vr = clamp(S.vr, -9, 9);
      S.roll += S.vr * dt;
      var k = Math.min(1, dt * 26),
        x = I.px - Math.sin(S.roll) * L,
        y = I.py + Math.cos(S.roll) * L,
        ox = S.x,
        oy = S.y;
      S.x += (x - S.x) * k;
      S.y += (y - S.y) * k;
      S.vx = lerp(S.vx, (S.x - ox) / dt, 0.4);
      S.vy = lerp(S.vy, (S.y - oy) / dt, 0.4);
      S.gx = S.x;
      S.gy = S.y;
      S.gz = 1.16;
      S.gvx = S.gvy = 0;
      S.sqv += clamp(-I.vy / 2600, -0.5, 0.8) * dt * 26;
      var dir = I.vx > 420 ? 1 : I.vx < -420 ? -1 : 0;
      if (dir && dir !== I.dir) {
        I.dir = dir;
        I.flips.push(S.t);
      }
      while (I.flips.length && S.t - I.flips[0] > 1.7) I.flips.shift();
      I.line -= dt;
      if (Math.random() < dt * 5) S.boost = Math.max(S.boost, 0.5);
      function tell(t) {
        if (I.line <= 0) {
          speakUp(any(t));
          I.line = 2.6;
        }
      }
      if (I.flips.length >= 4) {
        if (I.rx !== 'dizzy') react('dizzy', 1900);
        else I.rxT = Math.max(I.rxT, 0.9);
        tell(['Stop... the field is spinning!', 'Oooh... so many suns!']);
      } else if (I.rx === 'dizzy') return;
      else if (sp > 1050) {
        react(any(['star', 'wel']), 500);
        tell(['Wheeeee!', 'Faster! Faster!']);
      } else if (I.py < vh * 0.2 && !I.high) {
        I.high = true;
        react('scared', 1300);
        I.line = 0;
        tell(['So high! I can see every village!', 'Do not look down... I looked down!']);
      } else if (I.t > 0.9 && !I.rx) react(I.t % 6 < 2 ? 'held' : I.t % 6 < 4 ? 'smirk' : 'laugh', 1300);
    }
    function letGo() {
      I.held = false;
      d.body.classList.remove('kb-holding');
      layer.style.zIndex = opt.front || 26;
      var sp = Math.sqrt(I.vx * I.vx + I.vy * I.vy),
        vx = clamp(I.vx, -2300, 2300),
        vy = clamp(I.vy, -2300, 2300),
        t = 0,
        hit = 0;
      if (sp > 640) {
        S.vx = vx;
        S.vy = vy;
        S.vr = clamp(vx / 230, -13, 13);
        react('wow', 1500);
        I.line = 0;
        speakUp(any(['Aaaah!', 'I am flyyying!']));
        setPlan({
          name: 'thrown',
          own: true,
          snap: function () {},
          step: function (dt) {
            t += dt;
            S.vy += 1500 * dt;
            S.vx *= 1 - 0.5 * dt;
            S.x += S.vx * dt;
            S.y += S.vy * dt;
            S.roll += S.vr * dt;
            S.gx = S.x;
            S.gy = S.y;
            S.gz = 1;
            var mx = S.w * 0.42,
              my = S.h * 0.46;
            function bump(x, y) {
              hit++;
              shock(x, y, 0.9);
              squeeze(-5);
              S.vr *= -0.7;
              react('dizzy', 1700);
              pop('Oof!');
            }
            if (S.x < mx && S.vx < 0) {
              S.x = mx;
              S.vx *= -0.62;
              bump(0, S.y);
            }
            if (S.x > vw - mx && S.vx > 0) {
              S.x = vw - mx;
              S.vx *= -0.62;
              bump(vw, S.y);
            }
            if (S.y < my && S.vy < 0) {
              S.y = my;
              S.vy *= -0.5;
              bump(S.x, 0);
            }
            if (S.y > vh - my && S.vy > 0) {
              S.y = vh - my;
              S.vy *= -0.55;
              bump(S.x, vh - 6);
            }
            if (t > 0.75 && (t > 1.5 || Math.abs(S.vy) < 260 || hit > 1)) {
              upright();
              S.boost = 2.6;
              shock(S.x, S.y + S.h * 0.5, 1.5);
              seeds(S.x, S.y, 14);
              park(4.6);
              chain([
                ['dizzy', 1300],
                ['laugh', 1700, any(['Again! Again!', 'Ha ha! What a ride!'])],
                ['love', 1200]
              ]);
            }
          }
        });
      } else {
        S.vx = vx * 0.4;
        S.vy = 0;
        setPlan({
          name: 'drop',
          own: true,
          snap: function () {},
          step: function (dt) {
            t += dt;
            S.vy += 1700 * dt;
            S.x += S.vx * dt;
            S.y += S.vy * dt;
            S.vr += (-S.roll * 60 - S.vr * 9) * dt;
            S.roll += S.vr * dt;
            S.gx = S.x;
            S.gy = S.y;
            S.gz = 1;
            if (t > 0.2) {
              upright();
              squeeze(-4);
              S.boost = 1.9;
              shock(S.x, S.y + S.h * 0.55, 1.2);
              park(6.5);
              chain([
                [
                  'relief',
                  1300,
                  any([
                    'Phew! Thank you.',
                    'Nice spot. I will stay here a while.',
                    'Soft landing. Good hands!'
                  ])
                ],
                ['happy', 1500],
                ['wink', 1000]
              ]);
            }
          }
        });
      }
    }
    function upright() {
      S.roll = S.roll % TAU;
      if (S.roll > Math.PI) S.roll -= TAU;
      if (S.roll < -Math.PI) S.roll += TAU;
    }

    /* once per frame: distance, leaning, stroking, startling, small thoughts of its own */
    function feel(dt) {
      if (I.rx) {
        if ((svg.getAttribute('data-emo') || '') !== I.rx) {
          I.rx = null;
          I.then = null;
        } else if ((I.rxT -= dt) <= 0) {
          var th = I.then;
          if (th) {
            I.then = null;
            I.rx = null;
            svg.setAttribute('data-emo', I.base);
            chain(th);
          } else {
            svg.setAttribute('data-emo', I.base === 'sleep' ? 'idle' : I.base || 'idle');
            I.rx = null;
          }
        }
      }
      if (I.lock > 0 && !I.held && S.docked && (I.lock -= dt) <= 0) free();
      var idleFor = S.t - I.at;
      if (idleFor > 0.09) {
        var q = Math.max(0, 1 - dt * 14);
        I.vx *= q;
        I.vy *= q;
      }
      I.cool -= dt;
      S.sqv += (-S.sq * 210 - S.sqv * 11) * dt;
      S.sq = clamp(S.sq + S.sqv * dt, -0.24, 0.3);
      if (I.held || I.px == null || I.touch) {
        if (!I.held && I.hug > 0 && (I.hug -= dt) <= 0 && I.ask) free();
        I.near *= 1 - Math.min(1, dt * 4);
        I.lx *= 0.9;
        I.ly *= 0.9;
        if (!I.held) think(dt);
        return;
      }
      var ww = S.w * S.z,
        hh = S.h * S.z,
        dx = I.px - S.x,
        dy = I.py - (S.y - hh * 0.06),
        dist = Math.sqrt(dx * dx + dy * dy) || 1,
        sp = Math.sqrt(I.vx * I.vx + I.vy * I.vy);
      var was = I.near,
        near = clamp(1 - (dist - ww * 0.42) / (ww * 1.9), 0, 1);
      I.near += (near - I.near) * Math.min(1, dt * 7);
      var over = Math.abs(dx) < ww * 0.35 && Math.abs(dy) < hh * 0.46 && !S.back,
        dock = S.docked && !S.asleep;
      var ld = dock ? I.near * ww * 0.15 : 0;
      I.lx += ((dx / dist) * ld - I.lx) * Math.min(1, dt * 6);
      I.ly += ((dy / dist) * ld * 0.7 - I.ly) * Math.min(1, dt * 6);
      if (dock && was < 0.25 && near > 0.35 && sp > 1700 && I.cool <= 0 && I.vx * dx + I.vy * dy < 0) {
        I.cool = 3.4;
        S.vx -= (dx / dist) * 560;
        S.vy -= (dy / dist) * 420;
        squeeze(4);
        react('scared', 800);
        pop('!');
      }
      if (over && !I.over) {
        I.overT = 0;
        I.pet = 0;
        squeeze(2.2);
        if (dock && I.cool <= 0) {
          I.cool = 1.4;
          react(any(['wow', 'curious', 'happy', 'watch']), 900);
        } else if (
          !dock &&
          S.plan &&
          /lap|eight|to/.test(S.plan.name) &&
          (!opt.catchable || opt.catchable()) &&
          !blockedAt(I.px, I.py)
        ) {
          interrupt();
          S.vx *= 0.3;
          S.vy *= 0.3;
          shock(S.x, S.y + hh * 0.4, 0.8);
          park(3.4);
          chain([
            ['wow', 700],
            ['laugh', 1400, any(['You caught me!', 'Hi there! Nice catch.'])]
          ]);
        }
      }
      if (over && dock) {
        I.overT += dt;
        I.pet = Math.max(0, I.pet + sp * dt - ww * 0.5 * dt);
        if (I.pet > ww * 1.5) {
          I.pet = ww * 0.5;
          hearts(4);
          squeeze(1.4);
          if (I.rx !== 'love') {
            react('love', 1500);
            if (I.line-- <= 0) {
              speakUp(any(['Aww, that feels nice!', 'He he, that tickles!', 'More, please!']));
              I.line = 3;
            }
          } else I.rxT = 1.2;
        } else if (I.overT > 1.5 && !I.rx && sp < 60 && I.cool <= 0) {
          I.cool = 3.6;
          react(any(['wink', 'smirk', 'shy', 'laugh']), 1500);
          quick('wave', 1200);
        }
      }
      if (!over && I.over && I.rx === 'love') react('shy', 1300);
      I.over = over;
      if (!over) think(dt);
      /* someone is touching it: it stays, and only then goes on with its plans */
      if (over && S.docked && !(opt.catchable && !opt.catchable())) I.hug = 1.3;
      else if (I.hug > 0 && (I.hug -= dt) <= 0 && I.ask) free();
    }
    function blockedAt(x, y) {
      var e = d.elementFromPoint(x, y);
      while (e && body.contains(e)) return false;
      return !!(e && e.closest && e.closest('a,button,input,select,textarea,label,summary,[role="button"]'));
    }
    /* nobody around: little looks, smiles, stretches and yawns, like a person waiting */
    function think(dt) {
      if (!S.docked || I.rx || I.lock > 0 || (svg.getAttribute('data-emo') || 'idle') !== 'idle') return;
      if ((I.calm -= dt) > 0) return;
      I.calm = rnd(2.6, 5.6);
      var m = any([
        'smirk',
        'curious',
        'happy',
        'watch',
        'shy',
        'proud',
        'think',
        'wink',
        'yawn',
        'listen',
        'happy'
      ]);
      react(m, m === 'yawn' ? 1900 : rnd(1000, 1900));
      if (m === 'yawn') squeeze(2.4);
    }

    /* -------------------- pose */
    /* write only the few parts that move, and only when they really changed: cheap on phones */
    function all(q) {
      return Array.prototype.slice.call(svg.querySelectorAll(q));
    }
    var bits = {
        visor: all('.visor'),
        led: all('.led'),
        chest: all('.chest'),
        back: all('.earw,.tuft'),
        pods: all('.pod'),
        hot: all('.noz-hot'),
        under: all('.under-glow')
      },
      shown = {},
      beat = 0;
    function put(k, prop, v) {
      var id = k + prop;
      if (shown[id] === v) return;
      shown[id] = v;
      for (var i = 0; i < bits[k].length; i++) bits[k][i].style[prop] = v;
    }
    function pose() {
      body.style.transform =
        'translate3d(' +
        (S.x - S.w / 2).toFixed(1) +
        'px,' +
        (S.y - S.h / 2).toFixed(1) +
        'px,0) scale(' +
        (S.z * (1 - S.sq * 0.6)).toFixed(3) +
        ',' +
        (S.z * (1 + S.sq)).toFixed(3) +
        ') perspective(900px) rotateZ(' +
        (S.roll * 57.2958).toFixed(2) +
        'deg) rotateY(' +
        ((S.spin + S.yaw * 0.42) * 57.2958).toFixed(1) +
        'deg) rotateX(' +
        (-S.pit * 14).toFixed(1) +
        'deg)';
      var yw = Math.round(S.yaw * 16) / 16,
        pt = Math.round(S.pit * 12) / 12,
        dg = Math.round(clamp(Math.sqrt(S.vx * S.vx + S.vy * S.vy) / 700, 0, 1) * 7) / 7;
      put('visor', 'translate', yw * 8 + 'px ' + pt * 4 + 'px');
      put('led', 'translate', yw * 7 + 'px ' + pt * 4 + 'px');
      put('chest', 'translate', yw * 7 + 'px 0px');
      put('back', 'translate', yw * -6 + 'px 0px');
      put(
        'pods',
        'transform',
        'rotate(' + Math.round(clamp(-S.vr * 6 - S.roll * 10, -24, 24) / 2) * 2 + 'deg)'
      );
      if (!(++beat % 4)) {
        var ht = Math.round(clamp(0.55 + S.thrust * 0.3 + Math.random() * 0.14, 0, 1) * 10) / 10;
        put('hot', 'opacity', String(ht));
        put('under', 'opacity', String(ht * 0.75));
      }
      if (shown.dg !== dg) {
        shown.dg = dg;
        svg.style.setProperty('--drag', dg.toFixed(2));
      }
      if (bubble && bubble.classList.contains('on')) placeBubble();
      if (opt.onFrame) opt.onFrame(S);
    }
    var B = { x: null, y: null, w: 0, h: 0 };
    if (bubble && w.ResizeObserver)
      new ResizeObserver(function () {
        B.w = 0;
      }).observe(bubble);
    function placeBubble(now) {
      if (now || !B.w) {
        B.w = bubble.offsetWidth;
        B.h = bubble.offsetHeight;
      }
      var bw = B.w,
        bh = B.h,
        hh = S.h * S.z * 0.5;
      var tx = clamp(S.x - bw / 2, 8, Math.max(8, vw - bw - 8)),
        up = S.y - hh - bh - 8,
        top = opt.sayTop || 8,
        under = up < top;
      var ty = under ? Math.min(vh - bh - 8, S.y + hh + S.w * 0.75) : up;
      if (B.x == null || now) {
        B.x = tx;
        B.y = ty;
      } else {
        B.x += (tx - B.x) * 0.22;
        B.y += (ty - B.y) * 0.22;
      }
      bubble.classList.toggle('under', under);
      bubble.style.transform = 'translate3d(' + B.x.toFixed(1) + 'px,' + B.y.toFixed(1) + 'px,0)';
      bubble.style.setProperty('--ar', clamp(S.x - B.x, 20, bw - 20).toFixed(0) + 'px');
    }
    /* eyes first, then the head: towards the cursor when it is near, else along the flight */
    function look(dt) {
      var tx = 0,
        ty = 0,
        hx = 0,
        hy = 0,
        hr = 0;
      if (I.gaze) {
        tx = I.gaze.x;
        ty = I.gaze.y;
        hx = tx * 0.3;
      } else if (I.held) {
        tx = clamp(-I.vx / 220, -6, 6);
        ty = I.t % 3 < 1.6 ? 6.5 : -7;
        hy = -2;
      } else if (I.px != null && !I.touch && !S.asleep && (S.docked || I.near > 0.25)) {
        var dx = I.px - S.x,
          dy = I.py - (S.y - S.h * S.z * 0.1),
          dd = Math.sqrt(dx * dx + dy * dy) || 1,
          m = Math.min(8, dd / (S.w * 0.2)),
          fresh = S.t - I.at < 4 || I.near > 0.2 ? 1 : 0;
        tx = (dx / dd) * m * fresh;
        ty = (dy / dd) * m * 0.85 * fresh;
        hx = clamp(dx / 90, -4, 4) * fresh;
        hy = clamp(dy / 120, -3, 3) * fresh;
        hr = clamp(dx / (S.w * 2.4), -1, 1) * 6 * I.near;
      } else if (!S.docked) {
        tx = clamp(S.vx / 80, -7, 7);
        ty = clamp(S.vy / 100, -5.5, 5.5);
      }
      var k = Math.min(1, dt * 15),
        h = Math.min(1, dt * 6);
      look.x = lerp(look.x || 0, tx, k);
      look.y = lerp(look.y || 0, ty, k);
      look.hx = lerp(look.hx || 0, hx, h);
      look.hy = lerp(look.hy || 0, hy, h);
      look.hr = lerp(look.hr || 0, hr, h);
      if (rig) {
        rig.look(look.x, look.y, look.hx, look.hy, look.hr);
        rig.step(dt);
      }
    }

    /* -------------------- frame */
    function frame(now) {
      /* a flight that starts inside this frame must not start a second loop */
      raf = -1;
      if (!S.on || isStill()) {
        raf = 0;
        still();
        return;
      }
      var real = last ? (now - last) / 1000 : 1 / 60,
        dt = clamp(real, 0.001, 0.034);
      last = now;
      if (!d.hidden) {
        /* slow device: fewer particles and a smaller flame canvas */
        if (++frames > 40 && real < 0.3) {
          slow = slow * 0.96 + real * 0.04;
          if (slow > 0.03 && Q > 0.35) {
            Q = Q > 0.6 ? 0.6 : 0.35;
            slow = 0;
            frames = -60;
            size();
          }
        }
        S.t += dt;
        if (S.plan) S.plan.step(dt);
        feel(dt);
        var own = !!(S.plan && S.plan.own);
        var ax = 46 * (S.gx + I.lx - S.x) + 12 * (S.gvx - S.vx),
          ay = 46 * (S.gy + I.ly - S.y) + 12 * (S.gvy - S.vy),
          am = Math.sqrt(ax * ax + ay * ay),
          cap = 9000;
        if (am > cap) {
          ax *= cap / am;
          ay *= cap / am;
        }
        if (own) ax = ay = 0;
        else {
          S.vx += ax * dt;
          S.vy += ay * dt;
          S.x += S.vx * dt;
          S.y += S.vy * dt;
        }
        S.z += (S.gz - S.z) * Math.min(1, dt * 7);
        S.boost = Math.max(0, S.boost - dt * 1.1);
        /* the body leans so that its thrust would really produce this motion */
        var G = 950,
          Tx = ax * 0.16 + S.vx * 1.15,
          Ty = Math.min(-300, -G + ay * 0.12 + S.vy * 0.75);
        var want = S.rollSet != null ? S.rollSet : clamp(Math.atan2(Tx, -Ty), -1.2, 1.2);
        if (!own) {
          S.vr += ((want - S.roll) * 95 - S.vr * 15) * dt;
          S.roll += S.vr * dt;
        }
        var th = clamp(Math.sqrt(Tx * Tx + Ty * Ty) / G, 0.55, 2.1) + S.boost * 0.55;
        if (S.asleep) th = 0.4;
        if (own) th = I.held ? 0.34 + S.boost * 0.5 : 0.24;
        S.thrust += (th - S.thrust) * Math.min(1, dt * 9);
        var turn =
          S.docked && I.px != null && !I.touch
            ? clamp((I.px - S.x) / (S.w * 2.6), -1, 1) * 0.62 * Math.max(I.near, S.t - I.at < 3 ? 0.45 : 0)
            : 0;
        S.yaw += (clamp(S.vx / 480 + turn, -1, 1) - S.yaw) * Math.min(1, dt * 6);
        S.pit += (clamp(S.vy / 480, -1, 1) - S.pit) * Math.min(1, dt * 6);
        if (S.spinV) {
          S.spin += S.spinV * dt;
          if (S.spin >= S.spinTo) {
            S.spin = 0;
            S.spinV = 0;
          }
        }
        look(dt);
        emit(dt);
        move(dt);
        paint(dt);
        pose();
      }
      raf = w.requestAnimationFrame(frame);
    }
    function still() {
      last = 0;
      layer.classList.add('kb-still');
      lens.hide();
      dirty = null;
      pool.length = 0;
      trail.length = 0;
      rings.length = 0;
      if (beam) {
        beam.el.classList.remove('kb-scanned');
        beam = null;
      }
      S.roll = S.yaw = S.pit = S.spin = S.vx = S.vy = S.vr = 0;
      setBack(false);
      if (I.held) {
        I.held = false;
        d.body.classList.remove('kb-holding');
      }
      if (I.lock > 0 || I.old || I.ask) free();
      if (rig) rig.snap();
      if (S.on) {
        if (S.plan && S.plan.name !== 'hover') {
          S.plan.snap();
        }
        if (S.plan && S.plan.name === 'hover') S.plan.snap();
        pose();
      }
    }
    function kick() {
      if (raf || !S.on) return;
      if (isStill()) {
        still();
        return;
      }
      layer.classList.remove('kb-still');
      last = 0;
      raf = w.requestAnimationFrame(frame);
    }

    /* -------------------- speech */
    var sayT = 0;
    function words(node, n) {
      var kids = Array.prototype.slice.call(node.childNodes);
      kids.forEach(function (k) {
        if (k.nodeType === 3) {
          var f = d.createDocumentFragment();
          k.nodeValue.split(/(\s+)/).forEach(function (t) {
            if (!t) return;
            if (!t.trim()) {
              f.appendChild(d.createTextNode(t));
              return;
            }
            var s = d.createElement('i');
            s.textContent = t;
            s.style.setProperty('--i', n.i++);
            f.appendChild(s);
          });
          node.replaceChild(f, k);
        } else if (k.nodeType === 1 && k.tagName !== 'BR') words(k, n);
      });
    }
    function say(html, e, ms) {
      if (e) emo(e);
      if (!bubble) return;
      bubIn.innerHTML = html;
      if (!isStill()) words(bubIn, { i: 0 });
      bubble.classList.remove('on');
      void bubble.offsetWidth;
      bubble.classList.add('on');
      placeBubble(true);
      clearTimeout(sayT);
      sayT = setTimeout(hush, ms || 3800);
      if (rig && !isStill())
        rig.say(Math.min((ms || 3800) - 300, 260 + bubIn.textContent.trim().split(/\s+/).length * 215));
    }
    function hush() {
      clearTimeout(sayT);
      if (bubble) bubble.classList.remove('on');
      if (rig) rig.hush();
    }
    function emo(e) {
      if (I.held || I.lock > 0) {
        I.base = e;
        return;
      }
      if (svg.getAttribute('data-emo') !== e) svg.setAttribute('data-emo', e);
      S.asleep = e === 'sleep';
    }
    var qT = {};
    function quick(c, ms) {
      if (isStill()) return;
      svg.classList.remove(c);
      void svg.getBoundingClientRect();
      svg.classList.add(c);
      clearTimeout(qT[c]);
      qT[c] = setTimeout(function () {
        svg.classList.remove(c);
      }, ms || 900);
    }

    /* -------------------- listeners */
    var rz = 0;
    w.addEventListener('resize', function () {
      clearTimeout(rz);
      rz = setTimeout(function () {
        size();
        if (isStill()) still();
      }, 90);
    });
    /* cursor speed over the last tenth of a second, from the events' own time stamps */
    var hist = [];
    function track(e) {
      var now = e.timeStamp || performance.now();
      I.touch = e.pointerType === 'touch' && !I.held;
      hist.push({ t: now, x: e.clientX, y: e.clientY });
      while (hist.length > 2 && now - hist[0].t > 110) hist.shift();
      var h = hist[0],
        dt = (now - h.t) / 1000;
      if (dt > 0.006 && dt < 0.4) {
        I.vx = I.fx = (e.clientX - h.x) / dt;
        I.vy = I.fy = (e.clientY - h.y) / dt;
        I.ft = now;
      }
      I.px = e.clientX;
      I.py = e.clientY;
      I.at = S.t;
      S.lookX = I.px;
      S.lookY = I.py;
    }
    w.addEventListener(
      'pointermove',
      function (e) {
        track(e);
        if (
          I.down &&
          !I.held &&
          e.pointerId === I.down.id &&
          Math.abs(e.clientX - I.down.x) + Math.abs(e.clientY - I.down.y) > 7
        ) {
          I.moved = true;
          grab();
        }
        if (I.held && e.cancelable && e.pointerType === 'touch') e.preventDefault();
      },
      { passive: false }
    );
    body.addEventListener('pointerdown', function (e) {
      if (isStill() || e.button || !S.docked) return;
      track(e);
      I.down = { x: e.clientX, y: e.clientY, id: e.pointerId };
      I.moved = false;
      squeeze(-2.6);
      if (e.pointerType !== 'touch') e.preventDefault();
    });
    function up(e) {
      if (I.held && (e.timeStamp || 0) - (I.ft || 0) < 150) {
        I.vx = I.fx;
        I.vy = I.fy;
      }
      if (!I.down || (e.pointerId != null && e.pointerId !== I.down.id)) return;
      I.down = null;
      if (I.held) letGo();
    }
    w.addEventListener('pointerup', up);
    w.addEventListener('pointercancel', up);
    w.addEventListener('blur', function () {
      if (I.held) {
        I.vx = I.vy = 0;
        I.down = null;
        letGo();
      }
    });
    d.documentElement.addEventListener('mouseleave', function () {
      if (!I.held) {
        I.px = null;
        I.over = false;
      }
    });
    if (w.MutationObserver && rig)
      new MutationObserver(function () {
        if (isStill()) rig.snap();
      }).observe(svg, { attributes: true, attributeFilter: ['data-emo'] });
    d.addEventListener('visibilitychange', function () {
      last = 0;
      if (!d.hidden) kick();
    });
    w.addEventListener(
      'scroll',
      function () {
        if (isStill()) {
          if (S.on && S.plan) (S.plan.snap(), pose());
        }
      },
      { passive: true }
    );
    if (mq.addEventListener) mq.addEventListener('change', kick);
    if (w.MutationObserver)
      new MutationObserver(function () {
        if (S.on) {
          if (isStill()) {
            if (!layer.classList.contains('kb-still')) still();
          } else kick();
        }
      }).observe(d.body, { attributes: true, attributeFilter: ['class'] });
    body.addEventListener('click', function (e) {
      if (I.moved) {
        I.moved = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      squeeze(4);
      if (opt.onTap) opt.onTap(e);
    });

    size();
    layer.style.zIndex = opt.front || 26;

    var api = {
      el: body,
      svg: svg,
      layer: layer,
      state: S,
      area: area,
      still: isStill,
      start: function (x, y, z) {
        size();
        S.x = S.gx = x;
        S.y = S.gy = y;
        S.z = S.gz = z || 1;
        S.vx = S.vy = 0;
        S.on = true;
        layer.classList.add('on');
        S.plan = planHover({ x: x, y: y, z: z || 1 });
        kick();
        return api;
      },
      hover: function (x, y, o) {
        ask(function () {
          return planHover(typeof x === 'function' ? x : { x: x, y: y }, o);
        }, o && o.force);
        return api;
      },
      flyTo: function (x, y, o, cb) {
        if (typeof x === 'function') {
          cb = o;
          o = y;
        }
        ask(function () {
          return planTo(x, y, o, cb);
        }, o && o.force);
        return api;
      },
      lap: function (o, cb) {
        ask(function () {
          return planLap(o, cb);
        }, o && o.force);
        return api;
      },
      loop: function (cb) {
        ask(function () {
          return planLoop(cb);
        });
        return api;
      },
      eight: function (cb) {
        ask(function () {
          return planEight(cb);
        });
        return api;
      },
      spin: function (n) {
        if (isStill()) return;
        S.spin = 0;
        S.spinTo = TAU * (n || 1);
        S.spinV = S.spinTo / (0.62 * (n || 1));
        S.boost = Math.max(S.boost, 0.9);
      },
      boost: function (v) {
        S.boost = Math.max(S.boost, v);
      },
      push: function (vx, vy) {
        if (!isStill()) {
          S.vx += vx;
          S.vy += vy;
        }
      },
      shock: shock,
      burst: burst,
      seeds: seeds,
      beam: function (el, ms) {
        if (isStill() || !el) return;
        if (beam) beam.el.classList.remove('kb-scanned');
        beam = { el: el, a: 0, l: (ms || 2000) / 1000 };
        el.classList.add('kb-scanned');
      },
      say: say,
      hush: hush,
      emo: emo,
      quick: quick,
      busy: function () {
        return I.held || I.lock > 0 || I.hug > 0 || !!(S.plan && S.plan.name !== 'hover');
      },
      react: react,
      chain: chain,
      pop: pop,
      hearts: hearts,
      squeeze: squeeze,
      face: rig,
      feel: I,
      gaze: function (x, y) {
        I.gaze = x == null ? null : { x: x, y: y };
      },
      /* pick the dock that covers the least text and no controls */
      bestDock: function (list) {
        var best = list[0],
          bs = 1e9;
        list.forEach(function (p, idx) {
          var sc = idx * 0.35;
          for (var i = 0; i < 3; i++)
            for (var j = 0; j < 4; j++) {
              var e = d.elementFromPoint(
                clamp(p.x + (i - 1) * S.w * 0.4, 1, vw - 2),
                clamp(p.y + (j / 3 - 0.5) * S.h, 1, vh - 2)
              );
              if (!e || !e.closest) continue;
              if (e.closest('a,button,input,select,textarea,label,summary,[role="button"]')) sc += 6;
              else if (e.closest('p,h1,h2,h3,h4,li,td,th')) sc += 2;
            }
          if (sc < bs) {
            bs = sc;
            best = p;
          }
        });
        return best;
      },
      hide: function () {
        S.on = false;
        layer.classList.remove('on');
        hush();
      },
      resize: size
    };
    return api;
  }

  w.BHBot = { create: create, art: art, still: isStill, lite: isLite, clamp: clamp, lerp: lerp };
})(window, document);
