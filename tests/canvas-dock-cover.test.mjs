import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");
const [layout, bundle, ui, html] = await Promise.all([read("canvas-layout.js"), read("assets/index-B2KJ37fm.js"), read("account-ui.js"), read("index.html")]);

test("dock-created nodes stay in the current view and never move the camera when they fit", () => {
    const body = layout.slice(layout.indexOf("function createNode(kind)"), layout.indexOf("function onClick(event)"));
    assert.match(body, /const inView = \(x, y\) => x >= view\.x0/);
    assert.match(body, /placed = seen \|\| near \|\| home;/);
    assert.match(body, /if \(!inView\(placed\.x, placed\.y\)\) a\.focus\?\.\(node\.id\)/);
    assert.doesNotMatch(body, /col < 8/, "the old search that walked off to the right is gone");
});

test("plain text nodes have the prompt preset picker too", () => {
    assert.match(bundle, /capability:"text",className:"max-w-\[210px\]",onMissingConfig:\(\)=>h\(!0\)\}\),y\.jsx\(LocalImagePromptPresetSelect,\{value:e\.metadata\?\.localPromptPresetId\?\?"",onOpenChange:f,onChange:I\}\)/);
});

test("login cover lists Nano Banana Pro / 3, 8K and video models", () => {
    assert.match(ui, /<b>图片<\/b><span>Nano Banana Pro<\/span><span>Nano Banana 3<\/span><span>最高 8K<\/span>/);
    assert.match(ui, /<b>视频<\/b><span>Seedance 2\.5<\/span><span>MiniMax H3<\/span><span>HappyWan<\/span>/);
    assert.doesNotMatch(ui, /<span>GPT Image 2\.6<\/span>|<span>最高 4K<\/span>/);
    for (const cls of ["lw-gate-tagrow", "lw-gate-note"]) assert.match(ui, new RegExp(`\\.${cls}\\{`));
    assert.match(html, /account-ui\.js\?v=20261210-polish-01/);
    assert.match(html, /canvas-layout\.js\?v=20261210-polish-01/);
});

test("text nodes look like image nodes when idle: thin grey frame, green glow only on hover or selection", () => {
    assert.match(bundle, /:r\?fe\?ge:D\.node\.muted:D\.node\.stroke,borderWidth:oe\|\|te\|\|fe\?1\.5:void 0,boxShadow:He\}/);
    assert.match(bundle, /ve=_&&!te\?"border-0":te\|\|oe\|\|fe\?"border":"border-2",/);
    assert.doesNotMatch(bundle, /fe\?"rgb\(var\(--lw-green-500-rgb\) \/ \.72\)":D\.node\.stroke/);
});

test("opening canvas settings keeps the avatar visible (under the mask) instead of hiding it", async () => {
    const html = await read("index.html");
    assert.match(html, /\.laowu-config-modal\) \.lw-acct \{ z-index: 999 !important; \}/);
    assert.doesNotMatch(html, /\.laowu-config-modal\) \.lw-acct \{ display: none/);
    assert.match(html, /body:has\(\.canvas-image-viewer\) \.lw-acct \{ display: none !important; \}/);
});
