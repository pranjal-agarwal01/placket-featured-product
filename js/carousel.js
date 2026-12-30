/*
 * Carousel ("You may also like")
 * ------------------------------
 * The row is a native horizontal scroller with CSS scroll-snap, so swiping,
 * trackpads and keyboard focus work without any script. JavaScript adds the
 * previous / next buttons, disables them at either end, draws the progress
 * line, and hides all of it when every card already fits on screen.
 */
(function () {
  'use strict';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function initCarousel(root) {
    const track = root.querySelector('[data-carousel-track]');
    const previous = root.querySelector('[data-carousel-prev]');
    const next = root.querySelector('[data-carousel-next]');
    const progress = root.querySelector('[data-carousel-progress]');
    if (!track || !previous || !next) return;

    /** Distance from one card to the next, including the gap between them. */
    function stepSize() {
      const [first, second] = track.children;
      return second ? second.offsetLeft - first.offsetLeft : track.clientWidth;
    }

    function update() {
      const maxScroll = track.scrollWidth - track.clientWidth;
      const position = Math.min(Math.max(track.scrollLeft, 0), maxScroll);

      root.toggleAttribute('data-scrollable', maxScroll > 1);

      const atStart = position <= 1;
      const atEnd = position >= maxScroll - 1;
      // A disabled button drops keyboard focus, so hand it to its neighbour first
      if (atStart && document.activeElement === previous) next.focus();
      if (atEnd && document.activeElement === next) previous.focus();
      previous.disabled = atStart;
      next.disabled = atEnd;

      if (progress && track.scrollWidth > 0) {
        progress.style.setProperty('--progress-size', `${(track.clientWidth / track.scrollWidth) * 100}%`);
        progress.style.setProperty('--progress-offset', `${(position / track.scrollWidth) * 100}%`);
      }
    }

    // The card we are scrolling towards. Remembering it means quick repeated
    // clicks each move one more card, instead of restarting from wherever the
    // smooth scroll happens to be at that moment.
    let targetIndex = null;
    let settleTimer = 0;

    function scrollByCards(direction) {
      const step = stepSize();
      const maxScroll = track.scrollWidth - track.clientWidth;
      const lastIndex = Math.ceil(maxScroll / step);
      const fromIndex = targetIndex === null ? Math.round(track.scrollLeft / step) : targetIndex;

      targetIndex = Math.min(Math.max(fromIndex + direction, 0), lastIndex);
      track.scrollTo({
        left: Math.min(targetIndex * step, maxScroll),
        behavior: reducedMotion.matches ? 'auto' : 'smooth',
      });
    }

    previous.addEventListener('click', () => scrollByCards(-1));
    next.addEventListener('click', () => scrollByCards(1));

    // Scroll events fire many times per frame: redraw at most once per frame
    let frame = 0;
    track.addEventListener(
      'scroll',
      () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(update);

        // Once scrolling has stopped (button, swipe or trackpad), forget the target
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => {
          targetIndex = null;
        }, 150);
      },
      { passive: true }
    );

    // Recalculate when the layout changes (window resize, rotation, late fonts)
    if ('ResizeObserver' in window) new ResizeObserver(update).observe(track);
    else window.addEventListener('resize', update);

    update();
  }

  document.querySelectorAll('[data-carousel]').forEach(initCarousel);
})();
