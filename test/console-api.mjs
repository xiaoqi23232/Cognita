/** 验证控制台的后端接口：/api/test、/api/usage、/api/config */
const BASE = process.argv[2] || "http://127.0.0.1:8787";

let pass = 0;
let fail = 0;
const check = (name, cond, extra = "") => {
  console.log(`  ${cond ? "\u2713" : "\u2717"} ${name}${cond ? "" : "  " + extra}`);
  cond ? pass++ : fail++;
};

async function main() {
  console.log("\n=== 1. /api/test 中文往返 ===");
  const body = {
    model: "deepseek-v4.1-flash-nothink",
    messages: [
      { role: "system", content: "你是一个简洁的中文助手，回答不超过 10 个字。" },
      { role: "user", content: "用四个字回答：今天天气如何？" },
    ],
    max_tokens: 200,
  };
  {
    const r = await fetch(`${BASE}/api/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    check("请求成功", j.ok === true, JSON.stringify(j).slice(0, 220));
    check("返回了正文", typeof j.content === "string" && j.content.length > 0, JSON.stringify(j.content));
    check("中文没有乱码", !/[\uFFFD]/.test(j.content || ""), JSON.stringify(j.content));
    check("带 usage", Boolean(j.usage?.total_tokens), JSON.stringify(j.usage));
    check("算出了花费", typeof j.cost === "number", String(j.cost));
    console.log(`     回复: ${JSON.stringify(j.content)}  用时 ${j.ms}ms  花费 $${j.cost}`);
  }

  console.log("\n=== 2. /api/usage 统计 ===");
  {
    const u = await (await fetch(`${BASE}/api/usage`)).json();
    check("有 5h / week / month 三个窗口", Boolean(u.windows["5h"] && u.windows.week && u.windows.month));
    const m = u.windows.month;
    check("本月有记录", m.requests > 0, JSON.stringify(m).slice(0, 150));
    check("按模型拆分", m.models.length > 0, JSON.stringify(m.models));
    const mm = m.models[0];
    check("模型条目带额度与百分比", mm && typeof mm.limit === "number" && typeof mm.percent === "number", JSON.stringify(mm));
    console.log("     " + m.models.map((x) => `${x.model}: ${x.requests}次 $${x.cost} / 额度 $${x.limit} (${x.percent.toFixed(1)}%)`).join("\n     "));
  }

  console.log("\n=== 3. /api/config 读写 ===");
  {
    const c = await (await fetch(`${BASE}/api/config`)).json();
    check("能读到配置", Boolean(c.upstream && c.auth), JSON.stringify(c).slice(0, 150));
    check("包含 thinking / nothinkVariants / plan", c.thinking !== undefined && Array.isArray(c.nothinkVariants) && Boolean(c.plan));

    const before = c.thinking;
    const save = await (
      await fetch(`${BASE}/api/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thinking: before === "off" ? "auto" : "off" }),
      })
    ).json();
    check("保存成功", save.ok === true, JSON.stringify(save).slice(0, 150));

    const after = await (await fetch(`${BASE}/api/config`)).json();
    check("改动已生效", after.thinking !== before, `${before} -> ${after.thinking}`);

    // 改回去
    await fetch(`${BASE}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ thinking: before }),
    });
    const restored = await (await fetch(`${BASE}/api/config`)).json();
    check("已还原", restored.thinking === before, expected(before));
    function expected(v) {
      return `期望 ${v}，实际 ${restored.thinking}`;
    }
  }

  console.log("\n=== 4. 别名写入后能否路由 ===");
  {
    await fetch(`${BASE}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aliases: { ...(await (await fetch(`${BASE}/api/config`)).json()).aliases, "self-test-alias": "glm-5.3-flash" } }),
    });
    const r = await fetch(`${BASE}/api/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "self-test-alias-nothink", messages: [{ role: "user", content: "回复：好" }], max_tokens: 100 }),
    });
    const j = await r.json();
    check("别名 + nothink 后缀可用", j.ok === true, JSON.stringify(j).slice(0, 250));
    console.log(`     回复: ${JSON.stringify(j.content)}`);
  }

  console.log("\n=== 5. 页面与静态资源 ===");
  {
    for (const [path, needle] of [
      ["/", "OpenCode Go"],
      ["/static/app.css", "--acc"],
      ["/static/app.js", "viewOverview"],
      ["/favicon.svg", "svg"],
    ]) {
      const r = await fetch(BASE + path);
      const t = await r.text();
      check(`${path} 可访问且内容正确`, r.ok && t.includes(needle), `${r.status}`);
    }
  }

  console.log(`\n结果：${pass} 通过，${fail} 失败\n`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error("异常:", e);
  process.exit(1);
});
