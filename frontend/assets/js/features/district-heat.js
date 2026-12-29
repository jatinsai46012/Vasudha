// Colours the district map with live conditions.

'use strict';

// District heat map
var heatBtn = document.getElementById('bhHeatBtn');
var heatPanel = document.getElementById('bhHeatPanel');
var heatBody = document.getElementById('bhHeatBody');
var heatCache = { ts: 0, items: null };
function heatLevelFor(cur, daily) {
  var lvl = 'calm',
    title = 'Calm';
  var wc = cur && cur.weather_code;
  if ([95, 96, 99].indexOf(wc) >= 0) {
    return { level: 'severe', title: 'Thunderstorm now' };
  }
  if (cur && cur.temperature_2m >= 40) {
    lvl = 'severe';
    title = 'Heatwave ' + Math.round(cur.temperature_2m) + '°';
  }
  if (daily) {
    for (var i = 0; i < Math.min(3, daily.time.length); i++) {
      if ([95, 96, 99].indexOf(daily.weather_code[i]) >= 0) {
        return { level: 'severe', title: 'Storm ahead' };
      }
      if ((daily.precipitation_sum[i] || 0) >= 50) {
        lvl = lvl === 'severe' ? 'severe' : 'warning';
        title = 'Heavy rain';
      } else if ((daily.precipitation_sum[i] || 0) >= 20 && lvl === 'calm') {
        lvl = 'warning';
        title = 'Rain likely';
      }
      if (daily.wind_gusts_10m_max && daily.wind_gusts_10m_max[i] >= 50 && lvl !== 'severe') {
        lvl = 'warning';
        title = 'Strong wind';
      }
      if ((daily.temperature_2m_max[i] || 0) >= 40 && lvl !== 'severe') {
        lvl = 'warning';
        title = 'Heat stress';
      }
    }
  }
  return { level: lvl, title: title };
}
function fetchDistrict(i) {
  var c = CENTRES[i];
  var url =
    'https://api.open-meteo.com/v1/forecast?latitude=' +
    c[0] +
    '&longitude=' +
    c[1] +
    '&current=temperature_2m,weather_code' +
    '&daily=weather_code,temperature_2m_max,precipitation_sum,wind_gusts_10m_max' +
    '&timezone=auto&forecast_days=3';
  return fetch(url)
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP');
      return r.json();
    })
    .then(function (j) {
      var s = heatLevelFor(j.current, j.daily);
      return {
        i: i,
        name: DIST_LIST[i],
        level: s.level,
        title: s.title,
        temp: j.current && j.current.temperature_2m
      };
    })
    .catch(function () {
      return { i: i, name: DIST_LIST[i], level: 'none', title: 'No data' };
    });
}
function paintMap(items) {
  var paths = document.querySelectorAll('#mapDistricts path[data-d]');
  var byIdx = {};
  items.forEach(function (it) {
    byIdx[it.i] = it;
  });
  paths.forEach(function (p) {
    var d = parseInt(p.getAttribute('data-d'), 10);
    var it = byIdx[d];
    if (!it) {
      p.setAttribute('fill', LEVELS.none);
      return;
    }
    p.setAttribute('fill', LEVELS[it.level] || LEVELS.none);
    p.setAttribute('stroke-opacity', '0.9');
    // add title tooltip
    var titleEl = p.querySelector('title');
    if (titleEl) {
      titleEl.textContent = it.name + ' · ' + it.title;
    }
  });
}
function renderHeatList(items) {
  heatBody.textContent = '';
  var order = { severe: 0, warning: 1, watch: 2, calm: 3, none: 4 };
  items
    .slice()
    .sort(function (a, b) {
      return order[a.level] - order[b.level] || a.name.localeCompare(b.name);
    })
    .forEach(function (it) {
      var row = document.createElement('div');
      row.className = 'row ' + it.level;
      row.setAttribute('data-testid', 'heat-row-' + it.i);
      var left = document.createElement('span');
      left.textContent = it.name;
      var right = document.createElement('span');
      right.textContent = it.title + (it.temp != null ? ' · ' + Math.round(it.temp) + '°' : '');
      row.appendChild(left);
      row.appendChild(right);
      heatBody.appendChild(row);
    });
}
function runHeat() {
  heatPanel.style.display = 'block';
  heatBody.innerHTML = '<div class="bh-heat-loading">Reading live conditions for 28 districts…</div>';
  if (heatCache.items && Date.now() - heatCache.ts < 10 * 60 * 1000) {
    paintMap(heatCache.items);
    renderHeatList(heatCache.items);
    return;
  }
  var jobs = CENTRES.map(function (_, i) {
    return fetchDistrict(i);
  });
  Promise.all(jobs).then(function (items) {
    heatCache = { ts: Date.now(), items: items };
    paintMap(items);
    renderHeatList(items);
  });
}
if (heatBtn) heatBtn.addEventListener('click', runHeat);
