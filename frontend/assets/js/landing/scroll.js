// Reveals, chapter dots, progress bar and the light under the cursor.

'use strict';

// Reveal on scroll
$$('.grid, .flow, .charts').forEach(function (g) {
  $$('.rv', g).forEach(function (el, i) {
    el.style.setProperty('--d', Math.min(i, 8) * 85 + 'ms');
  });
});
var setSceneP = function () {};
var pendingHero = [];
var io = new IntersectionObserver(
  function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      var el = e.target;
      el.classList.add('in');
      io.unobserve(el);
      var nn = el.querySelectorAll ? $$('[data-n]', el) : [];
      for (var ni = 0; ni < nn.length; ni++) countUp(nn[ni]);
    });
  },
  { threshold: 0.16, rootMargin: '0px 0px -6% 0px' }
);
$$('.rv, .hd').forEach(function (el) {
  if (el.closest('#s0')) pendingHero.push(el);
  else io.observe(el);
});

// Side dots, progress bar, giant-number parallax
var topbar = $('#top'),
  bar = $('#bar'),
  dots = $('#dots'),
  secs = $$('main > section');
if (dots) {
  secs.forEach(function (s, i) {
    if (!s.id) s.id = 's' + i;
    var a = document.createElement('a');
    a.href = '#' + s.id;
    var label = s.getAttribute('data-label') || 'Section ' + i;
    a.setAttribute('aria-label', label);
    var tip = document.createElement('span');
    tip.className = 'tip';
    tip.textContent = label;
    a.appendChild(tip);
    dots.appendChild(a);
  });
}
var dotEls = $$('a', dots || document.createElement('div'));
var ticking = false;
function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(function () {
    ticking = false;
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (bar) bar.style.transform = 'scaleX(' + clamp(y / max, 0, 1).toFixed(4) + ')';
    if (topbar) topbar.classList.toggle('scrolled', y > 30);
    var tall = window.innerHeight;
    secs.forEach(function (s, i) {
      var r = s.getBoundingClientRect();
      if (dotEls[i])
        dotEls[i].classList.toggle(
          'on',
          r.top < window.innerHeight * 0.62 && r.bottom > window.innerHeight * 0.38
        );
      // the big numbers drift: only for sections on the screen, and not in Light
      if (reduce || r.bottom < -40 || r.top > tall + 40) return;
      s.style.setProperty('--py', clamp(-r.top * 0.22, -160, 160).toFixed(1) + 'px');
    });
    setSceneP(clamp(y / max, 0, 1));
  });
}
on(window, 'scroll', onScroll, { passive: true });
on(window, 'resize', onScroll, { passive: true });

// Cursor glow
var glow = $('#glow');
if (glow && window.matchMedia && window.matchMedia('(pointer:fine)').matches && !reduce) {
  var gx = window.innerWidth / 2,
    gy = window.innerHeight / 2,
    tgx = gx,
    tgy = gy;
  on(
    window,
    'pointermove',
    function (e) {
      tgx = e.clientX;
      tgy = e.clientY;
    },
    { passive: true }
  );
  (function gl() {
    if (reduce) {
      glow.style.display = 'none';
      return;
    }
    gx += (tgx - gx) * 0.12;
    gy += (tgy - gy) * 0.12;
    glow.style.transform = 'translate3d(' + gx.toFixed(1) + 'px,' + gy.toFixed(1) + 'px,0)';
    requestAnimationFrame(gl);
  })();
} else if (glow) {
  glow.style.display = 'none';
}
