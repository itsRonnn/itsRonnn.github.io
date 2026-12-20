/* Contact page interactive lanyard ID badge — unconditionally stable XPBD rope + rigid-body 3D flip */
(function () {
  "use strict";

  var stage = document.getElementById("contact-badge-stage");
  var card = document.getElementById("badge-card-3d");
  var ribbonPath = document.getElementById("lanyard-ribbon");
  var texturePath = document.getElementById("lanyard-texture");
  var shadowPath = document.getElementById("lanyard-shadow");
  var claspGroup = document.getElementById("lanyard-clasp");
  if (!stage || !card || !ribbonPath || !claspGroup) return;

  var glares = card.querySelectorAll(".badge-glare");
  var reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  var finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
  var reducedMotion = reducedMotionQuery.matches;

  // XPBD + rigid-body constants (calibrated to reference supple lanyard feel)
  var SEGMENTS = 4;               // 4 strap segments (5 nodes: 0=top anchor, 1..3=free, 4=card slot)
  var NODE_INV_MASS = 4.0;        // supple intermediate rope node responsiveness
  var GRAVITY = 38.0;             // world units / s^2 (reference ~40)
  var STRAP_COMPLIANCE = 0.00055; // elastic stretch compliance (soft pull, zero explosion)
  var GRAB_COMPLIANCE = 0.0016;   // supple pointer grab follow
  var LINEAR_DRAG = 2.05;         // exponential air drag on card velocity
  var ANGULAR_DRAG = 3.1;         // exponential air drag on card angular velocity
  var NODE_DRAG = 3.2;            // rope node damping
  var BREEZE_AMP = 0.014;         // subtle natural idle breathing breeze
  var TWIST_K = 30.0;             // 3D flip torsional spring stiffness (reference = 30)
  var TWIST_DAMP = 3.2;           // underdamped torsional damping (reference ~3, lively overshoot)
  var FLIP_IMPULSE = 8.8;         // rad/s initial flip angular velocity (reference ~9)
  var SUBSTEPS = 8;               // substeps per frame
  var SOLVER_ITERS = 4;           // XPBD constraint iterations per substep
  var TAP_MAX_DIST = 6;           // px
  var TAP_MAX_TIME = 450;         // ms

  // Geometry metrics (world units: cardH = 2.75u)
  var stageW = 280;
  var stageH = 556;
  var cardW = 280;
  var cardH = 416;
  var pxPerUnit = 151;
  var cardW_u = 1.85;
  var cardH_u = 2.75;
  var slotOffsetPx = 19;
  var hangOffset_u = 1.25;
  var cardInvMass = 1.0;
  var cardInvIz = 1.1;
  var strapLen_u = 0.64;
  var segLen_u = strapLen_u / SEGMENTS;
  var anchorX_u = 0;
  var anchorY_u = 0;
  var ribbonHalfW = 10.5;
  var isMobileLayout = false;

  // Dynamic state (current & previous for XPBD velocity update)
  var nodes = [];
  var cx = 0, cy = 0, vx = 0, vy = 0;
  var rz = 0, vz = 0;
  var ry = 0, vyRot = 0, ryTarget = 0;
  var rx = 0, vxRot = 0;
  var isFlipped = false;

  // Pointer grab state
  var dragging = false;
  var activePointerId = null;
  var grabLocalX = 0;
  var grabLocalY = 0;
  var pointerTargetX = 0;
  var pointerTargetY = 0;
  var downClientX = 0;
  var downClientY = 0;
  var downTime = 0;
  var movedBeyondTap = false;

  // Desktop hover gentle brush
  var lastHoverX = null;
  var lastHoverTime = 0;

  var rafId = null;
  var lastTime = 0;
  var breezePhase = 0.7;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function softClamp(v, lo, hi, knee) {
    if (v < lo) return lo - knee * Math.tanh((lo - v) / knee);
    if (v > hi) return hi + knee * Math.tanh((v - hi) / knee);
    return v;
  }

  function updateAria() {
    card.setAttribute("aria-pressed", isFlipped ? "true" : "false");
    card.classList.toggle("is-flipped", isFlipped);
  }

  function measure(resetPose) {
    var sRect = stage.getBoundingClientRect();
    stageW = sRect.width || 280;
    stageH = sRect.height || 556;
    cardW = card.offsetWidth || 280;
    cardH = card.offsetHeight || 416;
    isMobileLayout = window.innerWidth <= 859;

    cardH_u = 2.75;
    pxPerUnit = cardH / cardH_u;
    cardW_u = cardW / pxPerUnit;
    slotOffsetPx = isMobileLayout ? 18 : 19;
    hangOffset_u = (cardH * 0.5 - slotOffsetPx) / pxPerUnit;
    var iz = (cardW_u * cardW_u + cardH_u * cardH_u) / 12;
    cardInvIz = 1 / iz;

    // Strap hangs cleanly from top edge of stage (flush under site-header on desktop)
    var strapPx = isMobileLayout ? 72 : 96;
    strapLen_u = strapPx / pxPerUnit;
    segLen_u = strapLen_u / SEGMENTS;
    anchorX_u = 0;
    anchorY_u = 0;
    ribbonHalfW = isMobileLayout ? 9.5 : 10.5;

    if (resetPose || nodes.length === 0) {
      initRestPose();
    }
  }

  function initRestPose() {
    var slotRestY = anchorY_u + strapLen_u;
    cx = anchorX_u;
    cy = slotRestY + hangOffset_u;
    vx = 0;
    vy = 0;
    rz = 0;
    vz = 0;
    rx = 0;
    vxRot = 0;
    ryTarget = isFlipped ? Math.PI : 0;
    ry = ryTarget;
    vyRot = 0;

    nodes = [];
    for (var i = 0; i <= SEGMENTS; i++) {
      var t = i / SEGMENTS;
      var ny = anchorY_u + strapLen_u * t;
      nodes.push({ x: anchorX_u, y: ny, px: anchorX_u, py: ny, vx: 0, vy: 0 });
    }
  }

  function slotWorldPos() {
    return {
      x: cx + Math.sin(rz) * hangOffset_u,
      y: cy - Math.cos(rz) * hangOffset_u
    };
  }

  function clientToWorld(clientX, clientY) {
    var rect = stage.getBoundingClientRect();
    return {
      x: (clientX - rect.left - stageW * 0.5) / pxPerUnit,
      y: (clientY - rect.top) / pxPerUnit
    };
  }

  function worldToStagePx(wx, wy) {
    return {
      x: stageW * 0.5 + wx * pxPerUnit,
      y: wy * pxPerUnit
    };
  }

  function boundDragTarget(wx, wy) {
    var minX = isMobileLayout ? -0.34 : -0.78;
    var maxX = isMobileLayout ? 0.34 : 0.62;
    var minY = anchorY_u + (isMobileLayout ? 0.42 : 0.32);
    var maxY = anchorY_u + strapLen_u + hangOffset_u * 1.48;
    return {
      x: softClamp(wx, minX, maxX, 0.16),
      y: softClamp(wy, minY, maxY, 0.22)
    };
  }

  function stepXPBD(dt) {
    var n = nodes.length;
    var invDt = 1 / dt;
    var alphaStrap = STRAP_COMPLIANCE / (dt * dt);
    var alphaGrab = GRAB_COMPLIANCE / (dt * dt);

    // 1. Save previous positions
    var prevCx = cx;
    var prevCy = cy;
    var prevRz = rz;
    for (var i = 1; i < n - 1; i++) {
      nodes[i].px = nodes[i].x;
      nodes[i].py = nodes[i].y;
    }

    // 2. Predict positions under gravity + gentle idle breeze
    var breezeAx = 0;
    if (!dragging && BREEZE_AMP > 0) {
      breezePhase += dt;
      breezeAx =
        BREEZE_AMP *
        (Math.sin(breezePhase * 1.15) * 0.65 + Math.sin(breezePhase * 0.47 + 1.2) * 0.35) *
        GRAVITY;
    }

    vx += breezeAx * dt;
    vy += GRAVITY * dt;
    cx += vx * dt;
    cy += vy * dt;
    rz += vz * dt;

    for (var j = 1; j < n - 1; j++) {
      nodes[j].vy += GRAVITY * dt;
      nodes[j].x += nodes[j].vx * dt;
      nodes[j].y += nodes[j].vy * dt;
    }

    // 3. XPBD constraint solver iterations
    for (var iter = 0; iter < SOLVER_ITERS; iter++) {
      // Pin top anchor
      nodes[0].x = anchorX_u;
      nodes[0].y = anchorY_u;

      // Sync end node to card punch slot
      var slot = slotWorldPos();
      nodes[n - 1].x = slot.x;
      nodes[n - 1].y = slot.y;

      // One-way tensile strap segments (0 .. SEGMENTS-2 between rope nodes)
      for (var s = 0; s < SEGMENTS - 1; s++) {
        var a = nodes[s];
        var b = nodes[s + 1];
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var d = Math.hypot(dx, dy);
        if (d > segLen_u && d > 1e-6) {
          var C = d - segLen_u;
          var wa = s === 0 ? 0 : NODE_INV_MASS;
          var wb = NODE_INV_MASS;
          var wSum = wa + wb + alphaStrap;
          var corr = C / wSum;
          var nx = dx / d;
          var ny = dy / d;
          if (wa > 0) {
            a.x += nx * corr * wa;
            a.y += ny * corr * wa;
          }
          b.x -= nx * corr * wb;
          b.y -= ny * corr * wb;
        }
      }

      // Last segment couples node[SEGMENTS-1] to card rigid body at punch slot
      var lastNode = nodes[SEGMENTS - 1];
      slot = slotWorldPos();
      var ldx = slot.x - lastNode.x;
      var ldy = slot.y - lastNode.y;
      var ld = Math.hypot(ldx, ldy);
      if (ld > segLen_u && ld > 1e-6) {
        var lC = ld - segLen_u;
        var lnx = ldx / ld;
        var lny = ldy / ld;
        var rSlotX = slot.x - cx;
        var rSlotY = slot.y - cy;
        var rCrossN = rSlotX * lny - rSlotY * lnx;
        var wCardEff = cardInvMass + rCrossN * rCrossN * cardInvIz;
        var wNode = NODE_INV_MASS;
        var lLambda = lC / (wNode + wCardEff + alphaStrap);

        // Move rope node toward card slot
        lastNode.x += lnx * lLambda * wNode;
        lastNode.y += lny * lLambda * wNode;

        // Pull card center & apply torque around Z
        cx -= lnx * lLambda * cardInvMass;
        cy -= lny * lLambda * cardInvMass;
        rz -= rCrossN * lLambda * cardInvIz;
      }

      // Gentle bend-smoothing on intermediate rope nodes so slack curve stays supple
      for (var k = 1; k < n - 1; k++) {
        var mx = 0.5 * (nodes[k - 1].x + nodes[k + 1].x);
        var my = 0.5 * (nodes[k - 1].y + nodes[k + 1].y);
        nodes[k].x += (mx - nodes[k].x) * 0.06;
        nodes[k].y += (my - nodes[k].y) * 0.06;
      }

      // Pointer grab constraint on grabbed point of card
      if (dragging) {
        var cosZ = Math.cos(rz);
        var sinZ = Math.sin(rz);
        var gWorldX = cx + grabLocalX * cosZ - grabLocalY * sinZ;
        var gWorldY = cy + grabLocalX * sinZ + grabLocalY * cosZ;
        var gdx = pointerTargetX - gWorldX;
        var gdy = pointerTargetY - gWorldY;
        var gd = Math.hypot(gdx, gdy);
        if (gd > 1e-5) {
          var gnx = gdx / gd;
          var gny = gdy / gd;
          var rGrabX = gWorldX - cx;
          var rGrabY = gWorldY - cy;
          var grCrossN = rGrabX * gny - rGrabY * gnx;
          var wGrab = cardInvMass + grCrossN * grCrossN * cardInvIz;
          var gLambda = gd / (wGrab + alphaGrab);

          cx += gnx * gLambda * cardInvMass;
          cy += gny * gLambda * cardInvMass;
          rz += grCrossN * gLambda * cardInvIz;
        }
      }

      // Soft geometric envelope: keep card clear of header/top edge & mobile side edges
      var minSlotY = anchorY_u + (isMobileLayout ? 0.24 : 0.2);
      var curSlot = slotWorldPos();
      if (curSlot.y < minSlotY) {
        cy += (minSlotY - curSlot.y) * 0.45;
      }

      var maxXBound = isMobileLayout ? 0.36 : 0.85;
      var minXBound = isMobileLayout ? -0.36 : -0.85;
      if (cx < minXBound) cx += (minXBound - cx) * 0.35;
      if (cx > maxXBound) cx += (maxXBound - cx) * 0.35;

      var maxTilt = isMobileLayout ? 0.38 : 0.78;
      if (rz > maxTilt) rz = maxTilt;
      if (rz < -maxTilt) rz = -maxTilt;
    }

    // 4. Derive velocities from XPBD position deltas + unconditional exponential damping
    var linDecay = Math.exp(-LINEAR_DRAG * dt);
    var angDecay = Math.exp(-ANGULAR_DRAG * dt);
    var nodeDecay = Math.exp(-NODE_DRAG * dt);

    vx = clamp((cx - prevCx) * invDt * linDecay, -35, 35);
    vy = clamp((cy - prevCy) * invDt * linDecay, -35, 35);
    vz = clamp((rz - prevRz) * invDt * angDecay, -24, 24);

    for (var m = 1; m < n - 1; m++) {
      nodes[m].vx = clamp((nodes[m].x - nodes[m].px) * invDt * nodeDecay, -35, 35);
      nodes[m].vy = clamp((nodes[m].y - nodes[m].py) * invDt * nodeDecay, -35, 35);
    }

    // Final sync of anchor & end node
    nodes[0].x = anchorX_u;
    nodes[0].y = anchorY_u;
    var finalSlot = slotWorldPos();
    nodes[n - 1].x = finalSlot.x;
    nodes[n - 1].y = finalSlot.y;

    // 5. 3D torsional flip spring (Y-axis, underdamped like reference)
    var aeroYaw = clamp(-vx * 0.045, -0.26, 0.26);
    var twistErr = ryTarget + aeroYaw - ry;
    var twistAcc = TWIST_K * twistErr - TWIST_DAMP * vyRot;
    vyRot += twistAcc * dt;
    ry += vyRot * dt;

    // 6. Subtle pitch coupling (X-axis)
    var targetRx = clamp(-vy * 0.024, -0.18, 0.18);
    var rxAcc = 28 * (targetRx - rx) - 7.5 * vxRot;
    vxRot += rxAcc * dt;
    rx += vxRot * dt;
  }

  function catmullRom(p0, p1, p2, p3, t) {
    var t2 = t * t;
    var t3 = t2 * t;
    return {
      x:
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
      y:
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
    };
  }

  function renderLanyardAndClasp(slotPx) {
    var pts = [];
    for (var i = 0; i < nodes.length - 1; i++) {
      pts.push(worldToStagePx(nodes[i].x, nodes[i].y));
    }

    var prevPx = pts[pts.length - 1];
    var segDx = slotPx.x - prevPx.x;
    var segDy = slotPx.y - prevPx.y;
    var ropeAngle = Math.atan2(segDy, segDx) - Math.PI * 0.5;
    var diff = Math.atan2(Math.sin(rz - ropeAngle), Math.cos(rz - ropeAngle));
    var claspAngle = ropeAngle + diff * 0.3;

    var claspLen = 22;
    var claspTop = {
      x: slotPx.x + Math.sin(claspAngle) * claspLen,
      y: slotPx.y - Math.cos(claspAngle) * claspLen
    };
    pts.push(claspTop);

    var samples = [];
    var stepsPerSeg = 7;
    var m = pts.length;
    var totalLen = 0;

    for (var s = 0; s < m - 1; s++) {
      var p0 = pts[Math.max(0, s - 1)];
      var p1 = pts[s];
      var p2 = pts[s + 1];
      var p3 = pts[Math.min(m - 1, s + 2)];
      var count = s === m - 2 ? stepsPerSeg + 1 : stepsPerSeg;
      for (var k = 0; k < count; k++) {
        var u = k / stepsPerSeg;
        var pt = catmullRom(p0, p1, p2, p3, u);
        if (samples.length > 0) {
          var prev = samples[samples.length - 1];
          totalLen += Math.hypot(pt.x - prev.x, pt.y - prev.y);
        }
        samples.push(pt);
      }
    }

    var restPx = Math.max(24, strapLen_u * pxPerUnit - claspLen);
    var stretchNarrow = clamp(Math.pow(restPx / Math.max(restPx * 0.72, totalLen), 0.35), 0.8, 1.04);

    var leftEdge = [];
    var rightEdge = [];
    var shadowLeft = [];
    var shadowRight = [];
    var twistTotal = ry;
    var totalSamples = samples.length;

    for (var idx = 0; idx < totalSamples; idx++) {
      var t = idx / (totalSamples - 1);
      var curr = samples[idx];
      var before = samples[Math.max(0, idx - 1)];
      var after = samples[Math.min(totalSamples - 1, idx + 1)];
      var tx = after.x - before.x;
      var ty = after.y - before.y;
      var tLen = Math.hypot(tx, ty) || 1;
      var nx = -ty / tLen;
      var ny = tx / tLen;

      var localTwist = twistTotal * Math.pow(t, 1.3);
      var widthFactor = Math.max(0.2, Math.abs(Math.cos(localTwist)));
      var hw = ribbonHalfW * stretchNarrow * widthFactor;

      leftEdge.push((curr.x + nx * hw).toFixed(2) + "," + (curr.y + ny * hw).toFixed(2));
      rightEdge.push((curr.x - nx * hw).toFixed(2) + "," + (curr.y - ny * hw).toFixed(2));

      shadowLeft.push((curr.x + nx * hw + 2).toFixed(2) + "," + (curr.y + ny * hw + 3.5).toFixed(2));
      shadowRight.push((curr.x - nx * hw + 2).toFixed(2) + "," + (curr.y - ny * hw + 3.5).toFixed(2));
    }

    var dRibbon = "M" + leftEdge.join(" L") + " L" + rightEdge.reverse().join(" L") + " Z";
    var dShadow = "M" + shadowLeft.join(" L") + " L" + shadowRight.reverse().join(" L") + " Z";

    ribbonPath.setAttribute("d", dRibbon);
    if (texturePath) texturePath.setAttribute("d", dRibbon);
    if (shadowPath) shadowPath.setAttribute("d", dShadow);

    var deg = (claspAngle * 180) / Math.PI;
    claspGroup.setAttribute(
      "transform",
      "translate(" + claspTop.x.toFixed(2) + " " + claspTop.y.toFixed(2) + ") rotate(" + deg.toFixed(2) + ")"
    );
  }

  function render() {
    var slot = slotWorldPos();
    var slotPx = worldToStagePx(slot.x, slot.y);

    var topCenterX = slotPx.x + Math.sin(rz) * slotOffsetPx;
    var topCenterY = slotPx.y - Math.cos(rz) * slotOffsetPx;
    var cardLeft = topCenterX - cardW * 0.5;
    var cardTop = topCenterY;

    var rzDeg = (rz * 180) / Math.PI;
    var ryDeg = (ry * 180) / Math.PI;
    var rxDeg = (rx * 180) / Math.PI;

    card.style.transform =
      "translate3d(" +
      cardLeft.toFixed(2) +
      "px," +
      cardTop.toFixed(2) +
      "px,0) rotateZ(" +
      rzDeg.toFixed(3) +
      "deg) rotateY(" +
      ryDeg.toFixed(3) +
      "deg) rotateX(" +
      rxDeg.toFixed(3) +
      "deg)";

    renderLanyardAndClasp(slotPx);

    if (!reducedMotion && glares.length) {
      var motion = Math.min(1, Math.abs(rzDeg) * 0.04 + Math.abs(vyRot) * 0.1 + Math.abs(vx) * 0.12);
      var gx = clamp(50 - rzDeg * 1.1 - Math.sin(ry) * 28, 16, 84);
      var gy = clamp(26 + rxDeg * 1.5, 14, 72);
      var op = motion * 0.42;
      for (var i = 0; i < glares.length; i++) {
        glares[i].style.setProperty("--glare-x", gx.toFixed(1) + "%");
        glares[i].style.setProperty("--glare-y", gy.toFixed(1) + "%");
        glares[i].style.setProperty("--glare-opacity", op.toFixed(3));
      }
    }
  }

  function renderStaticReducedMotion() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    initRestPose();
    render();
    for (var i = 0; i < glares.length; i++) {
      glares[i].style.setProperty("--glare-opacity", "0");
    }
  }

  function tick(now) {
    if (reducedMotion) {
      rafId = null;
      return;
    }
    var dt = (now - lastTime) / 1000;
    lastTime = now;
    dt = clamp(dt, 1 / 240, 1 / 30);

    var h = dt / SUBSTEPS;
    for (var i = 0; i < SUBSTEPS; i++) {
      stepXPBD(h);
    }

    render();
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (reducedMotion || rafId !== null) return;
    lastTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function triggerFlip(direction) {
    isFlipped = !isFlipped;
    updateAria();
    if (reducedMotion) {
      renderStaticReducedMotion();
      return;
    }
    var dir = direction < 0 ? -1 : 1;
    ryTarget += dir * Math.PI;
    vyRot += dir * FLIP_IMPULSE;
    vz += dir * 0.32;
    vx += dir * 0.18;
    startLoop();
  }

  // Pointer drag & tap
  card.addEventListener("pointerdown", function (e) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    activePointerId = e.pointerId;
    downClientX = e.clientX;
    downClientY = e.clientY;
    downTime = performance.now();
    movedBeyondTap = false;

    if (reducedMotion) return;

    dragging = true;
    card.classList.add("is-dragging");
    try {
      card.setPointerCapture(e.pointerId);
    } catch (_) {}

    var wPt = clientToWorld(e.clientX, e.clientY);
    var dx = wPt.x - cx;
    var dy = wPt.y - cy;
    var cosZ = Math.cos(rz);
    var sinZ = Math.sin(rz);
    grabLocalX = clamp(dx * cosZ + dy * sinZ, -cardW_u * 0.48, cardW_u * 0.48);
    grabLocalY = clamp(-dx * sinZ + dy * cosZ, -cardH_u * 0.48, cardH_u * 0.48);

    var bounded = boundDragTarget(wPt.x, wPt.y);
    pointerTargetX = bounded.x;
    pointerTargetY = bounded.y;
    startLoop();
  });

  card.addEventListener("pointermove", function (e) {
    var now = performance.now();

    if (dragging && e.pointerId === activePointerId) {
      var dist = Math.hypot(e.clientX - downClientX, e.clientY - downClientY);
      if (dist > TAP_MAX_DIST) {
        movedBeyondTap = true;
      }
      var wPt = clientToWorld(e.clientX, e.clientY);
      var bounded = boundDragTarget(wPt.x, wPt.y);
      pointerTargetX = bounded.x;
      pointerTargetY = bounded.y;
      return;
    }

    if (!reducedMotion && !dragging && e.pointerType === "mouse" && finePointerQuery.matches) {
      if (lastHoverX !== null && now - lastHoverTime < 100) {
        var hdx = e.clientX - lastHoverX;
        var hdt = Math.max(0.008, (now - lastHoverTime) / 1000);
        var hvx = hdx / hdt;
        if (Math.abs(hvx) > 95) {
          var impulse = clamp((hvx / pxPerUnit) * 0.06, -1.2, 1.2);
          vx += impulse;
          vz -= impulse * 0.45;
        }
      }
      lastHoverX = e.clientX;
      lastHoverTime = now;
    }
  });

  card.addEventListener("pointerleave", function () {
    lastHoverX = null;
  });

  function endPointer(e, cancelled) {
    if (activePointerId !== null && e.pointerId !== activePointerId) return;

    var elapsed = performance.now() - downTime;
    var dist = Math.hypot(e.clientX - downClientX, e.clientY - downClientY);
    var isTap = !cancelled && !movedBeyondTap && dist <= TAP_MAX_DIST && elapsed < TAP_MAX_TIME;

    if (reducedMotion) {
      activePointerId = null;
      if (isTap) triggerFlip(1);
      return;
    }

    if (!dragging) return;
    dragging = false;
    activePointerId = null;
    card.classList.remove("is-dragging");
    try {
      card.releasePointerCapture(e.pointerId);
    } catch (_) {}

    if (isTap) {
      var wPt = clientToWorld(e.clientX, e.clientY);
      var dir = wPt.x >= cx ? 1 : -1;
      triggerFlip(dir);
    } else if (!cancelled && Math.abs(vx) > 9.5) {
      triggerFlip(vx > 0 ? 1 : -1);
    }
  }

  card.addEventListener("pointerup", function (e) {
    endPointer(e, false);
  });

  card.addEventListener("pointercancel", function (e) {
    endPointer(e, true);
  });

  card.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      triggerFlip(1);
    }
  });

  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      measure(true);
      render();
    }, 80);
  });

  if (typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", function (ev) {
      reducedMotion = ev.matches;
      if (reducedMotion) {
        renderStaticReducedMotion();
      } else {
        startLoop();
      }
    });
  }

  updateAria();
  measure(true);
  if (reducedMotion) {
    renderStaticReducedMotion();
  } else {
    // Gentle entrance sway that settles cleanly in ~1.5s
    vx = 0.72;
    vz = -0.35;
    render();
    startLoop();
  }
})();
