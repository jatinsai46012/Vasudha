// The tour of the story page, offered at the end of the welcome and by "Guide me" in the top bar.
(function () {
  'use strict';

  var STEPS = [
    {
      target: '.hero-facts',
      title: 'Welcome to the field',
      text: 'VASUDHA knows 31,629 villages and 24 crops, in English and Telugu. Come, I will show you how it works.',
      mood: 'wel',
      act: 'wave'
    },
    {
      target: '#s1 .grid',
      title: 'Why I was built',
      text: 'Many crops are chosen by habit. Soil, water and weather decide whether they succeed.',
      mood: 'sad'
    },
    {
      target: '#s2 .grid',
      title: 'Four readings',
      text: 'I read the soil, the sky, the water and the plot, and weigh them together before I suggest anything.',
      mood: 'think',
      act: 'scan'
    },
    {
      target: '#dev',
      title: 'Inside the app',
      text: 'Type a village and the crops are ranked for that field, with a calendar for the season.',
      mood: 'curious',
      act: 'scan'
    },
    {
      target: '#fx',
      title: 'One farmer, one journey',
      text: 'Watch the steps play, from the first search to the alert in your email. Tap a step to see it again.',
      mood: 'watch'
    },
    {
      target: '#s7 .grid',
      title: 'All of Andhra Pradesh',
      text: 'Every one of the 28 districts is here, with its towns and villages.',
      mood: 'proud',
      act: 'dance'
    },
    {
      target: '#sch .charts',
      title: 'Numbers you can see',
      text: 'One example field, drawn four ways: scores, rain, water and habit.',
      mood: 'watch',
      act: 'scan'
    },
    {
      target: '#s8 .row',
      title: 'Your field is next',
      text: 'Sign in and start with your own village. I am flying ahead to wait for you.',
      mood: 'star',
      act: 'jump',
      next: 'Open VASUDHA'
    }
  ];

  function start() {
    if (!window.Guide || window.Guide.running()) return;
    var countdown = off; // the page opens the app by itself at the end; not while the tour is talking
    off = true;
    stopCd();
    window.Guide.start(STEPS, {
      bot: window.StoryBot,
      onEnd: function (done) {
        off = countdown;
        if (done) openApp();
      }
    });
  }

  window.addEventListener('bh:welcomed', function (e) {
    if (e.detail.tour) setTimeout(start, 2300);
  });
  var button = document.getElementById('guideMe');
  if (button) button.addEventListener('click', start);
})();
