import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import { describeRequest } from "../account/describe.js";

// 土豆 retired the -async 2.6 models on 2026-11-18 (2.6 went OpenAI-style and synchronous) and brought them back
// on 2026-12-11 ("gpt-image-2.6-sunburst/flare【异步】，支持原生 1k/2k/4k 全参"). The user said 换吧: 2.6 is an async
// task again, so a refresh no longer loses it (tests/canvas-image-resume.test.mjs), and a refused async submit
// (the line taken off again, a size it will not take) falls back to the synchronous line.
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

// An axios-like error, as the relay answers a refused submit.
const httpError = (status) => Object.assign(new Error(`Request failed with status code ${status}`), { isAxiosError: true, response: status ? { status } : undefined });
const R2 = "https://pub-1319f2cb116e4b0a8d8ce240527c6332.r2.dev/image-hub/2026/11/18/a.png";

// asyncSubmit(progress) stands in for the async submit and its polling: it returns the pictures or throws.
function runtime(hostname = "www.vinsen.top", asyncSubmit = () => [{ id: "id", dataUrl: "https://example.test/image/n.png" }]) {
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
        submitImageRequest: async (_config, path, body, _headers, _signal, _async, progress) => {
            calls.push({ url: `https://api.ai-tudou.net/v1${path}`, posted: { url: `https://api.ai-tudou.net/v1${path}`, body } });
            return asyncSubmit(progress);
        },
        Ln: {
            isAxiosError: (e) => Boolean(e?.isAxiosError),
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
        "tudouGptSize", "isTudouGpt26", "tudouGpt26Size", "tudouResultUrl", "tudouNanoSize", "tudouGpt26SyncPayload", "tudouGptImagePayload", "_Me", "Qq",
        "tudouGpt26AsyncRefused", "submitTudouGpt26Sync", "submitTudouGptImages"]) {
        vm.runInContext(functionSource(name), context);
    }
    return { context, calls };
}

const config = (patch = {}) => ({ provider: "tudou", model: "tudou::gpt-image-2.6", systemPrompt: "", ...patch });

test("the synchronous fallback sends a measured pixel size for every ratio at 1K, 2K and 4K", () => {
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

test("text-to-image submits an async task: -async variant model, ratio, resolution and quality", async () => {
    const { context, calls } = runtime("www.vinsen.top", () => [{ id: "id", dataUrl: R2 }]);
    const images = await context.submitTudouGptImages(config({ size: "16:9", quality: "2k", gptImageQuality: "high", tudouGpt25Variant: "sunburst" }), "lake", [], 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.ai-tudou.net/v1/images/generations/async");
    assert.deepEqual(JSON.parse(JSON.stringify(calls[0].posted.body)), { model: "gpt-image-2.6-sunburst-async", prompt: "lake", size: "16:9", resolution: "2k", quality: "high" });
    assert.equal(images[0].dataUrl, "https://www.vinsen.top/api/tudou-image?url=" + encodeURIComponent(R2));
    // The relay prices it under the plain model name, so the saved 2.6 price applies.
    assert.deepEqual(describeRequest(new URL(calls[0].url), calls[0].posted.body), { model: "gpt-image-2.6-sunburst", spec: "2k/high", count: 1 });
    const flare = JSON.parse(JSON.stringify(context.tudouGptImagePayload(config({ size: "auto", quality: "4k", gptImageQuality: "max" }), "p", [])));
    assert.deepEqual(flare, { model: "gpt-image-2.6-flare-async", prompt: "p", size: "1:1", resolution: "4k", quality: "high" });
});

test("image-to-image sends the reference links in `images` with the async task", async () => {
    const { context, calls } = runtime();
    const refs = ["https://img-cdn.ai-tudou.net/i/2026/12/08/a.png", "https://img-cdn.ai-tudou.net/i/2026/12/08/b.png"];
    await context.submitTudouGptImages(config({ size: "1:1", quality: "1k" }), "mix", refs, 1);
    assert.equal(calls[0].url, "https://api.ai-tudou.net/v1/images/generations/async");
    assert.deepEqual(JSON.parse(JSON.stringify(calls[0].posted.body)), { model: "gpt-image-2.6-flare-async", prompt: "mix", size: "1:1", resolution: "1k", quality: "medium", images: refs });
});

test("a refused async submit asks the synchronous line for the same picture", async () => {
    for (const status of [400, 404, 409, 422, 500, 502, 503]) {
        const { context, calls } = runtime("www.vinsen.top", () => { throw httpError(status); });
        const images = await context.submitTudouGptImages(config({ size: "16:9", quality: "2k", gptImageQuality: "high", tudouGpt25Variant: "sunburst" }), "lake", [], 1);
        assert.deepEqual(calls.map((c) => c.url), ["https://api.ai-tudou.net/v1/images/generations/async", "https://api.ai-tudou.net/v1/images/generations"], String(status));
        assert.deepEqual(JSON.parse(JSON.stringify(calls[1].posted.body)), { model: "gpt-image-2.6-sunburst", prompt: "lake", size: "2048x1152", quality: "high", n: 1 });
        assert.equal(images[0].dataUrl, "https://www.vinsen.top/api/tudou-image?url=" + encodeURIComponent(R2));
    }
    // with references: /images/edits, the links in `image`
    const { context, calls } = runtime("www.vinsen.top", () => { throw httpError(503); });
    const refs = ["https://img-cdn.ai-tudou.net/i/2026/12/08/a.png", "https://img-cdn.ai-tudou.net/i/2026/12/08/b.png"];
    await context.submitTudouGptImages(config({ size: "1:1", quality: "1k" }), "mix", refs, 1);
    assert.equal(calls[1].url, "https://api.ai-tudou.net/v1/images/edits");
    assert.deepEqual(JSON.parse(JSON.stringify(calls[1].posted.body)), { model: "gpt-image-2.6-flare", prompt: "mix", size: "1024x1024", quality: "medium", n: 1, image: refs });
    // The synchronous request is priced like the async one (same model, the catch-all price).
    assert.equal(describeRequest(new URL(calls[1].url), calls[1].posted.body).model, "gpt-image-2.6-flare");
});

test("no second try once the task was taken, without an answer, when stopped, or on balance / sign-in / rate limits", async () => {
    const attempt = async (asyncSubmit, signal) => {
        const { context, calls } = runtime("www.vinsen.top", asyncSubmit);
        const error = await context.submitTudouGptImages(config({ quality: "2k" }), "p", [], 1, signal).then(() => null, (e) => e);
        return { error, urls: calls.map((c) => c.url) };
    };
    const asyncOnly = ["https://api.ai-tudou.net/v1/images/generations/async"];
    // the task number came back, then polling failed: that task may still finish and was paid for
    let r = await attempt((progress) => { progress({ progress: 10, stage: "generating", lwImageTask: { id: "task_1" } }); throw httpError(503); });
    assert.equal(r.error?.response?.status, 503);
    assert.deepEqual(r.urls, asyncOnly);
    // no answer (network) / gateway timeout: the submit may have been taken
    for (const status of [undefined, 504, 401, 402, 403, 429]) {
        r = await attempt(() => { throw httpError(status); });
        assert.ok(r.error, String(status));
        assert.deepEqual(r.urls, asyncOnly, String(status));
    }
    // a failed task or another error (not a refused request)
    r = await attempt(() => { throw new Error("图像任务失败"); });
    assert.equal(r.error?.message, "图像任务失败");
    assert.deepEqual(r.urls, asyncOnly);
    // stopped by the user
    r = await attempt(() => { throw httpError(503); }, { aborted: true });
    assert.deepEqual(r.urls, asyncOnly);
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

test("the relay prices the synchronous fallback under the plain model name", () => {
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

// v1.3 (2026-12-11) shipped this bundle with the note 「渠道 1 的 GPT image 2.6 改成后台生成…」 (channel, not supplier).
// v1.7 rebuilt the bundle (channel 5 removed) but kept this pricing module.
test("the GPT 2.6 async bundle and its pricing module are still the ones the page loads", async () => {
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
    const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    const loaded = html.match(/\.\/assets\/(index-B2KJ37fm\.js\?v=[^"]+)"/)[1];
    assert.equal(block.for, loaded);
    assert.doesNotMatch(block.items.join(""), /土豆|tudou/i);
    // The page asks for the pricing module this bundle was built with.
    assert.match(bundle, /account-pricing\.js\?v=20261211-gptasync-01/);
});
