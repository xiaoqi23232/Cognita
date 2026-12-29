/* ==========================================================================
   星忆档案 · Arcana Vault Long-Term Story Memory Engine (public/tavern-memory.js — v62)
   Original 5-Pillar Starlight Architecture:
   1. ◈ 时间轴与卷宗 (Timeline & Multi-Tier Archival Rollup: L0 -> L1 -> L2 -> L3)
   2. ✦ 人物与羁绊 (Persona Confidant Cards: Focus + Protagonist + Bond Scale + Knowledge)
   3. ❖ 世界账簿 (4-Quadrant World Ledger: Items / Scenes / Plot Hooks / Notes)
   4. ⚡ 向量检索引擎 (Local Ollama bge-m3 Launcher + Embedding/Rerank/Rewrite + Recall Lab)
   5. ⚙ 模型路由与规则 (Relay Key/Model Routing + Side-Channels + Window/Merge + Original Prompts)
   ========================================================================== */
(() => {
  const M = {
    tab: "timeline", // timeline | bonds | ledger | vector | routing
    busy: false,
    busyText: "",
    selectedSumIds: new Set(),
    recallQuery: "",
    recallResults: [],
    localKeys: [],
    localModels: [],
    resourcesLoaded: false,
    vecStatus: null,
    vecBusy: false,
    showAddFolder: false,
  };

  // Original Starlight 6-Rank Confidant Bond Scale & Surface Stance
  const BOND_RANKS = ["未知", "敌视(-2)", "戒备(-1)", "萍水(0)", "信赖(+1)", "挚交(+2)", "羁绊锁定(+3)"];
  const SURFACE_STANCES = ["未知", "锋利敌意", "疏离敷衍", "克制礼貌", "热络亲近", "偏执黏着"];

  // 100% Originally Authored Starlight Archivist Prompts
  const DEFAULT_PROMPTS = {
    summary: `你是「星忆档案」剧情归档官。请严格依据【当前对话片段】记录已发生的客观事实，严禁脑补未出现的心理或桥段，仅输出合法 JSON（禁止 markdown 代码块）：
{
  "timeAnchor": "故事内时间坐标（如 第1夜·雨停，无则留空）",
  "summary": "简明准确记录关键行动、对话条件、状态变化与冲突结果（详细模式180~340字 / 精简模式80~140字）",
  "sceneFocus": {"situation":"此刻局面一句话","participants":["在场人物"],"tension":"主要矛盾或氛围","pendingBeat":"已明确抛出的后续动作"},
  "protagonist": {"identity":"身份定位","appearance":"外貌特征","outfit":"当前装束","condition":"体能与状态"},
  "npcs": [{"name":"角色名","tier":"core或minor","relation":"关系称谓","appearance":"外貌特征","outfit":"穿着","condition":"状态","status":"动向","follow":false,"innerAffection":"未知|敌视(-2)|戒备(-1)|萍水(0)|信赖(+1)|挚交(+2)|羁绊锁定(+3)","outerAttitude":"未知|锋利敌意|疏离敷衍|克制礼貌|热络亲近|偏执黏着","affectionNote":"变化依据","knownAboutUser":["该角色已知晓的关于主角的事实"]}],
  "items": [{"name":"物件名","owner":"持有者","qty":1,"carried":true,"location":"随身或存放点","desc":"用途","log":"流转记录"}],
  "scene": {"region":"所属区域","location":"主场景","subLocation":"细部位置","note":"环境要点"},
  "plans": [{"title":"伏笔/约定标题","detail":"具体内容"}],
  "lifestyle": [{"person":"人物","note":"习惯/偏好/近况备忘"}]
}`,
    resummary: `你是「星忆档案」章节压缩官（L0→L1）。请将按时间顺序排列的多条剧情片段整合为 1 段紧凑的章节档案：
1. 剔除冗余寒暄，合并同类推进，保留影响后续剧情的关键事实、承诺与羁绊变化依据；
2. 严禁擅自臆造未提及的因果或情绪；
3. 仅输出合法 JSON：{"timeAnchor":"时间跨度","summary":"220~400字章节档案"}`,
    resummary2: `你是「星忆档案」高层卷宗编纂官（L1+→L2/L3）。请将多份章节档案浓缩为高层主线卷宗：
1. 突出主线转折、核心羁绊演进、重要物件归属与未解伏笔；
2. 严格忠于原文事实；
3. 仅输出合法 JSON：{"timeAnchor":"卷宗跨度","summary":"240~480字卷宗总览"}`,
    jailbreak: "",
    timeTag: "请在每次剧情正文末尾用方括号附带一行简短故事时间坐标，例如：[时间坐标：第1天·傍晚]，供星忆档案同步时间轴。",
    queryRewrite: "请从以下最新剧情中提炼 2~4 条简短中文检索短语，用于在历史向量库中召回关联往事。每行一条，无需解释。",
  };

  function app() { return window.TavernApp || {}; }
  function esc(s) { return app().esc ? app().esc(s) : String(s ?? ""); }
  function uid(prefix = "m") { return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`; }

  async function refreshVectorStatus(doRender = true) {
    try {
      M.vecStatus = await app().api("/api/tavern/vector-runtime/status");
      if (doRender) app().rerender?.();
    } catch {}
  }

  async function ensureLocalKeys() {
    if (M.resourcesLoaded) return;
    M.resourcesLoaded = true;
    try {
      const [kr, mr, vr] = await Promise.all([
        app().api("/api/keys").catch(() => null),
        app().api("/api/models").catch(() => null),
        app().api("/api/tavern/vector-runtime/status").catch(() => null),
      ]);
      if (kr) {
        const list = [];
        for (const k of kr.virtual || []) list.push({ label: `虚拟密钥 · ${k.name || k.id}`, key: k.key });
        for (const k of kr.master || []) list.push({ label: `主密钥 · ${String(k).slice(0, 10)}…`, key: k });
        M.localKeys = list;
      }
      if (mr) {
        const rawList = Array.isArray(mr) ? mr : (mr.models || mr.data || mr.catalog || []);
        M.localModels = rawList.map((m) => (typeof m === "string" ? m : m.id || m.name)).filter(Boolean);
      }
      if (vr) M.vecStatus = vr;
      app().rerender?.();
    } catch {}
  }

  function getRelayModels(savedVal = "") {
    const base = M.localModels.length
      ? [...M.localModels]
      : (window.__RELAY_BRIDGE__?.getState?.()?.models || []).map((m) => (typeof m === "string" ? m : m.id || m.name)).filter(Boolean);
    const s = String(savedVal || "").trim();
    if (s && !base.includes(s)) base.unshift(s);
    return base;
  }

  function buildTierOptions(list, curVal, prefix) {
    const opts = list.includes(curVal) || !curVal ? list : [curVal, ...list];
    return opts.map((t) => `<option value="${esc(t)}" ${curVal === t ? "selected" : ""}>${prefix}${esc(t)}</option>`).join("");
  }

  function resolveChannel(S, taskType) {
    const chr = S.state?.chronicle || {};
    const assignedId = chr.assignments?.[taskType] || "";
    if (assignedId === "__relay__") {
      const k = chr.assignments?.[`${taskType}Key`] || S.state?.connection?.apiKey || "";
      const m = chr.assignments?.[`${taskType}Model`] || app().getActiveModel?.() || "";
      return {
        id: "__relay__",
        name: "本机中转站指定模型",
        url: "http://127.0.0.1:8787/v1",
        key: k,
        model: m,
        temperature: 0.25,
        maxTokens: 2048,
        timeoutSec: 120,
        reasoningEffort: "",
      };
    }
    if (assignedId) {
      const ch = (chr.channels || []).find((c) => c.id === assignedId);
      if (ch && ch.url && ch.model) return ch;
    }
    return {
      id: "__main__",
      name: "跟随酒馆主 API",
      url: "http://127.0.0.1:8787/v1",
      key: S.state?.connection?.apiKey || "",
      model: app().getActiveModel?.() || "",
      temperature: 0.25,
      maxTokens: 2048,
      timeoutSec: 120,
      reasoningEffort: "",
    };
  }

  async function callChannelLlm(S, taskType, messages, overrideChannel = null) {
    const ch = overrideChannel || resolveChannel(S, taskType);
    if (!ch.model) throw new Error("未配置可用模型，请先在「⚙ 模型路由与规则」或聊天页选择模型");
    const payload = {
      model: ch.model,
      messages,
      stream: false,
      temperature: Number(ch.temperature ?? 0.25),
      max_tokens: Number(ch.maxTokens ?? 2048),
    };
    if (ch.reasoningEffort) payload.reasoning_effort = ch.reasoningEffort;

    const r = await fetch("/api/tavern/llm/proxy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: ch.url || "http://127.0.0.1:8787/v1", key: ch.key || "", payload }),
    });
    if (!r.ok) {
      const txt = await r.text();
      throw new Error(`HTTP ${r.status}: ${txt.slice(0, 180)}`);
    }
    const j = await r.json();
    return (j.choices?.[0]?.message?.content || "").trim();
  }

  async function saveMemory(S, mem) {
    const charKey = S.charDoc?.name || "default";
    const res = await app().api(`/api/tavern/memory/${encodeURIComponent(charKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(mem),
    });
    S.memoryDoc = res.memory || mem;
    return S.memoryDoc;
  }

  function applyExtractedPatch(mem, parsed, floorFrom, floorTo, rawText, verbosity) {
    if (parsed.summary) {
      mem.summaries.push({
        id: uid("l0"),
        floorFrom,
        floorTo,
        timeAnchor: parsed.timeAnchor || "",
        level: 0,
        mode: verbosity || "detailed",
        content: parsed.summary,
        rawText: rawText.slice(0, 2400),
        children: [],
        createdAt: Date.now(),
      });
    }
    if (parsed.sceneFocus && typeof parsed.sceneFocus === "object") {
      mem.sceneFocus = { ...(mem.sceneFocus || {}), ...parsed.sceneFocus };
    }
    if (parsed.protagonist && typeof parsed.protagonist === "object") {
      mem.protagonist = { ...(mem.protagonist || {}) };
      for (const [k, v] of Object.entries(parsed.protagonist)) {
        if (v !== undefined && v !== null && String(v).trim()) mem.protagonist[k] = String(v);
      }
    }
    if (Array.isArray(parsed.npcs)) {
      for (const n of parsed.npcs) {
        if (!n?.name) continue;
        const ex = mem.npcs.find((x) => x.name === n.name);
        if (ex) {
          for (const k of ["relation", "appearance", "outfit", "condition", "status", "affectionNote"]) {
            if (n[k]) ex[k] = n[k];
          }
          if (n.tier) ex.tier = n.tier;
          if (typeof n.follow === "boolean") ex.follow = n.follow;
          if (n.innerAffection && n.innerAffection !== "未知") ex.innerAffection = n.innerAffection;
          if (n.outerAttitude && n.outerAttitude !== "未知") ex.outerAttitude = n.outerAttitude;
          if (Array.isArray(n.knownAboutUser)) {
            ex.knownAboutUser = Array.from(new Set([...(ex.knownAboutUser || []), ...n.knownAboutUser.filter(Boolean)]));
          }
        } else {
          mem.npcs.push({
            id: uid("npc"),
            name: n.name,
            tier: n.tier === "core" ? "core" : "minor",
            relation: n.relation || "",
            appearance: n.appearance || "",
            outfit: n.outfit || "",
            condition: n.condition || "",
            status: n.status || "",
            follow: !!n.follow,
            innerAffection: n.innerAffection || "未知",
            outerAttitude: n.outerAttitude || "未知",
            affectionNote: n.affectionNote || "",
            knownAboutUser: Array.isArray(n.knownAboutUser) ? n.knownAboutUser.filter(Boolean) : [],
          });
        }
      }
    }
    if (Array.isArray(parsed.items)) {
      for (const it of parsed.items) {
        if (!it?.name) continue;
        const ex = mem.items.find((x) => x.name === it.name && x.owner === (it.owner || x.owner));
        if (ex) {
          ex.qty = it.qty ?? ex.qty;
          if (typeof it.carried === "boolean") ex.carried = it.carried;
          if (it.location) ex.location = it.location;
          if (it.desc) ex.desc = it.desc;
          ex.log = [ex.log, it.log].filter(Boolean).join(" → ");
        } else {
          mem.items.push({
            id: uid("item"),
            name: it.name,
            owner: it.owner || "主角",
            qty: it.qty ?? 1,
            carried: it.carried !== false,
            location: it.location || "随身",
            desc: it.desc || "",
            log: it.log || "",
          });
        }
      }
    }
    if (parsed.scene && (parsed.scene.location || parsed.scene.region)) {
      mem.scenes.forEach((s) => (s.active = false));
      mem.scenes.push({
        id: uid("sc"),
        region: parsed.scene.region || "",
        location: parsed.scene.location || "",
        subLocation: parsed.scene.subLocation || "",
        active: true,
        note: parsed.scene.note || "",
      });
    }
    if (Array.isArray(parsed.plans)) {
      for (const p of parsed.plans) {
        if (p?.title) mem.plans.push({ id: uid("pl"), title: p.title, detail: p.detail || "", resolved: false, createdAt: Date.now() });
      }
    }
    if (Array.isArray(parsed.lifestyle)) {
      for (const l of parsed.lifestyle) {
        if (l?.note) mem.lifestyle.push({ id: uid("lf"), person: l.person || "主角", note: l.note });
      }
    }
  }

  /* ---------------- Core Extraction & Multi-Tier Rollup Engine ---------------- */

  async function summarizeRange(S, startIdx, endIdx, hideAfter = false) {
    const chr = S.state?.chronicle || {};
    const mem = S.memoryDoc || { protagonist: {}, sceneFocus: {}, summaries: [], npcs: [], items: [], scenes: [], plans: [], lifestyle: [], vectors: [] };
    S.memoryDoc = mem;

    const slice = (S.chatMessages || []).slice(startIdx, endIdx + 1);
    if (!slice.length) return false;
    const floorFrom = startIdx + 1;
    const floorTo = endIdx + 1;
    const transcript = slice
      .map((m, i) => `[L${floorFrom + i} ${m.is_user ? (app().getActivePersona?.()?.name || "User") : (m.name || S.charDoc?.name || "AI")}]: ${(m.mes || "").slice(0, 1400)}`)
      .join("\n\n");

    const basePrompt = (chr.prompts?.summary || "").trim() || DEFAULT_PROMPTS.summary;
    const jb = (chr.prompts?.jailbreak || "").trim();
    const verbNote = chr.verbosity === "concise" ? "\n当前档位：精简模式（80~140字）" : "\n当前档位：详细模式（180~340字）";
    const msgs = [];
    if (jb) msgs.push({ role: "system", content: jb });
    msgs.push({ role: "system", content: basePrompt + verbNote });
    msgs.push({ role: "user", content: `【当前对话片段 L${floorFrom}-L${floorTo}】\n${transcript}` });

    const raw = await callChannelLlm(S, "summary", msgs);
    const jm = raw.match(/\{[\s\S]*\}/);
    if (!jm) throw new Error("归档模型未返回合法 JSON");
    const parsed = JSON.parse(jm[0]);
    applyExtractedPatch(mem, parsed, floorFrom, floorTo, transcript, chr.verbosity);

    if (hideAfter) {
      for (let i = startIdx; i <= endIdx; i++) {
        if (S.chatMessages[i]) S.chatMessages[i].is_hidden = true;
      }
      await app().saveCurrentChat?.();
    }
    await saveMemory(S, mem);
    return true;
  }

  async function summarizeSingleFloor(S, floorIdx) {
    if (M.busy) return;
    M.busy = true;
    M.busyText = `正在归档第 L${floorIdx + 1} 楼…`;
    app().rerender?.();
    try {
      const start = Math.max(0, floorIdx > 0 && S.chatMessages[floorIdx - 1]?.is_user ? floorIdx - 1 : floorIdx);
      await summarizeRange(S, start, floorIdx, false);
      app().showToast?.(`◈ 星忆档案已归档 L${start + 1}-L${floorIdx + 1}`, "ok");
    } catch (e) {
      app().showToast?.("单楼归档失败：" + e.message, "err");
    } finally {
      M.busy = false; M.busyText = ""; app().rerender?.();
    }
  }

  async function runAiMerge(S, pickedItems, targetLevel = 1) {
    if (pickedItems.length < 2) throw new Error("至少需要 2 条卷宗才能压缩合并");
    const chr = S.state?.chronicle || {};
    const mem = S.memoryDoc;
    const isHigh = targetLevel >= 2;
    const promptTpl = (isHigh ? chr.prompts?.resummary2 : chr.prompts?.resummary)?.trim()
      || (isHigh ? DEFAULT_PROMPTS.resummary2 : DEFAULT_PROMPTS.resummary);
    const jb = (chr.prompts?.jailbreak || "").trim();
    const material = pickedItems
      .map((s) => `[L${s.floorFrom || 1}-L${s.floorTo || 1}${s.timeAnchor ? " · " + s.timeAnchor : ""}]: ${s.content}`)
      .join("\n\n");

    const msgs = [];
    if (jb) msgs.push({ role: "system", content: jb });
    msgs.push({ role: "system", content: promptTpl });
    msgs.push({ role: "user", content: material });

    const raw = await callChannelLlm(S, "resummary", msgs);
    let summaryText = raw;
    let timeAnchor = `${pickedItems[0].timeAnchor || ""} ~ ${pickedItems[pickedItems.length - 1].timeAnchor || ""}`.replace(/^~\s*|\s*~$/g, "").trim();
    const jm = raw.match(/\{[\s\S]*\}/);
    if (jm) {
      try {
        const j = JSON.parse(jm[0]);
        if (j.summary) summaryText = j.summary;
        if (j.timeAnchor) timeAnchor = j.timeAnchor;
      } catch {}
    }

    const pickedIds = new Set(pickedItems.map((x) => x.id));
    const mergedNode = {
      id: uid(`l${targetLevel}`),
      floorFrom: Math.min(...pickedItems.map((x) => Number(x.floorFrom || 1))),
      floorTo: Math.max(...pickedItems.map((x) => Number(x.floorTo || 1))),
      timeAnchor,
      level: targetLevel,
      mode: chr.verbosity || "detailed",
      content: summaryText,
      children: pickedItems,
      createdAt: Date.now(),
    };
    mem.summaries = [...mem.summaries.filter((s) => !pickedIds.has(s.id)), mergedNode];
    await saveMemory(S, mem);
    return mergedNode;
  }

  async function checkAndAutoMerge(S, silent = false) {
    const chr = S.state?.chronicle || {};
    const mem = S.memoryDoc;
    if (!mem?.summaries?.length) return 0;
    let mergedCount = 0;

    const l0Batch = Number(chr.leafBatchThreshold ?? 12);
    const l0Keep = Math.max(0, Number(chr.leafKeepRecent ?? 3));
    if (l0Batch > 0) {
      const l0s = mem.summaries.filter((s) => Number(s.level || 0) === 0);
      if (l0s.length >= l0Batch + l0Keep) {
        await runAiMerge(S, l0s.slice(0, l0Batch), 1);
        mergedCount++;
      }
    }
    const l1Th = Number(chr.resummaryThreshold ?? 6);
    if (l1Th > 0) {
      const l1s = mem.summaries.filter((s) => Number(s.level) === 1);
      if (l1s.length >= l1Th) {
        await runAiMerge(S, l1s.slice(0, l1Th), 2);
        mergedCount++;
      }
    }
    const l2Th = Number(chr.higherResummaryThreshold ?? 3);
    if (l2Th > 0) {
      const l2s = mem.summaries.filter((s) => Number(s.level) === 2);
      if (l2s.length >= l2Th) {
        await runAiMerge(S, l2s.slice(0, l2Th), 3);
        mergedCount++;
      }
    }
    if (!silent) {
      app().showToast?.(mergedCount ? `◈ 已完成 ${mergedCount} 次多层卷宗归档压缩` : "各层卷宗尚未达到自动压缩阈值", "ok");
    }
    return mergedCount;
  }

  async function runAutoSummarizeIfNeeded(S, forceAllOld = false) {
    if (M.busy) return;
    const chr = S.state?.chronicle || {};
    if (!forceAllOld && (chr.enabled === false || !chr.autoSummaryEnabled)) return;
    if (!S.chatMessages?.length) return;
    if (Array.isArray(chr.excludedChars) && S.charDoc?.name && chr.excludedChars.includes(S.charDoc.name)) return;

    const keepRecent = Math.max(0, Number(chr.keepRecent ?? 3));
    const aiIndices = [];
    S.chatMessages.forEach((m, i) => { if (!m.is_user && !m.is_system) aiIndices.push(i); });
    if (aiIndices.length <= keepRecent) {
      if (forceAllOld) app().showToast?.(`当前角色回复 ${aiIndices.length} 轮，尚在热窗保留范围（${keepRecent} 轮）内`, "ok");
      return;
    }
    const cutoffFloor = aiIndices[aiIndices.length - keepRecent - 1];
    const mem = S.memoryDoc || { summaries: [] };
    const coveredTo = mem.summaries.reduce((mx, s) => Math.max(mx, Number(s.floorTo || 0)), 0);
    if (coveredTo > cutoffFloor) {
      if (forceAllOld) app().showToast?.("热窗之前的所有旧楼层均已归档完毕", "ok");
      return;
    }

    M.busy = true;
    M.busyText = `正在归档 L${coveredTo + 1}-L${cutoffFloor + 1}…`;
    app().rerender?.();
    try {
      await summarizeRange(S, coveredTo, cutoffFloor, true);
      await checkAndAutoMerge(S, true);
      app().showToast?.(`◈ 星忆档案已自动归档 L${coveredTo + 1}-L${cutoffFloor + 1} 并折叠旧原文`, "ok");
    } catch (e) {
      app().showToast?.("自动归档失败：" + e.message, "err");
    } finally {
      M.busy = false; M.busyText = ""; app().rerender?.();
    }
  }

  /* ---------------- Vector Indexing ---------------- */

  async function rebuildVectorIndex(S) {
    const chr = S.state?.chronicle || {};
    const vecCfg = chr.vector || {};
    const mem = S.memoryDoc;
    if (!mem?.summaries?.length) { app().showToast?.("暂无卷宗摘要可供建立向量索引", "err"); return; }

    M.busy = true;
    M.busyText = "正在构建向量索引…";
    app().rerender?.();
    try {
      const items = mem.summaries.map((s) => ({
        id: s.id,
        label: `L${s.floorFrom || 1}-L${s.floorTo || 1}${s.timeAnchor ? " · " + s.timeAnchor : ""}`,
        text: s.content || "",
        rawText: s.rawText || "",
      }));

      let embeddings = null;
      if (vecCfg.embedding?.model) {
        const res = await app().api("/api/tavern/vector/embed", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: vecCfg.embedding.url || "http://127.0.0.1:11434/v1",
            key: vecCfg.embedding.key || "",
            model: vecCfg.embedding.model,
            input: items.map((x) => x.text),
          }),
        });
        embeddings = res.embeddings || null;
      }

      mem.vectors = items.map((it, idx) => ({
        ...it,
        embedding: Array.isArray(embeddings?.[idx]) ? embeddings[idx] : [],
      }));
      await saveMemory(S, mem);
      app().showToast?.(`⚡ 已构建 ${mem.vectors.length} 条星忆向量索引${embeddings ? "（Embedding）" : "（语义兜底）"}`, "ok");
    } catch (e) {
      app().showToast?.("构建向量索引失败：" + e.message, "err");
    } finally {
      M.busy = false; M.busyText = ""; app().rerender?.();
    }
  }

  /* ---------------- 5-Pillar Arcana Vault Renderer ---------------- */

  function renderView(S) {
    ensureLocalKeys();
    const mem = S.memoryDoc || { protagonist: {}, sceneFocus: {}, summaries: [], npcs: [], items: [], scenes: [], plans: [], lifestyle: [], vectors: [] };
    S.memoryDoc = mem;
    const chr = S.state?.chronicle || {};
    const vec = chr.vector || {};
    const eng = window.TavernEngine;
    const injPreview = eng ? eng.buildMemoryInjectionText(mem, chr, S.chatMessages?.slice(-3).map((m) => m.mes || "").join("\n") || "") : { text: "" };
    const injChars = eng ? eng.countChars(injPreview.text) : 0;
    const injTokens = eng ? eng.estimateTokens(injPreview.text) : 0;
    const ledgerTotal = (mem.items?.length || 0) + (mem.scenes?.length || 0) + (mem.plans?.length || 0) + (mem.lifestyle?.length || 0);

    return `
      <div class="tv-memory-wrap">
        <div class="card" style="margin-bottom:10px">
          <div class="tv-bar-wrap" style="justify-content:space-between">
            <div class="tv-bar-wrap">
              <strong style="font-size:15px">◈ 星忆档案 · ARCANA VAULT</strong>
              <select id="tmCharSel" class="tv-input" style="max-width:190px">
                ${S.characters.map((c) => `<option value="${esc(c.file)}" ${c.file === S.charFile ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
              </select>
              <span class="tv-tag">卷宗 ${mem.summaries.length}</span>
              <span class="tv-tag">向量 ${mem.vectors.length} (${vec.enabled ? "在线" : "关闭"})</span>
              <span class="tv-tag">热窗 ${chr.keepRecent ?? 3} 轮</span>
              <span class="tv-tag" style="color:#38bdf8;border-color:rgba(56,189,248,0.4)">注入 ${injChars} 字 · ~${injTokens} Tok</span>
            </div>
            <div class="tv-bar-wrap">
              <button class="btn pri" id="tmCatchUp" ${M.busy ? "disabled" : ""}>${M.busy ? esc(M.busyText || "处理中…") : "⚡ 补齐旧楼归档"}</button>
              <button class="btn" id="tmAutoMergeBtn" ${M.busy ? "disabled" : ""}>◈ 压缩卷宗</button>
              <button class="btn" id="tmCarryNewChat">✦ 携档开新局</button>
              <button class="btn" id="tmSaveAll">💾 保存档案</button>
            </div>
          </div>

          <div class="arc-tab-bar" style="margin-top:12px">
            <button class="arc-tab-btn ${M.tab === "timeline" ? "is-active" : ""}" data-tm-tab="timeline">◈ 时间轴与卷宗 (${mem.summaries.length})</button>
            <button class="arc-tab-btn ${M.tab === "bonds" ? "is-active" : ""}" data-tm-tab="bonds">✦ 人物与羁绊 (${mem.npcs.length})</button>
            <button class="arc-tab-btn ${M.tab === "ledger" ? "is-active" : ""}" data-tm-tab="ledger">❖ 世界账簿 (${ledgerTotal})</button>
            <button class="arc-tab-btn ${M.tab === "vector" ? "is-active" : ""}" data-tm-tab="vector">⚡ 向量检索引擎</button>
            <button class="arc-tab-btn ${M.tab === "routing" ? "is-active" : ""}" data-tm-tab="routing">⚙ 模型路由与规则</button>
          </div>
        </div>

        ${M.tab === "timeline" ? renderTimelineTab(mem, chr) : ""}
        ${M.tab === "bonds" ? renderBondsTab(mem) : ""}
        ${M.tab === "ledger" ? renderWorldLedgerTab(mem) : ""}
        ${M.tab === "vector" ? renderVectorTab(S, mem, chr, injPreview.text) : ""}
        ${M.tab === "routing" ? renderRoutingAndRulesTab(S, chr) : ""}
      </div>
    `;
  }

  /* ---- Pillar 1: 时间轴与卷宗 ---- */
  function renderTimelineTab(mem, chr) {
    const lvlTag = (lv) => lv >= 3 ? "L3 终卷" : lv === 2 ? "L2 卷宗" : lv === 1 ? "L1 章节" : "L0 片段";
    return `
      <div class="card">
        <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
          <div class="tv-bar-wrap">
            <span class="tv-tag">热窗原文：保留最近 ${chr.keepRecent ?? 3} 轮</span>
            <span class="tv-tag">层级归档：L0满${chr.leafBatchThreshold ?? 12}+留${chr.leafKeepRecent ?? 3}→L1 / L1满${chr.resummaryThreshold ?? 6}→L2</span>
          </div>
          <div class="tv-bar-wrap">
            <button class="btn pri" id="tmAiMergePicked" ${M.busy ? "disabled" : ""}>◈ 归档压缩选中 (${M.selectedSumIds.size})</button>
            <button class="btn" id="tmAddSum">+ 新增时间节点</button>
          </div>
        </div>
        <div style="display:grid;gap:8px;max-height:58vh;overflow-y:auto;padding-right:4px">
          ${mem.summaries.length ? mem.summaries.map((s) => `
            <div class="arc-timeline-card">
              <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:6px">
                <div class="tv-bar-wrap">
                  <input type="checkbox" data-tm-sum-sel="${esc(s.id)}" ${M.selectedSumIds.has(s.id) ? "checked" : ""} />
                  <span class="tv-tag" style="color:${Number(s.level) >= 1 ? "#fcd34d" : "#38bdf8"}">${lvlTag(Number(s.level || 0))}</span>
                  <span class="tv-tag">L${s.floorFrom || 1}–L${s.floorTo || 1}</span>
                  <input class="tv-input" style="width:160px;padding:3px 6px" data-tm-sum-time="${esc(s.id)}" value="${esc(s.timeAnchor || "")}" placeholder="时间坐标" />
                  ${Array.isArray(s.children) && s.children.length ? `<span class="tv-tag">归并 ${s.children.length} 条</span>` : ""}
                </div>
                <button class="btn" style="padding:2px 8px;color:#fda4af" data-tm-sum-del="${esc(s.id)}">删除</button>
              </div>
              <textarea class="tv-textarea" style="min-height:66px" data-tm-sum-text="${esc(s.id)}">${esc(s.content || "")}</textarea>
            </div>`).join("")
            : `<div class="muted" style="padding:24px;text-align:center">时间轴尚空。对话超出热窗（最近 ${chr.keepRecent ?? 3} 轮）将自动归档，或点击右上角「⚡ 补齐旧楼归档」。</div>`}
        </div>
      </div>
    `;
  }

  /* ---- Pillar 2: 人物与羁绊 (Persona Confidant View) ---- */
  function renderBondsTab(mem) {
    const pg = mem.protagonist || {};
    const sf = mem.sceneFocus || {};
    return `
      <div style="display:grid;gap:10px;max-height:68vh;overflow-y:auto;padding-right:4px">
        <div class="tv-split-2">
          <div class="arc-panel-box">
            <div class="arc-box-title">🎯 当前局势聚焦</div>
            <div style="display:grid;gap:6px;margin-top:8px">
              <input class="tv-input" data-tm-sf="situation" value="${esc(sf.situation || "")}" placeholder="眼下局面一句话概括" />
              <div class="tv-grid-2">
                <input class="tv-input" data-tm-sf="tension" value="${esc(sf.tension || "")}" placeholder="主要张力 / 氛围" />
                <input class="tv-input" data-tm-sf="pendingBeat" value="${esc(sf.pendingBeat || "")}" placeholder="即将展开的预告事件" />
              </div>
            </div>
          </div>
          <div class="arc-panel-box">
            <div class="arc-box-title">🧑 主角状态档案</div>
            <div class="tv-grid-3" style="margin-top:8px">
              <input class="tv-input" data-tm-pg="identity" value="${esc(pg.identity || "")}" placeholder="身份" />
              <input class="tv-input" data-tm-pg="gender" value="${esc(pg.gender || "")}" placeholder="性别" />
              <input class="tv-input" data-tm-pg="age" value="${esc(pg.age || "")}" placeholder="年龄" />
              <input class="tv-input" data-tm-pg="appearance" value="${esc(pg.appearance || "")}" placeholder="外貌" />
              <input class="tv-input" data-tm-pg="outfit" value="${esc(pg.outfit || "")}" placeholder="着装" />
              <input class="tv-input" data-tm-pg="condition" value="${esc(pg.condition || "")}" placeholder="当前状态" />
            </div>
          </div>
        </div>

        <div class="card" style="margin-bottom:0">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
            <strong>✦ 羁绊人物名册 (${mem.npcs.length})</strong>
            <button class="btn pri" id="tmAddNpc">+ 登记羁绊角色</button>
          </div>
          <div class="arc-bond-grid">
            ${mem.npcs.length ? mem.npcs.map((n) => `
              <div class="arc-bond-card">
                <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:6px">
                  <div class="tv-bar-wrap">
                    <input class="tv-input" style="width:110px;font-weight:700" data-tm-npc-f="name" data-id="${esc(n.id)}" value="${esc(n.name)}" placeholder="角色名" />
                    <input class="tv-input" style="width:105px" data-tm-npc-f="relation" data-id="${esc(n.id)}" value="${esc(n.relation || "")}" placeholder="关系定位" />
                    <select class="tv-input" style="width:86px" data-tm-npc-f="tier" data-id="${esc(n.id)}">
                      <option value="core" ${n.tier === "core" ? "selected" : ""}>核心</option>
                      <option value="minor" ${n.tier !== "core" ? "selected" : ""}>配角</option>
                    </select>
                  </div>
                  <button class="btn" style="padding:2px 8px;color:#fda4af" data-tm-npc-del="${esc(n.id)}">删</button>
                </div>
                <div class="tv-grid-2" style="margin-bottom:6px">
                  <select class="tv-input" data-tm-npc-f="innerAffection" data-id="${esc(n.id)}">
                    ${buildTierOptions(BOND_RANKS, n.innerAffection || "未知", "羁绊:")}
                  </select>
                  <select class="tv-input" data-tm-npc-f="outerAttitude" data-id="${esc(n.id)}">
                    ${buildTierOptions(SURFACE_STANCES, n.outerAttitude || "未知", "表态:")}
                  </select>
                </div>
                <div class="tv-grid-2" style="margin-bottom:6px">
                  <input class="tv-input" data-tm-npc-f="appearance" data-id="${esc(n.id)}" value="${esc(n.appearance || "")}" placeholder="外貌特征" />
                  <input class="tv-input" data-tm-npc-f="outfit" data-id="${esc(n.id)}" value="${esc(n.outfit || "")}" placeholder="当前装束" />
                </div>
                <input class="tv-input" style="margin-bottom:6px" data-tm-npc-f="affectionNote" data-id="${esc(n.id)}" value="${esc(n.affectionNote || "")}" placeholder="羁绊依据 / 当前动向" />
                <div style="display:flex;gap:6px;align-items:center">
                  <span class="tv-tag" style="color:#fcd34d">认知边界 (${(n.knownAboutUser || []).length})</span>
                  <input class="tv-input" style="flex:1" data-tm-npc-known="${esc(n.id)}" value="${esc((n.knownAboutUser || []).join("；"))}" placeholder="分号分隔该角色已知晓的关于你的信息" />
                </div>
              </div>`).join("") : `<div class="muted" style="padding:16px;text-align:center">暂无羁绊人物记录。</div>`}
          </div>
        </div>
      </div>
    `;
  }

  /* ---- Pillar 3: 四象限世界账簿 (Unified 2x2 Ledger) ---- */
  function renderWorldLedgerTab(mem) {
    return `
      <div class="arc-ledger-grid">
        <!-- Q1: 行囊物品 -->
        <div class="arc-panel-box">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
            <div class="arc-box-title">🎒 行囊与物件 (${mem.items.length})</div>
            <button class="btn sm pri" id="tmAddItem">+ 新增</button>
          </div>
          <div style="display:grid;gap:6px;max-height:28vh;overflow-y:auto">
            ${mem.items.map((it) => `
              <div class="tv-ledger-item" style="display:grid;gap:4px">
                <div class="tv-bar-wrap">
                  <input class="tv-input" style="flex:1" data-tm-item-f="name" data-id="${esc(it.id)}" value="${esc(it.name)}" placeholder="物件名" />
                  <input class="tv-input" style="width:78px" data-tm-item-f="owner" data-id="${esc(it.id)}" value="${esc(it.owner || "")}" placeholder="持有者" />
                  <input class="tv-input" type="number" style="width:54px" data-tm-item-f="qty" data-id="${esc(it.id)}" value="${esc(it.qty ?? 1)}" />
                  <button class="btn" style="padding:2px 6px;color:#fda4af" data-tm-item-del="${esc(it.id)}">删</button>
                </div>
                <div class="tv-bar-wrap">
                  <input class="tv-input" style="width:92px" data-tm-item-f="location" data-id="${esc(it.id)}" value="${esc(it.location || "随身")}" placeholder="位置" />
                  <input class="tv-input" style="flex:1" data-tm-item-f="log" data-id="${esc(it.id)}" value="${esc(it.log || "")}" placeholder="状态/流转说明" />
                </div>
              </div>`).join("") || `<div class="muted" style="font-size:12px">暂无物件记录</div>`}
          </div>
        </div>

        <!-- Q2: 地域坐标 -->
        <div class="arc-panel-box">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
            <div class="arc-box-title">🗺 地域坐标 (${mem.scenes.length})</div>
            <button class="btn sm pri" id="tmAddScene">+ 新增</button>
          </div>
          <div style="display:grid;gap:6px;max-height:28vh;overflow-y:auto">
            ${mem.scenes.map((sc) => `
              <div class="tv-ledger-item" style="display:grid;gap:4px">
                <div class="tv-bar-wrap">
                  <label class="tv-chk"><input type="radio" name="tmActiveScene" data-tm-scene-active="${esc(sc.id)}" ${sc.active ? "checked" : ""} /> 当前</label>
                  <input class="tv-input" style="flex:1" data-tm-scene-f="region" data-id="${esc(sc.id)}" value="${esc(sc.region || "")}" placeholder="区域" />
                  <input class="tv-input" style="flex:1" data-tm-scene-f="location" data-id="${esc(sc.id)}" value="${esc(sc.location || "")}" placeholder="主场景" />
                  <button class="btn" style="padding:2px 6px;color:#fda4af" data-tm-scene-del="${esc(sc.id)}">删</button>
                </div>
                <div class="tv-bar-wrap">
                  <input class="tv-input" style="width:120px" data-tm-scene-f="subLocation" data-id="${esc(sc.id)}" value="${esc(sc.subLocation || "")}" placeholder="具体位置" />
                  <input class="tv-input" style="flex:1" data-tm-scene-f="note" data-id="${esc(sc.id)}" value="${esc(sc.note || "")}" placeholder="环境特征" />
                </div>
              </div>`).join("") || `<div class="muted" style="font-size:12px">暂无坐标记录</div>`}
          </div>
        </div>

        <!-- Q3: 伏笔与悬念 -->
        <div class="arc-panel-box">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
            <div class="arc-box-title">📌 伏笔与约定 (${mem.plans.length})</div>
            <button class="btn sm pri" id="tmAddPlan">+ 新增</button>
          </div>
          <div style="display:grid;gap:6px;max-height:28vh;overflow-y:auto">
            ${mem.plans.map((p) => `
              <div class="tv-ledger-item" style="display:grid;gap:4px">
                <div class="tv-bar-wrap" style="justify-content:space-between">
                  <label class="tv-chk"><input type="checkbox" data-tm-plan-res="${esc(p.id)}" ${p.resolved ? "checked" : ""} /> ${p.resolved ? "已结案" : "推进中"}</label>
                  <button class="btn" style="padding:2px 6px;color:#fda4af" data-tm-plan-del="${esc(p.id)}">删</button>
                </div>
                <input class="tv-input" style="font-weight:700" data-tm-plan-f="title" data-id="${esc(p.id)}" value="${esc(p.title || "")}" placeholder="标题" />
                <input class="tv-input" data-tm-plan-f="detail" data-id="${esc(p.id)}" value="${esc(p.detail || "")}" placeholder="详情" />
              </div>`).join("") || `<div class="muted" style="font-size:12px">暂无伏笔悬念</div>`}
          </div>
        </div>

        <!-- Q4: 日常备忘 -->
        <div class="arc-panel-box">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
            <div class="arc-box-title">📝 生活备忘 (${mem.lifestyle.length})</div>
            <button class="btn sm pri" id="tmAddLife">+ 新增</button>
          </div>
          <div style="display:grid;gap:6px;max-height:28vh;overflow-y:auto">
            ${mem.lifestyle.map((l) => `
              <div class="tv-ledger-item tv-bar-wrap">
                <input class="tv-input" style="width:88px" data-tm-life-f="person" data-id="${esc(l.id)}" value="${esc(l.person || "主角")}" />
                <input class="tv-input" style="flex:1" data-tm-life-f="note" data-id="${esc(l.id)}" value="${esc(l.note || "")}" placeholder="习惯/偏好/近况" />
                <button class="btn" style="padding:2px 6px;color:#fda4af" data-tm-life-del="${esc(l.id)}">删</button>
              </div>`).join("") || `<div class="muted" style="font-size:12px">暂无日常备忘</div>`}
          </div>
        </div>
      </div>
    `;
  }

  /* ---- Pillar 4: 向量检索引擎 ---- */
  function renderVectorTab(S, mem, chr, injPreviewText) {
    const vec = chr.vector || {};
    const emb = vec.embedding || {};
    const rrk = vec.rerank || {};
    const qw = vec.queryRewrite || {};
    const rc = vec.recall || {};
    const vs = M.vecStatus || { running: false, host: "http://127.0.0.1:11434", models: [], activeFolder: vec.activeRuntimeFolder || "surfcore", folders: vec.runtimeFolders || [] };
    const folders = vs.folders || vec.runtimeFolders || [];
    const activeFolderObj = folders.find((f) => f.id === vs.activeFolder) || folders[0];

    return `
      <div style="display:grid;gap:10px;max-height:68vh;overflow-y:auto;padding-right:4px">
        <div class="tv-vec-launcher">
          <img src="/static/vector-engine-icon.svg" class="tv-vec-icon" alt="向量引擎" />
          <div style="flex:1;min-width:0">
            <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:6px">
              <div class="tv-bar-wrap">
                <strong style="font-size:14.5px">⚡ 本地向量引擎启动器 (bge-m3)</strong>
                <span class="tv-tag" style="color:${vs.running ? "#4ade80" : "#94a3b8"};border-color:${vs.running ? "rgba(34,197,94,0.45)" : "rgba(148,163,184,0.3)"}">
                  <span class="tv-vec-dot ${vs.running ? "is-on" : "is-off"}"></span>${vs.running ? `运行中 · ${vs.host}` : "未启动"}
                </span>
                ${vs.running && vs.models?.length ? `<span class="tv-tag" style="color:#38bdf8">已加载: ${esc(vs.models.join(", "))}</span>` : ""}
              </div>
              <div class="tv-bar-wrap">
                <button class="btn pri" id="tmVecStart" ${M.vecBusy || vs.running ? "disabled" : ""}>${M.vecBusy ? "处理中…" : "▶ 启动引擎"}</button>
                <button class="btn" id="tmVecStop" style="color:#fda4af" ${M.vecBusy || !vs.running ? "disabled" : ""}>⏹ 关闭引擎</button>
                <button class="btn" id="tmVecRefresh">🔄 刷新</button>
              </div>
            </div>
            <div class="tv-bar-wrap" style="gap:8px">
              <span class="muted" style="font-size:12px">模型目录：</span>
              <select id="tmVecFolderSel" class="tv-input" style="max-width:360px">
                ${folders.map((f) => `<option value="${esc(f.id)}" ${f.id === vs.activeFolder ? "selected" : ""}>${esc(f.name)}${f.exists === false ? " [路径不存在]" : ""}</option>`).join("")}
              </select>
              <button class="btn" id="tmVecAddFolderToggle">➕ 添加目录</button>
              ${activeFolderObj && !activeFolderObj.builtin ? `<button class="btn" id="tmVecDelFolder" style="color:#fda4af">移除</button>` : ""}
            </div>
            ${M.showAddFolder ? `
              <div class="tv-bar-wrap" style="margin-top:8px;padding:8px;background:rgba(5,10,24,0.75);border-radius:6px">
                <input id="tmNewDirName" class="tv-input" style="width:150px" placeholder="目录名称" />
                <input id="tmNewDirPath" class="tv-input" style="flex:1;min-width:220px" placeholder="本地完整文件夹路径（含 ollama.exe）" />
                <input id="tmNewDirModel" class="tv-input" style="width:110px" value="bge-m3" placeholder="模型名" />
                <button class="btn pri" id="tmNewDirConfirm">确认</button>
                <button class="btn" id="tmNewDirCancel">取消</button>
              </div>` : ""}
          </div>
        </div>

        <div class="card" style="margin-bottom:0">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
            <label class="tv-chk" style="font-size:13.5px;font-weight:700">
              <input type="checkbox" id="tmVecEnabled" ${vec.enabled ? "checked" : ""} />
              ⚡ 启用星忆向量召回管线（Embedding → Rerank）
            </label>
            <div class="tv-bar-wrap">
              <span class="tv-tag">已索引 ${mem.vectors.length} 条</span>
              <button class="btn" id="tmVecUseLocal">填入本地 Ollama</button>
              <button class="btn pri" id="tmVecRebuild" ${M.busy ? "disabled" : ""}>🔄 重建索引</button>
              <button class="btn pri" id="tmVecSave">💾 保存配置</button>
            </div>
          </div>
          <div class="tv-grid-3">
            <div class="tv-ledger-item" style="display:grid;gap:6px">
              <strong>1. Embedding 端点</strong>
              <input id="tmEmbUrl" class="tv-input" value="${esc(emb.url || "http://127.0.0.1:11434/v1")}" placeholder="http://127.0.0.1:11434/v1" />
              <input id="tmEmbKey" class="tv-input" type="password" value="${esc(emb.key || "ollama")}" placeholder="ollama" />
              <input id="tmEmbModel" class="tv-input" value="${esc(emb.model || "bge-m3")}" placeholder="bge-m3" />
              <button class="btn" id="tmTestEmb">🧪 测试 Embedding</button>
            </div>
            <div class="tv-ledger-item" style="display:grid;gap:6px">
              <strong>2. Rerank 精排（留空自动降级）</strong>
              <input id="tmRrkUrl" class="tv-input" value="${esc(rrk.url || "")}" placeholder="可选精排 URL" />
              <input id="tmRrkKey" class="tv-input" type="password" value="${esc(rrk.key || "")}" placeholder="留空复用" />
              <input id="tmRrkModel" class="tv-input" value="${esc(rrk.model || "")}" placeholder="精排模型（可选）" />
              <button class="btn" id="tmTestRrk">🧪 测试 Rerank</button>
            </div>
            <div class="tv-ledger-item" style="display:grid;gap:6px">
              <strong>3. 检索词重写（走本机中转站）</strong>
              <select id="tmQwKey" class="tv-input">
                <option value="">（无密钥 / 默认）</option>
                ${M.localKeys.map((k) => `<option value="${esc(k.key)}" ${qw.key === k.key ? "selected" : ""}>${esc(k.label)}</option>`).join("")}
              </select>
              <select id="tmQwModel" class="tv-input">
                <option value="">（跟随酒馆主模型）</option>
                ${getRelayModels(qw.model).map((m) => `<option value="${esc(m)}" ${qw.model === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
              </select>
              <input id="tmQwMax" type="number" class="tv-input" value="${esc(vec.queryRewriteMaxTokens ?? 8192)}" title="最大输出 Token" />
              <input id="tmQwUrl" type="hidden" value="${esc(qw.url || "http://127.0.0.1:8787/v1")}" />
            </div>
          </div>
          <div class="tv-grid-4" style="margin-top:10px">
            <label class="tv-field"><span>注入深度 @D</span><input id="tmRcDepth" type="number" class="tv-input" value="${esc(rc.injectionDepth ?? 2)}" min="0" max="20" /></label>
            <label class="tv-field"><span>精排候选数</span><input id="tmRcCand" type="number" class="tv-input" value="${esc(rc.rerankCandidates ?? 20)}" min="5" max="100" /></label>
            <label class="tv-field"><span>相似度阈值</span><input id="tmRcEmbTh" type="number" step="0.02" class="tv-input" value="${esc(rc.embeddingThreshold ?? 0.72)}" min="0" max="1" /></label>
            <label class="tv-field"><span>精排阈值</span><input id="tmRcRrkTh" type="number" step="0.02" class="tv-input" value="${esc(rc.rerankThreshold ?? 0.85)}" min="0" max="1" /></label>
            <label class="tv-field"><span>全文召回上限</span><input id="tmRcFull" type="number" class="tv-input" value="${esc(rc.fullTextCount ?? 2)}" min="0" max="10" /></label>
            <label class="tv-field"><span>最终召回条数</span><input id="tmRcFinal" type="number" class="tv-input" value="${esc(rc.finalRecallCount ?? 5)}" min="1" max="20" /></label>
            <label class="tv-field"><span>起始触发楼数</span><input id="tmRcMinAi" type="number" class="tv-input" value="${esc(rc.minAiFloors ?? 0)}" min="0" max="200" /></label>
          </div>
        </div>

        <div class="tv-split-2">
          <div class="arc-panel-box">
            <div class="arc-box-title">🧪 实时召回试验台</div>
            <div class="tv-bar-wrap" style="margin:8px 0">
              <input id="tmRecallQ" class="tv-input" style="flex:1" value="${esc(M.recallQuery)}" placeholder="输入剧情关键词测试召回…" />
              <button class="btn pri" id="tmRunRecall">运行检索</button>
            </div>
            <div style="display:grid;gap:6px;max-height:180px;overflow-y:auto">
              ${M.recallResults.map((r) => `
                <div class="tv-ledger-item" style="font-size:12px">
                  <span class="tv-tag">${esc(r.label)}</span>
                  <span class="tv-tag" style="color:#38bdf8">${(r.score * 100).toFixed(1)}%</span>
                  <div style="margin-top:4px">${esc(r.text)}</div>
                </div>`).join("") || `<div class="muted" style="font-size:12px">输入查询词后点击「运行检索」。</div>`}
            </div>
          </div>
          <div class="arc-panel-box">
            <div class="arc-box-title">👁 注入上下文实时预览</div>
            <pre class="tv-pre-box" style="margin-top:8px;max-height:200px">${esc(injPreviewText || "(当前暂无注入内容)")}</pre>
          </div>
        </div>
      </div>
    `;
  }

  /* ---- Pillar 5: 模型路由与规则 (Unified API Routing + Window + Original Prompts) ---- */
  function renderRoutingAndRulesTab(S, chr) {
    const channels = chr.channels || [];
    const asgn = chr.assignments || {};
    const inj = chr.injection || {};
    const pr = chr.prompts || {};
    const models = getRelayModels();

    return `
      <div style="display:grid;gap:10px;max-height:68vh;overflow-y:auto;padding-right:4px">
        <!-- A. Task Routing -->
        <div class="card" style="margin-bottom:0">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
            <strong>🔑 档案任务模型路由（支持直接切换本机密钥/模型或副渠道）</strong>
            <button class="btn pri" id="tmSaveAsgn">💾 保存路由指派</button>
          </div>
          <div class="tv-grid-2">
            <div class="tv-ledger-item" style="display:grid;gap:8px">
              <label class="tv-field"><span>1. 片段归档任务 (summary)</span>
                <select id="tmAsgnSummary" class="tv-input">
                  <option value="" ${!asgn.summary ? "selected" : ""}>跟随酒馆主模型（${esc(app().getActiveModel?.() || "未选")}）</option>
                  <option value="__relay__" ${asgn.summary === "__relay__" ? "selected" : ""}>⚡ 指定本机中转站密钥与模型</option>
                  ${channels.map((c) => `<option value="${esc(c.id)}" ${asgn.summary === c.id ? "selected" : ""}>副渠道：${esc(c.name)} (${esc(c.model || "未选")})</option>`).join("")}
                </select>
              </label>
              ${asgn.summary === "__relay__" ? `
                <div class="tv-grid-2">
                  <select id="tmSumRelayKey" class="tv-input">
                    <option value="">（无密钥 / 默认）</option>
                    ${M.localKeys.map((k) => `<option value="${esc(k.key)}" ${asgn.summaryKey === k.key ? "selected" : ""}>${esc(k.label)}</option>`).join("")}
                  </select>
                  <select id="tmSumRelayModel" class="tv-input">
                    <option value="">选择模型…</option>
                    ${getRelayModels(asgn.summaryModel).map((m) => `<option value="${esc(m)}" ${asgn.summaryModel === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
                  </select>
                </div>` : ""}
            </div>

            <div class="tv-ledger-item" style="display:grid;gap:8px">
              <label class="tv-field"><span>2. 卷宗压缩任务 (resummary)</span>
                <select id="tmAsgnResum" class="tv-input">
                  <option value="" ${!asgn.resummary ? "selected" : ""}>跟随酒馆主模型（${esc(app().getActiveModel?.() || "未选")}）</option>
                  <option value="__relay__" ${asgn.resummary === "__relay__" ? "selected" : ""}>⚡ 指定本机中转站密钥与模型</option>
                  ${channels.map((c) => `<option value="${esc(c.id)}" ${asgn.resummary === c.id ? "selected" : ""}>副渠道：${esc(c.name)} (${esc(c.model || "未选")})</option>`).join("")}
                </select>
              </label>
              ${asgn.resummary === "__relay__" ? `
                <div class="tv-grid-2">
                  <select id="tmResumRelayKey" class="tv-input">
                    <option value="">（无密钥 / 默认）</option>
                    ${M.localKeys.map((k) => `<option value="${esc(k.key)}" ${asgn.resummaryKey === k.key ? "selected" : ""}>${esc(k.label)}</option>`).join("")}
                  </select>
                  <select id="tmResumRelayModel" class="tv-input">
                    <option value="">选择模型…</option>
                    ${getRelayModels(asgn.resummaryModel).map((m) => `<option value="${esc(m)}" ${asgn.resummaryModel === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
                  </select>
                </div>` : ""}
            </div>
          </div>

          <div class="tv-bar-wrap" style="justify-content:space-between;margin:10px 0 8px;padding-top:8px;border-top:1px dashed rgba(56,189,248,0.22)">
            <span class="muted" style="font-size:12px">独立副 API 渠道 (${channels.length})</span>
            <div class="tv-bar-wrap">
              <button class="btn sm pri" id="tmAddLocalCh">⚡ 快捷新建本机渠道</button>
              <button class="btn sm" id="tmAddCustomCh">+ 自定义外部渠道</button>
            </div>
          </div>
          <div style="display:grid;gap:8px">
            ${channels.map((ch) => `
              <div class="tv-ledger-item" style="display:grid;gap:6px">
                <div class="tv-bar-wrap" style="justify-content:space-between">
                  <input class="tv-input" style="width:170px;font-weight:700" data-ch-f="name" data-id="${esc(ch.id)}" value="${esc(ch.name)}" placeholder="渠道名" />
                  <div class="tv-bar-wrap">
                    <button class="btn sm" data-ch-test="${esc(ch.id)}">🧪 测试</button>
                    <button class="btn sm pri" data-ch-save="${esc(ch.id)}">保存</button>
                    <button class="btn sm" style="color:#fda4af" data-ch-del="${esc(ch.id)}">删</button>
                  </div>
                </div>
                <div class="tv-grid-3">
                  <input class="tv-input" data-ch-f="url" data-id="${esc(ch.id)}" value="${esc(ch.url || "http://127.0.0.1:8787/v1")}" placeholder="Base URL" />
                  <div style="display:flex;gap:4px">
                    <select class="tv-input" style="width:125px" data-ch-pickkey="${esc(ch.id)}">
                      <option value="">本机密钥…</option>
                      ${M.localKeys.map((k) => `<option value="${esc(k.key)}" ${ch.key === k.key ? "selected" : ""}>${esc(k.label)}</option>`).join("")}
                    </select>
                    <input class="tv-input" type="password" style="flex:1" data-ch-f="key" data-id="${esc(ch.id)}" value="${esc(ch.key || "")}" placeholder="API Key" />
                  </div>
                  <div style="display:flex;gap:4px">
                    <select class="tv-input" style="width:140px" data-ch-pickmod="${esc(ch.id)}">
                      <option value="">模型 (${models.length})…</option>
                      ${getRelayModels(ch.model).map((m) => `<option value="${esc(m)}" ${ch.model === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
                    </select>
                    <input class="tv-input" style="flex:1" data-ch-f="model" data-id="${esc(ch.id)}" value="${esc(ch.model || "")}" placeholder="模型 ID" />
                  </div>
                </div>
              </div>`).join("") || ""}
          </div>
        </div>

        <!-- B. Window, Merge Thresholds & Injection -->
        <div class="card" style="margin-bottom:0">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:10px">
            <strong>⚙ 归档节奏、层级阈值与注入开关</strong>
            <button class="btn pri" id="tmSaveRules">💾 保存规则与提示词</button>
          </div>
          <div class="tv-bar-wrap" style="margin-bottom:10px">
            <label class="tv-chk"><input type="checkbox" id="tmRAuto" ${chr.autoSummaryEnabled !== false ? "checked" : ""} /> 自动归档提炼并折叠旧楼层</label>
            <label class="tv-chk"><input type="checkbox" id="tmROnly" ${chr.summaryOnlyMode ? "checked" : ""} /> 仅注入摘要模式</label>
            <select id="tmRVerb" class="tv-input" style="width:125px">
              <option value="detailed" ${chr.verbosity !== "concise" ? "selected" : ""}>详细归档</option>
              <option value="concise" ${chr.verbosity === "concise" ? "selected" : ""}>精简省Token</option>
            </select>
          </div>
          <div class="tv-grid-4" style="margin-bottom:10px">
            <label class="tv-field"><span>热窗保留轮数</span><input id="tmRKeep" type="number" class="tv-input" value="${esc(chr.keepRecent ?? 3)}" min="0" max="30" /></label>
            <label class="tv-field"><span>L0→L1 触发条数</span><input id="tmRL0Th" type="number" class="tv-input" value="${esc(chr.leafBatchThreshold ?? 12)}" min="0" max="50" /></label>
            <label class="tv-field"><span>L0 保留最新条数</span><input id="tmRL0Keep" type="number" class="tv-input" value="${esc(chr.leafKeepRecent ?? 3)}" min="0" max="15" /></label>
            <label class="tv-field"><span>L1→L2 / L2→L3 阈值</span>
              <div style="display:flex;gap:4px">
                <input id="tmRL1Th" type="number" class="tv-input" value="${esc(chr.resummaryThreshold ?? 6)}" min="0" max="30" />
                <input id="tmRL2Th" type="number" class="tv-input" value="${esc(chr.higherResummaryThreshold ?? 3)}" min="0" max="20" />
              </div>
            </label>
          </div>
          <div class="tv-bar-wrap" style="padding:8px;background:rgba(8,14,32,0.7);border-radius:4px">
            <span class="muted" style="font-size:12px">注入区块：</span>
            <label class="tv-chk"><input type="checkbox" id="tmInjFocus" ${inj.sceneFocus !== false ? "checked" : ""} /> 局势聚焦</label>
            <label class="tv-chk"><input type="checkbox" id="tmInjPg" ${inj.protagonist !== false ? "checked" : ""} /> 主角状态</label>
            <label class="tv-chk"><input type="checkbox" id="tmInjNpcs" ${inj.npcs !== false ? "checked" : ""} /> 羁绊人物</label>
            <label class="tv-chk"><input type="checkbox" id="tmInjAff" ${inj.npcAffinity !== false ? "checked" : ""} /> 羁绊阶位</label>
            <label class="tv-chk"><input type="checkbox" id="tmInjKnow" ${inj.knowledge !== false ? "checked" : ""} /> 认知边界</label>
            <label class="tv-chk"><input type="checkbox" id="tmInjItems" ${inj.items !== false ? "checked" : ""} /> 行囊物件</label>
            <label class="tv-chk"><input type="checkbox" id="tmInjScenes" ${inj.scenes !== false ? "checked" : ""} /> 地域坐标</label>
            <label class="tv-chk"><input type="checkbox" id="tmInjLife" ${inj.lifeDetails !== false ? "checked" : ""} /> 生活备忘</label>
          </div>
        </div>

        <!-- C. Original Editable Prompt Templates -->
        <div class="card" style="margin-bottom:0">
          <div class="tv-bar-wrap" style="justify-content:space-between;margin-bottom:8px">
            <strong>📝 星忆档案原创提示词模板（可自由定制）</strong>
            <button class="btn sm" id="tmResetPrompts">↺ 恢复默认模板</button>
          </div>
          <div style="display:grid;gap:8px">
            <label class="tv-field"><span>1. 片段归档提示词 (summary)</span>
              <textarea id="tmPrSum" class="tv-textarea" style="min-height:105px">${esc(pr.summary || DEFAULT_PROMPTS.summary)}</textarea>
            </label>
            <div class="tv-grid-2">
              <label class="tv-field"><span>2. 章节压缩提示词 (resummary)</span>
                <textarea id="tmPrResum" class="tv-textarea" style="min-height:80px">${esc(pr.resummary || DEFAULT_PROMPTS.resummary)}</textarea>
              </label>
              <label class="tv-field"><span>3. 卷宗总览提示词 (resummary2)</span>
                <textarea id="tmPrResum2" class="tv-textarea" style="min-height:80px">${esc(pr.resummary2 || DEFAULT_PROMPTS.resummary2)}</textarea>
              </label>
            </div>
            <div class="tv-grid-3">
              <label class="tv-field"><span>4. 前置指令 (可选)</span>
                <textarea id="tmPrJb" class="tv-textarea" style="min-height:60px">${esc(pr.jailbreak || "")}</textarea>
              </label>
              <label class="tv-field"><span>5. 时间坐标提示词</span>
                <textarea id="tmPrTime" class="tv-textarea" style="min-height:60px">${esc(pr.timeTag || DEFAULT_PROMPTS.timeTag)}</textarea>
              </label>
              <label class="tv-field"><span>6. 检索词重写提示词</span>
                <textarea id="tmPrQw" class="tv-textarea" style="min-height:60px">${esc(pr.queryRewrite || DEFAULT_PROMPTS.queryRewrite)}</textarea>
              </label>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /* ---------------- Event Binding ---------------- */

  function bindEvents(root, S) {
    const mem = S.memoryDoc;
    const chr = S.state?.chronicle || {};

    root.querySelectorAll("[data-tm-tab]").forEach((b) => {
      b.onclick = () => { M.tab = b.dataset.tmTab; app().rerender?.(); };
    });
    root.querySelector("#tmCharSel")?.addEventListener("change", (e) => app().selectCharacter?.(e.target.value, true));
    root.querySelector("#tmCatchUp")?.addEventListener("click", () => runAutoSummarizeIfNeeded(S, true));
    root.querySelector("#tmAutoMergeBtn")?.addEventListener("click", async () => {
      if (M.busy) return;
      M.busy = true; M.busyText = "正在压缩卷宗…"; app().rerender?.();
      try { await checkAndAutoMerge(S, false); } catch (e) { app().showToast?.("压缩失败：" + e.message, "err"); }
      finally { M.busy = false; M.busyText = ""; app().rerender?.(); }
    });
    root.querySelector("#tmSaveAll")?.addEventListener("click", async () => {
      await saveMemory(S, mem);
      app().showToast?.("◈ 星忆档案已保存", "ok");
    });
    root.querySelector("#tmCarryNewChat")?.addEventListener("click", async () => {
      if (!S.charDoc) return;
      const keep = Math.max(2, Number(chr.keepRecent ?? 3) * 2);
      const recent = (S.chatMessages || []).slice(-keep);
      const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      S.chatFile = `memory_carry_${ts}.jsonl`;
      S.chatHeader = { user_name: app().getActivePersona?.()?.name || "User", character_name: S.charDoc.name, create_date: ts, carried_memory: true };
      S.chatMessages = recent.length ? recent.map((m) => ({ ...m, is_hidden: false })) : [{ name: S.charDoc.name, is_user: false, mes: S.charDoc.first_mes || "" }];
      await app().saveCurrentChat?.();
      await app().loadChatListForChar?.(S.charDoc.name, false);
      app().showToast?.(`✦ 已携档开启新局：${S.chatFile}`, "ok");
      window.__RELAY_BRIDGE__?.navigate?.("tavern_chat");
    });

    // Pillar 1: Timeline
    root.querySelector("#tmAddSum")?.addEventListener("click", () => {
      mem.summaries.push({ id: uid("l0"), floorFrom: 1, floorTo: Math.max(1, S.chatMessages?.length || 1), timeAnchor: "第1天", level: 0, mode: "detailed", content: "", children: [], createdAt: Date.now() });
      app().rerender?.();
    });
    root.querySelectorAll("[data-tm-sum-sel]").forEach((c) => {
      c.onchange = () => { if (c.checked) M.selectedSumIds.add(c.dataset.tmSumSel); else M.selectedSumIds.delete(c.dataset.tmSumSel); app().rerender?.(); };
    });
    root.querySelector("#tmAiMergePicked")?.addEventListener("click", async () => {
      const picked = mem.summaries.filter((s) => M.selectedSumIds.has(s.id));
      if (picked.length < 2) { app().showToast?.("请至少勾选 2 条卷宗进行归档压缩", "err"); return; }
      const maxLv = Math.max(...picked.map((x) => Number(x.level || 0)));
      M.busy = true; M.busyText = `正在压缩为 L${Math.min(3, maxLv + 1)}…`; app().rerender?.();
      try {
        await runAiMerge(S, picked, Math.min(3, maxLv + 1));
        M.selectedSumIds.clear();
        app().showToast?.(`◈ 已压缩为 L${Math.min(3, maxLv + 1)} 卷宗`, "ok");
      } catch (e) { app().showToast?.("归档压缩失败：" + e.message, "err"); }
      finally { M.busy = false; M.busyText = ""; app().rerender?.(); }
    });
    root.querySelectorAll("[data-tm-sum-time]").forEach((inp) => { inp.oninput = () => { const s = mem.summaries.find((x) => x.id === inp.dataset.tmSumTime); if (s) s.timeAnchor = inp.value; }; });
    root.querySelectorAll("[data-tm-sum-text]").forEach((ta) => { ta.oninput = () => { const s = mem.summaries.find((x) => x.id === ta.dataset.tmSumText); if (s) s.content = ta.value; }; });
    root.querySelectorAll("[data-tm-sum-del]").forEach((b) => { b.onclick = () => { mem.summaries = mem.summaries.filter((x) => x.id !== b.dataset.tmSumDel); app().rerender?.(); }; });

    // Pillar 2: Bonds
    root.querySelectorAll("[data-tm-pg]").forEach((el) => { el.oninput = () => { mem.protagonist = mem.protagonist || {}; mem.protagonist[el.dataset.tmPg] = el.value; }; });
    root.querySelectorAll("[data-tm-sf]").forEach((el) => { el.oninput = () => { mem.sceneFocus = mem.sceneFocus || {}; mem.sceneFocus[el.dataset.tmSf] = el.value; }; });
    root.querySelector("#tmAddNpc")?.addEventListener("click", () => {
      mem.npcs.push({ id: uid("npc"), name: "新角色", tier: "core", relation: "", appearance: "", outfit: "", condition: "", status: "", follow: false, innerAffection: "未知", outerAttitude: "未知", affectionNote: "", knownAboutUser: [] });
      app().rerender?.();
    });
    root.querySelectorAll("[data-tm-npc-f]").forEach((el) => { const fn = () => { const n = mem.npcs.find((x) => x.id === el.dataset.id); if (n) n[el.dataset.tmNpcF] = el.value; }; el.oninput = fn; el.onchange = fn; });
    root.querySelectorAll("[data-tm-npc-known]").forEach((inp) => { inp.oninput = () => { const n = mem.npcs.find((x) => x.id === inp.dataset.tmNpcKnown); if (n) n.knownAboutUser = inp.value.split(/[;；]/).map((x) => x.trim()).filter(Boolean); }; });
    root.querySelectorAll("[data-tm-npc-del]").forEach((b) => { b.onclick = () => { mem.npcs = mem.npcs.filter((x) => x.id !== b.dataset.tmNpcDel); app().rerender?.(); }; });

    // Pillar 3: World Ledger
    root.querySelector("#tmAddItem")?.addEventListener("click", () => { mem.items.push({ id: uid("item"), name: "新物件", owner: "主角", qty: 1, carried: true, location: "随身", desc: "", log: "" }); app().rerender?.(); });
    root.querySelectorAll("[data-tm-item-f]").forEach((el) => { el.oninput = () => { const it = mem.items.find((x) => x.id === el.dataset.id); if (it) it[el.dataset.tmItemF] = el.type === "number" ? Number(el.value) : el.value; }; });
    root.querySelectorAll("[data-tm-item-del]").forEach((b) => { b.onclick = () => { mem.items = mem.items.filter((x) => x.id !== b.dataset.tmItemDel); app().rerender?.(); }; });

    root.querySelector("#tmAddScene")?.addEventListener("click", () => { mem.scenes.forEach((s) => (s.active = false)); mem.scenes.push({ id: uid("sc"), region: "", location: "新地点", subLocation: "", active: true, note: "" }); app().rerender?.(); });
    root.querySelectorAll("[data-tm-scene-active]").forEach((r) => { r.onchange = () => { mem.scenes.forEach((s) => (s.active = s.id === r.dataset.tmSceneActive)); }; });
    root.querySelectorAll("[data-tm-scene-f]").forEach((el) => { el.oninput = () => { const sc = mem.scenes.find((x) => x.id === el.dataset.id); if (sc) sc[el.dataset.tmSceneF] = el.value; }; });
    root.querySelectorAll("[data-tm-scene-del]").forEach((b) => { b.onclick = () => { mem.scenes = mem.scenes.filter((x) => x.id !== b.dataset.tmSceneDel); app().rerender?.(); }; });

    root.querySelector("#tmAddPlan")?.addEventListener("click", () => { mem.plans.push({ id: uid("pl"), title: "新伏笔", detail: "", resolved: false, createdAt: Date.now() }); app().rerender?.(); });
    root.querySelectorAll("[data-tm-plan-res]").forEach((c) => { c.onchange = () => { const p = mem.plans.find((x) => x.id === c.dataset.tmPlanRes); if (p) p.resolved = c.checked; app().rerender?.(); }; });
    root.querySelectorAll("[data-tm-plan-f]").forEach((el) => { el.oninput = () => { const p = mem.plans.find((x) => x.id === el.dataset.id); if (p) p[el.dataset.tmPlanF] = el.value; }; });
    root.querySelectorAll("[data-tm-plan-del]").forEach((b) => { b.onclick = () => { mem.plans = mem.plans.filter((x) => x.id !== b.dataset.tmPlanDel); app().rerender?.(); }; });

    root.querySelector("#tmAddLife")?.addEventListener("click", () => { mem.lifestyle.push({ id: uid("lf"), person: "主角", note: "" }); app().rerender?.(); });
    root.querySelectorAll("[data-tm-life-f]").forEach((el) => { el.oninput = () => { const l = mem.lifestyle.find((x) => x.id === el.dataset.id); if (l) l[el.dataset.tmLifeF] = el.value; }; });
    root.querySelectorAll("[data-tm-life-del]").forEach((b) => { b.onclick = () => { mem.lifestyle = mem.lifestyle.filter((x) => x.id !== b.dataset.tmLifeDel); app().rerender?.(); }; });

    // Pillar 4: Vector Engine
    root.querySelector("#tmVecRefresh")?.addEventListener("click", () => refreshVectorStatus(true));
    root.querySelector("#tmVecFolderSel")?.addEventListener("change", async (e) => {
      await app().api("/api/tavern/vector-runtime/folders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "select", id: e.target.value }) });
      await refreshVectorStatus(true);
    });
    root.querySelector("#tmVecAddFolderToggle")?.addEventListener("click", () => { M.showAddFolder = !M.showAddFolder; app().rerender?.(); });
    root.querySelector("#tmNewDirCancel")?.addEventListener("click", () => { M.showAddFolder = false; app().rerender?.(); });
    root.querySelector("#tmNewDirConfirm")?.addEventListener("click", async () => {
      const name = root.querySelector("#tmNewDirName")?.value?.trim();
      const folderPath = root.querySelector("#tmNewDirPath")?.value?.trim();
      const model = root.querySelector("#tmNewDirModel")?.value?.trim() || "bge-m3";
      if (!folderPath) { app().showToast?.("请填写完整的本地模型目录路径", "err"); return; }
      await app().api("/api/tavern/vector-runtime/folders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "add", name, path: folderPath, model }) });
      M.showAddFolder = false;
      await refreshVectorStatus(true);
      app().showToast?.("已添加模型目录", "ok");
    });
    root.querySelector("#tmVecDelFolder")?.addEventListener("click", async () => {
      const id = root.querySelector("#tmVecFolderSel")?.value;
      if (!id) return;
      await app().api("/api/tavern/vector-runtime/folders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "remove", id }) });
      await refreshVectorStatus(true);
      app().showToast?.("已移除自定义目录", "ok");
    });
    root.querySelector("#tmVecStart")?.addEventListener("click", async () => {
      M.vecBusy = true; app().rerender?.();
      try {
        const folderId = root.querySelector("#tmVecFolderSel")?.value || M.vecStatus?.activeFolder;
        const res = await app().api("/api/tavern/vector-runtime/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folderId }) });
        if (res.embedding && S.state?.chronicle?.vector) S.state.chronicle.vector.embedding = res.embedding;
        await refreshVectorStatus(false);
        app().showToast?.(`向量引擎已启动 (${res.folder || "Ollama"})`, "ok");
      } catch (e) { app().showToast?.(e.message, "err"); }
      finally { M.vecBusy = false; app().rerender?.(); }
    });
    root.querySelector("#tmVecStop")?.addEventListener("click", async () => {
      M.vecBusy = true; app().rerender?.();
      try {
        await app().api("/api/tavern/vector-runtime/stop", { method: "POST" });
        await refreshVectorStatus(false);
        app().showToast?.("向量引擎已关闭", "ok");
      } catch (e) { app().showToast?.(e.message, "err"); }
      finally { M.vecBusy = false; app().rerender?.(); }
    });
    root.querySelector("#tmVecUseLocal")?.addEventListener("click", () => {
      const setV = (id, v) => { const el = root.querySelector(id); if (el) el.value = v; };
      setV("#tmEmbUrl", "http://127.0.0.1:11434/v1");
      setV("#tmEmbKey", "ollama");
      setV("#tmEmbModel", "bge-m3");
      app().showToast?.("已填入本地 Ollama (11434 · bge-m3)，请点击保存配置", "ok");
    });
    root.querySelector("#tmVecSave")?.addEventListener("click", async () => {
      const nextVec = {
        ...(chr.vector || {}),
        enabled: !!root.querySelector("#tmVecEnabled")?.checked,
        embedding: { url: root.querySelector("#tmEmbUrl")?.value || "", key: root.querySelector("#tmEmbKey")?.value || "", model: root.querySelector("#tmEmbModel")?.value || "", timeoutSec: 15, retries: 1 },
        rerank: { url: root.querySelector("#tmRrkUrl")?.value || "", key: root.querySelector("#tmRrkKey")?.value || "", model: root.querySelector("#tmRrkModel")?.value || "", timeoutSec: 20, retries: 1 },
        queryRewrite: { useRelay: true, url: root.querySelector("#tmQwUrl")?.value || "http://127.0.0.1:8787/v1", key: root.querySelector("#tmQwKey")?.value || "", model: root.querySelector("#tmQwModel")?.value || "", timeoutSec: 60, retries: 1 },
        queryRewriteMaxTokens: Number(root.querySelector("#tmQwMax")?.value || 8192),
        recall: {
          injectionDepth: Number(root.querySelector("#tmRcDepth")?.value ?? 2),
          rerankCandidates: Number(root.querySelector("#tmRcCand")?.value ?? 20),
          embeddingThreshold: Number(root.querySelector("#tmRcEmbTh")?.value ?? 0.72),
          rerankThreshold: Number(root.querySelector("#tmRcRrkTh")?.value ?? 0.85),
          fullTextCount: Number(root.querySelector("#tmRcFull")?.value ?? 2),
          finalRecallCount: Number(root.querySelector("#tmRcFinal")?.value ?? 5),
          minAiFloors: Number(root.querySelector("#tmRcMinAi")?.value ?? 0),
        },
      };
      await app().saveStatePatch?.({ chronicle: { vector: nextVec } });
      app().showToast?.("⚡ 向量检索配置已保存", "ok");
    });
    root.querySelector("#tmVecRebuild")?.addEventListener("click", () => rebuildVectorIndex(S));
    root.querySelector("#tmTestEmb")?.addEventListener("click", async () => {
      try {
        const res = await app().api("/api/tavern/vector/embed", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: root.querySelector("#tmEmbUrl")?.value || "http://127.0.0.1:11434/v1",
            key: root.querySelector("#tmEmbKey")?.value || "ollama",
            model: root.querySelector("#tmEmbModel")?.value || "bge-m3",
            input: ["测试向量连通性"],
          }),
        });
        const dim = res.embeddings?.[0]?.length || 0;
        app().showToast?.(`Embedding 连通成功（维度 ${dim}）`, "ok");
      } catch (e) { app().showToast?.("Embedding 测试失败：" + e.message, "err"); }
    });
    root.querySelector("#tmTestRrk")?.addEventListener("click", async () => {
      const url = root.querySelector("#tmRrkUrl")?.value?.trim();
      if (!url) { app().showToast?.("未配置精排地址，将自动使用相似度排序", "ok"); return; }
      try {
        await app().api("/api/tavern/vector/rerank", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url, key: root.querySelector("#tmRrkKey")?.value || "", model: root.querySelector("#tmRrkModel")?.value || "", query: "测试", documents: ["测试文档"] }),
        });
        app().showToast?.("Rerank 连通成功", "ok");
      } catch (e) { app().showToast?.("Rerank 测试失败：" + e.message, "err"); }
    });
    root.querySelector("#tmRunRecall")?.addEventListener("click", () => {
      M.recallQuery = root.querySelector("#tmRecallQ")?.value || "";
      M.recallResults = window.TavernEngine?.recallVectorMemories(mem, M.recallQuery, Number(chr.vector?.recall?.finalRecallCount || 5)) || [];
      app().rerender?.();
    });

    // Pillar 5: Routing & Rules
    const syncAsgn = async () => {
      const prev = S.state?.chronicle?.assignments || {};
      const nextAsgn = {
        ...prev,
        summary: root.querySelector("#tmAsgnSummary")?.value ?? prev.summary ?? "",
        resummary: root.querySelector("#tmAsgnResum")?.value ?? prev.resummary ?? "",
        summaryKey: root.querySelector("#tmSumRelayKey")?.value ?? prev.summaryKey ?? "",
        summaryModel: root.querySelector("#tmSumRelayModel")?.value ?? prev.summaryModel ?? "",
        resummaryKey: root.querySelector("#tmResumRelayKey")?.value ?? prev.resummaryKey ?? "",
        resummaryModel: root.querySelector("#tmResumRelayModel")?.value ?? prev.resummaryModel ?? "",
      };
      await app().saveStatePatch?.({ chronicle: { assignments: nextAsgn } });
      return nextAsgn;
    };
    root.querySelector("#tmAsgnSummary")?.addEventListener("change", async () => { await syncAsgn(); app().rerender?.(); });
    root.querySelector("#tmAsgnResum")?.addEventListener("change", async () => { await syncAsgn(); app().rerender?.(); });
    root.querySelector("#tmSaveAsgn")?.addEventListener("click", async () => {
      await syncAsgn();
      app().showToast?.("🔑 模型路由指派已保存", "ok");
    });
    root.querySelector("#tmAddLocalCh")?.addEventListener("click", async () => {
      const next = [...(chr.channels || []), { id: uid("ch"), name: "本机中转副渠道", url: "http://127.0.0.1:8787/v1", key: M.localKeys[0]?.key || "", model: getRelayModels()[0] || "", temperature: 0.25, maxTokens: 2048, timeoutSec: 120, reasoningEffort: "" }];
      await app().saveStatePatch?.({ chronicle: { channels: next } });
      app().rerender?.();
    });
    root.querySelector("#tmAddCustomCh")?.addEventListener("click", async () => {
      const next = [...(chr.channels || []), { id: uid("ch"), name: "自定义外部渠道", url: "https://api.openai.com/v1", key: "", model: "", temperature: 0.25, maxTokens: 2048, timeoutSec: 120, reasoningEffort: "" }];
      await app().saveStatePatch?.({ chronicle: { channels: next } });
      app().rerender?.();
    });
    root.querySelectorAll("[data-ch-pickkey]").forEach((sel) => {
      sel.onchange = () => {
        const ch = (chr.channels || []).find((x) => x.id === sel.dataset.chPickkey);
        if (ch && sel.value) { ch.key = sel.value; app().rerender?.(); }
      };
    });
    root.querySelectorAll("[data-ch-pickmod]").forEach((sel) => {
      sel.onchange = () => {
        const ch = (chr.channels || []).find((x) => x.id === sel.dataset.chPickmod);
        if (ch && sel.value) { ch.model = sel.value; app().rerender?.(); }
      };
    });
    root.querySelectorAll("[data-ch-f]").forEach((el) => {
      el.oninput = () => {
        const ch = (chr.channels || []).find((x) => x.id === el.dataset.id);
        if (ch) ch[el.dataset.chF] = el.type === "number" ? Number(el.value) : el.value;
      };
    });
    root.querySelectorAll("[data-ch-save]").forEach((b) => {
      b.onclick = async () => {
        await app().saveStatePatch?.({ chronicle: { channels: chr.channels || [] } });
        app().showToast?.("副渠道已保存", "ok");
      };
    });
    root.querySelectorAll("[data-ch-del]").forEach((b) => {
      b.onclick = async () => {
        const next = (chr.channels || []).filter((x) => x.id !== b.dataset.chDel);
        await app().saveStatePatch?.({ chronicle: { channels: next } });
        app().rerender?.();
      };
    });
    root.querySelectorAll("[data-ch-test]").forEach((b) => {
      b.onclick = async () => {
        const ch = (chr.channels || []).find((x) => x.id === b.dataset.chTest);
        if (!ch) return;
        try {
          const reply = await callChannelLlm(S, "summary", [{ role: "user", content: "请只回复：OK" }], ch);
          app().showToast?.(`渠道 [${ch.name}] 连通成功：${reply.slice(0, 24)}`, "ok");
        } catch (e) { app().showToast?.(`渠道测试失败：${e.message}`, "err"); }
      };
    });

    root.querySelector("#tmSaveRules")?.addEventListener("click", async () => {
      await app().saveStatePatch?.({
        chronicle: {
          autoSummaryEnabled: !!root.querySelector("#tmRAuto")?.checked,
          summaryOnlyMode: !!root.querySelector("#tmROnly")?.checked,
          verbosity: root.querySelector("#tmRVerb")?.value || "detailed",
          keepRecent: Math.max(0, Number(root.querySelector("#tmRKeep")?.value ?? 3)),
          leafBatchThreshold: Math.max(0, Number(root.querySelector("#tmRL0Th")?.value ?? 12)),
          leafKeepRecent: Math.max(0, Number(root.querySelector("#tmRL0Keep")?.value ?? 3)),
          resummaryThreshold: Math.max(0, Number(root.querySelector("#tmRL1Th")?.value ?? 6)),
          higherResummaryThreshold: Math.max(0, Number(root.querySelector("#tmRL2Th")?.value ?? 3)),
          injection: {
            sceneFocus: !!root.querySelector("#tmInjFocus")?.checked,
            protagonist: !!root.querySelector("#tmInjPg")?.checked,
            npcs: !!root.querySelector("#tmInjNpcs")?.checked,
            npcAffinity: !!root.querySelector("#tmInjAff")?.checked,
            knowledge: !!root.querySelector("#tmInjKnow")?.checked,
            items: !!root.querySelector("#tmInjItems")?.checked,
            scenes: !!root.querySelector("#tmInjScenes")?.checked,
            lifeDetails: !!root.querySelector("#tmInjLife")?.checked,
          },
          prompts: {
            summary: root.querySelector("#tmPrSum")?.value || "",
            resummary: root.querySelector("#tmPrResum")?.value || "",
            resummary2: root.querySelector("#tmPrResum2")?.value || "",
            jailbreak: root.querySelector("#tmPrJb")?.value || "",
            timeTag: root.querySelector("#tmPrTime")?.value || "",
            queryRewrite: root.querySelector("#tmPrQw")?.value || "",
          },
        },
      });
      app().showToast?.("◈ 星忆档案规则与提示词已保存", "ok");
    });
    root.querySelector("#tmResetPrompts")?.addEventListener("click", async () => {
      await app().saveStatePatch?.({ chronicle: { prompts: { summary: "", resummary: "", resummary2: "", jailbreak: "", timeTag: "", queryRewrite: "" } } });
      app().showToast?.("已恢复星忆档案默认原创模板", "ok");
      app().rerender?.();
    });
  }

  window.TavernMemory = {
    renderView,
    bindEvents,
    runAutoSummarizeIfNeeded,
    summarizeSingleFloor,
    checkAndAutoMerge,
  };
})();
