// Cards that tilt and buttons that lean to the cursor.

'use strict';

// 3D tilt + spotlight on cards
$$('.tilt').forEach(function (c) {
  var raf = 0;
  on(c, 'pointermove', function (e) {
    if (reduce || e.pointerType === 'touch') return;
    var r = c.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width,
      y = (e.clientY - r.top) / r.height;
    c.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
    c.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      c.style.transform =
        'perspective(900px) rotateX(' +
        ((0.5 - y) * 9).toFixed(2) +
        'deg) rotateY(' +
        ((x - 0.5) * 11).toFixed(2) +
        'deg) translateY(-4px)';
    });
  });
  on(c, 'pointerleave', function () {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    c.style.transform = '';
    c.style.removeProperty('--mx');
    c.style.removeProperty('--my');
  });
});

// Magnetic buttons
$$('.btn').forEach(function (b) {
  if (reduce) return;
  on(b, 'pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    var r = b.getBoundingClientRect();
    b.style.transform =
      'translate(' +
      ((e.clientX - r.left - r.width / 2) * 0.22).toFixed(1) +
      'px,' +
      ((e.clientY - r.top - r.height / 2) * 0.32).toFixed(1) +
      'px)';
  });
  on(b, 'pointerleave', function () {
    b.style.transform = '';
  });
});
