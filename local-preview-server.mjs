import { createReadStream, promises as fs } from "node:fs";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fetchApiMartResultImage, fetchApiMartResultVideo } from "./apimart-result-image.js";
import { inlineTudouGeminiReferences, isTudouGeminiImageTarget } from "./tudou-reference-images.js";
import { handleAccountRequest } from "./account/http.js";
import { getCos } from "./account/cos.js";
import { deliveryCos, tudouGeminiAnswer } from "./account/tudou-cos.js";
import { getDatabase } from "./account/db.js";

const root = resolve(process.cwd());
const host = process.env.HOST || "127.0.0.1";
// Behind Caddy on the server: trust its X-Forwarded-* headers for the public URL.
const trustProxy = process.env.TRUST_PROXY === "1";
const port = Number(process.env.PORT || 4173);
const tudouOrigin = "https://api.ai-tudou.net";
const allowedTudouPath = /^\/(?:images|tasks|v1|v1beta)(?:\/|$)/;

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

function requestHeaders(request) {
    const headers = new Headers({
        Accept: request.headers.accept || "application/json",
        "Accept-Encoding": "identity",
        Authorization: request.headers.authorization,
    });
    if (request.headers["content-type"]) {
        headers.set("Content-Type", request.headers["content-type"]);
    }
    return headers;
}

async function readRequestBody(request, maxBytes = 8 * 1024 * 1024) {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
        const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += value.byteLength;
        if (bytes > maxBytes) throw new Error("Tudou proxy request body is too large");
        chunks.push(value);
    }
    return Buffer.concat(chunks);
}

async function pipeFetchResponse(upstream, response, extraHeaders = {}) {
    response.statusCode = upstream.status;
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

function sseData(value) {
    return `data: ${JSON.stringify(value)}\n\n`;
}

// 土豆 results reach mainland users from this Hong Kong server at a few dozen KB/s
// (2026-11-25: a 2K picture made in 33 s took another 88 s to download). When the
// admin chose "腾讯云 COS", pictures go out from the Guangzhou bucket instead
// (account/tudou-cos.js). "直连平台", no COS settings, or any COS error: as before.
async function resultCos() {
    try {
        return deliveryCos(await getCos(await getDatabase()));
    } catch {
        return null;
    }
}

async function proxyTudouGeminiStream(request, response, target, headers, payload, controller) {
    let closed = false;
    const heartbeat = setInterval(() => {
        if (!closed && !response.writableEnded) response.write(": tudou-proxy\n\n");
    }, 5_000);
    response.writeHead(200, {
        "Cache-Control": "no-store",
        "Content-Type": "text/event-stream; charset=utf-8",
        "X-Accel-Buffering": "no",
        "X-Tudou-Proxy": "local-node-stream",
        "X-Tudou-References-Inlined": "pending",
    });
    response.write(": tudou-proxy\n\n");

    try {
        const normalized = await inlineTudouGeminiReferences(target, payload, {
            signal: controller.signal,
        });
        const upstream = await fetch(target, {
            method: "POST",
            headers,
            body: JSON.stringify(normalized.payload),
            redirect: "manual",
            signal: controller.signal,
        });
        const cos = upstream.ok && upstream.body ? await resultCos() : null;
        if (cos) {
            // Collect the picture here, put it on COS, then send one frame carrying the link.
            // The heartbeat keeps running meanwhile; each write is a whole frame.
            const answer = await tudouGeminiAnswer(await upstream.text(), cos, {
                signal: controller.signal,
                onError: (error) => console.error("Tudou result to COS failed, sending it from this server:", errorDetails(error)),
            });
            clearInterval(heartbeat);
            if (!closed && !response.writableEnded) response.write(answer);
            return;
        }
        // Once upstream bytes start flowing, comments must never split an SSE frame.
        clearInterval(heartbeat);
        if (!upstream.ok) {
            const raw = await upstream.text();
            let message = raw || `Tudou request failed (${upstream.status})`;
            try {
                const parsed = JSON.parse(raw);
                message = parsed?.error?.message || parsed?.message || message;
            } catch {
                // Keep the upstream text when it is not JSON.
            }
            response.write(sseData({ error: { message } }));
            return;
        }

        if (!String(upstream.headers.get("content-type") || "").includes("text/event-stream")) {
            const raw = await upstream.text();
            try {
                response.write(sseData(JSON.parse(raw)));
            } catch {
                response.write(sseData({ error: { message: raw || "Tudou returned an empty response" } }));
            }
            return;
        }

        if (!upstream.body) {
            response.write(sseData({ error: { message: "Tudou stream returned no body" } }));
            return;
        }
        const reader = upstream.body.getReader();
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!closed && !response.writableEnded && value) response.write(Buffer.from(value));
        }
    } catch (error) {
        if (!controller.signal.aborted && !closed && !response.writableEnded) {
            console.error("Tudou streaming proxy request failed:", errorDetails(error));
            response.write(sseData({ error: { message: errorDetails(error) } }));
        }
    } finally {
        closed = true;
        clearInterval(heartbeat);
        if (!response.writableEnded) response.end();
    }
}

async function proxyTudouApi(request, response, requestUrl) {
    const method = request.method?.toUpperCase() || "GET";
    if (!["GET", "HEAD", "OPTIONS", "POST"].includes(method)) {
        sendJson(response, 405, "Method Not Allowed");
        return;
    }
    if (method === "OPTIONS") {
        response.writeHead(204, { Allow: "GET, HEAD, OPTIONS, POST" });
        response.end();
        return;
    }

    const path = requestUrl.pathname.slice("/api/tudou".length) || "/";
    if (!allowedTudouPath.test(path) || path.split(/[\\/]/).includes("..")) {
        sendJson(response, 404, "Unsupported Tudou API path");
        return;
    }
    if (!request.headers.authorization) {
        sendJson(response, 401, "Missing Authorization header");
        return;
    }

    const target = new URL(path, tudouOrigin);
    requestUrl.searchParams.forEach((value, key) => target.searchParams.append(key, value));
    const controller = new AbortController();
    request.on("aborted", () => controller.abort());
    response.on("close", () => {
        if (!response.writableEnded) controller.abort();
    });

    try {
        const headers = requestHeaders(request);
        const isGeminiImageRequest = method === "POST"
            && isTudouGeminiImageTarget(target)
            && String(request.headers["content-type"] || "").includes("application/json");
        if (isGeminiImageRequest) {
            // Nano Banana references are inline (up to 14 MB of images, a third more as base64).
            const payload = JSON.parse((await readRequestBody(request, 24 * 1024 * 1024)).toString("utf8"));
            await proxyTudouGeminiStream(request, response, target, headers, payload, controller);
            return;
        }

        let body;
        if (method !== "GET" && method !== "HEAD") {
            body = request;
        }
        const upstream = await fetch(target, {
            method,
            headers,
            body,
            duplex: body === request ? "half" : undefined,
            redirect: "manual",
            signal: controller.signal,
        });
        await pipeFetchResponse(upstream, response, {
            "X-Tudou-Proxy": "local-node-stream",
            "X-Tudou-References-Inlined": "0",
        });
    } catch (error) {
        if (controller.signal.aborted) return;
        console.error("Tudou API proxy failed:", errorDetails(error));
        if (!response.headersSent) sendJson(response, 502, "Tudou API connection failed");
        else response.destroy(error);
    }
}

async function proxyTudouImage(response, requestUrl) {
    try {
        const target = new URL(requestUrl.searchParams.get("url") || "");
        // 土豆 GPT 2.6 results are on Cloudflare R2 (pub-<32 hex>.r2.dev/image-hub/…), which
        // mainland browsers cannot reach.
        const r2Result = /^pub-[0-9a-f]{32}\.r2\.dev$/.test(target.hostname) && target.pathname.startsWith("/image-hub/");
        const allowedHost = target.hostname === "ai-tudou.net" || target.hostname.endsWith(".ai-tudou.net") || r2Result;
        if (target.protocol !== "https:" || !allowedHost || target.hostname === "api.ai-tudou.net") {
            sendJson(response, 400, "Unsupported Tudou image URL");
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
        await pipeFetchResponse(upstream, response, { "X-Tudou-Image-Proxy": "local-node-stream", ...cache });
    } catch (error) {
        console.error("Tudou image proxy failed:", errorDetails(error));
        if (!response.headersSent) sendJson(response, 502, "Tudou image connection failed");
        else response.destroy(error);
    }
}

async function proxyApiMartImage(response, requestUrl) {
    try {
        const upstream = await fetchApiMartResultImage(requestUrl.searchParams.get("url"));
        await pipeFetchResponse(upstream, response, { "X-APIMart-Image-Proxy": "local-node-stream" });
    } catch (error) {
        console.error("APIMart image proxy failed:", errorDetails(error));
        if (!response.headersSent) sendJson(response, 502, "APIMart image connection failed");
        else response.destroy(error);
    }
}

async function proxyApiMartVideo(request, response, requestUrl) {
    const abort = new AbortController();
    response.on("close", () => { if (!response.writableFinished) abort.abort(); });
    try {
        const upstream = await fetchApiMartResultVideo(requestUrl.searchParams.get("url"), { signal: abort.signal });
        await pipeFetchResponse(upstream, response, { "X-APIMart-Video-Proxy": "local-node-stream" });
    } catch (error) {
        if (abort.signal.aborted) return;
        let host = "";
        try { host = new URL(requestUrl.searchParams.get("url") || "").hostname; } catch {}
        console.error(`APIMart video proxy failed (host ${host || "?"}):`, errorDetails(error));
        if (!response.headersSent) sendJson(response, 502, "APIMart video connection failed");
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

async function serveStatic(request, response, requestUrl) {
    let pathname;
    try {
        pathname = decodeURIComponent(requestUrl.pathname);
    } catch {
        sendJson(response, 400, "Invalid URL");
        return;
    }

    const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    if (/^(?:\.|node_modules\/|tests\/|deploy\/|account\/(?!describe\.js$)|account$|api(?:\/|$)|docs(?:\/|$)|local-preview-server\.mjs$|package(?:-lock)?\.json$|HANDOFF\.md$|README\.md$|vercel\.json$|\.local-data)/.test(relativePath) || relativePath.includes("/.")) {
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
    const requestUrl = new URL(request.url || "/", `${proto}://${request.headers.host || `${host}:${port}`}`);
    try {
        if (requestUrl.pathname === "/api/account" || requestUrl.pathname.startsWith("/api/account/")) {
            await serveAccountApi(request, response, requestUrl);
        } else if (requestUrl.pathname.startsWith("/api/tudou/")) {
            await proxyTudouApi(request, response, requestUrl);
        } else if (requestUrl.pathname === "/api/tudou-image") {
            await proxyTudouImage(response, requestUrl);
        } else if (requestUrl.pathname === "/api/apimart-image") {
            await proxyApiMartImage(response, requestUrl);
        } else if (requestUrl.pathname === "/api/apimart-video") {
            await proxyApiMartVideo(request, response, requestUrl);
        } else {
            await serveStatic(request, response, requestUrl);
        }
    } catch (error) {
        console.error("Local preview request failed:", errorDetails(error));
        if (!response.headersSent) sendJson(response, 500, "Local preview request failed");
        else response.destroy(error);
    }
});

server.listen(port, host, () => {
    console.log(`Local preview with Tudou streaming proxy: http://${host}:${port}/`);
});
