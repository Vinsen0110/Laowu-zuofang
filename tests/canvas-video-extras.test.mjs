import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fetchApiMartResultVideo } from "../apimart-result-image.js";
import { cleanClientLog } from "../account/client-log.js";

// 2026-12-03：老的生图工程里没有视频文件夹，生成的视频容易存不下来；用户反馈想双击视频放大播放。

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const server = await readFile(new URL("../local-preview-server.mjs", import.meta.url), "utf8");

test("video and audio folders are made when the first file is saved into them (see project-folders.test.mjs)", () => {
    assert.match(bundle, /i=await e\.root\.getDirectoryHandle\(a,\{create:!0\}\)/);
    assert.doesNotMatch(bundle, /getDirectoryHandle\(lwDir,\{create:!0\}\)/);
});

test("a finished video the browser cannot download is fetched through our server", () => {
    assert.match(bundle, /const i=await lwFetchVideoViaServer\(e,l\.signal\);if\(i\)return await \$W\(i\),\{blob:i,lwRemoteUrl:e\}/);
    assert.match(bundle, /return\/\^https\?:\/\.test\(t\.content\)\?await\(e\.type===Ne\.Audio\?lwFetchAudioViaServer:lwFetchVideoViaServer\)\(t\.content\):null\}/, "saving the project retries the same way");
    assert.match(server, /requestUrl\.pathname === "\/api\/apimart-video"\) \{\n\s+await proxyApiMartVideo\(request, response, requestUrl\);/);
    assert.deepEqual(cleanClientLog({ kind: "video-download", host: "x.example", status: 502 }), { kind: "video-download", host: "x.example", status: 502 });
});

test("the server only fetches videos from Mart's result hosts", async () => {
    const ok = new Response("v", { headers: { "content-type": "video/mp4" } });
    assert.equal(await fetchApiMartResultVideo("https://cdn.getapib.org/a.mp4", { fetchImpl: async () => ok }), ok);
    await assert.rejects(fetchApiMartResultVideo("https://evil.example/a.mp4", { fetchImpl: async () => ok }), /Unsupported/);
    await assert.rejects(fetchApiMartResultVideo("http://cdn.getapib.org/a.mp4", { fetchImpl: async () => ok }), /Unsupported/);
    const html = new Response("<html>", { headers: { "content-type": "text/html" } });
    await assert.rejects(fetchApiMartResultVideo("https://cdn.getapib.org/a.mp4", { fetchImpl: async () => html }), /did not return a video/);
});

test("double-clicking a canvas video opens it large", () => {
    assert.match(bundle, /lwVideoTap=\{id:e\.id,t:S,x:k\.clientX,y:k\.clientY\};C&&C\.id===e\.id&&S-C\.t<350&&Math\.hypot\(k\.clientX-C\.x,k\.clientY-C\.y\)<8&&\(lwVideoTap=null,t\.current&&lwOpenVideoViewer\(t\.current\)\)/);
    assert.match(bundle, /function lwOpenVideoViewer\(e\)\{if\(document\.querySelector\("\.lw-vv"\)\)return;/);
});

// 2026-12-03：用户反馈「后台已经生成好，画布一直在生成，重新加载才出来」。原因是下载成品视频没有时限，
// 连 getapib.org 卡住就一直等。现在：直连 20 秒没数据就放弃，再给服务器 90 秒，还不行就直接用链接显示。
test("a stalled video download no longer leaves the node generating", async (t) => {
    const start = bundle.indexOf("function lwTimedSignal(");
    const end = bundle.indexOf("function wW(", start);
    const code = bundle.slice(start, end);
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const hang = (signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
    const make = (server) => new Function("Ln", "$W", "lwFetchVideoViaServer", `${code}; return vTe;`)(
        { get: (_url, { signal }) => hang(signal) }, async () => {}, server);
    // Direct download hangs, server hangs too: shown from the link after 2 + 1.5 minutes at most.
    let result;
    make((_url, signal) => hang(signal))("https://upload.getapib.org/v.mp4", {}).then((r) => { result = r; });
    t.mock.timers.tick(20_000);
    await new Promise(setImmediate);
    t.mock.timers.tick(90_000);
    await new Promise(setImmediate);
    await new Promise(setImmediate);
    assert.deepEqual(result, { url: "https://upload.getapib.org/v.mp4", mimeType: "video/mp4" });
    // Direct download hangs, server answers: the file is kept.
    const blob = new Blob(["v"], { type: "video/mp4" });
    let second;
    make(async () => blob)("https://upload.getapib.org/v.mp4", {}).then((r) => { second = r; });
    t.mock.timers.tick(20_000);
    await new Promise(setImmediate);
    await new Promise(setImmediate);
    assert.equal(second.blob, blob);
});

// 2026-12-08：Mart 已出好视频（task_01M9A83W…），画布 15:18:49 收到「完成」后一直转圈 100 多分钟，
// 服务器没收到任何下载转发。拿到视频后读宽高（等 loadedmetadata）和存进浏览器都没有时限；
// 标签页在后台时 Chrome 可能不加载视频。现在读宽高 10 秒、存储 30 秒，超时就用默认尺寸 / 链接显示。
test("a finished video is shown even if reading its size or saving it hangs", async (t) => {
    const fn = (name, next) => {
        let start = bundle.indexOf(`function ${name}(`);
        if (bundle.slice(start - 6, start) === "async ") start -= 6;
        return bundle.slice(start, bundle.indexOf(next, start));
    };
    assert.match(bundle, /const i=await Ln\.get\(e,\{responseType:"blob",signal:r\.signal,onDownloadProgress:a\}\);return await \$W\(i\.data\),\{blob:i\.data,lwRemoteUrl:e\}/);
    t.mock.timers.enable({ apis: ["setTimeout"] });
    // A video element that never reports anything.
    const silent = { createElement: () => ({}) };
    const readSize = new Function("document", `${fn("z$e", "function k$e(")}; return z$e;`)(silent);
    let size;
    readSize("blob:x").then((r) => { size = r; });
    t.mock.timers.tick(10_000);
    await new Promise(setImmediate);
    // 12-22: no 16:9 guess any more (a vertical video then showed in a wide frame); the player fits the frame later.
    assert.deepEqual(size, { width: undefined, height: undefined, durationMs: undefined });
    const readLength = new Function("document", `${fn("k$e", "const L$e=")}; return k$e;`)(silent);
    let length;
    readLength("blob:x").then((r) => { length = r; });
    t.mock.timers.tick(10_000);
    await new Promise(setImmediate);
    assert.deepEqual(length, { durationMs: undefined });
    // Saving into browser storage never finishes: shown from its link after 30 s, and reported.
    const reports = [];
    const save = new Function("Ks", "lwReportVideoDownload", "URL", `${fn("gM", "async function lTe(")}; return gM;`)(
        () => new Promise(() => {}), (...a) => reports.push(a), { createObjectURL: () => "blob:mem" });
    const blob = new Blob(["v"], { type: "video/mp4" });
    let shown;
    save({ blob, lwRemoteUrl: "https://upload.getapib.org/v.mp4", lwTaskId: "task_1" }).then((r) => { shown = r; });
    await new Promise(setImmediate);
    t.mock.timers.tick(30_000);
    await new Promise(setImmediate);
    assert.deepEqual(shown, { url: "https://upload.getapib.org/v.mp4", storageKey: "", bytes: 1, mimeType: "video/mp4", lwTaskId: "task_1" });
    assert.deepEqual(reports, [["https://upload.getapib.org/v.mp4", "save-timeout"]]);
    // Saving works: the stored copy is used as before.
    const quick = new Function("Ks", "lwReportVideoDownload", "URL", `${fn("gM", "async function lTe(")}; return gM;`)(
        async () => ({ url: "blob:saved", storageKey: "video:1" }), () => {}, {});
    assert.deepEqual(await quick({ blob, lwTaskId: "task_1" }), { url: "blob:saved", storageKey: "video:1", lwTaskId: "task_1" });
});

// 2026-12-08：用户在土豆渠道下生成视频，却悄悄走了 Mart。现在视频跟着顶部当前渠道：
// 当前渠道没有这个视频模型就不能生成（节点能建、能填，生成按钮灰掉并说明），续查已提交的任务不受影响。
test("video generation follows the channel picked at the top", () => {
    let start = bundle.indexOf("function lwVideoSiteBlock(");
    const code = bundle.slice(start, bundle.indexOf("\nasync function FL(", start));
    const block = new Function("isApiMartVideoModel", "APIMART_SITE_ID", "siteDisplayName", `${code}; return lwVideoSiteBlock;`)(
        (m) => /muse|seedance/.test(m), "apimart", (c) => ({ tudou: "土豆", apimart: "Mart" })[c?.id] || "");
    const channels = [{ id: "tudou" }, { id: "apimart" }];
    assert.equal(block({ activeSiteId: "tudou", channels }, "apimart::muse-video-ext"), "当前渠道「土豆」不支持视频生成，切换到「Mart」渠道后可用");
    assert.equal(block({ activeSiteId: "tudou", channels }, "seedance-2.0-mini"), "当前渠道「土豆」不支持视频生成，切换到「Mart」渠道后可用", "old nodes without a channel prefix");
    assert.equal(block({ activeSiteId: "apimart", channels }, "apimart::muse-video-ext"), "");
    // Every new video generation checks it; the panel turns the button off and explains.
    assert.match(bundle, /async function FL\(e,t,n=\[\],r=\[\],o=\[\],a\)\{const lwBlock=lwVideoSiteBlock\(Xr\.getState\(\)\.config,e\.model\|\|e\.videoModel\);if\(lwBlock\)throw new Error\(lwBlock\);/);
    assert.match(bundle, /canSubmit:!!P\.trim\(\)&&!lwVideoBlock,/);
    assert.match(bundle, /lwVideoBlock&&!t\?y\.jsx\("div",\{className:"lw-video-site-tip",children:lwVideoBlock\}\):null/);
    // Resuming a task that was already submitted does not go through FL.
    assert.match(bundle, /yr=await gM\(await lwPollVideoTask\(lwSe,lwTask,\{signal:lwCtl\.signal\}\)\)/);
});
