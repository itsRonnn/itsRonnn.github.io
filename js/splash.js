(function () {
  const STORAGE_KEY = "sunhaoran-splash";
  const FONT_NAME = '"Fraunces", "Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", serif';
  function isDarkTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }
  function dotColors() {
    return isDarkTheme()
      ? { base: "#f2eee8", lit: "#ffffff" }
      : { base: "#2a2a2a", lit: "#111111" };
  }
  /* Per word: assemble 0.6s + hold 0.55s + burst 0.4s → particle block ~3.1s */
  const ASSEMBLE = 0.6;
  const NAME_UNTIL = 1.15; /* 0.6 assemble + 0.55 hold */
  const BURST = 0.4;
  const PORT_ASSEMBLE = 0.6;
  const PORT_UNTIL = 1.15; /* 0.6 assemble + 0.55 hold */
  const BURST2 = 0.4;
  const GATHER = 0.2;
  const MORPH = 0.2;
  /* Slightly longer exit fade so scatter overlaps the cover cascade (no hard cut). */
  const EXIT_MS = 280;
  const EXIT_MS_REDUCED = 160;
  const REDUCED_HOLD = 520;
  const FONT_WAIT = 400;
  const DOT_APPEAR = 0.32;
  const DOT_DELAY_MAX = 0.22;
  const DOT_GHOST = 0.07;
  const PORT_GHOST = 0.045;
  const LIGHT_RINGS = 7;
  const PALETTE = ["#00E05A", "#1F6BFF", "#FF3D8A", "#FFE500", "#FF4D00", "#7A3DFF"];
  /* Homepage project swatches (WIN → Meridian → Echo → EcoSculpt → JING&WEI). */
  const PROJECT_SWATCHES = ["#6fbf3a", "#8a8a8a", "#c4a265", "#3d7a52", "#2f5f8a"];
  /* Fluorescent accents: green / pink / cyan / yellow-orange */
  const NEON_SWATCHES = ["#39FF14", "#FF2E9A", "#00F0FF", "#FFA000"];
  const HOLD_COLOR_SHARE = 0.22; /* ~22% accent during assemble/hold */
  const BURST_COLOR_SHARE = 0.48; /* ~45%+ visible color on scatter */
  const HOLD_NEON_OF_COLOR = 0.52; /* ~half of colored dots are neon while reading */
  const BURST_NEON_OF_COLOR = 0.65; /* neon more visible on burst */
  const CELL_GAP = 0.14;

  const root = document.documentElement;
  const splash = document.querySelector("[data-splash]");
  const canvas = splash ? splash.querySelector("[data-splash-canvas]") : null;

  let reduced = false;
  let phase = "idle";
  let raf = 0;
  let exitTimer = 0;
  let resizeTimer = 0;
  let startedAt = 0;
  let holdUntil = 0;
  let exitAt = 0;
  let exitFrom = 1;
  let exitMs = EXIT_MS;
  let ready = false;
  let ctx = null;
  let dpr = 1;
  let cssW = 0;
  let cssH = 0;
  let bgCanvas = null;
  let dots = [];
  let nameDots = [];
  let portDots = [];
  let cell = 12;
  let radius = 4.5;
  let nameRadius = 4.5;
  let portRadius = 4.5;
  let phaseStart = 0;
  let phaseT = 0;
  let frozenElapsed = 0;
  let blockLayouts = [];
  let blockGrids = [];
  let currentRects = [];
  let wordCx = 0;
  let wordCy = 0;
  let layoutsReady = false;
  let skipped = false;

  function reduceMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function forcePlay() {
    return /(?:\?|&)splash=(?:1|force)(?:&|$)/.test(location.search);
  }

  function alreadySeen() {
    try {
      return sessionStorage.getItem(STORAGE_KEY) === "1";
    } catch (err) {
      return false;
    }
  }

  function markSeen() {
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch (err) {}
  }

  function clearSafety() {
    if (window.__splashSafety) {
      window.clearTimeout(window.__splashSafety);
      window.__splashSafety = 0;
    }
  }

  function scrollbarWidth() {
    return Math.max(0, window.innerWidth - root.clientWidth);
  }

  function shouldPlay() {
    if (!splash || !canvas) return false;
    if (forcePlay()) return true;
    if (location.hash) return false;
    if (alreadySeen()) return false;
    return true;
  }

  function inertRest(on) {
    [".site-header", "main", ".site-footer"].forEach(function (sel) {
      const el = document.querySelector(sel);
      if (el) el.inert = on;
    });
  }

  function hash(i) {
    const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function easeOut(t) {
    t = Math.min(1, Math.max(0, t));
    return 1 - Math.pow(1 - t, 4);
  }

  function easeIn(t) {
    t = Math.min(1, Math.max(0, t));
    return t * t * t;
  }

  function smoothstep(t) {
    t = Math.min(1, Math.max(0, t));
    return t * t * (3 - 2 * t);
  }

  function lock() {
    root.style.setProperty("--splash-scrollbar", scrollbarWidth() + "px");
    root.classList.add("is-splash");
    if (reduced) root.classList.add("is-splash-reduced");
    inertRest(true);
    if (splash && typeof splash.focus === "function") {
      try { splash.focus({ preventScroll: true }); } catch (err) { splash.focus(); }
    }
  }

  function onPointerUp(ev) {
    if (ev.button != null && ev.button !== 0) return;
    skip(ev);
  }

  function onKey(ev) {
    if (phase === "done" || phase === "exiting" || phase === "idle") return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      skip(ev);
    }
  }

  function unbind() {
    if (!splash) return;
    splash.removeEventListener("pointerup", onPointerUp);
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", onResize);
  }

  function cleanup() {
    if (raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    }
    if (exitTimer) {
      window.clearTimeout(exitTimer);
      exitTimer = 0;
    }
    if (resizeTimer) {
      window.clearTimeout(resizeTimer);
      resizeTimer = 0;
    }
    phase = "done";
    unbind();
    inertRest(false);
    root.classList.remove("is-splash", "is-splash-reduced");
    root.style.removeProperty("--splash-scrollbar");
    if (splash) {
      splash.classList.remove("is-exiting", "is-settled");
      splash.setAttribute("hidden", "");
      splash.setAttribute("aria-hidden", "true");
      splash.style.opacity = "";
      splash.style.pointerEvents = "none";
      if (document.activeElement === splash) {
        try { splash.blur(); } catch (err) {}
      }
    }
    try {
      window.dispatchEvent(new CustomEvent("sunhaoran:splash-done"));
    } catch (e) {}
  }

  function sizeCanvas() {
    const rect = splash.getBoundingClientRect();
    cssW = Math.max(1, Math.round(rect.width));
    cssH = Math.max(1, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    ctx = canvas.getContext("2d", { alpha: true });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function makeBackground() {
    const off = document.createElement("canvas");
    off.width = Math.round(cssW * dpr);
    off.height = Math.round(cssH * dpr);
    const g = off.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = cssW;
    const h = cssH;

    const dark = isDarkTheme();
    const linear = g.createLinearGradient(0, 0, 0, h);
    if (dark) {
      linear.addColorStop(0, "#1c222c");
      linear.addColorStop(0.4, "#16191e");
      linear.addColorStop(0.7, "#1a1714");
      linear.addColorStop(1, "#141210");
    } else {
      linear.addColorStop(0, "#f2f2f2");
      linear.addColorStop(0.45, "#ececec");
      linear.addColorStop(1, "#e6e6e6");
    }
    g.fillStyle = linear;
    g.fillRect(0, 0, w, h);

    function blob(x, y, r, color) {
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, color);
      rg.addColorStop(1, dark ? "rgba(0,0,0,0)" : "rgba(236,236,236,0)");
      g.fillStyle = rg;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    if (dark) {
      blob(w * 0.26, h * 0.16, Math.max(w, h) * 0.48, "rgba(78, 88, 104, 0.55)");
      blob(w * 0.78, h * 0.24, Math.max(w, h) * 0.4, "rgba(62, 70, 84, 0.4)");
      blob(w * 0.52, h * 0.48, Math.max(w, h) * 0.42, "rgba(8, 8, 10, 0.45)");
      blob(w * 0.18, h * 0.7, Math.max(w, h) * 0.36, "rgba(10, 9, 8, 0.36)");
      blob(w * 0.66, h * 0.88, Math.max(w, h) * 0.52, "rgba(72, 58, 44, 0.42)");
    } else {
      blob(w * 0.26, h * 0.16, Math.max(w, h) * 0.48, "rgba(255, 255, 255, 0.7)");
      blob(w * 0.78, h * 0.24, Math.max(w, h) * 0.4, "rgba(255, 255, 255, 0.45)");
      blob(w * 0.52, h * 0.48, Math.max(w, h) * 0.42, "rgba(220, 220, 220, 0.55)");
      blob(w * 0.18, h * 0.7, Math.max(w, h) * 0.36, "rgba(210, 210, 210, 0.4)");
      blob(w * 0.66, h * 0.88, Math.max(w, h) * 0.52, "rgba(200, 200, 200, 0.35)");
    }

    const vig = g.createRadialGradient(w * 0.5, h * 0.48, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, dark ? "rgba(0,0,0,0.38)" : "rgba(0,0,0,0.06)");
    g.fillStyle = vig;
    g.fillRect(0, 0, w, h);

    const tile = 128;
    const noise = document.createElement("canvas");
    noise.width = tile;
    noise.height = tile;
    const ng = noise.getContext("2d");
    const img = ng.createImageData(tile, tile);
    let i;
    for (i = 0; i < img.data.length; i += 4) {
      const v = (dark ? 128 : 180) + (hash(i * 0.37) - 0.5) * (dark ? 52 : 40);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = dark ? 52 : 28;
    }
    ng.putImageData(img, 0, 0);
    g.save();
    g.globalCompositeOperation = dark ? "overlay" : "multiply";
    g.globalAlpha = dark ? 0.72 : 0.35;
    g.fillStyle = g.createPattern(noise, "repeat");
    g.fillRect(0, 0, w, h);
    g.restore();

    bgCanvas = off;
  }

  function measureLine(measureCtx, text, fontSize, tracking) {
    measureCtx.font = "700 " + fontSize + "px " + FONT_NAME;
    const space = fontSize * tracking;
    let total = 0;
    const widths = [];
    let i;
    for (i = 0; i < text.length; i += 1) {
      const adv = measureCtx.measureText(text[i]).width;
      widths.push(adv);
      total += adv;
      if (i < text.length - 1) total += space;
    }
    return { width: total, widths: widths, space: space };
  }

  function drawLine(drawCtx, text, widths, space, xLeft, y, strokeWidth) {
    let x = xLeft;
    let i;
    if (strokeWidth) {
      drawCtx.lineWidth = strokeWidth;
      drawCtx.strokeStyle = "#fff";
      drawCtx.lineJoin = "round";
      drawCtx.miterLimit = 2;
    }
    for (i = 0; i < text.length; i += 1) {
      if (strokeWidth) drawCtx.strokeText(text[i], x, y);
      drawCtx.fillText(text[i], x, y);
      x += widths[i] + space;
    }
  }

  function fitFontSize(measureCtx, maxW, maxH, tracking) {
    tracking = tracking == null ? 0.08 : tracking;
    let lo = 24;
    let hi = Math.min(maxW * 0.42, maxH * 0.48);
    let n;
    for (n = 0; n < 14; n += 1) {
      const mid = (lo + hi) / 2;
      const line = measureLine(measureCtx, "HAORAN", mid, tracking);
      const blockH = mid * 0.72 * 2 + mid * 0.34;
      if (line.width <= maxW && blockH <= maxH) lo = mid;
      else hi = mid;
    }
    return Math.floor(lo);
  }

  function sampleCoverage(data, width, x0, y0, x1, y1) {
    const xStart = Math.max(0, Math.floor(x0));
    const yStart = Math.max(0, Math.floor(y0));
    const xEnd = Math.min(width, Math.ceil(x1));
    const yEnd = Math.min(data.length / (width * 4) , Math.ceil(y1));
    let sum = 0;
    let count = 0;
    let max = 0;
    let y;
    let x;
    for (y = yStart; y < yEnd; y += 1) {
      for (x = xStart; x < xEnd; x += 1) {
        const a = data[(y * width + x) * 4 + 3];
        sum += a;
        count += 1;
        if (a > max) max = a;
      }
    }
    if (!count) return 0;
    return (sum / count) * 0.65 + max * 0.35;
  }

  function sampleWordDots(drawFn, originX, originY, blockW, blockH, opts) {
    opts = opts || {};
    const step = opts.cell || cell;
    const coverMin = opts.coverMin == null ? 78 : opts.coverMin;
    const halfFactor = opts.halfFactor == null ? 0.36 : opts.halfFactor;
    const scale = 2;
    const off = document.createElement("canvas");
    off.width = Math.max(1, Math.round(cssW * scale));
    off.height = Math.max(1, Math.round(cssH * scale));
    const og = off.getContext("2d", { alpha: true });
    og.setTransform(scale, 0, 0, scale, 0, 0);
    og.clearRect(0, 0, cssW, cssH);
    og.fillStyle = "#fff";
    og.imageSmoothingEnabled = true;
    drawFn(og);
    const image = og.getImageData(0, 0, off.width, off.height);
    const data = image.data;
    const iw = off.width;
    const pad = step * 0.8;
    const gridLeft = originX - pad;
    const gridTop = originY - pad * 0.35;
    const gridRight = originX + blockW + pad;
    const gridBottom = originY + blockH + pad * 0.45;
    function align(start, center, stepSize) {
      let offset = (center - start) % stepSize;
      if (offset < 0) offset += stepSize;
      return start + offset;
    }
    const startX = align(gridLeft, cssW / 2, step);
    const startY = align(gridTop, cssH / 2, step);
    const cx = cssW / 2;
    const cy = cssH / 2;
    const span = Math.max(120, Math.hypot(blockW, blockH) * 0.9);
    const next = [];
    let y;
    let x;
    let index = 0;
    for (y = startY; y <= gridBottom; y += step) {
      for (x = startX; x <= gridRight; x += step) {
        const sx = x * scale;
        const sy = y * scale;
        const half = (step * scale) * halfFactor;
        const cover = sampleCoverage(data, iw, sx - half, sy - half, sx + half, sy + half);
        if (cover < coverMin) continue;
        const dist = Math.hypot(x - cx, y - cy);
        const seed = hash(index + 1.7 + x * 0.13 + y * 0.07);
        const ring = Math.min(LIGHT_RINGS - 1, Math.floor((dist / span) * LIGHT_RINGS));
        next.push({
          x: x,
          y: y,
          seed: seed,
          ring: ring,
          delay: Math.min(
            DOT_DELAY_MAX,
            (ring / Math.max(1, LIGHT_RINGS - 1)) * DOT_DELAY_MAX + seed * 0.04
          ),
          baseSize: 1
        });
        index += 1;
      }
    }
    return next;
  }

  function buildDots() {
    /* Keep letterforms in a tight center band so they stay readable. */
    const padX = Math.max(88, Math.round(cssW * 0.26));
    const padY = Math.max(96, Math.round(cssH * 0.3));
    const boxW = cssW - padX * 2;
    const boxH = cssH - padY * 2;
    const narrow = cssW < 720;
    // Reference: generous letter spacing, two-line SUN / HAORAN serif LED.
    const tracking = narrow ? 0.1 : 0.08;

    const probe = document.createElement("canvas").getContext("2d");
    const fontSize = fitFontSize(probe, boxW, boxH, tracking);
    const lineGap = fontSize * 0.28;
    const cap = fontSize * 0.72;
    // Denser grid (~3–5 dots across stems), matching the reference matrix.
    const cellsForCap = narrow ? 9 : 11;
    cell = Math.round(cap / cellsForCap);
    cell = Math.max(narrow ? 5 : 7, Math.min(cell, 16));
    // Slightly fuller dots for readability in the shorter hold.
    radius = cell * (narrow ? 0.36 : 0.37);

    const sun = measureLine(probe, "SUN", fontSize, tracking);
    const hao = measureLine(probe, "HAORAN", fontSize, tracking);
    const blockW = Math.max(sun.width, hao.width);
    const blockH = cap * 2 + lineGap;
    const originX = Math.round((cssW - blockW) / 2);
    const originY = Math.round((cssH - blockH) / 2);
    const sunX = originX + (blockW - sun.width) / 2;
    const haoX = originX + (blockW - hao.width) / 2;
    const baseline1 = originY + cap;
    const baseline2 = originY + cap + lineGap + cap;
    const strokeWidth = Math.max(0.8, fontSize * (narrow ? 0.028 : 0.042));

    nameDots = sampleWordDots(function (og) {
      og.font = "700 " + fontSize + "px " + FONT_NAME;
      og.textAlign = "left";
      og.textBaseline = "alphabetic";
      drawLine(og, "SUN", sun.widths, sun.space, sunX, baseline1, strokeWidth);
      drawLine(og, "HAORAN", hao.widths, hao.space, haoX, baseline2, strokeWidth);
    }, originX, originY, blockW, blockH, {
      cell: cell,
      coverMin: 70,
      halfFactor: 0.33
    });
    nameRadius = radius;

    // Same serif as the name (matches reference), but denser sampling so one-line
    // PORTFOLIO keeps ~3–4 dots across each stem.
    const portTrack = narrow ? 0.1 : 0.08;
    let portSize = Math.min(fontSize * 0.92, boxH * 0.36);
    let port = measureLine(probe, "PORTFOLIO", portSize, portTrack);
    let guard = 0;
    while (port.width > boxW * 0.94 && portSize > 36 && guard < 40) {
      portSize -= 2;
      port = measureLine(probe, "PORTFOLIO", portSize, portTrack);
      guard += 1;
    }
    const portCap = portSize * 0.72;
    const portCell = Math.max(
      narrow ? 5 : 7,
      Math.min(cell, Math.round(portCap / (narrow ? 11 : 13)))
    );
    const portOriginX = Math.round((cssW - port.width) / 2);
    const portOriginY = Math.round((cssH - portCap) / 2);
    const portBaseline = portOriginY + portCap;
    const portStroke = Math.max(0.7, portSize * (narrow ? 0.028 : 0.04));
    portDots = sampleWordDots(function (og) {
      og.font = "700 " + portSize + "px " + FONT_NAME;
      og.textAlign = "left";
      og.textBaseline = "alphabetic";
      drawLine(og, "PORTFOLIO", port.widths, port.space, portOriginX, portBaseline, portStroke);
    }, portOriginX, portOriginY, port.width, portCap, {
      cell: portCell,
      coverMin: 64,
      halfFactor: 0.34
    });
    portRadius = portCell * (narrow ? 0.355 : 0.37);

    wordCx = cssW / 2;
    wordCy = cssH / 2;
    radius = nameRadius;
    dots = nameDots;
    flavourDots();
    layoutsReady = false;
    blockGrids = [];
  }

  function lerp(a, b, k) {
    return a + (b - a) * k;
  }

  function parseHex(hex) {
    const h = String(hex || "").replace("#", "");
    if (h.length !== 6) return [160, 160, 160];
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16)
    ];
  }

  function mixHex(a, b, t) {
    t = Math.min(1, Math.max(0, t));
    const A = parseHex(a);
    const B = parseHex(b);
    return (
      "rgb(" +
      Math.round(A[0] + (B[0] - A[0]) * t) +
      "," +
      Math.round(A[1] + (B[1] - A[1]) * t) +
      "," +
      Math.round(A[2] + (B[2] - A[2]) * t) +
      ")"
    );
  }

  function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = 0;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
    return [h, s, l];
  }

  function hslToRgb(h, s, l) {
    function hue2rgb(p, q, t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    let r;
    let g;
    let b;
    if (s === 0) {
      r = g = b = l;
    } else {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1 / 3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }

  function highPurityHex(hex, dark) {
    const rgb = parseHex(hex);
    const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    let s = hsl[1];
    let l = hsl[2];
    if (s < 0.08) {
      /* Gray swatch: keep neutral but lift for LED pop. */
      l = dark ? Math.min(0.78, l + 0.28) : Math.max(0.28, l - 0.08);
    } else {
      s = Math.min(1, s * 1.45 + 0.18);
      if (dark) l = Math.min(0.62, Math.max(0.42, l + 0.14));
      else l = Math.max(0.32, Math.min(0.52, l - 0.04));
    }
    const out = hslToRgb(hsl[0], s, l);
    return (
      "#" +
      ((1 << 24) + (out[0] << 16) + (out[1] << 8) + out[2]).toString(16).slice(1)
    );
  }

  function projectAccentPalette() {
    const dark = isDarkTheme();
    /* Drop near-gray Meridian swatch — chroma only, so accents stay vivid. */
    const chroma = ["#6fbf3a", "#c4a265", "#3d7a52", "#2f5f8a"];
    return chroma.map(function (hex) {
      return highPurityHex(hex, dark);
    });
  }

  function neonAccentPalette(forBurst) {
    const dark = isDarkTheme();
    /* Keep fluorescent chroma high; only slight soften so it stays vivid, not harsh. */
    return NEON_SWATCHES.map(function (hex) {
      if (dark) return mixHex(hex, "#0a0a0a", forBurst ? 0.04 : 0.08);
      return mixHex(hex, "#111111", forBurst ? 0.1 : 0.16);
    });
  }

  function pickAccentColor(seedKey, forBurst) {
    const neons = neonAccentPalette(!!forBurst);
    const projects = projectAccentPalette();
    const neonShare = forBurst ? BURST_NEON_OF_COLOR : HOLD_NEON_OF_COLOR;
    const useNeon = hash(seedKey + 50.1) < neonShare;
    const pool = useNeon ? neons : projects;
    if (!pool.length) return null;
    const idx = Math.floor(hash(seedKey + 51.7) * pool.length) % pool.length;
    return { color: pool[idx], neon: useNeon };
  }

  function easeInOut(t) {
    t = Math.min(1, Math.max(0, t));
    return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
  }

  function flavourDots() {
    const n = dots.length;
    let i;
    let j;
    for (i = 0; i < n; i += 1) {
      const dot = dots[i];
      const roll = hash(dot.seed * 13.7 + 2.3);
      // Reference LED board: many active twinkles, fewer deep sparks.
      if (roll < 0.18) dot.role = "spark";
      else if (roll < 0.55) dot.role = "twinkle";
      else dot.role = "steady";
      dot.baseSize = 1;
      dot.sizeReady = true;
      // Static per-dot brightness bias — matches the uneven LED matrix frames.
      const levelRoll = hash(dot.seed + 3.9);
      dot.level = 0.52 + Math.pow(levelRoll, 0.85) * 0.48;
      // Continuous dual-frequency shimmer (living LED, not a flat hold).
      dot.shimFreq = 0.55 + hash(dot.seed + 4.2) * 1.35;
      dot.shimFreq2 = 1.1 + hash(dot.seed + 8.8) * 2.2;
      dot.shimPhase = hash(dot.seed + 1.1) * Math.PI * 2;
      dot.shimAmp =
        dot.role === "steady" ? 0.22 : dot.role === "spark" ? 0.42 : 0.32;
      dot.event = null;
      dot.eventCount = 0;
      // Fire early so blinks read during the short settled window.
      const firstWindow = dot.role === "spark" ? 0.45 : dot.role === "twinkle" ? 0.7 : 1.05;
      dot.nextEvent = 0.08 + hash(dot.seed + 6.4) * firstWindow;
      dot.neighbors = [];
      /* ~22% accents while letters stay readable; ~half of those are neon. */
      const holdRoll = hash(dot.seed + 44.8);
      if (holdRoll < HOLD_COLOR_SHARE) {
        const picked = pickAccentColor(dot.seed + 48.3, false);
        dot.holdColor = picked ? picked.color : null;
        dot.holdNeon = !!(picked && picked.neon);
      } else {
        dot.holdColor = null;
        dot.holdNeon = false;
      }
    }
    const limit = cell * 1.7;
    const lim2 = limit * limit;
    for (i = 0; i < n; i += 1) {
      for (j = i + 1; j < n; j += 1) {
        const dx = dots[i].x - dots[j].x;
        const dy = dots[i].y - dots[j].y;
        if (dx * dx + dy * dy <= lim2) {
          dots[i].neighbors.push(j);
          dots[j].neighbors.push(i);
        }
      }
    }
  }

  function countDeepEvents() {
    let n = 0;
    let i;
    for (i = 0; i < dots.length; i += 1) {
      const e = dots[i].event;
      if (e && e.floor < 0.22) n += 1;
    }
    return n;
  }

  function startEvent(dot, t, echoFloor) {
    const seed = hash(dot.seed + (dot.eventCount + 1) * 9.17 + Math.floor(t * 20) * 0.07);
    const seed2 = hash(dot.seed + 21.3 + dot.eventCount * 4.4);
    const role = echoFloor != null ? "echo" : dot.role;
    let floor;
    let down;
    let hold;
    let up;
    let gapMin;
    let gapMax;
    if (role === "spark") {
      // Nearly off, then snap back — the deep blinks in the reference.
      floor = 0.02 + seed * 0.12;
      down = 0.06 + seed2 * 0.07;
      hold = 0.05 + seed * 0.1;
      up = 0.1 + seed2 * 0.12;
      gapMin = 0.28;
      gapMax = 0.85;
    } else if (role === "twinkle") {
      floor = 0.18 + seed * 0.28;
      down = 0.07 + seed2 * 0.08;
      hold = 0.04 + seed * 0.08;
      up = 0.1 + seed2 * 0.1;
      gapMin = 0.18;
      gapMax = 0.62;
    } else if (role === "echo") {
      floor = echoFloor;
      down = 0.06 + seed2 * 0.06;
      hold = 0.03 + seed * 0.05;
      up = 0.08 + seed2 * 0.08;
      gapMin = 0.35;
      gapMax = 0.9;
    } else {
      floor = 0.45 + seed * 0.28;
      down = 0.1 + seed2 * 0.1;
      hold = 0.04 + seed * 0.06;
      up = 0.12 + seed2 * 0.1;
      gapMin = 0.45;
      gapMax = 1.15;
    }
    if (role === "spark" && countDeepEvents() >= Math.max(6, Math.floor(dots.length * 0.14))) {
      dot.nextEvent = t + 0.12 + seed * 0.22;
      return;
    }
    dot.event = { t0: t, down: down, hold: hold, up: up, floor: floor };
    dot.eventCount += 1;
    dot.nextEvent = t + down + hold + up + gapMin + seed * (gapMax - gapMin);
    if (role === "spark" && dot.neighbors && dot.neighbors.length) {
      const pick = dot.neighbors[Math.floor(seed2 * dot.neighbors.length) % dot.neighbors.length];
      const other = dots[pick];
      if (other && !other.event) startEvent(other, t, 0.28 + seed * 0.22);
    }
  }

  function flickerGain(dot, t, canEvent) {
    // Dual sine + base level = uneven LED board at any frozen frame.
    const shim = Math.sin(t * dot.shimFreq * Math.PI * 2 + dot.shimPhase);
    const shim2 = Math.sin(t * dot.shimFreq2 * Math.PI * 2 + dot.shimPhase * 1.7);
    let gain = 1 - dot.shimAmp * (0.5 + 0.38 * shim + 0.12 * shim2);
    gain *= dot.level;
    if (!canEvent) return gain;
    if (!dot.event && t >= dot.nextEvent) startEvent(dot, t, null);
    const e = dot.event;
    if (!e) return gain;
    const td = t - e.t0;
    const mid = e.down + e.hold;
    const end = mid + e.up;
    let ev = 1;
    if (td < e.down) ev = lerp(1, e.floor, easeInOut(td / e.down));
    else if (td < mid) ev = e.floor;
    else if (td < end) ev = lerp(e.floor, 1, easeInOut((td - mid) / e.up));
    else {
      dot.event = null;
      ev = 1;
    }
    return Math.max(0.02, gain * ev);
  }


  function holdRequested() {
    const at = window.__sunhaoranSplashHoldAt;
    if (at === "name" || at === "disperse" || at === "blocks" || at === "blocks2") return at;
    if (window.__sunhaoranSplashHold) return "name";
    return "";
  }

  function enterPhase(next, ts) {
    phase = next;
    phaseStart = ts;
    phaseT = 0;
    if (next === "intro") {
      dots = nameDots;
      radius = nameRadius;
      flavourDots();
    }
    if (next === "portfolio") {
      dots = portDots;
      radius = portRadius;
      flavourDots();
      splash.classList.remove("is-settled");
    }
    if (next === "burst") radius = nameRadius;
    if (next === "burst2") radius = portRadius;
    if (next === "burst" || next === "burst2" || next === "gather" || next === "blocks") {
      splash.classList.remove("is-settled");
    }
    if (next === "burst") prepareBurst(false);
    if (next === "burst2") prepareBurst(true);
    if (next === "gather") prepareGather();
    if (next === "blocks") ensureLayouts();
  }

  function unitSize() {
    const narrow = cssW < 720;
    return Math.max(narrow ? 22 : 28, Math.round(Math.min(cssW, cssH) / (narrow ? 16 : 24)));
  }

  function gridMetrics() {
    const u = unitSize();
    return {
      u: u,
      cols: Math.max(8, Math.floor(cssW / u)),
      rows: Math.max(10, Math.floor(cssH / u)),
      narrow: cssW < 720
    };
  }

  function clusterPlan(seedKey, narrow) {
    const targets = [];
    if (narrow) {
      targets.push(30 + Math.floor(hash(seedKey + 0.41) * 20));
      if (hash(seedKey + 0.77) > 0.72) {
        targets.push(16 + Math.floor(hash(seedKey + 1.9) * 10));
      } else {
        targets.push(8 + Math.floor(hash(seedKey + 1.41) * 10));
      }
      targets.push(5 + Math.floor(hash(seedKey + 2.41) * 6));
    } else {
      targets.push(52 + Math.floor(hash(seedKey + 0.41) * 26));
      if (hash(seedKey + 0.77) > 0.62) {
        targets.push(24 + Math.floor(hash(seedKey + 1.9) * 16));
      } else {
        targets.push(10 + Math.floor(hash(seedKey + 1.41) * 12));
      }
      targets.push(6 + Math.floor(hash(seedKey + 2.41) * 7));
      if (hash(seedKey + 0.19) > 0.42) {
        targets.push(5 + Math.floor(hash(seedKey + 3.41) * 6));
      }
    }
    return targets;
  }

  function inVoid(c, r, cols, rows, mode) {
    const nx = c / cols;
    const ny = r / rows;
    if (mode === 0) return nx < 0.42;
    if (mode === 1) return nx > 0.58;
    if (mode === 2) return ny < 0.40;
    if (mode === 3) return ny > 0.60;
    if (mode === 4) return nx < 0.48 && ny < 0.48;
    return nx > 0.52 && ny > 0.52;
  }

  function pickPositions(seedKey, cols, rows, targets) {
    const mode = Math.floor(hash(seedKey + 0.31) * 6);
    const placed = [];
    let k;
    for (k = 0; k < targets.length; k += 1) {
      const target = targets[k];
      const span = Math.max(3, Math.floor(Math.sqrt(target) * 1.15));
      let margin = Math.max(1, Math.min(span, Math.floor(Math.min(cols, rows) / 5)));
      if (target < 16) margin = 1;
      const minBase = 2 + Math.floor(Math.sqrt(target) * 0.55);
      let found = null;
      let attempt;
      for (attempt = 0; attempt < 70; attempt += 1) {
        const rangeC = Math.max(1, cols - margin * 2);
        const rangeR = Math.max(1, rows - margin * 2);
        let c = margin + Math.floor(hash(seedKey + k * 3.17 + attempt * 0.73) * rangeC);
        let r = margin + Math.floor(hash(seedKey + k * 5.71 + attempt * 1.11) * rangeR);
        c = Math.max(0, Math.min(cols - 2, c));
        r = Math.max(0, Math.min(rows - 2, r));
        const voidAllow = target < 12 ? 0.22 : 0.1;
        if (inVoid(c, r, cols, rows, mode) && hash(seedKey + k + attempt * 0.17) > voidAllow) continue;
        if (placed.length === 3) {
          const quads = {};
          let p;
          for (p = 0; p < placed.length; p += 1) {
            quads[(placed[p].c < cols / 2 ? 0 : 1) + "," + (placed[p].r < rows / 2 ? 0 : 1)] = true;
          }
          quads[(c < cols / 2 ? 0 : 1) + "," + (r < rows / 2 ? 0 : 1)] = true;
          if (Object.keys(quads).length >= 4) continue;
        }
        let ok = true;
        let p;
        for (p = 0; p < placed.length; p += 1) {
          const dx = c - placed[p].c;
          const dy = r - placed[p].r;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const gap = minBase + Math.floor(Math.sqrt(placed[p].target) * 0.5) + Math.floor(hash(seedKey + k * 11 + attempt) * 4) - 1;
          if (dist < gap) {
            ok = false;
            break;
          }
        }
        if (ok) {
          found = { c: c, r: r };
          break;
        }
      }
      if (!found) {
        for (attempt = 0; attempt < 50; attempt += 1) {
          const c = 1 + Math.floor(hash(seedKey + 40 + k + attempt) * Math.max(1, cols - 3));
          const r = 1 + Math.floor(hash(seedKey + 80 + k + attempt) * Math.max(1, rows - 3));
          let ok = true;
          let p;
          for (p = 0; p < placed.length; p += 1) {
            const dx = c - placed[p].c;
            const dy = r - placed[p].r;
            if (Math.sqrt(dx * dx + dy * dy) < 3) {
              ok = false;
              break;
            }
          }
          if (ok) {
            found = { c: c, r: r };
            break;
          }
        }
      }
      if (!found) found = { c: 1 + k * 3, r: 1 + k * 3 };
      placed.push({ c: found.c, r: found.r, target: target });
    }
    return placed;
  }

  function cellsConnected(cells) {
    const n = cells.length;
    if (n <= 1) return true;
    const set = {};
    let i;
    for (i = 0; i < n; i += 1) set[cells[i][0] + "," + cells[i][1]] = true;
    const stack = [[cells[0][0], cells[0][1]]];
    const seen = {};
    seen[cells[0][0] + "," + cells[0][1]] = true;
    let count = 1;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (stack.length) {
      const cur = stack.pop();
      let d;
      for (d = 0; d < 4; d += 1) {
        const nc = cur[0] + dirs[d][0];
        const nr = cur[1] + dirs[d][1];
        const key = nc + "," + nr;
        if (!set[key] || seen[key]) continue;
        seen[key] = true;
        count += 1;
        stack.push([nc, nr]);
      }
    }
    return count === n;
  }

  function enclosedHoles(cells, cols, rows) {
    const solid = {};
    let i;
    for (i = 0; i < cells.length; i += 1) solid[cells[i][0] + "," + cells[i][1]] = true;
    const outside = {};
    const stack = [];
    let c;
    let r;
    for (c = -1; c <= cols; c += 1) {
      stack.push([c, -1]);
      stack.push([c, rows]);
    }
    for (r = 0; r < rows; r += 1) {
      stack.push([-1, r]);
      stack.push([cols, r]);
    }
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (stack.length) {
      const cur = stack.pop();
      let d;
      for (d = 0; d < 4; d += 1) {
        const nc = cur[0] + dirs[d][0];
        const nr = cur[1] + dirs[d][1];
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const key = nc + "," + nr;
        if (solid[key] || outside[key]) continue;
        outside[key] = true;
        stack.push([nc, nr]);
      }
    }
    const holes = [];
    for (r = 0; r < rows; r += 1) {
      for (c = 0; c < cols; c += 1) {
        const key = c + "," + r;
        if (!solid[key] && !outside[key]) holes.push([c, r]);
      }
    }
    return holes;
  }

  function growCluster(occ, reserved, cols, rows, ac, ar, target, seedKey, k) {
    const cells = [];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    function blocked(c, r) {
      return c < 0 || r < 0 || c >= cols || r >= rows || reserved[r * cols + c] || occ[r * cols + c];
    }

    function addCell(c, r) {
      if (blocked(c, r)) return false;
      occ[r * cols + c] = 1;
      cells.push([c, r]);
      return true;
    }

    function neigh4(c, r) {
      let n = 0;
      let d;
      for (d = 0; d < 4; d += 1) {
        const nc = c + dirs[d][0];
        const nr = r + dirs[d][1];
        if (nc >= 0 && nr >= 0 && nc < cols && nr < rows && occ[nr * cols + nc]) n += 1;
      }
      return n;
    }

    function fillHoles() {
      const holes = enclosedHoles(cells, cols, rows);
      let i;
      for (i = 0; i < holes.length; i += 1) {
        const c = holes[i][0];
        const r = holes[i][1];
        if (reserved[r * cols + c]) continue;
        if (!occ[r * cols + c]) {
          occ[r * cols + c] = 1;
          cells.push([c, r]);
        }
      }
    }

    function tryRemove(c, r, minKeep) {
      if (cells.length <= minKeep) return false;
      const idx = r * cols + c;
      occ[idx] = 0;
      const trial = [];
      let i;
      for (i = 0; i < cells.length; i += 1) {
        if (cells[i][0] !== c || cells[i][1] !== r) trial.push(cells[i]);
      }
      if (trial.length && cellsConnected(trial) && !enclosedHoles(trial, cols, rows).length) {
        cells.length = 0;
        for (i = 0; i < trial.length; i += 1) cells.push(trial[i]);
        return true;
      }
      occ[idx] = 1;
      return false;
    }

    let sw = 2 + Math.floor(hash(seedKey + k * 9.1) * 2);
    let sh = 2 + Math.floor(hash(seedKey + k * 7.4) * 2);
    if (target >= 40) {
      sw = 3 + Math.floor(hash(seedKey + k * 9.1) * 2);
      sh = 3 + Math.floor(hash(seedKey + k * 7.4) * 2);
    }
    ac = Math.min(Math.max(0, ac), Math.max(0, cols - sw));
    ar = Math.min(Math.max(0, ar), Math.max(0, rows - sh));
    let r;
    let c;
    for (r = 0; r < sh; r += 1) {
      for (c = 0; c < sw; c += 1) addCell(ac + c, ar + r);
    }
    if (cells.length >= 4 && hash(seedKey + k * 2.2) > 0.62) {
      const corners = [[ac, ar], [ac + sw - 1, ar], [ac, ar + sh - 1], [ac + sw - 1, ar + sh - 1]];
      const ch = corners[Math.floor(hash(seedKey + k * 3.3) * 4) % 4];
      tryRemove(ch[0], ch[1], 3);
    }

    let tries = 0;
    while (cells.length < target && tries < target * 25) {
      tries += 1;
      if (!cells.length) break;
      let sx = 0;
      let sy = 0;
      let i;
      for (i = 0; i < cells.length; i += 1) {
        sx += cells[i][0];
        sy += cells[i][1];
      }
      const cx = sx / cells.length;
      const cy = sy / cells.length;
      const cand = [];
      const seen = {};
      for (i = 0; i < cells.length; i += 1) {
        let d;
        for (d = 0; d < 4; d += 1) {
          const nc = cells[i][0] + dirs[d][0];
          const nr = cells[i][1] + dirs[d][1];
          const key = nc + "," + nr;
          if (seen[key] || blocked(nc, nr)) continue;
          seen[key] = true;
          const nv = neigh4(nc, nr);
          const dist2 = (nc - cx) * (nc - cx) + (nr - cy) * (nr - cy);
          const jitter = hash(seedKey + k * 13 + nc * 0.37 + nr * 0.71 + tries * 0.11);
          let score = nv * 3.4 - dist2 * 0.45 + jitter * 1.1;
          if (nv === 1) score -= 0.8;
          cand.push({ score: score, c: nc, r: nr });
        }
      }
      if (!cand.length) break;
      cand.sort(function (a, b) { return b.score - a.score; });
      const topN = Math.min(3, cand.length);
      const pick = cand[Math.floor(hash(seedKey + tries * 1.9 + k) * topN)];
      addCell(pick.c, pick.r);
    }

    fillHoles();
    const minKeep = Math.max(4, Math.floor(target * 0.72));
    let n;
    for (n = 0; n < 7; n += 1) {
      if (hash(seedKey + k * 17 + n * 4.1) > 0.4) {
        const peri = [];
        let i;
        for (i = 0; i < cells.length; i += 1) {
          const nv = neigh4(cells[i][0], cells[i][1]);
          if (nv >= 1 && nv <= 3) peri.push({ nv: nv, c: cells[i][0], r: cells[i][1] });
        }
        if (peri.length) {
          peri.sort(function (a, b) { return a.nv - b.nv; });
          const idx = Math.floor(hash(seedKey + n * 8.8 + k) * Math.min(5, peri.length));
          tryRemove(peri[idx].c, peri[idx].r, minKeep);
        }
      }
      if (hash(seedKey + k * 19 + n * 3.2) > 0.36 && cells.length) {
        let sx = 0;
        let sy = 0;
        let i;
        for (i = 0; i < cells.length; i += 1) {
          sx += cells[i][0];
          sy += cells[i][1];
        }
        const cx = sx / cells.length;
        const cy = sy / cells.length;
        const tabs = [];
        for (i = 0; i < cells.length; i += 1) {
          let d;
          for (d = 0; d < 4; d += 1) {
            const nc = cells[i][0] + dirs[d][0];
            const nr = cells[i][1] + dirs[d][1];
            if (blocked(nc, nr)) continue;
            const nv = neigh4(nc, nr);
            const score = (nv === 2 ? 2.2 : nv === 1 ? 1.4 : 0.6) - 0.1 * ((nc - cx) * (nc - cx) + (nr - cy) * (nr - cy)) + hash(seedKey + nc + nr + n) * 0.4;
            tabs.push({ score: score, c: nc, r: nr });
          }
        }
        if (tabs.length) {
          tabs.sort(function (a, b) { return b.score - a.score; });
          const pick = tabs[Math.floor(hash(seedKey + n * 5.5 + k) * Math.min(3, tabs.length))];
          addCell(pick.c, pick.r);
        }
      }
      fillHoles();
    }

    const rowMap = {};
    const colMap = {};
    let i;
    for (i = 0; i < cells.length; i += 1) {
      const cc = cells[i][0];
      const rr = cells[i][1];
      if (!rowMap[rr]) rowMap[rr] = [];
      rowMap[rr].push(cc);
      if (!colMap[cc]) colMap[cc] = [];
      colMap[cc].push(rr);
    }
    function collectRuns(map, horizontal) {
      const out = [];
      const keys = Object.keys(map);
      let ki;
      for (ki = 0; ki < keys.length; ki += 1) {
        const axis = +keys[ki];
        const vals = map[axis].slice().sort(function (a, b) { return a - b; });
        let start = vals[0];
        let prev = vals[0];
        let vi;
        for (vi = 1; vi <= vals.length; vi += 1) {
          const v = vi < vals.length ? vals[vi] : null;
          if (v !== null && v === prev + 1) {
            prev = v;
            continue;
          }
          if (prev - start + 1 >= 5) {
            const mid = start + Math.floor((prev - start) / 2);
            out.push(horizontal ? [mid, axis] : [axis, mid]);
          }
          if (v !== null) {
            start = v;
            prev = v;
          }
        }
      }
      return out;
    }
    const bites = collectRuns(rowMap, true).concat(collectRuns(colMap, false));
    for (i = 0; i < bites.length; i += 1) {
      const bc = bites[i][0];
      const br = bites[i][1];
      if (hash(seedKey + bc * 0.3 + br * 0.7 + k) < 0.28) continue;
      tryRemove(bc, br, minKeep);
    }
    fillHoles();

    const ones = [];
    for (i = 0; i < cells.length; i += 1) {
      if (neigh4(cells[i][0], cells[i][1]) === 1) ones.push([cells[i][0], cells[i][1]]);
    }
    ones.sort(function (a, b) {
      return hash(seedKey + a[0] * 1.3 + a[1] * 2.1 + k) - hash(seedKey + b[0] * 1.3 + b[1] * 2.1 + k);
    });
    while (ones.length > 2 && cells.length > minKeep) {
      const tab = ones.pop();
      if (!tryRemove(tab[0], tab[1], minKeep)) break;
    }

    // If the mass is still too boxy, force a few more edge jogs.
    function bboxFill() {
      if (!cells.length) return 1;
      let minC = cells[0][0];
      let maxC = cells[0][0];
      let minR = cells[0][1];
      let maxR = cells[0][1];
      let j;
      for (j = 1; j < cells.length; j += 1) {
        if (cells[j][0] < minC) minC = cells[j][0];
        if (cells[j][0] > maxC) maxC = cells[j][0];
        if (cells[j][1] < minR) minR = cells[j][1];
        if (cells[j][1] > maxR) maxR = cells[j][1];
      }
      return cells.length / ((maxC - minC + 1) * (maxR - minR + 1));
    }
    let guard = 0;
    while (bboxFill() > 0.74 && guard < 6) {
      guard += 1;
      const peri = [];
      for (i = 0; i < cells.length; i += 1) {
        const nv = neigh4(cells[i][0], cells[i][1]);
        if (nv === 2 || nv === 3) peri.push(cells[i]);
      }
      if (!peri.length) break;
      const pick = peri[Math.floor(hash(seedKey + k * 29 + guard) * peri.length)];
      if (!tryRemove(pick[0], pick[1], minKeep)) break;
      // add a tab on another side so the bite is a notch, not just a shrink
      const tabs = [];
      for (i = 0; i < cells.length; i += 1) {
        let d;
        for (d = 0; d < 4; d += 1) {
          const nc = cells[i][0] + dirs[d][0];
          const nr = cells[i][1] + dirs[d][1];
          if (!blocked(nc, nr)) tabs.push([nc, nr]);
        }
      }
      if (tabs.length) {
        const t = tabs[Math.floor(hash(seedKey + k * 31 + guard) * tabs.length)];
        addCell(t[0], t[1]);
      }
      fillHoles();
    }
    return cells;
  }

  function blockColor(index) {
    return PALETTE[Math.max(0, (index || 1) - 1) % PALETTE.length];
  }

  function rectsFromOcc(occ, color, cols, rows, u) {
    const rects = [];
    const inset = u * CELL_GAP * 0.5;
    const side = u * (1 - CELL_GAP);
    let r;
    let c;
    for (r = 0; r < rows; r += 1) {
      for (c = 0; c < cols; c += 1) {
        const idx = r * cols + c;
        if (!occ[idx]) continue;
        rects.push({
          x: c * u + inset,
          y: r * u + inset,
          w: side,
          h: side,
          color: blockColor(color ? color[idx] : 1)
        });
      }
    }
    return rects;
  }

  function makeLayout(seedKey, metrics) {
    const u = metrics.u;
    const cols = metrics.cols;
    const rows = metrics.rows;
    const narrow = metrics.narrow;
    const occ = new Uint8Array(cols * rows);
    const color = new Uint8Array(cols * rows);
    const reserved = new Uint8Array(cols * rows);
    const anchors = pickPositions(seedKey, cols, rows, clusterPlan(seedKey, narrow));
    const usedColor = {};
    let k;
    for (k = 0; k < anchors.length; k += 1) {
      const ac = anchors[k].c;
      const ar = anchors[k].r;
      const target = anchors[k].target;
      const cells = growCluster(occ, reserved, cols, rows, ac, ar, target, seedKey, k);
      let ci = Math.floor(hash(seedKey + k * 4.17) * PALETTE.length);
      let guard = 0;
      while (usedColor[ci] && guard < PALETTE.length) {
        ci = (ci + 1) % PALETTE.length;
        guard += 1;
      }
      usedColor[ci] = true;
      const paint = ci + 1;
      let i;
      for (i = 0; i < cells.length; i += 1) {
        color[cells[i][1] * cols + cells[i][0]] = paint;
        let dc;
        let dr;
        for (dc = -1; dc <= 1; dc += 1) {
          for (dr = -1; dr <= 1; dr += 1) {
            const nc = cells[i][0] + dc;
            const nr = cells[i][1] + dr;
            if (nc >= 0 && nr >= 0 && nc < cols && nr < rows) reserved[nr * cols + nc] = 1;
          }
        }
      }
    }
    if (hash(seedKey + 99) > 0.35) {
      let tries = 0;
      while (tries < 40) {
        tries += 1;
        const c = Math.floor(hash(seedKey + 80 + tries) * cols);
        const r = Math.floor(hash(seedKey + 110 + tries) * rows);
        if (reserved[r * cols + c] || occ[r * cols + c]) continue;
        occ[r * cols + c] = 1;
        color[r * cols + c] = 1 + Math.floor(hash(seedKey + 7.7 + tries) * PALETTE.length);
        break;
      }
    }
    return { occ: occ, color: color, cols: cols, rows: rows, u: u, rects: rectsFromOcc(occ, color, cols, rows, u) };
  }

  function ensureLayouts() {
    if (layoutsReady && blockLayouts.length && blockGrids.length) return;
    const metrics = gridMetrics();
    const seeds = [2.07, 5.61, 9.13];
    blockLayouts = [];
    blockGrids = [];
    let i;
    for (i = 0; i < seeds.length; i += 1) {
      const built = makeLayout(seeds[i], metrics);
      blockLayouts.push(built.rects);
      blockGrids.push(built);
    }
    layoutsReady = true;
  }

  function layeredAlpha(rect, t, role) {
    const seed = hash((rect.x || 1) * 0.13 + (rect.y || 1) * 0.07 + (rect.color || "").length * 0.31);
    const layer = seed;
    const wave = 0.55 + 0.45 * Math.sin(t * (1.2 + layer * 1.8) + layer * Math.PI * 2);
    if (role === "hold") return 0.42 + layer * 0.5 * wave;
    if (role === "out") {
      const early = easeOut(Math.min(1, Math.max(0, (t - layer * 0.35) / 0.65)));
      return (0.35 + layer * 0.65) * (1 - early * 0.92) * (0.7 + 0.3 * wave);
    }
    if (role === "in") {
      const late = easeOut(Math.min(1, Math.max(0, (t - (1 - layer) * 0.4) / 0.6)));
      return (0.28 + layer * 0.72) * late * (0.65 + 0.35 * wave);
    }
    return 0.45 + layer * 0.55 * wave;
  }

  function withRectAlpha(src, t, role, scale) {
    const rects = [];
    const k = scale == null ? 1 : scale;
    let i;
    for (i = 0; i < src.length; i += 1) {
      const r = src[i];
      const a = layeredAlpha(r, t, role);
      if (a < 0.03) continue;
      rects.push({
        x: r.x + r.w * (1 - k) / 2,
        y: r.y + r.h * (1 - k) / 2,
        w: r.w * k,
        h: r.h * k,
        color: r.color,
        alpha: a
      });
    }
    return rects;
  }

  function rectsAtMorph(t) {
    ensureLayouts();
    const n = blockGrids.length;
    if (!n) return [];
    const u = Math.min(0.999, Math.max(0, t / Math.max(0.001, MORPH)));
    if (n === 1) return withRectAlpha(blockGrids[0].rects || [], u, "hold", 1);
    const segs = n - 1;
    const scaled = u * segs;
    const i = Math.min(segs - 1, Math.floor(scaled));
    const local = scaled - i;
    const hold = 0.18;
    if (local <= hold) {
      return withRectAlpha(blockGrids[i].rects || [], local / Math.max(0.001, hold), "hold", 1);
    }
    const morphLocal = (local - hold) / Math.max(0.001, 1 - hold);
    const outA = withRectAlpha(blockGrids[i].rects || [], morphLocal, "out", 1 - morphLocal * 0.18);
    const inB = withRectAlpha(blockGrids[i + 1].rects || [], morphLocal, "in", 0.78 + morphLocal * 0.22);
    return outA.concat(inB);
  }

  function prepareBurst(toBlocks) {
    const span = Math.min(cssW, cssH);
    let i;
    for (i = 0; i < dots.length; i += 1) {
      const dot = dots[i];
      const h1 = hash(dot.seed + 3.2);
      const h2 = hash(dot.seed + 11.1);
      const h3 = hash(dot.seed + 14.6);
      const h4 = hash(dot.seed + 19.4);
      const h5 = hash(dot.seed + 23.8);
      const h6 = hash(dot.seed + 28.1);
      const hColor = hash(dot.seed + 31.7);
      /* ~45% colored on scatter; neon majority among those. */
      if (hColor < BURST_COLOR_SHARE) {
        const picked = pickAccentColor(dot.seed + 37.2, true);
        dot.burstColor = picked ? picked.color : null;
        dot.burstNeon = !!(picked && picked.neon);
        dot.burstColorAmt = (dot.burstNeon ? 0.78 : 0.66) + hash(dot.seed + 41.1) * 0.22;
      } else {
        dot.burstColor = null;
        dot.burstNeon = false;
        dot.burstColorAmt = 0;
      }
      const ang0 = Math.atan2(dot.y - wordCy, dot.x - wordCx);
      let ang;
      if (h1 < 0.3) ang = h2 * Math.PI * 2;
      else if (h1 < 0.68) ang = ang0 + (h4 - 0.5) * 2.1;
      else ang = ang0 + (h4 - 0.5) * 0.85 + (h5 - 0.5) * 0.5;

      /* Keep scatter near the word — avoid filling the full viewport width. */
      let distScale;
      if (h2 < 0.25) distScale = 0.03 + h3 * 0.045;
      else if (h2 < 0.6) distScale = 0.055 + h3 * 0.07;
      else if (h2 < 0.85) distScale = 0.09 + h3 * 0.08;
      else distScale = 0.12 + h3 * 0.1;
      const dist = distScale * span;
      const perp = ang + Math.PI * 0.5 + (h6 - 0.5) * 0.55;
      const drift = (0.03 + h5 * 0.16) * span * (h1 < 0.5 ? 1 : -1);

      const peakX = dot.x + Math.cos(ang) * dist;
      const peakY = dot.y + Math.sin(ang) * dist;
      dot.peakX = peakX;
      dot.peakY = peakY;
      dot.driftX = Math.cos(perp) * drift;
      dot.driftY = Math.sin(perp) * drift;
      dot.burstDelay = h3 * 0.16;
      dot.burstPeak = 0.40 + h4 * 0.18;
      dot.burstAlpha = 0.62 + h6 * 0.38;
      // Size variation only during burst, not while forming letters.
      dot.burstSize = 0.7 + h1 * 1.2;
      dot.wobble = (0.004 + h2 * 0.014) * span;
      dot.wobbleFreq = 0.7 + h3 * 1.2;

      if (toBlocks) {
        const pull = 0.58 + h1 * 0.28;
        dot.convergeX = lerp(peakX, wordCx, pull) + (h2 - 0.5) * cell * 2.2;
        dot.convergeY = lerp(peakY, wordCy, pull) + (h3 - 0.5) * cell * 2.2;
      } else {
        const ring = cell * (0.15 + h1 * 2.2);
        const cAng = h2 * Math.PI * 2;
        dot.convergeX = wordCx + Math.cos(cAng) * ring * (0.2 + h3 * 0.8);
        dot.convergeY = wordCy + Math.sin(cAng) * ring * (0.2 + h5 * 0.8);
      }
      const midAng = Math.atan2(peakY - wordCy, peakX - wordCx) + (h5 - 0.5) * 1.2;
      const midDist = Math.hypot(peakX - wordCx, peakY - wordCy) * (0.35 + h6 * 0.35);
      dot.convMidX = wordCx + Math.cos(midAng) * midDist;
      dot.convMidY = wordCy + Math.sin(midAng) * midDist;
      dot.dispX = dot.x;
      dot.dispY = dot.y;
      dot.fadeOut = !toBlocks;
    }
  }

  function quadBezier(a, b, c, t) {
    const u = 1 - t;
    return u * u * a + 2 * u * t * b + t * t * c;
  }

  function sampleBurst(dot, t, duration) {
    const delay = dot.burstDelay || 0;
    const localT = Math.min(1, Math.max(0, (t - delay) / Math.max(0.2, duration - delay * 0.65)));
    const peak = Math.min(0.62, Math.max(0.34, dot.burstPeak || 0.48));
    let x;
    let y;
    let sizeK = 1;
    let alphaK = 1;
    if (localT <= peak) {
      const u = easeOut(localT / peak);
      const arc = Math.sin(u * Math.PI);
      const wob = Math.sin((t + delay) * (dot.wobbleFreq || 1) + (dot.seed || 0) * 8) * (dot.wobble || 0) * u;
      x = lerp(dot.x, dot.peakX, u) + (dot.driftX || 0) * arc * 0.85 + wob;
      y = lerp(dot.y, dot.peakY, u) + (dot.driftY || 0) * arc * 0.85 + wob * 0.65;
      sizeK = 0.9 + u * 0.35;
      alphaK = 0.85 + u * 0.15;
    } else {
      const u = easeInOut((localT - peak) / Math.max(0.001, 1 - peak));
      const midX = dot.convMidX != null ? dot.convMidX : lerp(dot.peakX, wordCx, 0.5);
      const midY = dot.convMidY != null ? dot.convMidY : lerp(dot.peakY, wordCy, 0.5);
      x = quadBezier(dot.peakX, midX, dot.convergeX != null ? dot.convergeX : wordCx, u);
      y = quadBezier(dot.peakY, midY, dot.convergeY != null ? dot.convergeY : wordCy, u);
      if (dot.fadeOut) {
        sizeK = Math.max(0.15, 1.2 - u * 1.05);
        alphaK = Math.max(0, 1 - easeIn(u) * 1.02);
      } else {
        sizeK = Math.max(0.35, 1.15 - u * 0.55);
        alphaK = Math.max(0.3, 1 - u * 0.4);
      }
    }
    /* Color blooms as the particle leaves the letterform. */
    const colorT = easeOut(Math.min(1, localT / Math.max(0.28, peak * 0.85)));
    return { x: x, y: y, sizeK: sizeK, alphaK: alphaK, colorT: colorT, done: localT >= 0.999 };
  }

  function prepareGather() {
    ensureLayouts();
    const layout = blockLayouts[0] || [];
    const areas = [];
    let total = 0;
    let i;
    for (i = 0; i < layout.length; i += 1) {
      const a = layout[i].w * layout[i].h;
      areas.push(a);
      total += a;
    }
    for (i = 0; i < dots.length; i += 1) {
      const dot = dots[i];
      let pick = 0;
      if (total > 0) {
        let acc = hash(dot.seed + 21.9) * total;
        let j;
        for (j = 0; j < layout.length; j += 1) {
          acc -= areas[j];
          if (acc <= 0) {
            pick = j;
            break;
          }
          pick = j;
        }
      }
      const r = layout[pick] || { x: wordCx, y: wordCy, w: 8, h: 8 };
      const px = r.x + r.w * (0.12 + hash(dot.seed + 30.1) * 0.76);
      const py = r.y + r.h * (0.12 + hash(dot.seed + 33.7) * 0.76);
      dot.gatherX = px;
      dot.gatherY = py;
    }
  }

  function currentElapsed(ts) {
    if (startedAt) return (ts - startedAt) / 1000;
    return 0;
  }

  function maybeAdvance(ts) {
    const hold = holdRequested();
    phaseT = (ts - phaseStart) / 1000;

    if (hold === "name") {
      if (phase !== "intro") enterPhase("intro", ts);
      if (phaseT >= ASSEMBLE - 0.02) splash.classList.add("is-settled");
      return;
    }
    if (hold === "disperse") {
      if (phase !== "burst") enterPhase("burst", ts);
      phaseT = BURST * 0.55;
      phaseStart = ts - phaseT * 1000;
      return;
    }
    if (hold === "blocks" || hold === "blocks2") {
      if (phase !== "blocks") enterPhase("blocks", ts);
      phaseT = hold === "blocks" ? 0.04 : MORPH * (2 / 3);
      phaseStart = ts - phaseT * 1000;
      return;
    }

    if (phase === "intro") {
      if (phaseT >= Math.max(ASSEMBLE, DOT_DELAY_MAX + DOT_APPEAR) - 0.02) {
        if (!splash.classList.contains("is-settled")) splash.classList.add("is-settled");
      }
      if (phaseT >= NAME_UNTIL) enterPhase("burst", ts);
    } else if (phase === "burst") {
      if (phaseT >= BURST) enterPhase("portfolio", ts);
    } else if (phase === "portfolio") {
      if (phaseT >= Math.max(PORT_ASSEMBLE, DOT_DELAY_MAX + DOT_APPEAR) - 0.02) {
        if (!splash.classList.contains("is-settled")) splash.classList.add("is-settled");
      }
      if (phaseT >= PORT_UNTIL) enterPhase("burst2", ts);
    } else if (phase === "burst2") {
      /* Skip color-block morph — keep the open under ~1.5s. */
      if (phaseT >= BURST2) startExit();
    } else if (phase === "gather") {
      if (phaseT >= GATHER) enterPhase("blocks", ts);
    } else if (phase === "blocks") {
      if (phaseT >= MORPH) startExit();
    }
  }

  function drawDots(leave) {
    const assembling = phase === "intro" || phase === "portfolio";
    const bursting = phase === "burst" || phase === "burst2";
    const live = !reduced && assembling;
    const burstDur = phase === "burst2" ? BURST2 : BURST;
    const tones = dotColors();
    let dimCount = 0;
    let i;
    for (i = 0; i < dots.length; i += 1) {
      const dot = dots[i];
      let appear = assembling ? appearanceAt(dot, phaseT) : 1;
      let x = dot.x;
      let y = dot.y;
      let r = radius;
      let alpha = leave;
      let fill = tones.base;
      if (assembling) {
        // Dim ghost matrix + high-contrast light-up wave, then living LED flicker.
        const lit = Math.pow(Math.min(1, Math.max(0, appear)), phase === "portfolio" ? 1.85 : 2.4);
        const ghost = phase === "portfolio" ? PORT_GHOST : DOT_GHOST;
        r = radius * (0.82 + 0.18 * lit);
        alpha = (ghost + (1 - ghost) * lit) * leave;
        fill = lit > 0.45 ? tones.lit : tones.base;
        if (lit > 0.5 && dot.holdColor) {
          fill = dot.holdNeon ? dot.holdColor : mixHex(tones.lit, dot.holdColor, 0.9);
          if (dot.holdNeon) r *= 1.06;
        }
        if (live && lit > 0.35) {
          const gain = flickerGain(dot, phaseT, lit > 0.55);
          // Map gain nearly 1:1 so deep blinks read like the reference frames.
          alpha *= Math.max(0.05, gain);
          r *= 0.58 + 0.42 * Math.min(1, gain / Math.max(0.25, dot.level || 0.7));
          if (gain < 0.45) {
            if (dot.holdNeon && gain > 0.18 && dot.holdColor) {
              fill = mixHex(tones.base, dot.holdColor, 0.75);
            } else {
              fill = tones.base;
              dimCount += 1;
            }
          } else if (dot.holdColor) {
            fill = dot.holdNeon
              ? dot.holdColor
              : mixHex(tones.lit, dot.holdColor, 0.86 + 0.08 * Math.min(1, gain));
          }
        }
      } else if (bursting) {
        const sample = sampleBurst(dot, phaseT, burstDur);
        x = sample.x;
        y = sample.y;
        r = radius * (dot.burstSize || 1) * sample.sizeK;
        alpha *= (dot.burstAlpha || 1) * sample.alphaK;
        fill = tones.base;
        if (dot.burstColor) {
          const raw = (sample.colorT || 0) * (dot.burstColorAmt || 1);
          const tint = dot.burstNeon
            ? Math.min(1, 0.4 + raw * 0.7)
            : Math.min(1, raw * 1.12);
          fill = mixHex(tones.base, dot.burstColor, tint);
          if (dot.burstNeon) r *= 1.08;
        }
        dot.dispX = x;
        dot.dispY = y;
      } else if (phase === "gather") {
        const g = easeInOut(Math.min(1, Math.max(0, phaseT / GATHER)));
        x = lerp(dot.dispX != null ? dot.dispX : dot.x, dot.gatherX != null ? dot.gatherX : dot.x, g);
        y = lerp(dot.dispY != null ? dot.dispY : dot.y, dot.gatherY != null ? dot.gatherY : dot.y, g);
        r *= Math.max(0, 1 - g * 1.02);
        alpha *= Math.max(0, 1 - g * 0.88);
      }
      if (phase === "exiting") r *= 0.75 + 0.25 * leave;
      if (r < 0.25 || alpha < 0.015) continue;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (live) window.__sunhaoranSplashDimCount = dimCount;
  }

  function drawBlocks(leave) {
    let rects = [];
    let alpha = 1;
    if (phase === "gather") {
      const g = easeOut(Math.min(1, Math.max(0, phaseT / GATHER)));
      ensureLayouts();
      const src = blockLayouts[0] || [];
      let i;
      for (i = 0; i < src.length; i += 1) {
        const r = src[i];
        const layer = layeredAlpha(r, g, "in");
        const k = Math.max(0.04, g);
        rects.push({
          x: r.x + r.w * (1 - k) / 2,
          y: r.y + r.h * (1 - k) / 2,
          w: r.w * k,
          h: r.h * k,
          color: r.color,
          alpha: layer
        });
      }
      alpha = 1;
    } else if (phase === "blocks") {
      rects = rectsAtMorph(phaseT);
    } else if (phase === "exiting") {
      const src = currentRects.length ? currentRects : rectsAtMorph(MORPH);
      const k = leave;
      let i;
      for (i = 0; i < src.length; i += 1) {
        const r = src[i];
        rects.push({
          x: r.x + r.w * (1 - k) / 2,
          y: r.y + r.h * (1 - k) / 2,
          w: r.w * k,
          h: r.h * k,
          color: r.color,
          alpha: (r.alpha != null ? r.alpha : 1) * leave
        });
      }
      alpha = 1;
    }
    if (phase === "blocks") currentRects = rects;
    const minSide = Math.max(1.2, unitSize() * 0.06);
    let i;
    for (i = 0; i < rects.length; i += 1) {
      const r = rects[i];
      if (r.w < minSide || r.h < minSide) continue;
      const a = alpha * (r.alpha != null ? r.alpha : 1);
      if (a < 0.02) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      ctx.fillStyle = r.color || PALETTE[0];
      ctx.fillRect(Math.floor(r.x), Math.floor(r.y), Math.ceil(r.w), Math.ceil(r.h));
    }
    ctx.globalAlpha = 1;
  }

  function appearanceAt(dot, localElapsed) {
    if (reduced) return 1;
    if (phase === "waiting") return 0;
    const local = (localElapsed - dot.delay) / DOT_APPEAR;
    // Steeper mid ramp: stays dim longer, then snaps brighter for clearer layers.
    const t = Math.min(1, Math.max(0, local));
    return t * t * (2.2 - 1.2 * t);
  }

  function drawFrame(ts) {
    if (!ctx) return;
    if (phase !== "exiting" && phase !== "done" && phase !== "waiting" && phase !== "idle" && phase !== "reduced") {
      maybeAdvance(ts);
    }
    let leave = 1;
    if (phase === "exiting") {
      const tExit = Math.min(1, (ts - exitAt) / exitMs);
      leave = 1 - easeOut(tExit);
      splash.style.opacity = String(exitFrom * leave);
      if (tExit >= 1) {
        cleanup();
        return;
      }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0, cssW, cssH);

    if (
      phase === "intro" ||
      phase === "portfolio" ||
      phase === "burst" ||
      phase === "burst2" ||
      phase === "gather" ||
      (phase === "exiting" && !currentRects.length && !layoutsReady)
    ) {
      drawDots(leave);
    } else if (phase === "exiting" && !currentRects.length) {
      drawDots(leave);
    }
    if (phase === "gather" || phase === "blocks" || (phase === "exiting" && (currentRects.length || layoutsReady))) {
      drawBlocks(leave);
    }

    if ((phase === "intro" || phase === "portfolio") && splash.classList.contains("is-settled")) {
      window.__sunhaoranSplashBeat = phase === "portfolio" ? "portfolio" : "name";
    } else {
      window.__sunhaoranSplashBeat = phase;
    }
  }

  function tick(ts) {
    if (phase === "done" || phase === "idle") return;
    drawFrame(ts);
    if (phase === "done") return;
    raf = window.requestAnimationFrame(tick);
  }

  function startIntro() {
    startedAt = performance.now();
    holdUntil = 0;
    currentRects = [];
    layoutsReady = false;
    blockGrids = [];
    skipped = false;
    if (reduced) {
      phase = "reduced";
      splash.classList.add("is-settled");
      if (!holdRequested()) {
        exitTimer = window.setTimeout(startExit, REDUCED_HOLD);
      }
    } else {
      enterPhase("intro", startedAt);
    }
    raf = window.requestAnimationFrame(tick);
  }

  function startExit() {
    if (phase === "exiting" || phase === "done") return;
    if (exitTimer) {
      window.clearTimeout(exitTimer);
      exitTimer = 0;
    }
    phase = "exiting";
    splash.classList.add("is-exiting");
    splash.style.pointerEvents = "none";
    exitMs = reduced ? EXIT_MS_REDUCED : EXIT_MS;
    exitAt = performance.now();
    const from = splash.style.opacity === "" ? 1 : parseFloat(splash.style.opacity);
    exitFrom = isNaN(from) ? 1 : from;
    try {
      if (skipped) {
        window.dispatchEvent(new CustomEvent("sunhaoran:splash-skip"));
      } else {
        /* Kick cover cascade under the fading particle layer — no black cut. */
        window.dispatchEvent(new CustomEvent("sunhaoran:splash-exit"));
      }
    } catch (e) {}
    if (!raf) raf = window.requestAnimationFrame(tick);
  }

  function skip(ev) {
    if (phase === "done" || phase === "exiting" || phase === "idle") return;
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    skipped = true;
    startExit();
  }

  function onResize() {
    if (phase === "done" || phase === "idle") return;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      if (phase === "done" || phase === "idle") return;
      sizeCanvas();
      makeBackground();
      buildDots();
      layoutsReady = false;
      blockGrids = [];
      if (phase === "gather" || phase === "blocks") ensureLayouts();
    }, 80);
  }

  function waitForFonts() {
    if (!document.fonts || !document.fonts.load) {
      return Promise.resolve();
    }
    return Promise.race([
      Promise.all([
        document.fonts.load('700 6rem "Fraunces"'),
        document.fonts.load("700 6rem " + FONT_NAME)
      ]),
      new Promise(function (resolve) { window.setTimeout(resolve, FONT_WAIT); })
    ]);
  }

  function play() {
    if (ready) return;
    ready = true;
    reduced = reduceMotion();
    phase = "waiting";
    /* Optional debug freeze: ?hold=name | ?hold=burst */
    if (/[?&]hold=name(?:&|$)/.test(location.search)) window.__sunhaoranSplashHoldAt = "name";
    if (/[?&]hold=burst(?:&|$)/.test(location.search)) window.__sunhaoranSplashHoldAt = "disperse";
    markSeen();
    clearSafety();
    lock();
    splash.removeAttribute("hidden");
    splash.setAttribute("aria-hidden", "false");
    splash.addEventListener("pointerup", onPointerUp);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    window.addEventListener("sunhaoran:theme", function () {
      if (phase === "done" || phase === "idle") return;
      makeBackground();
    });
    sizeCanvas();
    makeBackground();
    if (ctx && bgCanvas) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(bgCanvas, 0, 0, cssW, cssH);
    }
    waitForFonts().then(function () {
      if (phase !== "waiting") return;
      buildDots();
      startIntro();
    });
  }

  if (!shouldPlay()) {
    clearSafety();
    root.classList.remove("is-splash", "is-splash-reduced");
    root.style.removeProperty("--splash-scrollbar");
    if (splash) {
      splash.setAttribute("hidden", "");
      splash.setAttribute("aria-hidden", "true");
    }
    return;
  }

  play();
})();
