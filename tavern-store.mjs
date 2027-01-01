/* ==========================================================================
   Standalone Built-In Tavern Local Store & REST API (tavern-store.mjs — v21)
   - Full PNG tEXt / iTXt / zTXt Character Card V2/V3 codec & CRC32 writer
   - Character Import (PNG/JSON with embedded worldbook, regex & helper scripts),
     Create, Clone, Delete, Export
   - Multi-World Info CRUD, JSONL Chats CRUD, Presets + Auto-Prune Backup Vault
   - 星忆档案 Memory Store, 星绘工坊 Image Gen Proxy, 星轨控台 Synth Alert Sounds
   ========================================================================== */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { spawn, execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

let vectorChild = null;
let vectorStarting = false;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TAVERN_DIR = path.join(__dirname, "data", "tavern");
const AUDIO_DIR = path.join(__dirname, "public", "audio", "tavern");
const DIRS = {
  presets: path.join(TAVERN_DIR, "OpenAI Settings"),
  characters: path.join(TAVERN_DIR, "characters"),
  worlds: path.join(TAVERN_DIR, "worlds"),
  chats: path.join(TAVERN_DIR, "chats"),
  quickReplies: path.join(TAVERN_DIR, "QuickReplies"),
  userAvatars: path.join(TAVERN_DIR, "User Avatars"),
  memory: path.join(TAVERN_DIR, "memory"),
  status: path.join(TAVERN_DIR, "status"),
  backups: path.join(TAVERN_DIR, "backups"),
  generated: path.join(TAVERN_DIR, "generated"),
};
const STATE_FILE = path.join(TAVERN_DIR, "tavern-state.json");
const ST_SETTINGS_FILE = path.join(TAVERN_DIR, "st-settings.json");
const BACKUP_INDEX_FILE = path.join(DIRS.backups, "_index.json");

function ensureDirs() {
  fs.mkdirSync(TAVERN_DIR, { recursive: true });
  for (const d of Object.values(DIRS)) fs.mkdirSync(d, { recursive: true });
}

function safeName(name) {
  return path.basename(String(name || "")).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
}

function safeDecode(s) {
  try { return decodeURIComponent(String(s || "")); } catch { return String(s || ""); }
}

function writeFileAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp.${process.pid}.${Math.random().toString(36).slice(2, 6)}`;
  try {
    fs.writeFileSync(tmp, content, "utf8");
    fs.renameSync(tmp, file);
  } catch {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
    fs.writeFileSync(file, content, "utf8");
  }
}

function readJsonFileSafe(file, fallback = null) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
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

/* ---------------- CRC32 & PNG Character Card V2/V3 Codec ---------------- */

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createPlaceholderPng(r = 30, g = 45, b = 82) {
  const w = 128;
  const h = 160;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0;
    const t = y / h;
    const rr = Math.min(255, Math.round(r + t * 22));
    const gg = Math.min(255, Math.round(g + t * 34));
    const bb = Math.min(255, Math.round(b + t * 48));
    for (let x = 0; x < w; x++) {
      const p = row + 1 + x * 3;
      raw[p] = rr;
      raw[p + 1] = gg;
      raw[p + 2] = bb;
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", idat),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function readPngChara(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 8 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    return null;
  }
  let pos = 8;
  let foundV3 = null;
  let foundV2 = null;

  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const dataStart = pos + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.length) break;

    if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
      const chunk = buf.subarray(dataStart, dataEnd);
      const nul = chunk.indexOf(0);
      if (nul > 0) {
        const kw = chunk.toString("latin1", 0, nul).toLowerCase();
        if (kw === "ccv3" || kw === "chara") {
          try {
            let textVal = "";
            if (type === "tEXt") {
              textVal = chunk.toString("latin1", nul + 1);
            } else if (type === "zTXt") {
              textVal = zlib.inflateSync(chunk.subarray(nul + 2)).toString("latin1");
            } else if (type === "iTXt") {
              const compFlag = chunk[nul + 1];
              let p = nul + 3;
              const langEnd = chunk.indexOf(0, p);
              p = langEnd >= 0 ? langEnd + 1 : p;
              const transEnd = chunk.indexOf(0, p);
              p = transEnd >= 0 ? transEnd + 1 : p;
              const raw = chunk.subarray(p);
              textVal = compFlag ? zlib.inflateSync(raw).toString("utf8") : raw.toString("utf8");
            }
            const decoded = Buffer.from(textVal.trim(), "base64").toString("utf8");
            const obj = JSON.parse(decoded);
            if (kw === "ccv3") foundV3 = obj;
            else foundV2 = obj;
          } catch {}
        }
      }
    }
    pos = dataEnd + 4;
    if (type === "IEND") break;
  }
  return foundV3 || foundV2;
}

function makeTextChunk(keyword, base64Text) {
  const kwBuf = Buffer.from(keyword, "latin1");
  const txtBuf = Buffer.from(base64Text, "latin1");
  const data = Buffer.concat([kwBuf, Buffer.from([0]), txtBuf]);
  return makePngChunk("tEXt", data);
}

function writePngChara(filePath, cardObj) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 8 || buf[0] !== 0x89 || buf[1] !== 0x50) {
    throw new Error("Invalid PNG file");
  }
  const b64 = Buffer.from(JSON.stringify(cardObj), "utf8").toString("base64");
  const newCharaChunk = makeTextChunk("chara", b64);

  const parts = [buf.subarray(0, 8)];
  let pos = 8;
  let inserted = false;

  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const chunkEnd = pos + 12 + len;
    if (chunkEnd > buf.length) break;

    let skip = false;
    if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
      const chunk = buf.subarray(pos + 8, pos + 8 + len);
      const nul = chunk.indexOf(0);
      if (nul > 0) {
        const kw = chunk.toString("latin1", 0, nul).toLowerCase();
        if (kw === "chara" || kw === "ccv3") skip = true;
      }
    }
    if (type === "IEND" && !inserted) {
      parts.push(newCharaChunk);
      inserted = true;
    }
    if (!skip) parts.push(buf.subarray(pos, chunkEnd));
    pos = chunkEnd;
  }
  if (!inserted) parts.push(newCharaChunk);
  fs.writeFileSync(filePath, Buffer.concat(parts));
}

function countHelperScripts(helperObj) {
  if (!helperObj) return 0;
  if (Array.isArray(helperObj)) return helperObj.length;
  if (typeof helperObj === "object") {
    if (Array.isArray(helperObj.scripts)) return helperObj.scripts.length;
    return Object.keys(helperObj).length;
  }
  return 0;
}

function normalizeCharCard(raw, fileName) {
  const d = raw?.data && typeof raw.data === "object" ? raw.data : raw || {};
  const ext = d.extensions || raw?.extensions || {};
  const book = d.character_book || raw?.character_book || null;
  const fallbackName = fileName.replace(/\.png$/i, "");
  const regexScripts = Array.isArray(ext.regex_scripts) ? ext.regex_scripts : [];
  const helperScripts = ext.tavern_helper || ext.js_slash_runner || ext.scripts || null;
  const extraWorlds = Array.isArray(ext.extra_worlds) ? ext.extra_worlds : [];

  return {
    file: fileName,
    avatar: `/api/tavern/avatar/characters/${encodeURIComponent(fileName)}`,
    name: d.name || raw?.name || fallbackName,
    description: d.description ?? raw?.description ?? "",
    personality: d.personality ?? raw?.personality ?? "",
    scenario: d.scenario ?? raw?.scenario ?? "",
    first_mes: d.first_mes ?? raw?.first_mes ?? "",
    mes_example: d.mes_example ?? raw?.mes_example ?? "",
    creator_notes: d.creator_notes ?? raw?.creator_notes ?? "",
    system_prompt: d.system_prompt ?? "",
    post_history_instructions: d.post_history_instructions ?? "",
    alternate_greetings: Array.isArray(d.alternate_greetings) ? d.alternate_greetings : [],
    tags: Array.isArray(d.tags) ? d.tags : [],
    world: ext.world || "",
    extra_worlds: extraWorlds,
    regex_scripts: regexScripts,
    helper_scripts: helperScripts,
    character_book: book,
    _raw: raw || { spec: "chara_card_v2", spec_version: "2.0", data: {} },
  };
}

/* ---------------- Built-in Original Starlight / Arcana Plugin Defaults ---------------- */

function defaultPluginsList() {
  return [
    {
      id: "hakimi-assistant",
      name: "哈基米助手",
      icon: "🐱",
      builtin: true,
      enabled: true,
      desc: "HTML/CSS/JS 前端状态栏沙箱、Slash 命令引擎、宏变量读写与角色卡内嵌脚本兼容",
    },
    {
      id: "hakimi-painter",
      name: "星绘工坊",
      icon: "✦",
      builtin: true,
      enabled: true,
      desc: "StarCanvas 剧情分镜导演、多引擎生图路由与角色形象锁定卡",
    },
    {
      id: "hakimi-chronicle",
      name: "星忆档案",
      icon: "◈",
      builtin: true,
      enabled: true,
      desc: "Arcana Vault 故事时间轴、人物羁绊、四象限世界账簿与本地向量检索",
    },
    {
      id: "hakimi-toolbox",
      name: "星轨控台",
      icon: "❖",
      builtin: true,
      enabled: true,
      desc: "Rail Ops 原创合成声效、异常熔断重试、对话楼层检视台与预设时空快照",
    },
  ];
}

function defaultPainterConfig() {
  return {
    enabled: true,
    autoIllustrate: false,
    maxPerTurn: 1,
    aspectMode: "auto", // auto | portrait | landscape
    channel: "openai", // comfyui | novelai | openai
    comfyUrl: "http://127.0.0.1:8188",
    comfyMode: "simple", // simple | workflow
    comfyCheckpoint: "",
    comfySteps: 28,
    comfyCfg: 6.5,
    comfyWorkflows: [{ id: "default", name: "默认工作流", json: "", aspectMode: "auto", naturalLang: true }],
    comfyActiveWorkflow: "default",
    naiEndpoints: [{ id: "official", name: "NovelAI 官方", url: "https://image.novelai.net/ai/generate-image", key: "", concurrency: 1 }],
    naiPresets: [{
      id: "default",
      name: "赛璐璐默认",
      endpointId: "official",
      model: "nai-diffusion-4-5-full",
      artistTags: "masterpiece, best quality, anime style",
      negativeTags: "lowres, bad anatomy, bad hands, text, error",
      steps: 28,
      scale: 5.5,
      naturalLang: true,
      aspectMode: "auto",
    }],
    naiActivePreset: "default",
    openaiBaseUrl: "http://127.0.0.1:8787/v1",
    openaiApiKey: "",
    openaiModel: "gemini-nano-banana-3",
    openaiSize: "1024x1024",
    globalAnchors: [],
    chatAnchors: {}, // charKey -> [{ name, tags, history: [] }]
  };
}

function defaultRuntimeFolders() {
  return [
    {
      id: "surfcore",
      name: "Surfcore 向量引擎 (推荐 · Ollama v0.40.13 · bge-m3)",
      path: "F:\\yy\\Cognita\\models\\记忆\\surfcore-embedding-runtime",
      modelsSubdir: "ollama-models",
      model: "bge-m3",
      builtin: true,
    },
    {
      id: "jiyi",
      name: "Jiyi 本地向量引擎 (Ollama v0.40.3 · bge-m3)",
      path: "E:\\AI\\mc1\\1\\jiyi",
      modelsSubdir: "models",
      model: "bge-m3",
      builtin: true,
    },
  ];
}

function defaultChronicleConfig() {
  return {
    enabled: true,
    autoSummaryEnabled: true,
    summaryOnlyMode: false,
    keepRecent: 3,
    verbosity: "detailed", // detailed | concise
    leafBatchThreshold: 12,
    leafKeepRecent: 3,
    resummaryThreshold: 6,
    higherResummaryThreshold: 3,
    recentResolvedPlansCount: 5,
    excludedChars: [],
    excludedWorldNames: [],
    excludedWorldInfoPatterns: ["\\[mvu[\\s\\S]*?\\]"],
    channels: [],
    assignments: {
      summary: "",
      summaryKey: "",
      summaryModel: "",
      resummary: "",
      resummaryKey: "",
      resummaryModel: "",
    },
    prompts: {
      summary: "",
      resummary: "",
      resummary2: "",
      jailbreak: "",
      timeTag: "",
      queryRewrite: "",
    },
    injection: {
      sceneFocus: true,
      lifeDetails: true,
      protagonist: true,
      npcs: true,
      npcAffinity: true,
      items: true,
      scenes: true,
      knowledge: true,
    },
    vector: {
      enabled: false,
      activeRuntimeFolder: "surfcore",
      runtimeFolders: defaultRuntimeFolders(),
      embedding: { url: "http://127.0.0.1:11434/v1", key: "ollama", model: "bge-m3", timeoutSec: 15, retries: 1 },
      rerank: { url: "", key: "", model: "", timeoutSec: 20, retries: 1 },
      queryRewrite: { useRelay: true, url: "http://127.0.0.1:8787/v1", key: "", model: "", timeoutSec: 60, retries: 1 },
      queryRewriteMaxTokens: 8192,
      recall: {
        injectionDepth: 2,
        rerankCandidates: 20,
        embeddingThreshold: 0.72,
        rerankThreshold: 0.85,
        fullTextCount: 2,
        finalRecallCount: 5,
        minAiFloors: 0,
      },
    },
  };
}

function defaultToolboxConfig() {
  return {
    soundEnabled: false,
    soundSource: "builtin", // builtin | url
    soundFile: "synth:star-chime",
    soundUrl: "",
    soundVolume: 0.7,
    retryOnError: true,
    retryOnBlacklist: false,
    maxRetries: 3,
    blacklistRules: "HTTP 503\n504\n/bad gateway/i\n/^\\s*$/",
    doubleClickEdit: false,
    tripleClickEdit: false,
    quickEditAfterDelete: true,
    floorManagerEnabled: true,
    backupAutoPrune: true,
    backupRetentionLimit: 200,
  };
}

function defaultStateFromST() {
  let st = {};
  try {
    if (fs.existsSync(ST_SETTINGS_FILE)) {
      st = JSON.parse(fs.readFileSync(ST_SETTINGS_FILE, "utf8"));
    }
  } catch {}

  const personasMap = st.power_user?.personas || {};
  const personaDescs = st.power_user?.persona_descriptions || {};
  const personas = Object.entries(personasMap).map(([avatarFile, name]) => ({
    id: avatarFile,
    name: String(name || "User"),
    avatar: `/api/tavern/avatar/user/${encodeURIComponent(avatarFile)}`,
    description: personaDescs[avatarFile]?.description || "",
  }));
  if (!personas.length) {
    personas.push({ id: "user-default", name: "User", avatar: "", description: "" });
  }

  const regexScripts = Array.isArray(st.extension_settings?.regex) ? st.extension_settings.regex : [];

  return {
    activePreset: st.oai_settings?.preset_settings_openai || "",
    activeChar: "image.png",
    activePersonaId: st.power_user?.default_persona || personas[0]?.id || "",
    personas,
    regexScripts,
    assistant: {
      enabled: true,
      renderHtmlIframe: true,
      slashCommands: true,
      macros: true,
      thinkFold: true,
    },
    statusHud: {
      autoSync: true,
      apiKey: "",
      model: "",
    },
    painter: defaultPainterConfig(),
    chronicle: defaultChronicleConfig(),
    toolbox: defaultToolboxConfig(),
    presetFavorites: {},
    plugins: defaultPluginsList(),
    connection: {
      apiMode: "relay", // relay | custom
      model: "",
      apiKey: "",
      stream: true,
      customProvider: "deepseek",
      customProtocol: "openai", // openai | anthropic
      customBaseUrl: "",
      customApiKey: "",
      customModel: "",
      customHeaders: "",
      customRoles: {
        main: { model: "", url: "", key: "" },
        status: { model: "", url: "", key: "" },
        summary: { model: "", url: "", key: "" },
        resummary: { model: "", url: "", key: "" },
        embed: { model: "bge-m3", url: "", key: "" },
      },
    },
  };
}

function migrateState(cur) {
  let changed = false;
  const targetPlugins = defaultPluginsList();
  const hasKnown = Array.isArray(cur.plugins) && cur.plugins.some((p) => p.id === "hakimi-assistant");
  if (!hasKnown) {
    cur.plugins = targetPlugins;
    changed = true;
  } else {
    for (const tp of targetPlugins) {
      const existing = cur.plugins.find((p) => p.id === tp.id);
      if (!existing) {
        cur.plugins.push(tp);
        changed = true;
      } else if (existing.name !== tp.name || existing.icon !== tp.icon || existing.desc !== tp.desc) {
        existing.name = tp.name;
        existing.icon = tp.icon;
        existing.desc = tp.desc;
        changed = true;
      }
    }
  }
  if (!cur.painter) { cur.painter = defaultPainterConfig(); changed = true; }
  if (!cur.chronicle || !cur.chronicle.injection || !cur.chronicle.vector || !Array.isArray(cur.chronicle.vector.runtimeFolders)) {
    const defC = defaultChronicleConfig();
    cur.chronicle = {
      ...defC,
      ...(cur.chronicle || {}),
      injection: { ...defC.injection, ...(cur.chronicle?.injection || {}) },
      prompts: { ...defC.prompts, ...(cur.chronicle?.prompts || {}) },
      assignments: { ...defC.assignments, ...(cur.chronicle?.assignments || {}) },
      vector: {
        ...defC.vector,
        ...(cur.chronicle?.vector || {}),
        activeRuntimeFolder: cur.chronicle?.vector?.activeRuntimeFolder || "surfcore",
        runtimeFolders: Array.isArray(cur.chronicle?.vector?.runtimeFolders) && cur.chronicle.vector.runtimeFolders.length
          ? cur.chronicle.vector.runtimeFolders
          : defaultRuntimeFolders(),
        embedding: { ...defC.vector.embedding, ...(cur.chronicle?.vector?.embedding || {}) },
        rerank: { ...defC.vector.rerank, ...(cur.chronicle?.vector?.rerank || {}) },
        queryRewrite: { ...defC.vector.queryRewrite, ...(cur.chronicle?.vector?.queryRewrite || {}) },
        recall: { ...defC.vector.recall, ...(cur.chronicle?.vector?.recall || {}) },
      },
    };
    changed = true;
  }
  if (!cur.statusHud) { cur.statusHud = { autoSync: true, apiKey: "", model: "" }; changed = true; }
  const defRoles = {
    main: { model: "", url: "", key: "" },
    status: { model: "", url: "", key: "" },
    summary: { model: "", url: "", key: "" },
    resummary: { model: "", url: "", key: "" },
    embed: { model: "bge-m3", url: "", key: "" },
  };
  if (!cur.connection) {
    cur.connection = {
      apiMode: "relay", model: "", apiKey: "", stream: true,
      customProvider: "deepseek", customProtocol: "openai",
      customBaseUrl: "", customApiKey: "", customModel: "", customHeaders: "",
      customRoles: defRoles,
    };
    changed = true;
  } else {
    if (cur.connection.apiMode !== "relay" && cur.connection.apiMode !== "custom") { cur.connection.apiMode = "relay"; changed = true; }
    if (cur.connection.customProvider === undefined) { cur.connection.customProvider = "deepseek"; changed = true; }
    if (cur.connection.customProtocol !== "openai" && cur.connection.customProtocol !== "anthropic") { cur.connection.customProtocol = "openai"; changed = true; }
    if (cur.connection.customBaseUrl === undefined) { cur.connection.customBaseUrl = ""; changed = true; }
    if (cur.connection.customApiKey === undefined) { cur.connection.customApiKey = ""; changed = true; }
    if (cur.connection.customModel === undefined) { cur.connection.customModel = ""; changed = true; }
    if (cur.connection.customHeaders === undefined) { cur.connection.customHeaders = ""; changed = true; }
    if (!cur.connection.customRoles || typeof cur.connection.customRoles !== "object") {
      cur.connection.customRoles = defRoles;
      changed = true;
    } else {
      for (const rk of Object.keys(defRoles)) {
        if (!cur.connection.customRoles[rk]) { cur.connection.customRoles[rk] = { ...defRoles[rk] }; changed = true; }
      }
    }
  }
  if ("stSourcePath" in cur) { delete cur.stSourcePath; changed = true; }
  if (!cur.toolbox) {
    cur.toolbox = defaultToolboxConfig();
    changed = true;
  } else {
    const sf = String(cur.toolbox.soundFile || "");
    const isSynth = sf.startsWith("synth:");
    const customExists = sf && !isSynth && fs.existsSync(path.join(AUDIO_DIR, safeName(sf)));
    if (!sf || (!isSynth && !customExists)) {
      cur.toolbox.soundFile = "synth:star-chime";
      changed = true;
    }
  }
  if (!cur.presetFavorites) { cur.presetFavorites = {}; changed = true; }
  return { state: cur, changed };
}

function readState() {
  ensureDirs();
  if (!fs.existsSync(STATE_FILE)) {
    const init = defaultStateFromST();
    fs.writeFileSync(STATE_FILE, JSON.stringify(init, null, 2), "utf8");
    return init;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    const { state, changed } = migrateState(raw);
    if (changed) writeState(state);
    return state;
  } catch {
    return defaultStateFromST();
  }
}

function writeState(next) {
  ensureDirs();
  writeFileAtomic(STATE_FILE, JSON.stringify(next, null, 2));
}

/* ---------------- Memory Store (星忆档案) ---------------- */

function defaultMemoryDoc(charKey) {
  return {
    charKey,
    updatedAt: Date.now(),
    protagonist: { gender: "", age: "", identity: "", appearance: "", outfit: "", condition: "" },
    sceneFocus: { situation: "", participants: [], tension: "", pendingBeat: "" },
    summaries: [], // { id, floorFrom, floorTo, timeAnchor, level: 0|1|2|3, mode, content, rawText, children: [], createdAt }
    npcs: [],      // { id, name, tier, relation, appearance, outfit, condition, status, follow, innerAffection, outerAttitude, affectionNote, knownAboutUser: [] }
    items: [],     // { id, name, owner, qty, carried, location, desc, log }
    scenes: [],    // { id, region, location, subLocation, active, note }
    plans: [],     // { id, title, detail, resolved, createdAt }
    lifestyle: [], // { id, person, note }
    vectors: [],   // { id, label, text, rawText, embedding: [] }
  };
}

function readMemory(charKey) {
  ensureDirs();
  const safe = safeName(charKey || "default");
  const file = path.join(DIRS.memory, `${safe}.json`);
  if (!fs.existsSync(file)) return defaultMemoryDoc(safe);
  try {
    return { ...defaultMemoryDoc(safe), ...JSON.parse(fs.readFileSync(file, "utf8")) };
  } catch {
    return defaultMemoryDoc(safe);
  }
}

function writeMemory(charKey, doc) {
  ensureDirs();
  const safe = safeName(charKey || "default");
  const file = path.join(DIRS.memory, `${safe}.json`);
  const next = { ...defaultMemoryDoc(safe), ...doc, charKey: safe, updatedAt: Date.now() };
  writeFileAtomic(file, JSON.stringify(next, null, 2));
  return next;
}

/* ---------------- Dedicated 16-Field Character Status Store ---------------- */

function defaultStatusDoc(charKey) {
  const isSuwan = String(charKey || "").includes("苏皖");
  if (isSuwan) {
    return {
      charKey,
      updatedAt: Date.now(),
      time: "2024年12月2日 晚上",
      location: "小柒的出租屋 · 卧室",
      action: "跪坐在床前的木地板上，双手平放在膝前，脊背挺得笔直",
      expression: "侧脸微微泛红，唇线抿紧，眼尾微挑目光冰冷审视",
      tone: "低缓平静、字字锋利带刺",
      mood: "死死压抑的屈辱、冷酷记仇与一丝危险的审视",
      top: "黑色长袖女仆装上衣，白色蕾丝领口，领前系黑色缎带",
      bottom: "黑色及膝女仆裙，外罩白色荷叶边围裙，腰后系白色蝴蝶结",
      underwear: "白色简约文胸；白色棉质内裤",
      socks: "黑色过膝袜",
      shoes: "黑色玛丽珍皮鞋整齐摆在卧室门口，此刻光脚跪在木地板上",
      accessories: "白色蕾丝发箍；贴身藏在衣领内的一枚旧玉坠（刻有“皖”字，她从不示人）",
      affection: -90,
      yandere: 88,
      obedience: 70,
      monologue: "这一巴掌，我记下了。可他刚才看我的那一眼……不像他。小柒不会用那种眼神看我。是装的？还是又想出了什么新花样？没关系，我会看清楚的。总有一天，跪在这里的不会是我。",
      customFields: [
        { id: "cf_countdown", key: "距离苏家回归倒计时", value: "90 天（预计 2025年3月初）", type: "text" },
        { id: "cf_possessive", key: "占有欲", value: "15", type: "meter" },
        { id: "cf_vigilance", key: "警惕度", value: "95", type: "meter" },
        { id: "cf_sanity", key: "理智值", value: "82", type: "meter" },
      ],
    };
  }
  return {
    charKey,
    updatedAt: Date.now(),
    time: "当前时刻",
    location: "未知地点",
    action: "静静注视着你",
    expression: "平静",
    tone: "自然",
    mood: "平和",
    top: "日常上衣",
    bottom: "日常下装",
    underwear: "纯色贴身衣物",
    socks: "短袜",
    shoes: "日常鞋履",
    accessories: "无",
    affection: 50,
    yandere: 10,
    obedience: 50,
    monologue: "（正在观察眼前的局面……）",
    customFields: [],
  };
}

function readStatusDoc(charKey) {
  ensureDirs();
  const safe = safeName(charKey || "default");
  const file = path.join(DIRS.status, `${safe}.json`);
  if (!fs.existsSync(file)) return defaultStatusDoc(charKey || safe);
  try {
    return { ...defaultStatusDoc(charKey || safe), ...JSON.parse(fs.readFileSync(file, "utf8")) };
  } catch {
    return defaultStatusDoc(charKey || safe);
  }
}

function writeStatusDoc(charKey, doc) {
  ensureDirs();
  const safe = safeName(charKey || "default");
  const file = path.join(DIRS.status, `${safe}.json`);
  const next = { ...defaultStatusDoc(charKey || safe), ...doc, charKey: charKey || safe, updatedAt: Date.now() };
  writeFileAtomic(file, JSON.stringify(next, null, 2));
  return next;
}

/* ---------------- Preset Backups (星轨控台) ---------------- */

function readBackupIndex() {
  ensureDirs();
  if (!fs.existsSync(BACKUP_INDEX_FILE)) return [];
  try { return JSON.parse(fs.readFileSync(BACKUP_INDEX_FILE, "utf8")); } catch { return []; }
}

function writeBackupIndex(list) {
  ensureDirs();
  writeFileAtomic(BACKUP_INDEX_FILE, JSON.stringify(list, null, 2));
}

function pruneBackups(list, limit = 200) {
  const unprotected = list.filter((b) => !b.note || !String(b.note).trim());
  if (unprotected.length <= limit) return list;
  const toRemoveCount = unprotected.length - limit;
  const sortedOldest = [...unprotected].sort((a, b) => a.createdAt - b.createdAt);
  const removeIds = new Set(sortedOldest.slice(0, toRemoveCount).map((b) => b.id));
  for (const id of removeIds) {
    const f = path.join(DIRS.backups, `${safeName(id)}.json`);
    if (fs.existsSync(f)) try { fs.unlinkSync(f); } catch {}
  }
  return list.filter((b) => !removeIds.has(b.id));
}

/* ---------------- Listing Helpers ---------------- */

function listPresets() {
  ensureDirs();
  return fs
    .readdirSync(DIRS.presets)
    .filter((f) => f.toLowerCase().endsWith(".json"))
    .map((f) => f.replace(/\.json$/i, ""))
    .sort((a, b) => a.localeCompare(b, "zh-CN"));
}

function listCharacters() {
  ensureDirs();
  const files = fs
    .readdirSync(DIRS.characters)
    .filter((f) => f.toLowerCase().endsWith(".png"))
    .sort((a, b) => a.localeCompare(b, "zh-CN"));

  return files.map((file) => {
    try {
      const raw = readPngChara(path.join(DIRS.characters, file));
      const c = normalizeCharCard(raw, file);
      const embCount = Array.isArray(c.character_book?.entries)
        ? c.character_book.entries.length
        : c.character_book?.entries && typeof c.character_book.entries === "object"
        ? Object.keys(c.character_book.entries).length
        : 0;
      return {
        file: c.file,
        avatar: c.avatar,
        name: c.name,
        tags: c.tags,
        world: c.world,
        extraWorldsCount: c.extra_worlds?.length || 0,
        embeddedBookCount: embCount,
        regexCount: c.regex_scripts?.length || 0,
        helperScriptCount: countHelperScripts(c.helper_scripts),
        greetingsCount: 1 + (c.alternate_greetings?.length || 0),
        snippet: (c.description || c.first_mes || "").slice(0, 60),
      };
    } catch {
      return {
        file,
        avatar: `/api/tavern/avatar/characters/${encodeURIComponent(file)}`,
        name: file.replace(/\.png$/i, ""),
        tags: [],
        world: "",
        extraWorldsCount: 0,
        embeddedBookCount: 0,
        regexCount: 0,
        helperScriptCount: 0,
        greetingsCount: 1,
        snippet: "",
      };
    }
  });
}

function listWorlds() {
  ensureDirs();
  return fs
    .readdirSync(DIRS.worlds)
    .filter((f) => f.toLowerCase().endsWith(".json"))
    .sort((a, b) => a.localeCompare(b, "zh-CN"))
    .map((f) => {
      const name = f.replace(/\.json$/i, "");
      let count = 0;
      try {
        const j = JSON.parse(fs.readFileSync(path.join(DIRS.worlds, f), "utf8"));
        count = Array.isArray(j.entries) ? j.entries.length : Object.keys(j.entries || {}).length;
      } catch {}
      return { name, count };
    });
}

function listQuickReplies() {
  ensureDirs();
  const out = [];
  for (const f of fs.readdirSync(DIRS.quickReplies).filter((x) => x.toLowerCase().endsWith(".json"))) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(DIRS.quickReplies, f), "utf8"));
      const qrs = Array.isArray(j.qrList) ? j.qrList : [];
      out.push({
        name: j.name || f.replace(/\.json$/i, ""),
        items: qrs.map((q) => ({ label: q.label || "", message: q.message || "", title: q.title || "" })).filter((q) => q.label),
      });
    } catch {}
  }
  return out;
}

const BUILTIN_SYNTH_SOUNDS = [
  { file: "synth:star-chime",    label: "✦ 星辉清铃（原创合成）", synth: true },
  { file: "synth:crystal-ping",  label: "◈ 晶格跃迁（原创合成）", synth: true },
  { file: "synth:velvet-chord",  label: "❖ 天鹅绒和弦（原创合成）", synth: true },
  { file: "synth:pulse-echo",    label: "⚡ 脉冲回响（原创合成）", synth: true },
  { file: "synth:night-dew",     label: "💧 夜露轻滴（原创合成）", synth: true },
  { file: "synth:prism-pluck",   label: "🎵 棱镜拨弦（原创合成）", synth: true },
];

function listSounds() {
  const custom = fs.existsSync(AUDIO_DIR)
    ? fs
        .readdirSync(AUDIO_DIR)
        .filter((f) => /\.(mp3|wav|ogg)$/i.test(f))
        .sort((a, b) => a.localeCompare(b, "zh-CN"))
        .map((file) => ({
          file,
          label: `自定义 · ${file.replace(/\.(mp3|wav|ogg)$/i, "")}`,
          url: `/static/audio/tavern/${encodeURIComponent(file)}`,
          synth: false,
        }))
    : [];
  return [...BUILTIN_SYNTH_SOUNDS, ...custom];
}

function copyDirRecursive(src, dst) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dst, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) count += copyDirRecursive(s, d);
    else {
      fs.copyFileSync(s, d);
      count++;
    }
  }
  return count;
}

/* ---------------- HTTP API Router (/api/tavern/*) ---------------- */

async function parseBody(req, readBody) {
  const b = await readBody(req);
  if (b && typeof b === "object" && !Buffer.isBuffer(b)) return b;
  const s = Buffer.isBuffer(b) ? b.toString("utf8") : String(b || "");
  return s.trim() ? JSON.parse(s) : {};
}

async function probeOllamaStatus() {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 1800);
  try {
    const r = await fetch("http://127.0.0.1:11434/api/tags", { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return { running: false, models: [] };
    const j = await r.json();
    const models = (j.models || []).map((m) => m.name || m.model).filter(Boolean);
    return { running: true, models };
  } catch {
    clearTimeout(t);
    return { running: false, models: [] };
  }
}

function resolveProxyAuthKey(baseUrl, explicitKey, authCtx = {}) {
  const k = String(explicitKey || "").trim();
  if (k) return k;
  if (/^https?:\/\/(127\.0\.0\.1|localhost):8787(\/|$)/i.test(String(baseUrl || ""))) {
    return String(authCtx?.getDefaultKey?.() || authCtx?.internalToken || "").trim();
  }
  return "";
}

export async function handleTavernApi(req, res, p, url, readBody, authCtx = {}) {
  ensureDirs();

  // 1. Bootstrap all local Tavern Studio data
  if (p === "/api/tavern/bootstrap" && req.method === "GET") {
    const state = readState();
    const presets = listPresets();
    const characters = listCharacters();
    const worlds = listWorlds();
    const quickReplies = listQuickReplies();
    const sounds = listSounds();
    if (!state.activePreset || !presets.includes(state.activePreset)) {
      state.activePreset = presets[0] || "";
    }
    if (!state.activeChar || !characters.some((c) => c.file === state.activeChar)) {
      state.activeChar = characters[0]?.file || "";
    }
    return sendJson(res, 200, { state, presets, characters, worlds, quickReplies, sounds });
  }

  // 1b. Sounds listing
  if (p === "/api/tavern/sounds" && req.method === "GET") {
    return sendJson(res, 200, { sounds: listSounds() });
  }

  // 2. Serve PNG avatars from characters/ or User Avatars/
  if (p.startsWith("/api/tavern/avatar/") && req.method === "GET") {
    const rest = p.slice("/api/tavern/avatar/".length);
    const slash = rest.indexOf("/");
    if (slash < 0) return sendJson(res, 404, { error: "not_found" });
    const kind = rest.slice(0, slash);
    const file = safeName(safeDecode(rest.slice(slash + 1)));
    const baseDir = kind === "user" ? DIRS.userAvatars : DIRS.characters;
    const full = path.join(baseDir, file);
    if (!fs.existsSync(full)) return sendJson(res, 404, { error: "avatar_not_found" });
    const st = fs.statSync(full);
    res.writeHead(200, {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=3600",
      "Content-Length": st.size,
    });
    fs.createReadStream(full).pipe(res);
    return;
  }

  // 2b. Serve generated illustrations
  if (p.startsWith("/api/tavern/generated/") && req.method === "GET") {
    const file = safeName(safeDecode(p.slice("/api/tavern/generated/".length)));
    const full = path.join(DIRS.generated, file);
    if (!fs.existsSync(full)) return sendJson(res, 404, { error: "image_not_found" });
    const ext = path.extname(file).toLowerCase();
    const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : "image/png";
    const st = fs.statSync(full);
    res.writeHead(200, { "Content-Type": mime, "Cache-Control": "public, max-age=86400", "Content-Length": st.size });
    fs.createReadStream(full).pipe(res);
    return;
  }

  // 3. Presets CRUD
  if (p.startsWith("/api/tavern/preset/")) {
    const name = safeName(safeDecode(p.slice("/api/tavern/preset/".length)));
    const file = path.join(DIRS.presets, `${name}.json`);
    if (req.method === "GET") {
      const data = readJsonFileSafe(file, null);
      if (!data) return sendJson(res, 404, { error: "preset_not_found" });
      return sendJson(res, 200, data);
    }
    if (req.method === "POST") {
      const body = await parseBody(req, readBody);
      writeFileAtomic(file, JSON.stringify(body, null, 2));
      return sendJson(res, 200, { ok: true, name });
    }
    if (req.method === "DELETE") {
      if (fs.existsSync(file)) fs.unlinkSync(file);
      return sendJson(res, 200, { ok: true });
    }
  }

  // 3b. Preset Backups Vault (星轨控台)
  if (p === "/api/tavern/preset-backups") {
    if (req.method === "GET") {
      const list = readBackupIndex().sort((a, b) => b.createdAt - a.createdAt);
      const protectedCount = list.filter((b) => b.note && String(b.note).trim()).length;
      return sendJson(res, 200, { backups: list, protectedCount, normalCount: list.length - protectedCount });
    }
    if (req.method === "POST") {
      const body = await parseBody(req, readBody);
      const presetName = safeName(body.presetName || "未命名预设");
      const srcFile = path.join(DIRS.presets, `${presetName}.json`);
      const content = body.data || (fs.existsSync(srcFile) ? JSON.parse(fs.readFileSync(srcFile, "utf8")) : {});
      const id = `bk_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
      fs.writeFileSync(path.join(DIRS.backups, `${id}.json`), JSON.stringify(content, null, 2), "utf8");
      const st = readState();
      let list = readBackupIndex();
      list.push({
        id,
        presetName,
        note: String(body.note || "").trim(),
        createdAt: Date.now(),
        promptCount: Array.isArray(content.prompts) ? content.prompts.length : 0,
      });
      if (st.toolbox?.backupAutoPrune !== false) {
        list = pruneBackups(list, Math.max(10, Number(st.toolbox?.backupRetentionLimit || 200)));
      }
      writeBackupIndex(list);
      return sendJson(res, 200, { ok: true, id, total: list.length });
    }
  }

  if (p.startsWith("/api/tavern/preset-backups/")) {
    const rest = p.slice("/api/tavern/preset-backups/".length);
    if (rest.endsWith("/restore") && req.method === "POST") {
      const id = safeName(rest.slice(0, -"/restore".length));
      const list = readBackupIndex();
      const meta = list.find((b) => b.id === id);
      const bkFile = path.join(DIRS.backups, `${id}.json`);
      if (!meta || !fs.existsSync(bkFile)) return sendJson(res, 404, { error: "backup_not_found" });
      const data = JSON.parse(fs.readFileSync(bkFile, "utf8"));
      const dst = path.join(DIRS.presets, `${safeName(meta.presetName)}.json`);
      fs.writeFileSync(dst, JSON.stringify(data, null, 2), "utf8");
      return sendJson(res, 200, { ok: true, presetName: meta.presetName });
    }
    const id = safeName(rest);
    if (req.method === "PATCH") {
      const body = await parseBody(req, readBody);
      const list = readBackupIndex();
      const item = list.find((b) => b.id === id);
      if (!item) return sendJson(res, 404, { error: "backup_not_found" });
      item.note = String(body.note ?? "").trim();
      writeBackupIndex(list);
      return sendJson(res, 200, { ok: true, item });
    }
    if (req.method === "DELETE") {
      const list = readBackupIndex().filter((b) => b.id !== id);
      writeBackupIndex(list);
      const bkFile = path.join(DIRS.backups, `${id}.json`);
      if (fs.existsSync(bkFile)) fs.unlinkSync(bkFile);
      return sendJson(res, 200, { ok: true });
    }
  }

  // 4. Character Import / Create / Clone / Export / CRUD
  if (p === "/api/tavern/character-import" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const rawName = String(body.fileName || "imported_card").replace(/\.(png|json)$/i, "");
    const format = String(body.format || (String(body.fileName || "").toLowerCase().endsWith(".json") ? "json" : "png")).toLowerCase();
    let targetFile = `${safeName(rawName)}.png`;
    let n = 1;
    while (fs.existsSync(path.join(DIRS.characters, targetFile))) {
      targetFile = `${safeName(rawName)}_${n++}.png`;
    }
    const full = path.join(DIRS.characters, targetFile);

    if (format === "json") {
      const cardObj = typeof body.json === "object" && body.json
        ? body.json
        : JSON.parse(Buffer.from(String(body.dataBase64 || ""), "base64").toString("utf8"));
      fs.writeFileSync(full, createPlaceholderPng());
      writePngChara(full, cardObj);
    } else {
      const buf = Buffer.from(String(body.dataBase64 || ""), "base64");
      if (buf.length < 8 || buf[0] !== 0x89 || buf[1] !== 0x50) {
        return sendJson(res, 400, { error: "不是有效的 PNG 角色卡文件" });
      }
      fs.writeFileSync(full, buf);
    }

    const parsed = readPngChara(full);
    const card = normalizeCharCard(parsed, targetFile);
    delete card._raw;
    const embCount = Array.isArray(card.character_book?.entries)
      ? card.character_book.entries.length
      : card.character_book?.entries && typeof card.character_book.entries === "object"
      ? Object.keys(card.character_book.entries).length
      : 0;
    return sendJson(res, 200, {
      ok: true,
      card,
      report: {
        file: card.file,
        name: card.name,
        embeddedBookCount: embCount,
        world: card.world,
        regexCount: card.regex_scripts.length,
        helperScriptCount: countHelperScripts(card.helper_scripts),
        greetingsCount: 1 + card.alternate_greetings.length,
      },
    });
  }

  if (p === "/api/tavern/character-create" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const name = String(body.name || "新角色").trim() || "新角色";
    let targetFile = `${safeName(name)}.png`;
    let n = 1;
    while (fs.existsSync(path.join(DIRS.characters, targetFile))) {
      targetFile = `${safeName(name)}_${n++}.png`;
    }
    const full = path.join(DIRS.characters, targetFile);
    fs.writeFileSync(full, createPlaceholderPng(26, 48, 86));
    const cardObj = {
      spec: "chara_card_v2",
      spec_version: "2.0",
      data: {
        name,
        description: String(body.description || ""),
        personality: String(body.personality || ""),
        scenario: String(body.scenario || ""),
        first_mes: String(body.first_mes || `你好，我是${name}。`),
        mes_example: "",
        creator_notes: "",
        system_prompt: "",
        post_history_instructions: "",
        alternate_greetings: [],
        tags: [],
        extensions: { world: String(body.world || ""), extra_worlds: [], regex_scripts: [] },
      },
    };
    writePngChara(full, cardObj);
    const card = normalizeCharCard(cardObj, targetFile);
    delete card._raw;
    return sendJson(res, 200, { ok: true, card });
  }

  if (p === "/api/tavern/character-clone" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const srcFile = safeName(body.file || "");
    const srcFull = path.join(DIRS.characters, srcFile);
    if (!fs.existsSync(srcFull)) return sendJson(res, 404, { error: "character_not_found" });
    const base = srcFile.replace(/\.png$/i, "");
    let dstFile = `${base}_副本.png`;
    let n = 2;
    while (fs.existsSync(path.join(DIRS.characters, dstFile))) {
      dstFile = `${base}_副本${n++}.png`;
    }
    fs.copyFileSync(srcFull, path.join(DIRS.characters, dstFile));
    return sendJson(res, 200, { ok: true, file: dstFile });
  }

  if (p.startsWith("/api/tavern/character-export/") && req.method === "GET") {
    const file = safeName(safeDecode(p.slice("/api/tavern/character-export/".length)));
    const full = path.join(DIRS.characters, file);
    if (!fs.existsSync(full)) return sendJson(res, 404, { error: "character_not_found" });
    const format = url.searchParams.get("format") || "png";
    if (format === "json") {
      const raw = readPngChara(full) || {};
      const buf = Buffer.from(JSON.stringify(raw, null, 2), "utf8");
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(file.replace(/\.png$/i, ".json"))}"`,
        "Content-Length": buf.length,
      });
      return res.end(buf);
    }
    const st = fs.statSync(full);
    res.writeHead(200, {
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(file)}"`,
      "Content-Length": st.size,
    });
    fs.createReadStream(full).pipe(res);
    return;
  }

  if (p.startsWith("/api/tavern/character/")) {
    const file = safeName(safeDecode(p.slice("/api/tavern/character/".length)));
    const full = path.join(DIRS.characters, file);
    if (req.method === "GET") {
      if (!fs.existsSync(full)) return sendJson(res, 404, { error: "character_not_found" });
      const raw = readPngChara(full);
      const card = normalizeCharCard(raw, file);
      delete card._raw;
      return sendJson(res, 200, card);
    }
    if (req.method === "POST") {
      if (!fs.existsSync(full)) return sendJson(res, 404, { error: "character_not_found" });
      const patch = await parseBody(req, readBody);
      const existing = readPngChara(full) || { spec: "chara_card_v2", spec_version: "2.0", data: {} };
      const d = existing.data && typeof existing.data === "object" ? existing.data : existing;
      const fields = [
        "name", "description", "personality", "scenario", "first_mes",
        "mes_example", "creator_notes", "system_prompt", "post_history_instructions",
        "alternate_greetings", "tags", "character_book",
      ];
      for (const k of fields) {
        if (patch[k] !== undefined) {
          d[k] = patch[k];
          if (existing !== d && k !== "character_book") existing[k] = patch[k];
        }
      }
      d.extensions = { ...(d.extensions || {}) };
      if (patch.world !== undefined) d.extensions.world = patch.world;
      if (patch.extra_worlds !== undefined) d.extensions.extra_worlds = patch.extra_worlds;
      if (patch.regex_scripts !== undefined) d.extensions.regex_scripts = patch.regex_scripts;
      if (patch.helper_scripts !== undefined) d.extensions.tavern_helper = patch.helper_scripts;
      writePngChara(full, existing);
      return sendJson(res, 200, { ok: true, file });
    }
    if (req.method === "DELETE") {
      if (!fs.existsSync(full)) return sendJson(res, 404, { error: "character_not_found" });
      const raw = readPngChara(full);
      const card = normalizeCharCard(raw, file);
      fs.unlinkSync(full);
      if (url.searchParams.get("deleteChats") === "1" && card.name) {
        const chatDir = path.join(DIRS.chats, safeName(card.name));
        if (fs.existsSync(chatDir)) fs.rmSync(chatDir, { recursive: true, force: true });
      }
      const st = readState();
      if (st.activeChar === file) {
        const rem = listCharacters();
        st.activeChar = rem[0]?.file || "";
        writeState(st);
      }
      return sendJson(res, 200, { ok: true, deleted: file });
    }
  }

  // 5. World Info CRUD + Create / Import / Delete
  if (p === "/api/tavern/world-create" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const name = safeName(String(body.name || "新世界书").trim() || "新世界书");
    const file = path.join(DIRS.worlds, `${name}.json`);
    const doc = body.data || { entries: {} };
    fs.writeFileSync(file, JSON.stringify(doc, null, 2), "utf8");
    return sendJson(res, 200, { ok: true, name });
  }

  if (p === "/api/tavern/world-import" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const name = safeName(String(body.name || "导入世界书").replace(/\.json$/i, "").trim() || "导入世界书");
    const file = path.join(DIRS.worlds, `${name}.json`);
    const doc = body.data && typeof body.data === "object" ? body.data : { entries: {} };
    fs.writeFileSync(file, JSON.stringify(doc, null, 2), "utf8");
    return sendJson(res, 200, { ok: true, name });
  }

  if (p.startsWith("/api/tavern/world/")) {
    const name = safeName(decodeURIComponent(p.slice("/api/tavern/world/".length)));
    const file = path.join(DIRS.worlds, `${name}.json`);
    if (req.method === "GET") {
      if (!fs.existsSync(file)) return sendJson(res, 200, { name, entries: {}, missing: true });
      return sendJson(res, 200, JSON.parse(fs.readFileSync(file, "utf8")));
    }
    if (req.method === "POST") {
      const body = await parseBody(req, readBody);
      fs.writeFileSync(file, JSON.stringify(body, null, 2), "utf8");
      return sendJson(res, 200, { ok: true, name });
    }
    if (req.method === "DELETE") {
      if (fs.existsSync(file)) fs.unlinkSync(file);
      return sendJson(res, 200, { ok: true, deleted: name });
    }
  }

  // 6. Real JSONL Chats List / Read / Save / Delete
  if (p.startsWith("/api/tavern/chats/") && req.method === "GET") {
    const charKey = safeName(decodeURIComponent(p.slice("/api/tavern/chats/".length)));
    const dir = path.join(DIRS.chats, charKey);
    if (!fs.existsSync(dir)) return sendJson(res, 200, { files: [] });
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.toLowerCase().endsWith(".jsonl"))
      .map((f) => ({ name: f, mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime)
      .map((x) => x.name);
    return sendJson(res, 200, { files });
  }

  if (p.startsWith("/api/tavern/chat/") && p !== "/api/tavern/chat/completions") {
    const rest = p.slice("/api/tavern/chat/".length);
    const slash = rest.indexOf("/");
    if (slash < 0) return sendJson(res, 400, { error: "bad_chat_path" });
    const charKey = safeName(decodeURIComponent(rest.slice(0, slash)));
    const fileName = safeName(decodeURIComponent(rest.slice(slash + 1)));
    const dir = path.join(DIRS.chats, charKey);
    fs.mkdirSync(dir, { recursive: true });
    const full = path.join(dir, fileName.endsWith(".jsonl") ? fileName : `${fileName}.jsonl`);

    if (req.method === "GET") {
      if (!fs.existsSync(full)) return sendJson(res, 200, { header: null, messages: [] });
      const lines = fs.readFileSync(full, "utf8").split(/\r?\n/).filter((l) => l.trim());
      let header = null;
      const messages = [];
      lines.forEach((ln, i) => {
        try {
          const obj = JSON.parse(ln);
          if (i === 0 && (obj.chat_metadata !== undefined || obj.character_name !== undefined)) header = obj;
          else messages.push(obj);
        } catch {}
      });
      return sendJson(res, 200, { header, messages });
    }
    if (req.method === "POST") {
      const body = await parseBody(req, readBody);
      const outLines = [];
      if (body.header) outLines.push(JSON.stringify(body.header));
      for (const m of body.messages || []) outLines.push(JSON.stringify(m));
      fs.writeFileSync(full, outLines.join("\n") + "\n", "utf8");
      return sendJson(res, 200, { ok: true, file: path.basename(full) });
    }
    if (req.method === "DELETE") {
      if (fs.existsSync(full)) fs.unlinkSync(full);
      return sendJson(res, 200, { ok: true });
    }
  }

  // 7. Memory Store (星忆档案)
  if (p.startsWith("/api/tavern/memory/")) {
    const charKey = safeName(decodeURIComponent(p.slice("/api/tavern/memory/".length)));
    if (req.method === "GET") {
      return sendJson(res, 200, readMemory(charKey));
    }
    if (req.method === "POST") {
      const body = await parseBody(req, readBody);
      const saved = writeMemory(charKey, body);
      return sendJson(res, 200, { ok: true, memory: saved });
    }
  }

  // 7a. Dedicated 16-Field Character Status Store
  if (p.startsWith("/api/tavern/status/")) {
    const charKey = decodeURIComponent(p.slice("/api/tavern/status/".length));
    if (req.method === "GET") {
      return sendJson(res, 200, readStatusDoc(charKey));
    }
    if (req.method === "POST") {
      const body = await parseBody(req, readBody);
      const saved = writeStatusDoc(charKey, body);
      return sendJson(res, 200, { ok: true, status: saved });
    }
  }

  function parseCustomHeaders(raw) {
    const out = {};
    if (!raw) return out;
    if (typeof raw === "object" && !Array.isArray(raw)) {
      for (const [k, v] of Object.entries(raw)) {
        const kk = String(k || "").trim();
        if (kk && v !== undefined && v !== null) out[kk] = String(v).trim();
      }
      return out;
    }
    const s = String(raw || "").trim();
    if (!s) return out;
    if (s.startsWith("{")) {
      try {
        const j = JSON.parse(s);
        if (j && typeof j === "object" && !Array.isArray(j)) {
          for (const [k, v] of Object.entries(j)) {
            const kk = String(k || "").trim();
            if (kk && v !== undefined && v !== null) out[kk] = String(v).trim();
          }
          return out;
        }
      } catch {}
    }
    for (const ln of s.split(/\r?\n/)) {
      const t = ln.trim();
      if (!t || t.startsWith("#")) continue;
      const idx = t.indexOf(":");
      if (idx <= 0) continue;
      const kk = t.slice(0, idx).trim();
      const vv = t.slice(idx + 1).trim();
      if (kk) out[kk] = vv;
    }
    return out;
  }

  function buildProviderHeaders({ provider = "", protocol = "", baseUrl = "", apiKey = "", customHeaders = "", authCtx: ctx }) {
    const prov = String(provider || "").trim().toLowerCase();
    const proto = (prov === "anthropic" || String(protocol || "").trim().toLowerCase() === "anthropic") ? "anthropic" : "openai";
    const key = resolveProxyAuthKey(baseUrl, apiKey, ctx);
    const headers = { "Content-Type": "application/json" };
    if (proto === "anthropic") {
      if (key) headers["x-api-key"] = key;
      headers["anthropic-version"] = "2023-06-01";
    } else {
      if (key) headers.Authorization = `Bearer ${key}`;
    }
    if (prov === "openrouter") {
      headers["HTTP-Referer"] = "http://127.0.0.1:8787";
      headers["X-Title"] = "Cognita Tavern";
    } else if (prov === "custom_relay") {
      headers.Accept = "text/event-stream, application/json";
      headers["User-Agent"] = "Cognita-Tavern/1.0";
    }
    const extra = parseCustomHeaders(customHeaders);
    for (const [ek, ev] of Object.entries(extra)) {
      const existing = Object.keys(headers).find((k) => k.toLowerCase() === ek.toLowerCase());
      if (existing) delete headers[existing];
      headers[ek] = ev;
    }
    return { headers, proto };
  }

  function convertOpenAiToAnthropicPayload(payload) {
    const msgs = Array.isArray(payload?.messages) ? payload.messages : [];
    const sysParts = [];
    const outMsgs = [];
    for (const m of msgs) {
      const role = String(m?.role || "user").toLowerCase();
      const txt = typeof m?.content === "string" ? m.content : JSON.stringify(m?.content || "");
      if (role === "system") {
        if (txt.trim()) sysParts.push(txt.trim());
        continue;
      }
      const aRole = role === "assistant" ? "assistant" : "user";
      if (outMsgs.length && outMsgs[outMsgs.length - 1].role === aRole) {
        outMsgs[outMsgs.length - 1].content += "\n\n" + txt;
      } else {
        outMsgs.push({ role: aRole, content: txt || " " });
      }
    }
    if (!outMsgs.length || outMsgs[0].role !== "user") {
      outMsgs.unshift({ role: "user", content: "Continue." });
    }
    const body = {
      model: payload.model,
      max_tokens: Number(payload.max_tokens || 2048),
      messages: outMsgs,
      stream: Boolean(payload.stream),
    };
    if (sysParts.length) body.system = sysParts.join("\n\n");
    if (payload.temperature !== undefined) body.temperature = Number(payload.temperature);
    return body;
  }

  function anthropicJsonToOpenAi(j) {
    const text = Array.isArray(j?.content)
      ? j.content.filter((b) => b?.type === "text").map((b) => b.text || "").join("")
      : "";
    return {
      id: j?.id || `msg_${Date.now()}`,
      object: "chat.completion",
      model: j?.model || "",
      choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: j?.stop_reason || "stop" }],
      usage: j?.usage ? {
        prompt_tokens: j.usage.input_tokens || 0,
        completion_tokens: j.usage.output_tokens || 0,
        total_tokens: (j.usage.input_tokens || 0) + (j.usage.output_tokens || 0),
      } : undefined,
    };
  }

  // 7b. CORS-free LLM / Chat Stream / Vector Embedding / Rerank Proxies (Auto-Auth + Provider Auto-Headers)
  if (p === "/api/tavern/chat/completions" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const base = String(body.url || "http://127.0.0.1:8787/v1").replace(/\/+$/, "").replace(/\/(chat\/completions|messages)$/i, "");
    const headerAuth = String(req.headers?.authorization || "").replace(/^Bearer\s+/i, "").trim();
    const explicitKey = String(body.apiKey || body.key || headerAuth || "").trim();
    const { headers, proto } = buildProviderHeaders({
      provider: body.provider,
      protocol: body.protocol,
      baseUrl: base,
      apiKey: explicitKey,
      customHeaders: body.customHeaders,
      authCtx,
    });
    let payload = body.payload && typeof body.payload === "object" ? body.payload : { ...body };
    if (!body.payload) {
      delete payload.url; delete payload.key; delete payload.apiKey;
      delete payload.provider; delete payload.protocol; delete payload.customHeaders;
    }
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 180_000);
    req.on("close", () => { try { ac.abort(); } catch {} });
    try {
      const targetUrl = proto === "anthropic" ? `${base}/messages` : `${base}/chat/completions`;
      const sendBody = proto === "anthropic" ? convertOpenAiToAnthropicPayload(payload) : payload;
      const r = await fetch(targetUrl, {
        method: "POST",
        headers,
        signal: ac.signal,
        body: JSON.stringify(sendBody),
      });
      const ct = String(r.headers.get("content-type") || "");
      if (r.ok && payload.stream && r.body && ct.includes("text/event-stream")) {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });
        const reader = r.body.getReader();
        req.on("close", () => { try { reader.cancel(); } catch {} });
        if (proto === "anthropic") {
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
              try {
                const ev = JSON.parse(t.slice(5).trim());
                if (ev.type === "content_block_delta" && ev.delta?.text) {
                  if (!res.writableEnded) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: ev.delta.text } }] })}\n\n`);
                }
              } catch {}
            }
          }
          if (!res.writableEnded) { res.write("data: [DONE]\n\n"); return res.end(); }
          return;
        }
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.length && !res.writableEnded) res.write(Buffer.from(value));
        }
        if (!res.writableEnded) return res.end();
        return;
      }
      const txt = await r.text();
      if (!res.writableEnded) {
        if (r.ok && proto === "anthropic") {
          try { return sendJson(res, 200, anthropicJsonToOpenAi(JSON.parse(txt))); } catch {}
        }
        res.writeHead(r.status, { "Content-Type": ct || "application/json; charset=utf-8" });
        return res.end(txt);
      }
    } catch (e) {
      if (!res.writableEnded) return sendJson(res, 502, { error: e.message || "对话代理请求失败" });
    } finally {
      clearTimeout(timer);
    }
    return;
  }

  if (p === "/api/tavern/llm/proxy" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const base = String(body.url || "http://127.0.0.1:8787/v1").replace(/\/+$/, "").replace(/\/(chat\/completions|messages)$/i, "");
    const { headers, proto } = buildProviderHeaders({
      provider: body.provider,
      protocol: body.protocol,
      baseUrl: base,
      apiKey: body.key || body.apiKey,
      customHeaders: body.customHeaders,
      authCtx,
    });
    try {
      const targetUrl = proto === "anthropic" ? `${base}/messages` : `${base}/chat/completions`;
      const sendBody = proto === "anthropic" ? convertOpenAiToAnthropicPayload(body.payload || {}) : (body.payload || {});
      const r = await fetch(targetUrl, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(150_000),
        body: JSON.stringify(sendBody),
      });
      const txt = await r.text();
      if (r.ok && proto === "anthropic") {
        try { return sendJson(res, 200, anthropicJsonToOpenAi(JSON.parse(txt))); } catch {}
      }
      res.writeHead(r.status, { "Content-Type": "application/json; charset=utf-8" });
      return res.end(txt);
    } catch (e) {
      return sendJson(res, 502, { error: e.message || "LLM 代理请求失败" });
    }
  }

  if (p === "/api/tavern/vector/embed" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const base = String(body.url || "http://127.0.0.1:8787/v1").replace(/\/+$/, "");
    const authKey = resolveProxyAuthKey(base, body.key, authCtx);
    const headers = { "Content-Type": "application/json" };
    if (authKey) headers.Authorization = `Bearer ${authKey}`;
    try {
      const r = await fetch(`${base}/embeddings`, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({ model: body.model, input: body.input }),
      });
      const txt = await r.text();
      if (!r.ok) return sendJson(res, r.status, { error: txt.slice(0, 260) });
      const j = JSON.parse(txt);
      const embeddings = (j.data || []).map((d) => d.embedding);
      return sendJson(res, 200, { ok: true, embeddings });
    } catch (e) {
      return sendJson(res, 502, { error: e.message || "Embedding 请求失败" });
    }
  }

  if (p === "/api/tavern/vector/rerank" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const base = String(body.url || "http://127.0.0.1:8787/v1").replace(/\/+$/, "");
    const authKey = resolveProxyAuthKey(base, body.key, authCtx);
    const headers = { "Content-Type": "application/json" };
    if (authKey) headers.Authorization = `Bearer ${authKey}`;
    try {
      const r = await fetch(`${base}/rerank`, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          model: body.model,
          query: body.query,
          documents: body.documents || [],
          top_n: body.top_n || 10,
        }),
      });
      const txt = await r.text();
      if (!r.ok) return sendJson(res, r.status, { error: txt.slice(0, 260) });
      return sendJson(res, 200, JSON.parse(txt));
    } catch (e) {
      return sendJson(res, 502, { error: e.message || "Rerank 请求失败" });
    }
  }

  // 7b2. Unified Tavern API Test (models | chat | embed | rerank, with provider auto-headers)
  if (p === "/api/tavern/api/test" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const kind = String(body.kind || "models").trim().toLowerCase();
    const rawBase = String(body.baseUrl || body.url || "").trim();
    const cleanBase = rawBase.replace(/\/+$/, "").replace(/\/(chat\/completions|completions|messages|embeddings|models|rerank)$/i, "").replace(/\/+$/, "");
    if (!cleanBase || !/^https?:\/\//i.test(cleanBase)) {
      return sendJson(res, 400, { ok: false, error: "请填写以 http:// 或 https:// 开头的有效 Base URL" });
    }
    const { headers, proto } = buildProviderHeaders({
      provider: body.provider,
      protocol: body.protocol,
      baseUrl: cleanBase,
      apiKey: body.apiKey || body.key || "",
      customHeaders: body.customHeaders,
      authCtx,
    });
    const appliedHeaders = Object.keys(headers);
    const started = Date.now();

    if (kind === "embed") {
      const embBase = /\/(v\d+|api)$/i.test(cleanBase) ? cleanBase : `${cleanBase}/v1`;
      try {
        const r = await fetch(`${embBase}/embeddings`, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(10_000),
          body: JSON.stringify({ model: String(body.model || "bge-m3").trim() || "bge-m3", input: "hello" }),
        });
        const latencyMs = Date.now() - started;
        if (!r.ok) {
          const txt = await r.text().catch(() => "");
          return sendJson(res, 200, { ok: false, status: r.status, latencyMs, appliedHeaders, error: `HTTP ${r.status}${txt ? `: ${txt.slice(0, 120)}` : ""}` });
        }
        const j = await r.json().catch(() => ({}));
        const emb = j?.data?.[0]?.embedding || j?.embeddings?.[0];
        if (!Array.isArray(emb) || emb.length < 16) {
          return sendJson(res, 200, { ok: false, status: r.status, latencyMs, appliedHeaders, error: "响应中未返回有效向量数组" });
        }
        return sendJson(res, 200, { ok: true, status: r.status, latencyMs, dim: emb.length, appliedHeaders, error: "" });
      } catch (e) {
        return sendJson(res, 200, { ok: false, latencyMs: Date.now() - started, appliedHeaders, error: e.message || "Embedding 探测失败" });
      }
    }

    if (kind === "rerank") {
      const rrkUrl = rawBase.replace(/\/+$/, "").endsWith("/rerank") ? rawBase.replace(/\/+$/, "") : `${cleanBase}/rerank`;
      try {
        const r = await fetch(rrkUrl, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(10_000),
          body: JSON.stringify({ model: String(body.model || "").trim(), query: "test", documents: ["hello world", "goodbye"] }),
        });
        const latencyMs = Date.now() - started;
        if (!r.ok) {
          const txt = await r.text().catch(() => "");
          return sendJson(res, 200, { ok: false, status: r.status, latencyMs, appliedHeaders, error: `HTTP ${r.status}${txt ? `: ${txt.slice(0, 120)}` : ""}` });
        }
        return sendJson(res, 200, { ok: true, status: r.status, latencyMs, appliedHeaders, error: "" });
      } catch (e) {
        return sendJson(res, 200, { ok: false, latencyMs: Date.now() - started, appliedHeaders, error: e.message || "Rerank 探测失败" });
      }
    }

    if (kind === "chat") {
      const model = String(body.model || "").trim();
      if (!model) return sendJson(res, 200, { ok: false, latencyMs: 0, appliedHeaders, error: "请先选择或填写模型名称" });
      try {
        const targetUrl = proto === "anthropic" ? `${cleanBase}/messages` : `${cleanBase}/chat/completions`;
        const sendBody = proto === "anthropic"
          ? { model, max_tokens: 8, messages: [{ role: "user", content: "hi" }] }
          : { model, messages: [{ role: "user", content: "hi" }], max_tokens: 8, temperature: 0, stream: false };
        const r = await fetch(targetUrl, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(15_000),
          body: JSON.stringify(sendBody),
        });
        const latencyMs = Date.now() - started;
        if (!r.ok) {
          const txt = await r.text().catch(() => "");
          return sendJson(res, 200, { ok: false, status: r.status, latencyMs, appliedHeaders, error: `HTTP ${r.status}${txt ? `: ${txt.slice(0, 120)}` : ""}` });
        }
        const j = await r.json().catch(() => ({}));
        const content = proto === "anthropic"
          ? (Array.isArray(j?.content) ? j.content.map((b) => b?.text || "").join("") : "ok")
          : j?.choices?.[0]?.message?.content;
        return sendJson(res, 200, { ok: true, status: r.status, latencyMs, appliedHeaders, replyPreview: typeof content === "string" ? content.trim().slice(0, 40) : "ok", error: "" });
      } catch (e) {
        return sendJson(res, 200, { ok: false, latencyMs: Date.now() - started, appliedHeaders, error: e.message || "对话测试失败" });
      }
    }

    // Default: models list
    try {
      const r = await fetch(`${cleanBase}/models`, { headers, signal: AbortSignal.timeout(8000) });
      const latencyMs = Date.now() - started;
      if (!r.ok) {
        const txt = await r.text().catch(() => "");
        return sendJson(res, 200, { ok: false, status: r.status, latencyMs, baseUrl: cleanBase, models: [], appliedHeaders, error: `HTTP ${r.status}${txt ? `: ${txt.slice(0, 120)}` : ""}` });
      }
      const j = await r.json().catch(() => ({}));
      const rawList = Array.isArray(j?.data) ? j.data : (Array.isArray(j?.models) ? j.models : (Array.isArray(j) ? j : []));
      const models = rawList.map((m) => (typeof m === "string" ? m : (m?.id || m?.name || ""))).filter(Boolean).slice(0, 120);
      return sendJson(res, 200, { ok: true, status: r.status, latencyMs, baseUrl: cleanBase, models, appliedHeaders, error: "" });
    } catch (e) {
      return sendJson(res, 200, { ok: false, latencyMs: Date.now() - started, baseUrl: cleanBase, models: [], appliedHeaders, error: e.message || "连接失败" });
    }
  }

  // 7c. Local Vector Runtime Controller (Ollama bge-m3 Start / Stop / Folders)
  if (p === "/api/tavern/vector-runtime/status" && req.method === "GET") {
    const st = readState();
    const vec = st.chronicle?.vector || {};
    const folders = (vec.runtimeFolders || defaultRuntimeFolders()).map((f) => ({
      ...f,
      exists: fs.existsSync(f.path),
      hasExe: fs.existsSync(path.join(f.path, "ollama.exe")),
    }));
    const probe = await probeOllamaStatus();
    return sendJson(res, 200, {
      running: probe.running,
      host: "http://127.0.0.1:11434",
      models: probe.models,
      activeFolder: vec.activeRuntimeFolder || folders[0]?.id || "surfcore",
      folders,
    });
  }

  if (p === "/api/tavern/vector-runtime/start" && req.method === "POST") {
    if (vectorStarting) return sendJson(res, 409, { error: "向量引擎正在启动中，请稍候" });
    vectorStarting = true;
    try {
    const body = await parseBody(req, readBody);
    const st = readState();
    const vec = st.chronicle.vector;
    const folderId = body.folderId || vec.activeRuntimeFolder || "surfcore";
    const folder = (vec.runtimeFolders || defaultRuntimeFolders()).find((f) => f.id === folderId) || vec.runtimeFolders?.[0];
    if (!folder || !fs.existsSync(folder.path)) {
      return sendJson(res, 400, { error: `模型文件夹不存在：${folder?.path || folderId}` });
    }
    const exePath = path.join(folder.path, "ollama.exe");
    if (!fs.existsSync(exePath)) {
      return sendJson(res, 400, { error: `该文件夹内未找到 ollama.exe：${folder.path}` });
    }

    const already = await probeOllamaStatus();
    if (already.running) {
      return sendJson(res, 200, { ok: true, running: true, alreadyRunning: true, models: already.models, folder: folder.name });
    }

    let modelsDir = folder.path;
    if (folder.modelsSubdir && fs.existsSync(path.join(folder.path, folder.modelsSubdir))) {
      modelsDir = path.join(folder.path, folder.modelsSubdir);
    } else if (fs.existsSync(path.join(folder.path, "ollama-models"))) {
      modelsDir = path.join(folder.path, "ollama-models");
    } else if (fs.existsSync(path.join(folder.path, "models"))) {
      modelsDir = path.join(folder.path, "models");
    }

    try {
      const child = spawn(exePath, ["serve"], {
        cwd: folder.path,
        detached: true,
        windowsHide: true,
        stdio: "ignore",
        env: {
          ...process.env,
          OLLAMA_HOST: "127.0.0.1:11434",
          OLLAMA_ORIGINS: "*",
          OLLAMA_MODELS: modelsDir,
          OLLAMA_KEEP_ALIVE: "30m",
        },
      });
      child.unref();
      vectorChild = child;

      let probe = { running: false, models: [] };
      for (let i = 0; i < 16; i++) {
        await new Promise((r) => setTimeout(r, 500));
        probe = await probeOllamaStatus();
        if (probe.running) break;
      }

      if (probe.running) {
        vec.activeRuntimeFolder = folder.id;
        vec.embedding = {
          ...(vec.embedding || {}),
          url: "http://127.0.0.1:11434/v1",
          key: vec.embedding?.key || "ollama",
          model: folder.model || probe.models[0] || "bge-m3",
        };
        writeState(st);
        return sendJson(res, 200, { ok: true, running: true, models: probe.models, folder: folder.name, embedding: vec.embedding });
      }
      return sendJson(res, 500, { error: "向量引擎启动超时（8秒内端口 11434 未响应）" });
    } catch (e) {
      return sendJson(res, 500, { error: `启动向量引擎失败：${e.message}` });
    }
    } finally {
      vectorStarting = false;
    }
  }

  if (p === "/api/tavern/vector-runtime/stop" && req.method === "POST") {
    vectorStarting = false;
    try {
      if (vectorChild && vectorChild.pid) {
        try { process.kill(vectorChild.pid); } catch {}
        vectorChild = null;
      }
      await new Promise((resolve) => {
        execFile("taskkill", ["/IM", "ollama.exe", "/F"], { windowsHide: true }, () => resolve());
      });
      await new Promise((r) => setTimeout(r, 600));
      const probe = await probeOllamaStatus();
      return sendJson(res, 200, { ok: true, running: probe.running });
    } catch (e) {
      return sendJson(res, 500, { error: `关闭向量引擎失败：${e.message}` });
    }
  }

  if (p === "/api/tavern/vector-runtime/folders" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const st = readState();
    const vec = st.chronicle.vector;
    vec.runtimeFolders = Array.isArray(vec.runtimeFolders) ? vec.runtimeFolders : defaultRuntimeFolders();
    if (body.action === "add") {
      const folderPath = String(body.path || "").trim();
      if (!folderPath) return sendJson(res, 400, { error: "模型文件夹路径不能为空" });
      const id = `dir_${Date.now().toString(36)}`;
      vec.runtimeFolders.push({
        id,
        name: String(body.name || path.basename(folderPath) || "自定义向量目录").trim(),
        path: folderPath,
        modelsSubdir: "",
        model: String(body.model || "bge-m3").trim(),
        builtin: false,
      });
      vec.activeRuntimeFolder = id;
    } else if (body.action === "remove") {
      vec.runtimeFolders = vec.runtimeFolders.filter((f) => f.id !== body.id || f.builtin);
      if (!vec.runtimeFolders.some((f) => f.id === vec.activeRuntimeFolder)) {
        vec.activeRuntimeFolder = vec.runtimeFolders[0]?.id || "surfcore";
      }
    } else if (body.action === "select") {
      if (vec.runtimeFolders.some((f) => f.id === body.id)) vec.activeRuntimeFolder = body.id;
    }
    writeState(st);
    return sendJson(res, 200, { ok: true, activeFolder: vec.activeRuntimeFolder, folders: vec.runtimeFolders });
  }

  // 8. Image Generation Proxy (星绘工坊: ComfyUI / NovelAI / OpenAI-compatible)
  if (p === "/api/tavern/image/generate" && req.method === "POST") {
    const body = await parseBody(req, readBody);
    const st = readState();
    const cfg = { ...defaultPainterConfig(), ...(st.painter || {}), ...(body.overrideConfig || {}) };
    const channel = body.channel || cfg.channel || "openai";
    const prompt = String(body.prompt || "").trim();
    const negative = String(body.negative || "lowres, bad anatomy, bad hands, text").trim();
    const aspect = body.aspect || cfg.aspectMode || "auto";
    const width = aspect === "landscape" ? 1216 : aspect === "portrait" ? 832 : 1024;
    const height = aspect === "landscape" ? 832 : aspect === "portrait" ? 1216 : 1024;

    if (!prompt) return sendJson(res, 400, { error: "提示词不能为空" });

    try {
      let imgBuf = null;
      if (channel === "comfyui") {
        const base = String(cfg.comfyUrl || "http://127.0.0.1:8188").replace(/\/+$/, "");
        const wfItem = (cfg.comfyWorkflows || []).find((w) => w.id === cfg.comfyActiveWorkflow);
        let workflow = null;
        if (cfg.comfyMode === "workflow" && wfItem?.json) {
          const rawStr = wfItem.json
            .replace(/\{\{prompt\}\}/g, prompt.replace(/"/g, '\\"'))
            .replace(/\{\{negative\}\}/g, negative.replace(/"/g, '\\"'))
            .replace(/\{\{width\}\}/g, String(width))
            .replace(/\{\{height\}\}/g, String(height));
          workflow = JSON.parse(rawStr);
        } else {
          workflow = {
            "3": { class_type: "KSampler", inputs: { seed: Math.floor(Math.random() * 1e9), steps: Number(cfg.comfySteps || 28), cfg: Number(cfg.comfyCfg || 6.5), sampler_name: "euler_ancestral", scheduler: "normal", denoise: 1, model: ["4", 0], positive: ["6", 0], negative: ["7", 0], latent_image: ["5", 0] } },
            "4": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: cfg.comfyCheckpoint || "model.safetensors" } },
            "5": { class_type: "EmptyLatentImage", inputs: { width, height, batch_size: 1 } },
            "6": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["4", 1] } },
            "7": { class_type: "CLIPTextEncode", inputs: { text: negative, clip: ["4", 1] } },
            "8": { class_type: "VAEDecode", inputs: { samples: ["3", 0], vae: ["4", 2] } },
            "9": { class_type: "SaveImage", inputs: { filename_prefix: "starcanvas", images: ["8", 0] } },
          };
        }
        const pr = await fetch(`${base}/prompt`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: workflow }),
        });
        if (!pr.ok) throw new Error(`ComfyUI /prompt 失败 (${pr.status})`);
        const pj = await pr.json();
        const pid = pj.prompt_id;
        for (let i = 0; i < 45; i++) {
          await new Promise((r) => setTimeout(r, 1000));
          const hr = await fetch(`${base}/history/${encodeURIComponent(pid)}`);
          if (!hr.ok) continue;
          const hj = await hr.json();
          const outputs = hj[pid]?.outputs;
          if (outputs) {
            for (const nodeOut of Object.values(outputs)) {
              const img = nodeOut?.images?.[0];
              if (img?.filename) {
                const vr = await fetch(`${base}/view?filename=${encodeURIComponent(img.filename)}&subfolder=${encodeURIComponent(img.subfolder || "")}&type=${encodeURIComponent(img.type || "output")}`);
                if (vr.ok) imgBuf = Buffer.from(await vr.arrayBuffer());
                break;
              }
            }
          }
          if (imgBuf) break;
        }
        if (!imgBuf) throw new Error("ComfyUI 出图超时（45秒）");
      } else if (channel === "novelai") {
        const preset = (cfg.naiPresets || []).find((x) => x.id === cfg.naiActivePreset) || cfg.naiPresets?.[0] || {};
        const ep = (cfg.naiEndpoints || []).find((x) => x.id === preset.endpointId) || cfg.naiEndpoints?.[0] || {};
        if (!ep.key) throw new Error("请先在「星绘工坊」配置 NovelAI Key");
        const nr = await fetch(ep.url || "https://image.novelai.net/ai/generate-image", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${ep.key}` },
          body: JSON.stringify({
            input: `${preset.artistTags ? preset.artistTags + ", " : ""}${prompt}`,
            model: preset.model || "nai-diffusion-4-5-full",
            action: "generate",
            parameters: {
              width,
              height,
              steps: Number(preset.steps || 28),
              scale: Number(preset.scale || 5.5),
              negative_prompt: preset.negativeTags || negative,
              n_samples: 1,
            },
          }),
        });
        if (!nr.ok) throw new Error(`NovelAI 失败 (${nr.status}): ${(await nr.text()).slice(0, 180)}`);
        const raw = Buffer.from(await nr.arrayBuffer());
        // Direct PNG or ZIP containing a PNG
        if (raw[0] === 0x89 && raw[1] === 0x50) {
          imgBuf = raw;
        } else {
          // Extract first PNG signature from ZIP (stored or deflate)
          const pngIdx = raw.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
          if (pngIdx >= 0) imgBuf = raw.subarray(pngIdx);
          else throw new Error("NovelAI 返回了压缩包，未检测到未压缩 PNG（请改用 OpenAI/ComfyUI 渠道或配置兼容代理）");
        }
      } else {
        // OpenAI-compatible /images/generations
        const base = String(cfg.openaiBaseUrl || "http://127.0.0.1:8787/v1").replace(/\/+$/, "");
        const authKey = resolveProxyAuthKey(base, cfg.openaiApiKey, authCtx);
        const headers = { "Content-Type": "application/json" };
        if (authKey) headers.Authorization = `Bearer ${authKey}`;
        const or = await fetch(`${base}/images/generations`, {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(90_000),
          body: JSON.stringify({
            model: cfg.openaiModel || "gemini-nano-banana-3",
            prompt,
            size: cfg.openaiSize || `${width}x${height}`,
            response_format: "b64_json",
          }),
        });
        if (!or.ok) throw new Error(`生图接口失败 (${or.status}): ${(await or.text()).slice(0, 200)}`);
        const oj = await or.json();
        const item = oj.data?.[0];
        if (item?.b64_json) imgBuf = Buffer.from(item.b64_json, "base64");
        else if (item?.url) {
          const dr = await fetch(item.url);
          if (dr.ok) imgBuf = Buffer.from(await dr.arrayBuffer());
        }
        if (!imgBuf) throw new Error("生图接口未返回有效图片数据");
      }

      const fileName = `img_${Date.now()}_${crypto.randomBytes(3).toString("hex")}.png`;
      fs.writeFileSync(path.join(DIRS.generated, fileName), imgBuf);
      return sendJson(res, 200, {
        ok: true,
        file: fileName,
        url: `/api/tavern/generated/${encodeURIComponent(fileName)}`,
        prompt,
        negative,
        size: `${width}x${height}`,
      });
    } catch (e) {
      return sendJson(res, 502, { error: e.message || "生图失败" });
    }
  }

  // 9. Tavern State Update (100% standalone, deep-merged chronicle)
  if (p === "/api/tavern/state" && req.method === "POST") {
    const cur = readState();
    const patch = await parseBody(req, readBody);
    const curChr = cur.chronicle || {};
    const pChr = patch.chronicle || {};
    const curVec = curChr.vector || {};
    const pVec = pChr.vector || {};
    const mergedChr = {
      ...curChr,
      ...pChr,
      assignments: { ...(curChr.assignments || {}), ...(pChr.assignments || {}) },
      prompts: { ...(curChr.prompts || {}), ...(pChr.prompts || {}) },
      injection: { ...(curChr.injection || {}), ...(pChr.injection || {}) },
      vector: {
        ...curVec,
        ...pVec,
        embedding: { ...(curVec.embedding || {}), ...(pVec.embedding || {}) },
        rerank: { ...(curVec.rerank || {}), ...(pVec.rerank || {}) },
        queryRewrite: { ...(curVec.queryRewrite || {}), ...(pVec.queryRewrite || {}) },
        recall: { ...(curVec.recall || {}), ...(pVec.recall || {}) },
      },
    };
    const curConn = cur.connection || {};
    const pConn = patch.connection || {};
    const mergedCustomRoles = { ...(curConn.customRoles || {}) };
    if (pConn.customRoles && typeof pConn.customRoles === "object") {
      for (const [rk, rv] of Object.entries(pConn.customRoles)) {
        if (rv && typeof rv === "object") mergedCustomRoles[rk] = { ...(mergedCustomRoles[rk] || {}), ...rv };
      }
    }
    const merged = {
      ...cur,
      ...patch,
      assistant: { ...(cur.assistant || {}), ...(patch.assistant || {}) },
      statusHud: { ...(cur.statusHud || {}), ...(patch.statusHud || {}) },
      painter: { ...(cur.painter || {}), ...(patch.painter || {}) },
      chronicle: mergedChr,
      toolbox: { ...(cur.toolbox || {}), ...(patch.toolbox || {}) },
      connection: { ...curConn, ...pConn, customRoles: mergedCustomRoles },
    };
    writeState(merged);
    return sendJson(res, 200, { ok: true, state: merged });
  }

  return sendJson(res, 404, { error: "tavern_route_not_found" });
}
