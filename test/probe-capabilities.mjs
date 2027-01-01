/**
 * 精确探测模型能力：真的能看图吗？真的会调工具吗？
 * 用法：node test/probe-capabilities.mjs [中转站地址] [输出文件]
 */
import fs from "node:fs";
import zlib from "node:zlib";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const BASE = (args[0] || "http://127.0.0.1:8787").replace(/\/$/, "");
const OUT = args[1] || "data/capabilities.json";

/* ---------- 取一个访问密钥（中转站现在要求鉴权） ---------- */
let API_KEY = "";
try {
  const ks = await (await fetch(`${BASE}/api/keys`)).json();
  API_KEY = (ks.virtual || []).find((x) => x.enabled)?.key || "";
  if (!API_KEY) {
    console.error("没有可用的访问密钥，请先在控制台「密钥」页创建一个");
    process.exit(1);
  }
} catch (e) {
  console.error("读取访问密钥失败：", e.message);
  process.exit(1);
}

/* ---------- 生成一张纯红色 PNG ---------- */
function solidPng(size, [r, g, b]) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  let o = 0;
  for (let y = 0; y < size; y++) {
    raw[o++] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      raw[o++] = r;
      raw[o++] = g;
      raw[o++] = b;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return "data:image/png;base64," + png.toString("base64");
}
let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const RED = solidPng(96, [220, 30, 30]);
console.log("测试图已生成：96×96 纯红色 PNG，", Math.round(RED.length / 1024), "KB\n");

// --only=a,b 只测指定模型（结果会合并进已有的 capabilities.json）
const ONLY = (process.argv.find((a) => a.startsWith("--only=")) || "")
  .replace("--only=", "")
  .split(",")
  .filter(Boolean);

const models = (await (await fetch(`${BASE}/api/models`)).json()).data
  .filter((m) => m.upstream && !m.variantOf)
  .map((m) => m.id)
  .filter((id) => !ONLY.length || ONLY.includes(id));

console.log(`共 ${models.length} 个模型\n`);

async function post(model, body, ms = 90000) {
  try {
    const r = await fetch(`${BASE}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
      body: JSON.stringify({ model, stream: false, ...body }),
      signal: AbortSignal.timeout(ms),
    });
    const t = await r.text();
    let j = null;
    try {
      j = JSON.parse(t);
    } catch {}
    return { ok: r.ok, status: r.status, json: j, text: t };
  } catch (e) {
    return { ok: false, status: 0, text: e.message };
  }
}

const out = {};

/** 判断「这条回答是不是真的认出了红色」
 *  不能只判断含不含「红」——有的模型会回「抱歉我看不到图片，如果图片是红色的…」，
 *  那样会被误判成支持图像。 */
function looksLikeRed(answer) {
  const t = String(answer || "").replace(/\s+/g, "");
  if (!t || t.length > 40) return false;
  if (/看不到|无法查看|无法直接|抱歉|请提供|描述一下|没有图片|未提供|不能查看|无法识别/i.test(t)) return false;
  return /红/.test(t);
}

/** 图像能力：最多试 3 次（关思考小预算 → 大预算 ×2） */
async function probeVision(model) {
  const msg = [
    {
      role: "user",
      content: [
        { type: "text", text: "这张图片是什么颜色？只回答颜色名称，两个汉字。" },
        { type: "image_url", image_url: { url: RED } },
      ],
    },
  ];
  let lastAnswer = "";
  let lastError = "";

  for (const [maxTokens, effort] of [
    [64, "none"],
    [2000, null],
    [3000, null],
  ]) {
    const r = await post(model, {
      max_tokens: maxTokens,
      ...(effort ? { reasoning_effort: effort } : {}),
      messages: msg,
    });
    if (!r.ok) {
      try {
        lastError = JSON.parse(r.text).error?.message?.slice(0, 70) || String(r.text).slice(0, 70);
      } catch {
        lastError = String(r.text).slice(0, 70);
      }
      // 明确的「不支持图像 / 地区限制」就别再试了
      if (/invalid image|not supported|country|region|unsupported model|deprecated/i.test(lastError)) break;
      continue;
    }
    const c = r.json?.choices?.[0]?.message?.content || "";
    if (c) lastAnswer = c;
    if (looksLikeRed(c)) return { vision: true, visionAnswer: c.slice(0, 20).trim() };
  }

  return {
    vision: false,
    visionAnswer: lastAnswer ? lastAnswer.slice(0, 20).trim() : "（正文为空）",
    ...(lastError ? { visionError: lastError } : {}),
  };
}

for (const model of models) {
  const caps = { vision: false, tools: false, reasoning: false, json: false };

  /* --- 图像 --- */
  Object.assign(caps, await probeVision(model));

  /* --- 工具：会不会真的调用 --- */
  const t = await post(model, {
    max_tokens: 300,
    reasoning_effort: "none",
    messages: [{ role: "user", content: "杭州现在天气怎么样？请调用工具查询。" }],
    tools: [
      {
        type: "function",
        function: {
          name: "get_weather",
          description: "查询指定城市的天气",
          parameters: { type: "object", properties: { city: { type: "string", description: "城市名" } }, required: ["city"] },
        },
      },
    ],
    tool_choice: "auto",
  });
  if (t.ok) {
    const m = t.json?.choices?.[0]?.message || {};
    const fr = t.json?.choices?.[0]?.finish_reason;
    caps.tools = Boolean(m.tool_calls?.length) || fr === "tool_calls";
    caps.toolsRaw = m.tool_calls?.[0]?.function?.name || null;
  } else {
    caps.toolsError = (() => {
      try {
        return JSON.parse(t.text).error?.message?.slice(0, 60);
      } catch {
        return String(t.text).slice(0, 60);
      }
    })();
  }

  // 同样：强制思考的模型可能把 token 吃光，没机会调工具。放宽再试一次。
  if (!caps.tools) {
    const t2 = await post(model, {
      max_tokens: 900,
      messages: [{ role: "user", content: "杭州现在天气怎么样？请调用工具查询。" }],
      tools: [
        {
          type: "function",
          function: {
            name: "get_weather",
            description: "查询指定城市的天气",
            parameters: { type: "object", properties: { city: { type: "string", description: "城市名" } }, required: ["city"] },
          },
        },
      ],
      tool_choice: "auto",
    });
    if (t2.ok) {
      const m2 = t2.json?.choices?.[0]?.message || {};
      if (Boolean(m2.tool_calls?.length) || t2.json?.choices?.[0]?.finish_reason === "tool_calls") {
        caps.tools = true;
        caps.toolsRaw = m2.tool_calls?.[0]?.function?.name || null;
      }
    }
  }

  /* --- 思考：返回 reasoning_content，或 usage 里有 reasoning_tokens ---
     这里故意不关思考，并给够 token，否则思考还没结束就截断了。 */
  const r = await post(model, { max_tokens: 500, messages: [{ role: "user", content: "2+2=?" }] });
  if (r.ok) {
    const m = r.json?.choices?.[0]?.message || {};
    caps.reasoning = Boolean(m.reasoning_content) || (r.json?.usage?.completion_tokens_details?.reasoning_tokens || 0) > 0;
    caps.reasoningSample = (m.reasoning_content || "").slice(0, 40);
  }

  /* --- 是否已被上游废弃 --- */
  const dep = `${caps.visionError || ""} ${caps.toolsError || ""}`;
  if (/deprecated|no longer available|Model is unavailable/i.test(dep)) caps.deprecated = true;

  /* --- 这个模型到底能不能用（有些模型还在列表里，但上游会报 Unsupported model）--- */
  const ping = await post(model, { max_tokens: 40, reasoning_effort: "none", messages: [{ role: "user", content: "只回两个字：收到" }] });
  if (!ping.ok) {
    const e = (() => {
      try {
        return JSON.parse(ping.text).error?.message?.slice(0, 90);
      } catch {
        return String(ping.text).slice(0, 90);
      }
    })();
    caps.textError = e;
    if (/unsupported model|not found|deprecated|does not exist/i.test(e)) caps.unavailable = true;
  }

  /* --- JSON 模式：开了 response_format 之后，输出是不是真的合法 JSON --- */
  const jr = await post(model, {
    max_tokens: 200,
    reasoning_effort: "none",
    response_format: { type: "json_object" },
    messages: [{ role: "user", content: '只输出一个 JSON 对象，形如 {"ok":true}，不要任何多余文字。' }],
  });
  if (jr.ok) {
    const c = (jr.json?.choices?.[0]?.message?.content || "").trim();
    try {
      const o = JSON.parse(c);
      caps.json = typeof o === "object" && o !== null;
    } catch {
      caps.json = false;
    }
    caps.jsonSample = c.slice(0, 40);
  } else {
    caps.jsonError = (() => {
      try {
        return JSON.parse(jr.text).error?.message?.slice(0, 60);
      } catch {
        return String(jr.text).slice(0, 60);
      }
    })();
  }
  // 强制思考的模型会把 token 吃光 → 正文空 → 这里重试一次
  if (!caps.json) {
    const j2 = await post(model, {
      max_tokens: 2000,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: '只输出一个 JSON 对象，形如 {"ok":true}，不要任何多余文字。' }],
    });
    if (j2.ok) {
      const c2 = (j2.json?.choices?.[0]?.message?.content || "").trim();
      try {
        const o = JSON.parse(c2);
        if (typeof o === "object" && o !== null) {
          caps.json = true;
          caps.jsonSample = c2.slice(0, 40) + " (放宽token后)";
        }
      } catch {
        /* 仍然不是 JSON */
      }
    }
  }

  out[model] = caps;
  const flag = caps.unavailable ? "  ⛔ 上游不认这个模型" : caps.deprecated ? "  ⛔ 已废弃" : "";
  console.log(
    `  ${model.padEnd(30)} 图像=${caps.vision ? "✓" : "✗"}${caps.visionAnswer ? "(" + caps.visionAnswer + ")" : ""}`.padEnd(56) +
      `工具=${caps.tools ? "✓" : "✗"}${caps.toolsRaw ? "(" + caps.toolsRaw + ")" : ""}`.padEnd(26) +
      `思考=${caps.reasoning ? "✓" : "✗"}${flag}`
  );
}

fs.mkdirSync("data", { recursive: true });
const existing = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};
fs.writeFileSync(OUT, JSON.stringify({ ...existing, ...out }, null, 2), "utf8");
console.log(`\n已写入 ${OUT}`);
console.log("\n真正能看图的:", Object.entries(out).filter(([, v]) => v.vision).map(([k]) => k).join(", ") || "无");
console.log("真正会调工具的:", Object.entries(out).filter(([, v]) => v.tools).map(([k]) => k).join(", ") || "无");
