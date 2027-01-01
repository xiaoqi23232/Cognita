/** 绕过中转站，直接探测上游是否接受 reasoning_effort:"none"（每个只花 1 token） */
import { DatabaseSync } from "node:sqlite";
import os from "node:os";
import path from "node:path";

const dbPath = path.join(os.homedir(), ".local", "share", "opencode", "opencode.db");
const db = new DatabaseSync(dbPath, { readOnly: true });
const rows = db.prepare("SELECT id, value FROM credential").all();
db.close();
const cred = rows
  .map((r) => JSON.parse(r.value))
  .sort((a, b) => (b.expires || 0) - (a.expires || 0))[0];

const BASE = "https://opencode.ai/inference/go/v1";

const models = process.argv.slice(2);
const list = models.length
  ? models
  : [
      "glm-5.3", "glm-5.3-flash", "glm-5.2", "glm-5.1",
      "deepseek-v4.1-flash", "deepseek-v4-pro", "deepseek-v4-flash", "deepseek-flash",
      "kimi-k3", "kimi-k2.7-code", "kimi-k2.6",
      "minimax-m3", "minimax-m2.7", "minimax-m2.5",
      "qwen3.8-max", "qwen3.8-flash", "qwen3.7-max", "qwen3.7-plus", "qwen3.6-plus",
      "mimo-v2.6-pro", "mimo-v2.6-flash", "mimo-v2.5-pro", "mimo-v2.5",
      "longcat-2.0", "hy3", "hy4-preview", "space-bunny", "omen-alpha",
      "claude-haiku-5-5",
    ];

const byRoute = {};
for (const m of ["claude-haiku-5-5", "minimax-m2.7"]) byRoute[m] = "messages";

const ok = [];
for (const model of list) {
  const route = byRoute[model] || "chat";
  const url = `${BASE}/${route === "messages" ? "messages" : "chat/completions"}`;
  const body =
    route === "messages"
      ? { model, max_tokens: 1, messages: [{ role: "user", content: "hi" }], reasoning_effort: "none" }
      : { model, max_tokens: 1, messages: [{ role: "user", content: "hi" }], stream: false, reasoning_effort: "none" };
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cred.access}`,
        "Content-Type": "application/json",
        "User-Agent": "opencode-go-relay/probe",
        "x-opencode-session": "11111111-2222-4333-8444-555555555555",
      },
      body: JSON.stringify(body),
    });
    if (r.ok) {
      ok.push(model);
      console.log(`  \u2713 支持   ${model}`);
    } else {
      const t = await r.text();
      const msg = (() => {
        try {
          return JSON.parse(t).error?.message || t;
        } catch {
          return t;
        }
      })().slice(0, 90);
      console.log(`  \u2717 不支持 ${model.padEnd(22)} ${msg}`);
    }
  } catch (e) {
    console.log(`  ? 出错   ${model.padEnd(22)} ${e.message}`);
  }
}

console.log("\n真正支持 reasoning_effort=none 的模型：");
console.log(JSON.stringify(ok));
