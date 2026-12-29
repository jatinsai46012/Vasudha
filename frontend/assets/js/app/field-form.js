// Reads the field form and starts a crop match.

'use strict';

// Form
function ctxFrom() {
  var a = parseFloat($('#fArea').value);
  return {
    place: SELECTED,
    ac: areaAc(a, $('#fUnit').value),
    soil: +$('#fSoil').value,
    season: $('#fSeason').value,
    water: $('#fWater').value,
    goal: $('#fGoal').value,
    prevCrop: $('#fPrevCrop').value,
    fert: $('#fFert').value
  };
}
function submit(e) {
  e.preventDefault();
  var a = parseFloat($('#fArea').value);
  if (!SELECTED) {
    $('#fErr').textContent = 'Choose a village, town or city first.';
    $('#q').focus();
    window.scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' });
    return;
  }
  if (!isFinite(a) || a <= 0) {
    $('#fErr').textContent = 'Enter a plot size greater than zero.';
    $('#fArea').focus();
    return;
  }
  if (a > 500) {
    $('#fErr').textContent = 'Plot size looks too large. Enter up to 500 units.';
    $('#fArea').focus();
    return;
  }
  $('#fErr').textContent = '';
  var ctx = ctxFrom(),
    ranked = rank(ctx);
  $('#run').setAttribute('disabled', '');
  runSeq(ctx, function () {
    $('#run').removeAttribute('disabled');
    render(ctx, ranked);
  });
}

// Wiring
