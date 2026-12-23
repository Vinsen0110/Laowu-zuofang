// 2026-12-07 review: one test per fix, so none of them quietly comes back.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { describeRequest } from "../account/describe.js";
import { scrubText } from "../account/mask.js";
import { computeTextUsageMilli, estimateInputTokens } from "../account/relay.js";
import { runApiMartImageGeneration } from "../apimart-api.js";
import { runGrsaiImageGeneration } from "../grsai-api.js";
import { runRunningHubImageGeneration, runningHubErrorMessage } from "../runninghub-api.js";

const read = (name) => readFile(new URL(`../${name}`, import.meta.url), "utf8");
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const noSleep = async () => {};

test("a bad address (//) answers 400 instead of ending the server process", async () => {
    const server = await read("local-preview-server.mjs");
    const handler = server.slice(server.indexOf("const server = createServer("));
    assert.ok(handler.indexOf("try {") < handler.indexOf("new URL(request.url"), "the URL is parsed inside the try");
    assert.match(handler, /sendJson\(response, 400, "Invalid URL"\)/);
    assert.match(server, /process\.on\("unhandledRejection"/);
});

test("result proxies only pass pictures/videos on, never a page that could run as this site", async () => {
    const server = await read("local-preview-server.mjs");
    assert.match(server, /"X-Content-Type-Options", "nosniff"/);
    const types = new RegExp(server.match(/const RESULT_IMAGE_TYPES = \/(.+)\/i;/)[1], "i");
    for (const ok of ["image/png", "image/jpeg", "image/webp"]) assert.ok(types.test(ok), ok);
    for (const bad of ["text/html", "image/svg+xml", "application/javascript", ""]) assert.ok(!types.test(bad), bad);
    assert.doesNotMatch(server, /sendJson\([^)]*(?:Tudou|APIMart)/, "no supplier names in answers to the browser");
    assert.doesNotMatch(server, /message: errorDetails\(error\)/, "connection details stay in the server log");
});

test("the balance cron cannot be run from outside, and names no supplier", async () => {
    const { handleAccountRequest } = await import("../account/http.js");
    const db = { query: async () => [], exec: async () => {} };
    const outside = await handleAccountRequest(new Request("https://site.test/api/account/cron/balances", { headers: { "x-forwarded-for": "8.8.8.8" } }), { db });
    assert.equal(outside.status, 404);
    assert.doesNotMatch(await outside.text(), /tudou|apimart|grsai|runninghub|wandapi/i);
});

test("ledger notes reach users with channel numbers, not supplier names", async () => {
    assert.equal(scrubText("tudou nano-banana-pro 2k"), "渠道 1 nano-banana-pro 2k");
    assert.equal(scrubText("apimart gemini-4-argon 文本"), "渠道 2 gemini-4-argon 文本");
    // Users no longer get the note at all: the menu shows the price table's names (account-ledger-view.test.mjs).
    const http = await read("account/http.js");
    assert.match(http, /\.\.\.\(me\.role === "admin" \? \{ note \} : \{\}\)/);
});

test("a text request needs a balance that covers its own input", () => {
    const small = estimateInputTokens({ messages: [{ role: "user", content: "你好" }] });
    assert.ok(small < 10);
    const picture = estimateInputTokens({ messages: [{ content: [{ image_url: { url: `data:image/png;base64,${"A".repeat(500_000)}` } }] }] });
    assert.ok(picture < 50, "inline pictures do not count as text");
    const huge = estimateInputTokens({ messages: [{ role: "user", content: "word ".repeat(200_000) }] });
    assert.ok(huge >= 250_000);
    assert.ok(computeTextUsageMilli("apimart", "gpt-6.2-sol", { inputTokens: huge, outputTokens: 0 }) > 10);
});

test("a streamed text answer is settled when the reader stops early", async () => {
    const relay = await read("account/relay.js");
    const fn = relay.slice(relay.indexOf("function settleTextStream"), relay.indexOf("function settleTextStream") + 2600);
    assert.match(fn, /async cancel\(reason\) \{\s*await settleOnce\(\)/);
    assert.doesNotMatch(fn, /new TransformStream/);
});

test("the proxy help page is gone, and nothing links to it", async () => {
    const { existsSync } = await import("node:fs");
    assert.equal(existsSync(new URL("../proxy-help.html", import.meta.url)), false);
    assert.doesNotMatch(await read("account-ui.js"), /proxy-help/);
});

const dropOnce = (answers) => {
    let call = 0;
    return async () => {
        const next = answers[call++];
        if (next instanceof Error) throw next;
        return json(next);
    };
};

test("a dropped connection during a status check is retried on all three channels", async () => {
    const offline = () => new TypeError("Failed to fetch");
    assert.deepEqual(await runApiMartImageGeneration({ apiKey: "k", model: "nano-banana-pro", size: "1:1", quality: "1k" }, "cat", [], {
        sleep: noSleep,
        fetchImpl: dropOnce([{ data: [{ task_id: "t1", status: "submitted" }] }, offline(), offline(), { data: { status: "completed", result: { images: [{ url: ["https://img.test/a.png"] }] } } }]),
    }), ["https://img.test/a.png"]);
    assert.deepEqual(await runRunningHubImageGeneration({ apiKey: "k" }, "cat", [], {
        sleep: noSleep,
        fetchImpl: dropOnce([{ taskId: "t1", status: "QUEUED" }, offline(), { taskId: "t1", status: "SUCCESS", results: [{ url: "https://img.test/b.png" }] }]),
    }), ["https://img.test/b.png"]);
    const grsai = dropOnce([{ code: 0, data: { id: "t1" } }, offline(), { code: 0, data: { id: "t1", status: "succeeded", results: [{ url: "https://img.test/c.png" }] } }]);
    assert.deepEqual(await runGrsaiImageGeneration({ apiKey: "k", model: "nano-banana-pro", size: "1:1", quality: "1k" }, "cat", [], { sleep: noSleep, fetchImpl: grsai }), ["https://img.test/c.png"]);
});

test("channel errors show the site's own reason, never [object Object] or key advice", async () => {
    const refused = async () => json({ error: { code: "insufficient", message: "余额不足，请先兑换充值" } }, 402);
    await assert.rejects(runGrsaiImageGeneration({ apiKey: "k", model: "nano-banana-pro", size: "1:1", quality: "1k" }, "cat", [], { fetchImpl: refused }), /余额不足，请先兑换充值/);
    await assert.rejects(runRunningHubImageGeneration({ apiKey: "k" }, "cat", [], { fetchImpl: refused }), /余额不足，请先兑换充值/);
    globalThis.__lwIsAdmin = false;
    try {
        for (const code of ["1014", "416", "401"]) assert.equal(runningHubErrorMessage({ code }), "这个渠道暂时不可用，请换一个渠道");
    } finally {
        delete globalThis.__lwIsAdmin;
    }
    assert.match(runningHubErrorMessage({ code: "401" }), /API Key/);
});

test("canvas popups open downwards from the top bar; the account menu closes on any click outside", async () => {
    const layout = await read("canvas-layout.js");
    assert.match(layout, /\.lw-l2-on \.lw-l2-sitebar \.canvas-site-menu\{top:calc\(100% \+ 8px\) !important;bottom:auto !important\}/);
    // The price table is a window in the middle of the screen since 12-17, not a popup under the bar.
    assert.doesNotMatch(layout, /canvas-price-table-panel|canvas-price-table-host\.is-open/);
    const ui = await read("account-ui.js");
    assert.match(ui, /if \(open && !host\.contains\(e\.target\)\) setOpen\(false\);\s*\}, true\);/);
    assert.match(ui, /const refused = error\?\.status >= 400 && error\.status < 500 && error\.status !== 429;/);
});

test("Agent: chats are kept per project folder, cards never stay stuck, nothing from a file is drawn raw", async () => {
    const agent = await read("canvas-assistant.js");
    assert.match(agent, /folder \? `\$\{legacyKey\(\)\}:\$\{folder\}` : legacyKey\(\)/);
    assert.match(agent, /if \(c\.state === "run"\) watchCard\(c\)/);
    assert.match(agent, /card\.error = publicError\(/);
    assert.match(agent, /Object\.hasOwn\(TAG, c\.state\) \? c\.state : "err"/);
    assert.doesNotMatch(agent.slice(agent.indexOf("const SYSTEM = `"), agent.indexOf("const SYSTEM = `") + 4000), /土豆|Mart|「RH」/);
});

test("price and channel modules are loaded under one version everywhere", async () => {
    const versions = (text, file) => [...text.matchAll(new RegExp(`${file}\\.js\\?v=([0-9a-zA-Z-]+)`, "g"))].map((m) => m[1]);
    const [pricing, bundle] = await Promise.all([read("account-pricing.js"), read("assets/index-B2KJ37fm.js")]);
    for (const file of ["apimart-api", "grsai-api", "runninghub-api"]) {
        assert.equal(new Set([...versions(pricing, file), ...versions(bundle, file)]).size, 1, file);
    }
});

test("describeRequest still reads the plain fields the canvas sends", () => {
    assert.equal(describeRequest(new URL("https://x.test/v1beta/models/nano-banana-pro:generateContent"), { generationConfig: { imageConfig: { imageSize: "4K" } } }).spec, "4k");
});

// ---- second batch (admin page, pricing fields, smaller things) ----

test("the price follows the model in the address and the dearest size a request states", () => {
    const gemini = new URL("https://x.test/v1beta/models/nano-banana-pro:generateContent");
    assert.equal(describeRequest(gemini, { model: "cheap-model" }).model, "nano-banana-pro");
    assert.equal(describeRequest(gemini, { resolution: "1k", generationConfig: { imageConfig: { imageSize: "4K" } } }).spec, "4k");
    assert.equal(describeRequest(new URL("https://x.test/v1/draw"), { model: "nano-banana-pro", resolution: "1k", imageSize: "4K" }).spec, "4k");
    assert.equal(describeRequest(new URL("https://x.test/openapi/v2/rhart-image-g-2-official/text-to-image"), { model: "rhart-image-n-pro" }).model, "rhart-image-g-2-official");
    // No model in the address: the body's model, as before.
    assert.equal(describeRequest(new URL("https://x.test/v1/images/generations"), { model: "gpt-image-2.6-flare" }).model, "gpt-image-2.6-flare");
    // A negative video length ("auto") is billed at the longest.
    assert.equal(describeRequest(new URL("https://x.test/v1/videos/generations"), { model: "seedance-2.5", duration: -1 }).count, 30);
});

test("a plain number is a valid video resolution", async () => {
    const { apiMartVideoResolution } = await import("../apimart-api.js");
    assert.equal(apiMartVideoResolution({ model: "seedance-2.0", vquality: "480" }), "480p");
    assert.equal(apiMartVideoResolution({ model: "seedance-2.0", vquality: "480p" }), "480p");
});

test("admin page: exact fill prices, safe top-up matching, a confirmed price save", async () => {
    const admin = await read("admin.html");
    const fill = (cost, markup) => Math.ceil(Math.round(cost * markup * 1e6) / 1e4) / 100;
    assert.equal(fill(0.14, 2), 0.28);
    assert.equal(fill(0.1, 3), 0.3);
    assert.equal(fill(0.141, 2), 0.29);
    assert.match(admin, /Math\.ceil\(Math\.round\(r\.cost \* markup \* 1e6\) \/ 1e4\) \/ 100/);
    assert.match(admin, /return byName\.length === 1 \? byName\[0\] : null;/);
    assert.match(admin, /await findUserAnywhere\(form\.who\.value\)/);
    assert.match(admin, /const redraw = \(\) => \(tab === "overview" \? render\(\) : updateNav\(\)\);/);
    assert.match(admin, /title: "保存价格表"/);
    assert.match(admin, /if \(draft\.get\(i\.key\) === i\.raw\) draft\.delete\(i\.key\);/);
});

test("a dropped database connection is logged, not fatal; one update dialog at a time", async () => {
    const db = await read("account/db.js");
    assert.equal(db.match(/pool\.on\("error"/g)?.length, 1);
    const notice = await read("update-notice.js");
    assert.match(notice, /if \(dialog \|\| checking \|\| Date\.now\(\) < snoozeUntil\) return false;/);
    assert.match(notice, /function show\(notes = \[\], version = ""\) \{\s*if \(dialog\) return;/);
    assert.match(notice, /const saved = state\(\) === "saved" \|\| \(sawSaving && state\(\) === "dirty"\);/);
});

test("snow and Agent name tags leave the frames to the canvas", async () => {
    const snow = await read("winter-snow.js");
    assert.match(snow, /data-canvas-interacting="true"/);
    assert.match(snow, /now - last < 30/);
    const agent = await read("canvas-assistant.js");
    assert.match(agent, /if \(open\) requestAnimationFrame\(drawTags\); else setTimeout\(drawTags, 500\);/);
});

test("the settings page has no shortcut entry (it opened the old shortcut popup outside the canvas)", async () => {
    const bundle = await read("assets/index-B2KJ37fm.js");
    assert.doesNotMatch(bundle, /LwCfgIcon,\{name:"keys"\}/);
    // The canvas still has its own shortcut button and the "?" key.
    assert.match(await read("canvas-layout.js"), /data-l2="keys"/);
});

test("winter effects (12-23): only Dec–Feb, fireworks on New Year and Spring Festival, date preview only on localhost", async () => {
    const snow = await readFile(new URL("../winter-snow.js", import.meta.url), "utf8");
    assert.match(snow, /if \(month !== 11 && month > 1\) return;/, "gone after February");
    assert.match(snow, /const local = \/\^\(localhost\|127\\\.0\\\.0\\\.1\)\$\/\.test\(location\.hostname\);/);
    assert.match(snow, /const forced = local && /, "?lwfx= works only locally");
    assert.match(snow, /const SPRING = \{ 2027: \["01-26", "02-20"\]/);
    assert.match(snow, /const newYear = md >= "12-30" \|\| md <= "01-03";/);
    assert.match(snow, /if \(layer\.kind !== "dark"\) return;/, "fireworks only on the dark start-page side, never on the canvas");
});

test("winter effects (12-23): snow caps and charms on the canvas panels, off with the canvas-snow switch", async () => {
    const snow = await readFile(new URL("../winter-snow.js", import.meta.url), "utf8");
    assert.match(snow, /\{ sel: "\.lw-l2-proj", charms: \[\[0\.82, "ball-red", 14\]\] \}/);
    assert.match(snow, /decorateChrome\(!!view\);/, "caps follow the canvas snow switch");
    assert.match(snow, /\.lw-fx-cap svg\{display:block;width:100%!important;height:100%!important/, "the panels' 16px icon rule must not shrink the cap");
    assert.match(snow, /if \(spring && kind\.startsWith\("ball"\)\) kind = kind === "ball-red" \? "lantern" : "knot";/);
});
