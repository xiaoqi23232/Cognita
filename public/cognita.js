/* ==========================================================================
   Cognita v5 Persona HUD Frontend (public/cognita.js — v28)
   6 Fullscreen Persona Views for 🐋 养鱼 · 认知核（小鲸鱼大脑中枢）:
   1. cognita          (认知总览 · 大脑健康/七轴/未了结/思考流)
   2. cognita_chat     (大脑对话 + 右侧小鲸鱼模拟手机：动态/联网浏览器/思考流)
   3. cognita_memory   (三层记忆：事件+墓碑 / 结论审核台 / 未了结 / 摘要与三路召回)
   4. cognita_graph    (3D 知识图谱 + 证据子图检视器 + 手动连边)
   5. cognita_emotion  (情绪七轴微调 + 主动四闸诊断 + 试跑主动开口)
   6. cognita_settings (五角色模型直连中转站 + 人格卡 + 配额备份 + 只读导入)
   ========================================================================== */
(() => {
  const EMO_META = [
    { key: "clingy", label: "黏人", color: "#38bdf8" },
    { key: "possessive", label: "占有", color: "#f43f5e" },
    { key: "jealous", label: "吃醋", color: "#fb7185" },
    { key: "angry", label: "生气", color: "#ef4444" },
    { key: "happy", label: "开心", color: "#34d399" },
    { key: "worried", label: "担心", color: "#fbbf24" },
    { key: "wronged", label: "委屈", color: "#a78bfa" },
  ];

  const AGY_ROLE_META = [
    { key: "kernel", label: "内核 (kernel)", desc: "持续意识流大脑、小屋生活导演与理智悸动评估" },
    { key: "fast", label: "快判定 (fast)", desc: "情绪/记忆/学习审核与自检" },
    { key: "vision", label: "视觉 (vision)", desc: "看图、B站四宫格看视频" },
    { key: "embed", label: "嵌入 (embed)", desc: "bge-m3 本地向量或外部嵌入" },
    { key: "plan", label: "规划 (plan)", desc: "复杂反思与多步任务规划" },
  ];

  const ROLE_META = [
    { key: "main", label: "主对话 (main)", desc: "QQ/网页日常回复、主动发言与情感表达（等同 AGY 接管职责）" },
    { key: "kernel", label: "内核 (kernel)", desc: "持续意识流大脑、小屋生活导演与理智悸动评估" },
    { key: "fast", label: "快判定 (fast)", desc: "情绪/记忆/学习审核与自检" },
    { key: "vision", label: "视觉 (vision)", desc: "看图、B站四宫格看视频" },
    { key: "embed", label: "嵌入 (embed)", desc: "bge-m3 本地向量或外部嵌入" },
    { key: "plan", label: "规划 (plan)", desc: "复杂反思与多步任务规划" },
  ];

  const C = {
    loaded: false,
    loading: false,
    boot: null,
    localKeys: [],
    localModels: [],
    resourcesLoaded: false,

    // Chat + Realistic Smartphone state
    chatHistory: [],
    chatBusy: false,
    chatInput: "",
    chatSyncTimer: null,
    phoneScreen: "qq_chat", // home | qq_chat | moments | browser | thoughts
    journal: [],
    searchQuery: "",
    searchResults: [],
    browsePage: null,
    phoneBusy: false,
    worldSubTab: "cabin", // cabin | portrait | cycle
    worldCache: null,
    portraitVer: Date.now(),
    portraitUploading: false,

    // Brain Kernel state
    brainSnap: null,
    brainSelected: "core",
    brainBusy: false,
    brainDetailsOpen: { ac: false, log: false },
    autoSyncTimer: null,
    autoSyncBusy: false,
    lastAutoSyncAt: 0,

    // Memory workbench
    memTab: "events", // events | beliefs | loops | topics | chapters | recall
    loopFilter: "active", // active | all
    auditBeliefBusy: false,
    eventsData: { total: 0, items: [] },
    eventsQuery: "",
    eventsSpeaker: "all", // all | user | assistant
    eventsScope: "all", // all | private | group | game
    eventsDay: "",
    eventsPinnedOnly: false,
    eventsDeletedOnly: false,
    calendarDays: [],
    topics: [],
    segments: [],
    topicsBusy: false,
    chapters: [],
    chaptersBusy: false,
    extractBusy: false,
    vecBusy: false,
    beliefs: [],
    beliefFilter: "all",
    recallQuery: "",
    recallResult: null,
    digestBusy: false,

    // 3D Graph
    graphData: null,
    graphInst: null,
    graphFilter: "all",
    graphSearch: "",
    graphSelected: null,
    graphEvidence: null,
    graphLinkSource: null,
    graphPathHighlight: [],
    graphPathText: "",

    // Proactive test & Stickers library
    proactiveBusy: false,
    proactiveLastMsg: null,
    stickersData: null,
    stickerMoodFilter: "all",
    stickerUploadMood: "日常",
    stickerBusy: false,
    emoProfile: null,
    emoProfileLoaded: false,
    emoProfileOpen: false,
    emoGenBusy: false,
    unifiedInspect: null,
    unifiedInspectBusy: false,

    // Phase 2: Skills, Auth, Learn, Bridge, Services, TTS, Audit, Usage
    usageRange: "1d", // 1d | 3d | 7d | 30d | all
    usageData: null,
    skillsTab: "skills", // skills | learn | audit
    skillsData: null,
    learnData: null,
    auditData: null,
    auditFilter: "all",
    showAddSkill: false,
    skillQueryParam: "",
    deepReflectBusy: false,
    bridgeData: null,
    bridgeTab: "qq", // qq | game_tts | services
    servicesData: null,
    ttsBusy: false,
    ttsText: "主人，小鲸鱼的语音核心已经准备好了哦，要不要听我多说两句呀~",
    ttsAudioUrl: "",
    gameTtsBusy: false,
    gameTtsAudioUrl: "",
    // Together PLAY plugin state
    playData: null,
    playBusy: false,
    playSkillTab: "manual", // manual | learned
    playShowNewGame: false,
    playShowAddSkill: false,
    playLastLearned: null,
    playAudioUrl: "",
    pendingImages: [],
    backups: [],
    backupsLoaded: false,
    backupsBusy: false,
    apiTab: "", // "" (follows active apiMode) | "relay" | "custom"
    customModelsFetched: [],
    customApiTesting: false,
    customApiStatus: null,
    roleTestState: {},
    ttsApiTestState: null,
  };

  async function playTtsText(text, opts = {}) {
    const clean = String(text || "").trim();
    if (!clean) return;
    try {
      const r = await fetch("/api/cognita/tts/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean.slice(0, 320), voice: opts.voice || C.boot?.settings?.tts?.voice || "" }),
      });
      if (r.ok) {
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        if (opts.updatePreview) {
          if (C.ttsAudioUrl) try { URL.revokeObjectURL(C.ttsAudioUrl); } catch {}
          C.ttsAudioUrl = url;
        } else {
          const audio = new Audio(url);
          audio.onended = () => { try { URL.revokeObjectURL(url); } catch {} };
          audio.play().catch(() => {});
        }
        return { ok: true, mode: "server" };
      }
      const j = await r.json().catch(() => ({}));
      if ((j.fallbackBrowser || r.status === 503) && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(clean.slice(0, 260));
        u.lang = "zh-CN";
        u.rate = 1.05;
        u.pitch = 1.08;
        window.speechSynthesis.speak(u);
        if (!opts.silentToast) showToast("本地语音引擎未启动，已自动使用浏览器语音朗读", "ok");
        return { ok: true, mode: "browser" };
      }
      throw new Error(j.error || `HTTP ${r.status}`);
    } catch (e) {
      if (!opts.silentToast) showToast("语音朗读失败：" + e.message, "err");
      return { ok: false, error: e.message };
    }
  }

  async function loadBackupsList(doRender = true) {
    if (C.backupsBusy) return;
    C.backupsBusy = true;
    try {
      const r = await api("/api/cognita/backups");
      C.backups = r.items || [];
      C.backupsLoaded = true;
    } catch {
      C.backupsLoaded = true;
    } finally {
      C.backupsBusy = false;
      if (doRender) rerender();
    }
  }

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtTime(ts) {
    if (!ts) return "-";
    try { return new Date(Number(ts)).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch { return "-"; }
  }

  function fmtBytes(b) {
    const n = Number(b || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / 1048576).toFixed(2)} MB`;
    return `${(n / 1073741824).toFixed(2)} GB`;
  }

  function rerender() { window.__RELAY_BRIDGE__?.render?.(); }
  function showToast(msg, type) { window.__RELAY_BRIDGE__?.toast?.(msg, type); }

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const j = await r.json();
    if (!r.ok) throw new Error(j?.error?.message || j?.error || `HTTP ${r.status}`);
    return j;
  }

  function optionListWithSaved(list, saved) {
    const arr = Array.isArray(list) ? [...list] : [];
    const s = String(saved || "").trim();
    if (s && !arr.includes(s)) arr.unshift(s);
    return arr;
  }

  async function ensureRelayResources() {
    if (C.resourcesLoaded) return;
    C.resourcesLoaded = true;
    try {
      const [kr, mr] = await Promise.all([
        api("/api/keys").catch(() => null),
        api("/api/models").catch(() => null),
      ]);
      if (kr) {
        C.localKeys = [
          ...(kr.virtual || []).map((k) => ({ label: `虚拟密钥 · ${k.name || k.id}`, key: k.key })),
          ...(kr.master || []).map((k) => ({ label: `主密钥 · ${String(k).slice(0, 10)}…`, key: k })),
        ];
      }
      if (mr) {
        const raw = Array.isArray(mr) ? mr : (mr.models || mr.data || mr.catalog || []);
        C.localModels = raw.map((m) => (typeof m === "string" ? m : m.id || m.name)).filter(Boolean);
      }
    } catch {}
  }

  function getModels(saved = "") {
    const base = C.localModels.length
      ? C.localModels
      : (window.__RELAY_BRIDGE__?.getState?.()?.models || []).map((m) => (typeof m === "string" ? m : m.id || m.name)).filter(Boolean);
    return optionListWithSaved(base, saved);
  }

  async function saveSettingsPatch(patch, toastText = "") {
    // Synchronously update local boot.settings so instant tab switches never lose edits!
    if (C.boot?.settings) {
      const cur = C.boot.settings;
      const nextModels = { ...(cur.models || {}) };
      if (patch.models) {
        for (const [k, v] of Object.entries(patch.models)) {
          nextModels[k] = { ...(nextModels[k] || {}), ...v };
        }
      }
      const nextCustomModels = { ...(cur.customApi?.models || {}) };
      if (patch.customApi?.models) {
        for (const [k, v] of Object.entries(patch.customApi.models)) {
          nextCustomModels[k] = { ...(nextCustomModels[k] || {}), ...v };
        }
      }
      const nextCustomApi = {
        ...(cur.customApi || {}),
        ...(patch.customApi || {}),
        models: nextCustomModels,
      };
      C.boot.settings = {
        ...cur,
        ...patch,
        apiMode: (patch.apiMode ?? cur.apiMode) === "custom" ? "custom" : "relay",
        models: nextModels,
        customApi: nextCustomApi,
        budget: { ...(cur.budget || {}), ...(patch.budget || {}) },
        proactive: { ...(cur.proactive || {}), ...(patch.proactive || {}) },
        qq: { ...(cur.qq || {}), ...(patch.qq || {}) },
        tts: { ...(cur.tts || {}), ...(patch.tts || {}) },
      };
    }
    try {
      const res = await api("/api/cognita/settings", {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.settings && C.boot) C.boot.settings = res.settings;
      if (toastText) showToast(toastText, "ok");
    } catch (e) {
      showToast("保存认知核设置失败：" + e.message, "err");
    }
  }

  async function refreshBootstrap(doRender = true) {
    const b = await api("/api/cognita/bootstrap");
    C.boot = b;
    if (doRender) rerender();
    return b;
  }

  function mapEventsToChatHistory(items) {
    return (items || []).slice(0, 30).reverse().map((e) => {
      const stkRef = Array.isArray(e.refs) ? e.refs.find((r) => String(r).startsWith("stk:")) : "";
      return {
        role: e.role === "assistant" ? "assistant" : "user",
        author: e.speaker || e.author || (e.role === "assistant" ? "小鲸鱼" : "小柒 (主人)"),
        channel: e.channel || "cognita-web",
        sticker: stkRef ? { url: String(stkRef).slice(4) } : null,
        text: e.text,
        at: e.at,
        eid: e.eid,
        pinned: Boolean(e.pinned),
      };
    });
  }

  async function syncPhoneLive() {
    if (document.body.dataset.activeView !== "cognita_chat" || C.chatBusy) return;
    try {
      const [bs, ev] = await Promise.all([
        api("/api/cognita/bridge/status").catch(() => null),
        api("/api/cognita/events?limit=40").catch(() => null),
      ]);
      let dirty = false;
      if (bs && C.boot && Boolean(C.boot.qqOnline) !== Boolean(bs.on)) {
        C.boot.qqOnline = Boolean(bs.on);
        dirty = true;
      }
      if (ev?.items) {
        const nextHist = mapEventsToChatHistory(ev.items);
        const prevLast = C.chatHistory[C.chatHistory.length - 1]?.eid || "";
        const nextLast = nextHist[nextHist.length - 1]?.eid || "";
        if (nextLast !== prevLast || nextHist.length !== C.chatHistory.length) {
          C.chatHistory = nextHist;
          C.eventsData = ev;
          dirty = true;
        }
      }
      if (dirty) {
        const inp = document.getElementById("cgChatInput");
        if (inp) C.chatInput = inp.value;
        rerender();
      }
    } catch {}
  }

  function ensureChatSyncTimer() {
    if (C.chatSyncTimer) return;
    C.chatSyncTimer = setInterval(() => {
      if (document.body.dataset.activeView !== "cognita_chat") {
        clearInterval(C.chatSyncTimer);
        C.chatSyncTimer = null;
        return;
      }
      syncPhoneLive();
    }, 3000);
  }

  async function refreshCurrentView(viewId, { silent = false } = {}) {
    const v = String(viewId || document.body.dataset.activeView || "");
    if (!v.startsWith("cognita")) return;
    if (silent) {
      if (document.hidden || C.autoSyncBusy || C.brainBusy || C.chatBusy) return;
      const ae = document.activeElement;
      if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
    }
    C.autoSyncBusy = true;
    try {
      if (v === "cognita_brain") {
        await loadBrainState();
      } else if (v === "cognita_emotion") {
        await loadEmotionPageData();
      } else if (v === "cognita_usage") {
        await loadUsageData(C.usageRange);
      } else if (v === "cognita_skills") {
        await loadPhase2SkillsData();
      } else if (v === "cognita_bridge") {
        await loadPhase2BridgeData();
      } else if (v === "cognita_play") {
        await loadPlayState();
      } else if (v === "cognita_chat") {
        await syncPhoneLive();
        if (!silent) { await refreshBootstrap(true); }
      } else if (v === "cognita_memory") {
        if (!silent) {
          await Promise.all([refreshBootstrap(false), loadInitialChatAndJournal()]);
          rerender();
        }
      } else if (v === "cognita_settings") {
        if (!silent) {
          await Promise.all([refreshBootstrap(false), loadBackupsList(false)]);
          rerender();
        }
      } else {
        await refreshBootstrap(true);
      }
      C.lastAutoSyncAt = Date.now();
    } catch {}
    finally { C.autoSyncBusy = false; }
  }

  function ensureCognitaAutoSync() {
    if (C.autoSyncTimer) return;
    C.autoSyncTimer = setInterval(() => {
      const v = String(document.body.dataset.activeView || "");
      if (!v.startsWith("cognita")) {
        clearInterval(C.autoSyncTimer);
        C.autoSyncTimer = null;
        return;
      }
      if (v === "cognita_chat" || v === "cognita_settings" || v === "cognita_memory" || v === "cognita_graph") return;
      const minGapMs = v === "cognita_brain" ? 6000 : (v === "cognita_emotion" || v === "cognita_bridge" ? 8000 : 10000);
      if (Date.now() - Number(C.lastAutoSyncAt || 0) < minGapMs) return;
      refreshCurrentView(v, { silent: true });
    }, 2000);
  }

  async function loadInitialChatAndJournal() {
    const [ev, jr, bl, cal, ch, tp] = await Promise.all([
      api("/api/cognita/events?limit=40").catch(() => ({ total: 0, items: [] })),
      api("/api/cognita/phone/journal").catch(() => ({ entries: [] })),
      api("/api/cognita/beliefs").catch(() => ({ items: [] })),
      api("/api/cognita/events/calendar").catch(() => ({ days: [] })),
      api("/api/cognita/chapters").catch(() => ({ items: [] })),
      api("/api/cognita/topics").catch(() => ({ topics: [], segments: [] })),
    ]);
    C.eventsData = ev;
    C.calendarDays = cal.days || [];
    C.chapters = ch.items || [];
    C.topics = tp.topics || [];
    C.segments = tp.segments || [];
    C.chatHistory = mapEventsToChatHistory(ev.items);
    C.journal = jr.entries || [];
    C.beliefs = bl.items || [];
  }

  async function ensureLoaded() {
    if (C.loaded || C.loading) return;
    C.loading = true;
    try {
      await Promise.all([ensureRelayResources(), refreshBootstrap(false)]);
      await loadInitialChatAndJournal();
      C.loaded = true;
    } catch (e) {
      showToast("加载认知核失败：" + e.message, "err");
    } finally {
      C.loading = false;
      rerender();
    }
  }

  function stickerUrl(s) {
    const raw = String(s || "").trim();
    if (!raw) return "";
    if (/^(\/|https?:\/\/)/i.test(raw)) return raw;
    const parts = raw.replace(/\\/g, "/").split("/").filter(Boolean);
    if (parts.length >= 2) return `/api/cognita/sticker/${encodeURIComponent(parts[parts.length - 2])}/${encodeURIComponent(parts[parts.length - 1])}`;
    return raw;
  }

  function avatarUrl() {
    return C.boot?.persona?.hasAvatar ? "/api/cognita/avatar" : "/static/favicon.svg";
  }

  /* ========================================================================
     1. 认知总览 (cognita)
     ======================================================================== */
  function viewCognitaHome() {
    if (!C.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在唤醒小鲸鱼认知核…</div>`; }
    const b = C.boot || {};
    const st = b.stats || {};
    const emo = b.emotion?.v || {};
    const loops = (b.openLoops || []).filter((l) => l.status === "open" || l.status === "overdue");
    const thoughts = (b.thoughts || []).slice(0, 8);
    const mig = b.migration;

    return `
      <div class="cg-home">
        <div class="card cg-hero-card">
          <div class="cg-hero-left">
            <img class="cg-avatar-lg" src="${esc(avatarUrl())}" alt="小鲸鱼" />
            <div style="min-width:0">
              <div class="cg-kicker">COGNITA v5 // 养鱼 · 独立认知大脑核</div>
              <h2 style="margin:2px 0 4px;font-size:21px;color:#fff">🐋 ${esc(b.persona?.name || "小鲸鱼")} <span class="tv-tag" style="vertical-align:middle">独立运行 · 已同步历史记忆</span></h2>
              <div class="muted" style="font-size:12.5px">
                三层记忆（事件不可变 + 混合索引 + 证据结论）· 三路常驻召回 · 情绪七轴与主动四闸 · 模拟手机见闻
              </div>
              ${mig?.found ? `<div class="muted" style="font-size:11.5px;margin-top:4px;color:#7dd3fc">✓ 已从 F:\\yy\\Cognita 只读迁移：${mig.importedCounts?.eventsImported || 0} 条历史对话 · ${mig.importedCounts?.journalEntries || 0} 条手机见闻 · ${mig.importedCounts?.stickers || 0} 张表情包</div>` : ""}
            </div>
          </div>
          <div class="tv-bar-wrap">
            <button class="btn pri" data-cg-go="cognita_brain">🧠 进入智脑内核 →</button>
            <button class="btn" data-cg-go="cognita_chat">🌍 进入小鲸鱼的世界</button>
            <button class="btn" data-cg-go="cognita_graph">🕸️ 3D 记忆星图</button>
            <button class="btn" id="cgQuickDigest" ${C.digestBusy ? "disabled" : ""}>${C.digestBusy ? "整理中…" : "📝 今日摘要"}</button>
          </div>
        </div>

        <div class="tv-grid-4" style="margin-bottom:12px">
          <div class="card cg-stat-box"><span class="muted">① 事件层总量</span><strong>${Number(st.eventsCount || 0).toLocaleString()}</strong><small class="muted">只追加 + 墓碑机制</small></div>
          <div class="card cg-stat-box"><span class="muted">③ 结论层 (生效 / 待审)</span><strong>${st.beliefsActive || 0} <span style="color:#fbbf24;font-size:15px">/ ${st.beliefsPending || 0}</span></strong><small class="muted">共 ${st.beliefsTotal || 0} 条带证据边</small></div>
          <div class="card cg-stat-box"><span class="muted">⏳ 未了结约定</span><strong style="color:#a78bfa">${st.openLoopsActive || 0}</strong><small class="muted">常驻回带 · 摘要永不吞</small></div>
          <div class="card cg-stat-box"><span class="muted">📱 手机见闻 & 存储配额</span><strong>${st.journalCount || 0} 条</strong><small class="muted">${fmtBytes(st.usedBytes)} / ${st.quotaGb || 20} GB (${st.quotaPct || 0}%)</small></div>
        </div>

        <div class="tv-split-2">
          <div class="card">
            <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
              <strong>💓 情绪七轴 · 实时意识状态</strong>
              <button class="btn" style="padding:2px 8px;font-size:11.5px" data-cg-go="cognita_emotion">调节情绪七轴 →</button>
            </div>
            <div style="display:grid;gap:7px">
              ${EMO_META.map((m) => {
                const v = Math.round(Number(emo[m.key] ?? 50));
                return `
                  <div class="tv-sh-meter-row" style="margin-bottom:0">
                    <div class="tv-sh-meter-head"><span>${m.label}</span><span style="color:${m.color}">${v} / 100</span></div>
                    <div class="tv-sh-meter-track"><div class="tv-sh-meter-fill" style="width:${v}%;background:${m.color}"></div></div>
                  </div>`;
              }).join("")}
            </div>
          </div>

          <div class="card">
            <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
              <strong>🧠 最近认知思考轨迹 (${thoughts.length})</strong>
              <button class="btn" style="padding:2px 8px;font-size:11.5px" data-cg-go="cognita_memory">查看三层记忆 →</button>
            </div>
            <div style="display:grid;gap:6px;max-height:245px;overflow-y:auto">
              ${thoughts.map((t) => `
                <div class="tv-ledger-item" style="font-size:12px">
                  <div class="tv-bar-wrap" style="justify-content:space-between">
                    <span class="tv-tag">${esc(t.dominantMood || "认知")}</span>
                    <span class="muted" style="font-size:11px">${fmtTime(t.at)}${t.model ? ` · ${esc(t.model)}` : ""}${t.genSec ? ` (${esc(t.genSec)}s)` : ""}</span>
                  </div>
                  <div style="margin-top:4px;color:#cbd5e1">${esc(t.summary || "")}</div>
                </div>`).join("") || `<div class="muted" style="padding:18px;text-align:center">暂无新思考记录，去「🌍 世界」和小鲸鱼说句话吧~</div>`}
            </div>
            ${loops.length ? `
              <div style="margin-top:10px;padding-top:8px;border-top:1px solid rgba(56,189,248,0.2)">
                <strong style="font-size:12px;color:#a78bfa">⏳ 常驻回带 · 未了结事项 (${loops.length})</strong>
                ${loops.slice(0, 3).map((l) => `<div class="muted" style="font-size:12px;margin-top:3px">• ${esc(l.text)}</div>`).join("")}
              </div>` : ""}
          </div>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     1b. 智脑内核 · 大脑中枢 (cognita_brain) — 6-Lobe Hexagonal Neural Ring
     ======================================================================== */
  async function loadBrainState() {
    try {
      C.brainSnap = await api("/api/cognita/brain/state");
      rerender();
    } catch {}
  }

  function viewCognitaBrain() {
    if (!C.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在唤醒智脑中枢…</div>`; }
    if (!C.brainSnap) { loadBrainState(); return `<div class="empty"><span class="spin"></span> 正在同步智脑中枢…</div>`; }
    const snap = C.brainSnap;
    const cfg = snap.config || {};
    const pr = snap.proactive || {};
    const mind = snap.mind || {};
    const mb = snap.mindBudget || {};
    const mindPct = Math.min(100, Number(mb.pct || 0));
    const mindUsedM = (Number(mb.used || 0) / 1000000).toFixed(2);
    const mindBudM = Math.round(Number(mb.budget || 100000000) / 1000000);
    const nextInSec = mind.nextCycleAt ? Math.max(0, Math.round((Number(mind.nextCycleAt) - Date.now()) / 1000)) : 0;
    const mindStatusMap = {
      thinking: { label: "正在深度思考中…", color: "#38bdf8" },
      resting: { label: nextInSec ? `${mind.flowState || "心流运行中"} · ${nextInSec}秒后转念` : `${mind.flowState || "心流运行中"} · 即将转念`, color: "#34d399" },
      sleeping: { label: "深夜浅梦 · 低频缓思", color: "#a78bfa" },
      budget_paused: { label: "已达今日预算上限 · 保护暂停", color: "#fb7185" },
      paused: { label: "持续思考已暂停", color: "#94a3b8" },
    };
    const mSt = mindStatusMap[mind.status] || mindStatusMap.resting;
    const actLabels = {
      hold: "心里想你(先忍住)",
      world_plan: "重排小屋剧情",
      explore: "自主刷手机/B站",
      diary: "写秘密日记",
      moment: "发空间动态",
      reach_out: "自主决定发消息",
    };
    const POS = {
      core:      { x: 50,   y: 50 },
      steward:   { x: 50,   y: 14 },
      cognition: { x: 80,   y: 31 },
      loops:     { x: 80,   y: 69 },
      intent:    { x: 50,   y: 86 },
      reminisce: { x: 20,   y: 69 },
      audit:     { x: 20,   y: 31 },
    };
    const allNodes = [{ ...snap.center, isCore: true, ok: true, summary: snap.center.sub }, ...(snap.nodes || [])];
    const selNode = allNodes.find((n) => n.id === C.brainSelected) || allNodes[0];

    return `
      <div style="display:grid;gap:12px">
        <!-- 1. Top Hero: Continuous Living Mind Overview -->
        <div class="card" style="display:grid;gap:12px;border-left:3px solid #38bdf8">
          <div class="tv-bar-wrap" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
            <div>
              <div class="cg-kicker">LIVING CONSCIOUSNESS // 持续意识流 & 人格驱动中枢</div>
              <strong style="font-size:15.5px;color:#fff">小鲸鱼自主大脑 · 今日已思考 ${Number(mind.cycleCountToday || 0)} 轮</strong>
            </div>
            <div class="tv-bar-wrap" style="gap:6px">
              <span class="tv-tag" style="color:${mSt.color};border-color:${mSt.color}">${esc(mSt.label)}</span>
              <button class="btn pri" id="cgMindPulseNow" ${C.brainBusy ? "disabled" : ""}>立刻深思一轮</button>
              <button class="btn" id="cgBrRefresh">刷新</button>
            </div>
          </div>

          <div style="display:grid;gap:5px">
            <div class="tv-bar-wrap" style="justify-content:space-between;font-size:12px;flex-wrap:wrap;gap:6px">
              <span>今日大脑 Token：<strong style="color:#38bdf8">${mindUsedM}M</strong> / ${mindBudM}M（${mindPct}% · ${Number(mb.callsToday || 0)} 次调用）</span>
              <div class="tv-bar-wrap" style="gap:8px">
                <span class="muted">状态：${mb.tier === "normal" ? "全速持续思考" : (mb.tier === "sleeping" ? "深夜浅梦" : (mb.tier === "throttle" ? "70%平滑降频" : (mb.tier === "low" ? "90%低频保护" : "触顶暂停")))}</span>
                <button class="btn" style="padding:1px 8px;font-size:11px" data-cg-go="cognita_usage">完整消耗 →</button>
              </div>
            </div>
            <div style="height:6px;background:rgba(148,163,184,0.16);border-radius:999px;overflow:hidden">
              <div style="height:100%;width:${mindPct}%;background:${mindPct >= 90 ? "#fb7185" : (mindPct >= 70 ? "#fbbf24" : "linear-gradient(90deg,#38bdf8,#818cf8)")};transition:width .3s"></div>
            </div>
          </div>

          <div class="tv-grid-2" style="gap:10px">
            <div class="tv-sh-monologue" style="border-left-color:#f472b6;margin:0;padding:10px 12px">
              <div class="tv-bar-wrap" style="justify-content:space-between;font-size:11px">
                <span style="color:#f9a8d4;font-weight:600">此刻猜测主人在干嘛</span>
                <span class="tv-tag" style="font-size:10px;color:${mind.focus === "living" ? "#34d399" : "#f472b6"}">${mind.focus === "living" ? "焦点：沉浸小屋生活" : "焦点：想念主人"}</span>
              </div>
              <div style="font-size:13px;color:#f8fafc;font-style:normal;margin-top:4px">${esc(mind.ownerGuess || "正在默默记挂主人…")}</div>
              ${mind.impulseVoice && mind.rationalVoice ? `
                <div style="font-size:11px;color:#fda4af;font-style:normal;margin-top:5px">冲动面：${esc(mind.impulseVoice)}</div>
                <div style="font-size:11px;color:#7dd3fc;font-style:normal;margin-top:2px">理智面：${esc(mind.rationalVoice)}</div>
              ` : `<div style="font-size:11.5px;color:#cbd5e1;font-style:normal;margin-top:6px">心底状态：${esc(mind.innerFeeling || "安静陪伴中")}</div>`}
              ${mind.subtextNote ? `<div style="font-size:11px;color:#fde68a;font-style:normal;margin-top:4px">潜台词读心：${esc(mind.subtextNote)}</div>` : ""}
            </div>
            <div class="tv-sh-monologue" style="border-left-color:#34d399;margin:0;padding:10px 12px">
              <div class="tv-bar-wrap" style="justify-content:space-between;font-size:12px">
                <strong style="color:#6ee7b7">人格主动开口冲动</strong>
                <strong style="color:#fff">${Math.round(mind.urgeToMsg || 0)} / 100</strong>
              </div>
              <div style="height:6px;background:rgba(148,163,184,0.18);border-radius:999px;overflow:hidden;margin:7px 0">
                <div style="height:100%;width:${Math.min(100, Math.round(mind.urgeToMsg || 0))}%;background:linear-gradient(90deg,#34d399,#f472b6)"></div>
              </div>
              <div style="font-size:11.5px;color:#cbd5e1;font-style:normal">上次决策：${esc(actLabels[mind.lastAction] || mind.lastAction || "hold")} · 连续忍住 ${Number(mind.holdStreak || 0)} 轮 · <span style="color:${C.boot?.qqOnline ? "#34d399" : "#fb7185"}">${C.boot?.qqOnline ? "QQ在线" : "QQ离线(禁止发消息)"}</span></div>
              ${(() => {
                const itm = C.boot?.world?.intimate;
                if (!itm) return "";
                const rV = Math.round(Number(itm.rational ?? 78));
                const aV = Math.round(Number(itm.arousal ?? 12));
                return `<div style="font-size:11px;color:#93c5fd;margin-top:4px;font-style:normal">理智防线：${rV}% vs 悸动 ${aV}%（${esc(itm.statusLabel || "理智平稳")}）</div>`;
              })()}
              <div class="tv-bar-wrap" style="justify-content:space-between;margin-top:6px;gap:6px">
                <span style="font-size:11.5px;color:#93c5fd;font-style:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                  小屋后续：${(mind.lifePlan || []).length ? (mind.lifePlan || []).map((s) => `${esc(s.spot)}(${esc(String(s.action || "").slice(0, 10))})`).join(" → ") : "待编排"}
                </span>
                <button class="btn" style="padding:2px 8px;font-size:11px;flex-shrink:0" id="cgMindReplanWorld" ${C.brainBusy ? "disabled" : ""}>重排小屋</button>
              </div>
            </div>
          </div>

          <div class="tv-grid-2" style="gap:10px">
            <div style="display:grid;gap:5px;align-content:start">
              <div style="font-size:12px;color:#7dd3fc;font-weight:600">最近连续思绪流（前后承接 · 防复读）</div>
              ${(mind.thoughtChain || []).length ? (mind.thoughtChain || []).slice(-5).reverse().map((t) => `
                <div class="tv-ledger-item" style="padding:6px 9px;font-size:12px">
                  <div class="tv-bar-wrap" style="justify-content:space-between;font-size:10.5px;color:#94a3b8">
                    <span>${esc(new Date(t.at || Date.now()).toLocaleTimeString("zh-CN", { hour12: false }))} · ${esc(t.flowState || "思考")} · ${esc(actLabels[t.action] || t.action)}</span>
                    <span>冲动 ${t.urge ?? 0}</span>
                  </div>
                  <div style="color:#e2e8f0;margin-top:3px">${esc(t.thought)}</div>
                  ${t.impulseVoice && t.rationalVoice ? `<div style="font-size:10.5px;color:#94a3b8;margin-top:2px">拉扯：${esc(t.impulseVoice)} ⇄ ${esc(t.rationalVoice)}</div>` : ""}
                </div>`).join("") : `<div class="muted" style="font-size:12px">等待第一轮深度意识流落地…</div>`}
            </div>
            <div style="display:grid;gap:5px;align-content:start">
              <div style="font-size:12px;color:#fcd34d;font-weight:600">自主探索攒下的待分享新鲜事</div>
              ${(() => {
                const cleanTopics = (mind.topicPool || []).filter((tp) => !/(AI|人设|参数|提示词|模型|病娇设定|配置)/i.test(`${tp.title || ""} ${tp.note || ""}`));
                return cleanTopics.length ? cleanTopics.slice(-4).reverse().map((tp) => `
                <div class="tv-ledger-item" style="padding:6px 9px;font-size:12px;opacity:${tp.used ? 0.55 : 1}">
                  <div style="font-size:11px;color:#fde68a">[${esc(tp.source || "explore")}] ${esc(tp.title)} ${tp.used ? "(已聊过)" : ""}</div>
                  <div style="color:#cbd5e1;margin-top:2px">${esc(tp.note)}</div>
                </div>`).join("") : `<div class="muted" style="font-size:12px">大脑好奇刷手机或逛 B 站后，新鲜事会自动攒到这里，供聊天和主动开口使用。</div>`;
              })()}
            </div>
          </div>
        </div>

        <!-- 2. Clean 2-Column Workspace: Left Neural Topology | Right Brain & Proactive Controls -->
        <div class="cg-brain-layout">
          <div class="card" style="display:grid;gap:10px;align-content:start">
            <div class="tv-bar-wrap" style="justify-content:space-between">
              <div>
                <div class="cg-kicker">COGNITA KERNEL // 六叶拓扑</div>
                <strong style="font-size:14.5px;color:#fff">自主意识神经网络</strong>
              </div>
              <button class="btn ${cfg.enabled !== false ? "pri" : ""}" id="cgBrToggle">总开关：${cfg.enabled !== false ? "运行中" : "已暂停"}</button>
            </div>

            <div class="cg-brain-stage">
              <svg class="cg-brain-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                ${(snap.nodes || []).map((nd) => {
                  const p = POS[nd.id] || { x: 50, y: 50 };
                  return `<line x1="50" y1="50" x2="${p.x}" y2="${p.y}" class="cg-synapse ${C.brainSelected === nd.id ? "is-hi" : ""}" />`;
                }).join("")}
                <polygon points="50,14 80,31 80,69 50,86 20,69 20,31" class="cg-brain-hex" />
              </svg>
              ${allNodes.map((nd) => {
                const p = POS[nd.id] || { x: 50, y: 50 };
                return `
                  <button type="button" class="cg-brain-node ${nd.isCore ? "is-core" : ""} ${nd.ok === false ? "is-warn" : ""} ${C.brainSelected === nd.id ? "is-on" : ""}"
                    style="left:${p.x}%;top:${p.y}%" data-cg-bnode="${esc(nd.id)}">
                    <div class="cg-bn-title">${esc(nd.title)}</div>
                    <div class="cg-bn-status">${esc(nd.status)}</div>
                    <div class="cg-bn-sub">${esc(nd.summary || "")}</div>
                  </button>`;
              }).join("")}
            </div>

            <div class="tv-sh-monologue" style="border-left-color:#38bdf8;white-space:pre-wrap;margin:0">
              <strong style="color:#7dd3fc">【${esc(selNode?.title)} · ${esc(selNode?.status)}】</strong>
              <div style="margin-top:4px;font-style:normal;font-size:12px;color:#e2e8f0">${esc(selNode?.isCore ? `${selNode.sub}\n此刻内心独白：${selNode.thought}` : `${selNode?.summary || ""}\n\n${selNode?.detail || ""}`)}</div>
            </div>
          </div>

          <!-- Right: Clean Personality-Driven Brain & Proactive Controls -->
          <div style="display:grid;gap:12px;align-content:start">
            <div class="card" style="display:grid;gap:11px">
              <div class="tv-bar-wrap" style="justify-content:space-between">
                <div>
                  <div class="cg-kicker">AUTONOMOUS POLICY // 大脑全权主动控制</div>
                  <strong style="font-size:14.5px;color:#fff">人格驱动思考与主动发消息配置</strong>
                </div>
                <button class="btn" style="padding:2px 9px;font-size:11px" data-cg-go="cognita_settings">前往核配置切换 AGY/API →</button>
              </div>

              <div class="muted" style="font-size:12px">已移除旧版机械倒计时与固定四闸门：由持续意识流结合人设、情绪与当前思念自主决定是否发消息，此处仅配置思考频率与防刷屏底线。</div>

              <div class="tv-grid-2" style="gap:7px">
                <label class="tv-chk" style="color:#38bdf8;font-weight:600"><input type="checkbox" id="cgMindEnabled" ${cfg.continuousMind !== false ? "checked" : ""} /> 开启持续思考意识流</label>
                <label class="tv-chk" style="color:#f472b6;font-weight:600"><input type="checkbox" id="cgMindAllowPro" ${cfg.allowProactive !== false ? "checked" : ""} /> 允许大脑自主决定主动发消息</label>
                <label class="tv-chk"><input type="checkbox" data-cg-bcfg="allowIdlePhone" ${cfg.allowIdlePhone !== false ? "checked" : ""} /> 允许自主刷手机 / 看B站 / 发动态</label>
                <label class="tv-chk"><input type="checkbox" data-cg-bcfg="autoDigest" ${cfg.autoDigest !== false ? "checked" : ""} /> 自动记忆摘要整理</label>
              </div>

              <div class="tv-grid-3" style="gap:8px">
                <label class="tv-field"><span>思考歇息间隔(秒)</span><input id="cgMindRestSec" type="number" min="15" max="600" class="tv-input" value="${esc(cfg.mindRestSec ?? 35)}" /></label>
                <label class="tv-field"><span>每日预算(百万Token)</span><input id="cgMindBudgetM" type="number" min="5" max="500" class="tv-input" value="${esc(mindBudM)}" /></label>
                <label class="tv-field"><span>连续未回上限(条)</span><input id="cgBrMaxUn" type="number" min="1" max="10" class="tv-input" value="${esc(cfg.maxUnanswered ?? 3)}" /></label>
                <label class="tv-field"><span>每日主动上限(次)</span><input id="cgBrDailyCap" type="number" min="1" max="50" class="tv-input" value="${esc(pr.dailyCap ?? 12)}" /></label>
                <label class="tv-field"><span>静默免打扰起(时)</span><input id="cgBrQuietStart" type="number" min="0" max="23" class="tv-input" value="${esc(pr.quietStartHour ?? 1)}" /></label>
                <label class="tv-field"><span>静默免打扰止(时)</span><input id="cgBrQuietEnd" type="number" min="0" max="23" class="tv-input" value="${esc(pr.quietEndHour ?? 1)}" /></label>
              </div>

              <div class="tv-bar-wrap" style="gap:8px;flex-wrap:wrap">
                <button class="btn pri" id="cgMindSaveCfg">保存大脑与主动配置</button>
                <button class="btn" id="cgBrSendNow" ${C.brainBusy ? "disabled" : ""}>立即主动发一条</button>
                <button class="btn" id="cgBrSelfAudit" ${C.brainBusy ? "disabled" : ""}>立即巡检自查</button>
              </div>
            </div>

            <div class="card" style="display:grid;gap:6px">
              <div class="tv-bar-wrap" style="justify-content:space-between">
                <strong style="font-size:13.5px">最近主动开口记录 (${(snap.proHistory || []).length})</strong>
                <span class="muted" style="font-size:11px">今日已发 ${Number(C.boot?.proactiveDiag?.countToday || 0)} / ${pr.dailyCap ?? 12} 次</span>
              </div>
              <div style="display:grid;gap:5px;max-height:175px;overflow-y:auto">
                ${(snap.proHistory || []).slice(0, 6).map((it) => `
                  <div class="tv-ledger-item" style="font-size:12px;padding:6px 9px">
                    <div class="tv-bar-wrap" style="justify-content:space-between;font-size:10.5px;color:#94a3b8">
                      <span>${fmtTime(it.at)} · ${esc(it.reason || "意识流主动")}</span>
                      ${it.sentToQQ ? `<span style="color:#34d399">已发QQ</span>` : `<span>本机记录</span>`}
                    </div>
                    <div style="color:#fff;margin-top:2px">${esc(it.text)}</div>
                  </div>`).join("") || `<div class="muted" style="padding:10px;text-align:center;font-size:12px">还没有自主发出过主动消息</div>`}
              </div>
            </div>
          </div>
        </div>

        <!-- 3. Collapsible Advanced Panels (Keep Main View Clean!) -->
        <details id="cgBrainDetAc" class="card" style="padding:12px 14px" ${C.brainDetailsOpen.ac ? "open" : ""}>
          <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;list-style:none">
            <span style="font-weight:700;color:#e2e8f0">高级配置：去套话口癖引擎（点击展开）</span>
            <span class="tv-tag" style="color:${snap.antiCliche?.enabled !== false ? "#34d399" : "#94a3b8"}">${snap.antiCliche?.enabled !== false ? `已开启 · 词库 ${(snap.antiCliche?.banList || []).length} 条 · 重说 ${snap.antiCliche?.stats?.totalRewrites || 0} 次` : "已暂停"}</span>
          </summary>
          <div style="display:grid;gap:9px;margin-top:12px;padding-top:10px;border-top:1px solid rgba(148,163,184,0.16)">
            <div class="tv-bar-wrap" style="gap:10px;flex-wrap:wrap">
              <label class="tv-chk"><input type="checkbox" id="cgAcEnabled" ${snap.antiCliche?.enabled !== false ? "checked" : ""} /> 开启去八股</label>
              <label class="tv-chk"><input type="checkbox" id="cgAcOpener" ${snap.antiCliche?.dynamicOpenerCooldown !== false ? "checked" : ""} /> 动态禁复用开头</label>
              <label class="tv-chk"><input type="checkbox" id="cgAcSample" ${snap.antiCliche?.diverseSampling !== false ? "checked" : ""} /> 高多样性采样</label>
              <span class="muted" style="font-size:11.5px;margin-left:auto">强度：</span>
              ${[["light", "轻度"], ["standard", "标准"], ["strict", "强力"]].map(([lv, lb]) => `<button class="btn ${(snap.antiCliche?.level || "standard") === lv ? "pri" : ""}" style="padding:2px 9px;font-size:11px" data-cg-aclv="${lv}">${lb}</button>`).join("")}
            </div>
            <label class="tv-field">
              <span>禁用套话词库（逗号分隔，每回合自动注入禁生成）</span>
              <textarea id="cgAcBanList" class="tv-textarea" rows="3" style="font-size:11.5px;min-height:64px">${esc((snap.antiCliche?.banList || []).join("，"))}</textarea>
            </label>
            <div class="tv-bar-wrap">
              <button class="btn pri" id="cgAcSaveBtn">保存去套话规则</button>
              <button class="btn" id="cgAcTestBtn">试测撞词</button>
              <button class="btn" id="cgAcResetBtn" style="font-size:11px">恢复默认词库</button>
            </div>
          </div>
        </details>

        <details id="cgBrainDetLog" class="card" style="padding:12px 14px" ${C.brainDetailsOpen.log ? "open" : ""}>
          <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;list-style:none">
            <span style="font-weight:700;color:#e2e8f0">后台运行日志与自动化引擎状态（点击展开）</span>
            <span class="muted" style="font-size:11.5px">${(snap.stream || []).length} 条思考记录 · ${(snap.automationStatus || []).length} 路引擎</span>
          </summary>
          <div style="display:grid;gap:10px;margin-top:12px;padding-top:10px;border-top:1px solid rgba(148,163,184,0.16)">
            <div class="tv-bar-wrap" style="gap:6px;flex-wrap:wrap">
              ${(snap.automationStatus || []).map((a) => `
                <span class="tv-tag" style="border-color:${a.active ? "rgba(52,211,153,0.55)" : "rgba(148,163,184,0.35)"};color:${a.active ? "#6ee7b7" : "#94a3b8"}">
                  ● ${esc(a.label)}${a.lastAt ? ` · ${fmtTime(a.lastAt)}` : ""}
                </span>`).join("")}
            </div>
            <div style="display:grid;gap:5px;max-height:220px;overflow-y:auto">
              ${(snap.stream || []).slice(0, 15).map((it) => `
                <div class="tv-ledger-item" style="font-size:11.5px;padding:6px 8px">
                  <span class="muted">${fmtTime(it.at)}</span>
                  <span class="tv-tag">${esc(it.title)}</span>
                  <span style="color:#e2e8f0">${esc(it.detail)}</span>
                </div>`).join("") || `<div class="muted" style="padding:8px;text-align:center">暂无思考日志</div>`}
            </div>
          </div>
        </details>
      </div>
    `;
  }

  /* ========================================================================
     2. WhaleOS 玻璃拟态仿真智能手机 + 认知遥测侧栏 (cognita_chat)
     ======================================================================== */
  const PHONE_SVG = {
    qq: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`,
    moments: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>`,
    browser: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>`,
    thoughts: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83"/></svg>`,
    loops: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M8 2v4m8-4v4M8 13l2.5 2.5L16 10"/></svg>`,
  };

  function viewCognitaChat() {
    if (!C.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在点亮小鲸鱼的手机…</div>`; }
    const st = C.boot?.settings || {};
    const emo = C.boot?.emotion?.v || {};
    const domMeta = EMO_META.reduce((best, m) => (Number(emo[m.key] ?? 0) > Number(emo[best.key] ?? 0) ? m : best), EMO_META[0]);
    const domVal = Math.round(Number(emo[domMeta.key] ?? 78));
    const mainModel = st.models?.main?.model || "deepseek-v4.1-flash";
    const models = getModels(mainModel);
    const moments = (C.journal || []).filter((e) => e.kind === "moment" || e.kind === "search" || e.kind === "browse");
    const searches = (C.journal || []).filter((e) => e.kind === "search").slice(0, 10);
    const thoughts = C.boot?.thoughts || [];
    const activeLoops = (C.boot?.openLoops || []).filter((l) => l.status === "open" || l.status === "overdue");
    const nowD = new Date();
    const clockStr = `${String(nowD.getHours()).padStart(2, "0")}:${String(nowD.getMinutes()).padStart(2, "0")}`;
    const wk = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][nowD.getDay()];
    const lastTrace = [...C.chatHistory].reverse().find((m) => m.trace)?.trace || thoughts[0] || null;
    const latestMom = moments[0] || null;
    const agentName = st.agentName || "小鲸鱼";
    const ownerName = st.ownerName || "小柒";

    const liveSnap = window.CognitaWorld?.getSnapshot?.() || null;
    const cachedW = C.worldCache || {};
    const wSnap = {
      map: "indoor", mapLabel: "海边小屋", zone: "温暖客厅",
      action: "在海边小屋里听大脑安排接下来的事", timePeriod: "白天", weather: "海风晴朗",
      energy: 86, hunger: 84, thirst: 82, bladder: 85, hygiene: 88,
      cycleDay: 10, cyclePhase: "follicular", cyclePhaseLabel: "卵泡期",
      brainAutoOn: true, brainThinking: false, controlSource: "brain_ready",
      lastBrainThought: "等待大脑下达下一个小屋行动指令…", state: "idle",
      ...cachedW,
      ...(liveSnap || {}),
      intimate: liveSnap?.intimate || cachedW.intimate || null,
    };
    const tMode = window.CognitaWorld?.getTimeMode?.() || "auto";
    const sOn = window.CognitaWorld ? window.CognitaWorld.isSoundEnabled() : true;
    const bAuto = window.CognitaWorld ? window.CognitaWorld.isBrainAuto() : true;

    const ensureCycleStyles = () => {
      if (document.getElementById("cgCycleStyles")) return;
      const style = document.createElement("style");
      style.id = "cgCycleStyles";
      style.textContent = `
        .cg-cy-shell {
          display: grid;
          grid-template-columns: minmax(290px, 1.08fr) minmax(270px, 0.92fr);
          gap: 12px;
          padding: 4px 0 2px;
          align-items: start;
        }
        @media (max-width: 960px) {
          .cg-cy-shell { grid-template-columns: 1fr; }
        }
        .cg-cy-stage {
          border-radius: 16px;
          padding: 12px 12px 14px;
          background: linear-gradient(155deg, #fff5f9 0%, #ffe6f0 52%, #ffd9e8 100%);
          border: 1.5px solid rgba(244, 114, 182, 0.45);
          box-shadow: 0 10px 28px rgba(244, 114, 182, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.9);
          color: #831843;
          display: grid;
          gap: 10px;
        }
        .cg-cy-svg-box {
          position: relative;
          border-radius: 13px;
          background: radial-gradient(circle at 50% 40%, #ffffff 0%, #fff0f6 62%, #ffe0ec 100%);
          border: 1px solid rgba(244, 114, 182, 0.28);
          overflow: hidden;
        }
        .cg-cy-card {
          border-radius: 14px;
          padding: 12px 14px;
          background: linear-gradient(160deg, rgba(255, 245, 249, 0.96), rgba(255, 232, 242, 0.94));
          border: 1.5px solid rgba(244, 114, 182, 0.36);
          box-shadow: 0 8px 22px rgba(236, 72, 153, 0.12);
          color: #831843;
          display: grid;
          gap: 9px;
        }
        .cg-cy-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 2px 9px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 600;
          background: rgba(255, 255, 255, 0.85);
          border: 1px solid rgba(244, 114, 182, 0.42);
          color: #be185d;
        }
        .cg-cy-phase-btn {
          border: 1px solid rgba(244, 114, 182, 0.38);
          background: rgba(255, 255, 255, 0.82);
          color: #9d174d;
          border-radius: 9px;
          padding: 5px 6px;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.18s ease;
          text-align: center;
        }
        .cg-cy-phase-btn:hover { background: #fff0f6; border-color: #ec4899; }
        .cg-cy-phase-btn.is-active {
          background: linear-gradient(135deg, #f472b6, #ec4899);
          color: #fff;
          border-color: #db2777;
          box-shadow: 0 4px 12px rgba(236, 72, 153, 0.3);
        }
        .cg-cy-slider {
          width: 100%;
          accent-color: #ec4899;
          cursor: pointer;
          height: 6px;
        }
        .cg-cy-bar-track {
          position: relative;
          height: 8px;
          border-radius: 999px;
          background: rgba(244, 114, 182, 0.18);
          overflow: visible;
        }
        .cg-cy-bar-fill {
          height: 100%;
          border-radius: 999px;
          transition: width 0.3s ease;
        }
        .cg-cy-cap-mark {
          position: absolute;
          top: -3px;
          bottom: -3px;
          width: 2.5px;
          border-radius: 2px;
          background: #be185d;
          box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.9);
        }
        .cg-cy-act-btn {
          border: 1px solid rgba(244, 114, 182, 0.45);
          background: #ffffff;
          color: #9d174d;
          border-radius: 9px;
          padding: 5px 9px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .cg-cy-act-btn:hover { background: #fdf2f8; border-color: #ec4899; transform: translateY(-1px); }
        .cg-cy-act-btn.pri {
          background: linear-gradient(135deg, #f472b6, #ec4899);
          color: #fff;
          border-color: #db2777;
        }
        .cg-cy-seg {
          display: grid;
          grid-auto-flow: column;
          grid-auto-columns: 1fr;
          gap: 4px;
          padding: 3px;
          border-radius: 10px;
          background: rgba(255, 255, 255, 0.72);
          border: 1px solid rgba(244, 114, 182, 0.35);
        }
        .cg-cy-seg-btn {
          border: 1px solid transparent;
          background: transparent;
          color: #9d174d;
          border-radius: 7px;
          padding: 4px 4px;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
          white-space: nowrap;
        }
        .cg-cy-seg-btn:hover {
          background: rgba(244, 114, 182, 0.14);
        }
        .cg-cy-seg-btn.is-active {
          background: linear-gradient(135deg, #f472b6, #ec4899);
          color: #ffffff;
          border-color: #db2777;
          box-shadow: 0 2px 8px rgba(236, 72, 153, 0.28);
        }
        .cg-cy-toggle {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 12px;
          color: #831843;
        }
        .cg-cy-toggle input[type="checkbox"] {
          accent-color: #ec4899;
          width: 15px;
          height: 15px;
          cursor: pointer;
        }
        /* Anime Uterus Cross-Section Animations */
        @keyframes cgUtBreath {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.016); }
        }
        @keyframes cgUtPeriodCramp {
          0%, 100% { transform: scale(1, 1); }
          35% { transform: scale(0.982, 1.015); }
          65% { transform: scale(1.014, 0.99); }
        }
        @keyframes cgDropFall {
          0% { transform: translateY(0px) scale(0.7); opacity: 0; }
          18% { opacity: 0.92; }
          80% { opacity: 0.85; }
          100% { transform: translateY(108px) scale(1.05); opacity: 0; }
        }
        @keyframes cgFlakeDrift {
          0% { transform: translate(0px, 0px) rotate(0deg); opacity: 0; }
          20% { opacity: 0.88; }
          85% { opacity: 0.72; }
          100% { transform: translate(3px, 76px) rotate(22deg); opacity: 0; }
        }
        @keyframes cgFolliclePulse {
          0%, 100% { transform: scale(0.94); opacity: 0.82; }
          50% { transform: scale(1.1); opacity: 1; }
        }
        @keyframes cgOvumGlide {
          0% { transform: translate(0px, 0px) scale(0.88); opacity: 0.95; }
          30% { transform: translate(-20px, -28px) scale(1.06); opacity: 1; }
          65% { transform: translate(-56px, -34px) scale(1); opacity: 1; }
          100% { transform: translate(-84px, -16px) scale(0.92); opacity: 0.85; }
        }
        @keyframes cgLuteumGlow {
          0%, 100% { opacity: 0.75; transform: scale(0.96); }
          50% { opacity: 1; transform: scale(1.07); }
        }
        @keyframes cgSparkleTwinkle {
          0%, 100% { opacity: 0.25; transform: scale(0.75) rotate(0deg); }
          50% { opacity: 0.95; transform: scale(1.15) rotate(18deg); }
        }
        .cg-ut-body { transform-origin: 230px 185px; animation: cgUtBreath 4.2s ease-in-out infinite; }
        .cg-ut-body.is-period { animation: cgUtPeriodCramp 2.8s ease-in-out infinite; }
        .cg-ut-drop { animation: cgDropFall 2.6s ease-in infinite; }
        .cg-ut-drop.d2 { animation-delay: 0.85s; }
        .cg-ut-drop.d3 { animation-delay: 1.65s; }
        .cg-ut-flake { animation: cgFlakeDrift 3.1s ease-in infinite; }
        .cg-ut-flake.f2 { animation-delay: 1.2s; }
        .cg-ut-follicle { transform-box: fill-box; transform-origin: center; animation: cgFolliclePulse 2.4s ease-in-out infinite; }
        .cg-ut-ovum { animation: cgOvumGlide 4.6s ease-in-out infinite; }
        .cg-ut-luteum { transform-box: fill-box; transform-origin: center; animation: cgLuteumGlow 3s ease-in-out infinite; }
        .cg-ut-sparkle { transform-box: fill-box; transform-origin: center; animation: cgSparkleTwinkle 2.8s ease-in-out infinite; }
        .cg-ut-sparkle.s2 { animation-delay: 0.9s; }
        .cg-ut-sparkle.s3 { animation-delay: 1.7s; }
        .cg-pt-frame {
          position: relative;
          border-radius: 14px;
          overflow: hidden;
          background: radial-gradient(circle at 50% 24%, rgba(244, 114, 182, 0.14), rgba(15, 23, 42, 0.78));
          border: 1px solid rgba(244, 114, 182, 0.28);
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: 440px;
          padding: 12px;
        }
        .cg-pt-strip {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
          padding: 8px 12px;
          border-radius: 10px;
          background: rgba(15, 23, 42, 0.56);
          border: 1px solid rgba(56, 189, 248, 0.2);
          font-size: 11.5px;
          color: #e2e8f0;
        }
      `;
      document.head.appendChild(style);
    };

    const buildAnimeUterusSvg = (day, phase) => {
      const d = Math.max(1, Math.min(28, Number(day) || 10));
      // Endometrium thickness: thin during late period (2..5), rebuilding 6..13, lush 14..16, plush thick 17..28
      const endoThick = phase === "period"
        ? Math.max(3.5, 11 - (d - 1) * 1.7)
        : phase === "follicular"
          ? 4.2 + ((d - 6) / 7) * 6.5
          : phase === "ovulation"
            ? 11.5
            : 12 + Math.min(4.5, ((d - 17) / 11) * 4.5);

      const endoFill = phase === "period"
        ? "url(#cgEndoPeriod)"
        : phase === "follicular"
          ? "url(#cgEndoFoll)"
          : phase === "ovulation"
            ? "url(#cgEndoOvu)"
            : "url(#cgEndoLuteal)";

      const follicleR = phase === "follicular"
        ? 4.2 + ((d - 6) / 7) * 5.2
        : phase === "ovulation"
          ? 9.8
          : 4.5;

      const phaseBadgeText = phase === "period"
        ? "内膜柔缓剥落 · 暖护中"
        : phase === "follicular"
          ? "优势卵泡成长 · 内膜修复"
          : phase === "ovulation"
            ? "排卵漂移中 · 光晕活跃"
            : "黄体期饱满 · 温润平稳";

      return `
        <svg viewBox="0 0 460 330" width="100%" height="auto" style="display:block;max-height:340px" role="img" aria-label="动漫风女性子宫剖面动态图">
          <defs>
            <radialGradient id="cgBgGlow" cx="50%" cy="44%" r="54%">
              <stop offset="0%" stop-color="#fff9fb"/>
              <stop offset="65%" stop-color="#ffeef5"/>
              <stop offset="100%" stop-color="#ffd9e8"/>
            </radialGradient>
            <linearGradient id="cgMyoGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#ffbfd9"/>
              <stop offset="52%" stop-color="#fb9bc2"/>
              <stop offset="100%" stop-color="#f47fb0"/>
            </linearGradient>
            <linearGradient id="cgTubeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#ffcce1"/>
              <stop offset="100%" stop-color="#f89ac0"/>
            </linearGradient>
            <radialGradient id="cgOvaryGrad" cx="38%" cy="32%" r="68%">
              <stop offset="0%" stop-color="#fff2f7"/>
              <stop offset="55%" stop-color="#ffd1e3"/>
              <stop offset="100%" stop-color="#f9a8cc"/>
            </radialGradient>
            <linearGradient id="cgEndoPeriod" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#fb7185"/>
              <stop offset="100%" stop-color="#e11d48"/>
            </linearGradient>
            <linearGradient id="cgEndoFoll" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#fda4af"/>
              <stop offset="100%" stop-color="#f472b6"/>
            </linearGradient>
            <linearGradient id="cgEndoOvu" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#ff9ebb"/>
              <stop offset="100%" stop-color="#ec4899"/>
            </linearGradient>
            <linearGradient id="cgEndoLuteal" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#fb7185"/>
              <stop offset="100%" stop-color="#db2777"/>
            </linearGradient>
            <linearGradient id="cgCavityGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#fff5f8"/>
              <stop offset="100%" stop-color="#ffe4ee"/>
            </linearGradient>
            <radialGradient id="cgOvumGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#fffbeb"/>
              <stop offset="48%" stop-color="#fde68a"/>
              <stop offset="100%" stop-color="#f472b6" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="cgLuteumGrad" cx="40%" cy="35%" r="65%">
              <stop offset="0%" stop-color="#fef3c7"/>
              <stop offset="60%" stop-color="#fcd34d"/>
              <stop offset="100%" stop-color="#f59e0b"/>
            </radialGradient>
            <filter id="cgSoftShadow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#ec4899" flood-opacity="0.18"/>
            </filter>
          </defs>

          <!-- Soft pastel anime backdrop -->
          <rect x="0" y="0" width="460" height="330" fill="url(#cgBgGlow)"/>
          <circle cx="90" cy="64" r="46" fill="#ffffff" opacity="0.45"/>
          <circle cx="385" cy="72" r="52" fill="#ffffff" opacity="0.38"/>
          <circle cx="230" cy="176" r="118" fill="#ffffff" opacity="0.32"/>

          <!-- Floating anime sparkles -->
          <g class="cg-ut-sparkle" transform="translate(86,58)">
            <path d="M0 -8 L2.2 -2.2 L8 0 L2.2 2.2 L0 8 L-2.2 2.2 L-8 0 L-2.2 -2.2 Z" fill="#f472b6" opacity="0.65"/>
          </g>
          <g class="cg-ut-sparkle s2" transform="translate(376,60)">
            <path d="M0 -7 L2 -2 L7 0 L2 2 L0 7 L-2 2 L-7 0 L-2 -2 Z" fill="#fb7185" opacity="0.65"/>
          </g>
          <g class="cg-ut-sparkle s3" transform="translate(392,248)">
            <path d="M0 -6 L1.6 -1.6 L6 0 L1.6 1.6 L0 6 L-1.6 1.6 L-6 0 L-1.6 -1.6 Z" fill="#f472b6" opacity="0.55"/>
          </g>

          <!-- Main animated anatomical group -->
          <g class="cg-ut-body ${phase === "period" ? "is-period" : ""}" filter="url(#cgSoftShadow)">
            <!-- Ovarian Ligaments -->
            <path d="M168 134 Q138 148 112 162" fill="none" stroke="#f497be" stroke-width="5" stroke-linecap="round"/>
            <path d="M292 134 Q322 148 348 162" fill="none" stroke="#f497be" stroke-width="5" stroke-linecap="round"/>

            <!-- Left Fallopian Tube + Fimbriae -->
            <path d="M172 104 C140 86, 102 82, 74 106 C56 122, 54 146, 68 162 C74 168, 82 164, 82 155 C76 144, 78 128, 90 118 C110 102, 138 106, 166 122 Z"
                  fill="url(#cgTubeGrad)" stroke="#b83b6e" stroke-width="2.4" stroke-linejoin="round"/>
            <!-- Left Fimbriae petals -->
            <path d="M62 154 C52 162, 54 176, 64 178 C66 170, 70 166, 76 168 C74 178, 84 182, 88 172 C84 164, 84 156, 86 150"
                  fill="#ffb7d5" stroke="#b83b6e" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>

            <!-- Right Fallopian Tube + Fimbriae -->
            <path d="M288 104 C320 86, 358 82, 386 106 C404 122, 406 146, 392 162 C386 168, 378 164, 378 155 C384 144, 382 128, 370 118 C350 102, 322 106, 294 122 Z"
                  fill="url(#cgTubeGrad)" stroke="#b83b6e" stroke-width="2.4" stroke-linejoin="round"/>
            <!-- Right Fimbriae petals -->
            <path d="M398 154 C408 162, 406 176, 396 178 C394 170, 390 166, 384 168 C386 178, 376 182, 372 172 C376 164, 376 156, 374 150"
                  fill="#ffb7d5" stroke="#b83b6e" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>

            <!-- Left Ovary (cross-section cute oval) -->
            <ellipse cx="102" cy="176" rx="28" ry="19" transform="rotate(-14 102 176)" fill="url(#cgOvaryGrad)" stroke="#b83b6e" stroke-width="2.3"/>
            <ellipse cx="94" cy="169" rx="10" ry="4.5" transform="rotate(-14 94 169)" fill="#ffffff" opacity="0.65"/>
            <!-- Left Ovary small follicles -->
            <circle cx="95" cy="178" r="4.2" fill="#ffe4ef" stroke="#ec4899" stroke-width="1.3" class="${phase === "follicular" ? "cg-ut-follicle" : ""}"/>
            <circle cx="110" cy="175" r="3.4" fill="#fff0f6" stroke="#f472b6" stroke-width="1.2"/>
            <circle cx="104" cy="184" r="2.8" fill="#ffe4ef" stroke="#f472b6" stroke-width="1.1"/>

            <!-- Right Ovary (active side for follicle / ovulation / corpus luteum) -->
            <ellipse cx="358" cy="176" rx="28" ry="19" transform="rotate(14 358 176)" fill="url(#cgOvaryGrad)" stroke="#b83b6e" stroke-width="2.3"/>
            <ellipse cx="350" cy="169" rx="9" ry="4.2" transform="rotate(14 350 169)" fill="#ffffff" opacity="0.65"/>
            ${phase === "luteal" ? `
              <!-- Warm Corpus Luteum -->
              <g class="cg-ut-luteum">
                <circle cx="360" cy="175" r="10.5" fill="url(#cgLuteumGrad)" stroke="#d97706" stroke-width="1.6"/>
                <circle cx="357" cy="172" r="3.2" fill="#fffbeb" opacity="0.85"/>
              </g>
            ` : `
              <!-- Growing / Dominant Follicle -->
              <g class="${phase === "follicular" || phase === "ovulation" ? "cg-ut-follicle" : ""}">
                <circle cx="360" cy="174" r="${follicleR.toFixed(1)}" fill="#fff5f8" stroke="#ec4899" stroke-width="1.8"/>
                <circle cx="360" cy="174" r="${Math.max(2.2, follicleR * 0.48).toFixed(1)}" fill="#fde68a" opacity="0.9"/>
              </g>
              <circle cx="345" cy="178" r="3.3" fill="#ffe4ef" stroke="#f472b6" stroke-width="1.2"/>
            `}

            <!-- Uterus Outer Body (Myometrium) -->
            <path d="M164 102 C180 72, 280 72, 296 102 C310 128, 304 176, 272 216 C258 234, 254 252, 254 274 C254 286, 244 294, 230 294 C216 294, 206 286, 206 274 C206 252, 202 234, 188 216 C156 176, 150 128, 164 102 Z"
                  fill="url(#cgMyoGrad)" stroke="#b83b6e" stroke-width="2.7" stroke-linejoin="round"/>

            <!-- Anime Cel Gloss Highlights on Fundus -->
            <path d="M192 92 C210 82, 246 82, 266 92" fill="none" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round" opacity="0.62"/>
            <path d="M174 132 C170 152, 174 172, 184 190" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" opacity="0.45"/>

            <!-- Endometrium Lining (Dynamic Thickness Layer) -->
            <path d="M180 118 C196 98, 264 98, 280 118 C288 136, 280 176, 254 206 C244 218, 241 240, 240 272 L220 272 C219 240, 216 218, 206 206 C180 176, 172 136, 180 118 Z"
                  fill="${endoFill}" stroke="#be185d" stroke-width="1.8" opacity="0.92"/>

            <!-- Inner Uterine Cavity (shrinks as endometrium thickens) -->
            <path d="M${(184 + endoThick).toFixed(1)} ${(122 + endoThick * 0.45).toFixed(1)}
                     C204 ${(108 + endoThick * 0.55).toFixed(1)}, 256 ${(108 + endoThick * 0.55).toFixed(1)}, ${(276 - endoThick).toFixed(1)} ${(122 + endoThick * 0.45).toFixed(1)}
                     C${(280 - endoThick).toFixed(1)} 142, ${(270 - endoThick * 0.85).toFixed(1)} 174, ${(248 - endoThick * 0.45).toFixed(1)} 202
                     C239 214, 236 238, 235 288
                     L225 288
                     C224 238, 221 214, ${(212 + endoThick * 0.45).toFixed(1)} 202
                     C${(190 + endoThick * 0.85).toFixed(1)} 174, ${(180 + endoThick).toFixed(1)} 142, ${(184 + endoThick).toFixed(1)} ${(122 + endoThick * 0.45).toFixed(1)} Z"
                  fill="url(#cgCavityGrad)" stroke="#f472b6" stroke-width="1.3"/>

            <!-- Cervical Canal Soft Opening -->
            <ellipse cx="230" cy="291" rx="8" ry="3.2" fill="#f9a8d4" stroke="#b83b6e" stroke-width="1.5"/>

            <!-- Phase-specific animated overlays -->
            ${phase === "period" ? `
              <!-- Gentle shedding flakes & ruby-rose droplets -->
              <g>
                <path class="cg-ut-flake" d="M214 148 Q218 144 222 149 Q219 155 214 152 Z" fill="#f43f5e"/>
                <path class="cg-ut-flake f2" d="M238 152 Q243 148 246 153 Q242 158 238 156 Z" fill="#fb7185"/>
                <path class="cg-ut-drop" d="M230 164 C234 172, 235 177, 230 180 C225 177, 226 172, 230 164 Z" fill="#e11d48"/>
                <path class="cg-ut-drop d2" d="M226 172 C229 179, 230 183, 226 186 C222 183, 223 179, 226 172 Z" fill="#fb7185"/>
                <path class="cg-ut-drop d3" d="M234 168 C237 175, 238 179, 234 182 C230 179, 231 175, 234 168 Z" fill="#f43f5e"/>
              </g>
            ` : ""}

            ${phase === "ovulation" ? `
              <!-- Animated Ovum drifting along Right Fallopian Tube -->
              <g class="cg-ut-ovum">
                <circle cx="378" cy="146" r="15" fill="url(#cgOvumGlow)"/>
                <circle cx="378" cy="146" r="6.2" fill="#fffbeb" stroke="#f472b6" stroke-width="1.8"/>
                <circle cx="376.5" cy="144.5" r="2" fill="#ffffff"/>
              </g>
            ` : ""}
          </g>

          <!-- Clean Anime Anatomical Callout Labels -->
          <g font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="600" fill="#9d174d">
            <line x1="230" y1="78" x2="230" y2="54" stroke="#ec4899" stroke-width="1.2" stroke-dasharray="2.5 2.5"/>
            <text x="230" y="46" text-anchor="middle">子宫底</text>

            <line x1="126" y1="90" x2="96" y2="68" stroke="#ec4899" stroke-width="1.2" stroke-dasharray="2.5 2.5"/>
            <text x="72" y="64" text-anchor="middle">输卵管</text>

            <line x1="88" y1="194" x2="64" y2="224" stroke="#ec4899" stroke-width="1.2" stroke-dasharray="2.5 2.5"/>
            <text x="54" y="238" text-anchor="middle">卵巢</text>

            <line x1="266" y1="184" x2="322" y2="218" stroke="#ec4899" stroke-width="1.2" stroke-dasharray="2.5 2.5"/>
            <text x="372" y="222" text-anchor="middle">子宫内膜 ${endoThick.toFixed(1)}mm</text>

            <line x1="252" y1="278" x2="314" y2="288" stroke="#ec4899" stroke-width="1.2" stroke-dasharray="2.5 2.5"/>
            <text x="340" y="292" text-anchor="middle">宫颈</text>
          </g>

          <!-- Top-left cute status chip inside SVG -->
          <g transform="translate(12, 12)">
            <rect x="0" y="0" width="156" height="24" rx="12" fill="#ffffff" fill-opacity="0.88" stroke="#f472b6" stroke-width="1"/>
            <circle cx="13" cy="12" r="4" fill="#ec4899"/>
            <text x="23" y="16" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" fill="#9d174d">${esc(phaseBadgeText)}</text>
          </g>
        </svg>
      `;
    };

    const renderCycleSubpage = () => {
      ensureCycleStyles();
      const day = Math.max(1, Math.min(28, Number(wSnap.cycleDay) || 10));
      const phase = wSnap.cyclePhase || (day <= 5 ? "period" : day <= 13 ? "follicular" : day <= 16 ? "ovulation" : "luteal");
      const phaseLabel = wSnap.cyclePhaseLabel || (phase === "period" ? "生理期" : phase === "follicular" ? "卵泡期" : phase === "ovulation" ? "排卵期" : "黄体期");
      const itm = wSnap.intimate || {
        sensitivity: 32, moisture: 36, warmth: 36.4, comfort: 88, arousal: 12,
        rational: Number(emo.rational ?? 78), rationalMargin: 66,
        effectiveCap: 100, isWanting: false,
        periodLocked: phase === "period", inCooldown: false, cooldownRemainMin: 0,
        statusLabel: "日常清爽 · 理智平稳", note: "",
        restraint: { enabled: true, maxStepPerTurn: 15, cooldownMinutes: 180, longingRatePerHr: 3.2, periodSuppression: true },
      };
      const rst = itm.restraint || {};
      const ratVal = Math.round(Number(itm.rational ?? emo.rational ?? 78));
      const aroVal = Math.round(Number(itm.arousal ?? 12));
      const margin = ratVal - aroVal;
      const bars = [
        { lbl: "舒适清爽度", val: Math.round(itm.comfort ?? 84), grad: "linear-gradient(90deg,#f9a8d4,#ec4899)" },
        { lbl: "自然润泽度", val: Math.round(itm.moisture ?? 38), grad: "linear-gradient(90deg,#fbcfe8,#f472b6)" },
        { lbl: "局部敏感度", val: Math.round(itm.sensitivity ?? 32), grad: "linear-gradient(90deg,#fda4af,#fb7185)" },
      ];
      const phases = [
        { key: "period", day: 2, title: "生理期", sub: "1-5天" },
        { key: "follicular", day: 10, title: "卵泡期", sub: "6-13天" },
        { key: "ovulation", day: 15, title: "排卵期", sub: "14-16天" },
        { key: "luteal", day: 25, title: "黄体期", sub: "17-28天" },
      ];

      return `
        <div class="cg-cy-shell">
          <!-- Left: Soft Pink Anime Uterus Cross-Section + 28-Day Controls -->
          <div class="cg-cy-stage">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
              <strong style="font-size:13.5px;color:#9d174d;white-space:nowrap">${esc(agentName)} · 生理周期剖面</strong>
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
                <span class="cg-cy-pill" style="white-space:nowrap">第${day}/28天 · ${esc(phaseLabel)}</span>
                <span class="cg-cy-pill" style="white-space:nowrap">体温 ${Number(itm.warmth || 36.5).toFixed(1)}°C</span>
              </div>
            </div>

            <div class="cg-cy-svg-box">
              ${buildAnimeUterusSvg(day, phase)}
            </div>

            <div style="display:grid;gap:7px">
              <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">
                ${phases.map((p) => `
                  <button type="button" class="cg-cy-phase-btn ${phase === p.key ? "is-active" : ""}" data-cg-cycle-day="${p.day}">
                    <div>${p.title}</div>
                    <div style="font-size:10px;opacity:0.82">${p.sub}</div>
                  </button>
                `).join("")}
              </div>
              <div style="display:flex;align-items:center;gap:10px;padding:4px 8px;border-radius:10px;background:rgba(255,255,255,0.72);border:1px solid rgba(244,114,182,0.28)">
                <span style="font-size:11px;font-weight:700;color:#be185d;white-space:nowrap">周期天数</span>
                <input type="range" id="cgCycleDayRange" class="cg-cy-slider" min="1" max="28" value="${day}" />
                <span id="cgCycleDayVal" style="font-size:11.5px;font-weight:700;color:#9d174d;min-width:44px;text-align:right;white-space:nowrap">第${day}天</span>
              </div>
            </div>
          </div>

          <!-- Right: Private Comfort Status + Natural Anti-Constant-Arousal Guardrails -->
          <div style="display:grid;gap:10px">
            <div class="cg-cy-card">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
                <strong style="font-size:13.5px;color:#9d174d;white-space:nowrap">私密与生理状态</strong>
                <span class="cg-cy-pill" style="${itm.periodLocked || itm.inCooldown ? "background:#fce7f3;color:#be185d;border-color:#ec4899" : ""}">${esc(itm.statusLabel || "日常清爽 · 理性平稳")}</span>
              </div>

              <div style="display:grid;gap:7px">
                ${bars.map((b) => `
                  <div style="display:grid;gap:3px">
                    <div style="display:flex;justify-content:space-between;font-size:11.5px;color:#9d174d">
                      <span style="font-weight:600">${b.lbl}</span>
                      <span>${b.val}%</span>
                    </div>
                    <div class="cg-cy-bar-track">
                      <div class="cg-cy-bar-fill" style="width:${Math.max(0, Math.min(100, b.val))}%;background:${b.grad}"></div>
                    </div>
                  </div>
                `).join("")}

                <!-- Tug-of-war: Arousal vs Rationality -->
                <div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.78);border:1px solid rgba(244,114,182,0.34);display:grid;gap:5px;margin-top:2px">
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px">
                    <span style="font-weight:700;color:#be185d">悸动想要 ${aroVal}%</span>
                    <span style="font-size:10.5px;font-weight:600;color:${margin > 0 ? "#2563eb" : "#e11d48"}">${margin > 0 ? `理智压制 +${margin}%` : `理智失守 ${margin}%`}</span>
                    <span style="font-weight:700;color:#2563eb">理智 ${ratVal}%</span>
                  </div>
                  <div class="cg-cy-bar-track" style="height:10px;background:linear-gradient(90deg,rgba(244,114,182,0.22),rgba(96,165,250,0.22))">
                    <div class="cg-cy-bar-fill" style="width:${Math.max(0, Math.min(100, aroVal))}%;background:linear-gradient(90deg,#f472b6,#e11d48)"></div>
                    <div class="cg-cy-cap-mark" style="left:${Math.max(2, Math.min(98, ratVal))}%;background:#2563eb;width:3px" title="当前理智防线 ${ratVal}%"></div>
                  </div>
                </div>
              </div>

              ${itm.note ? `<div style="font-size:11px;color:#be185d;background:rgba(255,255,255,0.75);padding:5px 8px;border-radius:8px;border:1px dashed rgba(244,114,182,0.45)">${esc(itm.note)}</div>` : ""}

              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-top:2px">
                <button type="button" class="cg-cy-act-btn" data-cg-intimate-act="warm_care">暖腹热饮</button>
                <button type="button" class="cg-cy-act-btn" data-cg-intimate-act="fresh_care">清爽护理</button>
                <button type="button" class="cg-cy-act-btn pri" data-cg-intimate-act="cool_down">一键冷静</button>
                ${itm.inCooldown ? `<button type="button" class="cg-cy-act-btn" data-cg-intimate-act="clear_cooldown" style="font-size:11px">解除冷却</button>` : ""}
              </div>
            </div>

            <div class="cg-cy-card">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
                <strong style="font-size:13px;color:#9d174d;white-space:nowrap">理智 × 悸动 · 自然节律约束</strong>
                <span class="cg-cy-pill" style="white-space:nowrap">内核 ${esc(st.models?.kernel?.model || st.models?.plan?.model || "kernel")} 负责</span>
              </div>

              <label class="cg-cy-toggle">
                <span>启用理智防线（理智 &gt; 悸动时自动克制不发情）</span>
                <input type="checkbox" id="cgRestraintEnabled" ${rst.enabled !== false ? "checked" : ""} />
              </label>

              <label class="cg-cy-toggle">
                <span>生理期自动保护抑制（悸动上限 ≤ 25%，理智自动拉高）</span>
                <input type="checkbox" id="cgRestraintPeriod" ${rst.periodSuppression !== false ? "checked" : ""} />
              </label>

              <div style="display:grid;gap:7px">
                <div style="display:grid;grid-template-columns:82px 1fr;align-items:center;gap:8px">
                  <span style="font-size:11.5px;font-weight:600;color:#9d174d;white-space:nowrap">单轮升温上限</span>
                  <div class="cg-cy-seg">
                    ${[10, 15, 20].map((v) => `<button type="button" class="cg-cy-seg-btn ${Number(rst.maxStepPerTurn ?? 15) === v ? "is-active" : ""}" data-cg-rst-key="maxStepPerTurn" data-cg-rst-val="${v}">+${v}%</button>`).join("")}
                  </div>
                </div>
                <div style="display:grid;grid-template-columns:82px 1fr;align-items:center;gap:8px">
                  <span style="font-size:11.5px;font-weight:600;color:#9d174d;white-space:nowrap">事后平复冷却</span>
                  <div class="cg-cy-seg">
                    ${[[60, "1小时"], [120, "2小时"], [180, "3小时"], [360, "6小时"]].map(([v, t]) => `<button type="button" class="cg-cy-seg-btn ${Number(rst.cooldownMinutes ?? 180) === v ? "is-active" : ""}" data-cg-rst-key="cooldownMinutes" data-cg-rst-val="${v}">${t}</button>`).join("")}
                  </div>
                </div>
              </div>

              <div style="font-size:11px;line-height:1.5;color:#9d174d;opacity:0.86">
                长时间不见面会自然缓慢攒思念与悸动，但独立「理智防线」会稳稳压住冲动（不影响情绪七轴兼容）；由「内核 (kernel)」在私聊与持续思考中联动调节理智与悸动，泡澡/画画/事后会自动恢复理智。
              </div>
            </div>
          </div>
        </div>
      `;
    };

    const isCabinTab = C.worldSubTab !== "portrait" && C.worldSubTab !== "cycle";

    return `
      <div class="cg-world-studio ${C.worldWide ? "is-world-wide" : ""}">
        <!-- Left: Brain-Controlled Complete 16-Bit Seaside Cabin / Portrait / Cycle -->
        <section class="card cg-world-pane">
          <div class="cg-world-hud">
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0">
              <div class="tv-subtabs" style="margin-right:2px">
                <button type="button" class="btn ${isCabinTab ? "pri" : ""}" data-cg-wtab="cabin" style="padding:3px 10px;font-size:11.5px">海边小屋</button>
                <button type="button" class="btn ${C.worldSubTab === "portrait" ? "pri" : ""}" data-cg-wtab="portrait" style="padding:3px 10px;font-size:11.5px">人物立绘</button>
                <button type="button" class="btn ${C.worldSubTab === "cycle" ? "pri" : ""}" data-cg-wtab="cycle" style="padding:3px 10px;font-size:11.5px;${C.worldSubTab === "cycle" ? "background:linear-gradient(135deg,#f472b6,#ec4899);border-color:#db2777;color:#fff" : "border-color:rgba(244,114,182,0.45);color:#f9a8d4"}">生理期</button>
              </div>
              ${isCabinTab ? `
                <span class="tv-tag" id="cgWLoc" style="color:#7dd3fc">${esc(wSnap.zone)}</span>
                <span class="tv-tag" id="cgWTime" style="color:#fde68a">${esc(wSnap.timePeriod)} · ${esc(wSnap.weather)}</span>
                <span class="tv-tag ${wSnap.brainThinking ? "cg-brain-thinking" : ""}" id="cgWBrainBadge" style="color:#a7f3d0">${wSnap.brainThinking ? "大脑思考中…" : "大脑直控中"}</span>
              ` : ""}
            </div>
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
              ${isCabinTab ? `
                <button type="button" class="btn pri" id="cgWThinkBtn" style="padding:3px 9px;font-size:11px" title="立刻唤醒大模型大脑决定下一个动作">立即思考</button>
                <button type="button" class="btn ${bAuto ? "pri" : ""}" id="cgWAutoBtn" style="padding:3px 8px;font-size:11px" title="开启后由大脑自主决定下一步行动">自动托管:${bAuto ? "开" : "关"}</button>
                <select id="cgWTimeSel" class="tv-input" style="height:26px;padding:0 6px;font-size:11px;width:auto" title="昼夜光影模式">
                  <option value="auto" ${tMode === "auto" ? "selected" : ""}>随现实昼夜</option>
                  <option value="day" ${tMode === "day" ? "selected" : ""}>白天</option>
                  <option value="sunset" ${tMode === "sunset" ? "selected" : ""}>晚霞</option>
                  <option value="night" ${tMode === "night" ? "selected" : ""}>星夜</option>
                </select>
                <button type="button" class="btn" id="cgWSoundBtn" style="padding:3px 7px;font-size:11px" title="开关像素敲字按键音">${sOn ? "音效:开" : "音效:关"}</button>
              ` : C.worldSubTab === "portrait" ? `
                <label class="btn pri" style="padding:3px 10px;font-size:11px;cursor:pointer;margin:0">
                  ${C.portraitUploading ? "上传中…" : "替换立绘"}
                  <input type="file" id="cgPortraitFile" accept="image/*" style="display:none" ${C.portraitUploading ? "disabled" : ""} />
                </label>
                <a class="btn" href="/api/cognita/portrait/image?t=${C.portraitVer}" target="_blank" style="padding:3px 9px;font-size:11px;text-decoration:none">高清原图</a>
              ` : `
                <span class="tv-tag" style="color:#f9a8d4;border-color:rgba(244,114,182,0.45)">${esc(wSnap.cyclePhaseLabel || "卵泡期")} · 第${wSnap.cycleDay || 10}天</span>
              `}
              <button type="button" class="btn" id="cgWWideBtn" style="padding:3px 8px;font-size:11px">${C.worldWide ? "显示手机" : "大屏展示"}</button>
            </div>
          </div>

          ${C.worldSubTab === "cycle" ? renderCycleSubpage() : C.worldSubTab === "portrait" ? `
            ${(() => { ensureCycleStyles(); return ""; })()}
            <div style="display:grid;gap:8px;padding:4px 0 2px">
              <div class="cg-pt-frame">
                <a href="/api/cognita/portrait/image?t=${C.portraitVer}" target="_blank" title="点击查看高清原图" style="display:flex;align-items:center;justify-content:center;width:100%;height:100%">
                  <img src="/api/cognita/portrait/image?t=${C.portraitVer}" alt="${esc(agentName)}全身官方立绘" style="max-height:500px;max-width:100%;width:auto;height:auto;object-fit:contain;border-radius:10px;box-shadow:0 12px 32px rgba(2,12,27,0.45)" />
                </a>
                <span class="tv-tag" style="position:absolute;top:10px;left:10px;background:rgba(15,23,42,0.78);color:#34d399;border-color:rgba(52,211,153,0.45)">官方外观基准</span>
                <span class="tv-tag" style="position:absolute;top:10px;right:10px;background:rgba(15,23,42,0.78);color:${domMeta.color}">${domMeta.label} ${domVal}</span>
              </div>
              <div class="cg-pt-strip">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <strong style="color:#fff">${esc(agentName)}</strong>
                  <span class="muted">海蓝渐变长发 · 赤红瞳 · 鲸鱼尾</span>
                  <span class="tv-tag" style="color:#7dd3fc">${esc(wSnap.zone)}</span>
                  <span class="tv-tag" style="color:#f9a8d4">${esc(wSnap.cyclePhaseLabel || "卵泡期")} 第${wSnap.cycleDay || 10}天</span>
                </div>
                <span class="muted" style="font-size:11px">生图与换装均以此立绘为唯一基准</span>
              </div>
            </div>
          ` : `
            <div class="cg-world-canvas-wrap">
              <canvas id="cgWorldCanvas"></canvas>
            </div>

            <div class="cg-world-quickbar" id="cgWQuickBar">
              <span class="muted" style="font-size:11px;margin-right:2px">🎯 引导互动：</span>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="water_dispenser">💧 喝水</button>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="dining_table">🍱 吃饭</button>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="kitchen">🧊 冰箱</button>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="toilet">🚽 卫生间</button>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="bath">🛁 泡澡</button>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="aquarium">🐠 看鱼</button>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="pc_desk">💻 电脑</button>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="sofa">🛋️ 沙发</button>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="tv">📺 看电视</button>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="easel">🎨 画画</button>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="bed">🛏️ 睡觉</button>
              <button type="button" class="btn cg-wq-btn" data-cg-wspot="foyer">🚪 玄关</button>
            </div>
          `}

          ${isCabinTab ? `
          <div class="cg-world-footer">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;flex:1">
              <span id="cgWBrainState" style="font-weight:700;color:#38bdf8">🧠 大脑控制</span>
              <span class="muted" id="cgWAct" style="color:#cbd5e1">${esc(wSnap.action)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:8px;font-size:11px;flex-wrap:wrap">
              <span style="color:${domMeta.color}">情绪:${domMeta.label}</span>
              <span id="cgWHunger" style="color:#fde68a">饱腹:${wSnap.hunger ?? 84}%</span>
              <span id="cgWThirst" style="color:#38bdf8">水分:${wSnap.thirst ?? 82}%</span>
              <span id="cgWBladder" style="color:#c4b5fd">如厕:${wSnap.bladder ?? 85}%</span>
              <span id="cgWHygiene" style="color:#67e8f9">清洁:${wSnap.hygiene ?? 88}%</span>
              <span id="cgWEnergy" style="color:#a7f3d0">精力:${wSnap.energy}%</span>
            </div>
          </div>

          <div class="cg-world-outfit" id="cgWOutfitBox" style="margin-top:6px;padding:8px 10px;border-radius:8px;background:rgba(15,23,42,0.56);border:1px solid rgba(56,189,248,0.2);display:grid;gap:6px">
            ${(() => {
              const o = wSnap.outfit || {};
              const slots = [
                ["top", "上衣"], ["bottom", "下衣"], ["bra", "内衣"], ["panties", "内裤"],
                ["socks", "袜子"], ["shoes", "鞋子"], ["accessories", "配饰"],
              ];
              const locked = Number(o.lockedUntil || 0) > Date.now();
              return `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;flex:1">
                    <strong style="font-size:11.5px;color:#7dd3fc">当前穿搭</strong>
                    <span class="tv-tag" id="cgWOutfitMode" style="font-size:10.5px;color:${locked ? "#f472b6" : "#a7f3d0"}">${locked ? "主人指定锁定" : "作息自动换装"}</span>
                    <div id="cgWOutfitChips" style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px;color:#cbd5e1">
                      ${slots.map(([k, lbl]) => `<span style="padding:1px 6px;border-radius:5px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.18)"><span class="muted">${lbl}:</span> ${esc(o[k] || "加载中")}</span>`).join("")}
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;gap:5px">
                    <button type="button" class="btn" id="cgWOutfitDaily" style="padding:2px 7px;font-size:10.5px">日常</button>
                    <button type="button" class="btn" id="cgWOutfitSleep" style="padding:2px 7px;font-size:10.5px">睡衣</button>
                    <button type="button" class="btn ${C.outfitEditOpen ? "pri" : ""}" id="cgWOutfitToggle" style="padding:2px 8px;font-size:10.5px">${C.outfitEditOpen ? "收起编辑" : "编辑7项"}</button>
                  </div>
                </div>
                ${C.outfitEditOpen ? `
                  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:6px;padding-top:6px;border-top:1px solid rgba(56,189,248,0.16)">
                    ${slots.map(([k, lbl]) => `<label class="tv-field" style="gap:2px"><span style="font-size:10.5px">${lbl}</span><input class="tv-input" data-cg-outfit-slot="${k}" value="${esc(o[k] || "")}" style="height:26px;font-size:11.5px;padding:2px 7px" /></label>`).join("")}
                  </div>
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                    <span class="muted" style="font-size:11px">${esc(o.note || "聊天中让 Gemini 换装或脱衣会自动更新这 7 项")}</span>
                    <div style="display:flex;gap:6px">
                      <button type="button" class="btn" id="cgWOutfitUnlock" style="padding:2px 8px;font-size:11px">恢复自动换装</button>
                      <button type="button" class="btn pri" id="cgWOutfitSave" style="padding:2px 10px;font-size:11px">保存穿搭</button>
                    </div>
                  </div>
                ` : ""}
              `;
            })()}
          </div>
          ` : ""}
        </section>

        <!-- Right: WhaleOS Smartphone + Chat Composer -->
        <aside class="cg-world-side">
          <div class="cg-phone-chassis">
            <div class="cg-phone-status">
              <span class="cg-ph-time">${clockStr}</span>
              <button type="button" class="cg-phone-island" data-cg-pscr="thoughts" title="查看实时内心独白">
                <span class="cg-island-dot" style="background:${domMeta.color}"></span>
                <span class="cg-island-txt">${domMeta.label} ${domVal}</span>
                <span class="cg-notch-cam"></span>
              </button>
              <span class="cg-ph-sig">5G · 98%</span>
            </div>

            <div class="cg-phone-screen">
              ${C.phoneScreen === "home" ? `
                <div class="cg-ph-home">
                  <div class="cg-ph-wallpaper-glow"></div>
                  <div class="cg-ph-hero-clock">
                    <div class="cg-ph-clock-big">${clockStr}</div>
                    <div class="cg-ph-date-sub">${nowD.getMonth() + 1}月${nowD.getDate()}日 ${wk} · WhaleOS</div>
                  </div>

                  <!-- Live Mood & Thought Glass Widget -->
                  <button type="button" class="cg-ph-widget is-mood" data-cg-pscr="thoughts">
                    <div class="cg-w-head">
                      <img src="${esc(avatarUrl())}" class="cg-w-ava" alt="" />
                      <div style="flex:1;min-width:0;text-align:left">
                        <div class="cg-w-title">${esc(agentName)} · <span style="color:${domMeta.color}">${domMeta.label} ${domVal}</span></div>
                        <div class="cg-w-bar"><span style="width:${domVal}%;background:${domMeta.color}"></span></div>
                      </div>
                      <span class="cg-w-pill">在线</span>
                    </div>
                    <div class="cg-w-thought">${esc((lastTrace?.summary || "安静待在手机里等主人来找我~").slice(0, 56))}</div>
                  </button>

                  <!-- Latest Moment / Footprint Glass Widget -->
                  <button type="button" class="cg-ph-widget is-mom" data-cg-pscr="moments">
                    <div class="cg-w-meta">
                      <span>✨ 最新动态与见闻</span>
                      <span>${latestMom ? fmtTime(latestMom.at) : "刚更新"}</span>
                    </div>
                    <div class="cg-w-snip">${esc(latestMom ? (latestMom.title ? `《${latestMom.title}》` : latestMom.text).slice(0, 54) : "还没有发过说说，点进空间看看~")}</div>
                  </button>

                  <!-- 5 Crisp SVG Glass App Icons -->
                  <div class="cg-app-grid">
                    <button type="button" class="cg-app-btn" data-cg-pscr="qq_chat">
                      <span class="cg-app-ico is-qq">${PHONE_SVG.qq}<i class="cg-app-dot"></i></span>
                      <span>QQ 聊天</span>
                    </button>
                    <button type="button" class="cg-app-btn" data-cg-pscr="moments">
                      <span class="cg-app-ico is-mom">${PHONE_SVG.moments}${moments.length ? `<em class="cg-app-badge">${Math.min(99, moments.length)}</em>` : ""}</span>
                      <span>空间动态</span>
                    </button>
                    <button type="button" class="cg-app-btn" data-cg-pscr="browser">
                      <span class="cg-app-ico is-brw">${PHONE_SVG.browser}</span>
                      <span>浏览器</span>
                    </button>
                    <button type="button" class="cg-app-btn" data-cg-pscr="loops">
                      <span class="cg-app-ico is-loop">${PHONE_SVG.loops}${activeLoops.length ? `<em class="cg-app-badge">${activeLoops.length}</em>` : ""}</span>
                      <span>备忘约定</span>
                    </button>
                  </div>

                  <!-- Frosted-Glass Bottom Dock -->
                  <div class="cg-ph-dock">
                    <button type="button" class="cg-dock-ico is-qq" data-cg-pscr="qq_chat" title="QQ 聊天">${PHONE_SVG.qq}</button>
                    <button type="button" class="cg-dock-ico is-mom" data-cg-pscr="moments" title="空间动态">${PHONE_SVG.moments}</button>
                    <button type="button" class="cg-dock-ico is-brw" data-cg-pscr="browser" title="联网浏览器">${PHONE_SVG.browser}</button>
                    <button type="button" class="cg-dock-ico is-thk" data-cg-pscr="thoughts" title="实时思考流">${PHONE_SVG.thoughts}</button>
                  </div>
                </div>
              ` : C.phoneScreen === "qq_chat" ? `
                <div class="cg-ph-app">
                  <div class="cg-ph-appbar">
                    <button type="button" class="cg-ph-back" data-cg-pscr="home">‹ 桌面</button>
                    <div style="text-align:center;min-width:0">
                      <div style="font-weight:800;font-size:13px;color:#fff">👤 ${esc(ownerName)} (${esc(st.addressing?.primary || "主人")})</div>
                      <div style="font-size:10px;color:${C.boot?.qqOnline ? "#34d399" : "#fbbf24"}">${C.chatBusy ? "● 我正在组织回复…" : (C.boot?.qqOnline ? "● QQ已连通 · 特别关心" : "○ QQ未连接 · 仅本地手机记录")}</div>
                    </div>
                    <button type="button" class="cg-ph-back" data-cg-pscr="moments">动态 ✨</button>
                  </div>
                  <div class="cg-ph-chat-body" id="cgChatLog">
                    ${C.chatHistory.map((m) => {
                      // Her Phone POV: assistant (小鲸鱼) is on the RIGHT (is-me), user (主人) is on the LEFT (is-her)
                      const isWhale = m.role === "assistant";
                      const ch = String(m.channel || "");
                      const deliveryTag = isWhale
                        ? (ch === "qq" || ch === "cognita-proactive-qq"
                          ? `<span style="color:#34d399">✓ 已发QQ</span>`
                          : (ch === "cognita-proactive-local" || ch === "cognita-web" || ch === "cognita-proactive"
                            ? `<span style="color:#fbbf24">📱 未连QQ·仅本地</span>`
                            : ""))
                        : "";
                      return `
                        <div class="cg-qq-row ${isWhale ? "is-me" : "is-her"}">
                          ${!isWhale ? `<div class="cg-qq-ava is-me-txt" title="${esc(ownerName)}">${esc(ownerName.slice(0, 1))}</div>` : ""}
                          <div class="cg-qq-bub-wrap">
                            <div class="cg-qq-meta">${isWhale ? `${esc(agentName)} (我)` : `${esc(ownerName)} (主人)`} · ${fmtTime(m.at)}${m.genSec ? ` · ${esc(m.genSec)}s` : ""}${deliveryTag ? ` · ${deliveryTag}` : ""}${m.eid ? ` ${isWhale ? `<button type="button" class="cg-qq-spk" data-cg-regen="${esc(m.eid)}" title="重新生成此回复">🔄</button>` : ""}<button type="button" class="cg-qq-spk" data-cg-editmsg="${esc(m.eid)}" title="编辑此消息">✏</button><button type="button" class="cg-qq-spk" data-cg-pinmsg="${esc(m.eid)}" style="${m.pinned ? "color:#fbbf24" : ""}" title="${m.pinned ? "取消置顶" : "置顶记忆"}">📌</button><button type="button" class="cg-qq-spk" data-cg-delmsg="${esc(m.eid)}" title="删除此消息">🗑</button>` : ""}${isWhale ? ` <button type="button" class="cg-qq-spk" data-cg-speak="${esc(m.text.slice(0, 260))}" title="语音朗读">🔊</button>` : ""}</div>
                            ${(isWhale ? String(m.text || "").split(/\n+/).map((x) => x.trim()).filter(Boolean) : [String(m.text || "")]).map((seg) => `<div class="cg-qq-bub ${isWhale ? "is-me" : "is-her"}">${esc(seg)}</div>`).join("")}
                            ${m.sticker?.url ? `<img src="${esc(stickerUrl(m.sticker.url))}" class="cg-qq-stk" alt="" />` : ""}
                          </div>
                          ${isWhale ? `<img class="cg-qq-ava" src="${esc(avatarUrl())}" alt="${esc(agentName)}" />` : ""}
                        </div>`;
                    }).join("") || `<div class="muted" style="text-align:center;padding:30px;font-size:12px">还没有和主人的聊天记录哦~</div>`}
                  </div>
                  <div class="cg-ph-readonly-bar" style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                    <span>${C.boot?.qqOnline ? `✓ QQ 已连通 · ${esc(agentName)}的手机与真 QQ 实时同步` : `⚠ QQ 未连接 · ${esc(agentName)}知晓消息未发到主人 QQ，仅存于本机`}</span>
                    ${C.boot?.qqOnline ? `<button type="button" class="btn" style="padding:1px 7px;font-size:10px" id="cgPhSyncNow">🔄 同步</button>` : `<button type="button" class="btn pri" style="padding:1px 7px;font-size:10px" id="cgPhConnectQQ">🔗 连接QQ</button>`}
                  </div>
                </div>
              ` : C.phoneScreen === "moments" ? `
                <div class="cg-ph-app">
                  <div class="cg-ph-appbar">
                    <button type="button" class="cg-ph-back" data-cg-pscr="home">‹ 桌面</button>
                    <strong style="color:#fff;font-size:13px">✨ QQ 空间动态</strong>
                    <button type="button" class="cg-ph-back" id="cgPostMoment" ${C.phoneBusy ? "disabled" : ""}>${C.phoneBusy ? "写中…" : "+ 发说说"}</button>
                  </div>
                  <div class="cg-ph-scroll">
                    <div class="cg-qzone-cover">
                      <img src="${esc(avatarUrl())}" alt="" />
                      <div>
                        <div style="font-weight:900;font-size:13.5px;color:#fff">${esc(agentName)}的秘密空间</div>
                        <div style="font-size:10.5px;color:#bae6fd">独立个人见闻层 · 已记录 ${moments.length} 条足迹</div>
                      </div>
                    </div>
                    ${moments.slice(0, 30).map((e) => `
                      <div class="cg-mom-card">
                        <div style="display:flex;align-items:center;gap:8px;margin-bottom:5px">
                          <img src="${esc(avatarUrl())}" style="width:28px;height:28px;border-radius:50%;object-fit:cover" alt="" />
                          <div style="flex:1;min-width:0">
                            <div style="font-weight:700;font-size:12px;color:#fff">${esc(agentName)} <span class="tv-tag" style="font-size:10px">${e.kind === "moment" ? "动态" : e.kind === "search" ? "搜索" : "阅读"}</span></div>
                            <div style="font-size:10px;color:#94a3b8">${fmtTime(e.at)}</div>
                          </div>
                        </div>
                        ${e.title ? `<div style="font-weight:700;color:#7dd3fc;font-size:12px;margin-bottom:3px">${esc(e.title)}</div>` : ""}
                        <div style="font-size:12px;color:#e2e8f0;line-height:1.55">${esc(String(e.text || "").replace(/&(?:ensp|emsp|nbsp);/gi, " "))}</div>
                        ${e.sticker ? `<img src="${esc(stickerUrl(e.sticker))}" style="max-width:84px;border-radius:6px;margin-top:6px" alt="" />` : ""}
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;font-size:10.5px;color:#64748b">
                          <span>来自 WhaleOS</span>
                          <button type="button" class="btn" style="padding:1px 7px;font-size:11px;${e.liked ? "color:#fb7185;border-color:#fb7185" : ""}" data-cg-like="${e.at}">${e.liked ? "♥" : "♡"} ${e.likes || 0}</button>
                        </div>
                      </div>`).join("") || `<div class="muted" style="text-align:center;padding:24px;font-size:12px">点右上角「+ 发说说」让她发一条动态吧</div>`}
                  </div>
                </div>
              ` : C.phoneScreen === "browser" ? `
                <div class="cg-ph-app">
                  <div class="cg-ph-appbar">
                    <button type="button" class="cg-ph-back" data-cg-pscr="home">‹ 桌面</button>
                    <strong style="color:#fff;font-size:13px">🌐 联网浏览器</strong>
                    <span style="width:36px"></span>
                  </div>
                  <div style="display:flex;gap:5px;padding:7px 9px;background:rgba(8,16,36,0.92);border-bottom:1px solid rgba(56,189,248,0.22)">
                    <input id="cgSearchInp" class="tv-input" style="flex:1;height:28px;font-size:12px" value="${esc(C.searchQuery)}" placeholder="搜索 B站/游戏/短剧/新闻…" />
                    <button type="button" class="btn pri" style="padding:2px 9px;font-size:11.5px" id="cgSearchBtn" ${C.phoneBusy ? "disabled" : ""}>搜</button>
                  </div>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;padding:6px 9px 2px">
                    ${["今日B站热榜", "AI科技新动态", "高分治愈番剧", "热门短剧"].map((kw) => `<button type="button" class="cg-ph-chip" data-cg-rekw="${esc(kw)}">${esc(kw)}</button>`).join("")}
                  </div>
                  <div class="cg-ph-scroll">
                    ${C.browsePage ? `
                      <div class="cg-mom-card" style="border-color:#38bdf8">
                        <div style="display:flex;justify-content:space-between;gap:6px;margin-bottom:5px">
                          <strong style="color:#7dd3fc;font-size:12px">${esc(C.browsePage.title)}</strong>
                          <button type="button" class="btn" style="padding:1px 6px;font-size:10.5px" id="cgCloseBrowse">返回</button>
                        </div>
                        <div style="font-size:11.5px;color:#cbd5e1;line-height:1.6;white-space:pre-wrap">${esc(C.browsePage.content)}</div>
                      </div>` : ""}
                    ${(C.searchResults || []).map((r) => `
                      <div class="cg-mom-card">
                        <div style="font-weight:700;color:#7dd3fc;font-size:12px">${esc(r.title)}</div>
                        <div style="font-size:11px;color:#94a3b8;margin:3px 0">${esc(r.snippet)}</div>
                        <button type="button" class="btn" style="padding:2px 8px;font-size:11px" data-cg-browse="${esc(r.url)}">📖 阅读并记入见闻</button>
                      </div>`).join("") || (!C.browsePage ? `<div class="muted" style="text-align:center;padding:22px;font-size:11.5px">点击上方热词或输入关键词搜索，见闻自动写入她的独立见闻层。</div>` : "")}
                  </div>
                </div>
              ` : C.phoneScreen === "loops" ? `
                <div class="cg-ph-app">
                  <div class="cg-ph-appbar">
                    <button type="button" class="cg-ph-back" data-cg-pscr="home">‹ 桌面</button>
                    <strong style="color:#fff;font-size:13px">📅 备忘与约定</strong>
                    <button type="button" class="cg-ph-back" data-cg-go="cognita_memory">管理</button>
                  </div>
                  <div class="cg-ph-scroll">
                    ${activeLoops.map((l) => `
                      <div class="cg-mom-card" style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                        <div style="min-width:0">
                          <div style="font-weight:700;color:#fff;font-size:12.5px">${esc(l.text)}</div>
                          <div style="font-size:10.5px;color:#94a3b8;margin-top:2px">${fmtTime(l.createdAt)}${l.dueAt ? ` · 到期 ${fmtTime(l.dueAt)}` : ""}</div>
                        </div>
                        <button type="button" class="btn pri" style="padding:2px 7px;font-size:10.5px" data-cg-phloop="${esc(l.id)}">✓ 完成</button>
                      </div>`).join("") || `<div class="muted" style="text-align:center;padding:28px;font-size:12px">当前没有未了结约定，聊到「明天/记得/说好」会自动记在这里~</div>`}
                  </div>
                </div>
              ` : `
                <div class="cg-ph-app">
                  <div class="cg-ph-appbar">
                    <button type="button" class="cg-ph-back" data-cg-pscr="home">‹ 桌面</button>
                    <strong style="color:#fff;font-size:13px">🧠 实时思考流</strong>
                    <span style="width:36px"></span>
                  </div>
                  <div class="cg-ph-scroll">
                    ${thoughts.map((t) => `
                      <div class="cg-mom-card">
                        <div style="display:flex;justify-content:space-between;font-size:10.5px;color:#94a3b8">
                          <span class="tv-tag">${esc(t.dominantMood || "认知")}</span>
                          <span>${fmtTime(t.at)}</span>
                        </div>
                        <div style="font-size:12px;color:#e2e8f0;margin-top:4px">${esc(t.summary || "")}</div>
                      </div>`).join("")}
                  </div>
                </div>
              `}
            </div>

            <button type="button" class="cg-phone-homebar" data-cg-pscr="home" title="返回手机主桌面">
              <span></span>
            </button>
          </div>

          <div class="card cg-side-composer">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
              <strong style="font-size:12px">💬 给${esc(agentName)}发消息</strong>
              <div style="display:flex;gap:5px;align-items:center">
                <select id="cgChatModel" class="tv-input" style="height:24px;padding:0 6px;font-size:11px;max-width:145px" title="主对话模型">
                  ${models.map((m) => `<option value="${esc(m)}" ${m === mainModel ? "selected" : ""}>${esc(m)}</option>`).join("")}
                </select>
                <button type="button" class="btn" id="cgChatImgBtn" style="padding:2px 7px;font-size:11px" title="上传图片或 Ctrl+V 粘贴截图">🖼${C.pendingImages.length ? ` (${C.pendingImages.length})` : ""}</button>
              </div>
              <input type="file" id="cgChatImgInput" accept="image/*" multiple style="display:none" />
            </div>
            ${C.pendingImages.length ? `
              <div style="display:flex;gap:6px;flex-wrap:wrap;padding:4px 0">
                ${C.pendingImages.map((src, idx) => `
                  <div style="position:relative;width:44px;height:44px;border-radius:6px;overflow:hidden;border:1px solid rgba(56,189,248,0.45)">
                    <img src="${esc(src)}" alt="" style="width:100%;height:100%;object-fit:cover" />
                    <button type="button" data-cg-rmimg="${idx}" style="position:absolute;top:0;right:0;background:rgba(15,23,42,0.85);color:#fda4af;border:none;font-size:10px;line-height:1;padding:2px 4px;cursor:pointer">×</button>
                  </div>`).join("")}
              </div>` : ""}
            <div style="display:flex;gap:6px">
              <textarea id="cgChatInput" rows="2" class="tv-input" style="flex:1;min-height:42px;resize:none;font-size:12px" placeholder="发消息给${esc(agentName)}（她在外面会先走到安全区再掏手机回你…）">${esc(C.chatInput)}</textarea>
              <button type="button" class="btn pri" id="cgChatSend" style="align-self:stretch" ${C.chatBusy ? "disabled" : ""}>${C.chatBusy ? "敲字中" : "发送"}</button>
            </div>
            <div class="tv-bar-wrap" style="gap:4px">
              <button class="btn ${C.phoneScreen === "home" ? "pri" : ""}" style="padding:2px 7px;font-size:11px" data-cg-pscr="home">🏠 桌面</button>
              <button class="btn ${C.phoneScreen === "qq_chat" ? "pri" : ""}" style="padding:2px 7px;font-size:11px" data-cg-pscr="qq_chat">💬 QQ</button>
              <button class="btn ${C.phoneScreen === "moments" ? "pri" : ""}" style="padding:2px 7px;font-size:11px" data-cg-pscr="moments">✨ 动态</button>
              <button class="btn ${C.phoneScreen === "browser" ? "pri" : ""}" style="padding:2px 7px;font-size:11px" data-cg-pscr="browser">🌐 搜索</button>
              <button class="btn ${C.phoneScreen === "loops" ? "pri" : ""}" style="padding:2px 7px;font-size:11px" data-cg-pscr="loops">📅 约定</button>
              <button class="btn" style="padding:2px 7px;font-size:11px" data-cg-go="cognita_brain">🧠 智脑</button>
            </div>
          </div>

          ${lastTrace ? `
            <div class="card" style="padding:8px 10px;font-size:11.5px">
              <div style="color:#7dd3fc;font-weight:700;margin-bottom:2px">🧠 最新认知轨迹</div>
              <div class="muted">${esc(lastTrace.summary || "")}</div>
            </div>` : ""}
        </aside>
      </div>
    `;
  }

  /* ========================================================================
     3. 三层记忆工作台 (cognita_memory)
     ======================================================================== */
  function viewCognitaMemory() {
    if (!C.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载三层记忆库…</div>`; }
    const loops = C.boot?.openLoops || [];
    const activeLoops = loops.filter((l) => l.status === "open" || l.status === "overdue");
    const shownLoops = C.loopFilter === "all" ? loops : activeLoops;
    const filteredBeliefs = (C.beliefs || []).filter((b) => C.beliefFilter === "all" || b.status === C.beliefFilter);
    const vp = C.boot?.vectorProgress || { totalEvents: C.eventsData.total || 0, vectorizedEvents: 0, dim: 0, pct: 0 };
    const ve = C.boot?.vectorEngine || {};

    return `
      <div style="display:grid;grid-template-columns:minmax(0,1fr);gap:10px;min-width:0;max-width:100%">
        <div class="card" style="display:grid;grid-template-columns:minmax(0,1fr);gap:8px;min-width:0">
          <div class="tv-bar-wrap" style="justify-content:space-between">
            <div class="tv-subtabs">
              <button class="btn ${C.memTab === "events" ? "pri" : ""}" data-cg-mtab="events">① 事件层 (${C.eventsData.total || 0})</button>
              <button class="btn ${C.memTab === "beliefs" ? "pri" : ""}" data-cg-mtab="beliefs">③ 结论层 (${C.beliefs.length})</button>
              <button class="btn ${C.memTab === "loops" ? "pri" : ""}" data-cg-mtab="loops">⏳ 未了结 (${activeLoops.length})</button>
              <button class="btn ${C.memTab === "topics" ? "pri" : ""}" data-cg-mtab="topics">🧵 话题档案 (${C.topics.length})</button>
              <button class="btn ${C.memTab === "chapters" ? "pri" : ""}" data-cg-mtab="chapters">📖 回忆篇章 (${C.chapters.length})</button>
              <button class="btn ${C.memTab === "recall" ? "pri" : ""}" data-cg-mtab="recall">🔍 召回 & 摘要</button>
            </div>
            <button class="btn" data-cg-go="cognita_graph">🕸️ 在 3D 图谱中查看 →</button>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding-top:4px;border-top:1px solid rgba(56,189,248,0.18);font-size:12px">
            <span style="color:#7dd3fc;font-weight:700">⚡ 全量内存向量索引 (${ve.totalVectors ?? vp.vectorizedEvents ?? 0}条)</span>
            <div style="flex:1;min-width:140px;max-width:260px;height:7px;background:rgba(148,163,184,0.2);border-radius:999px;overflow:hidden">
              <div style="width:${Math.min(100, vp.pct || 0)}%;height:100%;background:linear-gradient(90deg,#38bdf8,#34d399)"></div>
            </div>
            <span class="muted">已向量化 ${vp.vectorizedEvents || 0} / ${vp.totalEvents || 0} (${vp.pct || 0}%${vp.dim ? ` · ${vp.dim}维 1-bit+Float32` : ""})</span>
            <button class="btn" style="padding:2px 9px;font-size:11px" id="cgVecBackfillBtn" ${C.vecBusy ? "disabled" : ""}>${C.vecBusy ? "向量化中…" : "⚡ 一键补全向量"}</button>
          </div>
        </div>

        ${C.memTab === "events" ? `
          <div class="card">
            <div class="tv-bar-wrap" style="margin-bottom:10px;justify-content:space-between">
              <div class="tv-bar-wrap">
                <input id="cgEvtQ" class="tv-input" style="max-width:220px" value="${esc(C.eventsQuery)}" placeholder="FTS5 全文检索双人对话…" />
                <button class="btn pri" id="cgEvtSearch">搜索</button>
                <select id="cgEvtDaySel" class="tv-input" style="width:auto;min-width:136px;height:30px;font-size:12px">
                  <option value="">📅 全部日期 (${C.calendarDays.length}天)</option>
                  ${C.calendarDays.map((d) => `<option value="${esc(d.day)}" ${C.eventsDay === d.day ? "selected" : ""}>${esc(d.day)} (${d.count}条)</option>`).join("")}
                </select>
                <button class="btn ${C.eventsSpeaker === "all" ? "pri" : ""}" style="padding:2px 8px;font-size:11px" data-cg-espk="all">全部</button>
                <button class="btn ${C.eventsSpeaker === "user" ? "pri" : ""}" style="padding:2px 8px;font-size:11px" data-cg-espk="user">👤 主人</button>
                <button class="btn ${C.eventsSpeaker === "assistant" ? "pri" : ""}" style="padding:2px 8px;font-size:11px" data-cg-espk="assistant">🐋 小鲸鱼</button>
                <span style="opacity:0.35">|</span>
                <button class="btn ${C.eventsScope === "all" ? "pri" : ""}" style="padding:2px 8px;font-size:11px" data-cg-escope="all">全来源</button>
                <button class="btn ${C.eventsScope === "private" ? "pri" : ""}" style="padding:2px 8px;font-size:11px" data-cg-escope="private">私聊</button>
                <button class="btn ${C.eventsScope === "group" ? "pri" : ""}" style="padding:2px 8px;font-size:11px" data-cg-escope="group">群聊</button>
                <button class="btn ${C.eventsScope === "game" ? "pri" : ""}" style="padding:2px 8px;font-size:11px" data-cg-escope="game">游戏</button>
                <button class="btn ${C.eventsPinnedOnly ? "pri" : ""}" style="padding:2px 8px;font-size:11px" id="cgEvtPinFilter">⭐ 核心置顶</button>
              </div>
              <button class="btn ${C.eventsDeletedOnly ? "pri" : ""}" style="padding:2px 8px;font-size:11px" id="cgEvtTrashToggle">🪦 ${C.eventsDeletedOnly ? "返回正常" : "回收站"}</button>
            </div>
            <div style="display:grid;gap:6px;max-height:58vh;overflow-y:auto">
              ${(C.eventsData.items || []).map((e) => {
                const isWhale = e.role === "assistant" || e.actor === "self";
                const spLabel = e.speakerTag || (isWhale ? "🐋 小鲸鱼" : `👤 ${C.boot?.settings?.ownerName || "小柒"}`);
                const srcScope = e.sourceScope || (e.domain === "game" || String(e.session || "").startsWith("game:") ? "game" : (String(e.session || "").startsWith("group:") ? "group" : "private"));
                const srcLabel = e.sourceLabel || (srcScope === "game" ? "游戏" : (srcScope === "group" ? "群聊" : "私聊"));
                const srcColor = srcScope === "game" ? "#34d399" : (srcScope === "group" ? "#fbbf24" : "#38bdf8");
                return `
                  <div class="tv-ledger-item" style="font-size:12.5px;border-left:3px solid ${e.pinned ? "#fbbf24" : (srcScope === "game" ? "#34d399" : (isWhale ? "#f472b6" : "#38bdf8"))}">
                    <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:4px">
                      <div class="tv-bar-wrap">
                        <span class="tv-tag" style="color:${srcColor};border-color:${srcColor}55">${esc(srcLabel)}</span>
                        <span class="tv-tag" style="color:${isWhale ? "#f9a8d4" : "#7dd3fc"}">${esc(spLabel)}</span>
                        ${e.pinned ? `<span class="tv-tag" style="color:#fbbf24;border-color:#fbbf24">⭐ 核心永不忘</span>` : ""}
                        <span class="muted" style="font-size:11px">${fmtTime(e.at)} · ${esc(e.eid)}</span>
                      </div>
                      <div class="tv-bar-wrap">
                        <button class="btn" style="padding:1px 7px;font-size:11px;${e.pinned ? "color:#fbbf24;border-color:#fbbf24" : ""}" data-cg-pin="${esc(e.eid)}:${e.pinned ? "0" : "1"}">${e.pinned ? "取消置顶" : "⭐ 置顶"}</button>
                        ${e.tombstoned
                          ? `<button class="btn pri" style="padding:1px 7px;font-size:11px" data-cg-restore="${esc(e.eid)}">↩ 恢复</button>`
                          : `<button class="btn" style="padding:1px 7px;font-size:11px;color:#fda4af" data-cg-tomb="${esc(e.eid)}">🪦 隐藏</button>`}
                      </div>
                    </div>
                    <div style="color:#e2e8f0;white-space:pre-wrap">${esc(e.text)}</div>
                  </div>`;
              }).join("") || `<div class="muted" style="padding:20px;text-align:center">暂无匹配事件</div>`}
            </div>
          </div>
        ` : C.memTab === "beliefs" ? `
          <div class="card">
            <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
              <div class="tv-subtabs">
                ${["all", "pending", "active", "superseded", "disputed"].map((st) => `<button class="btn ${C.beliefFilter === st ? "pri" : ""}" style="padding:3px 9px;font-size:11.5px" data-cg-bflt="${st}">${st === "all" ? "全部" : st === "pending" ? "待确认" : st === "active" ? "已生效" : st === "superseded" ? "已覆盖/驳回" : "争议"}</button>`).join("")}
              </div>
              <div class="tv-bar-wrap">
                <button class="btn" id="cgAuditBeliefsBtn" ${C.auditBeliefBusy ? "disabled" : ""}>${C.auditBeliefBusy ? "审查中…" : "🛡️ AI 自动审查并采纳"}</button>
                <button class="btn" id="cgExtractBeliefsBtn" ${C.extractBusy ? "disabled" : ""}>${C.extractBusy ? "提炼中…" : "🧠 AI 深度提炼结论与实体"}</button>
                <button class="btn pri" id="cgAddBelief">+ 手动添加生效结论</button>
              </div>
            </div>
            <div style="display:grid;gap:8px;max-height:58vh;overflow-y:auto">
              ${filteredBeliefs.map((b) => {
                const bid = b.bid || b.id;
                const byTag = b.reviewedBy === "ai-auto-approve" ? `<span class="tv-tag" style="color:#34d399;border-color:#34d399">🧠 AI自动采纳</span>` : (b.status === "active" && b.reviewedBy === "owner" ? `<span class="tv-tag" style="color:#38bdf8">👤 主人采纳</span>` : "");
                return `
                  <div class="tv-ledger-item">
                    <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:4px">
                      <div class="tv-bar-wrap">
                        <span class="tv-tag">${esc(b.status)}</span>
                        <span class="tv-tag">${esc(b.kind || "fact")}</span>
                        ${byTag}
                        ${b.supersedes ? `<span class="tv-tag" style="color:#fbbf24">演进替代</span>` : ""}
                        <strong style="color:#fff">${esc(b.predicate)}</strong>
                      </div>
                      <div class="tv-bar-wrap">
                        ${b.status === "active"
                          ? `<button class="btn" style="padding:2px 8px;font-size:11px;color:#fbbf24;border-color:#fbbf24" data-cg-brev="${esc(bid)}:pending">↩ 取消采纳</button>
                             <button class="btn" style="padding:2px 8px;font-size:11px;color:#fda4af" data-cg-brev="${esc(bid)}:reject">✕ 驳回</button>`
                          : b.status === "pending"
                            ? `<button class="btn pri" style="padding:2px 8px;font-size:11px" data-cg-brev="${esc(bid)}:approve">✅ 采纳生效</button>
                               <button class="btn" style="padding:2px 8px;font-size:11px;color:#fda4af" data-cg-brev="${esc(bid)}:reject">✕ 驳回</button>`
                            : `<button class="btn pri" style="padding:2px 8px;font-size:11px" data-cg-brev="${esc(bid)}:approve">✅ 重新采纳</button>
                               <button class="btn" style="padding:2px 8px;font-size:11px" data-cg-brev="${esc(bid)}:pending">↩ 退回待定</button>`}
                      </div>
                    </div>
                    <div class="muted" style="font-size:11.5px">证据边: ${esc((b.evidence || []).join(", ") || "无")} ${b.note ? ` · 备注: ${esc(b.note)}` : ""}</div>
                  </div>`;
              }).join("") || `<div class="muted" style="padding:20px;text-align:center">暂无该状态结论</div>`}
            </div>
          </div>
        ` : C.memTab === "topics" ? `
          <div style="display:grid;grid-template-columns:minmax(0,1fr);gap:10px;min-width:0">
            <div class="card">
              <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
                <div style="flex:1;min-width:220px">
                  <strong>🧵 独立话题档案槽（跨天/跨周满血唤醒 · 永不互相覆盖）</strong>
                  <div class="muted" style="font-size:11.5px">每个长话题独立建档：分段增量摘要绝不覆盖旧段，满 3 段自动滚动合并。隔一周再聊第一天的话题，瞬间唤醒全部设定与原话。</div>
                </div>
                <button class="btn pri" id="cgBuildTopicsBtn" ${C.topicsBusy ? "disabled" : ""}>${C.topicsBusy ? "归档合并中…" : "✨ 归档/合并近期对话到话题库"}</button>
              </div>
              <div style="display:grid;grid-template-columns:minmax(0,1fr);gap:9px;max-height:48vh;overflow-y:auto;min-width:0">
                ${(C.topics || []).map((tp) => `
                  <div class="tv-ledger-item" style="border-left:3px solid ${tp.pinned ? "#fbbf24" : "#ec4899"};display:grid;grid-template-columns:minmax(0,1fr);gap:6px;min-width:0">
                    <div class="tv-bar-wrap" style="justify-content:space-between">
                      <div class="tv-bar-wrap">
                        <strong style="color:#fff;font-size:13.5px">🧵 ${esc(tp.title)}</strong>
                        ${tp.pinned ? `<span class="tv-tag" style="color:#fbbf24;border-color:#fbbf24">📌 常驻挂载</span>` : ""}
                        <span class="tv-tag">累计 ${tp.turnCount} 轮</span>
                        <span class="muted" style="font-size:11px">活跃 ${fmtTime(tp.lastAt)}</span>
                      </div>
                      <div class="tv-bar-wrap">
                        <button class="btn" style="padding:1px 8px;font-size:11px;${tp.pinned ? "color:#fbbf24;border-color:#fbbf24" : ""}" data-cg-tppin="${esc(tp.tid)}:${tp.pinned ? "0" : "1"}">${tp.pinned ? "取消常驻" : "📌 常驻挂载"}</button>
                        <button class="btn" style="padding:1px 8px;font-size:11px" data-cg-tpedit="${esc(tp.tid)}">✏ 编辑</button>
                        <button class="btn" style="padding:1px 8px;font-size:11px" data-cg-tpcombine="${esc(tp.tid)}">🔗 合并</button>
                        <button class="btn" style="padding:1px 8px;font-size:11px" data-cg-tpmerge="${esc(tp.tid)}">🔄 立即合并</button>
                        <button class="btn" style="padding:1px 7px;font-size:11px;color:#fda4af" data-cg-tpdel="${esc(tp.tid)}">🗑</button>
                      </div>
                    </div>
                    <div style="font-size:12.5px;color:#e2e8f0;line-height:1.6">${esc(tp.summary)}</div>
                    ${tp.decisions?.length ? `<div style="font-size:11.5px;color:#7dd3fc"><strong>已敲定共识：</strong>${tp.decisions.map((d) => esc(d)).join(" · ")}</div>` : ""}
                    ${tp.keywords?.length ? `<div class="tv-bar-wrap">${tp.keywords.map((k) => `<span class="tv-tag" style="font-size:10px">#${esc(k)}</span>`).join("")}</div>` : ""}
                  </div>`).join("") || `<div class="muted" style="padding:24px;text-align:center">暂无独立话题档案，点击右上角「✨ 归档/合并近期对话到话题库」自动从历史对话梳理出独立话题~</div>`}
              </div>
            </div>
            ${(C.segments || []).length ? `
              <div class="card">
                <strong style="font-size:12.5px;color:#7dd3fc">📑 分段增量摘要流水 (${C.segments.length} 段 · 永不覆盖)</strong>
                <div style="display:grid;grid-template-columns:minmax(0,1fr);gap:5px;margin-top:6px;max-height:180px;overflow-y:auto;min-width:0">
                  ${C.segments.slice(0, 15).map((s) => `
                    <div class="tv-ledger-item" style="font-size:11.5px;padding:6px 8px">
                      <span class="tv-tag" style="color:${s.merged ? "#34d399" : "#fbbf24"}">${s.merged ? "✓ 已合并" : "⏳ 待合并"}</span>
                      <span class="muted">${fmtTime(s.endAt)} (${s.eventCount}条)</span>
                      <span style="color:#cbd5e1;margin-left:4px">${esc(s.summary.slice(0, 140))}</span>
                    </div>`).join("")}
                </div>
              </div>` : ""}
          </div>
        ` : C.memTab === "chapters" ? `
          <div class="card">
            <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
              <div>
                <strong>📖 回忆篇章层（Chapters · 10 万轮长程故事压缩）</strong>
                <div class="muted" style="font-size:11.5px">把每天/每个阶段的互动凝练成带关键词的故事篇章，同步连入 3D 图谱并在聊到旧事时召回。</div>
              </div>
              <button class="btn pri" id="cgBuildChaptersBtn" ${C.chaptersBusy ? "disabled" : ""}>${C.chaptersBusy ? "整理篇章中…" : "✨ 生成/补齐回忆篇章"}</button>
            </div>
            <div style="display:grid;gap:8px;max-height:58vh;overflow-y:auto">
              ${(C.chapters || []).map((ch) => `
                <div class="tv-ledger-item" style="border-left:3px solid #f59e0b">
                  <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:4px">
                    <div class="tv-bar-wrap">
                      <span class="tv-tag" style="color:#fbbf24">${esc(ch.dayStart)}</span>
                      <strong style="color:#fff">${esc(ch.title)}</strong>
                    </div>
                    <span class="muted" style="font-size:11px">${ch.turnCount} 条对话</span>
                  </div>
                  <div style="font-size:12.5px;color:#e2e8f0;line-height:1.55">${esc(ch.summary)}</div>
                  ${ch.keywords?.length ? `<div class="tv-bar-wrap" style="margin-top:6px">${ch.keywords.map((k) => `<span class="tv-tag" style="font-size:10.5px">#${esc(k)}</span>`).join("")}</div>` : ""}
                </div>`).join("") || `<div class="muted" style="padding:24px;text-align:center">暂无回忆篇章，点击右上角「✨ 生成/补齐回忆篇章」一键从历史对话凝练~</div>`}
            </div>
          </div>
        ` : C.memTab === "loops" ? `
          <div class="card">
            <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
              <div class="tv-subtabs">
                <button class="btn ${C.loopFilter === "active" ? "pri" : ""}" style="padding:3px 9px;font-size:11.5px" data-cg-lflt="active">进行中 (${activeLoops.length})</button>
                <button class="btn ${C.loopFilter === "all" ? "pri" : ""}" style="padding:3px 9px;font-size:11.5px" data-cg-lflt="all">全部历史 (${loops.length})</button>
              </div>
              <button class="btn" style="padding:3px 9px;font-size:11.5px;color:#fda4af" id="cgCleanLoopsBtn">🧹 清理已结案/过期</button>
            </div>
            <div class="tv-bar-wrap" style="margin-bottom:10px">
              <input id="cgNewLoopTxt" class="tv-input" style="flex:1" placeholder="添加新的未了结约定/待办（如：明天十点叫我起床）…" />
              <button class="btn pri" id="cgAddLoopBtn">+ 添加约定</button>
            </div>
            <div style="display:grid;gap:7px;max-height:56vh;overflow-y:auto">
              ${shownLoops.map((l) => {
                const stMap = { open: ["进行中", "#38bdf8"], overdue: ["已逾期", "#fbbf24"], done: ["已履行", "#34d399"], expired: ["已过期归档", "#94a3b8"], cancelled: ["已取消", "#fda4af"] };
                const [stLbl, stCol] = stMap[l.status] || [l.status, "#cbd5e1"];
                return `
                <div class="tv-ledger-item" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                  <div style="flex:1;min-width:200px">
                    <span class="tv-tag" style="color:${stCol};border-color:${stCol}">${esc(stLbl)}</span>
                    <strong style="color:#fff;margin-left:4px">${esc(l.text)}</strong>
                    <div class="muted" style="font-size:11px;margin-top:2px">创建：${fmtTime(l.createdAt)}${l.dueAt ? ` · 到期：${fmtTime(l.dueAt)}` : ""}${l.note ? ` · ${esc(l.note)}` : ""}</div>
                  </div>
                  <div class="tv-bar-wrap">
                    ${l.status !== "done" ? `<button class="btn pri" style="padding:2px 8px;font-size:11px" data-cg-loop="${esc(l.id)}:done">✅ 已履行</button>` : ""}
                    ${l.status !== "cancelled" ? `<button class="btn" style="padding:2px 8px;font-size:11px;color:#fda4af" data-cg-loop="${esc(l.id)}:cancelled">取消</button>` : ""}
                    <button class="btn" style="padding:2px 7px;font-size:11px;color:#94a3b8" data-cg-loopdel="${esc(l.id)}" title="彻底删除该约定">🗑 删除</button>
                  </div>
                </div>`;
              }).join("") || `<div class="muted" style="padding:20px;text-align:center">${C.loopFilter === "active" ? "当前没有未了结的进行中约定（超期/已完成事项已由内核自动归档）" : "暂无未了结事项"}</div>`}
            </div>
          </div>
        ` : `
          <div class="tv-split-2">
            <div class="card">
              <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
                <strong>🧪 三路召回实时调试器 (Path A + B + C + D时间轴)</strong>
                ${C.recallResult ? `<span class="tv-tag" style="color:${C.recallResult.vecUsed ? "#34d399" : "#94a3b8"}">${C.recallResult.vecUsed ? "● bge-m3 向量+关键词混合" : "○ 关键词+时间衰减模式"}</span>` : ""}
              </div>
              <div class="tv-bar-wrap" style="margin-bottom:8px">
                <input id="cgRecallQ" class="tv-input" style="flex:1" value="${esc(C.recallQuery)}" placeholder="输入一句模拟问题（如：12月14号聊了什么 / 上周聊了啥）…" />
                <button class="btn pri" id="cgRunRecall">运行三路召回</button>
              </div>
              ${C.recallResult ? `
                <div style="display:grid;gap:6px;max-height:46vh;overflow-y:auto">
                  ${C.recallResult.pathD ? `
                    <div class="tv-tag" style="color:#fbbf24;border-color:#fbbf24">Path D 时间轴定向回忆：${esc(C.recallResult.pathD.label)}（${esc(C.recallResult.pathD.dayStart)} ~ ${esc(C.recallResult.pathD.dayEnd)}）</div>
                    <div class="tv-ledger-item" style="font-size:12px;border-left:3px solid #fbbf24">
                      命中篇章 ${(C.recallResult.pathD.chapters || []).length} 个 · 活跃话题 ${(C.recallResult.pathD.topics || []).length} 个 · 原话采样 ${(C.recallResult.pathD.events || []).length} 条
                      ${(C.recallResult.pathD.chapters || []).map((c) => `<div style="margin-top:4px;color:#fde68a">📖 [${esc(c.dayStart)} ${esc(c.title)}] ${esc(c.summary.slice(0, 120))}</div>`).join("")}
                      ${(C.recallResult.pathD.events || []).slice(0, 4).map((e) => `<div style="margin-top:3px;color:#cbd5e1">[${esc(e.ts)} ${esc(e.author)}] ${esc(e.text.slice(0, 90))}</div>`).join("")}
                    </div>` : ""}
                  ${(C.recallResult.pathT?.topics || []).length ? `
                    <div class="tv-tag" style="color:#f472b6;border-color:#f472b6">Path T 跨周唤醒话题档案 (${C.recallResult.pathT.topics.length} 个)</div>
                    ${C.recallResult.pathT.topics.map((t) => `<div class="tv-ledger-item" style="font-size:12px;border-left:3px solid #ec4899"><strong style="color:#fff">🧵 ${esc(t.title)}</strong> <span class="tv-tag">${esc(t.reason || "唤醒")} · 累计 ${t.turnCount} 轮</span><div style="margin-top:3px;color:#e2e8f0">${esc(t.summary.slice(0, 180))}</div></div>`).join("")}` : ""}
                  <div class="tv-tag">Path A 查询召回 (${(C.recallResult.pathA || []).length} 条)</div>
                  ${(C.recallResult.pathA || []).map((x) => `<div class="tv-ledger-item" style="font-size:12px"><span class="tv-tag" style="color:#38bdf8">score ${x.score}</span> [${esc(x.author)}] ${esc(x.text)}</div>`).join("") || `<div class="muted" style="font-size:12px">无高相关历史命中</div>`}
                  <div class="tv-tag">Path B 热上下文滑窗 (近 ${C.recallResult.pathB?.recentHotCount || (C.recallResult.pathB?.recent6 || []).length} 条 · 未了结 ${(C.recallResult.pathB?.openLoops || []).length} · 结论 ${(C.recallResult.pathB?.activeBeliefs || []).length})</div>
                </div>` : `<div class="muted" style="font-size:12px">输入一句话点击「运行三路召回」，测试跨周话题唤醒（Path T）+ 混合向量召回（Path A）+ 热窗口（Path B）。</div>`}
            </div>
            <div class="card">
              <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
                <strong>📝 近期摘要（防吞约定保护 v5 §07.5）</strong>
                <button class="btn pri" id="cgRunDigestBtn" ${C.digestBusy ? "disabled" : ""}>${C.digestBusy ? "生成中…" : "立即生成摘要"}</button>
              </div>
              <pre class="tv-pre-box" style="max-height:46vh;white-space:pre-wrap">${esc(C.boot?.recentSummary?.text || C.boot?.recentSummary?.summary || "（暂无近期摘要，点击右上角立即整理）")}</pre>
            </div>
          </div>
        `}
      </div>
    `;
  }

  /* ========================================================================
     4. 3D 记忆图谱 (cognita_graph)
     ======================================================================== */
  function viewCognitaGraph() {
    if (!C.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载 3D 知识图谱…</div>`; }
    const gd = C.graphData || { nodes: [], edges: [], hotspots: [], islands: [] };
    const sel = C.graphSelected;

    return `
      <div class="cg-graph-layout">
        <div class="cg-graph-main">
          <div class="card tv-bar-wrap" style="justify-content:space-between;padding:8px 10px">
            <div class="tv-bar-wrap">
              <button class="btn ${C.graphFilter === "all" ? "pri" : ""}" style="padding:3px 9px;font-size:11.5px" data-cg-gflt="all">全部 (${gd.nodes.length})</button>
              <button class="btn ${C.graphFilter === "beliefs" ? "pri" : ""}" style="padding:3px 9px;font-size:11.5px" data-cg-gflt="beliefs">仅结论层</button>
              <button class="btn ${C.graphFilter === "islands" ? "pri" : ""}" style="padding:3px 9px;font-size:11.5px" data-cg-gflt="islands">孤岛 (${gd.islands.length})</button>
              <button class="btn ${C.graphFilter === "hotspots" ? "pri" : ""}" style="padding:3px 9px;font-size:11.5px" data-cg-gflt="hotspots">热点</button>
              <input id="cgGraphSearch" class="tv-input" style="width:160px;height:28px" value="${esc(C.graphSearch)}" placeholder="搜索节点…" />
              ${C.graphSearch ? `<button class="btn" style="padding:2px 7px;font-size:11px" id="cgGraphClearSearch" title="清空搜索">✕</button>` : ""}
            </div>
            <div class="tv-bar-wrap">
              <button class="btn" style="padding:3px 8px;font-size:11.5px" id="cgGraphPhysics">⏯ 物理/静止</button>
              <button class="btn" style="padding:3px 8px;font-size:11.5px" id="cgGraphReset">⟲ 重置视角</button>
            </div>
          </div>

          <div class="card cg-graph-canvas-wrap">
            ${C.graphError ? `<div class="empty" style="padding:48px 16px;display:grid;gap:10px;justify-items:center"><div style="color:#fb7185;font-weight:700">3D 图谱加载失败：${esc(C.graphError)}</div><button class="btn pri" id="cgGraphRetryBtn">🔄 重新加载星图</button></div>` : `<canvas id="cgGraphCanvas"></canvas>`}
            <div class="cg-graph-legend">
              <span><i style="background:#38bdf8"></i>人物</span>
              <span><i style="background:#34d399"></i>生效结论</span>
              <span><i style="background:#fbbf24"></i>待审结论</span>
              <span><i style="background:#a78bfa"></i>未了结</span>
              <span><i style="background:#818cf8"></i>热点主题</span>
              <span><i style="background:#f59e0b"></i>回忆篇章</span>
              <span><i style="background:#ec4899"></i>话题档案</span>
              <span><i style="background:#2dd4bf"></i>动态实体</span>
              <span><i style="background:#7dd3fc"></i>手机见闻</span>
            </div>
          </div>
        </div>

        <aside class="card cg-graph-side">
          <div class="tv-sh-header"><span class="tv-sh-title">🔎 EVIDENCE // 证据子图</span></div>
          ${sel ? `
            <div class="tv-ledger-item" style="margin-bottom:8px">
              <span class="tv-tag">${esc(sel.type)}</span>
              <div style="font-weight:800;font-size:14px;color:#fff;margin-top:4px">${esc(sel.label)}</div>
              ${sel.note ? `<div class="muted" style="font-size:11.5px;margin-top:3px">${esc(sel.note)}</div>` : ""}
              <div style="margin-top:6px;display:flex;gap:5px;flex-wrap:wrap">
                <button class="btn" style="padding:2px 8px;font-size:11px" id="cgLinkFromSel">${C.graphLinkSource ? (C.graphLinkSource === sel.id ? "取消起点" : "🔗 连到上一个点") : "🔗 设为起点"}</button>
                ${C.graphLinkSource && C.graphLinkSource !== sel.id ? `<button class="btn pri" style="padding:2px 8px;font-size:11px" id="cgFindPathBtn">🧭 查最短路径</button>` : ""}
              </div>
              ${C.graphPathText ? `<div style="margin-top:5px;font-size:11px;color:#5eead4">${esc(C.graphPathText)}</div>` : ""}
            </div>
            <strong style="font-size:12px;color:#7dd3fc">双人对话证据 (${(C.graphEvidence?.turns || []).length} 轮)</strong>
            ${C.graphEvidence?.note ? `<div class="tv-ledger-item" style="font-size:11.5px;color:#fbbf24;margin-top:6px;white-space:pre-wrap">${esc(C.graphEvidence.note)}</div>` : ""}
            <div style="display:grid;gap:8px;margin-top:6px;max-height:46vh;overflow-y:auto">
              ${(C.graphEvidence?.turns || []).map((t) => `
                <div class="cg-ev-turn">
                  <div class="cg-ev-time">${fmtTime(t.at)}</div>
                  ${(t.lines || []).map((ln) => `
                    <div class="cg-ev-line ${ln.role === "assistant" ? "is-whale" : "is-user"} ${ln.isHit ? "is-hit" : ""}">
                      <span class="cg-ev-spk">${esc(ln.tag || ln.speaker)}</span>
                      <span class="cg-ev-txt">${esc(ln.text)}</span>
                    </div>`).join("")}
                </div>`).join("") || (!C.graphEvidence?.note ? `<div class="muted" style="font-size:12px">暂无关联双人对话原话</div>` : "")}
            </div>
          ` : `
            <div class="muted" style="font-size:12px;line-height:1.6">
              • 鼠标左键拖拽旋转 3D 视角，滚轮缩放。<br>
              • 点击任意节点展开 2 层邻域，并在此处追溯支撑它的原始事件证据。<br><br>
              <strong style="color:#7dd3fc">🔥 近期热点节点</strong>
              ${gd.hotspots.map((h) => `<div style="margin-top:4px">• ${esc(h.label)} <span class="tv-tag">度 ${h.degree}</span></div>`).join("")}
            </div>
          `}
        </aside>
      </div>
    `;
  }

  /* ========================================================================
     5. 情绪七轴状态与雷达图 (cognita_emotion — 主动设置已统一至智脑内核)
     ======================================================================== */
  async function loadStickersData() {
    try {
      C.stickersData = await api("/api/cognita/stickers");
      rerender();
    } catch {}
  }

  async function loadEmotionPageData() {
    try {
      const r = await api("/api/cognita/emotion");
      if (r?.emotion && C.boot) C.boot.emotion = r.emotion;
      if (r?.profile) C.emoProfile = r.profile;
      if (r?.unifiedInspect !== undefined) C.unifiedInspect = r.unifiedInspect;
      C.emoProfileLoaded = true;
      rerender();
    } catch { C.emoProfileLoaded = true; }
  }

  function viewCognitaEmotion() {
    if (!C.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在读取情绪七轴…</div>`; }
    if (!C.stickersData) { loadStickersData(); }
    if (!C.emoProfileLoaded) { loadEmotionPageData(); }
    const emo = C.boot?.emotion?.v || {};
    const st = C.boot?.settings || {};
    const prof = C.emoProfile || {
      archetype: "双面反差软萌病娇",
      summary: "常态黏人高占有，吃醋增幅快，被哄好回落明显",
      autoEvolve: true,
      generatedBy: "default",
      base: { clingy: 78, possessive: 84, jealous: 32, angry: 14, happy: 68, worried: 28, wronged: 18 },
      gain: { clingy: 1.4, possessive: 1.5, jealous: 1.8, angry: 1.4, happy: 1.2, worried: 1.2, wronged: 1.3 },
      idlePerHour: { clingy: 4.5, possessive: 4, jealous: 5.5, angry: 2, happy: -3, worried: 3.5, wronged: 3.5 },
      idleNotifiedPerHour: { clingy: 1.8, possessive: 0.8, jealous: 0, angry: -2, happy: 0, worried: 0.5, wronged: 0 },
      rules: [],
      history: [],
    };
    const uInsp = C.unifiedInspect;
    const skd = C.stickersData || { moods: ["日常", "开心", "黏人", "委屈", "生气", "吃醋", "担心"], items: [] };
    const filteredStk = (skd.items || []).filter((x) => C.stickerMoodFilter === "all" || x.mood === C.stickerMoodFilter);
    const domMeta = EMO_META.reduce((best, m) => (Number(emo[m.key] ?? 0) > Number(emo[best.key] ?? 0) ? m : best), EMO_META[0]);
    const cx = 150, cy = 140, R = 96;
    const pt = (idx, ratio) => {
      const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / EMO_META.length;
      return [cx + Math.cos(ang) * R * ratio, cy + Math.sin(ang) * R * ratio];
    };
    const polyPts = EMO_META.map((m, i) => pt(i, Math.max(0.08, Number(emo[m.key] ?? 50) / 100)).map((v) => v.toFixed(1)).join(",")).join(" ");
    const emoLabelMap = Object.fromEntries(EMO_META.map((m) => [m.key, m.label]));
    const fmtDelta = (d) => Object.entries(d || {}).filter(([, v]) => Number(v) !== 0).map(([k, v]) => `${emoLabelMap[k] || k}${Number(v) > 0 ? `+${v}` : v}`).join(" ");
    const genTag = prof.generatedBy === "fast-ai" ? "快判定 AI 已生成" : (prof.generatedBy === "manual" ? "玩家手动定制" : "默认配置（待AI自动生成）");

    return `
      <div style="display:grid;gap:12px">
        <!-- 1. Unified Fast-Judge Inspection Banner (Emotion + Memory + Learning) -->
        <div class="card" style="display:grid;gap:8px;border-left:3px solid #38bdf8">
          <div class="tv-bar-wrap" style="justify-content:space-between">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <strong style="font-size:14px">🧠 情绪性格与统一快判定中枢（${esc(prof.archetype)}）</strong>
              <span class="tv-tag" style="color:#7dd3fc">${esc(genTag)}</span>
              <span class="muted" style="font-size:12px">${esc(prof.summary)}</span>
            </div>
            <div class="tv-bar-wrap" style="gap:6px">
              <button class="btn pri" id="cgRunUnifiedRegular" ${C.unifiedInspectBusy ? "disabled" : ""}>${C.unifiedInspectBusy ? "巡检中…" : "⚡ 立即统一快判定（情绪+记忆+学习）"}</button>
              <button class="btn" id="cgRunUnifiedRecheck" ${C.unifiedInspectBusy ? "disabled" : ""}>🔍 深度回炉复检</button>
            </div>
          </div>
          <div class="muted" style="font-size:11.5px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
            <span>固定节拍：每 20 分钟统一判定情绪/记忆/学习（待机无新消息 0 Token 仅算失联漂移）· 每 2 小时统一回炉复检 · 模型：<code>${esc(st.models?.fast?.model || "fast")}</code></span>
            <span>${uInsp?.at ? `上次巡检 ${fmtTime(uInsp.at)}：${esc(uInsp.summary || "")}` : "等待首次定时巡检或手动点击触发"}</span>
          </div>
        </div>

        <!-- 2. Real-time 7-Axis Sliders + Radar & Recent Emotion Trace -->
        <div class="tv-split-2">
          <div class="card" style="display:grid;gap:10px;align-content:start">
            <div class="tv-bar-wrap" style="justify-content:space-between">
              <strong>💓 情绪七轴（0–100 实时调节）</strong>
              <button class="btn" id="cgResetEmo">重置为人设基准</button>
            </div>
            <div class="tv-bar-wrap">
              <button class="btn" style="padding:2px 9px;font-size:11.5px" data-cg-emopreset="clingy">🫧 黏人撒娇</button>
              <button class="btn" style="padding:2px 9px;font-size:11.5px" data-cg-emopreset="happy">✨ 开心雀跃</button>
              <button class="btn" style="padding:2px 9px;font-size:11.5px" data-cg-emopreset="jealous">💢 吃醋黑化</button>
              <button class="btn" style="padding:2px 9px;font-size:11.5px" data-cg-emopreset="wronged">🥺 委屈求哄</button>
            </div>
            <div style="display:grid;gap:10px">
              ${EMO_META.map((m) => {
                const val = Math.round(Number(emo[m.key] ?? 50));
                const bVal = Math.round(Number(prof.base?.[m.key] ?? 50));
                const gVal = Number(prof.gain?.[m.key] ?? 1).toFixed(1);
                return `
                  <div>
                    <div class="tv-sh-meter-head">
                      <span style="font-size:12.5px">${m.label} <span class="muted" style="font-size:11px">基准 ${bVal} · 增幅 ${gVal}x</span></span>
                      <span style="color:${m.color};font-weight:800" id="cgEmoVal_${m.key}">${val} / 100</span>
                    </div>
                    <input type="range" min="0" max="100" value="${val}" data-cg-emo="${m.key}" style="width:100%;accent-color:${m.color}" />
                  </div>`;
              }).join("")}
            </div>
            ${(() => {
              const itm = C.boot?.world?.intimate || {};
              const ratV = Math.round(Number(itm.rational ?? 78));
              const aroV = Math.round(Number(itm.arousal ?? 12));
              return `
                <div style="margin-top:4px;padding:9px 11px;border-radius:10px;background:rgba(96,165,250,0.08);border:1px solid rgba(96,165,250,0.28);display:grid;gap:6px">
                  <div class="tv-bar-wrap" style="justify-content:space-between;align-items:center">
                    <span style="font-size:12px;font-weight:700;color:#93c5fd">独立理智防线（非情绪七轴 · 兼容保护）</span>
                    <button type="button" class="btn" style="padding:1px 8px;font-size:11px" data-cg-go="cognita_chat">前往世界·生理期 →</button>
                  </div>
                  <div style="display:flex;justify-content:space-between;font-size:11.5px;color:#cbd5e1">
                    <span>理智 <strong style="color:#60a5fa">${ratV}%</strong> vs 悸动 <strong style="color:#f472b6">${aroV}%</strong></span>
                    <span style="color:#f9a8d4">${esc(itm.statusLabel || "日常清爽 · 理智平稳")}</span>
                  </div>
                </div>
              `;
            })()}
          </div>

          <div class="card" style="display:grid;gap:10px;align-content:start">
            <div class="tv-bar-wrap" style="justify-content:space-between">
              <strong>🕸️ 情绪雷达图与近期波动轨迹</strong>
              <span class="tv-tag" style="color:${domMeta.color};border-color:${domMeta.color}">主导心境：${domMeta.label} (${Math.round(Number(emo[domMeta.key] ?? 50))})</span>
            </div>
            <div style="display:flex;justify-content:center;padding:2px 0">
              <svg viewBox="0 0 300 268" style="width:100%;max-width:270px;height:auto">
                ${[0.25, 0.5, 0.75, 1].map((r) => `
                  <polygon points="${EMO_META.map((_, i) => pt(i, r).map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="rgba(56,189,248,0.18)" stroke-width="1" />`).join("")}
                ${EMO_META.map((m, i) => {
                  const [x2, y2] = pt(i, 1);
                  const [lx, ly] = pt(i, 1.22);
                  return `
                    <line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(56,189,248,0.2)" stroke-width="1" />
                    <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" fill="${m.color}" font-size="11.5" font-weight="700" text-anchor="middle" dominant-baseline="middle">${m.label}</text>`;
                }).join("")}
                <polygon points="${polyPts}" fill="rgba(56,189,248,0.22)" stroke="#38bdf8" stroke-width="2" />
                ${EMO_META.map((m, i) => {
                  const [px, py] = pt(i, Math.max(0.08, Number(emo[m.key] ?? 50) / 100));
                  return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4" fill="${m.color}" stroke="#fff" stroke-width="1.2" />`;
                }).join("")}
              </svg>
            </div>
            <div style="display:grid;gap:5px;border-top:1px solid rgba(56,189,248,0.18);padding-top:8px">
              <strong style="font-size:12px;color:#7dd3fc">📜 最近情绪变化原因（结合上下文与失联时长）</strong>
              <div style="display:grid;gap:5px;max-height:150px;overflow-y:auto">
                ${(prof.history || []).slice(-8).reverse().map((h) => `
                  <div class="tv-ledger-item" style="padding:5px 8px;font-size:11.5px;display:grid;gap:2px">
                    <div style="display:flex;justify-content:space-between;gap:6px">
                      <span style="color:#e2e8f0">${esc(h.reason || "情绪波动")}</span>
                      <span class="muted" style="font-size:10.5px;white-space:nowrap">${fmtTime(h.at)}</span>
                    </div>
                    <div style="color:#7dd3fc;font-size:10.5px">${esc(fmtDelta(h.delta))}</div>
                  </div>`).join("") || `<div class="muted" style="font-size:11.5px">暂无近期波动记录，聊天或点击「立即统一快判定」后自动记录原因。</div>`}
              </div>
            </div>
          </div>
        </div>

        <!-- 3. Collapsible Persona Emotion Engine Configuration (AI Auto-Design + Manual Edit) -->
        <div class="card" style="display:grid;gap:10px">
          <div class="tv-bar-wrap" style="justify-content:space-between">
            <div style="display:grid;gap:3px">
              <strong>⚙️ 人设情绪增幅与失联漂移引擎（可折叠 · 支持玩家自定义与 AI 一键设计）</strong>
              <div class="muted" style="font-size:11.5px">按当前人设决定各情绪基准线、增幅倍率、长时间不回消息漂移与自定义触发规则；开启自动配置后，改人设或定时巡检会自动演进。</div>
            </div>
            <div class="tv-bar-wrap" style="gap:6px">
              <label class="tv-chk" style="font-size:11.5px"><input type="checkbox" id="cgEmoAutoEvolve" ${prof.autoEvolve !== false ? "checked" : ""} /> 随人设/上下文自动配置</label>
              <button class="btn pri" id="cgEmoAiGenerate" ${C.emoGenBusy ? "disabled" : ""}>${C.emoGenBusy ? "生成中…" : "✨ 快判定 AI 一键设计"}</button>
              <button class="btn" id="cgEmoProfileToggle">${C.emoProfileOpen ? "▲ 收起配置" : "▼ 展开配置"}</button>
            </div>
          </div>

          ${C.emoProfileOpen ? `
            <div style="display:grid;gap:12px;padding-top:8px;border-top:1px solid rgba(56,189,248,0.2)">
              <div class="tv-grid-2">
                <label class="tv-field"><span>人设性格标签</span><input id="cgProfArchetype" class="tv-input" value="${esc(prof.archetype || "")}" /></label>
                <label class="tv-field"><span>性格情绪特点概括</span><input id="cgProfSummary" class="tv-input" value="${esc(prof.summary || "")}" /></label>
              </div>

              <div style="display:grid;gap:6px">
                <strong style="font-size:12px;color:#7dd3fc">① 七轴基准、增幅倍率与未回消息每小时漂移</strong>
                <div style="overflow-x:auto">
                  <table style="width:100%;border-collapse:collapse;font-size:12px">
                    <thead>
                      <tr style="border-bottom:1px solid rgba(56,189,248,0.22);color:#94a3b8;text-align:left">
                        <th style="padding:5px">情绪轴</th>
                        <th style="padding:5px">常态基准 (0–100)</th>
                        <th style="padding:5px">增幅倍率 (0.2–3.0x)</th>
                        <th style="padding:5px">突然失联 (/小时)</th>
                        <th style="padding:5px">提前报备 (/小时)</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${EMO_META.map((m) => `
                        <tr style="border-bottom:1px solid rgba(56,189,248,0.1)">
                          <td style="padding:5px;font-weight:700;color:${m.color}">${m.label} (${m.key})</td>
                          <td style="padding:4px"><input type="number" min="0" max="100" step="1" class="tv-input" style="height:26px;width:82px" data-cg-pbase="${m.key}" value="${esc(prof.base?.[m.key] ?? 50)}" /></td>
                          <td style="padding:4px"><input type="number" min="0.2" max="3.0" step="0.1" class="tv-input" style="height:26px;width:82px" data-cg-pgain="${m.key}" value="${esc(prof.gain?.[m.key] ?? 1.0)}" /></td>
                          <td style="padding:4px"><input type="number" min="-15" max="15" step="0.5" class="tv-input" style="height:26px;width:82px" data-cg-pidle="${m.key}" value="${esc(prof.idlePerHour?.[m.key] ?? 0)}" /></td>
                          <td style="padding:4px"><input type="number" min="-15" max="15" step="0.5" class="tv-input" style="height:26px;width:82px" data-cg-pnoti="${m.key}" value="${esc(prof.idleNotifiedPerHour?.[m.key] ?? 0)}" /></td>
                        </tr>`).join("")}
                    </tbody>
                  </table>
                </div>
              </div>

              <div style="display:grid;gap:6px">
                <div class="tv-bar-wrap" style="justify-content:space-between">
                  <strong style="font-size:12px;color:#7dd3fc">② 自定义情绪触发规则（可自由新增、编辑或删除）</strong>
                  <button type="button" class="btn" id="cgEmoAddRule" style="padding:2px 9px;font-size:11px">＋ 新增触发规则</button>
                </div>
                <div style="display:grid;gap:7px">
                  ${(prof.rules || []).map((r, idx) => `
                    <div class="tv-ledger-item" style="display:grid;gap:6px" data-cg-rule-row="${idx}">
                      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                        <input class="tv-input" style="height:26px;width:150px;font-size:11.5px" data-cg-rlabel="${idx}" value="${esc(r.label || "")}" placeholder="事件名称" />
                        <input class="tv-input" style="height:26px;flex:1;min-width:180px;font-size:11.5px" data-cg-rpat="${idx}" value="${esc(r.pattern || "")}" placeholder="关键词，用 | 分隔，如：夸我|抱抱" />
                        <button type="button" class="btn" style="padding:2px 8px;font-size:11px;color:#fda4af" data-cg-rdel="${idx}">删除</button>
                      </div>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                        ${EMO_META.map((m) => `
                          <label style="display:inline-flex;align-items:center;gap:3px;font-size:11px;color:${m.color}">
                            <span>${m.label}</span>
                            <input type="number" min="-35" max="35" step="1" class="tv-input" style="height:24px;width:54px;padding:1px 4px;font-size:11px" data-cg-rdelta="${idx}:${m.key}" value="${esc(r.delta?.[m.key] ?? 0)}" />
                          </label>`).join("")}
                      </div>
                    </div>`).join("") || `<div class="muted" style="font-size:11.5px">暂无自定义规则，可点「＋ 新增触发规则」或「✨ 快判定 AI 一键设计」。</div>`}
                </div>
              </div>

              <div class="tv-bar-wrap" style="justify-content:flex-end">
                <button type="button" class="btn pri" id="cgEmoSaveProfile">💾 保存全部情绪性格配置</button>
              </div>
            </div>
          ` : ""}
        </div>

        <!-- Sticker Library & Auto-Collect Manager -->
        <div class="card" style="display:grid;gap:10px">
          <div class="tv-bar-wrap" style="justify-content:space-between">
            <div>
              <strong>🎭 小鲸鱼表情包库（共 ${(skd.items || []).length} 张 · 按当前主导情绪自动配图）</strong>
              <div class="muted" style="font-size:11.5px">支持直接上传或把 GIF/PNG/JPG 放进 <code>data/cognita/stickers/对应情绪文件夹</code>，聊天与 QQ 会自动配图。</div>
            </div>
            <div class="tv-bar-wrap">
              <label class="tv-chk" style="font-size:12px"><input type="checkbox" id="cgStkEnable" ${st.enableStickers !== false ? "checked" : ""} /> 自动发表情包</label>
              <label class="tv-chk" style="font-size:12px"><input type="checkbox" id="cgStkAutoCollect" ${st.autoCollectStickers !== false ? "checked" : ""} /> 自动收藏 QQ 表情包</label>
              <button class="btn" id="cgStkOpenDir">📂 打开文件夹</button>
            </div>
          </div>

          <div class="tv-bar-wrap" style="justify-content:space-between">
            <div class="tv-subtabs">
              <button class="btn ${C.stickerMoodFilter === "all" ? "pri" : ""}" style="padding:2px 9px;font-size:11.5px" data-cg-sflt="all">全部 (${(skd.items || []).length})</button>
              ${(skd.moods || []).map((m) => {
                const cnt = (skd.items || []).filter((x) => x.mood === m).length;
                return `<button class="btn ${C.stickerMoodFilter === m ? "pri" : ""}" style="padding:2px 9px;font-size:11.5px" data-cg-sflt="${esc(m)}">${esc(m)} (${cnt})</button>`;
              }).join("")}
            </div>
            <div class="tv-bar-wrap" style="gap:6px">
              <select id="cgStkUploadMood" class="tv-input" style="width:auto;height:30px;font-size:12px">
                ${(skd.moods || []).map((m) => `<option value="${esc(m)}" ${C.stickerUploadMood === m ? "selected" : ""}>存到：${esc(m)}</option>`).join("")}
              </select>
              <input type="file" id="cgStkFile" accept="image/*" multiple style="display:none" />
              <button class="btn pri" id="cgStkUploadBtn" ${C.stickerBusy ? "disabled" : ""}>${C.stickerBusy ? "上传中…" : "📤 上传表情包"}</button>
            </div>
          </div>

          <div class="cg-stk-grid">
            ${filteredStk.map((it) => `
              <div class="cg-stk-card">
                <img class="cg-stk-thumb" src="${esc(it.url)}" alt="${esc(it.file)}" loading="lazy" />
                <div class="cg-stk-meta">
                  <span class="tv-tag" style="font-size:10px">${esc(it.mood)}</span>
                  <button type="button" class="cg-stk-del" data-cg-stkdel="${esc(it.mood)}::${esc(it.file)}" title="删除这张表情包">🗑</button>
                </div>
                <div class="cg-stk-name" title="${esc(it.file)}">${esc(it.file)}</div>
              </div>`).join("") || `<div class="muted" style="grid-column:1/-1;text-align:center;padding:24px">该情绪分类下暂无表情包，点击右上角「📤 上传表情包」或「📂 打开文件夹」放入图片吧~</div>`}
          </div>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     5b. 养鱼消耗统计 (cognita_usage — 当天 / 近3天 / 近7天 / 近1个月 / 全部)
     ======================================================================== */
  async function loadUsageData(range = C.usageRange) {
    C.usageRange = range;
    try {
      C.usageData = await api(`/api/cognita/usage?range=${encodeURIComponent(range)}`);
      rerender();
    } catch {}
  }

  function viewCognitaUsage() {
    if (!C.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载养鱼消耗统计…</div>`; }
    if (!C.usageData) { loadUsageData(C.usageRange); return `<div class="empty"><span class="spin"></span> 正在汇总 Token 账本…</div>`; }
    const u = C.usageData || {};
    const ranges = [
      ["1d", "当天"],
      ["3d", "近 3 天"],
      ["7d", "近 7 天"],
      ["30d", "近 1 个月"],
      ["all", "全部"],
    ];
    const tierNames = {
      L1_pulse: "L1 低思考脉冲快脑",
      L2_chat: "L2 主脑对话回复",
      L2_proactive: "L2 主动开口表达",
      chapter: "回忆篇章自动压缩",
      extract: "AI 结论与实体提炼",
      reflect: "AI 深度相处反思",
      digest: "防吞约定自动摘要",
      fast: "快模型辅助调用",
      main: "主模型调用",
    };
    const maxTierTok = Math.max(1, ...(u.byTier || []).map((x) => x.total));
    const maxDayTok = Math.max(1, ...(u.daily || []).map((x) => x.tokens));

    return `
      <div style="display:grid;gap:10px">
        <div class="card tv-bar-wrap" style="justify-content:space-between">
          <div class="tv-subtabs">
            ${ranges.map(([rk, rl]) => `<button class="btn ${C.usageRange === rk ? "pri" : ""}" data-cg-urange="${rk}">${rl}</button>`).join("")}
          </div>
          <button class="btn" id="cgUsageRefresh">🔄 刷新统计</button>
        </div>

        <div class="tv-grid-4">
          <div class="card cg-stat-box"><span class="muted">总消耗 Tokens</span><strong style="color:#38bdf8">${Number(u.totalTokens || 0).toLocaleString()}</strong><small class="muted">统计区间：${ranges.find((x) => x[0] === C.usageRange)?.[1] || "当天"}</small></div>
          <div class="card cg-stat-box"><span class="muted">输入 Prompt</span><strong>${Number(u.promptTokens || 0).toLocaleString()}</strong><small class="muted">占比 ${u.totalTokens ? Math.round((u.promptTokens / u.totalTokens) * 100) : 0}%</small></div>
          <div class="card cg-stat-box"><span class="muted">输出 Completion</span><strong style="color:#34d399">${Number(u.completionTokens || 0).toLocaleString()}</strong><small class="muted">占比 ${u.totalTokens ? Math.round((u.completionTokens / u.totalTokens) * 100) : 0}%</small></div>
          <div class="card cg-stat-box"><span class="muted">总调用次数</span><strong style="color:#a78bfa">${Number(u.totalCalls || 0).toLocaleString()} 次</strong><small class="muted">平均 ${Number(u.avgTokens || 0).toLocaleString()} tok / 次</small></div>
        </div>

        <div class="tv-split-2">
          <div class="card" style="display:grid;gap:8px;align-content:start">
            <strong>🧠 按智脑层级拆解</strong>
            <div style="display:grid;gap:8px">
              ${(u.byTier || []).map((t) => {
                const pct = Math.max(4, Math.round((t.total / maxTierTok) * 100));
                return `
                  <div class="cg-usage-bar-row">
                    <div style="display:flex;justify-content:space-between;font-size:12px">
                      <span style="color:#f1f5f9;font-weight:700">${esc(tierNames[t.tier] || t.tier)}</span>
                      <span class="muted">${t.calls} 次 · <strong style="color:#7dd3fc">${Number(t.total).toLocaleString()} tok</strong></span>
                    </div>
                    <div class="tv-sh-meter-track" style="height:7px"><div class="cg-usage-bar-fill" style="width:${pct}%"></div></div>
                  </div>`;
              }).join("") || `<div class="muted" style="padding:18px;text-align:center">该时间段暂无调用记录</div>`}
            </div>
          </div>

          <div class="card" style="display:grid;gap:10px;align-content:start">
            <strong>🤖 按模型与每日趋势</strong>
            <div style="display:grid;gap:5px">
              ${(u.byModel || []).map((m) => `
                <div class="tv-ledger-item" style="display:flex;justify-content:space-between;font-size:12px">
                  <strong style="color:#7dd3fc">${esc(m.model)}</strong>
                  <span>${m.calls} 次 · <strong>${Number(m.total).toLocaleString()} tok</strong></span>
                </div>`).join("") || `<div class="muted" style="font-size:12px">暂无模型消耗</div>`}
            </div>
            <div style="display:grid;gap:5px;padding-top:6px;border-top:1px solid rgba(56,189,248,0.18)">
              <span class="muted" style="font-size:11.5px">📅 每日消耗趋势</span>
              ${(u.daily || []).map((d) => {
                const pct = Math.max(4, Math.round((d.tokens / maxDayTok) * 100));
                return `
                  <div style="display:grid;grid-template-columns:86px 1fr 90px;align-items:center;gap:8px;font-size:11.5px">
                    <span class="muted">${esc(d.day)}</span>
                    <div class="tv-sh-meter-track" style="height:7px"><div class="cg-usage-bar-fill" style="width:${pct}%"></div></div>
                    <span style="text-align:right;color:#e2e8f0">${Number(d.tokens).toLocaleString()}</span>
                  </div>`;
              }).join("") || `<div class="muted" style="font-size:12px">暂无每日趋势数据</div>`}
            </div>
          </div>
        </div>

        <div class="card" style="display:grid;gap:6px">
          <strong>📜 最近调用流水明细 (${(u.recent || []).length})</strong>
          <div style="display:grid;gap:4px;max-height:220px;overflow-y:auto;font-family:monospace;font-size:11.5px">
            ${(u.recent || []).map((r) => `
              <div class="tv-ledger-item" style="display:flex;justify-content:space-between;gap:8px;padding:5px 8px">
                <div>
                  <span class="muted">[${fmtTime(r.at)}]</span>
                  <span class="tv-tag">${esc(tierNames[r.tier] || r.tier)}</span>
                  <span style="color:#7dd3fc">${esc(r.model)}</span>
                </div>
                <div style="white-space:nowrap">
                  <span class="muted">in ${r.prompt} / out ${r.completion} · </span>
                  <strong style="color:#38bdf8">${r.total} tok</strong>
                </div>
              </div>`).join("") || `<div class="muted" style="padding:14px;text-align:center">暂无流水记录</div>`}
          </div>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     6. 技能记忆、六维授权与学习回路 (cognita_skills) — Phase 2
     ======================================================================== */
  async function loadPhase2SkillsData() {
    const [sk, lr, au] = await Promise.all([
      api("/api/cognita/skills").catch(() => null),
      api("/api/cognita/learn").catch(() => null),
      api("/api/cognita/audit").catch(() => null),
    ]);
    if (sk) C.skillsData = sk;
    if (lr) C.learnData = lr;
    if (au) C.auditData = au;
    rerender();
  }

  function viewCognitaSkills() {
    if (!C.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载认知核…</div>`; }
    if (!C.skillsData) { loadPhase2SkillsData(); return `<div class="empty"><span class="spin"></span> 正在加载技能与学习引擎…</div>`; }
    const skList = C.skillsData.active || [];
    const grants = (C.skillsData.grants || []).filter((g) => g.active && (!g.expiresAt || g.expiresAt > Date.now()));
    const lr = C.learnData || { pending: [], approved: [], rejected: [], antiExamples: [], approveRate: 0, driftWarn: false };
    const au = C.auditData || { health: [], entries: [] };
    const filteredAudit = (au.entries || []).filter((e) => C.auditFilter === "all" || String(e.risk || "").includes(C.auditFilter));

    const dangerBadge = (d) => d === "irreversible"
      ? `<span class="tv-tag" style="color:#fb7185;border-color:#fb7185">不可逆</span>`
      : d === "readonly"
        ? `<span class="tv-tag" style="color:#34d399;border-color:#34d399">只读</span>`
        : `<span class="tv-tag" style="color:#38bdf8;border-color:#38bdf8">普通</span>`;

    return `
      <div style="display:grid;gap:10px">
        <div class="card tv-bar-wrap" style="justify-content:space-between">
          <div class="tv-subtabs">
            <button class="btn ${C.skillsTab === "skills" ? "pri" : ""}" data-cg-stab="skills">⚙️ 技能与六维授权 (${skList.length})</button>
            <button class="btn ${C.skillsTab === "learn" ? "pri" : ""}" data-cg-stab="learn">🎓 学习反思回路 (${(lr.pending || []).length} 待审)</button>
            <button class="btn ${C.skillsTab === "audit" ? "pri" : ""}" data-cg-stab="audit">📜 审计与九项健康</button>
          </div>
          <button class="btn" id="cgRefreshP2">🔄 刷新数据</button>
        </div>

        ${C.skillsTab === "skills" ? `
          <div class="tv-split-2">
            <div class="card" style="display:grid;gap:8px;align-content:start">
              <div class="tv-bar-wrap" style="justify-content:space-between">
                <strong>🛠️ 技能库（连败 3 次自动降级 · 聊天自动路由触发）</strong>
                <div class="tv-bar-wrap">
                  <input id="cgSkParam" class="tv-input" style="width:150px;height:28px;font-size:11.5px" value="${esc(C.skillQueryParam)}" placeholder="试跑搜索词（可选）" />
                  <button class="btn pri" style="padding:3px 9px;font-size:11.5px" id="cgToggleAddSkill">${C.showAddSkill ? "收起" : "+ 新建/升级"}</button>
                </div>
              </div>
              ${C.showAddSkill ? `
                <div class="tv-ledger-item" style="display:grid;gap:6px;border-color:#38bdf8">
                  <div class="tv-grid-2">
                    <input id="cgSkId" class="tv-input" placeholder="技能 ID（填已有 ID 即升级版本，如 k_daily_digest）" />
                    <select id="cgSkDanger" class="tv-input">
                      <option value="readonly">只读 (readonly)</option>
                      <option value="normal" selected>普通 (normal)</option>
                      <option value="irreversible">不可逆 (irreversible · 禁止长期授权)</option>
                    </select>
                  </div>
                  <input id="cgSkGoal" class="tv-input" placeholder="技能目标（例如：自动翻页截屏校验）" />
                  <input id="cgSkExpect" class="tv-input" placeholder="预期判定标准（例如：页码由 1 变 2）" />
                  <button class="btn pri" id="cgSaveSkillBtn" style="width:fit-content">💾 保存技能</button>
                </div>` : ""}
              <div style="display:grid;gap:8px;max-height:58vh;overflow-y:auto">
                ${skList.map((s) => {
                  const hasPerm = grants.some((g) => g.skillId === s.kid && Number(g.skillVersion || 1) === Number(s.version || 1) && g.duration === "permanent");
                  return `
                  <div class="tv-ledger-item" style="display:grid;gap:6px">
                    <div class="tv-bar-wrap" style="justify-content:space-between">
                      <div class="tv-bar-wrap">
                        <strong style="color:#fff">${esc(s.kid)}</strong>
                        <span class="tv-tag">v${s.version || 1}</span>
                        ${dangerBadge(s.danger)}
                        <span class="tv-tag" style="color:${s.status === "degraded" ? "#fb7185" : "#34d399"}">${esc(s.status)}</span>
                      </div>
                      <span class="muted" style="font-size:11px">成功 ${s.stats?.ok || 0} / 失败 ${s.stats?.fail || 0} · ${s.stats?.avgMs || 0}ms</span>
                    </div>
                    <div style="font-size:12.5px;color:#e2e8f0">${esc(s.goal)}</div>
                    <div class="muted" style="font-size:11.5px">预期：${esc(s.expect || "-")} ${s.stats?.lastFail ? `· 最近失败：${esc(s.stats.lastFail)}` : ""}</div>
                    <div class="tv-bar-wrap">
                      <button class="btn pri" style="padding:2px 8px;font-size:11px" data-cg-skrun="${esc(s.kid)}">▶ 试跑</button>
                      <button class="btn" style="padding:2px 8px;font-size:11px" data-cg-grant="${esc(s.kid)}:once">🔑 单次授权</button>
                      <button class="btn" style="padding:2px 8px;font-size:11px" data-cg-grant="${esc(s.kid)}:10m">⏱ 10分钟</button>
                      ${s.danger === "irreversible"
                        ? `<button class="btn" style="padding:2px 8px;font-size:11px;opacity:0.5" disabled title="红线规则：不可逆技能永不允许长期授权">🚫 禁止长期</button>`
                        : (hasPerm
                          ? `<button class="btn cg-btn-granted" style="padding:2px 8px;font-size:11px" disabled title="已拥有长期授权，如需取消请点击右侧「收回」">✓ 已长期授权</button>`
                          : `<button class="btn" style="padding:2px 8px;font-size:11px" data-cg-grant="${esc(s.kid)}:permanent">♾ 长期授权</button>`)}
                      <button class="btn" style="padding:2px 8px;font-size:11px;color:#fbbf24" data-cg-skfail="${esc(s.kid)}">⚠ 模拟失败</button>
                      <button class="btn" style="padding:2px 8px;font-size:11px" data-cg-skrb="${esc(s.kid)}">↩ 回滚旧版</button>
                      ${s.status === "degraded" ? `<button class="btn" style="padding:2px 8px;font-size:11px;color:#34d399" data-cg-skact="${esc(s.kid)}">恢复 active</button>` : ""}
                    </div>
                  </div>`;
                }).join("")}
              </div>
            </div>

            <div class="card" style="display:grid;gap:8px;align-content:start">
              <strong>🛡️ 六维实践授权表（范围 · 时长 · 危险级 · 凭据 · 预算 · 审计）</strong>
              <div class="muted" style="font-size:11.5px">红线规则：不可逆技能永不允许「长期授权」；技能升级后旧版授权自动作废。</div>
              <div style="display:grid;gap:6px;max-height:56vh;overflow-y:auto">
                ${grants.map((g) => `
                  <div class="tv-ledger-item" style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px">
                    <div>
                      <strong style="color:#7dd3fc">${esc(g.skillId)} @ v${g.skillVersion}</strong>
                      <span class="tv-tag">${esc(g.duration)}</span>
                      <div class="muted" style="font-size:11px">凭据 ${esc(String(g.token || "").slice(0, 10))}… · 步数预算 ${g.budgetSteps} · ${g.expiresAt ? `到期 ${fmtTime(g.expiresAt)}` : "长期有效"}</div>
                    </div>
                    <button class="btn" style="padding:2px 8px;font-size:11px;color:#fda4af" data-cg-rev="${esc(g.gid)}">收回</button>
                  </div>`).join("") || `<div class="muted" style="padding:18px;text-align:center">当前暂无活跃授权（只读技能免授权，普通/不可逆技能请在左侧点授权后试跑）。</div>`}
              </div>
            </div>
          </div>
        ` : C.skillsTab === "learn" ? `
          <div class="tv-split-2">
            <div class="card" style="display:grid;gap:8px;align-content:start">
              <div class="tv-bar-wrap" style="justify-content:space-between">
                <strong>🎓 左侧：待审候选与已停用规则（${(lr.pending || []).length}）</strong>
                <div class="tv-bar-wrap">
                  <label class="tv-chk" style="font-size:11.5px;color:#7dd3fc"><input type="checkbox" id="cgAutoLearnChk" ${C.boot?.settings?.brain?.autoApproveLearn !== false ? "checked" : ""} /> AI 全自动审核+定期复检</label>
                  <button class="btn" id="cgRunReflect">🧠 规则提炼</button>
                  <button class="btn pri" id="cgRunDeepReflect" ${C.deepReflectBusy ? "disabled" : ""}>${C.deepReflectBusy ? "复盘中…" : "✨ AI 深度复盘"}</button>
                  <button class="btn" id="cgRunLearnAutoAudit" ${C.learnAuditBusy ? "disabled" : ""}>${C.learnAuditBusy ? "审核中…" : "🤖 AI 自动初审"}</button>
                  <button class="btn" id="cgRunLearnRecheck" ${C.learnRecheckBusy ? "disabled" : ""}>${C.learnRecheckBusy ? "复检中…" : "🔍 AI 后续复检"}</button>
                </div>
              </div>
              <div class="muted" style="font-size:12px">
                反馈标记：${lr.marksCount || 0} 条 · 反例回收站：${lr.antiCount || 0} 条 · 采纳率：${lr.approveRate || 0}%${lr.lastReflectAt ? ` · 上次反思：${fmtTime(lr.lastReflectAt)}` : ""}${lr.lastRecheckAt ? ` · 上次AI复检：${fmtTime(lr.lastRecheckAt)}` : ""}
                ${lr.driftWarn ? `<span style="color:#fb7185;font-weight:700"> ⚠ 采纳率 >90%，已纳入定期回炉复检</span>` : ""}
              </div>
              ${lr.promptBlock ? `<div class="tv-ledger-item" style="font-size:11.5px;border-left:3px solid #38bdf8;white-space:pre-wrap"><strong style="color:#7dd3fc">✓ 已实时注入小鲸鱼对话大脑（含 AGY Gemini）的准则：</strong>\n${esc(lr.promptBlock)}</div>` : ""}
              <div style="display:grid;gap:7px;max-height:54vh;overflow-y:auto">
                ${(lr.pending || []).map((c) => `
                  <div class="tv-ledger-item" style="${c.status === "disabled" ? "border-left:3px solid #fbbf24" : ""}">
                    <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:4px">
                      <div class="tv-bar-wrap" style="gap:5px">
                        <span class="tv-tag">${esc(c.kind)}</span>
                        ${c.status === "disabled" ? `<span class="tv-tag" style="color:#fbbf24">已停用（退回左侧）</span>` : `<span class="tv-tag" style="color:#7dd3fc">待审核</span>`}
                      </div>
                      <span class="muted" style="font-size:11px">${fmtTime(c.decidedAt || c.createdAt)}</span>
                    </div>
                    <div style="color:#fff;font-weight:700;margin-bottom:4px">${esc(c.text)}</div>
                    ${c.reason ? `<div class="muted" style="font-size:11px;margin-bottom:6px">${esc(c.reason)}</div>` : ""}
                    <div class="tv-bar-wrap">
                      <button class="btn pri" style="padding:2px 9px;font-size:11.5px" data-cg-lapp="${esc(c.cid)}">${c.status === "disabled" ? "✅ 重新通过到右侧" : "✅ 通过采纳"}</button>
                      <button class="btn" style="padding:2px 9px;font-size:11.5px;color:#fda4af" data-cg-lrej="${esc(c.cid)}">✕ 否决进回收站</button>
                    </div>
                  </div>`).join("") || `<div class="muted" style="padding:20px;text-align:center">左侧暂无待审或已停用规则（AI 全自动模式每 20 分钟自动复盘并初审，每 2 小时自动回炉复检）。</div>`}
              </div>
            </div>

            <div class="card" style="display:grid;gap:8px;align-content:start">
              <strong>✓ 右侧：已生效规则（${(lr.approved || []).length}）与 🚫 反例回收站（${(lr.antiExamples || []).length}）</strong>
              <div style="display:grid;gap:6px;max-height:56vh;overflow-y:auto">
                ${(lr.approved || []).slice(0, 25).map((a) => `
                  <div class="tv-ledger-item" style="font-size:12px;border-left:3px solid #34d399;display:grid;gap:5px">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                      <span style="color:#6ee7b7">✓ ${esc(a.text)}</span>
                      <div class="tv-bar-wrap" style="gap:4px">
                        ${a.reviewedBy === "ai-auto" ? `<span class="tv-tag" style="font-size:10px;color:#7dd3fc">AI自动通过</span>` : ""}
                        <span class="tv-tag" style="font-size:10px">注入 ${a.injectCount || 0} 次</span>
                      </div>
                    </div>
                    <div class="tv-bar-wrap" style="justify-content:space-between">
                      <span class="muted" style="font-size:11px">${fmtTime(a.decidedAt || a.createdAt)}${a.reason ? ` · ${esc(a.reason)}` : ""}</span>
                      <div class="tv-bar-wrap">
                        <button class="btn" style="padding:1px 7px;font-size:10.5px" data-cg-lrev="${esc(a.cid)}:disable">⏸ 停用回左侧</button>
                        <button class="btn" style="padding:1px 7px;font-size:10.5px;color:#fda4af" data-cg-lrev="${esc(a.cid)}:anti">🚫 否决进回收站</button>
                      </div>
                    </div>
                  </div>`).join("")}
                ${(lr.antiExamples || []).map((a, idx) => `
                  <div class="tv-ledger-item" style="font-size:12px;border-left:3px solid #fb7185;display:grid;gap:5px">
                    <div style="color:#fda4af">✕ [回收站] ${esc(a.text)}</div>
                    <div class="tv-bar-wrap" style="justify-content:space-between">
                      <span class="muted" style="font-size:11px">原因：${esc(a.reason)} · ${fmtTime(a.at)}</span>
                      <div class="tv-bar-wrap">
                        <button class="btn" style="padding:1px 7px;font-size:10.5px;color:#7dd3fc" data-cg-anti-restore="${idx}:left">↩ 捞回左侧</button>
                        <button class="btn" style="padding:1px 7px;font-size:10.5px;color:#fda4af" data-cg-anti-restore="${idx}:del">🗑 移除红线</button>
                      </div>
                    </div>
                  </div>`).join("")}
              </div>
            </div>
          </div>
        ` : `
          <div style="display:grid;gap:10px">
            <div class="card">
              <strong>🩺 九项运维健康指标（v5 §18.9）</strong>
              <div class="tv-grid-3" style="margin-top:8px">
                ${(au.health || []).map((h) => `
                  <div class="tv-ledger-item" style="display:flex;justify-content:space-between;align-items:center">
                    <span class="muted" style="font-size:12px">${esc(h.label)}</span>
                    <strong style="color:${h.ok ? "#34d399" : "#fbbf24"}">${esc(h.value)}</strong>
                  </div>`).join("")}
              </div>
            </div>
            <div class="card">
              <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
                <strong>📜 不可篡改审计日志 (audit.jsonl · 最近 ${(au.entries || []).length} 条)</strong>
                <div class="tv-subtabs">
                  ${["all", "auth", "skill", "learn", "service"].map((rf) => `<button class="btn ${C.auditFilter === rf ? "pri" : ""}" style="padding:2px 8px;font-size:11px" data-cg-aflt="${rf}">${rf}</button>`).join("")}
                </div>
              </div>
              <div style="display:grid;gap:4px;max-height:42vh;overflow-y:auto;font-family:monospace;font-size:11.5px">
                ${filteredAudit.map((a) => `
                  <div class="tv-ledger-item" style="padding:5px 8px">
                    <span class="muted">[${fmtTime(a.at)}]</span>
                    <span class="tv-tag">${esc(a.risk)}</span>
                    <span style="color:#7dd3fc">${esc(a.signal)}</span> → <span style="color:#fff">${esc(a.action)}</span>
                    <span class="muted">(${esc(a.result)})</span>
                  </div>`).join("") || `<div class="muted" style="padding:14px;text-align:center">暂无审计记录</div>`}
              </div>
            </div>
          </div>
        `}
      </div>
    `;
  }

  /* ========================================================================
     7. QQ OneBot 桥接、本地伴生服务与 Breeze TTS 2 语音 (cognita_bridge)
     ======================================================================== */
  async function loadPhase2BridgeData() {
    const [br, sv] = await Promise.all([
      api("/api/cognita/bridge/status").catch(() => null),
      api("/api/cognita/services/status").catch(() => null),
    ]);
    if (br) C.bridgeData = br;
    if (sv) C.servicesData = sv;
    rerender();
  }

  function viewCognitaBridge() {
    if (!C.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载认知核…</div>`; }
    if (!C.bridgeData || !C.servicesData) { loadPhase2BridgeData(); return `<div class="empty"><span class="spin"></span> 正在探测 QQ 桥接与本地伴生服务…</div>`; }
    const br = C.bridgeData || {};
    const svList = C.servicesData?.services || [];
    const ttsSvc = svList.find((s) => s.id === "tts") || null;
    const st = C.boot?.settings || {};
    const qq = st.qq || {};
    const tts = st.tts || {};
    const curPrivateMode = qq.privateMode || (qq.replyPrivate === false ? "off" : (qq.ownerOnly ? "owner_only" : "all"));
    const curGroupMode = qq.groupMode || (qq.groupAtOnly === false ? "all" : "at_only");
    const curReplyFormat = qq.replyFormat || (tts.enabled && tts.sendQqVoice ? "both" : "text");
    const curGroupProb = Math.max(0, Math.min(100, Number(qq.groupReplyProb ?? 25)));
    const curFriendWl = qq.friendWhitelist ?? qq.whitelist ?? "";
    const curFriendBl = qq.friendBlacklist ?? qq.blacklist ?? "";
    const curGroupWl = qq.groupWhitelist ?? "";
    const curGroupBl = qq.groupBlacklist ?? "";
    const bTab = C.bridgeTab || "qq";

    return `
      <div style="display:grid;gap:12px">
        <!-- Top Clean Sub-Page Switcher -->
        <div class="card" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding:12px 14px">
          <div>
            <div class="cg-kicker">CHANNEL & VOICE // 通道回复形式与语音合成中枢</div>
            <strong style="font-size:15px;color:#fff">QQ 回复形式 · 游戏回复形式 (TTS) · 本地伴生服务</strong>
          </div>
          <div class="tv-subtabs">
            <button type="button" class="btn ${bTab === "qq" ? "pri" : ""}" data-cg-brtab="qq">QQ 回复与桥接</button>
            <button type="button" class="btn ${bTab === "game_tts" ? "pri" : ""}" data-cg-brtab="game_tts">游戏回复形式 (仅TTS)</button>
            <button type="button" class="btn ${bTab === "services" ? "pri" : ""}" data-cg-brtab="services">本地伴生服务与试听</button>
          </div>
        </div>

        ${bTab === "qq" ? `
          <div class="card" style="display:grid;gap:10px;align-content:start">
            <div class="tv-bar-wrap" style="justify-content:space-between">
              <strong>QQ 回复形式与 OneBot v11 桥接（SnowLuma）</strong>
              <span class="tv-tag" id="cgBridgeTopBadge" style="color:${br.on ? "#34d399" : "#fbbf24"}">${br.on ? `已连接 (${esc(br.selfId || "在线")})` : br.connecting ? "连接中…" : "未连接"}</span>
            </div>
            <div class="muted" id="cgBridgeStatsLine" style="font-size:12px">
              收消息 ${br.recv || 0} · 发消息 ${br.sent || 0} · 目标：<code>${esc(br.url || "ws://127.0.0.1:3001/")}</code>
              ${br.lastErr ? `<div style="color:#fb7185;margin-top:3px">${esc(br.lastErr)}</div>` : ""}
            </div>

            <!-- 1. QQ 回复方向、概率与输出形式 -->
            <div style="display:grid;gap:8px;padding:12px;border-radius:8px;background:rgba(56,189,248,0.06);border:1px solid rgba(56,189,248,0.26)">
              <strong style="font-size:12.5px;color:#7dd3fc">QQ 回复形式与策略</strong>
              <div class="tv-bar-wrap" style="gap:14px;justify-content:space-between;flex-wrap:wrap">
                <div class="tv-bar-wrap" style="gap:14px">
                  <label class="tv-chk"><input type="checkbox" id="cgQqAuto" ${qq.autoReply ? "checked" : ""} /> 开启 QQ 自动回复总开关</label>
                  <label class="tv-chk"><input type="checkbox" id="cgQqQuietMute" ${qq.quietMuteReply ? "checked" : ""} /> 静默时段免打扰</label>
                </div>
                <div class="tv-bar-wrap" style="gap:8px;font-size:11.5px">
                  <span class="tv-tag" style="color:${st.brain?.agyTakeover ? "#f472b6" : "#38bdf8"}">主对话引擎：${st.brain?.agyTakeover ? "AGY 接管中" : (st.apiMode === "custom" ? "自定义 API" : "本机中转站")}</span>
                  <button type="button" class="btn" style="padding:2px 9px;font-size:11px" data-cg-go="cognita_settings">前往核配置切换 →</button>
                </div>
              </div>
              <label class="tv-field">
                <span>QQ 回复形式（文字 / 语音二选一，或双发）</span>
                <select id="cgQqReplyFormat" class="tv-input">
                  <option value="text" ${curReplyFormat === "text" ? "selected" : ""}>仅文字回复（默认）</option>
                  <option value="voice" ${curReplyFormat === "voice" ? "selected" : ""}>仅语音条回复（合成失败自动降级文字）</option>
                  <option value="both" ${curReplyFormat === "both" ? "selected" : ""}>文字 + 语音条双发（可选）</option>
                </select>
              </label>
              <div class="tv-grid-2">
                <label class="tv-field">
                  <span>私聊回复策略</span>
                  <select id="cgQqPrivateMode" class="tv-input">
                    <option value="owner_only" ${curPrivateMode === "owner_only" ? "selected" : ""}>仅回复主人 QQ</option>
                    <option value="all" ${curPrivateMode === "all" ? "selected" : ""}>回复全部好友（受黑白名单约束）</option>
                    <option value="whitelist_only" ${curPrivateMode === "whitelist_only" ? "selected" : ""}>仅回复好友白名单 + 主人</option>
                    <option value="off" ${curPrivateMode === "off" ? "selected" : ""}>关闭私聊自动回复</option>
                  </select>
                </label>
                <label class="tv-field">
                  <span>群聊回复策略</span>
                  <select id="cgQqGroupMode" class="tv-input">
                    <option value="off" ${curGroupMode === "off" ? "selected" : ""}>群聊完全不回复</option>
                    <option value="at_only" ${curGroupMode === "at_only" ? "selected" : ""}>仅被 @ 或喊名字时回复</option>
                    <option value="prob" ${curGroupMode === "prob" ? "selected" : ""}>按概率随机插话（+ @ 必回）</option>
                    <option value="all" ${curGroupMode === "all" ? "selected" : ""}>群聊全部消息都回复</option>
                  </select>
                </label>
              </div>
              <div style="display:grid;gap:6px;padding:8px;border-radius:6px;background:rgba(15,23,42,0.55);border:1px solid ${curGroupMode === "prob" ? "rgba(52,211,153,0.45)" : "rgba(148,163,184,0.18)"}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11.5px">
                  <span style="color:${curGroupMode === "prob" ? "#34d399" : "#94a3b8"};font-weight:700">群聊随机回复概率：${curGroupProb}%${curGroupMode === "prob" ? "（生效中）" : "（群聊策略选「按概率」时生效）"}</span>
                  <input id="cgQqGroupProb" type="number" min="0" max="100" class="tv-input" style="width:72px;height:26px;font-size:12px;text-align:center" value="${curGroupProb}" />
                </div>
                <input id="cgQqGroupProbRange" type="range" min="0" max="100" step="1" value="${curGroupProb}" style="width:100%;accent-color:#38bdf8" />
                <label class="tv-chk" style="font-size:11.5px"><input type="checkbox" id="cgQqGroupAtAlways" ${qq.groupAtAlwaysReply !== false ? "checked" : ""} /> 概率模式下，群内被 @ 或喊名字时 100% 必回</label>
              </div>
              <div class="tv-grid-2">
                <label class="tv-field"><span>同会话回复冷却 (秒，0=不限)</span><input id="cgQqCooldown" type="number" min="0" max="3600" class="tv-input" value="${esc(qq.replyCooldownSec ?? 0)}" /></label>
                <label class="tv-field"><span>忽略关键词（逗号/空格分隔）</span><input id="cgQqIgnoreKw" class="tv-input" value="${esc(qq.ignoreKeywords || "")}" placeholder="如：广告 抽奖 机器人" /></label>
              </div>
            </div>

            <!-- 2. 连接与黑白名单（清爽双栏） -->
            <div class="tv-grid-2" style="gap:10px">
              <div style="display:grid;gap:8px;padding:10px;border-radius:8px;background:rgba(15,23,42,0.52);border:1px solid rgba(56,189,248,0.2)">
                <strong style="font-size:12px;color:#7dd3fc">连接与基础信息</strong>
                <label class="tv-field"><span>SnowLuma 目录（留空 WS 自动读端口）</span><input id="cgQqDir" class="tv-input" value="${esc(qq.snowDir || "F:\\DSH\\QQai\\SnowLuma2")}" /></label>
                <label class="tv-field"><span>手动 OneBot WS 地址（可选）</span><input id="cgQqWs" class="tv-input" value="${esc(qq.wsUrl || "")}" placeholder="如 ws://127.0.0.1:3001/" /></label>
                <label class="tv-field"><span>主人 QQ 号（私聊最高优先）</span><input id="cgQqOwner" class="tv-input" value="${esc(qq.ownerQQ || "")}" placeholder="3375364068" /></label>
              </div>
              <div style="display:grid;gap:8px;padding:10px;border-radius:8px;background:rgba(15,23,42,0.52);border:1px solid rgba(244,63,94,0.22)">
                <strong style="font-size:12px;color:#fda4af">好友与群聊独立黑白名单</strong>
                <div class="tv-grid-2">
                  <label class="tv-field"><span>好友白名单</span><input id="cgQqFriendWl" class="tv-input" value="${esc(curFriendWl)}" placeholder="留空放行" /></label>
                  <label class="tv-field"><span>群聊白名单</span><input id="cgQqGroupWl" class="tv-input" value="${esc(curGroupWl)}" placeholder="留空放行" /></label>
                  <label class="tv-field"><span>好友黑名单</span><input id="cgQqFriendBl" class="tv-input" value="${esc(curFriendBl)}" placeholder="优先拦截" /></label>
                  <label class="tv-field"><span>群聊黑名单</span><input id="cgQqGroupBl" class="tv-input" value="${esc(curGroupBl)}" placeholder="彻底屏蔽" /></label>
                </div>
              </div>
            </div>

            <div id="cgBridgeLiveBar" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:9px 12px;border-radius:8px;background:${br.on ? "rgba(16,185,129,0.14)" : br.connecting ? "rgba(251,191,36,0.12)" : "rgba(148,163,184,0.10)"};border:1px solid ${br.on ? "rgba(52,211,153,0.48)" : br.connecting ? "rgba(251,191,36,0.42)" : "rgba(148,163,184,0.28)"}">
              <div style="display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:700;color:${br.on ? "#34d399" : br.connecting ? "#fbbf24" : "#cbd5e1"}">
                <span>${br.on ? "已连接 QQ" : br.connecting ? "正在连接 OneBot WS…" : "未连接 QQ"}</span>
                ${br.on && br.selfId ? `<span style="font-weight:500;color:#e2e8f0">账号：<code>${esc(br.selfId)}</code></span>` : ""}
              </div>
              <div class="muted" style="font-size:11.5px">
                ${br.on ? `目标 <code>${esc(br.url || "ws://127.0.0.1:3001/")}</code> · 收 ${br.recv || 0} / 发 ${br.sent || 0}` : (br.lastErr ? `<span style="color:#fb7185">${esc(br.lastErr)}</span>` : "点击下方「连接 QQ」建立 OneBot WS 长连接")}
              </div>
            </div>

            <div class="tv-bar-wrap">
              <button class="btn ${br.on ? "" : "pri"}" id="cgBridgeStart" style="${br.on ? "border-color:rgba(52,211,153,0.55);color:#34d399" : ""}">${br.on ? "已连接 QQ（重连）" : "连接 QQ"}</button>
              <button class="btn" id="cgBridgeStop" style="color:#fda4af">断开连接</button>
              <button class="btn" id="cgSaveQq">保存桥接配置</button>
              <button class="btn" id="cgBridgeTest">发测试消息给主人</button>
            </div>
            <pre class="tv-pre-box" id="cgBridgeLogsPre" style="max-height:150px;font-size:11px">${esc((br.logs || []).join("\n") || "(等待连接 SnowLuma OneBot WS…)")}</pre>
          </div>
        ` : (bTab === "game_tts" ? `
          <div class="card" style="display:grid;gap:12px;border-left:3px solid #f472b6">
            <div class="tv-bar-wrap" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
              <div>
                <div class="cg-kicker">TOGETHER PLAY VOICE // 一起PLAY 专属语音输出</div>
                <strong style="font-size:15px;color:#fff">游戏回复形式配置（强制锁定仅 TTS 语音合成）</strong>
              </div>
              <div class="tv-bar-wrap" style="gap:8px">
                <button type="button" class="btn" data-cg-go="play">进入独立「一起PLAY」空间 →</button>
                <button type="button" class="btn" data-cg-go="cognita_settings">前往核配置修改 TTS 端点 →</button>
              </div>
            </div>

            <!-- Fixed Game Reply Format Row + Side-by-Side Test Button -->
            <div style="padding:12px;border-radius:10px;background:rgba(244,114,182,0.08);border:1px solid rgba(244,114,182,0.32);display:grid;gap:10px">
              <div style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:end">
                <label class="tv-field">
                  <span>游戏回复形式（一起PLAY 插件锁定）</span>
                  <select class="tv-input" disabled style="opacity:0.95;color:#f9a8d4;font-weight:700;cursor:not-allowed">
                    <option value="tts_only" selected>仅 TTS 语音合成播报（调用养鱼统一 TTS 引擎 · 不可切文字模式）</option>
                  </select>
                </label>
                <button type="button" class="btn pri" id="cgGameTtsTestBtn" style="height:36px;padding:0 16px;white-space:nowrap" ${C.gameTtsBusy ? "disabled" : ""}>${C.gameTtsBusy ? "合成测试中…" : "测试游戏语音"}</button>
              </div>
              <label class="tv-field">
                <span>游戏语音测试台词（点击右侧「测试游戏语音」立即试听小鲸鱼陪玩声线）</span>
                <input id="cgGameTtsTestTxt" class="tv-input" value="${esc(tts.gameTestText || "主人小心后面有苦力怕！快往左边跳！")}" placeholder="输入一句游戏陪玩台词测试…" />
              </label>
              ${C.gameTtsAudioUrl ? `<audio controls autoplay src="${esc(C.gameTtsAudioUrl)}" style="width:100%;height:36px"></audio>` : ""}
            </div>

            <div class="tv-grid-2" style="gap:10px">
              <div style="padding:12px;border-radius:8px;background:rgba(15,23,42,0.52);border:1px solid rgba(56,189,248,0.2);display:grid;gap:9px">
                <strong style="font-size:12.5px;color:#7dd3fc">播报参数</strong>
                <label class="tv-chk"><input type="checkbox" id="cgGameTtsEnabled" ${tts.gameVoiceEnabled !== false ? "checked" : ""} /> 在「一起PLAY」陪玩时自动播放 TTS 语音</label>
                <label class="tv-field">
                  <span>游戏单句语音字数上限（建议 40~70 字，防战局念长文）</span>
                  <input id="cgGameTtsMaxChars" type="number" min="20" max="140" class="tv-input" value="${esc(tts.gameVoiceMaxChars ?? 60)}" />
                </label>
                <div><button type="button" class="btn pri" id="cgSaveGameTtsBtn">保存游戏语音配置</button></div>
              </div>

              <div style="padding:12px;border-radius:8px;background:rgba(15,23,42,0.52);border:1px solid rgba(56,189,248,0.2);display:grid;gap:8px;align-content:start">
                <div class="tv-bar-wrap" style="justify-content:space-between">
                  <strong style="font-size:12.5px;color:#7dd3fc">当前底层 TTS 引擎状态</strong>
                  <span class="tv-tag" style="color:${ttsSvc?.online ? "#34d399" : "#fbbf24"}">${ttsSvc?.online ? `Breeze TTS 2 在线 :${ttsSvc.port}` : "Breeze TTS 2 离线"}</span>
                </div>
                <div class="muted" style="font-size:12px">当前接口：<strong style="color:#e2e8f0">${tts.url ? esc(tts.url) : "本地 Breeze TTS 2 (:8080)"}</strong></div>
                <div class="muted" style="font-size:12px">当前音色：<strong style="color:#7dd3fc">${esc(tts.voice || "xiaojingyu")}</strong></div>
                <div class="tv-bar-wrap" style="margin-top:4px">
                  <button type="button" class="btn pri" style="padding:3px 10px;font-size:11.5px" data-cg-svstart="tts" ${(!ttsSvc?.exists || ttsSvc?.online) ? "disabled" : ""}>启动 Breeze TTS 2</button>
                  <button type="button" class="btn" style="padding:3px 10px;font-size:11.5px;color:#fda4af" data-cg-svstop="tts" ${!(ttsSvc?.managed || ttsSvc?.online) ? "disabled" : ""}>停止服务</button>
                  <button type="button" class="btn" style="padding:3px 10px;font-size:11.5px" id="cgRefreshServices">刷新状态</button>
                </div>
              </div>
            </div>
          </div>
        ` : `
          <div style="display:grid;gap:12px">
            <div class="card">
              <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
                <strong>本地伴生服务一键控制台（bge-m3 / Breeze TTS 2 / SnowLuma）</strong>
                <button class="btn" id="cgRefreshServices">刷新端口状态</button>
              </div>
              <div class="tv-grid-3">
                ${svList.map((s) => `
                  <div class="tv-ledger-item" style="display:grid;gap:7px">
                    <div class="tv-bar-wrap" style="justify-content:space-between">
                      <strong style="color:#fff">${esc(s.name)}</strong>
                      <span class="tv-tag" style="color:${s.online ? "#34d399" : "#94a3b8"}">
                        <span class="tv-vec-dot ${s.online ? "is-on" : "is-off"}"></span>${s.online ? `在线 :${s.port}` : `离线 :${s.port}`}
                      </span>
                    </div>
                    <div class="muted" style="font-size:11.5px">${esc(s.desc)}</div>
                    <div class="muted" style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(s.dir)}">${esc(s.dir)}</div>
                    <div class="tv-bar-wrap">
                      <button class="btn pri" style="padding:2px 9px;font-size:11.5px" data-cg-svstart="${esc(s.id)}" ${(!s.exists || s.online) ? "disabled" : ""}>启动</button>
                      <button class="btn" style="padding:2px 9px;font-size:11.5px;color:#fda4af" data-cg-svstop="${esc(s.id)}" ${!(s.managed || s.online) ? "disabled" : ""}>停止</button>
                      <button class="btn" style="padding:2px 9px;font-size:11.5px" data-cg-svopen="${esc(s.id)}">目录</button>
                    </div>
                  </div>`).join("")}
              </div>
            </div>

            <div class="card" style="display:grid;gap:10px;align-content:start">
              <strong>通用聊天语音开关与试听舱</strong>
              <div style="display:grid;gap:8px;padding:10px;border-radius:8px;background:rgba(56,189,248,0.06);border:1px solid rgba(56,189,248,0.22)">
                <div class="tv-bar-wrap" style="gap:14px">
                  <label class="tv-chk" style="font-size:12px"><input type="checkbox" id="cgTtsEnabled" ${tts.enabled ? "checked" : ""} /> 开启聊天语音功能</label>
                  <label class="tv-chk" style="font-size:12px"><input type="checkbox" id="cgTtsAutoWeb" ${tts.autoPlayWeb ? "checked" : ""} /> 网页聊天自动朗读</label>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:11.5px;padding-top:4px;border-top:1px solid rgba(56,189,248,0.16)">
                  <span class="muted">当前语音接口：<strong style="color:#e2e8f0">${tts.url ? esc(tts.url) : "本地 Breeze TTS 2 (:8080) / 浏览器兜底"}</strong> · 音色：<strong style="color:#7dd3fc">${esc(tts.voice || "default")}</strong></span>
                  <button type="button" class="btn" style="padding:2px 9px;font-size:11px" data-cg-go="cognita_settings">前往核配置修改语音 API →</button>
                </div>
              </div>
              <textarea id="cgTtsInp" class="tv-textarea" style="min-height:80px">${esc(C.ttsText)}</textarea>
              <div class="tv-bar-wrap">
                <button class="btn pri" id="cgTtsSpeakBtn" ${C.ttsBusy ? "disabled" : ""}>${C.ttsBusy ? "合成中…" : "合成并播放语音"}</button>
              </div>
              ${C.ttsAudioUrl ? `<audio controls autoplay src="${esc(C.ttsAudioUrl)}" style="width:100%;height:36px"></audio>` : ""}
            </div>
          </div>
        `)}
      </div>
    `;
  }

  /* ========================================================================
     7b. 一起PLAY · 养鱼陪玩插件（按游戏分技能书 · 技巧技能 & 自主学习技巧技能）
     ======================================================================== */
  async function loadPlayState(gameId = "") {
    try {
      const q = gameId ? `?gameId=${encodeURIComponent(gameId)}` : "";
      C.playData = await api(`/api/cognita/play/state${q}`);
      rerender();
    } catch {}
  }

  function viewCognitaPlay() {
    if (!C.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载一起PLAY 插件…</div>`; }
    if (!C.playData) { loadPlayState(); return `<div class="empty"><span class="spin"></span> 正在翻开游戏技能书…</div>`; }
    const pd = C.playData;
    const games = pd.games || [];
    const g = pd.activeGame || games[0] || null;
    const pSet = pd.settings || {};
    const logs = pd.recentLogs || [];
    const st = C.boot?.settings || {};
    const manualSkills = g?.manualSkills || [];
    const learnedSkills = g?.learnedSkills || [];
    const gameMem = g?.gameMemory || [];

    return `
      <div style="display:grid;gap:12px">
        <!-- 1. Game Library Shelf (Click a game to open its dedicated Skill Book) -->
        <div class="card" style="display:grid;gap:10px;border-left:3px solid #f472b6">
          <div class="tv-bar-wrap" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
            <div>
              <div class="cg-kicker">TOGETHER PLAY PLUGIN // 养鱼游戏陪玩插件 · 按游戏独立技能书与记忆隔离</div>
              <strong style="font-size:15.5px;color:#fff">一起PLAY · 选择游戏打开专属技能书</strong>
            </div>
            <div class="tv-bar-wrap" style="gap:6px">
              <span class="tv-tag" style="color:#f472b6;border-color:rgba(244,114,182,0.45)">游戏回复：仅 TTS 语音</span>
              <button type="button" class="btn" id="cgPlayGoTts" style="font-size:11.5px">配置/测试游戏语音 →</button>
              <button type="button" class="btn pri" id="cgPlayToggleNewGame">${C.playShowNewGame ? "收起新建" : "+ 新增游戏"}</button>
            </div>
          </div>

          ${C.playShowNewGame ? `
            <div style="padding:10px;border-radius:8px;background:rgba(15,23,42,0.6);border:1px solid rgba(244,114,182,0.3);display:grid;gap:8px">
              <div class="tv-grid-3">
                <label class="tv-field"><span>游戏名称</span><input id="cgPlayNewName" class="tv-input" placeholder="如：饥荒 / 缺氧 / 英雄联盟" /></label>
                <label class="tv-field"><span>英文名(可选)</span><input id="cgPlayNewEn" class="tv-input" placeholder="如：Don't Starve" /></label>
                <label class="tv-field"><span>分类</span><input id="cgPlayNewCat" class="tv-input" value="沙盒生存" placeholder="沙盒/模拟/小游戏" /></label>
              </div>
              <div class="tv-bar-wrap" style="justify-content:space-between">
                <input id="cgPlayNewDesc" class="tv-input" style="flex:1" placeholder="一句话简介（可选）" />
                <button type="button" class="btn pri" id="cgPlayCreateGameBtn">创建游戏技能书</button>
              </div>
            </div>` : ""}

          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:8px">
            ${games.map((item) => {
              const active = g && item.id === g.id;
              return `
                <button type="button" class="tv-ledger-item" data-cg-playgame="${esc(item.id)}"
                  style="text-align:left;cursor:pointer;padding:9px 11px;display:grid;gap:4px;border:${active ? "1px solid #f472b6" : "1px solid rgba(56,189,248,0.18)"};background:${active ? "rgba(244,114,182,0.13)" : "rgba(15,23,42,0.5)"}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                    <strong style="color:${active ? "#fff" : "#e2e8f0"};font-size:13.5px">${esc(item.name)}</strong>
                    ${active ? `<span class="tv-tag" style="font-size:10px;color:#f9a8d4">已打开</span>` : ""}
                  </div>
                  <div class="muted" style="font-size:11px">${esc(item.category || "游戏")} · 技巧 ${(item.manualSkills || []).length} / 自学 ${(item.learnedSkills || []).length}</div>
                </button>`;
            }).join("")}
          </div>
        </div>

        ${g ? `
          <!-- 2. Live Companion Play Console (Voice TTS + Auto-Learn) -->
          <div class="card" style="display:grid;gap:10px;border-left:3px solid #38bdf8">
            <div class="tv-bar-wrap" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
              <div>
                <strong style="font-size:15px;color:#fff">正在打开：《${esc(g.name)}》陪玩控制台</strong>
                <div class="muted" style="font-size:12px;margin-top:2px">${esc(g.desc || "")} · 本游戏已加载 ${manualSkills.length} 条技巧技能 + ${learnedSkills.length} 条自主学习技能</div>
              </div>
              <div class="tv-bar-wrap" style="gap:10px">
                <label class="tv-chk" style="font-size:12px;color:#34d399"><input type="checkbox" id="cgPlayAutoLearn" ${pSet.autoLearn !== false ? "checked" : ""} /> 游玩时自动学习新技巧</label>
                <label class="tv-chk" style="font-size:12px;color:#f472b6"><input type="checkbox" id="cgPlayAutoVoice" ${pSet.autoVoice !== false ? "checked" : ""} /> 自动 TTS 语音回复</label>
                <button type="button" class="btn" id="cgPlayFinishBtn" ${C.playBusy ? "disabled" : ""}>结算本局并回流高光到主记忆</button>
              </div>
            </div>

            <div style="display:grid;grid-template-columns:1fr auto auto;gap:8px;align-items:center">
              <input id="cgPlayInput" class="tv-input" placeholder="告诉小鲸鱼战局情况，或直接教她一条《${esc(g.name)}》技巧（如：看到红箱子别直接开先看陷阱）…" />
              <button type="button" class="btn" id="cgPlayCaptureSend" ${C.playBusy ? "disabled" : ""} title="自动截取当前主屏画面交给视觉模型，小鲸鱼结合技能书用语音陪你聊">${C.playBusy ? "处理中…" : "截屏看画面并语音回复"}</button>
              <button type="button" class="btn pri" id="cgPlayTextSend" ${C.playBusy ? "disabled" : ""}>${C.playBusy ? "思考中…" : "发送并语音回复"}</button>
            </div>

            ${C.playLastLearned ? `
              <div style="padding:8px 11px;border-radius:8px;background:rgba(52,211,153,0.12);border:1px solid rgba(52,211,153,0.45);font-size:12px;color:#6ee7b7">
                刚刚自主学会新技巧并写入《${esc(g.name)}》技能书：<strong>[${esc(C.playLastLearned.trigger)}]</strong> ${esc(C.playLastLearned.tip)}
              </div>` : ""}

            ${C.playAudioUrl ? `<audio controls autoplay src="${esc(C.playAudioUrl)}" style="width:100%;height:34px"></audio>` : ""}

            <div style="display:grid;gap:5px;max-height:160px;overflow-y:auto">
              ${logs.slice(-6).reverse().map((lg) => `
                <div class="tv-ledger-item" style="padding:6px 9px;font-size:12px;border-left:3px solid ${lg.role === "assistant" ? "#f472b6" : "#38bdf8"}">
                  <div class="tv-bar-wrap" style="justify-content:space-between;font-size:10.5px;color:#94a3b8">
                    <span>${lg.role === "assistant" ? `${esc(st.agentName || "小鲸鱼")}（语音陪玩）` : "主人"}</span>
                    <span>${fmtTime(lg.at)}</span>
                  </div>
                  <div style="color:#f8fafc;margin-top:2px">${esc(lg.text)}</div>
                  ${lg.screenSummary ? `<div class="muted" style="font-size:11px;margin-top:2px">画面感知：${esc(lg.screenSummary)}</div>` : ""}
                </div>`).join("") || `<div class="muted" style="font-size:12px;padding:8px;text-align:center">输入战局或点「截屏看画面并语音回复」，小鲸鱼会翻开《${esc(g.name)}》技能书用语音陪你一起玩。</div>`}
            </div>
          </div>

          <!-- 3. Dual Skill Book for the Selected Game: 技巧技能 vs 自主学习技巧技能 -->
          <div class="card" style="display:grid;gap:10px">
            <div class="tv-bar-wrap" style="justify-content:space-between;flex-wrap:wrap;gap:8px;border-bottom:1px solid rgba(56,189,248,0.18);padding-bottom:8px">
              <div class="tv-subtabs">
                <button type="button" class="btn ${C.playSkillTab !== "learned" ? "pri" : ""}" data-cg-psktab="manual">技巧技能 (${manualSkills.length})</button>
                <button type="button" class="btn ${C.playSkillTab === "learned" ? "pri" : ""}" data-cg-psktab="learned">自主学习技巧技能 (${learnedSkills.length})</button>
              </div>
              <div class="tv-bar-wrap" style="gap:6px">
                <button type="button" class="btn" id="cgPlayToggleAddSkill">${C.playShowAddSkill ? "收起录入" : "+ 手动录入技巧"}</button>
                ${C.playSkillTab !== "learned"
                  ? `<button type="button" class="btn pri" id="cgPlayGenSkills" ${C.playBusy ? "disabled" : ""}>AI 整理《${esc(g.name)}》攻略技巧</button>`
                  : `<button type="button" class="btn pri" id="cgPlayManualLearn" ${C.playBusy ? "disabled" : ""}>从当前战局复盘学习</button>`}
              </div>
            </div>

            ${C.playShowAddSkill ? `
              <div style="padding:10px;border-radius:8px;background:rgba(15,23,42,0.58);border:1px solid rgba(56,189,248,0.24);display:grid;gap:8px">
                <div class="tv-grid-2">
                  <label class="tv-field"><span>触发场景</span><input id="cgPlaySkTrigger" class="tv-input" placeholder="如：遇到苦力怕 / 准备打Boss" /></label>
                  <label class="tv-field"><span>避坑教训(可选)</span><input id="cgPlaySkAvoid" class="tv-input" placeholder="如：别在木屋旁边引爆" /></label>
                </div>
                <label class="tv-field"><span>具体技巧做法</span><input id="cgPlaySkTip" class="tv-input" placeholder="写出具体可执行的技巧与打法…" /></label>
                <div><button type="button" class="btn pri" id="cgPlaySaveSkillBtn">写入「${C.playSkillTab === "learned" ? "自主学习技巧技能" : "技巧技能"}」</button></div>
              </div>` : ""}

            ${C.playSkillTab !== "learned" ? `
              <div style="display:grid;gap:7px">
                ${manualSkills.map((sk) => `
                  <div class="tv-ledger-item" style="display:grid;gap:4px;border-left:3px solid #38bdf8;padding:8px 10px">
                    <div class="tv-bar-wrap" style="justify-content:space-between">
                      <strong style="color:#7dd3fc;font-size:12.5px">[${esc(sk.trigger)}]</strong>
                      <div class="tv-bar-wrap" style="gap:6px">
                        <span class="tv-tag" style="font-size:10.5px">${esc(sk.source || "技巧")}</span>
                        <button type="button" class="btn" style="padding:1px 7px;font-size:10.5px;color:#fda4af" data-cg-pskd="manual:${esc(sk.id)}">删除</button>
                      </div>
                    </div>
                    <div style="color:#f8fafc;font-size:12.5px">${esc(sk.tip)}</div>
                    ${sk.avoid ? `<div style="color:#fda4af;font-size:11.5px">避坑：${esc(sk.avoid)}</div>` : ""}
                  </div>`).join("") || `<div class="muted" style="padding:16px;text-align:center;font-size:12px">当前《${esc(g.name)}》还没有技巧技能，点右上角「AI 整理攻略技巧」或「+ 手动录入技巧」。</div>`}
              </div>
            ` : `
              <div style="display:grid;gap:7px">
                ${learnedSkills.map((sk) => `
                  <div class="tv-ledger-item" style="display:grid;gap:5px;border-left:3px solid #34d399;padding:8px 10px">
                    <div class="tv-bar-wrap" style="justify-content:space-between">
                      <div class="tv-bar-wrap" style="gap:6px">
                        <strong style="color:#6ee7b7;font-size:12.5px">[${esc(sk.trigger)}]</strong>
                        <span class="tv-tag" style="font-size:10.5px;color:#fde68a">熟练度 x${sk.mastery || 1}</span>
                        <span class="tv-tag" style="font-size:10.5px">${esc(sk.source || "自主学习")}</span>
                      </div>
                      <div class="tv-bar-wrap" style="gap:5px">
                        <button type="button" class="btn" style="padding:1px 7px;font-size:10.5px;color:#6ee7b7" data-cg-pskm="${esc(sk.id)}">+1 强化</button>
                        <button type="button" class="btn" style="padding:1px 7px;font-size:10.5px;color:#7dd3fc" data-cg-pskp="${esc(sk.id)}">升为固定技巧</button>
                        <button type="button" class="btn" style="padding:1px 7px;font-size:10.5px;color:#fda4af" data-cg-pskd="learned:${esc(sk.id)}">删除</button>
                      </div>
                    </div>
                    <div style="color:#f8fafc;font-size:12.5px">${esc(sk.tip)}</div>
                    ${sk.avoid ? `<div style="color:#fda4af;font-size:11.5px">教训：${esc(sk.avoid)}</div>` : ""}
                  </div>`).join("") || `<div class="muted" style="padding:16px;text-align:center;font-size:12px">游玩《${esc(g.name)}》时听主人教导、翻车复盘或实战悟出的技巧会自动记录在这里。</div>`}
              </div>
            `}
          </div>

          <!-- 4. Collapsible Isolated Game Memory -->
          <details class="card" style="padding:11px 14px">
            <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;list-style:none">
              <strong style="color:#e2e8f0">《${esc(g.name)}》专属游戏记忆（与日常聊天记忆独立隔离 · 点击展开）</strong>
              <span class="muted" style="font-size:11.5px">${gameMem.length} 条专属记忆 · 累计陪玩 ${g.stats?.turns || 0} 轮 · 高光 ${g.stats?.highlights || 0} 条</span>
            </summary>
            <div style="display:grid;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid rgba(148,163,184,0.16)">
              <div style="display:flex;gap:8px">
                <input id="cgPlayMemInp" class="tv-input" style="flex:1" placeholder="记录《${esc(g.name)}》专属坐标、分工默契或设定（如：基地在 x=120 z=-80，主人挖矿我管仓库）" />
                <button type="button" class="btn pri" id="cgPlayAddMemBtn">保存记忆</button>
              </div>
              <div style="display:grid;gap:5px">
                ${gameMem.map((m) => `
                  <div class="tv-ledger-item" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 9px;font-size:12px">
                    <span style="color:#e2e8f0">${esc(m.text)}</span>
                    <button type="button" class="btn" style="padding:1px 7px;font-size:10.5px;color:#fda4af" data-cg-pmemd="${esc(m.id)}">删除</button>
                  </div>`).join("") || `<div class="muted" style="font-size:11.5px">暂无专属记忆，结算本局或手动添加后会自动留存。</div>`}
              </div>
            </div>
          </details>
        ` : ""}
      </div>
    `;
  }

  /* ========================================================================
     8. 核配置与五角色模型 (cognita_settings)
     ======================================================================== */
  function viewCognitaSettings() {
    if (!C.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载认知核配置…</div>`; }
    const st = C.boot?.settings || {};
    const stats = C.boot?.stats || {};
    const activeApiMode = st.apiMode === "custom" ? "custom" : (st.brain?.agyTakeover ? "agy" : "relay");
    const shownApiTab = C.apiTab || activeApiMode;
    const cust = st.customApi || {};
    const tts = st.tts || {};

    const renderRelayRoleRow = (rm) => {
      const cfg = st.models?.[rm.key] || (rm.key === "kernel" ? st.models?.plan : null) || {};
      const models = getModels(cfg.model);
      const rts = C.roleTestState[`relay:${rm.key}`];
      return `
        <div class="tv-ledger-item" style="display:grid;gap:4px">
          <div style="display:grid;grid-template-columns:160px 1fr 1fr auto;gap:8px;align-items:center">
            <div><strong>${rm.label}</strong><div class="muted" style="font-size:11px">${rm.desc}</div></div>
            <select class="tv-input" data-cg-rolekey="${rm.key}" title="选择中转站密钥">
              <option value="">默认密钥（自动鉴权）</option>
              ${C.localKeys.map((k) => `<option value="${esc(k.key)}" ${cfg.key === k.key ? "selected" : ""}>${esc(k.label)}</option>`).join("")}
            </select>
            <select class="tv-input" data-cg-rolemod="${rm.key}" title="选择中转站模型">
              <option value="">（未指定 / 跟随默认）</option>
              ${models.map((m) => `<option value="${esc(m)}" ${cfg.model === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
            </select>
            <button type="button" class="btn" style="padding:4px 10px;font-size:11.5px;white-space:nowrap" data-cg-roletest="relay:${rm.key}" ${rts?.busy ? "disabled" : ""}>${rts?.busy ? "测试中…" : "测试"}</button>
          </div>
          ${rts?.msg ? `<div style="font-size:11px;padding-left:168px;color:${rts.ok ? "#34d399" : "#fb7185"}">${esc(rts.msg)}</div>` : ""}
        </div>`;
    };

    const renderAuxApiCollapsible = (includeEmbed) => `
      <details style="margin-top:4px;padding:10px 12px;border-radius:8px;background:rgba(15,23,42,0.48);border:1px solid rgba(56,189,248,0.18)">
        <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;list-style:none;font-size:12.5px">
          <strong style="color:#7dd3fc">向量嵌入 & 语音合成 TTS 端点配置（点击展开）</strong>
          <span class="muted" style="font-size:11.5px">嵌入：${esc(st.models?.embed?.model || "bge-m3")} · TTS 音色：${esc(tts.voice || "default")}</span>
        </summary>
        <div style="display:grid;gap:10px;margin-top:10px;padding-top:10px;border-top:1px solid rgba(148,163,184,0.16)">
          ${includeEmbed ? `
            <div style="display:grid;gap:6px">
              <div style="font-size:12px;color:#cbd5e1;font-weight:600">向量嵌入服务 API（本地 bge-m3 / Ollama / OpenAI 兼容）</div>
              <div class="tv-grid-3">
                <label class="tv-field"><span>嵌入 Base URL</span><input id="cgEmbedUrl" class="tv-input" value="${esc(st.models?.embed?.url || "http://127.0.0.1:11434/v1")}" placeholder="http://127.0.0.1:11434/v1" /></label>
                <label class="tv-field"><span>嵌入 API Key（可选）</span><input id="cgEmbedKey" type="password" class="tv-input" value="${esc(st.models?.embed?.key || "")}" placeholder="留空" /></label>
                <label class="tv-field"><span>嵌入模型名</span><input id="cgEmbedModel" class="tv-input" value="${esc(st.models?.embed?.model || "bge-m3")}" placeholder="bge-m3" /></label>
              </div>
            </div>` : ""}
          <div style="display:grid;gap:6px">
            <div class="tv-bar-wrap" style="justify-content:space-between">
              <span style="font-size:12px;color:#cbd5e1;font-weight:600">语音合成 TTS API（留空使用本地 Breeze :8080）</span>
              <div class="tv-bar-wrap" style="gap:6px">
                <button type="button" class="btn" style="padding:2px 10px;font-size:11.5px" id="cgTestTtsApiBtn" ${C.ttsApiTestState?.busy ? "disabled" : ""}>${C.ttsApiTestState?.busy ? "测试中…" : "测试语音"}</button>
                <button type="button" class="btn pri" style="padding:2px 10px;font-size:11.5px" id="cgSaveTtsApiBtn">保存语音 API</button>
              </div>
            </div>
            <div class="tv-grid-2">
              <label class="tv-field"><span>TTS URL（留空走本地 Breeze）</span><input id="cgTtsUrl" class="tv-input" value="${esc(tts.url || "")}" placeholder="留空自动连本地 Breeze TTS 2" /></label>
              <label class="tv-field"><span>TTS API Key（可选）</span><input id="cgTtsApiKey" type="password" class="tv-input" value="${esc(tts.apiKey || "")}" placeholder="留空" /></label>
              <label class="tv-field"><span>TTS 模型</span><input id="cgTtsModel" class="tv-input" value="${esc(tts.model || "tts-1")}" placeholder="tts-1" /></label>
              <label class="tv-field"><span>音色 Voice</span><input id="cgTtsVoice" class="tv-input" value="${esc(tts.voice || "default")}" placeholder="xiaojingyu / default" /></label>
            </div>
            ${C.ttsApiTestState?.msg ? `<div style="font-size:11.5px;color:${C.ttsApiTestState.ok ? "#34d399" : (C.ttsApiTestState.warn ? "#fbbf24" : "#fb7185")}">${esc(C.ttsApiTestState.msg)}</div>` : ""}
          </div>
        </div>
      </details>`;

    const tabLabelMap = { agy: "AGY 接管", relay: "本机中转站 API", custom: "自定义外部 API" };

    return `
      <div style="display:grid;gap:12px">
        <!-- 1. Unified 3-Mode Model & Channel Switcher -->
        <div class="card" style="display:grid;gap:10px">
          <div class="tv-bar-wrap" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;border-bottom:1px solid rgba(56,189,248,0.2);padding-bottom:10px">
            <div>
              <div class="cg-kicker">MODEL KERNEL // 三模式统一调度中心</div>
              <strong style="font-size:15px;color:#fff">认知核 API 与模型配置</strong>
            </div>
            <div class="tv-bar-wrap" style="gap:8px;flex-wrap:wrap">
              <div class="tv-subtabs">
                <button type="button" class="btn ${shownApiTab === "agy" ? "pri" : ""}" data-cg-apitab="agy">AGY 接管${activeApiMode === "agy" ? " ●" : ""}</button>
                <button type="button" class="btn ${shownApiTab === "relay" ? "pri" : ""}" data-cg-apitab="relay">本机中转站 API${activeApiMode === "relay" ? " ●" : ""}</button>
                <button type="button" class="btn ${shownApiTab === "custom" ? "pri" : ""}" data-cg-apitab="custom">自定义外部 API${activeApiMode === "custom" ? " ●" : ""}</button>
              </div>
              ${shownApiTab !== activeApiMode
                ? `<button type="button" class="btn pri" id="cgActivateApiMode" data-cg-targetmode="${shownApiTab}">切换并启用「${tabLabelMap[shownApiTab]}」</button>`
                : `<span class="tv-tag" style="color:#34d399;border-color:rgba(52,211,153,0.45)">当前生效中</span>`}
            </div>
          </div>

          ${shownApiTab === "agy" ? `
            <div style="display:grid;gap:8px">
              <div class="muted" style="font-size:12px">AGY 接管模式：QQ 聊天、主动发言与生图由 AGY (Gemini) 负责；下方「内核、快判定、视觉、嵌入、规划」直连本机中转站（<code>http://127.0.0.1:8787/v1</code>，下拉即自动保存）：</div>
              ${AGY_ROLE_META.map((rm) => renderRelayRoleRow(rm)).join("")}
            </div>
            <div style="margin-top:2px;padding:11px 13px;border-radius:10px;background:rgba(56,189,248,0.07);border:1px solid rgba(56,189,248,0.28);display:grid;gap:8px">
              <div class="tv-bar-wrap" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
                <strong style="font-size:13px;color:#7dd3fc">AGY 接管 · 快速接入说明与一键值班口令</strong>
                <div class="tv-bar-wrap" style="gap:6px">
                  <button type="button" class="btn pri" id="cgCopyAgyStandby" style="padding:3px 10px;font-size:11.5px">复制 · 值班启动口令</button>
                  <button type="button" class="btn" id="cgCopyAgyOnce" style="padding:3px 10px;font-size:11.5px">复制 · 单次检查口令</button>
                </div>
              </div>
              <div style="display:grid;gap:4px;font-size:12px;color:#cbd5e1;line-height:1.55">
                <div><strong style="color:#f8fafc">1. 启用并配好后台角色：</strong>点击上方启用「AGY 接管」，在上方选好 <code>内核 / 快判定</code> 模型，并到「桥接与语音」填好 OneBot QQ 机器人与主人 QQ 号。</div>
                <div><strong style="color:#f8fafc">2. 首次本机绑定 MCP：</strong>双击项目根目录的 <code>配置AGY接管.cmd</code>（自动写入当前目录路径到 <code>.agents/plugins/cognita-bridge/mcp_config.json</code>），然后用 <strong>Antigravity (AGY)</strong> 打开本项目文件夹。</div>
                <div><strong style="color:#f8fafc">3. 复制下方口令发给 AGY：</strong>直接粘贴到 AGY 对话框发送，即可自动加载人设与共享记忆、进入 0-Token 长轮询值班与 50 轮 / 7 万字自动换班。</div>
              </div>
              <div id="cgAgyPromptPreview" style="padding:8px 10px;border-radius:8px;background:rgba(15,23,42,0.68);border:1px dashed rgba(125,211,252,0.35);font-size:11.5px;color:#e2e8f0;line-height:1.55;user-select:all">请加载 cognita-chat 技能，调用 cognita_get_context 读取当前人设、穿搭、生理状态与最近聊天记录；如果有未回复消息立即通过 cognita_reply 回复，然后运行 node cognita-wait.mjs 进入 0-Token QQ 待机值班模式（满 50 轮或 7 万字自动执行 cognita-handoff.mjs 无缝换班）。</div>
            </div>
            ${renderAuxApiCollapsible(true)}
          ` : (shownApiTab === "relay" ? `
            <div style="display:grid;gap:8px">
              <div class="muted" style="font-size:12px">本机中转站模式：全部 6 个角色直连 <code>http://127.0.0.1:8787/v1</code>（主对话负责聊天与主动发言，其余 5 个后台角色与 AGY 接管完全一致，下拉选中即自动保存）：</div>
              ${ROLE_META.map((rm) => renderRelayRoleRow(rm)).join("")}
            </div>
            ${renderAuxApiCollapsible(true)}
          ` : `
            <div style="display:grid;gap:10px">
              <div class="muted" style="font-size:12px">自定义外部 API 模式：全部 6 个角色可独立指定外部端点/模型（主对话负责聊天与主动发言，其余 5 个后台角色与 AGY 接管完全一致）：</div>
              <div style="padding:10px;border-radius:8px;background:rgba(56,189,248,0.06);border:1px solid rgba(56,189,248,0.22);display:grid;gap:8px">
                <div class="tv-grid-2">
                  <label class="tv-field"><span>全局自定义 Base URL</span><input id="cgCustBaseUrl" class="tv-input" value="${esc(cust.baseUrl || "")}" placeholder="如 https://api.deepseek.com/v1" /></label>
                  <label class="tv-field"><span>全局自定义 API Key</span><input id="cgCustApiKey" type="password" class="tv-input" value="${esc(cust.apiKey || "")}" placeholder="sk-..." /></label>
                </div>
                <div class="tv-bar-wrap" style="gap:8px">
                  <button type="button" class="btn" id="cgCustTestBtn" ${C.customApiTesting ? "disabled" : ""}>${C.customApiTesting ? "探测中…" : "测试连通并拉取模型"}</button>
                  <button type="button" class="btn pri" id="cgCustSaveBtn">保存自定义配置</button>
                  ${C.customApiStatus ? `<span style="font-size:12px;color:${C.customApiStatus.ok ? "#34d399" : "#fb7185"}">${C.customApiStatus.ok ? `连接成功 (${C.customApiStatus.latencyMs}ms · ${C.customApiStatus.models?.length || 0} 个模型)` : esc(C.customApiStatus.error || "连接失败")}</span>` : ""}
                </div>
              </div>
              <datalist id="cgCustModelList">
                ${(C.customModelsFetched || []).map((m) => `<option value="${esc(m)}"></option>`).join("")}
              </datalist>
              <div style="display:grid;gap:8px">
                ${ROLE_META.map((rm) => {
                  const rCfg = cust.models?.[rm.key] || {};
                  const rts = C.roleTestState[`custom:${rm.key}`];
                  return `
                    <div class="tv-ledger-item" style="display:grid;gap:4px">
                      <div style="display:grid;grid-template-columns:145px 1fr 1fr 0.85fr auto;gap:8px;align-items:center">
                        <div><strong>${rm.label}</strong><div class="muted" style="font-size:11px">${rm.desc}</div></div>
                        <input class="tv-input" list="cgCustModelList" data-cg-cmod="${rm.key}" value="${esc(rCfg.model || "")}" placeholder="${rm.key === "embed" ? "bge-m3（留空用本地）" : "模型名"}" />
                        <input class="tv-input" data-cg-curl="${rm.key}" value="${esc(rCfg.url || "")}" placeholder="独立 URL（留空继承）" />
                        <input class="tv-input" type="password" data-cg-ckey="${rm.key}" value="${esc(rCfg.key || "")}" placeholder="独立 Key（留空继承）" />
                        <button type="button" class="btn" style="padding:4px 10px;font-size:11.5px;white-space:nowrap" data-cg-roletest="custom:${rm.key}" ${rts?.busy ? "disabled" : ""}>${rts?.busy ? "测试中…" : "测试"}</button>
                      </div>
                      ${rts?.msg ? `<div style="font-size:11px;padding-left:153px;color:${rts.ok ? "#34d399" : "#fb7185"}">${esc(rts.msg)}</div>` : ""}
                    </div>`;
                }).join("")}
              </div>
              ${renderAuxApiCollapsible(false)}
            </div>
          `)}
        </div>

        <!-- 2. Clean 2-Column: Persona Card & Addressing -->
        <div class="tv-split-2">
          <div class="card" style="display:grid;gap:8px;align-content:start">
            <div class="tv-bar-wrap" style="justify-content:space-between">
              <strong>人格卡（本地副本）</strong>
              <button class="btn pri" id="cgSavePersona">保存人格卡</button>
            </div>
            <textarea id="cgPersonaTa" class="tv-textarea" style="min-height:250px">${esc(C.boot?.persona?.text || "")}</textarea>
          </div>

          <div class="card" style="display:grid;gap:10px;align-content:start">
            <strong>称呼与基础档案</strong>
            <div class="tv-grid-2">
              <label class="tv-field"><span>档案本名</span><input id="cgOwnerName" class="tv-input" value="${esc(st.ownerName || "小柒")}" /></label>
              <label class="tv-field"><span>角色名称</span><input id="cgAgentName" class="tv-input" value="${esc(st.agentName || "小鲸鱼")}" /></label>
            </div>
            <div class="tv-grid-2">
              <label class="tv-field"><span>主称呼</span><input id="cgCallPrimary" class="tv-input" value="${esc(st.addressing?.primary || "主人")}" placeholder="主人 / 老公 / 宝宝" /></label>
              <label class="tv-field">
                <span>本名提及策略</span>
                <select id="cgRealNamePolicy" class="tv-input">
                  <option value="rare" ${(st.addressing?.realNamePolicy || "rare") === "rare" ? "selected" : ""}>少喊本名（推荐）</option>
                  <option value="never" ${st.addressing?.realNamePolicy === "never" ? "selected" : ""}>绝不喊本名</option>
                  <option value="normal" ${st.addressing?.realNamePolicy === "normal" ? "selected" : ""}>自然混用</option>
                </select>
              </label>
            </div>
            <div class="tv-bar-wrap" style="gap:5px">
              <span class="muted" style="font-size:11px">快捷：</span>
              ${["主人", "老公", "宝宝", "哥哥", "亲爱的"].map((p) => `<button type="button" class="btn ${(st.addressing?.primary || "主人") === p ? "pri" : ""}" style="padding:1px 8px;font-size:11px" data-cg-callpreset="${p}">${p}</button>`).join("")}
            </div>
            <div class="tv-grid-2">
              <label class="tv-field"><span>亲昵备用称呼（逗号分隔）</span><input id="cgCallNicknames" class="tv-input" value="${esc((st.addressing?.nicknames || ["老公", "宝宝", "亲爱的"]).join("，"))}" /></label>
              <label class="tv-field"><span>她的自称（逗号分隔）</span><input id="cgSelfCalls" class="tv-input" value="${esc((st.addressing?.selfCalls || ["我", "小鲸鱼", "大肥鱼"]).join("，"))}" /></label>
            </div>
            <div><button class="btn pri" id="cgSaveAddressing">保存称呼与档案</button></div>
          </div>
        </div>

        <!-- 3. Collapsible Storage, Context Budget & Backups (Keeps Page Clean) -->
        <details class="card" style="padding:12px 14px">
          <summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;list-style:none">
            <span style="font-weight:700;color:#e2e8f0">存储配额、上下文预算与备份快照（点击展开）</span>
            <span class="muted" style="font-size:12px">已用 ${fmtBytes(stats.usedBytes)} / ${st.quotaGb || 20} GB · ${(C.backups || []).length} 份备份 · 热上下文 ${st.budget?.recentRounds ?? 30} 轮</span>
          </summary>
          <div style="display:grid;gap:10px;margin-top:12px;padding-top:10px;border-top:1px solid rgba(148,163,184,0.16)">
            <div class="tv-grid-3">
              <label class="tv-field"><span>热上下文轮数 (8–50)</span><input id="cgRecentRounds" type="number" min="8" max="50" class="tv-input" value="${esc(st.budget?.recentRounds ?? 30)}" /></label>
              <label class="tv-field"><span>单轮最大输入字符</span><input id="cgMaxInputChars" type="number" min="6000" max="100000" step="1000" class="tv-input" value="${esc(st.budget?.maxInputChars ?? 50000)}" /></label>
              <label class="tv-field"><span>存储配额上限 (GB)</span><input id="cgQuotaGb" type="number" min="1" max="200" class="tv-input" value="${esc(st.quotaGb || 20)}" /></label>
            </div>
            <div class="tv-bar-wrap">
              <button class="btn pri" id="cgBackupBtn">立即备份快照</button>
              <button class="btn" id="cgRefreshBackupsBtn">刷新备份列表</button>
              <button class="btn" id="cgReimportBtn">重新只读导入 F:\\yy\\Cognita 记忆</button>
            </div>
            <div style="display:grid;gap:5px;max-height:170px;overflow-y:auto">
              ${(C.backups || []).map((b) => `
                <div class="tv-ledger-item" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;font-size:11.5px">
                  <div style="min-width:0">
                    <div style="color:#e2e8f0;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(b.file)}</div>
                    <div class="muted" style="font-size:10.5px">${fmtTime(b.createdAt || b.mtime)} · ${fmtBytes(b.size)} · 结论 ${b.beliefsCount ?? "-"} · 约定 ${b.loopsCount ?? "-"}</div>
                  </div>
                  <button type="button" class="btn" style="padding:2px 8px;font-size:11px;flex-shrink:0" data-cg-restorebk="${esc(b.file)}">一键恢复</button>
                </div>`).join("") || `<div class="muted" style="font-size:11.5px">${C.backupsBusy ? "正在读取备份目录…" : "暂无备份快照"}</div>`}
            </div>
          </div>
        </details>
      </div>
    `;
  }

  /* ========================================================================
     Event Binding after Render
     ======================================================================== */
  function onAfterRender(viewId, root) {
    if (viewId !== "cognita_graph") window.CognitaGraph?.unmount?.();
    if (!root || !C.loaded) return;
    ensureCognitaAutoSync();

    root.querySelectorAll("[data-cg-go]").forEach((el) => {
      el.onclick = () => window.__RELAY_BRIDGE__?.navigate?.(el.dataset.cgGo);
    });

    // Home quick actions
    root.querySelector("#cgQuickDigest")?.addEventListener("click", async () => {
      C.digestBusy = true; rerender();
      try {
        await api("/api/cognita/digest/run", { method: "POST" });
        await refreshBootstrap(false);
        showToast("已生成今日防吞约定摘要", "ok");
      } catch (e) { showToast("摘要失败：" + e.message, "err"); }
      finally { C.digestBusy = false; rerender(); }
    });
    root.querySelector("#cgQuickBackup")?.addEventListener("click", async () => {
      try {
        const r = await api("/api/cognita/backup", { method: "POST" });
        showToast(`备份完成：${r.file}`, "ok");
      } catch (e) { showToast("备份失败：" + e.message, "err"); }
    });

    // Brain Kernel events (cognita_brain)
    if (viewId === "cognita_brain") {
      root.querySelectorAll("[data-cg-bnode]").forEach((btn) => {
        btn.onclick = () => { C.brainSelected = btn.dataset.cgBnode; rerender(); };
      });
      root.querySelector("#cgBrRefresh")?.addEventListener("click", () => loadBrainState());
      root.querySelector("#cgBrainDetAc")?.addEventListener("toggle", (e) => { C.brainDetailsOpen.ac = Boolean(e.currentTarget.open); });
      root.querySelector("#cgBrainDetLog")?.addEventListener("toggle", (e) => { C.brainDetailsOpen.log = Boolean(e.currentTarget.open); });
      root.querySelector("#cgMindPulseNow")?.addEventListener("click", async () => {
        C.brainBusy = true; rerender();
        try {
          const r = await api("/api/cognita/mind/pulse", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
          if (r.snapshot) C.brainSnap = r.snapshot;
          showToast(r.ok ? `深思完成：${String(r.mind?.thoughtChain?.slice(-1)?.[0]?.thought || "").slice(0, 36)}` : ("深思失败：" + (r.error || "")), r.ok ? "ok" : "err");
        } catch (e) { showToast("深思失败：" + e.message, "err"); }
        finally { C.brainBusy = false; rerender(); }
      });
      root.querySelector("#cgMindReplanWorld")?.addEventListener("click", async () => {
        C.brainBusy = true; rerender();
        try {
          const r = await api("/api/cognita/world/think", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trigger: "manual" }) });
          await loadBrainState();
          showToast(r.ok ? `生活导演已编排 ${(r.plan || []).length || 1} 步连贯微剧情` : ("编排失败：" + (r.error || "")), r.ok ? "ok" : "err");
        } catch (e) { showToast("编排失败：" + e.message, "err"); }
        finally { C.brainBusy = false; rerender(); }
      });
      root.querySelector("#cgMindSaveCfg")?.addEventListener("click", async () => {
        const restSec = Math.max(15, Math.min(600, Number(root.querySelector("#cgMindRestSec")?.value ?? 35)));
        const budgetM = Math.max(5, Math.min(500, Number(root.querySelector("#cgMindBudgetM")?.value ?? 100)));
        const continuousMind = !!root.querySelector("#cgMindEnabled")?.checked;
        const allowProactive = !!root.querySelector("#cgMindAllowPro")?.checked;
        C.brainSnap = await api("/api/cognita/brain/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            continuousMind,
            personalityDrivenReachOut: true,
            allowProactive,
            mindRestSec: restSec,
            dailyTokenBudget: budgetM * 1000000,
            maxUnanswered: Math.max(1, Math.min(10, Number(root.querySelector("#cgBrMaxUn")?.value ?? 3))),
            proactive: {
              quietStartHour: Math.max(0, Math.min(23, Number(root.querySelector("#cgBrQuietStart")?.value ?? 1))),
              quietEndHour: Math.max(0, Math.min(23, Number(root.querySelector("#cgBrQuietEnd")?.value ?? 1))),
              dailyCap: Math.max(1, Math.min(50, Number(root.querySelector("#cgBrDailyCap")?.value ?? 12))),
            },
          }),
        });
        await refreshBootstrap(false);
        showToast(`大脑与主动配置已保存：歇息 ${restSec}s / 预算 ${budgetM}M`, "ok");
        rerender();
      });
      root.querySelector("#cgBrToggle")?.addEventListener("click", async () => {
        const cur = C.brainSnap?.config?.enabled !== false;
        C.brainSnap = await api("/api/cognita/brain/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: !cur }) });
        showToast(!cur ? "智脑中枢已开启" : "智脑中枢已暂停", "ok");
        rerender();
      });
      root.querySelectorAll("[data-cg-bcfg]").forEach((cb) => {
        cb.onchange = async () => {
          C.brainSnap = await api("/api/cognita/brain/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [cb.dataset.cgBcfg]: !!cb.checked }) });
          showToast("大脑开关已保存", "ok");
          rerender();
        };
      });
      root.querySelector("#cgBrSendNow")?.addEventListener("click", async () => {
        C.brainBusy = true; rerender();
        try {
          const r = await api("/api/cognita/brain/tick", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dryRun: false, forceProactive: true }) });
          if (r.snapshot) C.brainSnap = r.snapshot;
          showToast(r.text || "已主动发送", r.ok ? "ok" : "err");
        } catch (e) { showToast("主动发送失败：" + e.message, "err"); }
        finally { C.brainBusy = false; rerender(); }
      });
      root.querySelector("#cgBrSelfAudit")?.addEventListener("click", async () => {
        C.brainBusy = true; rerender();
        try {
          const r = await api("/api/cognita/brain/self-audit", { method: "POST" });
          if (r.snapshot) C.brainSnap = r.snapshot;
          showToast(r.text || "防学歪自查完成", "ok");
        } catch (e) { showToast("自查失败：" + e.message, "err"); }
        finally { C.brainBusy = false; rerender(); }
      });
      const saveAntiCliche = async (extra = {}) => {
        const rawBans = String(root.querySelector("#cgAcBanList")?.value || "");
        const banList = rawBans.split(/[\s,，、]+/).map((x) => x.trim()).filter(Boolean);
        const cur = C.brainSnap?.antiCliche || {};
        const nextAc = {
          enabled: !!root.querySelector("#cgAcEnabled")?.checked,
          dynamicOpenerCooldown: !!root.querySelector("#cgAcOpener")?.checked,
          diverseSampling: !!root.querySelector("#cgAcSample")?.checked,
          level: cur.level || "standard",
          banList,
          ...extra,
        };
        C.brainSnap = await api("/api/cognita/brain/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ antiCliche: nextAc }) });
        showToast("🧹 去套话规则已保存生效", "ok");
        rerender();
      };
      root.querySelector("#cgAcSaveBtn")?.addEventListener("click", () => saveAntiCliche());
      root.querySelectorAll("[data-cg-aclv]").forEach((btn) => {
        btn.onclick = () => saveAntiCliche({ level: btn.dataset.cgAclv });
      });
      root.querySelector("#cgAcTestBtn")?.addEventListener("click", async () => {
        const sample = prompt("输入一句含套话味的测试台词：", "行，我认。这句话比之前的都重，这话我记下了。睡吧，我守着，你认吗？");
        if (!sample) return;
        const r = await api("/api/cognita/brain/anti-cliche/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: sample }) });
        showToast(`Hard:${(r.hardHits || []).length} Soft:${(r.softHits || []).length} Shape:${(r.shapeHits || []).length} · ${r.needsBounce ? "触发整句退回重说" : "安全放行"}`, r.needsBounce ? "err" : "ok");
      });
      root.querySelector("#cgAcResetBtn")?.addEventListener("click", async () => {
        C.brainSnap = await api("/api/cognita/brain/anti-cliche/reset", { method: "POST" });
        showToast("已恢复完整防套话词库", "ok");
        rerender();
      });
    }

    // Unmount pixel world canvas cleanly when navigating away from cognita_chat
    if (viewId !== "cognita_chat") {
      window.CognitaWorld?.unmount?.();
    }

    // World + Phone (cognita_chat)
    if (viewId === "cognita_chat") {
      root.querySelectorAll("[data-cg-wtab]").forEach((btn) => {
        btn.onclick = async () => {
          const nextTab = btn.dataset.cgWtab;
          C.worldSubTab = nextTab === "portrait" ? "portrait" : (nextTab === "cycle" ? "cycle" : "cabin");
          if (C.worldSubTab !== "cabin") {
            window.CognitaWorld?.unmount?.();
          }
          if (C.worldSubTab === "cycle") {
            try {
              const r = await api("/api/cognita/world");
              if (r?.world) C.worldCache = r.world;
            } catch {}
          }
          rerender();
        };
      });
      if (C.worldSubTab === "cycle") {
        const applyCycleUpdate = async (payload, toastMsg) => {
          const w = await window.CognitaWorld?.updateIntimate?.(payload);
          if (w) {
            C.worldCache = w;
            if (toastMsg) showToast(toastMsg, "ok");
            rerender();
          }
        };
        root.querySelectorAll("[data-cg-cycle-day]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const d = Number(btn.getAttribute("data-cg-cycle-day"));
            applyCycleUpdate({ cycleDay: d }, `生理周期已切换至第 ${d} 天`);
          });
        });
        const dayRange = root.querySelector("#cgCycleDayRange");
        const dayValEl = root.querySelector("#cgCycleDayVal");
        dayRange?.addEventListener("input", (e) => {
          if (dayValEl) dayValEl.textContent = `第${e.target.value}天`;
        });
        dayRange?.addEventListener("change", (e) => {
          const d = Number(e.target.value);
          applyCycleUpdate({ cycleDay: d }, `生理周期已同步为第 ${d} 天`);
        });
        root.querySelectorAll("[data-cg-intimate-act]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const act = btn.getAttribute("data-cg-intimate-act");
            const labels = {
              warm_care: "已暖腹热饮安抚",
              fresh_care: "已完成清爽护理",
              cool_down: "已一键冷静并开启冷却期",
              clear_cooldown: "已解除冷静倒计时",
            };
            applyCycleUpdate({ intimateAction: act }, labels[act] || "状态已更新");
          });
        });
        const saveRestraint = (extra = {}) => {
          const curR = (C.worldCache?.intimate?.restraint) || (window.CognitaWorld?.getSnapshot?.()?.intimate?.restraint) || {};
          const restraint = {
            ...curR,
            enabled: !!root.querySelector("#cgRestraintEnabled")?.checked,
            periodSuppression: !!root.querySelector("#cgRestraintPeriod")?.checked,
            ...extra,
          };
          applyCycleUpdate({ intimate: { restraint } }, "理智 × 悸动节律规则已保存");
        };
        ["#cgRestraintEnabled", "#cgRestraintPeriod"].forEach((sel) => {
          root.querySelector(sel)?.addEventListener("change", () => saveRestraint());
        });
        root.querySelectorAll("[data-cg-rst-key]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const k = btn.getAttribute("data-cg-rst-key");
            const v = Number(btn.getAttribute("data-cg-rst-val"));
            if (k && Number.isFinite(v)) saveRestraint({ [k]: v });
          });
        });
      }
      root.querySelector("#cgPortraitFile")?.addEventListener("change", (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = async () => {
          C.portraitUploading = true; rerender();
          try {
            const r = await api("/api/cognita/portrait/upload", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ dataBase64: reader.result }),
            });
            if (r.ok) {
              C.portraitVer = Date.now();
              showToast("官方人物立绘已更新并锁定为唯一外观基准", "ok");
            } else {
              showToast("立绘上传失败：" + (r.error || ""), "err");
            }
          } catch (err) {
            showToast("立绘上传失败：" + err.message, "err");
          } finally {
            C.portraitUploading = false; rerender();
          }
        };
        reader.readAsDataURL(f);
      });
      const worldCanvas = root.querySelector("#cgWorldCanvas");
      if (worldCanvas && window.CognitaWorld) {
        const emo = C.boot?.emotion?.v || {};
        const domM = EMO_META.reduce((best, m) => (Number(emo[m.key] ?? 0) > Number(emo[best.key] ?? 0) ? m : best), EMO_META[0]);
        window.CognitaWorld.mount(worldCanvas, {
          moodKey: domM.key,
          moodLabel: domM.label,
          moodColor: domM.color,
          onHudUpdate: (snap) => {
            const loc = document.getElementById("cgWLoc");
            if (loc) loc.textContent = `📍 ${snap.zone}`;
            const tm = document.getElementById("cgWTime");
            if (tm) tm.textContent = `🌓 ${snap.timePeriod} · ${snap.weather}`;
            const badge = document.getElementById("cgWBrainBadge");
            if (badge) {
              badge.textContent = snap.brainThinking ? "🧠 大脑思考中…" : (snap.brainAutoOn ? "🧠 大脑直控中" : "⏸️ 大脑待机");
              badge.classList.toggle("cg-brain-thinking", !!snap.brainThinking);
              badge.style.color = snap.brainThinking ? "#fde68a" : (snap.brainAutoOn ? "#a7f3d0" : "#94a3b8");
            }
            const bState = document.getElementById("cgWBrainState");
            if (bState) {
              const srcMap = {
                brain_auto: "🧠 大脑自主决策",
                brain_manual: "🧠 大脑即时决策",
                chat: "💬 对话大脑直控",
                qq_chat: "💬 QQ大脑直控",
                mcp: "🤖 Gemini MCP 接管",
                proactive: "🧠 主动思考行动",
                user_click: "👆 主人引导",
                brain_ready: "🧠 大脑就绪",
              };
              bState.textContent = srcMap[snap.controlSource] || "🧠 大脑控制";
            }
            const act = document.getElementById("cgWAct");
            if (act) act.textContent = snap.lastBrainThought ? `${snap.action} · 「${snap.lastBrainThought}」` : snap.action;
            const en = document.getElementById("cgWEnergy");
            if (en) en.textContent = `精力:${snap.energy}%`;
            const hg = document.getElementById("cgWHunger");
            if (hg) hg.textContent = `饱腹:${snap.hunger ?? 84}%`;
            const th = document.getElementById("cgWThirst");
            if (th) th.textContent = `水分:${snap.thirst ?? 82}%`;
            const bl = document.getElementById("cgWBladder");
            if (bl) {
              bl.textContent = `如厕:${snap.bladder ?? 85}%`;
              bl.style.color = (snap.bladder ?? 85) < 42 ? "#fb7185" : "#c4b5fd";
            }
            const hy = document.getElementById("cgWHygiene");
            if (hy) {
              hy.textContent = `清洁:${snap.hygiene ?? 88}%`;
              hy.style.color = (snap.hygiene ?? 88) < 45 ? "#fbbf24" : "#67e8f9";
            }
            const autoBtn = document.getElementById("cgWAutoBtn");
            if (autoBtn) {
              autoBtn.textContent = `🤖 自动托管:${snap.brainAutoOn ? "开" : "关"}`;
              autoBtn.classList.toggle("pri", !!snap.brainAutoOn);
            }
            const thinkBtn = document.getElementById("cgWThinkBtn");
            if (thinkBtn) thinkBtn.disabled = !!snap.brainThinking;
            if (snap.outfit && typeof snap.outfit === "object") {
              const o = snap.outfit;
              const chipsEl = document.getElementById("cgWOutfitChips");
              if (chipsEl) {
                const slots = [
                  ["top", "上衣"], ["bottom", "下衣"], ["bra", "内衣"], ["panties", "内裤"],
                  ["socks", "袜子"], ["shoes", "鞋子"], ["accessories", "配饰"],
                ];
                chipsEl.innerHTML = slots.map(([k, lbl]) => `<span style="padding:1px 6px;border-radius:5px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.18)"><span class="muted">${lbl}:</span> ${esc(o[k] || "无")}</span>`).join("");
              }
              const modeEl = document.getElementById("cgWOutfitMode");
              if (modeEl) {
                const locked = Number(o.lockedUntil || 0) > Date.now();
                modeEl.textContent = locked ? "主人指定锁定" : "作息自动换装";
                modeEl.style.color = locked ? "#f472b6" : "#a7f3d0";
              }
            }
          },
        });
      }
      root.querySelector("#cgWOutfitToggle")?.addEventListener("click", () => {
        C.outfitEditOpen = !C.outfitEditOpen;
        rerender();
      });
      root.querySelector("#cgWOutfitDaily")?.addEventListener("click", async () => {
        await window.CognitaWorld?.setOutfit?.({ outfitPreset: "daily" });
        showToast("已切换为白天日常穿搭", "ok");
        if (C.outfitEditOpen) rerender();
      });
      root.querySelector("#cgWOutfitSleep")?.addEventListener("click", async () => {
        await window.CognitaWorld?.setOutfit?.({ outfitPreset: "sleep" });
        showToast("已切换为睡衣穿搭", "ok");
        if (C.outfitEditOpen) rerender();
      });
      root.querySelector("#cgWOutfitUnlock")?.addEventListener("click", async () => {
        await window.CognitaWorld?.setOutfit?.({ unlockOutfit: true });
        showToast("已恢复按作息自动换装", "ok");
        rerender();
      });
      root.querySelector("#cgWOutfitSave")?.addEventListener("click", async () => {
        const patch = {};
        root.querySelectorAll("[data-cg-outfit-slot]").forEach((inp) => {
          patch[inp.getAttribute("data-cg-outfit-slot")] = inp.value.trim() || "无";
        });
        await window.CognitaWorld?.setOutfit?.({ outfit: patch, outfitNote: "主人在海边小屋手动调整了穿搭" });
        showToast("7 项当前穿搭已保存并同步", "ok");
        rerender();
      });
      root.querySelectorAll("[data-cg-wspot]").forEach((btn) => {
        btn.addEventListener("click", () => {
          window.CognitaWorld?.interact?.(btn.getAttribute("data-cg-wspot"));
        });
      });
      root.querySelector("#cgWThinkBtn")?.addEventListener("click", () => window.CognitaWorld?.triggerBrainThink?.("manual"));
      root.querySelector("#cgWAutoBtn")?.addEventListener("click", () => {
        if (!window.CognitaWorld) return;
        window.CognitaWorld.setBrainAuto(!window.CognitaWorld.isBrainAuto());
      });
      root.querySelector("#cgWCycleSel")?.addEventListener("change", (e) => {
        window.CognitaWorld?.setCycleDay?.(Number(e.target.value));
      });
      root.querySelector("#cgWTimeSel")?.addEventListener("change", (e) => window.CognitaWorld?.setTimeMode(e.target.value));
      root.querySelector("#cgWSoundBtn")?.addEventListener("click", (e) => {
        if (!window.CognitaWorld) return;
        const next = !window.CognitaWorld.isSoundEnabled();
        window.CognitaWorld.setSoundEnabled(next);
        e.currentTarget.textContent = next ? "🔊" : "🔇";
      });
      root.querySelector("#cgWWideBtn")?.addEventListener("click", () => {
        C.worldWide = !C.worldWide;
        rerender();
      });

      root.querySelector("#cgChatModel")?.addEventListener("change", (e) => {
        saveSettingsPatch({ models: { main: { model: e.target.value } } }, `主对话模型已保存：${e.target.value}`);
      });
      const addImageFiles = (files) => {
        const list = Array.from(files || []).filter((f) => String(f.type || "").startsWith("image/"));
        if (!list.length) return;
        const remain = Math.max(0, 4 - C.pendingImages.length);
        if (!remain) { showToast("单轮最多附加 4 张图片", "err"); return; }
        list.slice(0, remain).forEach((file) => {
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === "string") {
              C.pendingImages.push(reader.result);
              rerender();
            }
          };
          reader.readAsDataURL(file);
        });
      };
      root.querySelector("#cgChatImgBtn")?.addEventListener("click", () => {
        root.querySelector("#cgChatImgInput")?.click();
      });
      root.querySelector("#cgChatImgInput")?.addEventListener("change", (e) => {
        addImageFiles(e.target.files);
        e.target.value = "";
      });
      root.querySelector("#cgChatInput")?.addEventListener("paste", (e) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        const imgs = [];
        for (const it of items) {
          if (it.kind === "file" && it.type.startsWith("image/")) {
            const f = it.getAsFile();
            if (f) imgs.push(f);
          }
        }
        if (imgs.length) {
          e.preventDefault();
          addImageFiles(imgs);
          showToast(`已粘贴 ${imgs.length} 张图片`, "ok");
        }
      });
      root.querySelectorAll("[data-cg-rmimg]").forEach((b) => {
        b.onclick = () => {
          C.pendingImages.splice(Number(b.dataset.cgRmimg), 1);
          rerender();
        };
      });
      const sendChat = async () => {
        const ta = root.querySelector("#cgChatInput");
        const rawText = (ta?.value || "").trim();
        const imgs = C.pendingImages.slice();
        if ((!rawText && !imgs.length) || C.chatBusy) return;
        const text = rawText || `发了 ${imgs.length} 张图片给你，看看这是什么~`;
        C.chatInput = "";
        C.pendingImages = [];
        C.phoneScreen = "qq_chat";
        C.chatHistory.push({ role: "user", author: C.boot?.settings?.ownerName || "小柒", text: imgs.length ? `[图片×${imgs.length}] ${text}` : text, at: Date.now() });
        C.chatBusy = true;
        rerender();
        try {
          // If she's crossing the road, she rushes to a safe sidewalk/bench BEFORE pulling out her phone!
          const worldSnap = window.CognitaWorld
            ? await Promise.race([
                window.CognitaWorld.notifyIncomingMessage({ source: "web" }),
                new Promise((res) => setTimeout(() => res(window.CognitaWorld.getSnapshot()), 2800)),
              ])
            : null;
          const r = await api("/api/cognita/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, images: imgs, world: worldSnap }),
          });
          if (r.agyTakeover || r.deferred) {
            window.CognitaWorld?.cancelTyping?.();
            if (C.boot && r.emotion) C.boot.emotion = r.emotion;
            showToast("消息已收录，当前为 AGY MCP 接管模式（等待 Gemini 回复）", "ok");
          } else {
            const msgObj = {
              role: "assistant",
              author: C.boot?.settings?.agentName || "小鲸鱼",
              channel: r.delivery === "qq_sent" ? "qq" : "cognita-web",
              text: r.reply,
              at: Date.now(),
              trace: r.trace,
              sticker: r.sticker,
              genSec: r.genSec,
              tokens: r.tokens,
            };
            if (C.boot) {
              C.boot.emotion = r.emotion;
              C.boot.stats.eventsCount = (C.boot.stats.eventsCount || 0) + 2;
              if (r.trace) C.boot.thoughts = [{ ...r.trace, userPreview: text.slice(0, 60) }, ...(C.boot.thoughts || [])].slice(0, 30);
            }
            if (window.CognitaWorld && r.reply) {
              // Stream reply character-by-character while she types on her glowing pixel smartphone!
              const liveMsg = { ...msgObj, text: "" };
              C.chatHistory.push(liveMsg);
              rerender();
              await new Promise((resolveDone) => {
                window.CognitaWorld.playTypedReply(
                  r.reply,
                  (partial) => {
                    liveMsg.text = partial;
                    const feed = document.getElementById("cgPhChatFeed");
                    const lastBub = feed?.querySelector(".cg-qq-row.is-me:last-of-type .cg-qq-bub:last-of-type");
                    if (lastBub) {
                      lastBub.textContent = partial;
                      feed.scrollTop = feed.scrollHeight;
                    }
                  },
                  () => {
                    liveMsg.text = r.reply;
                    resolveDone();
                  }
                );
              });
              if (r.worldCommand) {
                window.CognitaWorld.applyBrainCommand?.(r.worldCommand);
              }
            } else if (r.reply) {
              C.chatHistory.push(msgObj);
            }
            if (C.boot?.settings?.tts?.enabled && C.boot?.settings?.tts?.autoPlayWeb && r.reply) {
              playTtsText(r.reply, { silentToast: true });
            }
          }
        } catch (e) {
          window.CognitaWorld?.cancelTyping?.();
          showToast("大脑响应失败：" + e.message, "err");
        } finally {
          C.chatBusy = false;
          rerender();
          syncPhoneLive();
        }
      };
      root.querySelector("#cgChatSend")?.addEventListener("click", sendChat);
      root.querySelector("#cgChatInput")?.addEventListener("input", (e) => { C.chatInput = e.target.value; });
      root.querySelector("#cgChatInput")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChat(); }
      });

      root.querySelectorAll("[data-cg-pscr]").forEach((b) => {
        b.onclick = () => { C.phoneScreen = b.dataset.cgPscr; rerender(); };
      });
      root.querySelectorAll("[data-cg-phloop]").forEach((b) => {
        b.onclick = async () => {
          await api(`/api/cognita/loops/${encodeURIComponent(b.dataset.cgPhloop)}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "done" }) });
          await refreshBootstrap(true);
          showToast("约定已标记为完成~", "ok");
        };
      });
      root.querySelector("#cgAllowWebSearch")?.addEventListener("change", (e) => {
        saveSettingsPatch({ brain: { allowWebSearch: !!e.target.checked } }, "手机联网搜索权限已保存");
      });
      root.querySelectorAll("[data-cg-rekw]").forEach((b) => {
        b.onclick = () => {
          C.phoneScreen = "browser";
          C.searchQuery = b.dataset.cgRekw;
          rerender();
          document.getElementById("cgSearchBtn")?.click();
        };
      });
      root.querySelector("#cgPostMoment")?.addEventListener("click", async () => {
        C.phoneBusy = true; rerender();
        try {
          const r = await api("/api/cognita/phone/moment", { method: "POST" });
          if (r.entry) C.journal.unshift(r.entry);
          showToast("小鲸鱼发了一条新动态~", "ok");
        } catch (e) { showToast("发动态失败：" + e.message, "err"); }
        finally { C.phoneBusy = false; rerender(); }
      });
      root.querySelectorAll("[data-cg-like]").forEach((b) => {
        b.onclick = async () => {
          const at = Number(b.dataset.cgLike);
          const r = await api("/api/cognita/phone/like", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ at }) });
          const item = C.journal.find((x) => Number(x.at) === at);
          if (item && r.entry) { item.liked = r.entry.liked; item.likes = r.entry.likes; }
          rerender();
        };
      });
      root.querySelector("#cgSearchBtn")?.addEventListener("click", async () => {
        const q = (root.querySelector("#cgSearchInp")?.value || "").trim();
        if (!q) return;
        C.searchQuery = q; C.phoneBusy = true; C.browsePage = null; rerender();
        try {
          const r = await api("/api/cognita/phone/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: q }) });
          C.searchResults = r.results || [];
          const jr = await api("/api/cognita/phone/journal").catch(() => null);
          if (jr?.entries) C.journal = jr.entries;
        } catch (e) { showToast("搜索失败：" + e.message, "err"); }
        finally { C.phoneBusy = false; rerender(); }
      });
      root.querySelectorAll("[data-cg-browse]").forEach((b) => {
        b.onclick = async () => {
          C.phoneBusy = true; rerender();
          try {
            const r = await api("/api/cognita/phone/browse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: b.dataset.cgBrowse }) });
            C.browsePage = r;
            if (r.entry) C.journal.unshift(r.entry);
            showToast("已记入小鲸鱼的个人见闻层", "ok");
          } catch (e) { showToast("读取网页失败：" + e.message, "err"); }
          finally { C.phoneBusy = false; rerender(); }
        };
      });
      root.querySelector("#cgCloseBrowse")?.addEventListener("click", () => { C.browsePage = null; rerender(); });
      root.querySelectorAll("[data-cg-speak]").forEach((btn) => {
        btn.onclick = () => playTtsText(btn.dataset.cgSpeak);
      });
      root.querySelectorAll("[data-cg-regen]").forEach((btn) => {
        btn.onclick = async () => {
          if (C.chatBusy) return;
          C.chatBusy = true; rerender();
          try {
            await api("/api/cognita/chat/regenerate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ assistantEid: btn.dataset.cgRegen }),
            });
            showToast("已重新生成该条回复", "ok");
          } catch (e) { showToast("重生成失败：" + e.message, "err"); }
          finally { C.chatBusy = false; await syncPhoneLive(); rerender(); }
        };
      });
      root.querySelectorAll("[data-cg-editmsg]").forEach((btn) => {
        btn.onclick = async () => {
          const eid = btn.dataset.cgEditmsg;
          const cur = C.chatHistory.find((x) => x.eid === eid);
          const next = prompt("修改这条消息内容（将同步更新 FTS5 与向量记忆）：", cur?.text || "");
          if (next === null || !next.trim() || next.trim() === (cur?.text || "").trim()) return;
          try {
            await api(`/api/cognita/events/${encodeURIComponent(eid)}/edit`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text: next.trim() }),
            });
            if (cur) cur.text = next.trim();
            showToast("消息已更新并同步记忆库", "ok");
            rerender();
          } catch (e) { showToast("编辑失败：" + e.message, "err"); }
        };
      });
      root.querySelectorAll("[data-cg-pinmsg]").forEach((btn) => {
        btn.onclick = async () => {
          const eid = btn.dataset.cgPinmsg;
          const cur = C.chatHistory.find((x) => x.eid === eid);
          const pinned = !cur?.pinned;
          try {
            await api("/api/cognita/events/pin", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ eid, pinned }),
            });
            if (cur) cur.pinned = pinned;
            showToast(pinned ? "已置顶该条记忆" : "已取消置顶", "ok");
            rerender();
          } catch (e) { showToast("操作失败：" + e.message, "err"); }
        };
      });
      root.querySelectorAll("[data-cg-delmsg]").forEach((btn) => {
        btn.onclick = async () => {
          const eid = btn.dataset.cgDelmsg;
          if (!confirm("确认墓碑隐藏这条消息？（可在三层记忆回收站恢复）")) return;
          try {
            await api("/api/cognita/events/tombstone", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ eid }),
            });
            C.chatHistory = C.chatHistory.filter((x) => x.eid !== eid);
            showToast("已删除该条消息", "ok");
            rerender();
          } catch (e) { showToast("删除失败：" + e.message, "err"); }
        };
      });

      root.querySelector("#cgPhSyncNow")?.addEventListener("click", async () => {
        await syncPhoneLive();
        showToast("已同步最新 QQ 状态与消息", "ok");
      });
      root.querySelector("#cgPhConnectQQ")?.addEventListener("click", async () => {
        await api("/api/cognita/bridge/start", { method: "POST" });
        setTimeout(() => syncPhoneLive(), 1200);
        showToast("正在连接本地 QQ 桥接…", "ok");
      });
      ensureChatSyncTimer();
      syncPhoneLive();

      const log = root.querySelector("#cgChatLog");
      if (log) log.scrollTop = log.scrollHeight;
    }

    // Memory workbench
    if (viewId === "cognita_memory") {
      const fetchEventsNow = async () => {
        const qs = `limit=80&q=${encodeURIComponent(C.eventsQuery)}&speaker=${encodeURIComponent(C.eventsSpeaker)}&scope=${encodeURIComponent(C.eventsScope || "all")}&day=${encodeURIComponent(C.eventsDay)}${C.eventsPinnedOnly ? "&pinned=1" : ""}${C.eventsDeletedOnly ? "&onlyDeleted=1" : ""}`;
        C.eventsData = await api(`/api/cognita/events?${qs}`);
        rerender();
      };
      root.querySelectorAll("[data-cg-mtab]").forEach((b) => { b.onclick = () => { C.memTab = b.dataset.cgMtab; rerender(); }; });
      root.querySelector("#cgVecBackfillBtn")?.addEventListener("click", async () => {
        C.vecBusy = true; rerender();
        try {
          const r = await api("/api/cognita/vectors/backfill", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ batchSize: 128 }) });
          await refreshBootstrap(false);
          const okMsg = (r.embedded || 0) > 0
            ? `本轮已向量化 ${r.embedded} 条（总进度 ${r.progress?.pct ?? 0}% · ${r.progress?.dim || 1024}维）`
            : `全部记忆已完成向量化（${r.progress?.vectorizedEvents || 0}/${r.progress?.totalEvents || 0}）`;
          showToast(r.ok ? okMsg : (r.skipped === "embed_offline" ? "本地向量服务 (18765/11435/11434) 离线，请先在「核配置」或本地启动向量服务" : (r.error || "向量化跳过")), r.ok ? "ok" : "err");
        } catch (e) { showToast("向量补全失败：" + e.message, "err"); }
        finally { C.vecBusy = false; rerender(); }
      });
      root.querySelector("#cgEvtSearch")?.addEventListener("click", () => {
        C.eventsQuery = root.querySelector("#cgEvtQ")?.value || "";
        fetchEventsNow();
      });
      root.querySelector("#cgEvtDaySel")?.addEventListener("change", (e) => {
        C.eventsDay = e.target.value;
        fetchEventsNow();
      });
      root.querySelector("#cgEvtPinFilter")?.addEventListener("click", () => {
        C.eventsPinnedOnly = !C.eventsPinnedOnly;
        fetchEventsNow();
      });
      root.querySelectorAll("[data-cg-pin]").forEach((b) => {
        b.onclick = async () => {
          const [eid, flag] = b.dataset.cgPin.split(":");
          await api("/api/cognita/events/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eid, pinned: flag === "1", imp: flag === "1" ? 5 : 2 }) });
          showToast(flag === "1" ? "已置顶为核心记忆（召回优先永不忘）" : "已取消核心置顶", "ok");
          fetchEventsNow();
        };
      });
      root.querySelector("#cgAuditBeliefsBtn")?.addEventListener("click", async () => {
        C.auditBeliefBusy = true; rerender();
        try {
          const r = await api("/api/cognita/brain/self-audit", { method: "POST" });
          C.beliefs = (await api("/api/cognita/beliefs")).items || [];
          showToast(r.text || "AI 自动审查完成", r.ok ? "ok" : "err");
        } catch (e) { showToast("审查失败：" + e.message, "err"); }
        finally { C.auditBeliefBusy = false; rerender(); }
      });
      root.querySelector("#cgExtractBeliefsBtn")?.addEventListener("click", async () => {
        C.extractBusy = true; rerender();
        try {
          const r = await api("/api/cognita/beliefs/extract", { method: "POST" });
          C.beliefs = (await api("/api/cognita/beliefs")).items || [];
          C.graphData = null;
          showToast(r.text || "提炼完成", r.ok ? "ok" : "err");
        } catch (e) { showToast("提炼失败：" + e.message, "err"); }
        finally { C.extractBusy = false; rerender(); }
      });
      root.querySelector("#cgBuildTopicsBtn")?.addEventListener("click", async () => {
        C.topicsBusy = true; rerender();
        try {
          const r = await api("/api/cognita/topics/build", { method: "POST" });
          C.topics = r.topics || [];
          C.segments = r.segments || [];
          C.graphData = null;
          showToast(`话题归档完成：新增 ${r.segmentsCreated || 0} 段摘要，当前共 ${C.topics.length} 个独立话题`, "ok");
        } catch (e) { showToast("话题归档失败：" + e.message, "err"); }
        finally { C.topicsBusy = false; rerender(); }
      });
      root.querySelectorAll("[data-cg-tppin]").forEach((b) => {
        b.onclick = async () => {
          const [tid, flag] = b.dataset.cgTppin.split(":");
          await api(`/api/cognita/topics/${encodeURIComponent(tid)}/pin`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pinned: flag === "1" }) });
          const tp = await api("/api/cognita/topics");
          C.topics = tp.topics || [];
          showToast(flag === "1" ? "已常驻挂载该话题到每轮对话" : "已取消常驻挂载（仍可随时关键词唤醒）", "ok");
          rerender();
        };
      });
      root.querySelectorAll("[data-cg-tpmerge]").forEach((b) => {
        b.onclick = async () => {
          C.topicsBusy = true; rerender();
          try {
            const r = await api(`/api/cognita/topics/${encodeURIComponent(b.dataset.cgTpmerge)}/merge`, { method: "POST" });
            const tp = await api("/api/cognita/topics");
            C.topics = tp.topics || [];
            C.segments = tp.segments || [];
            showToast(r.skipped ? "当前没有待合并的新分段摘要" : `已完成话题滚动合并（合并 ${r.mergedCount || 0} 段）`, "ok");
          } catch (e) { showToast("合并失败：" + e.message, "err"); }
          finally { C.topicsBusy = false; rerender(); }
        };
      });
      root.querySelectorAll("[data-cg-tpedit]").forEach((b) => {
        b.onclick = async () => {
          const tid = b.dataset.cgTpedit;
          const cur = (C.topics || []).find((x) => x.tid === tid);
          if (!cur) return;
          const title = prompt("修改话题标题：", cur.title || "");
          if (title === null || !title.trim()) return;
          const summary = prompt("修改话题摘要（留空保持原样）：", cur.summary || "");
          if (summary === null) return;
          try {
            await api(`/api/cognita/topics/${encodeURIComponent(tid)}/edit`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ title: title.trim(), summary: summary.trim() || cur.summary }),
            });
            const tp = await api("/api/cognita/topics");
            C.topics = tp.topics || [];
            C.graphData = null;
            showToast("话题档案已更新", "ok");
            rerender();
          } catch (e) { showToast("编辑话题失败：" + e.message, "err"); }
        };
      });
      root.querySelectorAll("[data-cg-tpcombine]").forEach((b) => {
        b.onclick = async () => {
          const srcTid = b.dataset.cgTpcombine;
          const src = (C.topics || []).find((x) => x.tid === srcTid);
          const others = (C.topics || []).filter((x) => x.tid !== srcTid);
          if (!others.length) { showToast("至少需要 2 个话题档案才能合并", "err"); return; }
          const menu = others.map((x, i) => `${i + 1}. ${x.title}`).join("\n");
          const pick = prompt(`要把「${src?.title || srcTid}」合并进哪个目标话题？请输入序号：\n${menu}`, "1");
          if (pick === null) return;
          const target = others[Number(pick) - 1];
          if (!target) { showToast("无效的目标序号", "err"); return; }
          try {
            await api("/api/cognita/topics/merge", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ sourceTid: srcTid, targetTid: target.tid }),
            });
            const tp = await api("/api/cognita/topics");
            C.topics = tp.topics || [];
            C.segments = tp.segments || [];
            C.graphData = null;
            showToast(`已将「${src?.title}」合并到「${target.title}」`, "ok");
            rerender();
          } catch (e) { showToast("合并话题失败：" + e.message, "err"); }
        };
      });
      root.querySelectorAll("[data-cg-tpdel]").forEach((b) => {
        b.onclick = async () => {
          if (!confirm("确定删除该话题档案？（原始聊天事件不会被删除）")) return;
          await api(`/api/cognita/topics/${encodeURIComponent(b.dataset.cgTpdel)}/delete`, { method: "POST" });
          const tp = await api("/api/cognita/topics");
          C.topics = tp.topics || [];
          C.segments = tp.segments || [];
          C.graphData = null;
          showToast("已删除话题档案", "ok");
          rerender();
        };
      });
      root.querySelector("#cgBuildChaptersBtn")?.addEventListener("click", async () => {
        C.chaptersBusy = true; rerender();
        try {
          const r = await api("/api/cognita/chapters/build", { method: "POST" });
          C.chapters = r.chapters || [];
          C.graphData = null;
          showToast(`回忆篇章整理完成：新生成 ${r.createdCount || 0} 个篇章（共 ${C.chapters.length} 个）`, "ok");
        } catch (e) { showToast("生成篇章失败：" + e.message, "err"); }
        finally { C.chaptersBusy = false; rerender(); }
      });
      root.querySelectorAll("[data-cg-espk]").forEach((b) => {
        b.onclick = () => { C.eventsSpeaker = b.dataset.cgEspk; fetchEventsNow(); };
      });
      root.querySelectorAll("[data-cg-escope]").forEach((b) => {
        b.onclick = () => { C.eventsScope = b.dataset.cgEscope; fetchEventsNow(); };
      });
      root.querySelector("#cgEvtTrashToggle")?.addEventListener("click", () => {
        C.eventsDeletedOnly = !C.eventsDeletedOnly;
        fetchEventsNow();
      });
      root.querySelectorAll("[data-cg-tomb]").forEach((b) => {
        b.onclick = async () => {
          await api("/api/cognita/events/tombstone", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eid: b.dataset.cgTomb }) });
          showToast("已墓碑隐藏该条事件（证据链保留）", "ok");
          fetchEventsNow();
        };
      });
      root.querySelectorAll("[data-cg-restore]").forEach((b) => {
        b.onclick = async () => {
          await api("/api/cognita/events/tombstone", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eid: b.dataset.cgRestore, restore: true }) });
          showToast("已从墓碑回收站恢复事件", "ok");
          fetchEventsNow();
        };
      });
      root.querySelectorAll("[data-cg-bflt]").forEach((b) => { b.onclick = () => { C.beliefFilter = b.dataset.cgBflt; rerender(); }; });
      root.querySelector("#cgAddBelief")?.addEventListener("click", async () => {
        const txt = prompt("输入新的生效结论（例如：主人喜欢喝冰美式）：");
        if (!txt?.trim()) return;
        await api("/api/cognita/beliefs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ predicate: txt.trim(), kind: "fact", status: "active" }) });
        C.beliefs = (await api("/api/cognita/beliefs")).items || [];
        showToast("已添加生效结论", "ok");
        rerender();
      });
      root.querySelectorAll("[data-cg-brev]").forEach((b) => {
        b.onclick = async () => {
          const [bid, action] = b.dataset.cgBrev.split(":");
          const note = action === "reject"
            ? (prompt("驳回原因（可选）：", "不准确") ?? "")
            : (action === "pending" ? "主人取消采纳，退回待确认" : "主人确认采纳");
          await api(`/api/cognita/beliefs/${encodeURIComponent(bid)}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, note }) });
          C.beliefs = (await api("/api/cognita/beliefs")).items || [];
          const msg = action === "approve" ? "结论已采纳生效" : (action === "pending" ? "已取消采纳，不再注入对话" : "结论已驳回");
          showToast(msg, "ok");
          rerender();
        };
      });
      root.querySelectorAll("[data-cg-lflt]").forEach((b) => {
        b.onclick = () => { C.loopFilter = b.dataset.cgLflt; rerender(); };
      });
      root.querySelector("#cgCleanLoopsBtn")?.addEventListener("click", async () => {
        const r = await api("/api/cognita/loops/cleanup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ purgeClosed: true }) });
        await refreshBootstrap(true);
        showToast(`已清理 ${r.removed || 0} 条已结案/过期记录`, "ok");
      });
      root.querySelector("#cgAddLoopBtn")?.addEventListener("click", async () => {
        const txt = (root.querySelector("#cgNewLoopTxt")?.value || "").trim();
        if (!txt) return;
        await api("/api/cognita/loops", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: txt }) });
        await refreshBootstrap(true);
        showToast("已加入未了结事项（常驻回带）", "ok");
      });
      root.querySelectorAll("[data-cg-loop]").forEach((b) => {
        b.onclick = async () => {
          const [id, status] = b.dataset.cgLoop.split(":");
          await api(`/api/cognita/loops/${encodeURIComponent(id)}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
          await refreshBootstrap(true);
        };
      });
      root.querySelectorAll("[data-cg-loopdel]").forEach((b) => {
        b.onclick = async () => {
          await api(`/api/cognita/loops/${encodeURIComponent(b.dataset.cgLoopdel)}/delete`, { method: "POST" });
          C.graphData = null;
          await refreshBootstrap(true);
          showToast("已彻底删除该约定", "ok");
        };
      });
      root.querySelector("#cgRunRecall")?.addEventListener("click", async () => {
        C.recallQuery = root.querySelector("#cgRecallQ")?.value || "";
        const r = await api("/api/cognita/recall/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: C.recallQuery }) });
        C.recallResult = r.recall;
        rerender();
      });
      root.querySelector("#cgRunDigestBtn")?.addEventListener("click", async () => {
        C.digestBusy = true; rerender();
        try {
          await api("/api/cognita/digest/run", { method: "POST" });
          await refreshBootstrap(false);
          showToast("摘要生成完成（未了结事项已保护）", "ok");
        } catch (e) { showToast("摘要失败：" + e.message, "err"); }
        finally { C.digestBusy = false; rerender(); }
      });
    }

    // 3D Graph
    if (viewId === "cognita_graph") {
      const mountNow = () => {
        const cvs = root.querySelector("#cgGraphCanvas");
        if (!cvs || !C.graphData) return;
        const inst = window.CognitaGraph?.mount(cvs, C.graphData, {
          filter: C.graphFilter,
          search: C.graphSearch,
          selectedId: C.graphSelected?.id || null,
          pathHighlight: C.graphPathHighlight || [],
          onSelectNode: async (node) => {
            C.graphSelected = node;
            C.graphEvidence = null;
            if (node) {
              try {
                C.graphEvidence = await api(`/api/cognita/graph/evidence?id=${encodeURIComponent(node.id)}&label=${encodeURIComponent(node.label || "")}&type=${encodeURIComponent(node.type || "")}`);
              } catch {}
            }
            rerender();
          },
        });
        C.graphInst = inst;
        root.querySelector("#cgGraphPhysics")?.addEventListener("click", () => inst?.togglePhysics());
        root.querySelector("#cgGraphReset")?.addEventListener("click", () => {
          C.graphSelected = null;
          C.graphEvidence = null;
          C.graphSearch = "";
          C.graphPathHighlight = [];
          C.graphPathText = "";
          C.graphLinkSource = null;
          inst?.resetCamera();
          rerender();
        });
      };
      if (!C.graphData) {
        api("/api/cognita/graph").then((d) => { C.graphError = ""; C.graphData = d; rerender(); }).catch((e) => { C.graphError = e?.message || "加载失败"; rerender(); });
      } else {
        mountNow();
      }
      root.querySelector("#cgGraphRetryBtn")?.addEventListener("click", () => {
        C.graphError = "";
        C.graphData = null;
        rerender();
      });
      root.querySelectorAll("[data-cg-gflt]").forEach((b) => { b.onclick = () => { C.graphFilter = b.dataset.cgGflt; rerender(); }; });
      root.querySelector("#cgGraphSearch")?.addEventListener("input", (e) => {
        C.graphSearch = e.target.value;
        C.graphInst?.setSearch(C.graphSearch);
      });
      root.querySelector("#cgGraphClearSearch")?.addEventListener("click", () => {
        C.graphSearch = "";
        C.graphInst?.setSearch("");
        rerender();
      });
      root.querySelector("#cgFindPathBtn")?.addEventListener("click", async () => {
        if (!C.graphLinkSource || !C.graphSelected) return;
        const r = await api(`/api/cognita/graph/path?from=${encodeURIComponent(C.graphLinkSource)}&to=${encodeURIComponent(C.graphSelected.id)}`);
        C.graphPathHighlight = r.path || [];
        C.graphPathText = r.text || "";
        showToast(r.text || "查询完成", r.ok ? "ok" : "err");
        rerender();
      });
      root.querySelector("#cgLinkFromSel")?.addEventListener("click", async () => {
        if (!C.graphSelected) return;
        if (!C.graphLinkSource) {
          C.graphLinkSource = C.graphSelected.id;
          showToast("已选为连边起点，再点击目标节点即可连线", "ok");
          rerender();
        } else if (C.graphLinkSource === C.graphSelected.id) {
          C.graphLinkSource = null;
          rerender();
        } else {
          await api("/api/cognita/graph/edge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: C.graphLinkSource, target: C.graphSelected.id }) });
          C.graphLinkSource = null;
          C.graphData = await api("/api/cognita/graph");
          showToast("已添加手动关联边", "ok");
          rerender();
        }
      });
    }

    // Emotion 7-Axis Studio
    if (viewId === "cognita_emotion") {
      root.querySelectorAll("[data-cg-emo]").forEach((inp) => {
        inp.oninput = () => {
          const k = inp.dataset.cgEmo;
          const lbl = root.querySelector(`#cgEmoVal_${k}`);
          if (lbl) lbl.textContent = `${inp.value} / 100`;
        };
        inp.onchange = async () => {
          const k = inp.dataset.cgEmo;
          const r = await api("/api/cognita/emotion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [k]: Number(inp.value) }) });
          if (C.boot) C.boot.emotion = r.emotion;
          showToast("情绪轴已更新", "ok");
          rerender();
        };
      });
      root.querySelectorAll("[data-cg-emopreset]").forEach((btn) => {
        btn.onclick = async () => {
          const presets = {
            clingy:  { clingy: 95, possessive: 86, jealous: 45, angry: 10, happy: 78, worried: 32, wronged: 20 },
            happy:   { clingy: 80, possessive: 72, jealous: 25, angry: 5,  happy: 96, worried: 18, wronged: 10 },
            jealous: { clingy: 88, possessive: 92, jealous: 88, angry: 38, happy: 35, worried: 46, wronged: 62 },
            wronged: { clingy: 92, possessive: 78, jealous: 52, angry: 24, happy: 25, worried: 55, wronged: 88 },
          };
          const v = presets[btn.dataset.cgEmopreset];
          if (!v) return;
          const r = await api("/api/cognita/emotion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ v }) });
          if (C.boot) C.boot.emotion = r.emotion;
          showToast(`已切换心境预设：${btn.textContent}`, "ok");
          rerender();
        };
      });
      root.querySelector("#cgResetEmo")?.addEventListener("click", async () => {
        const r = await api("/api/cognita/emotion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reset: true }) });
        if (C.boot) C.boot.emotion = r.emotion;
        showToast("已重置为人设基准值", "ok");
        rerender();
      });

      const collectEmoProfileFromDom = () => {
        const cur = C.emoProfile || {};
        const base = {}, gain = {}, idlePerHour = {}, idleNotifiedPerHour = {};
        EMO_META.forEach((m) => {
          base[m.key] = Number(root.querySelector(`[data-cg-pbase="${m.key}"]`)?.value ?? cur.base?.[m.key] ?? 50);
          gain[m.key] = Number(root.querySelector(`[data-cg-pgain="${m.key}"]`)?.value ?? cur.gain?.[m.key] ?? 1);
          idlePerHour[m.key] = Number(root.querySelector(`[data-cg-pidle="${m.key}"]`)?.value ?? cur.idlePerHour?.[m.key] ?? 0);
          idleNotifiedPerHour[m.key] = Number(root.querySelector(`[data-cg-pnoti="${m.key}"]`)?.value ?? cur.idleNotifiedPerHour?.[m.key] ?? 0);
        });
        const rules = [];
        root.querySelectorAll("[data-cg-rule-row]").forEach((row) => {
          const idx = row.getAttribute("data-cg-rule-row");
          const label = (root.querySelector(`[data-cg-rlabel="${idx}"]`)?.value || "").trim();
          const pattern = (root.querySelector(`[data-cg-rpat="${idx}"]`)?.value || "").trim();
          const delta = {};
          EMO_META.forEach((m) => {
            const v = Number(root.querySelector(`[data-cg-rdelta="${idx}:${m.key}"]`)?.value || 0);
            if (v) delta[m.key] = v;
          });
          if (label) rules.push({ id: cur.rules?.[Number(idx)]?.id || `r_${Date.now()}_${idx}`, label, pattern, delta });
        });
        return {
          archetype: (root.querySelector("#cgProfArchetype")?.value || cur.archetype || "").trim(),
          summary: (root.querySelector("#cgProfSummary")?.value || cur.summary || "").trim(),
          autoEvolve: !!root.querySelector("#cgEmoAutoEvolve")?.checked,
          base, gain, idlePerHour, idleNotifiedPerHour, rules,
        };
      };

      root.querySelector("#cgEmoProfileToggle")?.addEventListener("click", () => {
        C.emoProfileOpen = !C.emoProfileOpen;
        rerender();
      });
      root.querySelector("#cgEmoAutoEvolve")?.addEventListener("change", async (e) => {
        const r = await api("/api/cognita/emotion/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ autoEvolve: !!e.target.checked }) });
        if (r?.profile) C.emoProfile = r.profile;
        showToast(e.target.checked ? "已开启随人设/上下文自动配置情绪参数" : "已关闭自动演进，仅使用当前手动参数", "ok");
      });
      root.querySelector("#cgEmoAiGenerate")?.addEventListener("click", async () => {
        C.emoGenBusy = true; rerender();
        try {
          const r = await api("/api/cognita/emotion/profile/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ includeContext: true }) });
          if (r?.profile) { C.emoProfile = r.profile; C.emoProfileOpen = true; }
          showToast(r?.text || "快判定 AI 已生成专属情绪配置", r?.ok ? "ok" : "err");
        } catch (e) { showToast("AI 生成失败：" + e.message, "err"); }
        finally { C.emoGenBusy = false; rerender(); }
      });
      root.querySelector("#cgEmoAddRule")?.addEventListener("click", () => {
        const draft = collectEmoProfileFromDom();
        draft.rules.push({ id: `r_${Date.now()}`, label: "新触发事件", pattern: "关键词1|关键词2", delta: { happy: 5 } });
        C.emoProfile = { ...(C.emoProfile || {}), ...draft };
        rerender();
      });
      root.querySelectorAll("[data-cg-rdel]").forEach((btn) => {
        btn.onclick = () => {
          const idx = Number(btn.getAttribute("data-cg-rdel"));
          const draft = collectEmoProfileFromDom();
          draft.rules.splice(idx, 1);
          C.emoProfile = { ...(C.emoProfile || {}), ...draft };
          rerender();
        };
      });
      root.querySelector("#cgEmoSaveProfile")?.addEventListener("click", async () => {
        const draft = collectEmoProfileFromDom();
        const r = await api("/api/cognita/emotion/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
        if (r?.profile) C.emoProfile = r.profile;
        showToast(r?.text || "情绪性格参数已保存", "ok");
        rerender();
      });
      const triggerUnified = async (mode) => {
        C.unifiedInspectBusy = true; rerender();
        try {
          const r = await api("/api/cognita/inspect/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode }) });
          if (r?.emotion && C.boot) C.boot.emotion = r.emotion;
          if (r?.profile) C.emoProfile = r.profile;
          C.unifiedInspect = r;
          showToast(r?.summary || "统一快判定巡检完成", "ok");
        } catch (e) { showToast("统一巡检失败：" + e.message, "err"); }
        finally { C.unifiedInspectBusy = false; rerender(); }
      };
      root.querySelector("#cgRunUnifiedRegular")?.addEventListener("click", () => triggerUnified("regular"));
      root.querySelector("#cgRunUnifiedRecheck")?.addEventListener("click", () => triggerUnified("recheck"));
      // Sticker Library handlers
      root.querySelectorAll("[data-cg-sflt]").forEach((b) => {
        b.onclick = () => { C.stickerMoodFilter = b.dataset.cgSflt; rerender(); };
      });
      root.querySelector("#cgStkUploadMood")?.addEventListener("change", (e) => { C.stickerUploadMood = e.target.value; });
      root.querySelector("#cgStkEnable")?.addEventListener("change", (e) => {
        saveSettingsPatch({ enableStickers: !!e.target.checked }, e.target.checked ? "已开启自动发表情包" : "已关闭自动发表情包");
      });
      root.querySelector("#cgStkAutoCollect")?.addEventListener("change", (e) => {
        saveSettingsPatch({ autoCollectStickers: !!e.target.checked }, e.target.checked ? "已开启自动收藏 QQ 表情包" : "已关闭自动收藏 QQ 表情包");
      });
      root.querySelector("#cgStkOpenDir")?.addEventListener("click", async () => {
        await api("/api/cognita/stickers/open", { method: "POST" });
        showToast("已打开本地表情包文件夹", "ok");
      });
      root.querySelector("#cgStkUploadBtn")?.addEventListener("click", () => {
        root.querySelector("#cgStkFile")?.click();
      });
      root.querySelector("#cgStkFile")?.addEventListener("change", async (e) => {
        const files = [...(e.target.files || [])];
        if (!files.length) return;
        C.stickerBusy = true; rerender();
        let okCount = 0;
        try {
          for (const f of files) {
            const dataBase64 = await new Promise((resolve, reject) => {
              const rd = new FileReader();
              rd.onload = () => resolve(String(rd.result || ""));
              rd.onerror = reject;
              rd.readAsDataURL(f);
            });
            await api("/api/cognita/stickers/upload", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mood: C.stickerUploadMood, name: f.name, dataBase64 }),
            });
            okCount++;
          }
          showToast(`已成功上传 ${okCount} 张表情包到「${C.stickerUploadMood}」`, "ok");
          await loadStickersData();
        } catch (err) {
          showToast("上传表情包失败：" + err.message, "err");
        } finally {
          C.stickerBusy = false; rerender();
        }
      });
      root.querySelectorAll("[data-cg-stkdel]").forEach((btn) => {
        btn.onclick = async () => {
          const [mood, file] = btn.dataset.cgStkdel.split("::");
          if (!confirm(`确定删除表情包「${mood}/${file}」？`)) return;
          await api("/api/cognita/stickers/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mood, file }) });
          showToast("已删除表情包", "ok");
          await loadStickersData();
        };
      });
    }

    // Usage stats (cognita_usage)
    if (viewId === "cognita_usage") {
      root.querySelectorAll("[data-cg-urange]").forEach((btn) => {
        btn.onclick = () => loadUsageData(btn.dataset.cgUrange);
      });
      root.querySelector("#cgUsageRefresh")?.addEventListener("click", () => loadUsageData(C.usageRange));
    }

    // Phase 2: Skills, 6-Dim Auth, Learn, Audit
    if (viewId === "cognita_skills") {
      root.querySelectorAll("[data-cg-stab]").forEach((b) => { b.onclick = () => { C.skillsTab = b.dataset.cgStab; rerender(); }; });
      root.querySelector("#cgRefreshP2")?.addEventListener("click", () => loadPhase2SkillsData());
      root.querySelector("#cgToggleAddSkill")?.addEventListener("click", () => { C.showAddSkill = !C.showAddSkill; rerender(); });
      root.querySelector("#cgSaveSkillBtn")?.addEventListener("click", async () => {
        const kid = (root.querySelector("#cgSkId")?.value || "").trim();
        const goal = (root.querySelector("#cgSkGoal")?.value || "").trim();
        const danger = root.querySelector("#cgSkDanger")?.value || "normal";
        const expect = (root.querySelector("#cgSkExpect")?.value || "").trim();
        if (!goal) { showToast("请填写技能目标", "err"); return; }
        await api("/api/cognita/skills", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kid, goal, danger, expect }) });
        C.showAddSkill = false;
        showToast("技能已保存（旧版已归档并失效旧授权）", "ok");
        await loadPhase2SkillsData();
      });
      root.querySelector("#cgSkParam")?.addEventListener("input", (e) => { C.skillQueryParam = e.target.value; });
      root.querySelectorAll("[data-cg-skrun]").forEach((b) => {
        b.onclick = async () => {
          const q = (root.querySelector("#cgSkParam")?.value || C.skillQueryParam || "").trim();
          const r = await api(`/api/cognita/skills/${encodeURIComponent(b.dataset.cgSkrun)}/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q ? { query: q } : {}) });
          showToast(r.ok ? r.text : `[拒绝 @ ${r.denyAt || "check"}] ${r.reason || r.text}${r.suggestion ? " — " + r.suggestion : ""}`, r.ok ? "ok" : "err");
          await loadPhase2SkillsData();
        };
      });
      root.querySelectorAll("[data-cg-skfail]").forEach((b) => {
        b.onclick = async () => {
          const r = await api(`/api/cognita/skills/${encodeURIComponent(b.dataset.cgSkfail)}/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ simulateFail: true }) });
          showToast(r.text || r.reason || "已记录失败", "err");
          await loadPhase2SkillsData();
        };
      });
      root.querySelectorAll("[data-cg-skrb]").forEach((b) => {
        b.onclick = async () => {
          const r = await api(`/api/cognita/skills/${encodeURIComponent(b.dataset.cgSkrb)}/rollback`, { method: "POST" });
          showToast(r.ok ? `已回滚至 v${r.skill?.version}` : (r.error || "无旧版可回滚"), r.ok ? "ok" : "err");
          await loadPhase2SkillsData();
        };
      });
      root.querySelectorAll("[data-cg-skact]").forEach((b) => {
        b.onclick = async () => {
          await api(`/api/cognita/skills/${encodeURIComponent(b.dataset.cgSkact)}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "active" }) });
          showToast("技能已恢复 active", "ok");
          await loadPhase2SkillsData();
        };
      });
      root.querySelectorAll("[data-cg-grant]").forEach((b) => {
        b.onclick = async () => {
          const [skillId, duration] = b.dataset.cgGrant.split(":");
          const r = await api("/api/cognita/auth/grant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ skillId, duration }) });
          showToast(r.ok ? `已授予 ${skillId} (${duration}) 授权` : `[红线拦截 @ ${r.denyAt}] ${r.reason}`, r.ok ? "ok" : "err");
          await loadPhase2SkillsData();
        };
      });
      root.querySelectorAll("[data-cg-rev]").forEach((b) => {
        b.onclick = async () => {
          await api("/api/cognita/auth/revoke", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gid: b.dataset.cgRev }) });
          showToast("已收回授权", "ok");
          await loadPhase2SkillsData();
        };
      });
      root.querySelector("#cgAutoLearnChk")?.addEventListener("change", (e) => {
        saveSettingsPatch({ brain: { autoApproveLearn: !!e.target.checked } }, e.target.checked ? "已开启学习反思 AI 全自动审核与定期复检" : "已切换为学习反思手动审核模式");
      });
      root.querySelector("#cgRunLearnAutoAudit")?.addEventListener("click", async () => {
        C.learnAuditBusy = true; rerender();
        try {
          const r = await api("/api/cognita/learn/auto-audit", { method: "POST" });
          showToast(r.text || "AI 自动初审完成", r.ok ? "ok" : "err");
          await loadPhase2SkillsData();
        } catch (e) { showToast("AI 自动初审失败：" + e.message, "err"); }
        finally { C.learnAuditBusy = false; rerender(); }
      });
      root.querySelector("#cgRunLearnRecheck")?.addEventListener("click", async () => {
        C.learnRecheckBusy = true; rerender();
        try {
          const r = await api("/api/cognita/learn/recheck", { method: "POST" });
          showToast(r.text || "AI 后续复检完成", r.ok ? "ok" : "err");
          await loadPhase2SkillsData();
        } catch (e) { showToast("AI 后续复检失败：" + e.message, "err"); }
        finally { C.learnRecheckBusy = false; rerender(); }
      });
      root.querySelector("#cgRunReflect")?.addEventListener("click", async () => {
        const r = await api("/api/cognita/learn/reflect", { method: "POST" });
        showToast(`反思完成：新增 ${r.added || 0} 条候选`, "ok");
        await loadPhase2SkillsData();
      });
      root.querySelector("#cgRunDeepReflect")?.addEventListener("click", async () => {
        C.deepReflectBusy = true; rerender();
        try {
          const r = await api("/api/cognita/learn/deep-reflect", { method: "POST" });
          showToast(r.text || `深度复盘完成：新增 ${r.added || 0} 条`, r.ok ? "ok" : "err");
          await loadPhase2SkillsData();
        } catch (e) { showToast("深度复盘失败：" + e.message, "err"); }
        finally { C.deepReflectBusy = false; rerender(); }
      });
      root.querySelectorAll("[data-cg-lrev]").forEach((b) => {
        b.onclick = async () => {
          const [cid, mode] = b.dataset.cgLrev.split(":");
          const toAnti = mode === "anti";
          const reason = toAnti ? (prompt("写入反例库的原因：", "不希望小鲸鱼这样表现") ?? "") : "";
          if (toAnti && !reason.trim()) return;
          await api(`/api/cognita/learn/${encodeURIComponent(cid)}/revoke`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ toAnti, reason }) });
          showToast(toAnti ? "已撤回规则并写入反例库" : "已停用该条学习规则", "ok");
          await loadPhase2SkillsData();
        };
      });
      root.querySelectorAll("[data-cg-lapp]").forEach((b) => {
        b.onclick = async () => {
          await api(`/api/cognita/learn/${encodeURIComponent(b.dataset.cgLapp)}/approve`, { method: "POST" });
          showToast("候选已采纳生效", "ok");
          await loadPhase2SkillsData();
        };
      });
      root.querySelectorAll("[data-cg-lrej]").forEach((b) => {
        b.onclick = async () => {
          const reason = prompt("否决必须填写原因（将写入反例库，防重复犯错）：", "不够准确");
          if (!reason?.trim()) return;
          const r = await api(`/api/cognita/learn/${encodeURIComponent(b.dataset.cgLrej)}/reject`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: reason.trim() }) });
          showToast(r.ok ? "已否决并写入反例库" : (r.error || "否决失败"), r.ok ? "ok" : "err");
          await loadPhase2SkillsData();
        };
      });
      root.querySelectorAll("[data-cg-anti-restore]").forEach((b) => {
        b.onclick = async () => {
          const [idxStr, mode] = b.dataset.cgAntiRestore.split(":");
          const item = (C.learnData?.antiExamples || [])[Number(idxStr)];
          if (!item?.text) return;
          const toLeft = mode === "left";
          const r = await api("/api/cognita/learn/anti/restore", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: item.text, toLeft }),
          });
          showToast(r.text || (toLeft ? "已捞回左侧待审区" : "已从回收站移除"), r.ok ? "ok" : "err");
          await loadPhase2SkillsData();
        };
      });
      root.querySelectorAll("[data-cg-aflt]").forEach((b) => { b.onclick = () => { C.auditFilter = b.dataset.cgAflt; rerender(); }; });
    }

    // Phase 2: QQ Bridge, Game TTS & Local Companion Services
    if (viewId === "cognita_bridge") {
      root.querySelectorAll("[data-cg-brtab]").forEach((btn) => {
        btn.onclick = () => { C.bridgeTab = btn.dataset.cgBrtab; rerender(); };
      });
      root.querySelector("#cgSaveGameTtsBtn")?.addEventListener("click", async () => {
        await saveSettingsPatch({
          tts: {
            gameVoiceEnabled: !!root.querySelector("#cgGameTtsEnabled")?.checked,
            gameVoiceMaxChars: Math.max(20, Math.min(140, Number(root.querySelector("#cgGameTtsMaxChars")?.value ?? 60))),
            gameTestText: (root.querySelector("#cgGameTtsTestTxt")?.value || "").trim() || "主人小心后面有苦力怕！快往左边跳！",
          },
        }, "游戏 TTS 语音配置已保存");
        rerender();
      });
      root.querySelector("#cgGameTtsTestBtn")?.addEventListener("click", async () => {
        const txt = (root.querySelector("#cgGameTtsTestTxt")?.value || "").trim() || "主人小心后面有苦力怕！快往左边跳！";
        C.gameTtsBusy = true; rerender();
        try {
          const r = await fetch("/api/cognita/tts/speak", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: txt.slice(0, 200), voice: C.boot?.settings?.tts?.voice || "" }),
          });
          if (r.ok) {
            const blob = await r.blob();
            if (C.gameTtsAudioUrl) try { URL.revokeObjectURL(C.gameTtsAudioUrl); } catch {}
            C.gameTtsAudioUrl = URL.createObjectURL(blob);
            showToast("游戏 TTS 语音合成成功，正在播放", "ok");
          } else {
            const j = await r.json().catch(() => ({}));
            if ((j.fallbackBrowser || r.status === 503) && "speechSynthesis" in window) {
              window.speechSynthesis.cancel();
              const u = new SpeechSynthesisUtterance(txt);
              u.lang = "zh-CN";
              window.speechSynthesis.speak(u);
              showToast("Breeze TTS 2 未启动，已用浏览器语音兜底播报", "ok");
            } else {
              showToast("游戏语音测试失败：" + (j.error || r.status), "err");
            }
          }
        } catch (e) { showToast("游戏语音测试失败：" + e.message, "err"); }
        finally { C.gameTtsBusy = false; rerender(); }
      });
      root.querySelector("#cgRefreshServices")?.addEventListener("click", () => loadPhase2BridgeData());
      root.querySelectorAll("[data-cg-svstart]").forEach((b) => {
        b.onclick = async () => {
          const r = await api("/api/cognita/services/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: b.dataset.cgSvstart }) });
          showToast(r.ok ? r.text : (r.error || "启动失败"), r.ok ? "ok" : "err");
          setTimeout(() => loadPhase2BridgeData(), 1500);
        };
      });
      root.querySelectorAll("[data-cg-svstop]").forEach((b) => {
        b.onclick = async () => {
          const r = await api("/api/cognita/services/stop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: b.dataset.cgSvstop }) });
          showToast(r.ok ? r.text : (r.error || "停止失败"), r.ok ? "ok" : "err");
          setTimeout(() => loadPhase2BridgeData(), 800);
        };
      });
      root.querySelectorAll("[data-cg-svopen]").forEach((b) => {
        b.onclick = async () => {
          const r = await api("/api/cognita/services/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: b.dataset.cgSvopen }) });
          showToast(r.ok ? r.text : (r.error || "打开失败"), r.ok ? "ok" : "err");
        };
      });
      const saveQqFromDom = async (toastMsg = "QQ 桥接与回复策略已保存") => {
        const gMode = root.querySelector("#cgQqGroupMode")?.value || "off";
        const pMode = root.querySelector("#cgQqPrivateMode")?.value || "all";
        const rFmt = root.querySelector("#cgQqReplyFormat")?.value || "text";
        const gProb = Math.max(0, Math.min(100, Number(root.querySelector("#cgQqGroupProb")?.value ?? 25)));
        const friendWl = root.querySelector("#cgQqFriendWl")?.value || "";
        const friendBl = root.querySelector("#cgQqFriendBl")?.value || "";
        await saveSettingsPatch({
          qq: {
            snowDir: root.querySelector("#cgQqDir")?.value || "",
            wsUrl: root.querySelector("#cgQqWs")?.value || "",
            ownerQQ: root.querySelector("#cgQqOwner")?.value || "",
            friendWhitelist: friendWl,
            friendBlacklist: friendBl,
            groupWhitelist: root.querySelector("#cgQqGroupWl")?.value || "",
            groupBlacklist: root.querySelector("#cgQqGroupBl")?.value || "",
            whitelist: friendWl,
            blacklist: friendBl,
            autoReply: !!root.querySelector("#cgQqAuto")?.checked,
            replyFormat: rFmt,
            privateMode: pMode,
            replyPrivate: pMode !== "off",
            ownerOnly: pMode === "owner_only",
            quietMuteReply: !!root.querySelector("#cgQqQuietMute")?.checked,
            groupMode: gMode,
            groupAtOnly: gMode === "at_only",
            groupReplyProb: gProb,
            groupAtAlwaysReply: !!root.querySelector("#cgQqGroupAtAlways")?.checked,
            replyCooldownSec: Math.max(0, Number(root.querySelector("#cgQqCooldown")?.value ?? 0)),
            ignoreKeywords: root.querySelector("#cgQqIgnoreKw")?.value || "",
          },
        }, toastMsg);
      };
      root.querySelector("#cgSaveQq")?.addEventListener("click", () => saveQqFromDom());
      root.querySelector("#cgQqReplyFormat")?.addEventListener("change", () => saveQqFromDom("QQ 回复形式已保存"));
      root.querySelector("#cgQqPrivateMode")?.addEventListener("change", () => saveQqFromDom("私聊回复策略已保存"));
      root.querySelector("#cgQqGroupMode")?.addEventListener("change", async () => {
        await saveQqFromDom("群聊回复策略已保存");
        rerender();
      });
      root.querySelector("#cgQqGroupProbRange")?.addEventListener("input", (e) => {
        const num = root.querySelector("#cgQqGroupProb");
        if (num) num.value = e.target.value;
      });
      root.querySelector("#cgQqGroupProbRange")?.addEventListener("change", async () => {
        await saveQqFromDom("群聊随机回复概率已保存");
        rerender();
      });
      root.querySelector("#cgQqGroupProb")?.addEventListener("change", async (e) => {
        const v = Math.max(0, Math.min(100, Number(e.target.value ?? 25)));
        e.target.value = String(v);
        const rng = root.querySelector("#cgQqGroupProbRange");
        if (rng) rng.value = String(v);
        await saveQqFromDom(`群聊随机回复概率已设为 ${v}%`);
        rerender();
      });
      root.querySelector("#cgQqGroupAtAlways")?.addEventListener("change", () => saveQqFromDom("群内 @ 必回设置已保存"));
      root.querySelector("#cgQqAuto")?.addEventListener("change", () => saveQqFromDom("QQ 自动回复开关已保存"));
      root.querySelector("#cgQqQuietMute")?.addEventListener("change", () => saveQqFromDom("静默时段免打扰已保存"));
      const patchBridgeStatusDom = (br) => {
        if (!br) return;
        C.bridgeData = br;
        const topBadge = root.querySelector("#cgBridgeTopBadge");
        if (topBadge) {
          topBadge.style.color = br.on ? "#34d399" : "#fbbf24";
          topBadge.textContent = br.on ? `🟢 已连接 (${br.selfId || "在线"})` : br.connecting ? "🟡 连接中…" : "⚪ 未连接";
        }
        const statsLine = root.querySelector("#cgBridgeStatsLine");
        if (statsLine) {
          statsLine.innerHTML = `收消息 ${br.recv || 0} · 发消息 ${br.sent || 0} · 目标：<code>${esc(br.url || "ws://127.0.0.1:3001/")}</code>${br.lastErr ? `<div style="color:#fb7185;margin-top:3px">${esc(br.lastErr)}</div>` : ""}`;
        }
        const liveBar = root.querySelector("#cgBridgeLiveBar");
        if (liveBar) {
          liveBar.style.background = br.on ? "rgba(16,185,129,0.14)" : br.connecting ? "rgba(251,191,36,0.12)" : "rgba(148,163,184,0.10)";
          liveBar.style.borderColor = br.on ? "rgba(52,211,153,0.48)" : br.connecting ? "rgba(251,191,36,0.42)" : "rgba(148,163,184,0.28)";
          liveBar.innerHTML = `
            <div style="display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:700;color:${br.on ? "#34d399" : br.connecting ? "#fbbf24" : "#cbd5e1"}">
              <span>${br.on ? "🟢 已连接 QQ" : br.connecting ? "🟡 正在连接 OneBot WS…" : "⚪ 未连接 QQ"}</span>
              ${br.on && br.selfId ? `<span style="font-weight:500;color:#e2e8f0">账号：<code>${esc(br.selfId)}</code></span>` : ""}
            </div>
            <div class="muted" style="font-size:11.5px">
              ${br.on ? `目标 <code>${esc(br.url || "ws://127.0.0.1:3001/")}</code> · 收 ${br.recv || 0} / 发 ${br.sent || 0}` : (br.lastErr ? `<span style="color:#fb7185">${esc(br.lastErr)}</span>` : "点击下方「连接 QQ」建立 OneBot WS 长连接")}
            </div>`;
        }
        const startBtn = root.querySelector("#cgBridgeStart");
        if (startBtn) {
          startBtn.className = br.on ? "btn" : "btn pri";
          startBtn.style.borderColor = br.on ? "rgba(52,211,153,0.55)" : "";
          startBtn.style.color = br.on ? "#34d399" : "";
          startBtn.textContent = br.on ? "✅ 已连接 QQ（重连）" : "🔌 连接 QQ";
        }
        const pre = root.querySelector("#cgBridgeLogsPre");
        if (pre) {
          const atBottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 24;
          pre.textContent = (br.logs || []).join("\n") || "(等待连接 SnowLuma OneBot WS…)";
          if (atBottom) pre.scrollTop = pre.scrollHeight;
        }
      };
      if (C.bridgePollTimer) { clearInterval(C.bridgePollTimer); C.bridgePollTimer = null; }
      C.bridgePollTimer = setInterval(async () => {
        if (!document.querySelector("#cgBridgeLiveBar")) {
          clearInterval(C.bridgePollTimer);
          C.bridgePollTimer = null;
          return;
        }
        const br = await api("/api/cognita/bridge/status").catch(() => null);
        if (br && document.querySelector("#cgBridgeLiveBar")) patchBridgeStatusDom(br);
      }, 3000);

      root.querySelector("#cgBridgeStart")?.addEventListener("click", async () => {
        await saveQqFromDom("");
        const r = await api("/api/cognita/bridge/start", { method: "POST" });
        showToast(r.ok ? r.text : (r.error || "连接失败"), r.ok ? "ok" : "err");
        setTimeout(async () => {
          const br = await api("/api/cognita/bridge/status").catch(() => null);
          if (br) patchBridgeStatusDom(br);
        }, 800);
        setTimeout(async () => {
          const br = await api("/api/cognita/bridge/status").catch(() => null);
          if (br) patchBridgeStatusDom(br);
        }, 2500);
      });
      root.querySelector("#cgBridgeStop")?.addEventListener("click", async () => {
        await api("/api/cognita/bridge/stop", { method: "POST" });
        showToast("已断开 QQ 桥接", "ok");
        const br = await api("/api/cognita/bridge/status").catch(() => null);
        if (br) patchBridgeStatusDom(br);
      });
      root.querySelector("#cgBridgeTest")?.addEventListener("click", async () => {
        const owner = root.querySelector("#cgQqOwner")?.value || C.boot?.settings?.qq?.ownerQQ || "";
        if (!owner) { showToast("请先填写主人 QQ 号", "err"); return; }
        try {
          await api("/api/cognita/bridge/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "private", targetId: owner, text: "主人，小鲸鱼的 QQ 桥接测试联通啦~" }) });
          showToast("测试消息已发送到主人 QQ", "ok");
        } catch (e) { showToast(e.message, "err"); }
      });
      const saveTtsSwitch = (toastMsg = "语音开关已保存") => {
        saveSettingsPatch({
          tts: {
            enabled: !!root.querySelector("#cgTtsEnabled")?.checked,
            autoPlayWeb: !!root.querySelector("#cgTtsAutoWeb")?.checked,
          },
        }, toastMsg);
      };
      root.querySelector("#cgTtsEnabled")?.addEventListener("change", () => saveTtsSwitch("语音功能开关已保存"));
      root.querySelector("#cgTtsAutoWeb")?.addEventListener("change", () => saveTtsSwitch("网页自动朗读设置已保存"));
      root.querySelector("#cgTtsInp")?.addEventListener("input", (e) => { C.ttsText = e.target.value; });
      root.querySelector("#cgTtsSpeakBtn")?.addEventListener("click", async () => {
        const text = (root.querySelector("#cgTtsInp")?.value || C.ttsText || "").trim();
        if (!text) return;
        C.ttsBusy = true; rerender();
        try {
          const res = await playTtsText(text, { updatePreview: true });
          if (res?.ok && res.mode === "server") showToast("语音合成完成", "ok");
        } finally {
          C.ttsBusy = false; rerender();
        }
      });
    }

    // Together PLAY Plugin Events (cognita_play)
    if (viewId === "cognita_play") {
      const curGid = C.playData?.activeGame?.id || C.playData?.activeGameId || "";
      root.querySelector("#cgPlayGoTts")?.addEventListener("click", () => {
        C.bridgeTab = "game_tts";
        window.__RELAY_BRIDGE__?.navigate?.("cognita_bridge");
      });
      root.querySelector("#cgPlayToggleNewGame")?.addEventListener("click", () => { C.playShowNewGame = !C.playShowNewGame; rerender(); });
      root.querySelector("#cgPlayToggleAddSkill")?.addEventListener("click", () => { C.playShowAddSkill = !C.playShowAddSkill; rerender(); });
      root.querySelectorAll("[data-cg-playgame]").forEach((btn) => {
        btn.onclick = async () => {
          C.playLastLearned = null;
          C.playData = await api("/api/cognita/play/select", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: btn.dataset.cgPlaygame }) });
          showToast(`已打开《${C.playData?.activeGame?.name || ""}》专属技能书`, "ok");
          rerender();
        };
      });
      root.querySelectorAll("[data-cg-psktab]").forEach((btn) => {
        btn.onclick = () => { C.playSkillTab = btn.dataset.cgPsktab; rerender(); };
      });
      root.querySelector("#cgPlayCreateGameBtn")?.addEventListener("click", async () => {
        const name = (root.querySelector("#cgPlayNewName")?.value || "").trim();
        if (!name) { showToast("请输入游戏名称", "err"); return; }
        const r = await api("/api/cognita/play/game/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            enName: (root.querySelector("#cgPlayNewEn")?.value || "").trim(),
            category: (root.querySelector("#cgPlayNewCat")?.value || "").trim() || "自定义游戏",
            desc: (root.querySelector("#cgPlayNewDesc")?.value || "").trim(),
          }),
        });
        if (r.state) C.playData = r.state;
        C.playShowNewGame = false;
        showToast(`已新建《${name}》游戏技能书`, "ok");
        rerender();
      });
      const savePlaySwitch = async () => {
        C.playData = await api("/api/cognita/play/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            autoLearn: !!root.querySelector("#cgPlayAutoLearn")?.checked,
            autoVoice: !!root.querySelector("#cgPlayAutoVoice")?.checked,
          }),
        });
        showToast("陪玩开关已保存", "ok");
      };
      root.querySelector("#cgPlayAutoLearn")?.addEventListener("change", savePlaySwitch);
      root.querySelector("#cgPlayAutoVoice")?.addEventListener("change", savePlaySwitch);

      const speakPlayReply = async (text) => {
        if (!text) return;
        const autoV = C.playData?.settings?.autoVoice !== false && C.boot?.settings?.tts?.gameVoiceEnabled !== false;
        if (!autoV) return;
        try {
          const r = await fetch("/api/cognita/tts/speak", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: text.slice(0, 140), voice: C.boot?.settings?.tts?.voice || "" }),
          });
          if (r.ok) {
            const blob = await r.blob();
            if (C.playAudioUrl) try { URL.revokeObjectURL(C.playAudioUrl); } catch {}
            C.playAudioUrl = URL.createObjectURL(blob);
            rerender();
          } else if ("speechSynthesis" in window) {
            window.speechSynthesis.cancel();
            const u = new SpeechSynthesisUtterance(text);
            u.lang = "zh-CN";
            window.speechSynthesis.speak(u);
          }
        } catch {}
      };

      const sendPlayTurn = async (captureScreen = false) => {
        const inp = root.querySelector("#cgPlayInput");
        const text = (inp?.value || "").trim();
        if (!captureScreen && !text) { showToast("请输入战局或要教她的技巧，或直接点「截屏看画面」", "err"); return; }
        C.playBusy = true; C.playLastLearned = null; rerender();
        try {
          const r = await api("/api/cognita/play/turn", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ gameId: curGid, text, captureScreen }),
          });
          if (r.state) C.playData = r.state;
          if (r.learnedItem) C.playLastLearned = r.learnedItem;
          C.playBusy = false; rerender();
          if (r.reply) await speakPlayReply(r.reply);
        } catch (e) {
          showToast("陪玩回复失败：" + e.message, "err");
          C.playBusy = false; rerender();
        }
      };
      root.querySelector("#cgPlayTextSend")?.addEventListener("click", () => sendPlayTurn(false));
      root.querySelector("#cgPlayCaptureSend")?.addEventListener("click", () => sendPlayTurn(true));
      root.querySelector("#cgPlayInput")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendPlayTurn(false); }
      });

      root.querySelector("#cgPlaySaveSkillBtn")?.addEventListener("click", async () => {
        const tip = (root.querySelector("#cgPlaySkTip")?.value || "").trim();
        if (!tip) { showToast("请输入技巧做法", "err"); return; }
        const r = await api("/api/cognita/play/skill/add", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            gameId: curGid,
            kind: C.playSkillTab === "learned" ? "learned" : "manual",
            trigger: (root.querySelector("#cgPlaySkTrigger")?.value || "").trim(),
            tip,
            avoid: (root.querySelector("#cgPlaySkAvoid")?.value || "").trim(),
          }),
        });
        if (r.state) C.playData = r.state;
        C.playShowAddSkill = false;
        showToast("已写入当前游戏技能书", "ok");
        rerender();
      });
      root.querySelector("#cgPlayGenSkills")?.addEventListener("click", async () => {
        C.playBusy = true; rerender();
        try {
          const r = await api("/api/cognita/play/skill/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid }) });
          if (r.state) C.playData = r.state;
          showToast(`已为当前游戏自动整理 ${r.added || 0} 条攻略技巧`, "ok");
        } catch (e) { showToast("整理失败：" + e.message, "err"); }
        finally { C.playBusy = false; rerender(); }
      });
      root.querySelector("#cgPlayManualLearn")?.addEventListener("click", async () => {
        const note = prompt("输入这局刚学到的经验或教训（留空则自动分析最近战局）：", "");
        if (note === null) return;
        C.playBusy = true; rerender();
        try {
          const r = await api("/api/cognita/play/learn", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, note: note.trim() || "请从近期战局中提炼一条可复用的游戏技巧", source: note.trim() ? "主人亲授" : "实战复盘" }) });
          if (r.state) C.playData = r.state;
          if (r.learned && r.item) {
            C.playLastLearned = r.item;
            showToast(`已自主学习记录：[${r.item.trigger}]`, "ok");
          } else {
            showToast("当前内容未提炼出新技巧（或技能书已有重复）", "ok");
          }
        } catch (e) { showToast("学习失败：" + e.message, "err"); }
        finally { C.playBusy = false; rerender(); }
      });
      root.querySelectorAll("[data-cg-pskd]").forEach((btn) => {
        btn.onclick = async () => {
          const [kind, skillId] = String(btn.dataset.cgPskd || "").split(":");
          C.playData = await api("/api/cognita/play/skill/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, kind, skillId }) });
          showToast("已删除该条技巧", "ok");
          rerender();
        };
      });
      root.querySelectorAll("[data-cg-pskp]").forEach((btn) => {
        btn.onclick = async () => {
          C.playData = await api("/api/cognita/play/skill/promote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, skillId: btn.dataset.cgPskp }) });
          showToast("已升格为固定技巧技能", "ok");
          rerender();
        };
      });
      root.querySelectorAll("[data-cg-pskm]").forEach((btn) => {
        btn.onclick = async () => {
          C.playData = await api("/api/cognita/play/skill/mastery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, skillId: btn.dataset.cgPskm, delta: 1 }) });
          showToast("技巧熟练度 +1", "ok");
          rerender();
        };
      });
      root.querySelector("#cgPlayAddMemBtn")?.addEventListener("click", async () => {
        const txt = (root.querySelector("#cgPlayMemInp")?.value || "").trim();
        if (!txt) return;
        C.playData = await api("/api/cognita/play/memory/add", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, text: txt }) });
        showToast("已写入该游戏专属记忆", "ok");
        rerender();
      });
      root.querySelectorAll("[data-cg-pmemd]").forEach((btn) => {
        btn.onclick = async () => {
          C.playData = await api("/api/cognita/play/memory/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, memId: btn.dataset.cgPmemd }) });
          rerender();
        };
      });
      root.querySelector("#cgPlayFinishBtn")?.addEventListener("click", async () => {
        C.playBusy = true; rerender();
        try {
          const r = await api("/api/cognita/play/finish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid }) });
          if (r.state) C.playData = r.state;
          showToast(`本局高光已回流主记忆：${String(r.highlight || "").slice(0, 30)}`, "ok");
        } catch (e) { showToast("结算失败：" + e.message, "err"); }
        finally { C.playBusy = false; rerender(); }
      });
    }

    // Settings
    if (viewId === "cognita_settings") {
      root.querySelectorAll("[data-cg-apitab]").forEach((btn) => {
        btn.onclick = () => {
          C.apiTab = btn.dataset.cgApitab;
          rerender();
        };
      });
      const collectCustomApiFromDom = () => {
        const models = {};
        ROLE_META.forEach((rm) => {
          models[rm.key] = {
            model: (root.querySelector(`[data-cg-cmod="${rm.key}"]`)?.value || "").trim(),
            url: (root.querySelector(`[data-cg-curl="${rm.key}"]`)?.value || "").trim(),
            key: (root.querySelector(`[data-cg-ckey="${rm.key}"]`)?.value || "").trim(),
          };
        });
        return {
          baseUrl: (root.querySelector("#cgCustBaseUrl")?.value || "").trim(),
          apiKey: (root.querySelector("#cgCustApiKey")?.value || "").trim(),
          models,
        };
      };
      const activateModeHandler = async (targetMode) => {
        if (targetMode === "custom") {
          const domCustom = root.querySelector("#cgCustBaseUrl") ? collectCustomApiFromDom() : (C.boot?.settings?.customApi || {});
          const hasUrl = Boolean(domCustom.baseUrl || domCustom.models?.main?.url);
          if (!hasUrl) {
            showToast("请先填写自定义 Base URL 并保存，再启用自定义 API 模式", "err");
            return;
          }
          if (root.querySelector("#cgCustBaseUrl")) {
            await saveSettingsPatch({ apiMode: "custom", customApi: domCustom, brain: { agyTakeover: false } }, "已切换并启用自定义外部 API 模式");
          } else {
            await saveSettingsPatch({ apiMode: "custom", brain: { agyTakeover: false } }, "已切换并启用自定义外部 API 模式");
          }
        } else if (targetMode === "agy") {
          await saveSettingsPatch({ apiMode: "relay", brain: { agyTakeover: true } }, "已切换并启用 AGY 接管模式（主对话交 AGY 内核，后台大脑走本机中转站）");
        } else {
          await saveSettingsPatch({ apiMode: "relay", brain: { agyTakeover: false } }, "已切换并启用本机中转站 API 模式");
        }
        C.apiTab = targetMode;
        rerender();
      };
      root.querySelector("#cgActivateApiMode")?.addEventListener("click", (e) => activateModeHandler(e.currentTarget.dataset.cgTargetmode));

      root.querySelectorAll("[data-cg-roletest]").forEach((btn) => {
        btn.onclick = async () => {
          const [tab, role] = String(btn.dataset.cgRoletest || "").split(":");
          const stateKey = `${tab}:${role}`;
          const kind = role === "embed" ? "embed" : (role === "vision" ? "vision" : "chat");
          let baseUrl = "";
          let apiKey = "";
          let model = "";
          if (tab === "relay") {
            if (role === "embed") {
              baseUrl = (root.querySelector("#cgEmbedUrl")?.value || "").trim();
              apiKey = (root.querySelector("#cgEmbedKey")?.value || "").trim();
              model = (root.querySelector("#cgEmbedModel")?.value || "bge-m3").trim();
            } else {
              baseUrl = "http://127.0.0.1:8787/v1";
              apiKey = root.querySelector(`[data-cg-rolekey="${role}"]`)?.value || "";
              model = root.querySelector(`[data-cg-rolemod="${role}"]`)?.value || (role === "vision" ? "" : (root.querySelector(`[data-cg-rolemod="main"]`)?.value || C.boot?.settings?.models?.main?.model || ""));
            }
          } else {
            const gUrl = (root.querySelector("#cgCustBaseUrl")?.value || "").trim();
            const gKey = (root.querySelector("#cgCustApiKey")?.value || "").trim();
            const rUrl = (root.querySelector(`[data-cg-curl="${role}"]`)?.value || "").trim();
            const rKey = (root.querySelector(`[data-cg-ckey="${role}"]`)?.value || "").trim();
            const rMod = (root.querySelector(`[data-cg-cmod="${role}"]`)?.value || "").trim();
            baseUrl = role === "embed" ? rUrl : (rUrl || gUrl);
            apiKey = rKey || gKey;
            model = rMod || (role === "embed" ? "bge-m3" : (role === "vision" ? "" : (root.querySelector(`[data-cg-cmod="main"]`)?.value || "").trim()));
          }
          C.roleTestState[stateKey] = { busy: true, ok: false, msg: "正在探测…" };
          rerender();
          try {
            const r = await api("/api/cognita/api/test", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ kind, baseUrl, apiKey, model }),
            });
            if (r.ok) {
              const detail = kind === "embed"
                ? `✓ 嵌入正常 · ${r.dim} 维 · ${r.latencyMs}ms`
                : (kind === "vision" ? `✓ 视觉识图正常 · ${r.latencyMs}ms` : `✓ 模型连通 · ${r.latencyMs}ms`);
              C.roleTestState[stateKey] = { busy: false, ok: true, msg: detail };
              showToast(`${role} ${detail}`, "ok");
            } else {
              const errMsg = `✕ ${r.error || "测试失败"}`;
              C.roleTestState[stateKey] = { busy: false, ok: false, msg: errMsg };
              showToast(`${role} 测试失败：${r.error || "请检查配置"}`, "err");
            }
          } catch (e) {
            C.roleTestState[stateKey] = { busy: false, ok: false, msg: `✕ ${e.message}` };
            showToast(`${role} 测试失败：${e.message}`, "err");
          }
          rerender();
        };
      });

      root.querySelector("#cgTestTtsApiBtn")?.addEventListener("click", async () => {
        const baseUrl = (root.querySelector("#cgTtsUrl")?.value || "").trim();
        const apiKey = (root.querySelector("#cgTtsApiKey")?.value || "").trim();
        const model = (root.querySelector("#cgTtsModel")?.value || "tts-1").trim() || "tts-1";
        const voice = (root.querySelector("#cgTtsVoice")?.value || "default").trim() || "default";
        C.ttsApiTestState = { busy: true, ok: false, msg: "正在合成测试语音…" };
        rerender();
        try {
          const r = await fetch("/api/cognita/api/test", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "tts", baseUrl, apiKey, model, voice }),
          });
          const ct = r.headers.get("content-type") || "";
          if (r.ok && (ct.startsWith("audio/") || ct.includes("octet-stream"))) {
            const blob = await r.blob();
            const ms = r.headers.get("x-tts-latency-ms") || "";
            const url = URL.createObjectURL(blob);
            const audio = new Audio(url);
            audio.onended = () => { try { URL.revokeObjectURL(url); } catch {} };
            audio.play().catch(() => {});
            const msg = `✓ 语音合成成功 (${Math.max(1, Math.round(blob.size / 1024))}KB${ms ? ` · ${ms}ms` : ""})，已自动试播`;
            C.ttsApiTestState = { busy: false, ok: true, msg };
            showToast(msg, "ok");
          } else {
            const j = await r.json().catch(() => ({}));
            if (j.fallbackBrowser && typeof window !== "undefined" && "speechSynthesis" in window) {
              window.speechSynthesis.cancel();
              const u = new SpeechSynthesisUtterance("测试语音成功");
              u.lang = "zh-CN";
              window.speechSynthesis.speak(u);
              const msg = "⚠ 本地 Breeze 8080 未启动，已自动使用浏览器中文语音兜底试播";
              C.ttsApiTestState = { busy: false, ok: false, warn: true, msg };
              showToast(msg, "ok");
            } else {
              const msg = `✕ ${j.error || `HTTP ${r.status}`}`;
              C.ttsApiTestState = { busy: false, ok: false, msg };
              showToast("语音 API 测试失败：" + (j.error || r.status), "err");
            }
          }
        } catch (e) {
          C.ttsApiTestState = { busy: false, ok: false, msg: `✕ ${e.message}` };
          showToast("语音测试失败：" + e.message, "err");
        }
        rerender();
      });

      root.querySelector("#cgCustSaveBtn")?.addEventListener("click", async () => {
        const customApi = collectCustomApiFromDom();
        await saveSettingsPatch({ customApi }, "自定义外部 API 配置已保存");
      });
      const copyAgyText = async (txt, label) => {
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(txt);
          } else {
            const ta = document.createElement("textarea");
            ta.value = txt;
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            document.body.removeChild(ta);
          }
          showToast(`已复制「${label}」，直接粘贴到 AGY 对话框发送即可`, "ok");
        } catch {
          showToast("复制失败，请手动全选下方文本框复制", "err");
        }
      };
      root.querySelector("#cgCopyAgyStandby")?.addEventListener("click", () => {
        const txt = "请加载 cognita-chat 技能，调用 cognita_get_context 读取当前人设、穿搭、生理状态与最近聊天记录；如果有未回复消息立即通过 cognita_reply 回复，然后运行 node cognita-wait.mjs 进入 0-Token QQ 待机值班模式（满 50 轮或 7 万字自动执行 cognita-handoff.mjs 无缝换班）。";
        copyAgyText(txt, "AGY 值班启动口令");
      });
      root.querySelector("#cgCopyAgyOnce")?.addEventListener("click", () => {
        const txt = "请调用 cognita_get_context 查看小鲸鱼这边有没有新的 QQ 消息，如果有请按人设用 cognita_reply 回复。";
        copyAgyText(txt, "单次检查口令");
      });
      root.querySelector("#cgCustTestBtn")?.addEventListener("click", async () => {
        const baseUrl = (root.querySelector("#cgCustBaseUrl")?.value || "").trim();
        const apiKey = (root.querySelector("#cgCustApiKey")?.value || "").trim();
        if (!baseUrl) { showToast("请先填写自定义 Base URL", "err"); return; }
        C.customApiTesting = true; C.customApiStatus = null; rerender();
        try {
          const r = await api("/api/cognita/api/test", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ baseUrl, apiKey }),
          });
          C.customApiStatus = r;
          if (r.ok && Array.isArray(r.models)) C.customModelsFetched = r.models;
          showToast(r.ok ? `连接成功，拉取到 ${r.models?.length || 0} 个模型` : (r.error || "连接失败"), r.ok ? "ok" : "err");
        } catch (e) {
          C.customApiStatus = { ok: false, error: e.message };
          showToast("测试失败：" + e.message, "err");
        } finally {
          C.customApiTesting = false; rerender();
        }
      });

      root.querySelector("#cgSaveTtsApiBtn")?.addEventListener("click", () => {
        saveSettingsPatch({
          tts: {
            url: (root.querySelector("#cgTtsUrl")?.value || "").trim(),
            apiKey: (root.querySelector("#cgTtsApiKey")?.value || "").trim(),
            model: (root.querySelector("#cgTtsModel")?.value || "tts-1").trim() || "tts-1",
            voice: (root.querySelector("#cgTtsVoice")?.value || "default").trim() || "default",
          },
        }, "语音合成 TTS API 配置已保存");
      });

      root.querySelectorAll("[data-cg-rolekey]").forEach((sel) => {
        sel.onchange = () => saveSettingsPatch({ models: { [sel.dataset.cgRolekey]: { key: sel.value } } }, `${sel.dataset.cgRolekey} 密钥已保存`);
      });
      root.querySelectorAll("[data-cg-rolemod]").forEach((sel) => {
        sel.onchange = () => saveSettingsPatch({ models: { [sel.dataset.cgRolemod]: { model: sel.value } } }, `${sel.dataset.cgRolemod} 模型已保存：${sel.value || "跟随主对话"}`);
      });
      root.querySelector("#cgEmbedUrl")?.addEventListener("change", (e) => {
        saveSettingsPatch({ models: { embed: { url: e.target.value.trim() || "http://127.0.0.1:11434/v1" } } }, "向量服务地址已保存");
      });
      root.querySelector("#cgEmbedKey")?.addEventListener("change", (e) => {
        saveSettingsPatch({ models: { embed: { key: e.target.value.trim() } } }, "向量服务密钥已保存");
      });
      root.querySelector("#cgEmbedModel")?.addEventListener("change", (e) => {
        saveSettingsPatch({ models: { embed: { model: e.target.value.trim() || "bge-m3" } } }, "向量模型名称已保存");
      });
      root.querySelector("#cgOwnerName")?.addEventListener("change", (e) => {
        saveSettingsPatch({ ownerName: e.target.value.trim() || "小柒" }, "档案本名已保存");
      });
      root.querySelectorAll("[data-cg-callpreset]").forEach((btn) => {
        btn.onclick = () => {
          const inp = root.querySelector("#cgCallPrimary");
          if (inp) inp.value = btn.dataset.cgCallpreset;
          root.querySelector("#cgSaveAddressing")?.click();
        };
      });
      root.querySelector("#cgSaveAddressing")?.addEventListener("click", () => {
        const primary = (root.querySelector("#cgCallPrimary")?.value || "主人").trim() || "主人";
        const nicknames = String(root.querySelector("#cgCallNicknames")?.value || "").split(/[\s,，、]+/).map((x) => x.trim()).filter(Boolean);
        const selfCalls = String(root.querySelector("#cgSelfCalls")?.value || "").split(/[\s,，、]+/).map((x) => x.trim()).filter(Boolean);
        const realNamePolicy = root.querySelector("#cgRealNamePolicy")?.value || "rare";
        saveSettingsPatch({ addressing: { primary, nicknames, selfCalls, realNamePolicy } }, `称呼已更新：平时喊「${primary}」`);
      });
      root.querySelector("#cgAgentName")?.addEventListener("change", (e) => {
        saveSettingsPatch({ agentName: e.target.value.trim() || "小鲸鱼" }, "角色名称已保存");
      });
      root.querySelector("#cgRecentRounds")?.addEventListener("change", (e) => {
        const v = Math.max(8, Math.min(50, Number(e.target.value || 24)));
        saveSettingsPatch({ budget: { recentRounds: v } }, `热上下文已设为近 ${v} 轮（${v * 2} 条完整对话）`);
      });
      root.querySelector("#cgMaxInputChars")?.addEventListener("change", (e) => {
        const v = Math.max(6000, Math.min(100000, Number(e.target.value || 50000)));
        saveSettingsPatch({ budget: { maxInputChars: v } }, `单轮最大输入预算已设为 ${v} 字符`);
      });
      root.querySelector("#cgQuotaGb")?.addEventListener("change", (e) => {
        saveSettingsPatch({ quotaGb: Math.max(1, Math.min(200, Number(e.target.value || 20))) }, "存储配额已保存");
      });
      root.querySelector("#cgSavePersona")?.addEventListener("click", async () => {
        const text = root.querySelector("#cgPersonaTa")?.value || "";
        await api("/api/cognita/persona", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
        if (C.boot?.persona) C.boot.persona.text = text;
        showToast("小鲸鱼人格卡已保存（仅本地副本）", "ok");
      });
      if (!C.backupsLoaded && !C.backupsBusy) loadBackupsList(true);
      root.querySelector("#cgBackupBtn")?.addEventListener("click", async () => {
        const r = await api("/api/cognita/backup", { method: "POST" });
        showToast(`备份完成：${r.file}`, "ok");
        await loadBackupsList(true);
      });
      root.querySelector("#cgRefreshBackupsBtn")?.addEventListener("click", () => loadBackupsList(true));
      root.querySelectorAll("[data-cg-restorebk]").forEach((btn) => {
        btn.onclick = async () => {
          const file = btn.dataset.cgRestorebk;
          if (!confirm(`确定从备份快照「${file}」恢复结论层、未了结约定、见闻与情绪？\n（恢复前系统会自动先生成一份 pre-restore 安全快照留底）`)) return;
          try {
            const r = await api("/api/cognita/backup/restore", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ file, restoreSettings: false }),
            });
            await refreshBootstrap(false);
            await loadBackupsList(true);
            showToast(`已从 ${file} 恢复（安全留底：${r.preRestoreFile || "已保存"}）`, "ok");
          } catch (e) { showToast("恢复失败：" + e.message, "err"); }
        };
      });
      root.querySelector("#cgReimportBtn")?.addEventListener("click", async () => {
        if (!confirm("确认从 F:\\yy\\Cognita 只读重新导入记忆与表情包？（绝不修改原目录）")) return;
        const r = await api("/api/cognita/migrate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ force: true }) });
        await refreshBootstrap(false);
        await loadInitialChatAndJournal();
        showToast(`只读迁移完成：新增 ${r.migration?.importedCounts?.eventsImported || 0} 条事件`, "ok");
        rerender();
      });
    }
  }

  window.CognitaModule = {
    titles: {
      cognita: "养鱼 · 认知核总览",
      cognita_brain: "小鲸鱼 · 智脑内核中枢",
      cognita_chat: "小鲸鱼 · 像素世界",
      cognita_memory: "小鲸鱼 · 三层记忆工作台",
      cognita_graph: "小鲸鱼 · 3D 天文记忆星图",
      cognita_emotion: "小鲸鱼 · 情绪七轴",
      cognita_usage: "小鲸鱼 · 养鱼消耗统计",
      cognita_skills: "小鲸鱼 · 技能授权与学习回路",
      cognita_bridge: "小鲸鱼 · 通道回复形式与语音 TTS",
      cognita_settings: "小鲸鱼 · 核配置与模型",
    },
    views: {
      cognita: viewCognitaHome,
      cognita_brain: viewCognitaBrain,
      cognita_chat: viewCognitaChat,
      cognita_memory: viewCognitaMemory,
      cognita_graph: viewCognitaGraph,
      cognita_emotion: viewCognitaEmotion,
      cognita_usage: viewCognitaUsage,
      cognita_skills: viewCognitaSkills,
      cognita_bridge: viewCognitaBridge,
      cognita_settings: viewCognitaSettings,
    },
    onAfterRender,
    refreshCurrentView,
  };
})();
