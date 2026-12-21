// 土豆 reference images go to 土豆's own upload (uploads.ai-tudou.net, free, links last
// 24 hours). It has no CORS, so the browser sends each image to this site's server, which
// passes it on with the site key. Every 土豆 image model (GPT and the async Nano Banana)
// takes these links.
// The original is sent untouched when it fits; only a bigger one is re-encoded (a copy —
// the canvas keeps the original), at full size first, and shrunk only if still too big.
export const TUDOU_UPLOAD_MAX_BYTES = 15 * 1024 * 1024;
export const TUDOU_REFERENCE_MAX_EDGE = 4096;
const KEEP_TYPES = ["image/png", "image/jpeg", "image/webp"];
const QUALITIES = [0.95, 0.92, 0.88, 0.8];
const UPLOAD_TIMEOUT_MS = 180_000;
const LINK_KEY = "lw-tudou-references-v1";
const LINK_TTL_MS = 20 * 60 * 60 * 1000; // 土豆 deletes uploads after 24 hours
const LINK_LIMIT = 100;

function checkAbort(signal) {
    if (signal?.aborted) throw signal.reason || new DOMException("Aborted", "AbortError");
}

export async function decodeImage(blob) {
    if (typeof createImageBitmap === "function") {
        try {
            const image = await createImageBitmap(blob, { imageOrientation: "from-image" });
            return { image, width: image.width, height: image.height, dispose: () => image.close() };
        } catch {}
    }
    const url = URL.createObjectURL(blob);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        return {
            image, width: image.naturalWidth, height: image.naturalHeight,
            dispose: () => URL.revokeObjectURL(url),
        };
    } catch (error) {
        URL.revokeObjectURL(url);
        throw error;
    }
}

export async function encodeImage(image, width, height, quality) {
    const canvas = typeof OffscreenCanvas === "function"
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement("canvas"), { width, height });
    try {
        const context = canvas.getContext("2d");
        if (!context) throw new Error("无法创建参考图上传副本");
        context.drawImage(image, 0, 0, width, height);
        // WebP retains alpha; do not flatten transparent PNGs onto a JPEG background.
        if (canvas.convertToBlob) return await canvas.convertToBlob({ type: "image/webp", quality });
        return await new Promise((resolve, reject) => canvas.toBlob(
            blob => blob ? resolve(blob) : reject(new Error("参考图副本压缩失败")),
            "image/webp", quality,
        ));
    } finally {
        canvas.width = 0;
        canvas.height = 0;
    }
}

export function isTudouUploadUrl(value) {
    try {
        const url = new URL(String(value || ""));
        return url.protocol === "https:" && url.hostname === "img-cdn.ai-tudou.net";
    } catch {
        return false;
    }
}

async function readReferenceBlob(reference, options) {
    const source = reference.dataUrl || reference.url || "";
    let blob = reference.storageKey && options.readStoredBlob
        ? await options.readStoredBlob(reference.storageKey) : null;
    if (!blob) {
        const url = source || await options.readStoredUrl?.(reference.storageKey) || "";
        if (!url) throw new Error("参考图读取失败，请重新选择图片");
        const response = await (options.fetchImpl || fetch)(url, { signal: options.signal });
        if (!response.ok) throw new Error("参考图读取失败，请重新选择图片");
        blob = await response.blob();
    }
    checkAbort(options.signal);
    if (!blob?.size) throw new Error("参考图为空");
    return blob;
}

export async function readReferenceImageDimensions(blob) {
    if (typeof blob?.slice !== "function") return null;
    try {
        const buffer = await blob.slice(0, 262144).arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const view = new DataView(buffer);
        if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
            && bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52) {
            const width = view.getUint32(16, false);
            const height = view.getUint32(20, false);
            return width > 0 && height > 0 ? { width, height } : null;
        }
        if (bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38
            && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) {
            const width = view.getUint16(6, true);
            const height = view.getUint16(8, true);
            return width > 0 && height > 0 ? { width, height } : null;
        }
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

// The original if it is within maxBytes and maxEdge; otherwise the best-quality WebP copy that fits.
export async function fitTudouReference(blob, maxBytes, options = {}) {
    const { signal } = options;
    const type = String(blob.type || "").toLowerCase();
    const maxEdge = options.maxEdge || TUDOU_REFERENCE_MAX_EDGE;
    const dims = blob.size <= maxBytes ? await readReferenceImageDimensions(blob) : null;
    const oversizedEdge = Boolean(dims && Math.max(dims.width, dims.height) > maxEdge);
    if (blob.size <= maxBytes && KEEP_TYPES.includes(type) && !oversizedEdge) return blob;
    const decoded = await (options.decodeImage || decodeImage)(blob);
    try {
        const { width, height } = decoded;
        if (!(width > 0 && height > 0)) throw new Error("参考图尺寸无效");
        const encode = options.encodeImage || encodeImage;
        let scale = Math.min(1, maxEdge / Math.max(width, height));
        for (let step = 0; step < 12; step += 1) {
            const w = Math.max(1, Math.round(width * scale));
            const h = Math.max(1, Math.round(height * scale));
            for (const quality of QUALITIES) {
                checkAbort(signal);
                const copy = await encode(decoded.image, w, h, quality);
                if (copy?.size > 0 && copy.size <= maxBytes) return copy;
            }
            if (Math.max(w, h) <= 1024) break;
            scale *= 0.85;
        }
        throw new Error("参考图压缩后仍然太大，请换一张较小的图片；画布上的原图没有改动");
    } finally {
        decoded.dispose?.();
    }
}

// Links already uploaded this day are reused (memory + localStorage), so regenerating
// with the same reference does not upload it again.
const links = new Map();

function storedLinks() {
    try { return JSON.parse(globalThis.localStorage?.getItem(LINK_KEY) || "{}") || {}; } catch { return {}; }
}

function knownLink(key) {
    const entry = links.get(key) || storedLinks()[key];
    return entry && isTudouUploadUrl(entry.url) && Date.now() - Number(entry.at) < LINK_TTL_MS ? entry.url : "";
}

function rememberLink(key, url) {
    const entry = { url, at: Date.now() };
    links.set(key, entry);
    try {
        if (!globalThis.localStorage) return;
        const now = Date.now();
        const kept = Object.entries(storedLinks()).filter(([k, v]) => k !== key && now - Number(v?.at) < LINK_TTL_MS);
        kept.push([key, entry]);
        globalThis.localStorage.setItem(LINK_KEY, JSON.stringify(Object.fromEntries(kept.slice(-LINK_LIMIT))));
    } catch {}
}

async function contentKey(blob) {
    if (!globalThis.crypto?.subtle) return "";
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function uploadTudouReference(blob, options) {
    const key = await contentKey(blob).catch(() => "");
    const known = key && knownLink(key);
    if (known) return known;
    const controller = new AbortController();
    const abort = () => controller.abort(options.signal.reason);
    options.signal?.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(() => controller.abort(new Error("参考图上传超时，请重试")), UPLOAD_TIMEOUT_MS);
    try {
        const response = await (options.fetchImpl || fetch)("/api/account/tudou-upload", {
            method: "POST",
            headers: { "Content-Type": blob.type },
            body: blob,
            credentials: "same-origin",
            signal: controller.signal,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result?.error?.message || `参考图上传失败（${response.status}）`);
        if (!isTudouUploadUrl(result.url)) throw new Error("参考图上传后没有拿到有效链接");
        if (key) rememberLink(key, result.url);
        return result.url;
    } catch (error) {
        if (controller.signal.aborted) throw controller.signal.reason;
        throw error;
    } finally {
        clearTimeout(timeout);
        options.signal?.removeEventListener("abort", abort);
    }
}

// 土豆香蕉 3 on the Gemini-native endpoint (transparent background, layers, thinking) takes the
// pictures themselves (inlineData), not links. Google takes about 20 MB per request, so all the
// references together stay within 14 MB before base64 (which adds a third).
export const TUDOU_INLINE_TOTAL_MAX_BYTES = 14 * 1024 * 1024;

async function blobDataUrl(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:${blob.type || "image/png"};base64,${btoa(binary)}`;
}

// The references as data: URLs, each squeezed (a copy) into its share of the limit.
// options: as tudouReferenceSource.
export async function tudouInlineReferences(references, options = {}) {
    const each = Math.floor(TUDOU_INLINE_TOTAL_MAX_BYTES / Math.max(1, references.length));
    const out = [];
    for (const reference of references) {
        checkAbort(options.signal);
        options.onProgress?.({ stage: "preparing", progress: 2 });
        const original = await readReferenceBlob(reference, options);
        out.push(await blobDataUrl(await fitTudouReference(original, each, options)));
    }
    checkAbort(options.signal);
    return out;
}

// One reference for a 土豆 request: its 土豆 upload link.
// options: { signal, onProgress, readStoredBlob, readStoredUrl, fetchImpl }
export async function tudouReferenceSource(reference, options = {}) {
    checkAbort(options.signal);
    const source = reference.dataUrl || reference.url || "";
    if (isTudouUploadUrl(source)) return source;
    options.onProgress?.({ stage: "preparing", progress: 2 });
    const original = await readReferenceBlob(reference, options);
    const blob = await fitTudouReference(original, TUDOU_UPLOAD_MAX_BYTES, options);
    checkAbort(options.signal);
    options.onProgress?.({ stage: "uploading", progress: 3 });
    const url = await uploadTudouReference(blob, options);
    options.onProgress?.({ stage: "uploading", progress: 10 });
    return url;
}
