// Opens the right form and reads messages from email links.

'use strict';

// Boot
var initialMode = 'login';
try {
  if (
    window.__BH_AUTH_MODE__ === 'signup' ||
    /(?:^|[#?&])signup\b/.test(location.hash + location.search) ||
    /\/signup(?:\.html)?$/.test(location.pathname)
  )
    initialMode = 'signup';
} catch (e) {}
setMode(initialMode);
try {
  var verifiedParam = new URLSearchParams(location.search).get('verified');
  if (verifiedParam === '1' || verifiedParam === '0') {
    setMode('login', { keepMsg: true });
    if (verifiedParam === '1') {
      setMsg('Your email is verified. Sign in with your password.', 'ok');
      setEmo('happy', 'Email verified! Sign in with your password.', 'listen');
    } else {
      setMsg(
        'That verification link is invalid or has expired. Sign in, or request a new code with Resend code.',
        'err'
      );
      setEmo('sad', 'That verification link did not work. Request a new code and try again.', '');
    }
    if (window.history && history.replaceState) {
      history.replaceState(null, '', location.pathname);
    }
  }
  var alertsParam = new URLSearchParams(location.search).get('alerts');
  if (alertsParam === 'verified' || alertsParam === 'unsubscribed' || alertsParam === 'invalid') {
    setMode('login', { keepMsg: true });
    if (alertsParam === 'verified') {
      setMsg(
        'Email verified. Weather alerts will now be sent to that address. Sign in to manage your alerts.',
        'ok'
      );
      setEmo('happy', 'Email verified! Weather alerts are on for that address.', 'listen');
    } else if (alertsParam === 'unsubscribed') {
      setMsg('You have been unsubscribed from weather alerts for that address.', 'ok');
      setEmo('happy', 'That address is unsubscribed from weather alerts.', 'listen');
    } else {
      setMsg('That alert link is invalid or has expired. Sign in to check your alert email settings.', 'err');
      setEmo('sad', 'That alert link did not work.', '');
    }
    if (window.history && history.replaceState) {
      history.replaceState(null, '', location.pathname);
    }
  }
} catch (e) {}
