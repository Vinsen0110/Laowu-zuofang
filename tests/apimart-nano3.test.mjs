import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { APIMART_IMAGE_MODELS, APIMART_NANO3_LAYER_PROMPT, apiMartImagePrice, apiMartImageRequestSpec, apiMartNano3Mode, apiMartResolution } from "../apimart-api.js";
import { lwSellPrice } from "../account-pricing.js";
import { priceCatalog } from "../account/catalog.js";
import { describeRequest } from "../account/describe.js";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const NB3 = "apimart::nano-banana-3";
const body = (patch, images = []) => apiMartImageRequestSpec({ model: NB3, ...patch }, "  一只猫  ", images).body;

test("Nano Banana 3: 1K–8K, 14 ratios, up to 14 references, one image; Mart defaults send no extra field", () => {
    assert.ok(APIMART_IMAGE_MODELS.includes("nano-banana-3"));
    assert.deepEqual(body({ quality: "8k", size: "1:8" }), { model: "nano-banana-3-ext", prompt: "一只猫", size: "1:8", resolution: "8K", n: 1 });
    for (const [quality, res] of [["auto", "1K"], ["1k", "1K"], ["2k", "2K"], ["4k", "4K"], ["8k", "8K"]]) assert.equal(body({ quality }).resolution, res, quality);
    for (const size of ["auto", "1:1", "1:4", "4:1", "8:1", "21:9", "9:16"]) assert.equal(body({ size }).size, size);
    assert.equal(body({ size: "1920x1080" }).size, "16:9");
    assert.throws(() => body({ size: "2:1" }), /Nano Banana 3 不支持尺寸比例/);
    const refs = ["https://cdn.example/a.png", "data:image/png;base64,AQID"];
    assert.deepEqual(body({}, refs).image_urls, refs);
    assert.throws(() => body({}, Array(15).fill(refs[0])), /最多可选择 14 张/);
    assert.throws(() => apiMartImageRequestSpec({ model: NB3 }, " ", []), /请输入提示词/);
    const plain = body({ gptImageQuality: "medium", apimartBackground: "auto", apimartNanoLayers: "off" });
    assert.equal("thinking_level" in plain, false);
    assert.equal("background" in plain, false);
    assert.equal(plain.prompt, "一只猫");
});

test("Nano Banana 3 thinking, background and layers reach the request", () => {
    for (const level of ["minimal", "high"]) assert.equal(body({ gptImageQuality: level }).thinking_level, level);
    assert.equal("thinking_level" in body({ gptImageQuality: "xhigh" }), false, "unknown levels fall back to Mart's default");
    for (const bg of ["transparent", "opaque"]) assert.equal(body({ apimartBackground: bg }).background, bg);
    const layered = body({ apimartNanoLayers: "on" });
    assert.equal(layered.prompt, `一只猫\n\n${APIMART_NANO3_LAYER_PROMPT}`);
    // The user's own words come first; the layer instruction keeps the background first and, when the
    // user names what to split out ("分离图中的锅"), splits out only that (12-10 report: everything was split).
    assert.match(APIMART_NANO3_LAYER_PROMPT, /背景单独一张，每个要拆出的物体各单独一张/);
    assert.match(APIMART_NANO3_LAYER_PROMPT, /指定了哪些，就只拆这些，其余内容都留在背景那张里/);
    assert.doesNotMatch(APIMART_NANO3_LAYER_PROMPT, /^请把画面拆分成独立的图层，分别输出为单独的图片：背景单独一张，每个主要前景物体各单独一张/);
    assert.equal(layered.n, 1);
    // Layers only split into several pictures on a transparent background (12-10 real tests), so a
    // layered request is always transparent, whatever the background menu says.
    assert.equal(layered.background, "transparent");
    for (const bg of ["auto", "opaque", "transparent"]) assert.equal(body({ apimartNanoLayers: "on", apimartBackground: bg }).background, "transparent");
    assert.equal("background" in body({ apimartNanoLayers: "off" }), false, "no layers: Mart's auto default is still sent as no field");
    // The toolbar: turning layers on also picks transparent, and the background menu shows transparent while layers are on.
    assert.match(bundle, /import\{apiMartNano3Thinking,apiMartNano3Layers,apiMartNano3Mode,/);
    assert.match(bundle, /value:apiMartNano3Layers\(t\)\?"transparent":apiMartGptBackground\(t\),items:APIMART_GPT_BACKGROUND_OPTIONS/);
    assert.match(bundle, /onChange:C=>a\(e\.id,C==="on"\?\{apimartNanoLayers:C,apimartBackground:"transparent"\}:\{apimartNanoLayers:C\}\)/);
    // 固定 is a flat price per image: any thinking level sells at the plain resolution price.
    const target = new URL("https://api.apimart.ai/v1/images/generations");
    assert.equal(describeRequest(target, body({ quality: "2k", gptImageQuality: "high" })).spec, "2k/high");
    const prices = [{ channel: "apimart", model: "nano-banana-3-ext", spec: "2k", price: 0.6 }];
    for (const level of ["high", "minimal", undefined]) {
        assert.equal(lwSellPrice({ model: NB3, quality: "2k", gptImageQuality: level }, { provider: "apimart" }, prices), 0.6, String(level));
    }
});

test("8K is Nano Banana 3 only; a leftover 8K on another Mart model sends 4K", () => {
    assert.equal(apiMartResolution({ model: NB3, quality: "8k" }), "8K");
    assert.equal(apiMartResolution({ model: "apimart::nano-banana-pro", quality: "8k" }), "4K");
    assert.equal(apiMartImageRequestSpec({ model: "apimart::nano-banana-pro", quality: "8k" }, "x").body.resolution, "4K");
    // 2.1 checks its sizes itself; the canvas turns 8K into 4K before it gets there.
    assert.throws(() => apiMartImageRequestSpec({ model: "apimart::nano-banana-2.1", quality: "8k" }, "x"), /不支持分辨率 8k/);
});

test("Nano Banana 3 has a 固定 line for everyone and a 官方 line for admins, like GPT", () => {
    // users always get 固定, whatever the node says; admins pick, 固定 by default
    assert.equal(apiMartNano3Mode({ apimartNano3Mode: "official" }), "fixed");
    assert.equal(apiMartNano3Mode({ allowOfficial: true }), "fixed");
    assert.equal(apiMartNano3Mode({ allowOfficial: true, apimartNano3Mode: "official" }), "official");
    assert.equal(body({ apimartNano3Mode: "official" }).model, "nano-banana-3-ext");
    const official = apiMartImageRequestSpec({ model: NB3, allowOfficial: true, apimartNano3Mode: "official", gptImageQuality: "high", apimartBackground: "transparent", apimartNanoLayers: "on" }, "猫").body;
    const fixed = apiMartImageRequestSpec({ model: NB3, allowOfficial: true, apimartNano3Mode: "fixed", gptImageQuality: "high", apimartBackground: "transparent", apimartNanoLayers: "on" }, "猫").body;
    assert.equal(official.model, "gemini-nano-banana-3");
    assert.equal(fixed.model, "nano-banana-3-ext");
    // every other field is the same on both lines
    assert.deepEqual({ ...official, model: "" }, { ...fixed, model: "" });
    // official cost (admin only, so it has no price rows)
    for (const [quality, usd] of [["1k", 0.02688], ["2k", 0.04032], ["4k", 0.09072], ["8k", 0.27216]]) {
        assert.equal(apiMartImagePrice({ model: NB3, quality, allowOfficial: true, apimartNano3Mode: "official" }), usd, quality);
    }
    // (土豆 sells its own gemini-nano-banana-3 since 2026-12-10; Mart's official line has no rows.)
    assert.equal(priceCatalog().filter((r) => r.channel === "apimart" && r.model === "gemini-nano-banana-3").length, 0);
});

test("Nano Banana 3 固定 cost, admin price rows and selling price agree", () => {
    for (const [quality, usd] of [["1k", 0.012], ["2k", 0.014], ["4k", 0.018], ["8k", 0.02]]) {
        assert.equal(apiMartImagePrice({ model: NB3, quality }), usd, quality);
    }
    const rows = priceCatalog().filter((r) => r.model === "nano-banana-3-ext");
    assert.deepEqual(rows.map((r) => [r.label, r.spec, r.cost, Boolean(r.wide)]), [
        ["Nano Banana 3 · 固定", "1k", 0.0804, false],
        ["Nano Banana 3 · 固定", "2k", 0.0938, false],
        ["Nano Banana 3 · 固定", "4k", 0.1206, false],
        ["Nano Banana 3 · 固定 · 8K", "8k", 0.134, true],
    ]);
    const prices = ["1k", "2k", "4k", "8k"].map((spec, i) => ({ channel: "apimart", model: "nano-banana-3-ext", spec, price: [0.4, 0.6, 1.2, 3.6][i] }));
    for (const [quality, price] of [["1k", 0.4], ["2k", 0.6], ["4k", 1.2], ["8k", 3.6]]) {
        assert.equal(lwSellPrice({ model: NB3, quality }, { provider: "apimart" }, prices), price, quality);
    }
    // The relay charges 8K at the 8K price, and the dearest size when several disagree.
    const target = new URL("https://api.apimart.ai/v1/images/generations");
    assert.deepEqual(describeRequest(target, { model: "nano-banana-3-ext", resolution: "8K", n: 1 }), { model: "nano-banana-3-ext", spec: "8k", count: 1 });
    assert.equal(describeRequest(target, { model: "nano-banana-3-ext", resolution: "8K", imageSize: "1k" }).spec, "8k");
});

test("canvas: 8K appears only for Nano Banana 3 and other models never send 8K", () => {
    assert.match(bundle, /lwNano3QualityOptions=\[\.\.\.hX,\{value:"8k",label:"8K"\}\]/);
    assert.match(bundle, /items:pr\(t\.model\)\.toLowerCase\(\)==="nano-banana-3"\?lwNano3QualityOptions:pr\(t\.model\)\.toLowerCase\(\)==="muse-image-2"\?hX\.filter\(k=>k\.value!=="4k"\):hX,/);
    assert.match(bundle, /\?\[\.\.\.Z2e,\{value:"8k",label:"8K"\}\]:pr\(e\.model\)\.toLowerCase\(\)==="muse-image-2"\?Z2e\.filter\(k=>k\.value!=="4k"\):Z2e\)\.map/);
    assert.match(bundle, /if\(t==="8k"\)return pr\(lwModel\|\|""\)\.toLowerCase\(\)==="nano-banana-3"\?"8k":"4k"/);
    // Generation (P0) and the price estimate (pke) both turn a leftover 8K into 4K for other models.
    const clamp = '(lwC=>String(lwC?.quality||"").toLowerCase()==="8k"&&pr(lwC?.model||lwC?.imageModel||"").toLowerCase()!=="nano-banana-3"?{...lwC,quality:"4k"}:lwC)';
    assert.ok(bundle.includes(`async function P0(e,t,n,r,o){const a=${clamp}(RX(`));
    assert.ok(bundle.includes(`function pke(e,t=!1){e=${clamp}(e);`));
    // Same 14 ratios as Nano Banana 2.1, Google group, own name.
    assert.ok(bundle.includes(':["nano-banana-2.1","nano-banana-3"].includes(pr(e).toLowerCase())?NANO_21_RATIO_PRESETS:NANO_PRO_RATIO_PRESETS}'));
    assert.ok(bundle.includes('function isNanoRatioModel(e){return jMe(e)||["nano-banana-2.1","nano-banana-3","muse-image-2","seedream-5.5"].includes(pr(e).toLowerCase())}'));
    assert.ok(bundle.includes('t==="nano-banana-3"?"Nano Banana 3":t==="nano-banana-2.1"'));
    assert.ok(bundle.includes('pr(t)==="nano-banana-3"?"Nano Banana 3":pr(t)==="nano-banana-2.1"'));
    assert.match(bundle, /r\.includes\("banana"\)\|\|r\.includes\("gemini"\)\|\|n\.includes\("google"\)\?"Google"/);
});

test("canvas: Nano Banana 3 has thinking, background and layer choices; layer images become nodes", () => {
    assert.match(bundle, /lwNano3ThinkingOptions=\[\{value:"minimal",label:"Minimal"\},\{value:"medium",label:"Medium"\},\{value:"high",label:"High"\}\]/);
    // background reuses the GPT list (自动 / 不透明 / 透明), thinking shows its value with the GPT quality icon
    assert.match(bundle, /items:APIMART_GPT_BACKGROUND_OPTIONS,widthClass:"w-\[84px\]",onOpenChange:f,onChange:C=>a\(e\.id,\{apimartBackground:C\}\)/);
    assert.match(bundle, /items:lwNano3ThinkingOptions,icon:y\.jsx\(Ig,/);
        assert.match(bundle, /lwNano3LayerOptions=\[\{value:"off",label:"不分层"\},\{value:"on",label:"分层"\}\]/);
    // toolbar and settings popover
    assert.equal(bundle.split("items:lwNano3ThinkingOptions").length - 1, 1);
    assert.equal(bundle.split("lwNano3ThinkingOptions.map(").length - 1, 1);
    assert.match(bundle, /onChange:C=>a\(e\.id,C==="on"\?\{apimartNanoLayers:C,apimartBackground:"transparent"\}:\{apimartNanoLayers:C\}\)\}\)\]\}\):pr\(t\.model\)\.toLowerCase\(\)==="seedream-5\.5"\?/);
    // settings popover: same rule as the toolbar (layers on picks and shows transparent)
    assert.ok(bundle.includes('selected:(apiMartNano3Layers(e)?"transparent":apiMartGptBackground(e))===k.value'));
    assert.ok(bundle.includes('selected:(apiMartNano3Layers(e)?"on":"off")===k.value'));
    assert.ok(bundle.includes('S==="apimartNanoLayers"&&C==="on"?{apimartNanoLayers:C,apimartBackground:"transparent"}:{[S]:C}'));
    // 固定 / 官方: admins only (the list has one item for users), Mart only, toolbar and popover, remembered per node
    assert.ok(bundle.includes('APIMART_GPT_MODE_OPTIONS.length>1&&!isTudouSite(u)?y.jsx(n$,{value:apiMartNano3Mode(t),items:APIMART_GPT_MODE_OPTIONS,'));
    assert.ok(bundle.includes('onChange:C=>a(e.id,{apimartNano3Mode:C})'));
    assert.ok(bundle.includes('selected:apiMartNano3Mode(e)===k.value,theme:n,onClick:()=>t("apimartNano3Mode",k.value)'));
    assert.match(bundle, /apimartNano3Mode:String\(e\?\.apimartNano3Mode\|\|"fixed"\)\.toLowerCase\(\)==="official"\?"official":"fixed"/);
    assert.ok(bundle.includes('apimartNanoLayers:"off",apimartNano3Mode:"fixed",'), "default 固定");
    assert.equal(bundle.split("apimartNano3Mode:C").length - 1, 1, "only the mode switch writes the mode");
    // the layer switch is remembered with the other per-model image settings
    assert.match(bundle, /apimartNanoLayers:String\(e\?\.apimartNanoLayers\|\|"off"\)\.toLowerCase\(\)==="on"\?"on":"off"/);
    assert.match(bundle, /function normalizeImageModelParams\(e\)\{[^]*?"nano-banana-3"\?\(\["minimal","medium","high"\]\.includes\(r\)\?r:"medium"\)/);
    // both generate paths hand extra images to the layer placer
    assert.equal(bundle.split("lwPlaceLayerImages(pl,").length - 1, 1);
    assert.equal(bundle.split("lwPlaceLayerImages(yr,").length - 1, 1);
    assert.match(bundle, /function lwPlaceLayerImages\(images,/);
    // mask edit and quick edit keep only one result, so they never ask for layers
    assert.equal(bundle.split('count:"1",size:O.metadata?.size||"auto",apimartNanoLayers:"off"}').length - 1, 1);
    assert.equal(bundle.split('const Q={...Q0(N,O,"image"),count:"1",apimartNanoLayers:"off"};').length - 1, 1);
});
