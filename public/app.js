/* ============================================================
   OpenCode Go 中转站 · 控制台
   ============================================================ */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const state = {
  view: "overview",
  status: null,
  models: [],
  config: null,
  keys: null,
  appearance: null,
  official: null,
  logs: [],
  filter: { q: "", route: "all", onlyFree: false, caps: [] },
  modelView: "cards", // "cards" | "table"
  usageAccount: "all", // "all" | accountId
  keyAccountFilter: "all", // "all" | "auto" | accountId
  page: { models: 1, usage: 1, official: 1, recent: 1, vkeys: 1, relayLogs: 1 },
  pageSize: { models: 12, usage: 5, official: 5, recent: 10, vkeys: 12, relayLogs: 10 },
  autoSize: { models: false, usage: false, official: false, recent: false, vkeys: false, relayLogs: false },
  revealed: {}, // 哪些密钥点了小眼睛（按 id）
  expanded: {}, // 哪些密钥展开了详情（按 id）
  _autoPass: {},
  editor: { model: "deepseek-v4.1-flash", system: "", prompt: "", maxTokens: 400, stream: true },
  lastTest: null,
  keyTest: {},
  login: null, // 手动登录的进行中状态
  showHiddenAccounts: false, // 是否展开已隐藏的上游账户
  ovReveal: {}, // 总览隐私项明文展开状态（baseURL / lanURLs / upstream / listen / allAccounts / acct:<id>）
  context: null, // 最近请求的上下文快照
  ctxIndex: 0, // 当前查看第几条快照
  busy: false,
  stopped: false,
  timer: null,
  alive: true,
  animKey: 0,
  lastAnimKey: -1,
  settingsTab: "server",
  logFilter: "all",
  logQuery: "",
  logWrap: true,
  g01: (() => {
    try {
      const saved = JSON.parse(localStorage.getItem("oc_g01_prefs") || "{}");
      return { visible: saved.visible !== false, minimized: !!saved.minimized, opacity: saved.opacity ?? 96, customSrc: saved.customSrc || "" };
    } catch {
      return { visible: true, minimized: false, opacity: 96, customSrc: "" };
    }
  })(),
};

const PAGE_SIZES = { models: [12, 24, 48], usage: [5, 10, 20], official: [5, 10, 20], recent: [10, 20, 50], relayLogs: [10, 20, 50] };
const AUTO_CAPABLE = ["models"]; // 这些列表可以选「自适应铺满一屏」
const RECENT_MAX = 500;

/* ---------------- 工具 ---------------- */

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const nfmt = (n) => {
  n = Number(n) || 0;
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e4) return (n / 1e3).toFixed(1) + "k";
  return n.toLocaleString("en-US");
};

const money = (n, digits) => {
  if (n === null || n === undefined) return "—";
  const v = Number(n) || 0;
  if (v === 0) return "$0";
  const d = digits ?? (v < 0.01 ? 5 : v < 1 ? 4 : 2);
  return "$" + v.toFixed(d);
};

const dur = (sec) => {
  sec = Math.floor(sec || 0);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d) return `${d}天 ${h}小时`;
  if (h) return `${h}小时 ${m}分`;
  if (m) return `${m}分`;
  return `${sec}秒`;
};

const timeStr = (ts) => (ts ? new Date(ts).toLocaleString("zh-CN", { hour12: false }) : "—");

/** 把官方月周期重置时间格式化为「周期至 MM-DD（剩 X.X 天）」 */
function formatCycleReset(resetsAt) {
  if (!resetsAt) return null;
  const ts = new Date(resetsAt).getTime();
  if (!Number.isFinite(ts)) return null;
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const diffDays = (ts - Date.now()) / 86400000;
  if (diffDays <= 0) return `周期至 ${mm}-${dd}（即将重置）`;
  if (diffDays < 1) return `周期至 ${mm}-${dd}（剩 ${Math.max(1, Math.round(diffDays * 24))} 小时）`;
  return `周期至 ${mm}-${dd}（剩 ${diffDays.toFixed(1)} 天）`;
}

function accountListSafe() {
  return state.status?.auth?.accounts || [];
}

function accountLabelById(id) {
  if (!id) return "自动轮换";
  const found = accountListSafe().find((a) => a.id === id);
  return found ? found.label : id;
}

function toast(msg, kind = "") {
  const el = $("#toast");
  el.textContent = msg;
  el.className = "toast show " + kind;
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.className = "toast " + kind), 2800);
}

async function api(path, opts) {
  const r = await fetch(path, opts);
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

async function copy(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    toast((label || "已复制") + "：" + (text.length > 40 ? text.slice(0, 18) + "…" : text), "ok");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast((label || "已复制") + "（兼容模式）", "ok");
    } catch {
      toast("复制失败，请手动选择", "err");
    }
    ta.remove();
  }
}

/* ---------------- 分页 ---------------- */

const LIST_KEYS = ["models", "official", "usage", "recent"];

/**
 * 只重绘某个列表区域，不动整页。
 * 这是「点下一页像刷新页面」的根治办法：不重建 DOM、不丢滚动位置、不闪。
 */
function refreshList(key) {
  const el = document.querySelector(`[data-list="${key}"]`);
  if (!el) return render();
  el.innerHTML = renderListBody(key);
  // 刻意不动 scrollTop：用户翻页时视野应该停在原处
}

function renderListBody(key) {
  switch (key) {
    case "models": {
      const { list, size } = filteredModels();
      const body = state.modelView === "table" ? renderModelsTable(list) : renderModelsCards(list);
      return body + renderPager("models", list.length, size);
    }
    case "official":
      return renderOfficialModels(state.official?.logs);
    case "usage":
      return renderUsageList(currentUsageMonth());
    case "recent":
      return renderRecent(state.official?.recent);
    case "vkeys":
      return renderVirtualKeys(filteredVirtualKeys());
    case "relayLogs":
      return renderRelayLogs(state.relayLogs);
    default:
      return "";
  }
}

/** 生成分页控件
 * @param {string} key   state.page 里的键
 * @param {number} total 总条数
 * @param {number} size  每页条数
 */
function renderPager(key, total, size) {
  const pages = Math.max(1, Math.ceil(total / size));
  const cur = Math.min(Math.max(1, state.page[key] || 1), pages);
  state.page[key] = cur; // 越界时自动夹回来，避免出现空白页
  if (total === 0) return "";

  const from = (cur - 1) * size + 1;
  const to = Math.min(total, cur * size);

  // 页码按钮：当前页前后各两个，超过用省略号
  const nums = [];
  const push = (n) => {
    if (!nums.includes(n)) nums.push(n);
  };
  push(1);
  for (let i = cur - 2; i <= cur + 2; i++) if (i > 1 && i < pages) push(i);
  if (pages > 1) push(pages);
  nums.sort((a, b) => a - b);

  let btns = "";
  let prev = 0;
  for (const n of nums) {
    if (prev && n - prev > 1) btns += `<button disabled>…</button>`;
    btns += `<button class="${n === cur ? "on" : ""}" data-page="${key}:${n}">${n}</button>`;
    prev = n;
  }

  const sizes = PAGE_SIZES[key];
  const canAuto = AUTO_CAPABLE.includes(key);
  const sizeSel = sizes
    ? `<span class="info">每页</span><select data-pagesize="${key}" style="width:auto;height:32px;padding:0 26px 0 10px;font-size:12.5px;border-radius:9px">
        ${sizes.map((s) => `<option value="${s}" ${!state.autoSize[key] && s === size ? "selected" : ""}>${s}</option>`).join("")}
        ${canAuto ? `<option value="auto" ${state.autoSize[key] ? "selected" : ""}>自适应</option>` : ""}
      </select>`
    : "";

  return `<div class="pager">
    <span class="info">${from}–${to} / 共 ${total} 条${state.autoSize[key] ? ` · 每页 ${size} 条（自适应）` : ""}</span>
    <button data-page="${key}:${cur - 1}" ${cur <= 1 ? "disabled" : ""}>上一页</button>
    ${btns}
    <button data-page="${key}:${cur + 1}" ${cur >= pages ? "disabled" : ""}>下一页</button>
    ${sizeSel}
  </div>`;
}

const pageSlice = (arr, key) => {
  const size = state.pageSize[key] || 10;
  const pages = Math.max(1, Math.ceil(arr.length / size));
  const cur = Math.min(Math.max(1, state.page[key] || 1), pages);
  state.page[key] = cur;
  return arr.slice((cur - 1) * size, cur * size);
};

/* ---------------- 每页自适应：刚好铺满一屏 ---------------- */

/**
 * 按当前可视高度算「一页能放几行」，让表格刚好填满而不出现滚动条。
 * 窗口缩放、浏览器缩放、侧栏折叠都会重新计算。
 */
function fitPageSize(key, { headSel, rowSel, min = 5, max = 100 }) {
  if (!state.autoSize[key]) return null;
  const view = $("#view");
  const head = view?.querySelector(headSel);
  const row = view?.querySelector(rowSel);
  const box = view?.querySelector(`[data-list="${key}"]`);
  if (!view || !head || !row || !box) return null;

  const viewH = view.clientHeight;
  const headH = head.getBoundingClientRect().height;
  const rowH = row.getBoundingClientRect().height;
  if (rowH < 8) return null;

  // 卡片里除了表格还有工具栏、分页条、提示文字，用实测差值算
  const card = box.closest(".card") || view;
  const table = box.querySelector("table") || box;
  const chrome = card.getBoundingClientRect().height - table.getBoundingClientRect().height + headH;

  const fit = Math.floor((viewH - chrome - 10) / rowH);
  return Math.max(min, Math.min(max, fit));
}

/** 渲染完再量一次，数量不对就用新值重画一次（最多来回两次，不会死循环） */
function autoSizeAfterRender(key, opts) {
  const fit = fitPageSize(key, opts);
  if (!fit || fit === state.pageSize[key]) return;
  if (state._autoPass[key] >= 2) return;
  state._autoPass[key] = (state._autoPass[key] || 0) + 1;
  state.pageSize[key] = fit;
  refreshList(key);
}

/* ---------------- 外观 ---------------- */

function applyAppearance(a) {
  if (!a) return;
  const bg = a.background || {};
  const root = document.documentElement;
  root.style.setProperty("--shell-opacity", String(a.shellOpacity ?? 0.9));
  root.style.setProperty("--card-opacity", String(a.cardOpacity ?? 0.86));
  root.style.setProperty("--bg-dim", String(bg.dim ?? 0.45));
  root.style.setProperty("--bg-blur", (bg.blur || 0) + "px");
  root.style.setProperty("--bg-color", bg.color || "#101218");
  root.style.setProperty("--bg-pos-x", (bg.posX ?? 50) + "%");
  root.style.setProperty("--bg-pos-y", (bg.posY ?? 50) + "%");

  const backdrop = $("#backdrop");
  const presetEl = $("#bgPreset");
  const imageEl = $("#bgImage");
  const presetCss = (a.presets || []).find((p) => p.id === bg.preset)?.css;

  if (bg.type === "image" && bg.url) {
    backdrop?.classList.add("has-image");
    presetEl.style.display = "none";
    imageEl.style.display = "";
    // 取景位置：cover 会裁掉一部分，靠 CSS 变量决定留哪一块（滑块能实时预览）
    imageEl.style.backgroundImage = `url("${bg.url}")`;
  } else {
    backdrop?.classList.remove("has-image");
    imageEl.style.display = "none";
    imageEl.style.backgroundImage = "none";
    presetEl.style.display = bg.type === "color" ? "none" : "";
    presetEl.style.background = bg.type === "color" ? "none" : presetCss || "none";
  }
}

/* ---------------- 外观 ---------------- */

function viewAppearance() {
  const a = state.appearance;
  if (!a) return `<div class="empty"><span class="spin"></span> 读取外观设置…</div>`;
  const bg = a.background || {};
  const custom = a.customFiles || [];

  return `
  <div class="cols fade-in">
    <div>
      <div class="card">
        <div class="card-head">
          <div class="card-title">${icon("image", 16)}背景</div>
          <div class="spacer"></div>
          <span class="badge ${bg.type === "image" ? "info" : "gray"}">${bg.type === "image" ? "自定义图片" : bg.type === "color" ? "纯色" : "推荐背景"}</span>
        </div>
        <p class="muted" style="margin:0 0 14px">
          图片会<b>等比铺满</b>整个窗口（cover），窗口放大缩小时图片跟着等比缩放，不会拉伸变形。
        </p>

        <div class="card-title" style="font-size:12.5px;margin-bottom:10px">推荐背景</div>
        <div class="bg-grid">
          ${a.presets
            .map(
              (p) => `<div class="bg-item ${bg.type === "preset" && bg.preset === p.id ? "on" : ""}" data-bg-preset="${p.id}">
            <div class="bg-thumb" style="background:${esc(p.css || "#222")}"></div>
            <div class="caption"><span>${esc(p.name)}</span></div>
          </div>`
            )
            .join("")}
        </div>

        <div class="card-title" style="font-size:12.5px;margin:18px 0 10px">自己插图片</div>
        <div class="dropzone" id="dropzone">
          ${icon("upload", 22)}
          <div style="margin-top:8px;font-weight:600">点击选择图片，或把图片拖到这里</div>
          <div class="muted" style="margin-top:5px">支持 PNG / JPEG / WebP / GIF / AVIF，单张不超过 8MB</div>
        </div>
        <input type="file" id="bgFile" accept="image/*" style="display:none" />
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <input type="text" id="bgUrl" placeholder="或者粘贴网络图片地址 https://…" style="flex:1;min-width:200px" />
          <button class="btn" id="useBgUrl">${icon("link", 13)}使用网址</button>
        </div>

        ${
          custom.length
            ? `<div class="card-title" style="font-size:12.5px;margin:18px 0 10px">已上传的图片（点一下切换成这张）</div>
        <div class="bg-grid">
          ${custom
            .map((c) => {
              const active = bg.type === "image" && bg.file === c.file;
              return `<div class="bg-item ${active ? "on" : ""}" data-bg-file="${esc(c.file)}">
            <div class="bg-thumb" style="background-image:url('${esc(c.url)}')">
              ${active ? '<span class="bg-using">使用中</span>' : ""}
            </div>
            <div class="caption">
              <span class="muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.file.slice(0, 14))}…</span>
              <button class="del" data-bg-del="${esc(c.file)}" title="删除这张图片">✕</button>
            </div>
          </div>`;
            })
            .join("")}
        </div>`
            : ""
        }

        ${
          bg.type === "image" && bg.url
            ? `<div class="card-title" style="font-size:12.5px;margin:18px 0 4px">取景位置</div>
        <p class="muted" style="margin:0 0 10px">
          图片比例和窗口不一致时，铺满会自动裁掉一部分。用下面的九宫格或滑块决定保留哪一块。
        </p>
        <div style="display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start">
          <div class="pos-grid">
            ${[
              [0, 0, "左上"],
              [50, 0, "上中"],
              [100, 0, "右上"],
              [0, 50, "左中"],
              [50, 50, "正中"],
              [100, 50, "右中"],
              [0, 100, "左下"],
              [50, 100, "下中"],
              [100, 100, "右下"],
            ]
              .map(
                ([x, y, label]) =>
                  `<button class="pos-cell ${bg.posX === x && bg.posY === y ? "on" : ""}" data-bgpos="${x}:${y}" title="${label}"></button>`
              )
              .join("")}
          </div>
          <div style="flex:1;min-width:220px">
            <div class="slider-row">
              <span>水平</span>
              <input type="range" id="apPosX" min="0" max="100" value="${bg.posX ?? 50}" />
              <span id="apPosXV">${bg.posX ?? 50}%</span>
            </div>
            <div class="slider-row">
              <span>垂直</span>
              <input type="range" id="apPosY" min="0" max="100" value="${bg.posY ?? 50}" />
              <span id="apPosYV">${bg.posY ?? 50}%</span>
            </div>
          </div>
        </div>`
            : ""
        }
      </div>

      <div class="card">
        <div class="card-head"><div class="card-title">${icon("appearance", 16)}微调</div></div>

        <div class="slider-row">
          <span>背景压暗</span>
          <input type="range" id="apDim" min="0" max="90" value="${Math.round((bg.dim ?? 0.45) * 100)}" />
          <span id="apDimV">${Math.round((bg.dim ?? 0.45) * 100)}%</span>
        </div>
        <div class="slider-row">
          <span>背景模糊</span>
          <input type="range" id="apBlur" min="0" max="20" value="${Math.round(bg.blur || 0)}" />
          <span id="apBlurV">${Math.round(bg.blur || 0)}px</span>
        </div>
        <div class="slider-row">
          <span>面板透明度</span>
          <input type="range" id="apShell" min="30" max="100" value="${Math.round((a.shellOpacity ?? 0.9) * 100)}" />
          <span id="apShellV">${Math.round((a.shellOpacity ?? 0.9) * 100)}%</span>
        </div>
        <div class="slider-row">
          <span>卡片透明度</span>
          <input type="range" id="apCard" min="30" max="100" value="${Math.round((a.cardOpacity ?? 0.86) * 100)}" />
          <span id="apCardV">${Math.round((a.cardOpacity ?? 0.86) * 100)}%</span>
        </div>

        <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
          <button class="btn primary" id="saveAppearance">保存外观</button>
          <button class="btn" id="resetAppearance">恢复默认</button>
        </div>
      </div>
    </div>

    <div>
      <div class="card">
        <div class="card-head"><div class="card-title">${icon("image", 16)}预览</div></div>
        <div style="border-radius:14px;overflow:hidden;border:1px solid var(--line);height:220px;position:relative">
          <div style="position:absolute;inset:0;background:${
            bg.type === "color"
              ? esc(bg.color || "#101218")
              : bg.type === "image" && bg.url
                ? `url('${esc(bg.url)}') ${bg.posX ?? 50}% ${bg.posY ?? 50}% / cover no-repeat`
                : esc((a.presets || []).find((x) => x.id === bg.preset)?.css || "#222")
          }"></div>
          <div style="position:absolute;inset:0;background:rgba(0,0,0,${bg.dim ?? 0.45})"></div>
          <div style="position:absolute;inset:18px;border-radius:18px;background:rgba(236,237,241,${(a.shellOpacity ?? 0.9).toFixed(2)});border:1px solid rgba(255,255,255,.4);padding:14px">
            <div style="height:12px;width:56px;border-radius:6px;background:rgba(17,20,28,.18);margin-bottom:12px"></div>
            <div style="border-radius:12px;background:rgba(255,255,255,${(a.cardOpacity ?? 0.86).toFixed(2)});padding:12px">
              <div style="height:9px;width:70%;border-radius:5px;background:rgba(17,20,28,.13);margin-bottom:8px"></div>
              <div style="height:9px;width:45%;border-radius:5px;background:rgba(17,20,28,.09)"></div>
            </div>
          </div>
        </div>
        <div class="muted" style="margin-top:10px">调滑块时这里会实时预览</div>
      </div>

      <div class="card">
        <div class="card-head"><div class="card-title">${icon("link", 16)}接入信息</div></div>
        <div class="kv">
          <div class="k">Base URL</div><div class="v"><code>${esc(state.status?.server?.baseURL || "")}</code></div>
        </div>
        <button class="btn sm" data-nav="overview" style="margin-top:12px">回总览看完整清单</button>
      </div>
    </div>
  </div>`;
}

/* ---------------- 图标 ---------------- */

const ICON = {
  overview: '<path fill="currentColor" d="M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6V11h-6v9Zm0-16v5h6V4h-6Z"/>',
  models: '<path fill="currentColor" d="M12 2 3 6.5v11L12 22l9-4.5v-11L12 2Zm6.9 5.2L12 10.6 5.1 7.2 12 3.9l6.9 3.3ZM5 9l6 2.9v7.4l-6-3V9Zm8 10.3V11.9l6-2.9v7.3l-6 3Z"/>',
  playground: '<path fill="currentColor" d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-5.6l-2.4 3-2.4-3H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm2.5 8h11v-2h-11v2Zm0-3.5h7v-2h-7v2Z"/>',
  usage: '<path fill="currentColor" d="M5 20h3V10H5v10Zm5.5 0h3V4h-3v16ZM16 20h3v-7h-3v7Z"/>',
  keys: '<path fill="currentColor" d="M14 3a7 7 0 0 0-6.7 9H2v3h2v2h3v2h4v-2.3A7 7 0 1 0 14 3Zm2.5 6a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z"/>',
  appearance: '<path fill="currentColor" d="M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01a1.5 1.5 0 0 1 1.14-2.49H16a5 5 0 0 0 5-5c0-4.42-4.03-8-9-8Zm-5 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm4 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z"/>',
  settings: '<path fill="currentColor" d="m19.4 13-.1-1 1-1.5-1.7-3-1.8.5-1-.5-1.7-1.9h-3.4L8.9 7.5l-1 .5-1.8-.5-1.7 3 1 1.5-.1 1 .1 1-1 1.5 1.7 3 1.8-.5 1 .5 1.7 1.9h3.4l1.8-1.9 1-.5 1.8.5 1.7-3-1-1.5.1-1ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"/>',
  logs: '<path fill="currentColor" d="M5 3h10l4 4v14H5V3Zm9 1.5V8h3.5L14 4.5ZM8 12h8v-2H8v2Zm0 4h8v-2H8v2Z"/>',
  link: '<path fill="currentColor" d="M10.6 13.4a1 1 0 0 1 0-1.4l1.4-1.4a1 1 0 1 1 1.4 1.4l-1.4 1.4a1 1 0 0 1-1.4 0Zm-3.3 3.3a4 4 0 0 1 0-5.7l3-3a1 1 0 1 1 1.4 1.4l-3 3a2 2 0 0 0 2.8 2.8l3-3a1 1 0 0 1 1.4 1.4l-3 3a4 4 0 0 1-5.6 0Z"/>',
  chart: '<path fill="currentColor" d="M4 19h16v2H4v-2Zm2-8h3v6H6v-6Zm4.5-5h3v11h-3V6ZM15 9h3v8h-3V9Z"/>',
  shield: '<path fill="currentColor" d="M12 2 4 5v6.5c0 4.8 3.4 9.3 8 10.5 4.6-1.2 8-5.7 8-10.5V5l-8-3Zm-1 13-4-4 1.4-1.4L11 12.2l4.6-4.6L17 9l-6 6Z"/>',
  layers: '<path fill="currentColor" d="m12 3 9 5-9 5-9-5 9-5Zm0 12.3 7-3.9V15l-7 4-7-4v-3.6l7 3.9Z"/>',
  gear2: '<path fill="currentColor" d="M4 6h10v2H4V6Zm0 5h16v2H4v-2Zm0 5h10v2H4v-2Zm13.5-9.5V4h2v2.5H22v2h-2.5V11h-2V8.5H15v-2h2.5Z"/>',
  refresh: '<path fill="currentColor" d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7Z"/>',
  power: '<path fill="currentColor" d="M11 3h2v10h-2V3Zm-1.6 2.3-1.3-1.5A8 8 0 1 0 20 12a8 8 0 0 0-3.1-6.2l-1.3 1.5A6 6 0 1 1 6 12a6 6 0 0 1 3.4-5.4Z"/>',
  restart: '<path fill="currentColor" d="M12 4V1L7 5.5 12 10V7a5.5 5.5 0 1 1-5.5 5.5H4A8 8 0 1 0 12 4Z"/>',
  copy: '<path fill="currentColor" d="M8 2h9l4 4v12H8V2Zm8 1.5V7h3.5L16 3.5ZM4 6h2v14h11v2H4V6Z"/>',
  trash: '<path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4l1-2ZM5 8h14l-1 13H6L5 8Zm4 2v9h2v-9H9Zm4 0v9h2v-9h-2Z"/>',
  plus: '<path fill="currentColor" d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5Z"/>',
  bolt: '<path fill="currentColor" d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>',
  eye: '<path fill="currentColor" d="M12 5c-5 0-9 4.5-9 7s4 7 9 7 9-4.5 9-7-4-7-9-7Zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm0-6a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"/>',
  eyeOff:
    '<path fill="currentColor" d="M12 6c-.9 0-1.8.14-2.6.4l1.6 1.6c.33-.03.66-.05 1-.05a4 4 0 0 1 3.9 3.1l1.6 1.6A9.5 9.5 0 0 0 21 12c0-2.5-4-6-9-6Zm-7.6-1L3 6.4l2.4 2.4C4.9 9.3 4 10.7 4 12c0 2.5 4 6 8 6 1.4 0 2.7-.36 3.8-.92l2.8 2.8 1.4-1.4L4.4 5ZM12 17a3.9 3.9 0 0 1-3.5-2.1l1.5-1.5c.2.5.6.9 1.1 1.1L12 17Z"/>',
  chevron: '<path fill="currentColor" d="M12 15.5 5.5 9l1.4-1.4L12 12.7l5.1-5.1L18.5 9 12 15.5Z"/>',
  image: '<path fill="currentColor" d="M4 4h16v16H4V4Zm2 2v9l4-4 3 3 3-3 2 2V6H6Zm3 2.5A1.5 1.5 0 1 0 9 12a1.5 1.5 0 0 0 0-3.5Z"/>',
  upload: '<path fill="currentColor" d="M12 3 7 8h3v7h4V8h3l-5-5ZM4 18h16v3H4v-3Z"/>',
};

const icon = (n, size = 15) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}">${ICON[n] || ""}</svg>`;

/* ---------------- 导航 ---------------- */

const NAV = [
  { id: "overview", label: "总览", icon: "overview" },
  { id: "models", label: "模型", icon: "models" },
  { id: "usage", label: "用量", icon: "usage" },
  { id: "settings", label: "设置", icon: "settings" },
  { id: "keys", label: "密钥", icon: "keys" },
  { id: "logs", label: "日志", icon: "logs" },
  { id: "tavern", label: "酒馆", icon: "layers" },
  { id: "tavern_presets", label: "预设", icon: "gear2" },
  { id: "tavern_chars", label: "角色", icon: "shield" },
  { id: "tavern_memory", label: "记忆", icon: "logs" },
  { id: "tavern_plugins", label: "插件", icon: "bolt" },
  { id: "tavern_chat", label: "聊天", icon: "models" },
  { id: "tavern_settings", label: "酒馆设置", icon: "settings" },
  { id: "cognita", label: "养鱼", icon: "bolt" },
  { id: "cognita_brain", label: "智脑内核", icon: "overview" },
  { id: "cognita_chat", label: "🌍 世界", icon: "models" },
  { id: "cognita_memory", label: "三层记忆", icon: "logs" },
  { id: "cognita_graph", label: "3D 图谱", icon: "layers" },
  { id: "cognita_emotion", label: "情绪七轴", icon: "shield" },
  { id: "cognita_usage", label: "养鱼消耗", icon: "usage" },
  { id: "cognita_skills", label: "技能与学习", icon: "gear2" },
  { id: "cognita_bridge", label: "桥接与语音", icon: "bolt" },
  { id: "cognita_settings", label: "核配置", icon: "settings" },
  { id: "play", label: "一起PLAY", icon: "bolt" },
  { id: "play_skills", label: "技能书", icon: "gear2" },
  { id: "play_memory", label: "游戏记忆", icon: "logs" },
  { id: "play_voice", label: "语音设置", icon: "bolt" },
];

const NAV_GROUPS = [
  {
    id: "overview",
    label: "总览",
    icon: "overview",
    children: [
      { id: "models", label: "模型", icon: "models" },
      { id: "usage", label: "用量", icon: "usage" },
      { id: "settings", label: "设置", icon: "settings" },
      { id: "keys", label: "密钥", icon: "keys" },
      { id: "logs", label: "日志", icon: "logs" },
    ],
  },
  {
    id: "tavern",
    label: "酒馆",
    icon: "layers",
    children: [
      { id: "tavern_presets", label: "预设", icon: "gear2" },
      { id: "tavern_chars", label: "角色", icon: "shield" },
      { id: "tavern_memory", label: "记忆", icon: "logs" },
      { id: "tavern_plugins", label: "插件", icon: "bolt" },
      { id: "tavern_chat", label: "聊天", icon: "models" },
      { id: "tavern_settings", label: "酒馆设置", icon: "settings" },
    ],
  },
  {
    id: "cognita",
    label: "养鱼",
    title: "养鱼 · 认知核",
    icon: "bolt",
    children: [
      { id: "cognita_brain", label: "智脑内核", icon: "overview" },
      { id: "cognita_chat", label: "🌍 世界", icon: "models" },
      { id: "cognita_memory", label: "三层记忆", icon: "logs" },
      { id: "cognita_graph", label: "3D 图谱", icon: "layers" },
      { id: "cognita_emotion", label: "情绪七轴", icon: "shield" },
      { id: "cognita_usage", label: "养鱼消耗", icon: "usage" },
      { id: "cognita_skills", label: "技能与学习", icon: "gear2" },
      { id: "cognita_bridge", label: "桥接与语音", icon: "bolt" },
      { id: "cognita_settings", label: "核配置", icon: "settings" },
    ],
  },
  {
    id: "play",
    label: "一起PLAY",
    title: "一起PLAY · 游戏陪玩",
    icon: "bolt",
    children: [
      { id: "play_skills", label: "技能书", icon: "gear2" },
      { id: "play_memory", label: "游戏记忆", icon: "logs" },
      { id: "play_voice", label: "语音设置", icon: "bolt" },
    ],
  },
];

function loadNavOpen() {
  try {
    const raw = localStorage.getItem("g01_nav_open");
    if (raw) return { overview: true, tavern: false, cognita: false, ...JSON.parse(raw) };
  } catch {}
  return { overview: true, tavern: false, cognita: false };
}
state.navOpen = loadNavOpen();

function saveNavOpen() {
  try { localStorage.setItem("g01_nav_open", JSON.stringify(state.navOpen)); } catch {}
}

function syncNavIndicator() {}

let railClockTimer = null;
function updateRailTelemetry() {
  const tEl = document.getElementById("railClockTime");
  const dEl = document.getElementById("railClockDate");
  if (tEl || dEl) {
    const now = new Date();
    const wk = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][now.getDay()];
    if (tEl) tEl.textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    if (dEl) dEl.textContent = `${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")} · ${wk}`;
  }
  const s = state.status;
  const vEl = document.getElementById("railVerTag");
  if (vEl && s?.version) vEl.textContent = `v${s.version}`;
  const dot = document.getElementById("railLiveDot");
  const txt = document.getElementById("railLiveTxt");
  const meta = document.getElementById("railLiveMeta");
  if (dot && txt) {
    const ok = !state.stopped && s?.auth?.ready;
    dot.className = `rail-pulse-dot ${ok ? "is-ok" : "is-warn"}`;
    txt.textContent = state.stopped ? "OFFLINE" : (ok ? "ONLINE · 8787" : "SYNCING…");
  }
  if (meta && s) {
    const acctN = Array.isArray(state.accounts) ? state.accounts.filter((a) => !a.disabled).length : (s.accounts?.active ?? "—");
    const keyN = state.keys?.virtual?.length ?? (s.keys?.count ?? "—");
    meta.textContent = `UP ${dur(s.uptime || 0)} · 账号 ${acctN} · 密钥 ${keyN}`;
  }
}

function renderNav() {
  const nav = $("#nav");
  if (!nav) return;

  const mode = String(state.view || "").startsWith("tavern")
    ? "tavern"
    : (String(state.view || "").startsWith("cognita")
      ? "cognita"
      : (String(state.view || "").startsWith("play") ? "play" : "home"));

  const activeGroupId = mode === "home" ? "overview" : mode;
  state.navOpen[activeGroupId] = true;

  if (nav.dataset.railMode !== mode || !nav.querySelector(".rail-accordion")) {
    nav.dataset.railMode = mode;
    const g = NAV_GROUPS.find((x) => x.id === activeGroupId) || NAV_GROUPS[0];
    const gIdx = mode === "home" ? "01" : (mode === "tavern" ? "02" : (mode === "cognita" ? "03" : "04"));

    if (mode === "home") {
      nav.innerHTML = `
        <div class="rail-brand" data-nav="overview" title="柒 · 星辉中枢">
          <span class="rail-brand-char">柒</span>
        </div>
        <div class="rail-accordion">
          <div class="rail-group is-open" data-group="${g.id}">
            <div class="rail-group-head ${state.view === g.id ? "active" : ""}">
              <button class="rail-group-main" data-nav="${g.id}" title="${g.title || g.label}">
                <span class="rail-idx">${gIdx}</span>${icon(g.icon, 15)}<span>${g.label}</span>
              </button>
            </div>
            <div class="rail-sub-wrap">
              <div class="rail-sub-list">
                ${g.children
                  .map(
                    (c, idx) => `
                  <button class="rail-sub-btn ${state.view === c.id ? "active" : ""}" data-nav="${c.id}" style="--sub-i:${idx}" title="${c.label}">
                    ${icon(c.icon, 14)}<span>${c.label}</span>
                  </button>`
                  )
                  .join("")}
              </div>
            </div>
          </div>
        </div>
        <div class="rail-lower-deck">
          <div class="rail-clock-card">
            <div class="rail-clock-kicker">STARLIGHT // TIME</div>
            <div class="rail-clock-time" id="railClockTime">--:--</div>
            <div class="rail-clock-date" id="railClockDate">--/-- · ---</div>
          </div>
          <div class="rail-telemetry-card">
            <div class="rail-tel-row">
              <span class="rail-pulse-dot is-ok" id="railLiveDot"></span>
              <span class="rail-tel-txt" id="railLiveTxt">ONLINE · 8787</span>
            </div>
            <div class="rail-eq-bars" aria-hidden="true">
              <span></span><span></span><span></span><span></span><span></span>
            </div>
            <div class="rail-tel-meta" id="railLiveMeta">RELAY READY</div>
          </div>
          <div class="rail-micro-actions">
            <button type="button" class="rail-micro-btn" data-copy="http://127.0.0.1:8787/v1" data-label="已复制 Base URL" title="复制本地中转站 Base URL">📋 接口</button>
            <button type="button" class="rail-micro-btn" data-g01-cmd="skin" title="切换星穹主题色">🎨 换色</button>
          </div>
          <div class="rail-ver-bar">
            <span class="rail-ver-tag" id="railVerTag">v${esc(state.status?.version || "1.0.0")}</span>
            <button type="button" class="rail-update-btn" id="btnCheckUpdate" data-check-update="1" title="从 GitHub 检查最新版本">↻ 检查更新</button>
          </div>
        </div>
      `;
    } else {
      const otherRealms = mode === "tavern"
        ? [{ id: "cognita", label: "🐋 切到养鱼", cls: "is-cognita" }, { id: "play", label: "🎮 一起PLAY", cls: "is-play" }]
        : (mode === "cognita"
          ? [{ id: "play", label: "🎮 一起PLAY", cls: "is-play" }, { id: "tavern", label: "🃏 切到酒馆", cls: "is-tavern" }]
          : [{ id: "cognita", label: "🐋 切到养鱼", cls: "is-cognita" }, { id: "tavern", label: "🃏 切到酒馆", cls: "is-tavern" }]);
      const realmBadge = mode === "tavern" ? "ARCANA // 酒馆" : (mode === "cognita" ? "CORE // 养鱼" : "PLAY // 一起PLAY");
      nav.innerHTML = `
        <button type="button" class="rail-return-btn" data-return-home="1" title="返回主界面总览（伴随折光归位动画）">
          <span class="rail-ret-arrow">◀</span>
          <span class="rail-ret-copy">
            <span class="rail-ret-kicker">RETURN</span>
            <span class="rail-ret-lbl">返回主页</span>
          </span>
        </button>
        <div class="rail-accordion">
          <div class="rail-group is-open" data-group="${g.id}">
            <div class="rail-group-head ${state.view === g.id ? "active" : ""}">
              <button class="rail-group-main" data-nav="${g.id}" title="${g.title || g.label}">
                <span class="rail-idx">${gIdx}</span>${icon(g.icon, 15)}<span>${g.label}</span>
              </button>
            </div>
            <div class="rail-sub-wrap">
              <div class="rail-sub-list">
                ${g.children
                  .map(
                    (c, idx) => `
                  <button class="rail-sub-btn ${state.view === c.id ? "active" : ""}" data-nav="${c.id}" style="--sub-i:${idx}" title="${c.label}">
                    ${icon(c.icon, 14)}<span>${c.label}</span>
                  </button>`
                  )
                  .join("")}
              </div>
            </div>
          </div>
        </div>
        <div class="rail-lower-deck">
          ${otherRealms.map((r) => `<button type="button" class="rail-realm-switch ${r.cls}" data-enter-realm="${r.id}">${r.label}</button>`).join("")}
          <div class="rail-crest-strip">${realmBadge}</div>
        </div>
      `;
    }

    if (!railClockTimer) {
      railClockTimer = setInterval(updateRailTelemetry, 15000);
    }
  } else {
    const head = nav.querySelector(".rail-group-head");
    if (head) head.classList.toggle("active", state.view === activeGroupId);
    $$(".rail-sub-btn", nav).forEach((b) => b.classList.toggle("active", b.dataset.nav === state.view));
  }
  updateRailTelemetry();
}

function go(id, evt = null) {
  if (state.busy) return;
  let choreoKey = id;
  let forceRender = false;

  if (id === "appearance") {
    state.settingsTab = "server";
    id = "settings";
    choreoKey = "settings";
    forceRender = true;
  } else if (id === "playground") {
    state.modelsSubTab = "playground";
    id = "models";
    choreoKey = "playground";
    forceRender = true;
  } else if (id === "context") {
    state.logsSubTab = "context";
    id = "logs";
    choreoKey = "context";
    forceRender = true;
  } else if (id === "models" && !forceRender) {
    if (state.view !== "models" && !state.modelsSubTab) state.modelsSubTab = "catalog";
    choreoKey = state.modelsSubTab === "playground" ? "playground" : "models";
  } else if (id === "logs" && !forceRender) {
    if (state.view !== "logs" && !state.logsSubTab) state.logsSubTab = "terminal";
    choreoKey = state.logsSubTab === "context" ? "context" : "logs";
  }

  const prevView = state.view;
  const prevRealm = String(prevView || "").startsWith("tavern") ? "tavern" : (String(prevView || "").startsWith("cognita") ? "cognita" : (String(prevView || "").startsWith("play") ? "play" : "home"));
  const nextRealm = String(id || "").startsWith("tavern") ? "tavern" : (String(id || "").startsWith("cognita") ? "cognita" : (String(id || "").startsWith("play") ? "play" : "home"));
  const isEnteringRealmPortal = nextRealm !== "home" && prevRealm !== nextRealm;
  const isReturningHome = nextRealm === "home" && prevRealm !== "home";

  if (window.G01Stage && nextRealm === "home" && !isReturningHome) {
    window.G01Stage.choreograph(choreoKey, evt);
  }

  if (state.view === id && !forceRender) return;
  if (state.view === "keys" && id !== "keys") state.revealed = {};
  if (state.view === "cognita_graph" && id !== "cognita_graph") window.CognitaGraph?.unmount?.();

  state.view = id;
  if (id === "cognita" || id === "tavern" || id === "play") {
    state.navOpen[id] = true;
    saveNavOpen();
  }
  state.animKey = (state.animKey || 0) + 1;

  const commitView = () => {
    document.body.removeAttribute("data-page");
    document.body.setAttribute("data-active-view", id);
    renderNav();
    render();
    const titleEl = $("#pageTitle");
    if (titleEl) {
      titleEl.classList.remove("title-swap");
      void titleEl.offsetWidth;
      titleEl.classList.add("title-swap");
    }
  };

  if (isEnteringRealmPortal && window.G01PageFX?.runRealmPortal) {
    window.G01PageFX.runRealmPortal(nextRealm, id, commitView, evt);
  } else if (isReturningHome && window.G01PageFX?.runReturnHomePortal) {
    window.G01PageFX.runReturnHomePortal(prevRealm, id, commitView, evt);
  } else if (window.G01PageFX) {
    document.body.removeAttribute("data-page");
    document.body.setAttribute("data-active-view", id);
    window.G01PageFX.run(id, commitView);
  } else {
    commitView();
  }

  if (id === "usage") {
    const runUsageRefresh = () => {
      if (state.view !== "usage") return;
      loadRelayLogs();
      refreshAccountsQuota();
    };
    if (window.__G01_TRANSITIONING__) {
      window.__G01_ON_FX_END__ = window.__G01_ON_FX_END__ || [];
      window.__G01_ON_FX_END__.push(runUsageRefresh);
    } else {
      setTimeout(runUsageRefresh, 760);
    }
  } else {
    refreshLive(false);
  }
  if (id === "logs") {
    if (state.logsSubTab === "context") {
      loadContext();
    } else if (!state.logs.length) {
      api("/api/logs?n=300").then((lg) => {
        state.logs = lg.lines;
        if (state.view === "logs" && state.logsSubTab !== "context") render();
      }).catch(() => {});
    }
  }
}

/** 拉取上下文快照 */
async function loadContext() {
  try {
    const r = await api("/api/context?n=10");
    state.context = r;
    if ((state.ctxIndex || 0) >= (r.items || []).length) state.ctxIndex = 0;
    if (state.view === "context" || (state.view === "logs" && state.logsSubTab === "context")) render();
  } catch (e) {
    toast("读取上下文失败：" + e.message, "err");
  }
}

/* ---------------- 顶栏 ---------------- */

function renderTop() {
  const s = state.status;
  const meta = NAV.find((n) => n.id === state.view) || {};
  const tvTitle = window.TavernModule?.titles?.[state.view] || window.CognitaModule?.titles?.[state.view] || window.PlayModule?.titles?.[state.view];
  $("#pageTitle").textContent = tvTitle || meta.label || "";
  const sub = SUBTITLES[state.view];
  $("#pageSub").textContent = typeof sub === "function" ? sub() : sub || "";

  let pill = "";
  if (state.stopped) pill = `<div class="status-pill bad"><span class="dot"></span>已停止</div>`;
  else if (!s) pill = `<div class="status-pill"><span class="dot"></span>连接中…</div>`;
  else
    pill = `<div class="status-pill ${s.auth?.ready ? "ok" : "bad"}"><span class="dot"></span>${
      s.auth?.ready ? "运行中" : "凭据未就绪"
    } · 已运行 ${dur(s.uptime)}</div>`;

  $("#topActions").innerHTML = `
    ${pill}
    <button class="btn sm" id="btnRefresh" title="刷新数据">${icon("refresh", 14)}刷新</button>
    <button class="btn sm" id="btnRestart" ${state.stopped ? "disabled" : ""} title="重启中转站进程">${icon("restart", 14)}重启</button>
    <button class="btn sm danger" id="btnStop" ${state.stopped ? "disabled" : ""} title="停止中转站">${icon("power", 14)}停止</button>
  `;
  updateRailTelemetry();
}

async function checkAppUpdate(btn) {
  if (btn && btn.disabled) return;
  const origHtml = btn ? btn.innerHTML : "";
  if (btn) {
    btn.disabled = true;
    btn.textContent = "检查中…";
  }
  try {
    const r = await fetch("/api/update/check", { cache: "no-store" });
    const info = await r.json();
    if (!info?.ok) {
      toast(info?.error || "检查更新失败，请稍后重试", "err");
      showUpdateModal(info || { ok: false, currentVersion: state.status?.version || "1.0.0", error: "无法连接 GitHub", releaseUrl: "https://github.com/xiaoqi23232/Cognita/releases" });
    } else if (info.hasUpdate) {
      toast(`发现新版本 v${info.latestVersion}！`, "ok");
      showUpdateModal(info);
    } else {
      toast(`当前已是最新版本 v${info.currentVersion}`, "ok");
      showUpdateModal(info);
    }
  } catch (err) {
    toast(`检查更新出错：${err?.message || err}`, "err");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml || "↻ 检查更新";
    }
  }
}

function showUpdateModal(info) {
  const existing = document.getElementById("p5UpdateBackdrop");
  if (existing) existing.remove();
  const curV = esc(info.currentVersion || state.status?.version || "1.0.0");
  const latV = esc(info.latestVersion || curV);
  const statusBadge = !info.ok
    ? `<span class="badge bad">检查失败</span>`
    : info.hasUpdate
      ? `<span class="badge ok">★ 发现新版本 v${latV}</span>`
      : `<span class="badge ok">✓ 当前已是最新版本</span>`;
  const notesHtml = info.releaseNotes
    ? `<pre class="p5-update-notes">${esc(info.releaseNotes)}</pre>`
    : "";
  const assetsHtml = Array.isArray(info.assets) && info.assets.length
    ? `<div class="p5-update-assets">${info.assets.map((a) => `<a class="btn sm" href="${esc(a.downloadUrl)}" target="_blank" rel="noopener">⬇ ${esc(a.name)}${a.size ? ` (${(a.size / 1048576).toFixed(1)} MB)` : ""}</a>`).join("")}</div>`
    : "";
  const errHtml = !info.ok ? `<div class="muted" style="color:#fda4af;font-size:12.5px">${esc(info.error || "无法连接 GitHub")}</div>` : "";
  const backdrop = document.createElement("div");
  backdrop.id = "p5UpdateBackdrop";
  backdrop.className = "p5-update-backdrop";
  backdrop.innerHTML = `
    <div class="p5-update-modal" role="dialog" aria-modal="true" aria-label="检查更新">
      <div class="p5-update-head">
        <div>
          <div class="p5-update-kicker">COGNITA // UPDATE CHECK</div>
          <h3 style="margin:2px 0 0;font-size:18px;color:#fff">版本与更新检查</h3>
        </div>
        ${statusBadge}
      </div>
      <div class="p5-update-ver-row">
        <div class="p5-update-ver-box"><span class="muted">当前版本</span><strong>v${curV}</strong></div>
        <div class="p5-update-ver-arrow">→</div>
        <div class="p5-update-ver-box"><span class="muted">GitHub 最新</span><strong style="color:${info.hasUpdate ? "#34d399" : "#7dd3fc"}">${info.ok ? `v${latV}` : "—"}</strong></div>
      </div>
      ${errHtml}
      ${notesHtml}
      ${assetsHtml}
      <div class="p5-update-foot">
        <a class="btn pri" href="${esc(info.releaseUrl || "https://github.com/xiaoqi23232/Cognita/releases")}" target="_blank" rel="noopener">↗ 前往 GitHub Releases</a>
        <button type="button" class="btn" id="p5UpdateCloseBtn">关闭</button>
      </div>
    </div>
  `;
  const close = () => {
    backdrop.remove();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (ev) => { if (ev.key === "Escape") close(); };
  backdrop.addEventListener("click", (ev) => {
    if (ev.target === backdrop || ev.target.closest("#p5UpdateCloseBtn")) close();
  });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(backdrop);
}

/* ---------------- 总览 ---------------- */

function maskStars(val) {
  const len = Math.min(18, Math.max(8, Math.round(String(val || "").length * 0.7)));
  return "*".repeat(len);
}

function ovEyeBtn(key, tip = "") {
  const shown = !!state.ovReveal[key];
  return `<button type="button" class="btn sm" data-ov-eye="${esc(key)}" title="${shown ? "点击隐藏" : "点击显示"}${esc(tip)}" style="padding:2px 6px;min-width:0;display:inline-flex;align-items:center">${icon(shown ? "eyeOff" : "eye", 13)}</button>`;
}

function viewOverview() {
  const s = state.status;
  if (!s) return `<div class="empty"><span class="spin"></span> 正在读取状态…</div>`;
  const u = s.usage.windows.month;
  const listenText = `${s.server.host}:${s.server.port}`;

  return `
  <div class="cols fade-in">
    <div>
      <div class="card">
        <div class="card-head">
          <div class="card-title">${icon("link", 16)}接入信息</div>
          <div class="spacer"></div>
          <span class="badge ${s.auth.ready ? "ok" : "bad"}">${s.auth.ready ? "已就绪" : "未就绪"}</span>
        </div>
        <div class="kv">
          <div class="k">Base URL</div>
          <div class="v" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <code class="big" data-live="baseURL">${esc(state.ovReveal.baseURL ? s.server.baseURL : maskStars(s.server.baseURL))}</code>
            ${ovEyeBtn("baseURL", " Base URL")}
            <button class="btn sm" data-copy="${esc(s.server.baseURL)}">${icon("copy", 13)}复制</button>
          </div>
          <div class="k">API 密钥</div>
          <div class="v">${s.client.requireKey ? "用你在「密钥」页创建的密钥" : "未开启校验，随便填一个非空值即可"}</div>
          <div class="k">模型名</div>
          <div class="v"><span class="pill-list">${["deepseek-v4.1-flash", "glm-5.2", "kimi-k3"]
            .map((m) => `<code class="copyable" data-copy="${m}" data-label="已复制模型名" title="点击复制模型名">${m}</code>`)
            .join("")}</span></div>
          ${
            s.server.lanURLs.length
              ? `<div class="k">局域网地址</div><div class="v" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${s.server.lanURLs.map((x) => `<code>${esc(state.ovReveal.lanURLs ? x : maskStars(x))}</code>`).join(" ")}${ovEyeBtn("lanURLs", " 局域网地址")}</div>`
              : ""
          }
          <div class="k">上游</div>
          <div class="v" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <code>${esc(state.ovReveal.upstream ? s.upstream.baseURL : maskStars(s.upstream.baseURL))}</code>
            ${ovEyeBtn("upstream", " 上游地址")}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div class="card-title">${icon("chart", 16)}本月用量</div>
          <div class="spacer"></div>
          <button class="btn sm" data-nav="usage">查看详情</button></div>
        <div class="stat-grid">
          <div class="stat"><div class="label">折算花费</div><div class="value acc" data-live="monthCost">${money(u.cost)}</div></div>
          <div class="stat"><div class="label">请求次数</div><div class="value" data-live="monthReq">${nfmt(u.requests)}</div></div>
          <div class="stat"><div class="label">输入 tokens</div><div class="value" data-live="monthIn">${nfmt(u.prompt)}</div></div>
          <div class="stat"><div class="label">输出 tokens</div><div class="value" data-live="monthOut">${nfmt(u.completion)}</div></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div class="card-title">${icon("gear2", 16)}运行状态</div></div>
        <div class="kv">
          <div class="k">运行时长</div><div class="v" data-live="uptime">${dur(s.uptime)}</div>
          <div class="k">模型路由</div>
          <div class="v"><span class="tag chat">chat ${s.runtime.routing.chat.length}</span>
            <span class="tag messages">messages ${s.runtime.routing.messages.length}</span>
            <span class="tag responses">responses ${s.runtime.routing.responses.length}</span>
            <span class="tag google">google ${s.runtime.routing.google?.length || 0}</span></div>
          <div class="k">监听</div>
          <div class="v" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <code>${esc(state.ovReveal.listen ? listenText : maskStars(listenText))}</code>
            ${ovEyeBtn("listen", " 监听地址")}
          </div>
          <div class="k">内存</div><div class="v muted" data-live="mem">${s.server.memoryMB} MB</div>
          <div class="k">Node</div><div class="v muted"><code>${esc(s.server.node)}</code></div>
          <div class="k">守护进程</div><div class="v">${s.supervised === undefined ? "—" : s.supervised ? '<span class="badge ok">已托管</span>' : '<span class="badge gray">独立运行</span>'}</div>
        </div>
      </div>
    </div>

    <div>
      <div class="card">
        <div class="card-head">
          <div class="card-title">${icon("shield", 16)}上游账户</div>
          <div class="spacer"></div>
          <span data-live-auth-badge>${authBadge(s.auth.health)}</span>
          ${ovEyeBtn("allAccounts", "全部账户")}
          <button class="btn sm" id="addAccount">${icon("plus", 13)}登录账户</button>
          <button class="btn sm" id="checkAuth">${icon("bolt", 13)}检查</button>
        </div>
        <div style="font-size:11.5px;line-height:1.55;color:#94a3b8;padding:7px 10px;margin-bottom:10px;border-radius:6px;background:rgba(56,189,248,0.06);border:1px solid rgba(56,189,248,0.22)">
          <strong style="color:#7dd3fc">支持登录：</strong>OpenCode Go / Zen 订阅账号（点「登录账户」走官方设备码或自动同步本机 OpenCode CLI）及 OpenCode 官方 Key；如需接入 DeepSeek / Claude / OpenAI / 第三方中转站，请在「养鱼核配置」或「酒馆设置 → 自定义外部 API」中配置。
        </div>

        ${renderLoginBox()}

        <div class="acct-list" data-live-accounts>
          ${
            (s.auth.accounts || []).length
              ? s.auth.accounts.map((a) => renderAccountRow(a)).join("")
              : '<div class="empty" style="padding:16px">还没有可用账户</div>'
          }
        </div>
        ${
          s.auth.hiddenCount
            ? `<div class="acct-hidden-line">
                 <button class="linkbtn" id="toggleHiddenAccounts">${
                   state.showHiddenAccounts ? "收起已隐藏的账户" : `已隐藏 ${s.auth.hiddenCount} 个账户，点击查看`
                 }</button>
               </div>`
            : ""
        }
      </div>

      <div class="card">
        <div class="card-head"><div class="card-title">${icon("keys", 16)}访问密钥</div>
          <div class="spacer"></div><button class="btn sm" data-nav="keys">管理</button></div>
        <div class="kv">
          <div class="k">校验</div><div class="v">${s.client.requireKey ? '<span class="badge ok">已开启</span>' : '<span class="badge gray">未开启</span>'}</div>
          <div class="k">虚拟密钥</div><div class="v" data-live="vkeyCount">${s.client.keyCount} 个</div>
          <div class="k">累计请求</div><div class="v"><span data-live="totalReq">${nfmt(s.stats.requests)}</span> <span class="muted">（失败 <span data-live="totalErr">${s.stats.errors}</span>）</span></div>
        </div>
      </div>
    </div>
  </div>`;
}

const modeLabel = (m) =>
  ({ auto: "自动（官方 Key 优先，回退桌面版登录）", key: "仅官方 Key", desktop: "仅桌面版登录" }[m] || m);

/* ---------------- 向量化 / 重排 的展示 ---------------- */

function extraBadges(extra) {
  if (!extra) return "";
  const e = extra.embedding || {};
  const r = extra.rerank || {};
  const embOk = Boolean(e.configured || (e.ollama && e.ollama.models?.length));
  const embText = e.configured ? "向量化·外部" : e.ollama?.models?.length ? "向量化·本机" : "向量化·未配置";
  const rerankText = r.mode === "off" ? "重排·已关" : r.configured ? "重排·专用" : "重排·模型兜底";
  return (
    `<span class="badge ${embOk ? "ok" : "bad"}">${embText}</span>` +
    `<span class="badge ${r.mode === "off" ? "gray" : "info"}">${rerankText}</span>`
  );
}

function extraHelp(extra) {
  const e = extra?.embedding || {};
  const r = extra?.rerank || {};
  const rows = [];

  if (e.ollama?.models?.length) {
    rows.push(
      `<div class="hint" style="margin-bottom:12px">
        ✅ 已在 <code>${esc(e.ollama.url)}</code> 检测到本机向量化模型：
        <b>${esc(e.ollama.models.join(", "))}</b>（地址留空就会自动用它，完全免费）
      </div>`
    );
  } else if (e.configured) {
    rows.push(`<div class="hint" style="margin-bottom:12px">✅ 向量化走外部服务：<code>${esc(e.baseURL)}</code></div>`);
  } else {
    rows.push(
      `<div class="hint warn" style="margin-bottom:12px">
        ⚠️ 没有可用的向量化服务。最省事的办法是装 <a href="https://ollama.com" target="_blank" style="color:#1b5fc4">Ollama</a> 然后执行
        <code>ollama pull bge-m3</code>，中转站会自动识别；也可以在下面填一个兼容 OpenAI 的向量化服务地址。
      </div>`
    );
  }

  if (r.mode === "llm" || (r.mode === "auto" && !r.configured)) {
    rows.push(
      `<div class="hint" style="margin-bottom:12px">
        重排目前用 <b>对话模型兜底打分</b>（<code>${esc(r.llmModel || "glm-5.3-flash-nothink")}</code>）。
        能用，但质量不如专用重排模型。<br />
        建议填一个专用服务（例如硅基流动的 <code>BAAI/bge-reranker-v2-m3</code>，有免费额度）。
      </div>`
    );
  }

  return rows.join("");
}

/** 手动登录的提示框（设备码） */
function renderLoginBox() {
  const l = state.login;
  if (!l) return "";
  if (l.error) {
    return `<div class="login-box error">
      <div><b>登录失败：</b>${esc(l.error)}</div>
      <div style="margin-top:8px"><button class="btn sm" id="cancelLogin">关闭</button></div>
    </div>`;
  }
  return `<div class="login-box">
    <div class="login-title">在浏览器打开下面这个地址，输入验证码完成登录</div>
    <div class="login-code">${esc(l.userCode || "……")}</div>
    <div class="login-actions">
      <button class="btn sm" data-copy="${esc(l.verifyUrl || "")}" data-label="已复制登录地址">${icon("copy", 13)}复制地址</button>
      <a class="btn sm" href="${esc(l.verifyUrl || "#")}" target="_blank" rel="noopener">${icon("link", 13)}打开登录页</a>
      <button class="btn sm" id="cancelLogin">取消</button>
    </div>
    <div class="muted" style="margin-top:8px">
      ${l.status === "slow_down" ? "请稍等，正在放慢检查频率…" : '● 等待授权中…'}（每 ${l.interval || 5} 秒检查一次）
    </div>
  </div>`;
}

/** 一个上游账户卡片（双行结构，展示真实月周期重置与实时 5h/周/月额度） */
function renderAccountRow(a) {
  const isKey = a.kind === "key";
  const isUnsub = a.health === "unsubscribed" || a.quota?.status === "unsubscribed";
  const healthMap = {
    ok: ["ok", "可用"],
    cooldown: ["warn", "冷却中"],
    unsubscribed: ["bad", "订阅已到期"],
    expired: ["bad", "已过期"],
    disabled: ["gray", "已停用"],
  };
  const [cls, label] = healthMap[a.health] || ["gray", a.health || "未知"];
  const qm = a.quota?.monthly?.percent;
  const qw = a.quota?.weekly?.percent;
  const qr = a.quota?.rolling?.percent;
  const qCls = qm == null ? "" : qm >= 85 ? "high" : qm >= 60 ? "mid" : "low";
  const reason = a.reason || a.quota?.detail ? String(a.reason || a.quota?.detail).replace(/\s+/g, " ").slice(0, 120) : "";

  const cycleText = isKey
    ? "长期有效"
    : isUnsub
      ? "需续费或停用/隐藏"
      : formatCycleReset(a.quota?.monthly?.resetsAt) || "登录态自动续期";

  let quotaHtml = '<span class="muted">正在同步额度…</span>';
  if (isUnsub) {
    quotaHtml = `<span class="acct-unsub-msg" title="${esc(reason)}">Go 订阅已到期（请求会自动跳过此账户）</span>`;
  } else if (a.quota?.status === "unauthorized") {
    quotaHtml = `<span class="acct-unsub-msg" title="${esc(reason)}">登录态已失效，请重新登录</span>`;
  } else if (a.quota?.status === "error") {
    quotaHtml = `<span class="acct-err-msg" title="${esc(reason)}">${esc(a.quota.error || "额度查询失败")}（稍后重试）</span>`;
  } else if (qm != null) {
    quotaHtml = `<span>5h <b>${(qr ?? 0).toFixed(0)}%</b> · 周 <b>${(qw ?? 0).toFixed(0)}%</b> · 月 <b class="${qCls}">${qm.toFixed(0)}%</b></span><span class="acct-bar ${qCls}"><i style="width:${Math.min(100, Math.max(0, qm)).toFixed(0)}%"></i></span>`;
  }

  const isOwn = String(a.id).startsWith("desktop:own_") || String(a.id).startsWith("own_");
  const acctKey = "acct:" + a.id;
  const acctShown = Boolean(state.ovReveal.allAccounts || state.ovReveal[acctKey]);
  const shownLabel = acctShown ? esc(a.label) : maskStars(a.label);
  const shownKeyMask = acctShown ? esc(a.masked || "") : "********";

  return `<div class="acct-row ${a.active ? "active" : ""} ${a.disabled ? "is-off" : ""} ${a.hidden ? "is-hidden" : ""} ${isUnsub && !a.disabled ? "is-unsub" : ""}">
    <div class="acct-top">
      <div class="acct-identity">
        <span class="acct-kind ${isKey ? "key" : "desktop"}">${isKey ? "API Key" : "桌面版"}</span>
        <span class="acct-label" title="${acctShown ? `${esc(a.label)}${reason ? " — " + esc(reason) : ""}` : "已隐藏，点旁边眼睛图标显示"}">${shownLabel}${
          isKey ? ` · <code>${shownKeyMask}</code>` : ""
        }</span>
        <button type="button" class="acct-toggle" data-ov-eye="${esc(acctKey)}" title="${acctShown ? "点击隐藏账户" : "点击显示账户"}" style="padding:1px 5px;display:inline-flex;align-items:center;flex-shrink:0">${icon(acctShown ? "eyeOff" : "eye", 12)}</button>
      </div>
      <span class="badge ${cls}" title="${esc(reason)}">${label}${a.health === "cooldown" && a.cooldownLeft ? ` ${a.cooldownLeft}s` : ""}</span>
    </div>
    <div class="acct-quota-line">${quotaHtml}</div>
    <div class="acct-bottom">
      <span class="acct-life" title="${a.quota?.monthly?.resetsAt ? `月额度重置时间：${timeStr(a.quota.monthly.resetsAt)}` : isUnsub ? "Go 订阅已结束" : "登录态会自动续期"}">${esc(cycleText)}</span>
      <div class="acct-ops">
        <button class="acct-toggle" data-acct-toggle="${esc(a.id)}" data-acct-on="${a.disabled ? "0" : "1"}"
          title="${a.disabled ? "启用这个账户" : "停用这个账户"}">${a.disabled ? "启用" : "停用"}</button>
        ${
          a.hidden
            ? `<button class="acct-toggle" data-acct-hide="${esc(a.id)}" data-acct-hidden="0" title="重新显示这个账户">显示</button>`
            : `<button class="acct-toggle" data-acct-hide="${esc(a.id)}" data-acct-hidden="1" title="从列表收起（不再参与轮换，可随时恢复）">隐藏</button>`
        }
        ${isOwn ? `<button class="acct-toggle danger" data-acct-remove="${esc(a.id)}" title="从中转站删除这个账户">删除</button>` : ""}
      </div>
    </div>
  </div>`;
}

/** 设备码登录轮询 */
let _loginTimer = null;

function stopLoginPolling() {
  if (_loginTimer) {
    clearTimeout(_loginTimer);
    _loginTimer = null;
  }
}

function startLoginPolling() {
  stopLoginPolling();
  const tick = async () => {
    const l = state.login;
    if (!l || l.error) return;
    try {
      const r = await api("/api/accounts/login/poll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceCode: l.deviceCode, server: l.server }),
      });
      if (r.status === "done") {
        state.login = null;
        stopLoginPolling();
        state.status = await api("/api/status");
        const acc = await api("/api/accounts").catch(() => null);
        if (acc && state.status?.auth) state.status.auth.accounts = acc.accounts;
        render();
        return toast(`登录成功：${r.account?.email || ""} ${r.account?.org ? "· " + r.account.org : ""}`, "ok");
      }
      if (r.status === "error") {
        state.login = { ...l, error: r.error || "授权失败" };
        stopLoginPolling();
        return render();
      }
      // pending / slow_down：继续等
      state.login = { ...l, status: r.status, interval: r.status === "slow_down" ? (l.interval || 5) + 2 : l.interval };
      render();
      _loginTimer = setTimeout(tick, (state.login.interval || 5) * 1000);
    } catch (e) {
      state.login = { ...l, error: e.message };
      stopLoginPolling();
      render();
    }
  };
  _loginTimer = setTimeout(tick, (state.login.interval || 5) * 1000);
}

/** 凭据健康度 → 徽标 */
function authBadge(health) {
  const s = health?.status;
  const map = {
    ok: ["ok", "正常"],
    apikey: ["ok", "API Key"],
    expiring: ["warn", "即将到期"],
    expired: ["bad", "已过期"],
    failed: ["bad", "续期失败"],
    missing: ["bad", "未配置"],
  };
  const [cls, label] = map[s] || ["gray", "未知"];
  const days = health?.days != null && s === "ok" ? ` · ${health.days.toFixed(0)} 天` : "";
  return `<span class="badge ${cls}">${label}${days}</span>`;
}

/* ---------------- 模型 ---------------- */

function filteredModels() {
  const f = state.filter;
  const list = state.models.filter((m) => {
    if (f.route !== "all" && m.route !== f.route) return false;
    if (f.onlyFree && !m.free) return false;
    if (f.caps.length) {
      const c = m.capabilities || {};
      if (!f.caps.every((x) => c[x])) return false;
    }
    if (f.q) {
      const q = f.q.toLowerCase();
      if (!m.id.toLowerCase().includes(q) && !(m.name || "").toLowerCase().includes(q)) return false;
    }
    return true;
  });
  return { list, size: state.pageSize.models };
}

/** 1000000 -> 1M，262144 -> 262K */
function fmtTokens(n) {
  if (!n || !Number.isFinite(n)) return "—";
  if (n >= 1_000_000) {
    const v = n / 1_000_000;
    return (Number.isInteger(v) ? v : v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")) + "M";
  }
  if (n >= 1000) return Math.round(n / 1000) + "K";
  return String(n);
}

function capBadges(m) {
  const c = m.capabilities;
  if (!c) return '<span class="cap none">未标注</span>';
  const out = [];
  if (c.vision) out.push('<span class="cap vision">图像</span>');
  if (c.tools) out.push('<span class="cap tools">工具</span>');
  if (c.reasoning) out.push('<span class="cap reasoning">思考</span>');
  if (c.json) out.push('<span class="cap json">JSON</span>');
  return out.length ? out.join("") : '<span class="cap none">纯文本</span>';
}

function renderModelsCards(list) {
  const shown = pageSlice(list, "models");
  if (!shown.length) return '<div class="empty">没有匹配的模型，试试清空筛选条件</div>';
  return `<div class="model-grid">
    ${shown
      .map((m) => {
        const off = m.deprecated || m.unavailable;
        const priceTxt = m.free ? "免费" : m.price ? `$${m.price.in} / $${m.price.out}` : "—";
        const limitTxt = m.limit === null ? "不限" : m.limit ? "$" + m.limit : "—";
        return `<div class="model-card ${off ? "is-off" : ""}">
          <div class="model-card-head">
            <div class="model-card-title">
              <span class="model-card-id" data-copy="${esc(m.id)}" data-label="已复制模型 ID" title="点击复制 ${esc(m.id)}">${esc(m.id)}</span>
              <span class="model-card-name" title="${esc(m.name || "")}">${esc(m.name || m.id)}</span>
            </div>
            <div class="model-card-tags">
              <span class="tag ${m.route}">${m.route}</span>
              ${m.free ? '<span class="tag free">免费</span>' : ""}
              ${m.consoleOnly ? '<span class="badge warn" title="Console 按量付费模型">按量</span>' : ""}
              ${m.deprecated ? '<span class="badge bad">已下线</span>' : ""}
              ${m.unavailable ? '<span class="badge bad">不可用</span>' : ""}
              ${m.restricted ? '<span class="badge warn">区域受限</span>' : ""}
            </div>
          </div>

          <div class="capset">${capBadges(m)}</div>

          <div class="model-specs">
            <div class="model-spec"><span>上下文</span><b>${fmtTokens(m.context)}</b></div>
            <div class="model-spec"><span>价格 ($/M)</span><b>${priceTxt}</b></div>
            <div class="model-spec"><span>月额度</span><b>${limitTxt}</b></div>
          </div>

          <div class="model-card-foot">
            <button class="btn xs" data-copy="${esc(m.id)}" data-label="已复制模型 ID">${icon("copy", 12)}复制 ID</button>
            ${
              !off
                ? `<button class="btn xs primary" data-try-model="${esc(m.id)}">去测试</button>`
                : '<span class="muted">当前不可调用</span>'
            }
          </div>
        </div>`;
      })
      .join("")}
  </div>`;
}

function renderModelsTable(list) {
  const shown = pageSlice(list, "models");
  return `<div class="table-wrap">
      <table>
        <thead><tr>
          <th>模型 ID</th><th class="col-md">名称</th><th>能力</th>
          <th class="col-lg" style="text-align:right">上下文</th>
          <th class="col-lg">协议</th>
          <th style="text-align:right">输入 / 输出（$/M）</th><th style="text-align:right" class="col-sm">月额度</th>
        </tr></thead>
        <tbody>
          ${
            shown
              .map(
                (m) => `<tr class="${m.deprecated ? "row-off" : ""}">
            <td><span class="model-id-cell"><code class="copyable" data-copy="${esc(m.id)}" data-label="已复制模型 ID" title="点击复制模型 ID">${esc(m.id)}</code>${
                  !m.deprecated && !m.unavailable
                    ? `<button class="btn xs ghost model-try" data-try-model="${esc(m.id)}" title="在测试页试用这个模型">测试</button>`
                    : ""
                }${m.deprecated ? '<span class="badge bad" title="上游已不再提供这个模型，调用会返回 410">已下线</span>' : ""}${
                  m.unavailable ? '<span class="badge bad" title="上游报「Unsupported model」，暂时不可用">不可用</span>' : ""
                }</span></td>
            <td class="col-md">${esc(m.name)}</td>
            <td><span class="capset">${capBadges(m)}</span></td>
            <td class="col-lg num" title="${m.context ? `最大输入 ${m.context.toLocaleString()} tokens${m.maxOutput ? `，最大输出 ${m.maxOutput.toLocaleString()}` : ""}` : "官方模型库里没有这个模型的数据"}">${fmtTokens(m.context)}</td>
            <td class="col-lg"><span class="proto-cell"><span class="tag ${m.route}">${m.route}</span>${m.consoleOnly ? '<span class="badge warn" title="这是 Console 按量付费模型，需要账户余额">按量</span>' : ""}</span></td>
            <td class="num">${m.free ? '<span class="tag free">免费</span>' : m.price ? `$${m.price.in} / $${m.price.out}` : "—"}</td>
            <td class="num col-sm">${m.limit === null ? "不限" : m.limit ? "$" + m.limit : "—"}${m.restricted ? ' <span class="badge warn">区域受限</span>' : ""}</td>
          </tr>`
              )
              .join("") || '<tr><td colspan="7"><div class="empty">没有匹配的模型，试试清空筛选条件</div></td></tr>'
          }
        </tbody>
      </table>
    </div>`;
}

function viewModels() {
  const f = state.filter;
  const { list, size } = filteredModels();
  const total = state.models.length;
  const freeCount = state.models.filter((m) => m.free).length;
  const reasonCount = state.models.filter((m) => m.capabilities?.reasoning).length;
  const visionCount = state.models.filter((m) => m.capabilities?.vision).length;

  const CAPS = [
    ["vision", "图像"],
    ["tools", "工具"],
    ["reasoning", "思考"],
    ["json", "JSON"],
  ];

  return `
  <div class="p5-hud-frame p5-models-frame fade-in">
    <div class="p5-models-kpis">
      <div class="stat is-cyan">
        <div class="label">全部模型${freeCount > 0 ? ` <span class="badge ok" style="margin-left:4px">${freeCount} 免费</span>` : ""}</div>
        <div class="value">${total}<small>个</small></div>
      </div>
      <div class="stat is-sky">
        <div class="label">当前匹配</div>
        <div class="value acc" id="modelMatchCount">${list.length}<small>个</small></div>
      </div>
      <div class="stat is-violet">
        <div class="label">支持思考</div>
        <div class="value p5-kpi-violet">${reasonCount}<small>个</small></div>
      </div>
      <div class="stat is-emerald">
        <div class="label">支持图像</div>
        <div class="value ok">${visionCount}<small>个</small></div>
      </div>
    </div>

    <div class="card p5-models-bar">
      <div class="filter-bar">
        <div class="filter-row">
          <div class="grow"><input type="text" id="mq" placeholder="搜索模型 ID 或名称…" value="${esc(f.q)}" /></div>
          <div class="seg" id="modelViewSeg">
            <button data-model-view="cards" class="${state.modelView !== "table" ? "on" : ""}">卡片</button>
            <button data-model-view="table" class="${state.modelView === "table" ? "on" : ""}">列表</button>
          </div>
          <label class="switch"><input type="checkbox" id="freeOnly" ${f.onlyFree ? "checked" : ""} /><span class="track"></span>只看免费</label>
          <button class="btn sm" id="refreshModels">${icon("refresh", 13)}刷新</button>
        </div>
        <div class="filter-row">
          <span class="filter-label">协议</span>
          <div class="seg" id="routeSeg">
            ${["all", "chat", "messages", "responses", "google"]
              .map((r) => `<button data-route="${r}" class="${f.route === r ? "on" : ""}">${r === "all" ? "全部" : r}</button>`)
              .join("")}
          </div>
          <span class="filter-label">能力</span>
          <div class="seg" id="capSeg">
            ${CAPS.map(([k, label]) => `<button data-cap="${k}" class="${f.caps.includes(k) ? "on" : ""}">${label}</button>`).join("")}
          </div>
        </div>
      </div>
    </div>

    <div class="p5-models-scroll">
      <div data-list="models">${(state.modelView === "table" ? renderModelsTable(list) : renderModelsCards(list)) + renderPager("models", list.length, size)}</div>

      <details class="p5-models-legend">
        <summary>💡 能力实测与上下文说明（点击展开）</summary>
        <div class="p5-models-legend-body">
          点击任意<b>模型 ID</b> 可一键复制，点「<b>去测试</b>」可直接带着该模型跳到测试页。<br />
          「图像 / 工具 / 思考 / JSON」均为各模型实测能力：图像 = 支持视觉识图，工具 = 返回 <code>tool_calls</code>，思考 = 返回 <code>reasoning_content</code>，JSON = 严格 JSON 输出；「上下文」为官方最大输入窗口，中转站不做截断。
        </div>
      </details>
    </div>
  </div>`;
}

/* ---------------- 测试 ---------------- */

function viewPlayground() {
  const e = state.editor;
  const groups = groupModels();

  return `
  <div class="p5-hud-frame p5-play-frame fade-in">
    <div class="p5-play-scroll">
      <div class="cols">
        <div class="card">
          <div class="card-head"><div class="card-title">${icon("playground", 16)}请求</div></div>

          <label class="field"><span>模型</span>
            <select id="pModel">
              ${groups
                .map(
                  (g) => `<optgroup label="${esc(g.label)}">${g.items
                    .map((m) => `<option value="${esc(m.id)}" ${m.id === e.model ? "selected" : ""}>${esc(m.id)}</option>`)
                    .join("")}</optgroup>`
                )
                .join("")}
            </select>
            <small>
              要控制思考强度：在模型名后面加 <code>-think-low</code> / <code>-think-medium</code> / <code>-think-high</code> / <code>-think-max</code>；
              完全关掉思考请到「设置 → 思维强度」选「关闭思考」。
            </small>
          </label>

          <label class="field"><span>系统提示（可选）</span>
            <textarea id="pSystem" placeholder="例如：你是一个简洁的中文助手">${esc(e.system)}</textarea></label>

          <label class="field"><span>用户消息</span>
            <textarea id="pPrompt" placeholder="例如：用四个字回答，今天天气如何？">${esc(e.prompt)}</textarea></label>

          <div class="row-between" style="margin-bottom:14px">
            <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
              <label class="field" style="width:120px;margin:0"><span>最大 token</span>
                <input type="number" id="pMax" min="1" max="32000" value="${e.maxTokens}" /></label>
              <label class="switch"><input type="checkbox" id="pStream" ${e.stream ? "checked" : ""} /><span class="track"></span>流式输出</label>
            </div>
            <button class="btn primary" id="pSend">发送测试</button>
          </div>

          <div class="hint">推理模型（GLM / DeepSeek / Qwen）建议最大 token 设到 <b>800</b> 以上，否则思考会把预算吃光、正文为空。</div>
        </div>

        <div class="card">
          <div class="card-head">
            <div class="card-title">${icon("layers", 16)}响应</div>
            <div class="spacer"></div>
            <span id="pBadge">${state.lastTest ? `<span class="badge ${state.lastTest.ok ? "ok" : "bad"}">${state.lastTest.ok ? "成功" : "失败"}</span>` : ""}</span>
          </div>
          <div id="pOut">${state.lastTest ? renderTestResult(state.lastTest) : '<div class="chat-out placeholder">还没测试过，填好左边内容后点「发送测试」</div>'}</div>
          <div id="pStats"></div>
        </div>
      </div>
    </div>
  </div>`;
}

function renderTestResult(r) {
  if (!r.ok)
    return `<div class="chat-out" style="color:#b8332a">${esc(r.error || "请求失败")}</div>
      <div class="muted" style="margin-top:10px">用时 ${r.ms} ms${r.status ? " · HTTP " + r.status : ""}</div>`;
  return `
    ${r.reasoning ? `<div class="reasoning"><b>思考过程（${r.reasoning.length} 字）</b>\n${esc(r.reasoning)}</div>` : ""}
    <div class="chat-out">${esc(r.content) || '<span class="muted">（正文为空）</span>'}</div>
    <div class="muted" style="margin-top:10px">用时 ${r.ms} ms${
      r.usage ? " · " + nfmt(r.usage.total_tokens) + " tokens" : ""
    }${r.finish ? " · 结束原因 " + esc(r.finish) : ""}</div>`;
}

function renderTestStats(r) {
  if (!r?.usage) return "";
  return `<div class="stat-grid" style="margin-top:14px">
    <div class="stat"><div class="label">输入 tokens</div><div class="value">${nfmt(r.usage.prompt_tokens)}</div></div>
    <div class="stat"><div class="label">输出 tokens</div><div class="value">${nfmt(r.usage.completion_tokens)}</div></div>
    <div class="stat"><div class="label">本次花费</div><div class="value acc">${money(r.cost)}</div></div>
  </div>`;
}

function groupModels() {
  const pick = (ids) => ids.map((id) => state.models.find((m) => m.id === id)).filter(Boolean);
  const rec = ["deepseek-v4.1-flash", "glm-5.3-flash", "glm-5.2", "kimi-k3", "minimax-m3", "qwen3.8-flash"];
  // 已下线 / 上游不认的模型不进下拉框，免得选中了只能拿到 410 / 400
  const alive = state.models.filter((m) => !m.deprecated && !m.unavailable);
  const mk = (label, items) => {
    const seen = new Set();
    return { label, items: items.filter((m) => m && !seen.has(m.id) && seen.add(m.id)) };
  };
  return [
    mk("推荐", pick(rec)),
    mk("chat 协议", alive.filter((m) => m.route === "chat")),
    mk("Anthropic 协议", alive.filter((m) => m.route === "messages")),
    mk("Responses 协议", alive.filter((m) => m.route === "responses")),
    mk("Gemini 协议", alive.filter((m) => m.route === "google")),
  ].filter((g) => g.items.length);
}

async function runTest() {
  const btn = $("#pSend");
  btn.disabled = true;
  btn.innerHTML = '<span class="spin"></span> 请求中…';

  const model = $("#pModel").value;
  const system = $("#pSystem").value.trim();
  const prompt = $("#pPrompt").value.trim() || "你好，请用一句话自我介绍";
  const maxTokens = Number($("#pMax").value) || 300;
  const stream = $("#pStream").checked;
  state.editor = { model, system, prompt, maxTokens, stream };

  const messages = [];
  if (system) messages.push({ role: "system", content: system });
  messages.push({ role: "user", content: prompt });

  const t0 = Date.now();
  const paint = () => {
    const out = $("#pOut");
    if (!out) return;
    out.innerHTML = renderTestResult(state.lastTest);
    $("#pStats").innerHTML = renderTestStats(state.lastTest);
    const box = out.querySelector(".chat-out");
    if (box && state.lastTest?.streaming) box.scrollTop = box.scrollHeight;
  };

  try {
    if (stream) {
      state.lastTest = { ok: true, ms: 0, model, content: "", reasoning: "", usage: null, finish: null, cost: null, streaming: true };
      $("#pBadge").innerHTML = '<span class="badge warn">生成中…</span>';
      paint();

      const r = await fetch("/api/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, max_tokens: maxTokens, stream: true }),
      });
      if (!r.ok) throw new Error((await r.text()).slice(0, 200));

      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let acc = "";
      let think = "";
      let lastPaint = 0;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const o = JSON.parse(payload);
            const d = o.choices?.[0]?.delta || {};
            if (d.content) acc += d.content;
            if (d.reasoning_content) think += d.reasoning_content;
            if (o.usage) state.lastTest.usage = o.usage;
            if (o.choices?.[0]?.finish_reason) state.lastTest.finish = o.choices[0].finish_reason;
          } catch {}
        }
        state.lastTest.content = acc;
        state.lastTest.reasoning = think;
        state.lastTest.ms = Date.now() - t0;
        if (Date.now() - lastPaint > 110) {
          lastPaint = Date.now();
          paint();
        }
      }
      state.lastTest.ms = Date.now() - t0;
      state.lastTest.streaming = false;
      state.lastTest.cost = estimateCost(model, state.lastTest.usage);
      $("#pBadge").innerHTML = '<span class="badge ok">成功</span>';
      paint();
    } else {
      const r = await fetch("/api/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, max_tokens: maxTokens }),
      });
      state.lastTest = await r.json();
      $("#pBadge").innerHTML = `<span class="badge ${state.lastTest.ok ? "ok" : "bad"}">${state.lastTest.ok ? "成功" : "失败"}</span>`;
      paint();
    }
    toast("测试完成", "ok");
  } catch (err) {
    state.lastTest = { ok: false, ms: Date.now() - t0, error: err.message };
    $("#pBadge").innerHTML = '<span class="badge bad">失败</span>';
    paint();
    toast("测试失败：" + err.message, "err");
  } finally {
    const b = $("#pSend");
    if (b) {
      b.disabled = false;
      b.textContent = "发送测试";
    }
  }
}

function estimateCost(model, usage) {
  if (!usage) return null;
  const base = String(model).replace(/-nothink$/, "");
  const m = state.models.find((x) => x.id === base);
  if (!m?.price) return null;
  const cached = usage.prompt_tokens_details?.cached_tokens || 0;
  const fresh = Math.max(0, (usage.prompt_tokens || 0) - cached);
  return (fresh * m.price.in + cached * m.price.cached + (usage.completion_tokens || 0) * m.price.out) / 1e6;
}

/* ---------------- 用量 ---------------- */

/** 按当前选中的上游账户取本地中转站的本月统计 */
function currentUsageMonth() {
  const month = state.status?.usage?.windows?.month || { cost: 0, requests: 0, prompt: 0, completion: 0, models: [], byAccount: [] };
  if (!state.usageAccount || state.usageAccount === "all") return month;
  const hit = (month.byAccount || []).find((a) => a.accountId === state.usageAccount);
  return hit || { cost: 0, requests: 0, prompt: 0, completion: 0, models: [] };
}

/** 渲染各账户的实时额度区块（每 5 秒原地刷新 · v60 紧凑 Persona HUD） */
function renderUsageAccounts() {
  const accts = accountListSafe();
  const sel = state.usageAccount || "all";
  const pctClass = (p) => (p >= 85 ? "high" : p >= 60 ? "mid" : "low");
  const barClass = (p) => (p >= 85 ? "bad" : p >= 60 ? "warn" : "ok");

  if (!accts.length) {
    return '<div class="card p5-usage-section"><div class="empty">还没有可用上游账户</div></div>';
  }

  const targetList = sel === "all" ? accts : accts.filter((x) => x.id === sel);
  if (!targetList.length) {
    return '<div class="card p5-usage-section"><div class="empty">找不到该账户</div></div>';
  }

  const isExpired = (a) => a.health === "unsubscribed" || a.quota?.status === "unsubscribed";
  const activeList = targetList.filter((a) => !isExpired(a));
  const expiredList = targetList.filter((a) => isExpired(a));

  const activeHtml = activeList.length
    ? `<div class="p5-quota-grid">
      ${activeList
        .map((a) => {
          const q = a.quota || {};
          const isErr = q.status === "error" || q.status === "unauthorized";
          const cycle = a.kind === "key" ? "长期有效" : formatCycleReset(q.monthly?.resetsAt) || "自动续期";
          const badgeCls = a.health === "ok" ? "ok" : a.health === "cooldown" ? "warn" : "gray";
          const badgeTxt = a.health === "ok" ? "可用" : a.health === "cooldown" ? "冷却中" : a.disabled ? "已停用" : "异常";
          const items = [
            { short: "5H 窗口", d: q.rolling },
            { short: "7D 窗口", d: q.weekly },
            { short: "本月周期", d: q.monthly },
          ];
          return `<div class="card acct-quota-card p5-quota-card">
            <div class="p5-quota-top">
              <span class="acct-kind ${a.kind === "key" ? "key" : "desktop"}">${a.kind === "key" ? "KEY" : "桌面版"}</span>
              <span class="p5-quota-name" title="${esc(a.label)}">${esc(a.label)}</span>
              <span class="p5-quota-cycle">${esc(cycle)}</span>
              <span class="badge ${badgeCls}">${badgeTxt}</span>
            </div>
            ${
              isErr
                ? `<div class="p5-quota-warn">${esc(q.error || "额度同步失败")}</div>`
                : `<div class="p5-quota-meters-3">
              ${items
                .map((it) => {
                  const pct = it.d?.percent ?? null;
                  return `<div class="p5-qmeter">
                    <div class="p5-qmeter-head">
                      <span>${it.short}</span>
                      <b class="${pct === null ? "" : pctClass(pct)}">${pct === null ? "—" : pct.toFixed(1) + "%"}</b>
                    </div>
                    <div class="bar ${pct === null ? "" : barClass(pct)}"><i style="width:${Math.min(100, pct || 0).toFixed(2)}%"></i></div>
                    ${it.d?.resetsAt ? `<div class="p5-qmeter-sub">${timeStr(it.d.resetsAt)}</div>` : '<div class="p5-qmeter-sub">实时同步</div>'}
                  </div>`;
                })
                .join("")}
            </div>`
            }
          </div>`;
        })
        .join("")}
    </div>`
    : "";

  const expiredHtml = expiredList.length
    ? `<div class="p5-expired-stack">${expiredList
        .map(
          (a) => `<div class="p5-quota-expired-bar">
            <span class="acct-kind desktop">${a.kind === "key" ? "KEY" : "桌面版"}</span>
            <span class="p5-quota-name" title="${esc(a.label)}">${esc(a.label)}</span>
            <span class="muted" style="font-size:11px">Go 订阅已到期 · 请求自动跳过</span>
            <span class="badge bad">已到期</span>
          </div>`
        )
        .join("")}</div>`
    : "";

  return `${activeHtml}${expiredHtml}`;
}

function viewUsage() {
  const s = state.status;
  if (!s) return `<div class="empty"><span class="spin"></span> 读取中…</div>`;
  const accts = accountListSafe();
  const sel = state.usageAccount || "all";
  const dayAll = s.usage.windows.day || { cost: 0, requests: 0 };
  const weekAll = s.usage.windows.week || { cost: 0, requests: 0 };
  const monthAll = s.usage.windows.month || { cost: 0, requests: 0, prompt: 0, completion: 0, models: [], byAccount: [] };
  const curMonth = currentUsageMonth();
  const avgIn = curMonth.requests > 0 ? Math.round((curMonth.prompt || 0) / curMonth.requests) : 0;
  const avgOut = curMonth.requests > 0 ? Math.round((curMonth.completion || 0) / curMonth.requests) : 0;

  return `
  <div class="p5-hud-frame p5-usage-frame fade-in">
    <div class="p5-usage-head">
      <div class="acct-tabs p5-usage-tabs">
        <button class="acct-tab ${sel === "all" ? "on" : ""}" data-usage-acct="all">
          全部账户 <span class="badge gray">${accts.length}</span>
        </button>
        ${accts
          .map((a) => {
            const isUnsub = a.health === "unsubscribed" || a.quota?.status === "unsubscribed";
            const pct = a.quota?.monthly?.percent;
            const tag = isUnsub
              ? '<span class="badge bad">到期</span>'
              : pct != null
                ? `<span class="badge ${pct >= 85 ? "bad" : pct >= 60 ? "warn" : "ok"}">${pct.toFixed(0)}%</span>`
                : "";
            return `<button class="acct-tab ${sel === a.id ? "on" : ""}" data-usage-acct="${esc(a.id)}">
              ${esc(a.label)} ${tag}
            </button>`;
          })
          .join("")}
      </div>
      <div class="p5-usage-ops">
        <button class="btn sm" id="refreshQuotaNow">${icon("refresh", 13)}刷新额度</button>
        <button class="btn sm danger" id="resetUsage">清空统计</button>
      </div>
    </div>

    <div class="p5-usage-scroll">
      <div class="p5-usage-kpis">
        <div class="stat is-cyan">
          <div class="label">本月折算花费</div>
          <div class="value acc" ${sel === "all" ? 'data-live="monthCost"' : ""}>${money(curMonth.cost)}</div>
          <div class="stat-sub">今日 ${money(dayAll.cost)} · 本周 ${money(weekAll.cost)}</div>
        </div>
        <div class="stat is-violet">
          <div class="label">请求次数</div>
          <div class="value p5-kpi-violet" ${sel === "all" ? 'data-live="monthReq"' : ""}>${nfmt(curMonth.requests)}</div>
          <div class="stat-sub">今日 ${nfmt(dayAll.requests)} 次 · 本周 ${nfmt(weekAll.requests)} 次</div>
        </div>
        <div class="stat is-emerald">
          <div class="label">输入 Tokens</div>
          <div class="value ok" ${sel === "all" ? 'data-live="monthIn"' : ""}>${nfmt(curMonth.prompt)}</div>
          <div class="stat-sub">均值 ${nfmt(avgIn)} tok / 次</div>
        </div>
        <div class="stat is-amber">
          <div class="label">输出 Tokens</div>
          <div class="value p5-kpi-amber" ${sel === "all" ? 'data-live="monthOut"' : ""}>${nfmt(curMonth.completion)}</div>
          <div class="stat-sub">均值 ${nfmt(avgOut)} tok / 次</div>
        </div>
      </div>

      <div data-live-usage-accounts>${renderUsageAccounts()}</div>

      <div class="card p5-usage-section">
        <div class="card-head">
          <div class="card-title">${icon("layers", 15)}模型消耗分布${sel !== "all" ? ` · ${esc(accountLabelById(sel))}` : ""}</div>
          <div class="spacer"></div>
          ${
            sel === "all" && (monthAll.byAccount || []).length > 0
              ? `<div class="p5-acct-chips">${monthAll.byAccount
                  .map(
                    (ac) => `<span class="p5-acct-chip" title="${esc(ac.accountLabel)}">${esc(ac.accountLabel)}: <b>${money(ac.cost)}</b> · ${nfmt(ac.requests)}次</span>`
                  )
                  .join("")}</div>`
              : ""
          }
        </div>
        <div data-list="usage">${renderUsageList(curMonth)}</div>
      </div>

      <div class="card p5-usage-section">
        <div class="card-head">
          <div class="card-title">${icon("keys", 15)}最近中转请求${sel !== "all" ? ` · ${esc(accountLabelById(sel))}` : ""}</div>
          <div class="spacer"></div>
          <span class="badge purple">按账户 + 密钥</span>
        </div>
        <div data-list="relayLogs">${renderRelayLogs(state.relayLogs)}</div>
      </div>
    </div>
  </div>`;
}

function renderRecent(list) {
  if (!list) return `<div class="empty"><span class="spin"></span> 正在读取官方请求记录…</div>`;
  if (!list.length) return `<div class="empty">官方还没有返回请求记录</div>`;

  const shown = pageSlice(list, "recent");
  return `<div class="table-wrap"><table>
      <thead><tr>
        <th>时间</th><th>模型</th>
        <th style="text-align:right">输入</th><th style="text-align:right">输出</th>
        <th style="text-align:right">花费</th><th>来源</th><th>状态</th>
      </tr></thead>
      <tbody>
        ${shown
          .map(
            (r) => `<tr>
          <td class="num">${new Date(r.at).toLocaleString("zh-CN", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</td>
          <td><code>${esc(r.model)}</code></td>
          <td class="num">${nfmt(r.input)}</td>
          <td class="num">${nfmt(r.output)}</td>
          <td class="num">$${r.cost.toFixed(6)}</td>
          <td><span class="badge ${r.app === "desktop" ? "info" : r.app === "unknown" ? "gray" : "purple"}">${esc(r.app)}</span></td>
          <td>${
            r.outcome === "succeeded"
              ? '<span class="badge ok">成功</span>'
              : `<span class="badge bad" title="${esc(r.outcome)}">${esc(String(r.outcome).slice(0, 10))}</span>`
          }</td>
        </tr>`
          )
          .join("")}
      </tbody>
    </table></div>
    ${renderPager("recent", list.length, state.pageSize.recent)}`;
}

/** 中转站自己的请求记录（按上游账户 + 访问密钥归属） */
function renderRelayLogs(data) {
  if (!data) return `<div class="empty"><span class="spin"></span> 正在读取中转站记录…</div>`;
  const sel = state.usageAccount || "all";
  const allLogs = data.logs || [];
  const list = sel === "all" ? allLogs : allLogs.filter((e) => e.accountId === sel);
  if (!list.length) {
    return `<div class="empty">${sel === "all" ? "还没有经过中转站的请求" : "这个账户还没有经过中转站的请求"}<br /><span class="muted">用访问密钥发一条就会出现在这里</span></div>`;
  }
  const shown = pageSlice(list, "relayLogs");
  return `<div class="table-wrap"><table>
      <thead><tr>
        <th>时间</th><th>上游账户</th><th>密钥</th><th>模型</th>
        <th style="text-align:right">输入</th><th style="text-align:right">输出</th>
        <th style="text-align:right">花费</th><th>状态</th>
      </tr></thead>
      <tbody>
        ${shown
          .map(
            (e) => `<tr>
          <td class="num">${new Date(e.t).toLocaleString("zh-CN", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</td>
          <td><span class="badge ${e.accountId ? "info" : "gray"}">${esc(e.accountLabel || "未区分")}</span></td>
          <td><span class="badge ${e.keyId ? "purple" : "gray"}">${esc(e.keyName)}</span></td>
          <td><code>${esc(e.model)}</code></td>
          <td class="num">${nfmt(e.prompt)}</td>
          <td class="num">${nfmt(e.completion)}</td>
          <td class="num">$${(Number(e.cost) || 0).toFixed(6)}</td>
          <td>${e.ok ? '<span class="badge ok">成功</span>' : '<span class="badge bad">失败</span>'}</td>
        </tr>`
          )
          .join("")}
      </tbody>
    </table></div>
    ${renderPager("relayLogs", list.length, state.pageSize.relayLogs)}`;
}

function renderOfficialModels(logs) {
  if (!logs) return `<div class="empty"><span class="spin"></span> 正在读取官方请求记录…</div>`;
  if (!logs.models.length) return `<div class="empty">官方没有返回数据</div>`;
  const shown = pageSlice(logs.models, "official");
  const maxCost = Math.max(...logs.models.map((m) => m.cost), 1e-9);
  const totalCost = logs.models.reduce((sum, m) => sum + (m.cost || 0), 0) || 1e-9;
  return (
    shown
      .map((m) => {
        const pct = (m.cost / maxCost) * 100;
        const share = (m.cost / totalCost) * 100;
        return `<div class="usage-row">
        <div class="usage-top">
          <span class="usage-name">${esc(m.model)} <span class="badge gray">${share.toFixed(1)}%</span></span>
          <span class="usage-meta">
            <span class="usage-cost">$${m.cost.toFixed(6)}</span> · ${m.requests} 次 · ${nfmt(m.input)}↑ ${nfmt(m.output)}↓
            ${m.cached ? ` · 缓存读 ${nfmt(m.cached)}` : ""}${m.reasoning ? ` · 思考 ${nfmt(m.reasoning)}` : ""}
          </span>
        </div>
        <div class="bar"><i style="width:${pct.toFixed(2)}%"></i></div>
      </div>`;
      })
      .join("") + renderPager("official", logs.models.length, state.pageSize.official)
  );
}

function renderUsageList(month) {
  if (!month.models.length)
    return `<div class="empty">本月还没有经过中转站的请求<br /><span class="muted">去「测试」页发一条试试</span></div>`;
  const totalCost = month.models.reduce((sum, x) => sum + (Number(x.cost) || 0), 0) || 1e-9;
  const maxCost = Math.max(...month.models.map((x) => Number(x.cost) || 0), 1e-9);
  const shown = pageSlice(month.models, "usage");
  return (
    shown
      .map((m) => {
        const share = ((Number(m.cost) || 0) / totalCost) * 100;
        const barPct = m.percent !== null && m.percent !== undefined ? m.percent : ((Number(m.cost) || 0) / maxCost) * 100;
        const cls = (m.percent ?? 0) >= 85 ? "bad" : (m.percent ?? 0) >= 60 ? "warn" : "";
        return `<div class="usage-row">
      <div class="usage-top">
        <span class="usage-name">${esc(m.model)} <span class="badge info">${share.toFixed(1)}%</span></span>
        <span class="usage-meta">
          <b>${money(m.cost)}</b>${m.limit ? ` / ${money(m.limit, 2)}` : ""}
          ${m.percent !== null && m.percent !== undefined ? ` · ${m.percent.toFixed(2)}%` : ""}
          · ${m.requests} 次 · ${nfmt(m.prompt)}↑ ${nfmt(m.completion)}↓
        </span>
      </div>
      <div class="bar ${cls}"><i style="width:${Math.max(2, Math.min(100, barPct)).toFixed(2)}%"></i></div>
    </div>`;
      })
      .join("") + renderPager("usage", month.models.length, state.pageSize.usage)
  );
}

/* ---------------- 密钥 ---------------- */

function filteredVirtualKeys() {
  const list = state.keys?.virtual || [];
  const f = state.keyAccountFilter || "all";
  if (f === "all") return list;
  if (f === "auto") return list.filter((k) => !k.accountId);
  return list.filter((k) => k.accountId === f);
}

function viewKeys() {
  const k = state.keys;
  if (!k) return `<div class="empty"><span class="spin"></span> 读取密钥…</div>`;
  const s = state.status;
  const accts = accountListSafe();
  const kf = state.keyAccountFilter || "all";
  const vlist = filteredVirtualKeys();
  const usable = accts.filter((a) => !a.disabled && a.health !== "unsubscribed" && a.quota?.status !== "unsubscribed");
  const unsub = accts.filter((a) => a.health === "unsubscribed" || a.quota?.status === "unsubscribed");
  const masters = k.master || [];

  return `
  <div class="p5-hud-frame p5-keys-frame fade-in">
    <div class="card p5-keys-bar">
      <div class="p5-keys-status-row">
        <span class="badge ${s.client.requireKey ? "ok" : "gray"}">${s.client.requireKey ? "校验已开启" : "免密钥"}</span>
        <span class="badge info">轮换可用 ${usable.length}</span>
        ${unsub.length ? `<span class="badge bad">已到期 ${unsub.length}</span>` : ""}
        <div class="p5-inline-chip">
          <span class="p5-chip-lbl">Base URL</span>
          <code>${esc(s.server.baseURL)}</code>
          <button class="btn sm" data-copy="${esc(s.server.baseURL)}" data-label="已复制 Base URL">${icon("copy", 12)}复制</button>
        </div>
        <div class="p5-inline-chip">
          <span class="p5-chip-lbl">主密钥</span>
          ${
            masters.length
              ? `<code>${esc(maskKey(masters[0]))}</code><button class="btn sm" data-copy="${esc(masters[0])}" data-label="已复制主密钥">${icon("copy", 12)}复制</button>`
              : `<span class="muted">未设置</span><button class="btn sm" data-nav="settings">去配置</button>`
          }
        </div>
      </div>

      <div class="p5-upkey-row">
        <span class="p5-upkey-lbl">${icon("keys", 13)}官方 Key <span class="badge ${k.upstream.length ? "ok" : "gray"}">${k.upstream.length}</span></span>
        <input type="text" id="newUpKey" placeholder="粘贴官方 API Key (oc_sk_…)，留空默认走桌面版登录态" />
        <button class="btn sm primary" id="addUpKey">${icon("plus", 13)}保存</button>
      </div>
      ${
        k.upstream.length
          ? `<div class="p5-upkey-list">
              ${k.upstream
                .map((key, i) => {
                  const t = state.keyTest[i];
                  return `<div class="p5-upkey-item">
                    <div class="p5-upkey-item-head">
                      <span class="badge info">#${i + 1}</span>
                      <code class="p5-upkey-val">${esc(maskKey(key))}</code>
                      <div class="key-actions">
                        <button class="btn sm" data-test-upkey="${i}">${icon("bolt", 12)}${t ? "重测" : "测试"}</button>
                        <button class="btn sm" data-copy="${esc(key)}" data-label="已复制官方 Key">${icon("copy", 12)}复制</button>
                        <button class="btn sm danger" data-del-upkey="${i}">${icon("trash", 12)}删除</button>
                      </div>
                    </div>
                    ${t ? renderKeyTest(t) : ""}
                  </div>`;
                })
                .join("")}
            </div>`
          : ""
      }
    </div>

    <div class="card p5-key-creator">
      <div class="p5-key-form-row1">
        <label class="p5-kf"><span>密钥名称</span><input type="text" id="nkName" placeholder="例如 酒馆专用" /></label>
        <label class="p5-kf"><span>绑定上游账户</span>
          <select id="nkAccount">
            <option value="">自动轮换（全部可用账户）</option>
            ${accts
              .map((a) => {
                const isUnsub = a.health === "unsubscribed" || a.quota?.status === "unsubscribed";
                return `<option value="${esc(a.id)}">仅走：${esc(a.label)}${isUnsub ? "（订阅已到期）" : a.disabled ? "（已停用）" : ""}</option>`;
              })
              .join("")}
          </select>
        </label>
      </div>
      <div class="p5-key-form-row2">
        <label class="p5-kf"><span>token 上限 (0=不限)</span><input type="number" id="nkTokens" placeholder="0" min="0" /></label>
        <label class="p5-kf"><span>次数上限 (0=不限)</span><input type="number" id="nkReqs" placeholder="0" min="0" /></label>
        <button class="btn primary" id="createKey">${icon("plus", 14)}创建密钥</button>
      </div>
    </div>

    <div class="acct-tabs p5-keys-tabs">
      <button class="acct-tab ${kf === "all" ? "on" : ""}" data-key-acct-filter="all">全部 <span class="badge gray">${k.virtual.length}</span></button>
      <button class="acct-tab ${kf === "auto" ? "on" : ""}" data-key-acct-filter="auto">自动轮换 <span class="badge gray">${k.virtual.filter((x) => !x.accountId).length}</span></button>
      ${accts
        .map(
          (a) => `<button class="acct-tab ${kf === a.id ? "on" : ""}" data-key-acct-filter="${esc(a.id)}">${esc(a.label)} <span class="badge gray">${k.virtual.filter((x) => x.accountId === a.id).length}</span></button>`
        )
        .join("")}
    </div>

    <div class="p5-keys-scroll">
      <div data-list="vkeys">${renderVirtualKeys(vlist)}</div>
    </div>
  </div>`;
}

function renderKeyTest(t) {
  if (t.loading) return `<div class="steps"><div class="step"><span class="mk ok">…</span>正在测试…</div></div>`;
  return `<div class="steps" style="margin-top:10px">
    ${(t.steps || [])
      .map((s) => `<div class="step"><span class="mk ${s.ok ? "ok" : "bad"}">${s.ok ? "✓" : "✗"}</span>${esc(s.name)}<span class="detail">${esc(s.detail || "")}</span></div>`)
      .join("")}
    <div class="step" style="margin-top:4px">
      <span class="mk ${t.ok ? "ok" : "bad"}">${t.ok ? "✓" : "✗"}</span>
      ${t.ok ? `可用${t.reply ? "，回复：" + esc(JSON.stringify(t.reply).slice(0, 40)) : ""}` : esc(t.error || "不可用")}
      <span class="detail">${t.ms}ms</span>
    </div>
    ${t.quota ? `<div class="muted" style="margin-top:6px">该密钥的官方额度：5小时 ${t.quota.rolling?.percent ?? "?"}% · 本周 ${t.quota.weekly?.percent ?? "?"}% · 本月 ${t.quota.monthly?.percent ?? "?"}%</div>` : ""}
    ${t.hint ? `<div class="hint warn" style="margin-top:8px">${esc(t.hint)}</div>` : ""}
  </div>`;
}

/** 密钥打码：只露前缀 + 前 6 位，其余用圆点盖住（总长度与原文一致，不泄露信息） */
function maskKey(key) {
  const s = String(key || "");
  const m = /^(sk-[a-z]+-)(.*)$/.exec(s);
  const head = m ? m[1] + m[2].slice(0, 6) : s.slice(0, 6);
  return head + "•".repeat(Math.max(6, s.length - head.length));
}

function renderKeyBody(k) {
  const tPct = k.tokenPercent ?? 0;
  const rPct = k.requestPercent ?? 0;
  const cls = (p) => (p >= 85 ? "bad" : p >= 60 ? "warn" : "");
  const accts = accountListSafe();
  return `<div class="key-body">
    <div class="key-bind-row">
      <span class="muted" style="font-weight:600">上游账户：</span>
      <select data-key-account="${esc(k.id)}">
        <option value="" ${!k.accountId ? "selected" : ""}>自动轮换（全部可用账户）</option>
        ${accts
          .map((a) => {
            const isUnsub = a.health === "unsubscribed" || a.quota?.status === "unsubscribed";
            return `<option value="${esc(a.id)}" ${k.accountId === a.id ? "selected" : ""}>仅走：${esc(a.label)}${isUnsub ? "（订阅已到期）" : a.disabled ? "（已停用）" : ""}</option>`;
          })
          .join("")}
      </select>
    </div>
    <div style="display:grid;gap:9px;margin-bottom:11px">
      <div>
        <div class="row-between" style="margin-bottom:4px">
          <span class="muted">token ${nfmt(k.usedTokens)}${k.limitTokens ? " / " + nfmt(k.limitTokens) : "（不限）"}</span>
          <span class="muted">${k.limitTokens ? k.tokenPercent.toFixed(1) + "%" : ""}</span>
        </div>
        <div class="bar ${cls(tPct)}"><i style="width:${k.limitTokens ? Math.min(100, tPct).toFixed(2) : 0}%"></i></div>
      </div>
      <div>
        <div class="row-between" style="margin-bottom:4px">
          <span class="muted">请求 ${nfmt(k.usedRequests)}${k.limitRequests ? " / " + nfmt(k.limitRequests) : "（不限）"}</span>
          <span class="muted">${k.limitRequests ? k.requestPercent.toFixed(1) + "%" : ""}</span>
        </div>
        <div class="bar ${cls(rPct)}"><i style="width:${k.limitRequests ? Math.min(100, rPct).toFixed(2) : 0}%"></i></div>
      </div>
    </div>
    <div class="key-actions">
      <button class="btn sm" data-key-toggle="${k.id}">${k.enabled ? "禁用" : "启用"}</button>
      <button class="btn sm" data-key-reset="${k.id}">重置用量</button>
      <button class="btn sm" data-key-rotate="${k.id}">换一个密钥</button>
      <button class="btn sm" data-key-edit="${k.id}">改额度</button>
      <button class="btn sm danger" data-key-del="${k.id}">${icon("trash", 13)}删除</button>
    </div>

    <div class="keylog-head">
      <span>最近请求</span>
      <span class="muted" data-keysum="${k.id}">读取中…</span>
    </div>
    <div class="keylog" data-keylog="${k.id}">
      <div class="muted" style="padding:12px"><span class="spin"></span> 正在读取…</div>
    </div>
  </div>`;
}

/** 某个密钥的最近请求表 */
function renderKeyLogs(logs) {
  if (!logs?.length) {
    return '<div class="muted" style="padding:12px">这个密钥还没有被用过。把密钥填到客户端后，这里会显示每一笔请求。</div>';
  }
  return `<div class="table-wrap" style="margin:0">
    <table class="keylog-table">
      <thead><tr>
        <th>时间</th><th>上游账户</th><th>模型</th>
        <th style="text-align:right">输入</th><th style="text-align:right">输出</th>
        <th style="text-align:right">花费</th><th>状态</th>
      </tr></thead>
      <tbody>
        ${logs
          .map(
            (e) => `<tr>
          <td class="num">${timeStr(e.t)}</td>
          <td><span class="badge ${e.accountId ? "info" : "gray"}">${esc(e.accountLabel || accountLabelById(e.accountId) || "未区分")}</span></td>
          <td><code>${esc(e.model)}</code></td>
          <td class="num">${nfmt(e.prompt)}</td>
          <td class="num">${nfmt(e.completion)}</td>
          <td class="num">$${(Number(e.cost) || 0).toFixed(6)}</td>
          <td>${e.ok ? '<span class="badge ok">成功</span>' : '<span class="badge bad">失败</span>'}</td>
        </tr>`
          )
          .join("")}
      </tbody>
    </table>
  </div>`;
}

/** 展开时才去拉请求记录，避免一进页面就发 5 个请求 */
async function loadKeyLogs(id) {
  const box = document.querySelector(`[data-keylog="${id}"]`);
  if (!box) return;
  try {
    const r = await api(`/api/keys/${id}/logs?n=50`);
    // 用户可能已经收起来了
    if (!document.body.contains(box)) return;
    box.innerHTML = renderKeyLogs(r.logs);
    const sum = document.querySelector(`[data-keysum="${id}"]`);
    if (sum) {
      const s = r.summary || {};
      sum.textContent = s.requests
        ? `累计 ${s.requests} 次 · ${nfmt(s.prompt + s.completion)} tokens · $${(s.cost || 0).toFixed(4)}${s.errors ? ` · 失败 ${s.errors} 次` : ""}`
        : "还没用过";
    }
  } catch (e) {
    if (document.body.contains(box)) box.innerHTML = `<div class="muted" style="padding:12px">读取失败：${esc(e.message)}</div>`;
  }
}

function renderVirtualKeys(list) {
  if (!list.length) return '<div class="empty" style="padding:20px">还没有访问密钥</div>';

  const size = state.pageSize.vkeys;
  const shown = pageSlice(list, "vkeys");

  const cards = shown
    .map((k) => {
      const revealed = Boolean(state.revealed[k.id]);
      const expanded = Boolean(state.expanded[k.id]);

      return `<div class="key-card ${k.enabled ? "" : "off"}" data-keyid="${esc(k.id)}">
      <div class="key-top">
        <div class="key-name">
          <b>${esc(k.name)}</b>
          <span class="badge ${k.accountId ? "info" : "gray"}">${esc(k.accountId ? accountLabelById(k.accountId) : "自动轮换")}</span>
          ${k.enabled ? "" : '<span class="badge gray">已禁用</span>'}
          ${k.exhausted ? '<span class="badge bad">额度已用完</span>' : ""}
        </div>
        <span class="muted nowrap">${k.lastUsedAt ? timeStr(k.lastUsedAt) : "从未使用"}</span>
      </div>

      <div class="key-value">
        <span class="keytext ${revealed ? "revealed" : ""}" data-keytext="${esc(k.id)}">${revealed ? esc(k.key) : maskKey(k.key)}</span>
        <button class="btn sm icon" data-eye="${esc(k.id)}" title="${revealed ? "隐藏密钥" : "查看完整密钥"}" aria-label="${revealed ? "隐藏密钥" : "查看完整密钥"}">
          ${icon(revealed ? "eyeOff" : "eye", 14)}
        </button>
        <button class="btn sm" data-copy-key="${esc(k.id)}" data-label="已复制访问密钥">${icon("copy", 13)}复制</button>
      </div>

      <button class="key-toggle" data-detail="${esc(k.id)}" aria-expanded="${expanded}">
        <span class="detail-label">${expanded ? "收起详情" : "展开详情"}</span>
        <span class="caret ${expanded ? "up" : ""}">${icon("chevron", 13)}</span>
      </button>

      ${expanded ? renderKeyBody(k) : ""}
    </div>`;
    })
    .join("");

  return cards + renderPager("vkeys", list.length, size);
}

/* ---------------- 设置中心（分标签精简布局，已合并外观与 G-01） ---------------- */

const SETTINGS_TABS = [
  { id: "server", label: "基础服务", icon: "link" },
  { id: "cred", label: "凭据与上游", icon: "keys" },
  { id: "model", label: "模型与思考", icon: "models" },
  { id: "extra", label: "向量化与重排", icon: "layers" },
];

function viewSettingsAppearancePane() {
  const a = state.appearance;
  if (!a) return `<div class="empty"><span class="spin"></span> 读取外观设置…</div>`;
  const bg = a.background || {};
  const custom = a.customFiles || [];
  const g01Src = state.g01.customSrc || (window.__g01HasStatic ? "/static/g01-mascot.webp" : "");

  return `
  <div class="settings-grid-2">
    <div class="card">
      <div class="card-head">
        <div class="card-title">${icon("image", 16)}窗口背景</div>
        <div class="spacer"></div>
        <span class="badge ${bg.type === "image" ? "info" : "gray"}">${bg.type === "image" ? "自定义图片" : bg.type === "color" ? "纯色" : "星辉预设"}</span>
      </div>
      <div class="bg-grid">
        ${(a.presets || [])
          .map(
            (p) => `<div class="bg-item ${bg.type === "preset" && bg.preset === p.id ? "on" : ""}" data-bg-preset="${p.id}">
          <div class="bg-thumb" style="background:${esc(p.css || "#222")}"></div>
          <div class="caption"><span>${esc(p.name)}</span></div>
        </div>`
          )
          .join("")}
      </div>
      <div class="dropzone" id="dropzone" style="margin-top:14px;padding:16px">
        ${icon("upload", 20)}
        <div style="margin-top:6px;font-weight:600">点击或拖拽上传背景图</div>
        <div class="muted" style="margin-top:3px;font-size:12px">PNG / JPEG / WebP / AVIF，≤ 8MB</div>
      </div>
      <input type="file" id="bgFile" accept="image/*" style="display:none" />
      <div style="display:flex;gap:8px;margin-top:10px">
        <input type="text" id="bgUrl" placeholder="或粘贴网络图片地址 https://…" style="flex:1;min-width:140px" />
        <button class="btn sm" id="useBgUrl">${icon("link", 13)}使用</button>
      </div>
      ${
        custom.length
          ? `<div class="bg-grid" style="margin-top:12px">
        ${custom
          .map((c) => {
            const active = bg.type === "image" && bg.file === c.file;
            return `<div class="bg-item ${active ? "on" : ""}" data-bg-file="${esc(c.file)}">
          <div class="bg-thumb" style="background-image:url('${esc(c.url)}')">${active ? '<span class="bg-using">使用中</span>' : ""}</div>
          <div class="caption">
            <span class="muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.file.slice(0, 12))}…</span>
            <button class="del" data-bg-del="${esc(c.file)}" title="删除">✕</button>
          </div>
        </div>`;
          })
          .join("")}
      </div>`
          : ""
      }
    </div>

    <div style="display:flex;flex-direction:column;gap:16px">
      <div class="card">
        <div class="card-head"><div class="card-title">${icon("bolt", 16)}G-01 星辉看板娘</div></div>
        <div class="g01-setting-row">
          <div class="g01-mini-preview">
            ${g01Src ? `<img src="${esc(g01Src)}" alt="G-01" />` : `<span style="font-size:20px;color:#7dd3fc">✦</span>`}
          </div>
          <div style="flex:1;min-width:160px">
            <label class="switch" style="margin-bottom:8px">
              <input type="checkbox" id="g01Show" ${state.g01.visible ? "checked" : ""} />
              <span class="track"></span>在右下角显示 G-01 互动立绘
            </label>
            <div class="muted" style="font-size:12px">悬停有视差悬浮，点击可触发星芒粒子与实时状态播报</div>
          </div>
        </div>
        <div class="slider-row">
          <span>立绘不透明度</span>
          <input type="range" id="g01Opacity" min="35" max="100" value="${state.g01.opacity}" />
          <span id="g01OpacityV">${state.g01.opacity}%</span>
        </div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn sm" id="g01UploadBtn">${icon("upload", 13)}导入 / 更换立绘</button>
          <input type="file" id="g01File" accept="image/*" style="display:none" />
          ${state.g01.customSrc ? `<button class="btn sm" id="g01ResetImg">恢复默认立绘</button>` : ""}
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div class="card-title">${icon("appearance", 16)}玻璃质感微调</div></div>
        <div class="slider-row">
          <span>背景压暗</span>
          <input type="range" id="apDim" min="0" max="90" value="${Math.round((bg.dim ?? 0.34) * 100)}" />
          <span id="apDimV">${Math.round((bg.dim ?? 0.34) * 100)}%</span>
        </div>
        <div class="slider-row">
          <span>背景模糊</span>
          <input type="range" id="apBlur" min="0" max="20" value="${Math.round(bg.blur || 0)}" />
          <span id="apBlurV">${Math.round(bg.blur || 0)}px</span>
        </div>
        <div class="slider-row">
          <span>面板透度</span>
          <input type="range" id="apShell" min="35" max="100" value="${Math.round((a.shellOpacity ?? 0.86) * 100)}" />
          <span id="apShellV">${Math.round((a.shellOpacity ?? 0.86) * 100)}%</span>
        </div>
        <div class="slider-row">
          <span>卡片透度</span>
          <input type="range" id="apCard" min="35" max="100" value="${Math.round((a.cardOpacity ?? 0.88) * 100)}" />
          <span id="apCardV">${Math.round((a.cardOpacity ?? 0.88) * 100)}%</span>
        </div>
        ${
          bg.type === "image" && bg.url
            ? `<div class="slider-row"><span>水平取景</span><input type="range" id="apPosX" min="0" max="100" value="${bg.posX ?? 50}" /><span id="apPosXV">${bg.posX ?? 50}%</span></div>
               <div class="slider-row"><span>垂直取景</span><input type="range" id="apPosY" min="0" max="100" value="${bg.posY ?? 50}" /><span id="apPosYV">${bg.posY ?? 50}%</span></div>`
            : ""
        }
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          <button class="btn primary" id="saveAppearance">保存外观</button>
          <button class="btn" id="resetAppearance">恢复默认</button>
        </div>
      </div>
    </div>
  </div>`;
}

function viewSettings() {
  const c = state.config;
  if (!c) return `<div class="empty"><span class="spin"></span> 读取设置…</div>`;
  const s = state.status;
  const tab = state.settingsTab && state.settingsTab !== "appearance" ? state.settingsTab : "server";

  let pane = "";
  if (tab === "server") {
    pane = `
    <div class="p5-settings-grid">
      <div class="card p5-set-card">
        <div class="p5-set-kicker">NETWORK // 监听与订阅套餐</div>
        <div class="card-head"><div class="card-title">${icon("link", 16)}网络与套餐</div></div>
        <div style="display:flex;gap:12px;flex-wrap:wrap">
          <label class="field" style="flex:1;min-width:150px"><span>监听地址</span>
            <select id="cHost">
              <option value="127.0.0.1" ${c.host === "127.0.0.1" ? "selected" : ""}>127.0.0.1（仅本机）</option>
              <option value="0.0.0.0" ${c.host === "0.0.0.0" ? "selected" : ""}>0.0.0.0（局域网可访问）</option>
            </select></label>
          <label class="field" style="width:120px"><span>端口</span>
            <input type="number" id="cPort" min="1024" max="65535" value="${c.port}" /></label>
        </div>
        <label class="field"><span>订阅套餐</span>
          <select id="cPlan">
            <option value="go" ${c.plan === "go" ? "selected" : ""}>Go（$10/月）</option>
            <option value="go-plus" ${c.plan === "go-plus" ? "selected" : ""}>Go Plus（$40/月）</option>
          </select>
          <small>影响「用量」页里额度百分比的换算基准</small></label>
        <label class="switch" style="margin-bottom:14px">
          <input type="checkbox" id="cOpenBrowser" ${c.openBrowser ? "checked" : ""} />
          <span class="track"></span>后台启动时自动唤起独立窗口
        </label>
        <div><button class="btn primary" id="saveServer">💾 保存服务设置</button></div>
      </div>

      <div style="display:flex;flex-direction:column;gap:12px">
        <div class="card p5-set-card">
          <div class="p5-set-kicker">SECURITY // 主访问密钥</div>
          <div class="card-head"><div class="card-title">${icon("shield", 16)}主访问密钥</div></div>
          <label class="field" style="margin-bottom:8px"><span>每行一个，留空 = 不校验</span>
            <textarea id="cApiKeys" style="min-height:74px" placeholder="留空即可，一般直接使用「密钥」页里的限额访问密钥">${esc((c.apiKeys || []).join("\n"))}</textarea>
            <small>主密钥不受额度限制；官方 API Key 请在「<b>密钥</b>」页管理。</small>
          </label>
          ${
            (c.apiKeys || []).some((k) => (c.upstream.keys || []).includes(k))
              ? `<div class="hint warn" style="margin-bottom:8px">检测到主密钥与官方 Key 重复 <button class="btn sm" id="fixMasterKey" style="margin-left:8px">一键清空</button></div>`
              : ""
          }
          ${
            (s?.client?.duplicateMasters || 0) > 0
              ? `<div class="hint warn" style="margin-bottom:8px">主密钥与访问密钥重复，会导致额度限制失效 <button class="btn sm" id="dedupeMasterKey" style="margin-left:8px">一键清空</button></div>`
              : ""
          }
        </div>

        <div class="card p5-set-card">
          <div class="p5-set-kicker">BACKUP // 配置导出</div>
          <div class="card-head"><div class="card-title">${icon("copy", 16)}配置备份</div></div>
          <p class="muted" style="margin:0 0 10px;font-size:12px">导出内容包含明文密钥，请注意妥善保管。</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn sm" id="copyConfig">${icon("copy", 13)}复制当前配置</button>
            <button class="btn sm" id="copyEnv">${icon("copy", 13)}复制环境变量</button>
          </div>
        </div>
      </div>
    </div>`;
  } else if (tab === "cred") {
    pane = `
    <div class="card p5-set-card">
      <div class="p5-set-kicker">AUTH // 上游凭据与认证模式</div>
      <div class="card-head"><div class="card-title">${icon("keys", 16)}上游凭据与认证</div></div>
      <label class="field"><span>取用模式</span>
        <select id="cAuthMode">
          <option value="auto" ${c.auth.mode === "auto" ? "selected" : ""}>自动 —— 官方 Key 优先，失败回退桌面版登录（推荐）</option>
          <option value="key" ${c.auth.mode === "key" ? "selected" : ""}>只用官方 API Key</option>
          <option value="desktop" ${c.auth.mode === "desktop" ? "selected" : ""}>只用桌面版登录态</option>
        </select>
        <small>桌面版登录态来自本机 OpenCode OAuth 令牌并自动续期。当前：${esc(s?.auth?.desktopAccount || "未检测到")}</small>
      </label>
      <div style="display:flex;gap:12px;flex-wrap:wrap">
        <label class="field" style="flex:1;min-width:200px"><span>桌面版工作区（可选）</span>
          <input type="text" id="cOrgName" value="${esc(c.auth.orgName || "")}" placeholder="留空 = 自动选可用工作区" /></label>
        <label class="field" style="flex:1.4;min-width:240px"><span>上游地址</span>
          <input type="text" id="cBaseURL" value="${esc(c.upstream.baseURL)}" /></label>
      </div>
      <div><button class="btn primary" id="saveCred">💾 保存凭据设置</button></div>
    </div>`;
  } else if (tab === "model") {
    pane = `
    <div class="card p5-set-card">
      <div class="p5-set-kicker">REASONING // 全局思考强度与别名映射</div>
      <div class="card-head"><div class="card-title">${icon("models", 16)}模型思考强度与别名</div></div>
      <label class="field"><span>全局思维强度（不思考的模型会自动忽略）</span>
        <select id="cThinking">
          <option value="auto" ${c.thinking === "auto" ? "selected" : ""}>跟随客户端（默认推荐）</option>
          <option value="none" ${c.thinking === "none" || c.thinking === "off" ? "selected" : ""}>关闭思考 — 最快最省</option>
          <option value="low" ${c.thinking === "low" ? "selected" : ""}>低 — 轻量思考</option>
          <option value="medium" ${c.thinking === "medium" ? "selected" : ""}>中 — 速度与深度平衡</option>
          <option value="high" ${c.thinking === "high" ? "selected" : ""}>高 — 默认深度</option>
          <option value="max" ${c.thinking === "max" ? "selected" : ""}>最高 — 深度推理（耗时最长）</option>
        </select>
        <small>也可在模型名后临时附加 <code>-think-low</code> / <code>-think-medium</code> / <code>-think-high</code> / <code>-think-max</code>。</small>
      </label>
      <label class="field"><span>模型别名映射（JSON）</span>
        <textarea id="cAliases" style="min-height:130px;font-family:Consolas,monospace">${esc(JSON.stringify(c.aliases || {}, null, 2))}</textarea></label>
      <div><button class="btn primary" id="saveModel">💾 保存模型设置</button></div>
    </div>`;
  } else {
    pane = `
    <div class="p5-settings-grid">
      <div class="card p5-set-card">
        <div class="p5-set-kicker">EMBEDDING // 向量化服务</div>
        <div class="card-head">
          <div class="card-title">${icon("layers", 16)}向量化（Embedding）</div>
          <div class="spacer"></div>
          ${extraBadges(s.extra)}
        </div>
        ${extraHelp(s.extra)}
        <label class="field" style="margin-top:10px"><span>服务地址</span>
          <input type="text" id="cEmbURL" value="${esc(s.extra?.embedding?.baseURL || "")}" placeholder="留空 = 自动使用本机 Ollama" /></label>
        <label class="field"><span>模型名</span>
          <input type="text" id="cEmbModel" value="${esc(s.extra?.embedding?.model || "")}" placeholder="例如 BAAI/bge-m3" /></label>
        <label class="field"><span>密钥（可选）</span>
          <input type="text" id="cEmbKey" value="${esc(s.extra?.embedding?.apiKey || "")}" placeholder="本地服务不用填" /></label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
          <button class="btn primary" id="saveExtra">💾 保存向量化与重排</button>
          <button class="btn" id="detectExtra">${icon("refresh", 13)}探测本机 Ollama</button>
        </div>
      </div>

      <div class="card p5-set-card">
        <div class="p5-set-kicker">RERANK // 检索重排服务</div>
        <div class="card-head"><div class="card-title">${icon("layers", 16)}重排（Rerank）</div></div>
        <label class="field"><span>重排模式</span>
          <select id="cRerankMode">
            ${[
              ["auto", "自动（有专用服务优先，否则对话模型兜底）"],
              ["provider", "只用专用重排服务"],
              ["llm", "只用对话模型兜底打分"],
              ["off", "关闭重排"],
            ]
              .map(([v, t]) => `<option value="${v}" ${(s.extra?.rerank?.mode || "auto") === v ? "selected" : ""}>${t}</option>`)
              .join("")}
          </select></label>
        <label class="field"><span>重排服务地址（可选）</span>
          <input type="text" id="cRerankURL" value="${esc(s.extra?.rerank?.baseURL || "")}" placeholder="例如 https://api.siliconflow.cn/v1" /></label>
        <div style="display:flex;gap:12px;flex-wrap:wrap">
          <label class="field" style="flex:1;min-width:140px"><span>模型名</span>
            <input type="text" id="cRerankModel" value="${esc(s.extra?.rerank?.model || "")}" placeholder="BAAI/bge-reranker-v2-m3" /></label>
          <label class="field" style="flex:1;min-width:140px"><span>密钥（可选）</span>
            <input type="text" id="cRerankKey" value="${esc(s.extra?.rerank?.apiKey || "")}" /></label>
        </div>
        <label class="field"><span>兜底打分模型</span>
          <select id="cRerankLLM">
            ${["glm-5.3-flash", "deepseek-v4.1-flash", "qwen3.8-flash", "glm-5.2"]
              .map((m) => `<option value="${m}" ${(s.extra?.rerank?.llmModel || "glm-5.3-flash") === m ? "selected" : ""}>${m}</option>`)
              .join("")}
          </select></label>
      </div>
    </div>`;
  }

  return `
  <div class="p5-hud-frame p5-settings-frame fade-in">
    <div class="p5-settings-head">
      <div class="p5-set-tabs">
        ${SETTINGS_TABS.map(
          (t) => `<button class="p5-set-tab ${tab === t.id ? "active" : ""}" data-settings-tab="${t.id}"><span>${icon(t.icon, 14)}</span><span>${t.label}</span></button>`
        ).join("")}
      </div>
      <span class="p5-set-live-pill">${esc(c.host)}:${c.port} · ${c.plan === "go-plus" ? "Go Plus" : "Go"}</span>
    </div>
    <div class="p5-settings-scroll">${pane}</div>
  </div>`;
}

/* ---------------- 日志 ---------------- */

function viewContext() {
  const data = state.context;
  const items = data?.items || [];

  const head = `
    <div class="card-head">
      <div class="card-title">${icon("layers", 16)}最近请求的上下文</div>
      <div class="spacer"></div>
      ${
        items.length > 1
          ? `<select class="inp slim" id="ctxPick">${items
              .map(
                (it, i) =>
                  `<option value="${i}" ${i === (state.ctxIndex || 0) ? "selected" : ""}>${new Date(it.at).toLocaleTimeString("zh-CN")} · ${esc(it.model)}</option>`
              )
              .join("")}</select>`
          : ""
      }
      <button class="btn sm" id="ctxRefresh">${icon("refresh", 13)}刷新</button>
      <button class="btn sm" id="ctxClear">${icon("trash", 13)}清空</button>
    </div>`;

  if (!items.length) {
    return `<div class="fade-in"><div class="card">${head}
      <div class="empty" style="padding:30px">
        还没有记录到请求。<br />
        在中转站接上客户端（酒馆）发一条消息，这里就会显示<b>模型实际收到的完整上下文</b>。
      </div>
      <div class="muted" style="margin-top:10px">
        中转站是纯透传的：<b>不会裁剪、不会改写、不会添加任何消息</b>。这里看到的就是客户端发来的原文。
      </div>
    </div></div>`;
  }

  const cur = items[Math.min(state.ctxIndex || 0, items.length - 1)];
  const kinds = cur.messages.reduce((a, m) => ((a[m.kind] = (a[m.kind] || 0) + 1), a), {});
  const kindName = { preset: "预设/系统", summary: "摘要", world: "世界书", ai: "AI 消息", user: "用户消息", other: "其他" };

  const rows = cur.messages
    .map(
      (m) => `<tr>
        <td class="muted">${m.i}</td>
        <td><span class="tag ${m.role === "assistant" ? "messages" : m.role === "user" ? "chat" : "responses"}">${esc(m.role)}</span></td>
        <td class="muted">${esc(kindName[m.kind] || m.kind)}</td>
        <td class="num">${m.chars}</td>
        <td class="muted">${m.approxTokens}</td>
        <td class="ctx-preview" title="${esc(m.preview)}">${esc(m.preview)}</td>
      </tr>`
    )
    .join("");

  return `<div class="fade-in">
    <div class="card">
      ${head}
      <div class="ctx-summary">
        <span><b>${esc(cur.model)}</b></span>
        <span class="muted">${cur.route} / ${cur.stream ? "流式" : "非流式"}</span>
        <span>共 <b>${cur.messageCount}</b> 条消息</span>
        <span>约 <b>${cur.approxTokens.toLocaleString()}</b> tokens（${cur.totalChars.toLocaleString()} 字）</span>
        <span class="muted">${Object.entries(cur.roles).map(([r, n]) => `${r} × ${n}`).join(" · ")}</span>
        <span class="muted">${new Date(cur.at).toLocaleString("zh-CN")}</span>
      </div>
      <div class="ctx-kinds">
        ${Object.entries(kinds)
          .map(([k, n]) => `<span class="badge gray">${esc(kindName[k] || k)} ${n}</span>`)
          .join("")}
      </div>

      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>#</th><th>角色</th><th>类型</th><th class="num">字数</th><th class="num">≈Tokens</th><th>预览</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>

      <div class="muted" style="margin-top:10px">
        这里是模型<b>实际收到</b>的全部内容。<b>system</b> 消息通常是预设、世界书、作者注释、摘要；
        <b>user / assistant</b> 是聊天记录。中转站不会删改其中任何一条。
      </div>
    </div>
  </div>`;
}

function classifyLogLine(line) {
  if (/✗|失败|错误|error|exception|403|500|502|503|超时/i.test(line)) return "err";
  if (/⚠|warn|到期|跳过|冷却|重试|回退/i.test(line)) return "warn";
  if (/✓|已更新|收到|就绪|成功|启动|预热|200/i.test(line)) return "ok";
  return "info";
}

function formatLogText(line, q) {
  let html = esc(line);
  // 时间戳高亮
  html = html.replace(/^(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?|\[\d{2}:\d{2}:\d{2}\])/, '<span class="log-ts">$1</span>');
  // HTTP 状态与路由/耗时高亮
  html = html.replace(/\b(200|201|204)\b/g, '<span class="log-hl-ok">$1</span>');
  html = html.replace(/\b(400|401|403|404|429|500|502|503)\b/g, '<span class="log-hl-err">$1</span>');
  html = html.replace(/(\/v1\/[\w\-/.]+|\b(?:deepseek|glm|qwen|claude|gemini|gpt|kimi|minimax)[\w\-.]*)/gi, '<span class="log-hl-model">$1</span>');
  if (q) {
    const safeQ = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    html = html.replace(new RegExp(`(${safeQ})`, "gi"), '<mark class="log-hl">$1</mark>');
  }
  return html;
}

function logStats() {
  const counts = { all: state.logs.length, ok: 0, warn: 0, err: 0 };
  for (const l of state.logs) {
    const lvl = classifyLogLine(l);
    if (counts[lvl] !== undefined) counts[lvl]++;
  }
  return counts;
}

function viewLogs() {
  const counts = logStats();
  const f = state.logFilter || "all";
  return `
  <div class="p5-hud-frame p5-logs-frame fade-in">
    <div class="card log-card">
      <div class="log-toolbar">
        <div class="log-toolbar-top">
          <div class="log-filters">
            ${[
              ["all", "全部", counts.all],
              ["ok", "正常", counts.ok],
              ["warn", "警告", counts.warn],
              ["err", "错误", counts.err],
            ]
              .map(
                ([k, label, n]) =>
                  `<button class="log-pill ${k} ${f === k ? "active" : ""}" data-log-filter="${k}">${label}<span class="cnt">${n}</span></button>`
              )
              .join("")}
          </div>
          <input type="text" class="log-search" id="logSearch" value="${esc(state.logQuery || "")}" placeholder="搜索模型、路径、错误关键词…" />
        </div>
        <div class="log-toolbar-ops">
          <label class="switch"><input type="checkbox" id="logWrap" ${state.logWrap !== false ? "checked" : ""} /><span class="track"></span>换行</label>
          <label class="switch"><input type="checkbox" id="logAuto" ${state.logAuto !== false ? "checked" : ""} /><span class="track"></span>自动刷新</label>
          <div class="spacer"></div>
          <button class="btn sm" id="logCopy" title="复制当前筛选的日志">${icon("copy", 13)}复制</button>
          <button class="btn sm" id="logBottom" title="跳到最新一行">↓ 最新</button>
          <button class="btn sm" id="logRefresh">${icon("refresh", 13)}刷新</button>
        </div>
      </div>
      <div class="log-terminal ${state.logWrap !== false ? "wrap" : ""}" id="logbox">${renderLogs()}</div>
      <div class="log-foot">
        <span id="logCount">共 ${state.logs.length} 行 · logs/relay.log</span>
        <span>上滑查看历史时自动暂停滚动</span>
      </div>
    </div>
  </div>`;
}

function renderLogs() {
  if (!state.logs.length) return `<div class="empty" style="color:#94a3b8;padding:42px">（暂无日志，或未启用日志文件）</div>`;
  const f = state.logFilter || "all";
  const q = (state.logQuery || "").trim();
  const ql = q.toLowerCase();
  const tagLabel = { info: "INFO", ok: "OK", warn: "WARN", err: "ERR" };
  const rows = [];
  state.logs.forEach((l, idx) => {
    const lvl = classifyLogLine(l);
    if (f !== "all" && lvl !== f) return;
    if (ql && !l.toLowerCase().includes(ql)) return;
    rows.push(
      `<div class="log-row lvl-${lvl}"><span class="log-ln">${idx + 1}</span><span class="log-tag ${lvl}">${tagLabel[lvl]}</span><span class="log-text">${formatLogText(l, q)}</span></div>`
    );
  });
  if (!rows.length) return `<div class="empty" style="color:#94a3b8;padding:42px">没有匹配当前筛选条件的日志</div>`;
  return rows.join("");
}

/* ---------------- 渲染 ---------------- */

/* ---------------- 6大页面极简数据视图 ---------------- */

function bespokeOverview() {
  return viewOverview();
}

function bespokeModels() {
  const mode = state.modelsSubTab === "playground" ? "playground" : "catalog";
  const totalModels = (state.models || state.status?.models || []).length;
  return `
    <div class="g01-subbar">
      <div class="g01-mode-bar dark">
        <button class="g01-mode-tab ${mode === "catalog" ? "active" : ""}" data-models-sub="catalog">✦ 模型星阵 (${totalModels})</button>
        <button class="g01-mode-tab ${mode === "playground" ? "active" : ""}" data-models-sub="playground">⚡ 在线实测舱</button>
      </div>
    </div>
    ${mode === "catalog" ? viewModels() : viewPlayground()}
  `;
}

function bespokeUsage() {
  return viewUsage();
}

function bespokeSettings() {
  return viewSettings();
}

function bespokeKeys() {
  return viewKeys();
}

function bespokeLogs() {
  const mode = state.logsSubTab === "context" ? "context" : "terminal";
  const ctxCount = (state.context?.items || []).length;
  return `
    <div class="g01-subbar">
      <div class="g01-mode-bar dark">
        <button class="g01-mode-tab ${mode === "terminal" ? "active" : ""}" data-logs-sub="terminal">▸ 实时日志 (${state.logs?.length || 0})</button>
        <button class="g01-mode-tab ${mode === "context" ? "active" : ""}" data-logs-sub="context">◈ 上下文透传 (${ctxCount})</button>
      </div>
    </div>
    ${mode === "terminal" ? viewLogs() : `<div class="p5-hud-frame p5-ctx-frame">${viewContext()}</div>`}
  `;
}

const VIEWS = {
  overview: bespokeOverview,
  models: bespokeModels,
  playground: bespokeModels,
  usage: bespokeUsage,
  settings: bespokeSettings,
  appearance: bespokeSettings,
  keys: bespokeKeys,
  logs: bespokeLogs,
  context: bespokeLogs,
};

const SUBTITLES = {
  overview: "把 OpenCode Go 变成标准 OpenAI 兼容接口",
  models: () => `共 ${state.models.length} 个模型，能力标签都是实测结果`,
  playground: "走真实链路，和客户端完全一致",
  usage: "实时监控各上游账户额度与中转站用量",
  context: "模型实际收到的完整上下文（中转站只透传，不做任何裁剪）",
  keys: "管理官方 API Key，以及可限制额度的访问密钥",
  settings: "外观、G-01 互动、服务与模型都在这里集中管理",
  logs: "实时运行日志 · 支持级别筛选、关键词检索与语法高亮",
};

function render() {
  if (window.__G01_TRANSITIONING__ && !window.__G01_COMMITTING__) {
    window.__G01_DEFERRED_RENDER__ = true;
    return;
  }
  renderTop();
  const v = $("#view");
  // 只有「切页面」才播入场动画，普通刷新（翻页、轮询）不播，避免闪
  const animate = state.animKey !== state.lastAnimKey;
  const viewFn = VIEWS[state.view] || window.TavernModule?.views?.[state.view] || window.CognitaModule?.views?.[state.view] || window.PlayModule?.views?.[state.view] || viewOverview;
  v.innerHTML = viewFn();
  if (String(state.view).startsWith("tavern")) {
    window.TavernModule?.onAfterRender?.(state.view, v);
  } else if (String(state.view).startsWith("cognita")) {
    window.CognitaModule?.onAfterRender?.(state.view, v);
  } else if (String(state.view).startsWith("play")) {
    window.PlayModule?.onAfterRender?.(state.view, v);
  }
  const hasFx = v.hasAttribute("data-fx") || window.__G01_TRANSITIONING__;
  v.classList.toggle("anim", animate && !hasFx);
  if (animate) {
    state.lastAnimKey = state.animKey;
    if (!hasFx) {
      const cards = v.querySelectorAll(".g01-page-hero, .stat, .card, .model-card, .key-card, .acct-row, .acct-quota-card");
      cards.forEach((el, idx) => {
        el.style.setProperty("--stagger-idx", String(Math.min(idx, 12)));
        el.classList.add("g01-stagger-in");
      });
    }
  }

  if (state.view === "logs") {
    const box = $("#logbox");
    if (box) box.scrollTop = box.scrollHeight;
  }
  // 表格页：只有在用户选了「自适应」时才去量一屏能放几行
  state._autoPass = {};
  if (state.view === "models" && state.autoSize.models) {
    autoSizeAfterRender("models", { headSel: "thead th", rowSel: "tbody tr" });
  }
}

/* 窗口缩放 / 浏览器缩放（Ctrl +/-）后重新算一遍每页行数 */
let _resizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(_resizeTimer);
  _resizeTimer = setTimeout(() => {
    state._autoPass = {};
    if (state.view === "models" && state.autoSize.models) {
      autoSizeAfterRender("models", { headSel: "thead th", rowSel: "tbody tr" });
    }
  }, 160);
});

/* ---------------- 数据刷新（只更新数值，不整页重绘） ---------------- */

async function refreshLive(full = false) {
  try {
    const q = state.showHiddenAccounts ? "?all=1" : "";
    const status = await api(`/api/status${q}`);
    // 保留上一轮已经拉到的额度，避免后台刚刷新完或缓存短暂缺失时闪回「同步中」
    const prevQuota = new Map((state.status?.auth?.accounts || []).map((a) => [a.id, { q: a.quota, at: a.quotaAt }]));
    if (status?.auth?.accounts) {
      for (const a of status.auth.accounts) {
        if (!a.quota && prevQuota.get(a.id)?.q) {
          a.quota = prevQuota.get(a.id).q;
          a.quotaAt = prevQuota.get(a.id).at;
        }
      }
    }
    state.status = status;
    state.alive = true;
    state.stopped = false;

    // 外观只在真的变了的时候才应用到 DOM，避免每 5 秒重排
    const sig = JSON.stringify(status.appearance);
    if (sig !== state.appearanceSig) {
      state.appearanceSig = sig;
      state.appearance = status.appearance;
      applyAppearance(status.appearance);
    }

    applyLive(status);

    if (full || !state.models.length || !state.config || !state.keys) {
      const [models, config, keys, accounts] = await Promise.all([
        api("/api/models"),
        api("/api/config"),
        api("/api/keys"),
        api("/api/accounts").catch(() => null), // 顺便把各账户额度预热一下
      ]);
      state.models = models.data;
      state.config = config;
      state.keys = keys;
      if (accounts?.accounts) {
        state.status.auth.accounts = accounts.accounts;
        state.status.auth.health = accounts.health || state.status.auth.health;
      }
      render();
    }
  } catch (e) {
    if (state.alive) {
      state.alive = false;
      state.stopped = true;
      renderTop();
    }
  }
}

/** 把实时数值写进已经渲染好的 DOM，避免整页重绘导致的闪烁和失焦 */
function applyLive(s) {
  if (window.G01Stage) setTimeout(() => window.G01Stage.updateTelemetry(), 0);
  const map = {
    uptime: dur(s.uptime),
    monthCost: money(s.usage.windows.month.cost),
    monthReq: nfmt(s.usage.windows.month.requests),
    monthIn: nfmt(s.usage.windows.month.prompt),
    monthOut: nfmt(s.usage.windows.month.completion),
    upKeyCount: s.upstream.keyCount ? s.upstream.keyCount + " 个" : "未配置",
    vkeyCount: s.client.keyCount + " 个",
    lastUsed: s.auth.lastUsed || "—",
    totalReq: nfmt(s.stats.requests),
    totalErr: String(s.stats.errors),
    mem: s.server.memoryMB + " MB",
  };
  for (const w of ["5h", "week", "month"]) {
    const d = s.usage.windows[w];
    map["cost-" + w] = money(d.cost);
    map["req-" + w] = String(d.requests);
    map["tok-" + w] = nfmt(d.prompt + d.completion);
  }

  for (const el of $$("[data-live]")) {
    const k = el.dataset.live;
    if (k in map && el.textContent !== map[k]) el.textContent = map[k];
  }

  // 总览页的上游账户实时额度 + 健康度提示原地更新（不整页重绘）
  const acctBox = document.querySelector("[data-live-accounts]");
  if (acctBox && s.auth?.accounts) {
    acctBox.innerHTML = s.auth.accounts.length
      ? s.auth.accounts.map((a) => renderAccountRow(a)).join("")
      : '<div class="empty" style="padding:16px">还没有可用账户</div>';
  }
  const authBadgeBox = document.querySelector("[data-live-auth-badge]");
  if (authBadgeBox && s.auth?.health) authBadgeBox.innerHTML = authBadge(s.auth.health);
  const authHintBox = $("#authHint");
  if (authHintBox && s.auth?.health) {
    authHintBox.className = `hint ${s.auth.health.status === "ok" ? "" : "warn"}`;
    authHintBox.textContent = s.auth.health.message || "";
  }

  // 用量页的分账户实时额度与模型列表更新
  const usageAcctsBox = document.querySelector("[data-live-usage-accounts]");
  if (usageAcctsBox) usageAcctsBox.innerHTML = renderUsageAccounts();

  const usageBox = document.querySelector('[data-list="usage"]');
  if (usageBox) usageBox.innerHTML = renderUsageList(currentUsageMonth());

  // 顶栏胶囊
  const pill = $("#topActions .status-pill");
  if (pill) {
    const ready = s.auth?.ready;
    pill.className = "status-pill " + (ready ? "ok" : "bad");
    pill.innerHTML = `<span class="dot"></span>${ready ? "运行中" : "凭据未就绪"} · 已运行 ${dur(s.uptime)}`;
  }
}

/** 日志自动刷新：不整页重绘，且尊重用户操作 */
async function tickLogs() {
  if (state.view !== "logs") return;
  const auto = $("#logAuto");
  if (!auto || !auto.checked) return;
  // 正在选中文字时不打断
  const sel = window.getSelection?.();
  if (sel && String(sel).length > 0) return;

  const box = $("#logbox");
  if (!box) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;

  try {
    const lg = await api("/api/logs?n=300");
    if (state.view !== "logs") return;
    if (lg.lines.join("\n") === state.logs.join("\n")) return;
    state.logs = lg.lines;
    box.innerHTML = renderLogs();
    const cnt = $("#logCount");
    if (cnt) cnt.textContent = `共 ${state.logs.length} 行 · 来自 logs/relay.log`;
    const stats = logStats();
    $$("[data-log-filter]").forEach((b) => {
      const k = b.dataset.logFilter;
      const c = b.querySelector(".cnt");
      if (c && stats[k] !== undefined) c.textContent = String(stats[k]);
    });
    if (atBottom) box.scrollTop = box.scrollHeight;
  } catch {
    /* 忽略 */
  }
}

/* ---------------- 事件 ---------------- */

document.addEventListener("click", (e) => {
  handleClick(e).catch((err) => {
    console.error("操作失败:", err);
    toast("操作失败：" + (err?.message || String(err)).slice(0, 120), "err");
  });
});

async function handleClick(e) {
  // 注意：id 必须最先取，后面很多分支都用它。
  // 之前它被放在函数中段，前面的分支先用它 -> 暂时性死区报错 -> 所有按钮全失灵。
  const id = e.target.closest("button")?.id;

  /* ---- 分页（只重绘列表区域，不整页刷新）---- */
  const pg = e.target.closest("button[data-page]");
  if (pg) {
    const [key, n] = pg.dataset.page.split(":");
    const total = Number(pg.dataset.total) || Infinity;
    const next = Math.max(1, Math.min(n, total));
    if (state.page[key] === next) return;
    state.page[key] = next;
    refreshList(key);
    return;
  }

  /* ---- 能力筛选 ---- */
  const cs = e.target.closest("[data-cap]");
  if (cs) {
    const k = cs.dataset.cap;
    const i = state.filter.caps.indexOf(k);
    if (i >= 0) state.filter.caps.splice(i, 1);
    else state.filter.caps.push(k);
    state.page.models = 1;
    return render();
  }

  /* ---- 外观：删除已上传图片（必须排在「选中图片」之前，
         因为删除按钮就在那个可选中的卡片里面，closest 会同时命中两者）---- */
  const bd = e.target.closest("[data-bg-del]");
  if (bd) {
    const name = bd.dataset.bgDel;
    if (!confirm(`删除这张背景图？\n\n${name}\n\n如果它是当前背景，会自动切回推荐背景。`)) return;
    const r = await api("/api/background", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deleteFile: name }),
    });
    state.appearance = r.appearance || (await api("/api/appearance"));
    applyAppearance(state.appearance);
    render();
    return toast("已删除", "ok");
  }

  /* ---- 外观：调整取景位置 ---- */
  const pos = e.target.closest("[data-bgpos]");
  if (pos) {
    const [x, y] = pos.dataset.bgpos.split(":").map(Number);
    await api("/api/background", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ backgroundPosX: x, backgroundPosY: y }),
    });
    state.appearance = await api("/api/appearance");
    applyAppearance(state.appearance);
    return render();
  }

  /* ---- 外观：选中某张已上传的图片 ---- */
  const bf = e.target.closest("[data-bg-file]");
  if (bf) {
    await api("/api/background", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ backgroundType: "image", backgroundFile: bf.dataset.bgFile }),
    });
    state.appearance = await api("/api/appearance");
    applyAppearance(state.appearance);
    return render();
  }

  /* ---- 外观：选中推荐背景 ---- */
  const bp = e.target.closest("[data-bg-preset]");
  if (bp) {
    await api("/api/background", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ backgroundType: "preset", backgroundPreset: bp.dataset.bgPreset }),
    });
    state.appearance = await api("/api/appearance");
    applyAppearance(state.appearance);
    return render();
  }

  if (e.target.closest("#dropzone")) {
    $("#bgFile")?.click();
    return;
  }

  /* ---- 官方 Key 测试 ---- */
  const tk = e.target.closest("[data-test-upkey]");
  if (tk) {
    const i = Number(tk.dataset.testUpkey);
    const key = state.keys?.upstream?.[i];
    if (!key) return;
    state.keyTest[i] = { loading: true, steps: [] };
    render();
    try {
      const r = await api("/api/keys/test-upstream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
      });
      state.keyTest[i] = r;
    } catch (err) {
      state.keyTest[i] = { ok: false, error: err.message, steps: [], ms: 0 };
    }
    render();
    return;
  }

  /* ---- 密钥：小眼睛（只改这一张卡，不重绘整页）---- */
  const eye = e.target.closest("[data-eye]");
  if (eye) {
    const id = eye.dataset.eye;
    const k = state.keys?.virtual?.find((x) => x.id === id);
    if (!k) return;
    const on = !state.revealed[id];
    state.revealed[id] = on;
    const card = eye.closest(".key-card");
    const span = card?.querySelector("[data-keytext]");
    if (span) {
      span.textContent = on ? k.key : maskKey(k.key);
      span.classList.toggle("revealed", on);
    }
    eye.innerHTML = icon(on ? "eyeOff" : "eye", 14);
    eye.title = on ? "隐藏密钥" : "查看完整密钥";
    eye.setAttribute("aria-label", eye.title);
    return;
  }

  /* ---- 密钥：展开/收起详情（只插入/移除这一块）---- */
  const det = e.target.closest("[data-detail]");
  if (det) {
    const id = det.dataset.detail;
    const k = state.keys?.virtual?.find((x) => x.id === id);
    const card = det.closest(".key-card");
    if (!k || !card) return;
    const on = !state.expanded[id];
    state.expanded[id] = on;
    const old = card.querySelector(".key-body");
    if (on && !old) {
      card.insertAdjacentHTML("beforeend", renderKeyBody(k));
      loadKeyLogs(id); // 展开时才去拉这个密钥的请求记录
    } else if (!on && old) {
      old.remove();
    }
    const label = det.querySelector(".detail-label");
    if (label) label.textContent = on ? "收起详情" : "展开详情";
    const caret = det.querySelector(".caret");
    if (caret) caret.classList.toggle("up", on);
    det.setAttribute("aria-expanded", String(on));
    return;
  }

  /* ---- 上下文查看 ---- */
  if (id === "ctxRefresh") {
    await loadContext();
    return toast("已刷新", "ok");
  }
  if (id === "ctxClear") {
    if (!confirm("清空已记录的上下文快照？\n\n只清中转站内存里的调试记录，不影响任何聊天。")) return;
    await api("/api/context", { method: "DELETE" });
    state.context = { count: 0, items: [] };
    state.ctxIndex = 0;
    render();
    return toast("已清空", "ok");
  }

  /* ---- 上游账户：手动登录 ---- */
  if (id === "addAccount") {
    if (state.login) return toast("已经在登录流程里了", "err");
    const btn = $("#addAccount");
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="spin"></span>申请中…';
    }
    try {
      const r = await api("/api/accounts/login/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      state.login = { ...r };
      render();
      startLoginPolling();
    } catch (e) {
      state.login = null;
      render();
      toast("申请登录码失败：" + e.message, "err");
    }
    return;
  }

  if (id === "cancelLogin") {
    stopLoginPolling();
    state.login = null;
    render();
    return;
  }

  const rm = e.target.closest("[data-acct-remove]");
  if (rm) {
    const aid = rm.dataset.acctRemove;
    if (!confirm("从中转站删除这个账户？\n\n只影响中转站自己保存的登录，不会影响 OpenCode 桌面版。")) return;
    const r = await api("/api/accounts/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: aid }) });
    if (state.status?.auth) {
      const list = r.accounts || [];
      state.status.auth.accounts = state.showHiddenAccounts ? list : list.filter((a) => !a.hidden);
      state.status.auth.hiddenCount = r.hiddenCount ?? state.status.auth.hiddenCount;
    }
    render();
    return toast("已删除", "ok");
  }

  /* ---- 上游账户：隐藏 / 显示 ---- */
  const hid = e.target.closest("[data-acct-hide]");
  if (hid) {
    const aid = hid.dataset.acctHide;
    const makeHidden = hid.dataset.acctHidden === "1";
    const r = await api("/api/accounts/hide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: aid, hidden: makeHidden }),
    });
    if (state.status?.auth) {
      const list = r.accounts || [];
      state.status.auth.accounts = state.showHiddenAccounts ? list : list.filter((a) => !a.hidden);
      state.status.auth.hiddenCount = r.hiddenCount || 0;
      state.status.auth.health = r.health || state.status.auth.health;
    }
    render();
    return toast(makeHidden ? "已从列表收起（仍可随时恢复）" : "已重新显示", "ok");
  }

  /* ---- 总览隐私项：小眼睛显隐切换 ---- */
  const eyeEl = e.target.closest("[data-ov-eye]");
  if (eyeEl) {
    const k = eyeEl.dataset.ovEye;
    if (k === "allAccounts") {
      const next = !state.ovReveal.allAccounts;
      state.ovReveal.allAccounts = next;
      for (const key of Object.keys(state.ovReveal)) {
        if (key.startsWith("acct:")) delete state.ovReveal[key];
      }
    } else {
      const cur = Boolean(state.ovReveal[k] || (k.startsWith("acct:") && state.ovReveal.allAccounts));
      if (k.startsWith("acct:") && state.ovReveal.allAccounts && cur) {
        state.ovReveal.allAccounts = false;
      }
      state.ovReveal[k] = !cur;
    }
    render();
    return;
  }

  /* ---- 上游账户：展开 / 收起已隐藏 ---- */
  if (id === "toggleHiddenAccounts") {
    state.showHiddenAccounts = !state.showHiddenAccounts;
    const q = state.showHiddenAccounts ? "?all=1" : "";
    state.status = await api(`/api/status${q}`);
    render();
    return;
  }

  /* ---- 上游账户：停用 / 启用 ---- */
  const acct = e.target.closest("[data-acct-toggle]");
  if (acct) {
    const id = acct.dataset.acctToggle;
    const on = acct.dataset.acctOn === "1"; // 当前是启用状态 -> 这次是停用
    const r = await api("/api/accounts/disable", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, disabled: on }),
    });
    if (state.status?.auth) {
      const list = r.accounts || [];
      state.status.auth.accounts = state.showHiddenAccounts ? list : list.filter((a) => !a.hidden);
      state.status.auth.health = r.health || state.status.auth.health;
    }
    render();
    return toast(on ? "已停用这个账户" : "已重新启用", "ok");
  }

  /* ---- 模型页：切换卡片/列表视图 ---- */
  const mv = e.target.closest("[data-model-view]");
  if (mv) {
    state.modelView = mv.dataset.modelView === "table" ? "table" : "cards";
    return render();
  }

  /* ---- 用量页：切换上游账户 ---- */
  const ua = e.target.closest("[data-usage-acct]");
  if (ua) {
    state.usageAccount = ua.dataset.usageAcct || "all";
    state.page.usage = 1;
    state.page.relayLogs = 1;
    return render();
  }

  /* ---- 密钥页：按上游账户筛选 ---- */
  const kaf = e.target.closest("[data-key-acct-filter]");
  if (kaf) {
    state.keyAccountFilter = kaf.dataset.keyAcctFilter || "all";
    state.page.vkeys = 1;
    return render();
  }

  /* ---- 立即刷新各账户实时额度 ---- */
  if (id === "refreshQuotaNow") {
    await refreshAccountsQuota(true);
    return toast("各账户实时额度已刷新", "ok");
  }

  /* ---- 模型页：带模型跳转测试页 ---- */
  const tryModel = e.target.closest("[data-try-model]");
  if (tryModel) {
    state.editor.model = tryModel.dataset.tryModel;
    go("playground", e);
    return toast(`已选中模型：${tryModel.dataset.tryModel}`, "ok");
  }

  const retHome = e.target.closest("[data-return-home]");
  if (retHome) return go("overview", e);

  const updBtn = e.target.closest("[data-check-update]");
  if (updBtn) return checkAppUpdate(updBtn);

  const enterRealm = e.target.closest("[data-enter-realm]");
  if (enterRealm?.dataset.enterRealm) return go(enterRealm.dataset.enterRealm, e);

  const navToggle = e.target.closest("[data-nav-toggle]");
  if (navToggle) {
    const gid = navToggle.dataset.navToggle;
    state.navOpen[gid] = !state.navOpen[gid];
    saveNavOpen();
    renderNav();
    return;
  }

  const el = e.target.closest("[data-nav],[data-copy],[data-copy-key],[data-del-upkey]");
  if (el?.dataset.nav) {
    const targetId = el.dataset.nav;
    // Clicking an already-active collapsible group header smoothly toggles its children!
    if ((targetId === "overview" || targetId === "tavern" || targetId === "cognita") && state.view === targetId) {
      state.navOpen[targetId] = !state.navOpen[targetId];
      saveNavOpen();
      renderNav();
      return;
    }
    return go(targetId, e);
  }
  // 虚拟密钥：DOM 里只放 id，完整密钥从内存里取，避免明文躺在 HTML 里
  if (el?.dataset.copyKey) {
    const k = state.keys?.virtual?.find((x) => x.id === el.dataset.copyKey);
    if (k) return copy(k.key, el.dataset.label || "已复制访问密钥");
    return toast("密钥不存在，请刷新", "err");
  }
  if (el?.dataset.copy !== undefined) return copy(el.dataset.copy, el.dataset.label || "已复制");
  if (el?.dataset.delUpkey !== undefined) {
    const i = Number(el.dataset.delUpkey);
    const keys = [...(state.config?.upstream?.keys || [])];
    keys.splice(i, 1);
    await api("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ upstream: { keys } }) });
    state.config = null;
    delete state.keyTest[i];
    await refreshLive(true);
    return toast("已删除", "ok");
  }

  const t = e.target.closest("[data-key-toggle],[data-key-reset],[data-key-rotate],[data-key-del],[data-key-edit]");
  if (t) {
    const d = t.dataset;
    const target = d.keyToggle || d.keyReset || d.keyRotate || d.keyDel || d.keyEdit;
    let body = {};
    let path = target;
    let msg = "已更新";
    if (d.keyToggle) {
      const k = state.keys.virtual.find((x) => x.id === target);
      body = { enabled: !k.enabled };
      msg = k.enabled ? "已禁用" : "已启用";
    } else if (d.keyReset) {
      path = target + "/reset";
      msg = "用量已重置";
    } else if (d.keyRotate) {
      if (!confirm("换一个密钥？旧密钥会立刻失效，用它的客户端需要重新填新密钥。")) return;
      path = target + "/rotate";
      msg = "已生成新密钥，记得复制";
    } else if (d.keyDel) {
      if (!confirm("确定删除这个密钥？使用它的客户端会立刻失效。")) return;
      path = target + "/delete";
      msg = "已删除";
    } else if (d.keyEdit) {
      const k = state.keys.virtual.find((x) => x.id === target);
      const tk = prompt("token 上限（0 = 不限）：", k.limitTokens);
      if (tk === null) return;
      const rq = prompt("请求次数上限（0 = 不限）：", k.limitRequests);
      if (rq === null) return;
      body = { limitTokens: Number(tk) || 0, limitRequests: Number(rq) || 0 };
      msg = "额度已更新";
    }
    await api(`/api/keys/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    state.keys = await api("/api/keys");
    // 换过密钥就把「已展开查看」的状态清掉，免得显示旧值
    if (d.keyRotate) state.revealed[target] = true;
    if (d.keyDel) {
      delete state.revealed[target];
      delete state.expanded[target];
    }
    render();
    return toast(msg, "ok");
  }

  if (id === "btnRefresh") {
    await refreshLive(true);
    if (String(state.view || "").startsWith("cognita")) {
      await window.CognitaModule?.refreshCurrentView?.(state.view, { silent: false });
    } else if (String(state.view || "").startsWith("play")) {
      await window.PlayModule?.refreshCurrentView?.();
    }
    return toast("已刷新", "ok");
  }

  if (id === "checkAuth") {
    const btn = $("#checkAuth");
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="spin"></span>检查中…';
    }
    try {
      const r = await api("/api/auth/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      state.status = await api("/api/status");
      render();
      if (r.ok) return toast(`凭据可用（走的 ${r.label || r.kind}，${r.ms}ms）`, "ok");
      return toast("凭据不可用：" + (r.error || "未知原因"), "err");
    } catch (e) {
      render();
      return toast("检查失败：" + e.message, "err");
    }
  }

  if (id === "reloadOfficial") {
    state.official = { ...(state.official || {}) };
    delete state.official.logs;
    delete state.official.recent;
    render();
    try {
      const full = await api("/api/official?logs=1&pages=5&refresh=1");
      state.official = { ...state.official, ...full };
    } catch (e) {
      state.official = { ...state.official, logsError: e.message };
    }
    if (state.view === "usage") render();
    return toast("官方用量已刷新", "ok");
  }

  if (id === "useBgUrl") {
    const u = $("#bgUrl").value.trim();
    if (!u) return toast("请先填图片地址", "err");
    if (!/^https?:\/\//i.test(u)) return toast("地址要以 http:// 或 https:// 开头", "err");
    // 服务端会把远端图片抓下来存本地，避免浏览器跨域和防盗链问题
    try {
      const r = await fetch(u, { mode: "cors" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const blob = await r.blob();
      if (blob.size > 8 * 1024 * 1024) throw new Error("图片超过 8MB");
      const dataUrl = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.onerror = rej;
        fr.readAsDataURL(blob);
      });
      await api("/api/background", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl }),
      });
      state.appearance = await api("/api/appearance");
      applyAppearance(state.appearance);
      render();
      return toast("背景已更换", "ok");
    } catch (err) {
      return toast("抓取图片失败：" + err.message + "（可以手动下载后拖进来）", "err");
    }
  }

  if (id === "saveAppearance") {
    await collectAppearance();
    return toast("外观已保存", "ok");
  }

  if (id === "resetAppearance") {
    await api("/api/background", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        backgroundType: "preset",
        backgroundPreset: "space",
        backgroundDim: 0.3,
        backgroundBlur: 0,
        cardOpacity: 0.8,
        shellOpacity: 0.82,
        backgroundPosX: 50,
        backgroundPosY: 50,
      }),
    });
    state.appearance = await api("/api/appearance");
    applyAppearance(state.appearance);
    render();
    return toast("已恢复默认外观（上传的图片不会被删）", "ok");
  }

  if (id === "btnRestart") {
    if (!confirm("确定重启中转站？正在生成的回复会中断，大约需要 3-5 秒。")) return;
    return doRestart();
  }

  if (id === "btnStop") {
    if (!confirm("确定停止中转站？停止后所有客户端都会连不上，需要双击 start.cmd 或重新登录才能恢复。")) return;
    return doStop();
  }

  if (id === "routeSeg") return;
  if (e.target.dataset.route) {
    state.filter.route = e.target.dataset.route;
    state.page.models = 1;
    return render();
  }
  if (id === "pSend") return runTest();
  if (id === "refreshModels") {
    await api("/api/models/refresh", { method: "POST" });
    await refreshLive(true);
    return toast("模型列表已刷新", "ok");
  }
  if (id === "resetUsage") {
    if (!confirm("确定清空本地用量统计？此操作不可撤销。")) return;
    await api("/api/usage/reset", { method: "POST" });
    await refreshLive(true);
    return toast("用量统计已清空", "ok");
  }
  const stab = e.target.closest?.("[data-settings-tab]");
  if (stab) {
    state.settingsTab = stab.dataset.settingsTab;
    return render();
  }
  const lfilt = e.target.closest?.("[data-log-filter]");
  if (lfilt) {
    state.logFilter = lfilt.dataset.logFilter;
    return render();
  }
  if (id === "logCopy") {
    const f = state.logFilter || "all";
    const ql = (state.logQuery || "").trim().toLowerCase();
    const text = state.logs.filter((l) => (f === "all" || classifyLogLine(l) === f) && (!ql || l.toLowerCase().includes(ql))).join("\n");
    return copy(text || "（空）", "日志已复制");
  }
  if (id === "logBottom") {
    const box = $("#logbox");
    if (box) box.scrollTop = box.scrollHeight;
    return;
  }
  if (id === "g01UploadBtn") return $("#g01File")?.click();
  if (id === "g01ResetImg") {
    state.g01.customSrc = "";
    saveG01Prefs();
    renderG01Dock();
    render();
    return toast("已恢复默认 G-01 立绘", "ok");
  }
  if (id === "logRefresh") {
    state.logs = (await api("/api/logs?n=300")).lines;
    return render();
  }
  if (id === "copyConfig") return copy(JSON.stringify(await api("/api/config"), null, 2), "配置已复制");
  if (id === "copyEnv") {
    const c = await api("/api/config");
    return copy(
      `RELAY_PORT=${c.port}\nOC_GO_BASE=${c.upstream.baseURL}\nOC_GO_KEY=${(c.upstream.keys || [])[0] || "oc_sk_xxx"}`,
      "环境变量已复制"
    );
  }

  if (id === "addUpKey") {
    const v = $("#newUpKey").value.trim();
    if (!v) return toast("请先粘贴 API Key", "err");
    if (v.includes("...")) return toast("这是一串被隐藏的密钥，请填完整的", "err");
    const keys = [...(state.config?.upstream?.keys || []), v];
    await api("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ upstream: { keys } }) });
    state.config = null;
    await refreshLive(true);
    return toast("已保存官方 API Key", "ok");
  }

  if (id === "createKey") {
    const name = $("#nkName").value.trim() || "未命名密钥";
    const accountId = $("#nkAccount")?.value || null;
    const limitTokens = Number($("#nkTokens").value) || 0;
    const limitRequests = Number($("#nkReqs").value) || 0;
    const r = await api("/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, accountId, limitTokens, limitRequests }),
    });
    state.keys = await api("/api/keys");
    state.keyAccountFilter = "all";
    // 跳到最后一页，并把刚建的这个展开，省得用户自己找
    const total = state.keys.virtual.length;
    state.page.vkeys = Math.max(1, Math.ceil(total / state.pageSize.vkeys));
    if (r.key?.id) {
      state.expanded[r.key.id] = true;
      state.revealed[r.key.id] = true;
    }
    render();
    return toast("已创建密钥，展开着的那条就是", "ok");
  }

  if (id === "saveCred") {
    await api("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        auth: { mode: $("#cAuthMode").value, orgName: $("#cOrgName").value.trim() || null },
        upstream: { baseURL: $("#cBaseURL").value.trim() },
      }),
    });
    state.config = null;
    await refreshLive(true);
    return toast("凭据设置已保存", "ok");
  }

  if (id === "detectExtra") {
    const btn = $("#detectExtra");
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="spin"></span>探测中…';
    }
    const r = await api("/api/extra/detect", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    state.status = await api("/api/status");
    render();
    if (r.ok) return toast(`探测到本机 Ollama：${r.ollama.models.join(", ") || "（没有向量化模型）"}`, "ok");
    return toast("没有探测到本机 Ollama（127.0.0.1:11434）", "err");
  }

  if (id === "saveExtra") {
    const val = (sel) => $(sel)?.value.trim() ?? "";
    await api("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        extra: {
          embedding: { baseURL: val("#cEmbURL"), model: val("#cEmbModel"), apiKey: val("#cEmbKey") },
          rerank: {
            mode: val("#cRerankMode"),
            baseURL: val("#cRerankURL"),
            model: val("#cRerankModel"),
            apiKey: val("#cRerankKey"),
            llmModel: val("#cRerankLLM"),
          },
        },
      }),
    });
    state.status = await api("/api/status");
    state.config = null;
    render();
    return toast("向量化 / 重排设置已保存", "ok");
  }

  if (id === "saveModel") {
    let aliases = {};
    try {
      aliases = JSON.parse($("#cAliases").value || "{}");
    } catch (err) {
      return toast("别名不是合法 JSON：" + err.message, "err");
    }
    await api("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        thinking: $("#cThinking").value,
        aliases,
      }),
    });
    state.config = null;
    await refreshLive(true);
    return toast("模型设置已保存", "ok");
  }

  if (id === "fixMasterKey" || id === "dedupeMasterKey") {
    await api("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKeys: [] }),
    });
    state.config = null;
    await refreshLive(true);
    return toast("主密钥已清空，访问密钥的额度和记录都会正常生效", "ok");
  }

  if (id === "saveServer") {
    const master = $("#cApiKeys").value.split("\n").map((s) => s.trim()).filter(Boolean);
    const upKeys = state.config?.upstream?.keys || [];
    if (master.some((k) => upKeys.includes(k))) {
      return toast("「主密钥」里不能填官方 API Key，请到「密钥」页添加", "err");
    }
    const res = await api("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        host: $("#cHost").value,
        port: Number($("#cPort").value),
        plan: $("#cPlan").value,
        apiKeys: master,
        openBrowser: $("#cOpenBrowser").checked,
      }),
    });
    state.config = null;
    await refreshLive(true);
    if (res.restartNeeded?.length) return toast("监听地址/端口改动需要重启才生效", "err");
    return toast("服务设置已保存", "ok");
  }
}

/** 把滑块的值收拢并发给服务端 */
async function collectAppearance() {
  const val = (id, def) => {
    const el = $(id);
    return el ? Number(el.value) : def;
  };
  await api("/api/background", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      backgroundDim: val("#apDim", 30) / 100,
      backgroundBlur: val("#apBlur", 0),
      shellOpacity: val("#apShell", 82) / 100,
      cardOpacity: val("#apCard", 80) / 100,
      backgroundPosX: val("#apPosX", 50),
      backgroundPosY: val("#apPosY", 50),
    }),
  });
  state.appearance = await api("/api/appearance");
  applyAppearance(state.appearance);
}

/** 本地即时预览（不发请求），避免拖滑块时卡顿 */
function previewAppearance() {
  const root = document.documentElement;
  const dim = $("#apDim");
  const blur = $("#apBlur");
  const shell = $("#apShell");
  const card = $("#apCard");
  const px = $("#apPosX");
  const py = $("#apPosY");
  if (dim) {
    root.style.setProperty("--bg-dim", String(Number(dim.value) / 100));
    const l = $("#apDimV");
    if (l) l.textContent = dim.value + "%";
  }
  if (blur) {
    root.style.setProperty("--bg-blur", blur.value + "px");
    const l = $("#apBlurV");
    if (l) l.textContent = blur.value + "px";
  }
  if (shell) {
    root.style.setProperty("--shell-opacity", String(Number(shell.value) / 100));
    const l = $("#apShellV");
    if (l) l.textContent = shell.value + "%";
  }
  if (card) {
    root.style.setProperty("--card-opacity", String(Number(card.value) / 100));
    const l = $("#apCardV");
    if (l) l.textContent = card.value + "%";
  }
  if (px) {
    root.style.setProperty("--bg-pos-x", px.value + "%");
    const l = $("#apPosXV");
    if (l) l.textContent = px.value + "%";
    syncPosGrid(Number(px.value), Number(py?.value ?? 50));
  }
  if (py) {
    root.style.setProperty("--bg-pos-y", py.value + "%");
    const l = $("#apPosYV");
    if (l) l.textContent = py.value + "%";
    syncPosGrid(Number(px?.value ?? 50), Number(py.value));
  }
}

/** 拖滑块时同步九宫格的高亮 */
function syncPosGrid(x, y) {
  for (const cell of $$(".pos-cell")) {
    const [cx, cy] = cell.dataset.bgpos.split(":").map(Number);
    cell.classList.toggle("on", cx === x && cy === y);
  }
}

/** 立即拉取所有上游账户的实时额度 */
async function refreshAccountsQuota(showToast = false) {
  try {
    const q = state.showHiddenAccounts ? "&all=1" : "";
    const acc = await api(`/api/accounts?quota=1&refresh=1${q}`);
    if (acc?.accounts && state.status?.auth) {
      state.status.auth.accounts = acc.accounts;
      state.status.auth.health = acc.health || state.status.auth.health;
      applyLive(state.status);
      if (state.view === "usage") render();
    }
  } catch (e) {
    if (showToast) toast("刷新额度失败：" + e.message, "err");
  }
}

/** 读取中转站自己的请求记录 */
async function loadRelayLogs() {
  try {
    state.relayLogs = await api("/api/usage/recent?n=2000");
    if (state.view === "usage") refreshList("relayLogs");
  } catch (e) {
    state.relayLogs = { logs: [], error: e.message };
    if (state.view === "usage") refreshList("relayLogs");
  }
}

/** 读取官方用量：先出「额度 + 订阅」（快），再补「请求记录」（慢） */
async function loadOfficial(deep = false) {
  // 中转站的记录很便宜，先拿
  loadRelayLogs();
  try {
    const quick = await api("/api/official");
    state.official = { ...(state.official || {}), ...quick };
    if (state.view === "usage") render();
  } catch (e) {
    state.official = { ...(state.official || {}), error: e.message };
    if (state.view === "usage") render();
    return;
  }
  if (!deep) return;
  try {
    const full = await api(`/api/official?logs=1&pages=5`);
    state.official = { ...state.official, ...full };
    if (state.view === "usage") render();
  } catch (e) {
    state.official = { ...state.official, logsError: e.message };
    if (state.view === "usage") render();
  }
}

async function uploadBackgroundFile(file) {
  if (!file) return;
  if (!/^image\//.test(file.type) && !/\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name)) {
    return toast(`「${file.name}」不是支持的图片格式，请用 PNG / JPG / WebP / GIF`, "err");
  }
  if (file.size > 8 * 1024 * 1024) return toast(`图片 ${(file.size / 1024 / 1024).toFixed(1)}MB，超过 8MB 上限`, "err");
  try {
    const dataUrl = await new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = () => rej(new Error("读取文件失败"));
      fr.readAsDataURL(file);
    });
    await api("/api/background", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataUrl }),
    });
    state.appearance = await api("/api/appearance");
    applyAppearance(state.appearance);
    render();
    toast("背景已更换为你的图片", "ok");
  } catch (err) {
    toast("上传失败：" + (err?.message || String(err)).slice(0, 120), "err");
  }
}

document.addEventListener("input", (e) => {
  const id = e.target.id;
  if (["apDim", "apBlur", "apShell", "apCard", "apPosX", "apPosY"].includes(id)) return previewAppearance();
  if (id === "g01Opacity") {
    state.g01.opacity = Number(e.target.value) || 96;
    const lbl = $("#g01OpacityV");
    if (lbl) lbl.textContent = state.g01.opacity + "%";
    const st = $("#g01Dock .g01-stage");
    if (st) st.style.opacity = String(state.g01.opacity / 100);
    saveG01Prefs();
    return;
  }
  if (id === "logSearch") {
    state.logQuery = e.target.value;
    clearTimeout(state._lqt);
    state._lqt = setTimeout(() => {
      const box = $("#logbox");
      if (box) box.innerHTML = renderLogs();
    }, 100);
    return;
  }
  if (id !== "mq") return;
  state.filter.q = e.target.value;
  state.page.models = 1;
  clearTimeout(state._qt);
  state._qt = setTimeout(() => {
    refreshList("models");
    const cnt = $("#modelMatchCount");
    if (cnt) cnt.innerHTML = `${filteredModels().list.length}<small>个</small>`;
  }, 140);
});

document.addEventListener("change", (e) => {
  const id = e.target.id;
  if (id === "freeOnly") {
    state.filter.onlyFree = e.target.checked;
    state.page.models = 1;
    render();
  }
  if (id === "logAuto") state.logAuto = e.target.checked;
  if (id === "logWrap") {
    state.logWrap = e.target.checked;
    const box = $("#logbox");
    if (box) box.classList.toggle("wrap", state.logWrap);
  }
  if (id === "g01Show") {
    state.g01.visible = e.target.checked;
    saveG01Prefs();
    renderG01Dock();
  }
  if (id === "g01File") {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) {
      const fr = new FileReader();
      fr.onload = () => {
        state.g01.customSrc = String(fr.result || "");
        state.g01.visible = true;
        state.g01.minimized = false;
        saveG01Prefs();
        renderG01Dock();
        render();
        toast("G-01 立绘已更新 ✦", "ok");
      };
      fr.readAsDataURL(f);
    }
  }
  if (id === "ctxPick") {
    state.ctxIndex = Number(e.target.value) || 0;
    render();
  }
  if (id === "bgFile") {
    uploadBackgroundFile(e.target.files?.[0]);
    e.target.value = "";
  }
  if (e.target.dataset?.keyAccount) {
    const kid = e.target.dataset.keyAccount;
    const accountId = e.target.value || null;
    api(`/api/keys/${kid}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId }),
    })
      .then(() => api("/api/keys"))
      .then((ks) => {
        state.keys = ks;
        render();
        toast(accountId ? `已绑定到 ${accountLabelById(accountId)}` : "已切换为自动轮换", "ok");
      })
      .catch((err) => toast("修改失败：" + err.message, "err"));
  }
  if (e.target.dataset?.pagesize) {
    const key = e.target.dataset.pagesize;
    const v = e.target.value;
    if (v === "auto") {
      state.autoSize[key] = true;
      state._autoPass = {};
      state.page[key] = 1;
      refreshList(key);
      autoSizeAfterRender(key, { headSel: "thead th", rowSel: "tbody tr" });
    } else {
      state.autoSize[key] = false;
      state.pageSize[key] = Number(v);
      state.page[key] = 1;
      refreshList(key);
    }
  }
  if (["apDim", "apBlur", "apShell", "apCard", "apPosX", "apPosY"].includes(id)) previewAppearance();
});

/* 拖拽上传 */
document.addEventListener("dragover", (e) => {
  const dz = e.target.closest("#dropzone");
  if (!dz) return;
  e.preventDefault();
  dz.classList.add("over");
});
document.addEventListener("dragleave", (e) => {
  const dz = e.target.closest("#dropzone");
  if (dz) dz.classList.remove("over");
});
document.addEventListener("drop", (e) => {
  const dz = e.target.closest("#dropzone");
  if (!dz) return;
  e.preventDefault();
  dz.classList.remove("over");
  const f = e.dataTransfer?.files?.[0];
  if (f) uploadBackgroundFile(f);
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && state.view === "playground") runTest();
});

/* ---------------- 重启 / 停止 ---------------- */

async function doRestart() {
  state.busy = true;
  const btn = $("#btnRestart");
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span> 重启中…';
  }
  try {
    await api("/api/restart", { method: "POST" });
  } catch {
    /* 进程可能立刻挂了，正常 */
  }
  toast("正在重启，等待服务恢复…");

  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 700));
    try {
      const r = await fetch("/health");
      if (r.ok) {
        state.busy = false;
        state.stopped = false;
        await refreshLive(true);
        toast("重启完成", "ok");
        return;
      }
    } catch {}
  }
  state.busy = false;
  toast("重启超时，请查看 logs/relay.log", "err");
  renderTop();
}

async function doStop() {
  try {
    await api("/api/shutdown", { method: "POST" });
  } catch {
    /* 正常 */
  }
  state.stopped = true;
  state.alive = false;
  renderTop();
  $("#view").innerHTML = `
    <div class="card fade-in" style="max-width:620px;margin:40px auto">
      <div class="card-head"><div class="card-title">${icon("power", 16)}中转站已停止</div></div>
      <p style="margin:0 0 14px;color:var(--txt-2);line-height:1.8">
        所有客户端现在都连不上了。要重新启动，任选一种：
      </p>
      <div class="kv">
        <div class="k">方式一</div><div class="v">双击中转站目录里的 <code>start.cmd</code></div>
        <div class="k">方式二</div><div class="v">运行 <code>install-autostart.cmd</code> 恢复后台自启</div>
        <div class="k">目录</div><div class="v"><code>E:\\AI\\mc1\\1\\opencode-relay</code></div>
      </div>
      <button class="btn primary" id="btnRetry" style="margin-top:16px">我已启动，重新连接</button>
    </div>`;
  const retry = document.getElementById("btnRetry");
  if (retry)
    retry.onclick = async () => {
      await refreshLive(true);
      if (state.alive) toast("已重新连接", "ok");
      else toast("还没检测到中转站，请先启动", "err");
    };
}

/* ---------------- 点击水波纹 ---------------- */

const REDUCED_MOTION = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const RIPPLE_SEL = ".btn, .rail-btn, .pager button, .seg button, .bg-item, .key-card, .stat, .meter";

document.addEventListener("pointerdown", (e) => {
  if (REDUCED_MOTION) return;
  if (e.button !== 0) return;
  const el = e.target.closest?.(RIPPLE_SEL);
  if (!el || el.disabled) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const size = Math.max(rect.width, rect.height) * 1.7;
  const span = document.createElement("span");
  span.className = "ripple";
  span.style.width = size + "px";
  span.style.height = size + "px";
  span.style.left = e.clientX - rect.left - size / 2 + "px";
  span.style.top = e.clientY - rect.top - size / 2 + "px";
  el.appendChild(span);
  setTimeout(() => span.remove(), 640);
  spawnStarParticles(e.clientX, e.clientY, 2);
});

/* ---------------- G-01 星辉互动与 60fps 触碰动效 ---------------- */

const STAR_COLORS = ["#8da8ff", "#38bdf8", "#c084fc", "#f472b6", "#fbbf24"];

function spawnStarParticles(x, y, count = 4) {
  if (REDUCED_MOTION) return;
  for (let i = 0; i < count; i++) {
    const p = document.createElement("span");
    p.className = "star-particle";
    p.textContent = "✦";
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.9;
    const dist = 22 + Math.random() * 30;
    p.style.left = x - 6 + "px";
    p.style.top = y - 6 + "px";
    p.style.color = STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)];
    p.style.setProperty("--tx", Math.cos(angle) * dist + "px");
    p.style.setProperty("--ty", Math.sin(angle) * dist - 14 + "px");
    p.style.setProperty("--rot", (Math.random() * 140 - 70).toFixed(0) + "deg");
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 700);
  }
}

function saveG01Prefs() {
  try {
    localStorage.setItem("oc_g01_prefs", JSON.stringify(state.g01));
  } catch {}
}

let _g01BubbleTimer = null;
function showG01Bubble(html) {
  const b = $("#g01Bubble");
  if (!b) return;
  b.innerHTML = html;
  b.classList.add("show");
  clearTimeout(_g01BubbleTimer);
  _g01BubbleTimer = setTimeout(() => b.classList.remove("show"), 4200);
}

function nextG01Message() {
  const s = state.status;
  const ready = s?.auth?.ready;
  const activeAccts = (s?.auth?.accounts || []).filter((a) => !a.disabled && a.quota?.status !== "unsubscribed").length;
  const reqs = s?.usage?.windows?.today?.requests ?? s?.usage?.windows?.month?.requests ?? 0;
  const msgs = [
    ready
      ? `<b>G-01 星辉在线 ✦</b> 当前 <b>${activeAccts}</b> 个上游账户就绪，已平稳运行 ${dur(s?.uptime || 0)}。`
      : `<b>G-01 提醒 ✦</b> 上游凭据尚未就绪，可以在总览页检查账户状态哦。`,
    `<b>星轨路由正常 ✦</b> 近期已护航 <b>${reqs}</b> 次请求，全部 60fps 丝滑运转中！`,
    `<b>小贴士 ✦</b> 在「设置 → 外观与 G-01」里可以调整我的透明度或更换立绘。`,
  ];
  state._g01Idx = ((state._g01Idx || 0) + 1) % msgs.length;
  return msgs[state._g01Idx];
}

function renderG01Dock() {
  const dock = $("#g01Dock");
  if (!dock) return;
  dock.classList.toggle("hidden", !state.g01.visible);
  if (!state.g01.visible) {
    dock.innerHTML = "";
    return;
  }
  if (state.g01.minimized) {
    dock.innerHTML = `<button class="g01-mini-pill" id="g01Expand" title="召唤 G-01"><span class="star">✦</span><span>G-01</span></button>`;
    $("#g01Expand")?.addEventListener("click", (e) => {
      e.stopPropagation();
      state.g01.minimized = false;
      saveG01Prefs();
      renderG01Dock();
      setTimeout(() => showG01Bubble(nextG01Message()), 80);
    });
    return;
  }
  const src = state.g01.customSrc || (window.__g01HasStatic ? "/static/g01-mascot.webp" : "");
  dock.innerHTML = `
    <div class="g01-bubble" id="g01Bubble"></div>
    <div class="g01-stage" id="g01Stage" style="opacity:${(state.g01.opacity || 96) / 100}">
      <button class="g01-toggle-btn" id="g01Minimize" title="收起 G-01">−</button>
      ${
        src
          ? `<img class="g01-figure" src="${esc(src)}" alt="Gemini G-01" draggable="false" />`
          : `<div class="g01-emblem" title="点击互动 · 在「设置 → 外观与 G-01」可导入角色立绘"><span class="star">✦</span><span class="code">G-01</span></div>`
      }
    </div>`;

  $("#g01Minimize")?.addEventListener("click", (e) => {
    e.stopPropagation();
    state.g01.minimized = true;
    saveG01Prefs();
    renderG01Dock();
  });
  $("#g01Stage")?.addEventListener("click", (e) => {
    const st = $("#g01Stage");
    if (st) {
      st.classList.remove("hop");
      void st.offsetWidth;
      st.classList.add("hop");
    }
    spawnStarParticles(e.clientX, e.clientY, 7);
    showG01Bubble(nextG01Message());
  });
}

function initGeminiEffects() {
  // 60fps 光标星光跟随 + G-01 轻微视差
  let raf = 0;
  let lastX = 0;
  let lastY = 0;
  let lastTarget = null;

  document.addEventListener(
    "pointermove",
    (e) => {
      if (REDUCED_MOTION) return;
      lastX = e.clientX;
      lastY = e.clientY;
      lastTarget = e.target;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const card = lastTarget?.closest?.(".card, .model-card, .stat");
        if (card) {
          const r = card.getBoundingClientRect();
          card.style.setProperty("--mx", lastX - r.left + "px");
          card.style.setProperty("--my", lastY - r.top + "px");
        }
        const st = $("#g01Stage");
        if (st && !st.classList.contains("hop")) {
          const dx = ((lastX / window.innerWidth) - 0.5) * -8;
          const dy = ((lastY / window.innerHeight) - 0.5) * -6;
          st.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
        }
      });
    },
    { passive: true }
  );

  window.addEventListener("resize", () => requestAnimationFrame(syncNavIndicator));

  // 探测 /static/g01-mascot.webp 是否存在
  fetch("/static/g01-mascot.webp", { method: "HEAD" })
    .then((r) => {
      window.__g01HasStatic = r.ok;
      renderG01Dock();
    })
    .catch(() => renderG01Dock());
}

/* ---------------- 定时器 ---------------- */

function setupTimer() {
  clearInterval(state.timer);
  state.timer = setInterval(async () => {
    if (state.busy || state.stopped) return;
    if (state.view === "logs") return void tickLogs();
    if (state.view === "overview" || state.view === "usage") await refreshLive(false);
  }, 5000);
}

/* ---------------- 启动 ---------------- */

renderNav();
render();
initGeminiEffects();
refreshLive(true);
setupTimer();


/* ---------------- G-01 舞台实时桥接 ---------------- */
window.__RELAY_BRIDGE__ = {
  getStatus: () => state.status,
  getState: () => state,
  render: () => render(),
  toast: (msg, type) => toast(msg, type),
  navigate: (target, evt) => go(target, evt),
  enterRealmPortal: (realm = "cognita", evt = null) => go(realm, evt),
  enterCognitaPortal: (target = "cognita", evt = null) => go(target, evt),
  returnHome: (evt = null) => go("overview", evt),
  refreshAll: () => refreshLive(true),
  refreshQuota: () => refreshAccountsQuota(true),
  setModelsSub: (sub, evt) => {
    state.modelsSubTab = sub === "playground" ? "playground" : "catalog";
    state.animKey = (state.animKey || 0) + 1;
    if (window.G01Stage) window.G01Stage.choreograph(state.modelsSubTab === "playground" ? "playground" : "models", evt);
    if (typeof document.startViewTransition === "function" && !REDUCED_MOTION) {
      try { document.startViewTransition(() => render()); return; } catch {}
    }
    render();
  },
  setLogsSub: (sub, evt) => {
    state.logsSubTab = sub === "context" ? "context" : "terminal";
    state.animKey = (state.animKey || 0) + 1;
    if (window.G01Stage) window.G01Stage.choreograph(state.logsSubTab === "context" ? "context" : "logs", evt);
    if (state.logsSubTab === "context") loadContext();
    if (typeof document.startViewTransition === "function" && !REDUCED_MOTION) {
      try { document.startViewTransition(() => render()); return; } catch {}
    }
    render();
  },
};
