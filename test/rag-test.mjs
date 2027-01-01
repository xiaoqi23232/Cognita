/**
 * 向量化（embedding）与重排（rerank）接口测试
 * OpenCode Go 本身没有这类模型，这里验证中转站的转发 / 兜底能力。
 * 用法：node test/rag-test.mjs [中转站地址]
 */
const BASE = (process.argv[2] || "http://127.0.0.1:8787").replace(/\/$/, "");

let pass = 0;
let fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "\u2713" : "\u2717"} ${name}${cond ? "" : "  " + extra}`);
  cond ? pass++ : fail++;
};

const jpost = (p, body, key) =>
  fetch(BASE + p, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify(body || {}),
  });

console.log("\n=== A. 探测本机 Ollama ===");
let ollamaOk = false;
{
  const r = await jpost("/api/extra/detect");
  const j = await r.json();
  ollamaOk = Boolean(j.ok);
  check("探测接口可用", r.status === 200, String(r.status));
  check("找到了本机 Ollama", j.ok === true, "没装 Ollama 的话这项会失败，但后面仍可用外部服务");
  if (j.ok) {
    check("识别出了向量化模型", j.ollama.models.length > 0, JSON.stringify(j.ollama.models));
    console.log(`     地址：${j.ollama.url}  模型：${j.ollama.models.join(", ")}`);
  }
}

console.log("\n=== B. 路由存在性（OpenCode Go 本身没有这些能力）===");
{
  const r = await fetch(`${BASE}/v1/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "x", input: "hi" }),
  });
  check("POST /v1/embeddings 路由存在（不是 404）", r.status !== 404, String(r.status));
  check("未带密钥会被拒（说明走了正常鉴权）", r.status === 401, String(r.status));

  const r2 = await fetch(`${BASE}/v1/rerank`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: "x", documents: ["a"] }),
  });
  check("POST /v1/rerank 路由存在", r2.status !== 404, String(r2.status));
  check("未带密钥会被拒", r2.status === 401, String(r2.status));
}

console.log("\n=== C. 带上密钥实测 ===");
const TEST_KEY_NAME = "RAG测试临时密钥";

/** 彻底清理：按名字前缀删掉所有测试密钥（含上次残留的） */
async function cleanupTestKeys() {
  const list = await (await fetch(`${BASE}/api/keys`)).json().catch(() => ({ virtual: [] }));
  const mine = (list.virtual || []).filter((x) => String(x.name).startsWith(TEST_KEY_NAME));
  for (const k of mine) {
    await jpost(`/api/keys/${k.id}/delete`).catch(() => {});
  }
  // 等一下让服务端把删除写盘
  if (mine.length) await new Promise((r) => setTimeout(r, 2500));
  return mine.length;
}

let tempKey = null;
try {
  const stale = await cleanupTestKeys();
  if (stale) console.log(`     （清掉了上次残留的 ${stale} 个测试密钥）`);

  const created = await (await jpost("/api/keys", { name: TEST_KEY_NAME })).json();
  tempKey = created.key?.key;
  check("创建了临时访问密钥", Boolean(tempKey), JSON.stringify(created).slice(0, 120));

  /* ---- embedding ---- */
  console.log("     —— 向量化 ——");
  const er = await jpost("/v1/embeddings", { input: ["今天天气真好", "股票大跌"] }, tempKey);
  const et = await er.text();
  let ej = null;
  try {
    ej = JSON.parse(et);
  } catch {}
  if (er.status === 200 && ej?.data) {
    check("返回了向量", ej.data.length === 2, JSON.stringify(ej).slice(0, 120));
    check("向量维度正常", (ej.data[0]?.embedding?.length || 0) > 100, String(ej.data[0]?.embedding?.length));
    check("是数字数组", typeof ej.data[0].embedding[0] === "number");
    console.log(`     维度：${ej.data[0].embedding.length}（模型：${ej.model || "自动选" }）`);
  } else {
    check("向量化可用", false, `${er.status} ${et.slice(0, 200)}`);
  }

  /* ---- rerank（用对话模型兜底打分）---- */
  console.log("     —— 重排（对话模型兜底）——");
  const rr = await jpost(
    "/v1/rerank",
    {
      query: "怎么养猫",
      documents: [
        "猫咪的日常喂养需要注意营养均衡，幼猫要吃幼猫粮。",
        "股票市场今天大幅下跌，投资者情绪低迷。",
        "养猫要定期打疫苗和驱虫，还要准备猫砂盆。",
        "今天天气晴朗，适合出门散步。",
      ],
      top_n: 4,
    },
    tempKey
  );
  const rt = await rr.text();
  let rj = null;
  try {
    rj = JSON.parse(rt);
  } catch {}
  if (rr.status === 200 && rj?.results) {
    check("返回了重排结果", rj.results.length > 0, JSON.stringify(rj).slice(0, 200));
    check("每条都带 relevance_score", rj.results.every((x) => typeof x.relevance_score === "number"), JSON.stringify(rj.results[0]));
    check("按相关性从高到低排序", rj.results.every((x, i) => i === 0 || rj.results[i - 1].relevance_score >= x.relevance_score));
    const top = rj.results[0];
    check("最相关的确实是养猫那条", /猫/.test(JSON.stringify(top.document)), JSON.stringify(top).slice(0, 150));
    console.log(`     排序后第一名：${JSON.stringify(top.document).slice(0, 60)}（得分 ${top.relevance_score.toFixed(2)}）`);
    if (rj.usage) console.log(`     消耗：${rj.usage.total_tokens} tokens（模型 ${rj.model}）`);
  } else {
    check("重排可用", false, `${rr.status} ${rt.slice(0, 250)}`);
  }

  /* ---- 重排参数校验 ---- */
  const bad = await jpost("/v1/rerank", { query: "", documents: [] }, tempKey);
  check("空参数会报错而不是崩", bad.status >= 400, String(bad.status));
} finally {
  // 无论成败都要收干净，别留垃圾密钥
  try {
    if (tempKey) {
      const list = await (await fetch(`${BASE}/api/keys`)).json();
      const k = list.virtual.find((x) => x.key === tempKey);
      if (k) await jpost(`/api/keys/${k.id}/delete`);
    }
    const removed = await cleanupTestKeys();
    const after = await (await fetch(`${BASE}/api/keys`)).json();
    const left = after.virtual.filter((x) => String(x.name).startsWith(TEST_KEY_NAME)).length;
    check("临时密钥已清理干净", left === 0, `还剩 ${left} 个`);
  } catch (e) {
    check("临时密钥已清理干净", false, e.message);
  }
}

console.log("\n=== D. 配置里的说明是对的 ===");
{
  const js = await (await fetch(`${BASE}/static/app.js`)).text();
  const srv = await (await fetch(`${BASE}/api/status`)).json();
  check("状态里带 extra 信息", Boolean(srv.extra), JSON.stringify(srv.extra).slice(0, 120));
  check("说清了 embedding 的来源", srv.extra?.embedding?.ollama || srv.extra?.embedding?.configured, JSON.stringify(srv.extra?.embedding));
  check("rerank 有模式字段", typeof srv.extra?.rerank?.mode === "string", String(srv.extra?.rerank?.mode));
}

console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
process.exit(fail ? 1 : 0);
