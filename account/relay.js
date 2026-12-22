// Pay-with-balance relay: /api/account/relay?t=<masked upstream URL>
//
// The browser sends a normal provider request whose API key is the placeholder
// "lw-balance". index.html reroutes it here. We look up the selling price,
// take it from the user's balance, call the provider with the site's own key,
// and refund automatically when the provider rejects the request.

import { createHash, randomBytes } from "node:crypto";

import { background, checkLowBalances } from "./alerts.js";
import { channelConfig } from "./channels.js";
import { apiMartVideoInputPrice, apiMartVideoPrice } from "../apimart-api.js";
import { describeRequest, isVideoModel } from "./describe.js";
import { CHANNEL_LABELS, rewriteUrls, scrubText, unmaskTarget, verifyImageToken } from "./mask.js";
import { AccountError, adjustBalance, chargeUpToBalance, milliToYuan } from "./service.js";
import { findTaskId, recordTask, settleTask, taskOutcome } from "./tasks.js";

export { describeRequest };

export const BALANCE_KEY = "lw-balance";

// Upstream hosts the relay may call, and which channel's key they use.
const HOSTS = [
    [/^api\.ai-tudou\.net$/, "tudou"],
    [/^api\.apimart\.ai$/, "apimart"],
    [/^grsaiapi\.com$/, "grsai"],
    [/^www\.runninghub\.ai$/, "runninghub"],
];

// GPT Image and Nano Banana 3 official (usage-billed) models are for admins only. Names repeat across channels
// (Grsai's per-call gpt-image-2.6-flare is open to users), so the list is per channel.
export const ADMIN_ONLY_MODELS = {
    apimart: new Set(["gpt-image-2.6-flare", "gpt-image-2.6-sunburst", "gemini-nano-banana-3"]),
};
export const isAdminOnlyModel = (channel, model) => Boolean(ADMIN_ONLY_MODELS[channel]?.has(model));
// Models no channel offers any more (土豆 gemini-nano-banana-2.1, Mart …-2.1-ext, Grsai nano-banana-2.1).
export const isRetiredModel = (model) => /^(gemini-)?nano-banana-2\.1(-ext)?$/i.test(String(model || ""));
// Models that may return more images than asked for (Nano Banana 3 layers): each extra image
// is charged at the plain price of its size when the finished task comes back.
export const EXTRA_IMAGE_MODELS = {
    apimart: new Set(["gemini-nano-banana-3", "nano-banana-3-ext"]),
};
// 土豆香蕉 3 returns layers only from its Gemini-native endpoint, which answers at once: there the
// extra images are counted as the answer passes through (watchNativeImages), at the same price.
export const NATIVE_EXTRA_IMAGE_MODELS = {
    tudou: new Set(["gemini-nano-banana-3"]),
};
const mayReturnExtraImages = (channel, model, target) => EXTRA_IMAGE_MODELS[channel]?.has(model)
    || (NATIVE_EXTRA_IMAGE_MODELS[channel]?.has(model) && /:generateContent$/.test(target.pathname));
// Text and 老屋 Agent requests are billed at 2x actual upstream token cost (CNY per 1M tokens).
export const TEXT_PRICE_MULTIPLIER = 2;
export const MIN_TEXT_CHARGE_MILLI = 10; // minimum ฿0.01 per successful text/Agent call
const TEXT_USD_TO_CNY = 6.7;
const TEXT_RATES_CNY_PER_M = {
    apimart: {
        "gpt-6.2-sol": [1.6 * TEXT_USD_TO_CNY, 0.08 * TEXT_USD_TO_CNY, 8.0 * TEXT_USD_TO_CNY],
        "gemini-4-hydrogen": [1.2 * TEXT_USD_TO_CNY, 0.06 * TEXT_USD_TO_CNY, 6.0 * TEXT_USD_TO_CNY],
        "gemini-4-argon": [1.6 * TEXT_USD_TO_CNY, 0.08 * TEXT_USD_TO_CNY, 8.0 * TEXT_USD_TO_CNY],
        "gemini-3.8-flash": [0.6 * TEXT_USD_TO_CNY, 0.06 * TEXT_USD_TO_CNY, 3.0 * TEXT_USD_TO_CNY],
        "deepseek-v4.1-flash": [0.23 * TEXT_USD_TO_CNY, 0.005 * TEXT_USD_TO_CNY, 0.91 * TEXT_USD_TO_CNY],
    },
};

export function isUsageBilledText(channel, target, model) {
    const p = target?.pathname || "";
    if (channel !== "apimart") return false;
    if (model === "gpt-6.2-sol") return p === "/v1/responses" || p === "/v1/chat/completions";
    if (model === "deepseek-v4.1-flash") return p === "/v1/chat/completions" || p === "/v1/responses";
    if (model === "gemini-4-hydrogen" || model === "gemini-4-argon" || model === "gemini-3.8-flash") {
        return p === "/v1/chat/completions"
            || p === `/v1beta/models/${model}:generateContent`
            || p === `/v1beta/models/${model}:streamGenerateContent`;
    }
    return false;
}

export function extractTokenUsage(data) {
    if (!data || typeof data !== "object") return null;
    if (data.usageMetadata && typeof data.usageMetadata === "object") {
        const u = data.usageMetadata;
        if (u.promptTokenCount != null || u.candidatesTokenCount != null || u.thoughtsTokenCount != null) {
            return {
                inputTokens: Number(u.promptTokenCount) || 0,
                cachedTokens: Number(u.cachedContentTokenCount) || 0,
                outputTokens: (Number(u.candidatesTokenCount) || 0) + (Number(u.thoughtsTokenCount) || 0),
            };
        }
    }
    const u = data.response?.usage || data.usage;
    if (!u || typeof u !== "object") return null;
    if (u.input_tokens != null || u.output_tokens != null) {
        return {
            inputTokens: Number(u.input_tokens) || 0,
            cachedTokens: Number(u.input_tokens_details?.cached_tokens) || 0,
            outputTokens: Number(u.output_tokens) || 0,
        };
    }
    if (u.prompt_tokens != null || u.completion_tokens != null) {
        return {
            inputTokens: Number(u.prompt_tokens) || 0,
            cachedTokens: Number(u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens) || 0,
            outputTokens: Number(u.completion_tokens) || 0,
        };
    }
    return null;
}

// A low estimate of a request's input tokens from its text (inline pictures and other long
// base64 strings are left out: their token count has nothing to do with their length).
export function estimateInputTokens(payload) {
    let chars = 0;
    const walk = (value) => {
        if (typeof value === "string") {
            if (value.length > 4096 && (value.startsWith("data:") || !/\s/.test(value.slice(0, 2048)))) return;
            chars += value.length;
        } else if (Array.isArray(value)) {
            value.forEach(walk);
        } else if (value && typeof value === "object") {
            Object.values(value).forEach(walk);
        }
    };
    walk(payload);
    return Math.ceil(chars / 4);
}

// Web search in 老屋 Agent (12-22): the platform bills each search on top of the tokens, so it is
// charged per search at about 2x cost. Real tests 12-22: GPT's web_search about $0.01 a search
// (opening a found page is free); Gemini's Google search about $0.022 per answer that searched.
export const SEARCH_MILLI = { "gpt-6.2-sol": 150, gemini: 300 };
export function countWebSearches(data) {
    if (!data || typeof data !== "object") return 0;
    const output = data.response?.output || data.output;
    if (Array.isArray(output)) {
        return output.filter((o) => o?.type === "web_search_call" && (o.action?.type || "search") === "search").length;
    }
    if (Array.isArray(data.candidates)) {
        return data.candidates.some((c) => c?.groundingMetadata?.webSearchQueries?.length || c?.groundingMetadata?.groundingChunks?.length) ? 1 : 0;
    }
    return 0;
}
export function searchMilli(model, searches) {
    if (!(searches > 0)) return 0;
    const each = model === "gpt-6.2-sol" ? SEARCH_MILLI["gpt-6.2-sol"] : /^gemini-/.test(model) ? SEARCH_MILLI.gemini : 0;
    return each * searches;
}

export function computeTextUsageMilli(channel, model, usage) {
    const rate = TEXT_RATES_CNY_PER_M[channel]?.[model];
    if (!rate) return MIN_TEXT_CHARGE_MILLI;
    const inputTokens = Math.max(0, Number(usage?.inputTokens) || 0);
    const cachedTokens = Math.max(0, Math.min(inputTokens, Number(usage?.cachedTokens) || 0));
    const outputTokens = Math.max(0, Number(usage?.outputTokens) || 0);
    const uncachedTokens = inputTokens - cachedTokens;
    let [inRate, cacheRate, outRate] = rate;
    if (model === "gpt-6.2-sol" && inputTokens > 272_000) {
        inRate *= 2;
        outRate *= 2;
    }
    const costYuan = (uncachedTokens * inRate + cachedTokens * cacheRate + outputTokens * outRate) / 1_000_000;
    return Math.max(MIN_TEXT_CHARGE_MILLI, Math.ceil(costYuan * TEXT_PRICE_MULTIPLIER * 1000));
}
// Channels only the admin may use (none for now: 土豆 is open to users, called from their browser).
export const ADMIN_ONLY_CHANNELS = new Set();

// Polling, uploads and result queries are free; only generation is charged. So is 我的音色
// (Mart's /audios/voices: registering a recording and asking after one voice).
const FREE_PATH = /\/upload|\/query$|\/result$|\/tasks(?:\/|$)|\/audios\/voices(?:\/[^/]+)?$/;
// The voice list holds everyone's voices (one Mart account for the whole site): never read it.
const PRIVATE_PATH = /\/audios\/voices\/?$/;

export function channelForUrl(raw) {
    let target;
    try {
        target = new URL(String(raw || ""));
    } catch {
        throw new AccountError(400, "bad_target", "目标地址不正确");
    }
    if (target.protocol !== "https:") throw new AccountError(400, "bad_target", "目标地址不正确");
    const hit = HOSTS.find(([re]) => re.test(target.hostname));
    if (!hit) throw new AccountError(400, "bad_target", "这个平台不支持余额生成");
    return { target, channel: hit[1] };
}

// Most specific price wins: "2k/high", then "2k", then the model's catch-all "".
export async function findPrice(db, channel, model, spec) {
    const resolution = spec.split("/")[0];
    const rows = await db.query(
        `SELECT price_milli, spec FROM lw_prices
         WHERE channel = $1 AND model = $2 AND enabled AND spec IN ($3, $4, '')
         ORDER BY (spec = $3) DESC, (spec = $4) DESC LIMIT 1`,
        [channel, model, spec, resolution],
    );
    return rows[0] ? Number(rows[0].price_milli) : null;
}

// Failures that happen before the request leaves: no connection, no TLS handshake, no address.
export function droppedBeforeSending(error) {
    const cause = error?.cause || {};
    const text = `${cause.message || ""} ${error?.message || ""}`;
    return /before secure TLS connection was established/i.test(text)
        || ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "ETIMEDOUT"].includes(cause.code);
}

// What Mart is expected to charge for a video task (millionths of a dollar), from its own prices: the
// output seconds, plus HappyWan's connected seconds at their (lower) input price. The final charge is
// scaled by Mart's real cost against this (tasks.js settleCost).
export function videoUpstreamMicro(model, spec, count, inputSeconds = 0) {
    const [resolution, range] = String(spec || "").split("-");
    const config = { model, vquality: resolution, videoDynamicRange: range === "hdr" ? "hdr" : "" };
    const out = Number(apiMartVideoPrice(config)) || 0;
    if (!out) return 0;
    const inPrice = Number(apiMartVideoInputPrice(config)) || out;
    return Math.round(((count - inputSeconds) * out + inputSeconds * inPrice) * 1e6);
}

export async function findExactPrice(db, channel, model, spec) {
    const rows = await db.query(
        "SELECT price_milli FROM lw_prices WHERE channel = $1 AND model = $2 AND enabled AND spec = $3 LIMIT 1",
        [channel, model, spec],
    );
    return rows[0] ? Number(rows[0].price_milli) : null;
}

// Result and upload links reach users as /api/account/img?t=… (signed, sign-in
// only). When a user sends one back as a reference, the supplier must get its
// own original link, or its download is refused.
const PROXIED_IMAGE = /https?:\/\/[^"'\s\\]+\/api\/account\/img\?t=([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/g;

export function restoreImageUrls(raw) {
    if (!raw) return raw;
    const text = new TextDecoder().decode(raw);
    if (!text.includes("/api/account/img?t=")) return raw;
    return new TextEncoder().encode(text.replace(PROXIED_IMAGE, (link, token) => verifyImageToken(token) || link));
}

function forwardHeaders(request, apiKey) {
    const headers = new Headers();
    for (const name of ["content-type", "accept"]) {
        const value = request.headers.get(name);
        if (value) headers.set(name, value);
    }
    headers.set("authorization", `Bearer ${apiKey}`);
    return headers;
}

function copyHeaders(upstream) {
    const headers = new Headers();
    for (const name of ["content-type", "cache-control"]) {
        const value = upstream.headers.get(name);
        if (value) headers.set(name, value);
    }
    headers.set("x-lw-relay", "1");
    return headers;
}

function passThrough(upstream) {
    return new Response(upstream.body, { status: upstream.status, headers: copyHeaders(upstream) });
}

// Users never see supplier names or URLs: errors are scrubbed and result URLs
// in small JSON bodies are pointed at the image proxy.
// x-lw-refund tells the page how much this request gave back, so it can say so.
function withRefund(headers, refundedMilli) {
    if (refundedMilli > 0) headers.set("x-lw-refund", String(milliToYuan(refundedMilli)));
    return headers;
}

export function userErrorMessage(status, message, refundedMilli) {
    const text = typeof message === "string" ? message : JSON.stringify(message);
    // Gateway timeouts and outages (502/503/504, Cloudflare 52x) carry long technical pages.
    const busy = status >= 500 && (status >= 520 || [502, 503, 504].includes(status) || /timeout|timed out|cloudflare|gateway/i.test(text));
    const base = busy ? `平台繁忙或超时（${status}），请稍后重试` : scrubText(text).slice(0, 500) || `生成失败（${status}）`;
    return refundedMilli > 0 ? `${base}。本次费用 ${milliToYuan(refundedMilli)} 已退回余额` : base;
}

async function forUser(upstream, request, onJson, refunded = () => 0, { rewrite = true } = {}) {
    const type = upstream.headers.get("content-type") || "";
    const length = Number(upstream.headers.get("content-length") || 0);
    if (upstream.status >= 400) {
        const text = await upstream.text().catch(() => "");
        let message = "";
        try {
            const data = JSON.parse(text);
            message = data?.error?.message || data?.message || data?.msg || data?.error || "";
        } catch { message = text; }
        const body = { error: { message: userErrorMessage(upstream.status, message, refunded()) } };
        const headers = withRefund(new Headers({ "Content-Type": "application/json; charset=utf-8", "x-lw-relay": "1" }), refunded());
        return new Response(JSON.stringify(body), { status: upstream.status, headers });
    }
    if (type.includes("json") && !type.includes("stream") && (!length || length < 2_000_000)) {
        const text = await upstream.text();
        let data;
        try { data = JSON.parse(text); } catch { return new Response(text, { status: upstream.status, headers: copyHeaders(upstream) }); }
        if (onJson) await onJson(data).catch((error) => console.error("Relay task tracking failed:", error));
        const origin = new URL(request.url).origin;
        const out = rewrite ? rewriteUrls(data, origin) : data;
        return new Response(JSON.stringify(out), { status: upstream.status, headers: withRefund(copyHeaders(upstream), refunded()) });
    }
    return passThrough(upstream);
}

// Hashes of the pictures a Gemini request sends (inlineData), to spot one handed back unchanged.
export function inlineInputHashes(payload) {
    const hashes = new Set();
    for (const content of Array.isArray(payload?.contents) ? payload.contents : []) {
        for (const part of Array.isArray(content?.parts) ? content.parts : []) {
            const data = (part?.inlineData || part?.inline_data)?.data;
            if (typeof data === "string" && data) hashes.add(createHash("sha256").update(data).digest("hex"));
        }
    }
    return hashes;
}

// Counts the pictures of a synchronous Gemini answer as its text streams by, without holding it.
// Thought pictures (a part with "thought": true) and a reference handed back unchanged are
// counted apart: neither is a new image. feed(text) any number of times, then finish().
export function nativeImageCounter(inputHashes = new Set()) {
    const START = /"inline_?[dD]ata"\s*:\s*\{[^{}]*?"data"\s*:\s*"/;
    const THOUGHT_BEFORE = /"thought"\s*:\s*true\s*,\s*$/;
    const THOUGHT_AFTER = /^[^{}]*\}\s*,\s*"thought"\s*:\s*true/;
    const seen = { images: 0, thoughts: 0, echoes: 0 };
    let mode = "seek";
    let buf = "";
    let hash = null;
    let current = null;
    const classify = (after) => {
        if (current.thought || THOUGHT_AFTER.test(after)) seen.thoughts += 1;
        else if (inputHashes.has(current.digest)) seen.echoes += 1;
        else seen.images += 1;
        current = null;
        mode = "seek";
    };
    const step = (ending) => {
        for (;;) {
            if (mode === "seek") {
                const m = START.exec(buf);
                if (!m) {
                    buf = buf.slice(-512);
                    return;
                }
                current = { thought: THOUGHT_BEFORE.test(buf.slice(Math.max(0, m.index - 64), m.index)) };
                hash = createHash("sha256");
                buf = buf.slice(m.index + m[0].length);
                mode = "data";
            } else if (mode === "data") {
                const end = buf.indexOf('"');
                if (end === -1) {
                    hash.update(buf);
                    buf = "";
                    return;
                }
                hash.update(buf.slice(0, end));
                current.digest = hash.digest("hex");
                hash = null;
                buf = buf.slice(end + 1);
                mode = "after";
            } else {
                if (buf.length < 160 && !ending) return;
                classify(buf.slice(0, 160));
            }
        }
    };
    return {
        feed(text) {
            buf += text;
            step(false);
        },
        finish(text = "") {
            buf += text;
            step(true);
            if (mode === "data") seen.images += 1; // cut off mid-picture: still an image the platform made
            return { ...seen };
        },
    };
}

// A synchronous Gemini call can answer 200 without an image (e.g. blocked by safety): refund then.
// Pictures beyond the paid ones (土豆香蕉 3 layers) are charged once the answer is complete.
function watchNativeImages(upstream, { refund, inputHashes, chargeExtra }) {
    const decoder = new TextDecoder();
    const counter = nativeImageCounter(inputHashes);
    const watch = new TransformStream({
        transform(chunk, controller) {
            counter.feed(decoder.decode(chunk, { stream: true }));
            controller.enqueue(chunk);
        },
        async flush() {
            const seen = counter.finish(decoder.decode());
            if (!seen.images) await refund("平台未返回图片");
            else await chargeExtra?.(seen.images);
        },
    });
    return new Response(upstream.body.pipeThrough(watch), { status: upstream.status, headers: copyHeaders(upstream) });
}

function streamEventOutputChars(obj) {
    if (!obj || typeof obj !== "object") return 0;
    let total = 0;
    const parts = obj.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
        for (const p of parts) total += String(p?.text || "").length + (p?.functionCall ? 16 : 0);
    }
    const delta = obj.choices?.[0]?.delta;
    if (delta) total += String(delta.content || "").length + (delta.tool_calls?.length ? 16 : 0);
    if (typeof obj.delta === "string") total += obj.delta.length;
    if (typeof obj.output_text === "string") total += obj.output_text.length;
    return total;
}

function settleTextStream(upstream, settle) {
    const decoder = new TextDecoder();
    let buffer = "";
    let lastUsage = null;
    let outChars = 0;
    const scanLine = (line) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) return;
        const raw = trimmed.slice(5).trim();
        if (!raw || raw === "[DONE]") return;
        try {
            const obj = JSON.parse(raw);
            const usage = extractTokenUsage(obj);
            if (usage) lastUsage = usage;
            outChars += streamEventOutputChars(obj);
        } catch { /* ignore partial/non-JSON SSE frames */ }
    };
    // Settles exactly once, also when the browser stops reading (the user pressed stop or closed
    // the page): what was already produced upstream is billed either way.
    let settled = false;
    const settleOnce = async () => {
        if (settled) return;
        settled = true;
        buffer += decoder.decode();
        if (buffer) scanLine(buffer);
        buffer = "";
        await settle(lastUsage, outChars);
    };
    const reader = upstream.body.getReader();
    const watched = new ReadableStream({
        async pull(controller) {
            try {
                const { done, value } = await reader.read();
                if (done) {
                    await settleOnce();
                    controller.close();
                    return;
                }
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split(/\r?\n/);
                buffer = lines.pop() ?? "";
                for (const line of lines) scanLine(line);
                controller.enqueue(value);
            } catch (error) {
                await settleOnce().catch(() => {});
                controller.error(error);
            }
        },
        async cancel(reason) {
            await settleOnce().catch(() => {});
            await reader.cancel(reason).catch(() => {});
        },
    });
    return new Response(watched, { status: upstream.status, headers: copyHeaders(upstream) });
}

// Native image calls (…:generateContent) answer only when every picture is done: Nano Banana 3 layers took 218 s at
// 1K in the 12-10 test, and bigger sizes take longer. Node's built-in fetch gives up after 5 minutes without response
// headers (the user would see a failure while the platform still bills us), so these calls get 15 minutes.
// Node does not export its fetch agent class, so it is taken from the global agent (there once fetch has loaded).
export const LONG_WAIT_MS = 15 * 60 * 1000;
let longWaitAgent;
export async function longWaitDispatcher() {
    if (longWaitAgent !== undefined) return longWaitAgent;
    const key = Symbol.for("undici.globalDispatcher.1");
    try {
        if (!globalThis[key]) await fetch("data:,").catch(() => {});
        const Agent = globalThis[key]?.constructor;
        longWaitAgent = typeof Agent === "function" ? new Agent({ headersTimeout: LONG_WAIT_MS, bodyTimeout: LONG_WAIT_MS }) : null;
    } catch {
        longWaitAgent = null;
    }
    return longWaitAgent;
}

export async function relay(db, user, request, { fetchImpl = fetch } = {}) {
    const url = new URL(request.url);
    const masked = url.searchParams.get("t");
    const { target, channel } = channelForUrl(masked ? unmaskTarget(masked) : url.searchParams.get("url"));
    const method = request.method.toUpperCase();
    if (!["GET", "HEAD", "POST"].includes(method)) throw new AccountError(405, "bad_method", "不支持的请求方式");

    // Reads are only for task polling and results; account/balance endpoints stay private.
    if ((method !== "POST" && !FREE_PATH.test(target.pathname)) || (method !== "POST" && PRIVATE_PATH.test(target.pathname))) {
        throw new AccountError(403, "forbidden_path", "这个接口不能通过余额调用");
    }
    if (user.role !== "admin" && ADMIN_ONLY_CHANNELS.has(channel)) throw new AccountError(403, "admin_only_channel", "这个渠道暂未开放");

    const config = await channelConfig(db, channel);
    if (!config.enabled || !config.apiKey) {
        throw new AccountError(503, "channel_off", "这个平台暂时不能用余额生成，请联系管理员");
    }

    const raw = method === "POST" ? await request.arrayBuffer() : undefined;
    let body = /json/.test(request.headers.get("content-type") || "") ? restoreImageUrls(raw) : raw;

    let charge = null;
    let usageBill = null;
    let inputHashes = null;
    if (method === "POST" && !FREE_PATH.test(target.pathname)) {
        let payload = null;
        const type = request.headers.get("content-type") || "";
        if (type.includes("json")) {
            try {
                payload = JSON.parse(new TextDecoder().decode(raw));
            } catch {
                throw new AccountError(400, "bad_json", "请求格式不正确");
            }
            // The canvas's lengths (lw_estimate_seconds for 分轨 / 翻配, lw_input_seconds for connected
            // videos) are for our charge only, never for the platform.
            if (payload && typeof payload === "object" && Object.keys(payload).some((key) => key.startsWith("lw_"))) {
                const rest = Object.fromEntries(Object.entries(payload).filter(([key]) => !key.startsWith("lw_")));
                body = restoreImageUrls(new TextEncoder().encode(JSON.stringify(rest)));
            }
        }
        // Transcription comes as a form: only Whisper is sold, whatever model the form names.
        if (/\/audio\/transcriptions$/.test(target.pathname) && !/name="model"\r?\n\r?\nwhisper-1\r?\n/.test(new TextDecoder().decode(raw))) {
            throw new AccountError(400, "bad_model", "转文字只支持 whisper-1");
        }
        const { model, spec, count, unit: per, extraImages = 0, bySeconds = false, settleByCost = false, inputSeconds = 0 } = describeRequest(target, payload);
        // 香蕉 2.1 was taken off every channel on 2026-12-10; a page opened before then may still ask for it.
        if (isRetiredModel(model)) {
            throw new AccountError(410, "model_retired", "Nano Banana 2.1 已下线，请刷新页面后换用 Nano Banana 3 或 Nano Banana Pro");
        }
        // Reference videos / recordings: HappyWan and Muse Video only (2026-12-18), billed by their length
        // and settled against Mart's real cost. Every other video model still takes images only.
        if (isVideoModel(model) && !/^(happywan|muse-video)/i.test(model) && (payload?.video_urls?.length || payload?.audio_urls?.length)) {
            throw new AccountError(400, "video_refs_off", "暂不支持参考视频和参考音频，请只连接图片");
        }
        const isAdmin = user.role === "admin";
        const sourceTaskId = typeof payload?.extend_from_task_id === "string" ? payload.extend_from_task_id.trim() : "";
        if (!isAdmin && sourceTaskId) {
            const owned = await db.query(
                `SELECT 1 FROM lw_tasks WHERE channel = $1 AND task_id = $2 AND user_id = $3 LIMIT 1`,
                [channel, sourceTaskId, user.id],
            );
            if (!owned[0]) {
                throw new AccountError(403, "not_your_task", "只能续拍或修改自己生成的视频");
            }
        }
        if (!isAdmin && isAdminOnlyModel(channel, model)) {
            throw new AccountError(403, "admin_only", "官方模式仅管理员可用，请切换到固定模式");
        }
        const usageText = isUsageBilledText(channel, target, model);
        if (usageText && !isAdmin) {
            // The bill comes after the answer and never takes a balance below zero, so the
            // balance must at least cover what the request itself (its input) will cost.
            const needed = computeTextUsageMilli(channel, model, { inputTokens: estimateInputTokens(payload), outputTokens: 0 });
            if (!(Number(user.balanceMilli) >= needed)) {
                throw new AccountError(402, "insufficient", "余额不足，请先兑换充值");
            }
            if (/\/chat\/completions$/.test(target.pathname) && payload && payload.stream !== false) {
                body = new TextEncoder().encode(JSON.stringify({
                    ...payload,
                    stream_options: { ...(payload.stream_options || {}), include_usage: true },
                }));
            }
            usageBill = {
                channel,
                model,
                ref: `relay:${randomBytes(6).toString("hex")}`,
                reqBytes: body ? body.byteLength : 0,
            };
        } else {
            // The owner's own generations are not charged.
            // 分轨 / 翻配 need a price of their own: falling back to the speech price would sell them unpriced.
            const unit = isAdmin ? 0 : !model ? null : bySeconds && spec ? await findExactPrice(db, channel, model, spec) : await findPrice(db, channel, model, spec);
            if (unit == null) {
                const label = [CHANNEL_LABELS[channel] || channel, model || "?", spec].filter(Boolean).join(" / ");
                throw new AccountError(402, "not_priced", `这个模型还没开放余额生成（${label}），请联系管理员定价`);
            }
            const imageUnit = !extraImages || isAdmin ? 0 : await findPrice(db, channel, model, "image");
            if (imageUnit == null) {
                throw new AccountError(402, "not_priced", `这个模型的参考图还没定价（${CHANNEL_LABELS[channel] || channel} / ${model} / 每张图），请联系管理员定价`);
            }
            const amount = unit * count + imageUnit * extraImages;
            const ref = `relay:${randomBytes(6).toString("hex")}`;
            const note = `${channel} ${model}${spec ? ` ${spec}` : ""}${per ? ` ${count}${per}` : count > 1 ? ` ×${count}` : ""}${extraImages ? ` +${extraImages}张图` : ""}`;
            if (amount > 0) {
                const balance = await adjustBalance(db, user.id, -amount, { kind: "usage", note, ref });
                if (balance === null) throw new AccountError(402, "insufficient", "余额不足，请先兑换充值");
                // Extra layer images cost the plain picture price of this size: the thinking (e.g. "1k/high")
                // was paid once with the first image. Unpriced plain size → the paid unit price.
                const extraImageMilli = mayReturnExtraImages(channel, model, target)
                    ? (spec.includes("/") ? await findPrice(db, channel, model, spec.split("/")[0]) : unit) ?? unit
                    : 0;
                charge = { amount, note, ref, ...(extraImageMilli ? { paidImages: count, extraImageMilli } : {}), ...(bySeconds ? { paidSeconds: count, secondMilli: unit } : {}),
                    ...(settleByCost ? { upstreamMicro: videoUpstreamMicro(model, spec, count, inputSeconds) } : {}) };
                if (/:generateContent$/.test(target.pathname)) inputHashes = inlineInputHashes(payload);
            }
        }
    }

    let refundedMilli = 0;
    const refund = async (reason) => {
        if (!charge) return;
        const c = charge;
        charge = null;
        refundedMilli += c.amount;
        await adjustBalance(db, user.id, c.amount, { kind: "refund", note: `${c.note}（${reason}）`, ref: c.ref })
            .catch((error) => console.error("Relay refund failed:", c.ref, error));
    };

    let upstream;
    try {
        const dispatcher = /:generateContent$/.test(target.pathname) ? await longWaitDispatcher() : null;
        // A line that drops while connecting never delivered the request, so trying again cannot
        // run (or charge) anything twice. Seen often through a local proxy (2026-12-18).
        for (let attempt = 1; ; attempt += 1) {
            try {
                upstream = await fetchImpl(target, {
                    method,
                    headers: forwardHeaders(request, config.apiKey),
                    body,
                    redirect: "manual",
                    signal: request.signal,
                    ...(dispatcher ? { dispatcher } : {}),
                });
                break;
            } catch (error) {
                // Up to 5 tries over about 10 s: a home line through a proxy can drop several in a row.
                if (attempt >= 5 || request.signal?.aborted || !droppedBeforeSending(error)) throw error;
                await new Promise((resolve) => setTimeout(resolve, (globalThis.__lwRelayRetryMs ?? 1000) * attempt));
            }
        }
    } catch (error) {
        // Written to the server log only (the user sees the plain message): which call, and why.
        console.error(`Relay upstream failed (${channel} ${method} ${target.pathname}, ${body ? body.byteLength ?? 0 : 0} bytes):`, error?.message, error?.cause?.code || "", error?.cause?.message || "");
        await refund("连接失败");
        throw new AccountError(502, "upstream_failed", "连接平台失败，费用已退回");
    }
    if (upstream.status >= 400) await refund(`平台返回 ${upstream.status}`);
    if (charge && upstream.status < 300 && upstream.body && /:generateContent$/.test(target.pathname)) {
        const paid = charge;
        background(checkLowBalances(db, { ids: [channel] }));
        return watchNativeImages(upstream, {
            refund,
            inputHashes: inputHashes || new Set(),
            chargeExtra: async (images) => {
                const extra = images - Number(paid.paidImages || 1);
                if (!(paid.extraImageMilli > 0) || extra <= 0) return;
                await chargeUpToBalance(db, user.id, extra * paid.extraImageMilli, {
                    kind: "usage",
                    note: `${paid.note}（分层多出 ${extra} 张）`,
                    ref: `${paid.ref}:extra`,
                }).catch((error) => console.error("Extra image charge failed:", paid.ref, error));
            },
        });
    }
    // After a charged generation, check that site's balance (throttled) and email the admin if low.
    if (charge && upstream.status < 300) background(checkLowBalances(db, { ids: [channel] }));
    if (user.role === "admin") return passThrough(upstream);

    if (usageBill && upstream.status < 300) {
        const settleUsage = async (usage, sawOutput, searches = 0) => {
            if (!usage && !(sawOutput > 0)) return 0;
            const effective = usage || {
                inputTokens: Math.ceil(usageBill.reqBytes / 4),
                cachedTokens: 0,
                outputTokens: Math.ceil(sawOutput / 2.5),
            };
            const milli = computeTextUsageMilli(usageBill.channel, usageBill.model, effective) + searchMilli(usageBill.model, searches);
            const taken = await chargeUpToBalance(db, user.id, milli, {
                kind: "usage",
                note: `${usageBill.channel} ${usageBill.model} 文本${searches > 0 ? `（联网搜索 ${searches} 次）` : ""}`,
                ref: usageBill.ref,
            }).catch((error) => {
                console.error("Relay text charge failed:", usageBill.ref, error);
                return 0;
            });
            if (taken > 0) background(checkLowBalances(db, { ids: [channel] }));
            return taken;
        };
        const resType = upstream.headers.get("content-type") || "";
        if (upstream.body && (resType.includes("stream") || /:streamGenerateContent$/.test(target.pathname))) {
            return settleTextStream(upstream, settleUsage);
        }
        return forUser(upstream, request, async (data) => {
            if (data?.error) return;
            const u = extractTokenUsage(data);
            if (/:generateContent$/.test(target.pathname) && Array.isArray(data?.candidates)) {
                const hasParts = data.candidates.some((c) => Array.isArray(c?.content?.parts) && c.content.parts.some((p) => p?.text || p?.functionCall));
                if (!hasParts && !(u?.outputTokens > 0)) return;
            }
            await settleUsage(u, 1, countWebSearches(data));
        }, () => 0, { rewrite: false });
    }

    // Async tasks: remember charged submissions, settle them when a status check comes back.
    const isChat = /\/chat\/completions$/.test(target.pathname);
    const onJson = isChat ? null : async (data) => {
        if (charge) {
            const taskId = findTaskId(data);
            const failedNow = taskOutcome(data) === "failed" || (!taskId && (data?.error || (typeof data?.code === "number" && data.code !== 0 && data.code !== 200)));
            if (failedNow) {
                await refund("平台返回失败");
            } else if (taskId) {
                await recordTask(db, { channel, taskId, userId: user.id, ref: charge.ref, amount: charge.amount, note: charge.note, paidImages: charge.paidImages, extraImageMilli: charge.extraImageMilli, paidSeconds: charge.paidSeconds, secondMilli: charge.secondMilli, upstreamMicro: charge.upstreamMicro });
            }
            return;
        }
        if (FREE_PATH.test(target.pathname)) {
            let taskId = findTaskId(data)
                || target.pathname.match(/\/tasks\/([^/]+)$/)?.[1]
                || target.searchParams.get("id")
                || "";
            if (!taskId && raw) {
                try { taskId = String(JSON.parse(new TextDecoder().decode(raw))?.taskId || ""); } catch { /* not JSON */ }
            }
            await settleTask(db, channel, decodeURIComponent(taskId), taskOutcome(data), (milli) => { refundedMilli += milli; }, data);
        }
    };
    // Result links stay the supplier's own and the browser downloads them directly.
    return forUser(upstream, request, onJson, () => refundedMilli, { rewrite: false });
}
