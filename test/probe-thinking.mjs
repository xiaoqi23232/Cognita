/** 探测能否关闭推理模型的 thinking（会消耗极少量额度） */
const BASE = process.argv[2] || "http://127.0.0.1:8787/v1";

const cases = [
  ["基线", {}],
  ["enable_thinking:false", { enable_thinking: false }],
  ["thinking:{type:disabled}", { thinking: { type: "disabled" } }],
  ["reasoning_effort:none", { reasoning_effort: "none" }],
  ["chat_template_kwargs", { chat_template_kwargs: { enable_thinking: false } }],
];

for (const model of ["deepseek-v4.1-flash", "glm-5.3-flash"]) {
  console.log(`\n===== ${model} =====`);
  for (const [name, extra] of cases) {
    try {
      const r = await fetch(`${BASE}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: "1+1=?" }],
          max_tokens: 300,
          ...extra,
        }),
      });
      if (!r.ok) {
        console.log(`  ${name.padEnd(26)} HTTP ${r.status} ${(await r.text()).slice(0, 120)}`);
        continue;
      }
      const j = await r.json();
      const m = j.choices?.[0]?.message || {};
      const rc = m.reasoning_content || "";
      console.log(
        `  ${name.padEnd(26)} content=${JSON.stringify((m.content || "").slice(0, 40))} reasoning_len=${rc.length}`
      );
    } catch (e) {
      console.log(`  ${name.padEnd(26)} ERR ${e.message}`);
    }
  }
}
