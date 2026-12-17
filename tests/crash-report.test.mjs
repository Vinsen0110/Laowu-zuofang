// 2026-12-17 (v2.0): a user double-clicked generated text, selected a lot, clicked outside, and the whole
// page turned into React Router's developer error page (a screen of code they took for garbled text).
// That page only wrote to the browser console, so the server never heard of it. Now the error screen is
// our own (Chinese text + 重新加载) and the crash is sent to the server log with what the user last did.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { cleanClientLog } from "../account/client-log.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const [bundle, html, health] = await Promise.all([read("assets/index-B2KJ37fm.js"), read("index.html"), read("canvas-health.js")]);

test("the router's error boundary reports what it caught, with the component trail", () => {
    assert.match(bundle, /componentDidCatch\(e,t\)\{try\{globalThis\.__lwCrashReport\?\.\(e,t\?\.componentStack\)\}catch\{\}this\.props\.onError\?this\.props\.onError\(e,t\):console\.error\(/);
});

test("the error screen is ours: Chinese text and a reload button, no developer page", () => {
    const start = bundle.indexOf("function vZ(){");
    const body = bundle.slice(start, bundle.indexOf("}var bZ=c.createElement(vZ,null)", start));
    assert.ok(start > 0 && body.length > 0);
    assert.doesNotMatch(bundle, /Unexpected Application Error|Hey developer/);
    assert.doesNotMatch(body, /createElement\("pre"/, "no stack trace on screen");
    const text = JSON.parse(`"${body.match(/"(\\u9875\\u9762[^"]*)"/)[1]}"`);
    assert.equal(text, "页面出错了");
    assert.match(body, /onClick:\(\)=>location\.reload\(\)/);
    assert.match(body, /"\\u91CD\\u65B0\\u52A0\\u8F7D"/, "重新加载");
    assert.match(body, /const lwAdmin=globalThis\.__lwIsAdmin===true;/);
    assert.match(body, /lwAdmin&&t\?c\.createElement\("div",\{"data-lw-crash":"detail"/, "only admins see the error message");
    assert.match(body, /background:"#2d6bf5"/);
    assert.match(body, /"data-lw-crash":"screen",role:"alert",style:\{position:"fixed",inset:0,zIndex:2147483150,/, "above the account corner (2147483001), below the update notice (2147483200)");
    assert.doesNotMatch(body, /gradient/i);
});

function runHealth() {
    const listeners = {};
    const sent = [];
    const scope = {
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        performance: {}, location: { pathname: "/" }, navigator: { userAgent: "test" },
        document: {
            querySelector: () => null, querySelectorAll: () => [], visibilityState: "visible",
            addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
        },
        window: { addEventListener: () => {} }, globalThis: {}, ErrorEvent: class {}, setInterval: () => 0,
        getSelection: () => ({ toString: () => "选".repeat(42) }),
        fetch: (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return Promise.resolve(); },
    };
    vm.runInNewContext(health, scope);
    const fire = (type, event) => (listeners[type] || []).forEach((fn) => fn(event));
    return { scope, sent, fire };
}

test("a crash goes to the server log with the error and the last clicks, never the text itself", () => {
    const { scope, sent, fire } = runHealth();
    const node = { getAttribute: () => "text-1797494590368-kfza2" };
    const editor = { nodeType: 1, nodeName: "DIV", isContentEditable: true, closest: (sel) => (sel === "[data-node-id]" ? node : null), textContent: "秘密提示词" };
    const canvas = { nodeType: 1, nodeName: "DIV", isContentEditable: false, closest: (sel) => (sel === ".laowu-canvas-viewport" ? {} : null) };
    fire("dblclick", { target: editor });
    fire("keydown", { target: editor, key: "a", ctrlKey: true });
    fire("keydown", { target: editor, key: "好" });
    fire("pointerup", { target: editor });
    fire("pointerdown", { target: canvas });
    assert.equal(typeof scope.globalThis.__lwCrashReport, "function");
    const error = new Error("Failed to execute 'removeChild' on 'Node'");
    error.stack = "NotFoundError: Failed to execute\n    at Ss (https://www.vinsen.top/assets/index-B2KJ37fm.js?v=x:40:1234)";
    scope.globalThis.__lwCrashReport(error, "\n    at Gze\n    at Uze\n    at div");
    assert.equal(sent.length, 1);
    const body = sent[0].body;
    assert.equal(sent[0].url, "/api/account/client-log");
    assert.equal(body.kind, "crash");
    assert.equal(body.message, "Failed to execute 'removeChild' on 'Node'");
    assert.match(body.stack, /at Ss \(index-B2KJ37fm\.js\?v=x:40:1234\)/, "page address dropped to keep it short");
    assert.equal(body.components, "at Gze at Uze at div");
    assert.match(body.trail, /s dblclick text-node\/editing; .*s key mod\+a text-node\/editing; .*s key char text-node\/editing; .*s up text-node\/editing sel=42; .*s down canvas$/);
    assert.doesNotMatch(JSON.stringify(body), /秘密|选选|kfza2/, "no text, selection or node id leaves the page");
    scope.globalThis.__lwCrashReport(error, "");
    scope.globalThis.__lwCrashReport(error, "");
    scope.globalThis.__lwCrashReport(error, "");
    assert.equal(sent.length, 3, "at most 3 crash reports per page");
});

test("only the last 12 actions are kept", () => {
    const { scope, sent, fire } = runHealth();
    const el = { nodeType: 1, nodeName: "BUTTON", isContentEditable: false, closest: () => null };
    for (let i = 0; i < 20; i += 1) fire("pointerdown", { target: el });
    scope.globalThis.__lwCrashReport(new Error("x"), "");
    assert.equal(sent[0].body.trail.split("; ").length, 12);
});

test("the server accepts crash reports and keeps their fields", () => {
    const entry = cleanClientLog({ kind: "crash", message: "boom", stack: "s".repeat(900), components: "at Gze", trail: "1.0s dblclick text-node", snap: { heapMB: 30 } });
    assert.equal(entry.kind, "crash");
    assert.equal(entry.stack.length, 600);
    assert.equal(entry.trail, "1.0s dblclick text-node");
    assert.deepEqual(entry.snap, { heapMB: 30 });
});

test("v2.0 notes: bundle and reporter reload, no supplier names", () => {
    const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    assert.equal(block.version, "v2.0");
    assert.equal(block.for, "index-B2KJ37fm.js?v=20261217-crash-01");
    assert.match(block.items.join(""), /重新加载[\s\S]*自动/);
    assert.doesNotMatch(block.items.join(""), /土豆|tudou|apimart|mart|runninghub|grsai|React|Router/i);
    assert.equal((html.match(/\.\/assets\/index-B2KJ37fm\.js\?v=20261217-crash-01/g) || []).length, 2);
    assert.match(html, /<script src="\.\/canvas-health\.js\?v=20261217-crash-01"><\/script>/);
});
