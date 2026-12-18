import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const html = await readFile(new URL("index.html", root), "utf8");
const script = await readFile(new URL("canvas-price-table.js", root), "utf8");

// Runs canvas-price-table.js with a stub page and returns the rows the window would show.
function priceRows({ admin = false, disabled = [] } = {}) {
  const channels = [
    { id: "tudou", provider: "tudou", models: ["tudou::nano-banana-3", "tudou::nano-banana-pro", "tudou::gpt-image-2.6"] },
    { id: "apimart", provider: "apimart", models: ["apimart::nano-banana-3", "apimart::nano-banana-pro", "apimart::gpt-image-2.6", "apimart::muse-image-2", "apimart::kling-v4.5-preview"] },
    { id: "runninghub", provider: "runninghub", models: ["runninghub::nano-banana-pro"] },
    { id: "grsai", provider: "grsai", models: ["grsai::nano-banana-pro", "grsai::gpt-image-2.6"] },
  ];
  const size = { "1k": 1, "2k": 2, "4k": 4, "8k": 8 };
  const context = {
    __lwIsAdmin: admin,
    __lwDisabledSites: new Set(disabled),
    __lwUnit: "฿",
    __vinsenCanvasConfigGetter: () => ({ provider: "apimart", imageModel: "apimart::nano-banana-pro", channels }),
    // A fake price: channel number + size, so every row is told apart.
    __vinsenCanvasPriceCalculator: (config) => ({ tudou: 0.1, apimart: 0.2, runninghub: 0.3, grsai: 0.4 })[config.provider] * size[config.quality],
    __lwMartVideo: {
      models: ["kling-v4.5-preview"],
      options: () => ({ resolutions: ["480p", "1080p"], minSeconds: 3, maxSeconds: 45, freeImages: null }),
      label: () => "Kling 4.5 Preview",
      resolutionLabel: (_, resolution) => resolution,
      credits: (config) => config.videoSeconds * (config.vquality === "480p" ? 0.7 : 2),
    },
    document: { readyState: "complete", getElementById: () => null, createElement: () => ({}), head: { appendChild() {} }, querySelector: () => null, body: {}, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: () => 0,
    addEventListener() {},
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(script, context);
  // The rows come from another realm: copy them so deepEqual compares plain values.
  return JSON.parse(JSON.stringify(context.__vinsenPriceBridge.getRows()));
}

test("users see the channels that are switched on, numbered, with selling prices per size", () => {
  const rows = priceRows({ disabled: ["runninghub", "grsai"] });
  assert.deepEqual([...new Set(rows.map((row) => row.site))], ["渠道 1", "渠道 2"]);
  const nano3 = rows.filter((row) => row.model === "Nano Banana 3");
  assert.deepEqual(nano3.map((row) => [row.site, row.variant]), [["渠道 1", ""], ["渠道 2", "固定"]], "users get only the 固定 line on channel 2");
  assert.deepEqual(nano3[0].cols, ["1K", "2K", "4K", "8K"], "8K is a fourth column, not a row of its own");
  assert.deepEqual(rows.find((row) => row.model === "Muse Image 2.0").cols, ["1K", "2K"]);
  const kling = rows.find((row) => row.kind === "video");
  assert.equal(kling.model, "Kling 4.5 Preview");
  assert.deepEqual(kling.cols, ["480p", "1080p"]);
  assert.deepEqual(kling.prices.map((value) => Math.round(value * 100) / 100), [0.7, 2], "price per second");
  assert.equal(kling.note, "3～45 秒");
  assert.ok(rows.every((row) => row.currency === "CNY"));
  assert.ok(!JSON.stringify(rows).match(/Tudou|Mart|RH|Grsai/), "users never see channel providers");
});

test("admins see provider names, the 官方 lines and upstream costs in US dollars where billed so", () => {
  const rows = priceRows({ admin: true });
  assert.deepEqual([...new Set(rows.map((row) => row.site))], ["Tudou", "Mart", "RH", "Grsai"]);
  assert.ok(rows.some((row) => row.site === "Mart" && row.model === "Nano Banana 3" && row.variant === "官方"));
  assert.ok(rows.some((row) => row.site === "Mart" && row.model === "GPT Image 2.6" && row.variant === "官方"));
  assert.equal(rows.find((row) => row.site === "Mart").currency, "USD");
  assert.equal(rows.find((row) => row.site === "Tudou").currency, "CNY");
});

test("price table keeps provider names, the exchange rate and the admin wording", () => {
  assert.match(html, /canvas-price-table\.js/);
  assert.match(script, /const DEFAULT_FX_RATE = 6\.7/);
  assert.match(script, /FX_STORAGE_KEY/);
  assert.match(script, /runninghub: "RH", apimart: "Mart", tudou: "Tudou", grsai: "Grsai" }/);
  assert.match(script, /\["runninghub", "apimart"\]\.includes\(provider\) \? "USD" : "CNY"/);
  assert.doesNotMatch(script, /DEFAULT_ROWS/);
  assert.match(script, /模型价格（人民币）/);
  assert.match(script, /人民币 = 美元 × 汇率/);
  assert.match(script, /表内只显示人民币/);
  assert.match(script, /input\.type = "number"/);
  assert.match(script, /RH: "快速稳定"/);
  assert.match(script, /Mart: "价格便宜"/);
  assert.match(script, /Tudou: "经济实惠"/);
  assert.match(script, /Grsai: "备选一"/);
  // The thinking choice is only offered when it changes the price.
  assert.match(script, /Only offer the choice when it changes the price\./);
});

test("price table is a window of its own: 图片 / 视频, families on the left, channels side by side", () => {
  for (const name of ["Nano Banana", "GPT Image", "Muse Image", "Seedance", "可灵 Kling", "MiniMax", "HappyWan", "MAGI", "Muse Video"]) assert.ok(script.includes(`name: "${name}"`), name);
  assert.match(script, /\["image", "图片", count\(image\)\], \["video", "视频", count\(video\)\]/);
  assert.match(script, /const SECONDS = \[1, 5, 10\]/);
  assert.match(script, /蓝色 = 同一档里最便宜/);
  assert.match(script, /搜索模型，比如 香蕉、可灵/);
  assert.match(script, /正在用/);
  assert.match(script, /role="dialog" aria-modal="true"/);
  // Sits above the account area and below the update notice.
  assert.match(script, /\.cpt-mask\{position:fixed;inset:0;z-index:2147483100;/);
  // Channel chips use the channel switcher's colors.
  for (const [cls, site] of [["tudou", "tudou"], ["mart", "apimart"], ["rh", "runninghub"], ["grsai", "grsai"]]) assert.ok(script.includes(`.cpt-ch.provider-${cls}{--site:var(--lw-site-${site})}`), cls);
});

test("typing in the price window never reaches canvas shortcuts, and Esc closes it", () => {
  assert.match(script, /\["keydown", "keyup", "keypress", "wheel", "pointerdown"/);
  assert.match(script, /if \(type === "keydown" && event\.key === "Escape"\) \{ event\.preventDefault\(\); closeTable\(\); \}\s*event\.stopPropagation\(\);/);
  assert.match(script, /if \(event\.target === mask\) return closeTable\(\);/);
});

test("price button stays in the top bar's channel cell", () => {
  assert.match(script, /canvas-price-table-shell/);
  assert.match(script, /canvas-price-table-divider/);
  assert.match(script, /data-price-table-divider/);
  assert.match(script, /getDivider\("after"\)/);
  assert.match(script, /canvas-price-table-toggle/);
  assert.match(script, /aria-label", "打开模型价格表/);
  assert.match(script, /<svg viewBox="0 0 24 24"/);
  assert.match(script, /<rect x="3" y="5" width="18" height="14" rx="2"\/>/);
  assert.doesNotMatch(script, /toggle\.textContent = "价格表"/);
});

test("price table observer mounting is idempotent and cannot loop on its own divider", () => {
  assert.match(script, /const dividers = Array\.from\(shell\.querySelectorAll\("\.canvas-price-table-divider"\)\)/);
  assert.match(script, /dividers\.filter\(\(element\) => element !== dividerAfter\)\.forEach/);
  assert.match(script, /host\.parentElement !== shell \|\| host\.nextElementSibling !== dividerAfter/);
  assert.match(script, /dividerAfter\.parentElement !== shell \|\| dividerAfter\.previousElementSibling !== host/);
  assert.doesNotMatch(script, /shell\.querySelectorAll\("\.canvas-price-table-divider"\)\.forEach\(\(element\) => element\.remove\(\)\)/);
});

test("price table observer work is coalesced to one attach per animation frame, and ignores the window redrawing", () => {
  assert.match(script, /attachFrame = requestAnimationFrame\(\(\) => \{\s*attachFrame = null;\s*attach\(\);/);
  assert.doesNotMatch(script, /new MutationObserver\(\(\) => attach\(\)\)/);
  assert.match(script, /if \(mask && records\.every\(\(record\) => mask\.contains\(record\.target\)\)\) return;/);
  assert.match(script, /\["lw-prices-loaded", "laowu-role", "vinsen-price-change"\]/);
});

test("price table no longer lists Nano Banana 2.1 (taken off every channel 2026-12-10), and has no Soon group", () => {
  assert.doesNotMatch(script, /Nano Banana 2\.1/);
  assert.doesNotMatch(script, /soon/i);
});

test("price table shows Tudou GPT Image 2.6 variants, with 4K", () => {
  assert.match(script, /GPT Image 2\.6 · Flare/);
  assert.match(script, /GPT Image 2\.6 · Sunburst/);
  assert.doesNotMatch(script, /quality === "4k"/);
  assert.match(script, /tudouGpt25Variant: "flare"/);
  assert.match(script, /tudouGpt25Variant: "sunburst"/);
});

test("canvas bundle exposes the live canvas billing calculator", async () => {
  const bundle = await readFile(new URL("assets/index-B2KJ37fm.js", root), "utf8");
  assert.match(bundle, /__vinsenCanvasPriceCalculator/);
  assert.match(bundle, /__vinsenCanvasConfigGetter/);
});

test("v2.7 notes and version tags (HappyWan / Muse material, 4K, edit and continue)", () => {
  const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
  assert.equal(block.version, "v2.7");
  assert.equal(block.for, "index-B2KJ37fm.js?v=20261218-v27-01");
  assert.ok(html.includes(`./assets/${block.for}"`), "the notes name the bundle the page loads");
  assert.equal(block.items.length, 5);
  assert.match(block.items[0], /^新增：HappyWan 可以只给「尾帧」/);
  assert.match(block.items[1], /^新增：HappyWan Prime 出 4K 和 4K HDR/);
  assert.match(block.items[2], /^新增：Muse Video 2 可以「首尾帧」「智能帧」「图生视频」「视频转视频」「改视频」「续拍」/);
  assert.match(block.items[3], /^新增：Muse Image 2 比例更多/);
  assert.match(block.items[4], /^调整：连了视频的生成先按估算扣费/);
  assert.doesNotMatch(block.items.join(""), /土豆|tudou|apimart|mart|runninghub|grsai/i);
  assert.match(html, /canvas-price-table\.js\?v=20261218-v27-01/);
  assert.match(html, /canvas-layout\.js\?v=20261217-v23-01/);
});

test("price window text uses its own sizes: no font shorthand with inherit (the browser drops it and buttons fall back to 16px)", () => {
  const css = script.slice(script.indexOf("const css = `"), script.indexOf("`;", script.indexOf("const css = `")));
  assert.doesNotMatch(css, /font:[^;}]*inherit/);
  assert.ok(css.includes(".cpt-nav-item{display:flex;align-items:center;gap:10px;width:100%;height:40px;padding:0 10px;border:0;border-radius:10px;background:transparent;color:var(--lw-stone-700);font-family:inherit;font-size:13.5px;font-weight:600;"));
  assert.ok(css.includes("font-family:inherit;font-size:13px}"), "search box 13px");
});
