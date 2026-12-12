/* =====================================================================
   PORTFOLIO — 3D EXPERIENCE
   1. Three.js depth layer behind the gallery
        - floating image planes (your project images) at different depths/angles
        - metallic / glass floating objects with a studio environment map
        - mouse parallax, scroll-driven camera dolly (zoom in / out), FOV kick
   2. CSS-3D gallery cards
        - curved "cover-flow" rotation from horizontal position
        - pointer tilt + moving glare + layered parallax
        - scroll-velocity lean, multi-layer row depth
   3. GSAP ScrollTrigger cinematic enter / exit transition
   Works with the existing horizontal gallery (rows are still driven by GSAP).
   ===================================================================== */
(function () {
  'use strict';

  var section = document.getElementById('portfolio');
  if (!section) {
    var g = document.getElementById('grid');
    section = g ? g.closest('.page-main') : null;
  }
  if (!section) return;

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = window.matchMedia('(pointer: coarse)').matches;
  var lowPower = coarse || Math.min(window.innerWidth, window.innerHeight) < 700;
  var hasGSAP = !!(window.gsap && window.ScrollTrigger);

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  /* ---------------------------------------------------------------
     shared state
  --------------------------------------------------------------- */
  var pointer = { x: 0, y: 0, cx: -9999, cy: -9999, sx: 0, sy: 0 };   // normalised + client
  var scroll = { y: window.scrollY, vel: 0, p: 0 };
  var inView = false, running = false;
  var viewportEl = document.getElementById('hGalleryViewport');
  var rowRTL = document.getElementById('galleryRowRTL');
  var rowLTR = document.getElementById('galleryRowLTR');
  var rowsEl = document.getElementById('grid');

  window.addEventListener('pointermove', function (e) {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
    pointer.cx = e.clientX; pointer.cy = e.clientY;
  }, { passive: true });

  /* ===============================================================
     2. CSS-3D CARDS
  =============================================================== */
  var cards = [];

  function wrapSlides() {
    section.querySelectorAll('.h-slide').forEach(function (outer, idx) {
      if (outer.querySelector(':scope > .h-slide-3d')) return;
      var inner = document.createElement('div');
      inner.className = 'h-slide-3d';
      while (outer.firstChild) inner.appendChild(outer.firstChild);
      outer.appendChild(inner);
      var c = {
        outer: outer, inner: inner, idx: idx,
        row: outer.parentElement && outer.parentElement.id === 'galleryRowLTR' ? 1 : 0,
        hov: { on: 0, x: 0, y: 0 },
        v: { rx: 0, ry: 0, rz: 0, tz: 0, sc: 1, glare: 0, lift: 0, gx: 50, gy: 50, ix: 0, iy: 0, bx: 0, by: 0, shx: 0, shy: 22 }
      };
      if (!coarse) {
        outer.addEventListener('pointermove', function (e) {
          if (e.pointerType === 'touch') return;
          var r = outer.getBoundingClientRect();
          c.hov.x = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
          c.hov.y = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
          c.hov.on = 1;
        });
        outer.addEventListener('pointerleave', function () { c.hov.on = 0; });
      }
      outer.addEventListener('pointerdown', function () { c.press = 1; });
      window.addEventListener('pointerup', function () { c.press = 0; });
      cards.push(c);
    });
  }
  wrapSlides();

  var setRowY = [];
  if (hasGSAP) {
    [rowRTL, rowLTR].forEach(function (r) { setRowY.push(r ? gsap.quickSetter(r, 'y', 'px') : null); });
  }
  var setRowsX = rowsEl ? null : null;

  function updateCards(dt) {
    var W = window.innerWidth, half = W / 2;
    var k = 1 - Math.exp(-dt * 9);
    var lean = clamp(scroll.vel * -0.0042, -9, 9);
    var p = scroll.p;

    for (var i = 0; i < cards.length; i++) {
      var c = cards[i], o = c.outer;
      if (o.hidden) continue;
      if (hasGSAP && gsap.isTweening(o)) continue;          // filter animation owns it briefly
      var r = o.getBoundingClientRect();
      if (r.right < -W * 0.4 || r.left > W * 1.4) continue;  // far off-screen
      var u = clamp(((r.left + r.width / 2) - half) / half, -1.5, 1.5);
      var au = Math.abs(u);

      /* cover-flow curvature from horizontal position */
      var tRy = -u * 21;
      var tTz = -Math.pow(au, 1.35) * 120 + (1 - Math.min(au, 1)) * 18;
      var tRz = -u * 1.1 * (c.row ? -1 : 1);
      var tRx = lean * (c.row ? -1 : 1);

      /* hover tilt */
      var h = c.hov;
      var tHx = h.on ? -h.y * 11 : 0, tHy = h.on ? h.x * 14 : 0;
      var tSc = (h.on ? 1.05 : 1) * (c.press ? 0.985 : 1);
      var tLift = h.on ? 1 : 0;

      var v = c.v;
      v.ry = lerp(v.ry, tRy + tHy, k);
      v.rx = lerp(v.rx, tRx + tHx, k);
      v.rz = lerp(v.rz, tRz, k);
      v.tz = lerp(v.tz, tTz + (h.on ? 70 : 0), k);
      v.sc = lerp(v.sc, tSc, k);
      v.lift = lerp(v.lift, tLift, k);
      v.glare = lerp(v.glare, h.on ? 1 : 0, k);
      v.gx = lerp(v.gx, 50 + h.x * 50, k);
      v.gy = lerp(v.gy, 50 + h.y * 50, k);
      v.ix = lerp(v.ix, -u * 5 + (h.on ? -h.x * 4 : 0), k);
      v.iy = lerp(v.iy, h.on ? -h.y * 4 : 0, k);
      v.bx = lerp(v.bx, h.on ? h.x * 7 : 0, k);
      v.by = lerp(v.by, h.on ? h.y * 5 : 0, k);
      v.shx = lerp(v.shx, -u * 26 - (h.on ? h.x * 16 : 0), k);
      v.shy = lerp(v.shy, 22 + (h.on ? 18 : 0), k);

      var s = c.inner.style;
      s.setProperty('--rx', v.rx.toFixed(2) + 'deg');
      s.setProperty('--ry', v.ry.toFixed(2) + 'deg');
      s.setProperty('--rz', v.rz.toFixed(2) + 'deg');
      s.setProperty('--tz', v.tz.toFixed(1) + 'px');
      s.setProperty('--sc', v.sc.toFixed(4));
      s.setProperty('--lift', v.lift.toFixed(3));
      s.setProperty('--glare', v.glare.toFixed(3));
      s.setProperty('--gx', v.gx.toFixed(1) + '%');
      s.setProperty('--gy', v.gy.toFixed(1) + '%');
      s.setProperty('--shx', v.shx.toFixed(1) + 'px');
      s.setProperty('--shy', v.shy.toFixed(1) + 'px');
      s.setProperty('--ix', v.ix.toFixed(2));
      s.setProperty('--iy', v.iy.toFixed(2));
      s.setProperty('--bx', v.bx.toFixed(2));
      s.setProperty('--by', v.by.toFixed(2));
    }

    /* multi-layer depth: the two rows drift vertically against each other */
    if (hasGSAP) {
      var dy = (p - 0.5) * 38;
      if (setRowY[0]) setRowY[0](-dy);
      if (setRowY[1]) setRowY[1](dy);
    }
  }

  /* ===============================================================
     1. THREE.JS DEPTH LAYER
  =============================================================== */
  var three = null;

  function initThree() {
    var THREE = window.THREE, A3 = window.ASSETS3D;
    if (!THREE || !A3) return null;

    var layer = document.createElement('div');
    layer.className = 'pf3d-layer';
    layer.setAttribute('aria-hidden', 'true');
    var canvas = document.createElement('canvas');
    canvas.className = 'pf3d-canvas';
    layer.appendChild(canvas);
    section.insertBefore(layer, section.firstChild);

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: !lowPower, powerPreference: 'high-performance' });
    } catch (e) { layer.remove(); return null; }
    renderer.setClearColor(0x000000, 0);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); layer.remove(); running = false; three = null; });

    var scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0e0a18, 0.034);
    var camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
    var CAM_Z = 14;
    camera.position.set(0, 0, CAM_Z);

    /* ---------- studio environment for realistic reflections ---------- */
    var pm = new THREE.PMREMGenerator(renderer);
    var envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(
      new THREE.SphereGeometry(40, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'varying vec3 vD; void main(){ vec3 a = vec3(0.05,0.03,0.12), b = vec3(0.22,0.12,0.36); gl_FragColor = vec4(mix(a,b,smoothstep(-0.6,0.9,vD.y)),1.0); }'
      })
    ));
    function panel(color, power, w, h, x, y, z) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m);
    }
    panel(0xffb8a6, 9, 18, 5, 16, 14, 10);
    panel(0x9d8cff, 7, 6, 22, -20, 2, 6);
    panel(0xffffff, 5, 26, 4, 0, 24, -6);
    panel(0xff8fa3, 4, 14, 4, 4, -20, 12);
    panel(0xfff1e8, 6, 4, 16, 18, -4, -14);
    scene.environment = pm.fromScene(envScene, 0.035).texture;
    pm.dispose();

    /* ---------- lights ---------- */
    scene.add(new THREE.AmbientLight(0x8a7cc0, 0.35));
    var key = new THREE.DirectionalLight(0xffc4b0, 1.5); key.position.set(5, 7, 6); scene.add(key);
    var rim = new THREE.DirectionalLight(0x9d8cff, 1.0); rim.position.set(-7, -2, 4); scene.add(rim);
    var follow = new THREE.PointLight(0xfff0e8, 14, 22, 1.6); follow.position.set(0, 0, 6); scene.add(follow);

    /* ---------- floating image planes ---------- */
    var loader = new THREE.TextureLoader();
    var items = [];       // everything that floats
    var planes = [];

    var sources = [];
    try {
      if (typeof PROJECTS !== 'undefined' && PROJECTS.length) {
        PROJECTS.forEach(function (p) {
          var key2 = (p.image || '').split('/').pop();
          if (A3.thumbs[key2]) sources.push(A3.thumbs[key2]);
        });
      }
    } catch (e) {}
    if (!sources.length) Object.keys(A3.thumbs).forEach(function (k) { sources.push(A3.thumbs[k]); });

    var planeVert = [
      'uniform float uTime, uVel, uBend; varying vec2 vUv; varying float vDepth;',
      'void main(){ vUv = uv; vec3 p = position;',
      '  p.z += (pow(uv.x - 0.5, 2.0) - 0.08) * -uBend;',
      '  p.z += sin(uv.y * 5.0 + uTime * 1.3) * 0.02 * uVel;',
      '  vec4 mv = modelViewMatrix * vec4(p, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }'
    ].join('\n');
    var planeFrag = [
      'uniform sampler2D map; uniform float uAspect, uHover, uVel, uFog, uOpacity; varying vec2 vUv; varying float vDepth;',
      'void main(){',
      '  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);',
      '  vec2 b = vec2(uAspect, 1.0) * 0.5 - 0.07;',
      '  float d = length(max(abs(p) - b, 0.0)) - 0.07;',
      '  float a = smoothstep(0.006, -0.006, d);',
      '  float ca = 0.004 + uVel * 0.0016;',
      '  vec3 col = vec3(texture2D(map, vUv + vec2(ca, 0.0)).r, texture2D(map, vUv).g, texture2D(map, vUv - vec2(ca, 0.0)).b);',
      '  col = mix(col, col * vec3(1.02, 0.9, 1.08), 0.35);',
      '  col *= (0.62 + 0.5 * uHover) * (1.0 - 0.45 * length(vUv - 0.5));',
      '  if (!gl_FrontFacing) col *= 0.42;',
      '  float edge = smoothstep(0.016, 0.0, abs(d + 0.008));',
      '  col += vec3(1.0, 0.72, 0.65) * edge * (0.35 + 0.65 * uHover);',
      '  float fade = exp(-pow(vDepth * uFog, 2.0));',
      '  gl_FragColor = vec4(col, a * fade * uOpacity * (0.82 + 0.18 * uHover));',
      '}'
    ].join('\n');

    var planeSpecs = [
      // nx, ny, z, height, rx, ry, rz, speed
      [0.88, 0.09, -2.0, 2.5, 0.10, -0.55, 0.12, 0.7],
      [0.07, 0.27, -5.0, 2.8, -0.12, 0.60, -0.10, 0.5],
      [0.94, 0.50, -4.0, 2.2, 0.20, -0.70, 0.05, 0.6],
      [0.04, 0.62, -1.2, 2.0, -0.08, 0.50, 0.14, 0.8],
      [0.74, 0.91, -3.2, 2.4, -0.18, -0.35, -0.08, 0.55],
      [0.26, 0.96, -6.5, 3.0, 0.14, 0.45, 0.06, 0.45],
      [0.56, 0.04, -8.5, 3.2, 0.06, -0.25, -0.05, 0.4],
      [0.40, 0.52, -11.0, 4.6, -0.04, 0.20, 0.0, 0.3]
    ];

    function addPlane(src, spec, i) {
      var aspect = src.w / src.h;
      var mat = new THREE.ShaderMaterial({
        transparent: true, side: THREE.DoubleSide, depthWrite: false,
        uniforms: {
          map: { value: null }, uAspect: { value: aspect }, uHover: { value: 0 }, uVel: { value: 0 },
          uTime: { value: 0 }, uBend: { value: 0.9 }, uFog: { value: 0.052 }, uOpacity: { value: 0.95 }
        },
        vertexShader: planeVert, fragmentShader: planeFrag
      });
      loader.load(src.src, function (t) {
        t.anisotropy = 4;
        mat.uniforms.map.value = t;
      });
      var geo = new THREE.PlaneGeometry(aspect, 1, 24, 1);
      var mesh = new THREE.Mesh(geo, mat);
      mesh.userData = {
        kind: 'plane', spec: spec, h: spec[3], hv: 0, hvT: 0, phase: i * 1.7 + 0.5,
        base: new THREE.Euler(spec[4], spec[5], spec[6]), speed: spec[7], z: spec[2]
      };
      scene.add(mesh); items.push(mesh); planes.push(mesh);
    }
    var maxPlanes = lowPower ? 5 : 8;
    for (var pi = 0; pi < Math.min(planeSpecs.length, maxPlanes); pi++) {
      addPlane(sources[pi % sources.length], planeSpecs[pi], pi);
    }

    /* ---------- floating objects ---------- */
    function metal(color, rough) {
      return new THREE.MeshStandardMaterial({ color: color, metalness: 1, roughness: rough, envMapIntensity: 1.25 });
    }
    var glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xb7a8ff, metalness: 0.0, roughness: 0.06, transparent: true, opacity: 0.42,
      clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 2.2, side: THREE.DoubleSide
    });
    var objSpecs = [
      // type, nx, ny, z, size, color/material, rotSpeed
      ['knot',  0.52, 0.96, -1.2, 0.5, metal(0xffb8a6, 0.22), 0.30],
      ['ico',   0.80, 0.30, -0.5, 0.52, metal(0xb9a8ff, 0.18), 0.45],
      ['ring',  0.90, 0.74, -2.5, 1.10, metal(0xfff1e8, 0.12), 0.35],
      ['octa',  0.10, 0.80, -2.0, 0.55, glassMat, 0.40],
      ['pearl', 0.64, 0.14, 0.8,  0.20, metal(0xffffff, 0.05), 0.0],
      ['pearl', 0.24, 0.50, 1.6,  0.16, metal(0xffb8a6, 0.08), 0.0],
      ['pearl', 0.96, 0.92, 0.4,  0.24, metal(0xc7b8ff, 0.06), 0.0],
      ['wire',  0.48, 0.58, -7.5, 2.6,  null, 0.08],
      ['ring',  0.06, 0.40, -4.0, 1.6,  metal(0xff8fa3, 0.2), 0.25],
      ['torus', 0.70, 0.62, -6.0, 0.95, metal(0xffb8a6, 0.3), 0.2]
    ];
    var maxObj = lowPower ? 7 : objSpecs.length;
    objSpecs.slice(0, maxObj).forEach(function (s, i) {
      var type = s[0], size = s[4], mesh;
      if (type === 'knot') mesh = new THREE.Mesh(new THREE.TorusKnotGeometry(size, size * 0.3, lowPower ? 80 : 160, 18, 2, 3), s[5]);
      else if (type === 'ico') mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 0), s[5]), s[5].flatShading = true;
      else if (type === 'octa') mesh = new THREE.Mesh(new THREE.OctahedronGeometry(size, 0), s[5]);
      else if (type === 'ring') mesh = new THREE.Mesh(new THREE.TorusGeometry(size, size * 0.035, 12, 96), s[5]);
      else if (type === 'torus') mesh = new THREE.Mesh(new THREE.TorusGeometry(size, size * 0.22, 24, 72), s[5]);
      else if (type === 'pearl') mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 32, 24), s[5]);
      else {
        mesh = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(size, 1)),
          new THREE.LineBasicMaterial({ color: 0xffb8a6, transparent: true, opacity: 0.22 }));
      }
      mesh.userData = {
        kind: 'obj', spec: s, phase: i * 2.3 + 1, z: s[3],
        rot: new THREE.Vector3(0.3 + (i % 3) * 0.2, 0.4 + (i % 2) * 0.3, 0.1 + (i % 4) * 0.1).multiplyScalar(s[6])
      };
      mesh.rotation.set(i * 0.7, i * 1.1, i * 0.3);
      scene.add(mesh); items.push(mesh);
    });

    /* ---------- dust ---------- */
    var dN = lowPower ? 140 : 320;
    var dp = new Float32Array(dN * 3), ds = new Float32Array(dN), dseed = new Float32Array(dN * 2);
    for (var di = 0; di < dN; di++) {
      dp[di * 3] = (Math.random() - 0.5) * 34; dp[di * 3 + 1] = (Math.random() - 0.5) * 22; dp[di * 3 + 2] = -14 + Math.random() * 20;
      ds[di] = 1 + Math.random() * 4; dseed[di * 2] = Math.random() * 6.28; dseed[di * 2 + 1] = 0.2 + Math.random() * 0.6;
    }
    var dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    dg.setAttribute('aSize', new THREE.BufferAttribute(ds, 1));
    dg.setAttribute('aSeed', new THREE.BufferAttribute(dseed, 2));
    var dustMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uPR: { value: 1 } },
      vertexShader: [
        'attribute float aSize; attribute vec2 aSeed; uniform float uTime, uPR; varying float vA;',
        'void main(){ vec3 p = position; p.x += sin(uTime*0.2*aSeed.y + aSeed.x)*0.8; p.y += mod(uTime*0.12*aSeed.y + aSeed.x*3.0, 22.0) - 11.0 + sin(uTime*0.3 + aSeed.x)*0.3;',
        '  vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv; float d = -mv.z;',
        '  vA = clamp(1.0 - d/34.0, 0.0, 1.0) * (0.5 + 0.5*sin(uTime*aSeed.y*2.0 + aSeed.x*9.0));',
        '  gl_PointSize = aSize * uPR * (14.0 / max(d, 1.0)); }'
      ].join('\n'),
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord-0.5)*2.0; if(d>1.0) discard; float a = pow(1.0-d,2.0); gl_FragColor = vec4(vec3(1.0,0.82,0.74)*a, a*0.55*vA); }'
    });
    scene.add(new THREE.Points(dg, dustMat));

    /* ---------- hover raycast ---------- */
    var ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

    /* ---------- layout / resize ---------- */
    var W = 1, H = 1, aspect = 1, shrink = 1;
    function worldAt(nx, ny, z) {
      var dz = CAM_Z - z, hh = Math.tan(THREE.MathUtils.degToRad(40 / 2)) * dz, hw = hh * aspect;
      return { x: (nx - 0.5) * 2 * hw, y: -(ny - 0.5) * 2 * hh };
    }
    function layout() {
      shrink = clamp(aspect / 1.35, 0.55, 1);
      items.forEach(function (m) {
        var u = m.userData, nx, ny, z;
        if (u.kind === 'plane') { nx = u.spec[0]; ny = u.spec[1]; z = u.spec[2]; m.scale.setScalar(u.spec[3] * shrink); }
        else { nx = u.spec[1]; ny = u.spec[2]; z = u.spec[3]; m.scale.setScalar(shrink); }
        var w = worldAt(nx, ny, z);
        u.bx = w.x; u.by = w.y; u.bz = z;
        m.position.set(w.x, w.y, z);
      });
    }
    function resize() {
      var r = section.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      var pr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.6);
      pr = Math.min(pr, Math.sqrt(2.4e6 / (W * H)));
      pr = Math.max(pr, 0.75);
      renderer.setPixelRatio(pr);
      renderer.setSize(W, H, false);
      dustMat.uniforms.uPR.value = pr;
      aspect = W / H;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      layout();
    }
    if (window.ResizeObserver) new ResizeObserver(resize).observe(section); else window.addEventListener('resize', resize);
    resize();

    /* ---------- render ---------- */
    var time = 0, hovered = null, camZ = 24, camFov = 58, camRoll = 0, mx = 0, my = 0;
    var tmpE = new THREE.Euler();

    function update(dt) {
      time += dt;
      var p = scroll.p, vel = clamp(scroll.vel, -4000, 4000), avel = Math.min(Math.abs(vel) / 1500, 1);

      /* smooth pointer */
      var kk = 1 - Math.exp(-dt * 3.2);
      mx = lerp(mx, pointer.x, kk); my = lerp(my, pointer.y, kk);

      /* cinematic dolly: far → in on enter, out again on exit */
      var enter = smooth(0.0, 0.34, p), exit = smooth(0.72, 1.0, p);
      var easeIn = 1 - Math.pow(1 - enter, 3);
      var targetZ = lerp(26, CAM_Z, easeIn) + exit * 7;
      var targetFov = lerp(62, 40, easeIn) + avel * 9 + exit * 6;
      camZ = lerp(camZ, targetZ, 1 - Math.exp(-dt * 5));
      camFov = lerp(camFov, targetFov, 1 - Math.exp(-dt * 5));
      camera.fov = camFov; camera.updateProjectionMatrix();
      camera.position.set(mx * 1.5 + Math.sin(p * Math.PI * 2) * 0.6, my * 0.9 + (0.5 - p) * 2.2, camZ);
      camRoll = lerp(camRoll, clamp(vel * -0.000018, -0.05, 0.05) + mx * 0.015, 0.06);
      camera.up.set(Math.sin(camRoll), Math.cos(camRoll), 0);
      camera.lookAt(mx * 0.6, my * 0.3, 0);
      follow.position.set(mx * 9, my * 6, 5);

      /* hover detection on floating planes (only if pointer isn't over a card / control) */
      hovered = null;
      if (!coarse && inView) {
        var el = document.elementFromPoint(pointer.cx, pointer.cy);
        if (el && section.contains(el) && !el.closest('.h-slide, .chip, a, button')) {
          var rc = renderer.domElement.getBoundingClientRect();
          ndc.set(((pointer.cx - rc.left) / rc.width) * 2 - 1, -(((pointer.cy - rc.top) / rc.height) * 2 - 1));
          ray.setFromCamera(ndc, camera);
          var hit = ray.intersectObjects(planes, false);
          if (hit.length) hovered = hit[0].object;
        }
      }

      for (var i = 0; i < items.length; i++) {
        var m = items[i], u = m.userData;
        var depth = clamp((u.bz + 12) / 14, 0, 1);              // 0 far … 1 near
        var scrollOff = (p - 0.5) * (depth - 0.4) * 7;          // multi-layer depth scrolling
        if (u.kind === 'plane') {
          u.hvT = (m === hovered) ? 1 : 0;
          u.hv = lerp(u.hv, u.hvT, 1 - Math.exp(-dt * 6));
          var t = time * u.speed + u.phase;
          var f = 1 - 0.9 * u.hv;
          tmpE.set(
            (u.base.x + Math.sin(t * 0.9) * 0.22 + my * 0.12 + vel * 0.00004) * f,
            (u.base.y + Math.sin(t * 0.7 + 1.3) * 0.40 - mx * 0.22) * f,
            (u.base.z + Math.sin(t * 0.5) * 0.10) * f
          );
          m.rotation.copy(tmpE);
          m.position.set(
            u.bx + Math.sin(t * 0.6) * 0.18 - mx * depth * 0.5,
            u.by + Math.sin(t * 0.8 + 2.0) * 0.28 + scrollOff,
            u.bz + u.hv * 1.6
          );
          var sc = u.spec[3] * shrink * (1 + 0.16 * u.hv);
          m.scale.setScalar(sc);
          m.material.uniforms.uTime.value = time;
          m.material.uniforms.uHover.value = u.hv;
          m.material.uniforms.uVel.value = avel * 4;
        } else {
          m.rotation.x += u.rot.x * dt; m.rotation.y += u.rot.y * dt; m.rotation.z += u.rot.z * dt;
          m.position.set(
            u.bx + Math.sin(time * 0.5 + u.phase) * 0.22 - mx * depth * 0.7,
            u.by + Math.sin(time * 0.7 + u.phase * 1.3) * 0.32 + scrollOff,
            u.bz
          );
        }
      }
      dustMat.uniforms.uTime.value = time;
    }

    function render() { renderer.render(scene, camera); }

    return { layer: layer, update: update, render: render, resize: resize, renderer: renderer };
  }

  /* ===============================================================
     LOOP
  =============================================================== */
  var last = performance.now();
  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    var dt = Math.min((now - last) / 1000, 0.05); last = now;

    var sy = window.scrollY;
    scroll.vel = lerp(scroll.vel, (sy - scroll.y) / Math.max(dt, 0.001), 0.14);
    scroll.y = sy;
    var rect = section.getBoundingClientRect();
    scroll.p = clamp((window.innerHeight - rect.top) / (window.innerHeight + rect.height), 0, 1);

    if (!reduceMotion) updateCards(dt);
    if (three) { three.update(dt); three.render(); }
  }
  function start() { if (running) return; running = true; last = performance.now(); requestAnimationFrame(loop); }
  function stop() { running = false; }

  new IntersectionObserver(function (en) {
    inView = en[0].isIntersecting;
    if (inView) start(); else stop();
  }, { rootMargin: '12% 0px', threshold: 0 }).observe(section);
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else if (inView) start(); });

  /* build the WebGL layer after first paint so nothing blocks the page */
  function boot() {
    try { three = initThree(); } catch (err) { console.warn('[pf3d] WebGL layer disabled:', err); three = null; }
    if (three) {
      if (reduceMotion) { three.update(0.016); three.render(); }
      requestAnimationFrame(function () { three.layer.classList.add('is-ready'); });
    }
  }
  if ('requestIdleCallback' in window) requestIdleCallback(boot, { timeout: 1200 }); else setTimeout(boot, 200);

  /* ===============================================================
     3. CINEMATIC SECTION TRANSITION (GSAP ScrollTrigger)
  =============================================================== */
  if (hasGSAP && !reduceMotion) {
    gsap.registerPlugin(ScrollTrigger);
    var cont = section.querySelector(':scope > .container');
    if (cont) {
      var tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: { trigger: section, start: 'top 94%', end: 'bottom 6%', scrub: 0.9 }
      });
      tl.fromTo(cont,
        { scale: 0.86, rotationX: 11, y: 90, opacity: 0, transformPerspective: 1500, transformOrigin: '50% 100%' },
        { scale: 1, rotationX: 0, y: 0, opacity: 1, duration: 0.26 })
        .to({}, { duration: 0.46 })
        .to(cont, { scale: 0.93, rotationX: -7, y: -60, opacity: 0.3, transformOrigin: '50% 0%', duration: 0.28 });
    }
  }
})();
