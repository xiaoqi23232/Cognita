/**
 * 多账户（多个 OpenCode Go 账户）相关测试
 * 用法：node test/accounts-test.mjs [中转站地址]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = (process.argv[2] || "http://127.0.0.1:8787").replace(/\/$/, "");

let pass = 0;
let fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "\u2713" : "\u2717"} ${name}${cond ? "" : "  " + extra}`);
  cond ? pass++ : fail++;
};

const jpost = (p, body) =>
  fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });

console.log("\n=== A. 账户列表接口 ===");
let accounts = [];
{
  const r = await fetch(`${BASE}/api/accounts`);
  const j = await r.json();
  accounts = j.accounts || [];
  check("接口可用", r.status === 200, String(r.status));
  check("返回账户数组", Array.isArray(j.accounts), typeof j.accounts);
  check("至少有一个账户", accounts.length >= 1, String(accounts.length));
  check("带健康度摘要", Boolean(j.health?.status), JSON.stringify(j.health).slice(0, 120));
  check("带冷却列表", Array.isArray(j.cooldowns), typeof j.cooldowns);

  for (const a of accounts) {
    check(
      `账户 ${a.label?.slice(0, 24)} 字段完整`,
      Boolean(a.id && a.kind && a.label && a.health) && typeof a.disabled === "boolean",
      JSON.stringify(a).slice(0, 160)
    );
  }

  const kinds = new Set(accounts.map((a) => a.kind));
  console.log(`     共 ${accounts.length} 个：${[...kinds].join(" / ")}`);
  for (const a of accounts) {
    console.log(`       ${a.health.padEnd(10)} ${a.label}${a.quota?.monthly ? `（本月 ${a.quota.monthly.percent}%）` : ""}`);
  }
}

console.log("\n=== B. 额度是按账户单独查的 ===");
{
  const withQuota = accounts.filter((a) => a.quota?.monthly);
  check("有账户拿到了额度", withQuota.length > 0, "（可能都需要重新查一次）");
  if (withQuota.length === 2) {
    const [a, b] = withQuota;
    check("两个账户的额度是独立字段（不是同一个对象）", a.quota !== b.quota);
  }
  // 没有 Go 订阅的账户应该拿不到额度
  const noQuota = accounts.filter((a) => !a.quota && a.health === "ok");
  if (noQuota.length) {
    console.log(`     有 ${noQuota.length} 个账户查不到额度（通常是没订阅）`);
  }
}

console.log("\n=== C. 停用 / 启用 ===");
{
  // 优先拿一个已经停用的，或者最后一个，避免动到主力账户
  const target = accounts.find((a) => a.disabled) || accounts[accounts.length - 1];
  check("找到可测试的账户", Boolean(target), "没有账户");
  if (target) {
    const wasDisabled = target.disabled;
    try {
      const r1 = await (await jpost("/api/accounts/disable", { id: target.id, disabled: true })).json();
      const after1 = (r1.accounts || []).find((a) => a.id === target.id);
      check("能停用", after1?.disabled === true, JSON.stringify(after1).slice(0, 120));
      check("停用后健康度变成 disabled", after1?.health === "disabled", String(after1?.health));

      const cfgNow = await (await fetch(`${BASE}/api/config`)).json();
      check("停用状态写进了配置", (cfgNow.auth?.disabledAccounts || []).includes(target.id), JSON.stringify(cfgNow.auth?.disabledAccounts));

      const r2 = await (await jpost("/api/accounts/disable", { id: target.id, disabled: false })).json();
      const after2 = (r2.accounts || []).find((a) => a.id === target.id);
      check("能重新启用", after2?.disabled === false, JSON.stringify(after2).slice(0, 120));

      const cfgAfter = await (await fetch(`${BASE}/api/config`)).json();
      check("启用后从配置里移除", !(cfgAfter.auth?.disabledAccounts || []).includes(target.id));
    } finally {
      // 无论如何都恢复原状
      if (wasDisabled) await jpost("/api/accounts/disable", { id: target.id, disabled: true });
    }
  }

  const bad = await jpost("/api/accounts/disable", { id: "not-a-real-id", disabled: true });
  check("非法 id 会被拒", bad.status === 400, String(bad.status));
}

console.log("\n=== D. 代码层面：多账户轮换与冷却 ===");
{
  const srv = fs.readFileSync(path.join(ROOT, "server.mjs"), "utf8");
  check("会读取所有桌面账户（不是只取第一个）", /this\.accounts = list\.filter/.test(srv));
  check("按账户+工作区去重", /\$\{c\.metadata\?\.accountID \|\| c\.id\}\|\$\{c\.metadata\?\.orgID/.test(srv));
  check("凭据池会遍历所有账户", /async \*candidates\(forceReload = false, \{ ignoreCooldown = false \}/.test(srv));
  check("有冷却机制", /markFailure\(cred, status, reason\)/.test(srv) && /cooldownOf\(/.test(srv));
  check("额度用尽冷却 5 分钟", /status === 429\) ms = transient \? 30_000 : 5 \* 60_000/.test(srv));
  check("没订阅冷却 1 小时", /status === 403\) ms = 60 \* 60_000/.test(srv));
  check("401 会先尝试续期再决定是否冷却", /await refreshDesktopCredential\(cred\.account\)/.test(srv));
  check("账户级 400（没订阅/地区）也会换账户", /res\.status === 400 && \/subscription\|entitlement\|region/.test(srv));
  check("全在冷却时会兜底重试一个", /if \(!yielded && skipped\.length && !ignoreCooldown\)/.test(srv));
  check("上游临时抽风会整轮重试一次", /transientOnly/.test(srv) && /setTimeout\(r, 800\)/.test(srv));
  check("停用的账户会被跳过", /isDisabled\(AuthManager\.credKey\(c\)\)/.test(srv));
  check("保活会遍历所有账户", /for \(const a of accts\)/.test(srv));
}

console.log("\n=== E. 服务仍然可用 ===");
{
  const key = await getAnyKey();
  if (!key) {
    console.log("     （没有可用访问密钥，跳过）");
  } else {
    let ok = 0;
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`${BASE}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: "deepseek-v4.1-flash-nothink", messages: [{ role: "user", content: "hi" }], max_tokens: 5 }),
      });
      if (r.ok) ok++;
      await r.text();
    }
    check("连发 3 条全部成功（多账户切换没把请求搞挂）", ok === 3, `成功 ${ok}/3`);
  }
}

async function getAnyKey() {
  const list = await (await fetch(`${BASE}/api/keys`)).json().catch(() => ({ virtual: [] }));
  const k = (list.virtual || []).find((x) => x.enabled);
  return k?.key || null;
}

console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
process.exit(fail ? 1 : 0);
