import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import { APIMART_IMAGE_MODELS } from "../apimart-api.js";
import { CHANNELS } from "../account/channels.js";
import { priceCatalog } from "../account/catalog.js";
import { isRetiredModel } from "../account/relay.js";
import { GRSAI_SITE_MODELS } from "../grsai-api.js";

// 2026-12-10: Nano Banana 2.1 was taken off every channel (user's request).
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const bundle = await read("assets/index-B2KJ37fm.js");

function functionSource(name) {
    const start = bundle.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, `${name} must exist in the shipped bundle`);
    for (let end = bundle.indexOf("}", start); end !== -1; end = bundle.indexOf("}", end + 1)) {
        const candidate = bundle.slice(start, end + 1);
        try { new vm.Script(`(${candidate})`); return candidate; } catch (error) { if (!(error instanceof SyntaxError)) throw error; }
    }
    throw new Error(`Cannot extract ${name}`);
}

test("no channel offers Nano Banana 2.1 and it has no price rows", () => {
    assert.ok(!APIMART_IMAGE_MODELS.includes("nano-banana-2.1"));
    assert.ok(!GRSAI_SITE_MODELS.includes("nano-banana-2.1"));
    assert.match(bundle, /TUDOU_SITE_MODELS=\["nano-banana-3","nano-banana-pro","gpt-image-2\.6"\]/);
    for (const channel of CHANNELS) assert.ok(!channel.models.includes("nano-banana-2.1"), channel.id);
    assert.deepEqual(priceCatalog().filter((r) => /2\.1/.test(r.model) || /2\.1/.test(r.label)), []);
});

test("saved nodes that still name 2.1 move to 香蕉 3 on the same channel (Pro on Grsai)", () => {
    const context = vm.createContext({ VR: "::", DP: "rh", GRSAI_SITE_ID: "grsai" });
    for (const name of ["$S", "pr", "ES", "v5"]) vm.runInContext(functionSource(name), context);
    assert.equal(context.v5("tudou::nano-banana-2.1"), "tudou::nano-banana-3");
    assert.equal(context.v5("apimart::nano-banana-2.1"), "apimart::nano-banana-3");
    assert.equal(context.v5("grsai::nano-banana-2.1"), "grsai::nano-banana-pro");
    assert.equal(context.v5("nano-banana-2.1"), "nano-banana-3");
    // Everything else is untouched; the old Pro 2K / 4K names still fold into Pro.
    assert.equal(context.v5("apimart::nano-banana-3"), "apimart::nano-banana-3");
    assert.equal(context.v5("tudou::nano-banana-pro-4k"), "tudou::nano-banana-pro");
    assert.equal(context.v5("grsai::gpt-image-2.6"), "grsai::gpt-image-2.6");
});

test("the server refuses 2.1 from a page opened before the change, on every channel", async () => {
    for (const model of ["gemini-nano-banana-2.1", "gemini-nano-banana-2.1-ext", "nano-banana-2.1"]) assert.equal(isRetiredModel(model), true, model);
    for (const model of ["gemini-nano-banana-3", "nano-banana-3-ext", "nano-banana-pro", "gemini-3-pro-image-preview", ""]) assert.equal(isRetiredModel(model), false, model);
    const relay = await read("account/relay.js");
    assert.match(relay, /describeRequest\(target, payload\);\s*\/\/ 香蕉 2\.1 was taken off every channel on 2026-12-10; a page opened before then may still ask for it\.\s*if \(isRetiredModel\(model\)\) \{\s*throw new AccountError\(410, "model_retired", "Nano Banana 2\.1 已下线，请刷新页面后换用 Nano Banana 3 或 Nano Banana Pro"\);/);
    // The message names models only, never a supplier.
    assert.doesNotMatch("Nano Banana 2.1 已下线，请刷新页面后换用 Nano Banana 3 或 Nano Banana Pro", /tudou|apimart|grsai|土豆/i);
});
