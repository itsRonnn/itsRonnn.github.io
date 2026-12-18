/* Lightweight project curtain: cover/TOC + prev/next project only. */
(function () {
  var STORAGE_KEY = "sunhaoran-curtain";
  var RISE_MS = 320;
  var HOLD_MS = 540;
  var EXIT_MS = 360;
  var Z = 12000;

  var PROJECTS = {
    "win.html": { title: "WIN", num: "01", swatch: "#6fbf3a" },
    "meridian-flow.html": { title: "Meridian Flow", num: "02", swatch: "#8a8a8a" },
    "the-echo.html": { title: "The Echo", num: "03", swatch: "#c4a265" },
    "ecosculpt-bot.html": { title: "EcoSculpt Bot", num: "04", swatch: "#3d7a52" },
    "jingwei.html": { title: "JING&WEI", num: "05", swatch: "#2f5f8a" }
  };

  var busy = false;

  function reduceMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function navType() {
    try {
      var list = performance.getEntriesByType("navigation");
      if (list && list[0]) return list[0].type || "";
    } catch (err) {}
    return "";
  }

  function basename(href) {
    try {
      var u = new URL(href, window.location.href);
      var parts = u.pathname.split("/");
      return parts[parts.length - 1] || "";
    } catch (err2) {
      var clean = String(href || "").split("?")[0].split("#")[0];
      var segs = clean.split("/");
      return segs[segs.length - 1] || "";
    }
  }

  function projectMeta(href, extra) {
    var key = basename(href);
    var base = PROJECTS[key];
    if (!base) return null;
    extra = extra || {};
    return {
      title: extra.title || base.title,
      num: extra.num || base.num,
      swatch: extra.swatch || base.swatch,
      href: href
    };
  }

  function readPending() {
    try {
      var raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      sessionStorage.removeItem(STORAGE_KEY);
      return JSON.parse(raw);
    } catch (err) {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch (e2) {}
      return null;
    }
  }

  function writePending(meta) {
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          title: meta.title,
          num: meta.num,
          swatch: meta.swatch,
          t: Date.now()
        })
      );
    } catch (err) {}
  }

  function parseHex(hex) {
    var h = String(hex || "").replace("#", "").trim();
    if (h.length === 3) {
      h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    }
    if (h.length !== 6) return [17, 17, 17];
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16)
    ];
  }

  function relLuminance(r, g, b) {
    function f(c) {
      c = c / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }

  function contrastInk(bg) {
    var rgb = parseHex(bg);
    var L = relLuminance(rgb[0], rgb[1], rgb[2]);
    var vsWhite = 1.05 / (L + 0.05);
    var vsBlack = (L + 0.05) / 0.05;
    return vsBlack >= vsWhite ? "#111111" : "#f7f7f7";
  }

  function curtainBg(meta) {
    return (meta && meta.swatch) || "#8a8a8a";
  }

  function inkColor(meta) {
    return contrastInk(curtainBg(meta));
  }

  function ensureLayer() {
    var el = document.getElementById("page-curtain");
    if (el) return el;
    el = document.createElement("div");
    el.id = "page-curtain";
    el.className = "page-curtain";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML =
      '<div class="page-curtain__panel">' +
      '<div class="page-curtain__center">' +
      '<span class="page-curtain__num"></span>' +
      '<span class="page-curtain__title"></span>' +
      "</div></div>";
    document.documentElement.appendChild(el);
    return el;
  }

  function splitTitle(titleEl, text) {
    if (!titleEl) return;
    var chars = Array.from(String(text || ""));
    titleEl.textContent = "";
    titleEl.setAttribute("aria-label", text || "");
    for (var i = 0; i < chars.length; i++) {
      var span = document.createElement("span");
      span.className = "page-curtain__ch";
      span.style.setProperty("--i", String(i));
      span.textContent = chars[i] === " " ? "\u00a0" : chars[i];
      titleEl.appendChild(span);
    }
  }

  function fillMeta(el, meta) {
    var num = el.querySelector(".page-curtain__num");
    var title = el.querySelector(".page-curtain__title");
    var bg = curtainBg(meta);
    var ink = inkColor(meta);
    if (num) num.textContent = meta.num || "";
    splitTitle(title, meta.title || "");
    var panel = el.querySelector(".page-curtain__panel");
    if (panel) {
      panel.style.background = bg;
      panel.style.color = ink;
    }
    try {
      document.documentElement.style.setProperty("--curtain-bg", bg);
    } catch (err) {}
  }

  function startLetterHop(el) {
    if (!el) return;
    el.classList.remove("is-letters");
    void el.offsetWidth;
    el.classList.add("is-letters");
  }

  function preload(url) {
    return new Promise(function (resolve) {
      var done = false;
      var finish = function () {
        if (done) return;
        done = true;
        resolve();
      };
      try {
        fetch(url, { credentials: "same-origin", cache: "force-cache" }).then(finish, finish);
      } catch (err) {
        finish();
      }
      window.setTimeout(finish, HOLD_MS + 200);
    });
  }

  function wait(ms) {
    return new Promise(function (resolve) {
      window.setTimeout(resolve, ms);
    });
  }

  function prefersInstant() {
    return reduceMotion();
  }

  function go(url, extra) {
    var meta = projectMeta(url, extra);
    if (!meta) {
      window.location.href = url;
      return;
    }
    if (busy) return;
    if (prefersInstant()) {
      window.location.href = url;
      return;
    }
    busy = true;

    var el = ensureLayer();
    fillMeta(el, meta);
    el.classList.add("is-active");
    el.classList.remove("is-out", "is-hold");
    /* Force reflow so rise animates from below. */
    void el.offsetWidth;
    el.classList.add("is-in");

    var preloadDone = preload(url);
    /* Title fades in during rise; hop starts once letters are visible. */
    wait(120).then(function () {
      startLetterHop(el);
    });
    wait(RISE_MS)
      .then(function () {
        el.classList.add("is-hold");
        return Promise.all([wait(HOLD_MS), preloadDone]);
      })
      .then(function () {
        writePending(meta);
        window.location.href = url;
      })
      .catch(function () {
        busy = false;
        window.location.href = url;
      });
  }

  function playExit(meta) {
    if (prefersInstant() || !meta) {
      document.documentElement.classList.remove("has-curtain-pending");
      return;
    }
    var el = ensureLayer();
    fillMeta(el, meta);
    el.classList.add("is-active", "is-in", "is-hold");
    el.classList.remove("is-out");
    document.documentElement.classList.remove("has-curtain-pending");
    try {
      window.scrollTo(0, 0);
    } catch (err) {}

    /* Next frame: drop curtain downward. */
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        el.classList.remove("is-hold");
        el.classList.add("is-out");
        window.setTimeout(function () {
          el.classList.remove("is-active", "is-in", "is-out");
          busy = false;
        }, EXIT_MS + 40);
      });
    });
  }

  function metaFromAnchor(a) {
    if (!a || !a.getAttribute("href")) return null;
    var href = a.href;
    var key = basename(href);
    if (!PROJECTS[key]) return null;
    var extra = {};
    if (a.hasAttribute("data-title")) extra.title = a.getAttribute("data-title");
    if (a.hasAttribute("data-swatch")) extra.swatch = a.getAttribute("data-swatch");
    if (a.hasAttribute("data-cases-card")) {
      var cards = document.querySelectorAll("[data-cases-card]");
      for (var i = 0; i < cards.length; i++) {
        if (cards[i] === a) {
          extra.num = String(i + 1).padStart(2, "0");
          break;
        }
      }
    }
    return projectMeta(href, extra);
  }

  function isModifiedClick(ev) {
    return (
      ev.defaultPrevented ||
      ev.button !== 0 ||
      ev.metaKey ||
      ev.ctrlKey ||
      ev.shiftKey ||
      ev.altKey
    );
  }

  function onClick(ev) {
    if (isModifiedClick(ev)) return;
    var a = ev.target.closest && ev.target.closest("a");
    if (!a) return;
    /* Project entries only: covers, side prev/next, footer next-project. */
    var hit =
      a.matches("[data-cases-card]") ||
      a.matches(".folio-project-nav") ||
      a.matches(".case-next-link");
    if (!hit) return;
    var meta = metaFromAnchor(a);
    if (!meta) return;
    ev.preventDefault();
    go(a.href, meta);
  }

  /* Destination: resume curtain and exit down (skip browser back/forward). */
  function bootExit() {
    if (navType() === "back_forward") {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch (err) {}
      document.documentElement.classList.remove("has-curtain-pending");
      return;
    }
    var pending = null;
    if (window.__SUN_CURTAIN__) {
      pending = window.__SUN_CURTAIN__;
      window.__SUN_CURTAIN__ = null;
    } else {
      pending = readPending();
    }
    if (!pending) {
      document.documentElement.classList.remove("has-curtain-pending");
      return;
    }
    playExit(pending);
  }

  window.SunhaoranCurtain = {
    go: go,
    projectMeta: projectMeta,
    isProjectHref: function (href) {
      return !!PROJECTS[basename(href)];
    }
  };

  document.addEventListener("click", onClick, false);

  window.addEventListener("pageshow", function (ev) {
    if (ev.persisted || navType() === "back_forward") {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch (err) {}
      document.documentElement.classList.remove("has-curtain-pending");
      var el = document.getElementById("page-curtain");
      if (el) el.classList.remove("is-active", "is-in", "is-out", "is-hold");
      busy = false;
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootExit);
  } else {
    bootExit();
  }
})();
