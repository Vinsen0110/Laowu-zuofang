// 2026-12-06 画布布局 L2（用户在「布局与设置方案」里选定）：
//   左上  工程卡片：工程名 + 保存状态，点开是 保存 / 打开其他工程 / 新建空白工程
//   右上  站点·价格表（原左下状态条挪过来）+ Agent + 设置 + 头像（account-ui.js 的账户按钮）
//   底部  居中创作工具条：图片 / 视频 / 文本 / 上传 / 素材
//   左下  缩放条：− 比例 + / 适应窗口 / 小地图 / 快捷键
//   右下  帧率表保持不动（用户要求所有人可见）
// 新按钮只是去点原来的按钮或调用 __lwCanvasApi，原来的功能和逻辑都没改；旧的左侧竖条和 Agent 边缘标签只是藏起来。
(function () {
  "use strict";

  const CSS = `
.lw-l2{--l2-bg:var(--lw-theme-toolbar-panel);--l2-line:var(--lw-theme-toolbar-border);--l2-ink:var(--lw-theme-toolbar-item);--l2-hover:var(--lw-theme-toolbar-active-bg);--l2-muted:var(--lw-slate-cool-500,#6b7280);font:13px/1.4 var(--lw-font-ui,-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif);color:var(--l2-ink)}
.lw-l2-card{position:fixed;z-index:900;display:flex;align-items:center;border:1px solid var(--l2-line);border-radius:14px;background:var(--l2-bg);box-shadow:0 10px 30px rgb(var(--lw-stone-900-rgb) / .08);backdrop-filter:blur(10px)}
.lw-l2 button{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:0;background:none;color:inherit;font:inherit;cursor:pointer;border-radius:9px}
.lw-l2 button:hover{background:var(--l2-hover)}
.lw-l2 svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.lw-l2-proj{left:14px;top:14px;height:46px;padding:0 4px 0 6px}
.lw-l2-proj>button{height:36px;padding:0 8px 0 4px;gap:10px;max-width:320px}
.lw-l2-proj img{width:30px;height:30px;border-radius:9px;border:1px solid var(--l2-line);background:var(--lw-white);object-fit:contain;padding:2px}
.lw-l2-name{display:flex;flex-direction:column;align-items:flex-start;min-width:0;line-height:1.25}
.lw-l2-name b{font-size:13.5px;font-weight:650;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lw-l2-name span{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--l2-muted)}
.lw-l2-name i{width:6px;height:6px;border-radius:50%;background:var(--lw-success-fill,#16a34a)}
.lw-l2-name i[data-state="dirty"]{background:var(--lw-amber-500,#f59e0b)}
.lw-l2-name i[data-state="saving"]{background:var(--lw-brand-blue-500,#2d6bf5)}
.lw-l2-name i[data-state="error"]{background:var(--lw-red-wine-700,#b91c1c)}
.lw-l2-name i[data-state="off"]{background:var(--l2-line)}
.lw-l2-chev{width:14px !important;height:14px !important;color:var(--l2-muted)}
.lw-l2-menu{left:14px;top:66px;flex-direction:column;align-items:stretch;width:230px;padding:6px}
.lw-l2-menu[hidden]{display:none}
.lw-l2-menu button{justify-content:flex-start;height:34px;padding:0 10px;font-size:13px}
.lw-l2-menu kbd{margin-left:auto;font:11px/1.6 inherit;color:var(--l2-muted);border:1px solid var(--l2-line);border-bottom-width:2px;border-radius:5px;padding:0 5px}
.lw-l2-right{top:14px;height:46px;padding:0 6px;gap:2px}
.lw-l2-right button{height:34px;padding:0 10px;font-weight:600;font-size:13px}
.lw-l2-right button.is-on{background:var(--l2-hover)}
.lw-l2-dock{left:50%;bottom:18px;transform:translateX(-50%);height:58px;padding:0 8px;gap:2px;border-radius:16px}
.lw-l2-dock button{flex-direction:column;gap:3px;width:52px;height:48px;font-size:11px;color:var(--l2-muted)}
.lw-l2-dock button svg{width:18px;height:18px}
.lw-l2-dock [data-kind="image"] svg{color:var(--lw-node-image-gen)}
.lw-l2-dock [data-kind="video"] svg{color:var(--lw-node-video)}
.lw-l2-dock [data-kind="text"] svg{color:var(--lw-node-text)}
.lw-l2-dock [data-act] svg{color:var(--l2-ink)}
.lw-l2-sep{width:1px;height:22px;margin:0 4px;background:var(--l2-line)}
.lw-l2-zoom{left:14px;bottom:18px;height:42px;padding:0 4px;gap:1px}
.lw-l2-zoom button{width:32px;height:32px}
.lw-l2-zoom button.lw-l2-pct{width:50px;font-size:12px;color:var(--l2-muted);font-variant-numeric:tabular-nums}
.lw-l2-zoom button.is-on{background:var(--l2-hover)}
/* 原来的元素：左侧竖条和 Agent 边缘标签藏起来（按钮还在，新按钮会去点它们）；左下状态条挪到右上 */
.lw-l2-on .lw-l2-hide{opacity:0 !important;pointer-events:none !important}
.lw-l2-on .lw-as-edge{display:none !important}
.lw-l2-on .lw-l2-sitebar{position:fixed !important;top:14px !important;bottom:auto !important;left:auto !important;z-index:900 !important}
/* 状态条到了屏幕顶上，它的两个弹层（切换渠道、价格表）改成往下开，不然会开到屏幕外面 */
.lw-l2-on .lw-l2-sitebar .canvas-site-menu{top:calc(100% + 8px) !important;bottom:auto !important}
.lw-l2-on .lw-l2-sitebar .canvas-price-table-panel{top:calc(100% + 10px) !important;bottom:auto !important}
/* 价格表打开时盖在右上角账户区（管理员的渠道余额小条）上面 */
.lw-l2-on .lw-l2-sitebar:has(.canvas-price-table-host.is-open){z-index:2147483001 !important}
.lw-l2-on .lw-l2-sitebar .canvas-price-table-shell{height:46px;border-radius:14px}
.lw-l2-on .lw-l2-sitebar [data-l2-off]{display:none !important}
.lw-l2-on .lw-l2-sitebar button[aria-label="打开模型价格表"]{display:inline-flex !important;flex-direction:row !important;align-items:center !important;width:auto !important;padding:0 10px !important;gap:6px;border-radius:9px !important;color:var(--l2-ink) !important}
.lw-l2-on .lw-l2-sitebar button[aria-label="打开模型价格表"]::after{content:"价格表";font-size:13px;font-weight:600}
.lw-l2-on .lw-acct{left:auto !important;top:14px !important;right:var(--l2-acct-right,14px) !important}
.lw-l2-on .lw-acct{display:flex !important;flex-direction:column;align-items:flex-end}
.lw-l2-on .lw-acct-sitestack{align-items:flex-end !important}
.lw-l2-on .lw-acct-chip{height:46px;border-radius:14px}
.lw-l2-on .lw-acct-panel{left:auto !important;right:0 !important;top:54px !important}
/* Agent 面板从右上那一排下面开始，那一排不用让位；打开时管理员的渠道余额卡片先收起来 */
.lw-l2-on .lw-as{top:72px !important}
.lw-l2-agent .lw-acct-sitestack{visibility:hidden !important}
.lw-l2-on .canvas-balance-stack{top:68px !important;left:auto !important;right:var(--l2-acct-right,14px) !important}
@media (max-width:760px){.lw-l2-dock button{width:44px}.lw-l2-name b{max-width:120px}}
`;

  const ICON = {
    chev: '<path d="m6 9 6 6 6-6"/>',
    save: '<path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M7 3v5h8V3M7 21v-7h10v7"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.5-3.5a2 2 0 0 0-2.8 0L6 20"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
    text: '<path d="M5 6h14M12 6v13M9 19h6"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    fit: '<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/>',
    map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z"/><path d="M9 3v15M15 6v15"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.4M12 17h.01"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/><path d="M12 8.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  };
  const svg = (name, cls = "") => `<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ` class="${cls}"` : ""}>${ICON[name]}</svg>`;
  const MOD = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl ";

  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);

  const api = () => globalThis.__lwCanvasApi;
  // 原来的按钮（不含我们自己做的）。
  const oldButton = (test) => [...document.querySelectorAll("button[aria-label]")].find((b) => !b.closest(".lw-l2") && test(b.getAttribute("aria-label")));
  const pressOld = (label) => oldButton((l) => l === label)?.click();

  let ui = null;

  function build() {
    const root = document.createElement("div");
    root.className = "lw-l2";
    root.innerHTML = `
      <div class="lw-l2-card lw-l2-proj">
        <button type="button" data-l2="menu" aria-haspopup="menu" aria-expanded="false" title="工程">
          <img src="./kitty.png" alt="" draggable="false">
          <span class="lw-l2-name"><b data-l2="name">工程</b><span><i data-l2="dot"></i><span data-l2="status"></span></span></span>
          ${svg("chev", "lw-l2-chev")}
        </button>
      </div>
      <div class="lw-l2-card lw-l2-menu" role="menu" hidden>
        <button type="button" role="menuitem" data-l2="save">${svg("save")}保存<kbd>${MOD}S</kbd></button>
        <button type="button" role="menuitem" data-l2="import">${svg("folder")}打开其他工程</button>
        <button type="button" role="menuitem" data-l2="blank">${svg("plus")}新建空白工程</button>
      </div>
      <div class="lw-l2-card lw-l2-right">
        <button type="button" data-l2="agent" title="老屋 Agent">${svg("chat")}Agent</button>
        <button type="button" data-l2="settings" title="设置" aria-label="设置（新布局）">${svg("gear")}</button>
      </div>
      <div class="lw-l2-card lw-l2-dock" role="toolbar" aria-label="新建">
        <button type="button" data-kind="image" title="新建图片生成节点">${svg("image")}图片</button>
        <button type="button" data-kind="video" title="新建视频生成节点">${svg("video")}视频</button>
        <button type="button" data-kind="text" title="新建文本节点">${svg("text")}文本</button>
        <button type="button" data-act="upload" title="上传图片、视频或音频">${svg("upload")}上传</button>
        <span class="lw-l2-sep"></span>
        <button type="button" data-act="assets" title="当前画布素材">${svg("grid")}素材</button>
      </div>
      <div class="lw-l2-card lw-l2-zoom" role="toolbar" aria-label="缩放">
        <button type="button" data-l2="out" title="缩小">${svg("minus")}</button>
        <button type="button" class="lw-l2-pct" data-l2="reset" title="恢复 100%">100%</button>
        <button type="button" data-l2="in" title="放大">${svg("plus")}</button>
        <span class="lw-l2-sep"></span>
        <button type="button" data-l2="fit" title="显示全部节点">${svg("fit")}</button>
        <button type="button" data-l2="map" title="小地图">${svg("map")}</button>
        <button type="button" data-l2="keys" title="快捷键（?）">${svg("help")}</button>
      </div>`;
    ["pointerdown", "mousedown", "wheel", "dblclick", "contextmenu"].forEach((type) => root.addEventListener(type, (event) => event.stopPropagation()));
    root.addEventListener("click", onClick);
    document.body.appendChild(root);
    const $ = (key) => root.querySelector(`[data-l2="${key}"]`);
    return { root, menu: root.querySelector(".lw-l2-menu"), menuBtn: $("menu"), name: $("name"), dot: $("dot"), status: $("status"), right: root.querySelector(".lw-l2-right"), agent: $("agent"), pct: $("reset"), map: $("map") };
  }

  function setMenu(open) {
    ui.menu.hidden = !open;
    ui.menuBtn.setAttribute("aria-expanded", String(open));
  }

  // 换工程前，有没保存的修改就先保存（最多等 8 秒）。
  async function switchProject(mode) {
    setMenu(false);
    const state = globalThis.__lwSaveStatus?.state;
    if (state === "dirty" || state === "error") {
      pressOld("保存");
      await new Promise((resolve) => {
        const done = () => { window.removeEventListener("laowu-save-status", check); resolve(); };
        const check = () => { const s = globalThis.__lwSaveStatus?.state; if (s === "saved" || s === "error") done(); };
        window.addEventListener("laowu-save-status", check);
        setTimeout(done, 8000);
      });
    }
    api()?.openFolder?.(mode);
  }

  // 新节点跟着当前视角：先试画面正中（略偏上，给下方的参数面板留位置）；被占了就找离正中最近、
  // 不和别的节点重叠的位置，优先找完全在画面里的；画面里放不下才用画面外最近的空位，并把视角
  // 移过去一点。不会再跳到很远的地方。
  function createNode(kind) {
    const a = api();
    if (!a?.create) return;
    const others = (a.nodes?.() || []).map((n) => ({ ...n }));
    const v = a.viewport?.() || { x: 0, y: 0, k: 1 };
    const k = v.k || 1;
    const rect = document.querySelector(".laowu-canvas-viewport")?.getBoundingClientRect();
    const W = rect?.width || window.innerWidth, H = rect?.height || window.innerHeight;
    const node = a.create(kind, { x: (W / 2 - v.x) / k, y: (H / 2 - v.y) / k - 90 / k });
    const w = node.width, h = node.height, gap = 40;
    const margin = 16 / k;
    const view = { x0: -v.x / k + margin, y0: -v.y / k + margin, x1: (W - v.x) / k - margin, y1: (H - v.y) / k - margin };
    const hits = (x, y) => others.some((n) => x < n.position.x + n.width + gap && x + w + gap > n.position.x && y < n.position.y + n.height + gap && y + h + gap > n.position.y);
    const inView = (x, y) => x >= view.x0 && y >= view.y0 && x + w <= view.x1 && y + h <= view.y1;
    const home = node.position;
    let placed = home;
    if (hits(home.x, home.y)) {
      const step = Math.max(20, Math.min(w, h) / 5);
      const reachX = Math.max(3 * (w + gap), view.x1 - view.x0), reachY = Math.max(3 * (h + gap), view.y1 - view.y0);
      let seen = null, seenDist = Infinity, near = null, nearDist = Infinity;
      for (let dy = -reachY; dy <= reachY; dy += step) {
        for (let dx = -reachX; dx <= reachX; dx += step) {
          const x = home.x + dx, y = home.y + dy, dist = dx * dx + dy * dy;
          if (dist >= nearDist && dist >= seenDist) continue;
          if (hits(x, y)) continue;
          if (inView(x, y)) { if (dist < seenDist) { seen = { x, y }; seenDist = dist; } }
          else if (dist < nearDist) { near = { x, y }; nearDist = dist; }
        }
      }
      placed = seen || near || home;
      a.move(node.id, placed.x, placed.y);
    }
    setTimeout(() => { a.select?.([node.id]); a.open?.(node.id); if (!inView(placed.x, placed.y)) a.focus?.(node.id); }, 120);
  }

  function onClick(event) {
    const btn = event.target.closest("button");
    if (!btn) return;
    const key = btn.dataset.l2;
    if (key === "menu") { setMenu(ui.menu.hidden); return; }
    if (key === "save") { setMenu(false); pressOld("保存"); return; }
    if (key === "import" || key === "blank") { switchProject(key); return; }
    if (key === "agent") { globalThis.__lwToggleAssistant?.(); setTimeout(sync, 50); return; }
    if (key === "settings") { pressOld("设置"); return; }
    if (key === "keys") { pressOld("快捷键"); return; }
    if (key === "map") { oldButton((l) => /小地图$/.test(l))?.click(); setTimeout(sync, 50); return; }
    const a = api();
    const k = a?.viewport?.()?.k || 1;
    if (key === "in") { a?.zoomTo?.(k * 1.2); return; }
    if (key === "out") { a?.zoomTo?.(k / 1.2); return; }
    if (key === "reset") { a?.zoomTo?.(1); return; }
    if (key === "fit") { a?.fit?.(); return; }
    if (btn.dataset.kind) { createNode(btn.dataset.kind); return; }
    if (btn.dataset.act === "upload") { document.querySelector('input[type="file"][accept^="image/*,video/*"]')?.click(); return; }
    if (btn.dataset.act === "assets") { pressOld("素材"); }
  }

  function saveText() {
    const s = globalThis.__lwSaveStatus || { state: "off" };
    const time = s.at ? new Date(s.at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) : "";
    if (s.state === "dirty") return [s.state, "有修改，稍后自动保存"];
    if (s.state === "saving") return [s.state, "正在保存…"];
    if (s.state === "error") return [s.state, "保存失败，请手动保存"];
    if (s.state === "saved") return [s.state, time ? `已保存 ${time}` : "已保存"];
    return ["off", "未保存"];
  }

  // 原状态条：小地图按钮和缩放比例已经在左下缩放条里，这里藏起来；多出来的分隔线也藏掉。
  function tidySiteBar(shell) {
    const kids = [...shell.children];
    const isSep = (el) => el.classList.contains("w-px") || el.classList.contains("canvas-price-table-divider");
    for (const el of kids) {
      const label = el.getAttribute?.("aria-label") || "";
      const isZoomText = !label && !isSep(el) && /^\s*\d+%\s*$/.test(el.textContent || "");
      if (/小地图$/.test(label) || isZoomText) el.setAttribute("data-l2-off", "");
    }
    // 分隔线只留在两个看得见的按钮之间
    const shown = kids.filter((el) => isSep(el) || !el.hasAttribute("data-l2-off"));
    shown.forEach((el, i) => {
      if (!isSep(el)) return;
      const prev = shown.slice(0, i).reverse().find((x) => !isSep(x) || !x.hasAttribute("data-l2-off"));
      const next = shown.slice(i + 1).find((x) => !isSep(x));
      el.toggleAttribute("data-l2-off", !prev || isSep(prev) || !next);
    });
  }

  function sync() {
    const canvas = document.querySelector(".laowu-canvas-viewport");
    const on = !!canvas && !document.querySelector(".lw-gate");
    document.documentElement.classList.toggle("lw-l2-on", on);
    if (!on) { if (ui) { ui.root.remove(); ui = null; } return; }
    if (!ui) ui = build();

    // 旧的左侧竖条
    const rail = oldButton((l) => l === "素材")?.closest(".pointer-events-none.absolute");
    rail?.classList.add("lw-l2-hide");

    // 工程名和保存状态
    const name = api()?.folder?.() || "未命名工程";
    if (ui.name.textContent !== name) { ui.name.textContent = name; ui.menuBtn.title = name; }
    const [state, text] = saveText();
    ui.dot.dataset.state = state;
    if (ui.status.textContent !== text) ui.status.textContent = text;

    // 缩放比例、小地图开关
    const k = api()?.viewport?.()?.k;
    if (k) { const pct = `${Math.round(k * 100)}%`; if (ui.pct.textContent !== pct) ui.pct.textContent = pct; }
    ui.map.classList.toggle("is-on", !!oldButton((l) => l === "关闭小地图"));

    // 右上：从右往左依次是 头像、Agent/设置、站点·价格表；位置固定，Agent 面板在它们下面打开
    const panel = document.querySelector(".lw-as");
    const agentOpen = !!panel && panel.style.display !== "none" && !panel.classList.contains("is-closed");
    ui.agent.classList.toggle("is-on", agentOpen);
    document.documentElement.classList.toggle("lw-l2-agent", agentOpen);
    const base = 14;
    document.documentElement.style.setProperty("--l2-acct-right", `${base}px`);
    // 只按头像按钮本身的宽度排（下面的余额卡片可能更宽，不能算进去，否则这一排会离右边一大截）
    const chip = document.querySelector('.lw-acct button[data-act="toggle"]') || document.querySelector(".lw-acct");
    const acctW = chip ? Math.round(chip.getBoundingClientRect().width) : 0;
    const rightPos = base + (acctW ? acctW + 8 : 0);
    ui.right.style.right = `${rightPos}px`;
    const shell = document.querySelector(".canvas-price-table-shell");
    const bar = shell?.parentElement;
    if (bar) {
      bar.classList.add("lw-l2-sitebar");
      tidySiteBar(shell);
      bar.style.right = `${rightPos + Math.round(ui.right.getBoundingClientRect().width) + 8}px`;
    }
  }

  document.addEventListener("click", (event) => {
    if (ui && !ui.menu.hidden && !event.target.closest(".lw-l2-proj,.lw-l2-menu")) setMenu(false);
  });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && ui && !ui.menu.hidden) setMenu(false); });
  window.addEventListener("laowu-save-status", () => sync());
  window.addEventListener("resize", () => sync());
  new MutationObserver(() => sync()).observe(document.body, { childList: true });
  setInterval(sync, 400);
  sync();
})();
