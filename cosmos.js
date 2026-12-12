/* =====================================================================
   COSMIC CONTACT — GSAP / ScrollTrigger choreography + UI polish
   (the 3D universe itself lives in moon.js)
   - cinematic iris reveal of the universe
   - 3D flip-in title, scroll-driven depth fade-out
   - panels fly in from deep space, pointer spotlight
   - magnetic + launching SEND button
   Form logic is untouched (it lives in the page's own script).
===================================================================== */
(function () {
  'use strict';

  var sec = document.getElementById('contact');
  if (!sec || !sec.classList.contains('cosmos')) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var hasGSAP = !!(window.gsap && window.ScrollTrigger);

  /* ------------------------------------------------------------------
     Split the big title into characters (always, so layout is stable)
  ------------------------------------------------------------------ */
  var chars1 = [], chars2 = [];
  function split(el, bucket) {
    var text = el.textContent;
    el.textContent = '';
    text.split('').forEach(function (ch) {
      var s = document.createElement('span');
      s.className = 'cosmos-ch';
      s.textContent = ch;
      el.appendChild(s);
      bucket.push(s);
    });
  }
  var line1 = sec.querySelector('.cosmos-line-1');
  var line2 = sec.querySelector('.cosmos-line-2');
  if (line1) split(line1, chars1);
  if (line2) split(line2, chars2);

  /* ------------------------------------------------------------------
     Pointer spotlight on the glass panels (works without GSAP)
  ------------------------------------------------------------------ */
  Array.prototype.forEach.call(sec.querySelectorAll('.contact-intro, .contact-form'), function (p) {
    p.addEventListener('pointermove', function (e) {
      var r = p.getBoundingClientRect();
      p.style.setProperty('--sx', (e.clientX - r.left).toFixed(0) + 'px');
      p.style.setProperty('--sy', (e.clientY - r.top).toFixed(0) + 'px');
      p.style.setProperty('--so', '1');
    });
    p.addEventListener('pointerleave', function () { p.style.setProperty('--so', '0'); });
  });

  /* ------------------------------------------------------------------
     SEND button: launch animation after a valid submit (no GSAP needed)
  ------------------------------------------------------------------ */
  var form = document.getElementById('contactForm');
  var sendBtn = sec.querySelector('.send-btn');
  var statusEl = document.getElementById('formStatus');
  if (form && sendBtn && statusEl) {
    // registered after the page's own handler → runs after it has validated
    form.addEventListener('submit', function () {
      if (!statusEl.classList.contains('ok')) return;
      sendBtn.classList.remove('is-launching');
      void sendBtn.offsetWidth;
      sendBtn.classList.add('is-launching');
      setTimeout(function () { sendBtn.classList.remove('is-launching'); }, 1400);
      if (window.__moon && window.__moon.focusByName) { /* little celebration: look at a planet */
        window.__moon.focusByName('CRYO');
        setTimeout(function () { if (window.__moon) window.__moon.reset(); }, 2600);
      }
    });
  }

  if (!hasGSAP || reduce) return;
  gsap.registerPlugin(ScrollTrigger);

  var stage = sec.querySelector('.moon-stage');
  var hero = sec.querySelector('.cosmos-hero');
  var content = sec.querySelector('.contact-content');

  /* ------------------------------------------------------------------
     1. Cinematic iris: the universe opens like an eye as you arrive
  ------------------------------------------------------------------ */
  if (stage) {
    gsap.fromTo(stage,
      { clipPath: 'circle(10% at 50% 50%)' },
      { clipPath: 'circle(100% at 50% 50%)', ease: 'none',
        scrollTrigger: { trigger: sec, start: 'top 96%', end: 'top 8%', scrub: 0.7 } });
  }

  /* ------------------------------------------------------------------
     2. Title: characters flip in from deep space
  ------------------------------------------------------------------ */
  var heroTL = gsap.timeline({
    scrollTrigger: { trigger: sec, start: 'top 62%', toggleActions: 'play none none reverse' }
  });
  heroTL
    .from(sec.querySelector('.cosmos-hero .label'), { y: 20, opacity: 0, duration: 0.9, ease: 'power3.out' }, 0)
    .from(chars1, {
      rotateX: -100, y: 120, z: -260, opacity: 0, transformPerspective: 900, transformOrigin: '50% 100% -60px',
      duration: 1.6, stagger: 0.07, ease: 'expo.out'
    }, 0.1)
    .from(chars2, {
      rotateX: 100, y: -120, z: -260, opacity: 0, scale: 0.6, transformPerspective: 900, transformOrigin: '50% 0% -60px',
      duration: 1.7, stagger: 0.1, ease: 'expo.out'
    }, 0.35)
    .from(sec.querySelector('.cosmos-scroll'), { opacity: 0, y: 16, duration: 1, ease: 'power3.out' }, 1.2);

  /* depth fade-out of the title as you scroll into the panels */
  if (hero && line1 && line2) {
    var out = gsap.timeline({
      scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom 30%', scrub: 0.8 }
    });
    out.to(line1, { y: -140, scale: 1.25, opacity: 0, ease: 'none', transformOrigin: '50% 100%' }, 0)
       .to(line2, { y: 140, scale: 1.25, opacity: 0, ease: 'none', transformOrigin: '50% 0%' }, 0)
       .to(hero.querySelector('.cosmos-scroll'), { opacity: 0, y: 30, ease: 'none' }, 0)
       .to(hero.querySelector('.label'), { opacity: 0, y: -30, ease: 'none' }, 0);
  }

  /* ------------------------------------------------------------------
     3. Panels fly in from deep space
  ------------------------------------------------------------------ */
  if (content) {
    gsap.fromTo(content,
      { rotateX: 16, y: 140, z: -300, scale: 0.9, opacity: 0, transformPerspective: 1400, transformOrigin: '50% 0%' },
      { rotateX: 0, y: 0, z: 0, scale: 1, opacity: 1, ease: 'none',
        scrollTrigger: { trigger: content, start: 'top 98%', end: 'top 55%', scrub: 0.8 } });
  }

  var socials = gsap.utils.toArray('.cosmos-social');
  if (socials.length) {
    gsap.from(socials, {
      y: 30, scale: 0.6, opacity: 0, rotateX: -50, transformPerspective: 600,
      duration: 1, stagger: 0.12, ease: 'back.out(1.6)',
      scrollTrigger: { trigger: '.cosmos-socials', start: 'top 92%', toggleActions: 'play none none reverse' }
    });
  }

  /* ------------------------------------------------------------------
     4. Magnetic SEND button
  ------------------------------------------------------------------ */
  if (sendBtn && hasHover) {
    var qx = gsap.quickTo(sendBtn, 'x', { duration: 0.5, ease: 'power3' });
    var qy = gsap.quickTo(sendBtn, 'y', { duration: 0.5, ease: 'power3' });
    sendBtn.parentElement.addEventListener('pointermove', function (e) {
      var r = sendBtn.getBoundingClientRect();
      var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      var d = Math.hypot(dx, dy);
      if (d < 140) { qx(dx * 0.22); qy(dy * 0.3); } else { qx(0); qy(0); }
    });
    sendBtn.parentElement.addEventListener('pointerleave', function () { qx(0); qy(0); });
  }

  window.addEventListener('load', function () { ScrollTrigger.refresh(); });
})();
