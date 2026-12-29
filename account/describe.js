// What a provider request is for: model, spec (resolution[/quality]) and image count
// (seconds for video, with unit "秒").
// Shared by the server relay (to charge) and the browser (to show the same price).

const MAX_COUNT = 10;
// Seedance video is billed per second of output: the "count" is the seconds asked for
// (Mart defaults to 5 when none is sent, and takes 4–15 for 2.0).
const VIDEO_MODEL = /^(seedance-|minimax-h3|magi-|muse-video|happywan|kling-)/i;
// Longest video each family can make; "let the model decide" (-1) is billed at that length.
const LONGEST_VIDEO = (model) => (/^(happywan|kling-)/i.test(model) ? 45 : 30);
export const isVideoModel = (model) => VIDEO_MODEL.test(String(model || ""));
// Seed Audio is billed per second of what it actually made, which is only known at the end. The
// charge up front is an estimate (bySeconds: the relay settles it against the result's duration_ms).
const AUDIO_MODEL = /^seed-audio-/i;
export const isAudioModel = (model) => AUDIO_MODEL.test(String(model || ""));
// One task makes at most this much (Mart's cap: 6 minutes).
const LONGEST_AUDIO = 360;
// A split or dubbing whose length was not stated is charged 30 s up front; never less than 5.
const DEFAULT_TASK_SECONDS = 30;
const MIN_TASK_SECONDS = 5;
const AUDIO_MARKS = /\[\s*(\d+(?:\.\d+)?)\s*s?\s*:\s*(\d+(?:\.\d+)?)\s*s?\s*\]/gi;
const WIDE_CHAR = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]/g;

// Seconds a prompt will likely take: the last time mark ([0s:10s]) if any, else the words read
// aloud (about 4 Chinese characters or 2.5 English words a second), with room to spare.
export function audioSeconds(prompt) {
    const text = String(prompt || "");
    let end = 0;
    for (const m of text.matchAll(AUDIO_MARKS)) end = Math.max(end, Number(m[2]) || 0);
    const plain = text.replace(/\[[^\]]*\]/g, " ").replace(/@音频\d+/g, " ");
    const wide = (plain.match(WIDE_CHAR) || []).length;
    const words = (plain.replace(WIDE_CHAR, " ").match(/[A-Za-z0-9]+(?:'[A-Za-z]+)?/g) || []).length;
    const spoken = wide / 4 + words / 2.5;
    const seconds = Math.ceil(Math.max(end ? end + 2 : 0, spoken * 1.25 + 2));
    return Math.min(LONGEST_AUDIO, Math.max(3, seconds));
}

// MiniMax H3 bills each input image beyond these (first/last frames included), priced as spec "image".
const FREE_VIDEO_IMAGES = { "minimax-h3": 5, "minimax-h3-max": 2, "minimax-h3-lite": 5 };

function inputImages(p) {
    const list = (v) => (Array.isArray(v) ? v.filter(Boolean).length : 0);
    return (p.first_frame_image ? 1 : 0) + (p.last_frame_image ? 1 : 0) + list(p.image_urls) + list(p.image_with_roles);
}

// HappyWan takes from 2 s, Kling 4.5 Preview from 3; the rest start at 4 (Muse Video too since its
// 2.0, 2026-12-17). HappyWan and Kling go up to 45 s, the rest to 30.
function videoSeconds(p, model) {
    const longest = LONGEST_VIDEO(model);
    const shortest = /^happywan/i.test(model) ? 2 : /^kling-/i.test(model) ? 3 : 4;
    const value = Math.ceil(Number(p.duration));
    // A negative length means "let the model decide", which the platform bills at the longest.
    if (Number.isFinite(value) && value < 0) return longest;
    return Number.isFinite(value) && value > 0 ? Math.min(Math.max(value, shortest), longest) : 5;
}

// Grsai GPT image requests carry only a pixel size ("2048x1152"). In its size table
// every 1K size is under 2 MP and every 2K size under 5 MP.
function pixelResolution(size) {
    const m = /^(\d+)x(\d+)$/i.exec(String(size || "").trim());
    if (!m) return "";
    const pixels = Number(m[1]) * Number(m[2]);
    return pixels <= 2e6 ? "1k" : pixels <= 5e6 ? "2k" : "4k";
}

export function describeRequest(target, payload) {
    const p = payload && typeof payload === "object" ? payload : {};
    const path = target.pathname;
    // Speech to text (Whisper) is sold per request: the canvas sends at most 10 minutes of speech.
    // The body is a form, so the model is not read from it here (the relay checks it is whisper-1).
    if (/\/audio\/transcriptions$/.test(path)) return { model: "whisper-1", spec: "", count: 1 };
    // Where the address names the model, that is the one the platform runs: a different
    // "model" slipped into the body must not set the price.
    const model = String(
        path.match(/\/models\/([^/:]+)/)?.[1]
        || path.match(/\/openapi\/v2\/([^/]+)/)?.[1]
        || p.model
        || "",
    ).split("::").at(-1).trim()
        // 土豆's async names ("gemini-3-pro-image-preview-async", "gpt-image-2.6-flare-async") cost the same
        // as the plain ones, so they share one price.
        .replace(/^(gemini-.+|gpt-image-2\.6-(?:flare|sunburst))-async$/, "$1");
    // Each platform reads one of these fields. When a request carries several that disagree,
    // the dearest one is charged, so an extra cheap value cannot lower the price.
    const sizes = [p.generationConfig?.imageConfig?.imageSize, p.resolution, p.imageSize, p.image_size]
        .filter((v) => v != null && v !== "")
        .map((v) => String(v).trim().toLowerCase());
    const rank = (v) => ["1k", "2k", "4k", "8k"].indexOf(v);
    const stated = sizes.length ? sizes.reduce((a, b) => (rank(b) > rank(a) ? b : a)) : null;
    const resolution = String(
        stated
        // Grsai 2.6 with ratio "auto" sends no size at all: priced as 1K.
        ?? (p.aspectRatio === "auto" && /^gpt-image-2\.6-(flare|sunburst)$/.test(model) ? "1k" : pixelResolution(p.aspectRatio)),
    ).trim().toLowerCase();
    // GPT image quality (low/medium/high…) changes the upstream cost, so it is part of the spec.
    // So does Nano Banana 3's thinking_level ("1k/high"); with no price of its own the relay
    // falls back to the plain resolution price.
    const quality = typeof p.quality === "string" ? p.quality.trim().toLowerCase()
        : typeof p.thinking_level === "string" ? p.thinking_level.trim().toLowerCase() : "";
    let spec = [resolution, quality].filter(Boolean).join("/");
    // Muse Image 2 exact pixels ("1536x1536", 2026-12-18): priced as 1K up to 1,250,000 pixels once each
    // side is rounded up to 16, as 2K above.
    const exact = /^muse-image/i.test(model) && /^(\d+)x(\d+)$/.exec(String(p.resolution || "").trim().toLowerCase());
    if (exact) spec = Math.ceil(Number(exact[1]) / 16) * 16 * Math.ceil(Number(exact[2]) / 16) * 16 > 1250000 ? "2k" : "1k";
    if (isAudioModel(model)) {
        // 分轨 / 翻配 are priced apart (spec "separate" / "dubbing"); their length is the input's, which
        // the canvas states in lw_estimate_seconds (the relay drops it before sending). Settled at the end.
        const task = String(p.task_type || "").trim().toLowerCase();
        if (task === "separate" || task === "dubbing") {
            const hint = Math.ceil(Number(p.lw_estimate_seconds));
            const longest = task === "separate" ? LONGEST_AUDIO * 6 : LONGEST_AUDIO;
            const count = Number.isFinite(hint) && hint > 0 ? Math.min(longest, Math.max(MIN_TASK_SECONDS, hint)) : DEFAULT_TASK_SECONDS;
            return { model, spec: task, count, unit: "秒", bySeconds: true };
        }
        return { model, spec: "", count: audioSeconds(p.prompt), unit: "秒", bySeconds: true };
    }
    if (isVideoModel(model)) {
        const free = FREE_VIDEO_IMAGES[model.toLowerCase()];
        const extraImages = free == null ? 0 : Math.max(0, inputImages(p) - free);
        // 2026-12-18: 4K HDR (HappyWan Prime) has a price of its own.
        const spec = String(p.dynamic_range || "").toLowerCase() === "hdr" ? `${resolution}-hdr` : resolution;
        // A connected video (HappyWan, Muse) or an earlier Muse task: its length is stated by the canvas in
        // lw_input_seconds (the relay drops the field). Editing keeps the source's length, so that is the
        // output; HappyWan also bills the source's own seconds. Such tasks are settled at the end against
        // what Mart really charged (settleByCost), so a wrong statement cannot change the final price.
        const videos = Array.isArray(p.video_urls) ? p.video_urls.filter(Boolean).length : 0;
        const fromTask = !!String(p.extend_from_task_id || "").trim();
        const mode = String(p.omni_reference_task_type || p.generation_type || "").toLowerCase();
        if (videos || fromTask || ["edit", "extend", "video_to_video"].includes(mode)) {
            const stated = Math.ceil(Number(p.lw_input_seconds));
            const input = Math.min(/^happywan/i.test(model) ? 45 : 120, Math.max(videos * 2, Number.isFinite(stated) && stated > 0 ? stated : 10));
            const output = mode === "edit" ? input : videoSeconds(p, model);
            const inputSeconds = /^happywan/i.test(model) && videos ? input : 0;
            return { model, spec, count: output + inputSeconds, unit: "秒", settleByCost: true, inputSeconds, ...(extraImages ? { extraImages } : {}) };
        }
        // 自动 length (duration -1, HappyWan): charged at the longest up front, settled to what was made.
        const auto = Number(p.duration) < 0;
        return { model, spec, count: videoSeconds(p, model), unit: "秒", ...(auto ? { settleByCost: true } : {}), ...(extraImages ? { extraImages } : {}) };
    }
    // Seedream 5.5 (2026-12-29): one picture, priced by Mart's pixel tiers (1K up to 2,610,000 pixels,
    // 2K up to 4,624,220, 4K above), plus every reference image (spec "image"). Its size is a tier
    // ("2K"), a ratio with the tier in resolution ("16:9" / "16x9"), or exact pixels ("3840x2160").
    // A size under Mart's smallest picture (921,600 pixels) is a ratio, not pixels. Nothing / "auto" = 2K.
    if (/^seedream-/i.test(model)) {
        const size = String(p.size || "").trim().toLowerCase(), stated = String(p.resolution || "").trim().toLowerCase();
        const px = /^(\d+)x(\d+)$/.exec(size), pixels = px ? Number(px[1]) * Number(px[2]) : 0;
        const tier = pixels >= 921600 ? (pixels <= 2610000 ? "1k" : pixels <= 4624220 ? "2k" : "4k")
            : ["1k", "1.5k"].includes(stated || size) ? "1k" : "2k";
        const extraImages = Array.isArray(p.image_urls) ? p.image_urls.filter(Boolean).length : 0;
        return { model, spec: tier, count: 1, ...(extraImages ? { extraImages } : {}) };
    }
    const n = Math.trunc(Number(p.n ?? p.num_images ?? 1));
    const count = Number.isFinite(n) && n > 0 ? Math.min(n, MAX_COUNT) : 1;
    return { model, spec, count };
}
