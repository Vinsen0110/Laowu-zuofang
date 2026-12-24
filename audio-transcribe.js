// 提取原文并翻译 (2026-12-18): the audio node's own translated dubbing. The speech of a connected
// video (or recording) is transcribed by Whisper with its timing (SRT), translated line by line by the
// canvas's text model, and written into the node as a script with time marks ([0s:2.5s]…), which
// the person can correct before 生成. Done this way the translation can be read and fixed, which
// Mart's own 翻配 does not allow.

import { transcribeApiMart } from "./apimart-api.js?v=20261224-shrink-01";

// Whisper takes files up to 25 MB; a 16 kHz mono WAV fills that in about 13 minutes.
export const TRANSCRIBE_MAX_SECONDS = 10 * 60;
// A voice reference is a short clip of the original speaker (Mart: at most 10 MB a reference).
export const VOICE_CLIP_SECONDS = 20;

// The sound of a video or recording as a mono WAV, at most maxSeconds long, starting at fromSeconds.
export async function mediaToWav(blob, { sampleRate = 16000, maxSeconds = TRANSCRIBE_MAX_SECONDS, fromSeconds = 0 } = {}) {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) throw new Error("这个浏览器读不了声音，请换 Chrome 再试");
    const ctx = new Ctx();
    let audio;
    try {
        audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    } catch {
        throw new Error("读不出这段素材里的声音（可能没有声音轨，或格式不支持）");
    } finally {
        ctx.close?.();
    }
    if (audio.duration > maxSeconds + 1 && maxSeconds >= TRANSCRIBE_MAX_SECONDS) {
        throw new Error(`素材太长了：一次最多 ${Math.round(maxSeconds / 60)} 分钟，请先剪短`);
    }
    const start = Math.min(Math.max(0, fromSeconds), Math.max(0, audio.duration - 0.5));
    const length = Math.max(1, Math.ceil(Math.min(maxSeconds, audio.duration - start) * sampleRate));
    const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    const off = new Offline(1, length, sampleRate);
    const src = off.createBufferSource();
    src.buffer = audio;
    src.connect(off.destination);
    src.start(0, start);
    const mono = (await off.startRendering()).getChannelData(0);
    return new Blob([wavBytes(mono, sampleRate)], { type: "audio/wav" });
}

export function wavBytes(samples, sampleRate) {
    const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
    const text = (at, s) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
    text(0, "RIFF"); out.setUint32(4, 36 + samples.length * 2, true); text(8, "WAVE");
    text(12, "fmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
    out.setUint32(24, sampleRate, true); out.setUint32(28, sampleRate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
    text(36, "data"); out.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
        const v = Math.max(-1, Math.min(1, samples[i]));
        out.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
    }
    return new Uint8Array(out.buffer);
}

const SRT_TIME = /(\d+):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d+):(\d{2}):(\d{2})[,.](\d{1,3})/;
const toSeconds = (h, m, s, ms) => Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms.padEnd(3, "0")) / 1000;

// [{ start, end, text }] from an SRT file.
export function parseSrt(srt) {
    const lines = [];
    for (const block of String(srt || "").replace(/\r/g, "").split(/\n\s*\n/)) {
        const rows = block.split("\n").map((r) => r.trim()).filter(Boolean);
        const at = rows.findIndex((r) => SRT_TIME.test(r));
        if (at < 0) continue;
        const m = rows[at].match(SRT_TIME);
        const text = rows.slice(at + 1).join(" ").trim();
        if (text) lines.push({ start: toSeconds(m[1], m[2], m[3], m[4]), end: toSeconds(m[5], m[6], m[7], m[8]), text });
    }
    return lines;
}

// The question for the text model: numbered lines in, a JSON array of the same length out.
export function translationRequest(lines, languageName) {
    const system = `你是专业的视频配音翻译。把用户给的每一句台词翻译成${languageName}。要求：口语、自然，像真人在说话；每句的长度要和原句差不多，能在原来的时间里说完；人名、品牌名、专有名词前后一致；不要解释，不要加注释。只输出一个 JSON 字符串数组，元素个数和输入的句数完全一样，顺序一一对应。`;
    const text = lines.map((l, i) => `${i + 1}. ${l.text}`).join("\n");
    return { system, text };
}

export function parseTranslation(answer, count) {
    const raw = String(answer || "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    const start = raw.indexOf("["), end = raw.lastIndexOf("]");
    let list = null;
    try { list = JSON.parse(raw.slice(start, end + 1)); } catch { list = null; }
    if (!Array.isArray(list) || list.length !== count) throw new Error("翻译结果的句数对不上，请再点一次");
    return list.map((t) => String(t ?? "").trim());
}

const mark = (n) => String(Math.round(n * 10) / 10);
// "[0s:2.5s]Hello…" one line each: the form the audio node already speaks with its timing.
export function timedScript(lines, translations) {
    return lines.map((l, i) => `[${mark(l.start)}s:${mark(Math.max(l.end, l.start + 0.3))}s]${translations[i] || l.text}`).join("\n");
}

// The whole step. translate(system, text, signal) answers the text model's reply.
export async function extractAndTranslate({ config, blob, languageName, translate, signal, onStage = () => {} }) {
    onStage("提取声音");
    const wav = await mediaToWav(blob);
    onStage("转文字");
    const srt = await transcribeApiMart(config, wav, { signal });
    const lines = parseSrt(srt);
    if (!lines.length) throw new Error("没听出有人说话，换一段有对白的素材试试");
    onStage("翻译");
    const { system, text } = translationRequest(lines, languageName);
    const translations = parseTranslation(await translate(system, text, signal), lines.length);
    return { script: timedScript(lines, translations), original: timedScript(lines, lines.map((l) => l.text)), lines: lines.length };
}

// Two steps, so the transcript can be checked first (2026-12-18, asked for): 提取原文 puts the original
// timed script in the box; 翻译 translates whatever the box holds then, keeping each line's time mark.
// Marks are found anywhere, not only at a line start: the box can lose its line breaks once edited
// ("…坊[4s:8.6s]这里…" on one line), and each mark still starts a line of its own.
const TIME_MARK = /\[\s*(\d+(?:\.\d+)?)\s*s?\s*:\s*(\d+(?:\.\d+)?)\s*s?\s*\]/gi;
export function parseTimedScript(text) {
    const src = String(text || "");
    const plain = (part) => part.split("\n").map((t) => t.trim()).filter(Boolean).map((t) => ({ start: null, end: null, text: t }));
    const marks = [...src.matchAll(TIME_MARK)];
    if (!marks.length) return plain(src);
    const lines = plain(src.slice(0, marks[0].index));
    marks.forEach((m, i) => {
        // The mark owns its own line; lines after it without a mark of their own stay separate.
        const [first = "", ...rest] = src.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : src.length).split("\n");
        if (first.trim()) lines.push({ start: Number(m[1]), end: Number(m[2]), text: first.trim() });
        lines.push(...plain(rest.join("\n")));
    });
    return lines;
}

export function scriptFromLines(lines) {
    return lines.map((l) => (l.start == null ? l.text : `[${mark(l.start)}s:${mark(Math.max(l.end, l.start + 0.3))}s]${l.text}`)).join("\n");
}

export async function extractScript({ config, blob, signal, onStage = () => {} }) {
    onStage("提取声音");
    const wav = await mediaToWav(blob);
    onStage("转文字");
    const lines = parseSrt(await transcribeApiMart(config, wav, { signal }));
    if (!lines.length) throw new Error("没听出有人说话，换一段有对白的素材试试");
    return { script: scriptFromLines(lines), lines: lines.length };
}

export async function translateScript({ text, languageName, translate, signal }) {
    const lines = parseTimedScript(text);
    if (!lines.length) throw new Error("框里还没有要翻译的文字，先点「提取原文」");
    const { system, text: ask } = translationRequest(lines, languageName);
    const out = parseTranslation(await translate(system, ask, signal), lines.length);
    return { script: scriptFromLines(lines.map((l, i) => ({ ...l, text: out[i] || l.text }))), lines: lines.length };
}
