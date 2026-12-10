import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import { describeRequest } from "../account/describe.js";

// 土豆 retired the -async 2.6 models on 2026-11-18; 2.6 is now OpenAI-style and synchronous.
const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");

function functionSource(name) {
    let start = bundle.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, `${name} must exist in the shipped bundle`);
    if (bundle.slice(start - 6, start) === "async ") start -= 6;
    for (let end = bundle.indexOf("}", start); end !== -1; end = bundle.indexOf("}", end + 1)) {
        const candidate = bundle.slice(start, end + 1);
        try {
            new vm.Script(`(${candidate})`);
            return candidate;
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
        }
    }
    throw new Error(`Cannot extract ${name}`);
}

function constSource(name) {
    const match = bundle.match(new RegExp(`(?:const |,)${name}=(\\{[^;]*\\}|\\[[^\\]]*\\])[;,]`));
    assert.ok(match, `${name} must exist in the shipped bundle`);
    return `var ${name}=${match[1]};`;
}

function runtime(hostname = "www.vinsen.top") {
    const calls = [];
    const context = vm.createContext({
        location: { hostname, origin: `https://${hostname}` },
        URL,
        pr: (value) => String(value).split("::").at(-1),
        jMe: (value) => String(value).startsWith("nano-banana-pro"),
        Zq: (_config, prompt) => prompt,
        xA: (_config, path) => `https://api.ai-tudou.net/v1${path}`,
        wA: () => ({ Authorization: "Bearer test" }),
        cn: () => "id",
        reportImageTaskProgress: () => {},
        closestTudouAspectRatio: (w, h, list) => list.reduce((best, r) => {
            const [a, b] = r.split(":").map(Number);
            const off = Math.abs(Math.log((w / h) / (a / b)));
            return off < best.off ? { r, off } : best;
        }, { r: undefined, off: Infinity }).r,
        isTudouNanoImageConfig: (e) => /nano-banana/.test(String(e?.model || "")),
        submitImageRequest: async (_config, path, body) => {
            calls.push({ url: `https://api.ai-tudou.net/v1${path}`, posted: { url: `https://api.ai-tudou.net/v1${path}`, body } });
            return [{ id: "id", dataUrl: "https://example.test/image/n.png" }];
        },
        Ln: {
            post: async (url, body) => {
                calls.push({ url, posted: { url, body } });
                return { data: { created: 1, data: [{ url: "https://pub-1319f2cb116e4b0a8d8ce240527c6332.r2.dev/image-hub/2026/11/18/a.png" }] } };
            },
        },
    });
    vm.runInContext(constSource("TUDOU_GPT_ASPECT_RATIOS"), context);
    vm.runInContext(constSource("TUDOU_GPT26_PIXELS"), context);
    // 香蕉 3 with transparent background / layers / thinking goes native: tudou-nano3-native.test.mjs.
    context.tudouNano3NativeOptions = () => null;
    for (const name of ["isTudouNano21Model", "isTudouNano3Model", "tudouResolution", "tudouQuality", "tudouGpt25Variant", "tudouBackendModel",
        "tudouGptSize", "isTudouGpt26", "tudouGpt26Size", "tudouResultUrl", "tudouNanoSize", "tudouGptImagePayload", "_Me", "Qq", "submitTudouGptImages"]) {
        vm.runInContext(functionSource(name), context);
    }
    return { context, calls };
}

const config = (patch = {}) => ({ provider: "tudou", model: "tudou::gpt-image-2.6", systemPrompt: "", ...patch });

test("2.6 sends a measured pixel size for every ratio at 1K, 2K and 4K", () => {
    const { context } = runtime();
    for (const [size, quality, expected] of [
        ["auto", "1k", "1024x1024"], ["1:1", "2k", "2048x2048"], ["16:9", "1k", "1536x864"], ["16:9", "2k", "2048x1152"],
        ["9:16", "2k", "1152x2048"], ["3:1", "1k", "1920x640"], ["21:9", "2k", "2688x1152"], ["1:1", "4k", "2880x2880"], ["16:9", "4k", "3840x2160"], ["4:5", "4k", "2576x3216"],
    ]) {
        assert.equal(context.tudouGpt26Size(config({ size, quality })), expected, `${size} ${quality}`);
    }
    for (const sizes of Object.values(context.TUDOU_GPT26_PIXELS)) {
        for (const value of sizes) {
            const [w, h] = value.split("x").map(Number);
            assert.equal(w % 16 + h % 16, 0, value);
            assert.ok(Math.max(w, h) / Math.min(w, h) <= 3, value);
            assert.ok(Math.max(w, h) <= 3840 && w * h <= 3840 * 2160, value);
        }
    }
    assert.deepEqual(Object.keys(context.TUDOU_GPT26_PIXELS).sort(), [...context.TUDOU_GPT_ASPECT_RATIOS].sort());
});

test("text-to-image posts to /images/generations with the variant model, size and quality", async () => {
    const { context, calls } = runtime();
    const images = await context.submitTudouGptImages(config({ size: "16:9", quality: "2k", gptImageQuality: "high", tudouGpt25Variant: "sunburst" }), "lake", [], 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.ai-tudou.net/v1/images/generations");
    assert.equal(calls[0].posted.url, calls[0].url);
    assert.deepEqual(JSON.parse(JSON.stringify(calls[0].posted.body)), { model: "gpt-image-2.6-sunburst", prompt: "lake", size: "2048x1152", quality: "high", n: 1 });
    assert.equal(images[0].dataUrl, "https://www.vinsen.top/api/tudou-image?url=" + encodeURIComponent("https://pub-1319f2cb116e4b0a8d8ce240527c6332.r2.dev/image-hub/2026/11/18/a.png"));
});

test("image-to-image posts the reference URLs in `image` to /images/edits", async () => {
    const { context, calls } = runtime();
    const refs = ["https://img-cdn.ai-tudou.net/i/2026/12/08/a.png", "https://img-cdn.ai-tudou.net/i/2026/12/08/b.png"];
    await context.submitTudouGptImages(config({ size: "1:1", quality: "1k" }), "mix", refs, 1);
    assert.equal(calls[0].url, "https://api.ai-tudou.net/v1/images/edits");
    assert.deepEqual(JSON.parse(JSON.stringify(calls[0].posted.body)), { model: "gpt-image-2.6-flare", prompt: "mix", size: "1024x1024", quality: "medium", n: 1, image: refs });
});

test("Nano Banana goes to the async endpoint: -async model, ratio from the 15-ratio table, resolution, reference links", async () => {
    const { context, calls } = runtime();
    const refs = ["https://img-cdn.ai-tudou.net/i/2026/12/08/a.png"];
    await context.submitTudouGptImages({ provider: "tudou", model: "tudou::nano-banana-pro", systemPrompt: "", size: "16:9", quality: "4k" }, "castle", refs, 1);
    assert.equal(calls[0].url, "https://api.ai-tudou.net/v1/images/generations/async");
    assert.deepEqual(JSON.parse(JSON.stringify(calls[0].posted.body)), { model: "gemini-3-pro-image-preview-async", prompt: "castle", size: "16:9", resolution: "4k", images: refs });
    const payload = (patch) => JSON.parse(JSON.stringify(context.tudouGptImagePayload({ provider: "tudou", model: "tudou::nano-banana-2.1", systemPrompt: "", ...patch }, "p", [])));
    assert.deepEqual(payload({ size: "auto", quality: "1k" }), { model: "gemini-nano-banana-2.1-async", prompt: "p", size: "1:1", resolution: "1k" });
    assert.equal(payload({ size: "1:4", quality: "2k" }).size, "1:3", "a ratio outside the table takes the closest one");
    assert.equal(payload({ size: "2:1" }).size, "2:1");
});

// 2026-12-08: 土豆's image hosts (imagehost / models .ai-tudou.net) first answer from an entry
// address mainland browsers often cannot reach, while our Hong Kong server fetches a 19.5MB 4K
// result in about 4 seconds, so every 土豆 result is shown through our server.
test("土豆 result links (R2 and *.ai-tudou.net) are shown through our server; others are untouched", () => {
    const r2 = "https://pub-fc1a727799c14c8ca8d73d1229fe0f96.r2.dev/image-hub/2026/11/18/d.png";
    assert.equal(runtime().context.tudouResultUrl(r2), `https://www.vinsen.top/api/tudou-image?url=${encodeURIComponent(r2)}`);
    assert.equal(runtime("vinsen0110.github.io").context.tudouResultUrl(r2), `https://www.vinsen.top/api/tudou-image?url=${encodeURIComponent(r2)}`);
    assert.equal(runtime("127.0.0.1").context.tudouResultUrl(r2).startsWith("https://127.0.0.1/api/tudou-image?url="), true);
    for (const hosted of ["https://imagehost.ai-tudou.net/p_1/o_2.png", "https://models.ai-tudou.net/generated/task_1_0.png", "https://mg.ai-tudou.net/a.png"]) {
        assert.equal(runtime().context.tudouResultUrl(hosted), `https://www.vinsen.top/api/tudou-image?url=${encodeURIComponent(hosted)}`);
    }
    for (const other of ["https://api.ai-tudou.net/v1/tasks/x", "https://ai-tudou.net.evil.com/a.png", "https://evil.r2.dev/a.png", "data:image/png;base64,AA=="]) {
        assert.equal(runtime().context.tudouResultUrl(other), other);
    }
});

test("the relay prices the synchronous request under the new model name", () => {
    for (const path of ["generations", "edits"]) {
        const d = describeRequest(new URL(`https://api.ai-tudou.net/v1/images/${path}`), { model: "gpt-image-2.6-flare", prompt: "x", size: "2048x2048", quality: "high", n: 1 });
        assert.deepEqual(d, { model: "gpt-image-2.6-flare", spec: "high", count: 1 });
    }
});

test("the image proxy accepts only 土豆's R2 image-hub links besides ai-tudou.net", async () => {
    const server = await readFile(new URL("../local-preview-server.mjs", import.meta.url), "utf8");
    assert.match(server, /\/\^pub-\[0-9a-f\]\{32\}\\\.r2\\\.dev\$\/\.test\(target\.hostname\) && target\.pathname\.startsWith\("\/image-hub\/"\)/);
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
    assert.match(html, /\/\^pub-\[0-9a-f\]\{32\}\\\.r2\\\.dev\$\/\.test\(target\.hostname\) && target\.pathname\.indexOf\("\/image-hub\/"\) === 0/);
});

// 2026-12-10: 土豆 opened gemini-nano-banana-3-async (1K/2K ¥0.088, 4K ¥0.12, 8K ¥0.20 per image).
test("土豆香蕉 3 goes to the same async endpoint, with 8K; 2.1 and Pro stay at 4K", async () => {
    const { context, calls } = runtime();
    await context.submitTudouGptImages({ provider: "tudou", model: "tudou::nano-banana-3", systemPrompt: "", size: "9:16", quality: "8k" }, "castle", [], 1);
    assert.equal(calls[0].url, "https://api.ai-tudou.net/v1/images/generations/async");
    assert.deepEqual(JSON.parse(JSON.stringify(calls[0].posted.body)), { model: "gemini-nano-banana-3-async", prompt: "castle", size: "9:16", resolution: "8k" });
    // The relay prices it as gemini-nano-banana-3 at 8k.
    assert.deepEqual(describeRequest(new URL(calls[0].url), calls[0].posted.body), { model: "gemini-nano-banana-3", spec: "8k", count: 1 });
    assert.equal(context.tudouResolution({ model: "tudou::nano-banana-3", quality: "4k" }), "4k");
    assert.equal(context.tudouResolution({ model: "tudou::nano-banana-pro", quality: "8k" }), "4k", "only 香蕉 3 has 8K; a leftover 8K means the largest size, as the toolbar shows");
    assert.equal(context.tudouResolution({ model: "tudou::gpt-image-2.6", quality: "8k" }), "4k");
});

test("土豆香蕉 3 shows thinking, background and layers but not Mart's 固定/官方, and is listed for 土豆", () => {
    assert.match(bundle, /:pr\(t\.model\)\.toLowerCase\(\)==="nano-banana-3"\?y\.jsxs\(y\.Fragment,\{children:\[APIMART_GPT_MODE_OPTIONS\.length>1&&!isTudouSite\(u\)\?/);
    assert.match(bundle, /isTudouNano21Model\(n\)\?"gemini-nano-banana-2\.1":isTudouNano3Model\(n\)\?"gemini-nano-banana-3":jMe\(n\)/);
    assert.match(bundle, /if\(isTudouNano3Model\(t\)\)return r==="8k"\?\.2:r==="4k"\?\.12:\.088;/);
    assert.match(bundle, /displayModel:isTudouNano21Model\(e\)\?"nano-banana-2\.1":isTudouNano3Model\(e\)\?"nano-banana-3":"nano-banana-pro"/);
});
