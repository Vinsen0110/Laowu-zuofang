// 我的音色 (2026-12-18): voices a person keeps in the project folder, under 我的音色/.
// voices.json lists them ({ id, name, file, durationMs, createdAt, reference, registeredAt });
// each recording sits next to it. Mart only keeps a registered voice 3 days and the whole site
// shares one account (20 registrations a day), so a voice is registered when it is first used and
// registered again from the kept recording once its reference is too old.

import { readyApiMartVoice } from "./apimart-api.js?v=20261224-shrink-01";

export const VOICE_DIR = "我的音色";
const LIST_FILE = "voices.json";
// Mart's limits for a voice sample.
export const VOICE_MIN_MS = 2000;
export const VOICE_MAX_MS = 30000;
export const VOICE_MAX_BYTES = 15 * 1024 * 1024;
// Mart drops a reference after 3 days; one older than this is registered again before use.
const REFERENCE_FRESH_MS = 60 * 60 * 60 * 1000;

async function folder(root, create = false) {
    if (!root) throw new Error("请先打开一个工程文件夹");
    try {
        return await root.getDirectoryHandle(VOICE_DIR, { create });
    } catch (error) {
        if (!create && error?.name === "NotFoundError") return null;
        throw error;
    }
}

async function readList(dir) {
    if (!dir) return [];
    try {
        const text = await (await (await dir.getFileHandle(LIST_FILE)).getFile()).text();
        const list = JSON.parse(text)?.voices;
        return Array.isArray(list) ? list.filter((v) => v && v.id && v.file) : [];
    } catch {
        return [];
    }
}

async function writeList(dir, voices) {
    const w = await (await dir.getFileHandle(LIST_FILE, { create: true })).createWritable();
    await w.write(JSON.stringify({ version: 1, voices }, null, 2));
    await w.close();
}

export async function listVoices(root) {
    return readList(await folder(root));
}

// Length of a recording in ms (null when the browser cannot tell).
export async function recordingMs(blob) {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    try {
        const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
        return Math.round(audio.duration * 1000);
    } catch {
        return null;
    } finally {
        ctx.close?.();
    }
}

export function checkVoiceSample(blob, ms) {
    if (!blob?.size) throw new Error("读不到这段录音");
    if (!/^audio\/(mpeg|mp3|wav|x-wav|wave)$/i.test(blob.type || "") && !/\.(mp3|wav)$/i.test(blob.name || "")) {
        throw new Error("音色只支持 MP3 或 WAV 录音");
    }
    if (blob.size > VOICE_MAX_BYTES) throw new Error("音色录音不能超过 15 MB");
    if (ms != null && ms < VOICE_MIN_MS) throw new Error("录音太短了，至少要 2 秒");
    if (ms != null && ms > VOICE_MAX_MS) throw new Error("录音太长了，最多 30 秒，请剪短一点");
}

export async function addVoice(root, blob, name, options = {}) {
    const ms = options.durationMs ?? await recordingMs(blob);
    checkVoiceSample(blob, ms);
    const dir = await folder(root, true);
    const voices = await readList(dir);
    const id = `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const ext = /wav/i.test(blob.type || "") || /\.wav$/i.test(blob.name || "") ? "wav" : "mp3";
    const file = `${id}.${ext}`;
    const w = await (await dir.getFileHandle(file, { create: true })).createWritable();
    await w.write(blob);
    await w.close();
    const label = String(name || "").trim().slice(0, 20) || `音色${voices.length + 1}`;
    const voice = { id, name: label, file, durationMs: ms ?? undefined, createdAt: new Date().toISOString() };
    await writeList(dir, [...voices, voice]);
    return voice;
}

export async function renameVoice(root, id, name) {
    const dir = await folder(root);
    const voices = await readList(dir);
    const label = String(name || "").trim().slice(0, 20);
    if (!dir || !label) return voices;
    const next = voices.map((v) => (v.id === id ? { ...v, name: label } : v));
    await writeList(dir, next);
    return next;
}

export async function removeVoice(root, id) {
    const dir = await folder(root);
    const voices = await readList(dir);
    const gone = voices.find((v) => v.id === id);
    if (!dir || !gone) return voices;
    const next = voices.filter((v) => v.id !== id);
    await writeList(dir, next);
    await dir.removeEntry(gone.file).catch(() => {});
    return next;
}

// The reference a generation sends for this voice (file://voice-…), registering the kept
// recording when there is none yet or it is too old.
export async function voiceReference(root, id, config, options = {}) {
    const dir = await folder(root);
    const voices = await readList(dir);
    const voice = voices.find((v) => v.id === id);
    if (!dir || !voice) throw new Error("找不到选中的音色，它可能已被删除，请在「声音」里重新选");
    const now = (options.now || Date.now)();
    const age = now - Date.parse(voice.registeredAt || "");
    if (voice.reference && Number.isFinite(age) && age >= 0 && age < REFERENCE_FRESH_MS) return voice.reference;
    let blob;
    try {
        blob = await (await dir.getFileHandle(voice.file)).getFile();
    } catch {
        throw new Error(`音色「${voice.name}」的录音不见了，请重新添加`);
    }
    const ready = await (options.register || readyApiMartVoice)(config, blob, voice.name, options);
    const next = voices.map((v) => (v.id === id ? { ...v, reference: ready.reference, voiceId: ready.id, registeredAt: new Date(now).toISOString() } : v));
    await writeList(dir, next);
    return ready.reference;
}
