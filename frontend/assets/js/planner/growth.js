// Growth stages and weather limits of each crop.

'use strict';

// Crop physiology (thresholds are typical agronomic values, indicative)
/* k=peak crop coefficient, hot=flowering heat threshold °C, cold=chilling night °C, wl=waterlogging
   sensitivity 0-1, hs=harvest-rain sensitivity 0-1, ex=paddy seepage mm/day, sf=stage fractions */
var CP = {
  Paddy: { k: 1.15, hot: 35, cold: 16, wl: 0.05, hs: 0.5, ty: 'cereal', ex: 4, sf: [0.16, 0.32, 0.22, 0.3] },
  Cotton: { k: 1.15, hot: 38, cold: 15, wl: 0.75, hs: 0.7, ty: 'fibre', sf: [0.1, 0.3, 0.32, 0.28] },
  Groundnut: { k: 1.05, hot: 36, cold: 15, wl: 0.8, hs: 0.6, ty: 'oil', sf: [0.1, 0.3, 0.3, 0.3] },
  Maize: { k: 1.2, hot: 35, cold: 10, wl: 0.75, hs: 0.5, ty: 'cereal', sf: [0.12, 0.33, 0.2, 0.35] },
  'Bengal gram': { k: 1, hot: 35, cold: 5, wl: 0.9, hs: 0.4, ty: 'pulse' },
  'Red gram': { k: 1.1, hot: 38, cold: 10, wl: 0.85, hs: 0.4, ty: 'pulse', sf: [0.08, 0.37, 0.25, 0.3] },
  'Black gram': { k: 1.05, hot: 38, cold: 15, wl: 0.85, hs: 0.6, ty: 'pulse' },
  'Green gram': { k: 1.05, hot: 39, cold: 15, wl: 0.85, hs: 0.6, ty: 'pulse' },
  Chilli: { k: 1.05, hot: 35, cold: 12, wl: 0.85, hs: 0.7, ty: 'veg', sf: [0.1, 0.25, 0.35, 0.3] },
  Turmeric: { k: 1.1, hot: 38, cold: 14, wl: 0.7, hs: 0.2, ty: 'rhizome', sf: [0.1, 0.3, 0.4, 0.2] },
  Sugarcane: { k: 1.2, hot: 40, cold: 10, wl: 0.35, hs: 0.1, ty: 'rhizome', sf: [0.12, 0.25, 0.43, 0.2] },
  Banana: { k: 1.1, hot: 38, cold: 14, wl: 0.6, hs: 0.2, ty: 'rhizome', sf: [0.12, 0.28, 0.35, 0.25] },
  Mango: { k: 0.8, hot: 42, cold: 8, wl: 0.5, hs: 0.2, ty: 'perennial', per: 1 },
  Sunflower: { k: 1.1, hot: 35, cold: 10, wl: 0.75, hs: 0.5, ty: 'oil' },
  Jowar: { k: 1, hot: 38, cold: 12, wl: 0.6, hs: 0.5, ty: 'cereal' },
  Bajra: { k: 1, hot: 42, cold: 15, wl: 0.6, hs: 0.4, ty: 'cereal' },
  Sesame: { k: 1, hot: 38, cold: 15, wl: 1, hs: 0.6, ty: 'oil' },
  Tobacco: { k: 1.1, hot: 38, cold: 12, wl: 0.8, hs: 0.5, ty: 'veg' },
  Coconut: { k: 0.9, hot: 40, cold: 12, wl: 0.4, hs: 0.1, ty: 'perennial', per: 1 },
  Cashew: { k: 0.8, hot: 40, cold: 12, wl: 0.4, hs: 0.1, ty: 'perennial', per: 1 },
  'Oil palm': { k: 1, hot: 38, cold: 12, wl: 0.3, hs: 0.1, ty: 'perennial', per: 1 },
  Ragi: { k: 1, hot: 36, cold: 10, wl: 0.6, hs: 0.4, ty: 'cereal' },
  Onion: { k: 1.05, hot: 35, cold: 8, wl: 0.85, hs: 0.7, ty: 'veg' },
  Tomato: { k: 1.1, hot: 35, cold: 10, wl: 0.85, hs: 0.4, ty: 'veg' }
};
var STN = {
  cereal: [
    'Germination / nursery',
    'Tillering & vegetative',
    'Flowering & grain set',
    'Grain filling & harvest'
  ],
  pulse: ['Germination & seedling', 'Vegetative growth', 'Flowering', 'Pod filling & harvest'],
  oil: ['Germination & seedling', 'Vegetative growth', 'Flowering & pod set', 'Pod filling & harvest'],
  fibre: [
    'Germination & seedling',
    'Vegetative growth',
    'Squaring & flowering',
    'Boll development & picking'
  ],
  veg: [
    'Nursery & transplanting',
    'Vegetative growth',
    'Flowering & fruit set',
    'Fruit / bulb development & harvest'
  ],
  rhizome: ['Planting & sprouting', 'Early growth & tillering', 'Grand growth', 'Maturity & harvest'],
  perennial: ['Planting & establishment', 'Root & canopy build-up', 'Maintenance growth (year 1)']
};
var STT = ['మొలక / స్థాపన', 'ఏపుగా పెరుగుదల', 'పూత & కాయ కట్టడం', 'కాయ / గింజ నిండటం & కోత'];
var STT3 = ['నాటడం & స్థాపన', 'వేరు & కొమ్మల పెరుగుదల', 'మొదటి సంవత్సర నిర్వహణ'];

/* pest / disease weather rules per crop: [rule id, crop-specific name] */
var PZ = {
  Paddy: [
    ['fungal', 'Blast & sheath blight'],
    ['bph', 'Brown planthopper & gall midge']
  ],
  Cotton: [
    ['fungal', 'Leaf spots & boll rot'],
    ['sucking', 'Jassids & whitefly'],
    ['borer', 'Bollworms'],
    ['pbw', 'Pink bollworm']
  ],
  Groundnut: [
    ['fungal', 'Tikka leaf spot & rust'],
    ['sucking', 'Thrips & bud necrosis'],
    ['rootrot', 'Collar rot']
  ],
  Maize: [
    ['fungal', 'Turcicum leaf blight'],
    ['armyworm', 'Fall armyworm']
  ],
  'Bengal gram': [
    ['cooldamp', 'Ascochyta blight & botrytis'],
    ['borer', 'Pod borer (Helicoverpa)']
  ],
  'Red gram': [
    ['borer', 'Pod borer (Helicoverpa)'],
    ['rootrot', 'Phytophthora blight & wilt']
  ],
  'Black gram': [
    ['sucking', 'Whitefly → yellow mosaic virus'],
    ['fungal', 'Powdery mildew & leaf spot']
  ],
  'Green gram': [
    ['sucking', 'Whitefly → yellow mosaic virus'],
    ['fungal', 'Powdery mildew & leaf spot']
  ],
  Chilli: [
    ['fungal', 'Anthracnose & leaf spot'],
    ['sucking', 'Thrips & mites (leaf curl)'],
    ['rootrot', 'Wilt & root rot']
  ],
  Turmeric: [
    ['fungal', 'Leaf blotch & leaf spot'],
    ['rootrot', 'Rhizome rot']
  ],
  Sugarcane: [
    ['rootrot', 'Red rot & wilt in waterlogged cane'],
    ['sucking', 'Woolly aphid & mites']
  ],
  Banana: [
    ['fungal', 'Sigatoka leaf spot'],
    ['rootrot', 'Panama wilt & rhizome rot']
  ],
  Mango: [['cooldamp', 'Anthracnose & powdery mildew']],
  Sunflower: [
    ['fungal', 'Alternaria blight & rust'],
    ['borer', 'Head borer'],
    ['sucking', 'Jassids']
  ],
  Jowar: [
    ['armyworm', 'Shoot fly & fall armyworm'],
    ['fungal', 'Grain mould']
  ],
  Bajra: [['fungal', 'Downy mildew & ergot']],
  Sesame: [
    ['rootrot', 'Root & stem rot'],
    ['sucking', 'Jassids → phyllody']
  ],
  Tobacco: [
    ['cooldamp', 'Blue mould & frog-eye'],
    ['sucking', 'Aphids & whitefly']
  ],
  Coconut: [['sucking', 'Eriophyid mite build-up']],
  Cashew: [
    ['sucking', 'Tea mosquito bug'],
    ['cooldamp', 'Anthracnose at flowering']
  ],
  'Oil palm': [],
  Ragi: [['fungal', 'Blast (neck & finger)']],
  Onion: [
    ['fungal', 'Purple blotch & downy mildew'],
    ['sucking', 'Thrips']
  ],
  Tomato: [
    ['cooldamp', 'Late blight'],
    ['fungal', 'Early blight & leaf spot'],
    ['sucking', 'Whitefly (leaf curl virus)'],
    ['borer', 'Fruit borer'],
    ['rootrot', 'Bacterial wilt']
  ]
};
var COV = { canal: 0.85, bore: 0.7, tank: 0.5, rain: 0 }; /* how much of a dry spell irrigation can cover */
var TAW = [170, 70, 190, 80, 120, 65, 130]; /* root-zone available water by soil index, mm */
var DRN = [8, 40, 6, 30, 20, 35, 15]; /* drainage of ponded water by soil index, mm/day */
var HORIZ = 365,
  SPIN = 30;

function seasonOf(ms) {
  var m = new Date(ms).getUTCMonth() + 1;
  return m >= 6 && m <= 9 ? 'kharif' : m === 10 || m === 11 || m === 12 || m === 1 ? 'rabi' : 'summer';
}
function makeStages(crop) {
  var cp = CP[crop.n],
    per = !!cp.per,
    H = per ? HORIZ : crop.dur,
    sf = per ? [0.2, 0.4, 0.4] : cp.sf || [0.15, 0.3, 0.25, 0.3],
    k = cp.k,
    kc;
  kc = per ? [0.45, 0.6, k] : [0.45, 0.5 * (0.45 + k) + 0.08, k, 0.72 * k];
  var names = STN[cp.ty],
    out = [],
    a = 0,
    i,
    cum = 0;
  for (i = 0; i < sf.length; i++) {
    cum += sf[i];
    var b = i === sf.length - 1 ? H : Math.round(H * cum);
    out.push({ n: names[i], te: per ? STT3[i] : STT[i], a: a, b: b, kc: kc[i] });
    a = b;
  }
  var idx = new Array(H);
  out.forEach(function (s, si) {
    for (var d = s.a; d < s.b; d++) idx[d] = si;
  });
  return { H: H, st: out, idx: idx, crit: per ? -1 : 2, per: per };
}
function stat0() {
  return {
    n: 0,
    rain: 0,
    tx: 0,
    tn: 0,
    etc: 0,
    eta: 0,
    stress: 0,
    hot: 0,
    hotX: 0,
    cold: 0,
    wet: 0,
    wetRun: 0,
    dryRun: 0,
    r3: 0,
    wl: 0,
    irr: 0,
    irrN: 0
  };
}
