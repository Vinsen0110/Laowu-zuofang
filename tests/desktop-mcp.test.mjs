import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
const { createMcpServer } = require("../desktop/mcp-server.js");

// 12-30 客户端本机 MCP 接口：用户的 Codex / Claude Code 连它操作画布
async function startServer() {
    const calls = [];
    const server = createMcpServer({
        version: "test",
        callPage: async (name, args, client) => { calls.push({ name, args, client }); return { content: [{ type: "text", text: `ok:${name}` }] }; },
        listTools: async () => [{ name: "get_canvas", description: "看画布", inputSchema: { type: "object", properties: {} } }],
    });
    const token = "test-token-1234567890";
    const port = await server.start(token, 27000 + Math.floor(Math.random() * 2000));
    const url = `http://127.0.0.1:${port}/mcp`;
    const post = (body, { auth = token, query = "", headers = {} } = {}) => fetch(url + query, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...headers },
        body: JSON.stringify(body),
    });
    return { server, url, token, post, calls };
}

test("没密码、密码不对、网页发来的请求（带 Origin）都拒绝", async () => {
    const s = await startServer();
    try {
        const body = { jsonrpc: "2.0", id: 1, method: "ping" };
        assert.equal((await s.post(body, { auth: "" })).status, 401);
        assert.equal((await s.post(body, { auth: "wrong-token-1234567890" })).status, 401);
        assert.equal((await s.post(body, { headers: { Origin: "https://evil.example" } })).status, 403);
        assert.equal((await fetch(s.url.replace("/mcp", "/other"), { method: "POST", headers: { Authorization: `Bearer ${s.token}` }, body: "{}" })).status, 404);
        // 地址里带 ?token= 也行（配置只要贴一个地址）
        assert.equal((await s.post(body, { auth: "", query: `?token=${s.token}` })).status, 200);
    } finally { s.server.stop(); }
});

test("握手、列工具、调工具都通；通知回 202；记住是哪个 AI 工具", async () => {
    const s = await startServer();
    try {
        const init = await (await s.post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "codex-mcp-client" }, capabilities: {} } })).json();
        assert.equal(init.result.protocolVersion, "2025-06-18");
        assert.equal(init.result.serverInfo.name, "laowu-zuofang");
        assert.ok(init.result.capabilities.tools);
        assert.match(init.result.instructions, /generate/);
        assert.equal((await s.post({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
        const list = await (await s.post({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
        assert.equal(list.result.tools[0].name, "get_canvas");
        const call = await (await s.post({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_canvas", arguments: {} } })).json();
        assert.equal(call.result.content[0].text, "ok:get_canvas");
        assert.deepEqual(s.calls[0], { name: "get_canvas", args: {}, client: "codex-mcp-client" });
        assert.equal(s.server.status().client, "codex-mcp-client");
        const bad = await (await s.post({ jsonrpc: "2.0", id: 4, method: "nope" })).json();
        assert.equal(bad.error.code, -32601);
    } finally { s.server.stop(); }
});

test("只监听本机；端口被占用时自动换下一个", async () => {
    const a = await startServer();
    try {
        const port = a.server.status().port;
        const b = createMcpServer({ version: "t", callPage: async () => ({}), listTools: async () => [] });
        const got = await b.start("x".repeat(20), port);
        assert.ok(got > port);
        b.stop();
        const src = await readFile(new URL("../desktop/mcp-server.js", import.meta.url), "utf8");
        assert.match(src, /s\.listen\(tryPort, "127\.0\.0\.1"/);
    } finally { a.server.stop(); }
});

test("画布这边：生成前弹确认框（用户选的方案 A），只在客户端里生效；客户端默认关闭", async () => {
    const bridge = await readFile(new URL("../mcp-bridge.js", import.meta.url), "utf8");
    assert.match(bridge, /if \(!window\.lwDesktop\) return;/);
    // 没登录 / 没打开工程（登录页、欢迎页盖着）不让 AI 动
    assert.match(bridge, /if \(document\.querySelector\("\.lw-gate"\)\) throw new Error\("请先在老屋作坊里登录/);
    assert.match(bridge, /const ok = auto \|\| await confirmGenerate\(client, cards\);\s*if \(auto\) showAutoBar\(client, cards\);\s*if \(!ok\) return text\(`用户取消了/);
    assert.match(bridge, /cards\.forEach\(\(c\) => tools\(\)\.startGenerate\(c\)\)/);
    const agent = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");
    assert.match(agent, /if \(call\.dryRun\) return \{ ok: true, card \};/);
    assert.match(agent, /globalThis\.__lwAgentTools = \{/);
    const main = await readFile(new URL("../desktop/main.js", import.meta.url), "utf8");
    assert.match(main, /mcpConfig\.enabled = Boolean\(mcpConfig\.enabled\);/);
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
    assert.match(html, /<script src="\.\/mcp-bridge\.js\?v=[^"]+" defer><\/script>/);
});

test("记住已连接的 AI 工具：握手发会话号，DELETE 后从列表去掉（12-30 用户要显示当前已连接的）", async () => {
    const s = await startServer();
    try {
        assert.deepEqual(s.server.status().clients, []);
        const init = await s.post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "claude-code" }, capabilities: {} } });
        const sid = init.headers.get("mcp-session-id");
        assert.ok(sid && sid.length > 10);
        await init.json();
        await (await s.post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_canvas", arguments: {} } }, { headers: { "Mcp-Session-Id": sid } })).json();
        assert.equal(s.calls[0].client, "claude-code");
        const codex = await s.post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { clientInfo: { name: "codex-mcp-client" } } });
        await codex.json();
        assert.deepEqual(s.server.status().clients.map((c) => c.name).sort(), ["claude-code", "codex-mcp-client"]);
        const del = await fetch(s.url, { method: "DELETE", headers: { Authorization: `Bearer ${s.token}`, "Mcp-Session-Id": sid } });
        assert.equal(del.status, 200);
        assert.deepEqual(s.server.status().clients.map((c) => c.name), ["codex-mcp-client"]);
    } finally { s.server.stop(); }
});

test("画布右上角和设置窗口显示「已连接 …」；给网页的状态不带地址和密码", async () => {
    const bridge = await readFile(new URL("../mcp-bridge.js", import.meta.url), "utf8");
    assert.match(bridge, /`已连接 \$\{names\[0\]\}`/);
    assert.match(bridge, /window\.lwDesktop\.onMcpState\(onState\)/);
    const main = await readFile(new URL("../desktop/main.js", import.meta.url), "utf8");
    assert.match(main, /return \{ enabled: st\.enabled, running: st\.running, clients: st\.clients\.map\(\(\{ name, lastSeen \}\) => \(\{ name, lastSeen \}\)\) \};/);
    assert.match(main, /mainWindow\.webContents\.send\("lw-mcp-page-state", mcpPageState\(\)\)/);
    const settings = await readFile(new URL("../desktop/mcp-settings.js", import.meta.url), "utf8");
    assert.match(settings, /"已连接：" \+ esc\(clients\.map/);
    assert.match(settings, /data-cut="\$\{esc\(c\.id\)\}">断开<\/button>/);
    assert.match(settings, /data-allow="\$\{esc\(c\.id\)\}">恢复<\/button>/);
});

test("单独断开某个工具：它再来被拒绝，别的工具照常；恢复后又能连（12-30 用户要能只关其中一个）", async () => {
    const s = await startServer();
    try {
        const init = (name) => s.post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { clientInfo: { name } } });
        const a = await init("claude-code");
        const sidA = a.headers.get("mcp-session-id");
        await a.json();
        await (await init("codex-mcp-client")).json();
        s.server.disconnect("claude-code");
        assert.deepEqual(s.server.status().clients.map((c) => c.name), ["codex-mcp-client"]);
        assert.deepEqual(s.server.status().blocked, ["claude-code"]);
        // 断开的工具带着旧会话号来、或者重新握手，都拒绝
        const again = await s.post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_canvas", arguments: {} } }, { headers: { "Mcp-Session-Id": sidA } });
        assert.equal(again.status, 403);
        assert.match((await again.json()).error.message, /已在老屋作坊里断开/);
        const reinit = await init("claude-code");
        assert.equal(reinit.status, 403);
        await reinit.arrayBuffer();
        // 别的工具照常
        const ok = await init("codex-mcp-client");
        assert.equal(ok.status, 200);
        await ok.json();
        s.server.allow("claude-code");
        const back = await init("claude-code");
        assert.equal(back.status, 200);
        await back.json();
        // 断开名单存在 mcp.json，下次打开软件还在
        const main = await readFile(new URL("../desktop/main.js", import.meta.url), "utf8");
        assert.match(main, /mcpServer\.setBlocked\(c\.blocked\)/);
        assert.match(main, /ipcMain\.handle\("lw-mcp-disconnect"/);
    } finally { s.server.stop(); }
});

test("AI 工具能整理画布：看布局、挪动、自动整理、撤销（12-30 用户要让 AI 整理）", async () => {
    const bridge = await readFile(new URL("../mcp-bridge.js", import.meta.url), "utf8");
    for (const name of ["get_layout", "move_nodes", "arrange", "undo_layout"]) assert.match(bridge, new RegExp(`name: "${name}"`));
    assert.match(bridge, /enum: \["flow", "grid", "row", "column"\]/);
    // 挪之前记下原位置，画布底部有「撤销」按钮
    assert.match(bridge, /prev\.push\(\{ id: n\.id, x: n\.position\.x, y: n\.position\.y \}\)/);
    assert.match(bridge, /<button type="button">撤销<\/button>/);
    assert.match(bridge, /api\(\)\.move\(n\.id, Math\.round\(m\.x\), Math\.round\(m\.y\)\)/);
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
    assert.match(html, /mcp-bridge\.js\?v=20261231-ops-03/);
});
