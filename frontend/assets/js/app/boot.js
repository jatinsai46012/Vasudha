// Starts the page.

'use strict';

/* The village list (villages.js, about 1 MB) loads after the page so the form shows at once. */
function loadPlaceData() {
  function finish() {
    try {
      buildIndex();
    } catch (err) {
      if (window.console) console.error(err);
    }
    refreshSearch();
  }
  if (typeof RAW !== 'undefined' && typeof CITYRAW !== 'undefined') {
    setTimeout(finish, 60);
    return;
  }
  var s = document.createElement('script');
  s.src = 'assets/js/data/villages.js';
  s.async = true;
  s.onload = function () {
    setTimeout(finish, 0);
  };
  s.onerror = function () {
    $("#qErr").textContent = 'Could not load the place list. Check the internet connection and try again.';
  };
  document.head.appendChild(s);
}
function refreshSearch() {
  var q = $('#q');
  if (!q || !READY) return;
  var v = q.value;
  if (v.trim().length >= 2) {
    $('#qErr').textContent = '';
    renderAC(search(v, $('#dFilter').value));
  }
}

function boot() {
  loadPlaceData();
  var sel = $('#dFilter');
  while (sel.options.length > 1) sel.remove(1);
  DIST.forEach(function (d, i) {
    var o = el('option', null, d + (RAYALA[d] ? ' · Rayalaseema' : ' · Coastal'));
    o.value = String(i);
    sel.appendChild(o);
  });
  var fs = $('#fSoil');
  fs.textContent = '';
  SOIL.forEach(function (s, i) {
    var o = el('option', null, s.n + ' · ' + s.te);
    o.value = String(i);
    fs.appendChild(o);
  });

  var q = $('#q');
  q.addEventListener('input', function () {
    clearTimeout(acTimer);
    var v = q.value;
    if (v.trim().length < 2) {
      closeAC();
      $('#acCount').textContent = '';
      return;
    }
    acTimer = setTimeout(function () {
      if (!READY) {
        $('#qErr').textContent = 'Loading place index…';
        return;
      }
      $('#qErr').textContent = '';
      var res = search(v, $('#dFilter').value);
      renderAC(res);
      logSearch(v, res.length);
    }, 90);
  });
  q.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveAC(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveAC(-1);
    } else if (e.key === 'Enter') {
      if (acIdx >= 0 && acList[acIdx]) {
        e.preventDefault();
        pick(acList[acIdx]);
      } else if (acList.length === 1) {
        e.preventDefault();
        pick(acList[0]);
      } else if (q.value.trim().length >= 2 && !SELECTED) {
        e.preventDefault();
        $('#qErr').textContent = 'Pick a place from the list to continue.';
      }
    } else if (e.key === 'Escape') {
      closeAC();
    }
  });
  q.addEventListener('blur', function () {
    setTimeout(closeAC, 120);
  });
  $('#dFilter').addEventListener('change', function () {
    if (q.value.trim().length >= 2 && READY) renderAC(search(q.value, this.value));
  });

  $('#goWork').addEventListener('click', function () {
    if (!SELECTED) {
      $('#qErr').textContent = 'Search and select your village, town or city first.';
      q.focus();
      return;
    }
    var t = $('#work').getBoundingClientRect().top + (SC.on ? SC.cur : window.pageYOffset);
    window.scrollTo({ top: t - 6, behavior: RM ? 'auto' : 'smooth' });
  });
  $('#fForm').addEventListener('submit', submit);
  $('#btnTop').addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' });
  });

  $('#btnPerf').addEventListener('click', function () {
    PERF = !PERF;
    userPerf = true;
    applyModes();
    populate();
    if (PERF && SC.on) teardownScroll();
    else if (!PERF && !RM && !window.matchMedia('(hover:none)').matches) {
      teardownScroll();
      initScroll();
    }
    toast(PERF ? 'Lite mode · fewer particles, simpler lighting' : 'Cinematic mode · full motion');
  });
  $('#btnMotion').addEventListener('click', function () {
    RM = !RM;
    applyModes();
    populate();
    if (RM) {
      teardownScroll();
      document.querySelectorAll('.rv,.rv-mask,.crop').forEach(function (n) {
        n.classList.add('in');
      });
    } else if (!PERF && !window.matchMedia('(hover:none)').matches) {
      teardownScroll();
      initScroll();
    }
    toast(RM ? 'Motion reduced' : 'Motion restored');
  });
  mq.addEventListener('change', function (e) {
    RM = e.matches;
    applyModes();
    populate();
  });

  document.addEventListener('visibilitychange', function () {
    document.body.classList.toggle('paused', document.hidden);
    if (!document.hidden) kick();
  });
  document.addEventListener('contextmenu', function (e) {
    if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'SELECT') e.preventDefault();
  });
  document.addEventListener('dragstart', function (e) {
    e.preventDefault();
  });

  applyModes();
  populate();
  initMarq();
  initReveal();
  initTilt();
  initScroll();
  $('#hero').classList.add('lit');
}

/* gate */
window.addEventListener('load', function () {
  setTimeout(function () {
    try {
      boot();
    } catch (err) {
      var g = $('#gate');
      g.classList.add('off');
      $('#qErr').textContent = 'Scene failed to start — core advisory still works.';
      if (window.console) console.error(err);
    }
    var g = $('#gate'),
      gOpen = false;
    function openGate() {
      if (gOpen) return;
      gOpen = true;
      g.classList.add('off');
      setTimeout(function () {
        g.style.display = 'none';
        probe();
      }, 1000);
    }
    g.addEventListener('click', openGate); /* tap the splash to skip it */
    setTimeout(openGate, RM ? 150 : 2500);
  }, 40);
});
