/* =====================================================================
   NAQEEB — LENIS SMOOTH SCROLL & GSAP SCROLLTRIGGER MOTION ENGINE
===================================================================== */
(function () {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReducedMotion || typeof Lenis === 'undefined' || typeof gsap === 'undefined') {
    return;
  }

  gsap.registerPlugin(ScrollTrigger);

  // 1. Initialize Lenis Smooth Scroll
  const lenis = new Lenis({
    duration: 1.25,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
    wheelMultiplier: 0.95,
    touchMultiplier: 1.5,
  });

  // Sync Lenis with GSAP ScrollTrigger & GSAP Ticker
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => {
    lenis.raf(time * 1000);
  });
  gsap.ticker.lagSmoothing(0);

  window.__lenis = lenis;
  window.__refreshScroll = () => ScrollTrigger.refresh();

  // 2. Smooth Anchor Scrolling & Navbar Scroll Polish
  const navbar = document.querySelector('.navbar');
  const navLinks = document.querySelectorAll('.nav-links a[href^="#"]');

  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const targetId = anchor.getAttribute('href');
      if (!targetId || targetId === '#') return;
      const targetEl = document.querySelector(targetId);
      if (!targetEl) return;

      e.preventDefault();
      lenis.scrollTo(targetEl, {
        offset: targetId === '#hero' ? 0 : -40,
        duration: 1.4,
        easing: (t) => 1 - Math.pow(1 - t, 4),
      });
    });
  });

  if (navbar) {
    ScrollTrigger.create({
      start: 60,
      onUpdate: (self) => {
        if (self.scroll() > 60) {
          gsap.to(navbar, {
            paddingTop: window.innerWidth <= 768 ? 14 : 18,
            duration: 0.4,
            ease: 'power2.out',
            overwrite: 'auto',
          });
        } else {
          gsap.to(navbar, {
            paddingTop: window.innerWidth <= 768 ? 18 : 28,
            duration: 0.4,
            ease: 'power2.out',
            overwrite: 'auto',
          });
        }
      },
    });
  }

  // Active nav link highlight based on scroll position
  const sections = document.querySelectorAll('section[id]');
  sections.forEach((sec) => {
    ScrollTrigger.create({
      trigger: sec,
      start: 'top 45%',
      end: 'bottom 45%',
      onToggle: (self) => {
        if (!self.isActive) return;
        const id = '#' + sec.id;
        navLinks.forEach((link) => {
          const match = link.getAttribute('href') === id;
          link.classList.toggle('active', match);
          if (match) link.setAttribute('aria-current', 'page');
          else link.removeAttribute('aria-current');
        });
      },
    });
  });

  // 3. Hero Section — Seamless Scroll Parallax & Cinematic Fade-Out
  const hero = document.getElementById('hero');
  if (hero) {
    const heroTitle = hero.querySelector('.hero-backdrop-title');
    const heroBottom = hero.querySelector('.hero-bottom');
    const heroCanvas = hero.querySelector('.hero-canvas');
    const heroBg = hero.querySelector('.hero-background');

    const heroTl = gsap.timeline({
      scrollTrigger: {
        trigger: hero,
        start: 'top top',
        end: 'bottom top',
        scrub: 0.8,
      },
    });

    if (heroTitle) {
      heroTl.to(heroTitle, { y: 140, opacity: 0, scale: 0.96, ease: 'none' }, 0);
    }
    if (heroCanvas) {
      heroTl.to(heroCanvas, { y: 90, opacity: 0.15, ease: 'none' }, 0);
    }
    if (heroBg) {
      heroTl.to(heroBg, { y: 110, scale: 1.1, ease: 'none' }, 0);
    }
    if (heroBottom) {
      heroTl.to(heroBottom, { y: -35, opacity: 0, ease: 'none' }, 0);
    }
  }

  // 4. Global & Section Background Subtle Parallax
  const globalBg = document.querySelector('.page-bg');
  if (globalBg) {
    gsap.fromTo(
      globalBg,
      { yPercent: -2, scale: 1.07 },
      {
        yPercent: 4,
        scale: 1.03,
        ease: 'none',
        scrollTrigger: {
          trigger: document.body,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 1.2,
        },
      }
    );
  }

  const aboutBg = document.querySelector('#about .about-bg');
  if (aboutBg) {
    gsap.fromTo(
      aboutBg,
      { yPercent: -6, scale: 1.1 },
      {
        yPercent: 6,
        scale: 1.04,
        ease: 'none',
        scrollTrigger: {
          trigger: '#about',
          start: 'top bottom',
          end: 'bottom top',
          scrub: 1,
        },
      }
    );
  }

  // 5. Section Headers & Labels — Progressive Slide-Up + Fade
  gsap.utils.toArray('.page-main').forEach((section) => {
    const label = section.querySelector('.label');
    const heading = section.querySelector('.heading');
    const bottomBar = section.querySelector('.page-bottom');

    if (label) {
      const line = label.querySelector('span');
      gsap.from(label, {
        y: 24,
        opacity: 0,
        duration: 0.85,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: label,
          start: 'top 88%',
          toggleActions: 'play none none reverse',
        },
      });
      if (line) {
        gsap.from(line, {
          scaleX: 0,
          transformOrigin: 'left center',
          duration: 0.9,
          delay: 0.15,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: label,
            start: 'top 88%',
            toggleActions: 'play none none reverse',
          },
        });
      }
    }

    if (heading) {
      gsap.from(heading, {
        y: 38,
        opacity: 0,
        duration: 1.05,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: heading,
          start: 'top 86%',
          toggleActions: 'play none none reverse',
        },
      });
    }

    if (bottomBar) {
      gsap.from(bottomBar, {
        y: 18,
        opacity: 0,
        duration: 0.8,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: bottomBar,
          start: 'top 95%',
          toggleActions: 'play none none reverse',
        },
      });
    }
  });

  // 6. About Section — Staggered Typography, Tags & Portrait Parallax
  const aboutSection = document.getElementById('about');
  if (aboutSection) {
    const leftItems = aboutSection.querySelectorAll('.wahyu-greeting, .wahyu-name, .wahyu-left .btn');
    if (leftItems.length) {
      gsap.from(leftItems, {
        y: 34,
        opacity: 0,
        duration: 0.95,
        stagger: 0.12,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: '.wahyu-left',
          start: 'top 84%',
          toggleActions: 'play none none reverse',
        },
      });
    }

    const rightItems = aboutSection.querySelectorAll('.wahyu-bio, .wahyu-right .btn');
    if (rightItems.length) {
      gsap.from(rightItems, {
        y: 34,
        opacity: 0,
        duration: 0.95,
        stagger: 0.14,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: '.wahyu-right',
          start: 'top 84%',
          toggleActions: 'play none none reverse',
        },
      });
    }

    const tags = aboutSection.querySelectorAll('.wahyu-tag');
    if (tags.length) {
      gsap.from(tags, {
        y: 20,
        opacity: 0,
        scale: 0.94,
        duration: 0.7,
        stagger: 0.08,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: '.wahyu-tags',
          start: 'top 88%',
          toggleActions: 'play none none reverse',
        },
      });
    }

    const portraitStage = aboutSection.querySelector('.wahyu-portrait-stage');
    if (portraitStage) {
      gsap.from(portraitStage, {
        y: 50,
        opacity: 0,
        scale: 0.96,
        duration: 1.15,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: portraitStage,
          start: 'top 86%',
          toggleActions: 'play none none reverse',
        },
      });

      const portraitImgs = portraitStage.querySelectorAll('img');
      gsap.fromTo(
        portraitImgs,
        { yPercent: -4, scale: 1.08 },
        {
          yPercent: 4,
          scale: 1.08,
          ease: 'none',
          scrollTrigger: {
            trigger: portraitStage,
            start: 'top bottom',
            end: 'bottom top',
            scrub: 0.9,
          },
        }
      );
    }
  }

  // 7. Portfolio Section — Filter Chips & Staggered Project Cards
  const filtersEl = document.getElementById('filters');
  if (filtersEl) {
    gsap.from(filtersEl.children, {
      y: 20,
      opacity: 0,
      duration: 0.7,
      stagger: 0.07,
      ease: 'power3.out',
      scrollTrigger: {
        trigger: filtersEl,
        start: 'top 88%',
        toggleActions: 'play none none reverse',
      },
    });
  }

  const cards = gsap.utils.toArray('#grid .card');
  if (cards.length) {
    gsap.from(cards, {
      y: 46,
      opacity: 0,
      duration: 0.9,
      stagger: 0.12,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
      scrollTrigger: {
        trigger: '#grid',
        start: 'top 85%',
        toggleActions: 'play none none reverse',
      },
    });
  }

  // 8. Contact Section — Staggered Intro, Info Cards & Form Fields
  const contactContent = document.querySelector('.contact-content');
  if (contactContent) {
    const contactLeft = contactContent.querySelectorAll('.contact-intro h3, .contact-intro > p, .contact-item');
    if (contactLeft.length) {
      gsap.from(contactLeft, {
        y: 32,
        opacity: 0,
        duration: 0.9,
        stagger: 0.11,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: '.contact-intro',
          start: 'top 84%',
          toggleActions: 'play none none reverse',
        },
      });
    }

    const contactForm = contactContent.querySelector('.contact-form');
    if (contactForm) {
      gsap.from(contactForm, {
        y: 40,
        opacity: 0,
        duration: 1,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: contactForm,
          start: 'top 85%',
          toggleActions: 'play none none reverse',
        },
      });

      const formFields = contactForm.querySelectorAll('.field, .form-actions');
      gsap.from(formFields, {
        y: 22,
        opacity: 0,
        duration: 0.75,
        stagger: 0.09,
        delay: 0.15,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: contactForm,
          start: 'top 85%',
          toggleActions: 'play none none reverse',
        },
      });
    }
  }

  // 9. Portfolio Horizontal Scrolling Image Gallery (Left-to-Right & Right-to-Left + Scroll Parallax)
  function initHorizontalGallery() {
    const gallerySection = document.getElementById('portfolio');
    const rowRightToLeft = document.getElementById('galleryRowRTL');
    const rowLeftToRight = document.getElementById('galleryRowLTR');
    const progressFill = document.getElementById('galleryProgressFill');

    if (!gallerySection || (!rowRightToLeft && !rowLeftToRight)) return;

    // Kill any previous horizontal gallery ScrollTriggers before rebuilding
    ScrollTrigger.getAll().forEach((st) => {
      if (st.vars && st.vars.id && String(st.vars.id).startsWith('hGallery')) {
        st.kill();
      }
    });

    const isMobileView = window.innerWidth <= 768;

    // Row 1: Moves Right-to-Left as vertical scroll progresses
    if (rowRightToLeft) {
      const visibleSlidesA = Array.from(rowRightToLeft.querySelectorAll('.h-slide:not([hidden])'));
      const totalWidthA = visibleSlidesA.reduce((acc, el) => acc + el.getBoundingClientRect().width + (isMobileView ? 16 : 22), 0);
      const viewWidthA = rowRightToLeft.parentElement ? rowRightToLeft.parentElement.clientWidth : window.innerWidth;
      const travelA = Math.max(180, totalWidthA - viewWidthA * 0.72);

      gsap.fromTo(
        rowRightToLeft,
        { x: isMobileView ? 24 : 60 },
        {
          x: -travelA,
          ease: 'none',
          scrollTrigger: {
            id: 'hGalleryRTL',
            trigger: gallerySection,
            start: 'top bottom',
            end: 'bottom top',
            scrub: 0.9,
            onUpdate: (self) => {
              if (progressFill) {
                const p = Math.max(0.12, Math.min(1, self.progress));
                gsap.set(progressFill, { scaleX: p });
              }
            },
          },
        }
      );
    }

    // Row 2: Moves Left-to-Right in counter-direction for layered cinematic depth
    if (rowLeftToRight) {
      const visibleSlidesB = Array.from(rowLeftToRight.querySelectorAll('.h-slide:not([hidden])'));
      const totalWidthB = visibleSlidesB.reduce((acc, el) => acc + el.getBoundingClientRect().width + (isMobileView ? 16 : 22), 0);
      const viewWidthB = rowLeftToRight.parentElement ? rowLeftToRight.parentElement.clientWidth : window.innerWidth;
      const travelB = Math.max(160, Math.min(totalWidthB * 0.65, viewWidthB * 0.65));

      gsap.fromTo(
        rowLeftToRight,
        { x: -travelB },
        {
          x: isMobileView ? 28 : 75,
          ease: 'none',
          scrollTrigger: {
            id: 'hGalleryLTR',
            trigger: gallerySection,
            start: 'top bottom',
            end: 'bottom top',
            scrub: 1.1,
          },
        }
      );
    }

    // Subtle internal image parallax & scale entrance per horizontal card
    const slides = gsap.utils.toArray('#portfolio .h-slide:not([hidden])');
    slides.forEach((slide, idx) => {
      const parallaxImg = slide.querySelector('.h-slide-parallax');
      if (parallaxImg) {
        const dir = idx % 2 === 0 ? 1 : -1;
        gsap.fromTo(
          parallaxImg,
          { xPercent: -5 * dir, scale: 1.06 },
          {
            xPercent: 5 * dir,
            scale: 1.06,
            ease: 'none',
            scrollTrigger: {
              id: 'hGalleryImg_' + idx,
              trigger: gallerySection,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.85,
            },
          }
        );
      }
    });
  }

  window.__initHorizontalGallery = initHorizontalGallery;
  window.__refreshScroll = () => {
    initHorizontalGallery();
    ScrollTrigger.refresh();
  };

  initHorizontalGallery();

})();
