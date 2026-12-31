// 12-30 MCP 桥：用户自己电脑上的 AI 工具（Codex、Claude Code、Cursor…）通过客户端的本机接口操作这个画布。
// 只在桌面版里生效（客户端 desktop/mcp-server.js 收到请求后调用 __lwMcp.call）。
// 建节点 / 改参数 / 连线 / 截帧复用 canvas-assistant.js 的 __lwAgentTools（跟老屋 Agent 一样）；
// 生成要扣费：先算好价格，在画布中间弹确认框，用户点「确认生成」才开始（用户 12-30 选的方案 A）。
(function () {
  "use strict";
  if (!window.lwDesktop) return;
  // 4.4 起的客户端才有「连接 AI 工具」窗口，画布右上角的「连接 AI」按钮跟着显示
  if (typeof window.lwDesktop.openMcpSettings === "function") document.documentElement.classList.add("lw-has-mcp");

  const tools = () => globalThis.__lwAgentTools;
  const api = () => globalThis.__lwCanvasApi;
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const friendly = (name) => (/codex/i.test(name) ? "Codex" : /claude/i.test(name) ? "Claude" : /cursor/i.test(name) ? "Cursor" : name ? String(name).slice(0, 24) : "AI 工具");

  function ready() {
    // 登录页 / 欢迎页（选工程）还盖着画布：没登录或没打开工程，不让 AI 动（12-30 测试时发现没登录也能建节点）
    if (document.querySelector(".lw-gate")) throw new Error("请先在老屋作坊里登录，并新建或打开一个工程，再试一次");
    if (!api()) throw new Error("请先在老屋作坊里打开一个工程（新建空白工程或打开已有工程）");
    if (!tools()) throw new Error("画布还没准备好，请几秒后再试");
  }
  const label = (n) => tools().nodeLabel(n);
  function nodeOf(name) {
    const n = tools().findNode(String(name || ""));
    if (!n) throw new Error(`画布上没有 ${name}。先用 get_canvas 看节点名字（如 图1、视频2）`);
    return n;
  }

  // ---------- 样式：确认框 + 「已连接」小标记 ----------
  const style = document.createElement("style");
  style.textContent = `
.lw-mcp-mask{position:fixed;inset:0;z-index:2147483100;display:flex;align-items:center;justify-content:center;background:rgba(15,17,21,.35);font:13px/1.5 var(--lw-font-ui,-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif)}
.lw-mcp-card{width:400px;max-width:calc(100vw - 32px);background:#fff;color:#16181d;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.25);padding:20px 22px 16px}
.dark .lw-mcp-card{background:#1b1f27;color:#f1f5f9}
.lw-mcp-card h3{margin:0 0 4px;font-size:16px}.lw-mcp-card .sub{margin:0 0 12px;color:#6b7280;font-size:12.5px}
.lw-mcp-card label.auto{display:flex;gap:6px;align-items:flex-start;margin:0 0 12px;font-size:12px;color:#6b7280;cursor:pointer}.lw-mcp-card label.auto input{margin:2px 0 0}
.lw-mcp-card ul{margin:0 0 12px;padding:0;list-style:none;max-height:240px;overflow:auto}
.lw-mcp-card li{display:flex;justify-content:space-between;gap:12px;padding:8px 10px;border-radius:9px;background:#f3f4f6;margin-top:6px}
.dark .lw-mcp-card li{background:#262b35}
.lw-mcp-card li small{color:#6b7280;display:block;font-size:11.5px}
.lw-mcp-card li b{white-space:nowrap}
.lw-mcp-card .total{display:flex;justify-content:space-between;font-weight:600;margin:4px 2px 14px}
.lw-mcp-card .acts{display:flex;gap:8px;justify-content:flex-end}
.lw-mcp-card button{height:34px;padding:0 16px;border-radius:9px;border:1px solid #d1d5db;background:transparent;color:inherit;font:inherit;cursor:pointer}
.lw-mcp-card button.go{border:0;background:#16181d;color:#fff;font-weight:600}
.dark .lw-mcp-card button.go{background:#f1f5f9;color:#16181d}
.lw-mcp-pill{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147482400;display:flex;align-items:center;gap:7px;padding:6px 12px;border-radius:999px;background:#16181d;color:#fff;font:12px/1.4 var(--lw-font-ui,-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif);box-shadow:0 8px 24px rgba(0,0,0,.2);pointer-events:none}
.lw-mcp-pill i{width:7px;height:7px;border-radius:50%;background:#34d399}
.lw-mcp-undo{position:fixed;left:50%;bottom:62px;transform:translateX(-50%);z-index:2147482401;display:flex;align-items:center;gap:10px;padding:6px 6px 6px 14px;border-radius:999px;background:#16181d;color:#fff;font:12px/1.4 var(--lw-font-ui,-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif);box-shadow:0 8px 24px rgba(0,0,0,.2)}
.lw-mcp-undo button{height:24px;padding:0 10px;border-radius:999px;border:0;background:#fff;color:#16181d;font-size:12px;font-weight:600;font-family:inherit;cursor:pointer}
.lw-mcp-on{display:inline-block;width:7px;height:7px;border-radius:50%;background:#22c55e;margin-right:2px;flex:none}`;
  document.head.appendChild(style);

  // 有 AI 工具在操作时，画布底部显示「Codex 正在操作画布」，1 分钟没动静就消失
  let pill = null, pillTimer = null;
  function touch(client) {
    if (!document.body) return;
    if (!pill) { pill = document.createElement("div"); pill.className = "lw-mcp-pill"; document.body.appendChild(pill); }
    pill.innerHTML = `<i></i>${esc(friendly(client))} 正在操作画布`;
    clearTimeout(pillTimer);
    pillTimer = setTimeout(() => { pill?.remove(); pill = null; }, 60000);
  }

  // ---------- 画布右上角「连接 AI」：连上了就显示「已连接 Claude Code」（客户端 4.4.1 起会推连接状态） ----------
  let connectedNames = [];
  function paintButton() {
    const names = connectedNames;
    const label = !names.length ? "连接 AI" : names.length === 1 ? `已连接 ${names[0]}` : `已连接 ${names.length} 个`;
    document.querySelectorAll('button[data-l2="mcp"]').forEach((btn) => {
      if (btn.dataset.lwMcpLabel === label) return;
      btn.dataset.lwMcpLabel = label;
      const icon = btn.querySelector("svg");
      btn.textContent = "";
      if (icon) btn.appendChild(icon);
      if (names.length) { const dot = document.createElement("i"); dot.className = "lw-mcp-on"; btn.appendChild(dot); }
      btn.appendChild(document.createTextNode(label));
      btn.title = names.length ? `已连接：${names.join("、")}（点开可以管理）` : "让 Codex、Claude Code 等 AI 工具操作这个画布";
    });
  }
  function onState(state) {
    connectedNames = state && state.enabled && state.running ? (state.clients || []).map((c) => String(c.name || "AI 工具").slice(0, 24)) : [];
    paintButton();
  }
  if (typeof window.lwDesktop.onMcpState === "function") {
    window.lwDesktop.onMcpState(onState);
    window.lwDesktop.mcpState().then(onState).catch(() => {});
    // 换工程 / 切布局时按钮会重画，隔一会儿补一次
    setInterval(paintButton, 2000);
  }

  // ---------- 生成前确认 ----------
  // 12-31 用户：AI 生成不要每次都让我点确认。勾了「以后直接生成」（或 Agent 里开「自动执行」，两边共用）就直接开始，
  // 画布底部提示生成了几个、预计花多少，提示里能「改回每次确认」。
  const AUTO_KEY = "lw-ai-auto-generate";
  const isAuto = () => { try { return localStorage.getItem(AUTO_KEY) === "1"; } catch (_) { return false; } };
  const setAuto = (on) => { try { on ? localStorage.setItem(AUTO_KEY, "1") : localStorage.removeItem(AUTO_KEY); } catch (_) {} window.dispatchEvent(new CustomEvent("lw-ai-auto-generate", { detail: !!on })); };
  const totalOf = (cards) => {
    const nums = cards.map((c) => Number(String(c.price || "").replace(/[^\d.]/g, "")) || 0);
    const symbol = (cards.map((c) => /[¥฿$]/.exec(c.price || "")?.[0]).find(Boolean)) || "¥";
    return cards.every((c) => /\d/.test(c.price || "")) ? `${cards.some((c) => /约/.test(c.price || "")) ? "约 " : ""}${symbol}${nums.reduce((a, b) => a + b, 0).toFixed(2)}` : "";
  };
  let autoBar = null, autoTimer = 0;
  function showAutoBar(client, cards) {
    if (!document.body) return;
    autoBar?.remove(); clearTimeout(autoTimer);
    autoBar = document.createElement("div");
    autoBar.className = "lw-mcp-undo lw-mcp-auto";
    const total = totalOf(cards);
    autoBar.innerHTML = `<span>${esc(friendly(client))} 直接开始生成 ${cards.length} 个${total ? `，预计 ${esc(total)}` : ""}</span><button type="button">改回每次确认</button>`;
    autoBar.querySelector("button").addEventListener("click", () => { setAuto(false); autoBar.querySelector("span").textContent = "已改回：以后 AI 生成前都会先问你"; autoBar.querySelector("button").remove(); clearTimeout(autoTimer); autoTimer = setTimeout(() => { autoBar?.remove(); autoBar = null; }, 3000); });
    document.body.appendChild(autoBar);
    autoTimer = setTimeout(() => { autoBar?.remove(); autoBar = null; }, 12000);
  }
  // 会扣费的画布操作（局部修改、多角度、重新生成）也用这个确认框 / 底部提示（canvas-assistant.js 的 spendGate 调用）
  globalThis.__lwMcpConfirm = (client, cards) => confirmGenerate(client, cards);
  globalThis.__lwMcpAutoBar = (client, cards) => showAutoBar(client, cards);
  function confirmGenerate(client, cards) {
    return new Promise((resolve) => {
      const mask = document.createElement("div");
      mask.className = "lw-mcp-mask";
      const nums = cards.map((c) => Number(String(c.price || "").replace(/[^\d.]/g, "")) || 0);
      const symbol = (cards.map((c) => /[¥฿$]/.exec(c.price || "")?.[0]).find(Boolean)) || "¥";
      const approx = cards.some((c) => /约/.test(c.price || ""));
      const known = cards.every((c) => /\d/.test(c.price || ""));
      const total = nums.reduce((a, b) => a + b, 0);
      mask.innerHTML = `<div class="lw-mcp-card" role="dialog" aria-label="确认生成">
        <h3>${esc(friendly(client))} 请求生成 ${cards.length} 个</h3>
        <p class="sub">确认后才会开始并扣费；失败会自动退回。</p>
        <ul>${cards.map((c) => `<li><span>${esc(c.label)}<small>${esc(c.summary || "")}</small></span><b>${esc(c.price || "价格见画布")}</b></li>`).join("")}</ul>
        <div class="total"><span>合计</span><span>${known ? `${approx ? "约 " : ""}${symbol}${total.toFixed(2)}` : "以画布上显示的为准"}</span></div>
        <label class="auto"><input type="checkbox" class="always">以后直接生成，不用再问我（会在画布底部提示花了多少，可随时改回）</label>
        <div class="acts"><button type="button" class="no">取消</button><button type="button" class="go">确认生成</button></div>
      </div>`;
      let done = false;
      const finish = (ok) => { if (done) return; done = true; if (ok && mask.querySelector(".always")?.checked) setAuto(true); clearTimeout(timer); document.removeEventListener("keydown", onKey, true); mask.remove(); resolve(ok); };
      const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); finish(false); } };
      const timer = setTimeout(() => finish(false), 5 * 60 * 1000); // 5 分钟没人点就当取消
      mask.querySelector(".no").addEventListener("click", () => finish(false));
      mask.querySelector(".go").addEventListener("click", () => finish(true));
      document.addEventListener("keydown", onKey, true);
      document.body.appendChild(mask);
      mask.querySelector(".go").focus();
    });
  }

  // ---------- 图片 ----------
  async function imageToJpeg(src, maxEdge) {
    const blob = await (await fetch(src)).blob();
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const out = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    const data = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1] || ""); fr.readAsDataURL(out); });
    return { data, width: w, height: h };
  }

  // ---------- 工具 ----------
  const TOOL_LIST = () => {
    const defs = Object.fromEntries((tools()?.toolDefs() || []).map((d) => [d.name, d]));
    const reuse = (name, fallback) => ({ name, description: defs[name]?.description || fallback, inputSchema: defs[name]?.parameters || { type: "object", properties: {} } });
    return [
      { name: "get_canvas", description: "看当前打开的画布：每个节点的名字（图1、视频2、文本1…）、类型、提示词、状态、连线，用户选中了哪些，以及每类节点能用的模型。做任何操作前先调用它。", inputSchema: { type: "object", properties: {} } },
      { name: "get_image", description: "看某个图片节点的图（缩小后的 JPEG），用来检查参考图或生成结果。", inputSchema: { type: "object", properties: { node: { type: "string", description: "节点名字，如 图3" }, max_edge: { type: "integer", description: "最长边像素，默认 1024，最大 2048" } }, required: ["node"] } },
      { name: "add_image", description: "把一张图片放进画布，新建成图片输入节点（可以当参考图）。给本机文件路径 path，或者 base64 数据 data_base64。返回新节点名字。不扣费。", inputSchema: { type: "object", properties: { path: { type: "string", description: "本机图片文件的完整路径" }, data_base64: { type: "string", description: "图片的 base64（不带 data: 前缀）" }, mime_type: { type: "string", description: "如 image/png、image/jpeg" }, name: { type: "string", description: "文件名" } } } },
      reuse("create_node", "新建生成节点"),
      reuse("update_node", "修改生成节点"),
      reuse("connect", "连线"),
      reuse("capture_frame", "截视频帧"),
      reuse("create_layout", "新建排版节点"),
      reuse("update_layout", "修改排版节点"),
      reuse("export_layout", "导出排版"),
      // 12-31 画布上的所有操作（定义在 canvas-assistant.js，跟老屋 Agent 共用）
      reuse("delete_nodes", "delete_nodes"),
      reuse("disconnect", "disconnect"),
      reuse("duplicate_node", "duplicate_node"),
      reuse("set_text", "set_text"),
      reuse("resize_node", "resize_node"),
      reuse("crop_image", "crop_image"),
      reuse("split_image", "split_image"),
      reuse("upscale_image", "upscale_image"),
      reuse("mask_edit", "mask_edit"),
      reuse("multi_angle", "multi_angle"),
      reuse("reverse_prompt", "reverse_prompt"),
      reuse("retry", "retry"),
      reuse("continue_video", "continue_video"),
      reuse("save_asset", "save_asset"),
      reuse("download", "download"),
      reuse("canvas_undo", "canvas_undo"),
      reuse("view", "view"),
      { name: "get_layout", description: "看画布布局：每个节点的位置和大小（画布坐标，x 向右、y 向下，单位是画布像素）、连线，以及所有节点占的范围。整理、挪动节点前先调用它。", inputSchema: { type: "object", properties: { nodes: { type: "array", items: { type: "string" }, description: "只看这些节点；不填就是全部" } } } },
      { name: "move_nodes", description: "挪动节点（不扣费，可以用 undo_layout 撤销）。每项给节点名字和新位置 x、y（节点左上角的画布坐标），或者给 dx、dy 表示相对挪多少。", inputSchema: { type: "object", properties: { moves: { type: "array", items: { type: "object", properties: { node: { type: "string" }, x: { type: "number" }, y: { type: "number" }, dx: { type: "number" }, dy: { type: "number" } }, required: ["node"] } } }, required: ["moves"] } },
      { name: "arrange", description: "自动整理节点（不扣费，可以用 undo_layout 撤销）。mode：flow 按连线从左到右排（参考图 → 生成 → 结果，一列一层，没连线的排在下面），grid 按现在的先后顺序排成网格，row 排成一行，column 排成一列。nodes 不填就整理全部（用户选中了节点时只整理选中的）。从这些节点现在的左上角开始排。", inputSchema: { type: "object", properties: { mode: { type: "string", enum: ["flow", "grid", "row", "column"], description: "默认 flow" }, nodes: { type: "array", items: { type: "string" } }, gap: { type: "number", description: "节点之间的空隙，默认 80" }, columns: { type: "integer", description: "grid 每行几个，默认按数量自动定" } } } },
      { name: "undo_layout", description: "撤销最近一次 move_nodes / arrange，节点回到原来的位置。", inputSchema: { type: "object", properties: {} } },
      { name: "generate", description: "对已经建好、填好提示词的生成节点发起生成（会扣费）。会在画布上弹确认框，列出每个节点和预计扣费，用户点「确认生成」后才开始；用户取消就不生成。用户设置了「直接生成」时不弹框、直接开始。返回哪些开始了。之后用 wait_result 等结果。", inputSchema: { type: "object", properties: { nodes: { type: "array", items: { type: "string" }, description: "要生成的节点名字，如 [\"图5\",\"图6\"]" } }, required: ["nodes"] } },
      { name: "wait_result", description: "等一个节点生成完（默认最多 300 秒），返回成功还是失败及原因。成功后可以用 get_image 看图。", inputSchema: { type: "object", properties: { node: { type: "string" }, timeout_seconds: { type: "integer", description: "最多等多少秒，默认 300，最大 900" } }, required: ["node"] } },
    ];
  };

  // ---------- 布局：看位置、挪动、自动整理、撤销（12-30 用户要 AI 能整理画布） ----------
  const layoutHistory = []; // 每次挪动前的位置 [{ id, x, y }]，最多记 10 次
  let undoBar = null, undoTimer = null;
  function pickNodes(names) {
    const all = api().nodes();
    if (Array.isArray(names) && names.length) return names.map((n) => nodeOf(n));
    const sel = (globalThis.__lwCanvasSelection || []).map((id) => all.find((n) => n.id === id)).filter(Boolean);
    return sel.length > 1 ? sel : all;
  }
  const box = (n) => ({ x: Math.round(n.position.x), y: Math.round(n.position.y), w: Math.round(n.width || 400), h: Math.round(n.height || 400) });
  function applyMoves(client, moves, what) {
    const all = api().nodes();
    const prev = [];
    for (const m of moves) {
      const n = all.find((x) => x.id === m.id);
      if (!n) continue;
      prev.push({ id: n.id, x: n.position.x, y: n.position.y });
      api().move(n.id, Math.round(m.x), Math.round(m.y));
    }
    if (!prev.length) return 0;
    layoutHistory.push(prev);
    if (layoutHistory.length > 10) layoutHistory.shift();
    showUndo(`${friendly(client)} ${what} ${prev.length} 个节点`);
    return prev.length;
  }
  function undoLayout() {
    const prev = layoutHistory.pop();
    if (!prev) return 0;
    const all = api().nodes();
    prev.forEach((p) => all.some((n) => n.id === p.id) && api().move(p.id, p.x, p.y));
    hideUndo();
    return prev.length;
  }
  // 画布底部提示「Codex 整理了 12 个节点 [撤销]」，15 秒后消失
  function showUndo(msg) {
    if (!document.body) return;
    hideUndo();
    undoBar = document.createElement("div");
    undoBar.className = "lw-mcp-undo";
    undoBar.innerHTML = `<span>${esc(msg)}</span><button type="button">撤销</button>`;
    undoBar.querySelector("button").addEventListener("click", () => undoLayout());
    document.body.appendChild(undoBar);
    undoTimer = setTimeout(hideUndo, 15000);
  }
  function hideUndo() { clearTimeout(undoTimer); undoBar?.remove(); undoBar = null; }
  // 整理完跟没参与整理的节点有没有压在一起，告诉 AI
  function overlapsWith(ids) {
    const all = api().nodes(), inside = all.filter((n) => ids.has(n.id)), outside = all.filter((n) => !ids.has(n.id));
    const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    return outside.filter((o) => inside.some((i) => hit(box(i), box(o)))).map(label);
  }
  function arrangePlan(nodes, mode, gap, columns) {
    const start = { x: Math.min(...nodes.map((n) => n.position.x)), y: Math.min(...nodes.map((n) => n.position.y)) };
    const order = [...nodes].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
    const grid = (list, cols, x0, y0) => {
      const out = [], colW = [], rowH = [];
      list.forEach((n, i) => { const c = i % cols, r = Math.floor(i / cols); colW[c] = Math.max(colW[c] || 0, box(n).w); rowH[r] = Math.max(rowH[r] || 0, box(n).h); });
      list.forEach((n, i) => {
        const c = i % cols, r = Math.floor(i / cols);
        out.push({ id: n.id, x: x0 + colW.slice(0, c).reduce((s, w) => s + w + gap, 0), y: y0 + rowH.slice(0, r).reduce((s, h) => s + h + gap, 0) });
      });
      return { out, height: rowH.reduce((s, h) => s + h + gap, 0) };
    };
    if (mode === "row") return grid(order, order.length, start.x, start.y).out;
    if (mode === "column") return grid(order, 1, start.x, start.y).out;
    if (mode === "grid") return grid(order, Math.max(1, Number(columns) || Math.ceil(Math.sqrt(order.length))), start.x, start.y).out;
    // flow：按连线分层，没有上游的在第 0 列，每个节点在它所有上游的右边一列
    const ids = new Set(nodes.map((n) => n.id));
    const edges = (api().connections() || []).filter((c) => ids.has(c.fromNodeId) && ids.has(c.toNodeId) && c.fromNodeId !== c.toNodeId);
    const linked = new Set(edges.flatMap((c) => [c.fromNodeId, c.toNodeId]));
    const level = new Map(order.filter((n) => linked.has(n.id)).map((n) => [n.id, 0]));
    for (let pass = 0; pass < nodes.length; pass += 1) {
      let changed = false;
      for (const c of edges) if (level.get(c.toNodeId) < level.get(c.fromNodeId) + 1 && level.get(c.fromNodeId) + 1 < nodes.length) { level.set(c.toNodeId, level.get(c.fromNodeId) + 1); changed = true; }
      if (!changed) break;
    }
    const cols = [];
    order.filter((n) => linked.has(n.id)).forEach((n) => { (cols[level.get(n.id)] ||= []).push(n); });
    const out = [];
    let x = start.x, bottom = start.y;
    for (const col of cols.filter(Boolean)) {
      let y = start.y;
      for (const n of col) { out.push({ id: n.id, x, y }); y += box(n).h + gap; }
      bottom = Math.max(bottom, y);
      x += Math.max(...col.map((n) => box(n).w)) + gap * 2;
    }
    const loose = order.filter((n) => !linked.has(n.id));
    if (loose.length) out.push(...grid(loose, Math.max(1, Number(columns) || Math.ceil(Math.sqrt(loose.length))), start.x, out.length ? bottom + gap : start.y).out);
    return out;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const text = (t) => ({ content: [{ type: "text", text: String(t) }] });

  async function call(name, args, client) {
    args = args || {};
    touch(client);
    ready();
    if (name === "get_canvas") {
      const sel = (globalThis.__lwCanvasSelection || []).map((id) => api().nodes().find((n) => n.id === id)).filter(Boolean).map(label);
      return text(`工程：${api().folder?.() || "（未命名）"}\n用户当前选中：${sel.length ? sel.join("、") : "没有"}\n\n${tools().summary()}`);
    }
    if (name === "get_image") {
      const n = nodeOf(args.node);
      if (n.type !== "image") throw new Error(`${args.node} 不是图片节点`);
      if (!n.metadata?.content) throw new Error(`${args.node} 还没有图片${n.metadata?.status === "loading" ? "（正在生成，可以先 wait_result）" : ""}`);
      const img = await imageToJpeg(n.metadata.content, Math.min(2048, Math.max(256, Number(args.max_edge) || 1024)));
      return { content: [{ type: "text", text: `${args.node}（原图 ${n.metadata.naturalWidth || "?"}×${n.metadata.naturalHeight || "?"}，这里缩成 ${img.width}×${img.height}）` }, { type: "image", data: img.data, mimeType: "image/jpeg" }] };
    }
    if (name === "add_image") {
      if (!args.data_base64) throw new Error("没有图片数据：给 path（本机路径）或 data_base64");
      const bytes = Uint8Array.from(atob(args.data_base64), (c) => c.charCodeAt(0));
      if (bytes.length > 40 * 1024 * 1024) throw new Error("图片超过 40 MB");
      const blob = new Blob([bytes], { type: args.mime_type || "image/png" });
      if (!api().addImage) throw new Error("请刷新老屋作坊页面后再试");
      const node = await api().addImage(blob, args.name || undefined);
      await sleep(120);
      api().select([node.id]); api().focus(node.id);
      return text(`已放进画布：${label(node)}`);
    }
    if (["create_node", "update_node", "connect", "capture_frame", "create_layout", "update_layout", "export_layout", "delete_nodes", "disconnect", "duplicate_node", "set_text", "resize_node", "crop_image", "split_image", "upscale_image", "mask_edit", "multi_angle", "reverse_prompt", "retry", "continue_video", "save_asset", "download", "canvas_undo", "view"].includes(name)) {
      const r = await tools().run(name, args, { client, mcp: true });
      return text(r?.message || "已完成");
    }
    if (name === "generate") {
      const list = (Array.isArray(args.nodes) ? args.nodes : [args.nodes]).filter(Boolean).map(String);
      if (!list.length) throw new Error("没有要生成的节点");
      const cards = [], problems = [];
      for (const l of list) {
        try {
          const r = await tools().prepareGenerate(l);
          if (r?.card) cards.push(r.card);
        } catch (e) { problems.push(`${l}：${e.message}`); }
      }
      if (!cards.length) throw new Error(problems.join("；") || "没有能生成的节点");
      const auto = isAuto();
      const ok = auto || await confirmGenerate(client, cards);
      if (auto) showAutoBar(client, cards);
      if (!ok) return text(`用户取消了，没有生成（也没有扣费）。${problems.length ? "另外：" + problems.join("；") : ""}`);
      cards.forEach((c) => tools().startGenerate(c));
      return text(`${auto ? "用户设置了直接生成（不用确认），已" : "用户已确认，"}开始生成：${cards.map((c) => c.label).join("、")}。用 wait_result 等结果。${problems.length ? "没能生成的：" + problems.join("；") : ""}`);
    }
    if (name === "get_layout") {
      const nodes = pickNodes(args.nodes).slice(0, 400);
      if (!nodes.length) return text("画布是空的。");
      const ids = new Set(nodes.map((n) => n.id));
      const bs = nodes.map(box);
      const minX = Math.min(...bs.map((b) => b.x)), minY = Math.min(...bs.map((b) => b.y)), maxX = Math.max(...bs.map((b) => b.x + b.w)), maxY = Math.max(...bs.map((b) => b.y + b.h));
      const lines = [...nodes].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x).map((n) => { const b = box(n); return `${label(n)}  x=${b.x} y=${b.y} 宽${b.w} 高${b.h}`; });
      const links = (api().connections() || []).filter((c) => ids.has(c.fromNodeId) || ids.has(c.toNodeId)).map((c) => {
        const all = api().nodes(), a = all.find((n) => n.id === c.fromNodeId), b = all.find((n) => n.id === c.toNodeId);
        return a && b ? `${label(a)} → ${label(b)}` : "";
      }).filter(Boolean);
      return text(`共 ${nodes.length} 个节点，占的范围：x ${minX}~${maxX}，y ${minY}~${maxY}\n\n${lines.join("\n")}\n\n连线：${links.length ? links.join("、") : "没有"}`);
    }
    if (name === "move_nodes") {
      const list = Array.isArray(args.moves) ? args.moves : [];
      if (!list.length) throw new Error("没有要挪的节点");
      const moves = list.map((m) => {
        const n = nodeOf(m.node);
        const x = Number.isFinite(Number(m.x)) ? Number(m.x) : n.position.x + (Number(m.dx) || 0);
        const y = Number.isFinite(Number(m.y)) ? Number(m.y) : n.position.y + (Number(m.dy) || 0);
        return { id: n.id, x, y };
      });
      const count = applyMoves(client, moves, "挪动了");
      const clash = overlapsWith(new Set(moves.map((m) => m.id)));
      return text(`已挪动 ${count} 个节点。${clash.length ? `注意：跟 ${clash.join("、")} 压在一起了。` : ""}不满意可以 undo_layout。`);
    }
    if (name === "arrange") {
      const nodes = pickNodes(args.nodes);
      if (nodes.length < 2) throw new Error("至少要两个节点才需要整理");
      const mode = ["flow", "grid", "row", "column"].includes(args.mode) ? args.mode : "flow";
      const gap = Math.min(600, Math.max(0, Number.isFinite(Number(args.gap)) ? Number(args.gap) : 80));
      const plan = arrangePlan(nodes, mode, gap, args.columns);
      const count = applyMoves(client, plan, "整理了");
      const clash = overlapsWith(new Set(plan.map((m) => m.id)));
      return text(`已按 ${({ flow: "连线从左到右", grid: "网格", row: "一行", column: "一列" })[mode]} 整理 ${count} 个节点。${clash.length ? `注意：整理后跟没参与整理的 ${clash.join("、")} 压在一起了，可以用 move_nodes 挪开。` : ""}用 get_layout 看结果，不满意可以 undo_layout。`);
    }
    if (name === "undo_layout") {
      const count = undoLayout();
      return text(count ? `已撤销，${count} 个节点回到原来的位置。` : "没有可以撤销的挪动。");
    }
    if (name === "wait_result") {
      const n0 = nodeOf(args.node);
      const until = Date.now() + Math.min(900, Math.max(5, Number(args.timeout_seconds) || 300)) * 1000;
      await sleep(1500);
      for (;;) {
        const n = api().nodes().find((x) => x.id === n0.id);
        if (!n) throw new Error(`${args.node} 被删除了`);
        if (!api().running(n.id) && n.metadata?.status !== "loading") {
          if (n.metadata?.status === "error") return text(`${args.node} 生成失败：${tools().publicError(n.metadata?.errorDetails?.message || n.metadata?.errorDetails || "生成失败")}（费用会自动退回）`);
          return text(`${args.node} 已经生成好了${n.type === "image" ? "，可以用 get_image 看图" : ""}。`);
        }
        if (Date.now() > until) return text(`${args.node} 还在生成中，稍后再用 wait_result 查。`);
        await sleep(2000);
      }
    }
    throw new Error(`没有 ${name} 这个工具`);
  }

  globalThis.__lwMcp = {
    listTools: () => TOOL_LIST(),
    async call(name, args, client) {
      try { return await call(name, args, client); }
      catch (e) { return { content: [{ type: "text", text: e?.message || String(e) }], isError: true }; }
    },
  };
})();
