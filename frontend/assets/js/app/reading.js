// The short "reading your field" sequence before the results.

'use strict';

// Analysis sequence
var seqT = [];
function clearSeq() {
  seqT.forEach(clearTimeout);
  seqT = [];
}
function runSeq(ctx, done) {
  var steps = [
    ['Locating field', 'Resolving ' + ctx.place.n + ' in ' + DIST[ctx.place.d] + '…', 12],
    ['Reading the ground', 'Sampling ' + SOIL[ctx.soil].n.toLowerCase() + ' horizon…', 34],
    ['Reading the sky', SEASON[ctx.season].n + ' window · ' + SEASON[ctx.season].w + '…', 56],
    ['Weighing the water', WATER[ctx.water].n + ' reliability…', 74],
    ['Ranking crops', 'Scoring 24 crops against your field…', 92],
    ['Reading complete', 'Preparing your advisory…', 100]
  ];
  var seq = $('#seq');
  seq.classList.add('on');
  seq.setAttribute('aria-hidden', 'false');
  clearSeq();
  var per = RM ? 140 : 520;
  steps.forEach(function (s, i) {
    seqT.push(
      setTimeout(function () {
        $('#seqTitle').textContent = s[0];
        $('#seqStep').textContent = s[1];
        $('#seqBar').style.width = s[2] + '%';
      }, i * per)
    );
  });
  seqT.push(
    setTimeout(
      function () {
        seq.classList.remove('on');
        seq.setAttribute('aria-hidden', 'true');
        $('#seqBar').style.width = '0%';
        done();
      },
      steps.length * per + (RM ? 120 : 380)
    )
  );
}
