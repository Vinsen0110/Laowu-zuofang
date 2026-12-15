import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { canvasGroupOf } from "../canvas-groups.js";
import { clearLayerLabel, layerColumn, layerGrid, layerLabel, layerRow, linkLayerNodes, placeLayerNodes, settleLayerNodes } from "../canvas-layers.js";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");
const [bundle, html] = await Promise.all([read("assets/index-B2KJ37fm.js"), read("index.html")]);

const node = (id, x, y, extra = {}) => ({ id, type: "image", position: { x, y }, width: 300, height: 300, metadata: {}, ...extra });
const overlap = (a, b) => a.position.x < b.position.x + b.width && a.position.x + a.width > b.position.x &&
    a.position.y < b.position.y + b.height && a.position.y + a.height > b.position.y;

test("layers go left to right from the generating node, in order, all in one group", () => {
    const nodes = [node("src", -500, 0), node("a", 0, 0)];
    const out = placeLayerNodes(nodes, { anchorId: "a", ids: ["l2", "l3"], type: "image", metadata: { prompt: "龙和公鸡在云海上" }, groupId: "g1" });
    assert.deepEqual(out.map(n => n.id), ["src", "a", "l2", "l3"]);
    const [, a, l2, l3] = out;
    assert.deepEqual([a.position, l2.position, l3.position], [{ x: 0, y: 0 }, { x: 348, y: 0 }, { x: 696, y: 0 }]);
    assert.deepEqual(out.slice(1).map(layerLabel), ["图层 1 · 背景", "图层 2", "图层 3"]);
    for (const n of out.slice(1)) assert.equal(canvasGroupOf(n).id, "g1");
    assert.equal(canvasGroupOf(a).name, "图层 · 龙和公鸡在云海上");
    assert.equal(canvasGroupOf(out[0]), null, "the subject stays outside the group");
});

test("grid: 3 to a row (2 x 2 for 4), columns and rows lined up by their widest / tallest picture", () => {
    const box = (width, height) => ({ width, height });
    const same = n => Array.from({ length: n }, () => box(300, 400));
    assert.deepEqual(layerGrid(same(5)), [{ x: 0, y: 0 }, { x: 348, y: 0 }, { x: 696, y: 0 }, { x: 0, y: 456 }, { x: 348, y: 456 }]);
    assert.deepEqual(layerGrid(same(4)).map(p => [p.x, p.y]), [[0, 0], [348, 0], [0, 456], [348, 456]]);
    assert.deepEqual(layerGrid(same(3)).map(p => p.y), [0, 0, 0]);
    // a wide picture in column 2 pushes column 3 right for every row; a tall one in row 1 pushes row 2 down
    const mixed = layerGrid([box(300, 400), box(700, 400), box(300, 600), box(300, 400), box(300, 400)]);
    assert.deepEqual(mixed.map(p => [p.x, p.y]), [[0, 0], [348, 0], [1096, 0], [0, 656], [348, 656]]);
});

test("column and row layouts (fallbacks)", () => {
    const box = (width, height) => ({ width, height });
    const slots = layerColumn(Array.from({ length: 6 }, () => box(300, 300)));
    assert.deepEqual(slots.map(s => s.x > 0 ? 1 : 0), [0, 0, 0, 1, 1, 1]);
    assert.deepEqual(layerColumn(Array.from({ length: 4 }, () => box(300, 300))).map(s => s.x), [0, 0, 0, 0]);
    // real sizes: the second column starts past the widest picture of the first
    assert.equal(layerColumn([box(300, 400), box(900, 400), box(300, 400), box(300, 400), box(300, 400)])[3].x, 948);
    assert.deepEqual(layerRow([box(300, 400), box(711, 400), box(400, 400)]).map(s => s.x), [0, 348, 1107]);
});

const frameOf = (nodes) => {
    const l = Math.min(...nodes.map(n => n.position.x)), t = Math.min(...nodes.map(n => n.position.y));
    const r = Math.max(...nodes.map(n => n.position.x + n.width)), b = Math.max(...nodes.map(n => n.position.y + n.height));
    return { position: { x: l - 24, y: t - 64 }, width: r - l + 48, height: b - t + 88 };
};

test("default grid with nodes below: still one row to the right, and the group frame holds nothing else", () => {
    const nodes = [node("a", 0, 0), node("busy", 0, 360), node("busy2", 400, 360)];
    const out = placeLayerNodes(nodes, { anchorId: "a", ids: ["l2", "l3"], type: "image", metadata: {}, groupId: "g" });
    const group = out.filter(n => canvasGroupOf(n)?.id === "g");
    assert.deepEqual(group.map(n => n.id), ["a", "l2", "l3"]);
    assert.deepEqual(group.map(n => n.position.y), [0, 0, 0]);
    assert.ok(group[0].position.x < group[1].position.x && group[1].position.x < group[2].position.x, "left to right in order");
    const frame = frameOf(group);
    for (const other of out.filter(n => !canvasGroupOf(n))) assert.ok(!overlap(frame, other), `${other.id} is inside the group frame`);
});

test("boxed in on both sides: layers still never cover another node", () => {
    const nodes = [node("a", 0, 0), node("below", 0, 360), node("right", 360, 0)];
    const out = placeLayerNodes(nodes, { anchorId: "a", ids: ["l2", "l3"], type: "image", metadata: {}, groupId: "g" });
    const added = out.filter(n => n.id.startsWith("l"));
    for (const l of added) for (const other of out.filter(n => !n.id.startsWith("l"))) assert.ok(!overlap(l, other), `${l.id} overlaps ${other.id}`);
    assert.equal(added[0].position.y, added[1].position.y, "the slid layers still form a row");
    assert.ok(added[0].position.x < added[1].position.x);
    assert.ok(added[0].position.x === 0 || added[0].position.y === 0, "lined up with the background's left or top edge");
});

test("5 layers next to busy neighbours (the 12-09 report): the grid of 3 + 2 starts at the background", () => {
    const anchor = node("a", -3078, 3449, { width: 223, height: 400 });
    const nodes = [
        node("dogInKitchen", -3608, 3352, { width: 223, height: 400 }),
        node("crocodile", -3095, 2834, { width: 223, height: 400 }),
        node("dogAlone", -3598, 4044, { width: 400, height: 400 }),
        anchor,
    ];
    const ids = ["l2", "l3", "l4", "l5"];
    let out = placeLayerNodes(nodes, { anchorId: "a", ids, type: "image", metadata: {}, groupId: "g", cellHeight: 400 });
    out = settleLayerNodes(out, { anchorId: "a", ids, sizes: Array.from({ length: 5 }, () => ({ width: 223, height: 400 })) });
    const pos = Object.fromEntries(out.map(n => [n.id, n.position]));
    assert.deepEqual([pos.l2.y, pos.l3.y], [3449, 3449], "first row level with the background");
    assert.deepEqual([pos.l2.x, pos.l3.x], [-3078 + 271, -3078 + 542]);
    assert.deepEqual([pos.l4.x, pos.l5.x], [-3078, -3078 + 271], "second row starts under the background");
    assert.equal(pos.l4.y, pos.l5.y);
});

test("a wide node right under the background: the column slides down, still under the background", () => {
    const nodes = [node("a", 0, 0), node("wide", -400, 330, { width: 2000, height: 300 })];
    const out = placeLayerNodes(nodes, { anchorId: "a", ids: ["l2", "l3"], type: "image", metadata: {}, groupId: "g" });
    const [l2, l3] = ["l2", "l3"].map(id => out.find(n => n.id === id));
    const column = l2.position.x === 0 && l3.position.x === 0;
    const row = l2.position.y === 0 && l3.position.y === 0;
    assert.ok(column || row);
    for (const l of [l2, l3]) assert.ok(!overlap(l, out.find(n => n.id === "wide")));
});

test("blocked on every side with 5 layers: the slid layers form their own 2 x 2 grid lined up with the background", () => {
    const nodes = [node("a", 0, 0), node("under", -300, 330, { width: 560, height: 300 }), node("beside", 340, 0, { width: 560, height: 300 })];
    const ids = ["l2", "l3", "l4", "l5"];
    const out = placeLayerNodes(nodes, { anchorId: "a", ids, type: "image", metadata: {}, groupId: "g" });
    const p = Object.fromEntries(out.map(n => [n.id, n.position]));
    for (const l of ids) for (const other of ["a", "under", "beside"]) assert.ok(!overlap(out.find(n => n.id === l), out.find(n => n.id === other)), `${l} overlaps ${other}`);
    assert.ok(p.l2.y === p.l3.y && p.l4.y === p.l5.y && p.l2.x === p.l4.x && p.l3.x === p.l5.x && p.l4.y > p.l2.y, JSON.stringify(p));
    assert.ok(p.l2.x === 0 || p.l2.y === 0, "lined up with the background's left or top edge");
});

test("with the real picture sizes the layers are laid out again, packed and in order", () => {
    const nodes = [node("a", 0, 0, { width: 560, height: 400 }), node("busy", 0, 470, { width: 560, height: 400 })];
    let out = placeLayerNodes(nodes, { anchorId: "a", ids: ["l2", "l3"], type: "image", metadata: {}, groupId: "g", cellHeight: 400 });
    out = settleLayerNodes(out, { anchorId: "a", ids: ["l2", "l3"], sizes: [{ width: 300, height: 400 }, { width: 711, height: 400 }, { width: 400, height: 400 }] });
    const [l2, l3] = ["l2", "l3"].map(id => out.find(n => n.id === id));
    assert.deepEqual([l2.position, l3.position], [{ x: 348, y: 0 }, { x: 1107, y: 0 }], "row right next to the 300-wide background");
    assert.deepEqual([l2.width, l3.width], [711, 400]);
    assert.equal(l2.lwLayer.placedAt, undefined, "the bookkeeping is dropped once settled");
});

test("layers moved by hand before the pictures load are left where they are", () => {
    let out = placeLayerNodes([node("a", 0, 0)], { anchorId: "a", ids: ["l2"], type: "image", metadata: {}, groupId: "g" });
    out = out.map(n => n.id === "l2" ? { ...n, position: { x: 999, y: 999 } } : n);
    out = settleLayerNodes(out, { anchorId: "a", ids: ["l2"], sizes: [{ width: 200, height: 300 }, { width: 200, height: 300 }] });
    assert.deepEqual(out.find(n => n.id === "l2").position, { x: 999, y: 999 });
});

test("a tall subject: placeholder spacing already leaves room for the taller pictures", () => {
    const out = placeLayerNodes([node("a", 0, 0, { height: 400 })], { anchorId: "a", ids: ["l2", "l3", "l4"], type: "image", metadata: {}, groupId: "g", cellHeight: 700 });
    assert.equal(out.find(n => n.id === "l3").position.y, 756, "2 x 2: the second row starts below 700-tall pictures");
});

test("every layer is wired to the subject the generating node came from", () => {
    const conns = [{ id: "c1", fromNodeId: "src", toNodeId: "a" }, { id: "c2", fromNodeId: "a", toNodeId: "x" }];
    let n = 0;
    const out = linkLayerNodes(conns, { anchorId: "a", ids: ["l2", "l3"], createId: () => `new${++n}` });
    assert.deepEqual(out.slice(2).map(c => [c.fromNodeId, c.toNodeId]), [["src", "l2"], ["src", "l3"]]);
    const bare = linkLayerNodes([], { anchorId: "a", ids: ["l2"], createId: () => "k" });
    assert.deepEqual(bare.map(c => [c.fromNodeId, c.toNodeId]), [["a", "l2"]], "no subject: hang off the generating node");
});

test("a later single-image result clears the layer label", () => {
    const nodes = [node("a", 0, 0, { lwLayer: { index: 1, total: 3 } })];
    assert.equal(layerLabel(clearLayerLabel(nodes, "a")[0]), null);
    const plain = [node("b", 0, 0)];
    assert.equal(clearLayerLabel(plain, "b"), plain);
});

test("bundle uses the layer module at both generation paths and shows the label", () => {
    assert.match(bundle, /from"\.\.\/canvas-layers\.js\?v=20261210-layers-01"/);
    assert.match(bundle, /lwPlaceLayerImages\(pl,\{anchorId:qr,setNodes:_,setConnections:ee,/);
    assert.match(bundle, /lwPlaceLayerImages\(yr,\{anchorId:O\.id,setNodes:_,setConnections:ee,/);
    assert.match(bundle, /cellHeight:K0\(1,1,n\)\.height\}\)\);Promise\.all\(images\.map\(/);
    assert.match(bundle, /sizes\.every\(Boolean\)&&t\(l=>lwSettleLayerNodes\(l,\{anchorId:e,ids:a,sizes\}\)\)/);
    assert.match(bundle, /function Yze\(\{node:e\}\)\{const t=lwLayerLabel\(e\)\|\|\(/);
    assert.doesNotMatch(bundle, /\(d\.width\+48\)\*\(m\+1\)/, "the old row-to-the-right placement is gone");
    assert.equal((html.match(/\.\/assets\/index-B2KJ37fm\.js\?v=20261215-glass-01/g) || []).length, 2);
});

test("group frames stay usable while the hidden account menu (role=dialog) sits in the page", async () => {
    const ui = await read("account-ui.js");
    assert.match(ui, /class="lw-acct-panel\$\{user \? " is-menu" : ""\}\$\{justOpened \? " lw-pop-in" : ""\}" role="dialog"/, "the account panel is always in the page as a dialog");
    assert.match(ui, /\.lw-acct-panel\{[^}]*display:none\}/, "and hidden until opened");
    // So the canvas may only stop group dragging / resizing / Delete / Alt+G for a dialog that is actually showing.
    assert.match(bundle, /!yc\.current&&!\[\.\.\.document\.querySelectorAll\('\[role="dialog"\]'\)\]\.some\(lwD=>lwD\.getClientRects\(\)\.length>0\),/);
    assert.doesNotMatch(bundle, /!document\.querySelector\('\[role="dialog"\]'\)/);
});
