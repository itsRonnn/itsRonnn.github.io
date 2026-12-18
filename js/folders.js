(function () {
  function reduceMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function setCardAccess(folder, open) {
    folder.querySelectorAll(".folder-card").forEach(function (card) {
      if (open) {
        card.removeAttribute("aria-hidden");
        card.removeAttribute("tabindex");
      } else {
        card.setAttribute("aria-hidden", "true");
        card.setAttribute("tabindex", "-1");
      }
    });
  }

  function setChromeInert(on) {
    [".site-header", ".home-hero", ".home-contact", ".site-footer"].forEach(function (sel) {
      const el = document.querySelector(sel);
      if (el) el.inert = on;
    });
  }

  function syncStage(folder) {
    const stage = folder.closest("[data-folders]");
    if (!stage) return;
    stage.classList.toggle("is-open", folder.classList.contains("is-open"));
    stage.classList.toggle("is-tiled", folder.classList.contains("is-tiled"));
  }

  function untiltFolder(folder) {
    folder.classList.remove("is-tiled");
    document.documentElement.classList.remove("is-work-tiled");
    document.body.classList.remove("is-work-tiled");
    setChromeInert(false);
    const toggle = folder.querySelector("[data-folder-toggle]");
    if (toggle) toggle.focus();
    syncStage(folder);
  }

  function closeFolder(folder) {
    untiltFolder(folder);
    folder.classList.remove("is-open");
    const toggle = folder.querySelector("[data-folder-toggle]");
    if (toggle) toggle.setAttribute("aria-expanded", "false");
    setCardAccess(folder, false);
    syncStage(folder);
  }

  function openFolder(folder, folders) {
    folders.forEach(function (other) {
      if (other !== folder && other.classList.contains("is-open")) {
        closeFolder(other);
      }
    });
    folder.classList.add("is-open");
    const toggle = folder.querySelector("[data-folder-toggle]");
    if (toggle) toggle.setAttribute("aria-expanded", "true");
    setCardAccess(folder, true);
    syncStage(folder);
  }

  function tileFolder(folder, folders) {
    openFolder(folder, folders);
    folder.classList.add("is-tiled");
    document.documentElement.classList.add("is-work-tiled");
    document.body.classList.add("is-work-tiled");
    setChromeInert(true);
    const pocket = folder.querySelector(".folder-pocket");
    if (pocket) pocket.scrollTop = 0;
    const closeBtn = folder.querySelector("[data-folder-untilt]");
    if (closeBtn) closeBtn.focus();
    syncStage(folder);
  }

  function initFolders() {
    const stage = document.querySelector("[data-folders]");
    if (!stage) return;
    const folders = Array.from(stage.querySelectorAll("[data-folder]"));
    if (!folders.length) return;

    if (reduceMotion()) {
      stage.classList.add("is-reduced");
      folders.forEach(function (folder) {
        folder.classList.add("is-open");
        const toggle = folder.querySelector("[data-folder-toggle]");
        if (toggle) {
          toggle.setAttribute("aria-expanded", "true");
          toggle.setAttribute("disabled", "disabled");
        }
        setCardAccess(folder, true);
        syncStage(folder);
      });
      return;
    }

    folders.forEach(function (folder) {
      setCardAccess(folder, false);
      folder.addEventListener("click", function (ev) {
        if (ev.target.closest("[data-folder-untilt]")) {
          ev.preventDefault();
          ev.stopPropagation();
          untiltFolder(folder);
          return;
        }

        const card = ev.target.closest(".folder-card");
        if (card) {
          if (!folder.classList.contains("is-open")) {
            ev.preventDefault();
            openFolder(folder, folders);
          } else if (!folder.classList.contains("is-tiled")) {
            ev.preventDefault();
            tileFolder(folder, folders);
          }
          return;
        }

        if (folder.classList.contains("is-tiled")) {
          if (!ev.target.closest(".folder-card")) {
            ev.preventDefault();
            untiltFolder(folder);
          }
          return;
        }

        if (!ev.target.closest(".folder-shell") && !ev.target.closest("[data-folder-toggle]")) {
          return;
        }
        if (folder.classList.contains("is-open")) tileFolder(folder, folders);
        else openFolder(folder, folders);
      });
    });

    document.addEventListener("keydown", function (ev) {
      if (ev.key !== "Escape") return;
      folders.forEach(function (folder) {
        if (folder.classList.contains("is-tiled")) untiltFolder(folder);
        else if (folder.classList.contains("is-open")) closeFolder(folder);
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initFolders);
  } else {
    initFolders();
  }
})();
