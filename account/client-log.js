// Canvas health reports from the browser (canvas-health.js): errors, high memory, and pages
// that ended without closing normally (a crashed tab). They only go to the server log
// (journalctl -u laowu | grep client-log), to find out why the canvas breaks after long use.

import { AccountError } from "./service.js";

export const CLIENT_LOG_MAX_BYTES = 8 * 1024;
const PER_HOUR = 30;
// "video-download": a finished Mart video the server would not fetch (host not on the list).
// "storage-write" / "image-cache": a picture or video that could not be kept in browser storage.
// "doodle-blank" / "doodle-blank-retry": the 涂鸦 editor canvas came out empty (canvas-doodle.js).
// "crash": the page's error screen caught a render error (canvas-health.js, with what the user last clicked).
// "desktop-update": 桌面版检查 / 下载更新出错（desktop/main.js，12-30 Windows 一直没收到更新又看不到原因）。
const KINDS = new Set(["error", "rejection", "memory", "unclean-exit", "stall", "video-download", "storage-write", "image-cache", "doodle-blank", "doodle-blank-retry", "crash", "desktop-update"]);
const recent = new Map();

// Keeps only plain short values: no nested objects beyond one level, strings cut to 600 chars.
export function cleanClientLog(input) {
    const kind = String(input?.kind || "");
    if (!KINDS.has(kind)) throw new AccountError(400, "bad_kind", "日志类型不正确");
    const out = { kind };
    const clean = (value, depth) => {
        if (value == null || typeof value === "boolean") return value;
        if (typeof value === "number") return Number.isFinite(value) ? value : null;
        if (typeof value === "string") return value.slice(0, 600);
        if (depth > 0 && typeof value === "object" && !Array.isArray(value)) {
            const obj = {};
            for (const [k, v] of Object.entries(value).slice(0, 30)) obj[String(k).slice(0, 40)] = clean(v, depth - 1);
            return obj;
        }
        return undefined;
    };
    for (const [k, v] of Object.entries(input || {}).slice(0, 30)) {
        if (k === "kind") continue;
        const value = clean(v, 1);
        if (value !== undefined) out[String(k).slice(0, 40)] = value;
    }
    return out;
}

// At most PER_HOUR reports per user per hour; extra ones are dropped quietly.
export function allowClientLog(userId, now = Date.now()) {
    const list = (recent.get(userId) || []).filter((t) => now - t < 3600_000);
    if (list.length >= PER_HOUR) {
        recent.set(userId, list);
        return false;
    }
    list.push(now);
    recent.set(userId, list);
    return true;
}

export async function recordClientLog(user, request, log = console.warn) {
    const text = await request.text();
    if (text.length > CLIENT_LOG_MAX_BYTES) throw new AccountError(413, "too_large", "日志太长");
    let input;
    try { input = JSON.parse(text || "{}"); } catch { throw new AccountError(400, "bad_json", "请求格式不正确"); }
    const entry = cleanClientLog(input);
    if (allowClientLog(user.id)) log(`[client-log] user=${user.id} ${JSON.stringify(entry)}`);
    return { ok: true };
}
