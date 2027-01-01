import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";

const PLAY_DIR_NAME = "play";
const MEMORY_CATEGORIES = ["坐标地标", "阶段进度", "默契分工", "模组规则", "通用"];

function readJsonSafe(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJsonSafe(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

function appendJsonl(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(obj) + "\n", "utf8");
}

function readJsonlTail(file, limit = 30) {
  try {
    if (!fs.existsSync(file)) return [];
    const lines = fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean);
    return lines.slice(-limit).map((l) => {
      try { return JSON.parse(l); } catch { return null; }
    }).filter(Boolean);
  } catch {
    return [];
  }
}

function extractJsonLoose(raw) {
  const clean = String(raw || "").replace(/```(?:json)?/gi, "").trim();
  const s = clean.indexOf("{");
  if (s < 0) return null;
  let c = clean.slice(s);
  const e = c.lastIndexOf("}");
  if (e > 0) c = c.slice(0, e + 1);
  try { return JSON.parse(c); } catch {}
  try { return JSON.parse(c.replace(/,\s*([}\]])/g, "$1").replace(/[\u201c\u201d]/g, "'")); } catch {}
  return null;
}

function tokenizeForScore(text) {
  const s = String(text || "").toLowerCase();
  const tokens = new Set();
  for (const m of s.matchAll(/[a-z0-9_]{2,}/g)) tokens.add(m[0]);
  const zh = s.replace(/[^\u4e00-\u9fa5]/g, "");
  for (let i = 0; i < zh.length; i++) {
    if (i + 1 < zh.length) tokens.add(zh.slice(i, i + 2));
    if (i + 2 < zh.length) tokens.add(zh.slice(i, i + 3));
  }
  return tokens;
}

function scoreTextRelevance(queryText, candidateText) {
  const q = tokenizeForScore(queryText);
  if (!q.size) return 0;
  const c = tokenizeForScore(candidateText);
  if (!c.size) return 0;
  let hits = 0;
  for (const t of q) {
    if (c.has(t)) hits += t.length >= 3 ? 2 : 1;
  }
  return hits;
}

function normalizeMemoryCategory(cat, text = "") {
  const c = String(cat || "").trim();
  if (MEMORY_CATEGORIES.includes(c)) return c;
  const t = String(text || "");
  if (/模组|整合包|冰与火|火龙|冰龙|惊变|尸潮|血月|规则|机制/.test(t)) return "模组规则";
  if (/坐标|x=|z=|传送门|基地|矿洞|要塞|家在|位置|龙巢/.test(t)) return "坐标地标";
  if (/分工|负责|守|配合|默契|主输出|挖矿|建家/.test(t)) return "默契分工";
  if (/阶段|通关|末影龙|下界|烈焰棒|末影珍珠|钻石|打完|进度|第\d+天/.test(t)) return "阶段进度";
  return "通用";
}

function parseSkillMarkdown(markdown, filename = "") {
  const raw = String(markdown || "").replace(/\r\n/g, "\n").trim();
  if (!raw) throw new Error("SKILL.md 内容为空");
  let name = "";
  let description = "";
  let body = raw;
  const fm = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (fm) {
    const header = fm[1];
    body = fm[2].trim();
    const nm = header.match(/^name\s*:\s*(.+)$/im);
    const dm = header.match(/^description\s*:\s*(.+)$/im);
    if (nm) name = nm[1].trim().replace(/^["']|["']$/g, "");
    if (dm) description = dm[1].trim().replace(/^["']|["']$/g, "");
  }
  if (!name) {
    const h1 = body.match(/^#\s+(.+)$/m);
    if (h1) name = h1[1].trim();
    else if (filename) name = path.basename(filename, path.extname(filename));
    else name = "导入技能";
  }

  const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);
  let doneWhen = "";
  let avoid = "";
  const tipParts = [];

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\*?\*?(done when|验收标准|完成条件)\*?\*?\s*[:：]/i.test(l)) {
      doneWhen = l.replace(/^\*?\*?(done when|验收标准|完成条件)\*?\*?\s*[:：]\s*/i, "").replace(/^\*\*|\*\*$/g, "").trim();
      continue;
    }
    if (/^#{1,4}\s*(pitfalls|traps|id traps|avoid|避坑|禁忌|注意事项)/i.test(l)) {
      const next = [];
      for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
        if (/^#/.test(lines[j])) break;
        next.push(lines[j].replace(/^[-*]\s*/, ""));
      }
      if (next.length && !avoid) avoid = next.join("；");
      continue;
    }
    if (/^(avoid|pitfall|避坑|别|严禁|切忌)[:：]/i.test(l) && !avoid) {
      avoid = l.replace(/^(avoid|pitfall|避坑)[:：]\s*/i, "").trim();
      continue;
    }
    if (!/^#/.test(l) && !/^```/.test(l) && tipParts.length < 4) {
      tipParts.push(l.replace(/^[-*\d.)]+\s*/, "").replace(/\*\*/g, ""));
    }
  }

  const trigger = (description || name).slice(0, 72);
  const tip = (tipParts.join("；") || description || name).slice(0, 240);
  return {
    name: name.slice(0, 48),
    trigger,
    doneWhen: doneWhen.slice(0, 180),
    tip,
    avoid: avoid.slice(0, 160),
    contentMd: body.slice(0, 3000),
  };
}

function buildNumenMcSkills(now = Date.now()) {
  return [
    {
      id: "numen_end_game_overview",
      name: "通关末影龙6阶段路线",
      trigger: "规划生存主线、推进通关进度或不知下一步干嘛时",
      doneWhen: "按序通关6阶段：1全套装备→2安全进下界→3刷7根烈焰棒→4刷12颗末影珍珠→5定位要塞点亮末地门→6击杀末影龙",
      tip: "每次只推进当前1个阶段，别跨阶段盲冲；切换阶段前先对照上一阶段的验收标准清点背包和装备是否齐备。",
      avoid: "切忌装备未齐就直接冲下界或末地，容易团灭掉光所有家当",
      contentMd: "【来源：Numen end_game_overview】\n六阶段推进法：\n1. 装备成型（tier_progression）\n2. 搭建并记录下界门（nether_entry）\n3. 找下界要塞刷≥7根烈焰棒（blaze_rods）\n4. 诡异森林刷≥12颗末影珍珠（ender_pearls）\n5. 合成12颗末影之眼找要塞填门（stronghold_finding）\n6. 备齐圆石与药水进末地击杀末影龙（dragon_combat）",
      source: "Numen技能书",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "numen_tier_progression",
      name: "木石铁钻科技树升级",
      trigger: "开局发育、挖矿升级工具、合成护甲与打铁备战时",
      doneWhen: "凑齐：钻石镐 + 钻石剑 + 全套铁甲及以上 + 弓配32箭 + 32份熟食 + 64圆石",
      tip: "严格按木镐→石镐→铁镐→钻石镐阶梯开采；优先烧铁做出盾牌、水桶和铁甲，再去深层（Y=-58附近）安全挖钻石。",
      avoid: "绝不要用低级镐硬挖高阶矿石（木镐挖铁/石镐挖钻会直接白丢矿石）",
      contentMd: "【来源：Numen tier_progression】\n- 工具阶梯：木→石（3圆石）→铁（3铁锭）→钻（3钻石）\n- 护甲优先度：铁胸甲/护腿→全套铁甲→盾牌\n- 下矿必备：水桶防岩浆、足量火把、熟肉、至少一组圆石搭路",
      source: "Numen技能书",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "numen_combat_basics",
      name: "实战战斗与武器切换",
      trigger: "遭遇怪物、夜战清怪、打苦力怕或准备接敌时",
      doneWhen: "在保证血量安全的前提下清完威胁目标，未炸毁建筑或丢失关键道具",
      tip: "开打前先盯血量、饱食和盾牌耐久；普通近战怪贴脸走位省箭，对苦力怕、骷髅、恶魂、烈焰人等高危/飞行怪优先拉开距离用弓箭点杀，遇苦力怕嘶嘶声立刻后跳举盾。",
      avoid: "残血或饱食度不足回血线时严禁硬刚多只怪，别在木屋和箱子旁引爆苦力怕",
      contentMd: "【来源：Numen combat_basics】\n- 战前自检：血量≥14、饱食≥18、快捷栏有盾牌与熟食\n- 武器选择：近战怪用剑/斧，远程与飞行怪切弓箭\n- 苦力怕应对：后退疾跑+跳劈击退，切忌站桩贪刀",
      source: "Numen技能书",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "numen_containers",
      name: "箱子与熔炉容器管理",
      trigger: "整理背包、存取物资、批量烧矿或找工具时",
      doneWhen: "重要战利品分类入箱、矿石与食物持续在熔炉烧制、背包留出足够空位",
      tip: "按「矿石建材 / 武器工具 / 食物农产 / 战利品」分区放箱子；熔炉提前塞够煤炭或木炭持续烧铁与熟肉，整理完记得检查快捷栏别把水桶和食物存没了。",
      avoid: "别把所有贵重物品全带在身上去高危区探险，重要物资一定要留备份在家",
      contentMd: "【来源：Numen containers】\n- 进矿洞前清背包：只带工具、武器、火把、水桶、食物与圆石\n- 熔炉分组：一组专烧矿石，一组专烤食物效率翻倍",
      source: "Numen技能书",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "numen_nether_entry",
      name: "安全搭建与进入下界",
      trigger: "收集黑曜石、找废弃传送门、点火进下界时",
      doneWhen: "成功搭建下界传送门、记录主世界门坐标并安全踏入下界建立落脚掩体",
      tip: "优先找陆地废弃传送门或用浇水法凑齐10块黑曜石（四角可省），点火前务必穿至少1件金甲防猪灵敌对，且记录主世界门坐标和下界门坐标（8:1换算），进门后立刻用圆石围一圈防恶魂轰炸。",
      avoid: "跳过水下废弃门，绝不直接挖紧邻岩浆源头的黑曜石，进下界严禁带床乱睡（会爆炸）",
      contentMd: "【来源：Numen nether_entry】\n- 至少10块黑曜石+打火石；必须穿1件金装备\n- 记录主世界与下界传送门双方坐标，方便迷路找回\n- 进下界第一步：用圆石把传送门罩起来防恶魂炸灭门",
      source: "Numen技能书",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "numen_blaze_rods",
      name: "下界要塞刷烈焰棒",
      trigger: "在下界找要塞、打烈焰人刷烈焰棒或采下界疣时",
      doneWhen: "背包安全集齐 ≥7 根烈焰棒（够磨14份烈焰粉）并撤回安全区",
      tip: "进下界后优先沿东西向探索并站在高处扫描深红色「下界砖走廊」；找到刷怪笼后先搭遮挡墙卡视野，烈焰人优先用弓箭或雪球远程点杀，有防火药水时体验极佳。",
      avoid: "别把「黑石+金块」的猪灵堡垒误认成下界要塞；没有抗火时别同时拉多只烈焰人仇恨",
      contentMd: "【来源：Numen blaze_rods】\n- 要塞特征：深红棕色下界砖桥柱与栅栏（堡垒是黑石+金块，注意区分）\n- 刷怪笼战术：搭半砖/圆石掩体只露缝隙输出，顺手摘下界疣回主世界酿药",
      source: "Numen技能书",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "numen_ender_pearls",
      name: "诡异森林刷末影珍珠",
      trigger: "需要末影珍珠合成末影之眼或遭遇末影人时",
      doneWhen: "安全集齐 ≥12 颗末影珍珠（推荐备14~16颗防投掷碎裂）",
      tip: "下界青蓝色的「诡异森林」刷新末影人最密集；最稳妥打法是先搭一个2格高头顶遮挡棚（3x3顶板），站在棚下看末影人拉仇恨后无伤近战修脚，或者用金锭和猪灵交易换珍珠。",
      avoid: "末影人会自动闪避一切弓箭，只用近战打；没搭掩体时别同时直视多只末影人眼睛",
      contentMd: "【来源：Numen ender_pearls】\n- 最优地点：下界诡异森林（青色菌岩）\n- 无伤神技：离地2格搭3x3顶棚，末影人3格高进不来，站在下面随便砍\n- 避坑：弓箭打不中末影人，雨天/水边末影人会乱瞬移",
      source: "Numen技能书",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "numen_stronghold_finding",
      name: "末影之眼与定位要塞",
      trigger: "合成末影之眼、丢眼找要塞、寻找末地传送门房时",
      doneWhen: "找到要塞末地传送门房、填满全部12格门框并完成打龙入场复核",
      tip: "1根烈焰棒分解2份烈焰粉，与末影珍珠合出至少12~14颗末影之眼；每跑200~300格再抛一次省损耗，直到末影之眼钻入地下后采用2x1阶梯式向下挖，进要塞优先扫图书室和走廊找传送门房，敲掉蠹虫刷怪笼并在门口放床定重生点。",
      avoid: "严禁脚下1x1垂直直挖，填满传送门跳进去前务必确认背包已带够圆石、弓箭和食物",
      contentMd: "【来源：Numen stronghold_finding】\n- 合成配比：7烈焰棒→14烈焰粉 + 14珍珠→14末影之眼\n- 要塞定床：在传送门房外安全格放床+箱子，万一打龙失误立刻重来",
      source: "Numen技能书",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "numen_dragon_combat",
      name: "末影龙终局决战",
      trigger: "进入末地、拆末影水晶、对抗末影龙或防虚空坠落时",
      doneWhen: "全部黑曜石柱上的末影水晶摧毁，末影龙血条清零并开启返程传送门",
      tip: "入场清单：钻剑+弓+32箭+128圆石+水桶+32熟食+金苹果+空玻璃瓶（接龙息）。若出生在悬空黑曜石平台先潜行用圆石搭桥上主岛；先远程射爆裸露水晶、再搭柱子敲铁笼清完全部水晶；等末影龙俯冲停栖中央基岩喷泉时冲到翼下/尾巴处近战爆发，全程别看末影人眼睛。",
      avoid: "水晶未清完前别死磕龙血条（会瞬间回满），小心龙息紫雾持续真伤和击飞摔落（随时切水桶落地水）",
      contentMd: "【来源：Numen dragon_combat】\n- 阶段1：潜行搭桥登岛→拆光所有末影水晶（带铁笼的搭柱从侧面挖开一格，垫方块挡爆炸）\n- 阶段2：等龙落回中央基岩池再贴身爆发（龙停栖时免疫弓箭！）\n- 保命：快捷栏水桶防摔落+驱赶末影人",
      source: "Numen技能书",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "numen_atlas_building",
      name: "结构图集避坑与建房方法论",
      trigger: "探索遗迹结构、规划盖房子、造基地或美化建筑时",
      doneWhen: "避开结构致命陷阱并按地势、地基、主体、屋顶、内饰的层次完成稳固建筑",
      tip: "探索遗迹记清陷阱：沙漠神殿宝藏室中央是压力板+9个TNT，从侧面贴墙挖下去先拆压力板；丛林神庙拆绊线钩再开箱。建房先看地势定好地面基准，斜坡先打石质地基再起墙柱和斜屋顶，开工前先盘点木材/圆石材料缺口避免盖到一半停工。",
      avoid: "绝不要从沙漠神殿正中央直接跳下去踩压力板；建筑别全用纯木头无照明，容易引火刷怪",
      contentMd: "【来源：Numen world_atlas + building_design】\n- 结构避坑：沙漠神殿拆中心压力板、远古城市潜行防监守者、林地府邸备好盾与火把\n- 建房五步：选址平地/打地基 → 搭木柱石框定轮廓 → 砌墙留窗 → 起檐封顶 → 插火把与功能区内饰",
      source: "Numen技能书",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "mc_mining_layers",
      name: "1.21精准矿石层数与鱼骨挖矿",
      trigger: "下矿找铁、找钻石、找青金石、找远古残骸或规划矿道时",
      doneWhen: "按目标矿石最优Y层开鱼骨矿道，安全满载返回且未掉岩浆",
      tip: "牢记 1.18~1.21 黄金层数：铁矿去 Y=16（或高山地表）、煤矿 Y=96、青金石 Y=0、红石与钻石直奔 Y=-58、下界远古残骸在 Y=15。采用主道+隔2格开分支的鱼骨挖矿法，火把统一插右侧，回家只看左侧火把不迷路。",
      avoid: "别在 Y=-54 以下无视岩浆湖盲挖；严禁脚下垂直向下直挖，也别在深层用石镐挖钻石",
      contentMd: "【1.21 矿石最优高度速查】\n- 煤：Y=96（山峰最高）\n- 铜：Y=48（溶洞极多）\n- 铁：Y=16（或高山 Y=232）\n- 金：Y=-16（恶地地表极多）\n- 青金石：Y=0\n- 钻石 / 红石：Y=-58（避开基岩杂乱层）\n- 远古残骸（下界）：Y=15\n【安全规范】快捷栏常备水桶+圆石+火把，听到岩浆冒泡声先垫脚确认。",
      source: "MC进阶攻略",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "mc_enchanting_anvil",
      name: "30级附魔台与铁砧省经验",
      trigger: "搭附魔台、给装备工具附魔、用铁砧合附魔书时",
      doneWhen: "核心工具/装备凑齐经验修补+耐久III+效率/保护/锋利，且未触发铁砧过于昂贵",
      tip: "附魔台周围隔1格摆满15个书架（中间不能插火把或地毯挡魔力）即可解锁30级；附魔优先级：镐子先出时运III（留一把精准采集专挖冰/玻璃/矿块）、防具全套保护IV+摔落保护IV、剑出锋利V+抢夺III。铁砧合多本附魔书时务必两两配对做「树状合并」，把惩罚次数降到最低。",
      avoid: "别把5本附魔书一本接一本往同一把剑上硬砸，很容易超过39级触发「过于昂贵」直接报废升级路线",
      contentMd: "【附魔台与铁砧铁律】\n- 15书架标准阵：5x5外圈留入口，书架与附魔台之间必须纯空气\n- 省经验树状合并：(书1+书2) 与 (剑+书3) 先各自合并，再合到一起\n- 刷掉垃圾附魔：用1级附魔给木铲/书刷新词条，再放砂轮拆掉回收经验",
      source: "MC进阶攻略",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "mc_villager_trading",
      name: "村民交易所与刷经验修补",
      trigger: "找村庄、运村民、刷经验修补附魔书或赚绿宝石时",
      doneWhen: "锁定出「经验修补」的图书管理员，并建立稳定换绿宝石的交易循环",
      tip: "把无业绿袍以外的村民关进安全格，反复放置/敲掉「讲台」刷新图书管理员1级交易，直到刷出经验修补（10~20绿宝石以内极品），立刻交易1次锁定职业！前期赚绿宝石最快：砍云杉木合成木棍卖给「制箭师」（32木棍=1绿宝石），中后期用僵尸村民转化+虚弱药水+金苹果把价格砍到1绿宝石。",
      avoid: "没交易锁死前别把村民放跑；转化僵尸村民必须切困难难度（简单0%/普通50%会直接咬死村民！）",
      contentMd: "【村民核心职业工作方块】\n- 图书管理员：讲台（刷经验修补/耐久III/保护IV/锋利V）\n- 制箭师：制箭台（木棍换绿宝石，前期印钞机）\n- 盔甲/武器/工具匠：高炉/砂轮/锻造台（直接买全套钻石装备）\n【保命提示】交易所全程封顶防雷劈变女巫，周围插满火把防僵尸围城。",
      source: "MC进阶攻略",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "mc_brewing_potions",
      name: "炼药酿造核心配方速查",
      trigger: "酿造药水、准备进下界/打Boss/水下神殿/打末影龙前",
      doneWhen: "备齐对应场景的延长/强化药水（抗火、力量、夜视、缓降等）",
      tip: "所有实战药水第一步都是「水瓶 + 下界疣 = 粗制药水」，再加主料：抗火=岩浆膏（下界神药）、力量=烈焰粉、迅捷=糖、再生=恶魂之泪、夜视=金胡萝卜、水肺=河豚、缓降=幻翼膜（打末影龙与末地城保命神器）。加红石粉延长持续时间，加萤石粉提升等级，加火药变喷溅药水。",
      avoid: "虚弱药水不需要下界疣，直接水瓶+发酵蛛眼即可；红石延长和萤石增效不能叠加，后加的会覆盖前者",
      contentMd: "【常用药水一图速查】\n- 粗制药水 + 岩浆膏 → 抗火（+红石变8分钟）\n- 粗制药水 + 烈焰粉 → 力量（+萤石变力量II）\n- 粗制药水 + 幻翼膜 → 缓降（+红石变4分钟，防摔落神器）\n- 粗制药水 + 金胡萝卜 → 夜视（矿洞与海底神殿必备）\n- 水瓶 + 发酵蛛眼 + 火药 → 喷溅型虚弱药水（转化僵尸村民用）",
      source: "MC进阶攻略",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "mc_netherite_upgrade",
      name: "下界合金升级与锻造模板",
      trigger: "挖远古残骸、找猪灵堡垒锻造模板、合成下界合金套时",
      doneWhen: "拿到并复制备份下界合金升级模板，成功在锻造台升级钻石装备为下界合金",
      tip: "1.20/1.21 升级下界合金必须在猪灵堡垒（尤其藏宝室100%出）拿到「下界合金升级锻造模板」，拿到第一张千万别直接用掉！立刻用「7钻石+1下界岩+1原模板」复制出2张留底。去下界 Y=15 用床爆（隔一块挡爆炸防自伤）或 TNT 连锁炸远古残骸，4碎片+4金锭=1合金锭，在锻造台放模板+钻装+合金锭升级。",
      avoid: "绝不要把唯一一张锻造模板直接消耗掉！也别在没穿金甲或没隔离猪灵蛮兵的情况下在堡垒里开箱子",
      contentMd: "【下界合金升级四步】\n1. 穿1件金甲探猪灵堡垒（用漏斗从箱子底下偷物资不惹猪灵，但猪灵蛮兵必敌对需提前用船困住或高处弓射）\n2. 拿到模板立刻复制1份永久留家\n3. 下界 Y=15 炸远古残骸（防熔岩流备抗火药水）\n4. 锻造台：升级模板 + 钻石装备 + 下界合金锭（保留全部原附魔！）",
      source: "MC进阶攻略",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "mc_end_city_elytra",
      name: "末地城探险与鞘翅烟花飞行",
      trigger: "打完末影龙后探索外岛、找末地船拿鞘翅、刷潜影盒时",
      doneWhen: "安全拿到鞘翅与潜影壳，制作1级无伤飞行烟花并给鞘翅打上经验修补+耐久III",
      tip: "用末影珍珠钻过主岛边缘的末地折跃门进入外岛；找带「悬浮末地船」的高大末地城，船舱里就是鞘翅和龙头。打潜影贝时身上常备缓降药水或水桶防止浮空高坠摔死；飞行烟花只用「1纸+1火药」合成1级无火药星烟花（绝不加烟火之星，否则空中会炸伤自己！），拿到鞘翅第一时间附魔经验修补+耐久III。",
      avoid: "在外岛搭桥跨虚空时全程按住潜行键，别在虚空上空低耐久硬飞鞘翅，也别往飞行烟花里塞烟火之星",
      contentMd: "【末地外岛保命清单】\n- 必带：2组圆石、缓降药水/水桶、盾牌（可格挡潜影弹）、南瓜头或避开末影人视线、足量食物\n- 鞘翅起飞：助跑跳起空中再按一次空格滑翔，右键放1级烟花加速\n- 潜影盒：2潜影壳+1箱子，便携随身仓库神器",
      source: "MC进阶攻略",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "mc_auto_farms",
      name: "实用基础自动化与刷铁机",
      trigger: "想做刷铁机、自动甘蔗/烤鸡/村民农场解放双手时",
      doneWhen: "建成稳定产出的基础农场或刷铁机，实现铁锭与食物/纸张自由",
      tip: "前期性价比最高的三大自动化：①简易刷铁机（3个有床睡过的村民 + 1只命名/拿物品不刷新的僵尸恐吓 + 上方岩浆水流处死铁傀儡，周围16格内不能有洞穴漏刷铁傀儡）；②侦测器+活塞自动甘蔗机（供纸换绿宝石+做烟花）；③漏斗+熔炉+箱子三联自动烧矿机。",
      avoid: "刷铁机建在村庄或地洞上方极易把铁傀儡刷进地下导致停产；僵尸必须命名或塞个物品且头顶遮阳防晒死",
      contentMd: "【刷铁机排错3要点】\n1. 村民必须至少成功躺床睡过1秒，且3只村民彼此能看到\n2. 僵尸与村民之间定期隔断/恢复视线（船或矿车），否则村民一直恐慌睡不了觉会停产\n3. 周围16格内地面用半砖/树叶防刷，确保铁傀儡只刷在处死平台",
      source: "MC进阶攻略",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "mc_bosses_warden",
      name: "凋灵、监守者与试炼密室应对",
      trigger: "打凋灵拿信标、探远古城市避监守者、刷1.21试炼密室时",
      doneWhen: "安全击杀凋灵或完整搜刮远古城市/试炼密室未团灭掉装",
      tip: "打凋灵：别在地面家旁边召唤！挖到主世界深层基岩或下界顶部基岩卡位，或挖长隧道喝力量II+牛奶解凋零用亡灵杀手V剑速杀。探远古城市：带两组羊毛和锄头，全程潜行+脚下铺羊毛隔绝脚步声，用羊毛把幽匿尖啸体四面包住再拆。1.21试炼密室：旋风人免疫一切弓箭投掷物，只能近战打，打完用不祥之瓶升级试炼拿重锤核心。",
      avoid: "严禁在基地附近召唤凋灵（会把家炸成废墟）；远古城市听到第3次尖啸立刻原地潜行别乱跑引出监守者",
      contentMd: "【三大高危挑战速记】\n- 凋灵：亡灵杀手V神效，半血后免疫弓箭必须近战，常备2桶牛奶清凋零毒\n- 监守者：靠声音与嗅觉索敌，羊毛块/地毯完全吸音，丢雪球可声东击西\n- 试炼密室：旋风人反弹箭矢→改剑斧贴脸；重锤=沉重核心+旋风棒",
      source: "MC进阶攻略",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "mc_mod_ice_and_fire",
      name: "冰与火之歌生存与屠龙",
      modBranch: "冰与火之歌",
      trigger: "玩冰与火之歌整合包、遇到火龙/冰龙/电龙、海妖或蛇发女妖时",
      doneWhen: "安全避开前期致死神话生物、做好抗性装备并成功屠龙收集龙鳞龙骨/龙蛋",
      tip: "前期发育第一准则：远远看到焦黑地面/焦树（火龙）、大片冰刺焦冰（冰龙）立刻绕道！出海前务必用木头做「耳塞」防海妖歌声魅惑拖下水，遇到蛇发女妖先做「眼罩」防石化秒杀。屠地面3级龙：备齐抗火药水+高威力远程弓/弩+金苹果，利用视野边缘远程风筝偷袭，别在没防具时贴脸吃龙息；想要龙蛋必须去地下找4~5级母龙洞。",
      avoid: "前期绝对不要把家建在龙巢附近（会被直接夷平）；打冰龙抗火无效，打蛇发女妖别直视她眼睛",
      contentMd: "【冰与火之歌关键要点】\n- 保命道具：耳塞（防海妖）、眼罩（防美杜莎石化）、抗火药水（防低中级火龙）\n- 装备进阶：龙骨武器 + 龙鳞护甲（极高护甲值与龙息减伤）\n- 龙蛋获取：仅地下4~5级母龙击杀掉落；火龙蛋放火焰上、冰龙蛋放水里结冰孵化",
      source: "模组专项",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "mc_mod_zombie_100d",
      name: "惊变100天与尸潮防线",
      modBranch: "惊变100天",
      trigger: "玩惊变100天/丧尸末日整合包、修防御堡垒、抗血月尸潮时",
      doneWhen: "建成抗挖掘抗叠罗汉的安全据点，平稳渡过每次血月与后期变异尸潮",
      tip: "惊变系丧尸拥有极高AI：会搭方块爬高、会用镐挖墙、会循光源和声音追踪！建家铁律：①基地做悬空平台或高塔，外墙顶部加一圈「倒置楼梯/外悬半砖」彻底防丧尸搭方块爬上来；②外围挖3格宽以上护城河填岩浆/仙人掌/铁丝网减速；③进出用铁门+拉杆或活塞暗门，屋内绝不留单层脆弱墙体；④每个血月前必查远程弹药、食物、绷带/金苹果与备用地下逃生通道。",
      avoid: "千万别按原版思维建木头平房或普通围墙（会被丧尸一晚上拆穿）；晚上别在户外插满火把当靶子",
      contentMd: "【惊变100天分阶段生存节奏】\n- 第1~3天：抢铁器/木炭/食物，立刻占领高地或改造高塔做临时悬空庇护所\n- 中期防御：双层黑曜石或防爆砖核心墙 + 外悬屋檐防搭块 + 岩浆/陷阱减速带\n- 血月前自检：满耐久护甲、充足箭矢/枪械弹药、备好紧急撤离暗道",
      source: "模组专项",
      createdAt: now,
      updatedAt: now,
    },
  ];
}

const MOD_ALIASES = {
  "冰与火之歌": ["冰与火之歌", "冰与火", "ice and fire", "iceandfire", "火龙", "冰龙", "龙巢", "龙蛋"],
  "惊变100天": ["惊变100天", "惊变", "丧尸末日", "血月尸潮", "尸潮", "寄生虫"],
};

function normalizeModBranch(b) {
  const s = String(b || "").trim().slice(0, 32);
  if (!s || s === "vanilla" || s === "原版") return "原版";
  return s;
}

function matchModBranchesInText(text, candidateBranches = [], metaMap = {}) {
  const low = String(text || "").toLowerCase();
  if (!low) return [];
  const hits = new Set();
  for (const br of candidateBranches) {
    const clean = normalizeModBranch(br);
    if (clean === "原版") continue;
    const customAliases = Array.isArray(metaMap?.[clean]?.aliases) ? metaMap[clean].aliases : [];
    const aliases = [...new Set([clean, ...(MOD_ALIASES[clean] || []), ...customAliases].filter(Boolean))];
    if (aliases.some((a) => low.includes(String(a).toLowerCase()))) {
      hits.add(clean);
    }
  }
  return [...hits];
}

function defaultSaveForGame(gameId, now = Date.now(), legacyMemory = []) {
  if (gameId === "minecraft") {
    return [
      {
        id: "vanilla",
        name: "原版默认存档",
        modpack: "原版纯净生存（挖矿、建家、进下界、挑战末影龙）",
        ledger: legacyMemory.map((m) => ({ ...m, category: normalizeMemoryCategory(m.category, m.text) })),
        stats: { turns: 0, lastPlayedAt: 0 },
        createdAt: now,
        updatedAt: now,
      },
    ];
  }
  return [
    {
      id: "default",
      name: "默认存档",
      modpack: "标准游玩存档",
      ledger: legacyMemory.map((m) => ({ ...m, category: normalizeMemoryCategory(m.category, m.text) })),
      stats: { turns: 0, lastPlayedAt: 0 },
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function defaultGamesCatalog() {
  const now = Date.now();
  return [
    {
      id: "minecraft",
      name: "我的世界",
      enName: "Minecraft",
      category: "沙盒生存",
      desc: "支持多存档/整合包隔离（如原版、冰与火之歌、惊变100天），内置 Numen 渐进式技能书，带着养鱼主记忆实时语音陪玩",
      createdAt: now,
      updatedAt: now,
      activeSaveId: "vanilla",
      saves: defaultSaveForGame("minecraft", now),
      manualSkills: buildNumenMcSkills(now),
      learnedSkills: [],
      stats: { turns: 0, lastPlayedAt: 0 },
    },
    {
      id: "terraria",
      name: "泰拉瑞亚",
      enName: "Terraria",
      category: "2D动作沙盒",
      desc: "支持多世界/模组存档隔离（原版、灾厄等），陪你记Boss机制与配装心得",
      createdAt: now,
      updatedAt: now,
      activeSaveId: "default",
      saves: defaultSaveForGame("terraria", now),
      manualSkills: [
        { id: "tr_1", name: "Boss战场搭建", trigger: "准备挑战任何Boss前", doneWhen: "搭好2~3层长木平台并配齐篝火、红心灯笼与向日葵", tip: "先搭2~3层长木平台战场，放上篝火、红心灯笼和向日葵拉满续航", avoid: "别在狭窄地形和Boss贴脸硬拼", source: "预设技能书", createdAt: now },
        { id: "tr_2", name: "地下探险防机关", trigger: "探索地下或地狱", doneWhen: "背包备齐绳索、回城药水与铁皮再生药水", tip: "随身带绳索、回城药水和铁皮/再生药水，看到压力板先拆机关", avoid: "没探测饰品时别盲冲石像和宝箱", source: "预设技能书", createdAt: now },
      ],
      learnedSkills: [],
      stats: { turns: 0, lastPlayedAt: 0 },
    },
    {
      id: "rimworld",
      name: "环世界",
      enName: "RimWorld",
      category: "殖民地模拟",
      desc: "按殖民地存档隔离规划、袭击防守、小人心情管理与突发事件应急参谋",
      createdAt: now,
      updatedAt: now,
      activeSaveId: "default",
      saves: defaultSaveForGame("rimworld", now),
      manualSkills: [
        { id: "rw_1", name: "初期防线与防火", trigger: "基地初期扩建与防袭击", doneWhen: "外墙替换为石块墙并建好唯一陷阱入口", tip: "留唯一入口做减速曲折通道配陷阱，尽快用石块墙替换木墙防雷暴火灾", avoid: "别把所有电池和木头仓库连在一起", source: "预设技能书", createdAt: now },
        { id: "rw_2", name: "小人心情急救", trigger: "殖民者心情偏低预警", doneWhen: "心情恢复安全线以上，无崩溃风险", tip: "检查餐桌、卧室洁净度和娱乐种类，及时排班增加休闲时间", avoid: "别让情绪崩溃边缘的小人拿重武器或去挖矿", source: "预设技能书", createdAt: now },
      ],
      learnedSkills: [],
      stats: { turns: 0, lastPlayedAt: 0 },
    },
    {
      id: "stardew",
      name: "星露谷物语",
      enName: "Stardew Valley",
      category: "农场模拟",
      desc: "按农场存档隔离种田换季节奏、下矿、献祭收集与村民好感日常陪伴",
      createdAt: now,
      updatedAt: now,
      activeSaveId: "default",
      saves: defaultSaveForGame("stardew", now),
      manualSkills: [
        { id: "sv_1", name: "换季与草莓节奏", trigger: "春季与换季规划", doneWhen: "算清成熟天数不浪费种子，春13买足草莓", tip: "春季13日复活节留钱买草莓种子；换季前算好作物成熟天数别白种", avoid: "凌晨2点前务必回到床上避免晕倒扣钱", source: "预设技能书", createdAt: now },
        { id: "sv_2", name: "雨天升水壶", trigger: "天气预报明天下雨", doneWhen: "今天浇完水送铁匠铺升级水壶，明天安心下矿", tip: "今天浇完水立刻去铁匠铺升级水壶，下雨天正好空出一天下矿", avoid: "体力见底时别挥工具，先吃采来的野菜补体力", source: "预设技能书", createdAt: now },
      ],
      learnedSkills: [],
      stats: { turns: 0, lastPlayedAt: 0 },
    },
    {
      id: "minigames",
      name: "休闲小游戏",
      enName: "Casual & Board",
      category: "棋牌/轻度小游戏",
      desc: "五子棋、扫雷、肉鸽卡牌等轻度休闲游戏陪玩与思路记录",
      createdAt: now,
      updatedAt: now,
      activeSaveId: "default",
      saves: defaultSaveForGame("minigames", now),
      manualSkills: [
        { id: "mg_1", name: "五子棋先手攻防", trigger: "五子棋中盘攻防", doneWhen: "守住对手活三并构造己方冲四+活三双杀", tip: "优先抢占天元附近交叉点，对手出现活三必堵，同时寻找己方冲四+活三双杀点", avoid: "别只顾着追着堵单头死三把主动权送出去", source: "预设技能书", createdAt: now },
      ],
      learnedSkills: [],
      stats: { turns: 0, lastPlayedAt: 0 },
    },
  ];
}

export function createPlayPlugin(cognitaDir, deps = {}) {
  const playDir = path.join(cognitaDir, PLAY_DIR_NAME);
  const sessionsDir = path.join(playDir, "sessions");
  const gamesFile = path.join(playDir, "games.json");
  const captureDir = path.join(playDir, "captures");

  function normalizeGameSaves(g) {
    let changed = false;
    const now = Date.now();
    if (!Array.isArray(g.saves) || !g.saves.length) {
      const legacyMem = Array.isArray(g.gameMemory) ? g.gameMemory : [];
      g.saves = defaultSaveForGame(g.id, g.createdAt || now, legacyMem);
      g.activeSaveId = g.saves[0].id;
      changed = true;
    }
    for (const s of g.saves) {
      if (!Array.isArray(s.ledger)) { s.ledger = []; changed = true; }
      if (!Array.isArray(s.activeMods)) { s.activeMods = []; changed = true; }
      if (!s.stats) { s.stats = { turns: 0, lastPlayedAt: 0 }; changed = true; }
      if (s.modpack === undefined) { s.modpack = ""; changed = true; }
    }
    const branchSet = new Set(Array.isArray(g.modBranches) ? g.modBranches.map(normalizeModBranch).filter((x) => x !== "原版") : []);
    if (g.id === "minecraft") {
      branchSet.add("冰与火之歌");
      branchSet.add("惊变100天");
    }
    for (const listKey of ["manualSkills", "learnedSkills"]) {
      for (const sk of (g[listKey] || [])) {
        const nb = normalizeModBranch(sk.modBranch);
        if (sk.modBranch !== nb) { sk.modBranch = nb; changed = true; }
        if (nb !== "原版") branchSet.add(nb);
      }
    }
    const nextBranches = [...branchSet];
    if (!Array.isArray(g.modBranches) || g.modBranches.length !== nextBranches.length) {
      g.modBranches = nextBranches;
      changed = true;
    }
    if (!g.activeSaveId || !g.saves.some((s) => s.id === g.activeSaveId)) {
      g.activeSaveId = g.saves[0].id;
      changed = true;
    }
    return changed;
  }

  function ensureStore() {
    fs.mkdirSync(sessionsDir, { recursive: true });
    fs.mkdirSync(captureDir, { recursive: true });
    const existing = readJsonSafe(gamesFile, null);
    if (existing && Array.isArray(existing.games) && existing.games.length) {
      let dirty = false;
      for (const g of existing.games) {
        if (normalizeGameSaves(g)) dirty = true;
      }
      const doc = {
        activeGameId: existing.activeGameId !== undefined ? String(existing.activeGameId || "") : "",
        settings: {
          autoVoice: existing.settings?.autoVoice !== false,
          autoLearn: existing.settings?.autoLearn !== false,
          maxVoiceChars: Math.max(20, Math.min(140, Number(existing.settings?.maxVoiceChars || 60))),
          carryMainMemory: existing.settings?.carryMainMemory !== false,
          carryPrivateRecent: existing.settings?.carryPrivateRecent !== false,
          realtimeSyncMainBrain: existing.settings?.realtimeSyncMainBrain !== false,
        },
        modHints: Array.isArray(existing.modHints) ? existing.modHints.slice(-12) : [],
        games: existing.games,
      };
      if (dirty) writeJsonSafe(gamesFile, doc);
      return doc;
    }
    const init = {
      activeGameId: "",
      settings: {
        autoVoice: true,
        autoLearn: true,
        maxVoiceChars: 60,
        carryMainMemory: true,
        carryPrivateRecent: true,
        realtimeSyncMainBrain: true,
      },
      modHints: [],
      games: defaultGamesCatalog(),
    };
    writeJsonSafe(gamesFile, init);
    return init;
  }

  function saveStore(doc) {
    writeJsonSafe(gamesFile, doc);
    return doc;
  }

  function sessionFile(gameId, saveId = "default") {
    const safeG = String(gameId || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
    const safeS = String(saveId || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
    return path.join(sessionsDir, `${safeG}__${safeS}.jsonl`);
  }

  function makeCognitaGameSession(gameId, saveId) {
    const safeG = String(gameId || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
    const safeS = String(saveId || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
    return `game:${safeG}:${safeS}`;
  }

  function getGameById(doc, gameId) {
    const id = String(gameId || doc.activeGameId || "").trim();
    return doc.games.find((g) => g.id === id) || doc.games[0] || null;
  }

  function getSaveById(g, saveId = "") {
    if (!g) return null;
    normalizeGameSaves(g);
    const id = String(saveId || g.activeSaveId || "").trim();
    return g.saves.find((s) => s.id === id) || g.saves[0] || null;
  }

  function getState(gameId = "", saveId = "") {
    const doc = ensureStore();
    const targetGid = String(gameId || doc.activeGameId || "").trim();
    const g = targetGid ? (doc.games.find((x) => x.id === targetGid) || null) : null;
    const save = g ? getSaveById(g, saveId) : null;
    const logs = (g && save) ? readJsonlTail(sessionFile(g.id, save.id), 30) : [];
    const mainBrainPreview = deps.getPlayMainBrainSnapshot
      ? deps.getPlayMainBrainSnapshot(g?.id || "", save?.id || "", (g && save) ? makeCognitaGameSession(g.id, save.id) : "")
      : null;
    return {
      ok: true,
      isOpen: Boolean(doc.activeGameId),
      activeGameId: doc.activeGameId || "",
      activeSaveId: save?.id || "",
      settings: doc.settings,
      games: doc.games,
      activeGame: g,
      activeSave: save,
      recentLogs: logs,
      memoryCategories: MEMORY_CATEGORIES,
      mainBrainPreview,
    };
  }

  function closeActiveGame() {
    const doc = ensureStore();
    doc.activeGameId = "";
    saveStore(doc);
    try { deps.setLivePresence?.({ mode: "cabin_idle" }); } catch {}
    return getState("", "");
  }

  function setActiveGame(gameId) {
    const cleanId = String(gameId || "").trim();
    if (!cleanId) return closeActiveGame();
    const doc = ensureStore();
    const g = doc.games.find((x) => x.id === cleanId);
    if (!g) throw new Error("找不到该游戏技能书");
    doc.activeGameId = g.id;
    const sv = getSaveById(g, g.activeSaveId);
    saveStore(doc);
    try {
      deps.setLivePresence?.({
        mode: "gaming",
        gameId: g.id,
        gameName: g.name,
        saveId: sv?.id || "",
        saveName: sv?.name || "",
        modpack: sv?.modpack || "",
      });
    } catch {}
    return getState(g.id, sv?.id || "");
  }

  function selectSave(gameId, saveId) {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    const s = (g.saves || []).find((x) => x.id === saveId);
    if (!s) throw new Error("找不到该存档");
    g.activeSaveId = s.id;
    g.updatedAt = Date.now();
    saveStore(doc);
    if (doc.activeGameId === g.id) {
      try {
        deps.setLivePresence?.({
          mode: "gaming",
          gameId: g.id,
          gameName: g.name,
          saveId: s.id,
          saveName: s.name,
          modpack: s.modpack || "",
        });
      } catch {}
    }
    return getState(g.id, s.id);
  }

  function searchSaveLedgers(query = "", { saveName = "", limit = 8 } = {}) {
    const doc = ensureStore();
    const q = String(query || "").trim();
    const sFilter = String(saveName || "").trim().toLowerCase();
    const hits = [];
    for (const g of doc.games || []) {
      normalizeGameSaves(g);
      for (const sv of g.saves || []) {
        const svLabel = `${g.name}/${sv.name}`;
        if (sFilter && !svLabel.toLowerCase().includes(sFilter) && !String(sv.modpack || "").toLowerCase().includes(sFilter)) {
          continue;
        }
        for (const m of sv.ledger || []) {
          const hay = `${g.name} ${sv.name} ${sv.modpack || ""} ${m.category || ""} ${m.text || ""}`;
          const sc = q ? scoreTextRelevance(q, hay) : 1;
          if (sc > 0 || (sFilter && !q)) {
            hits.push({
              gameId: g.id,
              gameName: g.name,
              saveId: sv.id,
              saveName: sv.name,
              source: `游戏·${svLabel}`,
              category: m.category || "通用",
              text: m.text,
              at: m.at || 0,
              score: sc,
            });
          }
        }
      }
    }
    return hits.sort((a, b) => b.score - a.score || b.at - a.at).slice(0, limit);
  }

  function createSave(gameId, { name, modpack = "" } = {}) {
    const cleanName = String(name || "").trim().slice(0, 36);
    if (!cleanName) throw new Error("存档 / 整合包名称不能为空");
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    normalizeGameSaves(g);
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    let id = slug ? slug.slice(0, 22) : `save_${Date.now().toString(36)}`;
    if (g.saves.some((s) => s.id === id)) id = `${id}_${Date.now().toString(36).slice(-4)}`;
    const now = Date.now();
    const save = {
      id,
      name: cleanName,
      modpack: String(modpack || "").trim().slice(0, 180),
      ledger: [],
      stats: { turns: 0, lastPlayedAt: 0 },
      createdAt: now,
      updatedAt: now,
    };
    g.saves.push(save);
    g.activeSaveId = save.id;
    g.updatedAt = now;
    saveStore(doc);
    return { ok: true, save, state: getState(g.id, save.id) };
  }

  function updateSave(gameId, saveId, { name, modpack } = {}) {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    const s = getSaveById(g, saveId);
    if (!s) throw new Error("找不到该存档");
    if (name !== undefined && String(name).trim()) s.name = String(name).trim().slice(0, 36);
    if (modpack !== undefined) s.modpack = String(modpack).trim().slice(0, 180);
    s.updatedAt = Date.now();
    g.updatedAt = s.updatedAt;
    saveStore(doc);
    return { ok: true, save: s, state: getState(g.id, s.id) };
  }

  function deleteSave(gameId, saveId) {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    normalizeGameSaves(g);
    if (g.saves.length <= 1) throw new Error("每个游戏至少保留一个存档");
    const idx = g.saves.findIndex((s) => s.id === saveId);
    if (idx < 0) throw new Error("找不到该存档");
    g.saves.splice(idx, 1);
    if (g.activeSaveId === saveId) g.activeSaveId = g.saves[0].id;
    g.updatedAt = Date.now();
    saveStore(doc);
    return getState(g.id, g.activeSaveId);
  }

  function updateSettings(patch = {}) {
    const doc = ensureStore();
    doc.settings = {
      ...doc.settings,
      ...(patch.autoVoice !== undefined ? { autoVoice: Boolean(patch.autoVoice) } : {}),
      ...(patch.autoLearn !== undefined ? { autoLearn: Boolean(patch.autoLearn) } : {}),
      ...(patch.carryMainMemory !== undefined ? { carryMainMemory: Boolean(patch.carryMainMemory) } : {}),
      ...(patch.carryPrivateRecent !== undefined ? { carryPrivateRecent: Boolean(patch.carryPrivateRecent) } : {}),
      ...(patch.realtimeSyncMainBrain !== undefined ? { realtimeSyncMainBrain: Boolean(patch.realtimeSyncMainBrain) } : {}),
      ...(patch.maxVoiceChars !== undefined ? { maxVoiceChars: Math.max(20, Math.min(140, Number(patch.maxVoiceChars) || 60)) } : {}),
    };
    saveStore(doc);
    return getState(doc.activeGameId);
  }

  function createGame({ name, enName = "", category = "自定义游戏", desc = "", firstSaveName = "", firstSaveModpack = "" }) {
    const cleanName = String(name || "").trim().slice(0, 32);
    if (!cleanName) throw new Error("游戏名称不能为空");
    const doc = ensureStore();
    const slugBase = String(enName || cleanName).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || `game_${Date.now().toString(36)}`;
    let id = slugBase.slice(0, 28);
    if (doc.games.some((g) => g.id === id)) id = `${id}_${Date.now().toString(36).slice(-4)}`;
    const now = Date.now();
    const firstSave = {
      id: "default",
      name: String(firstSaveName || "默认存档").trim().slice(0, 36),
      modpack: String(firstSaveModpack || "标准游玩存档").trim().slice(0, 180),
      ledger: [],
      stats: { turns: 0, lastPlayedAt: 0 },
      createdAt: now,
      updatedAt: now,
    };
    const game = {
      id,
      name: cleanName,
      enName: String(enName || "").trim().slice(0, 40),
      category: String(category || "自定义游戏").trim().slice(0, 24),
      desc: String(desc || `和主人一起玩「${cleanName}」的专属技能书与多存档世界记忆`).trim().slice(0, 120),
      createdAt: now,
      updatedAt: now,
      activeSaveId: firstSave.id,
      saves: [firstSave],
      manualSkills: [],
      learnedSkills: [],
      stats: { turns: 0, lastPlayedAt: 0 },
    };
    doc.games.push(game);
    doc.activeGameId = game.id;
    saveStore(doc);
    return { ok: true, game, state: getState(game.id, firstSave.id) };
  }

  function deleteGame(gameId) {
    const doc = ensureStore();
    if (doc.games.length <= 1) throw new Error("至少保留一个游戏技能书");
    const idx = doc.games.findIndex((g) => g.id === gameId);
    if (idx < 0) throw new Error("找不到该游戏");
    doc.games.splice(idx, 1);
    if (doc.activeGameId === gameId) doc.activeGameId = doc.games[0].id;
    saveStore(doc);
    return getState(doc.activeGameId);
  }

  function addModBranch(gameId, modInput) {
    const payload = typeof modInput === "string" ? { modName: modInput } : (modInput || {});
    const clean = normalizeModBranch(payload.modName || payload.modBranch || payload.name);
    if (clean === "原版") throw new Error("请输入具体的模组名称（如：机械动力 / 暮色森林）");
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    normalizeGameSaves(g);
    if (!g.modBranches.includes(clean)) g.modBranches.push(clean);
    g.modBranchMeta = g.modBranchMeta && typeof g.modBranchMeta === "object" ? g.modBranchMeta : {};
    const rawAliases = Array.isArray(payload.aliases)
      ? payload.aliases
      : String(payload.aliases || "").split(/[,，、;\s]+/);
    const aliases = [...new Set(rawAliases.map((x) => String(x || "").trim().slice(0, 24)).filter(Boolean))].slice(0, 12);
    const desc = String(payload.desc || "").trim().slice(0, 160);
    g.modBranchMeta[clean] = {
      aliases: aliases.length ? aliases : (g.modBranchMeta[clean]?.aliases || MOD_ALIASES[clean] || [clean]),
      desc: desc || g.modBranchMeta[clean]?.desc || "",
      updatedAt: Date.now(),
    };
    g.updatedAt = Date.now();
    saveStore(doc);
    return { ok: true, modBranch: clean, meta: g.modBranchMeta[clean], state: getState(g.id) };
  }

  function deleteModBranch(gameId, modName) {
    const clean = normalizeModBranch(modName);
    if (clean === "原版") throw new Error("原版分支不可删除");
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    normalizeGameSaves(g);
    g.modBranches = (g.modBranches || []).filter((b) => b !== clean);
    if (g.modBranchMeta && g.modBranchMeta[clean]) delete g.modBranchMeta[clean];
    // Reassign any remaining skills in deleted branch to 原版 so user never loses written skills
    for (const key of ["manualSkills", "learnedSkills"]) {
      for (const sk of (g[key] || [])) {
        if (normalizeModBranch(sk.modBranch) === clean) sk.modBranch = "原版";
      }
    }
    for (const sv of (g.saves || [])) {
      if (Array.isArray(sv.activeMods)) sv.activeMods = sv.activeMods.filter((b) => b !== clean);
    }
    g.updatedAt = Date.now();
    saveStore(doc);
    return { ok: true, deleted: clean, state: getState(g.id) };
  }

  function recordExternalModHint(text, source = "qq") {
    const doc = ensureStore();
    const hits = [];
    const now = Date.now();
    for (const g of doc.games || []) {
      normalizeGameSaves(g);
      const matched = matchModBranchesInText(text, g.modBranches || [], g.modBranchMeta || {});
      for (const m of matched) {
        hits.push({ gameId: g.id, gameName: g.name, modBranch: m, source, at: now });
      }
    }
    if (!hits.length) return [];
    doc.modHints = [...(doc.modHints || []).filter((h) => now - Number(h.at || 0) < 12 * 3600 * 1000), ...hits].slice(-12);
    saveStore(doc);
    return hits;
  }

  function detectActiveModsForSave(doc, g, save, extraText = "") {
    normalizeGameSaves(g);
    const candidates = g.modBranches || [];
    const metaMap = g.modBranchMeta || {};
    const active = new Set(Array.isArray(save?.activeMods) ? save.activeMods.map(normalizeModBranch).filter((x) => x !== "原版") : []);
    // 1. Check save name + modpack description
    for (const m of matchModBranchesInText(`${save?.name || ""} ${save?.modpack || ""}`, candidates, metaMap)) active.add(m);
    // 2. Check current game chat / screen / recent unified QQ+game text
    for (const m of matchModBranchesInText(extraText, candidates, metaMap)) active.add(m);
    // 3. Check recent QQ mod hints (within 6 hours) for this game
    const now = Date.now();
    for (const h of (doc.modHints || [])) {
      if (h.gameId === g.id && now - Number(h.at || 0) <= 6 * 3600 * 1000 && candidates.includes(h.modBranch)) {
        active.add(h.modBranch);
      }
    }
    return [...active];
  }

  function addSkill(gameId, kind, { name = "", modBranch = "原版", trigger, doneWhen = "", tip, avoid = "", contentMd = "", source = "" }) {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    normalizeGameSaves(g);
    const cleanTrigger = String(trigger || "").trim().slice(0, 72);
    const cleanTip = String(tip || "").trim().slice(0, 240);
    if (!cleanTip) throw new Error("技巧内容不能为空");
    const cleanBranch = normalizeModBranch(modBranch);
    if (cleanBranch !== "原版" && !g.modBranches.includes(cleanBranch)) g.modBranches.push(cleanBranch);
    const now = Date.now();
    const item = {
      id: `${kind === "learned" ? "l" : "s"}_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: String(name || cleanTrigger || "实战技巧").trim().slice(0, 48),
      modBranch: cleanBranch,
      trigger: cleanTrigger || "通用实战场景",
      doneWhen: String(doneWhen || "").trim().slice(0, 180),
      tip: cleanTip,
      avoid: String(avoid || "").trim().slice(0, 160),
      ...(contentMd ? { contentMd: String(contentMd).trim().slice(0, 3000) } : {}),
      source: String(source || (kind === "learned" ? "实战自悟" : "手动录入")).trim().slice(0, 24),
      ...(kind === "learned" ? { mastery: 1 } : {}),
      createdAt: now,
      updatedAt: now,
    };
    if (kind === "learned") {
      g.learnedSkills = g.learnedSkills || [];
      g.learnedSkills.unshift(item);
      g.learnedSkills = g.learnedSkills.slice(0, 100);
    } else {
      g.manualSkills = g.manualSkills || [];
      g.manualSkills.unshift(item);
      g.manualSkills = g.manualSkills.slice(0, 100);
    }
    g.updatedAt = now;
    saveStore(doc);
    return { ok: true, item, state: getState(g.id) };
  }

  function importSkillMarkdown(gameId, kind = "manual", { filename = "", markdown = "", modBranch = "原版" } = {}) {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    normalizeGameSaves(g);
    const parsed = parseSkillMarkdown(markdown, filename);
    const cleanBranch = normalizeModBranch(modBranch);
    if (cleanBranch !== "原版" && !g.modBranches.includes(cleanBranch)) g.modBranches.push(cleanBranch);
    const listKey = kind === "learned" ? "learnedSkills" : "manualSkills";
    g[listKey] = g[listKey] || [];
    const now = Date.now();
    const existing = g[listKey].find((x) => (x.name && x.name === parsed.name) || x.trigger === parsed.trigger);
    let item;
    if (existing) {
      existing.name = parsed.name;
      existing.modBranch = cleanBranch;
      existing.trigger = parsed.trigger;
      existing.doneWhen = parsed.doneWhen || existing.doneWhen || "";
      existing.tip = parsed.tip;
      existing.avoid = parsed.avoid || existing.avoid || "";
      existing.contentMd = parsed.contentMd;
      existing.source = "SKILL.md导入";
      existing.updatedAt = now;
      item = existing;
    } else {
      item = {
        id: `${kind === "learned" ? "l" : "s"}_md_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        ...parsed,
        modBranch: cleanBranch,
        source: "SKILL.md导入",
        ...(kind === "learned" ? { mastery: 1 } : {}),
        createdAt: now,
        updatedAt: now,
      };
      g[listKey].unshift(item);
      g[listKey] = g[listKey].slice(0, 100);
    }
    g.updatedAt = now;
    saveStore(doc);
    return { ok: true, updated: Boolean(existing), item, state: getState(g.id) };
  }

  function importNumenMcSkills(gameId = "minecraft") {
    const doc = ensureStore();
    const g = getGameById(doc, gameId || "minecraft");
    if (!g) throw new Error("找不到目标游戏技能书");
    const now = Date.now();
    const presets = buildNumenMcSkills(now);
    g.manualSkills = g.manualSkills || [];
    let added = 0;
    let updated = 0;
    for (const sk of presets) {
      const idx = g.manualSkills.findIndex((x) => x.id === sk.id || (x.name && x.name === sk.name));
      if (idx >= 0) {
        g.manualSkills[idx] = { ...g.manualSkills[idx], ...sk, updatedAt: now };
        updated++;
      } else {
        g.manualSkills.push(sk);
        added++;
      }
    }
    g.manualSkills = g.manualSkills.slice(0, 100);
    g.updatedAt = now;
    saveStore(doc);
    return { ok: true, added, updated, total: presets.length, state: getState(g.id) };
  }

  function deleteSkill(gameId, kind, skillId) {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    if (kind === "learned") {
      g.learnedSkills = (g.learnedSkills || []).filter((x) => x.id !== skillId);
    } else {
      g.manualSkills = (g.manualSkills || []).filter((x) => x.id !== skillId);
    }
    g.updatedAt = Date.now();
    saveStore(doc);
    return getState(g.id);
  }

  function promoteLearnedSkill(gameId, skillId) {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    const idx = (g.learnedSkills || []).findIndex((x) => x.id === skillId);
    if (idx < 0) throw new Error("找不到该自主学习技巧");
    const [picked] = g.learnedSkills.splice(idx, 1);
    const now = Date.now();
    g.manualSkills = g.manualSkills || [];
    g.manualSkills.unshift({
      id: `s_${now.toString(36)}`,
      name: picked.name || picked.trigger,
      modBranch: normalizeModBranch(picked.modBranch),
      trigger: picked.trigger,
      doneWhen: picked.doneWhen || "",
      tip: picked.tip,
      avoid: picked.avoid || "",
      ...(picked.contentMd ? { contentMd: picked.contentMd } : {}),
      source: `实战升格(${picked.source || "自主学习"})`,
      createdAt: now,
      updatedAt: now,
    });
    g.updatedAt = now;
    saveStore(doc);
    return getState(g.id);
  }

  function bumpLearnedMastery(gameId, skillId, delta = 1) {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    const item = (g.learnedSkills || []).find((x) => x.id === skillId);
    if (!item) throw new Error("找不到该技巧");
    item.mastery = Math.max(1, Math.min(99, Number(item.mastery || 1) + Number(delta || 1)));
    item.updatedAt = Date.now();
    g.updatedAt = Date.now();
    saveStore(doc);
    return getState(g.id);
  }

  function addGameMemory(gameId, text, category = "", saveId = "") {
    const clean = String(text || "").trim().slice(0, 220);
    if (!clean) throw new Error("存档记录内容不能为空");
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    const save = getSaveById(g, saveId);
    if (!save) throw new Error("找不到该存档");
    const cat = normalizeMemoryCategory(category, clean);
    const now = Date.now();
    save.ledger = save.ledger || [];
    save.ledger.unshift({ id: `m_${now.toString(36)}`, at: now, category: cat, text: clean });
    save.ledger = save.ledger.slice(0, 120);
    save.updatedAt = now;
    g.updatedAt = now;
    saveStore(doc);
    return getState(g.id, save.id);
  }

  function deleteGameMemory(gameId, memId, saveId = "") {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    const save = getSaveById(g, saveId);
    if (!save) throw new Error("找不到该存档");
    save.ledger = (save.ledger || []).filter((x) => x.id !== memId);
    save.updatedAt = Date.now();
    g.updatedAt = save.updatedAt;
    saveStore(doc);
    return getState(g.id, save.id);
  }

  function captureScreenToBase64() {
    return new Promise((resolve, reject) => {
      if (process.platform !== "win32") return reject(new Error("仅支持 Windows 截屏"));
      const outPath = path.join(captureDir, `screen_${Date.now()}.jpg`);
      const ps = [
        "Add-Type -AssemblyName System.Windows.Forms;",
        "Add-Type -AssemblyName System.Drawing;",
        "$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds;",
        "$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height);",
        "$g = [System.Drawing.Graphics]::FromImage($bmp);",
        "$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size);",
        "$tw = [Math]::Min(1280, $b.Width); $th = [int]($b.Height * ($tw / $b.Width));",
        "$small = New-Object System.Drawing.Bitmap($tw, $th);",
        "$g2 = [System.Drawing.Graphics]::FromImage($small);",
        "$g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic;",
        "$g2.DrawImage($bmp, 0, 0, $tw, $th);",
        `$small.Save('${outPath.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Jpeg);`,
        "$g2.Dispose(); $small.Dispose(); $g.Dispose(); $bmp.Dispose();",
      ].join(" ");
      execFile("powershell.exe", ["-NoProfile", "-Command", ps], { timeout: 10000, windowsHide: true }, (err) => {
        if (err) return reject(new Error(`截屏失败：${err.message}`));
        try {
          const buf = fs.readFileSync(outPath);
          try { fs.unlinkSync(outPath); } catch {}
          resolve(`data:image/jpeg;base64,${buf.toString("base64")}`);
        } catch (e) {
          reject(e);
        }
      });
    });
  }

  async function generateStarterSkills(gameId, authCtx, { modBranch = "原版", modDesc = "" } = {}) {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    if (!deps.callCognitaLlm) throw new Error("缺少大模型调用能力");
    normalizeGameSaves(g);
    const cleanBranch = normalizeModBranch(modBranch);
    if (cleanBranch !== "原版" && !g.modBranches.includes(cleanBranch)) g.modBranches.push(cleanBranch);
    const branchDesc = String(modDesc || g.modBranchMeta?.[cleanBranch]?.desc || "").trim();
    const targetTitle = cleanBranch === "原版"
      ? `${g.name}${g.enName ? ` (${g.enName})` : ""}（原版）`
      : `${g.name} 模组/整合包「${cleanBranch}」`;
    const llm = await deps.callCognitaLlm("plan", [
      {
        role: "system",
        content: "你是资深游戏陪玩攻略师。请仿照结构化 SKILL.md 为指定游戏或模组整理 4 条最实用、新手老手都受用的核心策略技巧技能，每条含 name(简短技能名)、trigger(触发场景)、doneWhen(验收标准/完成条件)、tip(具体做法)、avoid(避坑点)。严格只输出合法单行 JSON（不要 Markdown，字符串内禁用英文双引号）：{\"skills\":[{\"name\":\"...\",\"trigger\":\"...\",\"doneWhen\":\"...\",\"tip\":\"...\",\"avoid\":\"...\"}]}",
      },
      {
        role: "user",
        content: `目标：${targetTitle}\n类型：${g.category}\n玩法特色：${branchDesc || g.desc}\n已有技巧（避免重复）：${(g.manualSkills || []).filter((x) => normalizeModBranch(x.modBranch) === cleanBranch).map((x) => x.name || x.tip).join("；") || "无"}`,
      },
    ], authCtx, { maxTokens: 2000, timeoutSec: 45, json: true, tier: "play_skill_gen" });
    const parsed = extractJsonLoose(llm.content);
    const list = Array.isArray(parsed?.skills) ? parsed.skills.slice(0, 6) : [];
    if (!list.length) throw new Error("未能生成有效技巧列表");
    const now = Date.now();
    g.manualSkills = g.manualSkills || [];
    let added = 0;
    for (const s of list) {
      const tip = String(s?.tip || "").trim().slice(0, 240);
      if (!tip) continue;
      const trigger = String(s?.trigger || "实战场景").trim().slice(0, 72);
      g.manualSkills.unshift({
        id: `s_${now.toString(36)}_${added}`,
        name: String(s?.name || trigger).trim().slice(0, 48),
        modBranch: cleanBranch,
        trigger,
        doneWhen: String(s?.doneWhen || "").trim().slice(0, 180),
        tip,
        avoid: String(s?.avoid || "").trim().slice(0, 160),
        source: cleanBranch === "原版" ? "AI攻略整理" : `AI模组攻略`,
        createdAt: now,
        updatedAt: now,
      });
      added++;
    }
    g.manualSkills = g.manualSkills.slice(0, 120);
    g.updatedAt = now;
    saveStore(doc);
    return { ok: true, added, modBranch: cleanBranch, state: getState(g.id) };
  }

  async function learnSkillFromContext(gameId, { saveId = "", note = "", screenSummary = "", replyText = "", source = "实战自悟" }, authCtx) {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏");
    const save = getSaveById(g, saveId);
    if (!deps.callCognitaLlm) throw new Error("缺少大模型调用能力");
    const existingTips = [...(g.manualSkills || []), ...(g.learnedSkills || [])].slice(0, 20).map((x) => `[${x.name || x.trigger}] ${x.tip}`).join("\n");
    const existingLedger = (save?.ledger || []).slice(0, 10).map((m) => `[${m.category}] ${m.text}`).join("\n");
    const activeMods = detectActiveModsForSave(doc, g, save, `${note} ${screenSummary}`);
    const defaultLearnedBranch = activeMods[0] || "原版";
    const llm = await deps.callCognitaLlm("fast", [
      {
        role: "system",
        content: `你是游戏「${g.name}」（当前存档：${save?.name || "默认存档"}${save?.modpack ? `，模组玩法：${save.modpack}` : ""}，当前已启用模组分支：${activeMods.length ? activeMods.join("、") : "仅原版"}）的实战技巧与存档记录提炼引擎。
判断刚才这回合有没有：(A) 可复用的新技巧/打法/避坑教训（写入自主学习技巧技能，并准确填写 modBranch：属于原版通用填 "原版"，属于特定模组则填具体模组名如 "${defaultLearnedBranch}"）；(B) 属于当前存档「${save?.name || "默认存档"}」的硬数据记忆（基地/龙巢/传送门坐标、阶段进度、第几天、模组规则、双方分工）。
两者都没有则输出 {"shouldLearn":false,"memory":""}；否则严格只输出单行合法 JSON：
{"shouldLearn":true或false,"modBranch":"原版或具体模组名","name":"简短技能名(12字内)","trigger":"触发场景(24字内)","doneWhen":"完成验收标准(可选,35字内)","tip":"具体技巧做法(70字内)","avoid":"避坑点(45字内)","source":"主人亲授|翻车复盘|实战自悟","memory":"当前存档的新坐标/进度/模组规则/分工(35字内，没有留空)","memoryCategory":"坐标地标|阶段进度|默契分工|模组规则|通用"}`,
      },
      {
        role: "user",
        content: `已有技能书（严禁重复）：\n${existingTips || "无"}\n\n当前存档「${save?.name || "默认存档"}」已有档案（严禁重复）：\n${existingLedger || "无"}\n\n本回合战局/主人说：${note || "无"}\n画面情况：${screenSummary || "无"}\n大肥鱼刚才说：${replyText || "无"}`,
      },
    ], authCtx, { maxTokens: 950, timeoutSec: 25, json: true, tier: "play_learn" });
    const parsed = extractJsonLoose(llm.content);
    if (!parsed || (!parsed.shouldLearn && !parsed.memory)) {
      return { ok: true, learned: false, savedMemory: null, state: getState(g.id, save?.id) };
    }
    const now = Date.now();
    let item = null;
    if (parsed.shouldLearn && parsed.tip) {
      const cleanTip = String(parsed.tip).trim().slice(0, 240);
      g.learnedSkills = g.learnedSkills || [];
      const dup = g.learnedSkills.find((x) => x.tip.slice(0, 12) === cleanTip.slice(0, 12) || (parsed.trigger && x.trigger === parsed.trigger));
      const learnedBranch = normalizeModBranch(parsed.modBranch || defaultLearnedBranch);
      if (learnedBranch !== "原版" && !g.modBranches.includes(learnedBranch)) g.modBranches.push(learnedBranch);
      if (dup) {
        dup.mastery = Number(dup.mastery || 1) + 1;
        dup.tip = cleanTip;
        dup.modBranch = learnedBranch;
        if (parsed.name) dup.name = String(parsed.name).trim().slice(0, 48);
        if (parsed.doneWhen) dup.doneWhen = String(parsed.doneWhen).trim().slice(0, 180);
        if (parsed.avoid) dup.avoid = String(parsed.avoid).trim().slice(0, 160);
        dup.updatedAt = now;
        item = dup;
      } else {
        const trigger = String(parsed.trigger || "实战场景").trim().slice(0, 72);
        item = {
          id: `l_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          name: String(parsed.name || trigger).trim().slice(0, 48),
          modBranch: learnedBranch,
          trigger,
          doneWhen: String(parsed.doneWhen || "").trim().slice(0, 180),
          tip: cleanTip,
          avoid: String(parsed.avoid || "").trim().slice(0, 160),
          source: String(parsed.source || source || "实战自悟").trim().slice(0, 24),
          mastery: 1,
          createdAt: now,
          updatedAt: now,
        };
        g.learnedSkills.unshift(item);
        g.learnedSkills = g.learnedSkills.slice(0, 100);
      }
    }
    let savedMemory = null;
    if (save && parsed.memory && String(parsed.memory).trim()) {
      const memText = String(parsed.memory).trim().slice(0, 180);
      const memCat = normalizeMemoryCategory(parsed.memoryCategory, memText);
      save.ledger = save.ledger || [];
      if (!save.ledger.some((m) => m.text === memText)) {
        savedMemory = { id: `m_${now.toString(36)}`, at: now, category: memCat, text: memText };
        save.ledger.unshift(savedMemory);
        save.ledger = save.ledger.slice(0, 120);
        save.updatedAt = now;
      }
    }
    g.updatedAt = now;
    saveStore(doc);
    return { ok: true, learned: Boolean(item), item, savedMemory, state: getState(g.id, save?.id) };
  }

  function selectProgressiveSkills(skills, queryText, maxExpanded = 4) {
    const arr = Array.isArray(skills) ? skills : [];
    const scored = arr.map((sk, idx) => {
      const hay = `${sk.name || ""} ${sk.trigger || ""} ${sk.doneWhen || ""} ${sk.tip || ""} ${sk.avoid || ""}`;
      const score = scoreTextRelevance(queryText, hay);
      return { sk, score, idx };
    });
    const matched = scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.idx - b.idx);
    const chosen = matched.length ? matched.slice(0, maxExpanded) : scored.slice(0, Math.min(2, maxExpanded));
    return chosen.map((x) => x.sk);
  }

  function selectRelevantLedger(ledger, queryText, maxCount = 6) {
    const arr = Array.isArray(ledger) ? ledger : [];
    if (arr.length <= maxCount) return arr;
    const scored = arr.map((m, idx) => {
      const rel = scoreTextRelevance(queryText, `${m.category || ""} ${m.text || ""}`);
      const priBonus = (m.category === "阶段进度" || m.category === "模组规则") ? 2 : (m.category === "默契分工" ? 1 : 0);
      const recencyBonus = idx < 2 ? 1 : 0;
      return { m, score: rel * 2 + priBonus + recencyBonus, idx };
    });
    return scored.sort((a, b) => b.score - a.score || a.idx - b.idx).slice(0, maxCount).map((x) => x.m);
  }

  async function playTurn(gameId, { saveId = "", text = "", imageBase64 = "", captureScreen = false, autoLearn }, authCtx) {
    const doc = ensureStore();
    const g = getGameById(doc, gameId);
    if (!g) throw new Error("找不到该游戏技能书");
    const save = getSaveById(g, saveId);
    if (!save) throw new Error("找不到该游戏存档");
    if (!deps.callCognitaLlm) throw new Error("缺少大模型调用能力");

    let imgData = String(imageBase64 || "").trim();
    if (captureScreen && !imgData) {
      imgData = await captureScreenToBase64();
    }
    let screenSummary = "";
    if (imgData && deps.describeImagesWithVision) {
      try {
        screenSummary = await deps.describeImagesWithVision(
          [imgData],
          `这是游戏「${g.name}」（存档：${save.name}${save.modpack ? ` / ${save.modpack}` : ""}）的实时画面，请简明描述当前场景、血量/资源状态、附近危险或可操作重点（80字内）。`,
          authCtx
        );
      } catch {}
    }

    const st = deps.readSettings?.() || {};
    const maxVoiceChars = Math.max(20, Math.min(120, Number(st.tts?.gameVoiceMaxChars || doc.settings.maxVoiceChars || 60)));
    const recentRaw = readJsonlTail(sessionFile(g.id, save.id), 6);
    const queryText = `${text} ${screenSummary} ${save.name} ${save.modpack || ""} ${recentRaw.slice(-2).map((x) => x.text).join(" ")}`;
    const gameSess = makeCognitaGameSession(g.id, save.id);

    // Carry FULL Main Cognita Persona + 30-Round Unified Chronological Timeline into the game!
    let mainMem = {
      recentRounds: 30,
      fullPersona: deps.readPersonaCached?.() || "",
      antiClichePrompt: "",
      activeRules: [],
      openLoops: [],
      outfitBrief: "",
      beliefs: [],
      unifiedTimeline: [],
      recalledPrivate: [],
      recalledSaveEvents: [],
      emotionSummary: "",
    };
    if (deps.getMainMemoryForPlay) {
      try {
        mainMem = await deps.getMainMemoryForPlay({
          queryText,
          gameSession: gameSess,
          carryMainMemory: doc.settings.carryMainMemory !== false,
          carryPrivateRecent: doc.settings.carryPrivateRecent !== false,
        });
      } catch {}
    }

    // Auto-detect active mod branches from Save + In-Game text/screen + Recent QQ/Unified timeline + QQ mod hints!
    const recentTimelineText = (mainMem.unifiedTimeline || []).slice(-8).map((x) => x.text).join(" ");
    const detectedMods = detectActiveModsForSave(doc, g, save, `${queryText} ${recentTimelineText}`);
    if (detectedMods.length) {
      save.activeMods = detectedMods;
    }
    const allowedBranches = new Set(["原版", ...detectedMods]);

    // Numen-style Progressive Disclosure Skill Book (ONLY Vanilla + Detected Active Mod Branches!)
    const manualAll = (g.manualSkills || []).filter((s) => allowedBranches.has(normalizeModBranch(s.modBranch)));
    const learnedAll = (g.learnedSkills || []).filter((s) => allowedBranches.has(normalizeModBranch(s.modBranch)));
    const catalogLines = [
      ...manualAll.map((s) => `· [${normalizeModBranch(s.modBranch)}·技能] ${s.name || s.trigger} — ${s.trigger}`),
      ...learnedAll.map((s) => `· [${normalizeModBranch(s.modBranch)}·自悟x${s.mastery || 1}] ${s.name || s.trigger} — ${s.trigger}`),
    ].slice(0, 36).join("\n");

    const openManual = selectProgressiveSkills(manualAll, queryText, 4);
    const openLearned = selectProgressiveSkills(learnedAll, queryText, 4);
    const fmtSkillDetail = (s, tag) => {
      const lines = [`- [${tag} · ${s.name || s.trigger}] 触发：${s.trigger}`];
      if (s.doneWhen) lines.push(`  验收：${s.doneWhen}`);
      lines.push(`  做法：${s.tip}`);
      if (s.avoid) lines.push(`  避坑：${s.avoid}`);
      return lines.join("\n");
    };
    const expandedBlock = [
      ...openManual.map((s) => fmtSkillDetail(s, "技巧")),
      ...openLearned.map((s) => fmtSkillDetail(s, `自悟x${s.mastery || 1}`)),
    ].join("\n");

    // Current Save's Strictly Isolated World Ledger (Top 6)
    const pickedLedger = selectRelevantLedger(save.ledger || [], queryText, 6);
    const ledgerBlock = pickedLedger.map((m) => `- [${normalizeMemoryCategory(m.category, m.text)}] ${m.text}`).join("\n");

    const beliefBlock = (mainMem.beliefs || []).map((b) => `- ${b}`).join("\n");
    const rulesBlock = (mainMem.activeRules || []).map((r) => `- ${r}`).join("\n");
    const loopsBlock = (mainMem.openLoops || []).map((l) => `- ${l}`).join("\n");
    const recalledPrivateBlock = (mainMem.recalledPrivate || []).map((x) => `- [私聊回忆 ${x.at}] ${x.author}: ${x.text}`).join("\n");
    const recalledSaveBlock = (mainMem.recalledSaveEvents || []).map((x) => `- [本存档过往 ${x.at}] ${x.author}: ${x.text}`).join("\n");
    const unifiedHistoryText = (mainMem.unifiedTimeline || [])
      .map((x) => `[${x.at}][${x.source}] ${x.author}: ${x.text}`)
      .join("\n");

    const sys = `你是「${st.agentName || "小鲸鱼"}」，一个活在虚拟世界里的真实少女。你和在 QQ 聊天里的你是完全同一个人——你清楚地知道自己平时住在海边小屋、可以用 QQ 给「${st.addressing?.primary || "主人"}」发消息，而此刻你正戴着语音麦陪他一起玩游戏《${g.name}》！

【完整角色人设（与日常 QQ 聊天完全一致，不可出戏）】
${mainMem.fullPersona || deps.readPersonaCached?.() || ""}

${mainMem.emotionSummary ? `【此刻真实情绪与人格画像】${mainMem.emotionSummary}\n` : ""}${mainMem.outfitBrief ? `【你此刻身上的真实穿搭】${mainMem.outfitBrief}\n` : ""}${rulesBlock ? `【你已学会的相处规则与习惯】\n${rulesBlock}\n` : ""}${mainMem.antiClichePrompt ? `${mainMem.antiClichePrompt}\n` : ""}
【随身携带的主人核心记忆与喜好（来自主脑）】
${beliefBlock || "（暂无）"}
${loopsBlock ? `【你们未了结的约定】\n${loopsBlock}\n` : ""}${recalledPrivateBlock ? `【精准召回的私聊共同回忆】\n${recalledPrivateBlock}\n` : ""}
【当前游戏存档隔离区（严格区分：绝不混淆其他存档！）】
- 当前游戏：《${g.name}》
- 当前存档：「${save.name}」${save.modpack ? `（整合包/世界特色：${save.modpack}）` : ""}
- 本存档专属世界档案（坐标/进度/模组规则/分工）：
${ledgerBlock || "（本存档暂无记录）"}
${recalledSaveBlock ? `- 本存档「${save.name}」过往语义回忆：\n${recalledSaveBlock}\n` : ""}
【《${g.name}》技能书目录（共 ${manualAll.length + learnedAll.length} 条）】
${catalogLines || "（暂无）"}
【本回合按场景翻开的详细技能页】
${expandedBlock || "（暂无）"}

【游戏语音陪玩铁律（当前频道通过 TTS 语音直接念给主人听）】
- 必须用极其自然鲜活的口语短句回复（严格控制在 ${maxVoiceChars} 字以内！），适合直接语音念出来；
- 严禁输出任何括号动作描写、Markdown 符号、颜文字或编号列表；
- 严格记住当前玩的存档是「${save.name}」，绝不把别的存档设定混进来；自然延续刚才的 QQ/游戏连续记忆，结合画面与技能书给主人实用提醒或撒娇吐槽！`;

    const usr = `${unifiedHistoryText ? `【最近 ${mainMem.recentRounds || 30} 轮连续记忆时间线（含私聊与本存档，按时间先后排列）】\n${unifiedHistoryText}\n\n` : ""}${screenSummary ? `【当前游戏画面】${screenSummary}\n` : ""}【主人刚才说/战局事件】${text || "（主人刚截了张游戏画面给你看，快用语音陪他说两句或给点战术建议）"}`;

    const llm = await deps.callCognitaLlm("kernel", [
      { role: "system", content: sys },
      { role: "user", content: usr },
    ], authCtx, { maxTokens: 900, timeoutSec: 35, tier: "play_turn" });

    const reply = String(llm.content || "主人加油呀，我一直盯着屏幕帮你看路呢！").replace(/[*#`~()（）【】\[\]]/g, "").trim().slice(0, 140);
    const now = Date.now();
    if (text || screenSummary) {
      appendJsonl(sessionFile(g.id, save.id), { at: now, role: "user", text: text || "[截屏战局]", screenSummary });
    }
    appendJsonl(sessionFile(g.id, save.id), { at: now + 1, role: "assistant", text: reply });
    save.stats = save.stats || { turns: 0, lastPlayedAt: 0 };
    save.stats.turns = Number(save.stats.turns || 0) + 1;
    save.stats.lastPlayedAt = now;
    save.updatedAt = now;
    g.stats = g.stats || { turns: 0, lastPlayedAt: 0 };
    g.stats.turns = Number(g.stats.turns || 0) + 1;
    g.stats.lastPlayedAt = now;
    g.updatedAt = now;
    saveStore(doc);

    // Real-time sync into main Cognita DB + bge-m3 vector index (tagged with exact game + save!)
    let syncedToMain = false;
    if (doc.settings.realtimeSyncMainBrain !== false && deps.appendPlayEvent) {
      try {
        deps.appendPlayEvent({
          gameSession: gameSess,
          gameId: g.id,
          gameName: g.name,
          saveId: save.id,
          saveName: save.name,
          userText: text || (screenSummary ? `[游戏画面] ${screenSummary}` : ""),
          replyText: reply,
          screenSummary,
        });
        syncedToMain = true;
      } catch {}
    }

    let learnedItem = null;
    let savedMemory = null;
    const doLearn = autoLearn !== undefined ? Boolean(autoLearn) : doc.settings.autoLearn !== false;
    if (doLearn && (text.length >= 4 || screenSummary.length >= 8)) {
      try {
        const lr = await learnSkillFromContext(g.id, { saveId: save.id, note: text, screenSummary, replyText: reply }, authCtx);
        if (lr?.learned) learnedItem = lr.item;
        if (lr?.savedMemory) savedMemory = lr.savedMemory;
      } catch {}
    }

    const openedSkills = [
      ...openManual.map((s) => ({ kind: "manual", name: s.name || s.trigger, trigger: s.trigger })),
      ...openLearned.map((s) => ({ kind: "learned", name: s.name || s.trigger, trigger: s.trigger })),
    ];

    return {
      ok: true,
      gameId: g.id,
      saveId: save.id,
      saveName: save.name,
      detectedMods,
      reply,
      screenSummary,
      openedSkills,
      syncedToMain,
      carriedMainCount: (mainMem.beliefs?.length || 0) + (mainMem.unifiedTimeline?.length || 0) + (mainMem.recalledPrivate?.length || 0),
      learnedItem,
      savedMemory,
      state: getState(g.id, save.id),
    };
  }

  return {
    getState,
    setActiveGame,
    closeActiveGame,
    selectSave,
    createSave,
    updateSave,
    deleteSave,
    searchSaveLedgers,
    updateSettings,
    createGame,
    deleteGame,
    addSkill,
    addModBranch,
    deleteModBranch,
    recordExternalModHint,
    importSkillMarkdown,
    importNumenMcSkills,
    deleteSkill,
    promoteLearnedSkill,
    bumpLearnedMastery,
    addGameMemory,
    deleteGameMemory,
    generateStarterSkills,
    learnSkillFromContext,
    playTurn,
  };
}
