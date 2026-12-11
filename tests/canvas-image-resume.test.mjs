import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

// 2026-12-11：用户问「土豆渠道是不是有图没有接收到」。查访问日志：11:20 页面刷新时 6 张图在半路——
// 3 张刚出图、下载被切断，3 张还在生成、刷新后没人再查。原因是异步出图的任务号只在页面内存里，
// 打开画布时所有「生成中」的节点都被标成「页面刷新后生成已中断」。用户说「修好它」：
// 拿到任务号就存进节点（imagePendingTask）并马上保存，打开画布时接着查结果、下载图片（和视频的 videoPendingTask 一样）。

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("the task number reaches the node as soon as the provider answers the submit", () => {
    assert.match(bundle, /const h=imageTaskIdentifier\(m\.data\);if\(h\)try\{i\?\.\(\{progress:10,stage:"generating",lwImageTask:\{id:h\}\}\)\}catch\{\}return h\?pollImageTask\(e,h,o,i\):Qq\(m\.data\)\}/);
    assert.match(bundle, /function createGenerationProgressUpdater\(e,t\)\{let n=-1,r="";globalThis\.__lwGenerationRestart\?\.delete\(e\);return o=>\{if\(o&&typeof o=="object"&&o\.lwImageTask\?\.id\)lwMarkImageTask\(e,o\.lwImageTask\);/);
    assert.match(bundle, /function lwMarkImageTask\(e,t\)\{t\?\.id&&globalThis\.__lwMarkImageTask\?\.\(e,t\)\}/);
    // stored on the node with the generation it belongs to, and saved shortly after (like video tasks)
    assert.match(bundle, /globalThis\.__lwMarkImageTask=\(lwId,lwTask\)=>\{_\(n=>n\.map\(x=>x\.id===lwId&&x\.type===Ne\.Image&&x\.metadata\?\.status===ua\?\{\.\.\.x,metadata:\{\.\.\.x\.metadata,imagePendingTask:\{id:String\(lwTask\.id\),forStart:x\.metadata\?\.generationStartedAt,submittedAt:new Date\(\)\.toISOString\(\)\}\}\}:x\)\),setTimeout\(\(\)=>lwThRef\.current\?\.\(!1,!0\),600\)\};/);
    assert.match(bundle, /globalThis\.__lwMarkVideoTask=void 0;globalThis\.__lwMarkImageTask=void 0/);
    // once the picture arrives the task number is dropped
    assert.match(bundle, /metadata:\{\.\.\.f\.metadata,\.\.\.pendingRemoteImageMetadata\(e,f\.width,f\.height\),\.\.\.o,imagePendingTask:void 0\}/);
});

test("opening the canvas keeps resumable pictures generating instead of marking them interrupted", () => {
    assert.match(bundle, /return n\.metadata\?\.status==="loading"&&!\(n\.type===Ne\.Video&&n\.metadata\?\.videoPendingTask\?\.id\)&&!lwResumableImageTask\(n\)\?\{\.\.\.n,metadata:\{\.\.\.n\.metadata,status:"error",errorDetails:LW_RELOAD_INTERRUPTED\}\}:n\}\)\}/);
    assert.match(bundle, /LW_RELOAD_INTERRUPTED="页面刷新后生成已中断，请重新生成。"/);
});

test("only a task of this very generation, under 24 hours old, is picked up again", () => {
    const start = bundle.indexOf("const LW_IMAGE_TASK_RESUME_MS=");
    const source = bundle.slice(start, bundle.indexOf("?t:null}", start) + "?t:null}".length);
    const context = { Ne: { Image: "image", Video: "video" }, Date };
    vm.runInNewContext(`${source};this.check=lwResumableImageTask;`, context);
    const now = new Date().toISOString();
    const node = (task, extra = {}) => ({ type: "image", metadata: { status: "loading", generationStartedAt: "2026-12-11T03:19:40.000Z", imagePendingTask: task, ...extra } });
    const task = { id: "task_1", forStart: "2026-12-11T03:19:40.000Z", submittedAt: now };
    assert.equal(context.check(node(task)), task);
    assert.equal(context.check(node({ ...task, forStart: "2026-12-11T03:00:00.000Z" })), null, "the node was generated again since: old task number");
    assert.equal(context.check(node({ ...task, forStart: undefined })), null);
    assert.equal(context.check(node({ ...task, submittedAt: new Date(Date.now() - 25 * 3600e3).toISOString() })), null, "older than a day");
    assert.equal(context.check(node({ ...task, id: "" })), null);
    assert.equal(context.check(node(undefined)), null);
    assert.equal(context.check({ ...node(task), type: "video" }), null);

    // opening the project: that picture stays generating, a picture without a usable task still fails
    const n4e = bundle.slice(bundle.indexOf("function n4e("), bundle.indexOf("function ZM("));
    vm.runInNewContext(`${n4e};this.load=n4e;`, Object.assign(context, { ZM: (n) => n }));
    const [kept, stale, plain] = context.load([node(task), node({ ...task, forStart: "2026-12-11T03:00:00.000Z" }), node(undefined)]);
    assert.equal(kept.metadata.status, "loading");
    assert.equal(stale.metadata.status, "error");
    assert.equal(stale.metadata.errorDetails, "页面刷新后生成已中断，请重新生成。");
    assert.equal(plain.metadata.status, "error");
});

test("the canvas polls the saved task again, downloads the picture, and settles the 图片生成 node with it", () => {
    const start = bundle.indexOf("vn.current.forEach(n=>{if(n.type===Ne.Image){");
    assert.ok(start > 0);
    const body = bundle.slice(start, bundle.indexOf("const lwTask=n.metadata?.videoPendingTask;", start));
    assert.match(body, /const lwImg=lwResumableImageTask\(n\);if\(n\.metadata\?\.status!==ua\|\|!lwImg\|\|Sa\.current\.has\(n\.id\)\)return;const lwCtl=Ca\(n\.id,n\.id,n\.id\)/);
    // the channel is worked out from the node like 重新生成 does, then the same poll, skipping its first 10 s wait
    assert.match(body, /const lwBase=Q0\(Xr\.getState\(\)\.config,n,"image"\),lwSe=RX\(ll\(lwBase,lwBase\.model\|\|lwBase\.imageModel\)\),lwAll=\(await pollImageTask\(lwSe,lwImg\.id,lwCtl\.signal,createGenerationProgressUpdater\(n\.id,_\),!0\)\)/);
    assert.match(bundle, /async function pollImageTask\(e,t,n,r,lwResume\)\{let o=0;isTudouSite\(e\)&&!lwResume&&await STe\(1e4,n\);/);
    assert.match(body, /isTudouSite\(lwSe\)\?tudouResultUrl\(img\.dataUrl\):img\.dataUrl/);
    assert.match(body, /queueCanvasGeneratedImageCache\(\{source:lwAll\[0\]\.dataUrl,nodeId:n\.id,setNodes:_,referenceNode:null,pendingMetadata:lwDone,/);
    // a failed or vanished task ends as a normal error on the node, and the task number is dropped
    assert.match(body, /catch\(lwErr\)\{if\(ig\(lwErr\)\)return;const lwMsg=th\(lwErr,"请求失败"\);reportCanvasError\(e,lwErr,lwMsg\),_\(Rr=>Rr\.map\(Cr=>Cr\.id===n\.id\?\{\.\.\.Cr,metadata:\{\.\.\.Cr\.metadata,status:jl,errorDetails:lwMsg,imagePendingTask:void 0\}\}:Cr\)\)/);
    assert.match(body, /finally\{Xo\(n\.id,lwCtl\)\}/);
    // the 图片生成 node that started it goes back to generating, then success / error with its picture
    assert.match(body, /lwOwnerState\(x=>x\.metadata\?\.status===jl&&x\.metadata\?\.errorDetails===LW_RELOAD_INTERRUPTED,\{status:ua,errorDetails:void 0\}\)/);
    assert.match(body, /lwOwnerState\(x=>x\.metadata\?\.status===ua,\{status:da,errorDetails:void 0\}\)/);
});

test("this release is v1.2 and its note says pictures come back after a refresh", () => {
    const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    assert.equal(block.version, "v1.2");
    assert.equal(block.for, "index-B2KJ37fm.js?v=20261211-resume-01");
    assert.match(block.items.join(""), /刷新页面/);
    assert.doesNotMatch(block.items.join(""), /土豆|tudou/i, "channels are named 渠道 N to users");
});
