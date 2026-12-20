(function () {
  const root = document.documentElement;
  const stored = localStorage.getItem("lang");
  if (stored === "en" || stored === "zh") root.lang = stored;
  else root.lang = "zh";

  function reduceMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function currentTheme() {
    return root.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function applyTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    root.setAttribute("data-theme", next);
    try {
      localStorage.setItem("theme", next);
    } catch (err) {}
    syncThemeToggle();
    try {
      window.dispatchEvent(new CustomEvent("sunhaoran:theme", { detail: { theme: next } }));
    } catch (e2) {}
  }

  function syncThemeToggle() {
    const isDark = currentTheme() === "dark";
    const isEn = root.lang === "en";
    const title = isDark
      ? isEn
        ? "Switch to light"
        : "切换为浅色"
      : isEn
        ? "Switch to dark"
        : "切换为深色";
    const aria = isDark
      ? isEn
        ? "Switch to light theme"
        : "切换为浅色主题"
      : isEn
        ? "Switch to dark theme"
        : "切换为深色主题";
    // Light → moon (tap for dark); dark → sun (tap for light). Icon only.
    const moonIcon =
      '<svg class="theme-toggle-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path fill="currentColor" d="M20.2 15.1A8.2 8.2 0 0 1 8.9 3.8 8.6 8.6 0 1 0 20.2 15.1z"/>' +
      "</svg>";
    const sunIcon =
      '<svg class="theme-toggle-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<circle cx="12" cy="12" r="3.6" fill="currentColor"/>' +
      '<g stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none">' +
      '<path d="M12 2.6v2.1M12 19.3v2.1M2.6 12h2.1M19.3 12h2.1M5.2 5.2l1.5 1.5M17.3 17.3l1.5 1.5M5.2 18.8l1.5-1.5M17.3 6.7l1.5-1.5"/>' +
      "</g></svg>";
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", isDark ? "true" : "false");
      btn.setAttribute("title", title);
      btn.setAttribute("aria-label", aria);
      btn.innerHTML = isDark ? sunIcon : moonIcon;
    });
  }

  // Prefer stored theme; otherwise keep the attribute set by the head bootstrap.
  try {
    const savedTheme = localStorage.getItem("theme");
    if (savedTheme === "dark" || savedTheme === "light") applyTheme(savedTheme);
    else if (!root.getAttribute("data-theme")) applyTheme("light");
    else syncThemeToggle();
  } catch (err) {
    if (!root.getAttribute("data-theme")) applyTheme("light");
    else syncThemeToggle();
  }

  function syncToggle() {
    const isEn = root.lang === "en";
    document.querySelectorAll("[data-lang-toggle]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", isEn ? "true" : "false");
      btn.textContent = isEn ? "中文" : "EN";
      btn.setAttribute("title", isEn ? "切换为中文" : "Switch to English");
    });
    document.querySelectorAll(".folio-sections").forEach(function (nav) {
      nav.setAttribute("aria-label", isEn ? "Portfolio sections" : "作品集章节");
    });
    syncThemeToggle();
  }

  document.addEventListener("click", function (e) {
    const themeBtn = e.target.closest("[data-theme-toggle]");
    if (themeBtn) {
      applyTheme(currentTheme() === "dark" ? "light" : "dark");
      return;
    }
    const btn = e.target.closest("[data-lang-toggle]");
    if (!btn) return;
    root.lang = root.lang === "zh" ? "en" : "zh";
    localStorage.setItem("lang", root.lang);
    syncToggle();
  });

  function initTilt() {
    if (reduceMotion()) return;
    const tiltEls = document.querySelectorAll("[data-tilt]");
    tiltEls.forEach(function (el) {
      const target =
        el.querySelector(".folio-3d") ||
        el.querySelector(".spread-stack") ||
        el.querySelector(".card-3d__stage") ||
        el;
      el.addEventListener("mousemove", function (ev) {
        const r = el.getBoundingClientRect();
        const x = (ev.clientX - r.left) / r.width - 0.5;
        const y = (ev.clientY - r.top) / r.height - 0.5;
        const ry = (x * -12).toFixed(2);
        const rx = (y * 8).toFixed(2);
        target.style.transform = "rotateY(" + ry + "deg) rotateX(" + rx + "deg)";
      });
      el.addEventListener("mouseleave", function () {
        target.style.transform = "";
      });
    });
  }

  function initMouseFollow() {
    const hero = document.querySelector("[data-mouse-follow]");
    if (!hero || reduceMotion()) return;
    const stage = hero.querySelector("[data-follow-stage]");
    if (!stage) return;

    let frames = [];
    try {
      frames = JSON.parse(hero.getAttribute("data-frames") || "[]");
    } catch (err) {
      frames = [];
    }
    if (!frames.length) return;

    const pool = frames.map(function (src) {
      const img = document.createElement("img");
      img.src = src;
      img.alt = "";
      img.decoding = "async";
      stage.appendChild(img);
      return img;
    });

    let index = 0;
    let lastX = 0;
    let lastY = 0;
    let dist = 0;
    let armed = false;
    const threshold = 110;
    const visible = [];

    function showAt(img, x, y) {
      const r = hero.getBoundingClientRect();
      img.style.left = (x - r.left) + "px";
      img.style.top = (y - r.top) + "px";
      img.classList.add("is-on");
      visible.push(img);
      while (visible.length > 2) {
        const old = visible.shift();
        if (old !== img) old.classList.remove("is-on");
      }
    }

    function nextImage() {
      const img = pool[index % pool.length];
      index += 1;
      pool.forEach(function (other) {
        if (other !== img && visible.indexOf(other) === -1) other.classList.remove("is-on");
      });
      return img;
    }

    function stepFollow(clientX, clientY, stepThreshold) {
      if (!armed) {
        armed = true;
        lastX = clientX;
        lastY = clientY;
        return false;
      }
      const dx = clientX - lastX;
      const dy = clientY - lastY;
      dist += Math.hypot(dx, dy);
      lastX = clientX;
      lastY = clientY;
      if (dist < stepThreshold) return false;
      dist = 0;
      const img = nextImage();
      showAt(img, clientX, clientY);
      return true;
    }

    function clearFollow() {
      armed = false;
      dist = 0;
      visible.splice(0, visible.length);
      pool.forEach(function (img) { img.classList.remove("is-on"); });
    }

    hero.addEventListener("mousemove", function (ev) {
      stepFollow(ev.clientX, ev.clientY, threshold);
    });

    hero.addEventListener("mouseleave", clearFollow);

    // Finger follow on phones: same cycle as the mouse, driven by touchmove.
    // Do not block scrolling (passive). If the gesture already flashed a cover,
    // swallow the trailing click so a swipe does not accidentally open a link.
    let touchFlashed = false;
    let touchClearTimer = 0;
    hero.addEventListener("touchstart", function (ev) {
      if (!ev.touches.length) return;
      if (touchClearTimer) {
        clearTimeout(touchClearTimer);
        touchClearTimer = 0;
      }
      touchFlashed = false;
      armed = false;
      dist = 0;
      lastX = ev.touches[0].clientX;
      lastY = ev.touches[0].clientY;
    }, { passive: true });
    hero.addEventListener("touchmove", function (ev) {
      if (!ev.touches.length) return;
      const t = ev.touches[0];
      if (stepFollow(t.clientX, t.clientY, 80)) touchFlashed = true;
    }, { passive: true });
    hero.addEventListener("touchend", function () {
      armed = false;
      dist = 0;
      touchClearTimer = setTimeout(function () {
        clearFollow();
        touchClearTimer = 0;
      }, 900);
    }, { passive: true });
    hero.addEventListener("touchcancel", function () {
      if (touchClearTimer) clearTimeout(touchClearTimer);
      touchClearTimer = 0;
      touchFlashed = false;
      clearFollow();
    }, { passive: true });
    hero.addEventListener("click", function (ev) {
      if (!touchFlashed) return;
      ev.preventDefault();
      ev.stopPropagation();
      touchFlashed = false;
    }, true);
  }

  function initOrbit() {
    const stage = document.querySelector("[data-orbit]");
    if (!stage) return;
    const viewport = stage.querySelector(".orbit-viewport");
    const cards = Array.from(stage.querySelectorAll("[data-orbit-index]"));
    const n = cards.length;
    if (!n) return;
    const reduce = reduceMotion();
    let pos = 0;
    let target = 0;
    let dragging = false;
    let startX = 0;
    let startPos = 0;
    let lastX = 0;
    let lastT = 0;
    let vel = 0;
    let paused = false;
    let dragged = false;
    let lastTs = 0;

    function wrapUnit(i, p) {
      let u = (i - p) / n;
      u -= Math.round(u);
      return u;
    }

    function layout() {
      const w = (viewport || stage).clientWidth;
      const h = (viewport || stage).clientHeight;
      const radiusX = Math.max(120, w * (w < 700 ? 0.28 : 0.34));
      const rise = Math.max(40, h * 0.30);
      const current = ((Math.round(pos) % n) + n) % n;
      cards.forEach(function (card, i) {
        if (reduce) {
          const isOn = i === current;
          card.style.opacity = isOn ? "1" : "0";
          card.style.pointerEvents = isOn ? "auto" : "none";
          card.style.zIndex = isOn ? "8" : "0";
          card.style.transform = isOn
            ? "translate3d(-50%, -50%, 0) scale(1)"
            : "translate3d(-50%, -50%, 0) scale(0.92)";
          card.setAttribute("aria-hidden", isOn ? "false" : "true");
          card.tabIndex = isOn ? 0 : -1;
          return;
        }
        const u = wrapUnit(i, pos);
        const ang = u * Math.PI * 2;
        const depth = (1 - Math.cos(ang)) / 2;
        const x = Math.sin(ang) * radiusX;
        const y = -depth * rise + (1 - depth) * 16;
        const scale = 1.045 - depth * 0.38;
        const opacity = Math.max(0.26, 1 - 0.64 * depth * depth);
        const z = Math.round((1 - depth) * 24);
        card.style.transform =
          "translate3d(calc(-50% + " + x.toFixed(1) + "px), calc(-50% + " + y.toFixed(1) + "px), 0) scale(" + scale.toFixed(3) + ")";
        card.style.opacity = opacity.toFixed(3);
        card.style.zIndex = String(z);
        card.style.pointerEvents = "auto";
        card.setAttribute("aria-hidden", depth > 0.75 ? "true" : "false");
      });
    }

    function tick(ts) {
      const dt = lastTs ? Math.min(32, ts - lastTs) : 16;
      lastTs = ts;
      if (!dragging) {
        // Auto-spin removed at captain request (t622u): covers stay still unless
        // the visitor uses arrows or drags.
        if (Math.abs(vel) > 0.0004 && !reduce) {
          target += vel * (dt / 16);
          vel *= 0.94;
        }
        pos += (target - pos) * (reduce ? 1 : 0.12);
      }
      if (pos > 200 || pos < -200) {
        const shift = Math.round(pos / n) * n;
        pos -= shift;
        target -= shift;
      }
      layout();
      requestAnimationFrame(tick);
    }

    function step(dir) {
      vel = 0;
      target = Math.round(target) + dir;
      if (reduce) {
        pos = target;
        layout();
      }
    }

    const prev = stage.querySelector("[data-orbit-prev]");
    const next = stage.querySelector("[data-orbit-next]");
    if (prev) prev.addEventListener("click", function () { step(-1); });
    if (next) next.addEventListener("click", function () { step(1); });

    stage.addEventListener("mouseenter", function () { paused = true; });
    stage.addEventListener("mouseleave", function () { if (!dragging) paused = false; });
    stage.addEventListener("focusin", function () { paused = true; });
    stage.addEventListener("focusout", function (ev) {
      if (!stage.contains(ev.relatedTarget)) paused = false;
    });

    function pointerDown(ev) {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      dragging = true;
      dragged = false;
      paused = true;
      vel = 0;
      startX = ev.clientX;
      lastX = ev.clientX;
      lastT = performance.now();
      startPos = pos;
      stage.setPointerCapture(ev.pointerId);
    }
    function pointerMove(ev) {
      if (!dragging) return;
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 6) dragged = true;
      const w = (viewport || stage).clientWidth || 1;
      pos = startPos - (dx / w) * (n * 0.85);
      target = pos;
      const now = performance.now();
      const dt = now - lastT;
      if (dt > 0) vel = ((lastX - ev.clientX) / w) * (n * 0.85) * (16 / dt);
      lastX = ev.clientX;
      lastT = now;
    }
    function pointerUp(ev) {
      if (!dragging) return;
      dragging = false;
      target = pos;
      if (!stage.matches(":hover") && document.activeElement && !stage.contains(document.activeElement)) {
        paused = false;
      }
      try { stage.releasePointerCapture(ev.pointerId); } catch (err) {}
    }

    stage.addEventListener("pointerdown", pointerDown);
    stage.addEventListener("pointermove", pointerMove);
    stage.addEventListener("pointerup", pointerUp);
    stage.addEventListener("pointercancel", pointerUp);

    cards.forEach(function (card) {
      card.addEventListener("click", function (ev) {
        if (dragged) {
          ev.preventDefault();
          ev.stopPropagation();
        }
      });
    });

    function onRetreat() {
      if (reduce) {
        stage.style.setProperty("--orbit-retreat", "0");
        return;
      }
      const box = (viewport || stage).getBoundingClientRect();
      const mid = window.innerHeight * 0.42;
      let t = 0;
      if (box.top < mid) {
        t = Math.min(1, (mid - box.top) / Math.max(160, mid + box.height * 0.45));
      }
      stage.style.setProperty("--orbit-retreat", t.toFixed(4));
    }
    onRetreat();
    window.addEventListener("scroll", onRetreat, { passive: true });
    window.addEventListener("resize", function () {
      layout();
      onRetreat();
    });

    layout();
    requestAnimationFrame(tick);
    window.__orbitControl = {
      pause: function () { paused = true; vel = 0; },
      set: function (p) { paused = true; vel = 0; pos = p; target = p; layout(); },
      step: step
    };
  }

  function initFolio() {
    document.querySelectorAll("[data-folio]").forEach(function (rootEl) {
      let data;
      try {
        data = JSON.parse(rootEl.getAttribute("data-folio") || "{}");
      } catch (err) {
        return;
      }
      const pages = data.pages || [];
      if (!pages.length) return;
      const img = rootEl.querySelector(".folio-page");
      const count = rootEl.querySelector("[data-folio-count]");
      const label = rootEl.querySelector("[data-folio-label]");
      const frame = rootEl.querySelector(".folio-frame");
      const jumps = Array.from(rootEl.querySelectorAll("[data-folio-jump]"));
      const prev = rootEl.querySelector("[data-folio-prev]");
      const next = rootEl.querySelector("[data-folio-next]");
      let index = 0;
      let busy = false;

      function currentSectionStart(i) {
        const sec = pages[i].section;
        for (let k = i; k >= 0; k--) {
          if (pages[k].section !== sec) return k + 1;
        }
        return 0;
      }

      function render(immediate) {
        const page = pages[index];
        const apply = function () {
          img.src = page.src;
          img.alt = page.alt || "";
          if (count) count.textContent = (index + 1) + " / " + pages.length;
          if (label) {
            const zh = label.querySelector(".lang-zh");
            const en = label.querySelector(".lang-en");
            if (zh) zh.textContent = page.label_zh || "";
            if (en) en.textContent = page.label_en || "";
          }
          const start = currentSectionStart(index);
          jumps.forEach(function (btn) {
            const jump = parseInt(btn.getAttribute("data-folio-jump"), 10);
            btn.classList.toggle("is-on", jump === start);
          });
          if (prev) prev.disabled = index === 0;
          if (next) next.disabled = index === pages.length - 1;
          if (frame) frame.classList.remove("is-swap");
          busy = false;
        };
        if (immediate || reduceMotion()) {
          apply();
          return;
        }
        busy = true;
        if (frame) frame.classList.add("is-swap");
        window.setTimeout(apply, 160);
      }

      function go(i, immediate) {
        const nextIndex = Math.max(0, Math.min(pages.length - 1, i));
        if (nextIndex === index && !immediate) return;
        index = nextIndex;
        render(immediate);
      }

      if (prev) prev.addEventListener("click", function () { if (!busy) go(index - 1); });
      if (next) next.addEventListener("click", function () { if (!busy) go(index + 1); });
      jumps.forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (busy) return;
          go(parseInt(btn.getAttribute("data-folio-jump"), 10) || 0);
        });
      });

      rootEl.addEventListener("keydown", function (ev) {
        if (ev.key === "ArrowLeft") { ev.preventDefault(); go(index - 1); }
        if (ev.key === "ArrowRight") { ev.preventDefault(); go(index + 1); }
      });

      render(true);
    });
  }

  function initCaseThumbs() {
    const layout = document.querySelector(".case-layout");
    const spreads = Array.prototype.slice.call(document.querySelectorAll(".case-spread"));
    const rail = document.querySelector("[data-case-thumbs]");
    if (!layout || !rail || !spreads.length) return;

    rail.innerHTML = "";
    const thumbs = [];

    spreads.forEach(function (fig, i) {
      if (!fig.id) fig.id = "case-spread-" + (i + 1);
      const img = fig.querySelector("img");
      if (!img) return;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "case-thumb" + (i === 0 ? " is-active" : "");
      btn.setAttribute("aria-label", "Go to image " + (i + 1));
      btn.setAttribute("aria-controls", fig.id);

      const thumb = document.createElement("img");
      thumb.src = img.currentSrc || img.src;
      thumb.alt = "";
      thumb.loading = "lazy";
      thumb.decoding = "async";
      btn.appendChild(thumb);

      btn.addEventListener("click", function () {
        fig.scrollIntoView({
          behavior: reduceMotion() ? "auto" : "smooth",
          block: "center"
        });
      });

      rail.appendChild(btn);
      thumbs.push(btn);
    });

    if (!thumbs.length || !("IntersectionObserver" in window)) return;

    let active = 0;
    const io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          const idx = spreads.indexOf(entry.target);
          if (idx < 0 || idx === active) return;
          active = idx;
          thumbs.forEach(function (t, i) {
            t.classList.toggle("is-active", i === idx);
          });
        });
      },
      { root: null, threshold: 0.4, rootMargin: "-20% 0px -35% 0px" }
    );
    spreads.forEach(function (fig) {
      io.observe(fig);
    });
  }

  function initPageLightbox() {
    const spreads = Array.prototype.slice.call(document.querySelectorAll(".case-spread"));
    if (!spreads.length) return;

    const pages = spreads.map(function (fig, i) {
      const img = fig.querySelector("img");
      if (!img) return null;
      if (!fig.id) fig.id = "case-spread-" + (i + 1);
      return {
        fig: fig,
        img: img,
        src: img.getAttribute("src") || "",
        alt: img.getAttribute("alt") || ""
      };
    }).filter(Boolean);
    if (!pages.length) return;

    const root = document.createElement("div");
    root.className = "page-lightbox";
    root.setAttribute("hidden", "");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Enlarged project page");
    root.innerHTML =
      '<button type="button" class="page-lightbox__backdrop" data-lightbox-close aria-label="Close"></button>' +
      '<div class="page-lightbox__panel">' +
        '<button type="button" class="page-lightbox__close" data-lightbox-close aria-label="Close">' +
          '<span aria-hidden="true">×</span>' +
        '</button>' +
        '<button type="button" class="page-lightbox__nav page-lightbox__nav--prev" data-lightbox-prev aria-label="Previous page">' +
          '<span aria-hidden="true">‹</span>' +
        '</button>' +
        '<div class="page-lightbox__stage" data-lightbox-stage>' +
          '<figure class="page-lightbox__figure">' +
            '<img class="page-lightbox__img" alt="" decoding="async" draggable="false">' +
          '</figure>' +
        '</div>' +
        '<button type="button" class="page-lightbox__nav page-lightbox__nav--next" data-lightbox-next aria-label="Next page">' +
          '<span aria-hidden="true">›</span>' +
        '</button>' +
        '<p class="page-lightbox__meta">' +
          '<span class="page-lightbox__count" data-lightbox-count></span>' +
          '<span class="page-lightbox__hint">' +
            '<span class="lang-zh">滚轮 / 双击继续放大，拖动查看</span>' +
            '<span class="lang-en">Scroll / double-click to zoom, drag to pan</span>' +
          '</span>' +
        '</p>' +
      '</div>';
    document.body.appendChild(root);

    const stage = root.querySelector("[data-lightbox-stage]");
    const viewImg = root.querySelector(".page-lightbox__img");
    const countEl = root.querySelector("[data-lightbox-count]");
    const prevBtn = root.querySelector("[data-lightbox-prev]");
    const nextBtn = root.querySelector("[data-lightbox-next]");
    const MIN_SCALE = 1;
    const MAX_SCALE = 4.5;
    let index = 0;
    let open = false;
    let lastFocus = null;
    let scale = 1;
    let tx = 0;
    let ty = 0;
    let dragging = false;
    let dragMoved = false;
    let startX = 0;
    let startY = 0;
    let originX = 0;
    let originY = 0;
    let pointers = new Map();
    let pinchStartDist = 0;
    let pinchStartScale = 1;

    function fileKey(src) {
      if (!src) return "";
      try {
        const u = new URL(src, window.location.href);
        return u.pathname.split("/").pop() || src;
      } catch (err) {
        return String(src).split("?")[0].split("/").pop() || src;
      }
    }

    function findIndexBySrc(src) {
      const key = fileKey(src);
      for (let i = 0; i < pages.length; i += 1) {
        if (fileKey(pages[i].img.currentSrc || pages[i].src) === key) return i;
      }
      return -1;
    }

    function applyTransform(animate) {
      viewImg.style.transition = animate && !reduceMotion() ? "transform 0.22s ease" : "none";
      viewImg.style.transform = "translate3d(" + tx + "px," + ty + "px,0) scale(" + scale + ")";
      stage.classList.toggle("is-zoomed", scale > 1.01);
      root.classList.toggle("is-zoomed", scale > 1.01);
    }

    function resetZoom(animate) {
      scale = 1;
      tx = 0;
      ty = 0;
      applyTransform(!!animate);
    }

    function clampPan() {
      if (scale <= 1.01) {
        tx = 0;
        ty = 0;
        return;
      }
      const rect = stage.getBoundingClientRect();
      const maxX = (rect.width * (scale - 1)) / 2 + 48;
      const maxY = (rect.height * (scale - 1)) / 2 + 48;
      tx = Math.max(-maxX, Math.min(maxX, tx));
      ty = Math.max(-maxY, Math.min(maxY, ty));
    }

    function zoomAt(nextScale, clientX, clientY, animate) {
      const rect = stage.getBoundingClientRect();
      const cx = clientX == null ? rect.left + rect.width / 2 : clientX;
      const cy = clientY == null ? rect.top + rect.height / 2 : clientY;
      const prev = scale;
      scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, nextScale));
      if (scale === prev && scale === MIN_SCALE) {
        resetZoom(animate);
        return;
      }
      const ox = cx - rect.left - rect.width / 2;
      const oy = cy - rect.top - rect.height / 2;
      const ratio = scale / prev;
      tx = ox - (ox - tx) * ratio;
      ty = oy - (oy - ty) * ratio;
      if (scale <= 1.01) {
        resetZoom(animate);
        return;
      }
      clampPan();
      applyTransform(!!animate);
    }

    function render() {
      const page = pages[index];
      viewImg.src = page.img.currentSrc || page.src;
      viewImg.alt = page.alt || "";
      if (countEl) countEl.textContent = (index + 1) + " / " + pages.length;
      if (prevBtn) prevBtn.disabled = index <= 0;
      if (nextBtn) nextBtn.disabled = index >= pages.length - 1;
      resetZoom(false);
    }

    function show(i) {
      index = Math.max(0, Math.min(pages.length - 1, i));
      render();
      if (open) return;
      open = true;
      lastFocus = document.activeElement;
      root.removeAttribute("hidden");
      root.classList.add("is-open");
      document.documentElement.classList.add("lightbox-open");
      window.requestAnimationFrame(function () {
        root.classList.add("is-visible");
        if (root.querySelector(".page-lightbox__close")) {
          root.querySelector(".page-lightbox__close").focus();
        }
      });
    }

    function hide() {
      if (!open) return;
      open = false;
      dragging = false;
      pointers.clear();
      root.classList.remove("is-visible");
      document.documentElement.classList.remove("lightbox-open");
      const done = function () {
        root.setAttribute("hidden", "");
        root.classList.remove("is-open");
        root.classList.remove("is-zoomed");
        resetZoom(false);
        if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
      };
      if (reduceMotion()) done();
      else window.setTimeout(done, 220);
    }

    function step(dir) {
      const nextIndex = Math.max(0, Math.min(pages.length - 1, index + dir));
      if (nextIndex === index) return;
      index = nextIndex;
      render();
    }

    pages.forEach(function (page, i) {
      const media = page.fig.querySelector(".case-spread-media") || page.fig;
      media.classList.add("is-zoomable");
      media.setAttribute("role", "button");
      media.setAttribute("tabindex", "0");
      media.setAttribute("aria-label", "Enlarge page " + (i + 1));
      media.addEventListener("click", function () {
        show(i);
      });
      media.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          show(i);
        }
      });
    });

    document.querySelectorAll(".folio-frame").forEach(function (frame) {
      frame.classList.add("is-zoomable");
      const folioImg = frame.querySelector(".folio-page");
      if (folioImg) folioImg.classList.add("is-zoomable");
      frame.addEventListener("click", function (ev) {
        const img = frame.querySelector(".folio-page");
        if (!img) return;
        const idx = findIndexBySrc(img.currentSrc || img.src);
        if (idx < 0) return;
        ev.preventDefault();
        show(idx);
      });
    });

    root.addEventListener("click", function (ev) {
      if (ev.target.closest("[data-lightbox-close]")) {
        hide();
        return;
      }
      if (ev.target.closest("[data-lightbox-prev]")) {
        if (scale > 1.01) resetZoom(true);
        else step(-1);
        return;
      }
      if (ev.target.closest("[data-lightbox-next]")) {
        if (scale > 1.01) resetZoom(true);
        else step(1);
      }
    });

    stage.addEventListener("wheel", function (ev) {
      if (!open) return;
      ev.preventDefault();
      const factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
      zoomAt(scale * factor, ev.clientX, ev.clientY, false);
    }, { passive: false });

    stage.addEventListener("dblclick", function (ev) {
      ev.preventDefault();
      if (scale > 1.2) resetZoom(true);
      else zoomAt(2.4, ev.clientX, ev.clientY, true);
    });

    stage.addEventListener("pointerdown", function (ev) {
      if (ev.button != null && ev.button !== 0) return;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      stage.setPointerCapture(ev.pointerId);
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const dx = pts[0].x - pts[1].x;
        const dy = pts[0].y - pts[1].y;
        pinchStartDist = Math.hypot(dx, dy) || 1;
        pinchStartScale = scale;
        dragging = false;
        return;
      }
      dragging = scale > 1.01;
      dragMoved = false;
      startX = ev.clientX;
      startY = ev.clientY;
      originX = tx;
      originY = ty;
    });

    stage.addEventListener("pointermove", function (ev) {
      if (!pointers.has(ev.pointerId)) return;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const dx = pts[0].x - pts[1].x;
        const dy = pts[0].y - pts[1].y;
        const dist = Math.hypot(dx, dy) || 1;
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        zoomAt(pinchStartScale * (dist / pinchStartDist), midX, midY, false);
        return;
      }
      if (!dragging) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (Math.abs(dx) + Math.abs(dy) > 3) dragMoved = true;
      tx = originX + dx;
      ty = originY + dy;
      clampPan();
      applyTransform(false);
    });

    function endPointer(ev) {
      pointers.delete(ev.pointerId);
      if (pointers.size < 2) {
        pinchStartDist = 0;
      }
      if (pointers.size === 0) {
        dragging = false;
      }
    }

    stage.addEventListener("pointerup", endPointer);
    stage.addEventListener("pointercancel", endPointer);
    stage.addEventListener("lostpointercapture", endPointer);

    document.addEventListener("keydown", function (ev) {
      if (!open) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        if (scale > 1.01) resetZoom(true);
        else hide();
      } else if (ev.key === "+" || ev.key === "=") {
        ev.preventDefault();
        zoomAt(scale * 1.2, null, null, true);
      } else if (ev.key === "-" || ev.key === "_") {
        ev.preventDefault();
        zoomAt(scale / 1.2, null, null, true);
      } else if (ev.key === "ArrowLeft" && scale <= 1.01) {
        ev.preventDefault();
        step(-1);
      } else if (ev.key === "ArrowRight" && scale <= 1.01) {
        ev.preventDefault();
        step(1);
      }
    });
  }

  document.addEventListener("click", function (e) {
    const topBtn = e.target.closest("[data-back-to-top]");
    if (!topBtn) return;
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: reduceMotion() ? "auto" : "smooth" });
  });

  function initCursorTrail() {
    if (reduceMotion()) return;
    var finePtr = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!finePtr || !finePtr.matches) return;

    var NEON_SWATCHES = ["#39FF14", "#FF2E9A", "#00F0FF", "#FFA000"];
    var PROJECT_SWATCHES = ["#6fbf3a", "#8a8a8a", "#c4a265", "#3d7a52", "#2f5f8a"];
    var PAGE_SWATCHES = {
      "win.html": "#6fbf3a",
      "meridian-flow.html": "#8a8a8a",
      "the-echo.html": "#c4a265",
      "ecosculpt-bot.html": "#3d7a52",
      "jingwei.html": "#2f5f8a"
    };

    var activeSwatch = "";
    function detectSwatch() {
      var fromAttr = root.getAttribute("data-active-swatch");
      if (fromAttr) {
        activeSwatch = fromAttr;
        return;
      }
      var frontCard = document.querySelector(".cases-card.is-front[data-swatch]");
      if (frontCard) {
        activeSwatch = frontCard.getAttribute("data-swatch") || "";
        return;
      }
      var path = (location.pathname || "").split("/").pop() || "";
      if (PAGE_SWATCHES[path]) {
        activeSwatch = PAGE_SWATCHES[path];
      }
    }
    detectSwatch();

    window.addEventListener("sunhaoran:active-project", function (ev) {
      if (ev && ev.detail && ev.detail.swatch) {
        activeSwatch = ev.detail.swatch;
      }
    });

    var canvas = document.createElement("canvas");
    canvas.className = "cursor-trail-canvas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);

    var ctx = canvas.getContext("2d");
    if (!ctx) {
      canvas.remove();
      return;
    }

    var dpr = 1;
    var w = 0;
    var h = 0;
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();

    var particles = [];
    var MAX_PARTICLES = 18;
    var MIN_DIST = 18;
    var MIN_MS = 36;
    var raf = 0;
    var lastX = -9999;
    var lastY = -9999;
    var lastSpawn = 0;
    var lastFrame = 0;
    var colorIdx = 0;
    var enabled = true;

    function pickColor() {
      colorIdx += 1;
      if (activeSwatch) {
        return Math.random() < 0.65
          ? activeSwatch
          : NEON_SWATCHES[Math.floor(Math.random() * NEON_SWATCHES.length)];
      }
      if (Math.random() < 0.65) {
        return PROJECT_SWATCHES[colorIdx % PROJECT_SWATCHES.length];
      }
      return NEON_SWATCHES[Math.floor(Math.random() * NEON_SWATCHES.length)];
    }

    function clearAll() {
      particles.length = 0;
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
      ctx.clearRect(0, 0, w, h);
    }

    function spawn(x, y, vx, vy) {
      var count = Math.hypot(vx, vy) > 44 ? 2 : 1;
      for (var i = 0; i < count; i++) {
        if (particles.length >= MAX_PARTICLES) {
          particles.shift();
        }
        var angle = Math.random() * Math.PI * 2;
        var jitter = 0.25 + Math.random() * 0.65;
        particles.push({
          x: x + (Math.random() - 0.5) * 4,
          y: y + (Math.random() - 0.5) * 4,
          vx: vx * 0.03 + Math.cos(angle) * jitter * 8,
          vy: vy * 0.03 + Math.sin(angle) * jitter * 8,
          r: 1.5 + Math.random() * 1.1,
          life: 0,
          ttl: 0.34 + Math.random() * 0.14,
          color: pickColor()
        });
      }
      if (!raf) {
        lastFrame = performance.now();
        raf = window.requestAnimationFrame(loop);
      }
    }

    function loop(now) {
      raf = 0;
      if (!enabled || reduceMotion() || document.hidden) {
        clearAll();
        return;
      }
      var dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;

      ctx.clearRect(0, 0, w, h);
      var dark = currentTheme() === "dark";
      var baseAlpha = dark ? 0.68 : 0.64;
      var damping = Math.pow(0.03, dt);

      for (var i = particles.length - 1; i >= 0; i--) {
        var p = particles[i];
        p.life += dt;
        if (p.life >= p.ttl) {
          particles.splice(i, 1);
          continue;
        }
        p.vx *= damping;
        p.vy *= damping;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        var t = p.life / p.ttl;
        var fade = (1 - t) * (1 - t);
        var radius = p.r * (0.3 + 0.7 * (1 - t));

        ctx.globalAlpha = baseAlpha * fade;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (particles.length > 0) {
        raf = window.requestAnimationFrame(loop);
      }
    }

    window.addEventListener("pointermove", function (ev) {
      if (!enabled || ev.pointerType !== "mouse" || reduceMotion()) return;
      if (root.classList.contains("is-splash")) return;
      var now = performance.now();
      var x = ev.clientX;
      var y = ev.clientY;
      if (lastX < -9000) {
        lastX = x;
        lastY = y;
        return;
      }
      var dx = x - lastX;
      var dy = y - lastY;
      var dist = Math.hypot(dx, dy);
      if (dist < MIN_DIST || now - lastSpawn < MIN_MS) return;
      lastX = x;
      lastY = y;
      lastSpawn = now;
      spawn(x, y, dx, dy);
    }, { passive: true });

    window.addEventListener("pointerleave", function () {
      lastX = -9999;
      lastY = -9999;
    });

    window.addEventListener("resize", resize, { passive: true });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) clearAll();
    });

    var reduceMq = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduceMq && typeof reduceMq.addEventListener === "function") {
      reduceMq.addEventListener("change", function (ev) {
        enabled = !ev.matches && finePtr.matches;
        if (!enabled) clearAll();
      });
    }
    if (typeof finePtr.addEventListener === "function") {
      finePtr.addEventListener("change", function (ev) {
        enabled = ev.matches && !reduceMotion();
        if (!enabled) clearAll();
      });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    syncToggle();
    const header = document.querySelector(".site-header");
    if (header) {
      const onScroll = function () {
        header.classList.toggle("is-scrolled", window.scrollY > 8);
      };
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
    }
    initTilt();
    initMouseFollow();
    initOrbit();
    initFolio();
    initCaseThumbs();
    initPageLightbox();
    initCursorTrail();
  });
})();
