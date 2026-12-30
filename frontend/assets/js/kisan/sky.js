/* Kisan Bot page: flying over the fields at dusk (WebGL)
   One full-screen shader: sunset sky, stars, clouds and a mosaic of paddy,
   wheat, chilli and flooded plots sliding under the bot.
   KisanSky.speed(v)  0 = cruise, 1 = warp.  KisanSky.bank(v)  lean -1..1
   KisanSky.mood('night' | 'dawn' | '')  aurora while thinking, sunrise with the answer */
(function () {
  'use strict';
  var cv = document.getElementById('sky');
  var api = (window.KisanSky = {
    ok: false,
    speed: function () {},
    bank: function () {},
    flash: function () {},
    mood: function () {},
    still: function () {}
  });
  if (!cv) return;
  var gl = null;
  try {
    gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (e) {}
  if (!gl) {
    cv.style.display = 'none';
    return;
  }

  var VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  var FS = [
    'precision highp float;',
    'uniform vec2 R;uniform float T,D,W,B,F,N,G;',
    'float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}',
    'float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n2(p);p=p*2.03+vec2(17.,9.);a*=.5;}return s;}',
    'vec3 skyc(float y){vec3 c=mix(vec3(.98,.56,.30),vec3(.50,.28,.40),smoothstep(0.,.16,y));c=mix(c,vec3(.17,.14,.33),smoothstep(.1,.34,y));c=mix(c,vec3(.022,.042,.115),smoothstep(.26,.72,y));vec3 q=mix(vec3(.10,.20,.30),vec3(.012,.028,.085),smoothstep(0.,.5,y));return mix(mix(c,q,N*.9),c+vec3(.30,.17,.05)*(1.-smoothstep(0.,.55,y)),G*(1.-N));}',
    'void main(){',
    '  vec2 u=(gl_FragCoord.xy-.5*R)/R.y;',
    '  float a=B*.13;u=mat2(cos(a),-sin(a),sin(a),cos(a))*u;',
    '  float hz=.02;float y=u.y-hz;vec2 sun=vec2(.12,.035);vec3 c;',
    '  if(y>0.){',
    '    c=skyc(y);',
    '    float r=length((u-vec2(sun.x,hz+sun.y))*vec2(1.,1.05));',
    '    c+=mix(vec3(1.,.62,.30)*.62,vec3(.42,.66,.95)*.34,N)*exp(-r*mix(5.2,7.,N))*(1.+G*.9);c=mix(c,mix(vec3(1.,.90,.70),vec3(.90,.96,1.),N),smoothstep(.066,.058,r));',
    /* sunrise: shafts of light when the answer arrives */
    '    if(G>.01){vec2 gv=u-vec2(sun.x,hz+sun.y);float ga=atan(gv.y,gv.x);float sh=pow(n2(vec2(ga*7.+T*.10,3.))*n2(vec2(ga*17.-T*.07,9.)),1.2);c+=vec3(1.,.78,.42)*sh*exp(-length(gv)*1.3)*1.5*G;}',
    /* night: an aurora sways while the bot is thinking */
    '    if(N>.01){for(int i=0;i<3;i++){float k=float(i);float bx=u.x*1.5+k*.9;float wv=n2(vec2(bx*1.3+T*.16,k*7.+T*.07));float lv=.17+k*.085+wv*.17;float cu=smoothstep(0.,.02,y-lv)*exp(-(y-lv)*mix(9.,5.,wv));float ry=.45+.55*n2(vec2(bx*26.+T*1.1,k*3.));vec3 ac=mix(vec3(.16,.95,.52),k>1.5?vec3(.62,.34,1.):vec3(.18,.72,1.),clamp((y-lv)*3.4+k*.2,0.,1.));c+=ac*cu*ry*.5*N;}}',
    /* clouds lit from below */
    '    float pr=.16/(y+.07);vec2 q=vec2(u.x*pr*3.4+T*.012,pr*2.6+D*.012);float cl=smoothstep(.5,.86,fbm(q));',
    '    c=mix(c,mix(vec3(.95,.52,.34),vec3(.30,.22,.42),smoothstep(.02,.3,y)),cl*.62*smoothstep(.02,.1,y));',
    /* stars, stretched into streaks at warp speed */
    '    vec2 v=u-vec2(sun.x,hz+.03);float an=atan(v.y,v.x),rd=length(v);',
    '    vec2 sg=vec2(an*46.,rd*mix(26.,3.2,W)-D*mix(.02,.30,W));vec2 id=floor(sg);vec2 sf=fract(sg)-.5;float st=h1(id);',
    '    float tw=.6+.4*sin(T*2.+st*40.);float ln=mix(.10,.62,W);float s=step(.90-W*.10,st)*smoothstep(ln,0.,abs(sf.y)*1.4)*smoothstep(mix(.10,.20,W),0.,abs(sf.x)*min(1.,rd*2.4));',
    '    c+=vec3(1.,.93,.78)*s*tw*smoothstep(mix(.1,.03,N),mix(.42,.2,N),y)*(.8+W*1.2+N*.7);',
    /* far hills and a dark tree line on the horizon */
    '    float hl=.018+.052*fbm(vec2(u.x*2.1+3.,1.));c=mix(c,mix(vec3(.42,.22,.33),vec3(.62,.32,.30),exp(-abs(u.x-sun.x)*3.)),smoothstep(hl+.002,hl-.002,y)*.92);',
    '    float tl=.004+.017*n2(vec2(u.x*34.,2.))*n2(vec2(u.x*7.,5.));c=mix(c,vec3(.10,.09,.13),smoothstep(tl+.0015,tl-.0015,y));',
    '  }else{',
    '    float dp=.115/(-y+.006);vec2 g=vec2(u.x*dp*15.,dp*15.+D);',
    '    float shift=floor(g.y/9.);vec2 cell=vec2(floor((g.x+shift*2.7)/11.),shift);vec2 lc=vec2(fract((g.x+shift*2.7)/11.),fract(g.y/9.));',
    '    float k=h1(cell),fog=exp(-dp*.17);',
    '    vec3 paddy=vec3(.13,.33,.13),wheat=vec3(.52,.36,.13),soil=vec3(.24,.13,.085),chil=vec3(.20,.27,.10);',
    '    vec3 f=k<.34?paddy:k<.56?wheat:k<.68?soil:chil;',
    /* crop rows run to the vanishing point; plants break the rows up */
    '    float rw=abs(fract(g.x*1.5)-.5)*2.;float aa=1.-smoothstep(1.6,5.4,dp),ay=1.-smoothstep(.45,1.8,dp);float pl=mix(.5,n2(vec2(floor(g.x*1.5)*7.3,g.y*3.2)),ay);pl=mix(pl,n2(vec2(g.x*17.,g.y*11.)),ay*.55);',
    '    float row=smoothstep(.78,.12,rw+(pl-.5)*.7*ay)*(.45+.95*pl);f*=mix(.8,.42+row*1.05,aa);',
    '    if(k>=.68)f+=vec3(.58,.09,.03)*smoothstep(.70,.86,n2(vec2(g.x*23.,g.y*19.)))*ay*ay*.75*smoothstep(.7,.3,rw);',
    '    if(k<.56&&k>=.34)f+=vec3(.38,.24,.06)*pow(row,3.)*aa*.6;',
    /* flooded plots mirror the sunset */
    '    if(k>.84){float w=n2(vec2(g.x*2.,g.y*.7+T*.5));vec3 m=skyc(clamp(-y*.75+w*.03,0.,1.));float gl=exp(-abs(u.x-sun.x+(w-.5)*.05)*7.);f=mix(m*.78,vec3(.10,.17,.12),.18)+vec3(1.,.6,.28)*gl*.42;f*=1.-row*.22*aa;}',
    /* bunds between plots */
    '    float bd=min(min(lc.x,1.-lc.x)*11.,min(lc.y,1.-lc.y)*9.)+smoothstep(2.,5.,dp);f=mix(vec3(.30,.20,.12),f,smoothstep(.12,.34,bd+(1.-aa)*.3));',
    '    f+=vec3(1.,.50,.20)*.17*exp(-abs(u.x-sun.x)*2.4)*smoothstep(-.5,0.,y);',
    '    f=mix(f,f*vec3(.34,.52,.80)+vec3(.0,.03,.05),N*.86);f+=f*vec3(.7,.45,.15)*G;c=mix(skyc(0.)*.80,f*.80,clamp(fog*1.15,0.,1.));',
    /* speed lines on the ground */
    '    float sl=h1(vec2(floor(g.x*2.6),floor(g.y*.10)));c+=vec3(1.,.74,.42)*W*.34*step(.90,sl)*smoothstep(.5,0.,abs(fract(g.x*2.6)-.5))*aa;',
    '  }',
    '  c+=mix(vec3(1.,.60,.30),vec3(.3,.7,.8),N)*exp(-abs(y)*30.)*(.20+G*.2);',
    '  float vg=smoothstep(1.35,.35,length(u*vec2(.72,1.)));c*=.46+.62*vg;',
    '  c=mix(c,vec3(1.,.80,.50),F);',
    '  c+=(h1(gl_FragCoord.xy+fract(T))-.5)*.014;',
    '  gl_FragColor=vec4(c,1.);',
    '}'
  ].join('\n');

  function sh(t, src) {
    var s = gl.createShader(t);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      if (window.console) console.warn('sky shader:', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  }
  var a = sh(gl.VERTEX_SHADER, VS),
    b = sh(gl.FRAGMENT_SHADER, FS);
  if (!a || !b) {
    cv.style.display = 'none';
    return;
  }
  var pr = gl.createProgram();
  gl.attachShader(pr, a);
  gl.attachShader(pr, b);
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
    cv.style.display = 'none';
    return;
  }
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var lp = gl.getAttribLocation(pr, 'p');
  gl.enableVertexAttribArray(lp);
  gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
  var U = {};
  ['R', 'T', 'D', 'W', 'B', 'F', 'N', 'G'].forEach(function (n) {
    U[n] = gl.getUniformLocation(pr, n);
  });

  var small =
    window.Speed.level !== 'full' || (navigator.hardwareConcurrency || 8) <= 2 || (navigator.deviceMemory || 8) <= 2;
  var scale = small ? 0.42 : 0.72,
    T = 0,
    Dd = 0,
    W = 0,
    Wt = 0,
    Bk = 0,
    Bt = 0,
    F = 0,
    Ng = 0,
    Nt = 0,
    Gd = 0,
    Gt = 0,
    raf = 0,
    last = 0,
    avg = 0.016,
    n = 0,
    stop = false;
  function size() {
    var r = Math.min(window.devicePixelRatio || 1, 1.25) * scale;
    cv.width = Math.max(2, Math.round(window.innerWidth * r));
    cv.height = Math.max(2, Math.round(window.innerHeight * r));
    gl.viewport(0, 0, cv.width, cv.height);
    if (!raf) draw();
  }
  function draw() {
    gl.uniform2f(U.R, cv.width, cv.height);
    gl.uniform1f(U.T, T);
    gl.uniform1f(U.D, Dd);
    gl.uniform1f(U.W, W);
    gl.uniform1f(U.B, Bk);
    gl.uniform1f(U.F, F);
    gl.uniform1f(U.N, Ng);
    gl.uniform1f(U.G, Gd);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function frame(now) {
    raf = 0;
    if (stop) return;
    // Balanced draws the sky at half the frame rate
    if (window.Speed.level === 'balanced' && last && now - last < 28) {
      raf = requestAnimationFrame(frame);
      return;
    }
    var real = last ? (now - last) / 1000 : 0.016,
      dt = Math.min(0.05, real);
    last = now;
    if (!document.hidden) {
      T += dt;
      W += (Wt - W) * Math.min(1, dt * 2.6);
      Bk += (Bt - Bk) * Math.min(1, dt * 1.8);
      F = Math.max(0, F - dt * 1.15);
      Ng += (Nt - Ng) * Math.min(1, dt * 1.7);
      Gd += (Gt - Gd) * Math.min(1, dt * (Gt ? 2.6 : 0.5));
      Dd += dt * (3.4 + W * 52);
      draw();
      if (real < 0.3) {
        avg = avg * 0.95 + real * 0.05;
        if (++n > 50 && avg > (window.Speed.level === 'balanced' ? 0.045 : 0.027) && scale > 0.3) {
          scale = Math.max(0.3, scale * 0.76);
          n = 0;
          avg = 0.016;
          size();
        }
      }
    }
    raf = requestAnimationFrame(frame);
  }
  api.ok = true;
  api.speed = function (v) {
    Wt = v;
  };
  api.bank = function (v) {
    Bt = Math.max(-1, Math.min(1, v));
  };
  api.flash = function (v) {
    F = v;
  };
  /* mood: 'night' while thinking, 'dawn' when the answer comes, '' for dusk */
  var gt = 0;
  api.mood = function (m) {
    clearTimeout(gt);
    Nt = m === 'night' ? 1 : 0;
    Gt = m === 'dawn' ? 1 : 0;
    if (Gt)
      gt = setTimeout(function () {
        Gt = 0;
      }, 4200);
  };
  api.jump = function (v) {
    W = Wt = v;
  };
  api.still = function (on) {
    stop = !!on;
    if (stop) {
      cancelAnimationFrame(raf);
      raf = 0;
      W = Bk = F = Ng = Nt = Gd = Gt = 0;
      T = 3;
      draw();
    } else if (!raf) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  };
  window.addEventListener('resize', size);
  cv.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    stop = true;
    cv.style.display = 'none';
  });
  size();
  raf = requestAnimationFrame(frame);
})();
