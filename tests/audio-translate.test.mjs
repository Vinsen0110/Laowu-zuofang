// 2026-12-18 提取原文并翻译：视频/录音 → Whisper 转文字（带时间）→ 画布里的模型翻译 → 带时间标记的台词填进框里。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { saveChannel, savePrice } from "../account/channels.js";
import { openMemoryDatabase } from "../account/db.js";
import { describeRequest } from "../account/describe.js";
import { describeLedgerEntry } from "../account/ledger-view.js";
import { relay } from "../account/relay.js";
import { adjustBalance, login, register, userFromSession } from "../account/service.js";
import { transcribeApiMart } from "../apimart-api.js";
import { parseSrt, parseTimedScript, parseTranslation, timedScript, translateScript, translationRequest, wavBytes } from "../audio-transcribe.js";

const SRT = "1\n00:00:00,500 --> 00:00:02,800\n欢迎来到老屋作坊\n\n2\n00:00:03,000 --> 00:00:05,250\n你可以生图生视频\n";

test("SRT → lines with their seconds", () => {
    assert.deepEqual(parseSrt(SRT), [
        { start: 0.5, end: 2.8, text: "欢迎来到老屋作坊" },
        { start: 3, end: 5.25, text: "你可以生图生视频" },
    ]);
    assert.deepEqual(parseSrt(""), []);
});

test("translation: numbered lines out, a JSON array of the same length back, a timed script in the box", () => {
    const lines = parseSrt(SRT);
    const { system, text } = translationRequest(lines, "英语");
    assert.match(system, /翻译成英语/);
    assert.match(system, /JSON 字符串数组/);
    assert.equal(text, "1. 欢迎来到老屋作坊\n2. 你可以生图生视频");
    const out = parseTranslation('```json\n["Welcome to Laowu Studio", "You can make pictures and videos"]\n```', 2);
    assert.equal(timedScript(lines, out), "[0.5s:2.8s]Welcome to Laowu Studio\n[3s:5.3s]You can make pictures and videos");
    assert.throws(() => parseTranslation('["only one"]', 2), /句数对不上/);
});

test("a mono WAV is written with a proper header", () => {
    const bytes = wavBytes(new Float32Array([0, 0.5, -1]), 16000);
    assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), "RIFF");
    assert.equal(new DataView(bytes.buffer).getUint32(24, true), 16000);
    assert.equal(bytes.length, 44 + 6);
});

test("transcription: a form with whisper-1 and SRT, the subtitles back as text", async () => {
    let seen;
    const srt = await transcribeApiMart({ apiKey: "sk" }, new Blob(["w"], { type: "audio/wav" }), {
        fetchImpl: async (u, init) => { seen = { u, form: init.body }; return new Response(SRT, { headers: { "content-type": "text/plain" } }); },
    });
    assert.equal(srt, SRT);
    assert.match(seen.u, /\/audio\/transcriptions$/);
    assert.equal(seen.form.get("model"), "whisper-1");
    assert.deepEqual([...seen.form.keys()], ["model", "response_format", "file"], "the model comes before the sound");
    assert.equal(seen.form.get("response_format"), "srt");
    await assert.rejects(transcribeApiMart({ apiKey: "sk" }, new Blob(["w"]), { fetchImpl: async () => Response.json({ error: { message: "bad audio" } }, { status: 400 }) }), /bad audio/);
});

test("billing: one price per transcription; only whisper-1 is sold; the record reads 转文字", async () => {
    assert.deepEqual(describeRequest(new URL("https://api.apimart.ai/v1/audio/transcriptions"), null), { model: "whisper-1", spec: "", count: 1 });
    const db = await openMemoryDatabase();
    try {
        await register(db, { email: "tr@test.com", password: "password123" });
        const { token } = await login(db, { email: "tr@test.com", password: "password123" });
        const buyer = await userFromSession(db, token);
        await saveChannel(db, { id: "apimart", apiKey: "sk-mart", enabled: true });
        await savePrice(db, { channel: "apimart", model: "whisper-1", spec: "", price: "0.1" });
        await adjustBalance(db, buyer.id, 1000, { kind: "admin", note: "test" });
        const url = `http://127.0.0.1:4173/api/account/relay?url=${encodeURIComponent("https://api.apimart.ai/v1/audio/transcriptions")}`;
        const form = (model) => { const f = new FormData(); f.set("file", new Blob(["w"], { type: "audio/wav" }), "s.wav"); f.set("model", model); f.set("response_format", "srt"); return f; };
        await assert.rejects(relay(db, buyer, new Request(url, { method: "POST", body: form("gpt-4o-transcribe") }), { fetchImpl: async () => new Response(SRT) }), /只支持 whisper-1/);
        // A long recording before the model field (the browser keeps the order the form was filled in).
        const late = new FormData(); late.set("file", new Blob([new Uint8Array(2_000_000)], { type: "audio/wav" }), "s.wav"); late.set("model", "whisper-1");
        await (await relay(db, buyer, new Request(url, { method: "POST", body: late }), { fetchImpl: async () => new Response(SRT, { headers: { "content-type": "text/plain" } }) })).text();
        assert.equal((await userFromSession(db, token)).balanceMilli, 900, "accepted and charged");
        await adjustBalance(db, buyer.id, 100, { kind: "admin", note: "back" });
        const res = await relay(db, buyer, new Request(url, { method: "POST", body: form("whisper-1") }), { fetchImpl: async () => new Response(SRT, { headers: { "content-type": "text/plain" } }) });
        assert.equal(await res.text(), SRT);
        assert.equal((await userFromSession(db, token)).balanceMilli, 900);
    } finally {
        await db.close();
    }
    assert.equal(describeLedgerEntry({ kind: "usage", note: "apimart whisper-1", amount: -100 }).title, "转文字 · Whisper");
});

test("canvas wiring: the row, the Agent's model translates, the original speaker lends the voice", async () => {
    const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
    const agent = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");
    assert.match(bundle, /martAudio&&lwAudioJob==="generate"&&\(lwAudioVideos\[0\]\|\|lwAudioRefs\[0\]\)\?y\.jsx\(MartTranslateRow/);
    assert.ok(bundle.includes('"① 提取原文"'));
    assert.ok(bundle.includes('i==="翻译"?"翻译中…":"② 翻译"'));
    assert.match(bundle, /y\.jsx\(MartTranslateRow,\{node:e,config:w,prompt:P,source:/);
    assert.match(bundle, /if\(v&&e\.audioKeepVoice==="on"&&!\(n\|\|\[\]\)\.length&&!e\.audioMyVoice\)\{const clip=await lwMediaToWav/);
    assert.match(agent, /globalThis\.__lwTranslate = async \(system, text, signal\) =>/);
});

test("老屋 Agent can explain how to use audio, without naming the platform", async () => {
    const agent = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");
    // Ends before 【更新记录】: model names there (Seedream 5.5, 12-29) are not the platform.
    const guide = agent.slice(agent.indexOf("【音频使用说明】"), Math.min(agent.indexOf("- 写提示词时给出完整"), agent.indexOf("【更新记录】")));
    assert.ok(guide.length > 500);
    for (const words of ["① 提取原文", "② 翻译", "我的音色", "分轨", "翻配", "[开始秒s:结束秒s]", "多退少补"]) assert.ok(guide.includes(words), words);
    assert.doesNotMatch(guide, /apimart|mart|whisper|seed|字节|bytedance/i);
});

test("two steps: the box (as corrected) is what gets translated, its time marks kept", async () => {
    const box = "[0.5s:2.8s]欢迎来到老屋作坊\n\n[3s:5.3s]你可以生图、生视频（改过）\n没有时间的一句";
    assert.deepEqual(parseTimedScript(box), [
        { start: 0.5, end: 2.8, text: "欢迎来到老屋作坊" },
        { start: 3, end: 5.3, text: "你可以生图、生视频（改过）" },
        { start: null, end: null, text: "没有时间的一句" },
    ]);
    let asked = "";
    const out = await translateScript({ text: box, languageName: "英语", translate: async (_s, text) => { asked = text; return '["Welcome", "You can make pictures and videos", "A line without time"]'; } });
    assert.match(asked, /2\. 你可以生图、生视频（改过）/, "the corrected words are translated");
    assert.equal(out.script, "[0.5s:2.8s]Welcome\n[3s:5.3s]You can make pictures and videos\nA line without time");
    await assert.rejects(translateScript({ text: "  ", languageName: "英语", translate: async () => "[]" }), /先点「提取原文」/);
});

test("an edited box that lost its line breaks still splits at every time mark", () => {
    assert.deepEqual(parseTimedScript("[0.5s:3.8s]欢迎来到老屋作坊（改过）[4s:8.6s]这里可以生成图片和视频"), [
        { start: 0.5, end: 3.8, text: "欢迎来到老屋作坊（改过）" },
        { start: 4, end: 8.6, text: "这里可以生成图片和视频" },
    ]);
});

test("the price table has an 音频 tab: each job, its unit and how it is charged", async () => {
    const table = await readFile(new URL("../canvas-price-table.js", import.meta.url), "utf8");
    assert.match(table, /\["audio", "音频", count\(audio\)\]/);
    for (const words of ['label: "配音", unit: "秒"', 'label: "分轨", unit: "秒"', 'label: "视频翻配", unit: "秒"', 'label: "提取原文（转文字）", unit: "次"']) assert.ok(table.includes(words), words);
    assert.match(table, /at\("seed-audio-1\.5", "separate", 0\.000834\)/);
    assert.match(table, /at\("seed-audio-1\.5", "dubbing", 0\.01\)/);
    assert.match(table, /at\("whisper-1", "", 0\.06\)/);
    assert.ok(table.includes("未开放"));
});
