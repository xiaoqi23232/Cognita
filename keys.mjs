/**
 * 访问密钥管理
 *
 * 两类密钥：
 *   1) 主密钥（config.json 里的 apiKeys）—— 完全访问，不受限
 *   2) 虚拟密钥（本文件管理）—— 可单独设置 token / 请求数上限，用于分发给不同客户端
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function randomToken(len = 40) {
  const bytes = crypto.randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

export class KeyStore {
  constructor(file) {
    this.file = file;
    this.items = [];
    this._dirty = false;
    this._timer = null;
    this.load();
  }

  load() {
    try {
      if (!fs.existsSync(this.file)) return;
      const raw = fs.readFileSync(this.file, "utf8");
      const j = JSON.parse(raw);
      this.items = Array.isArray(j.items) ? j.items : [];
      for (const k of this.items) {
        k.usedTokens = k.usedTokens || 0;
        k.usedRequests = k.usedRequests || 0;
        if (k.enabled === undefined) k.enabled = true;
      }
    } catch (e) {
      // 文件坏了也别直接丢掉：留个副本方便人工恢复
      this.items = [];
      this.loadError = e.message;
      try {
        fs.copyFileSync(this.file, `${this.file}.corrupt-${Date.now()}`);
      } catch {
        /* 忽略 */
      }
    }
  }

  /**
   * 合并写盘（给高频的用量计数用）。
   *
   * ⚠️ 这里有个踩过的坑：定时器回调里**必须**把 this._timer 置空。
   * 否则第一次写盘之后 this._timer 一直是个「已触发的旧对象」，
   * 后面每次 scheduleSave 都会在 `if (this._timer) return` 那行直接返回，
   * 结果就是「只有第一次改动会被保存，之后所有改动全丢」——
   * 表现就是「每次重启，新创建的密钥都不见了」。
   */
  scheduleSave() {
    this._dirty = true;
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null; // ← 必须清掉
      this.flush();
    }, 1500);
    this._timer.unref?.();
  }

  /** 结构性改动（增删改密钥）立刻写盘，不留丢数据的窗口 */
  saveNow() {
    this._dirty = true;
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    this.flush();
  }

  flush() {
    if (!this._dirty) return;
    this._dirty = false;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, items: this.items }, null, 2), "utf8");
      fs.renameSync(tmp, this.file);
      this.lastSavedAt = Date.now();
    } catch (e) {
      this.lastSaveError = e.message;
    }
  }

  /* ---------------- 查询 ---------------- */

  list() {
    return this.items.map((k) => ({
      ...k,
      remainingTokens: k.limitTokens ? Math.max(0, k.limitTokens - k.usedTokens) : null,
      remainingRequests: k.limitRequests ? Math.max(0, k.limitRequests - k.usedRequests) : null,
      tokenPercent: k.limitTokens ? Math.min(100, (k.usedTokens / k.limitTokens) * 100) : null,
      requestPercent: k.limitRequests ? Math.min(100, (k.usedRequests / k.limitRequests) * 100) : null,
      exhausted:
        (k.limitTokens > 0 && k.usedTokens >= k.limitTokens) ||
        (k.limitRequests > 0 && k.usedRequests >= k.limitRequests) ||
        false,
    }));
  }

  find(token) {
    if (!token) return null;
    return this.items.find((k) => k.key === token) || null;
  }

  /* ---------------- 写入 ---------------- */

  create({ name, limitTokens = 0, limitRequests = 0, note = "", accountId = null, prefix = "sk-oc" } = {}) {
    const item = {
      id: "key_" + crypto.randomBytes(6).toString("hex"),
      name: String(name || "未命名密钥").slice(0, 60),
      key: `${prefix}-${randomToken(40)}`,
      note: String(note || "").slice(0, 200),
      accountId: accountId ? String(accountId).slice(0, 120) : null,
      limitTokens: Math.max(0, Number(limitTokens) || 0),
      limitRequests: Math.max(0, Number(limitRequests) || 0),
      usedTokens: 0,
      usedRequests: 0,
      enabled: true,
      createdAt: Date.now(),
      lastUsedAt: null,
      lastModel: null,
    };
    this.items.push(item);
    this.saveNow();
    return item;
  }

  update(id, patch) {
    const k = this.items.find((x) => x.id === id);
    if (!k) return null;
    if (patch.name !== undefined) k.name = String(patch.name).slice(0, 60);
    if (patch.note !== undefined) k.note = String(patch.note).slice(0, 200);
    if (patch.accountId !== undefined) k.accountId = patch.accountId ? String(patch.accountId).slice(0, 120) : null;
    if (patch.enabled !== undefined) k.enabled = Boolean(patch.enabled);
    if (patch.limitTokens !== undefined) k.limitTokens = Math.max(0, Number(patch.limitTokens) || 0);
    if (patch.limitRequests !== undefined) k.limitRequests = Math.max(0, Number(patch.limitRequests) || 0);
    this.saveNow();
    return k;
  }

  rotate(id) {
    const k = this.items.find((x) => x.id === id);
    if (!k) return null;
    const prefix = (k.key || "sk-oc").split("-").slice(0, 2).join("-");
    k.key = `${prefix}-${randomToken(40)}`;
    this.saveNow();
    return k;
  }

  reset(id) {
    const k = this.items.find((x) => x.id === id);
    if (!k) return null;
    k.usedTokens = 0;
    k.usedRequests = 0;
    this.saveNow();
    return k;
  }

  remove(id) {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return false;
    this.items.splice(i, 1);
    this.saveNow();
    return true;
  }

  /* ---------------- 限额 ---------------- */

  /** 请求前检查额度，返回 null 表示放行，否则返回拒绝原因 */
  checkLimit(k) {
    if (!k) return null;
    if (!k.enabled) return { status: 403, message: `密钥「${k.name}」已被禁用` };
    if (k.limitTokens > 0 && k.usedTokens >= k.limitTokens) {
      return { status: 429, message: `密钥「${k.name}」的 token 额度已用完（${k.usedTokens} / ${k.limitTokens}）` };
    }
    if (k.limitRequests > 0 && k.usedRequests >= k.limitRequests) {
      return { status: 429, message: `密钥「${k.name}」的请求次数已用完（${k.usedRequests} / ${k.limitRequests}）` };
    }
    return null;
  }

  /** 记录一次调用消耗 */
  consume(k, { prompt = 0, completion = 0 } = {}, model = null) {
    if (!k) return;
    k.usedTokens += (prompt || 0) + (completion || 0);
    k.usedRequests += 1;
    k.lastUsedAt = Date.now();
    if (model) k.lastModel = model;
    this.scheduleSave();
  }
}
