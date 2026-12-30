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

test("视口外预留约 480 屏幕像素，内存里留 256 张清晰预览（小预览不算）", () => {
    assert.match(bundle, /canvasOverscan=Math\.max\(240,Math\.min\(2400,480\/Math\.max\(oe\.k,\.05\)\)\)/);
    assert.match(bundle, /if\(big\.length<=256\)return;/);
});

// 用户：画布里只用预览图，双击「查看大图」才看原图
test("画布里比预览尺寸大的图一律用预览图，打开工程后后台给所有图做小预览并一直留着", () => {
    assert.match(image, /a=\(!r\|\|!o\|\|Math\.max\(r,o\)>lwMaxEdge\*1\.1\)&&t\.localCacheStatus!=="pending"/);
    assert.match(bundle, /lwWarmPreviews=c\.useEffect\(\(\)=>\{const tm=setTimeout\(\(\)=>warmCanvasSmallPreviews\(B\),1200\)/);
    const warm = bundle.slice(bundle.indexOf("function warmCanvasSmallPreviews("), bundle.indexOf("function canvasPreviewCache("));
    assert.match(warm, /acquireCanvasPreview\(key,src,w,h,!1,320\)/);
    assert.doesNotMatch(warm, /release/, "小预览拿了不放，一直留在内存里");
});

test("双击「查看大图」用的是原图", () => {
    const viewer = bundle.slice(bundle.indexOf("function Bke({node:e,onClose:t})"), bundle.indexOf("lw-viewer-download"));
    assert.match(viewer, /f=e\?\.metadata\?\.content/);
});

// 用户：缩放时还是会闪。跨 35%/45% 时两档预览切换：新图先解码好再换，img 不用地址当 key（不重建）
test("缩放切换预览档位不闪：先解码再换，图片元素不重建", () => {
    assert.equal((image.match(/h=g\.release;return decodeCanvasPreview\(g\.url\)\.then\(\(\)=>\{m&&f\(g\.url\)\}\)/g) || []).length, 2);
    assert.match(image, /if\(!a\)return lwSrcRef\.current=n,d&&d!==n\?decodeCanvasPreview\(n\)\.then\(\(\)=>\{m&&f\(n\)\}\):f\(n\)/);
    assert.match(image, /"contain"\}\}\):y\.jsx\("div",\{className:"canvas-image-preview-loading/);
    assert.match(bundle, /function decodeCanvasPreview\(url\)\{/);
});

// 用户：记住上一次打开的文件位置（Electron 关掉重开会忘），选工程文件夹和存图都从上次的位置开始
test("选工程文件夹、另存图片从上次的位置开始，那个位置没了就照默认打开", () => {
    assert.match(bundle, /const Q=await lwPick\(K,\{mode:"readwrite",id:"laowu-project"\},"project"\);lwPickerRemember\("project",Q\);/);
    assert.match(bundle, /lwPick\(o=>window\.showSaveFilePicker\(o\),\{id:"canvas-image-download"/);
    assert.match(bundle, /lwPickerRemember\("image-save",\$\)/);
    assert.match(bundle, /async function lwPick\(fn,opts,k\)\{const start=lwPickerLast\[k\];try\{return await fn\(start\?\{\.\.\.opts,startIn:start\}:opts\)\}catch\(e\)\{if\(!start\|\|e\?\.name==="AbortError"\)throw e;return await fn\(opts\)\}\}/);
});

// 12-30 用户：缩放后图片变成别的工程的图。缓存记号不能用工程里的相对路径（两个工程会有同名文件）
test("预览图缓存记号用全局唯一的 image: 键或这次打开的图片地址，不用相对路径", () => {
    assert.match(image, /i=canvasPreviewKey\(t,n\),/);
    assert.doesNotMatch(bundle, /i=t\.localAssetPath\|\|t\.storageKey\|\|n/);
    assert.match(bundle, /const key=canvasPreviewKey\(t,src\);/);
    assert.match(bundle, /function canvasPreviewKey\(t,src\)\{const sk=t\?\.storageKey;return typeof sk==="string"&&sk\.startsWith\("image:"\)\?sk:src\|\|t\?\.localAssetPath\|\|""\}/);
});
