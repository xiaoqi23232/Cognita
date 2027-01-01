/**
 * 测试网页上的「重启」与「停止」
 * 用法：node test/restart-test.mjs
 * 注意：会真的重启 / 停止中转站，最后自动恢复。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "http://127.0.0.1:8787";

let pass = 0;
let fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "\u2713" : "\u2717"} ${name}${cond ? "" : "  " + extra}`);
  cond ? pass++ : fail++;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function health(timeoutMs = 3000) {
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    const r = await fetch(`${BASE}/health`, { signal: ac.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

async function waitUp(maxMs = 40000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const h = await health();
    if (h) return { ok: true, ms: Date.now() - t0, info: h };
    await sleep(500);
  }
  return { ok: false, ms: Date.now() - t0 };
}

async function waitDown(maxMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    if (!(await health())) return { ok: true, ms: Date.now() - t0 };
    await sleep(400);
  }
  return { ok: false, ms: Date.now() - t0 };
}

async function main() {
  console.log("\n=== 0. 前置检查 ===");
  const h0 = await health();
  check("中转站在运行", Boolean(h0), "先启动中转站再跑这个测试");
  if (!h0) process.exit(1);
  check("被守护进程托管（supervised）", h0.supervised === true, JSON.stringify(h0));
  const startedAt0 = h0.startedAt;
  console.log(`     当前版本 ${h0.version}，已运行 ${h0.uptime}s，托管=${h0.supervised}`);

  console.log("\n=== 1. 点「重启」 ===");
  {
    const t0 = Date.now();
    const r = await fetch(`${BASE}/api/restart`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    check("接口返回 ok", r.ok && j.ok === true, `${r.status} ${JSON.stringify(j)}`);

    const down = await waitDown(25000);
    check("旧进程确实退出了", down.ok, `等待 ${down.ms}ms 仍未断开`);

    const up = await waitUp(45000);
    check("新进程起来了", up.ok, `等待 ${up.ms}ms 仍不可用`);
    check("是新进程（startedAt 变了）", up.ok && up.info.startedAt !== startedAt0, `${startedAt0} -> ${up.info?.startedAt}`);
    console.log(`     停机 ${down.ms}ms，恢复共耗时 ${Date.now() - t0}ms`);
  }

  console.log("\n=== 2. 重启后数据没丢 ===");
  {
    const keys = await (await fetch(`${BASE}/api/keys`)).json();
    const usage = await (await fetch(`${BASE}/api/usage`)).json();
    check("密钥列表可读", Array.isArray(keys.virtual));
    check("用量统计还在", typeof usage.windows.month.requests === "number", JSON.stringify(usage).slice(0, 120));
    console.log(`     本月请求数 ${usage.windows.month.requests}，密钥 ${keys.virtual.length} 个`);
  }

  console.log("\n=== 3. 点「停止」 ===");
  {
    const r = await fetch(`${BASE}/api/shutdown`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    check("接口返回 ok", r.ok && j.ok === true, `${r.status} ${JSON.stringify(j)}`);

    const down = await waitDown(20000);
    check("服务已停止", down.ok, `等待 ${down.ms}ms 仍在响应`);

    await sleep(4000);
    const still = await health();
    check("守护进程没有把它重新拉起来", !still, "被拉起来了，停止标记没生效");

    const marker = path.join(ROOT, "data", ".stopped");
    check("写入了停止标记 data/.stopped", fs.existsSync(marker), marker);
  }

  console.log("\n=== 4. 恢复运行 ===");
  {
    const marker = path.join(ROOT, "data", ".stopped");
    try {
      fs.rmSync(marker, { force: true });
    } catch {}
    spawn("wscript.exe", [path.join(ROOT, "hidden.vbs")], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    const up = await waitUp(45000);
    check("手动启动后恢复", up.ok, `等待 ${up.ms}ms`);
    if (up.ok) console.log(`     恢复耗时 ${up.ms}ms`);
  }

  console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("异常:", e);
  process.exit(1);
});
