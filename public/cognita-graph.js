/* ==========================================================================
   Cognita v6.0 Astronomical Orrery 3D Memory Star-Map (cognita-graph.js — v30)
   - Zero-dependency Canvas 2D + 3D perspective projection
   - Deep-space 3D parallax starfield (130 ambient stars)
   - Hub orbital rings + orbiting companion satellites, crystal diamond beliefs
   - 12-tick rotating astronomical reticle on selected/hovered/searched nodes
   - Curved Bezier filament edges + animated neural data pulses
   - Priority-sorted anti-overlap label placement + smooth camera fly-to
   ========================================================================== */
(() => {
  const NODE_STYLE = {
    person:              { hex: "#38bdf8", rgb: "56,189,248",   shape: "hub"     },
    "belief-active":     { hex: "#34d399", rgb: "52,211,153",   shape: "diamond" },
    "belief-pending":    { hex: "#fbbf24", rgb: "251,191,36",   shape: "diamond" },
    "belief-disputed":   { hex: "#fb7185", rgb: "251,113,133",  shape: "diamond" },
    "belief-superseded": { hex: "#64748b", rgb: "100,116,139",  shape: "diamond" },
    loop:                { hex: "#c084fc", rgb: "192,132,252",  shape: "ring"    },
    topic:               { hex: "#818cf8", rgb: "129,140,248",  shape: "ring_soft" },
    chapter:             { hex: "#f59e0b", rgb: "245,158,11",   shape: "ring"    },
    dossier:             { hex: "#ec4899", rgb: "236,72,153",   shape: "ring"    },
    entity:              { hex: "#2dd4bf", rgb: "45,212,191",   shape: "diamond" },
    journal:             { hex: "#7dd3fc", rgb: "125,211,252",  shape: "dot"     },
  };

  const EDGE_STYLE = {
    evidence: { rgb: "251,113,133", dash: [4, 4], width: 1.25, pulse: true  },
    semantic: { rgb: "56,189,248",  dash: [],     width: 1.2,  pulse: true  },
    mention:  { rgb: "129,140,248", dash: [],     width: 0.95, pulse: false },
    temporal: { rgb: "148,163,184", dash: [2, 4], width: 0.85, pulse: false },
    manual:   { rgb: "250,204,21",  dash: [],     width: 1.85, pulse: true  },
  };

  let activeInstance = null;

  function unmount() {
    if (activeInstance) {
      activeInstance.destroy();
      activeInstance = null;
    }
  }

  function drawDiamond(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r * 1.18);
    ctx.lineTo(x + r * 1.18, y);
    ctx.lineTo(x, y + r * 1.18);
    ctx.lineTo(x - r * 1.18, y);
    ctx.closePath();
  }

  function mount(canvas, graphData, opts = {}) {
    unmount();
    if (!canvas) return null;

    const ctx = canvas.getContext("2d");
    const rawNodes = (graphData?.nodes || []).slice(0, 1200);
    const rawEdges = (graphData?.edges || []).slice(0, 3000);

    // 130 ambient 3D deep-space stars
    const bgStars = Array.from({ length: 130 }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 130);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i * 1.37;
      const rad = 420 + (i % 7) * 65;
      return {
        x: Math.sin(phi) * Math.cos(theta) * rad,
        y: Math.sin(phi) * Math.sin(theta) * rad,
        z: Math.cos(phi) * rad,
        r: 0.6 + (i % 3) * 0.45,
        tw: i * 0.7,
      };
    });

    const nodes = rawNodes.map((n, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / Math.max(1, rawNodes.length));
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const rad = n.type === "person" ? 68 : 165 + (i % 5) * 32;
      return {
        ...n,
        x: Math.sin(phi) * Math.cos(theta) * rad,
        y: Math.sin(phi) * Math.sin(theta) * rad,
        z: Math.cos(phi) * rad,
        vx: 0, vy: 0, vz: 0,
        sx: 0, sy: 0, sr: 6, depth: 0, scale: 1,
        phase: (i * 1.13) % (Math.PI * 2),
      };
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const edges = rawEdges
      .map((e, i) => ({ ...e, s: byId.get(e.source), t: byId.get(e.target), curve: ((i % 2 === 0 ? 1 : -1) * (14 + (i % 4) * 7)), phase: (i * 0.37) % 1 }))
      .filter((e) => e.s && e.t);

    let rotY = 0.48, rotX = 0.24, zoom = 1.04;
    let tRotY = rotY, tRotX = rotX, tZoom = zoom, flying = false;
    let dragging = false, lastX = 0, lastY = 0, dragDist = 0;
    let hovered = null;
    let selectedId = opts.selectedId || null;
    let pathSet = new Set(opts.pathHighlight || []);
    let filterMode = opts.filter || "all";
    let searchQuery = (opts.search || "").trim().toLowerCase();
    let physicsOn = true;
    let simTicks = 0;
    let destroyed = false;
    let rafId = 0;
    let lowFpsCount = 0;
    let lastFrameTs = performance.now();

    function resize() {
      const rect = canvas.parentElement?.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect?.width || 800));
      const h = Math.max(320, Math.floor(rect?.height || 520));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    }

    let size = resize();
    const onResize = () => { size = resize(); };
    window.addEventListener("resize", onResize);

    function nodeVisible(n) {
      if (filterMode === "islands") return n.type === "person" || n.isIsland;
      if (filterMode === "beliefs") return n.type === "person" || n.type.startsWith("belief-");
      if (filterMode === "hotspots") return n.type === "person" || n.type === "topic" || (n.weight || 0) >= 4;
      return true;
    }

    function stepPhysics() {
      if (!physicsOn || simTicks > 220) return;
      simTicks++;
      const nLen = nodes.length;
      const stepStride = nLen > 150 ? Math.ceil(nLen / 110) : 1;
      for (let i = 0; i < nLen; i++) {
        const a = nodes[i];
        a.vx -= a.x * 0.0016;
        a.vy -= a.y * 0.0016;
        a.vz -= a.z * 0.0016;
        for (let j = i + 1; j < nLen; j += stepStride) {
          const b = nodes[j];
          const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
          const d2 = dx * dx + dy * dy + dz * dz + 55;
          const f = 2200 / d2;
          const invD = 1 / Math.sqrt(d2);
          a.vx += dx * invD * f; a.vy += dy * invD * f; a.vz += dz * invD * f;
          b.vx -= dx * invD * f; b.vy -= dy * invD * f; b.vz -= dz * invD * f;
        }
      }
      for (const e of edges) {
        const dx = e.t.x - e.s.x, dy = e.t.y - e.s.y, dz = e.t.z - e.s.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        const diff = (d - 130) * 0.0042;
        const fx = (dx / d) * diff, fy = (dy / d) * diff, fz = (dz / d) * diff;
        e.s.vx += fx; e.s.vy += fy; e.s.vz += fz;
        e.t.vx -= fx; e.t.vy -= fy; e.t.vz -= fz;
      }
      for (const n of nodes) {
        n.vx *= 0.82; n.vy *= 0.82; n.vz *= 0.82;
        n.x += n.vx; n.y += n.vy; n.z += n.vz;
      }
    }

    function projectPoint(x, y, z, cosY, sinY, cosX, sinX, fov, cx, cy) {
      const x1 = x * cosY - z * sinY;
      const z1 = z * cosY + x * sinY;
      const y2 = y * cosX - z1 * sinX;
      const z2 = z1 * cosX + y * sinX;
      const dist = Math.max(130, 580 + z2);
      const scale = fov / dist;
      return { sx: cx + x1 * scale, sy: cy + y2 * scale, z2, scale };
    }

    function getNeighborhood(id) {
      const set = new Set([id]);
      for (const e of edges) {
        if (e.s.id === id) set.add(e.t.id);
        if (e.t.id === id) set.add(e.s.id);
      }
      return set;
    }

    function draw(now) {
      if (destroyed) return;
      const sec = now * 0.001;
      const dt = now - lastFrameTs;
      lastFrameTs = now;
      if (dt > 44 && physicsOn) {
        lowFpsCount++;
        if (lowFpsCount > 22) physicsOn = false;
      } else {
        lowFpsCount = Math.max(0, lowFpsCount - 1);
      }

      stepPhysics();
      if (flying) {
        rotY += (tRotY - rotY) * 0.12;
        rotX += (tRotX - rotX) * 0.12;
        zoom += (tZoom - zoom) * 0.12;
        if (Math.abs(tRotY - rotY) < 0.005 && Math.abs(tZoom - zoom) < 0.005) flying = false;
      } else if (!dragging && physicsOn) {
        rotY += 0.0018;
      }

      const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX), sinX = Math.sin(rotX);
      const fov = 560 * zoom;
      const cx = size.w / 2;
      const cy = size.h / 2;

      // Deep-space nebula backdrop
      ctx.clearRect(0, 0, size.w, size.h);
      const bg = ctx.createRadialGradient(cx, cy * 0.85, 20, cx, cy, Math.max(size.w, size.h) * 0.72);
      bg.addColorStop(0, "rgba(14, 30, 68, 0.92)");
      bg.addColorStop(0.55, "rgba(6, 13, 32, 0.97)");
      bg.addColorStop(1, "rgba(2, 5, 14, 1)");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size.w, size.h);

      // Subtle concentric celestial meridian rings
      ctx.save();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.06)";
      ctx.lineWidth = 0.9;
      for (const rr of [110, 210, 320]) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rr * zoom, rr * zoom * 0.42, -0.18, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Parallax deep-space stars
      for (const st of bgStars) {
        const p = projectPoint(st.x, st.y, st.z, Math.cos(rotY * 0.35), Math.sin(rotY * 0.35), Math.cos(rotX * 0.35), Math.sin(rotX * 0.35), fov, cx, cy);
        const tw = 0.22 + 0.38 * (0.5 + 0.5 * Math.sin(sec * 1.4 + st.tw));
        ctx.fillStyle = `rgba(186, 230, 253, ${tw.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Project all graph nodes
      for (const n of nodes) {
        const p = projectPoint(n.x, n.y, n.z, cosY, sinY, cosX, sinX, fov, cx, cy);
        n.sx = p.sx; n.sy = p.sy; n.depth = p.z2; n.scale = p.scale;
        const baseR = n.type === "person" ? 10.5 : 4.2 + Math.min(5.2, (n.weight || 2) * 0.72);
        n.sr = Math.max(2.6, baseR * p.scale);
      }

      const focusSet = selectedId ? getNeighborhood(selectedId) : null;

      // Draw curved filament edges + animated neural pulses
      for (const e of edges) {
        if (!nodeVisible(e.s) || !nodeVisible(e.t)) continue;
        const est = EDGE_STYLE[e.kind] || EDGE_STYLE.mention;
        const isPathEdge = pathSet.size >= 2 && pathSet.has(e.s.id) && pathSet.has(e.t.id);
        const isFocusEdge = focusSet && (e.s.id === selectedId || e.t.id === selectedId);
        const dim = (focusSet && !isFocusEdge) && !isPathEdge;

        const mx = (e.s.sx + e.t.sx) * 0.5;
        const my = (e.s.sy + e.t.sy) * 0.5;
        const dx = e.t.sx - e.s.sx, dy = e.t.sy - e.s.sy;
        const len = Math.hypot(dx, dy) || 1;
        const cpx = mx - (dy / len) * e.curve;
        const cpy = my + (dx / len) * e.curve;

        ctx.save();
        ctx.strokeStyle = isPathEdge
          ? "rgba(94, 234, 212, 0.96)"
          : `rgba(${est.rgb}, ${dim ? 0.16 : isFocusEdge ? 0.86 : 0.44})`;
        ctx.lineWidth = isPathEdge ? 2.6 : (isFocusEdge ? est.width * 1.5 : est.width * 1.15);
        if (est.dash.length && !isPathEdge) ctx.setLineDash(est.dash);
        ctx.beginPath();
        ctx.moveTo(e.s.sx, e.s.sy);
        ctx.quadraticCurveTo(cpx, cpy, e.t.sx, e.t.sy);
        ctx.stroke();

        // Animated neural pulse dot gliding along curved filament
        if (!dim && (est.pulse || isFocusEdge || isPathEdge)) {
          const u = (sec * 0.32 + e.phase) % 1;
          const inv = 1 - u;
          const px = inv * inv * e.s.sx + 2 * inv * u * cpx + u * u * e.t.sx;
          const py = inv * inv * e.s.sy + 2 * inv * u * cpy + u * u * e.t.sy;
          ctx.beginPath();
          ctx.arc(px, py, isPathEdge ? 2.8 : 2.0, 0, Math.PI * 2);
          ctx.fillStyle = isPathEdge ? "#5eead4" : `rgba(${est.rgb}, 1)`;
          ctx.fill();
        }
        ctx.restore();
      }

      // Draw nodes back-to-front + collect labels for anti-overlap pass
      const sorted = nodes.filter(nodeVisible).sort((a, b) => b.depth - a.depth);
      const pendingLabels = [];

      for (const n of sorted) {
        const st = NODE_STYLE[n.type] || NODE_STYLE.journal;
        const isSel = selectedId === n.id;
        const isHov = hovered && hovered.id === n.id;
        const isMatch = Boolean(searchQuery && n.label.toLowerCase().includes(searchQuery));
        const isPath = pathSet.has(n.id);
        const isNeighbor = Boolean(focusSet && focusSet.has(n.id));
        const hasFocus = Boolean(focusSet);
        const hasSearch = Boolean(searchQuery);
        const isHighlighted = isSel || isHov || isMatch || isPath || isNeighbor;
        const dim = (hasFocus || hasSearch) && !isHighlighted;
        const depthAlpha = Math.max(0.68, Math.min(1, 0.98 - n.depth / 1100));
        const visAlpha = isHighlighted ? 1.0 : (dim ? 0.46 : depthAlpha);
        const rad = n.sr;

        ctx.save();
        ctx.globalAlpha = visAlpha;

        // Luminous 3-stop starlight scatter glow
        const glowR = rad * (isSel || isHov || isMatch || isPath ? 4.8 : 3.4);
        const glow = ctx.createRadialGradient(n.sx, n.sy, 0, n.sx, n.sy, glowR);
        glow.addColorStop(0, `rgba(${st.rgb}, ${isSel || isHov || isMatch ? 0.72 : 0.48})`);
        glow.addColorStop(0.45, `rgba(${st.rgb}, ${isSel || isHov ? 0.24 : 0.16})`);
        glow.addColorStop(1, `rgba(${st.rgb}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(n.sx, n.sy, glowR, 0, Math.PI * 2);
        ctx.fill();

        // Hub exclusive: fine orbital ring + orbiting companion micro-star
        if (st.shape === "hub") {
          const orbitR = rad + 9;
          ctx.beginPath();
          ctx.arc(n.sx, n.sy, orbitR, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${st.rgb}, 0.52)`;
          ctx.lineWidth = 1.0;
          ctx.stroke();
          const ang = sec * 0.45 + n.phase;
          ctx.beginPath();
          ctx.arc(n.sx + Math.cos(ang) * orbitR, n.sy + Math.sin(ang) * orbitR, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
        }

        // Precision astronomical node core with bright white star center
        if (st.shape === "diamond") {
          drawDiamond(ctx, n.sx, n.sy, rad);
          ctx.fillStyle = `rgba(${st.rgb}, 0.28)`;
          ctx.fill();
          ctx.strokeStyle = st.hex;
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(n.sx, n.sy, Math.max(2.0, rad * 0.38), 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
        } else if (st.shape === "ring" || st.shape === "ring_soft") {
          ctx.beginPath();
          ctx.arc(n.sx, n.sy, rad, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${st.rgb}, 0.24)`;
          ctx.fill();
          if (st.shape === "ring") ctx.setLineDash([2.4, 2.2]);
          ctx.strokeStyle = st.hex;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(n.sx, n.sy, Math.max(1.9, rad * 0.40), 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(n.sx, n.sy, rad, 0, Math.PI * 2);
          ctx.fillStyle = st.hex;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(n.sx, n.sy, Math.max(1.5, rad * (st.shape === "hub" ? 0.48 : 0.36)), 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
        }

        // 12-tick rotating astronomical target reticle on selected / hovered / matched
        if (isSel || isHov || isMatch || isPath) {
          const lr = rad + (isSel ? 9.5 : 7);
          const col = isMatch ? "rgba(250,204,21,0.9)" : isPath ? "rgba(94,234,212,0.9)" : isSel ? "rgba(226,232,240,0.88)" : "rgba(203,213,225,0.58)";
          ctx.beginPath();
          ctx.arc(n.sx, n.sy, lr, 0, Math.PI * 2);
          ctx.strokeStyle = col;
          ctx.lineWidth = 0.9;
          ctx.stroke();
          if (isSel) {
            for (let tk = 0; tk < 12; tk++) {
              const ta = tk * (Math.PI / 6) + sec * 0.18;
              ctx.beginPath();
              ctx.moveTo(n.sx + Math.cos(ta) * (lr - 1.6), n.sy + Math.sin(ta) * (lr - 1.6));
              ctx.lineTo(n.sx + Math.cos(ta) * (lr + 2.6), n.sy + Math.sin(ta) * (lr + 2.6));
              ctx.strokeStyle = "rgba(226, 232, 240, 0.65)";
              ctx.lineWidth = 0.85;
              ctx.stroke();
            }
          }
        }

        const priority = (isSel || isHov || isMatch) ? 100 : isPath ? 85 : (isNeighbor ? 70 : (n.type === "person" ? 65 : (n.type === "topic" ? 45 : 25)));
        if (priority >= 45 || zoom >= 0.95) {
          pendingLabels.push({ n, txt: n.label, x: n.sx, y: n.sy + rad + 15, topY: n.sy - rad - 8, priority, isHi: isSel || isHov || isMatch || isPath, alpha: visAlpha });
        }
        ctx.restore();
      }

      // Priority-sorted anti-overlap label placement
      pendingLabels.sort((a, b) => b.priority - a.priority);
      const placed = [];
      for (const it of pendingLabels) {
        const isHub = it.n.type === "person";
        const fs = isHub ? 12 : (it.isHi ? 11.5 : 10.5);
        ctx.font = `${(isHub || it.isHi) ? "600 " : "400 "}${fs}px "Microsoft YaHei", system-ui, sans-serif`;
        const txt = it.isHi ? it.txt : (it.txt.length > 11 ? it.txt.slice(0, 10) + "…" : it.txt);
        const tw = ctx.measureText(txt).width + 12;
        const th = fs + 7;
        let lx = it.x, ly = it.y;
        const hits = (cx2, cy2) => placed.some((b) => (cx2 - tw / 2) < b.x2 && (cx2 + tw / 2) > b.x1 && (cy2 - th) < b.y2 && (cy2 + 2) > b.y1);
        if (it.priority < 70 && hits(lx, ly)) {
          if (!hits(lx, it.topY)) ly = it.topY;
          else continue;
        }
        placed.push({ x1: lx - tw / 2, x2: lx + tw / 2, y1: ly - th, y2: ly + 2 });

        ctx.save();
        ctx.globalAlpha = it.alpha * (it.isHi || isHub ? 1 : 0.90);
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        if (it.isHi) {
          ctx.fillStyle = "rgba(6, 12, 28, 0.9)";
          ctx.fillRect(lx - tw / 2, ly - th + 1, tw, th);
          ctx.strokeStyle = "rgba(56, 189, 248, 0.48)";
          ctx.lineWidth = 0.85;
          ctx.strokeRect(lx - tw / 2, ly - th + 1, tw, th);
        }
        ctx.fillStyle = it.isHi ? "#ffffff" : (isHub ? "#f1f5f9" : "#dbeafe");
        ctx.fillText(txt, lx, ly - (it.isHi ? 2 : 0));
        ctx.restore();
      }

      rafId = requestAnimationFrame(draw);
    }

    function hitTest(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const sorted = nodes.filter(nodeVisible).sort((a, b) => a.depth - b.depth);
      for (const n of sorted) {
        if (Math.hypot(n.sx - x, n.sy - y) <= Math.max(12, n.sr + 6)) return n;
      }
      return null;
    }

    const onDown = (e) => { dragging = true; flying = false; lastX = e.clientX; lastY = e.clientY; dragDist = 0; };
    const onMove = (e) => {
      if (dragging) {
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        dragDist += Math.abs(dx) + Math.abs(dy);
        rotY += dx * 0.0065;
        rotX = Math.max(-1.4, Math.min(1.4, rotX + dy * 0.0065));
        lastX = e.clientX; lastY = e.clientY;
      } else {
        hovered = hitTest(e.clientX, e.clientY);
        canvas.style.cursor = hovered ? "pointer" : "grab";
      }
    };
    const onUp = (e) => {
      if (!dragging) return;
      dragging = false;
      if (dragDist < 6) {
        const hit = hitTest(e.clientX, e.clientY);
        selectedId = hit ? hit.id : null;
        if (hit) {
          tRotY = rotY + 0.14;
          tRotX = rotX * 0.85;
          tZoom = Math.min(1.45, Math.max(1.05, zoom));
          flying = true;
        }
        if (typeof opts.onSelectNode === "function") opts.onSelectNode(hit || null);
      }
    };
    const onWheel = (e) => {
      e.preventDefault();
      flying = false;
      zoom = Math.max(0.45, Math.min(2.5, zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
    };

    canvas.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    rafId = requestAnimationFrame(draw);

    const api = {
      setFilter(f) { filterMode = f || "all"; },
      setSearch(q) { searchQuery = String(q || "").trim().toLowerCase(); },
      setPathHighlight(ids) { pathSet = new Set(ids || []); },
      togglePhysics() { physicsOn = !physicsOn; if (physicsOn) simTicks = 0; return physicsOn; },
      resetCamera() { tRotY = 0.48; tRotX = 0.24; tZoom = 1.04; flying = true; selectedId = null; searchQuery = ""; pathSet = new Set(); },
      selectNode(id) { selectedId = id || null; },
      destroy() {
        destroyed = true;
        cancelAnimationFrame(rafId);
        window.removeEventListener("resize", onResize);
        canvas.removeEventListener("mousedown", onDown);
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        canvas.removeEventListener("wheel", onWheel);
      },
    };
    activeInstance = api;
    return api;
  }

  window.CognitaGraph = { mount, unmount };
})();
