// Selling price shown in the canvas for signed-in users. It builds the same
// provider request the canvas sends and reads it with the relay's
// describeRequest, so the price shown is exactly what the relay charges.

import { APIMART_ORIGIN, apiMartAudioDubbingSpec, apiMartAudioPrompt, apiMartAudioSeparateSpec, apiMartAudioTask, apiMartImageRequestSpec, apiMartVideoRequestSpec, isApiMartVideoModel } from "./apimart-api.js?v=20261224-shrink-01";
import { GRSAI_ORIGIN, grsaiImageRequestSpec } from "./grsai-api.js?v=20261221-v32-01";
import { RUNNINGHUB_ORIGIN, runningHubImageRequestSpec } from "./runninghub-api.js?v=20261221-v30-01";
import { describeRequest } from "./account/describe.js?v=20261218-v27-01";

const TUDOU_ORIGIN = "https://api.ai-tudou.net";

const modelName = (value) => String(value || "").split("::").at(-1).trim();

// GPT image 2.6 on Tudou supports 1K/2K/4K and low/medium/high.
const isTudouGpt26 = (config) => modelName(config?.model || config?.imageModel).toLowerCase() === "gpt-image-2.6";
// 土豆香蕉 3 (async, 2026-12-10) also has 8K.
const isTudouNano3 = (config) => ["nano-banana-3", "gemini-nano-banana-3"].includes(modelName(config?.model || config?.imageModel).toLowerCase());

function tudouResolution(config) {
    const q = String(config?.quality || "").trim().toLowerCase();
    const resolution = q === "low" || q === "standard" ? "1k"
        : q === "medium" || q === "hd" ? "2k"
        : q === "high" ? "4k"
        // 8K is 香蕉 3 only; a leftover 8K on another model means its largest size (as on Mart).
        : q === "8k" ? (isTudouNano3(config) ? "8k" : "4k")
        : ["1k", "2k", "4k"].includes(q) ? q : "1k";
    return resolution;
}

function tudouQuality(config) {
    const q = String(config?.gptImageQuality || "").trim().toLowerCase();
    if (isTudouGpt26(config)) return ["xhigh", "max"].includes(q) ? "high" : ["low", "medium", "high"].includes(q) ? q : "medium";
    return ["low", "medium", "high", "xhigh", "max"].includes(q) ? q : "medium";
}

// Mirrors the bundle's tudouBackendModel / request routing.
function tudouRequest(config) {
    const model = modelName(config?.model || config?.imageModel).toLowerCase();
    const resolution = tudouResolution(config);
    if (model === "nano-banana-2.1" || model === "gemini-nano-banana-2.1") {
        return { target: `${TUDOU_ORIGIN}/v1beta/models/gemini-nano-banana-2.1:generateContent`, body: { generationConfig: { imageConfig: { imageSize: resolution.toUpperCase() } } } };
    }
    if (model === "nano-banana-3" || model === "gemini-nano-banana-3") {
        return { target: `${TUDOU_ORIGIN}/v1beta/models/gemini-nano-banana-3:generateContent`, body: { generationConfig: { imageConfig: { imageSize: resolution.toUpperCase() } } } };
    }
    if (model.startsWith("nano-banana-pro") || model === "gemini-3-pro-image-preview") {
        return { target: `${TUDOU_ORIGIN}/v1beta/models/gemini-3-pro-image-preview:generateContent`, body: { generationConfig: { imageConfig: { imageSize: resolution.toUpperCase() } } } };
    }
    if (model === "gpt-image-2.6") {
        const variant = String(config?.tudouGpt25Variant || "flare").trim().toLowerCase() === "sunburst" ? "sunburst" : "flare";
        // Async request since 2026-12-11 (the synchronous line is only a fallback): resolution and quality.
        return { target: `${TUDOU_ORIGIN}/v1/images/generations/async`, body: { model: `${model}-${variant}-async`, resolution, quality: tudouQuality(config) } };
    }
    if (model === "gpt-image-2" || model === "gpt-image-2-all") {
        return { target: `${TUDOU_ORIGIN}/v1/images/generations/async`, body: { model: "gpt-image-2-all", resolution, quality: tudouQuality(config) } };
    }
    return null;
}

function providerRequest(provider, config) {
    const withProvider = { ...config, provider };
    if (provider === "tudou") return tudouRequest(withProvider);
    const builders = {
        apimart: [`${APIMART_ORIGIN}/v1`, apiMartImageRequestSpec],
        runninghub: [RUNNINGHUB_ORIGIN, runningHubImageRequestSpec],
        grsai: [GRSAI_ORIGIN, grsaiImageRequestSpec],
    };
    const entry = builders[provider];
    if (!entry) return null;
    const video = provider === "apimart" && isApiMartVideoModel(config?.model || config?.videoModel);
    const spec = (video ? apiMartVideoRequestSpec : entry[1])(withProvider, "price", []);
    return { target: entry[0] + spec.endpoint, body: spec.body };
}

// Price of one image (or one whole video: per-second price × seconds) in CNY, or null when the model/spec has no price yet.
export function lwSellPrice(config, site, prices = globalThis.__lwPrices) {
    if (!Array.isArray(prices)) return null;
    const provider = site?.provider || config?.provider;
    let request;
    try { request = providerRequest(provider, config); } catch { return null; }
    if (!request) return null;
    const { model, spec, count, unit } = describeRequest(new URL(request.target), request.body);
    const resolution = spec.split("/")[0];
    const find = (s) => prices.find((p) => p.channel === provider && p.model === model && p.spec === s);
    const hit = find(spec) || find(resolution) || find("");
    if (!hit) return null;
    return unit ? Math.round(Number(hit.price) * count * 1000) / 1000 : Number(hit.price);
}

// Audio (Seed Audio) is charged on an estimate of its length and settled at the end by what it really
// made. These give the canvas the same estimate the relay charges: the seconds, and their price (CNY).
// 分轨 / 翻配 (config.audioTask) are estimated from the connected input's length (inputMs).
function audioRequest(config, text, refCount, inputMs = 0) {
    const model = modelName(config?.model || config?.audioModel);
    const target = new URL(`${APIMART_ORIGIN}/v1/audios/generations`);
    const cfg = { ...config, model };
    const task = apiMartAudioTask(config);
    if (task === "separate") return describeRequest(target, apiMartAudioSeparateSpec(cfg, text, "data:", inputMs).body);
    if (task === "dubbing") return describeRequest(target, apiMartAudioDubbingSpec(cfg, "https://v", inputMs).body);
    return describeRequest(target, { model, prompt: apiMartAudioPrompt(config, text, refCount) });
}

export function lwAudioSeconds(config, text = "", refCount = 0, inputMs = 0) {
    return audioRequest(config, text, refCount, inputMs).count;
}

export function lwAudioSellPrice(config, text = "", refCount = 0, prices = globalThis.__lwPrices, inputMs = 0) {
    if (!Array.isArray(prices)) return null;
    const { model, spec, count } = audioRequest(config, text, refCount, inputMs);
    const hit = prices.find((p) => p.channel === "apimart" && p.model === model && p.spec === spec);
    return hit ? Math.round(Number(hit.price) * count * 1000) / 1000 : null;
}
