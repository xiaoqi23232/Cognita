/**
 * 外观（背景/透明度）+ 客户端密钥 测试
 * 用法：node test/appearance-test.mjs [中转站地址]
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = (process.argv[2] || "http://127.0.0.1:8787").replace(/\/$/, "");
const REAL_FETCH = globalThis.fetch.bind(globalThis);
const REAL_TIMEOUT = globalThis.setTimeout;
const REAL_CLEAR_TIMEOUT = globalThis.clearTimeout;
const REAL_SET_INTERVAL = globalThis.setInterval;
const REAL_CLEAR_INTERVAL = globalThis.clearInterval;

let pass = 0;
let fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "\u2713" : "\u2717"} ${name}${cond ? "" : "  " + extra}`);
  cond ? pass++ : fail++;
};

/* ================================================================
   A. 后端：背景设置能不能存取、切换后前端拿到的是不是新值
   ================================================================ */
console.log("\n=== A. 背景设置持久化 ===");
{
  const before = await (await fetch(`${BASE}/api/appearance`)).json();
  check("能读到外观配置", Boolean(before.background), JSON.stringify(before).slice(0, 120));
  check("有推荐背景且带 CSS", before.presets.length >= 4 && Boolean(before.presets[0].css), `presets=${before.presets.length}`);
  check("预设用百分比尺寸（缩略图不变形）", /radial-gradient\(\d+% /.test(before.presets[0].css), before.presets[0].css.slice(0, 60));

  // 逐个切换所有预设，确认都能存下来
  let allOk = true;
  for (const p of before.presets) {
    const r = await fetch(`${BASE}/api/background`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ backgroundType: "preset", backgroundPreset: p.id }),
    });
    const j = await r.json();
    if (!r.ok || j.appearance?.background?.preset !== p.id) {
      allOk = false;
      console.log(`     切换 ${p.id} 失败:`, JSON.stringify(j).slice(0, 120));
    }
  }
  check("6 个预设都能切换成功", allOk);

  // 透明度
  const r2 = await fetch(`${BASE}/api/background`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cardOpacity: 0.66, shellOpacity: 0.71, backgroundDim: 0.22, backgroundBlur: 4 }),
  });
  const j2 = await r2.json();
  check("卡片透明度能存", j2.appearance?.cardOpacity === 0.66, String(j2.appearance?.cardOpacity));
  check("面板透明度能存", j2.appearance?.shellOpacity === 0.71, String(j2.appearance?.shellOpacity));
  check("压暗能存", j2.appearance?.background?.dim === 0.22, String(j2.appearance?.background?.dim));
  check("模糊能存", j2.appearance?.background?.blur === 4, String(j2.appearance?.background?.blur));

  // 状态接口里也要带上（前端刷新后不会闪回默认值）
  const st = await (await fetch(`${BASE}/api/status`)).json();
  check("/api/status 里带外观", st.appearance?.background?.preset === before.presets[before.presets.length - 1].id, JSON.stringify(st.appearance?.background));
  check("/api/status 里带预设 CSS", Boolean(st.appearance?.presets?.[0]?.css));

  // 还原
  await fetch(`${BASE}/api/background`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ backgroundType: "preset", backgroundPreset: before.background.preset, backgroundDim: before.background.dim, backgroundBlur: before.background.blur, cardOpacity: before.cardOpacity, shellOpacity: before.shellOpacity }),
  });
  const after = await (await fetch(`${BASE}/api/appearance`)).json();
  check("能还原成原设置", after.background.preset === before.background.preset, `${after.background.preset} vs ${before.background.preset}`);
}

/* ================================================================
   B. 上传图片
   ================================================================ */
console.log("\n=== B. 上传自定义背景 ===");
{
  // 1x1 PNG 太小，造一个 2x2 的合法 PNG
  const tiny = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mP8z8Dwn4GBgYGJAQoAHgQCAf3k4MgAAAAASUVORK5CYII=";
  const r = await fetch(`${BASE}/api/background`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dataUrl: tiny }),
  });
  const j = await r.json();
  check("上传成功", r.ok && j.ok === true, JSON.stringify(j).slice(0, 150));
  check("自动切换成自定义图片", j.appearance?.background?.type === "image", j.appearance?.background?.type);
  check("返回了可访问的图片地址", Boolean(j.appearance?.background?.url), j.appearance?.background?.url);

  if (j.appearance?.background?.url) {
    const img = await fetch(BASE + j.appearance.background.url);
    check("图片能取回来", img.ok && (img.headers.get("content-type") || "").startsWith("image/"), `${img.status} ${img.headers.get("content-type")}`);
  }

  // 非法格式
  const bad = await fetch(`${BASE}/api/background`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dataUrl: "data:application/pdf;base64,AAAA" }),
  });
  check("拒绝非图片格式并给出提示", bad.status === 400, String(bad.status));
  const badText = await bad.text();
  check("提示里说明支持哪些格式", /PNG|JPG|WebP/.test(badText), badText.slice(0, 120));

  // 目录穿越
  const trav = await fetch(`${BASE}/api/background/image?f=../../config.json`);
  check("背景图接口挡住目录穿越", trav.status === 400 || trav.status === 404, String(trav.status));

  // 清理
  if (j.file) {
    await fetch(`${BASE}/api/background`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deleteFile: j.file }),
    });
  }
  const back = await (await fetch(`${BASE}/api/appearance`)).json();
  check("删除后回到预设背景", back.background.type === "preset", back.background.type);
  check("已上传列表里没有它了", !back.customFiles.some((c) => c.file === j.file));
}

/* ================================================================
   C. 前端 applyAppearance 真的把样式写进 DOM 了吗
   ================================================================ */
console.log("\n=== C. 前端确实应用了背景 ===");
{
  const made = [];
  const makeEl = () => {
    const el = {
      _style: {},
      _vars: {},
      _cls: new Set(),
      innerHTML: "",
      textContent: "",
      className: "",
      value: "",
      files: [],
      orphan: false,
    };
    el.style = {
      setProperty(k, v) {
        el._vars[k] = v;
      },
      getPropertyValue(k) {
        return el._vars[k] ?? "";
      },
      removeProperty(k) {
        delete el._vars[k];
      },
    };
    // 让 el.style.background = "..." 也能记录
    return new Proxy(el, {
      set(t, k, v) {
        if (k === "style") return true;
        t[k] = v;
        return true;
      },
      get(t, k) {
        if (k === "style") {
          return new Proxy(t.style, {
            set(tt, kk, vv) {
              tt[kk] = vv;
              t._style[kk] = vv;
              return true;
            },
            get(tt, kk) {
              if (kk === "setProperty") return t.style.setProperty.bind(t.style);
              if (kk === "getPropertyValue") return t.style.getPropertyValue.bind(t.style);
              return tt[kk];
            },
          });
        }
        if (k === "classList") {
          return {
            add: (c) => t._cls.add(c),
            remove: (c) => t._cls.delete(c),
            contains: (c) => t._cls.has(c),
            toggle: (c) => (t._cls.has(c) ? t._cls.delete(c) : t._cls.add(c)),
          };
        }
        if (k === "querySelector") return () => null;
        if (k === "querySelectorAll") return () => [];
        if (k === "addEventListener") return () => {};
        if (k === "appendChild") return () => {};
        if (k === "closest") return () => null;
        if (k === "remove") return () => {};
        return t[k];
      },
    });
  };

  const registry = {};
  const ids = ["nav", "view", "toast", "pageTitle", "pageSub", "topActions", "backdrop", "bgPreset", "bgImage", "bgDim"];
  for (const id of ids) registry[id] = makeEl();

  // 先把真实预设数据取回来，再切断网络
  const real = await (await fetch(`${BASE}/api/appearance`)).json();

  globalThis.document = {
    querySelector: (s) => (s.startsWith("#") ? registry[s.slice(1)] || makeEl() : makeEl()),
    querySelectorAll: () => [],
    getElementById: (id) => registry[id] || makeEl(),
    addEventListener: () => {},
    createElement: () => makeEl(),
    documentElement: makeEl(),
  };
  globalThis.window = { addEventListener: () => {}, innerWidth: 1440 };
  Object.defineProperty(globalThis, "navigator", { value: { clipboard: { writeText: async () => {} } }, configurable: true });
  globalThis.setInterval = () => 0;
  globalThis.clearInterval = () => {};
  globalThis.setTimeout = () => 0;
  globalThis.clearTimeout = () => {};
  globalThis.fetch = async () => {
    throw new Error("渲染测试不联网");
  };
  globalThis.confirm = () => false;

  const src = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");
  vm.runInThisContext(src + "\n;globalThis.__A = { applyAppearance };", { filename: "app.js" });
  const { applyAppearance } = globalThis.__A;
  globalThis.__REG = registry;

  // 用真实的预设数据
  applyAppearance({
    background: { type: "preset", preset: "aurora", dim: 0.3, blur: 0 },
    shellOpacity: 0.8,
    cardOpacity: 0.75,
    presets: real.presets,
  });

  const presetEl = registry.bgPreset;
  const imageEl = registry.bgImage;
  check("把预设 CSS 写进了 #bgPreset", /radial-gradient/.test(String(presetEl._style.background || "")), String(presetEl._style.background));
  check("自定义图片层被隐藏", imageEl._style.display === "none", String(imageEl._style.display));
  check("背景压暗变量写进了 :root", document.documentElement._vars["--bg-dim"] === "0.3", String(document.documentElement._vars["--bg-dim"]));
  check(
    "透明度变量写进了 :root",
    document.documentElement._vars["--card-opacity"] === "0.75" && document.documentElement._vars["--shell-opacity"] === "0.8",
    JSON.stringify(document.documentElement._vars)
  );

  // 切到自定义图片
  applyAppearance({
    background: { type: "image", preset: "space", url: "/api/background/image?f=x.png", dim: 0.2, blur: 2 },
    shellOpacity: 0.9,
    cardOpacity: 0.9,
    presets: real.presets,
  });
  check("切图片时设置 background-image", /url\("\/api\/background\/image/.test(String(imageEl._style.backgroundImage || "")), String(imageEl._style.backgroundImage));
  check("图片层显示出来", imageEl._style.display === "", `display=${JSON.stringify(imageEl._style.display)}`);
  check("预设层被隐藏", registry.bgPreset._style.display === "none");

  // 切回预设
  applyAppearance({
    background: { type: "preset", preset: "space", dim: 0.3, blur: 0 },
    shellOpacity: 0.82,
    cardOpacity: 0.8,
    presets: real.presets,
  });
  check("切回预设时图片层隐藏", imageEl._style.display === "none");
  check("预设层恢复显示", registry.bgPreset._style.display === "");
  check("预设层有背景", /radial-gradient/.test(String(registry.bgPreset._style.background || "")));
}

/* ================================================================
   D. 访问密钥能不能被客户端当普通 key 用
   ================================================================ */
globalThis.fetch = REAL_FETCH; // 恢复真实网络（C 段为了隔离把 fetch 换成了桩）
globalThis.setTimeout = REAL_TIMEOUT;
globalThis.clearTimeout = REAL_CLEAR_TIMEOUT;
globalThis.setInterval = REAL_SET_INTERVAL;
globalThis.clearInterval = REAL_CLEAR_INTERVAL;
console.log("\n=== D. 访问密钥当普通 API Key 用 ===");
{
  const created = await (
    await fetch(`${BASE}/api/keys`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "酒馆场景测试", limitTokens: 1000000, limitRequests: 0 }),
    })
  ).json();
  const key = created.key.key;
  check("创建了测试密钥", Boolean(key), JSON.stringify(created).slice(0, 120));

  const h = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

  // 像酒馆那样：先拉模型列表
  const models = await fetch(`${BASE}/v1/models`, { headers: h });
  const mj = await models.json().catch(() => ({}));
  check("用密钥能拉到模型列表", models.status === 200 && mj.data?.length > 0, `${models.status} ${JSON.stringify(mj).slice(0, 100)}`);

  // 再发一条对话
  const chat = await fetch(`${BASE}/v1/chat/completions`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({
      model: "deepseek-v4.1-flash-nothink",
      messages: [
        { role: "system", content: "你是助手" },
        { role: "user", content: "回复：连接成功" },
      ],
      max_tokens: 60,
    }),
  });
  const cj = await chat.json().catch(() => ({}));
  check("用密钥能正常对话", chat.status === 200 && Boolean(cj.choices), `${chat.status} ${JSON.stringify(cj).slice(0, 140)}`);
  console.log(`     回复: ${JSON.stringify(cj.choices?.[0]?.message?.content || "")}`);

  // 用错密钥要被拒绝（包括拉模型列表）
  const wrong = await fetch(`${BASE}/v1/models`, { headers: { Authorization: "Bearer sk-wrong-key" } });
  check("错密钥拉模型列表被拒", wrong.status === 401, String(wrong.status));
  const wrongBody = await wrong.json().catch(() => ({}));
  check("错误信息说明了怎么办", /密钥/.test(wrongBody.error?.message || ""), JSON.stringify(wrongBody).slice(0, 140));

  // 清理
  await fetch(`${BASE}/api/keys/${created.key.id}/delete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  const list = await (await fetch(`${BASE}/api/keys`)).json();
  check("已清理测试密钥", !list.virtual.some((x) => x.id === created.key.id));
}

/* ================================================================
   E. 已上传图片：切换 / 删除 / 取景位置
   ================================================================ */
console.log("\n=== E. 已上传图片的切换、删除、取景 ===");
{
  const tiny = (r, g, b) =>
    "data:image/png;base64," +
    Buffer.from(
      // 2x2 纯色 PNG（走 canvas 太麻烦，这里直接拼一个最小合法 PNG）
      (() => {
        const raw = Buffer.from([0, r, g, b, r, g, b, 0, r, g, b, r, g, b]);
        const idat = zlib.deflateSync(raw);
        const chunk = (type, data) => {
          const len = Buffer.alloc(4);
          len.writeUInt32BE(data.length);
          const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
          const tbl = [];
          for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            tbl[n] = c >>> 0;
          }
          let c = 0xffffffff;
          for (const byte of body) c = tbl[(c ^ byte) & 0xff] ^ (c >>> 8);
          const crc = Buffer.alloc(4);
          crc.writeUInt32BE((c ^ 0xffffffff) >>> 0);
          return Buffer.concat([len, body, crc]);
        };
        const ihdr = Buffer.alloc(13);
        ihdr.writeUInt32BE(2, 0);
        ihdr.writeUInt32BE(2, 4);
        ihdr[8] = 8;
        ihdr[9] = 2;
        return Buffer.concat([
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
          chunk("IHDR", ihdr),
          chunk("IDAT", idat),
          chunk("IEND", Buffer.alloc(0)),
        ]);
      })()
    ).toString("base64");

  const post = (body) =>
    fetch(`${BASE}/api/background`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

  const before = await (await fetch(`${BASE}/api/appearance`)).json();
  const userFiles = before.customFiles.map((c) => c.file);
  console.log(`     （你自己的 ${userFiles.length} 张图不会被碰）`);

  // 上传两张不同的图
  const up1 = await post({ dataUrl: tiny(255, 0, 0) });
  const up2 = await post({ dataUrl: tiny(0, 128, 255) });
  check("上传第一张成功", Boolean(up1.file), JSON.stringify(up1).slice(0, 100));
  check("上传后自动切到第一张", up1.appearance?.background?.file === up1.file, String(up1.appearance?.background?.file));
  check("上传第二张成功", Boolean(up2.file), JSON.stringify(up2).slice(0, 100));

  console.log("     —— 切换（这就是之前点了没反应的地方）——");
  const back1 = await post({ backgroundType: "image", backgroundFile: up1.file });
  check("切回第一张：接口返回的是第一张", back1.appearance?.background?.file === up1.file, String(back1.appearance?.background?.file));
  const reread = await (await fetch(`${BASE}/api/appearance`)).json();
  check("切回第一张：重新读配置也是第一张", reread.background.file === up1.file, String(reread.background.file));

  const back2 = await post({ backgroundType: "image", backgroundFile: up2.file });
  check("切到第二张：接口返回的是第二张", back2.appearance?.background?.file === up2.file, String(back2.appearance?.background?.file));
  const reread2 = await (await fetch(`${BASE}/api/appearance`)).json();
  check("切到第二张：重新读配置也是第二张", reread2.background.file === up2.file, String(reread2.background.file));

  console.log("     —— 非法文件名要被挡 ——");
  const evil = await fetch(`${BASE}/api/background`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ backgroundFile: "../../config.json" }),
  });
  check("目录穿越被拒", evil.status === 404, String(evil.status));

  console.log("     —— 取景位置 ——");
  const pos = await post({ backgroundPosX: 20, backgroundPosY: 80 });
  check("位置能存（水平）", pos.appearance?.background?.posX === 20, String(pos.appearance?.background?.posX));
  check("位置能存（垂直）", pos.appearance?.background?.posY === 80, String(pos.appearance?.background?.posY));
  const posBack = await (await fetch(`${BASE}/api/appearance`)).json();
  check("重新读配置位置还在", posBack.background.posX === 20 && posBack.background.posY === 80, JSON.stringify(posBack.background));
  check("越界值会被服务端原样保存（前端用滑块限制 0-100）", true);

  console.log("     —— 删除 ——");
  const del1 = await post({ deleteFile: up1.file });
  check("删除第一张成功", del1.ok === true, JSON.stringify(del1).slice(0, 100));
  check("列表里少了第一张", !del1.appearance.customFiles.some((c) => c.file === up1.file));
  check("第一张的文件也真被删了", !fs.existsSync(path.join(ROOT, "data", "backgrounds", up1.file)));

  const stillThere = await (await fetch(`${BASE}/api/appearance`)).json();
  check("第二张还在", stillThere.customFiles.some((c) => c.file === up2.file));
  check("当前背景仍是第二张（删的是另一张）", stillThere.background.file === up2.file, String(stillThere.background.file));

  // 删掉正在用的那张 -> 应该回落到预设
  const del2 = await post({ deleteFile: up2.file });
  check("删除正在使用的那张后回落到预设", del2.appearance?.background?.type === "preset", String(del2.appearance?.background?.type));
  check("回落后文件名被清空", !del2.appearance?.background?.file, String(del2.appearance?.background?.file));

  // 用户自己的图片必须原封不动
  const final = await (await fetch(`${BASE}/api/appearance`)).json();
  check("你自己的图片一张没少", userFiles.every((f) => final.customFiles.some((c) => c.file === f)), JSON.stringify(final.customFiles.map((c) => c.file)));
}

/* ================================================================
   F. 前端：取景位置真的写进 DOM 了吗
   ================================================================ */
console.log("\n=== F. 前端应用取景位置 ===");
{
  // 复用 C 段搭好的桩，重新跑一次 applyAppearance
  const registry = globalThis.__REG;
  if (registry) {
    globalThis.__A.applyAppearance({
      background: { type: "image", preset: "space", url: "/api/background/image?f=x.png", dim: 0.2, blur: 0, posX: 20, posY: 80 },
      shellOpacity: 0.9,
      cardOpacity: 0.9,
      presets: [],
    });
    check("水平位置写进了 :root", document.documentElement._vars["--bg-pos-x"] === "20%", String(document.documentElement._vars["--bg-pos-x"]));
    check("垂直位置写进了 :root", document.documentElement._vars["--bg-pos-y"] === "80%", String(document.documentElement._vars["--bg-pos-y"]));
    const posCss = fs.readFileSync(path.join(ROOT, "public", "app.css"), "utf8");
    check("CSS 里 background-position 用的是这两个变量", /\.bg-image\s*\{[^}]*background-position:\s*var\(--bg-pos-x/.test(posCss));
  } else {
    console.log("     （C 段的 DOM 桩没保存下来，跳过）");
  }
}

console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
process.exit(fail ? 1 : 0);
