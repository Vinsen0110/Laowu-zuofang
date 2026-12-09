import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { canvasGroupOf } from "../canvas-groups.js";
import { clearLayerLabel, layerColumn, layerLabel, layerRow, linkLayerNodes, placeLayerNodes, settleLayerNodes } from "../canvas-layers.js";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");
const [bundle, html] = await Promise.all([read("assets/index-B2KJ37fm.js"), read("index.html")]);

const node = (id, x, y, extra = {}) => ({ id, type: "image", position: { x, y }, width: 300, height: 300, metadata: {}, ...extra });
const overlap = (a, b) => a.position.x < b.position.x + b.width && a.position.x + a.width > b.position.x &&
    a.position.y < b.position.y + b.height && a.position.y + a.height > b.position.y;

test("layers go in one column under the generating node, in order, all in one group", () => {
    const nodes = [node("src", -500, 0), node("a", 0, 0)];
    const out = placeLayerNodes(nodes, { anchorId: "a", ids: ["l2", "l3"], type: "image", metadata: { prompt: "龙和公鸡在云海上" }, groupId: "g1" });
    assert.deepEqual(out.map(n => n.id), ["src", "a", "l2", "l3"]);
    const [, a, l2, l3] = out;
    assert.equal(l2.position.x, 0);
    assert.equal(l3.position.x, 0);
    assert.ok(l2.position.y > a.position.y + a.height && l3.position.y > l2.position.y + l2.height);
    assert.deepEqual(out.slice(1).map(layerLabel), ["图层 1 · 背景", "图层 2", "图层 3"]);
    for (const n of out.slice(1)) assert.equal(canvasGroupOf(n).id, "g1");
    assert.equal(canvasGroupOf(a).name, "图层 · 龙和公鸡在云海上");
    assert.equal(canvasGroupOf(out[0]), null, "the subject stays outside the group");
});

test("more than 4 layers use two columns, first column filled first", () => {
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

test("space under the node taken: layers go in a row to its right, and the group frame holds nothing else", () => {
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
    const column = added.every(l => l.position.x === 0) && added[0].position.y < added[1].position.y;
    const row = added.every(l => l.position.y === 0) && added[0].position.x < added[1].position.x;
    assert.ok(column || row, "still lined up with the background, only slid along one axis");
});

test("5 layers next to busy neighbours (the 12-09 report): every column lines up with the background", () => {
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
    assert.equal(pos.l2.x, -3078);
    assert.equal(pos.l3.x, -3078);
    assert.equal(pos.l4.x, pos.l5.x);
    assert.equal(pos.l4.y, -0 + 3449, "second column starts level with the background");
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

test("blocked with 5 layers: the slid layers form their own tidy column under the background", () => {
    const nodes = [node("a", 0, 0), node("under", -300, 330, { width: 560, height: 300 }), node("beside", 340, 0, { width: 560, height: 300 })];
    const ids = ["l2", "l3", "l4", "l5"];
    const out = placeLayerNodes(nodes, { anchorId: "a", ids, type: "image", metadata: {}, groupId: "g" });
    const p = Object.fromEntries(out.map(n => [n.id, n.position]));
    for (const l of ids) for (const other of ["a", "under", "beside"]) assert.ok(!overlap(out.find(n => n.id === l), out.find(n => n.id === other)), `${l} overlaps ${other}`);
    const column = ids.every(l => p[l].x === 0) && ids.every((l, i) => !i || p[l].y > p[ids[i - 1]].y);
    const row = p.l2.y === 0 && p.l3.y === 0 && p.l4.y === 0 && p.l2.x < p.l3.x && p.l3.x < p.l4.x;
    assert.ok(column || row, JSON.stringify(p));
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
    const out = placeLayerNodes([node("a", 0, 0, { height: 400 })], { anchorId: "a", ids: ["l2"], type: "image", metadata: {}, groupId: "g", cellHeight: 700 });
    assert.equal(out.find(n => n.id === "l2").position.y, 756);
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
    assert.match(bundle, /from"\.\.\/canvas-layers\.js\?v=20261209-layers-06"/);
    assert.match(bundle, /lwPlaceLayerImages\(pl,\{anchorId:qr,setNodes:_,setConnections:ee,/);
    assert.match(bundle, /lwPlaceLayerImages\(yr,\{anchorId:O\.id,setNodes:_,setConnections:ee,/);
    assert.match(bundle, /cellHeight:K0\(1,1,n\)\.height\}\)\);Promise\.all\(images\.map\(/);
    assert.match(bundle, /sizes\.every\(Boolean\)&&t\(l=>lwSettleLayerNodes\(l,\{anchorId:e,ids:a,sizes\}\)\)/);
    assert.match(bundle, /function Yze\(\{node:e\}\)\{const t=lwLayerLabel\(e\)\|\|\(/);
    assert.doesNotMatch(bundle, /\(d\.width\+48\)\*\(m\+1\)/, "the old row-to-the-right placement is gone");
    assert.equal((html.match(/index-B2KJ37fm\.js\?v=20261209-groupfix-01/g) || []).length, 2);
});

test("group frames stay usable while the hidden account menu (role=dialog) sits in the page", async () => {
    const ui = await read("account-ui.js");
    assert.match(ui, /class="lw-acct-panel\$\{user \? " is-menu" : ""\}" role="dialog"/, "the account panel is always in the page as a dialog");
    assert.match(ui, /\.lw-acct-panel\{[^}]*display:none\}/, "and hidden until opened");
    // So the canvas may only stop group dragging / resizing / Delete / Alt+G for a dialog that is actually showing.
    assert.match(bundle, /!yc\.current&&!\[\.\.\.document\.querySelectorAll\('\[role="dialog"\]'\)\]\.some\(lwD=>lwD\.getClientRects\(\)\.length>0\),/);
    assert.doesNotMatch(bundle, /!document\.querySelector\('\[role="dialog"\]'\)/);
});
