// The moving landscape behind the story (canvas).

'use strict';

// 2D animated landscape (Canvas 2D, no library)
(function () {
  var cv = document.getElementById('scene');
  if (!cv) return;
  var ctx = cv.getContext('2d');
  if (!ctx) return;
  var W = 0,
    H = 0,
    DPR = 1,
    raf = 0,
    running = false,
    last = 0;
  var S = { p: 0, target: 0, t: 0, mx: 0, my: 0, tmx: 0, tmy: 0, vel: 0, prev: 0, rise: 0, riseT: 0 };
  var MOODS = [
    {
      p: 0.0,
      top: [7, 11, 38],
      mid: [28, 34, 88],
      bot: [128, 84, 100],
      glow: [255, 168, 108],
      sun: [255, 216, 162],
      star: 0.25,
      rain: 0.0
    },
    {
      p: 0.07,
      top: [9, 16, 48],
      mid: [42, 48, 108],
      bot: [188, 118, 96],
      glow: [255, 194, 122],
      sun: [255, 230, 182],
      star: 0.0,
      rain: 0.0
    },
    {
      p: 0.14,
      top: [6, 10, 28],
      mid: [18, 22, 56],
      bot: [54, 42, 88],
      glow: [255, 128, 98],
      sun: [255, 196, 150],
      star: 0.2,
      rain: 0.9
    },
    {
      p: 0.24,
      top: [10, 18, 50],
      mid: [44, 50, 110],
      bot: [184, 116, 106],
      glow: [255, 178, 118],
      sun: [255, 222, 172],
      star: 0.0,
      rain: 0.0
    },
    {
      p: 0.38,
      top: [8, 24, 60],
      mid: [28, 72, 134],
      bot: [196, 158, 140],
      glow: [255, 214, 150],
      sun: [255, 240, 200],
      star: 0.0,
      rain: 0.0
    },
    {
      p: 0.52,
      top: [7, 28, 68],
      mid: [24, 84, 150],
      bot: [86, 150, 184],
      glow: [255, 236, 190],
      sun: [255, 248, 226],
      star: 0.0,
      rain: 0.0
    },
    {
      p: 0.66,
      top: [10, 26, 60],
      mid: [38, 78, 134],
      bot: [196, 152, 122],
      glow: [255, 212, 148],
      sun: [255, 238, 196],
      star: 0.0,
      rain: 0.0
    },
    {
      p: 0.78,
      top: [12, 22, 54],
      mid: [62, 52, 110],
      bot: [226, 132, 92],
      glow: [255, 176, 104],
      sun: [255, 210, 148],
      star: 0.0,
      rain: 0.0
    },
    {
      p: 0.88,
      top: [10, 14, 44],
      mid: [66, 40, 98],
      bot: [198, 96, 86],
      glow: [255, 142, 94],
      sun: [255, 180, 122],
      star: 0.25,
      rain: 0.0
    },
    {
      p: 0.94,
      top: [5, 10, 32],
      mid: [16, 24, 66],
      bot: [48, 46, 100],
      glow: [152, 150, 232],
      sun: [250, 242, 222],
      star: 0.78,
      rain: 0.0
    },
    {
      p: 1.0,
      top: [3, 7, 22],
      mid: [8, 16, 44],
      bot: [20, 34, 76],
      glow: [120, 150, 230],
      sun: [250, 242, 222],
      star: 1.0,
      rain: 0.0
    }
  ];
  function rnd(i) {
    var x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function mix(a, b, k) {
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }
  function rgb(c, a) {
    var r = c[0] | 0,
      g = c[1] | 0,
      b = c[2] | 0;
    if (a === undefined) return 'rgb(' + r + ',' + g + ',' + b + ')';
    return 'rgba(' + r + ',' + g + ',' + b + ',' + clamp(a, 0, 1).toFixed(3) + ')';
  }
  function mood(p) {
    var i = 0;
    while (i < MOODS.length - 2 && p > MOODS[i + 1].p) i++;
    var a = MOODS[i],
      b = MOODS[i + 1],
      k = clamp((p - a.p) / (b.p - a.p), 0, 1);
    return {
      top: mix(a.top, b.top, k),
      mid: mix(a.mid, b.mid, k),
      bot: mix(a.bot, b.bot, k),
      glow: mix(a.glow, b.glow, k),
      sun: mix(a.sun, b.sun, k),
      star: a.star + (b.star - a.star) * k,
      rain: a.rain + (b.rain - a.rain) * k
    };
  }
  var STARS = [],
    CLOUDS = [],
    FLIES = [],
    RAIN = [],
    STALKS = [],
    LEAVES = [],
    WISPS = [],
    BIRDS = [],
    BUTTER = [],
    SWIRLS = [];
  (function () {
    var i, j;
    for (i = 0; i < 150; i++)
      STARS.push({
        x: rnd(i + 1),
        y: rnd(i + 51) * 0.6,
        r: 0.5 + rnd(i + 101) * 1.25,
        ph: rnd(i + 151) * 6.283,
        sp: 0.6 + rnd(i + 201) * 2.2
      });
    for (i = 0; i < 10; i++) {
      var pf = [];
      for (j = 0; j < 6; j++)
        pf.push({
          dx: (j - 2.5) * 0.42 + (rnd(i * 13 + j) - 0.5) * 0.25,
          dy: (rnd(i * 17 + j) - 0.5) * 0.34,
          r: 0.34 + rnd(i * 23 + j) * 0.34
        });
      CLOUDS.push({
        x: rnd(i + 301),
        y: 0.08 + rnd(i + 351) * 0.34,
        s: 0.55 + rnd(i + 401) * 0.85,
        v: 0.0025 + rnd(i + 451) * 0.0045,
        a: 0.55 + rnd(i + 501) * 0.45,
        puffs: pf
      });
    }
    for (i = 0; i < 46; i++)
      FLIES.push({
        x: rnd(i + 601),
        y: 0.46 + rnd(i + 651) * 0.5,
        r: 0.7 + rnd(i + 701) * 1.5,
        ph: rnd(i + 751) * 6.283,
        sp: 0.25 + rnd(i + 801) * 0.7,
        k: i
      });
    for (i = 0; i < 200; i++)
      RAIN.push({
        x: rnd(i + 901),
        y: rnd(i + 951),
        v: 0.85 + rnd(i + 1001) * 0.8,
        l: 0.018 + rnd(i + 1051) * 0.03
      });
    for (i = 0; i < 104; i++)
      STALKS.push({
        x: rnd(i + 1101),
        d: rnd(i + 1151),
        h: 0.55 + rnd(i + 1201) * 0.6,
        ph: rnd(i + 1251) * 6.283,
        ear: rnd(i + 1301)
      });
    for (i = 0; i < 12; i++)
      LEAVES.push({
        x: rnd(i + 1401),
        y: 0.34 + rnd(i + 1441) * 0.46,
        ph: rnd(i + 1481) * 6.283,
        sp: 0.012 + rnd(i + 1521) * 0.02,
        rot: (rnd(i + 1561) - 0.5) * 5,
        s: 0.6 + rnd(i + 1601) * 0.8
      });
    for (i = 0; i < 5; i++)
      WISPS.push({
        x: rnd(i + 1641),
        y: 0.06 + rnd(i + 1681) * 0.22,
        s: 1.4 + rnd(i + 1721) * 1.6,
        v: 0.0012 + rnd(i + 1761) * 0.002,
        a: 0.16 + rnd(i + 1801) * 0.16
      });
    for (i = 0; i < 9; i++)
      BIRDS.push({
        x: rnd(i + 1841),
        y: 0.13 + rnd(i + 1881) * 0.2,
        ph: rnd(i + 1921) * 6.283,
        sp: 0.55 + rnd(i + 1961) * 0.5,
        sz: 0.7 + rnd(i + 2001) * 0.6
      });
    for (i = 0; i < 4; i++)
      BUTTER.push({
        x: rnd(i + 2041),
        y: 0.62 + rnd(i + 2081) * 0.2,
        ph: rnd(i + 2121) * 6.283,
        sp: 0.5 + rnd(i + 2161) * 0.6
      });
    for (i = 0; i < 6; i++)
      SWIRLS.push({
        y: 0.42 + rnd(i + 2201) * 0.42,
        ph: rnd(i + 2241) * 6.283,
        sp: 0.16 + rnd(i + 2281) * 0.2,
        len: 0.12 + rnd(i + 2321) * 0.12
      });
  })();
  var sprites = {},
    spriteCount = 0;
  var PUFFS = [
    [-2.45, 0.36, 0.5],
    [-1.65, 0.22, 0.72],
    [-0.8, 0.06, 0.9],
    [0.1, -0.14, 1.06],
    [0.98, 0.0, 0.88],
    [1.78, 0.2, 0.68],
    [2.45, 0.36, 0.46],
    [-1.15, 0.46, 0.56],
    [0.65, 0.48, 0.62],
    [-0.1, 0.56, 0.52]
  ];
  function cloudSprite(lit, dark) {
    var key =
      ((lit[0] / 12) | 0) +
      '_' +
      ((lit[1] / 12) | 0) +
      '_' +
      ((lit[2] / 12) | 0) +
      '_' +
      ((dark[0] / 12) | 0) +
      '_' +
      ((dark[1] / 12) | 0) +
      '_' +
      ((dark[2] / 12) | 0);
    if (sprites[key]) return sprites[key];
    if (spriteCount > 40) {
      sprites = {};
      spriteCount = 0;
    }
    var c = document.createElement('canvas');
    c.width = 360;
    c.height = 180;
    var x = c.getContext('2d');
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < PUFFS.length; i++) {
        var pf = PUFFS[i];
        var px = 180 + pf[0] * 48,
          py = 104 + pf[1] * 66 + (pass ? -5 : 5),
          pr = pf[2] * 58;
        var shade = clamp((py - 66) / 76, 0, 1) * 0.8;
        var col = pass ? mix(lit, dark, shade) : dark;
        var cs = (col[0] | 0) + ',' + (col[1] | 0) + ',' + (col[2] | 0);
        var g = x.createRadialGradient(px - pr * 0.18, py - pr * 0.32, pr * 0.08, px, py, pr);
        g.addColorStop(0, 'rgba(' + cs + ',' + (pass ? 0.95 : 0.5) + ')');
        g.addColorStop(0.55, 'rgba(' + cs + ',' + (pass ? 0.5 : 0.3) + ')');
        g.addColorStop(1, 'rgba(' + cs + ',0)');
        x.fillStyle = g;
        x.beginPath();
        x.arc(px, py, pr, 0, 6.283);
        x.fill();
      }
    }
    spriteCount++;
    sprites[key] = c;
    return c;
  }
  function ridge(x, base, amp, seed) {
    return (
      base -
      amp *
        (0.55 * Math.sin(x * 0.0017 + seed) +
          0.28 * Math.sin(x * 0.0043 + seed * 2.3) +
          0.17 * Math.sin(x * 0.0091 + seed * 3.7))
    );
  }
  function layer(sh, base, amp, seed, top, bottom) {
    ctx.beginPath();
    ctx.moveTo(-24, H + 2);
    for (var x = -24; x <= W + 24; x += 14) ctx.lineTo(x, ridge(x + sh, base, amp, seed));
    ctx.lineTo(W + 24, H + 2);
    ctx.closePath();
    var g = ctx.createLinearGradient(0, base - amp, 0, H);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fill();
  }
  function drawVillage(sh, base, amp, seed, m, t, col) {
    var span = W * 1.9;
    var vx = ((((W * 0.46 - sh * 1.3) % span) + span) % span) - W * 0.5;
    if (vx < -W * 0.3 || vx > W + W * 0.12) return;
    var gy = ridge(vx + sh, base, amp, seed) + 3;
    var sc = clamp(H / 880, 0.58, 1.28);
    ctx.save();
    ctx.translate(vx, gy);
    ctx.scale(sc, sc);
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineCap = 'round';
    function blob(x, y, r) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 6.283);
      ctx.fill();
    }
    function tree(x, h, r) {
      ctx.fillRect(x - 1.6, -h, 3.2, h);
      blob(x, -h - r * 0.35, r);
      blob(x - r * 0.72, -h + r * 0.25, r * 0.72);
      blob(x + r * 0.72, -h + r * 0.15, r * 0.8);
    }
    function house(x, w, h) {
      ctx.fillRect(x - w / 2, -h, w, h);
      ctx.beginPath();
      ctx.moveTo(x - w / 2 - 3.5, -h + 1);
      ctx.lineTo(x, -h - w * 0.52);
      ctx.lineTo(x + w / 2 + 3.5, -h + 1);
      ctx.closePath();
      ctx.fill();
    }
    function hay(x, r) {
      ctx.beginPath();
      ctx.arc(x, 0, r, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(x - r * 0.9, -2, r * 1.8, 2.5);
    }
    function fence(x0, x1) {
      ctx.save();
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (var fx2 = x0; fx2 <= x1; fx2 += 11) {
        ctx.moveTo(fx2, 0);
        ctx.lineTo(fx2, -9);
      }
      ctx.moveTo(x0, -6);
      ctx.lineTo(x1, -6);
      ctx.stroke();
      ctx.restore();
    }
    function palm(x, h) {
      ctx.save();
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.quadraticCurveTo(x + 5, -h * 0.55, x + 11, -h);
      ctx.stroke();
      ctx.lineWidth = 2.2;
      for (var pa = -2.5; pa <= 0.5; pa += 0.5) {
        ctx.beginPath();
        ctx.moveTo(x + 11, -h);
        ctx.quadraticCurveTo(
          x + 11 + Math.cos(pa) * 13,
          -h + Math.sin(pa) * 9 - 5,
          x + 11 + Math.cos(pa) * 24,
          -h + Math.sin(pa) * 9 + 4
        );
        ctx.stroke();
      }
      blob(x + 10, -h + 1.5, 2.6);
      ctx.restore();
    }
    function tractor(x) {
      ctx.save();
      ctx.fillRect(x - 16, -15, 28, 10);
      ctx.fillRect(x - 7, -24, 13, 10);
      ctx.beginPath();
      ctx.arc(x - 9, -6, 7.5, 0, 6.283);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + 12, -4.5, 5, 0, 6.283);
      ctx.fill();
      ctx.restore();
    }
    tree(-168, 22, 17);
    tree(-134, 13, 11);
    house(-104, 34, 21);
    house(-64, 26, 28);
    ctx.fillRect(-30, -24, 60, 24);
    ctx.fillRect(-24, -40, 48, 16);
    ctx.fillRect(-18, -54, 36, 14);
    ctx.fillRect(-12, -66, 24, 12);
    ctx.fillRect(-6, -75, 12, 9);
    blob(0, -78, 3.6);
    ctx.beginPath();
    ctx.moveTo(0, -81);
    ctx.lineTo(0, -92);
    ctx.lineTo(9, -87);
    ctx.lineTo(0, -84);
    ctx.closePath();
    ctx.fill();
    house(44, 32, 22);
    house(86, 26, 18);
    var wx = 136,
      wy = -50;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(wx, 0);
    ctx.lineTo(wx, wy);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var k = 0; k < 9; k++) {
      var a = t * 1.5 + k * 0.698;
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + Math.cos(a) * 15, wy + Math.sin(a) * 15);
    }
    ctx.stroke();
    blob(wx, wy, 3);
    hay(-116, 10);
    hay(-84, 11);
    fence(-158, -122);
    tractor(112);
    palm(166, 44);
    tree(192, 22, 16);
    var fl = 0.55 + 0.45 * Math.sin(t * 2.1) * Math.sin(t * 0.7);
    ctx.fillStyle = 'rgba(255,200,112,' + (0.35 + 0.55 * fl).toFixed(2) + ')';
    ctx.fillRect(-68, -20, 4.5, 5.5);
    ctx.fillRect(-58, -20, 4.5, 5.5);
    ctx.fillRect(40, -15, 4, 5);
    ctx.fillRect(88, -12, 3.5, 4.5);
    ctx.restore();
  }

  function draw(dt) {
    if (!W || !H) return;
    var t = S.t,
      p = S.p,
      m = mood(p),
      i;
    var flash = 0,
      bolt = -1,
      boltId = 0;
    if (m.rain > 0.45) {
      var lcyc = (t + 1.3) % 5.8;
      boltId = Math.floor((t + 1.3) / 5.8);
      if (lcyc < 0.09) flash = 1 - lcyc / 0.09;
      else if (lcyc < 0.17) flash = 0;
      else if (lcyc < 0.27) flash = 0.85 * (1 - (lcyc - 0.17) / 0.1);
      if (lcyc < 0.55) bolt = rnd(boltId + 77);
    }
    /* sky */
    var sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, rgb(m.top));
    sky.addColorStop(0.5, rgb(m.mid));
    sky.addColorStop(1, rgb(m.bot));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    /* sun path + horizon glow */
    var horizon = H * 0.6;
    var nightT = clamp((p - 0.875) / 0.085, 0, 1);
    var st = clamp(p / 0.9, 0, 1);
    var sunX = W * (0.8 - 0.66 * st),
      sunY = horizon - Math.sin(st * Math.PI) * H * 0.44;
    var fade = clamp((0.915 - p) / 0.03, 0, 1);
    var sunA = clamp(S.rise, 0, 1) * fade * (1 - m.rain * 0.82);
    var sunYr = sunY + (1 - clamp(S.rise, 0, 1)) * H * 0.14;
    var gx = clamp(sunX, W * 0.08, W * 0.92);
    gx = gx + (W * 0.5 - gx) * nightT;
    var glowA = 0.52 * (1 - nightT * 0.62);
    var rg = ctx.createRadialGradient(
      gx,
      horizon + H * 0.04,
      0,
      gx,
      horizon + H * 0.04,
      Math.max(W, H) * 0.72
    );
    rg.addColorStop(0, rgb(m.glow, glowA));
    rg.addColorStop(0.35, rgb(m.glow, glowA * 0.34));
    rg.addColorStop(1, rgb(m.glow, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);

    /* stars */
    if (m.star > 0.02) {
      ctx.fillStyle = '#fff';
      for (i = 0; i < STARS.length; i++) {
        var s = STARS[i];
        var a = m.star * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph))) * (1 - s.y * 1.1);
        if (a <= 0.02) continue;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(s.x * W + S.mx * 4, s.y * H, s.r, 0, 6.283);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    /* milky way band on dark skies */
    if (m.star > 0.35) {
      ctx.save();
      ctx.translate(W * 0.5, H * 0.2);
      ctx.rotate(-0.5);
      var mwG = ctx.createLinearGradient(0, -H * 0.09, 0, H * 0.09);
      mwG.addColorStop(0, 'rgba(150,170,255,0)');
      mwG.addColorStop(0.5, 'rgba(170,185,255,' + (0.11 * m.star).toFixed(3) + ')');
      mwG.addColorStop(1, 'rgba(150,170,255,0)');
      ctx.fillStyle = mwG;
      ctx.fillRect(-W * 0.8, -H * 0.09, W * 1.6, H * 0.18);
      for (var mwi = 0; mwi < 34; mwi++) {
        var mwx = (rnd(mwi + 2701) - 0.5) * W * 1.5,
          mwy = (rnd(mwi + 2741) - 0.5) * H * 0.14;
        ctx.fillStyle =
          'rgba(235,240,255,' +
          (
            (0.25 + 0.5 * rnd(mwi + 2781)) *
            m.star *
            (0.5 + 0.5 * Math.sin(t * (0.8 + rnd(mwi + 2821)) + mwi))
          ).toFixed(3) +
          ')';
        ctx.beginPath();
        ctx.arc(mwx, mwy, 0.6 + rnd(mwi + 2861) * 1.1, 0, 6.283);
        ctx.fill();
      }
      ctx.restore();
    }

    /* shooting stars */
    if (m.star > 0.3) {
      var shp = (t + 1.7) % 4.6;
      if (shp < 0.5) {
        var shk = shp / 0.5,
          shId = Math.floor((t + 1.7) / 4.6);
        var shx = W * (0.86 - 0.42 * rnd(shId + 31) - shk * 0.24),
          shy = H * (0.06 + 0.14 * rnd(shId + 61) + shk * 0.12),
          shl = Math.min(W, H) * (0.09 + 0.05 * rnd(shId + 91));
        var shg = ctx.createLinearGradient(shx, shy, shx + shl, shy - shl * 0.5);
        shg.addColorStop(0, 'rgba(255,252,236,' + (0.95 * Math.sin(shk * Math.PI)).toFixed(3) + ')');
        shg.addColorStop(1, 'rgba(255,252,236,0)');
        ctx.strokeStyle = shg;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(shx, shy);
        ctx.lineTo(shx + shl, shy - shl * 0.5);
        ctx.stroke();
      }
    }

    /* dotted arc: the sun's path across the sky */
    if (fade > 0.02) {
      ctx.save();
      ctx.setLineDash([2, 11]);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = rgb(m.sun, 0.16 * fade);
      ctx.beginPath();
      for (var q = 0; q <= 48; q++) {
        var qt = q / 48,
          ax = W * (0.8 - 0.66 * qt),
          ay = horizon - Math.sin(qt * Math.PI) * H * 0.44 - H * 0.055;
        if (q === 0) ctx.moveTo(ax, ay);
        else ctx.lineTo(ax, ay);
      }
      ctx.stroke();
      ctx.restore();
    }

    /* rising sun: rotating rays, pulsing corona, gradient disc, lens flare */
    var bodyR = Math.min(W, H) * 0.048;
    if (sunA > 0.015) {
      var lowSun = 1 - Math.sin(st * Math.PI);
      var rayN = 18,
        rayR = Math.max(W, H) * (0.6 + lowSun * 0.28),
        rayA = sunA * (0.75 + lowSun * 0.55);
      ctx.save();
      ctx.translate(sunX, sunYr);
      ctx.rotate(Math.sin(t * 0.08) * 0.05 + t * 0.012);
      for (var k = 0; k < rayN; k++) {
        var ang = k * (6.283 / rayN);
        var ln =
          rayR *
          (0.55 + 0.45 * Math.abs(Math.sin(k * 2.399 + 0.7))) *
          (0.78 + 0.22 * Math.sin(t * 0.7 + k * 1.9));
        var wd = 0.028 + 0.03 * Math.abs(Math.sin(k * 1.7 + 0.3)) + 0.012 * Math.sin(t * 0.6 + k * 1.3);
        var gr = ctx.createLinearGradient(
          Math.cos(ang) * bodyR,
          Math.sin(ang) * bodyR,
          Math.cos(ang) * ln,
          Math.sin(ang) * ln
        );
        gr.addColorStop(0, rgb(mix(m.sun, [255, 255, 255], 0.35), 0.3 * rayA));
        gr.addColorStop(0.35, rgb(m.glow, 0.09 * rayA));
        gr.addColorStop(1, rgb(m.glow, 0));
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * bodyR, Math.sin(ang) * bodyR);
        ctx.lineTo(Math.cos(ang - wd) * ln, Math.sin(ang - wd) * ln);
        ctx.lineTo(Math.cos(ang + wd) * ln, Math.sin(ang + wd) * ln);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      var pulse = 0.5 + 0.5 * Math.sin(t * 1.7);
      var halo = ctx.createRadialGradient(sunX, sunYr, bodyR * 0.2, sunX, sunYr, bodyR * 9);
      halo.addColorStop(0, rgb(m.sun, 0.62 * sunA));
      halo.addColorStop(0.16, rgb(m.glow, 0.34 * sunA));
      halo.addColorStop(0.46, rgb(m.glow, 0.11 * sunA));
      halo.addColorStop(1, rgb(m.glow, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunYr, bodyR * 9, 0, 6.283);
      ctx.fill();
      ctx.strokeStyle = rgb(m.sun, (0.16 + 0.16 * pulse) * sunA);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sunX, sunYr, bodyR * (1.5 + pulse * 0.35), 0, 6.283);
      ctx.stroke();
      var dg = ctx.createRadialGradient(
        sunX - bodyR * 0.28,
        sunYr - bodyR * 0.28,
        bodyR * 0.08,
        sunX,
        sunYr,
        bodyR
      );
      dg.addColorStop(0, rgb(mix(m.sun, [255, 255, 255], 0.6), sunA));
      dg.addColorStop(0.62, rgb(m.sun, sunA));
      dg.addColorStop(1, rgb(mix(m.sun, m.glow, 0.8), sunA));
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(sunX, sunYr, bodyR, 0, 6.283);
      ctx.fill();
      var bloom = ctx.createRadialGradient(sunX, sunYr, bodyR * 0.4, sunX, sunYr, bodyR * 2.4);
      bloom.addColorStop(0, rgb([255, 250, 235], 0.55 * sunA));
      bloom.addColorStop(0.45, rgb(m.sun, 0.28 * sunA));
      bloom.addColorStop(1, rgb(m.sun, 0));
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(sunX, sunYr, bodyR * 2.4, 0, 6.283);
      ctx.fill();
      var ringP = (t * 0.22) % 1;
      for (var hri = 0; hri < 2; hri++) {
        var hrp = (ringP + hri * 0.5) % 1;
        ctx.strokeStyle = rgb(mix(m.sun, [255, 255, 255], 0.3), (1 - hrp) * 0.22 * sunA);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sunX, sunYr, bodyR * (2.1 + hrp * 4.6), 0, 6.283);
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(sunX, sunYr);
      ctx.scale(1, 0.075);
      var streak = ctx.createRadialGradient(0, 0, bodyR * 0.2, 0, 0, bodyR * 7.5);
      streak.addColorStop(0, rgb([255, 246, 225], 0.5 * sunA));
      streak.addColorStop(0.4, rgb(m.sun, 0.16 * sunA));
      streak.addColorStop(1, rgb(m.sun, 0));
      ctx.fillStyle = streak;
      ctx.beginPath();
      ctx.arc(0, 0, bodyR * 7.5, 0, 6.283);
      ctx.fill();
      ctx.restore();
      var fcx = W * 0.5,
        fcy = H * 0.52;
      for (var fi = 1; fi <= 4; fi++) {
        var fk = fi * 0.2,
          frx = sunX + (fcx - sunX) * fk,
          fry = sunYr + (fcy - sunYr) * fk;
        var frr = bodyR * (0.42 - fi * 0.07) * (1 + 0.15 * Math.sin(t * 1.3 + fi));
        ctx.fillStyle = rgb(mix(m.glow, [255, 255, 255], 0.35), 0.075 * sunA);
        ctx.beginPath();
        ctx.arc(frx, fry, frr, 0, 6.283);
        ctx.fill();
        ctx.strokeStyle = rgb([255, 240, 210], 0.07 * sunA);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(frx, fry, frr, 0, 6.283);
        ctx.stroke();
      }
    }

    /* moon rise at the end: climbs to the centre of the sky */
    if (nightT > 0.001) {
      var mRise = 1 - Math.pow(1 - nightT, 3);
      var mB = Math.min(W, H) * 0.05;
      var mX = W * 0.5 + Math.sin(t * 0.22) * 5;
      var mY = horizon + mB * 0.9 - (horizon + mB * 0.9 - H * 0.215) * mRise;
      var mAl = clamp(nightT * 1.6, 0, 1);
      for (var rj = 0; rj < 2; rj++) {
        var rp = (t * 0.2 + rj * 0.5) % 1;
        ctx.strokeStyle = rgb(mix(m.sun, [150, 185, 255], 0.55), (1 - rp) * 0.26 * mAl);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(mX, mY, mB * (1.25 + rp * 4.4), 0, 6.283);
        ctx.stroke();
      }
      var mg = ctx.createRadialGradient(mX, mY, mB * 0.25, mX, mY, mB * (7.5 + Math.sin(t * 1.1) * 0.5));
      mg.addColorStop(0, rgb([196, 210, 255], 0.44 * mAl));
      mg.addColorStop(0.3, rgb([140, 168, 255], 0.17 * mAl));
      mg.addColorStop(1, rgb([140, 168, 255], 0));
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mX, mY, mB * 8, 0, 6.283);
      ctx.fill();
      var md = ctx.createRadialGradient(mX - mB * 0.32, mY - mB * 0.36, mB * 0.08, mX, mY, mB);
      md.addColorStop(0, rgb([255, 252, 240], mAl));
      md.addColorStop(0.68, rgb([247, 238, 212], mAl));
      md.addColorStop(1, rgb([208, 200, 186], mAl));
      ctx.fillStyle = md;
      ctx.beginPath();
      ctx.arc(mX, mY, mB, 0, 6.283);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(mX, mY, mB, 0, 6.283);
      ctx.clip();
      ctx.fillStyle = rgb([172, 164, 156], 0.3 * mAl);
      var cr = [
        [-0.32, -0.22, 0.2],
        [0.24, 0.12, 0.15],
        [-0.06, 0.36, 0.13],
        [0.38, -0.3, 0.1],
        [-0.44, 0.2, 0.09],
        [0.06, -0.06, 0.08]
      ];
      for (var ci = 0; ci < cr.length; ci++) {
        ctx.beginPath();
        ctx.arc(mX + cr[ci][0] * mB, mY + cr[ci][1] * mB, cr[ci][2] * mB, 0, 6.283);
        ctx.fill();
      }
      ctx.restore();
      if (nightT > 0.5) {
        var ss = (t % 5.2) / 5.2;
        if (ss < 0.16) {
          var sk = ss / 0.16,
            sx0 = W * (0.12 + sk * 0.34),
            sy0 = H * (0.1 + sk * 0.16),
            tail = Math.min(W, H) * 0.09;
          var sg = ctx.createLinearGradient(sx0, sy0, sx0 + tail, sy0 - tail * 0.47);
          sg.addColorStop(0, rgb([255, 250, 232], 0.9 * (1 - sk)));
          sg.addColorStop(1, rgb([255, 250, 232], 0));
          ctx.strokeStyle = sg;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx0, sy0);
          ctx.lineTo(sx0 + tail, sy0 - tail * 0.47);
          ctx.stroke();
        }
      }
    }

    /* clouds: soft cumulus, lit top toward the sun, shaded base, storm darkening */
    var litBase = mix(mix(m.bot, [255, 252, 244], 0.62), m.sun, 0.4 * (1 - m.rain));
    var darkBase = mix(m.top, [28, 34, 60], 0.55);
    var cloudLit = mix(litBase, darkBase, m.rain * 0.82);
    var cloudDark = mix(darkBase, [20, 24, 44], m.rain * 0.4 + nightT * 0.3);
    var spr = cloudSprite(cloudLit, cloudDark),
      sprW = 360,
      sprH = 180;
    for (i = 0; i < CLOUDS.length; i++) {
      var c = CLOUDS[i];
      var cx = (((c.x + t * c.v) % 1.3) - 0.15) * W + S.mx * -14 * c.s;
      var cy = c.y * H + Math.sin(t * 0.1 + c.x * 9) * 4;
      var cw = sprW * c.s * 1.15,
        ch = sprH * c.s * 1.15;
      ctx.globalAlpha = c.a * (0.72 + m.rain * 0.22) * (1 - nightT * 0.28);
      var cbreath = 1 + Math.sin(t * 0.07 + c.x * 11) * 0.035;
      ctx.drawImage(spr, cx - (cw * cbreath) / 2, cy - ch / 2, cw * cbreath, ch);
    }
    /* high wispy cirrus streaks */
    for (i = 0; i < WISPS.length; i++) {
      var wp = WISPS[i];
      var wxp = (((wp.x + t * wp.v) % 1.4) - 0.2) * W;
      var ww = sprW * wp.s * 2.6,
        wh = sprH * wp.s * 0.62;
      ctx.globalAlpha = wp.a * (1 - nightT * 0.5) * (1 - m.rain * 0.4);
      ctx.drawImage(spr, wxp - ww / 2, wp.y * H - wh / 2, ww, wh);
    }
    ctx.globalAlpha = 1;

    /* birds: a loose flock in two lines */
    if (m.rain < 0.3 && nightT < 0.5) {
      ctx.strokeStyle = 'rgba(10,14,30,' + clamp(0.78 - m.star * 0.55, 0.22, 0.72).toFixed(2) + ')';
      ctx.lineCap = 'round';
      for (i = 0; i < BIRDS.length; i++) {
        var bd = BIRDS[i];
        var bspan = W + 300;
        var bx = ((t * 18 * bd.sp + bd.x * bspan) % bspan) - 150 + S.mx * -8 * bd.sz;
        var by = H * bd.y + Math.sin(t * 0.8 + bd.ph) * 7 + S.my * 5;
        var fl = Math.sin(t * (6.2 + bd.sp * 2) + bd.ph) * 7.5 * bd.sz;
        var bws = 9 * bd.sz;
        ctx.lineWidth = 1.5 * bd.sz;
        ctx.beginPath();
        ctx.moveTo(bx - bws, by - fl);
        ctx.quadraticCurveTo(bx - bws * 0.34, by - fl * 0.22 - 2, bx, by);
        ctx.quadraticCurveTo(bx + bws * 0.34, by - fl * 0.22 - 2, bx + bws, by - fl);
        ctx.stroke();
      }
    }
    /* storm lightning bolt */
    if (bolt >= 0 && flash > 0.02) {
      var bxp = W * (0.16 + 0.68 * bolt),
        by0 = H * 0.14,
        by1 = horizon + H * 0.04;
      ctx.save();
      ctx.strokeStyle = 'rgba(236,243,255,' + (0.4 + 0.55 * flash).toFixed(2) + ')';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(190,215,255,.95)';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.moveTo(bxp, by0);
      for (var bi = 1; bi <= 7; bi++) {
        ctx.lineTo(bxp + (rnd(boltId * 13 + bi) - 0.5) * W * 0.11, by0 + ((by1 - by0) * bi) / 7);
      }
      ctx.stroke();
      ctx.restore();
    }

    /* hills */
    var lift = clamp(S.vel * 130, -34, 34);
    var sh1 = p * W * 0.2 + S.mx * 6,
      sh2 = p * W * 0.42 + S.mx * 12,
      sh3 = p * W * 0.7 + S.mx * 20,
      sh4 = p * W * 1.05 + S.mx * 32;
    var far = mix(m.bot, m.top, 0.38),
      midc = mix(m.bot, m.top, 0.58),
      nearc = mix(m.bot, m.top, 0.78);
    layer(sh1, H * 0.665 + lift * 0.4, H * 0.06, 1.3, rgb(far), rgb(mix(far, m.top, 0.55)));
    var fgx = ((t * 0.02) % 1) * W * 1.4 - W * 0.2;
    var fogG = ctx.createLinearGradient(fgx - W * 0.45, 0, fgx + W * 0.45, 0);
    var fogA = 0.16 * (1 - m.rain * 0.4) * (0.6 + 0.4 * nightT);
    fogG.addColorStop(0, rgb(mix(m.bot, [255, 240, 220], 0.5), 0));
    fogG.addColorStop(0.5, rgb(mix(m.bot, [255, 240, 220], 0.5), fogA));
    fogG.addColorStop(1, rgb(mix(m.bot, [255, 240, 220], 0.5), 0));
    ctx.fillStyle = fogG;
    ctx.fillRect(0, H * 0.655 + lift * 0.4, W, H * 0.05);
    layer(sh2, H * 0.735 + lift * 0.7, H * 0.052, 4.1, rgb(midc), rgb(mix(midc, m.top, 0.45)));
    drawVillage(sh2, H * 0.735 + lift * 0.7, H * 0.052, 4.1, m, t, rgb(mix(nearc, m.top, 0.25)));
    layer(sh3, H * 0.805 + lift, H * 0.04, 7.7, rgb(nearc), rgb(mix(nearc, m.top, 0.35)));
    /* village pond with shimmering reflections */
    var pdSpan = W * 1.7;
    var pdx = ((((W * 0.74 - sh3 * 0.9) % pdSpan) + pdSpan) % pdSpan) - W * 0.35;
    if (pdx > -W * 0.25 && pdx < W * 1.02 && m.rain < 0.6) {
      var pdy = H * 0.848 + lift + H * 0.012,
        pdrx = W * 0.115,
        pdry = Math.max(5, H * 0.014);
      var pRef = mix(mix(m.bot, m.top, 0.25), [255, 226, 180], 0.28 * (1 - nightT * 0.6));
      var pdg = ctx.createLinearGradient(0, pdy - pdry, 0, pdy + pdry);
      pdg.addColorStop(0, rgb(mix(pRef, [255, 255, 255], 0.22), 0.82));
      pdg.addColorStop(1, rgb(mix(pRef, m.top, 0.5), 0.7));
      ctx.fillStyle = pdg;
      ctx.beginPath();
      ctx.ellipse(pdx, pdy, pdrx, pdry, 0, 0, 6.283);
      ctx.fill();
      ctx.strokeStyle = rgb(mix(m.glow, [255, 255, 255], 0.3), 0.16);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      for (var sri = 0; sri < 6; sri++) {
        var srp = 0.5 + 0.5 * Math.sin(t * (1.1 + sri * 0.27) + sri * 1.7);
        var srx = pdx + Math.sin(t * 0.5 + sri * 2.1) * pdrx * 0.42 + (sri - 2.5) * pdrx * 0.22;
        var sry = pdy + (rnd(sri + 3301) - 0.5) * pdry * 1.1;
        ctx.strokeStyle = rgb(mix(m.sun, [255, 255, 255], 0.5), 0.12 + 0.34 * srp * (1 - nightT * 0.45));
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(srx - pdrx * (0.12 + 0.14 * srp), sry);
        ctx.lineTo(srx + pdrx * (0.12 + 0.14 * srp), sry);
        ctx.stroke();
      }
    }

    /* field ground */
    var gTop = H * 0.845 + lift;
    var fieldC = mix([14, 40, 32], m.top, 0.42);
    var gg = ctx.createLinearGradient(0, gTop - H * 0.04, 0, H);
    gg.addColorStop(0, rgb(fieldC));
    gg.addColorStop(1, rgb(mix(fieldC, [4, 10, 20], 0.65)));
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.moveTo(-10, H + 2);
    for (var gx2 = -10; gx2 <= W + 10; gx2 += 16)
      ctx.lineTo(gx2, ridge(gx2 + sh4 * 0.35, gTop, H * 0.03, 11.3));
    ctx.lineTo(W + 10, H + 2);
    ctx.closePath();
    ctx.fill();

    /* crop stalks swaying in the wind */
    var sc = Math.max(0.7, H / 900),
      span = W * 1.3,
      tips = [];
    ctx.lineWidth = 2 * sc;
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgb(mix([104, 148, 86], m.glow, 0.16), 0.9);
    ctx.beginPath();
    for (i = 0; i < STALKS.length; i++) {
      var st = STALKS[i];
      var sx = ((((st.x * span - sh4) % span) + span) % span) - W * 0.12;
      var by2 = ridge(sx + sh4 * 0.35, gTop, H * 0.03, 11.3) + 10 + st.d * H * 0.13;
      var hh = st.h * H * 0.085 * sc;
      var sway =
        0.2 * Math.sin(t * 1.5 + sx * 0.0105 + st.ph) +
        0.07 * Math.sin(t * 3.3 + sx * 0.027 + st.ph * 2) +
        clamp(S.vel * 0.6, -0.25, 0.25);
      var tx = sx + Math.sin(sway) * hh,
        ty = by2 - Math.cos(sway) * hh;
      ctx.moveTo(sx, by2);
      ctx.quadraticCurveTo(sx + Math.sin(sway * 0.45) * hh * 0.55, by2 - hh * 0.55, tx, ty);
      tips.push([tx, ty, sway, hh, st.ear]);
    }
    ctx.stroke();
    ctx.fillStyle = rgb(mix([226, 190, 118], m.glow, 0.35), 0.92);
    for (i = 0; i < tips.length; i++) {
      var tp = tips[i];
      if (tp[4] < 0.3) continue;
      var ry = Math.min(10 * sc, tp[3] * 0.3);
      ctx.save();
      ctx.translate(tp[0], tp[1]);
      ctx.rotate(tp[2] * 1.15);
      ctx.beginPath();
      ctx.ellipse(0, -ry * 0.35, ry * 0.36, ry, 0, 0, 6.283);
      ctx.fill();
      ctx.restore();
    }

    /* foreground grass blades */
    ctx.strokeStyle = rgb(mix(mix([26, 58, 40], m.top, 0.3), [6, 14, 18], 0.2), 0.9);
    ctx.lineWidth = 2.2 * sc;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (var gbi = 0; gbi < 70; gbi++) {
      var gbxx =
        ((((rnd(gbi + 3501) * W * 1.25 - sh4 * 1.15) % (W * 1.25)) + W * 1.25) % (W * 1.25)) - W * 0.12;
      var gbh = (12 + rnd(gbi + 3541) * 20) * sc;
      var gbsw = Math.sin(t * 1.7 + gbxx * 0.02 + gbi) * 0.22 + clamp(S.vel * 0.5, -0.2, 0.2);
      ctx.moveTo(gbxx, H + 2);
      ctx.quadraticCurveTo(
        gbxx + Math.sin(gbsw * 0.5) * gbh * 0.4,
        H - gbh * 0.6,
        gbxx + Math.sin(gbsw) * gbh,
        H - gbh + 2
      );
    }
    ctx.stroke();

    /* butterflies around the crop */
    if (m.rain < 0.3 && nightT < 0.5) {
      for (var bfi = 0; bfi < BUTTER.length; bfi++) {
        var bf = BUTTER[bfi];
        var bfx = ((bf.x + Math.sin(t * 0.21 + bf.ph) * 0.12) * W * 1.1 - sh4 * 0.6) % (W * 1.1);
        if (bfx < 0) bfx += W * 1.1;
        var bfy = bf.y * H + Math.sin(t * 1.3 + bf.ph) * 16 + Math.sin(t * 0.5 + bf.ph * 2) * 10;
        var bfw = 0.35 + 0.65 * Math.abs(Math.sin(t * (9 + bf.sp * 4) + bf.ph));
        var bfc = bfi % 2 ? [255, 232, 170] : [250, 250, 240];
        ctx.save();
        ctx.translate(bfx, bfy);
        ctx.rotate(Math.sin(t * 0.9 + bf.ph) * 0.5 - 0.2);
        ctx.fillStyle = rgb(bfc, 0.88);
        ctx.beginPath();
        ctx.ellipse(-4.5 * bfw, -1, 5.2 * bfw, 7, -0.5, 0, 6.283);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(4.5 * bfw, -1, 5.2 * bfw, 7, 0.5, 0, 6.283);
        ctx.fill();
        ctx.fillStyle = 'rgba(120,90,60,.8)';
        ctx.fillRect(-0.8, -5, 1.6, 9);
        ctx.restore();
      }
    }

    /* drifting leaves and petals */
    for (var lfi = 0; lfi < LEAVES.length; lfi++) {
      var lf = LEAVES[lfi];
      var lfx = (((lf.x + t * lf.sp) % 1.2) - 0.1) * W;
      var lfy = lf.y * H + Math.sin(t * 0.9 + lf.ph) * 20 + Math.sin(t * 0.37 + lf.ph * 2) * 14;
      ctx.save();
      ctx.translate(lfx, lfy);
      ctx.rotate(t * lf.rot + lf.ph);
      ctx.fillStyle = rgb(
        lfi % 3 ? mix([226, 190, 118], m.glow, 0.3) : mix([143, 176, 86], m.glow, 0.2),
        0.62
      );
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.5 * lf.s, 2.6 * lf.s, 0, 0, 6.283);
      ctx.fill();
      ctx.restore();
    }

    /* fireflies and pollen */
    if (m.rain < 0.5) {
      for (i = 0; i < FLIES.length; i++) {
        var f = FLIES[i];
        var fx = f.x * W + Math.cos(t * f.sp * 0.7 + f.ph) * 24 + S.mx * 10;
        var fy = f.y * H + Math.sin(t * f.sp + f.ph) * 18;
        var tw = 0.5 + 0.5 * Math.sin(t * (1.2 + f.sp) + f.ph);
        var fa = (0.08 + 0.55 * m.star) * tw * (1 - m.rain * 1.6);
        if (fa <= 0.02) continue;
        var fc = f.k % 3 === 0 ? [166, 208, 120] : [255, 214, 140];
        ctx.fillStyle = rgb(fc, fa * 0.22);
        ctx.beginPath();
        ctx.arc(fx, fy, f.r * 4, 0, 6.283);
        ctx.fill();
        ctx.fillStyle = rgb(fc, fa);
        ctx.beginPath();
        ctx.arc(fx, fy, f.r, 0, 6.283);
        ctx.fill();
      }
    }

    /* rain */
    if (m.rain > 0.03) {
      var rn = Math.floor(RAIN.length * m.rain);
      ctx.strokeStyle = 'rgba(190,210,240,' + (0.3 * m.rain).toFixed(3) + ')';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (i = 0; i < rn; i++) {
        var r = RAIN[i];
        var ry2 = ((r.y + t * r.v * 0.75) % 1) * H;
        var rx = ((r.x + t * 0.02) % 1) * W - ry2 * 0.22;
        var rl = r.l * H * 0.9;
        ctx.moveTo(rx, ry2);
        ctx.lineTo(rx - rl * 0.22, ry2 + rl);
      }
      ctx.stroke();

      /* puddle ripples */
      var rpl = Math.floor(10 * m.rain);
      for (var rpi = 0; rpi < rpl; rpi++) {
        var rpx = rnd(rpi + 3701) * W,
          rpv = (t * (0.9 + rnd(rpi + 3741)) + rnd(rpi + 3781)) % 1;
        var rpy = H * (0.86 + rnd(rpi + 3821) * 0.1);
        ctx.strokeStyle = 'rgba(200,220,245,' + ((1 - rpv) * 0.34 * m.rain).toFixed(3) + ')';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(rpx, rpy, 4 + rpv * 20, (4 + rpv * 20) * 0.24, 0, 0, 6.283);
        ctx.stroke();
      }
    }

    /* wind swirls: show more when the page scrolls fast */
    var swA = clamp(0.18 + Math.abs(S.vel) * 2.4, 0.18, 0.9);
    if (m.rain < 0.7) {
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      for (var swi = 0; swi < SWIRLS.length; swi++) {
        var sw = SWIRLS[swi];
        var swx = (((t * sw.sp + sw.ph) % 1.5) - 0.25) * (W + 260) - 130;
        var swy = sw.y * H + Math.sin(t * 0.6 + sw.ph) * 10;
        var swl = W * sw.len;
        ctx.strokeStyle = rgb(mix(m.sun, [255, 255, 255], 0.4), 0.2 * swA);
        ctx.beginPath();
        ctx.moveTo(swx, swy);
        ctx.bezierCurveTo(swx + swl * 0.35, swy - 14, swx + swl * 0.6, swy + 14, swx + swl, swy - 2);
        ctx.stroke();
      }
    }

    /* lightning flash lights the whole scene */
    if (flash > 0.01) {
      ctx.fillStyle = 'rgba(204,222,255,' + (0.26 * flash).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    /* soft bottom vignette */
    var vg = ctx.createLinearGradient(0, H * 0.78, 0, H);
    vg.addColorStop(0, 'rgba(4,8,20,0)');
    vg.addColorStop(1, 'rgba(4,8,20,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, H * 0.78, W, H * 0.22);
  }
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, [2, 1.25, 1, 0.7][Pace.level]);
    W = window.innerWidth;
    H = window.innerHeight;
    cv.width = Math.max(1, Math.round(W * DPR));
    cv.height = Math.max(1, Math.round(H * DPR));
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (reduce) {
      S.rise = 1;
      S.p = S.target;
      draw(0);
    }
  }
  function loop(now) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    if (now - last < (window.Speed.level === 'balanced' ? 46 : Pace.level ? 28 : 0)) return;
    var dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    S.t += dt;
    S.riseT += dt;
    var rk = clamp((S.riseT - 1.9) / 3.4, 0, 1);
    S.rise = 1 - Math.pow(1 - rk, 3);
    S.p += (S.target - S.p) * Math.min(1, dt * 6);
    S.vel += ((S.target - S.prev) / Math.max(dt, 0.001) - S.vel) * Math.min(1, dt * 5);
    S.prev = S.target;
    S.mx += (S.tmx - S.mx) * Math.min(1, dt * 4);
    S.my += (S.tmy - S.my) * Math.min(1, dt * 4);
    if (!document.documentElement.classList.contains('greeting')) draw(dt);
  }
  function start() {
    if (running || reduce || document.hidden) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }
  // Light: the sky is a still picture. It is painted again when scrolling pauses, or once a
  // second on a long scroll, so the scroll itself stays smooth.
  var paintT = 0,
    painted = 0;
  function still() {
    paintT = 0;
    painted = Date.now();
    if (!reduce) return;
    S.rise = 1;
    S.p = S.target;
    draw(0);
  }
  setSceneP = function (p) {
    S.target = clamp(p, 0, 1);
    if (!reduce || Math.abs(S.target - S.p) < 0.006) return;
    if (paintT && Date.now() - painted > 1000) return;
    clearTimeout(paintT);
    paintT = setTimeout(still, 160);
  };
  on(window, 'speed:change', function () {
    if (reduce) {
      stop();
      resize();
    } else start();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop();
    else start();
  });
  on(
    window,
    'pointermove',
    function (e) {
      if (!W || !H) return;
      S.tmx = (e.clientX / W - 0.5) * 2;
      S.tmy = e.clientY / H - 0.5;
    },
    { passive: true }
  );
  on(window, 'resize', resize);
  on(window, 'pace:level', resize);
  resize();
  if (reduce) {
    S.rise = 1;
    S.p = S.target;
    draw(0);
  } else start();
})();
