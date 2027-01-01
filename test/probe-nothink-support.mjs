/** 探测哪些模型接受 reasoning_effort:"none"（每个只花 1 token） */
const BASE = process.argv[2] || "http://127.0.0.1:8787/v1";

const models = [
  "glm-5.3", "glm-5.3-flash", "glm-5.2", "glm-5.1",
  "deepseek-v4.1-flash", "deepseek-v4-pro", "deepseek-v4-flash", "deepseek-flash",
  "kimi-k3", "kimi-k2.7-code", "kimi-k2.6",
  "minimax-m3", "minimax-m2.7", "minimax-m2.5",
  "qwen3.8-max", "qwen3.8-flash", "qwen3.7-max", "qwen3.7-plus", "qwen3.6-plus",
  "mimo-v2.6-pro", "mimo-v2.6-flash", "mimo-v2.5-pro", "mimo-v2.5",
  "longcat-2.0", "hy3", "hy4-preview", "space-bunny", "omen-alpha",
  "claude-haiku-5-5",
];

const accepted = [];
const rejected = [];

for (const model of models) {
  let verdict;
  try {
    const r = await fetch(`${BASE}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "hi" }],
        max_tokens: 1,
        reasoning_effort: "none",
        stream: false,
      }),
    });
    if (r.ok) verdict = "OK";
    else {
      const t = await r.text();
      verdict = /reasoning_effort|thinking/i.test(t) ? "REJECT" : "ERR:" + (JSON.parse(t).error?.message || t).slice(0, 70);
    }
  } catch (e) {
    verdict = "ERR " + e.message;
  }
  (verdict === "OK" ? accepted : rejected).push([model, verdict]);
  console.log(`  ${verdict === "OK" ? "\u2713 支持" : "\u2717 不支持"}  ${model.padEnd(24)} ${verdict === "OK" ? "" : verdict}`);
}

console.log("\n支持关闭思考的模型:");
console.log(JSON.stringify(accepted.map(([m]) => m)));
