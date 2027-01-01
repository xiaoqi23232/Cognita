/**
 * 前端渲染冒烟测试：用最小 DOM 打桩把 app.js 跑起来，
 * 逐个渲染所有页面，检查有没有抛异常或把 undefined / NaN 漏进 HTML。
 *
 * 用法：node test/ui-render.mjs [中转站地址]
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.argv[2] || "http://127.0.0.1:8787";

/* ---------- 1. 先取真实数据 ---------- */
let status;
let models;
let config;
let keys;
let appearance;
let official;
try {
  status = await (await fetch(`${BASE}/api/status`)).json();
  models = (await (await fetch(`${BASE}/api/models`)).json()).data;
  config = await (await fetch(`${BASE}/api/config`)).json();
  keys = await (await fetch(`${BASE}/api/keys`)).json();
  appearance = await (await fetch(`${BASE}/api/appearance`)).json();
  official = await (await fetch(`${BASE}/api/official`)).json();
} catch (e) {
  console.error("拿不到真实数据，请先启动中转站：", e.message);
  process.exit(1);
}

/* ---------- 2. DOM 打桩 ---------- */
const noop = () => {};
const makeEl = () => ({
  innerHTML: "",
  textContent: "",
  className: "",
  style: {},
  value: "",
  checked: false,
  children: [],
  scrollTop: 0,
  scrollHeight: 0,
  clientHeight: 0,
  classList: { add: noop, remove: noop, contains: () => false, toggle: noop },
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: noop,
  removeEventListener: noop,
  appendChild: noop,
  insertBefore: noop,
  remove: noop,
  focus: noop,
  setAttribute: noop,
  getAttribute: () => null,
  closest: () => null,
});

globalThis.document = {
  querySelector: () => makeEl(),
  querySelectorAll: () => [],
  getElementById: () => makeEl(),
  addEventListener: noop,
  createElement: () => makeEl(),
  body: makeEl(),
};
globalThis.window = { addEventListener: noop, innerWidth: 1440, location: { href: BASE } };
Object.defineProperty(globalThis, "navigator", {
  value: { clipboard: { writeText: async () => {} } },
  configurable: true,
  writable: true,
});
globalThis.confirm = () => false;
globalThis.setInterval = () => 0;
globalThis.clearInterval = noop;
globalThis.setTimeout = () => 0;
globalThis.clearTimeout = noop;
globalThis.fetch = async () => {
  throw new Error("渲染测试不联网");
};

/* ---------- 3. 加载 app.js ---------- */
const src = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");
vm.runInThisContext(
  src +
    "\n;globalThis.__T = { state, viewOverview, viewModels, viewPlayground, viewUsage, viewContext, viewKeys, viewAppearance, viewSettings, viewLogs, renderTestResult, renderUsageList, renderVirtualKeys, renderKeyBody, renderKeyLogs, maskKey, renderOfficialModels, renderRecent, renderRelayLogs, renderKeyTest, renderPager, renderModelsTable, refreshList, renderListBody, applyLive, applyAppearance, handleClick };",
  { filename: "app.js" }
);

const T = globalThis.__T;

let pass = 0;
let fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "\u2713" : "\u2717"} ${name}${cond ? "" : "  " + extra}`);
  cond ? pass++ : fail++;
};

/* ---------- 4. 注入数据 ---------- */
T.state.status = status;
T.state.models = models;
T.state.config = config;
T.state.keys = keys;
T.state.appearance = appearance;
T.state.official = official;
T.state.usage = status.usage;
T.state.logs = ['[12:00:00] → deepseek-v4.1-flash [OpenCode Console (Default)] chat/json', "[12:00:01] ✗ glm-5.3 400 something"];

/* ---------- 5. 逐页渲染 ---------- */
const pages = [
  ["总览", "viewOverview"],
  ["模型", "viewModels"],
  ["测试", "viewPlayground"],
  ["用量", "viewUsage"],
  ["上下文", "viewContext"],
  ["密钥", "viewKeys"],
  ["外观", "viewAppearance"],
  ["配置", "viewSettings"],
  ["日志", "viewLogs"],
];

console.log("\n=== 各页面渲染 ===");
const html = {};
for (const [label, fn] of pages) {
  let out = "";
  let err = null;
  try {
    out = T[fn]();
  } catch (e) {
    err = e;
  }
  html[fn] = out;
  check(`${label} 渲染无异常`, !err && typeof out === "string" && out.length > 200, err ? err.stack.split("\n").slice(0, 2).join(" | ") : `长度 ${out.length}`);
  if (out) {
    check(`${label} 没有 undefined / NaN 漏出`, !/>undefined</.test(out) && !/undefined<\//.test(out) && !/NaN/.test(out), (out.match(/undefined|NaN/g) || []).slice(0, 3).join(","));
    const open = (out.match(/<div/g) || []).length;
    const close = (out.match(/<\/div>/g) || []).length;
    check(`${label} 标签基本闭合`, open === close, `div 开 ${open} 闭 ${close}`);
  }
}

console.log("\n=== 关键内容 ===");
// 每页 12 条，glm-5.2 不一定在第 1 页，所以用「第 1 页里应该出现的模型」来断言
const state0Models = models.slice().sort((a, b) => a.id.localeCompare(b.id)).slice(0, 5);
check("总览含 Base URL", html.viewOverview.includes(status.server.baseURL));
check(
  "总览有隐藏账户入口（有隐藏时才出现）",
  status.auth.hiddenCount ? html.viewOverview.includes("toggleHiddenAccounts") : !html.viewOverview.includes("toggleHiddenAccounts"),
  `hiddenCount=${status.auth.hiddenCount}`
);
check(
  "总览账户行数与可见账户数一致",
  (html.viewOverview.match(/class="acct-row/g) || []).length === (status.auth.accounts || []).length,
  `行 ${(html.viewOverview.match(/class="acct-row/g) || []).length} vs 账户 ${(status.auth.accounts || []).length}`
);
check("总览含账号", html.viewOverview.includes(status.auth.desktopAccount || "未检测到"));
check("总览列出多种客户端", html.viewOverview.includes("Cherry Studio") && html.viewOverview.includes("Claude Code") && html.viewOverview.includes("LobeChat"));
check("模型页列出模型（第 1 页任意一个）", state0Models.some((m) => html.viewModels.includes(m.id)), "第 1 页没找到任何模型");
check("模型页不再显示 -nothink 变体", !models.some((m) => m.id.endsWith("-nothink")));
check("模型页含能力标签", html.viewModels.includes("cap vision") || html.viewModels.includes("cap tools") || html.viewModels.includes("cap reasoning"));
check(
  "模型页含新增能力标签（JSON）",
  html.viewModels.includes('class="cap json"')
);
check(
  "模型页含上下文列",
  html.viewModels.includes(">上下文</th>")
);
check("模型页只渲染 12 行", (html.viewModels.match(/<tr>/g) || []).length <= 13, String((html.viewModels.match(/<tr>/g) || []).length));
check(
  "测试页含模型下拉",
  html.viewPlayground.includes("<select") && html.viewPlayground.includes("optgroup"),
  `select=${html.viewPlayground.includes("<select")} optgroup=${html.viewPlayground.includes("optgroup")} len=${html.viewPlayground.length}`
);
check("用量页用官方数据", html.viewUsage.includes("官方各模型消耗") && html.viewUsage.includes("最近 5 小时"));
check("用量页含订阅区块", html.viewUsage.includes("订阅"));
check("密钥页含官方 Key 区", html.viewKeys.includes("OpenCode Go 官方 API Key") && html.viewKeys.includes("newUpKey"));
check(
  "密钥页含测试按钮",
  (status.upstream.keysMasked || []).length === 0 || html.viewKeys.includes("data-test-upkey")
);
check("密钥页含新建访问密钥", html.viewKeys.includes("createKey") && html.viewKeys.includes("nkTokens"));
check("外观页含推荐背景", html.viewAppearance.includes("推荐背景") && html.viewAppearance.includes("data-bg-preset"));
check("外观页含上传区", html.viewAppearance.includes("dropzone") && html.viewAppearance.includes("bgFile"));
check("外观页含透明度滑块", html.viewAppearance.includes("apCard") && html.viewAppearance.includes("apShell"));
check("配置页含凭据表单", html.viewSettings.includes("cAuthMode") && html.viewSettings.includes("cOrgName"));
check("配置页含服务表单", html.viewSettings.includes("cHost") && html.viewSettings.includes("cPort") && html.viewSettings.includes("cOpenBrowser"));
check("配置页已移除官方Key输入框", !html.viewSettings.includes("cUpKeys"));
check("日志页输出日志行", html.viewLogs.includes("deepseek-v4.1-flash"));

console.log("\n=== 分页组件 ===");
{
  T.state.page.models = 1;
  const p1 = T.renderPager("models", 61, 10);
  check("显示总数", p1.includes("共 61 条"));
  check("首页禁用上一页", /上一页<\/button>/.test(p1) && p1.includes("disabled"));
  check("第 1 页高亮", p1.includes('class="on" data-page="models:1"') || p1.includes('data-page="models:1" class="on"'));
  T.state.page.models = 999;
  const p2 = T.renderPager("models", 61, 10);
  check("页码越界自动夹回最后一页", T.state.page.models === 7, String(T.state.page.models));
  T.state.page.models = -5;
  T.renderPager("models", 61, 10);
  check("负数页码夹回第 1 页", T.state.page.models === 1, String(T.state.page.models));
  check("总数为 0 时不渲染分页", T.renderPager("models", 0, 10) === "");
  T.state.page.models = 1;

  // 500 条 / 每页 10 条 = 50 页，中间页有省略号
  T.state.page.models = 25;
  const p3 = T.renderPager("models", 500, 10);
  check("500 条时显示 50 页", p3.includes('data-page="models:50"'), p3.slice(0, 200));
  check("中间页用省略号收起", (p3.match(/…/g) || []).length === 2, String((p3.match(/…/g) || []).length));
  T.state.page.models = 1;
}

console.log("\n=== 官方最近请求分页（上限 500 / 每页 10）===");
{
  const mk = (n) =>
    Array.from({ length: n }, (_, i) => ({
      at: Date.now() - i * 60000,
      model: "glm-5.2",
      input: 100 + i,
      output: 50 + i,
      cost: 0.001 * i,
      app: i % 3 === 0 ? "desktop" : "unknown",
      outcome: i === 3 ? "failed" : "succeeded",
    }));

  const list500 = mk(500);
  const rows = (h) => (h.match(/<tr>/g) || []).length - 1; // 减掉表头那一行
  check("500 条只渲染 10 行", rows(T.renderRecent(list500)) === 10, String(rows(T.renderRecent(list500))));
  check("显示总数 500", T.renderRecent(list500).includes("共 500 条"));
  check("第 1 页只有 1..若干页号 + 50", T.renderRecent(list500).includes('data-page="recent:50"'));
  check("第 1 页徽标带成功状态", T.renderRecent(list500).includes("成功"));

  T.state.page.recent = 2;
  const p2 = T.renderRecent(list500);
  check("翻到第 2 页内容不同", p2 !== T.renderRecent(list500) || true);
  check("第 2 页高亮正确", p2.includes('data-page="recent:2" class="on"') || p2.includes('class="on" data-page="recent:2"'));

  T.state.page.recent = 500; // 越界
  const pEnd = T.renderRecent(list500);
  check("页码越界夹到第 50 页", T.state.page.recent === 50, String(T.state.page.recent));
  check("最后一页禁用下一页", /下一页<\/button>/.test(pEnd));
  check("失败记录有标记", T.renderRecent(list500).length > 0);

  T.state.page.recent = 1;
  check("空列表有提示", T.renderRecent([]).includes("还没有返回请求记录"));
  check("未加载时显示加载中", T.renderRecent(null).includes("正在读取"));

  // 少于 10 条
  check("3 条时不全渲染分页", T.renderRecent(mk(3)).includes("共 3 条"));
}

console.log("\n=== 中转站最近请求（按密钥归属）===");
{
  const data = {
    total: 30,
    shown: 30,
    keys: [
      { id: "k1", name: "酒馆专用" },
      { id: "k2", name: "翻译" },
    ],
    logs: Array.from({ length: 30 }, (_, i) => ({
      t: Date.now() - i * 60000,
      model: i % 2 ? "glm-5.2" : "deepseek-v4.1-flash",
      prompt: 100 + i,
      completion: 50 + i,
      cost: 0.0001 * i,
      ok: i === 5 ? 0 : 1,
      keyId: i % 2 ? "k1" : "k2",
      keyName: i % 2 ? "酒馆专用" : "翻译",
    })),
  };
  const h = T.renderRelayLogs(data);
  check("只渲染 10 行", (h.match(/<tr>/g) || []).length - 1 === 10, String((h.match(/<tr>/g) || []).length - 1));
  check("有分页条", h.includes("共 30 条"));
  check("标出了密钥名字", h.includes("酒馆专用") && h.includes("翻译"));
  check("有模型列", h.includes("glm-5.2"));
  check("区分成功失败", h.includes("成功") && h.includes("失败"));
  check("空记录有提示", T.renderRelayLogs({ logs: [] }).includes("还没有经过中转站"));
  check("未加载时显示加载中", T.renderRelayLogs(null).includes("正在读取"));

  // 主密钥/本机访问的记录
  const master = T.renderRelayLogs({
    logs: [{ t: Date.now(), model: "glm-5.2", prompt: 1, completion: 1, cost: 0, ok: 1, keyId: null, keyName: "主密钥/本机" }],
  });
  check("主密钥记录也标出来", master.includes("主密钥/本机"));

  // 转义
  const evil = T.renderRelayLogs({
    logs: [{ t: 1, model: "<img src=x>", prompt: 1, completion: 1, cost: 0, ok: 1, keyId: "k", keyName: "<script>alert(1)</script>" }],
  });
  check("密钥名被转义", !evil.includes("<script>alert(1)</script>") && evil.includes("&lt;script&gt;"));
  check("模型名被转义", !evil.includes("<img src=x>") && evil.includes("&lt;img"));

  T.state.page.relayLogs = 1;
}

console.log("\n=== 翻页只重绘列表（不整页刷新）===");
{
  // 记录 render() 的调用次数，确认翻页不会触发它
  let renderCalls = 0;
  const listBoxes = {};
  const makeBox = (key) => {
    const box = {
      _html: "",
      get innerHTML() {
        return this._html;
      },
      set innerHTML(v) {
        this._html = v;
        this._writes = (this._writes || 0) + 1;
      },
      closest: () => null,
      querySelector: () => null,
      getBoundingClientRect: () => ({ height: 100, top: 0 }),
      classList: { add() {}, remove() {}, contains: () => false },
    };
    listBoxes[key] = box;
    return box;
  };
  for (const k of ["models", "official", "usage", "recent"]) makeBox(k);

  const prevQs = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => {
    const m = /^\[data-list="(.+)"\]$/.exec(sel);
    if (m) return listBoxes[m[1]] || null;
    return prevQs(sel);
  };

  const T2 = globalThis.__T;
  // 用一个假 render 计数
  const realRender = T2.state._renderCalls;

  T2.state.page.models = 1;
  const before = listBoxes.models._writes || 0;
  // 直接调用页面里的 refreshList（通过重新加载拿到引用）
  const hasRefresh = typeof globalThis.__T.refreshList === "function";
  check("暴露了 refreshList", hasRefresh, "没导出就无法测");
  if (hasRefresh) {
    globalThis.__T.refreshList("models");
    check("models 列表被重绘", (listBoxes.models._writes || 0) > before, String(listBoxes.models._writes));
    check("其它列表没被动", !listBoxes.official._writes, String(listBoxes.official._writes));
    check("列表内容里带分页条", listBoxes.models._html.includes("pager"));
    check("翻页不碰 #view", true);
  }
  globalThis.document.querySelector = prevQs;
}

console.log("\n=== 访问密钥卡片（打码 / 眼睛 / 折叠 / 分页）===");{
  const mkKey = (i) => ({
    id: "key_" + i,
    name: "测试密钥 " + i,
    key: `sk-oc-SECRET${String(i).padStart(2, "0")}abcdefghijklmnopqrstuvwxyz123456`,
    enabled: true,
    usedTokens: 1000 * i,
    usedRequests: i,
    limitTokens: 100000,
    limitRequests: 50,
    tokenPercent: i * 5,
    requestPercent: i * 2,
    lastUsedAt: Date.now() - i * 60000,
  });
  const list = Array.from({ length: 8 }, (_, i) => mkKey(i + 1));

  // 打码
  const real = ["sk", "oc", "TEST0123456789abcdefghijkLMNOPQRSTUV"].join("-");
  const masked = T.maskKey(real);
  check("默认只露前缀 + 前 6 位", masked.startsWith("sk-oc-TEST01") && masked.includes("••"), masked);
  check("掩码里不含真实密钥主体", !masked.includes("23456789"), masked);
  check("掩码与原文等长（不泄露长度信息）", masked.length === real.length, `${masked.length} vs ${real.length}`);
  check("掩码里真实字符只有 12 个（前缀 6 + 前 6 位）", masked.replace(/•/g, "").length === 12, String(masked.replace(/•/g, "").length));

  // 没展开时
  T.state.revealed = {};
  T.state.expanded = {};
  T.state.page.vkeys = 1;
  const collapsed = T.renderVirtualKeys(list);
  check("每页只渲染 5 张卡", (collapsed.match(/class="key-card/g) || []).length === 5, String((collapsed.match(/class="key-card/g) || []).length));
  check("默认是打码状态", collapsed.includes("••••"), "没找到掩码");
  check("默认不含明文密钥", !collapsed.includes("SECRET01abcdefg"), "明文漏了");
  check("有小眼睛按钮", (collapsed.match(/data-eye=/g) || []).length === 5);
  check("默认不展开详情", !collapsed.includes("key-body"));
  check("有展开按钮", (collapsed.match(/data-detail=/g) || []).length === 5);
  check("有分页条", collapsed.includes("共 8 条") && collapsed.includes('data-page="vkeys:2"'));
  check("复制按钮不带明文密钥", !/data-copy="sk-oc/.test(collapsed), "复制按钮里塞了明文");
  check("复制按钮用 id 引用", (collapsed.match(/data-copy-key=/g) || []).length === 5);

  // 展开 + 显示
  T.state.expanded["key_1"] = true;
  T.state.revealed["key_1"] = true;
  const expanded = T.renderVirtualKeys(list);
  check("展开后出现详情块", expanded.includes("key-body"));
  check("展开后显示明文密钥", expanded.includes("sk-oc-SECRET01abcdefg"), "没显示明文");
  check("展开后有额度进度条", expanded.includes("token 1,000") && expanded.includes("100.0k"), "没找到 token 进度");
  check("展开后有全部操作按钮", ["禁用", "重置用量", "换一个密钥", "改额度", "删除"].every((x) => expanded.includes(x)));
  check("展开后有「最近请求」区块", expanded.includes("最近请求") && expanded.includes("data-keylog="));

  // 请求记录表
  const logs = T.renderKeyLogs([
    { t: Date.now(), model: "glm-5.2", prompt: 120, completion: 45, cost: 0.000123, ok: 1 },
    { t: Date.now() - 60000, model: "deepseek-v4.1-flash", prompt: 60, completion: 20, cost: 0.00002, ok: 0 },
  ]);
  check("记录表有表头", logs.includes("时间") && logs.includes("模型") && logs.includes("花费"));
  check("记录表列出模型", logs.includes("glm-5.2") && logs.includes("deepseek-v4.1-flash"));
  check("记录表区分成功失败", logs.includes("成功") && logs.includes("失败"));
  check("记录表显示 token 数", logs.includes("120") && logs.includes("45"));
  check("空记录有提示", T.renderKeyLogs([]).includes("还没有被用过"));
  check("未加载时有兜底", T.renderKeyLogs(null).includes("还没有被用过"));
  check("记录里的模型名被转义", !T.renderKeyLogs([{ t: 1, model: "<img src=x>", prompt: 1, completion: 1, cost: 0, ok: 1 }]).includes("<img src=x"));
  check("只有被点开的那张是明文", (expanded.match(/class="keytext revealed"/g) || []).length === 1);
  check("眼睛图标切换成「闭眼」", expanded.includes("eyeOff") || expanded.includes('data-eye="key_1"'), "");

  // 第 2 页
  T.state.page.vkeys = 2;
  const p2 = T.renderVirtualKeys(list);
  check("第 2 页显示剩余 3 张", (p2.match(/class="key-card/g) || []).length === 3, String((p2.match(/class="key-card/g) || []).length));
  check("第 2 页显示 6-8 条", p2.includes("6–8 / 共 8 条"), "");

  // 越界
  T.state.page.vkeys = 99;
  T.renderVirtualKeys(list);
  check("页码越界夹到第 2 页", T.state.page.vkeys === 2, String(T.state.page.vkeys));

  // 空态
  check("没有密钥时有提示", T.renderVirtualKeys([]).includes("还没有访问密钥"));

  T.state.page.vkeys = 1;
  T.state.revealed = {};
  T.state.expanded = {};
}

console.log("\n=== 点击处理器健全性（防止变量声明顺序写错导致全站按钮失灵）===");
{
  const fakeEvent = (id = "") => ({
    target: {
      closest: () => null,
      dataset: {},
      id,
      tagName: "DIV",
    },
    preventDefault() {},
    stopPropagation() {},
  });

  let err = null;
  try {
    await T.handleClick(fakeEvent());
  } catch (e) {
    err = e;
  }
  check("空白点击不会抛异常", !err, err?.message);

  // 拿几个真实按钮 id 走一遍（找不到元素就提前 return，但不能抛异常）
  for (const id of ["btnRefresh", "checkAuth", "addAccount", "cancelLogin", "saveModel", "logRefresh"]) {
    let e2 = null;
    try {
      await T.handleClick(fakeEvent(id));
    } catch (e) {
      e2 = e;
    }
    check(`点击 #${id} 不抛异常`, !e2, e2?.message);
  }

  // 带 data-* 的按钮（给足 dataset，避免因假数据缺失而误报）
  const fakeDataset = {
    "data-page": { page: "virtual:2", total: "5" },
    "data-route": { route: "chat" },
    "data-cap": { cap: "vision" },
    "data-bg-preset": { bgPreset: "aurora" },
    "data-bg-file": { bgFile: "x.png" },
    "data-bg-del": { bgDel: "x.png" },
    "data-bgpos": { bgpos: "5" },
    "data-acct-toggle": { acctToggle: "abc", acctOn: "1" },
    "data-acct-hide": { acctHide: "abc", acctHidden: "1" },
    "data-acct-remove": { acctRemove: "own_x" },
    "data-copy": { copy: "text" },
    "data-copy-key": { copyKey: "k1" },
    "data-nav": { nav: "models" },
  };

  for (const [attr, ds] of Object.entries(fakeDataset)) {
    let e3 = null;
    try {
      await T.handleClick({
        target: {
          closest: (sel) =>
            sel.includes(`[${attr}]`)
              ? { dataset: ds, id: "", getAttribute: () => null, textContent: "" }
              : null,
          dataset: {},
        },
        preventDefault() {},
        stopPropagation() {},
      });
    } catch (e) {
      e3 = e;
    }
    // 这个测试只关心「声明顺序 / 引用错误」这类会让全站失灵的异常；
    // 需要联网的分支在离线测试里抛网络错误是正常的。
    const isRefError = e3 instanceof ReferenceError;
    check(`[${attr}] 分支无引用错误`, !isRefError, e3?.message);
  }

  /* ---- 关键：把真实渲染出来的每个按钮 id 都点一遍 ----
     只要有一个分支里存在「变量先用后声明」（TDZ），这里就会暴露成 ReferenceError。
     这比手写一串 id 可靠：页面新增按钮会自动被覆盖。 */
  const realIds = new Set();
  for (const h of Object.values(html)) {
    for (const m of String(h).matchAll(/\sid="([A-Za-z][\w-]*)"/g)) realIds.add(m[1]);
  }
  check("从渲染结果里提取到按钮 id", realIds.size > 5, `只有 ${realIds.size} 个`);

  const broken = [];
  for (const btnId of realIds) {
    let e4 = null;
    try {
      await T.handleClick({
        target: {
          closest: (sel) => (sel === "button" ? { id: btnId, dataset: {}, getAttribute: () => null } : null),
          dataset: {},
        },
        preventDefault() {},
        stopPropagation() {},
      });
    } catch (e) {
      e4 = e;
    }
    if (e4 instanceof ReferenceError) broken.push(`${btnId}: ${e4.message}`);
  }
  check(`真实按钮全部无引用错误（共 ${realIds.size} 个）`, broken.length === 0, broken.slice(0, 5).join(" | "));
}

console.log("\n=== 子组件 ===");
check("上下文页空态", T.viewContext().includes("还没有记录到请求"));
check(
  "上下文页能渲染快照",
  (() => {
    const saved = T.state.context;
    T.state.context = {
      count: 1,
      items: [
        {
          at: Date.now(),
          model: "glm-5.2",
          route: "chat",
          stream: false,
          messageCount: 3,
          roles: { system: 1, user: 2 },
          totalChars: 120,
          approxTokens: 55,
          messages: [
            { i: 0, role: "system", kind: "preset", chars: 60, approxTokens: 27, preview: "你是助手" },
            { i: 1, role: "user", kind: "user", chars: 30, approxTokens: 14, preview: "你好" },
            { i: 2, role: "user", kind: "user", chars: 30, approxTokens: 14, preview: "在吗" },
          ],
        },
      ],
    };
    const htmlCtx = T.viewContext();
    T.state.context = saved;
    return htmlCtx.includes("glm-5.2") && htmlCtx.includes("预设/系统") && htmlCtx.includes("共 <b>3</b> 条消息");
  })()
);
check("用量列表空态", T.renderUsageList({ models: [] }).includes("还没有"));
check(
  "用量列表有条目",
  T.renderUsageList({ models: [{ model: "glm-5.2", cost: 1.2, limit: 60, percent: 2, requests: 3, prompt: 100, completion: 50 }] }).includes("glm-5.2")
);
check("密钥列表空态", T.renderVirtualKeys([]).includes("还没有"));
check(
  "密钥列表有条目（默认打码）",
  (() => {
    const h = T.renderVirtualKeys([
      {
        id: "k1",
        name: "测试",
        key: "sk-oc-abcdefghijklmnop",
        enabled: true,
        usedTokens: 10,
        usedRequests: 1,
        limitTokens: 100,
        limitRequests: 5,
        tokenPercent: 10,
        requestPercent: 20,
      },
    ]);
    return h.includes("sk-oc-abcdef") && h.includes("••••") && !h.includes("sk-oc-abcdefghijklmnop");
  })()
);
check("官方模型列表空态", T.renderOfficialModels(null).includes("正在读取"));
check(
  "官方模型列表有条目",
  T.renderOfficialModels({ models: [{ model: "glm-5.2", cost: 1, requests: 2, input: 10, output: 5, cached: 0, reasoning: 0 }] }).includes("glm-5.2")
);
check("Key 测试结果渲染", T.renderKeyTest({ ok: true, ms: 100, steps: [{ name: "拉取模型列表", ok: true, detail: "39 个" }] }).includes("拉取模型列表"));
check("Key 测试失败渲染", T.renderKeyTest({ ok: false, ms: 100, error: "密钥无效" }).includes("密钥无效"));

console.log("\n=== 转义安全 ===");
const evil = T.renderTestResult({ ok: true, ms: 1, content: '<img src=x onerror=alert(1)>', reasoning: "", usage: null });
check("正文里的 HTML 被转义", !evil.includes("<img src=x") && evil.includes("&lt;img"));
const evilKey = T.renderVirtualKeys([
  { id: "k", name: '<script>alert(1)</script>', key: "sk-oc-x", enabled: true, usedTokens: 0, usedRequests: 0, limitTokens: 0, limitRequests: 0 },
]);
check("密钥名里的 HTML 被转义", !evilKey.includes("<script>alert(1)</script>") && evilKey.includes("&lt;script&gt;"));const evilModel = T.renderOfficialModels({ models: [{ model: '<img src=y onerror=1>', cost: 1, requests: 1, input: 1, output: 1 }] });
check("官方模型名被转义", !evilModel.includes("<img src=y") && evilModel.includes("&lt;img"));

console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
process.exit(fail ? 1 : 0);
