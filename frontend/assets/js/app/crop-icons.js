// Line drawings for the crop cards.

'use strict';

// Crop icon art
var ICONS = {
  Paddy: { type: 'grain', stalk: '#5f9b43', head: '#e8c46a' },
  Cotton: { type: 'boll', stalk: '#6aa84f', head: '#f8f1e4' },
  Groundnut: { type: 'ground', stalk: '#6aa84f', head: '#c2924f' },
  Maize: { type: 'cob', stalk: '#5f9b43', head: '#e8c46a' },
  'Bengal gram': { type: 'pod', stalk: '#6aa84f', head: '#8fb056' },
  'Red gram': { type: 'pod', stalk: '#5f9b43', head: '#c9a227', tall: true },
  'Black gram': { type: 'pod', stalk: '#5f9b43', head: '#4a3f2c' },
  'Green gram': { type: 'pod', stalk: '#6aa84f', head: '#7bbf4a' },
  Chilli: { type: 'pepper', stalk: '#5f9b43', head: '#c2512f' },
  Turmeric: { type: 'leaf', stalk: '#5f9b43', head: '#e8c46a' },
  Sugarcane: { type: 'cane', stalk: '#8fb056', head: '#e8c46a' },
  Banana: { type: 'tree', stalk: '#5f9b43', fruit: '#ffc46b' },
  Mango: { type: 'tree', stalk: '#3f6b2c', fruit: '#ff9d5c' },
  Sunflower: { type: 'sun', stalk: '#5f9b43', head: '#ffc46b' },
  Jowar: { type: 'grain', stalk: '#8fb056', head: '#c9a227' },
  Bajra: { type: 'spike', stalk: '#6aa84f', head: '#e8c46a' },
  Sesame: { type: 'pod', stalk: '#8fb056', head: '#d8cf9a', small: true },
  Tobacco: { type: 'leaf', stalk: '#3f6b2c', head: '#8fb056' },
  Coconut: { type: 'palm', stalk: '#8a5a33', fruit: '#caa06a' },
  Cashew: { type: 'tree', stalk: '#5f9b43', fruit: '#ff7a3d' },
  'Oil palm': { type: 'palm', stalk: '#5f9b43', fruit: '#c2512f' },
  Ragi: { type: 'finger', stalk: '#5f9b43', head: '#8a5a33' },
  Onion: { type: 'bulb', stalk: '#6aa84f', head: '#a9689a' },
  Tomato: { type: 'vine', stalk: '#5f9b43', fruit: '#ff5a3d' }
};
function cropArt(name, delay) {
  var cfg = ICONS[name] || { type: 'grain', stalk: '#6aa84f', head: '#e8c46a' };
  var svg = svgEl('svg', { viewBox: '0 0 44 40', width: '40', height: '40', 'aria-hidden': 'true' });
  var g = svgEl('g', {});
  if (!RM) {
    g.setAttribute('class', 'grown');
    g.style.animationDelay = (delay || 0) + 's';
  }
  svg.appendChild(g);
  g.appendChild(
    svgEl('path', { d: 'M22 38V14', stroke: cfg.stalk, 'stroke-width': '2.6', 'stroke-linecap': 'round' })
  );
  var i, o;
  switch (cfg.type) {
    case 'grain':
      for (i = 0; i < 5; i++) {
        var t = i / 4,
          x = 22 + t * 10,
          y = 14 + t * 18;
        g.appendChild(
          svgEl('ellipse', {
            cx: x + 4,
            cy: y,
            rx: '3',
            ry: '1.8',
            fill: cfg.head,
            transform: 'rotate(' + (30 + t * 20) + ' ' + x + ' ' + y + ')'
          })
        );
      }
      break;
    case 'spike':
      g.appendChild(svgEl('ellipse', { cx: '22', cy: '10', rx: '3.4', ry: '9', fill: cfg.head }));
      break;
    case 'cob':
      g.appendChild(svgEl('path', { d: 'M18 8l4-4 4 4v14a4 4 0 0 1-8 0Z', fill: cfg.head }));
      g.appendChild(
        svgEl('path', {
          d: 'M14 12c2-4 5-6 8-6',
          stroke: cfg.stalk,
          'stroke-width': '2',
          fill: 'none',
          'stroke-linecap': 'round'
        })
      );
      break;
    case 'finger':
      [-26, -13, 0, 13, 26].forEach(function (ang) {
        g.appendChild(
          svgEl('path', {
            d: 'M22 14c0 0 2 10 0 16',
            stroke: cfg.head,
            'stroke-width': '2.2',
            'stroke-linecap': 'round',
            fill: 'none',
            transform: 'rotate(' + ang + ' 22 14)'
          })
        );
      });
      break;
    case 'boll':
      [
        [-6, 0],
        [6, 0],
        [0, -6]
      ].forEach(function (o) {
        g.appendChild(
          svgEl('circle', { cx: 22 + o[0], cy: 12 + o[1], r: '6', fill: cfg.head, stroke: 'rgba(0,0,0,.12)' })
        );
      });
      break;
    case 'ground':
      g.appendChild(
        svgEl('path', {
          d: 'M22 14c-8 2-10 4-8 4M22 14c8 2 10 4 8 4',
          stroke: cfg.stalk,
          'stroke-width': '1.8',
          fill: 'none'
        })
      );
      [
        [-9, 20],
        [9, 20],
        [0, 24]
      ].forEach(function (o) {
        g.appendChild(svgEl('ellipse', { cx: 22 + o[0], cy: o[1], rx: '4', ry: '2.6', fill: cfg.head }));
      });
      break;
    case 'pod':
      var n = cfg.small ? 4 : 3,
        r = cfg.small ? 2 : 2.6;
      for (i = 0; i < n; i++) {
        var y2 = 16 + i * (cfg.tall ? 6 : 5);
        g.appendChild(svgEl('ellipse', { cx: i % 2 ? 27 : 17, cy: y2, rx: r, ry: r * 1.5, fill: cfg.head }));
      }
      break;
    case 'pepper':
      [
        [-6, 14],
        [3, 16],
        [-1, 22]
      ].forEach(function (o) {
        g.appendChild(
          svgEl('path', {
            d: 'M22 ' + o[1] + 'q' + (o[0] > 0 ? 3 : -3) + ' 6 0 12',
            stroke: cfg.head,
            'stroke-width': '3',
            'stroke-linecap': 'round',
            fill: 'none'
          })
        );
      });
      break;
    case 'leaf':
      [-1, 1].forEach(function (s) {
        g.appendChild(
          svgEl('path', {
            d: 'M22 16c' + 10 * s + ' -2 ' + 16 * s + ' 6 ' + 6 * s + ' 16',
            fill: cfg.head,
            opacity: '.9'
          })
        );
      });
      break;
    case 'cane':
      for (i = 0; i < 4; i++)
        g.appendChild(
          svgEl('line', {
            x1: '18',
            x2: '26',
            y1: 14 + i * 6,
            y2: 14 + i * 6,
            stroke: cfg.stalk,
            'stroke-width': '1.4',
            opacity: '.5'
          })
        );
      g.appendChild(
        svgEl('path', {
          d: 'M22 14c-6-4-6-10 0-14',
          stroke: cfg.head,
          'stroke-width': '2',
          'stroke-linecap': 'round',
          fill: 'none'
        })
      );
      break;
    case 'tree':
      g.appendChild(svgEl('circle', { cx: '22', cy: '12', r: '10', fill: cfg.stalk, opacity: '.85' }));
      [
        [-4, -2],
        [5, 3],
        [-2, 6]
      ].forEach(function (o) {
        g.appendChild(svgEl('circle', { cx: 22 + o[0], cy: 12 + o[1], r: '2.6', fill: cfg.fruit }));
      });
      break;
    case 'palm':
      [-40, -16, 16, 40].forEach(function (ang) {
        g.appendChild(
          svgEl('path', {
            d: 'M22 14c0 0 10-2 14-8',
            stroke: cfg.stalk,
            'stroke-width': '2',
            'stroke-linecap': 'round',
            fill: 'none',
            transform: 'rotate(' + ang + ' 22 14)'
          })
        );
      });
      [
        [-5, 16],
        [5, 18],
        [0, 22]
      ].forEach(function (o) {
        g.appendChild(svgEl('circle', { cx: 22 + o[0], cy: o[1], r: '3', fill: cfg.fruit }));
      });
      break;
    case 'sun':
      for (i = 0; i < 10; i++) {
        var ang2 = i * 36;
        g.appendChild(
          svgEl('ellipse', {
            cx: '22',
            cy: '6',
            rx: '2',
            ry: '5',
            fill: cfg.head,
            transform: 'rotate(' + ang2 + ' 22 14)'
          })
        );
      }
      g.appendChild(svgEl('circle', { cx: '22', cy: '14', r: '5', fill: '#6b4326' }));
      break;
    case 'bulb':
      g.appendChild(svgEl('path', { d: 'M16 22c0-8 12-8 12 0s-5 10-6 10-6-2-6-10Z', fill: cfg.head }));
      g.appendChild(
        svgEl('path', {
          d: 'M22 12c-3-4-2-9 0-11M22 12c3-4 2-9 0-11',
          stroke: cfg.stalk,
          'stroke-width': '1.8',
          fill: 'none',
          'stroke-linecap': 'round'
        })
      );
      break;
    case 'vine':
      [
        [-6, 16],
        [6, 18],
        [0, 24]
      ].forEach(function (o) {
        g.appendChild(svgEl('circle', { cx: 22 + o[0], cy: o[1], r: '3.4', fill: cfg.fruit }));
      });
      g.appendChild(
        svgEl('path', {
          d: 'M22 14c-6 2-8 6-6 10M22 14c6 2 8 8 4 12',
          stroke: cfg.stalk,
          'stroke-width': '1.6',
          fill: 'none'
        })
      );
      break;
  }
  return svg;
}
