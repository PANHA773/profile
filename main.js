(() => {
  const FRAME_COUNT = 238;
  const DAMPING = 8.5;
  const PRELOAD_CONCURRENCY = 10;

  const canvas = document.getElementById("sequence");
  const ctx = canvas.getContext("2d", { alpha: false });
  const scrollBeam = document.getElementById("scrollBeam");

  const frames = new Array(FRAME_COUNT);
  let targetFrame = 0;
  let currentFrame = 0;
  let lastDrawKey = "";
  let rafId = null;
  let lastTimestamp = 0;

  function frameUrl(index) {
    const number = String(index + 1).padStart(3, "0");
    return `frames/ezgif-frame-${number}.jpg`;
  }

  function applyHighQualitySmoothing() {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(window.innerWidth * dpr));
    const height = Math.max(1, Math.floor(window.innerHeight * dpr));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      applyHighQualitySmoothing();
      lastDrawKey = "";
      drawFrame(currentFrame, 0, true);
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

  function drawCoverImage(img, alpha = 1) {
    const cw = canvas.width;
    const ch = canvas.height;
    const iw = img.width;
    const ih = img.height;

    const scale = Math.max(cw / iw, ch / ih);
    const drawW = iw * scale;
    const drawH = ih * scale;
    const dx = (cw - drawW) * 0.5;
    const dy = (ch - drawH) * 0.5;

    ctx.globalAlpha = alpha;
    ctx.drawImage(img, dx, dy, drawW, drawH);
  }

  function drawFrame(framePos, motionFactor = 0, force = false) {
    const clamped = Math.max(0, Math.min(FRAME_COUNT - 1, framePos));
    const nearest = Math.round(clamped);
    const primary = findNearestLoadedFrame(nearest);
    if (!primary) return;

    const offset = clamped - nearest;
    const neighborIndex = Math.max(
      0,
      Math.min(FRAME_COUNT - 1, nearest + (offset >= 0 ? 1 : -1))
    );
    const blendAlpha =
      neighborIndex !== nearest ? Math.min(0.45, Math.abs(offset) * motionFactor) : 0;
    const secondary =
      blendAlpha > 0.015 ? findNearestLoadedFrame(neighborIndex) : null;
    const useBlend = secondary && secondary.index !== primary.index;

    const drawKey = useBlend
      ? `${primary.index}:${secondary.index}:${blendAlpha.toFixed(2)}`
      : `${primary.index}`;
    if (!force && drawKey === lastDrawKey) return;

    applyHighQualitySmoothing();
    drawCoverImage(primary.frame, 1);
    if (useBlend) {
      drawCoverImage(secondary.frame, blendAlpha);
      ctx.globalAlpha = 1;
    }

    lastDrawKey = drawKey;
  }

  function updateTargetFromScroll() {
    const maxScroll = Math.max(
      1,
      document.documentElement.scrollHeight - window.innerHeight
    );
    const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    targetFrame = progress * (FRAME_COUNT - 1);
    if (scrollBeam) {
      scrollBeam.style.transform = `scaleX(${progress.toFixed(4)})`;
    }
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

    const motionFactor = diff >= 0.002 ? Math.min(1, diff * 3.5) : 0;
    drawFrame(currentFrame, motionFactor);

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

    if (Math.abs(index - Math.round(currentFrame)) <= 2 || lastDrawKey === "") {
      drawFrame(currentFrame, 0, true);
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

    const navLinks = Array.from(document.querySelectorAll(".site-nav a"));
    const sections = navLinks
      .map((link) => document.querySelector(link.getAttribute("href")))
      .filter(Boolean);

    if ("IntersectionObserver" in window && sections.length > 0) {
      const navObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const id = `#${entry.target.id}`;
            navLinks.forEach((link) => {
              link.classList.toggle("is-active", link.getAttribute("href") === id);
            });
          });
        },
        { threshold: 0.45 }
      );
      sections.forEach((section) => navObserver.observe(section));
    }

    document.querySelectorAll(".glass-card, .testimonial-card").forEach((card) => {
      card.addEventListener(
        "pointermove",
        (event) => {
          const rect = card.getBoundingClientRect();
          const x = event.clientX - rect.left;
          const y = event.clientY - rect.top;
          card.style.setProperty("--mx", `${x}px`);
          card.style.setProperty("--my", `${y}px`);
        },
        { passive: true }
      );
    });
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
