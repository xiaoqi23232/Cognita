/* ==========================================================================
   G-01 Full-Screen 6-Theme Cinematic Page Transition VFX Canvas (60fps)
   - Renders across the ENTIRE viewport (left rail -> shell -> right stage)
   - 6 distinct signature transitions matching each left navigation page
   - Zero pointer blocking (pointer-events: none), auto-stops when idle
   ========================================================================== */
(() => {
  let canvas = null;
  let ctx = null;
  let active = null; // { mode, t, dur, ox, oy, items }
  let rafId = 0;
  let lastTs = 0;

  function ensureCanvas() {
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.id = "g01ScreenFx";
      canvas.className = "g01-screen-fx";
      canvas.setAttribute("aria-hidden", "true");
      document.body.appendChild(canvas);
      ctx = canvas.getContext("2d");
      resize();
      window.addEventListener("resize", resize, { passive: true });
    }
    return canvas;
  }

  function resize() {
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawStar4(c, x, y, r, color, alpha, rot = 0) {
    if (alpha <= 0.01) return;
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, alpha));
    c.translate(x, y);
    c.rotate(rot);
    c.fillStyle = color;
    c.shadowColor = color;
    c.shadowBlur = r * 2.2;
    c.beginPath();
    const inner = r * 0.24;
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? r : inner;
      const a = (i * Math.PI) / 4;
      if (i === 0) c.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else c.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    c.closePath();
    c.fill();
    c.restore();
  }

  function drawHex(c, x, y, r) {
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
    c.stroke();
  }

  function buildItems(mode, ox, oy) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const items = [];

    if (mode === "overview") {
      // 48 constellation stars radiating across entire screen
      for (let i = 0; i < 48; i++) {
        const ang = (Math.PI * 2 * i) / 48 + (Math.random() - 0.5) * 0.16;
        const spd = 480 + Math.random() * 1150;
        items.push({
          x: ox, y: oy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          r: 3.5 + Math.random() * 6.5,
          color: i % 3 === 0 ? "#ffffff" : i % 2 ? "#38bdf8" : "#c084fc",
          rot: Math.random() * 6,
        });
      }
    } else if (mode === "models" || mode === "playground") {
      // 38 high-speed prismatic warp streaks slicing left -> right
      for (let i = 0; i < 38; i++) {
        items.push({
          y: Math.random() * h,
          delay: Math.random() * 0.22,
          len: 120 + Math.random() * 280,
          thick: 1.5 + Math.random() * 3.5,
          color: i % 3 === 0 ? "#e879f9" : i % 2 ? "#38bdf8" : "#22d3ee",
        });
      }
    } else if (mode === "settings") {
      // 34 shimmering prism diamonds drifting across aurora wave
      const cols = ["#f472b6", "#c084fc", "#38bdf8", "#fbbf24", "#ffffff"];
      for (let i = 0; i < 34; i++) {
        items.push({
          x: Math.random() * w * 0.35,
          y: Math.random() * h,
          vx: 900 + Math.random() * 900,
          vy: (Math.random() - 0.5) * 180,
          r: 4 + Math.random() * 7,
          color: cols[i % cols.length],
          rot: Math.random() * 6,
        });
      }
    } else if (mode === "logs" || mode === "context") {
      // 44 cyber data-stream trails & hex code packets
      const glyphs = ["0xA7", "SSE", "200", "G01", "SYNC", "OK", ">>", "01", "REQ"];
      for (let i = 0; i < 44; i++) {
        items.push({
          y: Math.random() * h,
          delay: Math.random() * 0.25,
          len: 80 + Math.random() * 240,
          h: 2 + Math.random() * 3.5,
          color: i % 3 === 0 ? "#38bdf8" : i % 2 ? "#2dd4bf" : "#818cf8",
          glyph: i % 4 === 0 ? glyphs[i % glyphs.length] : null,
        });
      }
    }
    return items;
  }

  function renderFrame() {
    if (!active || !ctx) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const { mode, t, dur, ox, oy, items } = active;
    const p = Math.min(1, t / dur);
    const ease = 1 - Math.pow(1 - p, 3);
    const fade = Math.sin(p * Math.PI);

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    if (mode === "overview") {
      // Celestial Starburst Ripple across full viewport
      const maxR = Math.hypot(w, h) * 1.05;
      const r1 = ease * maxR;
      const r2 = Math.max(0, ease - 0.1) * maxR;

      // Subtle atmospheric wash
      const wash = ctx.createRadialGradient(ox, oy, Math.max(1, r1 * 0.55), ox, oy, Math.max(2, r1));
      wash.addColorStop(0, "rgba(141, 168, 255, 0)");
      wash.addColorStop(0.75, `rgba(56, 189, 248, ${(0.22 * (1 - p)).toFixed(3)})`);
      wash.addColorStop(1, "rgba(192, 132, 252, 0)");
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, w, h);

      // Dual luminous rings
      ctx.strokeStyle = `rgba(141, 168, 255, ${(0.85 * (1 - p)).toFixed(3)})`;
      ctx.lineWidth = 4 * (1 - p * 0.5);
      ctx.shadowColor = "#38bdf8"; ctx.shadowBlur = 24;
      ctx.beginPath(); ctx.arc(ox, oy, r1, 0, Math.PI * 2); ctx.stroke();

      if (r2 > 2) {
        ctx.strokeStyle = `rgba(192, 132, 252, ${(0.65 * (1 - p)).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([14, 10]);
        ctx.beginPath(); ctx.arc(ox, oy, r2, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }

      for (const s of items) {
        const sx = s.x + s.vx * t * 0.85;
        const sy = s.y + s.vy * t * 0.85;
        drawStar4(ctx, sx, sy, s.r * (1 - p * 0.35), s.color, (1 - p) * 0.95, s.rot + t * 4);
      }
    } else if (mode === "models" || mode === "playground") {
      // Prismatic Diagonal Warp Curtain slicing left -> right
      const leadX = -220 + ease * (w + 480);
      ctx.save();
      ctx.transform(1, 0, -0.22, 1, 0, 0);
      const grad = ctx.createLinearGradient(leadX - 240, 0, leadX + 80, 0);
      grad.addColorStop(0, "rgba(56, 189, 248, 0)");
      grad.addColorStop(0.55, `rgba(56, 189, 248, ${(0.32 * fade).toFixed(3)})`);
      grad.addColorStop(0.84, `rgba(232, 121, 249, ${(0.52 * fade).toFixed(3)})`);
      grad.addColorStop(0.94, `rgba(255, 255, 255, ${(0.82 * fade).toFixed(3)})`);
      grad.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(leadX - 240, -40, 320, h + 80);
      ctx.restore();

      for (const st of items) {
        const lp = Math.max(0, Math.min(1, (p - st.delay) / (1 - st.delay)));
        if (lp <= 0 || lp >= 1) continue;
        const x = -st.len + lp * (w + st.len * 1.4);
        const a = Math.sin(lp * Math.PI) * 0.9;
        const g = ctx.createLinearGradient(x, st.y, x + st.len, st.y);
        g.addColorStop(0, "rgba(56,189,248,0)");
        g.addColorStop(0.75, st.color);
        g.addColorStop(1, "#ffffff");
        ctx.strokeStyle = g;
        ctx.lineWidth = st.thick;
        ctx.globalAlpha = a;
        ctx.beginPath(); ctx.moveTo(x, st.y); ctx.lineTo(x + st.len, st.y); ctx.stroke();
      }
    } else if (mode === "usage") {
      // Full-Screen Amber-Gold & Crimson-Rose Holographic Radar Scanner
      const scanX = ease * (w + 160) - 80;
      const trailW = 260;

      // Trailing amber/rose gradient field
      const grad = ctx.createLinearGradient(scanX - trailW, 0, scanX, 0);
      grad.addColorStop(0, "rgba(251, 191, 36, 0)");
      grad.addColorStop(0.65, `rgba(244, 114, 182, ${(0.18 * fade).toFixed(3)})`);
      grad.addColorStop(1, `rgba(251, 191, 36, ${(0.42 * fade).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(scanX - trailW, 0, trailW, h);

      // Subtle holographic grid ticks inside scanner trail
      ctx.strokeStyle = `rgba(251, 191, 36, ${(0.24 * fade).toFixed(3)})`;
      ctx.lineWidth = 1;
      for (let gy = 48; gy < h; gy += 64) {
        ctx.beginPath();
        ctx.moveTo(Math.max(0, scanX - trailW * 0.7), gy);
        ctx.lineTo(scanX, gy);
        ctx.stroke();
      }

      // Crisp leading scanner laser line
      ctx.strokeStyle = `rgba(255, 245, 200, ${(0.95 * fade).toFixed(3)})`;
      ctx.shadowColor = "#fbbf24"; ctx.shadowBlur = 22;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(scanX, 0); ctx.lineTo(scanX, h); ctx.stroke();

      // Secondary rose-crimson echo line
      ctx.strokeStyle = `rgba(244, 114, 182, ${(0.72 * fade).toFixed(3)})`;
      ctx.shadowColor = "#f472b6"; ctx.shadowBlur = 16;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(scanX - 24, 0); ctx.lineTo(scanX - 24, h); ctx.stroke();
    } else if (mode === "settings") {
      // Iridescent Aurora Silk Ribbons + Prism Diamonds
      const ribbons = [
        { color: "rgba(244, 114, 182, 0.34)", yOff: 0.30, amp: 85, phase: 0 },
        { color: "rgba(192, 132, 252, 0.32)", yOff: 0.52, amp: 95, phase: 1.4 },
        { color: "rgba(56, 189, 248, 0.28)",  yOff: 0.72, amp: 75, phase: 2.8 },
      ];
      const lead = ease * (w + 300);
      for (const rb of ribbons) {
        ctx.save();
        ctx.strokeStyle = rb.color;
        ctx.shadowColor = rb.color;
        ctx.shadowBlur = 32;
        ctx.lineWidth = 52 * fade;
        ctx.lineCap = "round";
        ctx.beginPath();
        for (let x = Math.max(0, lead - 680); x <= Math.min(w, lead); x += 28) {
          const y = h * rb.yOff + Math.sin(x * 0.0055 + rb.phase + p * 4) * rb.amp;
          if (x <= Math.max(0, lead - 680)) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }
      for (const d of items) {
        const dx = d.x + d.vx * t;
        const dy = d.y + d.vy * t + Math.sin(t * 7 + d.rot) * 18;
        drawStar4(ctx, dx, dy, d.r, d.color, fade * 0.92, d.rot + t * 5);
      }
    } else if (mode === "keys") {
      // Full-Screen Emerald Hexagonal Star-Shield Honeycomb Wavefront
      const maxD = Math.hypot(w, h) * 1.08;
      const front = ease * maxD;
      const band = 210;
      const hexR = 38;
      const dx = hexR * 1.732;
      const dy = hexR * 1.5;

      ctx.lineWidth = 1.6;
      for (let row = -1; row <= Math.ceil(h / dy) + 1; row++) {
        const cy = row * dy;
        const xShift = (row % 2) * (dx * 0.5);
        for (let col = -1; col <= Math.ceil(w / dx) + 1; col++) {
          const cx = col * dx + xShift;
          const dist = Math.hypot(cx - ox, cy - oy);
          const delta = Math.abs(dist - front);
          if (delta > band) continue;
          const intensity = Math.pow(1 - delta / band, 1.8) * fade;
          if (intensity < 0.03) continue;
          ctx.strokeStyle = delta < band * 0.35
            ? `rgba(110, 231, 183, ${(intensity * 0.92).toFixed(3)})`
            : `rgba(56, 189, 248, ${(intensity * 0.55).toFixed(3)})`;
          drawHex(ctx, cx, cy, hexR - 2);
        }
      }
    } else if (mode === "logs" || mode === "context") {
      // Cyber Neon Data-Stream Sweep + Glitch Scanlines
      ctx.fillStyle = `rgba(45, 212, 191, ${(0.07 * fade).toFixed(3)})`;
      for (let y = 0; y < h; y += 8) {
        ctx.fillRect(0, y, w, 1);
      }

      ctx.font = '700 11px "Cascadia Mono", Consolas, monospace';
      for (const st of items) {
        const lp = Math.max(0, Math.min(1, (p - st.delay) / (1 - st.delay)));
        if (lp <= 0 || lp >= 1) continue;
        const x = -st.len + lp * (w + st.len * 1.3);
        const a = Math.sin(lp * Math.PI) * 0.92;
        const g = ctx.createLinearGradient(x, st.y, x + st.len, st.y);
        g.addColorStop(0, "rgba(129, 140, 248, 0)");
        g.addColorStop(0.75, st.color);
        g.addColorStop(1, "#ffffff");
        ctx.fillStyle = g;
        ctx.globalAlpha = a;
        ctx.fillRect(x, st.y, st.len, st.h);
        if (st.glyph) {
          ctx.fillStyle = "#e0f2fe";
          ctx.fillText(st.glyph, x + st.len + 6, st.y + 4);
        }
      }
    }

    ctx.restore();
  }

  function tick(now) {
    rafId = 0;
    if (!active) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    active.t += dt;
    if (active.t >= active.dur) {
      active = null;
      if (ctx && canvas) ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      return;
    }
    renderFrame();
    rafId = requestAnimationFrame(tick);
  }

  function play(mode, originX, originY) {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    ensureCanvas();
    const ox = typeof originX === "number" && originX > 0 ? originX : 60;
    const oy = typeof originY === "number" && originY > 0 ? originY : window.innerHeight * 0.35;
    active = {
      mode: mode || "overview",
      t: 0,
      dur: 0.62,
      ox,
      oy,
      items: buildItems(mode || "overview", ox, oy),
    };
    lastTs = performance.now();
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  window.G01ScreenFX = { play };
})();
