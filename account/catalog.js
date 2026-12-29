// Every model/spec the relay can charge for, with the upstream cost shown in
// the canvas price table. Each row's (channel, model, spec) is produced by the
// same request builders the canvas uses, then read back with describeRequest,
// so a price saved for a row always matches what the relay sees.

import { APIMART_AUDIO_MODELS, APIMART_ORIGIN, APIMART_SEEDREAM_BACKEND_MODEL, APIMART_SEEDREAM_MODEL, APIMART_VIDEO_MODELS, apiMartAudioDubbingSpec, apiMartAudioModelLabel, apiMartAudioPrice, apiMartAudioRequestSpec, apiMartAudioSeparateSpec, apiMartAudioTaskPrice, apiMartImagePrice, apiMartImageReferenceFee, apiMartImageRequestSpec, apiMartVideoImageFee, apiMartVideoOptions, apiMartVideoPrice, apiMartVideoRequestSpec, apiMartVideoResolutionLabel } from "../apimart-api.js";
import { GRSAI_ORIGIN, grsaiImagePrice, grsaiImageRequestSpec } from "../grsai-api.js";
import { RUNNINGHUB_ORIGIN, runningHubImagePrice, runningHubImageRequestSpec } from "../runninghub-api.js";
import { describeRequest, isAdminOnlyModel } from "./relay.js";

export const USD_TO_CNY = 6.7;
const RES = ["1k", "2k", "4k"];
const GPT_QUALITIES = ["low", "medium", "high"];
const TUDOU_ORIGIN = "https://api.ai-tudou.net";

// Tudou's request builder and prices live in the app bundle; mirrored here (CNY).
// GPT image 2.6 (Flare and Sunburst, async again since 2026-12-11) costs by quality and resolution:
// low ¥0.03 / 0.03 / 0.06, medium ¥0.06 / 0.06 / 0.08, high ¥0.10 / 0.12 / 0.15 at 1K / 2K / 4K
// (the synchronous fallback: medium ¥0.06, high ¥0.12). It is sold at one price for all of them,
// so the table shows the dearest one users can pick.
const TUDOU_GPT26_COST = 0.15;

function row(channel, label, target, body, cost, currency) {
    const { model, spec } = describeRequest(new URL(target), body);
    const cny = cost == null ? null : Math.round(cost * (currency === "USD" ? USD_TO_CNY : 1) * 10000) / 10000;
    return { channel, label, model, spec, cost: cny, costText: cost == null ? "按量计费" : currency === "USD" ? `$${cost}` : `¥${cost}` };
}

function fromBuilder(channel, origin, build, price, currency, label, config) {
    const spec = build(config, "prompt", []);
    return row(channel, label, origin + spec.endpoint, spec.body, price(config), currency);
}

function tudouRows() {
    const rows = [];
    for (const [name, backend, prices] of [
        // 香蕉 2.1 was taken off every channel on 2026-12-10.
        // 香蕉 3 went async on 2026-12-10 (1K/2K ¥0.088, 4K ¥0.12, 8K ¥0.20 per image).
        ["Nano Banana 3", "gemini-nano-banana-3", [0.088, 0.088, 0.12]],
        ["Nano Banana Pro", "gemini-3-pro-image-preview", [0.1, 0.1, 0.14]],
    ]) {
        // Async endpoint (since 2026-12); describe.js prices "<backend>-async" as <backend>.
        RES.forEach((r, i) => rows.push(row("tudou", name, `${TUDOU_ORIGIN}/v1/images/generations/async`,
            { model: `${backend}-async`, resolution: r }, prices[i], "CNY")));
    }
    // Its 8K gets a row of its own, like Mart's (the admin table has 1K / 2K / 4K columns).
    rows.push({ ...row("tudou", "Nano Banana 3 · 8K", `${TUDOU_ORIGIN}/v1/images/generations/async`,
        { model: "gemini-nano-banana-3-async", resolution: "8k" }, 0.2, "CNY"), wide: true });
    // 土豆 2.6 is sold at one catch-all price (spec "") for both variants, every resolution and
    // quality, saved for Flare and, through `also`, for Sunburst; it shares the "固定" row with Mart.
    rows.push({
        ...row("tudou", "GPT Image 2.6 · 固定", `${TUDOU_ORIGIN}/v1/images/generations/async`, { model: "gpt-image-2.6-flare-async" }, TUDOU_GPT26_COST, "CNY"),
        costText: "¥0.03～0.15",
        also: ["gpt-image-2.6-sunburst"],
    });
    return rows;
}

function apimartRows() {
    const rows = [];
    const add = (label, patch) => RES.forEach((quality) => rows.push(fromBuilder("apimart", `${APIMART_ORIGIN}/v1`, apiMartImageRequestSpec, apiMartImagePrice, "USD", label,
        { provider: "apimart", size: "1:1", quality, allowOfficial: true, ...patch })));
    // Nano Banana 3 固定 (nano-banana-3-ext): a flat price per image, thinking included, so any
    // thinking level falls back to these rows. Its 8K gets a row of its own (the admin table has
    // 1K / 2K / 4K columns, so it shows as one wide cell). The official line (gemini-nano-banana-3)
    // is admin-only and free for the admin, so it has no rows.
    add("Nano Banana 3 · 固定", { model: "apimart::nano-banana-3", apimartNano3Mode: "fixed" });
    rows.push({ ...fromBuilder("apimart", `${APIMART_ORIGIN}/v1`, apiMartImageRequestSpec, apiMartImagePrice, "USD", "Nano Banana 3 · 固定 · 8K",
        { provider: "apimart", size: "1:1", quality: "8k", model: "apimart::nano-banana-3", apimartNano3Mode: "fixed" }), wide: true });
    add("Nano Banana Pro", { model: "apimart::nano-banana-pro" });
    add("GPT Image 2.6 · 固定", { model: "apimart::gpt-image-2.6", gptImageQuality: "fixed" });
    // Muse Image 2.0 has 1K and 2K only (a 4K row would be its 2K again).
    for (const quality of ["1k", "2k"]) {
        rows.push(fromBuilder("apimart", `${APIMART_ORIGIN}/v1`, apiMartImageRequestSpec, apiMartImagePrice, "USD", "Muse Image 2.0",
            { provider: "apimart", size: "1:1", quality, model: "apimart::muse-image-2" }));
    }
    // Seedream 5.5 (2026-12-29): 1K / 2K / 4K, and every reference image billed on top (spec "image").
    add("Seedream 5.5", { model: `apimart::${APIMART_SEEDREAM_MODEL}` });
    const seedreamRef = apiMartImageReferenceFee(APIMART_SEEDREAM_MODEL);
    rows.push({ channel: "apimart", label: "Seedream 5.5 · 参考图（每张）", model: APIMART_SEEDREAM_BACKEND_MODEL, spec: "image",
        cost: Math.round(seedreamRef * USD_TO_CNY * 10000) / 10000, costText: `$${seedreamRef}`, wide: true, perImage: true });
    for (const variant of ["flare", "sunburst"]) {
        for (const q of GPT_QUALITIES) add(`GPT Image 2.6 · 官方 ${variant} · ${q}`, { model: "apimart::gpt-image-2.6", gptImageQuality: q, apimartGpt25Variant: variant });
    }
    // Video is sold per second, one row per resolution (the admin table shows it as one wide cell).
    for (const model of APIMART_VIDEO_MODELS) {
        const { label, resolutions } = apiMartVideoOptions(model);
        for (const vquality of resolutions) {
            const config = { provider: "apimart", model: `apimart::${model}`, vquality };
            rows.push({ ...fromBuilder("apimart", `${APIMART_ORIGIN}/v1`, apiMartVideoRequestSpec, apiMartVideoPrice, "USD",
                `视频 · ${label} · ${apiMartVideoResolutionLabel(model, vquality)}（每秒）`, config), wide: true, perSecond: true });
        }
        // 4K HDR (HappyWan Prime, 2026-12-18) is a dearer line of its own.
        if (apiMartVideoOptions(model).hdr) {
            const config = { provider: "apimart", model: `apimart::${model}`, vquality: "4k", videoDynamicRange: "hdr" };
            rows.push({ ...fromBuilder("apimart", `${APIMART_ORIGIN}/v1`, apiMartVideoRequestSpec, apiMartVideoPrice, "USD",
                `视频 · ${label} · 4K HDR（每秒）`, config), wide: true, perSecond: true });
        }
        const fee = apiMartVideoImageFee(model);
        if (fee) {
            rows.push({ channel: "apimart", label: `视频 · ${label} · 第 ${fee.free + 1} 张起的图（每张）`, model, spec: "image",
                cost: Math.round(fee.price * USD_TO_CNY * 10000) / 10000, costText: `$${fee.price}`, wide: true, perImage: true });
        }
    }
    // Audio is sold per second of what was really made (charged on an estimate, settled at the end).
    for (const model of APIMART_AUDIO_MODELS) {
        rows.push({ ...fromBuilder("apimart", `${APIMART_ORIGIN}/v1`, (config, text) => apiMartAudioRequestSpec(config, text), apiMartAudioPrice, "USD",
            `音频 · ${apiMartAudioModelLabel(model)}（每秒）`, { provider: "apimart", model: `apimart::${model}` }), wide: true, perSecond: true });
        // 分轨 bills every track it makes, 翻配 the dubbed length; their costs were measured on real tasks.
        rows.push({ ...fromBuilder("apimart", `${APIMART_ORIGIN}/v1`, (config) => apiMartAudioSeparateSpec(config, "", "data:audio/wav;base64,"), () => apiMartAudioTaskPrice("separate"), "USD",
            `音频 · ${apiMartAudioModelLabel(model)} · 分轨（每秒，按每条音轨相加）`, { provider: "apimart", model: `apimart::${model}` }), wide: true, perSecond: true });
        rows.push({ ...fromBuilder("apimart", `${APIMART_ORIGIN}/v1`, (config) => apiMartAudioDubbingSpec(config, "https://example.com/v.mp4"), () => apiMartAudioTaskPrice("dubbing"), "USD",
            `音频 · ${apiMartAudioModelLabel(model)} · 视频翻配（每秒）`, { provider: "apimart", model: `apimart::${model}` }), wide: true, perSecond: true });
    }
    // 提取原文并翻译: Whisper speech to text, one price per request (Mart: $0.006 a minute; the canvas
    // sends at most 10 minutes, so a request costs at most $0.06).
    rows.push({ ...row("apimart", "转文字 · Whisper（每次，最长 10 分钟）", `${APIMART_ORIGIN}/v1/audio/transcriptions`, {}, 0.06, "USD"), wide: true });
    return rows;
}

function runningHubRows() {
    const rows = [];
    const add = (label, patch) => RES.forEach((quality) => rows.push(fromBuilder("runninghub", RUNNINGHUB_ORIGIN, runningHubImageRequestSpec, runningHubImagePrice, "USD", label,
        { provider: "runninghub", size: "1:1", quality, allowOfficial: true, ...patch })));
    add("Nano Banana Pro", { model: "rh::nano-banana-pro" });
    return rows;
}

function grsaiRows() {
    const rows = [];
    for (const [label, model] of [["Nano Banana Pro", "nano-banana-pro"]]) {
        RES.forEach((quality) => rows.push(fromBuilder("grsai", GRSAI_ORIGIN, grsaiImageRequestSpec, grsaiImagePrice, "CNY", label,
            { provider: "grsai", size: "1:1", quality, model: `grsai::${model}` })));
    }
    // GPT image 2.6 is sold per resolution; quality does not change the cost, so it is left out of the spec.
    for (const variant of ["flare", "sunburst"]) {
        RES.forEach((quality) => {
            const config = { provider: "grsai", model: "grsai::gpt-image-2.6", tudouGpt25Variant: variant, size: "1:1", quality };
            const { body } = grsaiImageRequestSpec(config, "prompt", []);
            rows.push(row("grsai", `GPT Image 2.6 · ${variant === "flare" ? "Flare" : "Sunburst"}`, `${GRSAI_ORIGIN}/v1/api/generate`,
                { model: body.model, aspectRatio: body.aspectRatio }, grsaiImagePrice(config), "CNY"));
        });
    }
    return rows;
}

// Text models (prompt helpers, chat) are charged per call; upstream cost depends on usage.
function textRows() {
    return [
        row("tudou", "文本 · Gemini 3.8 Flash", `${TUDOU_ORIGIN}/v1/chat/completions`, { model: "gemini-3.8-flash" }, null, "CNY"),
        row("apimart", "文本 · Gemini 3.8 Flash", `${APIMART_ORIGIN}/v1/chat/completions`, { model: "gemini-3.8-flash" }, null, "USD"),
    ];
}

let cached = null;
export function priceCatalog() {
    if (cached) return cached;
    const seen = new Set();
    // Admin-only models (GPT official: Mart 2.6) are free for the admin and closed to users, so they are not priced.
    cached = [...tudouRows(), ...apimartRows(), ...grsaiRows(), ...runningHubRows(), ...textRows()].filter((r) => {
        if (isAdminOnlyModel(r.channel, r.model)) return false;
        const key = `${r.channel}|${r.model}|${r.spec}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    return cached;
}

// A catalog row priced together with other models (`also`): saving its price saves the
// same price (or removal) for each of them, so the admin fills one cell.
export function withPriceAliases(items) {
    if (!Array.isArray(items)) return items;
    const catalog = priceCatalog();
    return items.flatMap((item) => {
        const spec = String(item?.spec ?? "").trim();
        const r = catalog.find((x) => x.also && x.channel === item?.channel && x.model === String(item?.model || "").trim() && x.spec === spec);
        return r ? [item, ...r.also.map((model) => ({ ...item, model }))] : [item];
    });
}
