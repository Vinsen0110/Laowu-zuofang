import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { lwSellPrice } from "../account-pricing.js";
import { priceCatalog } from "../account/catalog.js";
import { describeLedgerEntry } from "../account/ledger-view.js";

// 土豆香蕉 3 async (2026-12-10): admin price rows, the canvas selling price and the record name agree.
test("土豆香蕉 3 has admin price rows for 1K / 2K / 4K and its own 8K row", () => {
    const rows = priceCatalog().filter((r) => r.channel === "tudou" && r.model === "gemini-nano-banana-3");
    assert.deepEqual(rows.map((r) => [r.label, r.spec, r.cost, !!r.wide]), [
        ["Nano Banana 3", "1k", 0.088, false],
        ["Nano Banana 3", "2k", 0.088, false],
        ["Nano Banana 3", "4k", 0.12, false],
        ["Nano Banana 3 · 8K", "8k", 0.2, true],
    ]);
});

test("the canvas shows the admin's selling price for each size", () => {
    const prices = [["1k", 0.2], ["2k", 0.25], ["4k", 0.35], ["8k", 0.5]].map(([spec, price]) => ({ channel: "tudou", model: "gemini-nano-banana-3", spec, price }));
    const site = { provider: "tudou" };
    for (const [quality, want] of [["1k", 0.2], ["2k", 0.25], ["4k", 0.35], ["8k", 0.5]]) {
        assert.equal(lwSellPrice({ model: "tudou::nano-banana-3", quality }, site, prices), want, quality);
    }
    // A leftover 8K on Pro (switched from 香蕉 3) is sent, shown and priced as 4K, like Mart.
    assert.equal(lwSellPrice({ model: "tudou::nano-banana-pro", quality: "8k" }, site, [{ channel: "tudou", model: "gemini-3-pro-image-preview", spec: "4k", price: 0.6 }]), 0.6);
});

test("its records read as Nano Banana 3 and the price table lists it for 土豆", async () => {
    assert.deepEqual(describeLedgerEntry({ kind: "usage", note: "tudou gemini-nano-banana-3 8k", amount: -0.5 }), { tag: "扣费", title: "Nano Banana 3 · 8K", detail: "" });
    const table = await readFile(new URL("../canvas-price-table.js", import.meta.url), "utf8");
    assert.match(table, /if \(model === "nano-banana-3" && provider === "tudou"\) \{\s*\/\/ 土豆香蕉 3: one flat price per size, no thinking or modes; 8K is a fourth column\.\s*return add\(model, "Nano Banana 3", \{ sizes: \["1k", "2k", "4k", "8k"\] \}\);/);
});
