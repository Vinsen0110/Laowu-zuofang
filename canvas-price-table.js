/* Canvas price table. The app bundle can provide live rows through
 * window.__vinsenPriceBridge; this module only owns presentation. */
(function () {
  "use strict";

  const DEFAULT_FX_RATE = 6.7;
  const FX_STORAGE_KEY = "vinsen-canvas-price-fx-rate";
  const BRIDGE_NAME = "__vinsenPriceBridge";


  const css = `
.canvas-price-table-shell{overflow:visible !important}.canvas-price-table-divider{display:inline-block;width:1px;height:24px;flex:0 0 auto;margin:0 4px;background:var(--canvas-price-table-divider,rgb(var(--lw-slate-400-rgb) / .32))}
.canvas-price-table-host{position:relative;z-index:51;display:inline-flex;flex:0 0 auto;align-items:center;pointer-events:auto;font-family:inherit}
.canvas-price-table-toggle{display:grid;width:36px;min-width:36px;height:36px;place-items:center;padding:0;border:0;border-radius:999px;background:transparent;color:var(--lw-indigo-900);cursor:pointer;transition:background-color .15s,color .15s}
.canvas-price-table-toggle:hover{background:rgb(var(--lw-indigo-500-rgb) / .12);color:var(--lw-indigo-700)}
.canvas-price-table-toggle svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.8}
.canvas-price-table-panel{position:absolute;left:0;bottom:calc(100% + 10px);display:none;width:min(500px,calc(100vw - 24px));max-height:min(72vh,620px);overflow:auto;padding:14px;border:1px solid rgb(var(--lw-slate-400-rgb) / .32);border-radius:16px;background:rgb(var(--lw-white-rgb) / .98);color:var(--lw-stone-800);box-shadow:0 18px 50px rgb(var(--lw-slate-900-rgb) / .18);backdrop-filter:blur(14px)}
.canvas-price-table-host.is-open .canvas-price-table-panel{display:block}
.canvas-price-table-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:2px;font-size:14px;font-weight:800;letter-spacing:.01em}.canvas-price-table-subtitle{margin-bottom:12px;color:var(--lw-stone-500);font-size:10px;line-height:1.4}.canvas-price-table-fx{display:flex;align-items:center;gap:6px;white-space:nowrap;color:var(--lw-stone-600);font-size:10px;font-weight:600}.canvas-price-table-fx input{width:48px;height:25px;padding:0 6px;border:1px solid rgb(var(--lw-indigo-500-rgb) / .35);border-radius:7px;background:var(--lw-white);color:var(--lw-stone-800);text-align:right;font:600 11px inherit}.canvas-price-table-fx button{height:25px;padding:0 7px;border:0;border-radius:7px;background:var(--lw-indigo-50);color:var(--lw-indigo-700);font:700 10px inherit;cursor:pointer}.canvas-price-table-fx button:hover{background:var(--lw-indigo-100)}
.canvas-price-table-group{margin-top:11px;overflow:hidden;border:1px solid rgb(var(--lw-slate-400-rgb) / .25);border-radius:12px;background:rgb(var(--lw-slate-50-rgb) / .66)}.canvas-price-table-group-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:linear-gradient(90deg,rgb(var(--lw-indigo-50-rgb) / .92),rgb(var(--lw-slate-50-rgb) / .72));color:var(--lw-indigo-800);font-size:11px;font-weight:800}.canvas-price-table-group.provider-rh .canvas-price-table-group-head{background:linear-gradient(90deg,var(--lw-blue-50),var(--lw-slate-50));color:var(--lw-blue-700)}.canvas-price-table-group.provider-mart .canvas-price-table-group-head{background:linear-gradient(90deg,var(--lw-violet-50),var(--lw-neutral-50));color:var(--lw-violet-700)}.canvas-price-table-group.provider-tudou .canvas-price-table-group-head{background:linear-gradient(90deg,var(--lw-emerald-50),var(--lw-teal-50));color:var(--lw-emerald-700)}.canvas-price-table-group.provider-grsai .canvas-price-table-group-head{background:linear-gradient(90deg,var(--lw-rose-50),var(--lw-orange-50));color:var(--lw-rose-700)}.canvas-price-table-count{color:var(--lw-stone-500);font-size:10px;font-weight:500}.canvas-price-table-grid{display:grid;grid-template-columns:minmax(0,1fr) repeat(3,54px);gap:7px;align-items:center}.canvas-price-table-grid-head{padding:7px 10px 5px;color:var(--lw-stone-400);font-size:9px;font-weight:700;text-align:right;text-transform:uppercase}.canvas-price-table-grid-head:first-child{text-align:left}.canvas-price-table-row{padding:8px 10px;border-top:1px solid rgb(var(--lw-slate-400-rgb) / .18);font-size:11px;line-height:1.3}.canvas-price-table-name{min-width:0}.canvas-price-table-model{display:inline-block;max-width:calc(100% - 4px);overflow:hidden;font-weight:700;text-overflow:ellipsis;white-space:nowrap;vertical-align:middle}.canvas-price-table-thinking-select{margin-left:5px;height:20px;max-width:84px;padding:0 3px;border:1px solid rgb(var(--lw-indigo-500-rgb) / .3);border-radius:5px;background:var(--lw-white);color:var(--lw-indigo-700);font:600 9px inherit;vertical-align:middle}.canvas-price-table-quality{display:block;color:var(--lw-stone-500);font-size:9px}.canvas-price-table-value{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-size:10px;font-weight:700;color:var(--lw-stone-800)}.canvas-price-table-wide-note{grid-column:2 / span 3;color:var(--lw-stone-500);font-size:10px;text-align:center;white-space:nowrap}.canvas-price-table-note{display:block;color:var(--lw-stone-400);font-size:9px;font-weight:500}.canvas-price-table-empty{padding:14px 4px;color:var(--lw-stone-500);font-size:11px;text-align:center}.dark .canvas-price-table-divider{--canvas-price-table-divider:rgb(var(--lw-stone-500-rgb) / .5)}.dark .canvas-price-table-toggle{color:var(--lw-indigo-200)}.dark .canvas-price-table-toggle:hover{background:rgb(var(--lw-indigo-500-rgb) / .2);color:var(--lw-indigo-100)}.dark .canvas-price-table-panel{background:rgb(var(--lw-stone-900-rgb) / .98);border-color:var(--lw-stone-700);color:var(--lw-stone-100)}.dark .canvas-price-table-subtitle,.dark .canvas-price-table-quality,.dark .canvas-price-table-count{color:var(--lw-stone-400)}.dark .canvas-price-table-fx{color:var(--lw-stone-300)}.dark .canvas-price-table-fx input{background:var(--lw-stone-800);border-color:var(--lw-indigo-500);color:var(--lw-stone-100)}.dark .canvas-price-table-fx button{background:var(--lw-indigo-900);color:var(--lw-indigo-100)}.dark .canvas-price-table-group{border-color:var(--lw-stone-700);background:rgb(var(--lw-stone-800-rgb) / .5)}.dark .canvas-price-table-group-head{background:linear-gradient(90deg,rgb(var(--lw-indigo-900-rgb) / .55),rgb(var(--lw-stone-800-rgb) / .5));color:var(--lw-indigo-200)}.dark .canvas-price-table-grid-head{color:var(--lw-stone-500)}.dark .canvas-price-table-row{border-color:rgb(var(--lw-stone-500-rgb) / .35)}.dark .canvas-price-table-value{color:var(--lw-stone-100)}.dark .canvas-price-table-empty{color:var(--lw-stone-400)}
.canvas-price-table-video-prices{grid-column:2 / span 3;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px 12px}.canvas-price-table-video-prices>span{display:inline-flex;align-items:baseline;gap:5px;white-space:nowrap}.canvas-price-table-video-res{color:var(--lw-stone-500);font-size:9.5px}.canvas-price-table-video-prices b{font-size:10px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--lw-stone-800)}.dark .canvas-price-table-video-prices b{color:var(--lw-stone-100)}.dark .canvas-price-table-video-res{color:var(--lw-stone-400)}
@media(max-width:767px){.canvas-price-table-panel{width:calc(100vw - 16px);max-height:58vh}.canvas-price-table-grid{grid-template-columns:minmax(0,1fr) repeat(3,48px);gap:4px}}
.dark .canvas-price-table-group.provider-rh .canvas-price-table-group-head{background:linear-gradient(90deg,rgb(var(--lw-blue-700-rgb) / .38),rgb(var(--lw-stone-800-rgb) / .5));color:var(--lw-blue-300)}.dark .canvas-price-table-group.provider-mart .canvas-price-table-group-head{background:linear-gradient(90deg,rgb(var(--lw-violet-700-rgb) / .38),rgb(var(--lw-stone-800-rgb) / .5));color:var(--lw-violet-300)}.dark .canvas-price-table-group.provider-tudou .canvas-price-table-group-head{background:linear-gradient(90deg,rgb(var(--lw-emerald-700-rgb) / .38),rgb(var(--lw-stone-800-rgb) / .5));color:var(--lw-emerald-300)}.dark .canvas-price-table-group.provider-grsai .canvas-price-table-group-head{background:linear-gradient(90deg,rgb(var(--lw-rose-700-rgb) / .38),rgb(var(--lw-stone-800-rgb) / .5));color:var(--lw-rose-300)}.dark .canvas-price-table-thinking-select{border-color:rgb(var(--lw-indigo-500-rgb) / .45);background:var(--lw-stone-800);color:var(--lw-indigo-200)}
`;

  function installStyles() {
    if (document.getElementById("canvas-price-table-style")) return;
    const style = document.createElement("style");
    style.id = "canvas-price-table-style";
    style.textContent = css;
    document.head.appendChild(style);
  }

  function bridgeSnapshot() {
    const bridge = window[BRIDGE_NAME];
    if (!bridge) return {};
    try {
      const snapshot = typeof bridge.getSnapshot === "function" ? bridge.getSnapshot() : bridge.snapshot;
      return snapshot && typeof snapshot === "object" ? snapshot : {};
    } catch (_) { return {}; }
  }

  function bridgeRows() {
    const bridge = window[BRIDGE_NAME];
    if (!bridge) return null;
    try {
      const rows = typeof bridge.getRows === "function" ? bridge.getRows() : bridge.rows;
      return Array.isArray(rows) && rows.length ? rows : null;
    } catch (_) { return null; }
  }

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
    return true;
  }

  function formatPrice(row, quality) {
    const prices = row?.priceByQuality && typeof row.priceByQuality === "object" ? row.priceByQuality : null;
    const value = prices ? (prices[quality] ?? prices[String(quality).toLowerCase()]) : row?.price;
    return formatAmount(value, row?.currency);
  }

  function formatAmount(value, currency) {
    if (value == null || value === "") return "待确认";
    if (value === "不支持") return value;
    const amount = Number(value);
    if (!Number.isFinite(amount)) return "待确认";
    if (String(currency || "").toUpperCase() === "USD") {
      const cny = amount * getFxRate();
      return `¥${formatCny(cny)}`;
    }
    // Keep the normal two-decimal display, but retain a third decimal when
    // the live provider price contains one (for example Tudou's ¥0.088).
    // Users see the same neutral unit as their balance; admins see yuan.
    const unit = globalThis.__lwIsAdmin === true ? "¥" : (globalThis.__lwUnit || "¥");
    return `${unit}${formatCny(amount)}`;
  }

  function formatCny(amount) {
    // Keep small provider prices such as ¥0.088 readable while avoiding
    // trailing zeroes for normal two-decimal prices.
    const decimals = Number(amount.toFixed(2)) === amount ? 2 : 3;
    return amount.toFixed(decimals);
  }

  function normalizeRow(row) {
    if (!row || typeof row !== "object") return null;
    return {
      site: String(row.site || row.providerName || row.provider || "").trim() || "当前站点",
      providerId: String(row.providerId || ""),
      model: String(row.modelLabel || row.model || "").trim() || "当前模型",
      quality: String(row.qualityLabel || row.quality || row.resolution || "单张").trim(),
      price: row.price ?? row.amount ?? null,
      currency: String(row.currency || (row.usd != null ? "USD" : "CNY")).toUpperCase(),
      priceByQuality: row.priceByQuality,
      note: row.note || row.hint || "",
      fullWidthNote: row.fullWidthNote === true,
      thinkingOptions: Array.isArray(row.thinkingOptions) ? row.thinkingOptions : undefined,
      thinkingPrices: row.thinkingPrices && typeof row.thinkingPrices === "object" ? row.thinkingPrices : undefined,
      videoPrices: Array.isArray(row.videoPrices) ? row.videoPrices : undefined,
    };
  }

  function currentRow(snapshot) {
    if (!snapshot || snapshot.price == null) return null;
    return normalizeRow({
      site: snapshot.site || snapshot.providerName || snapshot.provider,
      model: snapshot.modelLabel || snapshot.model,
      quality: snapshot.qualityLabel || snapshot.quality || snapshot.resolution,
      price: snapshot.price,
      currency: snapshot.currency,
      note: snapshot.count > 1 ? `单张价格 × ${snapshot.count} 张` : "当前配置",
    });
  }

  function installBridge() {
    // The bundle exposes the same calculator used by the Generate button. The
    // presentation module reads the live model catalog, while this snapshot keeps
    // the currently selected canvas configuration visible when the table opens.
    if (window[BRIDGE_NAME]) return;
    window[BRIDGE_NAME] = {
      getRows: () => {
        const rows = buildPriceRows();
        return rows;
      },
      getSnapshot: () => {
        const getConfig = window.__vinsenCanvasConfigGetter;
        const calculate = window.__vinsenCanvasPriceCalculator;
        if (typeof getConfig !== "function" || typeof calculate !== "function") return {};
        let config;
        try { config = getConfig(); } catch (_) { return {}; }
        if (!config || typeof config !== "object") return {};
        const model = config.imageModel || config.model;
        if (!model) return {};
        let price;
        try { price = calculate({ ...config, model, count: 1 }); } catch (_) { return {}; }
        if (price == null) return {};
        const provider = String(config.provider || "").toLowerCase();
        const baseUrl = String(config.baseUrl || "").toLowerCase();
        const site = provider === "runninghub" || baseUrl.includes("runninghub.ai") ? "RH"
          : provider === "apimart" || baseUrl.includes("apimart.ai") ? "Mart"
          : provider === "tudou" || baseUrl.includes("ai-tudou.net") ? "Tudou"
          : provider === "grsai" || baseUrl.includes("grsai.com") ? "Grsai" : "当前站点";
        const currency = ["Tudou", "Grsai"].includes(site) ? "CNY" : "USD";
        return {
          site,
          model: String(model).replace(/^.*::/, ""),
          quality: config.quality || config.gptImageQuality || "当前配置",
          price,
          currency,
          count: 1,
          note: "当前画布配置",
        };
      },
    };
  }

  function buildPriceRows() {
    const getConfig = window.__vinsenCanvasConfigGetter;
    const calculate = window.__vinsenCanvasPriceCalculator;
    if (typeof getConfig !== "function" || typeof calculate !== "function") return [];
    let config;
    try { config = getConfig(); } catch (_) { return []; }
    const channels = Array.isArray(config?.channels) ? config.channels : [];
    const rows = [];
    // Admins see provider names and upstream costs; users see numbered channels and selling prices.
    const isAdmin = globalThis.__lwIsAdmin === true;
    const names = isAdmin
      ? { runninghub: "RH", apimart: "Mart", tudou: "Tudou", grsai: "Grsai" }
      : { tudou: "渠道 1", apimart: "渠道 2", runninghub: "渠道 3", grsai: "渠道 4" };
    const order = ["tudou", "apimart", "runninghub", "grsai"];
    const resolutions = ["1k", "2k", "4k"];
    channels.slice().sort((a, b) => order.indexOf(a.provider) - order.indexOf(b.provider)).forEach((channel) => {
      const provider = channel.provider;
      if (!names[provider] || globalThis.__lwDisabledSites?.has(provider)) return;
      const site = names[provider];
      const currency = isAdmin && ["runninghub", "apimart"].includes(provider) ? "USD" : "CNY";
      const models = Array.isArray(channel.models) ? channel.models : [];
      const add = (model, modelLabel, patch = {}, references = false, note = "", thinkingOptions = null) => {
        const basePatch = thinkingOptions?.length ? { ...patch, gptImageQuality: "medium" } : patch;
        const priceByQuality = {};
        resolutions.forEach((quality) => {
          const requestConfig = { ...config, ...channel, ...basePatch, channels: [channel], model: `${channel.id}::${model}`, imageModel: `${channel.id}::${model}`, quality, count: 1, channelMode: "local" };
          try { priceByQuality[quality.toUpperCase()] = calculate(requestConfig, references); } catch (_) { priceByQuality[quality.toUpperCase()] = null; }
        });
        const thinkingPrices = {};
        for (const option of thinkingOptions || []) {
          const values = {};
          resolutions.forEach((quality) => {
            const requestConfig = { ...config, ...channel, ...patch, gptImageQuality: option.value, channels: [channel], model: `${channel.id}::${model}`, imageModel: `${channel.id}::${model}`, quality, count: 1, channelMode: "local" };
            try { values[quality.toUpperCase()] = calculate(requestConfig, references); } catch (_) { values[quality.toUpperCase()] = null; }
          });
          thinkingPrices[option.value] = values;
        }
        const prices = Object.values(priceByQuality);
        const same = prices.every((value) => value === prices[0]);
        rows.push({ site, providerId: provider, model: modelLabel, quality: same ? "1K / 2K / 4K" : "每张", currency,
          price: same ? prices[0] : null, priceByQuality: same ? undefined : priceByQuality,
          thinkingOptions: thinkingOptions || undefined, thinkingPrices: thinkingOptions?.length ? thinkingPrices : undefined,
          note: prices.every((value) => value == null) ? "按实际用量计费" : note,
          fullWidthNote: prices.every((value) => value == null) });
      };
      const knownModels = [...new Set(models.map((model) => String(model).replace(/^.*::/, "")))];
      knownModels.forEach((model) => {
        if (["nano-banana-pro-2k", "nano-banana-pro-4k"].includes(model)) return;
        if (model === "nano-banana-3" && provider === "tudou") {
          // 土豆香蕉 3: one flat price per size, no thinking or modes; 8K on a row of its own.
          add(model, "Nano Banana 3");
          let price8k = null;
          try { price8k = calculate({ ...config, ...channel, channels: [channel], model: `${channel.id}::${model}`, imageModel: `${channel.id}::${model}`, quality: "8k", count: 1, channelMode: "local" }, false); } catch (_) {}
          rows.push({ site, providerId: provider, model: "Nano Banana 3", quality: "每张", currency, price: price8k, videoPrices: [{ label: "8K", price: price8k }] });
          return;
        }
        if (model === "nano-banana-3") {
          // Two lines like GPT: 固定 (flat per image, thinking included) for everyone, 官方 for admins.
          const thinking = [{ value: "minimal", label: "Minimal" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }];
          const modes = isAdmin ? [["fixed", "固定"], ["official", "官方"]] : [["fixed", "固定"]];
          modes.forEach(([mode, label]) => {
            const patch = { apimartNano3Mode: mode };
            add(model, `Nano Banana 3 · ${label}`, patch, false, "", mode === "official" ? thinking : null);
            // 8K exists only here, so it gets its own one-price row instead of a fourth column.
            let price8k = null;
            try { price8k = calculate({ ...config, ...channel, ...patch, channels: [channel], model: `${channel.id}::${model}`, imageModel: `${channel.id}::${model}`, quality: "8k", count: 1, channelMode: "local" }, false); } catch (_) {}
            rows.push({ site, providerId: provider, model: `Nano Banana 3 · ${label}`, quality: "每张", currency, price: price8k, videoPrices: [{ label: "8K", price: price8k }] });
          });
          return;
        }
        if (model === "nano-banana-pro") return add(model, "Nano Banana Pro");
        if (model === "muse-image-2") {
          // 1K and 2K only, so its prices are chips like the video rows instead of the 1K / 2K / 4K columns.
          const priceAt = (quality) => {
            try { return calculate({ ...config, ...channel, channels: [channel], model: `${channel.id}::${model}`, imageModel: `${channel.id}::${model}`, quality, count: 1, channelMode: "local" }, false); } catch (_) { return null; }
          };
          const videoPrices = [{ label: "1K", price: priceAt("1k") }, { label: "2K", price: priceAt("2k") }];
          return rows.push({ site, providerId: provider, model: "Muse Image 2.0", quality: "每张", currency, price: videoPrices[0].price, videoPrices });
        }
        if (["gpt-image-2", "gpt-image-2.6"].includes(model) && provider === "apimart") {
          const label = model === "gpt-image-2.6" ? "GPT Image 2.6" : "GPT Image 2";
          add(model, `${label} · 固定`, { gptImageQuality: "fixed" });
          if (!isAdmin) return;
          return add(model, `${label} · 官方`, { gptImageQuality: "medium" });
        }
        if (model === "gpt-image-2.6" && provider === "tudou") {
          const thinkingOptions = [{ value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }];
          add(model, "GPT Image 2.6 · Flare", { tudouGpt25Variant: "flare" }, false, "", thinkingOptions);
          return add(model, "GPT Image 2.6 · Sunburst", { tudouGpt25Variant: "sunburst" }, false, "", thinkingOptions);
        }
        if (model === "gpt-image-2.6" && provider === "grsai") {
          add(model, "GPT Image 2.6 · Flare", { tudouGpt25Variant: "flare", size: "1:1" });
          return add(model, "GPT Image 2.6 · Sunburst", { tudouGpt25Variant: "sunburst", size: "1:1" });
        }
        if (["gpt-image-2", "gpt-image-2-all"].includes(model) && ["tudou", "runninghub"].includes(provider)) {
          ["low", "medium", "high"].forEach((quality) => add(model, `GPT Image 2 · ${quality}`, { gptImageQuality: quality }, false, provider === "runninghub" ? "无参考图" : ""));
          if (provider === "runninghub") add(model, "GPT Image 2 · low", { gptImageQuality: "low" }, true, "有参考图");
          return;
        }
        if (["gpt-image-2", "gpt-image-2-vip"].includes(model) && provider === "grsai") add(model, model === "gpt-image-2-vip" ? "GPT Image 2 VIP" : "GPT Image 2");
      });
      // Mart video: price per second for each resolution, after the image rows.
      const video = provider === "apimart" ? window.__lwMartVideo : null;
      if (video) knownModels.filter((model) => video.models.includes(model)).forEach((model) => {
        const options = video.options(model);
        const seconds = Math.max(1, options.minSeconds);
        const videoPrices = options.resolutions.map((resolution) => {
          let total = null;
          try { total = video.credits({ ...config, ...channel, channels: [channel], model: `${channel.id}::${model}`, videoModel: `${channel.id}::${model}`, vquality: resolution, videoSeconds: seconds }); } catch (_) { total = null; }
          return { label: video.resolutionLabel(model, resolution), price: total == null ? null : total / seconds };
        });
        rows.push({ site, providerId: provider, model: video.label(model), quality: "每秒", currency, videoPrices,
          note: Number.isFinite(options.freeImages) ? `参考图超过 ${options.freeImages} 张另收费` : "" });
      });
    });
    return rows;
  }

  function rowsForDisplay() {
    // The live catalog is already generated from the same calculator used by
    // the canvas. Only add the one-off snapshot when the catalog is
    // unavailable; otherwise its raw model id (for example
    // `nano-banana-pro`) would duplicate the human-readable live row.
    const liveRows = bridgeRows();
    const rows = (liveRows || []).map(normalizeRow).filter(Boolean);
    const current = currentRow(bridgeSnapshot());
    if (!liveRows && current && !rows.some((row) => row.site === current.site && row.model === current.model && row.quality === current.quality)) rows.unshift(current);
    return rows;
  }

  function render(host) {
    const panel = host.querySelector(".canvas-price-table-panel");
    if (!panel) return;
    const rows = rowsForDisplay();
    const groups = new Map();
    rows.forEach((row) => {
      if (!groups.has(row.site)) groups.set(row.site, []);
      groups.get(row.site).push(row);
    });
    panel.replaceChildren();
    const heading = document.createElement("div");
    heading.className = "canvas-price-table-heading";
    const title = document.createElement("span");
    title.textContent = globalThis.__lwIsAdmin === true ? "模型价格（人民币）" : "模型价格";
    heading.appendChild(title);
    const fx = document.createElement("label");
    fx.className = "canvas-price-table-fx";
    fx.append("美元汇率");
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0.01";
    input.step = "0.01";
    input.inputMode = "decimal";
    input.value = String(getFxRate());
    input.setAttribute("aria-label", "美元兑人民币汇率");
    const apply = document.createElement("button");
    apply.type = "button";
    apply.textContent = "应用";
    apply.addEventListener("click", () => {
      if (setFxRate(input.value)) render(host);
      else input.value = String(getFxRate());
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") apply.click();
    });
    fx.append(input, apply);
    const isAdmin = globalThis.__lwIsAdmin === true;
    if (isAdmin) heading.appendChild(fx);
    panel.appendChild(heading);
    const rate = document.createElement("div");
    rate.className = "canvas-price-table-subtitle";
    rate.textContent = isAdmin
      ? `管理员看到的是原价（上游成本）；人民币 = 美元 × 汇率（当前 1 USD = ¥${getFxRate()}），表内只显示人民币；客户价在管理后台设置。`
      : "每张图（视频按秒）生成时按下表价格从账户余额扣除。生成失败一般会自动退回，没有退回的请联系管理员。";
    panel.appendChild(rate);
    if (!groups.size) {
      const empty = document.createElement("div");
      empty.className = "canvas-price-table-empty";
      empty.textContent = "暂无可读取的模型价格";
      panel.appendChild(empty);
      return;
    }
    groups.forEach((siteRows, site) => {
      const group = document.createElement("div");
      group.className = "canvas-price-table-group";
      const providerClass = { runninghub: "rh", apimart: "mart", tudou: "tudou", grsai: "grsai" };
      group.classList.add(`provider-${providerClass[siteRows[0]?.providerId] || site.toLowerCase()}`);
      const groupHead = document.createElement("div");
      groupHead.className = "canvas-price-table-group-head";
      const siteName = document.createElement("span");
      const advantages = { RH: "快速稳定", Mart: "价格便宜", Tudou: "经济实惠", Grsai: "备选一" };
      const notes = { tudou: "推荐 · 性价比高", apimart: "便宜", grsai: "备用", runninghub: "最稳定 · 价格较高" };
      const note = isAdmin ? advantages[site] : notes[siteRows[0]?.providerId];
      siteName.textContent = note ? `${site} · ${note}` : site;
      const count = document.createElement("span");
      count.className = "canvas-price-table-count";
      count.textContent = `${siteRows.length} 个模型`;
      groupHead.append(siteName, count);
      group.appendChild(groupHead);
      const gridHead = document.createElement("div");
      gridHead.className = "canvas-price-table-grid canvas-price-table-grid-head";
      ["模型", "1K", "2K", "4K"].forEach((label) => {
        const cell = document.createElement("span");
        cell.textContent = label;
        gridHead.appendChild(cell);
      });
      group.appendChild(gridHead);
      siteRows.forEach((row) => {
        const item = document.createElement("div");
        item.className = "canvas-price-table-row canvas-price-table-grid";
        const name = document.createElement("div");
        name.className = "canvas-price-table-name";
        const model = document.createElement("span");
        model.className = "canvas-price-table-model";
        model.textContent = row.model;
        name.appendChild(model);
        if (row.thinkingOptions?.length && row.thinkingPrices) {
          const thinking = document.createElement("select");
          thinking.className = "canvas-price-table-thinking-select";
          thinking.setAttribute("aria-label", `${row.model} 思考程度`);
          row.thinkingOptions.forEach((option) => {
            const item = document.createElement("option");
            item.value = option.value;
            item.textContent = option.label;
            thinking.appendChild(item);
          });
          thinking.value = "medium";
          thinking.addEventListener("change", () => {
            const prices = row.thinkingPrices[thinking.value] || {};
            itemValues.forEach((value, index) => {
              value.textContent = formatAmount(prices[["1K", "2K", "4K"][index]], row.currency);
            });
          });
          name.appendChild(thinking);
        }
            const quality = document.createElement("span");
            quality.className = "canvas-price-table-quality";
            // Resolution is already represented by the three price columns;
            // keep the model cell quiet instead of repeating it inline.
            quality.textContent = row.quality && !/^(1K \/ 2K \/ 4K|每张)$/i.test(row.quality) ? (row.videoPrices ? row.quality : ` · ${row.quality}`) : "";
        name.append(quality);
        if (row.note && !row.fullWidthNote) {
          const note = document.createElement("span");
          note.className = "canvas-price-table-note";
          note.textContent = row.note;
          name.appendChild(note);
        }
        item.appendChild(name);
        const itemValues = [];
        if (row.videoPrices) {
          const wide = document.createElement("div");
          wide.className = "canvas-price-table-video-prices";
          row.videoPrices.forEach((entry) => {
            const cell = document.createElement("span");
            const label = document.createElement("span");
            label.className = "canvas-price-table-video-res";
            label.textContent = entry.label;
            const value = document.createElement("b");
            value.textContent = formatAmount(entry.price, row.currency);
            cell.append(label, value);
            wide.appendChild(cell);
          });
          item.appendChild(wide);
        } else if (row.fullWidthNote && row.note) {
          const wideNote = document.createElement("div");
          wideNote.className = "canvas-price-table-wide-note";
          wideNote.textContent = row.note;
          item.appendChild(wideNote);
        } else {
          ["1K", "2K", "4K"].forEach((quality) => {
            const value = document.createElement("div");
            value.className = "canvas-price-table-value";
            value.textContent = formatPrice(row, quality);
            itemValues.push(value);
            item.appendChild(value);
          });
        }
        group.appendChild(item);
      });
      panel.appendChild(group);
    });
  }

  function positionPanel(host) {
    const panel = host.querySelector(".canvas-price-table-panel");
    const toggle = host.querySelector(".canvas-price-table-toggle");
    if (!panel || !toggle || !host.classList.contains("is-open")) {
      if (panel) panel.style.left = "0px";
      return;
    }
    // Keep the wide panel inside the viewport on narrow screens while still
    // letting it align with the toolbar on desktop.
    panel.style.left = "0px";
    panel.style.right = "auto";
    requestAnimationFrame(() => {
      if (!host.classList.contains("is-open")) return;
      const toggleRect = toggle.getBoundingClientRect();
      const margin = 8;
      const maxLeft = Math.max(margin, window.innerWidth - panel.offsetWidth - margin);
      const viewportLeft = Math.min(Math.max(margin, toggleRect.left), maxLeft);
      panel.style.left = `${viewportLeft - toggleRect.left}px`;
    });
  }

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
      toggle.title = "模型价格";
      toggle.innerHTML = `
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2"/>
          <circle cx="12" cy="12" r="3"/>
          <path d="M7 8h.01M17 16h.01"/>
        </svg>`;
      toggle.setAttribute("aria-expanded", "false");
      toggle.addEventListener("click", () => {
        host.classList.toggle("is-open");
        toggle.setAttribute("aria-expanded", host.classList.contains("is-open") ? "true" : "false");
        if (host.classList.contains("is-open")) {
          render(host);
          positionPanel(host);
        } else {
          positionPanel(host);
        }
      });
      const panel = document.createElement("div");
      panel.className = "canvas-price-table-panel";
      host.append(toggle, panel);
      ["pointerdown", "mousedown", "wheel"].forEach((event) => host.addEventListener(event, (e) => e.stopPropagation()));
    }
    // Keep the price icon in the toolbar's existing empty cell. The native
    // divider before the zoom value is the cell's left edge. This function is
    // called by a subtree MutationObserver, so the DOM operations must be
    // idempotent; removing and reinserting the divider on every callback would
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
    positionPanel(host);
    // Do not rebuild an open panel here: this function is called by the DOM
    // observer, and render itself changes the DOM.
  }

  function boot() {
    installStyles();
    installBridge();
    attach();
    // Coalesce bursts of DOM changes (node creation, streaming output, project
    // import) into at most one attach() per animation frame.
    let attachFrame = null;
    const scheduleAttach = () => {
      if (attachFrame !== null) return;
      attachFrame = requestAnimationFrame(() => {
        attachFrame = null;
        attach();
      });
    };
    const observer = new MutationObserver(scheduleAttach);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", scheduleAttach, { passive: true });
    window.addEventListener("vinsen-price-change", () => {
      const host = document.querySelector(".canvas-price-table-host");
      if (host?.classList.contains("is-open")) render(host);
    });
    // Close the panel when the user clicks elsewhere in the canvas. Events
    // inside the host are ignored so controls in the table remain usable.
    const closeOnOutsideClick = (event) => {
      const host = document.querySelector(".canvas-price-table-host");
      if (!host?.classList.contains("is-open") || host.contains(event.target)) return;
      host.classList.remove("is-open");
      const toggle = host.querySelector(".canvas-price-table-toggle");
      toggle?.setAttribute("aria-expanded", "false");
      positionPanel(host);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick, true);
    document.addEventListener("click", closeOnOutsideClick, true);
    // Canvas state lives inside the bundle, so keep the open panel in sync even
    // when a config update does not emit a public event.
    let lastSnapshot = "";
    window.setInterval(() => {
      if (document.hidden) return;
      const host = document.querySelector(".canvas-price-table-host");
      if (!host?.classList.contains("is-open")) return;
      const snapshot = bridgeSnapshot();
      let key = "";
      try { key = JSON.stringify(snapshot); } catch (_) {}
      if (key && key !== lastSnapshot) {
        lastSnapshot = key;
        render(host);
      }
    }, 1200);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
