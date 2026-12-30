// What the bot feels and where it looks.

'use strict';

// Buddy face control
function setEmo(e, msg, tone) {
  var prevEmo = buddy ? buddy.getAttribute('data-emo') : '';
  if (buddy && prevEmo !== e) buddy.setAttribute('data-emo', e);
  if ((e === 'strong' || e === 'wel') && prevEmo !== e) powerPulse();
  if (msg !== undefined && msg !== null && btext) {
    btext.innerHTML = msg;
    lastMsg = msg;
    shiftBubble();
  }
  if (bubble) {
    bubble.classList.remove('listening', 'secret');
    if (tone === 'listen') bubble.classList.add('listening');
    if (tone === 'secret') bubble.classList.add('secret');
    bubble.classList.remove('pop');
    void bubble.offsetWidth;
    bubble.classList.add('pop');
  }
}
function setPupils(x, y) {
  /* while a field is being filled the robot watches that field; otherwise it follows the cursor itself */
  if (FLY) FLY.gaze(active ? x * 1.1 : null, active ? y * 1.1 : null);
}
function lookAt(x, y) {
  if (!buddy || x === null || x === undefined) {
    setPupils(0, 0);
    return;
  }
  var r = buddy.getBoundingClientRect();
  var cx = r.left + r.width * 0.5,
    cy = r.top + r.height * 0.42;
  var dx = x - cx,
    dy = y - cy,
    d = Math.sqrt(dx * dx + dy * dy) || 1;
  var m = Math.min(7, d / 55);
  setPupils((dx / d) * m, (dy / d) * m * 0.8);
}
function lookAtEl(el) {
  if (!el) return;
  var r = el.getBoundingClientRect();
  lookAt(r.left + r.width / 2, r.top + r.height / 2);
}
function fieldOf(el) {
  return el ? el.closest('.field') : null;
}
function markFocus() {
  [fName, fPlace, fEmail, fPhone, fPass].forEach(function (el) {
    var f = fieldOf(el);
    if (f) f.classList.toggle('focus', el === active);
  });
}
function markField(input, ok) {
  var f = fieldOf(input);
  if (!f) return;
  var v = input.value.trim();
  f.classList.toggle('filled', v.length > 0);
  f.classList.remove('invalid');
  if (ok !== undefined) f.classList.toggle('valid', !!ok && v.length > 0);
}
