/* Contact page typewriter effect for .contact-intent
 * - Chinese: character-by-character (60-110ms random, extra pause on punctuation)
 * - English: word-by-word (95-155ms random, extra pause on sentence punctuation)
 * - Plays once per language (no delete/loop); replays only when switching to an unplayed language
 * - Zero layout shift via invisible ghost spacer; instant full text on prefers-reduced-motion
 */
(function () {
  "use strict";

  var intent = document.querySelector(".contact-intent");
  if (!intent) return;

  var mqReduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  if (mqReduce && mqReduce.matches) return;

  var START_DELAY_MS = 240;
  var BLINK_CYCLE_MS = 850;
  var FINISH_BLINKS = 3;
  var FADE_MS = 400;

  var langNodes = {
    zh: intent.querySelector(".lang-zh"),
    en: intent.querySelector(".lang-en"),
  };

  if (!langNodes.zh && !langNodes.en) return;

  var states = {};
  var activeLang = null;

  function randInt(min, max) {
    return Math.floor(min + Math.random() * (max - min + 1));
  }

  function tokenize(text, lang) {
    if (lang === "en") {
      // Split into words keeping trailing whitespace attached to each word
      var matches = text.match(/\S+\s*/g);
      return matches ? matches : [text];
    }
    return Array.from(text);
  }

  function nextDelay(token, lang, isLast) {
    if (isLast) {
      return lang === "zh" ? 120 : 140;
    }
    if (lang === "en") {
      var trimmed = token.trim();
      var base = randInt(95, 155);
      if (/[.!?]$/.test(trimmed)) return base + 280;
      if (/[,;:]$/.test(trimmed)) return base + 180;
      return base;
    }
    // Chinese character-by-character rhythm
    if (token === "，" || token === "、" || token === "；" || token === "：") {
      return randInt(60, 110) + randInt(220, 280);
    }
    if (token === "。" || token === "！" || token === "？") {
      return randInt(60, 110) + 120;
    }
    if (/^[0-9\s]$/.test(token)) {
      return randInt(45, 75);
    }
    return randInt(60, 110);
  }

  function clearTimers(state) {
    if (!state) return;
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    if (state.fadeTimer) {
      clearTimeout(state.fadeTimer);
      state.fadeTimer = null;
    }
    if (state.doneTimer) {
      clearTimeout(state.doneTimer);
      state.doneTimer = null;
    }
  }

  function showInstantFull(state) {
    if (!state) return;
    clearTimers(state);
    state.status = "done";
    state.textNode.nodeValue = state.fullText;
    state.caret.className = "tw-caret is-done";
  }

  function setupLang(lang) {
    var el = langNodes[lang];
    if (!el) return null;
    var fullText = (el.textContent || "").trim().replace(/\s+/g, " ");
    if (!fullText) return null;

    el.textContent = "";
    el.classList.add("tw-ready");

    var sr = document.createElement("span");
    sr.className = "tw-sr";
    sr.textContent = fullText;

    var ghost = document.createElement("span");
    ghost.className = "tw-ghost";
    ghost.setAttribute("aria-hidden", "true");
    ghost.textContent = fullText;

    var live = document.createElement("span");
    live.className = "tw-live";
    live.setAttribute("aria-hidden", "true");

    var textNode = document.createTextNode("");
    var caret = document.createElement("span");
    caret.className = "tw-caret is-blinking";
    caret.setAttribute("aria-hidden", "true");

    live.appendChild(textNode);
    live.appendChild(caret);

    el.appendChild(sr);
    el.appendChild(ghost);
    el.appendChild(live);

    return {
      lang: lang,
      el: el,
      fullText: fullText,
      tokens: tokenize(fullText, lang),
      textNode: textNode,
      caret: caret,
      index: 0,
      status: "idle", // idle | running | finishing | done
      timer: null,
      fadeTimer: null,
      doneTimer: null,
    };
  }

  function finishTyping(state) {
    state.status = "finishing";
    state.caret.className = "tw-caret is-blinking";
    var blinkDuration = Math.round(BLINK_CYCLE_MS * FINISH_BLINKS);
    state.fadeTimer = setTimeout(function () {
      state.caret.classList.add("is-fading");
      state.doneTimer = setTimeout(function () {
        state.status = "done";
        state.caret.className = "tw-caret is-done";
      }, FADE_MS);
    }, blinkDuration);
  }

  function step(state) {
    if (state.lang !== activeLang || state.status !== "running") return;

    if (state.index >= state.tokens.length) {
      finishTyping(state);
      return;
    }

    var token = state.tokens[state.index];
    state.index += 1;
    state.textNode.nodeValue += token;

    var isLast = state.index >= state.tokens.length;
    if (isLast) {
      state.timer = setTimeout(function () {
        finishTyping(state);
      }, nextDelay(token, state.lang, true));
      return;
    }

    var delay = nextDelay(token, state.lang, false);
    // Briefly blink during longer punctuation pauses for authentic feel
    if (delay >= 240) {
      state.caret.className = "tw-caret is-blinking";
    } else {
      state.caret.className = "tw-caret is-typing";
    }

    state.timer = setTimeout(function () {
      step(state);
    }, delay);
  }

  function playLang(lang, isInitial) {
    var prevState = activeLang && activeLang !== lang ? states[activeLang] : null;
    if (prevState && prevState.status !== "idle") {
      // If user switches away mid-animation, settle previous language to full text
      showInstantFull(prevState);
    }

    activeLang = lang;
    var state = states[lang];
    if (!state) return;

    if (state.status === "done") return;
    if (state.status === "running" || state.status === "finishing") return;

    state.status = "running";
    state.index = 0;
    state.textNode.nodeValue = "";
    state.caret.className = "tw-caret is-blinking";

    var initialDelay = isInitial ? START_DELAY_MS : 140;
    state.timer = setTimeout(function () {
      state.caret.className = "tw-caret is-typing";
      step(state);
    }, initialDelay);
  }

  states.zh = setupLang("zh");
  states.en = setupLang("en");

  function currentLang() {
    return document.documentElement.lang === "en" ? "en" : "zh";
  }

  // Wait for fonts if ready quickly, but cap wait so animation starts promptly
  function startInitial() {
    playLang(currentLang(), true);
  }

  if (document.fonts && document.fonts.ready) {
    var started = false;
    var fallback = setTimeout(function () {
      if (!started) {
        started = true;
        startInitial();
      }
    }, 180);
    document.fonts.ready.then(function () {
      if (!started) {
        started = true;
        clearTimeout(fallback);
        startInitial();
      }
    });
  } else {
    startInitial();
  }

  // Observe <html lang="..."> changes triggered by main.js language toggle
  if (typeof MutationObserver !== "undefined") {
    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        if (mutations[i].attributeName === "lang") {
          playLang(currentLang(), false);
          break;
        }
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["lang"],
    });
  }

  // Respect runtime changes to prefers-reduced-motion
  if (mqReduce && mqReduce.addEventListener) {
    mqReduce.addEventListener("change", function (ev) {
      if (ev.matches) {
        showInstantFull(states.zh);
        showInstantFull(states.en);
      }
    });
  }
})();
