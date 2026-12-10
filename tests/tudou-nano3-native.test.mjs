import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import * as apimart from "../apimart-api.js";
import { lwSellPrice } from "../account-pricing.js";
import { saveChannel, savePrice } from "../account/channels.js";
import { openMemoryDatabase } from "../account/db.js";
import { describeRequest, inlineInputHashes, LONG_WAIT_MS, longWaitDispatcher, nativeImageCounter, relay } from "../account/relay.js";
import { adjustBalance, ledger, login, register, userFromSession } from "../account/service.js";
import { TUDOU_INLINE_TOTAL_MAX_BYTES, tudouInlineReferences } from "../tudou-reference-upload.js";

// 土豆香蕉 3 (12-10): transparent background and layers only work on the Gemini-native endpoint (real tests: the
// async one ignores them), so only those requests go native. Thinking is ignored on both (round 3), so it is hidden.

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
    const match = bundle.match(new RegExp(`(?:const |,)${name}=(\\[[^\\]]*\\])[;,]`));
    assert.ok(match, `${name} must exist in the shipped bundle`);
    return `var ${name}=${match[1]};`;
}

function runtime() {
    const posts = [];
    const context = vm.createContext({
        ...apimart,
        URL,
        TUDOU_BASE_URL: "https://api.ai-tudou.net",
        pr: (value) => String(value).split("::").at(-1),
        Zq: (_config, prompt) => prompt,
        cn: () => "id",
        wA: () => ({ Authorization: "Bearer test", "Content-Type": "application/json" }),
        reportImageTaskProgress: () => {},
        tudouGptImagePayload: () => ({ async: true }),
        submitImageRequest: async (_config, path, body) => {
            posts.push({ url: `async:${path}`, body });
            return [{ id: "id", dataUrl: "https://example.test/a.png" }];
        },
        tudouResultUrl: (url) => url,
        isTudouGpt26: () => false,
        Ln: {
            post: async (url, body) => {
                posts.push({ url, body });
                return { data: context.reply };
            },
        },
    });
    const names = ["isTudouSite", "isTudouNano3Model", "tudouResolution", "localTudouRequestBase", "closestTudouAspectRatio", "sW", "Tm", "oW",
        "geminiResponseLayers", "geminiNoImageMessage", "WMe", "tudouNano3NativeOptions", "tudouNano3NativeRatio", "tudouNano3NativePayload",
        "tudouNano3NativeImages", "submitTudouNano3Native", "submitTudouGptImages"];
    vm.runInContext([constSource("TUDOU_NANO_ASPECT_RATIOS"), ...names.map(functionSource)].join("\n"), context);
    return { context, posts };
}

const tudou = (patch = {}) => ({ provider: "tudou", baseUrl: "https://api.ai-tudou.net", apiKey: "k", model: "tudou::nano-banana-3", quality: "1k", size: "1:1", systemPrompt: "", ...patch });

test("only 土豆香蕉 3 with transparent background or layers goes native; a thinking level is not sent", () => {
    const { context } = runtime();
    const options = (patch) => context.tudouNano3NativeOptions(tudou(patch));
    assert.equal(options({}), null, "plain request stays async");
    assert.equal(options({ apimartBackground: "opaque", gptImageQuality: "medium" }), null);
    assert.deepEqual({ ...options({ apimartBackground: "transparent" }) }, { layers: false, transparent: true, thinking: "" });
    assert.deepEqual({ ...options({ apimartNanoLayers: "on" }) }, { layers: true, transparent: true, thinking: "" }, "layers always ask for transparent, like Mart");
    assert.equal(options({ gptImageQuality: "high" }), null, "thinking alone stays async (土豆 ignores the level)");
    assert.deepEqual({ ...options({ apimartNanoLayers: "on", gptImageQuality: "minimal" }) }, { layers: true, transparent: true, thinking: "" }, "a level left from Mart is not sent");
    assert.equal(context.tudouNano3NativeOptions(tudou({ model: "tudou::nano-banana-pro", apimartNanoLayers: "on" })), null);
    assert.equal(context.tudouNano3NativeOptions({ ...tudou({ apimartNanoLayers: "on" }), provider: "apimart", baseUrl: "https://api.apimart.ai" }), null);
});

test("the native request carries the reference inline, the layer sentence, TRANSPARENT and thinking", () => {
    const { context } = runtime();
    const body = context.tudouNano3NativePayload(tudou({ quality: "8k", size: "2:1" }), "拆开", ["data:image/png;base64,UkVG"], { layers: true, transparent: true, thinking: "high" });
    assert.deepEqual(JSON.parse(JSON.stringify(body)), {
        contents: [{ role: "user", parts: [{ inlineData: { mimeType: "image/png", data: "UkVG" } }, { text: `拆开\n\n${apimart.APIMART_NANO3_LAYER_PROMPT}` }] }],
        generationConfig: {
            responseModalities: ["TEXT", "IMAGE"],
            // 2:1 is not a native ratio: the closest one is sent.
            imageConfig: { aspectRatio: "16:9", imageSize: "8K", background: "TRANSPARENT" },
            thinkingConfig: { thinkingLevel: "high" },
        },
    });
    const plain = context.tudouNano3NativePayload(tudou({ size: "auto" }), "猫", [], { layers: false, transparent: true, thinking: "" });
    assert.deepEqual(JSON.parse(JSON.stringify(plain.generationConfig)), { responseModalities: ["TEXT", "IMAGE"], imageConfig: { imageSize: "1K", background: "TRANSPARENT" } });
});

test("text-to-image goes to the native endpoint and drops a reference handed back unchanged", async () => {
    const { context, posts } = runtime();
    context.reply = { candidates: [{ content: { parts: [
        { inlineData: { mimeType: "image/png", data: "VGhvdWdodA==" }, thought: true },
        { inlineData: { mimeType: "image/png", data: "QkFDSw==" } },
        { inlineData: { mimeType: "image/png", data: "UkVG" } },
        { inlineData: { mimeType: "image/png", data: "QVBQTEU=" } },
    ] } }] };
    const images = await context.submitTudouNano3Native(tudou({ apimartNanoLayers: "on" }), "拆开", ["data:image/png;base64,UkVG"], 1, undefined, undefined, { layers: true, transparent: true, thinking: "" });
    assert.equal(posts[0].url, "https://api.ai-tudou.net/v1beta/models/gemini-nano-banana-3:generateContent");
    assert.deepEqual([...images].map((i) => i.dataUrl), ["data:image/png;base64,QkFDSw==", "data:image/png;base64,QVBQTEU="]);

    const viaAsyncEntry = await context.submitTudouGptImages(tudou({ apimartBackground: "transparent" }), "猫", [], 1);
    assert.equal(posts[1].url, posts[0].url, "the shared entry point routes native too");
    assert.equal(viaAsyncEntry.length, 3);
    await context.submitTudouGptImages(tudou(), "猫", [], 1);
    assert.equal(posts[2].url, "async:/images/generations/async", "a plain request stays async");
});

test("image-to-image reads references inline (no 土豆 upload) only for native requests", () => {
    const start = bundle.indexOf("if(isTudouSite(a)){if(r)throw");
    const branch = bundle.slice(start, bundle.indexOf("if(a.apiFormat===\"gemini\")", start));
    assert.match(branch, /nativeOptions=tudouNano3NativeOptions\(h\);if\(nativeOptions\)\{const g=await tudouInlineReferences\(n,/);
    assert.match(branch, /return await submitTudouNano3Native\(h,l,g,i,o\?\.signal,o\?\.onProgress,nativeOptions\)\}const g=await Promise\.all\(n\.map\(v=>tudouReferenceSource\(/);
    assert.match(bundle, /import\{tudouReferenceSource,tudouInlineReferences\}from"\.\.\/tudou-reference-upload\.js\?v=20261210-nano3native-01"/);
});

test("土豆香蕉 3 shows background and layers; thinking and 固定/官方 stay Mart's", () => {
    assert.match(bundle, /pr\(t\.model\)\.toLowerCase\(\)==="nano-banana-3"\?y\.jsxs\(y\.Fragment,\{children:\[APIMART_GPT_MODE_OPTIONS\.length>1&&!isTudouSite\(u\)\?/);
    assert.match(bundle, /pr\(e\.model\)\.toLowerCase\(\)==="nano-banana-3"\?y\.jsxs\(y\.Fragment,\{children:\[APIMART_GPT_MODE_OPTIONS\.length>1&&!isTudouSite\(activeImageSite\)\?/);
    assert.match(bundle, /isTudouSite\(u\)\?null:y\.jsx\(n\$,\{value:apiMartNano3Thinking\(t\),items:lwNano3ThinkingOptions,/, "toolbar");
    assert.match(bundle, /isTudouSite\(activeImageSite\)\?null:y\.jsxs\("div",\{className:"space-y-2\.5",children:\[y\.jsx\(A0,\{color:n\.node\.muted,children:"思考程度"\}\)/, "settings");
});

test("the shown price does not change with these options (土豆 charges per call)", () => {
    const prices = [["1k", 0.2], ["4k", 0.35]].map(([spec, price]) => ({ channel: "tudou", model: "gemini-nano-banana-3", spec, price }));
    for (const patch of [{}, { apimartNanoLayers: "on" }, { apimartBackground: "transparent" }, { gptImageQuality: "high" }]) {
        assert.equal(lwSellPrice({ model: "tudou::nano-banana-3", quality: "1k", ...patch }, { provider: "tudou" }, prices), 0.2);
    }
    const { context } = runtime();
    const body = context.tudouNano3NativePayload(tudou({ quality: "4k" }), "猫", [], { layers: true, transparent: true, thinking: "high" });
    assert.deepEqual(describeRequest(new URL("https://api.ai-tudou.net/v1beta/models/gemini-nano-banana-3:generateContent"), JSON.parse(JSON.stringify(body))),
        { model: "gemini-nano-banana-3", spec: "4k", count: 1 });
});

// ---------- relay ----------

const answer = (parts) => JSON.stringify({ candidates: [{ content: { role: "model", parts } }], usageMetadata: { candidatesTokenCount: 10 } });
const sha = (text) => createHash("sha256").update(text).digest("hex");

test("the counter skips thought pictures and a reference handed back, wherever the text is cut", () => {
    const text = answer([
        { text: "好的" },
        { thought: true, inlineData: { mimeType: "image/png", data: "VEhPVUdIVDE=" } },
        { inlineData: { mimeType: "image/png", data: "VEhPVUdIVDI=" }, thought: true },
        { inlineData: { mimeType: "image/png", data: "QkFDSw==" }, thoughtSignature: "c2ln" },
        { inlineData: { data: "UkVG", mimeType: "image/png" } },
        { inline_data: { mime_type: "image/png", data: "QVBQTEU=" } },
    ]);
    for (const size of [1, 2, 3, 7, 16, 64, text.length]) {
        const counter = nativeImageCounter(new Set([sha("UkVG")]));
        for (let i = 0; i < text.length; i += size) counter.feed(text.slice(i, i + size));
        assert.deepEqual(counter.finish(), { images: 2, thoughts: 2, echoes: 1 }, `chunks of ${size}`);
    }
    const none = nativeImageCounter();
    none.feed(JSON.stringify({ candidates: [{ finishReason: "SAFETY", content: { parts: [{ text: "blocked" }] } }] }));
    assert.deepEqual(none.finish(), { images: 0, thoughts: 0, echoes: 0 });
    assert.deepEqual([...inlineInputHashes({ contents: [{ parts: [{ text: "x" }, { inlineData: { data: "UkVG" } }] }] })], [sha("UkVG")]);
});

const db = await openMemoryDatabase();
test.after(() => db.close());
await register(db, { email: "owner@test.com", password: "password123" });
await register(db, { email: "buyer@test.com", password: "password123" });
const { token } = await login(db, { email: "buyer@test.com", password: "password123" });
const buyer = await userFromSession(db, token);
await saveChannel(db, { id: "tudou", apiKey: "sk-tudou" });
await savePrice(db, { channel: "tudou", model: "gemini-nano-banana-3", spec: "1k", price: "0.2" });
await adjustBalance(db, buyer.id, 5000, { kind: "admin", note: "test" });
const balance = async () => (await userFromSession(db, token)).balanceMilli;
const NATIVE = "https://api.ai-tudou.net/v1beta/models/gemini-nano-banana-3:generateContent";
const relayRequest = (target, body) => new Request(`http://127.0.0.1:4173/api/account/relay?url=${encodeURIComponent(target)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const nativeBody = { contents: [{ role: "user", parts: [{ inlineData: { mimeType: "image/png", data: "UkVG" } }, { text: "拆开" }] }], generationConfig: { imageConfig: { imageSize: "1K", background: "TRANSPARENT" } } };
const streamed = (text) => async () => new Response(new ReadableStream({
    start(controller) {
        const bytes = new TextEncoder().encode(text);
        for (let i = 0; i < bytes.length; i += 5) controller.enqueue(bytes.slice(i, i + 5));
        controller.close();
    },
}), { headers: { "Content-Type": "application/json" } });

test("native layers: each extra new picture is charged at the plain price, the handed-back reference is not", async () => {
    const before = await balance();
    const res = await relay(db, buyer, relayRequest(NATIVE, nativeBody), { fetchImpl: streamed(answer([
        { inlineData: { mimeType: "image/png", data: "QkFDSw==" } },
        { inlineData: { mimeType: "image/png", data: "UkVG" } },
        { inlineData: { mimeType: "image/png", data: "QVBQTEU=" } },
        { inlineData: { mimeType: "image/png", data: "UEVBUg==" } },
    ])) });
    assert.equal(JSON.parse(await res.text()).candidates[0].content.parts.length, 4, "the answer passes through untouched");
    assert.equal(await balance(), before - 600, "1 paid + 2 extra layers");
    const [last] = await ledger(db, buyer.id, 1);
    assert.equal(last.note, "tudou gemini-nano-banana-3 1k（分层多出 2 张）");
});

test("native: one new picture costs the one price; only thoughts or the reference back is refunded", async () => {
    let before = await balance();
    await (await relay(db, buyer, relayRequest(NATIVE, nativeBody), { fetchImpl: streamed(answer([{ inlineData: { mimeType: "image/png", data: "TkVX" } }])) })).text();
    assert.equal(await balance(), before - 200);
    before = await balance();
    await (await relay(db, buyer, relayRequest(NATIVE, nativeBody), { fetchImpl: streamed(answer([
        { inlineData: { mimeType: "image/png", data: "VEhPVUdIVA==" }, thought: true },
        { inlineData: { mimeType: "image/png", data: "UkVG" } },
    ])) })).text();
    assert.equal(await balance(), before, "no new picture: refunded");
    assert.match((await ledger(db, buyer.id, 1))[0].note, /平台未返回图片/);
});

test("native calls may wait 15 minutes for the platform (layers took 218 s at 1K); other calls keep the default", async () => {
    assert.equal(LONG_WAIT_MS, 15 * 60 * 1000);
    const agent = await longWaitDispatcher();
    assert.ok(agent && typeof agent.dispatch === "function", "Node's own fetch agent class is found");
    assert.equal(await longWaitDispatcher(), agent, "made once");
    const seen = [];
    const fetchImpl = (body) => async (url, init) => {
        seen.push({ url: String(url), dispatcher: init.dispatcher });
        return streamed(body)();
    };
    await (await relay(db, buyer, relayRequest(NATIVE, nativeBody), { fetchImpl: fetchImpl(answer([{ inlineData: { mimeType: "image/png", data: "TE9ORw==" } }])) })).text();
    await (await relay(db, buyer, relayRequest("https://api.ai-tudou.net/v1/images/generations/async", { model: "gemini-nano-banana-3-async", resolution: "1k", prompt: "猫" }),
        { fetchImpl: fetchImpl(JSON.stringify({ code: 200, data: { task_id: "tudou-nb3-wait" } })) })).text();
    assert.equal(seen[0].dispatcher, agent);
    assert.equal(seen[1].dispatcher, undefined);
});

test("async 土豆香蕉 3 tasks still never charge extra images", async () => {
    await (await relay(db, buyer, relayRequest("https://api.ai-tudou.net/v1/images/generations/async", { model: "gemini-nano-banana-3-async", resolution: "1k", prompt: "猫" }),
        { fetchImpl: async () => new Response(JSON.stringify({ code: 200, data: { task_id: "tudou-nb3-async" } }), { headers: { "Content-Type": "application/json" } }) })).text();
    const [row] = await db.query("SELECT extra_image_milli FROM lw_tasks WHERE task_id = 'tudou-nb3-async'");
    assert.equal(Number(row.extra_image_milli), 0);
});

// ---------- references ----------

test("native references are sent as the pictures themselves, all within the inline limit", async () => {
    const MB = 1024 * 1024;
    const small = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
    const big = new Blob([new Uint8Array(10 * MB)], { type: "image/png" });
    const sizes = [];
    const out = await tudouInlineReferences([{ dataUrl: "a" }, { dataUrl: "b" }], {
        fetchImpl: async (url) => new Response(url === "a" ? small : big),
        decodeImage: async () => ({ image: "img", width: 4000, height: 3000, dispose() {} }),
        encodeImage: async (_image, w, h, quality) => {
            const size = Math.round(w * h * quality * 0.8);
            sizes.push(size);
            return new Blob([new Uint8Array(size)], { type: "image/webp" });
        },
    });
    assert.equal(out[0], "data:image/png;base64,AQID", "a small one goes untouched");
    assert.match(out[1], /^data:image\/webp;base64,/);
    assert.ok(Buffer.from(out[1].split(",")[1], "base64").length <= TUDOU_INLINE_TOTAL_MAX_BYTES / 2, "each takes its share of the limit");
    assert.ok(sizes.length > 1);
});
