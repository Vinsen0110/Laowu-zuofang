import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
    DOODLE_PROMPT, compactSketchOperations, doodleGenerationNode, doodleSession, doodleWorkingImage, doodleWorkingSize,
    drawSketchShape, freeSpotRight, isSketchShape, shapeIsBigEnough, sketchShapeOutline,
} from "../canvas-doodle.js";

// 2026-12-10：用户要求「涂鸦」能当标注用：工具栏里找得到（10-23 精简工具栏后它没了入口），
// 能画方框/圆圈/箭头，保存后和原图连线、能接着改，还能一键「按标注改图」。
// 用户随后定了：只在输入的图（上传的图片节点）上用，生成出来的图不给。

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");
const [bundle, html, theme] = await Promise.all([read("assets/index-B2KJ37fm.js"), read("index.html"), read("theme.css")]);

const op = (type, a, b, extra = {}) => ({ id: type, type, color: "#ff3b30", size: 6, points: [a, b], translateX: 0, translateY: 0, ...extra });

test("shapes: outlines for clicking and the selection box", () => {
    assert.ok(isSketchShape({ type: "rect" }) && isSketchShape({ type: "ellipse" }) && isSketchShape({ type: "arrow" }));
    assert.ok(!isSketchShape({ type: "stroke" }) && !isSketchShape({ type: "text" }) && !isSketchShape(null));
    assert.deepEqual(sketchShapeOutline(op("rect", { x: 10, y: 20 }, { x: 110, y: 70 })),
        [{ x: 10, y: 20 }, { x: 110, y: 20 }, { x: 110, y: 70 }, { x: 10, y: 70 }, { x: 10, y: 20 }]);
    const ring = sketchShapeOutline(op("ellipse", { x: 0, y: 0 }, { x: 200, y: 100 }));
    assert.equal(ring.length, 33);
    assert.ok(Math.abs(Math.max(...ring.map(p => p.x)) - 200) < 1e-9 && Math.abs(Math.min(...ring.map(p => p.y))) < 1e-9);
    const arrow = sketchShapeOutline(op("arrow", { x: 0, y: 0 }, { x: 100, y: 0 }));
    assert.deepEqual(arrow[1], { x: 100, y: 0 }, "the tip");
    assert.ok(arrow[2].x < 100 && arrow[4].x < 100 && Math.sign(arrow[2].y) === -Math.sign(arrow[4].y) && arrow[2].y !== 0, "head wings either side of the tip");
    assert.ok(shapeIsBigEnough(op("rect", { x: 0, y: 0 }, { x: 10, y: 0 })));
    assert.ok(!shapeIsBigEnough(op("rect", { x: 5, y: 5 }, { x: 6, y: 6 })), "a stray click is not a shape");
});

test("shapes draw with the mark's colour and width", () => {
    const calls = [];
    const ctx = new Proxy({}, {
        get: (t, k) => (k in t ? t[k] : (...args) => calls.push([k, ...args])),
        set: (t, k, v) => { t[k] = v; calls.push([`=${String(k)}`, v]); return true; },
    });
    drawSketchShape(ctx, op("rect", { x: 30, y: 40 }, { x: 10, y: 20 }, { color: "#0a84ff", size: 8 }));
    assert.deepEqual(calls.find(c => c[0] === "rect"), ["rect", 10, 20, 20, 20], "dragging up-left still makes a proper box");
    assert.ok(calls.some(c => c[0] === "=strokeStyle" && c[1] === "#0a84ff") && calls.some(c => c[0] === "=lineWidth" && c[1] === 8));
    calls.length = 0;
    drawSketchShape(ctx, op("arrow", { x: 0, y: 0 }, { x: 100, y: 0 }));
    assert.ok(calls.some(c => c[0] === "fill"), "arrow head is filled");
    calls.length = 0;
    drawSketchShape(ctx, op("ellipse", { x: 0, y: 0 }, { x: 100, y: 50 }));
    assert.deepEqual(calls.find(c => c[0] === "ellipse").slice(1, 5), [50, 25, 50, 25]);
    calls.length = 0;
    drawSketchShape(ctx, { type: "stroke" });
    assert.equal(calls.length, 0, "not a shape: left to the editor's own drawing");
});

test("opening the editor: a marked picture reopens the original with its marks; anything else starts clean", () => {
    const marks = [op("rect", { x: 1, y: 2 }, { x: 30, y: 40 })];
    const nodes = [
        { id: "src", metadata: { content: "blob:src" } },
        { id: "pic", metadata: { content: "blob:pic", lwDoodle: { sourceId: "src", operations: marks } } },
        { id: "orphan", metadata: { content: "blob:orphan", lwDoodle: { sourceId: "gone", operations: marks } } },
    ];
    assert.deepEqual(doodleSession(nodes, "pic"), { base: "blob:src", operations: marks, sourceId: "src", targetId: "pic" });
    assert.deepEqual(doodleSession(nodes, "src"), { base: "blob:src", operations: [], sourceId: "src", targetId: null });
    assert.deepEqual(doodleSession(nodes, "orphan"), { base: "blob:orphan", operations: [], sourceId: "orphan", targetId: null },
        "original deleted: draw on top of the marked picture, save as a new one");
    assert.equal(doodleSession(nodes, "nope"), null);
});

test("按标注改图 a second time reuses the generation node already hanging off the marked picture", () => {
    const isGen = n => n.title === "图片生成";
    const nodes = [{ id: "pic", title: "涂鸦标注" }, { id: "g", title: "图片生成" }, { id: "t", title: "文本" }];
    assert.equal(doodleGenerationNode(nodes, [{ fromNodeId: "pic", toNodeId: "t" }, { fromNodeId: "pic", toNodeId: "g" }], "pic", isGen).id, "g");
    assert.equal(doodleGenerationNode(nodes, [{ fromNodeId: "x", toNodeId: "g" }], "pic", isGen), null);
});

test("new pictures go right of the original, and below the last one when that spot is taken", () => {
    const src = { id: "src", position: { x: 0, y: 0 }, width: 560, height: 400 };
    const size = { width: 300, height: 400 };
    assert.deepEqual(freeSpotRight([src], src, size), { x: 656, y: 0 });
    const first = { id: "a", position: { x: 656, y: 0 }, ...size };
    assert.deepEqual(freeSpotRight([src, first], src, size), { x: 656, y: 456 });
    const second = { id: "b", position: { x: 656, y: 456 }, ...size };
    assert.deepEqual(freeSpotRight([src, first, second], src, size), { x: 656, y: -456 });
});

test("big pictures are scaled down before editing (a 3072 × 5504 one opened blank in Safari)", () => {
    assert.deepEqual(doodleWorkingSize(1024, 1536), { width: 1024, height: 1536, scale: 1 });
    assert.deepEqual(doodleWorkingSize(4096, 2304), { width: 4096, height: 2304, scale: 1 });
    const tall = doodleWorkingSize(3072, 5504);
    assert.deepEqual([tall.width, tall.height], [2286, 4096]);
    const square = doodleWorkingSize(4096, 4096);
    assert.ok(square.width * square.height <= 16_000_000 && square.width === square.height);
    const eightK = doodleWorkingSize(10880, 6120);
    assert.equal(eightK.width, 4096);
    assert.ok(eightK.width * eightK.height <= 16_777_216);

    const small = { naturalWidth: 800, naturalHeight: 600 };
    assert.equal(doodleWorkingImage(small, {}), small, "small pictures are used as they are");
    const drawn = [];
    const doc = { createElement: () => ({ getContext: () => ({ drawImage: (...a) => drawn.push(a) }) }) };
    const big = { naturalWidth: 3072, naturalHeight: 5504 };
    const copy = doodleWorkingImage(big, doc);
    assert.deepEqual([copy.width, copy.height], [2286, 4096]);
    assert.deepEqual(drawn, [[big, 0, 0, 2286, 4096]]);
});

test("saved marks are rounded to 0.1 px", () => {
    const [m] = compactSketchOperations([{ type: "stroke", translateX: 1.234, points: [{ x: 1.26, y: 2.04 }] }]);
    assert.deepEqual(m.points, [{ x: 1.3, y: 2 }]);
    assert.equal(m.translateX, 1.2);
    assert.deepEqual(compactSketchOperations(null), []);
});

test("the instruction asks for the marks to be gone in the result", () => {
    assert.match(DOODLE_PROMPT, /按图中的标注修改/);
    assert.match(DOODLE_PROMPT, /不要保留任何标注/);
});

test("bundle: 涂鸦编辑 is on the input picture bar (not generated pictures) and the editor uses the shapes", () => {
    assert.match(bundle, /from"\.\.\/canvas-doodle\.js\?v=20261210-doodle-03"/);
    assert.match(bundle, /r\.onload=\(\)=>\{if\(n\)return;const lwImg=lwDoodleWorkingImage\(r\),lwM=Math\.max\(lwImg\.naturalWidth\|\|lwImg\.width\|\|1,/);
    assert.match(bundle, /setImage\(lwImg\),setError\(""\)\}/);
    assert.match(bundle, /ge=new Set\(\["reversePrompt","doodle","crop","split"\]\)/);
    assert.match(bundle, /visible:e=>e\.type===Ne\.Image&&!!e\.metadata\?\.content&&e\.metadata\?\.status!=="loading",run:\(e,t\)=>t\.onDoodleEdit\(e\)/);
    // drawing, clicking and the selection box know the shapes
    assert.match(bundle, /\}else if\(lwIsSketchShape\(t\)\)\{lwDrawSketchShape\(e,t\)\}else\{/);
    assert.match(bundle, /const d=lwIsSketchShape\(a\)\?lwSketchShapeOutline\(a\):Array\.isArray\(a\.points\)/);
    assert.match(bundle, /const o=lwIsSketchShape\(t\)\?lwSketchShapeOutline\(t\):Array\.isArray\(t\.points\)/);
    for (const [value, label] of [["rect", "方框"], ["ellipse", "圆圈"], ["arrow", "箭头"]]) {
        assert.ok(bundle.includes(`{value:"${value}",label:y.jsxs("span"`) && bundle.includes(`"${label}"]})}`), label);
    }
    assert.match(bundle, /interactionRef\.current=\{mode:"shape",operation:\{id:sketchOperationId\(\),type:tool,color,size:brushSize,points:\[r,\{\.\.\.r\}\]/);
    assert.match(bundle, /lwShapeIsBigEnough\(t\)\?\(commitOperations\(e=>\[\.\.\.e,t\]\),setSelectedId\(t\.id\)\)/);
    // line width and text size follow the picture size
    assert.match(bundle, /setBrushSize\(Math\.max\(4,Math\.min\(40,Math\.round\(lwM\/120\/2\)\*2\)\)\),setFontSize\(/);
    // buttons stay top right: 取消 / 保存为新图片 / 按标注改图
    assert.match(bundle, /"data-doodle-actions":!0,className:"ml-auto flex shrink-0 items-center gap-2 pr-8"/);
    // narrow windows: the buttons drop to their own row instead of sliding over the tools
    assert.match(bundle, /"data-doodle-toolbar":!0,className:"mb-3 flex flex-wrap items-start gap-2"/);
    assert.match(bundle, /className:"flex min-w-0 flex-wrap items-center gap-2",style:\{flex:"1 1 520px"\},children:\[y\.jsx\(Bd,\{value:tool,/);
    assert.match(bundle, /onClick:\(\)=>save\("edit"\),children:"按标注改图"\}\)/);
    assert.match(bundle, /onClick:\(\)=>save\("save"\),children:"\\u4FDD\\u5B58\\u4E3A\\u65B0\\u56FE\\u7247"\}\)/);
    assert.match(bundle, /await r\(await sketchCanvasBlob\(e\),\{operations:cloneSketchOperations\(n\),edit:lwEdit\}\)/);
});

test("bundle: saving wires the picture to its original, keeps the marks, and 按标注改图 opens a generation node", () => {
    assert.match(bundle, /initialOperations:lwDS\.operations,open:!!sketchNode,onClose:\(\)=>setSketchNodeId\(null\),onSave:\(O,lwInfo\)=>saveDoodle\(sketchNode,O,lwInfo,lwDS\)\}\)\)\(lwDoodleSession\(B,sketchNode\.id\)/);
        assert.match(bundle, /lwMark=\{sourceId:lwSrc,operations:lwCompactSketchOperations\(lwInfo\?\.operations\)\}/);
    assert.match(bundle, /title:"涂鸦标注",position:lwFreeSpotRight\(vn\.current,lwFrom,le\)/);
    assert.match(bundle, /ee\(Mt=>\[\.\.\.Mt,\{id:cn\(\),fromNodeId:lwSrc,toNodeId:Ee\}\]\)/);
    assert.match(bundle, /lwOld=lwDoodleGenerationNode\(vn\.current,Jr\.current,Ee,QM\)/);
    assert.match(bundle, /lwAgentCreate\(Ne\.Image,\{x:lwSpot\.x\+lwSz\.width\/2,y:lwSpot\.y\+lwSz\.height\/2\},\{prompt:lwDoodlePrompt,composerContent:lwDoodlePrompt\}\)/);
    assert.match(bundle, /\},\[e,lwAgentCreate\]\),_u=c\.useCallback/);
    assert.match(bundle, /saveDoodle=c\.useCallback\(async\(O,K,lwInfo,lwDS\)=>\{if\(!O\?\.metadata\?\.content\|\|QM\(O\)\)return;/, "generated pictures are still refused");
    assert.match(bundle, /pv=vc&&!Ye&&!QM\(vc\)&&Yt===vc\.id\?vc:null/, "generated pictures get no hover bar, so no 涂鸦");
    assert.equal((html.match(/\.\/assets\/index-B2KJ37fm\.js\?v=20261210-doodle-07/g) || []).length, 2);
});

test("the account corner sits behind the doodle dialog, so it cannot cover 按标注改图 on narrower windows", () => {
    assert.match(theme, /body:has\(\[data-doodle-editor\]\) \.lw-acct\{z-index:999\}/);
    assert.match(html, /theme\.css\?v=20261210-doodle-01/);
});
