/* Contact page 3D pendulum ID badge physics & interaction */
(function () {
  "use strict";

  var stage = document.getElementById("contact-badge-stage");
  var pendulum = document.getElementById("badge-pendulum");
  var card = document.getElementById("badge-card-3d");
  if (!stage || !pendulum || !card) return;

  var glares = card.querySelectorAll(".badge-glare");

  var reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  var finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
  var reducedMotion = reducedMotionQuery.matches;

  // Physics constants
  var SWING_K = 22;         // Pendulum restoring stiffness
  var SWING_DAMP = 2.4;     // Pendulum damping
  var SWING_MAX = 30;       // Max swing angle in degrees (keeps badge clear of email column)
  var FLIP_K = 42;          // Spring stiffness for 180deg flip
  var FLIP_DAMP = 8.4;      // Spring damping for flip
  var FLICK_THRESHOLD = 820; // px/s horizontal release speed to trigger flip
  var TAP_MAX_DIST = 8;     // px
  var TAP_MAX_TIME = 300;   // ms

  // State
  var swingAngle = 0;
  var swingVel = 0;
  var flipTarget = 0;
  var flipAngle = 0;
  var flipVel = 0;
  var twistY = 0;
  var twistVel = 0;
  var tiltX = 0;
  var tiltVel = 0;
  var isFlipped = false;

  var dragging = false;
  var activePointerId = null;
  var startX = 0;
  var startY = 0;
  var startTime = 0;
  var startSwing = 0;
  var lastX = 0;
  var lastMoveTime = 0;
  var velocitySamples = [];

  var lastHoverX = null;
  var lastHoverTime = 0;

  var rafId = null;
  var lastFrameTime = 0;

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function updateAria() {
    card.setAttribute("aria-pressed", isFlipped ? "true" : "false");
    card.classList.toggle("is-flipped", isFlipped);
  }

  function setGlare(xPct, yPct, opacity) {
    for (var i = 0; i < glares.length; i++) {
      glares[i].style.setProperty("--glare-x", xPct.toFixed(1) + "%");
      glares[i].style.setProperty("--glare-y", yPct.toFixed(1) + "%");
      glares[i].style.setProperty("--glare-opacity", opacity.toFixed(3));
    }
  }

  function render() {
    pendulum.style.transform = "rotateZ(" + swingAngle.toFixed(3) + "deg)";
    var totalY = flipAngle + twistY;
    card.style.transform =
      "rotateY(" + totalY.toFixed(3) + "deg) rotateX(" + tiltX.toFixed(3) + "deg)";

    var motionEnergy = Math.min(
      1,
      (Math.abs(swingAngle) + Math.abs(twistY) * 1.4 + Math.abs(flipVel) * 0.08) / 28
    );
    var glareX = clamp(50 - swingAngle * 1.2 - twistY * 1.1, 15, 85);
    var glareY = clamp(28 + tiltX * 1.6, 15, 75);
    setGlare(glareX, glareY, reducedMotion ? 0 : motionEnergy * 0.72);
  }

  function resetStatic() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    swingAngle = 0;
    swingVel = 0;
    twistY = 0;
    twistVel = 0;
    tiltX = 0;
    tiltVel = 0;
    flipVel = 0;
    flipTarget = isFlipped ? 180 : 0;
    flipAngle = flipTarget;
    pendulum.style.transform = "";
    card.style.transform = isFlipped ? "rotateY(180deg)" : "";
    setGlare(50, 28, 0);
  }

  function startLoop() {
    if (reducedMotion || rafId !== null) return;
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function tick(now) {
    var dt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    if (dt > 0.033) dt = 0.033;
    if (dt < 0.001) dt = 0.001;

    if (!dragging) {
      // Damped harmonic pendulum
      var swingAcc = -SWING_K * swingAngle - SWING_DAMP * swingVel;
      swingVel += swingAcc * dt;
      swingAngle += swingVel * dt;

      if (swingAngle > SWING_MAX) {
        swingAngle = SWING_MAX;
        if (swingVel > 0) swingVel *= -0.35;
      } else if (swingAngle < -SWING_MAX) {
        swingAngle = -SWING_MAX;
        if (swingVel < 0) swingVel *= -0.35;
      }

      // Aerodynamic twistY coupled lightly to swing velocity, springs back to 0
      var targetTwist = clamp(swingVel * 0.14, -20, 20);
      var twistAcc = 32 * (targetTwist - twistY) - 7.5 * twistVel;
      twistVel += twistAcc * dt;
      twistY += twistVel * dt;

      // TiltX springs back to 0
      var tiltAcc = -28 * tiltX - 7 * tiltVel;
      tiltVel += tiltAcc * dt;
      tiltX += tiltVel * dt;
    }

    // Flip spring
    var flipErr = flipTarget - flipAngle;
    var flipAcc = FLIP_K * flipErr - FLIP_DAMP * flipVel;
    flipVel += flipAcc * dt;
    flipAngle += flipVel * dt;

    render();

    var atRest =
      !dragging &&
      Math.abs(swingAngle) < 0.03 &&
      Math.abs(swingVel) < 0.08 &&
      Math.abs(flipErr) < 0.04 &&
      Math.abs(flipVel) < 0.08 &&
      Math.abs(twistY) < 0.04 &&
      Math.abs(twistVel) < 0.08 &&
      Math.abs(tiltX) < 0.04 &&
      Math.abs(tiltVel) < 0.08;

    if (atRest) {
      swingAngle = 0;
      swingVel = 0;
      flipAngle = flipTarget;
      flipVel = 0;
      twistY = 0;
      twistVel = 0;
      tiltX = 0;
      tiltVel = 0;
      render();
      rafId = null;
      return;
    }

    rafId = requestAnimationFrame(tick);
  }

  function triggerFlip(direction) {
    isFlipped = !isFlipped;
    updateAria();
    if (reducedMotion) {
      resetStatic();
      return;
    }
    var dir = direction < 0 ? -1 : 1;
    flipTarget += dir * 180;
    // Slight tactile impulse when tapped
    if (Math.abs(swingVel) < 12) {
      swingVel += dir * 18;
    }
    startLoop();
  }

  function recordVelocity(x, now) {
    velocitySamples.push({ x: x, t: now });
    var cutoff = now - 90;
    while (velocitySamples.length > 2 && velocitySamples[0].t < cutoff) {
      velocitySamples.shift();
    }
  }

  function computeReleaseVelocity() {
    if (velocitySamples.length < 2) return 0;
    var first = velocitySamples[0];
    var last = velocitySamples[velocitySamples.length - 1];
    var dt = (last.t - first.t) / 1000;
    if (dt <= 0.002) return 0;
    return (last.x - first.x) / dt; // px/s
  }

  // Pointer drag & tap
  card.addEventListener("pointerdown", function (e) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (reducedMotion) {
      // Handle tap on pointerup without starting drag physics
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startTime = performance.now();
      return;
    }
    dragging = true;
    activePointerId = e.pointerId;
    card.classList.add("is-dragging");
    try {
      card.setPointerCapture(e.pointerId);
    } catch (_) {}

    startX = e.clientX;
    startY = e.clientY;
    lastX = e.clientX;
    startTime = performance.now();
    lastMoveTime = startTime;
    startSwing = swingAngle;
    swingVel = 0;
    velocitySamples = [{ x: e.clientX, t: startTime }];
    startLoop();
  });

  card.addEventListener("pointermove", function (e) {
    var now = performance.now();

    if (dragging && e.pointerId === activePointerId) {
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      var stepDx = e.clientX - lastX;
      var stepDt = Math.max(0.004, (now - lastMoveTime) / 1000);

      // Drag right swings badge left (negative Z) or follows finger?
      // Moving card right pivots pendulum counter-clockwise (negative rotateZ in CSS).
      var rawAngle = startSwing - dx * 0.16;
      // Soft resistance near bounds
      swingAngle = SWING_MAX * Math.tanh(rawAngle / SWING_MAX);

      var instVx = stepDx / stepDt;
      twistY = clamp(twistY * 0.6 + clamp(instVx * 0.018, -24, 24) * 0.4, -24, 24);
      tiltX = clamp(-dy * 0.05, -10, 10);

      lastX = e.clientX;
      lastMoveTime = now;
      recordVelocity(e.clientX, now);
      return;
    }

    // Desktop hover gentle brush impulse
    if (
      !reducedMotion &&
      e.pointerType === "mouse" &&
      finePointerQuery.matches &&
      !dragging
    ) {
      if (lastHoverX !== null && now - lastHoverTime < 120) {
        var hdx = e.clientX - lastHoverX;
        var hdt = Math.max(0.008, (now - lastHoverTime) / 1000);
        var hvx = hdx / hdt;
        if (Math.abs(hvx) > 60) {
          var impulse = clamp(-hvx * 0.032, -38, 38);
          swingVel = clamp(swingVel + impulse * 0.35, -55, 55);
          twistVel = clamp(twistVel + clamp(hvx * 0.04, -45, 45) * 0.3, -70, 70);
          startLoop();
        }
      }
      lastHoverX = e.clientX;
      lastHoverTime = now;
    }
  });

  card.addEventListener("pointerleave", function () {
    lastHoverX = null;
  });

  function endDrag(e, cancelled) {
    if (activePointerId !== null && e.pointerId !== activePointerId) return;

    var now = performance.now();
    var totalDx = e.clientX - startX;
    var totalDy = e.clientY - startY;
    var dist = Math.hypot(totalDx, totalDy);
    var elapsed = now - startTime;

    if (reducedMotion) {
      activePointerId = null;
      if (!cancelled && dist <= TAP_MAX_DIST && elapsed <= TAP_MAX_TIME) {
        triggerFlip(1);
      }
      return;
    }

    if (!dragging) return;
    dragging = false;
    activePointerId = null;
    card.classList.remove("is-dragging");
    try {
      card.releasePointerCapture(e.pointerId);
    } catch (_) {}

    if (!cancelled && dist <= TAP_MAX_DIST && elapsed <= TAP_MAX_TIME) {
      triggerFlip(1);
      return;
    }

    var vx = computeReleaseVelocity();
    // Inject horizontal flick into pendulum velocity
    swingVel = clamp(-vx * 0.11, -180, 180);

    if (!cancelled && Math.abs(vx) >= FLICK_THRESHOLD) {
      triggerFlip(vx > 0 ? 1 : -1);
      flipVel += clamp(vx * 0.35, -420, 420);
    } else {
      startLoop();
    }
  }

  card.addEventListener("pointerup", function (e) {
    endDrag(e, false);
  });

  card.addEventListener("pointercancel", function (e) {
    endDrag(e, true);
  });

  // Keyboard accessibility: Enter / Space flips the badge
  card.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      triggerFlip(1);
    }
  });

  // React to runtime reduced-motion changes
  if (typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", function (ev) {
      reducedMotion = ev.matches;
      if (reducedMotion) {
        resetStatic();
      }
    });
  }

  updateAria();
  render();
})();
