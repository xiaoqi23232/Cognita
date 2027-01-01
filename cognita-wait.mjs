#!/usr/bin/env node
/* ==========================================================================
   Cognita 0-Token Deep-Sleep Standby Waiter & Direct Relay CLI
   - Default / `wait`: Silently long-polls opencode-relay in a local loop at
     0 LLM tokens until a real QQ private/group message or proactive trigger
     arrives, then prints the JSON payload to stdout and exits 0 (waking the
     standby agent immediately via Antigravity reactive wakeup).
   - Also provides direct fallback subcommands (`context`, `reply`, `state`)
     so standby shifts stay resilient even if the stdio MCP host reloads.
   ========================================================================== */

const RELAY_BASE = (process.env.COGNITA_RELAY_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitUntilMessage() {
  const sessionArg = process.argv.includes("--session")
    ? process.argv[process.argv.indexOf("--session") + 1]
    : "";
  const qs = new URLSearchParams({ timeoutSec: "90", silent: "1" });
  if (sessionArg) qs.set("session", sessionArg);
  const url = `${RELAY_BASE}/api/cognita/mcp/wait?${qs.toString()}`;

  while (true) {
    try {
      const res = await fetch(url, {
        method: "GET",
        signal: AbortSignal.timeout(105_000),
      });
      if (!res.ok) {
        await sleep(2500);
        continue;
      }
      const data = await res.json();
      if (data && data.hasNewMessage) {
        process.stdout.write(JSON.stringify(data, null, 2) + "\n");
        process.exit(0);
      }
      if (data && data.shouldHandoff) {
        process.stdout.write(JSON.stringify(data, null, 2) + "\n");
        process.exit(0);
      }
    } catch {
      // Relay restarting or brief network hiccup: stay asleep and retry silently
      await sleep(2500);
    }
  }
}

async function readStdinText() {
  const chunks = [];
  for await (const ch of process.stdin) chunks.push(ch);
  return Buffer.concat(chunks).toString("utf8").trim();
}

async function directRelay(method, endpoint, body = null) {
  const opts = { method, headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(60_000) };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${RELAY_BASE}${endpoint}`, opts);
  const txt = await res.text();
  if (!res.ok) {
    process.stderr.write(`HTTP ${res.status}: ${txt.slice(0, 300)}\n`);
    process.exit(1);
  }
  process.stdout.write(txt + "\n");
}

async function main() {
  const cmd = process.argv[2] || "wait";
  if (cmd === "wait" || cmd.startsWith("--")) {
    await waitUntilMessage();
    return;
  }
  if (cmd === "context") {
    const persona = process.argv.includes("--no-persona") ? "0" : "1";
    await directRelay("GET", `/api/cognita/mcp/context?persona=${persona}`);
    return;
  }
  if (cmd === "reply") {
    const raw = process.argv[3] || await readStdinText();
    const body = JSON.parse(raw);
    if (typeof body.text === "string") {
      body.text = body.text.replace(/(?:\\r)?\\n/g, "\n");
    }
    body.waitNext = false;
    await directRelay("POST", "/api/cognita/mcp/reply", body);
    return;
  }
  if (cmd === "state") {
    const raw = process.argv[3] || await readStdinText();
    await directRelay("POST", "/api/cognita/mcp/state", JSON.parse(raw));
    return;
  }
  if (cmd === "video") {
    const inp = process.argv.slice(3).join(" ").trim();
    if (!inp) { process.stderr.write("Usage: node cognita-wait.mjs video <bvid|url|keyword|localPath>\n"); process.exit(1); }
    await directRelay("POST", "/api/cognita/video/inspect", { input: inp, withVision: true });
    return;
  }
  process.stderr.write("Usage: node cognita-wait.mjs [wait|context|reply|state|video]\n");
  process.exit(1);
}

main().catch((err) => {
  process.stderr.write(`cognita-wait error: ${err.message}\n`);
  process.exit(1);
});
