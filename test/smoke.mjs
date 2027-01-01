/**
 * 对着真实的 OpenCode Go 上游做冒烟测试（会消耗极少量额度）。
 * 用法：node test/smoke.mjs [relayBaseUrl]
 */
const BASE = process.argv[2] || "http://127.0.0.1:8787/v1";

let pass = 0;
let fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "\u2713" : "\u2717"} ${name} ${cond ? "" : extra}`);
  cond ? pass++ : fail++;
};

async function waitReady(tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${BASE.replace(/\/v1$/, "")}/health`);
      if (r.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("中转站没起来: " + BASE);
}

async function chat(model, stream, extra = {}) {
  const r = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: "你是一个中文助手，回答要非常简短。" },
        { role: "user", content: "用四个字回答：今天天气如何？" },
      ],
      max_tokens: 200,
      stream,
      ...extra,
    }),
  });
  return r;
}

async function main() {
  await waitReady();
  console.log(`中转站: ${BASE}\n`);

  console.log("[1] GET /v1/models");
  {
    const r = await fetch(`${BASE}/models`);
    const j = await r.json();
    check("200", r.status === 200, r.status);
    check(`返回 ${j.data?.length} 个模型`, (j.data?.length || 0) > 20);
  }

  for (const [model, stream, label] of [
    ["glm-5.3-flash", false, "chat 协议 / 非流式"],
    ["glm-5.3-flash", true, "chat 协议 / 流式"],
    ["deepseek-v4.1-flash", true, "chat 协议 / 流式（推理模型）"],
    ["claude-haiku-5-5", true, "messages 协议翻译 / 流式"],
    ["grok-4.7", true, "responses 协议翻译 / 流式"],
    ["grok-4.7", false, "responses 协议翻译 / 非流式"],
  ]) {
    console.log(`\n[${label}] ${model}`);
    const t0 = Date.now();
    try {
      const r = await chat(model, stream);
      if (r.status !== 200) {
        check("上游返回 200", false, `${r.status} ${(await r.text()).slice(0, 200)}`);
        continue;
      }
      if (!stream) {
        const j = await r.json();
        const c = j.choices?.[0]?.message?.content;
        const rc = j.choices?.[0]?.message?.reasoning_content;
        check("有文本返回", typeof c === "string" && c.length > 0, JSON.stringify(j).slice(0, 260));
        check("usage 存在", !!j.usage, JSON.stringify(j.usage));
        console.log(`      content: ${JSON.stringify(c)}${rc ? `\n      reasoning: ${JSON.stringify(rc.slice(0, 80))}...` : ""}`);
        console.log(`      usage: ${JSON.stringify(j.usage)}  用时 ${Date.now() - t0}ms`);
      } else {
        const raw = await r.text();
        let text = "";
        let reasoning = "";
        let done = false;
        for (const line of raw.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const p = line.slice(5).trim();
          if (p === "[DONE]") {
            done = true;
            continue;
          }
          try {
            const o = JSON.parse(p);
            const d = o.choices?.[0]?.delta || {};
            text += d.content || "";
            reasoning += d.reasoning_content || "";
          } catch {}
        }
        check("流式有文本或思考", text.length > 0 || reasoning.length > 0, JSON.stringify(text).slice(0, 120));
        check("以 [DONE] 结束", done, raw.slice(-120));
        console.log(`      content: ${JSON.stringify(text)}`);
        if (reasoning) console.log(`      reasoning(${reasoning.length}字): ${JSON.stringify(reasoning.slice(0, 70))}...`);
        console.log(`      用时 ${Date.now() - t0}ms`);
      }
    } catch (e) {
      check("请求成功", false, e.message);
    }
  }

  console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("冒烟测试异常:", e.message);
  process.exit(1);
});
