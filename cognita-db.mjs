/* ==========================================================================
   Cognita v6 100k-Turn Storage & Hybrid Vector Engine (cognita-db.mjs — v34)
   - Zero-dependency Node 24 built-in `node:sqlite` (WAL + FTS5)
   - Full 1024-dim L2-normalized Float32Array binary BLOB vectors
   - Indexed Events, Calendar Timeline, Core Pinning, Chapters, Entities, Token Ledger
   - One-time lossless auto-migration from legacy events.jsonl & tombstones.jsonl
   ========================================================================== */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

function toDayStr(ts) {
  try {
    const d = new Date(Number(ts || Date.now()));
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function normalizeFloat32(arr) {
  const n = arr.length;
  const f32 = new Float32Array(n);
  let norm = 0;
  for (let i = 0; i < n; i++) {
    const v = Number(arr[i]) || 0;
    f32[i] = v;
    norm += v * v;
  }
  norm = Math.sqrt(norm);
  if (norm > 1e-8) {
    for (let i = 0; i < n; i++) f32[i] /= norm;
  }
  return f32;
}

function dotFloat32(a, b) {
  const len = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < len; i++) s += a[i] * b[i];
  return s;
}

function quantize1Bit(f32) {
  const dim = f32.length;
  const words = new Uint32Array(Math.ceil(dim / 32));
  for (let i = 0; i < dim; i++) {
    if (f32[i] >= 0) words[i >>> 5] |= (1 << (i & 31));
  }
  return words;
}

function popcnt32(x) {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function hammingCosEst(qBits, vBits, dim) {
  const len = Math.min(qBits.length, vBits.length);
  let diff = 0;
  for (let i = 0; i < len; i++) diff += popcnt32((qBits[i] ^ vBits[i]) >>> 0);
  return Math.cos(Math.PI * (diff / Math.max(1, dim)));
}

const EN_STOPWORDS = new Set([
  "the", "is", "are", "was", "were", "be", "been", "being", "am",
  "what", "which", "who", "whom", "whose", "where", "when", "why", "how",
  "that", "this", "these", "those", "for", "with", "from", "into", "onto",
  "about", "after", "before", "only", "just", "give", "name", "number",
  "write", "answer", "return", "state", "current", "latest", "final",
  "still", "also", "does", "did", "has", "have", "had", "not", "and",
  "but", "or", "in", "on", "at", "to", "of", "by", "as", "an", "if",
  "no", "so", "it", "its", "they", "them", "their", "he", "she", "his",
  "her", "you", "your", "we", "our", "can", "will", "would", "should",
  "could", "use", "using", "memory", "based", "now", "then", "than",
  "list", "order", "exact", "one", "two", "three", "all", "any", "each",
]);

const ZH_STOP_CHARS = new Set([
  "的", "了", "是", "在", "有", "和", "与", "给", "把", "被", "这", "那",
  "哪", "谁", "么", "几", "只", "请", "按", "写", "报", "填", "答", "仅",
  "用", "呢", "吗", "吧", "啊", "哦", "呀", "啦", "嘛", "就", "都", "也",
  "又", "还", "很", "更", "最", "让", "由", "到", "从", "向", "对", "为",
  "以", "上", "下", "中", "里", "个", "件", "位", "条", "份", "次", "项",
]);

const ZH_STOP_2G = new Set([
  "什么", "怎么", "怎样", "多少", "记忆", "目前", "现在", "最终", "当前",
  "这位", "同事", "东西", "那个", "那件", "哪儿", "哪里", "哪个", "如果",
  "可以", "一下", "一个", "还是", "或者", "以及", "除了", "以外", "关于",
  "接着", "续上", "依次", "顺序", "不能", "确定", "没有", "定论", "原词",
  "数字", "姓名", "本名", "未定", "写成", "只写", "只报", "只填", "只给",
  "仅用", "现在", "原先", "原来", "后来", "之后", "以后", "之前", "以前",
  "哈哈", "嗯嗯", "好的", "早安", "晚安", "呵呵", "嘻嘻", "嘿嘿", "知道",
]);

function extractLexProfile(text) {
  const raw = String(text || "");
  const tf = new Map();
  const codes = new Set();
  const quotes = new Set();
  let len = 0;

  const addTerm = (t, w = 1) => {
    if (!t) return;
    tf.set(t, (tf.get(t) || 0) + w);
    len += 1;
  };

  // 1. Exact alphanumeric codes / identifiers (e.g. R371, M555, A953, v1.0, PR-42)
  const codeRe = /\b[a-z]{1,5}[-_]?\d{1,6}\b|\b\d{1,6}[-_]?[a-z]{1,5}\b/gi;
  let cm;
  while ((cm = codeRe.exec(raw)) !== null) {
    const c = cm[0].toLowerCase();
    codes.add(c);
    addTerm(c, 1);
  }

  // 2. Quoted aliases / titles / nicknames (both Chinese & English quotes)
  const quoteRe = /「([^」]{1,20})」|『([^』]{1,20})』|“([^”]{1,24})”|"([^"]{2,24})"|《([^》]{1,24})》|‘([^’]{1,20})’|'([^']{2,20})'/g;
  let qm;
  while ((qm = quoteRe.exec(raw)) !== null) {
    const qStr = (qm[1] || qm[2] || qm[3] || qm[4] || qm[5] || qm[6] || qm[7] || "").trim().toLowerCase();
    if (qStr.length >= 2 && qStr.length <= 24) {
      quotes.add(qStr);
      addTerm(`q:${qStr}`, 1);
    }
  }

  // 3. Lowercased English words & CJK 2-grams
  const cleaned = raw.toLowerCase().replace(/[^0-9a-z\u4e00-\u9fa5]+/g, " ").trim();
  for (const part of cleaned.split(/\s+/)) {
    if (!part) continue;
    if (/^[a-z0-9]+$/.test(part)) {
      if (codes.has(part)) continue;
      if (/^\d+$/.test(part)) {
        if (part.length >= 2 && part.length <= 6) addTerm(part, 1);
        continue;
      }
      if (part.length >= 2 && !EN_STOPWORDS.has(part)) {
        addTerm(part, 1);
        if (part.length >= 4 && part.endsWith("s") && !part.endsWith("ss")) {
          const sing = part.slice(0, -1);
          if (!EN_STOPWORDS.has(sing)) addTerm(sing, 0.5);
        }
      }
    } else {
      // Split mixed CJK + ASCII segments cleanly
      const segs = part.match(/[\u4e00-\u9fa5]+|[a-z0-9]+/g) || [];
      for (const seg of segs) {
        if (/^[a-z0-9]+$/.test(seg)) {
          if (seg.length >= 2 && !EN_STOPWORDS.has(seg) && !codes.has(seg)) addTerm(seg, 1);
        } else if (seg.length === 1) {
          if (!ZH_STOP_CHARS.has(seg)) addTerm(seg, 1);
        } else {
          for (let i = 0; i < seg.length - 1; i++) {
            const bg = seg.slice(i, i + 2);
            if (ZH_STOP_2G.has(bg)) continue;
            if (ZH_STOP_CHARS.has(bg[0]) && ZH_STOP_CHARS.has(bg[1])) continue;
            addTerm(bg, 1);
          }
        }
      }
    }
  }
  return { tf, codes, quotes, len: Math.max(1, len) };
}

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

function blobToFloat32(u8) {
  if (!u8 || !u8.byteLength) return null;
  const copy = new Uint8Array(u8.byteLength);
  copy.set(u8);
  return new Float32Array(copy.buffer);
}

function rowToEvent(r) {
  if (!r) return null;
  let refs = ["p:owner"];
  if (r.refs) {
    try { refs = JSON.parse(r.refs); } catch {}
  }
  return {
    eid: r.eid,
    at: Number(r.at || 0),
    day: r.day || toDayStr(r.at),
    domain: r.domain || "chat",
    channel: r.channel || "cognita-web",
    session: r.session || "private:3375364068",
    actor: r.actor || (r.role === "assistant" ? "self" : "peer"),
    author: r.author || (r.role === "assistant" ? "小鲸鱼" : "小柒"),
    role: r.role || "user",
    text: r.text || "",
    imp: Number(r.imp ?? 2),
    pinned: Boolean(r.pinned),
    tombstoned: Boolean(r.tombstoned),
    refs,
  };
}

export function createCognitaDb(cognitaDir) {
  fs.mkdirSync(cognitaDir, { recursive: true });
  const dbPath = path.join(cognitaDir, "cognita.db");
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA temp_store = MEMORY;
    PRAGMA wal_autocheckpoint = 200;
    PRAGMA cache_size = -16000;

    CREATE TABLE IF NOT EXISTS events (
      eid TEXT PRIMARY KEY,
      at INTEGER NOT NULL,
      day TEXT NOT NULL,
      domain TEXT DEFAULT 'chat',
      channel TEXT DEFAULT 'cognita-web',
      session TEXT NOT NULL,
      actor TEXT DEFAULT 'peer',
      author TEXT DEFAULT '',
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      imp INTEGER DEFAULT 2,
      pinned INTEGER DEFAULT 0,
      tombstoned INTEGER DEFAULT 0,
      refs TEXT DEFAULT '["p:owner"]'
    );
    CREATE INDEX IF NOT EXISTS idx_events_session_at ON events(session, at);
    CREATE INDEX IF NOT EXISTS idx_events_day_at ON events(day, at);
    CREATE INDEX IF NOT EXISTS idx_events_tomb_at ON events(tombstoned, at);
    CREATE INDEX IF NOT EXISTS idx_events_pinned ON events(pinned, at);

    CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(
      eid UNINDEXED,
      text,
      tokenize='unicode61'
    );

    CREATE TABLE IF NOT EXISTS vectors (
      eid TEXT PRIMARY KEY,
      at INTEGER NOT NULL,
      dim INTEGER NOT NULL,
      vec BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_vectors_at ON vectors(at);

    CREATE TABLE IF NOT EXISTS chapters (
      cid TEXT PRIMARY KEY,
      day_start TEXT NOT NULL,
      day_end TEXT NOT NULL,
      start_at INTEGER NOT NULL,
      end_at INTEGER NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      keywords TEXT DEFAULT '[]',
      turn_count INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chapters_day ON chapters(day_start);

    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      kind TEXT DEFAULT 'topic',
      mentions INTEGER DEFAULT 1,
      summary TEXT DEFAULT '',
      last_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_entities_mentions ON entities(mentions DESC);

    CREATE TABLE IF NOT EXISTS token_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at INTEGER NOT NULL,
      day TEXT NOT NULL,
      tier TEXT NOT NULL,
      role TEXT DEFAULT '',
      model TEXT DEFAULT '',
      prompt_tokens INTEGER DEFAULT 0,
      completion_tokens INTEGER DEFAULT 0,
      total_tokens INTEGER DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_token_day ON token_ledger(day, tier);

    CREATE TABLE IF NOT EXISTS topic_dossiers (
      tid TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      keywords TEXT DEFAULT '[]',
      summary TEXT NOT NULL,
      decisions TEXT DEFAULT '[]',
      turn_count INTEGER DEFAULT 0,
      pinned INTEGER DEFAULT 0,
      vec BLOB,
      created_at INTEGER NOT NULL,
      last_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_topics_last ON topic_dossiers(pinned DESC, last_at DESC);

    CREATE TABLE IF NOT EXISTS summary_segments (
      sid TEXT PRIMARY KEY,
      tid TEXT DEFAULT '',
      start_at INTEGER NOT NULL,
      end_at INTEGER NOT NULL,
      event_count INTEGER DEFAULT 0,
      summary TEXT NOT NULL,
      merged INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_seg_tid ON summary_segments(tid, merged, end_at);
    CREATE INDEX IF NOT EXISTS idx_seg_end ON summary_segments(end_at DESC);
  `);

  const stmtInsertEvt = db.prepare(`
    INSERT OR IGNORE INTO events (eid, at, day, domain, channel, session, actor, author, role, text, imp, pinned, tombstoned, refs)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtInsertFts = db.prepare(`INSERT INTO events_fts (eid, text) VALUES (?, ?)`);
  const stmtDeleteFts = db.prepare(`DELETE FROM events_fts WHERE eid = ?`);
  const stmtFindDup = db.prepare(`
    SELECT * FROM events
    WHERE session = ? AND role = ? AND text = ? AND ABS(at - ?) < 180000
    LIMIT 1
  `);
  const stmtUpsertVec = db.prepare(`
    INSERT INTO vectors (eid, at, dim, vec) VALUES (?, ?, ?, ?)
    ON CONFLICT(eid) DO UPDATE SET at = excluded.at, dim = excluded.dim, vec = excluded.vec
  `);

  function migrateJsonlIfNeeded(eventsFile, tombstonesFile) {
    const cnt = Number(db.prepare("SELECT COUNT(*) AS c FROM events").get()?.c || 0);
    if (cnt > 0 || !fs.existsSync(eventsFile)) return { migrated: false, count: cnt };

    const tombSet = new Set();
    if (tombstonesFile && fs.existsSync(tombstonesFile)) {
      try {
        for (const line of fs.readFileSync(tombstonesFile, "utf8").split(/\r?\n/)) {
          if (!line.trim()) continue;
          const t = JSON.parse(line);
          if (t.op === "tombstone" && t.target) tombSet.add(String(t.target));
          else if (t.op === "restore" && t.target) tombSet.delete(String(t.target));
        }
      } catch {}
    }

    let imported = 0;
    const lines = fs.readFileSync(eventsFile, "utf8").split(/\r?\n/);
    db.exec("BEGIN");
    try {
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i].trim();
        if (!l) continue;
        let e;
        try { e = JSON.parse(l); } catch { continue; }
        const eid = String(e.eid || `e_${e.at || Date.now()}_${i}`);
        const at = Number(e.at || Date.now());
        const text = String(e.text || "").slice(0, 2000);
        if (!text) continue;
        const r = stmtInsertEvt.run(
          eid,
          at,
          toDayStr(at),
          e.domain || "chat",
          e.channel || "cognita-import",
          e.session || "private:3375364068",
          e.actor || (e.role === "assistant" ? "self" : "peer"),
          e.author || (e.role === "assistant" ? "小鲸鱼" : "小柒"),
          e.role || "user",
          text,
          Number(e.imp ?? 2),
          e.pinned ? 1 : 0,
          tombSet.has(eid) ? 1 : 0,
          JSON.stringify(Array.isArray(e.refs) ? e.refs : ["p:owner"])
        );
        if (r.changes > 0) {
          stmtInsertFts.run(eid, text);
          imported++;
        }
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    return { migrated: true, count: imported };
  }

  function insertEvent(evt) {
    const now = Number(evt.at || Date.now());
    const session = String(evt.session || "private:3375364068");
    const role = String(evt.role || "user");
    const text = String(evt.text || "").slice(0, 2000);
    const dup = stmtFindDup.get(session, role, text, now);
    if (dup) return { deduped: true, event: rowToEvent(dup) };

    const seq = Number(db.prepare("SELECT COUNT(*) AS c FROM events").get()?.c || 0) + 1;
    const eid = String(evt.eid || `e_${now}_${String(seq).padStart(4, "0")}_${Math.random().toString(36).slice(2, 5)}`);
    const day = toDayStr(now);
    const item = {
      eid,
      at: now,
      day,
      domain: evt.domain || "chat",
      channel: evt.channel || "cognita-web",
      session,
      actor: evt.actor || (role === "assistant" ? "self" : "peer"),
      author: evt.author || (role === "assistant" ? "小鲸鱼" : "小柒"),
      role,
      text,
      imp: Number(evt.imp ?? 2),
      pinned: Boolean(evt.pinned),
      tombstoned: false,
      refs: Array.isArray(evt.refs) ? evt.refs : ["p:owner"],
    };
    const r = stmtInsertEvt.run(
      item.eid, item.at, item.day, item.domain, item.channel, item.session,
      item.actor, item.author, item.role, item.text, item.imp,
      item.pinned ? 1 : 0, 0, JSON.stringify(item.refs)
    );
    if (r.changes > 0) stmtInsertFts.run(item.eid, item.text);
    return { deduped: false, event: item };
  }

  function getEventCount({ activeOnly = true } = {}) {
    const sql = activeOnly ? "SELECT COUNT(*) AS c FROM events WHERE tombstoned = 0" : "SELECT COUNT(*) AS c FROM events";
    return Number(db.prepare(sql).get()?.c || 0);
  }

  function getLastEvent(session = "", role = "") {
    const conds = ["tombstoned = 0"];
    const args = [];
    if (session) { conds.push("session = ?"); args.push(session); }
    if (role) { conds.push("role = ?"); args.push(role); }
    const row = db.prepare(`SELECT * FROM events WHERE ${conds.join(" AND ")} ORDER BY at DESC LIMIT 1`).get(...args);
    return rowToEvent(row);
  }

  function getRecentSessionEvents(session = "", limit = 16) {
    const rows = session
      ? db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND session = ? ORDER BY at DESC LIMIT ?").all(session, limit)
      : db.prepare("SELECT * FROM events WHERE tombstoned = 0 ORDER BY at DESC LIMIT ?").all(limit);
    return rows.reverse().map(rowToEvent);
  }

  function getUnifiedRecentEvents(sessions = [], limit = 60) {
    const list = (Array.isArray(sessions) ? sessions : []).map((s) => String(s || "").trim()).filter(Boolean);
    if (!list.length) return getRecentSessionEvents("", limit);
    const placeholders = list.map(() => "?").join(",");
    const rows = db.prepare(`SELECT * FROM events WHERE tombstoned = 0 AND session IN (${placeholders}) ORDER BY at DESC LIMIT ?`).all(...list, limit);
    return rows.reverse().map(rowToEvent);
  }

  function getBoundedActiveEvents(limit = 2000) {
    const rows = db.prepare("SELECT * FROM events WHERE tombstoned = 0 ORDER BY at DESC LIMIT ?").all(limit);
    return rows.reverse().map(rowToEvent);
  }

  function queryEvents({ q = "", speaker = "all", scope = "all", session = "", day = "", pinnedOnly = false, onlyDeleted = false, all = false, limit = 60, offset = 0 } = {}) {
    const conds = [];
    const args = [];
    if (onlyDeleted) conds.push("tombstoned = 1");
    else if (!all) conds.push("tombstoned = 0");

    if (speaker === "user") conds.push("role != 'assistant' AND actor != 'self'");
    else if (speaker === "assistant") conds.push("(role = 'assistant' OR actor = 'self')");
    if (session) {
      conds.push("session = ?");
      args.push(session);
    } else if (scope === "private") {
      conds.push("domain != 'game' AND session NOT LIKE 'group:%' AND session NOT LIKE 'game:%'");
    } else if (scope === "group") {
      conds.push("session LIKE 'group:%'");
    } else if (scope === "game") {
      conds.push("(domain = 'game' OR session LIKE 'game:%')");
    }
    if (day) { conds.push("day = ?"); args.push(day); }
    if (pinnedOnly) conds.push("pinned = 1");
    if (q) {
      conds.push("(text LIKE ? OR author LIKE ?)");
      const pat = `%${q}%`;
      args.push(pat, pat);
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    const total = Number(db.prepare(`SELECT COUNT(*) AS c FROM events ${where}`).get(...args)?.c || 0);
    const rows = db.prepare(`SELECT * FROM events ${where} ORDER BY at DESC LIMIT ? OFFSET ?`).all(...args, limit, offset);
    return { total, items: rows.map(rowToEvent) };
  }

  const lexCache = new Map();

  function setTombstone(eid, tombstoned = true) {
    const id = String(eid);
    db.prepare("UPDATE events SET tombstoned = ? WHERE eid = ?").run(tombstoned ? 1 : 0, id);
    lexCache.delete(id);
    if (tombstoned) {
      evictVecCacheEid(id);
    } else if (vecCache.loaded) {
      vecCache.loaded = false;
    }
    return { ok: true };
  }

  function setPinned(eid, pinned, imp) {
    if (imp !== undefined && imp !== null) {
      const clamped = Math.max(1, Math.min(5, Number(imp) || 2));
      db.prepare("UPDATE events SET pinned = ?, imp = ? WHERE eid = ?").run(pinned ? 1 : 0, clamped, String(eid));
    } else {
      db.prepare("UPDATE events SET pinned = ? WHERE eid = ?").run(pinned ? 1 : 0, String(eid));
    }
    return rowToEvent(db.prepare("SELECT * FROM events WHERE eid = ?").get(String(eid)));
  }

  function purgeEvent(eid) {
    const id = String(eid);
    db.prepare("DELETE FROM events WHERE eid = ?").run(id);
    stmtDeleteFts.run(id);
    db.prepare("DELETE FROM vectors WHERE eid = ?").run(id);
    evictVecCacheEid(id);
    lexCache.delete(id);
    return { ok: true };
  }

  function getCalendarDays(limit = 90) {
    return db.prepare(`
      SELECT day, COUNT(*) AS count, MIN(at) AS firstAt, MAX(at) AS lastAt
      FROM events WHERE tombstoned = 0
      GROUP BY day ORDER BY day DESC LIMIT ?
    `).all(limit).map((r) => ({ day: r.day, count: Number(r.count || 0), firstAt: Number(r.firstAt || 0), lastAt: Number(r.lastAt || 0) }));
  }

  function getEventsForDay(day, limit = 160) {
    return db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND day = ? ORDER BY at ASC LIMIT ?").all(day, limit).map(rowToEvent);
  }

  function getEventsInRange(startAt, endAt, limit = 16) {
    const rows = db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND at >= ? AND at <= ? ORDER BY at ASC LIMIT 400").all(Number(startAt || 0), Number(endAt || Date.now()));
    if (rows.length <= limit) return rows.map(rowToEvent);
    const picked = [];
    const step = (rows.length - 1) / Math.max(1, limit - 1);
    for (let i = 0; i < limit; i++) {
      picked.push(rows[Math.min(rows.length - 1, Math.round(i * step))]);
    }
    return picked.map(rowToEvent);
  }

  function getActiveHourBuckets() {
    const rows = db.prepare("SELECT at FROM events WHERE tombstoned = 0 AND role = 'user' ORDER BY at DESC LIMIT 5000").all();
    const buckets = new Array(24).fill(0);
    for (const r of rows) {
      const h = new Date(Number(r.at || 0)).getHours();
      if (h >= 0 && h < 24) buckets[h]++;
    }
    const topHours = buckets.map((c, h) => ({ h, c })).filter((x) => x.c > 0).sort((a, b) => b.c - a.c).slice(0, 4).map((x) => x.h);
    return { topHours, sampleCount: rows.length };
  }

  function pickMemorySpark() {
    const cutoff = Date.now() - 12 * 3600 * 1000;
    const rows = db.prepare(`
      SELECT * FROM events
      WHERE tombstoned = 0 AND role = 'user' AND at < ? AND LENGTH(text) >= 5
      ORDER BY pinned DESC, imp DESC, RANDOM()
      LIMIT 1
    `).all(cutoff);
    if (!rows.length) return null;
    const p = rowToEvent(rows[0]);
    const hrs = Math.max(1, Math.round((Date.now() - p.at) / 3600000));
    const when = hrs >= 24 ? `${Math.round(hrs / 24)} 天前` : `${hrs} 小时前`;
    return { eid: p.eid, at: p.at, when, text: p.text.slice(0, 80) };
  }

  function getEventsByIdsOrTimestamps(ids) {
    const list = (ids || []).map(String).filter(Boolean);
    if (!list.length) return [];
    const out = [];
    const stmtByEid = db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND eid = ? LIMIT 1");
    const stmtByAt = db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND at = ? LIMIT 1");
    for (const id of list) {
      let row = stmtByEid.get(id);
      if (!row && /^\d{10,16}$/.test(id)) row = stmtByAt.get(Number(id));
      if (row) out.push(rowToEvent(row));
    }
    return out;
  }

  function getDialogueTurnsForEvents(hitEvents, formatSpeakerFn, maxTurns = 8) {
    const ordered = [...hitEvents].sort((a, b) => b.at - a.at);
    const turns = [];
    const usedEids = new Set();
    const TEN_MIN = 10 * 60 * 1000;
    const stmtPrev = db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND session = ? AND at < ? AND at >= ? ORDER BY at DESC LIMIT 1");
    const stmtNext = db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND session = ? AND at > ? AND at <= ? ORDER BY at ASC LIMIT 1");

    for (const hit of ordered) {
      if (!hit || usedEids.has(hit.eid)) continue;
      const win = [];
      const prevRow = stmtPrev.get(hit.session, hit.at, hit.at - TEN_MIN);
      const nextRow = stmtNext.get(hit.session, hit.at, hit.at + TEN_MIN);
      const prev = rowToEvent(prevRow);
      const next = rowToEvent(nextRow);

      if (hit.role === "user") {
        if (prev && prev.role === "assistant" && Math.abs(hit.at - prev.at) <= 3 * 60 * 1000) win.push(prev);
        win.push(hit);
        if (next && next.role === "assistant") win.push(next);
      } else {
        if (prev && prev.role === "user") win.push(prev);
        win.push(hit);
      }

      for (const w of win) usedEids.add(w.eid);
      turns.push({
        at: hit.at,
        lines: win.map((e) => {
          const sp = formatSpeakerFn(e);
          return { eid: e.eid, at: e.at, role: sp.role, speaker: sp.name, tag: sp.tag, text: e.text, isHit: e.eid === hit.eid };
        }),
      });
      if (turns.length >= maxTurns) break;
    }
    return turns;
  }

  /* ---------------- Full-Scale 1024-Dim In-Memory 1-Bit + 2-Stage Vector Engine ---------------- */

  const vecCache = {
    loaded: false,
    dim: 0,
    eids: [],
    ats: [],
    bits: [],
    eidToIdx: new Map(),
  };

  function ensureVecCache() {
    if (vecCache.loaded) return vecCache;
    vecCache.eids = [];
    vecCache.ats = [];
    vecCache.bits = [];
    vecCache.eidToIdx.clear();
    vecCache.dim = 0;
    const rows = db.prepare(`
      SELECT v.eid, v.at, v.dim, v.vec
      FROM vectors v
      JOIN events e ON e.eid = v.eid
      WHERE e.tombstoned = 0
    `).all();
    for (const r of rows) {
      const f32 = blobToFloat32(r.vec);
      if (!f32 || f32.length < 8) continue;
      if (!vecCache.dim) vecCache.dim = f32.length;
      if (f32.length !== vecCache.dim) continue;
      const idx = vecCache.eids.length;
      vecCache.eids.push(r.eid);
      vecCache.ats.push(Number(r.at || 0));
      vecCache.bits.push(quantize1Bit(f32));
      vecCache.eidToIdx.set(r.eid, idx);
    }
    vecCache.loaded = true;
    return vecCache;
  }

  function evictVecCacheEid(eid) {
    if (!vecCache.loaded) return;
    const idx = vecCache.eidToIdx.get(String(eid));
    if (idx !== undefined) {
      vecCache.eids[idx] = null;
      vecCache.bits[idx] = null;
      vecCache.eidToIdx.delete(String(eid));
    }
  }

  function upsertVector(eid, at, floatArr) {
    if (!eid || !Array.isArray(floatArr) || floatArr.length < 8) return false;
    const f32 = normalizeFloat32(floatArr);
    const bytes = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
    stmtUpsertVec.run(String(eid), Number(at || Date.now()), f32.length, bytes);
    if (vecCache.loaded) {
      if (!vecCache.dim) vecCache.dim = f32.length;
      if (f32.length === vecCache.dim) {
        const key = String(eid);
        const qBits = quantize1Bit(f32);
        const existIdx = vecCache.eidToIdx.get(key);
        if (existIdx !== undefined) {
          vecCache.ats[existIdx] = Number(at || Date.now());
          vecCache.bits[existIdx] = qBits;
        } else {
          const idx = vecCache.eids.length;
          vecCache.eids.push(key);
          vecCache.ats.push(Number(at || Date.now()));
          vecCache.bits.push(qBits);
          vecCache.eidToIdx.set(key, idx);
        }
      }
    }
    return true;
  }

  function getVectorEngineStats() {
    const prog = getVectorProgress();
    return {
      totalVectors: prog.vectorizedEvents,
      totalEvents: prog.totalEvents,
      pct: prog.pct,
      dim: prog.dim || vecCache.dim || 0,
      cacheLoaded: vecCache.loaded,
      cacheCount: vecCache.eidToIdx.size,
      mode: "full_mem_1bit_2stage",
    };
  }

  function updateEventText(eid, newText) {
    const id = String(eid || "").trim();
    const txt = String(newText || "").trim();
    if (!id || !txt) return null;
    const existing = db.prepare("SELECT * FROM events WHERE eid = ? LIMIT 1").get(id);
    if (!existing) return null;
    db.prepare("UPDATE events SET text = ? WHERE eid = ?").run(txt, id);
    try { stmtDeleteFts.run(id); } catch {}
    try { stmtInsertFts.run(id, txt); } catch {}
    try { db.prepare("DELETE FROM vectors WHERE eid = ?").run(id); } catch {}
    evictVecCacheEid(id);
    return rowToEvent(db.prepare("SELECT * FROM events WHERE eid = ? LIMIT 1").get(id));
  }

  function getVectorProgress() {
    const totalEvents = getEventCount({ activeOnly: true });
    const row = db.prepare("SELECT COUNT(*) AS c, MAX(dim) AS dim FROM vectors").get();
    const vectorizedEvents = Number(row?.c || 0);
    const dim = Number(row?.dim || 0);
    const pct = totalEvents > 0 ? Math.min(100, Math.round((vectorizedEvents / totalEvents) * 1000) / 10) : 100;
    return { totalEvents, vectorizedEvents, dim, pct };
  }

  function getUnvectorizedEvents(limit = 32) {
    const rows = db.prepare(`
      SELECT e.* FROM events e
      LEFT JOIN vectors v ON v.eid = e.eid
      WHERE e.tombstoned = 0 AND v.eid IS NULL
      ORDER BY e.at DESC LIMIT ?
    `).all(limit);
    return rows.map(rowToEvent);
  }

  function getLexProfile(eid, text) {
    const key = String(eid || "");
    const hit = lexCache.get(key);
    if (hit && hit.text === text) return hit.prof;
    const prof = extractLexProfile(text);
    if (lexCache.size >= 8000) lexCache.clear();
    lexCache.set(key, { text, prof });
    return prof;
  }

  function hybridSearch({ query = "", queryVec = null, session = "", domainFilter = "", excludeEids = new Set(), limit = 8, minRelevance = 0, formatSpeakerFn }) {
    const now = Date.now();
    const qProf = extractLexProfile(query);
    const candMap = new Map();
    const matchesFilter = (row) => {
      if (!row) return false;
      if (domainFilter === "game") return row.domain === "game" || String(row.session || "").startsWith("game:");
      if (domainFilter === "private") return row.domain !== "game" && !String(row.session || "").startsWith("group:") && !String(row.session || "").startsWith("game:");
      if (domainFilter === "group") return String(row.session || "").startsWith("group:");
      return true;
    };

    // 1. Pinned core memories (scoped to session when session is specified)
    const pinnedRows = session
      ? db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND pinned = 1 AND session = ? ORDER BY at DESC LIMIT 30").all(session)
      : db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND pinned = 1 ORDER BY at DESC LIMIT 30").all();
    for (const r of pinnedRows) if (!excludeEids.has(r.eid) && matchesFilter(r)) candMap.set(r.eid, rowToEvent(r));

    // 2. Scope-aware candidate gathering (full in-session scan when <= 2500 events; top-IDF FTS/LIKE + recent otherwise)
    let sessionCount = 0;
    if (session) {
      sessionCount = Number(db.prepare("SELECT COUNT(*) AS c FROM events WHERE tombstoned = 0 AND session = ?").get(session)?.c || 0);
    }
    if (session && sessionCount > 0 && sessionCount <= 2500) {
      const allRows = db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND session = ? ORDER BY at ASC").all(session);
      for (const r of allRows) if (!excludeEids.has(r.eid) && matchesFilter(r)) candMap.set(r.eid, rowToEvent(r));
    } else if (!session && domainFilter === "game") {
      const gameRows = db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND (domain = 'game' OR session LIKE 'game:%') ORDER BY at DESC LIMIT 600").all();
      for (const r of gameRows) if (!excludeEids.has(r.eid)) candMap.set(r.eid, rowToEvent(r));
    } else {
      const stmtLike = session
        ? db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND session = ? AND text LIKE ? ORDER BY at DESC LIMIT 40")
        : db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND text LIKE ? ORDER BY at DESC LIMIT 40");
      const runLike = (pat) => (session ? stmtLike.all(session, pat) : stmtLike.all(pat));
      // Exact alphanumeric codes & quoted phrases first (highest precision)
      for (const code of qProf.codes) {
        for (const r of runLike(`%${code}%`)) if (!excludeEids.has(r.eid) && matchesFilter(r)) candMap.set(r.eid, rowToEvent(r));
      }
      for (const qt of qProf.quotes) {
        for (const r of runLike(`%${qt}%`)) if (!excludeEids.has(r.eid) && matchesFilter(r)) candMap.set(r.eid, rowToEvent(r));
      }
      // Prioritize rarest / longest query terms for FTS5 + LIKE (never blindly slice first 4 tokens)
      const qTermsAll = [...qProf.tf.keys()]
        .filter((t) => !t.startsWith("q:"))
        .sort((a, b) => b.length - a.length);
      const topTerms = qTermsAll.slice(0, 10);
      if (topTerms.length) {
        try {
          const ftsQ = topTerms.slice(0, 8).map((w) => `"${w.replace(/"/g, "")}"`).join(" OR ");
          if (ftsQ) {
            const ftsRows = session
              ? db.prepare(`
                  SELECT e.* FROM events_fts f
                  JOIN events e ON e.eid = f.eid
                  WHERE events_fts MATCH ? AND e.tombstoned = 0 AND e.session = ?
                  ORDER BY bm25(events_fts) ASC LIMIT 120
                `).all(ftsQ, session)
              : db.prepare(`
                  SELECT e.* FROM events_fts f
                  JOIN events e ON e.eid = f.eid
                  WHERE events_fts MATCH ? AND e.tombstoned = 0
                  ORDER BY bm25(events_fts) ASC LIMIT 120
                `).all(ftsQ);
            for (const r of ftsRows) if (!excludeEids.has(r.eid) && matchesFilter(r)) candMap.set(r.eid, rowToEvent(r));
          }
        } catch {}
        for (const w of topTerms.slice(0, 8)) {
          for (const r of runLike(`%${w}%`)) if (!excludeEids.has(r.eid) && matchesFilter(r)) candMap.set(r.eid, rowToEvent(r));
        }
      }
      const recentRows = session
        ? db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND session = ? ORDER BY at DESC LIMIT 220").all(session)
        : db.prepare("SELECT * FROM events WHERE tombstoned = 0 ORDER BY at DESC LIMIT 220").all();
      for (const r of recentRows) if (!excludeEids.has(r.eid) && matchesFilter(r)) candMap.set(r.eid, rowToEvent(r));
    }

    // 3. Full-scale 2-stage vector similarity scan (Stage 1: 1-bit scan; Stage 2: exact Float32 cosine)
    const vecSimMap = new Map();
    let vecUsed = false;
    if (Array.isArray(queryVec) && queryVec.length >= 8) {
      const qF32 = normalizeFloat32(queryVec);
      const cache = ensureVecCache();
      if (cache.dim === qF32.length && cache.eidToIdx.size > 0) {
        let stage2Ids = [];
        if (cache.eids.length <= 500) {
          for (let i = 0; i < cache.eids.length; i++) {
            const id = cache.eids[i];
            if (id && !excludeEids.has(id)) stage2Ids.push(id);
          }
        } else {
          const qBits = quantize1Bit(qF32);
          const stage1 = [];
          for (let i = 0; i < cache.eids.length; i++) {
            const id = cache.eids[i];
            const vBits = cache.bits[i];
            if (!id || !vBits || excludeEids.has(id)) continue;
            const est = hammingCosEst(qBits, vBits, cache.dim);
            if (est > 0.04) stage1.push({ eid: id, est });
          }
          stage1.sort((a, b) => b.est - a.est);
          stage2Ids = stage1.slice(0, 260).map((x) => x.eid);
        }
        if (stage2Ids.length) {
          const placeholders = stage2Ids.map(() => "?").join(",");
          const exactRows = db.prepare(`SELECT eid, dim, vec FROM vectors WHERE eid IN (${placeholders})`).all(...stage2Ids);
          const topVecs = [];
          for (const vr of exactRows) {
            if (Number(vr.dim) !== qF32.length) continue;
            const f32 = blobToFloat32(vr.vec);
            if (!f32) continue;
            vecUsed = true;
            const cos = Math.max(0, dotFloat32(qF32, f32));
            vecSimMap.set(vr.eid, cos);
            topVecs.push({ eid: vr.eid, cos });
          }
          topVecs.sort((a, b) => b.cos - a.cos);
          const stmtOne = session
            ? db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND eid = ? AND session = ? LIMIT 1")
            : db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND eid = ? LIMIT 1");
          for (const tv of topVecs.slice(0, 60)) {
            if (!candMap.has(tv.eid)) {
              const row = session ? stmtOne.get(tv.eid, session) : stmtOne.get(tv.eid);
              if (row && matchesFilter(row)) candMap.set(tv.eid, rowToEvent(row));
            }
          }
        }
      }
    }

    // 4. Corpus-scoped IDF-weighted BM25 scoring over candidates
    const cands = [...candMap.values()];
    const N = Math.max(1, cands.length);
    const profMap = new Map();
    const dfMap = new Map();
    const codePosting = new Map();
    const quotePosting = new Map();
    let totalLen = 0;

    for (const e of cands) {
      const p = getLexProfile(e.eid, e.text);
      profMap.set(e.eid, p);
      totalLen += p.len;
      for (const t of p.tf.keys()) dfMap.set(t, (dfMap.get(t) || 0) + 1);
      for (const c of p.codes) {
        let arr = codePosting.get(c);
        if (!arr) { arr = []; codePosting.set(c, arr); }
        arr.push(e.eid);
      }
      for (const qt of p.quotes) {
        let arr = quotePosting.get(qt);
        if (!arr) { arr = []; quotePosting.set(qt, arr); }
        arr.push(e.eid);
      }
    }
    const avgdl = Math.max(1, totalLen / N);
    const k1 = 1.2, b = 0.75;

    const bm25Map = new Map();
    let maxBm25 = 0;
    for (const e of cands) {
      const p = profMap.get(e.eid);
      let score = 0;
      for (const [t, qf] of qProf.tf.entries()) {
        const tf = p.tf.get(t) || 0;
        if (!tf) continue;
        const df = dfMap.get(t) || 1;
        const idf = Math.log((N - df + 0.5) / (df + 0.5) + 1);
        const mult = qProf.codes.has(t) ? 2.6 : (t.startsWith("q:") ? 1.8 : 1.0);
        score += mult * idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (p.len / avgdl)))) * Math.min(2, qf);
      }
      bm25Map.set(e.eid, score);
      if (score > maxBm25) maxBm25 = score;
    }

    // 5. Hop-1 Calibrated Hybrid Scoring (Dense Vector + BM25 + RRF + gentle recency tie-breaker)
    const vecRanked = vecUsed
      ? [...cands].filter((e) => (vecSimMap.get(e.eid) || 0) > 0).sort((a, b) => (vecSimMap.get(b.eid) || 0) - (vecSimMap.get(a.eid) || 0))
      : [];
    const vecRankMap = new Map(vecRanked.map((e, i) => [e.eid, i + 1]));

    const bm25Ranked = [...cands].filter((e) => (bm25Map.get(e.eid) || 0) > 0).sort((a, b) => (bm25Map.get(b.eid) || 0) - (bm25Map.get(a.eid) || 0));
    const bm25RankMap = new Map(bm25Ranked.map((e, i) => [e.eid, i + 1]));

    const halfLifeMs = 14 * 86400 * 1000;
    const hop1Map = new Map();
    const hop1Scored = [];

    for (const e of cands) {
      const bm = bm25Map.get(e.eid) || 0;
      const vSim = vecSimMap.get(e.eid) || 0;
      const recency = Math.exp(-Math.max(0, now - e.at) / halfLifeMs);
      const pinBoost = e.pinned ? 0.12 : 0;

      let score = 0;
      let qualifies = true;
      if (vecUsed) {
        const bmNorm = maxBm25 > 0 ? bm / (bm + Math.max(3.5, maxBm25 * 0.40)) : 0;
        const vr = vecRankMap.get(e.eid);
        const br = bm25RankMap.get(e.eid);
        const rrf = (vr ? 1 / (12 + vr) : 0) + 0.85 * (br ? 1 / (12 + br) : 0);
        score = 0.60 * vSim + 0.24 * bmNorm + 2.2 * rrf + 0.015 * recency + pinBoost;
        if (minRelevance > 0) {
          qualifies = Boolean(e.pinned || vSim >= minRelevance || bm >= 3.2);
        }
      } else {
        if (bm <= 0 && !e.pinned) continue;
        score = bm + 0.05 * recency + (e.pinned ? 1.5 : 0);
        if (minRelevance > 0) {
          const bmFloor = Math.min(2.0, Math.max(0.9, Math.log(N + 2) * 0.45));
          qualifies = Boolean(e.pinned || bm >= bmFloor);
        }
      }
      hop1Map.set(e.eid, { e, score, vSim, bm, recency, qualifies });
      if (qualifies) hop1Scored.push(hop1Map.get(e.eid));
    }
    hop1Scored.sort((a, b) => b.score - a.score);

    // 6. Zero-Token 2-Hop Bridge Anchor Expansion (codes + quoted aliases from Hop-1 anchors)
    const bridgeMap = new Map(); // eid -> { boost, fromSeedRank }
    const seedList = [];
    const seedSeen = new Set();
    const addSeed = (eid, weight) => {
      if (!eid || seedSeen.has(eid)) return;
      seedSeen.add(eid);
      const item = hop1Map.get(eid);
      if (item && item.qualifies !== false) seedList.push({ item, weight });
    };
    // Top 3 Hop-1 hybrid anchors + top 1 pure BM25 anchor + top 1 pure vector anchor
    for (let i = 0; i < Math.min(3, hop1Scored.length); i++) {
      addSeed(hop1Scored[i].e.eid, i === 0 ? 1.0 : (i === 1 ? 0.78 : 0.62));
    }
    if (bm25Ranked[0] && (bm25Map.get(bm25Ranked[0].eid) || 0) >= 3.0) {
      addSeed(bm25Ranked[0].eid, 0.92);
    }
    if (vecRanked[0]) {
      addSeed(vecRanked[0].eid, 0.85);
    }

    for (const { item, weight } of seedList) {
      const sp = profMap.get(item.e.eid);
      if (!sp) continue;
      // (a) Exact alphanumeric code links (e.g. R371, M555, A953, G937)
      for (const code of sp.codes) {
        let linked = codePosting.get(code) || [];
        if (linked.length < 2 && !(session && sessionCount <= 2500)) {
          const rows = session
            ? db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND session = ? AND text LIKE ? ORDER BY at DESC LIMIT 12").all(session, `%${code}%`)
            : db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND text LIKE ? ORDER BY at DESC LIMIT 12").all(`%${code}%`);
          linked = [];
          for (const r of rows) {
            if (excludeEids.has(r.eid)) continue;
            if (!candMap.has(r.eid)) {
              const ev = rowToEvent(r);
              candMap.set(ev.eid, ev);
              profMap.set(ev.eid, getLexProfile(ev.eid, ev.text));
              hop1Map.set(ev.eid, { e: ev, score: 0, vSim: vecSimMap.get(ev.eid) || 0, bm: 0, recency: Math.exp(-Math.max(0, now - ev.at) / halfLifeMs) });
            }
            linked.push(r.eid);
          }
        }
        if (linked.length >= 2 && linked.length <= 12) {
          for (const lid of linked) {
            if (lid === item.e.eid) continue;
            const prev = bridgeMap.get(lid) || 0;
            const gain = weight * (1.25 / Math.sqrt(linked.length - 1));
            if (gain > prev) bridgeMap.set(lid, gain);
          }
        }
      }
      // (b) Quoted alias / title links (e.g. 「橙雨」, 「归岸」, "...")
      for (const qt of sp.quotes) {
        let linked = quotePosting.get(qt) || [];
        if (linked.length < 2 && !(session && sessionCount <= 2500)) {
          const rows = session
            ? db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND session = ? AND text LIKE ? ORDER BY at DESC LIMIT 12").all(session, `%${qt}%`)
            : db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND text LIKE ? ORDER BY at DESC LIMIT 12").all(`%${qt}%`);
          linked = [];
          for (const r of rows) {
            if (excludeEids.has(r.eid)) continue;
            if (!candMap.has(r.eid)) {
              const ev = rowToEvent(r);
              candMap.set(ev.eid, ev);
              profMap.set(ev.eid, getLexProfile(ev.eid, ev.text));
              hop1Map.set(ev.eid, { e: ev, score: 0, vSim: vecSimMap.get(ev.eid) || 0, bm: 0, recency: Math.exp(-Math.max(0, now - ev.at) / halfLifeMs) });
            }
            linked.push(r.eid);
          }
        }
        if (linked.length >= 2 && linked.length <= 12) {
          for (const lid of linked) {
            if (lid === item.e.eid) continue;
            const prev = bridgeMap.get(lid) || 0;
            const gain = weight * (1.20 / Math.sqrt(linked.length - 1));
            if (gain > prev) bridgeMap.set(lid, gain);
          }
        }
      }
    }

    // 7. Final Merge: preserve top Hop-1 anchors + strong Hop-2 bridge discoveries + remaining Hop-1
    const picked = [];
    const pickedSet = new Set();
    const pushItem = (eid, finalScore) => {
      if (pickedSet.has(eid) || picked.length >= limit) return;
      const it = hop1Map.get(eid);
      if (!it) return;
      pickedSet.add(eid);
      const sp = formatSpeakerFn ? formatSpeakerFn(it.e) : { role: it.e.role, name: it.e.author };
      picked.push({
        eid: it.e.eid,
        domain: it.e.domain || "chat",
        channel: it.e.channel || "",
        session: it.e.session,
        refs: it.e.refs || [],
        at: it.e.at,
        role: sp.role,
        author: sp.name,
        text: it.e.text.slice(0, 220),
        pinned: it.e.pinned,
        sim: +(it.vSim || (maxBm25 > 0 ? it.bm / maxBm25 : 0)).toFixed(3),
        score: +finalScore.toFixed(3),
      });
    };

    // Always keep top-2 Hop-1 anchors first
    for (let i = 0; i < Math.min(2, hop1Scored.length); i++) {
      pushItem(hop1Scored[i].e.eid, hop1Scored[i].score);
    }
    // If BM25 #1 has strong exact match & triggered bridges, ensure it is preserved as an anchor
    if (bm25Ranked[0] && (bm25Map.get(bm25Ranked[0].eid) || 0) >= 3.0) {
      const bm0 = hop1Map.get(bm25Ranked[0].eid);
      const bm0Prof = profMap.get(bm25Ranked[0].eid);
      const hasBridge = bm0Prof && ([...bm0Prof.codes].some((c) => (codePosting.get(c)?.length || 0) >= 2) || [...bm0Prof.quotes].some((q) => (quotePosting.get(q)?.length || 0) >= 2));
      if (bm0 && hasBridge) pushItem(bm0.e.eid, bm0.score + 0.15);
    }

    // Add top Hop-2 bridge-linked discoveries (up to limit - 2 slots, ranked by bridge strength + relevance)
    if (bridgeMap.size > 0 && picked.length < limit) {
      const bridgeRanked = [...bridgeMap.entries()]
        .filter(([eid]) => !pickedSet.has(eid))
        .map(([eid, gain]) => {
          const it = hop1Map.get(eid);
          const rel = vecUsed ? (it ? it.vSim : 0) : (it && maxBm25 > 0 ? it.bm / maxBm25 : 0);
          return { eid, bScore: gain + 0.45 * rel + 0.02 * (it?.recency || 0) };
        })
        .sort((a, b) => b.bScore - a.bScore);
      const maxBridgeSlots = Math.max(1, Math.min(3, limit - picked.length));
      for (let i = 0; i < Math.min(maxBridgeSlots, bridgeRanked.length); i++) {
        if (bridgeRanked[i].bScore >= 0.45) {
          pushItem(bridgeRanked[i].eid, bridgeRanked[i].bScore);
        }
      }
    }

    // Fill remaining slots with next highest Hop-1 candidates
    for (const it of hop1Scored) {
      if (picked.length >= limit) break;
      pushItem(it.e.eid, it.score);
    }

    return { vecUsed, items: picked };
  }

  /* ---------------- Chapters & Dynamic Entities ---------------- */

  function listChapters(limit = 60) {
    return db.prepare("SELECT * FROM chapters ORDER BY day_start DESC LIMIT ?").all(limit).map((r) => {
      let keywords = [];
      try { keywords = JSON.parse(r.keywords || "[]"); } catch {}
      return {
        cid: r.cid,
        dayStart: r.day_start,
        dayEnd: r.day_end,
        startAt: Number(r.start_at || 0),
        endAt: Number(r.end_at || 0),
        title: r.title,
        summary: r.summary,
        keywords,
        turnCount: Number(r.turn_count || 0),
        createdAt: Number(r.created_at || 0),
      };
    });
  }

  function upsertChapter(ch) {
    db.prepare(`
      INSERT INTO chapters (cid, day_start, day_end, start_at, end_at, title, summary, keywords, turn_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(cid) DO UPDATE SET
        title = excluded.title, summary = excluded.summary, keywords = excluded.keywords,
        turn_count = excluded.turn_count, end_at = excluded.end_at, created_at = excluded.created_at
    `).run(
      ch.cid, ch.dayStart, ch.dayEnd || ch.dayStart,
      Number(ch.startAt || Date.now()), Number(ch.endAt || Date.now()),
      String(ch.title || "").slice(0, 60), String(ch.summary || "").slice(0, 500),
      JSON.stringify(Array.isArray(ch.keywords) ? ch.keywords : []),
      Number(ch.turnCount || 0), Number(ch.createdAt || Date.now())
    );
    return ch;
  }

  function searchChapters(query, limit = 2) {
    const all = listChapters(80);
    if (!all.length) return [];
    const qToks = tokenizeZh(query);
    if (!qToks.size) return all.slice(0, limit);
    return all
      .map((c) => ({ c, s: jaccardSim(qToks, tokenizeZh(`${c.title} ${c.summary} ${(c.keywords || []).join(" ")}`)) }))
      .filter((x) => x.s >= 0.12)
      .sort((a, b) => b.s - a.s)
      .slice(0, limit)
      .map((x) => x.c);
  }

  function listChaptersInRange(dayStart, dayEnd, limit = 6) {
    return db.prepare("SELECT * FROM chapters WHERE day_start <= ? AND day_end >= ? ORDER BY day_start DESC LIMIT ?").all(String(dayEnd), String(dayStart), limit).map((r) => {
      let keywords = [];
      try { keywords = JSON.parse(r.keywords || "[]"); } catch {}
      return {
        cid: r.cid,
        dayStart: r.day_start,
        dayEnd: r.day_end,
        startAt: Number(r.start_at || 0),
        endAt: Number(r.end_at || 0),
        title: r.title,
        summary: r.summary,
        keywords,
        turnCount: Number(r.turn_count || 0),
        createdAt: Number(r.created_at || 0),
      };
    });
  }

  function listEntities(limit = 80) {
    return db.prepare("SELECT * FROM entities ORDER BY mentions DESC, last_at DESC LIMIT ?").all(limit).map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind || "topic",
      mentions: Number(r.mentions || 1),
      summary: r.summary || "",
      lastAt: Number(r.last_at || 0),
    }));
  }

  function upsertEntity({ name, kind = "topic", summary = "" }) {
    const clean = String(name || "").trim().slice(0, 28);
    if (clean.length < 2) return null;
    const id = `ent:${clean}`;
    const now = Date.now();
    db.prepare(`
      INSERT INTO entities (id, name, kind, mentions, summary, last_at)
      VALUES (?, ?, ?, 1, ?, ?)
      ON CONFLICT(name) DO UPDATE SET
        mentions = entities.mentions + 1,
        kind = COALESCE(NULLIF(excluded.kind, ''), entities.kind),
        summary = COALESCE(NULLIF(excluded.summary, ''), entities.summary),
        last_at = excluded.last_at
    `).run(id, clean, String(kind || "topic").slice(0, 20), String(summary || "").slice(0, 160), now);
    return { id, name: clean, kind, summary, lastAt: now };
  }

  /* ---------------- Token Usage Ledger ---------------- */

  function recordTokenUsage({ tier = "chat", role = "main", model = "", usage = null, fallbackPromptChars = 0, fallbackReplyChars = 0 }) {
    const now = Date.now();
    const day = toDayStr(now);
    const pTok = Number(usage?.prompt_tokens ?? Math.round(fallbackPromptChars / 1.8));
    const cTok = Number(usage?.completion_tokens ?? Math.round(fallbackReplyChars / 1.8));
    const tTok = Number(usage?.total_tokens ?? (pTok + cTok));
    db.prepare(`
      INSERT INTO token_ledger (at, day, tier, role, model, prompt_tokens, completion_tokens, total_tokens)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(now, day, String(tier), String(role), String(model || ""), pTok, cTok, tTok);
    return { promptTokens: pTok, completionTokens: cTok, totalTokens: tTok };
  }

  function getTodayTokenStats() {
    const day = toDayStr(Date.now());
    const rows = db.prepare(`
      SELECT tier, COUNT(*) AS calls, SUM(prompt_tokens) AS p, SUM(completion_tokens) AS c, SUM(total_tokens) AS t
      FROM token_ledger WHERE day = ?
      GROUP BY tier
    `).all(day);
    const byTier = {};
    let totalTokens = 0, totalCalls = 0;
    for (const r of rows) {
      const t = Number(r.t || 0);
      const calls = Number(r.calls || 0);
      byTier[r.tier] = { calls, prompt: Number(r.p || 0), completion: Number(r.c || 0), total: t };
      totalTokens += t;
      totalCalls += calls;
    }
    return { day, totalTokens, totalCalls, byTier };
  }

  function getUsageStats(range = "1d") {
    const now = Date.now();
    const d = new Date(now);
    const startToday = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    let sinceAt = startToday;
    if (range === "3d") sinceAt = now - 3 * 86400 * 1000;
    else if (range === "7d") sinceAt = now - 7 * 86400 * 1000;
    else if (range === "30d") sinceAt = now - 30 * 86400 * 1000;
    else if (range === "all") sinceAt = 0;

    const sumRow = db.prepare(`
      SELECT COUNT(*) AS calls, COALESCE(SUM(prompt_tokens),0) AS p, COALESCE(SUM(completion_tokens),0) AS c, COALESCE(SUM(total_tokens),0) AS t
      FROM token_ledger WHERE at >= ?
    `).get(sinceAt) || {};
    const totalCalls = Number(sumRow.calls || 0);
    const promptTokens = Number(sumRow.p || 0);
    const completionTokens = Number(sumRow.c || 0);
    const totalTokens = Number(sumRow.t || 0);
    const avgTokens = totalCalls > 0 ? Math.round(totalTokens / totalCalls) : 0;

    const byTier = db.prepare(`
      SELECT tier, COUNT(*) AS calls, SUM(prompt_tokens) AS p, SUM(completion_tokens) AS c, SUM(total_tokens) AS t
      FROM token_ledger WHERE at >= ?
      GROUP BY tier ORDER BY t DESC
    `).all(sinceAt).map((r) => ({
      tier: r.tier,
      calls: Number(r.calls || 0),
      prompt: Number(r.p || 0),
      completion: Number(r.c || 0),
      total: Number(r.t || 0),
    }));

    const byModel = db.prepare(`
      SELECT model, COUNT(*) AS calls, SUM(prompt_tokens) AS p, SUM(completion_tokens) AS c, SUM(total_tokens) AS t
      FROM token_ledger WHERE at >= ?
      GROUP BY model ORDER BY t DESC
    `).all(sinceAt).map((r) => ({
      model: r.model || "unknown",
      calls: Number(r.calls || 0),
      prompt: Number(r.p || 0),
      completion: Number(r.c || 0),
      total: Number(r.t || 0),
    }));

    const daily = db.prepare(`
      SELECT day, COUNT(*) AS calls, SUM(total_tokens) AS tokens
      FROM token_ledger WHERE at >= ?
      GROUP BY day ORDER BY day ASC LIMIT 31
    `).all(sinceAt).map((r) => ({ day: r.day, calls: Number(r.calls || 0), tokens: Number(r.tokens || 0) }));

    const recent = db.prepare(`
      SELECT at, day, tier, role, model, prompt_tokens AS prompt, completion_tokens AS completion, total_tokens AS total
      FROM token_ledger WHERE at >= ?
      ORDER BY at DESC LIMIT 40
    `).all(sinceAt).map((r) => ({
      at: Number(r.at || 0),
      day: r.day,
      tier: r.tier,
      role: r.role,
      model: r.model,
      prompt: Number(r.prompt || 0),
      completion: Number(r.completion || 0),
      total: Number(r.total || 0),
    }));

    return { range, sinceAt, totalTokens, promptTokens, completionTokens, totalCalls, avgTokens, byTier, byModel, daily, recent };
  }

  /* ---------------- Topic Living Dossiers & Non-Overwriting Segments ---------------- */

  function rowToTopic(r) {
    if (!r) return null;
    let keywords = [], decisions = [];
    try { keywords = JSON.parse(r.keywords || "[]"); } catch {}
    try { decisions = JSON.parse(r.decisions || "[]"); } catch {}
    return {
      tid: r.tid,
      title: r.title,
      keywords: Array.isArray(keywords) ? keywords : [],
      summary: r.summary || "",
      decisions: Array.isArray(decisions) ? decisions : [],
      turnCount: Number(r.turn_count || 0),
      pinned: Boolean(r.pinned),
      createdAt: Number(r.created_at || 0),
      lastAt: Number(r.last_at || 0),
    };
  }

  function listTopics(limit = 80) {
    return db.prepare("SELECT * FROM topic_dossiers ORDER BY pinned DESC, last_at DESC LIMIT ?").all(limit).map(rowToTopic);
  }

  function listTopicsInRange(startAt, endAt, limit = 4) {
    const s = Number(startAt || 0);
    const e = Number(endAt || Date.now());
    return db.prepare(`
      SELECT DISTINCT d.* FROM topic_dossiers d
      WHERE (d.last_at >= ? AND d.last_at <= ?)
         OR d.tid IN (SELECT DISTINCT tid FROM summary_segments WHERE end_at >= ? AND start_at <= ?)
      ORDER BY d.pinned DESC, d.last_at DESC
      LIMIT ?
    `).all(s, e, s, e, limit).map(rowToTopic);
  }

  function getTopic(tid) {
    return rowToTopic(db.prepare("SELECT * FROM topic_dossiers WHERE tid = ?").get(String(tid)));
  }

  function upsertTopic(t) {
    const now = Date.now();
    let vecBytes = null;
    if (Array.isArray(t.vec) && t.vec.length >= 8) {
      const f32 = normalizeFloat32(t.vec);
      vecBytes = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
    }
    const existing = getTopic(t.tid);
    if (existing) {
      db.prepare(`
        UPDATE topic_dossiers
        SET title = ?, keywords = ?, summary = ?, decisions = ?, turn_count = ?, last_at = ?, vec = COALESCE(?, vec)
        WHERE tid = ?
      `).run(
        String(t.title || existing.title).slice(0, 60),
        JSON.stringify(Array.isArray(t.keywords) ? t.keywords.slice(0, 12) : existing.keywords),
        String(t.summary ?? existing.summary).slice(0, 2400),
        JSON.stringify(Array.isArray(t.decisions) ? t.decisions.slice(0, 16) : existing.decisions),
        Number(t.turnCount ?? existing.turnCount),
        Number(t.lastAt || now),
        vecBytes,
        String(t.tid)
      );
    } else {
      db.prepare(`
        INSERT INTO topic_dossiers (tid, title, keywords, summary, decisions, turn_count, pinned, vec, created_at, last_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        String(t.tid),
        String(t.title || "未命名话题").slice(0, 60),
        JSON.stringify(Array.isArray(t.keywords) ? t.keywords.slice(0, 12) : []),
        String(t.summary || "").slice(0, 2400),
        JSON.stringify(Array.isArray(t.decisions) ? t.decisions.slice(0, 16) : []),
        Number(t.turnCount || 0),
        t.pinned ? 1 : 0,
        vecBytes,
        Number(t.createdAt || now),
        Number(t.lastAt || now)
      );
    }
    return getTopic(t.tid);
  }

  function setTopicPinned(tid, pinned) {
    db.prepare("UPDATE topic_dossiers SET pinned = ? WHERE tid = ?").run(pinned ? 1 : 0, String(tid));
    return getTopic(tid);
  }

  function deleteTopic(tid) {
    db.prepare("DELETE FROM topic_dossiers WHERE tid = ?").run(String(tid));
    db.prepare("DELETE FROM summary_segments WHERE tid = ?").run(String(tid));
    return { ok: true };
  }

  function mergeTopics(sourceTid, targetTid) {
    const src = getTopic(sourceTid);
    const dst = getTopic(targetTid);
    if (!src || !dst || src.tid === dst.tid) return null;
    const mergedKeywords = [...new Set([...(dst.keywords || []), ...(src.keywords || [])])].slice(0, 12);
    const mergedDecisions = [...new Set([...(dst.decisions || []), ...(src.decisions || [])])].slice(0, 16);
    const mergedSummary = [dst.summary, src.summary ? `【并入：${src.title}】${src.summary}` : ""]
      .filter(Boolean)
      .join("\n")
      .slice(0, 2400);
    const mergedTurns = Number(dst.turnCount || 0) + Number(src.turnCount || 0);
    const latestAt = Math.max(Number(dst.lastAt || 0), Number(src.lastAt || 0));
    db.prepare("UPDATE summary_segments SET tid = ? WHERE tid = ?").run(dst.tid, src.tid);
    const updated = upsertTopic({
      tid: dst.tid,
      title: dst.title,
      keywords: mergedKeywords,
      summary: mergedSummary,
      decisions: mergedDecisions,
      turnCount: mergedTurns,
      lastAt: latestAt,
    });
    db.prepare("DELETE FROM topic_dossiers WHERE tid = ?").run(src.tid);
    return updated;
  }

  function matchTopics({ query = "", queryVec = null, limit = 2 } = {}) {
    const rows = db.prepare("SELECT * FROM topic_dossiers ORDER BY pinned DESC, last_at DESC LIMIT 120").all();
    if (!rows.length) return [];
    const GENERIC_STOP = /(老婆|老公|主人|宝宝|亲爱的|大肥鱼|小鲸鱼|小柒|喜欢|想你|在吗|在呢|知道啦|知道|嗯嗯|哈哈|好的|好呀|陪我|吗|嘛|呀|呢|啦|哦|吧|啊)/g;
    const cleanedQuery = String(query || "").replace(GENERIC_STOP, " ").replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, "").trim();
    const pinnedOut = [];
    for (const r of rows) {
      const t = rowToTopic(r);
      if (t.pinned) pinnedOut.push({ ...t, score: 1.0, reason: "常驻挂载" });
    }
    if (cleanedQuery.length < 3) return pinnedOut.slice(0, 1);

    const qToks = tokenizeZh(cleanedQuery);
    const qF32 = (Array.isArray(queryVec) && queryVec.length >= 8) ? normalizeFloat32(queryVec) : null;
    const scored = [];
    for (const r of rows) {
      const t = rowToTopic(r);
      if (t.pinned) continue;
      const hay = `${t.title} ${(t.keywords || []).join(" ")} ${t.summary} ${(t.decisions || []).join(" ")}`;
      const kwSim = jaccardSim(qToks, tokenizeZh(hay));
      const cleanKws = (t.keywords || []).filter((k) => String(k || "").replace(GENERIC_STOP, "").trim().length >= 2);
      const cleanTitle = String(t.title || "").replace(GENERIC_STOP, "").trim();
      const titleHit = qToks.size && [...qToks].some((tk) => (cleanTitle && cleanTitle.toLowerCase().includes(tk)) || cleanKws.some((k) => String(k).toLowerCase().includes(tk))) ? 0.18 : 0;
      let vSim = 0;
      if (qF32 && r.vec) {
        const tf = blobToFloat32(r.vec);
        if (tf && tf.length === qF32.length) vSim = Math.max(0, dotFloat32(qF32, tf));
      }
      const score = vSim > 0 ? (0.55 * vSim + 0.45 * kwSim + titleHit) : (kwSim + titleHit);
      if (score >= 0.34 && (vSim >= 0.48 || (kwSim + titleHit) >= 0.34)) {
        scored.push({ ...t, score: +score.toFixed(3), reason: vSim > 0 ? "向量+语义唤醒" : "关键词唤醒" });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    const combined = [...pinnedOut.slice(0, 1), ...scored];
    return combined.slice(0, Math.max(limit, pinnedOut.length ? 1 : 0));
  }

  function listSegments({ tid = "", onlyUnmerged = false, limit = 60 } = {}) {
    const conds = [];
    const args = [];
    if (tid) { conds.push("tid = ?"); args.push(String(tid)); }
    if (onlyUnmerged) conds.push("merged = 0");
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    return db.prepare(`SELECT * FROM summary_segments ${where} ORDER BY end_at DESC LIMIT ?`).all(...args, limit).map((r) => ({
      sid: r.sid,
      tid: r.tid,
      startAt: Number(r.start_at || 0),
      endAt: Number(r.end_at || 0),
      eventCount: Number(r.event_count || 0),
      summary: r.summary || "",
      merged: Boolean(r.merged),
      createdAt: Number(r.created_at || 0),
    }));
  }

  function insertSegment(seg) {
    db.prepare(`
      INSERT OR IGNORE INTO summary_segments (sid, tid, start_at, end_at, event_count, summary, merged, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(seg.sid), String(seg.tid || ""), Number(seg.startAt || 0), Number(seg.endAt || 0),
      Number(seg.eventCount || 0), String(seg.summary || "").slice(0, 1200),
      seg.merged ? 1 : 0, Number(seg.createdAt || Date.now())
    );
    return seg;
  }

  function markSegmentsMerged(sids) {
    const stmt = db.prepare("UPDATE summary_segments SET merged = 1 WHERE sid = ?");
    for (const sid of sids || []) stmt.run(String(sid));
  }

  function getLastSegmentEndAt() {
    return Number(db.prepare("SELECT COALESCE(MAX(end_at), 0) AS m FROM summary_segments").get()?.m || 0);
  }

  function getEventsAfter(afterAt = 0, limit = 60) {
    return db.prepare("SELECT * FROM events WHERE tombstoned = 0 AND at > ? ORDER BY at ASC LIMIT ?").all(Number(afterAt || 0), limit).map(rowToEvent);
  }

  function checkpointAndOptimize() {
    const walPath = `${dbPath}-wal`;
    const fileLen = (p) => { try { return fs.existsSync(p) ? fs.statSync(p).size : 0; } catch { return 0; } };
    const beforeDbBytes = fileLen(dbPath);
    const beforeWalBytes = fileLen(walPath);
    try {
      db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      try { db.exec("PRAGMA wal_checkpoint(PASSIVE);"); } catch {}
    }
    try { db.exec("PRAGMA optimize;"); } catch {}
    return {
      ok: true,
      beforeDbBytes,
      beforeWalBytes,
      afterDbBytes: fileLen(dbPath),
      afterWalBytes: fileLen(walPath),
    };
  }

  function resetAllMemories() {
    db.exec(`
      DELETE FROM events;
      DELETE FROM events_fts;
      DELETE FROM vectors;
      DELETE FROM chapters;
      DELETE FROM entities;
      DELETE FROM topic_dossiers;
      DELETE FROM summary_segments;
    `);
    try { db.exec("PRAGMA wal_checkpoint(TRUNCATE);"); } catch {}
    try { db.exec("VACUUM;"); } catch {}
    return { ok: true, clearedAt: Date.now() };
  }

  return {
    dbPath,
    checkpointAndOptimize,
    resetAllMemories,
    migrateJsonlIfNeeded,
    insertEvent,
    getEventCount,
    getLastEvent,
    getRecentSessionEvents,
    getUnifiedRecentEvents,
    getBoundedActiveEvents,
    queryEvents,
    setTombstone,
    setPinned,
    purgeEvent,
    getCalendarDays,
    getEventsForDay,
    getEventsInRange,
    getActiveHourBuckets,
    pickMemorySpark,
    getEventsByIdsOrTimestamps,
    getDialogueTurnsForEvents,
    upsertVector,
    getVectorProgress,
    getVectorEngineStats,
    getUnvectorizedEvents,
    updateEventText,
    hybridSearch,
    listChapters,
    upsertChapter,
    searchChapters,
    listChaptersInRange,
    listEntities,
    upsertEntity,
    recordTokenUsage,
    getTodayTokenStats,
    getUsageStats,
    listTopics,
    listTopicsInRange,
    getTopic,
    upsertTopic,
    setTopicPinned,
    deleteTopic,
    mergeTopics,
    matchTopics,
    listSegments,
    insertSegment,
    markSegmentsMerged,
    getLastSegmentEndAt,
    getEventsAfter,
    close: () => { try { db.close(); } catch {} },
  };
}
