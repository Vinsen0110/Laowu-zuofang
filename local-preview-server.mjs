import { createReadStream, promises as fs } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fetchApiMartResultAudio, fetchApiMartResultImage, fetchApiMartResultVideo } from "./apimart-result-image.js";
import { handleAccountRequest } from "./account/http.js";

const root = resolve(process.cwd());
const host = process.env.HOST || "127.0.0.1";
// Behind Caddy on the server: trust its X-Forwarded-* headers for the public URL.
const trustProxy = process.env.TRUST_PROXY === "1";
const port = Number(process.env.PORT || 4173);
// 桌面版安装包和更新文件放在代码目录外面（git 不管），默认是代码目录旁边的 laowu-desktop。
const desktopDir = resolve(process.env.LW_DESKTOP_DIR || resolve(root, "..", "laowu-desktop"));

const mimeTypes = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".ico": "image/x-icon",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
};

function sendJson(response, status, message) {
    response.writeHead(status, {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8",
    });
    response.end(JSON.stringify({ error: { message } }));
}

function errorDetails(error) {
    if (!(error instanceof Error)) return String(error);
    const cause = error.cause instanceof Error
        ? `; cause=${error.cause.name}: ${error.cause.message}${error.cause.code ? ` (${error.cause.code})` : ""}`
        : "";
    return `${error.name}: ${error.message}${cause}`;
}

async function readRequestBody(request, maxBytes = 8 * 1024 * 1024) {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
        const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += value.byteLength;
        if (bytes > maxBytes) throw new Error("Request body is too large");
        chunks.push(value);
    }
    return Buffer.concat(chunks);
}

// Result pictures only: anything else (an HTML page, an SVG with script in it) would run with
// this site's own origin and the signed-in user's session when opened as a link.
const RESULT_IMAGE_TYPES = /^image\/(?:png|jpe?g|webp|gif|avif)\b/i;
const RESULT_VIDEO_TYPES = /^(?:video\/|application\/octet-stream\b)/i;
const RESULT_AUDIO_TYPES = /^(?:audio\/|application\/octet-stream\b|text\/plain\b|application\/(?:x-subrip|jsonl|x-ndjson)\b)/i;

async function pipeFetchResponse(upstream, response, extraHeaders = {}, allowedTypes = null) {
    if (allowedTypes && upstream.ok && !allowedTypes.test(String(upstream.headers.get("content-type") || ""))) {
        await upstream.body?.cancel().catch(() => {});
        sendJson(response, 502, allowedTypes === RESULT_VIDEO_TYPES ? "视频加载失败" : allowedTypes === RESULT_AUDIO_TYPES ? "音频加载失败" : "图片加载失败");
        return;
    }
    response.statusCode = upstream.status;
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.statusMessage = upstream.statusText;
    response.setHeader("Cache-Control", "no-store");
    for (const name of ["content-type", "retry-after", "x-oneapi-request-id", "x-request-id"]) {
        const value = upstream.headers.get(name);
        if (value) response.setHeader(name, value);
    }
    for (const [name, value] of Object.entries(extraHeaders)) response.setHeader(name, value);
    if (!upstream.body) {
        response.end();
        return;
    }
    await pipeline(Readable.fromWeb(upstream.body), response);
}

async function proxyTudouImage(response, requestUrl) {
    try {
        const target = new URL(requestUrl.searchParams.get("url") || "");
        // 土豆 GPT 2.6 results are on Cloudflare R2 (pub-<32 hex>.r2.dev/image-hub/…), which
        // mainland browsers cannot reach.
        const r2Result = /^pub-[0-9a-f]{32}\.r2\.dev$/.test(target.hostname) && target.pathname.startsWith("/image-hub/");
        const allowedHost = target.hostname === "ai-tudou.net" || target.hostname.endsWith(".ai-tudou.net") || r2Result;
        if (target.protocol !== "https:" || !allowedHost || target.hostname === "api.ai-tudou.net") {
            sendJson(response, 400, "不支持的图片地址");
            return;
        }
        const upstream = await fetch(target, {
            headers: { Accept: "image/*", "Accept-Encoding": "identity" },
            redirect: "follow",
        });
        // A result link always points at the same picture. The canvas reads it up to three times
        // (size, display, local copy); letting the browser keep it means it crosses the slow
        // Hong Kong → mainland line once instead of three times.
        const cache = upstream.ok ? { "Cache-Control": "private, max-age=86400, immutable" } : {};
        await pipeFetchResponse(upstream, response, { "X-Tudou-Image-Proxy": "local-node-stream", ...cache }, RESULT_IMAGE_TYPES);
    } catch (error) {
        console.error("Tudou image proxy failed:", errorDetails(error));
        if (!response.headersSent) sendJson(response, 502, "图片加载失败");
        else response.destroy(error);
    }
}

async function proxyApiMartImage(response, requestUrl) {
    try {
        const upstream = await fetchApiMartResultImage(requestUrl.searchParams.get("url"));
        await pipeFetchResponse(upstream, response, { "X-APIMart-Image-Proxy": "local-node-stream" }, RESULT_IMAGE_TYPES);
    } catch (error) {
        console.error("APIMart image proxy failed:", errorDetails(error));
        if (!response.headersSent) sendJson(response, 502, "图片加载失败");
        else response.destroy(error);
    }
}

async function proxyApiMartVideo(request, response, requestUrl) {
    const abort = new AbortController();
    response.on("close", () => { if (!response.writableFinished) abort.abort(); });
    try {
        const upstream = await fetchApiMartResultVideo(requestUrl.searchParams.get("url"), { signal: abort.signal });
        await pipeFetchResponse(upstream, response, { "X-APIMart-Video-Proxy": "local-node-stream" }, RESULT_VIDEO_TYPES);
    } catch (error) {
        if (abort.signal.aborted) return;
        let host = "";
        try { host = new URL(requestUrl.searchParams.get("url") || "").hostname; } catch {}
        console.error(`APIMart video proxy failed (host ${host || "?"}):`, errorDetails(error));
        if (!response.headersSent) sendJson(response, 502, "视频加载失败");
        else response.destroy(error);
    }
}

async function proxyApiMartAudio(response, requestUrl) {
    const abort = new AbortController();
    response.on("close", () => { if (!response.writableFinished) abort.abort(); });
    try {
        const upstream = await fetchApiMartResultAudio(requestUrl.searchParams.get("url"), { signal: abort.signal });
        await pipeFetchResponse(upstream, response, { "X-APIMart-Audio-Proxy": "local-node-stream" }, RESULT_AUDIO_TYPES);
    } catch (error) {
        if (abort.signal.aborted) return;
        let host = "";
        try { host = new URL(requestUrl.searchParams.get("url") || "").hostname; } catch {}
        console.error(`APIMart audio proxy failed (host ${host || "?"}):`, errorDetails(error));
        if (!response.headersSent) sendJson(response, 502, "音频加载失败");
        else response.destroy(error);
    }
}

async function serveAccountApi(request, response, requestUrl) {
    const method = request.method?.toUpperCase() || "GET";
    const headers = new Headers();
    for (const [name, value] of Object.entries(request.headers)) {
        if (typeof value === "string") headers.set(name, value);
    }
    // Generation requests carry prompts and reference images; everything else is small.
    const isRelay = requestUrl.pathname === "/api/account/relay";
    const isTudouUpload = requestUrl.pathname === "/api/account/tudou-upload";
    const maxBytes = isRelay ? 40 * 1024 * 1024 : isTudouUpload ? 15 * 1024 * 1024 + 1 : 64 * 1024;
    const body = method === "GET" || method === "HEAD" ? undefined : await readRequestBody(request, maxBytes);
    const abort = new AbortController();
    response.on("close", () => { if (!response.writableFinished) abort.abort(); });
    const webResponse = await handleAccountRequest(new Request(requestUrl, { method, headers, body, signal: abort.signal }));
    const outHeaders = {};
    webResponse.headers.forEach((value, name) => { outHeaders[name] = value; });
    response.writeHead(webResponse.status, outHeaders);
    // Stream, so long generations (SSE) reach the browser as they arrive.
    if (!webResponse.body) { response.end(); return; }
    await pipeline(Readable.fromWeb(webResponse.body), response);
}

// /desktop/ 下是桌面版的安装包和 latest*.yml（软件靠它检查更新）。支持断点续传。
async function serveDesktopRelease(request, response, requestUrl) {
    let name;
    try {
        name = decodeURIComponent(requestUrl.pathname.slice("/desktop/".length));
    } catch {
        sendJson(response, 400, "Invalid URL");
        return;
    }
    // .asar + app-update.json 是小更新（12-30：只换客户端自己的代码，约 2 MB）
    if (!/^[\w.-]+\.(?:dmg|zip|exe|yml|blockmap|asar)$/.test(name) && name !== "app-update.json") {
        sendJson(response, 404, "Not found");
        return;
    }
    const filePath = resolve(desktopDir, name);
    let info;
    try {
        info = await fs.stat(filePath);
        if (!info.isFile()) throw new Error("Not a file");
    } catch {
        sendJson(response, 404, "Not found");
        return;
    }
    const isManifest = name.endsWith(".yml") || name.endsWith(".json");
    const headers = {
        "Accept-Ranges": "bytes",
        // yml / app-update.json 一定要拿最新的，安装包名字带版本号可以缓存
        "Cache-Control": isManifest ? "no-store" : "public, max-age=86400",
        "Content-Type": name.endsWith(".yml") ? "text/yaml; charset=utf-8" : name.endsWith(".json") ? "application/json; charset=utf-8" : "application/octet-stream",
    };
    if (!isManifest) headers["Content-Disposition"] = `attachment; filename="${name}"`;
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range || "");
    let start = 0;
    let end = info.size - 1;
    let status = 200;
    if (range && (range[1] || range[2])) {
        if (range[1]) {
            start = Number(range[1]);
            if (range[2]) end = Math.min(Number(range[2]), end);
        } else {
            start = Math.max(0, info.size - Number(range[2]));
        }
        if (start > end) {
            response.writeHead(416, { "Content-Range": `bytes */${info.size}` });
            response.end();
            return;
        }
        status = 206;
        headers["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
    }
    headers["Content-Length"] = end - start + 1;
    response.writeHead(status, headers);
    if (request.method === "HEAD") response.end();
    else await pipeline(createReadStream(filePath, { start, end }), response);
}

async function serveStatic(request, response, requestUrl) {
    let pathname;
    try {
        pathname = decodeURIComponent(requestUrl.pathname);
    } catch {
        sendJson(response, 400, "Invalid URL");
        return;
    }

    const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    if (/^(?:\.|node_modules\/|tests\/|deploy\/|desktop(?:\/|$)|account\/(?!describe\.js$)|account$|api(?:\/|$)|docs(?:\/|$)|local-preview-server\.mjs$|package(?:-lock)?\.json$|[^/]*\.md$|\.local-data)/.test(relativePath) || relativePath.includes("/.")) {
        sendJson(response, 404, "Not found");
        return;
    }
    const isIconAsset = pathname === "/icons" || pathname.startsWith("/icons/");
    let filePath = resolve(root, relativePath);
    if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) {
        sendJson(response, 403, "Forbidden");
        return;
    }

    try {
        const info = await fs.stat(filePath);
        if (!info.isFile()) throw new Error("Not a file");
    } catch {
        filePath = resolve(root, "index.html");
    }

    const info = await fs.stat(filePath);
    // index.html is never cached; versioned files (?v=… or /assets/) are cached for good.
    const isHtml = extname(filePath).toLowerCase() === ".html";
    const versioned = requestUrl.searchParams.has("v") || pathname.startsWith("/assets/");
    response.writeHead(200, {
        "Cache-Control": isHtml
            ? "no-store"
            : isIconAsset || versioned
            ? "public, max-age=31536000, immutable"
            : "public, max-age=300",
        "Content-Length": info.size,
        "Content-Type": mimeTypes[extname(filePath).toLowerCase()] || "application/octet-stream",
    });
    if (request.method === "HEAD") response.end();
    else await pipeline(createReadStream(filePath), response);
}

const server = createServer(async (request, response) => {
    const proto = trustProxy && request.headers["x-forwarded-proto"] === "https" ? "https" : "http";
    try {
        // Inside the try: "//" and the like are not valid URLs, and an error thrown out of this
        // async handler would end the whole process.
        let requestUrl;
        try {
            requestUrl = new URL(request.url || "/", `${proto}://${request.headers.host || `${host}:${port}`}`);
        } catch {
            sendJson(response, 400, "Invalid URL");
            return;
        }
        if (requestUrl.pathname === "/api/account" || requestUrl.pathname.startsWith("/api/account/")) {
            await serveAccountApi(request, response, requestUrl);
        } else if (requestUrl.pathname === "/api/tudou-image") {
            await proxyTudouImage(response, requestUrl);
        } else if (requestUrl.pathname === "/api/apimart-image") {
            await proxyApiMartImage(response, requestUrl);
        } else if (requestUrl.pathname === "/api/apimart-video") {
            await proxyApiMartVideo(request, response, requestUrl);
        } else if (requestUrl.pathname === "/api/apimart-audio") {
            await proxyApiMartAudio(response, requestUrl);
        } else if (requestUrl.pathname.startsWith("/desktop/")) {
            await serveDesktopRelease(request, response, requestUrl);
        } else {
            await serveStatic(request, response, requestUrl);
        }
    } catch (error) {
        console.error("Local preview request failed:", errorDetails(error));
        if (!response.headersSent) sendJson(response, 500, "请求失败，请稍后重试");
        else response.destroy(error);
    }
});

// One bad request must never take the site down for everyone else.
process.on("unhandledRejection", (reason) => {
    console.error("Unhandled rejection:", errorDetails(reason));
});

server.listen(port, host, () => {
    console.log(`老屋作坊: http://${host}:${port}/`);
});
