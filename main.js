(() => {
  const FRAME_COUNT = 238;
  const DAMPING = 10;
  const PRELOAD_CONCURRENCY = 10;

  const canvas = document.getElementById("sequence");
  const ctx = canvas.getContext("2d", { alpha: false });

  const frames = new Array(FRAME_COUNT);
  let targetFrame = 0;
  let currentFrame = 0;
  let lastDrawnIndex = -1;
  let rafId = null;
  let lastTimestamp = 0;

  function frameUrl(index) {
    const number = String(index + 1).padStart(3, "0");
    return `frames/ezgif-frame-${number}.jpg`;
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(window.innerWidth * dpr));
    const height = Math.max(1, Math.floor(window.innerHeight * dpr));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      lastDrawnIndex = -1;
      drawFrame(Math.round(currentFrame), true);
    }
  }

  function findNearestLoadedFrame(index) {
    if (frames[index]) {
      return { index, frame: frames[index] };
    }
    for (let offset = 1; offset < FRAME_COUNT; offset++) {
      const prev = index - offset;
      if (prev >= 0 && frames[prev]) {
        return { index: prev, frame: frames[prev] };
      }
      const next = index + offset;
      if (next < FRAME_COUNT && frames[next]) {
        return { index: next, frame: frames[next] };
      }
    }
    return null;
  }

  function drawFrame(index, force = false) {
    const clamped = Math.max(0, Math.min(FRAME_COUNT - 1, index));
    const match = findNearestLoadedFrame(clamped);
    if (!match) return;
    if (!force && match.index === lastDrawnIndex) return;

    const img = match.frame;
    const cw = canvas.width;
    const ch = canvas.height;
    const iw = img.width;
    const ih = img.height;

    const scale = Math.max(cw / iw, ch / ih);
    const drawW = iw * scale;
    const drawH = ih * scale;
    const dx = (cw - drawW) * 0.5;
    const dy = (ch - drawH) * 0.5;

    ctx.drawImage(img, dx, dy, drawW, drawH);
    lastDrawnIndex = match.index;
  }

  function updateTargetFromScroll() {
    const maxScroll = Math.max(
      1,
      document.documentElement.scrollHeight - window.innerHeight
    );
    const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    targetFrame = progress * (FRAME_COUNT - 1);
  }

  function tick(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = Math.min(0.05, Math.max(0.001, (timestamp - lastTimestamp) / 1000));
    lastTimestamp = timestamp;

    const blend = 1 - Math.exp(-DAMPING * dt);
    currentFrame += (targetFrame - currentFrame) * blend;

    const diff = Math.abs(targetFrame - currentFrame);
    if (diff < 0.002) {
      currentFrame = targetFrame;
    }

    drawFrame(Math.round(currentFrame));

    if (diff >= 0.002) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = null;
      lastTimestamp = 0;
    }
  }

  function scheduleRender() {
    if (rafId === null) {
      rafId = requestAnimationFrame(tick);
    }
  }

  async function loadFrame(index) {
    const url = frameUrl(index);
    try {
      const response = await fetch(url);
      if (!response.ok) return;
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob);
      frames[index] = bitmap;
    } catch {
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          frames[index] = img;
          resolve();
        };
        img.onerror = resolve;
        img.src = url;
      });
    }

    if (Math.abs(index - Math.round(currentFrame)) <= 2 || lastDrawnIndex === -1) {
      drawFrame(Math.round(currentFrame), true);
    }
  }

  async function preloadAllFrames() {
    const initialIndex = Math.max(0, Math.min(FRAME_COUNT - 1, Math.round(currentFrame)));
    await loadFrame(initialIndex);
    if (initialIndex !== 0) {
      await loadFrame(0);
    }

    let nextIndex = 0;
    async function worker() {
      while (nextIndex < FRAME_COUNT) {
        const current = nextIndex++;
        if (frames[current]) continue;
        await loadFrame(current);
      }
    }

    const workers = Array.from({ length: PRELOAD_CONCURRENCY }, () => worker());
    await Promise.all(workers);
  }

  function initUI() {
    const menuToggle = document.getElementById("menuToggle");
    const mobileDrawer = document.getElementById("mobileDrawer");

    if (menuToggle && mobileDrawer) {
      menuToggle.addEventListener("click", () => {
        const isOpen = !mobileDrawer.hidden;
        mobileDrawer.hidden = isOpen;
        menuToggle.setAttribute("aria-expanded", String(!isOpen));
      });

      mobileDrawer.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", () => {
          mobileDrawer.hidden = true;
          menuToggle.setAttribute("aria-expanded", "false");
        });
      });
    }

    const revealElements = document.querySelectorAll(".reveal");
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
            }
          });
        },
        { threshold: 0.16 }
      );
      revealElements.forEach((el) => observer.observe(el));
    } else {
      revealElements.forEach((el) => el.classList.add("is-visible"));
    }
  }

  window.addEventListener(
    "scroll",
    () => {
      updateTargetFromScroll();
      scheduleRender();
    },
    { passive: true }
  );

  window.addEventListener(
    "resize",
    () => {
      resizeCanvas();
      updateTargetFromScroll();
      scheduleRender();
    },
    { passive: true }
  );

  window.addEventListener("load", () => {
    updateTargetFromScroll();
    scheduleRender();
  });

  initUI();
  resizeCanvas();
  updateTargetFromScroll();
  currentFrame = targetFrame;
  preloadAllFrames();
})();
