import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");
const [layout, bundle, ui, html] = await Promise.all([read("canvas-layout.js"), read("assets/index-B2KJ37fm.js"), read("account-ui.js"), read("index.html")]);

test("no bottom dock and no 素材 button (user removed both 12-10); new nodes come from double-click, uploads from drop", () => {
    assert.doesNotMatch(layout, /lw-l2-dock|function createNode|data-kind=|data-act="upload"|data-l2="assets"|pressOld\("素材"\)/);
    const card = layout.slice(layout.indexOf('<div class="lw-l2-card lw-l2-proj">'), layout.indexOf('<div class="lw-l2-card lw-l2-menu"'));
    assert.doesNotMatch(card, /素材|lw-l2-sep/, "the project card holds only the project button");
    // what replaces the dock: double-click on blank canvas opens the add-node menu; dropping files adds them (audio too)
    assert.match(bundle, /onCanvasDoubleClick:h1,/);
    assert.match(bundle, /label:"\\u56FE\\u7247\\u8F93\\u5165",onClick:\(\)=>t\("image-input"\)/);
    assert.match(bundle, /filter\(Se=>Se\.type\.startsWith\("image\/"\)\|\|Se\.type\.startsWith\("video\/"\)\|\|gm\(Se\)\)/);
});

test("plain text nodes have the prompt preset picker too", () => {
    assert.match(bundle, /capability:"text",className:"max-w-\[210px\]",onMissingConfig:\(\)=>h\(!0\)\}\),y\.jsx\(LocalImagePromptPresetSelect,\{value:e\.metadata\?\.localPromptPresetId\?\?"",onOpenChange:f,onChange:I\}\)/);
});

test("login cover lists Nano Banana Pro / 3, 8K and video models", () => {
    assert.match(ui, /<b>图片<\/b><span>Nano Banana Pro<\/span><span>Nano Banana 3<\/span><span>最高 8K<\/span>/);
    assert.match(ui, /<b>视频<\/b><span>Seedance 2\.5<\/span><span>MiniMax H3<\/span><span>HappyWan<\/span>/);
    assert.doesNotMatch(ui, /<span>GPT Image 2\.6<\/span>|<span>最高 4K<\/span>/);
    for (const cls of ["lw-gate-tagrow", "lw-gate-note"]) assert.match(ui, new RegExp(`\\.${cls}\\{`));
    assert.match(html, /account-ui\.js\?v=20261221-v31-01/);
    assert.match(html, /canvas-layout\.js\?v=20261217-v23-01/);
});

test("text nodes look like image nodes when idle: thin grey frame, green glow only on hover or selection", () => {
    assert.match(bundle, /:r\?fe\?ge:D\.node\.muted:D\.node\.stroke,borderWidth:oe\|\|te\|\|fe\?1\.5:void 0,boxShadow:He\}/);
    assert.match(bundle, /ve=_&&!te\?"border-0":te\|\|oe\|\|fe\?"border":"border-2",/);
    assert.doesNotMatch(bundle, /fe\?"rgb\(var\(--lw-green-500-rgb\) \/ \.72\)":D\.node\.stroke/);
});

test("any open dialog puts the avatar and balances under the mask instead of over the dialog", async () => {
    const html = await read("index.html");
    assert.match(html, /body:has\(\.ant-modal-wrap:not\(\[style\*="display: none"\]\)\) \.lw-acct \{ z-index: 999 !important; \}/);
    assert.doesNotMatch(html, /\.laowu-config-modal\) \.lw-acct/, "not only the settings dialog");
    assert.doesNotMatch(html, /\.laowu-config-modal\) \.lw-acct \{ display: none/);
    assert.match(html, /body:has\(\.canvas-image-viewer\) \.lw-acct \{ display: none !important; \}/);
});

test("pressing on a connection line and dragging no longer paints the whole canvas blue (browser selection blocked, click still selects)", () => {
    const start = bundle.indexOf("function MTe(");
    const body = bundle.slice(start, bundle.indexOf("function TTe(", start));
    assert.match(body, /"data-connection-id":e\.id[\s\S]*onPointerDown:j=>\{j\.button===0&&j\.preventDefault\(\)\},onMouseDown:j=>\{j\.button===0&&j\.preventDefault\(\)\},onClick:j=>\{if\(j\.stopPropagation\(\),j\.altKey\)\{l\?\.\(\);return\}i\(\)\}/);
    assert.match(html, /index-B2KJ37fm\.js\?v=20261222-v35-01/);
});

test("right-click copy works on selected text (Agent replies, messages)", async () => {
    const ui = await read("account-ui.js");
    const block = ui.slice(ui.indexOf("function blockContextMenu"), ui.indexOf("function lockForDevtools"));
    assert.match(block, /getSelection/);
    const agent = await read("canvas-assistant.js");
    assert.match(agent, /\(KIND\[r\.kind\] \|\| KIND\.image\)\[1\]/);
    // Cmd+C on text selected in the panel is not taken by the canvas for its selected nodes.
    assert.match(agent, /panel\.contains\(sel\.anchorNode\)\) event\.stopPropagation\(\)/);
});

test("老屋 Agent can build and start an audio (voice-over) node", async () => {
    const agent = await read("canvas-assistant.js");
    assert.match(agent, /enum: \["image", "video", "text", "audio"\]/);
    assert.match(agent, /meta\.audioInstructions = String\(a\.voice\)/);
    assert.match(agent, /音频：\$\{models\("audio"\)\}/);
    const bundle = await read("assets/index-B2KJ37fm.js");
    assert.match(bundle, /n\.type===Ne\.Audio\?"audio":"image"\),n\.metadata\?\.composerContent/);
});
