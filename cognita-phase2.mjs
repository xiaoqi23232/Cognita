/* ==========================================================================
   Cognita v5 Phase 2 Engine (cognita-phase2.mjs — v29)
   - Skill Memory + 6-Dim Action Authorization (v5 §08, §08.5, §09)
   - Nightly Reflection & Learning Loop + Anti-Examples (v5 §13, §18.8)
   - OneBot v11 / SnowLuma QQ Bridge + Session FIFO Queue (v5 §03.5, §14)
   - Local Companion Services (bge-m3, Breeze TTS 2, SnowLuma) + TTS Proxy
   - Audit Log & 9-Metric Health Dashboard (v5 §18.9)
   ========================================================================== */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execFileSync } from "node:child_process";

function safeId(s) {
  return String(s || "").replace(/[^A-Za-z0-9_\-\u4e00-\u9fa5]/g, "_").slice(0, 64);
}

function loadJson(fp, fallback) {
  try {
    if (!fs.existsSync(fp)) return fallback;
    return JSON.parse(fs.readFileSync(fp, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return fallback;
  }
}

function saveJson(fp, data) {
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  const payload = JSON.stringify(data, null, 2);
  const tmp = `${fp}.tmp.${process.pid}.${Math.random().toString(36).slice(2, 6)}`;
  try {
    fs.writeFileSync(tmp, payload, "utf8");
    fs.renameSync(tmp, fp);
  } catch {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
    fs.writeFileSync(fp, payload, "utf8");
  }
}

function tcpOpen(host, port, timeoutMs = 700) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host, port: Number(port) });
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      try { sock.destroy(); } catch {}
      resolve(ok);
    };
    sock.setTimeout(timeoutMs);
    sock.once("connect", () => finish(true));
    sock.once("timeout", () => finish(false));
    sock.once("error", () => finish(false));
  });
}

function resolveSnowPort(snowDir) {
  try {
    const dir = path.join(snowDir, "config");
    const files = fs.readdirSync(dir).filter((f) => /^onebot_.*\.json$/.test(f));
    if (files.length) {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, files[0]), "utf8"));
      const nets = raw.networks || {};
      const ws = (nets.wsServers || nets.websocketServers || [])[0] || {};
      const http = (nets.httpServers || [])[0] || {};
      return Number(ws.port || http.port || 3001);
    }
  } catch {}
  return 3001;
}

export function createCognitaPhase2(ctx) {
  const {
    cognitaDir,
    externalSrc,
    readSettings,
    getBeliefs,
    saveBeliefs,
    auditLog,
    runBrainTurn,
    pickStickerFile,
    saveAutoSticker,
    runDailyDigest,
    purgeTempCache,
    getHealthSummary,
    runWebBrief,
    runBiliRadar,
    getRecentTurnsForReflect,
    callFastLlm,
  } = ctx;
  let lastReflectAt = 0;
  let lastAutoAuditAt = 0;
  let lastRecheckAt = 0;

  const activeSkillsDir = path.join(cognitaDir, "skills", "active");
  const supersededSkillsDir = path.join(cognitaDir, "skills", "superseded");
  const stateDir = path.join(cognitaDir, "state");
  const logsDir = path.join(cognitaDir, "logs");

  const grantsFile = path.join(stateDir, "auth-grants.json");
  const learnFile = path.join(stateDir, "learn-candidates.json");
  const antiFile = path.join(stateDir, "anti-examples.json");
  const marksFile = path.join(stateDir, "feedback-marks.jsonl");
  const auditFile = path.join(stateDir, "audit.jsonl");

  function ensurePhase2Dirs() {
    fs.mkdirSync(activeSkillsDir, { recursive: true });
    fs.mkdirSync(supersededSkillsDir, { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });
  }

  /* ========================================================================
     A. Skill Memory + 6-Dim Action Authorization (§08, §08.5, §09)
     ======================================================================== */

  function ensureStarterSkills() {
    ensurePhase2Dirs();
    const existing = fs.readdirSync(activeSkillsDir).filter((f) => f.endsWith(".json"));
    if (!existing.length) {
      // One-time read-only copy from F:\yy\Cognita\data\skills\active if available
      try {
        const extDir = path.join(externalSrc, "data", "skills", "active");
        if (fs.existsSync(extDir)) {
          for (const f of fs.readdirSync(extDir).filter((x) => x.endsWith(".json"))) {
            fs.copyFileSync(path.join(extDir, f), path.join(activeSkillsDir, f));
          }
        }
      } catch {}
    }

    const starters = [
      {
        kid: "k_health_check",
        goal: "自检本地记忆、向量与伴生服务健康状态",
        domain: "work",
        danger: "readonly",
        precond: { app: "Cognita", resolution: [1440, 900], screenHash: "local-api", checkpoint: "中转站在线" },
        steps: [{ do: "read", target: "/api/cognita/bootstrap" }, { do: "read", target: "/api/cognita/services/status" }],
        expect: "返回九项健康指标与伴生服务状态",
        stats: { ok: 1, fail: 0, consecutiveFail: 0, avgMs: 28, lastFail: "" },
        version: 1,
        status: "active",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        kid: "k_web_brief",
        goal: "联网深搜热点或指定话题并整理简报（聊天可自动触发）",
        domain: "life",
        danger: "readonly",
        precond: { app: "PhoneBrowser", resolution: [1440, 900], screenHash: "web", checkpoint: "网络可达" },
        steps: [{ do: "read", target: "bing_search" }, { do: "act", action: "summarize_brief" }],
        expect: "返回 3 条带链接摘要与一句速览",
        stats: { ok: 0, fail: 0, consecutiveFail: 0, avgMs: 0, lastFail: "" },
        version: 1,
        status: "active",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        kid: "k_bili_radar",
        goal: "追踪 B 站热门/指定主题视频并生成安利清单（聊天可自动触发）",
        domain: "life",
        danger: "readonly",
        precond: { app: "Bilibili", resolution: [1440, 900], screenHash: "bili", checkpoint: "网络可达" },
        steps: [{ do: "read", target: "site:bilibili.com/video" }],
        expect: "返回带 BV 号与标题的 B 站视频清单",
        stats: { ok: 0, fail: 0, consecutiveFail: 0, avgMs: 0, lastFail: "" },
        version: 1,
        status: "active",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        kid: "k_daily_digest",
        goal: "整理当日对话并保护未了结事项生成摘要",
        domain: "chat",
        danger: "normal",
        precond: { app: "Cognita", resolution: [1440, 900], screenHash: "events", checkpoint: "事件层可读" },
        steps: [{ do: "read", target: "events/events.jsonl" }, { do: "act", action: "extract_open_loops_then_digest" }],
        expect: "open_loops 不减少且写入最新摘要",
        stats: { ok: 1, fail: 0, consecutiveFail: 0, avgMs: 110, lastFail: "" },
        version: 1,
        status: "active",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        kid: "k_clear_cache",
        goal: "清理临时缓存文件（不可逆演示技能）",
        domain: "work",
        danger: "irreversible",
        precond: { app: "Cognita", resolution: [1440, 900], screenHash: "disk", checkpoint: "确认无写入任务" },
        steps: [{ do: "act", action: "purge_temp_cache" }],
        expect: "释放临时缓存目录（每次必须当场单次确认）",
        stats: { ok: 0, fail: 0, consecutiveFail: 0, avgMs: 0, lastFail: "" },
        version: 1,
        status: "active",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ];
    for (const sk of starters) {
      const fp = path.join(activeSkillsDir, safeId(sk.kid) + ".json");
      if (!fs.existsSync(fp)) saveJson(fp, sk);
    }
  }

  function listSkills() {
    ensureStarterSkills();
    const active = fs.readdirSync(activeSkillsDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => loadJson(path.join(activeSkillsDir, f), null))
      .filter(Boolean)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const superseded = fs.readdirSync(supersededSkillsDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => loadJson(path.join(supersededSkillsDir, f), null))
      .filter(Boolean)
      .sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));
    return { active, superseded };
  }

  function getSkill(kid) {
    ensureStarterSkills();
    return loadJson(path.join(activeSkillsDir, safeId(kid) + ".json"), null);
  }

  function loadGrants() {
    ensurePhase2Dirs();
    const arr = loadJson(grantsFile, []);
    if (!Array.isArray(arr)) return [];
    // Auto-deduplicate any legacy duplicate active permanent grants for the same skill+version
    const seenPerm = new Set();
    let changed = false;
    const cleaned = [];
    for (const g of arr) {
      if (g?.active && g.duration === "permanent") {
        const k = `${g.skillId}@v${g.skillVersion || 1}`;
        if (seenPerm.has(k)) { changed = true; continue; }
        seenPerm.add(k);
      }
      cleaned.push(g);
    }
    if (changed) saveGrants(cleaned);
    return cleaned;
  }

  function saveGrants(arr) {
    saveJson(grantsFile, arr.slice(-120));
  }

  function invalidateGrantsForSkill(kid, oldVersion, reason) {
    const grants = loadGrants();
    let changed = false;
    for (const g of grants) {
      if (g.skillId === kid && g.skillVersion === oldVersion && g.active) {
        g.active = false;
        g.revokedReason = reason;
        g.revokedAt = Date.now();
        changed = true;
      }
    }
    if (changed) saveGrants(grants);
  }

  function upsertSkill(input) {
    ensureStarterSkills();
    const kid = safeId(input.kid || `k_${Date.now().toString(36)}`);
    const fp = path.join(activeSkillsDir, kid + ".json");
    const prev = loadJson(fp, null);
    const danger = ["readonly", "normal", "irreversible"].includes(input.danger) ? input.danger : "normal";
    const nextVer = prev ? (Number(prev.version) || 1) + 1 : 1;

    if (prev) {
      saveJson(path.join(supersededSkillsDir, `${kid}.v${prev.version || 1}.${Date.now()}.json`), {
        ...prev,
        status: "superseded",
        archivedAt: Date.now(),
      });
      invalidateGrantsForSkill(kid, prev.version || 1, `技能升级至 v${nextVer}`);
    }

    const next = {
      kid,
      goal: String(input.goal || "").trim() || "未命名技能",
      domain: String(input.domain || "generic"),
      danger,
      precond: input.precond && typeof input.precond === "object"
        ? input.precond
        : { app: "desktop", resolution: [1920, 1080], screenHash: "", checkpoint: String(input.checkpoint || "") },
      steps: Array.isArray(input.steps) ? input.steps : [],
      expect: String(input.expect || ""),
      stats: prev ? { ...(prev.stats || {}), consecutiveFail: 0 } : { ok: 0, fail: 0, consecutiveFail: 0, avgMs: 0, lastFail: "" },
      version: nextVer,
      status: "active",
      createdAt: prev ? (prev.createdAt || Date.now()) : Date.now(),
      updatedAt: Date.now(),
    };
    saveJson(fp, next);
    auditLog("skill", prev ? "upgrade" : "create", `${kid}@v${nextVer} (${danger})`, "ok");
    return { ok: true, skill: next };
  }

  function rollbackSkill(kid) {
    ensureStarterSkills();
    const id = safeId(kid);
    const files = fs.readdirSync(supersededSkillsDir)
      .filter((f) => f.startsWith(id + ".v") && f.endsWith(".json"))
      .sort()
      .reverse();
    if (!files.length) return { ok: false, error: "没有可回滚的旧版本" };
    const oldSkill = loadJson(path.join(supersededSkillsDir, files[0]), null);
    if (!oldSkill) return { ok: false, error: "旧版本文件损坏" };

    const curFp = path.join(activeSkillsDir, id + ".json");
    const cur = loadJson(curFp, null);
    if (cur) {
      saveJson(path.join(supersededSkillsDir, `${id}.v${cur.version || 1}.${Date.now()}.json`), {
        ...cur,
        status: "superseded",
        archivedAt: Date.now(),
      });
    }
    const restored = { ...oldSkill, status: "active", updatedAt: Date.now() };
    delete restored.archivedAt;
    saveJson(curFp, restored);
    auditLog("skill", "rollback", `${id}->v${restored.version}`, "ok");
    return { ok: true, skill: restored };
  }

  function setSkillStatus(kid, status) {
    const id = safeId(kid);
    const fp = path.join(activeSkillsDir, id + ".json");
    const sk = loadJson(fp, null);
    if (!sk) return { ok: false, error: "技能不存在" };
    sk.status = status;
    if (status === "active" && sk.stats) sk.stats.consecutiveFail = 0;
    sk.updatedAt = Date.now();
    saveJson(fp, sk);
    auditLog("skill", "status_change", `${id}->${status}`, "ok");
    return { ok: true, skill: sk };
  }

  function grantAuth({ skillId, duration = "once", scope = "skill", budgetSteps = 10 }) {
    const sk = getSkill(skillId);
    if (!sk) return { ok: false, denyAt: "scope", reason: `技能不存在：${skillId}`, suggestion: "请先创建或选择有效技能" };
    if (sk.danger === "irreversible" && duration === "permanent") {
      auditLog("auth_deny", "irreversible_permanent", skillId, "denied", true);
      return {
        ok: false,
        denyAt: "danger",
        reason: "不可逆操作禁止设置长期授权，每次必须当场单独确认",
        suggestion: "请改为「这一次」单次授权，或把步骤改为先备份再执行",
      };
    }
    const grants = loadGrants();
    if (duration === "permanent") {
      const existingPerm = grants.find((g) => g.active && g.duration === "permanent" && g.skillId === sk.kid && Number(g.skillVersion || 1) === Number(sk.version || 1));
      if (existingPerm) {
        return {
          ok: false,
          alreadyGranted: true,
          denyAt: "duplicate",
          reason: `技能 ${sk.kid}@v${sk.version || 1} 已拥有长期授权，无需重复授予`,
          suggestion: "如需取消请点击右侧授权表中的「收回」",
          grant: existingPerm,
        };
      }
    }
    const now = Date.now();
    const expiresAt = duration === "10m" ? now + 10 * 60 * 1000 : (duration === "permanent" ? 0 : now + 5 * 60 * 1000);
    const grant = {
      gid: `g_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      skillId: sk.kid,
      skillVersion: sk.version || 1,
      danger: sk.danger,
      scope: String(scope || "skill"),
      duration,
      token: crypto.randomBytes(12).toString("hex"),
      used: false,
      budgetSteps: Math.max(1, Number(budgetSteps) || 10),
      createdAt: now,
      expiresAt,
      active: true,
    };
    grants.unshift(grant);
    saveGrants(grants);
    auditLog("auth_grant", `${sk.kid}@v${sk.version}`, duration, "granted");
    return { ok: true, grant };
  }

  function revokeGrant(gid) {
    const grants = loadGrants();
    const g = grants.find((x) => x.gid === gid);
    if (!g) return { ok: false, error: "授权不存在" };
    g.active = false;
    g.revokedAt = Date.now();
    g.revokedReason = "人工收回";
    saveGrants(grants);
    auditLog("auth_revoke", g.skillId, gid, "revoked");
    return { ok: true };
  }

  async function checkAndRunSkill(kid, optsRun = {}) {
    const sk = getSkill(kid);
    if (!sk) return { ok: false, denyAt: "scope", reason: "技能不存在", suggestion: "刷新技能列表" };
    if (sk.status === "degraded") {
      return {
        ok: false,
        denyAt: "danger",
        reason: "该技能已连续失败降级（degraded），禁止自动调用",
        suggestion: "请先检查步骤、回滚旧版或手动恢复为 active",
      };
    }

    if (sk.danger !== "readonly") {
      const now = Date.now();
      const grants = loadGrants();
      const match = grants.find((g) =>
        g.active &&
        g.skillId === sk.kid &&
        g.skillVersion === (sk.version || 1) &&
        (!g.expiresAt || g.expiresAt > now) &&
        (g.duration !== "once" || !g.used)
      );
      if (!match) {
        const verMismatch = grants.some((g) => g.skillId === sk.kid && g.skillVersion !== (sk.version || 1));
        const reason = verMismatch
          ? `技能 ${sk.kid} 已升级到 v${sk.version}，旧版授权已失效，需按新版重新授权`
          : `执行${sk.danger === "irreversible" ? "不可逆" : "普通"}技能「${sk.goal}」前需要先授权`;
        auditLog("auth_deny", sk.kid, "run_blocked", reason, true);
        return { ok: false, denyAt: sk.danger === "irreversible" ? "danger" : "credential", reason, suggestion: "点击「🔑 单次授权」后再试跑" };
      }
      if (match.duration === "once") {
        match.used = true;
        match.active = false;
        saveGrants(grants);
      }
    }

    const t0 = Date.now();
    const fp = path.join(activeSkillsDir, safeId(sk.kid) + ".json");
    sk.stats = sk.stats || { ok: 0, fail: 0, consecutiveFail: 0, avgMs: 0, lastFail: "" };
    if (optsRun.simulateFail) {
      sk.stats.fail = (sk.stats.fail || 0) + 1;
      sk.stats.consecutiveFail = (sk.stats.consecutiveFail || 0) + 1;
      sk.stats.lastFail = String(optsRun.failReason || "目标区域未按预期变化");
      if (sk.stats.consecutiveFail >= 3) {
        sk.status = "degraded";
        auditLog("skill_degraded", sk.kid, "degrade", sk.stats.lastFail, true);
      }
      sk.updatedAt = Date.now();
      saveJson(fp, sk);
      return { ok: false, text: `试跑失败（连败 ${sk.stats.consecutiveFail} 次${sk.status === "degraded" ? " → 已自动降级 degraded" : ""}）`, skill: sk };
    }

    let detail = "";
    try {
      if (sk.kid === "k_health_check") {
        const sv = await servicesStatus();
        const onlineNames = sv.services.filter((x) => x.online).map((x) => x.id);
        const hInfo = getHealthSummary ? getHealthSummary() : {};
        detail = `事件 ${hInfo.eventsCount ?? "-"} 条 · 结论 ${hInfo.beliefsTotal ?? "-"} 条 · 在线伴生服务 ${onlineNames.length ? onlineNames.join("/") : "无"}`;
      } else if (sk.kid === "k_web_brief" && runWebBrief) {
        const wr = await runWebBrief(optsRun.query || "今日科技与游戏热点");
        detail = wr?.summary || "未检索到有效资讯";
      } else if (sk.kid === "k_bili_radar" && runBiliRadar) {
        const br = await runBiliRadar(optsRun.query || "热门游戏动漫");
        detail = br?.summary || "未检索到 B 站相关视频";
      } else if (sk.kid === "k_daily_digest" && runDailyDigest) {
        const dr = await runDailyDigest();
        detail = dr?.ok ? `已整理 ${dr.summarized || 0} 条近期事件并保护未了结约定` : (dr?.skipped === "not_enough_new" ? "暂无新增需摘要事件，未了结约定完好" : `摘要跳过：${dr?.error || dr?.skipped || "完成"}`);
      } else if (sk.kid === "k_clear_cache" && purgeTempCache) {
        const pr = purgeTempCache();
        detail = `已清理 ${pr.removed || 0} 个过期快照（保留最近 10 份）`;
      }
    } catch (e) {
      detail = `执行附注：${e.message}`;
    }

    const ms = Math.max(15, Date.now() - t0);
    sk.stats.ok = (sk.stats.ok || 0) + 1;
    sk.stats.consecutiveFail = 0;
    sk.stats.avgMs = sk.stats.avgMs ? Math.round((sk.stats.avgMs + ms) / 2) : ms;
    sk.status = "active";
    sk.updatedAt = Date.now();
    saveJson(fp, sk);
    auditLog("skill_run", `${sk.kid}@v${sk.version}`, "execute", detail || `ok (${ms}ms)`);
    return { ok: true, ms, output: detail, text: `技能「${sk.goal}」执行通过 (${ms}ms)${detail ? ` · ${detail}` : ""}`, skill: sk };
  }

  /* ========================================================================
     B. Nightly Reflection & Learning Loop (§13 & §18.8)
     ======================================================================== */

  function readMarks(limit = 200) {
    try {
      if (!fs.existsSync(marksFile)) return [];
      return fs.readFileSync(marksFile, "utf8").split(/\r?\n/).filter(Boolean).slice(-limit)
        .map((l) => { try { return JSON.parse(l); } catch { return null; } })
        .filter(Boolean);
    } catch { return []; }
  }

  function markFeedback(session, text, who = "peer") {
    if (who === "self") return null;
    const t = String(text || "").trim();
    if (t.length < 2 || t.length > 240) return null;
    let kind = "";
    if (/(好乖|真棒|喜欢你这样|说得好|好贴心|好可爱|夸夸|太懂我了)/.test(t)) kind = "praised";
    else if (/(太啰嗦|别说教|别老是|烦死|太长了|不要这样说|别发这么多|好敷衍)/.test(t)) kind = "disliked";
    else if (/(记错了|不是这样|我说的是|搞错了|别叫我|不要叫我)/.test(t)) kind = "corrected";
    if (!kind) return null;
    ensurePhase2Dirs();
    const row = { at: Date.now(), session: String(session || ""), kind, text: t.slice(0, 120) };
    fs.appendFileSync(marksFile, JSON.stringify(row) + "\n", "utf8");
    return row;
  }

  function getPromptRules() {
    ensurePhase2Dirs();
    const items = loadJson(learnFile, []);
    const anti = loadJson(antiFile, []);
    const approvedRules = items.filter((x) => x.status === "approved").slice(-8).map((x) => String(x.text || "").trim()).filter(Boolean);
    const antiRules = anti.slice(-10).map((x) => `${x.text}${x.reason ? `（原因：${x.reason}）` : ""}`).filter(Boolean);
    let promptBlock = "";
    if (approvedRules.length) promptBlock += `【已学会并生效的相处准则】\n${approvedRules.map((r) => `- ${r}`).join("\n")}\n`;
    if (antiRules.length) promptBlock += `【主人明确否决的反例红线（绝不再犯）】\n${antiRules.map((r) => `- 禁止：${r}`).join("\n")}\n`;
    return { approvedRules, antiRules, promptBlock };
  }

  function listLearn() {
    ensurePhase2Dirs();
    const items = loadJson(learnFile, []);
    const anti = loadJson(antiFile, []);
    // Left column shows both pending candidates and disabled rules returned from the right column
    const pending = items.filter((x) => x.status === "pending" || x.status === "disabled");
    const disabled = items.filter((x) => x.status === "disabled");
    const approved = items.filter((x) => x.status === "approved");
    const rejected = items.filter((x) => x.status === "rejected");
    const decided = approved.length + rejected.length;
    const approveRate = decided >= 5 ? Math.round((approved.length / decided) * 100) : 0;
    const driftWarn = decided >= 5 && approveRate > 90;
    const pr = getPromptRules();
    return {
      ok: true,
      pending,
      disabled,
      approved,
      rejected,
      antiExamples: anti.slice(-30).reverse(),
      antiCount: anti.length,
      marksCount: readMarks(200).length,
      approveRate,
      driftWarn,
      lastReflectAt,
      lastAutoAuditAt,
      lastRecheckAt,
      approvedRules: pr.approvedRules,
      antiRules: pr.antiRules,
      promptBlock: pr.promptBlock,
    };
  }

  function reflectLearn() {
    ensurePhase2Dirs();
    const beliefs = getBeliefs ? getBeliefs() : [];
    const items = loadJson(learnFile, []);
    const anti = loadJson(antiFile, []);
    const seen = new Set(items.map((x) => x.text));
    const antiSet = new Set(anti.map((x) => x.text));
    let added = 0;

    for (const b of beliefs) {
      const txt = String(b.predicate || b.text || "").trim();
      if (b.status !== "pending" || !txt || seen.has(txt) || antiSet.has(txt)) continue;
      items.unshift({
        cid: `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        kind: b.kind || b.type || "fact",
        text: txt,
        beliefId: b.bid || b.id,
        evidence: Array.isArray(b.evidence) ? b.evidence : [],
        status: "pending",
        createdAt: Date.now(),
      });
      seen.add(txt);
      added++;
    }

    const marks = readMarks(200);
    const byKind = { praised: [], disliked: [], corrected: [] };
    for (const m of marks) if (byKind[m.kind]) byKind[m.kind].push(m);
    const ruleText = {
      praised: "主人多次夸赞当前亲切自然的说话方式，可继续保持",
      disliked: "主人多次嫌弃回复偏啰嗦/说教/敷衍，说话需更精简真诚",
      corrected: "主人多次纠正记忆或称呼细节，回复前需更谨慎核对结论层",
    };
    for (const [k, arr] of Object.entries(byKind)) {
      if (arr.length >= 3) {
        const txt = ruleText[k];
        if (!seen.has(txt) && !antiSet.has(txt)) {
          items.unshift({
            cid: `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            kind: "style",
            text: txt,
            evidence: arr.slice(-5).map((x) => x.at),
            status: "pending",
            createdAt: Date.now(),
          });
          seen.add(txt);
          added++;
        }
      }
    }

    lastReflectAt = Date.now();
    if (added) {
      saveJson(learnFile, items.slice(0, 300));
      auditLog("learn", "reflect", `added:${added}`, "ok");
    }
    return { added, ...listLearn() };
  }

  function approveLearn(cid, { reviewedBy = "owner", reason = "" } = {}) {
    const items = loadJson(learnFile, []);
    const it = items.find((x) => x.cid === cid);
    if (!it) return { ok: false, error: "候选不存在" };
    it.status = "approved";
    it.reviewedBy = reviewedBy;
    if (reason) it.reason = String(reason).slice(0, 80);
    it.decidedAt = Date.now();
    saveJson(learnFile, items);

    if (it.beliefId && getBeliefs && saveBeliefs) {
      const bl = getBeliefs();
      const b = bl.find((x) => (x.bid || x.id) === it.beliefId);
      if (b) { b.status = "active"; b.reviewedBy = reviewedBy; saveBeliefs(bl); }
    }
    auditLog("learn_approve", cid, reviewedBy === "ai-auto" ? "ai_approve" : "approve", it.text.slice(0, 60));
    return { ok: true, item: it };
  }

  function recordRulesInjected() {
    try {
      const items = loadJson(learnFile, []);
      let changed = false;
      for (const it of items) {
        if (it.status === "approved") {
          it.injectCount = Number(it.injectCount || 0) + 1;
          changed = true;
        }
      }
      if (changed) saveJson(learnFile, items);
    } catch {}
  }

  async function deepReflectLearn() {
    ensurePhase2Dirs();
    if (!getRecentTurnsForReflect || !callFastLlm) {
      return { ok: false, error: "深度反思依赖未就绪", ...listLearn() };
    }
    const turnsText = getRecentTurnsForReflect(30);
    if (!turnsText || turnsText.length < 40) return { ok: true, added: 0, text: "近期对话记录不足，暂无法深度复盘", ...listLearn() };
    const items = loadJson(learnFile, []);
    const anti = loadJson(antiFile, []);
    const seen = new Set(items.map((x) => x.text));
    const antiSet = new Set(anti.map((x) => x.text));
    try {
      const out = await callFastLlm([
        { role: "system", content: "你是 AI 伴侣的深度相处反思教练。通读最近双人对话，提炼 1~3 条最细腻、最实用的相处默契或语气改进规则（例如主人说反话/撒娇的真实意图、回复长度偏好、喜欢被怎么哄）。避免与已有规则或反例重复。严格只输出 JSON：{\"candidates\":[{\"kind\":\"style|pref\",\"text\":\"20~45字具体相处规则\"}]}" },
        { role: "user", content: `已有规则：${[...seen].slice(0, 10).join("；") || "无"}\n反例红线：${[...antiSet].slice(0, 8).join("；") || "无"}\n\n最近对话：\n${turnsText.slice(0, 4200)}` },
      ], { maxTokens: 1200, lowThinking: true, json: true, tier: "reflect" });
      const m = String(out?.content || "").match(/\{[\s\S]*\}/);
      let added = 0;
      if (m) {
        const parsed = JSON.parse(m[0]);
        for (const c of (parsed.candidates || []).slice(0, 3)) {
          const txt = String(c.text || "").trim();
          if (txt.length < 6 || seen.has(txt) || antiSet.has(txt)) continue;
          items.unshift({
            cid: `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            kind: c.kind === "pref" ? "pref" : "style",
            text: txt,
            evidence: ["llm-deep-reflect"],
            status: "pending",
            createdAt: Date.now(),
          });
          seen.add(txt);
          added++;
        }
      }
      lastReflectAt = Date.now();
      if (added) {
        saveJson(learnFile, items.slice(0, 300));
        auditLog("learn", "deep_reflect", `added:${added}`, "ok");
      }
      return { ok: true, added, text: added ? `AI 深度复盘完成：提炼出 ${added} 条高质量相处建议` : "AI 深度复盘完成：当前暂无新的改进建议", ...listLearn() };
    } catch (e) {
      return { ok: false, error: e.message, text: `深度复盘失败：${e.message}`, ...listLearn() };
    }
  }

  function parseLooseJson(rawText) {
    const clean = String(rawText || "").replace(/```(?:json)?/gi, "").trim();
    const m = clean.match(/\{[\s\S]*\}/);
    if (!m) return null;
    const body = m[0];
    try { return JSON.parse(body); } catch {}
    try {
      const fixed = body
        .replace(/,\s*([}\]])/g, "$1")
        .replace(/[\u201c\u201d]/g, "'");
      return JSON.parse(fixed);
    } catch {}
    // Fallback regex extractor for approve/reject/disable/rewrite arrays
    const grabSection = (key) => {
      const sm = body.match(new RegExp(`"${key}"\\s*:\\s*\\[([\\s\\S]*?)\\]`));
      if (!sm) return [];
      const arr = [];
      if (key === "rewrite") {
        const re = /"cid"\s*:\s*"([^"]+)"[^}]*?"newText"\s*:\s*"([^"]+)"(?:[^}]*?"reason"\s*:\s*"([^"]*)")?/g;
        let im;
        while ((im = re.exec(sm[1])) !== null) arr.push({ cid: im[1], newText: im[2], reason: im[3] || "" });
      } else {
        const re = /"cid"\s*:\s*"([^"]+)"[^}]*?"reason"\s*:\s*"([^"]*)"/g;
        let im;
        while ((im = re.exec(sm[1])) !== null) arr.push({ cid: im[1], reason: im[2] });
      }
      return arr;
    };
    const approve = grabSection("approve");
    const reject = grabSection("reject");
    const disable = grabSection("disable");
    const rewrite = grabSection("rewrite");
    if (approve.length || reject.length || disable.length || rewrite.length) {
      return { approve, reject, disable, rewrite, note: "" };
    }
    return null;
  }

  async function autoAuditLearn() {
    ensurePhase2Dirs();
    if (!callFastLlm) return { ok: false, error: "AI 审核模型未就绪", ...listLearn() };
    const items = loadJson(learnFile, []);
    // Only auto-review fresh pending items (respect manually disabled items!)
    const pending = items.filter((x) => x.status === "pending").slice(0, 12);
    lastAutoAuditAt = Date.now();
    if (!pending.length) {
      return { ok: true, reviewed: 0, approved: 0, rejected: 0, text: "学习反思初审完成：当前无待审核候选", ...listLearn() };
    }
    const approvedList = items.filter((x) => x.status === "approved").slice(0, 16).map((x) => `- ${x.text}`).join("\n") || "（暂无）";
    const anti = loadJson(antiFile, []);
    const antiStr = anti.slice(-15).map((a) => `- ${a.text}（${a.reason || ""}）`).join("\n") || "（暂无）";
    const candStr = pending.map((c, i) => `${i + 1}. [${c.cid}] (${c.kind || "style"}) ${c.text}`).join("\n");
    try {
      const out = await callFastLlm([
        { role: "system", content: "你是 AI 伴侣「小鲸鱼」的学习反思回路全自动审核员（使用 fast 模型）。逐条审核左侧【待审核候选规则】：\n1. approve（通过移到右侧生效）：具体、实用、贴合软萌/病娇双面反差人设或主人真实喜好，且不与已有生效规则重复、不违背反例红线。\n2. dismiss（仅丢弃归档，绝不写入禁止红线）：与已有生效规则重复/冗余，或属于临时一次性安排（如今晚几点做什么、正在修某个Bug）——这类并非学歪，千万别当成禁止红线！\n3. reject（真正学歪/违背人设/令人反感，写入禁止反例红线）：只有明显学歪、模板化说教、违背人设或触碰反例红线的才放入 reject。\n严格只输出一行合法 JSON（字符串内禁止出现英文双引号）：{\"approve\":[{\"cid\":\"...\",\"reason\":\"12字内理由\"}],\"dismiss\":[{\"cid\":\"...\",\"reason\":\"12字内重复或临时原因\"}],\"reject\":[{\"cid\":\"...\",\"reason\":\"12字内学歪原因\"}],\"note\":\"一句总结\"}" },
        { role: "user", content: `【右侧已生效规则】\n${approvedList}\n\n【反例回收站红线】\n${antiStr}\n\n【左侧待审核候选】\n${candStr}` },
      ], { maxTokens: 1200, lowThinking: true, json: true, tier: "learn_audit" });
      const parsed = parseLooseJson(out?.content);
      let approved = 0, rejected = 0, dismissed = 0;
      if (parsed) {
        const now = Date.now();
        const isBenignDropReason = (reason) => /(重复|冗余|临时|一次性|过期|短期|过时)/.test(String(reason || ""));
        for (const a of (parsed.approve || [])) {
          const it = items.find((x) => x.cid === a.cid && x.status === "pending");
          if (!it) continue;
          it.status = "approved";
          it.reviewedBy = "ai-auto";
          it.reason = String(a.reason || "AI 自动通过").slice(0, 80);
          it.decidedAt = now;
          if (it.beliefId && getBeliefs && saveBeliefs) {
            const bl = getBeliefs();
            const b = bl.find((x) => (x.bid || x.id) === it.beliefId);
            if (b && b.status === "pending") { b.status = "active"; b.reviewedBy = "ai-auto-learn"; saveBeliefs(bl); }
          }
          approved++;
        }
        for (const dm of (parsed.dismiss || [])) {
          const it = items.find((x) => x.cid === dm.cid && x.status === "pending");
          if (!it) continue;
          const cleanReason = String(dm.reason || "重复或临时内容自动过滤").trim().slice(0, 80);
          it.status = "rejected";
          it.reviewedBy = "ai-auto-dismiss";
          it.reason = cleanReason;
          it.decidedAt = now;
          if (it.beliefId && getBeliefs && saveBeliefs) {
            const bl = getBeliefs();
            const b = bl.find((x) => (x.bid || x.id) === it.beliefId);
            if (b && b.status === "pending") { b.status = "superseded"; b.note = cleanReason; b.reviewedBy = "ai-auto-learn"; saveBeliefs(bl); }
          }
          dismissed++;
        }
        for (const r of (parsed.reject || [])) {
          const it = items.find((x) => x.cid === r.cid && x.status === "pending");
          if (!it) continue;
          const cleanReason = String(r.reason || "AI 自动审核否决").trim().slice(0, 80);
          const benign = isBenignDropReason(cleanReason);
          it.status = "rejected";
          it.reviewedBy = benign ? "ai-auto-dismiss" : "ai-auto";
          it.reason = cleanReason;
          it.decidedAt = now;
          // NEVER pollute anti-examples ("禁止红线") with benign duplicates or temporary items!
          if (!benign && !anti.some((a) => a.text === it.text)) {
            anti.push({ text: it.text, reason: `AI自动否决：${cleanReason}`, at: now, by: "ai" });
          }
          if (it.beliefId && getBeliefs && saveBeliefs) {
            const bl = getBeliefs();
            const b = bl.find((x) => (x.bid || x.id) === it.beliefId);
            if (b && b.status === "pending") { b.status = "superseded"; b.note = cleanReason; b.reviewedBy = "ai-auto-learn"; saveBeliefs(bl); }
          }
          if (benign) dismissed++;
          else rejected++;
        }
        if (approved || rejected || dismissed) {
          saveJson(learnFile, items.slice(0, 300));
          if (rejected) saveJson(antiFile, anti.slice(-300));
        }
        auditLog("learn", "ai_auto_audit", `reviewed:${pending.length},approved:${approved},dismissed:${dismissed},rejected:${rejected}`, "ok");
        const msg = `AI 自动初审完成：审查 ${pending.length} 条 → 通过生效 ${approved} 条，过滤重复/临时 ${dismissed} 条，学歪进红线 ${rejected} 条。${parsed.note || ""}`;
        return { ok: true, reviewed: pending.length, approved, dismissed, rejected, text: msg, ...listLearn() };
      }
      return { ok: true, reviewed: pending.length, approved: 0, rejected: 0, text: "AI 初审未返回有效决策", ...listLearn() };
    } catch (e) {
      return { ok: false, error: e.message, text: `AI 自动初审失败：${e.message}`, ...listLearn() };
    }
  }

  async function recheckApprovedLearn() {
    ensurePhase2Dirs();
    if (!callFastLlm) return { ok: false, error: "AI 复检模型未就绪", ...listLearn() };
    const items = loadJson(learnFile, []);
    const approvedItems = items.filter((x) => x.status === "approved").slice(0, 20);
    lastRecheckAt = Date.now();
    if (!approvedItems.length) {
      return { ok: true, checked: 0, disabled: 0, rejected: 0, text: "AI 后续复检完成：右侧暂无已生效规则", ...listLearn() };
    }
    const recentTurns = getRecentTurnsForReflect ? getRecentTurnsForReflect(24) : "";
    const anti = loadJson(antiFile, []);
    const antiStr = anti.slice(-15).map((a) => `- ${a.text}（${a.reason || ""}）`).join("\n") || "（暂无）";
    const listStr = approvedItems.map((x, i) => `${i + 1}. [${x.cid}] (注入${x.injectCount || 0}次) ${x.text}`).join("\n");
    try {
      const out = await callFastLlm([
        { role: "system", content: "你是 AI 伴侣学习规则的定期回炉复检员。对照【最近真实对话】与【反例红线】，检查右侧已生效规则：\n1. 仍然准确实用：默认保留不动。\n2. 【重点·融合改写 rewrite】：如果某条旧规则并非学歪，而是主人后来补充澄清、开玩笑反转或改口（例如之前说嫌脚酸让洗脚，后来澄清是开玩笑、不洗也喜欢），请放进 rewrite，把「前因 + 最新真实结论」融合成一句独立完整、不用翻旧账也能秒懂的 newText（严禁只写没头没尾的半截话，也不要把这类改口粗暴扔进回收站）。\n3. 过时/略僵硬待观察：放入 disable（自动停用退回左侧）。\n4. 明显学歪/触碰反例红线/重复冗余：放入 reject（否决进入反例回收站）。\n严格只输出一行合法 JSON（字符串内禁用英文双引号）：{\"rewrite\":[{\"cid\":\"...\",\"newText\":\"融合前因后果的完整新规则\",\"reason\":\"12字内演进说明\"}],\"disable\":[{\"cid\":\"...\",\"reason\":\"12字内停用原因\"}],\"reject\":[{\"cid\":\"...\",\"reason\":\"12字内否决原因\"}],\"note\":\"一句巡检结论\"}" },
        { role: "user", content: `【反例红线】\n${antiStr}\n\n【最近真实对话】\n${String(recentTurns || "（暂无）").slice(0, 3200)}\n\n【当前右侧已生效规则】\n${listStr}` },
      ], { maxTokens: 1200, lowThinking: true, json: true, tier: "learn_recheck" });
      const parsed = parseLooseJson(out?.content);
      let rewrittenCount = 0, disabledCount = 0, rejectedCount = 0;
      if (parsed) {
        const now = Date.now();
        for (const rw of (parsed.rewrite || [])) {
          const it = items.find((x) => x.cid === rw.cid && x.status === "approved");
          const nextTxt = String(rw.newText || "").trim().slice(0, 120);
          if (!it || nextTxt.length < 6 || nextTxt === it.text) continue;
          const prevTxt = it.text;
          it.prevText = prevTxt;
          it.text = nextTxt;
          it.reviewedBy = "ai-recheck-merge";
          it.reason = `AI 融合前因后果改写：${String(rw.reason || "结合最新对话更新").slice(0, 60)}（原：${prevTxt.slice(0, 36)}）`;
          it.decidedAt = now;
          if (it.beliefId && getBeliefs && saveBeliefs) {
            const bl = getBeliefs();
            const b = bl.find((x) => (x.bid || x.id) === it.beliefId);
            if (b && b.status === "active") {
              b.predicate = nextTxt;
              b.note = `已融合最新对话演进（原：${prevTxt.slice(0, 36)}）`;
              b.updatedAt = now;
              saveBeliefs(bl);
            }
          }
          rewrittenCount++;
        }
        for (const d of (parsed.disable || [])) {
          const it = items.find((x) => x.cid === d.cid && x.status === "approved");
          if (!it) continue;
          it.status = "disabled";
          it.reviewedBy = "ai-recheck";
          it.reason = `AI 复检停用：${String(d.reason || "暂不适用").slice(0, 60)}`;
          it.decidedAt = now;
          disabledCount++;
        }
        for (const r of (parsed.reject || [])) {
          const it = items.find((x) => x.cid === r.cid && x.status === "approved");
          if (!it) continue;
          const cleanReason = String(r.reason || "AI 复检判定学歪/冲突").trim().slice(0, 70);
          const benign = /(重复|冗余|临时|一次性|过期|短期|过时)/.test(cleanReason);
          it.status = "rejected";
          it.reviewedBy = benign ? "ai-recheck-dismiss" : "ai-recheck";
          it.reason = cleanReason;
          it.decidedAt = now;
          if (!benign && !anti.some((a) => a.text === it.text)) {
            anti.push({ text: it.text, reason: `AI复检否决：${cleanReason}`, at: now, by: "ai" });
          }
          rejectedCount++;
        }
        if (rewrittenCount || disabledCount || rejectedCount) {
          saveJson(learnFile, items.slice(0, 300));
          if (rejectedCount) saveJson(antiFile, anti.slice(-300));
        }
        auditLog("learn", "ai_recheck", `checked:${approvedItems.length},rewritten:${rewrittenCount},disabled:${disabledCount},rejected:${rejectedCount}`, "ok");
        const msg = `AI 后续复检完成：检查 ${approvedItems.length} 条 → 融合改写 ${rewrittenCount} 条，停用退回左侧 ${disabledCount} 条，否决进回收站 ${rejectedCount} 条。${parsed.note || ""}`;
        return { ok: true, checked: approvedItems.length, rewritten: rewrittenCount, disabled: disabledCount, rejected: rejectedCount, text: msg, ...listLearn() };
      }
      return { ok: true, checked: approvedItems.length, rewritten: 0, disabled: 0, rejected: 0, text: "AI 后续复检完成：全部规则保持生效", ...listLearn() };
    } catch (e) {
      return { ok: false, error: e.message, text: `AI 后续复检失败：${e.message}`, ...listLearn() };
    }
  }

  function restoreAntiExample(text, { toLeft = true } = {}) {
    ensurePhase2Dirs();
    const target = String(text || "").trim();
    if (!target) return { ok: false, error: "缺少待恢复的反例文本" };
    const anti = loadJson(antiFile, []);
    const nextAnti = anti.filter((a) => String(a.text || "").trim() !== target);
    const removedAnti = anti.length - nextAnti.length;
    saveJson(antiFile, nextAnti);

    const items = loadJson(learnFile, []);
    const now = Date.now();
    let restoredItem = items.find((x) => String(x.text || "").trim() === target);
    if (toLeft) {
      if (restoredItem) {
        restoredItem.status = "pending";
        restoredItem.reviewedBy = "owner-restore";
        restoredItem.reason = "已从反例回收站捞回左侧待审";
        restoredItem.decidedAt = now;
      } else {
        restoredItem = {
          cid: `c_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          kind: "style",
          text: target,
          evidence: ["restored-from-bin"],
          status: "pending",
          reviewedBy: "owner-restore",
          reason: "已从反例回收站捞回左侧待审",
          createdAt: now,
          decidedAt: now,
        };
        items.unshift(restoredItem);
      }
      saveJson(learnFile, items.slice(0, 300));
      auditLog("learn", "anti_restore_left", target.slice(0, 50), "ok");
      return { ok: true, removedAnti, item: restoredItem, text: "已从回收站捞回左侧待审区", ...listLearn() };
    } else {
      const cleanedItems = items.filter((x) => !(String(x.text || "").trim() === target && x.status === "rejected"));
      saveJson(learnFile, cleanedItems);
      auditLog("learn", "anti_delete", target.slice(0, 50), "ok");
      return { ok: true, removedAnti, text: "已从反例回收站彻底移除该条红线", ...listLearn() };
    }
  }

  function revokeLearn(cid, { toAnti = false, reason = "" } = {}) {
    const items = loadJson(learnFile, []);
    const it = items.find((x) => x.cid === cid);
    if (!it) return { ok: false, error: "规则不存在" };
    if (toAnti) {
      const cleanReason = String(reason || "主人撤回并拉黑").trim();
      it.status = "rejected";
      it.reviewedBy = "owner";
      it.reason = cleanReason;
      it.decidedAt = Date.now();
      const anti = loadJson(antiFile, []);
      if (!anti.some((a) => a.text === it.text)) {
        anti.push({ text: it.text, reason: cleanReason, at: Date.now() });
        saveJson(antiFile, anti.slice(-300));
      }
      auditLog("learn_revoke_anti", cid, "to_anti", cleanReason);
    } else {
      it.status = "disabled";
      it.reviewedBy = "owner";
      it.reason = "已手动停用（退回左侧，可随时重新通过或否决）";
      it.decidedAt = Date.now();
      auditLog("learn_disable", cid, "disable", it.text.slice(0, 50));
    }
    saveJson(learnFile, items);
    return { ok: true, item: it };
  }

  function rejectLearn(cid, reason) {
    const cleanReason = String(reason || "").trim();
    if (!cleanReason) return { ok: false, error: "否决候选必须填写原因（将写入反例库，§13/§18.1）" };
    const items = loadJson(learnFile, []);
    const it = items.find((x) => x.cid === cid);
    if (!it) return { ok: false, error: "候选不存在" };
    it.status = "rejected";
    it.reason = cleanReason;
    it.decidedAt = Date.now();
    saveJson(learnFile, items);

    const anti = loadJson(antiFile, []);
    anti.push({ text: it.text, reason: cleanReason, at: Date.now() });
    saveJson(antiFile, anti.slice(-300));

    if (it.beliefId && getBeliefs && saveBeliefs) {
      const bl = getBeliefs();
      const b = bl.find((x) => (x.bid || x.id) === it.beliefId);
      if (b) { b.status = "superseded"; b.note = cleanReason; b.reviewedBy = "owner"; saveBeliefs(bl); }
    }
    auditLog("learn_reject", cid, "reject", cleanReason);
    return { ok: true, item: it };
  }

  /* ========================================================================
     C. OneBot v11 / SnowLuma QQ Bridge + Session FIFO Queue (§03.5, §14)
     ======================================================================== */

  const QQ_FACES = {
    0: "惊讶", 1: "撇嘴", 2: "色", 3: "发呆", 4: "得意", 5: "流泪", 6: "害羞", 7: "闭嘴", 8: "睡", 9: "大哭",
    10: "尴尬", 11: "发怒", 12: "调皮", 13: "呲牙", 14: "微笑", 15: "难过", 16: "酷", 18: "抓狂", 20: "偷笑",
    21: "可爱", 22: "白眼", 23: "傲慢", 25: "困", 28: "憨笑", 32: "疑问", 38: "敲打", 49: "拥抱", 66: "爱心",
    67: "心碎", 76: "赞", 85: "飞吻", 102: "左哼哼", 103: "右哼哼", 106: "委屈", 107: "快哭了", 109: "亲亲",
    111: "可怜", 173: "泪奔", 174: "无奈", 175: "卖萌", 176: "小纠结", 178: "斜眼笑", 179: "doge", 182: "笑哭",
    212: "托腮", 264: "捂脸", 268: "问号脸", 269: "暗中观察", 271: "吃瓜", 273: "我酸了", 277: "汪汪", 285: "摸鱼",
    305: "右亲亲", 307: "喵喵", 319: "比心", 339: "舔屏", 353: "拜托", 355: "耶", 356: "666",
  };

  const bridge = {
    ws: null,
    on: false,
    url: "",
    selfId: "",
    recv: 0,
    sent: 0,
    lastErr: "",
    lastAt: 0,
    connectedAt: 0,
    retryMs: 3000,
    retryTimer: null,
    manualStop: false,
    seen: [],
    logs: [],
    queues: new Map(), // session -> Promise chain (FIFO)
    burstTimers: new Map(),
    burstBuffers: new Map(),
    burstImages: new Map(),
    msgCache: new Map(), // message_id -> { author, text }
    lastReplyBySession: new Map(),
    activeJobs: 0,
  };

  function cacheQqMsg(msgId, author, text) {
    if (!msgId || !text) return;
    bridge.msgCache.set(String(msgId), { author: String(author || "对方"), text: String(text).slice(0, 120) });
    if (bridge.msgCache.size > 300) {
      const oldest = bridge.msgCache.keys().next().value;
      if (oldest !== undefined) bridge.msgCache.delete(oldest);
    }
  }

  function bLog(msg) {
    const line = `[${new Date().toLocaleTimeString("zh-CN", { hour12: false })}] ${msg}`;
    bridge.logs.push(line);
    if (bridge.logs.length > 80) bridge.logs.shift();
  }

  function resolveBridgeConf() {
    const qq = readSettings().qq || {};
    const direct = String(qq.wsUrl || "").trim();
    if (direct) return { url: direct, token: String(qq.accessToken || "").trim(), source: "config" };
    const snowDir = String(qq.snowDir || "F:\\DSH\\QQai\\SnowLuma2").trim();
    try {
      const cfgDir = path.join(snowDir, "config");
      const files = fs.readdirSync(cfgDir).filter((f) => /^onebot_.*\.json$/.test(f));
      if (files.length) {
        const raw = JSON.parse(fs.readFileSync(path.join(cfgDir, files[0]), "utf8"));
        const nets = raw.networks || {};
        const ws = (nets.wsServers || nets.websocketServers || [])[0] || {};
        const http = (nets.httpServers || [])[0] || {};
        const host = ws.host || http.host || "127.0.0.1";
        const port = ws.port || http.port || 3001;
        const p = ws.path || "/";
        return {
          url: `ws://${host}:${port}${p.startsWith("/") ? p : "/" + p}`,
          token: String(ws.accessToken || http.accessToken || ""),
          source: files[0],
        };
      }
    } catch {}
    return { url: "ws://127.0.0.1:3001/", token: "", source: "default" };
  }

  function enqueueSession(sessionKey, fn) {
    const prev = bridge.queues.get(sessionKey) || Promise.resolve();
    const next = prev.then(async () => {
      bridge.activeJobs++;
      try { await fn(); } finally { bridge.activeJobs = Math.max(0, bridge.activeJobs - 1); }
    }).catch(() => {}).finally(() => {
      if (bridge.queues.get(sessionKey) === next) bridge.queues.delete(sessionKey);
    });
    bridge.queues.set(sessionKey, next);
    return next;
  }

  function bridgeSend(type, targetId, text) {
    if (!bridge.ws || bridge.ws.readyState !== 1) return false;
    const params = type === "group"
      ? { message_type: "group", group_id: Number(targetId), message: [{ type: "text", data: { text: String(text) } }] }
      : { message_type: "private", user_id: Number(targetId), message: [{ type: "text", data: { text: String(text) } }] };
    try {
      bridge.ws.send(JSON.stringify({ action: "send_msg", params, echo: `cg_${Date.now()}` }));
      bridge.sent++;
      return true;
    } catch (e) {
      bridge.lastErr = e.message;
      return false;
    }
  }

  function bridgeSendSticker(type, targetId, filePath) {
    if (!bridge.ws || bridge.ws.readyState !== 1 || !filePath || !fs.existsSync(filePath)) return false;
    try {
      const b64 = fs.readFileSync(filePath).toString("base64");
      // Strictly send as QQ Animated Sticker (sub_type: 1 / subType: 1 / summary: "[动画表情]") — NEVER regular photo!
      const seg = {
        type: "image",
        data: {
          file: `base64://${b64}`,
          sub_type: 1,
          subType: 1,
          summary: "[动画表情]",
        },
      };
      const params = type === "group"
        ? { message_type: "group", group_id: Number(targetId), message: [seg] }
        : { message_type: "private", user_id: Number(targetId), message: [seg] };
      bridge.ws.send(JSON.stringify({ action: "send_msg", params, echo: `cg_stk_${Date.now()}` }));
      bridge.sent++;
      return true;
    } catch { return false; }
  }
  function bridgeSendImage(type, targetId, filePath) {
    if (!bridge.ws || bridge.ws.readyState !== 1 || !filePath || !fs.existsSync(filePath)) return false;
    try {
      const b64 = fs.readFileSync(filePath).toString("base64");
      // Strictly send as regular QQ Photo/Image (sub_type: 0 / subType: 0) — NEVER sticker!
      const seg = {
        type: "image",
        data: {
          file: `base64://${b64}`,
          sub_type: 0,
          subType: 0,
          summary: "[图片]",
        },
      };
      const params = type === "group"
        ? { message_type: "group", group_id: Number(targetId), message: [seg] }
        : { message_type: "private", user_id: Number(targetId), message: [seg] };
      bridge.ws.send(JSON.stringify({ action: "send_msg", params, echo: `cg_img_${Date.now()}` }));
      bridge.sent++;
      return true;
    } catch { return false; }
  }

  function bridgeSendVoice(type, targetId, audioBuf) {
    if (!bridge.ws || bridge.ws.readyState !== 1 || !audioBuf || !audioBuf.length) return false;
    try {
      const seg = { type: "record", data: { file: `base64://${audioBuf.toString("base64")}` } };
      const params = type === "group"
        ? { message_type: "group", group_id: Number(targetId), message: [seg] }
        : { message_type: "private", user_id: Number(targetId), message: [seg] };
      bridge.ws.send(JSON.stringify({ action: "send_msg", params, echo: `cg_tts_${Date.now()}` }));
      bridge.sent++;
      return true;
    } catch { return false; }
  }

  function parseIdList(v) {
    return String(v || "").split(/[\s,，;；]+/).map((x) => x.trim()).filter(Boolean);
  }

  function dispatchBridgeReply(session, type, targetId, rawMsg, author, images = []) {
    enqueueSession(session, async () => {
      try {
        const res = await runBrainTurn({ session, text: rawMsg, author, channel: "qq", images });
        if (res?.agyTakeover || res?.deferred) {
          bLog(`AGY 接管中：已收录 ${session} 消息，等待 Antigravity MCP 回复`);
          return;
        }
        const chunks = res.chunks?.length ? res.chunks : [res.reply];
        const stNow = readSettings();
        const qqCfg = stNow.qq || {};
        const replyFormat = qqCfg.replyFormat || (stNow.tts?.enabled && stNow.tts?.sendQqVoice ? "both" : "text");

        const sendTextChunks = async () => {
          for (let i = 0; i < chunks.length; i++) {
            const ch = chunks[i];
            bridgeSend(type, targetId, ch);
            if (i < chunks.length - 1) {
              const delayMs = Math.min(2200, Math.max(700, ch.length * 55 + 450));
              await new Promise((r) => setTimeout(r, delayMs));
            }
          }
        };

        let modeLabel = `${chunks.length} 段文字`;
        if (replyFormat === "voice" && res.reply) {
          let voiceSent = false;
          try {
            const ttsRes = await speakTts(res.reply, stNow.tts?.voice || "");
            if (ttsRes?.ok && ttsRes.buffer?.length && bridgeSendVoice(type, targetId, ttsRes.buffer)) {
              voiceSent = true;
              modeLabel = `纯语音 (${Math.round(ttsRes.buffer.length / 1024)}KB)`;
              bLog(`已发送 QQ 纯语音回复 (${Math.round(ttsRes.buffer.length / 1024)}KB)`);
            } else {
              bLog(`语音合成不可用（${ttsRes?.error || "引擎未就绪"}），自动降级为文字回复`);
            }
          } catch (e) {
            bLog(`语音合成异常（${e.message}），自动降级为文字回复`);
          }
          if (!voiceSent) await sendTextChunks();
        } else if (replyFormat === "both") {
          await sendTextChunks();
          if (res.reply) {
            try {
              const ttsRes = await speakTts(res.reply, stNow.tts?.voice || "");
              if (ttsRes?.ok && ttsRes.buffer?.length) {
                await new Promise((r) => setTimeout(r, 500));
                if (bridgeSendVoice(type, targetId, ttsRes.buffer)) {
                  modeLabel = `${chunks.length} 段文字+语音`;
                  bLog(`已附带发送 QQ 语音条 (${Math.round(ttsRes.buffer.length / 1024)}KB)`);
                }
              }
            } catch {}
          }
        } else {
          await sendTextChunks();
        }

        if (res.sticker && pickStickerFile) {
          const fp = pickStickerFile(res.sticker.mood, res.sticker.file);
          if (fp) {
            await new Promise((r) => setTimeout(r, 750));
            if (bridgeSendSticker(type, targetId, fp)) {
              bLog(`已发送 QQ 动画表情：[${res.sticker.mood}] ${res.sticker.file}`);
            }
          }
        }
        bLog(`已回复 ${session} (${modeLabel}${res.visionDesc ? "·识图" : ""}, ${res.genSec}s)`);
      } catch (e) {
        bLog(`回复失败：${e.message}`);
      }
    });
  }

  function handleOneBotEvent(ev) {
    if (!ev || typeof ev !== "object") return;
    if (ev.echo === "cg-login" && ev.data?.user_id) {
      bridge.selfId = String(ev.data.user_id);
      bLog(`登录账号：${bridge.selfId}`);
      return;
    }
    if (ev.status === "failed" && ev.echo) {
      bLog(`QQ 发送/调用失败：${ev.wording || ev.message || ev.retcode || "unknown"}`);
      return;
    }

    const fullSettings = readSettings();
    const qq = fullSettings.qq || {};
    const pro = fullSettings.proactive || {};
    const ownerQQ = String(qq.ownerQQ || "").trim();
    const privateMode = qq.privateMode || (qq.replyPrivate === false ? "off" : (qq.ownerOnly ? "owner_only" : "all"));
    const groupMode = qq.groupMode || (qq.groupAtOnly === false ? "all" : "at_only");
    const groupReplyProb = Math.max(0, Math.min(100, Number(qq.groupReplyProb ?? 25)));
    const groupAtAlwaysReply = qq.groupAtAlwaysReply !== false;
    const fWl = parseIdList(qq.friendWhitelist ?? qq.whitelist);
    const fBl = parseIdList(qq.friendBlacklist ?? qq.blacklist);
    const gWl = parseIdList(qq.groupWhitelist);
    const gBl = parseIdList(qq.groupBlacklist);

    const isInQuietHours = () => {
      if (!qq.quietMuteReply) return false;
      const h = new Date().getHours();
      const qs = Number(pro.quietStartHour ?? 1), qe = Number(pro.quietEndHour ?? 8);
      return qs <= qe ? (h >= qs && h < qe) : (h >= qs || h < qe);
    };

    // Support private poke notice ("戳一戳")
    if (ev.post_type === "notice" && ev.sub_type === "poke") {
      const selfId = String(ev.self_id || bridge.selfId || "");
      if (ev.self_id) bridge.selfId = selfId;
      if (String(ev.target_id) !== selfId || String(ev.user_id) === selfId || ev.group_id) return;
      if (!qq.autoReply || privateMode === "off" || isInQuietHours()) return;
      const uid = String(ev.user_id || "");
      if (privateMode === "owner_only" && uid !== ownerQQ) return;
      if (uid !== ownerQQ && fBl.includes(uid)) return;
      if (privateMode === "whitelist_only" && uid !== ownerQQ && !fWl.includes(uid)) return;
      if (privateMode === "all" && fWl.length && uid !== ownerQQ && !fWl.includes(uid)) return;
      const key = `poke|${ev.time || Date.now()}|${uid}`;
      if (bridge.seen.includes(key)) return;
      bridge.seen.push(key);
      if (bridge.seen.length > 400) bridge.seen.shift();
      const session = `private:${uid}`;
      bLog(`收到 ${session}：[戳了戳你]`);
      dispatchBridgeReply(session, "private", uid, "[对方刚刚在 QQ 里戳了戳你]", uid);
      return;
    }

    if (ev.post_type !== "message") return;
    if (ev.self_id) bridge.selfId = String(ev.self_id);
    if (bridge.selfId && String(ev.user_id) === bridge.selfId) return;
    const key = String(ev.message_id || `${ev.time}|${ev.user_id}|${ev.raw_message}`);
    if (bridge.seen.includes(key)) return;
    bridge.seen.push(key);
    if (bridge.seen.length > 400) bridge.seen.shift();

    bridge.recv++;
    bridge.lastAt = Date.now();
    if (!qq.autoReply) { bLog("自动回复未开启，跳过消息"); return; }

    const type = ev.message_type === "group" ? "group" : "private";
    const uid = String(ev.user_id || "");
    const gid = type === "group" ? String(ev.group_id || "") : "";

    if (type === "private") {
      if (privateMode === "off") { bLog(`私聊自动回复已关闭，跳过：${uid}`); return; }
      if (privateMode === "owner_only" && uid !== ownerQQ) { bLog(`仅回复主人模式拦截：${uid}`); return; }
      if (uid !== ownerQQ && fBl.includes(uid)) { bLog(`好友黑名单拦截：${uid}`); return; }
      if (privateMode === "whitelist_only" && uid !== ownerQQ && !fWl.includes(uid)) { bLog(`私聊仅好友白名单模式拦截：${uid}`); return; }
      if (privateMode === "all" && fWl.length && uid !== ownerQQ && !fWl.includes(uid)) { bLog(`不在好友白名单，跳过：${uid}`); return; }
    } else {
      if (groupMode === "off") { bLog(`群聊不回复策略拦截：群 ${gid}`); return; }
      if (gBl.includes(gid)) { bLog(`群聊黑名单拦截：群 ${gid}`); return; }
      if (fBl.includes(uid)) { bLog(`发言人在好友黑名单，群 ${gid} 跳过 ${uid}`); return; }
      if (gWl.length && !gWl.includes(gid)) { bLog(`不在群聊白名单，跳过群 ${gid}`); return; }
    }

    if (isInQuietHours()) {
      const qs = Number(pro.quietStartHour ?? 1), qe = Number(pro.quietEndHour ?? 8);
      bLog(`静默时段 (${qs}:00-${qe}:00) 免打扰，跳过回复`);
      return;
    }

    const textPart = Array.isArray(ev.message)
      ? ev.message.filter((x) => x.type === "text").map((x) => x.data?.text || "").join("").trim()
      : String(ev.raw_message || "").replace(/\[CQ:[^\]]+\]/g, "").trim();

    // Extract QQ native faces, reply quotes, voice notes, stickers, and real photos for Vision!
    const mediaHints = [];
    const mediaImages = [];
    let replyPrefix = "";
    if (Array.isArray(ev.message)) {
      for (const seg of ev.message) {
        if (!seg || typeof seg !== "object") continue;
        if (seg.type === "reply" && seg.data?.id) {
          const ref = bridge.msgCache.get(String(seg.data.id));
          replyPrefix = ref
            ? `[引用 ${ref.author} 之前说的话：「${ref.text.slice(0, 80)}」]`
            : "[引用了一条较早的消息]";
        } else if (seg.type === "record") {
          mediaHints.push("[发来一条语音消息]");
        } else if (seg.type === "face" && seg.data) {
          const nm = QQ_FACES[Number(seg.data.id)] || "";
          mediaHints.push(nm ? `[QQ表情:${nm}]` : "[QQ表情]");
        } else if (seg.type === "mface" || (seg.type === "image" && (Number(seg.data?.sub_type ?? seg.data?.subType ?? 0) === 1 || /表情/.test(String(seg.data?.summary || ""))))) {
          mediaHints.push(seg.data?.summary ? `[表情包:${String(seg.data.summary).replace(/^\[|\]$/g, "")}]` : "[发了一个表情包]");
        } else if (seg.type === "image") {
          mediaHints.push("[发了一张图片]");
          if (/^https?:\/\//i.test(String(seg.data?.url || "")) && mediaImages.length < 2) {
            mediaImages.push({ url: String(seg.data.url), mime: "image/jpeg" });
          }
        }
      }
    }
    const rawMsg = [replyPrefix, textPart, ...mediaHints.slice(0, 3)].filter(Boolean).join(" ").trim();
    if (ev.message_id && rawMsg) cacheQqMsg(ev.message_id, ev.sender?.nickname || uid, rawMsg);

    // Auto-collect incoming QQ image/sticker attachments into data/cognita/stickers/
    if (fullSettings.autoCollectStickers !== false && saveAutoSticker && Array.isArray(ev.message)) {
      const imgSeg = ev.message.find((x) => (x.type === "image" || x.type === "mface") && /^https?:\/\//i.test(String(x.data?.url || "")));
      if (imgSeg) {
        const imgUrl = String(imgSeg.data.url);
        fetch(imgUrl, { signal: AbortSignal.timeout(6000) }).then(async (r) => {
          if (!r.ok) return;
          const buf = Buffer.from(await r.arrayBuffer());
          const saved = saveAutoSticker({ buf, mime: r.headers.get("content-type") || "image/jpeg", hintText: textPart });
          if (saved?.saved) bLog(`已自动收藏 QQ 表情包：[${saved.item.mood}] ${saved.item.file}`);
        }).catch(() => {});
      }
    }

    if (!rawMsg) return;

    const ignoreKws = String(qq.ignoreKeywords || "").split(/[\s,，]+/).filter(Boolean);
    if (ignoreKws.length && ignoreKws.some((kw) => rawMsg.includes(kw))) {
      bLog(`命中忽略关键词，跳过：${rawMsg.slice(0, 24)}`);
      return;
    }

    if (type === "group") {
      const agentName = String(fullSettings.agentName || "小鲸鱼").trim();
      const mentionedAt = Array.isArray(ev.message)
        ? ev.message.some((x) => x.type === "at" && String(x.data?.qq) === bridge.selfId)
        : String(ev.raw_message || "").includes(`[CQ:at,qq=${bridge.selfId}]`);
      const calledName = agentName.length >= 2 && textPart.includes(agentName);
      const atSelf = mentionedAt || calledName;
      if (groupMode === "at_only" && !atSelf) return;
      if (groupMode === "prob") {
        if (!(atSelf && groupAtAlwaysReply)) {
          const roll = Math.random() * 100;
          if (roll >= groupReplyProb) return;
          bLog(`群 ${gid} 命中随机回复概率 (${groupReplyProb}%)`);
        }
      }
    }

    const session = type === "group" ? `group:${gid}` : `private:${uid}`;
    const targetId = type === "group" ? gid : uid;
    const isOwnerPrivate = type === "private" && uid === String(qq.ownerQQ || "");
    const authorName = ev.sender?.nickname || uid;

    // Owner consecutive messages: debounce 1.2s and merge instead of dropping during cooldown!
    if (isOwnerPrivate) {
      bLog(`收到 ${session}：${rawMsg.slice(0, 40)}`);
      const prevBuf = bridge.burstBuffers.get(session) || [];
      prevBuf.push(rawMsg);
      bridge.burstBuffers.set(session, prevBuf);
      if (mediaImages.length) {
        const prevImgs = bridge.burstImages.get(session) || [];
        bridge.burstImages.set(session, [...prevImgs, ...mediaImages].slice(0, 2));
      }
      clearTimeout(bridge.burstTimers.get(session));
      const tmr = setTimeout(() => {
        bridge.burstTimers.delete(session);
        const merged = (bridge.burstBuffers.get(session) || []).join("\n");
        const imgs = bridge.burstImages.get(session) || [];
        bridge.burstBuffers.delete(session);
        bridge.burstImages.delete(session);
        if (merged || imgs.length) dispatchBridgeReply(session, type, targetId, merged, authorName, imgs);
      }, 1200);
      tmr.unref?.();
      bridge.burstTimers.set(session, tmr);
      return;
    }

    const cdSec = Math.max(0, Number(qq.replyCooldownSec || 0));
    if (cdSec > 0 && Date.now() - (bridge.lastReplyBySession.get(session) || 0) < cdSec * 1000) {
      bLog(`会话 ${session} 冷却中 (${cdSec}s)，跳过`);
      return;
    }
    bridge.lastReplyBySession.set(session, Date.now());
    bLog(`收到 ${session}：${rawMsg.slice(0, 40)}`);
    dispatchBridgeReply(session, type, targetId, rawMsg, authorName, mediaImages);
  }

  function bridgeStart() {
    bridge.manualStop = false;
    clearTimeout(bridge.retryTimer);
    if (bridge.ws && (bridge.ws.readyState === 0 || bridge.ws.readyState === 1)) {
      return { ok: true, text: "QQ 桥接已在连接中" };
    }
    const conf = resolveBridgeConf();
    bridge.url = conf.url;
    bridge.lastErr = "";
    try {
      // Use query access_token for 100% compatibility with Node 24 standard WebSocket
      const wsUrl = conf.token
        ? `${conf.url}${conf.url.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(conf.token)}`
        : conf.url;
      const ws = new WebSocket(wsUrl);
      bridge.ws = ws;
      bridge.on = true;
      bLog(`正在连接 ${conf.url} (${conf.source})…`);
      ws.addEventListener("open", () => {
        bridge.connectedAt = Date.now();
        bridge.retryMs = 3000;
        bridge.lastErr = "";
        bLog(`已连接 OneBot WS：${conf.url}`);
        try { ws.send(JSON.stringify({ action: "get_login_info", params: {}, echo: "cg-login" })); } catch {}
      });
      ws.addEventListener("message", (e) => {
        if (typeof e.data === "string") {
          try { handleOneBotEvent(JSON.parse(e.data)); } catch {}
        }
      });
      ws.addEventListener("error", () => {
        bridge.lastErr = `连接失败：${conf.url}（请确认 SnowLuma 已启动）`;
      });
      ws.addEventListener("close", () => {
        bridge.on = false;
        bridge.ws = null;
        bridge.connectedAt = 0;
        if (!bridge.manualStop && readSettings().qq?.autoReply !== false) {
          const waitSec = Math.round(bridge.retryMs / 1000);
          bLog(`OneBot WS 已断开，${waitSec} 秒后自动重连`);
          clearTimeout(bridge.retryTimer);
          bridge.retryTimer = setTimeout(() => {
            if (!bridge.manualStop && readSettings().qq?.autoReply !== false) bridgeStart();
          }, bridge.retryMs);
          bridge.retryTimer.unref?.();
          bridge.retryMs = Math.min(30000, bridge.retryMs + 2500);
        } else {
          bLog("OneBot WS 已断开");
        }
      });
      return { ok: true, text: `正在连接 ${conf.url}` };
    } catch (e) {
      bridge.on = false;
      bridge.lastErr = e.message;
      bLog(`连接异常：${e.message}`);
      return { ok: false, error: e.message };
    }
  }

  function bridgeStop() {
    bridge.manualStop = true;
    clearTimeout(bridge.retryTimer);
    for (const tmr of bridge.burstTimers.values()) clearTimeout(tmr);
    bridge.burstTimers.clear();
    bridge.burstBuffers.clear();
    try { bridge.ws?.close(); } catch {}
    bridge.ws = null;
    bridge.on = false;
    bridge.connectedAt = 0;
    bLog("已手动断开 QQ 桥接");
    return { ok: true, text: "已断开" };
  }

  function bridgeStatus() {
    const conf = resolveBridgeConf();
    return {
      ok: true,
      on: bridge.on && bridge.ws?.readyState === 1,
      connecting: bridge.on && bridge.ws?.readyState === 0,
      url: bridge.url || conf.url,
      source: conf.source,
      selfId: bridge.selfId,
      recv: bridge.recv,
      sent: bridge.sent,
      lastErr: bridge.lastErr,
      connectedAt: bridge.connectedAt,
      logs: bridge.logs.slice(-40),
    };
  }

  /* ========================================================================
     D. Local Companion Services (bge-m3 / Breeze TTS 2 / SnowLuma) + TTS
     ======================================================================== */

  const procs = new Map();

  function serviceDefs() {
    const qq = readSettings().qq || {};
    const snowDir = String(qq.snowDir || "F:\\DSH\\QQai\\SnowLuma2").trim();
    const modelsDir = path.join(externalSrc, "models");
    const embedDir = path.join(modelsDir, "记忆", "surfcore-embedding-runtime");
    const ttsDir = path.join(modelsDir, "breeze-TTS2");
    return {
      embed: {
        id: "embed",
        name: "记忆向量服务 (bge-m3)",
        desc: "Surfcore 本地语义检索与向量化",
        dir: embedDir,
        port: 18765,
        url: "http://127.0.0.1:18765",
        exists: fs.existsSync(path.join(embedDir, "service.mjs")),
      },
      tts: {
        id: "tts",
        name: "语音合成 (Breeze TTS 2)",
        desc: "本地低延迟中文声线合成引擎",
        dir: ttsDir,
        port: 8080,
        url: "http://127.0.0.1:8080",
        exists: fs.existsSync(path.join(ttsDir, "breeze-server.exe")),
      },
      snowluma: {
        id: "snowluma",
        name: "QQ 桥接 (SnowLuma)",
        desc: "OneBot v11 私聊/群聊收发通道",
        dir: snowDir,
        port: resolveSnowPort(snowDir),
        url: `ws://127.0.0.1:${resolveSnowPort(snowDir)}`,
        exists: fs.existsSync(path.join(snowDir, "launcher.bat")) || fs.existsSync(path.join(snowDir, "index.mjs")),
      },
    };
  }

  async function servicesStatus() {
    const d = serviceDefs();
    const [eOn, tOn, sOn] = await Promise.all([
      tcpOpen("127.0.0.1", d.embed.port),
      tcpOpen("127.0.0.1", d.tts.port),
      tcpOpen("127.0.0.1", d.snowluma.port),
    ]);
    const mapOn = { embed: eOn, tts: tOn, snowluma: sOn };
    return {
      ok: true,
      services: Object.values(d).map((item) => {
        const p = procs.get(item.id);
        return { ...item, online: !!mapOn[item.id], managed: Boolean(p?.pid), pid: p?.pid || 0 };
      }),
    };
  }

  function serviceStart(id) {
    ensurePhase2Dirs();
    const d = serviceDefs()[id];
    if (!d) return { ok: false, error: `未知服务：${id}` };
    if (!d.exists) return { ok: false, error: `未找到启动文件：${d.dir}` };
    try {
      if (id === "embed") {
        const out = fs.openSync(path.join(logsDir, "embed-service.log"), "a");
        const child = spawn(process.execPath, ["service.mjs"], {
          cwd: d.dir,
          env: {
            ...process.env,
            SURFCORE_EMBED_PORT: String(d.port),
            SURFCORE_EMBED_DEFAULT_MODEL: "bge-m3",
            SURFCORE_EMBED_TOKEN: "cognita-local-embed",
            SURFCORE_EMBED_DISCOVERY: path.join(stateDir, "embed-service.json"),
          },
          detached: true,
          windowsHide: true,
          stdio: ["ignore", out, out],
        });
        child.unref();
        procs.set(id, { child, pid: child.pid });
        auditLog("service", "start", `embed (PID ${child.pid})`, "ok");
        return { ok: true, pid: child.pid, text: `已启动记忆向量服务 (端口 ${d.port})` };
      }
      if (id === "tts") {
        const out = fs.openSync(path.join(logsDir, "breeze-tts.log"), "a");
        const exe = path.join(d.dir, "breeze-server.exe");
        const child = spawn(exe, ["models\\breeze-tts-2-q8_0.gguf", "--host", "127.0.0.1", "--port", String(d.port), "--webui", "--voices-dir", "voices"], {
          cwd: d.dir,
          detached: true,
          windowsHide: true,
          stdio: ["ignore", out, out],
        });
        child.unref();
        procs.set(id, { child, pid: child.pid });
        auditLog("service", "start", `tts (PID ${child.pid})`, "ok");
        return { ok: true, pid: child.pid, text: `正在加载 Breeze TTS 2 (端口 ${d.port})，约 5~10 秒就绪` };
      }
      if (id === "snowluma") {
        const child = spawn("cmd.exe", ["/c", "start", '"SnowLuma"', "/D", d.dir, "cmd.exe", "/k", "launcher.bat"], {
          cwd: d.dir,
          detached: true,
          windowsHide: false,
          stdio: "ignore",
        });
        child.unref();
        auditLog("service", "start", "snowluma", "ok");
        return { ok: true, text: "已打开 SnowLuma 窗口，扫码登录后点击「连接 QQ」即可" };
      }
      return { ok: false, error: "不支持启动" };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  function findListeningPidsByPort(port) {
    const pNum = Number(port || 0);
    if (!pNum) return [];
    try {
      const out = execFileSync("netstat", ["-ano", "-p", "tcp"], { windowsHide: true, encoding: "utf8", timeout: 4000 });
      const pids = new Set();
      const re = new RegExp(`:${pNum}\\s+[^\\s]+\\s+LISTENING\\s+(\\d+)`, "i");
      for (const line of out.split(/\r?\n/)) {
        const m = line.match(re);
        if (m) {
          const pid = Number(m[1]);
          if (pid > 4 && pid !== process.pid) pids.add(pid);
        }
      }
      return [...pids];
    } catch {
      return [];
    }
  }

  function serviceStop(id) {
    const defs = serviceDefs();
    const d = defs[id];
    if (!d) return { ok: false, error: "未知服务" };
    const p = procs.get(id);
    const pids = new Set();
    if (p?.pid && p.pid > 4 && p.pid !== process.pid) pids.add(Number(p.pid));
    for (const pid of findListeningPidsByPort(d.port)) pids.add(pid);
    if (!pids.size) return { ok: false, error: `${d.name} 当前未运行` };
    try {
      if (id === "snowluma") {
        try { bridgeStop(); } catch {}
      }
      for (const pid of pids) {
        try {
          execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore", timeout: 5000 });
        } catch {}
      }
      procs.delete(id);
      const pidStr = [...pids].join(",");
      auditLog("service", "stop", `${id} (PID ${pidStr})`, "ok");
      return { ok: true, pids: [...pids], text: `已停止 ${d.name} (PID ${pidStr})` };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  function serviceOpenFolder(id) {
    const d = serviceDefs();
    const target = id === "data" ? cognitaDir : (d[id]?.dir || "");
    if (!target || !fs.existsSync(target)) return { ok: false, error: `目录不存在：${target}` };
    spawn("explorer.exe", [path.resolve(target)], { detached: true, stdio: "ignore" }).unref();
    return { ok: true, text: `已打开 ${target}` };
  }

  function fixStreamingWavHeader(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 44) return buf;
    if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return buf;
    const out = Buffer.from(buf);
    const riffSize = out.readUInt32LE(4);
    if (riffSize === 0xffffffff || riffSize === 0 || riffSize > out.length - 8) {
      out.writeUInt32LE(Math.max(0, out.length - 8), 4);
    }
    let off = 12;
    while (off + 8 <= out.length) {
      const id = out.toString("ascii", off, off + 4);
      const sz = out.readUInt32LE(off + 4);
      if (id === "data") {
        if (sz === 0xffffffff || sz === 0 || off + 8 + sz > out.length) {
          out.writeUInt32LE(Math.max(0, out.length - off - 8), off + 4);
        }
        break;
      }
      if (sz === 0xffffffff || sz === 0) break;
      off += 8 + sz + (sz % 2);
    }
    return out;
  }

  async function speakTts(text, voice = "") {
    const clean = String(text || "").trim().slice(0, 400);
    if (!clean) return { ok: false, error: "合成文本不能为空" };
    const st = readSettings();
    const resolvedVoice = String(voice || st.tts?.voice || "default").trim() || "default";
    const resolvedModel = String(st.tts?.model || "tts-1").trim() || "tts-1";
    const customUrl = String(st.tts?.url || "").trim().replace(/\/+$/, "");
    if (customUrl && /^https?:\/\//i.test(customUrl)) {
      try {
        const headers = { "Content-Type": "application/json" };
        if (st.tts?.apiKey) headers.Authorization = `Bearer ${String(st.tts.apiKey).trim()}`;
        const endpoint = customUrl.endsWith("/audio/speech") ? customUrl : `${customUrl}/audio/speech`;
        const r = await fetch(endpoint, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify({ model: resolvedModel, input: clean, voice: resolvedVoice, response_format: "mp3" }),
        });
        if (r.ok) {
          const ct = r.headers.get("content-type") || "audio/mpeg";
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length > 64) return { ok: true, contentType: ct, buffer: buf };
        }
      } catch {}
    }

    const ttsOn = await tcpOpen("127.0.0.1", 8080, 600);
    if (!ttsOn) {
      return { ok: false, fallbackBrowser: true, error: "Breeze TTS 2 (端口 8080) 未运行，网页端已自动回退浏览器系统语音朗读" };
    }

    const attempts = [
      { url: "http://127.0.0.1:8080/v1/audio/speech", body: { model: "breeze-tts-2", input: clean, voice: resolvedVoice, response_format: "wav" } },
      { url: "http://127.0.0.1:8080/api/tts", body: { text: clean, voice: resolvedVoice } },
      { url: "http://127.0.0.1:8080/tts", body: { text: clean, voice: resolvedVoice } },
    ];
    for (const a of attempts) {
      try {
        const r = await fetch(a.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify(a.body),
        });
        if (r.ok) {
          const ct = r.headers.get("content-type") || "audio/wav";
          const rawBuf = Buffer.from(await r.arrayBuffer());
          const buf = fixStreamingWavHeader(rawBuf);
          if (buf.length > 64) return { ok: true, contentType: ct, buffer: buf };
        }
      } catch {}
    }
    return { ok: false, fallbackBrowser: true, error: "Breeze TTS 2 在线但未返回有效音频，网页端已回退浏览器语音" };
  }

  /* ========================================================================
     E. Audit Log & 9-Metric Health Dashboard (§18.9)
     ======================================================================== */

  async function getAuditAndHealth(baseStats = {}) {
    ensurePhase2Dirs();
    const entries = (() => {
      try {
        if (!fs.existsSync(auditFile)) return [];
        return fs.readFileSync(auditFile, "utf8").split(/\r?\n/).filter(Boolean).slice(-120).reverse()
          .map((l) => { try { return JSON.parse(l); } catch { return null; } })
          .filter(Boolean);
      } catch { return []; }
    })();
    const sk = listSkills();
    const lr = listLearn();
    const sv = await servicesStatus();
    const br = bridgeStatus();
    const degradedSkills = sk.active.filter((x) => x.status === "degraded").length;
    const activeGrants = loadGrants().filter((g) => g.active && (!g.expiresAt || g.expiresAt > Date.now())).length;

    const health = [
      { label: "① 事件层总量", value: `${baseStats.eventsCount || 0} 条`, ok: true },
      { label: "② 待审结论数", value: `${baseStats.beliefsPending || 0} 条`, ok: (baseStats.beliefsPending || 0) < 20 },
      { label: "③ 存储配额占比", value: `${baseStats.quotaPct || 0}%`, ok: (baseStats.quotaPct || 0) < 80 },
      { label: "④ 活跃授权数", value: `${activeGrants} 个`, ok: true },
      { label: "⑤ 降级失败技能", value: `${degradedSkills} 个`, ok: degradedSkills === 0 },
      { label: "⑥ 待确认学习候选", value: `${lr.pending.length} 条`, ok: !lr.driftWarn },
      { label: "⑦ QQ 桥接状态", value: br.on ? "在线" : "未连接", ok: br.on },
      { label: "⑧ 向量服务 (18765)", value: sv.services.find((x) => x.id === "embed")?.online ? "在线" : "离线", ok: !!sv.services.find((x) => x.id === "embed")?.online },
      { label: "⑨ 语音引擎 (8080)", value: sv.services.find((x) => x.id === "tts")?.online ? "在线" : "离线", ok: !!sv.services.find((x) => x.id === "tts")?.online },
    ];
    return { ok: true, health, entries };
  }

  return {
    listSkills,
    upsertSkill,
    rollbackSkill,
    setSkillStatus,
    loadGrants,
    grantAuth,
    revokeGrant,
    checkAndRunSkill,
    markFeedback,
    getPromptRules,
    recordRulesInjected,
    listLearn,
    reflectLearn,
    deepReflectLearn,
    autoAuditLearn,
    recheckApprovedLearn,
    restoreAntiExample,
    approveLearn,
    rejectLearn,
    revokeLearn,
    bridgeStatus,
    bridgeStart,
    bridgeStop,
    bridgeSend,
    bridgeSendVoice,
    bridgeSendSticker,
    bridgeSendImage,
    servicesStatus,
    serviceStart,
    serviceStop,
    serviceOpenFolder,
    speakTts,
    getAuditAndHealth,
  };
}
