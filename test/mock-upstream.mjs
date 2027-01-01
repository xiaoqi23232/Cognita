/**
 * 自检用的假上游：实现 chat/completions、messages、responses 三种协议。
 * 用法：node test/mock-upstream.mjs [port]
 */
import http from "node:http";

const port = Number(process.argv[2] || 18787);

const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const uid = (p) => p + "-" + Math.random().toString(16).slice(2, 10);

let lastSeen = null;

async function body(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return { __raw: raw };
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  const b = req.method === "POST" ? await body(req) : null;

  if (p === "/ping") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (p === "/last") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(lastSeen));
  }

  const auth = req.headers.authorization || "";
  const session = req.headers["x-opencode-session"] || "";
  lastSeen = { path: p, auth, session, ua: req.headers["user-agent"], body: b };

  if (!auth.startsWith("Bearer ")) {
    res.writeHead(401, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: { message: "missing auth" } }));
  }
  if (auth === "Bearer BADKEY") {
    res.writeHead(401, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: { type: "server_error", message: "Upstream request failed: Invalid credential" } }));
  }

  if (p === "/models") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ object: "list", data: [{ id: "glm-5.2", object: "model" }, { id: "grok-4.7", object: "model" }] }));
  }

  /* Google 原生协议（Gemini） */
  const gem = /^\/models\/([^/:]+):(generateContent|streamGenerateContent)$/.exec(p);
  if (gem) {
    const [, gmodel, action] = gem;
    lastSeen = { path: p, auth, session, ua: req.headers["user-agent"], body: b, googleModel: gmodel };

    if (action === "streamGenerateContent") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      for (const piece of ["你好", "，", "世界"]) {
        res.write(sse({ responseId: "gem-mock", modelVersion: gmodel, candidates: [{ index: 0, content: { role: "model", parts: [{ text: piece }] } }] }));
        await sleep(10);
      }
      res.write(sse({ responseId: "gem-mock", modelVersion: gmodel, candidates: [{ index: 0, content: { parts: [{ text: "" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 3, totalTokenCount: 12 } }));
      return res.end();
    }

    res.writeHead(200, { "Content-Type": "application/json" });

    // 带了工具定义就返回一个 functionCall（并附带 thoughtSignature），
    // 用来验证中转站能不能把它翻译成 OpenAI 的 tool_calls 再原样送回上游。
    if (Array.isArray(b.tools) && b.tools.length) {
      return res.end(
        JSON.stringify({
          responseId: "gem-mock",
          modelVersion: gmodel,
          candidates: [
            {
              index: 0,
              content: {
                role: "model",
                parts: [{ functionCall: { name: "get_weather", args: { city: "杭州" } }, thoughtSignature: "SIG-TEST-123" }],
              },
              finishReason: "STOP",
            },
          ],
          usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 3, totalTokenCount: 12 },
        })
      );
    }

    return res.end(
      JSON.stringify({
        responseId: "gem-mock",
        modelVersion: gmodel,
        candidates: [{ index: 0, content: { role: "model", parts: [{ text: "你好，世界" }] }, finishReason: "STOP" }],
        usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 3, totalTokenCount: 12 },
      })
    );
  }

  if (p === "/chat/completions") {
    if (b?.stream) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      for (const piece of ["你好", "，", "世界"]) {
        res.write(sse({ id: "chatcmpl-mock", object: "chat.completion.chunk", created: 1, model: b.model, choices: [{ index: 0, delta: { content: piece }, finish_reason: null }] }));
        await sleep(10);
      }
      res.write(sse({ id: "chatcmpl-mock", object: "chat.completion.chunk", created: 1, model: b.model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 } }));
      res.write("data: [DONE]\n\n");
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(
      JSON.stringify({
        id: "chatcmpl-mock",
        object: "chat.completion",
        created: 1,
        model: b?.model,
        choices: [{ index: 0, message: { role: "assistant", content: "你好，世界" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 },
      })
    );
  }

  if (p === "/messages") {
    if (b?.stream) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const emit = (t, d) => res.write(`event: ${t}\ndata: ${JSON.stringify(d)}\n\n`);
      emit("message_start", { type: "message_start", message: { id: uid("msg"), usage: { input_tokens: 9, output_tokens: 0 } } });
      emit("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
      for (const piece of ["你好", "，", "世界"]) {
        emit("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: piece } });
        await sleep(10);
      }
      emit("content_block_stop", { type: "content_block_stop", index: 0 });
      emit("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 3 } });
      emit("message_stop", { type: "message_stop" });
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(
      JSON.stringify({
        id: uid("msg"),
        type: "message",
        role: "assistant",
        model: b?.model,
        content: [{ type: "text", text: "你好，世界" }],
        stop_reason: "end_turn",
        usage: { input_tokens: 9, output_tokens: 3 },
      })
    );
  }

  if (p === "/responses") {
    if (b?.stream) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const emit = (t, d) => res.write(`event: ${t}\ndata: ${JSON.stringify(d)}\n\n`);
      emit("response.created", { type: "response.created", response: { id: uid("resp") } });
      for (const piece of ["你好", "，", "世界"]) {
        emit("response.output_text.delta", { type: "response.output_text.delta", delta: piece });
        await sleep(10);
      }
      emit("response.completed", { type: "response.completed", response: { status: "completed", usage: { input_tokens: 5, output_tokens: 3, total_tokens: 8 } } });
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(
      JSON.stringify({
        id: uid("resp"),
        object: "response",
        status: "completed",
        model: b?.model,
        output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "你好，世界" }] }],
        usage: { input_tokens: 5, output_tokens: 3, total_tokens: 8 },
      })
    );
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: { message: "not found " + p } }));
});

server.listen(port, "127.0.0.1", () => console.log(`mock upstream on http://127.0.0.1:${port}`));
