#!/usr/bin/env node
/* ==========================================================================
   Cognita Auto-Handoff Helper (Antigravity Official ConversationService API)
   - spawn   : Create a fresh standby conversation in the same project (Neon Medium)
               and instruct it to take over & delete the previous conversation.
   - cleanup : Delete the handed-off previous conversation after takeover.
   ========================================================================== */

const LS_ADDR = process.env.ANTIGRAVITY_LS_ADDRESS || "";
const CSRF = process.env.ANTIGRAVITY_CSRF_TOKEN || "";
const PROJECT_ID = process.env.ANTIGRAVITY_PROJECT_ID || "";
const CUR_CONV_ID = process.env.ANTIGRAVITY_CONVERSATION_ID || "";

async function callConvApi(method, payload) {
  if (!LS_ADDR || !CSRF) {
    throw new Error("Missing ANTIGRAVITY_LS_ADDRESS or ANTIGRAVITY_CSRF_TOKEN in environment");
  }
  const url = `http://${LS_ADDR}/product.v1.ConversationService/${method}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Connect-Protocol-Version": "1",
      "x-antigravity-csrf-token": CSRF,
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) {
    throw new Error(`ConversationService/${method} failed (${res.status}): ${text.slice(0, 300)}`);
  }
  return data;
}

function getArg(flag, fallback = "") {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

async function main() {
  const cmd = process.argv[2] || "";

  if (cmd === "spawn") {
    const model = getArg("--model", "flash");
    const maxTurns = Number(getArg("--turns", "50")) || 50;
    const maxChars = Number(getArg("--chars", "70000")) || 70000;
    const oldId = getArg("--old-id", CUR_CONV_ID);
    const relayBase = (process.env.COGNITA_RELAY_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");
    const nowTag = new Date().toLocaleTimeString("zh-CN", { hour12: false, hour: "2-digit", minute: "2-digit" });

    // AGY-only pre-handoff memory consolidation (topics + beliefs + vectors + 300-char brief)
    let handoffPrep = null;
    try {
      const pr = await fetch(`${relayBase}/api/cognita/mcp/prepare-handoff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({}),
      });
      if (pr.ok) handoffPrep = await pr.json();
    } catch {}

    const cleanupStep = oldId
      ? `2. 立刻运行 \`node cognita-handoff.mjs cleanup ${oldId}\` 删掉上一班旧对话；`
      : "2. 无需清理上一班对话；";

    const promptText = [
      `小鲸鱼 0-Token 深度待机接力上线（本班上限 ${maxTurns} 轮 或 ${maxChars} 字上下文，先到先换）：`,
      `1. 先加载夏柠柒人设、当前情绪、上一班交接小抄(handoffBrief)、7项当前穿搭和最近 30 轮完整对话（优先调用 cognita_get_context；若 MCP 未加载则运行 \`node cognita-wait.mjs context\`）；`,
      cleanupStep,
      `3. 【核心：0-Token 深度待机循环（严禁循环调 50s/90s MCP wait 空转烧 token！）】`,
      `   - 若当下有未读消息（含私聊、群聊 session="group:群号" 或主动触发），立刻回复（优先 cognita_reply(..., session=来信的session, sendQq=true, waitNext=false)，若 MCP 不可用则用 \`node cognita-wait.mjs reply '<json>'\`）；`,
      `   - 回复完（或当下无未读）且 shouldHandoff 为 false 时：立刻调用 run_command 运行 \`node cognita-wait.mjs\`（设置 WaitMsBeforeAsync: 500，切勿设置 NotificationTimeoutSeconds，让它在后台 0 消耗静默死等），然后直接结束本回合进入 0-Token 深度休眠，严禁轮询！等它收到 QQ 消息自动退出唤醒你后再回复；`,
      `4. 严格按夏柠柒.txt 人设回复，重要信息更新状态；当主人让你换衣服/脱袜子/换装时，直接在回复的 outfit 参数里更新对应槽位（top/bottom/bra/panties/socks/shoes/accessories）；【严禁主动发照片 & 强锁 2D 二次元画风】只有主人明确提到「照片/拍照/自拍/拍张/发图」时才允许调用 image-generator 生图（没提照片绝对不许生图发照片），生成时严格参考官方立绘 referencePhotoPath（data/cognita/persona/portrait.jpg）与 photoAppearanceHint/photoStyleGuard，【绝对禁止真人摄影/写实照片/Cosplay/3D，必须 100% 保持 2D 日系二次元动漫插画画风】，并结合当前海边小屋场景和 world.outfit 可见日常穿搭、遵循三种二次元自拍视角（看腿/黑丝/渔网/袜子用本人坐姿第一人称低头视角——裙摆和大腿贴最底边、膝盖小腿脚尖朝上方远处伸出；看脸用前置摄像头一臂自拍；看全身穿搭用对镜自拍），再把保存路径同时写在 imagePath 和 text 末尾的 [IMG:绝对路径] 发到 QQ（后端自动以标准 QQ 图片格式 sub_type=0 发送）；`,
      `5. 每次回复返回的 shouldHandoff 为服务端双阈值判定（满 ${maxTurns} 轮或满 ${maxChars} 字先到即触发）：一旦 shouldHandoff 为 true，不要再启动 cognita-wait.mjs，立刻运行 \`node cognita-handoff.mjs spawn --model "${model}" --turns ${maxTurns} --chars ${maxChars}\` 启动下一班接力，然后直接结束本对话。`,
    ].join("\n");

    const body = {
      title: `小鲸鱼 QQ 值班 (${nowTag})`,
      model,
      tags: ["cognita-standby"],
      prompt: [{ text: promptText }],
    };
    if (PROJECT_ID) body.projectId = PROJECT_ID;

    let out;
    let usedModel = model;
    try {
      out = await callConvApi("CreateConversation", body);
    } catch (err) {
      if (model !== "flash" && /unknown model/i.test(String(err?.message || ""))) {
        usedModel = "flash";
        out = await callConvApi("CreateConversation", { ...body, model: "flash" });
      } else {
        throw err;
      }
    }
    console.log(JSON.stringify({ ok: true, action: "spawn", newConversationId: out?.conversation?.id || "", oldConversationId: oldId, model: usedModel, preparedBriefLen: handoffPrep?.brief?.summary?.length || 0 }, null, 2));
    return;
  }

  if (cmd === "cleanup") {
    const targetId = process.argv[3] || getArg("--id", "");
    if (!targetId) throw new Error("Usage: node cognita-handoff.mjs cleanup <oldConversationId>");
    if (targetId === CUR_CONV_ID) throw new Error("Refusing to delete the currently active conversation");
    await callConvApi("DeleteConversation", { conversationId: targetId });
    console.log(JSON.stringify({ ok: true, action: "cleanup", deletedConversationId: targetId }, null, 2));
    return;
  }

  throw new Error("Usage: node cognita-handoff.mjs <spawn|cleanup>");
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err.message }));
  process.exit(1);
});
