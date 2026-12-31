// 排版节点（12-30）：画布上的「排版」节点。它是一个带 metadata.lwLayout 的图片节点（标题「排版」），
// 连进来的图片按顺序（或面板里手动指定）填进模板的槽位，节点里显示实时预览，点「导出成图片」
// 按 1600×1600 渲染成 JPG / PNG，放到右边成为一个新的图片节点（每次导出都新建，旧的保留）。
// 不扣费、不调用模型。画布里的接入点（菜单项、节点内的预览 canvas、隐藏生成栏）在 index 打包文件里，
// 搜 lwLayout；老屋 Agent 和连上的 AI 工具用 window.__lwCompose（create / update / exportNode）。
import { COMPOSE_SIZE, DEFAULT_THEME, activeSlots, assignSlots, productBox, renderLayout, topColor } from "./compose-render.js?v=20261231-compose-02";
import { COMPOSE_TEMPLATES, newLayout, templateById } from "./compose-templates.js?v=20261231-compose-02";

(() => {
  if (window.__lwCompose) return;
  const api = () => globalThis.__lwCanvasApi;
  const PREVIEW = 800;
  const NODE_SIZE = 480;

  // ---------- 字体：Montserrat（OFL，可商用），网页和客户端显示一致 ----------
  const fontCss = [500, 600, 700].map((w) => `@font-face{font-family:"LW Montserrat";font-style:normal;font-weight:${w};font-display:swap;src:url("./fonts/montserrat-${w}.woff2") format("woff2")}`).join("");
  let fontsReady = null;
  const ensureFonts = () => fontsReady || (fontsReady = Promise.all([500, 600, 700].map((w) => document.fonts?.load(`${w} 40px "LW Montserrat"`, "Ag×·\"")))
    .catch(() => {}));

  // ---------- 读图：都先拿成 blob 再解码，canvas 不会被污染，导出不会失败 ----------
  const proxyFor = (url) => {
    try {
      const u = new URL(url);
      if (/(^|\.)getapib\.org$|(^|\.)upload\.apimart\.ai$/.test(u.hostname)) return `/api/apimart-image?url=${encodeURIComponent(url)}`;
      if (/(^|\.)ai-tudou\.net$|^pub-[0-9a-f]{32}\.r2\.dev$/.test(u.hostname)) return `/api/tudou-image?url=${encodeURIComponent(url)}`;
    } catch (_) {}
    return "";
  };
  async function fetchBlob(url) {
    const local = /^(blob:|data:)/.test(url) || (() => { try { return new URL(url, location.href).origin === location.origin; } catch (_) { return false; } })();
    if (local) return (await fetch(url)).blob();
    try {
      const r = await fetch(url, { mode: "cors", credentials: "omit" });
      if (r.ok) return await r.blob();
    } catch (_) {}
    const proxy = proxyFor(url);
    if (!proxy) throw new Error("这张图读不到（图片网站不让读），把它下载下来再拖进画布就行");
    const r = await fetch(proxy);
    if (!r.ok) throw new Error("图片加载失败，稍后再试");
    return r.blob();
  }

  // content 地址 → { source, width, height, box（产品边框）, topColor }
  const images = new Map();
  function loadImage(url) {
    if (images.has(url)) return images.get(url);
    const job = (async () => {
      const blob = await fetchBlob(url);
      const source = await createImageBitmap(blob);
      const width = source.width, height = source.height;
      // 在缩小图上测边框，再换算回原图（多留 1 个缩小像素，免得切到产品边）
      const k = Math.min(1, 480 / Math.max(width, height));
      const w = Math.max(1, Math.round(width * k)), h = Math.max(1, Math.round(height * k));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(source, 0, 0, w, h);
      const data = g.getImageData(0, 0, w, h).data;
      const b = productBox(data, w, h);
      const box = b && { x0: Math.max(0, Math.floor((b.x0 - 1) / k)), y0: Math.max(0, Math.floor((b.y0 - 1) / k)), x1: Math.min(width, Math.ceil((b.x1 + 1) / k)), y1: Math.min(height, Math.ceil((b.y1 + 1) / k)), transparent: b.transparent };
      return { source, width, height, box, topColor: topColor(data, w, h) };
    })();
    images.set(url, job);
    job.catch(() => images.delete(url));
    return job;
  }

  // ---------- 节点 ----------
  const nodes = () => api()?.nodes?.() || [];
  const nodeById = (id) => nodes().find((n) => n.id === id);
  const isLayout = (n) => !!n?.metadata?.lwLayout;
  const layoutOf = (n) => ({ ...newLayout(n.metadata.lwLayout.template), ...n.metadata.lwLayout });
  const labelOf = (n) => {
    if (!n) return "";
    const list = nodes().filter((x) => x.type === n.type);
    return `${{ image: "图", video: "视频", text: "文字", audio: "音频" }[n.type] || ""}${list.findIndex((x) => x.id === n.id) + 1}`;
  };
  // 连进来的图片（按连线先后），只要有图的
  function upstream(id) {
    const all = nodes();
    return (api()?.connections?.() || []).filter((c) => c.toNodeId === id).map((c) => all.find((n) => n.id === c.fromNodeId))
      .filter((n) => n && n.type === "image" && n.metadata?.content && !isLayout(n)).map((n) => n.id)
      .filter((v, i, a) => a.indexOf(v) === i);
  }
  function slotsOf(n) {
    const layout = layoutOf(n);
    const tpl = templateById(layout.template);
    const slots = activeSlots(tpl, layout);
    return { layout, tpl, slots, map: assignSlots(slots, layout.slots, upstream(n.id)) };
  }
  const stampOf = (map) => Object.entries(map).map(([k, id]) => `${k}=${nodeById(id)?.metadata?.content || ""}`).sort().join("|");

  async function render(n, size) {
    const { layout, tpl, map } = slotsOf(n);
    await ensureFonts();
    const imgs = {};
    const errors = [];
    await Promise.all(Object.entries(map).map(async ([key, id]) => {
      try { imgs[key] = await loadImage(nodeById(id).metadata.content); } catch (e) { errors.push(e.message); }
    }));
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    renderLayout(canvas.getContext("2d"), layout, imgs, tpl, size);
    return { canvas, errors, map, layout, tpl };
  }

  // ---------- 预览：画进节点里的 <canvas data-lw-compose-preview> ----------
  const previews = new Map(); // id → { sig, canvas, errors }
  const rendering = new Map();
  const sigOf = (n) => JSON.stringify([n.metadata.lwLayout, slotsOf(n).map, upstream(n.id).map((id) => nodeById(id)?.metadata?.content)]);
  function refreshPreview(n) {
    const sig = sigOf(n);
    if (previews.get(n.id)?.sig === sig || rendering.get(n.id) === sig) return;
    rendering.set(n.id, sig);
    render(n, PREVIEW).then((r) => {
      if (rendering.get(n.id) !== sig) return;
      previews.set(n.id, { sig, canvas: r.canvas, errors: r.errors, version: (previews.get(n.id)?.version || 0) + 1 });
      rendering.delete(n.id);
      paintAll();
      if (panelFor === n.id) updateStatus();
    }).catch((e) => { rendering.delete(n.id); console.warn("[排版] 预览失败", e); });
  }
  function paintAll() {
    document.querySelectorAll("canvas[data-lw-compose-preview]").forEach((el) => {
      const p = previews.get(el.dataset.lwComposePreview);
      if (!p) return;
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      // 节点被缩放得很小时也别画太大的位图
      const box = Math.max(64, Math.min(PREVIEW, Math.round(Math.min(el.clientWidth || r.width, el.clientHeight || r.height) * dpr)));
      const key = `${p.version}:${box}`;
      if (el.dataset.painted === key) return;
      el.width = el.height = box;
      const g = el.getContext("2d");
      g.clearRect(0, 0, box, box);
      g.imageSmoothingQuality = "high";
      g.drawImage(p.canvas, 0, 0, box, box);
      el.dataset.painted = key;
    });
  }
  setInterval(() => { try { nodes().filter(isLayout).forEach(refreshPreview); paintAll(); if (panelFor) updateStatus(); } catch (_) {} }, 400);

  // ---------- 导出 ----------
  const exporting = new Set();
  async function exportNode(id) {
    const n = nodeById(id);
    if (!isLayout(n)) throw new Error("这不是排版节点");
    if (exporting.has(id)) throw new Error("正在导出，稍等");
    exporting.add(id);
    try {
      const { canvas, errors, map, layout, tpl } = await render(n, layout0(n).size || COMPOSE_SIZE);
      if (errors.length) throw new Error(errors[0]);
      const missing = slotsOf(n).slots.filter((s) => !map[s.key] && !/可不连/.test(s.label));
      if (missing.length === slotsOf(n).slots.length) throw new Error(`还没连图片：先把${missing.map((s) => s.label).join("、")}连到这个排版节点上`);
      const png = layout.format === "png";
      const blob = await new Promise((r) => canvas.toBlob(r, png ? "image/png" : "image/jpeg", 0.92));
      if (!blob) throw new Error("导出失败");
      // 放在排版节点右边，往下躲开已有的节点
      const others = nodes();
      const w = NODE_SIZE, h = NODE_SIZE, gap = 48;
      let x = n.position.x + n.width + 120, y = n.position.y;
      for (let i = 0; i < 40; i++) {
        const hit = others.find((o) => x < o.position.x + o.width + gap && x + w + gap > o.position.x && y < o.position.y + o.height + gap && y + h + gap > o.position.y);
        if (!hit) break;
        y = hit.position.y + hit.height + gap;
      }
      const name = `排版-${tpl.name}-${Date.now()}.${png ? "png" : "jpg"}`;
      const out = await api().addImage(blob, name, { x, y });
      api().connect(id, out.id);
      api().update(id, { lwLayout: { ...n.metadata.lwLayout, lastExport: { stamp: stampOf(map), node: out.id, at: Date.now() } } });
      return { node: out, missing };
    } finally {
      exporting.delete(id);
    }
  }
  const layout0 = (n) => n.metadata.lwLayout || {};

  // ---------- 新建 / 修改（菜单、Agent、MCP 都走这里） ----------
  function cleanPatch(patch, base) {
    const next = { ...base };
    if (patch.template && patch.template !== base.template) {
      const fresh = newLayout(patch.template);
      // 换模板：改过的标题、副标题带过去，其余用新模板的默认字
      const oldDefaults = templateById(base.template).defaults || {};
      for (const k of ["title", "subtitle"]) if (base.text?.[k] && base.text[k] !== oldDefaults[k] && fresh.text[k] !== undefined) fresh.text[k] = base.text[k];
      Object.assign(next, { template: fresh.template, text: fresh.text, slots: {}, overrides: {} });
    }
    if (patch.text) next.text = { ...next.text, ...patch.text };
    if (patch.theme) next.theme = { ...next.theme, ...patch.theme };
    if (patch.slots) next.slots = { ...next.slots, ...patch.slots };
    if (patch.format) next.format = patch.format === "png" ? "png" : "jpg";
    if (patch.overrides) next.overrides = { ...next.overrides, ...patch.overrides };
    return next;
  }
  function create({ pos, template = "main", sources = [], text, theme, format, slots } = {}) {
    const a = api();
    if (!a?.createLayout) throw new Error("请刷新页面后再试");
    const layout = cleanPatch({ text, theme, format, slots }, newLayout(template));
    const anchor = sources.map(nodeById).filter(Boolean)[0];
    const at = pos || (anchor ? { x: anchor.position.x + anchor.width + 160, y: anchor.position.y } : (() => { const c = a.viewportCenter(); return { x: c.x - NODE_SIZE / 2, y: c.y - NODE_SIZE / 2 }; })());
    const n = a.createLayout(at, layout);
    sources.forEach((id) => a.connect(id, n.id));
    return n;
  }
  function update(id, patch) {
    const n = nodeById(id);
    if (!isLayout(n)) throw new Error("这不是排版节点");
    const next = cleanPatch(patch || {}, layoutOf(n));
    api().update(id, { lwLayout: next });
    return next;
  }
  // 给 Agent 看的一句话
  function describe(n) {
    if (!isLayout(n)) return "";
    const { layout, tpl, slots, map } = slotsOf(n);
    const filled = slots.map((s) => `${s.label}=${map[s.key] ? labelOf(nodeById(map[s.key])) : "缺"}`).join("，");
    const stale = layout.lastExport && layout.lastExport.stamp !== stampOf(map);
    return `排版节点，模板：${tpl.name}；槽位：${filled}${layout.text?.title ? `；主标题：${String(layout.text.title).replace(/\n/g, " / ")}` : ""}${stale ? "；上游图片变了，可以重新导出" : ""}`;
  }

  // ---------- 面板 ----------
  const css = `
.lw-compose-panel{position:fixed;z-index:120;width:372px;max-height:calc(100vh - 24px);overflow:auto;overscroll-behavior:contain;padding:14px 14px 12px;border-radius:16px;background:var(--lw-surface,#fff);color:var(--lw-stone-800,#292524);border:1px solid var(--lw-stone-200,#e7e5e4);box-shadow:0 12px 36px rgba(0,0,0,.14);font:13px/1.45 var(--lw-font-ui,-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif)}
.dark .lw-compose-panel{background:#1f1f22;color:#e7e5e4;border-color:#3a3a3f}
.lw-compose-panel h4{margin:0 0 2px;font-size:14px;font-weight:700}
.lw-compose-panel .hint{margin:0 0 10px;font-size:12px;color:var(--lw-stone-500,#78716c)}
.lw-compose-panel .sec{margin:12px 0 6px;font-size:12px;font-weight:700;color:var(--lw-stone-500,#78716c)}
.lw-compose-panel label.row{display:grid;grid-template-columns:96px 1fr;align-items:center;gap:8px;margin:6px 0}
.lw-compose-panel label.row>span{font-size:12px;color:var(--lw-stone-600,#57534e)}
.dark .lw-compose-panel label.row>span{color:#a8a29e}
.lw-compose-panel select,.lw-compose-panel input[type=text],.lw-compose-panel textarea{width:100%;box-sizing:border-box;min-width:0;padding:6px 8px;border-radius:8px;border:1px solid var(--lw-stone-200,#e7e5e4);background:transparent;color:inherit;font:inherit}
.dark .lw-compose-panel select,.dark .lw-compose-panel input[type=text],.dark .lw-compose-panel textarea{border-color:#3a3a3f;background:#18181b}
.lw-compose-panel textarea{resize:vertical;min-height:52px}
.lw-compose-panel .dims{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.lw-compose-panel .dims input{text-align:center}
.lw-compose-panel .card{position:relative;padding:8px;margin:6px 0;border-radius:10px;border:1px dashed var(--lw-stone-200,#e7e5e4)}
.lw-compose-panel .card .del{position:absolute;top:6px;right:6px;border:0;background:transparent;color:var(--lw-stone-500,#78716c);cursor:pointer;font-size:12px}
.lw-compose-panel .colors{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.lw-compose-panel .colors label{display:flex;align-items:center;gap:4px;font-size:12px}
.lw-compose-panel input[type=color]{width:28px;height:24px;padding:0;border:1px solid var(--lw-stone-200,#e7e5e4);border-radius:6px;background:none;cursor:pointer}
.lw-compose-panel .btn{height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--lw-stone-200,#e7e5e4);background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer}
.lw-compose-panel .go{width:100%;height:36px;margin-top:12px;border:0;border-radius:10px;background:#4f8a8b;color:#fff;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.lw-compose-panel .go:disabled{opacity:.6;cursor:default}
.lw-compose-panel .status{margin-top:8px;font-size:12px;color:var(--lw-stone-500,#78716c);min-height:16px}
.lw-compose-panel .status.warn{color:#b45309}
.lw-compose-panel .seg{display:inline-flex;border:1px solid var(--lw-stone-200,#e7e5e4);border-radius:8px;overflow:hidden}
.lw-compose-panel .seg button{height:26px;padding:0 12px;border:0;background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer}
.lw-compose-panel .seg button.on{background:#4f8a8b;color:#fff}`;
  const style = document.createElement("style");
  style.textContent = fontCss + css;
  document.head.appendChild(style);

  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let panel = null, panelFor = null, panelSig = "";

  function panelHtml(n) {
    const { layout, tpl, slots, map } = slotsOf(n);
    const up = upstream(n.id);
    const t = layout.text || {};
    const theme = { ...DEFAULT_THEME, ...(layout.theme || {}) };
    const f = new Set(tpl.fields);
    const opt = (v, label, sel) => `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(label)}</option>`;
    const slotRows = slots.map((s) => {
      const manual = layout.slots?.[s.key] || "";
      const auto = !manual || !up.includes(manual);
      return `<label class="row"><span>${esc(s.label)}</span><select data-slot="${esc(s.key)}">${opt("", `自动${map[s.key] && auto ? `（${labelOf(nodeById(map[s.key]))}）` : "（没有）"}`, auto)}${up.map((id) => opt(id, labelOf(nodeById(id)), !auto && manual === id)).join("")}</select></label>`;
    }).join("");
    const tags = (tpl.labels || []).map((lab, i) => `<label class="row"><span>${esc(lab)}</span><input type="text" data-tag="${i}" value="${esc((t.tags || [])[i] || "")}"></label>`).join("");
    const cards = (t.cards || []).map((c, i) => `<div class="card"><button class="del" type="button" data-del-card="${i}">删除</button>
      <label class="row"><span>卡片 ${i + 1} 标签</span><input type="text" data-card="${i}" data-k="label" value="${esc(c.label)}"></label>
      <label class="row"><span>长 × 宽 × 高</span><div class="dims">${[0, 1, 2].map((j) => `<input type="text" inputmode="decimal" data-card="${i}" data-k="dims" data-j="${j}" value="${esc((c.dims || [])[j] || "")}">`).join("")}</div></label></div>`).join("");
    return `<h4>排版 · ${esc(tpl.name)}</h4><p class="hint">${esc(tpl.hint)} 不扣费。</p>
      <label class="row"><span>模板</span><select data-k="template">${COMPOSE_TEMPLATES.map((x) => opt(x.id, x.name, x.id === tpl.id)).join("")}</select></label>
      ${slots.length ? `<div class="sec">图片（把图片节点连进来，按连线顺序自动填）</div>${slotRows}` : ""}
      ${f.has("title") || f.has("subtitle") || tags ? `<div class="sec">文字</div>` : ""}
      ${f.has("title") ? `<label class="row"><span>主标题</span><textarea data-text="title" rows="2" placeholder="回车换行">${esc(t.title)}</textarea></label>` : ""}
      ${f.has("subtitle") ? `<label class="row"><span>副标题</span><textarea data-text="subtitle" rows="2" placeholder="可不填">${esc(t.subtitle)}</textarea></label>` : ""}
      ${tags}
      ${f.has("dims") ? `<div class="sec">尺寸（英寸，只填数字）</div><label class="row"><span>高 / 宽 / 深</span><div class="dims">${["h", "w", "d"].map((k) => `<input type="text" inputmode="decimal" data-dim="${k}" placeholder="${{ h: "高", w: "宽", d: "深" }[k]}" value="${esc(t.dims?.[k] || "")}">`).join("")}</div></label>` : ""}
      ${f.has("cards") ? `<div class="sec">单品卡片</div>${cards}<button class="btn" type="button" data-add-card ${(t.cards || []).length >= 5 ? "disabled" : ""}>＋ 加一张卡片</button>` : ""}
      <div class="sec">颜色</div><div class="colors">
        <label><input type="color" data-theme="accent" value="${esc(theme.accent)}">主题色</label>
        <label><input type="color" data-theme="dark" value="${esc(theme.dark)}">深色</label>
        <label><input type="color" data-theme="ink" value="${esc(theme.ink)}">文字</label>
        ${f.has("band") ? `<label><input type="checkbox" data-band-auto ${!t.bandColor || t.bandColor === "auto" ? "checked" : ""}>色带自动取色</label>${t.bandColor && t.bandColor !== "auto" ? `<label><input type="color" data-band value="${esc(t.bandColor)}">色带</label>` : ""}` : ""}
        <button class="btn" type="button" data-reset-theme>恢复默认</button>
      </div>
      <div class="sec">输出</div>
      <div class="seg" data-format>${["jpg", "png"].map((v) => `<button type="button" data-fmt="${v}" class="${(layout.format || "jpg") === v ? "on" : ""}">${v.toUpperCase()}</button>`).join("")}</div>
      <span class="hint" style="margin-left:8px">1600 × 1600${(layout.format || "jpg") === "jpg" ? "，质量 92" : ""}</span>
      <button class="go" type="button" data-export>导出成图片</button>
      <div class="status" data-status></div>`;
  }

  function updateStatus() {
    if (!panel || !panelFor) return;
    const n = nodeById(panelFor);
    const el = panel.querySelector("[data-status]");
    if (!n || !el) return;
    const { slots, map, layout } = slotsOf(n);
    const lack = slots.filter((s) => !map[s.key] && !/可不连/.test(s.label)).map((s) => s.label);
    const errs = previews.get(n.id)?.errors || [];
    let msg = "", warn = false;
    if (errs.length) { msg = errs[0]; warn = true; }
    else if (lack.length) { msg = `还差：${lack.join("、")}`; warn = true; }
    else if (layout.lastExport && layout.lastExport.stamp !== stampOf(map)) { msg = "上游图片有更新，可以重新导出"; warn = true; }
    else if (layout.lastExport) msg = "已导出过，改了参数可以再导出一张（旧的会保留）";
    if (el.textContent !== msg) el.textContent = msg;
    el.classList.toggle("warn", warn);
  }

  function place() {
    if (!panel || !panelFor) return;
    const el = document.querySelector(`[data-node-id="${CSS.escape(panelFor)}"]`);
    if (!el) { panel.style.visibility = "hidden"; return; }
    const r = el.getBoundingClientRect();
    const pw = panel.offsetWidth, ph = panel.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    let left, top;
    if (r.right + 16 + pw <= vw - 8) { left = r.right + 16; top = Math.max(12, Math.min(r.top, vh - ph - 12)); }
    else if (r.left - 16 - pw >= 8) { left = r.left - 16 - pw; top = Math.max(12, Math.min(r.top, vh - ph - 12)); }
    else { left = Math.max(8, Math.min(r.left + r.width / 2 - pw / 2, vw - pw - 8)); top = Math.min(vh - ph - 12, r.bottom + 12); }
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(Math.max(12, top))}px`;
    panel.style.visibility = "visible";
  }

  function openPanel(id) {
    const n = nodeById(id);
    if (!isLayout(n)) return closePanel();
    if (!panel) {
      panel = document.createElement("div");
      panel.className = "lw-compose-panel";
      panel.setAttribute("data-canvas-no-zoom", "");
      // 面板里的点击、滚轮、按键都不交给画布（不然打字时按删除会删掉节点）
      for (const ev of ["pointerdown", "mousedown", "wheel", "keydown", "keyup", "dblclick", "click", "contextmenu", "paste", "copy", "cut"]) panel.addEventListener(ev, (e) => e.stopPropagation());
      panel.addEventListener("input", onInput);
      panel.addEventListener("change", onInput);
      panel.addEventListener("click", onClick);
      document.body.appendChild(panel);
    }
    panelFor = id;
    rebuild(n);
    place();
  }
  function rebuild(n) {
    panelSig = JSON.stringify([n.metadata.lwLayout, upstream(n.id)]);
    const scroll = panel.scrollTop;
    panel.innerHTML = panelHtml(n);
    panel.scrollTop = scroll;
    updateStatus();
  }
  function closePanel() { panel?.remove(); panel = null; panelFor = null; }

  const patchFromPanel = (fn) => {
    const n = nodeById(panelFor);
    if (!isLayout(n)) return;
    const cur = layoutOf(n);
    const next = fn(JSON.parse(JSON.stringify(cur)));
    api().update(n.id, { lwLayout: next });
    panelSig = JSON.stringify([next, upstream(n.id)]);
  };
  function onInput(e) {
    const el = e.target;
    const d = el.dataset;
    if (d.k === "template") {
      if (e.type !== "change") return;
      const n = nodeById(panelFor);
      update(n.id, { template: el.value });
      rebuild(nodeById(panelFor));
      return;
    }
    if (d.slot != null) { if (e.type === "change") patchFromPanel((L) => ({ ...L, slots: { ...L.slots, [d.slot]: el.value || undefined } })); return; }
    if (d.text) return patchFromPanel((L) => ({ ...L, text: { ...L.text, [d.text]: el.value } }));
    if (d.tag != null) return patchFromPanel((L) => { const tags = [...(L.text.tags || [])]; tags[+d.tag] = el.value; return { ...L, text: { ...L.text, tags } }; });
    if (d.dim) return patchFromPanel((L) => ({ ...L, text: { ...L.text, dims: { ...(L.text.dims || {}), [d.dim]: el.value } } }));
    if (d.card != null) return patchFromPanel((L) => {
      const cards = (L.text.cards || []).map((c) => ({ ...c, dims: [...(c.dims || [])] }));
      const c = cards[+d.card];
      if (!c) return L;
      if (d.k === "label") c.label = el.value; else c.dims[+d.j] = el.value;
      return { ...L, text: { ...L.text, cards } };
    });
    if (d.theme) return patchFromPanel((L) => ({ ...L, theme: { ...L.theme, [d.theme]: el.value } }));
    if (d.band != null) return patchFromPanel((L) => ({ ...L, text: { ...L.text, bandColor: el.value } }));
    if (el.matches("[data-band-auto]") && e.type === "change") {
      patchFromPanel((L) => ({ ...L, text: { ...L.text, bandColor: el.checked ? "auto" : "#e4dcd1" } }));
      rebuild(nodeById(panelFor));
    }
  }
  async function onClick(e) {
    const b = e.target.closest("button");
    if (!b || !panelFor) return;
    if (b.dataset.fmt) { patchFromPanel((L) => ({ ...L, format: b.dataset.fmt })); rebuild(nodeById(panelFor)); return; }
    if (b.hasAttribute("data-add-card")) { patchFromPanel((L) => ({ ...L, text: { ...L.text, cards: [...(L.text.cards || []), { label: "New ×1", dims: ["", "", ""] }].slice(0, 5) } })); rebuild(nodeById(panelFor)); return; }
    if (b.dataset.delCard != null) { patchFromPanel((L) => ({ ...L, text: { ...L.text, cards: (L.text.cards || []).filter((_, i) => i !== +b.dataset.delCard) } })); rebuild(nodeById(panelFor)); return; }
    if (b.hasAttribute("data-reset-theme")) { patchFromPanel((L) => ({ ...L, theme: {} })); rebuild(nodeById(panelFor)); return; }
    if (b.hasAttribute("data-export")) {
      const id = panelFor;
      b.disabled = true; b.textContent = "正在导出…";
      try {
        const r = await exportNode(id);
        api().select([id]);
        b.textContent = `已导出 ${labelOf(r.node)}`;
      } catch (err) {
        const s = panel?.querySelector("[data-status]");
        if (s) { s.textContent = err.message; s.classList.add("warn"); }
        b.textContent = "导出成图片";
      } finally {
        setTimeout(() => { if (b.isConnected) { b.disabled = false; b.textContent = "导出成图片"; } }, 1600);
      }
    }
  }

  // 选中且只选中一个排版节点时显示面板；节点被 Agent 改了（面板里没在打字）就重画面板
  function syncPanel() {
    const sel = globalThis.__lwCanvasSelection || [];
    const n = sel.length === 1 ? nodeById(sel[0]) : null;
    if (!isLayout(n)) { if (panel) closePanel(); return; }
    if (panelFor !== n.id) { openPanel(n.id); return; }
    const sig = JSON.stringify([n.metadata.lwLayout, upstream(n.id)]);
    if (sig !== panelSig && !panel.contains(document.activeElement)) rebuild(n);
    place();
  }
  window.addEventListener("laowu-selection", () => setTimeout(syncPanel, 0));
  const loop = () => { try { syncPanel(); } catch (_) {} requestAnimationFrame(loop); };
  requestAnimationFrame(loop);

  window.__lwCompose = {
    templates: COMPOSE_TEMPLATES.map((t) => ({ id: t.id, name: t.name, hint: t.hint, slots: t.slots.map((s) => s.label), fields: t.fields })),
    defaults: (template) => newLayout(template),
    create, update, exportNode, describe, isLayout, upstream, labelOf,
    slotKeys: (n) => slotsOf(n).slots.map((s) => s.key),
    _render: render,
  };
})();
