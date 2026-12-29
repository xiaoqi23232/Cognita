/**
 * OpenCode 官方用量查询
 *
 * 三个官方接口（都是我从 console 前端代码里挖出来的）：
 *   1) GET {inference}/usage            —— 推理令牌即可，返回 5小时/每周/每月 的真实百分比
 *   2) GET {console}/api/go/status      —— 需要 OAuth 令牌，返回额度美元数 + 订阅详情
 *   3) GET {console}/api/request-logs   —— 需要 OAuth 令牌，返回逐条请求记录（含 token、花费、来源）
 *
 * 这些都是官方数据，包含 OpenCode 桌面版自己发的请求，不只是经过中转站的。
 */

const MICRO_CENTS_PER_DOLLAR = 100_000_000; // 1 美元 = 1 亿微美分

export const microCentsToUsd = (v) => (Number(v) || 0) / MICRO_CENTS_PER_DOLLAR;

const now = () => Date.now();

export class OfficialApi {
  /**
   * @param {object} opts
   * @param {string} opts.inferenceBase  例如 https://opencode.ai/inference/go/v1
   * @param {string} opts.consoleBase    例如 https://opencode.ai/console
   * @param {() => Promise<{token:string,kind:string}|null>} opts.getInferenceToken 推理用令牌（API key 或 OAuth 都行）
   * @param {() => Promise<{token:string}|null>} opts.getConsoleToken 仅 OAuth 令牌
   */
  constructor({ inferenceBase, consoleBase, getInferenceToken, getConsoleToken }) {
    this.inferenceBase = String(inferenceBase).replace(/\/+$/, "");
    this.consoleBase = String(consoleBase).replace(/\/+$/, "");
    this.getInferenceToken = getInferenceToken;
    this.getConsoleToken = getConsoleToken;
    this.cache = new Map();
    this.lastError = null;
  }

  async #cached(key, ttlMs, fn) {
    const hit = this.cache.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    try {
      const value = await fn();
      this.cache.set(key, { at: now(), value });
      return value;
    } catch (e) {
      this.lastError = `${key}: ${e.message}`;
      // 有旧数据就先用着
      if (hit) return hit.value;
      throw e;
    }
  }

  async #get(url, token, { timeout = 20000 } = {}) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeout);
    try {
      const r = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "User-Agent": "opencode-go-relay/1.1",
        },
        signal: ac.signal,
      });
      const text = await r.text();
      if (!r.ok) throw new Error(`HTTP ${r.status} ${text.slice(0, 120)}`);
      return JSON.parse(text);
    } finally {
      clearTimeout(t);
    }
  }

  invalidate() {
    this.cache.clear();
  }

  /** 只读缓存里的额度（不触发请求），给轮询的状态接口用 */
  peekQuota(cacheKey) {
    const hit = this.cache.get(`quota:${cacheKey}`);
    return hit ? hit.value : null;
  }

  /** 读取缓存条目及是否过期（20 秒内算新鲜），供后台无阻塞刷新 */
  peekQuotaEntry(cacheKey, ttlMs = 20_000) {
    const hit = this.cache.get(`quota:${cacheKey}`);
    if (!hit) return null;
    const effectiveTtl = hit.ttlMs ?? ttlMs;
    return { value: hit.value, at: hit.at, stale: now() - hit.at >= effectiveTtl };
  }

  /** 某账户刚完成请求后，把它的额度缓存标为过期以便实时刷新 */
  invalidateQuota(cacheKey) {
    const hit = this.cache.get(`quota:${cacheKey}`);
    if (hit) hit.at = 0;
  }

  /** 真实额度百分比（官方） */
  async quota() {
    const cred = await this.getInferenceToken();
    if (!cred) return null;
    return this.quotaFor(cred.token, cred.label || "default");
  }

  /** 指定令牌的额度（多账户时每个账户单独查，订阅到期/鉴权失败会返回结构化状态而非无限重试） */
  async quotaFor(token, cacheKey = "default") {
    if (!token) return null;
    const key = `quota:${cacheKey}`;
    const hit = this.cache.get(key);
    if (hit && now() - hit.at < (hit.ttlMs ?? 20_000)) return hit.value;

    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 20_000);
    try {
      const r = await fetch(`${this.inferenceBase}/usage`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "User-Agent": "opencode-go-relay/1.1",
        },
        signal: ac.signal,
      });
      const text = await r.text();
      if (!r.ok) {
        let msg = text.slice(0, 180);
        let errType = "";
        try {
          const parsed = JSON.parse(text);
          msg = parsed?.error?.message || parsed?.message || msg;
          errType = parsed?.error?.type || "";
        } catch {}
        this.lastError = `${key}: HTTP ${r.status} ${msg}`;

        if (
          r.status === 403 ||
          r.status === 402 ||
          /EntitlementError/i.test(errType) ||
          /subscription has ended|no active subscription|not subscribed|subscription.*expired|entitlement/i.test(msg)
        ) {
          const val = { status: "unsubscribed", error: "Go 订阅已到期", detail: msg, httpStatus: r.status, source: "official" };
          this.cache.set(key, { at: now(), ttlMs: 300_000, value: val });
          return val;
        }
        if (r.status === 401) {
          const val = { status: "unauthorized", error: "登录态已失效", detail: msg, httpStatus: r.status, source: "official" };
          this.cache.set(key, { at: now(), ttlMs: 60_000, value: val });
          return val;
        }
        if (hit && hit.value?.status === "ok") return hit.value;
        const val = { status: "error", error: `额度查询失败 (HTTP ${r.status})`, detail: msg, httpStatus: r.status, source: "official" };
        this.cache.set(key, { at: now(), ttlMs: 30_000, value: val });
        return val;
      }

      const j = JSON.parse(text);
      const u = j?.usage || {};
      const map = (m) =>
        m
          ? {
              status: m.status || "ok",
              percent: Number(m.percent) || 0,
              resetsAt: m.resetsAt || null,
            }
          : null;
      const val = { status: "ok", rolling: map(u.rolling), weekly: map(u.weekly), monthly: map(u.monthly), source: "official" };
      this.cache.set(key, { at: now(), ttlMs: 20_000, value: val });
      return val;
    } catch (e) {
      this.lastError = `${key}: ${e.message}`;
      if (hit && hit.value?.status === "ok") return hit.value;
      const val = { status: "error", error: "网络异常，暂无法同步额度", detail: e.message, source: "official" };
      this.cache.set(key, { at: now(), ttlMs: 30_000, value: val });
      return val;
    } finally {
      clearTimeout(t);
    }
  }

  /** 订阅详情 + 美元额度（需要 OAuth 令牌） */
  async goStatus() {
    const cred = await this.getConsoleToken();
    if (!cred) return null;
    return this.#cached(
      "goStatus",
      300_000,
      async () => {
        const j = await this.#get(`${this.consoleBase}/api/go/status`, cred.token, { timeout: 20000 });
        const m = j?.access?.meters || {};
        const meter = (x) =>
          x
            ? {
                startsAt: x.startsAt || null,
                resetsAt: x.resetsAt || null,
                limitUsd: microCentsToUsd(x.limitMicroCents),
                usedUsd: microCentsToUsd(x.usedMicroCents),
                percent: x.limitMicroCents ? (Number(x.usedMicroCents) / Number(x.limitMicroCents)) * 100 : null,
              }
            : null;
        return {
          product: j?.product || null,
          renewalProduct: j?.renewalProduct || null,
          useBalance: Boolean(j?.useBalance),
          cancelAtPeriodEnd: Boolean(j?.cancelAtPeriodEnd),
          renewalStopReason: j?.renewalStopReason || null,
          resumability: j?.resumability || null,
          paymentMethodKind: j?.paymentMethodKind || null,
          period: { startsAt: j?.access?.startsAt || null, endsAt: j?.access?.endsAt || null },
          meters: { fiveHour: meter(m.fiveHour), week: meter(m.week), month: meter(m.month) },
        };
      }
    );
  }

  /**
   * 逐条请求记录（官方）
   * 官方接口 limit 上限是 100，所以 5 页 = 最多 500 条
   * @param {{pages?:number, limit?:number, category?:string}} opts
   */
  async requestLogs({ pages = 5, limit = 100, category = "inference" } = {}) {
    const cred = await this.getConsoleToken();
    if (!cred) return null;
    const safePages = Math.min(5, Math.max(1, Number(pages) || 5));
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 100));
    const key = `logs:${safePages}:${safeLimit}:${category}`;
    return this.#cached(key, 120_000, async () => {
      const items = [];
      let cursor = null;
      for (let i = 0; i < safePages; i++) {
        const q = new URLSearchParams({ limit: String(safeLimit) });
        if (category) q.set("category", category);
        if (cursor) q.set("cursor", cursor);
        const j = await this.#get(`${this.consoleBase}/api/request-logs?${q}`, cred.token, { timeout: 30000 });
        const batch = Array.isArray(j?.items) ? j.items : [];
        items.push(...batch);
        cursor = j?.nextCursor || null;
        if (!cursor || batch.length < safeLimit) break;
      }
      return { items, fetchedAt: now(), retentionDays: null, pages: safePages, truncated: Boolean(cursor) };
    });
  }

  /** 把请求记录按模型聚合（官方口径） */
  async modelUsage(opts = {}) {
    const logs = await this.requestLogs(opts);
    if (!logs) return null;
    const per = new Map();
    let total = { cost: 0, input: 0, output: 0, cached: 0, reasoning: 0, requests: 0, errors: 0 };
    const byApp = {};
    const byDay = {};

    for (const it of logs.items) {
      const model = it.model || it.requestedModel || "(未知)";
      const cost = Number(it.cost) || 0;
      const input = Number(it.inputTokens) || 0;
      const output = Number(it.outputTokens) || 0;
      const cached = Number(it.cacheReadTokens) || 0;
      const reasoning = Number(it.reasoningTokens) || 0;
      const failed = it.outcome && it.outcome !== "succeeded";

      total.cost += cost;
      total.input += input;
      total.output += output;
      total.cached += cached;
      total.reasoning += reasoning;
      total.requests += 1;
      if (failed) total.errors += 1;

      const m = per.get(model) || { model, cost: 0, input: 0, output: 0, cached: 0, reasoning: 0, requests: 0, errors: 0 };
      m.cost += cost;
      m.input += input;
      m.output += output;
      m.cached += cached;
      m.reasoning += reasoning;
      m.requests += 1;
      if (failed) m.errors += 1;
      per.set(model, m);

      const app = it.app || "unknown";
      byApp[app] = (byApp[app] || 0) + cost;

      if (it.startedAt) {
        const day = new Date(it.startedAt).toISOString().slice(0, 10);
        byDay[day] = (byDay[day] || 0) + cost;
      }
    }

    const models = [...per.values()]
      .map((m) => ({ ...m, cost: Math.round(m.cost * 1e6) / 1e6 }))
      .sort((a, b) => b.cost - a.cost);

    return {
      source: "official",
      fetchedAt: logs.fetchedAt,
      sampleSize: logs.items.length,
      totals: { ...total, cost: Math.round(total.cost * 1e6) / 1e6 },
      models,
      byApp,
      byDay,
      firstAt: logs.items.length ? Math.min(...logs.items.map((x) => x.startedAt || Infinity)) : null,
      lastAt: logs.items.length ? Math.max(...logs.items.map((x) => x.startedAt || 0)) : null,
    };
  }

  /** 最近请求明细（官方），最多 max 条，交给前端翻页 */
  async recentRequests(max = 500, opts = {}) {
    const logs = await this.requestLogs(opts);
    if (!logs) return null;
    return logs.items
      .slice()
      .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0))
      .slice(0, max)
      .map((it) => ({
        at: it.startedAt,
        model: it.model || it.requestedModel || "—",
        input: it.inputTokens || 0,
        output: it.outputTokens || 0,
        cached: it.cacheReadTokens || 0,
        reasoning: it.reasoningTokens || 0,
        cost: Number(it.cost) || 0,
        app: it.app || "—",
        durationMs: it.durationMs || 0,
        firstTokenMs: it.timeToFirstTokenMs || 0,
        outcome: it.outcome || "—",
        statusCode: it.statusCode || 0,
      }));
  }
}
