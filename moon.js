/* =====================================================================
   COSMIC MOON UNIVERSE  —  Three.js  (moon + planets + orbiting moons
   + asteroid belt + stars, drag / hover / click-to-fly, scroll camera)
   - real lunar albedo texture + procedurally generated craters
   - tangent-space normal map + displacement + horizon self-shadowing
   - Lommel-Seeliger style lunar shading, cool fill light, soft halo
   - drag / touch / inertia / wheel + pinch zoom / keyboard
   - nebula, twinkling stars, floating dust, shooting stars
   ===================================================================== */
(function () {
  'use strict';

  var stage = document.getElementById('moonStage');
  if (!stage) return;
  var canvas = stage.querySelector('.moon-canvas');
  var A3 = window.ASSETS3D;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = window.matchMedia('(pointer: coarse)').matches;
  var lowPower = coarse || Math.min(window.innerWidth, window.innerHeight) < 700;

  function fallback() {
    stage.classList.add('moon-fallback', 'is-ready');
    if (A3 && A3.moon) stage.style.setProperty('--moon-img', 'url(' + A3.moon + ')');
  }

  if (!window.THREE || !A3 || !A3.moon) { fallback(); return; }
  var THREE = window.THREE;

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: !lowPower, powerPreference: 'high-performance' });
  } catch (e) { fallback(); return; }
  renderer.setClearColor(0x000000, 0);
  var PR = Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2);
  renderer.setPixelRatio(PR);

  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); fallback(); });

  /* ---------------------------------------------------------------
     helpers
  --------------------------------------------------------------- */
  function mulberry32(a) {
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* ---------------------------------------------------------------
     LUNAR TEXTURE GENERATION  (colour + normal + height)
  --------------------------------------------------------------- */
  function buildMaps(img, W, H, done) {
    var rand = mulberry32(20260);
    var N = W * H;
    var scale = W / 2048;
    var HMAX = 8 * scale;                       // height clamp in px units
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var cx = cv.getContext('2d', { willReadFrequently: true });
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(img, 0, 0, W, H);
    var base = cx.getImageData(0, 0, W, H);
    var bd = base.data;

    var lum = new Float32Array(N);
    var hbase = new Float32Array(N);            // low freq relief + regolith noise
    var hc = new Float32Array(N);               // craters only
    var bright = new Float32Array(N);           // fresh ejecta brightening
    var i, x, y;

    for (i = 0; i < N; i++) {
      lum[i] = (0.299 * bd[i * 4] + 0.587 * bd[i * 4 + 1] + 0.114 * bd[i * 4 + 2]) / 255;
      hbase[i] = (lum[i] - 0.42) * 2.4 * scale;
    }

    /* crater profile lookup (height in units of radius) */
    var LUT_N = 512, LUT_MAX = 2.4;
    var lut = new Float32Array(LUT_N + 1);
    for (i = 0; i <= LUT_N; i++) {
      var d = i / LUT_N * LUT_MAX, h = 0;
      if (d < 1) {
        var t = clamp((d - 0.6) / 0.4, 0, 1);
        h -= (1 - t * t * (3 - 2 * t)) * 0.17;
      }
      h += 0.075 * Math.exp(-Math.pow((d - 1.0) / 0.13, 2));
      if (d > 1) h += 0.03 * Math.exp(-(d - 1) / 0.4);
      lut[i] = h;
    }

    /* build crater list */
    var classes = [
      [7000, 1.3, 3.2], [1900, 3.2, 9], [280, 9, 28], [38, 28, 70], [5, 70, 118]
    ];
    var craters = [];
    classes.forEach(function (c) {
      var n = Math.round(c[0] * (lowPower ? 0.7 : 1) * scale * scale * (scale < 1 ? 2.2 : 1));
      for (var k = 0; k < n; k++) {
        var r = c[1] * Math.pow(c[2] / c[1], Math.pow(rand(), 1.8)) * scale;
        var lat = Math.asin(2 * rand() - 1);
        if (r > 25 * scale && Math.abs(lat) > 1.15) lat *= 0.5;
        var px = rand() * W, py = (0.5 - lat / Math.PI) * H;
        var l = lum[clamp(py | 0, 0, H - 1) * W + clamp(px | 0, 0, W - 1)];
        /* maria (dark) are smoother → fewer craters there */
        if (rand() > 0.3 + 0.7 * smooth(0.22, 0.55, l)) continue;
        craters.push({
          x: px, y: py, r: Math.max(r, 1.1), lat: lat,
          young: r < 14 * scale && rand() < 0.28,
          amp: r > 28 * scale ? 0.75 : 1,
          peak: r > 22 * scale && rand() < 0.6
        });
      }
    });
    craters.sort(function (a, b) { return b.r - a.r; });

    function drawCrater(c) {
      var cosL = Math.max(Math.cos(c.lat), 0.22);
      var sx = 1 / cosL;
      var ext = c.young ? 2.4 : 1.75;
      var rx = Math.ceil(c.r * ext * sx), ry = Math.ceil(c.r * ext);
      var cxp = c.x | 0, cyp = c.y | 0;
      for (var dy = -ry; dy <= ry; dy++) {
        var yy = cyp + dy;
        if (yy < 0 || yy >= H) continue;
        for (var dx = -rx; dx <= rx; dx++) {
          var xx = (cxp + dx + W) % W;
          var d = Math.sqrt((dx / sx) * (dx / sx) + dy * dy) / c.r;
          if (d > ext) continue;
          var idx = yy * W + xx;
          var p = lut[Math.min(LUT_N, (d / LUT_MAX * LUT_N) | 0)] * c.r * c.amp;
          if (c.peak && d < 0.2) p += 0.06 * c.r * (1 - d / 0.2);
          if (d < 1) {
            var w = 1 - smooth(0.82, 1.0, d);
            hc[idx] = hc[idx] * (1 - w) + p * w;
          } else {
            hc[idx] += p;
          }
          if (c.young && d > 0.95) bright[idx] += 0.5 * Math.exp(-(d - 1) / 0.7) * (0.6 + 0.4 * rand());
          else if (c.young && d <= 0.95) bright[idx] += 0.08;
        }
      }
    }

    /* value noise octaves for regolith grain */
    function addNoise(gw, gh, amp) {
      var g = new Float32Array(gw * gh);
      for (var k = 0; k < g.length; k++) g[k] = rand() * 2 - 1;
      for (var yy = 0; yy < H; yy++) {
        var fy = yy / H * gh, y0 = fy | 0, ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
        var y1 = Math.min(y0 + 1, gh - 1);
        for (var xx = 0; xx < W; xx++) {
          var fx = xx / W * gw, x0 = fx | 0, tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
          var x1 = (x0 + 1) % gw;
          var a = g[y0 * gw + x0], b = g[y0 * gw + x1], c = g[y1 * gw + x0], d = g[y1 * gw + x1];
          hbase[yy * W + xx] += (a + (b - a) * tx + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty) * amp;
        }
      }
    }

    var steps = [];
    steps.push(function () { addNoise(W >> 4, H >> 4, 1.4 * scale); addNoise(W >> 2, H >> 2, 0.7 * scale); });
    steps.push(function () { addNoise(W >> 1, H >> 1, 0.35 * scale); addNoise(W, H, 0.12 * scale); });
    var CH = 900;
    for (var s = 0; s < craters.length; s += CH) {
      (function (a, b) { steps.push(function () { for (var k = a; k < b && k < craters.length; k++) drawCrater(craters[k]); }); })(s, s + CH);
    }

    var htex = null, ntex = null, ctex = null;
    steps.push(function () {
      /* height texture (for displacement + shadow marching) */
      var hcv = document.createElement('canvas'); hcv.width = W; hcv.height = H;
      var hctx = hcv.getContext('2d'); var hd = hctx.createImageData(W, H); var o = hd.data;
      for (var k = 0; k < N; k++) {
        var hv = clamp(0.5 + (hbase[k] + hc[k]) / (2 * HMAX), 0, 1) * 255;
        o[k * 4] = o[k * 4 + 1] = o[k * 4 + 2] = hv; o[k * 4 + 3] = 255;
      }
      hctx.putImageData(hd, 0, 0);
      htex = hcv;
    });
    steps.push(function () {
      /* normal map */
      var ncv = document.createElement('canvas'); ncv.width = W; ncv.height = H;
      var nctx = ncv.getContext('2d'); var nd = nctx.createImageData(W, H); var o = nd.data;
      var EX = 1.55;
      function hh(xx, yy) { yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy; xx = (xx + W) % W; var q = yy * W + xx; return hbase[q] + hc[q]; }
      for (var yy = 0; yy < H; yy++) {
        var lat = (0.5 - (yy + 0.5) / H) * Math.PI;
        var inv = 1 / Math.max(Math.cos(lat), 0.2);
        for (var xx = 0; xx < W; xx++) {
          var gx = ((hh(xx - 1, yy - 1) + 2 * hh(xx - 1, yy) + hh(xx - 1, yy + 1)) - (hh(xx + 1, yy - 1) + 2 * hh(xx + 1, yy) + hh(xx + 1, yy + 1))) / 8;
          var gy = ((hh(xx - 1, yy + 1) + 2 * hh(xx, yy + 1) + hh(xx + 1, yy + 1)) - (hh(xx - 1, yy - 1) + 2 * hh(xx, yy - 1) + hh(xx + 1, yy - 1))) / 8;
          var nx = gx * inv * EX, ny = gy * EX, nz = 1;
          var il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
          var q = (yy * W + xx) * 4;
          o[q] = (nx * il * 0.5 + 0.5) * 255;
          o[q + 1] = (ny * il * 0.5 + 0.5) * 255;
          o[q + 2] = (nz * il * 0.5 + 0.5) * 255;
          o[q + 3] = 255;
        }
      }
      nctx.putImageData(nd, 0, 0);
      ntex = ncv;
    });
    steps.push(function () {
      /* colour: real albedo + crater occlusion + fresh ejecta + grain */
      var o = bd;
      for (var k = 0; k < N; k++) {
        var h = hc[k];
        var ao = h > 0 ? Math.min(h / (4 * scale), 1) * 0.14 : -Math.min(-h / (6 * scale), 1) * 0.2;
        var f = 1 + ao + Math.min(bright[k], 1) * 0.55 + (rand() - 0.5) * 0.07;
        o[k * 4] = clamp(o[k * 4] * f * 1.0, 0, 255);
        o[k * 4 + 1] = clamp(o[k * 4 + 1] * f * 0.985, 0, 255);
        o[k * 4 + 2] = clamp(o[k * 4 + 2] * f * 0.95, 0, 255);
      }
      cx.putImageData(base, 0, 0);
      ctex = cv;
    });

    var idx = 0;
    (function next() {
      if (idx >= steps.length) { done({ color: ctex, normal: ntex, height: htex, hmax: HMAX, W: W }); return; }
      steps[idx++]();
      setTimeout(next, 0);
    })();
  }

  /* ---------------------------------------------------------------
     SCENE
  --------------------------------------------------------------- */
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(32, 1, 0.05, 400);
  var moon = new THREE.Group();          // rotates (drag)
  var world = new THREE.Group();         // bobbing
  scene.add(world);
  world.add(moon);

  var SUN = new THREE.Vector3(-0.78, 0.30, 0.55).normalize();
  var sunTarget = SUN.clone();
  var FILL = new THREE.Vector3(0.8, -0.25, -0.35).normalize();

  var moonUniforms = {
    uMap: { value: null }, uNormal: { value: null }, uHeight: { value: null },
    uSun: { value: SUN.clone() }, uFill: { value: FILL.clone() },
    uDisp: { value: 0.049 }, uAlpha: { value: 0 },
    uExposure: { value: 1.4 }, uTime: { value: 0 }
  };

  var moonMat = new THREE.ShaderMaterial({
    uniforms: moonUniforms,
    vertexShader: [
      'uniform sampler2D uHeight; uniform float uDisp;',
      'varying vec2 vUv; varying vec3 vN, vT, vB, vV; varying float vLatCos;',
      'void main(){',
      '  vUv = uv;',
      '  vec3 n = normalize(normal);',
      '  vLatCos = sqrt(max(1.0 - n.y*n.y, 0.0));',
      '  float h = texture2D(uHeight, uv).r;',
      '  vec3 p = position + n * (h - 0.5) * uDisp;',
      '  vec3 t = cross(vec3(0.0,1.0,0.0), n);',
      '  t = length(t) < 1e-4 ? vec3(1.0,0.0,0.0) : normalize(t);',
      '  vec3 b = cross(n, t);',
      '  vN = normalize(normalMatrix * n);',
      '  vT = normalize(normalMatrix * t);',
      '  vB = normalize(normalMatrix * b);',
      '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
      '  vV = -mv.xyz;',
      '  gl_Position = projectionMatrix * mv;',
      '}'
    ].join('\n'),
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D uMap, uNormal, uHeight;',
      'uniform vec3 uSun, uFill; uniform float uDisp, uAlpha, uExposure;',
      'varying vec2 vUv; varying vec3 vN, vT, vB, vV; varying float vLatCos;',
      'const float PI = 3.14159265;',
      'void main(){',
      '  vec3 N0 = normalize(vN), T = normalize(vT), B = normalize(vB);',
      '  vec3 nm = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;',
      '  vec3 N = normalize(T*nm.x + B*nm.y + N0*nm.z);',
      '  vec3 V = normalize(vV);',
      '  vec3 L = normalize(uSun);',
      '  vec3 alb = pow(texture2D(uMap, vUv).rgb, vec3(2.2));',
      '  float geo = dot(N0, L);',
      '  float ndl = dot(N, L);',
      '  float lam = max(ndl, 0.0);',
      '  float ls = lam / (lam + max(dot(N, V), 0.04)) * 2.0;',
      '  float diff = mix(lam, ls, 0.62);',
      '  float lit = smoothstep(-0.03, 0.07, geo);',
      /* horizon self-shadowing: march the height map toward the sun */
      '  float shadow = 1.0;',
      '  vec3 Lt = vec3(dot(L,T), dot(L,B), dot(L,N0));',
      '  if (Lt.z > 0.0 && Lt.z < 0.8) {',
      '    float cl = max(vLatCos, 0.2);',
      '    float h0 = (texture2D(uHeight, vUv).r - 0.5) * uDisp;',
      '    float l2 = length(Lt.xy) + 1e-4;',
      '    vec2 dUV = vec2(Lt.x / (2.0*PI*cl), Lt.y / PI) / l2;',
      '    float slope = Lt.z / l2;',
      '    float occ = 0.0;',
      '    for (int i = 1; i <= 10; i++) {',
      '      float s = float(i) * 0.0095;',
      '      float hs = (texture2D(uHeight, vUv + dUV * s).r - 0.5) * uDisp;',
      '      occ = max(occ, smoothstep(0.0, 0.0045, hs - (h0 + slope * s + 0.0003)));',
      '    }',
      '    shadow = 1.0 - occ * 0.92;',
      '  }',
      '  vec3 col = alb * vec3(0.93, 0.96, 1.0) * 3.1 * diff * lit * shadow;',
      /* cool/peach fill from the far side + earthshine */
      '  float fill = max(dot(N, normalize(uFill)), 0.0);',
      '  col += alb * vec3(0.42, 0.50, 1.0) * fill * 0.34 * (1.0 - lit*0.6);',
      '  col += alb * vec3(0.10, 0.12, 0.22) * 0.55;',
      '  float fres = pow(1.0 - max(dot(N0, V), 0.0), 3.0);',
      '  col += vec3(0.60, 0.68, 1.0) * fres * 0.26 * (0.25 + 0.75 * max(geo, 0.0));',
      '  col += vec3(0.55, 0.40, 1.0) * fres * 0.10;',
      '  col = vec3(1.0) - exp(-col * uExposure);',
      '  col = pow(col, vec3(1.0/2.2));',
      '  gl_FragColor = vec4(col * uAlpha, 1.0);',
      '}'
    ].join('\n')
  });

  var segW = lowPower ? 160 : 288, segH = lowPower ? 80 : 144;
  var moonMesh = new THREE.Mesh(new THREE.SphereGeometry(1, segW, segH), moonMat);
  moonMesh.visible = false;
  moon.add(moonMesh);
  /* put the classic near-side towards the camera, slightly tilted */
  moon.quaternion.setFromEuler(new THREE.Euler(0.14, -Math.PI / 2 + 0.35, 0.1, 'YXZ'));

  /* halo (soft atmosphere-like rim) */
  var haloMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { uSun: { value: SUN.clone() }, uAlpha: { value: 0 } },
    vertexShader: 'varying vec3 vN; varying vec3 vD; void main(){ vN = normalize(normalMatrix*normal); vD = normalize(normalMatrix*position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: [
      'uniform vec3 uSun; uniform float uAlpha; varying vec3 vN; varying vec3 vD;',
      'void main(){',
      '  float i = pow(clamp(0.70 - dot(vN, vec3(0.0,0.0,1.0)), 0.0, 1.0), 4.2);',
      '  float sunF = 0.25 + 0.75 * clamp(dot(vD, normalize(uSun)) * 0.5 + 0.5, 0.0, 1.0);',
      '  vec3 c = mix(vec3(0.40,0.50,1.0), vec3(0.76,0.68,1.0), sunF);',
      '  gl_FragColor = vec4(c * i * sunF * 1.0 * uAlpha, 1.0);',
      '}'
    ].join('\n')
  });
  var halo = new THREE.Mesh(new THREE.SphereGeometry(1.07, 64, 48), haloMat);
  world.add(halo);

  /* back glow sprite */
  function radialTex(stops) {
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    stops.forEach(function (s) { gr.addColorStop(s[0], s[1]); });
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  }
  var glowMat = new THREE.SpriteMaterial({
    map: radialTex([[0, 'rgba(170,190,255,.50)'], [0.35, 'rgba(150,120,255,.22)'], [1, 'rgba(120,80,200,0)']]),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0
  });
  var glow = new THREE.Sprite(glowMat);
  glow.scale.set(6.4, 6.4, 1);
  glow.position.z = -1.4;
  world.add(glow);

  /* nebula backdrop */
  var nebMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: [
      'precision highp float; uniform float uTime, uAlpha; varying vec2 vUv;',
      'float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }',
      'float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);',
      '  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }',
      'float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<' + (lowPower ? 4 : 5) + ';i++){ s+=a*vn(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }',
      'void main(){',
      '  vec2 uv = vUv * vec2(3.2, 1.9);',
      '  float t = uTime * 0.012;',
      '  vec2 q = vec2(fbm(uv + t), fbm(uv + vec2(5.2,1.3) - t));',
      '  float n = fbm(uv + 2.2*q + vec2(t*2.0, 0.0));',
      '  float m = smoothstep(0.32, 0.85, n);',
      '  vec3 c = mix(vec3(0.04,0.02,0.10), vec3(0.20,0.09,0.34), m);',
      '  c += vec3(1.0,0.50,0.62) * 0.12 * smoothstep(0.55, 0.95, fbm(uv*1.4 + q*2.0 + 9.0)) * m;',
      '  c += vec3(0.20,0.32,0.95) * 0.20 * smoothstep(0.5, 0.9, fbm(uv*0.9 - q + 3.0));',
      '  float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y);',
      '  gl_FragColor = vec4(c, (0.18 + 0.62*m) * edge * uAlpha);',
      '}'
    ].join('\n')
  });
  var nebula = new THREE.Mesh(new THREE.PlaneGeometry(190, 108), nebMat);
  nebula.position.z = -75;
  nebula.renderOrder = -10;
  scene.add(nebula);

  /* stars */
  var starUniform = { uTime: { value: 0 }, uPR: { value: PR }, uAlpha: { value: 0 } };
  function makeStars(count, spread, zMin, zMax, sizeMin, sizeMax) {
    var pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
    var siz = new Float32Array(count), ph = new Float32Array(count);
    var palette = [[0.75, 0.82, 1.0], [1, 1, 1], [1, 0.9, 0.82], [1.0, 0.78, 0.72], [0.82, 0.74, 1.0]];
    for (var i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * spread * 2;
      pos[i * 3 + 1] = (Math.random() - 0.5) * spread * 1.2;
      pos[i * 3 + 2] = -(zMin + Math.random() * (zMax - zMin));
      var c = palette[(Math.random() * palette.length) | 0];
      var br = 0.55 + Math.random() * 0.45;
      col[i * 3] = c[0] * br; col[i * 3 + 1] = c[1] * br; col[i * 3 + 2] = c[2] * br;
      siz[i] = sizeMin + Math.pow(Math.random(), 4) * (sizeMax - sizeMin);
      ph[i] = Math.random();
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    var m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: starUniform,
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize, aPhase; uniform float uTime, uPR;',
        'varying vec3 vC; varying float vT;',
        'void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv;',
        '  vT = 0.7 + 0.3*sin(uTime*(0.5+aPhase*1.6) + aPhase*60.0); vC = aColor;',
        '  gl_PointSize = aSize * uPR * (0.85 + 0.25*vT); }'
      ].join('\n'),
      fragmentShader: [
        'uniform float uAlpha; varying vec3 vC; varying float vT;',
        'void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if(d>1.0) discard;',
        '  float core = pow(1.0 - d, 2.6); float glow = (1.0 - d) * 0.28;',
        '  gl_FragColor = vec4(vC * (core + glow), (core + glow) * vT * uAlpha); }'
      ].join('\n')
    });
    return new THREE.Points(g, m);
  }
  var starsFar = makeStars(lowPower ? 650 : 1500, 100, 70, 130, 1.0, 3.2);
  var starsNear = makeStars(lowPower ? 90 : 220, 55, 28, 60, 1.6, 4.8);
  scene.add(starsFar, starsNear);

  /* floating dust (depth around the moon) */
  var dustCount = lowPower ? 90 : 190;
  var dustPos = new Float32Array(dustCount * 3), dustSeed = new Float32Array(dustCount * 4);
  var dustSize = new Float32Array(dustCount), dustCol = new Float32Array(dustCount * 3);
  for (var di = 0; di < dustCount; di++) {
    dustPos[di * 3] = (Math.random() - 0.5) * 13;
    dustPos[di * 3 + 1] = (Math.random() - 0.5) * 7;
    dustPos[di * 3 + 2] = -3 + Math.random() * 6;
    dustSeed[di * 4] = Math.random() * 6.28; dustSeed[di * 4 + 1] = 0.05 + Math.random() * 0.2;
    dustSeed[di * 4 + 2] = Math.random() * 6.28; dustSeed[di * 4 + 3] = 0.1 + Math.random() * 0.25;
    dustSize[di] = 1.5 + Math.random() * 5;
    var warm = Math.random() < 0.55;
    dustCol[di * 3] = warm ? 1 : 0.78; dustCol[di * 3 + 1] = warm ? 0.78 : 0.74; dustCol[di * 3 + 2] = warm ? 0.68 : 1;
  }
  var dustGeo = new THREE.BufferGeometry();
  var dustAttr = new THREE.BufferAttribute(dustPos.slice(), 3);
  dustGeo.setAttribute('position', dustAttr);
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSize, 1));
  dustGeo.setAttribute('aColor', new THREE.BufferAttribute(dustCol, 3));
  var dustMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPR: { value: PR }, uAlpha: { value: 0 } },
    vertexShader: [
      'attribute float aSize; attribute vec3 aColor; uniform float uPR; varying vec3 vC; varying float vA;',
      'void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv;',
      '  float d = -mv.z; vC = aColor; vA = smoothstep(0.6, 1.8, d) * (1.0 - smoothstep(9.0, 16.0, d));',
      '  gl_PointSize = aSize * uPR * (5.5 / max(d, 0.5)); }'
    ].join('\n'),
    fragmentShader: [
      'uniform float uAlpha; varying vec3 vC; varying float vA;',
      'void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if(d>1.0) discard;',
      '  float a = pow(1.0 - d, 2.0); gl_FragColor = vec4(vC * a, a * 0.55 * vA * uAlpha); }'
    ].join('\n')
  });
  var dust = new THREE.Points(dustGeo, dustMat);
  world.add(dust);

  /* shooting star */
  var meteorMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uA: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform float uA; varying vec2 vUv; void main(){ float t = pow(vUv.x, 3.0); float s = smoothstep(0.0,0.5,1.0-abs(vUv.y-0.5)*2.0); gl_FragColor = vec4(vec3(1.0,0.9,0.85)*t, t*s*uA); }'
  });
  var meteor = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.045), meteorMat);
  meteor.position.z = -18;
  scene.add(meteor);
  var meteorT = -1, meteorNext = 3 + Math.random() * 4, meteorFrom = new THREE.Vector2(), meteorTo = new THREE.Vector2();


  /* ---------------------------------------------------------------
     COSMOS — planets, orbiting moons, asteroid belt, hover + fly-to
  --------------------------------------------------------------- */
  var cosmosAlpha = { value: 0 };
  var focus = null, lastFocus = null, hoverBody = null, focusBlend = 0;
  var bodies = [], hitMeshes = [];
  var AX = 1;                                           // horizontal spread (aspect)
  var distEff = 13, camS = 0, camTarget = 0, introGo = false;
  var secEl = stage.closest ? (stage.closest('.cosmos') || stage.parentElement) : stage.parentElement;

  function rgbV(hex) { return new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255); }

  var GLSL_NOISE = [
    'float h3(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }',
    'float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);',
    '  return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),',
    '             mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }',
    'float fb(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a*n3(p); p = p*2.02 + vec3(3.1,1.7,5.3); a *= 0.5; } return s; }'
  ].join('\n');

  var PLANET_VS = [
    'varying vec2 vUv; varying vec3 vN, vV, vObj;',
    'void main(){ vUv = uv; vObj = position; vN = normalize(normalMatrix * normal);',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }'
  ].join('\n');

  var PLANET_FS = [
    'precision highp float;',
    'uniform vec3 uSun, uC1, uC2, uC3, uAtmo, uTint;',
    'uniform float uType, uSeed, uTime, uHover, uAlpha, uAtmoK;',
    'uniform sampler2D uMap;',
    'varying vec2 vUv; varying vec3 vN, vV, vObj;',
    GLSL_NOISE,
    'vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }',
    'void main(){',
    '  vec3 N = normalize(vN), V = normalize(vV), L = normalize(uSun);',
    '  vec3 p = normalize(vObj);',
    '  vec3 alb;',
    '  if (uType < 0.5) {',                                            // gas giant
    '    float w = fb(p*vec3(1.6,5.0,1.6) + uSeed) * 0.22;',
    '    float b = sin((p.y + w) * 16.0 + uSeed * 3.0) * 0.5 + 0.5;',
    '    b = b * 0.62 + fb(vec3(p.x*1.4, p.y*22.0, p.z*1.4) + uSeed) * 0.38;',
    '    alb = mix(lin(uC1), lin(uC2), smoothstep(0.22, 0.78, b));',
    '    alb = mix(alb, lin(uC3), smoothstep(0.62, 0.95, fb(p*3.2 + uSeed*2.0 + vec3(uTime*0.01, 0.0, 0.0))) * 0.55);',
    '    float st = smoothstep(0.17, 0.0, distance(p, normalize(vec3(0.7, -0.25, 0.65))));',
    '    alb = mix(alb, lin(uC3) * 1.1, st * 0.6);',
    '  } else if (uType < 1.5) {',                                     // ice world
    '    float n = fb(p*2.6 + uSeed); float n2 = fb(p*7.0 + n*2.4 + uSeed);',
    '    alb = mix(lin(uC1), lin(uC2), smoothstep(0.3, 0.75, n));',
    '    alb = mix(alb, lin(uC3), smoothstep(0.55, 0.85, n2) * 0.65);',
    '    alb = mix(alb, vec3(0.80, 0.90, 1.0), smoothstep(0.80, 0.96, abs(p.y)));',
    '  } else if (uType < 2.5) {',                                     // rocky
    '    float n = fb(p*3.4 + uSeed); float c = fb(p*11.0 + n*1.5);',
    '    alb = mix(lin(uC1), lin(uC2), smoothstep(0.3, 0.7, n));',
    '    alb *= 0.65 + 0.7 * c;',
    '  } else {',                                                       // lunar (shared texture)
    '    alb = pow(texture2D(uMap, vUv).rgb, vec3(2.2)) * lin(uTint);',
    '  }',
    '  float ndl = dot(N, L);',
    '  float lam = max(ndl, 0.0);',
    '  float ls = lam / (lam + max(dot(N, V), 0.05)) * 2.0;',
    '  float diff = uType > 2.5 ? mix(lam, ls, 0.6) : pow(lam, 0.85);',
    '  vec3 col = alb * vec3(0.93, 0.96, 1.0) * 3.0 * diff;',
    '  float night = 1.0 - smoothstep(-0.2, 0.25, ndl);',
    '  col += alb * vec3(0.20, 0.24, 0.55) * 0.22 + alb * vec3(0.35, 0.40, 1.0) * 0.05 * night;',
    '  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);',
    '  col += uAtmo * fres * (0.15 + 0.85 * smoothstep(-0.3, 0.5, ndl)) * uAtmoK;',
    '  col += uAtmo * uHover * (fres * 1.4 + 0.10);',
    '  col = vec3(1.0) - exp(-col * 1.35);',
    '  col = pow(col, vec3(1.0/2.2));',
    '  gl_FragColor = vec4(col * uAlpha, 1.0);',
    '}'
  ].join('\n');

  function planetMat(o) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uSun: { value: SUN }, uType: { value: o.type }, uSeed: { value: o.seed || 0 }, uTime: { value: 0 },
        uHover: { value: 0 }, uAlpha: cosmosAlpha, uAtmoK: { value: o.atmoK == null ? 1 : o.atmoK },
        uC1: { value: rgbV(o.c1 || 0xffffff) }, uC2: { value: rgbV(o.c2 || 0xffffff) }, uC3: { value: rgbV(o.c3 || 0xffffff) },
        uAtmo: { value: rgbV(o.atmo || 0x8890ff) }, uTint: { value: rgbV(o.tint || 0xffffff) },
        uMap: moonUniforms.uMap
      },
      vertexShader: PLANET_VS, fragmentShader: PLANET_FS
    });
  }

  function haloMat2(color, k) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
      uniforms: { uSun: { value: SUN }, uCol: { value: rgbV(color) }, uK: { value: k || 1 }, uAlpha: cosmosAlpha },
      vertexShader: 'varying vec3 vN; varying vec3 vD; void main(){ vN = normalize(normalMatrix*normal); vD = normalize(normalMatrix*position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: [
        'uniform vec3 uSun, uCol; uniform float uK, uAlpha; varying vec3 vN; varying vec3 vD;',
        'void main(){',
        '  float i = pow(clamp(0.70 - dot(vN, vec3(0.0,0.0,1.0)), 0.0, 1.0), 3.6);',
        '  float sunF = 0.25 + 0.75 * clamp(dot(vD, normalize(uSun)) * 0.5 + 0.5, 0.0, 1.0);',
        '  gl_FragColor = vec4(uCol * i * sunF * uK * uAlpha, 1.0);',
        '}'
      ].join('\n')
    });
  }

  function ringMat(o) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uSun: { value: SUN }, uC1: { value: rgbV(o.c1) }, uC2: { value: rgbV(o.c2) },
                  uIn: { value: o.rIn }, uOut: { value: o.rOut }, uSeed: { value: o.seed || 1 }, uAlpha: cosmosAlpha },
      vertexShader: 'varying vec3 vObj, vN; void main(){ vObj = position; vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: [
        'precision highp float; uniform vec3 uSun, uC1, uC2; uniform float uIn, uOut, uSeed, uAlpha; varying vec3 vObj, vN;',
        GLSL_NOISE,
        'void main(){',
        '  float r = length(vObj.xy); float t = clamp((r - uIn) / (uOut - uIn), 0.0, 1.0);',
        '  float bands = 0.5 + 0.5 * sin(t * 44.0 + fb(vec3(t * 9.0, uSeed, 0.0)) * 6.0);',
        '  float dens = mix(0.22, 1.0, bands) * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.86, t);',
        '  dens *= 1.0 - 0.88 * smoothstep(0.50, 0.53, t) * smoothstep(0.60, 0.57, t);',
        '  vec3 col = mix(uC1, uC2, clamp(t + 0.2 * bands, 0.0, 1.0));',
        '  float l = 0.50 + 0.50 * abs(dot(normalize(vN), normalize(uSun)));',
        '  gl_FragColor = vec4(col * l * 1.15, dens * 0.82 * uAlpha);',
        '}'
      ].join('\n')
    });
  }

  var SEG = lowPower ? [40, 28] : [64, 44];

  function addBody(o) {
    var b = { name: o.name, tag: o.tag, desc: o.desc, r: o.r, o: o, group: new THREE.Group(), hover: 0 };
    b.mat = planetMat(o);
    b.mesh = new THREE.Mesh(new THREE.SphereGeometry(o.r, SEG[0], SEG[1]), b.mat);
    b.group.add(b.mesh);
    if (o.halo) b.group.add(new THREE.Mesh(new THREE.SphereGeometry(o.r * 1.09, 40, 28), haloMat2(o.halo, o.haloK || 1)));
    if (o.ring) {
      var rm = ringMat({ c1: o.ring.c1, c2: o.ring.c2, rIn: o.r * 1.45, rOut: o.r * 2.35, seed: o.seed });
      var ring = new THREE.Mesh(new THREE.RingGeometry(o.r * 1.45, o.r * 2.35, lowPower ? 96 : 160, 1), rm);
      ring.rotation.set(-Math.PI / 2 + o.ring.tilt, 0, o.ring.roll);
      b.group.add(ring);
    }
    var hit = new THREE.Mesh(new THREE.SphereGeometry(o.r * (o.ring ? 2.1 : 1.4), 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.userData.body = b;
    b.group.add(hit); hitMeshes.push(hit);
    b.group.visible = false;
    scene.add(b.group);
    bodies.push(b);
    return b;
  }

  /* planets (drift on slow ellipses) */
  addBody({ name: 'AURELIA', tag: 'RINGED GAS GIANT', r: 2.1, type: 0, seed: 3.1, spin: 0.02,
    c1: 0x4a3fa8, c2: 0xc7b6ff, c3: 0xf3ece8, atmo: 0x8f86ff, halo: 0x6f6bff, haloK: 0.9,
    ring: { c1: 0xd9ccff, c2: 0x8f86d0, tilt: 0.34, roll: -0.22 },
    desc: 'A ringed gas giant, drifting at the edge of the system.',
    orbit: { kind: 'ellipse', cx: -9.6, cy: 3.4, cz: -15, ax: 1.6, az: 2.4, ay: 0.4, sp: 0.045, ph: 0.4 } });

  addBody({ name: 'CRYO', tag: 'ICE WORLD', r: 1.25, type: 1, seed: 7.7, spin: 0.05,
    c1: 0x2c5ab5, c2: 0x7fd0ff, c3: 0xeaf6ff, atmo: 0x66b8ff, halo: 0x4aa8ff, haloK: 1.1,
    desc: 'Frozen, quiet and very blue. Cold, but friendly.',
    orbit: { kind: 'ellipse', cx: 9.4, cy: -2.2, cz: -11, ax: 1.5, az: 2.0, ay: 0.5, sp: 0.06, ph: 2.2 } });

  addBody({ name: 'EMBER', tag: 'ROCKY WORLD', r: 0.55, type: 2, seed: 2.2, spin: 0.12, atmoK: 0.6,
    c1: 0x4c2a63, c2: 0xd98aa6, atmo: 0xc79bff, halo: 0xb39bff, haloK: 0.7,
    desc: 'A small rose-coloured rock that wanders close to the camera.',
    orbit: { kind: 'ellipse', cx: -5.4, cy: -2.5, cz: -2.4, ax: 1.2, az: 1.4, ay: 0.35, sp: 0.10, ph: 4.1 } });

  addBody({ name: 'VESPER', tag: 'DWARF PLANET', r: 0.72, type: 0, seed: 5.3, spin: 0.08, atmoK: 0.7,
    c1: 0x8a92bc, c2: 0xe2e6f7, c3: 0x6a62a8, atmo: 0xaab4ff, halo: 0x8f9cff, haloK: 0.8,
    desc: 'Silver bands, violet storms. Easy to miss, hard to forget.',
    orbit: { kind: 'ellipse', cx: 5.2, cy: 3.6, cz: -6.5, ax: 1.0, az: 1.6, ay: 0.3, sp: 0.08, ph: 1.1 } });

  /* small moons orbiting the main moon */
  [
    { name: 'LUNA II', R: 2.25, r: 0.17, sp: 0.36, ph: 0.8, tint: 0xf2f5ff, eul: [0.35, 0, 0.1],  desc: 'Silver and fast. Circles the main moon every few moments.' },
    { name: 'LUNA III', R: 2.95, r: 0.11, sp: 0.23, ph: 3.2, tint: 0xbcd0ff, eul: [-0.6, 0, 0.35], desc: 'A blue-grey pebble on a tilted orbit.' },
    { name: 'LUNA IV', R: 3.7, r: 0.085, sp: -0.16, ph: 5.1, tint: 0xd7c6ff, eul: [0.95, 0, -0.2], desc: 'The lonely one — it orbits backwards.' }
  ].forEach(function (m) {
    addBody({ name: m.name, tag: 'NATURAL SATELLITE', r: m.r, type: 3, tint: m.tint, atmo: 0x8fa0ff, atmoK: 0.5, spin: 0.2,
      desc: m.desc, orbit: { kind: 'moon', R: m.R, sp: m.sp, ph: m.ph, eul: new THREE.Euler(m.eul[0], m.eul[1], m.eul[2]) } });
  });

  /* the main moon is also "interactive" (hover label) */
  var moonBody = { name: 'LUNA', tag: 'THE MAIN MOON', desc: 'Drag me. I am the centre of this little universe.', r: 1, o: {}, group: world, hover: 0, isMoon: true };
  var moonHit = new THREE.Mesh(new THREE.SphereGeometry(1.12, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
  moonHit.userData.body = moonBody; world.add(moonHit); hitMeshes.push(moonHit);

  /* asteroid belt (instanced) */
  var belt = new THREE.Group(), rockMat = null, sunLight = null;
  if (THREE.InstancedMesh) {
    var BN = lowPower ? 70 : 150;
    rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.05, flatShading: true, transparent: true, opacity: 0 });
    var rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), rockMat, BN);
    var dm = new THREE.Object3D(), cc = new THREE.Color(), rnd = mulberry32(77);
    for (var ri = 0; ri < BN; ri++) {
      var ang = rnd() * 6.283, rad = 4.8 + Math.pow(rnd(), 1.3) * 3.6, sz = 0.018 + Math.pow(rnd(), 3) * 0.085;
      dm.position.set(Math.cos(ang) * rad, (rnd() - 0.5) * 0.5, Math.sin(ang) * rad);
      dm.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
      dm.scale.set(sz * (0.8 + rnd() * 0.6), sz * (0.7 + rnd() * 0.5), sz * (0.8 + rnd() * 0.6));
      dm.updateMatrix();
      rocks.setMatrixAt(ri, dm.matrix);
      cc.setHSL(0.62 + rnd() * 0.1, 0.08 + rnd() * 0.16, 0.26 + rnd() * 0.24);
      if (rocks.setColorAt) rocks.setColorAt(ri, cc);
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    belt.add(rocks);
    belt.position.set(0, -0.2, -3.2);
    belt.rotation.set(0.38, 0, -0.16);
    belt.scale.set(1, 1, 0.45);
    belt.visible = false;
    scene.add(belt);
    sunLight = new THREE.DirectionalLight(0xdfe7ff, 2.6);
    scene.add(sunLight, new THREE.AmbientLight(0x5a5fb0, 0.9));
  }

  var oV = new THREE.Vector3(), pV = new THREE.Vector3();
  function updateBodies(dt, t) {
    var show = cosmosAlpha.value > 0.01;
    var tt = reduceMotion ? 0 : t;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i], o = b.o.orbit;
      b.group.visible = show;
      if (!show) continue;
      if (o.kind === 'ellipse') {
        var a = o.ph + tt * o.sp;
        b.group.position.set(o.cx * AX + Math.cos(a) * o.ax * AX, o.cy + Math.sin(a * 1.3 + o.ph) * o.ay, o.cz + Math.sin(a) * o.az);
      } else {
        var an = o.ph + tt * o.sp;
        oV.set(Math.cos(an) * o.R, 0, Math.sin(an) * o.R).applyEuler(o.eul);
        b.group.position.copy(oV);
      }
      if (!reduceMotion) b.mesh.rotation.y += dt * b.o.spin;
      var tgt = (hoverBody === b || focus === b) ? 1 : 0;
      b.hover += (tgt - b.hover) * (1 - Math.exp(-dt * 8));
      b.mat.uniforms.uHover.value = b.hover * 0.6;
      b.mat.uniforms.uTime.value = t;
    }
    moonBody.hover += ((hoverBody === moonBody ? 1 : 0) - moonBody.hover) * (1 - Math.exp(-dt * 8));
    if (rockMat) {
      belt.visible = show;
      rockMat.opacity = cosmosAlpha.value;
      if (!reduceMotion) belt.rotation.y += dt * 0.012;
      if (sunLight) sunLight.position.copy(SUN).multiplyScalar(10);
    }
  }

  /* picking */
  var ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(cx, cy) {
    var r = stage.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    var hits = ray.intersectObjects(hitMeshes, false);
    return hits.length ? hits[0].object.userData.body : null;
  }

  /* label card */
  var tip = document.createElement('div');
  tip.className = 'cosmos-tip';
  tip.setAttribute('aria-hidden', 'true');
  tip.innerHTML = '<span class="cosmos-tip-tag"></span><b></b><p></p>';
  stage.appendChild(tip);
  var tipTag = tip.children[0], tipName = tip.children[1], tipDesc = tip.children[2], tipBody = null;
  var tipV = new THREE.Vector3();

  function updateTip() {
    var b = focus || hoverBody;
    if (!b) { if (tipBody) { tip.classList.remove('is-on', 'is-focus'); tipBody = null; } return; }
    if (tipBody !== b) {
      tipBody = b;
      tipTag.textContent = b.tag; tipName.textContent = b.name; tipDesc.textContent = b.desc;
    }
    tip.classList.add('is-on');
    tip.classList.toggle('is-focus', !!focus);
    var pos = b.group.position;
    tipV.copy(pos).project(camera);
    var sx = (tipV.x * 0.5 + 0.5) * w, sy = (-tipV.y * 0.5 + 0.5) * h;
    var dcam = camera.position.distanceTo(pos);
    var sr = (b.r / (dcam * Math.tan(camera.fov * Math.PI / 360))) * (h / 2) * (b.o.ring ? 1.5 : 1.12);
    var ty = focus ? Math.min(sy + sr + 18, h - 150) : Math.max(sy - sr - 12, 130);
    var tx = clamp(sx, 130, w - 130);
    tip.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0) translate(-50%,' + (focus ? '0' : '-100%') + ')';
  }

  function setFocus(b) {
    focus = b || null;
    if (focus) lastFocus = focus;
    stage.classList.toggle('is-focus', !!focus);
    idleBlend = 0;
  }
  function handleClick(cx, cy) {
    var b = pick(cx, cy);
    if (b && !b.isMoon) setFocus(focus === b ? null : b); else setFocus(null);
  }

  /* ---------------------------------------------------------------
     INTERACTION STATE
  --------------------------------------------------------------- */
  var D_MIN = 2.15, D_MAX = 9, D0 = 5.2;
  var dist = 13, distTarget = D0, introT = 0, introDone = reduceMotion;
  var vel = new THREE.Vector2(0, 0);                   // rad/s (x: yaw, y: pitch)
  var dragging = false, lastX = 0, lastY = 0, lastMoveT = 0;
  var idleBlend = 1, idleSpin = reduceMotion ? 0 : 0.085;
  var pointers = new Map(), pinchStart = 0, pinchDist0 = 0;
  var mouse = new THREE.Vector2(0, 0), mouseS = new THREE.Vector2(0, 0);
  var visible = false, running = false, ready = false;
  var scrollP = 0, lastScrollY = window.scrollY, scrollVel = 0;
  var qTmp = new THREE.Quaternion(), qY = new THREE.Quaternion(), qX = new THREE.Quaternion();
  var AXY = new THREE.Vector3(0, 1, 0), AXX = new THREE.Vector3(1, 0, 0);
  var w = 1, h = 1, aspectFit = 1;

  function fitDistance() {
    var aspect = w / h;
    aspectFit = 1 / Math.min(1, aspect * 1.12);
    AX = clamp(aspect / 1.78, 0.4, 1.15);
    D0 = 5.9 * aspectFit;
    D_MAX = Math.max(9, D0 * 1.7);
  }

  function resize() {
    var r = stage.getBoundingClientRect();
    w = Math.max(1, Math.round(r.width)); h = Math.max(1, Math.round(r.height));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    var oldD0 = D0;
    fitDistance();
    if (Math.abs(distTarget - oldD0) < 0.001 || introT === 0) distTarget = D0;
    distTarget = clamp(distTarget, D_MIN, D_MAX);
  }

  function rotateBy(dx, dy) {                          // radians about screen axes
    qY.setFromAxisAngle(AXY, dx);
    qX.setFromAxisAngle(AXX, dy);
    qTmp.copy(qY).multiply(qX);
    moon.quaternion.premultiply(qTmp).normalize();
  }

  function angPerPixel() {
    var screenR = (h * 0.5) / (distEff * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
    return 1 / Math.max(screenR, 40);
  }

  function onDown(e) {
    if (e.target.closest && e.target.closest('.moon-btn')) return;
    stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    clickStart = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), multi: pointers.size > 1 };
    if (pointers.size === 1) {
      dragging = true; stage.classList.add('is-dragging');
      lastX = e.clientX; lastY = e.clientY; lastMoveT = performance.now();
      vel.set(0, 0);
    } else if (pointers.size === 2) {
      var p = Array.from(pointers.values());
      pinchDist0 = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      pinchStart = distTarget;
      dragging = false;
    }
    idleBlend = 0;
  }

  function onMove(e) {
    var rect = stage.getBoundingClientRect();
    mouse.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      var p = Array.from(pointers.values());
      var d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      if (pinchDist0 > 0) distTarget = clamp(pinchStart * (pinchDist0 / d), D_MIN, D_MAX);
      return;
    }
    if (!dragging) return;
    var now = performance.now();
    var dxp = e.clientX - lastX, dyp = e.clientY - lastY;
    var k = angPerPixel();
    var ax = dxp * k, ay = dyp * k;
    rotateBy(ax, ay);
    var dt = Math.max((now - lastMoveT) / 1000, 0.008);
    vel.x = lerp(vel.x, ax / dt, 0.45);
    vel.y = lerp(vel.y, ay / dt, 0.45);
    lastX = e.clientX; lastY = e.clientY; lastMoveT = now;
  }

  var clickStart = null;
  function onUp(e) {
    var wasClick = e.type === 'pointerup' && clickStart && !clickStart.multi && clickStart.id === e.pointerId &&
      Math.hypot(e.clientX - clickStart.x, e.clientY - clickStart.y) < 7 && performance.now() - clickStart.t < 450 && pointers.size === 1;
    pointers.delete(e.pointerId);
    if (stage.releasePointerCapture) { try { stage.releasePointerCapture(e.pointerId); } catch (_) {} }
    if (pointers.size === 0) {
      dragging = false; stage.classList.remove('is-dragging');
      if (performance.now() - lastMoveT > 90) vel.set(0, 0);
      vel.x = clamp(vel.x, -9, 9); vel.y = clamp(vel.y, -9, 9);
      if (wasClick) { vel.set(0, 0); handleClick(e.clientX, e.clientY); }
    } else if (pointers.size === 1) {
      var p = Array.from(pointers.values())[0];
      lastX = p.x; lastY = p.y; dragging = true; lastMoveT = performance.now();
    }
  }

  var lastWheelUse = 0;
  function onWheel(e) {
    if (e.ctrlKey && false) return;
    var dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    var next = clamp(distTarget * Math.exp(dy * 0.0013), D_MIN, D_MAX);
    var atLimit = (dy > 0 && distTarget >= D_MAX - 0.001) || (dy < 0 && distTarget <= D_MIN + 0.001);
    var nowW = performance.now();
    if (atLimit) {
      if (nowW - lastWheelUse > 650) return;          // at the limit: let the page scroll through
      e.preventDefault(); e.stopPropagation(); return; // …but not in the middle of a zoom gesture
    }
    lastWheelUse = nowW;
    e.preventDefault(); e.stopPropagation();
    distTarget = next;
    idleBlend = Math.min(idleBlend, 0.2);
  }

  function zoomBy(f) { distTarget = clamp(distTarget * f, D_MIN, D_MAX); }
  function resetView() {
    setFocus(null);
    distTarget = D0; vel.set(0, 0);
    var q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.14, -Math.PI / 2 + 0.35, 0.1, 'YXZ'));
    resetFrom = moon.quaternion.clone(); resetTo = q0; resetT = 0;
  }
  var resetFrom = null, resetTo = null, resetT = 1;

  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  /* wheel is left to the page: scrolling flies the camera through the universe */
  stage.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { ptr.on = false; } });
  var ptr = { x: 0, y: 0, on: false };
  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    var r = stage.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    ptr.x = e.clientX; ptr.y = e.clientY;
    ptr.on = e.pointerType === 'mouse' && stage.contains(e.target) && !(e.target.closest && e.target.closest('.moon-hud'));
  }, { passive: true });
  document.addEventListener('mouseleave', function () { mouse.set(0, 0); ptr.on = false; });
  stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  stage.addEventListener('dblclick', function (e) { if (!(e.target.closest && e.target.closest('.moon-btn'))) zoomBy(distTarget > D0 * 0.8 ? 0.55 : 1.8); });

  stage.addEventListener('keydown', function (e) {
    var s = 0.22, hit = true;
    if (e.key === 'ArrowLeft') vel.x -= s * 6; else if (e.key === 'ArrowRight') vel.x += s * 6;
    else if (e.key === 'ArrowUp') vel.y -= s * 6; else if (e.key === 'ArrowDown') vel.y += s * 6;
    else if (e.key === '+' || e.key === '=') zoomBy(0.8); else if (e.key === '-' || e.key === '_') zoomBy(1.25);
    else if (e.key === '0' || e.key === 'Escape') resetView(); else hit = false;
    if (hit) { e.preventDefault(); idleBlend = 0; }
  });

  stage.querySelectorAll('[data-moon]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      var a = b.getAttribute('data-moon');
      if (a === 'zoom-in') zoomBy(0.72); else if (a === 'zoom-out') zoomBy(1.38); else resetView();
    });
    b.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  });

  /* ---------------------------------------------------------------
     RENDER LOOP
  --------------------------------------------------------------- */
  var coordEl = document.getElementById('moonCoord');
  var zoomEl = document.getElementById('moonZoom');
  var hudT = 0, last = performance.now(), time = 0;
  var vTmp = new THREE.Vector3(), qInv = new THREE.Quaternion();

  function easeOutExpo(t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); }

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    var dt = Math.min((now - last) / 1000, 0.05); last = now; time += dt;

    /* scroll coupling */
    var sy = window.scrollY, sv = (sy - lastScrollY) / Math.max(dt, 0.001); lastScrollY = sy;
    scrollVel = lerp(scrollVel, sv, 0.12);
    var sr = secEl.getBoundingClientRect();
    camTarget = clamp(-sr.top / Math.max(1, sr.height - window.innerHeight), 0, 1);
    scrollP = camTarget;
    if (!introGo && sr.top < window.innerHeight * 0.72) introGo = true;

    /* intro dolly */
    if (!introDone && ready && introGo) {
      introT += dt / 2.6;
      var e = easeOutExpo(Math.min(introT, 1));
      dist = lerp(13, distTarget, e);
      var a = smooth(0, 0.35, introT);
      moonUniforms.uAlpha.value = a; haloMat.uniforms.uAlpha.value = a; glowMat.opacity = a;
      nebMat.uniforms.uAlpha.value = a; starUniform.uAlpha.value = a; dustMat.uniforms.uAlpha.value = a;
      cosmosAlpha.value = a;
      vel.x += (1 - e) * 3.2 * dt;
      if (introT >= 1) introDone = true;
    } else if (introDone) {
      dist += (distTarget - dist) * (1 - Math.exp(-dt * 6.5));
    }

    /* reset animation */
    if (resetT < 1 && resetFrom) {
      resetT = Math.min(resetT + dt / 1.1, 1);
      moon.quaternion.copy(resetFrom).slerp(resetTo, easeOutExpo(resetT));
    } else if (!dragging) {
      /* inertia + idle spin */
      idleBlend = Math.min(idleBlend + dt / 2.2, 1);
      var damp = Math.exp(-dt * 2.6);
      vel.multiplyScalar(damp);
      var spin = idleSpin * smooth(0.2, 1, idleBlend) + scrollVel * 0.00022;
      rotateBy((vel.x + spin) * dt, vel.y * dt);
    }

    /* cosmos bodies first (camera may track them) */
    world.position.y = Math.sin(time * 0.45) * 0.035;
    world.position.x = 0;
    updateBodies(dt, time);

    /* pointer picking (hover) */
    if (ptr.on && !dragging && introDone) hoverBody = pick(ptr.x, ptr.y); else if (!ptr.on) hoverBody = null;
    var wantCur = hoverBody && !hoverBody.isMoon ? 'pointer' : '';
    if (stage.style.cursor !== wantCur) stage.style.cursor = wantCur;

    /* camera: pointer parallax + scroll fly-through + fly-to-planet */
    mouseS.lerp(mouse, 1 - Math.exp(-dt * 3.5));
    camS += (camTarget - camS) * (1 - Math.exp(-dt * 3.2));
    var zo = smooth(0.06, 0.62, camS);
    distEff = dist * (1 + 1.45 * zo);
    var pr = distEff / D0;
    var oa = camS * 0.55;
    var bx = Math.sin(oa) * distEff * 0.30 + mouseS.x * 0.34 * pr;
    var by = mouseS.y * 0.22 * pr + zo * 0.8;
    var bz = distEff * Math.cos(oa * 0.6);
    focusBlend += ((focus ? 1 : 0) - focusBlend) * (1 - Math.exp(-dt * 2.4));
    if (!focus && focusBlend < 0.003) { focusBlend = 0; lastFocus = null; }
    var fBody = focus || lastFocus, lx = 0, ly = 0, lz = 0;
    if (fBody && focusBlend > 0.002) {
      var e = focusBlend * focusBlend * (3 - 2 * focusBlend);
      var fp = fBody.group.position;
      var fr = fBody.r * (fBody.o.ring ? 10 : 6.2) + 0.6;
      bx = lerp(bx, fp.x + fr * 0.35 + mouseS.x * 0.2, e);
      by = lerp(by, fp.y + fr * 0.16 + mouseS.y * 0.12, e);
      bz = lerp(bz, fp.z + fr, e);
      lx = fp.x * e; ly = fp.y * e; lz = fp.z * e;
    }
    camera.position.set(bx, by, bz);
    camera.lookAt(lx, ly, lz);
    updateTip();
    starsFar.position.set(-mouseS.x * 1.6 - camS * 4, -mouseS.y * 1.0 + camS * 3, 0);
    starsNear.position.set(-mouseS.x * 3.4 - camS * 9, -mouseS.y * 2.0 + camS * 6, 0);
    starsFar.rotation.z = time * 0.0035;
    starsNear.rotation.z = time * 0.006 + scrollP * 0.12;
    nebula.position.x = -mouseS.x * 4; nebula.position.y = -mouseS.y * 2.5;
    dust.rotation.y = time * 0.02 - mouseS.x * 0.12;
    dust.rotation.x = mouseS.y * 0.06;

    /* sun follows the pointer slightly → relief + shadows shift */
    sunTarget.set(-0.78 + mouseS.x * 0.22, 0.30 + mouseS.y * 0.18, 0.55).normalize();
    SUN.lerp(sunTarget, 1 - Math.exp(-dt * 2.5)).normalize();
    moonUniforms.uSun.value.copy(SUN); haloMat.uniforms.uSun.value.copy(SUN);

    /* time uniforms */
    moonUniforms.uTime.value = time; nebMat.uniforms.uTime.value = time; starUniform.uTime.value = time;

    /* dust drift */
    if (!reduceMotion) {
      var arr = dustAttr.array;
      for (var i = 0; i < dustCount; i++) {
        var s0 = dustSeed[i * 4], s1 = dustSeed[i * 4 + 1], s2 = dustSeed[i * 4 + 2], s3 = dustSeed[i * 4 + 3];
        arr[i * 3] = dustPos[i * 3] + Math.sin(time * s1 + s0) * 0.35;
        arr[i * 3 + 1] = dustPos[i * 3 + 1] + Math.cos(time * s3 + s2) * 0.3 + ((time * 0.04 * (s1 + 0.3)) % 7);
        if (arr[i * 3 + 1] > 3.5) arr[i * 3 + 1] -= 7;
        arr[i * 3 + 2] = dustPos[i * 3 + 2] + Math.sin(time * s3 * 0.7 + s0) * 0.25;
      }
      dustAttr.needsUpdate = true;
    }

    /* meteor */
    if (!reduceMotion) {
      meteorNext -= dt;
      if (meteorT < 0 && meteorNext <= 0) {
        meteorT = 0;
        meteorFrom.set(14 + Math.random() * 8, 5 + Math.random() * 5);
        meteorTo.set(meteorFrom.x - 26 - Math.random() * 8, meteorFrom.y - 8 - Math.random() * 5);
        var ang = Math.atan2(meteorTo.y - meteorFrom.y, meteorTo.x - meteorFrom.x);
        meteor.rotation.z = ang + Math.PI;
      }
      if (meteorT >= 0) {
        meteorT += dt / 0.9;
        meteor.position.x = lerp(meteorFrom.x, meteorTo.x, meteorT);
        meteor.position.y = lerp(meteorFrom.y, meteorTo.y, meteorT);
        meteorMat.uniforms.uA.value = Math.sin(clamp(meteorT, 0, 1) * Math.PI) * 0.9;
        if (meteorT >= 1) { meteorT = -1; meteorNext = 6 + Math.random() * 9; meteorMat.uniforms.uA.value = 0; }
      }
    }

    /* HUD */
    hudT += dt;
    if (hudT > 0.1) {
      hudT = 0;
      qInv.copy(moon.quaternion).invert();
      vTmp.set(0, 0, 1).applyQuaternion(qInv);
      var lat = Math.asin(clamp(vTmp.y, -1, 1)) * 57.2958;
      var ph = Math.atan2(vTmp.z, -vTmp.x) - Math.PI;
      var lon = ((ph * 57.2958 + 540) % 360) - 180;
      if (coordEl) coordEl.textContent = 'LAT ' + Math.abs(lat).toFixed(1).padStart(4, '0') + '°' + (lat >= 0 ? 'N' : 'S') + ' · LON ' + Math.abs(lon).toFixed(1).padStart(5, '0') + '°' + (lon >= 0 ? 'E' : 'W');
      if (zoomEl) zoomEl.textContent = (D0 / distEff).toFixed(2) + '×';
    }

    renderer.render(scene, camera);
  }

  function start() { if (running || !ready) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
  function stop() { running = false; }

  var io = new IntersectionObserver(function (en) {
    visible = en[0].isIntersecting;
    if (visible) start(); else stop();
  }, { rootMargin: '15% 0px', threshold: 0 });
  io.observe(stage);

  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else if (visible) start(); });

  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage); else window.addEventListener('resize', resize);
  resize();

  /* ---------------------------------------------------------------
     LOAD + BUILD TEXTURES
  --------------------------------------------------------------- */
  var img = new Image();
  img.onload = function () {
    var TW = lowPower ? 1024 : 2048, TH = TW / 2;
    buildMaps(img, TW, TH, function (m) {
      var aniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1;
      var tc = new THREE.CanvasTexture(m.color); tc.anisotropy = aniso; tc.wrapS = THREE.RepeatWrapping;
      var tn = new THREE.CanvasTexture(m.normal); tn.anisotropy = aniso; tn.wrapS = THREE.RepeatWrapping;
      var th = new THREE.CanvasTexture(m.height); th.wrapS = THREE.RepeatWrapping;
      th.generateMipmaps = false; th.minFilter = THREE.LinearFilter; th.magFilter = THREE.LinearFilter;
      moonUniforms.uMap.value = tc; moonUniforms.uNormal.value = tn; moonUniforms.uHeight.value = th;
      moonUniforms.uDisp.value = 2 * m.hmax * (2 * Math.PI / m.W);
      moonMesh.visible = true;
      ready = true;
      stage.classList.add('is-ready');
      if (reduceMotion) {
        moonUniforms.uAlpha.value = haloMat.uniforms.uAlpha.value = glowMat.opacity = 1;
        nebMat.uniforms.uAlpha.value = starUniform.uAlpha.value = dustMat.uniforms.uAlpha.value = 1;
        cosmosAlpha.value = 1;
        dist = distTarget;
      }
      if (visible) start();
    });
  };
  img.onerror = fallback;
  img.src = A3.moon;


  window.__moon = { zoomBy: zoomBy, reset: resetView, focusByName: function (n) { for (var i = 0; i < bodies.length; i++) if (bodies[i].name === n) { setFocus(bodies[i]); return true; } return false; } };
})();
