/**
 * Ported from 21st.dev "case-stack-scroll" preview bundle (MIT):
 * slotOf / cardPose / size / wheel-roll physics.
 * Cards use the site's 5 cover images at native 2000×707.
 */
(function () {
  const root = document.querySelector("[data-cases-deck]");
  if (!root) return;

  const stage = root.querySelector("[data-cases-stage]");
  const cards = Array.prototype.slice.call(root.querySelectorAll("[data-cases-card]"));
  const indexEl = root.querySelector("[data-cases-index]");
  const titleEl = root.querySelector("[data-cases-title]");
  const kickerEl = root.querySelector("[data-cases-kicker]");
  const tagsEl = root.querySelector("[data-cases-tags]");
  const briefEl = root.querySelector("[data-cases-brief]");
  const dotsEl = root.querySelector("[data-cases-dots]");
  const tocItems = Array.prototype.slice.call(root.querySelectorAll("[data-cases-toc-item]"));
  const n = cards.length;
  if (!stage || !n) return;

  function pad2(num) {
    return num < 10 ? "0" + num : String(num);
  }

  function splitTags(raw) {
    return String(raw || "")
      .split("|")
      .map(function (part) { return part.trim(); })
      .filter(Boolean);
  }

  function renderTags(el, zhRaw, enRaw) {
    if (!el) return;
    const zhParts = splitTags(zhRaw);
    const enParts = splitTags(enRaw);
    const len = Math.max(zhParts.length, enParts.length);
    if (!len) {
      el.innerHTML = "";
      return;
    }
    var html = "";
    for (var i = 0; i < len; i++) {
      html +=
        '<span class="project-tag">' +
        '<span class="lang-zh">' + (zhParts[i] || "") + "</span>" +
        '<span class="lang-en">' + (enParts[i] || "") + "</span>" +
        "</span>";
    }
    el.innerHTML = html;
  }

  function goTo(idx) {
    const want = ((idx % n) + n) % n;
    const cur = ((Math.round(state.roll) % n) + n) % n;
    let delta = want - cur;
    if (delta > n / 2) delta -= n;
    if (delta < -n / 2) delta += n;
    if (!delta) return;
    // Click jumps in lockstep (cover + analysis together). Wheel keeps the smooth roll.
    stopAutoLoop(true);
    state.target = Math.round(state.roll) + delta;
    state.roll = state.target;
    if (state.hover >= 0 && cards[state.hover]) {
      cards[state.hover].classList.remove("is-hover");
    }
    state.hover = -1;
    state.tiltTX = 0;
    state.tiltTY = 0;
    state.front = want;
    syncMeta(want);
    place();
  }

  const dots = [];
  if (dotsEl) {
    dotsEl.innerHTML = "";
    cards.forEach(function (card, idx) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cases-deck-dot" + (idx === 0 ? " is-active" : "");
      btn.style.background = card.getAttribute("data-swatch") || "rgba(17,17,17,0.2)";
      btn.setAttribute("aria-label", "Go to " + (card.getAttribute("data-title") || ("project " + (idx + 1))));
      btn.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        goTo(idx);
      });
      dotsEl.appendChild(btn);
      dots.push(btn);
    });
  }

  let titleChars = [];
  let charSprings = [];
  let titleDeformActive = false;
  let lastRollVel = 0;

  function renderTitleChars(text) {
    if (!titleEl) return;
    const raw = String(text || "");
    titleEl.setAttribute("aria-label", raw);
    titleEl.textContent = "";
    titleChars = [];
    const carryPos = charSprings.length ? charSprings[0].pos * 0.65 : 0;
    const carryVel = charSprings.length ? charSprings[0].vel * 0.65 : 0;
    charSprings = [];
    const frag = document.createDocumentFragment();
    for (let i = 0; i < raw.length; i++) {
      const ch = raw.charAt(i);
      if (ch === " ") {
        const sp = document.createElement("span");
        sp.className = "cases-title-space";
        sp.setAttribute("aria-hidden", "true");
        sp.textContent = " ";
        frag.appendChild(sp);
      } else {
        const span = document.createElement("span");
        span.className = "cases-title-char";
        span.setAttribute("aria-hidden", "true");
        span.textContent = ch;
        frag.appendChild(span);
        titleChars.push(span);
        charSprings.push({ pos: carryPos, vel: carryVel });
      }
    }
    titleEl.appendChild(frag);
    if (Math.abs(carryPos) > 0.002 || Math.abs(carryVel) > 0.002) {
      titleDeformActive = true;
    }
  }

  function clearTitleDeform() {
    if (!titleDeformActive) return;
    for (let i = 0; i < titleChars.length; i++) {
      titleChars[i].style.transform = "";
      if (charSprings[i]) {
        charSprings[i].pos = 0;
        charSprings[i].vel = 0;
      }
    }
    lastRollVel = 0;
    titleDeformActive = false;
  }

  function updateTitleDeform(dt, rollDelta, inAuto) {
    if (!titleChars.length) return;
    if (reduced()) {
      clearTitleDeform();
      return;
    }
    const rawVel = dt > 0 && !inAuto ? rollDelta / dt : 0;
    lastRollVel = damp(lastRollVel, rawVel, 0.35, dt);
    const target = Math.max(-1, Math.min(1, lastRollVel / 4.2));

    if (!titleDeformActive && Math.abs(target) < 0.008) return;
    titleDeformActive = true;

    const isMobile = window.matchMedia && window.matchMedia("(max-width: 768px)").matches;
    const maxSkew = isMobile ? 2.2 : 4.5;
    const maxStretch = isMobile ? 0.022 : 0.045;
    const maxSqueeze = isMobile ? 0.01 : 0.02;
    const maxLift = isMobile ? 0.9 : 1.8;

    let anyMoving = Math.abs(target) >= 0.008;
    for (let i = 0; i < titleChars.length; i++) {
      const s = charSprings[i];
      if (!s) continue;
      // Plan A: k=240, c=21 (zeta ~0.68) with subtle per-letter phase offset (20-35ms feel).
      const k = 240 - (i % 5) * 10;
      const c = 21;
      const a = (target - s.pos) * k - s.vel * c;
      s.vel += a * dt;
      s.pos += s.vel * dt;
      if (Math.abs(s.pos) > 0.008 || Math.abs(s.vel) > 0.015) {
        anyMoving = true;
      }
      const p = s.pos;
      const mag = Math.min(1.15, Math.abs(p));
      const skew = (-p * maxSkew).toFixed(2);
      const sy = (1 + mag * maxStretch).toFixed(4);
      const sx = (1 - mag * maxSqueeze).toFixed(4);
      const ty = (-p * maxLift * (0.78 + (i % 3) * 0.11)).toFixed(2);
      titleChars[i].style.transform =
        "translate3d(0," + ty + "px,0) skewX(" + skew + "deg) scale(" + sx + "," + sy + ")";
    }

    if (!anyMoving) {
      clearTitleDeform();
    }
  }

  function syncMeta(front) {
    const card = cards[front];
    if (!card) return;
    if (indexEl) {
      indexEl.innerHTML =
        '<span class="cases-deck-index-num">' + pad2(front + 1) + "</span>" +
        '<span class="cases-deck-index-total">/' + pad2(n) + "</span>";
    }
    if (titleEl) renderTitleChars(card.getAttribute("data-title") || "");
    if (kickerEl) {
      kickerEl.innerHTML =
        '<span class="lang-zh">' + (card.getAttribute("data-kicker-zh") || "") + "</span>" +
        '<span class="lang-en">' + (card.getAttribute("data-kicker-en") || "") + "</span>";
    }
    renderTags(
      tagsEl,
      card.getAttribute("data-tags-zh") || card.getAttribute("data-kicker-zh") || "",
      card.getAttribute("data-tags-en") || card.getAttribute("data-kicker-en") || ""
    );
    if (briefEl) {
      briefEl.innerHTML =
        '<span class="lang-zh">' + (card.getAttribute("data-brief-zh") || "") + "</span>" +
        '<span class="lang-en">' + (card.getAttribute("data-brief-en") || "") + "</span>";
    }
    const swatch = card.getAttribute("data-swatch") || "";
    if (swatch) {
      document.documentElement.setAttribute("data-active-swatch", swatch);
      try {
        window.dispatchEvent(new CustomEvent("sunhaoran:active-project", {
          detail: { index: front, swatch: swatch }
        }));
      } catch (e) {}
    }
    dots.forEach(function (dot, idx) {
      dot.classList.toggle("is-active", idx === front);
    });
    tocItems.forEach(function (item, idx) {
      item.classList.toggle("is-active", idx === front);
    });
  }

  const COVER_W = 2000;
  const COVER_H = 707;
  const SLOT_OF = 1.6;
  const reduced = function () {
    try {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (e) {
      return false;
    }
  };

  // Splash handoff → one decelerating lap 01→05→01, then soft spring home.
  const AUTO_MS = 980;
  const AUTO_STEPS = 5;
  const AUTO_DIP = 0.08;
  const waitSplash = document.documentElement.classList.contains("is-splash");

  function damp(current, target, ratePerFrame, dt) {
    // Frame-rate independent smoothing — keeps the intro feeling continuous.
    return current + (target - current) * (1 - Math.pow(1 - ratePerFrame, dt * 60));
  }

  const state = {
    roll: 0,
    target: 0,
    hover: -1,
    lifts: cards.map(function () { return 0; }),
    // Mouse-follow wobble on the hovered cover (LE:MA-like).
    tiltX: 0,
    tiltY: 0,
    tiltTX: 0,
    tiltTY: 0,
    ch: 300,
    cw: 480,
    front: 0,
    autoLoop: false,
    autoCoast: false,
    autoSpring: false,
    autoArmed: waitSplash && !reduced(),
    autoT0: 0,
    autoFrom: 0,
    autoTo: 0,
    autoVel: 0,
    lastTick: 0
  };

  function slotOf(index, roll, count) {
    return ((index - roll + SLOT_OF) % count + count) % count - SLOT_OF;
  }

  function cardPose(index, roll, hover, lift, count) {
    const o = slotOf(index, roll, count);
    let y;
    let z;
    let rot;
    let scale = 1;
    // LE:MA: only the selected card (slot ≈ 0) opens to a flat front view.
    // Everything else stays folded / occluded in the cascade.
    if (o >= 0) {
      // Pack non-selected covers tightly so only top edges peek out.
      y = -o * 0.14 - o * o * 0.018;
      z = -o * 0.28;
      // Steep open curve: flat only when very near 0, full fold by ~0.28.
      const t = Math.min(1, o / 0.28);
      const fold = t * t; // ease-in
      rot = fold * 30;
      scale = 1 - Math.min(o, 4) * 0.032;
    } else {
      // Leaving downward: fold again and drop away — never stay as a second front view.
      const leave = Math.min(1, -o / 0.35);
      y = -o * 0.95;
      z = -o * 0.06;
      rot = leave * leave * 22;
      scale = 1 - leave * 0.05;
    }
    if (hover >= 0 && lift > 0) {
      if (index === hover) {
        // Hover lift/scale, but don't fully uncurl a folded (non-selected) card.
        if (Math.abs(o) < 0.45) {
          rot *= 1 - lift * 0.4;
        }
        y -= lift * 0.06;
        z += lift * 0.08;
        // Soft whole-card lift; main zoom is the inner image (CSS .is-hover).
        scale *= 1 + lift * 0.028;
      } else if (o < slotOf(hover, roll, count)) {
        y += lift * 0.55;
      } else {
        y -= lift * 0.04;
      }
    }
    const m = Math.min(13, count - SLOT_OF);
    let opacity;
    // Fade cards leaving below so they never read as the active cover.
    if (o < 0) opacity = Math.max(0, 1 + o * 1.45);
    else if (o > m - (count < 8 ? 0.15 : 1.5)) {
      opacity = Math.max(0, (m - o) / (count < 8 ? 0.3 : 1.5));
    } else opacity = 1;
    return { y: y, z: z, rot: rot, scale: scale, opacity: opacity, slot: o };
  }

  function startAutoLoop() {
    if (reduced() || state.autoLoop || state.autoCoast || state.autoSpring || !state.autoArmed) return;
    state.autoLoop = true;
    state.autoCoast = false;
    state.autoSpring = false;
    state.autoVel = 0;
    state.autoT0 = performance.now();
    state.autoFrom = state.roll;
    state.autoTo = state.autoFrom + AUTO_STEPS;
    state.lastTick = state.autoT0;
    root.classList.add("is-autoplay");
    root.classList.remove("is-bridging", "is-ready");
    root.style.setProperty("--cs-intro-chrome", "1");
  }

  function finishAutoSoft() {
    state.autoLoop = false;
    state.autoCoast = false;
    state.autoSpring = false;
    state.autoArmed = false;
    state.autoVel = 0;
    let home = Math.round(state.autoTo);
    home = ((home % n) + n) % n;
    /* Prefer roll=0 when landing on project 01 after a full lap. */
    state.target = home;
    state.roll = home;
    state.front = home;
    syncMeta(home);
    place();
    root.classList.remove("is-autoplay", "is-bridging");
    root.classList.add("is-ready");
    root.style.setProperty("--cs-intro-chrome", "1");
    try {
      window.dispatchEvent(new CustomEvent("sunhaoran:deck-settled"));
    } catch (e) {}
  }

  function stopAutoLoop(hard) {
    if (!state.autoLoop && !state.autoCoast && !state.autoSpring && !state.autoArmed) return;
    state.autoLoop = false;
    state.autoCoast = false;
    state.autoSpring = false;
    state.autoArmed = false;
    state.autoVel = 0;
    state.target = Math.round(state.target);
    if (hard) state.roll = state.target;
    root.classList.remove("is-autoplay");
  }

  function sizeMobile(w, h) {
    // Phone: native 2000×707 aspect ratio so full wide cover is never cropped.
    const main = root.querySelector("[data-cases-main]");
    const caption = root.querySelector("[data-cases-caption]");
    const captionH = caption ? caption.offsetHeight : 140;
    const reserve = captionH + 140;
    let cw = Math.min(w * 0.94, w - 24);
    let ch = cw * COVER_H / COVER_W;
    const maxCh = (h - reserve) / 1.55;
    if (maxCh > 0 && ch > maxCh) {
      ch = Math.max(96, maxCh);
      cw = ch * COVER_W / COVER_H;
    }
    state.cw = cw;
    state.ch = ch;
    root.style.setProperty("--cs-cw", cw + "px");
    root.style.setProperty("--cs-ch", ch + "px");
    cards.forEach(function (card) {
      card.style.top = "66%";
    });
    if (main) main.style.marginTop = "";
  }

  function size() {
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (window.matchMedia("(max-width: 768px)").matches) {
      sizeMobile(w, h);
      return;
    }
    const deckRect = root.getBoundingClientRect();
    const toc = root.querySelector("[data-cases-toc]");
    const main = root.querySelector("[data-cases-main]");
    const tocBottom = toc
      ? toc.getBoundingClientRect().bottom
      : deckRect.top + h * 0.58;
    // Cover bottom sits just under the last TOC row.
    const targetCardBottom = tocBottom + 10;
    const narrow = w < 720;
    const maxW = narrow ? w * 0.9 : Math.min(w * 0.58, 1180);
    const dotsBlock = 12; // .cases-deck-dot ~0.7rem
    const minTop = deckRect.top + 14;
    const cascadePad = 0.48;
    // cardBottom ≈ mainTop + dotsBlock + 0.55rem + 1.523*ch  (stage 1.55 / top 66%)
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const stageLead = 0.55 * rem; // pairs with progress margin-bottom 0.55rem
    const maxChByTop =
      (targetCardBottom - minTop - dotsBlock - stageLead) / (1 + cascadePad);
    let ch = Math.min(maxW * COVER_H / COVER_W, maxChByTop, h * 0.48);
    ch = Math.max(120, ch);
    let cw = ch * COVER_W / COVER_H;
    if (cw > maxW) {
      cw = maxW;
      ch = cw * COVER_H / COVER_W;
    }
    state.cw = cw;
    state.ch = ch;
    root.style.setProperty("--cs-cw", cw + "px");
    root.style.setProperty("--cs-ch", ch + "px");
    cards.forEach(function (card) {
      card.style.top = "66%";
    });
    if (main) {
      void main.offsetHeight;
      const frontEl = root.querySelector(".cases-card.is-front") || cards[0];
      if (frontEl) {
        const current = parseFloat(main.style.marginTop) || 0;
        const delta = targetCardBottom - frontEl.getBoundingClientRect().bottom;
        const next = Math.max(8, current + delta);
        if (Math.abs(next - current) > 0.5) {
          main.style.marginTop = next + "px";
        }
      }
    }
  }

  function place() {
    for (let i = 0; i < n; i++) {
      const el = cards[i];
      if (!el) continue;
      const pose = cardPose(
        i,
        state.roll,
        state.hover,
        state.hover >= 0 ? state.lifts[state.hover] : 0,
        n
      );
      const isHoverCard = i === state.hover;
      const tiltX = isHoverCard ? state.tiltX : 0;
      const tiltY = isHoverCard ? state.tiltY : 0;
      el.style.transform =
        "translate3d(-50%," +
        (pose.y * state.ch).toFixed(2) +
        "px," +
        (pose.z * state.ch).toFixed(2) +
        "px) rotateX(" +
        (-pose.rot + tiltX).toFixed(2) +
        "deg) rotateY(" +
        tiltY.toFixed(2) +
        "deg) scale(" +
        pose.scale.toFixed(4) +
        ")";
      el.style.opacity = pose.opacity.toFixed(3);
      // Use abs(slot) so float noise near 0 can't drop the front card behind the stack.
      el.style.zIndex = String(Math.round(1000 - Math.abs(pose.slot) * 10));
      el.style.visibility = pose.opacity <= 0 ? "hidden" : "visible";
      // Folded (non-selected) covers get a bit more shade so the front reads clearer.
      el.style.setProperty(
        "--cs-shade",
        Math.min(0.38, Math.max(0, Math.abs(pose.slot) * 0.09)).toFixed(3)
      );

      const isFront = Math.abs(pose.slot) < 0.5;
      el.classList.toggle("is-front", isFront);
      if (isFront) {
        el.removeAttribute("tabindex");
        el.removeAttribute("aria-hidden");
      } else {
        el.setAttribute("tabindex", "-1");
        el.setAttribute("aria-hidden", "true");
      }
    }
  }

  function tick(now) {
    const ts = now || performance.now();
    if (!state.lastTick) state.lastTick = ts;
    const dt = Math.min(0.05, Math.max(0, (ts - state.lastTick) / 1000));
    state.lastTick = ts;

    // Drive → slight overshoot past home → quick spring back onto 01.
    if (state.autoLoop) {
      const t = Math.min(1, (ts - state.autoT0) / AUTO_MS);
      const e = t * (2 - t); // ease-out quad = fast then slow
      const next = state.autoFrom + (state.autoTo - state.autoFrom) * e;
      if (dt > 0) state.autoVel = (next - state.target) / dt;
      state.target = next;
      if (t >= 0.82) {
        state.autoLoop = false;
        state.autoCoast = true;
        state.autoArmed = false;
        const dir = state.autoTo >= state.autoFrom ? 1 : -1;
        if (state.autoVel * dir < 0.7) {
          state.autoVel = damp(state.autoVel, dir * 0.7, 0.4, dt);
        }
      }
    } else if (state.autoCoast) {
      const home = Math.round(state.autoTo);
      const dir = state.autoTo >= state.autoFrom ? 1 : -1;
      state.autoVel *= Math.pow(0.08, dt);
      state.target += state.autoVel * dt;
      if ((state.target - home) * dir >= AUTO_DIP) {
        state.autoCoast = false;
        state.autoSpring = true;
      } else if (state.autoVel * dir < 0.22) {
        state.autoVel = damp(state.autoVel, dir * 0.5, 0.18, dt);
      }
    } else if (state.autoSpring) {
      const home = Math.round(state.autoTo);
      const x = state.target - home;
      /* Snappier return so the whole entrance stays near ~3s. */
      const a = -26 * x - 11.5 * state.autoVel;
      state.autoVel += a * dt;
      state.target += state.autoVel * dt;
      if (Math.abs(x) < 0.012 && Math.abs(state.autoVel) < 0.05) {
        state.target = home;
        finishAutoSoft();
      } else if (ts - state.autoT0 > AUTO_MS + 700) {
        state.target = home;
        finishAutoSoft();
      }
    }

    const inAuto = state.autoLoop || state.autoCoast || state.autoSpring;
    const prevRoll = state.roll;
    if (reduced()) {
      state.roll = state.target;
    } else if (inAuto) {
      // One continuous follow rate across phases — avoids hitching on handoffs.
      state.roll = damp(state.roll, state.target, 0.2, dt);
    } else {
      state.roll = damp(state.roll, state.target, 0.085, dt);
      if (Math.abs(state.target - state.roll) < 5e-4) state.roll = state.target;
    }

    let liftDirty = false;
    for (let i = 0; i < n; i++) {
      const want = i === state.hover ? 1 : 0;
      const prev = state.lifts[i];
      state.lifts[i] += (want - state.lifts[i]) * (reduced() ? 1 : 0.12);
      if (state.lifts[i] < 1e-3) state.lifts[i] = 0;
      if (state.lifts[i] !== prev) liftDirty = true;
    }

    // Ease mouse-follow tilt toward the pointer (slower lag feels softer).
    const tiltEase = reduced() ? 1 : 0.06;
    const prevTiltX = state.tiltX;
    const prevTiltY = state.tiltY;
    state.tiltX += (state.tiltTX - state.tiltX) * tiltEase;
    state.tiltY += (state.tiltTY - state.tiltY) * tiltEase;
    if (Math.abs(state.tiltTX - state.tiltX) < 0.01) state.tiltX = state.tiltTX;
    if (Math.abs(state.tiltTY - state.tiltY) < 0.01) state.tiltY = state.tiltTY;

    const front = ((Math.round(state.roll) % n) + n) % n;
    if (front !== state.front) {
      state.front = front;
      syncMeta(front);
    }

    // Skip style writes when the stack is settled — big win for scroll/hover lag.
    const dirty =
      state.autoLoop ||
      state.autoCoast ||
      state.autoSpring ||
      state.roll !== prevRoll ||
      liftDirty ||
      state.tiltX !== prevTiltX ||
      state.tiltY !== prevTiltY;
    if (dirty) place();

    updateTitleDeform(dt, state.roll - prevRoll, inAuto);
  }

  function go(delta) {
    stopAutoLoop(true);
    state.target = Math.round(state.target) + delta;
  }

  let snapTimer = 0;
  function onWheel(ev) {
    const absY = Math.abs(ev.deltaY);
    const absX = Math.abs(ev.deltaX);
    const delta = absY > absX ? ev.deltaY : ev.deltaX;
    if (!delta) return;
    ev.preventDefault();
    stopAutoLoop(true);
    const scaled = ev.deltaMode === 1 ? delta * 32 : delta;
    state.target += scaled / 420;
    window.clearTimeout(snapTimer);
    snapTimer = window.setTimeout(function () {
      state.target = Math.round(state.target);
    }, 160);
  }

  let drag = null;
  function isUiChrome(target) {
    return !!(target && target.closest && target.closest(
      ".cases-deck-dot, [data-cases-dots], [data-cases-toc], [data-cases-toc-item], .site-header, .nav-row, .theme-toggle, .lang-toggle"
    ));
  }
  function onDown(ev) {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    if (isUiChrome(ev.target)) {
      drag = null;
      return;
    }
    drag = {
      id: ev.pointerId,
      x: ev.clientX,
      y: ev.clientY,
      t: state.target,
      moved: false,
      touch: ev.pointerType === "touch",
      axis: ""
    };
  }
  function onMove(ev) {
    if (!drag || drag.id !== ev.pointerId) return;
    const dy = drag.y - ev.clientY;
    const dx = drag.x - ev.clientX;
    if (!drag.moved) {
      if (drag.touch && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
        drag.axis = "x";
      } else if (Math.abs(dy) > 6) {
        drag.axis = "y";
      }
      if (drag.axis) {
        drag.moved = true;
        stopAutoLoop(true);
        try { root.setPointerCapture(ev.pointerId); } catch (e) {}
      }
    }
    if (!drag.moved) return;
    if (drag.axis === "x") {
      state.target = drag.t + dx / (state.cw * 0.6);
    } else {
      state.target = drag.t + dy / (state.ch * (drag.touch ? 0.9 : 0.42));
    }
  }
  function onUp(ev) {
    if (!drag || drag.id !== ev.pointerId) return;
    if (drag.moved) {
      stopAutoLoop(true);
      const d = state.target - drag.t;
      if (drag.touch && Math.abs(d) > 0.15 && Math.abs(d) < 1) {
        state.target = Math.round(drag.t) + (d > 0 ? 1 : -1);
      } else {
        state.target = Math.round(state.target);
      }
      // Only cancel the accidental link-navigation after a drag — never swallow dot clicks.
      root.addEventListener("click", function stop(e) {
        if (e.target && e.target.closest && e.target.closest("[data-cases-card]")) {
          e.preventDefault();
          e.stopPropagation();
        }
      }, { capture: true, once: true });
    }
    drag = null;
  }

  root.addEventListener("wheel", onWheel, { passive: false });
  root.addEventListener("pointerdown", onDown);
  root.addEventListener("pointermove", onMove);
  root.addEventListener("pointerup", onUp);
  root.addEventListener("pointercancel", onUp);
  root.addEventListener("keydown", function (ev) {
    if (ev.key === "ArrowDown" || ev.key === "PageDown") {
      ev.preventDefault();
      go(1);
    } else if (ev.key === "ArrowUp" || ev.key === "PageUp") {
      ev.preventDefault();
      go(-1);
    }
  });
  root.setAttribute("tabindex", "0");

  const tocEl = root.querySelector("[data-cases-toc]");
  const tocListEl = tocEl ? tocEl.querySelector(".cases-deck-toc-list") : null;
  let tocPreviewEl = null;
  let tocPreviewImg = null;
  let tocPreviewIdx = -1;

  function canShowTocPreview() {
    if (reduced()) return false;
    if (!window.matchMedia) return false;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return false;
    if (window.matchMedia("(max-width: 768px)").matches) return false;
    return true;
  }

  function ensureTocPreview() {
    if (tocPreviewEl) return;
    tocPreviewEl = document.createElement("div");
    tocPreviewEl.className = "cases-toc-preview";
    tocPreviewEl.setAttribute("aria-hidden", "true");
    tocPreviewImg = document.createElement("img");
    tocPreviewImg.alt = "";
    tocPreviewImg.decoding = "async";
    tocPreviewEl.appendChild(tocPreviewImg);
    root.appendChild(tocPreviewEl);
  }

  function hideTocPreview() {
    tocPreviewIdx = -1;
    if (tocPreviewEl) {
      tocPreviewEl.classList.remove("is-visible");
    }
  }

  function showTocPreview(item, idx) {
    if (!canShowTocPreview() || !cards[idx]) {
      hideTocPreview();
      return;
    }
    const cur = ((Math.round(state.roll) % n) + n) % n;
    if (idx === cur) {
      hideTocPreview();
      return;
    }
    const cardImg = cards[idx].querySelector("img");
    const src = cardImg ? cardImg.getAttribute("src") : "";
    if (!src) return;
    ensureTocPreview();
    if (tocPreviewIdx !== idx) {
      tocPreviewImg.src = src;
      tocPreviewIdx = idx;
    }
    const deckRect = root.getBoundingClientRect();
    const listRect = (tocListEl || item).getBoundingClientRect();
    const itemRect = item.getBoundingClientRect();
    const previewW = 136;
    const previewH = Math.round(previewW * COVER_H / COVER_W);
    const left = Math.min(
      Math.max(12, listRect.right - deckRect.left + 14),
      Math.max(12, deckRect.width - previewW - 12)
    );
    const rawTop = itemRect.top + itemRect.height / 2 - deckRect.top;
    const top = Math.min(
      Math.max(previewH / 2 + 12, rawTop),
      Math.max(previewH / 2 + 12, deckRect.height - previewH / 2 - 12)
    );
    tocPreviewEl.style.left = left.toFixed(1) + "px";
    tocPreviewEl.style.top = top.toFixed(1) + "px";
    tocPreviewEl.classList.add("is-visible");
  }

  if (tocListEl) {
    tocListEl.addEventListener("pointerleave", hideTocPreview);
  }

  tocItems.forEach(function (item) {
    const idx = parseInt(item.getAttribute("data-toc-index") || "0", 10);
    item.addEventListener("pointerenter", function (ev) {
      if (ev.pointerType !== "mouse") return;
      showTocPreview(item, idx);
    });
    item.addEventListener("pointerleave", function (ev) {
      if (ev.pointerType !== "mouse") return;
      if (!tocListEl || !tocListEl.contains(ev.relatedTarget)) {
        hideTocPreview();
      }
    });
    item.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      hideTocPreview();
      const cur = ((Math.round(state.roll) % n) + n) % n;
      /* Active TOC item → enter project (curtain); others only bring cover forward. */
      if (idx === cur && cards[idx] && window.SunhaoranCurtain && typeof window.SunhaoranCurtain.go === "function") {
        stopAutoLoop(true);
        const card = cards[idx];
        window.SunhaoranCurtain.go(card.href, {
          title: card.getAttribute("data-title") || undefined,
          num: String(idx + 1).padStart(2, "0"),
          swatch: card.getAttribute("data-swatch") || undefined
        });
        return;
      }
      goTo(idx);
    });
  });

  window.addEventListener("resize", hideTocPreview, { passive: true });
  root.addEventListener("wheel", hideTocPreview, { passive: true });

  function setTiltFromEvent(card, ev) {
    if (reduced() || ev.pointerType !== "mouse") {
      state.tiltTX = 0;
      state.tiltTY = 0;
      return;
    }
    const r = card.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = (ev.clientX - r.left) / r.width - 0.5; // -0.5 … 0.5
    const ny = (ev.clientY - r.top) / r.height - 0.5;
    // Stronger wobble that follows the cursor.
    state.tiltTX = (-ny * 16);
    state.tiltTY = (nx * 20);
  }

  function clearHover() {
    if (state.hover >= 0 && cards[state.hover]) {
      cards[state.hover].classList.remove("is-hover");
    }
    state.hover = -1;
    state.tiltTX = 0;
    state.tiltTY = 0;
  }

  function setHover(idx, ev) {
    if (state.hover === idx) {
      if (ev) setTiltFromEvent(cards[idx], ev);
      return;
    }
    if (state.hover >= 0 && cards[state.hover]) {
      cards[state.hover].classList.remove("is-hover");
    }
    state.hover = idx;
    if (cards[idx]) cards[idx].classList.add("is-hover");
    if (ev) setTiltFromEvent(cards[idx], ev);
  }

  cards.forEach(function (card, idx) {
    card.addEventListener("pointerenter", function (ev) {
      if (ev.pointerType === "mouse") setHover(idx, ev);
    });
    card.addEventListener("pointermove", function (ev) {
      if (ev.pointerType !== "mouse") return;
      setHover(idx, ev);
      // Don't fight an active drag-scroll.
      if (drag && drag.moved) return;
      setTiltFromEvent(card, ev);
    });
    card.addEventListener("pointerleave", function (ev) {
      if (ev.pointerType === "mouse" && state.hover === idx) clearHover();
    });
    // Stack card click: bring that project to front. Front card keeps normal link navigation.
    card.addEventListener("click", function (ev) {
      stopAutoLoop(true);
      const cur = ((Math.round(state.roll) % n) + n) % n;
      if (idx !== cur) {
        ev.preventDefault();
        ev.stopPropagation();
        goTo(idx);
      }
    });
  });

  function revealAtProjectOne() {
    state.autoLoop = false;
    state.autoCoast = false;
    state.autoSpring = false;
    state.autoArmed = false;
    state.autoVel = 0;
    state.roll = 0;
    state.target = 0;
    state.front = 0;
    syncMeta(0);
    place();
    root.classList.remove("is-autoplay", "is-bridging");
    root.classList.add("is-ready");
    root.style.setProperty("--cs-intro-chrome", "1");
    try {
      window.dispatchEvent(new CustomEvent("sunhaoran:deck-settled"));
    } catch (e) {}
  }

  size();
  syncMeta(0);
  root.style.setProperty("--cs-intro-chrome", "0");
  if (state.autoArmed) {
    root.classList.add("is-bridging");
    /* Splash converge → cascade lap; skip → land on 01 immediately. */
    window.addEventListener("sunhaoran:splash-exit", startAutoLoop, { once: true });
    window.addEventListener(
      "sunhaoran:splash-skip",
      function () {
        revealAtProjectOne();
      },
      { once: true }
    );
    window.addEventListener(
      "sunhaoran:splash-done",
      function () {
        if (state.autoArmed && !state.autoLoop && !state.autoCoast && !state.autoSpring) {
          startAutoLoop();
        }
      },
      { once: true }
    );
  } else {
    revealAtProjectOne();
  }
  place();
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(function () {
      size();
      place();
    }).observe(root);
  } else {
    window.addEventListener("resize", function () {
      size();
      place();
    });
  }

  (function loop(ts) {
    tick(ts);
    window.requestAnimationFrame(loop);
  })();
})();
