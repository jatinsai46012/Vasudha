// Links to the other pages and the confetti.

'use strict';

// Page-leave curtain for inner links
if (veil) {
  $$('a[href]').forEach(function (a) {
    var link = a.getAttribute('href');
    if (link !== 'landing.html' && link !== 'bhoomi.html') return;
    on(a, 'click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      e.preventDefault();
      if (going) return;
      going = true;
      var r = a.getBoundingClientRect();
      var cx = e.clientX || r.left + r.width / 2,
        cy = e.clientY || r.top + r.height / 2;
      var V = window.Voyage;
      if (
        V &&
        V.go(
          function () {
            window.location.href = link;
          },
          V.opts(link.replace('.html', ''), cx, cy)
        )
      ) {
        leadTheWay(cx, cy);
        return;
      }
      veil.style.setProperty('--vx', cx + 'px');
      veil.style.setProperty('--vy', cy + 'px');
      if (veilT) veilT.textContent = link === 'landing.html' ? 'Back to the story…' : 'Opening VASUDHA…';
      document.body.classList.add('leaving');
      setTimeout(
        function () {
          window.location.href = link;
        },
        reduce ? 60 : 820
      );
    });
  });
}

// Confetti
function confetti() {
  var box = $('#confetti');
  if (!box || reduce) return;
  box.innerHTML = '';
  var colors = ['#ffc46b', '#ff9d5c', '#8fb056', '#fff3d6', '#6fd6c0', '#ff8f9c'];
  for (var i = 0; i < 70; i++) {
    var p = document.createElement('i');
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = colors[i % colors.length];
    p.style.width = 6 + Math.random() * 7 + 'px';
    p.style.height = 9 + Math.random() * 9 + 'px';
    p.style.animationDelay = (Math.random() * 0.5).toFixed(2) + 's';
    p.style.animationDuration = (1.8 + Math.random() * 1.6).toFixed(2) + 's';
    p.style.setProperty('--rx', (Math.random() * 720 - 360).toFixed(0) + 'deg');
    p.style.setProperty('--dx', (Math.random() * 180 - 90).toFixed(0) + 'px');
    box.appendChild(p);
  }
  setTimeout(function () {
    box.innerHTML = '';
  }, 4200);
}
