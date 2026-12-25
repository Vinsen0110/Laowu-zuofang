// 2026-12-18 音频节点的三种功能和「我的音色」：
// 配音（可照连着的视频配声音、可用我的音色）、分轨（一段音频拆成几条音轨）、翻配（视频对白翻成别的语言）。
// 分轨、翻配各有自己的价格，先按连着的素材长度估算扣，做完按平台给的实际秒数多退少补。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { lwAudioSeconds, lwAudioSellPrice } from "../account-pricing.js";
import { saveChannel, savePrice } from "../account/channels.js";
import { openMemoryDatabase } from "../account/db.js";
import { describeRequest } from "../account/describe.js";
import { describeLedgerEntry } from "../account/ledger-view.js";
import { droppedBeforeSending, relay } from "../account/relay.js";
import { adjustBalance, login, register, userFromSession } from "../account/service.js";
import {
    apiMartAudioDubbingSpec, apiMartAudioRequestSpec, apiMartAudioResult, apiMartAudioSeparateSpec, apiMartAudioTask,
    readyApiMartVoice, uploadApiMartVideo,
} from "../apimart-api.js";
import { checkVoiceSample, voiceReference } from "../audio-voices.js";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const AUDIO = "https://api.apimart.ai/v1/audios/generations";
const target = new URL(AUDIO);

test("分轨: one recording, a description (or the default), and the input length for our charge", () => {
    const { body } = apiMartAudioSeparateSpec({ model: "apimart::seed-audio-1.5" }, "", "data:audio/wav;base64,AA", 10400);
    assert.deepEqual(body, {
        model: "seed-audio-1.5", task_type: "separate", prompt: "将这段音频拆成人声、音效和背景音乐。",
        audio_urls: ["data:audio/wav;base64,AA"], output_format: "mp3", lw_estimate_seconds: 33,
    });
    assert.throws(() => apiMartAudioSeparateSpec({}, "", ""), /先连一段/);
    assert.deepEqual(describeRequest(target, body), { model: "seed-audio-1.5", spec: "separate", count: 33, unit: "秒", bySeconds: true });
});

test("翻配: a video link, the target language, the finished video and (when asked) subtitles", () => {
    const { body } = apiMartAudioDubbingSpec({ model: "seed-audio-1.5", audioLanguage: "en", audioSubtitles: "on" }, "https://v.test/a.mp4", 61000);
    assert.deepEqual(body, {
        model: "seed-audio-1.5", task_type: "dubbing", video_urls: ["https://v.test/a.mp4"], output_format: "mp3",
        dubbing_config: { target_language: "en" }, include: ["video_url", "subtitles.srt"], lw_estimate_seconds: 61,
    });
    assert.equal(body.prompt, undefined, "dubbing sends no prompt");
    assert.deepEqual(apiMartAudioDubbingSpec({ audioLanguage: "xx" }, "https://v").body.dubbing_config, { target_language: "zh" });
    assert.deepEqual(describeRequest(target, body), { model: "seed-audio-1.5", spec: "dubbing", count: 61, unit: "秒", bySeconds: true });
    // Without a stated length: 30 s up front; never below 5.
    assert.equal(describeRequest(target, { ...body, lw_estimate_seconds: undefined }).count, 30);
    assert.equal(describeRequest(target, { ...body, lw_estimate_seconds: 1 }).count, 5);
});

test("配音 with a connected video: the video goes as a link and comes back with its sound", () => {
    const { body } = apiMartAudioRequestSpec({ model: "seed-audio-1.5" }, "你好", [], { videoUrl: "https://v.test/a.mp4" });
    assert.deepEqual(body.video_urls, ["https://v.test/a.mp4"]);
    assert.deepEqual(body.include, ["video_url"]);
    assert.equal(apiMartAudioTask({ audioTask: "nope" }), "generate");
});

test("a finished task: every track with its kind, the dubbed video, subtitles", () => {
    assert.deepEqual(apiMartAudioResult({
        duration_ms: 31000,
        audios: [{ url: ["https://x/1.mp3", "https://x/2.mp3"], items: [{ type: "speaker", description: "女声" }, { type: "bgm", description: "钢琴" }] }],
        dubbed_video: { url: "https://x/v.mp4" },
        subtitles: [{ format: "srt", url: "https://x/s.srt" }],
    }), {
        durationMs: 31000,
        tracks: [
            { url: "https://x/1.mp3", type: "speaker", label: "人声", description: "女声" },
            { url: "https://x/2.mp3", type: "bgm", label: "背景音乐", description: "钢琴" },
        ],
        videoUrl: "https://x/v.mp4",
        subtitles: [{ format: "srt", url: "https://x/s.srt" }],
    });
});

test("canvas price: 分轨 is the input length × 3 tracks, 翻配 the video length, each at its own price", () => {
    const c = { model: "apimart::seed-audio-1.5" };
    assert.equal(lwAudioSeconds({ ...c, audioTask: "separate" }, "", 0, 10400), 33);
    assert.equal(lwAudioSeconds({ ...c, audioTask: "dubbing" }, "", 0, 61000), 61);
    const prices = [{ channel: "apimart", model: "seed-audio-1.5", spec: "", price: 0.05 }];
    assert.equal(lwAudioSellPrice({ ...c, audioTask: "separate" }, "", 0, prices, 10400), null, "no price of its own → not on sale");
    assert.equal(lwAudioSellPrice({ ...c, audioTask: "separate" }, "", 0, [...prices, { channel: "apimart", model: "seed-audio-1.5", spec: "separate", price: 0.02 }], 10400), 0.66);
});

test("video upload: multipart to /uploads/videos, 3-day storage, at most 50 MB", async () => {
    let seen;
    const url = await uploadApiMartVideo({ apiKey: "sk" }, new Blob(["v"], { type: "video/mp4" }), {
        fetchImpl: async (u, init) => { seen = { u, init }; return Response.json({ url: "https://cdn.test/v.mp4" }); },
    });
    assert.equal(url, "https://cdn.test/v.mp4");
    assert.match(seen.u, /\/uploads\/videos\?retention_days=3$/);
    assert.ok(seen.init.body instanceof FormData);
    await assert.rejects(uploadApiMartVideo({ apiKey: "sk" }, { size: 51 * 1024 * 1024, type: "video/mp4" }), /50 MB/);
});

test("我的音色: registered, waited for until active, and its file:// reference used", async () => {
    const answers = [{ data: { id: "vo-1", status: "processing" } }, { data: { id: "vo-1", status: "active", reference: "file://voice-abc" } }];
    const calls = [];
    const voice = await readyApiMartVoice({ apiKey: "sk" }, new Blob(["x"], { type: "audio/wav" }), "小美", {
        sleep: async () => {}, fetchImpl: async (u, init) => { calls.push(`${init.method} ${new URL(u).pathname}`); return Response.json(answers.shift()); },
    });
    assert.equal(voice.reference, "file://voice-abc");
    assert.deepEqual(calls, ["POST /v1/audios/voices", "GET /v1/audios/voices/vo-1"]);
    assert.throws(() => checkVoiceSample(new Blob(["x"], { type: "audio/wav" }), 1500), /至少要 2 秒/);
    assert.throws(() => checkVoiceSample(new Blob(["x"], { type: "audio/wav" }), 31000), /最多 30 秒/);
    assert.throws(() => checkVoiceSample(new Blob(["x"], { type: "video/mp4" }), 5000), /MP3 或 WAV/);
});

// A project folder in memory, shaped like the File System Access handles the canvas gets.
function memoryFolder() {
    const files = new Map();
    const dirs = new Map();
    const dir = (prefix) => ({
        async getDirectoryHandle(name, { create } = {}) {
            const key = prefix + name + "/";
            if (!dirs.has(key)) { if (!create) throw Object.assign(new Error("nf"), { name: "NotFoundError" }); dirs.set(key, true); }
            return dir(key);
        },
        async getFileHandle(name, { create } = {}) {
            const key = prefix + name;
            if (!files.has(key) && !create) throw Object.assign(new Error("nf"), { name: "NotFoundError" });
            return {
                async getFile() { const v = files.get(key); return v instanceof Blob ? v : new Blob([v ?? ""]); },
                async createWritable() { return { write: async (v) => { files.set(key, v); }, close: async () => {} }; },
            };
        },
        async removeEntry(name) { files.delete(prefix + name); },
    });
    return { root: dir(""), files };
}

test("我的音色 in the project folder: kept recording, registered once, again only when its reference is old", async () => {
    const { addVoice, listVoices, removeVoice } = await import("../audio-voices.js");
    const { root, files } = memoryFolder();
    const voice = await addVoice(root, new Blob(["wav"], { type: "audio/wav" }), "小美", { durationMs: 5000 });
    assert.ok(files.has(`我的音色/${voice.file}`), "the recording is in 我的音色/");
    assert.deepEqual((await listVoices(root)).map((v) => v.name), ["小美"]);
    let registered = 0;
    const register = async () => { registered += 1; return { id: "vo", reference: `file://voice-${registered}` }; };
    const t0 = Date.parse("2026-12-18T00:00:00Z");
    assert.equal(await voiceReference(root, voice.id, {}, { register, now: () => t0 }), "file://voice-1");
    assert.equal(await voiceReference(root, voice.id, {}, { register, now: () => t0 + 3600e3 }), "file://voice-1", "fresh: not registered again");
    assert.equal(await voiceReference(root, voice.id, {}, { register, now: () => t0 + 61 * 3600e3 }), "file://voice-2", "old: registered again from the kept file");
    assert.deepEqual(await removeVoice(root, voice.id), []);
    assert.ok(!files.has(`我的音色/${voice.file}`));
    await assert.rejects(voiceReference(root, voice.id, {}, { register }), /找不到选中的音色/);
});

// ---------- relay ----------
const db = await openMemoryDatabase();
test.after(() => db.close());
await register(db, { email: "tasks@test.com", password: "password123" });
const { token } = await login(db, { email: "tasks@test.com", password: "password123" });
const buyer = await userFromSession(db, token);
await saveChannel(db, { id: "apimart", apiKey: "sk-mart", enabled: true });
await savePrice(db, { channel: "apimart", model: "seed-audio-1.5", spec: "", price: "0.05" });
await adjustBalance(db, buyer.id, 5000, { kind: "admin", note: "test" });
const balance = async () => (await userFromSession(db, token)).balanceMilli;
const post = (url, body) => new Request(`http://127.0.0.1:4173/api/account/relay?url=${encodeURIComponent(url)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const get = (url) => new Request(`http://127.0.0.1:4173/api/account/relay?url=${encodeURIComponent(url)}`);

test("relay: 分轨 needs a price of its own; the length hint is ours and never reaches the platform", async () => {
    const body = apiMartAudioSeparateSpec({ model: "seed-audio-1.5" }, "", "data:audio/wav;base64,AA", 10400).body;
    await assert.rejects(relay(db, buyer, post(AUDIO, body), { fetchImpl: async () => Response.json({}) }), /还没开放余额生成/);
    await savePrice(db, { channel: "apimart", model: "seed-audio-1.5", spec: "separate", price: "0.02" });
    let sent;
    const before = await balance();
    await (await relay(db, buyer, post(AUDIO, body), {
        fetchImpl: async (_u, init) => { sent = JSON.parse(new TextDecoder().decode(init.body)); return Response.json({ code: 200, data: [{ task_id: "sep-1" }] }); },
    })).text();
    assert.equal(await balance(), before - 660, "33 s × ฿0.02");
    assert.equal(sent.lw_estimate_seconds, undefined);
    assert.equal(sent.task_type, "separate");
    // Settled by the seconds of all tracks together.
    await (await relay(db, buyer, get("https://api.apimart.ai/v1/tasks/sep-1"), {
        fetchImpl: async () => Response.json({ data: { status: "completed", result: { audios: [{ url: ["https://x/1.mp3", "https://x/2.mp3"] }], duration_ms: 20500 } } }),
    })).text();
    assert.equal(await balance(), before - 420, "21 s × ฿0.02 in the end");
});

test("relay: 我的音色 registration and lookups are free; the account's voice list stays closed", async () => {
    const before = await balance();
    const form = new FormData();
    form.set("file", new Blob(["x"], { type: "audio/wav" }), "v.wav");
    const reg = new Request(`http://127.0.0.1:4173/api/account/relay?url=${encodeURIComponent("https://api.apimart.ai/v1/audios/voices")}`, { method: "POST", body: form });
    await (await relay(db, buyer, reg, { fetchImpl: async () => Response.json({ data: { id: "vo-1", status: "processing" } }) })).text();
    await (await relay(db, buyer, get("https://api.apimart.ai/v1/audios/voices/vo-1"), { fetchImpl: async () => Response.json({ data: { id: "vo-1", status: "active" } }) })).text();
    assert.equal(await balance(), before);
    await assert.rejects(relay(db, buyer, get("https://api.apimart.ai/v1/audios/voices"), { fetchImpl: async () => Response.json({}) }), /不能通过余额调用/);
    await assert.rejects(relay(db, buyer, get("https://api.apimart.ai/v1/audios/voices?page=1"), { fetchImpl: async () => Response.json({}) }), /不能通过余额调用/);
});

test("canvas wiring: the job picker, 我的音色, and what comes back is placed next to the node", () => {
    assert.match(bundle, /MART_AUDIO_TASK_ITEMS=\[\{value:"generate",label:"配音"\},\{value:"separate",label:"分轨"\},\{value:"dubbing",label:"翻配"\}\]/);
    assert.match(bundle, /import\{listVoices as lwListVoices,addVoice as lwAddVoice,removeVoice as lwRemoveVoice,voiceReference as lwVoiceReference\}from"\.\.\/audio-voices\.js\?v=20261224-shrink-01"/);
    // Q0, the settings a generation runs with, reads them from the node (the panel reads them too).
    assert.match(bundle, /audioTask:t\?\.metadata\?\.audioTask\|\|"generate",audioLanguage:t\?\.metadata\?\.audioLanguage\|\|"zh",audioSubtitles:t\?\.metadata\?\.audioSubtitles\|\|"off",audioMyVoice:t\?\.metadata\?\.audioMyVoice\|\|""/);
    assert.match(bundle, /y\.jsx\(MartMyVoices,\{open:r,refs:lwVRefs,value:e\.audioMyVoice\|\|"",onChange:k=>t\("audioMyVoice",k\)\}\)/);
    assert.match(bundle, /projectRoot:\(\)=>Zo\.current\?\.root\|\|null,addNodes:/);
    assert.match(bundle, /videos:st\.referenceVideos,onSubmitted/);
    assert.match(bundle, /setTimeout\(\(\)=>lwPlaceAudioExtras\(Mn,Wr\),0\)/);
    assert.match(bundle, /setTimeout\(\(\)=>lwPlaceAudioExtras\(O\.id,yr\),0\)/);
    assert.match(bundle, /function lwAudioReady\(e,t,n,r\)\{return e==="separate"\?n\.length===1:e==="dubbing"\?r\.length===1:/);
});

test("balance records name the job in Chinese", () => {
    assert.deepEqual(describeLedgerEntry({ kind: "usage", note: "apimart seed-audio-1.5 separate 33秒", amount: -660 }),
        { tag: "扣费", title: "Seed Audio 1.5 · 分轨", detail: "33 秒" });
    assert.equal(describeLedgerEntry({ kind: "usage", note: "apimart seed-audio-1.5 dubbing 61秒", amount: -100 }).title, "Seed Audio 1.5 · 视频翻配");
});

test("a job without the right material says so (翻配 with a recording connected, 分轨 with nothing)", () => {
    assert.ok(bundle.includes("翻配要连一段视频：现在连的是音频，翻配用不了。把视频节点连到这里，或把「功能」换成「配音」"));
    assert.ok(bundle.includes("分轨要先连一段音频：从音频节点拉一条线到这里"));
    assert.match(bundle, /\(lwAudioRefs\.length\|\|lwAudioVideos\.length\|\|lwAudioJob!=="generate"\)\?y\.jsx\(MartAudioRefs/);
});

test("a connected recording can be saved as 我的音色 in one click", () => {
    assert.ok(bundle.includes("把连着的「${w.label}」存为音色"));
    assert.match(bundle, /lwFromRef=async w=>\{d\(""\),m\(!0\);try\{const x=await lwAddVoice\(root\(\),await lwNodeAudioBlob\(w\.nodeId\)/);
    assert.match(bundle, /y\.jsx\(MartAudioVoice,\{config:t,refs:lwARefs,/);
});

test("我的音色: a refused sample says why in Chinese; a dropped line is tried again", async () => {
    const rejected = async () => new Response(JSON.stringify({ error: { message: "The voice sample was rejected. Use a wav or mp3 file of 2-30 seconds (at most 15 MB) with clear speech." } }), { status: 400 });
    await assert.rejects(readyApiMartVoice({ apiKey: "sk" }, new Blob(["x"], { type: "audio/wav" }), "", { fetchImpl: rejected, sleep: async () => {} }), /要真人清楚说话的录音/);
    let tries = 0;
    const flaky = async () => { tries += 1; if (tries < 3) throw new TypeError("fetch failed"); return Response.json({ data: { id: "vo", status: "active", reference: "file://voice-ok" } }); };
    const voice = await readyApiMartVoice({ apiKey: "sk" }, new Blob(["x"], { type: "audio/wav" }), "", { fetchImpl: flaky, sleep: async () => {} });
    assert.equal(voice.reference, "file://voice-ok");
    assert.equal(tries, 3);
});

test("relay: a line that drops while connecting is tried again; one that drops after sending is not", async () => {
    const tls = Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("Client network socket disconnected before secure TLS connection was established"), { code: "ECONNRESET" }) });
    const midway = Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("socket hang up"), { code: "ECONNRESET" }) });
    assert.equal(droppedBeforeSending(tls), true);
    assert.equal(droppedBeforeSending(midway), false);
    globalThis.__lwRelayRetryMs = 0;
    let calls = 0;
    const res = await relay(db, buyer, get("https://api.apimart.ai/v1/tasks/none-1"), {
        fetchImpl: async () => { calls += 1; if (calls < 5) throw tls; return Response.json({ data: { status: "processing" } }); },
    });
    assert.equal(res.status, 200);
    assert.equal(calls, 5, "up to 5 tries");
    calls = 0;
    await assert.rejects(relay(db, buyer, get("https://api.apimart.ai/v1/tasks/none-2"), { fetchImpl: async () => { calls += 1; throw midway; } }), /连接平台失败/);
    assert.equal(calls, 1, "after sending: no second try");
    delete globalThis.__lwRelayRetryMs;
});

test("老屋 Agent knows 分轨 / 翻配 / 我的音色 and checks what each needs connected", async () => {
    const agent = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");
    assert.match(agent, /task: \{ type: "string", enum: \["generate", "separate", "dubbing"\]/);
    assert.match(agent, /my_voice: \{ type: "string"/);
    assert.match(agent, /meta\.audioLanguage = code;/);
    assert.match(agent, /是分轨，要恰好连一段有内容的音频/);
    assert.match(agent, /是翻配，要恰好连一段有内容的视频/);
    assert.match(agent, /【我的音色】\$\{myVoices\.length/);
    assert.match(agent, /await refreshVoices\(\);\n\s+user\.context = /);
    assert.match(agent, /AI 生成的声音存不了/);
});

test("lwPlaceAudioExtras avoids overlapping existing nodes below and to the right of the audio node", async () => {
    const vm = await import("node:vm");
    const start = bundle.indexOf("function lwFreeAudioSpot(");
    const end = bundle.indexOf("function lke(", start);
    const existing = [
        { id: "a0", type: "audio", position: { x: 100, y: 100 }, width: 320, height: 140 },
        // Occupies the default track slot directly below a0
        { id: "block-below", type: "audio", position: { x: 100, y: 280 }, width: 320, height: 140 },
        // Occupies the default video slot directly to the right of a0
        { id: "block-right", type: "video", position: { x: 516, y: 100 }, width: 360, height: 220 },
    ];
    let addedNodes = [];
    let addedLinks = [];
    let seq = 0;
    const ctx = {
        Ne: { Audio: "audio", Video: "video", Text: "text" },
        da: "success",
        cn: () => `id-${++seq}`,
        IA: (type) => (type === "audio" ? { width: 320, height: 140 } : type === "video" ? { width: 360, height: 220 } : { width: 300, height: 180 }),
        zc: (type, center, meta) => {
            const s = ctx.IA(type);
            return { id: `n-${++seq}`, type, position: { x: center.x - s.width / 2, y: center.y - s.height / 2 }, width: s.width, height: s.height, metadata: meta };
        },
        og: (k) => ({ content: k.url || "" }),
        rg: (v) => ({ content: v.url || "" }),
        globalThis: {
            __lwCanvasApi: {
                nodes: () => existing,
                addNodes: (nodes, links) => { addedNodes = nodes; addedLinks = links; },
            },
        },
    };
    const lwPlaceAudioExtras = vm.runInNewContext(`${bundle.slice(start, end)};lwPlaceAudioExtras`, ctx);
    lwPlaceAudioExtras("a0", {
        lwExtras: {
            task: "dubbing",
            tracks: [{ url: "t2.mp3", lwLabel: "背景音乐" }],
            video: { url: "dub.mp4" },
            subtitles: ["1\n00:00:00,000 --> 00:00:02,000\nHello"],
        },
    });
    assert.equal(addedNodes.length, 3);
    assert.equal(addedLinks.length, 3);
    const all = [...existing, ...addedNodes];
    for (let i = 0; i < all.length; i += 1) {
        for (let j = i + 1; j < all.length; j += 1) {
            const a = all[i], b = all[j];
            const separated =
                a.position.x + a.width + 24 <= b.position.x ||
                b.position.x + b.width + 24 <= a.position.x ||
                a.position.y + a.height + 24 <= b.position.y ||
                b.position.y + b.height + 24 <= a.position.y;
            assert.ok(separated, `nodes ${a.id} and ${b.id} overlap`);
        }
    }
});
