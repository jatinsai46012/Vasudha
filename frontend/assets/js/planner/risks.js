// Pests, diseases and weather problems, and what to do about them.

'use strict';

// Pest / disease weather triggers
function ruleHit(id, st) {
  var i, s, wf, txm, tnm;
  function each(list, fn) {
    for (var q = 0; q < list.length; q++) {
      var x = st[list[q]];
      if (x && x.n > 2) {
        var m = fn(x);
        if (m) return list[q];
      }
    }
    return -1;
  }
  switch (id) {
    case 'fungal':
      return each([1, 2, 3], function (x) {
        return x.wet / x.n >= 0.4 && x.tn / x.n >= 18;
      });
    case 'cooldamp':
      return each([1, 2, 3], function (x) {
        return x.tn / x.n <= 20 && x.wet / x.n >= 0.15;
      });
    case 'sucking':
      return each([1, 2], function (x) {
        return x.dryRun >= 8 && x.tx / x.n >= 32;
      });
    case 'borer':
      return each([2, 3], function (x) {
        return x.wet / x.n >= 0.3 && x.tx / x.n <= 33;
      });
    case 'armyworm':
      return each([0, 1], function (x) {
        return x.tx / x.n >= 30 && x.wet / x.n <= 0.3 && x.dryRun >= 5;
      });
    case 'bph':
      return each([1, 2], function (x) {
        return x.wet / x.n >= 0.35 && x.tn / x.n >= 23;
      });
    case 'pbw':
      return each([3], function (x) {
        return x.tx / x.n >= 30 && x.wet / x.n >= 0.15;
      });
    case 'rootrot':
      return each([0, 1, 2, 3], function (x) {
        return x.r3 >= 90 || x.wl >= 4;
      });
  }
  return -1;
}
function evalYear(R, S_, cp, crop, ctx, sow) {
  var st = R.st,
    crit = S_.crit,
    cov = COV[ctx.water],
    per = S_.per,
    paddy = crop.n === 'Paddy',
    i,
    f = {},
    pen = {};
  var w = 0,
    ws = 0;
  for (i = 0; i < st.length; i++) {
    var wi = i === crit ? 2.2 : 1;
    ws += wi;
    w += wi * (st[i].n ? st[i].stress / st[i].n : 0);
  }
  var Wd = w / ws,
    stressTot = 0,
    wl = 0,
    cold = 0,
    hotOther = 0;
  st.forEach(function (s, ix) {
    stressTot += s.stress;
    wl += s.wl;
    cold += s.cold;
    if (ix !== crit) hotOther += s.hot;
  });
  var hc = crit >= 0 ? st[crit].hot : 0,
    early = (st[0].hotX || 0) + (st[1] ? st[1].hotX : 0);
  if (hc >= 3) f.heat_flower = { mag: hc, stage: crit };
  if (early >= 3) f.heat_early = { mag: early, stage: st[0].hotX >= st[1].hotX ? 0 : 1 };
  if (cold >= 3 && cp.cold >= 8) {
    var cs = 0,
      cm = 0;
    st.forEach(function (s, ix) {
      if (s.cold > cm) {
        cm = s.cold;
        cs = ix;
      }
    });
    f.cold = { mag: cold, stage: cs };
  }
  if (crit >= 0 && st[crit].stress >= 4)
    f.drought_crit = { mag: st[crit].stress, stage: crit, dry: st[crit].dryRun };
  if (stressTot >= 10) {
    var ds = 0,
      dm = 0;
    st.forEach(function (s, ix) {
      if (s.stress > dm) {
        dm = s.stress;
        ds = ix;
      }
    });
    f.drought = { mag: stressTot, stage: ds, dry: st[ds].dryRun };
  }
  if (!per && !paddy && R.rain10 < 15 && R.sw0 < 0.4) f.germ_dry = { mag: R.rain10, stage: 0 };
  if (!per && !paddy && R.rain5 >= 60) f.crust = { mag: R.rain5, stage: 0 };
  if (cp.wl >= 0.4 && wl >= 3) {
    var wsx = 0,
      wm = 0;
    st.forEach(function (s, ix) {
      if (s.wl > wm) {
        wm = s.wl;
        wsx = ix;
      }
    });
    f.waterlog = { mag: wl, stage: wsx };
  }
  if (!per && cp.hs >= 0.3 && R.rain15 >= 40) f.harvest_rain = { mag: R.rain15, stage: st.length - 1 };
  if (ctx.soil === 1 && stressTot >= 8) f.salt = { mag: stressTot, stage: 0 };
  var hits = 0;
  (PZ[crop.n] || []).forEach(function (z) {
    var s = ruleHit(z[0], st);
    if (s >= 0) {
      f['z:' + z[0]] = { mag: 1, stage: Math.min(s, st.length - 1), name: z[1], rule: z[0] };
      hits++;
    }
  });
  var se = crop.se[seasonOf(sow)] || 0;
  pen.drought = 62 * Math.pow(Wd, 0.85) * (1 - 0.9 * cov);
  pen.heat =
    Math.min(28, 6 * Math.max(0, hc - 1)) +
    Math.min(8, 0.4 * hotOther) +
    (f.heat_early ? Math.min(8, early) : 0);
  pen.cold = Math.min(18, 3 * cold * (cp.cold >= 8 ? 1 : 0));
  pen.water = cp.wl * Math.min(25, 5 * wl);
  pen.germ = (f.germ_dry ? 12 * (1 - 0.9 * cov) : 0) + (f.crust ? 8 : 0);
  pen.harvest = f.harvest_rain ? cp.hs * Math.min(18, R.rain15 / 4) : 0;
  pen.pest = Math.min(20, 5 * hits);
  pen.season = (1 - se) * (per ? 9 : 30);
  var tot = 0,
    k;
  for (k in pen) tot += pen[k];
  return { score: clamp(100 - tot, 0, 100), pen: pen, f: f };
}
function analyze(D, crop, ctx, sow, full) {
  var cp = CP[crop.n],
    S_ = makeStages(crop),
    runs = [],
    Y;
  for (Y = D.C.y0; Y <= D.C.y1; Y++) {
    var W = windowFor(D, Y, sow, S_.H);
    if (!W) continue;
    var R = sim(W, S_, cp, ctx.soil, false),
      ev = evalYear(R, S_, cp, crop, ctx, sow);
    runs.push({ Y: Y, R: R, ev: ev, Ri: full ? sim(W, S_, cp, ctx.soil, true) : null });
  }
  if (runs.length < 3) return null;
  var sc = runs.map(function (x) {
      return x.ev.score;
    }),
    med = pct(sc, 0.5);
  var A = {
    crop: crop,
    cp: cp,
    S_: S_,
    sow: sow,
    runs: runs,
    sc: sc,
    med: med,
    p20: pct(sc, 0.2),
    p80: pct(sc, 0.8),
    bad:
      sc.filter(function (v) {
        return v < 55;
      }).length / sc.length,
    n: runs.length
  };
  var best = runs[0],
    bd = 1e9;
  runs.forEach(function (x) {
    var d = Math.abs(x.ev.score - med);
    if (d < bd) {
      bd = d;
      best = x;
    }
  });
  A.typ = best;
  var lim = '',
    lv = 0,
    pk = {};
  runs.forEach(function (x) {
    for (var k in x.ev.pen) {
      (pk[k] = pk[k] || []).push(x.ev.pen[k]);
    }
  });
  for (var k in pk) {
    var v = pct(pk[k], 0.5);
    if (v > lv) {
      lv = v;
      lim = k;
    }
  }
  A.lim = lv >= 4 ? lim : '';
  return A;
}

// Issue catalogue
var LIM = {
  drought: 'dry spells and soil-moisture stress',
  heat: 'heat at flowering',
  cold: 'cold nights',
  water: 'waterlogging',
  germ: 'germination conditions',
  harvest: 'rain at harvest',
  pest: 'disease and pest weather',
  season: 'season mismatch'
};
var ISS = {
  heat_flower: {
    en: 'Heat stress at flowering',
    te: 'పూత సమయంలో వేడి ఒత్తిడి',
    w: 3,
    tf: 'పూత సమయంలో ఉదయం/సాయంత్రం తడి ఇవ్వండి; విత్తే తేదీని మార్చండి; మల్చింగ్ చేయండి.',
    fix: function (c) {
      return [
        'Shift sowing so flowering falls in a cooler fortnight — the best-window finder below does this for you.',
        'Irrigate in the evening or early morning during flowering; a light irrigation drops canopy temperature.',
        'Mulch the rows and avoid nitrogen top-dressing during hot spells.',
        'Choose a heat-tolerant, shorter-duration variety next season.'
      ];
    },
    why: function (x) {
      return (
        'In ' +
        x.k +
        ' of ' +
        x.N +
        ' past years there were ' +
        x.m +
        '+ days at or above ' +
        x.cp.hot +
        '°C during flowering.'
      );
    }
  },
  heat_early: {
    en: 'Scorching heat on young crop',
    te: 'లేత పంటపై ఎండ తీవ్రత',
    w: 1.5,
    tf: 'లేత మొక్కలకు తరచూ తేలికపాటి తడులు ఇవ్వండి; మల్చింగ్ / నీడ కల్పించండి.',
    fix: function (c) {
      return [
        'Give light, frequent irrigations to seedlings on hot afternoons; do not let the top layer bake.',
        'Mulch or shade nursery beds; sow a little deeper on light soils.',
        'Delay transplanting until the hottest days pass.'
      ];
    },
    why: function (x) {
      return (
        'Very hot days (above ' +
        Math.min(x.cp.hot + 4, 42) +
        '°C) hit the seedling stage in ' +
        x.k +
        ' of ' +
        x.N +
        ' years.'
      );
    }
  },
  cold: {
    en: 'Cold nights',
    te: 'చలి రాత్రులు',
    w: 2,
    tf: 'చలి రాత్రుల్లో సాయంత్రం తేలికపాటి తడి ఇవ్వండి; నారుమడిని కప్పండి; చలి తట్టుకునే రకాలు వాడండి.',
    fix: function (c) {
      return [
        'Give a light irrigation in the evening before a cold night — wet soil holds heat.',
        'Cover nursery beds with straw or plastic tunnel overnight.',
        'Avoid transplanting or sowing right before a cold spell; pick a hardy variety.'
      ];
    },
    why: function (x) {
      return (
        'Nights fell to ' +
        x.cp.cold +
        '°C or below on ' +
        x.m +
        '+ days in ' +
        x.k +
        ' of ' +
        x.N +
        ' years.'
      );
    }
  },
  drought_crit: {
    en: 'Dry spell at the critical stage',
    te: 'కీలక దశలో వర్షాభావం',
    w: 3,
    tf: 'పూత / కాయ దశలో తప్పక తడి ఇవ్వండి; మల్చింగ్ చేయండి; నీటి వసతి లేకుంటే తక్కువ నీరు కావాల్సిన పంట ఎంచుకోండి.',
    fix: function (c) {
      return c.cov >= 0.7
        ? [
            'Plan irrigation for this stage now: confirm your canal turn or bore/pump and power supply.',
            'Irrigate when the soil dries to about half; skip a fixed calendar.',
            'Mulch to cut evaporation and keep one protective irrigation in reserve.'
          ]
        : [
            'Keep one protective irrigation (lift, tank or borewell) reserved for this stage — it is worth more here than anywhere else.',
            'Mulch and weed early so the crop is not sharing scarce moisture.',
            'On rain-fed land, shorten the crop cycle or choose a lower-water crop (see the ranked list above).',
            'Use farm-pond or tank water for a single critical irrigation rather than spreading it thin.'
          ];
    },
    why: function (x) {
      return (
        (x.cov >= 0.5
          ? 'Without irrigation, soil moisture would fall into stress'
          : 'Soil moisture fell into stress') +
        ' for about ' +
        x.m +
        ' days during this stage in ' +
        x.k +
        ' of ' +
        x.N +
        ' years; the longest dry spell was typically ' +
        x.dry +
        ' days.'
      );
    }
  },
  drought: {
    en: 'Soil-moisture deficit',
    te: 'నేల తేమ లోపం',
    w: 2,
    tf: 'నేల తేమ కాపాడండి: మల్చింగ్, అంతర సేద్యం; అవసరమైనప్పుడు రక్షక తడి ఇవ్వండి.',
    fix: function (c) {
      return [
        'Conserve moisture: mulch, inter-cultivation, and keep weeds off.',
        'Irrigate at the stages marked in the stage cards instead of on a fixed calendar.',
        c.cov >= 0.7
          ? 'Book water early — demand peaks when everyone irrigates at once.'
          : 'Consider a shorter-duration variety or a smaller area under this crop.'
      ];
    },
    why: function (x) {
      return (
        (x.cov >= 0.5
          ? 'Without irrigation, soil moisture would be in stress'
          : 'Soil moisture was in stress') +
        ' on about ' +
        x.m +
        ' days across the cycle in ' +
        x.k +
        ' of ' +
        x.N +
        ' years.'
      );
    }
  },
  germ_dry: {
    en: 'Dry seedbed at sowing',
    te: 'విత్తనం మొలకకు తేమ లేదు',
    w: 2,
    tf: 'వర్షం లేదా తడి వచ్చాక విత్తండి; తేమ తక్కువగా ఉంటే విత్తడం ఆపండి.',
    fix: function (c) {
      return [
        'Do not sow into dry soil hoping for rain — wait for at least 25–30 mm in a week, or give a pre-sowing irrigation.',
        'Treat seed and sow at the recommended depth so it can wait a few days for moisture.',
        c.cov >= 0.5
          ? 'Give a pre-sowing irrigation and sow on moist soil.'
          : 'On rain-fed land, sow on the first good rain and keep seed reserve for re-sowing.'
      ];
    },
    why: function (x) {
      return (
        'Less than 15 mm fell in the first 10 days on a dry seedbed in ' + x.k + ' of ' + x.N + ' years.'
      );
    }
  },
  crust: {
    en: 'Heavy rain right after sowing',
    te: 'విత్తిన వెంటనే భారీ వర్షం',
    w: 1.5,
    tf: 'విత్తిన వెంటనే భారీ వర్షం రాకుండా చూసి విత్తండి; మురుగు నీరు తీయండి; అవసరమైతే మళ్లీ విత్తండి.',
    fix: function (c) {
      return [
        'Check the 3-day forecast before sowing; hold seed back if heavy rain is due.',
        'Sow on ridges or broad-bed-and-furrow so water drains away from the seed row.',
        'Break the surface crust with a light rake or rotary hoe if seedlings cannot emerge; keep seed for gap-filling.'
      ];
    },
    why: function (x) {
      return (
        'More than 60 mm fell in the first 5 days after sowing in ' +
        x.k +
        ' of ' +
        x.N +
        ' years (crusting, wash-out, rotting).'
      );
    }
  },
  waterlog: {
    en: 'Waterlogging',
    te: 'నీరు నిలవడం',
    w: 2.5,
    tf: 'పొలంలో నీరు నిలవకుండా కాలువలు తీయండి; నీరు పోయాక అంతర సేద్యం చేయండి.',
    fix: function (c) {
      return [
        'Cut drainage furrows before the rainy weeks; every 6 rows on black soil.',
        'Use raised beds or ridges for ' + c.crop.n.toLowerCase() + '; it is sensitive to standing water.',
        'After water drains, break the crust, weed and top-dress nitrogen in two small splits — heavy rain washes it out.',
        'Do not work the field while it is wet.'
      ];
    },
    why: function (x) {
      return (
        'Water stood on the field for about ' +
        x.m +
        ' days in ' +
        x.k +
        ' of ' +
        x.N +
        " years (on this soil's drainage)."
      );
    }
  },
  harvest_rain: {
    en: 'Rain at harvest',
    te: 'కోత సమయంలో వర్షం',
    w: 2,
    tf: 'కోత ముందుగా చేసి ఆరబెట్టండి; వర్షం సూచన ఉంటే టార్పాలిన్‌తో కప్పండి.',
    fix: function (c) {
      return [
        'Watch the 16-day planner below; harvest in the dry window and do not wait for the last field to ripen.',
        'Keep tarpaulins and a threshing floor ready; stack produce off the ground.',
        'Dry to safe moisture before storing — wet grain and pods sprout or turn mouldy within days.'
      ];
    },
    why: function (x) {
      return (
        'Around ' +
        x.m +
        ' mm of rain fell in the last 15 days before harvest in ' +
        x.k +
        ' of ' +
        x.N +
        ' years.'
      );
    }
  },
  salt: {
    en: 'Salt build-up in dry spells',
    te: 'ఉప్పు చేరడం',
    w: 1.5,
    tf: 'మంచి నీటితో తడి ఇవ్వండి; మల్చింగ్ చేయండి; ఉప్పు తట్టుకునే రకాలు ఎంచుకోండి.',
    fix: function (c) {
      return [
        'Test irrigation-water EC before the season; use the best-quality water at germination and flowering.',
        'Mulch heavily — it cuts evaporation, which is what pulls salt to the surface.',
        'Irrigate lightly and often rather than heavily and rarely on sandy saline soil.'
      ];
    },
    why: function (x) {
      return (
        'Dry stretches on saline sandy soil pull salts to the surface; stress days occurred in ' +
        x.k +
        ' of ' +
        x.N +
        ' years.'
      );
    }
  },
  fungal: {
    en: 'Fungal diseases in wet weather',
    te: 'శిలీంధ్ర తెగుళ్లు (తడి వాతావరణం)',
    w: 2,
    tf: 'ఆకులు తడిగా ఉండకుండా చూడండి; మొదటి లక్షణాలు కనిపించగానే సిఫార్సు చేసిన మందు పొడి వాతావరణంలో పిచికారీ చేయండి.',
    fix: function (c) {
      return [
        'Keep foliage dry: irrigate in the morning, open the canopy with proper spacing and weeding.',
        'Scout twice a week during and for 3–5 days after a wet spell; act on the first spots.',
        'If a spray is needed, use the fungicide your Agriculture Officer / KVK recommends for ' +
          c.crop.n.toLowerCase() +
          ', in a dry window so rain does not wash it off.',
        'Remove badly infected leaves and crop debris; avoid excess nitrogen.'
      ];
    },
    why: function (x) {
      return (
        'Wet, humid conditions (rain on 4 in 10 days or more) occurred in ' +
        x.k +
        ' of ' +
        x.N +
        ' years during this stage.'
      );
    }
  },
  cooldamp: {
    en: 'Disease in cool, damp weather',
    te: 'చల్లని తడి వాతావరణ తెగులు',
    w: 2,
    tf: 'చల్లని తడి వాతావరణంలో ఆకులు తడవకుండా చూడండి; తొలి దశలోనే సిఫార్సు మందు పిచికారీ చేయండి.',
    fix: function (c) {
      return [
        'Avoid evening irrigation and overhead watering; keep canopy dry through cool nights.',
        'Use disease-free seed or seedlings and a resistant variety where available.',
        'At the first symptoms, spray the product recommended locally for ' +
          c.crop.n.toLowerCase() +
          ' in a dry window.'
      ];
    },
    why: function (x) {
      return 'Cool nights with damp spells occurred in ' + x.k + ' of ' + x.N + ' years during this stage.';
    }
  },
  sucking: {
    en: 'Sucking pests in hot, dry spells',
    te: 'రసం పీల్చే పురుగులు (పొడి వేడి)',
    w: 2,
    tf: 'పసుపు జిగురు అట్టలు పెట్టండి; వేప నూనె పిచికారీ చేయండి; ఆకుల అడుగున పరిశీలించండి.',
    fix: function (c) {
      return [
        'Put up yellow sticky traps early and check the underside of leaves weekly.',
        'Start with neem-based sprays and reflective mulch where practical; spare natural enemies.',
        'Avoid excess nitrogen and keep the crop from water stress — stressed plants attract more pests.',
        'Use chemicals only at the local threshold and as recommended by the KVK.'
      ];
    },
    why: function (x) {
      return (
        'A hot dry stretch of 8+ days occurred during this stage in ' +
        x.k +
        ' of ' +
        x.N +
        ' years — the classic trigger for thrips, mites, whitefly and jassids.'
      );
    }
  },
  borer: {
    en: 'Borers in cloudy, humid weather',
    te: 'కాయ / మొగ్గ తొలుచు పురుగులు',
    w: 2,
    tf: 'లింగాకర్షక బుట్టలు పెట్టండి; పురుగులను ఏరివేయండి; అవసరమైతేనే సిఫార్సు మందు వాడండి.',
    fix: function (c) {
      return [
        'Install pheromone traps (about 5 per acre) at the start of flowering and record moth catch weekly.',
        'Hand-pick larvae, use bird perches and border/trap crops.',
        'Use NPV/Bt or the locally recommended product when catches cross the threshold.'
      ];
    },
    why: function (x) {
      return 'Cloudy, damp spells during flowering/fruiting occurred in ' + x.k + ' of ' + x.N + ' years.';
    }
  },
  armyworm: {
    en: 'Armyworm / stem borer pressure',
    te: 'కత్తెర పురుగు / కాండం తొలుచు పురుగు',
    w: 1.5,
    tf: 'మొదటి 40 రోజులు వారానికి రెండుసార్లు పరిశీలించండి; ఆలస్యం చేయకుండా నివారణ చర్యలు తీసుకోండి.',
    fix: function (c) {
      return [
        'Scout twice a week for the first 40 days, checking whorls for fresh damage.',
        'Act on early-instar larvae with the recommended bio-pesticide or product; late sprays fail.',
        'Avoid staggered sowing next to earlier maize/sorghum; keep field borders clean.'
      ];
    },
    why: function (x) {
      return (
        'Warm, dryish early-growth weather favourable to armyworm occurred in ' +
        x.k +
        ' of ' +
        x.N +
        ' years.'
      );
    }
  },
  bph: {
    en: 'Brown planthopper & gall midge',
    te: 'దోమ పోటు',
    w: 2,
    tf: 'పొలంలో నీరు అలాగే ఉంచకుండా తీసేయండి; నత్రజని ఎక్కువ వేయకండి; దోమ ఉధృతి చూసి మాత్రమే మందు వాడండి.',
    fix: function (c) {
      return [
        'Drain the field for 2–3 days when hoppers appear at the base of tillers; leave alley rows for airflow.',
        'Avoid excess nitrogen; use light traps to monitor.',
        'Spray only when the threshold is crossed and only the recommended product, directed at the plant base.'
      ];
    },
    why: function (x) {
      return (
        'Humid, warm, cloudy spells in the tillering–flowering phase occurred in ' +
        x.k +
        ' of ' +
        x.N +
        ' years.'
      );
    }
  },
  pbw: {
    en: 'Pink bollworm build-up',
    te: 'గులాబీ రంగు పురుగు',
    w: 2,
    tf: 'లింగాకర్షక బుట్టలు పెట్టండి; పంట అవశేషాలు తొలగించండి; సకాలంలో పంట ముగించండి.',
    fix: function (c) {
      return [
        'Pheromone traps from square formation; track moth catches weekly.',
        'Close the crop on time — do not let late bolls feed the next generation.',
        'Destroy crop residue and avoid ratooning.'
      ];
    },
    why: function (x) {
      return 'Warm, humid boll-development weather occurred in ' + x.k + ' of ' + x.N + ' years.';
    }
  },
  rootrot: {
    en: 'Wilt & root rot after heavy rain',
    te: 'వేరు / మొదలు కుళ్లు & వడలు తెగులు',
    w: 2.5,
    tf: 'మురుగు కాలువలు వెంటనే తీయండి; నేల ఆరే వరకు తడి ఇవ్వకండి; వేరు మొదళ్ల వద్ద సిఫార్సు మందు పోయండి.',
    fix: function (c) {
      return [
        'Open drainage furrows the moment heavy rain is forecast; raise beds where possible.',
        'Hold irrigation until the topsoil dries; do not enter or cultivate a wet field.',
        'Drench the collar with the recommended fungicide or Trichoderma on affected patches, and remove wilted plants.'
      ];
    },
    why: function (x) {
      return (
        'A 3-day rainfall of 90 mm or more, or several days of standing water, occurred in ' +
        x.k +
        ' of ' +
        x.N +
        ' years.'
      );
    }
  }
};
function issuesFor(A, ctx) {
  var N = A.n,
    cnt = {},
    out = [],
    cov = COV[ctx.water],
    crop = A.crop;
  A.runs.forEach(function (x) {
    for (var k in x.ev.f) {
      var f = x.ev.f[k];
      (cnt[k] = cnt[k] || []).push(f);
    }
  });
  Object.keys(cnt).forEach(function (k) {
    var arr = cnt[k],
      p = arr.length / N,
      rule = k.indexOf('z:') === 0 ? k.slice(2) : k,
      def = ISS[rule];
    if (!def || p < 0.15) return;
    var mags = arr.map(function (f) {
        return f.mag;
      }),
      m = r0(pct(mags, 0.5)),
      dry = r0(
        pct(
          arr.map(function (f) {
            return f.dry || 0;
          }),
          0.5
        )
      );
    var stg = {},
      best = 0,
      sIx = arr[0].stage;
    arr.forEach(function (f) {
      stg[f.stage] = (stg[f.stage] || 0) + 1;
      if (stg[f.stage] > best) {
        best = stg[f.stage];
        sIx = f.stage;
      }
    });
    var name = arr[0].name || def.en,
      sev = p >= 0.6 ? 3 : p >= 0.35 ? 2 : 1;
    if ((k === 'drought_crit' || k === 'drought') && cov >= 0.7) sev = Math.max(1, sev - 1);
    var info = { k: arr.length, N: N, m: m, dry: dry, cp: A.cp, crop: crop, cov: cov },
      title = def.en;
    if (arr[0].name) {
      title = arr[0].name;
    }
    var en = title,
      sub = def.en;
    if ((k === 'drought_crit' || k === 'drought') && cov >= 0.7) {
      en =
        k === 'drought_crit'
          ? 'Irrigation must be ready at ' + A.S_.st[sIx].n.toLowerCase()
          : 'Irrigation demand across the cycle';
    }
    out.push({
      id: k,
      en: en,
      sub: arr[0].name && arr[0].name !== def.en ? def.en : '',
      te: def.te,
      tf: def.tf,
      p: p,
      sev: sev,
      stage: sIx,
      score: p * def.w * sev,
      why: def.why(info),
      fix: def.fix({ cov: cov, crop: crop }),
      k: arr.length,
      N: N
    });
  });
  /* calendar hazards not derivable from the 12-year series */
  var coastal = !RAYALA[DIST[ST.place.d]],
    e = A.sow + A.S_.H * DAY;
  var mS = new Date(A.sow).getUTCMonth(),
    overl = function () {
      var t;
      for (t = A.sow; t <= e; t += 7 * DAY) {
        var d = new Date(t),
          m = d.getUTCMonth() + 1,
          dd = d.getUTCDate();
        if ((m === 10 && dd >= 15) || m === 11 || (m === 12 && dd <= 15)) return true;
      }
      return false;
    };
  if (coastal && overl()) {
    out.push({
      id: 'cyclone',
      en: 'Cyclone / heavy north-east monsoon spell',
      te: 'తుఫాను / ఈశాన్య రుతుపవనాల వర్షం',
      tf: 'తుఫాను హెచ్చరికలు గమనించండి; కోతకు వచ్చిన పంటను ముందే కోయండి; మురుగు కాలువలు సిద్ధం చేయండి.',
      p: 0.3,
      sev: 2,
      stage: -1,
      score: 1.6,
      k: 0,
      N: 0,
      static: true,
      why: 'Mid-October to mid-December is the cyclone and north-east monsoon window on the Andhra coast; your crop cycle overlaps it. Roughly one year in three brings a damaging system to some part of the coast.',
      fix: [
        'Follow IMD cyclone bulletins and the district alert; do not wait for a landfall forecast to act.',
        'Cut drains and clear outlets before the season starts; harvest mature crop ahead of a warning and keep produce dry and raised.',
        'Prop banana and tall crops before winds; drain tanks and keep seed and inputs off the ground.'
      ]
    });
  }
  var seasonOK = crop.se[seasonOf(A.sow)] || 0;
  if (seasonOK < 0.5 && !A.S_.per) {
    out.push({
      id: 'season',
      en: 'Off-season sowing for ' + crop.n,
      te: 'సీజన్‌కు విరుద్ధమైన విత్తనం',
      tf: 'ఈ పంటకు ఈ కాలం అనుకూలం కాదు; సరైన సీజన్ ఎంచుకోండి.',
      p: 1,
      sev: seasonOK < 0.3 ? 3 : 2,
      stage: -1,
      score: 3 * (1 - seasonOK) * 3,
      k: 0,
      N: 0,
      static: true,
      why:
        crop.n +
        ' scores only ' +
        r0(seasonOK * 100) +
        '% for a ' +
        seasonOf(A.sow) +
        " sowing in VASUDHA's crop table — day length, temperature and market window usually work against it.",
      fix: [
        "Sow in the crop's own season — the best-window finder below shows when it fits.",
        'If you must sow now, pick a shorter-duration variety and plan more irrigation and protection.'
      ]
    });
  }
  out.sort(function (a, b) {
    return b.score - a.score;
  });
  return out;
}
