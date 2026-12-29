/**
 * 协议翻译层
 *   OpenAI Chat Completions  <->  Anthropic Messages
 *   OpenAI Chat Completions  <->  OpenAI Responses
 *
 * 上游 OpenCode Go 对不同模型提供不同的协议端点，这里负责在中间转换。
 */

const uid = (p) => p + "-" + Math.random().toString(16).slice(2, 12);
const now = () => Math.floor(Date.now() / 1000);

/* ------------------------------------------------------------------ */
/* 内容块工具                                                          */
/* ------------------------------------------------------------------ */

/** 把任意形态的 content 拍平成纯文本 */
export function flattenText(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return content == null ? "" : String(content);
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (!part || typeof part !== "object") return "";
      if (part.type === "text" || part.type === "input_text" || part.type === "output_text")
        return part.text ?? "";
      if (part.type === "image_url" || part.type === "input_image") return "[图片]";
      return "";
    })
    .join("");
}

/** data:image/png;base64,xxx -> { mediaType, data } */
function splitDataUrl(url) {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(url || "");
  if (!m) return null;
  return { mediaType: m[1], data: m[2] };
}

/* ------------------------------------------------------------------ */
/* OpenAI Chat  ->  Anthropic Messages                                 */
/* ------------------------------------------------------------------ */

export function chatToAnthropic(body) {
  const systemParts = [];
  const msgs = [];

  for (const m of body.messages || []) {
    const role = m.role === "developer" ? "system" : m.role;
    if (role === "system") {
      systemParts.push(flattenText(m.content));
      continue;
    }
    if (role === "tool" || role === "function") {
      msgs.push({ role: "user", content: flattenText(m.content) });
      continue;
    }
    if (role !== "user" && role !== "assistant") continue;

    const blocks = [];
    if (typeof m.content === "string") {
      blocks.push({ type: "text", text: m.content });
    } else if (Array.isArray(m.content)) {
      for (const p of m.content) {
        if (!p || typeof p !== "object") continue;
        if (p.type === "text") blocks.push({ type: "text", text: p.text ?? "" });
        else if (p.type === "image_url" && role === "user") {
          const url = typeof p.image_url === "string" ? p.image_url : p.image_url?.url;
          const d = splitDataUrl(url);
          if (d) blocks.push({ type: "image", source: { type: "base64", media_type: d.mediaType, data: d.data } });
          else if (url) blocks.push({ type: "image", source: { type: "url", url } });
        }
      }
    }
    if (!blocks.length) blocks.push({ type: "text", text: "" });
    msgs.push({ role, content: blocks });
  }

  // Anthropic 要求消息首尾必须是 user，且 user/assistant 交替
  const merged = [];
  for (const m of msgs) {
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.content = last.content.concat(m.content);
    else merged.push({ role: m.role, content: m.content.slice() });
  }
  if (!merged.length) merged.push({ role: "user", content: [{ type: "text", text: "" }] });
  if (merged[0].role !== "user") merged.unshift({ role: "user", content: [{ type: "text", text: "(continue)" }] });
  if (merged[merged.length - 1].role !== "user") merged.push({ role: "user", content: [{ type: "text", text: "(continue)" }] });

  const maxTokens = Number(body.max_completion_tokens || body.max_tokens);
  const out = {
    model: body.model,
    messages: merged,
    max_tokens: Number.isFinite(maxTokens) && maxTokens > 0 ? maxTokens : 4096,
    stream: !!body.stream,
  };
  if (systemParts.filter(Boolean).length) out.system = systemParts.filter(Boolean).join("\n\n");
  if (typeof body.temperature === "number") out.temperature = body.temperature;
  if (typeof body.top_p === "number") out.top_p = body.top_p;
  if (typeof body.top_k === "number") out.top_k = body.top_k;
  if (body.stop) out.stop_sequences = Array.isArray(body.stop) ? body.stop : [body.stop];
  if (Array.isArray(body.tools) && body.tools.length) {
    out.tools = body.tools
      .filter((t) => t?.type === "function" && t.function)
      .map((t) => ({
        name: t.function.name,
        description: t.function.description,
        input_schema: t.function.parameters || { type: "object", properties: {} },
      }));
    if (!out.tools.length) delete out.tools;
  }
  return out;
}

const STOP_MAP = { max_tokens: "length", end_turn: "stop", stop_sequence: "stop", tool_use: "tool_calls" };

export function anthropicToChat(json) {
  const text = (json.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("");
  const usage = json.usage || {};
  return {
    id: uid("chatcmpl"),
    object: "chat.completion",
    created: now(),
    model: json.model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: text },
        finish_reason: STOP_MAP[json.stop_reason] || "stop",
        logprobs: null,
      },
    ],
    usage: {
      prompt_tokens: usage.input_tokens || 0,
      completion_tokens: usage.output_tokens || 0,
      total_tokens: (usage.input_tokens || 0) + (usage.output_tokens || 0),
    },
  };
}

/** Anthropic SSE -> OpenAI SSE（返回 async generator，yield 字符串块） */
export function anthropicStreamToChat(model) {
  const id = uid("chatcmpl");
  let roleSent = false;
  let usage = { prompt_tokens: 0, completion_tokens: 0 };
  let finish = "stop";

  const head = () => {
    if (roleSent) return "";
    roleSent = true;
    return sse({ id, object: "chat.completion.chunk", created: now(), model, choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }] });
  };

  return {
    async *push(evt) {
      const t = evt?.type;
      if (t === "message_start") {
        usage.prompt_tokens = evt.message?.usage?.input_tokens || 0;
        yield head();
      } else if (t === "content_block_delta") {
        const d = evt.delta || {};
        const piece = d.type === "text_delta" ? d.text : d.type === "thinking_delta" ? d.thinking : "";
        if (piece) {
          const h = head();
          if (h) yield h;
          yield sse({ id, object: "chat.completion.chunk", created: now(), model, choices: [{ index: 0, delta: { content: piece }, finish_reason: null }] });
        }
      } else if (t === "message_delta") {
        if (evt.delta?.stop_reason) finish = STOP_MAP[evt.delta.stop_reason] || "stop";
        if (evt.usage?.output_tokens) usage.completion_tokens = evt.usage.output_tokens;
      } else if (t === "message_stop") {
        const h = head();
        if (h) yield h;
        yield sse({ id, object: "chat.completion.chunk", created: now(), model, choices: [{ index: 0, delta: {}, finish_reason: finish }] });
      }
    },
    result: () => ({
      ...usage,
      total_tokens: (usage.prompt_tokens || 0) + (usage.completion_tokens || 0),
    }),
  };
}

/* ------------------------------------------------------------------ */
/* OpenAI Chat  ->  OpenAI Responses                                   */
/* ------------------------------------------------------------------ */

export function chatToResponses(body) {
  const instructions = [];
  const input = [];
  for (const m of body.messages || []) {
    const role = m.role === "developer" ? "system" : m.role;
    if (role === "system") {
      instructions.push(flattenText(m.content));
      continue;
    }
    if (role === "tool" || role === "function") {
      input.push({ role: "user", content: [{ type: "input_text", text: flattenText(m.content) }] });
      continue;
    }
    if (role !== "user" && role !== "assistant") continue;
    const parts = [];
    if (typeof m.content === "string") {
      parts.push({ type: role === "assistant" ? "output_text" : "input_text", text: m.content });
    } else if (Array.isArray(m.content)) {
      for (const p of m.content) {
        if (!p || typeof p !== "object") continue;
        if (p.type === "text") parts.push({ type: role === "assistant" ? "output_text" : "input_text", text: p.text ?? "" });
        else if (p.type === "image_url") {
          const url = typeof p.image_url === "string" ? p.image_url : p.image_url?.url;
          if (url) parts.push({ type: "input_image", image_url: url });
        }
      }
    }
    if (!parts.length) parts.push({ type: role === "assistant" ? "output_text" : "input_text", text: "" });
    input.push({ role, content: parts });
  }

  const out = { model: body.model, input, stream: !!body.stream };
  if (instructions.filter(Boolean).length) out.instructions = instructions.filter(Boolean).join("\n\n");
  const maxOut = Number(body.max_completion_tokens || body.max_tokens);
  if (Number.isFinite(maxOut) && maxOut > 0) out.max_output_tokens = maxOut;
  if (typeof body.temperature === "number") out.temperature = body.temperature;
  if (typeof body.top_p === "number") out.top_p = body.top_p;
  return out;
}

function responsesTextOf(json) {
  const chunks = [];
  for (const item of json.output || []) {
    if (item.type !== "message") continue;
    for (const c of item.content || []) {
      if (c.type === "output_text" && c.text) chunks.push(c.text);
      else if (c.type === "refusal" && c.refusal) chunks.push(c.refusal);
    }
  }
  if (!chunks.length && typeof json.output_text === "string") chunks.push(json.output_text);
  return chunks.join("");
}

export function responsesToChat(json) {
  const u = json.usage || {};
  return {
    id: json.id || uid("chatcmpl"),
    object: "chat.completion",
    created: json.created_at || now(),
    model: json.model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: responsesTextOf(json) },
        finish_reason: json.status === "incomplete" ? "length" : "stop",
        logprobs: null,
      },
    ],
    usage: {
      prompt_tokens: u.input_tokens || 0,
      completion_tokens: u.output_tokens || 0,
      total_tokens: u.total_tokens || (u.input_tokens || 0) + (u.output_tokens || 0),
    },
  };
}

/** Responses SSE -> OpenAI SSE */
export function responsesStreamToChat(model) {
  const id = uid("chatcmpl");
  let roleSent = false;
  let usage = { prompt_tokens: 0, completion_tokens: 0 };
  let finish = "stop";

  const head = () => {
    if (roleSent) return "";
    roleSent = true;
    return sse({ id, object: "chat.completion.chunk", created: now(), model, choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }] });
  };

  return {
    async *push(evt) {
      const t = evt?.type;
      if (t === "response.output_text.delta") {
        const h = head();
        if (h) yield h;
        if (evt.delta) yield sse({ id, object: "chat.completion.chunk", created: now(), model, choices: [{ index: 0, delta: { content: evt.delta }, finish_reason: null }] });
      } else if (t === "response.completed" || t === "response.incomplete") {
        const r = evt.response || {};
        const u = r.usage || {};
        usage = {
          prompt_tokens: u.input_tokens || 0,
          completion_tokens: u.output_tokens || 0,
        };
        if (r.status === "incomplete" || r.incomplete_details?.reason === "max_output_tokens") finish = "length";
        const h = head();
        if (h) yield h;
        yield sse({ id, object: "chat.completion.chunk", created: now(), model, choices: [{ index: 0, delta: {}, finish_reason: finish }] });
      } else if (t === "response.failed") {
        const msg = evt.response?.error?.message || "upstream response failed";
        throw new Error(msg);
      }
    },
    result: () => ({
      ...usage,
      total_tokens: (usage.prompt_tokens || 0) + (usage.completion_tokens || 0),
    }),
  };
}

/* ------------------------------------------------------------------ */
/* 反向：Anthropic / Responses 请求 -> OpenAI Chat                     */
/* ------------------------------------------------------------------ */

export function anthropicRequestToChat(body) {
  const messages = [];
  const sys = flattenText(body.system);
  if (sys) messages.push({ role: "system", content: sys });
  for (const m of body.messages || []) {
    const role = m.role === "assistant" ? "assistant" : "user";
    const content = Array.isArray(m.content) ? m.content : [{ type: "text", text: String(m.content ?? "") }];
    const parts = [];
    for (const c of content) {
      if (!c || typeof c !== "object") continue;
      if (c.type === "text") parts.push({ type: "text", text: c.text ?? "" });
      else if (c.type === "image" && c.source) {
        if (c.source.type === "base64") parts.push({ type: "image_url", image_url: { url: `data:${c.source.media_type};base64,${c.source.data}` } });
        else if (c.source.url) parts.push({ type: "image_url", image_url: { url: c.source.url } });
      } else if (c.type === "tool_result") parts.push({ type: "text", text: flattenText(c.content) });
    }
    messages.push({ role, content: parts.length ? parts : [{ type: "text", text: "" }] });
  }
  const out = {
    model: body.model,
    messages,
    max_tokens: Number(body.max_tokens) > 0 ? Number(body.max_tokens) : 4096,
    stream: !!body.stream,
  };
  if (typeof body.temperature === "number") out.temperature = body.temperature;
  if (typeof body.top_p === "number") out.top_p = body.top_p;
  if (body.stop_sequences) out.stop = body.stop_sequences;
  if (Array.isArray(body.tools) && body.tools.length) {
    out.tools = body.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
  }
  return out;
}

export function chatToAnthropicResponse(json, fallbackModel) {
  const c = json.choices?.[0] || {};
  const u = json.usage || {};
  return {
    id: json.id || uid("msg"),
    type: "message",
    role: "assistant",
    model: json.model || fallbackModel,
    content: [{ type: "text", text: c.message?.content ?? "" }],
    stop_reason: c.finish_reason === "length" ? "max_tokens" : "end_turn",
    stop_sequence: null,
    usage: { input_tokens: u.prompt_tokens || 0, output_tokens: u.completion_tokens || 0 },
  };
}

export function chatStreamToAnthropic(model) {
  const id = uid("msg");
  let started = false;
  let usage = { input_tokens: 0, output_tokens: 0 };
  const emit = (type, data) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;

  return {
    async *push(evt) {
      const t = evt?.type;
      if (t === "message_start") {
        started = true;
        usage.input_tokens = evt.message?.usage?.input_tokens || 0;
        yield emit("message_start", evt);
      } else if (t === "content_block_delta") {
        const piece = evt.delta?.type === "text_delta" ? evt.delta.text : "";
        if (piece) {
          if (!started) {
            started = true;
            yield emit("message_start", { type: "message_start", message: { id, type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage } });
            yield emit("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
          }
          yield emit("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: piece } });
        }
      } else if (t === "message_delta") {
        if (evt.usage?.output_tokens) usage.output_tokens = evt.usage.output_tokens;
        yield emit("message_delta", { type: "message_delta", delta: { stop_reason: evt.delta?.stop_reason || "end_turn", stop_sequence: null }, usage });
      } else if (t === "message_stop") {
        yield emit("content_block_stop", { type: "content_block_stop", index: 0 });
        yield emit("message_stop", { type: "message_stop" });
      }
    },
    result: () => usage,
  };
}

/* ------------------------------------------------------------------ */
/* OpenAI Chat  <->  Google Generative Language（Gemini）              */
/* ------------------------------------------------------------------ */

export function chatToGoogle(body) {
  const sys = [];
  const contents = [];

  for (const m of body.messages || []) {
    const role = m.role === "developer" ? "system" : m.role;
    if (role === "system") {
      sys.push(flattenText(m.content));
      continue;
    }
    if (role === "tool" || role === "function") {
      // 工具返回：Google 要求包成 functionResponse，并且要带函数名
      const raw = flattenText(m.content);
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        payload = { result: raw };
      }
      const name = m.name || m.tool_name || decodeFcId(m.tool_call_id)?.n || m.tool_call_id || "tool";
      contents.push({ role: "user", parts: [{ functionResponse: { name, response: payload } }] });
      continue;
    }
    if (role !== "user" && role !== "assistant") continue;

    // 助手发起过工具调用：要还原成 functionCall，否则模型不知道自己调过什么
    if (role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length) {
      const parts = [];
      if (m.content) parts.push({ text: flattenText(m.content) });
      for (const tc of m.tool_calls) {
        let args = {};
        try {
          args = JSON.parse(tc.function?.arguments || "{}");
        } catch {
          args = { _raw: tc.function?.arguments || "" };
        }
        const meta = decodeFcId(tc.id);
        const part = { functionCall: { name: tc.function?.name || meta?.n, args } };
        if (meta?.s) part.thoughtSignature = meta.s;
        parts.push(part);
      }
      contents.push({ role: "model", parts });
      continue;
    }

    const parts = [];
    if (typeof m.content === "string") {
      parts.push({ text: m.content });
    } else if (Array.isArray(m.content)) {
      for (const p of m.content) {
        if (!p || typeof p !== "object") continue;
        if (p.type === "text") parts.push({ text: p.text ?? "" });
        else if (p.type === "image_url") {
          const url = typeof p.image_url === "string" ? p.image_url : p.image_url?.url;
          const d = splitDataUrl(url);
          if (d) parts.push({ inlineData: { mimeType: d.mediaType, data: d.data } });
          else if (url) parts.push({ fileData: { fileUri: url } });
        }
      }
    }
    if (!parts.length) parts.push({ text: "" });
    contents.push({ role: role === "assistant" ? "model" : "user", parts });
  }
  if (!contents.length) contents.push({ role: "user", parts: [{ text: "" }] });

  const gen = {};
  const maxOut = Number(body.max_completion_tokens || body.max_tokens);
  if (Number.isFinite(maxOut) && maxOut > 0) gen.maxOutputTokens = maxOut;
  if (typeof body.temperature === "number") gen.temperature = body.temperature;
  if (typeof body.top_p === "number") gen.topP = body.top_p;
  if (body.stop) gen.stopSequences = Array.isArray(body.stop) ? body.stop : [body.stop];

  const out = { contents };
  const sysText = sys.filter(Boolean).join("\n\n");
  if (sysText) out.systemInstruction = { parts: [{ text: sysText }] };
  if (Object.keys(gen).length) out.generationConfig = gen;

  // 工具调用：OpenAI tools -> Google functionDeclarations
  const decls = (Array.isArray(body.tools) ? body.tools : [])
    .filter((t) => t && t.type === "function" && t.function?.name)
    .map((t) => {
      const d = { name: t.function.name };
      if (t.function.description) d.description = t.function.description;
      if (t.function.parameters) d.parameters = t.function.parameters;
      return d;
    });
  if (decls.length) {
    out.tools = [{ functionDeclarations: decls }];
    if (body.tool_choice === "none") out.toolConfig = { functionCallingConfig: { mode: "NONE" } };
    else if (body.tool_choice === "required") out.toolConfig = { functionCallingConfig: { mode: "ANY" } };
    else out.toolConfig = { functionCallingConfig: { mode: "AUTO" } };
  }

  return out;
}

/** Google 的 functionCall part -> OpenAI tool_calls
 *  Gemini 要求回传时带上原来的 thoughtSignature，否则会报
 *  "Function call is missing a thought_signature"。
 *  OpenAI 的 tool_calls 没地方放它，于是把「函数名 + 签名」编码进 id 里，
 *  客户端原样回传 assistant 消息时就能还原。
 */
function encodeFcId(name, signature) {
  const payload = JSON.stringify({ n: name, s: signature || null });
  return "fc_" + Buffer.from(payload, "utf8").toString("base64url");
}

function decodeFcId(id) {
  const s = String(id || "");
  if (!s.startsWith("fc_")) return null;
  try {
    return JSON.parse(Buffer.from(s.slice(3), "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function googleToolCalls(parts) {
  const calls = (parts || [])
    .filter((p) => p && (p.functionCall || p.function_call))
    .map((p, i) => {
      const fc = p.functionCall || p.function_call;
      const sig = p.thoughtSignature || p.thought_signature || fc.thoughtSignature || fc.thought_signature || null;
      return {
        id: encodeFcId(fc.name, sig) || `call_${i}_${Math.random().toString(36).slice(2, 8)}`,
        type: "function",
        function: {
          name: fc.name,
          arguments: typeof fc.args === "string" ? fc.args : JSON.stringify(fc.args || {}),
        },
      };
    });
  return calls.length ? calls : null;
}

export function googleToChat(json) {
  const cand = (json.candidates || [])[0] || {};
  const parts = cand.content?.parts || [];
  const text = parts.map((p) => p.text || "").join("");
  const toolCalls = googleToolCalls(parts);
  const u = json.usageMetadata || {};
  const message = { role: "assistant", content: text };
  if (toolCalls) message.tool_calls = toolCalls;
  return {
    id: json.responseId || uid("chatcmpl"),
    object: "chat.completion",
    created: now(),
    model: json.modelVersion,
    choices: [
      {
        index: 0,
        message,
        finish_reason: toolCalls ? "tool_calls" : cand.finishReason === "MAX_TOKENS" ? "length" : "stop",
        logprobs: null,
      },
    ],
    usage: {
      prompt_tokens: u.promptTokenCount || 0,
      completion_tokens: u.candidatesTokenCount || 0,
      total_tokens: u.totalTokenCount || 0,
    },
  };
}

/** Google SSE -> OpenAI SSE */
export function googleStreamToChat(model) {
  const id = uid("chatcmpl");
  let roleSent = false;
  let finish = "stop";
  let usage = { prompt_tokens: 0, completion_tokens: 0 };

  const head = () => {
    if (roleSent) return "";
    roleSent = true;
    return sse({ id, object: "chat.completion.chunk", created: now(), model, choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }] });
  };

  return {
    async *push(evt) {
      if (evt?.error) throw new Error(evt.error.message || "upstream error");

      const cand = (evt?.candidates || [])[0];
      if (cand) {
        const parts = cand.content?.parts || [];
        const text = parts.map((p) => p.text || "").join("");
        if (text && !text.startsWith("functionCall")) {
          const h = head();
          if (h) yield h;
          yield sse({ id, object: "chat.completion.chunk", created: now(), model, choices: [{ index: 0, delta: { content: text }, finish_reason: null }] });
        }
        // 流式里的函数调用
        const calls = googleToolCalls(parts);
        if (calls) {
          const h = head();
          if (h) yield h;
          yield sse({
            id,
            object: "chat.completion.chunk",
            created: now(),
            model,
            choices: [{ index: 0, delta: { tool_calls: calls.map((c, i) => ({ index: i, ...c })) }, finish_reason: null }],
          });
          finish = "tool_calls";
        }
        if (cand.finishReason) {
          if (cand.finishReason === "MAX_TOKENS") finish = "length";
        }
      }

      const u = evt?.usageMetadata;
      if (u) {
        usage = { prompt_tokens: u.promptTokenCount || 0, completion_tokens: u.candidatesTokenCount || 0 };
      }

      if (cand?.finishReason) {
        const h = head();
        if (h) yield h;
        yield sse({ id, object: "chat.completion.chunk", created: now(), model, choices: [{ index: 0, delta: {}, finish_reason: finish }] });
      }
    },
    result: () => ({ ...usage, total_tokens: (usage.prompt_tokens || 0) + (usage.completion_tokens || 0) }),
  };
}

/* ------------------------------------------------------------------ */
/* SSE 解析                                                            */
/* ------------------------------------------------------------------ */

/** 把 fetch 的 body 读成一条条 {type, ...} 事件（兼容 Anthropic 与 OpenAI 的 SSE 格式） */
export async function* readSse(body) {
  const decoder = new TextDecoder();
  let buf = "";
  let eventName = "";

  for await (const chunk of body) {
    buf += decoder.decode(chunk, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).replace(/\r$/, "");
      buf = buf.slice(idx + 1);
      if (!line) continue;
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
        continue;
      }
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const obj = JSON.parse(payload);
        if (obj && typeof obj === "object" && !obj.type && eventName) obj.type = eventName;
        eventName = "";
        yield obj;
      } catch {
        /* 忽略无法解析的行 */
      }
    }
  }
}

export const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
export const SSE_DONE = "data: [DONE]\n\n";
