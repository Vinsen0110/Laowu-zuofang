// 2026-12-17 (v2.1): Muse Image 2.0 joins channel 2 as "muse-image-2" (sent as muse-image-2-ext), and
// Muse Video moves to 2.0 (see apimart-video.test.mjs for its request rules).
// Muse Image: 1K / 2K only, eight ratios, up to 10 reference images that together stay under 11 MiB,
// one picture per request, member price $0.0048 (1K) / $0.0072 (2K).
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
    APIMART_IMAGE_MODELS,
    APIMART_MUSE_IMAGE_RATIOS,
    apiMartImagePrice,
    apiMartImageReferenceBudget,
    apiMartImageRequestSpec,
    apiMartResolution,
    uploadApiMartReferenceBlob,
} from "../apimart-api.js";
import { priceCatalog } from "../account/catalog.js";
import { describeRequest } from "../account/describe.js";

const root = new URL("../", import.meta.url);
const bundle = await readFile(new URL("assets/index-B2KJ37fm.js", root), "utf8");
const html = await readFile(new URL("index.html", root), "utf8");
const admin = await readFile(new URL("admin.html", root), "utf8");
const priceTable = await readFile(new URL("canvas-price-table.js", root), "utf8");
const names = await readFile(new URL("display-model-names.js", root), "utf8");
const pricing = await readFile(new URL("account-pricing.js", root), "utf8");

const muse = (patch = {}, images = [], prompt = "红色陶瓷杯") =>
    apiMartImageRequestSpec({ provider: "apimart", model: "apimart::muse-image-2", ...patch }, prompt, images);

test("Muse Image 2.0 is a channel 2 image model with its own request", () => {
    assert.ok(APIMART_IMAGE_MODELS.includes("muse-image-2"));
    assert.deepEqual(APIMART_MUSE_IMAGE_RATIOS, ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"]);
    assert.deepEqual(muse({ quality: "1k", size: "16:9" }), {
        endpoint: "/images/generations",
        body: { model: "muse-image-2-ext", prompt: "红色陶瓷杯", aspect_ratio: "16:9", resolution: "1K", n: 1 },
    });
    // "auto" sends no ratio: 1:1 without images, the images' shape with them.
    assert.deepEqual(muse({ quality: "2k", size: "auto" }, ["https://u/cup.png"]).body,
        { model: "muse-image-2-ext", prompt: "红色陶瓷杯", resolution: "2K", n: 1, image_urls: ["https://u/cup.png"] });
    // A pixel size counts when its shape is one of the eight.
    assert.equal(muse({ size: "2048x1152" }).body.aspect_ratio, "16:9");
    // 2026-12-18: any whole-number ratio from 1:4 to 4:1 is accepted (Mart's update).
    assert.equal(muse({ size: "4:5" }).body.aspect_ratio, "4:5");
    assert.throws(() => muse({ size: "1:5" }), /1:4 到 4:1/);
    assert.throws(() => muse({ size: "1000x1300" }), /不支持尺寸比例/);
    assert.throws(() => muse({}, [], "  "), /请输入提示词/);
    assert.throws(() => muse({}, ["file:///tmp/a.png"]), /参考图必须是 HTTP\(S\) URL/);
    assert.doesNotThrow(() => muse({}, Array.from({ length: 10 }, (_, i) => `https://u/${i}.png`)));
    assert.throws(() => muse({}, Array.from({ length: 11 }, (_, i) => `https://u/${i}.png`)), /一次最多 10 个素材/);
    // Nothing it does not take: no quality, size, seed or output format.
    for (const field of ["quality", "size", "seed", "negative_prompt", "output_format", "background", "thinking_level"]) {
        assert.equal(field in muse({ quality: "2k", size: "1:1", gptImageQuality: "high", apimartBackground: "transparent" }).body, false, field);
    }
});

test("Muse Image stops at 2K and is priced per size", () => {
    const at = (quality) => ({ provider: "apimart", model: "apimart::muse-image-2", quality });
    assert.deepEqual(["auto", "1k", "2k", "4k", "8k", "high"].map((q) => apiMartResolution(at(q))), ["1K", "1K", "2K", "2K", "2K", "2K"]);
    assert.deepEqual(["1k", "2k", "4k"].map((q) => apiMartImagePrice(at(q))), [0.0048, 0.0072, 0.0072]);
    // Other models keep their 4K and 8K.
    assert.equal(apiMartResolution({ model: "apimart::nano-banana-3", quality: "8k" }), "8K");
    assert.equal(apiMartResolution({ model: "apimart::nano-banana-pro", quality: "4k" }), "4K");
});

test("Muse Image shares its 11 MiB between the reference images; other models get no budget", () => {
    const config = { model: "apimart::muse-image-2" };
    assert.equal(apiMartImageReferenceBudget(config, 1), Math.floor(11 * 1024 * 1024 * 0.97));
    assert.equal(apiMartImageReferenceBudget(config, 4), Math.floor(11 * 1024 * 1024 * 0.97 / 4));
    assert.equal(apiMartImageReferenceBudget(config, 0), undefined);
    assert.equal(apiMartImageReferenceBudget({ model: "apimart::nano-banana-3" }, 4), undefined);
});

test("the relay charges Muse Image by size, and the admin price table has a 1K and a 2K row", () => {
    const target = new URL("https://api.apimart.ai/v1/images/generations");
    assert.deepEqual(describeRequest(target, muse({ quality: "2k" }).body), { model: "muse-image-2-ext", spec: "2k", count: 1 });
    const rows = priceCatalog().filter((r) => r.model === "muse-image-2-ext");
    assert.deepEqual(rows.map((r) => [r.label, r.spec, r.costText]), [["Muse Image 2.0", "1k", "$0.0048"], ["Muse Image 2.0", "2k", "$0.0072"]]);
    const video = priceCatalog().find((r) => r.model === "muse-video-ext");
    assert.deepEqual([video.label, video.costText], ["视频 · Muse Video 2 · 720p（每秒）", "$0.012"]);
    assert.match(admin, /if \(r\.label\.startsWith\("Muse Image"\)\) return \{ id: "museimg"/);
    assert.match(admin, /\["muse", "Muse Image"\]/);
});

test("canvas: Muse Image shows 1K / 2K, its eight ratios, its name, and shares the 11 MiB", () => {
    // Names (menus, node title) and the Meta group/icon come from "muse" in the id.
    assert.match(bundle, /t==="muse-image-2"\?"Muse Image 2\.0":t==="seedream-5\.5"\?"Seedream 5\.5":t==="nano-banana-3"/);
    assert.match(bundle, /pr\(t\)==="muse-image-2"\?"Muse Image 2\.0":pr\(t\)==="seedream-5\.5"\?"Seedream 5\.5":pr\(t\)==="nano-banana-3"/);
    assert.match(bundle, /r\.includes\("muse"\)\?"Meta"/);
    assert.match(names, /\["muse-image-2", "Muse Image 2\.0"\]/);
    assert.match(names, /\["muse-video-ext", "Muse Video 2"\]/);
    // Resolution: no 4K in the node popover or the toolbar; a stored 4K/8K reads as 2K.
    assert.match(bundle, /pr\(e\.model\)\.toLowerCase\(\)==="muse-image-2"\?Z2e\.filter\(k=>k\.value!=="4k"\):Z2e/);
    assert.match(bundle, /pr\(t\.model\)\.toLowerCase\(\)==="muse-image-2"\?hX\.filter\(k=>k\.value!=="4k"\):hX/);
    assert.match(bundle, /function vX\(e,lwModel\)\{const t=\(e\|\|"auto"\)\.toLowerCase\(\);if\(pr\(lwModel\|\|""\)\.toLowerCase\(\)==="muse-image-2"&&\["8k","4k","high"\]\.includes\(t\)\)return"2k";/);
    // Ratios (12-18): the whole Pro list plus 1:2 … 4:1, and switching to it resets a ratio it lacks to auto.
    assert.match(bundle, /function nanoRatioPresets\(e\)\{if\(pr\(e\)\.toLowerCase\(\)==="seedream-5\.5"\)return\[[^;]+;return pr\(e\)\.toLowerCase\(\)==="muse-image-2"\?\[\.\.\.NANO_PRO_RATIO_PRESETS,\.\.\.MUSE_IMAGE_EXTRA_RATIO_PRESETS\.filter\(/);
    assert.match(bundle, /\["nano-banana-2\.1","nano-banana-3","muse-image-2","seedream-5\.5"\]\.includes\(pr\(e\)\.toLowerCase\(\)\)/);
    // References: each image gets its share of 11 MiB.
    assert.match(bundle, /validateApiMartNano21ReferenceBytes\(a,referenceBytes\)\},apiMartImageReferenceBudget\(a,n\.length\)\)/);
    assert.match(bundle, /apiMartImageReferenceBudget,[^}]*\}from"\.\.\/apimart-api\.js\?v=20261229-v39-01"/);
    // Canvas price table: 1K and 2K columns.
    assert.match(priceTable, /if \(model === "muse-image-2"\) return add\(model, "Muse Image 2\.0", \{ sizes: \["1k", "2k"\] \}\);/);
});

test("canvas: the video toolbar lists only the reference modes a model has", () => {
    assert.match(bundle, /items:MART_VIDEO_REF_ITEMS\.filter\(k=>lwOpts\.refModes\.includes\(k\.value\)\)/);
    // Muse Video's third way (12-17): first frame plus references, between 首帧尾帧 and 全能参考 in both menus.
    // 12-18: 尾帧 after 首帧, 改视频 / 续拍 last, in both menus.
    assert.ok(bundle.includes('MART_VIDEO_REF_ITEMS=[{value:"first",label:"首帧"},{value:"last",label:"尾帧"},{value:"firstlast",label:"首尾帧"},{value:"frames",label:"智能帧"},{value:"firstref",label:"首帧＋参考"},{value:"i2v",label:"图生视频"},{value:"reference",label:"全能参考"},{value:"v2v",label:"视频转视频"},{value:"edit",label:"改视频"},{value:"extend",label:"续拍"}]'));
    assert.ok(bundle.includes('["last","尾帧"],["firstlast","\\u9996\\u5C3E\\u5E27"],["frames","智能帧"],["firstref","\\u9996\\u5E27\\uFF0B\\u53C2\\u8003"],["i2v","图生视频"],["reference","\\u5168\\u80FD\\u53C2\\u8003"],["v2v","视频转视频"],["edit","改视频"],["extend","续拍"]]'));
    // Settings hint: the new mode explained, and the reference count follows the model (no fixed 1–9).
    assert.ok(bundle.includes("firstref:`\\u56FE\\u7247 1 \\u662F\\u89C6\\u9891\\u7684\\u7B2C\\u4E00\\u5E27"));
    assert.ok(bundle.includes("reference:`\\u8FDE 1\\u2013${apiMartVideoOptions(e.model||e.videoModel).maxImages} \\u5F20\\u56FE"));
});

test("Muse version tags (v2.1; the bundle, pricing and channel 2 module moved on in v2.2, the price table in v2.3 and v2.4, all of them in v2.5)", () => {
    assert.equal((html.match(/\.\/assets\/index-B2KJ37fm\.js\?v=20261230-v44-02/g) || []).length, 2);
    assert.match(html, /display-model-names\.js\?v=20261229-v39-01/);
    assert.match(html, /canvas-price-table\.js\?v=20261229-v39-01/);
    // One copy of each module: the bundle and the pricing module ask for the same tags.
    assert.match(bundle, /from"\.\.\/account-pricing\.js\?v=20261229-v39-01"/);
    assert.match(pricing, /from "\.\/apimart-api\.js\?v=20261229-v39-01"/);
    assert.match(pricing, /from "\.\/account\/describe\.js\?v=20261229-v39-01"/);
});

// A real Muse picture (WebP with XMP + C2PA chunks) was refused by the upload endpoint on 2026-12-17.
test("a reference upload refused as invalid image content is redrawn once and sent again", async () => {
    const original = new Blob([Uint8Array.from([1, 2, 3, 4])], { type: "image/webp" });
    const redrawn = new Blob([Uint8Array.from([9, 9])], { type: "image/webp" });
    const refused = () => new Response(JSON.stringify({ error: { message: "invalid image content" } }), { status: 400, headers: { "Content-Type": "application/json" } });
    const ok = () => new Response(JSON.stringify({ data: { url: "https://cdn.example/ok.webp" } }), { status: 200, headers: { "Content-Type": "application/json" } });
    const sent = [];
    let prepared;
    const url = await uploadApiMartReferenceBlob({ model: "muse-video-ext", apiKey: "k" }, original, {
        maxBytes: 5_000_000,
        decodeImage: async () => ({ image: {}, width: 1280, height: 720, dispose() {} }),
        encodeImage: async (image, width, height) => {
            assert.deepEqual([width, height], [1280, 720], "redrawn at the same size");
            return redrawn;
        },
        onPrepared: (blob) => { prepared = blob; },
        fetchImpl: async (_url, init) => {
            sent.push(init.body.get("file").size);
            return sent.length === 1 ? refused() : ok();
        },
    });
    assert.equal(url, "https://cdn.example/ok.webp");
    assert.deepEqual(sent, [original.size, redrawn.size]);
    assert.equal(prepared, redrawn);

    // Other upload errors are not retried, and a second refusal reads in Chinese.
    const once = [];
    await assert.rejects(uploadApiMartReferenceBlob({ apiKey: "k" }, original, {
        fetchImpl: async () => { once.push(1); return new Response(JSON.stringify({ error: { message: "file too large" } }), { status: 400 }); },
    }), /file too large/);
    assert.equal(once.length, 1);
    await assert.rejects(uploadApiMartReferenceBlob({ apiKey: "k" }, original, {
        decodeImage: async () => ({ image: {}, width: 8, height: 8, dispose() {} }),
        encodeImage: async () => redrawn,
        fetchImpl: async () => refused(),
    }), /参考图上传被拒绝（图片内容无效）/);
});

test("Muse Video is called \"Muse Video 2\" everywhere (owner's word, 12-17), with no \"2.0\" left in code", async () => {
    for (const file of ["apimart-api.js", "display-model-names.js", "canvas-price-table.js", "assets/index-B2KJ37fm.js", "account/catalog.js"]) {
        const text = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
        assert.doesNotMatch(text, /Muse Video 2\.0/, file);
    }
    assert.match(names, /\["muse-video-ext", "Muse Video 2"\]/);
});

test("MAGI is called \"MAGI 2\" with a space everywhere (owner's word, 12-17)", async () => {
    for (const file of ["apimart-api.js", "display-model-names.js", "canvas-price-table.js", "assets/index-B2KJ37fm.js", "account/catalog.js"]) {
        const text = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
        assert.doesNotMatch(text, /label: "MAGI-2"|"MAGI-2"\]/, file);
    }
    assert.match(names, /\["magi-2", "MAGI 2"\]/);
});

test("MiniMax H3 Max is written with a space, like H3 Lite (owner's word, 12-18)", async () => {
    const api = await readFile(new URL("../apimart-api.js", import.meta.url), "utf8");
    assert.match(api, /"MiniMax-H3-Max": \{ label: "MiniMax H3 Max",/);
    assert.match(names, /\["MiniMax-H3-Max", "MiniMax H3 Max"\]/);
    assert.doesNotMatch(api + names, /"MiniMax H3-Max"/);
});
