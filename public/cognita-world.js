/* ==========================================================================
   Cognita HD 16-Bit Brain-Controlled Cabin World Engine (v77)
   - Cabin-Only High-Detail 16-Bit JRPG Map (16:9, logical 960x540 @ DPR<=2):
       /static/world/map-cabin.png (Bedroom, Study, Tiled Bathroom, Living+Kitchen, Foyer)
   - 8-Pose Chibi Pixel Whale-Girl Sprite Sheet (/static/world/whale-sprites.png)
   - Pure LLM Brain Control (Zero random mechanical wandering):
       * Chat-driven instant [ACT:spot|bubble] commands (Web + QQ)
       * Autonomous Brain Decisions via POST /api/cognita/world/think
       * Manual 1-click "🧠 立即思考" + toggleable "🧠 大脑托管"
   - Sims-Style Physiological & 28-Day Menstrual Wellness System:
       * 5 Needs: energy, hunger, thirst, bladder (如厕), hygiene (清洁)
       * 28-Day Cycle: 生理期 / 卵泡期 / 排卵期 / 黄体期
       * Cute non-explicit privacy steam/door cloud when using toilet or bathtub
   ========================================================================== */
(function () {
  "use strict";

  const LOGICAL_W = 960;
  const LOGICAL_H = 540;
  const SPRITE_CELL = 128;

  /* ---------------- Preload Art Assets ---------------- */
  const ASSETS = {
    cabin: loadImg("/static/world/map-cabin.png?v=g01v77"),
    sprites: loadImg("/static/world/whale-sprites.png?v=g01v77"),
  };

  function loadImg(src) {
    const img = new Image();
    img.decoding = "async";
    img._ready = false;
    img.onload = () => { img._ready = true; };
    img.onerror = () => { img._ready = false; };
    img.src = src;
    return img;
  }

  /* ---------------- Exact Audited 5-Room Cabin Geometry ---------------- */
  const INDOOR_ROOMS = {
    bedroom:  { xMin: 0.155, yMin: 0.295, xMax: 0.350, yMax: 0.418 },
    study:    { xMin: 0.378, yMin: 0.295, xMax: 0.580, yMax: 0.420 },
    bathroom: { xMin: 0.608, yMin: 0.295, xMax: 0.778, yMax: 0.420 },
    living:   { xMin: 0.155, yMin: 0.595, xMax: 0.778, yMax: 0.812 },
    foyer:    { xMin: 0.505, yMin: 0.762, xMax: 0.605, yMax: 0.875 },
  };

  const INDOOR_DOORWAYS = {
    bedroomDoor:  { x: 0.330, yTop: 0.405, yBot: 0.610 },
    studyDoor:    { x: 0.467, yTop: 0.405, yBot: 0.610 },
    bathroomDoor: { x: 0.689, yTop: 0.405, yBot: 0.610 },
    foyerEntry:   { x: 0.556, yLiving: 0.735 },
  };

  const INDOOR_SPOTS = [
    {
      id: "bed", label: "小鲸鱼被窝", icon: "🛏️", room: "bedroom",
      x: 0.222, y: 0.320, bbox: [0.154, 0.235, 0.108, 0.127],
      zone: "榻榻米卧室", action: "钻进小鲸鱼被窝里香香地打盹休息",
      pose: "sleep", dir: "down", bubble: "💤 呼呼…小鲸鱼充电中…",
      effect: { energy: +22 },
    },
    {
      id: "bookshelf", label: "木质书架", icon: "📚", room: "study",
      x: 0.407, y: 0.352, bbox: [0.378, 0.160, 0.058, 0.172],
      zone: "书房书架前", action: "站在书架前翻找海洋百科和漫画",
      pose: "idle", dir: "up", bubble: "📚 这本海洋图鉴真好看~",
      effect: { energy: +2 },
    },
    {
      id: "study_desk", label: "海景书桌", icon: "📖", room: "study",
      x: 0.486, y: 0.350, bbox: [0.445, 0.220, 0.083, 0.146],
      zone: "海景书房", action: "坐在窗边书桌前写小日记",
      pose: "sit", dir: "up", bubble: "✍️ 记下今天和主人聊的趣事~",
      effect: { energy: +2 },
    },
    {
      id: "easel", label: "海景画架", icon: "🎨", room: "study",
      x: 0.556, y: 0.365, bbox: [0.536, 0.195, 0.044, 0.150],
      zone: "画架角落", action: "在画架前认真给小鲸鱼海景画上色",
      pose: "idle", dir: "up", bubble: "🎨 再添一笔海浪高光~",
      effect: { energy: -2 },
    },
    {
      id: "toilet", label: "卫生间马桶", icon: "🚽", room: "bathroom",
      x: 0.631, y: 0.340, bbox: [0.614, 0.225, 0.038, 0.120],
      zone: "独立卫生间", action: "正在卫生间上厕所并洗干净小手",
      pose: "toilet", dir: "down", bubble: "🚪 洗手间使用中…不许偷看哦！",
      effect: { bladder: +100, hygiene: +4 },
      autoFinish: { sec: 8, exitTo: { x: 0.50, y: 0.66, room: "living" }, bubble: "🫧 上完厕所洗干净手出来啦~", zone: "温暖客厅", action: "刚去完卫生间洗完手走回客厅" },
    },
    {
      id: "bath", label: "泡泡浴缸", icon: "🛁", room: "bathroom",
      x: 0.742, y: 0.335, bbox: [0.718, 0.236, 0.064, 0.166],
      zone: "独立卫生间", action: "在温暖的泡泡浴缸里泡了个香喷喷的热水澡",
      pose: "bath", dir: "down", bubble: "🛁 热水澡好暖和，洗香香啦~",
      effect: { hygiene: +100, energy: +16 },
      autoFinish: { sec: 22, exitTo: { x: 0.56, y: 0.68, room: "living" }, bubble: "🛁 泡完热水澡香喷喷的，出来透透气~", zone: "温暖客厅", action: "刚泡完香喷喷的热水澡走回客厅" },
    },
    {
      id: "kitchen", label: "冰箱与厨房", icon: "🧊", room: "living",
      x: 0.245, y: 0.662, bbox: [0.156, 0.480, 0.146, 0.160],
      zone: "厨房小角落", action: "打开冰箱找小点心并倒了杯热饮",
      pose: "eat", dir: "down", bubble: "🍮 冰箱里藏着小布丁和热可可~",
      effect: { hunger: +25, thirst: +20, bladder: -6 },
      autoFinish: { sec: 12, bubble: "🍮 小点心吃完啦，真开心~", action: "刚在厨房吃完小点心歇一会儿" },
    },
    {
      id: "pc_desk", label: "电脑书桌", icon: "💻", room: "living",
      x: 0.224, y: 0.755, bbox: [0.152, 0.660, 0.092, 0.158],
      zone: "客厅电脑桌", action: "窝在电脑前刷番剧、逛游戏圈",
      pose: "sit", dir: "left", bubble: "💻 冲浪摸鱼中~",
      effect: { energy: -2 },
    },
    {
      id: "dining_table", label: "便当餐桌", icon: "🍱", room: "living",
      x: 0.368, y: 0.665, bbox: [0.303, 0.658, 0.131, 0.157],
      zone: "木质餐桌", action: "坐在餐桌边津津有味地吃热乎乎的便当",
      pose: "eat", dir: "down", bubble: "🍱 啊呜~ 今天的便当超香！",
      effect: { hunger: +45, energy: +6, bladder: -5 },
      autoFinish: { sec: 14, bubble: "🍱 吃饱喝足真满足~", action: "刚在餐桌吃完热乎乎的便当" },
    },
    {
      id: "water_dispenser", label: "饮水机", icon: "💧", room: "living",
      x: 0.400, y: 0.648, bbox: [0.386, 0.483, 0.032, 0.147],
      zone: "客厅饮水机", action: "在饮水机前接了一杯温水吨吨吨喝完",
      pose: "drink", dir: "down", bubble: "💧 咕嘟咕嘟~ 温水好舒服！",
      effect: { thirst: +38, energy: +3, bladder: -10 },
      autoFinish: { sec: 5.5, bubble: "💧 喝完温水舒服多啦~", action: "刚喝完一杯温水在客厅站一会儿" },
    },
    {
      id: "aquarium", label: "海洋鱼缸", icon: "🐠", room: "living",
      x: 0.580, y: 0.648, bbox: [0.543, 0.491, 0.073, 0.139],
      zone: "蓝色水族箱", action: "趴在发光的水族箱前看热带小鱼吐泡泡",
      pose: "idle", dir: "up", bubble: "🐠 小鱼吐泡泡好治愈呀~",
      effect: { energy: +5 },
    },
    {
      id: "sofa", label: "鲸鱼沙发", icon: "🛋️", room: "living",
      x: 0.685, y: 0.705, bbox: [0.651, 0.637, 0.114, 0.109],
      zone: "蓝色鲸鱼沙发", action: "舒舒服服窝在鲸鱼沙发上晃尾巴发呆",
      pose: "sit", dir: "down", bubble: "🛋️ 沙发软乎乎的好舒服~",
      effect: { energy: +10 },
    },
    {
      id: "tv", label: "客厅电视", icon: "📺", room: "living",
      x: 0.682, y: 0.705, bbox: [0.614, 0.742, 0.060, 0.080],
      zone: "客厅电视沙发区", action: "窝在鲸鱼沙发上打开客厅电视追番看剧",
      pose: "watch_tv", dir: "down", bubble: "📺 窝沙发追短剧吃零食，超上头~",
      effect: { energy: +6 },
    },
    {
      id: "foyer", label: "玄关看海", icon: "🚪", room: "foyer",
      x: 0.556, y: 0.818, bbox: [0.498, 0.745, 0.115, 0.140],
      zone: "小屋玄关", action: "站在玄关门边吹海风、张望主人什么时候来找自己",
      pose: "idle", dir: "down", bubble: "🌊 吹吹海风，等主人来陪我~",
      effect: { energy: +3 },
    },
  ];

  const AQUARIUM_GLASS = { x: 0.551, y: 0.518, w: 0.057, h: 0.044 };
  const CABIN_OCEAN = { x: 0.945, y: 0.000, w: 0.055, h: 0.350 };

  /* ---------------- Audio: Subtle Pixel Key Click ---------------- */
  let audioCtx = null;
  function playPixelKeyClick() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(720 + Math.random() * 220, now);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.024);
      g.gain.setValueAtTime(0.02, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.026);
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.028);
    } catch {}
  }

  /* ---------------- Time-of-Day Lighting ---------------- */
  function getTimeLighting(mode) {
    let period = "day", label = "白天", weather = "海风晴朗";
    if (mode === "day") { period = "day"; label = "白天"; weather = "海风晴朗"; }
    else if (mode === "sunset") { period = "sunset"; label = "傍晚"; weather = "橘粉晚霞"; }
    else if (mode === "night") { period = "night"; label = "夜晚"; weather = "微风星夜"; }
    else {
      const hr = new Date().getHours();
      if (hr >= 5 && hr < 7) { period = "dawn"; label = "清晨"; weather = "朝霞微风"; }
      else if (hr >= 7 && hr < 17) { period = "day"; label = "白天"; weather = "海风晴朗"; }
      else if (hr >= 17 && hr < 19) { period = "sunset"; label = "傍晚"; weather = "橘粉晚霞"; }
      else { period = "night"; label = "夜晚"; weather = "微风星夜"; }
    }
    const presets = {
      dawn:   { tint: "rgba(255, 198, 138, 0.14)", lampsOn: true,  isNight: false },
      day:    { tint: "rgba(255, 255, 255, 0.00)", lampsOn: false, isNight: false },
      sunset: { tint: "rgba(249, 115, 22, 0.22)",  lampsOn: true,  isNight: false },
      night:  { tint: "rgba(9, 17, 46, 0.44)",     lampsOn: true,  isNight: true  },
    };
    return { period, label, weather, ...(presets[period] || presets.day) };
  }

  /* ---------------- World State ---------------- */
  const W = {
    canvas: null,
    ctx: null,
    rafId: 0,
    lastTs: 0,
    tick: 0,
    timeMode: "auto",
    soundOn: true,
    onHudUpdate: null,
    lastSyncAt: 0,
    lastSyncedSig: "",
    hoverSpot: null,
    fish: [],
    particles: [],

    // Brain Control State
    hydrated: false,
    tvOn: false,
    brainAutoOn: true,
    brainThinking: false,
    lastCmdId: 0,
    chatHoldUntil: 0,
    controlSource: "brain_ready", // brain_ready | brain_auto | brain_manual | chat | qq_chat | proactive | user_click
    lastBrainThought: "正在连接小鲸鱼的大脑，准备自主安排小屋生活…",
    pollTimer: null,
    autoThinkTimer: null,
    bootThinkTimer: null,

    ch: {
      x: 0.480 * LOGICAL_W,
      y: 0.700 * LOGICAL_H,
      dir: "down",
      state: "idle", // idle | walk | sit | watch_tv | sleep | drink | eat | toilet | bath | phone_typing
      currentSpotId: "sofa",
      spotEnteredAt: Date.now(),
      path: [],
      targetSpot: null,
      activeAutoFinish: null,
      actionTimer: 0,
      pendingBubble: "",
      pendingAction: "",
      zone: "温暖客厅",
      action: "在海边小屋里听大脑安排接下来的事",
      bubble: "🧠 大脑已接管！马上想想干点什么~",
      bubbleTimer: 5.5,
      walkPhase: 0,
      energy: 86,
      hunger: 84,
      thirst: 82,
      bladder: 85,
      hygiene: 88,
      cycleDay: 10,
      cyclePhase: "follicular",
      cyclePhaseLabel: "卵泡期",
      intimate: null,
      moodKey: "clingy",
      moodLabel: "黏人",
      moodColor: "#38bdf8",
    },

    typing: {
      active: false,
      fullText: "",
      shown: "",
      idx: 0,
      charTimer: 0,
      pauseTimer: 0,
      onProgress: null,
      onDone: null,
    },
  };

  function initFish() {
    W.fish = [
      { rx: 0.25, ry: 0.35, vx: 0.14, color: "#fb923c", fin: "#fed7aa", size: 4.2 },
      { rx: 0.72, ry: 0.65, vx: -0.11, color: "#facc15", fin: "#fef08a", size: 3.8 },
      { rx: 0.48, ry: 0.50, vx: 0.09, color: "#f472b6", fin: "#fbcfe8", size: 3.3 },
    ];
  }
  initFish();

  /* ---------------- Spatial Helpers & 5-Room Corridor Routing ---------------- */
  function px(nx) { return nx * LOGICAL_W; }
  function py(ny) { return ny * LOGICAL_H; }
  function inRect(nx, ny, r) {
    return nx >= r.xMin && nx <= r.xMax && ny >= r.yMin && ny <= r.yMax;
  }

  function getIndoorRoom(nx, ny) {
    if (ny < 0.46) {
      if (nx < 0.365) return "bedroom";
      if (nx < 0.595) return "study";
      return "bathroom";
    }
    if (nx >= 0.498 && nx <= 0.613 && ny >= 0.755) return "foyer";
    return "living";
  }

  function buildIndoorRoute(fromX, fromY, toX, toY, toRoomHint) {
    const fnx = fromX / LOGICAL_W, fny = fromY / LOGICAL_H;
    const tnx = toX / LOGICAL_W, tny = toY / LOGICAL_H;
    const rFrom = getIndoorRoom(fnx, fny);
    const rTo = toRoomHint || getIndoorRoom(tnx, tny);
    const pts = [];

    if (rFrom !== rTo) {
      // Exit starting room cleanly through its doorway into living room
      if (rFrom === "bedroom") {
        pts.push({ x: px(INDOOR_DOORWAYS.bedroomDoor.x), y: py(INDOOR_DOORWAYS.bedroomDoor.yTop) });
        pts.push({ x: px(INDOOR_DOORWAYS.bedroomDoor.x), y: py(INDOOR_DOORWAYS.bedroomDoor.yBot) });
      } else if (rFrom === "study") {
        pts.push({ x: px(INDOOR_DOORWAYS.studyDoor.x), y: py(INDOOR_DOORWAYS.studyDoor.yTop) });
        pts.push({ x: px(INDOOR_DOORWAYS.studyDoor.x), y: py(INDOOR_DOORWAYS.studyDoor.yBot) });
      } else if (rFrom === "bathroom") {
        pts.push({ x: px(INDOOR_DOORWAYS.bathroomDoor.x), y: py(INDOOR_DOORWAYS.bathroomDoor.yTop) });
        pts.push({ x: px(INDOOR_DOORWAYS.bathroomDoor.x), y: py(INDOOR_DOORWAYS.bathroomDoor.yBot) });
      } else if (rFrom === "foyer") {
        pts.push({ x: px(INDOOR_DOORWAYS.foyerEntry.x), y: py(INDOOR_DOORWAYS.foyerEntry.yLiving) });
      }

      // Enter destination room cleanly through its doorway
      if (rTo === "bedroom") {
        pts.push({ x: px(INDOOR_DOORWAYS.bedroomDoor.x), y: py(INDOOR_DOORWAYS.bedroomDoor.yBot) });
        pts.push({ x: px(INDOOR_DOORWAYS.bedroomDoor.x), y: py(INDOOR_DOORWAYS.bedroomDoor.yTop) });
      } else if (rTo === "study") {
        pts.push({ x: px(INDOOR_DOORWAYS.studyDoor.x), y: py(INDOOR_DOORWAYS.studyDoor.yBot) });
        pts.push({ x: px(INDOOR_DOORWAYS.studyDoor.x), y: py(INDOOR_DOORWAYS.studyDoor.yTop) });
      } else if (rTo === "bathroom") {
        pts.push({ x: px(INDOOR_DOORWAYS.bathroomDoor.x), y: py(INDOOR_DOORWAYS.bathroomDoor.yBot) });
        pts.push({ x: px(INDOOR_DOORWAYS.bathroomDoor.x), y: py(INDOOR_DOORWAYS.bathroomDoor.yTop) });
      } else if (rTo === "foyer") {
        pts.push({ x: px(INDOOR_DOORWAYS.foyerEntry.x), y: py(INDOOR_DOORWAYS.foyerEntry.yLiving) });
      }
    }
    pts.push({ x: toX, y: toY });
    return pts;
  }

  /* ---------------- Snapshot & Backend Sync ---------------- */
  function getSnapshot() {
    const lt = getTimeLighting(W.timeMode);
    return {
      map: "indoor",
      mapLabel: "海边小屋",
      zone: W.ch.zone,
      action: W.ch.action,
      timePeriod: lt.label,
      weather: lt.weather,
      energy: Math.round(W.ch.energy),
      hunger: Math.round(W.ch.hunger),
      thirst: Math.round(W.ch.thirst),
      bladder: Math.round(W.ch.bladder),
      hygiene: Math.round(W.ch.hygiene),
      cycleDay: W.ch.cycleDay,
      cyclePhase: W.ch.cyclePhase,
      cyclePhaseLabel: W.ch.cyclePhaseLabel,
      intimate: W.ch.intimate || null,
      brainAutoOn: W.brainAutoOn,
      brainThinking: W.brainThinking,
      controlSource: W.controlSource,
      lastBrainThought: W.lastBrainThought,
      state: W.ch.state,
      activityState: W.ch.state,
      lastBubble: W.ch.bubble || "",
      moodLabel: W.ch.moodLabel,
      moodColor: W.ch.moodColor,
      outfit: W.ch.outfit || null,
    };
  }

  function syncWorldToBackend(force = false) {
    if (!W.hydrated && !force) return;
    if (W.ch.state === "phone_typing") return; // Never overwrite real cabin activity with transient typing pose!
    const snap = getSnapshot();
    const sig = `${snap.zone}|${snap.action}|${snap.timePeriod}|${snap.hunger}|${snap.thirst}|${snap.bladder}|${snap.hygiene}`;
    const now = Date.now();
    if (!force && sig === W.lastSyncedSig && now - W.lastSyncAt < 20000) return;
    W.lastSyncedSig = sig;
    W.lastSyncAt = now;
    try {
      fetch("/api/cognita/world", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          zone: snap.zone,
          action: snap.action,
          activityState: W.ch.state,
          lastBubble: W.ch.bubble || "",
          timePeriod: snap.timePeriod,
          weather: snap.weather,
          currentSpotId: W.ch.currentSpotId || "sofa",
          spotEnteredAt: W.ch.spotEnteredAt || Date.now(),
          energy: Math.round(W.ch.energy * 10) / 10,
          hunger: Math.round(W.ch.hunger * 10) / 10,
          thirst: Math.round(W.ch.thirst * 10) / 10,
          bladder: Math.round(W.ch.bladder * 10) / 10,
          hygiene: Math.round(W.ch.hygiene * 10) / 10,
        }),
      }).catch(() => {});
    } catch {}
  }

  function emitHud() {
    if (typeof W.onHudUpdate === "function") {
      try { W.onHudUpdate(getSnapshot()); } catch {}
    }
  }

  /* ---------------- Brain Command Execution ---------------- */
  function goToSpot(spot, { bubbleOverride = "", actionOverride = "", source = "user_click", thought = "" } = {}) {
    if (!spot) return;
    const tx = px(spot.x), ty = py(spot.y);
    W.ch.path = buildIndoorRoute(W.ch.x, W.ch.y, tx, ty, spot.room);
    W.ch.targetSpot = spot;
    W.ch.activeAutoFinish = null;
    W.ch.actionTimer = 0;
    W.ch.pendingBubble = bubbleOverride || "";
    W.ch.pendingAction = actionOverride || "";
    W.ch.state = "walk";
    W.controlSource = source;
    if (thought) W.lastBrainThought = thought;
    W.ch.action = `正往「${spot.label}」走去`;
    if (bubbleOverride) {
      W.ch.bubble = bubbleOverride;
      W.ch.bubbleTimer = 5.0;
    }
    emitHud();
  }

  function applyBrainCommand(cmd) {
    if (!cmd || !cmd.spot) return false;
    const cid = Number(cmd.id || 0);
    if (cid && cid <= W.lastCmdId) return false;
    if (cid) W.lastCmdId = cid;
    if (cmd.source === "chat" || cmd.source === "qq_chat") {
      W.chatHoldUntil = Date.now() + 90000;
    }
    const spot = INDOOR_SPOTS.find((s) => s.id === cmd.spot);
    if (!spot) return false;

    // Continuity: if Brain chose stay=true and she is already at this spot, stay put & refresh thought/bubble!
    if (cmd.stay && W.ch.currentSpotId === spot.id && W.ch.state !== "walk") {
      W.controlSource = cmd.source || "brain_auto";
      W.lastBrainThought = cmd.thought || cmd.action || `继续专心在「${spot.label}」`;
      if (cmd.action) W.ch.action = cmd.action;
      if (cmd.bubble) {
        W.ch.bubble = cmd.bubble;
        W.ch.bubbleTimer = 5.5;
      }
      if (spot.id === "tv") W.tvOn = true;
      emitHud();
      return true;
    }

    goToSpot(spot, {
      bubbleOverride: cmd.bubble || "",
      actionOverride: cmd.action || "",
      source: cmd.source || "brain_auto",
      thought: cmd.thought || cmd.action || `大脑决定去「${spot.label}」`,
    });
    return true;
  }

  async function pollWorldFromBackend() {
    if (!W.canvas) return;
    try {
      const res = await fetch("/api/cognita/world");
      if (!res.ok) return;
      const data = await res.json();
      const w = data?.world;
      if (!w) return;
      if (!W.hydrated) {
        W.hydrated = true;
        if (Number.isFinite(Number(w.energy))) W.ch.energy = Number(w.energy);
        if (Number.isFinite(Number(w.hunger))) W.ch.hunger = Number(w.hunger);
        if (Number.isFinite(Number(w.thirst))) W.ch.thirst = Number(w.thirst);
        if (Number.isFinite(Number(w.bladder))) W.ch.bladder = Number(w.bladder);
        if (Number.isFinite(Number(w.hygiene))) W.ch.hygiene = Number(w.hygiene);
      }
      if (w.cycleDay) {
        W.ch.cycleDay = w.cycleDay;
        W.ch.cyclePhase = w.cyclePhase || "follicular";
        W.ch.cyclePhaseLabel = w.cyclePhaseLabel || "卵泡期";
      }
      if (w.intimate && typeof w.intimate === "object") {
        W.ch.intimate = w.intimate;
      }
      if (w.outfit && typeof w.outfit === "object") {
        W.ch.outfit = w.outfit;
      }
      if (w.lastBrainCommand && w.lastBrainCommand.id > W.lastCmdId && !W.typing.active) {
        applyBrainCommand(w.lastBrainCommand);
      } else {
        if (w.lastBubble && w.lastBubble !== W.lastSyncedBubble && !W.typing.active) {
          W.lastSyncedBubble = w.lastBubble;
          W.ch.bubble = w.lastBubble;
          W.ch.bubbleTimer = 6.0;
        }
        emitHud();
      }
    } catch {}
  }

  async function triggerBrainThink(trigger = "manual") {
    if (W.brainThinking || W.typing.active) return null;
    W.brainThinking = true;
    if (trigger === "manual") {
      W.ch.bubble = "🧠 正在想接下来干点什么…";
      W.ch.bubbleTimer = 4.0;
    }
    emitHud();
    try {
      const res = await fetch("/api/cognita/world/think", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trigger, world: getSnapshot() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        W.lastBrainThought = `大脑思考受阻：${data.error || res.status}`;
        if (trigger === "manual") {
          W.ch.bubble = "💭 大脑刚才走神了一下…";
          W.ch.bubbleTimer = 3.2;
        }
        return null;
      }
      if (data.world?.cycleDay) {
        W.ch.cycleDay = data.world.cycleDay;
        W.ch.cyclePhase = data.world.cyclePhase || "follicular";
        W.ch.cyclePhaseLabel = data.world.cyclePhaseLabel || "卵泡期";
      }
      if (data.skipped && data.reason === "agy_takeover_active") {
        W.controlSource = "mcp";
        W.lastBrainThought = "AGY MCP 接管中，当前由 Gemini 统一控制回复与行动";
        if (trigger === "manual") {
          W.ch.bubble = "🤖 AGY 接管中，听 Gemini 主控指令~";
          W.ch.bubbleTimer = 3.6;
        }
        return null;
      }
      if (data.command) {
        applyBrainCommand(data.command);
        return data.command;
      }
      return null;
    } catch (e) {
      W.lastBrainThought = `大脑连接异常：${e.message}`;
      return null;
    } finally {
      W.brainThinking = false;
      emitHud();
    }
  }

  async function setCycleDay(day) {
    const d = ((Math.max(1, Math.round(Number(day) || 1)) - 1) % 28) + 1;
    try {
      const res = await fetch("/api/cognita/world", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cycleDay: d }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.world) {
        W.ch.cycleDay = data.world.cycleDay;
        W.ch.cyclePhase = data.world.cyclePhase;
        W.ch.cyclePhaseLabel = data.world.cyclePhaseLabel;
        if (data.world.intimate) W.ch.intimate = data.world.intimate;
        W.ch.bubble = W.ch.cyclePhase === "period"
          ? `🌸 进入生理期第 ${W.ch.cycleDay} 天了，想喝温水求抱抱…`
          : `✨ 周期已同步为「${W.ch.cyclePhaseLabel} · 第${W.ch.cycleDay}天」`;
        W.ch.bubbleTimer = 4.2;
        emitHud();
      }
      return data?.world || null;
    } catch { return null; }
  }

  async function updateIntimate(payload = {}) {
    try {
      const res = await fetch("/api/cognita/world", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.world) {
        if (data.world.cycleDay) {
          W.ch.cycleDay = data.world.cycleDay;
          W.ch.cyclePhase = data.world.cyclePhase;
          W.ch.cyclePhaseLabel = data.world.cyclePhaseLabel;
        }
        if (Number.isFinite(Number(data.world.hygiene))) W.ch.hygiene = Number(data.world.hygiene);
        if (data.world.intimate) W.ch.intimate = data.world.intimate;
        emitHud();
      }
      return data?.world || null;
    } catch { return null; }
  }

  function interactById(spotId) {
    if (W.typing.active) return;
    const spot = INDOOR_SPOTS.find((s) => s.id === spotId);
    if (spot) {
      goToSpot(spot, { source: "user_click", thought: `主人引导我去「${spot.label}」` });
    }
  }

  /* ---------------- Phone Typing (Indoor Instant, Preserves True Pre-Msg State!) ---------------- */
  function notifyIncomingMessage({ source = "web" } = {}) {
    // Capture true pre-message state (e.g. sleeping & dream mutter) BEFORE switching to phone_typing!
    const prior = {
      ...getSnapshot(),
      activityState: W.ch.state,
      lastBubble: W.ch.bubble || "",
    };
    W.ch.resumeSpotState = ["sleep", "watch_tv", "sit"].includes(W.ch.state)
      ? { state: W.ch.state, action: W.ch.action }
      : null;

    W.ch.state = "phone_typing";
    W.ch.dir = "down";
    W.ch.path = [];
    W.ch.activeAutoFinish = null;
    W.ch.actionTimer = 0;
    W.ch.action = prior.activityState === "sleep"
      ? "刚从睡梦中被主人消息吵醒，揉着眼睛摸出手机回复"
      : "正掏出小手机一字一字敲字回复主人";
    W.ch.bubble = prior.activityState === "sleep"
      ? "💤 唔嗯…手机响了，迷糊摸出手机…"
      : (source === "qq" ? "📱 收到 QQ 消息！掏出手机打字中…" : "📱 收到主人消息！正在敲字回复…");
    W.ch.bubbleTimer = 6.0;
    emitHud();
    return Promise.resolve(prior);
  }

  function playTypedReply(fullText, onProgress, onDone) {
    const clean = String(fullText || "").trim();
    if (!clean) {
      if (typeof onDone === "function") onDone();
      return;
    }
    W.typing.active = true;
    W.typing.fullText = clean;
    W.typing.shown = "";
    W.typing.idx = 0;
    W.typing.charTimer = 0;
    W.typing.pauseTimer = 0;
    W.typing.onProgress = onProgress || null;
    W.typing.onDone = onDone || null;
    W.ch.state = "phone_typing";
    W.ch.dir = "down";
    W.ch.action = "正低头在手机上认真一个字一个字敲回复";
    emitHud();
  }

  function cancelTyping() {
    W.typing.active = false;
    W.typing.onProgress = null;
    W.typing.onDone = null;
    if (W.ch.state === "phone_typing") {
      W.ch.state = "idle";
      emitHud();
    }
  }

  /* ---------------- Ambient Particles ---------------- */
  function spawnParticle(x, y, text, color) {
    if (W.particles.length > 26) return;
    W.particles.push({
      x: x + (Math.random() - 0.5) * 20,
      y,
      vy: -20 - Math.random() * 14,
      vx: (Math.random() - 0.5) * 8,
      life: 1.7,
      maxLife: 1.7,
      text,
      color,
    });
  }

  /* ---------------- Update Loop ---------------- */
  function updateFishAndParticles(dt) {
    for (const f of W.fish) {
      f.rx += f.vx * dt;
      if (f.rx < 0.12) { f.rx = 0.12; f.vx = Math.abs(f.vx); }
      if (f.rx > 0.88) { f.rx = 0.88; f.vx = -Math.abs(f.vx); }
    }
    for (let i = W.particles.length - 1; i >= 0; i--) {
      const p = W.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) W.particles.splice(i, 1);
    }
  }

  function updateCharacter(dt) {
    const ch = W.ch;
    const hr = new Date().getHours();
    const isLateNight = hr >= 23 || hr < 6;
    const periodFactor = ch.cyclePhase === "period" ? 1.25 : 1.0;

    // Real-world biological timescale (hourly rates / 3600 per second)
    ch.thirst = Math.max(10, ch.thirst - (16 / 3600) * dt);
    ch.bladder = Math.max(10, ch.bladder - (18 / 3600) * dt);
    ch.hunger = Math.max(10, ch.hunger - (12 / 3600) * dt);
    ch.hygiene = Math.max(12, ch.hygiene - (4.5 / 3600) * dt);

    if (ch.state === "sleep") {
      ch.energy = Math.min(100, ch.energy + (16 / 3600) * dt);
    } else if (ch.state === "bath") {
      ch.hygiene = Math.min(100, ch.hygiene + dt * 4.5);
      ch.energy = Math.min(100, ch.energy + dt * 0.6);
    } else if (ch.state === "toilet") {
      ch.bladder = Math.min(100, ch.bladder + dt * 12.0);
    } else {
      const eHr = (isLateNight ? 8.0 : 4.5) * periodFactor;
      ch.energy = Math.max(15, ch.energy - (eHr / 3600) * dt);
    }

    // Short-action natural auto-completion (never gets stuck on toilet/bath/drink/eat!)
    if (ch.actionTimer > 0 && !W.typing.active && ["toilet", "bath", "drink", "eat"].includes(ch.state)) {
      ch.actionTimer -= dt;
      if (ch.actionTimer <= 0) {
        const fin = ch.activeAutoFinish;
        ch.activeAutoFinish = null;
        ch.actionTimer = 0;
        if (fin) {
          if (ch.state === "toilet") ch.bladder = 100;
          if (ch.state === "bath") ch.hygiene = 100;
          if (fin.bubble) {
            ch.bubble = fin.bubble;
            ch.bubbleTimer = 4.6;
          }
          if (fin.exitTo) {
            ch.path = buildIndoorRoute(ch.x, ch.y, px(fin.exitTo.x), py(fin.exitTo.y), fin.exitTo.room || "living");
            ch.targetSpot = {
              zone: fin.zone || "温暖客厅",
              action: fin.action || "回到了客厅",
              pose: "idle",
              dir: "down",
            };
            ch.state = "walk";
          } else {
            ch.state = "idle";
            if (fin.action) ch.action = fin.action;
          }
          emitHud();
          syncWorldToBackend(true);
        }
      }
    }

    // Activity particles
    if (Math.random() < dt * 1.5) {
      if (ch.state === "sleep") spawnParticle(ch.x + 12, ch.y - 44, "Z", "#93c5fd");
      else if (ch.state === "drink") spawnParticle(ch.x, ch.y - 42, "💧", "#38bdf8");
      else if (ch.state === "eat") spawnParticle(ch.x, ch.y - 42, "✨", "#fde68a");
      else if (ch.state === "bath") spawnParticle(ch.x, ch.y - 40, "🫧", "#e0f2fe");
      else if (ch.state === "toilet") spawnParticle(ch.x, ch.y - 40, "☁️", "#f8fafc");
      else if (ch.state === "phone_typing") spawnParticle(ch.x, ch.y - 36, "♪", "#7dd3fc");
    }

    if (ch.bubbleTimer > 0 && !W.typing.active) {
      ch.bubbleTimer -= dt;
      if (ch.bubbleTimer <= 0) ch.bubble = "";
    }

    // Active char-by-char smartphone typing
    if (W.typing.active && ch.state === "phone_typing") {
      if (W.typing.pauseTimer > 0) {
        W.typing.pauseTimer -= dt;
      } else {
        W.typing.charTimer -= dt;
        if (W.typing.charTimer <= 0) {
          const c = W.typing.fullText[W.typing.idx];
          if (c !== undefined) {
            W.typing.shown += c;
            W.typing.idx++;
            if (c === "\n") W.typing.pauseTimer = 0.28;
            else {
              W.typing.charTimer = /[，。！？,.!?~～]/.test(c) ? 0.085 : 0.036;
              if (W.soundOn && W.typing.idx % 2 === 1 && !/\s/.test(c)) playPixelKeyClick();
            }
            const tail = W.typing.shown.split("\n").pop() || "";
            ch.bubble = `📱 ${tail.slice(-16)}${W.typing.idx < W.typing.fullText.length ? "▌" : ""}`;
            ch.bubbleTimer = 3.2;
            if (typeof W.typing.onProgress === "function") {
              try { W.typing.onProgress(W.typing.shown); } catch {}
            }
          } else {
            W.typing.active = false;
            const doneCb = W.typing.onDone;
            W.typing.onProgress = null;
            W.typing.onDone = null;
            ch.bubble = "✨ 发出去啦~";
            ch.bubbleTimer = 2.6;
            if (ch.resumeSpotState) {
              ch.state = ch.resumeSpotState.state;
              ch.action = ch.resumeSpotState.action;
              ch.resumeSpotState = null;
            } else {
              ch.state = "idle";
              ch.action = `刚在「${ch.zone}」用手机回复完主人`;
            }
            emitHud();
            syncWorldToBackend(false);
            if (typeof doneCb === "function") {
              try { doneCb(); } catch {}
            }
          }
        }
      }
      return;
    }

    // Path following along room corridors
    if (ch.state === "walk" && ch.path.length) {
      const next = ch.path[0];
      const dx = next.x - ch.x;
      const dy = next.y - ch.y;
      const dist = Math.hypot(dx, dy);
      const speed = 112;

      if (Math.abs(dx) > Math.abs(dy)) ch.dir = dx >= 0 ? "right" : "left";
      else ch.dir = dy >= 0 ? "down" : "up";
      ch.walkPhase += dt * 8.2;

      if (dist <= speed * dt + 1.5) {
        ch.x = next.x;
        ch.y = next.y;
        ch.path.shift();
        if (!ch.path.length) {
          const sp = ch.targetSpot;
          ch.state = sp?.pose || "idle";
          ch.dir = sp?.dir || "down";
          ch.zone = sp?.zone || ch.zone;
          if (sp?.id) {
            if (ch.currentSpotId !== sp.id) ch.spotEnteredAt = Date.now();
            ch.currentSpotId = sp.id;
          }
          W.tvOn = ch.state === "watch_tv";
          ch.action = ch.pendingAction || sp?.action || "在海边小屋里安静待着";
          const bub = ch.pendingBubble || (ch.cyclePhase === "period" && sp?.id === "water_dispenser"
            ? "💧 经期多喝温水暖暖肚子~"
            : (sp?.bubble || ""));
          if (bub) {
            ch.bubble = bub;
            ch.bubbleTimer = 5.2;
          }
          ch.pendingBubble = "";
          ch.pendingAction = "";
          if (sp?.effect) {
            if (sp.effect.energy) ch.energy = Math.max(0, Math.min(100, ch.energy + sp.effect.energy));
            if (sp.effect.hunger) ch.hunger = Math.max(0, Math.min(100, ch.hunger + sp.effect.hunger));
            if (sp.effect.thirst) ch.thirst = Math.max(0, Math.min(100, ch.thirst + sp.effect.thirst));
            if (sp.effect.bladder) ch.bladder = Math.max(0, Math.min(100, ch.bladder + sp.effect.bladder));
            if (sp.effect.hygiene) ch.hygiene = Math.max(0, Math.min(100, ch.hygiene + sp.effect.hygiene));
          }
          if (sp?.autoFinish) {
            ch.activeAutoFinish = sp.autoFinish;
            ch.actionTimer = sp.autoFinish.sec || 8;
          } else {
            ch.activeAutoFinish = null;
            ch.actionTimer = 0;
          }
          emitHud();
          syncWorldToBackend(true);
        }
      } else {
        ch.x += (dx / dist) * speed * dt;
        ch.y += (dy / dist) * speed * dt;
      }
    }
  }

  /* ---------------- HD Rendering ---------------- */
  function drawRadialGlow(ctx, x, y, r, color) {
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawAmbientCabin(ctx, lt, tSec) {
    // 1. Animated tropical fish & rising bubbles inside aquarium glass rect
    const ax = px(AQUARIUM_GLASS.x), ay = py(AQUARIUM_GLASS.y);
    const aw = px(AQUARIUM_GLASS.w), ah = py(AQUARIUM_GLASS.h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ax, ay, aw, ah);
    ctx.clip();

    const shim = 0.08 + 0.05 * Math.sin(tSec * 2.2);
    ctx.fillStyle = `rgba(56, 189, 248, ${shim.toFixed(3)})`;
    ctx.fillRect(ax, ay, aw, ah);

    for (const f of W.fish) {
      const fx = ax + f.rx * aw;
      const fy = ay + f.ry * ah + Math.sin(tSec * 3.2 + f.rx * 10) * 2.0;
      const dir = f.vx >= 0 ? 1 : -1;
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.ellipse(fx, fy, f.size, f.size * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = f.fin;
      ctx.beginPath();
      ctx.moveTo(fx - dir * f.size, fy);
      ctx.lineTo(fx - dir * (f.size + 3.2), fy - 2.2);
      ctx.lineTo(fx - dir * (f.size + 3.2), fy + 2.2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "rgba(224, 242, 254, 0.72)";
    for (let i = 0; i < 4; i++) {
      const bx = ax + aw * (0.2 + i * 0.2);
      const by = ay + ah - (((tSec * 12 + i * 9) % ah));
      ctx.beginPath();
      ctx.arc(bx + Math.sin(tSec * 4 + i) * 1.2, by, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 2. Ocean sparkles top-right
    ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
    for (let i = 0; i < 6; i++) {
      const phase = Math.sin(tSec * 2.6 + i * 1.7);
      if (phase > 0.35) {
        const sx = px(CABIN_OCEAN.x + ((i * 0.19) % 0.85) * CABIN_OCEAN.w);
        const sy = py(CABIN_OCEAN.y + ((i * 0.23 + 0.05) % 0.85) * CABIN_OCEAN.h);
        ctx.fillRect(sx, sy, 5 * phase, 2);
      }
    }

    // 2b. 16-Bit Wooden TV Console & Animated Screen (Spot 4A: between foyer & coffee table, facing sofa)
    drawLivingRoomTv(ctx, lt, tSec);

    // 3. Time-of-day tint + warm night glows (aquarium, PC monitor, study lamp, bathroom, TV)
    if (lt.tint && lt.period !== "day") {
      ctx.fillStyle = lt.tint;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }
    if (W.tvOn) {
      drawRadialGlow(ctx, px(0.644), py(0.774), 78, "rgba(96, 165, 250, 0.28)");
    }
    if (lt.lampsOn) {
      drawRadialGlow(ctx, ax + aw / 2, ay + ah / 2, 68, "rgba(56, 189, 248, 0.28)");
      drawRadialGlow(ctx, px(0.185), py(0.715), 52, "rgba(56, 189, 248, 0.22)");
      drawRadialGlow(ctx, px(0.486), py(0.285), 65, "rgba(253, 224, 71, 0.20)");
      drawRadialGlow(ctx, px(0.695), py(0.320), 60, "rgba(186, 230, 253, 0.18)");
      drawRadialGlow(ctx, px(0.470), py(0.680), 115, "rgba(251, 191, 36, 0.14)");
    }
  }

  function drawLivingRoomTv(ctx, lt, tSec) {
    // Placed cleanly at Spot 4A [0.616, 0.744, 0.056, 0.076] (zero overlap with foyer or coffee table)
    const tx = Math.round(px(0.617));
    const ty = Math.round(py(0.746));
    const tw = Math.round(px(0.054)); // ~52px
    const th = Math.round(py(0.072)); // ~39px

    ctx.save();
    // Soft floor drop shadow
    ctx.fillStyle = "rgba(35, 20, 10, 0.34)";
    ctx.beginPath();
    ctx.roundRect(tx + 1, ty + th - 6, tw, 9, 3);
    ctx.fill();

    // Warm honey-oak wooden TV console cabinet (lower half)
    const cabY = ty + Math.round(th * 0.56);
    const cabH = Math.round(th * 0.44);
    ctx.fillStyle = "#4a2511";
    ctx.fillRect(tx, cabY, tw, cabH);
    ctx.fillStyle = "#b46d34";
    ctx.fillRect(tx + 2, cabY + 2, tw - 4, cabH - 4);
    ctx.fillStyle = "#d9924c";
    ctx.fillRect(tx + 2, cabY + 2, tw - 4, 3);
    // Cabinet shelf recess & mini console box
    ctx.fillStyle = "#3a1d0d";
    ctx.fillRect(tx + 6, cabY + 7, tw - 12, cabH - 10);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(tx + 9, cabY + 10, 8, 2); // set-top box LED

    // TV Stand Neck
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(tx + Math.round(tw / 2) - 4, cabY - 4, 8, 5);

    // 16-Bit Retro-Modern Flat Screen Bezel
    const scrX = tx + 3;
    const scrY = ty;
    const scrW = tw - 6;
    const scrH = cabY - ty - 3;
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.roundRect(scrX - 1, scrY - 1, scrW + 2, scrH + 2, 3);
    ctx.fill();
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(scrX, scrY, scrW, scrH);

    // TV Screen Interior (Animated scenes when ON, glossy dark when OFF)
    const ix = scrX + 2, iy = scrY + 2, iw = scrW - 4, ih = scrH - 4;
    if (W.tvOn) {
      const chIdx = Math.floor(tSec / 6) % 3;
      if (chIdx === 0) {
        // Channel 1: Cozy ocean anime sky + bobbing pixel whale
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(ix, iy, iw, Math.round(ih * 0.55));
        ctx.fillStyle = "#0284c7";
        ctx.fillRect(ix, iy + Math.round(ih * 0.55), iw, ih - Math.round(ih * 0.55));
        const wx = ix + 6 + Math.round(((tSec * 8) % (iw - 14)));
        const wy = iy + Math.round(ih * 0.48 + Math.sin(tSec * 4) * 1.5);
        ctx.fillStyle = "#e0f2fe";
        ctx.fillRect(wx, wy, 7, 4);
      } else if (chIdx === 1) {
        // Channel 2: Warm sunset drama scene
        ctx.fillStyle = "#fb923c";
        ctx.fillRect(ix, iy, iw, Math.round(ih * 0.6));
        ctx.fillStyle = "#7c3aed";
        ctx.fillRect(ix, iy + Math.round(ih * 0.6), iw, ih - Math.round(ih * 0.6));
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(ix + iw * 0.65, iy + ih * 0.42, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Channel 3: Starry night idol stage
        ctx.fillStyle = "#1e1b4b";
        ctx.fillRect(ix, iy, iw, ih);
        ctx.fillStyle = "#f472b6";
        ctx.fillRect(ix + 5 + Math.round(Math.sin(tSec * 5) * 4), iy + 4, 5, 7);
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(ix + iw - 12 - Math.round(Math.sin(tSec * 5) * 4), iy + 4, 5, 7);
      }
      // Subtle scanline shimmer
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(ix, iy + Math.floor((tSec * 18) % ih), iw, 1.5);
      // Green power LED
      ctx.fillStyle = "#4ade80";
      ctx.fillRect(scrX + scrW - 4, scrY + scrH - 2, 2, 1.5);
    } else {
      ctx.fillStyle = "#0b1224";
      ctx.fillRect(ix, iy, iw, ih);
      // Subtle diagonal glass glint
      ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
      ctx.fillRect(ix + 3, iy + 2, 8, 2);
      // Red standby LED
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(scrX + scrW - 4, scrY + scrH - 2, 2, 1.5);
    }
    ctx.restore();
  }

  function drawHoverHighlight(ctx, tSec) {
    const sp = W.hoverSpot;
    if (!sp || !sp.bbox) return;
    const [bx, by, bw, bh] = sp.bbox;
    const rx = px(bx), ry = py(by), rw = px(bw), rh = py(bh);
    const pulse = 0.55 + 0.35 * Math.sin(tSec * 5);

    ctx.save();
    ctx.strokeStyle = `rgba(56, 189, 248, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 8);
    ctx.stroke();
    ctx.setLineDash([]);

    const txt = `${sp.icon || "✨"} ${sp.label}`;
    ctx.font = "600 12px 'Microsoft YaHei', system-ui, sans-serif";
    const tw = ctx.measureText(txt).width + 18;
    const tx = Math.max(8, Math.min(LOGICAL_W - tw - 8, rx + rw / 2 - tw / 2));
    const ty = Math.max(8, ry - 28);
    ctx.fillStyle = "rgba(8, 15, 36, 0.90)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.78)";
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(tx, ty, tw, 22, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#e0f2fe";
    ctx.textBaseline = "middle";
    ctx.fillText(txt, tx + 9, ty + 11.5);
    ctx.restore();
  }

  function drawWhaleGirl(ctx, tSec) {
    const ch = W.ch;
    const isWalking = ch.state === "walk";
    const step = isWalking ? Math.floor(ch.walkPhase) % 2 : 0;

    let row = 0, col = 0, flipX = false;
    if (ch.state === "phone_typing") { row = 1; col = 0; }
    else if (ch.state === "drink") { row = 1; col = 1; }
    else if (ch.state === "eat") { row = 1; col = 2; }
    else if (ch.state === "sit" || ch.state === "watch_tv" || ch.state === "sleep" || ch.state === "toilet" || ch.state === "bath") { row = 1; col = 3; }
    else if (isWalking) {
      if (ch.dir === "right") { row = 0; col = 2; }
      else if (ch.dir === "left") { row = 0; col = 2; flipX = true; }
      else if (ch.dir === "up") { row = 0; col = 3; }
      else { row = 0; col = step === 0 ? 1 : 0; }
    } else {
      if (ch.dir === "up") { row = 0; col = 3; }
      else if (ch.dir === "right") { row = 0; col = 2; }
      else if (ch.dir === "left") { row = 0; col = 2; flipX = true; }
      else { row = 0; col = 0; }
    }

    const drawSize = 74;
    const bob = isWalking
      ? Math.abs(Math.sin(ch.walkPhase * Math.PI * 0.5)) * -4.2
      : (ch.state === "phone_typing" ? Math.sin(tSec * 9) * -1.4 : Math.sin(tSec * 2.4) * -1.2);

    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.36)";
    ctx.beginPath();
    ctx.ellipse(ch.x, ch.y + 2, drawSize * 0.24, drawSize * 0.10, 0, 0, Math.PI * 2);
    ctx.fill();

    if (ch.state === "phone_typing") {
      drawRadialGlow(ctx, ch.x, ch.y - drawSize * 0.38, 42, "rgba(56, 189, 248, 0.38)");
    }

    if (ASSETS.sprites._ready) {
      ctx.translate(ch.x, ch.y + bob);
      if (flipX) ctx.scale(-1, 1);
      ctx.drawImage(
        ASSETS.sprites,
        col * SPRITE_CELL, row * SPRITE_CELL, SPRITE_CELL, SPRITE_CELL,
        -drawSize / 2, -drawSize + 8, drawSize, drawSize
      );
    }
    ctx.restore();

    // Tasteful Sims-style privacy cloud / bath steam overlay inside bathroom!
    if (ch.state === "toilet" || ch.state === "bath") {
      ctx.save();
      const isBath = ch.state === "bath";
      const cy = ch.y - 26;
      ctx.fillStyle = isBath ? "rgba(224, 242, 254, 0.86)" : "rgba(241, 245, 249, 0.90)";
      const puffs = [[-16, 4, 15], [0, -2, 18], [16, 4, 15], [-8, 10, 13], [10, 10, 13]];
      for (const [ox, oy, r] of puffs) {
        ctx.beginPath();
        ctx.arc(ch.x + ox + Math.sin(tSec * 2 + ox) * 1.5, cy + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = "700 11px 'Microsoft YaHei', sans-serif";
      ctx.fillStyle = isBath ? "#0369a1" : "#334155";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(isBath ? "🛁 泡澡中" : "🚪 使用中", ch.x, cy + 2);
      ctx.restore();
    }

    // Crisp floating name pill
    ctx.save();
    ctx.font = "600 11px 'Microsoft YaHei', system-ui, sans-serif";
    const nameTxt = W.brainThinking ? "🧠 小鲸鱼" : "小鲸鱼";
    const nw = ctx.measureText(nameTxt).width + 12;
    ctx.fillStyle = "rgba(8, 15, 36, 0.74)";
    ctx.beginPath();
    ctx.roundRect(ch.x - nw / 2, ch.y + 6, nw, 17, 5);
    ctx.fill();
    ctx.fillStyle = W.brainThinking ? "#fde68a" : "#bae6fd";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(nameTxt, ch.x, ch.y + 14.8);
    ctx.restore();
  }

  function drawParticles(ctx) {
    ctx.save();
    ctx.font = "700 13px 'Microsoft YaHei', system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const p of W.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.restore();
  }

  function drawSpeechBubble(ctx) {
    const text = W.ch.bubble;
    if (!text) return;
    ctx.save();
    ctx.font = "600 13px 'Microsoft YaHei', 'PingFang SC', system-ui, sans-serif";
    const metrics = ctx.measureText(text);
    const padX = 12;
    const bw = Math.min(LOGICAL_W - 24, Math.ceil(metrics.width) + padX * 2);
    const bh = 28;
    const bx = Math.max(10, Math.min(LOGICAL_W - bw - 10, W.ch.x - bw / 2));
    const by = Math.max(10, W.ch.y - 94);

    ctx.shadowColor = "rgba(2, 6, 23, 0.55)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "rgba(8, 16, 38, 0.92)";
    ctx.strokeStyle = W.ch.state === "phone_typing" ? "#38bdf8" : "rgba(125, 211, 252, 0.80)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 8);
    ctx.fill();
    ctx.stroke();

    const tailX = Math.max(bx + 12, Math.min(bx + bw - 12, W.ch.x));
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(tailX - 5, by + bh - 0.5);
    ctx.lineTo(tailX + 5, by + bh - 0.5);
    ctx.lineTo(tailX, by + bh + 6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#f0f9ff";
    ctx.textBaseline = "middle";
    ctx.fillText(text, bx + padX, by + bh / 2 + 0.5);
    ctx.restore();
  }

  function render(tSec) {
    const ctx = W.ctx;
    if (!ctx) return;
    const lt = getTimeLighting(W.timeMode);
    ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

    if (ASSETS.cabin._ready) {
      ctx.drawImage(ASSETS.cabin, 0, 0, LOGICAL_W, LOGICAL_H);
    } else {
      ctx.fillStyle = "#0b152b";
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      ctx.fillStyle = "#7dd3fc";
      ctx.font = "600 16px 'Microsoft YaHei', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("正在加载完整 16-bit 海边小屋…", LOGICAL_W / 2, LOGICAL_H / 2);
      ctx.textAlign = "start";
    }

    drawAmbientCabin(ctx, lt, tSec);
    drawHoverHighlight(ctx, tSec);
    drawWhaleGirl(ctx, tSec);
    drawParticles(ctx);
    drawSpeechBubble(ctx);
  }

  /* ---------------- Main Loop ---------------- */
  function loop(ts) {
    if (!W.canvas) return;
    const dt = W.lastTs ? Math.min(0.05, (ts - W.lastTs) / 1000) : 0.016;
    W.lastTs = ts;
    W.tick += dt;
    updateFishAndParticles(dt);
    updateCharacter(dt);
    render(W.tick);
    W.rafId = requestAnimationFrame(loop);
  }

  /* ---------------- Pointer Events ---------------- */
  function getCanvasLogicalPos(e) {
    const rect = W.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
    const y = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;
    return { x, y, nx: x / LOGICAL_W, ny: y / LOGICAL_H };
  }

  function hitTestSpot(nx, ny) {
    for (const sp of INDOOR_SPOTS) {
      if (!sp.bbox) continue;
      const [bx, by, bw, bh] = sp.bbox;
      if (nx >= bx && nx <= bx + bw && ny >= by && ny <= by + bh) return sp;
    }
    return null;
  }

  function handleCanvasMove(e) {
    if (!W.canvas) return;
    const { nx, ny } = getCanvasLogicalPos(e);
    W.hoverSpot = hitTestSpot(nx, ny);
    W.canvas.style.cursor = W.hoverSpot ? "pointer" : "default";
  }

  function handleCanvasLeave() {
    W.hoverSpot = null;
  }

  function handleCanvasClick(e) {
    if (!W.canvas || W.typing.active) return;
    const { x, y, nx, ny } = getCanvasLogicalPos(e);
    const hit = hitTestSpot(nx, ny);
    if (hit) {
      goToSpot(hit, { source: "user_click", thought: `主人点击引导我去「${hit.label}」` });
      return;
    }
    let targetRoom = null;
    for (const [rName, rect] of Object.entries(INDOOR_ROOMS)) {
      if (inRect(nx, ny, rect)) { targetRoom = rName; break; }
    }
    if (!targetRoom) return;
    const roomLabel = targetRoom === "bedroom" ? "榻榻米卧室"
      : targetRoom === "study" ? "海景书房"
      : targetRoom === "bathroom" ? "独立卫生间"
      : targetRoom === "foyer" ? "小屋玄关" : "温暖客厅";
    W.ch.path = buildIndoorRoute(W.ch.x, W.ch.y, x, y, targetRoom);
    W.ch.targetSpot = { zone: roomLabel, action: `在「${roomLabel}」溜达`, pose: "idle", dir: "down" };
    W.ch.state = "walk";
    W.controlSource = "user_click";
    W.lastBrainThought = `主人点地板让我走到${roomLabel}`;
    emitHud();
  }

  /* ---------------- Mount / Unmount ---------------- */
  function mount(canvas, opts = {}) {
    if (!canvas) return;
    unmount();
    W.canvas = canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(LOGICAL_W * dpr);
    canvas.height = Math.round(LOGICAL_H * dpr);
    W.ctx = canvas.getContext("2d");
    W.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    W.ctx.imageSmoothingEnabled = true;
    W.ctx.imageSmoothingQuality = "high";

    W.onHudUpdate = opts.onHudUpdate || null;
    if (opts.moodKey) W.ch.moodKey = opts.moodKey;
    if (opts.moodLabel) W.ch.moodLabel = opts.moodLabel;
    if (opts.moodColor) W.ch.moodColor = opts.moodColor;

    canvas.addEventListener("click", handleCanvasClick);
    canvas.addEventListener("mousemove", handleCanvasMove);
    canvas.addEventListener("mouseleave", handleCanvasLeave);

    W.lastTs = 0;
    W.rafId = requestAnimationFrame(loop);
    emitHud();

    // Sync initial state from backend & start Brain heartbeat
    pollWorldFromBackend();
    W.pollTimer = setInterval(pollWorldFromBackend, 3500);
    W.bootThinkTimer = setTimeout(() => {
      if (W.canvas && W.brainAutoOn && W.lastCmdId === 0 && !W.typing.active && W.ch.state !== "walk") {
        triggerBrainThink("auto");
      }
    }, 5000);
    W.autoThinkTimer = setInterval(() => {
      if (W.canvas && W.brainAutoOn && !W.brainThinking && !W.typing.active && W.ch.state !== "walk" && Date.now() >= W.chatHoldUntil) {
        triggerBrainThink("auto");
      }
    }, 45000);
  }

  function unmount() {
    if (W.rafId) { cancelAnimationFrame(W.rafId); W.rafId = 0; }
    if (W.pollTimer) { clearInterval(W.pollTimer); W.pollTimer = null; }
    if (W.autoThinkTimer) { clearInterval(W.autoThinkTimer); W.autoThinkTimer = null; }
    if (W.bootThinkTimer) { clearTimeout(W.bootThinkTimer); W.bootThinkTimer = null; }
    if (W.canvas) {
      W.canvas.removeEventListener("click", handleCanvasClick);
      W.canvas.removeEventListener("mousemove", handleCanvasMove);
      W.canvas.removeEventListener("mouseleave", handleCanvasLeave);
    }
    W.canvas = null;
    W.ctx = null;
    W.onHudUpdate = null;
  }

  async function setOutfit(payload = {}) {
    try {
      const res = await fetch("/api/cognita/world", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.world?.outfit) {
        W.ch.outfit = data.world.outfit;
        W.ch.bubble = payload.unlockOutfit ? "✨ 已恢复按作息自动换装~" : `✨ 换好啦：${data.world.outfit.note || "已更新当前穿搭"}`;
        W.ch.bubbleTimer = 4.2;
        emitHud();
      }
      return data?.world?.outfit || null;
    } catch { return null; }
  }

  window.CognitaWorld = {
    mount,
    unmount,
    interact: (spotId) => interactById(spotId),
    applyBrainCommand,
    triggerBrainThink,
    setBrainAuto: (v) => { W.brainAutoOn = !!v; emitHud(); },
    isBrainAuto: () => W.brainAutoOn,
    setCycleDay,
    updateIntimate,
    setOutfit,
    setTimeMode: (m) => {
      if (["auto", "day", "sunset", "night"].includes(m)) {
        W.timeMode = m;
        emitHud();
        syncWorldToBackend(true);
      }
    },
    getTimeMode: () => W.timeMode,
    setSoundEnabled: (v) => { W.soundOn = !!v; },
    isSoundEnabled: () => W.soundOn,
    getSnapshot,
    notifyIncomingMessage,
    playTypedReply,
    cancelTyping,
    setMood: ({ moodKey, moodLabel, moodColor }) => {
      if (moodKey) W.ch.moodKey = moodKey;
      if (moodLabel) W.ch.moodLabel = moodLabel;
      if (moodColor) W.ch.moodColor = moodColor;
    },
  };
})();
