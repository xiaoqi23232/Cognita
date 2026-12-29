/* ==========================================================================
   G-01 Starlight / Persona Arcana Native Plugin Hub (public/tavern-plugins.js — v62)
   - Original Modules: 哈基米助手 | 星绘工坊 (StarCanvas) | 星忆档案 (Arcana Vault) | 星轨控台 (Rail Ops)
   - 100% Original Procedural Web Audio Synthesizer (Zero third-party copyrighted audio!)
   - Runtime Exports: playCompletionSound, checkBlacklistHit, autoIllustrateFloor, Dialogue Deck Modal
   ========================================================================== */
(() => {
  const P = {
    regexCollapsed: true,
    regexScope: "all", // all | global | char
    regexSearch: "",
    activePluginTab: "hakimi-assistant",
    backups: [],
    backupsLoaded: false,
    paintBusy: false,
    fmOpen: false,
    fmFilter: "all", // all | ai | user | hidden
    fmDesc: true,
    fmPage: 1,
    fmEditIdx: -1,
    audioCtx: null,
  };

  function app() { return window.TavernApp || {}; }
  function esc(s) { return app().esc ? app().esc(s) : String(s ?? ""); }

  /* ---------------- 1. Original Procedural Web Audio Synthesizer ---------------- */

  const SYNTH_PRESETS = {
    "synth:star-chime": {
      label: "✦ 星辉清铃（原创合成）",
      notes: [
        { f: 880, t: 0.00, d: 0.22, w: "sine", g: 0.28 },
        { f: 1174.66, t: 0.07, d: 0.26, w: "triangle", g: 0.24 },
        { f: 1760, t: 0.14, d: 0.36, w: "sine", g: 0.20 },
      ],
    },
    "synth:crystal-ping": {
      label: "◈ 晶格跃迁（原创合成）",
      notes: [
        { f: 1046.5, t: 0.00, d: 0.16, w: "sine", g: 0.26 },
        { f: 1567.98, t: 0.06, d: 0.30, w: "sine", g: 0.26 },
        { f: 2093, t: 0.12, d: 0.28, w: "triangle", g: 0.14 },
      ],
    },
    "synth:velvet-chord": {
      label: "❖ 天鹅绒和弦（原创合成）",
      notes: [
        { f: 523.25, t: 0.00, d: 0.42, w: "triangle", g: 0.20 },
        { f: 659.25, t: 0.03, d: 0.42, w: "sine", g: 0.20 },
        { f: 783.99, t: 0.06, d: 0.44, w: "sine", g: 0.18 },
        { f: 987.77, t: 0.09, d: 0.48, w: "sine", g: 0.16 },
      ],
    },
    "synth:pulse-echo": {
      label: "⚡ 脉冲回响（原创合成）",
      notes: [
        { f: 659.25, t: 0.00, d: 0.14, w: "sine", g: 0.28 },
        { f: 987.77, t: 0.10, d: 0.22, w: "sine", g: 0.22 },
        { f: 1318.51, t: 0.20, d: 0.28, w: "triangle", g: 0.14 },
      ],
    },
    "synth:night-dew": {
      label: "💧 夜露轻滴（原创合成）",
      notes: [
        { f: 740, t: 0.00, d: 0.18, w: "sine", g: 0.24 },
        { f: 1108.73, t: 0.08, d: 0.32, w: "sine", g: 0.22 },
      ],
    },
    "synth:prism-pluck": {
      label: "🎵 棱镜拨弦（原创合成）",
      notes: [
        { f: 587.33, t: 0.00, d: 0.18, w: "triangle", g: 0.26 },
        { f: 880, t: 0.05, d: 0.20, w: "triangle", g: 0.22 },
        { f: 1174.66, t: 0.10, d: 0.26, w: "sine", g: 0.20 },
        { f: 1479.98, t: 0.15, d: 0.32, w: "sine", g: 0.16 },
      ],
    },
  };

  function playSynthChime(presetId, volume = 0.7) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!P.audioCtx) P.audioCtx = new AC();
      const ctx = P.audioCtx;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const spec = SYNTH_PRESETS[presetId] || SYNTH_PRESETS["synth:star-chime"];
      const masterVol = Math.max(0, Math.min(1, Number(volume ?? 0.7)));
      const now = ctx.currentTime + 0.01;
      for (const n of spec.notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = n.w || "sine";
        osc.frequency.setValueAtTime(n.f, now + n.t);
        const peak = Math.max(0.0001, (n.g || 0.22) * masterVol);
        gain.gain.setValueAtTime(0.0001, now + n.t);
        gain.gain.exponentialRampToValueAtTime(peak, now + n.t + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.t);
        osc.stop(now + n.t + n.d + 0.02);
      }
    } catch {}
  }

  function playCompletionSound(toolboxCfg = {}) {
    if (!toolboxCfg.soundEnabled) return;
    const vol = Math.max(0, Math.min(1, Number(toolboxCfg.soundVolume ?? 0.7)));
    if (toolboxCfg.soundSource === "url" && toolboxCfg.soundUrl) {
      try {
        const audio = new Audio(toolboxCfg.soundUrl);
        audio.volume = vol;
        audio.play().catch(() => {});
      } catch {}
      return;
    }
    const file = String(toolboxCfg.soundFile || "synth:star-chime");
    if (file.startsWith("synth:")) {
      playSynthChime(file, vol);
      return;
    }
    try {
      const audio = new Audio(`/static/audio/tavern/${encodeURIComponent(file)}`);
      audio.volume = vol;
      audio.play().catch(() => playSynthChime("synth:star-chime", vol));
    } catch {
      playSynthChime("synth:star-chime", vol);
    }
  }

  /* ---------------- 2. Circuit-Breaker Text Retry Matcher ---------------- */

  function checkBlacklistHit(text, toolboxCfg = {}) {
    if (!toolboxCfg.retryOnBlacklist) return null;
    const raw = String(toolboxCfg.blacklistRules || "");
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const body = String(text || "");
    const bodyLower = body.toLowerCase();
    for (const ln of lines) {
      const m = ln.match(/^\/(.+)\/([gimsuy]*)$/);
      if (m) {
        try {
          const re = new RegExp(m[1], m[2]);
          if (re.test(body)) return ln;
        } catch {
          if (bodyLower.includes(ln.toLowerCase())) return ln;
        }
      } else if (bodyLower.includes(ln.toLowerCase())) {
        return ln;
      }
    }
    return null;
  }

  /* ---------------- 3. StarCanvas Storyboard Auto-Illustrate ---------------- */

  async function autoIllustrateFloor(msgIdx, S) {
    if (P.paintBusy) return;
    const msg = S.chatMessages?.[msgIdx];
    if (!msg || !msg.mes) {
      app().showToast?.("当前楼层没有可用于分镜配图的文本", "err");
      return;
    }
    const cfg = S.state?.painter || {};
    const model = app().getActiveModel?.();
    if (!model) {
      app().showToast?.("请先选择文本模型用于生成分镜提示词", "err");
      return;
    }
    P.paintBusy = true;
    app().rerender?.();
    try {
      const charKey = S.charDoc?.name || "default";
      const anchors = [...(cfg.globalAnchors || []), ...(cfg.chatAnchors?.[charKey] || [])];
      const anchorNames = anchors.map((a) => `@${a.name}`).join(", ");
      const r = await fetch("/api/tavern/chat/completions", {
        method: "POST",
        headers: app().getApiHeaders?.() || { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: S.state?.connection?.apiKey || "",
          payload: {
            model,
            stream: false,
            temperature: 0.4,
            messages: [
              {
                role: "system",
                content: `你是星绘工坊（StarCanvas）分镜美术导演。请将剧情片段提炼为一张高质感二次元插画的英文生图指令，仅返回合法 JSON（禁止代码块包裹）：
{"worthDrawing":true,"prompt":"英文构图、光影、情绪、镜头语言与场景细节；涉及已建档角色时请保留 ${anchorNames || "@角色名"} 标记","negative":"lowres, blurry, bad anatomy, extra fingers, watermark, text","aspect":"portrait或landscape或auto"}`,
              },
              { role: "user", content: msg.mes.slice(0, 1800) },
            ],
          },
        }),
      });
      if (!r.ok) throw new Error(`分镜解析失败 HTTP ${r.status}`);
      const j = await r.json();
      const raw = (j.choices?.[0]?.message?.content || "").trim();
      const jm = raw.match(/\{[\s\S]*\}/);
      if (!jm) throw new Error("未能解析分镜 JSON");
      const plan = JSON.parse(jm[0]);
      const finalPrompt = window.TavernEngine?.applyAppearanceAnchors(plan.prompt || "", anchors) || plan.prompt || "";
      const aspect = cfg.aspectMode && cfg.aspectMode !== "auto" ? cfg.aspectMode : (plan.aspect || "auto");

      const genRes = await app().api("/api/tavern/image/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: finalPrompt, negative: plan.negative || "", aspect }),
      });

      msg.extra = msg.extra || {};
      msg.extra.images = Array.isArray(msg.extra.images) ? msg.extra.images : [];
      msg.extra.images.push({
        url: genRes.url,
        prompt: finalPrompt,
        negative: genRes.negative || "",
        size: genRes.size || "",
        createdAt: Date.now(),
      });
      await app().saveCurrentChat?.();
      app().showToast?.(`✦ 星绘工坊已完成 L${msgIdx + 1} 分镜出图`, "ok");
    } catch (e) {
      app().showToast?.("星绘工坊出图失败：" + e.message, "err");
    } finally {
      P.paintBusy = false;
      app().rerender?.();
    }
  }

  /* ---------------- 4. Rail Ops · Dialogue Deck Modal ---------------- */

  function openFloorManagerModal() {
    P.fmOpen = true;
    P.fmPage = 1;
    app().rerender?.();
  }

  function renderFloorManagerModal(S) {
    if (!P.fmOpen) return "";
    const all = (S.chatMessages || []).map((m, idx) => ({ m, idx }));
    let list = all.filter(({ m }) => {
      if (P.fmFilter === "ai") return !m.is_user && !m.is_system;
      if (P.fmFilter === "user") return !!m.is_user;
      if (P.fmFilter === "hidden") return !!m.is_hidden;
      return true;
    });
    if (P.fmDesc) list = list.slice().reverse();
    const pageSize = 20;
    const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
    P.fmPage = Math.min(P.fmPage, totalPages);
    const pageItems = list.slice((P.fmPage - 1) * pageSize, P.fmPage * pageSize);

    return `
      <div class="tv-modal-mask" id="tvFmMask">
        <div class="tv-modal-box" style="width:min(960px,92vw);max-height:84vh;display:flex;flex-direction:column">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
            <strong>❖ 星轨控台 · 对话楼层检视台 (总计 ${all.length} 楼 · 命中 ${list.length} 楼)</strong>
            <button class="btn" id="tvFmClose">关闭 ✕</button>
          </div>
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
            <div class="tv-bar-wrap">
              <button class="btn ${P.fmFilter === "all" ? "pri" : ""}" data-fm-filter="all">全部</button>
              <button class="btn ${P.fmFilter === "ai" ? "pri" : ""}" data-fm-filter="ai">角色发言</button>
              <button class="btn ${P.fmFilter === "user" ? "pri" : ""}" data-fm-filter="user">我的发言</button>
              <button class="btn ${P.fmFilter === "hidden" ? "pri" : ""}" data-fm-filter="hidden">已屏蔽上下文</button>
              <button class="btn" id="tvFmSort">${P.fmDesc ? "⬇ 倒序浏览" : "⬆ 正序浏览"}</button>
            </div>
            <div class="tv-bar-wrap">
              <button class="btn" id="tvFmPrev" ${P.fmPage <= 1 ? "disabled" : ""}>上一页</button>
              <span class="tv-tag">${P.fmPage} / ${totalPages}</span>
              <button class="btn" id="tvFmNext" ${P.fmPage >= totalPages ? "disabled" : ""}>下一页</button>
            </div>
          </div>
          <div style="flex:1;overflow-y:auto;display:grid;gap:8px">
            ${pageItems.map(({ m, idx }) => `
              <div class="tv-ledger-item" style="opacity:${m.is_hidden ? 0.55 : 1}">
                <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:4px">
                  <div class="tv-bar-wrap">
                    <span class="tv-tag">L${idx + 1}</span>
                    <strong>${esc(m.name || (m.is_user ? "User" : "AI"))}</strong>
                    ${m.is_hidden ? `<span class="tv-tag" style="color:#fda4af">已屏蔽（不进上下文）</span>` : ""}
                    <span class="muted" style="font-size:11px">${(m.mes || "").length} 字</span>
                  </div>
                  <div class="tv-bar-wrap">
                    <button class="btn" style="padding:2px 8px" data-fm-hide="${idx}">${m.is_hidden ? "恢复上下文" : "屏蔽楼层"}</button>
                    <button class="btn" style="padding:2px 8px" data-fm-edit="${idx}">编辑</button>
                    <button class="btn" style="padding:2px 8px;color:#fda4af" data-fm-del="${idx}">删除</button>
                  </div>
                </div>
                ${P.fmEditIdx === idx ? `
                  <div style="margin-top:6px">
                    <textarea id="tvFmEditTa" class="tv-textarea" style="min-height:110px">${esc(m.mes || "")}</textarea>
                    <div class="tv-bar-wrap" style="justify-content:flex-end;margin-top:6px">
                      <button class="btn" id="tvFmEditCancel">取消</button>
                      <button class="btn pri" id="tvFmEditSave" data-idx="${idx}">保存楼层</button>
                    </div>
                  </div>
                ` : `<div class="muted" style="font-size:12px;white-space:pre-wrap;max-height:74px;overflow:hidden">${esc((m.mes || "").slice(0, 260))}</div>`}
              </div>`).join("") || `<div class="muted" style="padding:24px;text-align:center">暂无匹配楼层</div>`}
          </div>
        </div>
      </div>
    `;
  }

  function bindFloorManagerEvents(root, S) {
    if (!P.fmOpen) return;
    root.querySelector("#tvFmClose")?.addEventListener("click", () => { P.fmOpen = false; app().rerender?.(); });
    root.querySelector("#tvFmMask")?.addEventListener("click", (e) => { if (e.target.id === "tvFmMask") { P.fmOpen = false; app().rerender?.(); } });
    root.querySelectorAll("[data-fm-filter]").forEach((b) => { b.onclick = () => { P.fmFilter = b.dataset.fmFilter; P.fmPage = 1; app().rerender?.(); }; });
    root.querySelector("#tvFmSort")?.addEventListener("click", () => { P.fmDesc = !P.fmDesc; app().rerender?.(); });
    root.querySelector("#tvFmPrev")?.addEventListener("click", () => { P.fmPage = Math.max(1, P.fmPage - 1); app().rerender?.(); });
    root.querySelector("#tvFmNext")?.addEventListener("click", () => { P.fmPage++; app().rerender?.(); });
    root.querySelectorAll("[data-fm-hide]").forEach((b) => {
      b.onclick = async () => {
        const idx = Number(b.dataset.fmHide);
        const m = S.chatMessages[idx];
        if (!m) return;
        m.is_hidden = !m.is_hidden;
        await app().saveCurrentChat?.();
        app().rerender?.();
      };
    });
    root.querySelectorAll("[data-fm-edit]").forEach((b) => {
      b.onclick = () => {
        const idx = Number(b.dataset.fmEdit);
        P.fmEditIdx = P.fmEditIdx === idx ? -1 : idx;
        app().rerender?.();
      };
    });
    root.querySelector("#tvFmEditCancel")?.addEventListener("click", () => { P.fmEditIdx = -1; app().rerender?.(); });
    root.querySelector("#tvFmEditSave")?.addEventListener("click", async (e) => {
      const idx = Number(e.target.dataset.idx);
      const ta = root.querySelector("#tvFmEditTa");
      if (S.chatMessages[idx] && ta) {
        S.chatMessages[idx].mes = ta.value;
        await app().saveCurrentChat?.();
      }
      P.fmEditIdx = -1;
      app().rerender?.();
    });
    root.querySelectorAll("[data-fm-del]").forEach((b) => {
      b.onclick = async () => {
        const idx = Number(b.dataset.fmDel);
        S.chatMessages.splice(idx, 1);
        await app().saveCurrentChat?.();
        app().rerender?.();
      };
    });
  }

  /* ---------------- 5. Main Plugins Hub View (tavern_plugins) ---------------- */

  const MODULE_META = {
    "hakimi-assistant": { code: "MOD // 01", accent: "#38bdf8" },
    "hakimi-painter":   { code: "MOD // 02", accent: "#f472b6" },
    "hakimi-chronicle": { code: "MOD // 03", accent: "#a78bfa" },
    "hakimi-toolbox":   { code: "MOD // 04", accent: "#34d399" },
  };

  function renderView(S) {
    const plugins = S.state?.plugins || [];
    const globalRegex = S.state?.regexScripts || [];
    const charRegex = S.charDoc?.regex_scripts || [];
    const allRegex = [
      ...globalRegex.map((r, i) => ({ ...r, _scope: "global", _idx: i })),
      ...charRegex.map((r, i) => ({ ...r, _scope: "char", _idx: i })),
    ];
    const enabledRegexCount = allRegex.filter((r) => !r.disabled).length;
    const q = P.regexSearch.trim().toLowerCase();
    const shownRegex = allRegex.filter((r) => {
      if (P.regexScope !== "all" && r._scope !== P.regexScope) return false;
      if (!q) return true;
      return (r.scriptName || "").toLowerCase().includes(q) || (r.findRegex || "").toLowerCase().includes(q);
    });

    const enabledPlugins = plugins.filter((p) => p.enabled !== false);
    if (enabledPlugins.length && !enabledPlugins.some((p) => p.id === P.activePluginTab)) {
      P.activePluginTab = enabledPlugins[0].id;
    }

    return `
      <div class="tv-plugins-wrap">
        <!-- 1. Top: Starlight Native Module Matrix -->
        <div class="card" style="margin-bottom:10px">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
            <strong>✦ 星轨原生模块矩阵 · ARCANA MODULES</strong>
            <span class="muted" style="font-size:12px">完全原创自研模块，启用后自动挂载至下方工作台</span>
          </div>
          <div class="arc-hub-grid">
            ${plugins.map((pl) => {
              const meta = MODULE_META[pl.id] || { code: "MOD", accent: "#38bdf8" };
              const active = P.activePluginTab === pl.id && pl.enabled;
              return `
              <div class="arc-module-card ${pl.enabled ? "is-on" : ""} ${active ? "is-focused" : ""}" style="--arc-accent:${meta.accent}">
                <div class="arc-mod-top">
                  <span class="arc-mod-code">${meta.code}</span>
                  <label class="tv-chk" style="font-size:11.5px"><input type="checkbox" data-tp-toggle="${esc(pl.id)}" ${pl.enabled ? "checked" : ""} /> ${pl.enabled ? "在线" : "休眠"}</label>
                </div>
                <div class="arc-mod-title">${esc(pl.icon || "✦")} ${esc(pl.name)}</div>
                <div class="arc-mod-desc">${esc(pl.desc || "")}</div>
              </div>`;
            }).join("")}
          </div>
        </div>

        <!-- 2. Middle: Collapsible Regex Engine -->
        <div class="card tv-accordion-card" style="margin-bottom:10px">
          <div class="tv-accordion-head" id="tpRegexHead" role="button" tabindex="0">
            <div class="tv-bar-wrap">
              <span class="tv-acc-arrow">${P.regexCollapsed ? "▶" : "▼"}</span>
              <strong>📐 正则脚本引擎</strong>
              <span class="tv-tag">全局 ${globalRegex.length}</span>
              <span class="tv-tag">角色自带 ${charRegex.length}</span>
              <span class="tv-tag" style="color:#38bdf8">运行中 ${enabledRegexCount}</span>
            </div>
            <span class="muted" style="font-size:12px">${P.regexCollapsed ? "点击展开" : "点击折叠"}</span>
          </div>

          ${P.regexCollapsed ? "" : `
            <div class="tv-accordion-body">
              <div class="tv-bar-wrap" style="justify-content:space-between;margin:8px 0">
                <div class="tv-bar-wrap">
                  <button class="btn ${P.regexScope === "all" ? "pri" : ""}" data-tp-rscope="all">全部 (${allRegex.length})</button>
                  <button class="btn ${P.regexScope === "global" ? "pri" : ""}" data-tp-rscope="global">全局 (${globalRegex.length})</button>
                  <button class="btn ${P.regexScope === "char" ? "pri" : ""}" data-tp-rscope="char">当前角色 (${charRegex.length})</button>
                  <input id="tpRegexSearch" class="tv-input" style="width:190px" value="${esc(P.regexSearch)}" placeholder="筛选正则…" />
                </div>
                <button class="btn pri" id="tpAddRegex">+ 新建全局正则</button>
              </div>
              <div style="max-height:300px;overflow-y:auto;display:grid;gap:6px">
                ${shownRegex.slice(0, 120).map((sc) => `
                  <div class="tv-ledger-item tv-bar-wrap" style="justify-content:space-between">
                    <div style="min-width:0;flex:1">
                      <div class="tv-bar-wrap">
                        <span class="tv-tag">${sc._scope === "char" ? "角色" : "全局"}</span>
                        <strong>${esc(sc.scriptName || "未命名正则")}</strong>
                      </div>
                      <div class="muted" style="font-size:11px;font-family:monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(sc.findRegex || "")} → ${esc((sc.replaceString || "").slice(0, 80))}</div>
                    </div>
                    <div class="tv-bar-wrap">
                      <label class="tv-chk"><input type="checkbox" data-tp-rtog="${sc._scope}:${sc._idx}" ${sc.disabled ? "" : "checked"} /> 启用</label>
                      ${sc._scope === "global" ? `<button class="btn" style="padding:2px 8px;color:#fda4af" data-tp-rdel="${sc._idx}">删</button>` : ""}
                    </div>
                  </div>`).join("") || `<div class="muted" style="padding:12px;text-align:center">无匹配正则脚本</div>`}
              </div>
            </div>`}
        </div>

        <!-- 3. Bottom: Mounted Module Deck -->
        <div class="card" id="tpPluginPages">
          <div class="arc-tab-bar" style="margin-bottom:14px">
            ${enabledPlugins.map((pl) => `
              <button class="arc-tab-btn ${P.activePluginTab === pl.id ? "is-active" : ""}" data-tp-ptab="${esc(pl.id)}">
                <span>${esc(pl.icon || "✦")}</span>
                <span>${esc(pl.name)}</span>
              </button>
            `).join("")}
          </div>
          ${P.activePluginTab === "hakimi-assistant" ? renderAssistantPanel(S) : ""}
          ${P.activePluginTab === "hakimi-painter" ? renderStarCanvasPanel(S) : ""}
          ${P.activePluginTab === "hakimi-chronicle" ? renderArcanaVaultSummary(S) : ""}
          ${P.activePluginTab === "hakimi-toolbox" ? renderRailOpsPanel(S) : ""}
        </div>
      </div>
    `;
  }

  /* ---- Module 1: 哈基米助手 (Preserved Name & Runtime) ---- */
  function renderAssistantPanel(S) {
    const a = S.state?.assistant || {};
    const vars = window.TavernEngine?.getVars() || {};
    const varEntries = Object.entries(vars);
    const charHelpers = S.charDoc?.helper_scripts;
    return `
      <div class="tv-split-2">
        <div class="arc-panel-box">
          <div class="arc-box-title">🐱 哈基米助手 · 运行时开关</div>
          <div style="display:grid;gap:8px;margin-top:8px">
            <label class="tv-chk"><input type="checkbox" id="tpAsstEn" ${a.enabled !== false ? "checked" : ""} /> 启用哈基米助手运行引擎</label>
            <label class="tv-chk"><input type="checkbox" id="tpAsstIframe" ${a.renderHtmlIframe !== false ? "checked" : ""} /> 渲染角色 HTML/CSS/JS 前端状态栏（沙箱 iframe）</label>
            <label class="tv-chk"><input type="checkbox" id="tpAsstSlash" ${a.slashCommands !== false ? "checked" : ""} /> 启用 Slash 命令（/echo, /setvar, /roll, /sys 等）</label>
            <label class="tv-chk"><input type="checkbox" id="tpAsstMacro" ${a.macros !== false ? "checked" : ""} /> 启用动态宏替换（{{char}}, {{user}}, {{time}}, {{getvar}}）</label>
            <label class="tv-chk"><input type="checkbox" id="tpAsstThink" ${a.thinkFold !== false ? "checked" : ""} /> 自动折叠 &lt;think&gt; 思考过程</label>
            <button class="btn pri" id="tpSaveAsst" style="width:fit-content;margin-top:4px">保存哈基米助手配置</button>
          </div>
          ${charHelpers ? `<div style="margin-top:12px"><span class="tv-tag" style="color:#38bdf8">当前角色自带助手脚本已识别</span><pre class="tv-pre-box" style="max-height:110px;margin-top:4px">${esc(JSON.stringify(charHelpers, null, 2).slice(0, 800))}</pre></div>` : ""}
        </div>
        <div class="arc-panel-box">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
            <div class="arc-box-title">📦 实时变量监视器 (${varEntries.length})</div>
            <button class="btn" id="tpClearVars" style="color:#fda4af">清空全部</button>
          </div>
          <div class="tv-bar-wrap" style="margin-bottom:8px">
            <input id="tpVarKey" class="tv-input" style="width:120px" placeholder="变量名" />
            <input id="tpVarVal" class="tv-input" style="flex:1" placeholder="变量值" />
            <button class="btn pri" id="tpSetVar">写入</button>
          </div>
          <div style="display:grid;gap:6px;max-height:220px;overflow-y:auto">
            ${varEntries.map(([k, v]) => `
              <div class="tv-ledger-item tv-bar-wrap" style="justify-content:space-between">
                <span><strong>${esc(k)}</strong> = <code>${esc(v)}</code></span>
                <button class="btn" style="padding:2px 8px;color:#fda4af" data-tp-delvar="${esc(k)}">删</button>
              </div>`).join("") || `<div class="muted">暂无变量，可在聊天输入 <code>/setvar 好感 80</code> 或在此手动写入。</div>`}
          </div>
        </div>
      </div>
    `;
  }

  /* ---- Module 2: 星绘工坊 · StarCanvas (100% Original Layout) ---- */
  function renderStarCanvasPanel(S) {
    const cfg = S.state?.painter || {};
    const chan = cfg.channel || "openai";
    const asp = cfg.aspectMode || "auto";
    const charKey = S.charDoc?.name || "default";
    const chatAnchors = cfg.chatAnchors?.[charKey] || [];
    const globalAnchors = cfg.globalAnchors || [];
    const allAnchors = [...globalAnchors.map((a, i) => ({ ...a, _g: true, _i: i })), ...chatAnchors.map((a, i) => ({ ...a, _g: false, _i: i }))];

    return `
      <div style="display:grid;gap:12px">
        <div class="arc-director-strip">
          <div class="tv-bar-wrap">
            <strong style="font-size:14px">✦ 星绘工坊 · StarCanvas 导演台</strong>
            <label class="tv-chk" style="margin-left:8px"><input type="checkbox" id="tpPaintAuto" ${cfg.autoIllustrate ? "checked" : ""} /> 回复后自动分镜配图</label>
          </div>
          <div class="arc-pill-group">
            <span class="muted" style="font-size:11.5px">画幅策略：</span>
            <button class="btn sm ${asp === "auto" ? "pri" : ""}" data-tp-aspect="auto">自动构图</button>
            <button class="btn sm ${asp === "portrait" ? "pri" : ""}" data-tp-aspect="portrait">竖版立绘</button>
            <button class="btn sm ${asp === "landscape" ? "pri" : ""}" data-tp-aspect="landscape">横版剧照</button>
          </div>
        </div>

        <div class="tv-split-2">
          <div class="arc-panel-box">
            <div class="arc-box-title">🎞 渲染通道路由</div>
            <div class="arc-pill-group" style="margin:8px 0 10px">
              <button class="btn sm ${chan === "openai" ? "pri" : ""}" data-tp-chan="openai">中转 / OpenAI 生图</button>
              <button class="btn sm ${chan === "comfyui" ? "pri" : ""}" data-tp-chan="comfyui">ComfyUI 节点引擎</button>
              <button class="btn sm ${chan === "novelai" ? "pri" : ""}" data-tp-chan="novelai">NovelAI 通道</button>
            </div>
            <div style="display:grid;gap:8px">
              ${chan === "comfyui" ? `
                <label class="tv-field"><span>ComfyUI 服务地址</span><input id="tpComfyUrl" class="tv-input" value="${esc(cfg.comfyUrl || "http://127.0.0.1:8188")}" placeholder="http://127.0.0.1:8188" /></label>
                <div class="tv-grid-2">
                  <label class="tv-field"><span>调度模式</span>
                    <select id="tpComfyMode" class="tv-input">
                      <option value="simple" ${cfg.comfyMode !== "workflow" ? "selected" : ""}>标准参数</option>
                      <option value="workflow" ${cfg.comfyMode === "workflow" ? "selected" : ""}>自定义 API 工作流</option>
                    </select>
                  </label>
                  <label class="tv-field"><span>底模 Checkpoint</span><input id="tpComfyCkpt" class="tv-input" value="${esc(cfg.comfyCheckpoint || "")}" placeholder="model.safetensors" /></label>
                </div>
                <label class="tv-field"><span>工作流模板 JSON（支持 {{prompt}} {{negative}} {{width}} {{height}}）</span>
                  <textarea id="tpComfyWf" class="tv-textarea" style="min-height:66px">${esc(cfg.comfyWorkflows?.[0]?.json || "")}</textarea>
                </label>
              ` : chan === "novelai" ? `
                <label class="tv-field"><span>NovelAI 接口地址</span><input id="tpNaiUrl" class="tv-input" value="${esc(cfg.naiEndpoints?.[0]?.url || "https://image.novelai.net/ai/generate-image")}" /></label>
                <label class="tv-field"><span>API Token</span><input id="tpNaiKey" class="tv-input" type="password" value="${esc(cfg.naiEndpoints?.[0]?.key || "")}" placeholder="pst-..." /></label>
                <label class="tv-field"><span>画风前缀词</span><input id="tpNaiArtist" class="tv-input" value="${esc(cfg.naiPresets?.[0]?.artistTags || "")}" placeholder="masterpiece, anime style" /></label>
              ` : `
                <label class="tv-field"><span>生图接口 Base URL</span><input id="tpOaiUrl" class="tv-input" value="${esc(cfg.openaiBaseUrl || "http://127.0.0.1:8787/v1")}" /></label>
                <div class="tv-grid-2">
                  <label class="tv-field"><span>生图模型</span><input id="tpOaiModel" class="tv-input" value="${esc(cfg.openaiModel || "gemini-nano-banana-3")}" /></label>
                  <label class="tv-field"><span>密钥（本机可留空）</span><input id="tpOaiKey" class="tv-input" type="password" value="${esc(cfg.openaiApiKey || "")}" /></label>
                </div>
              `}
              <div class="tv-bar-wrap" style="margin-top:4px">
                <button class="btn pri" id="tpSavePainter">💾 保存星绘工坊</button>
                <button class="btn" id="tpTestPaint" ${P.paintBusy ? "disabled" : ""}>${P.paintBusy ? "渲染中…" : "🧪 试绘样张"}</button>
              </div>
            </div>
          </div>

          <div class="arc-panel-box">
            <div class="arc-box-title">🪪 角色形象锁定卡（Persona Lock · @标记替换）</div>
            <div class="tv-bar-wrap" style="margin:8px 0">
              <input id="tpAncName" class="tv-input" style="width:110px" placeholder="角色代号" />
              <input id="tpAncTags" class="tv-input" style="flex:1" placeholder="固定英文外貌词条（发色/瞳色/服饰）" />
              <button class="btn pri" id="tpAddAnc">+ 锁定</button>
            </div>
            <div style="display:grid;gap:6px;max-height:220px;overflow-y:auto">
              ${allAnchors.map((a) => `
                <div class="tv-ledger-item tv-bar-wrap" style="justify-content:space-between">
                  <div style="min-width:0;flex:1">
                    <span class="tv-tag" style="color:${a._g ? "#38bdf8" : "#f472b6"}">${a._g ? "全域锁定" : "本角专属"}</span>
                    <strong>@${esc(a.name)}</strong>
                    <div class="muted" style="font-size:11px;margin-top:2px">${esc(a.tags)}</div>
                  </div>
                  <div class="tv-bar-wrap">
                    ${!a._g ? `<button class="btn" style="padding:2px 6px" data-tp-anc-promote="${a._i}">升格全域</button>` : ""}
                    <button class="btn" style="padding:2px 6px;color:#fda4af" data-tp-anc-del="${a._g ? "g" : "c"}:${a._i}">删</button>
                  </div>
                </div>`).join("") || `<div class="muted" style="font-size:12px">建档后，分镜提示词里的 <code>@角色名</code> 将自动展开为固定外貌词条，避免画风漂移。</div>`}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /* ---- Module 3: 星忆档案 · Arcana Vault Quick Deck ---- */
  function renderArcanaVaultSummary(S) {
    const cfg = S.state?.chronicle || {};
    const mem = S.memoryDoc || { summaries: [], npcs: [], items: [], plans: [], vectors: [] };
    return `
      <div class="arc-panel-box">
        <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:12px">
          <div>
            <div class="arc-box-title">◈ 星忆档案 · Arcana Vault 记忆中枢</div>
            <div class="muted" style="font-size:12px;margin-top:3px">原创五维结构：时间轴与卷宗 · 人物与羁绊 · 四象限世界账簿 · 向量检索 · 模型路由</div>
          </div>
          <button class="btn pri" id="tpGotoMemory">进入「星忆档案」完整工作台 →</button>
        </div>
        <div class="tv-grid-4" style="margin-bottom:12px">
          <div class="tv-ledger-item"><div class="muted" style="font-size:11px">时间轴卷宗</div><strong style="font-size:18px;color:#38bdf8">${mem.summaries?.length || 0}</strong></div>
          <div class="tv-ledger-item"><div class="muted" style="font-size:11px">羁绊人物</div><strong style="font-size:18px;color:#f472b6">${mem.npcs?.length || 0}</strong></div>
          <div class="tv-ledger-item"><div class="muted" style="font-size:11px">物品与悬念</div><strong style="font-size:18px;color:#a78bfa">${(mem.items?.length || 0) + (mem.plans?.length || 0)}</strong></div>
          <div class="tv-ledger-item"><div class="muted" style="font-size:11px">向量索引数</div><strong style="font-size:18px;color:#34d399">${mem.vectors?.length || 0}</strong></div>
        </div>
        <div class="tv-bar-wrap" style="justify-content:space-between">
          <div class="tv-bar-wrap" style="gap:14px">
            <label class="tv-chk"><input type="checkbox" id="tpChrAuto" ${cfg.autoSummaryEnabled !== false ? "checked" : ""} /> 聊天自动归档提炼</label>
            <label class="tv-chk"><input type="checkbox" id="tpChrVec" ${cfg.vector?.enabled ? "checked" : ""} /> 开启向量记忆召回</label>
            <label class="tv-chk"><input type="checkbox" id="tpChrOnly" ${cfg.summaryOnlyMode ? "checked" : ""} /> 仅注入摘要精简模式</label>
          </div>
          <button class="btn pri" id="tpSaveChr">💾 保存档案策略</button>
        </div>
      </div>
    `;
  }

  /* ---- Module 4: 星轨控台 · Rail Ops (100% Original 3-Card Ops Deck) ---- */
  function renderRailOpsPanel(S) {
    const tb = S.state?.toolbox || {};
    const sounds = (S.sounds && S.sounds.length)
      ? S.sounds
      : Object.entries(SYNTH_PRESETS).map(([file, v]) => ({ file, label: v.label, synth: true }));
    const curSound = tb.soundFile || "synth:star-chime";

    return `
      <div style="display:grid;gap:12px">
        <div class="arc-ops-grid">
          <!-- Card 1: Original Synthesized Chime Deck -->
          <div class="arc-panel-box">
            <div class="arc-box-title">🎵 声效反馈台（原创 Web Audio 合成）</div>
            <div style="display:grid;gap:8px;margin-top:8px">
              <label class="tv-chk"><input type="checkbox" id="tpTbSound" ${tb.soundEnabled ? "checked" : ""} /> 回复完成后播放星轨提示音</label>
              <div class="tv-bar-wrap">
                <select id="tpTbSoundFile" class="tv-input" style="flex:1">
                  ${sounds.map((s) => `<option value="${esc(s.file)}" ${curSound === s.file ? "selected" : ""}>${esc(s.label)}</option>`).join("")}
                </select>
                <button class="btn" id="tpTbTestSound">▶ 试听波形</button>
              </div>
              <div class="tv-bar-wrap">
                <span class="muted" style="font-size:12px">响度：</span>
                <input id="tpTbVol" type="range" min="0" max="1" step="0.05" value="${esc(tb.soundVolume ?? 0.7)}" style="flex:1" />
                <span class="tv-tag" id="tpTbVolLbl">${Math.round((tb.soundVolume ?? 0.7) * 100)}%</span>
              </div>
              <label class="tv-field"><span>自定义音效链接（留空使用上方原创合成音）</span>
                <input id="tpTbSoundUrl" class="tv-input" value="${esc(tb.soundUrl || "")}" placeholder="可选：https://... 或留空" />
              </label>
            </div>
          </div>

          <!-- Card 2: Resilience & Text Circuit Breaker -->
          <div class="arc-panel-box">
            <div class="arc-box-title">🛡 韧性守护与文本熔断重试</div>
            <div style="display:grid;gap:8px;margin-top:8px">
              <div class="tv-bar-wrap">
                <label class="tv-chk"><input type="checkbox" id="tpTbRetryErr" ${tb.retryOnError !== false ? "checked" : ""} /> 异常自动重发</label>
                <label class="tv-chk"><input type="checkbox" id="tpTbRetryBl" ${tb.retryOnBlacklist ? "checked" : ""} /> 命中熔断词重发</label>
              </div>
              <div class="tv-bar-wrap">
                <span class="muted" style="font-size:12px">最大重发次数：</span>
                <input id="tpTbMaxRetry" type="number" class="tv-input" style="width:72px" min="1" max="10" value="${esc(tb.maxRetries ?? 3)}" />
              </div>
              <label class="tv-field"><span>熔断规则（每行一条，支持关键字或 /正则/标志）</span>
                <textarea id="tpTbBlRules" class="tv-textarea" style="min-height:76px">${esc(tb.blacklistRules || "")}</textarea>
              </label>
            </div>
          </div>

          <!-- Card 3: Dialogue Deck & Preset Snapshot Vault -->
          <div class="arc-panel-box">
            <div class="arc-box-title">❖ 对话楼层检视台 & 预设时空快照</div>
            <div style="display:grid;gap:6px;margin-top:8px">
              <label class="tv-chk"><input type="checkbox" id="tpTbFm" ${tb.floorManagerEnabled !== false ? "checked" : ""} /> 在聊天栏显示「对话楼层检视台」入口</label>
              <label class="tv-chk"><input type="checkbox" id="tpTbDbl" ${tb.doubleClickEdit ? "checked" : ""} /> 双击消息快速编辑</label>
              <label class="tv-chk"><input type="checkbox" id="tpTbTri" ${tb.tripleClickEdit ? "checked" : ""} /> 三击消息快速编辑（与双击互斥）</label>
            </div>
            <div class="tv-bar-wrap" style="justify-content:space-between;margin:10px 0 6px;padding-top:8px;border-top:1px dashed rgba(56,189,248,0.22)">
              <span class="muted" style="font-size:12px">预设时空快照库</span>
              <button class="btn sm" id="tpLoadBackups">刷新快照 (${P.backups.length})</button>
            </div>
            <div class="tv-bar-wrap" style="margin-bottom:6px">
              <label class="tv-chk"><input type="checkbox" id="tpTbPrune" ${tb.backupAutoPrune !== false ? "checked" : ""} /> 自动清理</label>
              <span class="muted" style="font-size:12px">上限:</span>
              <input id="tpTbLimit" type="number" class="tv-input" style="width:72px" min="10" max="1000" value="${esc(tb.backupRetentionLimit ?? 200)}" />
            </div>
            <div style="max-height:96px;overflow-y:auto;display:grid;gap:4px">
              ${P.backups.slice(0, 12).map((b) => `
                <div class="tv-ledger-item tv-bar-wrap" style="justify-content:space-between;padding:4px 8px;font-size:11.5px">
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(b.presetName)}</span>
                  <div class="tv-bar-wrap">
                    <button class="btn" style="padding:1px 6px" data-tp-bk-restore="${esc(b.id)}">回滚</button>
                    <button class="btn" style="padding:1px 6px;color:#fda4af" data-tp-bk-del="${esc(b.id)}">删</button>
                  </div>
                </div>`).join("") || `<div class="muted" style="font-size:11.5px">在「预设」页点击创建快照即可在此随时回滚。</div>`}
            </div>
          </div>
        </div>

        <div class="tv-bar-wrap" style="justify-content:flex-end">
          <button class="btn pri" id="tpSaveTb">💾 保存星轨控台配置</button>
        </div>
      </div>
    `;
  }

  /* ---------------- 6. Event Binding ---------------- */

  function bindEvents(root, S) {
    root.querySelectorAll("[data-tp-toggle]").forEach((c) => {
      c.onchange = async () => {
        const plugins = (S.state?.plugins || []).map((pl) => pl.id === c.dataset.tpToggle ? { ...pl, enabled: c.checked } : pl);
        await app().saveStatePatch?.({ plugins });
        app().rerender?.();
      };
    });

    root.querySelector("#tpRegexHead")?.addEventListener("click", () => {
      P.regexCollapsed = !P.regexCollapsed;
      app().rerender?.();
    });
    root.querySelectorAll("[data-tp-rscope]").forEach((b) => {
      b.onclick = () => { P.regexScope = b.dataset.tpRscope; app().rerender?.(); };
    });
    root.querySelector("#tpRegexSearch")?.addEventListener("input", (e) => {
      P.regexSearch = e.target.value;
      app().rerender?.();
    });
    root.querySelector("#tpAddRegex")?.addEventListener("click", async () => {
      const name = prompt("新建全局正则名称：");
      if (!name) return;
      const findRegex = prompt("匹配正则（如 /foo/gi）：", "");
      if (findRegex === null) return;
      const replaceString = prompt("替换为：", "") ?? "";
      const next = [...(S.state?.regexScripts || []), { scriptName: name, findRegex, replaceString, disabled: false, placement: [2] }];
      await app().saveStatePatch?.({ regexScripts: next });
      app().showToast?.("已新建全局正则", "ok");
      app().rerender?.();
    });
    root.querySelectorAll("[data-tp-rtog]").forEach((c) => {
      c.onchange = async () => {
        const [scope, idxStr] = c.dataset.tpRtog.split(":");
        const idx = Number(idxStr);
        if (scope === "global") {
          const next = (S.state?.regexScripts || []).map((r, i) => (i === idx ? { ...r, disabled: !c.checked } : r));
          await app().saveStatePatch?.({ regexScripts: next });
        } else if (S.charDoc) {
          S.charDoc.regex_scripts[idx].disabled = !c.checked;
          await app().api(`/api/tavern/character/${encodeURIComponent(S.charFile)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ regex_scripts: S.charDoc.regex_scripts }),
          });
        }
      };
    });
    root.querySelectorAll("[data-tp-rdel]").forEach((b) => {
      b.onclick = async () => {
        const idx = Number(b.dataset.tpRdel);
        const next = (S.state?.regexScripts || []).filter((_, i) => i !== idx);
        await app().saveStatePatch?.({ regexScripts: next });
        app().rerender?.();
      };
    });

    root.querySelectorAll("[data-tp-ptab]").forEach((b) => {
      b.onclick = async () => {
        P.activePluginTab = b.dataset.tpPtab;
        if (P.activePluginTab === "hakimi-toolbox" && !P.backupsLoaded) {
          try {
            const res = await app().api("/api/tavern/preset-backups");
            P.backups = res.backups || [];
            P.backupsLoaded = true;
          } catch {}
        }
        app().rerender?.();
      };
    });

    // 哈基米助手
    root.querySelector("#tpSaveAsst")?.addEventListener("click", async () => {
      await app().saveStatePatch?.({
        assistant: {
          enabled: !!root.querySelector("#tpAsstEn")?.checked,
          renderHtmlIframe: !!root.querySelector("#tpAsstIframe")?.checked,
          slashCommands: !!root.querySelector("#tpAsstSlash")?.checked,
          macros: !!root.querySelector("#tpAsstMacro")?.checked,
          thinkFold: !!root.querySelector("#tpAsstThink")?.checked,
        },
      });
      app().showToast?.("哈基米助手配置已保存", "ok");
    });
    root.querySelector("#tpSetVar")?.addEventListener("click", () => {
      const k = root.querySelector("#tpVarKey")?.value?.trim();
      const v = root.querySelector("#tpVarVal")?.value ?? "";
      if (!k) return;
      window.TavernEngine?.setVar(k, v);
      app().rerender?.();
    });
    root.querySelector("#tpClearVars")?.addEventListener("click", () => {
      window.TavernEngine?.clearVars();
      app().rerender?.();
    });
    root.querySelectorAll("[data-tp-delvar]").forEach((b) => {
      b.onclick = () => { window.TavernEngine?.deleteVar(b.dataset.tpDelvar); app().rerender?.(); };
    });

    // 星绘工坊
    root.querySelectorAll("[data-tp-chan]").forEach((b) => {
      b.onclick = async () => {
        await app().saveStatePatch?.({ painter: { channel: b.dataset.tpChan } });
        app().rerender?.();
      };
    });
    root.querySelectorAll("[data-tp-aspect]").forEach((b) => {
      b.onclick = async () => {
        await app().saveStatePatch?.({ painter: { aspectMode: b.dataset.tpAspect } });
        app().rerender?.();
      };
    });
    root.querySelector("#tpSavePainter")?.addEventListener("click", async () => {
      const cur = S.state?.painter || {};
      const patch = {
        autoIllustrate: !!root.querySelector("#tpPaintAuto")?.checked,
        channel: cur.channel || "openai",
        aspectMode: cur.aspectMode || "auto",
      };
      if (patch.channel === "comfyui") {
        patch.comfyUrl = root.querySelector("#tpComfyUrl")?.value || cur.comfyUrl;
        patch.comfyMode = root.querySelector("#tpComfyMode")?.value || cur.comfyMode;
        patch.comfyCheckpoint = root.querySelector("#tpComfyCkpt")?.value || "";
        patch.comfyWorkflows = [{ id: "default", name: "默认工作流", json: root.querySelector("#tpComfyWf")?.value || "", aspectMode: patch.aspectMode, naturalLang: true }];
      } else if (patch.channel === "novelai") {
        patch.naiEndpoints = [{ id: "official", name: "NovelAI", url: root.querySelector("#tpNaiUrl")?.value || "", key: root.querySelector("#tpNaiKey")?.value || "", concurrency: 1 }];
        patch.naiPresets = [{ ...(cur.naiPresets?.[0] || { id: "default", name: "默认方案", endpointId: "official", model: "nai-diffusion-4-5-full" }), artistTags: root.querySelector("#tpNaiArtist")?.value || "" }];
      } else {
        patch.openaiBaseUrl = root.querySelector("#tpOaiUrl")?.value || cur.openaiBaseUrl;
        patch.openaiModel = root.querySelector("#tpOaiModel")?.value || cur.openaiModel;
        patch.openaiApiKey = root.querySelector("#tpOaiKey")?.value || "";
      }
      await app().saveStatePatch?.({ painter: patch });
      app().showToast?.("✦ 星绘工坊配置已保存", "ok");
    });
    root.querySelector("#tpTestPaint")?.addEventListener("click", async () => {
      const promptText = prompt("输入试绘英文提示词：", "1girl, silver hair, starry sky, anime style, masterpiece");
      if (!promptText) return;
      try {
        P.paintBusy = true; app().rerender?.();
        const res = await app().api("/api/tavern/image/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: promptText }),
        });
        app().showToast?.(`✦ 试绘成功：${res.file}`, "ok");
        window.open(res.url, "_blank");
      } catch (e) {
        app().showToast?.("试绘失败：" + e.message, "err");
      } finally {
        P.paintBusy = false; app().rerender?.();
      }
    });
    root.querySelector("#tpAddAnc")?.addEventListener("click", async () => {
      const name = root.querySelector("#tpAncName")?.value?.trim();
      const tags = root.querySelector("#tpAncTags")?.value?.trim();
      if (!name || !tags) return;
      const charKey = S.charDoc?.name || "default";
      const chatAnchors = { ...(S.state?.painter?.chatAnchors || {}) };
      chatAnchors[charKey] = [...(chatAnchors[charKey] || []), { name, tags }];
      await app().saveStatePatch?.({ painter: { chatAnchors } });
      app().rerender?.();
    });
    root.querySelectorAll("[data-tp-anc-promote]").forEach((b) => {
      b.onclick = async () => {
        const idx = Number(b.dataset.tpAncPromote);
        const charKey = S.charDoc?.name || "default";
        const chatAnchors = { ...(S.state?.painter?.chatAnchors || {}) };
        const list = [...(chatAnchors[charKey] || [])];
        const [item] = list.splice(idx, 1);
        if (!item) return;
        chatAnchors[charKey] = list;
        const globalAnchors = [...(S.state?.painter?.globalAnchors || []), item];
        await app().saveStatePatch?.({ painter: { chatAnchors, globalAnchors } });
        app().showToast?.(`已将 @${item.name} 升格为全域形象锁`, "ok");
        app().rerender?.();
      };
    });
    root.querySelectorAll("[data-tp-anc-del]").forEach((b) => {
      b.onclick = async () => {
        const [kind, idxStr] = b.dataset.tpAncDel.split(":");
        const idx = Number(idxStr);
        if (kind === "g") {
          const globalAnchors = (S.state?.painter?.globalAnchors || []).filter((_, i) => i !== idx);
          await app().saveStatePatch?.({ painter: { globalAnchors } });
        } else {
          const charKey = S.charDoc?.name || "default";
          const chatAnchors = { ...(S.state?.painter?.chatAnchors || {}) };
          chatAnchors[charKey] = (chatAnchors[charKey] || []).filter((_, i) => i !== idx);
          await app().saveStatePatch?.({ painter: { chatAnchors } });
        }
        app().rerender?.();
      };
    });

    // 星忆档案 shortcut
    root.querySelector("#tpGotoMemory")?.addEventListener("click", () => {
      window.__RELAY_BRIDGE__?.navigate?.("tavern_memory");
    });
    root.querySelector("#tpSaveChr")?.addEventListener("click", async () => {
      await app().saveStatePatch?.({
        chronicle: {
          autoSummaryEnabled: !!root.querySelector("#tpChrAuto")?.checked,
          summaryOnlyMode: !!root.querySelector("#tpChrOnly")?.checked,
          vector: { enabled: !!root.querySelector("#tpChrVec")?.checked },
        },
      });
      app().showToast?.("◈ 星忆档案策略已保存", "ok");
    });

    // 星轨控台
    root.querySelector("#tpTbVol")?.addEventListener("input", (e) => {
      const lbl = root.querySelector("#tpTbVolLbl");
      if (lbl) lbl.textContent = `${Math.round(Number(e.target.value) * 100)}%`;
    });
    root.querySelector("#tpTbTestSound")?.addEventListener("click", () => {
      const customUrl = root.querySelector("#tpTbSoundUrl")?.value?.trim() || "";
      playCompletionSound({
        soundEnabled: true,
        soundSource: customUrl ? "url" : "builtin",
        soundUrl: customUrl,
        soundFile: root.querySelector("#tpTbSoundFile")?.value || "synth:star-chime",
        soundVolume: Number(root.querySelector("#tpTbVol")?.value ?? 0.7),
      });
    });
    const dbl = root.querySelector("#tpTbDbl");
    const tri = root.querySelector("#tpTbTri");
    if (dbl && tri) {
      dbl.onchange = () => { if (dbl.checked) tri.checked = false; };
      tri.onchange = () => { if (tri.checked) dbl.checked = false; };
    }
    root.querySelector("#tpSaveTb")?.addEventListener("click", async () => {
      const customUrl = root.querySelector("#tpTbSoundUrl")?.value?.trim() || "";
      await app().saveStatePatch?.({
        toolbox: {
          soundEnabled: !!root.querySelector("#tpTbSound")?.checked,
          soundSource: customUrl ? "url" : "builtin",
          soundUrl: customUrl,
          soundFile: root.querySelector("#tpTbSoundFile")?.value || "synth:star-chime",
          soundVolume: Number(root.querySelector("#tpTbVol")?.value ?? 0.7),
          retryOnError: !!root.querySelector("#tpTbRetryErr")?.checked,
          retryOnBlacklist: !!root.querySelector("#tpTbRetryBl")?.checked,
          maxRetries: Math.max(1, Math.min(10, Number(root.querySelector("#tpTbMaxRetry")?.value || 3))),
          blacklistRules: root.querySelector("#tpTbBlRules")?.value || "",
          doubleClickEdit: !!root.querySelector("#tpTbDbl")?.checked,
          tripleClickEdit: !!root.querySelector("#tpTbTri")?.checked,
          floorManagerEnabled: !!root.querySelector("#tpTbFm")?.checked,
          backupAutoPrune: !!root.querySelector("#tpTbPrune")?.checked,
          backupRetentionLimit: Math.max(10, Number(root.querySelector("#tpTbLimit")?.value || 200)),
        },
      });
      app().showToast?.("❖ 星轨控台配置已保存", "ok");
    });
    root.querySelector("#tpLoadBackups")?.addEventListener("click", async () => {
      const res = await app().api("/api/tavern/preset-backups");
      P.backups = res.backups || [];
      P.backupsLoaded = true;
      app().rerender?.();
    });
    root.querySelectorAll("[data-tp-bk-restore]").forEach((b) => {
      b.onclick = async () => {
        const res = await app().api(`/api/tavern/preset-backups/${encodeURIComponent(b.dataset.tpBkRestore)}/restore`, { method: "POST" });
        app().showToast?.(`已回滚预设快照：${res.presetName}`, "ok");
      };
    });
    root.querySelectorAll("[data-tp-bk-del]").forEach((b) => {
      b.onclick = async () => {
        await app().api(`/api/tavern/preset-backups/${encodeURIComponent(b.dataset.tpBkDel)}`, { method: "DELETE" });
        P.backups = P.backups.filter((x) => x.id !== b.dataset.tpBkDel);
        app().rerender?.();
      };
    });
  }

  window.TavernPlugins = {
    renderView,
    bindEvents,
    playCompletionSound,
    checkBlacklistHit,
    autoIllustrateFloor,
    openFloorManagerModal,
    renderFloorManagerModal,
    bindFloorManagerEvents,
  };
})();
