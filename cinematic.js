/* =====================================================================
   NAQEEB — CINEMATIC SCROLL LAYER
   Runs after smooth-scroll.js (reuses its Lenis + GSAP ScrollTrigger).
   Normal scrolling only: no pinning, no scroll hijacking.
   1 Word-by-word blur reveal   2 Depth parallax + particles
   3 Scroll zoom                4 3D scene entrance/exit
   5 Scene-change veil + letterbox between sections
===================================================================== */
(function () {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (typeof gsap === 'undefined' || typeof ScrollTrigger === 'undefined') return;
  gsap.registerPlugin(ScrollTrigger);

  var mobile = window.innerWidth <= 768;
  var clamp = gsap.utils.clamp;

  /* ---------- 1. STAGGERED WORD REVEAL (blur -> sharp) ---------- */
  function splitWords(el) {
    var words = [];
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    Array.prototype.slice.call(el.childNodes).forEach(function (n) {
      if (n.nodeType === 3) {
        var frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(function (p) {
          if (!p) return;
          if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(' ')); return; }
          var s = document.createElement('span');
          s.className = 'cine-w'; s.setAttribute('aria-hidden', 'true'); s.textContent = p;
          frag.appendChild(s); words.push(s);
        });
        el.replaceChild(frag, n);
      } else if (n.nodeType === 1 && n.tagName !== 'BR') {
        n.classList.add('cine-w'); n.setAttribute('aria-hidden', 'true'); words.push(n);
      }
    });
    return words;
  }

  function revealWords(selector, blur) {
    gsap.utils.toArray(selector).forEach(function (el) {
      if (el.dataset.cine) return;
      el.dataset.cine = '1';
      var w = splitWords(el);
      if (!w.length) return;
      gsap.set(w, {
        opacity: 0, yPercent: blur ? 80 : 40, rotateX: blur ? -40 : 0,
        transformPerspective: 800, transformOrigin: '50% 100%',
        filter: blur ? 'blur(12px)' : 'none'
      });
      ScrollTrigger.create({
        trigger: el, start: 'top 90%', once: true,
        onEnter: function () {
          gsap.to(w, {
            opacity: 1, yPercent: 0, rotateX: 0, filter: blur ? 'blur(0px)' : 'none',
            duration: blur ? 1.15 : 0.9, ease: 'power3.out',
            stagger: { amount: Math.min(blur ? 1.0 : 1.2, w.length * (blur ? 0.12 : 0.03)) },
            onComplete: function () { gsap.set(w, { clearProps: 'filter,transform,opacity' }); }
          });
        }
      });
    });
  }
  revealWords('.heading h2, .wahyu-greeting, .wahyu-name, .contact-intro h3', true);
  revealWords('.wahyu-bio, .contact-intro > p', false);

  /* ---------- 2. DEPTH PARALLAX: floating particles in 3 layers ---------- */
  var wrap = document.createElement('div');
  wrap.className = 'cine-particles'; wrap.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(wrap, document.body.firstChild);
  var layers = [{ speed: 0.05, size: [2, 3], op: 0.35 }, { speed: 0.13, size: [3, 4], op: 0.55 }, { speed: 0.26, size: [4, 6], op: 0.8 }];
  var count = mobile ? 15 : 30, VH = window.innerHeight, parts = [];
  for (var i = 0; i < count; i++) {
    var L = layers[i % 3], sz = gsap.utils.random(L.size[0], L.size[1]);
    var o = document.createElement('div'), d = document.createElement('i');
    o.className = 'cine-p'; d.style.width = d.style.height = sz + 'px';
    d.style.setProperty('--dur', gsap.utils.random(7, 13).toFixed(1) + 's');
    d.style.setProperty('--del', '-' + gsap.utils.random(0, 8).toFixed(1) + 's');
    o.appendChild(d); wrap.appendChild(o);
    gsap.set(o, { x: gsap.utils.random(0, 100) * window.innerWidth / 100 });
    parts.push({ y: gsap.quickSetter(o, 'y', 'px'), a: gsap.quickSetter(o, 'opacity'),
      base: Math.random() * (VH + 160), speed: L.speed, op: L.op });
  }
  function moveParticles(sy) {
    var span = VH + 160;
    for (var k = 0; k < parts.length; k++) {
      var p = parts[k], y = (((p.base - sy * p.speed * 3) % span) + span) % span - 80;
      p.y(y);
      p.a(p.op * clamp(0, 1, Math.min(y + 80, VH - y + 80) / 140));
    }
  }

  /* ---------- 5. SCENE-CHANGE VEIL + LETTERBOX ---------- */
  var veil = document.createElement('div'); veil.className = 'cine-veil'; veil.setAttribute('aria-hidden', 'true');
  var barT = document.createElement('div'); barT.className = 'cine-bar t';
  var barB = document.createElement('div'); barB.className = 'cine-bar b';
  document.body.appendChild(veil); document.body.appendChild(barT); document.body.appendChild(barB);
  var setVeil = gsap.quickSetter(veil, 'opacity'),
      setT = gsap.quickSetter(barT, 'scaleY'), setB = gsap.quickSetter(barB, 'scaleY');
  var bounds = [];
  function measure() {
    VH = window.innerHeight;
    var sy = window.pageYOffset;
    bounds = gsap.utils.toArray('section.page-main').map(function (s) { return s.getBoundingClientRect().top + sy; });
  }
  function scene(sy) {
    var mid = sy + VH * 0.5, best = 1;
    for (var i = 0; i < bounds.length; i++) best = Math.min(best, Math.abs(mid - bounds[i]) / (VH * 0.55));
    var t = clamp(0, 1, 1 - best); t = t * t * (3 - 2 * t);   // smoothstep
    setVeil(t * 0.85); setT(t * 0.75); setB(t * 0.75);
  }
  measure();
  ScrollTrigger.create({
    start: 0, end: 'max',
    onUpdate: function (self) { var sy = self.scroll(); moveParticles(sy); scene(sy); }
  });
  ScrollTrigger.addEventListener('refresh', function () { measure(); });
  moveParticles(window.pageYOffset); scene(window.pageYOffset);

  /* ---------- 4. 3D SCENE ENTRANCE / EXIT per section (about, portfolio) ---------- */
  var rx = mobile ? 4 : 8;
  ['#about', '#portfolio'].forEach(function (id) {
    var sec = document.querySelector(id), c = sec && sec.querySelector(':scope > .container');
    if (!c) return;
    var tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: sec, start: 'top bottom', end: 'bottom top', scrub: 0.8 }
    });
    tl.fromTo(c, { opacity: 0.1, scale: 0.94, y: 70, rotateX: rx, transformPerspective: 1400, transformOrigin: '50% 0%' },
                 { opacity: 1, scale: 1, y: 0, rotateX: 0, duration: 0.28 })
      .to(c, { duration: 0.46 })
      .fromTo(c, { opacity: 1, scale: 1, y: 0, rotateX: 0 },
                 { opacity: 0.25, scale: 0.96, y: -50, rotateX: -rx * 0.5, duration: 0.26, transformOrigin: '50% 100%' },
              '>');
  });

  /* ---------- 2b. COLUMN PARALLAX in About (different speeds) ---------- */
  if (!mobile) {
    [['.wahyu-left', 5, -5], ['.wahyu-right', 9, -9]].forEach(function (a) {
      var el = document.querySelector('#about ' + a[0]);
      if (el) gsap.fromTo(el, { yPercent: a[1] }, { yPercent: a[2], ease: 'none',
        scrollTrigger: { trigger: '#about', start: 'top bottom', end: 'bottom top', scrub: 1 } });
    });
  }

  /* ---------- 3. SCROLL ZOOM (images grow in, settle, drift out) ---------- */
  function zoom(el, from, to, trig) {
    gsap.timeline({ defaults: { ease: 'none' },
      scrollTrigger: { trigger: trig || el, start: 'top bottom', end: 'bottom top', scrub: 1 } })
      .fromTo(el, { '--zoom': from }, { '--zoom': 1, duration: 0.5 })
      .to(el, { '--zoom': to, duration: 0.5 });
  }
  gsap.utils.toArray('#portfolio .h-slide').forEach(function (s) { zoom(s, 1.22, 1.08); });
  var stage = document.querySelector('#about .wahyu-portrait-stage');
  if (stage) zoom(stage, 1.12, 0.96);

  /* ---------- keep things in sync after filter/resize ---------- */
  var rt; window.addEventListener('resize', function () {
    clearTimeout(rt); rt = setTimeout(function () { mobile = window.innerWidth <= 768; measure(); ScrollTrigger.refresh(); }, 220);
  });
})();
