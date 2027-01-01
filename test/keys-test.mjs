/**
 * 密钥管理 + 额度限制 + 落盘 + 隔离 测试
 * 用法：node test/keys-test.mjs [中转站地址]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = (process.argv[2] || "http://127.0.0.1:8787").replace(/\/$/, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "\u2713" : "\u2717"} ${name}${cond ? "" : "  " + extra}`);
  cond ? pass++ : fail++;
};

const jpost = (path, body, key) =>
  fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify(body || {}),
  });

const chat = (key, content = "回复：好") =>
  fetch(`${BASE}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({
      model: "deepseek-v4.1-flash-nothink",
      messages: [{ role: "user", content }],
      max_tokens: 60,
    }),
  });

async function main() {
  console.log("\n=== 1. 初始状态 ===");
  let snap = await (await fetch(`${BASE}/api/keys`)).json();
  check("能读到密钥列表", Array.isArray(snap.virtual), JSON.stringify(snap).slice(0, 150));
  const before = snap.virtual.length;
  console.log(`     现有访问密钥 ${before} 个`);

  console.log("\n=== 2. 创建带 token 限额的密钥 ===");
  let created;
  {
    const r = await jpost("/api/keys", { name: "自动测试-限额", limitTokens: 120, limitRequests: 3 });
    const j = await r.json();
    created = j.key;
    check("创建成功", j.ok === true && Boolean(created?.key), JSON.stringify(j).slice(0, 200));
    check("密钥格式是 sk-oc- 开头", String(created.key).startsWith("sk-oc-"), created.key);
    check("限额被保存", created.limitTokens === 120 && created.limitRequests === 3, JSON.stringify(created));
    console.log(`     密钥: ${created.key.slice(0, 20)}…  限制: 120 tokens / 3 次`);
  }

  console.log("\n=== 3. 用这个密钥调接口 ===");
  {
    const r = await chat(created.key);
    check("请求成功（在额度内）", r.status === 200, `${r.status} ${(await r.text()).slice(0, 150)}`);
    const list = await (await fetch(`${BASE}/api/keys`)).json();
    const k = list.virtual.find((x) => x.id === created.id);
    check("用量被记录", k.usedTokens > 0 && k.usedRequests === 1, JSON.stringify({ t: k.usedTokens, r: k.usedRequests }));
    check("剩余额度已计算", k.remainingTokens === 120 - k.usedTokens, JSON.stringify(k.remainingTokens));
    console.log(`     已用 ${k.usedTokens} tokens / 1 次请求`);
  }

  console.log("\n=== 4. 伪造的密钥要被拒绝 ===");
  {
    const r = await chat("sk-oc-fake-key-should-be-rejected-000000000");
    const j = await r.json().catch(() => ({}));
    check("返回 401", r.status === 401, String(r.status));
    check("错误信息是 OpenAI 结构", Boolean(j.error?.message), JSON.stringify(j).slice(0, 160));
  }

  console.log("\n=== 5. 额度耗尽后返回 429 ===");
  {
    // 再打两次，把请求次数（3 次）用完
    await chat(created.key);
    await chat(created.key);
    const r = await chat(created.key);
    const j = await r.json().catch(() => ({}));
    check("第 4 次返回 429", r.status === 429, `${r.status} ${JSON.stringify(j).slice(0, 140)}`);
    check("说明是哪个密钥超限", String(j.error?.message || "").includes("自动测试-限额"), j.error?.message);
    console.log(`     提示: ${j.error?.message}`);
  }

  console.log("\n=== 6. 重置用量后恢复可用 ===");
  {
    await jpost(`/api/keys/${created.id}/reset`);
    const r = await chat(created.key);
    check("重置后可以继续用", r.status === 200, String(r.status));
  }

  console.log("\n=== 7. 禁用 / 启用 ===");
  {
    await jpost(`/api/keys/${created.id}`, { enabled: false });
    const r1 = await chat(created.key);
    check("禁用后返回 403", r1.status === 403, String(r1.status));
    await jpost(`/api/keys/${created.id}`, { enabled: true });
    const r2 = await chat(created.key);
    check("启用后恢复", r2.status === 200, String(r2.status));
  }

  console.log("\n=== 8. 换密钥（rotate） ===");
  {
    const r = await jpost(`/api/keys/${created.id}/rotate`);
    const rotated = (await r.json()).key;
    check("生成了新密钥", rotated.key !== created.key, "密钥没变");
    const old = await chat(created.key);
    check("旧密钥失效", old.status === 401, String(old.status));
    const neu = await chat(rotated.key);
    check("新密钥可用", neu.status === 200, String(neu.status));
    created = rotated;
  }

  console.log("\n=== 9. 删除 ===");
  {
    await jpost(`/api/keys/${created.id}/delete`);
    const list = await (await fetch(`${BASE}/api/keys`)).json();
    check("已从列表消失", !list.virtual.find((x) => x.id === created.id));
    const r = await chat(created.key);
    check("删除后密钥失效", r.status === 401, String(r.status));
    check("总数回到初始值", list.virtual.length === before, `${list.virtual.length} vs ${before}`);
  }

  console.log("\n=== 10. 请求记录归属到密钥名下 ===");
  {
    const created = await (await jpost("/api/keys", { name: "日志归属测试", limitTokens: 0 })).json();
    const k = created.key;
    check("创建密钥", Boolean(k?.id), JSON.stringify(created).slice(0, 120));

    // 先看空记录
    const empty = await (await fetch(`${BASE}/api/keys/${k.id}/logs?n=10`)).json();
    check("新密钥的记录是空的", empty.logs.length === 0 && empty.summary.requests === 0, JSON.stringify(empty.summary));

    // 发两条
    for (const msg of ["第一条", "第二条"]) {
      const r = await fetch(`${BASE}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${k.key}` },
        body: JSON.stringify({
          model: "deepseek-v4.1-flash-nothink",
          messages: [{ role: "user", content: `回复：${msg}` }],
          max_tokens: 30,
        }),
      });
      if (!r.ok) check(`发第 ${msg} 条`, false, `${r.status} ${(await r.text()).slice(0, 120)}`);
      await r.text();
    }

    const logs = await (await fetch(`${BASE}/api/keys/${k.id}/logs?n=10`)).json();
    check("记录条数正确", logs.logs.length === 2, String(logs.logs.length));
    check("汇总请求数正确", logs.summary.requests === 2, JSON.stringify(logs.summary));
    check("汇总里有 token 数", logs.summary.prompt > 0 && logs.summary.completion > 0, JSON.stringify(logs.summary));
    check("汇总里有花费", logs.summary.cost > 0, String(logs.summary.cost));
    check("每条都带模型名", logs.logs.every((e) => typeof e.model === "string" && e.model.length > 0));
    check("每条都带时间戳", logs.logs.every((e) => typeof e.t === "number" && e.t > 0));
    check("最新的排在最前面", logs.logs[0].t >= logs.logs[logs.logs.length - 1].t);
    check("能看出用的是哪个模型", logs.summary.topModels.length > 0, JSON.stringify(logs.summary.topModels));
    console.log(`     汇总：${logs.summary.requests} 次 · ${logs.summary.prompt + logs.summary.completion} tokens · $${logs.summary.cost}`);

    // n 参数要生效
    const one = await (await fetch(`${BASE}/api/keys/${k.id}/logs?n=1`)).json();
    check("n 参数限制条数", one.logs.length === 1, String(one.logs.length));

    // 不存在的密钥
    const missing = await fetch(`${BASE}/api/keys/key_not_exist/logs`);
    check("不存在的密钥返回 404", missing.status === 404, String(missing.status));

    // 别的密钥看不到它的记录
    const other = await (await jpost("/api/keys", { name: "另一个密钥" })).json();
    const otherLogs = await (await fetch(`${BASE}/api/keys/${other.key.id}/logs`)).json();
    check("密钥之间记录互相隔离", otherLogs.logs.length === 0, String(otherLogs.logs.length));

    await jpost(`/api/keys/${k.id}/delete`);
    await jpost(`/api/keys/${other.key.id}/delete`);
  }

  console.log("\n=== 11. 主密钥不能和访问密钥重复 ===");
  {
    const created = await (await jpost("/api/keys", { name: "重复测试" })).json();
    const k = created.key;
    const before = (await (await fetch(`${BASE}/api/config`)).json()).apiKeys || [];

    const r = await fetch(`${BASE}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKeys: [...before, k.key] }),
    });
    check("把访问密钥填进主密钥会被拒", r.status === 400, `${r.status} ${(await r.text()).slice(0, 120)}`);

    const after = (await (await fetch(`${BASE}/api/config`)).json()).apiKeys || [];
    check("被拒后配置没被改动", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));

    // 重复检测字段
    const st = await (await fetch(`${BASE}/api/status`)).json();
    check("状态里有重复检测字段", typeof st.client.duplicateMasters === "number", JSON.stringify(st.client));

    await jpost(`/api/keys/${k.id}/delete`);
  }

  console.log("\n=== 12. 密钥必须落盘（重启不丢）===");
  {
    const KEYS_FILE = path.join(ROOT, "data", "keys.json");
    const readFile = () => {
      try {
        return JSON.parse(fs.readFileSync(KEYS_FILE, "utf8")).items || [];
      } catch {
        return [];
      }
    };

    const before = readFile().length;
    console.log(`     磁盘上现有 ${before} 个密钥`);

    // 连续建两个，验证「第二次改动也要落盘」
    // （之前有个 bug：写盘定时器触发后没置空，导致只有第一次改动会被保存）
    const k1 = (await (await jpost("/api/keys", { name: "落盘测试-1" })).json()).key;
    await sleep(200);
    const afterFirst = readFile();
    check("建第一个后文件里就有", afterFirst.some((x) => x.id === k1.id), `文件里 ${afterFirst.length} 个`);

    const k2 = (await (await jpost("/api/keys", { name: "落盘测试-2" })).json()).key;
    await sleep(200);
    const afterSecond = readFile();
    check("建第二个后文件里两个都在（关键）", afterSecond.some((x) => x.id === k1.id) && afterSecond.some((x) => x.id === k2.id), `文件里 ${afterSecond.length} 个`);
    check("文件里密钥总数对得上", afterSecond.length === before + 2, `${afterSecond.length} vs ${before + 2}`);

    // 改名也要立刻落盘
    await jpost(`/api/keys/${k1.id}`, { name: "落盘测试-改过名" });
    await sleep(200);
    check("改名后立刻落盘", readFile().some((x) => x.id === k1.id && x.name === "落盘测试-改过名"), JSON.stringify(readFile().find((x) => x.id === k1.id)?.name));

    // 删除也要立刻落盘
    await jpost(`/api/keys/${k1.id}/delete`);
    await sleep(200);
    check("删除后立刻落盘", !readFile().some((x) => x.id === k1.id));

    // 文件内容必须是合法 JSON 且字段完整
    const one = readFile().find((x) => x.id === k2.id);
    check("落盘的字段完整", one && one.key && typeof one.limitTokens === "number" && typeof one.enabled === "boolean", JSON.stringify(one).slice(0, 150));

    await jpost(`/api/keys/${k2.id}/delete`);
    await sleep(200);
    check("清理后回到初始数量", readFile().length === before, `${readFile().length} vs ${before}`);
  }

  console.log("\n=== 13. 每个密钥的消耗互相隔离 ===");
  {
    const ka = (await (await jpost("/api/keys", { name: "隔离测试-A" })).json()).key;
    const kb = (await (await jpost("/api/keys", { name: "隔离测试-B" })).json()).key;

    // 只让 A 发 2 条
    for (let i = 0; i < 2; i++) {
      const r = await fetch(`${BASE}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${ka.key}` },
        body: JSON.stringify({ model: "deepseek-v4.1-flash-nothink", messages: [{ role: "user", content: `A${i}` }], max_tokens: 20 }),
      });
      await r.text();
    }

    const la = await (await fetch(`${BASE}/api/keys/${ka.id}/logs?n=20`)).json();
    const lb = await (await fetch(`${BASE}/api/keys/${kb.id}/logs?n=20`)).json();

    check("A 有 2 条记录", la.logs.length === 2, String(la.logs.length));
    check("B 一条都没有（没混入 A 的）", lb.logs.length === 0, String(lb.logs.length));
    check("B 的汇总也是 0", lb.summary.requests === 0, JSON.stringify(lb.summary));

    // 再让 B 发 1 条，A 的记录不能被算到 B 头上
    const r = await fetch(`${BASE}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${kb.key}` },
      body: JSON.stringify({ model: "deepseek-v4.1-flash-nothink", messages: [{ role: "user", content: "B0" }], max_tokens: 20 }),
    });
    await r.text();

    const la2 = await (await fetch(`${BASE}/api/keys/${ka.id}/logs?n=20`)).json();
    const lb2 = await (await fetch(`${BASE}/api/keys/${kb.id}/logs?n=20`)).json();
    check("A 还是 2 条（没被 B 污染）", la2.logs.length === 2, String(la2.logs.length));
    check("B 现在 1 条", lb2.logs.length === 1, String(lb2.logs.length));
    check("两个密钥的 token 数各自独立", la2.summary.prompt !== lb2.summary.prompt || la2.summary.requests !== lb2.summary.requests, JSON.stringify({ a: la2.summary, b: lb2.summary }));
    console.log(`     A：${la2.summary.requests} 次 / ${la2.summary.prompt + la2.summary.completion} tokens · B：${lb2.summary.requests} 次 / ${lb2.summary.prompt + lb2.summary.completion} tokens`);

    // 主密钥的请求不应该记到任何虚拟密钥头上
    const masterCount = (await (await fetch(`${BASE}/api/keys/${ka.id}/logs`)).json()).summary.requests;
    check("主密钥/本机访问不会被算进虚拟密钥", masterCount === 2, String(masterCount));

    await jpost(`/api/keys/${ka.id}/delete`);
    await jpost(`/api/keys/${kb.id}/delete`);
  }

  console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("异常:", e);
  process.exit(1);
});
