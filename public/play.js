/* ==========================================================================
   一起PLAY · 独立游戏陪玩域 (public/play.js — Clean Compact Edition)
   - Views: play (大厅) | play_skills (技能书) | play_memory (游戏记忆) | play_voice (语音设置)
   ========================================================================== */
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtTime = (ts) => (ts ? new Date(ts).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }) : "—");

  const MEM_CAT_COLOR = {
    "坐标地标": "#38bdf8",
    "阶段进度": "#fbbf24",
    "默契分工": "#34d399",
    "模组规则": "#f472b6",
    "通用": "#a78bfa",
  };

  const MOD_PRESET_CHIPS = {
    minecraft: [
      { name: "机械动力", aliases: "机械动力, create, 应力, 水车, 齿轮, 动力", desc: "工业齿轮传动、水车风车应力发电与自动化流水线" },
      { name: "暮色森林", aliases: "暮色森林, twilight, 娜迦, 巫妖, 冰雪女王, 九头蛇", desc: "进度锁Boss探险维度，按娜迦→巫妖→牛头人→九头蛇顺序攻略" },
      { name: "拔刀剑", aliases: "拔刀剑, slashblade, 耀魂, 刀魂, 斩击", desc: "连招斩击、耀魂锻造与高阶名刀养成" },
      { name: "灾变", aliases: "灾变, cataclysm, 焰魔, 利维坦, 远古遗魂", desc: "高难度Boss副本与强力遗物装备" },
      { name: "农夫乐事", aliases: "农夫乐事, farmersdelight, 厨锅, 砧板, 烹饪", desc: "农作物料理、厨锅烹煮与饱食增益" },
      { name: "应用能源AE2", aliases: "ae2, 应用能源, me网络, 存储元件, 分子装配室", desc: "ME数字化仓储网络与全自动合成终端" },
    ],
    terraria: [
      { name: "灾厄", aliases: "灾厄, calamity, 至尊灾厄, 吞噬者, 嘉登", desc: "大型Boss扩展与高难机制" },
      { name: "瑟银", aliases: "瑟银, thorium, 吟游诗人, 牧师", desc: "辅助职业与联机协作Boss" },
    ],
    rimworld: [
      { name: "原版拓展VE", aliases: "ve, 原版拓展, 派系拓展, 机械师拓展", desc: "扩展科技树、家具与派系事件" },
      { name: "边缘魔法", aliases: "边缘魔法, 魔法小人, 法师", desc: "殖民者觉醒魔法/武技职业对抗袭击" },
    ],
    stardew: [
      { name: "星露谷拓展SVE", aliases: "sve, 星露谷拓展, 拓展村", desc: "新增NPC、地图区域与剧情事件" },
    ],
  };

  async function api(url, opts = {}) {
    const r = await fetch(url, opts);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }

  const showToast = (msg, kind = "ok") => window.__RELAY_BRIDGE__?.toast?.(msg, kind);
  const rerender = () => window.__RELAY_BRIDGE__?.render?.();

  const P = {
    loaded: false,
    loading: false,
    data: null,
    browseGameId: "",
    browseSaveId: "",
    ttsSettings: null,
    ttsSvc: null,
    busy: false,
    skillSubTab: "both", // both | manual | learned
    skillBranch: "原版", // 原版 | 全部 | <modBranch>
    skillSearch: "",
    detectedMods: [],
    memCatFilter: "全部",
    showNewGame: false,
    showNewSave: false,
    showNewModBranch: false,
    modDraftName: "",
    modDraftAliases: "",
    modDraftDesc: "",
    showAddSkill: false,
    addSkillKind: "manual",
    lastLearned: null,
    lastSavedMem: null,
    openedSkills: [],
    audioUrl: "",
    voiceTestBusy: false,
    voiceTestAudioUrl: "",
  };

  async function loadAll(gameId = "", saveId = "", doRender = true) {
    if (P.loading) return;
    P.loading = true;
    try {
      const qs = new URLSearchParams();
      if (gameId) qs.set("gameId", gameId);
      if (saveId) qs.set("saveId", saveId);
      const q = qs.toString() ? `?${qs.toString()}` : "";
      const [pd, boot, sv] = await Promise.all([
        api(`/api/cognita/play/state${q}`),
        api("/api/cognita/bootstrap").catch(() => null),
        api("/api/cognita/services/status").catch(() => null),
      ]);
      P.data = pd;
      if (boot?.settings?.tts) P.ttsSettings = boot.settings.tts;
      if (sv?.services) P.ttsSvc = sv.services.find((s) => s.id === "tts") || null;
      P.loaded = true;
    } catch (e) {
      showToast("加载失败：" + e.message, "err");
    } finally {
      P.loading = false;
      if (doRender) rerender();
    }
  }

  async function refreshCurrentView() {
    await loadAll(P.browseGameId || P.data?.activeGameId || "", P.browseSaveId || P.data?.activeSaveId || "", true);
  }

  function getBrowseGame(pd) {
    const games = pd?.games || [];
    if (!games.length) return null;
    const gid = P.browseGameId || pd?.activeGameId || games[0].id;
    return games.find((x) => x.id === gid) || games[0];
  }

  /* ------------------------------------------------------------------------
     Compact Game & Save Selector Bars
     ------------------------------------------------------------------------ */
  function renderGameBar(games, selectedGame, { mode = "play", playingGameId = "", showCreate = true } = {}) {
    const isBrowse = mode === "browse";
    return `
      <div class="card" style="padding:10px 12px;display:grid;gap:8px;border-left:3px solid ${isBrowse ? "#38bdf8" : (selectedGame ? "#34d399" : "#64748b")}">
        <div class="tv-bar-wrap" style="justify-content:space-between;flex-wrap:wrap;gap:6px">
          <div class="tv-bar-wrap" style="gap:6px;flex-wrap:wrap">
            <strong style="font-size:13px;color:#e2e8f0;margin-right:2px">${isBrowse ? "查看游戏" : "选择游戏"}</strong>
            ${games.map((item) => {
              const on = Boolean(selectedGame && item.id === selectedGame.id);
              const isPlaying = Boolean(playingGameId && item.id === playingGameId);
              const styleOn = isBrowse
                ? "border-color:#38bdf8;background:rgba(56,189,248,0.18);color:#fff"
                : "border-color:#34d399;background:rgba(16,185,129,0.2);color:#fff";
              return `
                <button type="button" class="btn" data-pl-game="${esc(item.id)}" data-pl-mode="${mode}" data-pl-open="${!isBrowse && on ? "1" : "0"}"
                  style="padding:4px 11px;font-size:12px;${on ? styleOn : ""}">
                  ${esc(item.name)}
                  ${!isBrowse && on ? `<span style="color:#6ee7b7;font-size:10.5px;margin-left:4px">●</span>` : ""}
                  ${isBrowse && isPlaying ? `<span style="color:#6ee7b7;font-size:10px;margin-left:4px">游玩中</span>` : ""}
                </button>`;
            }).join("")}
          </div>
          <div class="tv-bar-wrap" style="gap:6px">
            ${!isBrowse && selectedGame ? `<button type="button" class="btn" id="plCloseGameBtn" style="padding:3px 10px;font-size:11.5px;color:#fda4af;border-color:rgba(253,164,175,0.4)">关闭游戏</button>` : ""}
            ${!isBrowse && !selectedGame ? `<span class="muted" style="font-size:11.5px">未开玩 · 小屋待机</span>` : ""}
            ${showCreate ? `<button type="button" class="btn" id="plToggleNewGame" style="padding:3px 10px;font-size:11.5px">${P.showNewGame ? "收起" : "+ 游戏"}</button>` : ""}
          </div>
        </div>

        ${showCreate && P.showNewGame ? `
          <div style="padding:9px;border-radius:8px;background:rgba(15,23,42,0.6);border:1px solid rgba(56,189,248,0.25);display:grid;gap:8px">
            <div class="tv-grid-3">
              <input id="plNewName" class="tv-input" placeholder="游戏名称（如：饥荒）" />
              <input id="plNewEn" class="tv-input" placeholder="英文名（可选）" />
              <input id="plNewCat" class="tv-input" value="沙盒生存" placeholder="分类" />
            </div>
            <div class="tv-bar-wrap" style="gap:8px">
              <input id="plNewDesc" class="tv-input" style="flex:1" placeholder="一句话简介（可选）" />
              <button type="button" class="btn pri" id="plCreateGameBtn" style="padding:4px 12px">创建</button>
            </div>
          </div>` : ""}
      </div>`;
  }

  function renderSaveBar(activeGame, activeSave) {
    if (!activeGame) return "";
    const saves = activeGame.saves || [];
    return `
      <div class="card" style="padding:9px 12px;display:grid;gap:8px;border-left:3px solid #a855f7">
        <div class="tv-bar-wrap" style="justify-content:space-between;flex-wrap:wrap;gap:6px">
          <div class="tv-bar-wrap" style="gap:6px;flex-wrap:wrap">
            <strong style="font-size:12.5px;color:#d8b4fe;margin-right:2px">存档</strong>
            ${saves.map((sv) => {
              const on = activeSave && sv.id === activeSave.id;
              return `
                <span style="display:inline-flex;align-items:center;gap:2px">
                  <button type="button" class="btn" data-pl-save="${esc(sv.id)}"
                    style="padding:3px 10px;font-size:12px;${on ? "border-color:#c084fc;background:rgba(168,85,247,0.22);color:#fff" : ""}">
                    ${esc(sv.name)} <span class="muted" style="font-size:10.5px">(${(sv.ledger || []).length})</span>
                  </button>
                  ${saves.length > 1 ? `<button type="button" class="btn" data-pl-savedel="${esc(sv.id)}" title="删除存档" style="padding:2px 5px;font-size:10px;color:#fda4af">✕</button>` : ""}
                </span>`;
            }).join("")}
          </div>
          <div class="tv-bar-wrap" style="gap:8px">
            ${activeSave?.modpack ? `<span class="muted" style="font-size:11.5px;max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(activeSave.modpack)}</span>` : ""}
            <button type="button" class="btn" id="plToggleNewSave" style="padding:3px 10px;font-size:11.5px;color:#d8b4fe">${P.showNewSave ? "收起" : "+ 存档"}</button>
          </div>
        </div>

        ${P.showNewSave ? `
          <div style="display:grid;grid-template-columns:180px 1fr auto;gap:8px;align-items:center;padding-top:4px">
            <input id="plNewSaveName" class="tv-input" placeholder="存档/整合包名（如：冰与火之歌）" />
            <input id="plNewSaveMod" class="tv-input" placeholder="模组规则简介（如：火龙冰龙模组，前期绕开龙巢）" />
            <button type="button" class="btn pri" id="plCreateSaveBtn" style="padding:4px 12px">创建存档</button>
          </div>` : ""}
      </div>`;
  }

  /* ------------------------------------------------------------------------
     View 1: play — 游戏大厅
     ------------------------------------------------------------------------ */
  function viewPlayHome() {
    if (!P.loaded) { loadAll(); return `<div class="empty"><span class="spin"></span> 加载中…</div>`; }
    const pd = P.data || {};
    const games = pd.games || [];
    const g = pd.activeGameId ? (games.find((x) => x.id === pd.activeGameId) || null) : null;
    const sv = g ? ((g.saves || []).find((x) => x.id === g.activeSaveId) || (g.saves || [])[0] || null) : null;
    const pSet = pd.settings || {};
    const logs = pd.recentLogs || [];
    const ledger = sv?.ledger || [];
    const mb = pd.mainBrainPreview || null;
    const activeMods = sv?.activeMods?.length ? sv.activeMods : (P.detectedMods || []);

    return `
      <div style="display:grid;gap:10px">
        ${renderGameBar(games, g, { mode: "play", playingGameId: pd.activeGameId || "", showCreate: true })}
        ${g ? renderSaveBar(g, sv) : ""}

        ${g && sv ? `
          <div style="display:grid;grid-template-columns:minmax(360px,1.4fr) minmax(240px,0.75fr);gap:10px;align-items:start">
            <div class="card" style="padding:12px;display:grid;gap:10px">
              <div class="tv-bar-wrap" style="justify-content:space-between;flex-wrap:wrap;gap:6px">
                <div class="tv-bar-wrap" style="gap:8px;flex-wrap:wrap">
                  <strong style="font-size:14.5px;color:#fff">《${esc(g.name)}》· ${esc(sv.name)}</strong>
                  <span class="tv-tag" style="font-size:10.5px;color:#d8b4fe">原版${activeMods.length ? ` + ${esc(activeMods.join(" + "))}` : ""}</span>
                  <span class="tv-tag" style="font-size:10.5px;color:#6ee7b7">${mb?.recentRounds || 30} 轮同脑</span>
                </div>
                <div class="tv-bar-wrap" style="gap:10px">
                  <label class="tv-chk" style="font-size:11.5px;color:#34d399"><input type="checkbox" id="plAutoLearn" ${pSet.autoLearn !== false ? "checked" : ""} /> 边玩边学</label>
                  <label class="tv-chk" style="font-size:11.5px;color:#f472b6"><input type="checkbox" id="plAutoVoice" ${pSet.autoVoice !== false ? "checked" : ""} /> 语音播报</label>
                  <label class="tv-chk" style="font-size:11.5px;color:#7dd3fc"><input type="checkbox" id="plRealtimeSync" ${pSet.realtimeSyncMainBrain !== false ? "checked" : ""} /> 同步主脑</label>
                </div>
              </div>

              <div style="display:grid;grid-template-columns:1fr auto auto;gap:8px">
                <input id="plInput" class="tv-input" placeholder="说战局、报坐标或教技巧…" />
                <button type="button" class="btn" id="plCaptureSend" ${P.busy ? "disabled" : ""}>${P.busy ? "看屏…" : "截屏看画面"}</button>
                <button type="button" class="btn pri" id="plTextSend" ${P.busy ? "disabled" : ""}>${P.busy ? "思考…" : "发送"}</button>
              </div>

              ${P.openedSkills?.length ? `
                <div class="tv-bar-wrap" style="gap:5px;flex-wrap:wrap;font-size:11px">
                  <span class="muted">本轮调用：</span>
                  ${P.openedSkills.map((sk) => `<span class="tv-tag" style="font-size:10px;color:${sk.kind === "learned" ? "#6ee7b7" : "#7dd3fc"}">${esc(sk.name)}</span>`).join("")}
                </div>` : ""}

              ${P.lastLearned ? `<div style="padding:7px 10px;border-radius:6px;background:rgba(52,211,153,0.12);border:1px solid rgba(52,211,153,0.35);font-size:12px;color:#6ee7b7">新学技巧：<strong>${esc(P.lastLearned.name || P.lastLearned.trigger)}</strong> — ${esc(P.lastLearned.tip)}</div>` : ""}
              ${P.lastSavedMem ? `<div style="padding:7px 10px;border-radius:6px;background:rgba(168,85,247,0.12);border:1px solid rgba(168,85,247,0.35);font-size:12px;color:#d8b4fe">已记存档：[${esc(P.lastSavedMem.category)}] ${esc(P.lastSavedMem.text)}</div>` : ""}
              ${P.audioUrl ? `<audio controls autoplay src="${esc(P.audioUrl)}" style="width:100%;height:32px"></audio>` : ""}

              <div style="display:grid;gap:6px;max-height:380px;overflow-y:auto">
                ${logs.slice(-12).reverse().map((lg) => `
                  <div class="tv-ledger-item" style="padding:7px 10px;font-size:12.5px;border-left:3px solid ${lg.role === "assistant" ? "#34d399" : "#38bdf8"}">
                    <div class="tv-bar-wrap" style="justify-content:space-between;font-size:10.5px;color:#94a3b8">
                      <span>${lg.role === "assistant" ? "小鲸鱼" : "主人"}</span>
                      <span>${fmtTime(lg.at)}</span>
                    </div>
                    <div style="color:#f8fafc;margin-top:2px">${esc(lg.text)}</div>
                    ${lg.screenSummary ? `<div class="muted" style="font-size:11px;margin-top:2px">画面：${esc(lg.screenSummary)}</div>` : ""}
                  </div>`).join("") || `<div class="muted" style="padding:28px;text-align:center;font-size:12px">发一句战局或点「截屏看画面」即可开玩。</div>`}
              </div>
            </div>

            <div style="display:grid;gap:10px">
              <div class="card" style="padding:11px;display:grid;gap:8px">
                <div class="tv-bar-wrap" style="justify-content:space-between">
                  <strong style="font-size:13px">技能书</strong>
                  <button type="button" class="btn" data-pl-go="play_skills" style="padding:2px 8px;font-size:11px">管理 →</button>
                </div>
                <div class="muted" style="font-size:12px">技能 ${(g.manualSkills || []).length} · 自学 ${(g.learnedSkills || []).length} · 模组分支 ${(g.modBranches || []).length}</div>
              </div>

              <div class="card" style="padding:11px;display:grid;gap:7px">
                <div class="tv-bar-wrap" style="justify-content:space-between">
                  <strong style="font-size:13px">当前存档笔记 (${ledger.length})</strong>
                  <button type="button" class="btn" data-pl-go="play_memory" style="padding:2px 8px;font-size:11px">记忆 →</button>
                </div>
                ${ledger.slice(0, 5).map((m) => `
                  <div style="font-size:11.5px;color:#cbd5e1;padding:4px 7px;border-radius:6px;background:rgba(15,23,42,0.5);border-left:2px solid ${MEM_CAT_COLOR[m.category] || "#a78bfa"}">
                    <span style="color:${MEM_CAT_COLOR[m.category] || "#a78bfa"};margin-right:4px">[${esc(m.category || "通用")}]</span>${esc(m.text)}
                  </div>`).join("") || `<div class="muted" style="font-size:11.5px">暂无存档笔记</div>`}
              </div>

              <div class="card" style="padding:11px;display:flex;justify-content:space-between;align-items:center">
                <span class="muted" style="font-size:12px">回复：仅 TTS 语音</span>
                <button type="button" class="btn" data-pl-go="play_voice" style="padding:2px 8px;font-size:11px">语音测试 →</button>
              </div>
            </div>
          </div>
        ` : `<div class="card" style="padding:28px;text-align:center;color:#94a3b8;font-size:13px">当前未打开游戏，点击上方任意游戏即可开始陪玩。</div>`}
      </div>`;
  }

  /* ------------------------------------------------------------------------
     View 2: play_skills — 技能书
     ------------------------------------------------------------------------ */
  function renderSkillCard(sk, kind) {
    const isLearned = kind === "learned";
    const br = sk.modBranch && sk.modBranch !== "原版" ? sk.modBranch : "原版";
    const brCol = br === "原版" ? "#7dd3fc" : "#f472b6";
    return `
      <div class="tv-ledger-item" style="display:grid;gap:4px;border-left:3px solid ${isLearned ? "#34d399" : "#38bdf8"};padding:8px 10px">
        <div class="tv-bar-wrap" style="justify-content:space-between;gap:6px;flex-wrap:wrap">
          <div class="tv-bar-wrap" style="gap:5px;flex-wrap:wrap">
            <span class="tv-tag" style="font-size:10px;color:${brCol};border-color:${brCol}55">${esc(br)}</span>
            <strong style="color:#fff;font-size:12.5px">${esc(sk.name || sk.trigger)}</strong>
            ${isLearned ? `<span class="tv-tag" style="font-size:10px;color:#fde68a">x${sk.mastery || 1}</span>` : ""}
          </div>
          <div class="tv-bar-wrap" style="gap:4px">
            ${isLearned ? `<button type="button" class="btn" style="padding:1px 6px;font-size:10px;color:#6ee7b7" data-pl-skm="${esc(sk.id)}">+1</button>` : ""}
            ${isLearned ? `<button type="button" class="btn" style="padding:1px 6px;font-size:10px;color:#7dd3fc" data-pl-skp="${esc(sk.id)}">升固定</button>` : ""}
            <button type="button" class="btn" style="padding:1px 6px;font-size:10px;color:#fda4af" data-pl-skd="${kind}:${esc(sk.id)}">删</button>
          </div>
        </div>
        <div style="color:#e2e8f0;font-size:12px;line-height:1.45">${esc(sk.tip)}</div>
        ${sk.doneWhen ? `<div style="font-size:11px;color:#fde68a">验收：${esc(sk.doneWhen)}</div>` : ""}
        ${sk.avoid ? `<div style="font-size:11px;color:#fda4af">避坑：${esc(sk.avoid)}</div>` : ""}
        ${sk.contentMd ? `
          <details>
            <summary class="muted" style="cursor:pointer;font-size:10.5px">详细要点</summary>
            <pre style="margin:5px 0 0;padding:7px;border-radius:6px;background:rgba(2,6,23,0.6);color:#cbd5e1;font-size:11px;white-space:pre-wrap;line-height:1.45;font-family:inherit">${esc(sk.contentMd)}</pre>
          </details>` : ""}
      </div>`;
  }

  function viewPlaySkills() {
    if (!P.loaded) { loadAll(); return `<div class="empty"><span class="spin"></span> 加载中…</div>`; }
    const pd = P.data || {};
    const games = pd.games || [];
    const g = getBrowseGame(pd);
    const modBranches = Array.isArray(g?.modBranches) ? g.modBranches : [];
    const validBranches = ["原版", ...modBranches, "全部"];
    const curBranch = validBranches.includes(P.skillBranch) ? P.skillBranch : "原版";
    const qSk = String(P.skillSearch || "").trim().toLowerCase();
    const matchSk = (s) => {
      const br = s.modBranch && s.modBranch !== "原版" ? s.modBranch : "原版";
      if (curBranch !== "全部" && br !== curBranch) return false;
      if (!qSk) return true;
      return `${br} ${s.name || ""} ${s.trigger || ""} ${s.doneWhen || ""} ${s.tip || ""} ${s.avoid || ""}`.toLowerCase().includes(qSk);
    };
    const manualAll = g?.manualSkills || [];
    const learnedAll = g?.learnedSkills || [];
    const manualSkills = manualAll.filter(matchSk);
    const learnedSkills = learnedAll.filter(matchSk);
    const countBr = (name) => ({
      m: manualAll.filter((s) => (s.modBranch || "原版") === name).length,
      l: learnedAll.filter((s) => (s.modBranch || "原版") === name).length,
    });
    const vCnt = countBr("原版");

    return `
      <div style="display:grid;gap:10px">
        ${renderGameBar(games, g, { mode: "browse", playingGameId: pd.activeGameId || "", showCreate: true })}

        ${g ? `
          <div class="card" style="padding:12px;display:grid;gap:10px">
            <!-- Row 1: View Tabs + Actions -->
            <div class="tv-bar-wrap" style="justify-content:space-between;flex-wrap:wrap;gap:6px">
              <div class="tv-subtabs">
                <button type="button" class="btn ${P.skillSubTab === "both" ? "pri" : ""}" data-pl-skview="both">双栏</button>
                <button type="button" class="btn ${P.skillSubTab === "manual" ? "pri" : ""}" data-pl-skview="manual">技能书</button>
                <button type="button" class="btn ${P.skillSubTab === "learned" ? "pri" : ""}" data-pl-skview="learned">自主学习技能书</button>
              </div>
              <div class="tv-bar-wrap" style="gap:6px;flex-wrap:wrap">
                <input id="plSkillSearch" class="tv-input" style="width:180px;height:30px;font-size:12px" value="${esc(P.skillSearch || "")}" placeholder="搜索关键词…" />
                <input type="file" id="plMdFileInput" accept=".md,.txt,text/markdown" style="display:none" />
                <button type="button" class="btn" id="plImportMdBtn" style="padding:3px 9px;font-size:11.5px">导入 .md</button>
                ${g.id === "minecraft" ? `<button type="button" class="btn" id="plSyncNumenMc" style="padding:3px 9px;font-size:11.5px;color:#6ee7b7">同步 MC</button>` : ""}
                <button type="button" class="btn" id="plToggleAddSkill" style="padding:3px 9px;font-size:11.5px">${P.showAddSkill ? "收起" : "+ 录入"}</button>
                <button type="button" class="btn pri" id="plGenSkills" style="padding:3px 9px;font-size:11.5px" ${P.busy ? "disabled" : ""}>AI 生成</button>
                <button type="button" class="btn" id="plManualLearn" style="padding:3px 9px;font-size:11.5px" ${P.busy ? "disabled" : ""}>复盘学习</button>
              </div>
            </div>

            <!-- Row 2: Vanilla + Mod Branches -->
            <div class="tv-bar-wrap" style="gap:6px;flex-wrap:wrap;padding:7px 9px;border-radius:8px;background:rgba(15,23,42,0.5)">
              <button type="button" class="btn ${curBranch === "原版" ? "pri" : ""}" style="padding:3px 10px;font-size:11.5px" data-pl-skbr="原版">原版 (${vCnt.m}/${vCnt.l})</button>
              ${modBranches.map((mbName) => {
                const c = countBr(mbName);
                const on = curBranch === mbName;
                return `<button type="button" class="btn ${on ? "pri" : ""}" style="padding:3px 10px;font-size:11.5px;${on ? "" : "color:#f9a8d4;border-color:rgba(244,114,182,0.35)"}" data-pl-skbr="${esc(mbName)}">${esc(mbName)} (${c.m}/${c.l})</button>`;
              }).join("")}
              <button type="button" class="btn ${curBranch === "全部" ? "pri" : ""}" style="padding:3px 9px;font-size:11px" data-pl-skbr="全部">全部</button>
              <button type="button" class="btn ${P.showNewModBranch ? "pri" : ""}" id="plAddModBranchBtn" style="padding:3px 10px;font-size:11.5px;${P.showNewModBranch ? "" : "color:#d8b4fe;border-color:rgba(168,85,247,0.4)"}">${P.showNewModBranch ? "收起" : "+ 模组分支"}</button>
              ${curBranch !== "原版" && curBranch !== "全部" ? `<button type="button" class="btn" id="plDelCurModBranch" style="padding:3px 8px;font-size:11px;color:#fda4af">删分支</button>` : ""}
            </div>

            ${curBranch !== "原版" && curBranch !== "全部" && g.modBranchMeta?.[curBranch] ? `
              <div class="tv-bar-wrap" style="gap:8px;flex-wrap:wrap;font-size:11.5px;padding:6px 10px;border-radius:6px;background:rgba(244,114,182,0.07)">
                ${g.modBranchMeta[curBranch].desc ? `<span class="muted">${esc(g.modBranchMeta[curBranch].desc)}</span>` : ""}
                <span class="muted">识别词：${(g.modBranchMeta[curBranch].aliases || [curBranch]).map((a) => `<span class="tv-tag" style="font-size:10px;margin-right:3px">${esc(a)}</span>`).join("")}</span>
              </div>` : ""}

            ${P.showNewModBranch ? `
              <div style="padding:12px;border-radius:8px;background:rgba(88,28,135,0.18);border:1px solid rgba(192,132,252,0.4);display:grid;gap:10px">
                ${(MOD_PRESET_CHIPS[g.id] || []).length ? `
                  <div class="tv-bar-wrap" style="gap:6px;flex-wrap:wrap">
                    <span class="muted" style="font-size:11px">快选：</span>
                    ${(MOD_PRESET_CHIPS[g.id] || []).map((p, idx) => `<button type="button" class="btn" data-pl-modpreset="${idx}" style="padding:3px 9px;font-size:11px;color:#e9d5ff;border-color:rgba(192,132,252,0.35)">+ ${esc(p.name)}</button>`).join("")}
                  </div>` : ""}
                <div class="tv-grid-2" style="gap:8px">
                  <input id="plModNameInp" class="tv-input" value="${esc(P.modDraftName || "")}" placeholder="模组/整合包名（如：机械动力）" />
                  <input id="plModAliasInp" class="tv-input" value="${esc(P.modDraftAliases || "")}" placeholder="自动识别词（逗号分隔，如：机械动力, create, 应力）" />
                </div>
                <div class="tv-bar-wrap" style="gap:8px;flex-wrap:wrap">
                  <input id="plModDescInp" class="tv-input" style="flex:1;min-width:200px" value="${esc(P.modDraftDesc || "")}" placeholder="玩法特色（可选，用于 AI 生成攻略）" />
                  <button type="button" class="btn" id="plCreateModOnlyBtn" ${P.busy ? "disabled" : ""}>仅创建</button>
                  <button type="button" class="btn pri" id="plCreateModAndGenBtn" ${P.busy ? "disabled" : ""}>${P.busy ? "生成中…" : "创建并 AI 生成攻略"}</button>
                </div>
              </div>` : ""}

            ${P.showAddSkill ? `
              <div style="padding:10px;border-radius:8px;background:rgba(15,23,42,0.6);border:1px solid rgba(56,189,248,0.25);display:grid;gap:8px">
                <div class="tv-grid-3">
                  <select id="plSkKind" class="tv-input">
                    <option value="manual" ${P.addSkillKind === "manual" ? "selected" : ""}>写入：技能书</option>
                    <option value="learned" ${P.addSkillKind === "learned" ? "selected" : ""}>写入：自主学习技能书</option>
                  </select>
                  <select id="plSkBranch" class="tv-input">
                    <option value="原版" ${curBranch === "原版" || curBranch === "全部" ? "selected" : ""}>分支：原版</option>
                    ${modBranches.map((mbName) => `<option value="${esc(mbName)}" ${curBranch === mbName ? "selected" : ""}>分支：${esc(mbName)}</option>`).join("")}
                  </select>
                  <input id="plSkName" class="tv-input" placeholder="技能名称" />
                </div>
                <div class="tv-grid-3">
                  <input id="plSkTrigger" class="tv-input" placeholder="触发场景" />
                  <input id="plSkDone" class="tv-input" placeholder="验收标准（可选）" />
                  <input id="plSkAvoid" class="tv-input" placeholder="避坑点（可选）" />
                </div>
                <div class="tv-bar-wrap" style="gap:8px">
                  <input id="plSkTip" class="tv-input" style="flex:1" placeholder="具体做法…" />
                  <button type="button" class="btn pri" id="plSaveSkillBtn">保存</button>
                </div>
              </div>` : ""}

            <div style="display:grid;grid-template-columns:${P.skillSubTab === "both" ? "1fr 1fr" : "1fr"};gap:10px;align-items:start">
              ${P.skillSubTab !== "learned" ? `
                <div style="display:grid;gap:7px">
                  <strong style="color:#7dd3fc;font-size:13px">技能书 · ${esc(curBranch)} (${manualSkills.length})</strong>
                  <div style="display:grid;gap:6px;max-height:60vh;overflow-y:auto">
                    ${manualSkills.map((sk) => renderSkillCard(sk, "manual")).join("") || `<div class="muted" style="padding:20px;text-align:center;font-size:12px">暂无技能</div>`}
                  </div>
                </div>` : ""}

              ${P.skillSubTab !== "manual" ? `
                <div style="display:grid;gap:7px">
                  <strong style="color:#6ee7b7;font-size:13px">自主学习技能书 · ${esc(curBranch)} (${learnedSkills.length})</strong>
                  <div style="display:grid;gap:6px;max-height:60vh;overflow-y:auto">
                    ${learnedSkills.map((sk) => renderSkillCard(sk, "learned")).join("") || `<div class="muted" style="padding:20px;text-align:center;font-size:12px">游玩时会自动记录学到的技巧</div>`}
                  </div>
                </div>` : ""}
            </div>
          </div>
        ` : ""}
      </div>`;
  }

  /* ------------------------------------------------------------------------
     View 3: play_memory — 游戏记忆
     ------------------------------------------------------------------------ */
  function viewPlayMemory() {
    if (!P.loaded) { loadAll(); return `<div class="empty"><span class="spin"></span> 加载中…</div>`; }
    const pd = P.data || {};
    const games = pd.games || [];
    const g = getBrowseGame(pd);
    const sv = g ? ((g.saves || []).find((x) => x.id === (P.browseSaveId || g.activeSaveId)) || (g.saves || [])[0] || null) : null;
    const pSet = pd.settings || {};
    const mb = pd.mainBrainPreview || { activeBeliefsCount: 0, topEmotions: [], saveEvents: [] };
    const allLedger = sv?.ledger || [];
    const cats = ["全部", ...(pd.memoryCategories || ["坐标地标", "阶段进度", "默契分工", "模组规则", "通用"])];
    const filteredLedger = P.memCatFilter === "全部" ? allLedger : allLedger.filter((m) => (m.category || "通用") === P.memCatFilter);

    return `
      <div style="display:grid;gap:10px">
        ${renderGameBar(games, g, { mode: "browse", playingGameId: pd.activeGameId || "", showCreate: false })}
        ${renderSaveBar(g, sv)}

        <!-- Slim Shared-Brain Bar -->
        <div class="card" style="padding:9px 12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;border-left:3px solid #38bdf8">
          <div class="tv-bar-wrap" style="gap:12px;flex-wrap:wrap">
            <label class="tv-chk" style="font-size:12px;color:#7dd3fc"><input type="checkbox" id="plCarryMain" ${pSet.carryMainMemory !== false ? "checked" : ""} /> 携带主记忆(${mb.activeBeliefsCount})</label>
            <label class="tv-chk" style="font-size:12px;color:#f9a8d4"><input type="checkbox" id="plCarryPriv" ${pSet.carryPrivateRecent !== false ? "checked" : ""} /> 衔接私聊</label>
            <label class="tv-chk" style="font-size:12px;color:#6ee7b7"><input type="checkbox" id="plSyncMain" ${pSet.realtimeSyncMainBrain !== false ? "checked" : ""} /> 实时入主脑向量库</label>
          </div>
          <button type="button" class="btn" id="plGoCognitaMem" style="padding:3px 10px;font-size:11.5px">总记忆库 →</button>
        </div>

        ${g && sv ? `
          <div style="display:grid;grid-template-columns:1.1fr 0.9fr;gap:10px;align-items:start">
            <div class="card" style="padding:12px;display:grid;gap:9px">
              <div class="tv-bar-wrap" style="justify-content:space-between">
                <strong style="font-size:13.5px;color:#fff">「${esc(sv.name)}」存档档案 (${allLedger.length})</strong>
                <div class="tv-bar-wrap" style="gap:4px">
                  ${cats.map((c) => `<button type="button" class="btn ${P.memCatFilter === c ? "pri" : ""}" style="padding:1px 7px;font-size:10.5px" data-pl-memf="${esc(c)}">${esc(c)}</button>`).join("")}
                </div>
              </div>
              <div style="display:grid;grid-template-columns:96px 1fr auto;gap:6px">
                <select id="plMemCat" class="tv-input" style="font-size:12px">
                  <option value="坐标地标">坐标地标</option>
                  <option value="阶段进度">阶段进度</option>
                  <option value="模组规则">模组规则</option>
                  <option value="默契分工">默契分工</option>
                  <option value="通用">通用</option>
                </select>
                <input id="plMemInp" class="tv-input" placeholder="记坐标、进度或模组规则…" />
                <button type="button" class="btn pri" id="plAddMemBtn" style="padding:4px 12px">记录</button>
              </div>
              <div style="display:grid;gap:5px;max-height:52vh;overflow-y:auto">
                ${filteredLedger.map((m) => {
                  const cat = m.category || "通用";
                  const col = MEM_CAT_COLOR[cat] || "#a78bfa";
                  return `
                    <div class="tv-ledger-item" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 9px;font-size:12px;border-left:3px solid ${col}">
                      <div><span class="tv-tag" style="font-size:10px;color:${col};margin-right:5px">${esc(cat)}</span><span style="color:#f8fafc">${esc(m.text)}</span></div>
                      <button type="button" class="btn" style="padding:1px 6px;font-size:10.5px;color:#fda4af" data-pl-memd="${esc(m.id)}">删</button>
                    </div>`;
                }).join("") || `<div class="muted" style="padding:22px;text-align:center;font-size:12px">暂无记录</div>`}
              </div>
            </div>

            <div class="card" style="padding:12px;display:grid;gap:9px">
              <div class="tv-bar-wrap" style="justify-content:space-between">
                <strong style="font-size:13.5px;color:#fff">实时同步主脑记录 (${(mb.saveEvents || []).length})</strong>
                <span class="tv-tag" style="font-size:10px;color:#6ee7b7">游戏·${esc(g.name)}/${esc(sv.name)}</span>
              </div>
              <div style="display:grid;gap:5px;max-height:56vh;overflow-y:auto">
                ${(mb.saveEvents || []).map((ev) => `
                  <div class="tv-ledger-item" style="padding:7px 9px;font-size:12px;border-left:3px solid ${ev.role === "assistant" ? "#34d399" : "#38bdf8"}">
                    <div class="tv-bar-wrap" style="justify-content:space-between;font-size:10px;color:#94a3b8">
                      <span>${esc(ev.author)}</span>
                      <span>${fmtTime(ev.at)}</span>
                    </div>
                    <div style="color:#e2e8f0;margin-top:2px">${esc(ev.text)}</div>
                  </div>`).join("") || `<div class="muted" style="padding:22px;text-align:center;font-size:12px">开玩后实时同步到这里</div>`}
              </div>
            </div>
          </div>
        ` : ""}
      </div>`;
  }

  /* ------------------------------------------------------------------------
     View 4: play_voice — 语音设置
     ------------------------------------------------------------------------ */
  function viewPlayVoice() {
    if (!P.loaded) { loadAll(); return `<div class="empty"><span class="spin"></span> 加载中…</div>`; }
    const tts = P.ttsSettings || {};
    const svc = P.ttsSvc || null;

    return `
      <div class="card" style="padding:14px;display:grid;gap:12px;border-left:3px solid #f472b6">
        <div class="tv-bar-wrap" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
          <div class="tv-bar-wrap" style="gap:8px">
            <strong style="font-size:15px;color:#fff">游戏语音设置</strong>
            <span class="tv-tag" style="color:#f9a8d4;border-color:rgba(244,114,182,0.45)">锁定：仅 TTS 语音</span>
          </div>
          <button type="button" class="btn" id="plGoCognitaTts" style="padding:3px 10px;font-size:11.5px">核配置修改接口 →</button>
        </div>

        <div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center">
          <input id="plVoiceTestTxt" class="tv-input" value="${esc(tts.gameTestText || "主人小心后面有苦力怕！快往左边跳！")}" placeholder="输入测试台词…" />
          <button type="button" class="btn pri" id="plVoiceTestBtn" style="padding:6px 16px" ${P.voiceTestBusy ? "disabled" : ""}>${P.voiceTestBusy ? "合成中…" : "测试语音"}</button>
        </div>
        ${P.voiceTestAudioUrl ? `<audio controls autoplay src="${esc(P.voiceTestAudioUrl)}" style="width:100%;height:34px"></audio>` : ""}

        <div class="tv-grid-2" style="gap:10px">
          <div style="padding:11px;border-radius:8px;background:rgba(15,23,42,0.5);display:grid;gap:8px">
            <label class="tv-chk"><input type="checkbox" id="plVoiceEnabled" ${tts.gameVoiceEnabled !== false ? "checked" : ""} /> 回复后自动播报语音</label>
            <div class="tv-bar-wrap" style="gap:8px">
              <span class="muted" style="font-size:12px">单句字数上限</span>
              <input id="plVoiceMaxChars" type="number" min="20" max="140" class="tv-input" style="width:90px" value="${esc(tts.gameVoiceMaxChars ?? 60)}" />
              <button type="button" class="btn pri" id="plSaveVoiceBtn" style="padding:4px 12px">保存</button>
            </div>
          </div>

          <div style="padding:11px;border-radius:8px;background:rgba(15,23,42,0.5);display:grid;gap:8px">
            <div class="tv-bar-wrap" style="justify-content:space-between">
              <span class="muted" style="font-size:12px">音色：<strong style="color:#7dd3fc">${esc(tts.voice || "xiaojingyu")}</strong></span>
              <span class="tv-tag" style="color:${svc?.online ? "#34d399" : "#fbbf24"}">${svc?.online ? `在线 :${svc.port}` : "离线"}</span>
            </div>
            <div class="tv-bar-wrap" style="gap:6px">
              <button type="button" class="btn pri" style="padding:3px 10px;font-size:11.5px" id="plStartTtsSvc" ${(!svc?.exists || svc?.online) ? "disabled" : ""}>启动 TTS</button>
              <button type="button" class="btn" style="padding:3px 10px;font-size:11.5px;color:#fda4af" id="plStopTtsSvc" ${!(svc?.managed || svc?.online) ? "disabled" : ""}>停止</button>
              <button type="button" class="btn" style="padding:3px 10px;font-size:11.5px" id="plRefreshTtsSvc">刷新</button>
            </div>
          </div>
        </div>
      </div>`;
  }

  /* ------------------------------------------------------------------------
     Event Binding
     ------------------------------------------------------------------------ */
  function onAfterRender(viewId, root) {
    if (!root || !P.loaded) return;
    const isBrowseView = viewId === "play_skills" || viewId === "play_memory";
    const browseG = isBrowseView ? getBrowseGame(P.data) : null;
    const curGid = isBrowseView ? (browseG?.id || "") : (P.data?.activeGameId || "");
    const curSid = isBrowseView
      ? (P.browseSaveId || browseG?.activeSaveId || browseG?.saves?.[0]?.id || "")
      : (P.data?.activeSave?.id || P.data?.activeSaveId || "");

    root.querySelectorAll("[data-pl-go]").forEach((el) => {
      el.onclick = () => window.__RELAY_BRIDGE__?.navigate?.(el.dataset.plGo);
    });
    root.querySelector("#plGoCognitaMem")?.addEventListener("click", () => window.__RELAY_BRIDGE__?.enterRealmPortal?.("cognita_memory"));

    const closeGameNow = async () => {
      P.lastLearned = null; P.lastSavedMem = null; P.openedSkills = []; P.detectedMods = [];
      P.data = await api("/api/cognita/play/close", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      showToast("已关闭游戏，大肥鱼已回到小屋", "ok");
      rerender();
    };
    root.querySelector("#plCloseGameBtn")?.addEventListener("click", closeGameNow);
    root.querySelectorAll("[data-pl-game]").forEach((btn) => {
      btn.onclick = async () => {
        const gid = btn.dataset.plGame;
        if (btn.dataset.plMode === "browse") {
          P.browseGameId = gid; P.browseSaveId = "";
          await loadAll(gid, "", true);
          return;
        }
        if (btn.dataset.plOpen === "1") { await closeGameNow(); return; }
        P.lastLearned = null; P.lastSavedMem = null; P.openedSkills = []; P.detectedMods = [];
        P.browseGameId = gid; P.browseSaveId = "";
        P.data = await api("/api/cognita/play/select", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: gid }) });
        showToast(`已打开《${P.data?.activeGame?.name || ""}》`, "ok");
        rerender();
      };
    });

    root.querySelector("#plToggleNewGame")?.addEventListener("click", () => { P.showNewGame = !P.showNewGame; rerender(); });
    root.querySelector("#plCreateGameBtn")?.addEventListener("click", async () => {
      const name = (root.querySelector("#plNewName")?.value || "").trim();
      if (!name) { showToast("请输入游戏名称", "err"); return; }
      const r = await api("/api/cognita/play/game/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          enName: (root.querySelector("#plNewEn")?.value || "").trim(),
          category: (root.querySelector("#plNewCat")?.value || "").trim() || "自定义游戏",
          desc: (root.querySelector("#plNewDesc")?.value || "").trim(),
        }),
      });
      if (r.state) P.data = r.state;
      P.showNewGame = false;
      showToast(`已创建《${name}》`, "ok");
      rerender();
    });

    // Saves
    root.querySelectorAll("[data-pl-save]").forEach((btn) => {
      btn.onclick = async () => {
        const sid = btn.dataset.plSave;
        if (isBrowseView) { P.browseSaveId = sid; await loadAll(curGid, sid, true); return; }
        P.lastLearned = null; P.lastSavedMem = null; P.openedSkills = [];
        P.data = await api("/api/cognita/play/save/select", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, saveId: sid }) });
        showToast(`已切换存档「${P.data?.activeSave?.name || ""}」`, "ok");
        rerender();
      };
    });
    root.querySelector("#plToggleNewSave")?.addEventListener("click", () => { P.showNewSave = !P.showNewSave; rerender(); });
    root.querySelector("#plCreateSaveBtn")?.addEventListener("click", async () => {
      const name = (root.querySelector("#plNewSaveName")?.value || "").trim();
      if (!name) { showToast("请输入存档名称", "err"); return; }
      const r = await api("/api/cognita/play/save/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: curGid, name, modpack: (root.querySelector("#plNewSaveMod")?.value || "").trim() }),
      });
      if (r.state) P.data = r.state;
      P.browseSaveId = r.save?.id || "";
      P.showNewSave = false;
      showToast(`已创建存档「${name}」`, "ok");
      rerender();
    });
    root.querySelectorAll("[data-pl-savedel]").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("确定删除该存档及其专属档案吗？")) return;
        P.data = await api("/api/cognita/play/save/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, saveId: btn.dataset.plSavedel }) });
        P.browseSaveId = "";
        showToast("已删除存档", "ok");
        rerender();
      };
    });

    // Switches
    const savePlaySwitch = async () => {
      const patch = {};
      if (root.querySelector("#plAutoLearn")) patch.autoLearn = !!root.querySelector("#plAutoLearn").checked;
      if (root.querySelector("#plAutoVoice")) patch.autoVoice = !!root.querySelector("#plAutoVoice").checked;
      if (root.querySelector("#plRealtimeSync")) patch.realtimeSyncMainBrain = !!root.querySelector("#plRealtimeSync").checked;
      if (root.querySelector("#plCarryMain")) patch.carryMainMemory = !!root.querySelector("#plCarryMain").checked;
      if (root.querySelector("#plCarryPriv")) patch.carryPrivateRecent = !!root.querySelector("#plCarryPriv").checked;
      if (root.querySelector("#plSyncMain")) patch.realtimeSyncMainBrain = !!root.querySelector("#plSyncMain").checked;
      P.data = await api("/api/cognita/play/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      showToast("已保存", "ok");
      rerender();
    };
    ["#plAutoLearn", "#plAutoVoice", "#plRealtimeSync", "#plCarryMain", "#plCarryPriv", "#plSyncMain"].forEach((sel) => {
      root.querySelector(sel)?.addEventListener("change", savePlaySwitch);
    });

    const speakReply = async (text) => {
      if (!text || P.data?.settings?.autoVoice === false || P.ttsSettings?.gameVoiceEnabled === false) return;
      try {
        const r = await fetch("/api/cognita/tts/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text.slice(0, 140), voice: P.ttsSettings?.voice || "" }) });
        if (r.ok) {
          const blob = await r.blob();
          if (P.audioUrl) try { URL.revokeObjectURL(P.audioUrl); } catch {}
          P.audioUrl = URL.createObjectURL(blob);
          rerender();
        } else if ("speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(text); u.lang = "zh-CN"; window.speechSynthesis.speak(u);
        }
      } catch {}
    };

    const sendTurn = async (captureScreen = false) => {
      const text = (root.querySelector("#plInput")?.value || "").trim();
      if (!captureScreen && !text) { showToast("请输入战局或点「截屏看画面」", "err"); return; }
      P.busy = true; P.lastLearned = null; P.lastSavedMem = null; rerender();
      try {
        const r = await api("/api/cognita/play/turn", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, saveId: curSid, text, captureScreen }) });
        if (r.state) P.data = r.state;
        if (r.learnedItem) P.lastLearned = r.learnedItem;
        if (r.savedMemory) P.lastSavedMem = r.savedMemory;
        P.detectedMods = Array.isArray(r.detectedMods) ? r.detectedMods : [];
        P.openedSkills = Array.isArray(r.openedSkills) ? r.openedSkills : [];
        P.busy = false; rerender();
        if (r.reply) await speakReply(r.reply);
      } catch (e) { showToast("回复失败：" + e.message, "err"); P.busy = false; rerender(); }
    };
    root.querySelector("#plTextSend")?.addEventListener("click", () => sendTurn(false));
    root.querySelector("#plCaptureSend")?.addEventListener("click", () => sendTurn(true));
    root.querySelector("#plInput")?.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendTurn(false); } });

    // Skills
    root.querySelector("#plSkillSearch")?.addEventListener("input", (e) => {
      P.skillSearch = e.target.value || "";
      rerender();
      const inp = document.querySelector("#plSkillSearch");
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    root.querySelectorAll("[data-pl-skview]").forEach((btn) => { btn.onclick = () => { P.skillSubTab = btn.dataset.plSkview; rerender(); }; });
    root.querySelectorAll("[data-pl-skbr]").forEach((btn) => { btn.onclick = () => { P.skillBranch = btn.dataset.plSkbr; rerender(); }; });
    root.querySelector("#plAddModBranchBtn")?.addEventListener("click", () => { P.showNewModBranch = !P.showNewModBranch; if (P.showNewModBranch) P.showAddSkill = false; rerender(); });
    root.querySelectorAll("[data-pl-modpreset]").forEach((btn) => {
      btn.onclick = () => {
        const picked = (MOD_PRESET_CHIPS[curGid] || [])[Number(btn.dataset.plModpreset)];
        if (!picked) return;
        P.modDraftName = picked.name; P.modDraftAliases = picked.aliases; P.modDraftDesc = picked.desc;
        rerender();
      };
    });
    const submitNewModBranch = async (alsoGenerate = false) => {
      const modName = (root.querySelector("#plModNameInp")?.value || "").trim();
      if (!modName) { showToast("请输入模组名称", "err"); return; }
      const aliases = (root.querySelector("#plModAliasInp")?.value || "").trim();
      const desc = (root.querySelector("#plModDescInp")?.value || "").trim();
      P.busy = true; rerender();
      try {
        const r = await api("/api/cognita/play/mod/add", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, modName, aliases, desc }) });
        if (r.state) P.data = r.state;
        const br = r.modBranch || modName;
        P.skillBranch = br;
        if (alsoGenerate) {
          const gr = await api("/api/cognita/play/skill/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, modBranch: br, modDesc: desc }) });
          if (gr.state) P.data = gr.state;
          showToast(`已创建「${br}」并生成 ${gr.added || 0} 条攻略`, "ok");
        } else {
          showToast(`已创建分支「${br}」`, "ok");
        }
        P.showNewModBranch = false; P.modDraftName = ""; P.modDraftAliases = ""; P.modDraftDesc = "";
      } catch (err) { showToast("创建失败：" + err.message, "err"); }
      finally { P.busy = false; rerender(); }
    };
    root.querySelector("#plCreateModOnlyBtn")?.addEventListener("click", () => submitNewModBranch(false));
    root.querySelector("#plCreateModAndGenBtn")?.addEventListener("click", () => submitNewModBranch(true));
    root.querySelector("#plDelCurModBranch")?.addEventListener("click", async () => {
      const targetBr = P.skillBranch;
      if (!targetBr || targetBr === "原版" || targetBr === "全部") return;
      if (!confirm(`删除分支「${targetBr}」？（已有技能会自动移回原版）`)) return;
      const r = await api("/api/cognita/play/mod/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, modBranch: targetBr }) });
      if (r.state) P.data = r.state;
      P.skillBranch = "原版";
      showToast(`已删除分支「${targetBr}」`, "ok");
      rerender();
    });

    root.querySelector("#plToggleAddSkill")?.addEventListener("click", () => { P.showAddSkill = !P.showAddSkill; if (P.showAddSkill) P.showNewModBranch = false; rerender(); });
    root.querySelector("#plImportMdBtn")?.addEventListener("click", () => root.querySelector("#plMdFileInput")?.click());
    root.querySelector("#plMdFileInput")?.addEventListener("change", async (e) => {
      const f = e.target?.files?.[0]; if (!f) return;
      try {
        const targetBranch = P.skillBranch === "全部" ? "原版" : (P.skillBranch || "原版");
        const r = await api("/api/cognita/play/skill/import-md", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, kind: "manual", modBranch: targetBranch, filename: f.name, markdown: await f.text() }) });
        if (r.state) P.data = r.state;
        showToast(`已导入到「${targetBranch}」`, "ok");
        rerender();
      } catch (err) { showToast("导入失败：" + err.message, "err"); }
    });
    root.querySelector("#plSyncNumenMc")?.addEventListener("click", async () => {
      const r = await api("/api/cognita/play/skill/import-numen-mc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid }) });
      if (r.state) P.data = r.state;
      showToast(`已同步 MC 技能书（+${r.added || 0} / 更新 ${r.updated || 0}）`, "ok");
      rerender();
    });
    root.querySelector("#plSaveSkillBtn")?.addEventListener("click", async () => {
      const tip = (root.querySelector("#plSkTip")?.value || "").trim();
      if (!tip) { showToast("请输入技巧做法", "err"); return; }
      const kind = root.querySelector("#plSkKind")?.value === "learned" ? "learned" : "manual";
      P.addSkillKind = kind;
      const r = await api("/api/cognita/play/skill/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameId: curGid,
          kind,
          modBranch: root.querySelector("#plSkBranch")?.value || "原版",
          name: (root.querySelector("#plSkName")?.value || "").trim(),
          trigger: (root.querySelector("#plSkTrigger")?.value || "").trim(),
          doneWhen: (root.querySelector("#plSkDone")?.value || "").trim(),
          tip,
          avoid: (root.querySelector("#plSkAvoid")?.value || "").trim(),
        }),
      });
      if (r.state) P.data = r.state;
      P.showAddSkill = false;
      showToast("已保存", "ok");
      rerender();
    });
    root.querySelector("#plGenSkills")?.addEventListener("click", async () => {
      P.busy = true; rerender();
      try {
        const targetBr = P.skillBranch === "全部" ? "原版" : (P.skillBranch || "原版");
        const r = await api("/api/cognita/play/skill/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, modBranch: targetBr }) });
        if (r.state) P.data = r.state;
        showToast(`已为「${targetBr}」生成 ${r.added || 0} 条攻略`, "ok");
      } catch (e) { showToast("生成失败：" + e.message, "err"); }
      finally { P.busy = false; rerender(); }
    });
    root.querySelector("#plManualLearn")?.addEventListener("click", async () => {
      const note = prompt("输入这局学到的技巧（留空自动分析近期战局）：", "");
      if (note === null) return;
      P.busy = true; rerender();
      try {
        const r = await api("/api/cognita/play/learn", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, saveId: curSid, note: note.trim() || "从近期战局提炼一条技巧", source: note.trim() ? "主人亲授" : "实战复盘" }) });
        if (r.state) P.data = r.state;
        showToast(r.learned ? `已学会：${r.item?.name || r.item?.trigger}` : "暂无新技巧", "ok");
      } catch (e) { showToast("学习失败：" + e.message, "err"); }
      finally { P.busy = false; rerender(); }
    });
    root.querySelectorAll("[data-pl-skd]").forEach((btn) => {
      btn.onclick = async () => {
        const [kind, skillId] = String(btn.dataset.plSkd || "").split(":");
        P.data = await api("/api/cognita/play/skill/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, kind, skillId }) });
        rerender();
      };
    });
    root.querySelectorAll("[data-pl-skp]").forEach((btn) => {
      btn.onclick = async () => {
        P.data = await api("/api/cognita/play/skill/promote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, skillId: btn.dataset.plSkp }) });
        showToast("已升格为固定技能", "ok");
        rerender();
      };
    });
    root.querySelectorAll("[data-pl-skm]").forEach((btn) => {
      btn.onclick = async () => {
        P.data = await api("/api/cognita/play/skill/mastery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, skillId: btn.dataset.plSkm, delta: 1 }) });
        rerender();
      };
    });

    // Memory
    root.querySelectorAll("[data-pl-memf]").forEach((btn) => { btn.onclick = () => { P.memCatFilter = btn.dataset.plMemf; rerender(); }; });
    root.querySelector("#plAddMemBtn")?.addEventListener("click", async () => {
      const txt = (root.querySelector("#plMemInp")?.value || "").trim();
      if (!txt) return;
      const category = root.querySelector("#plMemCat")?.value || "通用";
      P.data = await api("/api/cognita/play/memory/add", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, saveId: curSid, text: txt, category }) });
      showToast("已记录", "ok");
      rerender();
    });
    root.querySelectorAll("[data-pl-memd]").forEach((btn) => {
      btn.onclick = async () => {
        P.data = await api("/api/cognita/play/memory/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId: curGid, saveId: curSid, memId: btn.dataset.plMemd }) });
        rerender();
      };
    });

    // Voice
    root.querySelector("#plGoCognitaTts")?.addEventListener("click", () => window.__RELAY_BRIDGE__?.enterRealmPortal?.("cognita_settings"));
    root.querySelector("#plSaveVoiceBtn")?.addEventListener("click", async () => {
      const r = await api("/api/cognita/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tts: {
            gameVoiceEnabled: !!root.querySelector("#plVoiceEnabled")?.checked,
            gameVoiceMaxChars: Math.max(20, Math.min(140, Number(root.querySelector("#plVoiceMaxChars")?.value ?? 60))),
            gameTestText: (root.querySelector("#plVoiceTestTxt")?.value || "").trim() || "主人小心后面有苦力怕！快往左边跳！",
          },
        }),
      });
      if (r.settings?.tts) P.ttsSettings = r.settings.tts;
      showToast("已保存", "ok");
      rerender();
    });
    root.querySelector("#plVoiceTestBtn")?.addEventListener("click", async () => {
      const txt = (root.querySelector("#plVoiceTestTxt")?.value || "").trim() || "主人小心后面有苦力怕！快往左边跳！";
      P.voiceTestBusy = true; rerender();
      try {
        const r = await fetch("/api/cognita/tts/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: txt.slice(0, 200), voice: P.ttsSettings?.voice || "" }) });
        if (r.ok) {
          const blob = await r.blob();
          if (P.voiceTestAudioUrl) try { URL.revokeObjectURL(P.voiceTestAudioUrl); } catch {}
          P.voiceTestAudioUrl = URL.createObjectURL(blob);
          showToast("合成成功", "ok");
        } else if ("speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(txt); u.lang = "zh-CN"; window.speechSynthesis.speak(u);
          showToast("TTS 未启动，已用浏览器语音兜底", "ok");
        }
      } catch (e) { showToast("测试失败：" + e.message, "err"); }
      finally { P.voiceTestBusy = false; rerender(); }
    });
    root.querySelector("#plStartTtsSvc")?.addEventListener("click", async () => {
      const r = await api("/api/cognita/services/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "tts" }) });
      showToast(r.ok ? r.text : (r.error || "启动失败"), r.ok ? "ok" : "err");
      setTimeout(() => loadAll(curGid, curSid, true), 1500);
    });
    root.querySelector("#plStopTtsSvc")?.addEventListener("click", async () => {
      const r = await api("/api/cognita/services/stop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "tts" }) });
      showToast(r.ok ? r.text : (r.error || "停止失败"), r.ok ? "ok" : "err");
      setTimeout(() => loadAll(curGid, curSid, true), 800);
    });
    root.querySelector("#plRefreshTtsSvc")?.addEventListener("click", () => loadAll(curGid, curSid, true));
  }

  window.PlayModule = {
    titles: {
      play: "一起PLAY · 游戏大厅",
      play_skills: "一起PLAY · 技能书",
      play_memory: "一起PLAY · 游戏记忆",
      play_voice: "一起PLAY · 语音设置",
    },
    views: {
      play: viewPlayHome,
      play_skills: viewPlaySkills,
      play_memory: viewPlayMemory,
      play_voice: viewPlayVoice,
    },
    onAfterRender,
    refreshCurrentView,
  };
})();
