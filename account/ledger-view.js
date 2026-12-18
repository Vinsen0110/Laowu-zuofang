// Turns a balance record into what a user reads in the account menu: what it was for, by
// the model names the price table shows, and never the supplier behind it. The stored
// note starts with the channel id and the supplier's model id ("apimart nano-banana-3-ext
// 1k ×2"), so only the admin is ever sent the note itself.

import { priceCatalog } from "./catalog.js";
import { CHANNEL_LABELS, scrubText } from "./mask.js";

const CHANNELS = new Set(Object.keys(CHANNEL_LABELS));

// Models no longer in the catalog still have old records.
const FAMILIES = [
    [/nano-banana-?pro|3-pro-image|image-n-pro/i, "Nano Banana Pro"],
    [/nano-banana-?3/i, "Nano Banana 3"],
    [/nano-banana-?2\.1/i, "Nano Banana 2.1"],
    [/gpt-image-2\.6/i, "GPT Image 2.6"],
    [/gpt-image-2/i, "GPT Image 2"],
    [/seedance/i, "Seedance"],
    [/gemini/i, "Gemini"],
];

let names = null;
function catalogRow(channel, model) {
    if (!names) {
        names = new Map();
        for (const r of priceCatalog()) {
            for (const key of [`${r.channel}|${r.model}`, `*|${r.model}`]) if (!names.has(key)) names.set(key, r);
        }
    }
    return names.get(`${channel}|${model}`) || names.get(`*|${model}`) || null;
}

// "视频 · Seedance 2.5 · 720p（每秒）" → "Seedance 2.5"; "音频 · Seed Audio 1.5（每秒）" → "Seed Audio 1.5";
// "Nano Banana 3 · 固定" → "Nano Banana 3"
// (users only ever get the fixed-price mode, and the menu row is narrow).
function cleanLabel(label) {
    return String(label).split(" · ")
        // A per-second part is the resolution ("720p（每秒）"), except for audio, whose name carries it.
        .map((part) => (/（每秒）$/.test(part) && label.startsWith("音频 · ") ? part.replace(/（每秒）$/, "") : part))
        .filter((part) => part !== "视频" && part !== "音频" && part !== "文本" && part !== "固定" && !/（每(秒|张)）$/.test(part))
        // "转文字 · Whisper（每次，最长 10 分钟）" → "转文字 · Whisper"
        .map((part) => part.replace(/（每次[^）]*）$/, ""))
        .join(" · ");
}

function modelInfo(channel, model) {
    const row = catalogRow(channel, model);
    if (row) {
        const type = /^视频 · /.test(row.label) ? "video" : /^音频 · /.test(row.label) ? "audio" : /^文本 · /.test(row.label) ? "text" : "image";
        return { name: cleanLabel(row.label), type };
    }
    const family = FAMILIES.find(([re]) => re.test(model));
    return { name: family ? family[1] : "", type: null };
}

// "1k" → "1K", "2k/high" → "2K · High", "720p" stays.
// Seed Audio's other jobs (2026-12-18) carry their name as the spec.
const TASK_SPEC = { separate: "分轨", dubbing: "视频翻配" };
function specText(spec) {
    if (TASK_SPEC[spec]) return TASK_SPEC[spec];
    const [size = "", level = ""] = String(spec || "").split("/");
    const s = /^\d+k$/i.test(size) ? size.toUpperCase() : size;
    const l = level ? level[0].toUpperCase() + level.slice(1) : "";
    return [s, l].filter(Boolean).join(" · ");
}

function refundReason(reason) {
    if (!reason) return "";
    if (/任务失败/.test(reason)) return "任务失败";
    if (/连接失败/.test(reason)) return "连接失败";
    if (/未返回图片/.test(reason)) return "没有出图";
    const actual = reason.match(/^实际 (\d+) 秒/);
    if (actual) return `按实际 ${actual[1]} 秒退回多扣`;
    if (/^平台/.test(reason)) return "生成失败";
    return scrubText(reason);
}

const TYPE_TEXT = { image: "图片生成", video: "视频生成", audio: "音频生成", text: "AI 对话" };

export function describeLedgerEntry({ kind, note, amount }) {
    const raw = String(note || "");
    if (kind === "redeem") return { tag: "充值", title: "兑换码充值", detail: "" };
    if (kind === "admin") {
        const plus = Number(amount) > 0;
        return { tag: plus ? "补发" : "扣减", title: scrubText(raw).trim() || (plus ? "管理员充值" : "管理员扣减"), detail: "" };
    }
    const refund = kind === "refund";
    let text = raw;
    let suffix = "";
    const tail = text.match(/（([^（）]*)）$/);
    if (tail) {
        suffix = tail[1];
        text = text.slice(0, tail.index);
    }
    const [channel, model, ...rest] = text.trim().split(/\s+/);
    if (!CHANNELS.has(channel) || !model) {
        return { tag: refund ? "退回" : "扣费", title: refund ? "生成失败退回" : "生成扣费", detail: "" };
    }
    let spec = "";
    let count = "";
    let refs = "";
    let isText = false;
    for (const token of rest) {
        if (token === "文本") isText = true;
        else if (/^×\d+$/.test(token)) count = `${token.slice(1)} 张`;
        else if (/^\d+(\.\d+)?秒$/.test(token)) count = `${token.slice(0, -1)} 秒`;
        else if (/^\+\d+张图$/.test(token)) refs = `参考图 ${token.slice(1, -2)} 张`;
        else if (!spec) spec = token;
    }
    const info = modelInfo(channel, model);
    const type = isText ? "text" : info.type || (count.endsWith("秒") ? "video" : "image");
    const extra = !refund && suffix.match(/^分层多出 (\d+) 张$/);
    // Audio is charged on an estimate and settled when done: "实际 14 秒，补扣 2 秒" / "实际 10 秒，退回多扣".
    const settle = suffix.match(/^实际 (\d+) 秒(?:，补扣 (\d+) 秒)?/);
    if (settle) count = refund ? `预估 ${count}` : `实际 ${settle[1]} 秒`;
    const title = [info.name || TYPE_TEXT[type], type === "text" ? (info.name ? "对话" : "") : specText(spec)]
        .filter(Boolean).join(" · ");
    // The refund reason goes first: the row is narrow and cuts off the end.
    const detail = [
        refund ? refundReason(suffix) : "",
        count,
        refs,
        extra ? `分层多出 ${extra[1]} 张` : "",
        !refund && settle?.[2] ? `比预估多 ${settle[2]} 秒` : "",
    ].filter(Boolean).join(" · ");
    return { tag: refund ? "退回" : extra || settle ? "补扣" : "扣费", title, detail };
}
