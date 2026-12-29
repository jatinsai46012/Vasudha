// Sending the form, success and failure.

'use strict';

// Submit
function authBusy(onNow) {
  if (submitBtn) submitBtn.classList.toggle('busy', !!onNow);
  var bt = submitBtn ? $('.bs-t', submitBtn) : null;
  if (bt)
    bt.textContent = onNow
      ? 'Checking…'
      : pending
        ? 'Verify email & continue'
        : mode === 'login'
          ? 'Sign in'
          : 'Create account';
}
function authFail(msg) {
  ROAM.last = Date.now();
  going = false;
  authBusy(false);
  setEmo('sad', 'Oops! ' + esc(msg), '');
  setPupils(0, 0);
  if (buddy) {
    buddy.classList.remove('shake');
    void buddy.offsetWidth;
    buddy.classList.add('shake');
  }
  if (card) {
    card.classList.remove('shake');
    void card.offsetWidth;
    card.classList.add('shake');
  }
}
function authWin(name, place) {
  success = true;
  going = true;
  authBusy(true);
  var day = window.Daytime.now(),
    first = window.Daytime.firstName(name);
  window.Daytime.leave('bh_hello', name);
  setEmo('wel', day.hello + ', <b>' + esc(first) + '</b>! Opening VASUDHA for ' + esc(place) + '…', 'listen');
  setPupils(0, 0);
  buddy.classList.remove('shake');

  submitBtn.classList.add('busy');
  var bt = $('.bs-t', submitBtn);
  if (bt) bt.textContent = 'Opening VASUDHA…';
  confetti();
  /* the film: the form becomes a seed, night falls, the seed is sown and grows into VASUDHA */
  var asked = /[?&]next=(kisan|notifications)\b/.exec(START_SEARCH),
    next =
      { kisan: 'kisan-bot.html', notifications: 'notifications.html' }[asked && asked[1]] || 'bhoomi.html',
    V = window.Voyage;
  if (
    V &&
    V.go(
      function () {
        if (!(window.bhGoto && window.bhGoto('app'))) window.location.href = next;
      },
      { film: 'seed', hello: day.hello, name: first.length > 16 ? '' : first, card: card }
    )
  ) {
    watchSeed();
    return;
  }
  blastOff();
  if (portalT) portalT.textContent = day.hello + ', ' + first;
  if (portal) portal.classList.add('o');
  setTimeout(
    function () {
      if (!(window.bhGoto && window.bhGoto('app'))) window.location.href = next;
    },
    reduce ? 350 : 1300
  );
}
if (submitBtn && !reduce) {
  on(submitBtn, 'pointerdown', function (e) {
    var r = submitBtn.getBoundingClientRect(),
      rp = document.createElement('span');
    rp.className = 'ripple';
    rp.style.left = e.clientX - r.left + 'px';
    rp.style.top = e.clientY - r.top + 'px';
    submitBtn.appendChild(rp);
    setTimeout(function () {
      if (rp.parentNode) rp.parentNode.removeChild(rp);
    }, 650);
  });
  on(submitBtn, 'pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    var r = submitBtn.getBoundingClientRect();
    submitBtn.style.transform =
      'translate(' +
      ((e.clientX - r.left - r.width / 2) * 0.05).toFixed(1) +
      'px,' +
      ((e.clientY - r.top - r.height / 2) * 0.12).toFixed(1) +
      'px)';
  });
  on(submitBtn, 'pointerleave', function () {
    submitBtn.style.transform = '';
  });
}
on(fCode, 'input', function () {
  var d = fCode.value.replace(/\D/g, '').slice(0, 6);
  if (d !== fCode.value) fCode.value = d;
  if (errCode) errCode.textContent = '';
  markField(fCode, d.length === 6);
  markProgress();
});
on(tabLogin, 'click', function () {
  if (going) return;
  setMode('login');
});
on(tabSignup, 'click', function () {
  if (going) return;
  setMode('signup');
});
on(switchMode, 'click', function () {
  if (going) return;
  setMode(mode === 'login' ? 'signup' : 'login');
});
var forgotBtn = $('#forgotBtn');
on(forgotBtn, 'click', function (e) {
  e.preventDefault();
  if (going) return;
  forgotPassword();
});
on(verifyReset, 'click', function () {
  if (going) return;
  setPending(null);
  setMsg('');
  if (fName) fName.focus();
});
on(sendCodeBtn, 'click', function (e) {
  e.preventDefault();
  if (going) return;
  if (pending) {
    if (pending.reset) {
      forgotPassword();
    } else {
      resendCode();
    }
    return;
  }
  var info = validateSignup();
  if (info) startRegister(info);
});
on(form, 'submit', function (e) {
  e.preventDefault();
  if (going) return;
  if (mode === 'login' && !pending) {
    submitLogin();
    return;
  }
  if (pending) {
    submitCode();
    return;
  }
  var info = validateSignup();
  if (info) startRegister(info);
});
window.addEventListener('pageshow', function (e) {
  if (!e.persisted) return;
  going = false;
  success = false;
  document.body.classList.remove('leaving');
  markProgress();
  if (portal) portal.classList.remove('o');
  if (submitBtn) {
    submitBtn.classList.remove('busy');
    var bt = $('.bs-t', submitBtn);
    if (bt)
      bt.textContent = pending ? 'Verify email & continue' : mode === 'login' ? 'Sign in' : 'Create account';
  }
  buddy.classList.remove('jump');
});
