// VASUDHA pages: glass bar behaviour
(function () {
  'use strict';
  var nav = document.getElementById('bhNav');
  if (!nav) return;
  var body = document.body;
  body.classList.add('bh-auth');
  var pill = document.getElementById('bhPill');
  var row = document.getElementById('bhTabs');
  var tabs = Array.prototype.slice.call(nav.querySelectorAll('.bh-tab'));
  var keys = ['hero', 'chapters', 'work', 'out', 'wplan', 'kisan'];
  var cur = '',
    hot = null,
    stayUntil = 0;
  function reduceM() {
    return window.Speed.calm.matches;
  }
  function topOf(el) {
    return el.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop || 0);
  }
  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('err');
    t.classList.add('on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      t.classList.remove('on');
    }, 3400);
  }
  function visible(el) {
    return el && getComputedStyle(el).display !== 'none';
  }
  /* the liquid pill: under the cursor while you choose, otherwise on the page you are on.
     The front edge runs ahead and the back edge follows, so the glass stretches as it moves. */
  function movePill() {
    var to = hot || row.querySelector('.bh-tab.on');
    if (!to || !pill) return;
    var l = to.offsetLeft,
      r = row.clientWidth - l - to.offsetWidth,
      was = parseFloat(pill.style.getPropertyValue('--pl')) || 0;
    pill.classList.remove('l', 'r');
    if (Math.abs(l - was) > 2) pill.classList.add(l > was ? 'r' : 'l');
    pill.style.setProperty('--pl', l + 'px');
    pill.style.setProperty('--pr', r + 'px');
    pill.classList.add('on');
  }
  function setActive(key) {
    if (key === cur) return;
    cur = key;
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-go') === key;
      t.classList.toggle('on', on);
      if (on) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
    movePill();
  }
  function detect() {
    var y =
      (window.pageYOffset || document.documentElement.scrollTop || 0) + (window.innerHeight || 0) * 0.38;
    var found = 'hero';
    for (var i = 0; i < keys.length; i++) {
      var el = document.getElementById(keys[i]);
      if (!visible(el)) continue;
      if (topOf(el) <= y) found = keys[i];
    }
    setActive(found);
  }
  /* step aside while reading down, come back on the way up */
  var lastY = window.pageYOffset || 0,
    sum = 0;
  // Several scripts watch the class of <body>. Write it only when it really changes:
  // writing it on every scroll step made the footer and the story pictures repaint.
  function aside(on) {
    if (body.classList.contains('bh-nav-up') !== on) body.classList.toggle('bh-nav-up', on);
  }
  function tuck() {
    var y = window.pageYOffset || 0,
      d = y - lastY;
    lastY = y;
    if (d > 0 !== sum > 0) sum = 0;
    sum += d;
    if (
      y < 160 ||
      Date.now() < stayUntil ||
      (nav.contains(document.activeElement) && document.activeElement.matches(':focus-visible'))
    )
      return aside(false);
    if (sum > 40) aside(true);
    else if (sum < -24) aside(false);
  }
  document.addEventListener(
    'pointermove',
    function (e) {
      if (e.pointerType !== 'touch' && e.clientY < 84) {
        stayUntil = Date.now() + 500;
        aside(false);
      }
    },
    { passive: true }
  );
  // the page scrolls to the results by itself: keep the menu in sight
  window.addEventListener('bh:analysis', function () {
    stayUntil = Date.now() + 7000;
    body.classList.remove('bh-nav-up');
  });
  nav.addEventListener('focusin', function () {
    body.classList.remove('bh-nav-up');
  });
  /* every name is cut into letters with a golden back side (Telugu words stay whole) */
  tabs.forEach(function (t) {
    Array.prototype.forEach.call(t.querySelectorAll('.lb > span'), function (w) {
      var txt = w.textContent,
        bits = w.lang === 'te' ? txt.split(/(\s+)/) : txt.split('');
      w.textContent = '';
      bits.forEach(function (c, n) {
        var o = document.createElement('span'),
          a = document.createElement('span'),
          b = document.createElement('span');
        o.className = 'nl';
        o.style.setProperty('--n', n);
        a.textContent = b.textContent = c;
        b.setAttribute('aria-hidden', 'true');
        o.appendChild(a);
        o.appendChild(b);
        w.appendChild(o);
      });
      w.setAttribute('data-name', txt);
    });
  });
  var telugu = null;
  function nameTabs() {
    var te = (telugu = body.classList.contains('lang-te'));
    tabs.forEach(function (t) {
      var w = t.querySelector(te ? '.lb .te' : '.lb .en');
      if (w) t.setAttribute('aria-label', w.getAttribute('data-name'));
    });
    requestAnimationFrame(movePill);
  }
  if (window.MutationObserver)
    new MutationObserver(function () {
      var te = body.classList.contains('lang-te');
      if (te !== telugu) nameTabs();
    }).observe(body, { attributes: true, attributeFilter: ['class'] });
  nameTabs();
  /* light under the cursor, sparks from the name */
  nav.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    var r = nav.getBoundingClientRect();
    nav.style.setProperty('--mx', (e.clientX - r.left).toFixed(0) + 'px');
    nav.style.setProperty('--my', (e.clientY - r.top).toFixed(0) + 'px');
    nav.style.setProperty('--lit', '1');
    var t = e.target.closest ? e.target.closest('#bhTabs .bh-tab') : null;
    if (t !== hot) {
      hot = t;
      movePill();
    }
  });
  nav.addEventListener('pointerleave', function () {
    hot = null;
    nav.style.setProperty('--lit', '.4');
    movePill();
  });
  var brand = document.getElementById('bhBrand');
  if (brand)
    brand.addEventListener('click', function () {
      go('hero');
    });
  function go(key) {
    /* notifications have their own tab, see notifications/launch.js */
    if (key === 'notifications' && window.BHOpenNotices) {
      var bell = nav.querySelector('[data-go="notifications"] .ic').getBoundingClientRect();
      window.BHOpenNotices(bell.left + bell.width / 2, bell.top + bell.height / 2);
      return;
    }
    if (key === 'alerts') {
      try {
        window.dispatchEvent(new CustomEvent('bh:open-alerts'));
      } catch (e) {}
      return;
    }
    if (key === 'report') {
      try {
        window.dispatchEvent(new CustomEvent('bh:open-report'));
      } catch (e) {}
      return;
    }
    /* Kisan Bot opens in its own tab: the menu also moves this page to the launch pad behind it */
    if (key === 'kisan' && window.BHOpenKisan) {
      var kt = nav.querySelector('[data-go="kisan"]').getBoundingClientRect();
      window.BHOpenKisan('chat', kt.left + kt.width / 2, kt.top + kt.height / 2);
    }
    var el = document.getElementById(key);
    if (!el) return;
    if ((key === 'out' || key === 'wplan') && !el.classList.contains('on')) {
      toast(
        key === 'out'
          ? 'Pick a village and run a crop match first. Showing the field page.'
          : 'Run a crop match first. The planner opens with your results. Showing the field page.'
      );
      key = 'work';
      el = document.getElementById('work');
    }
    stayUntil = Date.now() + 1600;
    var top = key === 'hero' ? 0 : Math.max(0, topOf(el) - 28);
    window.scrollTo({ top: top, behavior: reduceM() ? 'auto' : 'smooth' });
  }
  tabs.forEach(function (t) {
    t.addEventListener('click', function () {
      t.classList.remove('pulse');
      void t.offsetWidth;
      t.classList.add('pulse');
      if (!reduceM()) {
        t.classList.add('turn');
        clearTimeout(t._tn);
        t._tn = setTimeout(function () {
          t.classList.remove('turn');
        }, 900);
      }
      go(t.getAttribute('data-go'));
    });
  });
  var raf = 0;
  function onScroll() {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      tuck();
      detect();
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener(
    'resize',
    function () {
      movePill();
      detect();
    },
    { passive: true }
  );
  ['out', 'wplan'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el && window.MutationObserver) {
      new MutationObserver(function () {
        detect();
      }).observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
    }
  });

  detect();
  movePill();
  setTimeout(function () {
    movePill();
    detect();
  }, 900);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(movePill);

  /* signed-in user chip + sign out */
  fetch('/api/auth/me', { headers: { Accept: 'application/json' } })
    .then(function (r) {
      return r.ok ? r.json() : null;
    })
    .then(function (j) {
      if (!j || !j.user) return;
      var u = j.user,
        nm = String(u.name || 'Farmer').trim() || 'Farmer';
      var av = document.getElementById('bhAva');
      if (av) av.textContent = nm.charAt(0).toUpperCase();
      var un = document.getElementById('bhUserName');
      if (un) {
        un.textContent = nm;
        un.setAttribute('data-known', '1');
      }
      var um = document.getElementById('bhUserMail');
      if (um) um.textContent = u.place || u.email || 'Signed in';
    })
    .catch(function () {});
  var lo = document.getElementById('bhLogout');
  if (lo)
    lo.addEventListener('click', function (ev) {
      if (ev) ev.preventDefault();
      if (lo.disabled) return;
      lo.disabled = true;
      var who = document.getElementById('bhUserName'),
        name = who && who.getAttribute('data-known') ? who.textContent : '';
      var signedOut = fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'same-origin',
        body: '{}',
        keepalive: true
      }).catch(function () {});
      window.Goodbye.play(name, function () {
        /* the scene is over: leave as soon as the server has answered, or after two seconds */
        var patience = new Promise(function (ok) {
          setTimeout(ok, 2000);
        });
        Promise.race([signedOut, patience]).then(function () {
          if (window.bhClearOffline) window.bhClearOffline();
          window.Daytime.leave('bh_bye', name);
          window.location.replace('/login.html');
        });
      });
    });
})();
