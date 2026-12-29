/* ==========================================================================
   6 Matched Left-Window Choreography Transitions + Zero-Flash Tavern Mode (v22)
   - Relay pages: each page's left window animation is choreographed 1:1 with G-01's video!
     overview -> fx-origami   | models -> fx-capewipe | usage -> fx-prism
     settings -> fx-dropin    | keys   -> fx-puzzlebox| logs  -> fx-cardfan
   - Tavern pages: ZERO Cut-In flash, ZERO character video — calm soft-fade only!
   ========================================================================== */
(() => {
  const CUTIN_META = {
    overview:   { idx: "01", en: "OVERVIEW",  label: "总览中枢", fx: "fx-starfan"   },
    models:     { idx: "02", en: "MODELS",    label: "模型星阵", fx: "fx-capewipe"  },
    playground: { idx: "02", en: "LIVE LAB",  label: "在线实测", fx: "fx-capewipe"  },
    usage:      { idx: "03", en: "USAGE",     label: "周期用量", fx: "fx-prism"     },
    settings:   { idx: "04", en: "SETTINGS",  label: "核心设置", fx: "fx-dropin"    },
    keys:       { idx: "05", en: "VAULT",     label: "密钥金库", fx: "fx-puzzlebox" },
    logs:       { idx: "06", en: "TERMINAL",  label: "实时日志", fx: "fx-cardfan"   },
    context:    { idx: "06", en: "CONTEXT",   label: "上下文镜", fx: "fx-cardfan"   },
  };

  let cutInEl = null;
  let timer = null;
  let cleanTimer = null;

  function ensureCutIn() {
    if (!cutInEl) {
      cutInEl = document.createElement("div");
      cutInEl.id = "p3rCutIn";
      cutInEl.className = "p3r-cutin";
      cutInEl.setAttribute("aria-hidden", "true");
      cutInEl.innerHTML = `
        <div class="p3r-cutin-band">
          <div class="p3r-speedlines"></div>
          <div class="p3r-cutin-inner">
            <div class="p3r-cutin-art">
              <img src="/static/poses/g01-cutin.png?v=v20" alt="" />
            </div>
            <div class="p3r-cutin-copy">
              <div class="p3r-cutin-top">
                <span class="p3r-cutin-idx" id="p3rCutIdx">01</span>
                <span class="p3r-cutin-en" id="p3rCutEn">OVERVIEW</span>
              </div>
              <div class="p3r-cutin-lbl" id="p3rCutLbl">总览中枢</div>
            </div>
            <div class="p3r-cutin-star">★</div>
          </div>
        </div>
      `;
      document.body.appendChild(cutInEl);
    }
    return cutInEl;
  }

  function run(viewKey, commitDomFn) {
    const view = document.getElementById("view");
    const shell = document.getElementById("mainShell");
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isTavern = String(viewKey || "").startsWith("tavern");
    const isCognitaAny = String(viewKey || "").startsWith("cognita");

    clearTimeout(timer);
    clearTimeout(cleanTimer);

    // Tavern & Internal Cognita switching: ZERO Shatter, ZERO Cut-In, ZERO character video — crisp 60fps Persona diagonal glide!
    if (isTavern || isCognitaAny) {
      window.__G01_TRANSITIONING__ = false;
      document.body.classList.remove("is-fx-running");
      if (cutInEl) cutInEl.classList.remove("fire");
      if (window.G01Stage && window.G01Stage.clearAction) window.G01Stage.clearAction();
      if (view) {
        view.classList.remove("p5-out", "p5-in", "tavern-soft-in", "cg-kinetic-in");
        view.removeAttribute("data-fx");
      }
      if (shell) {
        shell.classList.remove("shell-fx-out", "shell-fx-in", "shell-shatter-pull", "shell-shatter-reassemble");
        shell.removeAttribute("data-fx");
      }
      if (!reduced) document.body.classList.add("is-fx-running");
      window.__G01_COMMITTING__ = true;
      commitDomFn();
      window.__G01_COMMITTING__ = false;
      if (view && !reduced) {
        view.scrollTop = 0;
        const cards = view.querySelectorAll(".card, .stat, .tv-ledger-item");
        cards.forEach((el, idx) => {
          if (idx < 8) {
            el.style.setProperty("--cg-i", String(idx));
            el.classList.add("cg-card-pop");
          }
        });
        void view.offsetWidth;
        view.classList.add("cg-kinetic-in");
        cleanTimer = setTimeout(() => {
          view.classList.remove("cg-kinetic-in");
          cards.forEach((el) => el.classList.remove("cg-card-pop"));
          document.body.classList.remove("is-fx-running");
        }, 280);
      } else {
        document.body.classList.remove("is-fx-running");
      }
      return;
    }

    if (!view || reduced) {
      if (window.G01Stage) window.G01Stage.syncVideo(viewKey);
      commitDomFn();
      return;
    }

    // v55 Home Relay Tab Switch: Snappy 3-Phase Glass Shatter -> Particles -> Shard Reassembly (keeps #nav & #g01RealmDock steady!)
    const TAB_PAL = {
      overview:   ["#38bdf8", "#818cf8", "#a5f3fc", "#ffffff"],
      models:     ["#60a5fa", "#38bdf8", "#c084fc", "#ffffff"],
      playground: ["#60a5fa", "#38bdf8", "#c084fc", "#ffffff"],
      usage:      ["#34d399", "#38bdf8", "#6ee7b7", "#ffffff"],
      settings:   ["#f472b6", "#818cf8", "#fbcfe8", "#ffffff"],
      keys:       ["#fbbf24", "#38bdf8", "#fde68a", "#ffffff"],
      logs:       ["#22d3ee", "#818cf8", "#a5f3fc", "#ffffff"],
      context:    ["#22d3ee", "#818cf8", "#a5f3fc", "#ffffff"],
    };
    const colors = TAB_PAL[viewKey] || TAB_PAL.overview;

    clearIonizeState();
    if (cutInEl) cutInEl.classList.remove("fire");

    const W = window.innerWidth;
    const H = window.innerHeight;
    const viewRect = view.getBoundingClientRect();
    const originX = viewRect.left + viewRect.width * 0.55;
    const originY = viewRect.top + viewRect.height * 0.42;

    const cvs = ensurePortalCanvas();
    const dpr = W >= 1920 ? 1 : Math.min(window.devicePixelRatio || 1, 1.25);
    cvs.width = Math.round(W * dpr);
    cvs.height = Math.round(H * dpr);
    cvs.style.opacity = "1";
    const ctx = cvs.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { panels: outPanels, overflowEls: outOverflowEls } = collectViewPanels(originX, originY);
    const crackWebs = buildCrackWebs(outPanels);
    const outShards = [];
    const waveSpan = 90;
    outPanels.forEach((p, idx) => {
      p.shatterAt = 75 + Math.round((idx / Math.max(1, outPanels.length - 1)) * waveSpan);
      outShards.push(...tessellatePanelToGlassShards(p, idx, originX, originY, colors, p.shatterAt, false, Math.max(12, outPanels.length)));
    });
    const particles = [];

    window.__G01_TRANSITIONING__ = true;
    window.__G01_DEFERRED_RENDER__ = false;
    document.body.classList.add("is-fx-running");

    const easeOutCubic = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
    const easeOutQuint = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 5);
    const SWAP_AT_MS = 510;

    const startBeat = () => {
      const slash = document.querySelector(".p5-bg-slash");
      if (slash) {
        slash.classList.remove("is-whip");
        void slash.offsetWidth;
        slash.classList.add("is-whip");
      }

      const t0 = performance.now();
      let lastNow = t0;
      let swapped = false;
      let assembleStart = 0;
      let inPanels = [];
      let inOverflowEls = [];
      let inShards = [];
      let maxAssembleEnd = 430;

      outPanels.forEach((p) => {
        if (p.el && p.el.isConnected) p.el.classList.add("p5-glass-impact");
      });

      const frame = (now) => {
        const dt = Math.min(0.04, Math.max(0.001, (now - lastNow) / 1000));
        lastNow = now;
        const elapsed = now - t0;
        ctx.clearRect(0, 0, W, H);

        if (!swapped && elapsed < SWAP_AT_MS) {
          // Phase A: Brief branching glass crack lines across #view panels
          ctx.save();
          for (const web of crackWebs) {
            const p = web.panel;
            if (elapsed >= p.shatterAt) {
              if (!p.hidden) {
                p.hidden = true;
                if (p.el && p.el.isConnected) {
                  p.el.classList.remove("p5-glass-impact");
                  p.el.classList.add("p5-glass-gone");
                }
              }
              continue;
            }
            const crackProg = Math.min(1, elapsed / Math.max(40, p.shatterAt * 0.85));
            ctx.globalAlpha = 0.88;
            for (const pts of web.lines) {
              const segCount = Math.max(1, Math.floor((pts.length - 1) * crackProg));
              ctx.beginPath();
              ctx.moveTo(pts[0][0], pts[0][1]);
              for (let k = 1; k <= segCount; k++) ctx.lineTo(pts[k][0], pts[k][1]);
              ctx.strokeStyle = colors[0];
              ctx.lineWidth = 2.6;
              ctx.stroke();
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = 1.2;
              ctx.stroke();
            }
          }
          ctx.restore();

          if (elapsed >= 75 + waveSpan + 20) {
            outOverflowEls.forEach((el) => { if (el && el.isConnected) el.classList.add("p5-glass-gone"); });
          }

          // Phase B: Outgoing 3D glass shards -> fast dissolve into particles
          for (const s of outShards) {
            if (elapsed < s.shatterAt) continue;
            s.x += s.vx * dt * 1.15;
            s.y += s.vy * dt * 1.15;
            s.vy += s.gravity * dt;
            s.rotZ += s.vRotZ * dt * 1.25;
            s.rotX += s.vRotX * dt * 1.25;
            s.rotY += s.vRotY * dt * 1.25;

            const dStart = s.shatterAt + 145;
            if (elapsed < dStart) {
              drawGlassShard(ctx, s, 0);
            } else {
              const dFrac = Math.min(1, (elapsed - dStart) / 165);
              if (!s.emitted) {
                s.emitted = true;
                for (let k = 0; k < 4; k++) {
                  const vp = s.pts[k % 3];
                  const px = s.x + vp[0] * 0.55;
                  const py = s.y + vp[1] * 0.55;
                  particles.push({
                    sx: px, sy: py,
                    x: px, y: py,
                    px, py,
                    tx: originX, ty: originY,
                    bornAt: elapsed,
                    phase: Math.random() * Math.PI * 2,
                    size: 1.8 + Math.random() * 2.4,
                    color: colors[(s.panelIdx * 3 + k) % colors.length],
                    isStar: k === 0,
                  });
                }
              }
              if (dFrac < 1) drawGlassShard(ctx, s, dFrac);
            }
          }

          if (particles.length) {
            ctx.save();
            for (const pt of particles) {
              const age = elapsed - pt.bornAt;
              const fp = Math.min(1, age / 280);
              pt.px = pt.x;
              pt.py = pt.y;
              const fx = pt.sx + Math.cos(pt.phase + fp * 2.4) * 75;
              const fy = pt.sy + Math.sin(pt.phase + fp * 2.4) * 48 - fp * 24;
              const mix = easeOutCubic(fp);
              pt.x = pt.sx + (fx - pt.sx) * mix;
              pt.y = pt.sy + (fy - pt.sy) * mix;
              ctx.globalAlpha = Math.min(0.92, 0.4 + age / 70);
              ctx.strokeStyle = pt.color;
              ctx.lineWidth = pt.size * 0.72;
              ctx.beginPath();
              ctx.moveTo(pt.px, pt.py);
              ctx.lineTo(pt.x, pt.y);
              ctx.stroke();
              if (pt.isStar) {
                drawFourPointSpark(ctx, pt.x, pt.y, pt.size * 1.8, fp * 3, pt.color, 0.92);
              } else {
                ctx.fillStyle = pt.color;
                ctx.fillRect(pt.x - pt.size * 0.7, pt.y - pt.size * 0.7, pt.size * 1.4, pt.size * 1.4);
              }
            }
            ctx.restore();
          }
        } else if (!swapped) {
          // Phase C: Swap #view DOM -> hide incoming #view panels & assemble from particles + 3D glass shards!
          swapped = true;
          document.querySelectorAll(".p5-glass-impact, .p5-glass-gone").forEach((el) => {
            el.classList.remove("p5-glass-impact", "p5-glass-gone");
          });

          window.__G01_COMMITTING__ = true;
          commitDomFn();
          window.__G01_COMMITTING__ = false;
          view.scrollTop = 0;

          const collectedIn = collectViewPanels(originX, originY);
          inPanels = collectedIn.panels;
          inOverflowEls = collectedIn.overflowEls;
          inShards = [];
          const inWaveSpan = 100;
          const shardDur = 290;
          inPanels.forEach((p, idx) => {
            if (p.el && p.el.isConnected) p.el.classList.add("p5-glass-gone");
            const pStart = Math.round((idx / Math.max(1, inPanels.length - 1)) * inWaveSpan);
            p.assembleEnd = pStart + shardDur + 70;
            inShards.push(...tessellatePanelToIncomingShards(p, idx, originX, originY, colors, pStart, shardDur, Math.max(12, inPanels.length)));
          });
          inOverflowEls.forEach((el) => { if (el && el.isConnected) el.classList.add("p5-glass-gone"); });
          maxAssembleEnd = inPanels.reduce((mx, p) => Math.max(mx, p.assembleEnd || 0), 390) + 70;

          for (let i = 0; i < particles.length; i++) {
            const pt = particles[i];
            pt.sx = pt.x;
            pt.sy = pt.y;
            if (inShards.length) {
              const ts = inShards[i % inShards.length];
              pt.tx = ts.sx;
              pt.ty = ts.sy;
            }
          }

          activeTabRaf = requestAnimationFrame((nextNow) => {
            assembleStart = nextNow;
            activeTabRaf = requestAnimationFrame(frame);
          });
          return;
        } else {
          const aElapsed = now - assembleStart;
          if (aElapsed >= maxAssembleEnd) {
            ctx.clearRect(0, 0, W, H);
            cvs.style.opacity = "0";
            if (slash) slash.classList.remove("is-whip");
            clearIonizeState();
            window.__G01_TRANSITIONING__ = false;
            const q = window.__G01_ON_FX_END__ || [];
            window.__G01_ON_FX_END__ = [];
            q.forEach((fn) => { try { fn(); } catch {} });
            if (window.__G01_DEFERRED_RENDER__) {
              window.__G01_DEFERRED_RENDER__ = false;
              window.__RELAY_BRIDGE__?.render?.();
            }
            return;
          }

          if (aElapsed < 170 && particles.length) {
            const pp = easeOutCubic(aElapsed / 140);
            const pAlpha = Math.max(0, 1 - Math.max(0, (aElapsed - 75) / 95));
            ctx.save();
            for (const pt of particles) {
              const x = pt.sx + (pt.tx - pt.sx) * pp;
              const y = pt.sy + (pt.ty - pt.sy) * pp;
              ctx.globalAlpha = pAlpha * 0.9;
              ctx.strokeStyle = pt.color;
              ctx.lineWidth = pt.size * 0.65;
              ctx.beginPath();
              ctx.moveTo(x - (pt.tx - pt.sx) * 0.08, y - (pt.ty - pt.sy) * 0.08);
              ctx.lineTo(x, y);
              ctx.stroke();
              ctx.fillStyle = pt.color;
              ctx.fillRect(x - pt.size * 0.7, y - pt.size * 0.7, pt.size * 1.4, pt.size * 1.4);
            }
            ctx.restore();
          }

          const panelAllLocked = new Array(inPanels.length).fill(true);
          for (const s of inShards) {
            const p = Math.max(0, Math.min(1, (aElapsed - s.startAt) / s.dur));
            if (p < 0.995) panelAllLocked[s.panelIdx] = false;
            if (s.panel.welded) continue;
            if (aElapsed < s.startAt - 30) continue;
            const ep = easeOutQuint(p);
            const inv = 1 - ep;
            s.x = s.sx + (s.tx - s.sx) * ep;
            s.y = s.sy + (s.ty - s.sy) * ep;
            s.rotZ = s.sRotZ * inv;
            s.rotX = s.sRotX * inv;
            s.rotY = s.sRotY * inv;
            drawIncomingGlassShard(ctx, s, ep);
          }

          for (let i = 0; i < inPanels.length; i++) {
            const p = inPanels[i];
            if (!p.welded && panelAllLocked[i]) {
              p.welded = true;
              p.weldedAt = aElapsed;
              if (p.el && p.el.isConnected) {
                p.el.classList.remove("p5-glass-gone");
                p.el.classList.add("p5-glass-weld");
              }
            }
            if (p.welded) {
              const weldAge = aElapsed - p.weldedAt;
              if (weldAge < 120) {
                const wa = 1 - weldAge / 120;
                const r = p.rect;
                ctx.save();
                ctx.globalAlpha = wa * 0.8;
                ctx.strokeStyle = "#ffffff";
                ctx.lineWidth = 2;
                ctx.strokeRect(r.left, r.top, r.width, r.height);
                ctx.restore();
              }
            }
          }
        }
        activeTabRaf = requestAnimationFrame(frame);
      };

      activeTabRaf = requestAnimationFrame(frame);
    };

    if (window.G01Stage && window.G01Stage.syncVideo) {
      window.G01Stage.syncVideo(viewKey, startBeat);
    } else {
      startBeat();
    }
  }

  /* ========================================================================
     v51 4-PHASE TEMPERED GLASS SHATTER -> 3D SHARDS -> PARTICLE DISSOLUTION
     - Phase 0 (0–180ms): Impact shudder + branching white-hot glass crack webs
     - Phase 1 (130–780ms): Real cards break into ~110 tumbling 3D glass shards
       with dark HUD glass fill, specular light glints & refractive edges
     - Phase 2 (520–1520ms): Flying shards crack & evaporate mid-air into ~500
       luminous particles swept by G-01's Arcana Tarot / Abyssal Star-Whale FX
     - Phase 3 (1520–2000ms): Particles streak & magnetically crystallize into
       the newly rendered Studio panels!
     ======================================================================== */
  function ensurePortalCanvas() {
    let cvs = document.getElementById("p5ShatterCanvas");
    if (!cvs) {
      cvs = document.createElement("canvas");
      cvs.id = "p5ShatterCanvas";
      cvs.className = "p5-shatter-canvas";
      cvs.setAttribute("aria-hidden", "true");
      document.body.appendChild(cvs);
    }
    return cvs;
  }

  let ionTimers = [];
  let activePortalRaf = 0;
  let activeTabRaf = 0;
  function clearIonizeState() {
    if (activePortalRaf) { cancelAnimationFrame(activePortalRaf); activePortalRaf = 0; }
    if (activeTabRaf) { cancelAnimationFrame(activeTabRaf); activeTabRaf = 0; }
    ionTimers.forEach((id) => clearTimeout(id));
    ionTimers = [];
    document.querySelectorAll(".p5-ionize-out, .p5-ionize-in, .cg-card-pop, .p5-glass-impact, .p5-glass-gone, .p5-glass-weld").forEach((el) => {
      el.classList.remove("p5-ionize-out", "p5-ionize-in", "cg-card-pop", "p5-glass-impact", "p5-glass-gone", "p5-glass-weld");
      el.style.removeProperty("--ion-delay");
    });
    const dock = document.getElementById("g01VideoDock");
    if (dock) dock.classList.remove("is-ult-drama");
    document.body.classList.remove("is-fx-running", "is-ult-showcase", "is-ult-stage-clear", "is-shell-shattered", "is-stage-void");
  }

  function collectViewPanels(originX, originY) {
    const view = document.getElementById("view");
    if (!view) return { panels: [], overflowEls: [] };
    const sel = ".card, .stat, .model-card, .model-summary, .key-card, .acct-quota-card, .g01-subbar, .usage-row, .login-box, .ctx-summary, .ctx-preview, .chat-out, .empty";
    const raw = [];
    const seen = new Set();
    view.querySelectorAll(sel).forEach((el) => {
      if (seen.has(el)) return;
      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) return;
      const r = el.getBoundingClientRect();
      if (r.width < 18 || r.height < 18 || r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return;
      seen.add(el);
      raw.push({ el, rect: r });
    });
    const deduped = raw.filter((item) => !raw.some((other) => other.el !== item.el && other.el.contains(item.el)));
    view.querySelectorAll(":scope > *, .cols > *, .model-grid > *, .stat-grid > *").forEach((el) => {
      if (deduped.some((it) => it.el === el || it.el.contains(el) || el.contains(it.el))) return;
      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) return;
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 20 || r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return;
      deduped.push({ el, rect: r });
    });
    const list = deduped.map((item) => {
      const cx = item.rect.left + item.rect.width * 0.5;
      const cy = item.rect.top + item.rect.height * 0.5;
      return { el: item.el, rect: item.rect, cx, cy, dist: Math.hypot(cx - originX, cy - originY), hidden: false, welded: false, weldedAt: 0 };
    });
    list.sort((a, b) => a.dist - b.dist);
    return { panels: list.slice(0, 20), overflowEls: list.slice(20).map((p) => p.el) };
  }

  function collectShatterPanels(impactX, impactY) {
    const explicitSel = [
      "#mainShell .topbar",
      "#mainShell .card",
      "#mainShell .stat",
      "#mainShell .model-card",
      "#mainShell .model-summary",
      "#mainShell .key-card",
      "#mainShell .acct-quota-card",
      "#mainShell .g01-subbar",
      "#mainShell .cg-phone-chassis",
      "#mainShell .tv-plugin-card",
      "#mainShell .usage-row",
      "#mainShell .login-box",
      "#mainShell .ctx-summary",
      "#mainShell .ctx-preview",
      "#mainShell .chat-out",
      "#mainShell .empty",
      "#nav .rail-brand",
      "#nav .rail-return-btn",
      "#nav .rail-accordion",
      "#nav .rail-clock-card",
      "#nav .rail-telemetry-card",
      "#nav .rail-micro-actions",
      "#nav .rail-realm-switch",
      "#nav .rail-crest-strip",
      "#g01RealmDock",
    ].join(", ");

    const raw = [];
    const seen = new Set();
    const tryAdd = (el) => {
      if (!el || seen.has(el)) return;
      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) return;
      const r = el.getBoundingClientRect();
      if (r.width < 18 || r.height < 18 || r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return;
      seen.add(el);
      raw.push({ el, rect: r });
    };

    document.querySelectorAll(explicitSel).forEach(tryAdd);

    // Deduplicate nested descendants first (so .stat inside a .card stays part of its parent .card,
    // while standalone .stat boxes like Tavern's 4 KPI tiles are each captured!)
    const deduped = raw.filter((item) => !raw.some((other) => other.el !== item.el && other.el.contains(item.el)));

    // Automatic catch-all sweep for ANY uncollected visible leaf panels inside #view or #nav
    const fallbackSel = [
      "#view > *",
      "#view .cols > *",
      "#view .tv-home > *",
      "#view .tv-grid-4 > *",
      "#view .tv-grid-3 > *",
      "#view .tv-grid-2 > *",
      "#view .tv-plugin-grid > *",
      "#view .stat-grid > *",
      "#view .model-grid > *",
      "#view .cg-phone-studio > *",
      "#view .cg-graph-layout > *",
      "#nav > *",
    ].join(", ");

    document.querySelectorAll(fallbackSel).forEach((el) => {
      if (deduped.some((it) => it.el === el || it.el.contains(el) || el.contains(it.el))) return;
      const cs = window.getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) return;
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 20 || r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return;
      deduped.push({ el, rect: r });
    });

    const list = deduped.map((item) => {
      const cx = item.rect.left + item.rect.width * 0.5;
      const cy = item.rect.top + item.rect.height * 0.5;
      return {
        el: item.el,
        rect: item.rect,
        cx,
        cy,
        dist: Math.hypot(cx - impactX, cy - impactY),
        hidden: false,
        welded: false,
        weldedAt: 0,
      };
    });
    list.sort((a, b) => a.dist - b.dist);

    return {
      panels: list.slice(0, 28),
      overflowEls: list.slice(28).map((p) => p.el),
    };
  }

  function pickShardMesh(r, panelCount) {
    if (panelCount > 18) return { cols: 2, rows: 1 };
    if (panelCount > 10) return { cols: 2, rows: r.height > 150 ? 2 : 1 };
    return { cols: r.width > 300 ? 3 : 2, rows: r.height > 180 ? 2 : 1 };
  }

  function tessellatePanelToIncomingShards(panel, panelIdx, originX, originY, colors, startAt, dur, panelCount) {
    const r = panel.rect;
    const { cols, rows } = pickShardMesh(r, panelCount);
    const grid = [];

    for (let gy = 0; gy <= rows; gy++) {
      const rowPts = [];
      for (let gx = 0; gx <= cols; gx++) {
        let px = r.left + (gx / cols) * r.width;
        let py = r.top + (gy / rows) * r.height;
        if (gx > 0 && gx < cols) px += (Math.random() - 0.5) * (r.width / cols) * 0.42;
        if (gy > 0 && gy < rows) py += (Math.random() - 0.5) * (r.height / rows) * 0.42;
        rowPts.push([px, py]);
      }
      grid.push(rowPts);
    }

    const shards = [];
    const makeTri = (p0, p1, p2, idxLocal) => {
      const tx = (p0[0] + p1[0] + p2[0]) / 3;
      const ty = (p0[1] + p1[1] + p2[1]) / 3;
      const ang = Math.atan2(ty - originY, tx - originX) + (Math.random() - 0.5) * 0.9;
      const scatterDist = 170 + Math.random() * 290;
      const sx = tx + Math.cos(ang) * scatterDist * 0.55 + (originX - tx) * 0.42;
      const sy = ty + Math.sin(ang) * scatterDist * 0.55 + (originY - ty) * 0.36;
      const jitter = Math.random() * 95;
      shards.push({
        panelIdx,
        panel,
        tx, ty,
        sx, sy,
        x: sx, y: sy,
        pts: [
          [p0[0] - tx, p0[1] - ty],
          [p1[0] - tx, p1[1] - ty],
          [p2[0] - tx, p2[1] - ty],
        ],
        sRotZ: (Math.random() - 0.5) * 4.6,
        sRotX: (Math.random() - 0.5) * 4.2,
        sRotY: (Math.random() - 0.5) * 4.2,
        rotZ: 0, rotX: 0, rotY: 0,
        startAt: startAt + jitter,
        dur: dur + Math.random() * 70,
        accent: colors[(panelIdx * 3 + idxLocal) % colors.length],
        hasStripe: idxLocal % 2 === 0,
      });
    };

    let idxLocal = 0;
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const tl = grid[gy][gx];
        const tr = grid[gy][gx + 1];
        const bl = grid[gy + 1][gx];
        const br = grid[gy + 1][gx + 1];
        if ((gx + gy + panelIdx) % 2 === 0) {
          makeTri(tl, tr, br, idxLocal++);
          makeTri(tl, br, bl, idxLocal++);
        } else {
          makeTri(tl, tr, bl, idxLocal++);
          makeTri(tr, br, bl, idxLocal++);
        }
      }
    }
    return shards;
  }

  function tessellatePanelToGlassShards(panel, panelIdx, impactX, impactY, colors, shatterAt, reverseToHero, panelCount) {
    const r = panel.rect;
    const { cols, rows } = pickShardMesh(r, panelCount);
    const grid = [];

    for (let gy = 0; gy <= rows; gy++) {
      const rowPts = [];
      for (let gx = 0; gx <= cols; gx++) {
        let px = r.left + (gx / cols) * r.width;
        let py = r.top + (gy / rows) * r.height;
        if (gx > 0 && gx < cols) px += (Math.random() - 0.5) * (r.width / cols) * 0.44;
        if (gy > 0 && gy < rows) py += (Math.random() - 0.5) * (r.height / rows) * 0.44;
        rowPts.push([px, py]);
      }
      grid.push(rowPts);
    }

    const shards = [];
    const makeTri = (p0, p1, p2, idxLocal) => {
      const cx = (p0[0] + p1[0] + p2[0]) / 3;
      const cy = (p0[1] + p1[1] + p2[1]) / 3;
      const dx = cx - impactX;
      const dy = cy - impactY;
      const d = Math.max(40, Math.hypot(dx, dy));
      const nx = dx / d;
      const ny = dy / d;
      const impulse = reverseToHero
        ? -(110 + Math.random() * 140)
        : (140 + Math.random() * 240) * Math.max(0.55, 1.35 - d / 1600);
      const shardDelay = shatterAt + Math.random() * 48;
      const dissolveAt = shardDelay + 360 + Math.random() * 230;
      shards.push({
        panelIdx,
        x: cx, y: cy,
        vx: nx * impulse + (Math.random() - 0.5) * 95,
        vy: ny * impulse - (reverseToHero ? 40 : 105) + (Math.random() - 0.5) * 85,
        gravity: reverseToHero ? 60 : 250,
        pts: [
          [p0[0] - cx, p0[1] - cy],
          [p1[0] - cx, p1[1] - cy],
          [p2[0] - cx, p2[1] - cy],
        ],
        rotZ: 0,
        rotX: 0,
        rotY: 0,
        vRotZ: (Math.random() - 0.5) * 6.2,
        vRotX: (Math.random() - 0.5) * 7.8,
        vRotY: (Math.random() - 0.5) * 7.8,
        shatterAt: shardDelay,
        dissolveAt,
        dissolveDur: 280,
        emitted: false,
        accent: colors[(panelIdx * 3 + idxLocal) % colors.length],
        hasStripe: idxLocal % 2 === 0,
      });
    };

    let idxLocal = 0;
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const tl = grid[gy][gx];
        const tr = grid[gy][gx + 1];
        const bl = grid[gy + 1][gx];
        const br = grid[gy + 1][gx + 1];
        if ((gx + gy + panelIdx) % 2 === 0) {
          makeTri(tl, tr, br, idxLocal++);
          makeTri(tl, br, bl, idxLocal++);
        } else {
          makeTri(tl, tr, bl, idxLocal++);
          makeTri(tr, br, bl, idxLocal++);
        }
      }
    }
    return shards;
  }

  function buildCrackWebs(panels) {
    const webs = [];
    panels.forEach((p, idx) => {
      const r = p.rect;
      const ox = r.left + r.width * (0.28 + Math.random() * 0.44);
      const oy = r.top + r.height * (0.28 + Math.random() * 0.44);
      const rays = 6 + (idx % 3);
      const lines = [];
      for (let i = 0; i < rays; i++) {
        const baseAng = (i / rays) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
        const pts = [[ox, oy]];
        let cx = ox, cy = oy;
        const steps = 3;
        const maxLen = Math.hypot(r.width, r.height) * 0.58;
        for (let s = 1; s <= steps; s++) {
          const ang = baseAng + (Math.random() - 0.5) * 0.52;
          const stepLen = (maxLen / steps) * (0.75 + Math.random() * 0.45);
          cx = Math.max(r.left, Math.min(r.right, cx + Math.cos(ang) * stepLen));
          cy = Math.max(r.top, Math.min(r.bottom, cy + Math.sin(ang) * stepLen));
          pts.push([cx, cy]);
        }
        lines.push(pts);
      }
      webs.push({ panel: p, lines });
    });
    return webs;
  }

  function drawGlassShard(ctx, s, dissolveFrac) {
    const scaleX = Math.cos(s.rotY);
    const scaleY = Math.cos(s.rotX);
    const shrink = 1 - dissolveFrac * 0.86;
    const alpha = Math.max(0, 1 - dissolveFrac * 1.05);
    if (alpha <= 0.02 || shrink <= 0.06) return;

    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.rotZ);
    ctx.scale(scaleX * shrink, scaleY * shrink);
    ctx.globalAlpha = alpha;

    ctx.beginPath();
    ctx.moveTo(s.pts[0][0], s.pts[0][1]);
    ctx.lineTo(s.pts[1][0], s.pts[1][1]);
    ctx.lineTo(s.pts[2][0], s.pts[2][1]);
    ctx.closePath();

    // Tempered obsidian HUD glass fill
    ctx.fillStyle = dissolveFrac > 0.25 ? "rgba(18, 36, 78, 0.88)" : "rgba(7, 15, 38, 0.90)";
    ctx.fill();

    // Faint internal UI stripe reflection inside shard
    if (s.hasStripe && dissolveFrac < 0.5) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = "rgba(148, 197, 255, 0.14)";
      ctx.fillRect(-60, -8, 120, 6);
      ctx.fillStyle = s.accent;
      ctx.globalAlpha = alpha * 0.22;
      ctx.fillRect(-60, 4, 90, 3);
      ctx.restore();
    }

    // Specular glass glint flash as 3D facet rotates into light
    const glint = Math.pow(Math.abs(Math.sin(s.rotX + s.rotY)), 4);
    if (glint > 0.18 || dissolveFrac > 0.1) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.85, glint * 0.65 + dissolveFrac * 0.55)})`;
      ctx.fill();
    }

    // Double refractive glass fracture bevel (neon rim + crisp razor white inner edge)
    ctx.strokeStyle = s.accent;
    ctx.lineWidth = dissolveFrac > 0 ? 2.6 : 1.7;
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.lineWidth = 0.95;
    ctx.stroke();

    ctx.restore();
  }

  function drawFourPointSpark(ctx, x, y, r, rot, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    const inner = r * 0.3;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(inner, -inner, r, 0);
    ctx.quadraticCurveTo(inner, inner, 0, r);
    ctx.quadraticCurveTo(-inner, inner, -r, 0);
    ctx.quadraticCurveTo(-inner, -inner, 0, -r);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  function drawUltimateHeroChoreography(ctx, elapsed, W, H, heroX, heroY, isTavern, colors, isReturn = false) {
    if (elapsed > 1520) return;
    const fadeIn = Math.min(1, elapsed / 140);
    const fadeOut = Math.min(1, Math.max(0, (1520 - elapsed) / 260));
    const vis = fadeIn * fadeOut;
    if (vis <= 0.01) return;

    ctx.save();
    if (isReturn) {
      // ASTRAL CHRONOS REWIND GATE (100% distinct Return-Home visual — counter-rotating clockwork star-rings + converging rewind beams!)
      const baseR = Math.min(W, H) * 0.29;
      ctx.save();
      ctx.translate(heroX, heroY);

      // Outer Chronos dial with 12 sharp angular hour ticks
      ctx.save();
      ctx.rotate(-elapsed * 0.0018);
      ctx.globalAlpha = vis * 0.78;
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, baseR, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const inner = i % 3 === 0 ? baseR * 0.84 : baseR * 0.91;
        ctx.strokeStyle = i % 3 === 0 ? "#fde68a" : "#7dd3fc";
        ctx.lineWidth = i % 3 === 0 ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * baseR, Math.sin(a) * baseR);
        ctx.stroke();
      }
      ctx.restore();

      // Counter-rotating inner prism hexagon + gold ring
      ctx.save();
      ctx.rotate(elapsed * 0.0032);
      ctx.globalAlpha = vis * 0.68;
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const px = Math.cos(a) * baseR * 0.68;
        const py = Math.sin(a) * baseR * 0.68;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // Inward-converging rewind starlight streaks pulling shattered realm back to Home
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + elapsed * 0.0012;
        const phase = ((1 - (elapsed * 0.0016 + i * 0.125) % 1));
        const r1 = baseR * (0.45 + phase * 1.15);
        const r2 = r1 + 42;
        ctx.globalAlpha = vis * Math.sin(phase * Math.PI) * 0.85;
        ctx.strokeStyle = i % 2 === 0 ? "#38bdf8" : "#fde68a";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
        ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
      return;
    }
    if (isTavern) {
      // ARCANA BREAK: Rotating Dual Crimson-Gold Seal Rings + 7 Orbiting 3D Persona Tarot Cards + Diagonal Slashes
      const baseR = Math.min(W, H) * 0.27;
      ctx.save();
      ctx.translate(heroX, heroY);
      ctx.globalAlpha = vis * 0.58;
      ctx.rotate(elapsed * 0.0014);
      ctx.strokeStyle = "#fb7185";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([18, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, baseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(-elapsed * 0.0029);
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([8, 14]);
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 7 Spinning 3D Persona Tarot Cards orbiting G-01
      const cardCount = 7;
      const spread = Math.min(1, elapsed / 320);
      for (let i = 0; i < cardCount; i++) {
        const ang = (i / cardCount) * Math.PI * 2 + elapsed * 0.0024;
        const rx = Math.cos(ang) * baseR * (0.95 + 0.22 * spread);
        const ry = Math.sin(ang) * baseR * 0.52 * (0.9 + 0.2 * spread);
        const cx = heroX + rx;
        const cy = heroY + ry;
        const tilt = Math.sin(ang + elapsed * 0.004);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang * 0.35 + 0.25);
        ctx.scale(0.35 + 0.65 * Math.abs(tilt), 1);
        ctx.globalAlpha = vis * 0.92;
        ctx.fillStyle = "rgba(18, 8, 28, 0.92)";
        ctx.fillRect(-19, -30, 38, 60);
        ctx.strokeStyle = i % 2 === 0 ? "#fb7185" : "#fde68a";
        ctx.lineWidth = 2;
        ctx.strokeRect(-19, -30, 38, 60);
        ctx.strokeStyle = "rgba(255,255,255,0.65)";
        ctx.lineWidth = 1;
        ctx.strokeRect(-14, -24, 28, 48);
        drawFourPointSpark(ctx, 0, 0, 10, elapsed * 0.005, "#fde68a", vis);
        ctx.restore();
      }

      // 3 Razor-Sharp Diagonal Crimson-White Persona Slashes at the exact shatter beat (90..380ms)
      if (elapsed > 80 && elapsed < 400) {
        const sp = (elapsed - 80) / 320;
        const slashAlpha = Math.sin(sp * Math.PI);
        const offsets = [-130, 0, 135];
        offsets.forEach((off, idx) => {
          ctx.save();
          ctx.globalAlpha = slashAlpha * (idx === 1 ? 0.95 : 0.72);
          const x1 = heroX + 260;
          const y1 = heroY - 220 + off;
          const x2 = heroX - W * (0.48 + sp * 0.35);
          const y2 = heroY + 260 + off;
          ctx.strokeStyle = colors[idx % 2];
          ctx.lineWidth = (idx === 1 ? 10 : 5) * (1 - sp * 0.5);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = (idx === 1 ? 3.5 : 1.8) * (1 - sp * 0.5);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.restore();
        });
      }
    } else {
      // ABYSSAL AWAKENING: Concentric Star-Gate Sonar Rings + Sweeping Constellation Star-Whale Arc
      const baseR = Math.min(W, H) * 0.28;
      for (let k = 0; k < 3; k++) {
        const wave = ((elapsed * 0.0011 + k * 0.33) % 1);
        const rad = 45 + wave * baseR * 1.95;
        ctx.save();
        ctx.globalAlpha = vis * (1 - wave) * 0.72;
        ctx.strokeStyle = k % 2 === 0 ? "#38bdf8" : "#f472b6";
        ctx.lineWidth = 3 * (1 - wave) + 1;
        ctx.beginPath();
        ctx.arc(heroX, heroY, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Rotating Astrolabe Constellation Stars around G-01
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 - elapsed * 0.0022;
        const sx = heroX + Math.cos(ang) * baseR * 1.05;
        const sy = heroY + Math.sin(ang) * baseR * 0.62;
        drawFourPointSpark(ctx, sx, sy, 9 + (i % 3) * 4, ang, i % 2 === 0 ? "#38bdf8" : "#f472b6", vis * 0.9);
      }

      // Sweeping Bioluminescent Constellation Arc surging from G-01 across the shattering glass (80..520ms)
      if (elapsed > 80 && elapsed < 540) {
        const wp = (elapsed - 80) / 460;
        const wa = Math.sin(wp * Math.PI);
        ctx.save();
        ctx.globalAlpha = wa * 0.9;
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 7 * (1 - wp * 0.4);
        ctx.beginPath();
        ctx.moveTo(heroX + 80, heroY + 40);
        ctx.bezierCurveTo(
          heroX - W * 0.22, heroY - H * 0.32,
          heroX - W * 0.46, heroY + H * 0.24,
          Math.max(20, heroX - W * (0.25 + wp * 0.65)), heroY - H * 0.08
        );
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawIncomingGlassShard(ctx, s, p) {
    const inv = 1 - p;
    const scale = 0.32 + 0.68 * p;
    const scaleX = Math.cos(s.rotY) * scale;
    const scaleY = Math.cos(s.rotX) * scale;
    const alpha = Math.min(1, p * 2.4);

    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.rotZ);
    ctx.scale(scaleX, scaleY);
    ctx.globalAlpha = alpha;

    ctx.beginPath();
    ctx.moveTo(s.pts[0][0], s.pts[0][1]);
    ctx.lineTo(s.pts[1][0], s.pts[1][1]);
    ctx.lineTo(s.pts[2][0], s.pts[2][1]);
    ctx.closePath();

    ctx.fillStyle = "rgba(8, 16, 42, 0.92)";
    ctx.fill();

    if (s.hasStripe) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = "rgba(148, 197, 255, 0.14)";
      ctx.fillRect(-60, -8, 120, 6);
      ctx.fillStyle = s.accent;
      ctx.globalAlpha = alpha * 0.24;
      ctx.fillRect(-60, 4, 90, 3);
      ctx.restore();
    }

    // Specular glass flash as shard rotates and snaps flat into target panel
    const snapFlash = p > 0.84 ? (1 - p) * 3.8 : Math.pow(Math.abs(Math.sin(s.rotX + s.rotY)), 3) * 0.55;
    if (snapFlash > 0.08) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.85, snapFlash)})`;
      ctx.fill();
    }

    ctx.strokeStyle = s.accent;
    ctx.lineWidth = 1.6 + inv * 1.4;
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }

  function runGlassPortalTransition({ clipKey, isTavern, isReturn, colors, bannerKicker, bannerTitle, commitDomFn, originEvt = null }) {
    const view = document.getElementById("view");
    const shell = document.getElementById("mainShell");
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    clearTimeout(timer);
    clearTimeout(cleanTimer);
    clearIonizeState();

    if (!view || reduced) {
      commitDomFn();
      return;
    }

    const W = window.innerWidth;
    const H = window.innerHeight;
    const dockEl = document.getElementById("g01VideoDock");
    const dockRect = dockEl ? dockEl.getBoundingClientRect() : null;
    const heroX = dockRect && dockRect.width > 40 ? dockRect.left + dockRect.width * 0.52 : W * 0.74;
    const heroY = dockRect && dockRect.height > 40 ? dockRect.top + dockRect.height * 0.45 : H * 0.45;
    const impactX = originEvt && Number.isFinite(originEvt.clientX) ? originEvt.clientX : (isReturn ? W * 0.14 : W * 0.5);
    const impactY = originEvt && Number.isFinite(originEvt.clientY) ? originEvt.clientY : (isReturn ? H * 0.12 : H * 0.92);

    const cvs = ensurePortalCanvas();
    const dpr = W >= 1920 ? 1 : Math.min(window.devicePixelRatio || 1, 1.25);
    cvs.width = Math.round(W * dpr);
    cvs.height = Math.round(H * dpr);
    cvs.style.opacity = "1";
    const ctx = cvs.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Outgoing panels -> crack webs + ~110–145 3D glass shards (100% exhaustive!)
    const { panels: outPanels, overflowEls: outOverflowEls } = collectShatterPanels(impactX, impactY);
    const crackWebs = buildCrackWebs(outPanels);
    const outShards = [];
    const waveSpan = 150;
    let maxOutShatterAt = 160;
    outPanels.forEach((p, idx) => {
      p.shatterAt = 125 + Math.round((idx / Math.max(1, outPanels.length - 1)) * waveSpan);
      if (p.shatterAt > maxOutShatterAt) maxOutShatterAt = p.shatterAt;
      outShards.push(...tessellatePanelToGlassShards(p, idx, impactX, impactY, colors, p.shatterAt, isReturn, outPanels.length));
    });
    const particles = [];

    window.__G01_TRANSITIONING__ = true;
    window.__G01_DEFERRED_RENDER__ = false;
    document.body.classList.add("is-fx-running", "is-ult-showcase");

    const easeOutCubic = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
    const easeOutQuint = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 5);
    const SWAP_AT_MS = isReturn ? 1150 : 1220;

    const startAnim = () => {
      const t0 = performance.now();
      let lastNow = t0;
      let swapped = false;
      let voided = false;
      let assembleStart = 0;
      let inPanels = [];
      let inOverflowEls = [];
      let inShards = [];
      let maxAssembleEnd = 740;

      outPanels.forEach((p) => {
        if (p.el && p.el.isConnected) p.el.classList.add("p5-glass-impact");
      });

      const frame = (now) => {
        const dt = Math.min(0.04, Math.max(0.001, (now - lastNow) / 1000));
        lastNow = now;
        const elapsed = now - t0;
        ctx.clearRect(0, 0, W, H);

        if (!swapped && elapsed < SWAP_AT_MS) {
          // 1. Hero Ultimate FX framing G-01
          drawUltimateHeroChoreography(ctx, elapsed, W, H, heroX, heroY, isTavern, colors, isReturn);

          // 2. Phase 0: Branching glass crack webs -> exact-frame panel shatter
          ctx.save();
          for (const web of crackWebs) {
            const p = web.panel;
            if (elapsed >= p.shatterAt) {
              if (!p.hidden) {
                p.hidden = true;
                document.body.classList.add("is-shell-shattered");
                if (p.el && p.el.isConnected) {
                  p.el.classList.remove("p5-glass-impact");
                  p.el.classList.add("p5-glass-gone");
                }
              }
              continue;
            }
            const crackProg = Math.min(1, elapsed / Math.max(55, p.shatterAt * 0.85));
            ctx.globalAlpha = 0.94;
            for (const pts of web.lines) {
              const segCount = Math.max(1, Math.floor((pts.length - 1) * crackProg));
              ctx.beginPath();
              ctx.moveTo(pts[0][0], pts[0][1]);
              for (let k = 1; k <= segCount; k++) ctx.lineTo(pts[k][0], pts[k][1]);
              ctx.strokeStyle = colors[0];
              ctx.lineWidth = 3.2;
              ctx.stroke();
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = 1.4;
              ctx.stroke();
            }
          }
          ctx.restore();

          // Once all outgoing panels have shattered, enforce atomic void so ZERO stray pixels remain!
          if (!voided && elapsed >= maxOutShatterAt + 20) {
            voided = true;
            outOverflowEls.forEach((el) => { if (el && el.isConnected) el.classList.add("p5-glass-gone"); });
            document.body.classList.add("is-shell-shattered", "is-stage-void");
          }

          // 3. Phase 1 & 2: Outgoing 3D glass shards -> dissolve into particles mid-air
          for (const s of outShards) {
            if (elapsed < s.shatterAt) continue;
            if (isReturn) {
              const dx = heroX - s.x;
              const dy = heroY - s.y;
              s.vx += dx * 2.1 * dt;
              s.vy += dy * 2.1 * dt;
            } else {
              s.vy += s.gravity * dt;
            }
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.vx *= Math.pow(0.985, dt * 60);
            s.rotZ += s.vRotZ * dt;
            s.rotX += s.vRotX * dt;
            s.rotY += s.vRotY * dt;

            const dStart = isReturn ? s.shatterAt + 280 : s.dissolveAt - 40;
            if (elapsed < dStart) {
              drawGlassShard(ctx, s, 0);
            } else {
              const dFrac = Math.min(1, (elapsed - dStart) / 250);
              if (!s.emitted) {
                s.emitted = true;
                const emitCount = 4;
                for (let k = 0; k < emitCount; k++) {
                  const vp = s.pts[k % 3];
                  const px = s.x + vp[0] * 0.6;
                  const py = s.y + vp[1] * 0.6;
                  particles.push({
                    sx: px, sy: py,
                    x: px, y: py,
                    px, py,
                    tx: W * 0.5, ty: H * 0.5,
                    bornAt: elapsed,
                    phase: Math.random() * Math.PI * 2,
                    lane: (Math.random() - 0.5) * 2,
                    size: 2.0 + Math.random() * 2.6,
                    color: colors[(s.panelIdx * 5 + k) % colors.length],
                    isStar: k === 0,
                  });
                }
              }
              if (dFrac < 1) drawGlassShard(ctx, s, dFrac);
            }
          }

          // 4. Liberated luminous particle torrent
          if (particles.length) {
            ctx.save();
            for (const pt of particles) {
              const age = elapsed - pt.bornAt;
              const flowP = Math.min(1, age / 540);
              pt.px = pt.x;
              pt.py = pt.y;
              let fx, fy;
              if (isReturn) {
                const ang = pt.phase + flowP * 3.8;
                const rad = Math.max(40, (1 - flowP * 0.65) * 240);
                fx = heroX + Math.cos(ang) * rad;
                fy = heroY + Math.sin(ang) * rad * 0.72;
              } else if (isTavern) {
                const arcAng = -0.35 + flowP * 3.2 + pt.phase * 0.6;
                const radX = W * (0.26 + 0.20 * Math.sin(pt.phase + flowP * 2.2));
                const radY = H * (0.24 + 0.16 * pt.lane);
                fx = W * (0.58 - flowP * 0.22) + Math.cos(arcAng) * radX;
                fy = H * 0.48 + Math.sin(arcAng) * radY;
              } else {
                const u = (flowP * 1.2 + pt.phase / (Math.PI * 2)) % 1;
                fx = W * (0.86 - u * 0.78);
                fy = H * 0.48 + Math.sin(u * Math.PI * 2.4 + pt.phase * 0.5) * H * 0.21 + pt.lane * H * (0.08 + 0.12 * Math.sin(u * Math.PI));
              }
              const mix = easeOutCubic(Math.min(1, age / 300));
              pt.x = pt.sx + (fx - pt.sx) * mix;
              pt.y = pt.sy + (fy - pt.sy) * mix;

              ctx.globalAlpha = Math.min(0.95, 0.35 + age / 90);
              ctx.strokeStyle = pt.color;
              ctx.lineWidth = pt.size * 0.75;
              ctx.beginPath();
              ctx.moveTo(pt.px, pt.py);
              ctx.lineTo(pt.x, pt.y);
              ctx.stroke();

              if (pt.isStar) {
                drawFourPointSpark(ctx, pt.x, pt.y, pt.size * 2.0, flowP * 4, pt.color, 0.95);
              } else {
                ctx.fillStyle = pt.color;
                ctx.fillRect(pt.x - pt.size * 0.75, pt.y - pt.size * 0.75, pt.size * 1.5, pt.size * 1.5);
              }
            }
            ctx.restore();
          }

          // 5. Realm Banner
          if (elapsed > 200 && elapsed < SWAP_AT_MS - 80) {
            const bp = Math.min(1, (elapsed - 200) / 140) * Math.min(1, (SWAP_AT_MS - 80 - elapsed) / 140);
            ctx.save();
            ctx.globalAlpha = bp;
            ctx.translate(46 + (1 - bp) * -32, H - 118);
            ctx.transform(1, 0, -0.18, 1, 0, 0);
            ctx.fillStyle = "rgba(6, 11, 26, 0.92)";
            ctx.fillRect(0, 0, 340, 68);
            ctx.fillStyle = colors[0];
            ctx.fillRect(0, 0, 7, 68);
            ctx.font = "900 italic 11px system-ui, sans-serif";
            ctx.fillStyle = colors[0];
            ctx.fillText(bannerKicker, 20, 22);
            ctx.font = "900 italic 24px system-ui, sans-serif";
            ctx.fillStyle = "#ffffff";
            ctx.fillText(bannerTitle, 20, 53);
            ctx.restore();
          }
        } else if (!swapped) {
          // Phase 3: Silent DOM swap behind atomic void -> collect ALL incoming panels & hide them BEFORE lifting void!
          swapped = true;
          ionTimers.forEach((id) => clearTimeout(id));
          ionTimers = [];
          document.body.classList.add("is-shell-shattered", "is-stage-void");
          document.querySelectorAll(".p5-glass-impact, .p5-glass-gone").forEach((el) => {
            el.classList.remove("p5-glass-impact", "p5-glass-gone");
          });

          window.__G01_COMMITTING__ = true;
          commitDomFn();
          window.__G01_COMMITTING__ = false;
          view.scrollTop = 0;
          document.body.classList.remove("is-ult-showcase", "is-ult-stage-clear");

          // Temporarily lift is-stage-void just for synchronous getBoundingClientRect measurement?
          // Note: visibility:hidden still preserves exact layout geometry! We only need opacity/visibility not to skip in collectShatterPanels.
          document.body.classList.remove("is-stage-void");
          const collectedIn = collectShatterPanels(heroX, heroY);
          inPanels = collectedIn.panels;
          inOverflowEls = collectedIn.overflowEls;
          inShards = [];
          const inWaveSpan = 190;
          const shardDur = 440;
          inPanels.forEach((p, idx) => {
            if (p.el && p.el.isConnected) p.el.classList.add("p5-glass-gone");
            const pStart = Math.round((idx / Math.max(1, inPanels.length - 1)) * inWaveSpan);
            p.assembleEnd = pStart + shardDur + 95;
            inShards.push(...tessellatePanelToIncomingShards(p, idx, heroX, heroY, colors, pStart, shardDur, inPanels.length));
          });
          inOverflowEls.forEach((el) => { if (el && el.isConnected) el.classList.add("p5-glass-gone"); });
          maxAssembleEnd = inPanels.reduce((mx, p) => Math.max(mx, p.assembleEnd || 0), 660) + 120;

          // Target every flying particle directly into the scattered incoming glass shards!
          for (let i = 0; i < particles.length; i++) {
            const pt = particles[i];
            pt.sx = pt.x;
            pt.sy = pt.y;
            if (inShards.length) {
              const targetShard = inShards[i % inShards.length];
              pt.tx = targetShard.sx;
              pt.ty = targetShard.sy;
            }
          }

          activePortalRaf = requestAnimationFrame((nextNow) => {
            assembleStart = nextNow;
            activePortalRaf = requestAnimationFrame(frame);
          });
          return;
        } else {
          // Phase 4: Particles condense into spinning 3D glass shards -> shards fly & SNAP together to build the new page!
          const aElapsed = now - assembleStart;
          if (aElapsed >= maxAssembleEnd) {
            ctx.clearRect(0, 0, W, H);
            cvs.style.opacity = "0";
            clearIonizeState();
            if (shell) shell.classList.remove("shell-shatter-pull", "shell-shatter-reassemble");
            window.__G01_TRANSITIONING__ = false;
            const q = window.__G01_ON_FX_END__ || [];
            window.__G01_ON_FX_END__ = [];
            q.forEach((fn) => { try { fn(); } catch {} });
            if (window.__G01_DEFERRED_RENDER__) {
              window.__G01_DEFERRED_RENDER__ = false;
              window.__RELAY_BRIDGE__?.render?.();
            }
            return;
          }

          // 4a. Particles streak into the forming incoming shards (0..220ms)
          if (aElapsed < 240 && particles.length) {
            const pp = easeOutCubic(aElapsed / 200);
            const pAlpha = Math.max(0, 1 - Math.max(0, (aElapsed - 110) / 130));
            ctx.save();
            for (const pt of particles) {
              const x = pt.sx + (pt.tx - pt.sx) * pp;
              const y = pt.sy + (pt.ty - pt.sy) * pp;
              ctx.globalAlpha = pAlpha * 0.9;
              ctx.strokeStyle = pt.color;
              ctx.lineWidth = pt.size * 0.65;
              ctx.beginPath();
              ctx.moveTo(x - (pt.tx - pt.sx) * 0.08, y - (pt.ty - pt.sy) * 0.08);
              ctx.lineTo(x, y);
              ctx.stroke();
              ctx.fillStyle = pt.color;
              ctx.fillRect(x - pt.size * 0.75, y - pt.size * 0.75, pt.size * 1.5, pt.size * 1.5);
            }
            ctx.restore();
          }

          // 4b. Incoming 3D glass shards fly in & snap pixel-accurately into each destination panel!
          const panelAllLocked = new Array(inPanels.length).fill(true);
          for (const s of inShards) {
            const p = Math.max(0, Math.min(1, (aElapsed - s.startAt) / s.dur));
            if (p < 0.995) panelAllLocked[s.panelIdx] = false;
            if (s.panel.welded) continue;
            if (aElapsed < s.startAt - 40) continue;

            const ep = easeOutQuint(p);
            const inv = 1 - ep;
            s.x = s.sx + (s.tx - s.sx) * ep;
            s.y = s.sy + (s.ty - s.sy) * ep;
            s.rotZ = s.sRotZ * inv;
            s.rotX = s.sRotX * inv;
            s.rotY = s.sRotY * inv;
            drawIncomingGlassShard(ctx, s, ep);
          }

          // 4c. The exact millisecond all shards of a panel snap together -> reveal real DOM panel + crystal weld flash!
          let weldedCount = 0;
          for (let i = 0; i < inPanels.length; i++) {
            const p = inPanels[i];
            if (!p.welded && panelAllLocked[i]) {
              p.welded = true;
              p.weldedAt = aElapsed;
              if (p.el && p.el.isConnected) {
                p.el.classList.remove("p5-glass-gone");
                p.el.classList.add("p5-glass-weld");
              }
            }
            if (p.welded) {
              weldedCount++;
              const weldAge = aElapsed - p.weldedAt;
              if (weldAge < 150) {
                const wa = 1 - weldAge / 150;
                const r = p.rect;
                ctx.save();
                ctx.globalAlpha = wa * 0.85;
                ctx.strokeStyle = "#ffffff";
                ctx.lineWidth = 2.2;
                ctx.strokeRect(r.left, r.top, r.width, r.height);
                ctx.strokeStyle = colors[0];
                ctx.lineWidth = 4.5 * wa;
                ctx.strokeRect(r.left - 2, r.top - 2, r.width + 4, r.height + 4);
                ctx.restore();
              }
            }
          }
          if (weldedCount >= Math.max(1, Math.floor(inPanels.length * 0.65))) {
            document.body.classList.remove("is-shell-shattered");
          }
        }
        activePortalRaf = requestAnimationFrame(frame);
      };

      activePortalRaf = requestAnimationFrame(frame);
    };

    if (window.G01Stage && window.G01Stage.syncVideo) {
      window.G01Stage.syncVideo(clipKey, startAnim);
    } else {
      startAnim();
    }
  }

  function runRealmPortal(realm, targetViewKey, commitDomFn, originEvt = null) {
    const isTavern = realm === "tavern";
    runGlassPortalTransition({
      clipKey: isTavern ? "tavern_ult" : "cognita_ult",
      isTavern,
      isReturn: false,
      colors: isTavern
        ? ["#fb7185", "#f59e0b", "#818cf8", "#fde68a", "#ffffff"]
        : ["#38bdf8", "#f472b6", "#60a5fa", "#a5f3fc", "#ffffff"],
      bannerKicker: isTavern ? "ARCANA BREAK // 02" : "ABYSSAL CORE // 03",
      bannerTitle: isTavern ? "绯红塔罗 · 碎镜入馆" : "星鲸觉醒 · 碎镜破界",
      commitDomFn,
      originEvt,
    });
  }

  function runReturnHomePortal(fromRealm, targetViewKey, commitDomFn) {
    const isTavern = fromRealm === "tavern";
    runGlassPortalTransition({
      clipKey: "return_home",
      isTavern,
      isReturn: true,
      colors: isTavern
        ? ["#fb7185", "#818cf8", "#fde68a", "#38bdf8", "#ffffff"]
        : ["#38bdf8", "#f472b6", "#a5f3fc", "#818cf8", "#ffffff"],
      bannerKicker: "PHASE RETURN // 01",
      bannerTitle: "碎镜归位 · 返回总览",
      commitDomFn,
      originEvt: null,
    });
  }

  window.G01PageFX = {
    run,
    runRealmPortal,
    runReturnHomePortal,
    runShatterPortal: (k, fn, e) => runRealmPortal("cognita", k, fn, e),
  };
})();
