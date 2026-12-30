// 12-30 本机 MCP 接口：用户自己电脑上的 AI 工具（Codex、Claude Code、Cursor…）连这里操作老屋作坊的画布。
// - 只监听 127.0.0.1，默认关闭，要密码（Authorization: Bearer 或地址里 ?token=）
// - 带 Origin 头的请求（浏览器网页发的）一律拒绝，防止恶意网页偷偷调用
// - MCP「可流式 HTTP」的最简形式：POST /mcp 收 JSON-RPC，直接回 JSON（不用 SSE）
// 真正干活的是页面里的 mcp-bridge.js（__lwMcp）；生成前会在画布上弹确认框。
const http = require("http");
const fs = require("fs");
const crypto = require("crypto");

const DEFAULT_PORT = 17321;
const CONNECTED_FOR = 60 * 60 * 1000; // 1 小时内有过动静算「已连接」（这种连接方式 AI 工具退出时不一定会说一声）
const MAX_BODY = 60 * 1024 * 1024; // add_image 的 base64 可能比较大

const INSTRUCTIONS = [
    "这是老屋作坊（AI 画布）的本机接口，操作的是用户此刻在老屋作坊客户端里打开的画布。",
    "一般流程：get_canvas 看有哪些节点和能用的模型 → create_node 建生成节点（写好提示词、选模型和参数、连参考图）→ generate 发起生成（会在画布上弹确认框，用户点确认才扣费）→ wait_result 等结果 → get_image 看图，不满意就 update_node 改提示词再 generate。",
    "节点用名字称呼，如 图1、视频2、文本1、音频1，名字以 get_canvas 返回的为准。用户自己的图片可以用 add_image 放进画布当参考图。",
    "生成会花用户账号里的钱，只生成用户要的东西；失败会自动退款。",
].join("\n");

function createMcpServer({ version, callPage, listTools, onActivity, log }) {
    let server = null;
    let port = 0;
    let token = "";
    let clientName = "";
    // 已连接的 AI 工具：握手时发一个会话号（Mcp-Session-Id），之后的请求带着它；关掉时会发 DELETE。
    // 不带会话号的旧客户端按名字记。key → { name, lastSeen }
    const sessions = new Map();
    // 用户在「连接 AI 工具」里单独断开的工具（按握手时报的名字），它再来就拒绝，别的工具照常
    const blocked = new Set();
    const cutSessions = new Map(); // 断开时它用过的会话号 → 名字，带着旧会话号再来也认得出

    const seen = (key, name) => {
        const old = sessions.get(key);
        sessions.set(key, { name: name || old?.name || clientName, lastSeen: Date.now() });
    };
    const connected = () => {
        const now = Date.now(), byName = new Map();
        for (const [key, s] of sessions) {
            if (now - s.lastSeen > CONNECTED_FOR) { sessions.delete(key); continue; }
            const name = s.name || "AI 工具";
            if ((byName.get(name) || 0) < s.lastSeen) byName.set(name, s.lastSeen);
        }
        return [...byName].map(([name, lastSeen]) => ({ name, lastSeen })).sort((a, b) => b.lastSeen - a.lastSeen);
    };

    const reply = (res, status, body, headers = {}) => {
        const text = body == null ? "" : JSON.stringify(body);
        res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
        res.end(text);
    };
    const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

    function authorized(req, url) {
        const header = String(req.headers.authorization || "");
        const given = header.startsWith("Bearer ") ? header.slice(7).trim() : url.searchParams.get("token") || "";
        if (!token || given.length !== token.length) return false;
        return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(token));
    }

    async function handle(msg, session) {
        const { id, method, params } = msg || {};
        const isNotification = id === undefined || id === null;
        try {
            if (method === "initialize") {
                clientName = String(params?.clientInfo?.name || "");
                session.name = clientName;
                seen(session.key(), clientName);
                onActivity?.(clientName);
                return { jsonrpc: "2.0", id, result: {
                    protocolVersion: params?.protocolVersion || "2025-03-26",
                    capabilities: { tools: { listChanged: false } },
                    serverInfo: { name: "laowu-zuofang", title: "老屋作坊画布", version },
                    instructions: INSTRUCTIONS,
                } };
            }
            if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
            if (typeof method === "string" && method.startsWith("notifications/")) return null;
            if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: await listTools() } };
            if (method === "tools/call") {
                onActivity?.(sessions.get(session.key())?.name || clientName);
                const result = await callPage(String(params?.name || ""), params?.arguments || {}, sessions.get(session.key())?.name || clientName);
                return { jsonrpc: "2.0", id, result };
            }
            return isNotification ? null : rpcError(id, -32601, `不支持的方法 ${method}`);
        } catch (error) {
            log?.("error", "MCP 处理失败", method, error);
            return isNotification ? null : { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: error?.message || String(error) }], isError: true } };
        }
    }

    async function onRequest(req, res) {
        const url = new URL(req.url || "/", "http://127.0.0.1");
        // 浏览器里的网页发请求一定带 Origin；AI 工具不带。带了就拒绝（防 DNS 重绑定 / 恶意网页）
        if (req.headers.origin && req.headers.origin !== "null") return reply(res, 403, rpcError(null, -32000, "不接受网页发来的请求"));
        if (url.pathname !== "/mcp") return reply(res, 404, rpcError(null, -32000, "地址应为 /mcp"));
        if (!authorized(req, url)) return reply(res, 401, rpcError(null, -32001, "密码不对：请在老屋作坊「连接 AI 工具」里复制最新的配置"));
        if (req.method === "GET") return reply(res, 405, rpcError(null, -32000, "这里不提供事件流，请用 POST"), { Allow: "POST" });
        const sid = String(req.headers["mcp-session-id"] || "");
        if (req.method === "DELETE") {
            if (sid && sessions.delete(sid)) onActivity?.("");
            return reply(res, 200, {});
        }
        if (req.method !== "POST") return reply(res, 405, rpcError(null, -32000, "只接受 POST"), { Allow: "POST" });

        let size = 0;
        const chunks = [];
        req.on("data", (c) => {
            size += c.length;
            if (size > MAX_BODY) { req.destroy(); return; }
            chunks.push(c);
        });
        req.on("end", async () => {
            let body;
            try { body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "null"); }
            catch { return reply(res, 400, rpcError(null, -32700, "JSON 格式不对")); }
            // 握手时发新的会话号；之后带会话号的请求刷新「最近动静」
            const msgs = Array.isArray(body) ? body : [body];
            const initMsg = msgs.find((m) => m && m.method === "initialize");
            const isInit = Boolean(initMsg);
            const who = isInit ? String(initMsg.params?.clientInfo?.name || "") : sessions.get(sid)?.name || cutSessions.get(sid) || "";
            if (who && blocked.has(who)) {
                if (sid) sessions.delete(sid);
                return reply(res, 403, rpcError(initMsg?.id ?? null, -32002, "已在老屋作坊里断开了这个工具。要再用，请在老屋作坊「连接 AI 工具」窗口里点「恢复」"));
            }
            const session = { id: isInit ? crypto.randomUUID() : sid, name: "" };
            session.key = () => session.id || `name:${clientName}`;
            if (!isInit) {
                const before = sessions.has(session.key());
                seen(session.key());
                if (!before) onActivity?.(clientName);
            }
            const headers = session.id ? { "Mcp-Session-Id": session.id } : {};
            if (Array.isArray(body)) {
                const out = (await Promise.all(body.map((m) => handle(m, session)))).filter(Boolean);
                return out.length ? reply(res, 200, out, headers) : reply(res, 202, null, headers);
            }
            const out = await handle(body, session);
            return out ? reply(res, 200, out, headers) : reply(res, 202, null, headers);
        });
    }

    function start(newToken, preferredPort = DEFAULT_PORT) {
        token = newToken;
        if (server) return Promise.resolve(port);
        return new Promise((resolve, reject) => {
            let tryPort = preferredPort;
            const attempt = () => {
                const s = http.createServer((req, res) => { onRequest(req, res).catch((e) => { log?.("error", "MCP 请求出错", e); try { reply(res, 500, rpcError(null, -32603, "内部错误")); } catch {} }); });
                s.requestTimeout = 0; // generate 要等用户点确认，wait_result 要等出图，可能很久
                s.headersTimeout = 60000;
                s.once("error", (e) => {
                    if (e.code === "EADDRINUSE" && tryPort < preferredPort + 20) { tryPort += 1; attempt(); }
                    else reject(e);
                });
                s.listen(tryPort, "127.0.0.1", () => { server = s; port = tryPort; resolve(port); });
            };
            attempt();
        });
    }

    function stop() {
        if (!server) return;
        server.close();
        server.closeAllConnections?.();
        server = null;
        port = 0;
        sessions.clear();
    }

    // 断开某个工具：去掉它的会话，以后它的请求都拒绝；恢复就从名单里拿掉
    function disconnect(name) {
        blocked.add(name);
        for (const [key, s] of sessions) {
            if (s.name !== name) continue;
            sessions.delete(key);
            if (!key.startsWith("name:")) cutSessions.set(key, name);
        }
    }
    function allow(name) {
        blocked.delete(name);
        for (const [key, n] of cutSessions) if (n === name) cutSessions.delete(key);
    }

    return {
        start,
        disconnect,
        allow,
        setBlocked: (names) => { blocked.clear(); (names || []).forEach((n) => blocked.add(String(n))); },
        stop,
        setToken: (t) => { token = t; },
        status: () => ({ running: Boolean(server), port, client: clientName, clients: connected(), blocked: [...blocked] }),
    };
}

// add_image 给了本机路径时，客户端这边先把文件读成 base64 再交给页面
function readImageForPage(args) {
    if (!args || !args.path || args.data_base64) return args;
    const file = String(args.path);
    const stat = fs.statSync(file);
    if (!stat.isFile()) throw new Error(`${file} 不是文件`);
    if (stat.size > 40 * 1024 * 1024) throw new Error("图片超过 40 MB");
    const ext = file.toLowerCase().split(".").pop();
    const mime = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", bmp: "image/bmp" }[ext];
    if (!mime) throw new Error("只支持 png / jpg / webp / gif / bmp 图片");
    return { ...args, data_base64: fs.readFileSync(file).toString("base64"), mime_type: args.mime_type || mime, name: args.name || file.split(/[\\/]/).pop(), path: undefined };
}

module.exports = { createMcpServer, readImageForPage, DEFAULT_PORT };
