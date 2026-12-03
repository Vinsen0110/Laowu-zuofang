import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fetchApiMartResultVideo } from "../apimart-result-image.js";
import { cleanClientLog } from "../account/client-log.js";

// 2026-12-03：老的生图工程里没有视频文件夹，生成的视频容易存不下来；用户反馈想双击视频放大播放。

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const server = await readFile(new URL("../local-preview-server.mjs", import.meta.url), "utf8");

test("opening a project creates the video folders too", () => {
    assert.match(bundle, /for\(const lwDir of\["\\u751F\\u6210\\u89C6\\u9891","\\u4E0A\\u4F20\\u89C6\\u9891"\]\)await Q\.getDirectoryHandle\(lwDir,\{create:!0\}\)\.catch\(\(\)=>\{\}\)/);
});

test("a finished video the browser cannot download is fetched through our server", () => {
    assert.match(bundle, /const i=await lwFetchVideoViaServer\(e,l\.signal\);if\(i\)return await \$W\(i\),\{blob:i\}/);
    assert.match(bundle, /return\/\^https\?:\/\.test\(t\.content\)\?await lwFetchVideoViaServer\(t\.content\):null\}/, "saving the project retries the same way");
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
