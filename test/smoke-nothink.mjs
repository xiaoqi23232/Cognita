/** 验证「不思考」变体在真实上游的效果（消耗极少量额度） */
const BASE = process.argv[2] || "http://127.0.0.1:8787/v1";

async function ask(model, stream) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: "用一句中文介绍一下杭州。" }],
      max_tokens: 500,
      stream,
    }),
  });
  if (!r.ok) return { err: `${r.status} ${(await r.text()).slice(0, 160)}` };
  if (!stream) {
    const j = await r.json();
    const m = j.choices?.[0]?.message || {};
    return { content: m.content || "", reasoning: (m.reasoning_content || "").length, usage: j.usage, ms: Date.now() - t0 };
  }
  const raw = await r.text();
  let text = "";
  let reasoning = 0;
  for (const line of raw.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const p = line.slice(5).trim();
    if (!p || p === "[DONE]") continue;
    try {
      const o = JSON.parse(p);
      const d = o.choices?.[0]?.delta || {};
      text += d.content || "";
      reasoning += (d.reasoning_content || "").length;
    } catch {}
  }
  return { content: text, reasoning, ms: Date.now() - t0 };
}

for (const [model, stream] of [
  ["glm-5.3", false],
  ["glm-5.3-nothink", false],
  ["glm-5.3-nothink", true],
  ["deepseek-v4.1-flash-nothink", true],
  ["kimi-k2.7-code-nothink", false],
]) {
  const r = await ask(model, stream);
  if (r.err) {
    console.log(`✗ ${model.padEnd(28)} ${stream ? "流式" : "非流式"}  ${r.err}`);
    continue;
  }
  console.log(
    `✓ ${model.padEnd(28)} ${String(stream ? "流式" : "非流式").padEnd(4)} 正文${r.content.length}字 思考${r.reasoning}字 ${String(r.ms).padStart(6)}ms  ${JSON.stringify(r.content.slice(0, 60))}`
  );
}
