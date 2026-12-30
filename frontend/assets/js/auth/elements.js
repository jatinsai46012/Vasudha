// The parts of the form and the bot that lives beside it.

'use strict';

// Elements
/* the shared flying robot; it lives in its own layer so it can fly in front of and behind the card */
var FLY = window.BHBot
  ? window.BHBot.create({
      cls: 'buddy',
      id: 'buddy',
      bubble: false,
      light: true,
      front: 3,
      back: 1,
      size: function () {
        var sc = $('.scene'),
          w = sc ? sc.offsetWidth : 300,
          h = sc ? sc.offsetHeight : 500;
        return window.innerWidth <= 960
          ? Math.max(72, Math.min(120, h * 0.39))
          : Math.max(150, Math.min(236, w * 0.76, h * 0.42));
      },
      area: function (s) {
        return {
          l: s.w * 0.55,
          r: window.innerWidth - s.w * 0.55,
          t: 78 + s.h * 0.4,
          b: window.innerHeight - s.h * 0.6
        };
      },
      onFrame: function (s) {
        placeBubble(s);
      },
      onTap: function () {
        botTap();
      }
    })
  : null;
var buddy = $('#buddy'),
  bubble = $('#bubble'),
  btext = $('#bubbleText');
var card = $('#card'),
  form = $('#authForm');
var fName = $('#fName'),
  fPlace = $('#fPlace'),
  fEmail = $('#fEmail'),
  fPhone = $('#fPhone'),
  fPass = $('#fPass');
var eyeBtn = $('#eyeBtn'),
  meter = $('#meter'),
  pHint = $('#passHint');
var eName = $('#errName'),
  ePlace = $('#errPlace'),
  eEmail = $('#errEmail'),
  ePhone = $('#errPhone'),
  ePass = $('#errPass');
var textFields = [fName, fPlace, fEmail, fPhone];
var INTRO_MSG = 'Hi! I am Kisan Bot, your flying field robot. Type your name and my sensors will watch.';
var submitBtn = $('#submitBtn'),
  portal = $('#portal'),
  portalT = $('#portalT');
var cprog = $('#cprog'),
  cprogBar = $('#cprogBar'),
  cprogT = $('#cprogT'),
  veil = $('#veil'),
  veilT = veil ? $('span', veil) : null;
var START_SEARCH = location.search; /* ?next=kisan returns to the Kisan Bot tab after sign-in */
var active = null,
  success = false,
  going = false,
  lastMsg = '';
