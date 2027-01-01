/**
 * 凭据健康度 + 自动续期 相关测试
 * 用法：node test/auth-test.mjs [中转站地址]
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import os from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = (process.argv[2] || "http://127.0.0.1:8787").replace(/\/$/, "");

let pass = 0;
let fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "\u2713" : "\u2717"} ${name}${cond ? "" : "  " + extra}`);
  cond ? pass++ : fail++;
};

const DB = path.join(os.homedir(), ".local", "share", "opencode", "opencode.db");

console.log("\n=== A. 本地登录态的实际情况 ===");
{
  check("能找到 OpenCode 的数据库", fs.existsSync(DB), DB);
  if (fs.existsSync(DB)) {
    const db = new DatabaseSync(DB, { readOnly: true });
    const rows = db.prepare("SELECT id,label,value FROM credential WHERE integration_id='opencode'").all();
    db.close();
    const creds = rows.map((r) => JSON.parse(r.value));
    check("库里有登录凭据", creds.length > 0, String(creds.length));

    const now = Date.now();
    const maxDays = Math.max(...creds.map((c) => ((c.expires || 0) - now) / 86400000));
    check("至少有一个未过期的访问令牌", maxDays > 0, `最长剩余 ${maxDays.toFixed(1)} 天`);
    check("访问令牌有效期约 30 天", maxDays > 25 && maxDays <= 31, `${maxDays.toFixed(1)} 天`);
    check(
      "每个凭据都有刷新令牌（用来长期续期）",
      creds.every((c) => typeof c.refresh === "string" && c.refresh.startsWith("rt_")),
      creds.map((c) => c.refresh?.slice(0, 6)).join(",")
    );
    check(
      "凭据记着服务端地址（续期用）",
      creds.every((c) => typeof c.metadata?.server === "string" && c.metadata.server.startsWith("http")),
      JSON.stringify(creds[0]?.metadata?.server)
    );
  }
}

console.log("\n=== B. 续期接口的健壮性 ===");
{
  // 用一个假的刷新令牌打真实的续期接口，确认返回的是明确的错误而不是崩掉
  const r = await fetch("https://opencode.ai/console/auth/device/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: "rt_00000000-0000-0000-0000-000000000000", client_id: "opencode-cli" }),
    signal: AbortSignal.timeout(25000),
  });
  const t = await r.text();
  check("假刷新令牌会被服务端拒绝", r.status >= 400, `${r.status} ${t.slice(0, 100)}`);
  check("拒绝时也返回了可读的错误体", t.length > 0, "(空响应体)");
}

console.log("\n=== C. 中转站暴露的健康度 ===");
{
  const st = await (await fetch(`${BASE}/api/status`)).json();
  const h = st.auth.health;
  check("/api/status 带 auth.health", Boolean(h), JSON.stringify(st.auth).slice(0, 150));
  check(
    "状态值是预期之一",
    ["ok", "apikey", "expiring", "expired", "failed", "missing"].includes(h.status),
    String(h.status)
  );
  check("有给人看的说明文字", typeof h.message === "string" && h.message.length > 10, h.message);
  check("说明里讲清了要不要重新登录", /不需要重新登录|重新登录|自动续期/.test(h.message), h.message);
  console.log(`     当前：${h.status} — ${h.message}`);
}

console.log("\n=== D. 实时检查凭据能不能用 ===");
{
  const r = await (await fetch(`${BASE}/api/auth/check`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json();
  check("检查接口返回结果", typeof r.ok === "boolean", JSON.stringify(r).slice(0, 150));
  check("当前凭据可用", r.ok === true, r.error || "");
  check("告诉用户走的是哪个凭据", Boolean(r.label || r.kind), JSON.stringify({ label: r.label, kind: r.kind }));
  check("带了耗时", typeof r.ms === "number" && r.ms >= 0, String(r.ms));
  check("顺带返回健康度", Boolean(r.health?.status), JSON.stringify(r.health).slice(0, 100));
  console.log(`     走的是：${r.label}（${r.ms}ms）`);
}

console.log("\n=== E. 前端展示了健康度 ===");
{
  const js = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");
  check("有健康度徽标函数", /function authBadge/.test(js));
  check("总览页展示健康度", /authBadge\(s\.auth\.health\)/.test(js));
  check("总览页有「检查」按钮", /id="checkAuth"/.test(js));
  check("点检查会调 /api/auth/check", /api\("\/api\/auth\/check"/.test(js));
  check("异常时会用警告样式", /hint \$\{.*status === "ok".*\? "" : "warn"\}/.test(js) || /"warn"\}/.test(js));

  const css = fs.readFileSync(path.join(ROOT, "public", "app.css"), "utf8");
  check("有警告样式的提示框", /\.hint\.warn/.test(css));
}

console.log("\n=== F. 后台保活 ===");
{
  const srv = fs.readFileSync(path.join(ROOT, "server.mjs"), "utf8");
  check("有保活方法", /async keepAlive\(\)/.test(srv));
  check("剩余不足 2 天会提前续期", /leftMs < 2 \* 86400000/.test(srv));
  check("启动后会跑保活", /setTimeout\(\(\) => auth\.keepAlive\(\)/.test(srv));
  check("之后每 6 小时跑一次", /setInterval\(\(\) => auth\.keepAlive\(\), 6 \* 3600_000\)/.test(srv));
  check("刷新失败会去读库看看是不是桌面版刷过了", /刷新令牌是「一次一换」的/.test(srv) && /fresh\.access !== before/.test(srv));
  check("连续失败次数会被记录", /auth\.refreshFailures = \(auth\.refreshFailures \|\| 0\) \+ 1/.test(srv));
  check("刷新成功会清零失败计数", /auth\.refreshFailures = 0/.test(srv));
}

console.log("\n=== G. 没有任何限流机制（单人自用）===");
{
  const srv = fs.readFileSync(path.join(ROOT, "server.mjs"), "utf8");
  check("代码里没有爆破计数表", !/authFailures/.test(srv), "还残留 authFailures");
  check("没有限流检查函数", !/authThrottleCheck|noteAuthFailure|clearAuthFailure|throttleState/.test(srv), "还残留限流函数");
  check("没有 /api/security 接口", !/\/api\/security/.test(srv));
  check("明确注释了为什么不做限流", /不做任何失败次数统计 \/ 封禁 \/ 限流/.test(srv));

  const st = await (await fetch(`${BASE}/api/status`)).json();
  check("/api/status 里没有 security 字段了", !st.security, JSON.stringify(st.security));

  // 真的连打 100 次错误密钥，绝对不能出现 429
  let codes = new Set();
  for (let i = 0; i < 100; i++) {
    const r = await fetch(`${BASE}/v1/models`, { headers: { Authorization: `Bearer wrong-key-${i}` } });
    codes.add(r.status);
  }
  check("连打 100 次错误密钥，状态码始终只有 401", codes.size === 1 && codes.has(401), [...codes].join(","));
  console.log(`     连续 100 次错误密钥：只出现过 HTTP ${[...codes].join(", ")}`);

  const ok = await fetch(`${BASE}/v1/models`);
  check("无密钥访问依然是 401（不是被封）", ok.status === 401, String(ok.status));
  const body = await ok.json();
  check("错误提示仍然清楚", /密钥/.test(body.error?.message || ""), JSON.stringify(body).slice(0, 120));
}

console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
process.exit(fail ? 1 : 0);
