/**
 * Birthday Scrapbook - Interactive Flipbook
 *
 * Uses StPageFlip (page-flip) to present the original PDF pages
 * as a realistic page-turning book.
 *
 * HOW TO CUSTOMIZE:
 * - Pages: replace images in /pages (keep names in order) or edit PAGES below.
 * - Music: replace /assests/music.mpeg with your own audio file.
 * - Cover: page-01.jpg is used as the closed-book cover (first entry in PAGES).
 */

(() => {
  'use strict';

  // ------------------------------------------------------------
  // CONFIGURATION
  // ------------------------------------------------------------
  // All pages from the original Happybd (2).pdf, in order.
  // Page 1 is the front cover (shown on the closed book AND as the first book page).
  // Page 6 is the final page of the scrapbook (last page).
  const PAGES = [
    { src: 'pages/page-01.jpg', alt: 'Scrapbook cover', label: 'Cover' },
    { src: 'pages/page-02.jpg', alt: 'Scrapbook page 1', label: 'Page 1' },
    { src: 'pages/page-03.jpg', alt: 'Scrapbook page 2', label: 'Page 2' },
    { src: 'pages/page-04.jpg', alt: 'Scrapbook page 3', label: 'Page 3' },
    { src: 'pages/page-05.jpg', alt: 'Scrapbook page 4', label: 'Page 4' },
    { src: 'pages/page-06.jpg', alt: 'Scrapbook page 5', label: 'Page 5' }
  ];

  // Original PDF page aspect ratio (419.25 x 595.5 points)
  const PAGE_ASPECT = 419.25 / 595.5; // width / height (~0.704)

  // ------------------------------------------------------------
  // DOM
  // ------------------------------------------------------------
  const app = document.getElementById('app');
  const closedStage = document.getElementById('closedStage');
  const openStage = document.getElementById('openStage');
  const closedBook = document.getElementById('closedBook');
  const bookViewport = document.getElementById('bookViewport');
  const flipBookEl = document.getElementById('flipBook');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const pageIndicatorText = document.getElementById('pageIndicatorText');
  const closePrompt = document.getElementById('closePrompt');
  const closeBookBtn = document.getElementById('closeBookBtn');
  const musicBtn = document.getElementById('musicBtn');
  const musicLabel = document.getElementById('musicLabel');
  const bgMusic = document.getElementById('bgMusic');

  // ------------------------------------------------------------
  // STATE
  // ------------------------------------------------------------
  let pageFlip = null;
  let isOpen = false;
  let isAnimating = false;
  let currentPageIndex = 0;
  let totalPages = PAGES.length;
  let hasOpenedOnce = false;

  // ------------------------------------------------------------
  // UTILITIES
  // ------------------------------------------------------------
  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function isMobileLayout() {
    return window.innerWidth <= 900;
  }

  function getBookSize() {
    // Calculate the largest page size that fits the viewport while preserving aspect ratio.
    const viewportW = bookViewport.clientWidth;
    const viewportH = bookViewport.clientHeight;

    // On mobile/narrow screens show a single page; on desktop show a spread.
    const single = isMobileLayout();

    // Leave a little breathing room
    const padW = single ? 12 : 24;
    const padH = 12;
    const availW = Math.max(240, viewportW - padW);
    const availH = Math.max(300, viewportH - padH);

    let pageH = availH;
    let pageW = pageH * PAGE_ASPECT;

    const maxPageW = single ? availW : availW / 2;
    if (pageW > maxPageW) {
      pageW = maxPageW;
      pageH = pageW / PAGE_ASPECT;
    }

    // Floor to avoid subpixel blur
    pageW = Math.floor(pageW);
    pageH = Math.floor(pageH);

    return { width: pageW, height: pageH, single };
  }

  function setPageIndicator(index) {
    const page = PAGES[index];
    const label = page ? page.label : '';
    // Show "Page X of Y" for inner pages, "Cover" for first, "Last page" hint for end.
    if (index === 0) {
      pageIndicatorText.textContent = 'Cover';
    } else if (index === totalPages - 1) {
      pageIndicatorText.textContent = `Last page · ${index} of ${totalPages - 1}`;
    } else {
      pageIndicatorText.textContent = `${label} · ${index} of ${totalPages - 1}`;
    }
  }

  function updateNav() {
    prevBtn.disabled = currentPageIndex <= 0;
    nextBtn.disabled = currentPageIndex >= totalPages - 1;
    setPageIndicator(currentPageIndex);

    // Show close prompt on the last page
    const onLastPage = currentPageIndex >= totalPages - 1;
    closePrompt.classList.toggle('is-visible', onLastPage && isOpen);
    closePrompt.setAttribute('aria-hidden', onLastPage && isOpen ? 'false' : 'true');
  }

  function showOpenStage() {
    app.classList.add('is-open');
    document.body.classList.add('book-open');
    closedStage.setAttribute('aria-hidden', 'true');
    openStage.setAttribute('aria-hidden', 'false');
  }

  function showClosedStage() {
    app.classList.remove('is-open');
    document.body.classList.remove('book-open');
    closedStage.setAttribute('aria-hidden', 'false');
    openStage.setAttribute('aria-hidden', 'true');
    closePrompt.classList.remove('is-visible');
    closePrompt.setAttribute('aria-hidden', 'true');
  }

  // ------------------------------------------------------------
  // BUILD PAGES
  // ------------------------------------------------------------
  function buildPages() {
    flipBookEl.innerHTML = '';

    PAGES.forEach((page, index) => {
      // Page wrapper (StPageFlip reads elements with class 'page' or direct children)
      const pageEl = document.createElement('div');
      pageEl.className = 'page';
      // Mark cover as hard for a sturdier feel
      if (index === 0) {
        pageEl.setAttribute('data-density', 'hard');
      } else {
        pageEl.setAttribute('data-density', 'soft');
      }

      const content = document.createElement('div');
      content.className = 'page-content';

      const img = document.createElement('img');
      img.className = 'page-image';
      img.src = page.src;
      img.alt = page.alt;
      img.draggable = false;
      img.loading = index < 2 ? 'eager' : 'lazy';
      img.decoding = 'async';
      // Preserve aspect ratio; object-fit: contain is handled in CSS.
      // Intrinsic size matches the rendered page images.
      img.setAttribute('width', '839');
      img.setAttribute('height', '1191');

      content.appendChild(img);
      pageEl.appendChild(content);
      flipBookEl.appendChild(pageEl);
    });
  }

  // ------------------------------------------------------------
  // INIT PAGE FLIP
  // ------------------------------------------------------------
  function initPageFlip() {
    const size = getBookSize();
    const mobile = size.single;

    // Destroy existing instance if any (for resize/rebuild)
    if (pageFlip) {
      try {
        pageFlip.destroy();
      } catch (e) {
        // ignore
      }
      pageFlip = null;
      // Rebuild DOM because destroy() manipulates it
      buildPages();
    }

    // eslint-disable-next-line no-undef
    pageFlip = new St.PageFlip(flipBookEl, {
      width: size.width,
      height: size.height,
      size: 'fixed',
      minWidth: 240,
      maxWidth: 1600,
      minHeight: 320,
      maxHeight: 2200,

      // Show the first page as a cover (single page centered)
      showCover: true,
      // On mobile we handle scrolling/gestures ourselves; this avoids extra work.
      mobileScrollSupport: false,

      // Visual feel (lighter on mobile for smoother flips)
      maxShadowOpacity: mobile ? 0.28 : 0.5,
      drawShadow: true,
      flippingTime: mobile ? 650 : 850,
      usePortrait: mobile,
      startZIndex: 30,
      autoSize: false,
      clickEventForward: true,
      useMouseEvents: true,
      swipeDistance: mobile ? 18 : 30,
      showPageCorners: !mobile,
      disableFlipByClick: false
    });

    pageFlip.loadFromHTML(document.querySelectorAll('.page'));

    // Events
    pageFlip.on('flip', (e) => {
      currentPageIndex = e.data;
      updateNav();
    });

    pageFlip.on('changeOrientation', () => {
      // Keep indicator in sync after orientation changes
      currentPageIndex = pageFlip.getCurrentPageIndex();
      updateNav();
    });

    // Start at cover
    currentPageIndex = 0;
    lastLayoutSingle = mobile;
    updateNav();
  }

  // ------------------------------------------------------------
  // OPEN / CLOSE TRANSITIONS
  // ------------------------------------------------------------
  function openBook() {
    if (isAnimating || isOpen) return;
    isAnimating = true;

    closedBook.classList.add('is-opening');

    // Let the cover-opening animation play, then reveal the flipbook
    const OPEN_DELAY = 720;

    window.setTimeout(() => {
      showOpenStage();

      // Init (or re-init) the flipbook sized to the now-visible viewport
      initPageFlip();

      // Flip from cover to first inside page for a natural opening feel
      // (only on the first open; on return we also do it to feel like opening)
      window.setTimeout(() => {
        if (pageFlip && totalPages > 1) {
          pageFlip.flipNext('top');
        }
        isOpen = true;
        isAnimating = false;
        hasOpenedOnce = true;
      }, 260);
    }, OPEN_DELAY);
  }

  function closeBook() {
    if (isAnimating || !isOpen) return;
    isAnimating = true;

    // Hide the end prompt immediately
    closePrompt.classList.remove('is-visible');
    closePrompt.setAttribute('aria-hidden', 'true');

    // Flip back to the cover first, then transition to closed view
    const goToCoverAndClose = () => {
      // Add a closing animation class
      app.classList.add('is-closing');

      window.setTimeout(() => {
        // Tear down flipbook and show closed stage
        if (pageFlip) {
          try { pageFlip.destroy(); } catch (e) { /* ignore */ }
          pageFlip = null;
          buildPages();
        }

        app.classList.remove('is-closing');
        app.classList.remove('is-open');
        app.classList.add('is-returning');
        showClosedStage();

        // Reset closed book visual state
        closedBook.classList.remove('is-opening');

        // Force reflow then remove returning class so animation is clean next time
        void closedStage.offsetWidth; // reflow
        window.setTimeout(() => {
          app.classList.remove('is-returning');
          isOpen = false;
          isAnimating = false;
          currentPageIndex = 0;
          updateNav();
          // Return focus to the cover for keyboard users
          closedBook.focus({ preventScroll: true });
        }, 650);
      }, 550);
    };

    const current = pageFlip ? pageFlip.getCurrentPageIndex() : 0;
    if (current > 0 && pageFlip) {
      // Flip to cover; listen for the flip event to finish
      let handled = false;
      const onFlip = (e) => {
        if (e.data === 0 && !handled) {
          handled = true;
          pageFlip.off('flip', onFlip);
          // Small pause so the user sees the cover land
          window.setTimeout(goToCoverAndClose, 450);
        }
      };
      pageFlip.on('flip', onFlip);

      // Use flip() to go to page 0 with animation
      try {
        pageFlip.flip(0, 'top');
      } catch (e) {
        // Fallback: just close
        pageFlip.off('flip', onFlip);
        goToCoverAndClose();
      }

      // Safety fallback in case flip event doesn't fire as expected
      window.setTimeout(() => {
        if (!handled) {
          handled = true;
          try { pageFlip.off('flip', onFlip); } catch (err) { /* ignore */ }
          goToCoverAndClose();
        }
      }, Math.min(1200 + current * 180, 2600));
    } else {
      goToCoverAndClose();
    }
  }

  // ------------------------------------------------------------
  // NAVIGATION
  // ------------------------------------------------------------
  function goPrev() {
    if (!pageFlip || isAnimating) return;
    pageFlip.flipPrev();
  }

  function goNext() {
    if (!pageFlip || isAnimating) return;
    // If on the last page, the "next" action can gently prompt closing
    if (currentPageIndex >= totalPages - 1) {
      // Nudge the close prompt
      closePrompt.classList.add('is-visible');
      return;
    }
    pageFlip.flipNext();
  }

  // ------------------------------------------------------------
  // MUSIC
  // ------------------------------------------------------------
  function updateMusicUI() {
    const playing = !bgMusic.paused;
    musicBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    musicBtn.setAttribute('aria-label', playing ? 'Pause background music' : 'Play background music');
    musicBtn.title = playing ? 'Pause music' : 'Play music';
    musicLabel.textContent = playing ? 'Pause music' : 'Play music';
  }

  async function toggleMusic() {
    if (bgMusic.paused) {
      try {
        // Load on first user interaction
        if (bgMusic.preload === 'none') {
          bgMusic.preload = 'auto';
          bgMusic.load();
        }
        await bgMusic.play();
      } catch (err) {
        // Playback can fail if the file is missing or browser blocks it.
        console.warn('Music playback could not start:', err);
      }
    } else {
      bgMusic.pause();
    }
    updateMusicUI();
  }

  // ------------------------------------------------------------
  // RESIZE HANDLING
  // ------------------------------------------------------------
  let resizeTimer = null;
  let lastLayoutSingle = null;

  function handleResize() {
    if (!isOpen || !pageFlip) return;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const current = pageFlip ? pageFlip.getCurrentPageIndex() : 0;
      const size = getBookSize();
      const mobile = size.single;

      // If only the size changed (same layout mode), update in place (cheaper on mobile).
      if (lastLayoutSingle === mobile && pageFlip) {
        try {
          pageFlip.updateFromHtml(document.querySelectorAll('.page'));
          if (typeof pageFlip.update === 'function') {
            pageFlip.update({ width: size.width, height: size.height, usePortrait: mobile });
          }
          currentPageIndex = pageFlip.getCurrentPageIndex();
          updateNav();
          return;
        } catch (e) {
          // fall through to full rebuild
        }
      }

      // Full rebuild when layout mode changes (portrait <-> spread) or update fails
      try {
        pageFlip.destroy();
      } catch (e) { /* ignore */ }
      pageFlip = null;
      buildPages();

      // eslint-disable-next-line no-undef
      pageFlip = new St.PageFlip(flipBookEl, {
        width: size.width,
        height: size.height,
        size: 'fixed',
        minWidth: 240,
        maxWidth: 1600,
        minHeight: 320,
        maxHeight: 2200,
        showCover: true,
        mobileScrollSupport: false,
        maxShadowOpacity: mobile ? 0.28 : 0.5,
        drawShadow: true,
        flippingTime: mobile ? 650 : 850,
        usePortrait: mobile,
        startZIndex: 30,
        autoSize: false,
        clickEventForward: true,
        useMouseEvents: true,
        swipeDistance: mobile ? 18 : 30,
        showPageCorners: !mobile,
        disableFlipByClick: false,
        startPage: clamp(current, 0, totalPages - 1)
      });

      pageFlip.loadFromHTML(document.querySelectorAll('.page'));
      pageFlip.on('flip', (e) => {
        currentPageIndex = e.data;
        updateNav();
      });
      pageFlip.on('changeOrientation', () => {
        currentPageIndex = pageFlip.getCurrentPageIndex();
        updateNav();
      });

      // Jump to the page the reader was on (without animation)
      const target = clamp(current, 0, totalPages - 1);
      try {
        pageFlip.turnToPage(target);
      } catch (e) {
        // ignore
      }
      currentPageIndex = target;
      lastLayoutSingle = mobile;
      updateNav();
    }, 180);
  }

  // ------------------------------------------------------------
  // KEYBOARD SUPPORT
  // ------------------------------------------------------------
  function handleKeydown(e) {
    if (!isOpen) {
      if ((e.key === 'Enter' || e.key === ' ') && document.activeElement === closedBook) {
        e.preventDefault();
        openBook();
      }
      return;
    }

    if (e.key === 'ArrowRight' || e.key === 'PageDown') {
      e.preventDefault();
      goNext();
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      goPrev();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeBook();
    } else if (e.key === 'Home') {
      e.preventDefault();
      if (pageFlip) pageFlip.flip(0, 'top');
    } else if (e.key === 'End') {
      e.preventDefault();
      if (pageFlip) pageFlip.flip(totalPages - 1, 'top');
    }
  }

  // ------------------------------------------------------------
  // WIRE UP
  // ------------------------------------------------------------
  function bindEvents() {
    closedBook.addEventListener('click', openBook);

    prevBtn.addEventListener('click', goPrev);
    nextBtn.addEventListener('click', goNext);
    closeBookBtn.addEventListener('click', closeBook);

    musicBtn.addEventListener('click', toggleMusic);
    bgMusic.addEventListener('play', updateMusicUI);
    bgMusic.addEventListener('pause', updateMusicUI);
    bgMusic.addEventListener('ended', updateMusicUI);

    window.addEventListener('keydown', handleKeydown);
    window.addEventListener('resize', handleResize);

    // Prevent native image drag which can interfere with page flipping
    document.addEventListener('dragstart', (e) => {
      if (e.target && e.target.closest('.flip-book, .closed-book')) {
        e.preventDefault();
      }
    });
  }

  // ------------------------------------------------------------
  // PRELOAD IMAGES (gentle, non-blocking)
  // ------------------------------------------------------------
  function preloadImages() {
    // Preload all pages (they're optimized) so flips don't stutter on mobile.
    PAGES.forEach((p, i) => {
      const img = new Image();
      img.decoding = 'async';
      // Eagerly warm the first two; let the rest load right after.
      if (i < 2) {
        img.loading = 'eager';
      }
      img.src = p.src;
    });
  }

  // ------------------------------------------------------------
  // INIT
  // ------------------------------------------------------------
  function init() {
    buildPages();
    bindEvents();
    preloadImages();
    updateMusicUI();
    updateNav();

    // Expose a tiny hook for debugging (optional)
    window.__scrapbook = {
      getPageFlip: () => pageFlip,
      getState: () => ({ isOpen, currentPageIndex, totalPages }),
      open: openBook,
      close: closeBook
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
