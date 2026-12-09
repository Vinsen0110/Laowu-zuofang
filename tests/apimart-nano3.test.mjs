import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { APIMART_IMAGE_MODELS, APIMART_NANO3_LAYER_PROMPT, apiMartImagePrice, apiMartImageRequestSpec, apiMartResolution } from "../apimart-api.js";
import { lwSellPrice } from "../account-pricing.js";
import { priceCatalog } from "../account/catalog.js";
import { describeRequest } from "../account/describe.js";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const NB3 = "apimart::nano-banana-3";
const body = (patch, images = []) => apiMartImageRequestSpec({ model: NB3, ...patch }, "  一只猫  ", images).body;

test("Nano Banana 3: 1K–8K, 14 ratios, up to 14 references, one image; Mart defaults send no extra field", () => {
    assert.ok(APIMART_IMAGE_MODELS.includes("nano-banana-3"));
    assert.deepEqual(body({ quality: "8k", size: "1:8" }), { model: "gemini-nano-banana-3", prompt: "一只猫", size: "1:8", resolution: "8K", n: 1 });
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
    assert.equal(layered.n, 1);
    // Deep thinking is priced on its own row ("2k/high"); minimal falls back to the plain price.
    const target = new URL("https://api.apimart.ai/v1/images/generations");
    assert.equal(describeRequest(target, body({ quality: "2k", gptImageQuality: "high" })).spec, "2k/high");
    const prices = [
        { channel: "apimart", model: "gemini-nano-banana-3", spec: "2k", price: 0.6 },
        { channel: "apimart", model: "gemini-nano-banana-3", spec: "2k/high", price: 0.8 },
    ];
    assert.equal(lwSellPrice({ model: NB3, quality: "2k", gptImageQuality: "high" }, { provider: "apimart" }, prices), 0.8);
    assert.equal(lwSellPrice({ model: NB3, quality: "2k", gptImageQuality: "minimal" }, { provider: "apimart" }, prices), 0.6);
    assert.equal(lwSellPrice({ model: NB3, quality: "2k" }, { provider: "apimart" }, prices), 0.6);
});

test("8K is Nano Banana 3 only; a leftover 8K on another Mart model sends 4K", () => {
    assert.equal(apiMartResolution({ model: NB3, quality: "8k" }), "8K");
    assert.equal(apiMartResolution({ model: "apimart::nano-banana-pro", quality: "8k" }), "4K");
    assert.equal(apiMartImageRequestSpec({ model: "apimart::nano-banana-pro", quality: "8k" }, "x").body.resolution, "4K");
    // 2.1 checks its sizes itself; the canvas turns 8K into 4K before it gets there.
    assert.throws(() => apiMartImageRequestSpec({ model: "apimart::nano-banana-2.1", quality: "8k" }, "x"), /不支持分辨率 8k/);
});

test("Nano Banana 3 cost, admin price rows and selling price agree", () => {
    for (const [quality, usd] of [["1k", 0.02688], ["2k", 0.04032], ["4k", 0.09072], ["8k", 0.27216]]) {
        assert.equal(apiMartImagePrice({ model: NB3, quality }), usd, quality);
    }
    const rows = priceCatalog().filter((r) => r.model === "gemini-nano-banana-3");
    assert.deepEqual(rows.map((r) => [r.label, r.spec, r.cost, Boolean(r.wide)]), [
        ["Nano Banana 3", "1k", 0.1801, false],
        ["Nano Banana 3", "2k", 0.2701, false],
        ["Nano Banana 3", "4k", 0.6078, false],
        ["Nano Banana 3 · 8K", "8k", 1.8235, true],
        ["Nano Banana 3 · 深度思考", "1k/high", 0.1801, false],
        ["Nano Banana 3 · 深度思考", "2k/high", 0.2701, false],
        ["Nano Banana 3 · 深度思考", "4k/high", 0.6078, false],
        ["Nano Banana 3 · 8K · 深度思考", "8k/high", 1.8235, true],
    ]);
    const prices = ["1k", "2k", "4k", "8k"].map((spec, i) => ({ channel: "apimart", model: "gemini-nano-banana-3", spec, price: [0.4, 0.6, 1.2, 3.6][i] }));
    for (const [quality, price] of [["1k", 0.4], ["2k", 0.6], ["4k", 1.2], ["8k", 3.6]]) {
        assert.equal(lwSellPrice({ model: NB3, quality }, { provider: "apimart" }, prices), price, quality);
    }
    // The relay charges 8K at the 8K price, and the dearest size when several disagree.
    const target = new URL("https://api.apimart.ai/v1/images/generations");
    assert.deepEqual(describeRequest(target, { model: "gemini-nano-banana-3", resolution: "8K", n: 1 }), { model: "gemini-nano-banana-3", spec: "8k", count: 1 });
    assert.equal(describeRequest(target, { model: "gemini-nano-banana-3", resolution: "8K", imageSize: "1k" }).spec, "8k");
});

test("canvas: 8K appears only for Nano Banana 3 and other models never send 8K", () => {
    assert.match(bundle, /lwNano3QualityOptions=\[\.\.\.hX,\{value:"8k",label:"8K"\}\]/);
    assert.match(bundle, /items:pr\(t\.model\)\.toLowerCase\(\)==="nano-banana-3"\?lwNano3QualityOptions:hX,/);
    assert.match(bundle, /\?\[\.\.\.Z2e,\{value:"8k",label:"8K"\}\]:Z2e\)\.map/);
    assert.match(bundle, /if\(t==="8k"\)return pr\(lwModel\|\|""\)\.toLowerCase\(\)==="nano-banana-3"\?"8k":"4k"/);
    // Generation (P0) and the price estimate (pke) both turn a leftover 8K into 4K for other models.
    const clamp = '(lwC=>String(lwC?.quality||"").toLowerCase()==="8k"&&pr(lwC?.model||lwC?.imageModel||"").toLowerCase()!=="nano-banana-3"?{...lwC,quality:"4k"}:lwC)';
    assert.ok(bundle.includes(`async function P0(e,t,n,r,o){const a=${clamp}(RX(`));
    assert.ok(bundle.includes(`function pke(e,t=!1){e=${clamp}(e);`));
    // Same 14 ratios as Nano Banana 2.1, Google group, own name.
    assert.ok(bundle.includes('function nanoRatioPresets(e){return ["nano-banana-2.1","nano-banana-3"].includes(pr(e).toLowerCase())?NANO_21_RATIO_PRESETS'));
    assert.ok(bundle.includes('function isNanoRatioModel(e){return jMe(e)||["nano-banana-2.1","nano-banana-3"].includes(pr(e).toLowerCase())}'));
    assert.ok(bundle.includes('t==="nano-banana-3"?"Nano Banana 3":t==="nano-banana-2.1"'));
    assert.ok(bundle.includes('pr(t)==="nano-banana-3"?"Nano Banana 3":pr(t)==="nano-banana-2.1"'));
    assert.match(bundle, /r\.includes\("banana"\)\|\|r\.includes\("gemini"\)\|\|n\.includes\("google"\)\?"Google"/);
});

test("canvas: Nano Banana 3 has thinking, background and layer choices; layer images become nodes", () => {
    assert.match(bundle, /lwNano3ThinkingOptions=\[\{value:"minimal",label:"Minimal"\},\{value:"medium",label:"Medium"\},\{value:"high",label:"High"\}\]/);
    // background reuses the GPT list (自动 / 不透明 / 透明), thinking shows its value with the GPT quality icon
    assert.match(bundle, /items:APIMART_GPT_BACKGROUND_OPTIONS,widthClass:"w-\[84px\]",onOpenChange:f,onChange:C=>a\(e\.id,\{apimartBackground:C\}\)/);
    assert.match(bundle, /items:lwNano3ThinkingOptions,icon:y\.jsx\(Ig,/);
    assert.match(bundle, /APIMART_GPT_BACKGROUND_OPTIONS\.map\(k=>y\.jsx\(GL,\{selected:apiMartGptBackground\(e\)===k\.value/);
    assert.match(bundle, /lwNano3LayerOptions=\[\{value:"off",label:"不分层"\},\{value:"on",label:"分层"\}\]/);
    // toolbar and settings popover
    assert.equal(bundle.split("items:lwNano3ThinkingOptions").length - 1, 1);
    assert.equal(bundle.split("lwNano3ThinkingOptions.map(").length - 1, 1);
    assert.match(bundle, /onChange:C=>a\(e\.id,\{apimartNanoLayers:C\}\)/);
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
