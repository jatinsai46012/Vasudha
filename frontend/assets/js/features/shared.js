// Things the feature files share: server address, district centres and alert colours.

'use strict';

var API = (window.__BH_API__ || '') + '/api';

// District centres (lat,lon) for the 28 ap districts (indexed to dist list)
var CENTRES = [
  [18.15, 82.25],
  [17.69, 83.0],
  [14.68, 77.6],
  [13.83, 78.72],
  [15.9, 80.47],
  [13.22, 79.1],
  [16.55, 82.13],
  [17.0, 81.78],
  [16.71, 81.1],
  [16.31, 80.44],
  [16.99, 82.24],
  [16.18, 81.13],
  [15.83, 78.05],
  [15.73, 79.27],
  [15.48, 78.48],
  [16.51, 80.65],
  [16.35, 79.98],
  [18.78, 83.43],
  [17.25, 81.65],
  [15.51, 79.98],
  [14.44, 79.99],
  [14.16, 77.79],
  [18.3, 83.9],
  [13.63, 79.42],
  [17.69, 83.22],
  [18.12, 83.42],
  [16.72, 81.4],
  [14.47, 78.82]
];
var DIST_LIST = [
  'Alluri Sitharama Raju',
  'Anakapalli',
  'Ananthapuramu',
  'Annamayya',
  'Bapatla',
  'Chittoor',
  'Dr. B. R. Ambedkar Konaseema',
  'East Godavari',
  'Eluru',
  'Guntur',
  'Kakinada',
  'Krishna',
  'Kurnool',
  'Markapuram',
  'Nandyal',
  'NTR',
  'Palnadu',
  'Parvathipuram Manyam',
  'Polavaram',
  'Prakasam',
  'SPSR Nellore',
  'Sri Sathya Sai',
  'Srikakulam',
  'Tirupati',
  'Visakhapatnam',
  'Vizianagaram',
  'West Godavari',
  'YSR Kadapa'
];
var LEVELS = { severe: '#c2512f', warning: '#e0a352', watch: '#d9c891', calm: '#7cc27f', none: '#e3d4b6' };
function on(sel, ev, fn) {
  var els = document.querySelectorAll(sel);
  els.forEach(function (e) {
    e.addEventListener(ev, fn);
  });
}
