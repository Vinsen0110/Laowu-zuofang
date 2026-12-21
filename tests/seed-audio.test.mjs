// 2026-12-18 Seed Audio 1.5（渠道 2）：写台词生成配音，可连参考录音借声音；
// 先按台词估算秒数扣费，做完按平台给的实际秒数（duration_ms）多退少补。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { lwAudioSeconds, lwAudioSellPrice } from "../account-pricing.js";
import { priceCatalog } from "../account/catalog.js";
import { saveChannel, savePrice } from "../account/channels.js";
import { openMemoryDatabase } from "../account/db.js";
import { audioSeconds, describeRequest } from "../account/describe.js";
import { describeLedgerEntry } from "../account/ledger-view.js";
import { relay } from "../account/relay.js";
import { adjustBalance, ledger, login, register, userFromSession } from "../account/service.js";
import { recordTask, resultSeconds, settleTask } from "../account/tasks.js";
import {
    apiMartAudioPrice, apiMartAudioPrompt, apiMartAudioRequestSpec, apiMartAudioTask, apiMartAudioTaskPrice, isApiMartAudioModel, queryApiMartAudio, runApiMartAudioGeneration,
} from "../apimart-api.js";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const AUDIO = "https://api.apimart.ai/v1/audios/generations";

test("the words become the platform's prompt: quoted, a set length as [0s:Ns], a connected recording's voice", () => {
    const cfg = { model: "apimart::seed-audio-1.5" };
    assert.equal(apiMartAudioPrompt(cfg, "欢迎来到老屋作坊"), "用自然的语气说道：“欢迎来到老屋作坊”");
    assert.equal(apiMartAudioPrompt({ ...cfg, audioSeconds: "10" }, "欢迎"), "用自然的语气说道：[0s:10s]“欢迎”");
    assert.equal(apiMartAudioPrompt({ ...cfg, audioInstructions: "年轻女声，温柔。" }, "你好", 1), "用 @音频1 的声音，年轻女声，温柔说道：“你好”");
    assert.equal(apiMartAudioPrompt(cfg, "你好", 2), "参考 @音频1、@音频2 的声音说道：“你好”");
    // A script with its own time marks is sent as written; a length that is not offered reads as auto.
    assert.equal(apiMartAudioPrompt({ ...cfg, audioSeconds: "10" }, "[0s:3s]你好[3s:6s]再见"), "[0s:3s]你好[3s:6s]再见");
    assert.equal(apiMartAudioPrompt({ ...cfg, audioSeconds: "7" }, "你好"), "用自然的语气说道：“你好”");
    // Naming a recording yourself keeps the automatic "用 @音频1 的声音" out.
    assert.equal(apiMartAudioPrompt(cfg, "用 @音频1 说：你好", 1), "用自然的语气说道：“用 @音频1 说：你好”");
});

test("request: model, prompt, format, recordings and only the sliders that were moved", () => {
    const spec = apiMartAudioRequestSpec({ model: "apimart::seed-audio-1.5", audioFormat: "WAV", audioSpeechRate: "20", audioPitch: "99", audioLoudness: "0" }, "你好", ["data:audio/wav;base64,AAA"]);
    assert.equal(spec.endpoint, "/audios/generations");
    assert.deepEqual(spec.body, {
        model: "seed-audio-1.5",
        prompt: "用 @音频1 的声音说道：“你好”",
        output_format: "wav",
        audio_urls: ["data:audio/wav;base64,AAA"],
        audio_config: { speech_rate: 20, pitch_rate: 12 },
    });
    assert.deepEqual(Object.keys(apiMartAudioRequestSpec({}, "你好").body), ["model", "prompt", "output_format"]);
    assert.throws(() => apiMartAudioRequestSpec({}, "  "), /请先写要说的话/);
    assert.throws(() => apiMartAudioRequestSpec({}, "你好", Array(7).fill("x")), /最多连 6 段/);
    assert.throws(() => apiMartAudioRequestSpec({}, "字".repeat(10001)), /台词太长了/);
    assert.equal(isApiMartAudioModel("apimart::seed-audio-1.5"), true);
    assert.equal(isApiMartAudioModel("seedance-2.5"), false);
    assert.equal(apiMartAudioPrice({}), 0.0025, "$0.15 a minute");
});

test("estimate: the last time mark, else about 4 Chinese characters or 2.5 English words a second, with room", () => {
    assert.equal(audioSeconds("[0s:10s]“欢迎”"), 12);
    assert.equal(audioSeconds("“" + "字".repeat(40) + "”"), 15, "40 characters ≈ 10 s, ×1.25 + 2");
    assert.equal(audioSeconds("hello there my friend"), 4, "4 words ≈ 1.6 s, ×1.25 + 2");
    assert.equal(audioSeconds(""), 3, "never below 3");
    assert.equal(audioSeconds("[0s:900s]x"), 360, "never above Mart's 6 minutes");
    const d = describeRequest(new URL(AUDIO), { model: "seed-audio-1.5", prompt: "[0s:10s]“欢迎”" });
    assert.deepEqual(d, { model: "seed-audio-1.5", spec: "", count: 12, unit: "秒", bySeconds: true });
    // The canvas shows the same estimate the relay charges.
    const cfg = { model: "apimart::seed-audio-1.5", audioSeconds: "10" };
    assert.equal(lwAudioSeconds(cfg, "欢迎"), 12);
    assert.equal(lwAudioSellPrice(cfg, "欢迎", 0, [{ channel: "apimart", model: "seed-audio-1.5", spec: "", price: 0.05 }]), 0.6);
    assert.equal(lwAudioSellPrice(cfg, "欢迎", 0, []), null, "not priced yet");
});

test("the admin price table has per-second rows for Seed Audio: speech, 分轨, 视频翻配", () => {
    const rows = priceCatalog().filter((r) => r.model === "seed-audio-1.5");
    assert.deepEqual(rows.map((r) => [r.label, r.spec, r.perSecond]), [
        ["音频 · Seed Audio 1.5（每秒）", "", true],
        ["音频 · Seed Audio 1.5 · 分轨（每秒，按每条音轨相加）", "separate", true],
        ["音频 · Seed Audio 1.5 · 视频翻配（每秒）", "dubbing", true],
    ]);
});

test("polling: the result link and the seconds the platform billed", async () => {
    const answers = [
        { data: { status: "processing", progress: 40 } },
        { data: { status: "completed", result: { audios: [{ url: ["https://x.test/a.mp3"] }], duration_ms: 9400 } } },
    ];
    const posts = [];
    const fetchImpl = async (url, init) => {
        if (init?.method === "POST") {
            posts.push(JSON.parse(init.body));
            return Response.json({ code: 200, data: [{ task_id: "aud-1" }] });
        }
        return Response.json(answers.shift());
    };
    const seen = [];
    const result = await runApiMartAudioGeneration({ apiKey: "sk", model: "apimart::seed-audio-1.5" }, "你好", [], {
        fetchImpl, sleep: async () => {}, onSubmitted: (t) => seen.push(t.id),
    });
    assert.deepEqual(seen, ["aud-1"], "the task id is kept at once, for a page refresh");
    assert.deepEqual(result, { url: "https://x.test/a.mp3", durationMs: 9400, tracks: [{ url: "https://x.test/a.mp3", type: "", label: "", description: "" }], taskId: "aud-1" });
    assert.equal(posts[0].model, "seed-audio-1.5");
    assert.deepEqual(await queryApiMartAudio({ apiKey: "sk" }, "aud-2", { fetchImpl: async () => Response.json({ data: { status: "failed", error: { message: "违规" } } }) }),
        { status: "failed", error: "违规" });
});

// ---------- charging ----------

const db = await openMemoryDatabase();
test.after(() => db.close());
await register(db, { email: "voice@test.com", password: "password123" });
const { token } = await login(db, { email: "voice@test.com", password: "password123" });
const buyer = await userFromSession(db, token);
await saveChannel(db, { id: "apimart", apiKey: "sk-mart", enabled: true });
await savePrice(db, { channel: "apimart", model: "seed-audio-1.5", spec: "", price: "0.05" });
await adjustBalance(db, buyer.id, 5000, { kind: "admin", note: "test" });
const balance = async () => (await userFromSession(db, token)).balanceMilli;
const relayRequest = (target, body) => new Request(`http://127.0.0.1:4173/api/account/relay?url=${encodeURIComponent(target)}`, {
    method: body ? "POST" : "GET", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
});

test("relay: charged on the estimate, then settled once by the real seconds — back when shorter, more when longer", async () => {
    const body = { model: "seed-audio-1.5", prompt: "[0s:10s]“欢迎”", output_format: "mp3" };
    const submit = (id) => async () => Response.json({ code: 200, data: [{ task_id: id }] });
    const done = (ms) => async () => Response.json({ data: { status: "completed", result: { audios: [{ url: ["https://x.test/a.mp3"] }], duration_ms: ms } } });

    let before = await balance();
    await (await relay(db, buyer, relayRequest(AUDIO, body), { fetchImpl: submit("aud-short") })).text();
    assert.equal(await balance(), before - 600, "12 s × ฿0.05");
    const [row] = await db.query("SELECT paid_seconds, second_milli FROM lw_tasks WHERE task_id = 'aud-short'");
    assert.deepEqual([Number(row.paid_seconds), Number(row.second_milli)], [12, 50]);
    await (await relay(db, buyer, relayRequest("https://api.apimart.ai/v1/tasks/aud-short"), { fetchImpl: done(9400) })).text();
    assert.equal(await balance(), before - 500, "made 10 s: 2 s back");
    assert.equal((await ledger(db, buyer.id, 1))[0].note, "apimart seed-audio-1.5 12秒（实际 10 秒，退回多扣）");
    await (await relay(db, buyer, relayRequest("https://api.apimart.ai/v1/tasks/aud-short"), { fetchImpl: done(9400) })).text();
    assert.equal(await balance(), before - 500, "only once");

    before = await balance();
    await (await relay(db, buyer, relayRequest(AUDIO, body), { fetchImpl: submit("aud-long") })).text();
    await (await relay(db, buyer, relayRequest("https://api.apimart.ai/v1/tasks/aud-long"), { fetchImpl: done(14100) })).text();
    assert.equal(await balance(), before - 750, "made 15 s: 3 s more");
    assert.equal((await ledger(db, buyer.id, 1))[0].note, "apimart seed-audio-1.5 12秒（实际 15 秒，补扣 3 秒）");
});

test("settling: a failed task is refunded whole; no duration or a non-audio task changes nothing", async () => {
    assert.equal(resultSeconds({ data: { result: { duration_ms: 1001 } } }), 2);
    assert.equal(resultSeconds({ data: { status: "completed" } }), 0);
    let before = await balance();
    await recordTask(db, { channel: "apimart", taskId: "aud-fail", userId: buyer.id, ref: "r-af", amount: 600, note: "apimart seed-audio-1.5 12秒", paidSeconds: 12, secondMilli: 50 });
    assert.equal(await settleTask(db, "apimart", "aud-fail", "failed", undefined, null), "refunded");
    assert.equal(await balance(), before + 600);
    before = await balance();
    await recordTask(db, { channel: "apimart", taskId: "aud-nodur", userId: buyer.id, ref: "r-an", amount: 600, note: "x", paidSeconds: 12, secondMilli: 50 });
    assert.equal(await settleTask(db, "apimart", "aud-nodur", "done", undefined, { data: { status: "completed" } }), "done");
    assert.equal(await balance(), before, "no duration said: the estimate stands");
});

test("records read plainly: the estimate's charge, the settle, never the supplier", () => {
    const SUPPLIERS = /tudou|apimart|grsai|runninghub|mart/i;
    const cases = [
        ["usage", "apimart seed-audio-1.5 12秒", -0.6, { tag: "扣费", title: "Seed Audio 1.5", detail: "12 秒" }],
        ["refund", "apimart seed-audio-1.5 12秒（实际 10 秒，退回多扣）", 0.1, { tag: "退回", title: "Seed Audio 1.5", detail: "按实际 10 秒退回多扣 · 预估 12 秒" }],
        ["usage", "apimart seed-audio-1.5 12秒（实际 15 秒，补扣 3 秒）", -0.15, { tag: "补扣", title: "Seed Audio 1.5", detail: "实际 15 秒 · 比预估多 3 秒" }],
        ["refund", "apimart seed-audio-1.5 12秒（任务失败自动退回）", 0.6, { tag: "退回", title: "Seed Audio 1.5", detail: "任务失败 · 12 秒" }],
    ];
    for (const [kind, note, amount, want] of cases) {
        const got = describeLedgerEntry({ kind, note, amount });
        assert.deepEqual(got, want, note);
        assert.doesNotMatch(`${got.title} ${got.detail}`, SUPPLIERS, note);
    }
});

// ---------- canvas ----------

test("canvas: an audio node submits through Seed Audio, keeps the task id, and is picked up again after a refresh", () => {
    assert.equal((bundle.match(/isApiMartAudioModel\(Se\.model\)\?await martAudioGenerate\(/g) || []).length, 2, "both the panel and a connected source");
    assert.equal((bundle.match(/onSubmitted:lwTask=>lwMarkAudioTask\((Mn|O\.id),lwTask\)/g) || []).length, 2);
    assert.match(bundle, /globalThis\.__lwMarkAudioTask=\(lwId,lwTask\)=>/);
    assert.match(bundle, /function lwResumableAudioTask\(e\)\{const t=e\?\.metadata\?\.audioPendingTask;if\(e\?\.type!==Ne\.Audio\|\|!t\?\.id\)return null;/);
    assert.match(bundle, /lwSaved=await martAudioFinish\(await waitApiMartAudio\(lwSe,lwAud\.id,\{signal:lwCtl\.signal\}\),lwSe,\{signal:lwCtl\.signal\},apiMartAudioTask\(lwBase\)\)/);
    // The result link only lasts 3 days, so it is downloaded into the project at once.
    assert.match(bundle, /async function martAudioSave\(e,t,n\)\{let r=null;try\{const o=await fetch\(e\.url/);
    // New 音频生成 nodes start on Seed Audio, length auto, MP3.
    assert.match(bundle, /function lwAudioNodeDefaults\(e\)\{return\{content:"",prompt:"",status:rd,model:e\.audioModel\|\|`\$\{APIMART_SITE_ID\}::seed-audio-1\.5`,audioFormat:"mp3",audioSeconds:"auto"\}\}/);
});

test("canvas: the toolbar says how it is charged, and the price on the button is an estimate (约)", () => {
    assert.ok(bundle.includes("lwSecs=lwAudioSeconds(t,e.metadata?.prompt||\"\",lwRefs,lwMs)"));
    assert.ok(bundle.includes("`按实际生成的秒数扣费：点生成时先按台词估算 ${lwSecs} 秒，做完后多退少补`"));
    assert.match(bundle, /y\.jsx\(gX,\{isRunning:n,canSubmit:r,credits:lwCredits,billingHint:lwHint,approx:!0,onGenerate:l,onStop:d,prominent:!0,kind:"audio"\}\)/);
    assert.match(bundle, /lwKind==="audio"\?"lw-gen-audio"/);
    assert.match(bundle, /function martAudioCredits\(e,t,n,lwMs=0\)\{try\{if\(globalThis\.__lwIsAdmin===true\)\{const lwTask=apiMartAudioTask\(e\),lwRate=lwTask==="generate"\?apiMartAudioPrice\(e\):apiMartAudioTaskPrice\(lwTask\);return Number\(\(lwRate\*lwAudioSeconds\(e,t,n,lwMs\)\)\.toFixed\(4\)\)\}/);
});

test("canvas: the 教程 button explains the time marks and can put an example in the box", () => {
    assert.match(bundle, /y\.jsx\(MartAudioGuide,\{onUseExample:lwUse,onOpenChange:f\}\)/);
    assert.match(bundle, /onUseExample:z=>\{\$\(z\),n\(e\.id,z\)\}/);
    assert.ok(bundle.includes('example:"[0s:3s]大家好，\\n[4s:8s]欢迎来到老屋作坊，\\n[9s:13s]今天我们一起做一张海报。"'));
    // The example with marks goes out as written (only the voice/style is put in front).
    const spec = apiMartAudioRequestSpec({ model: "seed-audio-1.5", audioSeconds: "30" }, "[0s:3s]大家好，\n[4s:8s]欢迎");
    assert.equal(spec.body.prompt, "[0s:3s]大家好，\n[4s:8s]欢迎");
});

test("finished voice-overs are written into the project folder and read back on open", async () => {
    const { readFile } = await import("node:fs/promises");
    const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
    assert.match(bundle, /lwIsAudio\?\(n\.prompt\|\|n\.generatedAt\?"生成音频":"上传音频"\)/);
    assert.match(bundle, /\/\^\(生成视频\|上传视频\|生成音频\|上传音频\)\\\//);
    assert.match(bundle, /if\(le\.type===Ne\.Video\|\|le\.type===Ne\.Audio\)return lwLoadVideoNode\(K,le\);/);
    assert.match(bundle, /\(le\.type===Ne\.Video\|\|le\.type===Ne\.Audio\)&&le\.metadata\?\.content\)\{Q\.push\(await lwSaveVideoNode/);
    // A link the browser cannot read is fetched through our server.
    assert.match(bundle, /r=await lwFetchAudioViaServer\(e\.url,n\?\.signal\)/);
    const server = await readFile(new URL("../local-preview-server.mjs", import.meta.url), "utf8");
    assert.match(server, /requestUrl\.pathname === "\/api\/apimart-audio"/);
});

test("the audio proxy only fetches Mart result links and only passes audio", async () => {
    const { fetchApiMartResultAudio } = await import("../apimart-result-image.js");
    await assert.rejects(fetchApiMartResultAudio("https://evil.test/a.mp3"), /Unsupported/);
    const ok = await fetchApiMartResultAudio("https://upload.apimart.ai/a.mp3", { fetchImpl: async () => new Response("x", { headers: { "content-type": "audio/mpeg" } }) });
    assert.equal(ok.status, 200);
    await assert.rejects(fetchApiMartResultAudio("https://upload.apimart.ai/a.mp3", { fetchImpl: async () => new Response("<html>", { headers: { "content-type": "text/html" } }) }), /did not return audio/);
});

test("the voice button only says 已配置 / 未配置; the full description is in its tooltip", async () => {
    const { readFile } = await import("node:fs/promises");
    const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
    assert.match(bundle, /lwSummary=lwTouched\?"已配置":"未配置"/);
    assert.match(bundle, /"aria-label":"声音","aria-expanded":r,title:lwVoiceTitle,/);
});

test("canvas: the audio toolbar has a two-level vendor → model selector (ByteDance → Seed Audio 1.5)", async () => {
    const displayNames = await readFile(new URL("../display-model-names.js", import.meta.url), "utf8");
    const theme = await readFile(new URL("../theme.css", import.meta.url), "utf8");
    // MartAudioBar puts the shared two-level picker (uke, capability="audio") before the job dropdown.
    assert.ok(bundle.includes('children:[y.jsx(uke,{config:t,value:t.model,onChange:k=>a(e.id,{model:k}),onMissingConfig:i,onOpenChange:f,capability:"audio"}),y.jsx(n$,{value:lwJob,items:MART_AUDIO_TASK_ITEMS,'));
    // uke marks audio menus, widens the vendor column to 138px for ByteDance, and falls back to an audio empty label.
    assert.ok(bundle.includes('"data-audio-menu":lwCap==="audio"?"true":void 0'));
    assert.ok(bundle.includes('style:lwCap==="video"||lwCap==="audio"?{gridTemplateColumns:"138px 1fr"}:void 0'));
    assert.ok(bundle.includes('lwCap==="audio"?"\\u6682\\u65e0\\u53ef\\u9009\\u97f3\\u9891\\u6a21\\u578b"'));
    // Seed Audio 1.5 groups under ByteDance with its icon and shows "Seed Audio 1.5" in the second level.
    assert.match(bundle, /r\.includes\("seed-audio"\)\|\|r\.includes\("doubao"\)\?"ByteDance"/);
    assert.match(bundle, /e==="ByteDance"\?y\.jsx\("img",\{src:"\.\/icons\/bytedance\.svg"/);
    assert.match(bundle, /isApiMartAudioModel\(pr\(t\)\)\?apiMartAudioModelLabel\(pr\(t\)\)/);
    assert.ok(theme.includes('.canvas-model-menu[data-audio-menu="true"]'));
    assert.match(displayNames, /\["seed-audio-1\.5",\s*"Seed Audio 1\.5"\]/);
    assert.match(displayNames, /\["seed-audio",\s*"\.\/icons\/bytedance\.svg"\]/);
});

test("canvas: admin audio button cost matches generate / separate / dubbing, and refresh resume checks forStart and places extras", async () => {
    const vm = await import("node:vm");
    const creditsStart = bundle.indexOf("function martAudioCredits(");
    const creditsEnd = bundle.indexOf("function lwAudioClock(", creditsStart);
    const ctx = {
        globalThis: { __lwIsAdmin: true },
        apiMartAudioTask,
        apiMartAudioPrice,
        apiMartAudioTaskPrice,
        lwAudioSeconds,
        lwAudioSellPrice,
    };
    const martAudioCredits = vm.runInNewContext(`${bundle.slice(creditsStart, creditsEnd)};martAudioCredits`, ctx);
    // 10 s input: generate ([0s:10s] -> 12 s × $0.0025), separate (30 s × $0.000834), dubbing (10 s × $0.01).
    assert.equal(martAudioCredits({ model: "apimart::seed-audio-1.5", audioTask: "generate" }, "[0s:10s]你好", 0, 0), 0.03);
    assert.equal(martAudioCredits({ model: "apimart::seed-audio-1.5", audioTask: "separate" }, "", 0, 10000), 0.025);
    assert.equal(martAudioCredits({ model: "apimart::seed-audio-1.5", audioTask: "dubbing" }, "", 0, 10000), 0.1);
    // Refresh resume: stale forStart is ignored; matching or legacy (no forStart) resumes; extras are placed.
    const resStart = bundle.indexOf("function lwResumableAudioTask(");
    const resEnd = bundle.indexOf("function lwMarkImageTask(", resStart);
    const lwResumableAudioTask = vm.runInNewContext(`${bundle.slice(resStart, resEnd)};lwResumableAudioTask`, {
        Ne: { Audio: "audio" },
        LW_IMAGE_TASK_RESUME_MS: 24 * 60 * 60 * 1000,
    });
    const now = new Date().toISOString();
    assert.equal(lwResumableAudioTask({ type: "audio", metadata: { generationStartedAt: "t2", audioPendingTask: { id: "a1", forStart: "t1", submittedAt: now } } }), null);
    assert.equal(lwResumableAudioTask({ type: "audio", metadata: { generationStartedAt: "t2", audioPendingTask: { id: "a2", forStart: "t2", submittedAt: now } } })?.id, "a2");
    assert.equal(lwResumableAudioTask({ type: "audio", metadata: { generationStartedAt: "t2", audioPendingTask: { id: "a3", submittedAt: now } } })?.id, "a3");
    assert.match(bundle, /setTimeout\(\(\)=>lwPlaceAudioExtras\(n\.id,lwSaved\),0\)/);
    assert.match(bundle, /audioPendingTask:\{id:String\(lwTask\.id\),forStart:x\.metadata\?\.generationStartedAt/);
});
