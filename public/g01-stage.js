/* ==========================================================================
   G-01 Full-Screen Persona Stage Controller (v16)
   - Hosts full-viewport G-01 video stage (G-01 framed right)
   - Frame-locked syncVideo() invoked directly by G01PageFX on the same tick!
   ========================================================================== */
(() => {
  const SKINS = [
    { id: "default", label: "星穹青" },
    { id: "prism", label: "怪盗绯" },
    { id: "aurora", label: "极光蓝" },
    { id: "heterochromia", label: "异瞳金" },
  ];

  let skinIdx = Math.max(0, SKINS.findIndex((s) => s.id === (localStorage.getItem("g01_skin") || "default")));
  let fullStage = null;

  function bridge() {
    return window.__RELAY_BRIDGE__ || null;
  }

  function applySkin() {
    const skin = SKINS[skinIdx] || SKINS[0];
    if (skin.id === "default") document.body.removeAttribute("data-skin");
    else document.body.setAttribute("data-skin", skin.id);
    localStorage.setItem("g01_skin", skin.id);
  }

  function mountStage() {
    const host = document.getElementById("g01FullStage");
    if (host && window.G01FullStage) {
      fullStage = new window.G01FullStage(host);
      fullStage.mount();
    }
    applySkin();
  }

  function onChoreograph(key) {
    const aura = key === "playground" ? "models" : key === "context" ? "logs" : key || "overview";
    document.body.setAttribute("data-aura", aura);
  }

  function syncVideo(key, onFrameStarted) {
    if (fullStage) fullStage.syncPlay(key, onFrameStarted);
    else if (typeof onFrameStarted === "function") onFrameStarted();
  }

  function clearAction() {
    if (fullStage && fullStage._clearActions) fullStage._clearActions();
  }

  function bindEvents() {
    window.addEventListener(
      "pointermove",
      (e) => {
        if (!fullStage) return;
        const nx = (e.clientX / window.innerWidth - 0.5) * 2;
        const ny = (e.clientY / window.innerHeight - 0.5) * 2;
        fullStage.setPointer(nx, ny);
      },
      { passive: true }
    );

    document.addEventListener("visibilitychange", () => {
      if (fullStage) fullStage.setPaused(document.hidden);
    });

    document.addEventListener("click", (e) => {
      const cmdBtn = e.target.closest("[data-g01-cmd]");
      if (cmdBtn) {
        const cmd = cmdBtn.dataset.g01Cmd;
        const b = bridge();
        if (!b) return;
        if (cmd === "playground") b.navigate("playground", e);
        else if (cmd === "quota") { b.navigate("usage", e); b.refreshQuota(); }
        else if (cmd === "skin") { skinIdx = (skinIdx + 1) % SKINS.length; applySkin(); }
        else if (cmd === "keys") b.navigate("keys", e);
        else if (cmd === "logs") b.navigate("logs", e);
        else if (cmd === "context") b.navigate("context", e);
        else if (cmd === "settings") b.navigate("settings", e);
        return;
      }

      const mSub = e.target.closest("[data-models-sub]");
      if (mSub && bridge()) { bridge().setModelsSub(mSub.dataset.modelsSub, e); return; }
      const lSub = e.target.closest("[data-logs-sub]");
      if (lSub && bridge()) { bridge().setLogsSub(lSub.dataset.logsSub, e); return; }
    });
  }

  window.G01Stage = {
    mount: mountStage,
    choreograph: onChoreograph,
    syncVideo,
    clearAction,
    updateTelemetry: () => {},
    cycleSkin: () => { skinIdx = (skinIdx + 1) % SKINS.length; applySkin(); },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { mountStage(); bindEvents(); });
  } else {
    mountStage();
    bindEvents();
  }
})();
