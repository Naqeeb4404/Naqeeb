/* =====================================================================
   HERO 3D SCENE
   - layers (bg / person / spiderman / foreground flowers) at real depths
   - sentuh orang tu  -> bertukar jadi Spider-Man hitam
   - kelopak jatuh guna gambar bunga sakura (images/flower.jpg)
   - sentuh mana-mana bahagian -> kawasan tu jadi sikit lebih cerah
   ===================================================================== */
(function () {
  var section = document.getElementById("hero");
  var canvas = document.getElementById("petals");
  var A = window.ASSETS;
  if (!window.THREE || !A) { canvas.style.display = "none"; return; }

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  } catch (e) { canvas.style.display = "none"; return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setClearColor(0x000000, 0);

  /* ---------- constants (image pixel space of hero-bg.png) ---------- */
  var IW = 1672, IH = 941;
  var PERSON = { x0: 698, y0: 265, x1: 985, y1: 843 };        // bbox of the person cut-out
  var FG_Y0 = 639;                                             // top of foreground flower band
  var D = 9, FOV = 42, M = 1.08;                               // camera distance, fov, cover margin
  var Z = { bg: -3.2, person: -0.35, fg: 1.25 };

  /* ---------- load everything first ---------- */
  var T = {}, masks = {}, pending = 0;
  var texKeys = ["bg", "fg", "person", "personDepth", "spider", "spiderDepth", "b0", "b1", "b2", "b4", "b5"];
  var loader = new THREE.TextureLoader();
  texKeys.forEach(function (k) {
    pending++;
    loader.load(A[k], function (t) {
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      T[k] = t; if (--pending === 0) init();
    });
  });
  ["person", "spider"].forEach(function (k) {
    pending++;
    var im = new Image();
    im.onload = function () {
      var c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
      var g = c.getContext("2d"); g.drawImage(im, 0, 0);
      masks[k] = { w: im.width, h: im.height, data: g.getImageData(0, 0, im.width, im.height).data };
      if (--pending === 0) init();
    };
    im.src = A[k];
  });

  /* ---------- shaders ---------- */
  var VS_LAYER = [
    "uniform sampler2D uDepth; uniform float uBulge; varying vec2 vUv;",
    "void main(){ vUv = uv; vec3 p = position;",
    "  if (uBulge > 0.0) p.z += texture2D(uDepth, uv).r * uBulge;",
    "  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }"
  ].join("\n");

  var NOISE = [
    "float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
    "float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);",
    "  return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), f.x), f.y); }",
    "float fbm(vec2 p){ return (0.5*noise(p) + 0.25*noise(p*2.0) + 0.125*noise(p*4.0) + 0.0625*noise(p*8.0)) / 0.9375; }"
  ].join("\n");

  var FS_LAYER = [
    "precision highp float;",
    "uniform sampler2D uMap; uniform vec2 uTex, uMouse, uOrigin;",
    "uniform float uRadius, uGlow, uBump, uRim, uReveal, uMode, uOpacity, uWarm, uAmb, uSweep;",
    "varying vec2 vUv;",
    "float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }",
    NOISE,
    "void main(){",
    "  vec4 c = texture2D(uMap, vUv);",
    "  if (c.a < 0.003) discard;",
    "  vec3 col = c.rgb;",
    "  vec3 n = vec3(0.0, 0.0, 1.0);",
    "  if (uBump > 0.0) {",
    "    vec2 e = 1.6 / uTex;",
    "    float lx = lum(texture2D(uMap, vUv + vec2(e.x, 0.)).rgb) - lum(texture2D(uMap, vUv - vec2(e.x, 0.)).rgb);",
    "    float ly = lum(texture2D(uMap, vUv + vec2(0., e.y)).rgb) - lum(texture2D(uMap, vUv - vec2(0., e.y)).rgb);",
    "    n = normalize(vec3(-lx * uBump, -ly * uBump, 1.0));",
    "  }",
    "  col *= mix(vec3(1.0), vec3(1.10, 0.95, 0.90), uWarm) * uAmb;",
    /* touch light: slightly brighter around the finger / cursor, with relief shading */
    "  vec2 dv = uMouse - gl_FragCoord.xy;",
    "  float fall = exp(-dot(dv, dv) / (uRadius * uRadius) * 1.7);",
    "  float diff = max(dot(n, normalize(vec3(dv, uRadius * 0.6))), 0.0);",
    "  float g = fall * uGlow;",
    "  col += col * g * (0.20 + 0.55 * diff * step(0.01, uBump)) + vec3(1.0, 0.85, 0.8) * g * 0.025;",
    /* warm sunset rim light from the left */
    "  float rim = pow(max(dot(n, normalize(vec3(-0.8, 0.25, 0.55))), 0.0), 4.0);",
    "  col += rim * uRim * vec3(1.0, 0.52, 0.30) * (0.45 + lum(c.rgb));",
    "  float a = c.a * uOpacity;",
    /* person <-> spider-man dissolve (screen-space noise so both layers match) */
    "  if (uMode > 0.5) {",
    "    float d = min(length(gl_FragCoord.xy - uOrigin) / uSweep, 1.0);",
    "    float t = uReveal * 1.6 - d * 0.6 - fbm(gl_FragCoord.xy / 90.0) * 0.35;",
    "    float vis = smoothstep(0.0, 0.10, t);",
    "    float edge = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.05, 0.30, t));",
    "    col += edge * vec3(1.0, 0.50, 0.28) * 1.5;",
    "    a *= (uMode < 1.5) ? vis : (1.0 - vis);",
    "  }",
    "  gl_FragColor = vec4(col, a);",
    "}"
  ].join("\n");

  var VS_PETAL = [
    "varying vec2 vUv; varying float vShade;",
    "void main(){ vUv = uv; vec3 p = position;",
    "  p.z += (p.x*p.x + p.y*p.y) * 0.30;",                       // cup the flower a little
    "  mat4 m = modelMatrix * instanceMatrix;",
    "  vec3 nrm = normalize((m * vec4(0.0, 0.0, 1.0, 0.0)).xyz);",
    "  vShade = abs(dot(nrm, normalize(vec3(-0.5, 0.5, 0.8)))) * 0.40 + 0.40;",
    "  gl_Position = projectionMatrix * viewMatrix * m * vec4(p, 1.0); }"
  ].join("\n");

  var FS_PETAL = [
    "precision highp float;",
    "uniform sampler2D uMap; uniform vec2 uMouse; uniform float uRadius, uGlow;",
    "varying vec2 vUv; varying float vShade;",
    "void main(){",
    "  vec4 c = texture2D(uMap, vUv);",
    "  if (c.a < 0.04) discard;",
    "  vec2 dv = uMouse - gl_FragCoord.xy;",
    "  float g = exp(-dot(dv, dv) / (uRadius * uRadius) * 1.7) * uGlow;",
    "  vec3 col = c.rgb * vShade * vec3(1.0, 0.92, 0.94);",
    "  col += col * g * 0.25;",
    "  gl_FragColor = vec4(col, c.a); }"
  ].join("\n");

  /* ---------- everything that needs textures ---------- */
  function init() {
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
    camera.position.set(0, 0, D);

    var dummy = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
    dummy.needsUpdate = true;

    var shared = {
      uMouse: { value: new THREE.Vector2(-9999, -9999) },
      uRadius: { value: 260 },
      uGlow: { value: 0 },
      uReveal: { value: 0 },
      uOrigin: { value: new THREE.Vector2(0, 0) },
      uSweep: { value: 700 }
    };

    function layerMat(map, o) {
      o = o || {};
      return new THREE.ShaderMaterial({
        transparent: true, depthTest: false, depthWrite: false,
        vertexShader: VS_LAYER, fragmentShader: FS_LAYER,
        uniforms: {
          uMap: { value: map }, uDepth: { value: o.depth || dummy },
          uTex: { value: new THREE.Vector2(map.image.width, map.image.height) },
          uBulge: { value: o.bulge || 0 }, uBump: { value: o.bump || 0 },
          uRim: { value: o.rim || 0 }, uWarm: { value: o.warm || 0 },
          uAmb: { value: o.amb || 1 }, uMode: { value: o.mode || 0 }, uOpacity: { value: 1 },
          uMouse: shared.uMouse, uRadius: shared.uRadius, uGlow: shared.uGlow,
          uReveal: shared.uReveal, uOrigin: shared.uOrigin, uSweep: shared.uSweep
        }
      });
    }
    function plane(map, o, sx, sy, order) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, sx || 1, sy || 1), layerMat(map, o));
      m.renderOrder = order; m.frustumCulled = false; scene.add(m); return m;
    }

    var bgMesh = plane(T.bg, { bump: 0 }, 1, 1, 0);
    var personMesh = plane(T.person, { depth: T.personDepth, bulge: 0.42, bump: 2.2, rim: 0.10, mode: 2 }, 80, 130, 1);
    var spiderMesh = plane(T.spider, { depth: T.spiderDepth, bulge: 0.55, bump: 5.0, rim: 0.42, warm: 0.5, amb: 1.12, mode: 1 }, 80, 130, 1.1);
    var fgMesh = plane(T.fg, { bump: 1.4 }, 1, 1, 2);
    spiderMesh.visible = false;

    /* ---------- falling sakura (your flower image) ---------- */
    var PETAL_COUNT = Math.min(window.innerWidth, window.innerHeight) < 600 ? 34 : 64;
    var types = ["b0", "b1", "b2", "b4", "b5"].map(function (k) {
      var im = T[k].image, asp = im.width / im.height;
      return { tex: T[k], geo: new THREE.PlaneGeometry(asp, 1, 7, 7) };
    });
    function rand(a, b) { return a + Math.random() * (b - a); }

    var petals = [], buckets = {};
    for (var n = 0; n < PETAL_COUNT; n++) {
      var depth = Math.random(), z = -7 + depth * 11, ti = (Math.random() * types.length) | 0;
      var near = z > -1.6 ? 1 : 0, key = ti * 2 + near;
      buckets[key] = buckets[key] || [];
      var p = {
        x: rand(-9, 9), y: rand(-6, 6), z: z,
        scale: 0.15 + depth * depth * 0.5 + Math.random() * 0.07,
        rx: rand(0, 6.283), ry: rand(0, 6.283), rz: rand(0, 6.283),
        sx: rand(-0.6, 0.6), sy: rand(-0.8, 0.8), sz: rand(-0.7, 0.7),
        fall: rand(0.12, 0.32) * (0.6 + depth * 0.7),
        drift: rand(0.1, 0.35), phase: rand(0, 6.283), key: key, idx: buckets[key].length
      };
      buckets[key].push(p); petals.push(p);
    }
    var petalMeshes = {};
    Object.keys(buckets).forEach(function (key) {
      var ti = (key / 2) | 0, near = key % 2;
      var mat = new THREE.ShaderMaterial({
        transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: VS_PETAL, fragmentShader: FS_PETAL,
        uniforms: { uMap: { value: types[ti].tex }, uMouse: shared.uMouse, uRadius: shared.uRadius, uGlow: shared.uGlow }
      });
      var im = new THREE.InstancedMesh(types[ti].geo, mat, buckets[key].length);
      im.frustumCulled = false; im.renderOrder = near ? 3 : 0.5;
      scene.add(im); petalMeshes[key] = im;
    });

    var obj = new THREE.Object3D();
    function halfH(z) { return Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * (D - z); }
    function updatePetals(t, dt) {
      for (var i = 0; i < petals.length; i++) {
        var p = petals[i];
        p.y -= p.fall * dt;
        p.x += (p.drift + Math.sin(t * 0.6 + p.phase) * 0.18) * dt;
        p.rx += p.sx * dt; p.ry += p.sy * dt; p.rz += p.sz * dt;
        var h = halfH(p.z), w = h * camera.aspect;
        if (p.y < -h - 1) { p.y = h + 1; p.x = rand(-w, w); }
        if (p.x > w + 1.5) p.x = -w - 1.5;
        obj.position.set(p.x, p.y, p.z);
        obj.rotation.set(p.rx, p.ry, p.rz);
        obj.scale.setScalar(p.scale);
        obj.updateMatrix();
        petalMeshes[p.key].setMatrixAt(p.idx, obj.matrix);
      }
      for (var k in petalMeshes) petalMeshes[k].instanceMatrix.needsUpdate = true;
    }

    /* ---------- layout: every layer is scaled so that, at rest, it lines up with the 2D picture ---------- */
    var base = {}; // remembered positions for the idle float
    function layout() {
      var vh = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * D, vw = vh * camera.aspect;
      var ia = IW / IH, cw, ch;
      if (camera.aspect > ia) { cw = vw * M; ch = cw / ia; } else { ch = vh * M; cw = ch * ia; }
      function place(mesh, z, x0, y0, x1, y1, name) {
        var s = (D - z) / D;
        mesh.scale.set((x1 - x0) / IW * cw * s, (y1 - y0) / IH * ch * s, 1);
        var px = ((x0 + x1) / 2 / IW - 0.5) * cw * s, py = (0.5 - (y0 + y1) / 2 / IH) * ch * s;
        mesh.position.set(px, py, z); base[name] = py;
      }
      place(bgMesh, Z.bg, 0, 0, IW, IH, "bg");
      place(personMesh, Z.person, PERSON.x0, PERSON.y0, PERSON.x1, PERSON.y1, "person");
      // spider-man: same head-top / feet line as the person, centred on the person
      var ph = PERSON.y1 - PERSON.y0, sw = ph * 644 / 994, cx = (PERSON.x0 + PERSON.x1) / 2;
      place(spiderMesh, Z.person, cx - sw / 2, PERSON.y1 - ph * 1.0, cx + sw / 2, PERSON.y1, "spider");
      place(fgMesh, Z.fg, 0, FG_Y0, IW, IH, "fg");
    }

    function resize() {
      var w = section.clientWidth, h = section.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      var pr = renderer.getPixelRatio();
      shared.uRadius.value = Math.max(150, Math.min(w, h) * 0.30) * pr;
      shared.uSweep.value = h * 0.7 * pr;
      layout();
    }
    resize();
    window.addEventListener("resize", resize);

    /* ---------- pointer / touch ---------- */
    var target = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
    var ndc = new THREE.Vector2(), mouseTarget = new THREE.Vector2(-9999, -9999), haveMouse = false;
    var ray = new THREE.Raycaster();
    var glowTarget = 0, spiderTarget = 0, reveal = 0, punch = 0;

    function setPointer(e) {
      var r = section.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      target.x = (x / r.width - 0.5) * 2; target.y = (y / r.height - 0.5) * 2;
      ndc.set(x / r.width * 2 - 1, -(y / r.height) * 2 + 1);
      var pr = renderer.getPixelRatio();
      mouseTarget.set(x * pr, (r.height - y) * pr);
      if (!haveMouse) { shared.uMouse.value.copy(mouseTarget); haveMouse = true; }
    }
    function hit(mesh, mask) {
      ray.setFromCamera(ndc, camera);
      var h = ray.intersectObject(mesh, false)[0];
      if (!h || !h.uv) return false;
      var x = Math.min(mask.w - 1, Math.max(0, Math.floor(h.uv.x * mask.w)));
      var y = Math.min(mask.h - 1, Math.max(0, Math.floor((1 - h.uv.y) * mask.h)));
      return mask.data[(y * mask.w + x) * 4 + 3] > 110;
    }
    function overPerson() {
      scene.updateMatrixWorld();
      if (hit(personMesh, masks.person)) return true;
      return spiderTarget === 1 && hit(spiderMesh, masks.spider);
    }
    function trigger(v) {
      spiderTarget = v;
      shared.uOrigin.value.copy(mouseTarget);
      punch = 1;
      section.classList.add("touched");
    }

    section.addEventListener("pointermove", function (e) {
      setPointer(e); glowTarget = 1;
      var over = overPerson();
      section.style.cursor = over ? "pointer" : "";
      if (e.pointerType === "mouse") {
        if (over && !spiderTarget) trigger(1);
        else if (!over && spiderTarget) trigger(0);
      }
    });
    section.addEventListener("pointerdown", function (e) {
      setPointer(e); glowTarget = 1;
      if (e.pointerType !== "mouse" && overPerson()) trigger(spiderTarget ? 0 : 1);   // tap = toggle
    });
    function release(e) { if (e.pointerType !== "mouse") glowTarget = 0; }
    section.addEventListener("pointerup", release);
    section.addEventListener("pointercancel", release);
    section.addEventListener("pointerleave", function (e) {
      glowTarget = 0; target.x = 0; target.y = 0; section.style.cursor = "";
      if (e.pointerType === "mouse" && spiderTarget) trigger(0);
    });

    /* ---------- loop (pauses when off-screen) ---------- */
    var raf = 0, visible = true, last = performance.now(), shown = false;
    function loop(now) {
      if (!visible) return;
      var dt = Math.min((now - last) / 1000, 0.05); last = now;
      var t = now / 1000;

      cur.x += (target.x - cur.x) * 0.06; cur.y += (target.y - cur.y) * 0.06;
      section.style.setProperty("--px", cur.x.toFixed(4));
      section.style.setProperty("--py", cur.y.toFixed(4));

      // light follows the finger / cursor
      shared.uMouse.value.lerp(mouseTarget, 0.35);
      shared.uGlow.value += (glowTarget - shared.uGlow.value) * Math.min(1, dt * 6);

      // person <-> spider-man
      var d = spiderTarget - reveal;
      reveal += Math.sign(d) * Math.min(Math.abs(d), dt * 1.15);
      shared.uReveal.value = reveal;
      personMesh.visible = reveal < 0.999;
      spiderMesh.visible = reveal > 0.001;
      punch *= Math.exp(-dt * 3.5);

      // real 3D camera parallax + little zoom "punch" on transform
      camera.position.set(cur.x * 0.9, -cur.y * 0.55, D - punch * 0.7);
      camera.lookAt(0, 0, 0);

      // figure turns slightly towards the pointer, gently floats
      var ry = cur.x * 0.30, rx = cur.y * 0.10, bob = reduceMotion ? 0 : Math.sin(t * 1.1) * 0.012;
      personMesh.rotation.set(rx, ry, 0); spiderMesh.rotation.set(rx, ry, 0);
      personMesh.position.y = base.person + bob; spiderMesh.position.y = base.spider + bob;

      updatePetals(t, reduceMotion ? 0 : dt);
      renderer.render(scene, camera);
      if (!shown) { shown = true; section.classList.add("gl-ready"); }
      raf = requestAnimationFrame(loop);
    }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) { last = performance.now(); raf = requestAnimationFrame(loop); }
      }).observe(section);
    }
    raf = requestAnimationFrame(loop);

    // handy for testing: window.__hero.trigger(1)
    window.__hero = { trigger: trigger, glow: function (v) { glowTarget = v; } };
  }
})();
