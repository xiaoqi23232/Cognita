/* ==========================================================================
   G-01 High-Fidelity Multi-Pose Stage & Additive VFX Engine (v7)
   - Zero rubbery mesh stretching, zero fake drawn eyelids
   - Preloads 6 genuine full-body illustrated poses for instant 0ms switching
   - Smooth cross-dissolve + starlight flash transition between poses
   - Tasteful 60fps mouse depth parallax + additive 2D canvas stardust/VFX
   ========================================================================== */
(() => {
  const POSE_ASSETS = {
    overview: "/static/g01-mascot.webp?v=g01v7",
    models:   "/static/poses/g01-models.png?v=g01v7",
    usage:    "/static/poses/g01-usage.png?v=g01v7",
    settings: "/static/poses/g01-settings.png?v=g01v7",
    keys:     "/static/poses/g01-keys.png?v=g01v7",
    logs:     "/static/poses/g01-logs.png?v=g01v7",
  };

  const AURA_PALETTE = {
    overview: { hex: "#8da8ff", sec: "#38bdf8", acc: "#c084fc" },
    models:   { hex: "#38bdf8", sec: "#22d3ee", acc: "#e879f9" },
    usage:    { hex: "#fbbf24", sec: "#f59e0b", acc: "#f472b6" },
    settings: { hex: "#f472b6", sec: "#c084fc", acc: "#38bdf8" },
    keys:     { hex: "#34d399", sec: "#2dd4bf", acc: "#38bdf8" },
    logs:     { hex: "#818cf8", sec: "#2dd4bf", acc: "#38bdf8" },
  };

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  class G01RigEngine {
    constructor(containerEl) {
      this.container = containerEl;
      this.stageWrap = null;
      this.imgA = null;
      this.imgB = null;
      this.activeSlot = "A";
      this.fxCanvas = null;
      this.fx = null;

      this.currentPose = "overview";
      this.customSrc = "";
      this.palette = AURA_PALETTE.overview;

      // 60fps Parallax & VFX state
      this.t = 0;
      this.lastTs = 0;
      this.rafId = 0;
      this.paused = false;
      this.targetPX = 0; this.targetPY = 0;
      this.px = 0; this.py = 0;

      this.cw = 340;
      this.ch = 500;
      this.motes = [];
      this.fxParticles = [];
      this.fxRings = [];
      this.fxBeams = [];

      this._initMotes();
    }

    _initMotes() {
      this.motes = [];
      for (let i = 0; i < 18; i++) {
        this.motes.push({
          x: Math.random(), y: Math.random(),
          r: 1.0 + Math.random() * 2.1,
          vy: 0.022 + Math.random() * 0.042,
          phase: Math.random() * Math.PI * 2,
          star: i % 3 === 0,
        });
      }
    }

    _preloadAll() {
      Object.values(POSE_ASSETS).forEach((url) => {
        const img = new Image();
        img.src = url;
      });
    }

    mount(customSrc) {
      if (!this.container) return;
      this.customSrc = customSrc || "";
      this.container.innerHTML = `
        <div class="g01-pose-stage" id="g01PoseStage">
          <div class="g01-pose-breathe">
            <img class="g01-pose-img is-active" id="g01ImgA" alt="Gemini G-01" draggable="false" />
            <img class="g01-pose-img" id="g01ImgB" alt="Gemini G-01" draggable="false" />
          </div>
        </div>
        <canvas id="g01FxCanvas" class="g01-fx-canvas"></canvas>
      `;

      this.stageWrap = this.container.querySelector("#g01PoseStage");
      this.imgA = this.container.querySelector("#g01ImgA");
      this.imgB = this.container.querySelector("#g01ImgB");
      this.fxCanvas = this.container.querySelector("#g01FxCanvas");
      this.fx = this.fxCanvas.getContext("2d");

      const initialUrl = this.customSrc || POSE_ASSETS.overview;
      this.imgA.src = initialUrl;
      this.imgA.onerror = () => {
        if (!this.imgA.src.includes("g01-mascot.webp")) {
          this.imgA.src = "/static/g01-mascot.webp?v=g01v7";
        }
      };

      this._preloadAll();
      this.resize();
      this.start();
    }

    loadImage(src) {
      this.customSrc = src || "";
      this.setPose(this.currentPose, true);
    }

    resize() {
      if (!this.container || !this.fxCanvas || !this.fx) return;
      const rect = this.container.getBoundingClientRect();
      this.cw = Math.max(120, Math.round(rect.width));
      this.ch = Math.max(180, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.fxCanvas.width = Math.round(this.cw * dpr);
      this.fxCanvas.height = Math.round(this.ch * dpr);
      this.fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    setPointer(nx, ny) {
      this.targetPX = clamp(nx, -1, 1);
      this.targetPY = clamp(ny, -1, 1);
    }

    setAura(auraName) {
      this.palette = AURA_PALETTE[auraName] || AURA_PALETTE.overview;
    }

    setPose(poseKey, force = false) {
      const normalized = POSE_ASSETS[poseKey] ? poseKey : "overview";
      this.setAura(normalized);
      const nextUrl = this.customSrc || POSE_ASSETS[normalized];

      if (!force && normalized === this.currentPose && this.imgA && this.imgA.src) {
        this._spawnPoseVFX(normalized);
        this._triggerSubtlePop();
        return;
      }
      this.currentPose = normalized;

      const incoming = this.activeSlot === "A" ? this.imgB : this.imgA;
      const outgoing = this.activeSlot === "A" ? this.imgA : this.imgB;
      if (!incoming || !outgoing) return;

      const swap = () => {
        outgoing.classList.remove("is-active");
        outgoing.classList.add("is-leaving");
        incoming.classList.remove("is-leaving");
        void incoming.offsetWidth;
        incoming.classList.add("is-active");
        this.activeSlot = this.activeSlot === "A" ? "B" : "A";
        this._spawnPoseVFX(normalized);
      };

      incoming.onerror = () => {
        incoming.src = POSE_ASSETS.overview;
      };
      if (incoming.getAttribute("data-url") === nextUrl && incoming.complete && incoming.naturalWidth > 0) {
        swap();
      } else {
        incoming.setAttribute("data-url", nextUrl);
        incoming.onload = swap;
        incoming.src = nextUrl;
      }
    }

    _triggerSubtlePop() {
      if (!this.stageWrap) return;
      this.stageWrap.classList.remove("g01-tap-pop");
      void this.stageWrap.offsetWidth;
      this.stageWrap.classList.add("g01-tap-pop");
    }

    _spawnPoseVFX(key) {
      const cw = this.cw;
      const ch = this.ch;
      const cx = cw * 0.5;
      const cy = ch * 0.46;
      const feetY = ch * 0.88;
      const pal = AURA_PALETTE[key] || AURA_PALETTE.overview;

      if (key === "overview") {
        this.fxRings.push({ x: cx, y: feetY, r: 18, maxR: cw * 0.48, color: pal.sec, life: 0, dur: 0.72, tiltY: 0.34 });
        this.fxRings.push({ x: cx, y: cy, r: 22, maxR: cw * 0.44, color: pal.hex, life: 0, dur: 0.65, tiltY: 1 });
        for (let i = 0; i < 16; i++) {
          const a = (Math.PI * 2 * i) / 16;
          const spd = 70 + Math.random() * 110;
          this.fxParticles.push({
            x: cx, y: cy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 30,
            size: 4 + Math.random() * 5, color: i % 2 ? pal.sec : pal.acc,
            life: 0, dur: 0.68 + Math.random() * 0.25, kind: "star",
          });
        }
      } else if (key === "models") {
        const px = cw * 0.76, py = ch * 0.22;
        this.fxRings.push({ x: px, y: py, r: 10, maxR: 86, color: "#38bdf8", life: 0, dur: 0.9, tiltY: 1, magic: true });
        this.fxRings.push({ x: px, y: py, r: 6, maxR: 54, color: "#e879f9", life: 0, dur: 0.78, tiltY: 1 });
        this.fxBeams.push({ x0: px, y0: py, x1: 0, y1: py + 24, color: "#38bdf8", color2: "#e879f9", life: 0, dur: 0.62 });
        for (let i = 0; i < 18; i++) {
          this.fxParticles.push({
            x: px, y: py, vx: -140 - Math.random() * 220, vy: (Math.random() - 0.5) * 90,
            size: 3.5 + Math.random() * 4.5, color: i % 2 ? "#38bdf8" : "#e879f9",
            life: 0, dur: 0.55 + Math.random() * 0.28, kind: "star",
          });
        }
      } else if (key === "usage") {
        this.fxRings.push({ x: cx, y: cy, r: 14, maxR: cw * 0.54, color: "#fbbf24", life: 0, dur: 0.85, tiltY: 1, dashed: true });
        this.fxRings.push({ x: cx, y: cy, r: 10, maxR: cw * 0.46, color: "#f472b6", life: -0.12, dur: 0.85, tiltY: 1, dashed: true });
        this.fxRings.push({ x: cx, y: feetY, r: 22, maxR: cw * 0.5, color: "#fbbf24", life: 0, dur: 0.88, tiltY: 0.32 });
      } else if (key === "settings") {
        const cols = ["#f472b6", "#c084fc", "#38bdf8", "#fbbf24", "#34d399"];
        for (let i = 0; i < 22; i++) {
          const a = (Math.PI * 2 * i) / 22;
          this.fxParticles.push({
            x: cx + Math.cos(a) * 44, y: cy + (Math.random() - 0.5) * 160,
            vx: Math.cos(a) * 95, vy: -30 - Math.random() * 60,
            size: 3.5 + Math.random() * 4.5, color: cols[i % cols.length],
            life: 0, dur: 0.72 + Math.random() * 0.25, kind: "star",
          });
        }
      } else if (key === "keys") {
        this.fxRings.push({ x: cx, y: cy, r: 24, maxR: cw * 0.46, color: "#34d399", life: 0, dur: 0.96, hex: true });
        this.fxRings.push({ x: cx, y: cy, r: 16, maxR: cw * 0.34, color: "#38bdf8", life: -0.08, dur: 0.84, hex: true });
      } else if (key === "logs") {
        for (let i = 0; i < 24; i++) {
          this.fxParticles.push({
            x: cx + (Math.random() - 0.5) * 90, y: ch * 0.18 + Math.random() * ch * 0.62,
            vx: -200 - Math.random() * 240, vy: (Math.random() - 0.5) * 24,
            size: 2.5 + Math.random() * 3.2, color: i % 2 ? "#2dd4bf" : "#818cf8",
            life: -Math.random() * 0.2, dur: 0.5 + Math.random() * 0.25, kind: "bit",
          });
        }
      }
    }

    setPaused(flag) {
      this.paused = !!flag;
      if (!this.paused && !this.rafId) this.start();
    }

    start() {
      if (this.rafId) return;
      this.lastTs = performance.now();
      const loop = (now) => {
        this.rafId = 0;
        if (this.paused) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
        this.lastTs = now;
        this.step(dt);
        this.renderFX();
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    step(dt) {
      this.t += dt;
      const lerp = 1 - Math.exp(-8.0 * dt);
      this.px += (this.targetPX - this.px) * lerp;
      this.py += (this.targetPY - this.py) * lerp;

      // Subtle, tasteful 3D depth parallax (zero distortion)
      if (this.stageWrap) {
        const tx = (this.px * 5.5).toFixed(2);
        const ty = (this.py * 3.5).toFixed(2);
        const ry = (this.px * 3.6).toFixed(2);
        const rx = (-this.py * 2.4).toFixed(2);
        this.stageWrap.style.transform = `perspective(1100px) translate3d(${tx}px, ${ty}px, 0) rotateX(${rx}deg) rotateY(${ry}deg)`;
      }

      for (const m of this.motes) {
        m.y -= m.vy * dt;
        if (m.y < -0.05) { m.y = 1.05; m.x = Math.random(); }
      }
      for (let i = this.fxParticles.length - 1; i >= 0; i--) {
        const p = this.fxParticles[i];
        p.life += dt;
        if (p.life < 0) continue;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= 0.96; p.vy *= 0.96;
        if (p.life >= p.dur) this.fxParticles.splice(i, 1);
      }
      for (let i = this.fxRings.length - 1; i >= 0; i--) {
        this.fxRings[i].life += dt;
        if (this.fxRings[i].life >= this.fxRings[i].dur) this.fxRings.splice(i, 1);
      }
      for (let i = this.fxBeams.length - 1; i >= 0; i--) {
        this.fxBeams[i].life += dt;
        if (this.fxBeams[i].life >= this.fxBeams[i].dur) this.fxBeams.splice(i, 1);
      }
    }

    _drawStar4(ctx, x, y, r, color, alpha, rot = 0) {
      if (alpha <= 0.01) return;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = r * 2.2;
      ctx.beginPath();
      const inner = r * 0.24;
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : inner;
        const a = (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawHex(ctx, x, y, r, rot) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = rot + (i * Math.PI) / 3;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }

    renderFX() {
      const ctx = this.fx;
      if (!ctx) return;
      const cw = this.cw, ch = this.ch, t = this.t;
      ctx.clearRect(0, 0, cw, ch);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      for (const m of this.motes) {
        const mx = m.x * cw + Math.sin(t * 1.4 + m.phase) * 9;
        const my = m.y * ch;
        const a = (0.16 + 0.32 * (0.5 + 0.5 * Math.sin(t * 2.4 + m.phase))) * Math.sin(clamp(m.y, 0, 1) * Math.PI);
        if (m.star) {
          this._drawStar4(ctx, mx, my, m.r * 2.1, this.palette.sec, a * 0.85, t * 0.6 + m.phase);
        } else {
          ctx.fillStyle = this.palette.hex;
          ctx.globalAlpha = clamp(a, 0, 1);
          ctx.beginPath(); ctx.arc(mx, my, m.r, 0, Math.PI * 2); ctx.fill();
        }
      }

      for (const r of this.fxRings) {
        if (r.life < 0) continue;
        const k = clamp(r.life / r.dur, 0, 1);
        const ease = 1 - Math.pow(1 - k, 3);
        const rad = r.r + (r.maxR - r.r) * ease;
        const a = (1 - k) * 0.92;
        ctx.save();
        ctx.translate(r.x, r.y);
        if (r.tiltY && r.tiltY !== 1) ctx.scale(1, r.tiltY);
        ctx.strokeStyle = r.color; ctx.shadowColor = r.color; ctx.shadowBlur = 16;
        ctx.lineWidth = r.hex ? 2.4 : 2.0; ctx.globalAlpha = a;
        if (r.hex) {
          this._drawHex(ctx, 0, 0, rad, k * 0.6);
          ctx.lineWidth = 1.2; ctx.globalAlpha = a * 0.6;
          this._drawHex(ctx, 0, 0, rad * 0.74, -k * 0.9 + Math.PI / 6);
        } else {
          if (r.dashed) ctx.setLineDash([8, 6]);
          ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
          if (r.magic) {
            ctx.rotate(k * 2.6); ctx.lineWidth = 1.3;
            ctx.strokeRect(-rad * 0.68, -rad * 0.68, rad * 1.36, rad * 1.36);
            ctx.rotate(Math.PI / 4);
            ctx.strokeRect(-rad * 0.68, -rad * 0.68, rad * 1.36, rad * 1.36);
          }
        }
        ctx.restore();
      }

      for (const b of this.fxBeams) {
        const k = clamp(b.life / b.dur, 0, 1);
        const a = Math.sin(k * Math.PI);
        ctx.save();
        const grad = ctx.createLinearGradient(b.x0, b.y0, b.x1, b.y1);
        grad.addColorStop(0, "#ffffff"); grad.addColorStop(0.25, b.color);
        grad.addColorStop(0.75, b.color2); grad.addColorStop(1, "rgba(56,189,248,0)");
        ctx.strokeStyle = grad; ctx.shadowColor = b.color; ctx.shadowBlur = 20;
        ctx.globalAlpha = a * 0.92; ctx.lineWidth = 6 * (1 - k * 0.5);
        ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke();
        ctx.restore();
      }

      for (const p of this.fxParticles) {
        if (p.life < 0) continue;
        const k = clamp(p.life / p.dur, 0, 1);
        const a = 1 - k;
        if (p.kind === "bit") {
          ctx.save();
          ctx.globalAlpha = a * 0.92; ctx.fillStyle = p.color;
          ctx.shadowColor = p.color; ctx.shadowBlur = 10;
          ctx.fillRect(p.x - p.size * 2.5, p.y - p.size * 0.45, p.size * 5.0, p.size * 0.9);
          ctx.restore();
        } else {
          this._drawStar4(ctx, p.x, p.y, p.size * (1 - k * 0.35), p.color, a, k * 3.4);
        }
      }

      ctx.restore();
    }
  }

  window.G01RigEngine = G01RigEngine;
})();
