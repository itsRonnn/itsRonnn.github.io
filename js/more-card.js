(function () {
  var card = document.querySelector(".more-card");
  if (!card) return;

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var hopTimer = 0;

  function splitHopTargets() {
    card.querySelectorAll("[data-more-hop]").forEach(function (node) {
      if (node.dataset.split === "1") return;
      var text = node.textContent;
      node.textContent = "";
      var i = 0;
      Array.from(text).forEach(function (ch) {
        var span = document.createElement("span");
        span.className = "more-card__ch";
        span.textContent = ch === " " ? "\u00a0" : ch;
        if (ch !== " ") {
          span.style.setProperty("--i", String(i));
          i += 1;
        }
        node.appendChild(span);
      });
      node.dataset.split = "1";
    });
  }

  function playHop() {
    if (reduce.matches) return;
    card.classList.remove("is-hop");
    void card.offsetWidth;
    card.classList.add("is-hop");
    window.clearTimeout(hopTimer);
    var letters = card.querySelectorAll(".more-card__ch").length;
    hopTimer = window.setTimeout(function () {
      card.classList.remove("is-hop");
    }, 280 + letters * 40);
  }

  function setOn(on) {
    card.classList.toggle("is-on", on);
  }

  function decoDate() {
    var raw = "";
    try {
      raw = new URLSearchParams(window.location.search).get("decoDate") || "";
    } catch (e) {
      raw = "";
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    var now = new Date();
    var month = String(now.getMonth() + 1).padStart(2, "0");
    var day = String(now.getDate()).padStart(2, "0");
    return now.getFullYear() + "-" + month + "-" + day;
  }

  if (decoDate() > "2026-12-26") card.classList.add("is-deco-off");

  splitHopTargets();

  card.addEventListener("pointerenter", function () {
    setOn(true);
    playHop();
  });
  card.addEventListener("focus", function () {
    setOn(true);
    playHop();
  });
  card.addEventListener("pointerleave", function () {
    setOn(false);
  });
  card.addEventListener("blur", function () {
    if (!card.matches(":hover")) setOn(false);
  });
})();
