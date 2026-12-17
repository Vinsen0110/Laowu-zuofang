// 2026-12-17 (v2.2): text nodes and the image / video prompt box share one editor (sX in the bundle).
// When editing started, it dropped every 「图片N」「文本N」 that was not connected, merged the spaces
// around it, and turned a connected 「图片1」 into a chip that is saved back as 「@图片1」. That is right
// for a prompt (disconnect an image and its mention goes), but a text node's words are the user's own,
// so text nodes (highlightLabels:false) now edit as the plain text they show.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const bundle = await readFile(new URL("assets/index-B2KJ37fm.js", root), "utf8");
const html = await readFile(new URL("index.html", root), "utf8");
const editor = bundle.slice(bundle.indexOf("sX=c.forwardRef"), bundle.indexOf("function Tze(", bundle.indexOf("sX=c.forwardRef")));

test("the prompt box still drops disconnected references; a text node keeps its words", () => {
    // Cleanup and chips only when labels are highlighted (the prompt box, its default).
    assert.match(editor, /highlightLabels:f=!0/);
    assert.match(editor, /lwChips=c\.useMemo\(\(\)=>f\?P:\[\],\[f,P\]\)/);
    assert.match(editor, /W=f\?Aze\(e,t\):e;/);
    // Every redraw of the editor uses the same list: no chips at all in a text node.
    assert.equal((editor.match(/U0\(/g) || []).length, 4);
    assert.equal((editor.match(/U0\([A-Z],[A-Za-z],lwChips\)/g) || []).length, 4);
    // The text node is the one that turns labels off; the prompt box keeps the default.
    assert.match(bundle, /value:e\.metadata\?\.content\|\|"",references:o,highlightLabels:!1,/);
    assert.match(bundle, /jsx\(sX,\{value:P,references:i,onChange:N,/);
});

test("what the cleanup does, for the prompt box only", () => {
    const source = bundle.slice(bundle.indexOf("function Aze("), bundle.indexOf("function U0("));
    const cleanup = new Function(`${source}; return Aze;`)();
    const refs = [{ label: "图片1", active: true }, { label: "图片3", active: false }];
    assert.equal(cleanup("把 @图片1 和 图片3  放一起，参考 文本1", refs), "把 @图片1 和 放一起，参考 ");
});

test("v2.2 notes and version tags", () => {
    const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    assert.equal(block.version, "v2.2");
    assert.equal(block.for, "index-B2KJ37fm.js?v=20261217-v22-05");
    assert.equal(block.items.length, 5);
    assert.match(block.items.join(""), /Kling 4\.5 Preview[\s\S]*刷新[\s\S]*卡住[\s\S]*文本节点[\s\S]*窗口比较窄/);
    assert.doesNotMatch(block.items.join(""), /土豆|tudou|apimart|mart|runninghub|grsai/i);
});
