import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const image = bundle.slice(bundle.indexOf("function CanvasOptimizedImage("), bundle.indexOf("function canvasPreviewCache("));

// 2026-12-30 用户：拖动画布时图片一闪一闪、卡。节点进视口重新挂上时先用了原图，下一刻才换成预览图。
test("需要预览图的图片挂上时不先用原图：先拿内存里现成的预览，没有就显示占位", () => {
    assert.match(image, /\[d,f\]=c\.useState\(\(\)=>a\?peekCanvasPreview\(i,lwMaxEdge\):n\)/);
    assert.match(image, /return f\(peekCanvasPreview\(i,lwMaxEdge\)\),acquireCanvasPreview\(/);
    assert.doesNotMatch(image, /return f\(n\),acquireCanvasPreview\(/);
    assert.match(bundle, /function peekCanvasPreview\(key,maxEdge=1280\)\{.*return own\?\.url\|\|other\?\.url\|\|""\}/);
});

test("视口外预留约 480 屏幕像素，内存里留 256 张预览图", () => {
    assert.match(bundle, /canvasOverscan=Math\.max\(240,Math\.min\(2400,480\/Math\.max\(oe\.k,\.05\)\)\)/);
    assert.match(bundle, /if\(e\.size<=256\)return;/);
});
