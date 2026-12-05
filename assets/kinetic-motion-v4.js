/* SG Kinetic Motion v4 — progressive enhancement for the portfolio homepage. */
(() => {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  // Scroll reveals: content remains visible if IntersectionObserver is unavailable.
  const revealTargets = document.querySelectorAll(
    '.hero-copy, .portrait-area, .credits, .block, .work, .svc, .contact'
  );
  if (!reduce && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries, io) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('sg-k4-visible');
        io.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -5% 0px' });

    revealTargets.forEach((element, index) => {
      element.classList.add('sg-k4-reveal');
      if (element.matches('.work,.svc')) {
        element.classList.add('sg-k4-delay-' + ((index % 3) + 1));
      }
      observer.observe(element);
    });
  }

  // Add a subtle pointer-following light on desktop only.
  if (finePointer && !reduce) {
    const glow = document.createElement('div');
    glow.className = 'sg-kinetic-atmosphere';
    glow.setAttribute('aria-hidden', 'true');
    document.body.appendChild(glow);
    let queued = false;
    window.addEventListener('pointermove', (event) => {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--sg-pointer-x', event.clientX + 'px');
        document.documentElement.style.setProperty('--sg-pointer-y', event.clientY + 'px');
        document.body.classList.add('sg-pointer-active');
        queued = false;
      });
    }, { passive: true });
    window.addEventListener('pointerleave', () => document.body.classList.remove('sg-pointer-active'));
  }

  // Keep motion lightweight: no canvas, no external animation library, no layout polling.
})();
