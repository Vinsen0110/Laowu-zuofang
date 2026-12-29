// 2026-12-29 (v3.9): Seedream 5.5 joins channel 2 as "seedream-5.5" (sent as seedream-5-5).
// 1K / 2K go as a size tier (ratio in size, tier in resolution), 4K as exact pixels per ratio, up to 10
// reference images, one picture per request. Every reference image is billed on top (spec "image").
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import {
    APIMART_IMAGE_MODELS,
    APIMART_SEEDREAM_RATIOS,
    apiMartImagePrice,
    apiMartImageReferenceFee,
    apiMartImageRequestSpec,
} from "../apimart-api.js";
import { priceCatalog } from "../account/catalog.js";
import { describeRequest } from "../account/describe.js";
import { lwSellPrice } from "../account-pricing.js";

const root = new URL("../", import.meta.url);
const bundle = await readFile(new URL("assets/index-B2KJ37fm.js", root), "utf8");
const admin = await readFile(new URL("admin.html", root), "utf8");
const priceTable = await readFile(new URL("canvas-price-table.js", root), "utf8");
const names = await readFile(new URL("display-model-names.js", root), "utf8");
const agent = await readFile(new URL("canvas-assistant.js", root), "utf8");

const body = (patch = {}, images = [], prompt = "雪山湖泊") =>
    apiMartImageRequestSpec({ provider: "apimart", model: "apimart::seedream-5.5", ...patch }, prompt, images).body;
const target = new URL("https://api.apimart.ai/v1/images/generations");

test("Seedream 5.5 is a channel 2 image model with its own request", () => {
    assert.ok(APIMART_IMAGE_MODELS.includes("seedream-5.5"));
    assert.deepEqual(APIMART_SEEDREAM_RATIOS, ["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9", "2:1", "1:2"]);
    // Auto ratio: the tier alone in size.
    assert.deepEqual(body({ quality: "2k" }), { model: "seedream-5-5", prompt: "雪山湖泊", size: "2K", n: 1 });
    assert.deepEqual(body({ quality: "auto" }).size, "1K");
    // A ratio: size is the ratio, resolution the tier.
    assert.deepEqual(body({ quality: "1k", size: "16:9" }, ["https://u/a.png", "https://u/b.png"]),
        { model: "seedream-5-5", prompt: "雪山湖泊", size: "16:9", resolution: "1K", n: 1, image_urls: ["https://u/a.png", "https://u/b.png"] });
    // 4K: exact pixels from the docs' table, no resolution; auto at 4K is 1:1.
    assert.deepEqual(body({ quality: "4k", size: "16:9" }), { model: "seedream-5-5", prompt: "雪山湖泊", size: "3840x2160", n: 1 });
    assert.equal(body({ quality: "4k", size: "9:16" }).size, "2160x3840");
    assert.equal(body({ quality: "4k", size: "21:9" }).size, "4368x1872");
    assert.equal(body({ quality: "4k" }).size, "2880x2880");
    assert.equal(body({ quality: "8k" }).size, "2880x2880", "a leftover 8K is its 4K");
});

test("Seedream 5.5 background and format: Mart's defaults (auto, png) go as no field; transparent is always png", () => {
    assert.deepEqual(body({ quality: "2k", apimartBackground: "transparent" }),
        { model: "seedream-5-5", prompt: "雪山湖泊", size: "2K", n: 1, background: "transparent" });
    assert.deepEqual(body({ quality: "2k", apimartBackground: "opaque", apimartOutputFormat: "jpeg" }),
        { model: "seedream-5-5", prompt: "雪山湖泊", size: "2K", n: 1, background: "opaque", output_format: "jpeg" });
    assert.equal(body({ apimartBackground: "transparent", apimartOutputFormat: "jpeg" }).output_format, undefined, "transparent + jpeg → png");
    assert.equal(body({ apimartOutputFormat: "webp" }).output_format, undefined, "a WebP left from GPT → png");
    assert.equal(body({ apimartBackground: "auto", apimartOutputFormat: "png" }).background, undefined);
    // The price does not change.
    assert.equal(describeRequest(target, body({ quality: "2k", apimartBackground: "transparent", apimartOutputFormat: "jpeg" })).spec, "2k");
});

test("Seedream 5.5 refuses what Mart refuses", () => {
    assert.throws(() => body({ size: "4:5" }), /Seedream 5\.5 不支持尺寸比例 4:5/);
    assert.throws(() => body({}, Array.from({ length: 11 }, (_, i) => `https://u/${i}.png`)), /最多可选择 10 张参考图/);
    assert.throws(() => body({}, [], "  "), /请输入提示词/);
    assert.throws(() => body({}, ["file:///x.png"]), /HTTP\(S\) URL/);
});

test("the relay charges Seedream by Mart's pixel tiers and every reference image", () => {
    const at = (b) => describeRequest(target, b);
    assert.deepEqual(at(body({ quality: "1k" })), { model: "seedream-5-5", spec: "1k", count: 1 });
    assert.deepEqual(at(body({ quality: "2k", size: "16:9" }, ["a", "b", "c"].map((x) => `https://u/${x}.png`))),
        { model: "seedream-5-5", spec: "2k", count: 1, extraImages: 3 });
    assert.equal(at(body({ quality: "4k", size: "3:4" })).spec, "4k");
    // Whatever the canvas sends, the body decides: pixels by Mart's tiers, 1.5K as 1K, nothing / auto as 2K.
    assert.equal(at({ model: "seedream-5-5", size: "2048x2048" }).spec, "2k");
    assert.equal(at({ model: "seedream-5-5", size: "1600x1600" }).spec, "1k");
    assert.equal(at({ model: "seedream-5-5", size: "16:9", resolution: "1.5K" }).spec, "1k");
    assert.equal(at({ model: "seedream-5-5" }).spec, "2k");
    assert.equal(at({ model: "seedream-5-5", size: "auto" }).spec, "2k");
    // "16x9" is a ratio, not 144 pixels: it cannot buy a 2K picture at the 1K price.
    assert.equal(at({ model: "seedream-5-5", size: "16x9", resolution: "2K" }).spec, "2k");
    assert.equal(at({ model: "seedream-5-5", size: "16x9" }).spec, "2k");
});

test("cost and price rows: 1K / 2K / 4K and the reference image", () => {
    const price = (quality) => apiMartImagePrice({ model: "seedream-5.5", quality });
    assert.deepEqual(["1k", "2k", "4k"].map(price), [0.016, 0.028, 0.0632]);
    assert.equal(apiMartImageReferenceFee("seedream-5.5"), 0.0064);
    assert.equal(apiMartImageReferenceFee("apimart::seedream-5.5"), 0.0064);
    assert.equal(apiMartImageReferenceFee("muse-image-2"), 0);
    const rows = priceCatalog().filter((r) => r.model === "seedream-5-5").map((r) => [r.label, r.spec, r.costText]);
    assert.deepEqual(rows, [["Seedream 5.5", "1k", "$0.016"], ["Seedream 5.5", "2k", "$0.028"], ["Seedream 5.5", "4k", "$0.0632"],
        ["Seedream 5.5 · 参考图（每张）", "image", "$0.0064"]]);
    // Users' price for the picture is the row saved for its size (references are added by the canvas).
    const prices = [{ channel: "apimart", model: "seedream-5-5", spec: "2k", price: 0.23 }, { channel: "apimart", model: "seedream-5-5", spec: "image", price: 0.05 }];
    assert.equal(lwSellPrice({ provider: "apimart", model: "apimart::seedream-5.5", quality: "2k" }, { provider: "apimart" }, prices), 0.23);
});

test("admin price center: a Seedream card, filter and logo; the reference row reads 参考图/张", () => {
    assert.match(admin, /if \(r\.label\.startsWith\("Seedream"\)\) return \{ id: "seedream", title: "Seedream 5\.5"/);
    assert.match(admin, /\["seedream", "Seedream"\]/);
    assert.match(admin, /seedance\|seedream\|seed audio/);
    assert.match(admin, /r\.label\.includes\("参考图"\) \? "参考图\/张"/);
});

test("canvas: name, ByteDance icon, ten ratios, and the Generate button adds the reference images", () => {
    assert.match(bundle, /t==="seedream-5\.5"\?"Seedream 5\.5"/);
    assert.match(bundle, /pr\(t\)==="seedream-5\.5"\?"Seedream 5\.5"/);
    assert.match(bundle, /r\.includes\("seedream"\)\|\|r\.includes\("seed-audio"\)/);
    assert.match(bundle, /t\.includes\("seedream"\)\|\|t\.includes\("seed-audio"\)\|\|t\.includes\("doubao"\)\?"\.\/icons\/bytedance\.svg"/);
    assert.match(names, /\["seedream-5\.5", "Seedream 5\.5"\]/);
    assert.match(names, /\["seedream", "\.\/icons\/bytedance\.svg"\]/);
    assert.match(bundle, /APIMART_SEEDREAM_RATIOS,APIMART_SEEDREAM_BACKEND_MODEL,apiMartImageReferenceFee,apiMartSeedreamOutputFormat,/);
    // Format (PNG / JPEG, JPEG off with a transparent background) and background, in the toolbar and the node popover.
    assert.ok(bundle.includes('LW_SEEDREAM_FORMAT_OPTIONS=APIMART_GPT_OUTPUT_FORMAT_OPTIONS.filter(k=>k.value!=="webp");'));
    assert.match(bundle, /:pr\(t\.model\)\.toLowerCase\(\)==="seedream-5\.5"\?y\.jsxs\(y\.Fragment,\{children:\[y\.jsx\(n\$,\{value:apiMartSeedreamOutputFormat\(t\),items:LW_SEEDREAM_FORMAT_OPTIONS/);
    assert.match(bundle, /onChange:C=>a\(e\.id,\{apimartBackground:C,\.\.\.C==="transparent"&&apiMartSeedreamOutputFormat\(t\)==="jpeg"\?\{apimartOutputFormat:"png"\}:\{\}\}\)/);
    assert.match(bundle, /pr\(e\.model\)\.toLowerCase\(\)==="seedream-5\.5"\?y\.jsxs\(y\.Fragment,\{children:\[y\.jsxs\("div",\{className:"space-y-2\.5",children:\[y\.jsx\(A0,\{color:n\.node\.muted,children:"输出格式"\}\)/);

    // Ratio presets: Auto plus exactly its ten ratios, each once.
    // The bundle line with MUSE_IMAGE_EXTRA_RATIO_PRESETS and nanoRatioPresets, run on its own.
    const presets = (fn) => vm.runInNewContext(`var ${bundle.match(/NANO_PRO_RATIO_PRESETS=\[[^\]]+\]/)[0]};
        var APIMART_MUSE_IMAGE_MORE_RATIOS=${JSON.stringify(["4:5", "5:4", "1:2", "2:1", "1:3", "3:1", "1:4", "4:1"])};
        var APIMART_SEEDREAM_RATIOS=${JSON.stringify(APIMART_SEEDREAM_RATIOS)};
        var pr=(e)=>String(e).split("::").pop();
        ${bundle.split("\n").find((line) => line.includes("function nanoRatioPresets(e)"))}
        ${fn}`);
    const values = presets('nanoRatioPresets("apimart::seedream-5.5").map(k=>k.value)');
    assert.deepEqual([...values].sort(), ["auto", ...APIMART_SEEDREAM_RATIOS].sort());

    // Button price: picture + references × the reference price (admin: Mart's cost; users: the saved price).
    const scope = { globalThis: { __lwIsAdmin: true, __lwPrices: [{ channel: "apimart", model: "seedream-5-5", spec: "image", price: 0.05 }] },
        APIMART_SITE_ID: "apimart", APIMART_SEEDREAM_BACKEND_MODEL: "seedream-5-5", apiMartImageReferenceFee,
        pr: (e) => String(e).split("::").pop(), Math, Number, pke: () => 0.23 };
    const src = bundle.match(/function lwImageRefFee\(e,refs\)\{.*?\}function lwImagePriceWithRefs\(e,refs\)\{.*?\}(?=\n)/s)[0];
    const run = (code) => vm.runInNewContext(`${src};${code}`, scope);
    assert.equal(run('lwImageRefFee({model:"apimart::seedream-5.5"},2)'), 0.0128);
    scope.globalThis.__lwIsAdmin = false;
    assert.equal(run('lwImagePriceWithRefs({model:"apimart::seedream-5.5"},2)'), 0.33, "2K ¥0.23 + 2 × ¥0.05");
    assert.equal(run('lwImagePriceWithRefs({model:"apimart::seedream-5.5",count:2},1)'), 0.33, "the references go with each request");
    assert.equal(run('lwImagePriceWithRefs({model:"apimart::muse-image-2"},3)'), 0.23, "other models: no reference fee");
    scope.globalThis.__lwPrices = [];
    assert.equal(run('lwImagePriceWithRefs({model:"apimart::seedream-5.5"},1)'), null, "references not priced yet: not for sale");
    assert.equal(run('lwImagePriceWithRefs({model:"apimart::seedream-5.5"},0)'), 0.23, "no references: just the picture");
});

test("price table and 老屋 Agent know Seedream 5.5", () => {
    assert.match(priceTable, /\{ id: "seedream", kind: "image", name: "Seedream", icon: "bytedance\.svg", test: \/seedream\/i \}/);
    assert.match(priceTable, /if \(model === "seedream-5\.5"\)/);
    assert.match(priceTable, /参考图每张另收/);
    assert.ok(priceTable.includes('const NEW_MODELS = ["Seedream 5.5",'));
    assert.match(agent, /Seedream 5\.5（渠道 2 的生图模型）参数：分辨率 1k\/2k\/4k/);
    assert.match(agent, /v3\.9：新增生图模型 Seedream 5\.5（渠道 2）/);
    assert.doesNotMatch(agent, /seedream-5-5|apimart\.ai\/zh\/model/i, "the Agent never names the platform's model id or page");
});
