/* ==========================================================================
   True 60fps Live2D Cubism 4 Stage Engine + Character Switcher
   - Runs PIXI.js v6 + Live2D Cubism 4 Core locally (100% offline-safe)
   - Continuous idle breathing, natural blinking, hair/cloth physics
   - Smooth 60fps mouse eye-tracking & head-turning across the window
   - Selectable characters: Mao (魔法少女), Hiyori (元气少女), Haru (优雅学姐), G-01 (原画多姿态)
   ========================================================================== */
(() => {
  const CHARACTERS = [
    {
      id: "g01",
      name: "G-01 · 4K 实景动画",
      short: "G-01",
      type: "video4k",
      greeting: "✦ G-01 4K 实景动画已上线！原生 4K 无缝循环待机 + 切页专属 4K 动作视频~",
    },
    {
      id: "mao",
      name: "Mao · 魔法少女",
      short: "Mao",
      type: "live2d",
      modelUrl: "/static/live2d/Mao/Mao.model3.json",
      scaleMul: 1.05,
      yOffset: 0.04,
      greeting: "✦ 魔法少女 Mao 已连接中转站！60fps 骨骼呼吸与眨眼运行中~",
    },
    {
      id: "hiyori",
      name: "Hiyori · 元气领航",
      short: "Hiyori",
      type: "live2d",
      modelUrl: "/static/live2d/Hiyori/Hiyori.model3.json",
      scaleMul: 1.08,
      yOffset: 0.04,
      greeting: "✦ 嗨！我是 Hiyori，随时跟着你的鼠标看过去哦~",
    },
    {
      id: "haru",
      name: "Haru · 优雅学姐",
      short: "Haru",
      type: "live2d",
      modelUrl: "/static/live2d/Haru/Haru.model3.json",
      scaleMul: 1.05,
      yOffset: 0.05,
      greeting: "✦ 优雅护航模式已开启，我是 Haru~",
    },
  ];

  // Page -> Motion group & expression index hints for Live2D models
  const PAGE_MOTION_MAP = {
    overview:   { group: "TapBody", idx: 0, exp: 0 },
    models:     { group: "TapBody", idx: 1, exp: 1 },
    playground: { group: "TapBody", idx: 2, exp: 2 },
    usage:      { group: "TapBody", idx: 3, exp: 3 },
    settings:   { group: "TapBody", idx: 4, exp: 4 },
    keys:       { group: "TapBody", idx: 0, exp: 5 },
    logs:       { group: "TapBody", idx: 1, exp: 6 },
    context:    { group: "TapBody", idx: 2, exp: 7 },
  };

  class G01Live2DEngine {
    constructor(containerEl) {
      this.container = containerEl;
      this.app = null;
      this.model = null;
      this.fallbackRig = null;
      this.videoStage = null;
      this.currentCharId = localStorage.getItem("g01_character") || "g01";
      if (!CHARACTERS.some((c) => c.id === this.currentCharId)) this.currentCharId = "g01";
      this.loading = false;
      this.paused = false;
      this.lastPage = "overview";
    }

    getCharacters() {
      return CHARACTERS;
    }

    getCurrentChar() {
      return CHARACTERS.find((c) => c.id === this.currentCharId) || CHARACTERS[0];
    }

    async mount() {
      if (!this.container) return;
      await this.selectCharacter(this.currentCharId);
    }

    _destroyPixi() {
      if (this.model) {
        try { this.model.destroy({ children: true, texture: true, baseTexture: true }); } catch {}
        this.model = null;
      }
      if (this.app) {
        try { this.app.destroy(true, { children: true }); } catch {}
        this.app = null;
      }
    }

    _destroyFallback() {
      if (this.fallbackRig) {
        try { this.fallbackRig.setPaused(true); } catch {}
        this.fallbackRig = null;
      }
      if (this.videoStage) {
        try { this.videoStage.destroy(); } catch {}
        this.videoStage = null;
      }
    }

    async selectCharacter(charId) {
      const cfg = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
      this.currentCharId = cfg.id;
      localStorage.setItem("g01_character", cfg.id);

      if (cfg.type === "video4k" && window.G01VideoStage) {
        this._destroyPixi();
        this._destroyFallback();
        this.container.innerHTML = "";
        this.videoStage = new window.G01VideoStage(this.container);
        await this.videoStage.mount();
        this.videoStage.setPaused(this.paused);
        return cfg;
      }

      const canLive2D = cfg.type === "live2d" && window.PIXI && window.PIXI.live2d && window.Live2DCubismCore;

      if (!canLive2D) {
        this._destroyPixi();
        this.container.innerHTML = "";
        if (window.G01RigEngine) {
          this.fallbackRig = new window.G01RigEngine(this.container);
          this.fallbackRig.mount(localStorage.getItem("g01_custom_avatar") || "");
          this.fallbackRig.setPose(this.lastPage, true);
          this.fallbackRig.setPaused(this.paused);
        }
        return cfg;
      }

      this._destroyFallback();
      this._destroyPixi();
      this.container.innerHTML = `<div class="l2d-loading">✦ 正在唤醒 ${cfg.short} 骨骼模型…</div>`;
      this.loading = true;

      try {
        const rect = this.container.getBoundingClientRect();
        const w = Math.max(200, Math.round(rect.width || 340));
        const h = Math.max(280, Math.round(rect.height || 520));

        const canvas = document.createElement("canvas");
        canvas.id = "g01Live2DCanvas";
        canvas.className = "g01-live2d-canvas";

        const app = new window.PIXI.Application({
          view: canvas,
          width: w,
          height: h,
          backgroundAlpha: 0,
          antialias: true,
          autoDensity: true,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
        });

        const model = await window.PIXI.live2d.Live2DModel.from(cfg.modelUrl, {
          autoInteract: false, // We drive smooth global mouse focus ourselves!
        });

        // Guard against race if user switched characters while loading
        if (this.currentCharId !== cfg.id) {
          model.destroy();
          app.destroy(true);
          return this.getCurrentChar();
        }

        this.container.innerHTML = "";
        this.container.appendChild(canvas);
        this.app = app;
        this.model = model;
        app.stage.addChild(model);

        this._fitModel(cfg);
        this.loading = false;

        if (this.paused) app.ticker.stop();
        // Trigger a welcoming motion
        this.playMotion("overview");
      } catch (err) {
        console.warn("[Live2D] Failed to load model, falling back to G-01 multi-pose:", err);
        this.loading = false;
        this._destroyPixi();
        this.container.innerHTML = "";
        if (window.G01RigEngine) {
          this.fallbackRig = new window.G01RigEngine(this.container);
          this.fallbackRig.mount("");
          this.fallbackRig.setPose(this.lastPage, true);
        }
      }
      return cfg;
    }

    _fitModel(cfg) {
      if (!this.model || !this.app) return;
      const w = this.app.renderer.screen.width;
      const h = this.app.renderer.screen.height;
      const mw = this.model.internalModel?.width || 1000;
      const mh = this.model.internalModel?.height || 1600;
      const scale = Math.min(w / mw, h / mh) * (cfg.scaleMul || 1.05);
      this.model.scale.set(scale);
      this.model.anchor.set(0.5, 0.5);
      this.model.x = w * 0.5;
      this.model.y = h * (0.5 + (cfg.yOffset || 0.04));
    }

    resize() {
      if (this.fallbackRig) {
        this.fallbackRig.resize();
        return;
      }
      if (!this.app || !this.container) return;
      const rect = this.container.getBoundingClientRect();
      const w = Math.max(200, Math.round(rect.width));
      const h = Math.max(280, Math.round(rect.height));
      this.app.renderer.resize(w, h);
      this._fitModel(this.getCurrentChar());
    }

    setPointer(clientX, clientY, nx, ny) {
      if (this.videoStage) {
        this.videoStage.setPointer(nx, ny);
        return;
      }
      if (this.fallbackRig) {
        this.fallbackRig.setPointer(nx, ny);
        return;
      }
      if (!this.model || !this.container) return;
      const r = this.container.getBoundingClientRect();
      if (!r.width) return;
      // Map global window cursor smoothly to Live2D local focus coords
      const localX = clientX - r.left;
      const localY = clientY - r.top;
      try {
        this.model.focus(localX, localY);
      } catch {}
    }

    playMotion(pageKey) {
      this.lastPage = pageKey || "overview";
      if (this.videoStage) {
        this.videoStage.playAction(pageKey);
        return;
      }
      if (this.fallbackRig) {
        const poseKey = pageKey === "playground" ? "models" : pageKey === "context" ? "logs" : pageKey;
        this.fallbackRig.setPose(poseKey);
        return;
      }
      if (!this.model) return;
      const hint = PAGE_MOTION_MAP[pageKey] || PAGE_MOTION_MAP.overview;
      try {
        const defs = this.model.internalModel?.motionManager?.definitions || {};
        const groups = Object.keys(defs).filter((g) => g.toLowerCase() !== "idle" && (defs[g] || []).length > 0);
        if (groups.length) {
          const grp = defs[hint.group]?.length ? hint.group : groups[hint.idx % groups.length];
          const len = defs[grp].length;
          this.model.motion(grp, hint.idx % len, 3); // priority 3 = force smooth blend
        }
        // Also cycle facial expression if model has expressions!
        const expMgr = this.model.internalModel?.motionManager?.expressionManager;
        if (expMgr && expMgr.definitions && expMgr.definitions.length) {
          this.model.expression(hint.exp % expMgr.definitions.length);
        }
      } catch {}
    }

    tap(clientX, clientY) {
      if (this.videoStage) {
        this.videoStage.tap();
        return;
      }
      if (this.fallbackRig) return;
      if (!this.model) return;
      try {
        const defs = this.model.internalModel?.motionManager?.definitions || {};
        const groups = Object.keys(defs).filter((g) => g.toLowerCase() !== "idle" && (defs[g] || []).length > 0);
        if (groups.length) {
          const g = groups[Math.floor(Math.random() * groups.length)];
          const idx = Math.floor(Math.random() * defs[g].length);
          this.model.motion(g, idx, 3);
        }
        const expMgr = this.model.internalModel?.motionManager?.expressionManager;
        if (expMgr && expMgr.definitions && expMgr.definitions.length) {
          this.model.expression(Math.floor(Math.random() * expMgr.definitions.length));
        }
      } catch {}
    }

    setPaused(flag) {
      this.paused = !!flag;
      if (this.videoStage) this.videoStage.setPaused(this.paused);
      if (this.fallbackRig) this.fallbackRig.setPaused(this.paused);
      if (this.app && this.app.ticker) {
        if (this.paused) this.app.ticker.stop();
        else this.app.ticker.start();
      }
    }
  }

  window.G01Live2DEngine = G01Live2DEngine;
})();
