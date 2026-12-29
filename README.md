# Cognita

集 **OpenCode Go 中转站 + Persona HUD 动效工作台**、**内置原创星穹酒馆套件** 与 **Cognita 自主记忆智脑核心** 于一体的零依赖本地 AI 伴侣工作台。

## 核心特性

### 1. OpenCode Go 协议中转站 & G-01 Persona HUD
- **多协议统一适配**：将 OpenAI Chat / Responses、Anthropic Messages、Google Gemini 协议统一转换为标准 OpenAI 兼容接口（`http://127.0.0.1:8787/v1`），开箱兼容 SillyTavern、Cherry Studio、NextChat、Claude Code 等客户端。
- **多账号轮换与限额管理**：支持访问密钥分发、token/次数额度控制、实时用量统计与终端级请求日志。
- **Persona 风格全屏舞台**：内置 8 组 9:16 角色立绘动态视频与玻璃破碎/粒子重组转场动画。

### 2. 内置独立酒馆 & 原创星穹套件
- **完整角色卡与世界书引擎**：支持 PNG V2/V3 角色卡编解码、多世界书管理、实时右侧 Persona 状态栏同步、预设快照库。
- **原创三大扩展模块**：
  - `✦ 星绘工坊`：分镜导演式生图代理与角色外貌锁定卡。
  - `◈ 星忆档案`：时间轴卷宗、人物羁绊、世界账簿、本地向量检索引擎（支持对接 Ollama `bge-m3`）与自定义记忆提炼模型路由。
  - `❖ 星轨控台`：纯 Web Audio API 程序化合成提示音、熔断重试规则、楼层对话卡组与预设快照管理。

### 3. Cognita 自主智脑（养鱼核心）
- **三层长期记忆架构**：基于 Node.js 原生 `node:sqlite`（FTS5 全文检索 + 可选本地向量混合检索），支持跨天/跨周独立话题唤醒、防吞约定、结论层自动巡检与 3D 记忆图谱可视化。
- **七轴情绪与三级心跳**：支持低功耗 L1 思考脉搏与 L2 主动表达、模拟独立手机见闻（搜索/阅读/动态）以及可选 OneBot / QQ 桥接。
- **去鱼八股双层引擎（`dsh-yubagu`）**：每回合生成前自动将实时禁词库、Soft 词表、7 类禁用句式与动态禁复用开头注入系统提示词尾部，并保留事后碰撞检测 + 保留上下文记忆的整句退回重说作为兜底。

---

## 运行环境

- **Node.js >= 22.5**（直接使用内置 `node:sqlite` 与原生 `fetch`，**无需 `npm install`**）
- （可选）本地 [Ollama](https://ollama.com/) + `bge-m3` 模型，用于开启高精度语义向量记忆
- （可选）.NET SDK + Windows WebView2，用于自行编译 `desktop/` 下的独立桌面壳

---

## 快速开始

```bash
git clone https://github.com/xiaoqi23232/Cognita.git
cd Cognita
```

1. **创建本地配置文件**（可选，首次运行也会自动初始化默认配置）：
   ```bash
   cp config.example.json config.json
   ```
   按需在 `config.json` 中填入你的上游 API Key，或启动后在控制台「密钥 / 配置」页面中配置。

2. **启动服务**：
   - **Windows 开箱即用**：直接双击根目录的 **`Cognita.exe`** 即可自动启动本地服务并打开独立桌面窗口（无需手动开浏览器，页面左下角显示当前版本 `v1.0.0` 并支持一键「检查更新」）。
   - 或使用命令行启动（双击 `start.cmd` / 终端运行）：
     ```bash
     node server.mjs
     ```
   - 浏览器打开 `http://127.0.0.1:8787/` 即可使用。

---

## 目录结构

```text
Cognita/
├── server.mjs              # 中转站主服务与静态资源入口
├── translate.mjs           # OpenAI / Anthropic / Responses / Gemini 协议互转
├── keys.mjs / usage.mjs    # 密钥额度与用量统计模块
├── official.mjs            # 上游账户与模型目录接口
├── tavern-store.mjs        # 内置独立酒馆与星穹套件后端
├── cognita-store.mjs       # Cognita 自主智脑核心、三层记忆与去八股引擎
├── cognita-db.mjs          # Node 原生 SQLite + FTS5 存储层
├── cognita-phase2.mjs      # 技能、反思学习与 QQ 桥接扩展
├── public/                 # 前端页面、样式、脚本与 8 组角色动画视频
├── desktop/                # Windows WebView2 桌面端源码
├── config.example.json     # 配置模板（实际 config.json 已被 .gitignore 忽略）
└── LICENSE                 # MIT 开源协议
```

## 隐私与安全说明

本仓库仅包含程序源码与默认演示视觉素材。所有个人密钥、账号登录态、聊天记录数据库（`data/`）、运行日志（`logs/`）以及 WebView2 缓存均已通过 `.gitignore` 严格隔离，不会提交到版本库中。

## License

[MIT](./LICENSE)
