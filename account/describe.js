// What a provider request is for: model, spec (resolution[/quality]) and image count
// (seconds for video, with unit "秒").
// Shared by the server relay (to charge) and the browser (to show the same price).

const MAX_COUNT = 10;
// Seedance video is billed per second of output: the "count" is the seconds asked for
// (Mart defaults to 5 when none is sent, and takes 4–15 for 2.0).
const VIDEO_MODEL = /^(seedance-|minimax-h3|magi-|muse-video)/i;
export const isVideoModel = (model) => VIDEO_MODEL.test(String(model || ""));
// MiniMax H3 bills each input image beyond these (first/last frames included), priced as spec "image".
const FREE_VIDEO_IMAGES = { "minimax-h3": 5, "minimax-h3-max": 2, "minimax-h3-lite": 5 };

function inputImages(p) {
    const list = (v) => (Array.isArray(v) ? v.filter(Boolean).length : 0);
    return (p.first_frame_image ? 1 : 0) + (p.last_frame_image ? 1 : 0) + list(p.image_urls) + list(p.image_with_roles);
}

// Muse Video takes 2–10 s (others start at 4, which Mart enforces itself).
function videoSeconds(p) {
    const value = Math.ceil(Number(p.duration));
    return Number.isFinite(value) && value > 0 ? Math.min(Math.max(value, 2), 30) : 5;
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
    const model = String(
        p.model
        || path.match(/\/models\/([^/:]+)/)?.[1]
        || path.match(/\/openapi\/v2\/([^/]+)/)?.[1]
        || "",
    ).split("::").at(-1).trim();
    const resolution = String(
        p.resolution
        ?? p.imageSize
        ?? p.image_size
        ?? p.generationConfig?.imageConfig?.imageSize
        // Grsai 2.6 with ratio "auto" sends no size at all: priced as 1K.
        ?? (p.aspectRatio === "auto" && /^gpt-image-2\.6-(flare|sunburst)$/.test(model) ? "1k" : pixelResolution(p.aspectRatio)),
    ).trim().toLowerCase();
    // GPT image quality (low/medium/high…) changes the upstream cost, so it is part of the spec.
    const quality = typeof p.quality === "string" ? p.quality.trim().toLowerCase() : "";
    const spec = [resolution, quality].filter(Boolean).join("/");
    if (isVideoModel(model)) {
        const free = FREE_VIDEO_IMAGES[model.toLowerCase()];
        const extraImages = free == null ? 0 : Math.max(0, inputImages(p) - free);
        return { model, spec: resolution, count: videoSeconds(p), unit: "秒", ...(extraImages ? { extraImages } : {}) };
    }
    const n = Math.trunc(Number(p.n ?? p.num_images ?? 1));
    const count = Number.isFinite(n) && n > 0 ? Math.min(n, MAX_COUNT) : 1;
    return { model, spec, count };
}
