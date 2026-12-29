// Password strength.

'use strict';

// Password strength
function passScore(v) {
  if (!v) return 0;
  var s = 0;
  if (v.length >= 6) s++;
  if (v.length >= 8) s++;
  if (v.length >= 12) s++;
  if (/[A-Za-z]/.test(v) && /\d/.test(v)) s++;
  if (/[^A-Za-z0-9]/.test(v)) s++;
  if (v.length < 6) s = 1;
  return Math.min(4, s);
}
function passFeedback(v, focused) {
  var sc = passScore(v);
  if (meter) meter.setAttribute('data-level', String(sc));
  if (pHint) {
    pHint.className = 'hint' + (sc === 1 ? ' warn' : sc >= 3 ? ' ok' : '');
    pHint.textContent = !v
      ? 'Use 8+ characters with a number or symbol.'
      : sc <= 1
        ? 'Weak password. Add more letters, a number and a symbol.'
        : sc === 2
          ? 'Okay. Make it 8+ characters with a number and a symbol.'
          : sc === 3
            ? 'Good. Add a symbol (like @ or #) to make it strong.'
            : 'Strong password. Well done!';
  }
  if (success) return sc;
  if (focused || active === fPass) {
    if (eyeBtn && eyeBtn.classList.contains('on')) {
      setEmo('peek', undefined, 'secret');
    } else if (!v) setEmo('password', 'I am not looking. Type when you are ready.', 'secret');
    else if (sc <= 1) setEmo('weak', 'Hmm, that one is easy to guess. Add a number or a symbol.', 'secret');
    else if (sc <= 3) setEmo('medium', 'Getting better. Keep going, I am still not peeking.', 'secret');
    else setEmo('strong', 'Wow, strong password! Even I cannot guess it.', 'listen');
  }
  return sc;
}
