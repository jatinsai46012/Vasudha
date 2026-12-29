// The sky of the greeting and goodbye scenes: sunrise, noon, sunset or moonlight
// over the fields, with a marigold garland on top.
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var LOOK = {
    morning: {
      sky: ['#31457f', '#cf8478', '#ffd9a0'],
      orb: '#fff3c9',
      halo: '255,196,120',
      at: [0.27, 0.44],
      hill: ['#4d6f57', '#1f3a2b']
    },
    afternoon: {
      sky: ['#2a77be', '#83c3e6', '#ffeec2'],
      orb: '#fffef2',
      halo: '255,244,200',
      at: [0.5, 0.25],
      hill: ['#6da64a', '#2f6330']
    },
    evening: {
      sky: ['#2a1e56', '#bd5268', '#ffa25e'],
      orb: '#ffd592',
      halo: '255,142,72',
      at: [0.74, 0.55],
      hill: ['#46304c', '#1d1631']
    },
    night: {
      sky: ['#050a20', '#121b47', '#383c73'],
      orb: '#f6f2e2',
      halo: '172,192,255',
      at: [0.76, 0.27],
      hill: ['#17204a', '#090e24']
    }
  };

  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }
  function ease(k) {
    k = Math.max(0, Math.min(1, k));
    return k * k * (3 - 2 * k);
  }
  function sheet(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  // options.leaving: the sun or moon goes down and the stars come out
  window.DaySky = function (canvas, part, options) {
    var look = LOOK[part] || LOOK.morning,
      leaving = !!(options && options.leaving),
      g = canvas.getContext('2d');
    var W,
      H,
      ratio,
      back,
      dark,
      land,
      orb,
      glow,
      raf,
      last,
      t = 0;
    var stars = [],
      birds = [],
      lights = [],
      straws = [];

    function paintSky(colors) {
      var c = sheet(4, H),
        p = c.getContext('2d'),
        fill = p.createLinearGradient(0, 0, 0, H);
      fill.addColorStop(0, colors[0]);
      fill.addColorStop(0.55, colors[1]);
      fill.addColorStop(0.86, colors[2]);
      p.fillStyle = fill;
      p.fillRect(0, 0, 4, H);
      return c;
    }

    function paintLand() {
      land = sheet(W, H);
      var p = land.getContext('2d');
      [0, 1].forEach(function (n) {
        var y = H * (0.72 + n * 0.09);
        p.fillStyle = look.hill[n];
        p.beginPath();
        p.moveTo(0, H);
        for (var x = 0; x <= W + 8; x += 8)
          p.lineTo(
            x,
            y +
              Math.sin(x / (W * (0.17 + n * 0.08)) + n * 2.2) * H * 0.035 +
              Math.sin(x / (W * 0.06)) * H * 0.006
          );
        p.lineTo(W + 8, H);
        p.fill();
      });
      // furrows run to one point on the horizon
      p.strokeStyle = 'rgba(255,220,150,.13)';
      p.lineWidth = 1.4;
      for (var i = -14; i <= 14; i++) {
        p.beginPath();
        p.moveTo(W / 2 + i * W * 0.018, H * 0.83);
        p.lineTo(W / 2 + i * W * 0.13, H);
        p.stroke();
      }
      // a small house with a lamp in the window
      var hx = W * 0.16,
        hy = H * 0.745,
        s = Math.min(W, H) * 0.055;
      p.fillStyle = '#0d1122';
      p.fillRect(hx - s, hy - s * 0.9, s * 2, s * 1.1);
      p.beginPath();
      p.moveTo(hx - s * 1.35, hy - s * 0.86);
      p.lineTo(hx, hy - s * 1.9);
      p.lineTo(hx + s * 1.35, hy - s * 0.86);
      p.fill();
      land.lamp = [hx - s * 0.28, hy - s * 0.62, s * 0.56, s * 0.5];
    }

    function paintOrb() {
      var r = Math.min(W, H) * (part === 'night' ? 0.075 : 0.095);
      orb = sheet(r * 9, r * 9);
      orb.r = r;
      var p = orb.getContext('2d'),
        m = r * 4.5,
        fill = p.createRadialGradient(m, m, r * 0.8, m, m, m);
      fill.addColorStop(0, 'rgba(' + look.halo + ',.75)');
      fill.addColorStop(0.3, 'rgba(' + look.halo + ',.24)');
      fill.addColorStop(1, 'rgba(' + look.halo + ',0)');
      p.fillStyle = fill;
      p.fillRect(0, 0, m * 2, m * 2);
      p.fillStyle = look.orb;
      p.beginPath();
      p.arc(m, m, r, 0, TAU);
      p.fill();
      if (part === 'night') {
        p.fillStyle = 'rgba(150,150,170,.28)';
        [
          [-0.3, -0.2, 0.22],
          [0.25, 0.15, 0.3],
          [-0.1, 0.45, 0.16],
          [0.35, -0.4, 0.12]
        ].forEach(function (z) {
          p.beginPath();
          p.arc(m + z[0] * r, m + z[1] * r, z[2] * r, 0, TAU);
          p.fill();
        });
      }
      glow = sheet(48, 48);
      p = glow.getContext('2d');
      fill = p.createRadialGradient(24, 24, 0, 24, 24, 24);
      fill.addColorStop(0, 'rgba(255,248,210,1)');
      fill.addColorStop(0.25, 'rgba(255,214,120,.5)');
      fill.addColorStop(1, 'rgba(255,170,70,0)');
      p.fillStyle = fill;
      p.fillRect(0, 0, 48, 48);
    }

    function build() {
      if (window.BHFlowers) ['marigold', 'chamanthi'].forEach(window.BHFlowers.bake);
      ratio = Math.min(window.devicePixelRatio || 1, window.Pace && window.Pace.level ? 1 : 1.5);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width = Math.round(W * ratio);
      canvas.height = Math.round(H * ratio);
      back = paintSky(look.sky);
      dark = paintSky(['#02040f', '#080d28', '#1a1c45']);
      paintLand();
      paintOrb();
      var i;
      for (i = 0; i < 90; i++) stars.push([rnd(0, W), rnd(0, H * 0.66), rnd(0.6, 1.9), rnd(0, TAU)]);
      if (part !== 'night')
        for (i = 0; i < 9; i++)
          birds.push([i * 0.05 + rnd(0, 0.03), rnd(-0.05, 0.05), rnd(0, TAU), rnd(0.8, 1.25)]);
      for (i = 0; i < 22; i++) lights.push([rnd(0, W), rnd(H * 0.7, H * 0.97), rnd(0, TAU), rnd(5, 12)]);
      for (i = 0; i < Math.round(W / 11); i++)
        straws.push([i * 11 + rnd(-3, 3), rnd(0.07, 0.16) * H, rnd(0, TAU)]);
    }

    function garland(count) {
      var F = window.BHFlowers;
      if (!F) return;
      var kinds = ['marigold', 'chamanthi'],
        size = Math.max(20, Math.min(34, W * 0.036)),
        loops = Math.max(2, Math.round(W / 260)),
        each = Math.round((W / loops / size) * 1.35),
        total = loops * each;
      for (var i = 0; i <= total; i++) {
        var k = i / total;
        if (k > count) return;
        var pic = F.get(kinds[i % 2]);
        if (!pic) continue;
        var u = (k * loops) % 1,
          sag = Math.sin(Math.PI * u) * H * 0.11 + Math.sin(t * 1.5 + k * 9) * 3,
          fresh = Math.min(1, (count - k) * 14),
          frame = Math.min(pic.open - 1, Math.floor(fresh * pic.open)),
          wide = (size * pic.s) / (pic.r * 2);
        g.drawImage(
          pic.img,
          frame * pic.s,
          0,
          pic.s,
          pic.s,
          k * W - wide / 2,
          sag - size * 0.2 - wide / 2,
          wide,
          wide
        );
      }
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      t += dt;
      var down = leaving ? ease((t - 0.7) / 2) : 0,
        up = leaving ? 1 : ease(t / 1.7),
        starry = part === 'night' ? up : down,
        i,
        s;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.drawImage(back, 0, 0, W, H);
      if (down) {
        g.globalAlpha = down;
        g.drawImage(dark, 0, 0, W, H);
        g.globalAlpha = 1;
      }
      if (starry > 0.02) {
        g.fillStyle = '#fff6dc';
        for (i = 0; i < stars.length; i++) {
          s = stars[i];
          g.globalAlpha = starry * (0.45 + 0.5 * Math.sin(t * 2.4 + s[3]));
          if (g.globalAlpha > 0.03) g.fillRect(s[0], s[1], s[2], s[2]);
        }
        var fall = (t % 3.1) / 0.8;
        if (fall < 1 && t > 1) {
          g.globalAlpha = Math.sin(fall * Math.PI) * starry;
          g.strokeStyle = '#fff6dc';
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(W * (0.2 + fall * 0.34), H * (0.1 + fall * 0.17));
          g.lineTo(W * (0.13 + fall * 0.34), H * (0.065 + fall * 0.17));
          g.stroke();
        }
        g.globalAlpha = 1;
      }
      // the sun or moon travels on an arc
      var ox = W * (look.at[0] + (leaving ? down * 0.12 : (up - 1) * 0.2)),
        oy = H * (look.at[1] + (1 - up) * 0.55 + down * 0.75);
      if (part === 'afternoon' && down < 1) {
        g.save();
        g.translate(ox, oy);
        g.rotate(t * 0.12);
        g.fillStyle = 'rgba(255,248,214,.12)';
        for (i = 0; i < 12; i++) {
          g.rotate(TAU / 12);
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(W, -W * 0.06);
          g.lineTo(W, W * 0.06);
          g.fill();
        }
        g.restore();
      }
      g.drawImage(orb, ox - orb.width / 2, oy - orb.height / 2);
      // birds go out in the morning and home in the evening
      if (birds.length && down < 0.9) {
        g.strokeStyle = part === 'afternoon' ? 'rgba(20,40,70,.6)' : 'rgba(30,18,40,.75)';
        g.lineWidth = 2;
        g.lineCap = 'round';
        var fly = (t * 0.13) % 1.4,
          way = part === 'morning' ? 1 : -1;
        birds.forEach(function (b) {
          var x = W * (way > 0 ? fly - 0.25 + b[0] : 1.25 - fly - b[0]),
            y = H * (0.3 + b[1] - Math.abs(b[0] - 0.2) * 0.5) - fly * H * 0.08,
            flap = Math.sin(t * 9 + b[2]) * 6 * b[3],
            wing = 9 * b[3];
          g.beginPath();
          g.moveTo(x - wing, y - flap);
          g.quadraticCurveTo(x - wing * 0.3, y - 2, x, y + 2);
          g.quadraticCurveTo(x + wing * 0.3, y - 2, x + wing, y - flap);
          g.stroke();
        });
      }
      g.drawImage(land, 0, 0);
      if (down) {
        g.globalAlpha = down * 0.55;
        g.fillStyle = '#02040f';
        g.fillRect(0, H * 0.69, W, H * 0.31);
        g.globalAlpha = 1;
      }
      // the lamp in the house: lit after sunset, blown out at the very end of a goodbye
      var lamp = part === 'night' || part === 'evening' ? 1 : down;
      if (leaving && t > 3.5) lamp *= 1 - ease((t - 3.5) / 0.35);
      if (lamp > 0.02) {
        var L = land.lamp;
        g.globalAlpha = lamp;
        g.fillStyle = '#ffcf6e';
        g.fillRect(L[0], L[1], L[2], L[3]);
        g.globalAlpha = lamp * (0.6 + 0.08 * Math.sin(t * 11));
        g.drawImage(glow, L[0] + L[2] / 2 - 44, L[1] + L[3] / 2 - 44, 88, 88);
        g.globalAlpha = 1;
      }
      if (starry > 0.1 || part === 'evening')
        lights.forEach(function (p) {
          var on = Math.max(0, Math.sin(t * 1.6 + p[2])) * Math.max(starry, 0.7);
          if (on < 0.05) return;
          g.globalAlpha = on;
          g.drawImage(
            glow,
            p[0] + Math.sin(t * 0.7 + p[2]) * 22 - p[3],
            p[1] + Math.cos(t * 0.9 + p[2]) * 12 - p[3],
            p[3] * 2,
            p[3] * 2
          );
        });
      g.globalAlpha = 1;
      g.strokeStyle = down > 0.5 || part === 'night' ? '#0a0f22' : look.hill[1];
      g.lineWidth = 2;
      g.beginPath();
      straws.forEach(function (p) {
        var bend = Math.sin(t * 1.7 + p[0] * 0.012 + p[2] * 0.3) * 9;
        g.moveTo(p[0], H + 2);
        g.quadraticCurveTo(p[0], H - p[1] * 0.6, p[0] + bend, H - p[1] * up);
      });
      g.stroke();
      garland(leaving ? 1.1 - ease((t - 2.6) / 1.4) * 1.2 : ease((t - 0.25) / 1.5) * 1.1);
    }

    return {
      start: function () {
        build();
        raf = requestAnimationFrame(frame);
      },
      stop: function () {
        cancelAnimationFrame(raf);
      }
    };
  };
})();
