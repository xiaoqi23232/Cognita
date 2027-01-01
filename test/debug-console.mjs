const BASE = "http://127.0.0.1:8787";

async function call(model, opts = {}) {
  const r = await fetch(`${BASE}/api/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages: [{ role: "user", content: "用四个字回答：今天天气如何？" }], max_tokens: 400, ...opts }),
  });
  const j = await r.json();
  return j;
}

console.log("=== A. glm-5.3-flash 带/不带 nothink 后缀 ===");
for (const m of ["glm-5.3-flash", "glm-5.3-flash-nothink"]) {
  const j = await call(m);
  console.log(`  ${m.padEnd(26)} content=${JSON.stringify((j.content || "").slice(0, 24))} reasoning=${(j.reasoning || "").length} finish=${j.finish}`);
}

console.log("\n=== B. 直连中转站的 /v1/chat/completions，看请求体有没有 reasoning_effort ===");
// 用 mock 不行，这里直接看上游真实行为：比较 reasoning 长度
for (const m of ["glm-5.3-flash-nothink", "deepseek-v4.1-flash-nothink"]) {
  const j = await call(m);
  console.log(`  ${m.padEnd(28)} reasoning=${(j.reasoning || "").length}`);
}

console.log("\n=== C. usage 是否被记录（对比 /api/usage 前后） ===");
const before = await (await fetch(`${BASE}/api/usage`)).json();
console.log("  调用前 month.cost =", before.windows.month.cost, "requests =", before.windows.month.requests);
await call("deepseek-v4.1-flash-nothink");
const after = await (await fetch(`${BASE}/api/usage`)).json();
console.log("  调用后 month.cost =", after.windows.month.cost, "requests =", after.windows.month.requests);
console.log("  最新事件:", JSON.stringify(after.windows.month.models[0]));
