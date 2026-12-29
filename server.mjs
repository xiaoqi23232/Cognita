#!/usr/bin/env node
/**
 * OpenCode Go 中转站
 * 把 OpenCode Go（订阅）/ OpenCode Console 变成标准 OpenAI 兼容接口，
 * 供 SillyTavern（酒馆）、Cherry Studio、NextChat、Claude Code 等使用。
 *
 * 启动：node server.mjs       （或双击 start.cmd）
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  chatToAnthropic,
  anthropicToChat,
  anthropicStreamToChat,
  chatToResponses,
  responsesToChat,
  responsesStreamToChat,
  chatToGoogle,
  googleToChat,
  googleStreamToChat,
  anthropicRequestToChat,
  chatToAnthropicResponse,
  chatStreamToAnthropic,
  readSse,
  sse,
  SSE_DONE,
} from "./translate.mjs";
import { UsageStore, PRICES, isPeak, priceOf, limitOf } from "./usage.mjs";
import { handleTavernApi } from "./tavern-store.mjs";
import { handleCognitaApi } from "./cognita-store.mjs";
import { KeyStore } from "./keys.mjs";
import { OfficialApi } from "./official.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
/** 数据目录（keys/usage/accounts 等）。测试时可用 RELAY_DATA_DIR 指向临时目录，避免污染真实数据 */
const DATA_DIR = process.env.RELAY_DATA_DIR || path.join(ROOT, "data");
const VERSION = "1.0.0";
const GITHUB_REPO = "xiaoqi23232/Cognita";

function compareSemver(a, b) {
  const pa = String(a || "").replace(/^v/i, "").split(/[^0-9]+/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "").replace(/^v/i, "").split(/[^0-9]+/).map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

/* ------------------------------------------------------------------ */
/* 日志落盘：设置 RELAY_LOG 后，控制台输出同时写入文件（UTF-8）        */
/* ------------------------------------------------------------------ */
const LOG_FILE = process.env.RELAY_LOG || null;
if (LOG_FILE) {
  try {
    fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
    // 超过 5MB 就轮转一次，避免无限增长
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 5 * 1024 * 1024) {
      fs.renameSync(LOG_FILE, LOG_FILE + ".1");
    }
    const tee = (chunk) => {
      try {
        fs.appendFileSync(LOG_FILE, typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"), "utf8");
      } catch {
        /* 日志写失败不影响主流程 */
      }
    };
    for (const stream of [process.stdout, process.stderr]) {
      const orig = stream.write.bind(stream);
      stream.write = (chunk, enc, cb) => {
        tee(chunk);
        return orig(chunk, enc, cb);
      };
    }
  } catch {
    /* 忽略 */
  }
}

/* ================================================================== */
/* 模型表：每个模型走哪个上游端点                                      */
/* ================================================================== */

const MODEL_ROUTES = {
  // OpenAI 兼容端点
  chat: [
    "glm-5.3", "glm-5.3-flash", "glm-5.2", "glm-5.1",
    "kimi-k3", "kimi-k3.1-pro", "kimi-k2.7-code", "kimi-k2.6",
    "deepseek-v4.1-flash", "deepseek-v4-pro",
    "mimo-v2.6-pro", "mimo-v2.6-flash", "mimo-v2.5-pro", "mimo-v2.5",
    "minimax-m3", "minimax-m3.1-flash", "minimax-m2.5",
    "qwen3.8-max", "qwen3.8-flash", "qwen3.7-max", "qwen3.7-plus", "qwen3.6-plus",
    "longcat-2.0", "hy4-preview", "hy3", "omen-alpha", "step-5-preview",
    "iceman-contributor-free", "beam-free",
  ],
  // Anthropic Messages 端点
  messages: ["claude-haiku-5-5", "minimax-m2.7"],
  // OpenAI Responses 端点
  responses: ["grok-4.7", "grok-4.6", "gpt-6-luna", "gpt-5.6-luna", "muse-spark-1.3-contributor", "muse-spark-1.2-contributor"],
  // Google 原生协议（Gemini）
  google: ["gemini-4-argon", "gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.1-pro", "gemini-3.5-flash-lite"],
};

/**
 * 这些模型只在 Console（按量付费）端点上，Go 订阅端点没有。
 * 请求会自动改走 consoleBaseURL，并需要账户里有余额。
 * 注意：如果某个模型后来进了 Go 订阅，要把它从这里移出去，否则会一直走错端点。
 */
const CONSOLE_ONLY_MODELS = new Set(["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.1-pro", "gemini-3.5-flash-lite"]);
const CONSOLE_BASE = (process.env.OC_CONSOLE_BASE || "https://opencode.ai/inference/v1").replace(/\/+$/, "");

const MODEL_NAMES = {  "glm-5.3": "GLM 5.3", "glm-5.3-flash": "GLM 5.3 Flash", "glm-5.2": "GLM 5.2", "glm-5.1": "GLM 5.1",
  "kimi-k3": "Kimi K3", "kimi-k2.7-code": "Kimi K2.7 Code", "kimi-k2.6": "Kimi K2.6",
  "deepseek-v4.1-flash": "DeepSeek V4.1 Flash", "deepseek-v4-pro": "DeepSeek V4 Pro",
  "deepseek-v4-flash": "DeepSeek V4 Flash", "deepseek-v4-flash-vision-exp": "DeepSeek V4 Flash Vision",
  "mimo-v2.6-pro": "MiMo V2.6 Pro", "mimo-v2.6-flash": "MiMo V2.6 Flash",
  "mimo-v2.5-pro": "MiMo V2.5 Pro", "mimo-v2.5": "MiMo V2.5",
  "minimax-m3": "MiniMax M3", "minimax-m2.7": "MiniMax M2.7", "minimax-m2.5": "MiniMax M2.5",
  "qwen3.8-max": "Qwen3.8 Max", "qwen3.8-flash": "Qwen3.8 Flash", "qwen3.7-max": "Qwen3.7 Max",
  "qwen3.7-plus": "Qwen3.7 Plus", "qwen3.6-plus": "Qwen3.6 Plus",
  "claude-haiku-5-5": "Claude Haiku 5.5", "grok-4.7": "Grok 4.7", "grok-4.6": "Grok 4.6",
  "gpt-6-luna": "GPT 6 Luna", "gpt-5.6-luna": "GPT 5.6 Luna",
  "longcat-2.0": "LongCat 2.0", "longcat-2.5-preview-free": "LongCat 2.5 Preview (免费)",
  "step-5-preview-free": "Step 5 Preview (免费)", "cat-jam-free": "Cat Jam (免费)",
  "hy4-preview": "Hy4 Preview", "hy3": "Hy3", "space-bunny": "Space Bunny", "omen-alpha": "Omen Alpha",
  "muse-spark-1.3-contributor": "Muse Spark 1.3", "muse-spark-1.2-contributor": "Muse Spark 1.2",
};

/* ================================================================== */
/* 配置                                                               */
/* ================================================================== */

/** 实测确认支持 reasoning_effort:"none" 的模型（glm-5.3 / kimi-k2.7-code 等是强制思考模型，不在列） */
const DEFAULT_NOTHINK = [
  "glm-5.3-flash",
  "deepseek-v4.1-flash", "deepseek-v4-pro", "deepseek-v4-flash", "deepseek-flash",
  "kimi-k3", "kimi-k2.6",
  "minimax-m3", "minimax-m2.7",
  "qwen3.8-max", "qwen3.8-flash", "qwen3.7-max", "qwen3.7-plus", "qwen3.6-plus",
  "mimo-v2.6-pro", "mimo-v2.6-flash", "mimo-v2.5-pro", "mimo-v2.5",
  "longcat-2.0", "hy3", "hy4-preview", "omen-alpha",
];

const CONFIG_PATH = process.env.RELAY_CONFIG || path.join(ROOT, "config.json");

function loadConfig() {
  const defaults = {
    host: "127.0.0.1",
    port: 8787,
    apiKeys: [],
    auth: { mode: "auto", orgName: null, disabledAccounts: [], hiddenAccounts: [] },
    upstream: {
      baseURL: "https://opencode.ai/inference/go/v1",
      keys: [],
      userAgent: `opencode-go-relay/${VERSION}`,
      sessionMode: "hash",
      requestTimeoutMs: 0,
    },
    aliases: {},
    models: {},
    thinking: "auto",
    nothinkVariants: DEFAULT_NOTHINK,
    plan: "go",
    openBrowser: true,
    appearance: {
      backgroundType: "preset",
      backgroundPreset: "space",
      backgroundColor: "#101218",
      backgroundFile: null,
      backgroundDim: 0.3,
      backgroundBlur: 0,
      cardOpacity: 0.8,
      shellOpacity: 0.82,
    },
    capabilities: {},
    extra: {
      "@@embedding": "向量化服务（OpenCode Go 没有这类模型）。留空会自动找本机 Ollama",
      embedding: { baseURL: "", apiKey: "", model: "" },
      rerank: { mode: "auto", baseURL: "", apiKey: "", model: "", llmModel: "glm-5.3-flash-nothink" },
      ollamaURL: "http://127.0.0.1:11434",
    },
  };
  let fileCfg = {};
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      fileCfg = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    } catch (e) {
      console.error(`[配置] 无法解析 ${CONFIG_PATH}: ${e.message}，改用默认配置`);
    }
  }
  const cfg = {
    ...defaults,
    ...fileCfg,
    auth: { ...defaults.auth, ...(fileCfg.auth || {}) },
    upstream: { ...defaults.upstream, ...(fileCfg.upstream || {}) },
    aliases: { ...defaults.aliases, ...(fileCfg.aliases || {}) },
    appearance: { ...defaults.appearance, ...(fileCfg.appearance || {}) },
    capabilities: { ...(fileCfg.capabilities || {}) },
  };
  if (process.env.PORT) cfg.port = Number(process.env.PORT);
  if (process.env.HOST) cfg.host = process.env.HOST;
  if (process.env.OC_GO_BASE) cfg.upstream.baseURL = process.env.OC_GO_BASE;
  if (process.env.OC_GO_KEY)
    cfg.upstream.keys = process.env.OC_GO_KEY.split(",").map((s) => s.trim()).filter(Boolean);
  return cfg;
}

const cfg = loadConfig();
let BASE = cfg.upstream.baseURL.replace(/\/+$/, "");

const ROUTE_OF = new Map();
for (const [route, list] of Object.entries(MODEL_ROUTES)) for (const m of list) ROUTE_OF.set(m, route);
for (const [m, route] of Object.entries(cfg.models || {})) if (route) ROUTE_OF.set(m, route);

function resolveModel(requested) {
  let raw = String(requested || "").trim();
  let thinking = null;

  // 支持在模型名后面加后缀关掉思考：glm-5.3-nothink / deepseek-v4-pro:nothink
  const suffix = /^(.*?)[-:](nothink|no-think|nothinking)$/i.exec(raw);
  if (suffix) {
    const base = suffix[1];
    if (ROUTE_OF.has(base) || cfg.aliases[base]) {
      raw = base;
      thinking = "none";
    }
  }

  // 支持在模型名后面指定思考强度：xxx-think-low / -think-medium / -think-high / -think-max
  if (!thinking) {
    const lv = /^(.*?)[-:](think|thinking)[-:](low|mid|medium|high|max)$/i.exec(raw);
    if (lv) {
      const base = lv[1];
      if (ROUTE_OF.has(base) || cfg.aliases[base]) {
        raw = base;
        thinking = lv[3].toLowerCase() === "mid" ? "medium" : lv[3].toLowerCase();
      }
    }
  }

  const mapped = cfg.aliases[raw] || raw;
  return {
    clientModel: String(requested || "").trim(),
    model: mapped,
    route: ROUTE_OF.get(mapped) || "chat",
    thinking: thinking || cfg.thinking || "auto",
  };
}

/** 支持的思考强度 */
const THINK_LEVELS = ["none", "low", "medium", "high", "max"];

/**
 * 决定这次请求的思考强度。
 *
 * 优先级（从高到低）：
 *   1. 请求头 x-relay-thinking
 *   2. 模型名后缀 -nothink / -think-low / -think-medium / -think-high / -think-max
 *   3. 配置里的「思维强度」（不是 auto 时强制覆盖）
 *   4. 客户端自己传的 reasoning_effort（不动它）
 */
function applyThinking(body, mode, req) {
  const header = String(req?.headers?.["x-relay-thinking"] || "").toLowerCase();
  let level = null;

  if (THINK_LEVELS.includes(header)) level = header;
  else if (header === "off") level = "none";
  else if (THINK_LEVELS.includes(mode)) level = mode;
  else if (mode === "off") level = "none";

  if (level) body.reasoning_effort = level;
  return body;
}

/* ================================================================== */
/* 认证                                                               */
/* ================================================================== */

const OC_HOME = process.env.OPENCODE_DATA || path.join(os.homedir(), ".local", "share", "opencode");
const DB_PATH = path.join(OC_HOME, "opencode.db");

/* ================================================================== */
/* 中转站自己保存的账户（手动登录 / 手动添加）                          */
/* ================================================================== */

const ACCOUNTS_FILE = path.join(DATA_DIR, "accounts.json");
const DEVICE_CLIENT_ID = "opencode-cli";
const DEFAULT_CONSOLE = "https://opencode.ai/console";

function loadOwnAccounts() {
  try {
    if (!fs.existsSync(ACCOUNTS_FILE)) return [];
    const j = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, "utf8"));
    return (Array.isArray(j.items) ? j.items : []).filter((a) => a.access && a.refresh);
  } catch {
    return [];
  }
}

function saveOwnAccounts(items) {
  fs.mkdirSync(path.dirname(ACCOUNTS_FILE), { recursive: true });
  const tmp = ACCOUNTS_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, items }, null, 2), "utf8");
  fs.renameSync(tmp, ACCOUNTS_FILE);
}

/** 设备码登录第 1 步：向 OpenCode 申请一个用户码 */
async function deviceStart(server = DEFAULT_CONSOLE) {
  const base = String(server || DEFAULT_CONSOLE).replace(/\/+$/, "");
  const r = await fetch(`${base}/auth/device/code`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": cfg.upstream.userAgent },
    body: JSON.stringify({ client_id: DEVICE_CLIENT_ID, supports_org_scope: true }),
    signal: AbortSignal.timeout(25000),
  });
  const text = await r.text();
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error(`申请登录码失败：HTTP ${r.status} ${text.slice(0, 120)}`);
  }
  if (!r.ok) throw new Error(j.error_description || j.error || j.message || `HTTP ${r.status}`);
  // verification_uri_complete 有时是相对路径，补成完整地址
  let verifyUrl = j.verification_uri_complete || "/console/device";
  try {
    verifyUrl = new URL(verifyUrl, base + "/").href;
  } catch {
    verifyUrl = `${base}/console/device`;
  }
  return {
    deviceCode: j.device_code,
    userCode: j.user_code,
    verifyUrl,
    interval: Math.max(3, Number(j.interval) || 5),
    expiresIn: Number(j.expires_in) || 900,
    server: base,
  };
}

/** 设备码登录第 2 步：轮询是否已授权 */
async function devicePoll({ deviceCode, server }) {
  const base = String(server || DEFAULT_CONSOLE).replace(/\/+$/, "");
  const r = await fetch(`${base}/auth/device/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": cfg.upstream.userAgent },
    body: JSON.stringify({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: deviceCode,
      client_id: DEVICE_CLIENT_ID,
    }),
    signal: AbortSignal.timeout(25000),
  });
  const text = await r.text();
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error(`轮询失败：HTTP ${r.status} ${text.slice(0, 120)}`);
  }
  if (j.error === "authorization_pending") return { status: "pending" };
  if (j.error === "slow_down") return { status: "slow_down" };
  if (j.error) return { status: "error", error: j.error_description || j.error };
  if (!r.ok) return { status: "error", error: j.message || `HTTP ${r.status}` };
  if (!j.access_token) return { status: "pending" };

  // 授权成功，补上账号信息
  const headers = { Authorization: `Bearer ${j.access_token}`, Accept: "application/json", "User-Agent": cfg.upstream.userAgent };
  let user = {};
  let orgs = [];
  try {
    user = await (await fetch(`${base}/api/user`, { headers, signal: AbortSignal.timeout(20000) })).json();
  } catch {
    /* 拿不到就用默认 */
  }
  try {
    const arr = await (await fetch(`${base}/api/orgs`, { headers, signal: AbortSignal.timeout(20000) })).json();
    orgs = Array.isArray(arr) ? arr : [];
  } catch {
    /* 忽略 */
  }
  const org = j.org_id ? orgs.find((o) => o.id === j.org_id) : orgs[0];

  const account = {
    id: `own_${crypto.randomBytes(6).toString("hex")}`,
    type: "oauth",
    methodID: "device",
    access: j.access_token,
    refresh: j.refresh_token,
    expires: Date.now() + (Number(j.expires_in) || 2592000) * 1000,
    metadata: {
      server: base,
      accountID: user.id || null,
      email: user.email || null,
      orgID: org?.id || j.org_id || null,
      orgName: org?.name || null,
      source: "relay-login",
    },
    createdAt: Date.now(),
  };

  const items = loadOwnAccounts();
  // 同一个账号+工作区就更新，不要重复添加
  const existing = items.findIndex((a) => a.metadata?.accountID === account.metadata.accountID && a.metadata?.orgID === account.metadata.orgID);
  if (existing >= 0) items[existing] = { ...items[existing], ...account, id: items[existing].id };
  else items.push(account);
  saveOwnAccounts(items);

  auth.accountsAt = 0; // 让账户池重新读
  auth.accounts = [];
  return { status: "done", account: { id: account.id, email: account.metadata.email, org: account.metadata.orgName } };
}

/** 删除中转站自己保存的账户 */
function removeOwnAccount(id) {
  const items = loadOwnAccounts();
  const next = items.filter((a) => a.id !== id);
  if (next.length === items.length) return false;
  saveOwnAccounts(next);
  auth.accountsAt = 0;
  auth.accounts = [];
  return true;
}

/** 读取 OpenCode 桌面版/CLI 已登录的账号凭据（存在本地 sqlite 里） */
async function readDesktopCredentials() {
  const own = loadOwnAccounts().map((a) => ({ ...a, source: "relay" }));
  const fromDb = await readDesktopCredentialsFromDb();
  return [...own, ...fromDb];
}

async function readDesktopCredentialsFromDb() {
  if (!fs.existsSync(DB_PATH)) return [];
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import("node:sqlite"));
  } catch {
    return [];
  }
  const db = new DatabaseSync(DB_PATH, { readOnly: true });
  try {
    const rows = db
      .prepare("SELECT id, label, value FROM credential WHERE integration_id = 'opencode'")
      .all();
    return rows
      .map((r) => {
        try {
          return { id: r.id, label: r.label, source: "desktop", ...JSON.parse(r.value) };
        } catch {
          return null;
        }
      })
      .filter((c) => c && c.access && c.refresh);
  } finally {
    db.close();
  }
}

async function saveDesktopCredential(cred) {
  // 中转站自己登录的账户写自己的文件；桌面版检测到的写回 OpenCode 的数据库
  if (cred.source === "relay" || String(cred.id).startsWith("own_")) {
    try {
      const items = loadOwnAccounts();
      const i = items.findIndex((a) => a.id === cred.id);
      if (i >= 0) {
        items[i] = { ...items[i], access: cred.access, refresh: cred.refresh, expires: cred.expires, metadata: cred.metadata };
        saveOwnAccounts(items);
      }
    } catch {
      /* 忽略 */
    }
    return;
  }
  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import("node:sqlite"));
  } catch {
    return;
  }
  const db = new DatabaseSync(DB_PATH);
  try {
    db.prepare("UPDATE credential SET value = ? WHERE id = ?").run(
      JSON.stringify({
        type: cred.type,
        methodID: cred.methodID,
        refresh: cred.refresh,
        access: cred.access,
        expires: cred.expires,
        metadata: cred.metadata,
      }),
      cred.id
    );
  } finally {
    db.close();
  }
}

async function refreshDesktopCredential(cred) {
  const server = cred.metadata?.server || "https://opencode.ai/console";
  const before = cred.access;
  try {
    const res = await fetch(`${server}/auth/device/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: cred.refresh,
        client_id: "opencode-cli",
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`刷新登录态失败 (${res.status}): ${text.slice(0, 200)}`);
    const j = JSON.parse(text);
    cred.access = j.access_token;
    cred.refresh = j.refresh_token;
    cred.expires = Date.now() + (j.expires_in || 2592000) * 1000;
    if (j.org_id) cred.metadata = { ...cred.metadata, orgID: j.org_id };
    await saveDesktopCredential(cred).catch(() => {});
    auth.lastRefresh = { at: Date.now(), ok: true, error: null };
    auth.refreshFailures = 0;
    return cred;
  } catch (e) {
    // 刷新令牌是「一次一换」的：如果桌面版刚好也在刷，先刷的那个会让后刷的失效。
    // 所以失败后重新读一次数据库，看看是不是桌面版已经换了新的。
    try {
      const fresh = (await readDesktopCredentials()).find((c) => c.id === cred.id);
      if (fresh && fresh.access !== before && fresh.expires > Date.now() + 60_000) {
        Object.assign(cred, fresh);
        auth.lastRefresh = { at: Date.now(), ok: true, error: null, recovered: true };
        auth.refreshFailures = 0;
        return cred;
      }
    } catch {
      /* 读库也失败就按原错误处理 */
    }
    auth.refreshFailures = (auth.refreshFailures || 0) + 1;
    auth.lastRefresh = { at: Date.now(), ok: false, error: e.message };
    auth.lastError = e.message;
    throw e;
  }
}

class AuthManager {
  constructor() {
    this.rotation = 0;
    this.accounts = []; // 所有桌面版账户（不再是只取一个）
    this.accountsAt = 0;
    this.cooldown = new Map(); // credKey -> { until, status, reason }
    this.lastError = null;
    this.using = null;
    this.lastRefresh = null;
    this.refreshFailures = 0;
    this.lastLiveCheck = null;
    this.quotaCache = new Map();
  }

  static credKey(c) {
    return c.kind === "key" ? `key:${c.index}` : `desktop:${c.id}`;
  }

  /** 读所有桌面版账户并缓存 60 秒 */
  async loadAccounts(force = false) {
    if (cfg.auth.mode === "key") {
      this.accounts = [];
      return this.accounts;
    }
    if (!force && this.accounts.length && Date.now() - this.accountsAt < 60_000) return this.accounts;
    try {
      const creds = await readDesktopCredentials();
      const wanted = cfg.auth.orgName;
      let list = wanted ? creds.filter((c) => c.metadata?.orgName === wanted) : creds;
      if (!list.length) list = creds; // 指定了工作区但没匹配上，退回全部
      list = list.filter((c) => c.access && c.refresh);
      // 同一账号可能被多个工作区复制成多行，按 accountID+orgID 去重。
      // 先按「被停用/隐藏的那一行」优先，再按过期时间排序 ——
      // 这样去重后代表这个账号的永远是同一行，停用/隐藏不会因为换了代表行而失效。
      const pinned = new Set(
        [...(cfg.auth.disabledAccounts || []), ...(cfg.auth.hiddenAccounts || [])]
          .filter((s) => s.startsWith("desktop:"))
          .map((s) => s.slice("desktop:".length))
      );
      list.sort((a, b) => {
        const pa = pinned.has(a.id) ? 1 : 0;
        const pb = pinned.has(b.id) ? 1 : 0;
        if (pa !== pb) return pb - pa;
        return (b.expires || 0) - (a.expires || 0);
      });
      // 同一条凭据可能被多个工作区复制成多行，按 accountID+orgID 去重
      const seen = new Set();
      this.accounts = list.filter((c) => {
        const k = `${c.metadata?.accountID || c.id}|${c.metadata?.orgID || ""}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      this.accountsAt = Date.now();
    } catch (e) {
      this.lastError = `读取 OpenCode 登录态失败: ${e.message}`;
    }
    return this.accounts;
  }

  /* ---------------- 冷却（某个账户额度用完/失效就暂时跳过） ---------------- */

  cooldownOf(credKey) {
    const rec = this.cooldown.get(credKey);
    if (!rec) return null;
    if (Date.now() > rec.until) {
      this.cooldown.delete(credKey);
      return null;
    }
    return rec;
  }

  markFailure(cred, status, reason) {
    if (!cred) return;
    const text = String(reason || "");
    // 429 有两种：真额度用完（冷却久一点）vs 上游临时抽风（短冷却）
    const transient = /endpoint is unavailable|temporarily|try again|timeout|overloaded/i.test(text);
    let ms = 0;
    if (status === 401) ms = 10 * 60_000; // 密钥失效
    else if (status === 403) ms = 60 * 60_000; // 无订阅 / 地区限制
    else if (status === 429) ms = transient ? 30_000 : 5 * 60_000;
    else if (status === 400) ms = 30 * 60_000; // 账户级 400（没订阅/地区限制）
    else if (status >= 500) ms = 30_000; // 上游抖动
    // 402（余额不足）不冷却：只影响 Console 按量付费模型，Go 模型照常可用
    if (!ms) return;
    this.cooldown.set(AuthManager.credKey(cred), {
      until: Date.now() + ms,
      status,
      reason: text.slice(0, 120),
      transient,
    });
  }

  markSuccess(cred) {
    if (!cred) return;
    this.cooldown.delete(AuthManager.credKey(cred));
    this.using = cred.label;
    this.rotation++;
  }

  /* ---------------- 凭据池 ---------------- */

  /** 凭据是否被手动停用 */
  isDisabled(credKey) {
    return (cfg.auth.disabledAccounts || []).includes(credKey);
  }

  /** 凭据是否被隐藏（不进列表、也不参与轮换，用来收起不需要的重复账户） */
  isHidden(credKey) {
    return (cfg.auth.hiddenAccounts || []).includes(credKey);
  }

  /**
   * 依次给出可用的凭据。
   *
   * 排序策略：
   *   - 有 affinity（会话 ID）时，按 hash 选起始账户 → 同一个对话固定落在同一个账户上，
   *     这样 prompt 缓存能命中（对长上下文影响很大），不同对话又会均匀分散到各账户
   *   - 没有 affinity 时按 rotation 轮转
   *   - 起始账户失败/冷却就顺延到下一个
   */
  async *candidates(forceReload = false, { ignoreCooldown = false, affinity = null, accountId = null } = {}) {
    const pool = [];

    for (let i = 0; i < (cfg.upstream.keys || []).length; i++) {
      pool.push({ kind: "key", index: i, label: `API key #${i + 1}`, token: cfg.upstream.keys[i] });
    }
    if (cfg.auth.mode !== "key") {
      const accts = await this.loadAccounts(forceReload);
      for (const a of accts) {
        pool.push({
          kind: "desktop",
          id: a.id,
          label: `${a.metadata?.email || a.label || "OpenCode"} · ${a.metadata?.orgName || "默认"}`,
          token: a.access,
          account: a,
        });
      }
    }

    const allUsable = pool.filter(
      (c) => !this.isDisabled(AuthManager.credKey(c)) && !this.isHidden(AuthManager.credKey(c))
    );
    const usable = accountId ? allUsable.filter((c) => AuthManager.credKey(c) === accountId) : allUsable;
    if (!usable.length) return;

    // 起始位置：会话粘性 > 轮转
    let start = this.rotation % usable.length;
    if (affinity) {
      const h = crypto.createHash("sha256").update(String(affinity)).digest();
      start = h.readUInt32BE(0) % usable.length;
    }
    if (process.env.RELAY_DEBUG_ACCT) {
      log(`[acct] n=${usable.length} start=${start} affinity=${affinity ? String(affinity).slice(0, 10) : "null"} rotation=${this.rotation}`);
    }

    const skipped = [];
    let yielded = 0;

    for (let i = 0; i < usable.length; i++) {
      const c = usable[(start + i) % usable.length];
      const ck = AuthManager.credKey(c);
      const qCached = typeof official !== "undefined" ? official.peekQuota(ck) : null;
      if (!ignoreCooldown && (this.cooldownOf(ck) || qCached?.status === "unsubscribed")) {
        skipped.push(c);
        continue;
      }
      // 桌面账户快过期就先续期
      if (c.kind === "desktop" && c.account) {
        try {
          if (!c.account.expires || c.account.expires - Date.now() < 5 * 60_000) {
            await refreshDesktopCredential(c.account);
            c.token = c.account.access;
          }
        } catch (e) {
          this.lastError = e.message;
        }
      }
      yielded++;
      yield c;
    }

    // 全都在冷却里：退而求其次，拿一个再来试一次。
    // 宁可试一下（可能刚好恢复了），也别直接给客户端报「没有可用凭据」。
    if (!yielded && skipped.length && !ignoreCooldown) {
      yield { ...skipped[0], fallback: true };
    }
  }

  /** 所有可用凭据的概况（给页面用）。默认不返回被隐藏的账户 */
  async accountsStatus({ includeHidden = false } = {}) {
    const out = [];
    for (let i = 0; i < (cfg.upstream.keys || []).length; i++) {
      const key = `key:${i}`;
      const cd = this.cooldownOf(key);
      if (this.isHidden(key) && !includeHidden) continue;
      out.push({
        kind: "key",
        id: key,
        label: `API key #${i + 1}`,
        masked: mask(cfg.upstream.keys[i]),
        health: this.isDisabled(key) ? "disabled" : cd ? "cooldown" : "ok",
        disabled: this.isDisabled(key),
        hidden: this.isHidden(key),
        cooldownLeft: cd ? Math.ceil((cd.until - Date.now()) / 1000) : 0,
        reason: cd?.reason || null,
        active: this.using === `API key #${i + 1}`,
      });
    }
    if (cfg.auth.mode !== "key") {
      const accts = await this.loadAccounts();
      for (const a of accts) {
        const key = `desktop:${a.id}`;
        if (this.isHidden(key) && !includeHidden) continue;
        const cd = this.cooldownOf(key);
        const expired = a.expires && a.expires <= Date.now();
        out.push({
          kind: "desktop",
          id: key,
          accountId: a.metadata?.accountID || null,
          label: `${a.metadata?.email || a.label || "OpenCode"} · ${a.metadata?.orgName || "默认"}`,
          email: a.metadata?.email || null,
          org: a.metadata?.orgName || null,
          masked: mask(a.access),
          expires: a.expires ? new Date(a.expires).toISOString() : null,
          daysLeft: a.expires ? Math.max(0, (a.expires - Date.now()) / 86400000) : null,
          health: this.isDisabled(key) ? "disabled" : cd ? "cooldown" : expired ? "expired" : "ok",
          disabled: this.isDisabled(key),
          hidden: this.isHidden(key),
          cooldownLeft: cd ? Math.ceil((cd.until - Date.now()) / 1000) : 0,
          reason: cd?.reason || null,
          active: this.using === `${a.metadata?.email || a.label || "OpenCode"} · ${a.metadata?.orgName || "默认"}`,
          _token: a.access, // 内部用，返回前会删掉
        });
      }
    }
    return out;
  }

  /** 凭据健康度：正常 / 快过期 / 已失联 */
  health() {
    const keyIdx = (cfg.upstream.keys || [])
      .map((_, i) => `key:${i}`)
      .filter((k) => !this.isHidden(k) && !this.isDisabled(k));
    const keys = keyIdx.length;
    const allAccts = this.accounts || [];
    const accts = allAccts.filter(
      (a) => !this.isHidden(`desktop:${a.id}`) && !this.isDisabled(`desktop:${a.id}`)
    );
    const isUnsub = (ck) => (typeof official !== "undefined" ? official.peekQuota(ck)?.status === "unsubscribed" : false);
    const unsubAccts = accts.filter((a) => isUnsub(`desktop:${a.id}`));
    const usableAccts = accts.filter((a) => (!a.expires || a.expires > Date.now()) && !isUnsub(`desktop:${a.id}`));
    const cooling = [...this.cooldown.keys()].filter((k) => !this.isHidden(k) && !this.isDisabled(k) && !isUnsub(k)).length;
    const total = keys + usableAccts.length;

    if (!keys && !allAccts.length) {
      return { status: "missing", message: "没有任何可用凭据：请先在 OpenCode 桌面版登录，或在「密钥」页保存官方 API Key" };
    }
    if (!total) {
      if (unsubAccts.length) {
        return {
          status: "expired",
          accounts: 0,
          unsubscribed: unsubAccts.length,
          message: `已检测到的 ${unsubAccts.length} 个桌面版账户 Go 订阅均已到期，请续费或登录新的可用账户`,
        };
      }
      return { status: "expired", message: "所有桌面版登录态都已过期，下次请求会自动尝试续期" };
    }
    if (this.refreshFailures >= 3) {
      return {
        status: "failed",
        message: `自动续期连续失败 ${this.refreshFailures} 次：${this.lastRefresh?.error || this.lastError || "未知原因"}。请打开一次 OpenCode 桌面版重新登录。`,
      };
    }
    if (cooling >= total) {
      return { status: "failed", message: `全部 ${total} 个账户都在冷却中（额度用尽或被拒），请稍后或添加新账户` };
    }

    const parts = [];
    if (keys) parts.push(`${keys} 个 API Key`);
    if (usableAccts.length) parts.push(`${usableAccts.length} 个桌面版账户`);
    const minDays = usableAccts.length ? Math.min(...usableAccts.map((a) => (a.expires - Date.now()) / 86400000)) : null;

    return {
      status: minDays !== null && minDays < 1 ? "expiring" : "ok",
      days: minDays,
      accounts: total,
      cooling,
      unsubscribed: unsubAccts.length,
      message:
        `当前可用 ${parts.join(" + ")}` +
        (unsubAccts.length ? `（已自动跳过 ${unsubAccts.length} 个订阅到期账户）` : "") +
        (cooling ? `（${cooling} 个在冷却中）` : "") +
        (minDays !== null
          ? `；登录态会在到期前自动续期（续期令牌长期有效，正常情况下不需要重新登录）`
          : "；API Key 长期有效，不存在过期问题"),
    };
  }

  /** 真正打一次上游，验证凭据现在能不能用 */
  async liveCheck() {
    const cred = await this.inferenceToken();
    if (!cred) return { ok: false, error: "没有可用凭据" };
    const t0 = Date.now();
    try {
      const r = await fetch(`${BASE}/models`, {
        headers: { Authorization: `Bearer ${cred.token}`, "User-Agent": cfg.upstream.userAgent },
        signal: AbortSignal.timeout(20000),
      });
      const ok = r.ok;
      this.lastLiveCheck = { at: Date.now(), ok, kind: cred.kind, ms: Date.now() - t0 };
      return { ok, kind: cred.kind, label: cred.label, ms: Date.now() - t0, status: r.status, error: ok ? null : (await r.text()).slice(0, 200) };
    } catch (e) {
      this.lastLiveCheck = { at: Date.now(), ok: false, kind: cred.kind, error: e.message };
      return { ok: false, kind: cred.kind, label: cred.label, error: e.message };
    }
  }

  /** 后台保活：把每个账户都检查一遍，快过期的提前续 */
  async keepAlive() {
    try {
      const accts = await this.loadAccounts(true);
      for (const a of accts) {
        try {
          const leftMs = (a.expires || 0) - Date.now();
          if (leftMs < 2 * 86400000) {
            await refreshDesktopCredential(a);
            log(`账户 ${a.metadata?.email || a.label} 的登录态已自动续期`);
          }
        } catch (e) {
          log(`账户 ${a.metadata?.email || a.label} 保活失败：${e.message}`);
        }
      }
      this.accountsAt = 0; // 下次取用时重新读库
      // 顺便把冷却过期的清掉
      for (const key of [...this.cooldown.keys()]) this.cooldownOf(key);
    } catch (e) {
      log(`登录态保活失败：${e.message}`);
    }
  }

  describe() {
    const keyIds = (cfg.upstream.keys || []).map((_, i) => `key:${i}`);
    const keys = keyIds.filter((k) => !this.isHidden(k)).length;
    const accounts = (this.accounts || []).filter((a) => !this.isHidden(`desktop:${a.id}`));
    const first = accounts[0];
    return {
      mode: cfg.auth.mode,
      apiKeysConfigured: keys,
      desktopAccount: first ? first.metadata?.email || null : null,
      desktopOrg: first ? first.metadata?.orgName || null : null,
      desktopExpires: first?.expires ? new Date(first.expires).toISOString() : null,
      desktopCount: accounts.length,
      accountCount: keys + accounts.length,
      lastError: this.lastError,
      lastUsed: this.using,
    };
  }

  /** 首次访问页面时把凭据读进来，这样状态页能直接显示账号信息 */
  async prime() {
    await this.loadAccounts(false);
  }

  /** 拿来查官方用量的推理令牌（API key 优先） */
  async inferenceToken() {
    for await (const c of this.candidates(false)) return { token: c.token, kind: c.kind, label: c.label, cred: c };
    return null;
  }

  /** 只有 OAuth 令牌才能访问 console 的接口 */
  async consoleToken() {
    const accts = await this.loadAccounts(false);
    for (const a of accts) {
      if (this.cooldownOf(`desktop:${a.id}`)) continue;
      try {
        if (!a.expires || a.expires - Date.now() < 5 * 60_000) await refreshDesktopCredential(a);
      } catch (e) {
        this.lastError = e.message;
      }
      return { token: a.access, kind: "desktop", account: a };
    }
    // 全在冷却也退而求其次，用第一个
    const a = accts[0];
    return a ? { token: a.access, kind: "desktop", account: a } : null;
  }

  /** 每个账户的实时额度（带缓存） */
  async accountsWithQuota(quotaFn) {
    const list = await this.accountsStatus();
    for (const a of list) {
      const token = a._token;
      delete a._token;
      if (!token || a.health === "cooldown") continue;
      try {
        a.quota = await quotaFn(token, a.id);
      } catch {
        a.quota = null;
      }
    }
    return list;
  }
}

const auth = new AuthManager();

/* ================================================================== */
/* 调用上游                                                           */
/* ================================================================== */

/** 客户端可能发来一些上游不认的字段，第一次失败后用它再试一遍 */
function sanitizeBody(body) {
  const b = JSON.parse(JSON.stringify(body));
  delete b.logit_bias;
  delete b.logprobs;
  delete b.top_logprobs;
  delete b.user;
  delete b.stream_options;
  delete b.n;
  delete b.best_of;
  delete b.seed;
  delete b.frequency_penalty;
  delete b.presence_penalty;
  delete b.repetition_penalty;
  delete b.min_p;
  delete b.top_k;
  delete b.reasoning_effort;
  delete b.enable_thinking;
  delete b.thinking;
  delete b.chat_template_kwargs;
  delete b.max_completion_tokens;
  if (Array.isArray(b.stop) && b.stop.length === 0) delete b.stop;
  return b;
}

function sessionIdFor(body, req) {
  const header = req.headers["x-opencode-session"] || req.headers["x-session-id"];
  if (header) return String(header);
  const mode = cfg.upstream.sessionMode;
  if (mode === "fixed") return "opencode-go-relay";
  if (mode === "header") return null;
  // hash：只取「模型 + system 提示词」这些每轮都不变的部分，
  // 这样同一个角色卡的每一轮对话都会落在同一个 session 上，利于上游路由与缓存命中。
  const parts = [body?.model || ""];
  const sys = [];
  for (const m of body?.messages || []) {
    if (m.role === "system" || m.role === "developer") sys.push(String(m.content || ""));
  }
  if (sys.length) parts.push(sys.join("\n").slice(0, 4000));
  else {
    const firstUser = (body?.messages || []).find((m) => m.role === "user");
    parts.push("u:" + JSON.stringify(firstUser?.content ?? "").slice(0, 800));
  }
  const h = crypto.createHash("sha256").update(parts.join("\u0000")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * 向上游发起请求，自动在多个凭据之间重试。
 * @returns {Promise<{ok:true,res:Response,cred:object}|{ok:false,status:number,text:string}>}
 */
async function callUpstream(endpoint, body, req, { sessionOverride, signal, baseOverride } = {}) {
  const url = `${baseOverride || BASE}${endpoint}`;
  const session = sessionOverride === undefined ? sessionIdFor(body, req) : sessionOverride;
  const headers = (token) => {
    const h = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": cfg.upstream.userAgent,
    };
    if (session) h["x-opencode-session"] = session;
    return h;
  };

  const bodyText = JSON.stringify(body);
  let lastFail = null;
  let tried = 0;

  // 最多两轮：第一轮按正常顺序走；如果全是「上游临时抽风」，等一下再无视冷却整体重试一次
  for (let pass = 0; pass < 2; pass++) {
    let transientOnly = true;
    let roundTried = 0;

    const pinnedAccountId = req?._relayKey?.key?.accountId || null;
    const affinity = cfg.upstream.sessionMode === "fixed" ? null : session;
    for await (const cred of auth.candidates(pass > 0, { ignoreCooldown: pass > 0, affinity, accountId: pinnedAccountId })) {
      tried++;
      roundTried++;
      const ac = new AbortController();
      const timer =
        cfg.upstream.requestTimeoutMs > 0
          ? setTimeout(() => ac.abort(new Error("请求超时")), cfg.upstream.requestTimeoutMs)
          : null;
      const onAbort = () => ac.abort(new Error("客户端已断开"));
      signal?.addEventListener("abort", onAbort, { once: true });

      try {
        const res = await fetch(url, {
          method: "POST",
          headers: headers(cred.token),
          body: bodyText,
          signal: ac.signal,
        });
        if (res.ok) {
          auth.markSuccess(cred);
          return { ok: true, res, cred, cleanup: () => { if (timer) clearTimeout(timer); signal?.removeEventListener("abort", onAbort); } };
        }
        const text = await res.text();
        lastFail = { status: res.status, text };

        const isTransient =
          res.status >= 500 || (res.status === 429 && /endpoint is unavailable|temporarily|try again|timeout|overloaded/i.test(text));
        if (!isTransient) transientOnly = false;

        const retryable =
          res.status === 401 ||
          res.status === 403 ||
          res.status === 429 ||
          res.status >= 500 ||
          // 400 里也有一些是「这个账户用不了」，比如没有 Go 订阅、地区限制、隐私设置区域不对
          (res.status === 400 && /subscription|entitlement|region|privacy|not available|invalid credential|unauthori[sz]ed/i.test(text));
        // 注意：402（余额不足）不重试也不冷却 —— 它只影响 Console 按量付费模型，
        // 同一个账户的 Go 订阅模型照样能用，把账户冷却掉会误伤。

        // 不是「换账户就能解决」的错误，直接返回（比如 400 参数错）
        if (!retryable) {
          if (timer) clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
          return { ok: false, status: res.status, text };
        }

        // 401 先试着续期，续期成功就不冷却
        let refreshed = false;
        if (cred.kind === "desktop" && cred.account && res.status === 401) {
          try {
            await refreshDesktopCredential(cred.account);
            refreshed = true;
          } catch {
            /* 续期失败，下面会标冷却 */
          }
        }
        if (!refreshed) {
          // 记进冷却：额度用完/没订阅/密钥失效的账户，后面一段时间直接跳过，
          // 不然每个请求都要先撞一次坏账户，白白多等一两秒
          auth.markFailure(cred, res.status, text);
        }
      } catch (e) {
        lastFail = { status: 502, text: String(e?.message || e) };
        if (signal?.aborted) break;
        continue;
      } finally {
        if (timer) clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
    }

    // 第二轮的条件：第一轮确实试过，而且失败的全是「上游临时抽风」
    if (pass === 0 && roundTried > 0 && transientOnly) {
      await new Promise((r) => setTimeout(r, 800));
      continue;
    }
    break;
  }

  if (!tried) {
    const pinned = req?._relayKey?.key?.accountId;
    return {
      ok: false,
      status: pinned ? 403 : 500,
      text: JSON.stringify({
        error: {
          type: "relay_error",
          message: pinned
            ? `该访问密钥绑定的上游账户（${pinned}）当前不可用、已停用或已删除，请到控制台「密钥」页修改绑定或切换为自动轮换。`
            : "中转站没有任何可用凭据：请在 config.json 的 upstream.keys 里填 OpenCode Go 的 API key，或先登录 OpenCode 桌面版。",
        },
      }),
    };
  }
  return { ok: false, status: lastFail?.status || 502, text: lastFail?.text || "upstream error" };
}

/* ================================================================== */
/* 统计                                                               */
/* ================================================================== */

const stats = { startedAt: Date.now(), requests: 0, errors: 0, byModel: {}, tokens: { prompt: 0, completion: 0 } };

const usage = new UsageStore(path.join(DATA_DIR, "usage.json"), { plan: cfg.plan || "go" });
const keyStore = new KeyStore(path.join(DATA_DIR, "keys.json"));

/* ---------------- 官方用量 ---------------- */

const official = new OfficialApi({
  inferenceBase: BASE,
  consoleBase: "https://opencode.ai/console",
  getInferenceToken: () => auth.inferenceToken(),
  getConsoleToken: () => auth.consoleToken(),
});

/* ---------------- 模型能力（实测结果 + 配置覆盖） ---------------- */

const CAPABILITY_FILE = path.join(DATA_DIR, "capabilities.json");
let capabilityTable = {};

function loadCapabilities() {
  const base = {};
  try {
    if (fs.existsSync(CAPABILITY_FILE)) Object.assign(base, JSON.parse(fs.readFileSync(CAPABILITY_FILE, "utf8")));
  } catch {
    /* 忽略 */
  }
  return { ...base, ...(cfg.capabilities || {}) };
}

const CAP_LABELS = {
  vision: "图像",
  tools: "工具",
  reasoning: "思考",
  json: "JSON",
};

capabilityTable = loadCapabilities();

/* ---------------- 模型上下文长度（来自官方模型库 models.dev） ---------------- */

const MODEL_LIMITS_FILE = path.join(DATA_DIR, "model-limits.json");
let modelLimits = {}; // id -> { context, output }
let modelLimitsAt = 0;

function loadModelLimits() {
  try {
    if (!fs.existsSync(MODEL_LIMITS_FILE)) return;
    const j = JSON.parse(fs.readFileSync(MODEL_LIMITS_FILE, "utf8"));
    modelLimits = j.models || {};
    modelLimitsAt = j.at || 0;
  } catch {
    /* 忽略 */
  }
}
loadModelLimits();

/**
 * 从 models.dev 拉一次上下文长度。
 * OpenCode 官方就是用这个库来展示模型信息的，`opencode-go` 就是 Go 订阅的模型集。
 * 拉不到就用本地缓存，不影响任何功能。
 */
async function refreshModelLimits(force = false) {
  if (!force && Date.now() - modelLimitsAt < 24 * 3600_000) return;
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch("https://models.dev/api.json", { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      // 先取 Go 订阅的（最准），再用 OpenCode 其他产品补上缺的
      const sources = [data["opencode-go"], data["opencode"], data["opencode-zen"]].filter(Boolean);
      const out = {};
      for (const src of sources) {
        for (const [id, m] of Object.entries(src.models || {})) {
          const limit = m?.limit || {};
          if (limit.context && !out[id]) out[id] = { context: limit.context, output: limit.output || null };
        }
      }
      if (!Object.keys(out).length) throw new Error("返回里没有 opencode-go 的模型");
      modelLimits = out;
      modelLimitsAt = Date.now();
      fs.mkdirSync(path.dirname(MODEL_LIMITS_FILE), { recursive: true });
      fs.writeFileSync(MODEL_LIMITS_FILE, JSON.stringify({ at: modelLimitsAt, models: out }, null, 2), "utf8");
      log(`模型上下文长度已更新：${Object.keys(out).length} 个模型`);
      return;
    } catch (e) {
      lastErr = e;
      if (attempt < 3) await new Promise((res) => setTimeout(res, 3000));
    }
  }
  log(`拉取模型上下文长度失败（继续用本地缓存）: ${lastErr?.message}`);
}

/* ---------------- 外观设置（背景图） ---------------- */

const BACKGROUND_DIR = path.join(DATA_DIR, "backgrounds");

/**
 * 推荐背景。全部用百分比尺寸的渐变，这样缩略图和全屏都用同一份 CSS 也不会变形，
 * 而且颜色要够亮，否则外壳面板几乎盖满屏幕时看不出变化。
 */
const PRESET_BACKGROUNDS = {
  space: {
    name: "深空星云",
    css:
      "radial-gradient(95% 75% at 16% 10%, rgba(59,130,246,.85), transparent 62%)," +
      "radial-gradient(85% 70% at 84% 88%, rgba(139,92,246,.72), transparent 64%)," +
      "radial-gradient(60% 50% at 52% 46%, rgba(14,165,233,.45), transparent 66%)," +
      "linear-gradient(160deg,#101c3d 0%,#060913 100%)",
  },
  aurora: {
    name: "极光",
    css:
      "radial-gradient(90% 70% at 22% 16%, rgba(16,185,129,.85), transparent 62%)," +
      "radial-gradient(88% 72% at 78% 84%, rgba(59,130,246,.8), transparent 64%)," +
      "radial-gradient(55% 45% at 58% 32%, rgba(168,85,247,.5), transparent 66%)," +
      "linear-gradient(160deg,#062018 0%,#050c1a 100%)",
  },
  sunset: {
    name: "黄昏",
    css:
      "radial-gradient(90% 72% at 18% 84%, rgba(249,115,22,.9), transparent 62%)," +
      "radial-gradient(85% 68% at 84% 16%, rgba(236,72,153,.75), transparent 64%)," +
      "radial-gradient(60% 50% at 52% 50%, rgba(250,204,21,.42), transparent 66%)," +
      "linear-gradient(160deg,#2a1208 0%,#0f0705 100%)",
  },
  ocean: {
    name: "深海",
    css:
      "radial-gradient(92% 72% at 26% 14%, rgba(6,182,212,.85), transparent 62%)," +
      "radial-gradient(88% 72% at 76% 88%, rgba(37,99,235,.8), transparent 64%)," +
      "radial-gradient(58% 48% at 48% 56%, rgba(20,184,166,.4), transparent 66%)," +
      "linear-gradient(160deg,#06212e 0%,#030b14 100%)",
  },
  graphite: {
    name: "石墨",
    css:
      "radial-gradient(88% 70% at 24% 18%, rgba(148,163,184,.5), transparent 62%)," +
      "radial-gradient(88% 72% at 76% 84%, rgba(100,116,139,.55), transparent 64%)," +
      "linear-gradient(160deg,#1b1d24 0%,#090a0d 100%)",
  },
  sakura: {
    name: "樱花",
    css:
      "radial-gradient(92% 72% at 20% 16%, rgba(236,72,153,.8), transparent 62%)," +
      "radial-gradient(88% 72% at 80% 86%, rgba(168,85,247,.75), transparent 64%)," +
      "radial-gradient(58% 48% at 54% 42%, rgba(251,207,232,.38), transparent 66%)," +
      "linear-gradient(160deg,#2a0f22 0%,#0f0613 100%)",
  },
};

function appearancePayload(loopback) {
  const a = cfg.appearance || {};
  return {
    background: {
      type: a.backgroundType || "preset",
      preset: a.backgroundPreset || "space",
      color: a.backgroundColor || "#101218",
      file: a.backgroundFile || null,
      url: a.backgroundFile ? `/api/background/image?f=${encodeURIComponent(a.backgroundFile)}` : null,
      dim: typeof a.backgroundDim === "number" ? a.backgroundDim : 0.3,
      blur: typeof a.backgroundBlur === "number" ? a.backgroundBlur : 0,
      posX: typeof a.backgroundPosX === "number" ? a.backgroundPosX : 50,
      posY: typeof a.backgroundPosY === "number" ? a.backgroundPosY : 50,
    },
    presets: Object.entries(PRESET_BACKGROUNDS).map(([id, v]) => ({ id, name: v.name, css: v.css })),
    cardOpacity: typeof a.cardOpacity === "number" ? a.cardOpacity : 0.8,
    shellOpacity: typeof a.shellOpacity === "number" ? a.shellOpacity : 0.82,
    customFiles: listBackgroundFiles(),
  };
}

/** 背景图文件名白名单校验：必须是 data/backgrounds 下的真实图片 */
function safeBackgroundFile(name) {
  const safe = path.basename(String(name || ""));
  if (!safe || !/\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(safe)) return null;
  const full = path.join(BACKGROUND_DIR, safe);
  if (!full.startsWith(BACKGROUND_DIR) || !fs.existsSync(full)) return null;
  return safe;
}

function listBackgroundFiles() {
  try {
    return fs
      .readdirSync(BACKGROUND_DIR)
      .filter((f) => /\.(png|jpe?g|webp|gif|avif)$/i.test(f))
      .map((f) => ({ file: f, url: `/api/background/image?f=${encodeURIComponent(f)}` }));
  } catch {
    return [];
  }
}

function presetCss(id) {
  return PRESET_BACKGROUNDS[id]?.css || PRESET_BACKGROUNDS.space.css;
}

/* ================================================================== */
/* 上下文快照：记录客户端实际发来的 messages[]，用来看「模型到底看到了什么」 */
/* ================================================================== */

const contextLog = [];
const CONTEXT_MAX = 20;

function contentToText(c) {
  if (c == null) return "";
  if (typeof c === "string") return c;
  if (Array.isArray(c)) {
    return c
      .map((p) => {
        if (typeof p === "string") return p;
        if (!p || typeof p !== "object") return "";
        if (typeof p.text === "string") return p.text;
        if (p.type === "image_url") return "[图片]";
        if (p.type === "input_text") return p.text || "";
        return "";
      })
      .join("");
  }
  if (typeof c === "object" && typeof c.text === "string") return c.text;
  return String(c);
}

function captureContext(body, model, route) {
  const raw = Array.isArray(body.messages)
    ? body.messages
    : Array.isArray(body.input)
      ? body.input.map((x) => (typeof x === "string" ? { role: "user", content: x } : x))
      : Array.isArray(body.contents)
        ? body.contents.map((c) => ({
            role: c.role === "model" ? "assistant" : "user",
            content: (c.parts || []).map((p) => p.text || "").join(""),
          }))
        : [];

  const messages = raw.map((m, i) => {
    const text = contentToText(m.content ?? m.text ?? "");
    const norm = text.replace(/\s+/g, " ").trim();
    return {
      i,
      role: m.role || m.type || "?",
      chars: text.length,
      // 粗估：中文约 1.5 字/token；混合文本取 2.2 字/token
      approxTokens: Math.ceil(text.length / 2.2),
      preview: norm.slice(0, 180),
      // 猜一下这段是什么（酒馆常见注入）
      kind: guessMessageKind(m.role, norm),
    };
  });

  const totalChars = messages.reduce((a, b) => a + b.chars, 0);
  const roles = {};
  for (const m of messages) roles[m.role] = (roles[m.role] || 0) + 1;

  const snap = {
    at: Date.now(),
    model,
    route,
    stream: !!body.stream,
    messageCount: messages.length,
    roles,
    totalChars,
    approxTokens: Math.ceil(totalChars / 2.2),
    messages,
  };
  contextLog.push(snap);
  if (contextLog.length > CONTEXT_MAX) contextLog.shift();
  return snap;
}

/** 粗略猜一段消息的角色（system 里可能是预设/世界书/摘要） */
function guessMessageKind(role, text) {
  if (role === "system" || role === "developer") {
    if (/summary|摘要|总结|前情|剧情回顾/i.test(text)) return "summary";
    if (/world|世界|设定|背景|人物|角色卡/i.test(text)) return "world";
    return "preset";
  }
  if (role === "assistant") return "ai";
  if (role === "user") return "user";
  return "other";
}

function record(model, u, ok, keyInfo, cred = null) {
  stats.requests++;
  if (!ok) stats.errors++;
  const m = (stats.byModel[model] ||= { ok: 0, fail: 0, prompt: 0, completion: 0 });
  m[ok ? "ok" : "fail"]++;
  if (u) {
    m.prompt += u.prompt_tokens || 0;
    m.completion += u.completion_tokens || 0;
    stats.tokens.prompt += u.prompt_tokens || 0;
    stats.tokens.completion += u.completion_tokens || 0;
  }
  const acctInfo = cred ? { id: AuthManager.credKey(cred), label: cred.label || null } : null;
  try {
    usage.record(model, u, ok, keyInfo?.key?.id || null, acctInfo);
  } catch {
    /* 统计失败不影响请求 */
  }
  if (ok && acctInfo?.id) {
    try {
      official.invalidateQuota(acctInfo.id);
    } catch {
      /* 忽略 */
    }
  }
  if (keyInfo && keyInfo.kind === "virtual" && keyInfo.key) {
    try {
      keyStore.consume(keyInfo.key, { prompt: u?.prompt_tokens || 0, completion: u?.completion_tokens || 0 }, model);
    } catch {
      /* 忽略 */
    }
  }
}

/* ================================================================== */
/* HTTP 工具                                                          */
/* ================================================================== */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "SAMEORIGIN",
};

/** 测试一个官方 API Key：能不能拉模型列表 + 能不能真的对话 */
async function testUpstreamKey(key) {
  const t0 = Date.now();
  const headers = {
    Authorization: `Bearer ${key}`,
    "User-Agent": cfg.upstream.userAgent,
    "x-opencode-session": "00000000-0000-4000-8000-0000000000ff",
  };
  const out = { ok: false, key: mask(key), ms: 0, steps: [] };

  try {
    const r = await fetch(`${BASE}/models`, { headers, signal: AbortSignal.timeout(25000) });
    const text = await r.text();
    if (!r.ok) {
      out.steps.push({ name: "拉取模型列表", ok: false, detail: `HTTP ${r.status}` });
      out.error = friendlyUpstreamError(r.status, text);
      out.ms = Date.now() - t0;
      return out;
    }
    const j = JSON.parse(text);
    out.steps.push({ name: "拉取模型列表", ok: true, detail: `${j.data?.length || 0} 个模型` });
    out.modelCount = j.data?.length || 0;
  } catch (e) {
    out.steps.push({ name: "拉取模型列表", ok: false, detail: e.message });
    out.error = "连不上上游：" + e.message;
    out.ms = Date.now() - t0;
    return out;
  }

  try {
    const r = await fetch(`${BASE}/chat/completions`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "deepseek-v4.1-flash",
        messages: [{ role: "user", content: "回复两个字：正常" }],
        max_tokens: 60,
        reasoning_effort: "none",
      }),
      signal: AbortSignal.timeout(60000),
    });
    const text = await r.text();
    if (!r.ok) {
      out.steps.push({ name: "试发一次对话", ok: false, detail: `HTTP ${r.status}` });
      out.error = friendlyUpstreamError(r.status, text);
      out.hint = /subscription/i.test(text) ? "这个账号没有 Go 订阅，或者订阅已到期" : undefined;
    } else {
      const j = JSON.parse(text);
      out.steps.push({
        name: "试发一次对话",
        ok: true,
        detail: `${j.usage?.total_tokens || 0} tokens`,
      });
      out.reply = j.choices?.[0]?.message?.content || "";
      out.usage = j.usage || null;
      out.ok = true;
    }
  } catch (e) {
    out.steps.push({ name: "试发一次对话", ok: false, detail: e.message });
    out.error = e.message;
  }

  // 顺便看看这个 key 的真实额度
  try {
    const r = await fetch(`${BASE}/usage`, { headers, signal: AbortSignal.timeout(15000) });
    if (r.ok) {
      const j = await r.json();
      out.quota = j.usage || null;
      out.steps.push({ name: "查询官方额度", ok: true, detail: `本月 ${j.usage?.monthly?.percent ?? "?"}%` });
    } else {
      out.steps.push({ name: "查询官方额度", ok: false, detail: `HTTP ${r.status}` });
    }
  } catch (e) {
    out.steps.push({ name: "查询官方额度", ok: false, detail: e.message });
  }

  out.ms = Date.now() - t0;
  return out;
}

function friendlyUpstreamError(status, text) {
  let msg = text;
  try {
    const j = JSON.parse(text);
    msg = j.error?.message || j.message || text;
  } catch {
    /* 保持原文 */
  }
  if (status === 401 || /invalid credential/i.test(msg)) return "密钥无效（Invalid credential）";
  if (status === 403 && /subscription/i.test(msg)) return "账号没有有效的 Go 订阅";
  if (status === 403) return "被拒绝（可能是地区限制或额度不足）";
  if (status === 429) return "额度用尽或请求太频繁";
  return String(msg).slice(0, 200);
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...CORS, ...SECURITY_HEADERS });
  res.end(body);
}

function sendError(res, status, message, type = "relay_error") {
  sendJson(res, status, { error: { message, type, code: status } });
}

function readBody(req, limit = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("请求体过大"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error(`请求体不是合法 JSON: ${e.message}`));
      }
    });
    req.on("error", reject);
  });
}

/**
 * 校验客户端密钥（只用于 /v1 下的客户端接口）
 *   - 一个密钥都没配置  -> 完全开放
 *   - 配了密钥          -> 严格校验，本机也一样要带密钥（控制台走的是 /api，不受影响）
 *   - 密钥无效或额度用尽 -> 401 / 403 / 429
 *
 * 说明：这里刻意**不做任何失败次数统计 / 封禁 / 限流**。
 * 这台中转站是单人自用的，限流只会误伤自己
 * （本机上酒馆、Cherry Studio、调试脚本共享 127.0.0.1 同一个 IP，
 * 很容易被自己人的一次配置错误全部锁死 5 分钟）。
 * 密钥的作用只是「区分客户端 / 限制额度」，不是防攻击。
 */
const INTERNAL_TOKEN = crypto.randomBytes(24).toString("hex");

function checkClientAuth(req) {
  const master = cfg.apiKeys || [];
  const hasAnyKey = master.length > 0 || keyStore.items.length > 0;
  const h = req.headers.authorization || "";
  const token = (h.replace(/^Bearer\s+/i, "").trim() || String(req.headers["x-api-key"] || "")).trim();

  if (!hasAnyKey) return { ok: true, kind: "none", key: null };

  if (token && token === INTERNAL_TOKEN && isLoopback(req)) return { ok: true, kind: "internal", key: null };

  // 注意顺序：**先查虚拟密钥，再查主密钥**。
  // 如果有人把同一个值同时填进了主密钥和访问密钥（很容易犯），
  // 按虚拟密钥处理才符合预期——额度会生效，请求也能归属到这个密钥下。
  // （之前是先查主密钥，结果带这个 key 的请求全被当主密钥，密钥页的记录永远是空的。）
  const vk = keyStore.find(token);
  if (vk) {
    const deny = keyStore.checkLimit(vk);
    if (deny) return { ok: false, kind: "virtual", key: vk, status: deny.status, message: deny.message };
    return { ok: true, kind: "virtual", key: vk };
  }

  if (token && master.some((k) => safeEqual(k, token))) return { ok: true, kind: "master", key: null };

  return {
    ok: false,
    kind: "none",
    key: null,
    status: 401,
    message: token
      ? "密钥无效或已失效，请到中转站控制台的「密钥」页复制正确的密钥"
      : "缺少密钥：请在 Authorization 头里带上中转站控制台「密钥」页里的访问密钥（酒馆填在「API 密钥」框里）",
  };
}

/** 定长比较，避免通过响应时间猜密钥 */
function safeEqual(a, b) {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  if (A.length !== B.length) return false;
  return crypto.timingSafeEqual(A, B);
}

const mask = (s) => (s && s.length > 12 ? s.slice(0, 8) + "..." + s.slice(-4) : s ? "***" : "");

/** 客户端断开时中止上游请求，避免白烧额度 */
function abortSignalFor(res) {
  const ac = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) ac.abort(new Error("客户端已断开"));
  });
  return ac.signal;
}

function log(...args) {
  const t = new Date().toTimeString().slice(0, 8);
  console.log(`[${t}]`, ...args);
}

/* ================================================================== */
/* 路由处理                                                           */
/* ================================================================== */

/** 把上游响应原样转发给客户端（chat/completions 的情况） */
async function pipeRaw(res, upstream, wantsStream, { remapModel } = {}) {
  const headers = {
    "Content-Type": wantsStream ? "text/event-stream; charset=utf-8" : "application/json; charset=utf-8",
    ...CORS,
  };
  if (wantsStream) {
    headers["Cache-Control"] = "no-cache, no-transform";
    headers["Connection"] = "keep-alive";
    headers["X-Accel-Buffering"] = "no";
  }
  res.writeHead(200, headers);
  if (!upstream.body) return res.end();

  const decoder = new TextDecoder();
  let tail = "";

  if (!wantsStream) {
    let text = await upstream.text();
    tail = text.slice(-4000);
    if (remapModel) text = patchModelInJson(text, remapModel);
    res.end(text);
    return usageFromTail(tail);
  }

  const patcher = remapModel ? makeSseModelPatcher(remapModel) : null;
  for await (const chunk of upstream.body) {
    if (res.destroyed) break;
    const text = decoder.decode(chunk, { stream: true });
    tail = (tail + text).slice(-4000);
    res.write(patcher ? patcher.push(text) : text);
  }
  if (patcher) res.write(patcher.flush());
  res.end();
  return usageFromTail(tail);
}

function patchModelInJson(text, model) {
  try {
    const j = JSON.parse(text);
    if (j && typeof j === "object" && j.model !== undefined) j.model = model;
    return JSON.stringify(j);
  } catch {
    return text;
  }
}

/** 流式响应里把 model 字段改回客户端请求的名字（用了别名时更友好） */
function makeSseModelPatcher(model) {
  let rest = "";
  const patchLine = (line) => {
    const cr = line.endsWith("\r") ? "\r" : "";
    const body = cr ? line.slice(0, -1) : line;
    if (!body.startsWith("data:")) return line;
    const payload = body.slice(5).trim();
    if (!payload || payload === "[DONE]") return line;
    try {
      const j = JSON.parse(payload);
      if (j && typeof j === "object" && j.model !== undefined) j.model = model;
      return "data: " + JSON.stringify(j) + cr;
    } catch {
      return line;
    }
  };
  return {
    push(text) {
      rest += text;
      let idx;
      let out = "";
      while ((idx = rest.indexOf("\n")) >= 0) {
        out += patchLine(rest.slice(0, idx)) + "\n";
        rest = rest.slice(idx + 1);
      }
      return out;
    },
    flush() {
      const l = rest;
      rest = "";
      return l ? patchLine(l) : "";
    },
  };
}

/**
 * 从响应文本里抽出最后一个 usage 对象。
 * 上游的 usage 里带嵌套子对象（prompt_tokens_details 等），正则匹配不可靠，
 * 所以这里用花括号配对精确截取。
 */
function extractUsage(text) {
  const KEY = '"usage"';
  let idx = text.lastIndexOf(KEY);
  while (idx !== -1) {
    const start = text.indexOf("{", idx + KEY.length);
    if (start !== -1) {
      let depth = 0;
      let inStr = false;
      let esc = false;
      for (let j = start; j < text.length; j++) {
        const c = text[j];
        if (inStr) {
          if (esc) esc = false;
          else if (c === "\\") esc = true;
          else if (c === '"') inStr = false;
        } else if (c === '"') inStr = true;
        else if (c === "{") depth++;
        else if (c === "}") {
          depth--;
          if (depth === 0) {
            try {
              const obj = JSON.parse(text.slice(start, j + 1));
              if (obj && typeof obj === "object" && ("prompt_tokens" in obj || "input_tokens" in obj)) return obj;
            } catch {
              /* 截取不完整，继续往前找 */
            }
            break;
          }
        }
      }
    }
    idx = text.lastIndexOf(KEY, idx - 1);
  }
  return null;
}

function usageFromTail(tail) {
  return extractUsage(tail);
}

/** 流式：上游事件 -> 客户端协议 */
async function pipeTranslated(res, upstream, converter, { doneMarker }) {
  res.writeHead(200, {
    "Content-Type": doneMarker ? "text/event-stream; charset=utf-8" : "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
    ...CORS,
  });
  let first = true;
  try {
    for await (const evt of readSse(upstream.body)) {
      if (res.destroyed) break;
      if (first && evt.type === "error") throw new Error(evt.error?.message || "上游返回错误");
      first = false;
      for await (const out of converter.push(evt)) res.write(out);
    }
  } catch (e) {
    log("流式转换中断:", e.message);
  }
  if (doneMarker) res.write(doneMarker);
  res.end();
  return converter.result();
}

/* ---------------------- /v1/chat/completions ---------------------- */

async function handleChatCompletions(req, res) {
  const body = await readBody(req);
  const { clientModel, model, route, thinking } = resolveModel(body.model);
  const wantsStream = !!body.stream;
  const remapModel = clientModel && clientModel !== model ? clientModel : null;

  // 记录一份上下文快照，方便在控制台里看「模型到底收到了什么」
  try {
    captureContext(body, model, route);
  } catch {
    /* 记录失败不影响请求 */
  }

  // 1) 按模型所属协议，把请求体翻译成上游需要的形状
  const build = (src) => {
    const b = applyThinking({ ...src, model }, thinking, req);
    if (route === "messages") return { path: "/messages", body: chatToAnthropic(b) };
    if (route === "responses") return { path: "/responses", body: chatToResponses(b) };
    if (route === "google") {
      // Gemini 用 Google 原生协议：POST /models/<id>:generateContent
      const suffix = wantsStream ? ":streamGenerateContent?alt=sse" : ":generateContent";
      return {
        path: `/models/${encodeURIComponent(model)}${suffix}`,
        body: chatToGoogle(b),
        base: CONSOLE_ONLY_MODELS.has(model) ? CONSOLE_BASE : null,
      };
    }
    return { path: "/chat/completions", body: b };
  };

  let req1 = build(body);
  let result = await callUpstream(req1.path, req1.body, req, { signal: abortSignalFor(res), baseOverride: req1.base }).catch((e) => ({ ok: false, status: 502, text: String(e.message) }));

  // 2) 有些客户端会带上上游不认的字段，400 时用精简过的请求再试一次
  if (!result.ok && result.status === 400) {
    const req2 = build(sanitizeBody(body));
    log(`上游 400，用精简请求重试:`, result.text.slice(0, 160));
    result = await callUpstream(req2.path, req2.body, req, { signal: abortSignalFor(res), baseOverride: req2.base }).catch((e) => ({ ok: false, status: 502, text: String(e.message) }));
  }

  if (!result.ok) {
    record(model, null, false, req._relayKey);
    log(`✗ ${model} ${result.status} ${result.text.slice(0, 200)}`);
    return sendJson(res, result.status, safeUpstreamError(result.status, result.text));
  }

  log(`→ ${model}${remapModel ? ` (${remapModel})` : ""} [${result.cred.label}] ${route}/${wantsStream ? "stream" : "json"}`);

  // 3) 按协议把响应翻译回 OpenAI 格式
  if (route === "chat") {
    const usage = await pipeRaw(res, result.res, wantsStream, { remapModel });
    record(model, usage, true, req._relayKey, result.cred);
    return;
  }

  if (route === "messages") {
    if (wantsStream) {
      const conv = anthropicStreamToChat(model);
      const usage = await pipeTranslated(res, result.res, conv, { doneMarker: SSE_DONE });
      record(model, usage, true, req._relayKey, result.cred);
    } else {
      const json = await result.res.json();
      const out = anthropicToChat(json);
      out.model = clientModel || model;
      record(model, out.usage, true, req._relayKey, result.cred);
      sendJson(res, 200, out);
    }
    return;
  }

  // route === "responses"
  if (route === "responses") {
    if (wantsStream) {
      const conv = responsesStreamToChat(model);
      const usage = await pipeTranslated(res, result.res, conv, { doneMarker: SSE_DONE });
      record(model, usage, true, req._relayKey, result.cred);
    } else {
      const json = await result.res.json();
      const out = responsesToChat(json);
      out.model = clientModel || model;
      record(model, out.usage, true, req._relayKey, result.cred);
      sendJson(res, 200, out);
    }
    return;
  }

  // route === "google"（Gemini 原生协议）
  if (wantsStream) {
    const conv = googleStreamToChat(model);
    const usage = await pipeTranslated(res, result.res, conv, { doneMarker: SSE_DONE });
    record(model, usage, true, req._relayKey, result.cred);
  } else {
    const json = await result.res.json();
    const out = googleToChat(json);
    out.model = clientModel || model;
    record(model, out.usage, true, req._relayKey, result.cred);
    sendJson(res, 200, out);
  }
}

function safeUpstreamError(status, text) {
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* ignore */
  }
  const msg = parsed?.error?.message || parsed?.message || text.slice(0, 500) || "upstream error";
  let hint = "";

  // 把常见的上游报错翻译成「该去哪里改」
  if (/trains on request data/i.test(msg)) {
    hint =
      "（这个模型会用你的请求数据训练。需要到 OpenCode Console → Settings → Privacy 里打开「允许会使用请求数据的付费端点」，而且这类模型通常有地区限制）";
  } else if (/insufficient account funds|require.*balance|add credits/i.test(msg)) {
    hint = "（这是 Console 按量付费模型，账户余额不足。需要到 opencode.ai/console 充值，或换用 Go 订阅里的模型）";
  } else if (/requires? Global regions|privacy settings/i.test(msg)) {
    hint = "（这个模型要求工作区的隐私设置选 Global。到 OpenCode Console → Settings → Privacy 改一下）";
  } else if (/subscription|entitlement required/i.test(msg)) {
    hint = "（当前账户没有这个模型所在的订阅，换一个账户或换用 Go 订阅里的模型）";
  } else if (status === 401) {
    hint = "（凭据无效：请在 https://opencode.ai/console 重新生成 API key，或在「上游账户」里重新登录）";
  } else if (status === 403) {
    hint = "（账号没有 Go 订阅，或该模型在你所在地区不可用）";
  } else if (status === 402) {
    hint = "（账户余额不足，这是按量付费模型）";
  } else if (status === 429 && !/endpoint is unavailable/i.test(msg)) {
    hint = "（额度用尽或请求过于频繁）";
  }

  return { error: { message: msg + hint, type: parsed?.error?.type || "upstream_error", code: status } };
}

/* ---------------------- /v1/models ---------------------- */

let modelsCache = { at: 0, data: null, pending: null };

/** 后台刷新上游模型列表（不阻塞客户端请求，上游挂了也不影响酒馆拉列表） */
function refreshModelCache() {
  if (modelsCache.pending) return;
  if (modelsCache.data && Date.now() - modelsCache.at < 10 * 60_000) return;
  modelsCache.pending = (async () => {
    for await (const cred of auth.candidates(false)) {
      try {
        const r = await fetch(`${BASE}/models`, {
          headers: { Authorization: `Bearer ${cred.token}`, "User-Agent": cfg.upstream.userAgent },
          signal: AbortSignal.timeout(15_000),
        });
        if (r.ok) {
          const j = await r.json();
          modelsCache = { ...modelsCache, at: Date.now(), data: j.data || [] };
          return;
        }
      } catch {
        /* 试下一个凭据 */
      }
    }
  })()
    .catch(() => {})
    .finally(() => {
      modelsCache.pending = null;
    });
}

/** 模型列表永远本地秒回，不依赖上游网络 */
async function handleModels(req, res) {
  refreshModelCache();
  const upstreamList = modelsCache.data || [];
  const upstreamIds = new Set(upstreamList.map((m) => m.id));
  // 只有上游列表看起来是「完整」的时候才敢据此判断下线；
  // 列表拉取失败或异常偏少（比如测试用的假上游）时不做过滤，免得把整张表清空。
  const upstreamKnown = upstreamIds.size >= 8;

  // 上游已经不提供的模型（比如被废弃的 deepseek-v4-flash）不再暴露给客户端，
  // 否则选了只会拿到 410。上游列表拉取失败时不做过滤，避免把整张表清空。
  // Console 按量付费模型本来就不在 Go 列表里，不算下线。
  const isStale = (id) =>
    upstreamKnown && !upstreamIds.has(id) && !CONSOLE_ONLY_MODELS.has(id) ||
    // 上游报「Unsupported model」的，也别暴露给客户端
    Boolean(capabilityTable[id]?.unavailable);

  const ids = new Set();
  for (const id of ROUTE_OF.keys()) if (!isStale(id)) ids.add(id);
  for (const id of upstreamIds) if (!isStale(id)) ids.add(id);

  const data = [...ids].sort().map((id) => ({
    id,
    object: "model",
    created: 1791904200,
    owned_by: "opencode",
    name: MODEL_NAMES[id] || id,
    route: ROUTE_OF.get(id) || "chat",
  }));
  sendJson(res, 200, { object: "list", data });
}

/* ---------------------- /v1/messages（Anthropic 协议入口） ---------------------- */

async function handleMessages(req, res) {
  const body = await readBody(req);
  const { model, route } = resolveModel(body.model);

  if (route === "messages") {
    body.model = model;
    const result = await callUpstream("/messages", body, req, { signal: abortSignalFor(res) });
    if (!result.ok) {
      record(model, null, false, req._relayKey);
      return sendJson(res, result.status, safeUpstreamError(result.status, result.text));
    }
    if (body.stream) {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
        ...CORS,
      });
      for await (const chunk of result.res.body) res.write(chunk);
      res.end();
    } else {
      const json = await result.res.json();
      sendJson(res, 200, json);
    }
    record(model, null, true, req._relayKey, result.cred);
    return;
  }

  // 其他模型：翻译成 OpenAI Chat 请求
  const chatBody = anthropicRequestToChat({ ...body, model });
  const result = await callUpstream("/chat/completions", chatBody, req, { signal: abortSignalFor(res) });
  if (!result.ok) {
    record(model, null, false, req._relayKey);
    return sendJson(res, result.status, safeUpstreamError(result.status, result.text));
  }
  if (chatBody.stream) {
    const conv = chatStreamToAnthropic(model);
    await pipeTranslated(res, result.res, conv, { doneMarker: null });
  } else {
    const json = await result.res.json();
    sendJson(res, 200, chatToAnthropicResponse(json, model));
  }
  record(model, null, true, req._relayKey, result.cred);
}

/* ---------------------- /v1/responses（Responses 协议入口） ---------------------- */

async function handleResponses(req, res) {
  const body = await readBody(req);
  const { model, route } = resolveModel(body.model);
  body.model = model;

  if (route === "responses") {
    const result = await callUpstream("/responses", body, req, { signal: abortSignalFor(res) });
    if (!result.ok) {
      record(model, null, false, req._relayKey);
      return sendJson(res, result.status, safeUpstreamError(result.status, result.text));
    }
    if (body.stream) {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
        ...CORS,
      });
      for await (const chunk of result.res.body) res.write(chunk);
      res.end();
    } else {
      sendJson(res, 200, await result.res.json());
    }
    record(model, null, true, req._relayKey, result.cred);
    return;
  }

  // 翻译成 chat/completions
  const messages = [];
  if (typeof body.instructions === "string" && body.instructions) messages.push({ role: "system", content: body.instructions });
  const input = body.input;
  if (typeof input === "string") messages.push({ role: "user", content: input });
  else if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === "string") messages.push({ role: "user", content: item });
      else if (item?.role) messages.push({ role: item.role, content: item.content });
    }
  }
  const chatBody = { model, messages, stream: !!body.stream };
  if (body.max_output_tokens) chatBody.max_tokens = body.max_output_tokens;
  if (typeof body.temperature === "number") chatBody.temperature = body.temperature;

  const result = await callUpstream("/chat/completions", chatBody, req, { signal: abortSignalFor(res) });
  if (!result.ok) {
    record(model, null, false, req._relayKey);
    return sendJson(res, result.status, safeUpstreamError(result.status, result.text));
  }
  const json = await result.res.json();
  const text = json.choices?.[0]?.message?.content ?? "";
  sendJson(res, 200, {
    id: json.id,
    object: "response",
    created_at: json.created,
    status: "completed",
    model,
    output: [
      {
        id: "msg_" + crypto.randomBytes(6).toString("hex"),
        type: "message",
        role: "assistant",
        status: "completed",
        content: [{ type: "output_text", text, annotations: [] }],
      },
    ],
    output_text: text,
    usage: {
      input_tokens: json.usage?.prompt_tokens || 0,
      output_tokens: json.usage?.completion_tokens || 0,
      total_tokens: json.usage?.total_tokens || 0,
    },
  });
  record(model, json.usage, true, req._relayKey, result.cred);
}

/* ---------------------- 状态页 ---------------------- */

/* ================================================================== */
/* 向量化 / 重排（转发到别的服务，OpenCode Go 本身没有这类模型）        */
/* ================================================================== */

let ollamaCache = { at: 0, found: null };

/** 探测本机有没有 Ollama，以及它装了哪些向量化模型 */
async function detectOllama(force = false) {
  if (!force && ollamaCache.found && Date.now() - ollamaCache.at < 120_000) return ollamaCache.found;
  const base = cfg.extra?.ollamaURL || "http://127.0.0.1:11434";
  try {
    const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    const all = (j.models || []).map((m) => m.name);
    // 常见向量化模型的命名特征
    const embedModels = all.filter((n) => /bge|nomic|embed|mxbai|gte|jina|e5|paraphrase/i.test(n));
    const found = { url: `${base}/v1`, models: embedModels, all, ok: true };
    ollamaCache = { at: Date.now(), found };
    return found;
  } catch {
    ollamaCache = { at: Date.now(), found: null };
    return null;
  }
}

/** 转发请求到外部服务（向量化 / 重排 / 上游） */
async function forwardTo(url, apiKey, payload, timeoutMs = 120_000, extraHeaders = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        ...extraHeaders,
      },
      body: JSON.stringify(payload),
      signal: ac.signal,
    });
    return { ok: r.ok, status: r.status, text: await r.text() };
  } finally {
    clearTimeout(t);
  }
}

/** 用对话模型做重排（没有专门的 rerank 服务时的兜底方案） */
async function llmRerank(body) {
  const query = String(body.query || body.search_query || "");
  const docs = Array.isArray(body.documents) ? body.documents : Array.isArray(body.docs) ? body.docs : [];
  if (!query || !docs.length) throw new Error("rerank 需要 query 和 documents");
  const list = docs
    .map((d, i) => {
      const text = typeof d === "string" ? d : d?.text || d?.content || JSON.stringify(d);
      return `[${i}] ${String(text).slice(0, 600)}`;
    })
    .join("\n");
  const wantModel = cfg.extra?.rerank?.llmModel || "glm-5.3-flash-nothink";
  // 走和中转站一样的解析：剥掉 -nothink 后缀、查别名、决定要不要关思考
  const { model: resolvedModel, thinking } = resolveModel(wantModel);

  // 提示词刻意做成「一行一个 编号: 分数」——比要求模型吐 JSON 稳得多，
  // 实测 GLM 系列经常无视「只输出 JSON」的指令，但格式化的键值行基本不会错。
  const payload = applyThinking(
    {
      model: resolvedModel,
      messages: [
        {
          role: "system",
          content:
            "你是检索结果重排器。给每个候选文档与查询的相关性打分，0 = 完全无关，10 = 完全切题。\n" +
            "只输出下面这种格式，一行一个文档，不要任何解释、标题或代码块：\n" +
            "编号: 分数",
        },
        {
          role: "user",
          content: `查询：${query}\n\n候选文档：\n${list}\n\n请按格式输出 ${docs.length} 行（编号从 0 开始）：`,
        },
      ],
      max_tokens: 60 + docs.length * 18,
      temperature: 0,
      stream: false,
    },
    // 重排是个内部工具调用，别跟着全局「思维强度=max」一起变慢
    "none",
    null
  );

  const session = crypto.createHash("sha256").update("rerank:" + query).digest("hex").slice(0, 32);
  const headers = {
    "User-Agent": cfg.upstream.userAgent,
    "x-opencode-session": session, // 上游强制要求，少了会直接 400
  };
  let last = null;
  for await (const cred of auth.candidates(false)) {
    const r = await forwardTo(`${BASE}/chat/completions`, cred.token, payload, 180_000, headers);
    if (r.ok) {
      last = r;
      auth.using = cred.label;
      break;
    }
    last = r;
  }
  if (!last?.ok) throw new Error(`重排模型调用失败：${String(last?.text || "").slice(0, 150)}`);

  const j = JSON.parse(last.text);
  const content = j.choices?.[0]?.message?.content || "";
  const parsed = parseRerankScores(content, docs.length);
  if (!parsed.length) throw new Error("重排模型没有返回可解析的分数：" + JSON.stringify(content.slice(0, 140)));

  const scored = parsed
    .map((x) => ({
      index: x.index,
      relevance_score: Math.max(0, Math.min(10, x.score)) / 10,
      document: typeof docs[x.index] === "string" ? { text: docs[x.index] } : docs[x.index],
    }))
    .sort((a, b) => b.relevance_score - a.relevance_score || a.index - b.index);

  return {
    results: scored,
    model: wantModel,
    resolvedModel,
    usage: j.usage || null,
    source: "llm",
    note: "由对话模型打分，质量不如专用重排模型；要更好的效果可在「配置」页填一个 rerank 服务",
  };
}

/**
 * 从模型输出里抠出「编号 / 分数」。依次尝试：
 *   1) JSON 数组（[{"index":0,"score":8}] 或 [[0,8]]）
 *   2) 一行一个 "编号: 分数" / "编号 - 分数" / "[编号] 分数"
 *   3) 纯编号列表 "2,0,1"（按出现顺序当作排名给分）
 */
function parseRerankScores(content, docCount) {
  const text = String(content || "");
  const out = new Map();

  // 1) JSON
  const jsonMatch = /\[[\s\S]*\]/.exec(text);
  if (jsonMatch) {
    try {
      const arr = JSON.parse(jsonMatch[0]);
      if (Array.isArray(arr)) {
        for (const item of arr) {
          if (Array.isArray(item) && item.length >= 2) out.set(Number(item[0]), Number(item[1]));
          else if (item && typeof item === "object" && item.index !== undefined)
            out.set(Number(item.index), Number(item.score ?? item.relevance_score));
        }
      }
    } catch {
      /* 继续往下试 */
    }
  }

  // 2) 键值行
  if (!out.size) {
    const re = /^\s*\[?(\d{1,3})\]?\s*[:：\-–—=]\s*(\d{1,3}(?:\.\d+)?)/gm;
    let m;
    while ((m = re.exec(text))) {
      const i = Number(m[1]);
      const s = Number(m[2]);
      if (i >= 0 && i < docCount && Number.isFinite(s)) out.set(i, s);
    }
  }

  // 3) 纯编号顺序（当成排名，第一名 10 分往下递减）
  if (!out.size) {
    const order = [...text.matchAll(/\d{1,3}/g)].map((m) => Number(m[0])).filter((n) => n >= 0 && n < docCount);
    const uniq = [...new Set(order)];
    uniq.forEach((idx, rank) => out.set(idx, 10 - (rank / Math.max(1, uniq.length - 1)) * 10));
  }

  return [...out.entries()].filter(([i, s]) => i >= 0 && i < docCount && Number.isFinite(s)).map(([index, score]) => ({ index, score }));
}

/** /v1/embeddings：转发到配置的向量化服务，没配就自动找本机 Ollama */
async function handleEmbeddings(req, res) {
  const body = await readBody(req, 16 * 1024 * 1024);
  const conf = cfg.extra?.embedding || {};
  let url = (conf.baseURL || "").replace(/\/+$/, "");
  let model = conf.model || body.model;

  if (!url) {
    const ollama = await detectOllama();
    if (ollama && ollama.models.length) {
      url = ollama.url;
      if (!model || !ollama.models.includes(model)) model = ollama.models[0];
    }
  }
  if (!url) {
    return sendError(
      res,
      501,
      "中转站没有配置向量化服务。OpenCode Go 本身不提供 embedding 模型。" +
        "可以装个 Ollama 并 ollama pull bge-m3（中转站会自动识别），或在「配置」页填一个兼容 OpenAI 的向量化服务。",
      "not_configured"
    );
  }

  const payload = { ...body, model: model || body.model };
  const r = await forwardTo(`${url}/embeddings`, conf.apiKey, payload);
  res.writeHead(r.ok ? 200 : r.status, { "Content-Type": "application/json; charset=utf-8", ...CORS, ...SECURITY_HEADERS });
  return res.end(r.text);
}

/** /v1/rerank：优先转发到配置的服务，也可以让对话模型来打分 */
async function handleRerank(req, res) {
  const body = await readBody(req, 16 * 1024 * 1024);
  const conf = cfg.extra?.rerank || {};
  const mode = conf.mode || "auto";
  const url = (conf.baseURL || "").replace(/\/+$/, "");

  if (mode === "off") {
    return sendError(res, 501, "重排在配置里被关掉了", "not_configured");
  }

  // 1) 有专门的重排服务就用它
  if (url && (mode === "provider" || mode === "auto")) {
    const payload = { ...body, model: conf.model || body.model };
    const r = await forwardTo(`${url}/rerank`, conf.apiKey, payload);
    if (r.ok || mode === "provider") {
      res.writeHead(r.ok ? 200 : r.status, { "Content-Type": "application/json; charset=utf-8", ...CORS, ...SECURITY_HEADERS });
      return res.end(r.text);
    }
    log(`重排服务返回 ${r.status}，回退到对话模型打分`);
  }

  // 2) 兜底：用对话模型打分（需要 OpenCode Go 可用）
  if (mode === "llm" || mode === "auto") {
    try {
      const out = await llmRerank(body);
      return sendJson(res, 200, out);
    } catch (e) {
      return sendError(
        res,
        502,
        `${e.message}。提示：OpenCode Go 没有专门的 rerank 模型，中转站可以用对话模型兜底打分（质量不如专用重排模型）。` +
          "想要更好的效果，可以在「配置」页填一个专门的 rerank 服务。",
        "rerank_failed"
      );
    }
  }

  return sendError(res, 501, "没有可用的重排服务", "not_configured");
}

/* ================================================================== */
/* 配置读写                                                           */
/* ================================================================== */

/** 保存配置到 config.json，并热更新内存里的配置 */
function saveConfig(patch) {
  const current = fs.existsSync(CONFIG_PATH) ? JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")) : {};
  const next = { ...current };

  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === "object" && !Array.isArray(v) && next[k] && typeof next[k] === "object" && !Array.isArray(next[k])) {
      next[k] = { ...next[k], ...v };
    } else {
      next[k] = v;
    }
  }
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), "utf8");

  // ---- 热更新 ----
  const restartNeeded = [];
  if (patch.upstream) {
    const before = cfg.upstream.baseURL;
    Object.assign(cfg.upstream, patch.upstream);
    if (patch.upstream.baseURL && patch.upstream.baseURL !== before) {
      BASE = String(cfg.upstream.baseURL).replace(/\/+$/, "");
      modelsCache = { at: 0, data: null, pending: null };
    }
  }
  if (patch.auth) Object.assign(cfg.auth, patch.auth);
  if (patch.host !== undefined && patch.host !== cfg.host) {
    cfg.host = patch.host;
    restartNeeded.push("host");
  }
  if (patch.port !== undefined && Number(patch.port) !== cfg.port) {
    cfg.port = Number(patch.port);
    restartNeeded.push("port");
  }
  if (patch.apiKeys !== undefined) cfg.apiKeys = patch.apiKeys;
  if (patch.thinking !== undefined) cfg.thinking = patch.thinking;
  if (patch.openBrowser !== undefined) cfg.openBrowser = patch.openBrowser;
  if (patch.aliases !== undefined) cfg.aliases = patch.aliases;
  if (patch.plan !== undefined) usage.setPlan(patch.plan);
  if (patch.nothinkVariants !== undefined) cfg.nothinkVariants = patch.nothinkVariants;
  if (patch.appearance !== undefined) {
    cfg.appearance = { ...(cfg.appearance || {}), ...patch.appearance };
  }
  if (patch.extra !== undefined) {
    const e = patch.extra || {};
    cfg.extra = {
      ...(cfg.extra || {}),
      ...e,
      embedding: { ...(cfg.extra?.embedding || {}), ...(e.embedding || {}) },
      rerank: { ...(cfg.extra?.rerank || {}), ...(e.rerank || {}) },
    };
    ollamaCache = { at: 0, found: null }; // 配置变了就重新探测
  }
  if (patch.capabilities !== undefined) {
    cfg.capabilities = { ...(cfg.capabilities || {}), ...patch.capabilities };
    capabilityTable = loadCapabilities();
  }
  if (patch.models !== undefined) {
    Object.assign(cfg.models, patch.models);
    rebuildRoutes();
  }
  if (patch.logLevel !== undefined) cfg.logLevel = patch.logLevel;

  return { restartNeeded };
}

const BASE_ROUTES = JSON.parse(JSON.stringify(MODEL_ROUTES));

function rebuildRoutes() {
  ROUTE_OF.clear();
  for (const [route, list] of Object.entries(BASE_ROUTES)) for (const m of list) ROUTE_OF.set(m, route);
  for (const [m, route] of Object.entries(cfg.models || {})) if (route) ROUTE_OF.set(m, route);
}

/* ================================================================== */
/* 状态汇总（给前端页面用）                                            */
/* ================================================================== */

async function buildStatus({ includeHiddenAccounts = false } = {}) {
  await auth.prime();
  const d = auth.describe();
  const mem = process.memoryUsage();
  return {
    version: VERSION,
    ok: true,
    uptime: Math.floor((Date.now() - stats.startedAt) / 1000),
    startedAt: stats.startedAt,
    server: {
      host: cfg.host,
      port: cfg.port,
      baseURL: `http://${cfg.host === "0.0.0.0" ? "127.0.0.1" : cfg.host}:${cfg.port}/v1`,
      lanURLs:
        cfg.host === "0.0.0.0"
          ? Object.values(os.networkInterfaces())
              .flat()
              .filter((i) => i && i.family === "IPv4" && !i.internal)
              .map((i) => `http://${i.address}:${cfg.port}/v1`)
          : [],
      node: process.version,
      memoryMB: Math.round(mem.rss / 1024 / 1024),
    },
    upstream: {
      baseURL: BASE,
      keyCount: (cfg.upstream.keys || []).length,
      keysMasked: (cfg.upstream.keys || []).map(mask),
      userAgent: cfg.upstream.userAgent,
      sessionMode: cfg.upstream.sessionMode,
      timeoutMs: cfg.upstream.requestTimeoutMs,
    },
    auth: {
      ...d,
      mode: cfg.auth.mode,
      orgName: cfg.auth.orgName,
      ready: d.apiKeysConfigured > 0 || Boolean(d.desktopAccount),
      health: auth.health(),
      accounts: await accountList(false, { includeHidden: Boolean(includeHiddenAccounts) }),
      hiddenCount: (cfg.auth.hiddenAccounts || []).length,
    },
    client: {
      requireKey: (cfg.apiKeys || []).length > 0 || keyStore.items.length > 0,
      keyCount: keyStore.items.length,
      masterCount: (cfg.apiKeys || []).length,
      keysMasked: (cfg.apiKeys || []).map(mask),
      // 主密钥和访问密钥重复的个数（重复会让额度失效、请求记录错乱）
      duplicateMasters: (cfg.apiKeys || []).filter((k) => keyStore.items.some((v) => v.key === k)).length,
    },
    supervised: process.env.RELAY_SUPERVISED === "1",
    runtime: {
      thinking: cfg.thinking,
      openBrowser: cfg.openBrowser !== false,
      modelCount: ROUTE_OF.size,
      routing: Object.fromEntries(["chat", "messages", "responses", "google"].map((r) => [r, [...ROUTE_OF.entries()].filter(([, v]) => v === r).map(([k]) => k)])),
    },
    stats: {
      requests: stats.requests,
      errors: stats.errors,
      sessionTokens: stats.tokens,
    },
    usage: usage.summary(),
    pricing: PRICES,
    peak: isPeak(),
    official: officialSnapshot(),
    appearance: appearancePayload(),
    capabilities: capabilityTable,
    extra: extraStatus(),
  };
}

const _quotaBgAt = new Map();

/** 凭据列表 + 实时额度（withQuota=false 时立即返回缓存，若缺失/过期则在后台无阻塞刷新） */
async function accountList(withQuota = true, { includeHidden = false } = {}) {
  const list = await auth.accountsStatus({ includeHidden });
  const nowTs = Date.now();
  for (const a of list) {
    const token =
      a._token ||
      (a.kind === "desktop"
        ? (auth.accounts || []).find((x) => `desktop:${x.id}` === a.id)?.access
        : (cfg.upstream.keys || [])[Number(String(a.id).split(":")[1])]);
    delete a._token;
    if (!withQuota) {
      const entry = official.peekQuotaEntry(a.id, 20_000);
      a.quota = entry?.value ?? null;
      a.quotaAt = entry?.at ?? null;
      if (token && (!entry || entry.stale) && nowTs - (_quotaBgAt.get(a.id) || 0) > 12_000) {
        _quotaBgAt.set(a.id, nowTs);
        official.quotaFor(token, a.id).catch(() => {});
      }
    } else {
      try {
        a.quota = token ? await official.quotaFor(token, a.id) : null;
        a.quotaAt = Date.now();
      } catch {
        a.quota = official.peekQuota(a.id);
      }
    }
    if (!a.disabled) {
      if (a.quota?.status === "unsubscribed") {
        a.health = "unsubscribed";
        a.reason = a.quota.error || "Go 订阅已到期";
      } else if (a.quota?.status === "unauthorized") {
        a.health = "expired";
        a.reason = a.quota.error || "登录态已失效";
      }
    }
  }
  return list;
}

/** 向量化 / 重排的可用状态 */
function extraStatus() {
  const e = cfg.extra || {};
  return {
    embedding: {
      configured: Boolean(e.embedding?.baseURL),
      baseURL: e.embedding?.baseURL || "",
      model: e.embedding?.model || "",
      ollama: ollamaCache.found ? { url: ollamaCache.found.url, models: ollamaCache.found.models } : null,
    },
    rerank: {
      mode: e.rerank?.mode || "auto",
      configured: Boolean(e.rerank?.baseURL),
      baseURL: e.rerank?.baseURL || "",
      model: e.rerank?.model || "",
      llmModel: e.rerank?.llmModel || "glm-5.3-flash-nothink",
    },
    ollamaURL: e.ollamaURL || "http://127.0.0.1:11434",
  };
}

/** 官方用量快照：只返回缓存，过期的在后台刷新，避免拖慢状态接口 */
let officialRefreshAt = 0;
function officialSnapshot() {
  const t = Date.now();
  if (t - officialRefreshAt > 30_000) {
    officialRefreshAt = t;
    official.quota().catch(() => {});
    official.goStatus().catch(() => {});
  }
  const q = [...official.cache.entries()].find(([k, v]) => k.startsWith("quota:") && v?.value?.status === "ok")?.[1];
  const g = official.cache.get("goStatus");
  return {
    quota: q?.value ?? null,
    goStatus: g?.value ?? null,
    quotaAt: q?.at ?? null,
    goStatusAt: g?.at ?? null,
    lastError: official.lastError,
  };
}

function modelsPayload() {
  refreshModelCache();
  const upstreamIds = new Set((modelsCache.data || []).map((m) => m.id));
  const upstreamKnown = upstreamIds.size >= 8;
  const ids = new Set([...ROUTE_OF.keys(), ...upstreamIds]);
  const now = new Date();
  const list = [...ids].sort().map((id) => {
    const p = priceOf(id, now);
    const limit = limitOf(id, usage.plan);
    const cap = capabilityTable[id] || null;
    return {
      id,
      name: MODEL_NAMES[id] || id,
      route: ROUTE_OF.get(id) || "chat",
      upstream: upstreamIds.has(id),
      // 上游已经不提供这个模型（通常是废弃），控制台里单独标出来
      deprecated: upstreamKnown && !upstreamIds.has(id) && !CONSOLE_ONLY_MODELS.has(id),
      unavailable: Boolean(cap?.unavailable),
      consoleOnly: CONSOLE_ONLY_MODELS.has(id),
      price: p ? { in: p.in, out: p.out, cached: p.cached } : null,
      limit,
      free: p ? p.in === 0 && p.out === 0 : false,
      capabilities: cap
        ? {
            vision: !!cap.vision,
            tools: !!cap.tools,
            reasoning: !!cap.reasoning,
            json: !!cap.json,
          }
        : null,
      // 上下文窗口和最大输出，来自 models.dev（OpenCode 官方用的就是这个库）
      context: modelLimits[id]?.context ?? null,
      maxOutput: modelLimits[id]?.output ?? null,
      restricted: /^(gpt-|muse-spark|beam-free)/.test(id),
    };
  });
  return list.sort((a, b) => a.id.localeCompare(b.id));
}

function recentLogs(n = 200) {
  if (!LOG_FILE || !fs.existsSync(LOG_FILE)) return [];
  try {
    const text = fs.readFileSync(LOG_FILE, "utf8");
    return text.split(/\r?\n/).filter(Boolean).slice(-n);
  } catch {
    return [];
  }
}

/* ================================================================== */
/* 静态页面                                                           */
/* ================================================================== */

const PUBLIC_DIR = path.join(ROOT, "public");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function serveStatic(res, relPath) {
  const rel = relPath.replace(/^\/+/, "");
  const file = path.resolve(PUBLIC_DIR, rel || "index.html");
  if (!file.startsWith(PUBLIC_DIR)) return false;
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    return false;
  }
  if (!st.isFile()) return false;
  res.writeHead(200, {
    "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
    "Cache-Control": "no-cache",
    "Content-Length": st.size,
  });
  fs.createReadStream(file).pipe(res);
  return true;
}

function isLoopback(req) {
  const ip = req.socket.remoteAddress || "";
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
}

/* ================================================================== */
/* 管理 API                                                           */
/* ================================================================== */

/** 用中转站自己的接口跑一次真实对话，用于页面上的「测试」 */
async function handleTest(req, res) {
  const body = await readBody(req);
  const model = String(body.model || "deepseek-v4.1-flash-nothink");
  const messages = Array.isArray(body.messages) && body.messages.length
    ? body.messages
    : [{ role: "user", content: String(body.prompt || "你好，请用一句话自我介绍") }];
  const maxTokens = Number(body.max_tokens) > 0 ? Number(body.max_tokens) : 300;
  const stream = body.stream === true;

  const payload = { model, messages, max_tokens: maxTokens, stream };
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${INTERNAL_TOKEN}` };

  const host = cfg.host === "0.0.0.0" || cfg.host === "::" ? "127.0.0.1" : cfg.host;
  const t0 = Date.now();
  try {
    const r = await fetch(`http://${host}:${cfg.port}/v1/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(Math.max(120_000, Number(body.timeout) || 0)),
    });
    const ms = Date.now() - t0;
    if (!r.ok) {
      const text = await r.text();
      let msg = text.slice(0, 400);
      try {
        msg = JSON.parse(text).error?.message || msg;
      } catch {}
      return sendJson(res, 200, { ok: false, ms, status: r.status, error: msg });
    }
    if (stream) {
      res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", ...CORS });
      for await (const chunk of r.body) res.write(chunk);
      return res.end();
    }
    const j = await r.json();
    const msg = j.choices?.[0]?.message || {};
    return sendJson(res, 200, {
      ok: true,
      ms,
      model,
      content: msg.content || "",
      reasoning: msg.reasoning_content || "",
      finish: j.choices?.[0]?.finish_reason || null,
      usage: j.usage || null,
      cost: j.usage ? (() => {
        const base = model.replace(/-nothink$/, "");
        return costOfPublic(base, j.usage);
      })() : null,
    });
  } catch (e) {
    return sendJson(res, 200, { ok: false, ms: Date.now() - t0, error: e.message });
  }
}

function costOfPublic(model, u) {
  const cached = u.prompt_tokens_details?.cached_tokens || 0;
  const p = priceOf(model);
  if (!p) return null;
  const fresh = Math.max(0, (u.prompt_tokens || 0) - cached);
  return (fresh * p.in + cached * p.cached + (u.completion_tokens || 0) * p.out) / 1e6;
}

/* ================================================================== */
/* 服务器                                                             */
/* ================================================================== */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const p = url.pathname.replace(/\/+$/, "") || "/";

  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS);
    return res.end();
  }

  try {
    // ---- 页面与静态资源 ----
    if (p === "/" || p === "/index.html") return void (serveStatic(res, "index.html") || sendError(res, 500, "缺少 public/index.html"));
    if (p.startsWith("/static/")) return void (serveStatic(res, p.slice(8)) || sendError(res, 404, "静态资源不存在"));
    if (p === "/favicon.ico" || p === "/favicon.svg") return void (serveStatic(res, p.slice(1)) || res.writeHead(204).end());

    // ---- 管理 API ----
    // 本机免鉴权；从局域网访问时必须是「主密钥」，虚拟密钥和匿名一律拒绝
    if (p.startsWith("/api/")) {
      if (!isLoopback(req)) {
        const c = checkClientAuth(req);
        if (!c.ok) return sendError(res, c.status || 401, c.message || "管理接口需要密钥", "invalid_api_key");
        if (c.kind !== "master" && c.kind !== "internal") {
          return sendError(res, 403, "管理接口只允许主密钥访问。虚拟密钥仅能调用 /v1 下的接口。", "forbidden");
        }
      }

      if (p.startsWith("/api/tavern")) {
        return await handleTavernApi(req, res, p, url, readBody, {
          internalToken: INTERNAL_TOKEN,
          getDefaultKey: () => keyStore.list().find((k) => !k.disabled)?.key || (cfg.apiKeys || [])[0] || INTERNAL_TOKEN,
        });
      }

      if (p.startsWith("/api/cognita")) {
        return await handleCognitaApi(req, res, p, url, readBody, {
          internalToken: INTERNAL_TOKEN,
          getDefaultKey: () => keyStore.list().find((k) => !k.disabled)?.key || (cfg.apiKeys || [])[0] || INTERNAL_TOKEN,
        });
      }

      if (p === "/api/status") {
        return sendJson(res, 200, await buildStatus({ includeHiddenAccounts: url.searchParams.get("all") === "1" }));
      }
      if (p === "/api/update/check" && req.method === "GET") {
        const headers = {
          "User-Agent": `Cognita/${VERSION}`,
          "Accept": "application/vnd.github+json",
        };
        const fallbackUrl = `https://github.com/${GITHUB_REPO}/releases`;
        try {
          let r = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
            headers,
            signal: AbortSignal.timeout(10000),
          });
          let latestVersion = "";
          let releaseName = "";
          let releaseNotes = "";
          let releaseUrl = fallbackUrl;
          let publishedAt = "";
          let assets = [];
          if (r.ok) {
            const j = await r.json();
            latestVersion = String(j.tag_name || j.name || "").replace(/^v/i, "").trim();
            releaseName = String(j.name || j.tag_name || "");
            releaseNotes = String(j.body || "").slice(0, 1600);
            releaseUrl = String(j.html_url || fallbackUrl);
            publishedAt = String(j.published_at || "");
            assets = Array.isArray(j.assets)
              ? j.assets.map((a) => ({ name: String(a.name || ""), size: Number(a.size || 0), downloadUrl: String(a.browser_download_url || "") }))
              : [];
          } else if (r.status === 404) {
            const tr = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/tags?per_page=1`, {
              headers,
              signal: AbortSignal.timeout(10000),
            });
            if (tr.ok) {
              const tags = await tr.json();
              if (Array.isArray(tags) && tags[0]?.name) {
                latestVersion = String(tags[0].name).replace(/^v/i, "").trim();
                releaseName = String(tags[0].name);
                releaseUrl = `https://github.com/${GITHUB_REPO}/releases/tag/${encodeURIComponent(tags[0].name)}`;
              }
            }
          } else {
            throw new Error(`GitHub API HTTP ${r.status}`);
          }
          const resolvedLatest = latestVersion || VERSION;
          const hasUpdate = compareSemver(resolvedLatest, VERSION) > 0;
          return sendJson(res, 200, {
            ok: true,
            repo: GITHUB_REPO,
            currentVersion: VERSION,
            latestVersion: resolvedLatest,
            hasUpdate,
            releaseName: releaseName || `v${resolvedLatest}`,
            releaseNotes,
            releaseUrl,
            publishedAt,
            assets,
          });
        } catch (err) {
          return sendJson(res, 200, {
            ok: false,
            repo: GITHUB_REPO,
            currentVersion: VERSION,
            error: `检查更新失败：${err?.message || "无法连接 GitHub，请稍后重试"}`,
            releaseUrl: fallbackUrl,
          });
        }
      }
      if (p === "/api/models") {
        // 没有上下文数据时顺手拉一次（不阻塞本次响应）
        if (!modelLimitsAt) refreshModelLimits();
        if (url.searchParams.get("limits") === "1") await refreshModelLimits(true);
        return sendJson(res, 200, { object: "list", data: modelsPayload() });
      }
      if (p === "/api/logs") return sendJson(res, 200, { lines: recentLogs(Number(url.searchParams.get("n")) || 200) });
      if (p === "/api/usage") return sendJson(res, 200, usage.summary());
      if (p === "/api/config" && req.method === "GET") {
        const full = isLoopback(req);
        const keys = full ? cfg.upstream.keys || [] : (cfg.upstream.keys || []).map(mask);
        return sendJson(res, 200, {
          host: cfg.host,
          port: cfg.port,
          apiKeys: full ? cfg.apiKeys || [] : (cfg.apiKeys || []).map(mask),
          auth: { mode: cfg.auth.mode, orgName: cfg.auth.orgName, disabledAccounts: cfg.auth.disabledAccounts || [], hiddenAccounts: cfg.auth.hiddenAccounts || [] },
          upstream: {
            baseURL: cfg.upstream.baseURL,
            keys,
            userAgent: cfg.upstream.userAgent,
            sessionMode: cfg.upstream.sessionMode,
            requestTimeoutMs: cfg.upstream.requestTimeoutMs,
          },
          thinking: cfg.thinking,
          nothinkVariants: cfg.nothinkVariants || [],
          aliases: cfg.aliases || {},
          models: cfg.models || {},
          plan: cfg.plan,
          openBrowser: cfg.openBrowser !== false,
          fullKeysRevealed: full,
        });
      }
      if (p === "/api/config" && req.method === "POST") {
        const patch = await readBody(req);

        // 防呆：主密钥是给客户端用的，官方 API Key 是给中转站调上游用的，两者不能混
        if (Array.isArray(patch.apiKeys)) {
          const upKeys = new Set(patch.upstream?.keys ?? cfg.upstream.keys ?? []);
          const dup = patch.apiKeys.filter((k) => k && upKeys.has(k));
          if (dup.length) {
            return sendError(
              res,
              400,
              "「主密钥」里不能填官方 API Key。官方 Key 是给中转站调上游用的，填到这里会让所有客户端都必须携带官方密钥、而且完全不受额度限制。" +
                "如果要给客户端发密钥，请到「密钥」页创建「访问密钥」。",
              "invalid_config"
            );
          }
          // 防呆：主密钥也不能和「访问密钥」重复，否则额度会失效、请求记录也会错乱
          const vkeys = new Set(keyStore.items.map((x) => x.key));
          const dupV = patch.apiKeys.filter((k) => k && vkeys.has(k));
          if (dupV.length) {
            return sendError(
              res,
              400,
              "「主密钥」里不能填「访问密钥」。两者重复的话，这个密钥的额度限制会失效、请求也不会记到它名下。" +
                "客户端统一用「密钥」页里创建的访问密钥就行，主密钥只在需要「不受限的自己人」时才用。",
              "invalid_config"
            );
          }
        }

        const result = saveConfig(patch);
        log("配置已更新并保存到 config.json");
        return sendJson(res, 200, { ok: true, ...result, status: await buildStatus() });
      }
      if (p === "/api/test" && req.method === "POST") return handleTest(req, res);
      if (p === "/api/usage/reset" && req.method === "POST") {
        usage.reset();
        return sendJson(res, 200, { ok: true });
      }
      if (p === "/api/models/refresh" && req.method === "POST") {
        modelsCache = { at: 0, data: null, pending: null };
        refreshModelCache();
        return sendJson(res, 200, { ok: true });
      }

      /* ---------------- 密钥管理 ---------------- */
      const loopback = isLoopback(req);
      const reveal = (k) => (loopback ? k : { ...k, key: mask(k.key) });

      if (p === "/api/keys" && req.method === "GET") {
        return sendJson(res, 200, {
          virtual: keyStore.list().map(reveal),
          master: (cfg.apiKeys || []).map((k) => (loopback ? k : mask(k))),
          upstream: (cfg.upstream.keys || []).map((k) => (loopback ? k : mask(k))),
        });
      }

      /* 测试一个官方 API Key 能不能用 */
      if (p === "/api/keys/test-upstream" && req.method === "POST") {
        const b = await readBody(req);
        const key = String(b.key || "").trim();
        if (!key) return sendError(res, 400, "没有提供密钥", "invalid_request");
        const result = await testUpstreamKey(key);
        log(`官方 Key 测试：${key.slice(0, 14)}… -> ${result.ok ? "可用" : "不可用"}`);
        return sendJson(res, 200, result);
      }

      /* 官方用量：这是用户主动点开的页面，等一下官方数据回来也没关系 */
      if (p === "/api/official" && req.method === "GET") {
        const want = url.searchParams.get("logs");
        if (url.searchParams.get("refresh") === "1") official.invalidate();
        const out = { lastError: null };
        try {
          out.quota = await official.quota();
        } catch (e) {
          out.quotaError = e.message;
        }
        try {
          out.goStatus = await official.goStatus();
        } catch (e) {
          out.goStatusError = e.message;
        }
        out.lastError = official.lastError;
        if (want === "1") {
          const pages = Math.min(5, Math.max(1, Number(url.searchParams.get("pages")) || 5));
          try {
            out.logs = await official.modelUsage({ pages, limit: 100 });
            out.recent = await official.recentRequests(500, { pages, limit: 100 });
          } catch (e) {
            out.logsError = e.message;
          }
        }
        return sendJson(res, 200, out);
      }

      /* 手动登录账户（设备码流程） */
      if (p === "/api/accounts/login/start" && req.method === "POST") {
        const b = await readBody(req);
        try {
          const r = await deviceStart(b.server || DEFAULT_CONSOLE);
          log(`已发起账户登录：请在 ${r.verifyUrl} 输入 ${r.userCode}`);
          return sendJson(res, 200, { ok: true, ...r });
        } catch (e) {
          return sendError(res, 502, e.message, "login_failed");
        }
      }
      if (p === "/api/accounts/login/poll" && req.method === "POST") {
        const b = await readBody(req);
        if (!b.deviceCode) return sendError(res, 400, "缺少 deviceCode", "invalid_request");
        try {
          const r = await devicePoll({ deviceCode: b.deviceCode, server: b.server });
          if (r.status === "done") {
            log(`账户登录成功：${r.account.email || r.account.id} / ${r.account.org || "默认"}`);
            return sendJson(res, 200, { ok: true, ...r, accounts: await accountList(false), health: auth.health() });
          }
          return sendJson(res, 200, { ok: false, ...r });
        } catch (e) {
          return sendError(res, 502, e.message, "login_failed");
        }
      }
      if (p === "/api/accounts/remove" && req.method === "POST") {
        const b = await readBody(req);
        const id = String(b.id || "");
        const rawId = id.startsWith("desktop:") ? id.slice("desktop:".length) : id;
        if (!rawId.startsWith("own_")) {
          return sendError(res, 400, "只能删除通过「手动登录」添加的账户；桌面版检测到的账户请到 OpenCode 里登出", "invalid_request");
        }
        const ok = removeOwnAccount(rawId);
        if (ok) log(`已删除中转站账户 ${rawId}`);
        return sendJson(res, 200, {
          ok,
          accounts: await accountList(false, { includeHidden: true }),
          hiddenCount: (cfg.auth.hiddenAccounts || []).length,
          health: auth.health(),
        });
      }

      /* 隐藏 / 显示某个上游账户（只是从列表收起，不再参与轮换） */
      if (p === "/api/accounts/hide" && req.method === "POST") {
        const b = await readBody(req);
        const id = String(b.id || "");
        if (!/^(key|desktop):/.test(id)) return sendError(res, 400, "无效的账户 id", "invalid_request");
        const set = new Set(cfg.auth.hiddenAccounts || []);
        if (b.hidden) set.add(id);
        else set.delete(id);
        saveConfig({ auth: { hiddenAccounts: [...set] } });
        auth.rotation = 0;
        log(`上游账户 ${id}已${b.hidden ? "隐藏" : "显示"}`);
        return sendJson(res, 200, {
          ok: true,
          accounts: await accountList(false, { includeHidden: true }),
          hiddenCount: (cfg.auth.hiddenAccounts || []).length,
          health: auth.health(),
        });
      }

      /* 停用 / 启用某个上游账户 */
      if (p === "/api/accounts/disable" && req.method === "POST") {
        const b = await readBody(req);
        const id = String(b.id || "");
        if (!/^(key|desktop):/.test(id)) return sendError(res, 400, "无效的账户 id", "invalid_request");
        const set = new Set(cfg.auth.disabledAccounts || []);
        if (b.disabled) set.add(id);
        else set.delete(id);
        saveConfig({ auth: { disabledAccounts: [...set] } });
        if (!b.disabled) {
          auth.cooldown.delete(id);
          auth.rotation = 0;
        }
        log(`上游账户 ${id} 已${b.disabled ? "停用" : "启用"}`);
        return sendJson(res, 200, {
          ok: true,
          accounts: await accountList(false, { includeHidden: true }),
          hiddenCount: (cfg.auth.hiddenAccounts || []).length,
          health: auth.health(),
        });
      }

      /* 最近请求的上下文快照 */
      if (p === "/api/context" && req.method === "GET") {
        const n = Math.min(Number(url.searchParams.get("n")) || 5, CONTEXT_MAX);
        return sendJson(res, 200, {
          count: contextLog.length,
          items: contextLog.slice(-n).reverse(),
        });
      }
      if (p === "/api/context" && req.method === "DELETE") {
        contextLog.length = 0;
        return sendJson(res, 200, { ok: true });
      }

      /* 所有上游账户（含各自的额度） */
      if (p === "/api/accounts" && req.method === "GET") {
        const withQuota = url.searchParams.get("quota") !== "0";
        const includeHidden = url.searchParams.get("all") === "1";
        if (url.searchParams.get("refresh") === "1") official.invalidate();
        const accounts = await accountList(withQuota, { includeHidden });
        return sendJson(res, 200, {
          accounts,
          hiddenCount: (cfg.auth.hiddenAccounts || []).length,
          health: auth.health(),
          rotation: auth.rotation,
          cooldowns: [...auth.cooldown.entries()].map(([k, v]) => ({ id: k, secondsLeft: Math.max(0, Math.ceil((v.until - Date.now()) / 1000)), status: v.status, reason: v.reason })),
        });
      }

      /* 检查凭据：真打一次上游 + 顺便刷新所有账户额度 */
      if (p === "/api/auth/check" && req.method === "POST") {
        official.invalidate();
        await accountList(true, { includeHidden: false });
        const r = await auth.liveCheck();
        log(`凭据检查：${r.ok ? "可用" : "不可用"}${r.error ? " - " + r.error : ""}`);
        return sendJson(res, 200, { ...r, health: auth.health() });
      }

      /* 重新探测本机 Ollama */
      if (p === "/api/extra/detect" && req.method === "POST") {
        const found = await detectOllama(true);
        log(found ? `探测到本机 Ollama，向量化模型：${found.models.join(", ") || "(无)"}` : "没有探测到本机 Ollama");
        return sendJson(res, 200, { ok: Boolean(found), ollama: found, extra: extraStatus() });
      }

      /* ---------------- 外观 ---------------- */
      if (p === "/api/background/image" && req.method === "GET") {
        const f = String(url.searchParams.get("f") || cfg.appearance?.backgroundFile || "");
        const safe = path.basename(f);
        if (!safe || !/\.(png|jpe?g|webp|gif|avif)$/i.test(safe)) return sendError(res, 400, "非法文件名", "invalid_request");
        const full = path.join(BACKGROUND_DIR, safe);
        if (!full.startsWith(BACKGROUND_DIR) || !fs.existsSync(full)) return sendError(res, 404, "图片不存在", "not_found");
        const ext = path.extname(safe).toLowerCase();
        const mime = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif" }[ext];
        res.writeHead(200, { "Content-Type": mime, "Cache-Control": "public, max-age=86400", ...SECURITY_HEADERS });
        return fs.createReadStream(full).pipe(res);
      }

      if (p === "/api/background" && req.method === "POST") {
        const b = await readBody(req, 14 * 1024 * 1024);
        fs.mkdirSync(BACKGROUND_DIR, { recursive: true });

        if (b.dataUrl) {
          const m = /^data:image\/(png|jpeg|jpg|webp|gif|avif|bmp|x-icon|svg\+xml);base64,(.+)$/s.exec(String(b.dataUrl));
          if (!m) {
            return sendError(
              res,
              400,
              "这个图片格式不支持。请换成 PNG / JPG / WebP / GIF / AVIF（iPhone 的 HEIC 请先转成 JPG）",
              "invalid_image"
            );
          }
          const buf = Buffer.from(m[2], "base64");
          if (buf.length > 8 * 1024 * 1024) return sendError(res, 413, `图片太大（${(buf.length / 1024 / 1024).toFixed(1)}MB，上限 8MB）`, "too_large");
          const ext = m[1] === "jpeg" ? "jpg" : m[1] === "svg+xml" ? "svg" : m[1];
          const name = `bg_${Date.now()}_${crypto.randomBytes(3).toString("hex")}.${ext}`;
          fs.writeFileSync(path.join(BACKGROUND_DIR, name), buf);
          saveConfig({ appearance: { backgroundType: "image", backgroundFile: name } });
          log(`已上传背景图：${name}（${Math.round(buf.length / 1024)} KB）`);
          return sendJson(res, 200, { ok: true, appearance: appearancePayload(), file: name });
        }

        if (b.deleteFile) {
          const safe = path.basename(String(b.deleteFile));
          const full = path.join(BACKGROUND_DIR, safe);
          if (full.startsWith(BACKGROUND_DIR) && fs.existsSync(full)) fs.rmSync(full, { force: true });
          if (cfg.appearance?.backgroundFile === safe) saveConfig({ appearance: { backgroundFile: null, backgroundType: "preset" } });
          return sendJson(res, 200, { ok: true, appearance: appearancePayload() });
        }

        // 其它字段直接当外观配置存（注意：backgroundFile 之前在白名单里漏了，
        // 导致点了第二张已上传图片却没反应，这里补上并做文件名校验）
        const patch = {};
        for (const k of [
          "backgroundType",
          "backgroundPreset",
          "backgroundColor",
          "backgroundDim",
          "backgroundBlur",
          "backgroundPosX",
          "backgroundPosY",
          "cardOpacity",
          "shellOpacity",
        ]) {
          if (b[k] !== undefined) patch[k] = b[k];
        }
        if (b.backgroundFile !== undefined) {
          if (b.backgroundFile === null) {
            patch.backgroundFile = null;
          } else {
            const safe = safeBackgroundFile(b.backgroundFile);
            if (!safe) return sendError(res, 404, "这张图片不存在（可能已经被删掉了）", "not_found");
            patch.backgroundFile = safe;
          }
        }
        saveConfig({ appearance: patch });
        return sendJson(res, 200, { ok: true, appearance: appearancePayload() });
      }

      if (p === "/api/appearance" && req.method === "GET") {
        return sendJson(res, 200, appearancePayload());
      }
      if (p === "/api/keys" && req.method === "POST") {
        const b = await readBody(req);
        const created = keyStore.create({
          name: b.name,
          limitTokens: b.limitTokens,
          limitRequests: b.limitRequests,
          note: b.note,
          accountId: b.accountId || null,
        });
        log(`新建访问密钥：${created.name}`);
        return sendJson(res, 200, { ok: true, key: reveal(created) });
      }
      /* 中转站自己的请求记录（按密钥与上游账户归属） */
      if (p === "/api/usage/recent" && req.method === "GET") {
        const n = Math.min(2000, Math.max(1, Number(url.searchParams.get("n")) || 500));
        const keyId = url.searchParams.get("key") || null;
        const accountId = url.searchParams.get("account") || null;
        const names = new Map(keyStore.items.map((k) => [k.id, k.name]));
        const accts = await accountList(false, { includeHidden: true });
        const acctNames = new Map(accts.map((a) => [a.id, a.label]));
        const logs = usage.recent({ keyId, accountId, limit: n }).map((e) => ({
          ...e,
          keyName: e.keyId ? names.get(e.keyId) || "(已删除的密钥)" : "主密钥/本机",
          accountLabel: e.accountId ? acctNames.get(e.accountId) || e.accountLabel || e.accountId : e.accountLabel || "未区分",
        }));
        return sendJson(res, 200, {
          total: usage.events.length,
          shown: logs.length,
          keys: keyStore.items.map((k) => ({ id: k.id, name: k.name, accountId: k.accountId || null })),
          accounts: accts.map((a) => ({ id: a.id, label: a.label, kind: a.kind })),
          logs,
        });
      }

      /* 某个访问密钥的请求记录 */
      if (p.startsWith("/api/keys/") && p.endsWith("/logs") && req.method === "GET") {
        const id = p.slice("/api/keys/".length, -"/logs".length);
        const k = keyStore.items.find((x) => x.id === id);
        if (!k) return sendError(res, 404, "密钥不存在", "not_found");
        const n = Math.min(500, Math.max(1, Number(url.searchParams.get("n")) || 50));
        return sendJson(res, 200, {
          keyId: id,
          name: k.name,
          totalRequests: k.usedRequests,
          totalTokens: k.usedTokens,
          lastUsedAt: k.lastUsedAt,
          summary: usage.keySummary(id),
          logs: usage.recent({ keyId: id, limit: n }),
        });
      }

      if (p.startsWith("/api/keys/") && req.method === "POST") {
        const rest = p.slice("/api/keys/".length);
        const [id, action] = rest.split("/");
        const b = await readBody(req);
        let out = null;
        if (action === "rotate") out = keyStore.rotate(id);
        else if (action === "reset") out = keyStore.reset(id);
        else if (action === "delete") {
          keyStore.remove(id);
          return sendJson(res, 200, { ok: true });
        } else out = keyStore.update(id, b);
        if (!out) return sendError(res, 404, "密钥不存在", "not_found");
        return sendJson(res, 200, { ok: true, key: reveal(out) });
      }

      /* ---------------- 启停 ---------------- */
      if (p === "/api/restart" && req.method === "POST") {
        const supervised = process.env.RELAY_SUPERVISED === "1";
        sendJson(res, 200, { ok: true, supervised });
        log("收到重启指令，正在重启…");
        usage.flush();
        keyStore.flush();
        setTimeout(() => {
          if (supervised) {
            process.exit(0); // 由启动器拉起来
          } else {
            const child = spawn(process.execPath, [path.join(ROOT, "server.mjs")], {
              detached: true,
              stdio: "ignore",
              cwd: ROOT,
              env: { ...process.env, RELAY_RESTART: "1", RELAY_NO_BROWSER: "1", RELAY_SUPERVISED: "" },
            });
            child.unref();
            process.exit(0);
          }
        }, 500);
        return;
      }
      if (p === "/api/shutdown" && req.method === "POST") {
        const supervised = process.env.RELAY_SUPERVISED === "1";
        sendJson(res, 200, { ok: true, supervised });
        log("收到停止指令，正在关闭…");
        usage.flush();
        keyStore.flush();
        try {
          fs.mkdirSync(DATA_DIR, { recursive: true });
          fs.writeFileSync(path.join(DATA_DIR, ".stopped"), String(Date.now()), "utf8");
        } catch {
          /* 忽略 */
        }
        setTimeout(() => process.exit(0), 400);
        return;
      }

      return sendError(res, 404, `未知管理接口: ${p}`, "not_found");
    }

    // ---- OpenAI 兼容接口 ----
    if (p === "/health") {
      return sendJson(res, 200, {
        ok: true,
        version: VERSION,
        uptime: Math.floor((Date.now() - stats.startedAt) / 1000),
        supervised: process.env.RELAY_SUPERVISED === "1",
        startedAt: stats.startedAt,
      });
    }
    if (p === "/stats") {
      return sendJson(res, 200, { ...stats, auth: auth.describe(), models: ROUTE_OF.size, usage: usage.summary() });
    }

    // 密钥校验（不做限流：单人自用，限流只会误伤自己）
    const ip = req.socket.remoteAddress || "?";
    const client = checkClientAuth(req);
    if (!client.ok) {
      const isQuota = client.status === 429 || client.status === 403;
      log(`✗ 拒绝请求(${ip}): ${client.message}`);
      return sendError(res, client.status || 401, client.message || "密钥无效", isQuota ? "quota_exceeded" : "invalid_api_key");
    }
    req._relayKey = client;

    if (p === "/v1/models" || p === "/models") return handleModels(req, res);
    if (p === "/v1/chat/completions" || p === "/chat/completions") return handleChatCompletions(req, res);
    if (p === "/v1/messages" || p === "/messages") return handleMessages(req, res);
    if (p === "/v1/responses" || p === "/responses") return handleResponses(req, res);
    if (p === "/v1/embeddings" || p === "/embeddings") return handleEmbeddings(req, res);
    if (p === "/v1/rerank" || p === "/rerank") return handleRerank(req, res);

    return sendError(res, 404, `未知路径: ${p}`, "not_found");
  } catch (e) {
    log("✗ 处理失败:", e.message);
    if (!res.headersSent) sendError(res, 500, e.message, "relay_error");
    else res.end();
  }
});

server.requestTimeout = 0;
server.headersTimeout = 0;
server.timeout = 0;
server.keepAliveTimeout = 120_000;

let bindRetries = 0;

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    // 网页上点「重启」时，新进程可能比旧进程早一步抢端口，这里重试一会儿
    if (process.env.RELAY_RESTART === "1" && bindRetries < 40) {
      bindRetries++;
      setTimeout(() => server.listen(cfg.port, cfg.host), 500);
      return;
    }
    const base = cfg.host === "0.0.0.0" ? "127.0.0.1" : cfg.host;
    console.error(`\n  \u2717 端口 ${cfg.port} 已被占用，无法启动。`);
    console.error(`    如果中转站本来就在运行，直接访问 http://${base}:${cfg.port}/ 即可。`);
    console.error(`    否则请改 config.json 里的 port，或先关掉占用该端口的程序。\n`);
    process.exit(1);
  }
  if (e.code === "EACCES") {
    console.error(`\n  \u2717 没有权限监听 ${cfg.host}:${cfg.port}。换一个 1024 以上的端口，或改用 127.0.0.1。\n`);
    process.exit(1);
  }
  throw e;
});

function openBrowser(url) {
  try {
    const opts = { detached: true, stdio: "ignore", windowsHide: true };
    if (process.platform === "win32") {
      // 优先打开独立桌面窗口（若已编译），否则回退到系统默认浏览器
      const desktopExe = path.join(ROOT, "desktop", "app", "OpenCodeRelay.exe");
      if (fs.existsSync(desktopExe)) {
        spawn(desktopExe, [], { detached: true, stdio: "ignore", cwd: ROOT }).unref();
        return true;
      }
      // 用 cmd start 走系统默认浏览器；第一个空参数是 start 的「窗口标题」占位
      spawn("cmd", ["/c", "start", "", url], opts).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [url], opts).unref();
    } else {
      spawn("xdg-open", [url], opts).unref();
    }
    return true;
  } catch {
    return false;
  }
}

server.listen(cfg.port, cfg.host, () => {
  const localHost = cfg.host === "0.0.0.0" || cfg.host === "::" ? "127.0.0.1" : cfg.host;
  const pageURL = `http://${localHost}:${cfg.port}/`;
  const line = "═".repeat(64);
  console.log(`\n${line}`);
  console.log(`  OpenCode Go 中转站 v${VERSION}`);
  console.log(line);
  console.log(`  本机地址   http://${localHost}:${cfg.port}/v1`);
  if (cfg.host === "0.0.0.0") {
    const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i.address);
    for (const ip of ips) console.log(`  局域网地址 http://${ip}:${cfg.port}/v1`);
  }
  console.log(`  控制台     ${pageURL}`);
  console.log(`  上游       ${BASE}`);
  console.log(`  API key    ${(cfg.upstream.keys || []).length ? (cfg.upstream.keys || []).map(mask).join(", ") : "未配置（将使用 OpenCode 桌面版登录态）"}`);
  console.log(`  客户端密钥 ${(cfg.apiKeys || []).length ? "已开启校验" : "未开启（仅本机使用）"}`);
  console.log(`  模型数量   ${ROUTE_OF.size}`);
  console.log(`${line}\n`);
  console.log(`  酒馆设置 → 聊天补全来源：Custom (OpenAI-compatible)`);
  console.log(`             API 地址：http://${localHost}:${cfg.port}/v1`);
  console.log(`             模型名：deepseek-v4.1-flash-nothink 或 glm-5.2 等\n`);

  if (cfg.openBrowser !== false && process.env.RELAY_NO_BROWSER !== "1") {
    setTimeout(() => {
      if (openBrowser(pageURL)) console.log(`  已打开控制台页面：${pageURL}\n`);
    }, 300);
  }

  // 保活：启动 1 分钟后查一次，之后每 6 小时查一次
  setTimeout(() => auth.keepAlive(), 60_000).unref?.();
  setInterval(() => auth.keepAlive(), 6 * 3600_000).unref?.();

  // 预热模型缓存：否则刚启动的几十秒里 /v1/models 只有内置路由表，
  // 「测试」页的模型下拉也会是空的
  setTimeout(() => {
    refreshModelCache();
    refreshModelLimits();
    log(`模型缓存已预热（${ROUTE_OF.size} 个内置 + 上游列表）`);
  }, 600).unref?.();
});

process.on("SIGINT", () => {
  usage.flush();
  keyStore.flush();
  console.log("\n已停止。");
  process.exit(0);
});

process.on("SIGTERM", () => {
  usage.flush();
  keyStore.flush();
  process.exit(0);
});

process.on("exit", () => {
  usage.flush();
  keyStore.flush();
});
