// Checks each field while it is being filled in.

'use strict';

// Field events
function validEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
}
function validPhone(v) {
  var d = v.replace(/\D/g, '');
  if (d.length === 12 && d.slice(0, 2) === '91') d = d.slice(2);
  return d.length === 10;
}
function phoneDigits(v) {
  var d = v.replace(/\D/g, '');
  if (d.length > 10 && d.slice(0, 2) === '91') d = d.slice(2);
  return d.slice(0, 10);
}
function profileState() {
  var n = fName.value.trim(),
    p = fPlace.value.trim(),
    em = fEmail.value.trim(),
    ph = fPhone.value.trim();
  return {
    n: n,
    p: p,
    em: em,
    ph: ph,
    okName: n.length >= 2,
    okPlace: p.length >= 2,
    okEmail: validEmail(em),
    okPhone: validPhone(ph)
  };
}
function afterTextBlur() {
  if (success) return;
  var s = profileState();
  markField(fName, s.okName);
  markField(fPlace, s.okPlace);
  markField(fEmail, s.okEmail);
  markField(fPhone, s.okPhone);
  if (s.okName && s.okPlace && s.okEmail && s.okPhone)
    setEmo('happy', 'All set, <b>' + esc(s.n) + '</b>! Now pick a strong password.', '');
  else if (s.okName && s.okPlace && s.okEmail)
    setEmo('phone', 'One last detail: your mobile number for account recovery.', '');
  else if (s.okName && s.okPlace) setEmo('email', 'Add your email so field alerts can reach you.', '');
  else if (s.okName) setEmo('curious', 'Now tell me your village or town.', '');
  else setEmo('idle', INTRO_MSG, '');
}
on(fName, 'focus', function () {
  active = fName;
  markFocus();
  setEmo('watch', 'Hello! What is your name?', '');
  lookAtEl(fName);
});
on(fPlace, 'focus', function () {
  active = fPlace;
  markFocus();
  markField(fPlace, fPlace.value.trim().length >= 2);
  setEmo('curious', 'Which village or town are you from?', '');
  lookAtEl(fPlace);
});
on(fEmail, 'focus', function () {
  active = fEmail;
  markFocus();
  markField(fEmail, validEmail(fEmail.value.trim()));
  if (eEmail) eEmail.textContent = '';
  setEmo('email', 'Type your email. Weather alerts will reach you here.', '');
  lookAtEl(fEmail);
});
on(fPhone, 'focus', function () {
  active = fPhone;
  markFocus();
  markField(fPhone, validPhone(fPhone.value.trim()));
  if (ePhone) ePhone.textContent = '';
  setEmo('phone', 'Type your mobile number. Ten digits please.', '');
  lookAtEl(fPhone);
});
on(fPass, 'focus', function () {
  active = fPass;
  markFocus();
  markField(fPass, passScore(fPass.value) >= 2);
  if (ePass) ePass.textContent = '';
  if (eyeBtn && eyeBtn.classList.contains('on')) {
    setEmo('peek', 'Okay, I will keep one eye open for you.', 'secret');
    lookAtEl(fPass);
  } else {
    setEmo('password', 'I will look away while you type. Promise!', 'secret');
    setPupils(0, 0);
  }
  passFeedback(fPass.value, true);
});
textFields.forEach(function (el) {
  on(el, 'blur', function () {
    if (active !== el) return;
    active = null;
    markFocus();
    setPupils(0, 0);
    afterTextBlur();
  });
});
on(fPass, 'blur', function () {
  if (active !== fPass) return;
  active = null;
  markFocus();
  setPupils(0, 0);
  if (success) return;
  if (fPass.value) {
    var sc = passScore(fPass.value);
    if (sc <= 1) setEmo('weak', 'Keep this one secret. Maybe make it stronger later.', '');
    else if (sc <= 3) setEmo('medium', 'Good password. A symbol makes it even stronger.', '');
    else setEmo('strong', 'Strong password! Your field is safe.', '');
  } else setEmo('idle', 'Take your time. Your password stays secret.', '');
});
on(fName, 'input', function () {
  markField(fName, fName.value.trim().length >= 2);
  if (eName) eName.textContent = '';
  var v = fName.value.trim();
  if (v.length >= 2) {
    if (/bot|robot/i.test(v))
      setEmo('peek', 'Hey, that is my job! But I like the name <b>' + esc(v) + '</b>.', 'listen');
    else setEmo('happy', 'Lovely name, <b>' + esc(v) + '</b>!', 'listen');
  } else if (v.length === 1) setEmo('watch', 'Hmm, go on... one more letter please.', '');
  else setEmo('watch', 'Tell me your name...', '');
  lookAtEl(fName);
});
on(fPlace, 'input', function () {
  markField(fPlace, fPlace.value.trim().length >= 2);
  if (ePlace) ePlace.textContent = '';
  var v = fPlace.value.trim();
  if (v.length >= 2) setEmo('curious', 'Ah, <b>' + esc(v) + '</b>! I know those fields.', 'listen');
  else setEmo('watch', 'Type your village or town...', '');
  lookAtEl(fPlace);
});
on(fEmail, 'input', function () {
  var v = fEmail.value.trim(),
    ok = validEmail(v);
  markField(fEmail, ok);
  if (eEmail) eEmail.textContent = '';
  if (ok) setEmo('happy', 'Great! Alerts will go to <b>' + esc(v) + '</b>.', 'listen');
  else if (v.indexOf('@') > 0 && v.indexOf('.', v.indexOf('@')) === -1)
    setEmo('email', 'Almost there... add the ending, like .com', '');
  else setEmo('email', 'Type an email like name@example.com.', '');
  lookAtEl(fEmail);
});
on(fPhone, 'input', function () {
  var d = phoneDigits(fPhone.value);
  var fmt = d.length > 5 ? d.slice(0, 5) + ' ' + d.slice(5) : d;
  if (fmt !== fPhone.value) fPhone.value = fmt;
  var ok = validPhone(fPhone.value);
  markField(fPhone, ok);
  if (ePhone) ePhone.textContent = '';
  if (ok) {
    setEmo('happy', 'Perfect! We saved <b>' + esc(fPhone.value) + '</b> for your account.', 'listen');
    quick('ring', 1500);
  } else if (d.length === 0) setEmo('phone', 'Type your mobile number. Ten digits please.', '');
  else setEmo('phone', 'Digits so far: <b>' + d.length + ' of 10</b>. Keep going...', '');
  lookAtEl(fPhone);
});
on(fPass, 'input', function () {
  markField(fPass, passScore(fPass.value) >= 2);
  if (ePass) ePass.textContent = '';
  var sc = passScore(fPass.value);
  passFeedback(fPass.value, true);
  if (eyeBtn && eyeBtn.classList.contains('on') && sc >= 2) lookAtEl(fPass);
});
on(eyeBtn, 'click', function () {
  var show = fPass.type === 'password';
  fPass.type = show ? 'text' : 'password';
  eyeBtn.classList.toggle('on', show);
  eyeBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
  eyeBtn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  if (active === fPass && !success) {
    if (show) {
      setEmo('peek', 'Peek-a-boo! Okay, I saw nothing else.', 'secret');
      lookAtEl(fPass);
    } else {
      setEmo('password', 'Back to hiding. I will not peek!', 'secret');
      setPupils(0, 0);
    }
    passFeedback(fPass.value, true);
  } else if (!success) {
    setEmo(show ? 'peek' : 'idle', show ? 'Peek-a-boo!' : lastMsg, '');
  }
  fPass.focus();
});
