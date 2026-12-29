export const APIMART_ORIGIN = "https://api.apimart.ai";
export const APIMART_SITE_ID = "apimart";
export const APIMART_SITE_NAME = "Mart";
// Nano Banana 2.1 was taken off every channel on 2026-12-10 (its request code stays for old records).
export const APIMART_IMAGE_MODELS = ["nano-banana-3", "nano-banana-pro", "gpt-image-2.6", "muse-image-2", "seedream-5.5"];
export const APIMART_TEXT_MODELS = ["gemini-3.8-flash", "gemini-4-hydrogen", "gemini-4-argon", "gpt-6.2-sol", "deepseek-v4.1-flash"];
export const APIMART_VIDEO_MODELS = ["seedance-2.5", "seedance-2-5-flash", "seedance-2.0", "seedance-2.0-fast", "seedance-2.0-mini", "MiniMax-H3-Max", "MiniMax-H3", "MiniMax-H3-Lite", "magi-2", "muse-video-ext", "kling-v4.5-preview", "happywan", "happywan-prime"];
export const APIMART_AUDIO_MODELS = ["seed-audio-1.5"];
export const APIMART_SITE_MODELS = [...APIMART_IMAGE_MODELS, ...APIMART_TEXT_MODELS, ...APIMART_VIDEO_MODELS, ...APIMART_AUDIO_MODELS];
export const APIMART_BACKEND_MODEL = "gemini-3-pro-image-preview";
export const APIMART_NANO21_FIXED_BACKEND_MODEL = "gemini-nano-banana-2.1-ext";
export const APIMART_NANO3_BACKEND_MODEL = "gemini-nano-banana-3";
// Nano Banana 3 has two lines, like GPT Image 2.6: "fixed" (nano-banana-3-ext, a flat price per
// image, everyone) and "official" (gemini-nano-banana-3, Google's line billed by token, admins only).
// Same request fields on both. The choice is kept in the node's apimartNano3Mode.
export const APIMART_NANO3_FIXED_BACKEND_MODEL = "nano-banana-3-ext";
export const APIMART_NANO3_MODES = ["fixed", "official"];
// Muse Image 2.0 (Meta, docs .../images/muse-image-ext/generation, 2026-12-17): 1K / 2K only, eight
// ratios ("auto" = 1:1, or the shape of the reference images), up to 10 reference images that together
// stay under 11 MiB, one WebP per request. The canvas calls it "muse-image-2".
export const APIMART_MUSE_IMAGE_MODEL = "muse-image-2";
export const APIMART_MUSE_IMAGE_BACKEND_MODEL = "muse-image-2-ext";
export const APIMART_MUSE_IMAGE_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"];
export const APIMART_MUSE_REFERENCE_BYTES = 11 * 1024 * 1024;
const MUSE_IMAGE_MAX_REFERENCES = 10;
// Seedream 5.5 (ByteDance, docs .../images/seedream-5-5/generation, 2026-12-29): one image per request,
// up to 10 reference images (each billed, none free), ten ratios. 1K / 2K go as a size tier (with the
// ratio in size and the tier in resolution); 4K has no tier: it is an exact pixel size per ratio
// (docs' table), and "auto" at 4K is 1:1. The canvas calls it "seedream-5.5", Mart "seedream-5-5".
// Background (auto / opaque / transparent) and format (png / jpeg) use the node's apimartBackground /
// apimartOutputFormat, like GPT Image; Mart's defaults (auto, png) go as no field, a transparent picture
// is always png, and a WebP left from GPT is png. Layer splitting (layer_decomposition) is not offered.
export const APIMART_SEEDREAM_MODEL = "seedream-5.5";
export const APIMART_SEEDREAM_BACKEND_MODEL = "seedream-5-5";
export const APIMART_SEEDREAM_RATIOS = ["1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9", "2:1", "1:2"];
const SEEDREAM_4K_SIZES = {
    "1:1": "2880x2880", "16:9": "3840x2160", "9:16": "2160x3840", "4:3": "3264x2448", "3:4": "2448x3264",
    "3:2": "3504x2336", "2:3": "2336x3504", "21:9": "4368x1872", "2:1": "4064x2032", "1:2": "2032x4064",
};
const SEEDREAM_MAX_REFERENCES = 10;
// Nano Banana 3 thinking (thinking_level) is kept in the node's gptImageQuality field.
export const APIMART_NANO3_THINKING = ["minimal", "medium", "high"];
// Layers are asked for in the prompt (Mart has no field for it); the model then returns one image per layer.
// The first image is the background (it stays in the node); when the user's prompt names what to split
// out ("分离图中的锅"), only that is split out and everything else stays in the background (12-10).
// Two real 12-10 tests with "第 1 张是背景…" wordings returned only the background (pot removed), so the
// sentence keeps the original "背景单独一张，…各单独一张" shape that did return several images.
export const APIMART_NANO3_LAYER_PROMPT = "请把画面拆分成独立的图层，分别输出为单独的图片：背景单独一张，每个要拆出的物体各单独一张，物体图层使用透明背景。要拆出哪些物体：上面的要求里指定了哪些，就只拆这些，其余内容都留在背景那张里；没有指定时，拆出每个主要前景物体。";
export const APIMART_NANO21_UPLOAD_MAX_BYTES = 20_000_000;
export const APIMART_NANO21_REFERENCE_TOTAL_MAX_BYTES = 50_000_000;
export const APIMART_GPT_FIXED_BACKEND_MODEL = "gpt-image-2";
export const APIMART_GPT_OFFICIAL_BACKEND_MODEL = "gpt-image-2-official";
export const APIMART_GPT26_DEFAULT_BACKEND_MODEL = "gpt-image-2.6-flare";
export const APIMART_GPT26_SUNBURST_BACKEND_MODEL = "gpt-image-2.6-sunburst";
export const APIMART_GPT26_FIXED_BACKEND_MODEL = "gpt-image-2.6-ext";
export const APIMART_GPT_FIXED_QUALITY = "fixed";
export const APIMART_GPT_DEFAULT_OUTPUT_FORMAT = "png";
export const APIMART_GPT_DEFAULT_BACKGROUND = "auto";
export const APIMART_UPLOAD_MAX_BYTES = 20 * 1024 * 1024;
export const APIMART_UPLOAD_TARGET_BYTES = 18 * 1024 * 1024;
export const APIMART_REFERENCE_MAX_EDGE = 4096;
// A 4K PNG reference is often 15+ MB. Sent as it was, a slow line could not get it up in 3 minutes
// (12-24 "文件上传超时"), so anything bigger than this goes as a redrawn copy when that comes out smaller.
export const APIMART_UPLOAD_SOFT_BYTES = 4 * 1024 * 1024;
const SHRINK_SCALES = [1, 0.9, 0.8, 0.7];
const SHRINK_QUALITIES = [0.92, 0.86, 0.8];

const POLL_INTERVAL_MS = 1500;
// The page waits as long as the server does (account/task-sweeper.js giveUpMs, 30 minutes): a task
// that succeeds late is charged, so giving up earlier showed "failed" for a picture already paid for.
const TASK_TIMEOUT_MS = 30 * 60 * 1000;
// One status check that gets no answer in this long is dropped and asked again. 12-16 a check hung
// with no answer, the page never asked again, and the picture was lost on the next refresh.
const QUERY_TIMEOUT_MS = 20 * 1000;
// Checks that keep failing (no line, no answer, platform busy) are tried again for this long before the
// picture is given up: the task itself goes on upstream and is charged when it succeeds.
const QUERY_GIVE_UP_MS = 2 * 60 * 1000;
const UPLOAD_TIMEOUT_MS = 3 * 60 * 1000;
const NANO_MAX_REFERENCE_IMAGES = 14;
const GPT_MAX_REFERENCE_IMAGES = 15;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const REFERENCE_QUALITIES = [0.92, 0.84, 0.76, 0.68, 0.58, 0.48, 0.38, 0.3];
const REFERENCE_SCALES = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.42, 0.35, 0.3, 0.25];
const NANO_ASPECT_RATIOS = new Set([
    "auto", "1:1", "2:3", "3:2", "3:4", "4:3",
    "4:5", "5:4", "9:16", "16:9", "21:9",
]);
const NANO21_ASPECT_RATIOS = new Set([...NANO_ASPECT_RATIOS, "1:4", "4:1", "1:8", "8:1"]);
const GPT_ASPECT_RATIOS = new Set([
    "auto", "1:1", "2:3", "3:2", "3:4", "4:3",
    "4:5", "5:4", "9:16", "16:9", "2:1", "1:2",
    "3:1", "1:3", "21:9", "9:21",
]);

const GPT_FIXED_PRICE_USD = {
    "1k": 0.0085,
    "2k": 0.014,
    "4k": 0.021,
};

// gpt-image-2.6-ext, per image (same for Flare and Sunburst):
// https://apimart.ai/zh/model/gpt-image-2-6-flare
const GPT26_FIXED_PRICE_USD = {
    "1k": 0.0085,
    "2k": 0.03,
    "4k": 0.04,
};

// Public paid-resolution rates, matching the estimates used for Pro and GPT 2.6:
// https://api.apimart.ai/api/pricing/model?model=gemini-nano-banana-2.1-ext
const NANO21_FIXED_PRICE_USD = {
    "1k": 0.012,
    "2k": 0.014,
    "4k": 0.018,
};

// Nano Banana 3 (docs .../images/gemini-nano-banana-3/generation, 2026-12-09): token-billed, pre-charged
// per resolution; these are the member (黄金价) pre-charge prices per image from
// https://api.apimart.ai/api/pricing/model?model=gemini-nano-banana-3 (resolution_paid_prices).
// Reference images and thinking add a little on top. 1K–4K and 8K (8K only one image at a time).
const NANO3_PRICE_USD = {
    "1k": 0.02688,
    "2k": 0.04032,
    "4k": 0.09072,
    "8k": 0.27216,
};

// nano-banana-3-ext (固定), member (黄金价) price per image, thinking included:
// https://api.apimart.ai/api/pricing/model?model=nano-banana-3-ext (resolution_paid_prices, 2026-12-09).
const NANO3_FIXED_PRICE_USD = {
    "1k": 0.012,
    "2k": 0.014,
    "4k": 0.018,
    "8k": 0.02,
};

// muse-image-2-ext, member (黄金价) price per image:
// https://api.apimart.ai/api/pricing/model?model=muse-image-2-ext (resolution_paid_prices, 2026-12-17;
// 1K was on a 4.8折 sale that day).
const MUSE_IMAGE_PRICE_USD = {
    "1k": 0.0048,
    "2k": 0.0072,
};

// seedream-5-5, member (黄金价) price per image, and per reference image on top (every one is billed):
// https://apimart.ai/zh/model/seedream-5-5 (2026-12-29).
const SEEDREAM_PRICE_USD = {
    "1k": 0.016,
    "2k": 0.028,
    "4k": 0.0632,
};
const SEEDREAM_REFERENCE_PRICE_USD = 0.0064;

function abortError(signal) {
    return signal?.reason instanceof Error
        ? signal.reason
        : new DOMException("Aborted", "AbortError");
}

function throwIfAborted(signal) {
    if (signal?.aborted) throw abortError(signal);
}

function wait(ms, signal) {
    return new Promise((resolve, reject) => {
        throwIfAborted(signal);
        // Background tabs throttle setTimeout; index.html provides a worker timer.
        const timer = (globalThis.__lwSetTimeout || setTimeout)(resolve, ms);
        signal?.addEventListener("abort", () => {
            (globalThis.__lwClearTimeout || clearTimeout)(timer);
            reject(abortError(signal));
        }, { once: true });
    });
}

function apiRoot(baseUrl) {
    const root = String(baseUrl || APIMART_ORIGIN).trim().replace(/\/+$/, "");
    return /\/v1$/i.test(root) ? root : `${root}/v1`;
}

function authHeaders(apiKey, contentType = "application/json") {
    return {
        Accept: "application/json",
        Authorization: `Bearer ${String(apiKey || "").trim()}`,
        ...(contentType ? { "Content-Type": contentType } : {}),
    };
}

function modelName(config) {
    const value = String(config?.model || config?.imageModel || "nano-banana-pro");
    return value.includes("::") ? value.slice(value.indexOf("::") + 2) : value;
}

export function isApiMartSite(config) {
    return config?.provider === APIMART_SITE_ID
        || /(^|\.)apimart\.ai$/i.test(String(config?.baseUrl || "")
            .replace(/^https?:\/\//i, "")
            .split("/")[0]);
}

export function apiMartNano3Thinking(config) {
    const value = String(config?.gptImageQuality || "medium").trim().toLowerCase();
    return APIMART_NANO3_THINKING.includes(value) ? value : "medium";
}

// Non-admins always get the fixed line; admins pick, fixed by default.
export function apiMartNano3Mode(config) {
    if (!officialAllowed(config)) return "fixed";
    return String(config?.apimartNano3Mode || "fixed").trim().toLowerCase() === "official" ? "official" : "fixed";
}

export const apiMartNano3BackendModel = (config) =>
    apiMartNano3Mode(config) === "official" ? APIMART_NANO3_BACKEND_MODEL : APIMART_NANO3_FIXED_BACKEND_MODEL;

export const apiMartNano3Layers = (config) => String(config?.apimartNanoLayers || "off").trim().toLowerCase() === "on";

export function apiMartResolution(config) {
    const value = String(config?.quality || "auto").trim().toLowerCase();
    // 8K is Nano Banana 3 only; a leftover 8K on any other model means its largest size.
    if (value === "8k") return modelName(config) === "nano-banana-3" ? "8K" : modelName(config) === APIMART_MUSE_IMAGE_MODEL ? "2K" : "4K";
    // Muse Image stops at 2K: a leftover 4K means 2K.
    if (["4k", "high"].includes(value)) return modelName(config) === APIMART_MUSE_IMAGE_MODEL ? "2K" : "4K";
    if (["2k", "medium", "hd"].includes(value)) return "2K";
    return "1K";
}

function apiMartResolutionKey(config) {
    return apiMartResolution(config).toLowerCase();
}

// Muse Image: its 11 MiB is for all reference images together, so each image gets a share
// (like Muse Video). Other models: no per-request budget (undefined).
export function apiMartImageReferenceBudget(config, count) {
    if (modelName(config) !== APIMART_MUSE_IMAGE_MODEL || !(count > 0)) return undefined;
    return Math.floor(APIMART_MUSE_REFERENCE_BYTES * 0.97 / count);
}

// Muse Image ratio: one of its eight, any whole-number ratio from 1:4 to 4:1 (2026-12-18, e.g. 4:5),
// or a pixel size whose shape is one of them; "auto" (or nothing) sends no ratio.
export const APIMART_MUSE_IMAGE_MORE_RATIOS = ["4:5", "5:4", "1:2", "2:1", "1:3", "3:1", "1:4", "4:1"];
function museImageRatio(value) {
    if (!value || value === "auto") return null;
    if (APIMART_MUSE_IMAGE_RATIOS.includes(value)) return value;
    const free = /^(\d{1,4}):(\d{1,4})$/.exec(value);
    if (free) {
        const shape = Number(free[1]) / Number(free[2]);
        if (shape >= 0.25 && shape <= 4) return `${Number(free[1])}:${Number(free[2])}`;
        throw new Error(`Muse Image 2 的比例要在 1:4 到 4:1 之间（现在是 ${value}）`);
    }
    const dimensions = /^(\d+)x(\d+)$/.exec(value);
    if (dimensions) {
        let divisor = Number(dimensions[1]), remainder = Number(dimensions[2]);
        const width = divisor, height = remainder;
        while (remainder) [divisor, remainder] = [remainder, divisor % remainder];
        const ratio = divisor ? `${width / divisor}:${height / divisor}` : "";
        if (APIMART_MUSE_IMAGE_RATIOS.includes(ratio)) return ratio;
    }
    throw new Error(`Muse Image 2.0 不支持尺寸比例 ${value}`);
}

// Muse Image 2 exact pixels (2026-12-18), e.g. "1536x1536": shape 1:4–4:1, at least 262,144 pixels;
// each side is rounded up to a multiple of 16 and the result must stay within 4,608,000 pixels.
// Up to 1,250,000 aligned pixels is the 1K price, above it 2K. Answers { size, tier } or null.
export const APIMART_MUSE_PIXELS = { min: 262144, max: 4608000, tier1k: 1250000 };
export function apiMartMusePixels(config) {
    const raw = String(config?.museImagePixels || "").trim().toLowerCase().replace(/[×*\s]/g, "x").replace(/x+/g, "x");
    if (!raw) return null;
    const m = /^(\d{2,5})x(\d{2,5})$/.exec(raw);
    if (!m) throw new Error("自定义像素要写成 宽x高，比如 1536x1536");
    const width = Number(m[1]), height = Number(m[2]);
    const shape = width / height;
    if (shape < 0.25 || shape > 4) throw new Error("自定义像素的宽高比要在 1:4 到 4:1 之间");
    if (width * height < APIMART_MUSE_PIXELS.min) throw new Error("自定义像素太小了：宽×高至少要 262,144（约 512×512）");
    const aligned = Math.ceil(width / 16) * 16 * Math.ceil(height / 16) * 16;
    if (aligned > APIMART_MUSE_PIXELS.max) throw new Error("自定义像素太大了：宽×高最多约 460 万（比如 2144×2144）");
    return { size: `${width}x${height}`, tier: aligned > APIMART_MUSE_PIXELS.tier1k ? "2k" : "1k" };
}

export function validateApiMartNano21ReferenceBytes(config, byteSizes) {
    if (modelName(config) !== "nano-banana-2.1") return;
    if (!Array.isArray(byteSizes) || byteSizes.some((size) => !Number.isFinite(size) || size < 0)) {
        throw new Error("APIMart Nano Banana 2.1 参考图大小无效");
    }
    if (byteSizes.reduce((total, size) => total + size, 0) > APIMART_NANO21_REFERENCE_TOTAL_MAX_BYTES) {
        throw new Error("APIMart Nano Banana 2.1 固定渠道参考图总大小不能超过 50 MB");
    }
}

function nano21Size(value) {
    if (NANO21_ASPECT_RATIOS.has(value)) return value;
    const dimensions = /^(\d+)x(\d+)$/.exec(value);
    if (dimensions) {
        const width = Number(dimensions[1]), height = Number(dimensions[2]);
        if (Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0) {
            let divisor = width, remainder = height;
            while (remainder) [divisor, remainder] = [remainder, divisor % remainder];
            const ratio = `${width / divisor}:${height / divisor}`;
            if (NANO21_ASPECT_RATIOS.has(ratio)) return ratio;
        }
    }
    throw new Error(`APIMart Nano Banana 2.1 不支持尺寸比例 ${value}`);
}

function validNano21Reference(value) {
    if (typeof value !== "string") return false;
    if (/^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/\s]+={0,2}$/i.test(value)) return true;
    try {
        return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
        return false;
    }
}

// GPT Image 2.6 "official" mode is admin-only; account-ui sets the flag for admins.
function officialAllowed(config) {
    return config?.allowOfficial ?? globalThis.__lwGptOfficial === true;
}

export function apiMartGptImageQuality(config) {
    const value = String(config?.gptImageQuality || APIMART_GPT_FIXED_QUALITY).trim().toLowerCase();
    const is26 = modelName(config) === "gpt-image-2.6";
    if (is26 && !officialAllowed(config)) return APIMART_GPT_FIXED_QUALITY;
    const allowed = is26 ? ["fixed", "auto", "low", "medium", "high", "xhigh", "max"] : ["auto", "low", "medium", "high"];
    return allowed.includes(value) ? value : (is26 ? "auto" : APIMART_GPT_FIXED_QUALITY);
}

export function apiMartGpt26BackendModel(config) {
    return String(config?.apimartGpt25Variant || "flare").trim().toLowerCase() === "sunburst"
        ? APIMART_GPT26_SUNBURST_BACKEND_MODEL
        : APIMART_GPT26_DEFAULT_BACKEND_MODEL;
}

// gpt-image-2.6-ext (fixed) takes a quality too; it does not change the per-image price.
// "auto" is Mart's default, so it is sent as no field.
export const APIMART_GPT26_FIXED_QUALITIES = ["auto", "low", "medium", "high", "xhigh", "max"];

export function apiMartFixedQuality(config) {
    const value = String(config?.apimartFixedQuality || "auto").trim().toLowerCase();
    return APIMART_GPT26_FIXED_QUALITIES.includes(value) ? value : "auto";
}

export function apiMartGptBackground(config) {
    const value = String(config?.apimartBackground || APIMART_GPT_DEFAULT_BACKGROUND).trim().toLowerCase();
    return ["auto", "opaque", "transparent"].includes(value)
        ? value
        : APIMART_GPT_DEFAULT_BACKGROUND;
}

export function apiMartGptOutputFormat(config) {
    const value = String(config?.apimartOutputFormat || APIMART_GPT_DEFAULT_OUTPUT_FORMAT).trim().toLowerCase();
    const normalized = ["png", "jpeg", "webp"].includes(value)
        ? value
        : APIMART_GPT_DEFAULT_OUTPUT_FORMAT;
    return apiMartGptBackground(config) === "transparent" && normalized === "jpeg"
        ? APIMART_GPT_DEFAULT_OUTPUT_FORMAT
        : normalized;
}

export function apiMartImagePrice(config) {
    const model = modelName(config);
    if (model === "nano-banana-2.1") return NANO21_FIXED_PRICE_USD[apiMartResolutionKey(config)];
    if (model === "nano-banana-3") return (apiMartNano3Mode(config) === "official" ? NANO3_PRICE_USD : NANO3_FIXED_PRICE_USD)[apiMartResolutionKey(config)];
    if (model === APIMART_MUSE_IMAGE_MODEL) {
        let pixels = null;
        try { pixels = apiMartMusePixels(config); } catch { pixels = null; }
        return MUSE_IMAGE_PRICE_USD[pixels ? pixels.tier : apiMartResolutionKey(config)];
    }
    if (model === APIMART_SEEDREAM_MODEL) return SEEDREAM_PRICE_USD[apiMartResolutionKey(config)];
    if (model === "gpt-image-2.6") {
        return apiMartGptImageQuality(config) === APIMART_GPT_FIXED_QUALITY
            ? GPT26_FIXED_PRICE_USD[apiMartResolutionKey(config)]
            : null;
    }
    if (model !== "gpt-image-2") {
        return apiMartResolution(config) === "4K" ? 0.03 : 0.02;
    }
    const resolution = apiMartResolutionKey(config);
    const quality = apiMartGptImageQuality(config);
    if (quality === APIMART_GPT_FIXED_QUALITY) return GPT_FIXED_PRICE_USD[resolution];
    // Official-channel charges depend on actual token usage, especially for image inputs.
    // Do not display a misleading pre-generation estimate in the canvas.
    return null;
}

// Image models that bill each reference image on top of the picture (Seedream 5.5, every one): USD per
// image, or 0. The relay charges them as spec "image" (describe.js extraImages).
export function apiMartSeedreamOutputFormat(config) {
    return apiMartGptOutputFormat(config) === "jpeg" ? "jpeg" : "png";
}

export function apiMartImageReferenceFee(model) {
    return modelName({ model }) === APIMART_SEEDREAM_MODEL ? SEEDREAM_REFERENCE_PRICE_USD : 0;
}

function seedreamRatio(value) {
    if (!value || value === "auto") return null;
    const ratio = value.replace(/^(\d+)x(\d+)$/, "$1:$2");
    if (APIMART_SEEDREAM_RATIOS.includes(ratio)) return ratio;
    throw new Error(`Seedream 5.5 不支持尺寸比例 ${value}`);
}

// extra (Muse Image 2, 2026-12-18): videos (links), recordings and PDFs (links or data URLs) as material.
export function apiMartImageRequestSpec(config, prompt, imageUrls = [], extra = {}) {
    const model = modelName(config);
    if (!["nano-banana-pro", "nano-banana-2.1", "nano-banana-3", "gpt-image-2", "gpt-image-2.6", APIMART_MUSE_IMAGE_MODEL, APIMART_SEEDREAM_MODEL].includes(model)) {
        throw new Error("APIMart 当前只支持 Nano Banana 3、Nano Banana Pro、Nano Banana 2.1、GPT Image 2、GPT Image 2.6、Muse Image 2.0 和 Seedream 5.5");
    }
    if (model === APIMART_SEEDREAM_MODEL) {
        if (!Array.isArray(imageUrls) || imageUrls.some((url) => !validNano21Reference(url))) {
            throw new Error("Seedream 5.5 参考图必须是 HTTP(S) URL 或完整图片 Data URL");
        }
        if (imageUrls.length > SEEDREAM_MAX_REFERENCES) throw new Error(`Seedream 5.5 最多可选择 ${SEEDREAM_MAX_REFERENCES} 张参考图`);
        const text = String(prompt || "").trim();
        if (!text) throw new Error("请输入提示词");
        const ratio = seedreamRatio(String(config?.size || "auto").trim().toLowerCase());
        const tier = apiMartResolution(config);
        const size = tier === "4K" ? { size: SEEDREAM_4K_SIZES[ratio || "1:1"] }
            : ratio ? { size: ratio, resolution: tier } : { size: tier };
        const background = apiMartGptBackground(config), format = apiMartSeedreamOutputFormat(config);
        return {
            endpoint: "/images/generations",
            body: {
                model: APIMART_SEEDREAM_BACKEND_MODEL,
                prompt: text,
                ...size,
                n: 1,
                ...(background !== "auto" ? { background } : {}),
                ...(format !== "png" ? { output_format: format } : {}),
                ...(imageUrls.length ? { image_urls: imageUrls } : {}),
            },
        };
    }
    if (model === APIMART_MUSE_IMAGE_MODEL) {
        // No quality, seed, negative prompt or output format: only prompt, ratio, size and images.
        if (!Array.isArray(imageUrls) || imageUrls.some((url) => !validNano21Reference(url))) {
            throw new Error("Muse Image 2.0 参考图必须是 HTTP(S) URL 或完整图片 Data URL");
        }
        const videos = (extra.videos || []).filter(Boolean), audios = (extra.audios || []).filter(Boolean), documents = (extra.documents || []).filter(Boolean);
        const count = imageUrls.length + videos.length + audios.length + documents.length;
        if (count > MUSE_IMAGE_MAX_REFERENCES) throw new Error(`Muse Image 2 一次最多 ${MUSE_IMAGE_MAX_REFERENCES} 个素材（图片、视频、录音、PDF 加起来），现在连了 ${count} 个`);
        const text = String(prompt || "").trim();
        if (!text) throw new Error("请输入提示词");
        // Exact pixels go alone in resolution (no ratio); otherwise the ratio and 1K / 2K.
        const pixels = apiMartMusePixels(config);
        const ratio = pixels ? null : museImageRatio(String(config?.size || "auto").trim().toLowerCase());
        return {
            endpoint: "/images/generations",
            body: {
                model: APIMART_MUSE_IMAGE_BACKEND_MODEL,
                prompt: text,
                ...(ratio ? { aspect_ratio: ratio } : {}),
                resolution: pixels ? pixels.size : apiMartResolution(config),
                n: 1,
                ...(imageUrls.length ? { image_urls: imageUrls } : {}),
                ...(videos.length ? { video_urls: videos } : {}),
                ...(audios.length ? { audio_urls: audios } : {}),
                ...(documents.length ? { document_urls: documents } : {}),
            },
        };
    }
    if (model === "nano-banana-3") {
        // Same request shape as 2.1 (14 ratios, image_urls, one image), plus thinking, background and
        // layers. Mart's defaults (medium thinking, auto background) are sent as no field.
        if (!Array.isArray(imageUrls) || imageUrls.some((url) => !validNano21Reference(url))) {
            throw new Error("Nano Banana 3 参考图必须是 HTTP(S) URL 或完整图片 Data URL");
        }
        if (imageUrls.length > NANO_MAX_REFERENCE_IMAGES) throw new Error("Nano Banana 3 最多可选择 14 张参考图");
        const text = String(prompt || "").trim();
        if (!text) throw new Error("请输入提示词");
        let size;
        try { size = nano21Size(String(config?.size || "auto").trim().toLowerCase()); } catch { throw new Error(`Nano Banana 3 不支持尺寸比例 ${config?.size}`); }
        const thinking = apiMartNano3Thinking(config);
        const layers = apiMartNano3Layers(config);
        // Layers only come back as several pictures with a transparent background (12-10 real tests:
        // "自动" returned one picture with the object removed), so layers always ask for transparent.
        const background = layers ? "transparent" : apiMartGptBackground(config);
        return {
            endpoint: "/images/generations",
            body: {
                model: apiMartNano3BackendModel(config),
                prompt: layers ? `${text}\n\n${APIMART_NANO3_LAYER_PROMPT}` : text,
                size,
                resolution: apiMartResolution(config),
                n: 1,
                ...(thinking !== "medium" ? { thinking_level: thinking } : {}),
                ...(background !== "auto" ? { background } : {}),
                ...(imageUrls.length ? { image_urls: imageUrls } : {}),
            },
        };
    }
    if (model === "nano-banana-2.1") {
        if (!Array.isArray(imageUrls) || imageUrls.some((url) => !validNano21Reference(url))) {
            throw new Error("APIMart Nano Banana 2.1 参考图必须是 HTTP(S) URL 或完整图片 Data URL");
        }
        if (imageUrls.length > NANO_MAX_REFERENCE_IMAGES) throw new Error("本应用 Nano Banana 2.1 最多可选择 14 张参考图");
        const quality = String(config?.quality || "auto").trim().toLowerCase();
        if (!["auto", "1k", "2k", "4k", "high", "medium", "hd"].includes(quality)) {
            throw new Error(`APIMart Nano Banana 2.1 不支持分辨率 ${quality}`);
        }
        const text = String(prompt || "").trim();
        if (!text) throw new Error("请输入提示词");
        return {
            endpoint: "/images/generations",
            body: {
                model: APIMART_NANO21_FIXED_BACKEND_MODEL,
                prompt: text,
                size: nano21Size(String(config?.size || "auto").trim().toLowerCase()),
                resolution: apiMartResolution(config),
                n: 1,
                ...(imageUrls.length ? { image_urls: imageUrls } : {}),
            },
        };
    }
    const maxReferences = model === "gpt-image-2" || model === "gpt-image-2.6" ? 16 : NANO_MAX_REFERENCE_IMAGES;
    if (imageUrls.length > maxReferences) throw new Error(`APIMart ${model === "gpt-image-2" ? "GPT Image 2" : model === "gpt-image-2.6" ? "GPT Image 2.6" : "Nano Banana Pro"} 最多支持 ${maxReferences} 张参考图`);
    const size = String(config?.size || "auto").trim().toLowerCase();
    const supportedRatios = model === "gpt-image-2" || model === "gpt-image-2.6" ? GPT_ASPECT_RATIOS : NANO_ASPECT_RATIOS;
    if (!supportedRatios.has(size) && !/^\d+x\d+$/.test(size)) throw new Error(`APIMart 不支持尺寸比例 ${size}`);

    if (model === "gpt-image-2" || model === "gpt-image-2.6") {
        const quality = apiMartGptImageQuality(config);
        const is26 = model === "gpt-image-2.6";
        const isFixed26 = is26 && quality === APIMART_GPT_FIXED_QUALITY;
        return {
            endpoint: "/images/generations",
            body: {
                model: is26
                    ? (isFixed26 ? APIMART_GPT26_FIXED_BACKEND_MODEL : apiMartGpt26BackendModel(config))
                    : quality === APIMART_GPT_FIXED_QUALITY
                        ? APIMART_GPT_FIXED_BACKEND_MODEL
                        : APIMART_GPT_OFFICIAL_BACKEND_MODEL,
                prompt: String(prompt || "").trim(),
                size,
                resolution: apiMartResolutionKey(config),
                n: 1,
                ...(isFixed26 ? {
                    version: String(config?.apimartGpt25Variant || "flare").trim().toLowerCase() === "sunburst" ? "sunburst" : "flare",
                    ...(apiMartFixedQuality(config) !== "auto" ? { quality: apiMartFixedQuality(config) } : {}),
                } : is26 || quality !== APIMART_GPT_FIXED_QUALITY ? {
                    quality,
                    output_format: apiMartGptOutputFormat(config),
                    background: apiMartGptBackground(config),
                } : {}),
                ...(imageUrls.length ? { image_urls: imageUrls } : {}),
            },
        };
    }

    return {
        endpoint: "/images/generations",
        body: {
            model: APIMART_BACKEND_MODEL,
            prompt: String(prompt || "").trim(),
            size,
            resolution: apiMartResolution(config),
            n: 1,
            response_format: "url",
            ...(imageUrls.length ? { image_urls: imageUrls } : {}),
        },
    };
}

// Video on Mart: Seedance, MiniMax H3, MAGI-2, Muse Video and HappyWan. Docs:
//   https://docs.apimart.ai/cn/api-reference/videos/seedance-2-0/generation.md (2.0 / fast / mini),
//   .../seedance-2-5/generation.md, .../seedance-2-5-flash/generation.md,
//   .../minimax-h3/generation.md, .../minimax-h3/max.md, .../minimax-h3/lite.md
// Billed per second of output; USD per second by resolution from each model page
// (https://apimart.ai/zh/model/doubao-seedance-2-0, .../minimax-h3 etc., first column = 黄金价, the
// owner's tier, 2026-12-01). MiniMax also bills input images beyond a free count (first/last
// frames included). Seedance 2.5's "auto" length (-1, pre-charged at 30 s) is not offered here.
const VIDEO_MODELS = {
    "seedance-2.5": { label: "Seedance 2.5", minSeconds: 4, maxSeconds: 30, maxImages: 30, price: { "480p": 0.0961, "720p": 0.216, "1080p": 0.5346, "4k": 0.8609 } },
    "seedance-2-5-flash": { label: "Seedance 2.5 Flash", minSeconds: 4, maxSeconds: 30, maxImages: 10, price: { "480p": 0.0631, "720p": 0.1419 } },
    "seedance-2.0": { label: "Seedance 2.0", minSeconds: 4, maxSeconds: 15, maxImages: 9, price: { "480p": 0.066, "720p": 0.142, "1080p": 0.3544, "4k": 0.722 } },
    "seedance-2.0-fast": { label: "Seedance 2.0 Fast", minSeconds: 4, maxSeconds: 15, maxImages: 9, price: { "480p": 0.0398, "720p": 0.0856 } },
    "seedance-2.0-mini": { label: "Seedance 2.0 Mini", minSeconds: 4, maxSeconds: 15, maxImages: 9, price: { "480p": 0.0182, "720p": 0.039 } },
    // Always with sound, prompt always required.
    "MiniMax-H3": { label: "MiniMax H3", minimax: true, minSeconds: 4, maxSeconds: 15, maxImages: 9, freeImages: 5, imagePrice: 0.0229, price: { "768p": 0.0571, "2k": 0.0914 } },
    "MiniMax-H3-Max": { label: "MiniMax H3 Max", minimax: true, minSeconds: 5, maxSeconds: 15, maxImages: 9, freeImages: 2, imagePrice: 0.0571, price: { "480p": 0.0377, "768p": 0.0571, "1080p": 0.128 } },
    // Lite (2026-12-02): same fields and rules as H3, only 480P / 768P, no member discount yet.
    "MiniMax-H3-Lite": { label: "MiniMax H3 Lite", minimax: true, minSeconds: 4, maxSeconds: 15, maxImages: 9, freeImages: 5, imagePrice: 0.02, price: { "480p": 0.025, "768p": 0.04 } },
    // MAGI 2 (shown with a space, not "MAGI-2", since 12-17 at the owner's word) (Sand AI, docs .../videos/magi-2/generation.md): always 1080p, 4–30 s, sound can be
    // switched off, prompt required, up to 10 reference images (sent with omni_reference_task_type).
    // Unlike the others, its first/last frame videos may also take a ratio (no 21:9), and it has a
    // seed and a prompt-enhance switch (explicit on/off routes to the official SandBase channel).
    "magi-2": { label: "MAGI 2", magi: true, frameRatio: true, seed: true, enhance: true, minSeconds: 4, maxSeconds: 30, maxImages: 10, price: { "1080p": 0.08 } },
    // Muse Video 2 (shown as "2", not "2.0", since 12-17 at the owner's word) (Meta, docs .../videos/muse-video-ext/generation, 2026-12-17): the old id
    // muse-video-ext now runs 2.0 with the same fields. Always 720p with sound, 4–30 s, prompt
    // required, up to 10 images that together stay under 11 MiB, used three ways: one first frame
    // (generation_type "frame"); image 1 as first frame and the rest as references (no
    // generation_type, "firstref", added 12-17 at the user's request); or references only
    // ("reference"). Eight ratios; with images and no ratio it follows the images. Price from https://api.apimart.ai/api/pricing/model?model=muse-video-2-ext
    // (resolution_paid_prices, member price; 12-03 it was $0.002352 for the first version).
    // 2026-12-18 (Mart's update): sound can be switched off (generate_audio), first + last frame
    // (generation_type first_last), editing and continuing a video (edit / extend, from a connected
    // video or an earlier Muse task), and videos, recordings and PDFs as material. At most 10
    // attachments together under 100 MiB, anything but an image at most 40 MiB. Material is free.
    "muse-video-ext": { label: "Muse Video 2", muse: true, minSeconds: 4, maxSeconds: 30, maxImages: 10, maxAttachments: 10, referenceBytes: APIMART_MUSE_REFERENCE_BYTES, refModes: ["first", "firstlast", "frames", "firstref", "i2v", "reference", "v2v", "edit", "extend"], videoRefs: true, audioRefs: true, documents: true, ratios: ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9"], price: { "720p": 0.012 } },
    // Kling 4.5 Preview (Kuaishou, docs .../videos/kling-v4.5-preview/generation, 2026-12-17): 480p / 1080p,
    // 3–45 s, always with sound (audio:false is refused), prompt required. Text to video takes six ratios;
    // with images (1 = first frame, 2 = first + last) the shape follows the first frame and a ratio is
    // refused. No reference mode. Price: https://api.apimart.ai/api/pricing/model?model=kling-v4.5-preview
    // (resolution_paid_prices, member price).
    "kling-v4.5-preview": { label: "Kling 4.5 Preview", kling: true, minSeconds: 3, maxSeconds: 45, maxImages: 2, refModes: ["first", "firstlast"], ratios: ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], price: { "480p": 0.0529416, "1080p": 0.1985296 } },
    // HappyWan (Alibaba, docs .../videos/happywan/generation, 2026-12-09): 480P / 720P / 1080P,
    // 2–45 s, sound can be switched off (field "audio"), prompt optional when images are connected.
    // First frame / first+last frame go in image_with_roles; references need generation_type and
    // omni_reference_task_type "reference". Prime is the same model without the queue, dearer.
    // Price from https://api.apimart.ai/api/pricing/model?model=happywan (resolution_paid_prices).
    // 2026-12-18 (Mart's update): Prime adds 4K (UHD 3840×2160 / DCI 4096×2160 or the usual ratios)
    // and 4K HDR; both models take a last frame alone, reference videos and recordings (each 2–45 s,
    // together at most 45 s), and edit or extend a connected video. Connected videos are billed by
    // their own length too (inputPrice); the relay settles such tasks against Mart's real cost.
    "happywan": { label: "HappyWan", wan: true, minSeconds: 2, maxSeconds: 45, maxImages: 50, refModes: ["first", "last", "firstlast", "reference", "edit", "extend"], videoRefs: true, audioRefs: true, price: { "480p": 0.0428568, "720p": 0.0857144, "1080p": 0.1714288 }, inputPrice: { "480p": 0.0428568, "720p": 0.0857144, "1080p": 0.1714288 } },
    "happywan-prime": { label: "HappyWan Prime", wan: true, minSeconds: 2, maxSeconds: 45, maxImages: 50, refModes: ["first", "last", "firstlast", "reference", "edit", "extend"], videoRefs: true, audioRefs: true, hdr: true, price: { "480p": 0.0642856, "720p": 0.1285712, "1080p": 0.2571432, "4k": 0.4852944 }, hdrPrice: { "4k": 0.5588232 }, inputPrice: { "480p": 0.0385712, "720p": 0.0771432, "1080p": 0.1542856, "4k": 0.2911768 } },
};
// Rough size order, to fall back to the nearest resolution a model has.
const RESOLUTION_RANK = { "480p": 1, "512p": 1, "720p": 2, "768p": 2, "1080p": 3, "2k": 4, "4k": 5 };
const VIDEO_RATIOS = new Set(["16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "adaptive"]);
export const APIMART_VIDEO_REF_MODES = ["first", "firstlast", "reference"];
// Modes that work on a connected video rather than images: edit it, or continue it.
export const APIMART_VIDEO_SOURCE_MODES = ["edit", "extend", "v2v"];
// HappyWan Prime 4K shapes besides the usual ratios.
export const APIMART_VIDEO_4K_SHAPES = ["uhd", "dci"];
// Muse: a PDF goes inline (data:application/pdf), so keep each one modest.
export const APIMART_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

function videoModelName(config) {
    return modelName({ model: config?.model || config?.videoModel });
}

function videoEntry(model) {
    return VIDEO_MODELS[String(model || "").split("::").at(-1)] || VIDEO_MODELS["seedance-2.0-mini"];
}

export function isApiMartVideoModel(model) {
    const name = String(model || "");
    return APIMART_VIDEO_MODELS.includes(name.includes("::") ? name.slice(name.indexOf("::") + 2) : name);
}

// What each model allows, for the canvas settings.
export function apiMartVideoOptions(model) {
    const e = videoEntry(model);
    return {
        label: e.label,
        resolutions: Object.keys(e.price),
        minSeconds: e.minSeconds,
        maxSeconds: e.maxSeconds,
        maxImages: e.maxImages,
        soundToggle: !e.minimax && !e.kling,
        promptRequired: !!(e.minimax || e.magi || e.muse || e.kling),
        frameRatio: !!e.frameRatio,
        seed: !!e.seed,
        enhance: !!e.enhance,
        freeImages: e.freeImages ?? Infinity,
        refModes: e.refModes || APIMART_VIDEO_REF_MODES,
        ratios: e.ratios || null,
        referenceBytes: e.referenceBytes || null,
        videoRefs: !!e.videoRefs,
        audioRefs: !!e.audioRefs,
        documents: !!e.documents,
        hdr: !!e.hdr,
        maxAttachments: e.maxAttachments || null,
        sourceModes: (e.refModes || []).filter((m) => APIMART_VIDEO_SOURCE_MODES.includes(m)),
        // HappyWan (12-18): 自动 length and a watermark switch.
        autoSeconds: !!e.wan,
        watermark: !!e.wan,
    };
}

// HappyWan Prime 4K: sdr (default) or hdr.
export function apiMartVideoDynamicRange(config) {
    return apiMartVideoOptions(videoModelName(config)).hdr && apiMartVideoResolution(config) === "4k" && String(config?.videoDynamicRange || "") === "hdr" ? "hdr" : "sdr";
}

export function apiMartVideoModelLabel(model) {
    const name = String(model || "").split("::").at(-1);
    return VIDEO_MODELS[name]?.label || name;
}

// How a resolution is written for people (and for MiniMax requests): 768P, 2K, 4K, 720p.
export function apiMartVideoResolutionLabel(model, resolution) {
    if (videoEntry(model).minimax) return String(resolution).toUpperCase();
    return resolution === "4k" ? "4K" : resolution;
}

// The canvas stores resolution as "480p", "720", "768P", "1080p", "2K", "4k" or "low"/"high".
// Anything the model cannot make falls back to the nearest one it has, never higher.
export function apiMartVideoResolution(config) {
    const allowed = apiMartVideoOptions(videoModelName(config)).resolutions;
    const raw = String(config?.vquality || "").trim().toLowerCase();
    const value = raw === "low" ? "480p" : raw === "high" ? "1080p" : raw === "2160p" ? "4k" : raw === "1440p" ? "2k" : /^\d+$/.test(raw) ? `${raw}p` : raw;
    if (allowed.includes(value)) return value;
    const rank = RESOLUTION_RANK[value];
    if (!rank) return allowed.find((r) => RESOLUTION_RANK[r] === 2) || allowed[0];
    const same = allowed.find((r) => RESOLUTION_RANK[r] === rank);
    if (same) return same;
    const lower = allowed.filter((r) => RESOLUTION_RANK[r] < rank);
    return lower.length ? lower[lower.length - 1] : allowed[0];
}

// HappyWan's 自动 length (2026-12-18): "-1" lets the model decide; billed up front at 45 s, settled at the end.
export function apiMartVideoAutoSeconds(config) {
    return !!videoEntry(videoModelName(config)).wan && String(config?.videoSeconds ?? "").trim() === "-1";
}

export function apiMartVideoSeconds(config) {
    const { minSeconds, maxSeconds } = apiMartVideoOptions(videoModelName(config));
    const value = Math.floor(Number(config?.videoSeconds));
    // Missing or too short (e.g. a leftover "-1" auto length): the default 5 s, or the model's minimum.
    return Number.isFinite(value) && value >= minSeconds ? Math.min(maxSeconds, value) : Math.max(5, minSeconds);
}

// How connected images are used: first frame, first + last frame, first frame plus references
// (Muse only), or all-round reference.
export function apiMartVideoRefMode(config) {
    const value = String(config?.videoRefMode || "").trim();
    const modes = apiMartVideoOptions(videoModelName(config)).refModes;
    return modes.includes(value) ? value : modes.includes("first") ? "first" : modes[0];
}

// First and first/last frame videos follow the frame's shape; any other ratio is refused or ignored.
// MAGI-2 is the exception: there the ratio stays a choice ("auto" = follow the frame).
export function apiMartVideoRatioLocked(config) {
    return apiMartVideoRefMode(config) !== "reference" && !apiMartVideoOptions(videoModelName(config)).frameRatio;
}

// MAGI-2 seed: an integer 0–2147483647, or nothing (random).
export function apiMartVideoSeed(config) {
    const raw = String(config?.videoSeed ?? "").trim();
    if (!/^\d+$/.test(raw)) return null;
    const value = Number(raw);
    return value <= 2147483647 ? value : null;
}

// USD per second of output (4K HDR has its own price).
export function apiMartVideoPrice(config) {
    const e = videoEntry(videoModelName(config));
    const resolution = apiMartVideoResolution(config);
    return apiMartVideoDynamicRange(config) === "hdr" ? e.hdrPrice[resolution] : e.price[resolution];
}

// USD per second of a connected video HappyWan reads (0 where material is free).
export function apiMartVideoInputPrice(config) {
    return videoEntry(videoModelName(config)).inputPrice?.[apiMartVideoResolution(config)] || 0;
}

// MiniMax: images beyond the free count cost extra (USD each). Seedance: none.
export function apiMartVideoImageFee(model) {
    const e = videoEntry(model);
    return e.minimax ? { free: e.freeImages, price: e.imagePrice } : null;
}

export function apiMartVideoExtraImages(model, imageCount) {
    const fee = apiMartVideoImageFee(model);
    return fee ? Math.max(0, Math.floor(Number(imageCount) || 0) - fee.free) : 0;
}

// extra (2026-12-18): material besides images, as links or data URLs — videos (with their seconds,
// for the checks and the relay's charge), recordings, PDFs (Muse) — and, for Muse, the id of an
// earlier Muse task to edit or continue instead of a connected video.
export function apiMartVideoRequestSpec(config, prompt, imageUrls = [], extra = {}) {
    const model = videoModelName(config);
    if (!isApiMartVideoModel(model)) throw new Error(`APIMart 不支持视频模型 ${model}`);
    const { maxImages, promptRequired, soundToggle } = apiMartVideoOptions(model);
    const label = apiMartVideoModelLabel(model);
    const entry = videoEntry(model);
    const minimax = !!entry.minimax, magi = !!entry.magi, frameFields = minimax || magi;
    const text = String(prompt || "").trim();
    const images = Array.isArray(imageUrls) ? imageUrls.filter(Boolean) : [];
    const videos = (extra.videos || []).filter(Boolean);
    const videoSeconds = (extra.videoSeconds || []).map((v) => Number(v) || 0);
    const audios = (extra.audios || []).filter(Boolean);
    const documents = (extra.documents || []).filter(Boolean);
    const sourceTaskId = String(extra.sourceTaskId || "").trim();
    if (videos.length && !entry.videoRefs) throw new Error(`${label} 不能连参考视频，请换 HappyWan 或 Muse Video 2，或断开视频`);
    if (audios.length && !entry.audioRefs) throw new Error(`${label} 不能连参考录音，请换 HappyWan 或 Muse Video 2，或断开录音`);
    if (documents.length && !entry.documents) throw new Error(`${label} 不能用 PDF，请换 Muse Video 2`);
    const mode = apiMartVideoRefMode(config);
    const source = APIMART_VIDEO_SOURCE_MODES.includes(mode);
    const material = images.length + videos.length + audios.length + documents.length;
    if (promptRequired && !text) throw new Error(`${label} 必须填写提示词`);
    if (!text && !material) throw new Error("请输入视频提示词，或连接参考图片");
    const sound = String(config?.videoGenerateAudio ?? "true") !== "false";
    // What the relay charges up front for the length of connected videos (it drops this field).
    const inputSeconds = Math.ceil(videoSeconds.reduce((a, b) => a + b, 0));
    if (entry.muse) {
        // 720p only (not sent as a choice); sound unless switched off.
        const body = { model, prompt: text, resolution: "720p" };
        if (!sound) body.generate_audio = false;
        const ratio = String(config?.size || "").trim().toLowerCase();
        const count = material + (sourceTaskId && !videos.length ? 1 : 0);
        if (count > entry.maxAttachments) throw new Error(`${label} 一次最多 ${entry.maxAttachments} 个素材（图片、视频、录音、PDF 加起来），现在连了 ${count} 个`);
        const withMaterial = (b) => Object.assign(b, audios.length ? { audio_urls: audios } : {}, documents.length ? { document_urls: documents } : {});
        if (source) {
            // Edit or continue one video: a connected one, or an earlier Muse result by its task id.
            const name = { edit: "改视频", extend: "续拍", v2v: "视频转视频" }[mode];
            if (videos.length > 1) throw new Error(`${name}一次只能处理 1 段视频，请只连一段`);
            if (!videos.length && !sourceTaskId) throw new Error(mode === "edit" ? "改视频要先连 1 段要改的视频" : mode === "v2v" ? "视频转视频要先连 1 段原视频" : "续拍要先连 1 段视频，接着它往下拍");
            Object.assign(body, { generation_type: mode === "v2v" ? "video_to_video" : mode }, sourceTaskId && !videos.length ? { extend_from_task_id: sourceTaskId } : { video_urls: videos });
            // Continuing: duration is the new part; 视频转视频: the length of the new video. Editing keeps the video's own length.
            if (mode !== "edit") body.duration = apiMartVideoSeconds(config);
            if (images.length) body.image_urls = images;
            if (inputSeconds) body.lw_input_seconds = inputSeconds;
            return { endpoint: "/videos/generations", body: withMaterial(body) };
        }
        body.duration = apiMartVideoSeconds(config);
        // Frames need images; with only recordings / PDFs / videos the material is a reference.
        const effective = !images.length && material ? "reference" : mode;
        if (videos.length && effective !== "reference") throw new Error("连了视频时，请把方式换成「全能参考」（当参考），或「视频转视频」「改视频」「续拍」");
        if (!material) {
            body.aspect_ratio = entry.ratios.includes(ratio) ? ratio : "16:9";
        } else if (effective === "first") {
            // The one image is the opening frame, and the video keeps its shape.
            if (images.length > 1) throw new Error("首帧模式只能连 1 张图；要用多张图请切换到「首尾帧」「首帧＋参考」或「全能参考」");
            Object.assign(body, { image_urls: images, generation_type: "frame" });
        } else if (effective === "firstlast") {
            // Images 1 and 2 open and close the video; any more are references.
            if (images.length < 2) throw new Error("首尾帧模式要连至少 2 张图：第 1 张是开头，第 2 张是结尾");
            const ordered = String(config?.videoRefSwap) === "true" ? [images[1], images[0], ...images.slice(2)] : images;
            Object.assign(body, { image_urls: ordered, generation_type: "first_last" });
            if (entry.ratios.includes(ratio)) body.aspect_ratio = ratio;
        } else if (effective === "frames" || effective === "i2v") {
            // 智能帧: one image opens the video, two or more are first + last frames. 图生视频: the images
            // are brought to life, not pinned as frames.
            Object.assign(body, { image_urls: images, generation_type: effective === "frames" ? "frames" : "image_to_video" });
            if (entry.ratios.includes(ratio)) body.aspect_ratio = ratio;
        } else if (effective === "firstref") {
            // No generation_type: 2.0 opens on image 1 and uses the rest as references; the shape
            // follows image 1, like the first frame mode.
            if (images.length > maxImages) throw new Error(`${label} 首帧＋参考最多 ${maxImages} 张图`);
            body.image_urls = images;
        } else {
            // Said explicitly: without generation_type 2.0 takes the first image as the opening frame.
            if (images.length > maxImages) throw new Error(`${label} 全能参考最多 ${maxImages} 张图`);
            if (entry.ratios.includes(ratio)) body.aspect_ratio = ratio;
            Object.assign(body, { generation_type: "reference" }, images.length ? { image_urls: images } : {}, videos.length ? { video_urls: videos } : {});
        }
        return { endpoint: "/videos/generations", body: withMaterial(body) };
    }
    if (entry.kling) {
        // Only these fields: sound is always on, and the frames go in image_urls (1 or 2).
        const body = { model, prompt: text, duration: apiMartVideoSeconds(config), resolution: apiMartVideoResolution(config) };
        const ratio = String(config?.size || "").trim().toLowerCase();
        if (!images.length) {
            body.aspect_ratio = entry.ratios.includes(ratio) ? ratio : "16:9";
        } else if (apiMartVideoRefMode(config) === "first") {
            if (images.length > 1) throw new Error("首帧模式只能连 1 张图；要用 2 张图请切换到「首尾帧」");
            body.image_urls = images;
        } else {
            if (images.length !== 2) throw new Error("首尾帧模式要连 2 张图：第 1 张是开头，第 2 张是结尾");
            body.image_urls = String(config?.videoRefSwap) === "true" ? [images[1], images[0]] : images;
        }
        return { endpoint: "/videos/generations", body };
    }
    if (entry.wan) {
        const resolution = apiMartVideoResolution(config);
        const body = {
            model,
            ...(text ? { prompt: text } : {}),
            resolution: resolution === "4k" ? "4K" : resolution.toUpperCase(),
            audio: sound,
            // The last frame comes back free as a JPEG: the node's cover (4K is H.265 10-bit and browsers
            // may not play it; the others show it before the video loads).
            return_last_frame: true,
        };
        if (apiMartVideoDynamicRange(config) === "hdr") body.dynamic_range = "hdr";
        if (String(config?.videoWatermark) === "true") body.watermark = true;
        const wanSeconds = apiMartVideoAutoSeconds(config) ? -1 : apiMartVideoSeconds(config);
        const ratio = String(config?.size || "").trim().toLowerCase();
        const shape4k = resolution === "4k" && APIMART_VIDEO_4K_SHAPES.includes(ratio) ? ratio.toUpperCase() : "";
        const chosenRatio = shape4k || (VIDEO_RATIOS.has(ratio) ? ratio : "adaptive");
        if (videos.length > 10 || audios.length > 10) throw new Error(`${label} 最多连 10 段视频、10 段录音`);
        if (videoSeconds.some((v) => v && v < 2)) throw new Error(`${label} 每段视频至少要 2 秒`);
        if (inputSeconds > 45) throw new Error(`${label} 连的视频加起来不能超过 45 秒（现在约 ${inputSeconds} 秒），请剪短或少连几段`);
        if (inputSeconds) body.lw_input_seconds = inputSeconds;
        if (source) {
            // Edit or extend one connected video. The shape follows the video; editing keeps its length.
            if (videos.length !== 1) throw new Error(mode === "edit" ? "改视频要连 1 段要改的视频（只能 1 段）" : "延长要连 1 段视频（只能 1 段）");
            if (images.length) throw new Error(`${mode === "edit" ? "改视频" : "延长"}时只连要处理的那段视频，请先断开图片`);
            if (mode === "extend" && audios.length) throw new Error("延长视频时不能连录音，请先断开录音");
            Object.assign(body, { video_urls: videos, omni_reference_task_type: mode, aspect_ratio: "adaptive" }, audios.length ? { audio_urls: audios } : {});
            if (mode === "extend") body.duration = wanSeconds;
            return { endpoint: "/videos/generations", body };
        }
        body.duration = wanSeconds;
        if (videos.length || audios.length) {
            // Reference videos and recordings cannot go with first / last frames.
            if (mode !== "reference" && images.length) throw new Error("连了视频或录音时，请把方式换成「全能参考」（首尾帧不能和参考素材一起用）");
            if (images.length > maxImages) throw new Error(`${label} 全能参考最多 ${maxImages} 张图`);
            Object.assign(body, { omni_reference_task_type: "reference", aspect_ratio: chosenRatio },
                images.length ? { image_urls: images, generation_type: "reference" } : {},
                videos.length ? { video_urls: videos } : {}, audios.length ? { audio_urls: audios } : {});
            return { endpoint: "/videos/generations", body };
        }
        if (!images.length) {
            body.aspect_ratio = chosenRatio === "adaptive" ? "16:9" : chosenRatio;
        } else if (mode === "reference") {
            if (images.length > maxImages) throw new Error(`${label} 全能参考最多 ${maxImages} 张图`);
            // Without generation_type the platform reads bare images as first/last frames.
            Object.assign(body, { aspect_ratio: chosenRatio, image_urls: images, generation_type: "reference", omni_reference_task_type: "reference" });
        } else if (mode === "first") {
            if (images.length > 1) throw new Error("首帧模式只能连 1 张图；要用多张图请切换到「全能参考」");
            Object.assign(body, { aspect_ratio: "adaptive", image_with_roles: [{ url: images[0], role: "first_frame" }] });
        } else if (mode === "last") {
            if (images.length > 1) throw new Error("尾帧模式只能连 1 张图（视频最后停在这张图）");
            Object.assign(body, { aspect_ratio: "adaptive", image_with_roles: [{ url: images[0], role: "last_frame" }] });
        } else {
            if (images.length !== 2) throw new Error("首尾帧模式要连 2 张图：第 1 张是开头，第 2 张是结尾");
            const [first, last] = String(config?.videoRefSwap) === "true" ? [images[1], images[0]] : images;
            Object.assign(body, { aspect_ratio: "adaptive", image_with_roles: [{ url: first, role: "first_frame" }, { url: last, role: "last_frame" }] });
        }
        return { endpoint: "/videos/generations", body };
    }
    const resolution = apiMartVideoResolution(config);
    const { frameRatio, seed: seedOption, enhance } = apiMartVideoOptions(model);
    const body = {
        model,
        ...(text ? { prompt: text } : {}),
        duration: apiMartVideoSeconds(config),
        resolution: minimax ? apiMartVideoResolutionLabel(model, resolution) : resolution,
        ...(soundToggle ? { generate_audio: String(config?.videoGenerateAudio ?? "true") !== "false" } : {}),
    };
    const ratioKey = frameFields ? "aspect_ratio" : "size";
    const seed = seedOption ? apiMartVideoSeed(config) : null;
    if (seed != null) body.seed = seed;
    const enhanceValue = String(config?.videoEnhance ?? "");
    if (enhance && (enhanceValue === "true" || enhanceValue === "false")) body.enhance_prompt = enhanceValue === "true";
    const ratio = String(config?.size || "").trim().toLowerCase();
    const chosenRatio = VIDEO_RATIOS.has(ratio) ? ratio : "adaptive";
    if (!images.length) {
        // Nothing to adapt to: "adaptive" text-to-video falls back to landscape.
        body[ratioKey] = chosenRatio === "adaptive" ? "16:9" : chosenRatio;
    } else if (mode === "reference") {
        if (images.length > maxImages) throw new Error(`${label} 全能参考最多 ${maxImages} 张图`);
        if (!frameFields || chosenRatio !== "adaptive") body[ratioKey] = chosenRatio;
        body.image_urls = images;
        if (magi) body.omni_reference_task_type = "reference";
    } else if (mode === "first") {
        if (images.length > 1) throw new Error("首帧模式只能连 1 张图；要用多张图请切换到「全能参考」");
        if (frameFields) {
            body.first_frame_image = images[0];
            if (frameRatio && chosenRatio !== "adaptive" && chosenRatio !== "21:9") body[ratioKey] = chosenRatio;
        } else {
            Object.assign(body, { size: "adaptive", image_with_roles: [{ url: images[0], role: "first_frame" }] });
        }
    } else {
        if (images.length !== 2) throw new Error("首尾帧模式要连 2 张图：第 1 张是开头，第 2 张是结尾");
        const [first, last] = String(config?.videoRefSwap) === "true" ? [images[1], images[0]] : images;
        if (frameFields) {
            Object.assign(body, { first_frame_image: first, last_frame_image: last });
            if (frameRatio && chosenRatio !== "adaptive" && chosenRatio !== "21:9") body[ratioKey] = chosenRatio;
        } else {
            Object.assign(body, { size: "adaptive", image_with_roles: [{ url: first, role: "first_frame" }, { url: last, role: "last_frame" }] });
        }
    }
    return { endpoint: "/videos/generations", body };
}

// Seed Audio 1.5 (ByteDance, docs https://docs.apimart.ai/cn/api-reference/audios/seed-audio-1-5/generation,
// 2026-12-18): speech from text, optionally in the voice of up to 6 connected recordings (@音频1…).
// It has no length field: the length follows the words, and a mark like [0s:10s] before a line says
// when it is spoken. Billed by the seconds it actually made (result.duration_ms), $0.15 a minute with
// text or reference recordings; result links last 3 days. Only plain generation is used here
// (no separate / dubbing, no reference image or video).
const AUDIO_MODELS = {
    "seed-audio-1.5": { label: "Seed Audio 1.5", maxRefs: 6, maxChars: 10000, priceUsdPerSecond: 0.0025 },
};
// "auto" lets the words decide; the rest are seconds, written into the prompt as [0s:Ns].
export const APIMART_AUDIO_LENGTHS = ["auto", "5", "10", "15", "30", "60"];
export const APIMART_AUDIO_FORMATS = ["mp3", "wav"];
// The platform's own range for each voice slider (0 = as recorded).
export const APIMART_AUDIO_RATES = {
    audioSpeechRate: { field: "speech_rate", min: -50, max: 100 },
    audioLoudness: { field: "loudness_rate", min: -50, max: 100 },
    audioPitch: { field: "pitch_rate", min: -12, max: 12 },
};
// [2.7s:5.7s] — a line's time on the platform's clock.
const AUDIO_MARK = /\[\s*\d+(?:\.\d+)?\s*s?\s*:\s*\d+(?:\.\d+)?\s*s?\s*\]/i;

function audioModelName(config) {
    return modelName({ model: config?.model || config?.audioModel || "seed-audio-1.5" });
}

function audioEntry(model) {
    return AUDIO_MODELS[String(model || "").split("::").at(-1)] || AUDIO_MODELS["seed-audio-1.5"];
}

export function isApiMartAudioModel(model) {
    const name = String(model || "");
    return APIMART_AUDIO_MODELS.includes(name.includes("::") ? name.slice(name.indexOf("::") + 2) : name);
}

export function apiMartAudioModelLabel(model) {
    const name = String(model || "").split("::").at(-1);
    return AUDIO_MODELS[name]?.label || name;
}

export function apiMartAudioOptions(model) {
    const e = audioEntry(model);
    return { label: e.label, maxRefs: e.maxRefs, maxChars: e.maxChars };
}

export function apiMartAudioLength(config) {
    const value = String(config?.audioSeconds ?? "").trim();
    return APIMART_AUDIO_LENGTHS.includes(value) ? value : "auto";
}

export function apiMartAudioFormat(config) {
    const value = String(config?.audioFormat || "").trim().toLowerCase();
    return APIMART_AUDIO_FORMATS.includes(value) ? value : "mp3";
}

// Whole numbers inside the platform's range; 0 (or nothing) means "leave it as it is".
export function apiMartAudioRate(config, key) {
    const range = APIMART_AUDIO_RATES[key];
    const value = Math.round(Number(config?.[key]));
    if (!range || !Number.isFinite(value)) return 0;
    return Math.min(range.max, Math.max(range.min, value));
}

// USD per second of result.
// Measured 2026-12-18 on real tasks: a 10 s split billed 30 s (3 tracks) at $0.02502, a 10 s dubbing
// $0.10. Per billed second: 分轨 $0.000834, 翻配 $0.01.
export const APIMART_AUDIO_TASK_USD_PER_SECOND = { separate: 0.000834, dubbing: 0.01 };
export function apiMartAudioTaskPrice(task) {
    return APIMART_AUDIO_TASK_USD_PER_SECOND[task] ?? 0.0025;
}

export function apiMartAudioPrice(config) {
    return audioEntry(audioModelName(config)).priceUsdPerSecond;
}

// The canvas keeps apart what people know: the words to say (text), how to say them
// (config.audioInstructions, may be empty), a length and the connected recordings. This turns them
// into the platform's prompt, so nobody has to learn its marks: the words go in quotes, a chosen
// length becomes [0s:Ns] before them, and a connected recording lends its voice (@音频1). Words that
// already carry marks are the user's own script and are sent as written.
export function apiMartAudioPrompt(config, text, refCount = 0) {
    const line = String(text || "").trim();
    const style = String(config?.audioInstructions || "").trim().replace(/[：:，,。.\s]+$/, "");
    const refs = Math.max(0, Math.min(apiMartAudioOptions(audioModelName(config)).maxRefs, Math.floor(Number(refCount) || 0)));
    const named = /@音频\d/.test(`${line} ${style}`);
    const voice = refs && !named
        ? refs === 1 ? "用 @音频1 的声音" : `参考 ${Array.from({ length: refs }, (_, i) => `@音频${i + 1}`).join("、")} 的声音`
        : "";
    const how = [voice, style].filter(Boolean).join("，");
    if (AUDIO_MARK.test(line)) return how ? `${how}。${line}` : line;
    const lead = `${how || "用自然的语气"}${/[说道读念唱讲]$/.test(how) ? "" : "说道"}`;
    const seconds = apiMartAudioLength(config);
    const mark = seconds === "auto" ? "" : `[0s:${seconds}s]`;
    const quoted = /^[“"「『]/.test(line) ? line : `“${line}”`;
    return `${lead}：${mark}${quoted}`;
}

export function apiMartAudioRequestSpec(config, text, audioUrls = [], extra = {}) {
    const model = audioModelName(config);
    if (!isApiMartAudioModel(model)) throw new Error(`APIMart 不支持音频模型 ${model}`);
    const { label, maxRefs, maxChars } = apiMartAudioOptions(model);
    const line = String(text || "").trim();
    if (!line) throw new Error("请先写要说的话");
    const refs = Array.isArray(audioUrls) ? audioUrls.filter(Boolean) : [];
    if (refs.length > maxRefs) throw new Error(`${label} 最多连 ${maxRefs} 段参考音频`);
    const prompt = apiMartAudioPrompt(config, line, refs.length);
    if (prompt.length > maxChars) throw new Error(`台词太长了：${label} 一次最多 ${maxChars} 个字`);
    const rates = {};
    for (const [key, range] of Object.entries(APIMART_AUDIO_RATES)) {
        const value = apiMartAudioRate(config, key);
        if (value) rates[range.field] = value;
    }
    const body = { model, prompt, output_format: apiMartAudioFormat(config) };
    if (refs.length) body.audio_urls = refs;
    if (Object.keys(rates).length) body.audio_config = rates;
    // A connected video: the sound is made for its pictures, and the video comes back with it.
    if (extra.videoUrl) {
        body.video_urls = [extra.videoUrl];
        body.include = ["video_url"];
    }
    return { endpoint: "/audios/generations", body };
}

// The audio node's three jobs (task_type): 配音 makes speech, 分轨 splits one recording into up to 6
// tracks, 翻配 re-voices a video's dialogue in another language.
export const APIMART_AUDIO_TASKS = ["generate", "separate", "dubbing"];
export const APIMART_AUDIO_SEPARATE_DEFAULT = "将这段音频拆成人声、音效和背景音乐。";
export const APIMART_DUBBING_LANGUAGES = [
    ["zh", "中文"], ["en", "英语"], ["ja", "日语"], ["ko", "韩语"], ["th", "泰语"], ["vi", "越南语"],
    ["id", "印尼语"], ["ms", "马来语"], ["fil", "菲律宾语"], ["hi", "印地语"], ["ar", "阿拉伯语"], ["tr", "土耳其语"],
    ["ru", "俄语"], ["de", "德语"], ["fr", "法语"], ["it", "意大利语"], ["es-ES", "西班牙语（欧洲）"], ["es-MX", "西班牙语（墨西哥）"],
    ["pt-BR", "葡萄牙语（巴西）"], ["pt-PT", "葡萄牙语（欧洲）"], ["nl", "荷兰语"], ["pl", "波兰语"], ["sv", "瑞典语"], ["no", "挪威语"],
    ["da", "丹麦语"], ["fi", "芬兰语"], ["cs", "捷克语"], ["hu", "匈牙利语"], ["ro", "罗马尼亚语"], ["el", "希腊语"],
];

export function apiMartAudioTask(config) {
    const value = String(config?.audioTask || "").trim();
    return APIMART_AUDIO_TASKS.includes(value) ? value : "generate";
}

export function apiMartDubbingLanguage(config) {
    const value = String(config?.audioLanguage || "").trim();
    return APIMART_DUBBING_LANGUAGES.some(([code]) => code === value) ? value : "zh";
}

// Seconds the relay charges up front for a split or a dubbing, whose length the request does not
// say: the input's own length (times the tracks for a split, which bills every track). The canvas
// knows it from the connected node; the relay reads it from lw_estimate_seconds and drops the field.
export const APIMART_SEPARATE_TRACKS_GUESS = 3;
export function apiMartAudioEstimateSeconds(task, inputMs) {
    const ms = Number(inputMs);
    const seconds = Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 1000) : 30;
    return task === "separate" ? seconds * APIMART_SEPARATE_TRACKS_GUESS : seconds;
}

export function apiMartAudioSeparateSpec(config, text, audioUrl, inputMs = 0) {
    const model = audioModelName(config);
    if (!audioUrl) throw new Error("请先连一段要拆分的音频");
    const prompt = String(text || "").trim() || APIMART_AUDIO_SEPARATE_DEFAULT;
    return {
        endpoint: "/audios/generations",
        body: {
            model, task_type: "separate", prompt, audio_urls: [audioUrl], output_format: apiMartAudioFormat(config),
            ...(inputMs ? { lw_estimate_seconds: apiMartAudioEstimateSeconds("separate", inputMs) } : {}),
        },
    };
}

export function apiMartAudioDubbingSpec(config, videoUrl, inputMs = 0) {
    const model = audioModelName(config);
    if (!videoUrl) throw new Error("请先连一段要翻配的视频");
    const subtitles = String(config?.audioSubtitles || "") === "on";
    return {
        endpoint: "/audios/generations",
        body: {
            model, task_type: "dubbing", video_urls: [videoUrl], output_format: apiMartAudioFormat(config),
            dubbing_config: { target_language: apiMartDubbingLanguage(config) },
            include: ["video_url", ...(subtitles ? ["subtitles.srt"] : [])],
            ...(inputMs ? { lw_estimate_seconds: apiMartAudioEstimateSeconds("dubbing", inputMs) } : {}),
        },
    };
}

function responseError(payload, fallback) {
    return String(
        payload?.error?.message
        || payload?.data?.error?.message
        || payload?.message
        || payload?.msg
        || payload?.detail
        || fallback,
    ).trim();
}

async function fetchJson(url, init, fetchImpl) {
    const response = await fetchImpl(url, init);
    const text = await response.text();
    let payload = {};
    try {
        payload = text ? JSON.parse(text) : {};
    } catch {
        payload = { message: text || `HTTP ${response.status}` };
    }
    if (!response.ok) {
        const error = new Error(responseError(payload, `APIMart 请求失败（HTTP ${response.status}）`));
        error.status = response.status;
        throw error;
    }
    return payload;
}

function taskRecord(payload) {
    if (Array.isArray(payload?.data)) return payload.data[0] || {};
    if (payload?.data && typeof payload.data === "object") return payload.data;
    return payload || {};
}

function collectTaskResultUrls(record) {
    const images = Array.isArray(record?.result?.images)
        ? record.result.images
        : Array.isArray(record?.result?.videos)
            ? record.result.videos
            : Array.isArray(record?.result?.audios)
                ? record.result.audios
                : Array.isArray(record?.images)
                    ? record.images
                    : [];
    const candidates = [
        record?.result?.url,
        record?.url,
        ...images.flatMap((item) => Array.isArray(item?.url) ? item.url : [item?.url]),
    ];
    return Array.from(new Set(candidates
        .map((item) => String(item || "").trim())
        .filter((item) => /^https?:\/\//i.test(item))));
}

export function parseApiMartTask(payload) {
    const record = taskRecord(payload);
    const taskId = String(record.task_id || payload?.task_id || record.id || payload?.id || "").trim();
    const status = String(record.status || record.state || record.task_status || "").trim().toLowerCase();
    const progressValue = Number(record.progress ?? payload?.progress);
    const progress = Number.isFinite(progressValue) ? progressValue : undefined;

    if (["failed", "error", "cancelled", "canceled"].includes(status)) {
        return { status: "failed", taskId, progress, error: responseError(record, "APIMart 任务失败") };
    }
    if (["completed", "succeeded", "success"].includes(status)) {
        const urls = collectTaskResultUrls(record);
        return urls.length
            ? { status: "completed", taskId, progress: 100, urls }
            : { status: "failed", taskId, progress: 100, error: "APIMart 任务完成但没有返回结果" };
    }
    if (["pending", "processing", "queued", "submitted", "running"].includes(status) || taskId) {
        return { status: "pending", taskId, progress };
    }
    return { status: "failed", taskId, progress, error: responseError(record, "APIMart 返回了未知任务状态") };
}

// A status check that could not be made says nothing about the task itself: the line dropped
// (fetch throws a TypeError without a status), or the platform was busy for a moment.
function retryableQueryError(error) {
    return error instanceof TypeError
        || error?.status === 408
        || error?.status === 425
        || error?.status === 429
        || error?.status >= 500;
}

export async function runApiMartImageGeneration(config, prompt, imageUrls = [], options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 APIMart API Key");
    if (!String(prompt || "").trim()) throw new Error("请输入提示词");

    const fetchImpl = options.fetchImpl || fetch;
    const sleep = options.sleep || wait;
    const now = options.now || Date.now;
    const startedAt = now();
    const spec = apiMartImageRequestSpec(config, prompt, imageUrls, options.extra);
    const submitted = await fetchJson(`${apiRoot(config?.baseUrl)}${spec.endpoint}`, {
        method: "POST",
        headers: authHeaders(apiKey),
        body: JSON.stringify(spec.body),
        signal: options.signal,
    }, fetchImpl);
    const first = parseApiMartTask(submitted);
    if (first.status === "completed") return first.urls;
    if (first.status === "failed") throw new Error(first.error);
    if (!first.taskId) throw new Error("APIMart 没有返回 task_id");

    const taskId = first.taskId;
    // lwImageTask: the canvas keeps the task id on the node, so after a page refresh it asks for this
    // task again instead of marking the picture interrupted (as for channel 1 since 2026-12-11).
    options.onProgress?.({ stage: "generating", progress: first.progress, taskId, lwImageTask: { id: taskId } });
    await sleep(1500, options.signal);
    return pollApiMartImageTask(config, apiKey, taskId, { ...options, fetchImpl, sleep, now, startedAt });
}

// After a page refresh: asks again for an image task the page had submitted (the node's
// imagePendingTask). Same answer as runApiMartImageGeneration: the result links.
export async function resumeApiMartImageTask(config, taskId, options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 APIMart API Key");
    const id = String(taskId || "").trim();
    if (!id) throw new Error("APIMart 没有返回 task_id");
    return pollApiMartImageTask(config, apiKey, id, options);
}

// Status checks drop a request that hangs (QUERY_TIMEOUT_MS) and ask again, like a dropped line.
async function queryApiMartTask(config, apiKey, taskId, options, fetchImpl) {
    const controller = new AbortController();
    const forward = () => controller.abort(abortError(options.signal));
    options.signal?.addEventListener("abort", forward, { once: true });
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = (globalThis.__lwSetTimeout || setTimeout)(() => {
            const error = new Error("查询生成进度没有响应，请检查网络后重试");
            error.status = 408;
            controller.abort(error);
            reject(error);
        }, options.queryTimeoutMs || QUERY_TIMEOUT_MS);
    });
    try {
        return await Promise.race([
            fetchJson(
                `${apiRoot(config?.baseUrl)}/tasks/${encodeURIComponent(taskId)}?language=zh`,
                { method: "GET", headers: authHeaders(apiKey), signal: controller.signal },
                fetchImpl,
            ),
            timeout,
        ]);
    } finally {
        (globalThis.__lwClearTimeout || clearTimeout)(timer);
        options.signal?.removeEventListener("abort", forward);
    }
}

async function pollApiMartImageTask(config, apiKey, taskId, options) {
    const fetchImpl = options.fetchImpl || fetch;
    const sleep = options.sleep || wait;
    const now = options.now || Date.now;
    const startedAt = options.startedAt ?? now();
    let failingSince;
    while (now() - startedAt < (options.timeoutMs || TASK_TIMEOUT_MS)) {
        throwIfAborted(options.signal);
        try {
            const payload = await queryApiMartTask(config, apiKey, taskId, options, fetchImpl);
            failingSince = undefined;
            const result = parseApiMartTask(payload);
            options.onProgress?.({ stage: "generating", progress: result.progress, taskId });
            if (result.status === "completed") return result.urls;
            if (result.status === "failed") throw new Error(result.error);
        } catch (error) {
            throwIfAborted(options.signal);
            if (!retryableQueryError(error)) throw error;
            failingSince ??= now();
            if (now() - failingSince >= (options.giveUpMs || QUERY_GIVE_UP_MS)) throw error;
        }
        await sleep(options.pollIntervalMs || POLL_INTERVAL_MS, options.signal);
    }
    throw new Error("APIMart 生成超时，请稍后重试");
}

// Video is slow (minutes), so the canvas submits once and polls on its own schedule.
export async function submitApiMartVideo(config, prompt, imageUrls = [], options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 APIMart API Key");
    const spec = apiMartVideoRequestSpec(config, prompt, imageUrls, options.extra);
    const submitted = await fetchJson(`${apiRoot(config?.baseUrl)}${spec.endpoint}`, {
        method: "POST",
        headers: authHeaders(apiKey),
        body: JSON.stringify(spec.body),
        signal: options.signal,
    }, options.fetchImpl || fetch);
    const first = parseApiMartTask(submitted);
    if (first.status === "failed") throw new Error(first.error);
    if (!first.taskId) throw new Error("APIMart 没有返回 task_id");
    return first.taskId;
}

// { status: "pending" | "completed" | "failed", url?, error? }. Network hiccups count as pending.
export async function queryApiMartVideo(config, taskId, options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    let payload;
    try {
        // A check that hangs counts as a dropped line (pending), so the next check still goes out.
        payload = await queryApiMartTask(config, apiKey, taskId, options, options.fetchImpl || fetch);
    } catch (error) {
        if (retryableQueryError(error)) return { status: "pending" };
        throw error;
    }
    const result = parseApiMartTask(payload);
    if (result.status === "completed") {
        // HappyWan 4K also answers a still of the last frame (asked for: browsers may not play 4K).
        const still = String(taskRecord(payload)?.result?.last_frame_url || "").trim();
        return { status: "completed", url: result.urls.find((u) => u !== still) || result.urls[0], ...(/^https?:\/\//i.test(still) ? { lastFrameUrl: still } : {}) };
    }
    if (result.status === "failed") return { status: "failed", error: result.error };
    return { status: "pending", progress: result.progress };
}

// Audio (Seed Audio 1.5): submit, then ask /tasks/{id} until the result is there. The task id goes
// to onSubmitted at once, so after a page refresh the canvas can ask for the same task again
// (waitApiMartAudio). Answers { url, durationMs }: durationMs is what the platform billed.
// Same 30 minutes as pictures (TASK_TIMEOUT_MS).
const AUDIO_TIMEOUT_MS = 30 * 60 * 1000;
const AUDIO_POLL_MS = 2000;

export async function submitApiMartAudio(config, text, audioUrls = [], options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 APIMart API Key");
    const spec = options.spec || apiMartAudioRequestSpec(config, text, audioUrls, options.extra);
    const submitted = await fetchJson(`${apiRoot(config?.baseUrl)}${spec.endpoint}`, {
        method: "POST",
        headers: authHeaders(apiKey),
        body: JSON.stringify(spec.body),
        signal: options.signal,
    }, options.fetchImpl || fetch);
    const first = parseApiMartTask(submitted);
    if (first.status === "failed") throw new Error(first.error);
    if (!first.taskId) throw new Error("APIMart 没有返回 task_id");
    return first.taskId;
}

// { status: "pending" | "completed" | "failed", url?, durationMs?, error? }. Network hiccups count as pending.
export async function queryApiMartAudio(config, taskId, options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    let payload;
    try {
        payload = await queryApiMartTask(config, apiKey, taskId, options, options.fetchImpl || fetch);
    } catch (error) {
        if (retryableQueryError(error)) return { status: "pending" };
        throw error;
    }
    const result = parseApiMartTask(payload);
    if (result.status === "completed") {
        const done = apiMartAudioResult(taskRecord(payload)?.result);
        return { status: "completed", url: result.urls[0], ...done };
    }
    if (result.status === "failed") return { status: "failed", error: result.error };
    return { status: "pending", progress: result.progress };
}

export async function waitApiMartAudio(config, taskId, options = {}) {
    const id = String(taskId || "").trim();
    if (!id) throw new Error("APIMart 没有返回 task_id");
    const sleep = options.sleep || wait;
    const now = options.now || Date.now;
    const startedAt = options.startedAt ?? now();
    while (now() - startedAt < (options.timeoutMs || AUDIO_TIMEOUT_MS)) {
        throwIfAborted(options.signal);
        const result = await queryApiMartAudio(config, id, options);
        if (result.status === "completed") { const { status: _done, ...made } = result; return { ...made, taskId: id }; }
        if (result.status === "failed") throw new Error(result.error || "音频生成失败");
        options.onProgress?.({ stage: "generating", progress: result.progress, taskId: id });
        await sleep(options.pollIntervalMs || AUDIO_POLL_MS, options.signal);
    }
    throw new Error("音频生成超时，请稍后重试");
}

// What a finished audio task gave besides its first link: every track (a split has several, each
// with its kind: speaker / sfx / bgm / composite), the video with its new sound, and subtitles.
const AUDIO_TRACK_NAMES = { speaker: "人声", sfx: "音效", bgm: "背景音乐", composite: "合并轨" };
export function apiMartAudioResult(result) {
    const out = {};
    const ms = Number(result?.duration_ms);
    if (Number.isFinite(ms) && ms > 0) out.durationMs = ms;
    const first = Array.isArray(result?.audios) ? result.audios[0] : null;
    const links = first ? (Array.isArray(first.url) ? first.url : [first.url]).map((u) => String(u || "").trim()) : [];
    const items = Array.isArray(first?.items) ? first.items : [];
    const tracks = links.map((url, i) => ({
        url,
        type: String(items[i]?.type || ""),
        label: AUDIO_TRACK_NAMES[items[i]?.type] || "",
        description: String(items[i]?.description || ""),
    })).filter((t) => /^https?:\/\//i.test(t.url));
    if (tracks.length) out.tracks = tracks;
    const video = String(result?.dubbed_video?.url || "").trim();
    if (/^https?:\/\//i.test(video)) out.videoUrl = video;
    const subtitles = (Array.isArray(result?.subtitles) ? result.subtitles : [])
        .map((s) => ({ format: String(s?.format || ""), url: String(s?.url || "").trim() }))
        .filter((s) => /^https?:\/\//i.test(s.url));
    if (subtitles.length) out.subtitles = subtitles;
    return out;
}

export async function runApiMartAudioGeneration(config, text, audioUrls = [], options = {}) {
    const now = options.now || Date.now;
    const startedAt = now();
    const taskId = await submitApiMartAudio(config, text, audioUrls, options);
    options.onSubmitted?.({ id: taskId });
    return waitApiMartAudio(config, taskId, { ...options, now, startedAt });
}

async function decodeReferenceBlob(blob) {
    if (typeof createImageBitmap === "function") {
        try {
            const image = await createImageBitmap(blob, { imageOrientation: "from-image" });
            return { image, width: image.width, height: image.height, dispose: () => image.close?.() };
        } catch {}
    }
    const objectUrl = URL.createObjectURL(blob);
    try {
        const image = await new Promise((resolve, reject) => {
            const element = new Image();
            element.onload = () => resolve(element);
            element.onerror = () => reject(new Error("APIMart 参考图解码失败"));
            element.src = objectUrl;
        });
        return {
            image,
            width: image.naturalWidth || image.width,
            height: image.naturalHeight || image.height,
            dispose: () => URL.revokeObjectURL(objectUrl),
        };
    } catch (error) {
        URL.revokeObjectURL(objectUrl);
        throw error;
    }
}

async function canvasBlob(canvas, type, quality) {
    if (typeof canvas.convertToBlob === "function") return canvas.convertToBlob({ type, quality });
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => blob ? resolve(blob) : reject(new Error("APIMart 参考图编码失败")),
            type,
            quality,
        );
    });
}

export async function readReferenceImageDimensions(blob) {
    if (typeof blob?.slice !== "function") return null;
    try {
        const buffer = await blob.slice(0, 262144).arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const view = new DataView(buffer);
        // PNG
        if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
            && bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52) {
            const width = view.getUint32(16, false);
            const height = view.getUint32(20, false);
            return width > 0 && height > 0 ? { width, height } : null;
        }
        // GIF
        if (bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38
            && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) {
            const width = view.getUint16(6, true);
            const height = view.getUint16(8, true);
            return width > 0 && height > 0 ? { width, height } : null;
        }
        // WebP (RIFF....WEBP)
        if (bytes.length >= 30 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
            && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
            const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
            if (chunk === "VP8X") {
                const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
                const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
                return width > 0 && height > 0 ? { width, height } : null;
            }
            if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
                const width = view.getUint16(26, true) & 0x3fff;
                const height = view.getUint16(28, true) & 0x3fff;
                return width > 0 && height > 0 ? { width, height } : null;
            }
            if (chunk === "VP8L" && bytes[20] === 0x2f) {
                const bits = view.getUint32(21, true);
                const width = (bits & 0x3fff) + 1;
                const height = ((bits >> 14) & 0x3fff) + 1;
                return width > 0 && height > 0 ? { width, height } : null;
            }
        }
        // JPEG
        if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
            let offset = 2;
            while (offset + 1 < bytes.length) {
                while (offset < bytes.length && bytes[offset] !== 0xff) offset += 1;
                while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
                if (offset >= bytes.length) break;
                const marker = bytes[offset];
                offset += 1;
                if (marker === 0xd9 || marker === 0xda) break;
                if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
                if (offset + 2 > bytes.length) break;
                const segLen = view.getUint16(offset, false);
                if (segLen < 2) break;
                if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
                    if (offset + 7 <= bytes.length) {
                        const height = view.getUint16(offset + 3, false);
                        const width = view.getUint16(offset + 5, false);
                        return width > 0 && height > 0 ? { width, height } : null;
                    }
                    break;
                }
                offset += segLen;
            }
        }
    } catch {}
    return null;
}

async function encodeReferenceImage(image, width, height, quality) {
    const canvas = typeof OffscreenCanvas === "function"
        ? new OffscreenCanvas(width, height)
        : document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    try {
        const context = canvas.getContext("2d");
        if (!context) throw new Error("APIMart 参考图压缩失败");
        context.drawImage(image, 0, 0, width, height);
        const webp = await canvasBlob(canvas, "image/webp", quality);
        if (webp.type === "image/webp") return webp;
        const jpeg = await canvasBlob(canvas, "image/jpeg", quality);
        if (jpeg.type === "image/jpeg") return jpeg;
        throw new Error("当前浏览器不支持 APIMart 参考图压缩");
    } finally {
        canvas.width = 0;
        canvas.height = 0;
    }
}

export async function prepareApiMartReferenceBlob(blob, options = {}) {
    if (!blob?.size) throw new Error("APIMart 参考图为空");
    const maxBytes = options.maxBytes || APIMART_UPLOAD_MAX_BYTES;
    const maxEdge = options.maxEdge || APIMART_REFERENCE_MAX_EDGE;
    const dims = !options.reencode && blob.size <= maxBytes ? await readReferenceImageDimensions(blob) : null;
    const oversizedEdge = Boolean(dims && Math.max(dims.width, dims.height) > maxEdge);
    // options.reencode: redraw even a small file (a fresh canvas copy carries no extra chunks).
    if (blob.size <= maxBytes && !options.reencode && !oversizedEdge) return blob;
    const decoded = await (options.decodeImage || decodeReferenceBlob)(blob);
    const encodeImage = options.encodeImage || encodeReferenceImage;
    const targetBytes = options.targetBytes || APIMART_UPLOAD_TARGET_BYTES;
    try {
        const baseScale = Math.min(1, maxEdge / Math.max(1, decoded.width || 1, decoded.height || 1));
        let smallest = null;
        for (const stepScale of options.scales || REFERENCE_SCALES) {
            const scale = baseScale * stepScale;
            const width = Math.max(1, Math.round(decoded.width * scale));
            const height = Math.max(1, Math.round(decoded.height * scale));
            for (const quality of options.qualities || REFERENCE_QUALITIES) {
                throwIfAborted(options.signal);
                const candidate = await encodeImage(decoded.image, width, height, quality);
                if (!smallest || candidate.size < smallest.size) smallest = candidate;
                if (candidate.size <= targetBytes) return candidate;
            }
        }
        if (smallest?.size <= maxBytes) return smallest;
        throw new Error("APIMart 临时参考图压缩后仍超过 20 MB");
    } finally {
        decoded.dispose?.();
    }
}

function uploadFilename(name, blob) {
    const base = String(name || "reference")
        .replace(/\.[^.]+$/, "")
        .normalize("NFKD")
        .replace(/[^A-Za-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "") || "reference";
    const extension = blob.type === "image/webp" ? "webp"
        : blob.type === "image/jpeg" ? "jpg"
            : blob.type === "image/gif" ? "gif" : "png";
    return `${base}.${extension}`;
}

export async function uploadApiMartReferenceBlob(config, originalBlob, options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 APIMart API Key");
    if (originalBlob?.type && !IMAGE_TYPES.has(originalBlob.type)) {
        throw new Error("APIMart 仅支持 JPEG、PNG、WebP 和 GIF 图片");
    }
    // Nano Banana 2.1 and 3 take reference images of at most 20 MB (decimal).
    const isNano21 = ["nano-banana-2.1", "nano-banana-3"].includes(modelName(config));
    // options.maxBytes: a smaller per-image budget (Muse Video: 11 MiB for all its images together).
    const maxBytes = options.maxBytes || (isNano21 ? APIMART_NANO21_UPLOAD_MAX_BYTES : APIMART_UPLOAD_MAX_BYTES);
    const prepareOptions = {
        ...options,
        ...(options.maxBytes ? { targetBytes: Math.floor(options.maxBytes * 0.92) } : isNano21 ? { maxBytes, targetBytes: 18_000_000 } : {}),
    };
    let requestBlob = await prepareApiMartReferenceBlob(originalBlob, prepareOptions);
    if (requestBlob.size > APIMART_UPLOAD_SOFT_BYTES) {
        const smaller = await prepareApiMartReferenceBlob(requestBlob, {
            ...prepareOptions,
            reencode: true,
            maxBytes,
            targetBytes: APIMART_UPLOAD_SOFT_BYTES,
            scales: SHRINK_SCALES,
            qualities: SHRINK_QUALITIES,
        }).catch((error) => {
            if (options.signal?.aborted) throw error;
            return null;
        });
        if (smaller && smaller.size < requestBlob.size) requestBlob = smaller;
    }
    if (requestBlob.size > maxBytes) throw new Error(options.maxBytes ? `参考图压缩后仍超过 ${(maxBytes / 1048576).toFixed(1)} MB，请减少图片张数或换小一点的图` : "APIMart 临时参考图超过 20 MB");

    let url;
    try {
        url = await postReferenceUpload(config, apiKey, requestBlob, options);
    } catch (error) {
        // Pictures made by Muse Image 2.0 are WebP with XMP + C2PA chunks, and the upload
        // endpoint answers "invalid image content" (seen 2026-12-17). Redraw once and retry.
        if (!INVALID_IMAGE_CONTENT.test(error?.message || "") || options.signal?.aborted) throw error;
        requestBlob = await prepareApiMartReferenceBlob(requestBlob, {
            ...prepareOptions,
            reencode: true,
            maxEdge: Math.min(prepareOptions.maxEdge || APIMART_REFERENCE_MAX_EDGE, 2048),
        });
        try {
            url = await postReferenceUpload(config, apiKey, requestBlob, options);
        } catch (retryError) {
            if (INVALID_IMAGE_CONTENT.test(retryError?.message || "")) throw new Error("参考图上传被拒绝（图片内容无效），请换一张图再试");
            throw retryError;
        }
    }
    // Called with the file actually sent, so the size checks see the redrawn copy.
    options.onPrepared?.(requestBlob);
    return url;
}

const INVALID_IMAGE_CONTENT = /invalid image content/i;

async function postReferenceUpload(config, apiKey, requestBlob, options) {
    const form = new FormData();
    form.set("file", requestBlob, uploadFilename(options.filename, requestBlob));
    options.onProgress?.({ stage: "uploading", progress: 2 });
    const timeoutController = new AbortController();
    const timeout = setTimeout(() => timeoutController.abort(), options.timeoutMs || UPLOAD_TIMEOUT_MS);
    const signal = options.signal && typeof AbortSignal.any === "function"
        ? AbortSignal.any([options.signal, timeoutController.signal])
        : options.signal || timeoutController.signal;
    let payload;
    try {
        payload = await fetchJson(`${apiRoot(config?.baseUrl)}/uploads/images`, {
            method: "POST",
            headers: authHeaders(apiKey, ""),
            body: form,
            signal,
        }, options.fetchImpl || fetch);
    } catch (error) {
        if (timeoutController.signal.aborted && !options.signal?.aborted) {
            throw new Error("APIMart 参考图上传超时，请重试；多次超时可以换小一点的图或检查网络");
        }
        throw error;
    } finally {
        clearTimeout(timeout);
    }
    const url = String(payload?.url || payload?.data?.url || "").trim();
    if (!/^https?:\/\//i.test(url)) throw new Error("APIMart 文件上传成功但没有返回有效 URL");
    options.onProgress?.({ stage: "uploading", progress: 10 });
    return url;
}

function balanceValue(payload, label) {
    const record = payload?.data && typeof payload.data === "object" ? payload.data : payload;
    if (record?.unlimited_quota === true) return -1;
    const raw = record?.remain_balance ?? record?.balance ?? record?.remaining_balance;
    const value = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isFinite(value)) throw new Error(`APIMart ${label}接口没有返回 remain_balance`);
    return value;
}

async function fetchBalance(config, endpoint, label, options) {
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 APIMart API Key");
    const payload = await fetchJson(`${apiRoot(config?.baseUrl)}${endpoint}`, {
        method: "GET",
        headers: authHeaders(apiKey),
        cache: "no-store",
        credentials: "omit",
        signal: options.signal,
    }, options.fetchImpl || fetch);
    return balanceValue(payload, label);
}

export function fetchApiMartTokenBalance(config, options = {}) {
    return fetchBalance(config, "/balance", "令牌余额", options);
}

export function fetchApiMartUserBalance(config, options = {}) {
    return fetchBalance(config, "/user/balance", "用户余额", options);
}

// A video the audio node works on (翻配, or the pictures to make sound for) goes up to Mart first:
// its generation endpoint takes links, not files. Kept 3 days, the free tier.
export const APIMART_VIDEO_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;
export async function uploadApiMartVideo(config, blob, options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 APIMart API Key");
    if (!blob?.size) throw new Error("读不到这段视频，请重新放一次");
    if (blob.size > APIMART_VIDEO_UPLOAD_MAX_BYTES) throw new Error("视频超过 50 MB，请换一段短一点的");
    const type = String(blob.type || "");
    const ext = /quicktime|mov/i.test(type) ? "mov" : /webm/i.test(type) ? "webm" : "mp4";
    const form = new FormData();
    form.set("file", blob, `video.${ext}`);
    const payload = await fetchJson(`${apiRoot(config?.baseUrl)}/uploads/videos?retention_days=3`, {
        method: "POST",
        headers: authHeaders(apiKey, ""),
        body: form,
        signal: options.signal,
    }, options.fetchImpl || fetch);
    const url = String(payload?.url || payload?.data?.url || "").trim();
    if (!/^https?:\/\//i.test(url)) throw new Error("视频上传后没有拿到地址，请重试");
    return url;
}

// 我的音色: a 2–30 s recording registered with Mart answers a reference (file://voice-…) that
// generation takes in audio_urls. Mart keeps it 3 days; the canvas keeps the recording in the
// project folder and registers it again when needed (audio-voices.js).
export const APIMART_VOICE_MAX_BYTES = 15 * 1024 * 1024;
function voiceRecord(payload) {
    const v = payload?.data && typeof payload.data === "object" && !Array.isArray(payload.data) ? payload.data
        : Array.isArray(payload?.data) ? payload.data[0] || {} : payload || {};
    return {
        id: String(v.id || v.voice_id || "").trim(),
        reference: String(v.reference || "").trim(),
        status: String(v.status || "").trim().toLowerCase(),
        error: responseError(v, ""),
    };
}

const VOICE_REJECTED = /voice sample was rejected|clear speech/i;
export const VOICE_REJECTED_TEXT = "平台没收下这段录音做音色：要真人清楚说话的录音（2–30 秒，只有一个人，没有背景音乐或雨声）。AI 生成的声音、电脑合成的声音都会被拒绝。想用生成的声音，直接把它连线到配音节点当参考录音就行";
export async function registerApiMartVoice(config, blob, description = "", options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 APIMart API Key");
    if (!blob?.size) throw new Error("读不到这段录音");
    if (blob.size > APIMART_VOICE_MAX_BYTES) throw new Error("音色录音不能超过 15 MB");
    const form = new FormData();
    form.set("file", blob, /wav/i.test(blob.type || "") ? "voice.wav" : "voice.mp3");
    form.set("description", String(description || "我的音色").slice(0, 60));
    // Registering is free, so a dropped line is simply tried again (up to 3 times).
    let payload;
    for (let attempt = 1; ; attempt += 1) {
        try {
            payload = await fetchJson(`${apiRoot(config?.baseUrl)}/audios/voices`, {
                method: "POST",
                headers: authHeaders(apiKey, ""),
                body: form,
                signal: options.signal,
            }, options.fetchImpl || fetch);
            break;
        } catch (error) {
            // Mart only takes a real person speaking clearly: generated voices, the Mac's own voices
            // and recordings with music or rain under them were all refused (tried 2026-12-18).
            if (VOICE_REJECTED.test(error?.message || "")) throw new Error(VOICE_REJECTED_TEXT);
            const dropped = error instanceof TypeError || error?.status === 502 || error?.status >= 500;
            if (!dropped || attempt >= 3 || options.signal?.aborted) throw error;
            await (options.sleep || wait)(1500 * attempt, options.signal);
        }
    }
    const voice = voiceRecord(payload);
    if (!voice.id && !voice.reference) throw new Error("音色注册没有成功，请换一段录音再试");
    return voice;
}

export async function queryApiMartVoice(config, id, options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    const payload = await fetchJson(`${apiRoot(config?.baseUrl)}/audios/voices/${encodeURIComponent(id)}`, {
        method: "GET",
        headers: authHeaders(apiKey),
        signal: options.signal,
    }, options.fetchImpl || fetch);
    return voiceRecord(payload);
}

// Registers and waits until the voice can be used (status active). Answers its reference.
export async function readyApiMartVoice(config, blob, description = "", options = {}) {
    const sleep = options.sleep || wait;
    let voice = await registerApiMartVoice(config, blob, description, options);
    const deadline = (options.now || Date.now)() + (options.timeoutMs || 3 * 60 * 1000);
    while (voice.status !== "active") {
        if (voice.status === "failed") throw new Error("这段录音没能做成音色，请换一段 2–30 秒、只有一个人说话的清楚录音");
        if (voice.status === "expired") throw new Error("音色已过期，请重试");
        if ((options.now || Date.now)() > deadline) throw new Error("音色处理太久了，请稍后再试");
        await sleep(2000, options.signal);
        if (voice.id) voice = { ...voice, ...(await queryApiMartVoice(config, voice.id, options)) };
        else break;
    }
    if (!/^file:\/\//.test(voice.reference)) throw new Error("音色没有返回可用的引用，请重试");
    return voice;
}

// Speech to text (Whisper, synchronous): answers the subtitles of what was said, with timing (SRT).
export const APIMART_TRANSCRIBE_MODEL = "whisper-1";
export const APIMART_TRANSCRIBE_MAX_BYTES = 25 * 1024 * 1024;
export async function transcribeApiMart(config, blob, options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 APIMart API Key");
    if (!blob?.size) throw new Error("读不到要转文字的声音");
    if (blob.size > APIMART_TRANSCRIBE_MAX_BYTES) throw new Error("声音太长了，转文字一次最多 25 MB，请先剪短");
    // The model goes before the file, so it is found without reading past megabytes of sound.
    const form = new FormData();
    form.set("model", APIMART_TRANSCRIBE_MODEL);
    form.set("response_format", "srt");
    form.set("file", blob, /wav/i.test(blob.type || "") ? "speech.wav" : "speech.mp3");
    if (options.language) form.set("language", options.language);
    const response = await (options.fetchImpl || fetch)(`${apiRoot(config?.baseUrl)}/audio/transcriptions`, {
        method: "POST",
        headers: authHeaders(apiKey, ""),
        body: form,
        signal: options.signal,
    });
    const text = await response.text();
    if (!response.ok) {
        let payload = {};
        try { payload = JSON.parse(text); } catch { payload = { message: text }; }
        throw new Error(responseError(payload, `转文字失败（HTTP ${response.status}）`));
    }
    // A JSON answer (some gateways wrap it) carries the subtitles in text.
    if (/^\s*\{/.test(text)) {
        try { return String(JSON.parse(text)?.text || ""); } catch { /* plain SRT after all */ }
    }
    return text;
}

// Recordings a video model reads (HappyWan takes links only): up to Mart's storage like videos.
export const APIMART_AUDIO_UPLOAD_MAX_BYTES = 15 * 1024 * 1024;
export async function uploadApiMartAudio(config, blob, options = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 APIMart API Key");
    if (!blob?.size) throw new Error("读不到这段录音，请重新放一次");
    if (blob.size > APIMART_AUDIO_UPLOAD_MAX_BYTES) throw new Error("录音超过 15 MB，请换一段短一点的");
    const type = String(blob.type || "");
    const ext = /wav/i.test(type) ? "wav" : /m4a|mp4|aac/i.test(type) ? "m4a" : "mp3";
    const form = new FormData();
    form.set("file", blob, `audio.${ext}`);
    const payload = await fetchJson(`${apiRoot(config?.baseUrl)}/uploads/audios?retention_days=3`, {
        method: "POST",
        headers: authHeaders(apiKey, ""),
        body: form,
        signal: options.signal,
    }, options.fetchImpl || fetch);
    const url = String(payload?.url || payload?.data?.url || "").trim();
    if (!/^https?:\/\//i.test(url)) throw new Error("录音上传后没有拿到地址，请重试");
    return url;
}
