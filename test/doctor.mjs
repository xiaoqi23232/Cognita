/**
 * 一键体检：中转站 + OpenCode 凭据 + 酒馆配置
 * 用法：node test/doctor.mjs [酒馆目录]
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { DatabaseSync } from "node:sqlite";

const ST_DIR = process.argv[2] || "";
const PORT = process.env.RELAY_PORT || "8787";
const RELAY = `http://127.0.0.1:${PORT}`;

const g = "\x1b[32m";
const r = "\x1b[31m";
const y = "\x1b[33m";
const d = "\x1b[90m";
const z = "\x1b[0m";

let problems = [];

const ok = (m) => console.log(`  ${g}✔${z} ${m}`);
const bad = (m, fix) => {
  console.log(`  ${r}✘${z} ${m}`);
  if (fix) console.log(`     ${d}→ ${fix}${z}`);
  problems.push(m);
};
const warn = (m, fix) => {
  console.log(`  ${y}!${z} ${m}`);
  if (fix) console.log(`     ${d}→ ${fix}${z}`);
};
const head = (m) => console.log(`\n${m}`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, opt = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), opt.timeout || 20000);
  try {
    return await fetch(url, { ...opt, signal: ac.signal });
  } finally {
    clearTimeout(t);
  }
}

async function main() {
  console.log("\n================ OpenCode Go 中转站 · 体检 ================");

  /* ---------- 1. 中转站进程 ---------- */
  head("[1] 中转站是否在运行");
  let alive = false;
  try {
    const res = await get(`${RELAY}/health`, { timeout: 5000 });
    const j = await res.json();
    alive = true;
    ok(`${RELAY} 在线（v${j.version}，已运行 ${j.uptime} 秒）`);
  } catch {
    bad(
      `${RELAY} 连不上 —— 中转站没有运行`,
      '双击目录里的「start.cmd」，或运行「install-autostart.cmd」设为开机自启'
    );
  }

  /* ---------- 2. 模型列表 ---------- */
  head("[2] 模型列表接口（酒馆点「连接」时调用）");
  if (alive) {
    const t0 = Date.now();
    try {
      const res = await get(`${RELAY}/v1/models`);
      const j = await res.json();
      const ms = Date.now() - t0;
      ok(`GET /v1/models 返回 ${j.data.length} 个模型，用时 ${ms}ms`);
      const names = j.data.map((m) => m.id);
      ok(`包含常用模型：${["glm-5.2", "deepseek-v4.1-flash", "claude-haiku-5-5"].filter((n) => names.includes(n)).join(", ")}`);
      if (names.some((n) => n.endsWith("-nothink"))) ok(`包含 ${names.filter((n) => n.endsWith("-nothink")).length} 个「不思考」变体`);
    } catch (e) {
      bad(`GET /v1/models 失败: ${e.message}`);
    }
  } else {
    warn("中转站没运行，跳过");
  }

  /* ---------- 3. 凭据 ---------- */
  head("[3] OpenCode 凭据");
  const dbPath = path.join(os.homedir(), ".local", "share", "opencode", "opencode.db");
  if (!fs.existsSync(dbPath)) {
    bad(`找不到 ${dbPath}`, "打开一次 OpenCode 桌面版并登录账号");
  } else {
    let creds = [];
    try {
      const db = new DatabaseSync(dbPath, { readOnly: true });
      creds = db
        .prepare("SELECT value FROM credential WHERE integration_id='opencode'")
        .all()
        .map((x) => JSON.parse(x.value));
      db.close();
    } catch (e) {
      bad(`读取凭据失败: ${e.message}`);
    }
    if (!creds.length) {
      bad("没有已登录的 OpenCode 账号", "打开 OpenCode 桌面版，登录后在 /connect 里选 OpenCode Console");
    } else {
      const now = Date.now();
      const good = creds.filter((c) => c.expires > now);
      const best = creds.sort((a, b) => b.expires - a.expires)[0];
      ok(`找到 ${creds.length} 个账号凭据，${good.length} 个未过期`);
      console.log(`     ${d}账号: ${best.metadata?.email || "-"} / 工作区: ${best.metadata?.orgName || "-"}${z}`);
      console.log(`     ${d}到期: ${new Date(best.expires).toLocaleString()}${z}`);
      if (best.expires - now < 24 * 3600 * 1000) {
        warn("令牌快过期了，中转站会自动续期；若失败请打开一次 OpenCode 桌面版");
      }
    }
  }

  /* ---------- 4. 真实调用 ---------- */
  head("[4] 真实对话测试");
  if (alive) {
    const model = "deepseek-v4.1-flash-nothink";
    try {
      const t0 = Date.now();
      const res = await get(`${RELAY}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "只回复两个字：正常" }],
          max_tokens: 150,
        }),
        timeout: 90000,
      });
      const ms = Date.now() - t0;
      if (res.ok) {
        const j = await res.json();
        const text = j.choices?.[0]?.message?.content || "";
        if (text.trim()) {
          ok(`${model} 调用成功，用时 ${ms}ms`);
          console.log(`     ${d}回复: ${JSON.stringify(text)}${z}`);
        } else {
          warn(`${model} 有响应但没有正文（${ms}ms）`, "换个模型试试，或把 max_tokens 调大");
        }
      } else {
        const j = await res.json().catch(() => ({}));
        bad(`上游返回 ${res.status}: ${j.error?.message || ""}`, "检查账号是否有 Go 订阅、额度是否用完");
      }
    } catch (e) {
      bad(`请求失败: ${e.message}`);
    }
  } else {
    warn("中转站没运行，跳过");
  }

  /* ---------- 5. 酒馆配置 ---------- */
  head("[5] 酒馆（SillyTavern）配置");
  let stDir = ST_DIR;
  if (!stDir) {
    warn("没有传酒馆目录，跳过这项检查", "可以手动运行：node test/doctor.mjs \"F:\\你的酒馆目录\"");
  } else if (!fs.existsSync(stDir)) {
    warn(`目录不存在: ${stDir}`);
  } else {
    const sp = path.join(stDir, "data", "default-user", "settings.json");
    if (!fs.existsSync(sp)) {
      warn(`找不到 ${sp}`);
    } else {
      try {
        const s = JSON.parse(fs.readFileSync(sp, "utf8"));
        const o = s.oai_settings || {};
        if (o.chat_completion_source !== "custom") {
          bad(
            `聊天补全来源是「${o.chat_completion_source}」，不是「自定义(OpenAI兼容)」`,
            "酒馆 → API 连接 → 聊天补全来源选「自定义（OpenAI 兼容）」"
          );
        } else {
          ok("聊天补全来源 = 自定义（OpenAI 兼容）");
        }
        const url = String(o.custom_url || "");
        if (url.includes(`127.0.0.1:${PORT}`) || url.includes(`localhost:${PORT}`)) {
          ok(`端点正确: ${url}`);
        } else {
          bad(
            `端点是「${url}」，没有指向本中转站`,
            `改成  http://127.0.0.1:${PORT}/v1`
          );
        }
        const m = String(o.custom_model || "");
        if (!m) {
          warn("还没选模型", "点「连接」后从下拉框里选 glm-5.2 或 deepseek-v4.1-flash-nothink");
        } else if (m.includes("gpt") || m.includes("gemini") || m.includes("claude") || m.includes("bo+")) {
          warn(
            `当前模型名「${m}」看起来不是 OpenCode Go 的模型`,
            "点「连接」重新拉取列表，再选 glm-5.2 / deepseek-v4.1-flash-nothink 等"
          );
        } else {
          ok(`当前模型: ${m}`);
        }
      } catch (e) {
        warn(`解析酒馆配置失败: ${e.message}`);
      }
    }
  }

  /* ---------- 结论 ---------- */
  console.log("\n==========================================================");
  if (problems.length === 0) {
    console.log(`${g}一切正常，可以在酒馆里点「连接」然后开始聊天了。${z}`);
  } else {
    console.log(`${r}发现 ${problems.length} 个问题：${z}`);
    problems.forEach((p, i) => console.log(`  ${i + 1}. ${p}`));
  }
  console.log("==========================================================\n");
}

main().catch((e) => {
  console.error("体检脚本自身出错:", e);
  process.exit(1);
});
