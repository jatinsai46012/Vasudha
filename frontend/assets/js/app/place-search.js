// Village search box, selected place and the pin on the map.

'use strict';

// Autocomplete
var SELECTED = null,
  acList = [],
  acIdx = -1,
  acTimer = 0;
function renderAC(items) {
  var ul = $('#ac');
  ul.textContent = '';
  acList = items;
  acIdx = -1;
  if (!items.length) {
    ul.appendChild(el('li', 'ac-empty', 'No place matched. Check spelling or clear the district filter.'));
    ul.classList.add('open');
    $('#q').setAttribute('aria-expanded', 'true');
    return;
  }
  var frag = document.createDocumentFragment();
  items.forEach(function (p, i) {
    var li = el('li');
    li.setAttribute('role', 'option');
    li.setAttribute('id', 'ac' + i);
    li.setAttribute('aria-selected', 'false');
    li.appendChild(el('span', 'nm', p.n));
    var m = el('span', 'mt');
    m.appendChild(el('span', 'kind', p.k));
    m.appendChild(document.createTextNode(' · ' + DIST[p.d]));
    li.appendChild(m);
    li.addEventListener('mousedown', function (ev) {
      ev.preventDefault();
      pick(p);
    });
    frag.appendChild(li);
  });
  ul.appendChild(frag);
  ul.classList.add('open');
  $('#q').setAttribute('aria-expanded', 'true');
  $('#acCount').textContent = items.length + (items.length === 40 ? '+ matches' : ' matches');
}
function closeAC() {
  $('#ac').classList.remove('open');
  $('#q').setAttribute('aria-expanded', 'false');
  $('#q').removeAttribute('aria-activedescendant');
  acIdx = -1;
}
function moveAC(d) {
  var ul = $('#ac');
  if (!acList.length) return;
  var lis = ul.querySelectorAll('li[role=option]');
  if (!lis.length) return;
  if (acIdx >= 0 && lis[acIdx]) lis[acIdx].setAttribute('aria-selected', 'false');
  acIdx = (acIdx + d + lis.length) % lis.length;
  lis[acIdx].setAttribute('aria-selected', 'true');
  lis[acIdx].scrollIntoView({ block: 'nearest' });
  $('#q').setAttribute('aria-activedescendant', 'ac' + acIdx);
}
function pick(p) {
  SELECTED = p;
  closeAC();
  logEv('select', { place: p.n, kind: p.k, district: DIST[p.d], division: p.dv });
  window.BH_LAST_DISTRICT = DIST[p.d];
  window.BH_LAST_PLACE = p;
  $('#q').value = p.n;
  $('#qErr').textContent = '';
  $('#fPlace').value = p.n + ' · ' + DIST[p.d] + ' district';
  $('#fSoil').value = String(p.s);
  strip(p);
  movePin(p);
  toast(p.n + ' selected · soil reads ' + SOIL[p.s].n);
  loadWeather(p);
  try {
    WP.onPlace(p);
  } catch (e) {
    if (window.console) console.error(e);
  }
}
function strip(p) {
  var s = $('#selStrip');
  s.textContent = '';
  var items = [
    ['Place', p.n],
    ['Type', p.k],
    ['District', DIST[p.d]],
    ['Former district (2011)', DIST11[p.o]],
    ['Division', p.dv],
    ['Region', RAYALA[DIST[p.d]] ? 'Rayalaseema' : 'Coastal Andhra'],
    ['Soil group', SOIL[p.s].n],
    ['Coordinates', p.la.toFixed(4) + '°N, ' + p.lo.toFixed(4) + '°E']
  ];
  items.forEach(function (it) {
    if (!it[1]) return;
    var t = el('span', 'tag');
    t.appendChild(document.createTextNode(it[0] + ' '));
    t.appendChild(el('b', null, it[1]));
    s.appendChild(t);
  });
}
function movePin(p) {
  var x = (p.lo - MAP.bounds[0]) * MAP.sx,
    y = MAP.H - (p.la - MAP.bounds[1]) * MAP.sy;
  var g = $('#pinGrp');
  g.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')');
  g.classList.add('on');
  var pin = $('#pin');
  pin.classList.remove('pin-drop');
  void pin.offsetWidth;
  if (!RM) pin.classList.add('pin-drop');
  document.querySelectorAll('#mapDistricts path').forEach(function (n) {
    var on = n.getAttribute('data-d') === String(p.d);
    n.setAttribute('fill', on ? '#ffcf6b' : n.getAttribute('data-f'));
  });
  if (window.APMap) APMap.mark(x, y, p.n, p.d);
  $('#mapCoord').textContent = p.la.toFixed(3) + 'N ' + p.lo.toFixed(3) + 'E';
}
