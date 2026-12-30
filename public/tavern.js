/* ==========================================================================
   Standalone Built-In Tavern Studio UI (public/tavern.js — v21)
   - 7 Full Views: 酒馆总览 / 预设 / 角色(+世界书+扩展脚本) / 记忆 / 插件 / 聊天 / 酒馆设置
   - Full Character Import (PNG/JSON with embedded worldbook, regex & helper scripts),
     Create, Clone, Delete, Export, Multi-World Binding
   - Live Context Word & Token Meter + Prompt Inspector + Retry/Sound/Auto-Paint/Auto-Memory
   ========================================================================== */
(() => {
  const S = {
    loaded: false,
    loading: false,
    state: null,
    presets: [],
    characters: [],
    worlds: [],
    quickReplies: [],
    sounds: [],

    presetName: "",
    presetDoc: null,
    expandedPromptId: "",
    favCollapsed: false,

    charFile: "",
    charDoc: null,
    charTab: "info", // info | world | scripts
    charSearch: "",
    worldSource: "linked", // linked | embedded
    worldDoc: null,
    extraWorldDocs: [],
    worldSearch: "",
    expandedWiUid: null,

    memoryDoc: null,
    statusDoc: null,
    statusApiBusy: false,
    statusPatchInput: "",
    statusAddOpen: false,

    chatFiles: [],
    chatFile: "",
    chatHeader: null,
    chatMessages: [],
    chatBusy: false,
    chatAbort: null,
    genLiveText: "",
    genLiveMsgIdx: -1,
    promptPreviewOpen: false,
    editingMsgIdx: -1,
    editingText: "",
    aiRewriteBusy: false,
    localKeys: [],
    localModels: [],
    keysLoaded: false,
    charDropOpen: false,
    charDropSearch: "",
    qrPopOpen: false,
    statusHudOpen: true,
    keepStatusInChat: false,
    statusQuickEdit: false,
    settingsTab: "api", // api | engines | personas
    apiSubTab: "", // "" (follows active apiMode) | relay | custom
    vecStatus: null,
    vecBusy: false,
    showAddVecFolder: false,
    custModelsFetched: [],
    custProbeBusy: false,
    custProbeStatus: null,
    custDraft: null,
    apiTestState: {},
    paintBusy: false,
  };

  const TAVERN_PROVIDERS = [
    { id: "deepseek", label: "DeepSeek 官方", protocol: "openai", baseUrl: "https://api.deepseek.com/v1", headers: ["Authorization: Bearer <key>", "Content-Type: application/json"] },
    { id: "openai", label: "OpenAI 官方", protocol: "openai", baseUrl: "https://api.openai.com/v1", headers: ["Authorization: Bearer <key>", "Content-Type: application/json"] },
    { id: "anthropic", label: "Anthropic Claude 官方", protocol: "anthropic", baseUrl: "https://api.anthropic.com/v1", headers: ["x-api-key: <key>", "anthropic-version: 2023-06-01", "Content-Type: application/json"] },
    { id: "gemini", label: "Google Gemini 官方 (OpenAI 兼容)", protocol: "openai", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", headers: ["Authorization: Bearer <key>", "Content-Type: application/json"] },
    { id: "openrouter", label: "OpenRouter", protocol: "openai", baseUrl: "https://openrouter.ai/api/v1", headers: ["Authorization: Bearer <key>", "HTTP-Referer: http://127.0.0.1:8787", "X-Title: Cognita Tavern", "Content-Type: application/json"] },
    { id: "siliconflow", label: "硅基流动 SiliconFlow", protocol: "openai", baseUrl: "https://api.siliconflow.cn/v1", headers: ["Authorization: Bearer <key>", "Content-Type: application/json"] },
    { id: "zhipu", label: "智谱清言 BigModel", protocol: "openai", baseUrl: "https://open.bigmodel.cn/api/paas/v4", headers: ["Authorization: Bearer <key>", "Content-Type: application/json"] },
    { id: "moonshot", label: "月之暗面 Kimi / Moonshot", protocol: "openai", baseUrl: "https://api.moonshot.cn/v1", headers: ["Authorization: Bearer <key>", "Content-Type: application/json"] },
    { id: "qwen", label: "阿里通义千问 DashScope", protocol: "openai", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", headers: ["Authorization: Bearer <key>", "Content-Type: application/json"] },
    { id: "xai", label: "xAI Grok", protocol: "openai", baseUrl: "https://api.x.ai/v1", headers: ["Authorization: Bearer <key>", "Content-Type: application/json"] },
    { id: "custom_relay", label: "🔌 自定义第三方中转站 (One-API / New-API / 自建反代)", protocol: "openai", baseUrl: "", headers: ["Authorization / x-api-key (按协议自动)", "Accept: text/event-stream, application/json", "User-Agent: Cognita-Tavern/1.0", "+ 自定义附加请求头"] },
  ];

  const TAVERN_CUSTOM_ROLES = [
    { key: "main", label: "主对话 (main)", desc: "酒馆核心角色扮演对话与续写" },
    { key: "status", label: "状态栏同步 (status)", desc: "16 项角色状态栏同步与局部修改" },
    { key: "summary", label: "片段归档 (summary)", desc: "星忆档案 L0 剧情归档提炼" },
    { key: "resummary", label: "卷宗压缩 (resummary)", desc: "星忆档案 L1/L2 长程卷宗合并" },
    { key: "embed", label: "向量嵌入 (embed)", desc: "留空 URL 则继续使用本地 bge-m3" },
  ];

  function getProviderMeta(id) {
    return TAVERN_PROVIDERS.find((p) => p.id === id) || TAVERN_PROVIDERS[0];
  }

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function relayState() { return window.__RELAY_BRIDGE__?.getState?.() || {}; }
  function rerender() { window.__RELAY_BRIDGE__?.render?.(); }
  function showToast(msg, type) { window.__RELAY_BRIDGE__?.toast?.(msg, type); }

  async function api(url, opts) {
    const r = await fetch(url, opts);
    const j = await r.json();
    if (!r.ok) {
      const msg = (j?.error && typeof j.error === "object" ? j.error.message : j?.error) || `HTTP ${r.status}`;
      throw new Error(String(msg));
    }
    return j;
  }

  function deepMergeLocalState(cur, patch) {
    if (!cur || typeof cur !== "object") return patch;
    const out = { ...cur, ...patch };
    for (const k of ["assistant", "statusHud", "painter", "toolbox", "connection"]) {
      if (patch[k] && typeof patch[k] === "object") out[k] = { ...(cur[k] || {}), ...patch[k] };
    }
    if (patch.connection?.customRoles && typeof patch.connection.customRoles === "object") {
      const mergedRoles = { ...(cur.connection?.customRoles || {}) };
      for (const [rk, rv] of Object.entries(patch.connection.customRoles)) {
        if (rv && typeof rv === "object") mergedRoles[rk] = { ...(mergedRoles[rk] || {}), ...rv };
      }
      out.connection.customRoles = mergedRoles;
    }
    if (patch.chronicle && typeof patch.chronicle === "object") {
      const cc = cur.chronicle || {};
      const pc = patch.chronicle;
      const cv = cc.vector || {};
      const pv = pc.vector || {};
      out.chronicle = {
        ...cc,
        ...pc,
        assignments: { ...(cc.assignments || {}), ...(pc.assignments || {}) },
        prompts: { ...(cc.prompts || {}), ...(pc.prompts || {}) },
        injection: { ...(cc.injection || {}), ...(pc.injection || {}) },
        vector: {
          ...cv,
          ...pv,
          embedding: { ...(cv.embedding || {}), ...(pv.embedding || {}) },
          rerank: { ...(cv.rerank || {}), ...(pv.rerank || {}) },
          queryRewrite: { ...(cv.queryRewrite || {}), ...(pv.queryRewrite || {}) },
          recall: { ...(cv.recall || {}), ...(pv.recall || {}) },
        },
      };
    }
    return out;
  }

  async function saveStatePatch(patch) {
    // Synchronously update local state first so instant tab switches never lose edits!
    if (S.state) S.state = deepMergeLocalState(S.state, patch);
    try {
      const res = await api("/api/tavern/state", {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.state) S.state = res.state;
      return S.state;
    } catch (e) {
      showToast("保存配置失败：" + e.message, "err");
      return S.state;
    }
  }

  function optionListWithSaved(list, saved) {
    const arr = Array.isArray(list) ? [...list] : [];
    const s = String(saved || "").trim();
    if (s && !arr.includes(s)) arr.unshift(s);
    return arr;
  }

  function getActivePersona() {
    const list = S.state?.personas || [];
    return list.find((p) => p.id === S.state?.activePersonaId) || list[0] || { id: "user-default", name: "User", avatar: "", description: "" };
  }

  function getAvailableModels() {
    if (S.localModels.length) return S.localModels;
    const rs = relayState();
    const list = rs.models || rs.catalog || [];
    return list.map((m) => (typeof m === "string" ? m : m.id || m.name)).filter(Boolean);
  }

  async function ensureRelayResources() {
    if (S.keysLoaded) return;
    S.keysLoaded = true;
    try {
      const [kr, mr] = await Promise.all([
        api("/api/keys").catch(() => null),
        api("/api/models").catch(() => null),
      ]);
      if (kr) {
        S.localKeys = [
          ...(kr.virtual || []).map((k) => ({ label: `虚拟密钥 · ${k.name || k.id}`, key: k.key })),
          ...(kr.master || []).map((k) => ({ label: `主密钥 · ${String(k).slice(0, 10)}…`, key: k })),
        ];
      }
      if (mr) {
        const raw = Array.isArray(mr) ? mr : (mr.models || mr.data || mr.catalog || []);
        S.localModels = raw.map((m) => (typeof m === "string" ? m : m.id || m.name)).filter(Boolean);
      }
      rerender();
    } catch {}
  }

  async function loadStatusForChar(charName, doRender = false) {
    if (!charName) return;
    try {
      S.statusDoc = await api(`/api/tavern/status/${encodeURIComponent(charName)}`);
      if (doRender) rerender();
    } catch {}
  }

  async function saveStatusDoc(doc) {
    const charName = S.charDoc?.name || "default";
    const res = await api(`/api/tavern/status/${encodeURIComponent(charName)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(doc),
    });
    S.statusDoc = res.status || doc;
    return S.statusDoc;
  }

  function getActiveConnection(role = "main") {
    const c = S.state?.connection || {};
    if (c.apiMode === "custom") {
      const rCfg = c.customRoles?.[role] || {};
      const mCfg = c.customRoles?.main || {};
      const prov = c.customProvider || "deepseek";
      const pm = getProviderMeta(prov);
      const proto = prov === "custom_relay" ? (c.customProtocol || "openai") : pm.protocol;
      return {
        apiMode: "custom",
        provider: prov,
        protocol: proto,
        url: String(rCfg.url || c.customBaseUrl || pm.baseUrl || "").trim(),
        apiKey: String(rCfg.key || c.customApiKey || "").trim(),
        model: String(rCfg.model || mCfg.model || c.customModel || "").trim(),
        customHeaders: String(c.customHeaders || "").trim(),
        stream: c.stream !== false,
      };
    }
    return {
      apiMode: "relay",
      provider: "relay",
      protocol: "openai",
      url: "http://127.0.0.1:8787/v1",
      apiKey: String(c.apiKey || "").trim(),
      model: c.model || getAvailableModels()[0] || "",
      customHeaders: "",
      stream: c.stream !== false,
    };
  }

  function getActiveModel() {
    return getActiveConnection().model;
  }

  async function refreshVecStatus(doRender = true) {
    try {
      S.vecStatus = await api("/api/tavern/vector-runtime/status");
      if (doRender) rerender();
    } catch {}
    return S.vecStatus;
  }

  function openSettingsTab(tab = "api") {
    S.settingsTab = tab || "api";
    window.__RELAY_BRIDGE__?.navigate?.("tavern_settings");
    rerender();
  }

  function getApiHeaders() {
    const h = { "Content-Type": "application/json" };
    const k = S.state?.connection?.apiKey || S.localKeys[0]?.key || "";
    if (k) h.Authorization = `Bearer ${k}`;
    return h;
  }

  async function parseResponseError(r) {
    try {
      const txt = await r.text();
      if (!txt) return `HTTP ${r.status}`;
      try {
        const j = JSON.parse(txt);
        const m = j?.error?.message || (typeof j?.error === "string" ? j.error : "") || j?.message;
        if (m) return `HTTP ${r.status}: ${m}`;
      } catch {}
      return `HTTP ${r.status}: ${txt.slice(0, 160)}`;
    } catch {
      return `HTTP ${r.status}`;
    }
  }

  async function refreshBootstrapLists() {
    const b = await api("/api/tavern/bootstrap");
    S.state = b.state;
    S.presets = b.presets || [];
    S.characters = b.characters || [];
    S.worlds = b.worlds || [];
    S.quickReplies = b.quickReplies || [];
    S.sounds = b.sounds || [];
  }

  async function ensureLoaded() {
    if (S.loaded || S.loading) return;
    S.loading = true;
    try {
      await Promise.all([refreshBootstrapLists(), ensureRelayResources()]);
      S.presetName = S.state.activePreset || S.presets[0] || "";
      S.charFile = S.state.activeChar || S.characters[0]?.file || "";
      S.loaded = true;
      await Promise.all([
        S.presetName ? loadPreset(S.presetName, false) : Promise.resolve(),
        S.charFile ? loadCharacter(S.charFile, false) : Promise.resolve(),
      ]);
      if (S.charDoc) {
        await Promise.all([
          loadChatListForChar(S.charDoc.name, false),
          loadMemoryForChar(S.charDoc.name, false),
          loadStatusForChar(S.charDoc.name, false),
        ]);
        await syncStatusFromMessages(true);
      }
    } catch (e) {
      showToast("加载酒馆数据失败：" + e.message, "err");
    } finally {
      S.loading = false;
      rerender();
    }
  }

  async function loadPreset(name, doRender = true) {
    if (!name) return;
    try {
      S.presetName = name;
      S.presetDoc = await api(`/api/tavern/preset/${encodeURIComponent(name)}`);
      if (S.state) S.state.activePreset = name;
      if (doRender) rerender();
    } catch (e) {
      showToast("读取预设失败：" + e.message, "err");
    }
  }

  async function loadWorld(name, doRender = true) {
    if (!name) { S.worldDoc = null; if (doRender) rerender(); return; }
    try {
      S.worldDoc = await api(`/api/tavern/world/${encodeURIComponent(name)}`);
      if (doRender) rerender();
    } catch {
      S.worldDoc = { name, entries: {}, missing: true };
      if (doRender) rerender();
    }
  }

  async function loadExtraWorlds(names = []) {
    const out = [];
    for (const n of names) {
      try { out.push(await api(`/api/tavern/world/${encodeURIComponent(n)}`)); } catch {}
    }
    S.extraWorldDocs = out;
  }

  async function loadMemoryForChar(charName, doRender = false) {
    if (!charName) return;
    try {
      S.memoryDoc = await api(`/api/tavern/memory/${encodeURIComponent(charName)}`);
      if (doRender) rerender();
    } catch {}
  }

  async function loadCharacter(file, doRender = true) {
    if (!file) return;
    try {
      S.charFile = file;
      S.charDoc = await api(`/api/tavern/character/${encodeURIComponent(file)}`);
      if (S.state) S.state.activeChar = file;
      S.worldDoc = null;
      S.extraWorldDocs = [];
      if (S.charDoc.world) {
        S.worldSource = "linked";
        await loadWorld(S.charDoc.world, false);
      } else if (S.charDoc.character_book) {
        S.worldSource = "embedded";
      }
      if (Array.isArray(S.charDoc.extra_worlds) && S.charDoc.extra_worlds.length) {
        await loadExtraWorlds(S.charDoc.extra_worlds);
      }
      if (doRender) rerender();
    } catch (e) {
      showToast("读取角色卡失败：" + e.message, "err");
    }
  }

  async function selectCharacter(file, doRender = true) {
    await loadCharacter(file, false);
    await saveStatePatch({ activeChar: file });
    if (S.charDoc) {
      await Promise.all([
        loadChatListForChar(S.charDoc.name, false),
        loadMemoryForChar(S.charDoc.name, false),
        loadStatusForChar(S.charDoc.name, false),
      ]);
    }
    if (doRender) rerender();
  }

  async function loadChatListForChar(charName, doRender = true) {
    if (!charName) return;
    try {
      const res = await api(`/api/tavern/chats/${encodeURIComponent(charName)}`);
      S.chatFiles = res.files || [];
      if (S.chatFiles.length) {
        await loadChatFile(charName, S.chatFiles[0], false);
      } else {
        startNewChatLocal(false);
      }
      if (doRender) rerender();
    } catch (e) {
      showToast("读取聊天列表失败：" + e.message, "err");
    }
  }

  async function syncStatusFromMessages(persist = true) {
    if (!window.TavernEngine?.parseStatusPanelFromText || !S.chatMessages?.length) return false;
    const p = getActivePersona();
    const ctx = { charName: S.charDoc?.name, userName: p.name, personaDesc: p.description };
    for (let i = S.chatMessages.length - 1; i >= 0; i--) {
      const m = S.chatMessages[i];
      if (!m || m.is_user || m.is_hidden || !m.mes) continue;
      const expanded = window.TavernEngine.expandMacros(m.mes, ctx);
      const parsed = window.TavernEngine.parseStatusPanelFromText(expanded);
      if (parsed.hasPanel) {
        const cur = S.statusDoc || {};
        const next = { ...cur, ...parsed.patch };
        if (parsed.customFields?.length) {
          const prevCustom = Array.isArray(cur.customFields) ? [...cur.customFields] : [];
          for (const cf of parsed.customFields) {
            const ex = prevCustom.find((x) => x.key === cf.key);
            if (ex) { ex.value = cf.value; ex.type = cf.type; }
            else prevCustom.push({ id: `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`, ...cf });
          }
          next.customFields = prevCustom;
        }
        S.statusDoc = next;
        if (persist) {
          try { await saveStatusDoc(next); } catch {}
        }
        return true;
      }
    }
    return false;
  }

  async function loadChatFile(charName, fileName, doRender = true) {
    try {
      const res = await api(`/api/tavern/chat/${encodeURIComponent(charName)}/${encodeURIComponent(fileName)}`);
      S.chatFile = fileName;
      S.chatHeader = res.header || { user_name: getActivePersona().name, character_name: charName };
      S.chatMessages = res.messages || [];
      await syncStatusFromMessages(true);
      if (doRender) rerender();
    } catch (e) {
      showToast("读取聊天记录失败：" + e.message, "err");
    }
  }

  function startNewChatLocal(doRender = true) {
    const c = S.charDoc;
    const p = getActivePersona();
    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    S.chatFile = `chat_${ts}.jsonl`;
    S.chatHeader = { user_name: p.name, character_name: c?.name || "Character", create_date: ts };
    const greets = [c?.first_mes || "", ...(c?.alternate_greetings || [])].filter(Boolean);
    S.chatMessages = greets.length
      ? [{ name: c?.name || "AI", is_user: false, mes: greets[0], swipes: greets, swipe_id: 0, send_date: ts }]
      : [];
    syncStatusFromMessages(true).then(() => { if (doRender) rerender(); });
    if (doRender) rerender();
  }

  async function saveCurrentChat() {
    if (!S.charDoc?.name || !S.chatFile) return;
    await api(`/api/tavern/chat/${encodeURIComponent(S.charDoc.name)}/${encodeURIComponent(S.chatFile)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ header: S.chatHeader, messages: S.chatMessages }),
    });
  }

  function computePromptStats() {
    if (!window.TavernEngine) return null;
    const res = window.TavernEngine.buildPromptWithStats({
      preset: S.presetDoc,
      charCard: S.charDoc,
      linkedWorld: S.worldDoc,
      extraWorlds: S.extraWorldDocs,
      memoryDoc: S.memoryDoc,
      memoryConfig: S.state?.chronicle || {},
      persona: getActivePersona(),
      chatMessages: S.chatMessages,
      regexScripts: S.state?.regexScripts || [],
      assistant: S.state?.assistant || {},
    });
    // Inject compact authoritative status benchmark so manual / Relay-API status edits guide the next AI turn
    if (res?.messages?.length && S.statusDoc && S.charDoc) {
      const st = S.statusDoc;
      const extras = (st.customFields || []).map((f) => `${f.key}:${f.value}${f.type === "meter" ? "/100" : ""}`).join("；");
      const statusHint = `【当前权威角色状态基准（须严格承接并在文末输出更新后的状态面板）】\n时间:${st.time || "-"} | 地点:${st.location || "-"} | 动作:${st.action || "-"} | 表情:${st.expression || "-"} | 语气:${st.tone || "-"} | 心情:${st.mood || "-"}\n服装: 上衣(${st.top || "-"}) / 下衣(${st.bottom || "-"}) / 贴身(${st.underwear || "-"}) / 袜(${st.socks || "-"}) / 鞋(${st.shoes || "-"}) / 配饰(${st.accessories || "-"})\n数值: 好感度 ${st.affection ?? -90}/100 | 病娇 ${st.yandere ?? 88}/100 | 表面服从 ${st.obedience ?? 70}/100${extras ? " | " + extras : ""}`;
      const insertAt = Math.max(0, res.messages.length - 1);
      res.messages.splice(insertAt, 0, { role: "system", content: statusHint });
    }
    return res;
  }

  /* ========================================================================
     1. 酒馆总览 (tavern)
     ======================================================================== */
  function viewTavernHome() {
    if (!S.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载酒馆工作室…</div>`; }
    if (!S.vecStatus) refreshVecStatus(true);
    const mem = S.memoryDoc || { summaries: [], npcs: [], items: [], plans: [], vectors: [] };
    const ps = computePromptStats();
    const conn = getActiveConnection();
    const vs = S.vecStatus || { running: false };
    const chr = S.state?.chronicle || {};
    const asst = S.state?.assistant || {};
    const pnt = S.state?.painter || {};
    const stHud = S.state?.statusHud || {};
    const tb = S.state?.toolbox || {};

    const moduleChips = [
      { label: "向量引擎", on: !!vs.running, sub: vs.running ? "运行中" : "未启动" },
      { label: "向量召回", on: !!chr.vector?.enabled, sub: chr.vector?.enabled ? "已开启" : "已关闭" },
      { label: "自动归档", on: chr.autoSummaryEnabled !== false, sub: chr.autoSummaryEnabled !== false ? "已开启" : "已关闭" },
      { label: "哈基米助手", on: asst.enabled !== false, sub: asst.enabled !== false ? "已开启" : "已关闭" },
      { label: "自动配图", on: !!pnt.autoIllustrate, sub: pnt.autoIllustrate ? "已开启" : "已关闭" },
      { label: "状态栏同步", on: stHud.autoSync !== false, sub: stHud.autoSync !== false ? "已开启" : "已关闭" },
      { label: "失败重试", on: tb.retryOnError !== false, sub: tb.retryOnError !== false ? "已开启" : "已关闭" },
    ];

    return `
      <div class="tv-home" style="display:grid;gap:12px">
        <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;background:linear-gradient(135deg,rgba(15,23,42,0.88),rgba(30,41,59,0.72));border-color:rgba(56,189,248,0.38)">
          <div style="display:flex;align-items:center;gap:14px;min-width:0;flex:1">
            <img src="${esc(S.charDoc?.avatar || "/static/favicon.svg")}" alt="" style="width:62px;height:62px;border-radius:10px;object-fit:cover;border:2px solid rgba(56,189,248,0.6);flex-shrink:0" />
            <div style="min-width:0">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <strong style="font-size:18px;color:#fff">🍺 独立酒馆工作室</strong>
                <span class="tv-tag" style="color:#7dd3fc;border-color:rgba(56,189,248,0.45)">当前角色：${esc(S.charDoc?.name || "-")}</span>
                <span class="tv-tag">预设：${esc(S.presetName || "-")}</span>
              </div>
              <div class="tv-bar-wrap" style="margin-top:8px;gap:8px">
                <button type="button" class="btn sm" data-tv-go-settings="api" style="border-color:rgba(56,189,248,0.4);color:#7dd3fc">
                  ${conn.apiMode === "custom" ? "🌐 自定义 API" : "⚡ 本机中转站"} · ${esc(conn.model || "未选模型")}
                </button>
                <button type="button" class="btn sm" data-tv-go-settings="engines" style="border-color:${vs.running ? "rgba(52,211,153,0.45)" : "rgba(251,191,36,0.4)"};color:${vs.running ? "#34d399" : "#fbbf24"}">
                  <span class="tv-vec-dot ${vs.running ? "is-on" : "is-off"}"></span>${vs.running ? "向量引擎运行中" : "向量引擎未启动 · 点此启动"}
                </button>
              </div>
            </div>
          </div>
          <div class="tv-bar-wrap" style="gap:8px">
            <button class="btn pri" data-tv-go="tavern_chat">💬 进入聊天 →</button>
            <button class="btn" data-tv-go-settings="api">⚙️ 酒馆设置与启动</button>
            <button class="btn" data-tv-go="tavern_memory">◈ 星忆档案</button>
          </div>
        </div>

        <div class="tv-grid-4">
          <div class="stat" data-tv-go="tavern_presets" style="cursor:pointer"><div class="muted">预设库</div><div class="val">${S.presets.length}</div><div class="muted" style="font-size:11px">${esc(S.presetName || "-")}</div></div>
          <div class="stat" data-tv-go="tavern_chars" style="cursor:pointer"><div class="muted">角色卡 / 世界书</div><div class="val">${S.characters.length} / ${S.worlds.length}</div><div class="muted" style="font-size:11px">当前: ${esc(S.charDoc?.name || "-")}</div></div>
          <div class="stat" data-tv-go="tavern_memory" style="cursor:pointer"><div class="muted">星忆档案与向量</div><div class="val">${mem.summaries?.length || 0} 摘 · ${mem.vectors?.length || 0} 向</div><div class="muted" style="font-size:11px">${mem.npcs?.length || 0} 人 · ${mem.items?.length || 0} 物品</div></div>
          <div class="stat" data-tv-go-settings="engines" style="cursor:pointer"><div class="muted">运行模块 / 正则</div><div class="val">${moduleChips.filter((m) => m.on).length} / ${moduleChips.length}</div><div class="muted" style="font-size:11px">正则 ${(S.state?.regexScripts || []).length} 条 · 点此启停</div></div>
        </div>

        <div class="card" style="display:grid;gap:10px">
          ${ps ? `
            <div>
              <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:6px">
                <strong>📊 当前活跃上下文预算（${esc(S.charDoc?.name || "")}）</strong>
                <span class="tv-tag" style="color:#38bdf8">${ps.stats.totalChars.toLocaleString()} 字 · ~${ps.stats.totalTokens.toLocaleString()} / ${ps.stats.maxContext.toLocaleString()} Tokens (${ps.stats.percent}%)</span>
              </div>
              <div class="tv-ctx-bar"><div class="tv-ctx-fill" style="width:${ps.stats.percent}%"></div></div>
              <div class="tv-bar-wrap" style="margin-top:8px;font-size:12px">
                <span class="tv-tag">预设 ${ps.stats.sections.preset.chars}字</span>
                <span class="tv-tag">角色 ${ps.stats.sections.character.chars}字</span>
                <span class="tv-tag">世界书(${ps.stats.sections.worldInfo.count}) ${ps.stats.sections.worldInfo.chars}字</span>
                <span class="tv-tag">记忆 ${ps.stats.sections.memory.chars}字</span>
                <span class="tv-tag">对话(${ps.stats.sections.history.count}楼) ${ps.stats.sections.history.chars}字</span>
              </div>
            </div>` : ""}
          <div style="padding-top:${ps ? "10px" : "0"};border-top:${ps ? "1px solid rgba(56,189,248,0.18)" : "none"}">
            <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
              <strong style="font-size:13px">🚀 模块运行态总览（点击任意标签前往「酒馆设置 → 引擎启动与开关」）</strong>
              <button type="button" class="btn sm" data-tv-go-settings="engines">管理全部启动项 →</button>
            </div>
            <div class="tv-bar-wrap" style="gap:7px">
              ${moduleChips.map((m) => `
                <button type="button" class="btn sm" data-tv-go-settings="engines" style="border-color:${m.on ? "rgba(52,211,153,0.45)" : "rgba(148,163,184,0.25)"};color:${m.on ? "#6ee7b7" : "#94a3b8"}">
                  ${m.on ? "●" : "○"} ${m.label} · ${m.sub}
                </button>`).join("")}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     2. 预设 (tavern_presets) — 上下文长度、收藏快捷区、快照备份、导入导出
     ======================================================================== */
  function viewTavernPresets() {
    if (!S.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载预设…</div>`; }
    const doc = S.presetDoc || {};
    const prompts = Array.isArray(doc.prompts) ? doc.prompts : [];
    const promptMap = new Map(prompts.map((p) => [p.identifier, p]));
    const bucket = (doc.prompt_order || []).find((o) => o.character_id === 100001) || (doc.prompt_order || [])[0] || { order: [] };
    const orderList = bucket.order || [];
    const favSet = new Set(S.state?.presetFavorites?.[S.presetName] || []);
    const eng = window.TavernEngine;
    const enabledChars = orderList.reduce((acc, it) => {
      if (it.enabled === false) return acc;
      const def = promptMap.get(it.identifier);
      return acc + (def?.content ? eng.countChars(def.content) : 0);
    }, 0);
    const enabledTok = Math.round(enabledChars * 0.55);

    const favItems = orderList.filter((it) => favSet.has(it.identifier));

    return `
      <div class="tv-presets">
        <div class="card" style="margin-bottom:10px">
          <div class="tv-bar-wrap" style="justify-content:space-between">
            <div class="tv-bar-wrap">
              <strong>OpenAI 预设 (${S.presets.length})</strong>
              <select id="tvPresetSel" class="tv-input" style="max-width:260px">
                ${S.presets.map((n) => `<option value="${esc(n)}" ${n === S.presetName ? "selected" : ""}>${esc(n)}</option>`).join("")}
              </select>
              <span class="tv-tag" style="color:#38bdf8">已启用正文 ${enabledChars.toLocaleString()} 字 · ~${enabledTok.toLocaleString()} Tok</span>
            </div>
            <div class="tv-bar-wrap">
              <button class="btn" id="tvPresetImport">📥 导入</button>
              <button class="btn" id="tvPresetExport">📤 导出</button>
              <button class="btn" id="tvPresetBackup">📸 快照备份</button>
              <button class="btn" id="tvPresetNew">+ 新建</button>
              <button class="btn" id="tvPresetDel" style="color:#fda4af">删除</button>
              <button class="btn pri" id="tvPresetSave">💾 保存预设</button>
            </div>
          </div>
          <input type="file" id="tvPresetFileIn" accept=".json" style="display:none" />

          <div class="tv-grid-4" style="margin-top:10px">
            <label class="tv-field"><span>最大上下文 (Tokens)</span><input type="number" class="tv-input" id="tvMaxCtx" value="${esc(doc.openai_max_context ?? 32768)}" min="2048" max="1000000" step="1024" /></label>
            <label class="tv-field"><span>最大回复 (Tokens)</span><input type="number" class="tv-input" id="tvMaxTok" value="${esc(doc.openai_max_tokens ?? 2048)}" min="128" max="65536" step="128" /></label>
            <label class="tv-field"><span>温度 (Temperature)</span><input type="number" class="tv-input" id="tvTemp" value="${esc(doc.temperature ?? 1)}" min="0" max="2" step="0.05" /></label>
            <label class="tv-field"><span>Top P / 频率惩罚</span>
              <div style="display:flex;gap:4px">
                <input type="number" class="tv-input" id="tvTopP" value="${esc(doc.top_p ?? 1)}" min="0" max="1" step="0.02" />
                <input type="number" class="tv-input" id="tvFreqP" value="${esc(doc.frequency_penalty ?? 0)}" min="-2" max="2" step="0.05" />
              </div>
            </label>
          </div>
        </div>

        ${favItems.length ? `
          <div class="card" style="margin-bottom:10px;border-color:rgba(251,191,36,0.35)">
            <div class="tv-bar-wrap" style="justify-content:space-between;cursor:pointer" id="tvFavHead">
              <strong>⭐ 收藏快捷区 (${favItems.length})</strong>
              <span class="muted" style="font-size:12px">${S.favCollapsed ? "展开" : "收起"}</span>
            </div>
            ${S.favCollapsed ? "" : `<div style="display:grid;gap:6px;margin-top:8px">${favItems.map((it) => {
              const def = promptMap.get(it.identifier) || { name: it.identifier, role: "system" };
              return `<div class="tv-ledger-item tv-bar-wrap" style="justify-content:space-between">
                <span>⭐ <strong>${esc(def.name || it.identifier)}</strong> <span class="tv-tag">${esc(def.role || "system")}</span></span>
                <div class="tv-bar-wrap">
                  <button class="btn" style="padding:2px 8px" data-pm-toggle="${esc(it.identifier)}">${it.enabled !== false ? "开" : "关"}</button>
                  <button class="btn" style="padding:2px 8px" data-pm-fav="${esc(it.identifier)}">取消收藏</button>
                </div>
              </div>`;
            }).join("")}</div>`}
          </div>` : ""}

        <div class="card">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
            <strong>提示词管理器 Prompt Manager (${orderList.length} 项)</strong>
            <button class="btn pri" id="tvPmAdd">+ 新增提示词条目</button>
          </div>
          <div style="display:grid;gap:6px;max-height:52vh;overflow-y:auto">
            ${orderList.map((it, idx) => {
              const def = promptMap.get(it.identifier) || { identifier: it.identifier, name: it.identifier, role: "system", content: "" };
              const isOpen = S.expandedPromptId === it.identifier;
              const isFav = favSet.has(it.identifier);
              const chars = eng ? eng.countChars(def.content || "") : 0;
              return `
                <div class="tv-ledger-item">
                  <div class="tv-bar-wrap" style="justify-content:space-between">
                    <div class="tv-bar-wrap" style="min-width:0;flex:1">
                      <button class="btn" style="padding:2px 6px" data-pm-fav="${esc(it.identifier)}" title="收藏/取消收藏">${isFav ? "⭐" : "☆"}</button>
                      <button class="btn ${it.enabled !== false ? "pri" : ""}" style="padding:2px 8px;min-width:34px" data-pm-toggle="${esc(it.identifier)}">${it.enabled !== false ? "开" : "关"}</button>
                      <strong style="cursor:pointer" data-pm-expand="${esc(it.identifier)}">${esc(def.name || it.identifier)}</strong>
                      <span class="tv-tag">${esc(def.role || "system")}</span>
                      ${chars ? `<span class="muted" style="font-size:11px">${chars} 字</span>` : ""}
                    </div>
                    <div class="tv-bar-wrap">
                      <button class="btn" style="padding:2px 6px" data-pm-move="${idx}:-1">↑</button>
                      <button class="btn" style="padding:2px 6px" data-pm-move="${idx}:1">↓</button>
                      <button class="btn" style="padding:2px 8px" data-pm-expand="${esc(it.identifier)}">${isOpen ? "收起" : "编辑"}</button>
                    </div>
                  </div>
                  ${isOpen ? `
                    <div style="margin-top:8px;display:grid;gap:6px">
                      <div class="tv-bar-wrap">
                        <input class="tv-input" style="flex:1" data-pm-f="name:${esc(it.identifier)}" value="${esc(def.name || "")}" placeholder="条目名" />
                        <select class="tv-input" style="width:120px" data-pm-f="role:${esc(it.identifier)}">
                          <option value="system" ${(def.role || "system") === "system" ? "selected" : ""}>system</option>
                          <option value="user" ${def.role === "user" ? "selected" : ""}>user</option>
                          <option value="assistant" ${def.role === "assistant" ? "selected" : ""}>assistant</option>
                        </select>
                      </div>
                      <textarea class="tv-textarea" style="min-height:110px" data-pm-f="content:${esc(it.identifier)}">${esc(def.content || "")}</textarea>
                    </div>` : ""}
                </div>`;
            }).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     3. 角色与世界书 (tavern_chars) — 导入PNG/JSON、新建、克隆、删除、导出、多世界书、扩展脚本
     ======================================================================== */
  function viewTavernChars() {
    if (!S.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载角色卡…</div>`; }
    const cq = S.charSearch.trim().toLowerCase();
    const list = S.characters.filter((c) => !cq || c.name.toLowerCase().includes(cq) || (c.tags || []).some((t) => t.toLowerCase().includes(cq)));
    const c = S.charDoc;
    const embEntries = window.TavernEngine.normalizeWorldEntries(c?.character_book);
    const linkedEntries = window.TavernEngine.normalizeWorldEntries(S.worldDoc);
    const wiEntries = S.worldSource === "embedded" ? embEntries : linkedEntries;
    const wq = S.worldSearch.trim().toLowerCase();
    const shownWi = wiEntries.filter((e) => !wq || String(e.comment || "").toLowerCase().includes(wq) || String(e.content || "").toLowerCase().includes(wq) || (Array.isArray(e.key) ? e.key.join(",") : "").toLowerCase().includes(wq));
    const extraWorlds = new Set(c?.extra_worlds || []);

    return `
      <div class="tv-chars-layout">
        <!-- Left Character List -->
        <div class="card tv-chars-left">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
            <strong>角色卡 (${S.characters.length})</strong>
            <div class="tv-bar-wrap">
              <button class="btn pri" style="padding:3px 8px" id="tvCharImportBtn">📥 导入卡</button>
              <button class="btn" style="padding:3px 8px" id="tvCharNewBtn">+ 新建</button>
            </div>
          </div>
          <input type="file" id="tvCharFileIn" accept=".png,.json" style="display:none" />
          <input id="tvCharSearch" class="tv-input" style="margin-bottom:8px" value="${esc(S.charSearch)}" placeholder="搜索角色名或标签…" />
          <div class="tv-char-list">
            ${list.map((it) => `
              <div class="tv-char-row ${it.file === S.charFile ? "active" : ""}" data-char-pick="${esc(it.file)}">
                <img src="${esc(it.avatar)}" alt="" loading="lazy" />
                <div style="min-width:0;flex:1">
                  <div style="font-weight:700;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.name)}</div>
                  <div class="tv-bar-wrap" style="gap:3px;margin-top:3px">
                    ${it.embeddedBookCount ? `<span class="tv-tag">内嵌书:${it.embeddedBookCount}</span>` : ""}
                    ${it.world ? `<span class="tv-tag">外链书</span>` : ""}
                    ${it.regexCount ? `<span class="tv-tag" style="color:#38bdf8">正则:${it.regexCount}</span>` : ""}
                    ${it.helperScriptCount ? `<span class="tv-tag" style="color:#c084fc">脚本:${it.helperScriptCount}</span>` : ""}
                  </div>
                </div>
              </div>`).join("")}
          </div>
        </div>

        <!-- Right Character Detail + World Info + Embedded Scripts -->
        <div class="card tv-chars-right">
          ${!c ? `<div class="muted" style="padding:24px;text-align:center">请选择或导入一张角色卡</div>` : `
            <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
              <div class="tv-bar-wrap">
                <img src="${esc(c.avatar)}" style="width:46px;height:60px;object-fit:cover;border-radius:4px;border:1px solid rgba(56,189,248,0.4)" />
                <div>
                  <strong style="font-size:16px">${esc(c.name)}</strong>
                  <div class="tv-bar-wrap" style="margin-top:3px">
                    <span class="tv-tag">开场白 ${1 + (c.alternate_greetings?.length || 0)}</span>
                    <span class="tv-tag">内嵌世界书 ${embEntries.length}</span>
                    <span class="tv-tag">局部正则 ${(c.regex_scripts || []).length}</span>
                    ${c.helper_scripts ? `<span class="tv-tag" style="color:#c084fc">含哈基米助手脚本</span>` : ""}
                  </div>
                </div>
              </div>
              <div class="tv-bar-wrap">
                <button class="btn" id="tvCharClone">📋 克隆</button>
                <button class="btn" id="tvCharExpPng">📤 导出PNG</button>
                <button class="btn" id="tvCharExpJson">JSON</button>
                <button class="btn" id="tvCharDel" style="color:#fda4af">🗑 删除</button>
                <button class="btn pri" id="tvCharSave">💾 保存角色</button>
              </div>
            </div>

            <div class="tv-subtabs" style="margin-bottom:10px">
              <button class="btn ${S.charTab === "info" ? "pri" : ""}" data-char-tab="info">基础人设</button>
              <button class="btn ${S.charTab === "world" ? "pri" : ""}" data-char-tab="world">角色世界书 (${embEntries.length + linkedEntries.length})</button>
              <button class="btn ${S.charTab === "scripts" ? "pri" : ""}" data-char-tab="scripts">角色扩展与脚本 (${(c.regex_scripts || []).length})</button>
              <button class="btn" id="tvCharGoChat" style="margin-left:auto">💬 与 TA 聊天 →</button>
            </div>

            ${S.charTab === "info" ? `
              <div style="display:grid;gap:8px;max-height:56vh;overflow-y:auto">
                <div class="tv-grid-2">
                  <label class="tv-field"><span>角色名称</span><input class="tv-input" data-ch-f="name" value="${esc(c.name)}" /></label>
                  <label class="tv-field"><span>标签（逗号分隔）</span><input class="tv-input" data-ch-f="tags" value="${esc((c.tags || []).join(", "))}" /></label>
                </div>
                <label class="tv-field"><span>角色设定 (Description)</span><textarea class="tv-textarea" style="min-height:110px" data-ch-f="description">${esc(c.description || "")}</textarea></label>
                <label class="tv-field"><span>首条开场白 (First Message)</span><textarea class="tv-textarea" style="min-height:90px" data-ch-f="first_mes">${esc(c.first_mes || "")}</textarea></label>
                <div class="tv-grid-2">
                  <label class="tv-field"><span>性格 (Personality)</span><textarea class="tv-textarea" style="min-height:66px" data-ch-f="personality">${esc(c.personality || "")}</textarea></label>
                  <label class="tv-field"><span>场景 (Scenario)</span><textarea class="tv-textarea" style="min-height:66px" data-ch-f="scenario">${esc(c.scenario || "")}</textarea></label>
                </div>
                <label class="tv-field"><span>系统提示覆盖 (System Prompt)</span><textarea class="tv-textarea" style="min-height:60px" data-ch-f="system_prompt">${esc(c.system_prompt || "")}</textarea></label>
              </div>
            ` : S.charTab === "world" ? `
              <div style="display:grid;gap:8px">
                <div class="tv-bar-wrap">
                  <span class="muted">主绑定世界书：</span>
                  <select id="tvBindWorld" class="tv-input" style="max-width:240px">
                    <option value="">（未绑定外链世界书）</option>
                    ${S.worlds.map((w) => `<option value="${esc(w.name)}" ${c.world === w.name ? "selected" : ""}>${esc(w.name)} (${w.count})</option>`).join("")}
                  </select>
                  <button class="btn" id="tvWorldNew">+ 新建世界书</button>
                  <button class="btn" id="tvWorldImport">📥 导入世界书</button>
                  ${c.world ? `<button class="btn" id="tvWorldDel" style="color:#fda4af">删当前书</button>` : ""}
                  <button class="btn pri" id="tvWiSave">💾 保存世界书</button>
                </div>
                <input type="file" id="tvWorldFileIn" accept=".json" style="display:none" />

                <details class="tv-ledger-item" style="padding:6px 10px">
                  <summary style="cursor:pointer;font-size:12px">📚 附加绑定多本世界书（已额外挂载 ${extraWorlds.size} 本）</summary>
                  <div class="tv-bar-wrap" style="margin-top:6px;max-height:110px;overflow-y:auto">
                    ${S.worlds.map((w) => `<label class="tv-chk" style="font-size:12px"><input type="checkbox" data-extra-world="${esc(w.name)}" ${extraWorlds.has(w.name) ? "checked" : ""} /> ${esc(w.name)}</label>`).join("")}
                  </div>
                </details>

                <div class="tv-bar-wrap">
                  <select id="tvWiSource" class="tv-input" style="width:auto">
                    <option value="linked" ${S.worldSource === "linked" ? "selected" : ""}>当前外链：${esc(c.world || "未绑定")} (${linkedEntries.length})</option>
                    <option value="embedded" ${S.worldSource === "embedded" ? "selected" : ""}>角色内嵌世界书 (${embEntries.length})</option>
                  </select>
                  <input id="tvWiSearch" class="tv-input" style="flex:1;min-width:140px" value="${esc(S.worldSearch)}" placeholder="搜索条目/关键词/内容…" />
                  <button class="btn" id="tvWiReplace">批量替换</button>
                  <button class="btn pri" id="tvWiAdd">+ 新建条目</button>
                </div>

                <div style="display:grid;gap:6px;max-height:38vh;overflow-y:auto">
                  ${shownWi.slice(0, 100).map((e, i) => {
                    const idStr = String(e.uid ?? i);
                    const isOpen = S.expandedWiUid === idStr;
                    const keys = Array.isArray(e.key) ? e.key : Array.isArray(e.keys) ? e.keys : [];
                    const posLbl = Number(e.position ?? 0) === 4 ? `@D${e.depth ?? 4}` : Number(e.position ?? 0) === 1 ? "角色后" : "角色前";
                    return `
                      <div class="tv-ledger-item">
                        <div class="tv-bar-wrap" style="justify-content:space-between">
                          <div class="tv-bar-wrap" style="min-width:0;flex:1">
                            <button class="btn" style="padding:1px 6px" data-wi-const="${esc(idStr)}" title="切换蓝灯常驻/绿灯关键词">${e.constant ? "🔵 蓝灯" : "🟢 绿灯"}</button>
                            <button class="btn ${e.disable ? "" : "pri"}" style="padding:1px 6px" data-wi-toggle="${esc(idStr)}">${e.disable ? "关" : "开"}</button>
                            <strong style="cursor:pointer" data-wi-exp="${esc(idStr)}">${esc(e.comment || keys[0] || "未命名条目")}</strong>
                            <span class="tv-tag">${posLbl}</span>
                            <span class="tv-tag">序:${e.order ?? e.insertion_order ?? 100}</span>
                          </div>
                          <div class="tv-bar-wrap">
                            <button class="btn" style="padding:1px 8px" data-wi-exp="${esc(idStr)}">${isOpen ? "收起" : "编辑"}</button>
                            <button class="btn" style="padding:1px 6px;color:#fda4af" data-wi-del="${esc(idStr)}">删</button>
                          </div>
                        </div>
                        ${isOpen ? `
                          <div style="display:grid;gap:6px;margin-top:8px">
                            <div class="tv-grid-3">
                              <input class="tv-input" data-wi-f="comment:${esc(idStr)}" value="${esc(e.comment || "")}" placeholder="条目备注名" />
                              <input class="tv-input" data-wi-f="key:${esc(idStr)}" value="${esc(keys.join(", "))}" placeholder="关键词（逗号分隔，支持 /正则/）" />
                              <div style="display:flex;gap:4px">
                                <select class="tv-input" data-wi-f="position:${esc(idStr)}">
                                  <option value="0" ${Number(e.position ?? 0) === 0 ? "selected" : ""}>角色前</option>
                                  <option value="1" ${Number(e.position ?? 0) === 1 ? "selected" : ""}>角色后</option>
                                  <option value="4" ${Number(e.position ?? 0) === 4 ? "selected" : ""}>@D深度</option>
                                </select>
                                <input type="number" class="tv-input" style="width:62px" data-wi-f="depth:${esc(idStr)}" value="${esc(e.depth ?? 4)}" title="深度" />
                                <input type="number" class="tv-input" style="width:62px" data-wi-f="order:${esc(idStr)}" value="${esc(e.order ?? 100)}" title="顺序" />
                              </div>
                            </div>
                            <textarea class="tv-textarea" style="min-height:90px" data-wi-f="content:${esc(idStr)}">${esc(e.content || "")}</textarea>
                          </div>` : ""}
                      </div>`;
                  }).join("") || `<div class="muted" style="padding:16px;text-align:center">当前世界书暂无条目。</div>`}
                </div>
              </div>
            ` : `
              <div style="display:grid;gap:10px;max-height:56vh;overflow-y:auto">
                <div>
                  <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:6px">
                    <strong>📐 角色自带局部正则脚本 (${(c.regex_scripts || []).length})</strong>
                    <button class="btn pri" id="tvCharAddRegex">+ 新增角色正则</button>
                  </div>
                  ${(c.regex_scripts || []).map((r, idx) => `
                    <div class="tv-ledger-item tv-bar-wrap" style="justify-content:space-between;margin-bottom:6px">
                      <div style="min-width:0;flex:1">
                        <strong>${esc(r.scriptName || "未命名")}</strong>
                        <div class="muted" style="font-size:11px;font-family:monospace">${esc(r.findRegex || "")} → ${esc((r.replaceString || "").slice(0, 80))}</div>
                      </div>
                      <div class="tv-bar-wrap">
                        <label class="tv-chk"><input type="checkbox" data-ch-rtog="${idx}" ${r.disabled ? "" : "checked"} /> 启用</label>
                        <button class="btn" style="padding:2px 6px;color:#fda4af" data-ch-rdel="${idx}">删</button>
                      </div>
                    </div>`).join("") || `<div class="muted">该角色卡未附带局部正则脚本。导入带局部正则的角色卡时会自动识别并保存在此处。</div>`}
                </div>
                <div>
                  <strong>🐱 角色自带哈基米助手脚本 (tavern_helper / scripts)</strong>
                  <pre class="tv-pre-box" style="margin-top:6px;max-height:200px">${esc(c.helper_scripts ? JSON.stringify(c.helper_scripts, null, 2) : "(该角色卡未附带助手脚本。导入包含 tavern_helper / JS-Slash-Runner 脚本的角色卡时会自动完整保留。)")}</pre>
                </div>
              </div>
            `}
          `}
        </div>
      </div>
    `;
  }

  /* ========================================================================
     4. 聊天 (tavern_chat) — 2-Column Persona Studio + 16-Field Persona Status HUD
     ======================================================================== */
  async function runStatusApiUpdate(mode = "patch", instruction = "", silent = false) {
    if (S.statusApiBusy || !S.charDoc) return;
    const cfg = S.state?.statusHud || {};
    const conn = getActiveConnection("status");
    const model = conn.apiMode === "custom" ? conn.model : (cfg.model || conn.model);
    const key = conn.apiMode === "custom" ? conn.apiKey : (cfg.apiKey || conn.apiKey || "");
    const baseUrl = conn.url || "http://127.0.0.1:8787/v1";
    if (!model) {
      if (!silent) showToast("请先在「酒馆设置 → API 与模型中枢」选择模型", "err");
      return;
    }
    S.statusApiBusy = true;
    if (!silent) rerender();
    try {
      const cur = S.statusDoc || {};
      const hasDynamic = Array.isArray(cur.sections) && cur.sections.length > 0;
      const recentChat = (S.chatMessages || [])
        .slice(-4)
        .map((m) => `[${m.is_user ? getActivePersona().name : (m.name || S.charDoc.name)}]: ${(m.mes || "").slice(0, 900)}`)
        .join("\n\n");

      let sysPrompt = "";
      let userContent = "";

      if (mode === "generate") {
        const c = S.charDoc || {};
        const wbSummary = (S.worldEntries || [])
          .filter((e) => !e.disable && e.content)
          .slice(0, 6)
          .map((e) => `- ${e.comment || (Array.isArray(e.key) ? e.key[0] : "") || "设定"}: ${String(e.content).slice(0, 150)}`)
          .join("\n")
          .slice(0, 900);
        sysPrompt = `你是角色扮演状态栏架构师。请深度阅读角色卡设定与世界观，为该角色量身定制一个贴合题材与人设的实时状态栏（例如：仙侠可含境界/灵石/法宝/道心；赛博可含义体/通缉/信用点；现代恋爱可含时空/穿搭/好感/占有；奇幻冒险可含HP/MP/装备/任务）。
请严格只输出一个 JSON 对象（无 markdown 外壳，无多余解释）：
{
  "subtitle": "简短角色风格副标题 // LIVE HUD",
  "sections": [
    {
      "id": "sec_1",
      "title": "🌐 区块标题",
      "layout": "grid2",
      "fields": [
        { "key": "字段名", "value": "符合角色开场设定的初始值" }
      ]
    },
    {
      "id": "sec_2",
      "title": "♥ 核心数值",
      "layout": "meters",
      "fields": [
        { "key": "数值名", "value": 50, "min": 0, "max": 100, "color": "#f472b6" }
      ]
    },
    {
      "id": "sec_3",
      "title": "💭 内心独白",
      "layout": "quote",
      "fields": [
        { "key": "内心独白", "value": "符合开场心境的一句角色独白" }
      ]
    }
  ]
}
要求：
1. 生成 3 到 5 个区块，必须包含至少 1 个 grid2 区块（4-6项简洁短字段）、1 个 meters 数值条区块（2-4项核心数值，color 用合法十六进制如 #f472b6 / #fb7185 / #38bdf8 / #34d399 / #fbbf24 / #a78bfa）、1 个 quote 独白区块。
2. 所有初始值必须严格贴合角色卡与开场白，简洁传神。`;
        userContent = `【角色名】：${c.name || "未命名"}
【标签】：${Array.isArray(c.tags) ? c.tags.join(", ") : ""}
【角色设定】：
${String(c.description || "").slice(0, 1400)}
【性格】：
${String(c.personality || "").slice(0, 800)}
【背景场景】：
${String(c.scenario || "").slice(0, 800)}
【开场白】：
${String(c.first_mes || "").slice(0, 800)}
${wbSummary ? `【关联世界书摘录】：\n${wbSummary}\n` : ""}${recentChat ? `【最新对话】：\n${recentChat.slice(0, 800)}\n` : ""}${instruction ? `【用户额外偏好】：${instruction}` : ""}`;
      } else if (hasDynamic) {
        if (mode === "patch") {
          sysPrompt = `你是动态角色状态栏修改器。根据用户指令修改、新增或删除当前动态状态栏 sections 中的字段。
严格只输出一个 JSON 对象（无 markdown 外壳）：
{"updates":[{"sectionId":"区块id","key":"原字段名","value":"新值"}],"addFields":[{"sectionId":"目标区块id","key":"新字段名","value":"值或数字","min":0,"max":100,"color":"#38bdf8"}],"removeFields":[{"sectionId":"区块id","key":"要删的字段名"}]}`;
          userContent = `【当前动态状态栏 sections】：\n${JSON.stringify(cur.sections)}\n\n【用户修改指令】：\n${instruction}`;
        } else {
          sysPrompt = `你是角色状态追踪器。请阅读最新剧情对话与当前动态状态栏 sections，仅输出发生变化的字段更新（未变化的省略）。
严格只输出 JSON（无 markdown 外壳）：{"updates":[{"sectionId":"区块id","key":"字段名","value":"新值"}]}`;
          userContent = `【当前动态状态栏 sections】：\n${JSON.stringify(cur.sections)}\n\n【最新剧情对话】：\n${recentChat}`;
        }
      } else if (mode === "patch") {
        sysPrompt = `你是女神异闻录风格角色状态栏局部修改器。根据用户指令对当前状态 JSON 进行局部修改或新增自定义栏位，未提及的字段不要修改。
可修改的核心字段名：time(时间), location(地点), action(动作), expression(表情), tone(语气), mood(心情), top(上衣), bottom(下衣), underwear(贴身衣物), socks(袜子), shoes(鞋子), accessories(配饰), affection(-100到100整数), yandere(0-100整数), obedience(0-100整数), monologue(内心独白)。
请严格只输出一个 JSON 对象（无 markdown 外壳）：
{"patch":{"要修改的核心字段":"新值"},"addFields":[{"key":"新增栏位名","value":"值或0-100数字","type":"text或meter"}],"removeFields":["要删除的自定义栏位名"]}`;
        userContent = `【当前状态 JSON】：\n${JSON.stringify(cur)}\n\n【用户局部修改/添加指令】：\n${instruction}`;
      } else {
        sysPrompt = `你是角色状态追踪器。请阅读最新对话与当前状态 JSON，仅输出发生变化的字段补丁（无变化可省略）。
核心字段：time, location, action, expression, tone, mood, top, bottom, underwear, socks, shoes, accessories, affection(-100到100), yandere(0-100), obedience(0-100), monologue。
严格只输出 JSON（无 markdown 外壳）：{"patch":{...}}`;
        userContent = `【当前状态 JSON】：\n${JSON.stringify(cur)}\n\n【最新剧情对话】：\n${recentChat}`;
      }

      const r = await fetch("/api/tavern/llm/proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: baseUrl,
          key,
          provider: conn.provider,
          protocol: conn.protocol,
          customHeaders: conn.customHeaders,
          payload: {
            model,
            stream: false,
            temperature: mode === "generate" ? 0.55 : 0.3,
            max_tokens: mode === "generate" ? 1800 : 900,
            messages: [
              { role: "system", content: sysPrompt },
              { role: "user", content: userContent },
            ],
          },
        }),
      });
      if (!r.ok) throw new Error(await parseResponseError(r));
      const j = await r.json();
      const raw = (j.choices?.[0]?.message?.content || "").trim();
      const jm = raw.match(/\{[\s\S]*\}/);
      if (!jm) throw new Error("模型未返回可解析的 JSON");
      const out = JSON.parse(jm[0]);
      const next = { ...cur, customFields: Array.isArray(cur.customFields) ? [...cur.customFields] : [] };

      if (mode === "generate") {
        const rawSecs = Array.isArray(out.sections) ? out.sections : [];
        const palette = ["#f472b6", "#fb7185", "#38bdf8", "#34d399", "#fbbf24", "#a78bfa"];
        const normalized = rawSecs
          .filter((s) => s && Array.isArray(s.fields) && s.fields.length)
          .slice(0, 6)
          .map((s, si) => {
            const layout = ["grid2", "meters", "quote"].includes(s.layout) ? s.layout : "grid2";
            return {
              id: String(s.id || `sec_${si + 1}`),
              title: String(s.title || `区块 ${si + 1}`).slice(0, 40),
              layout,
              fields: s.fields.filter((f) => f && f.key).slice(0, 10).map((f, fi) => {
                if (layout === "meters") {
                  const min = Number.isFinite(Number(f.min)) ? Number(f.min) : 0;
                  const max = Number.isFinite(Number(f.max)) && Number(f.max) > min ? Number(f.max) : 100;
                  const rawNum = Number(f.value);
                  const val = Number.isFinite(rawNum) ? Math.max(min, Math.min(max, Math.round(rawNum))) : Math.round((min + max) / 2);
                  const color = /^#[0-9a-fA-F]{3,8}$/.test(String(f.color || "")) ? String(f.color) : palette[fi % palette.length];
                  return { key: String(f.key).slice(0, 24), value: val, min, max, color };
                }
                return { key: String(f.key).slice(0, 24), value: String(f.value ?? "-") };
              }),
            };
          })
          .filter((s) => s.fields.length > 0);
        if (!normalized.length) throw new Error("生成的区块为空，请重试");
        next.subtitle = String(out.subtitle || `${S.charDoc.name || "CHARACTER"} // LIVE HUD`).slice(0, 60);
        next.sections = normalized;
        next.generatedAt = Date.now();
        await saveStatusDoc(next);
        S.statusPatchInput = "";
        showToast(`✨ 已根据「${S.charDoc.name || "当前角色"}」生成专属状态栏（${normalized.length} 个区块）`, "ok");
      } else if (hasDynamic) {
        const secs = cur.sections.map((s) => ({ ...s, fields: (s.fields || []).map((f) => ({ ...f })) }));
        if (Array.isArray(out.updates)) {
          for (const u of out.updates) {
            if (!u?.key) continue;
            const sec = secs.find((s) => s.id === u.sectionId) || secs.find((s) => s.fields.some((f) => f.key === u.key));
            if (!sec) continue;
            const fld = sec.fields.find((f) => f.key === u.key);
            if (!fld) continue;
            if (sec.layout === "meters") {
              const num = Number(u.value);
              const min = Number(fld.min ?? 0), max = Number(fld.max ?? 100);
              if (Number.isFinite(num)) fld.value = Math.max(min, Math.min(max, Math.round(num)));
            } else {
              fld.value = String(u.value ?? "");
            }
          }
        }
        if (Array.isArray(out.removeFields)) {
          for (const rItem of out.removeFields) {
            const sec = secs.find((s) => s.id === rItem.sectionId) || secs.find((s) => s.fields.some((f) => f.key === rItem.key));
            if (sec) sec.fields = sec.fields.filter((f) => f.key !== rItem.key);
          }
        }
        if (Array.isArray(out.addFields)) {
          for (const aItem of out.addFields) {
            if (!aItem?.key) continue;
            const sec = secs.find((s) => s.id === aItem.sectionId) || secs[0];
            if (!sec) continue;
            const ex = sec.fields.find((f) => f.key === aItem.key);
            if (ex) {
              ex.value = sec.layout === "meters" ? Number(aItem.value || 0) : String(aItem.value ?? "");
            } else {
              sec.fields.push(sec.layout === "meters"
                ? { key: String(aItem.key), value: Number(aItem.value || 50), min: Number(aItem.min ?? 0), max: Number(aItem.max ?? 100), color: String(aItem.color || "#38bdf8") }
                : { key: String(aItem.key), value: String(aItem.value ?? "") });
            }
          }
        }
        next.sections = secs;
        await saveStatusDoc(next);
        if (!silent) {
          S.statusPatchInput = "";
          showToast(mode === "patch" ? "已按指令更新专属状态栏" : "已按最新剧情同步专属状态栏", "ok");
        }
      } else {
        if (out.patch && typeof out.patch === "object") {
          for (const [k, v] of Object.entries(out.patch)) {
            if (k === "affection") {
              const num = Number(v);
              if (Number.isFinite(num)) next.affection = Math.max(-100, Math.min(100, Math.round(num)));
            } else if (k === "yandere" || k === "obedience") {
              const num = Number(v);
              if (Number.isFinite(num)) next[k] = Math.max(0, Math.min(100, Math.round(num)));
            } else if (v !== undefined && v !== null) {
              next[k] = String(v);
            }
          }
        }
        if (Array.isArray(out.removeFields) && out.removeFields.length) {
          const remSet = new Set(out.removeFields.map((x) => String(x)));
          next.customFields = next.customFields.filter((f) => !remSet.has(f.key));
        }
        if (Array.isArray(out.addFields)) {
          for (const f of out.addFields) {
            if (!f?.key) continue;
            const ex = next.customFields.find((x) => x.key === f.key);
            if (ex) { ex.value = String(f.value ?? ""); ex.type = f.type === "meter" ? "meter" : "text"; }
            else next.customFields.push({ id: `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`, key: String(f.key), value: String(f.value ?? ""), type: f.type === "meter" ? "meter" : "text" });
          }
        }
        await saveStatusDoc(next);
        if (!silent) {
          S.statusPatchInput = "";
          showToast(mode === "patch" ? "已按指令局部更新状态栏" : "已按最新剧情同步角色状态栏", "ok");
        }
      }
    } catch (e) {
      if (!silent) showToast("状态栏 API 更新失败：" + e.message, "err");
    } finally {
      S.statusApiBusy = false;
      rerender();
    }
  }

  function renderRightStatusHud(c, p) {
    ensureRelayResources();
    const st = S.statusDoc || {};
    const cfg = S.state?.statusHud || {};
    const models = optionListWithSaved(getAvailableModels(), cfg.model);
    const aff = Math.max(-100, Math.min(100, Number(st.affection ?? -90)));
    const affPct = aff < 0 ? Math.min(100, Math.abs(aff)) : Math.min(100, aff);
    const yan = Math.max(0, Math.min(100, Number(st.yandere ?? 88)));
    const obe = Math.max(0, Math.min(100, Number(st.obedience ?? 70)));
    const customFields = Array.isArray(st.customFields) ? st.customFields : [];
    const hasDynamic = Array.isArray(st.sections) && st.sections.length > 0;

    const renderDynamicSections = () => st.sections.map((sec) => {
      if (sec.layout === "meters") {
        return `
          <div class="tv-sh-section">
            <div class="tv-sh-sec-lbl"><span>${esc(sec.title)}</span></div>
            ${(sec.fields || []).map((f, fi) => {
              const min = Number(f.min ?? 0);
              const max = Number(f.max ?? 100);
              const val = Number(f.value ?? 0);
              const pct = Math.max(0, Math.min(100, ((val - min) / Math.max(1, max - min)) * 100));
              const col = esc(f.color || "#38bdf8");
              return `
                <div class="tv-sh-meter-row" style="${fi === sec.fields.length - 1 ? "margin-bottom:0" : ""}">
                  <div class="tv-sh-meter-head"><span>${esc(f.key)}</span><span style="color:${col}">${val} / ${max}</span></div>
                  <div class="tv-sh-meter-track"><div class="tv-sh-meter-fill" style="width:${pct.toFixed(1)}%;background:${col}"></div></div>
                </div>`;
            }).join("")}
          </div>`;
      }
      if (sec.layout === "quote") {
        return `
          <div class="tv-sh-section">
            <div class="tv-sh-sec-lbl"><span>${esc(sec.title)}</span></div>
            ${(sec.fields || []).map((f) => `<div class="tv-sh-monologue" style="margin-bottom:4px">「${esc(f.value || "……")}」</div>`).join("")}
          </div>`;
      }
      return `
        <div class="tv-sh-section">
          <div class="tv-sh-sec-lbl"><span>${esc(sec.title)}</span></div>
          <div class="tv-sh-grid-2">
            ${(sec.fields || []).map((f) => `<div class="tv-sh-tile"><span class="tv-sh-tile-k">${esc(f.key)}</span><span class="tv-sh-tile-v">${esc(f.value ?? "-")}</span></div>`).join("")}
          </div>
        </div>`;
    }).join("");

    return `
      <aside class="card tv-status-hud" id="tvRightStatusHud">
        <div class="tv-sh-header">
          <span class="tv-sh-title">★ STATUS // 角色状态栏</span>
          <div style="display:flex;gap:4px">
            ${hasDynamic ? `<button class="btn" style="padding:1px 6px;font-size:10.5px" id="tvStResetSchema" title="恢复默认 16 项状态栏模板">↺ 默认</button>` : ""}
            <button class="btn" style="padding:1px 7px;font-size:11px" id="tvShQuickEdit">${S.statusQuickEdit ? "完成" : "✏️ 编辑"}</button>
          </div>
        </div>

        <div class="tv-sh-hero">
          <img src="${esc(c?.avatar || "/static/favicon.svg")}" alt="" />
          <div style="min-width:0;flex:1">
            <div style="font-weight:900;font-size:16px;color:#ffffff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c?.name || "苏皖")}</div>
            <div class="muted" style="font-size:11px;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(st.subtitle || "PERSONA CONFIDANT // LIVE HUD")}</div>
            <div style="display:flex;gap:8px;margin-top:5px">
              <label class="tv-chk" style="font-size:11px" title="每次 AI 回复后自动调用 API 同步本状态栏">
                <input type="checkbox" id="tvStatusAutoSync" ${cfg.autoSync !== false ? "checked" : ""} /> 回复后自动同步
              </label>
            </div>
          </div>
        </div>

        ${S.statusQuickEdit ? (hasDynamic ? `
          <div class="tv-sh-section" style="display:grid;gap:6px">
            <div class="tv-sh-sec-lbl">✏️ 手动修改专属状态栏</div>
            ${st.sections.map((sec, si) => `
              <div style="font-size:11px;color:#7dd3fc;font-weight:700;margin-top:2px">${esc(sec.title)}</div>
              <div class="${sec.layout === "quote" ? "" : "tv-grid-2"}" style="display:grid;gap:5px">
                ${(sec.fields || []).map((f, fi) => sec.layout === "quote"
                  ? `<textarea class="tv-textarea" style="min-height:48px" data-dyn-s="${si}" data-dyn-f="${fi}" placeholder="${esc(f.key)}">${esc(f.value ?? "")}</textarea>`
                  : `<label class="tv-field"><span>${esc(f.key)}</span><input class="tv-input" type="${sec.layout === "meters" ? "number" : "text"}" data-dyn-s="${si}" data-dyn-f="${fi}" value="${esc(f.value ?? "")}" /></label>`
                ).join("")}
              </div>`).join("")}
            <button class="btn pri" id="tvShSaveDynQuick">💾 保存全部状态</button>
          </div>` : `
          <div class="tv-sh-section" style="display:grid;gap:5px">
            <div class="tv-sh-sec-lbl">✏️ 手动修改 16 项状态</div>
            <div class="tv-grid-2">
              <input id="tvSeTime" class="tv-input" value="${esc(st.time || "")}" placeholder="时间" />
              <input id="tvSeLoc" class="tv-input" value="${esc(st.location || "")}" placeholder="地点" />
              <input id="tvSeAct" class="tv-input" value="${esc(st.action || "")}" placeholder="动作" />
              <input id="tvSeExp" class="tv-input" value="${esc(st.expression || "")}" placeholder="表情" />
              <input id="tvSeTone" class="tv-input" value="${esc(st.tone || "")}" placeholder="语气" />
              <input id="tvSeMood" class="tv-input" value="${esc(st.mood || "")}" placeholder="心情" />
              <input id="tvSeTop" class="tv-input" value="${esc(st.top || "")}" placeholder="上衣" />
              <input id="tvSeBot" class="tv-input" value="${esc(st.bottom || "")}" placeholder="下衣" />
              <input id="tvSeUnd" class="tv-input" value="${esc(st.underwear || "")}" placeholder="贴身衣物" />
              <input id="tvSeSock" class="tv-input" value="${esc(st.socks || "")}" placeholder="袜子" />
              <input id="tvSeShoe" class="tv-input" value="${esc(st.shoes || "")}" placeholder="鞋子" />
              <input id="tvSeAcc" class="tv-input" value="${esc(st.accessories || "")}" placeholder="配饰" />
            </div>
            <div class="tv-grid-3">
              <label class="tv-field"><span>好感度 (-100~100)</span><input id="tvSeAff" type="number" min="-100" max="100" class="tv-input" value="${aff}" /></label>
              <label class="tv-field"><span>病娇值</span><input id="tvSeYan" type="number" min="0" max="100" class="tv-input" value="${yan}" /></label>
              <label class="tv-field"><span>表面服从</span><input id="tvSeObe" type="number" min="0" max="100" class="tv-input" value="${obe}" /></label>
            </div>
            <textarea id="tvSeMono" class="tv-textarea" style="min-height:54px" placeholder="内心独白">${esc(st.monologue || "")}</textarea>
            <button class="btn pri" id="tvShSaveQuick">💾 保存全部状态</button>
          </div>`) : ""}

        ${hasDynamic ? renderDynamicSections() : `
        <!-- 1. 时空与神态 (6 Fields) -->
        <div class="tv-sh-section">
          <div class="tv-sh-sec-lbl"><span>🌐 SCENE // 时空与神态</span></div>
          <div class="tv-sh-grid-2">
            <div class="tv-sh-tile"><span class="tv-sh-tile-k">时间</span><span class="tv-sh-tile-v">${esc(st.time || "-")}</span></div>
            <div class="tv-sh-tile"><span class="tv-sh-tile-k">地点</span><span class="tv-sh-tile-v">${esc(st.location || "-")}</span></div>
            <div class="tv-sh-tile"><span class="tv-sh-tile-k">动作</span><span class="tv-sh-tile-v">${esc(st.action || "-")}</span></div>
            <div class="tv-sh-tile"><span class="tv-sh-tile-k">表情</span><span class="tv-sh-tile-v">${esc(st.expression || "-")}</span></div>
            <div class="tv-sh-tile"><span class="tv-sh-tile-k">语气</span><span class="tv-sh-tile-v">${esc(st.tone || "-")}</span></div>
            <div class="tv-sh-tile"><span class="tv-sh-tile-k">心情</span><span class="tv-sh-tile-v">${esc(st.mood || "-")}</span></div>
          </div>
        </div>

        <!-- 2. 穿搭明细 (6 Gear Slots) -->
        <div class="tv-sh-section">
          <div class="tv-sh-sec-lbl"><span>👗 OUTFIT // 穿搭明细</span></div>
          <div class="tv-sh-grid-2">
            <div class="tv-sh-tile is-gear"><span class="tv-sh-tile-k">上衣</span><span class="tv-sh-tile-v">${esc(st.top || "-")}</span></div>
            <div class="tv-sh-tile is-gear"><span class="tv-sh-tile-k">下衣</span><span class="tv-sh-tile-v">${esc(st.bottom || "-")}</span></div>
            <div class="tv-sh-tile is-gear"><span class="tv-sh-tile-k">贴身衣物</span><span class="tv-sh-tile-v">${esc(st.underwear || "-")}</span></div>
            <div class="tv-sh-tile is-gear"><span class="tv-sh-tile-k">袜子</span><span class="tv-sh-tile-v">${esc(st.socks || "-")}</span></div>
            <div class="tv-sh-tile is-gear"><span class="tv-sh-tile-k">鞋子</span><span class="tv-sh-tile-v">${esc(st.shoes || "-")}</span></div>
            <div class="tv-sh-tile is-gear"><span class="tv-sh-tile-k">配饰</span><span class="tv-sh-tile-v">${esc(st.accessories || "-")}</span></div>
          </div>
        </div>

        <!-- 3. 羁绊与心理数值 (3 Slanted Persona Gauges) -->
        <div class="tv-sh-section">
          <div class="tv-sh-sec-lbl"><span>♥ CONFIDANT // 心理数值</span></div>
          <div class="tv-sh-meter-row">
            <div class="tv-sh-meter-head"><span>对${esc(p.name)}好感度</span><span style="color:${aff < 0 ? "#fb7185" : "#f472b6"}">${aff} / 100</span></div>
            <div class="tv-sh-meter-track"><div class="tv-sh-meter-fill ${aff < 0 ? "tv-sh-bar-aff-neg" : "tv-sh-bar-aff"}" style="width:${affPct}%"></div></div>
          </div>
          <div class="tv-sh-meter-row">
            <div class="tv-sh-meter-head"><span>病娇数值</span><span style="color:#fb7185">${yan} / 100</span></div>
            <div class="tv-sh-meter-track"><div class="tv-sh-meter-fill tv-sh-bar-yan" style="width:${yan}%"></div></div>
          </div>
          <div class="tv-sh-meter-row" style="margin-bottom:0">
            <div class="tv-sh-meter-head"><span>表面服从</span><span style="color:#38bdf8">${obe} / 100</span></div>
            <div class="tv-sh-meter-track"><div class="tv-sh-meter-fill tv-sh-bar-obe" style="width:${obe}%"></div></div>
          </div>
        </div>

        <!-- 4. 内心独白 -->
        <div class="tv-sh-section">
          <div class="tv-sh-sec-lbl"><span>💭 INNER MONOLOGUE // 内心独白</span></div>
          <div class="tv-sh-monologue">「${esc(st.monologue || "……")}」</div>
        </div>`}

        <!-- 5. 自定义扩展栏位 -->
        <div class="tv-sh-section">
          <div class="tv-sh-sec-lbl">
            <span>🧩 CUSTOM // 自定义栏位 (${customFields.length})</span>
            <button class="btn" style="padding:1px 6px;font-size:10.5px" id="tvStAddOpenBtn">➕ 新增栏位</button>
          </div>
          ${S.statusAddOpen ? `
            <div style="display:grid;gap:5px;margin-bottom:6px;padding:6px;background:rgba(5,10,24,0.85);border:1px solid #38bdf8">
              <div style="display:flex;gap:4px">
                <input id="tvCfKey" class="tv-input" style="flex:1" placeholder="栏位名（如 警戒度）" />
                <select id="tvCfType" class="tv-input" style="width:82px"><option value="text">文本</option><option value="meter">数值条</option></select>
              </div>
              <input id="tvCfVal" class="tv-input" placeholder="内容或 0-100 数值" />
              <div style="display:flex;gap:4px;justify-content:flex-end">
                <button class="btn" style="padding:2px 8px" id="tvCfCancel">取消</button>
                <button class="btn pri" style="padding:2px 8px" id="tvCfSave">添加</button>
              </div>
            </div>` : ""}
          ${customFields.map((f) => f.type === "meter" ? `
            <div class="tv-sh-meter-row">
              <div class="tv-sh-meter-head">
                <span>${esc(f.key)}</span>
                <span style="display:flex;align-items:center;gap:5px">
                  <span style="color:#38bdf8">${Math.max(0, Math.min(100, Number(f.value) || 0))} / 100</span>
                  <button class="btn" style="padding:0 4px;font-size:10px;color:#fda4af" data-cf-del="${esc(f.id)}">✕</button>
                </span>
              </div>
              <div class="tv-sh-meter-track"><div class="tv-sh-meter-fill tv-sh-bar-obe" style="width:${Math.max(0, Math.min(100, Number(f.value) || 0))}%"></div></div>
            </div>` : `
            <div class="tv-sh-tile" style="margin-bottom:5px;display:flex;justify-content:space-between;align-items:flex-start;gap:6px">
              <div style="min-width:0;flex:1"><span class="tv-sh-tile-k">${esc(f.key)}</span><span class="tv-sh-tile-v">${esc(f.value)}</span></div>
              <button class="btn" style="padding:0 4px;font-size:10px;color:#fda4af" data-cf-del="${esc(f.id)}">✕</button>
            </div>`).join("") || `<div class="muted" style="font-size:11px">暂无自定义栏位，可点右上「➕ 新增栏位」或下方用 API 添加。</div>`}
        </div>

        <!-- 6. 状态栏生成器（按角色卡一键生成专属状态栏 + 局部修改/剧情同步） -->
        <div class="tv-sh-api-box">
          <div class="tv-sh-sec-lbl" style="margin-bottom:2px;display:flex;justify-content:space-between;align-items:center;gap:6px">
            <span style="white-space:nowrap">✨ 状态栏生成器</span>
            <button type="button" class="btn" style="padding:1px 6px;font-size:10px;flex-shrink:0" data-tv-go-settings="api">⚙ 模型设置</button>
          </div>
          <div class="muted" style="font-size:10.5px;margin-bottom:3px">模型：${esc(cfg.model || getActiveModel() || "未指定")} · ${hasDynamic ? `专属模板 (${st.sections.length}区)` : "默认模板"}</div>
          <textarea id="tvStGenInput" class="tv-textarea" rows="3" style="min-height:68px;max-height:260px;resize:vertical;font-size:12px;line-height:1.45" placeholder="生成偏好或修改指令（可拖拽右下角拉伸）：&#10;如 仙侠修为+灵石 / 赛博义体 / 或直接输入局部修改指令（Ctrl+Enter 执行修改）…">${esc(S.statusPatchInput)}</textarea>
          <button class="btn pri" style="width:100%;padding:5px 8px;font-size:11.5px" id="tvStGenerateBtn" ${S.statusApiBusy ? "disabled" : ""}>${S.statusApiBusy ? "正在生成状态栏…" : "✨ 根据角色卡生成专属状态栏"}</button>
          <div style="display:flex;gap:5px">
            <button class="btn" style="flex:1;padding:4px 8px;font-size:11px" id="tvStRunPatch" ${S.statusApiBusy ? "disabled" : ""}>✏️ 指令修改</button>
            <button class="btn" style="flex:1;padding:4px 8px;font-size:11px" id="tvStSyncFromChat" ${S.statusApiBusy ? "disabled" : ""}>🔄 按剧情同步</button>
          </div>
        </div>
      </aside>
    `;
  }

  function viewTavernChat() {
    if (!S.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载聊天…</div>`; }
    const c = S.charDoc;
    const p = getActivePersona();
    const activeModel = getActiveModel();
    const models = optionListWithSaved(getAvailableModels(), activeModel);
    const ps = computePromptStats();
    const st = ps?.stats;
    const qrs = S.quickReplies.flatMap((g) => g.items).slice(0, 14);
    const maxTok = Math.max(1, st?.maxContext || 32768);
    const pctOf = (tok) => Math.min(100, Math.max(0, (tok / maxTok) * 100)).toFixed(2);
    const dq = S.charDropSearch.trim().toLowerCase();
    const dropChars = S.characters.filter((x) => !dq || x.name.toLowerCase().includes(dq));
    const hideStatusInChat = S.statusHudOpen && !S.keepStatusInChat;

    return `
      <div class="tv-chat-studio">
        <!-- Left Main Chat Column -->
        <div class="tv-chat-main">
          <!-- Responsive Persona Top HUD Strip (Zero Overflow on Narrow Windows) -->
          <div class="card tv-chat-top-slim" id="tvChatTopSlim">
            <div class="tv-top-left">
              <button class="tv-char-drop-btn" id="tvCharDropBtn" title="点击展开角色下拉选择器">
                <img class="tv-char-drop-av" src="${esc(c?.avatar || "/static/favicon.svg")}" alt="" />
                <span class="tv-char-drop-name">${esc(c?.name || "选择角色")}</span>
                <span style="font-size:10px;margin-left:2px">${S.charDropOpen ? "▲" : "▼"}</span>
              </button>

              <div class="tv-top-sess-grp">
                <select id="tvChatFileSel" class="tv-input" title="切换历史会话">
                  ${S.chatFiles.map((f) => `<option value="${esc(f)}" ${f === S.chatFile ? "selected" : ""}>${esc(f)}</option>`).join("") || `<option value="${esc(S.chatFile)}">${esc(S.chatFile || "新对话")}</option>`}
                </select>
                <button class="btn tv-top-icon-btn" id="tvChatNew" title="新建对话">+</button>
                <button class="btn tv-top-icon-btn" style="color:#fda4af" id="tvChatDelSession" title="删除当前会话">🗑</button>
              </div>

              <select id="tvChatModel" class="tv-input" title="切换对话模型">
                ${models.map((m) => `<option value="${esc(m)}" ${m === activeModel ? "selected" : ""}>${esc(m)}</option>`).join("") || `<option value="">未发现模型</option>`}
              </select>
            </div>

            <div class="tv-top-right">
              ${st ? `
                <div class="tv-ctx-pill" id="tvOpenPromptPreview" title="点击查看完整上下文拆解与发送预览">
                  <span class="tv-ctx-pill-txt">${st.totalChars.toLocaleString()}字·${st.totalTokens.toLocaleString()}T</span>
                  <div class="tv-ctx-bar tv-ctx-segmented" style="height:3px">
                    <div class="tv-seg s-preset" style="width:${pctOf(st.sections.preset.tokens)}%"></div>
                    <div class="tv-seg s-char" style="width:${pctOf(st.sections.character.tokens)}%"></div>
                    <div class="tv-seg s-wi" style="width:${pctOf(st.sections.worldInfo.tokens)}%"></div>
                    <div class="tv-seg s-mem" style="width:${pctOf(st.sections.memory.tokens)}%"></div>
                    <div class="tv-seg s-hist" style="width:${pctOf(st.sections.history.tokens)}%"></div>
                  </div>
                </div>` : ""}
              <button class="btn tv-top-act-btn" id="tvOpenFm">🗂 楼层</button>
              <button class="btn tv-top-act-btn" id="tvChatExtractMem">📖 记忆</button>
              <button class="btn tv-top-act-btn" id="tvChatPaintLast">🎨 配图</button>
              <button class="btn tv-top-act-btn ${S.statusHudOpen ? "pri" : ""}" id="tvToggleStatusHud">📊 状态栏</button>
            </div>
          </div>

          <!-- Huge Spacious Middle Chat Reading Area -->
          <div class="card tv-chat-log" id="tvChatLog">
            ${S.chatMessages.map((m, idx) => {
              if (m.is_hidden) return "";
              const isUser = Boolean(m.is_user);
              const isEditing = S.editingMsgIdx === idx;
              const avatar = isUser ? (p.avatar || "/static/favicon.svg") : (c?.avatar || "/static/favicon.svg");
              const swipes = Array.isArray(m.swipes) && m.swipes.length > 1 ? m.swipes : null;
              const swIdx = Number(m.swipe_id || 0);
              const html = isEditing ? "" : window.TavernEngine.renderMessageHtml(m.mes || "", {
                regexScripts: S.state?.regexScripts || [],
                charRegexScripts: c?.regex_scripts || [],
                assistant: S.state?.assistant || {},
                ctx: { charName: c?.name, userName: p.name, personaDesc: p.description },
                images: m.extra?.images || [],
                hideStatusInChat,
              });
              return `
                <div class="tv-msg ${isUser ? "is-user" : "is-ai"} ${isEditing ? "is-editing" : ""}" data-msg-idx="${idx}">
                  <img class="tv-msg-av" src="${esc(avatar)}" alt="" />
                  <div class="tv-msg-body">
                    <div class="tv-msg-head">
                      <strong>${esc(isUser ? p.name : (m.name || c?.name || "AI"))}</strong>
                      <span class="tv-tag">#${idx + 1}</span>
                      <span class="muted" style="font-size:11px">${(m.mes || "").length} 字 · ~${window.TavernEngine.estimateTokens(m.mes || "")} Tok</span>
                      ${(S.chatBusy && S.genLiveMsgIdx === idx)
                        ? `<span class="tv-gen-badge is-live" data-msg-telemetry="${idx}">${esc(S.genLiveText || "⏱ 0.0s · ~0 Tok")}</span>`
                        : (m.gen_sec || m.gen_tokens)
                          ? `<span class="tv-gen-badge" title="输入 ${m.gen_tokens?.prompt || 0} / 输出 ${m.gen_tokens?.completion || 0} / 总计 ${m.gen_tokens?.total || 0} Tokens">⏱ ${esc(m.gen_sec || "0.0")}s · ⚡ ${Number(m.gen_tokens?.completion || 0).toLocaleString()} Tok${m.gen_tokens?.total ? ` (总 ${Number(m.gen_tokens.total).toLocaleString()})` : ""}</span>`
                          : ""}
                      <div class="tv-msg-ops">
                        ${swipes ? `<button class="btn" style="padding:1px 6px" data-msg-swipe="${idx}:-1">◀</button><span class="tv-tag">${swIdx + 1}/${swipes.length}</span><button class="btn" style="padding:1px 6px" data-msg-swipe="${idx}:1">▶</button>` : ""}
                        ${!isUser ? `<button class="btn" style="padding:1px 6px" data-msg-sum="${idx}" title="星忆档案 · 本楼补摘">📖</button>` : ""}
                        ${!isUser ? `<button class="btn" style="padding:1px 6px" data-msg-paint="${idx}" title="星绘工坊配图">🎨</button>` : ""}
                        ${!isUser && idx === S.chatMessages.length - 1 ? `<button class="btn" style="padding:1px 6px" id="tvRegenLast">重生成</button>` : ""}
                        <button class="btn" style="padding:1px 6px" data-msg-hide="${idx}" title="隐藏此楼层">👁</button>
                        <button class="btn ${isEditing ? "pri" : ""}" style="padding:1px 7px" data-msg-edit="${idx}">✏️ 编辑</button>
                        <button class="btn" style="padding:1px 6px;color:#fda4af" data-msg-del="${idx}">删</button>
                      </div>
                    </div>
                    ${isEditing ? `
                      <div class="tv-inline-editor">
                        <textarea id="tvInlineEditArea" class="tv-textarea" style="min-height:150px;font-size:13.5px;line-height:1.6">${esc(S.editingText)}</textarea>
                        <div class="tv-bar-wrap" style="justify-content:space-between;margin-top:8px">
                          <div class="tv-bar-wrap" style="flex:1">
                            <input id="tvAiRewriteNote" class="tv-input" style="max-width:260px" placeholder="AI 改写指令（如：语气更傲娇/精简描写）…" />
                            <button class="btn" id="tvAiRewriteBtn" ${S.aiRewriteBusy ? "disabled" : ""}>${S.aiRewriteBusy ? "改写中…" : "✨ AI 改写本楼"}</button>
                          </div>
                          <div class="tv-bar-wrap">
                            <span class="muted" id="tvEditCharStat" style="font-size:11.5px">${S.editingText.length} 字</span>
                            <button class="btn" id="tvInlineCancel">取消 (Esc)</button>
                            <button class="btn pri" id="tvInlineSave">💾 保存 (Ctrl+Enter)</button>
                          </div>
                        </div>
                      </div>
                    ` : `<div class="tv-msg-text" data-msg-body="${idx}">${html}</div>`}
                  </div>
                </div>`;
            }).join("") || `<div class="muted" style="padding:28px;text-align:center">暂无消息，在下方输入内容开始对话（支持哈基米助手 /help 命令）。</div>`}
          </div>

          <!-- Ultra-Compact Bottom-Hugging Composer -->
          <div class="card tv-chat-composer-slim" id="tvChatComposerSlim">
            ${S.qrPopOpen && qrs.length ? `<div class="tv-qr-pop">${qrs.map((q) => `<button class="btn" style="padding:2px 8px;font-size:11.5px" data-tv-qr="${esc(q.message)}">${esc(q.label)}</button>`).join("")}</div>` : ""}
            <div style="display:flex;gap:8px;align-items:center">
              <div style="display:flex;flex-direction:column;gap:4px">
                <div style="display:flex;gap:4px">
                  <button class="btn" style="padding:2px 7px;font-size:11.5px" id="tvChatContinue" ${S.chatBusy ? "disabled" : ""} title="续写上一条">⏩ 续写</button>
                  <button class="btn" style="padding:2px 7px;font-size:11.5px" id="tvChatImpersonate" ${S.chatBusy ? "disabled" : ""} title="AI 帮我起草回复">🎭 帮我回</button>
                  ${qrs.length ? `<button class="btn ${S.qrPopOpen ? "pri" : ""}" style="padding:2px 7px;font-size:11.5px" id="tvToggleQr">⚡ 快捷</button>` : ""}
                </div>
              </div>
              <textarea id="tvChatInput" class="tv-textarea" style="min-height:38px;max-height:106px;flex:1;padding:7px 10px" placeholder="输入消息或 /help 使用哈基米助手（Enter 发送，Shift+Enter 换行）…"></textarea>
              <span class="muted" id="tvInputCharCount" style="font-size:11px;min-width:34px;text-align:right">0 字</span>
              ${S.chatBusy
                ? `<span class="tv-gen-badge is-live" id="tvGenLiveBadge">${esc(S.genLiveText || "⏱ 0.0s")}</span><button class="btn" id="tvChatStop" style="color:#fda4af;height:38px;min-width:64px">停止</button>`
                : `<button class="btn pri" id="tvChatSend" style="height:38px;min-width:74px">发送 ★</button>`}
            </div>
          </div>
        </div>

        <!-- Right Dedicated Persona Character Status HUD -->
        ${S.statusHudOpen ? renderRightStatusHud(c, p) : ""}

        ${S.charDropOpen ? `
          <div class="tv-drop-backdrop" id="tvCharDropBackdrop">
            <div class="tv-char-drop-panel" id="tvCharDropPanel">
              <div class="tv-bar-wrap" style="justify-content:space-between">
                <strong style="font-size:12.5px;color:#38bdf8;font-style:italic">★ SELECT CHARACTER (${S.characters.length})</strong>
                <button class="btn" style="padding:1px 7px;font-size:11px" id="tvCharDropClose">✕</button>
              </div>
              <input id="tvCharDropSearch" class="tv-input" value="${esc(S.charDropSearch)}" placeholder="搜索角色名…" />
              <div class="tv-char-drop-list">
                ${dropChars.map((x) => `
                  <div class="tv-char-drop-item ${x.file === S.charFile ? "is-active" : ""}" data-drop-char="${esc(x.file)}">
                    <img src="${esc(x.avatar)}" alt="" loading="lazy" />
                    <div style="min-width:0;flex:1">
                      <div style="font-weight:800;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.name)}</div>
                      <div class="tv-bar-wrap" style="gap:4px;margin-top:2px">
                        ${x.embeddedBookCount ? `<span class="tv-tag">书:${x.embeddedBookCount}</span>` : ""}
                        ${x.world ? `<span class="tv-tag">外链书</span>` : ""}
                        ${x.greetingsCount > 1 ? `<span class="tv-tag">开场×${x.greetingsCount}</span>` : ""}
                      </div>
                    </div>
                  </div>`).join("") || `<div class="muted" style="padding:12px;text-align:center">无匹配角色</div>`}
              </div>
            </div>
          </div>` : ""}

        ${window.TavernPlugins?.renderFloorManagerModal?.(S) || ""}
        ${S.promptPreviewOpen && ps ? renderPromptPreviewModal(ps) : ""}
      </div>
    `;
  }

  function renderPromptPreviewModal(ps) {
    return `
      <div class="tv-modal-mask" id="tvPpMask">
        <div class="tv-modal-box" style="width:min(920px,92vw);max-height:82vh;display:flex;flex-direction:column">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
            <strong>🔍 实际发送 Prompt 与上下文拆解（共 ${ps.stats.totalChars.toLocaleString()} 字 · ~${ps.stats.totalTokens.toLocaleString()} Tokens）</strong>
            <button class="btn" id="tvPpClose">关闭 ✕</button>
          </div>
          <div class="tv-bar-wrap" style="margin-bottom:8px;font-size:12px">
            <span class="tv-tag">触发世界书：${esc(ps.stats.activeWiNames.join("、") || "无")}</span>
            <span class="tv-tag">召回记忆：${ps.stats.matchedMemories.length} 条</span>
          </div>
          <div style="flex:1;overflow-y:auto;display:grid;gap:6px">
            ${ps.messages.map((m, i) => `
              <div class="tv-ledger-item">
                <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:4px">
                  <span class="tv-tag">#${i + 1} ${esc(m.role)}</span>
                  <span class="muted" style="font-size:11px">${m.content.length} 字 · ~${window.TavernEngine.estimateTokens(m.content)} Tok</span>
                </div>
                <pre class="tv-pre-box" style="max-height:140px">${esc(m.content)}</pre>
              </div>`).join("")}
          </div>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     5. 酒馆设置 (tavern_settings) — 统一 API 中枢 + 引擎启动与开关 + 用户人设
     ======================================================================== */
  function viewTavernSettings() {
    if (!S.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载酒馆设置…</div>`; }
    if (!S.vecStatus) refreshVecStatus(true);
    const conn = S.state?.connection || {};
    const activeApiMode = conn.apiMode === "custom" ? "custom" : "relay";
    const shownApiTab = S.apiSubTab || activeApiMode;
    const personas = S.state?.personas || [];
    const models = optionListWithSaved(getAvailableModels(), conn.model);
    const stHud = S.state?.statusHud || {};
    const chr = S.state?.chronicle || {};
    const channels = chr.channels || [];
    const asgn = chr.assignments || {};
    const vec = chr.vector || {};
    const emb = vec.embedding || {};
    const rrk = vec.rerank || {};
    const qw = vec.queryRewrite || {};
    const pnt = S.state?.painter || {};
    const pChan = pnt.channel || "openai";
    const pAsp = pnt.aspectMode || "auto";
    const asst = S.state?.assistant || {};
    const tb = S.state?.toolbox || {};
    const vs = S.vecStatus || { running: false, host: "http://127.0.0.1:11434", models: [], activeFolder: vec.activeRuntimeFolder || "surfcore", folders: vec.runtimeFolders || [] };
    const folders = vs.folders || vec.runtimeFolders || [];
    const activeFolderObj = folders.find((f) => f.id === vs.activeFolder) || folders[0];
    const memVecCount = S.memoryDoc?.vectors?.length || 0;
    const curTab = S.settingsTab || "api";

    return `
      <div style="display:grid;gap:12px">
        <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 14px">
          <div>
            <strong style="font-size:15.5px">⚙️ 酒馆总控中心（全部 API · 引擎启动 · 用户人设）</strong>
            <div class="muted" style="font-size:11.5px;margin-top:2px">酒馆所有对话 / 状态栏 / 记忆归档 / 向量嵌入 / 生图 API 与引擎启动开关统一收口于此。</div>
          </div>
          <div class="tv-subtabs">
            <button type="button" class="btn ${curTab === "api" ? "pri" : ""}" data-tv-settab="api">🔌 全部 API 与模型中枢</button>
            <button type="button" class="btn ${curTab === "engines" ? "pri" : ""}" data-tv-settab="engines">🚀 引擎启动与模块开关</button>
            <button type="button" class="btn ${curTab === "personas" ? "pri" : ""}" data-tv-settab="personas">👤 用户人设 (${personas.length})</button>
          </div>
        </div>

        ${curTab === "api" ? `
          <div style="display:grid;gap:12px">
            <!-- 顶层 API 模式切换栏（与养鱼一致：本机中转站 API / 自定义外部 API 两页独立） -->
            <div class="card" style="display:grid;gap:12px">
              <div class="tv-bar-wrap" style="justify-content:space-between;align-items:center;border-bottom:1px solid rgba(56,189,248,0.22);padding-bottom:10px">
                <div style="display:grid;gap:3px">
                  <strong style="font-size:15px">🔌 酒馆 API 与模型中枢（所有 API 统一在此管理）</strong>
                  <div class="muted" style="font-size:11.5px">可在「本机中转站 API」与「自定义外部 API」两套独立配置页间自由切换，互不覆盖。</div>
                </div>
                <div class="tv-bar-wrap" style="gap:8px">
                  <div class="tv-subtabs">
                    <button type="button" class="btn ${shownApiTab === "relay" ? "pri" : ""}" data-tv-apitab="relay">⚡ 本机中转站 API${activeApiMode === "relay" ? " ● 生效中" : ""}</button>
                    <button type="button" class="btn ${shownApiTab === "custom" ? "pri" : ""}" data-tv-apitab="custom">🌐 自定义外部 API${activeApiMode === "custom" ? " ● 生效中" : ""}</button>
                  </div>
                  ${shownApiTab !== activeApiMode
                    ? `<button type="button" class="btn pri" id="tvActivateApiMode" data-tv-targetmode="${shownApiTab}">✅ 切换并启用${shownApiTab === "custom" ? "自定义 API" : "本机中转站"}</button>`
                    : `<span class="tv-tag" style="color:#34d399;border-color:rgba(52,211,153,0.45)">✓ 当前酒馆正使用此通道</span>`}
                </div>
              </div>

              ${shownApiTab === "relay" ? `
                <!-- ============ PAGE A: 本机中转站 API ============ -->
                <div style="display:grid;gap:8px">
                  <div class="tv-bar-wrap" style="justify-content:space-between">
                    <span class="muted" style="font-size:12px">直连本软件内置 OpenCode Go 中转站（<code>http://127.0.0.1:8787/v1</code>）· 选中即自动保存：</span>
                    <label class="tv-chk" style="font-size:12px"><input type="checkbox" id="tvSetStream" ${conn.stream !== false ? "checked" : ""} /> 启用 SSE 流式实时输出</label>
                  </div>

                  <!-- 1. 主对话 -->
                  <div class="tv-ledger-item" style="display:grid;gap:4px">
                    <div style="display:grid;grid-template-columns:165px 1fr 1fr auto;gap:8px;align-items:center">
                      <div><strong>💬 主对话 (main)</strong><div class="muted" style="font-size:11px">酒馆核心角色扮演对话</div></div>
                      <select id="tvSetPickKey" class="tv-input" title="选择中转站密钥">
                        <option value="">默认密钥（自动鉴权）</option>
                        ${S.localKeys.map((k) => `<option value="${esc(k.key)}" ${conn.apiKey === k.key ? "selected" : ""}>${esc(k.label)}</option>`).join("")}
                      </select>
                      <select id="tvSetModel" class="tv-input" title="选择中转站模型">
                        <option value="">自动使用首个可用模型</option>
                        ${models.map((m) => `<option value="${esc(m)}" ${conn.model === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
                      </select>
                      <button type="button" class="btn sm" id="tvTestMainBtn" ${S.apiTestState.main?.busy ? "disabled" : ""}>${S.apiTestState.main?.busy ? "测试中…" : "🧪 测试"}</button>
                    </div>
                    ${S.apiTestState.main?.msg ? `<div style="font-size:11px;padding-left:173px;color:${S.apiTestState.main.ok ? "#34d399" : "#fb7185"}">${esc(S.apiTestState.main.msg)}</div>` : ""}
                  </div>

                  <!-- 2. 状态栏同步 -->
                  <div class="tv-ledger-item" style="display:grid;gap:4px">
                    <div style="display:grid;grid-template-columns:165px 1fr 1fr auto;gap:8px;align-items:center">
                      <div><strong>📊 状态栏同步 (status)</strong><div class="muted" style="font-size:11px">16项角色状态栏同步与局部修改</div></div>
                      <select id="tvSetStKey" class="tv-input">
                        <option value="">跟随主对话密钥</option>
                        ${S.localKeys.map((k) => `<option value="${esc(k.key)}" ${stHud.apiKey === k.key ? "selected" : ""}>${esc(k.label)}</option>`).join("")}
                      </select>
                      <select id="tvSetStModel" class="tv-input">
                        <option value="">跟随主对话模型</option>
                        ${optionListWithSaved(getAvailableModels(), stHud.model).map((m) => `<option value="${esc(m)}" ${stHud.model === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
                      </select>
                      <button type="button" class="btn sm" id="tvTestStBtn" ${S.apiTestState.status?.busy ? "disabled" : ""}>${S.apiTestState.status?.busy ? "测试中…" : "🧪 测试"}</button>
                    </div>
                    ${S.apiTestState.status?.msg ? `<div style="font-size:11px;padding-left:173px;color:${S.apiTestState.status.ok ? "#34d399" : "#fb7185"}">${esc(S.apiTestState.status.msg)}</div>` : ""}
                  </div>

                  <!-- 3. 片段归档 -->
                  <div class="tv-ledger-item" style="display:grid;gap:4px">
                    <div style="display:grid;grid-template-columns:165px 1fr 1fr auto;gap:8px;align-items:center">
                      <div><strong>◈ 片段归档 (summary)</strong><div class="muted" style="font-size:11px">星忆档案 L0 剧情自动提炼</div></div>
                      <select id="tvChrSumKey" class="tv-input">
                        <option value="">跟随主对话密钥</option>
                        ${S.localKeys.map((k) => `<option value="${esc(k.key)}" ${asgn.summaryKey === k.key ? "selected" : ""}>${esc(k.label)}</option>`).join("")}
                      </select>
                      <select id="tvChrSumMod" class="tv-input">
                        <option value="">跟随主对话模型</option>
                        ${optionListWithSaved(getAvailableModels(), asgn.summaryModel).map((m) => `<option value="${esc(m)}" ${asgn.summaryModel === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
                      </select>
                      <button type="button" class="btn sm" data-tv-rtest="summary" ${S.apiTestState["r:summary"]?.busy ? "disabled" : ""}>${S.apiTestState["r:summary"]?.busy ? "测试中…" : "🧪 测试"}</button>
                    </div>
                    ${S.apiTestState["r:summary"]?.msg ? `<div style="font-size:11px;padding-left:173px;color:${S.apiTestState["r:summary"].ok ? "#34d399" : "#fb7185"}">${esc(S.apiTestState["r:summary"].msg)}</div>` : ""}
                  </div>

                  <!-- 4. 卷宗压缩 -->
                  <div class="tv-ledger-item" style="display:grid;gap:4px">
                    <div style="display:grid;grid-template-columns:165px 1fr 1fr auto;gap:8px;align-items:center">
                      <div><strong>📚 卷宗压缩 (resummary)</strong><div class="muted" style="font-size:11px">星忆档案 L1/L2 长程卷宗合并</div></div>
                      <select id="tvChrResumKey" class="tv-input">
                        <option value="">跟随主对话密钥</option>
                        ${S.localKeys.map((k) => `<option value="${esc(k.key)}" ${asgn.resummaryKey === k.key ? "selected" : ""}>${esc(k.label)}</option>`).join("")}
                      </select>
                      <select id="tvChrResumMod" class="tv-input">
                        <option value="">跟随主对话模型</option>
                        ${optionListWithSaved(getAvailableModels(), asgn.resummaryModel).map((m) => `<option value="${esc(m)}" ${asgn.resummaryModel === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
                      </select>
                      <button type="button" class="btn sm" data-tv-rtest="resummary" ${S.apiTestState["r:resummary"]?.busy ? "disabled" : ""}>${S.apiTestState["r:resummary"]?.busy ? "测试中…" : "🧪 测试"}</button>
                    </div>
                    ${S.apiTestState["r:resummary"]?.msg ? `<div style="font-size:11px;padding-left:173px;color:${S.apiTestState["r:resummary"].ok ? "#34d399" : "#fb7185"}">${esc(S.apiTestState["r:resummary"].msg)}</div>` : ""}
                  </div>

                  <!-- 5. 检索词重写 -->
                  <div class="tv-ledger-item" style="display:grid;gap:4px">
                    <div style="display:grid;grid-template-columns:165px 1fr 1fr auto;gap:8px;align-items:center">
                      <div><strong>🔎 检索词重写 (rewrite)</strong><div class="muted" style="font-size:11px">向量记忆召回关键词优化</div></div>
                      <select id="tvQwKey" class="tv-input">
                        <option value="">跟随主对话密钥</option>
                        ${S.localKeys.map((k) => `<option value="${esc(k.key)}" ${qw.key === k.key ? "selected" : ""}>${esc(k.label)}</option>`).join("")}
                      </select>
                      <select id="tvQwModel" class="tv-input">
                        <option value="">跟随主对话模型</option>
                        ${optionListWithSaved(getAvailableModels(), qw.model).map((m) => `<option value="${esc(m)}" ${qw.model === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
                      </select>
                      <button type="button" class="btn sm" data-tv-rtest="rewrite" ${S.apiTestState["r:rewrite"]?.busy ? "disabled" : ""}>${S.apiTestState["r:rewrite"]?.busy ? "测试中…" : "🧪 测试"}</button>
                    </div>
                    ${S.apiTestState["r:rewrite"]?.msg ? `<div style="font-size:11px;padding-left:173px;color:${S.apiTestState["r:rewrite"].ok ? "#34d399" : "#fb7185"}">${esc(S.apiTestState["r:rewrite"].msg)}</div>` : ""}
                  </div>
                </div>
              ` : (() => {
                const draft = S.custDraft || {};
                const curProv = draft.customProvider ?? conn.customProvider ?? "deepseek";
                const pm = getProviderMeta(curProv);
                const curProto = curProv === "custom_relay" ? (draft.customProtocol ?? conn.customProtocol ?? "openai") : pm.protocol;
                const curUrl = draft.customBaseUrl ?? conn.customBaseUrl ?? pm.baseUrl ?? "";
                const curKey = draft.customApiKey ?? conn.customApiKey ?? "";
                const curHdrs = draft.customHeaders ?? conn.customHeaders ?? "";
                const autoHdrList = curProv === "custom_relay"
                  ? [
                      curProto === "anthropic" ? "x-api-key: <key>" : "Authorization: Bearer <key>",
                      ...(curProto === "anthropic" ? ["anthropic-version: 2023-06-01"] : []),
                      "Accept: text/event-stream, application/json",
                      "User-Agent: Cognita-Tavern/1.0",
                      "Content-Type: application/json",
                    ]
                  : pm.headers;
                const cRoles = conn.customRoles || {};
                return `
                  <!-- ============ PAGE B: 自定义外部 API（含提供商自动请求头 & 自定义中转站） ============ -->
                  <div style="display:grid;gap:10px">
                    <div style="padding:12px;border-radius:8px;background:rgba(56,189,248,0.07);border:1px solid rgba(56,189,248,0.3);display:grid;gap:10px">
                      <div class="tv-bar-wrap" style="justify-content:space-between">
                        <strong style="font-size:13px;color:#7dd3fc">🌐 全局提供商与自定义端点（自动匹配官方请求头 · 支持自定义第三方中转站）</strong>
                        <label class="tv-chk" style="font-size:12px"><input type="checkbox" id="tvSetStream" ${conn.stream !== false ? "checked" : ""} /> 启用 SSE 流式</label>
                      </div>

                      <div class="tv-grid-2">
                        <label class="tv-field">
                          <span>选择 API 提供商（自动注入对应官方请求头）</span>
                          <select id="tvCustProvider" class="tv-input">
                            ${TAVERN_PROVIDERS.map((p) => `<option value="${esc(p.id)}" ${curProv === p.id ? "selected" : ""}>${esc(p.label)}</option>`).join("")}
                          </select>
                        </label>
                        <label class="tv-field">
                          <span>接口协议类型${curProv === "custom_relay" ? "（自定义中转站可自由切换）" : "（由提供商自动锁定）"}</span>
                          <select id="tvCustProtocol" class="tv-input" ${curProv === "custom_relay" ? "" : "disabled"}>
                            <option value="openai" ${curProto === "openai" ? "selected" : ""}>OpenAI 兼容协议 (/chat/completions)</option>
                            <option value="anthropic" ${curProto === "anthropic" ? "selected" : ""}>Anthropic Claude 协议 (/messages)</option>
                          </select>
                        </label>
                      </div>

                      <div class="tv-grid-2">
                        <label class="tv-field"><span>API Base URL</span><input id="tvCustUrl" class="tv-input" value="${esc(curUrl)}" placeholder="${curProv === "custom_relay" ? "填入你的中转站地址，如 https://your-relay.com/v1" : esc(pm.baseUrl)}" /></label>
                        <label class="tv-field"><span>API Key</span><input id="tvCustKey" type="password" class="tv-input" value="${esc(curKey)}" placeholder="${curProto === "anthropic" ? "sk-ant-..." : "sk-..."}" /></label>
                      </div>

                      <!-- 自动注入请求头实时预览 -->
                      <div style="padding:8px 10px;border-radius:6px;background:rgba(15,23,42,0.65);border:1px solid rgba(52,211,153,0.28);display:grid;gap:6px">
                        <div style="font-size:11.5px;color:#6ee7b7;font-weight:700">✓ 已为「${esc(pm.label)}」自动配置请求头：</div>
                        <div class="tv-bar-wrap" style="gap:6px">
                          ${autoHdrList.map((h) => `<span class="tv-tag" style="font-family:monospace;font-size:10.5px;color:#bae6fd;border-color:rgba(56,189,248,0.35)">${esc(h)}</span>`).join("")}
                        </div>
                      </div>

                      <!-- 自定义附加请求头（自定义中转站高亮） -->
                      <div style="display:grid;gap:5px;padding:${curProv === "custom_relay" ? "8px 10px" : "0"};border-radius:6px;background:${curProv === "custom_relay" ? "rgba(251,191,36,0.06)" : "transparent"};border:${curProv === "custom_relay" ? "1px solid rgba(251,191,36,0.3)" : "none"}">
                        <div class="tv-bar-wrap" style="justify-content:space-between">
                          <span style="font-size:11.5px;color:${curProv === "custom_relay" ? "#fde68a" : "#94a3b8"}">
                            ${curProv === "custom_relay" ? "🔧 自定义中转站附加请求头（每行一条 Header: Value 或 JSON，可覆盖/追加任意头）" : "附加自定义请求头（可选，每行一条 Header: Value 或 JSON）"}
                          </span>
                          <div class="tv-bar-wrap" style="gap:5px">
                            <button type="button" class="btn sm" style="padding:1px 7px;font-size:10.5px" data-tv-hdrpreset="relay_ua">+ 反代 UA</button>
                            <button type="button" class="btn sm" style="padding:1px 7px;font-size:10.5px" data-tv-hdrpreset="openrouter">+ Referer/Title</button>
                          </div>
                        </div>
                        <textarea id="tvCustHeaders" class="tv-textarea" style="min-height:${curProv === "custom_relay" ? "64px" : "42px"};font-family:monospace;font-size:11.5px" placeholder="例如：&#10;X-Custom-Auth: my-token&#10;HTTP-Referer: https://myapp.local">${esc(curHdrs)}</textarea>
                      </div>

                      <div class="tv-bar-wrap" style="gap:8px">
                        <button type="button" class="btn" id="tvCustProbeBtn" ${S.custProbeBusy ? "disabled" : ""}>${S.custProbeBusy ? "探测中…" : "🧪 测试连通并拉取模型"}</button>
                        <button type="button" class="btn pri" id="tvCustSaveBtn">💾 保存自定义 API 配置</button>
                      </div>
                      ${S.custProbeStatus ? `<div style="font-size:11.5px;color:${S.custProbeStatus.ok ? "#34d399" : "#fb7185"}">${S.custProbeStatus.ok ? `✓ 连接成功 (${S.custProbeStatus.latencyMs}ms) · 拉取到 ${S.custProbeStatus.models?.length || 0} 个模型 · 已注入头：${(S.custProbeStatus.appliedHeaders || []).join(", ")}` : `✕ ${esc(S.custProbeStatus.error)}`}</div>` : ""}
                    </div>

                    <datalist id="tvCustModels">${(S.custModelsFetched || []).map((m) => `<option value="${esc(m)}"></option>`).join("")}</datalist>

                    <div style="display:grid;gap:8px">
                      <div class="muted" style="font-size:12px">酒馆五角色自定义模型配置（URL / Key 留空则自动继承上方全局提供商、端点与请求头）：</div>
                      ${TAVERN_CUSTOM_ROLES.map((rm) => {
                        const rCfg = cRoles[rm.key] || {};
                        const modVal = rm.key === "main" ? (rCfg.model || conn.customModel || "") : (rCfg.model || "");
                        const rts = S.apiTestState[`c:${rm.key}`];
                        return `
                          <div class="tv-ledger-item" style="display:grid;gap:4px">
                            <div style="display:grid;grid-template-columns:150px 1fr 1fr 0.85fr auto;gap:8px;align-items:center">
                              <div><strong>${rm.label}</strong><div class="muted" style="font-size:11px">${rm.desc}</div></div>
                              <input class="tv-input" list="tvCustModels" data-tv-cmod="${rm.key}" value="${esc(modVal)}" placeholder="${rm.key === "embed" ? "bge-m3（留空用本地）" : "模型名（如 deepseek-chat / claude-sonnet-4-20250514）"}" />
                              <input class="tv-input" data-tv-curl="${rm.key}" value="${esc(rCfg.url || "")}" placeholder="独立 Base URL（留空继承全局）" />
                              <input class="tv-input" type="password" data-tv-ckey="${rm.key}" value="${esc(rCfg.key || "")}" placeholder="独立 Key（留空继承全局）" />
                              <button type="button" class="btn sm" data-tv-croletest="${rm.key}" ${rts?.busy ? "disabled" : ""}>${rts?.busy ? "测试中…" : "🧪 测试"}</button>
                            </div>
                            ${rts?.msg ? `<div style="font-size:11px;padding-left:158px;color:${rts.ok ? "#34d399" : "#fb7185"}">${esc(rts.msg)}</div>` : ""}
                          </div>`;
                      }).join("")}
                    </div>
                  </div>
                `;
              })()}
            </div>

            <!-- 向量嵌入 & Rerank 精排 API -->
            <div class="card" style="display:grid;gap:10px">
              <div class="tv-bar-wrap" style="justify-content:space-between">
                <strong style="font-size:14px">⚡ 向量嵌入 & Rerank 精排 API</strong>
                <div class="tv-bar-wrap" style="gap:6px">
                  <button type="button" class="btn sm" id="tvVecUseLocal">填入本地 Ollama</button>
                  <button type="button" class="btn sm pri" id="tvSaveVecApiBtn">💾 保存向量 API</button>
                </div>
              </div>
              <div class="tv-grid-2">
                <div class="tv-ledger-item" style="display:grid;gap:6px">
                  <strong>Embedding 端点</strong>
                  <input id="tvEmbUrl" class="tv-input" value="${esc(emb.url || "http://127.0.0.1:11434/v1")}" placeholder="http://127.0.0.1:11434/v1" />
                  <input id="tvEmbKey" class="tv-input" type="password" value="${esc(emb.key || "ollama")}" placeholder="ollama" />
                  <input id="tvEmbModel" class="tv-input" value="${esc(emb.model || "bge-m3")}" placeholder="bge-m3" />
                  <button type="button" class="btn sm" id="tvTestEmbBtn" ${S.apiTestState.embed?.busy ? "disabled" : ""}>${S.apiTestState.embed?.busy ? "测试中…" : "🧪 测试 Embedding"}</button>
                  ${S.apiTestState.embed?.msg ? `<div style="font-size:11px;color:${S.apiTestState.embed.ok ? "#34d399" : "#fb7185"}">${esc(S.apiTestState.embed.msg)}</div>` : ""}
                </div>
                <div class="tv-ledger-item" style="display:grid;gap:6px">
                  <strong>Rerank 精排（留空自动降级）</strong>
                  <input id="tvRrkUrl" class="tv-input" value="${esc(rrk.url || "")}" placeholder="可选精排 URL" />
                  <input id="tvRrkKey" class="tv-input" type="password" value="${esc(rrk.key || "")}" placeholder="留空复用" />
                  <input id="tvRrkModel" class="tv-input" value="${esc(rrk.model || "")}" placeholder="精排模型（可选）" />
                  <button type="button" class="btn sm" id="tvTestRrkBtn" ${S.apiTestState.rerank?.busy ? "disabled" : ""}>${S.apiTestState.rerank?.busy ? "测试中…" : "🧪 测试 Rerank"}</button>
                  ${S.apiTestState.rerank?.msg ? `<div style="font-size:11px;color:${S.apiTestState.rerank.ok ? "#34d399" : "#fb7185"}">${esc(S.apiTestState.rerank.msg)}</div>` : ""}
                </div>
              </div>
            </div>

            <!-- 独立副 API 渠道（可选扩展） -->
            <div class="card" style="display:grid;gap:10px">
              <div class="tv-bar-wrap" style="justify-content:space-between">
                <strong style="font-size:14px">🔗 独立副 API 渠道 (${channels.length} · 可选给星忆档案单独指派)</strong>
                <div class="tv-bar-wrap" style="gap:6px">
                  <button type="button" class="btn sm pri" id="tvAddLocalCh">⚡ 新建本机副渠道</button>
                  <button type="button" class="btn sm" id="tvAddCustomCh">+ 新建外部副渠道</button>
                </div>
              </div>
              <div style="display:grid;gap:6px">
                ${channels.map((ch) => {
                  const ts = S.apiTestState[`ch:${ch.id}`];
                  return `
                    <div class="tv-ledger-item" style="display:grid;gap:6px">
                      <div class="tv-bar-wrap" style="justify-content:space-between">
                        <input class="tv-input" style="width:170px;font-weight:700" data-tvch-f="name" data-id="${esc(ch.id)}" value="${esc(ch.name)}" placeholder="渠道名" />
                        <div class="tv-bar-wrap" style="gap:5px">
                          <button type="button" class="btn sm" data-tvch-test="${esc(ch.id)}" ${ts?.busy ? "disabled" : ""}>${ts?.busy ? "测试中…" : "🧪 测试"}</button>
                          <button type="button" class="btn sm pri" data-tvch-save="${esc(ch.id)}">保存</button>
                          <button type="button" class="btn sm" style="color:#fda4af" data-tvch-del="${esc(ch.id)}">删</button>
                        </div>
                      </div>
                      <div class="tv-grid-3">
                        <input class="tv-input" data-tvch-f="url" data-id="${esc(ch.id)}" value="${esc(ch.url || "http://127.0.0.1:8787/v1")}" placeholder="Base URL" />
                        <input class="tv-input" type="password" data-tvch-f="key" data-id="${esc(ch.id)}" value="${esc(ch.key || "")}" placeholder="API Key" />
                        <input class="tv-input" data-tvch-f="model" data-id="${esc(ch.id)}" value="${esc(ch.model || "")}" placeholder="模型 ID" />
                      </div>
                      ${ts?.msg ? `<div style="font-size:11px;color:${ts.ok ? "#34d399" : "#fb7185"}">${esc(ts.msg)}</div>` : ""}
                    </div>`;
                }).join("") || `<div class="muted" style="font-size:11.5px">暂无独立副渠道，默认使用上方主控中枢配置。</div>`}
              </div>
            </div>

            <!-- 星绘工坊生图 API -->
            <div class="card" style="display:grid;gap:10px">
              <div class="tv-bar-wrap" style="justify-content:space-between">
                <strong style="font-size:14px">🎨 星绘工坊生图 API 通道</strong>
                <div class="tv-bar-wrap" style="gap:6px">
                  <button type="button" class="btn sm ${pChan === "openai" ? "pri" : ""}" data-tv-pchan="openai">中转 / OpenAI</button>
                  <button type="button" class="btn sm ${pChan === "comfyui" ? "pri" : ""}" data-tv-pchan="comfyui">ComfyUI</button>
                  <button type="button" class="btn sm ${pChan === "novelai" ? "pri" : ""}" data-tv-pchan="novelai">NovelAI</button>
                </div>
              </div>
              ${pChan === "comfyui" ? `
                <div class="tv-grid-3">
                  <label class="tv-field"><span>ComfyUI 服务地址</span><input id="tvPaintComfyUrl" class="tv-input" value="${esc(pnt.comfyUrl || "http://127.0.0.1:8188")}" /></label>
                  <label class="tv-field"><span>调度模式</span>
                    <select id="tvPaintComfyMode" class="tv-input">
                      <option value="simple" ${pnt.comfyMode !== "workflow" ? "selected" : ""}>标准参数</option>
                      <option value="workflow" ${pnt.comfyMode === "workflow" ? "selected" : ""}>自定义 API 工作流</option>
                    </select>
                  </label>
                  <label class="tv-field"><span>底模 Checkpoint</span><input id="tvPaintComfyCkpt" class="tv-input" value="${esc(pnt.comfyCheckpoint || "")}" placeholder="model.safetensors" /></label>
                </div>
                <label class="tv-field"><span>工作流模板 JSON</span><textarea id="tvPaintComfyWf" class="tv-textarea" style="min-height:60px">${esc(pnt.comfyWorkflows?.[0]?.json || "")}</textarea></label>
              ` : pChan === "novelai" ? `
                <div class="tv-grid-3">
                  <label class="tv-field"><span>NovelAI 接口地址</span><input id="tvPaintNaiUrl" class="tv-input" value="${esc(pnt.naiEndpoints?.[0]?.url || "https://image.novelai.net/ai/generate-image")}" /></label>
                  <label class="tv-field"><span>API Token</span><input id="tvPaintNaiKey" class="tv-input" type="password" value="${esc(pnt.naiEndpoints?.[0]?.key || "")}" placeholder="pst-..." /></label>
                  <label class="tv-field"><span>画风前缀词</span><input id="tvPaintNaiArtist" class="tv-input" value="${esc(pnt.naiPresets?.[0]?.artistTags || "")}" placeholder="masterpiece, anime style" /></label>
                </div>
              ` : `
                <div class="tv-grid-3">
                  <label class="tv-field"><span>生图接口 Base URL</span><input id="tvPaintOaiUrl" class="tv-input" value="${esc(pnt.openaiBaseUrl || "http://127.0.0.1:8787/v1")}" /></label>
                  <label class="tv-field"><span>生图模型</span><input id="tvPaintOaiModel" class="tv-input" value="${esc(pnt.openaiModel || "gemini-nano-banana-3")}" /></label>
                  <label class="tv-field"><span>生图密钥（本机可留空）</span><input id="tvPaintOaiKey" class="tv-input" type="password" value="${esc(pnt.openaiApiKey || "")}" /></label>
                </div>
              `}
              <div class="tv-bar-wrap" style="gap:8px">
                <button type="button" class="btn sm pri" id="tvSavePainterApiBtn">💾 保存生图 API</button>
                <button type="button" class="btn sm" id="tvTestPaintApiBtn" ${S.paintBusy ? "disabled" : ""}>${S.paintBusy ? "渲染中…" : "🧪 试绘样张"}</button>
              </div>
            </div>
          </div>
        ` : curTab === "engines" ? `
          <div style="display:grid;gap:12px">
            <!-- 1. 本地向量记忆引擎启动器 (bge-m3) -->
            <div class="tv-vec-launcher">
              <img src="/static/vector-engine-icon.svg" class="tv-vec-icon" alt="向量引擎" />
              <div style="flex:1;min-width:0;display:grid;gap:8px">
                <div class="tv-bar-wrap" style="justify-content:space-between">
                  <div class="tv-bar-wrap">
                    <strong style="font-size:15px">⚡ 本地向量记忆引擎启动器 (bge-m3 / Ollama)</strong>
                    <span class="tv-tag" style="color:${vs.running ? "#4ade80" : "#94a3b8"};border-color:${vs.running ? "rgba(34,197,94,0.45)" : "rgba(148,163,184,0.3)"}">
                      <span class="tv-vec-dot ${vs.running ? "is-on" : "is-off"}"></span>${vs.running ? `运行中 · ${vs.host}` : "未启动"}
                    </span>
                    ${vs.running && vs.models?.length ? `<span class="tv-tag" style="color:#38bdf8">已加载: ${esc(vs.models.join(", "))}</span>` : ""}
                  </div>
                  <div class="tv-bar-wrap">
                    <button type="button" class="btn pri" id="tvVecStart" ${S.vecBusy || vs.running ? "disabled" : ""}>${S.vecBusy ? "处理中…" : "▶ 启动向量引擎"}</button>
                    <button type="button" class="btn" id="tvVecStop" style="color:#fda4af" ${S.vecBusy || !vs.running ? "disabled" : ""}>⏹ 关闭引擎</button>
                    <button type="button" class="btn" id="tvVecRefresh">🔄 刷新状态</button>
                  </div>
                </div>
                <div class="tv-bar-wrap" style="gap:8px">
                  <span class="muted" style="font-size:12px">模型目录：</span>
                  <select id="tvVecFolderSel" class="tv-input" style="max-width:360px">
                    ${folders.map((f) => `<option value="${esc(f.id)}" ${f.id === vs.activeFolder ? "selected" : ""}>${esc(f.name)}${f.exists === false ? " [路径不存在]" : ""}</option>`).join("")}
                  </select>
                  <button type="button" class="btn sm" id="tvVecAddFolderToggle">➕ 添加目录</button>
                  ${activeFolderObj && !activeFolderObj.builtin ? `<button type="button" class="btn sm" id="tvVecDelFolder" style="color:#fda4af">移除</button>` : ""}
                  <span class="tv-tag" style="margin-left:auto">当前角色已索引 ${memVecCount} 条</span>
                  <button type="button" class="btn sm pri" id="tvEngVecRebuild">🔄 重建向量索引</button>
                </div>
                ${S.showAddVecFolder ? `
                  <div class="tv-bar-wrap" style="padding:8px;background:rgba(5,10,24,0.75);border-radius:6px">
                    <input id="tvNewDirName" class="tv-input" style="width:150px" placeholder="目录名称" />
                    <input id="tvNewDirPath" class="tv-input" style="flex:1;min-width:220px" placeholder="本地完整文件夹路径（含 ollama.exe）" />
                    <input id="tvNewDirModel" class="tv-input" style="width:110px" value="bge-m3" placeholder="模型名" />
                    <button type="button" class="btn sm pri" id="tvNewDirConfirm">确认</button>
                    <button type="button" class="btn sm" id="tvNewDirCancel">取消</button>
                  </div>` : ""}
              </div>
            </div>

            <!-- 2. 酒馆全部模块启停总控 -->
            <div class="tv-grid-2" style="gap:12px">
              <div class="card" style="display:grid;gap:8px;align-content:start">
                <strong style="color:#7dd3fc">◈ 星忆档案记忆引擎</strong>
                <label class="tv-chk"><input type="checkbox" id="tvEngChrVec" ${vec.enabled ? "checked" : ""} /> 启用星忆向量记忆召回管线</label>
                <label class="tv-chk"><input type="checkbox" id="tvEngChrAuto" ${chr.autoSummaryEnabled !== false ? "checked" : ""} /> 聊天后自动归档提炼并折叠旧楼层</label>
                <label class="tv-chk"><input type="checkbox" id="tvEngChrOnly" ${chr.summaryOnlyMode ? "checked" : ""} /> 仅注入摘要精简模式（节省上下文）</label>
              </div>

              <div class="card" style="display:grid;gap:8px;align-content:start">
                <strong style="color:#7dd3fc">🐱 哈基米助手运行引擎</strong>
                <label class="tv-chk"><input type="checkbox" id="tvEngAsstEn" ${asst.enabled !== false ? "checked" : ""} /> 启用哈基米助手核心引擎</label>
                <label class="tv-chk"><input type="checkbox" id="tvEngAsstIframe" ${asst.renderHtmlIframe !== false ? "checked" : ""} /> 渲染角色 HTML/CSS/JS 前端状态栏（沙箱）</label>
                <label class="tv-chk"><input type="checkbox" id="tvEngAsstSlash" ${asst.slashCommands !== false ? "checked" : ""} /> 启用 Slash 命令（/echo, /setvar, /roll 等）</label>
                <label class="tv-chk"><input type="checkbox" id="tvEngAsstMacro" ${asst.macros !== false ? "checked" : ""} /> 启用动态宏替换（{{char}}, {{user}}, {{getvar}}）</label>
                <label class="tv-chk"><input type="checkbox" id="tvEngAsstThink" ${asst.thinkFold !== false ? "checked" : ""} /> 自动折叠 &lt;think&gt; 思考过程</label>
              </div>

              <div class="card" style="display:grid;gap:8px;align-content:start">
                <strong style="color:#7dd3fc">✦ 星绘工坊自动分镜</strong>
                <label class="tv-chk"><input type="checkbox" id="tvEngPaintAuto" ${pnt.autoIllustrate ? "checked" : ""} /> AI 回复后自动生成分镜配图</label>
                <div class="tv-bar-wrap" style="gap:6px;margin-top:4px">
                  <span class="muted" style="font-size:12px">默认画幅：</span>
                  <button type="button" class="btn sm ${pAsp === "auto" ? "pri" : ""}" data-tv-eng-asp="auto">自动构图</button>
                  <button type="button" class="btn sm ${pAsp === "portrait" ? "pri" : ""}" data-tv-eng-asp="portrait">竖版立绘</button>
                  <button type="button" class="btn sm ${pAsp === "landscape" ? "pri" : ""}" data-tv-eng-asp="landscape">横版剧照</button>
                </div>
              </div>

              <div class="card" style="display:grid;gap:8px;align-content:start">
                <strong style="color:#7dd3fc">❖ 星轨控台与角色状态栏</strong>
                <label class="tv-chk"><input type="checkbox" id="tvEngStAuto" ${stHud.autoSync !== false ? "checked" : ""} /> 回复后自动调用 API 同步角色状态栏</label>
                <label class="tv-chk"><input type="checkbox" id="tvEngRetryErr" ${tb.retryOnError !== false ? "checked" : ""} /> 请求报错 / 超时自动重试</label>
                <label class="tv-chk"><input type="checkbox" id="tvEngRetryBl" ${tb.retryOnBlacklist ? "checked" : ""} /> 命中黑名单规则自动重试</label>
                <label class="tv-chk"><input type="checkbox" id="tvEngFloorMgr" ${tb.floorManagerEnabled !== false ? "checked" : ""} /> 启用聊天楼层批量管理器</label>
                <label class="tv-chk"><input type="checkbox" id="tvEngSound" ${tb.soundEnabled ? "checked" : ""} /> 启用生成完成合成提示音</label>
                <label class="tv-chk"><input type="checkbox" id="tvEngAutoPrune" ${tb.backupAutoPrune !== false ? "checked" : ""} /> 自动清理过期预设快照备份</label>
              </div>
            </div>
          </div>
        ` : `
          <div class="card">
            <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
              <strong>👤 用户人设 (Personas · ${personas.length})</strong>
              <button class="btn pri" id="tvAddPersona">+ 新增人设</button>
            </div>
            <div style="display:grid;gap:8px;max-height:58vh;overflow-y:auto">
              ${personas.map((p, idx) => `
                <div class="tv-ledger-item">
                  <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:6px">
                    <div class="tv-bar-wrap">
                      <label class="tv-chk"><input type="radio" name="tvDefPersona" data-p-def="${esc(p.id)}" ${S.state?.activePersonaId === p.id ? "checked" : ""} /> 默认</label>
                      <input class="tv-input" style="width:160px;font-weight:700" data-p-name="${idx}" value="${esc(p.name)}" />
                    </div>
                    ${personas.length > 1 ? `<button class="btn" style="padding:2px 8px;color:#fda4af" data-p-del="${idx}">删</button>` : ""}
                  </div>
                  <textarea class="tv-textarea" style="min-height:60px" data-p-desc="${idx}" placeholder="用户人设背景描述…">${esc(p.description || "")}</textarea>
                </div>`).join("")}
              <button class="btn pri" id="tvSavePersonas" style="width:fit-content">💾 保存全部人设</button>
            </div>
          </div>
        `}
      </div>
    `;
  }

  /* ========================================================================
     Chat Generation Loop with 星轨控台 Retry + Sound + Auto-Paint + Auto-Memory
     ======================================================================== */
  async function sendOrRegen(isRegen = false, retryCount = 0) {
    if (S.chatBusy && retryCount === 0) return;
    const inp = document.getElementById("tvChatInput");
    const text = isRegen ? "" : (inp?.value || "").trim();
    const p = getActivePersona();
    const c = S.charDoc;
    const tb = S.state?.toolbox || {};

    if (!isRegen && retryCount === 0) {
      if (!text) return;
      if (S.state?.assistant?.slashCommands !== false && text.startsWith("/")) {
        const res = window.TavernEngine.runSlashCommand(text, {
          toast: showToast,
          clearChat: () => startNewChatLocal(true),
          sendAsUser: (msg) => { if (inp) inp.value = msg; sendOrRegen(false, 0); },
        });
        if (inp) inp.value = "";
        if (res?.systemNote) {
          S.chatMessages.push({ name: "哈基米助手", is_user: false, is_system: true, mes: res.systemNote });
          await saveCurrentChat();
        }
        rerender();
        return;
      }
      S.chatMessages.push({ name: p.name, is_user: true, mes: text, send_date: new Date().toISOString() });
      if (inp) inp.value = "";
    }

    const model = getActiveModel();
    if (!model) { showToast("请先选择对话模型", "err"); rerender(); return; }

    const ps = computePromptStats();
    const apiMessages = ps ? ps.messages : [];
    const doc = S.presetDoc || {};

    let aiMsg;
    if (isRegen && S.chatMessages.length && !S.chatMessages[S.chatMessages.length - 1].is_user) {
      aiMsg = S.chatMessages[S.chatMessages.length - 1];
      if (!Array.isArray(aiMsg.swipes)) aiMsg.swipes = [aiMsg.mes || ""];
      if (retryCount === 0) {
        aiMsg.swipes.push("");
        aiMsg.swipe_id = aiMsg.swipes.length - 1;
      }
      aiMsg.mes = "";
    } else {
      aiMsg = { name: c?.name || "AI", is_user: false, mes: "", swipes: [""], swipe_id: 0, send_date: new Date().toISOString() };
      S.chatMessages.push(aiMsg);
    }

    S.chatBusy = true;
    S.chatAbort = new AbortController();
    const aiIdx = S.chatMessages.indexOf(aiMsg);
    const promptTokensEst = ps?.stats?.totalTokens || 0;
    const genStart = performance.now();
    let apiUsage = null;
    S.genLiveMsgIdx = aiIdx;
    S.genLiveText = "⏱ 0.0s · ~0 Tok";
    rerender();

    const genTimer = setInterval(() => {
      const sec = ((performance.now() - genStart) / 1000).toFixed(1);
      const compEst = window.TavernEngine.estimateTokens(aiMsg.mes || "");
      const txt = `⏱ ${sec}s · ~${compEst} Tok (总 ~${promptTokensEst + compEst})`;
      S.genLiveText = txt;
      const b1 = document.getElementById("tvGenLiveBadge");
      const b2 = document.querySelector(`[data-msg-telemetry="${aiIdx}"]`);
      if (b1) b1.textContent = txt;
      if (b2) b2.textContent = txt;
    }, 100);

    const maxRetries = Math.max(1, Math.min(10, Number(tb.maxRetries ?? 3)));
    let failed = false;

    try {
      const conn = getActiveConnection();
      const isStream = conn.stream;
      const reqBody = {
        model,
        messages: apiMessages,
        stream: isStream,
        temperature: Number(doc.temperature ?? 1),
        top_p: Number(doc.top_p ?? 1),
        max_tokens: Number(doc.openai_max_tokens ?? 2048),
      };
      if (isStream) reqBody.stream_options = { include_usage: true };

      const r = await fetch("/api/tavern/chat/completions", {
        method: "POST",
        headers: getApiHeaders(),
        signal: S.chatAbort.signal,
        body: JSON.stringify({
          url: conn.url || "http://127.0.0.1:8787/v1",
          apiKey: conn.apiKey || "",
          provider: conn.provider,
          protocol: conn.protocol,
          customHeaders: conn.customHeaders,
          payload: reqBody,
        }),
      });
      if (!r.ok) throw new Error(await parseResponseError(r));

      if (isStream && r.body) {
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() || "";
          for (const ln of lines) {
            const t = ln.trim();
            if (!t.startsWith("data:")) continue;
            const payload = t.slice(5).trim();
            if (payload === "[DONE]") break;
            try {
              const j = JSON.parse(payload);
              if (j.usage) apiUsage = j.usage;
              const delta = j.choices?.[0]?.delta?.content || "";
              if (delta) {
                aiMsg.mes += delta;
                aiMsg.swipes[aiMsg.swipe_id] = aiMsg.mes;
                const box = document.querySelector(`[data-msg-body="${aiIdx}"]`);
                if (box) {
                  box.textContent = (S.statusHudOpen && !S.keepStatusInChat && window.TavernEngine?.stripStatusPanel)
                    ? window.TavernEngine.stripStatusPanel(aiMsg.mes)
                    : aiMsg.mes;
                }
              }
            } catch {}
          }
        }
      } else {
        const j = await r.json();
        if (j.usage) apiUsage = j.usage;
        aiMsg.mes = j.choices?.[0]?.message?.content || "";
        aiMsg.swipes[aiMsg.swipe_id] = aiMsg.mes;
      }
    } catch (e) {
      clearInterval(genTimer);
      if (e.name === "AbortError") {
        const sec = ((performance.now() - genStart) / 1000).toFixed(1);
        const compEst = window.TavernEngine.estimateTokens(aiMsg.mes || "");
        aiMsg.gen_sec = sec;
        aiMsg.gen_tokens = { prompt: promptTokensEst, completion: compEst, total: promptTokensEst + compEst, exact: false };
        S.chatBusy = false;
        S.chatAbort = null;
        S.genLiveMsgIdx = -1;
        await saveCurrentChat();
        rerender();
        return;
      }
      failed = true;
      if (tb.retryOnError !== false && retryCount < maxRetries) {
        showToast(`生成失败自动重试 (${retryCount + 1}/${maxRetries})：${e.message}`, "err");
        await new Promise((res) => setTimeout(res, 1200));
        return sendOrRegen(true, retryCount + 1);
      }
      showToast("生成失败：" + e.message, "err");
    }

    clearInterval(genTimer);
    const finalSec = ((performance.now() - genStart) / 1000).toFixed(1);
    const compEst = window.TavernEngine.estimateTokens(aiMsg.mes || "");
    aiMsg.gen_sec = finalSec;
    aiMsg.gen_tokens = apiUsage
      ? {
          prompt: Number(apiUsage.prompt_tokens || promptTokensEst),
          completion: Number(apiUsage.completion_tokens || compEst),
          total: Number(apiUsage.total_tokens || ((apiUsage.prompt_tokens || promptTokensEst) + (apiUsage.completion_tokens || compEst))),
          exact: true,
        }
      : { prompt: promptTokensEst, completion: compEst, total: promptTokensEst + compEst, exact: false };

    // Blacklist auto-retry check (星轨控台)
    const blHit = !failed && window.TavernPlugins?.checkBlacklistHit?.(aiMsg.mes, tb);
    if (blHit && retryCount < maxRetries) {
      showToast(`黑名单命中自动重试 (${retryCount + 1}/${maxRetries})：${blHit}`, "err");
      await new Promise((res) => setTimeout(res, 1500));
      return sendOrRegen(true, retryCount + 1);
    }

    S.chatBusy = false;
    S.chatAbort = null;
    S.genLiveMsgIdx = -1;
    S.genLiveText = "";
    await saveCurrentChat();
    rerender();

    if (!failed) {
      // 1. Completion sound (星轨控台)
      window.TavernPlugins?.playCompletionSound?.(tb);
      // 2. Deterministic 1:1 Left -> Right Status Sync first; only call LLM fallback if no panel in reply
      const syncedLocally = await syncStatusFromMessages(true);
      if (syncedLocally) {
        rerender();
      } else if (S.state?.statusHud?.autoSync !== false) {
        runStatusApiUpdate("sync", "", true);
      }
      // 3. Auto story illustration (星绘工坊)
      if (S.state?.painter?.autoIllustrate) {
        window.TavernPlugins?.autoIllustrateFloor?.(S.chatMessages.length - 1, S);
      }
      // 4. Auto memory extraction using 1:1 keepRecent sliding window + auto-merge (星忆档案)
      window.TavernMemory?.runAutoSummarizeIfNeeded?.(S, false);
    }
  }

  /* ========================================================================
     Event Binding after each Tavern view render
     ======================================================================== */
  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || "").split(",")[1] || "");
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  function onAfterRender(viewId, root) {
    if (!root || !S.loaded) return;

    root.querySelectorAll("[data-tv-go]").forEach((el) => {
      el.onclick = () => window.__RELAY_BRIDGE__?.navigate?.(el.dataset.tvGo);
    });
    root.querySelectorAll("[data-tv-go-settings]").forEach((el) => {
      el.onclick = () => openSettingsTab(el.dataset.tvGoSettings || "api");
    });

    if (viewId === "tavern_memory") {
      window.TavernMemory?.bindEvents?.(root, S);
      return;
    }
    if (viewId === "tavern_plugins") {
      window.TavernPlugins?.bindEvents?.(root, S);
      return;
    }

    /* ---- Presets Events ---- */
    if (viewId === "tavern_presets") {
      root.querySelector("#tvPresetSel")?.addEventListener("change", async (e) => {
        await loadPreset(e.target.value, false);
        await saveStatePatch({ activePreset: e.target.value });
        rerender();
      });
      root.querySelector("#tvFavHead")?.addEventListener("click", () => { S.favCollapsed = !S.favCollapsed; rerender(); });
      root.querySelector("#tvPresetSave")?.addEventListener("click", async () => {
        if (!S.presetDoc || !S.presetName) return;
        S.presetDoc.openai_max_context = Number(root.querySelector("#tvMaxCtx")?.value || 32768);
        S.presetDoc.openai_max_tokens = Number(root.querySelector("#tvMaxTok")?.value || 2048);
        S.presetDoc.temperature = Number(root.querySelector("#tvTemp")?.value ?? 1);
        S.presetDoc.top_p = Number(root.querySelector("#tvTopP")?.value ?? 1);
        S.presetDoc.frequency_penalty = Number(root.querySelector("#tvFreqP")?.value ?? 0);
        await api(`/api/tavern/preset/${encodeURIComponent(S.presetName)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(S.presetDoc),
        });
        showToast("预设已保存", "ok");
      });
      root.querySelector("#tvPresetBackup")?.addEventListener("click", async () => {
        const note = prompt("创建预设备份快照（填备注将永久受保护，留空为普通备份）：", "") ?? "";
        await api("/api/tavern/preset-backups", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ presetName: S.presetName, data: S.presetDoc, note }),
        });
        showToast("已创建预设快照备份（可在星轨控台恢复）", "ok");
      });
      root.querySelector("#tvPresetNew")?.addEventListener("click", async () => {
        const name = prompt("新建预设名称：");
        if (!name?.trim()) return;
        const fresh = { temperature: 1, top_p: 1, openai_max_context: 32768, openai_max_tokens: 2048, prompts: [], prompt_order: [{ character_id: 100001, order: [{ identifier: "chatHistory", enabled: true }] }] };
        await api(`/api/tavern/preset/${encodeURIComponent(name.trim())}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fresh) });
        await refreshBootstrapLists();
        await loadPreset(name.trim(), true);
        showToast("已新建预设", "ok");
      });
      root.querySelector("#tvPresetDel")?.addEventListener("click", async () => {
        if (!S.presetName || !confirm(`确定删除预设「${S.presetName}」？`)) return;
        await api(`/api/tavern/preset/${encodeURIComponent(S.presetName)}`, { method: "DELETE" });
        await refreshBootstrapLists();
        await loadPreset(S.presets[0] || "", true);
        showToast("预设已删除", "ok");
      });
      root.querySelector("#tvPresetExport")?.addEventListener("click", () => {
        const blob = new Blob([JSON.stringify(S.presetDoc || {}, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${S.presetName || "preset"}.json`;
        a.click();
      });
      root.querySelector("#tvPresetImport")?.addEventListener("click", () => root.querySelector("#tvPresetFileIn")?.click());
      root.querySelector("#tvPresetFileIn")?.addEventListener("change", async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const obj = JSON.parse(await f.text());
        const name = f.name.replace(/\.json$/i, "");
        await api(`/api/tavern/preset/${encodeURIComponent(name)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(obj) });
        await refreshBootstrapLists();
        await loadPreset(name, true);
        showToast(`已导入预设：${name}`, "ok");
      });
      root.querySelector("#tvPmAdd")?.addEventListener("click", () => {
        if (!S.presetDoc) return;
        const id = `custom_${Date.now().toString(36)}`;
        S.presetDoc.prompts = S.presetDoc.prompts || [];
        S.presetDoc.prompts.push({ identifier: id, name: "新提示词条目", role: "system", content: "" });
        const b = (S.presetDoc.prompt_order || []).find((o) => o.character_id === 100001) || S.presetDoc.prompt_order?.[0];
        if (b?.order) b.order.push({ identifier: id, enabled: true });
        S.expandedPromptId = id;
        rerender();
      });
      root.querySelectorAll("[data-pm-toggle]").forEach((b) => {
        b.onclick = () => {
          const bucket = (S.presetDoc?.prompt_order || []).find((o) => o.character_id === 100001) || S.presetDoc?.prompt_order?.[0];
          const item = bucket?.order?.find((x) => x.identifier === b.dataset.pmToggle);
          if (item) { item.enabled = item.enabled === false; rerender(); }
        };
      });
      root.querySelectorAll("[data-pm-fav]").forEach((b) => {
        b.onclick = async () => {
          const id = b.dataset.pmFav;
          const map = { ...(S.state?.presetFavorites || {}) };
          const set = new Set(map[S.presetName] || []);
          if (set.has(id)) set.delete(id); else set.add(id);
          map[S.presetName] = Array.from(set);
          await saveStatePatch({ presetFavorites: map });
          rerender();
        };
      });
      root.querySelectorAll("[data-pm-expand]").forEach((b) => {
        b.onclick = () => { S.expandedPromptId = S.expandedPromptId === b.dataset.pmExpand ? "" : b.dataset.pmExpand; rerender(); };
      });
      root.querySelectorAll("[data-pm-move]").forEach((b) => {
        b.onclick = () => {
          const [idxStr, dirStr] = b.dataset.pmMove.split(":");
          const idx = Number(idxStr), to = idx + Number(dirStr);
          const bucket = (S.presetDoc?.prompt_order || []).find((o) => o.character_id === 100001) || S.presetDoc?.prompt_order?.[0];
          if (!bucket?.order || to < 0 || to >= bucket.order.length) return;
          const [it] = bucket.order.splice(idx, 1);
          bucket.order.splice(to, 0, it);
          rerender();
        };
      });
      root.querySelectorAll("[data-pm-f]").forEach((el) => {
        const handler = () => {
          const [field, id] = el.dataset.pmF.split(":");
          const def = (S.presetDoc?.prompts || []).find((p) => p.identifier === id);
          if (def) def[field] = el.value;
        };
        el.oninput = handler; el.onchange = handler;
      });
    }

    /* ---- Characters & World Info Events ---- */
    if (viewId === "tavern_chars") {
      root.querySelector("#tvCharSearch")?.addEventListener("input", (e) => { S.charSearch = e.target.value; rerender(); });
      root.querySelectorAll("[data-char-pick]").forEach((row) => {
        row.onclick = () => selectCharacter(row.dataset.charPick, true);
      });
      root.querySelectorAll("[data-char-tab]").forEach((b) => {
        b.onclick = () => { S.charTab = b.dataset.charTab; rerender(); };
      });
      root.querySelector("#tvCharGoChat")?.addEventListener("click", () => window.__RELAY_BRIDGE__?.navigate?.("tavern_chat"));

      // Import PNG/JSON character card (with embedded worldbook, regex & helper scripts!)
      root.querySelector("#tvCharImportBtn")?.addEventListener("click", () => root.querySelector("#tvCharFileIn")?.click());
      root.querySelector("#tvCharFileIn")?.addEventListener("change", async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const dataBase64 = await readFileAsBase64(f);
          const res = await api("/api/tavern/character-import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fileName: f.name, dataBase64, format: f.name.toLowerCase().endsWith(".json") ? "json" : "png" }),
          });
          await refreshBootstrapLists();
          await selectCharacter(res.card.file, true);
          const r = res.report;
          showToast(`已导入「${r.name}」：内嵌世界书 ${r.embeddedBookCount} 条 · 局部正则 ${r.regexCount} 条 · 助手脚本 ${r.helperScriptCount} 项`, "ok");
        } catch (err) {
          showToast("导入角色卡失败：" + err.message, "err");
        }
      });

      root.querySelector("#tvCharNewBtn")?.addEventListener("click", async () => {
        const name = prompt("新建角色名称：");
        if (!name?.trim()) return;
        const res = await api("/api/tavern/character-create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim() }),
        });
        await refreshBootstrapLists();
        await selectCharacter(res.card.file, true);
        showToast(`已新建角色「${res.card.name}」`, "ok");
      });

      root.querySelector("#tvCharClone")?.addEventListener("click", async () => {
        if (!S.charFile) return;
        const res = await api("/api/tavern/character-clone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file: S.charFile }),
        });
        await refreshBootstrapLists();
        await selectCharacter(res.file, true);
        showToast("已克隆角色卡", "ok");
      });

      root.querySelector("#tvCharExpPng")?.addEventListener("click", () => {
        if (S.charFile) window.open(`/api/tavern/character-export/${encodeURIComponent(S.charFile)}`, "_blank");
      });
      root.querySelector("#tvCharExpJson")?.addEventListener("click", () => {
        if (S.charFile) window.open(`/api/tavern/character-export/${encodeURIComponent(S.charFile)}?format=json`, "_blank");
      });

      root.querySelector("#tvCharDel")?.addEventListener("click", async () => {
        if (!S.charFile || !S.charDoc) return;
        if (!confirm(`确定删除角色卡「${S.charDoc.name}」？`)) return;
        const delChats = confirm("是否同时删除该角色的历史聊天记录？（取消 = 保留聊天记录）");
        await api(`/api/tavern/character/${encodeURIComponent(S.charFile)}?deleteChats=${delChats ? "1" : "0"}`, { method: "DELETE" });
        await refreshBootstrapLists();
        if (S.characters[0]) await selectCharacter(S.characters[0].file, true);
        else { S.charFile = ""; S.charDoc = null; rerender(); }
        showToast("角色卡已删除", "ok");
      });

      root.querySelectorAll("[data-ch-f]").forEach((el) => {
        el.oninput = () => {
          if (!S.charDoc) return;
          const k = el.dataset.chF;
          if (k === "tags") S.charDoc.tags = el.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
          else S.charDoc[k] = el.value;
        };
      });

      root.querySelector("#tvCharSave")?.addEventListener("click", async () => {
        if (!S.charFile || !S.charDoc) return;
        await api(`/api/tavern/character/${encodeURIComponent(S.charFile)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(S.charDoc),
        });
        await refreshBootstrapLists();
        showToast("角色卡已保存到 PNG 元数据", "ok");
        rerender();
      });

      // World Info binding & editing
      root.querySelector("#tvBindWorld")?.addEventListener("change", async (e) => {
        if (!S.charDoc) return;
        S.charDoc.world = e.target.value;
        await api(`/api/tavern/character/${encodeURIComponent(S.charFile)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ world: S.charDoc.world }),
        });
        S.worldSource = "linked";
        await loadWorld(S.charDoc.world, true);
        showToast(S.charDoc.world ? `已绑定世界书：${S.charDoc.world}` : "已解除外链世界书绑定", "ok");
      });

      root.querySelectorAll("[data-extra-world]").forEach((chk) => {
        chk.onchange = async () => {
          if (!S.charDoc) return;
          const set = new Set(S.charDoc.extra_worlds || []);
          if (chk.checked) set.add(chk.dataset.extraWorld); else set.delete(chk.dataset.extraWorld);
          S.charDoc.extra_worlds = Array.from(set);
          await api(`/api/tavern/character/${encodeURIComponent(S.charFile)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ extra_worlds: S.charDoc.extra_worlds }),
          });
          await loadExtraWorlds(S.charDoc.extra_worlds);
          rerender();
        };
      });

      root.querySelector("#tvWorldNew")?.addEventListener("click", async () => {
        const name = prompt("新建世界书名称：");
        if (!name?.trim()) return;
        await api("/api/tavern/world-create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim() }) });
        await refreshBootstrapLists();
        if (S.charDoc) {
          S.charDoc.world = name.trim();
          await api(`/api/tavern/character/${encodeURIComponent(S.charFile)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ world: S.charDoc.world }) });
          await loadWorld(S.charDoc.world, true);
        }
        showToast(`已新建并绑定世界书：${name.trim()}`, "ok");
      });

      root.querySelector("#tvWorldImport")?.addEventListener("click", () => root.querySelector("#tvWorldFileIn")?.click());
      root.querySelector("#tvWorldFileIn")?.addEventListener("change", async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const data = JSON.parse(await f.text());
        const res = await api("/api/tavern/world-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.name, data }) });
        await refreshBootstrapLists();
        if (S.charDoc) {
          S.charDoc.world = res.name;
          await loadWorld(res.name, true);
        }
        showToast(`已导入世界书：${res.name}`, "ok");
      });

      root.querySelector("#tvWorldDel")?.addEventListener("click", async () => {
        if (!S.charDoc?.world || !confirm(`确定删除世界书「${S.charDoc.world}」？`)) return;
        await api(`/api/tavern/world/${encodeURIComponent(S.charDoc.world)}`, { method: "DELETE" });
        S.charDoc.world = "";
        S.worldDoc = null;
        await refreshBootstrapLists();
        rerender();
      });

      root.querySelector("#tvWiSource")?.addEventListener("change", (e) => { S.worldSource = e.target.value; rerender(); });
      root.querySelector("#tvWiSearch")?.addEventListener("input", (e) => { S.worldSearch = e.target.value; rerender(); });

      const getMutableWiList = () => {
        if (S.worldSource === "embedded") {
          if (!S.charDoc.character_book) S.charDoc.character_book = { name: S.charDoc.name, entries: [] };
          if (!Array.isArray(S.charDoc.character_book.entries)) S.charDoc.character_book.entries = Object.values(S.charDoc.character_book.entries || {});
          return S.charDoc.character_book.entries;
        }
        if (!S.worldDoc) S.worldDoc = { entries: {} };
        if (Array.isArray(S.worldDoc.entries)) return S.worldDoc.entries;
        return Object.values(S.worldDoc.entries || {});
      };

      root.querySelector("#tvWiAdd")?.addEventListener("click", () => {
        const uid = Date.now();
        const entry = { uid, comment: "新世界书条目", key: [], content: "", constant: false, disable: false, position: 0, depth: 4, order: 100 };
        if (S.worldSource === "embedded") {
          getMutableWiList().push(entry);
        } else {
          if (!S.worldDoc) S.worldDoc = { entries: {} };
          if (Array.isArray(S.worldDoc.entries)) S.worldDoc.entries.push(entry);
          else S.worldDoc.entries[String(uid)] = entry;
        }
        S.expandedWiUid = String(uid);
        rerender();
      });

      root.querySelector("#tvWiReplace")?.addEventListener("click", () => {
        const find = prompt("批量查找文本：");
        if (!find) return;
        const rep = prompt("替换为：", "") ?? "";
        let cnt = 0;
        for (const e of getMutableWiList()) {
          if (typeof e.content === "string" && e.content.includes(find)) {
            e.content = e.content.split(find).join(rep);
            cnt++;
          }
        }
        showToast(`已在 ${cnt} 条世界书条目中完成替换（请点击保存世界书）`, "ok");
        rerender();
      });

      root.querySelectorAll("[data-wi-exp]").forEach((b) => {
        b.onclick = () => { S.expandedWiUid = S.expandedWiUid === b.dataset.wiExp ? null : b.dataset.wiExp; rerender(); };
      });
      root.querySelectorAll("[data-wi-const]").forEach((b) => {
        b.onclick = () => {
          const e = getMutableWiList().find((x, i) => String(x.uid ?? i) === b.dataset.wiConst);
          if (e) { e.constant = !e.constant; rerender(); }
        };
      });
      root.querySelectorAll("[data-wi-toggle]").forEach((b) => {
        b.onclick = () => {
          const e = getMutableWiList().find((x, i) => String(x.uid ?? i) === b.dataset.wiToggle);
          if (e) { e.disable = !e.disable; rerender(); }
        };
      });
      root.querySelectorAll("[data-wi-del]").forEach((b) => {
        b.onclick = () => {
          const id = b.dataset.wiDel;
          if (S.worldSource === "embedded") {
            S.charDoc.character_book.entries = getMutableWiList().filter((x, i) => String(x.uid ?? i) !== id);
          } else if (Array.isArray(S.worldDoc?.entries)) {
            S.worldDoc.entries = S.worldDoc.entries.filter((x, i) => String(x.uid ?? i) !== id);
          } else if (S.worldDoc?.entries) {
            for (const [k, v] of Object.entries(S.worldDoc.entries)) {
              if (String(v.uid ?? k) === id) delete S.worldDoc.entries[k];
            }
          }
          rerender();
        };
      });
      root.querySelectorAll("[data-wi-f]").forEach((el) => {
        const handler = () => {
          const [f, id] = el.dataset.wiF.split(":");
          const e = getMutableWiList().find((x, i) => String(x.uid ?? i) === id);
          if (!e) return;
          if (f === "key") e.key = el.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
          else if (f === "position" || f === "depth" || f === "order") e[f] = Number(el.value);
          else e[f] = el.value;
        };
        el.oninput = handler; el.onchange = handler;
      });

      root.querySelector("#tvWiSave")?.addEventListener("click", async () => {
        if (S.worldSource === "embedded") {
          await api(`/api/tavern/character/${encodeURIComponent(S.charFile)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ character_book: S.charDoc.character_book }),
          });
          showToast("角色内嵌世界书已保存", "ok");
        } else if (S.charDoc?.world) {
          await api(`/api/tavern/world/${encodeURIComponent(S.charDoc.world)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(S.worldDoc || { entries: {} }),
          });
          showToast(`外链世界书「${S.charDoc.world}」已保存`, "ok");
        }
      });

      // Character-local regex scripts
      root.querySelector("#tvCharAddRegex")?.addEventListener("click", async () => {
        const scriptName = prompt("新建角色局部正则名称：");
        if (!scriptName) return;
        const findRegex = prompt("匹配正则：", "") ?? "";
        const replaceString = prompt("替换为：", "") ?? "";
        S.charDoc.regex_scripts = [...(S.charDoc.regex_scripts || []), { scriptName, findRegex, replaceString, disabled: false, placement: [2] }];
        await api(`/api/tavern/character/${encodeURIComponent(S.charFile)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ regex_scripts: S.charDoc.regex_scripts }),
        });
        rerender();
      });
      root.querySelectorAll("[data-ch-rtog]").forEach((c) => {
        c.onchange = async () => {
          S.charDoc.regex_scripts[Number(c.dataset.chRtog)].disabled = !c.checked;
          await api(`/api/tavern/character/${encodeURIComponent(S.charFile)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ regex_scripts: S.charDoc.regex_scripts }),
          });
        };
      });
      root.querySelectorAll("[data-ch-rdel]").forEach((b) => {
        b.onclick = async () => {
          S.charDoc.regex_scripts.splice(Number(b.dataset.chRdel), 1);
          await api(`/api/tavern/character/${encodeURIComponent(S.charFile)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ regex_scripts: S.charDoc.regex_scripts }),
          });
          rerender();
        };
      });
    }

    /* ---- Chat Events ---- */
    if (viewId === "tavern_chat") {
      window.TavernPlugins?.bindFloorManagerEvents?.(root, S);
      // Custom Persona Visual Character Dropdown
      root.querySelector("#tvCharDropBtn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        S.charDropOpen = !S.charDropOpen;
        rerender();
        if (S.charDropOpen) root.querySelector("#tvCharDropSearch")?.focus();
      });
      root.querySelector("#tvCharDropClose")?.addEventListener("click", () => { S.charDropOpen = false; rerender(); });
      root.querySelector("#tvCharDropBackdrop")?.addEventListener("click", (e) => {
        if (e.target.id === "tvCharDropBackdrop") { S.charDropOpen = false; rerender(); }
      });
      root.querySelector("#tvCharDropSearch")?.addEventListener("input", (e) => {
        S.charDropSearch = e.target.value;
        rerender();
        const inp = document.getElementById("tvCharDropSearch");
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      });
      root.querySelectorAll("[data-drop-char]").forEach((row) => {
        row.onclick = async () => {
          S.charDropOpen = false;
          S.charDropSearch = "";
          await selectCharacter(row.dataset.dropChar, true);
        };
      });
      root.querySelector("#tvToggleQr")?.addEventListener("click", () => { S.qrPopOpen = !S.qrPopOpen; rerender(); });
      root.querySelector("#tvToggleStatusHud")?.addEventListener("click", () => { S.statusHudOpen = !S.statusHudOpen; rerender(); });
      root.querySelector("#tvStatusAutoSync")?.addEventListener("change", async (e) => {
        await saveStatePatch({ statusHud: { autoSync: e.target.checked } });
        showToast(e.target.checked ? "已开启回复后自动同步角色状态栏" : "已关闭自动同步", "ok");
      });
      root.querySelector("#tvShQuickEdit")?.addEventListener("click", () => { S.statusQuickEdit = !S.statusQuickEdit; rerender(); });
      root.querySelector("#tvShSaveQuick")?.addEventListener("click", async () => {
        const next = {
          ...(S.statusDoc || {}),
          time: root.querySelector("#tvSeTime")?.value ?? "",
          location: root.querySelector("#tvSeLoc")?.value ?? "",
          action: root.querySelector("#tvSeAct")?.value ?? "",
          expression: root.querySelector("#tvSeExp")?.value ?? "",
          tone: root.querySelector("#tvSeTone")?.value ?? "",
          mood: root.querySelector("#tvSeMood")?.value ?? "",
          top: root.querySelector("#tvSeTop")?.value ?? "",
          bottom: root.querySelector("#tvSeBot")?.value ?? "",
          underwear: root.querySelector("#tvSeUnd")?.value ?? "",
          socks: root.querySelector("#tvSeSock")?.value ?? "",
          shoes: root.querySelector("#tvSeShoe")?.value ?? "",
          accessories: root.querySelector("#tvSeAcc")?.value ?? "",
          affection: Math.max(-100, Math.min(100, Number(root.querySelector("#tvSeAff")?.value ?? -90))),
          yandere: Math.max(0, Math.min(100, Number(root.querySelector("#tvSeYan")?.value ?? 88))),
          obedience: Math.max(0, Math.min(100, Number(root.querySelector("#tvSeObe")?.value ?? 70))),
          monologue: root.querySelector("#tvSeMono")?.value ?? "",
        };
        await saveStatusDoc(next);
        S.statusQuickEdit = false;
        showToast("已保存 16 项角色状态", "ok");
        rerender();
      });
      root.querySelector("#tvStAddOpenBtn")?.addEventListener("click", () => { S.statusAddOpen = !S.statusAddOpen; rerender(); });
      root.querySelector("#tvCfCancel")?.addEventListener("click", () => { S.statusAddOpen = false; rerender(); });
      root.querySelector("#tvCfSave")?.addEventListener("click", async () => {
        const k = root.querySelector("#tvCfKey")?.value?.trim();
        const v = root.querySelector("#tvCfVal")?.value?.trim() ?? "";
        const type = root.querySelector("#tvCfType")?.value === "meter" ? "meter" : "text";
        if (!k) return;
        const next = { ...(S.statusDoc || {}), customFields: [...(S.statusDoc?.customFields || [])] };
        next.customFields.push({ id: `cf_${Date.now().toString(36)}`, key: k, value: v, type });
        await saveStatusDoc(next);
        S.statusAddOpen = false;
        showToast(`已新增自定义状态栏位：${k}`, "ok");
        rerender();
      });
      root.querySelectorAll("[data-cf-del]").forEach((b) => {
        b.onclick = async () => {
          const next = { ...(S.statusDoc || {}), customFields: (S.statusDoc?.customFields || []).filter((x) => x.id !== b.dataset.cfDel) };
          await saveStatusDoc(next);
          rerender();
        };
      });
      root.querySelectorAll("[data-toggle-raw-status]").forEach((btn) => {
        btn.onclick = () => {
          S.keepStatusInChat = !S.keepStatusInChat;
          rerender();
        };
      });
      root.querySelector("#tvStApiKey")?.addEventListener("change", async (e) => {
        await saveStatePatch({ statusHud: { apiKey: e.target.value } });
        showToast("已保存状态栏专用密钥", "ok");
      });
      root.querySelector("#tvStApiModel")?.addEventListener("change", async (e) => {
        await saveStatePatch({ statusHud: { model: e.target.value } });
        showToast(e.target.value ? `状态栏模型已保存：${e.target.value}` : "状态栏模型已设为跟随聊天模型", "ok");
      });
      root.querySelector("#tvStResetSchema")?.addEventListener("click", async () => {
        if (!confirm("确定恢复默认 16 项状态栏模板？（当前生成的专属区块将被清空）")) return;
        await saveStatusDoc({ ...(S.statusDoc || {}), sections: [], subtitle: "" });
        showToast("已恢复默认 16 项状态栏模板", "ok");
        rerender();
      });
      root.querySelector("#tvShSaveDynQuick")?.addEventListener("click", async () => {
        const cur = S.statusDoc || {};
        const secs = (cur.sections || []).map((s) => ({ ...s, fields: (s.fields || []).map((f) => ({ ...f })) }));
        root.querySelectorAll("[data-dyn-s][data-dyn-f]").forEach((el) => {
          const si = Number(el.dataset.dynS), fi = Number(el.dataset.dynF);
          const sec = secs[si];
          const fld = sec?.fields?.[fi];
          if (!fld) return;
          if (sec.layout === "meters") {
            const min = Number(fld.min ?? 0), max = Number(fld.max ?? 100);
            const num = Number(el.value);
            if (Number.isFinite(num)) fld.value = Math.max(min, Math.min(max, Math.round(num)));
          } else {
            fld.value = el.value;
          }
        });
        await saveStatusDoc({ ...cur, sections: secs });
        S.statusQuickEdit = false;
        showToast("专属状态栏已手动保存", "ok");
        rerender();
      });
      root.querySelector("#tvStGenInput")?.addEventListener("input", (e) => { S.statusPatchInput = e.target.value; });
      root.querySelector("#tvStGenInput")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && S.statusPatchInput.trim()) { e.preventDefault(); runStatusApiUpdate("patch", S.statusPatchInput.trim(), false); }
      });
      root.querySelector("#tvStGenerateBtn")?.addEventListener("click", () => {
        const pref = (root.querySelector("#tvStGenInput")?.value || S.statusPatchInput || "").trim();
        runStatusApiUpdate("generate", pref, false);
      });
      root.querySelector("#tvStRunPatch")?.addEventListener("click", () => {
        const txt = (root.querySelector("#tvStGenInput")?.value || S.statusPatchInput || "").trim();
        if (!txt) { showToast("请先在上方输入框输入局部修改指令", "err"); return; }
        runStatusApiUpdate("patch", txt, false);
      });
      root.querySelector("#tvStSyncFromChat")?.addEventListener("click", () => runStatusApiUpdate("sync", "", false));

      root.querySelector("#tvChatFileSel")?.addEventListener("change", (e) => loadChatFile(S.charDoc?.name, e.target.value, true));
      root.querySelector("#tvChatModel")?.addEventListener("change", async (e) => {
        await saveStatePatch({ connection: { model: e.target.value } });
        showToast(`对话模型已保存：${e.target.value}`, "ok");
      });
      root.querySelector("#tvChatNew")?.addEventListener("click", () => startNewChatLocal(true));
      root.querySelector("#tvChatDelSession")?.addEventListener("click", async () => {
        if (!S.charDoc?.name || !S.chatFile || !confirm(`确定删除会话文件 ${S.chatFile}？`)) return;
        await api(`/api/tavern/chat/${encodeURIComponent(S.charDoc.name)}/${encodeURIComponent(S.chatFile)}`, { method: "DELETE" });
        await loadChatListForChar(S.charDoc.name, true);
        showToast("会话已删除", "ok");
      });
      root.querySelector("#tvOpenFm")?.addEventListener("click", () => window.TavernPlugins?.openFloorManagerModal?.());
      root.querySelector("#tvChatExtractMem")?.addEventListener("click", () => window.TavernMemory?.runAutoExtract?.(S));
      root.querySelector("#tvChatPaintLast")?.addEventListener("click", () => {
        const lastAiIdx = [...S.chatMessages].reverse().findIndex((m) => !m.is_user);
        if (lastAiIdx < 0) { showToast("暂无角色回复楼层", "err"); return; }
        window.TavernPlugins?.autoIllustrateFloor?.(S.chatMessages.length - 1 - lastAiIdx, S);
      });
      root.querySelector("#tvOpenPromptPreview")?.addEventListener("click", () => { S.promptPreviewOpen = true; rerender(); });
      root.querySelector("#tvPpClose")?.addEventListener("click", () => { S.promptPreviewOpen = false; rerender(); });
      root.querySelector("#tvPpMask")?.addEventListener("click", (e) => { if (e.target.id === "tvPpMask") { S.promptPreviewOpen = false; rerender(); } });

      root.querySelector("#tvChatSend")?.addEventListener("click", () => sendOrRegen(false, 0));
      root.querySelector("#tvChatStop")?.addEventListener("click", () => { S.chatAbort?.abort(); });
      root.querySelector("#tvRegenLast")?.addEventListener("click", () => sendOrRegen(true, 0));
      root.querySelector("#tvChatInput")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendOrRegen(false, 0); }
      });
      root.querySelectorAll("[data-tv-qr]").forEach((b) => {
        b.onclick = () => { const inp = root.querySelector("#tvChatInput"); if (inp) inp.value = b.dataset.tvQr; sendOrRegen(false, 0); };
      });
      root.querySelectorAll("[data-msg-swipe]").forEach((b) => {
        b.onclick = async () => {
          const [idxStr, dirStr] = b.dataset.msgSwipe.split(":");
          const m = S.chatMessages[Number(idxStr)];
          if (!m?.swipes?.length) return;
          m.swipe_id = (Number(m.swipe_id || 0) + Number(dirStr) + m.swipes.length) % m.swipes.length;
          m.mes = m.swipes[m.swipe_id];
          await saveCurrentChat();
          await syncStatusFromMessages(true);
          rerender();
        };
      });
      root.querySelector("#tvChatInput")?.addEventListener("input", (e) => {
        const cnt = root.querySelector("#tvInputCharCount");
        if (cnt) cnt.textContent = `${e.target.value.length} 字`;
      });
      root.querySelector("#tvChatContinue")?.addEventListener("click", async () => {
        if (S.chatBusy || !S.chatMessages.length) return;
        const last = S.chatMessages[S.chatMessages.length - 1];
        const model = getActiveModel();
        if (!model) { showToast("请先选择模型", "err"); return; }
        S.chatBusy = true; rerender();
        try {
          const ps = computePromptStats();
          const msgs = [...(ps?.messages || []), { role: "user", content: "请自然紧接上一句继续往下写，不要重复已写过的内容。" }];
          const conn = getActiveConnection();
          const r = await fetch("/api/tavern/chat/completions", { method: "POST", headers: getApiHeaders(), body: JSON.stringify({ url: conn.url || "http://127.0.0.1:8787/v1", apiKey: conn.apiKey || "", provider: conn.provider, protocol: conn.protocol, customHeaders: conn.customHeaders, payload: { model, messages: msgs, stream: false } }) });
          if (!r.ok) throw new Error(await parseResponseError(r));
          const j = await r.json();
          const add = (j.choices?.[0]?.message?.content || "").trim();
          if (add) {
            last.mes = (last.mes || "") + "\n" + add;
            if (Array.isArray(last.swipes)) last.swipes[last.swipe_id || 0] = last.mes;
            await saveCurrentChat();
            await syncStatusFromMessages(true);
          }
        } catch (e) { showToast("续写失败：" + e.message, "err"); }
        finally { S.chatBusy = false; rerender(); }
      });
      root.querySelector("#tvChatImpersonate")?.addEventListener("click", async () => {
        if (S.chatBusy) return;
        const model = getActiveModel();
        if (!model) { showToast("请先选择模型", "err"); return; }
        S.chatBusy = true; rerender();
        try {
          const ps = computePromptStats();
          const pName = getActivePersona().name;
          const msgs = [...(ps?.messages || []), { role: "user", content: `请以「${pName}」的口吻替我起草下一句回复（直接输出回复文本，不要解释）。` }];
          const conn = getActiveConnection();
          const r = await fetch("/api/tavern/chat/completions", { method: "POST", headers: getApiHeaders(), body: JSON.stringify({ url: conn.url || "http://127.0.0.1:8787/v1", apiKey: conn.apiKey || "", provider: conn.provider, protocol: conn.protocol, customHeaders: conn.customHeaders, payload: { model, messages: msgs, stream: false } }) });
          if (!r.ok) throw new Error(await parseResponseError(r));
          const j = await r.json();
          const draft = (j.choices?.[0]?.message?.content || "").trim();
          S.chatBusy = false; rerender();
          const inp = document.getElementById("tvChatInput");
          if (inp && draft) { inp.value = draft; inp.focus(); }
        } catch (e) { S.chatBusy = false; showToast("帮我回失败：" + e.message, "err"); rerender(); }
      });
      root.querySelectorAll("[data-msg-sum]").forEach((b) => {
        b.onclick = () => window.TavernMemory?.summarizeSingleFloor?.(S, Number(b.dataset.msgSum));
      });
      root.querySelectorAll("[data-msg-hide]").forEach((b) => {
        b.onclick = async () => {
          const idx = Number(b.dataset.msgHide);
          if (S.chatMessages[idx]) {
            S.chatMessages[idx].is_hidden = true;
            await saveCurrentChat();
            showToast(`已隐藏第 #${idx + 1} 楼（可在「🗂 楼层」取消隐藏）`, "ok");
            rerender();
          }
        };
      });
      root.querySelectorAll("[data-msg-paint]").forEach((b) => {
        b.onclick = () => window.TavernPlugins?.autoIllustrateFloor?.(Number(b.dataset.msgPaint), S);
      });
      root.querySelectorAll("[data-msg-edit]").forEach((b) => {
        b.onclick = () => {
          const idx = Number(b.dataset.msgEdit);
          const m = S.chatMessages[idx];
          if (!m) return;
          if (S.editingMsgIdx === idx) { S.editingMsgIdx = -1; S.editingText = ""; }
          else { S.editingMsgIdx = idx; S.editingText = m.mes || ""; }
          rerender();
          const ta = document.getElementById("tvInlineEditArea");
          if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
        };
      });
      // Inline Editor Save / Cancel / AI Rewrite (Zero window.prompt!)
      const editArea = root.querySelector("#tvInlineEditArea");
      if (editArea) {
        const doSaveEdit = async () => {
          const m = S.chatMessages[S.editingMsgIdx];
          if (m) {
            m.mes = editArea.value;
            if (Array.isArray(m.swipes)) m.swipes[m.swipe_id || 0] = m.mes;
            await saveCurrentChat();
            await syncStatusFromMessages(true);
            showToast(`已保存第 #${S.editingMsgIdx + 1} 楼修改`, "ok");
          }
          S.editingMsgIdx = -1; S.editingText = "";
          rerender();
        };
        editArea.addEventListener("input", () => {
          S.editingText = editArea.value;
          const stEl = root.querySelector("#tvEditCharStat");
          if (stEl) stEl.textContent = `${editArea.value.length} 字`;
        });
        editArea.addEventListener("keydown", (e) => {
          if (e.key === "Escape") { S.editingMsgIdx = -1; S.editingText = ""; rerender(); }
          else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doSaveEdit(); }
        });
        root.querySelector("#tvInlineSave")?.addEventListener("click", doSaveEdit);
        root.querySelector("#tvInlineCancel")?.addEventListener("click", () => { S.editingMsgIdx = -1; S.editingText = ""; rerender(); });
        root.querySelector("#tvAiRewriteBtn")?.addEventListener("click", async () => {
          const note = root.querySelector("#tvAiRewriteNote")?.value?.trim() || "润色文笔，保持原意不变";
          const model = getActiveModel();
          if (!model) { showToast("请先选择模型", "err"); return; }
          S.aiRewriteBusy = true; rerender();
          try {
            const conn = getActiveConnection();
            const r = await fetch("/api/tavern/chat/completions", {
              method: "POST",
              headers: getApiHeaders(),
              body: JSON.stringify({
                url: conn.url || "http://127.0.0.1:8787/v1",
                apiKey: conn.apiKey || "",
                provider: conn.provider,
                protocol: conn.protocol,
                customHeaders: conn.customHeaders,
                payload: {
                  model,
                  stream: false,
                  messages: [
                    { role: "system", content: "请根据用户改写要求修改下面这段剧情文本，只输出改写后的正文，不要任何额外解释。" },
                    { role: "user", content: `【改写要求】：${note}\n\n【原文】：\n${S.editingText}` },
                  ],
                },
              }),
            });
            if (!r.ok) throw new Error(await parseResponseError(r));
            const j = await r.json();
            const out = (j.choices?.[0]?.message?.content || "").trim();
            if (out) S.editingText = out;
            showToast("AI 已完成改写，请确认后点击保存", "ok");
          } catch (e) { showToast("AI 改写失败：" + e.message, "err"); }
          finally { S.aiRewriteBusy = false; rerender(); }
        });
      }
      root.querySelectorAll("[data-msg-del]").forEach((b) => {
        b.onclick = async () => {
          S.chatMessages.splice(Number(b.dataset.msgDel), 1);
          if (S.editingMsgIdx >= 0) S.editingMsgIdx = -1;
          await saveCurrentChat();
          rerender();
        };
      });
      // Double/Triple click floor edit (inline, no prompt!)
      const tb = S.state?.toolbox || {};
      if (tb.doubleClickEdit || tb.tripleClickEdit) {
        const clicksNeed = tb.tripleClickEdit ? 3 : 2;
        root.querySelectorAll("[data-msg-body]").forEach((el) => {
          el.addEventListener("click", (e) => {
            if (e.detail !== clicksNeed) return;
            const idx = Number(el.dataset.msgBody);
            const m = S.chatMessages[idx];
            if (!m) return;
            S.editingMsgIdx = idx;
            S.editingText = m.mes || "";
            rerender();
          });
        });
      }
      const log = root.querySelector("#tvChatLog");
      if (log && S.editingMsgIdx < 0) log.scrollTop = log.scrollHeight;
    }

    /* ---- Settings Events ---- */
    if (viewId === "tavern_settings") {
      if (!S.keysLoaded) {
        S.keysLoaded = true;
        api("/api/keys").then((r) => {
          S.localKeys = [
            ...(r.virtual || []).map((k) => ({ label: `虚拟密钥 · ${k.name || k.id}`, key: k.key })),
            ...(r.master || []).map((k) => ({ label: `主密钥 · ${String(k).slice(0, 10)}…`, key: k })),
          ];
          rerender();
        }).catch(() => {});
      }
      root.querySelectorAll("[data-tv-settab]").forEach((b) => {
        b.onclick = () => { S.settingsTab = b.dataset.tvSettab; rerender(); };
      });
      root.querySelectorAll("[data-tv-apitab]").forEach((b) => {
        b.onclick = () => { S.apiSubTab = b.dataset.tvApitab; rerender(); };
      });

      const collectCustomConnFromDom = () => {
        const prov = root.querySelector("#tvCustProvider")?.value || S.custDraft?.customProvider || S.state?.connection?.customProvider || "deepseek";
        const pm = getProviderMeta(prov);
        const proto = prov === "custom_relay" ? (root.querySelector("#tvCustProtocol")?.value || "openai") : pm.protocol;
        const customRoles = {};
        TAVERN_CUSTOM_ROLES.forEach((rm) => {
          customRoles[rm.key] = {
            model: (root.querySelector(`[data-tv-cmod="${rm.key}"]`)?.value || "").trim(),
            url: (root.querySelector(`[data-tv-curl="${rm.key}"]`)?.value || "").trim(),
            key: (root.querySelector(`[data-tv-ckey="${rm.key}"]`)?.value || "").trim(),
          };
        });
        return {
          customProvider: prov,
          customProtocol: proto,
          customBaseUrl: (root.querySelector("#tvCustUrl")?.value || "").trim(),
          customApiKey: (root.querySelector("#tvCustKey")?.value || "").trim(),
          customModel: customRoles.main?.model || "",
          customHeaders: (root.querySelector("#tvCustHeaders")?.value || "").trim(),
          customRoles,
          stream: root.querySelector("#tvSetStream") ? !!root.querySelector("#tvSetStream").checked : (S.state?.connection?.stream !== false),
        };
      };

      root.querySelector("#tvActivateApiMode")?.addEventListener("click", async (e) => {
        const target = e.currentTarget.dataset.tvTargetmode;
        if (target === "custom") {
          const domC = root.querySelector("#tvCustUrl") ? collectCustomConnFromDom() : (S.state?.connection || {});
          const hasUrl = Boolean(domC.customBaseUrl || domC.customRoles?.main?.url);
          if (!hasUrl) { showToast("请先填写自定义 Base URL 并保存，再启用自定义 API", "err"); return; }
          await saveStatePatch({ connection: { ...domC, apiMode: "custom" } });
          S.custDraft = null;
          showToast("已切换并启用自定义外部 API", "ok");
        } else {
          await saveStatePatch({ connection: { apiMode: "relay" } });
          showToast("已切换并启用本机中转站 API", "ok");
        }
        S.apiSubTab = target;
        rerender();
      });

      // Relay Matrix auto-save handlers
      root.querySelector("#tvSetModel")?.addEventListener("change", async (e) => {
        await saveStatePatch({ connection: { model: e.target.value } });
        showToast(e.target.value ? `主对话模型已保存：${e.target.value}` : "已设为自动选择模型", "ok");
      });
      root.querySelector("#tvSetPickKey")?.addEventListener("change", async (e) => {
        await saveStatePatch({ connection: { apiKey: e.target.value } });
        showToast("主对话密钥已保存", "ok");
      });
      root.querySelector("#tvSetStream")?.addEventListener("change", async (e) => {
        await saveStatePatch({ connection: { stream: !!e.target.checked } });
      });
      root.querySelector("#tvSetStKey")?.addEventListener("change", async (e) => {
        await saveStatePatch({ statusHud: { apiKey: e.target.value } });
        showToast("状态栏密钥已保存", "ok");
      });
      root.querySelector("#tvSetStModel")?.addEventListener("change", async (e) => {
        await saveStatePatch({ statusHud: { model: e.target.value } });
        showToast("状态栏模型已保存", "ok");
      });
      const saveRelayChr = async (field, val, label) => {
        const curA = S.state?.chronicle?.assignments || {};
        const nextA = { ...curA, [field]: val };
        if (field === "summaryKey" || field === "summaryModel") {
          nextA.summary = (nextA.summaryKey || nextA.summaryModel) ? "__relay__" : "";
        }
        if (field === "resummaryKey" || field === "resummaryModel") {
          nextA.resummary = (nextA.resummaryKey || nextA.resummaryModel) ? "__relay__" : "";
        }
        await saveStatePatch({ chronicle: { assignments: nextA } });
        showToast(`${label}已保存`, "ok");
      };
      root.querySelector("#tvChrSumKey")?.addEventListener("change", (e) => saveRelayChr("summaryKey", e.target.value, "片段归档密钥"));
      root.querySelector("#tvChrSumMod")?.addEventListener("change", (e) => saveRelayChr("summaryModel", e.target.value, "片段归档模型"));
      root.querySelector("#tvChrResumKey")?.addEventListener("change", (e) => saveRelayChr("resummaryKey", e.target.value, "卷宗压缩密钥"));
      root.querySelector("#tvChrResumMod")?.addEventListener("change", (e) => saveRelayChr("resummaryModel", e.target.value, "卷宗压缩模型"));
      root.querySelector("#tvQwKey")?.addEventListener("change", async (e) => {
        await saveStatePatch({ chronicle: { vector: { queryRewrite: { url: "http://127.0.0.1:8787/v1", key: e.target.value } } } });
        showToast("检索词重写密钥已保存", "ok");
      });
      root.querySelector("#tvQwModel")?.addEventListener("change", async (e) => {
        await saveStatePatch({ chronicle: { vector: { queryRewrite: { url: "http://127.0.0.1:8787/v1", model: e.target.value } } } });
        showToast("检索词重写模型已保存", "ok");
      });

      // Relay per-row test buttons
      root.querySelector("#tvTestMainBtn")?.addEventListener("click", async () => {
        const apiKey = root.querySelector("#tvSetPickKey")?.value || "";
        const model = root.querySelector("#tvSetModel")?.value || getAvailableModels()[0] || "";
        S.apiTestState.main = { busy: true, ok: false, msg: "正在测试主对话…" }; rerender();
        try {
          const r = await api("/api/tavern/api/test", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "chat", baseUrl: "http://127.0.0.1:8787/v1", apiKey, model }),
          });
          S.apiTestState.main = r.ok ? { busy: false, ok: true, msg: `✓ 主对话连通 · ${r.latencyMs}ms` } : { busy: false, ok: false, msg: `✕ ${r.error}` };
        } catch (e) { S.apiTestState.main = { busy: false, ok: false, msg: `✕ ${e.message}` }; }
        rerender();
      });
      root.querySelector("#tvTestStBtn")?.addEventListener("click", async () => {
        const apiKey = root.querySelector("#tvSetStKey")?.value || root.querySelector("#tvSetPickKey")?.value || "";
        const model = root.querySelector("#tvSetStModel")?.value || root.querySelector("#tvSetModel")?.value || getAvailableModels()[0] || "";
        S.apiTestState.status = { busy: true, ok: false, msg: "正在测试状态栏模型…" }; rerender();
        try {
          const r = await api("/api/tavern/api/test", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "chat", baseUrl: "http://127.0.0.1:8787/v1", apiKey, model }),
          });
          S.apiTestState.status = r.ok ? { busy: false, ok: true, msg: `✓ 状态栏模型连通 · ${r.latencyMs}ms` } : { busy: false, ok: false, msg: `✕ ${r.error}` };
        } catch (e) { S.apiTestState.status = { busy: false, ok: false, msg: `✕ ${e.message}` }; }
        rerender();
      });
      root.querySelectorAll("[data-tv-rtest]").forEach((btn) => {
        btn.onclick = async () => {
          const rk = btn.dataset.tvRtest;
          const kId = rk === "summary" ? "#tvChrSumKey" : (rk === "resummary" ? "#tvChrResumKey" : "#tvQwKey");
          const mId = rk === "summary" ? "#tvChrSumMod" : (rk === "resummary" ? "#tvChrResumMod" : "#tvQwModel");
          const apiKey = root.querySelector(kId)?.value || root.querySelector("#tvSetPickKey")?.value || "";
          const model = root.querySelector(mId)?.value || root.querySelector("#tvSetModel")?.value || getAvailableModels()[0] || "";
          const sk = `r:${rk}`;
          S.apiTestState[sk] = { busy: true, ok: false, msg: "正在测试…" }; rerender();
          try {
            const r = await api("/api/tavern/api/test", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ kind: "chat", baseUrl: "http://127.0.0.1:8787/v1", apiKey, model }),
            });
            S.apiTestState[sk] = r.ok ? { busy: false, ok: true, msg: `✓ 模型连通 · ${r.latencyMs}ms` } : { busy: false, ok: false, msg: `✕ ${r.error}` };
          } catch (e) { S.apiTestState[sk] = { busy: false, ok: false, msg: `✕ ${e.message}` }; }
          rerender();
        };
      });

      // Custom Provider & Auto-Header handlers
      root.querySelector("#tvCustProvider")?.addEventListener("change", (e) => {
        const prov = e.target.value;
        const pm = getProviderMeta(prov);
        S.custDraft = {
          ...(S.custDraft || {}),
          customProvider: prov,
          customProtocol: pm.protocol,
          customBaseUrl: prov === "custom_relay" ? (root.querySelector("#tvCustUrl")?.value || "") : pm.baseUrl,
          customApiKey: root.querySelector("#tvCustKey")?.value || "",
          customHeaders: root.querySelector("#tvCustHeaders")?.value || "",
        };
        rerender();
      });
      root.querySelector("#tvCustProtocol")?.addEventListener("change", (e) => {
        S.custDraft = {
          ...(S.custDraft || {}),
          customProvider: root.querySelector("#tvCustProvider")?.value || "custom_relay",
          customProtocol: e.target.value,
          customBaseUrl: root.querySelector("#tvCustUrl")?.value || "",
          customApiKey: root.querySelector("#tvCustKey")?.value || "",
          customHeaders: root.querySelector("#tvCustHeaders")?.value || "",
        };
        rerender();
      });
      root.querySelectorAll("[data-tv-hdrpreset]").forEach((btn) => {
        btn.onclick = () => {
          const ta = root.querySelector("#tvCustHeaders");
          if (!ta) return;
          const add = btn.dataset.tvHdrpreset === "openrouter"
            ? "HTTP-Referer: http://127.0.0.1:8787\nX-Title: Cognita Tavern"
            : "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) Cognita-Tavern/1.0\nAccept: text/event-stream, application/json";
          ta.value = ta.value.trim() ? `${ta.value.trim()}\n${add}` : add;
          showToast("已追加请求头模板，请点击保存", "ok");
        };
      });
      root.querySelector("#tvCustSaveBtn")?.addEventListener("click", async () => {
        const patch = collectCustomConnFromDom();
        await saveStatePatch({ connection: patch });
        S.custDraft = null;
        showToast("自定义外部 API 配置已保存", "ok");
      });
      root.querySelector("#tvCustProbeBtn")?.addEventListener("click", async () => {
        const c = collectCustomConnFromDom();
        if (!c.customBaseUrl) { showToast("请先填写自定义 Base URL", "err"); return; }
        S.custDraft = c;
        S.custProbeBusy = true; S.custProbeStatus = null; rerender();
        try {
          const r = await api("/api/tavern/api/test", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              kind: "models",
              provider: c.customProvider,
              protocol: c.customProtocol,
              baseUrl: c.customBaseUrl,
              apiKey: c.customApiKey,
              customHeaders: c.customHeaders,
            }),
          });
          S.custProbeStatus = r;
          if (r.ok && Array.isArray(r.models)) S.custModelsFetched = r.models;
          showToast(r.ok ? `拉取到 ${r.models?.length || 0} 个模型` : (r.error || "连接失败"), r.ok ? "ok" : "err");
        } catch (e) {
          S.custProbeStatus = { ok: false, error: e.message };
          showToast("探测失败：" + e.message, "err");
        } finally {
          S.custProbeBusy = false; rerender();
        }
      });
      root.querySelectorAll("[data-tv-croletest]").forEach((btn) => {
        btn.onclick = async () => {
          const rk = btn.dataset.tvCroletest;
          const c = collectCustomConnFromDom();
          S.custDraft = c;
          const rCfg = c.customRoles[rk] || {};
          const kind = rk === "embed" ? "embed" : "chat";
          const baseUrl = rk === "embed" ? (rCfg.url || "http://127.0.0.1:11434/v1") : (rCfg.url || c.customBaseUrl);
          const apiKey = rCfg.key || c.customApiKey;
          const model = rCfg.model || (rk === "embed" ? "bge-m3" : c.customModel);
          const sk = `c:${rk}`;
          S.apiTestState[sk] = { busy: true, ok: false, msg: "正在探测…" }; rerender();
          try {
            const r = await api("/api/tavern/api/test", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                kind,
                provider: c.customProvider,
                protocol: c.customProtocol,
                baseUrl,
                apiKey,
                model,
                customHeaders: c.customHeaders,
              }),
            });
            S.apiTestState[sk] = r.ok
              ? { busy: false, ok: true, msg: kind === "embed" ? `✓ 嵌入正常 · ${r.dim}维 · ${r.latencyMs}ms` : `✓ 模型连通 · ${r.latencyMs}ms (${(r.appliedHeaders || []).join(", ")})` }
              : { busy: false, ok: false, msg: `✕ ${r.error || "测试失败"}` };
          } catch (e) { S.apiTestState[sk] = { busy: false, ok: false, msg: `✕ ${e.message}` }; }
          rerender();
        };
      });

      // Sub-channels CRUD
      root.querySelector("#tvAddLocalCh")?.addEventListener("click", async () => {
        const next = [...(S.state?.chronicle?.channels || []), { id: `ch_${Date.now().toString(36)}`, name: "本机中转副渠道", url: "http://127.0.0.1:8787/v1", key: S.localKeys[0]?.key || "", model: getAvailableModels()[0] || "", temperature: 0.25, maxTokens: 2048, timeoutSec: 120 }];
        await saveStatePatch({ chronicle: { channels: next } });
        rerender();
      });
      root.querySelector("#tvAddCustomCh")?.addEventListener("click", async () => {
        const next = [...(S.state?.chronicle?.channels || []), { id: `ch_${Date.now().toString(36)}`, name: "自定义外部渠道", url: "https://api.openai.com/v1", key: "", model: "", temperature: 0.25, maxTokens: 2048, timeoutSec: 120 }];
        await saveStatePatch({ chronicle: { channels: next } });
        rerender();
      });
      root.querySelectorAll("[data-tvch-f]").forEach((el) => {
        el.oninput = () => {
          const ch = (S.state?.chronicle?.channels || []).find((x) => x.id === el.dataset.id);
          if (ch) ch[el.dataset.tvchF] = el.value;
        };
      });
      root.querySelectorAll("[data-tvch-save]").forEach((b) => {
        b.onclick = async () => {
          await saveStatePatch({ chronicle: { channels: S.state?.chronicle?.channels || [] } });
          showToast("副渠道已保存", "ok");
        };
      });
      root.querySelectorAll("[data-tvch-del]").forEach((b) => {
        b.onclick = async () => {
          const next = (S.state?.chronicle?.channels || []).filter((x) => x.id !== b.dataset.tvchDel);
          await saveStatePatch({ chronicle: { channels: next } });
          rerender();
        };
      });
      root.querySelectorAll("[data-tvch-test]").forEach((b) => {
        b.onclick = async () => {
          const ch = (S.state?.chronicle?.channels || []).find((x) => x.id === b.dataset.tvchTest);
          if (!ch) return;
          const k = `ch:${ch.id}`;
          S.apiTestState[k] = { busy: true, ok: false, msg: "测试中…" }; rerender();
          try {
            const r = await api("/api/tavern/api/test", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ kind: "chat", baseUrl: ch.url, apiKey: ch.key, model: ch.model }),
            });
            S.apiTestState[k] = r.ok ? { busy: false, ok: true, msg: `✓ 副渠道连通 · ${r.latencyMs}ms` } : { busy: false, ok: false, msg: `✕ ${r.error}` };
          } catch (e) { S.apiTestState[k] = { busy: false, ok: false, msg: `✕ ${e.message}` }; }
          rerender();
        };
      });

      // Vector Embedding / Rerank API
      root.querySelector("#tvVecUseLocal")?.addEventListener("click", () => {
        const u = root.querySelector("#tvEmbUrl"), k = root.querySelector("#tvEmbKey"), m = root.querySelector("#tvEmbModel");
        if (u) u.value = "http://127.0.0.1:11434/v1";
        if (k) k.value = "ollama";
        if (m) m.value = "bge-m3";
        showToast("已填入本地 Ollama (bge-m3)，请点击保存", "ok");
      });
      root.querySelector("#tvSaveVecApiBtn")?.addEventListener("click", async () => {
        await saveStatePatch({
          chronicle: {
            vector: {
              embedding: {
                url: (root.querySelector("#tvEmbUrl")?.value || "http://127.0.0.1:11434/v1").trim(),
                key: (root.querySelector("#tvEmbKey")?.value || "").trim(),
                model: (root.querySelector("#tvEmbModel")?.value || "bge-m3").trim(),
              },
              rerank: {
                url: (root.querySelector("#tvRrkUrl")?.value || "").trim(),
                key: (root.querySelector("#tvRrkKey")?.value || "").trim(),
                model: (root.querySelector("#tvRrkModel")?.value || "").trim(),
              },
            },
          },
        });
        showToast("向量与精排 API 配置已保存", "ok");
      });
      root.querySelector("#tvTestEmbBtn")?.addEventListener("click", async () => {
        const baseUrl = (root.querySelector("#tvEmbUrl")?.value || "http://127.0.0.1:11434/v1").trim();
        const apiKey = (root.querySelector("#tvEmbKey")?.value || "").trim();
        const model = (root.querySelector("#tvEmbModel")?.value || "bge-m3").trim();
        S.apiTestState.embed = { busy: true, ok: false, msg: "正在测试 Embedding…" }; rerender();
        try {
          const r = await api("/api/tavern/api/test", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "embed", baseUrl, apiKey, model }),
          });
          S.apiTestState.embed = r.ok ? { busy: false, ok: true, msg: `✓ 嵌入正常 · ${r.dim}维 · ${r.latencyMs}ms` } : { busy: false, ok: false, msg: `✕ ${r.error}` };
        } catch (e) { S.apiTestState.embed = { busy: false, ok: false, msg: `✕ ${e.message}` }; }
        rerender();
      });
      root.querySelector("#tvTestRrkBtn")?.addEventListener("click", async () => {
        const baseUrl = (root.querySelector("#tvRrkUrl")?.value || "").trim();
        if (!baseUrl) { S.apiTestState.rerank = { busy: false, ok: true, msg: "未填写精排地址，将自动使用向量相似度排序" }; rerender(); return; }
        const apiKey = (root.querySelector("#tvRrkKey")?.value || "").trim();
        const model = (root.querySelector("#tvRrkModel")?.value || "").trim();
        S.apiTestState.rerank = { busy: true, ok: false, msg: "正在测试 Rerank…" }; rerender();
        try {
          const r = await api("/api/tavern/api/test", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "rerank", baseUrl, apiKey, model }),
          });
          S.apiTestState.rerank = r.ok ? { busy: false, ok: true, msg: `✓ Rerank 正常 · ${r.latencyMs}ms` } : { busy: false, ok: false, msg: `✕ ${r.error}` };
        } catch (e) { S.apiTestState.rerank = { busy: false, ok: false, msg: `✕ ${e.message}` }; }
        rerender();
      });

      // Painter API
      root.querySelectorAll("[data-tv-pchan]").forEach((b) => {
        b.onclick = async () => { await saveStatePatch({ painter: { channel: b.dataset.tvPchan } }); rerender(); };
      });
      root.querySelector("#tvSavePainterApiBtn")?.addEventListener("click", async () => {
        const cur = S.state?.painter || {};
        const ch = cur.channel || "openai";
        const patch = { channel: ch };
        if (ch === "comfyui") {
          patch.comfyUrl = root.querySelector("#tvPaintComfyUrl")?.value || cur.comfyUrl;
          patch.comfyMode = root.querySelector("#tvPaintComfyMode")?.value || cur.comfyMode;
          patch.comfyCheckpoint = root.querySelector("#tvPaintComfyCkpt")?.value || "";
          patch.comfyWorkflows = [{ id: "default", name: "默认工作流", json: root.querySelector("#tvPaintComfyWf")?.value || "", aspectMode: cur.aspectMode || "auto", naturalLang: true }];
        } else if (ch === "novelai") {
          patch.naiEndpoints = [{ id: "official", name: "NovelAI", url: root.querySelector("#tvPaintNaiUrl")?.value || "", key: root.querySelector("#tvPaintNaiKey")?.value || "", concurrency: 1 }];
          patch.naiPresets = [{ ...(cur.naiPresets?.[0] || { id: "default", name: "默认方案", endpointId: "official", model: "nai-diffusion-4-5-full" }), artistTags: root.querySelector("#tvPaintNaiArtist")?.value || "" }];
        } else {
          patch.openaiBaseUrl = root.querySelector("#tvPaintOaiUrl")?.value || cur.openaiBaseUrl;
          patch.openaiModel = root.querySelector("#tvPaintOaiModel")?.value || cur.openaiModel;
          patch.openaiApiKey = root.querySelector("#tvPaintOaiKey")?.value || "";
        }
        await saveStatePatch({ painter: patch });
        showToast("星绘工坊生图 API 已保存", "ok");
      });
      root.querySelector("#tvTestPaintApiBtn")?.addEventListener("click", async () => {
        const promptText = prompt("输入试绘英文提示词：", "1girl, silver hair, starry sky, anime style, masterpiece");
        if (!promptText) return;
        S.paintBusy = true; rerender();
        try {
          const res = await api("/api/tavern/image/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prompt: promptText }),
          });
          showToast(`✦ 试绘成功：${res.file}`, "ok");
          if (res.url) window.open(res.url, "_blank");
        } catch (e) { showToast("试绘失败：" + e.message, "err"); }
        finally { S.paintBusy = false; rerender(); }
      });

      // Engines & Startup Toggles Tab
      root.querySelector("#tvVecStart")?.addEventListener("click", async () => {
        S.vecBusy = true; rerender();
        try {
          const folderId = root.querySelector("#tvVecFolderSel")?.value || S.vecStatus?.activeFolder || "surfcore";
          const r = await api("/api/tavern/vector-runtime/start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ folderId }),
          });
          showToast(r.message || "向量引擎已启动", "ok");
          await refreshVecStatus(false);
        } catch (e) { showToast("启动失败：" + e.message, "err"); }
        finally { S.vecBusy = false; rerender(); }
      });
      root.querySelector("#tvVecStop")?.addEventListener("click", async () => {
        S.vecBusy = true; rerender();
        try {
          await api("/api/tavern/vector-runtime/stop", { method: "POST" });
          showToast("向量引擎已关闭", "ok");
          await refreshVecStatus(false);
        } catch (e) { showToast("关闭失败：" + e.message, "err"); }
        finally { S.vecBusy = false; rerender(); }
      });
      root.querySelector("#tvVecRefresh")?.addEventListener("click", async () => {
        await refreshVecStatus(true);
        showToast("已刷新向量引擎状态", "ok");
      });
      root.querySelector("#tvVecFolderSel")?.addEventListener("change", async (e) => {
        await saveStatePatch({ chronicle: { vector: { activeRuntimeFolder: e.target.value } } });
        await refreshVecStatus(true);
      });
      root.querySelector("#tvVecAddFolderToggle")?.addEventListener("click", () => { S.showAddVecFolder = !S.showAddVecFolder; rerender(); });
      root.querySelector("#tvNewDirCancel")?.addEventListener("click", () => { S.showAddVecFolder = false; rerender(); });
      root.querySelector("#tvNewDirConfirm")?.addEventListener("click", async () => {
        const name = (root.querySelector("#tvNewDirName")?.value || "").trim();
        const dirPath = (root.querySelector("#tvNewDirPath")?.value || "").trim();
        const model = (root.querySelector("#tvNewDirModel")?.value || "bge-m3").trim();
        if (!dirPath) { showToast("请填写文件夹路径", "err"); return; }
        try {
          await api("/api/tavern/vector-runtime/folders", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: name || "自定义向量目录", path: dirPath, model }),
          });
          S.showAddVecFolder = false;
          await refreshVecStatus(true);
          showToast("已添加向量模型目录", "ok");
        } catch (e) { showToast("添加失败：" + e.message, "err"); }
      });
      root.querySelector("#tvVecDelFolder")?.addEventListener("click", async () => {
        const id = root.querySelector("#tvVecFolderSel")?.value;
        if (!id) return;
        await api(`/api/tavern/vector-runtime/folders/${encodeURIComponent(id)}`, { method: "DELETE" });
        await refreshVecStatus(true);
        showToast("已移除目录", "ok");
      });
      root.querySelector("#tvEngVecRebuild")?.addEventListener("click", () => {
        window.TavernMemory?.rebuildVectorIndex?.(S);
      });

      // Module toggle checkboxes (instant save)
      const bindToggle = (id, buildPatch, label) => {
        root.querySelector(id)?.addEventListener("change", async (e) => {
          await saveStatePatch(buildPatch(!!e.target.checked));
          showToast(`${label}已${e.target.checked ? "开启" : "关闭"}`, "ok");
        });
      };
      bindToggle("#tvEngChrVec", (v) => ({ chronicle: { vector: { enabled: v } } }), "星忆向量记忆召回");
      bindToggle("#tvEngChrAuto", (v) => ({ chronicle: { autoSummaryEnabled: v } }), "聊天自动归档提炼");
      bindToggle("#tvEngChrOnly", (v) => ({ chronicle: { summaryOnlyMode: v } }), "仅注入摘要模式");
      bindToggle("#tvEngAsstEn", (v) => ({ assistant: { enabled: v } }), "哈基米助手核心引擎");
      bindToggle("#tvEngAsstIframe", (v) => ({ assistant: { renderHtmlIframe: v } }), "沙箱 HTML 状态栏");
      bindToggle("#tvEngAsstSlash", (v) => ({ assistant: { slashCommands: v } }), "Slash 命令");
      bindToggle("#tvEngAsstMacro", (v) => ({ assistant: { macros: v } }), "动态宏替换");
      bindToggle("#tvEngAsstThink", (v) => ({ assistant: { thinkFold: v } }), "自动折叠思考过程");
      bindToggle("#tvEngPaintAuto", (v) => ({ painter: { autoIllustrate: v } }), "回复后自动分镜配图");
      bindToggle("#tvEngStAuto", (v) => ({ statusHud: { autoSync: v } }), "角色状态栏自动同步");
      bindToggle("#tvEngRetryErr", (v) => ({ toolbox: { retryOnError: v } }), "错误自动重试");
      bindToggle("#tvEngRetryBl", (v) => ({ toolbox: { retryOnBlacklist: v } }), "黑名单自动重试");
      bindToggle("#tvEngFloorMgr", (v) => ({ toolbox: { floorManagerEnabled: v } }), "楼层批量管理器");
      bindToggle("#tvEngSound", (v) => ({ toolbox: { soundEnabled: v } }), "生成完成提示音");
      bindToggle("#tvEngAutoPrune", (v) => ({ toolbox: { backupAutoPrune: v } }), "预设自动备份清理");
      root.querySelectorAll("[data-tv-eng-asp]").forEach((b) => {
        b.onclick = async () => {
          await saveStatePatch({ painter: { aspectMode: b.dataset.tvEngAsp } });
          showToast("默认生图画幅已保存", "ok");
          rerender();
        };
      });
      root.querySelector("#tvAddPersona")?.addEventListener("click", async () => {
        const name = prompt("新建人设名称：");
        if (!name?.trim()) return;
        const personas = [...(S.state?.personas || []), { id: `p_${Date.now().toString(36)}`, name: name.trim(), avatar: "", description: "" }];
        await saveStatePatch({ personas });
        rerender();
      });
      root.querySelectorAll("[data-p-def]").forEach((r) => {
        r.onchange = () => saveStatePatch({ activePersonaId: r.dataset.pDef });
      });
      root.querySelectorAll("[data-p-name]").forEach((inp) => {
        inp.oninput = () => { if (S.state?.personas?.[Number(inp.dataset.pName)]) S.state.personas[Number(inp.dataset.pName)].name = inp.value; };
      });
      root.querySelectorAll("[data-p-desc]").forEach((ta) => {
        ta.oninput = () => { if (S.state?.personas?.[Number(ta.dataset.pDesc)]) S.state.personas[Number(ta.dataset.pDesc)].description = ta.value; };
      });
      root.querySelectorAll("[data-p-del]").forEach((b) => {
        b.onclick = async () => {
          const personas = (S.state?.personas || []).filter((_, i) => i !== Number(b.dataset.pDel));
          await saveStatePatch({ personas });
          rerender();
        };
      });
      root.querySelector("#tvSavePersonas")?.addEventListener("click", async () => {
        await saveStatePatch({ personas: S.state?.personas || [] });
        showToast("用户人设已保存", "ok");
      });
    }
  }

  window.TavernApp = {
    S,
    api,
    esc,
    rerender,
    showToast,
    saveStatePatch,
    getActiveConnection,
    getActiveModel,
    getApiHeaders,
    getActivePersona,
    openSettingsTab,
    refreshVecStatus,
    loadChatListForChar,
    saveCurrentChat,
    selectCharacter,
  };

  window.TavernModule = {
    titles: {
      tavern: "酒馆",
      tavern_presets: "预设",
      tavern_chars: "角色",
      tavern_memory: "记忆",
      tavern_plugins: "插件",
      tavern_chat: "聊天",
      tavern_settings: "酒馆设置",
    },
    views: {
      tavern: viewTavernHome,
      tavern_presets: viewTavernPresets,
      tavern_chars: viewTavernChars,
      tavern_memory: () => {
        if (!S.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载记忆中枢…</div>`; }
        return window.TavernMemory ? window.TavernMemory.renderView(S) : `<div class="empty">记忆模块未加载</div>`;
      },
      tavern_plugins: () => {
        if (!S.loaded) { ensureLoaded(); return `<div class="empty"><span class="spin"></span> 正在加载插件中心…</div>`; }
        return window.TavernPlugins ? window.TavernPlugins.renderView(S) : `<div class="empty">插件模块未加载</div>`;
      },
      tavern_chat: viewTavernChat,
      tavern_settings: viewTavernSettings,
    },
    onAfterRender,
  };
})();
