// Sign in, sign up, email code and password reset.

'use strict';

// Separate Sign in / Sign up modes + email verification code
var tabLogin = $('#tabLogin'),
  tabSignup = $('#tabSignup'),
  authTitle = $('#authTitle'),
  authSub = $('#authSub'),
  authMsg = $('#authMsg');
var fieldCode = $('#fieldCode'),
  fCode = $('#fCode'),
  sendCodeBtn = $('#sendCodeBtn'),
  errCode = $('#errCode'),
  codeHint = $('#codeHint');
var verifyTo = $('#verifyTo'),
  verifyAlt = $('#verifyAlt'),
  altRow = $('#altRow'),
  switchMode = $('#switchMode'),
  verifyReset = $('#verifyReset');
var mode = 'login',
  pending = null,
  cooldownT = 0;
function setMsg(text, kind) {
  if (!authMsg) return;
  authMsg.textContent = text || '';
  authMsg.className = 'auth-msg' + (kind ? ' ' + kind : '');
}
function syncVerifyUI() {
  var resetting = !!(pending && pending.reset);
  var verifying = !!(pending && (mode === 'signup' || resetting));
  if (card) {
    card.classList.toggle('verifying', verifying);
    card.classList.toggle('resetting', resetting);
  }
  if (verifyTo)
    verifyTo.innerHTML = resetting
      ? 'Enter the 6-digit reset code sent to <b>' +
        esc(pending.email) +
        '</b> and choose a new password below.'
      : verifying
        ? 'If <b>' +
          esc(pending.email) +
          '</b> is new, we sent it a 6-digit verification code. Enter the code below to activate your account, or sign in if you already have one.'
        : '';
  if (verifyAlt) verifyAlt.style.display = verifying ? '' : 'none';
  if (altRow) altRow.style.display = verifying ? 'none' : '';
  if (sendCodeBtn) sendCodeBtn.textContent = verifying ? 'Resend code' : 'Send code';
  if (codeHint)
    codeHint.textContent = resetting
      ? 'Check your inbox and spam folder. The code expires in 30 minutes.'
      : verifying
        ? 'Check your inbox and spam folder. The code expires in 10 minutes. Already registered? Switch to Sign in.'
        : 'Fill the form, then click Send code or Create account. If the address is new, we will email a 6-digit code.';
  var plabel = document.querySelector('label[for="fPass"]');
  if (plabel) plabel.textContent = resetting ? 'New password' : 'Password';
  if (fPass)
    fPass.setAttribute('placeholder', resetting ? 'Type a strong new password' : 'Type a strong password');
  var bt = submitBtn ? $('.bs-t', submitBtn) : null;
  if (bt && !going)
    bt.textContent = resetting
      ? 'Reset password'
      : verifying
        ? 'Verify email & continue'
        : mode === 'login'
          ? 'Sign in'
          : 'Create account';
}
function setPending(next) {
  pending = next || null;
  clearInterval(cooldownT);
  if (sendCodeBtn) sendCodeBtn.disabled = false;
  syncVerifyUI();
}
function startCodeCooldown(sec) {
  clearInterval(cooldownT);
  var left = sec || 60;
  if (!sendCodeBtn) return;
  sendCodeBtn.disabled = true;
  sendCodeBtn.textContent = 'Wait ' + left + 's';
  cooldownT = setInterval(function () {
    left--;
    if (left <= 0) {
      clearInterval(cooldownT);
      if (sendCodeBtn) {
        sendCodeBtn.disabled = false;
        sendCodeBtn.textContent = pending ? 'Resend code' : 'Send code';
      }
      return;
    }
    if (sendCodeBtn) sendCodeBtn.textContent = 'Wait ' + left + 's';
  }, 1000);
}
function setMode(next, opts) {
  opts = opts || {};
  mode = next === 'signup' ? 'signup' : 'login';
  if (card) {
    card.classList.toggle('mode-login', mode === 'login');
    card.classList.toggle('mode-signup', mode === 'signup');
  }
  if (tabLogin) {
    tabLogin.setAttribute('aria-pressed', mode === 'login' ? 'true' : 'false');
    tabLogin.setAttribute('aria-selected', mode === 'login' ? 'true' : 'false');
  }
  if (tabSignup) {
    tabSignup.setAttribute('aria-pressed', mode === 'signup' ? 'true' : 'false');
    tabSignup.setAttribute('aria-selected', mode === 'signup' ? 'true' : 'false');
  }
  if (authTitle)
    authTitle.innerHTML =
      mode === 'login' ? 'Welcome back to <em>VASUDHA</em>.' : 'Create your <em>VASUDHA</em> account.';
  if (authSub)
    authSub.textContent =
      mode === 'login'
        ? 'Sign in with your email and password.'
        : 'Enter your details, then verify your email with the 6-digit code.';
  if (switchMode) switchMode.textContent = mode === 'login' ? 'Create an account' : 'Sign in instead';
  if (fPass) fPass.setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
  if (mode === 'login') {
    setPending(null);
  }
  if (!opts.keepMsg) setMsg('');
  if (eName) eName.textContent = '';
  if (ePlace) ePlace.textContent = '';
  if (eEmail) eEmail.textContent = '';
  if (ePhone) ePhone.textContent = '';
  if (ePass) ePass.textContent = '';
  if (errCode) errCode.textContent = '';
  syncVerifyUI();
  var fr = document.getElementById('forgotRow');
  if (fr) fr.style.display = mode === 'login' && !pending ? '' : 'none';
  markProgress();
  if (buddy)
    setEmo(
      'idle',
      mode === 'login'
        ? 'Welcome back! Sign in with your email and password.'
        : 'New here? Fill the form and I will send a code to your email.',
      ''
    );
}
function csrfToken() {
  try {
    var m = document.cookie.match(/(?:^|; )bhoomi_csrf=([^;]*)/);
    return m ? decodeURIComponent(m[1]) : '';
  } catch (e) {
    return '';
  }
}
function apiPost(url, payload, retried) {
  var headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  var tok = csrfToken();
  if (tok) headers['X-CSRF-Token'] = tok;
  return fetch(url, {
    method: 'POST',
    headers: headers,
    credentials: 'same-origin',
    body: JSON.stringify(payload)
  })
    .then(function (r) {
      return r.json().then(
        function (j) {
          return { ok: r.ok, status: r.status, j: j || {} };
        },
        function () {
          return { ok: false, status: r.status, j: {} };
        }
      );
    })
    .then(function (res) {
      if (
        !retried &&
        res.status === 401 &&
        url !== '/api/auth/refresh' &&
        url !== '/api/auth/login' &&
        url !== '/api/auth/register'
      ) {
        return fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          body: '{}'
        })
          .then(function (rr) {
            if (rr.ok) return apiPost(url, payload, true);
            return res;
          })
          .catch(function () {
            return res;
          });
      }
      return res;
    });
}
function forgotPassword() {
  var email = fEmail.value.trim();
  if (!validEmail(email)) {
    if (eEmail) eEmail.textContent = 'Enter your email above, then click Forgot password.';
    setMsg('Enter your email above, then click Forgot password.', 'err');
    if (fEmail) fEmail.focus();
    return;
  }
  setMsg('Sending password reset code...', '');
  apiPost('/api/auth/forgot-password', { email: email })
    .then(function (res) {
      if (res.ok) {
        mode = 'login';
        pending = { email: email, reset: true };
        going = false;
        authBusy(false);
        syncVerifyUI();
        startCodeCooldown(60);
        setMsg(
          'If an account exists for ' +
            email +
            ', a 6-digit reset code is on its way. Enter the code and your new password below.',
          'ok'
        );
        setEmo('happy', 'Reset code sent. Check your inbox and spam folder.', 'listen');
        if (fPass) fPass.value = '';
        if (fCode) fCode.value = '';
        if (fCode)
          setTimeout(function () {
            fCode.focus();
          }, 60);
      } else {
        setMsg('Could not send the reset code. Try again in a minute.', 'err');
      }
    })
    .catch(function () {
      setMsg('Cannot reach the server. Start it by double-clicking run.bat', 'err');
    });
}
function failMsg(res, fallback) {
  var j = res.j || {},
    errors = j.errors || {};
  if (errors && typeof errors === 'object') {
    for (var k in errors) {
      if (errors[k]) return String(errors[k]);
    }
  }
  return j.error || j.message || fallback;
}
function registerAccount(name, place, email, phone, pass) {
  return apiPost('/api/auth/register', {
    full_name: name,
    village: place,
    email: email,
    phone_number: phone.replace(/\D/g, ''),
    password: pass,
    confirm_password: pass
  });
}
function beginVerify(email, name, place, pass) {
  pending = { email: email, name: name, place: place, password: pass };
  going = false;
  authBusy(false);
  syncVerifyUI();
  setMsg(
    'Check your email to continue. If ' +
      email +
      ' is new, enter the 6-digit code below; if you already have an account, sign in with your password.',
    'ok'
  );
  setEmo(
    'happy',
    'Check your inbox! If the address is new, enter the <b>6-digit code</b> to activate your account.',
    'listen'
  );
  startCodeCooldown(60);
  markProgress();
  if (fCode)
    setTimeout(function () {
      fCode.focus();
    }, 60);
}
function resendCode() {
  if (!pending) return;
  setMsg('Sending a new code...', '');
  apiPost('/api/auth/resend-verification', { email: pending.email })
    .then(function (res) {
      if (res.status === 429) {
        setMsg('Too many requests. Wait a minute and try again.', 'err');
        authFail('Too many requests. Please wait a minute.');
        return;
      }
      setMsg(
        'If this email is not verified yet, a new code is on its way. Check your inbox and spam folder.',
        'ok'
      );
      setEmo('watch', 'A new code is on its way. Check your inbox and spam folder.', '');
      startCodeCooldown(60);
    })
    .catch(function () {
      authFail('Cannot reach the server. Start it by double-clicking run.bat');
    });
}
function shakeForm(bad, firstMsg) {
  setMsg(firstMsg, 'err');
  setEmo('sad', 'Oops! ' + esc(firstMsg), '');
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
  if (bad)
    setTimeout(function () {
      bad.focus();
    }, 40);
}
function validateSignup() {
  var name = fName.value.trim(),
    place = fPlace.value.trim(),
    email = fEmail.value.trim(),
    phone = fPhone.value.trim(),
    pass = fPass.value;
  var bad = null,
    firstMsg = '';
  if (eName) eName.textContent = '';
  if (ePlace) ePlace.textContent = '';
  if (eEmail) eEmail.textContent = '';
  if (ePhone) ePhone.textContent = '';
  if (ePass) ePass.textContent = '';
  if (name.length < 2) {
    eName.textContent = 'Please enter your name (2+ letters).';
    fieldOf(fName).classList.add('invalid');
    bad = bad || fName;
    firstMsg = firstMsg || 'Please tell me your name first.';
  }
  if (place.length < 2) {
    ePlace.textContent = 'Please enter your village or town.';
    fieldOf(fPlace).classList.add('invalid');
    bad = bad || fPlace;
    firstMsg = firstMsg || 'I still need your village or town.';
  }
  if (!validEmail(email)) {
    eEmail.textContent = 'Enter a valid email, like name@example.com.';
    fieldOf(fEmail).classList.add('invalid');
    bad = bad || fEmail;
    firstMsg = firstMsg || 'Please check your email address.';
  }
  if (!validPhone(phone)) {
    ePhone.textContent = 'Enter a 10-digit mobile number.';
    fieldOf(fPhone).classList.add('invalid');
    bad = bad || fPhone;
    firstMsg = firstMsg || 'I need a 10-digit mobile number for your account.';
  }
  var sc = passScore(pass);
  if (pass.length < 8) {
    ePass.textContent = 'Password needs at least 8 characters.';
    fieldOf(fPass).classList.add('invalid');
    bad = bad || fPass;
    firstMsg = firstMsg || 'Your password needs at least 8 characters.';
  } else if (sc <= 1) {
    ePass.textContent = 'Too easy. Add a number or symbol.';
    fieldOf(fPass).classList.add('invalid');
    bad = bad || fPass;
    firstMsg = firstMsg || 'That password is too easy. Add a number or symbol.';
  }
  if (bad) {
    shakeForm(bad, firstMsg);
    return null;
  }
  return { name: name, place: place, email: email, phone: phone, pass: pass };
}
function startRegister(info) {
  going = true;
  authBusy(true);
  setMsg('Creating your account...', '');
  setEmo('watch', 'Creating your account and sending the code...', '');
  registerAccount(info.name, info.place, info.email, info.phone, info.pass)
    .then(function (res) {
      if (res.ok) {
        beginVerify(info.email, info.name, info.place, info.pass);
        return;
      }
      var msg = failMsg(res, 'Could not create your account. Please try again.');
      shakeForm(null, msg);
      authFail(msg);
    })
    .catch(function () {
      authFail('Cannot reach the server. Start it by double-clicking run.bat');
    });
}
function submitLogin() {
  var email = fEmail.value.trim(),
    pass = fPass.value;
  var bad = null,
    firstMsg = '';
  if (eEmail) eEmail.textContent = '';
  if (ePass) ePass.textContent = '';
  if (!validEmail(email)) {
    eEmail.textContent = 'Enter a valid email, like name@example.com.';
    fieldOf(fEmail).classList.add('invalid');
    bad = bad || fEmail;
    firstMsg = firstMsg || 'Please check your email address.';
  }
  if (!pass) {
    ePass.textContent = 'Enter your password.';
    fieldOf(fPass).classList.add('invalid');
    bad = bad || fPass;
    firstMsg = firstMsg || 'Please enter your password.';
  }
  if (bad) {
    shakeForm(bad, firstMsg);
    return;
  }
  going = true;
  authBusy(true);
  setMsg('Signing you in...', '');
  setEmo('watch', 'Checking your details with the server...', '');
  apiPost('/api/auth/login', { email: email, password: pass })
    .then(function (res) {
      if (res.ok && res.j && res.j.ok) {
        var u = res.j.user || {};
        authWin(
          u.name || u.full_name || email.split('@')[0],
          u.place || u.village || u.district || 'VASUDHA'
        );
        return;
      }
      var msg = failMsg(res, 'Could not sign you in. Please try again.');
      if (res.status === 403 && res.j && res.j.data && res.j.data.requires_verification) {
        setMode('signup');
        setPending({ email: email, name: '', place: '', password: pass });
        going = false;
        setMsg(
          'This email is not verified yet. Click Resend code and enter the code from your inbox.',
          'err'
        );
        authFail('Please verify your email first. Enter the code from your inbox.');
        return;
      }
      if (/password/i.test(msg) && ePass) ePass.textContent = msg;
      if (/email/i.test(msg) && eEmail) eEmail.textContent = msg;
      setMsg(msg, 'err');
      authFail(msg);
    })
    .catch(function () {
      authFail('Cannot reach the server. Start it by double-clicking run.bat');
    });
}
function submitCode() {
  var code = (fCode.value || '').replace(/\D/g, '');
  if (errCode) errCode.textContent = '';
  if (code.length !== 6) {
    if (errCode) errCode.textContent = 'Enter the 6-digit code from your email.';
    markField(fCode, false);
    setMsg('Enter the 6-digit code from your email.', 'err');
    setEmo('sad', 'I need the 6-digit code from your email.', '');
    setTimeout(function () {
      fCode.focus();
    }, 40);
    return;
  }
  going = true;
  authBusy(true);
  setMsg('Checking your code...', '');
  setEmo('watch', 'Checking your verification code...', '');
  var p = pending;
  if (p.reset) {
    var pass = fPass ? fPass.value : '';
    if (ePass) ePass.textContent = '';
    if (pass.length < 8) {
      if (ePass) ePass.textContent = 'Password needs at least 8 characters.';
      markField(fPass, false);
      setMsg('Your new password needs at least 8 characters.', 'err');
      return;
    }
    var rscore = passScore(pass);
    if (rscore <= 1) {
      if (ePass) ePass.textContent = 'Too easy. Add a number or symbol.';
      markField(fPass, false);
      setMsg('That password is too easy. Add a number or symbol.', 'err');
      return;
    }
    going = true;
    authBusy(true);
    setMsg('Resetting your password...', '');
    setEmo('watch', 'Checking your reset code...', '');
    apiPost('/api/auth/reset-password', {
      email: p.email,
      code: code,
      new_password: pass,
      confirm_password: pass
    })
      .then(function (res) {
        if (res.ok && res.j && res.j.success !== false) {
          setPending(null);
          setMode('login', { keepMsg: true });
          if (fEmail) fEmail.value = p.email;
          if (fPass) fPass.value = '';
          if (fCode) fCode.value = '';
          markField(fEmail, true);
          markProgress();
          setMsg('Password reset. Sign in with your new password.', 'ok');
          going = false;
          authBusy(false);
          setEmo('happy', 'Password reset! Sign in with your new password.', 'listen');
          if (fPass)
            setTimeout(function () {
              fPass.focus();
            }, 60);
          return;
        }
        var rmsg = failMsg(res, 'Invalid or expired reset code.');
        if (errCode) errCode.textContent = rmsg;
        markField(fCode, false);
        setMsg(rmsg, 'err');
        authFail(rmsg);
        going = false;
        authBusy(false);
      })
      .catch(function () {
        going = false;
        authBusy(false);
        authFail('Cannot reach the server. Start it by double-clicking run.bat');
      });
    return;
  }
  apiPost('/api/auth/verify-email-code', { email: p.email, code: code })
    .then(function (res) {
      if (res.ok && res.j && res.j.success !== false) {
        if (errCode) errCode.textContent = '';
        setMsg('Email verified. Signing you in...', 'ok');
        if (p.password) {
          apiPost('/api/auth/login', { email: p.email, password: p.password })
            .then(function (lr) {
              if (lr.ok && lr.j && lr.j.ok) {
                var u = lr.j.user || {};
                setPending(null);
                authWin(u.name || p.name || p.email.split('@')[0], u.place || p.place || 'VASUDHA');
                return;
              }
              var m2 = failMsg(lr, 'Email verified. Please sign in with your password.');
              setPending(null);
              setMode('login');
              fEmail.value = p.email;
              markField(fEmail, true);
              markProgress();
              setMsg(m2 || 'Email verified. Please sign in with your password.', 'ok');
              going = false;
              authBusy(false);
              setEmo('happy', 'Email verified! Please sign in with your password.', 'listen');
            })
            .catch(function () {
              setPending(null);
              setMode('login');
              fEmail.value = p.email;
              markField(fEmail, true);
              markProgress();
              setMsg('Email verified. Please sign in with your password.', 'ok');
              authFail('Could not sign you in automatically. Please sign in.');
            });
          return;
        }
        setPending(null);
        setMode('login');
        fEmail.value = p.email;
        markField(fEmail, true);
        markProgress();
        setMsg('Email verified. Sign in with your password.', 'ok');
        going = false;
        authBusy(false);
        setEmo('happy', 'Email verified! Sign in with your password.', 'listen');
        return;
      }
      var msg = failMsg(res, 'Invalid or expired verification code.');
      if (errCode) errCode.textContent = msg;
      markField(fCode, false);
      setMsg(msg, 'err');
      authFail(msg);
    })
    .catch(function () {
      authFail('Cannot reach the server. Start it by double-clicking run.bat');
    });
}
