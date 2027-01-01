/**
 * 端到端自检：启动假上游 + 中转站，逐项校验。
 * 用法：node test/selftest.mjs
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");

const MOCK_PORT = 18787;
const RELAY_PORT = 18788;
const RELAY = `http://127.0.0.1:${RELAY_PORT}`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "oc-relay-test-"));
const cfgPath = path.join(tmp, "config.json");
fs.writeFileSync(
  cfgPath,
  JSON.stringify(
    {
      host: "127.0.0.1",
      port: RELAY_PORT,
      apiKeys: [],
      auth: { mode: "key" },
      upstream: {
        baseURL: `http://127.0.0.1:${MOCK_PORT}`,
        // 第一个 key 是坏的，用来验证自动切换
        keys: ["BADKEY", "TESTKEY"],
        userAgent: "opencode-go-relay/test",
        sessionMode: "hash",
      },
      aliases: { "gpt-4o": "glm-5.2" },
      models: {},
    },
    null,
    2
  )
);

const procs = [];
function launch(script, args = [], env = {}) {
  const p = spawn(process.execPath, [script, ...args], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  p.stdout.on("data", (d) => process.env.VERBOSE && process.stdout.write("[child] " + d));
  p.stderr.on("data", (d) => process.stderr.write("[child:err] " + d));
  procs.push(p);
  return p;
}

const cleanup = () => {
  for (const p of procs) {
    try {
      p.kill();
    } catch {}
  }
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {}
};
process.on("exit", cleanup);
process.on("SIGINT", () => process.exit(1));

async function waitReady(url, tries = 80) {
  for (let i = 0; i < tries; i++) {
    try {
      // 只要能连上就算就绪（有些端点未带鉴权会返回 401）
      await fetch(url);
      return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("服务未就绪: " + url);
}

let pass = 0;
let fail = 0;
function check(name, cond, extra = "") {
  if (cond) {
    pass++;
    console.log(`  \u2713 ${name}`);
  } else {
    fail++;
    console.log(`  \u2717 ${name} ${extra}`);
  }
}

async function collectSse(res) {
  const text = await res.text();
  const events = [];
  for (const line of text.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (payload === "[DONE]") {
      events.push({ done: true });
      continue;
    }
    try {
      events.push(JSON.parse(payload));
    } catch {}
  }
  return events;
}

const contentOf = (events) => events.map((e) => e?.choices?.[0]?.delta?.content || "").join("");

async function main() {
  launch(path.join(HERE, "mock-upstream.mjs"), [String(MOCK_PORT)]);
  await waitReady(`http://127.0.0.1:${MOCK_PORT}/ping`);

  launch(path.join(ROOT, "server.mjs"), [], {
    RELAY_CONFIG: cfgPath,
    RELAY_DATA_DIR: path.join(tmp, "data"),
    PORT: String(RELAY_PORT),
    RELAY_NO_BROWSER: "1",
  });
  await waitReady(`${RELAY}/health`);

  console.log("\n[1] GET /v1/models");
  {
    const r = await fetch(`${RELAY}/v1/models`);
    const j = await r.json();
    const ids = j.data.map((m) => m.id);
    check("返回 200", r.status === 200);
    check("包含 glm-5.2", ids.includes("glm-5.2"));
    check("包含 grok-4.7", ids.includes("grok-4.7"));
    const g = j.data.find((m) => m.id === "grok-4.7");
    check("grok-4.7 标记为 responses 协议", g?.route === "responses", JSON.stringify(g));
  }

  console.log("\n[2] /v1/chat/completions 非流式（chat 协议，含坏 key 自动切换）");
  {
    const r = await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "glm-5.2", messages: [{ role: "user", content: "hi" }] }),
    });
    const j = await r.json();
    check("返回 200", r.status === 200, JSON.stringify(j).slice(0, 200));
    check("内容正确", j.choices?.[0]?.message?.content === "你好，世界", JSON.stringify(j).slice(0, 200));
    check("usage 透传", j.usage?.total_tokens === 10);
  }

  console.log("\n[3] /v1/chat/completions 流式（chat 协议）");
  {
    const r = await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "glm-5.2", messages: [{ role: "user", content: "hi" }], stream: true }),
    });
    check("Content-Type 是 SSE", (r.headers.get("content-type") || "").includes("text/event-stream"));
    const evts = await collectSse(r);
    check("内容拼接正确", contentOf(evts) === "你好，世界", contentOf(evts));
    check("以 [DONE] 结尾", evts.at(-1)?.done === true);
  }

  console.log("\n[4] chat -> Anthropic 翻译（claude-haiku-5-5 流式）");
  {
    const r = await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "claude-haiku-5-5",
        messages: [
          { role: "system", content: "你是助手" },
          { role: "user", content: "hi" },
        ],
        max_tokens: 128,
        stream: true,
      }),
    });
    const evts = await collectSse(r);
    check("内容拼接正确", contentOf(evts) === "你好，世界", contentOf(evts));
    check("以 [DONE] 结尾", evts.at(-1)?.done === true);
    const fin = evts.find((e) => e.choices?.[0]?.finish_reason);
    check("finish_reason=stop", fin?.choices?.[0]?.finish_reason === "stop", JSON.stringify(fin));
  }

  console.log("\n[5] chat -> Anthropic 翻译（claude-haiku-5-5 非流式）");
  {
    const r = await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "claude-haiku-5-5", messages: [{ role: "user", content: "hi" }], max_tokens: 64 }),
    });
    const j = await r.json();
    check("内容正确", j.choices?.[0]?.message?.content === "你好，世界", JSON.stringify(j).slice(0, 200));
    check("usage 已换算", j.usage?.prompt_tokens === 9 && j.usage?.completion_tokens === 3, JSON.stringify(j.usage));
  }

  console.log("\n[6] chat -> Responses 翻译（grok-4.7 流式 / 非流式）");
  {
    const rs = await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "grok-4.7", messages: [{ role: "user", content: "hi" }], stream: true }),
    });
    const evts = await collectSse(rs);
    check("流式内容正确", contentOf(evts) === "你好，世界", contentOf(evts));
    check("流式以 [DONE] 结尾", evts.at(-1)?.done === true);

    const rn = await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "grok-4.7", messages: [{ role: "user", content: "hi" }] }),
    });
    const j = await rn.json();
    check("非流式内容正确", j.choices?.[0]?.message?.content === "你好，世界", JSON.stringify(j).slice(0, 200));
    check("非流式 usage 正确", j.usage?.total_tokens === 8, JSON.stringify(j.usage));
  }

  console.log("\n[7] /v1/messages 入口（Anthropic 协议 -> chat 模型）");
  {
    const r = await fetch(`${RELAY}/v1/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "glm-5.2", max_tokens: 64, messages: [{ role: "user", content: "hi" }] }),
    });
    const j = await r.json();
    check("Anthropic 响应结构", j.type === "message" && j.content?.[0]?.text === "你好，世界", JSON.stringify(j).slice(0, 200));
    check("usage 已换算", j.usage?.input_tokens === 7, JSON.stringify(j.usage));
  }

  console.log("\n[8] /v1/messages 入口（messages 协议直通）");
  {
    const r = await fetch(`${RELAY}/v1/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 64, messages: [{ role: "user", content: "hi" }], stream: true }),
    });
    const raw = await r.text();
    check("直通 SSE 含 text_delta", raw.includes("content_block_delta") && raw.includes("text_delta"), raw.slice(0, 160));
  }

  console.log("\n[9] /v1/responses 入口");
  {
    const r = await fetch(`${RELAY}/v1/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "glm-5.2", input: "hi" }),
    });
    const j = await r.json();
    check("Responses 响应结构", j.object === "response" && j.output_text === "你好，世界", JSON.stringify(j).slice(0, 200));

    const r2 = await fetch(`${RELAY}/v1/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "grok-4.7", input: "hi", stream: true }),
    });
    const raw = await r2.text();
    check("responses 协议直通", raw.includes("response.output_text.delta"), raw.slice(0, 160));
  }

  console.log("\n[10] x-opencode-session 生成规则");
  {
    const call = async (content) => {
      await fetch(`${RELAY}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "glm-5.2",
          messages: [
            { role: "system", content: "角色：小冉" },
            { role: "user", content },
          ],
        }),
      });
      const j = await (await fetch(`http://127.0.0.1:${MOCK_PORT}/last`)).json();
      return j.session;
    };
    const a = await call("第一次问候");
    const b = await call("第二次问候");
    check("同一角色/不同轮次 -> 同一 session", a === b && !!a, `${a} vs ${b}`);
    check("session 是 UUID 形状", /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/.test(a || ""), a);

    const r = await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-opencode-session": "custom-session-123" },
      body: JSON.stringify({ model: "glm-5.2", messages: [{ role: "user", content: "hi" }] }),
    });
    await r.json();
    const j = await (await fetch(`http://127.0.0.1:${MOCK_PORT}/last`)).json();
    check("客户端指定的 session 优先", j.session === "custom-session-123", j.session);
  }

  console.log("\n[11] 别名 / 关闭思考 / 错误处理");
  {
    const r = await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-4o", messages: [{ role: "user", content: "hi" }] }),
    });
    const j = await r.json();
    check("别名 gpt-4o 映射到 glm-5.2", j.model === "gpt-4o", JSON.stringify(j).slice(0, 120));

    const r404 = await fetch(`${RELAY}/v1/nope`, { method: "POST" });
    check("未知路径返回 404", r404.status === 404);
  }

  console.log("\n[12] -nothink 后缀与 x-relay-thinking 头");
  {
    const upstreamBody = async () => (await (await fetch(`http://127.0.0.1:${MOCK_PORT}/last`)).json()).body;

    await (
      await fetch(`${RELAY}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "glm-5.2-nothink", messages: [{ role: "user", content: "hi" }] }),
      })
    ).json();
    let b = await upstreamBody();
    check("后缀被剥离，模型名正确", b.model === "glm-5.2", b.model);
    check("注入了 reasoning_effort=none", b.reasoning_effort === "none", JSON.stringify(b).slice(0, 120));

    await (
      await fetch(`${RELAY}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "glm-5.2", messages: [{ role: "user", content: "hi" }] }),
      })
    ).json();
    b = await upstreamBody();
    check("默认不注入 reasoning_effort", b.reasoning_effort === undefined, JSON.stringify(b).slice(0, 120));

    await (
      await fetch(`${RELAY}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-relay-thinking": "off" },
        body: JSON.stringify({ model: "glm-5.2", messages: [{ role: "user", content: "hi" }] }),
      })
    ).json();
    b = await upstreamBody();
    check("请求头可以临时关闭思考", b.reasoning_effort === "none", JSON.stringify(b).slice(0, 120));

    const m = await (await fetch(`${RELAY}/v1/models`)).json();
    const ids = m.data.map((x) => x.id);
    check("/v1/models 不再产生 -nothink 变体", !ids.some((x) => x.endsWith("-nothink")), ids.filter((x) => x.endsWith("-nothink")).slice(0, 3).join(","));
    check("/v1/models 里保留基础模型 glm-5.3-flash", ids.includes("glm-5.3-flash"), "");

    /* ---- 思维强度：后缀 / 请求头 / 全局设置 ---- */
    const send = async (model, headers = {}) =>
      (
        await fetch(`${RELAY}/v1/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({ model, messages: [{ role: "user", content: "hi" }] }),
        })
      ).json();

    for (const [suffix, level] of [
      ["glm-5.2-think-low", "low"],
      ["glm-5.2-think-medium", "medium"],
      ["glm-5.2-think-high", "high"],
      ["glm-5.2-think-max", "max"],
    ]) {
      await send(suffix);
      b = await upstreamBody();
      check(`后缀 ${suffix} → reasoning_effort=${level}`, b.model === "glm-5.2" && b.reasoning_effort === level, JSON.stringify(b).slice(0, 100));
    }

    await send("glm-5.2", { "x-relay-thinking": "max" });
    b = await upstreamBody();
    check("请求头 x-relay-thinking:max 生效", b.reasoning_effort === "max", JSON.stringify(b).slice(0, 100));

    // 客户端自己传的 reasoning_effort 在「跟随客户端」模式下要原样保留
    await (
      await fetch(`${RELAY}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "glm-5.2", messages: [{ role: "user", content: "hi" }], reasoning_effort: "low" }),
      })
    ).json();
    b = await upstreamBody();
    check("客户端传的 reasoning_effort 原样转发", b.reasoning_effort === "low", JSON.stringify(b).slice(0, 100));

    // 全局设置 = 强制覆盖
    await fetch(`${RELAY}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ thinking: "high" }),
    });
    await new Promise((r) => setTimeout(r, 200));
    await send("glm-5.2");
    b = await upstreamBody();
    check("全局 thinking=high 会强制覆盖", b.reasoning_effort === "high", JSON.stringify(b).slice(0, 100));

    await fetch(`${RELAY}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ thinking: "auto" }),
    });
    await new Promise((r) => setTimeout(r, 200));
    await send("glm-5.2");
    b = await upstreamBody();
    check("恢复 auto 后不再注入", b.reasoning_effort === undefined, JSON.stringify(b).slice(0, 100));
  }

  console.log("\n[13] Gemini（Google 原生协议）翻译");
  {
    // 非流式
    const r = await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gemini-4-argon",
        messages: [
          { role: "system", content: "你是助手" },
          { role: "user", content: "hi" },
        ],
        max_tokens: 64,
      }),
    });
    const j = await r.json();
    check("非流式：返回 200", r.status === 200, JSON.stringify(j).slice(0, 200));
    check("非流式：内容正确", j.choices?.[0]?.message?.content === "你好，世界", JSON.stringify(j).slice(0, 200));
    check("非流式：usage 换算正确", j.usage?.prompt_tokens === 9 && j.usage?.completion_tokens === 3, JSON.stringify(j.usage));

    // 检查发给上游的请求体是不是 Google 格式
    const seen = await (await fetch(`http://127.0.0.1:${MOCK_PORT}/last`)).json();
    check("上游收到的是 Google 协议路径", /:generateContent/.test(seen.path), seen.path);
    check("请求体有 contents 数组", Array.isArray(seen.body?.contents), JSON.stringify(seen.body).slice(0, 150));
    check("system 转成了 systemInstruction", seen.body?.systemInstruction?.parts?.[0]?.text === "你是助手", JSON.stringify(seen.body?.systemInstruction));
    check("assistant/user 角色映射正确", seen.body?.contents?.[0]?.role === "user", JSON.stringify(seen.body?.contents));
    check("max_tokens 转成 generationConfig.maxOutputTokens", seen.body?.generationConfig?.maxOutputTokens === 64, JSON.stringify(seen.body?.generationConfig));

    // 流式
    const rs = await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gemini-4-argon", messages: [{ role: "user", content: "hi" }], stream: true }),
    });
    const evts = await collectSse(rs);
    check("流式：内容拼接正确", contentOf(evts) === "你好，世界", contentOf(evts));
    check("流式：以 [DONE] 结尾", evts.at(-1)?.done === true);
    const fin = evts.find((e) => e.choices?.[0]?.finish_reason);
    check("流式：finish_reason 正确", fin?.choices?.[0]?.finish_reason === "stop", JSON.stringify(fin));

    // 模型列表里应该标成 google 协议
    const m = await (await fetch(`${RELAY}/api/models`)).json();
    const g = m.data.find((x) => x.id === "gemini-4-argon");
    check("模型列表里标为 google 协议", g?.route === "google", JSON.stringify(g));

    /* ---- Gemini 工具调用（含 thoughtSignature 往返） ---- */
    const tools = [
      {
        type: "function",
        function: {
          name: "get_weather",
          description: "查询天气",
          parameters: { type: "object", properties: { city: { type: "string" } }, required: ["city"] },
        },
      },
    ];
    const tr = await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gemini-4-argon", messages: [{ role: "user", content: "杭州天气？" }], tools, max_tokens: 100 }),
    });
    const tj = await tr.json();
    const call = tj.choices?.[0]?.message?.tool_calls?.[0];
    check("Gemini：返回 tool_calls", Boolean(call), JSON.stringify(tj).slice(0, 200));
    check("Gemini：finish_reason=tool_calls", tj.choices?.[0]?.finish_reason === "tool_calls", String(tj.choices?.[0]?.finish_reason));
    check("Gemini：工具名正确", call?.function?.name === "get_weather", JSON.stringify(call));
    check("Gemini：id 编码了签名", String(call?.id || "").startsWith("fc_"), String(call?.id).slice(0, 20));

    // 检查发给上游的 tools 声明格式
    let seenG = await (await fetch(`http://127.0.0.1:${MOCK_PORT}/last`)).json();
    check("Gemini：tools 转成 functionDeclarations", Boolean(seenG.body?.tools?.[0]?.functionDeclarations?.length), JSON.stringify(seenG.body?.tools).slice(0, 150));

    // 把 assistant + 工具结果回传，验证 functionCall + thoughtSignature 被还原
    await fetch(`${RELAY}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gemini-4-argon",
        messages: [
          { role: "user", content: "杭州天气？" },
          { role: "assistant", content: "", tool_calls: [call] },
          { role: "tool", tool_call_id: call.id, content: JSON.stringify({ temp: "26C" }) },
        ],
        tools,
        max_tokens: 100,
      }),
    });
    seenG = await (await fetch(`http://127.0.0.1:${MOCK_PORT}/last`)).json();
    const modelTurn = (seenG.body?.contents || []).find((c) => c.role === "model");
    const fcPart = modelTurn?.parts?.find((x) => x.functionCall);
    check("Gemini：回传时还原 functionCall", fcPart?.functionCall?.name === "get_weather", JSON.stringify(modelTurn).slice(0, 200));
    check("Gemini：回传时带上 thoughtSignature", fcPart?.thoughtSignature === "SIG-TEST-123", JSON.stringify(fcPart).slice(0, 200));
    const toolTurn = (seenG.body?.contents || []).find((c) => c.parts?.some((x) => x.functionResponse));
    check("Gemini：工具结果转成 functionResponse", toolTurn?.parts?.[0]?.functionResponse?.name === "get_weather", JSON.stringify(toolTurn).slice(0, 200));
  }

  console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("自检异常:", e);
  process.exit(1);
});
