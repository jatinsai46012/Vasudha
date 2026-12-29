// Water sources and seasons.

'use strict';

var WATER = {
  canal: { a: 4, n: 'Canal / river', r: 0.9 },
  bore: { a: 3, n: 'Borewell', r: 0.75 },
  tank: { a: 2.5, n: 'Tank / lift', r: 0.55 },
  rain: { a: 1.4, n: 'Rain-fed only', r: 0.32 }
};
var SEASON = {
  kharif: { n: 'Kharif', w: 'June – October', r: 'South-west monsoon' },
  rabi: { n: 'Rabi', w: 'October – February', r: 'North-east monsoon & residual moisture' },
  summer: { n: 'Summer', w: 'February – May', r: 'Irrigated only' }
};
