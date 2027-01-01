/* ==========================================================================
   G-01 Full-Screen Instant-Sync Multi-Video Stage + Subtle Holo-Cubes (v19)
   - Dual-idle crossfade loop (idleA <-> idleB at duration - 0.68s): zero stutter
   - All 7 clean zero-light-pollution 1080p skill videos pre-decoded at frame 0
   - syncPlay(pageKey, onStarted) fires callback on actual first playing frame
     (<=85ms fallback) so video moves the exact millisecond you click!
   ========================================================================== */
(() => {
  const USE_STATIC_MASCOT = false;
  const MASCOT_IMG_URL = "/static/g01-16x9-master-4k.png?v=g01v61";
  const IDLE_URL = "/static/videos/g01-idle-4k.mp4?v=g01v61";
  // Restored 9:16 Gemini API Video Suite (4K 2160x3840 Idle + 7 Crisp 1080x1920 Action Clips)
  const ACTION_CLIPS = [
    { key: "overview", url: "/static/videos/g01-overview-1080p.mp4?v=g01v61", wide: false },
    { key: "models",   url: "/static/videos/g01-models-1080p.mp4?v=g01v61",   wide: false },
    { key: "usage",    url: "/static/videos/g01-usage-1080p.mp4?v=g01v61",    wide: false },
    { key: "settings", url: "/static/videos/g01-settings-1080p.mp4?v=g01v61", wide: false },
    { key: "keys",     url: "/static/videos/g01-keys-1080p.mp4?v=g01v61",     wide: false },
    { key: "logs",     url: "/static/videos/g01-logs-1080p.mp4?v=g01v61",     wide: false },
    { key: "tavern",   url: "/static/videos/g01-tavern-1080p.mp4?v=g01v61",   wide: false },
  ];

  const PAGE_TO_CLIP = {
    overview:    "overview",
    models:      "models",
    playground:  "models",
    usage:       "usage",
    settings:    "settings",
    keys:        "keys",
    logs:        "logs",
    context:     "logs",
    tavern_ult:  "tavern",
    cognita_ult: "models",
    return_home: "overview",
  };

  // Subtle refined translucent cubes near hands (zero light pollution)
  const CUBE_SEEDS = [
    { bx: 0.89, by: 0.24, s: 17, spd: 1.2, ampX: 8, ampY: 10, ph: 0.0, filled: true,  hue: "cyan" },
    { bx: 0.94, by: 0.19, s: 11, spd: 1.6, ampX: 6, ampY: 8,  ph: 1.2, filled: false, hue: "peri" },
    { bx: 0.84, by: 0.17, s: 9,  spd: 1.9, ampX: 5, ampY: 7,  ph: 2.4, filled: true,  hue: "cyan" },
    { bx: 0.93, by: 0.31, s: 13, spd: 1.3, ampX: 7, ampY: 9,  ph: 3.5, filled: false, hue: "peri" },
    { bx: 0.68, by: 0.46, s: 15, spd: 1.1, ampX: 7, ampY: 9,  ph: 0.8, filled: true,  hue: "peri" },
    { bx: 0.64, by: 0.40, s: 10, spd: 1.7, ampX: 6, ampY: 7,  ph: 2.1, filled: false, hue: "cyan" },
    { bx: 0.92, by: 0.72, s: 13, spd: 1.0, ampX: 5, ampY: 8,  ph: 2.9, filled: true,  hue: "peri" },
  ];

  const PAL = {
    cyan: { stroke: "rgba(56, 189, 248, 0.55)", fill: "rgba(56, 189, 248, 0.10)" },
    peri: { stroke: "rgba(141, 168, 255, 0.52)", fill: "rgba(141, 168, 255, 0.09)" },
  };

  class G01FullStage {
    constructor(containerEl) {
      this.container = containerEl;
      this.idleA = null;
      this.idleB = null;
      this.activeIdle = "A";
      this.idleSwitching = false;

      this.actions = {};
      this.activeAction = null;
      this.cubeCanvas = null;
      this.ctx = null;
      this.paused = false;

      this.rafId = 0;
      this.t = 0;
      this.lastTs = 0;
      this.px = 0; this.py = 0;
      this.tpx = 0; this.tpy = 0;
      this.energy = 0;
      this.cw = window.innerWidth;
      this.ch = window.innerHeight;
    }

    mount() {
      if (!this.container) return;

      const stageMediaHtml = USE_STATIC_MASCOT
        ? `<img id="g01MascotImg" class="g01-fs-vid g01-fs-mascot is-idle is-idle-on is-wide-16x9" src="${MASCOT_IMG_URL}" alt="G-01 · 4K 母帧" draggable="false" />`
        : `<video id="g01Vid_idleA" class="g01-fs-vid is-idle is-idle-on" src="${IDLE_URL}" autoplay muted playsinline preload="auto"></video>
          <video id="g01Vid_idleB" class="g01-fs-vid is-idle" src="${IDLE_URL}" muted playsinline preload="auto"></video>
          ${ACTION_CLIPS.map(
            (c) => `
          <video
            id="g01Vid_${c.key}"
            class="g01-fs-vid is-action${c.wide ? " is-wide-16x9" : ""}"
            src="${c.url}"
            muted
            playsinline
            preload="auto"
          ></video>`
          ).join("")}`;

      this.container.innerHTML = `
        <div class="p5-bg-slash s1" aria-hidden="true"></div>
        <div class="p5-bg-halftone" aria-hidden="true"></div>
        <div class="g01-fs-video-dock" id="g01VideoDock">
          ${stageMediaHtml}
        </div>
        <canvas id="g01HoloCubes" class="g01-fs-cubes" aria-hidden="true"></canvas>
        <div id="g01RealmDock" class="g01-realm-dock" aria-label="异界入口">
          <button type="button" id="g01PortalTavern" class="g01-portal-card is-tavern" title="破界入馆 · 打开独立酒馆工作台">
            <span class="g01-pc-edge" aria-hidden="true"></span>
            <span class="g01-pc-inner">
              <span class="g01-pc-icon">🃏</span>
              <span class="g01-pc-copy">
                <span class="g01-pc-kicker">ARCANA // 02</span>
                <span class="g01-pc-title">进入酒馆</span>
                <span class="g01-pc-sub">角色 · 预设 · 世界书</span>
              </span>
              <span class="g01-pc-arrow">❯❯</span>
            </span>
          </button>
          <button type="button" id="g01PortalCognita" class="g01-portal-card is-cognita" title="星鲸觉醒 · 打开养鱼认知核（小鲸鱼大脑）">
            <span class="g01-pc-edge" aria-hidden="true"></span>
            <span class="g01-pc-inner">
              <span class="g01-pc-icon">🐋</span>
              <span class="g01-pc-copy">
                <span class="g01-pc-kicker">CORE // 03</span>
                <span class="g01-pc-title">唤醒养鱼</span>
                <span class="g01-pc-sub">智脑 · 记忆 · 手机</span>
              </span>
              <span class="g01-pc-arrow">❯❯</span>
            </span>
          </button>
          <button type="button" id="g01PortalPlay" class="g01-portal-card is-play" title="一起PLAY · 打开独立游戏陪玩空间与专属技能书">
            <span class="g01-pc-edge" aria-hidden="true"></span>
            <span class="g01-pc-inner">
              <span class="g01-pc-icon">🎮</span>
              <span class="g01-pc-copy">
                <span class="g01-pc-kicker">PLAY // 04</span>
                <span class="g01-pc-title">一起PLAY</span>
                <span class="g01-pc-sub">陪玩 · 技能书 · 语音</span>
              </span>
              <span class="g01-pc-arrow">❯❯</span>
            </span>
          </button>
        </div>
      `;

      const tvBtn = this.container.querySelector("#g01PortalTavern");
      if (tvBtn) {
        tvBtn.addEventListener("click", (ev) => {
          window.__RELAY_BRIDGE__?.enterRealmPortal?.("tavern", ev);
        });
      }
      const cgBtn = this.container.querySelector("#g01PortalCognita");
      if (cgBtn) {
        cgBtn.addEventListener("click", (ev) => {
          window.__RELAY_BRIDGE__?.enterRealmPortal?.("cognita", ev);
        });
      }
      const playBtn = this.container.querySelector("#g01PortalPlay");
      if (playBtn) {
        playBtn.addEventListener("click", (ev) => {
          window.__RELAY_BRIDGE__?.enterRealmPortal?.("play", ev);
        });
      }

      this.idleA = this.container.querySelector("#g01Vid_idleA");
      this.idleB = this.container.querySelector("#g01Vid_idleB");
      if (!USE_STATIC_MASCOT) {
        if (this.idleA) this.idleA.play().catch(() => {});
        if (this.idleB) this.idleB.load();

        for (const c of ACTION_CLIPS) {
          const v = this.container.querySelector(`#g01Vid_${c.key}`);
          if (!v) continue;
          this.actions[c.key] = v;
          // Pre-decode frame 0 into GPU memory so click-to-play has 0ms decode stutter
          v.addEventListener("loadeddata", () => {
            try { v.currentTime = 0; v.pause(); } catch {}
          }, { once: true });
          v.load();
          v.addEventListener("ended", () => {
            if (this.activeAction === c.key) this._clearActions();
          });
        }
      }

      this.cubeCanvas = this.container.querySelector("#g01HoloCubes");
      this.ctx = this.cubeCanvas ? this.cubeCanvas.getContext("2d") : null;
      this.resize();
      window.addEventListener("resize", () => this.resize(), { passive: true });
      this.startLoop();
    }

    resize() {
      if (!this.cubeCanvas || !this.ctx) return;
      this.cw = window.innerWidth;
      this.ch = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.cubeCanvas.width = Math.round(this.cw * dpr);
      this.cubeCanvas.height = Math.round(this.ch * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    _clearActions() {
      this.activeAction = null;
      for (const v of Object.values(this.actions)) {
        v.classList.remove("is-active");
        if (!v.paused) v.pause();
        try { v.currentTime = 0.01; } catch {}
      }
    }

    _tickDualIdle() {
      if (this.paused || this.idleSwitching) return;
      const cur = this.activeIdle === "A" ? this.idleA : this.idleB;
      const nxt = this.activeIdle === "A" ? this.idleB : this.idleA;
      if (!cur || !nxt || !cur.duration || !Number.isFinite(cur.duration)) return;

      const remain = cur.duration - cur.currentTime;
      if (remain <= 0.68 && remain > 0) {
        this.idleSwitching = true;
        try {
          nxt.currentTime = 0;
          nxt.play().catch(() => {});
        } catch {}
        nxt.classList.add("is-idle-on");
        cur.classList.remove("is-idle-on");
        this.activeIdle = this.activeIdle === "A" ? "B" : "A";
        setTimeout(() => {
          try { cur.pause(); cur.currentTime = 0; } catch {}
          this.idleSwitching = false;
        }, 620);
      }

      if (this.activeAction) {
        const av = this.actions[this.activeAction];
        // Pixel-locked zero-ghost handoff: ONLY fade out in the final 0.12s AFTER character is already settled in exact End Frame!
        if (av && av.duration && Number.isFinite(av.duration) && av.duration - av.currentTime <= 0.12) {
          if (cur && cur.paused) cur.play().catch(() => {});
          av.classList.remove("is-active");
        }
      }
    }

    // Starts video IMMEDIATELY on click for relay views; skips character video on Tavern views!
    syncPlay(pageKey, onFrameStarted) {
      const keyStr = String(pageKey || "");
      let fired = false;
      const fireOnce = () => {
        if (fired) return;
        fired = true;
        if (typeof onFrameStarted === "function") onFrameStarted();
      };

      const isUltimate = keyStr === "tavern_ult" || keyStr === "cognita_ult" || keyStr === "return_home";
      if (!isUltimate && (keyStr.startsWith("tavern") || keyStr.startsWith("cognita") || !PAGE_TO_CLIP[keyStr])) {
        this.energy = 0;
        clearTimeout(this._actionStopTimer);
        this._clearActions();
        fireOnce();
        return;
      }

      this.energy = isUltimate ? 2.4 : 1.65;
      if (USE_STATIC_MASCOT) {
        requestAnimationFrame(() => fireOnce());
        return;
      }
      const target = PAGE_TO_CLIP[keyStr];
      const vid = this.actions[target];
      if (!vid) {
        fireOnce();
        return;
      }

      for (const [k, v] of Object.entries(this.actions)) {
        if (k !== target) {
          v.classList.remove("is-active");
          if (!v.paused) v.pause();
          try { v.currentTime = 0; } catch {}
        }
      }

      this.activeAction = target;
      clearTimeout(this._actionStopTimer);

      // Zero-ghost pixel-locked playback: start at Frame 0, reveal on first decoded frame, play ALL THE WAY to End Frame!
      const rate = isUltimate ? 1.15 : 1.25;
      const fallbackTimer = setTimeout(() => {
        if (this.activeAction === target) vid.classList.add("is-active");
        fireOnce();
      }, 85);
      const done = () => {
        clearTimeout(fallbackTimer);
        if (this.activeAction === target) vid.classList.add("is-active");
        fireOnce();
        clearTimeout(this._actionStopTimer);
        const durMs = vid.duration && Number.isFinite(vid.duration) ? (vid.duration / rate) * 1000 : 3500;
        this._actionStopTimer = setTimeout(() => {
          if (this.activeAction === target) {
            vid.classList.remove("is-active");
            setTimeout(() => {
              if (this.activeAction === target) this._clearActions();
            }, 120);
          }
        }, Math.round(durMs) + 450);
      };

      try {
        vid.playbackRate = rate;
        if (vid.currentTime > 0.02) vid.currentTime = 0;
        if (typeof vid.requestVideoFrameCallback === "function") {
          vid.requestVideoFrameCallback(() => done());
        } else {
          vid.addEventListener("playing", done, { once: true });
        }
        const p = vid.play();
        if (p && p.catch) p.catch(() => { this._clearActions(); done(); });
      } catch {
        this._clearActions();
        done();
      }
    }

    setPointer(nx, ny) {
      this.tpx = Math.max(-1, Math.min(1, nx));
      this.tpy = Math.max(-1, Math.min(1, ny));
    }

    setPaused(flag) {
      this.paused = !!flag;
      const cur = this.activeIdle === "A" ? this.idleA : this.idleB;
      if (cur) {
        if (this.paused) cur.pause();
        else cur.play().catch(() => {});
      }
      if (!this.paused && !this.rafId) this.startLoop();
    }

    startLoop() {
      if (this.rafId) return;
      this.lastTs = performance.now();
      const tick = (now) => {
        this.rafId = 0;
        if (this.paused) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
        this.lastTs = now;
        this.t += dt;
        this.energy = Math.max(0, this.energy - dt * 1.2);
        const lerp = 1 - Math.exp(-7 * dt);
        this.px += (this.tpx - this.px) * lerp;
        this.py += (this.tpy - this.py) * lerp;

        this._tickDualIdle();
        this._drawCubes();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    _drawSlantedCube(ctx, x, y, size, rot, pal, filled, alpha) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.transform(1, 0, -0.16, 1, 0, 0);
      ctx.globalAlpha = alpha;
      const h = size * 0.5;
      const cut = size * 0.24;
      ctx.beginPath();
      ctx.moveTo(-h + cut, -h); ctx.lineTo(h, -h); ctx.lineTo(h, h - cut);
      ctx.lineTo(h - cut, h); ctx.lineTo(-h, h); ctx.lineTo(-h, -h + cut);
      ctx.closePath();
      if (filled) { ctx.fillStyle = pal.fill; ctx.fill(); }
      ctx.strokeStyle = pal.stroke; ctx.lineWidth = 1.1; ctx.stroke();
      ctx.restore();
    }

    _drawFourPointStar(ctx, x, y, r, rot, pal, alpha) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.globalAlpha = alpha;
      const inner = r * 0.28;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(inner * 0.65, -inner * 0.65, r, 0);
      ctx.quadraticCurveTo(inner * 0.65, inner * 0.65, 0, r);
      ctx.quadraticCurveTo(-inner * 0.65, inner * 0.65, -r, 0);
      ctx.quadraticCurveTo(-inner * 0.65, -inner * 0.65, 0, -r);
      ctx.closePath();
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      grad.addColorStop(0, "rgba(255, 255, 255, 0.92)");
      grad.addColorStop(0.45, pal.stroke);
      grad.addColorStop(1, "rgba(129, 140, 248, 0.08)");
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = pal.stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    _drawCubes() {
      const ctx = this.ctx;
      if (!ctx) return;
      const cw = this.cw, ch = this.ch;
      const av = this.activeAction ? this.actions[this.activeAction] : (this.activeIdle === "A" ? this.idleA : this.idleB);
      const vt = av && !av.paused && Number.isFinite(av.currentTime) ? av.currentTime : this.t;
      const boost = 1 + this.energy * 0.55;

      ctx.clearRect(0, 0, cw, ch);
      for (let i = 0; i < CUBE_SEEDS.length; i++) {
        const c = CUBE_SEEDS[i];
        const phase = vt * c.spd + c.ph;
        const x = c.bx * cw + Math.sin(phase) * c.ampX * boost + this.px * (c.s * 0.6);
        const y = c.by * ch + Math.cos(phase * 0.85) * c.ampY * boost + this.py * (c.s * 0.45);
        const rot = Math.sin(phase * 0.55) * 0.32;
        const alpha = Math.min(0.95, (0.36 + 0.28 * (0.5 + 0.5 * Math.sin(phase * 1.1))) * (1 + this.energy * 0.35));
        if (i % 2 === 0) {
          this._drawFourPointStar(ctx, x, y, c.s * (0.85 + this.energy * 0.18), rot * 0.5, PAL[c.hue], alpha);
        } else {
          this._drawSlantedCube(ctx, x, y, c.s, rot, PAL[c.hue], c.filled, alpha);
        }
      }
    }
  }

  window.G01FullStage = G01FullStage;
})();
