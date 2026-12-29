/**
 * 用量统计 + 额度换算
 *
 * OpenCode Go 没有公开的额度查询接口，所以这里按官方价目表
 * 把「经过本中转站的 token 消耗」折算成美元，再和该模型的月度额度做对比。
 * 注意：只统计走中转站的流量，OpenCode 桌面版自己发起的请求不在内。
 */

import fs from "node:fs";
import path from "node:path";

/* ------------------------------------------------------------------ */
/* 价目表（美元 / 百万 token）                                          */
/* ------------------------------------------------------------------ */

/** limit = 月度额度（美元）；null = 免费不限量 */
const PRICES = {
  // ---- 价格不随时间变化的 ----
  "glm-5.3-flash": { in: 0.15, out: 0.5, cached: 0.03, limit: { go: 60, "go-plus": 180 } },
  "glm-5.3": { in: 1.4, out: 4.4, cached: 0.26, limit: { go: 15, "go-plus": 120 } },
  "glm-5.2": { in: 1.4, out: 4.4, cached: 0.26, limit: { go: 60, "go-plus": 180 } },
  "glm-5.1": { in: 1.4, out: 4.4, cached: 0.26, limit: { go: 60, "go-plus": 180 } },
  "kimi-k3": { in: 3.0, out: 15.0, cached: 0.3, limit: { go: 15, "go-plus": 60 } },
  "kimi-k2.7-code": { in: 0.95, out: 4.0, cached: 0.19, limit: { go: 60, "go-plus": 180 } },
  "kimi-k2.6": { in: 0.95, out: 4.0, cached: 0.16, limit: { go: 60, "go-plus": 240 } },
  "longcat-2.0": { in: 0.3, out: 1.2, cached: 0.006, limit: { go: 60, "go-plus": 240 } },
  "longcat-2.5-preview-free": { in: 0, out: 0, cached: 0, limit: { go: null, "go-plus": null } },
  "step-5-preview-free": { in: 0, out: 0, cached: 0, limit: { go: null, "go-plus": null } },
  "cat-jam-free": { in: 0, out: 0, cached: 0, limit: { go: null, "go-plus": null } },
  "mimo-v2.6-flash": { in: 0.14, out: 0.28, cached: 0.0028, limit: { go: 60, "go-plus": 120 } },
  "mimo-v2.6-pro": { in: 0.435, out: 0.87, cached: 0.003625, limit: { go: 15, "go-plus": 60 } },
  "mimo-v2.5": { in: 0.14, out: 0.28, cached: 0.0028, limit: { go: 60, "go-plus": 120 } },
  "mimo-v2.5-pro": { in: 0.435, out: 0.87, cached: 0.003625, limit: { go: 15, "go-plus": 60 } },
  "minimax-m3": { in: 0.3, out: 1.2, cached: 0.06, limit: { go: 60, "go-plus": 180 } },
  "minimax-m2.7": { in: 0.3, out: 1.2, cached: 0.06, limit: { go: 60, "go-plus": 240 } },
  "minimax-m2.5": { in: 0.3, out: 1.2, cached: 0.06, limit: { go: 60, "go-plus": 240 } },
  "muse-spark-1.3-contributor": { in: 0.1, out: 0.2, cached: 0.002, limit: { go: 60, "go-plus": 120 } },
  "muse-spark-1.2-contributor": { in: 0.1, out: 0.2, cached: 0.002, limit: { go: 60, "go-plus": 120 } },
  "qwen3.8-max": { in: 2.0, out: 6.0, cached: 0.25, limit: { go: 15, "go-plus": 60 } },
  "qwen3.8-flash": { in: 0.15, out: 0.47, cached: 0.016, limit: { go: 30, "go-plus": 90 } },
  "qwen3.7-max": { in: 2.5, out: 7.5, cached: 0.5, limit: { go: 15, "go-plus": 60 } },
  "qwen3.7-plus": { in: 0.4, out: 1.6, cached: 0.04, limit: { go: 60, "go-plus": 180 } },
  "qwen3.6-plus": { in: 0.5, out: 3.0, cached: 0.05, limit: { go: 60, "go-plus": 180 } },
  "hy4-preview": { in: 0.834, out: 2.501, cached: 0.042, limit: { go: 30, "go-plus": 120 } },
  hy3: { in: 0.14, out: 0.58, cached: 0.035, limit: { go: 60, "go-plus": 240 } },
  "space-bunny": { in: 0.15, out: 0.6, cached: 0.03, limit: { go: 30, "go-plus": 120 } },
  "omen-alpha": { in: 0.15, out: 0.6, cached: 0.03, limit: { go: 30, "go-plus": 120 } },
  "grok-4.7": { in: 2.0, out: 6.0, cached: 0.5, limit: { go: 15, "go-plus": 60 } },
  "grok-4.6": { in: 2.0, out: 6.0, cached: 0.5, limit: { go: 15, "go-plus": 60 } },
  "gpt-6-luna": { in: 0.1, out: 0.5, cached: 0.01, limit: { go: 15, "go-plus": 60 } },
  "gpt-5.6-luna": { in: 0.2, out: 1.2, cached: 0.02, limit: { go: 15, "go-plus": 60 } },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, cached: 0.01, limit: { go: 15, "go-plus": 60 } },

  // ---- DeepSeek 有峰谷价，见下面的 PEAK 表 ----
  "deepseek-v4.1-flash": { peak: { in: 0.3, out: 1.2, cached: 0.006 }, offpeak: { in: 0.15, out: 0.6, cached: 0.003 }, limit: { go: 80, "go-plus": 160 } },
  "deepseek-v4-pro": { peak: { in: 1.32, out: 3.96, cached: 0.044 }, offpeak: { in: 0.66, out: 1.98, cached: 0.022 }, limit: { go: 15, "go-plus": 60 } },
  "deepseek-v4-flash": { peak: { in: 0.3, out: 1.2, cached: 0.006 }, offpeak: { in: 0.15, out: 0.6, cached: 0.003 }, limit: { go: 30, "go-plus": 120 } },
  "deepseek-v4-flash-vision-exp": { peak: { in: 0.3, out: 1.2, cached: 0.006 }, offpeak: { in: 0.15, out: 0.6, cached: 0.003 }, limit: { go: 15, "go-plus": 60 } },
  "deepseek-flash": { peak: { in: 0.3, out: 1.2, cached: 0.006 }, offpeak: { in: 0.15, out: 0.6, cached: 0.003 }, limit: { go: 30, "go-plus": 120 } },
};

/** DeepSeek 高峰时段：UTC 周一至周五 01:00-04:00 与 06:00-10:00 */
export function isPeak(date = new Date()) {
  const day = date.getUTCDay();
  if (day === 0 || day === 6) return false;
  const h = date.getUTCHours();
  return (h >= 1 && h < 4) || (h >= 6 && h < 10);
}

/** 取某模型当前的单价（美元/百万 token） */
export function priceOf(model, date = new Date()) {
  const p = PRICES[model];
  if (!p) return null;
  if (p.peak) return isPeak(date) ? p.peak : p.offpeak;
  return p;
}

export function limitOf(model, plan = "go") {
  const p = PRICES[model];
  if (!p) return undefined;
  return p.limit?.[plan] ?? p.limit?.go ?? null;
}

export function knownPrice(model) {
  return Boolean(PRICES[model]);
}

/** 算一次请求的花费（美元） */
export function costOf(model, { prompt = 0, completion = 0, cached = 0 }, date = new Date()) {
  const p = priceOf(model, date);
  if (!p) return 0;
  const fresh = Math.max(0, prompt - cached);
  return (fresh * p.in + cached * p.cached + completion * p.out) / 1e6;
}

/* ------------------------------------------------------------------ */
/* 用量持久化                                                          */
/* ------------------------------------------------------------------ */

const MAX_EVENTS = 20000;
const MAX_AGE_MS = 60 * 24 * 3600 * 1000; // 保留 60 天

export class UsageStore {
  constructor(file, { plan = "go" } = {}) {
    this.file = file;
    this.plan = plan;
    this.events = []; // {t, model, prompt, completion, cached, cost, ok}
    this.totals = { requests: 0, errors: 0 };
    this.load();
  }

  load() {
    try {
      if (!fs.existsSync(this.file)) return;
      const j = JSON.parse(fs.readFileSync(this.file, "utf8"));
      this.events = Array.isArray(j.events) ? j.events : [];
      this.totals = j.totals || { requests: 0, errors: 0 };
      this.prune();
    } catch {
      /* 损坏就重来 */
    }
  }

  prune() {
    const cutoff = Date.now() - MAX_AGE_MS;
    if (this.events.length > MAX_EVENTS) this.events = this.events.slice(-MAX_EVENTS);
    const firstFresh = this.events.findIndex((e) => e.t >= cutoff);
    if (firstFresh > 0) this.events = this.events.slice(firstFresh);
  }

  /** 合并写盘：3 秒内的多次请求只落一次盘 */
  scheduleSave() {
    this._dirty = true;
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.flush();
    }, 3000);
    this._saveTimer.unref?.();
  }

  flush() {
    if (!this._dirty) return;
    this._dirty = false;
    this.save();
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, plan: this.plan, totals: this.totals, events: this.events }), "utf8");
      fs.renameSync(tmp, this.file);
    } catch {
      /* 忽略写失败 */
    }
  }

  setPlan(plan) {
    this.plan = plan;
  }

  /**
   * 记一笔
   * @param {string} model 模型 ID（不含 -nothink 后缀）
   * @param {{prompt_tokens?:number, completion_tokens?:number, prompt_tokens_details?:{cached_tokens?:number}}} usage
   * @param {boolean} ok 是否成功
   * @param {string|null} keyId 用的是哪个访问密钥（主密钥/本机访问为 null）
   * @param {{id?:string|null, label?:string|null}|null} account 走的是哪个上游账户
   */
  record(model, usage, ok = true, keyId = null, account = null) {
    this.totals.requests++;
    if (!ok) this.totals.errors++;

    const prompt = Number(usage?.prompt_tokens || usage?.input_tokens || 0);
    const completion = Number(usage?.completion_tokens || usage?.output_tokens || 0);
    const cached = Number(usage?.prompt_tokens_details?.cached_tokens || 0);
    const cost = ok ? costOf(model, { prompt, completion, cached }) : 0;

    this.events.push({
      t: Date.now(),
      model,
      prompt,
      completion,
      cached,
      cost,
      ok: ok ? 1 : 0,
      keyId: keyId || null,
      accountId: account?.id || null,
      accountLabel: account?.label || null,
    });
    this.prune();
    this.scheduleSave();
  }

  /** 最近若干条请求，可以按密钥或上游账户筛选 */
  recent({ keyId = null, accountId = null, limit = 50 } = {}) {
    const out = [];
    for (let i = this.events.length - 1; i >= 0 && out.length < limit; i--) {
      const e = this.events[i];
      if (keyId && e.keyId !== keyId) continue;
      if (accountId && e.accountId !== accountId) continue;
      out.push(e);
    }
    return out;
  }

  /** 某个密钥的历史汇总（比 keys.json 里的累计值更细，能出时间范围和账户分布） */
  keySummary(keyId) {
    let requests = 0;
    let prompt = 0;
    let completion = 0;
    let cost = 0;
    let errors = 0;
    let first = null;
    const models = new Map();
    const accounts = new Map();
    for (const e of this.events) {
      if (e.keyId !== keyId) continue;
      requests++;
      prompt += e.prompt;
      completion += e.completion;
      cost += e.cost;
      if (!e.ok) errors++;
      if (!first || e.t < first) first = e.t;
      models.set(e.model, (models.get(e.model) || 0) + 1);
      const aid = e.accountId || "__unknown__";
      const cur = accounts.get(aid) || {
        accountId: e.accountId || null,
        accountLabel: e.accountLabel || "未区分（历史记录）",
        requests: 0,
        prompt: 0,
        completion: 0,
        cost: 0,
      };
      cur.requests++;
      cur.prompt += e.prompt;
      cur.completion += e.completion;
      cur.cost += e.cost;
      accounts.set(aid, cur);
    }
    return {
      requests,
      prompt,
      completion,
      cost: round(cost, 6),
      errors,
      firstAt: first,
      topModels: [...models.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m, n]) => ({ model: m, count: n })),
      byAccount: [...accounts.values()].map((a) => ({ ...a, cost: round(a.cost, 6) })).sort((a, b) => b.requests - a.requests),
    };
  }

  /** 按时间窗口汇总（可按上游账户筛选，同时附带按账户拆分） */
  window(sinceMs, { accountId = null } = {}) {
    const from = Date.now() - sinceMs;
    const perModel = new Map();
    const perAccount = new Map();
    let cost = 0;
    let requests = 0;
    let prompt = 0;
    let completion = 0;
    let errors = 0;

    for (let i = this.events.length - 1; i >= 0; i--) {
      const e = this.events[i];
      if (e.t < from) break;
      if (accountId && e.accountId !== accountId) continue;
      requests++;
      prompt += e.prompt;
      completion += e.completion;
      if (!e.ok) errors++;
      cost += e.cost;
      const m = perModel.get(e.model) || { model: e.model, cost: 0, requests: 0, prompt: 0, completion: 0, errors: 0 };
      m.cost += e.cost;
      m.requests++;
      m.prompt += e.prompt;
      m.completion += e.completion;
      if (!e.ok) m.errors++;
      perModel.set(e.model, m);

      const aid = e.accountId || "__unknown__";
      const ac = perAccount.get(aid) || {
        accountId: e.accountId || null,
        accountLabel: e.accountLabel || "历史记录（未标记账户）",
        cost: 0,
        requests: 0,
        prompt: 0,
        completion: 0,
        errors: 0,
        models: new Map(),
      };
      ac.cost += e.cost;
      ac.requests++;
      ac.prompt += e.prompt;
      ac.completion += e.completion;
      if (!e.ok) ac.errors++;
      const am = ac.models.get(e.model) || { model: e.model, cost: 0, requests: 0, prompt: 0, completion: 0, errors: 0 };
      am.cost += e.cost;
      am.requests++;
      am.prompt += e.prompt;
      am.completion += e.completion;
      if (!e.ok) am.errors++;
      ac.models.set(e.model, am);
      perAccount.set(aid, ac);
    }

    const mapModels = (map) =>
      [...map.values()]
        .map((m) => {
          const limit = limitOf(m.model, this.plan);
          return {
            ...m,
            cost: round(m.cost, 6),
            limit,
            percent: limit ? Math.min(100, (m.cost / limit) * 100) : null,
            known: knownPrice(m.model),
          };
        })
        .sort((a, b) => b.cost - a.cost);

    const models = mapModels(perModel);
    const byAccount = [...perAccount.values()]
      .map((ac) => ({
        accountId: ac.accountId,
        accountLabel: ac.accountLabel,
        cost: round(ac.cost, 6),
        requests: ac.requests,
        prompt: ac.prompt,
        completion: ac.completion,
        errors: ac.errors,
        models: mapModels(ac.models),
      }))
      .sort((a, b) => b.cost - a.cost);

    return {
      cost: round(cost, 6),
      requests,
      prompt,
      completion,
      errors,
      models,
      byAccount,
      totalLimit: round(models.reduce((s, m) => s + (m.limit || 0), 0), 4),
    };
  }

  /** 五小时 / 本周 / 本月 三个窗口（对应 Go 的 20% / 50% / 100% 额度） */
  summary({ accountId = null } = {}) {
    const now = new Date();
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
    // 本自然月起点
    const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const monthWindow = this.window(Date.now() - monthStart, { accountId });

    return {
      plan: this.plan,
      peak: isPeak(),
      windows: {
        "5h": this.window(5 * 3600 * 1000, { accountId }),
        week: this.window(Date.now() - weekAgo, { accountId }),
        month: monthWindow,
      },
      totals: this.totals,
      firstEvent: this.events.length ? this.events[0].t : null,
      lastEvent: this.events.length ? this.events[this.events.length - 1].t : null,
    };
  }

  reset() {
    this.events = [];
    this.totals = { requests: 0, errors: 0 };
    this._dirty = true;
    this.flush();
  }
}

function round(v, d) {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

export { PRICES };
