/* Canvas price table. The 「价格表」 button in the top bar opens a window that lists every model's
 * price, sorted into 图片 / 视频 / 音频 and model families, with each channel side by side (12-17, user's
 * design). Prices come from the same calculator as the Generate button; this module only owns
 * presentation. window.__vinsenPriceBridge.getRows() returns the rows it shows. */
(function () {
  "use strict";

  const DEFAULT_FX_RATE = 6.7;
  const FX_STORAGE_KEY = "vinsen-canvas-price-fx-rate";
  const BRIDGE_NAME = "__vinsenPriceBridge";
  // Models shown with a 「新」 tag. Add a model when it launches; drop it a release or two later.
  const NEW_MODELS = ["Seedream 5.5", "Kling 4.5 Preview", "Muse Image 2.0", "Muse Video 2", "Seed Audio 1.5"];
  // Model families, in the order of the left-hand list. A model that matches none gets a family of its own.
  const FAMILIES = [
    { id: "nano-banana", kind: "image", name: "Nano Banana", icon: "gemini.svg", test: /nano banana/i },
    { id: "gpt-image", kind: "image", name: "GPT Image", icon: "openai.svg", test: /gpt image/i },
    { id: "muse-image", kind: "image", name: "Muse Image", icon: "meta.svg", test: /muse image/i },
    { id: "seedream", kind: "image", name: "Seedream", icon: "bytedance.svg", test: /seedream/i },
    { id: "seedance", kind: "video", name: "Seedance", icon: "bytedance.svg", test: /seedance/i },
    { id: "kling", kind: "video", name: "可灵 Kling", icon: "kling.svg", test: /kling/i },
    { id: "minimax", kind: "video", name: "MiniMax", icon: "minimax.svg", test: /minimax/i },
    { id: "happywan", kind: "video", name: "HappyWan", icon: "alibaba.svg", test: /happywan/i },
    { id: "magi", kind: "video", name: "MAGI", icon: "sand.svg", test: /magi/i },
    { id: "muse-video", kind: "video", name: "Muse Video", icon: "meta.svg", test: /muse video/i },
    { id: "seed-audio", kind: "audio", name: "Seed Audio", icon: "bytedance.svg", test: /seed audio/i },
  ];
  const SEARCH_ALIASES = { "香蕉": "banana", "可灵": "kling", "音频": "seed audio", "配音": "seed audio", "分轨": "seed audio", "翻配": "seed audio", "转文字": "seed audio" };
  const SECONDS = [1, 5, 10];

  // Every color comes from theme.css. Channel colors are the same as the dots in the channel switcher.
  // The window sits above the account area (2147483000/1) and below the update notice (2147483200).
  const css = `
.canvas-price-table-shell{overflow:visible !important}.canvas-price-table-divider{display:inline-block;width:1px;height:24px;flex:0 0 auto;margin:0 4px;background:var(--canvas-price-table-divider,rgb(var(--lw-slate-400-rgb) / .32))}
.canvas-price-table-host{position:relative;z-index:51;display:inline-flex;flex:0 0 auto;align-items:center;pointer-events:auto;font-family:inherit}
.canvas-price-table-toggle{display:grid;width:36px;min-width:36px;height:36px;place-items:center;padding:0;border:0;border-radius:999px;background:transparent;color:var(--lw-indigo-900);cursor:pointer;transition:background-color .15s,color .15s}
.canvas-price-table-toggle:hover,.canvas-price-table-toggle[aria-expanded="true"]{background:rgb(var(--lw-indigo-500-rgb) / .12);color:var(--lw-indigo-700)}
.canvas-price-table-toggle svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.8}
.dark .canvas-price-table-divider{--canvas-price-table-divider:rgb(var(--lw-stone-500-rgb) / .5)}.dark .canvas-price-table-toggle{color:var(--lw-indigo-200)}.dark .canvas-price-table-toggle:hover,.dark .canvas-price-table-toggle[aria-expanded="true"]{background:rgb(var(--lw-indigo-500-rgb) / .2);color:var(--lw-indigo-100)}

.cpt-mask{position:fixed;inset:0;z-index:2147483100;display:flex;align-items:center;justify-content:center;padding:24px;background:rgb(var(--lw-slate-900-rgb) / .28);font-family:inherit;animation:cpt-fade .14s ease-out}
.cpt-mask[hidden]{display:none}
.cpt-window{display:flex;flex-direction:column;width:min(980px,100%);height:min(740px,100%);overflow:hidden;border:1px solid var(--lw-stone-200);border-radius:18px;outline:0;background:var(--lw-white);color:var(--lw-stone-800);box-shadow:0 24px 64px rgb(var(--lw-slate-900-rgb) / .18);animation:cpt-pop .16s ease-out}
@keyframes cpt-fade{from{opacity:0}}@keyframes cpt-pop{from{opacity:0;transform:translateY(6px) scale(.985)}}
@media (prefers-reduced-motion:reduce){.cpt-mask,.cpt-window{animation:none}}
.cpt-window svg.cpt-i{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.cpt-head{display:flex;align-items:flex-start;gap:14px;padding:20px 22px 14px}
.cpt-title{flex:1;min-width:0}
.cpt-title h2{margin:0;font-size:19px;font-weight:700;line-height:1.3;letter-spacing:.01em}
.cpt-title p{margin:4px 0 0;color:var(--lw-stone-500);font-size:12.5px;line-height:1.5}
.cpt-fx{display:flex;align-items:center;gap:6px;height:36px;white-space:nowrap;color:var(--lw-stone-600);font-size:12px;font-weight:600}
.cpt-fx[hidden]{display:none}
.cpt-fx input{width:56px;height:30px;padding:0 8px;border:1px solid var(--lw-stone-200);border-radius:8px;background:var(--lw-white);color:var(--lw-stone-800);text-align:right;font-family:inherit;font-size:12px;font-weight:600}
.cpt-fx button{height:30px;padding:0 10px;border:0;border-radius:8px;background:var(--lw-brand-blue-50);color:var(--lw-brand-blue-500);font-family:inherit;font-size:12px;font-weight:600;cursor:pointer}
.cpt-search{display:flex;align-items:center;gap:8px;width:240px;height:36px;padding:0 12px;border:1px solid var(--lw-stone-200);border-radius:10px;background:var(--lw-stone-50);color:var(--lw-stone-400)}
.cpt-search:focus-within{border-color:var(--lw-brand-blue-500);background:var(--lw-white)}
.cpt-search input{flex:1;min-width:0;height:100%;padding:0;border:0;outline:0;background:transparent;color:var(--lw-stone-800);font-family:inherit;font-size:13px}
.cpt-search input::-webkit-search-cancel-button{display:none}
.cpt-close{display:grid;flex:none;place-items:center;width:36px;height:36px;padding:0;border:0;border-radius:10px;background:transparent;color:var(--lw-stone-500);cursor:pointer}
.cpt-close:hover{background:var(--lw-stone-100);color:var(--lw-stone-800)}
.cpt-bar{display:flex;align-items:center;gap:12px;padding:0 22px 12px;border-bottom:1px solid var(--lw-stone-100)}
.cpt-tabs{display:flex;gap:2px;padding:3px;border-radius:11px;background:var(--lw-stone-100)}
.cpt-tab{display:flex;align-items:center;gap:6px;height:32px;padding:0 14px;border:0;border-radius:8px;background:transparent;color:var(--lw-stone-600);font-family:inherit;font-size:13px;font-weight:600;cursor:pointer}
.cpt-tab b{min-width:20px;padding:1px 6px;border-radius:999px;background:var(--lw-stone-200);color:var(--lw-stone-500);font-size:11px;font-weight:600;text-align:center}
.cpt-tab[aria-selected="true"]{background:var(--lw-white);color:var(--lw-stone-800);box-shadow:0 1px 2px rgb(var(--lw-slate-900-rgb) / .08)}
.cpt-tab[aria-selected="true"] b{background:var(--lw-brand-blue-50);color:var(--lw-brand-blue-500)}
.cpt-legend{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px 14px;margin-left:auto;color:var(--lw-stone-500);font-size:12px}
.cpt-legend>span{display:inline-flex;align-items:center;gap:6px}
.cpt-secs{display:flex;align-items:center;gap:8px;margin-left:auto;color:var(--lw-stone-500);font-size:12px}
.cpt-seg{display:flex;padding:2px;border:1px solid var(--lw-stone-200);border-radius:9px}
.cpt-seg button{height:26px;padding:0 10px;border:0;border-radius:7px;background:transparent;color:var(--lw-stone-600);font-family:inherit;font-size:12px;font-weight:600;cursor:pointer}
.cpt-seg button[aria-pressed="true"]{background:var(--lw-brand-blue-500);color:var(--lw-white)}
.cpt-body{display:flex;flex:1;min-height:0}
.cpt-nav{flex:none;width:196px;padding:12px 10px;overflow:auto;border-right:1px solid var(--lw-stone-100)}
.cpt-nav-item{display:flex;align-items:center;gap:10px;width:100%;height:40px;padding:0 10px;border:0;border-radius:10px;background:transparent;color:var(--lw-stone-700);font-family:inherit;font-size:13.5px;font-weight:600;text-align:left;cursor:pointer}
.cpt-nav-item img{width:18px;height:18px;flex:none;object-fit:contain}
.cpt-nav-item span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cpt-nav-item em{color:var(--lw-stone-400);font-size:11.5px;font-style:normal;font-weight:500}
.cpt-nav-item:hover{background:var(--lw-stone-50)}
.cpt-nav-item[aria-current="true"]{background:var(--lw-brand-blue-50);color:var(--lw-brand-blue-500)}
.cpt-nav-item[aria-current="true"] em{color:var(--lw-brand-blue-500)}
.cpt-main{flex:1;min-width:0;padding:6px 22px 24px;overflow:auto}
.cpt-sec{padding-top:16px}
.cpt-sec-head{display:flex;align-items:center;gap:10px;margin:0 0 10px}
.cpt-sec-head img{width:22px;height:22px;flex:none;object-fit:contain}
.cpt-sec-head h3{margin:0;font-size:15px;font-weight:700}
.cpt-sec-head small{color:var(--lw-stone-400);font-size:12px}
.cpt-sec-meta{display:flex;align-items:center;gap:8px;margin-left:auto;color:var(--lw-stone-400);font-size:12px;white-space:nowrap}
.cpt-card{margin-bottom:12px;overflow:hidden;border:1px solid var(--lw-stone-200);border-radius:14px}
.cpt-card-head{display:flex;align-items:center;gap:8px;padding:11px 14px;border-bottom:1px solid var(--lw-stone-100);background:var(--lw-stone-50)}
.cpt-card-head strong{font-size:13.5px;font-weight:700}
.cpt-tag{display:inline-flex;align-items:center;height:19px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap}
.cpt-tag.is-new{background:var(--lw-brand-blue-50);color:var(--lw-brand-blue-500)}
.cpt-tag.is-now{border:1px solid var(--lw-brand-blue-500);background:var(--lw-white);color:var(--lw-brand-blue-500)}
.cpt-table{width:100%;border-collapse:collapse;font-size:13px}
.cpt-table th{height:34px;padding:0 14px;background:var(--lw-stone-50);color:var(--lw-stone-400);font-size:11.5px;font-weight:600;text-align:right;white-space:nowrap}
.cpt-table th:first-child,.cpt-table td:first-child{text-align:left}
.cpt-table td{height:46px;padding:6px 14px;border-top:1px solid var(--lw-stone-100);text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.cpt-table td:first-child{white-space:normal}
.cpt-price{width:96px;font-weight:600;color:var(--lw-stone-800)}
.cpt-price.is-low{color:var(--lw-brand-blue-500);font-weight:700}
.cpt-price.is-na{color:var(--lw-stone-300);font-weight:500}
.cpt-table td.cpt-wide-note{color:var(--lw-stone-500);font-size:12px;text-align:center}
.cpt-unit{margin-left:2px;color:var(--lw-stone-400);font-size:11px;font-weight:500}
.cpt-card-note{margin:0;padding:8px 14px 0;color:var(--lw-stone-500);font-size:12px}
.cpt-sec[data-family="seed-audio"] .cpt-table td.cpt-wide-note{text-align:left}
.cpt-table tr.is-now td{background:var(--lw-brand-blue-25)}
.cpt-who{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
.cpt-who .cpt-var{font-weight:600}
.cpt-who .cpt-note{color:var(--lw-stone-400);font-size:12px}
.cpt-sub{display:block;margin-top:2px;color:var(--lw-stone-400);font-size:11.5px;font-weight:500}
.cpt-thinking{height:24px;max-width:96px;padding:0 4px;border:1px solid var(--lw-stone-200);border-radius:6px;background:var(--lw-white);color:var(--lw-stone-700);font-family:inherit;font-size:11.5px;font-weight:600}
.cpt-ch{--site:var(--lw-site-other);display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 8px;border-radius:7px;background:color-mix(in srgb,var(--site) 12%,transparent);color:color-mix(in srgb,var(--site) 78%,var(--lw-black));font-size:12px;font-weight:600;white-space:nowrap}
.cpt-ch::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--site)}
.cpt-ch.provider-tudou{--site:var(--lw-site-tudou)}.cpt-ch.provider-mart{--site:var(--lw-site-apimart)}.cpt-ch.provider-rh{--site:var(--lw-site-runninghub)}.cpt-ch.provider-grsai{--site:var(--lw-site-grsai)}
.cpt-foot{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px;padding:11px 22px;border-top:1px solid var(--lw-stone-100);color:var(--lw-stone-500);font-size:12px}
.cpt-foot .cpt-key{display:inline-flex;align-items:center;gap:6px}
.cpt-foot .cpt-dot{width:8px;height:8px;border-radius:50%;background:var(--lw-brand-blue-500)}
.cpt-empty{padding:60px 0;color:var(--lw-stone-400);font-size:13px;text-align:center}

.dark .cpt-window{border-color:var(--lw-stone-700);background:var(--lw-stone-900);color:var(--lw-stone-100)}
.dark .cpt-title p,.dark .cpt-legend,.dark .cpt-secs,.dark .cpt-foot,.dark .cpt-fx,.dark .cpt-table td.cpt-wide-note{color:var(--lw-stone-400)}
.dark .cpt-fx input,.dark .cpt-thinking{border-color:var(--lw-stone-700);background:var(--lw-stone-800);color:var(--lw-stone-100)}
.dark .cpt-fx button{background:color-mix(in srgb,var(--lw-brand-blue-500) 22%,transparent);color:var(--lw-brand-blue-300)}
.dark .cpt-search{border-color:var(--lw-stone-700);background:var(--lw-stone-800);color:var(--lw-stone-500)}
.dark .cpt-search:focus-within{border-color:var(--lw-brand-blue-400)}
.dark .cpt-search input{color:var(--lw-stone-100)}
.dark .cpt-close{color:var(--lw-stone-400)}.dark .cpt-close:hover{background:var(--lw-stone-800);color:var(--lw-stone-100)}
.dark .cpt-bar,.dark .cpt-nav,.dark .cpt-foot,.dark .cpt-card-head,.dark .cpt-table td{border-color:var(--lw-stone-800)}
.dark .cpt-tabs{background:var(--lw-stone-800)}
.dark .cpt-tab{color:var(--lw-stone-400)}.dark .cpt-tab b{background:var(--lw-stone-700);color:var(--lw-stone-400)}
.dark .cpt-tab[aria-selected="true"]{background:var(--lw-stone-700);color:var(--lw-stone-100)}
.dark .cpt-tab[aria-selected="true"] b,.dark .cpt-tag.is-new{background:color-mix(in srgb,var(--lw-brand-blue-500) 22%,transparent);color:var(--lw-brand-blue-300)}
.dark .cpt-seg{border-color:var(--lw-stone-700)}.dark .cpt-seg button{color:var(--lw-stone-400)}.dark .cpt-seg button[aria-pressed="true"]{color:var(--lw-white)}
.dark .cpt-nav-item{color:var(--lw-stone-300)}.dark .cpt-nav-item:hover{background:var(--lw-stone-800)}
.dark .cpt-nav-item[aria-current="true"],.dark .cpt-nav-item[aria-current="true"] em{background:color-mix(in srgb,var(--lw-brand-blue-500) 18%,transparent);color:var(--lw-brand-blue-300)}
.dark .cpt-card{border-color:var(--lw-stone-700)}
.dark .cpt-card-head,.dark .cpt-table th{background:rgb(var(--lw-stone-800-rgb) / .6)}
.dark .cpt-table th,.dark .cpt-sec-head small,.dark .cpt-sec-meta,.dark .cpt-who .cpt-note,.dark .cpt-sub,.dark .cpt-nav-item em,.dark .cpt-empty{color:var(--lw-stone-500)}
.dark .cpt-price{color:var(--lw-stone-100)}.dark .cpt-price.is-low{color:var(--lw-brand-blue-300)}.dark .cpt-price.is-na{color:var(--lw-stone-600)}
.dark .cpt-table tr.is-now td{background:color-mix(in srgb,var(--lw-brand-blue-500) 10%,transparent)}
.dark .cpt-tag.is-now{border-color:var(--lw-brand-blue-300);background:transparent;color:var(--lw-brand-blue-300)}
.dark .cpt-ch{background:color-mix(in srgb,var(--site) 22%,transparent);color:color-mix(in srgb,var(--site) 62%,var(--lw-white))}

@media (max-width:720px){
.cpt-mask{padding:0}
.cpt-window{width:100%;height:100%;border:0;border-radius:0}
.cpt-head{flex-wrap:wrap;padding:16px 16px 10px}
.cpt-search{order:3;width:100%}
.cpt-fx{order:4}
.cpt-bar{flex-wrap:wrap;padding:0 16px 10px}
.cpt-legend{display:none}
.cpt-secs{margin-left:0}
.cpt-body{flex-direction:column}
.cpt-nav{display:flex;flex:none;gap:6px;width:auto;padding:10px 16px;overflow-x:auto;border-right:0;border-bottom:1px solid var(--lw-stone-100)}
.cpt-nav-item{flex:none;width:auto;height:32px;border:1px solid var(--lw-stone-200);border-radius:999px;font-size:12.5px}
.cpt-nav-item em{display:none}
.cpt-main{padding:0 12px 20px}
.cpt-table th,.cpt-table td{padding-left:8px;padding-right:8px}
.cpt-price{width:64px;font-size:12.5px}
.cpt-who .cpt-note{display:none}
.cpt-foot{padding:10px 16px}
.dark .cpt-nav{border-color:var(--lw-stone-800)}.dark .cpt-nav-item{border-color:var(--lw-stone-700)}
}
`;

  const ICONS = {
    toggle: `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2"/>
          <circle cx="12" cy="12" r="3"/>
          <path d="M7 8h.01M17 16h.01"/>
        </svg>`,
    search: `<svg class="cpt-i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
    close: `<svg class="cpt-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  };

  function installStyles() {
    if (document.getElementById("canvas-price-table-style")) return;
    const style = document.createElement("style");
    style.id = "canvas-price-table-style";
    style.textContent = css;
    document.head.appendChild(style);
  }

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const isAdminView = () => globalThis.__lwIsAdmin === true;

  function getFxRate() {
    try {
      const stored = Number.parseFloat(localStorage.getItem(FX_STORAGE_KEY));
      return Number.isFinite(stored) && stored > 0 ? stored : DEFAULT_FX_RATE;
    } catch (_) { return DEFAULT_FX_RATE; }
  }

  function setFxRate(value) {
    const rate = Number.parseFloat(value);
    if (!Number.isFinite(rate) || rate <= 0) return false;
    try { localStorage.setItem(FX_STORAGE_KEY, String(rate)); } catch (_) {}
    window.dispatchEvent(new Event("laowu-fx-rate"));
    return true;
  }

  // Admins see upstream costs; Mart and RH bill in US dollars, shown in yuan at the admin's rate.
  function toCny(value, currency) {
    const amount = Number(value);
    if (value == null || value === "" || !Number.isFinite(amount)) return null;
    return String(currency || "").toUpperCase() === "USD" ? amount * getFxRate() : amount;
  }

  function formatYuan(amount) {
    if (amount == null || !Number.isFinite(amount)) return "待确认";
    // Users see the same neutral unit as their balance; admins see yuan.
    const unit = isAdminView() ? "¥" : (globalThis.__lwUnit || "¥");
    return `${unit}${formatCny(amount)}`;
  }

  function formatCny(amount) {
    // Keep small provider prices such as ¥0.088 readable while avoiding trailing zeroes for
    // normal two-decimal prices. Round first so 1.15 × 10 shows 11.50, not 11.500.
    const rounded = Math.round(amount * 1000) / 1000;
    const decimals = Number(rounded.toFixed(2)) === rounded ? 2 : 3;
    return rounded.toFixed(decimals);
  }

  function installBridge() {
    if (window[BRIDGE_NAME]) return;
    window[BRIDGE_NAME] = { getRows: () => buildPriceRows() };
  }

  // One row per model line on one channel. Image rows carry a price per size, video rows a price per
  // second for each resolution. `match` names the canvas settings that pick this line (固定 / 官方 …).
  function buildPriceRows() {
    const getConfig = window.__vinsenCanvasConfigGetter;
    const calculate = window.__vinsenCanvasPriceCalculator;
    if (typeof getConfig !== "function" || typeof calculate !== "function") return [];
    let config;
    try { config = getConfig(); } catch (_) { return []; }
    const channels = Array.isArray(config?.channels) ? config.channels : [];
    const rows = [];
    // Admins see provider names and upstream costs; users see numbered channels and selling prices.
    const isAdmin = isAdminView();
    const names = isAdmin
      ? { runninghub: "RH", apimart: "Mart", tudou: "Tudou", grsai: "Grsai" }
      : { tudou: "渠道 1", apimart: "渠道 2", grsai: "渠道 3", runninghub: "渠道 4" };
    const order = ["tudou", "apimart", "grsai", "runninghub"];
    channels.slice().sort((a, b) => order.indexOf(a.provider) - order.indexOf(b.provider)).forEach((channel) => {
      const provider = channel.provider;
      // Channels switched off in the admin page are left out; they come back when switched on.
      if (!names[provider] || globalThis.__lwDisabledSites?.has(provider)) return;
      const site = names[provider];
      const currency = isAdmin && ["runninghub", "apimart"].includes(provider) ? "USD" : "CNY";
      const models = Array.isArray(channel.models) ? channel.models : [];
      const priceAt = (model, patch, quality, references) => {
        const requestConfig = { ...config, ...channel, ...patch, channels: [channel], model: `${channel.id}::${model}`, imageModel: `${channel.id}::${model}`, quality, count: 1, channelMode: "local" };
        try { return calculate(requestConfig, references); } catch (_) { return null; }
      };
      const add = (model, label, options = {}) => {
        const { patch = {}, references = false, note = "", thinkingOptions = null, sizes = ["1k", "2k", "4k"], match = {} } = options;
        const basePatch = thinkingOptions?.length ? { ...patch, gptImageQuality: "medium" } : patch;
        const prices = sizes.map((quality) => priceAt(model, basePatch, quality, references));
        let thinkingPrices;
        if (thinkingOptions?.length) {
          thinkingPrices = {};
          for (const option of thinkingOptions) thinkingPrices[option.value] = sizes.map((quality) => priceAt(model, { ...patch, gptImageQuality: option.value }, quality, references));
          // Only offer the choice when it changes the price.
          if (Object.values(thinkingPrices).every((values) => values.every((value, i) => value === prices[i]))) thinkingPrices = undefined;
        }
        const [base, variant = ""] = label.split(" · ");
        const unpriced = prices.every((value) => value == null);
        rows.push({ kind: "image", provider, site, currency, model: base, variant, modelId: model,
          cols: sizes.map((quality) => quality.toUpperCase()), prices,
          thinkingOptions: thinkingPrices ? thinkingOptions : undefined, thinkingPrices,
          note: unpriced ? "按实际用量计费" : note, fullWidthNote: unpriced, match });
      };
      const knownModels = [...new Set(models.map((model) => String(model).replace(/^.*::/, "")))];
      knownModels.forEach((model) => {
        if (["nano-banana-pro-2k", "nano-banana-pro-4k"].includes(model)) return;
        if (model === "nano-banana-3" && provider === "tudou") {
          // 土豆香蕉 3: one flat price per size, no thinking or modes; 8K is a fourth column.
          return add(model, "Nano Banana 3", { sizes: ["1k", "2k", "4k", "8k"] });
        }
        if (model === "nano-banana-3") {
          // Two lines like GPT: 固定 (flat per image, thinking included) for everyone, 官方 for admins.
          const thinking = [{ value: "minimal", label: "Minimal" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }];
          const modes = isAdmin ? [["fixed", "固定"], ["official", "官方"]] : [["fixed", "固定"]];
          modes.forEach(([mode, label]) => add(model, `Nano Banana 3 · ${label}`, {
            patch: { apimartNano3Mode: mode }, sizes: ["1k", "2k", "4k", "8k"],
            thinkingOptions: mode === "official" ? thinking : null, match: { apimartNano3Mode: mode },
          }));
          return;
        }
        if (model === "nano-banana-pro") return add(model, "Nano Banana Pro");
        // Muse Image 2.0 has 1K and 2K only.
        if (model === "muse-image-2") return add(model, "Muse Image 2.0", { sizes: ["1k", "2k"] });
        // Seedream 5.5 (12-29): every reference image is charged on top. Users see the selling price saved in
        // the admin page (spec "image"), admins the upstream cost.
        if (model === "seedream-5.5") {
          const hit = (globalThis.__lwPrices || []).find((p) => p.channel === provider && p.model === "seedream-5-5" && p.spec === "image");
          const ref = isAdmin ? toCny(0.0064, "USD") : hit ? Number(hit.price) : null;
          return add(model, "Seedream 5.5", { note: ref == null ? "参考图每张另收费" : `参考图每张另收 ${formatYuan(ref)}` });
        }
        if (["gpt-image-2", "gpt-image-2.6"].includes(model) && provider === "apimart") {
          const label = model === "gpt-image-2.6" ? "GPT Image 2.6" : "GPT Image 2";
          add(model, `${label} · 固定`, { patch: { gptImageQuality: "fixed" }, match: { gptImageQuality: "fixed" } });
          if (!isAdmin) return;
          return add(model, `${label} · 官方`, { patch: { gptImageQuality: "medium" }, match: { gptImageQuality: "!fixed" } });
        }
        if (model === "gpt-image-2.6" && provider === "tudou") {
          const thinkingOptions = [{ value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }];
          add(model, "GPT Image 2.6 · Flare", { patch: { tudouGpt25Variant: "flare" }, thinkingOptions, match: { tudouGpt25Variant: "flare" } });
          return add(model, "GPT Image 2.6 · Sunburst", { patch: { tudouGpt25Variant: "sunburst" }, thinkingOptions, match: { tudouGpt25Variant: "sunburst" } });
        }
        if (model === "gpt-image-2.6" && provider === "grsai") {
          add(model, "GPT Image 2.6 · Flare", { patch: { tudouGpt25Variant: "flare", size: "1:1" }, match: { tudouGpt25Variant: "flare" } });
          return add(model, "GPT Image 2.6 · Sunburst", { patch: { tudouGpt25Variant: "sunburst", size: "1:1" }, match: { tudouGpt25Variant: "sunburst" } });
        }
        if (["gpt-image-2", "gpt-image-2-all"].includes(model) && ["tudou", "runninghub"].includes(provider)) {
          ["low", "medium", "high"].forEach((quality) => add(model, `GPT Image 2 · ${quality}`, { patch: { gptImageQuality: quality }, note: provider === "runninghub" ? "无参考图" : "", match: { gptImageQuality: quality } }));
          if (provider === "runninghub") add(model, "GPT Image 2 · low", { patch: { gptImageQuality: "low" }, references: true, note: "有参考图", match: { gptImageQuality: "low" } });
          return;
        }
        if (["gpt-image-2", "gpt-image-2-vip"].includes(model) && provider === "grsai") add(model, model === "gpt-image-2-vip" ? "GPT Image 2 VIP" : "GPT Image 2");
      });
      // Mart video: price per second for each resolution.
      const video = provider === "apimart" ? window.__lwMartVideo : null;
      if (video) knownModels.filter((model) => video.models.includes(model)).forEach((model) => {
        const options = video.options(model);
        const seconds = Math.max(1, options.minSeconds);
        // HappyWan Prime 4K HDR (12-18) is one more column after 4K.
        const specs = [...options.resolutions.map((resolution) => ({ resolution })), ...(options.hdr ? [{ resolution: "4k", hdr: true }] : [])];
        const prices = specs.map(({ resolution, hdr }) => {
          let total = null;
          try { total = video.credits({ ...config, ...channel, channels: [channel], model: `${channel.id}::${model}`, videoModel: `${channel.id}::${model}`, vquality: resolution, videoSeconds: seconds, videoDynamicRange: hdr ? "hdr" : "sdr" }); } catch (_) { total = null; }
          return total == null ? null : total / seconds;
        });
        const length = Number.isFinite(options.minSeconds) && Number.isFinite(options.maxSeconds)
          ? (options.minSeconds === options.maxSeconds ? `${options.minSeconds} 秒` : `${options.minSeconds}～${options.maxSeconds} 秒`) : "";
        const extra = Number.isFinite(options.freeImages) ? `参考图超过 ${options.freeImages} 张另收费` : "";
        // HappyWan also charges for the seconds of connected videos; Muse takes them free.
        const input = /happywan/i.test(model) && options.videoRefs ? "连的视频也按秒收" : "";
        rows.push({ kind: "video", provider, site, currency, model: video.label(model), variant: "", modelId: model,
          cols: specs.map(({ resolution, hdr }) => `${video.resolutionLabel(model, resolution)}${hdr ? " HDR" : ""}`), prices,
          note: [length, extra, input].filter(Boolean).join(" · "), match: {} });
      });
      // Audio (2026-12-18): each job of the audio node with how it is charged. Users see the selling
      // price saved in the admin page (none yet = 未开放); admins see the upstream cost.
      if (provider === "apimart") {
        const sell = (model, spec) => {
          const hit = (globalThis.__lwPrices || []).find((p) => p.channel === "apimart" && p.model === model && p.spec === spec);
          return hit ? Number(hit.price) : null;
        };
        const cost = (usd) => (isAdmin ? usd : null);
        const at = (model, spec, usd) => (isAdmin ? cost(usd) : sell(model, spec));
        rows.push({ kind: "audio", provider, site, currency: isAdmin ? "USD" : "CNY", model: "Seed Audio 1.5", variant: "", modelId: "seed-audio-1.5", match: {},
          note: "写台词配音，可连录音或用「我的音色」借声音", items: [
            { label: "配音", unit: "秒", price: at("seed-audio-1.5", "", 0.0025), note: "按实际生成的秒数：先按台词估算扣，做完多退少补" },
            { label: "分轨", unit: "秒", price: at("seed-audio-1.5", "separate", 0.000834), note: "拆出来的每条音轨时长加起来算" },
            { label: "视频翻配", unit: "秒", price: at("seed-audio-1.5", "dubbing", 0.01), note: "按翻配出来的秒数，可带字幕" },
            { label: "提取原文（转文字）", unit: "次", price: at("whisper-1", "", 0.06), note: "一次最长 10 分钟；之后的「翻译」按 AI 对话计费" },
          ] });
      }
    });
    return rows;
  }

  // --- the window -------------------------------------------------------------------------------

  const providerClass = { tudou: "tudou", apimart: "mart", runninghub: "rh", grsai: "grsai" };
  const state = { rows: [], tab: "image", secs: 1, query: "", picked: null, current: null };
  let mask = null;

  function familyOf(row) {
    const known = FAMILIES.find((family) => family.kind === row.kind && family.test.test(row.model));
    if (known) return known;
    const name = String(row.model).split(/\s+/)[0] || row.model;
    return { id: `${row.kind}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, kind: row.kind, name, icon: "" };
  }

  // 480p < 720p < 768P < 1080p < 2K < 4K; image sizes 1K < 2K < 4K < 8K.
  function columnRank(label) {
    const text = String(label).toLowerCase();
    const p = text.match(/(\d+)\s*p\b/);
    if (p) return Number(p[1]);
    const k = text.match(/(\d+)\s*k\b/);
    return k ? Number(k[1]) * 720 : 1e6;
  }

  function columnsOf(rows) {
    const seen = new Map();
    rows.forEach((row) => row.cols.forEach((col) => { if (!seen.has(col.toLowerCase())) seen.set(col.toLowerCase(), col); }));
    return [...seen.values()].sort((a, b) => columnRank(a) - columnRank(b));
  }

  // The row's price for a column: a number, null (offered but not priced) or undefined (not offered).
  function priceIn(row, col, prices = row.prices) {
    const index = row.cols.findIndex((own) => own.toLowerCase() === col.toLowerCase());
    return index < 0 ? undefined : prices[index];
  }

  function matchesQuery(row, family) {
    const query = state.query.trim().toLowerCase();
    if (!query) return true;
    const text = `${family.name} ${row.model} ${row.variant} ${row.site}`.toLowerCase();
    return text.includes(query) || (SEARCH_ALIASES[query] ? text.includes(SEARCH_ALIASES[query]) : false);
  }

  // Families of one kind, each with its models (name → rows), after the search filter.
  function sections(kind) {
    const families = new Map();
    state.rows.forEach((row, id) => {
      if (row.kind !== kind) return;
      const family = familyOf(row);
      if (!matchesQuery(row, family)) return;
      if (!families.has(family.id)) families.set(family.id, { family, models: new Map() });
      const models = families.get(family.id).models;
      if (!models.has(row.model)) models.set(row.model, []);
      models.get(row.model).push({ row, id });
    });
    const rank = (entry) => { const index = FAMILIES.findIndex((family) => family.id === entry.family.id); return index < 0 ? FAMILIES.length : index; };
    return [...families.values()].sort((a, b) => rank(a) - rank(b));
  }

  // The model the canvas is using now: a selected video node's panel names its model; image models
  // come from the canvas settings, down to the line (固定 / 官方, Flare / Sunburst).
  function findCurrent(rows) {
    let config = null;
    try { config = window.__vinsenCanvasConfigGetter?.() || null; } catch (_) {}
    if (!config) return null;
    const provider = String(config.provider || "");
    const norm = (text) => String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
    const label = norm(document.querySelector(".canvas-generation-panel .canvas-model-select")?.textContent);
    const own = rows.filter((row) => row.provider === provider);
    const video = label ? own.find((row) => row.kind === "video" && norm(row.model) === label) : null;
    if (video) return video;
    const modelId = String(config.imageModel || config.model || "").replace(/^.*::/, "");
    const wanted = (row) => Object.entries(row.match || {}).every(([key, want]) => (String(want).startsWith("!") ? config[key] !== want.slice(1) : config[key] === want));
    const images = own.filter((row) => row.kind === "image" && row.modelId === modelId);
    return images.find(wanted) || images[0] || null;
  }

  function chip(row) {
    return `<span class="cpt-ch provider-${providerClass[row.provider] || "other"}">${esc(row.site)}</span>`;
  }

  function channelNote(provider) {
    const notes = { tudou: "推荐 · 性价比高", apimart: "便宜", grsai: "备用", runninghub: "最稳定 · 价格较高" };
    const advantages = { RH: "快速稳定", Mart: "价格便宜", Tudou: "经济实惠", Grsai: "备选一" };
    const adminNames = { runninghub: "RH", apimart: "Mart", tudou: "Tudou", grsai: "Grsai" };
    return isAdminView() ? advantages[adminNames[provider]] || "" : notes[provider] || "";
  }

  const tags = (model, isNow) => `${NEW_MODELS.includes(model) ? '<span class="cpt-tag is-new">新</span>' : ""}${isNow ? '<span class="cpt-tag is-now">正在用</span>' : ""}`;

  // `amount` is already in yuan; undefined means the model does not offer this size.
  function priceCell(amount, low) {
    if (amount === undefined) return '<td class="cpt-price is-na">—</td>';
    return `<td class="cpt-price${low ? " is-low" : ""}">${esc(formatYuan(amount))}</td>`;
  }

  // Cheapest price in each column (in yuan), marked blue. Not marked when there is nothing to compare.
  function lowestPerColumn(entries, cols) {
    if (entries.length < 2) return cols.map(() => null);
    return cols.map((col) => {
      const values = entries.map(({ row }) => toCny(priceIn(row, col, shownPrices(row)), row.currency)).filter((value) => value != null);
      if (values.length < 2) return null;
      const min = Math.min(...values);
      return values.every((value) => Math.abs(value - min) < 1e-9) ? null : min;
    });
  }

  const shownPrices = (row) => (row.thinkingPrices ? row.thinkingPrices[row.thinkingChoice || "medium"] || row.prices : row.prices);

  function imageCard(model, entries) {
    const cols = columnsOf(entries.map(({ row }) => row));
    const lows = lowestPerColumn(entries, cols);
    const isNow = entries.some(({ row }) => row === state.current);
    const body = entries.map(({ row, id }) => {
      const choice = row.thinkingChoice || "medium";
      const thinking = row.thinkingOptions && row.thinkingPrices
        ? `<select class="cpt-thinking" data-row="${id}" aria-label="${esc(`${row.model} ${row.variant} 思考程度`)}">${row.thinkingOptions.map((option) => `<option value="${esc(option.value)}"${option.value === choice ? " selected" : ""}>${esc(option.label)}</option>`).join("")}</select>` : "";
      const note = channelNote(row.provider);
      const who = `<div class="cpt-who">${chip(row)}${row.variant ? `<span class="cpt-var">${esc(row.variant)}</span>` : ""}${thinking}${note ? `<span class="cpt-note">${esc(note)}</span>` : ""}</div>${row.note && !row.fullWidthNote ? `<span class="cpt-sub">${esc(row.note)}</span>` : ""}`;
      const cells = row.fullWidthNote
        ? `<td class="cpt-wide-note" colspan="${cols.length}">${esc(row.note)}</td>`
        : cols.map((col, i) => {
          const value = priceIn(row, col, shownPrices(row));
          if (value === undefined) return priceCell(undefined, false);
          const amount = toCny(value, row.currency);
          return priceCell(amount, lows[i] != null && amount != null && Math.abs(amount - lows[i]) < 1e-9);
        }).join("");
      return `<tr class="${row === state.current ? "is-now" : ""}"><td>${who}</td>${cells}</tr>`;
    }).join("");
    return `<div class="cpt-card">
      <div class="cpt-card-head"><strong>${esc(model)}</strong>${tags(model, isNow)}</div>
      <table class="cpt-table"><thead><tr><th>渠道</th>${cols.map((col) => `<th>${esc(col)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>
    </div>`;
  }

  // Audio: one card, a row per job with its unit (每秒 / 每次) and how it is charged.
  function audioCard(entries) {
    return entries.map(({ row }) => {
      const body = row.items.map((item) => {
        const amount = item.price == null ? null : toCny(item.price, row.currency);
        const price = amount == null ? '<td class="cpt-price is-na">未开放</td>' : `<td class="cpt-price">${esc(formatYuan(amount))}<span class="cpt-unit">/${esc(item.unit)}</span></td>`;
        return `<tr><td><div class="cpt-who"><span class="cpt-var">${esc(item.label)}</span></div></td>${price}<td class="cpt-wide-note">${esc(item.note)}</td></tr>`;
      }).join("");
      return `<div class="cpt-card"><div class="cpt-card-head"><strong>${esc(row.model)}</strong>${chip(row)}${tags(row.model, false)}</div>${row.note ? `<p class="cpt-card-note">${esc(row.note)}</p>` : ""}
        <table class="cpt-table"><thead><tr><th>功能</th><th>价格</th><th>怎么算</th></tr></thead><tbody>${body}</tbody></table></div>`;
    }).join("");
  }

  // Video: one table per family, a row per model. Prices per second, or for 5 / 10 seconds.
  function videoCard(entries, oneChannel) {
    const cols = columnsOf(entries.map(({ row }) => row));
    const body = entries.map(({ row }) => {
      const isNow = row === state.current;
      const cells = cols.map((col) => {
        const value = priceIn(row, col);
        if (value === undefined) return priceCell(undefined, false);
        const amount = toCny(value, row.currency);
        return priceCell(amount == null ? null : amount * state.secs, false);
      }).join("");
      return `<tr class="${isNow ? "is-now" : ""}"><td><div class="cpt-who"><span class="cpt-var">${esc(row.model)}</span>${oneChannel ? "" : chip(row)}${tags(row.model, isNow)}</div>${row.note ? `<span class="cpt-sub">${esc(row.note)}</span>` : ""}</td>${cells}</tr>`;
    }).join("");
    return `<div class="cpt-card"><table class="cpt-table"><thead><tr><th>模型</th>${cols.map((col) => `<th>${esc(col)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function sectionHtml(kind, { family, models }) {
    const entries = [...models.values()].flat();
    let meta;
    let cards;
    if (kind === "image") {
      meta = "每张价格";
      cards = [...models].map(([model, list]) => imageCard(model, list)).join("");
    } else if (kind === "audio") {
      meta = "按秒或按次";
      cards = audioCard(entries);
    } else {
      const oneChannel = new Set(entries.map(({ row }) => row.provider)).size === 1;
      meta = `${oneChannel ? chip(entries[0].row) : ""}${state.secs === 1 ? "每秒价格" : `生成 ${state.secs} 秒的价格`}`;
      cards = videoCard(entries, oneChannel);
    }
    const icon = family.icon ? `<img src="./icons/${esc(family.icon)}" alt="">` : "";
    return `<section class="cpt-sec" data-family="${esc(family.id)}">
      <div class="cpt-sec-head">${icon}<h3>${esc(family.name)}</h3><small>${models.size} 个</small><span class="cpt-sec-meta">${meta}</span></div>${cards}</section>`;
  }

  function ensureWindow() {
    if (mask) return mask;
    mask = document.createElement("div");
    mask.className = "cpt-mask";
    mask.hidden = true;
    mask.innerHTML = `<div class="cpt-window" role="dialog" aria-modal="true" aria-labelledby="cpt-title" tabindex="-1">
      <div class="cpt-head">
        <div class="cpt-title"><h2 id="cpt-title"></h2><p></p></div>
        <div class="cpt-fx" hidden></div>
        <label class="cpt-search">${ICONS.search}<input type="search" placeholder="搜索模型，比如 香蕉、可灵" aria-label="搜索模型" autocomplete="off"></label>
        <button type="button" class="cpt-close" aria-label="关闭价格表">${ICONS.close}</button>
      </div>
      <div class="cpt-bar"><div class="cpt-tabs" role="tablist"></div><div class="cpt-bar-right"></div></div>
      <div class="cpt-body"><nav class="cpt-nav" aria-label="模型分类"></nav><div class="cpt-main"></div></div>
      <div class="cpt-foot"></div>
    </div>`;
    const win = mask.firstElementChild;
    const main = mask.querySelector(".cpt-main");
    // Keys, wheel and presses inside the window stay here, so typing in the search box never
    // reaches canvas shortcuts (Delete, letters) and scrolling the list never zooms the canvas.
    ["keydown", "keyup", "keypress", "wheel", "pointerdown", "mousedown", "touchstart", "contextmenu", "copy", "paste", "cut"].forEach((type) => mask.addEventListener(type, (event) => {
      if (type === "keydown" && event.key === "Escape") { event.preventDefault(); closeTable(); }
      event.stopPropagation();
    }, { passive: type === "wheel" || type === "touchstart" }));
    mask.addEventListener("click", (event) => {
      event.stopPropagation();
      if (event.target === mask) return closeTable();
      const target = event.target.closest("button");
      if (!target || !win.contains(target)) return;
      if (target.classList.contains("cpt-close")) return closeTable();
      if (target.dataset.tab) { state.tab = target.dataset.tab; state.picked = null; renderContent(); }
      else if (target.dataset.secs) { state.secs = Number(target.dataset.secs); renderContent({ keepScroll: true }); }
      else if (target.dataset.go) jumpTo(target.dataset.go);
      else if (target.dataset.fxApply) applyFx();
    });
    mask.addEventListener("change", (event) => {
      const select = event.target.closest(".cpt-thinking");
      if (!select) return;
      const row = state.rows[Number(select.dataset.row)];
      if (row) row.thinkingChoice = select.value;
      renderContent({ keepScroll: true });
    });
    mask.querySelector(".cpt-search input").addEventListener("input", (event) => {
      state.query = event.target.value;
      // Show the other tab when the search only finds models there.
      if (state.query.trim() && !sections(state.tab).length) {
        const other = ["image", "video", "audio"].find((kind) => kind !== state.tab && sections(kind).length);
        if (other) state.tab = other;
      }
      state.picked = null;
      renderContent();
    });
    main.addEventListener("scroll", syncNav, { passive: true });
    ["wheel", "touchmove"].forEach((type) => main.addEventListener(type, () => { state.picked = null; }, { passive: true }));
    document.body.appendChild(mask);
    return mask;
  }

  function applyFx() {
    const input = mask?.querySelector(".cpt-fx input");
    if (!input) return;
    if (setFxRate(input.value)) { renderHead(); renderContent({ keepScroll: true }); }
    else input.value = String(getFxRate());
  }

  function renderHead() {
    const admin = isAdminView();
    mask.querySelector("#cpt-title").textContent = admin ? "模型价格（人民币）" : "模型价格";
    mask.querySelector(".cpt-title p").textContent = admin
      ? `管理员看到的是原价（上游成本）；人民币 = 美元 × 汇率（当前 1 USD = ¥${getFxRate()}），表内只显示人民币；客户价在管理后台设置。`
      : "生成时按下表从余额扣除；生成失败一般会自动退回，没有退回的请联系管理员。";
    const fx = mask.querySelector(".cpt-fx");
    fx.hidden = !admin;
    fx.replaceChildren();
    if (!admin) return;
    fx.append("美元汇率");
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0.01";
    input.step = "0.01";
    input.inputMode = "decimal";
    input.value = String(getFxRate());
    input.setAttribute("aria-label", "美元兑人民币汇率");
    input.addEventListener("keydown", (event) => { if (event.key === "Enter") applyFx(); });
    const apply = document.createElement("button");
    apply.type = "button";
    apply.dataset.fxApply = "1";
    apply.textContent = "应用";
    fx.append(input, apply);
  }

  function renderContent({ keepScroll = false, scrollTo = null } = {}) {
    const main = mask.querySelector(".cpt-main");
    const top = main.scrollTop;
    const image = sections("image");
    const video = sections("video");
    const audio = sections("audio");
    const count = (list) => list.reduce((sum, entry) => sum + entry.models.size, 0);
    mask.querySelector(".cpt-tabs").innerHTML = [["image", "图片", count(image)], ["video", "视频", count(video)], ["audio", "音频", count(audio)]]
      .map(([key, label, total]) => `<button type="button" class="cpt-tab" role="tab" data-tab="${key}" aria-selected="${state.tab === key}">${label}<b>${total}</b></button>`).join("");
    const right = mask.querySelector(".cpt-bar-right");
    if (state.tab === "video") {
      right.className = "cpt-bar-right cpt-secs";
      right.innerHTML = `按<div class="cpt-seg">${SECONDS.map((secs) => `<button type="button" data-secs="${secs}" aria-pressed="${state.secs === secs}">${secs === 1 ? "每秒" : `${secs} 秒`}</button>`).join("")}</div>算`;
    } else {
      // Which channel is which: only the channels that are switched on.
      const providers = [...new Set(state.rows.map((row) => row.provider))];
      right.className = "cpt-bar-right cpt-legend";
      right.innerHTML = providers.map((provider) => `<span>${chip(state.rows.find((row) => row.provider === provider))}${esc(channelNote(provider))}</span>`).join("");
    }
    const list = state.tab === "image" ? image : state.tab === "audio" ? audio : video;
    mask.querySelector(".cpt-nav").innerHTML = list.map(({ family, models }, index) => `<button type="button" class="cpt-nav-item" data-go="${esc(family.id)}" aria-current="${index === 0}">${family.icon ? `<img src="./icons/${esc(family.icon)}" alt="">` : ""}<span>${esc(family.name)}</span><em>${models.size}</em></button>`).join("");
    main.innerHTML = list.length
      ? list.map((entry) => sectionHtml(state.tab, entry)).join("")
      : `<div class="cpt-empty">${state.rows.length ? `没有找到「${esc(state.query.trim())}」` : "暂无可读取的模型价格"}</div>`;
    const unit = isAdminView() ? "单位 ¥（人民币）" : `单位 ${esc(globalThis.__lwUnit || "¥")}，和余额一样`;
    mask.querySelector(".cpt-foot").innerHTML = `<span class="cpt-key"><span class="cpt-dot"></span>蓝色 = 同一档里最便宜</span><span>${unit}</span><span>视频按秒计费，参考图超出部分另收</span>`;
    if (scrollTo) jumpTo(scrollTo);
    else { main.scrollTop = keepScroll ? top : 0; syncNav(); }
  }

  function jumpTo(familyId) {
    const main = mask.querySelector(".cpt-main");
    const section = [...main.querySelectorAll(".cpt-sec")].find((item) => item.dataset.family === familyId);
    if (!section) return;
    state.picked = familyId;
    main.scrollTop += section.getBoundingClientRect().top - main.getBoundingClientRect().top;
    syncNav();
  }

  // Light up the family being read. Near the bottom the last families cannot reach the top, so keep
  // the one just clicked (or light the last one).
  function syncNav() {
    if (!mask) return;
    const main = mask.querySelector(".cpt-main");
    const all = [...main.querySelectorAll(".cpt-sec")];
    if (!all.length) return;
    const mainTop = main.getBoundingClientRect().top;
    let current = all[0].dataset.family;
    all.forEach((section) => { if (section.getBoundingClientRect().top <= mainTop + 30) current = section.dataset.family; });
    const picked = state.picked && all.find((section) => section.dataset.family === state.picked);
    if (main.scrollTop + main.clientHeight >= main.scrollHeight - 2) current = picked ? state.picked : all[all.length - 1].dataset.family;
    else if (picked && Math.abs(picked.getBoundingClientRect().top - mainTop) < 40) current = state.picked;
    mask.querySelectorAll(".cpt-nav-item").forEach((item) => item.setAttribute("aria-current", String(item.dataset.go === current)));
  }

  function openTable() {
    ensureWindow();
    state.rows = buildPriceRows();
    state.current = findCurrent(state.rows);
    state.tab = state.current?.kind || "image";
    state.query = "";
    state.picked = null;
    mask.querySelector(".cpt-search input").value = "";
    mask.hidden = false;
    document.querySelector(".canvas-price-table-toggle")?.setAttribute("aria-expanded", "true");
    renderHead();
    renderContent({ scrollTo: state.current ? familyOf(state.current).id : null });
    mask.firstElementChild.focus({ preventScroll: true });
  }

  function closeTable() {
    if (!mask || mask.hidden) return;
    mask.hidden = true;
    const toggle = document.querySelector(".canvas-price-table-toggle");
    toggle?.setAttribute("aria-expanded", "false");
    toggle?.focus({ preventScroll: true });
  }

  const isOpen = () => !!mask && !mask.hidden;

  function attach() {
    const existing = document.querySelector(".canvas-price-table-host");
    const siteButton = document.querySelector(".canvas-site-switch-button");
    const shell = siteButton?.parentElement;
    if (!shell) return;
    shell.classList.add("canvas-price-table-shell");
    const host = existing || document.createElement("div");
    if (!existing) {
      host.className = "canvas-price-table-host";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "canvas-price-table-toggle";
      toggle.setAttribute("aria-label", "打开模型价格表");
      toggle.setAttribute("aria-haspopup", "dialog");
      toggle.title = "模型价格";
      toggle.innerHTML = ICONS.toggle;
      toggle.setAttribute("aria-expanded", "false");
      toggle.addEventListener("click", () => (isOpen() ? closeTable() : openTable()));
      host.append(toggle);
      ["pointerdown", "mousedown", "wheel"].forEach((event) => host.addEventListener(event, (e) => e.stopPropagation()));
    }
    // Keep the price button in the toolbar's existing empty cell. The native divider before the zoom
    // value is the cell's left edge. This function is called by a subtree MutationObserver, so the
    // DOM operations must be idempotent; removing and reinserting the divider on every callback would
    // create an endless observer loop and freeze project creation/import.
    const dividers = Array.from(shell.querySelectorAll(".canvas-price-table-divider"));
    const getDivider = (side) => {
      let divider = shell.querySelector(`.canvas-price-table-divider[data-price-table-divider="${side}"]`);
      if (!divider) {
        divider = document.createElement("span");
        divider.className = "canvas-price-table-divider";
        divider.dataset.priceTableDivider = side;
        divider.setAttribute("aria-hidden", "true");
      }
      return divider;
    };
    const dividerAfter = getDivider("after");
    dividers.filter((element) => element !== dividerAfter).forEach((element) => element.remove());
    const toolbarEnd = shell.lastElementChild;
    if (host.parentElement !== shell || host.nextElementSibling !== dividerAfter) shell.insertBefore(host, toolbarEnd);
    if (dividerAfter.parentElement !== shell || dividerAfter.previousElementSibling !== host) shell.insertBefore(dividerAfter, toolbarEnd);
  }

  function boot() {
    installStyles();
    installBridge();
    attach();
    // Coalesce bursts of DOM changes (node creation, streaming output, project import) into at most
    // one attach() per animation frame.
    let attachFrame = null;
    const scheduleAttach = () => {
      if (attachFrame !== null) return;
      attachFrame = requestAnimationFrame(() => {
        attachFrame = null;
        attach();
      });
    };
    const observer = new MutationObserver((records) => {
      // The window redrawing itself is not a toolbar change.
      if (mask && records.every((record) => mask.contains(record.target))) return;
      scheduleAttach();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", scheduleAttach, { passive: true });
    // Selling prices loaded, a channel switched on or off, or the role became known: redraw an open window.
    ["lw-prices-loaded", "laowu-role", "vinsen-price-change"].forEach((type) => window.addEventListener(type, () => {
      if (!isOpen() || document.hidden) return;
      state.rows = buildPriceRows();
      state.current = findCurrent(state.rows);
      renderHead();
      renderContent({ keepScroll: true });
    }));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
