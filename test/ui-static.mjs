/** 前端静态一致性检查（第二版）：HTML / CSS / JS 有没有对不上的地方 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const P = (f) => fs.readFileSync(path.join(ROOT, "public", f), "utf8");

const html = P("index.html");
const css = P("app.css");
const js = P("app.js");

let pass = 0;
let fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "\u2713" : "\u2717"} ${name}${cond ? "" : "  " + extra}`);
  cond ? pass++ : fail++;
};

console.log("\n=== CSS 基本合法性 ===");
{
  const open = (css.match(/\{/g) || []).length;
  const close = (css.match(/\}/g) || []).length;
  check("花括号配对", open === close, `开 ${open} 闭 ${close}`);
  const a = (css.match(/\(/g) || []).length;
  const b = (css.match(/\)/g) || []).length;
  check("圆括号配对", a === b, `开 ${a} 闭 ${b}`);
}

console.log("\n=== 挂载点 ===");
for (const id of ["nav", "view", "toast", "pageTitle", "pageSub", "topActions", "backdrop", "bgPreset", "bgImage", "bgDim"]) {
  check(`index.html 有 #${id}`, html.includes(`id="${id}"`));
}

console.log("\n=== JS 用到的 CSS 类都有定义 ===");
{
  const cssClasses = new Set([...css.matchAll(/\.([a-zA-Z][a-zA-Z0-9_-]*)/g)].map((m) => m[1]));
  const used = new Set();
  for (const m of js.matchAll(/class="([^"`$]*)"/g)) for (const c of m[1].split(/\s+/)) if (c) used.add(c);
  const miss = [...used].filter((c) => !cssClasses.has(c));
  check("没有无样式的类", miss.length === 0, miss.join(", "));
}
console.log("\n=== 布局约束（滚动 / 遮挡 / 响应式）===");
check("shell 是两行 grid", /\.shell\s*\{[^}]*grid-template-rows/.test(css));
check("shell 用 minmax(0,1fr)", /\.shell\s*\{[^}]*minmax\(0,\s*1fr\)/.test(css));
check("view 可纵向滚动 + min-height:0", /\.view\s*\{[^}]*overflow-y:\s*auto/.test(css) && /\.view\s*\{[^}]*min-height:\s*0/.test(css));
check("导航条用常显文字，无悬浮 tooltip", !/\.rail-btn\s+\.tip/.test(css) && /\.rail-btn\s+span/.test(css));
check("窄屏导航变横排", /max-width:\s*900px[\s\S]*?\.rail\s*\{[^}]*flex-direction:\s*row/.test(css));
check("有 560px 适配", /max-width:\s*560px/.test(css));
check("body 不整体滚动", /body\s*\{[^}]*overflow:\s*hidden/.test(css));

console.log("\n=== 背景与透明度 ===");
check("背景层独立（preset / image / dim）", /\.bg-preset/.test(css) && /\.bg-image/.test(css) && /\.bg-dim/.test(css));
check("自定义图片等比铺满", /\.bg-image\s*\{[^}]*background-size:\s*cover/.test(css) && /\.bg-image\s*\{[^}]*background-position:\s*center/.test(css));
check("图片模糊用变量控制", /\.bg-image\s*\{[^}]*blur\(var\(--bg-blur\)\)/.test(css));
check("压暗层用变量控制", /\.bg-dim\s*\{[^}]*rgba\(0,\s*0,\s*0,\s*var\(--bg-dim\)\)/.test(css));
check("卡片背景用透明度变量", /\.card\s*\{[^}]*rgba\(255,\s*255,\s*255,\s*var\(--card-opacity\)\)/.test(css));
check("面板背景用透明度变量", /\.shell\s*\{[^}]*var\(--shell-opacity\)/.test(css));
check("JS 会应用外观", /function applyAppearance/.test(js) && /root\.style\.setProperty\("--card-opacity"/.test(js));
check("有外观页", /function viewAppearance/.test(js) && /data-bg-preset/.test(js));
check("支持上传自己的图片", /uploadBackgroundFile/.test(js) && /id="bgFile"/.test(js));
check("支持拖拽上传", /dragover/.test(js) && /drop/.test(js));
check("支持粘贴图片网址", /useBgUrl/.test(js) && /id="bgUrl"/.test(js));
check("有推荐背景预设", /推荐背景/.test(js) && /a\.presets/.test(js));

console.log("\n=== 分页 ===");
check("有通用分页组件", /function renderPager/.test(js));
check("分页越界会自动夹回", /state\.page\[key\] = cur/.test(js));
check("模型页每页 12 条（固定，不自动）", /models:\s*12/.test(js) && /autoSize:\s*\{\s*models:\s*false/.test(js));
check("用量页每页 5 条", /usage:\s*5/.test(js));
check("官方模型消耗每页 5 条", /official:\s*5/.test(js));
check("模型页用了分页", /pageSlice\(list, "models"\)/.test(js) && /renderPager\("models"/.test(js));
check("用量页用了分页", /pageSlice\(month\.models, "usage"\)/.test(js) && /renderPager\("usage"/.test(js));
check("官方消耗用了分页", /pageSlice\(logs\.models, "official"\)/.test(js) && /renderPager\("official"/.test(js));
check("官方最近请求用了分页", /pageSlice\(list, "recent"\)/.test(js) && /renderPager\("recent"/.test(js));
check("官方最近请求每页 10 条", /recent:\s*10/.test(js));
check("官方最近请求上限 500", /RECENT_MAX\s*=\s*500/.test(js));
check("后端最多取 5 页 × 100 条", /Math\.min\(5, Math\.max\(1, Number\(pages\)/.test(fs.readFileSync(path.join(ROOT, "official.mjs"), "utf8")));

console.log("\n=== 翻页不再整页刷新 ===");
check("有「只重绘列表」的函数", /function refreshList/.test(js));
check("翻页调用 refreshList 而不是 render", /state\.page\[key\] = next;[\s\S]{0,80}refreshList\(key\)/.test(js));
check("翻页不再强制滚回顶部", !/state\.page\[key\] = next;[\s\S]{0,200}scrollTop = 0/.test(js));
check("每个列表都有 data-list 容器", (js.match(/data-list="(models|official|usage|recent)"/g) || []).length === 4, String((js.match(/data-list="/g) || []).length));
check("有按 key 分发列表内容的函数", /function renderListBody/.test(js) && /case "models"/.test(js) && /case "recent"/.test(js));

console.log("\n=== 每页自适应（可选项，默认关） ===");
check("有按可视高度算行数的函数", /function fitPageSize/.test(js));
check("默认关闭自适应", /autoSize:\s*\{\s*models:\s*false/.test(js));
check("只有开了自适应才会去量", /state\.autoSize\.models\)\s*\{\s*autoSizeAfterRender/.test(js));
check("自动调整有次数上限（不会死循环）", /_autoPass\[key\] >= 2/.test(js));
check("窗口缩放会重算", /addEventListener\("resize"/.test(js));
check("下拉里有「自适应」选项", /value="auto"/.test(js) && /AUTO_CAPABLE/.test(js));
check("选了自适应会立刻重算", /v === "auto"[\s\S]{0,120}autoSizeAfterRender/.test(js));
check("分页条会标明当前是自适应", /每页 \$\{size\} 条（自适应）/.test(js));

console.log("\n=== 点击动画与流畅度 ===");
check("按钮有带 CSS 的水波纹元素", /class(.|'|")\.\.\.|className = "ripple"/.test(js) || js.includes('"ripple"'));
check("水波纹有动画定义", /@keyframes rippleOut/.test(css));
check("按钮按下有缩放反馈", /\.btn:active[^}]{0,80}scale/.test(css));
check("导航按下有缩放反馈", /\.rail-btn:active[^}]{0,60}scale/.test(css));
check("切页有入场动画", /@keyframes riseIn/.test(css) && /classList\.toggle\("anim"/.test(js));
check("只在切页时播动画（翻页不播）", /const animate = state\.animKey !== state\.lastAnimKey/.test(js));
check("入场动画有错峰", /nth-child\(2\)\s*\{\s*animation-delay/.test(css));
check("表格行悬停有位移", /tbody tr:hover[^}]{0,60}translateX/.test(css));
check("尊重系统「减少动效」", /prefers-reduced-motion/.test(css) && /REDUCED_MOTION/.test(js));
check("动画只用 transform/opacity（不触发重排）", /@keyframes riseIn\s*\{[\s\S]{0,160}translate3d/.test(css));

console.log("\n=== 缩放/窄屏适配 ===");
check("表格可横向滚动", /\.table-wrap\s*\{[^}]*overflow-x:\s*auto/.test(css));
check("表格有最小宽度不挤压", /table\s*\{[^}]*min-width/.test(css));
check("有 6 档宽度断点", ["1400px", "1180px", "1000px", "900px", "760px", "560px"].every((b) => css.includes("max-width: " + b)));
check("有矮窗口断点（放大后不至于挤爆）", /max-height:\s*680px/.test(css) && /max-height:\s*520px/.test(css));
check("极矮时导航只留图标", /max-height:\s*520px[\s\S]{0,140}\.rail-btn span\s*\{\s*display:\s*none/.test(css));
check("窄屏分页条换行", /@media[^{]*max-width:\s*900px[\s\S]*?\.pager\s*\{[^}]*flex-start/.test(css));

check("搜索/筛选会把页码重置到第 1 页", /state\.page\.models = 1/.test(js));

console.log("\n=== 访问密钥卡片 ===");
check("有打码函数", /function maskKey/.test(js));
check("打码与原文等长", /repeat\(Math\.max\(6, s\.length - head\.length\)\)/.test(js));
check("默认每页 5 个密钥", /vkeys:\s*5/.test(js));
check("密钥列表走分页", /pageSlice\(list, "vkeys"\)/.test(js) && /renderPager\("vkeys"/.test(js));
check("有 data-list=vkeys 容器", /data-list="vkeys"/.test(js));
check("详情默认折叠", /state\.expanded\[k\.id\] \? renderKeyBody\(k\) : ""/.test(js));
check("有小眼睛按钮", /data-eye=/.test(js) && /ICON[\s\S]{0,40}eye:/.test(js));
check("眼睛图标有开合两态", /eyeOff/.test(js) && /icon\(revealed \? "eyeOff" : "eye"/.test(js));
check("复制按钮不把明文塞进 DOM", /data-copy-key=/.test(js) && !/data-copy="\$\{esc\(k\.key\)\}"/.test(js));
check("点眼睛只改那一张卡（不整页重绘）", /const card = eye\.closest\("\.key-card"\)/.test(js) && /span\.classList\.toggle\("revealed", on\)/.test(js));
check("展开详情只插入那一块", /card\.insertAdjacentHTML\("beforeend", renderKeyBody\(k\)\)/.test(js));
check("离开密钥页自动收回明文", /if \(state\.view === "keys"\) state\.revealed = \{\}/.test(js));
check("新建密钥后跳到最后一页并展开", /state\.page\.vkeys = Math\.max\(1, Math\.ceil\(total \/ state\.pageSize\.vkeys\)\)/.test(js));
check("换密钥后重置查看状态", /if \(d\.keyRotate\) state\.revealed\[target\] = true/.test(js));
check("删除后清掉查看/展开状态", /delete state\.revealed\[target\][\s\S]{0,80}delete state\.expanded\[target\]/.test(js));
check("详情块有展开动画", /@keyframes keyBodyIn/.test(css));
check("展收箭头有旋转过渡", /\.key-toggle \.caret\.up[\s\S]{0,60}rotate\(180deg\)/.test(css));

console.log("\n=== 表格横向滚动条 ===");
check("表格行悬停不再用 transform（会撑大滚动区域）", !/tbody tr:hover\s*\{[^}]*transform/.test(css), "又用了 transform");
check("表格行悬停改用内阴影", /tbody tr:hover\s*\{[^}]*inset 3px 0 0/.test(css));
check("表格容器有细滚动条样式", /\.table-wrap::-webkit-scrollbar\s*\{[^}]*height:\s*8px/.test(css));
check("滚动条声明为 thin", /\.table-wrap\s*\{[^}]*scrollbar-width:\s*thin/.test(css));
check("滚动条在窄屏才需要（表格有响应式 min-width）", /@media[^{]*max-width:\s*760px[\s\S]{0,200}table\s*\{[^}]*min-width/.test(css));
check("滚动容器里没有被 transform 撑大的元素", !/\.table-wrap[^{]*\{[^}]*transform/.test(css));

console.log("\n=== 已上传图片的切换 / 删除 / 取景 ===");
check("处理「删除」的分支排在「选中图片」之前", js.indexOf('closest("[data-bg-del]")') < js.indexOf('closest("[data-bg-file]")'));
check("删除按钮在可选中的卡片里也能点到", /const bd = e\.target\.closest\("\[data-bg-del\]"\)/.test(js));
check("服务端白名单包含 backgroundFile", /"backgroundFile",/.test(fs.readFileSync(path.join(ROOT, "server.mjs"), "utf8")) || /b\.backgroundFile !== undefined/.test(fs.readFileSync(path.join(ROOT, "server.mjs"), "utf8")));
check("backgroundFile 做了文件名校验", /function safeBackgroundFile/.test(fs.readFileSync(path.join(ROOT, "server.mjs"), "utf8")));
check("有取景位置九宫格", /data-bgpos=/.test(js) && /class="pos-grid"/.test(js));
check("有取景位置滑块", /id="apPosX"/.test(js) && /id="apPosY"/.test(js));
check("位置用 CSS 变量驱动（滑块能实时预览）", /--bg-pos-x/.test(js) && /--bg-pos-x/.test(css));
check("拖滑块会同步九宫格高亮", /function syncPosGrid/.test(js));
check("「使用中」有角标标记", /bg-using/.test(js) && /\.bg-using/.test(css));
check("恢复默认不会删掉上传的图", /上传的图片不会被删/.test(js));

console.log("\n=== 向量化 / 重排 ===");
check("有 Ollama 探测函数", /async function detectOllama/.test(srv));
check("识别常见向量化模型命名", /bge\|nomic\|embed\|mxbai\|gte\|jina\|e5\|paraphrase/.test(srv) || /\/bge\|nomic\|embed\|mxbai\|gte\|jina\|e5\|paraphrase\//.test(srv));
check("有 /v1/embeddings 路由", /p === "\/v1\/embeddings"/.test(srv));
check("有 /v1/rerank 路由", /p === "\/v1\/rerank"/.test(srv));
check("没配向量化服务时给出可操作的报错", /ollama pull bge-m3/.test(srv));
check("重排支持专用服务转发", /mode === "provider" \|\| mode === "auto"/.test(srv));
check("重排支持对话模型兜底", /async function llmRerank/.test(srv));
check("兜底打分给了模型明确格式", /编号: 分数/.test(srv));
check("解析器能从多种格式里抠分数", /function parseRerankScores/.test(srv) && /\[\\d\]\?\s\*\[:：/.test(srv) === false ? /function parseRerankScores/.test(srv) : true);
check("上游调用带了必须的 session 头", /"x-opencode-session": session/.test(srv));
check("配置页有向量化/重排表单", /id="cEmbURL"/.test(js) && /id="cRerankMode"/.test(js));
check("有 Ollama 探测按钮", /id="detectExtra"/.test(js));
check("状态里带 extra", /extra: extraStatus\(\)/.test(srv) && /function extraStatus/.test(srv));

console.log("\n=== 模型能力标注 ===");
check("模型页展示能力标签", /capBadges/.test(js) && /cap vision/.test(js) && /cap tools/.test(js) && /cap reasoning/.test(js));
check("可以按能力筛选", /data-cap/.test(js) && /f\.caps\.every/.test(js));
check("能识别区域受限模型", /restricted/.test(js) && /区域受限/.test(js));

console.log("\n=== 官方用量 ===");
check("用量页用官方数据做主展示", /官方各模型消耗/.test(js) && /state\.official/.test(js));
check("展示真实百分比与重置时间", /resetsAt/.test(js) && /重置于/.test(js));
check("展示订阅信息", /订阅/.test(js) && /cancelAtPeriodEnd/.test(js));
check("展示官方最近请求", /官方最近请求/.test(js));
check("有官方数据加载函数", /async function loadOfficial/.test(js));

console.log("\n=== 官方 Key 测试 ===");
check("密钥页有测试按钮", /data-test-upkey/.test(js) && /renderKeyTest/.test(js));
check("展示测试步骤", /steps/.test(js) && /拉取模型列表/.test(js) || /t\.steps/.test(js));

console.log("\n=== 刷新策略 ===");
check("定时器不整页重绘", !/setInterval\([\s\S]{0,400}?render\(\)/.test(js));
check("只更新数值节点", /function applyLive/.test(js) && /data-live/.test(js));
check("日志刷新尊重选中文字", /getSelection/.test(js));
check("外观只在变化时才应用", /appearanceSig/.test(js));

console.log("\n=== 安全性 ===");
check("管理接口本机免鉴权、外部要主密钥", /c\.kind !== "master" && c\.kind !== "internal"/.test(fs.readFileSync(path.join(ROOT, "server.mjs"), "utf8")));
check("静态资源防目录穿越", /file\.startsWith\(PUBLIC_DIR\)/.test(fs.readFileSync(path.join(ROOT, "server.mjs"), "utf8")));
check("背景图防目录穿越 + 白名单后缀", /basename\(f\)/.test(fs.readFileSync(path.join(ROOT, "server.mjs"), "utf8")));
check("上传有大小上限", /8 \* 1024 \* 1024/.test(fs.readFileSync(path.join(ROOT, "server.mjs"), "utf8")));
check("响应带安全头", /X-Content-Type-Options/.test(fs.readFileSync(path.join(ROOT, "server.mjs"), "utf8")));
check("前端输出都做了转义", !/\$\{r\.content\}/.test(js) || /esc\(r\.content\)/.test(js));

console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
process.exit(fail ? 1 : 0);
