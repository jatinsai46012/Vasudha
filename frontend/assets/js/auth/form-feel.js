// Eyes, progress rail and typing effects.

'use strict';

// Eyes follow the pointer
on(
  document,
  'pointermove',
  function (e) {
    if (success || active === fPass || !buddy) return;
    lookAt(e.clientX, e.clientY);
  },
  { passive: true }
);

// Form progress rail, typing bump
function markProgress() {
  var n = 0,
    total = mode === 'login' ? 2 : 5;
  if (mode === 'login') {
    if (fEmail && validEmail(fEmail.value.trim())) n++;
    if (fPass && fPass.value.length >= 1) n++;
  } else {
    if (fName && fName.value.trim().length >= 2) n++;
    if (fPlace && fPlace.value.trim().length >= 2) n++;
    if (fEmail && validEmail(fEmail.value.trim())) n++;
    if (fPhone && validPhone(fPhone.value.trim())) n++;
    if (fPass && fPass.value.length >= 8 && passScore(fPass.value) >= 2) n++;
  }
  if (pending) n = total;
  if (cprogBar) cprogBar.style.transform = 'scaleX(' + (n / total).toFixed(3) + ')';
  if (cprogT) {
    cprogT.textContent = n + ' / ' + total + ' ready';
    if (n > prevReady) {
      cprogT.classList.remove('tick');
      void cprogT.offsetWidth;
      cprogT.classList.add('tick');
    }
  }
  if (cprog) cprog.classList.toggle('done', n === total);
  if (submitBtn) submitBtn.classList.toggle('ready', n === total);
  if (n === total && prevReady < total) {
    powerPulse();
    readyCheer();
  }
  prevReady = n;
  return n;
}
var typeTm = 0,
  powerTm = 0,
  prevReady = 0;
function powerPulse() {
  if (!buddy || reduce) return;
  buddy.classList.add('power');
  clearTimeout(powerTm);
  powerTm = setTimeout(function () {
    buddy.classList.remove('power');
  }, 950);
}
function typingBump() {
  if (!buddy || reduce) return;
  buddy.classList.add('typing');
  clearTimeout(typeTm);
  typeTm = setTimeout(function () {
    buddy.classList.remove('typing');
  }, 360);
}
[fName, fPlace, fEmail, fPhone, fPass].forEach(function (el) {
  on(el, 'input', function () {
    markProgress();
    typingBump();
    noteInput();
  });
  on(el, 'blur', function () {
    markProgress();
  });
});
on(eyeBtn, 'click', function () {
  markProgress();
});

// Idle look-around
if (!reduce && buddy) {
  var wanderI = 0;
  setInterval(function () {
    if (success || active || document.hidden) return;
    wanderI++;
    if (wanderI % 2) {
      setPupils(5, -1.5);
      setTimeout(function () {
        if (!active && !success) setPupils(-4, 1.5);
      }, 950);
    } else
      setTimeout(function () {
        if (!active && !success) setPupils(0, 0);
      }, 1700);
  }, 5200);
}
