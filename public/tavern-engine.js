/* ==========================================================================
   Standalone Tavern Runtime Engine & Built-In 哈基米助手 (v21)
   - Accurate Context Word & Token Estimator + Section Breakdown
   - Macro & Persistent Variable Store ({{char}}, {{user}}, {{time}}, {{setvar}}, {{roll}})
   - 哈基米助手 Slash Commands & HTML/CSS/JS Sandboxed Iframe Renderer
   - Global + Character-Local Regex Engine + Multi-World Info + 星忆档案 Memory Injection
   ========================================================================== */
(() => {
  const VARS_KEY = "g01_tavern_vars_v1";

  function loadVars() {
    try { return JSON.parse(localStorage.getItem(VARS_KEY) || "{}"); } catch { return {}; }
  }
  let vars = loadVars();
  function saveVars() {
    try { localStorage.setItem(VARS_KEY, JSON.stringify(vars)); } catch {}
  }

  function escHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------------- 1. Word & Token Estimation ---------------- */

  function countChars(text) {
    if (!text) return 0;
    return String(text).length;
  }

  function estimateTokens(text) {
    if (!text) return 0;
    const s = String(text);
    let cjk = 0;
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      if (code >= 0x4e00 && code <= 0x9fff) cjk++;
    }
    const other = s.length - cjk;
    return Math.ceil(cjk * 0.68 + other * 0.28);
  }

  /* ---------------- 2. Macro, Variable & @Anchor Engine ---------------- */

  function expandMacros(text, ctx = {}) {
    if (!text) return "";
    let out = String(text);
    const charName = ctx.charName || "Character";
    const userName = ctx.userName || "User";
    const now = new Date();
    const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

    out = out.replace(/\{\{char\}\}/gi, charName);
    out = out.replace(/\{\{user\}\}/gi, userName);
    out = out.replace(/\{\{persona\}\}/gi, ctx.personaDesc || "");
    out = out.replace(/\{\{lastMessage\}\}/gi, ctx.lastMessage || "");
    out = out.replace(/\{\{time\}\}/gi, now.toTimeString().slice(0, 5));
    out = out.replace(/\{\{date\}\}/gi, now.toISOString().slice(0, 10));
    out = out.replace(/\{\{weekday\}\}/gi, weekdays[now.getDay()]);
    out = out.replace(/\{\{idle_duration\}\}/gi, "0分钟");

    out = out.replace(/\{\{setvar::([^:}]+)::([^}]*)\}\}/gi, (_, k, v) => {
      vars[k.trim()] = v;
      saveVars();
      return "";
    });
    out = out.replace(/\{\{addvar::([^:}]+)::([^}]*)\}\}/gi, (_, k, v) => {
      const key = k.trim();
      const cur = Number(vars[key] || 0);
      const add = Number(v || 0);
      vars[key] = Number.isFinite(cur + add) ? String(cur + add) : String(vars[key] || "") + v;
      saveVars();
      return "";
    });
    out = out.replace(/\{\{getvar::([^}]+)\}\}/gi, (_, k) => String(vars[k.trim()] ?? ""));
    out = out.replace(/\{\{random::([^}]+)\}\}/gi, (_, list) => {
      const parts = list.split("::");
      return parts[Math.floor(Math.random() * parts.length)] || "";
    });
    out = out.replace(/\{\{roll:(\d+)d(\d+)\}\}/gi, (_, n, m) => {
      let sum = 0;
      const cnt = Math.min(50, Math.max(1, Number(n)));
      const sides = Math.max(2, Number(m));
      for (let i = 0; i < cnt; i++) sum += 1 + Math.floor(Math.random() * sides);
      return String(sum);
    });
    return out;
  }

  // 星绘工坊: Replace @角色名 with fixed character appearance anchor tags
  function applyAppearanceAnchors(prompt, anchors = []) {
    let out = String(prompt || "");
    for (const a of anchors) {
      if (!a?.name || !a?.tags) continue;
      const escName = a.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(`@${escName}(?=[\\s,，。!！?？;；]|$)`, "g"), a.tags);
    }
    return out;
  }

  /* ---------------- 3. Built-In 哈基米助手 Slash Commands ---------------- */

  function runSlashCommand(input, helpers = {}) {
    const trimmed = input.trim();
    if (!trimmed.startsWith("/")) return null;
    const sp = trimmed.indexOf(" ");
    const cmd = (sp < 0 ? trimmed.slice(1) : trimmed.slice(1, sp)).toLowerCase();
    const arg = sp < 0 ? "" : trimmed.slice(sp + 1).trim();

    if (cmd === "echo") {
      helpers.toast?.(arg || "(空)", "ok");
      return { handled: true, systemNote: arg };
    }
    if (cmd === "setvar") {
      const m = arg.match(/^(\S+)\s+([\s\S]*)$/);
      if (m) {
        vars[m[1]] = m[2];
        saveVars();
        helpers.toast?.(`变量 ${m[1]} = ${m[2]}`, "ok");
      }
      return { handled: true };
    }
    if (cmd === "addvar") {
      const m = arg.match(/^(\S+)\s+([\s\S]*)$/);
      if (m) {
        const cur = Number(vars[m[1]] || 0);
        const add = Number(m[2]);
        vars[m[1]] = Number.isFinite(cur + add) ? String(cur + add) : String(vars[m[1]] || "") + m[2];
        saveVars();
        helpers.toast?.(`变量 ${m[1]} => ${vars[m[1]]}`, "ok");
      }
      return { handled: true };
    }
    if (cmd === "getvar") {
      const val = vars[arg] ?? "(未定义)";
      helpers.toast?.(`${arg} = ${val}`, "ok");
      return { handled: true, systemNote: `${arg} = ${val}` };
    }
    if (cmd === "vars") {
      const pairs = Object.entries(vars).map(([k, v]) => `${k}=${v}`).join(" | ");
      return { handled: true, systemNote: pairs ? `当前变量：${pairs}` : "当前没有已保存的变量" };
    }
    if (cmd === "flushvar") {
      if (arg) delete vars[arg];
      else vars = {};
      saveVars();
      helpers.toast?.(arg ? `已清除变量 ${arg}` : "已清空全部变量", "ok");
      return { handled: true };
    }
    if (cmd === "roll") {
      const m = (arg || "1d100").match(/^(\d+)d(\d+)$/i);
      if (m) {
        let sum = 0;
        const cnt = Math.min(50, Math.max(1, Number(m[1])));
        const sides = Math.max(2, Number(m[2]));
        const rolls = [];
        for (let i = 0; i < cnt; i++) {
          const r = 1 + Math.floor(Math.random() * sides);
          rolls.push(r);
          sum += r;
        }
        return { handled: true, systemNote: `🎲 投掷 ${cnt}d${sides} = **${sum}** (${rolls.join(" + ")})` };
      }
      return { handled: true, systemNote: "用法：/roll 1d100 或 /roll 2d6" };
    }
    if (cmd === "cls" || cmd === "clear") {
      helpers.clearChat?.();
      return { handled: true };
    }
    if (cmd === "sys" || cmd === "note") {
      return { handled: true, systemNote: arg };
    }
    if (cmd === "send") {
      if (arg && helpers.sendAsUser) helpers.sendAsUser(arg);
      return { handled: true };
    }
    if (cmd === "help") {
      return {
        handled: true,
        systemNote:
          "🐱 哈基米助手 Slash 命令：/echo <文本> | /setvar <名> <值> | /addvar <名> <值> | /getvar <名> | /vars | /flushvar [名] | /roll 1d100 | /sys <旁白> | /cls 清空",
      };
    }
    return { handled: true, systemNote: `未知 Slash 命令: /${cmd}（输入 /help 查看哈基米助手命令列表）` };
  }

  /* ---------------- 4. Regex Engine (Global + Character-Local) ---------------- */

  function parseRegexPattern(raw) {
    if (!raw) return null;
    try {
      const m = String(raw).match(/^\/([\s\S]+)\/([gimsuy]*)$/);
      if (m) return new RegExp(m[1], m[2] || "g");
      return new RegExp(String(raw), "g");
    } catch {
      return null;
    }
  }

  function applyRegexScripts(text, scripts = [], placement = 2, ctx = {}) {
    if (!text || !Array.isArray(scripts) || !scripts.length) return text;
    let out = String(text);
    for (const sc of scripts) {
      if (!sc || sc.disabled) continue;
      if (Array.isArray(sc.placement) && sc.placement.length && !sc.placement.includes(placement)) continue;
      const re = parseRegexPattern(sc.findRegex);
      if (!re) continue;
      const rep = expandMacros(sc.replaceString ?? "", ctx);
      try {
        out = out.replace(re, rep);
      } catch {}
    }
    return out;
  }

  /* ---------------- 5. Status Bar Extractor & Built-In 哈基米助手 Renderer ---------------- */

  function extractStatusData(rawText) {
    let text = String(rawText || "");
    const fields = [];
    const htmlBlocks = [];
    const quick = { time: "", location: "", mood: "", thoughts: "", outfit: "", affection: "", action: "" };

    // Strip <Report>, <Statement>, and [Final approval report] compliance boilerplate
    text = text.replace(/\n*(?:---\s*\n*)?<Report>[\s\S]*?<\/Report>\s*/gi, "\n");
    text = text.replace(/<Statement>[\s\S]*?<\/Statement>\s*/gi, "");
    text = text.replace(/\[Final approval report\][\s\S]*?(?=<div|<details|$)/gi, "");
    text = text.replace(/<\/?content>/gi, "");

    const consumeBlock = (inner) => {
      const cleaned = String(inner || "")
        .replace(/^```[a-z]*\s*/i, "")
        .replace(/```\s*$/i, "")
        .replace(/\[Final approval report\][\s\S]*?(?=<div|<details|$)/gi, "")
        .trim();
      if (!cleaned) return;
      if (/<(?:div|details|table|style|section|span|p|ul|ol|header)\b/i.test(cleaned)) {
        htmlBlocks.push(cleaned);
        return;
      }
      const lines = cleaned.split(/\r?\n/);
      let lastField = null;
      for (const rawLine of lines) {
        const ln = rawLine.trim();
        if (!ln || /^状态栏$/i.test(ln) || /^status$/i.test(ln)) continue;
        const m = ln.match(/^(?:[-*•▪▸◆◇]\s*)?([^:：]{1,28})[:：]\s*(.+)$/);
        if (m) {
          const k = m[1].replace(/[*`[\]【】]/g, "").trim();
          const v = m[2].trim();
          if (k && v) {
            const item = { key: k, value: v };
            fields.push(item);
            lastField = item;
            const kl = k.toLowerCase();
            if (!quick.time && (kl.includes("时间") || kl.includes("time") || kl.includes("日期"))) quick.time = v;
            else if (!quick.location && (kl.includes("地点") || kl.includes("位置") || kl.includes("场景") || kl.includes("location"))) quick.location = v;
            else if (!quick.outfit && (kl.includes("穿着") || kl.includes("着装") || kl.includes("服饰") || kl.includes("outfit"))) quick.outfit = v;
            else if (!quick.thoughts && (kl.includes("想法") || kl.includes("内心") || kl.includes("心声") || kl.includes("thought"))) quick.thoughts = v;
            else if (!quick.mood && (kl.includes("心情") || kl.includes("情绪") || kl.includes("状态") || kl.includes("mood"))) quick.mood = v;
            else if (!quick.affection && (kl.includes("好感") || kl.includes("亲密") || kl.includes("态度") || kl.includes("affection"))) quick.affection = v;
            else if (!quick.action && (kl.includes("动作") || kl.includes("姿势") || kl.includes("action"))) quick.action = v;
          }
        } else if (lastField && ln) {
          lastField.value += "\n" + ln.replace(/^[-*•]\s*/, "");
        }
      }
    };

    // Match <StatusBlock>, <StatusBlocks>, <status>, or 【状态栏】 blocks
    text = text.replace(/<(?:StatusBlocks?|status)\b[^>]*>([\s\S]*?)<\/(?:StatusBlocks?|status)>/gi, (_, inner) => {
      consumeBlock(inner);
      return "";
    });
    text = text.replace(/\[时间[:：]\s*([^\]]+)\]/g, (_, t) => {
      if (!quick.time) quick.time = t.trim();
      return "";
    });

    return {
      cleanText: text.trim(),
      fields,
      htmlBlocks,
      quick,
      hasStatus: fields.length > 0 || htmlBlocks.length > 0,
    };
  }

  function renderStatusFieldsCard(fields) {
    if (!fields.length) return "";
    return `<div class="tv-inline-status-card">
      <div class="tv-inline-status-head">★ STATUS // 角色状态栏</div>
      <div class="tv-inline-status-grid">
        ${fields.map((f) => `<div class="tv-inline-kv"><span class="tv-inline-k">${escHtml(f.key)}</span><span class="tv-inline-v">${escHtml(f.value).replace(/\n/g, "<br>")}</span></div>`).join("")}
      </div>
    </div>`;
  }

  function buildSandboxedHtmlBlock(code) {
    const wrapped = `<!doctype html><html><head><meta charset="utf-8"><style>
      *{box-sizing:border-box}
      html,body{margin:0;padding:10px 12px;background:#070e22;color:#e2e8f0;font-family:-apple-system,Segoe UI,Microsoft YaHei,sans-serif;font-size:13px;line-height:1.55;}
      details{background:rgba(12,24,52,0.85);border:1px solid rgba(56,189,248,0.35);border-radius:4px;padding:8px 10px;margin:4px 0;}
      summary{cursor:pointer;font-weight:700;color:#38bdf8;margin-bottom:4px;}
      strong{color:#f8fafc;}
      hr{border:none;border-top:1px solid rgba(141,168,255,0.22);}
    </style><script>window.ST_VARS=${JSON.stringify(vars)};window.HakimiHelper={vars:window.ST_VARS};</script></head><body>${code}</body></html>`;
    const srcdoc = wrapped.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    return `<iframe class="tv-iframe-box" sandbox="allow-scripts" srcdoc="${srcdoc}"></iframe>`;
  }

  /* ---------------- 5b. Unified 16+4 Status Panel Parser & Stripper ---------------- */

  function parseStatusPanelFromText(rawText) {
    const src = String(rawText || "");
    if (!src.trim()) return { hasPanel: false, cleanText: src, rawPanel: "", patch: {}, customFields: [] };

    let rawPanel = "";
    let cleanText = src;

    // 1. Match Markdown blockquote status panel (e.g. `> 📊 **苏皖实时状态面板**` through contiguous `>` lines)
    const lines = src.split(/\r?\n/);
    let startLine = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*>\s*(?:📊\s*)?(?:\*{1,2})?[^\n]{0,24}(?:实时状态面板|状态面板|状态栏)(?:\*{1,2})?/i.test(lines[i])) {
        startLine = i;
        break;
      }
    }
    if (startLine >= 0) {
      let endLine = startLine;
      for (let i = startLine + 1; i < lines.length; i++) {
        if (/^\s*>/.test(lines[i])) {
          endLine = i;
        } else if (lines[i].trim() === "" && i + 1 < lines.length && /^\s*>/.test(lines[i + 1])) {
          endLine = i;
        } else {
          break;
        }
      }
      rawPanel = lines.slice(startLine, endLine + 1).join("\n");
      cleanText = [...lines.slice(0, startLine), ...lines.slice(endLine + 1)].join("\n").replace(/\n{3,}/g, "\n\n").trim();
    } else {
      // 2. Match <status_panel> / <status> / ```status blocks
      const mTag = src.match(/<(?:status_panel|status|StatusBlocks?)\b[^>]*>([\s\S]*?)<\/(?:status_panel|status|StatusBlocks?)>/i);
      const mFence = !mTag ? src.match(/```status\s*\n([\s\S]*?)```/i) : null;
      const m = mTag || mFence;
      if (m) {
        rawPanel = m[1];
        cleanText = src.replace(m[0], "").replace(/\n{3,}/g, "\n\n").trim();
      }
    }

    if (!rawPanel) return { hasPanel: false, cleanText: src, rawPanel: "", patch: {}, customFields: [] };

    const patch = {};
    const customFields = [];
    let inMonologue = false;
    const monoLines = [];

    const stripMd = (s) => String(s || "")
      .replace(/^[\s>]+/, "")
      .replace(/^[-*•]\s*/, "")
      .replace(/\*\*/g, "")
      .trim();

    const stripEmojiLead = (s) => s.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/gu, "").trim();

    for (const rawLn of rawPanel.split(/\r?\n/)) {
      const ln = stripMd(rawLn);
      if (!ln) continue;
      if (/^(?:📊\s*)?[^\n]{0,24}(?:实时状态面板|状态面板|状态栏)$/i.test(ln)) continue;

      if (/^【\s*内心独白\s*】$/.test(ln)) {
        inMonologue = true;
        continue;
      }
      if (/^【[^】]+】$/.test(ln)) {
        inMonologue = false;
        continue;
      }
      if (inMonologue) {
        monoLines.push(ln.replace(/^[“"「『]+|[”"」』]+$/g, "").trim());
        continue;
      }

      const kv = ln.match(/^([^：:]{1,28})[：:]\s*(.+)$/);
      if (!kv) continue;
      const rawKey = stripEmojiLead(kv[1]).replace(/\s+/g, " ").trim();
      const val = kv[2].trim();
      if (!rawKey || !val) continue;

      const parseNum = (v, minV, maxV) => {
        const nm = String(v).match(/(-?\d+(?:\.\d+)?)/);
        if (!nm) return null;
        return Math.max(minV, Math.min(maxV, Math.round(Number(nm[1]))));
      };

      if (rawKey === "时间" || rawKey.endsWith("时间")) patch.time = val;
      else if (rawKey === "地点" || rawKey === "位置") patch.location = val;
      else if (rawKey === "动作" || rawKey === "姿势") patch.action = val;
      else if (rawKey === "表情" || rawKey === "神态") patch.expression = patch.expression ? `${patch.expression}；${val}` : val;
      else if (rawKey === "眼神") patch.expression = patch.expression ? `${patch.expression}；眼神：${val}` : val;
      else if (rawKey === "语气" || rawKey === "语调") patch.tone = val;
      else if (rawKey === "心情" || rawKey === "情绪") patch.mood = val;
      else if (rawKey === "上衣" || rawKey === "上装") patch.top = val;
      else if (rawKey === "下衣" || rawKey.includes("下装") || rawKey.includes("裙装")) patch.bottom = val;
      else if (rawKey === "贴身衣物" || rawKey === "内衣") patch.underwear = val;
      else if (rawKey === "袜子" || rawKey === "丝袜") patch.socks = val;
      else if (rawKey === "鞋子" || rawKey === "鞋履") patch.shoes = val;
      else if (rawKey === "配饰" || rawKey === "饰品") patch.accessories = val;
      else if (/好感度?/.test(rawKey)) {
        const n = parseNum(val, -100, 100);
        if (n !== null) patch.affection = n;
      } else if (/病娇|黑化/.test(rawKey)) {
        const n = parseNum(val, 0, 100);
        if (n !== null) patch.yandere = n;
      } else if (/表面服从|服从度?/.test(rawKey)) {
        const n = parseNum(val, 0, 100);
        if (n !== null) patch.obedience = n;
      } else if (rawKey === "内心独白" || rawKey === "内心想法") {
        monoLines.push(val.replace(/^[“"「『]+|[”"」』]+$/g, "").trim());
      } else {
        const meterMatch = val.match(/^(\d+(?:\.\d+)?)\s*\/\s*100\b/);
        if (meterMatch) {
          customFields.push({ key: rawKey, value: String(Math.max(0, Math.min(100, Math.round(Number(meterMatch[1]))))), type: "meter" });
        } else {
          customFields.push({ key: rawKey, value: val, type: "text" });
        }
      }
    }

    if (monoLines.length) {
      patch.monologue = monoLines.join("\n").trim();
    }

    const hasParsed = Object.keys(patch).length > 0 || customFields.length > 0;
    return {
      hasPanel: hasParsed,
      cleanText: hasParsed ? cleanText : src,
      rawPanel,
      patch,
      customFields,
    };
  }

  function stripStatusPanel(rawText) {
    return parseStatusPanelFromText(rawText).cleanText;
  }

  function renderMessageHtml(rawText, { regexScripts = [], charRegexScripts = [], assistant = {}, ctx = {}, images = [], hideStatusInChat = false } = {}) {
    let text = String(rawText || "");
    if (assistant.macros !== false) text = expandMacros(text, ctx);
    const mergedRegex = [...(regexScripts || []), ...(charRegexScripts || [])];
    if (assistant.enabled !== false && mergedRegex.length) {
      text = applyRegexScripts(text, mergedRegex, 2, ctx);
    }

    let thinkHtml = "";
    if (assistant.thinkFold !== false) {
      text = text.replace(/<(?:think|thinking)>([\s\S]*?)<\/(?:think|thinking)>/gi, (_, inner) => {
        thinkHtml += `<details class="tv-think-box"><summary>思考过程</summary><div style="margin-top:4px;white-space:pre-wrap">${escHtml(inner.trim())}</div></details>`;
        return "";
      });
    }

    // Strip Markdown / tag status panel from left chat bubble when Right Persona Status HUD is open
    const parsedPanel = parseStatusPanelFromText(text);
    let syncedChipHtml = "";
    if (parsedPanel.hasPanel && hideStatusInChat) {
      text = parsedPanel.cleanText;
      syncedChipHtml = `<div class="tv-status-synced-row"><button type="button" class="tv-status-synced-chip" data-toggle-raw-status="1" title="状态面板已自动隐藏并 1:1 同步至右侧状态栏，点击可切换查看原文">📊 状态面板已隐藏并同步至右侧 HUD · 查看原文</button></div>`;
    }

    // Extract <StatusBlock> / <StatusBlocks> / <status> & strip <Report> boilerplate
    const stData = extractStatusData(text);
    text = stData.cleanText;

    const iframes = [];
    if (assistant.enabled !== false && assistant.renderHtmlIframe !== false) {
      text = text.replace(/```html\s*\n([\s\S]*?)```/gi, (_, code) => {
        const idx = iframes.length;
        iframes.push(code);
        return `@@TV_IFRAME_${idx}@@`;
      });
      if (!iframes.length && /<(?:style|script|div|table|details)\b/i.test(text) && /<\/(?:style|script|div|table|details)>/i.test(text)) {
        const m = text.match(/(<(?:!doctype|html|style|div|details)[\s\S]*<\/(?:html|div|script|style|details)>)/i);
        if (m && m[1].length > 40) {
          const idx = iframes.length;
          iframes.push(m[1]);
          text = text.replace(m[1], `@@TV_IFRAME_${idx}@@`);
        }
      }
    }

    let html = escHtml(text.trim())
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
      .replace(/`([^`\n]+)`/g, "<code>$1</code>")
      .replace(/\n/g, "<br>");

    iframes.forEach((code, idx) => {
      html = html.replace(`@@TV_IFRAME_${idx}@@`, buildSandboxedHtmlBlock(code));
    });

    // If right-side status HUD is closed or user wants status bar in chat too, render beautified inline status card!
    let statusHtml = "";
    if (!hideStatusInChat && stData.hasStatus) {
      if (stData.fields.length) statusHtml += renderStatusFieldsCard(stData.fields);
      for (const hb of stData.htmlBlocks) statusHtml += buildSandboxedHtmlBlock(hb);
    }

    let imgHtml = "";
    if (Array.isArray(images) && images.length) {
      imgHtml = `<div class="tv-illus-grid">${images.map((im) => `
        <div class="tv-illus-card">
          <img src="${escHtml(im.url)}" alt="剧情配图" loading="lazy" />
          <div class="tv-illus-meta">
            <span class="muted" style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1" title="${escHtml(im.prompt || "")}">🎨 ${escHtml((im.prompt || "").slice(0, 68))}</span>
            <span class="tv-tag">${escHtml(im.size || "")}</span>
          </div>
        </div>`).join("")}</div>`;
    }

    return thinkHtml + html + statusHtml + syncedChipHtml + imgHtml;
  }

  /* ---------------- 6. Local Bigram / Cosine Vector Recall (星忆档案) ---------------- */

  function makeBigrams(text) {
    const s = String(text || "").toLowerCase().replace(/[\s\p{P}]+/gu, "");
    const map = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const bg = s.slice(i, i + 2);
      map.set(bg, (map.get(bg) || 0) + 1);
    }
    return map;
  }

  function bigramCosine(aText, bText) {
    const a = makeBigrams(aText);
    const b = makeBigrams(bText);
    if (!a.size || !b.size) return 0;
    let dot = 0, na = 0, nb = 0;
    for (const [k, v] of a) {
      na += v * v;
      if (b.has(k)) dot += v * b.get(k);
    }
    for (const v of b.values()) nb += v * v;
    return dot / (Math.sqrt(na * nb) || 1);
  }

  function recallVectorMemories(memoryDoc, queryText, topK = 4) {
    if (!memoryDoc || !queryText) return [];
    const pool = [
      ...(memoryDoc.summaries || []).map((s) => ({
        id: s.id,
        label: `第${s.floorFrom || 1}-${s.floorTo || 1}楼${s.timeAnchor ? " · " + s.timeAnchor : ""}`,
        text: s.content || "",
      })),
      ...(memoryDoc.vectors || []).map((v) => ({
        id: v.id,
        label: v.label || "记忆片段",
        text: v.text || "",
      })),
    ].filter((x) => x.text.trim());

    return pool
      .map((item) => ({ ...item, score: bigramCosine(queryText, item.text) }))
      .filter((x) => x.score > 0.05)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  function buildMemoryInjectionText(memoryDoc, memoryConfig = {}, recentText = "") {
    if (!memoryDoc || memoryConfig.enabled === false) return { text: "", matchedMemories: [] };
    const inj = memoryConfig.injection || {};
    const onlySummary = !!memoryConfig.summaryOnlyMode;
    const blocks = [];

    if (memoryDoc.summaries?.length) {
      const sumLines = memoryDoc.summaries.map((s) => {
        const lv = Number(s.level || 0);
        const tag = lv >= 2 ? "[卷宗总结]" : lv === 1 ? "[章节总结]" : "[剧情摘要]";
        const time = s.timeAnchor ? `(${s.timeAnchor})` : "";
        return `${tag}${time} L${s.floorFrom || 1}-L${s.floorTo || 1}: ${s.content}`;
      });
      blocks.push(`【剧情摘要与时间线】\n${sumLines.join("\n")}`);
    }

    if (!onlySummary) {
      if (inj.sceneFocus !== false && memoryDoc.sceneFocus?.situation) {
        const sf = memoryDoc.sceneFocus;
        blocks.push(`【眼下局势】${sf.situation}${sf.tension ? ` | 张力:${sf.tension}` : ""}${sf.pendingBeat ? ` | 预告:${sf.pendingBeat}` : ""}`);
      }
      if (inj.protagonist !== false && memoryDoc.protagonist) {
        const pg = memoryDoc.protagonist;
        const pgParts = [pg.identity && `身份:${pg.identity}`, pg.appearance && `外貌:${pg.appearance}`, pg.outfit && `着装:${pg.outfit}`, pg.condition && `状态:${pg.condition}`].filter(Boolean);
        if (pgParts.length) blocks.push(`【主角当前状态】${pgParts.join(" | ")}`);
      }
      if (inj.npcs !== false && memoryDoc.npcs?.length) {
        const npcLines = memoryDoc.npcs.map((n) => {
          const parts = [`- ${n.name}${n.relation ? `(${n.relation})` : ""}${n.tier === "core" ? "[核心]" : ""}`];
          if (n.appearance || n.outfit) parts.push(`外貌/穿着: ${[n.appearance, n.outfit].filter(Boolean).join(" / ")}`);
          if (n.condition || n.status) parts.push(`状态: ${[n.condition, n.status].filter(Boolean).join(" / ")}`);
          if (inj.npcAffinity !== false && (n.innerAffection || n.outerAttitude)) {
            parts.push(`内心好感:${n.innerAffection || "未知"} / 外在态度:${n.outerAttitude || "未知"}${n.affectionNote ? `(${n.affectionNote})` : ""}`);
          }
          if (inj.knowledge !== false && Array.isArray(n.knownAboutUser) && n.knownAboutUser.length) {
            parts.push(`该角色仅知晓的关于用户的事: ${n.knownAboutUser.join("；")}`);
          }
          return parts.join(" | ");
        });
        blocks.push(`【登场人物档案】\n${npcLines.join("\n")}`);
      }
      if (inj.items !== false && memoryDoc.items?.length) {
        const itemLines = memoryDoc.items.map((it) => `- ${it.name} ×${it.qty || 1}（持有:${it.owner || "未知"}，位置:${it.location || "随身"}）`);
        blocks.push(`【物品台账】\n${itemLines.join("\n")}`);
      }
      if (inj.scenes !== false && memoryDoc.scenes?.length) {
        const cur = memoryDoc.scenes.find((s) => s.active) || memoryDoc.scenes[memoryDoc.scenes.length - 1];
        if (cur) {
          const pathStr = [cur.region, cur.location, cur.subLocation].filter(Boolean).join(" > ");
          blocks.push(`【当前场景】${pathStr}${cur.note ? `（${cur.note}）` : ""}`);
        }
      }
      if (memoryDoc.plans?.length) {
        const openPlans = memoryDoc.plans.filter((p) => !p.resolved);
        if (openPlans.length) {
          blocks.push(`【未完计划与悬念】\n${openPlans.map((p) => `- ${p.title}: ${p.detail || ""}`).join("\n")}`);
        }
      }
      if (inj.lifeDetails !== false && memoryDoc.lifestyle?.length) {
        blocks.push(`【生活小档案】\n${memoryDoc.lifestyle.map((l) => `- [${l.person || "主角"}] ${l.note}`).join("\n")}`);
      }
    }

    let matchedMemories = [];
    const vecCfg = memoryConfig.vector || {};
    if (vecCfg.enabled && recentText) {
      const topK = Number(vecCfg.recall?.finalRecallCount || 5);
      matchedMemories = recallVectorMemories(memoryDoc, recentText, topK);
      if (matchedMemories.length) {
        blocks.push(`【向量记忆召回】\n${matchedMemories.map((m) => `- (${m.label}) ${m.text}`).join("\n")}`);
      }
    }

    if (memoryConfig.autoSummaryEnabled && memoryConfig.prompts?.timeTag) {
      blocks.push(memoryConfig.prompts.timeTag);
    }

    return { text: blocks.join("\n\n"), matchedMemories };
  }

  /* ---------------- 7. Multi-World Info & Prompt Assembly + Breakdown ---------------- */

  function normalizeWorldEntries(bookOrWorld) {
    if (!bookOrWorld) return [];
    const raw = bookOrWorld.entries;
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === "object") return Object.values(raw);
    return [];
  }

  function triggerWorldEntries(entries, recentText) {
    const hay = String(recentText || "");
    const hayLower = hay.toLowerCase();
    const matched = [];

    for (const e of entries) {
      if (!e || e.disable || e.enabled === false || !e.content) continue;
      if (e.useProbability && typeof e.probability === "number" && e.probability < 100) {
        if (Math.random() * 100 > e.probability) continue;
      }
      let hit = Boolean(e.constant);
      if (!hit) {
        const keys = Array.isArray(e.key) ? e.key : Array.isArray(e.keys) ? e.keys : [];
        const testKey = (k) => {
          const kk = String(k || "").trim();
          if (!kk) return false;
          if (/^\/[\s\S]+\/[gimsuy]*$/.test(kk)) {
            const re = parseRegexPattern(kk);
            return re ? re.test(hay) : false;
          }
          return e.caseSensitive ? hay.includes(kk) : hayLower.includes(kk.toLowerCase());
        };
        hit = keys.some(testKey);
        if (hit && e.selective) {
          const sec = Array.isArray(e.keysecondary) ? e.keysecondary : Array.isArray(e.secondary_keys) ? e.secondary_keys : [];
          if (sec.length) hit = sec.some(testKey);
        }
      }
      if (hit) matched.push(e);
    }
    return matched.sort((a, b) => Number(a.order ?? a.insertion_order ?? 100) - Number(b.order ?? b.insertion_order ?? 100));
  }

  function buildPromptWithStats({
    preset,
    charCard,
    linkedWorld,
    extraWorlds = [],
    memoryDoc = null,
    memoryConfig = {},
    persona,
    chatMessages = [],
    regexScripts = [],
    assistant = {},
  }) {
    const visibleChat = (chatMessages || []).filter((m) => !m.is_hidden);
    const ctx = {
      charName: charCard?.name || "Character",
      userName: persona?.name || "User",
      personaDesc: persona?.description || "",
      lastMessage: visibleChat[visibleChat.length - 1]?.mes || "",
    };

    const mergedRegex = [...(regexScripts || []), ...(charCard?.regex_scripts || [])];
    const recentText = visibleChat.slice(-6).map((m) => m.mes || "").join("\n");

    const allWiEntries = [
      ...normalizeWorldEntries(charCard?.character_book),
      ...normalizeWorldEntries(linkedWorld),
      ...extraWorlds.flatMap((w) => normalizeWorldEntries(w)),
    ];
    const activeWi = triggerWorldEntries(allWiEntries, recentText);

    const wiBefore = activeWi.filter((e) => Number(e.position ?? 0) === 0).map((e) => expandMacros(e.content, ctx)).join("\n\n");
    const wiAfter  = activeWi.filter((e) => Number(e.position ?? 0) === 1).map((e) => expandMacros(e.content, ctx)).join("\n\n");
    const wiDepth  = activeWi.filter((e) => Number(e.position ?? 0) === 4);

    const { text: memText, matchedMemories } = buildMemoryInjectionText(memoryDoc, memoryConfig, recentText);

    const promptById = new Map();
    for (const p of preset?.prompts || []) {
      if (p?.identifier) promptById.set(p.identifier, p);
    }
    const orderBucket =
      (preset?.prompt_order || []).find((o) => o.character_id === 100001) ||
      (preset?.prompt_order || [])[0] ||
      { order: [] };

    const result = [];
    const sec = {
      preset:    { chars: 0, tokens: 0, count: 0 },
      character: { chars: 0, tokens: 0, count: 0 },
      worldInfo: { chars: 0, tokens: 0, count: activeWi.length },
      memory:    { chars: 0, tokens: 0, count: memText ? 1 : 0 },
      history:   { chars: 0, tokens: 0, count: visibleChat.length },
    };
    const addStat = (bucket, text) => {
      if (!text) return;
      sec[bucket].chars += countChars(text);
      sec[bucket].tokens += estimateTokens(text);
    };

    const pushMsg = (role, content, bucket = "preset") => {
      let c = expandMacros(content || "", ctx).trim();
      if (!c) return;
      if (assistant.enabled !== false && mergedRegex.length) {
        c = applyRegexScripts(c, mergedRegex, 5, ctx);
      }
      if (c) {
        result.push({ role: role === "assistant" || role === "user" ? role : "system", content: c });
        addStat(bucket, c);
        if (bucket === "preset" || bucket === "character") sec[bucket].count++;
      }
    };

    const historyMsgs = visibleChat.map((m) => {
      const content = expandMacros(m.mes || "", ctx);
      addStat("history", content);
      return {
        role: m.is_user ? "user" : m.is_system ? "system" : "assistant",
        content,
      };
    });

    // Inject @D depth World Info entries into history
    for (const e of wiDepth) {
      const depth = Math.max(0, Number(e.depth ?? 4));
      const role = e.role === 1 ? "user" : e.role === 2 ? "assistant" : "system";
      const content = expandMacros(e.content, ctx);
      addStat("worldInfo", content);
      const insertIdx = Math.max(0, historyMsgs.length - depth);
      historyMsgs.splice(insertIdx, 0, { role, content });
    }

    // Inject 星忆档案 Memory block at configured depth
    if (memText) {
      addStat("memory", memText);
      const mDepth = Math.max(0, Number(memoryConfig.vector?.recall?.injectionDepth ?? memoryConfig.injectDepth ?? 2));
      const mIdx = Math.max(0, historyMsgs.length - mDepth);
      historyMsgs.splice(mIdx, 0, { role: "system", content: memText });
    }

    let insertedHistory = false;
    for (const item of orderBucket.order || []) {
      if (!item || item.enabled === false) continue;
      const id = item.identifier;
      const def = promptById.get(id);

      if (id === "worldInfoBefore") pushMsg("system", wiBefore, "worldInfo");
      else if (id === "worldInfoAfter") pushMsg("system", wiAfter, "worldInfo");
      else if (id === "personaDescription") pushMsg("system", persona?.description || "", "character");
      else if (id === "charDescription") pushMsg("system", charCard?.description || "", "character");
      else if (id === "charPersonality") pushMsg("system", charCard?.personality || "", "character");
      else if (id === "scenario") pushMsg("system", charCard?.scenario || "", "character");
      else if (id === "dialogueExamples") pushMsg("system", charCard?.mes_example || "", "character");
      else if (id === "chatHistory") {
        for (const hm of historyMsgs) if (hm.content.trim()) result.push(hm);
        insertedHistory = true;
      } else if (def && def.content) {
        pushMsg(def.role || "system", def.content, "preset");
      }
    }

    if (!insertedHistory) {
      if (charCard?.system_prompt) pushMsg("system", charCard.system_prompt, "character");
      if (wiBefore) pushMsg("system", wiBefore, "worldInfo");
      if (charCard?.description) pushMsg("system", charCard.description, "character");
      if (wiAfter) pushMsg("system", wiAfter, "worldInfo");
      for (const hm of historyMsgs) if (hm.content.trim()) result.push(hm);
    }

    // Universal auto-status tracking protocol (works for ANY character card without built-in status bar!)
    if (assistant.autoStatusTrack) {
      pushMsg(
        "system",
        "【状态同步协议】每次回复正文末尾请附带一个简洁的 <StatusBlock> 块（记录当前状态变化，格式：\n- 当前时间：...\n- 当前地点：...\n- 当前穿着：...\n- 当前心情：...\n- 内心想法：...\n- 当前动作：...\n），系统会自动解析并美化展示在右侧角色状态栏。",
        "preset"
      );
    }

    const totalChars = sec.preset.chars + sec.character.chars + sec.worldInfo.chars + sec.memory.chars + sec.history.chars;
    const totalTokens = sec.preset.tokens + sec.character.tokens + sec.worldInfo.tokens + sec.memory.tokens + sec.history.tokens;
    const maxContext = Number(preset?.openai_max_context || 32768);
    const maxResponse = Number(preset?.openai_max_tokens || 2048);
    const percent = Math.min(100, Math.round((totalTokens / Math.max(1, maxContext)) * 100));

    return {
      messages: result,
      stats: {
        totalChars,
        totalTokens,
        maxContext,
        maxResponse,
        percent,
        sections: sec,
        activeWiNames: activeWi.map((e) => e.comment || (Array.isArray(e.key) ? e.key[0] : "条目") || "条目"),
        matchedMemories,
        hiddenCount: (chatMessages || []).length - visibleChat.length,
      },
    };
  }

  function buildOpenAIMessages(opts) {
    return buildPromptWithStats(opts).messages;
  }

  window.TavernEngine = {
    getVars: () => ({ ...vars }),
    setVar: (k, v) => { vars[k] = v; saveVars(); },
    deleteVar: (k) => { delete vars[k]; saveVars(); },
    clearVars: () => { vars = {}; saveVars(); },
    countChars,
    estimateTokens,
    expandMacros,
    applyAppearanceAnchors,
    runSlashCommand,
    applyRegexScripts,
    extractStatusData,
    parseStatusPanelFromText,
    stripStatusPanel,
    buildSandboxedHtmlBlock,
    renderMessageHtml,
    normalizeWorldEntries,
    recallVectorMemories,
    buildMemoryInjectionText,
    buildPromptWithStats,
    buildOpenAIMessages,
  };
})();
