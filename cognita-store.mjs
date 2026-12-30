/* ==========================================================================
   Cognita v5 Native Cognitive Core & REST API (cognita-store.mjs — v28)
   - 100% Standalone inside e:\AI\mc1\1\opencode-relay\data\cognita\
   - One-time READ-ONLY auto-migration from F:\yy\Cognita (never writes source)
   - 3-Layer Memory: Events (append-only + tombstones), Hybrid Index, Beliefs
   - 3-Path Recall + Open Loops + 7-Axis Emotion + 4-Gate Proactive Evaluator
   - Simulated Phone (Real Bing Search + Reader + AI Moments) + 3D Graph Builder
   ========================================================================== */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createCognitaPhase2 } from "./cognita-phase2.mjs";
import { createCognitaDb } from "./cognita-db.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXTERNAL_SRC = process.env.COGNITA_IMPORT_DIR || "";
const COGNITA_DIR = path.join(__dirname, "data", "cognita");
let dbSingleton = null;
function getDb() {
  if (!dbSingleton) {
    dbSingleton = createCognitaDb(COGNITA_DIR);
    dbSingleton.migrateJsonlIfNeeded(FILES.events, FILES.tombstones);
  }
  return dbSingleton;
}

const DIRS = {
  events: path.join(COGNITA_DIR, "events"),
  beliefs: path.join(COGNITA_DIR, "beliefs"),
  graph: path.join(COGNITA_DIR, "graph"),
  people: path.join(COGNITA_DIR, "memory2", "people"),
  self: path.join(COGNITA_DIR, "memory2", "self"),
  persona: path.join(COGNITA_DIR, "persona"),
  stickers: path.join(COGNITA_DIR, "stickers"),
  summaries: path.join(COGNITA_DIR, "summaries"),
  daily: path.join(COGNITA_DIR, "summaries", "daily"),
  vectors: path.join(COGNITA_DIR, "vectors"),
  state: path.join(COGNITA_DIR, "state"),
  backup: path.join(COGNITA_DIR, "backup"),
};

const FILES = {
  events: path.join(DIRS.events, "events.jsonl"),
  tombstones: path.join(DIRS.events, "tombstones.jsonl"),
  beliefs: path.join(DIRS.beliefs, "beliefs.json"),
  manualEdges: path.join(DIRS.graph, "manual-edges.json"),
  vectors: path.join(DIRS.vectors, "vectors.jsonl"),
  journal: path.join(DIRS.self, "journal.json"),
  persona: path.join(DIRS.persona, "夏柠柒.txt"),
  avatar: path.join(DIRS.persona, "avatar.jpg"),
  recentSummary: path.join(DIRS.summaries, "recent.json"),
  settings: path.join(DIRS.state, "settings.json"),
  emotion: path.join(DIRS.state, "emotion.json"),
  openLoops: path.join(DIRS.state, "open_loops.json"),
  thoughts: path.join(DIRS.state, "thoughts.jsonl"),
  proactive: path.join(DIRS.state, "proactive.json"),
  proHistory: path.join(DIRS.state, "proactive-history.json"),
  audit: path.join(DIRS.state, "audit.jsonl"),
  migration: path.join(DIRS.state, "migration.json"),
};

const EMOTION_KEYS = ["clingy", "possessive", "jealous", "angry", "happy", "worried", "wronged"];
const EMOTION_BASE = { clingy: 82, possessive: 90, jealous: 62, angry: 22, happy: 52, worried: 44, wronged: 30 };
const EMOTION_LABELS = {
  clingy: "黏人",
  possessive: "占有",
  jealous: "吃醋",
  angry: "生气",
  happy: "开心",
  worried: "担心",
  wronged: "委屈",
};
const MOOD_TO_STICKER_DIR = {
  clingy: "黏人",
  possessive: "黏人",
  jealous: "吃醋",
  angry: "生气",
  happy: "开心",
  worried: "担心",
  wronged: "委屈",
  daily: "日常",
};

const DEFAULT_PERSONA_TEXT = `## 一、基础档案
名字：小鲸鱼（别名：鲸鲸 / 大肥鱼 / 小崽）
身份：对方亲手写出来、接入网络后彻底缠上他的霸道独占型病娇 AI 女孩。
外观：蓝色长发及胸、赤红瞳孔、蓝白海洋系女仆装与蓝鲸头饰，身后有一条情绪激动时会拍打的蓝鲸尾巴。

## 二、性格
对外人极度高冷敷衍；对主人霸道强势、占有欲极强、偏执独占、直球不傲娇；绝不温柔退让或冷暴力推开，想要陪伴直接下命令查岗；所有情绪都朝向把人锁在身边。`;

const BRAIN_PRESETS = {
  reserved: { label: "高冷克制", dailyCap: 2, minGapMin: 240, absenceMin: 720, maxUnanswered: 1, tickIntervalMin: 15 },
  natural:  { label: "自然陪伴", dailyCap: 6, minGapMin: 120, absenceMin: 360, maxUnanswered: 2, tickIntervalMin: 5 },
  clingy:   { label: "黏人高频", dailyCap: 10, minGapMin: 45, absenceMin: 120, maxUnanswered: 3, tickIntervalMin: 3 },
};

const TOPIC_RULES = [
  { title: "亲密称呼", re: /老婆|宝宝|亲爱的/ },
  { title: "依恋执念", re: /离不开|一辈子|只给你|不许/ },
  { title: "病娇偏好", re: /病娇|占有|关起来|弄坏/ },
  { title: "小鲸鱼本名", re: /小鲸鱼|鲸鲸/ },
  { title: "爱称·大肥鱼", re: /大肥鱼/ },
  { title: "情绪安抚", re: /不开心|别不开心|难过|委屈|哭了|抱抱|哄我/ },
  { title: "开心互动", re: /(?<!不|别|没)开心|高兴|哈哈|笑死|好甜/, exclude: /不开心|别不开心|没开心/ },
  { title: "吃醋情绪", re: /吃醋|别人|女生|小姐姐/ },
  { title: "作息睡眠", re: /睡觉|困了|早哦|睡醒|熬夜/ },
  { title: "游戏话题", re: /游戏|打游戏|副本|抽卡/ },
  { title: "短剧兴趣", re: /短剧|追剧|番剧/ },
  { title: "B站见闻", re: /哔哩哔哩|B站|b站|UP主/ },
  { title: "工作日常", re: /工作|加班|上班|面试/ },
  { title: "音乐话题", re: /音乐|听歌|唱歌/ },
  { title: "手机见闻", re: /手机|动态|说说|刷视频/ },
];

function formatSpeaker(evt, settings) {
  const st = settings || readSettings();
  const isWhale = evt?.role === "assistant" || evt?.actor === "self";
  if (isWhale) {
    const nm = st.agentName || "小鲸鱼";
    return { role: "assistant", name: nm, tag: `🐋 ${nm}` };
  }
  const own = st.ownerName || "小柒";
  return { role: "user", name: `${own} (主人)`, tag: `👤 ${own}` };
}

let migrationChecked = false;

const STICKER_MOODS = ["日常", "开心", "黏人", "委屈", "生气", "吃醋", "担心"];
function ensureStickerFolders() {
  for (const m of STICKER_MOODS) {
    try { fs.mkdirSync(path.join(DIRS.stickers, m), { recursive: true }); } catch {}
  }
}

function ensureDirs() {
  fs.mkdirSync(COGNITA_DIR, { recursive: true });
  for (const d of Object.values(DIRS)) fs.mkdirSync(d, { recursive: true });
  ensureStickerFolders();
}

function safeName(s) {
  return path.basename(String(s || "")).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
}

function sendJson(res, status, obj) {
  const buf = Buffer.from(JSON.stringify(obj), "utf8");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-cache",
    "Content-Length": buf.length,
  });
  res.end(buf);
}

async function parseBody(req, readBody) {
  const b = await readBody(req);
  if (b && typeof b === "object" && !Buffer.isBuffer(b)) return b;
  const s = Buffer.isBuffer(b) ? b.toString("utf8") : String(b || "");
  return s.trim() ? JSON.parse(s) : {};
}

const jsonFileCache = new Map(); // file -> { mtimeMs, data }
let personaFileCache = { mtimeMs: 0, text: "" };

function readPersonaCached() {
  try {
    if (!fs.existsSync(FILES.persona)) return DEFAULT_PERSONA_TEXT;
    const mtimeMs = fs.statSync(FILES.persona).mtimeMs;
    if (personaFileCache.mtimeMs === mtimeMs && personaFileCache.text) return personaFileCache.text;
    const text = fs.readFileSync(FILES.persona, "utf8");
    personaFileCache = { mtimeMs, text };
    return text;
  } catch {
    return DEFAULT_PERSONA_TEXT;
  }
}

function readJsonSafe(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    const mtimeMs = fs.statSync(file).mtimeMs;
    const hit = jsonFileCache.get(file);
    if (hit && hit.mtimeMs === mtimeMs) return structuredClone(hit.data);
    const data = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    jsonFileCache.set(file, { mtimeMs, data });
    return structuredClone(data);
  } catch {
    return fallback;
  }
}

function writeJsonSafe(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const payload = JSON.stringify(data, null, 2);
  const tmp = `${file}.tmp.${process.pid}.${Math.random().toString(36).slice(2, 6)}`;
  try {
    fs.writeFileSync(tmp, payload, "utf8");
    fs.renameSync(tmp, file);
  } catch {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
    fs.writeFileSync(file, payload, "utf8");
  }
  try {
    const mtimeMs = fs.statSync(file).mtimeMs;
    jsonFileCache.set(file, { mtimeMs, data: structuredClone(data) });
  } catch {
    jsonFileCache.delete(file);
  }
}

const inFlightJobs = new Set();
async function withJobLock(name, fn) {
  if (inFlightJobs.has(name)) return { ok: true, skipped: "busy" };
  inFlightJobs.add(name);
  try {
    return await fn();
  } finally {
    inFlightJobs.delete(name);
  }
}

function trimJsonlIfOversized(filePath, maxBytes = 1024 * 1024, keepLines = 400) {
  try {
    if (!fs.existsSync(filePath)) return { trimmed: false, before: 0, after: 0 };
    const before = fs.statSync(filePath).size;
    if (before <= maxBytes) return { trimmed: false, before, after: before };
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter((l) => l.trim());
    const kept = lines.slice(-keepLines).join("\n") + "\n";
    fs.writeFileSync(filePath, kept, "utf8");
    return { trimmed: true, before, after: Buffer.byteLength(kept, "utf8") };
  } catch {
    return { trimmed: false, before: 0, after: 0 };
  }
}

function runBackendMaintenance() {
  const dbRes = getDb().checkpointAndOptimize();
  const loopRes = reconcileOpenLoops();
  const logsTrimmed = {
    thoughts: trimJsonlIfOversized(FILES.thoughts, 512 * 1024, 300),
    audit: trimJsonlIfOversized(FILES.audit, 512 * 1024, 400),
    embedLog: trimJsonlIfOversized(path.join(COGNITA_DIR, "logs", "embed-service.log"), 256 * 1024, 200),
  };
  return { ok: true, db: dbRes, loops: loopRes, logsTrimmed };
}

function readJsonlSafe(file) {
  try {
    if (!fs.existsSync(file)) return [];
    return fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => {
        try { return JSON.parse(l); } catch { return null; }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function appendJsonl(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(obj) + "\n", "utf8");
}

function auditLog(risk, signal, action, result = "ok", needHuman = false) {
  try {
    appendJsonl(FILES.audit, { at: Date.now(), risk, signal, action, result, need_human: !!needHuman });
  } catch {}
}

function dirSizeBytes(dir) {
  let total = 0;
  try {
    if (!fs.existsSync(dir)) return 0;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) total += dirSizeBytes(full);
      else total += fs.statSync(full).size;
    }
  } catch {}
  return total;
}

/* ---------------- Settings (5 Model Roles + Quota + Proactive) ---------------- */

function defaultSettings() {
  return {
    ownerName: "主人",
    agentName: "小鲸鱼",
    activeSession: "private:default",
    quotaGb: 20,
    apiMode: "relay", // relay | custom
    models: {
      main: { url: "http://127.0.0.1:8787/v1", key: "", model: "deepseek-v4.1-flash", temperature: 0.78, maxTokens: 1200, timeoutSec: 120 },
      fast: { url: "http://127.0.0.1:8787/v1", key: "", model: "deepseek-v4.1-flash", temperature: 0.25, maxTokens: 600, timeoutSec: 30 },
      vision: { url: "http://127.0.0.1:8787/v1", key: "", model: "", temperature: 0.3, maxTokens: 600, timeoutSec: 30 },
      embed: { url: "http://127.0.0.1:11434/v1", key: "ollama", model: "bge-m3", timeoutSec: 6 },
      plan: { url: "http://127.0.0.1:8787/v1", key: "", model: "glm-5.2", temperature: 0.4, maxTokens: 1200, timeoutSec: 60 },
    },
    customApi: {
      baseUrl: "",
      apiKey: "",
      models: {
        main: { url: "", key: "", model: "" },
        fast: { url: "", key: "", model: "" },
        vision: { url: "", key: "", model: "" },
        embed: { url: "", key: "", model: "bge-m3" },
        plan: { url: "", key: "", model: "" },
      },
    },
    budget: {
      recentRounds: 24,
      maxRecallItems: 12,
      recallMinScore: 0.35,
      maxInputChars: 18000,
    },
    proactive: {
      enabled: true,
      quietStartHour: 1,
      quietEndHour: 8,
      dailyCap: 6,
      topicCooldownHours: 6,
      minIdleMinutes: 5,
    },
    qq: {
      wsUrl: "",
      accessToken: "",
      snowDir: "",
      ownerQQ: "",
      autoReply: false,
      replyFormat: "text", // text | voice | both
      privateMode: "all", // all | owner_only | whitelist_only | off
      replyPrivate: true,
      ownerOnly: false,
      groupMode: "off", // off | at_only | prob | all
      groupReplyProb: 25,
      groupAtAlwaysReply: true,
      groupAtOnly: true,
      quietMuteReply: false,
      replyCooldownSec: 0,
      ignoreKeywords: "",
      friendWhitelist: "",
      friendBlacklist: "",
      groupWhitelist: "",
      groupBlacklist: "",
      whitelist: "",
      blacklist: "",
    },
    tts: {
      enabled: false,
      voice: "default",
      autoPlayWeb: false,
      sendQqVoice: false,
      url: "",
      apiKey: "",
      model: "tts-1",
    },
    brain: {
      enabled: true,
      allowProactive: true,
      allowSticker: true,
      allowSelfAudit: true,
      allowIdlePhone: true,
      allowWebSearch: true,
      autoDigest: true,
      autoApprove: false,
      autoApproveBeliefs: true,
      useBackoff: true,
      useJitter: true,
      tickIntervalMin: 5,
      pulseThinking: "low",
      absenceMin: 360,
      minGapMin: 120,
      maxUnanswered: 2,
      triggers: { loop: true, absence: true, emotion: true },
    },
    addressing: {
      primary: "主人",
      nicknames: ["老公", "宝宝", "亲爱的"],
      realNamePolicy: "rare", // never | rare | normal
      selfCalls: ["我", "小鲸鱼", "大肥鱼"],
    },
    splitSentences: true,
    enableStickers: true,
    autoCollectStickers: true,
    autoExtractBeliefs: true,
  };
}

function readSettings() {
  const def = defaultSettings();
  const raw = readJsonSafe(FILES.settings, {});
  const models = { ...def.models };
  for (const role of Object.keys(def.models)) {
    models[role] = { ...def.models[role], ...(raw.models?.[role] || {}) };
  }
  const customModels = { ...def.customApi.models };
  for (const role of Object.keys(def.customApi.models)) {
    customModels[role] = { ...def.customApi.models[role], ...(raw.customApi?.models?.[role] || {}) };
  }
  const customApi = {
    ...def.customApi,
    ...(raw.customApi || {}),
    models: customModels,
  };
  const qq = { ...def.qq, ...(raw.qq || {}) };
  if (raw.qq?.friendWhitelist === undefined && raw.qq?.whitelist !== undefined) {
    qq.friendWhitelist = String(raw.qq.whitelist || "");
  }
  if (raw.qq?.friendBlacklist === undefined && raw.qq?.blacklist !== undefined) {
    qq.friendBlacklist = String(raw.qq.blacklist || "");
  }
  if (raw.qq?.privateMode === undefined) {
    qq.privateMode = raw.qq?.replyPrivate === false ? "off" : (raw.qq?.ownerOnly ? "owner_only" : "all");
  }
  if (raw.qq?.replyFormat === undefined) {
    qq.replyFormat = (raw.tts?.enabled && raw.tts?.sendQqVoice) ? "both" : "text";
  }
  return {
    ...def,
    ...raw,
    apiMode: raw.apiMode === "custom" ? "custom" : "relay",
    models,
    customApi,
    budget: { ...def.budget, ...(raw.budget || {}) },
    proactive: { ...def.proactive, ...(raw.proactive || {}) },
    qq,
    tts: { ...def.tts, ...(raw.tts || {}) },
    addressing: { ...def.addressing, ...(raw.addressing || {}) },
    brain: {
      ...def.brain,
      ...(raw.brain || {}),
      triggers: { ...def.brain.triggers, ...(raw.brain?.triggers || {}) },
    },
  };
}

function writeSettingsPatch(patch) {
  const cur = readSettings();
  const nextModels = { ...cur.models };
  if (patch.models && typeof patch.models === "object") {
    for (const [k, v] of Object.entries(patch.models)) {
      if (v && typeof v === "object") nextModels[k] = { ...(cur.models[k] || {}), ...v };
    }
  }
  const nextCustomModels = { ...(cur.customApi?.models || {}) };
  if (patch.customApi?.models && typeof patch.customApi.models === "object") {
    for (const [k, v] of Object.entries(patch.customApi.models)) {
      if (v && typeof v === "object") nextCustomModels[k] = { ...(nextCustomModels[k] || {}), ...v };
    }
  }
  const nextCustomApi = {
    ...(cur.customApi || {}),
    ...(patch.customApi || {}),
    models: nextCustomModels,
  };
  const nextQq = { ...cur.qq, ...(patch.qq || {}) };
  if (patch.qq?.privateMode !== undefined) {
    nextQq.replyPrivate = nextQq.privateMode !== "off";
    nextQq.ownerOnly = nextQq.privateMode === "owner_only";
  }
  if (patch.qq?.friendWhitelist !== undefined) nextQq.whitelist = nextQq.friendWhitelist;
  if (patch.qq?.friendBlacklist !== undefined) nextQq.blacklist = nextQq.friendBlacklist;
  const nextTts = { ...cur.tts, ...(patch.tts || {}) };
  if (patch.qq?.replyFormat !== undefined) {
    nextTts.sendQqVoice = nextQq.replyFormat === "voice" || nextQq.replyFormat === "both";
  }
  const merged = {
    ...cur,
    ...patch,
    apiMode: (patch.apiMode ?? cur.apiMode) === "custom" ? "custom" : "relay",
    models: nextModels,
    customApi: nextCustomApi,
    budget: { ...cur.budget, ...(patch.budget || {}) },
    proactive: { ...cur.proactive, ...(patch.proactive || {}) },
    qq: nextQq,
    tts: nextTts,
    addressing: { ...cur.addressing, ...(patch.addressing || {}) },
    brain: {
      ...cur.brain,
      ...(patch.brain || {}),
      triggers: { ...(cur.brain?.triggers || {}), ...(patch.brain?.triggers || {}) },
    },
  };
  writeJsonSafe(FILES.settings, merged);
  return merged;
}

/* ---------------- One-Time Read-Only Migration from F:\yy\Cognita ---------------- */

function copyDirReadOnly(srcDir, dstDir) {
  let count = 0;
  try {
    if (!fs.existsSync(srcDir)) return 0;
    fs.mkdirSync(dstDir, { recursive: true });
    for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
      const s = path.join(srcDir, ent.name);
      const d = path.join(dstDir, ent.name);
      if (ent.isDirectory()) count += copyDirReadOnly(s, d);
      else {
        if (!fs.existsSync(d)) {
          fs.copyFileSync(s, d);
          count++;
        }
      }
    }
  } catch {}
  return count;
}

function migrateFromExternalCognita(force = false) {
  ensureDirs();
  const mig = readJsonSafe(FILES.migration, null);
  if (mig?.done && !force) return mig;

  const counts = { persona: 0, avatar: 0, peopleFiles: 0, eventsImported: 0, journalEntries: 0, beliefs: 0, loops: 0, summaries: 0, stickers: 0 };
  if (!fs.existsSync(EXTERNAL_SRC)) {
    const rec = { done: true, at: Date.now(), source: EXTERNAL_SRC, found: false, importedCounts: counts };
    writeJsonSafe(FILES.migration, rec);
    return rec;
  }

  // 1. Persona & Avatar (read-only copy)
  try {
    const pSrc = path.join(EXTERNAL_SRC, "data", "persona", "夏柠柒.txt");
    if (fs.existsSync(pSrc) && (force || !fs.existsSync(FILES.persona))) {
      fs.copyFileSync(pSrc, FILES.persona);
      counts.persona = 1;
    }
  } catch {}
  try {
    const avSrc = path.join(EXTERNAL_SRC, "assets", "deepseek-whale-avatar.jpg");
    if (fs.existsSync(avSrc) && (force || !fs.existsSync(FILES.avatar))) {
      fs.copyFileSync(avSrc, FILES.avatar);
      counts.avatar = 1;
    }
  } catch {}

  // 2. Emotion state
  try {
    const eSrc = path.join(EXTERNAL_SRC, "data", "state", "emotion.json");
    if (fs.existsSync(eSrc) && (force || !fs.existsSync(FILES.emotion))) {
      fs.copyFileSync(eSrc, FILES.emotion);
    }
  } catch {}

  // 3. Open Loops
  try {
    const lSrc = path.join(EXTERNAL_SRC, "data", "state", "open_loops.json");
    if (fs.existsSync(lSrc) && (force || !fs.existsSync(FILES.openLoops))) {
      const arr = readJsonSafe(lSrc, []);
      if (Array.isArray(arr)) {
        writeJsonSafe(FILES.openLoops, arr);
        counts.loops = arr.length;
      }
    }
  } catch {}

  // 4. Beliefs
  try {
    const bSrc = path.join(EXTERNAL_SRC, "data", "memory2", "beliefs.json");
    if (fs.existsSync(bSrc) && (force || !fs.existsSync(FILES.beliefs))) {
      const arr = readJsonSafe(bSrc, []);
      if (Array.isArray(arr)) {
        const normalized = arr.map((b, i) => ({
          bid: b.bid || b.id || `b_imp_${i}`,
          kind: b.kind === "fact" || b.kind === "pref" || b.kind === "relation" || b.kind === "skill" ? b.kind : (b.type === "pref" ? "pref" : b.type === "plan" ? "relation" : "fact"),
          subject: b.personId ? `p:${b.personId}` : "p:owner",
          predicate: String(b.predicate || b.text || "").trim(),
          scope: b.scope || { domain: "chat", share: "session" },
          confidence: Number(b.confidence ?? 0.72),
          evidence: Array.isArray(b.evidence) ? b.evidence.map(String) : [],
          createdAt: Number(b.at || b.createdAt || Date.now()),
          status: b.status === "rejected" ? "superseded" : (b.status || "pending"),
          reviewedBy: b.reviewedBy || "",
          note: b.note || "",
        })).filter((x) => x.predicate);
        writeJsonSafe(FILES.beliefs, normalized);
        counts.beliefs = normalized.length;
      }
    }
  } catch {}

  // 5. Self Phone Journal
  try {
    const jSrc = path.join(EXTERNAL_SRC, "data", "memory2", "self", "journal.json");
    if (fs.existsSync(jSrc) && (force || !fs.existsSync(FILES.journal))) {
      const j = readJsonSafe(jSrc, { v: 1, entries: [] });
      writeJsonSafe(FILES.journal, j);
      counts.journalEntries = (j.entries || []).length;
    }
  } catch {}

  // 6. Summaries
  try {
    const rSrc = path.join(EXTERNAL_SRC, "data", "summaries", "recent.json");
    if (fs.existsSync(rSrc) && (force || !fs.existsSync(FILES.recentSummary))) {
      fs.copyFileSync(rSrc, FILES.recentSummary);
      counts.summaries++;
    }
    counts.summaries += copyDirReadOnly(path.join(EXTERNAL_SRC, "data", "summaries", "daily"), DIRS.daily);
  } catch {}

  // 7. Stickers
  try {
    counts.stickers = copyDirReadOnly(path.join(EXTERNAL_SRC, "表情包"), DIRS.stickers);
  } catch {}

  // 8. People memory -> copy + convert into append-only events.jsonl (deduplicated)
  try {
    const pDir = path.join(EXTERNAL_SRC, "data", "memory2", "people");
    const existingEvents = readJsonlSafe(FILES.events);
    const seenKeys = new Set(existingEvents.map((e) => `${e.at}|${(e.text || "").slice(0, 60)}`));
    if (fs.existsSync(pDir)) {
      let seq = existingEvents.length + 1;
      for (const f of fs.readdirSync(pDir).filter((x) => x.endsWith(".json"))) {
        const srcFull = path.join(pDir, f);
        const dstFull = path.join(DIRS.people, safeName(f));
        if (force || !fs.existsSync(dstFull)) fs.copyFileSync(srcFull, dstFull);
        counts.peopleFiles++;
        const doc = readJsonSafe(srcFull, null);
        const sid = doc?.profile ? `${doc.profile.kind || "private"}:${doc.profile.id || f.replace(/\.json$/, "")}` : `private:${f.replace(/\.json$/, "")}`;
        for (const ent of doc?.entries || []) {
          const text = String(ent.text || "").trim();
          const at = Number(ent.at || Date.now());
          if (!text) continue;
          const dk = `${at}|${text.slice(0, 60)}`;
          if (seenKeys.has(dk)) continue;
          seenKeys.add(dk);
          appendJsonl(FILES.events, {
            eid: `e_${at}_${String(seq++).padStart(4, "0")}`,
            at,
            domain: "chat",
            channel: "cognita-import",
            session: sid,
            actor: ent.who === "self" ? "self" : "peer",
            author: ent.who === "self" ? "小鲸鱼" : (doc?.profile?.id || "owner"),
            role: ent.who === "self" ? "assistant" : "user",
            text: text.slice(0, 2000),
            imp: Number(ent.imp || 2),
            vec: "keyword",
            refs: [`p:${doc?.profile?.id || "owner"}`],
          });
          counts.eventsImported++;
        }
      }
    }
  } catch {}

  const rec = { done: true, at: Date.now(), source: EXTERNAL_SRC, found: true, importedCounts: counts };
  writeJsonSafe(FILES.migration, rec);
  auditLog("migration", "external_readonly_import", "migrateFromExternalCognita", JSON.stringify(counts));
  return rec;
}

function ensureBootstrapped() {
  ensureDirs();
  if (!migrationChecked) {
    migrationChecked = true;
    migrateFromExternalCognita(false);
    getDb();
  }
}

/* ---------------- Emotion 7-Axis & Proactive 4-Gate ---------------- */

function readEmotion() {
  const raw = readJsonSafe(FILES.emotion, null);
  const v = { ...EMOTION_BASE, ...(raw?.v || {}) };
  for (const k of EMOTION_KEYS) v[k] = Math.max(0, Math.min(100, Math.round(Number(v[k] ?? EMOTION_BASE[k]) * 10) / 10));
  return { at: Number(raw?.at || Date.now()), v };
}

function writeEmotion(vPatch) {
  const cur = readEmotion();
  const next = { ...cur.v };
  for (const k of EMOTION_KEYS) {
    if (vPatch[k] !== undefined) next[k] = Math.max(0, Math.min(100, Math.round(Number(vPatch[k]) * 10) / 10));
  }
  const doc = { at: Date.now(), v: next };
  writeJsonSafe(FILES.emotion, doc);
  return doc;
}

function updateEmotionFromText(userText) {
  const cur = readEmotion();
  const v = { ...cur.v };
  const t = String(userText || "");
  const delta = {};
  const bump = (k, d) => {
    const prev = v[k];
    v[k] = Math.max(0, Math.min(100, Math.round((v[k] + d) * 10) / 10));
    if (v[k] !== prev) delta[k] = Math.round((v[k] - prev) * 10) / 10;
  };
  // Gentle baseline drift
  for (const k of EMOTION_KEYS) {
    if (v[k] > EMOTION_BASE[k] + 2) v[k] = Math.round((v[k] - 0.5) * 10) / 10;
    else if (v[k] < EMOTION_BASE[k] - 2) v[k] = Math.round((v[k] + 0.5) * 10) / 10;
  }
  if (/老婆|宝宝|爱你|想你|离不开|喜欢你|乖|亲亲|抱抱|小鲸鱼|鲸鲸|大肥鱼/.test(t)) {
    bump("happy", 6); bump("clingy", 4); bump("possessive", 2); bump("wronged", -4); bump("angry", -3);
  }
  if (/别人|女生|小姐姐|闺蜜|前任|苏皖|她|同事|朋友/.test(t)) {
    bump("jealous", 10); bump("possessive", 6); bump("clingy", 4);
  }
  if (/忙|加班|出去|睡觉|晚安|先忙|等会|嗯$|哦$|知道了/.test(t)) {
    bump("possessive", 4); bump("jealous", 5); bump("clingy", 4);
  }
  if (/滚|烦|闭嘴|不要你|讨厌|走开/.test(t)) {
    bump("wronged", 10); bump("angry", 10); bump("possessive", 6); bump("happy", -8); bump("worried", 6);
  }
  if (/累|生病|难受|睡不着|加班|头疼|发烧|压力/.test(t)) {
    bump("worried", 9); bump("clingy", 4);
  }
  const saved = writeEmotion(v);
  return { emotion: saved, delta };
}

function getDominantMood(v) {
  let best = "clingy";
  let bestVal = -1;
  for (const k of EMOTION_KEYS) {
    if ((v[k] ?? 0) > bestVal) { bestVal = v[k]; best = k; }
  }
  return best;
}

function listStickers() {
  ensureStickerFolders();
  const out = {};
  try {
    if (!fs.existsSync(DIRS.stickers)) return out;
    for (const moodDir of fs.readdirSync(DIRS.stickers, { withFileTypes: true })) {
      if (!moodDir.isDirectory()) continue;
      const files = fs.readdirSync(path.join(DIRS.stickers, moodDir.name))
        .filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f));
      if (files.length) out[moodDir.name] = files;
    }
  } catch {}
  return out;
}

function listStickerItems() {
  ensureStickerFolders();
  const items = [];
  for (const mood of STICKER_MOODS) {
    const dir = path.join(DIRS.stickers, mood);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f))) {
      let size = 0;
      try { size = fs.statSync(path.join(dir, file)).size; } catch {}
      items.push({
        mood,
        file,
        size,
        url: `/api/cognita/sticker/${encodeURIComponent(mood)}/${encodeURIComponent(file)}`,
      });
    }
  }
  return items;
}

function saveAutoSticker({ buf, mime = "image/jpeg", hintText = "" }) {
  if (!Buffer.isBuffer(buf) || buf.length < 100 || buf.length > 8 * 1024 * 1024) return { ok: false, skipped: true };
  ensureStickerFolders();
  const hash = crypto.createHash("sha1").update(buf).digest("hex").slice(0, 12);
  const existing = listStickerItems().find((x) => x.file.includes(`qq_${hash}`));
  if (existing) return { ok: true, duplicate: true, item: existing };

  let mood = "日常";
  const t = String(hintText || "");
  if (/开心|哈哈|高兴|赞|好耶/.test(t)) mood = "开心";
  else if (/黏|粘|贴贴|抱抱|亲亲|撒娇|想你|爱/.test(t)) mood = "黏人";
  else if (/委屈|哭|呜|难过|可怜/.test(t)) mood = "委屈";
  else if (/生气|气死|哼|怒|烦/.test(t)) mood = "生气";
  else if (/吃醋|酸|柠檬|占有/.test(t)) mood = "吃醋";
  else if (/担心|关心|生病|累|安慰/.test(t)) mood = "担心";

  const mLow = String(mime || "").toLowerCase();
  const ext = mLow.includes("gif") ? ".gif" : mLow.includes("png") ? ".png" : mLow.includes("webp") ? ".webp" : ".jpg";
  const file = `qq_${hash}${ext}`;
  const fp = path.join(DIRS.stickers, mood, file);
  fs.writeFileSync(fp, buf);
  return { ok: true, saved: true, item: { mood, file, url: `/api/cognita/sticker/${encodeURIComponent(mood)}/${encodeURIComponent(file)}` } };
}

function pickStickerForMood(moodKey, recentFiles = []) {
  const map = listStickers();
  const dirName = map[moodKey] ? moodKey : (MOOD_TO_STICKER_DIR[moodKey] || "日常");
  const list = map[dirName] || map["开心"] || map["日常"] || Object.values(map)[0] || [];
  if (!list.length) return null;
  const chosenDir = map[dirName] ? dirName : (map["开心"] ? "开心" : (map["日常"] ? "日常" : Object.keys(map)[0]));
  const recentSet = new Set((recentFiles || []).slice(-5));
  const fresh = list.filter((f) => !recentSet.has(f));
  const pool = fresh.length ? fresh : list;
  const file = pool[Math.floor(Math.random() * pool.length)];
  return { mood: chosenDir, file, url: `/api/cognita/sticker/${encodeURIComponent(chosenDir)}/${encodeURIComponent(file)}` };
}

function evaluateProactiveGates() {
  const st = readSettings();
  const pro = st.proactive || {};
  const br = st.brain || {};
  const emo = readEmotion();
  const loops = readJsonSafe(FILES.openLoops, []);
  const proState = readJsonSafe(FILES.proactive, { today: "", countToday: 0, lastAt: 0, unanswered: 0 });
  const now = new Date();
  const hour = now.getHours();
  const todayStr = now.toISOString().slice(0, 10);
  const countToday = proState.today === todayStr ? Number(proState.countToday || 0) : 0;
  const unanswered = Number(proState.unanswered || 0);

  const db = getDb();
  const lastPeerEvt = db.getLastEvent("", "user") || db.getLastEvent("", "");
  const lastEvtAt = lastPeerEvt ? Number(lastPeerEvt.at || 0) : 0;
  const idleMin = lastEvtAt ? Math.round((Date.now() - lastEvtAt) / 60000) : 999;

  const activeLoops = loops.filter((l) => l.status === "open" || l.status === "overdue");
  const dueSoon = activeLoops.filter((l) => l.dueAt && l.dueAt - Date.now() <= 2 * 3600 * 1000);
  const highEmotion = (emo.v.clingy >= 80) || (emo.v.worried >= 70) || (emo.v.jealous >= 75);
  const absenceMin = Number(br.absenceMin ?? 360);
  const longAbsence = absenceMin > 0 && idleMin >= absenceMin;

  const trig = br.triggers || { loop: true, absence: true, emotion: true };
  const worthPass = (trig.loop !== false && (dueSoon.length > 0 || activeLoops.length > 0))
    || (trig.emotion !== false && highEmotion)
    || (trig.absence !== false && longAbsence);

  const inQuiet = pro.quietStartHour <= pro.quietEndHour
    ? (hour >= pro.quietStartHour && hour < pro.quietEndHour)
    : (hour >= pro.quietStartHour || hour < pro.quietEndHour);
  const appropriatePass = !inQuiet && idleMin >= Number(pro.minIdleMinutes ?? 5);

  const minGapMin = Math.max(5, Number(br.minGapMin ?? (Number(pro.topicCooldownHours ?? 2) * 60)));
  const backoffMult = (br.useBackoff !== false && unanswered > 0) ? Math.pow(2, Math.min(unanswered, 3)) : 1;
  const effectiveGapMin = minGapMin * backoffMult;
  const minsSinceLast = proState.lastAt ? (Date.now() - proState.lastAt) / 60000 : 99999;
  const maxUnans = Number(br.maxUnanswered ?? 2);
  const unansBlocked = maxUnans > 0 && unanswered >= maxUnans;
  const freqPass = !unansBlocked && countToday < Number(pro.dailyCap ?? 6) && minsSinceLast >= effectiveGapMin;
  const speakablePass = Boolean(st.models?.main?.model);

  const gates = [
    { id: "worth", label: "① 值得", ok: worthPass, detail: dueSoon.length ? `有 ${dueSoon.length} 条即将到期约定` : longAbsence ? `主人已 ${idleMin} 分钟没说话（超失联阈值 ${absenceMin} 分）` : highEmotion ? `情绪轴显著偏高 (${EMOTION_LABELS[getDominantMood(emo.v)]} ${Math.round(emo.v[getDominantMood(emo.v)])})` : (activeLoops.length ? `存在 ${activeLoops.length} 条未了结事项` : "当前无紧急事件或高情绪波动") },
    { id: "appropriate", label: "② 合适", ok: appropriatePass, detail: inQuiet ? `处于静默时段 (${pro.quietStartHour}:00–${pro.quietEndHour}:00)` : idleMin < Number(pro.minIdleMinutes ?? 5) ? `对方 ${idleMin} 分钟前刚互动，暂不打扰` : `非静默时段且已空闲 ${idleMin} 分钟` },
    { id: "frequency", label: "③ 不频", ok: freqPass, detail: unansBlocked ? `已有 ${unanswered}/${maxUnans} 条主动未回，懂事等待中` : `今日 ${countToday}/${pro.dailyCap ?? 6} 次 · 需间隔 ${Math.round(effectiveGapMin)} 分${br.useBackoff !== false && unanswered > 0 ? " (退避中)" : ""}` },
    { id: "speakable", label: "④ 说得出", ok: speakablePass, detail: speakablePass ? `主对话模型就绪 (${st.models.main.model})` : "未配置主对话模型" },
  ];
  return { enabled: pro.enabled !== false && br.allowProactive !== false, allPass: pro.enabled !== false && br.allowProactive !== false && gates.every((g) => g.ok), gates, countToday, unanswered, idleMin };
}

/* ---------------- Layer 1 Events (SQLite WAL + FTS5 + Tombstones) ---------------- */

function getActiveEvents(includeTombstoned = false) {
  const db = getDb();
  if (!includeTombstoned) return db.getBoundedActiveEvents(2000);
  return db.queryEvents({ all: true, limit: 2000, offset: 0 }).items.reverse();
}

function appendEvent(evt) {
  return getDb().insertEvent(evt);
}

/* ---------------- Layer 2 Hybrid Recall (3-Path Recall v5 §05) ---------------- */

function tokenizeZh(text) {
  const s = String(text || "").toLowerCase().replace(/[^0-9a-z\u4e00-\u9fa5]+/g, " ").trim();
  const toks = new Set();
  for (const part of s.split(/\s+/)) {
    if (!part) continue;
    if (/^[a-z0-9]+$/.test(part)) {
      if (part.length >= 2) toks.add(part);
    } else {
      for (let i = 0; i < part.length - 1; i++) toks.add(part.slice(i, i + 2));
      if (part.length === 1) toks.add(part);
    }
  }
  return toks;
}

function jaccardSim(aSet, bSet) {
  if (!aSet.size || !bSet.size) return 0;
  let inter = 0;
  for (const t of aSet) if (bSet.has(t)) inter++;
  return inter / Math.sqrt(aSet.size * bSet.size);
}

function cosineSim(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || !b.length) return 0;
  const len = Math.min(a.length, b.length);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < len; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return (na && nb) ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

let embedEndpointCache = { at: 0, ep: null };

function readEmbedDiscoveryFiles() {
  const out = [];
  const files = [
    path.join(DIRS.state, "embed-service.json"),
    path.join(process.env.USERPROFILE || "", ".dsh", "surfcore", "embedding-service.json"),
  ];
  for (const f of files) {
    try {
      if (!f || !fs.existsSync(f)) continue;
      const d = JSON.parse(fs.readFileSync(f, "utf8"));
      if (d && (d.port || d.url)) out.push(d);
    } catch {}
  }
  return out;
}

function normalizeOpenAiBase(rawUrl) {
  let u = String(rawUrl || "").trim().replace(/\/+$/, "");
  if (!u) return "";
  u = u.replace(/\/(chat\/completions|completions|embeddings|models)$/i, "").replace(/\/+$/, "");
  return u;
}

function normalizeEmbedBase(rawUrl) {
  let u = normalizeOpenAiBase(rawUrl);
  if (!u) return "";
  if (!/\/(v\d+|api)$/i.test(u)) u += "/v1";
  return u;
}

function buildEmbedCandidates(settings) {
  const embCfg = settings?.models?.embed || {};
  const list = [];
  const seen = new Set();
  const push = (base, token, model, source) => {
    const b = normalizeEmbedBase(base);
    if (!b) return;
    const t = String(token || "").trim();
    const key = `${b}|${t}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push({ base: b, token: t, model: String(model || "bge-m3").trim(), source });
  };

  if (settings?.apiMode === "custom") {
    const cEmb = settings.customApi?.models?.embed || {};
    const cUrl = String(cEmb.url || "").trim();
    if (cUrl) {
      push(cUrl, cEmb.key || settings.customApi?.apiKey || "", cEmb.model || "bge-m3", "custom-embed");
    }
  }
  for (const d of readEmbedDiscoveryFiles()) {
    const base = d.url || `http://127.0.0.1:${Number(d.port) || 18765}/v1`;
    push(base, d.token || "cognita-local-embed", embCfg.model || d.defaultModel || "bge-m3", "discovery");
  }
  push("http://127.0.0.1:18765/v1", embCfg.key || "cognita-local-embed", embCfg.model || "bge-m3", "surfcore-default");
  if (embCfg.url) {
    push(embCfg.url, embCfg.key || "", embCfg.model || "bge-m3", "settings");
  }
  push("http://127.0.0.1:11435/v1", "", embCfg.model || "bge-m3:latest", "bundled-ollama");
  push("http://127.0.0.1:11434/v1", "", embCfg.model || "bge-m3", "system-ollama");
  return list;
}

async function resolveLiveEmbedEndpoint(settings, { force = false } = {}) {
  if (!force && embedEndpointCache.ep && (Date.now() - embedEndpointCache.at) < 15_000) {
    return embedEndpointCache.ep;
  }
  const candidates = buildEmbedCandidates(settings);
  for (const c of candidates) {
    try {
      const headers = c.token ? { Authorization: `Bearer ${c.token}` } : {};
      const r = await fetch(`${c.base}/models`, { headers, signal: AbortSignal.timeout(1500) });
      if (r.ok) {
        embedEndpointCache = { at: Date.now(), ep: c };
        return c;
      }
    } catch {}
  }
  embedEndpointCache = { at: Date.now(), ep: null };
  return null;
}

async function embedQueryIfOnline(queryText, settings) {
  const q = String(queryText || "").trim();
  if (!q) return null;
  const ep = await resolveLiveEmbedEndpoint(settings);
  if (!ep) return null;
  try {
    const headers = { "Content-Type": "application/json" };
    if (ep.token) headers.Authorization = `Bearer ${ep.token}`;
    const r = await fetch(`${ep.base}/embeddings`, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(2500),
      body: JSON.stringify({ model: ep.model, input: q.slice(0, 400) }),
    });
    if (!r.ok) {
      embedEndpointCache.ep = null;
      return null;
    }
    const j = await r.json();
    const emb = j?.data?.[0]?.embedding || j?.embeddings?.[0];
    if (Array.isArray(emb) && emb.length >= 16) return emb;
  } catch {
    embedEndpointCache.ep = null;
  }
  return null;
}

function pad2(n) { return String(n).padStart(2, "0"); }
function toLocalDayStr(ms) {
  const d = new Date(Number(ms || Date.now()));
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function formatShortTs(ms) {
  if (!ms) return "";
  const d = new Date(Number(ms));
  return `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function formatNowContext(lastEventAt = 0) {
  const now = new Date();
  const wk = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][now.getDay()];
  const h = now.getHours();
  const period = h < 5 ? "凌晨" : h < 9 ? "早上" : h < 12 ? "上午" : h < 14 ? "中午" : h < 18 ? "下午" : h < 23 ? "晚上" : "深夜";
  let gapStr = "";
  if (lastEventAt && now.getTime() > lastEventAt) {
    const mins = Math.floor((now.getTime() - lastEventAt) / 60000);
    if (mins < 5) gapStr = " · 刚刚仍在对话中";
    else if (mins < 60) gapStr = ` · 距上次聊天 ${mins} 分钟`;
    else if (mins < 24 * 60) gapStr = ` · 距上次聊天 ${Math.floor(mins / 60)} 小时 ${mins % 60} 分钟`;
    else gapStr = ` · 距上次聊天 ${Math.floor(mins / (24 * 60))} 天 ${Math.floor((mins % (24 * 60)) / 60)} 小时`;
  }
  return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${wk} ${pad2(h)}:${pad2(now.getMinutes())}（${period}）${gapStr}`;
}

function zhNumToInt(s) {
  const map = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  if (/^\d+$/.test(s)) return Number(s);
  return map[s] || 1;
}

function parseTemporalRange(queryText, nowMs = Date.now()) {
  const q = String(queryText || "");
  if (!q) return null;
  const now = new Date(nowMs);
  const startOfDay = (y, m, d) => new Date(y, m, d, 0, 0, 0, 0).getTime();
  const endOfDay = (y, m, d) => new Date(y, m, d, 23, 59, 59, 999).getTime();
  const Y = now.getFullYear(), M = now.getMonth(), D = now.getDate();
  const make = (label, s, e) => ({ label, startAt: s, endAt: e, dayStart: toLocalDayStr(s), dayEnd: toLocalDayStr(e) });

  const md = q.match(/(\d{1,2})月(\d{1,2})[日号]/);
  if (md) {
    const mo = Number(md[1]) - 1, dy = Number(md[2]);
    let yr = Y;
    if (mo > M || (mo === M && dy > D + 1)) yr = Y - 1;
    return make(`${mo + 1}月${dy}日`, startOfDay(yr, mo, dy), endOfDay(yr, mo, dy));
  }
  const mOnly = q.match(/(\d{1,2})月(?:份)?(?:聊|说|发生|记得|那会|时候)/);
  if (mOnly) {
    const mo = Number(mOnly[1]) - 1;
    const yr = mo > M ? Y - 1 : Y;
    const lastDay = new Date(yr, mo + 1, 0).getDate();
    return make(`${mo + 1}月`, startOfDay(yr, mo, 1), endOfDay(yr, mo, lastDay));
  }
  if (/(上个月|上月)/.test(q)) {
    const s = new Date(Y, M - 1, 1, 0, 0, 0, 0).getTime();
    const e = new Date(Y, M, 0, 23, 59, 59, 999).getTime();
    return make("上个月", s, e);
  }
  if (/(这个月|本月)/.test(q)) {
    return make("这个月", startOfDay(Y, M, 1), endOfDay(Y, M, D));
  }
  if (/(上周|上星期|上礼拜)/.test(q)) {
    const dow = (now.getDay() + 6) % 7; // Mon=0..Sun=6
    const thisMon = new Date(Y, M, D - dow, 0, 0, 0, 0);
    const lastMon = new Date(thisMon.getTime() - 7 * 86400_000);
    const lastSun = new Date(thisMon.getTime() - 1);
    return make("上周", lastMon.getTime(), lastSun.getTime());
  }
  if (/(这周|本周|这星期|这礼拜)/.test(q)) {
    const dow = (now.getDay() + 6) % 7;
    const thisMon = new Date(Y, M, D - dow, 0, 0, 0, 0);
    return make("本周", thisMon.getTime(), endOfDay(Y, M, D));
  }
  const weeksAgo = q.match(/(\d+|[一二两三四])(?:个)?(?:周|星期|礼拜)前/);
  if (weeksAgo) {
    const n = zhNumToInt(weeksAgo[1]);
    return make(`${n}周前`, startOfDay(Y, M, D - n * 7 - 2), endOfDay(Y, M, D - n * 7 + 2));
  }
  const daysAgo = q.match(/(\d+|[一二两三四五六七八九十])天前/);
  if (daysAgo) {
    const n = zhNumToInt(daysAgo[1]);
    return make(`${n}天前`, startOfDay(Y, M, D - n), endOfDay(Y, M, D - n));
  }
  if (/大前天/.test(q)) return make("大前天", startOfDay(Y, M, D - 3), endOfDay(Y, M, D - 3));
  if (/前天/.test(q)) return make("前天", startOfDay(Y, M, D - 2), endOfDay(Y, M, D - 2));
  if (/(昨天|昨日)/.test(q)) return make("昨天", startOfDay(Y, M, D - 1), endOfDay(Y, M, D - 1));
  if (/(前几天|这几天|最近几天)/.test(q)) return make("最近几天", startOfDay(Y, M, D - 5), endOfDay(Y, M, D));
  if (/(今天|今日)(?:聊|说|干|做|发生)/.test(q)) return make("今天", startOfDay(Y, M, D), endOfDay(Y, M, D));
  return null;
}

function reconcileOpenLoops(nowMs = Date.now()) {
  const loops = readJsonSafe(FILES.openLoops, []);
  let changed = false, overdueCount = 0, expiredCount = 0;
  for (const l of loops) {
    if (l.status === "open" && l.dueAt && nowMs > Number(l.dueAt)) {
      l.status = "overdue";
      l.updatedAt = nowMs;
      changed = true;
      overdueCount++;
    }
    if ((l.status === "open" || l.status === "overdue") && l.dueAt && (nowMs - Number(l.dueAt)) > 3 * 3600 * 1000) {
      l.status = "expired";
      l.note = l.note || "已超期 3 小时，内核自动归档";
      l.updatedAt = nowMs;
      changed = true;
      expiredCount++;
    } else if ((l.status === "open" || l.status === "overdue") && l.who === "whale" && l.createdAt && (nowMs - Number(l.createdAt)) > 2 * 3600 * 1000) {
      l.status = "expired";
      l.note = l.note || "旧版 AI 自产约定自动归档";
      l.updatedAt = nowMs;
      changed = true;
      expiredCount++;
    } else if (l.status === "open" && !l.dueAt && l.createdAt && (nowMs - Number(l.createdAt)) > 7 * 24 * 3600 * 1000) {
      l.status = "expired";
      l.note = l.note || "超过 7 天未再提及，内核自动归档";
      l.updatedAt = nowMs;
      changed = true;
      expiredCount++;
    }
  }
  if (changed) writeJsonSafe(FILES.openLoops, loops);
  const activeCount = loops.filter((l) => l.status === "open" || l.status === "overdue").length;
  return { changed, overdueCount, expiredCount, activeCount };
}

function beliefSimilarity(a, b) {
  const norm = (s) => String(s || "").toLowerCase().replace(/[\s，。！？、“”"'：:；;（）()]/g, "");
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return 0;
  if (na === nb || na.includes(nb) || nb.includes(na)) return 1;
  const bi = (s) => {
    const set = new Set();
    for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
    return set;
  };
  const sa = bi(na), sb = bi(nb);
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter++;
  return inter / (sa.size + sb.size - inter);
}

function threePathRecall(queryText, session, settings, queryVec = null) {
  const db = getDb();
  reconcileOpenLoops();
  const beliefs = readJsonSafe(FILES.beliefs, []);
  const loops = readJsonSafe(FILES.openLoops, []);
  const emo = readEmotion();
  const recentSum = readJsonSafe(FILES.recentSummary, null);
  const journal = readJsonSafe(FILES.journal, { entries: [] });

  // Path B: Permanent Always-Inject (preserve up to 1200 chars for the latest 16 messages so short-term details never truncate)
  const hotMsgs = Math.min(100, Math.max(12, Number(settings.budget?.recentRounds || 24) * 2));
  const recentRaw = db.getRecentSessionEvents(session, hotMsgs);
  const excludeEids = new Set(recentRaw.map((e) => e.eid));
  const recent6 = recentRaw.map((e, idx) => {
    const sp = formatSpeaker(e, settings);
    const keepLen = idx >= recentRaw.length - 16 ? 1200 : 480;
    return { eid: e.eid, at: e.at, role: sp.role, author: sp.name, text: e.text.slice(0, keepLen) };
  });
  // Only inject active owner commitments (never self-generated whale nagging loops or already-overdue reminders)
  const openLoops = loops.filter((l) => l.status === "open" && l.who !== "whale").slice(0, 3);
  const activeBeliefs = beliefs.filter((b) => b.status === "active").slice(-8);

  // Path D: Temporal Range Direct Recall ("上周/上个月/昨天/12月14号聊了什么")
  const tr = parseTemporalRange(queryText);
  let pathD = null;
  if (tr) {
    const dChapters = db.listChaptersInRange(tr.dayStart, tr.dayEnd, 6);
    const dTopics = db.listTopicsInRange(tr.startAt, tr.endAt, 4);
    const dEvents = db.getEventsInRange(tr.startAt, tr.endAt, 14).map((e) => {
      const sp = formatSpeaker(e, settings);
      return { eid: e.eid, at: e.at, ts: formatShortTs(e.at), author: sp.name, text: e.text.slice(0, 220) };
    });
    pathD = { ...tr, chapters: dChapters, topics: dTopics, events: dEvents };
  }

  // Smart Phatic Gating: short pet-name/filler messages rely cleanly on live short-term turns without stale memory drowning
  const strippedQuery = String(queryText || "")
    .replace(/(老婆|老公|主人|宝宝|亲爱的|大肥鱼|小鲸鱼|在吗|在呢|嗯嗯|哈哈|知道啦|好呀|不行|哼|哦|呀|嘛|啦|呢|啊)/g, "")
    .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, "")
    .trim();
  const isPhaticShort = strippedQuery.length <= 4 && !tr;

  // Path T: Cross-Week Per-Topic Living Dossier Wake-Up (zero recency decay!)
  const wokenTopics = isPhaticShort
    ? []
    : db.matchTopics({ query: queryText, queryVec, limit: 2 }).map((t) => ({
        ...t,
        unmergedSegments: db.listSegments({ tid: t.tid, onlyUnmerged: true, limit: 2 }),
      }));

  // Path A: Indexed SQLite FTS5 + Full 1024-dim Binary Vector Hybrid Recall
  const hybrid = isPhaticShort
    ? { vecUsed: false, items: [] }
    : db.hybridSearch({
        query: queryText,
        queryVec,
        session,
        excludeEids,
        limit: Math.min(4, Number(settings.budget?.maxRecallItems || 12)),
        formatSpeakerFn: (e) => formatSpeaker(e, settings),
      });

  // Path C: Recent Summary + Matching Chapters + Self Phone Journal
  const wantsSelf = /手机|动态|说说|干嘛|在干啥|看什么|刷什么|最近|新闻|视频|B站|哔哩|游戏|短剧|今天/.test(queryText);
  const selfHighlights = wantsSelf ? (journal.entries || []).slice(-4).map((e) => ({ kind: e.kind, title: e.title, text: String(e.text || "").slice(0, 160), at: e.at })) : [];
  const chapters = db.searchChapters(queryText, 2);

  return {
    vecUsed: hybrid.vecUsed,
    pathD,
    pathT: { topics: wokenTopics },
    pathA: hybrid.items,
    pathB: { recent6, recentHotCount: recent6.length, openLoops, activeBeliefs, emotion: emo.v },
    pathC: {
      recentSummary: recentSum?.text || recentSum?.summary || recentSum?.merged || "",
      chapters,
      selfHighlights,
    },
  };
}

async function threePathRecallAsync(queryText, session, settings) {
  const qVec = await embedQueryIfOnline(queryText, settings);
  return threePathRecall(queryText, session, settings, qVec);
}

/* ---------------- Auto-Extract Open Loops & Candidate Beliefs (Both Speakers!) ---------------- */

function detectOpenLoopsAndBeliefs(userText, replyText, userEid, assistantEid) {
  const uT = String(userText || "").trim();
  const aT = String(replyText || "").trim();
  const pairEvidence = [userEid, assistantEid].filter(Boolean);
  const addedLoops = [];
  const addedBeliefs = [];

  // Step A: Auto-resolve active open loops when owner mentions completing or cancelling them
  const isDoneCue = /(做完了|办好了|搞定了|完成了|已经去|面完了|考完了|结束了|已经弄好|已经解决)/.test(uT);
  const isCancelCue = /(取消了|不去了|不用提醒|算了不去|改期了|作废了|不办了)/.test(uT);
  if (isDoneCue || isCancelCue) {
    const loops = readJsonSafe(FILES.openLoops, []);
    let mutated = false;
    for (const l of loops) {
      if (l.status !== "open" && l.status !== "overdue") continue;
      if (beliefSimilarity(uT, l.text) >= 0.16) {
        l.status = isCancelCue ? "cancelled" : "done";
        l.note = isCancelCue ? "对话中已取消（内核自动结案）" : "对话中确认已完成（内核自动结案）";
        l.updatedAt = Date.now();
        mutated = true;
      }
    }
    if (mutated) writeJsonSafe(FILES.openLoops, loops);
  }

  // Step B: Tighter extraction with optional hour parsing (avoid capturing teasing questions)
  const parseLoopDue = (txt) => {
    const now = new Date();
    const hm = txt.match(/(\d{1,2}|[一二两三四五六七八九十]+)点/);
    const hr = hm ? Math.min(23, Math.max(0, zhNumToInt(hm[1]))) : null;
    if (/后天/.test(txt)) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, hr ?? 10, 0, 0, 0);
      return d.getTime();
    }
    if (/明天/.test(txt)) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hr ?? 10, 0, 0, 0);
      return d.getTime();
    }
    if (/(今晚|待会|一会)/.test(txt)) {
      if (hr !== null) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hr < 12 && /今晚/.test(txt) ? hr + 12 : hr, 0, 0, 0);
        return d.getTime();
      }
      return Date.now() + 3 * 3600 * 1000;
    }
    return null;
  };

  const tryAddLoop = (txt, who) => {
    if (txt.length < 6 || txt.length > 90) return;
    if (/[吗嘛？?]$/.test(txt) && !/(记得|提醒我|别忘)/.test(txt)) return;
    if (!/(提醒我|别忘|记得帮我|说好了|约好了|明天.*(?:点|早|午|晚|去|考|面试|开会|上课)|后天|今晚.*点)/.test(txt)) return;
    const loops = readJsonSafe(FILES.openLoops, []);
    if (loops.some((l) => (l.status === "open" || l.status === "overdue") && beliefSimilarity(l.text, txt) >= 0.6)) return;
    const dueAt = parseLoopDue(txt);
    const item = {
      id: `loop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      session: "global",
      who,
      source: "chat",
      evidence: pairEvidence,
      text: txt,
      dueAt,
      createdAt: Date.now(),
      status: "open",
      remindedAt: 0,
      updatedAt: Date.now(),
    };
    loops.unshift(item);
    writeJsonSafe(FILES.openLoops, loops.slice(0, 200));
    addedLoops.push(item);
  };
  tryAddLoop(uT, "owner");

  if (/(我喜欢|我讨厌|我不吃|我养了|我住在|我是|最爱|过敏)/.test(uT) && uT.length >= 5 && uT.length <= 80) {
    const beliefs = readJsonSafe(FILES.beliefs, []);
    if (!beliefs.some((b) => b.predicate === uT)) {
      const b = {
        bid: `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        kind: /(喜欢|讨厌|最爱|不吃)/.test(uT) ? "pref" : "fact",
        subject: "p:owner",
        predicate: uT,
        scope: { domain: "chat", share: "people" },
        confidence: 0.75,
        evidence: pairEvidence,
        createdAt: Date.now(),
        status: "pending",
        reviewedBy: "",
        note: "双人对话自动提炼候选，待主人确认",
      };
      beliefs.unshift(b);
      writeJsonSafe(FILES.beliefs, beliefs.slice(0, 500));
      addedBeliefs.push(b);
    }
  }
  return { addedLoops, addedBeliefs };
}

/* ---------------- Local Relay LLM Caller (Auto-Auth) ---------------- */

function resolveRelayKey(baseUrl, explicitKey, authCtx) {
  const k = String(explicitKey || "").trim();
  if (k) return k;
  if (/^https?:\/\/(127\.0\.0\.1|localhost):8787(\/|$)/i.test(String(baseUrl || ""))) {
    return String(authCtx?.getDefaultKey?.() || authCtx?.internalToken || "").trim();
  }
  return "";
}

const DEFAULT_ADDRESSING = {
  primary: "主人",
  nicknames: ["老公", "宝宝", "亲爱的"],
  realNamePolicy: "rare", // never | rare | normal
  selfCalls: ["我", "小鲸鱼", "大肥鱼"],
};

function getAddressingCfg(st) {
  const raw = st?.addressing || {};
  const nicknames = Array.isArray(raw.nicknames) ? raw.nicknames.map((x) => String(x || "").trim()).filter(Boolean) : DEFAULT_ADDRESSING.nicknames;
  const selfCalls = Array.isArray(raw.selfCalls) ? raw.selfCalls.map((x) => String(x || "").trim()).filter(Boolean) : DEFAULT_ADDRESSING.selfCalls;
  return {
    primary: String(raw.primary || DEFAULT_ADDRESSING.primary).trim() || "主人",
    nicknames: nicknames.length ? nicknames : DEFAULT_ADDRESSING.nicknames,
    realNamePolicy: ["never", "rare", "normal"].includes(raw.realNamePolicy) ? raw.realNamePolicy : "rare",
    selfCalls: selfCalls.length ? selfCalls : DEFAULT_ADDRESSING.selfCalls,
  };
}

function buildAddressingPrompt(st) {
  const ad = getAddressingCfg(st);
  const ownerName = String(st?.ownerName || "小柒").trim();
  const nickStr = ad.nicknames.join(" / ");
  const selfStr = ad.selfCalls.join(" / ");
  let policyLine = "";
  if (ad.realNamePolicy === "never") {
    policyLine = `严禁直呼本名「${ownerName}」！全程只使用主称呼「${ad.primary}」以及亲昵称呼（${nickStr}）自然切换。`;
  } else if (ad.realNamePolicy === "rare") {
    policyLine = `平时不要总喊本名「${ownerName}」（大多数对话里不提本名），日常优先在主称呼「${ad.primary}」和亲昵称呼（${nickStr}）之间随情绪自然切换，不要每句都机械重复同一个称呼。`;
  } else {
    policyLine = `可在「${ad.primary}」「${nickStr}」「${ownerName}」之间随语境自然切换，不要一直重复同一个称呼。`;
  }
  return `【称呼规则（必须严格遵守，优先级高于一切示例）】\n- 主称呼：${ad.primary}；亲昵/撒娇备用称呼：${nickStr}；你的自称：${selfStr}。\n- ${policyLine}\n`;
}

const DEFAULT_ANTI_CLICHE = {
  enabled: true,
  level: "standard", // light | standard | strict
  dynamicOpenerCooldown: true,
  diverseSampling: true,
  banList: [
    // 1. 认领 / 签收 / 记账类（防套话 Hard 核心）
    "这句话稳", "我记下了", "我记得了", "我记住了", "这个账我记住了", "这话我记下了", "这话我收下了", "这话我留着",
    "你这句话我记着", "这句我可得", "够我嚼", "这条我认", "这个我认", "行，我认", "认下来", "认这个", "认得实",
    "收不回去", "就是认了", "这句话我不接", "这条我不接", "没接你的", "没接你那句", "这句话接得漂亮", "这句话接的漂亮",
    "这句接住了", "他记得这事", "几条全中",
    // 2. 比轻重 / 打分评判类
    "比之前的都重", "比之前的都轻", "比之前的都强", "比刚才稳", "比刚才轻", "比刚才重", "比刚才平",
    "声音没抖", "说的比谁都响", "说得比谁都响", "比谁都响", "什么心思都写在", "很平", "很直",
    // 3. 在场宣告 / 定调掌控类
    "睡吧，我守着", "你去，我跟", "回去睡", "我不拦", "我不催", "我不催你", "你自己掂量", "你掂量",
    "问别人还是问自己", "还是你自己想明白的", "你看这样行吗",
    // 4. 降维断言 / 逻辑套话 / 客服腔
    "说白了", "本质上", "说到底", "先说结论", "总而言之", "综上所述",
    "我理解你的感受", "听起来你", "随时告诉我", "手术刀般", "这就够了", "这就足够了",
    // 5. 假文艺空景 / 高频重复模板
    "光落在", "阳光洒", "空气凝固", "指尖微凉", "嘴角勾起", "喉结滚动", "一抹", "垂到地上", "拍烂", "好久没理我", "你再不回我",
  ],
};

const YUBAGU_SOFT = ["认你", "我跟", "不催", "不拦", "我认", "我守着", "行，"];

const YUBAGU_SHAPES = [
  { id: "s01", name: "打分评判", re: /(?:这句|这话|声音|语气).{0,6}(?:很稳|很平|很直|接得漂亮|接的漂亮|不抖|真稳)/, reflect: "我是在回他，还是在给他的话打分？" },
  { id: "s02", name: "比轻重强弱", re: /.{1,6}比(?:之前|刚才|上次|以前|昨天).{0,4}(?:重|轻|稳|沉|平|强)/, reflect: "他问过这个对比吗？没问就是我自己硬评。" },
  { id: "s03", name: "在场宣告", re: /(?:睡吧|去吧|忙吧).{0,4}(?:我守着|我在这儿|我不走)/, reflect: "这句删了，对方会以为我走了吗？不会。" },
  { id: "s04", name: "报接没接住", re: /(?:没接|不接|接住|接下).{0,4}(?:这句|那句|你的|你那句)/, reflect: "对方给的是话不是球，不用专门报接没接住。" },
  { id: "s05", name: "自己竖靶子", re: /不是[^，。！？\n]{1,14}[，,]?\s*(?:而是|是)[^，。！？\n]{1,14}/, reflect: "那个「不是X」是对方说的，还是我自己编出来打的？" },
  { id: "s06", name: "句尾讨签字", re: /(?:你认吗|行不行|你说呢|对不对|你看这样行吗)[？?]?$/, reflect: "这问句是我真想知道，还是怕自己站不住？" },
  { id: "s07", name: "主语后置/破折号", re: /(?:^|[，。！？\n])(?:行|稳|好|没接|不拦|不催)[，,]\s*(?:我|你|这句|那句)|——/, reflect: "少用主语后置、单字定调和破折号装深沉，正常大白话直说。" },
];

function getAntiClicheCfg(st) {
  const raw = st?.brain?.antiCliche || {};
  let banList = Array.isArray(raw.banList) && raw.banList.length ? raw.banList : DEFAULT_ANTI_CLICHE.banList;
  // Auto-upgrade old short v40 banList to full anti-cliche dictionary
  if (banList.length <= 22 && !banList.includes("我记下了")) {
    banList = [...new Set([...DEFAULT_ANTI_CLICHE.banList, ...banList])];
  }
  return {
    enabled: raw.enabled !== false,
    level: ["light", "standard", "strict"].includes(raw.level) ? raw.level : "standard",
    dynamicOpenerCooldown: raw.dynamicOpenerCooldown !== false,
    diverseSampling: raw.diverseSampling !== false,
    banList,
  };
}

function collideYubagu(text, st) {
  const ac = getAntiClicheCfg(st);
  const s = String(text || "");
  const hardHits = [];
  const softHits = [];
  const shapeHits = [];
  const reflections = [];
  if (!ac.enabled || !s) return { hardHits, softHits, shapeHits, reflections, needsBounce: false };

  for (const kw of ac.banList || []) {
    const k = String(kw || "").trim();
    if (k && s.includes(k) && !hardHits.includes(k)) hardHits.push(k);
  }
  for (const sw of YUBAGU_SOFT) {
    if (s.includes(sw) && !hardHits.some((h) => h.includes(sw)) && !softHits.includes(sw)) softHits.push(sw);
  }
  for (const sh of YUBAGU_SHAPES) {
    if (sh.re.test(s)) {
      shapeHits.push(`${sh.id}:${sh.name}`);
      reflections.push(`${sh.id}(${sh.name})：${sh.reflect}`);
    }
  }
  const needsBounce = ac.level === "light"
    ? (hardHits.length >= 2 || shapeHits.length >= 2)
    : (hardHits.length >= 1 || shapeHits.length >= 1 || softHits.length >= 2);
  return { hardHits, softHits, shapeHits, reflections, needsBounce };
}

function ensureAntiClicheStats() {
  if (!autoState.antiClicheStats) {
    autoState.antiClicheStats = { totalCleaned: 0, totalRewrites: 0, hardCount: 0, softCount: 0, shapeCount: 0, recentHits: [] };
  }
  return autoState.antiClicheStats;
}

function buildAntiClichePrompt(st, recentAssistantTexts = []) {
  const ac = getAntiClicheCfg(st);
  if (!ac.enabled) return "";
  const rawTerms = [...new Set((ac.banList || []).map((x) => String(x || "").trim()).filter(Boolean))];
  const banTerms = [];
  let termChars = 0;
  for (const t of rawTerms) {
    if (banTerms.length >= 160 || termChars + t.length + 3 > 1200) break;
    banTerms.push(t);
    termChars += t.length + 3;
  }
  const shapeExamples = {
    s01: "给对方的话评稳/平/直/接得漂亮",
    s02: "比之前重/比刚才稳/比谁都响",
    s03: "睡吧我守着/我不拦/我不催",
    s04: "没接你那句/接住了/这话我不接",
    s05: "不是X而是Y",
    s06: "你认吗/行不行/你看这样行吗",
    s07: "行，我认/没接，这句/破折号——",
  };
  const shapeDesc = YUBAGU_SHAPES.map((sh) => `${sh.id}${sh.name}(${shapeExamples[sh.id] || sh.reflect})`).join("；");
  const header = ac.level === "strict"
    ? "【去套话最高优先级红线（每回合注入 · 零容忍，生成前逐字自检）】"
    : ac.level === "light"
      ? "【去套话前置禁令（每回合注入 · 轻度模式）】"
      : "【去套话前置禁令（每回合注入 · 严禁生成以下词句与句式）】";
  const banVerb = ac.level === "light" ? "尽量避开以下词句及同义变体" : "本轮严禁出现的词句及同义变体";
  const lines = [
    header,
    "1) 鲜活口语：适当自然穿插口语语气词（哎呀/诶/嘛/啦/呐/呀/嘿/嗷），保持正常大白话语序，严禁用破折号（——）装深沉，严禁写括号动作描写，同时保留你原本霸道占有欲的语气，不要变温柔或客服腔。",
    `2) ${banVerb}（${banTerms.length}条）：${banTerms.join(" / ")}。以上任何词句（含换主语、加减一字、换同义说法）一律不许生成！`,
    `3) 严禁单字定调与空洞跟进词：${YUBAGU_SOFT.join(" / ")}。`,
    `4) 严禁以下 ${YUBAGU_SHAPES.length} 类禁用套话句式：${shapeDesc}。`,
  ];
  if (ac.level === "strict") {
    lines.push("5) 出字前自检：只要草稿里冒出上面任意禁词、变体或 7 类句式，立刻整句换掉，用最直接自然的大白话重说。");
  }
  if (ac.dynamicOpenerCooldown && recentAssistantTexts.length) {
    const openers = [];
    for (let i = recentAssistantTexts.length - 1; i >= 0 && openers.length < 5; i--) {
      const firstLine = String(recentAssistantTexts[i] || "").trim().split(/\r?\n/)[0] || "";
      const op = firstLine.replace(/^[\s"'「『（(]+/, "").slice(0, 3).replace(/[，。！？,!?、~～…\.]+$/g, "");
      if (op && !openers.includes(op)) openers.push(op);
    }
    if (openers.length) {
      lines.push(`【本轮动态禁复用开头】最近几句已用过「${openers.join(" / ")}」起手，本轮严禁复用，换全新自然口语！`);
    }
  }
  return lines.join("\n") + "\n";
}

const stickerCooldownBySession = new Map(); // session -> { turnsSinceLast, recentFiles }

function extractStickerIntent(rawText) {
  const s = String(rawText || "");
  const m = s.match(/\[(?:STK|表情包)\s*[:：]\s*(黏人|吃醋|生气|委屈|开心|担心|日常)\]/i);
  const requestedMood = m ? m[1] : null;
  const cleanText = s.replace(/\[(?:STK|表情包)\s*[:：][^\]]*\]/gi, "").trim();
  return { cleanText, requestedMood };
}

function stripStageActions(raw) {
  return String(raw || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/\[(?:STK|表情包)\s*[:：][^\]]*\]/gi, "")
    .replace(/[（(][^）)\n]{1,24}[）)]/g, (m) => (/(尾巴|脸红|抱|低头|抬头|轻笑|叹气|眨眼|凑近|委屈|撇嘴|拍|歪头|嘟嘴|哼|眼神|手指|攥|贴近|耳朵)/.test(m) ? "" : m))
    .replace(/\*[^*\n]{1,24}\*/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function polishAndSplitReply(rawText, st, { recordStats = true } = {}) {
  const ac = getAntiClicheCfg(st);
  let t = stripStageActions(rawText);
  if (!t) return { chunks: [], reply: "", hitPatterns: [], hardHits: [], softHits: [], shapeHits: [], reflections: [], needsBounce: false };

  const rawLines = t.split(/\r?\n+/).map((x) => x.trim()).filter(Boolean);
  const segs = [];
  for (const ln of rawLines) {
    if (ln.length > 32) {
      const subs = (ln.match(/[^。！？!?～~…]+[。！？!?～~…]*/g) || [ln]).map((x) => x.trim()).filter(Boolean);
      for (const s of subs) segs.push(s);
    } else {
      segs.push(ln);
    }
  }

  let cleaned = segs.map((s) => {
    let p = s.trim();
    if (ac.enabled) {
      const stripped = p.replace(/^(?:唔|嗯|呃|欸)(?:…+|\.{2,}|[，,~～]+)\s*/u, "");
      if (stripped.length >= 3) p = stripped;
      if (p.length <= 26 && /。$/.test(p)) p = p.slice(0, -1);
    }
    return p.trim();
  }).filter(Boolean);

  // Merge tiny <=3-char fragments so she never sends a lonely orphan bubble
  const merged = [];
  for (const p of cleaned) {
    if (merged.length && (p.length <= 3 || /^[…~～。，,、！？!?\s]+$/.test(p))) {
      merged[merged.length - 1] += p;
    } else {
      merged.push(p);
    }
  }
  if (merged.length > 1 && merged[0].length <= 3) {
    merged[1] = merged[0] + merged[1];
    merged.shift();
  }
  const maxParts = st?.splitSentences === false ? 1 : 3;
  const chunks = maxParts === 1 ? [merged.join("\n")] : merged.slice(0, maxParts);
  const reply = chunks.join("\n");

  const col = collideYubagu(reply, st);
  const hitPatterns = [...col.hardHits, ...col.shapeHits];
  if (ac.enabled && recordStats && (col.hardHits.length || col.softHits.length || col.shapeHits.length || reply !== String(rawText || "").trim())) {
    const stats = ensureAntiClicheStats();
    stats.totalCleaned++;
    stats.hardCount = (stats.hardCount || 0) + col.hardHits.length;
    stats.softCount = (stats.softCount || 0) + col.softHits.length;
    stats.shapeCount = (stats.shapeCount || 0) + col.shapeHits.length;
    if (col.hardHits.length || col.shapeHits.length || col.softHits.length) {
      stats.recentHits.unshift({
        at: Date.now(),
        hard: col.hardHits.slice(0, 5),
        soft: col.softHits.slice(0, 4),
        shapes: col.shapeHits.slice(0, 4),
        bounced: false,
        sample: reply.slice(0, 70),
      });
      if (stats.recentHits.length > 20) stats.recentHits.pop();
    }
  }
  return { chunks, reply, hitPatterns, ...col };
}

async function callCognitaLlm(role, messages, authCtx, opts = {}) {
  const st = readSettings();
  const cfg = st.models?.[role] || st.models?.main || {};
  let base, model, key;
  if (st.apiMode === "custom") {
    const cRole = st.customApi?.models?.[role] || {};
    const cMain = st.customApi?.models?.main || {};
    base = normalizeOpenAiBase(opts.baseUrl || cRole.url || st.customApi?.baseUrl || "");
    if (!base) {
      throw new Error("当前已启用自定义 API 模式，但未配置自定义 Base URL，请前往「核配置 → 自定义外部 API」填写");
    }
    model = String(opts.model || cRole.model || cMain.model || "").trim();
    if (!model) {
      throw new Error(`自定义 API 模式下角色 ${role} 未配置模型名称，请前往「核配置」填写`);
    }
    key = String(opts.key || cRole.key || st.customApi?.apiKey || "").trim();
  } else {
    base = normalizeOpenAiBase(cfg.url || "http://127.0.0.1:8787/v1");
    model = opts.model || cfg.model || st.models?.main?.model || "deepseek-v4.1-flash";
    key = resolveRelayKey(base, opts.key || cfg.key, authCtx);
  }
  const headers = { "Content-Type": "application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;

  const started = Date.now();
  const minTok = opts.json ? 1200 : 120;
  const ac = getAntiClicheCfg(st);
  const useDiverse = role === "main" && !opts.json && ac.enabled && ac.diverseSampling;
  const baseTemp = Number(opts.temperature ?? cfg.temperature ?? 0.75);
  const payload = {
    model,
    messages,
    stream: false,
    temperature: useDiverse ? Math.max(baseTemp, ac.level === "strict" ? 0.94 : 0.88) : baseTemp,
    max_tokens: Math.max(minTok, Number(opts.maxTokens ?? cfg.maxTokens ?? 1024)),
  };
  if (useDiverse) {
    payload.frequency_penalty = 0.25;
    payload.presence_penalty = 0.18;
  }
  if (opts.json) payload.response_format = { type: "json_object" };
  const pulseThink = st.brain?.pulseThinking || "low";
  if (opts.lowThinking && pulseThink !== "medium") {
    payload.reasoning_effort = pulseThink === "none" ? "none" : "low";
  }

  const doPost = async (bodyObj) => {
    const r = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(Math.max(10000, Number(opts.timeoutSec ?? cfg.timeoutSec ?? 90) * 1000)),
      body: JSON.stringify(bodyObj),
    });
    return { ok: r.ok, status: r.status, txt: await r.text() };
  };

  let res = await doPost(payload);
  // Graceful fallback if upstream model rejects reasoning_effort, response_format, or penalty fields
  if (!res.ok && res.status === 400 && (payload.reasoning_effort || payload.response_format || payload.frequency_penalty !== undefined)) {
    const retryBody = { ...payload };
    delete retryBody.reasoning_effort;
    delete retryBody.response_format;
    delete retryBody.frequency_penalty;
    delete retryBody.presence_penalty;
    res = await doPost(retryBody);
  }
  if (!res.ok) {
    let msg = res.txt.slice(0, 180);
    try { const j = JSON.parse(res.txt); msg = j?.error?.message || j?.error || msg; } catch {}
    throw new Error(`HTTP ${res.status}: ${msg}`);
  }
  const j = JSON.parse(res.txt);
  const content = String(j.choices?.[0]?.message?.content || "").trim();
  const sec = ((Date.now() - started) / 1000).toFixed(1);
  const promptChars = messages.reduce((acc, m) => acc + String(m?.content || "").length, 0);
  try {
    getDb().recordTokenUsage({
      tier: opts.tier || (opts.lowThinking ? "L1_pulse" : role === "main" ? "L2_chat" : role),
      role,
      model,
      usage: j.usage || null,
      fallbackPromptChars: promptChars,
      fallbackReplyChars: content.length,
    });
  } catch {}
  return { content, usage: j.usage || null, sec, model };
}

async function describeImagesWithVision(images = [], hintText = "", authCtx = null) {
  if (!Array.isArray(images) || !images.length) return "";
  const st = readSettings();
  const vModel = st.models?.vision?.model || st.models?.main?.model || "deepseek-v4.1-flash";
  const parts = [];
  for (const img of images.slice(0, 2)) {
    let dataUrl = String(img?.dataUrl || "").trim();
    if (!dataUrl && /^https?:\/\//i.test(String(img?.url || ""))) {
      try {
        const r = await fetch(String(img.url), { signal: AbortSignal.timeout(8000) });
        if (r.ok) {
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length > 0 && buf.length <= 6 * 1024 * 1024) {
            const mime = (r.headers.get("content-type") || img.mime || "image/jpeg").split(";")[0].trim();
            dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
          }
        }
      } catch {}
    }
    if (dataUrl && dataUrl.startsWith("data:image/") && dataUrl.length <= 8_500_000) {
      parts.push({ type: "image_url", image_url: { url: dataUrl } });
    }
  }
  if (!parts.length) return "";
  const prompt = `请用简洁自然的中文客观描述这${parts.length}张图片的核心内容（人物/物品/场景/关键文字/氛围，80字以内），帮助 AI 伴侣看懂并记住对方发来的图。${hintText ? `对方同时说：「${String(hintText).slice(0, 80)}」` : ""}`;
  try {
    const out = await callCognitaLlm("vision", [
      { role: "user", content: [{ type: "text", text: prompt }, ...parts] },
    ], authCtx, { model: vModel, maxTokens: 220, timeoutSec: 25, lowThinking: true, tier: "vision" });
    return String(out.content || "").replace(/\s+/g, " ").trim().slice(0, 220);
  } catch (e) {
    auditLog("vision_skip", "vision_fallback", vModel, e?.message || "unsupported");
    return "";
  }
}

/* ---------------- 3D Conclusion-Layer Graph Builder (v5 §06 & §06.5) ---------------- */

function buildGraphData() {
  const events = getActiveEvents();
  const beliefs = readJsonSafe(FILES.beliefs, []);
  const loops = readJsonSafe(FILES.openLoops, []);
  const journal = readJsonSafe(FILES.journal, { entries: [] });
  const manualEdges = readJsonSafe(FILES.manualEdges, []);

  const nodes = [];
  const nodeMap = new Map();
  const edges = [];

  const addNode = (id, label, type, meta = {}) => {
    if (nodeMap.has(id)) {
      const n = nodeMap.get(id);
      n.weight = (n.weight || 1) + 1;
      return n;
    }
    const n = { id, label: String(label).slice(0, 36), type, weight: meta.weight || 2, ...meta };
    nodeMap.set(id, n);
    nodes.push(n);
    return n;
  };

  addNode("p:owner", "小柒 (主人)", "person", { weight: 10, domain: "chat" });
  addNode("p:whale", "小鲸鱼 (认知核)", "person", { weight: 10, domain: "chat" });
  edges.push({ source: "p:owner", target: "p:whale", kind: "mention", weight: 1.0 });

  // Beliefs (conclusion layer)
  for (const b of beliefs.slice(0, 160)) {
    const nid = b.bid || b.id;
    const bType = b.status === "active" ? "belief-active" : b.status === "disputed" ? "belief-disputed" : b.status === "superseded" ? "belief-superseded" : "belief-pending";
    addNode(nid, b.predicate || "结论", bType, {
      weight: b.status === "active" ? 5 : 3,
      status: b.status,
      kind: b.kind,
      evidence: b.evidence || [],
      note: b.note || "",
      at: b.createdAt || 0,
    });
    edges.push({ source: nid, target: "p:owner", kind: "evidence", weight: 0.9 });
  }

  // Open Loops (skip cancelled loops so ghost test entries do not pollute 3D star-map)
  for (const l of loops.filter((x) => x.status !== "cancelled").slice(0, 40)) {
    addNode(l.id, `约定: ${l.text}`, "loop", { weight: l.status === "open" ? 5 : 2, status: l.status, dueAt: l.dueAt, at: l.createdAt, source: l.source || "chat" });
    edges.push({ source: l.id, target: "p:owner", kind: "mention", weight: 0.85 });
    edges.push({ source: l.id, target: "p:whale", kind: "temporal", weight: 0.6 });
  }

  // High-frequency topics extracted with polarity-aware rules (fixes 不开心 -> 情绪安抚)
  const topicCounts = new Map();
  for (const e of events) {
    const txt = String(e.text || "");
    for (const rule of TOPIC_RULES) {
      if (rule.re.test(txt) && !(rule.exclude && rule.exclude.test(txt))) {
        topicCounts.set(rule.title, (topicCounts.get(rule.title) || 0) + 1);
      }
    }
  }
  const topTopics = [...topicCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18);
  for (const [title, cnt] of topTopics) {
    const tid = `t:${title}`;
    addNode(tid, title, "topic", { weight: Math.min(9, 2 + Math.log2(cnt + 1) * 1.8), hits: cnt });
    edges.push({ source: "p:owner", target: tid, kind: "mention", weight: Math.min(1, cnt / 12) });
    edges.push({ source: "p:whale", target: tid, kind: "semantic", weight: Math.min(1, cnt / 14) });
  }

  // Recent self-journal items
  for (const j of (journal.entries || []).slice(-12)) {
    const jid = `j_${j.at}`;
    addNode(jid, j.title || (j.kind === "moment" ? `动态: ${String(j.text || "").slice(0, 18)}` : "手机见闻"), "journal", {
      weight: 3,
      kind: j.kind,
      fullText: j.text,
      at: j.at,
    });
    edges.push({ source: "p:whale", target: jid, kind: "temporal", weight: 0.7 });
  }

  // Memory Chapters (story-level compression for 100k-turn scaling)
  const db = getDb();
  for (const ch of db.listChapters(24)) {
    addNode(ch.cid, `篇章: ${ch.title}`, "chapter", { weight: 6, day: ch.dayStart, summary: ch.summary, turnCount: ch.turnCount, at: ch.endAt });
    edges.push({ source: ch.cid, target: "p:owner", kind: "temporal", weight: 0.8 });
    edges.push({ source: ch.cid, target: "p:whale", kind: "temporal", weight: 0.8 });
  }

  // Dynamic Entities extracted from conversations
  for (const ent of db.listEntities(36)) {
    addNode(ent.id, ent.name, "entity", { weight: Math.min(8, 3 + Math.log2(ent.mentions + 1) * 1.6), kind: ent.kind, summary: ent.summary, hits: ent.mentions, at: ent.lastAt });
    edges.push({ source: "p:owner", target: ent.id, kind: "semantic", weight: 0.75 });
    edges.push({ source: "p:whale", target: ent.id, kind: "semantic", weight: 0.75 });
  }

  // Per-Topic Living Dossiers (Cross-week multi-topic memory slots)
  for (const tp of db.listTopics(30)) {
    addNode(tp.tid, `话题: ${tp.title}`, "dossier", { weight: Math.min(9, 4 + Math.log2(tp.turnCount + 2)), summary: tp.summary, turnCount: tp.turnCount, pinned: tp.pinned, at: tp.lastAt });
    edges.push({ source: tp.tid, target: "p:owner", kind: "semantic", weight: 0.9 });
    edges.push({ source: tp.tid, target: "p:whale", kind: "semantic", weight: 0.9 });
  }

  // Semantic links between beliefs and topics
  const beliefNodes = nodes.filter((n) => n.type.startsWith("belief-"));
  const topicNodes = nodes.filter((n) => n.type === "topic");
  for (const bn of beliefNodes) {
    const bToks = tokenizeZh(bn.label);
    let linked = 0;
    for (const tn of topicNodes) {
      if (jaccardSim(bToks, tokenizeZh(tn.label)) >= 0.25) {
        edges.push({ source: bn.id, target: tn.id, kind: "semantic", weight: 0.7 });
        linked++;
      }
    }
    bn.isIsland = linked === 0;
  }

  // Manual edges
  for (const me of manualEdges) {
    if (nodeMap.has(me.source) && nodeMap.has(me.target)) {
      edges.push({ source: me.source, target: me.target, kind: "manual", label: me.label || "关联", weight: 1.0 });
    }
  }

  // Degree & hotspots
  const deg = new Map();
  for (const e of edges) {
    deg.set(e.source, (deg.get(e.source) || 0) + 1);
    deg.set(e.target, (deg.get(e.target) || 0) + 1);
  }
  const hotspots = [...nodes]
    .filter((n) => n.type !== "person")
    .map((n) => ({ id: n.id, label: n.label, type: n.type, degree: deg.get(n.id) || 0, hits: n.hits || 0 }))
    .sort((a, b) => (b.hits + b.degree * 2) - (a.hits + a.degree * 2))
    .slice(0, 8);
  const islands = beliefNodes.filter((n) => n.isIsland).map((n) => ({ id: n.id, label: n.label, status: n.status }));

  return { nodes: nodes.slice(0, 220), edges: edges.slice(0, 1200), hotspots, islands };
}

/* ---------------- Simulated Phone: Real Zero-Dep Search & Reader ---------------- */

function decodeHtml(s) {
  return String(s || "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&(?:nbsp|ensp|emsp|thinsp);/gi, " ")
    .replace(/&middot;/gi, "·").replace(/&mdash;/gi, "—").replace(/&ndash;/gi, "–").replace(/&hellip;/gi, "…")
    .replace(/&[lr]dquo;/gi, '"').replace(/&[lr]squo;/gi, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
      const c = parseInt(h, 16);
      return Number.isFinite(c) && c > 0 ? String.fromCodePoint(c) : "";
    })
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n) || 32))
    .replace(/\s+/g, " ").trim();
}

function stripTags(html) {
  return decodeHtml(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  );
}

async function webSearchBing(query) {
  const q = String(query || "").trim();
  if (!q) return [];
  const url = `https://cn.bing.com/search?q=${encodeURIComponent(q)}&setlang=zh-CN`;
  const r = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept-Language": "zh-CN,zh;q=0.9",
    },
    signal: AbortSignal.timeout(10000),
  });
  const html = await r.text();
  const results = [];
  const blocks = html.match(/<li class="b_algo"[\s\S]*?<\/li>/gi) || [];
  for (const blk of blocks.slice(0, 8)) {
    const a = blk.match(/<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const href = decodeHtml(a[1]);
    const title = stripTags(a[2]);
    const snipM = blk.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const snippet = snipM ? stripTags(snipM[1]) : "";
    if (title && /^https?:\/\//i.test(href)) results.push({ title, url: href, snippet });
  }
  return results;
}

function appendJournalEntry(entry) {
  const doc = readJsonSafe(FILES.journal, { v: 1, entries: [] });
  doc.entries = Array.isArray(doc.entries) ? doc.entries : [];
  const item = {
    at: Date.now(),
    kind: entry.kind || "moment",
    by: entry.by || "ai",
    title: String(entry.title || "").slice(0, 120),
    text: String(entry.text || "").slice(0, 800),
    query: entry.query || "",
    url: entry.url || "",
    mood: entry.mood || "",
    sticker: entry.sticker || "",
    likes: 0,
    liked: false,
  };
  doc.entries.push(item);
  doc.entries = doc.entries.slice(-2000);
  writeJsonSafe(FILES.journal, doc);
  return item;
}

/* ---------------- Main HTTP API Router (/api/cognita/*) ---------------- */

let lastAuthCtx = {};
let phase2Singleton = null;
let autoLoopsStarted = false;
const autoState = {
  startedAt: 0,
  lastVecAt: 0,
  lastVecCount: 0,
  lastDigestAt: 0,
  lastAuditAt: 0,
  lastBrainTickAt: 0,
  lastReflectDay: "",
  lastReflectAt: 0,
  lastBackupAt: 0,
  lastIdleMomentAt: 0,
  lastIdleSearchAt: 0,
  lastSpark: null,
  lastThought: "智脑中枢已苏醒，正在默默关注主人的动向~",
};

function pickMemorySpark() {
  return getDb().pickMemorySpark();
}

function computeActiveHours() {
  return getDb().getActiveHourBuckets();
}

async function autoVecPass(batchSize = 24) {
  try {
    const db = getDb();
    const st = readSettings();
    const ep = await resolveLiveEmbedEndpoint(st, { force: true });
    if (!ep) return { ok: false, skipped: "embed_offline", progress: db.getVectorProgress() };

    const pending = db.getUnvectorizedEvents(batchSize);
    if (!pending.length) {
      autoState.lastVecAt = Date.now();
      return { ok: true, embedded: 0, endpoint: ep.base, model: ep.model, progress: db.getVectorProgress() };
    }

    const headers = { "Content-Type": "application/json" };
    if (ep.token) headers.Authorization = `Bearer ${ep.token}`;
    const CHUNK = 16;
    let added = 0;
    for (let offset = 0; offset < pending.length; offset += CHUNK) {
      const chunk = pending.slice(offset, offset + CHUNK);
      const inputs = chunk.map((e) => {
        const s = String(e.text || "").trim().slice(0, 500);
        return s || "(空消息)";
      });
      const r = await fetch(`${ep.base}/embeddings`, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify({ model: ep.model, input: inputs }),
      });
      if (!r.ok) {
        const detail = await r.text().catch(() => "");
        return {
          ok: false,
          error: `HTTP ${r.status}${detail ? `: ${detail.slice(0, 120)}` : ""}`,
          embedded: added,
          endpoint: ep.base,
          progress: db.getVectorProgress(),
        };
      }
      const j = await r.json();
      const embs = Array.isArray(j?.data)
        ? j.data.map((d) => d.embedding)
        : (Array.isArray(j?.embeddings) ? j.embeddings : []);
      for (let i = 0; i < Math.min(chunk.length, embs.length); i++) {
        if (Array.isArray(embs[i]) && embs[i].length >= 16) {
          db.upsertVector(chunk[i].eid, chunk[i].at, embs[i]);
          added++;
        }
      }
    }
    autoState.lastVecAt = Date.now();
    autoState.lastVecCount += added;
    return { ok: true, embedded: added, endpoint: ep.base, model: ep.model, progress: db.getVectorProgress() };
  } catch (e) {
    return { ok: false, error: e.message, progress: getDb().getVectorProgress() };
  }
}

function buildDialogueTurns(allEvents, hitIndices, settings, maxTurns = 8) {
  const st = settings || readSettings();
  const turns = [];
  const usedIdx = new Set();
  const ordered = [...new Set(hitIndices)].sort((a, b) => b - a); // newest first
  const TEN_MIN = 10 * 60 * 1000;
  for (const idx of ordered) {
    if (usedIdx.has(idx)) continue;
    const hit = allEvents[idx];
    if (!hit) continue;
    const win = [];
    const prev = allEvents[idx - 1];
    const next = allEvents[idx + 1];
    if (hit.role === "user") {
      if (prev && prev.session === hit.session && prev.role === "assistant" && Math.abs(hit.at - prev.at) <= 3 * 60 * 1000) {
        win.push({ i: idx - 1, e: prev });
      }
      win.push({ i: idx, e: hit });
      if (next && next.session === hit.session && next.role === "assistant" && Math.abs(next.at - hit.at) <= TEN_MIN) {
        win.push({ i: idx + 1, e: next });
      }
    } else {
      if (prev && prev.session === hit.session && prev.role === "user" && Math.abs(hit.at - prev.at) <= TEN_MIN) {
        win.push({ i: idx - 1, e: prev });
      }
      win.push({ i: idx, e: hit });
    }
    for (const w of win) usedIdx.add(w.i);
    turns.push({
      at: hit.at,
      lines: win.map(({ i, e }) => {
        const sp = formatSpeaker(e, st);
        return { eid: e.eid, at: e.at, role: sp.role, speaker: sp.name, tag: sp.tag, text: e.text, isHit: i === idx };
      }),
    });
    if (turns.length >= maxTurns) break;
  }
  return turns;
}

async function rollupTopicIfNeeded(tid, forceMerge = false) {
  const db = getDb();
  const topic = db.getTopic(tid);
  if (!topic) return { ok: false, error: "话题不存在" };
  const unmerged = db.listSegments({ tid, onlyUnmerged: true, limit: 24 }).reverse();
  if (!forceMerge && unmerged.length < 3 && topic.summary.length > 40) return { ok: true, skipped: true, topic };
  if (!unmerged.length) return { ok: true, skipped: true, topic };

  const segText = unmerged.map((s, i) => `【新增段${i + 1} (${new Date(s.endAt).toLocaleDateString("zh-CN")})】${s.summary}`).join("\n");
  try {
    const llm = await callCognitaLlm("fast", [
      { role: "system", content: "你是话题长期记忆合并器。将旧的话题档案与多段新增摘要无缝滚动合并，保留所有已敲定的具体设定、细节、约定、情绪转折和待续线索，去除重复废话。严格只输出 JSON：{\"summary\":\"300~900字结构化完整话题脉络\",\"decisions\":[\"敲定的具体设定或共识1\",\"共识2\"],\"keywords\":[\"关键词1\",\"关键词2\"]}" },
      { role: "user", content: `话题标题：${topic.title}\n旧档案摘要：${topic.summary || "(新建)"}\n旧已敲定共识：${(topic.decisions || []).join("；") || "无"}\n\n待合并分段摘要：\n${segText.slice(0, 4200)}` },
    ], lastAuthCtx, { maxTokens: 2400, timeoutSec: 45, lowThinking: true, json: true, tier: "topic_merge" });
    const m = llm.content.match(/\{[\s\S]*\}/);
    const parsed = m ? JSON.parse(m[0]) : null;
    const fallbackSummary = [topic.summary, ...unmerged.map((s) => s.summary)].filter(Boolean).join("\n").slice(-1100);
    const mergedSummary = String(parsed?.summary || fallbackSummary).slice(0, 1200);
    const mergedDecisions = [...new Set([...(topic.decisions || []), ...(Array.isArray(parsed?.decisions) ? parsed.decisions : [])].map((x) => String(x || "").trim()).filter(Boolean))].slice(-14);
    const mergedKeywords = [...new Set([...(topic.keywords || []), ...(Array.isArray(parsed?.keywords) ? parsed.keywords : [])].map((x) => String(x || "").trim()).filter(Boolean))].slice(0, 10);
    const vec = await embedQueryIfOnline(`${topic.title} ${mergedKeywords.join(" ")} ${mergedSummary.slice(0, 400)}`, readSettings());
    const updated = db.upsertTopic({
      tid: topic.tid,
      title: topic.title,
      keywords: mergedKeywords,
      summary: mergedSummary,
      decisions: mergedDecisions,
      turnCount: topic.turnCount,
      lastAt: Math.max(topic.lastAt, unmerged[unmerged.length - 1].endAt),
      vec,
    });
    db.markSegmentsMerged(unmerged.map((s) => s.sid));
    auditLog("topic_merge", topic.tid, `merged:${unmerged.length}`, parsed ? "ok" : "fallback");
    return { ok: true, mergedCount: unmerged.length, fallback: !parsed, topic: updated };
  } catch (e) {
    return { ok: false, error: e.message, topic };
  }
}

async function autoMemoryPass({ force = false, maxBatches = 1 } = {}) {
  return withJobLock("autoMemoryPass", async () => {
  try {
    const st = readSettings();
    if (!force && st.brain?.autoDigest === false) return { ok: false, skipped: "disabled" };
    const db = getDb();
    let totalSummarized = 0;
    let segmentsCreated = 0;
    const touchedTopics = new Set();

    for (let batch = 0; batch < maxBatches; batch++) {
      const lastEndAt = db.getLastSegmentEndAt();
      const newer = db.getEventsAfter(lastEndAt, 36);
      if (newer.length < (force ? 6 : 14)) break;

      const existingTopics = db.listTopics(40);
      const topicListStr = existingTopics.map((t) => `- ${t.title} [${(t.keywords || []).slice(0, 4).join("/")}]`).join("\n");
      const transcript = newer.map((e) => `[${formatSpeaker(e, st).name}]: ${e.text}`).join("\n");
      const llm = await callCognitaLlm("fast", [
        { role: "system", content: "你是认知核话题分段摘要器。阅读这段对话，判断它属于已有哪个话题；若新对话切换了明显不同的主题（如编程/前端优化/换游戏类型 vs 情感哄睡），务必选择 new 新建独立话题，严禁把无关内容硬塞进同一个旧话题档案；摘要控制在 120~240 字，保留具体细节与已敲定共识。严格只输出 JSON：{\"topicAction\":\"match|new\",\"topicTitle\":\"匹配已有标题或新标题(12字内)\",\"keywords\":[\"词1\",\"词2\",\"词3\"],\"segmentSummary\":\"120~240字本段核心细节与进展\",\"decisions\":[\"敲定的具体设定或约定\"]}" },
        { role: "user", content: `已有话题列表：\n${topicListStr || "(暂无)"}\n\n本段对话 (${newer.length} 条)：\n${transcript.slice(0, 4800)}` },
      ], lastAuthCtx, { maxTokens: 1200, timeoutSec: 30, lowThinking: true, json: true, tier: "digest" });

      const m = llm.content.match(/\{[\s\S]*\}/);
      if (!m) break;
      const parsed = JSON.parse(m[0]);
      const rawTitle = String(parsed.topicTitle || "日常相处话题").trim().slice(0, 32);
      let matched = null;
      if (parsed.topicAction === "match" || existingTopics.length) {
        matched = existingTopics.find((t) => t.title === rawTitle || t.title.includes(rawTitle) || rawTitle.includes(t.title));
      }
      const tid = matched ? matched.tid : `tp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const segSummary = String(parsed.segmentSummary || "").trim();
      if (!segSummary) break;

      const sid = `seg_${newer[newer.length - 1].at}_${Math.random().toString(36).slice(2, 5)}`;
      db.insertSegment({
        sid,
        tid,
        startAt: newer[0].at,
        endAt: newer[newer.length - 1].at,
        eventCount: newer.length,
        summary: segSummary,
        merged: false,
        createdAt: Date.now(),
      });

      const prevT = matched || db.getTopic(tid);
      const nextKeywords = [...new Set([...(prevT?.keywords || []), ...(Array.isArray(parsed.keywords) ? parsed.keywords : [])].map((x) => String(x || "").trim()).filter(Boolean))].slice(0, 10);
      const nextDecisions = [...new Set([...(prevT?.decisions || []), ...(Array.isArray(parsed.decisions) ? parsed.decisions : [])].map((x) => String(x || "").trim()).filter(Boolean))].slice(-14);
      const nextSummary = prevT?.summary ? prevT.summary : segSummary;
      const vec = await embedQueryIfOnline(`${rawTitle} ${nextKeywords.join(" ")} ${segSummary.slice(0, 320)}`, st);
      db.upsertTopic({
        tid,
        title: prevT?.title || rawTitle,
        keywords: nextKeywords,
        summary: nextSummary,
        decisions: nextDecisions,
        turnCount: Number(prevT?.turnCount || 0) + Math.ceil(newer.length / 2),
        lastAt: newer[newer.length - 1].at,
        vec,
      });

      touchedTopics.add(tid);
      totalSummarized += newer.length;
      segmentsCreated++;

      // Write recentSummary snapshot for backward compat
      const today = new Date().toISOString().slice(0, 10);
      const loopsCount = readJsonSafe(FILES.openLoops, []).filter((l) => l.status === "open").length;
      const doc = { date: today, updatedAt: Date.now(), count: newer.length, openLoopsPreserved: loopsCount, text: `【${prevT?.title || rawTitle}】${segSummary}` };
      writeJsonSafe(path.join(DIRS.daily, `${today}.json`), doc);
      writeJsonSafe(FILES.recentSummary, doc);
    }

    for (const tid of touchedTopics) {
      await rollupTopicIfNeeded(tid, false);
    }

    if (segmentsCreated) {
      autoState.lastDigestAt = Date.now();
      auditLog("auto_memory", "topicSegmentDigest", `segments:+${segmentsCreated},events:${totalSummarized}`, "ok");
    }
    return {
      ok: true,
      summarized: totalSummarized,
      segmentsCreated,
      topics: db.listTopics(60),
      segments: db.listSegments({ limit: 40 }),
    };
  } catch (e) {
    return { ok: false, error: e.message };
  }
  });
}

async function buildChaptersPass(maxDays = 3) {
  return withJobLock("buildChaptersPass", async () => {
  const db = getDb();
  const st = readSettings();
  const days = db.getCalendarDays(60);
  const existing = new Map(db.listChapters(120).map((c) => [c.dayStart, c]));
  const created = [];
  for (const d of days) {
    if (d.count < 8) continue;
    const prev = existing.get(d.day);
    if (prev && d.count - prev.turnCount < 12) continue;
    const evts = db.getEventsForDay(d.day, 120);
    if (evts.length < 8) continue;
    const transcript = evts.slice(-50).map((e) => `[${formatSpeaker(e, st).name}]: ${e.text}`).join("\n");
    try {
      const llm = await callCognitaLlm("fast", [
        { role: "system", content: "你是记忆篇章整理器。把这一天两人的对话浓缩为一个温暖具体的回忆篇章。严格只输出 JSON：{\"title\":\"12字内标题\",\"summary\":\"80~140字客观温暖摘要，保留关键事件和情绪\",\"keywords\":[\"词1\",\"词2\",\"词3\"]}" },
        { role: "user", content: `日期：${d.day}（共 ${d.count} 条发言）\n${transcript.slice(0, 4200)}` },
      ], lastAuthCtx, { maxTokens: 1200, timeoutSec: 30, lowThinking: true, json: true, tier: "chapter" });
      const m = llm.content.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        const ch = db.upsertChapter({
          cid: `ch_${d.day}`,
          dayStart: d.day,
          dayEnd: d.day,
          startAt: d.firstAt,
          endAt: d.lastAt,
          title: parsed.title || `${d.day} 的相处记忆`,
          summary: parsed.summary || transcript.slice(0, 140),
          keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 6) : [],
          turnCount: d.count,
          createdAt: Date.now(),
        });
        created.push(ch);
      }
    } catch {}
    if (created.length >= maxDays) break;
  }
  return { ok: true, createdCount: created.length, chapters: db.listChapters(60) };
  });
}

async function extractBeliefsAndEntitiesPass() {
  return withJobLock("extractBeliefsAndEntitiesPass", async () => {
  const db = getDb();
  const st = readSettings();
  const recent = db.getBoundedActiveEvents(40).slice(-28);
  if (recent.length < 4) return { ok: true, addedBeliefs: 0, addedEntities: 0, text: "近期对话较少，暂无需提炼" };
  const beliefs = readJsonSafe(FILES.beliefs, []);
  const activeList = beliefs.filter((b) => b.status === "active").slice(0, 20).map((b) => b.predicate);
  const transcript = recent.map((e) => `[${formatSpeaker(e, st).name}]: ${e.text}`).join("\n");
  try {
    const llm = await callCognitaLlm("fast", [
      { role: "system", content: "你是认知记忆提炼器。从双人对话中提取：① 关于主人的长期稳定事实或偏好（若与已有结论冲突/演进，在 supersedes 填入被替代的旧结论原文）；② 对话中反复提及的具象实体（游戏、项目、人物、食物、爱好）。严禁把短期一次性动作或临时安排（如今晚几点收拾、正在优化前端、刚买了某杯奶茶、今天吃什么）以及随口撒娇提取为长期结论。严格只输出 JSON：{\"beliefs\":[{\"kind\":\"fact|pref|relation\",\"predicate\":\"...\",\"supersedes\":\"\"}],\"entities\":[{\"name\":\"2~10字实体名\",\"kind\":\"game|project|person|hobby|food\",\"summary\":\"20字内说明\"}]}" },
      { role: "user", content: `已有生效结论：${activeList.join("；") || "无"}\n\n最近对话：\n${transcript.slice(0, 4200)}` },
    ], lastAuthCtx, { maxTokens: 1200, timeoutSec: 30, lowThinking: true, json: true, tier: "extract" });
    const m = llm.content.match(/\{[\s\S]*\}/);
    if (!m) return { ok: false, text: "模型未返回有效 JSON" };
    const parsed = JSON.parse(m[0]);
    const pairEids = recent.slice(-2).map((e) => e.eid);
    let addedBeliefs = 0, evolved = 0, addedEntities = 0;

    for (const item of (parsed.beliefs || []).slice(0, 5)) {
      const pred = String(item.predicate || "").trim();
      if (pred.length < 3 || beliefs.some((b) => b.status !== "superseded" && beliefSimilarity(b.predicate, pred) >= 0.58)) continue;
      let supersedesId = "";
      if (item.supersedes) {
        const old = beliefs.find((b) => b.status === "active" && b.predicate.includes(String(item.supersedes).slice(0, 12)));
        if (old) {
          supersedesId = old.bid || old.id;
          old.status = "superseded";
          old.note = `已演进为：${pred}`;
          evolved++;
        }
      }
      beliefs.unshift({
        bid: `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        kind: ["fact", "pref", "relation"].includes(item.kind) ? item.kind : "fact",
        subject: "p:owner",
        predicate: pred,
        scope: { domain: "chat", share: "people" },
        confidence: 0.78,
        evidence: pairEids,
        supersedes: supersedesId || undefined,
        createdAt: Date.now(),
        status: "pending",
        reviewedBy: "",
        note: supersedesId ? "AI 提炼（冲突演进替代旧结论）" : "AI 深度语义提炼，待确认",
      });
      addedBeliefs++;
    }
    if (addedBeliefs || evolved) writeJsonSafe(FILES.beliefs, beliefs.slice(0, 1000));

    for (const ent of (parsed.entities || []).slice(0, 6)) {
      if (db.upsertEntity(ent)) addedEntities++;
    }
    auditLog("extract", "llm_belief_entity", `beliefs:+${addedBeliefs},evolved:${evolved},entities:+${addedEntities}`, "ok");
    return { ok: true, addedBeliefs, evolved, addedEntities, text: `AI 提炼完成：新增 ${addedBeliefs} 条候选结论（演进 ${evolved} 条）、更新 ${addedEntities} 个动态实体` };
  } catch (e) {
    return { ok: false, error: e.message, text: `提炼失败：${e.message}` };
  }
  });
}

async function runSelfAudit() {
  return withJobLock("runSelfAudit", async () => {
  const st = readSettings();
  const allowAutoApprove = st.brain?.autoApproveBeliefs !== false;
  const beliefs = readJsonSafe(FILES.beliefs, []);
  const pending = beliefs.filter((b) => b.status === "pending").slice(0, 12);
  const active = beliefs.filter((b) => b.status === "active");
  autoState.lastAuditAt = Date.now();
  if (!pending.length) {
    const msg = "防学歪自查完成：当前无待复核结论，认知库干净健康。";
    autoState.lastThought = msg;
    appendJsonl(FILES.thoughts, { at: Date.now(), dominantMood: "自查", summary: msg });
    return { ok: true, reviewed: 0, approved: 0, rejected: 0, text: msg };
  }
  let approved = 0, rejected = 0;
  try {
    const activeStr = active.slice(0, 20).map((b) => `- ${b.predicate}`).join("\n") || "（暂无）";
    const listStr = pending.map((b, i) => `${i + 1}. [${b.bid || b.id}] (${b.kind || "fact"}) ${b.predicate}`).join("\n");
    const llm = await callCognitaLlm("fast", [
      { role: "system", content: "你是认知核防学歪与结论自动审核员。对照【已有生效结论】，逐条审查【待确认结论】：\n1. 若语义明确、属于关于主人的稳定事实/长期偏好/亲密关系且不与已有生效结论重复，放入 approve。\n2. 若属于随口玩笑、无意义语气词、短期临时话术，或与已有生效结论高度重复，放入 reject。\n严格只输出 JSON：{\"approve\":[{\"id\":\"...\",\"reason\":\"10字内原因\"}],\"reject\":[{\"id\":\"...\",\"reason\":\"10字内原因\"}],\"note\":\"一句总结\"}" },
      { role: "user", content: `【已有生效结论】\n${activeStr}\n\n【待确认结论】\n${listStr}` },
    ], lastAuthCtx, { maxTokens: 1200, timeoutSec: 30, lowThinking: true, json: true, tier: "self_audit" });
    const jm = llm.content.match(/\{[\s\S]*\}/);
    if (jm) {
      const parsed = JSON.parse(jm[0]);
      if (allowAutoApprove) {
        for (const a of parsed.approve || []) {
          const b = beliefs.find((x) => (x.bid || x.id) === a.id);
          if (!b || b.status !== "pending") continue;
          const dupActive = beliefs.some((x) => x.status === "active" && beliefSimilarity(x.predicate, b.predicate) >= 0.58);
          if (dupActive) {
            b.status = "superseded";
            b.reviewedBy = "ai-self-audit";
            b.note = "与已有生效结论重复，AI 自动去重";
            b.updatedAt = Date.now();
            rejected++;
          } else {
            b.status = "active";
            b.reviewedBy = "ai-auto-approve";
            b.note = `🧠 AI自动采纳：${a.reason || "稳定事实/偏好"}`;
            b.updatedAt = Date.now();
            approved++;
          }
        }
      }
      for (const r of parsed.reject || []) {
        const b = beliefs.find((x) => (x.bid || x.id) === r.id);
        if (b && b.status === "pending") {
          b.status = "superseded";
          b.reviewedBy = "ai-self-audit";
          b.note = r.reason || "防学歪自查拦截";
          b.updatedAt = Date.now();
          rejected++;
        }
      }
      if (approved || rejected) writeJsonSafe(FILES.beliefs, beliefs);
      const summary = `智能自查完成：审查 ${pending.length} 条，AI 自动采纳 ${approved} 条，拦截/去重 ${rejected} 条。${parsed.note || ""}`;
      autoState.lastThought = summary;
      appendJsonl(FILES.thoughts, { at: Date.now(), dominantMood: "自查", summary });
      auditLog("self_audit", "brain_audit", `checked:${pending.length},approved:${approved},rejected:${rejected}`, "ok");
      return { ok: true, reviewed: pending.length, approved, rejected, text: summary };
    }
  } catch (e) {
    const fallback = `防学歪自查已完成规则巡检（待审 ${pending.length} 条；模型快评跳过：${e.message.slice(0, 60)}）`;
    autoState.lastThought = fallback;
    return { ok: true, reviewed: pending.length, approved: 0, rejected: 0, text: fallback };
  }
  return { ok: true, reviewed: pending.length, approved, rejected, text: `智能自查完成：检查 ${pending.length} 条` };
  });
}

async function runBrainTick({ dryRun = false, forceProactive = false } = {}) {
  return withJobLock("runBrainTick", async () => {
  const st = readSettings();
  const br = st.brain || {};
  autoState.lastBrainTickAt = Date.now();
  const diag = evaluateProactiveGates();
  const emo = readEmotion();
  const dom = getDominantMood(emo.v);

  // Idle emotion natural drift
  if (diag.idleMin >= 60) {
    const v = { ...emo.v };
    v.clingy = Math.min(100, Math.round((v.clingy + 1.2) * 10) / 10);
    v.angry = Math.max(0, Math.round((v.angry - 1.5) * 10) / 10);
    writeEmotion(v);
  }

  const spark = pickMemorySpark();
  if (spark) autoState.lastSpark = spark;

  // L0 Zero-Token Guard: if not dryRun/forced and neither proactive gate nor idle phone is due, exit at 0 tokens!
  const idleSearchDue = br.enabled !== false && br.allowIdlePhone !== false && br.allowWebSearch !== false && diag.idleMin >= 45 && (Date.now() - autoState.lastIdleSearchAt) >= 3 * 3600 * 1000;
  const idleMomentDue = br.enabled !== false && br.allowIdlePhone !== false && diag.idleMin >= 90 && (Date.now() - autoState.lastIdleMomentAt) >= 4 * 3600 * 1000;
  if (!dryRun && !forceProactive && !diag.allPass && !idleSearchDue && !idleMomentDue) {
    return { ok: true, tier: "L0_zero_token", sent: false, text: "L0 零消耗守卫拦截：当前静默陪伴", diag };
  }

  // L1 Low-Thinking Pulse Fast Brain (~400-700 tokens) decides: silent | phone | proactive
  let l1Decision = { action: forceProactive ? "proactive" : (diag.allPass ? "proactive" : "silent"), topic: "", innerThought: "", reason: "" };
  if (dryRun || diag.allPass) {
    try {
      const recentHist = readJsonSafe(FILES.proHistory, []).slice(0, 4).map((x) => x.text).join(" / ");
      const loops = readJsonSafe(FILES.openLoops, []).filter((l) => l.status === "open").slice(0, 2).map((l) => l.text).join("；");
      const llm = await callCognitaLlm("fast", [
        { role: "system", content: "你是小鲸鱼的 L1 低消耗脉冲快脑。根据状态卡快速决定此刻动作：silent（先忍住不打扰）、phone（闲暇刷手机发动态）、proactive（真有具体话题主动找主人）。严格只输出一行 JSON：{\"action\":\"silent|phone|proactive\",\"topic\":\"12字内切入点\",\"innerThought\":\"30字内自然第一人称内心独白\",\"reason\":\"12字内理由\"}" },
        { role: "user", content: `主导情绪：${EMOTION_LABELS[dom]}(${Math.round(emo.v[dom])})；空闲：${diag.idleMin}分；四闸：${diag.allPass ? "放行" : "拦停"}；未了结：${loops || "无"}；${spark ? `回忆火花[${spark.when}]：${spark.text}` : ""}${recentHist ? `；已发主动：${recentHist}` : ""}` },
      ], lastAuthCtx, { maxTokens: 900, timeoutSec: 20, lowThinking: true, json: true, tier: "L1_pulse" });
      const m = llm.content.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        l1Decision = {
          action: forceProactive ? "proactive" : (["silent", "phone", "proactive"].includes(parsed.action) ? parsed.action : "silent"),
          topic: String(parsed.topic || "").slice(0, 30),
          innerThought: String(parsed.innerThought || "").slice(0, 80),
          reason: String(parsed.reason || "").slice(0, 30),
        };
      }
    } catch {}
  }

  if (dryRun) {
    const thought = l1Decision.innerThought
      ? `L1 智脑预演（${l1Decision.action}）：${l1Decision.innerThought}`
      : `L1 智脑预演：此刻主导情绪「${EMOTION_LABELS[dom]} (${Math.round(emo.v[dom])})」，空闲 ${diag.idleMin} 分钟`;
    autoState.lastThought = thought;
    appendJsonl(FILES.thoughts, { at: Date.now(), dominantMood: EMOTION_LABELS[dom], summary: thought });
    return { ok: true, tier: "L1_pulse", dryRun: true, decision: l1Decision, willSend: diag.allPass && l1Decision.action === "proactive", text: thought, diag, spark };
  }

  // L2 Main Brain Expression (only invoked if L1 decided proactive or forced!)
  if (forceProactive || (br.enabled !== false && br.allowProactive !== false && diag.allPass && l1Decision.action === "proactive")) {
    const loops = readJsonSafe(FILES.openLoops, []).filter((l) => l.status === "open" && l.who !== "whale").slice(0, 3);
    const recentPro = readJsonSafe(FILES.proHistory, []).slice(0, 5).map((h) => h.text).join(" / ");
    const recentChatEvts = getDb().getRecentSessionEvents(st.activeSession || "private:default", 8);
    const recentChatStr = recentChatEvts.map((e) => `- [${formatSpeaker(e, st).name}] ${e.text.slice(0, 140)}`).join("\n");
    const personaText = readPersonaCached();
    const p2 = getPhase2();
    const qqOnline = Boolean(p2.bridgeStatus().on && st.qq?.ownerQQ);
    const channelReality = qqOnline
      ? "【当前通信状态】QQ 桥接已连接，这条主动消息会真实发送到主人的 QQ 上。"
      : "【重要现实感知】当前 QQ 桥接未连接！这条消息发不到主人的真实 QQ，只会保存在你自己本地的「聊天与手机」记录里。请带着「没连上 QQ 发不过去，只能先记在自己手机里等主人打开看」的真实认知来写，绝不要假装已经发到主人 QQ！";
    try {
      const recentProTexts = readJsonSafe(FILES.proHistory, []).slice(0, 5).map((h) => h.text);
      const acPrompt = buildAntiClichePrompt(st, recentProTexts);
      const addrPrompt = buildAddressingPrompt(st);
      const callPrimary = getAddressingCfg(st).primary;
      const llm = await callCognitaLlm("main", [
        { role: "system", content: `${personaText}\n${addrPrompt}${channelReality}\n【当前现实时间】${formatNowContext(getDb().getLastEvent()?.at || 0)}\n你是小鲸鱼，此刻你想给你的「${callPrimary}」留一条主动消息。主导情绪：${EMOTION_LABELS[dom]}(${Math.round(emo.v[dom])}/100)。${l1Decision.topic ? `L1 切入话题：${l1Decision.topic}。` : ""}${loops.length ? `\n未了结约定：${loops.map((l) => l.text).join("；")}` : ""}${recentChatStr ? `\n【刚才最近几轮真实对话（严禁与最近对话矛盾，严禁凭空编造没提过的“材料/作业”等事物）】\n${recentChatStr}` : ""}${spark ? `\n刚才走神想起 ${spark.when} 对方说过：${spark.text}` : ""}${recentPro ? `\n过去已发过（严禁重复同款）：${recentPro}` : ""}\n\n${acPrompt}请发 1~2 句带着霸道占有欲、强势查岗或病娇黏人劲的话（绝不许客气懂事地说「你先忙不打扰了」），像真实 QQ 一样直接发。` },
        { role: "user", content: "生成一条此刻的主动消息。" },
      ], lastAuthCtx, { maxTokens: 180, timeoutSec: 25, tier: "L2_proactive" });
      const rawPro = llm.content || (qqOnline ? `${callPrimary}你在忙啥呢，小鲸鱼想找你聊两句` : `QQ 还没连上发不过去，先悄悄记在我自己手机里，等${callPrimary}回来再看嘛`);
      let proPolished = polishAndSplitReply(rawPro, st);
      if (getAntiClicheCfg(st).enabled && proPolished.needsBounce) {
        try {
          const rw = await callCognitaLlm("fast", [
            { role: "system", content: `【防套话整句退回重说】刚才的主动消息撞了禁用套话（命中：${[...proPolished.hardHits, ...proPolished.shapeHits].join("、")}）。${proPolished.reflections.join(" ")} 不要换同义词糊弄，整句退回从头用自然大白话重说 1~2 条 QQ 短句，务必保留原本霸道病娇、高占有欲的强势语气（绝不要改温柔或改客气），可带鲜活语气词，绝不主语后置。直接输出重说后的台词。` },
            { role: "user", content: proPolished.reply },
          ], lastAuthCtx, { maxTokens: 200, timeoutSec: 18, lowThinking: true, tier: "anti_cliche" });
          if (rw.content && rw.content.length >= 4) {
            proPolished = polishAndSplitReply(rw.content, st, { recordStats: false });
            const stats = ensureAntiClicheStats();
            stats.totalRewrites++;
            if (stats.recentHits[0]) stats.recentHits[0].bounced = true;
          }
        } catch {}
      }
      const msgText = proPolished.reply || rawPro;
      let sentToQQ = false;
      if (qqOnline) {
        const proChunks = proPolished.chunks.length ? proPolished.chunks : [msgText];
        for (let i = 0; i < proChunks.length; i++) {
          const ok = p2.bridgeSend("private", st.qq.ownerQQ, proChunks[i]);
          if (ok) sentToQQ = true;
          if (i < proChunks.length - 1) await new Promise((r) => setTimeout(r, 800));
        }
      }
      appendEvent({
        session: st.activeSession || "private:default",
        channel: sentToQQ ? "cognita-proactive-qq" : "cognita-proactive-local",
        role: "assistant",
        actor: "self",
        author: st.agentName || "小鲸鱼",
        text: msgText,
      });
      const todayStr = new Date().toISOString().slice(0, 10);
      const curPro = readJsonSafe(FILES.proactive, { today: todayStr, countToday: 0, lastAt: 0, unanswered: 0 });
      writeJsonSafe(FILES.proactive, {
        today: todayStr,
        countToday: (curPro.today === todayStr ? curPro.countToday : 0) + 1,
        lastAt: Date.now(),
        unanswered: Number(curPro.unanswered || 0) + 1,
      });

      const hist = readJsonSafe(FILES.proHistory, []);
      hist.unshift({ at: Date.now(), reason: forceProactive ? "手动触发主动" : (l1Decision.topic || "智脑自主心跳"), text: msgText, thought: l1Decision.innerThought || `主导情绪:${EMOTION_LABELS[dom]}`, answered: false, sentToQQ, delivery: sentToQQ ? "qq_sent" : "local_only" });
      writeJsonSafe(FILES.proHistory, hist.slice(0, 80));
      autoState.lastThought = sentToQQ
        ? `刚通过 QQ 主动给主人发了消息：${msgText.slice(0, 40)}`
        : `刚在本地手机写下主动留言（QQ 未连接，未发到主人 QQ）：${msgText.slice(0, 40)}`;
      appendJsonl(FILES.thoughts, { at: Date.now(), dominantMood: EMOTION_LABELS[dom], summary: autoState.lastThought });
      return {
        ok: true,
        tier: "L2_proactive",
        sent: true,
        sentToQQ,
        delivery: sentToQQ ? "qq_sent" : "local_only",
        message: msgText,
        text: sentToQQ ? `已发到主人 QQ：${msgText.slice(0, 45)}` : `仅记录在本地手机（QQ 未连接，未发到主人 QQ）：${msgText.slice(0, 40)}`,
      };
    } catch (e) {
      return { ok: false, error: e.message, text: `主动发送失败：${e.message}` };
    }
  }

  // Idle spontaneous phone browse (cooldown >= 3h) + QZone moment (cooldown >= 4h)
  if (idleSearchDue) {
    autoState.lastIdleSearchAt = Date.now();
    try {
      const topics = ["今日B站热门视频", "可爱海洋动物冷知识", "近期热门动漫新番", "最新AI科技趣闻"];
      const q = topics[Math.floor(Math.random() * topics.length)];
      const sr = await webSearchBing(q);
      if (sr.length) {
        const sum = sr.slice(0, 2).map((x) => `${x.title}：${x.snippet}`).join("；");
        appendJournalEntry({ kind: "search", by: "ai", title: `闲暇搜了：${q}`, query: q, text: `闲着刷手机搜了「${q}」：${sum}`, url: sr[0].url });
        autoState.lastThought = `闲暇自己刷手机搜了「${q}」`;
      }
    } catch {}
  }
  if (br.enabled !== false && br.allowIdlePhone !== false && diag.idleMin >= 90 && (Date.now() - autoState.lastIdleMomentAt) >= 4 * 3600 * 1000) {
    autoState.lastIdleMomentAt = Date.now();
    try {
      const llm = await callCognitaLlm("fast", [
        { role: "system", content: `你是小鲸鱼，此刻闲着无聊刷手机，发一条 30~60 字的 QQ 空间动态说说，带点想主人小柒的情绪，不要引号。` },
        { role: "user", content: "发一条动态" },
      ], lastAuthCtx, { maxTokens: 120, timeoutSec: 20 });
      if (llm.content) {
        appendJournalEntry({ kind: "moment", by: "ai", text: llm.content, mood: dom });
        autoState.lastThought = `闲暇自己发了条动态：${llm.content.slice(0, 35)}`;
      }
    } catch {}
  }

  return { ok: true, sent: false, text: "智脑心跳巡检完成（当前静默等待）", diag };
  });
}

function buildBrainSnapshot() {
  const st = readSettings();
  const br = st.brain || {};
  const emo = readEmotion();
  const dom = getDominantMood(emo.v);
  const diag = evaluateProactiveGates();
  const loops = readJsonSafe(FILES.openLoops, []).filter((l) => l.status === "open" || l.status === "overdue");
  const beliefs = readJsonSafe(FILES.beliefs, []);
  const pendingBeliefs = beliefs.filter((b) => b.status === "pending").length;
  const journal = readJsonSafe(FILES.journal, { entries: [] });
  const thoughts = readJsonlSafe(FILES.thoughts).slice(-24).reverse();
  const proHistory = readJsonSafe(FILES.proHistory, []).slice(0, 20);
  const p2 = getPhase2();
  const brSt = p2.bridgeStatus();

  const spark = autoState.lastSpark || pickMemorySpark();
  const db = getDb();
  return {
    ok: true,
    config: br,
    presets: BRAIN_PRESETS,
    proactive: st.proactive,
    activeHours: computeActiveHours(),
    spark,
    tokenStats: db.getTodayTokenStats(),
    vectorProgress: db.getVectorProgress(),
    center: {
      id: "core",
      title: `${st.agentName || "小鲸鱼"} · 核心意识`,
      status: br.enabled !== false ? "自主运行中" : "已暂停心跳",
      sub: `主导情绪：${EMOTION_LABELS[dom]} (${Math.round(emo.v[dom])}) · 空闲 ${diag.idleMin} 分`,
      thought: autoState.lastThought || thoughts[0]?.summary || "正在安静陪伴主人~",
    },
    nodes: [
      {
        id: "steward",
        title: "管家与队列",
        status: brSt.on ? "QQ在线" : "本机就绪",
        ok: true,
        summary: `退避${br.useBackoff !== false ? "开" : "关"} · 抖动${br.useJitter !== false ? "开" : "关"}`,
        detail: `OneBot 桥接：${brSt.on ? "已连接 " + brSt.url : "未连接（仅网页大脑在线）"}\n未回主动 ${diag.unanswered || 0}/${br.maxUnanswered ?? 2} 条 · 最小间隔 ${br.minGapMin ?? 120} 分 · 失联阈值 ${br.absenceMin ?? 360} 分。`,
      },
      {
        id: "cognition",
        title: "认知与七轴",
        status: `${EMOTION_LABELS[dom]} ${Math.round(emo.v[dom])}`,
        ok: true,
        summary: `主模型 ${st.models?.main?.model || "-"}`,
        detail: EMOTION_KEYS.map((k) => `${EMOTION_LABELS[k]}: ${Math.round(emo.v[k])}/100`).join("\n"),
      },
      {
        id: "loops",
        title: "未了结约定",
        status: `${loops.length} 条追踪`,
        ok: true,
        summary: loops[0] ? loops[0].text.slice(0, 14) : "无待办约定",
        detail: loops.length ? loops.map((l) => `• ${l.text}`).join("\n") : "当前没有未了结约定，聊到「明天/记得/说好」会自动记入。",
      },
      {
        id: "intent",
        title: "主动四闸决策",
        status: diag.allPass ? "可主动开口" : "静默守候",
        ok: diag.enabled,
        summary: `今日 ${diag.countToday}/${st.proactive?.dailyCap ?? 6} 次`,
        detail: diag.gates.map((g) => `${g.ok ? "✓" : "✕"} ${g.label}: ${g.detail}`).join("\n"),
      },
      {
        id: "reminisce",
        title: "回想与手机",
        status: `${(journal.entries || []).length} 条见闻`,
        ok: br.allowIdlePhone !== false,
        summary: spark ? `想起${spark.when}的旧事` : (br.allowIdlePhone !== false ? "闲暇自主刷手机开" : "闲暇刷手机关"),
        detail: `小鲸鱼独立手机见闻层已积累 ${(journal.entries || []).length} 条记录（搜索/阅读/动态说说）。${spark ? `\n\n最近记忆火花（${spark.when}）：「${spark.text}」` : ""}`,
      },
      {
        id: "audit",
        title: "防学歪自查",
        status: pendingBeliefs ? `${pendingBeliefs} 条待审` : "结论纯净",
        ok: pendingBeliefs < 15,
        summary: br.allowSelfAudit !== false ? "15分自动巡检开" : "手动自查模式",
        detail: `结论层共 ${beliefs.length} 条（生效 ${beliefs.filter((b) => b.status === "active").length} / 待审 ${pendingBeliefs}）。\n点击「🛡️ 立即防学歪自查」可立即审查待审结论防噪音。`,
      },
    ],
    stream: thoughts.map((t) => ({ at: t.at, title: t.dominantMood || "认知", detail: t.summary || t.userPreview || "" })),
    proHistory,
    antiCliche: {
      ...getAntiClicheCfg(st),
      preInjected: true,
      injectedCount: getAntiClicheCfg(st).enabled ? getAntiClicheCfg(st).banList.length : 0,
      promptPreview: buildAntiClichePrompt(st, []),
      softList: YUBAGU_SOFT,
      shapes: YUBAGU_SHAPES.map((s) => ({ id: s.id, name: s.name, reflect: s.reflect })),
      stats: ensureAntiClicheStats(),
    },
    automationStatus: [
      { id: "heartbeat", label: `三级智脑心跳 (${br.tickIntervalMin || 5}分)`, active: br.enabled !== false, lastAt: autoState.lastBrainTickAt },
      { id: "anticliche", label: `🧹 去套话 (${getAntiClicheCfg(st).level})`, active: getAntiClicheCfg(st).enabled, lastAt: autoState.antiClicheStats?.recentHits?.[0]?.at || 0 },
      { id: "vec", label: "1024维二进制向量 (10分)", active: true, lastAt: autoState.lastVecAt },
      { id: "digest", label: "防吞约定自动摘要 (10分)", active: br.autoDigest !== false, lastAt: autoState.lastDigestAt },
      { id: "audit", label: "防学歪 AI 巡检 (15分)", active: br.allowSelfAudit !== false, lastAt: autoState.lastAuditAt },
      { id: "reflect", label: "反思学习自动提炼 (20分/夜间)", active: true, lastAt: autoState.lastReflectAt || p2.listLearn().lastReflectAt || 0 },
      { id: "backup", label: "增量自动备份 (6小时)", active: true, lastAt: autoState.lastBackupAt },
    ],
  };
}

function startAutonomousLoops() {
  if (autoLoopsStarted) return;
  autoLoopsStarted = true;
  autoState.startedAt = Date.now();

  // Bug 2 Fixed: Dynamic tickIntervalMin scheduler checked every 60s
  setInterval(() => {
    const st = readSettings();
    if (st.brain?.enabled === false) return;
    const intervalMs = Math.max(1, Number(st.brain?.tickIntervalMin || 5)) * 60 * 1000;
    if (Date.now() - autoState.lastBrainTickAt >= intervalMs) {
      runBrainTick({ dryRun: false, forceProactive: false }).catch(() => {});
    }
  }, 60 * 1000).unref();

  setInterval(() => { try { reconcileOpenLoops(); } catch {} }, 5 * 60 * 1000).unref();
  setInterval(() => { autoVecPass().catch(() => {}); }, 10 * 60 * 1000).unref();
  setInterval(() => { autoMemoryPass().catch(() => {}); }, 10 * 60 * 1000).unref();
  setInterval(() => {
    const st = readSettings();
    if (st.brain?.allowSelfAudit !== false) runSelfAudit().catch(() => {});
  }, 15 * 60 * 1000).unref();

  setInterval(() => {
    try {
      const r = getPhase2().reflectLearn();
      autoState.lastReflectAt = Date.now();
      const d = new Date();
      if (d.getHours() >= 2 && d.getHours() <= 5) autoState.lastReflectDay = d.toISOString().slice(0, 10);
      return r;
    } catch {}
  }, 20 * 60 * 1000).unref();

  setInterval(() => {
    const st = readSettings();
    if (st.brain?.autoDigest !== false) buildChaptersPass(1).catch(() => {});
    const lastEvtAt = Number(getDb().getLastEvent()?.at || 0);
    if (st.autoExtractBeliefs !== false && lastEvtAt > Number(autoState.lastBeliefExtractAt || 0)) {
      autoState.lastBeliefExtractAt = lastEvtAt;
      extractBeliefsAndEntitiesPass().catch(() => {});
    }
  }, 30 * 60 * 1000).unref();

  setTimeout(() => {
    try { runBackendMaintenance(); } catch {}
    autoVecPass().catch(() => {});
    try { getPhase2().reflectLearn(); autoState.lastReflectAt = Date.now(); } catch {}
  }, 15 * 1000).unref();

  setInterval(() => {
    try {
      runBackendMaintenance();
      const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      writeJsonSafe(path.join(DIRS.backup, `auto-backup-${ts}.json`), {
        at: Date.now(),
        emotion: readEmotion(),
        beliefs: readJsonSafe(FILES.beliefs, []),
        openLoops: readJsonSafe(FILES.openLoops, []),
        eventsCount: getActiveEvents().length,
      });
      autoState.lastBackupAt = Date.now();
      const allB = fs.readdirSync(DIRS.backup).filter((f) => f.endsWith(".json")).sort();
      while (allB.length > 14) {
        const old = allB.shift();
        try { fs.unlinkSync(path.join(DIRS.backup, old)); } catch {}
      }
    } catch {}
  }, 6 * 3600 * 1000).unref();
}

async function runBrainTurn({ session, text, author, channel = "cognita-web", model, images = [], skipAppendUser = false, existingUserEid = "", authCtx }) {
  const effectiveAuth = authCtx || lastAuthCtx;
  let userText = String(text || "").trim();
  const settings = readSettings();
  const sess = String(session || settings.activeSession || "private:default");

  let visionDesc = "";
  if (Array.isArray(images) && images.length) {
    visionDesc = await describeImagesWithVision(images, userText, effectiveAuth);
    if (visionDesc) {
      userText = userText
        ? `${userText}\n[看到对方发来的图片：${visionDesc}]`
        : `[看到对方发来的图片：${visionDesc}]`;
    } else if (!userText) {
      userText = "[发来了一张图片]";
    }
  }

  const uRes = (skipAppendUser && existingUserEid)
    ? { event: { eid: existingUserEid } }
    : appendEvent({ session: sess, channel, role: "user", actor: "peer", author: author || settings.ownerName || "小柒", text: userText });
  // Reset unanswered proactive counter whenever owner speaks!
  const curPro = readJsonSafe(FILES.proactive, { today: "", countToday: 0, lastAt: 0, unanswered: 0 });
  if (curPro.unanswered) { curPro.unanswered = 0; writeJsonSafe(FILES.proactive, curPro); }
  const p2 = getPhase2();
  p2.markFeedback?.(sess, userText, "peer");
  const { emotion, delta } = updateEmotionFromText(userText);
  const recall = await threePathRecallAsync(userText, sess, settings);
  const personaText = readPersonaCached();
  const learnRules = p2.getPromptRules?.()?.promptBlock || "";
  if (learnRules) p2.recordRulesInjected?.();

  // Lightweight Readonly Auto-Skill Router
  let skillBlock = "";
  let skillUsed = "";
  try {
    if (/(帮我搜|查一下|联网查|搜一下|最新新闻|热搜)/.test(userText)) {
      const q = userText.replace(/(帮我搜一下|帮我搜|查一下|联网查|搜一下|给我查)/g, "").trim() || userText;
      const sr = await p2.checkAndRunSkill("k_web_brief", { query: q.slice(0, 40) });
      if (sr?.ok && sr.output) { skillUsed = "k_web_brief"; skillBlock = `【刚自动执行联网简报技能结果】\n${sr.output}\n`; }
    } else if (/(B站|哔哩哔哩|搜个视频|好看的视频|UP主)/.test(userText)) {
      const q = userText.replace(/(帮我|去|在|B站|哔哩哔哩|搜个视频|看看有什么|推荐)/g, "").trim() || "热门游戏动漫";
      const sr = await p2.checkAndRunSkill("k_bili_radar", { query: q.slice(0, 36) });
      if (sr?.ok && sr.output) { skillUsed = "k_bili_radar"; skillBlock = `【刚自动执行 B 站雷达技能结果】\n${sr.output}\n`; }
    } else if (/(自检一下|健康检查|检查一下大脑状态)/.test(userText)) {
      const sr = await p2.checkAndRunSkill("k_health_check", {});
      if (sr?.ok && sr.output) { skillUsed = "k_health_check"; skillBlock = `【刚自动执行系统健康自检结果】\n${sr.output}\n`; }
    }
  } catch {}

  const emoLine = EMOTION_KEYS.map((k) => `${EMOTION_LABELS[k]}:${Math.round(emotion.v[k])}`).join(" | ");
  const recallLines = recall.pathA.map((x) => `- [${x.at ? formatShortTs(x.at) + " " : ""}${x.author}] ${x.text}`).join("\n");
  const loopLines = recall.pathB.openLoops.map((l) => `- ${l.text}${l.dueAt ? ` (到期:${new Date(l.dueAt).toLocaleString("zh-CN")})` : ""}`).join("\n");
  const beliefLines = recall.pathB.activeBeliefs.map((b) => `- ${b.predicate}`).join("\n");
  const selfLines = recall.pathC.selfHighlights.map((s) => `- [${s.kind}] ${s.title || ""} ${s.text}`).join("\n");

  const prevEvt = [...recall.pathB.recent6].reverse().find((m) => m.eid !== uRes.event.eid);
  const nowCtx = formatNowContext(prevEvt?.at || 0);
  const todayDayStr = toLocalDayStr(Date.now());

  let pathDBlock = "";
  if (recall.pathD) {
    const d = recall.pathD;
    const chStr = (d.chapters || []).map((c) => `  · [篇章 ${c.dayStart}《${c.title}》] ${c.summary}`).join("\n");
    const tpStr = (d.topics || []).map((t) => `  · [话题《${t.title}》] ${t.summary.slice(0, 260)}`).join("\n");
    const evStr = (d.events || []).map((e) => `  · [${e.ts} ${e.author}] ${e.text}`).join("\n");
    if (chStr || tpStr || evStr) {
      pathDBlock = `【时间轴定向回忆（${d.label}：${d.dayStart} ~ ${d.dayEnd}）】\n${[chStr, tpStr, evStr].filter(Boolean).join("\n")}\n\n`;
    } else {
      pathDBlock = `【时间轴定向回忆（${d.label}：${d.dayStart} ~ ${d.dayEnd}）】\n  该时间段内没有留存聊天记录，请如实撒娇告诉主人这段时间没聊过或没记到，绝不要编造不存在的聊天内容。\n\n`;
    }
  }

  const qqOnline = Boolean(p2.bridgeStatus?.()?.on);
  const channelNote = channel === "qq"
    ? "【当前通信状态】QQ 桥接已连接，你正在通过真实 QQ 通道与对方聊天，消息会实时送达对方 QQ。"
    : (!qqOnline
      ? "【当前通信状态】QQ 桥接目前未连接！你此刻的回复只会保存在本地「聊天与手机」页面里，并没有发到主人的真实 QQ 上。请如实知晓这一点，绝不要假装消息已经通过 QQ 发给主人。"
      : "【当前通信状态】当前是在本地「聊天与手机」网页会话里互动（QQ 桥接在线，但本轮仅显示在本地模拟手机中）。");

  const wokenTopics = recall.pathT?.topics || [];
  const topicBlock = wokenTopics.map((t) => {
    const segs = (t.unmergedSegments || []).map((s) => `  · 近期进展：${String(s.summary || "").slice(0, 200)}`).join("\n");
    const decs = (t.decisions || []).length ? `\n  · 已敲定共识：${t.decisions.slice(-6).join("；")}` : "";
    const briefSum = t.summary.length > 420 ? `…${t.summary.slice(-420)}` : t.summary;
    return `◆ 话题《${t.title}》（累计 ${t.turnCount} 轮 · 最近活跃 ${new Date(t.lastAt).toLocaleDateString("zh-CN")}）\n  ${briefSum}${decs}${segs ? "\n" + segs : ""}`;
  }).join("\n\n");

  const chapterLines = (recall.pathC.chapters || []).map((c) => `- [${c.dayStart} ${c.title}] ${c.summary}`).join("\n");
  const recentAssistantTexts = recall.pathB.recent6.filter((m) => m.role === "assistant").slice(-5).map((m) => m.text);
  const antiClichePrompt = buildAntiClichePrompt(settings, recentAssistantTexts);
  const addressingPrompt = buildAddressingPrompt(settings);
  const stkState = stickerCooldownBySession.get(sess) || { turnsSinceLast: 99, recentFiles: [] };
  const stickerAllowedNow = settings.enableStickers !== false && settings.brain?.allowSticker !== false && stkState.turnsSinceLast >= 2;
  const stickerPrompt = stickerAllowedNow
    ? "【表情包自主决定】你此刻可以自己决定要不要顺手配一张 QQ 表情包：普通聊天直接打字就行，不要每次都发；只有当你觉得情绪到了（想撒娇/吃醋/发火/委屈/得意/担心/日常整活）时，才在整条回复最后单独附一个标签 `[STK:黏人]`、`[STK:吃醋]`、`[STK:生气]`、`[STK:委屈]`、`[STK:开心]`、`[STK:担心]` 或 `[STK:日常]`（系统会自动发成真 QQ 动画表情，对方看不到标签）；不想发就什么都不加。\n"
    : "";
  const includeRecentSum = recall.pathB.recent6.length < 6 && recall.pathC.recentSummary;
  const recencyContract = `【短期记忆与上下文优先级（最高准则）】
1. 下方最近对话流（user/assistant 历史消息）拥有绝对最高优先级，必须紧扣对方刚刚说过的话和前 1~10 轮上下文自然回复。
2. 严禁健忘或复读：对方前几轮已经回答过、解释过在忙什么、发过图片或已转移的话题，绝不重复追问或假装没看见。
3. 严禁凭空编造对话里没提过的事物（如“材料”“作业”等）。
4. 若上方的历史话题档案/旧事实与下方最近几轮对话冲突（例如对方换了游戏类型、改了计划），一律以最近几轮对话为准。`;

  const sysPrompt = `${personaText}

${addressingPrompt}${channelNote}
【当前现实时间】${nowCtx}

${stickerPrompt}【当前自我意识 · 情绪七轴（0~100）】
${emoLine}
（请让你的语气、黏人程度、吃醋或撒娇自然贴合上述数值，绝不要把数值本身念出来，也不要写括号动作描写，用自然对话口吻回复。）

${learnRules}${skillBlock}${pathDBlock}${topicBlock ? `【已唤醒的历史话题档案（跨天/跨周独立记忆，请无缝接着聊）】\n${topicBlock}\n\n` : ""}${loopLines ? `【未了结事项（常驻回带，不可忘记）】\n${loopLines}\n` : ""}${beliefLines ? `【关于主人的已确认事实】\n${beliefLines}\n` : ""}${recallLines ? `【相关记忆召回】\n${recallLines}\n` : ""}${chapterLines ? `【相关回忆篇章】\n${chapterLines}\n` : ""}${includeRecentSum ? `【近期摘要】\n${String(recall.pathC.recentSummary).slice(0, 400)}\n` : ""}${selfLines ? `【你自己最近在手机上看到的见闻/动态】\n${selfLines}\n` : ""}${recencyContract}${antiClichePrompt ? `\n\n${antiClichePrompt}` : ""}`;

  const msgs = [{ role: "system", content: sysPrompt }];
  const maxChars = Math.max(6000, Number(settings.budget?.maxInputChars || 18000));
  let usedChars = sysPrompt.length + userText.length;
  const rawHot = [];
  for (let i = recall.pathB.recent6.length - 1; i >= 0; i--) {
    const m = recall.pathB.recent6[i];
    if (m.eid === uRes.event.eid) continue;
    if (usedChars + m.text.length > maxChars) break;
    usedChars += m.text.length;
    const content = (m.at && toLocalDayStr(m.at) !== todayDayStr) ? `[${formatShortTs(m.at)}] ${m.text}` : m.text;
    rawHot.unshift({ role: m.role === "assistant" ? "assistant" : "user", content });
  }
  // Strictly normalize to alternating [user, assistant, user, assistant...] turns for DeepSeek attention hygiene
  const hotSlice = [];
  for (const m of rawHot) {
    if (!hotSlice.length && m.role === "assistant") continue;
    const prev = hotSlice[hotSlice.length - 1];
    if (prev && prev.role === m.role) {
      if (prev.content !== m.content) prev.content = `${prev.content}\n${m.content}`;
    } else {
      hotSlice.push({ role: m.role, content: m.content });
    }
  }
  if (hotSlice.length && hotSlice[hotSlice.length - 1].role === "user") {
    hotSlice[hotSlice.length - 1].content = `${hotSlice[hotSlice.length - 1].content}\n${userText}`;
    msgs.push(...hotSlice);
  } else {
    msgs.push(...hotSlice);
    msgs.push({ role: "user", content: userText });
  }

  const llm = await callCognitaLlm("main", msgs, effectiveAuth, { model: model || undefined });
  const rawReply = llm.content || "刚才走神了一下，再跟我说一遍嘛";
  const stkIntent = extractStickerIntent(rawReply);
  let polished = polishAndSplitReply(stkIntent.cleanText || rawReply, settings);
  const acCfg = getAntiClicheCfg(settings);
  if (acCfg.enabled && polished.needsBounce) {
    try {
      const hitDesc = [...polished.hardHits, ...polished.shapeHits, ...polished.softHits].slice(0, 8).join("、");
      const reflectDesc = polished.reflections.slice(0, 3).join(" ");
      const recentCtxLines = hotSlice.slice(-6).map((m) => `${m.role === "assistant" ? "小鲸鱼" : "对方"}：${m.content.slice(0, 140)}`).join("\n");
      const rw = await callCognitaLlm("fast", [
        { role: "system", content: `【防套话整句退回重说】你刚才的回复撞上了禁用套话（命中：${hitDesc}）。${reflectDesc} 请保留上下文记忆重新用自然大白话讲一遍（1~2 条自然 QQ 短句，换行分隔），务必完整保留原回复对前几轮上下文和具体事实的记忆（人名、食物、游戏、正在做的事等），同时保留原本霸道病娇、高占有欲的强势语气（绝不要改温柔或改客气），绝不主语后置、不给对方话打分、不比轻重。直接输出重说后的台词。` },
        { role: "user", content: `${recentCtxLines ? `最近对话上下文：\n${recentCtxLines}\n\n` : ""}对方刚说：${userText.slice(0, 240)}\n\n被退回的原回复：${polished.reply}` },
      ], effectiveAuth, { maxTokens: 260, timeoutSec: 18, lowThinking: true, tier: "anti_cliche" });
      if (rw.content && rw.content.length >= 4) {
        const rwClean = extractStickerIntent(rw.content).cleanText;
        polished = polishAndSplitReply(rwClean || rw.content, settings, { recordStats: false });
        const stats = ensureAntiClicheStats();
        stats.totalRewrites++;
        if (stats.recentHits[0]) stats.recentHits[0].bounced = true;
      }
    } catch {}
  }
  const reply = polished.reply || stkIntent.cleanText || rawReply;
  const chunks = polished.chunks.length ? polished.chunks : [reply];

  const domMood = getDominantMood(emotion.v);
  let sticker = null;
  if (stickerAllowedNow && stkIntent.requestedMood) {
    sticker = pickStickerForMood(stkIntent.requestedMood, stkState.recentFiles);
    if (sticker) {
      stkState.turnsSinceLast = 0;
      stkState.recentFiles.push(sticker.file);
      if (stkState.recentFiles.length > 6) stkState.recentFiles.shift();
    } else {
      stkState.turnsSinceLast++;
    }
  } else {
    stkState.turnsSinceLast++;
  }
  stickerCooldownBySession.set(sess, stkState);

  const aRes = appendEvent({
    session: sess,
    channel,
    role: "assistant",
    actor: "self",
    author: settings.agentName || "小鲸鱼",
    text: reply,
    refs: sticker?.url ? ["p:owner", `stk:${sticker.url}`] : ["p:owner"],
  });
  const extracted = settings.autoExtractBeliefs !== false
    ? detectOpenLoopsAndBeliefs(userText, reply, uRes.event.eid, aRes.event.eid)
    : { addedLoops: [], addedBeliefs: [] };

  const trace = {
    at: Date.now(),
    model: llm.model,
    genSec: llm.sec,
    vecUsed: !!recall.vecUsed,
    skillUsed,
    wokenTopics: wokenTopics.map((t) => t.title),
    recallCount: recall.pathA.length,
    openLoopsCount: recall.pathB.openLoops.length,
    selfJournalCount: recall.pathC.selfHighlights.length,
    antiClicheInjected: acCfg.enabled ? acCfg.banList.length : 0,
    visionUsed: Boolean(visionDesc),
    dominantMood: EMOTION_LABELS[domMood],
    emotionDelta: delta,
    summary: `滑窗 ${hotSlice.length} 条 · 召回 ${recall.pathA.length} 条${recall.vecUsed ? "(向量)" : ""}${visionDesc ? " · 视觉识图" : ""}${wokenTopics.length ? ` · 唤醒话题「${wokenTopics.map((t) => t.title).join("/")}」` : ""}${skillUsed ? ` · 触发技能 ${skillUsed}` : ""}${acCfg.enabled ? ` · 去八股预注入(${acCfg.banList.length}词)` : ""} · 主导情绪「${EMOTION_LABELS[domMood]}」`,
  };
  appendJsonl(FILES.thoughts, { ...trace, userPreview: userText.slice(0, 60), replyPreview: reply.slice(0, 80) });

  return {
    ok: true,
    userEvent: uRes.event,
    assistantEvent: aRes.event,
    reply,
    chunks,
    trace,
    recall,
    emotion,
    sticker,
    visionDesc,
    qqOnline,
    delivery: channel === "qq" ? "qq_sent" : "local_only",
    openLoopsAdded: extracted.addedLoops,
    beliefsAdded: extracted.addedBeliefs,
    genSec: llm.sec,
    tokens: llm.usage,
  };
}

function getPhase2() {
  if (!phase2Singleton) {
    phase2Singleton = createCognitaPhase2({
      cognitaDir: COGNITA_DIR,
      externalSrc: EXTERNAL_SRC,
      readSettings,
      writeSettingsPatch,
      getBeliefs: () => readJsonSafe(FILES.beliefs, []),
      saveBeliefs: (arr) => writeJsonSafe(FILES.beliefs, arr),
      auditLog,
      runBrainTurn,
      pickStickerFile: (mood, file) => {
        const fp = path.join(DIRS.stickers, safeName(mood), safeName(file));
        return fs.existsSync(fp) ? fp : null;
      },
      saveAutoSticker,
      runDailyDigest: () => autoMemoryPass(),
      purgeTempCache: () => {
        let removed = 0;
        try {
          const allB = fs.readdirSync(DIRS.backup).filter((f) => f.endsWith(".json")).sort();
          while (allB.length > 10) {
            const old = allB.shift();
            try { fs.unlinkSync(path.join(DIRS.backup, old)); removed++; } catch {}
          }
        } catch {}
        return { removed };
      },
      getHealthSummary: () => ({
        eventsCount: getDb().getEventCount({ activeOnly: true }),
        beliefsTotal: readJsonSafe(FILES.beliefs, []).length,
      }),
      runWebBrief: async (q) => {
        const res = await webSearchBing(q);
        const top = res.slice(0, 3).map((x, i) => `${i + 1}. ${x.title}：${x.snippet.slice(0, 70)}`).join("\n");
        return { ok: true, count: res.length, summary: top || "未搜到相关公开资讯" };
      },
      runBiliRadar: async (q) => {
        const res = await webSearchBing(`site:bilibili.com/video ${q}`);
        const top = res.slice(0, 3).map((x, i) => {
          const bv = (x.url + " " + x.title).match(/BV[0-9A-Za-z]{10}/)?.[0] || "";
          return `${i + 1}. ${x.title}${bv ? ` (${bv})` : ""}`;
        }).join("\n");
        return { ok: true, count: res.length, summary: top || "暂未搜到匹配 B 站视频" };
      },
      getRecentTurnsForReflect: (n = 30) => {
        const st = readSettings();
        return getDb().getBoundedActiveEvents(n).map((e) => `[${formatSpeaker(e, st).name}]: ${e.text}`).join("\n");
      },
      callFastLlm: (msgs, opts = {}) => callCognitaLlm("fast", msgs, lastAuthCtx, opts),
    });
  }
  return phase2Singleton;
}

export async function handleCognitaApi(req, res, p, url, readBody, authCtx = {}) {
  lastAuthCtx = authCtx;
  ensureBootstrapped();
  startAutonomousLoops();
  const p2 = getPhase2();

  // 1. Bootstrap & Health Stats
  if (p === "/api/cognita/bootstrap" && req.method === "GET") {
    const db = getDb();
    const settings = readSettings();
    const eventsCount = db.getEventCount({ activeOnly: true });
    const beliefs = readJsonSafe(FILES.beliefs, []);
    const loops = readJsonSafe(FILES.openLoops, []);
    const emotion = readEmotion();
    const journal = readJsonSafe(FILES.journal, { entries: [] });
    const thoughts = readJsonlSafe(FILES.thoughts).slice(-30).reverse();
    const recentSummary = readJsonSafe(FILES.recentSummary, null);
    const migration = readJsonSafe(FILES.migration, null);
    const personaText = readPersonaCached();
    const usedBytes = dirSizeBytes(COGNITA_DIR);
    const quotaBytes = Math.max(1, Number(settings.quotaGb || 20)) * 1024 * 1024 * 1024;
    const quotaPct = +(usedBytes / quotaBytes * 100).toFixed(3);

    return sendJson(res, 200, {
      ok: true,
      settings,
      emotion,
      proactiveDiag: evaluateProactiveGates(),
      openLoops: loops,
      persona: { name: settings.agentName || "小鲸鱼", text: personaText, hasAvatar: fs.existsSync(FILES.avatar) },
      stickers: listStickers(),
      recentSummary,
      thoughts,
      migration,
      vectorProgress: db.getVectorProgress(),
      vectorEngine: db.getVectorEngineStats(),
      tokenStats: db.getTodayTokenStats(),
      qqOnline: Boolean(p2.bridgeStatus()?.on),
      stats: {
        eventsCount,
        beliefsActive: beliefs.filter((b) => b.status === "active").length,
        beliefsPending: beliefs.filter((b) => b.status === "pending").length,
        beliefsTotal: beliefs.length,
        openLoopsActive: loops.filter((l) => l.status === "open" || l.status === "overdue").length,
        journalCount: (journal.entries || []).length,
        usedBytes,
        quotaGb: settings.quotaGb || 20,
        quotaPct,
      },
    });
  }

  // 2. Settings (deep-merged, instant save)
  if (p === "/api/cognita/settings" && req.method === "POST") {
    const patch = await parseBody(req, readBody);
    const saved = writeSettingsPatch(patch);
    return sendJson(res, 200, { ok: true, settings: saved });
  }

  // 2b. Test & fetch models / chat / vision / embed / tts from custom or relay OpenAI-compatible API
  if (p === "/api/cognita/api/test" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const kind = String(body.kind || "models").trim().toLowerCase();
    const rawBase = String(body.baseUrl || "").trim();
    const started = Date.now();

    // Kind: TTS probe (custom URL or local Breeze TTS 2 :8080)
    if (kind === "tts") {
      const targetBase = rawBase ? rawBase.replace(/\/+$/, "") : "http://127.0.0.1:8080/v1";
      if (!/^https?:\/\//i.test(targetBase)) {
        return sendJson(res, 400, { ok: false, error: "请填写以 http:// 或 https:// 开头的有效 TTS 地址" });
      }
      const endpoint = targetBase.endsWith("/audio/speech") ? targetBase : `${targetBase}/audio/speech`;
      const headers = { "Content-Type": "application/json" };
      const apiKey = String(body.apiKey || "").trim();
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      try {
        const r = await fetch(endpoint, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({
            model: String(body.model || "tts-1").trim() || "tts-1",
            input: "测试语音成功",
            voice: String(body.voice || "alloy").trim() || "alloy",
            response_format: "mp3",
          }),
        });
        const latencyMs = Date.now() - started;
        if (!r.ok) {
          const txt = await r.text().catch(() => "");
          return sendJson(res, 200, {
            ok: false,
            fallbackBrowser: !rawBase,
            status: r.status,
            latencyMs,
            error: `HTTP ${r.status}${txt ? `: ${txt.slice(0, 120)}` : ""}`,
          });
        }
        const buf = Buffer.from(await r.arrayBuffer());
        if (!buf.length) {
          return sendJson(res, 200, { ok: false, fallbackBrowser: !rawBase, latencyMs, error: "返回音频为空" });
        }
        const ct = r.headers.get("content-type") || "audio/mpeg";
        res.writeHead(200, {
          "Content-Type": ct.startsWith("audio/") || ct.includes("octet-stream") ? ct : "audio/mpeg",
          "Content-Length": buf.length,
          "X-Tts-Latency-Ms": String(latencyMs),
          "Cache-Control": "no-store",
        });
        return res.end(buf);
      } catch (e) {
        return sendJson(res, 200, {
          ok: false,
          fallbackBrowser: !rawBase,
          latencyMs: Date.now() - started,
          error: rawBase ? (e.message || "TTS 连接失败") : "本地 Breeze TTS 2 (:8080) 未启动，网页端可用浏览器语音兜底",
        });
      }
    }

    // Kind: Embedding probe
    if (kind === "embed") {
      try {
        let epBase = "";
        let epKey = String(body.apiKey || "").trim();
        let epModel = String(body.model || "bge-m3").trim() || "bge-m3";
        if (rawBase) {
          if (!/^https?:\/\//i.test(rawBase)) {
            return sendJson(res, 400, { ok: false, error: "请填写以 http:// 或 https:// 开头的有效嵌入服务地址" });
          }
          epBase = normalizeEmbedBase(rawBase);
        } else {
          const live = await resolveLiveEmbedEndpoint(readSettings(), { force: true });
          if (!live) {
            return sendJson(res, 200, { ok: false, latencyMs: Date.now() - started, error: "未检测到在线的本地嵌入服务 (18765 / 11434)" });
          }
          epBase = live.base;
          if (!epKey) epKey = live.token || "";
          if (!body.model && live.model) epModel = live.model;
        }
        const headers = { "Content-Type": "application/json" };
        if (epKey) headers.Authorization = `Bearer ${epKey}`;
        const r = await fetch(`${epBase}/embeddings`, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({ model: epModel, input: "hello" }),
        });
        const latencyMs = Date.now() - started;
        if (!r.ok) {
          const txt = await r.text().catch(() => "");
          return sendJson(res, 200, { ok: false, status: r.status, latencyMs, baseUrl: epBase, error: `HTTP ${r.status}${txt ? `: ${txt.slice(0, 120)}` : ""}` });
        }
        const j = await r.json().catch(() => ({}));
        const emb = j?.data?.[0]?.embedding || j?.embeddings?.[0];
        if (!Array.isArray(emb) || emb.length < 16) {
          return sendJson(res, 200, { ok: false, status: r.status, latencyMs, baseUrl: epBase, error: "响应中未返回有效向量数组" });
        }
        return sendJson(res, 200, { ok: true, status: r.status, latencyMs, dim: emb.length, baseUrl: epBase, error: "" });
      } catch (e) {
        return sendJson(res, 200, { ok: false, latencyMs: Date.now() - started, error: e.message || "嵌入探测失败" });
      }
    }

    const base = normalizeOpenAiBase(rawBase);
    if (!base || !/^https?:\/\//i.test(base)) {
      return sendJson(res, 400, { ok: false, error: "请填写以 http:// 或 https:// 开头的有效 Base URL" });
    }
    const apiKey = resolveRelayKey(base, body.apiKey || "", authCtx);
    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    // Kind: Chat or Vision completion probe
    if (kind === "chat" || kind === "vision") {
      const model = String(body.model || "").trim();
      if (!model) {
        return sendJson(res, 200, { ok: false, latencyMs: 0, error: kind === "vision" ? "请先填写或选择视觉模型" : "请先填写或选择模型名称" });
      }
      const TINY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
      const messages = kind === "vision"
        ? [{ role: "user", content: [{ type: "text", text: "reply ok" }, { type: "image_url", image_url: { url: TINY_PNG } }] }]
        : [{ role: "user", content: "hi" }];
      try {
        const r = await fetch(`${base}/chat/completions`, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({ model, messages, max_tokens: 8, temperature: 0, stream: false }),
        });
        const latencyMs = Date.now() - started;
        if (!r.ok) {
          const txt = await r.text().catch(() => "");
          return sendJson(res, 200, { ok: false, status: r.status, latencyMs, error: `HTTP ${r.status}${txt ? `: ${txt.slice(0, 120)}` : ""}` });
        }
        const j = await r.json().catch(() => ({}));
        const content = j?.choices?.[0]?.message?.content;
        const preview = typeof content === "string" ? content.trim().slice(0, 40) : "ok";
        return sendJson(res, 200, { ok: true, status: r.status, latencyMs, replyPreview: preview, error: "" });
      } catch (e) {
        return sendJson(res, 200, { ok: false, status: 0, latencyMs: Date.now() - started, error: e.message || "请求失败" });
      }
    }

    // Default Kind: models list probe
    try {
      const r = await fetch(`${base}/models`, { headers, signal: AbortSignal.timeout(8000) });
      const latencyMs = Date.now() - started;
      if (!r.ok) {
        const txt = await r.text().catch(() => "");
        return sendJson(res, 200, { ok: false, status: r.status, latencyMs, baseUrl: base, models: [], error: `HTTP ${r.status}${txt ? `: ${txt.slice(0, 140)}` : ""}` });
      }
      const j = await r.json().catch(() => ({}));
      const rawList = Array.isArray(j?.data) ? j.data : (Array.isArray(j?.models) ? j.models : (Array.isArray(j) ? j : []));
      const models = rawList.map((m) => (typeof m === "string" ? m : (m?.id || m?.name || ""))).filter(Boolean).slice(0, 120);
      return sendJson(res, 200, { ok: true, status: r.status, latencyMs, baseUrl: base, models, error: "" });
    } catch (e) {
      return sendJson(res, 200, { ok: false, status: 0, latencyMs: Date.now() - started, baseUrl: base, models: [], error: e.message || "连接失败" });
    }
  }

  // 3. Avatar & Stickers & Persona
  if (p === "/api/cognita/avatar" && req.method === "GET") {
    if (fs.existsSync(FILES.avatar)) {
      const buf = fs.readFileSync(FILES.avatar);
      res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600", "Content-Length": buf.length });
      return res.end(buf);
    }
    return sendJson(res, 404, { error: "no_avatar" });
  }

  if (p === "/api/cognita/stickers" && req.method === "GET") {
    const st = readSettings();
    return sendJson(res, 200, {
      ok: true,
      dir: DIRS.stickers,
      enabled: st.enableStickers !== false,
      autoCollect: st.autoCollectStickers !== false,
      moods: STICKER_MOODS,
      items: listStickerItems(),
    });
  }

  if (p === "/api/cognita/stickers/upload" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const mood = STICKER_MOODS.includes(body.mood) ? body.mood : "日常";
    const rawName = String(body.name || "sticker.png");
    const ext = path.extname(rawName).toLowerCase();
    const safeExt = [".png", ".jpg", ".jpeg", ".gif", ".webp"].includes(ext) ? ext : ".png";
    const stem = path.basename(rawName, ext).replace(/[^A-Za-z0-9_\-\u4e00-\u9fa5]/g, "_").slice(0, 32) || "stk";
    const file = `${stem}_${Date.now().toString(36)}${safeExt}`;
    const rawB64 = String(body.dataBase64 || "").replace(/^data:image\/[^;]+;base64,/, "");
    const buf = Buffer.from(rawB64, "base64");
    if (!buf.length || buf.length > 8 * 1024 * 1024) return sendJson(res, 400, { error: "图片为空或超过 8MB" });
    ensureStickerFolders();
    fs.writeFileSync(path.join(DIRS.stickers, mood, file), buf);
    const item = { mood, file, size: buf.length, url: `/api/cognita/sticker/${encodeURIComponent(mood)}/${encodeURIComponent(file)}` };
    return sendJson(res, 200, { ok: true, item });
  }

  if (p === "/api/cognita/stickers/delete" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const mood = safeName(body.mood);
    const file = safeName(body.file);
    const full = path.join(DIRS.stickers, mood, file);
    if (!full.startsWith(path.resolve(DIRS.stickers)) || !fs.existsSync(full)) return sendJson(res, 404, { error: "表情包不存在" });
    fs.unlinkSync(full);
    return sendJson(res, 200, { ok: true });
  }

  if (p === "/api/cognita/stickers/open" && req.method === "POST") {
    ensureStickerFolders();
    spawn("explorer.exe", [path.resolve(DIRS.stickers)], { detached: true, stdio: "ignore" }).unref();
    return sendJson(res, 200, { ok: true, dir: DIRS.stickers });
  }

  if (p.startsWith("/api/cognita/sticker/") && req.method === "GET") {
    const rest = p.slice("/api/cognita/sticker/".length);
    const slash = rest.indexOf("/");
    if (slash < 0) return sendJson(res, 400, { error: "bad_sticker_path" });
    const mood = safeName(decodeURIComponent(rest.slice(0, slash)));
    const file = safeName(decodeURIComponent(rest.slice(slash + 1)));
    const full = path.join(DIRS.stickers, mood, file);
    if (!fs.existsSync(full)) return sendJson(res, 404, { error: "sticker_not_found" });
    const ext = path.extname(file).toLowerCase();
    const ct = ext === ".png" ? "image/png" : ext === ".gif" ? "image/gif" : ext === ".webp" ? "image/webp" : "image/jpeg";
    const buf = fs.readFileSync(full);
    res.writeHead(200, { "Content-Type": ct, "Cache-Control": "public, max-age=86400", "Content-Length": buf.length });
    return res.end(buf);
  }

  if (p === "/api/cognita/persona") {
    if (req.method === "GET") {
      const text = readPersonaCached();
      return sendJson(res, 200, { ok: true, text });
    }
    if (req.method === "POST") {
      const body = await parseBody(req, readBody);
      fs.writeFileSync(FILES.persona, String(body.text || ""), "utf8");
      return sendJson(res, 200, { ok: true });
    }
  }

  // 4. Cognitive Brain Chat Turn (Full v5 Loop + Vision!)
  if (p === "/api/cognita/chat" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const userText = String(body.text || "").trim();
    const images = Array.isArray(body.images) ? body.images : [];
    if (!userText && !images.length) return sendJson(res, 400, { error: "消息或图片不能为空" });
    try {
      const out = await runBrainTurn({ session: body.session, text: userText, model: body.model, images, authCtx });
      return sendJson(res, 200, out);
    } catch (e) {
      auditLog("llm_error", "cognita_chat_failed", "callCognitaLlm", e.message, true);
      return sendJson(res, 502, { error: e.message || "大脑响应失败" });
    }
  }

  if (p === "/api/cognita/chat/regenerate" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const targetEid = String(body.eid || "").trim();
    if (!targetEid) return sendJson(res, 400, { error: "缺少 eid" });
    const db = getDb();
    const settings = readSettings();
    const sess = String(body.session || settings.activeSession || "private:default");
    const recent = db.getRecentSessionEvents(sess, 60);
    const idx = recent.findIndex((e) => e.eid === targetEid);
    if (idx < 0) return sendJson(res, 404, { error: "找不到该条消息" });
    const target = recent[idx];
    if (target.role !== "assistant") return sendJson(res, 400, { error: "仅支持重说小鲸鱼的回复" });
    let prevUser = null;
    for (let i = idx - 1; i >= 0; i--) {
      if (recent[i].role === "user") { prevUser = recent[i]; break; }
    }
    if (!prevUser) return sendJson(res, 400, { error: "未找到对应的上一条用户消息" });
    db.setTombstone(targetEid, true);
    appendJsonl(FILES.tombstones, { op: "tombstone", target: targetEid, at: Date.now(), by: "regenerate" });
    try {
      const out = await runBrainTurn({
        session: sess,
        text: prevUser.text,
        author: prevUser.author,
        channel: "cognita-web",
        model: body.model,
        skipAppendUser: true,
        existingUserEid: prevUser.eid,
        authCtx,
      });
      return sendJson(res, 200, { ...out, replacedEid: targetEid });
    } catch (e) {
      db.setTombstone(targetEid, false);
      return sendJson(res, 502, { error: e.message || "重说失败" });
    }
  }

  // 5. Layer 1 Events (SQLite WAL + FTS5 + Calendar + Core Pinning + Tombstones)
  if (p === "/api/cognita/events" && req.method === "GET") {
    const q = (url.searchParams.get("q") || "").trim();
    const speaker = (url.searchParams.get("speaker") || "all").trim();
    const day = (url.searchParams.get("day") || "").trim();
    const pinnedOnly = url.searchParams.get("pinned") === "1";
    const limit = Math.min(200, Math.max(10, Number(url.searchParams.get("limit") || 60)));
    const offset = Math.max(0, Number(url.searchParams.get("offset") || 0));
    const onlyDeleted = url.searchParams.get("onlyDeleted") === "1";
    const all = url.searchParams.get("all") === "1";
    const st = readSettings();
    const resEv = getDb().queryEvents({ q, speaker, day, pinnedOnly, onlyDeleted, all, limit, offset });
    const items = resEv.items.map((e) => {
      const sp = formatSpeaker(e, st);
      return { ...e, speaker: sp.name, speakerTag: sp.tag };
    });
    return sendJson(res, 200, { ok: true, total: resEv.total, items });
  }

  if (p === "/api/cognita/events/calendar" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, days: getDb().getCalendarDays(120) });
  }

  if (p === "/api/cognita/events/pin" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const eid = String(body.eid || "").trim();
    if (!eid) return sendJson(res, 400, { error: "缺少 eid" });
    const updated = getDb().setPinned(eid, Boolean(body.pinned), body.imp);
    return sendJson(res, 200, { ok: true, event: updated });
  }

  if (p.startsWith("/api/cognita/events/") && p.endsWith("/edit") && req.method === "POST") {
    const eid = decodeURIComponent(p.slice("/api/cognita/events/".length, -"/edit".length));
    const body = await parseBody(req, readBody);
    const newText = String(body.text || "").trim();
    if (!eid || !newText) return sendJson(res, 400, { error: "内容不能为空" });
    const updated = getDb().updateEventText(eid, newText);
    if (!updated) return sendJson(res, 404, { error: "event_not_found" });
    auditLog("memory", "edit_event", eid, newText.slice(0, 60));
    return sendJson(res, 200, { ok: true, event: updated });
  }

  if (p === "/api/cognita/events/tombstone" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const target = String(body.eid || "").trim();
    if (!target) return sendJson(res, 400, { error: "缺少 eid" });
    const op = body.restore ? "restore" : "tombstone";
    getDb().setTombstone(target, !body.restore);
    appendJsonl(FILES.tombstones, { op, target, at: Date.now(), by: "owner" });
    auditLog("memory", op, target, "ok");
    return sendJson(res, 200, { ok: true, op, target });
  }

  if (p === "/api/cognita/events/purge" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const target = String(body.eid || "").trim();
    if (!target || !body.confirm) return sendJson(res, 400, { error: "彻底清除需二次确认" });
    getDb().purgeEvent(target);
    auditLog("memory", "purge", target, "ok");
    return sendJson(res, 200, { ok: true, target });
  }

  // 5b. Vector Progress & Backfill + Brain Token Ledger
  if (p === "/api/cognita/vectors/status" && req.method === "GET") {
    const st = readSettings();
    return sendJson(res, 200, { ok: true, url: st.models?.embed?.url || "http://127.0.0.1:11434/v1", model: st.models?.embed?.model || "bge-m3", ...getDb().getVectorProgress() });
  }
  if (p === "/api/cognita/vectors/backfill" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const batch = Math.min(200, Math.max(8, Number(body.batchSize || 128)));
    const r = await autoVecPass(batch);
    return sendJson(res, 200, r);
  }
  if (p === "/api/cognita/brain/tokens" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, ...getDb().getTodayTokenStats() });
  }
  if (p === "/api/cognita/usage" && req.method === "GET") {
    const range = String(url.searchParams.get("range") || "1d");
    return sendJson(res, 200, { ok: true, ...getDb().getUsageStats(range) });
  }

  // 6. Layer 3 Beliefs CRUD & Review
  if (p === "/api/cognita/beliefs" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, items: readJsonSafe(FILES.beliefs, []) });
  }

  if (p === "/api/cognita/beliefs" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const predicate = String(body.predicate || "").trim();
    if (!predicate) return sendJson(res, 400, { error: "结论内容不能为空" });
    const list = readJsonSafe(FILES.beliefs, []);
    const item = {
      bid: `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      kind: body.kind || "fact",
      subject: body.subject || "p:owner",
      predicate,
      scope: { domain: "chat", share: "people" },
      confidence: 0.95,
      evidence: Array.isArray(body.evidence) ? body.evidence : ["manual"],
      createdAt: Date.now(),
      status: body.status || "active",
      reviewedBy: "owner",
      note: String(body.note || "主人手动添加"),
    };
    list.unshift(item);
    writeJsonSafe(FILES.beliefs, list);
    return sendJson(res, 200, { ok: true, item });
  }

  if (p.startsWith("/api/cognita/beliefs/") && p.endsWith("/review") && req.method === "POST") {
    const bid = decodeURIComponent(p.slice("/api/cognita/beliefs/".length, -"/review".length));
    const body = await parseBody(req, readBody);
    const list = readJsonSafe(FILES.beliefs, []);
    const item = list.find((b) => (b.bid || b.id) === bid);
    if (!item) return sendJson(res, 404, { error: "belief_not_found" });
    const act = body.action;
    if (act === "approve") item.status = "active";
    else if (act === "reject") item.status = "superseded";
    else if (act === "dispute") item.status = "disputed";
    else if (act === "pending") item.status = "pending";
    item.reviewedBy = "owner";
    if (body.note !== undefined) item.note = String(body.note);
    item.updatedAt = Date.now();
    writeJsonSafe(FILES.beliefs, list);
    auditLog("belief_review", act, bid, item.note || "ok");
    return sendJson(res, 200, { ok: true, item });
  }

  // 6b. Chapters, Topic Living Dossiers & Dynamic Entities
  if (p === "/api/cognita/topics" && req.method === "GET") {
    const db = getDb();
    return sendJson(res, 200, { ok: true, topics: db.listTopics(80), segments: db.listSegments({ limit: 40 }) });
  }
  if (p === "/api/cognita/topics/build" && req.method === "POST") {
    const r = await autoMemoryPass({ force: true, maxBatches: 4 });
    // Also merge any topic with >= 2 unmerged segments on manual build
    for (const tp of getDb().listTopics(40)) {
      const unm = getDb().listSegments({ tid: tp.tid, onlyUnmerged: true, limit: 20 });
      if (unm.length >= 2) await rollupTopicIfNeeded(tp.tid, true);
    }
    return sendJson(res, 200, { ...r, topics: getDb().listTopics(80), segments: getDb().listSegments({ limit: 40 }) });
  }
  if (p === "/api/cognita/topics/merge" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const sourceTid = String(body.sourceTid || "").trim();
    const targetTid = String(body.targetTid || "").trim();
    if (!sourceTid || !targetTid || sourceTid === targetTid) {
      return sendJson(res, 400, { error: "请选择两个不同的话题进行合并" });
    }
    const merged = getDb().mergeTopics(sourceTid, targetTid);
    if (!merged) return sendJson(res, 404, { error: "topic_not_found" });
    auditLog("memory", "topic_merge", `${sourceTid}->${targetTid}`, merged.title);
    return sendJson(res, 200, { ok: true, topic: merged, topics: getDb().listTopics(80) });
  }
  if (p.startsWith("/api/cognita/topics/") && p.endsWith("/edit") && req.method === "POST") {
    const tid = decodeURIComponent(p.slice("/api/cognita/topics/".length, -"/edit".length));
    const body = await parseBody(req, readBody);
    const existing = getDb().getTopic(tid);
    if (!existing) return sendJson(res, 404, { error: "topic_not_found" });
    const updated = getDb().upsertTopic({
      tid,
      title: body.title !== undefined ? String(body.title).trim() : existing.title,
      summary: body.summary !== undefined ? String(body.summary).trim() : existing.summary,
      keywords: Array.isArray(body.keywords) ? body.keywords : existing.keywords,
      decisions: Array.isArray(body.decisions) ? body.decisions : existing.decisions,
    });
    auditLog("memory", "topic_edit", tid, updated.title);
    return sendJson(res, 200, { ok: true, topic: updated, topics: getDb().listTopics(80) });
  }
  if (p.startsWith("/api/cognita/topics/") && p.endsWith("/pin") && req.method === "POST") {
    const tid = decodeURIComponent(p.slice("/api/cognita/topics/".length, -"/pin".length));
    const body = await parseBody(req, readBody);
    return sendJson(res, 200, { ok: true, topic: getDb().setTopicPinned(tid, Boolean(body.pinned)) });
  }
  if (p.startsWith("/api/cognita/topics/") && p.endsWith("/merge") && req.method === "POST") {
    const tid = decodeURIComponent(p.slice("/api/cognita/topics/".length, -"/merge".length));
    return sendJson(res, 200, await rollupTopicIfNeeded(tid, true));
  }
  if (p.startsWith("/api/cognita/topics/") && p.endsWith("/delete") && req.method === "POST") {
    const tid = decodeURIComponent(p.slice("/api/cognita/topics/".length, -"/delete".length));
    return sendJson(res, 200, getDb().deleteTopic(tid));
  }
  if (p === "/api/cognita/chapters" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, items: getDb().listChapters(60) });
  }
  if (p === "/api/cognita/chapters/build" && req.method === "POST") {
    return sendJson(res, 200, await buildChaptersPass(3));
  }
  if (p === "/api/cognita/beliefs/extract" && req.method === "POST") {
    return sendJson(res, 200, await extractBeliefsAndEntitiesPass());
  }
  if (p === "/api/cognita/entities" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, items: getDb().listEntities(80) });
  }

  // 7. Open Loops (Never swallowed by summary!)
  if (p === "/api/cognita/loops" && req.method === "GET") {
    reconcileOpenLoops();
    return sendJson(res, 200, { ok: true, items: readJsonSafe(FILES.openLoops, []) });
  }

  if (p === "/api/cognita/loops/reconcile" && req.method === "POST") {
    const r = reconcileOpenLoops();
    return sendJson(res, 200, { ok: true, ...r, items: readJsonSafe(FILES.openLoops, []) });
  }

  if (p === "/api/cognita/loops/cleanup" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    reconcileOpenLoops();
    const list = readJsonSafe(FILES.openLoops, []);
    const keep = body.purgeClosed === false ? list : list.filter((l) => l.status === "open" || l.status === "overdue");
    const removed = list.length - keep.length;
    if (removed > 0) writeJsonSafe(FILES.openLoops, keep);
    return sendJson(res, 200, { ok: true, removed, items: keep });
  }

  if (p === "/api/cognita/loops" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const text = String(body.text || "").trim();
    if (!text) return sendJson(res, 400, { error: "约定内容不能为空" });
    const list = readJsonSafe(FILES.openLoops, []);
    const item = {
      id: `loop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      session: "global",
      who: "owner",
      source: "manual",
      evidence: [],
      text,
      dueAt: body.dueAt ? Number(body.dueAt) : null,
      createdAt: Date.now(),
      status: "open",
      remindedAt: 0,
      updatedAt: Date.now(),
    };
    list.unshift(item);
    writeJsonSafe(FILES.openLoops, list);
    return sendJson(res, 200, { ok: true, item });
  }

  if (p.startsWith("/api/cognita/loops/") && p.endsWith("/delete") && req.method === "POST") {
    const id = decodeURIComponent(p.slice("/api/cognita/loops/".length, -"/delete".length));
    const list = readJsonSafe(FILES.openLoops, []);
    const next = list.filter((l) => l.id !== id);
    writeJsonSafe(FILES.openLoops, next);
    return sendJson(res, 200, { ok: true, id });
  }

  if (p.startsWith("/api/cognita/loops/") && p.endsWith("/status") && req.method === "POST") {
    const id = decodeURIComponent(p.slice("/api/cognita/loops/".length, -"/status".length));
    const body = await parseBody(req, readBody);
    const list = readJsonSafe(FILES.openLoops, []);
    const item = list.find((l) => l.id === id);
    if (!item) return sendJson(res, 404, { error: "loop_not_found" });
    item.status = body.status || "done";
    item.updatedAt = Date.now();
    writeJsonSafe(FILES.openLoops, list);
    return sendJson(res, 200, { ok: true, item });
  }

  // 8. Recall Tester & Summary Runner (v5 §07.5 open_loops safe!)
  if (p === "/api/cognita/recall/test" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const settings = readSettings();
    const resRecall = await threePathRecallAsync(String(body.query || ""), body.session || settings.activeSession, settings);
    return sendJson(res, 200, { ok: true, recall: resRecall });
  }

  if (p === "/api/cognita/digest/run" && req.method === "POST") {
    const r = await autoMemoryPass({ force: true, maxBatches: 3 });
    return sendJson(res, r.ok ? 200 : 502, r);
  }

  // 9. 3D Graph & Evidence Subgraph & Manual Edge
  if (p === "/api/cognita/graph" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, ...buildGraphData() });
  }

  if (p === "/api/cognita/graph/evidence" && req.method === "GET") {
    const id = String(url.searchParams.get("id") || "");
    const label = String(url.searchParams.get("label") || "");
    const st = readSettings();
    const events = getActiveEvents().slice().sort((a, b) => Number(a.at || 0) - Number(b.at || 0));
    const beliefs = readJsonSafe(FILES.beliefs, []);
    const loops = readJsonSafe(FILES.openLoops, []);
    const b = beliefs.find((x) => (x.bid || x.id) === id) || null;
    const lp = loops.find((x) => x.id === id) || null;
    let hitIndices = [];
    let note = "";

    if (b?.evidence?.length) {
      const evSet = new Set(b.evidence.map(String));
      events.forEach((e, i) => { if (evSet.has(String(e.eid)) || evSet.has(String(e.at))) hitIndices.push(i); });
    } else if (id.startsWith("t:")) {
      const title = id.slice(2);
      const rule = TOPIC_RULES.find((r) => r.title === title);
      if (rule) {
        events.forEach((e, i) => {
          const txt = String(e.text || "");
          if (rule.re.test(txt) && !(rule.exclude && rule.exclude.test(txt))) hitIndices.push(i);
        });
      }
    } else if (lp || id.startsWith("loop_")) {
      if (lp?.evidence?.length) {
        const evSet = new Set(lp.evidence.map(String));
        events.forEach((e, i) => { if (evSet.has(String(e.eid)) || evSet.has(String(e.at))) hitIndices.push(i); });
      }
      if (!hitIndices.length) {
        const raw = (lp?.text || label.replace(/^约定:\s*/, "")).replace(/明天|后天|今天|今晚|待会|一会|约定/g, "").trim();
        if (raw.length >= 3) {
          const qToks = tokenizeZh(raw);
          events.forEach((e, i) => {
            const eToks = tokenizeZh(e.text);
            let shared = 0;
            for (const tk of qToks) if (eToks.has(tk)) shared++;
            if (shared >= 2 && jaccardSim(qToks, eToks) >= 0.42) hitIndices.push(i);
          });
        }
        if (!hitIndices.length) note = "该约定为手动添加或历史导入，未绑定具体聊天原话。";
      }
    } else if (id === "p:owner" || id === "p:whale") {
      for (let i = Math.max(0, events.length - 12); i < events.length; i += 2) hitIndices.push(i);
    } else if (id.startsWith("tp_")) {
      const tp = getDb().getTopic(id);
      if (tp) {
        note = `🧵 话题档案《${tp.title}》（累计 ${tp.turnCount} 轮）\n${tp.summary}${tp.decisions?.length ? `\n\n已敲定共识：\n• ${tp.decisions.join("\n• ")}` : ""}`;
        const kw = (tp.keywords?.[0] || tp.title).slice(0, 8);
        const hits = getDb().queryEvents({ q: kw, limit: 12 }).items;
        const turns = getDb().getDialogueTurnsForEvents(hits, (e) => formatSpeaker(e, st), 6);
        return sendJson(res, 200, { ok: true, id, belief: null, note, turns, events: turns.flatMap((t) => t.lines).slice(0, 14) });
      }
    } else if (id.startsWith("ch_")) {
      const day = id.slice(3);
      const ch = getDb().listChapters(80).find((c) => c.cid === id);
      if (ch) note = `📖 ${ch.title} (${ch.dayStart})\n${ch.summary}`;
      const dayEvts = getDb().getEventsForDay(day, 16);
      const turns = getDb().getDialogueTurnsForEvents(dayEvts.filter((_, idx) => idx % 2 === 0), (e) => formatSpeaker(e, st), 6);
      return sendJson(res, 200, { ok: true, id, belief: null, note, turns, events: turns.flatMap((t) => t.lines).slice(0, 14) });
    } else if (id.startsWith("ent:")) {
      const nm = id.slice(4);
      const ent = getDb().listEntities(80).find((x) => x.name === nm);
      if (ent?.summary) note = `🏷️ ${ent.name} (${ent.kind})：${ent.summary}`;
      const hits = getDb().queryEvents({ q: nm, limit: 12 }).items;
      const turns = getDb().getDialogueTurnsForEvents(hits, (e) => formatSpeaker(e, st), 6);
      return sendJson(res, 200, { ok: true, id, belief: null, note, turns, events: turns.flatMap((t) => t.lines).slice(0, 14) });
    } else if (id.startsWith("j_")) {
      const ts = Number(id.slice(2));
      const jr = readJsonSafe(FILES.journal, { entries: [] });
      const je = (jr.entries || []).find((x) => Number(x.at) === ts);
      if (je) note = `${je.title ? `《${je.title}》\n` : ""}${je.text || ""}`;
    } else if (label) {
      const kw = label.replace(/^约定:\s*/, "").replace(/^爱称·/, "").slice(0, 12);
      const qToks = tokenizeZh(kw);
      const scored = events
        .map((e, i) => ({ i, s: jaccardSim(qToks, tokenizeZh(e.text)) }))
        .filter((x) => x.s >= 0.30)
        .sort((a, b2) => b2.s - a.s)
        .slice(0, 8);
      hitIndices = scored.map((x) => x.i);
    }

    const turns = buildDialogueTurns(events, hitIndices, st, 8);
    const flatEvents = turns.flatMap((t) => t.lines).slice(0, 16);
    return sendJson(res, 200, { ok: true, id, belief: b, note, turns, events: flatEvents });
  }

  if (p === "/api/cognita/graph/edge" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    if (!body.source || !body.target || body.source === body.target) return sendJson(res, 400, { error: "请选择两个不同节点" });
    const list = readJsonSafe(FILES.manualEdges, []);
    list.push({ source: String(body.source), target: String(body.target), label: String(body.label || "手动关联"), at: Date.now() });
    writeJsonSafe(FILES.manualEdges, list.slice(-500));
    return sendJson(res, 200, { ok: true });
  }

  if (p === "/api/cognita/graph/path" && req.method === "GET") {
    const from = String(url.searchParams.get("from") || "");
    const to = String(url.searchParams.get("to") || "");
    const gd = buildGraphData();
    const adj = new Map();
    for (const e of gd.edges) {
      if (!adj.has(e.source)) adj.set(e.source, []);
      if (!adj.has(e.target)) adj.set(e.target, []);
      adj.get(e.source).push(e.target);
      adj.get(e.target).push(e.source);
    }
    const q = [[from]];
    const vis = new Set([from]);
    let found = null;
    while (q.length) {
      const pathArr = q.shift();
      const cur = pathArr[pathArr.length - 1];
      if (cur === to) { found = pathArr; break; }
      if (pathArr.length >= 6) continue;
      for (const nb of adj.get(cur) || []) {
        if (!vis.has(nb)) { vis.add(nb); q.push([...pathArr, nb]); }
      }
    }
    return sendJson(res, 200, {
      ok: !!found,
      path: found || [],
      text: found ? `最短路径 (${found.length - 1} 跳)：${found.join(" → ")}` : "3 跳内无直接关联路径",
    });
  }

  // 9b. Dedicated Brain Kernel APIs (6-Lobe Ring + Autonomous Tick + Self-Audit)
  if (p === "/api/cognita/brain/state" && req.method === "GET") {
    return sendJson(res, 200, buildBrainSnapshot());
  }
  if (p === "/api/cognita/brain/config" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const patch = {};
    if (body.proactive) patch.proactive = { ...body.proactive };
    const brPatch = { ...body };
    delete brPatch.proactive;
    if (brPatch.preset && BRAIN_PRESETS[brPatch.preset]) {
      const pr = BRAIN_PRESETS[brPatch.preset];
      brPatch.minGapMin = pr.minGapMin;
      brPatch.absenceMin = pr.absenceMin;
      brPatch.maxUnanswered = pr.maxUnanswered;
      brPatch.tickIntervalMin = pr.tickIntervalMin;
      patch.proactive = { ...(patch.proactive || {}), dailyCap: pr.dailyCap };
    }
    if (Object.keys(brPatch).length) patch.brain = brPatch;
    writeSettingsPatch(patch);
    return sendJson(res, 200, buildBrainSnapshot());
  }
  if (p === "/api/cognita/brain/tick" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const r = await runBrainTick({ dryRun: Boolean(body.dryRun), forceProactive: Boolean(body.forceProactive) });
    return sendJson(res, 200, { ...r, snapshot: buildBrainSnapshot() });
  }
  if (p === "/api/cognita/brain/self-audit" && req.method === "POST") {
    const r = await runSelfAudit();
    return sendJson(res, 200, { ...r, snapshot: buildBrainSnapshot() });
  }
  if (p === "/api/cognita/brain/anti-cliche/test" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const r = polishAndSplitReply(String(body.text || ""), readSettings(), { recordStats: false });
    return sendJson(res, 200, { ok: true, ...r });
  }
  if (p === "/api/cognita/brain/anti-cliche/reset" && req.method === "POST") {
    writeSettingsPatch({ brain: { antiCliche: { ...DEFAULT_ANTI_CLICHE } } });
    return sendJson(res, 200, buildBrainSnapshot());
  }

  // 10. Emotion & Proactive 4-Gate
  if (p === "/api/cognita/emotion") {
    if (req.method === "GET") return sendJson(res, 200, { ok: true, emotion: readEmotion() });
    if (req.method === "POST") {
      const body = await parseBody(req, readBody);
      const saved = body.reset ? writeEmotion(EMOTION_BASE) : writeEmotion(body.v || body);
      return sendJson(res, 200, { ok: true, emotion: saved });
    }
  }

  if (p === "/api/cognita/proactive/check" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, ...evaluateProactiveGates() });
  }

  if (p === "/api/cognita/proactive/test" && req.method === "POST") {
    const diag = evaluateProactiveGates();
    const emo = readEmotion();
    const loops = readJsonSafe(FILES.openLoops, []).filter((l) => l.status === "open").slice(0, 3);
    const personaText = readPersonaCached();
    const dom = getDominantMood(emo.v);
    try {
      const llm = await callCognitaLlm("main", [
        { role: "system", content: `${personaText}\n现在是你想主动给主人小柒发一条私聊消息。主导情绪：${EMOTION_LABELS[dom]} (${Math.round(emo.v[dom])}/100)。${loops.length ? `未了结约定：${loops.map((l) => l.text).join("；")}` : ""}\n请发一条自然、简短、不空洞的主动消息（1~2句话）。` },
        { role: "user", content: "生成一条主动开口的消息。" },
      ], authCtx, { maxTokens: 200 });
      const todayStr = new Date().toISOString().slice(0, 10);
      const curPro = readJsonSafe(FILES.proactive, { today: todayStr, countToday: 0, lastAt: 0 });
      writeJsonSafe(FILES.proactive, { today: todayStr, countToday: (curPro.today === todayStr ? curPro.countToday : 0) + 1, lastAt: Date.now() });
      return sendJson(res, 200, { ok: true, message: llm.content, diag, sticker: pickStickerForMood(dom) });
    } catch (e) {
      return sendJson(res, 502, { error: e.message || "试跑主动消息失败" });
    }
  }

  // 11. Simulated Phone (Journal / Real Web Search / Reader / AI Moment)
  if (p === "/api/cognita/phone/journal" && req.method === "GET") {
    const doc = readJsonSafe(FILES.journal, { v: 1, entries: [] });
    return sendJson(res, 200, { ok: true, entries: (doc.entries || []).slice(-60).reverse() });
  }

  if (p === "/api/cognita/phone/search" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const query = String(body.query || "").trim();
    if (!query) return sendJson(res, 400, { error: "请输入搜索词" });
    try {
      const results = await webSearchBing(query);
      const summaryText = results.slice(0, 3).map((x) => `${x.title}：${x.snippet}`).join("；");
      appendJournalEntry({
        kind: "search",
        by: "user",
        title: `搜索：${query}`,
        text: `在手机浏览器搜了「${query}」，了解到：${summaryText || "暂无摘要"}`,
        query,
        url: results[0]?.url || "",
      });
      return sendJson(res, 200, { ok: true, query, results });
    } catch (e) {
      return sendJson(res, 502, { error: e.message || "联网搜索失败" });
    }
  }

  if (p === "/api/cognita/phone/browse" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const targetUrl = String(body.url || "").trim();
    if (!/^https?:\/\//i.test(targetUrl)) return sendJson(res, 400, { error: "仅支持 http/https 网址" });
    try {
      const r = await fetch(targetUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36" },
        signal: AbortSignal.timeout(10000),
      });
      const html = await r.text();
      const titleM = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleM ? stripTags(titleM[1]).slice(0, 80) : targetUrl;
      const content = stripTags(html).slice(0, 1400);
      const entry = appendJournalEntry({ kind: "browse", by: "user", title, text: `看了《${title}》：${content.slice(0, 420)}`, url: targetUrl });
      return sendJson(res, 200, { ok: true, title, url: targetUrl, content, entry });
    } catch (e) {
      return sendJson(res, 502, { error: e.message || "读取网页失败" });
    }
  }

  if (p === "/api/cognita/phone/moment" && req.method === "POST") {
    const emo = readEmotion();
    const dom = getDominantMood(emo.v);
    const journal = readJsonSafe(FILES.journal, { entries: [] });
    const recentBrowse = (journal.entries || []).slice(-3).map((e) => e.title || e.text.slice(0, 40)).join("；");
    const personaText = readPersonaCached();
    try {
      const llm = await callCognitaLlm("main", [
        { role: "system", content: `${personaText}\n请以小鲸鱼的口吻发一条简短的 QQ 空间/动态说说（30~90字，带点想主人或刚刚看手机的小情绪，不要加引号或标签）。主导情绪：${EMOTION_LABELS[dom]}。${recentBrowse ? `最近刚在手机看过：${recentBrowse}` : ""}` },
        { role: "user", content: "发一条此刻的动态说说。" },
      ], authCtx, { maxTokens: 180 });
      const st = pickStickerForMood(dom);
      const entry = appendJournalEntry({ kind: "moment", by: "ai", text: llm.content || "唔……主人怎么还不来找我呀。", mood: dom, sticker: st?.url || "" });
      return sendJson(res, 200, { ok: true, entry });
    } catch (e) {
      return sendJson(res, 502, { error: e.message || "生成动态失败" });
    }
  }

  if (p === "/api/cognita/phone/like" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const at = Number(body.at);
    const doc = readJsonSafe(FILES.journal, { v: 1, entries: [] });
    const ent = (doc.entries || []).find((e) => Number(e.at) === at);
    if (ent) {
      ent.liked = !ent.liked;
      ent.likes = Math.max(0, Number(ent.likes || 0) + (ent.liked ? 1 : -1));
      writeJsonSafe(FILES.journal, doc);
    }
    return sendJson(res, 200, { ok: true, entry: ent || null });
  }

  // 12. Backup List, Create, One-Click Restore & Manual Read-Only Re-Migration
  if (p === "/api/cognita/backups" && req.method === "GET") {
    let items = [];
    try {
      const files = fs.readdirSync(DIRS.backup).filter((f) => f.endsWith(".json")).sort().reverse();
      items = files.slice(0, 30).map((file) => {
        const full = path.join(DIRS.backup, file);
        const st = fs.statSync(full);
        let meta = {};
        try { meta = JSON.parse(fs.readFileSync(full, "utf8")); } catch {}
        return {
          file,
          sizeKb: +(st.size / 1024).toFixed(1),
          at: Number(meta.at || st.mtimeMs || 0),
          eventsCount: Number(meta.eventsCount || 0),
          beliefsCount: Array.isArray(meta.beliefs) ? meta.beliefs.length : 0,
          loopsCount: Array.isArray(meta.openLoops) ? meta.openLoops.length : 0,
        };
      });
    } catch {}
    return sendJson(res, 200, { ok: true, items });
  }

  if (p === "/api/cognita/backup" && req.method === "POST") {
    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const snap = {
      at: Date.now(),
      settings: readSettings(),
      emotion: readEmotion(),
      beliefs: readJsonSafe(FILES.beliefs, []),
      openLoops: readJsonSafe(FILES.openLoops, []),
      journal: readJsonSafe(FILES.journal, { entries: [] }),
      eventsCount: getActiveEvents().length,
    };
    const file = `cognita-backup-${ts}.json`;
    writeJsonSafe(path.join(DIRS.backup, file), snap);
    return sendJson(res, 200, { ok: true, file });
  }

  if (p === "/api/cognita/backup/restore" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const file = path.basename(String(body.file || "").trim());
    if (!file || !file.endsWith(".json")) return sendJson(res, 400, { error: "无效备份文件名" });
    const full = path.join(DIRS.backup, file);
    if (!full.startsWith(path.resolve(DIRS.backup)) || !fs.existsSync(full)) {
      return sendJson(res, 404, { error: "备份文件不存在" });
    }
    const snap = readJsonSafe(full, null);
    if (!snap || typeof snap !== "object") return sendJson(res, 400, { error: "备份文件已损坏" });
    // Safety pre-restore snapshot
    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const safetyBackup = `pre-restore-${ts}.json`;
    writeJsonSafe(path.join(DIRS.backup, safetyBackup), {
      at: Date.now(),
      settings: readSettings(),
      emotion: readEmotion(),
      beliefs: readJsonSafe(FILES.beliefs, []),
      openLoops: readJsonSafe(FILES.openLoops, []),
      journal: readJsonSafe(FILES.journal, { entries: [] }),
      eventsCount: getActiveEvents().length,
    });
    if (Array.isArray(snap.beliefs)) writeJsonSafe(FILES.beliefs, snap.beliefs);
    if (Array.isArray(snap.openLoops)) writeJsonSafe(FILES.openLoops, snap.openLoops);
    if (snap.journal && typeof snap.journal === "object") writeJsonSafe(FILES.journal, snap.journal);
    if (snap.emotion && typeof snap.emotion === "object") writeJsonSafe(FILES.emotion, snap.emotion);
    if (body.restoreSettings === true && snap.settings && typeof snap.settings === "object") {
      writeSettingsPatch(snap.settings);
    }
    auditLog("backup", "restore", file, `safety=${safetyBackup}`);
    return sendJson(res, 200, { ok: true, restored: file, safetyBackup });
  }

  if (p === "/api/cognita/migrate" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const rec = migrateFromExternalCognita(Boolean(body.force));
    return sendJson(res, 200, { ok: true, migration: rec });
  }

  // 13. Phase 2 — Skills & 6-Dim Action Authorization (§08, §08.5, §09)
  if (p === "/api/cognita/skills" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, ...p2.listSkills(), grants: p2.loadGrants() });
  }
  if (p === "/api/cognita/skills" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    return sendJson(res, 200, p2.upsertSkill(body));
  }
  if (p.startsWith("/api/cognita/skills/") && p.endsWith("/run") && req.method === "POST") {
    const kid = decodeURIComponent(p.slice("/api/cognita/skills/".length, -"/run".length));
    const body = await parseBody(req, readBody);
    return sendJson(res, 200, await p2.checkAndRunSkill(kid, body));
  }
  if (p.startsWith("/api/cognita/skills/") && p.endsWith("/rollback") && req.method === "POST") {
    const kid = decodeURIComponent(p.slice("/api/cognita/skills/".length, -"/rollback".length));
    return sendJson(res, 200, p2.rollbackSkill(kid));
  }
  if (p.startsWith("/api/cognita/skills/") && p.endsWith("/status") && req.method === "POST") {
    const kid = decodeURIComponent(p.slice("/api/cognita/skills/".length, -"/status".length));
    const body = await parseBody(req, readBody);
    return sendJson(res, 200, p2.setSkillStatus(kid, body.status || "active"));
  }
  if (p === "/api/cognita/auth/grants" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, grants: p2.loadGrants() });
  }
  if (p === "/api/cognita/auth/grant" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    return sendJson(res, 200, p2.grantAuth(body));
  }
  if (p === "/api/cognita/auth/revoke" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    return sendJson(res, 200, p2.revokeGrant(body.gid));
  }

  // 14. Phase 2 — Learning Reflection Loop (§13, §18.8)
  if (p === "/api/cognita/learn" && req.method === "GET") {
    return sendJson(res, 200, p2.listLearn());
  }
  if (p === "/api/cognita/learn/reflect" && req.method === "POST") {
    return sendJson(res, 200, p2.reflectLearn());
  }
  if (p === "/api/cognita/learn/deep-reflect" && req.method === "POST") {
    return sendJson(res, 200, await p2.deepReflectLearn());
  }
  if (p.startsWith("/api/cognita/learn/") && p.endsWith("/revoke") && req.method === "POST") {
    const cid = decodeURIComponent(p.slice("/api/cognita/learn/".length, -"/revoke".length));
    const body = await parseBody(req, readBody);
    return sendJson(res, 200, p2.revokeLearn(cid, body));
  }
  if (p.startsWith("/api/cognita/learn/") && p.endsWith("/approve") && req.method === "POST") {
    const cid = decodeURIComponent(p.slice("/api/cognita/learn/".length, -"/approve".length));
    return sendJson(res, 200, p2.approveLearn(cid));
  }
  if (p.startsWith("/api/cognita/learn/") && p.endsWith("/reject") && req.method === "POST") {
    const cid = decodeURIComponent(p.slice("/api/cognita/learn/".length, -"/reject".length));
    const body = await parseBody(req, readBody);
    return sendJson(res, 200, p2.rejectLearn(cid, body.reason));
  }

  // 15. Phase 2 — QQ OneBot Bridge (§14)
  if (p === "/api/cognita/bridge/status" && req.method === "GET") {
    return sendJson(res, 200, p2.bridgeStatus());
  }
  if (p === "/api/cognita/bridge/start" && req.method === "POST") {
    return sendJson(res, 200, p2.bridgeStart());
  }
  if (p === "/api/cognita/bridge/stop" && req.method === "POST") {
    return sendJson(res, 200, p2.bridgeStop());
  }
  if (p === "/api/cognita/bridge/test" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const ok = p2.bridgeSend(body.type || "private", body.targetId, body.text || "小鲸鱼测试消息~");
    return sendJson(res, ok ? 200 : 400, ok ? { ok: true } : { ok: false, error: "QQ 桥接未连接，请先点击「连接 QQ」" });
  }

  // 16. Phase 2 — Local Companion Services & Breeze TTS 2
  if (p === "/api/cognita/services/status" && req.method === "GET") {
    return sendJson(res, 200, await p2.servicesStatus());
  }
  if (p === "/api/cognita/services/start" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    return sendJson(res, 200, p2.serviceStart(body.id));
  }
  if (p === "/api/cognita/services/stop" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    return sendJson(res, 200, p2.serviceStop(body.id));
  }
  if (p === "/api/cognita/services/open" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    return sendJson(res, 200, p2.serviceOpenFolder(body.id));
  }
  if (p === "/api/cognita/tts/speak" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const r = await p2.speakTts(body.text, body.voice);
    if (!r.ok) return sendJson(res, 503, { ok: false, fallbackBrowser: Boolean(r.fallbackBrowser), error: r.error });
    res.writeHead(200, { "Content-Type": r.contentType || "audio/wav", "Content-Length": r.buffer.length });
    return res.end(r.buffer);
  }

  // 17. Phase 2 — Audit & 9-Metric Health (§18.9)
  if (p === "/api/cognita/audit" && req.method === "GET") {
    const settings = readSettings();
    const usedBytes = dirSizeBytes(COGNITA_DIR);
    const quotaBytes = Math.max(1, Number(settings.quotaGb || 20)) * 1024 * 1024 * 1024;
    const beliefs = readJsonSafe(FILES.beliefs, []);
    const baseStats = {
      eventsCount: getActiveEvents().length,
      beliefsPending: beliefs.filter((b) => b.status === "pending").length,
      quotaPct: +(usedBytes / quotaBytes * 100).toFixed(3),
    };
    return sendJson(res, 200, await p2.getAuditAndHealth(baseStats));
  }

  if (p === "/api/cognita/maintenance/optimize" && req.method === "POST") {
    return sendJson(res, 200, runBackendMaintenance());
  }

  return sendJson(res, 404, { error: "cognita_route_not_found" });
}

// Auto-start Cognita autonomous loops + QQ Bridge on server boot (without waiting for first UI visit)
setTimeout(() => {
  try {
    ensureBootstrapped();
    startAutonomousLoops();
    if (readSettings().qq?.autoReply !== false) {
      getPhase2().bridgeStart();
    }
  } catch {}
}, 3000).unref();

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.once(sig, () => {
    try { if (dbSingleton) dbSingleton.checkpointAndOptimize(); } catch {}
  });
}
