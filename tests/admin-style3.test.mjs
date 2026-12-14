import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin.html implements Style 3 editorial layout and interactive components", async () => {
    const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");

    // 5-channel runway with 20-segment fuel meter + real-data SVG capital donut
    assert.match(html, /class="runway-list"/);
    assert.match(html, /function channelRunwayRow\(/);
    assert.match(html, /function capitalDonutHtml\(/);

    // Custom searchable avatar combobox replaces native <datalist>
    assert.match(html, /function qaComboListHtml\(/);
    assert.doesNotMatch(html, /<datalist\b/i);

    // Card-grouped price center with disabled-channel toggle
    assert.match(html, /function cardGroupOf\(/);
    assert.match(html, /class="pt-cards"/);
    assert.match(html, /id="pt-toggle-off"/);

    // 14px floating rounded sheet drawer with segmented tabs and non-wrapping money tiles
    assert.match(html, /\.drawer\{[^}]*top:14px;right:14px;bottom:14px/);
    assert.match(html, /data-drawer-tab="profile"/);
    assert.match(html, /data-drawer-tab="ledger"/);
    assert.match(html, /\.dr-stat-tile>span:first-child\{/);

    // Perforated voucher preview & inventory cards
    assert.match(html, /class="voucher dotgrid"/);
    assert.match(html, /class="v-row /);
});

test("v1.6 is the admin Style 3 release and leaves the canvas bundle alone (no update popup)", async () => {
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
    const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    assert.equal(block.version, "v1.6");
    assert.equal(block.for, "index-B2KJ37fm.js?v=20261211-gptasync-01");
    assert.match(block.items.join(""), /管理后台/);
    assert.doesNotMatch(block.items.join(""), /土豆|tudou|apimart|mart|runninghub|grsai|wand/i);
});
