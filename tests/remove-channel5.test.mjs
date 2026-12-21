// 2026-12-15 (v1.7): channel 5 (the second text channel) was removed everywhere; the admin page shows
// each remaining channel's own logo. Text models and the Agent run on channel 2.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const exists = (path) => access(new URL(`../${path}`, import.meta.url)).then(() => true, () => false);

const SERVED = [
    "index.html", "admin.html", "theme.css", "account-ui.js", "canvas-assistant.js", "canvas-price-table.js",
    "display-order.js", "assets/index-B2KJ37fm.js", "account/channels.js", "account/relay.js", "account/catalog.js",
    "account/alerts.js", "account/task-sweeper.js", "account/mask.js", "deploy/seed-prices.mjs",
];

test("no served or server file knows the removed channel", async () => {
    assert.equal(await exists("wandapi-api.js"), false);
    for (const file of SERVED) assert.doesNotMatch(await read(file), /wandapi|\bwand\b(?!-sparkles)/i, `${file} still names the removed channel`);
});

test("four channels remain, numbered 1-4", async () => {
    const { CHANNELS, CHANNEL_LABELS } = await import("../account/channels.js");
    assert.deepEqual(CHANNELS.map((c) => c.id), ["tudou", "apimart", "grsai", "runninghub"]);
    assert.deepEqual(Object.values(CHANNEL_LABELS), ["渠道 1", "渠道 2", "渠道 3", "渠道 4"]);
});

test("a saved text site that no longer exists falls back to channel 2", async () => {
    const bundle = await read("assets/index-B2KJ37fm.js");
    const start = bundle.indexOf("function textSiteChannel(e)");
    const end = bundle.indexOf("\n", start);
    const textSiteChannel = new Function("APIMART_SITE_ID", "siteTextModelNames", "siteVisible",
        `${bundle.slice(start, end)};return textSiteChannel;`)("apimart", (id) => (id === "runninghub" ? [] : ["gemini-3.8-flash"]), () => true);
    const channels = ["tudou", "apimart", "runninghub", "grsai"].map((id) => ({ id }));
    assert.equal(textSiteChannel({ textSiteId: "wandapi", channels }).id, "apimart");
    assert.equal(textSiteChannel({ textSiteId: "tudou", channels }).id, "tudou");
});

test("the Agent always talks to channel 2", async () => {
    const agent = await read("canvas-assistant.js");
    assert.match(agent, /const agentSite = \(\) => "apimart";/);
    assert.match(agent, /const agentRoute = \(model\) => \(\{ site: "apimart", origin: "https:\/\/api\.apimart\.ai"/);
});

test("admin page shows each channel's own logo and the kitty mark", async () => {
    const admin = await read("admin.html");
    assert.match(admin, /const CH_LOGO = \{ tudou: "tudou", apimart: "apimart", runninghub: "runninghub", grsai: "grsai" \};/);
    assert.match(admin, /<img class="ch-emblem\$\{CH_LOGO_PAD\.has\(id\) \? " is-pad" : ""\}" src="\.\/icons\/channels\/\$\{CH_LOGO\[id\] \|\| "tudou"\}\.png\?v=20261215-logo-01"/);
    assert.equal((admin.match(/<img class="brand-mark" src="\.\/kitty\.png"/g) || []).length, 2);
    assert.doesNotMatch(admin, /class="brand-mark">老</);
    for (const id of ["tudou", "apimart", "runninghub", "grsai"]) {
        const png = await readFile(new URL(`../icons/channels/${id}.png`, import.meta.url));
        assert.equal(png.subarray(1, 4).toString(), "PNG", `${id} logo is a PNG`);
        assert.equal(png.readUInt32BE(16), 96, `${id} logo is 96px wide`);
    }
});

// Every release: the notes name channel numbers only, and `for` is the bundle the page really loads.
test("update notes name channel numbers only and match the bundle the page loads", async () => {
    const html = await read("index.html");
    const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    const loaded = html.match(/src="\.\/assets\/(index-B2KJ37fm\.js\?v=[^"]+)"/)[1];
    assert.equal(block.for, loaded);
    assert.equal(html.split(`./assets/${loaded}`).length - 1, 2, "modulepreload and script load the same bundle");
    assert.doesNotMatch(block.items.join(""), /土豆|tudou|apimart|mart|runninghub|grsai|wand/i);
});
