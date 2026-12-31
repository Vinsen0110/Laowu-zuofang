// Autosave, text idle timeout, picking a video task back up after a reload, the video hover
// bar, video rows in the price table, and the canvas health recorder (2026-12-02).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { allowClientLog, cleanClientLog, recordClientLog } from "../account/client-log.js";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
const bundle = await read("assets/index-B2KJ37fm.js");
const html = await read("index.html");
const polish = await read("canvas-polish.js");
const priceTable = await read("canvas-price-table.js");
const health = await read("canvas-health.js");
const http = await read("account/http.js");
const theme = await read("theme.css");

function block(start, end) {
    const from = bundle.indexOf(start);
    const to = bundle.indexOf(end, from + start.length);
    assert.ok(from >= 0 && to > from, start);
    return bundle.slice(from, to);
}

// A tiny clock: setInterval / setTimeout run when advance() passes their time.
function fakeClock() {
    let now = 1_000_000;
    let id = 0;
    const timers = new Map();
    const add = (fn, ms, repeat) => { id += 1; timers.set(id, { fn, at: now + ms, ms, repeat }); return id; };
    return {
        Date: { now: () => now },
        setInterval: (fn, ms) => add(fn, ms, true),
        setTimeout: (fn, ms) => add(fn, ms, false),
        clearInterval: (t) => timers.delete(t),
        clearTimeout: (t) => timers.delete(t),
        async advance(ms) {
            const end = now + ms;
            for (;;) {
                const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
                if (!next || next[1].at > end) break;
                const [key, timer] = next;
                now = timer.at;
                if (timer.repeat) timer.at += timer.ms; else timers.delete(key);
                timer.fn();
                await new Promise((resolve) => setImmediate(resolve));
            }
            now = end;
        },
    };
}

function autosaveHarness({ failSave = false } = {}) {
    const clock = fakeClock();
    const events = [];
    const listeners = {};
    const doc = { visibilityState: "visible", addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener: () => {} };
    const scope = {
        globalThis: {}, document: doc, Date: clock.Date, setInterval: clock.setInterval, clearInterval: clock.clearInterval,
        window: { dispatchEvent: (e) => events.push(e.type) }, CustomEvent: class { constructor(type) { this.type = type; } },
    };
    vm.runInNewContext(`${block("function lwSaveStatus(", "function withCanvasIdleTimeout(")};this.loop=lwAutoSaveLoop;this.status=lwSaveStatus;`, scope);
    const project = { changes: 0, saved: 0, saves: 0 };
    const stop = scope.loop(true, {
        changes: () => project.changes,
        saved: () => project.saved,
        save: async () => {
            project.saves += 1;
            if (failSave) { scope.globalThis.__lwSaveStatus = { state: "error" }; return false; }
            project.saved = project.changes;
            scope.globalThis.__lwSaveStatus = { state: "saved", at: clock.Date.now() };
            return true;
        },
    });
    return { clock, project, scope, stop, listeners, doc, events };
}

test("autosave waits 15 s after the last change, then saves once", async () => {
    const { clock, project, scope } = autosaveHarness();
    assert.equal(scope.status().state, "saved");
    project.changes = 1;
    await clock.advance(4_000);
    assert.equal(scope.status().state, "dirty");
    assert.equal(project.saves, 0);
    await clock.advance(14_000);
    assert.equal(project.saves, 1);
    assert.equal(scope.status().state, "saved");
    await clock.advance(60_000);
    assert.equal(project.saves, 1, "nothing new, no more saves");
});

test("autosave still saves every 2 minutes while changes keep coming", async () => {
    const { clock, project } = autosaveHarness();
    for (let i = 0; i < 70; i += 1) { project.changes += 1; await clock.advance(2_000); }
    assert.ok(project.saves >= 1 && project.saves <= 2, `saves: ${project.saves}`);
});

test("autosave saves right away when the tab is hidden", async () => {
    const { project, listeners, doc } = autosaveHarness();
    project.changes = 3;
    doc.visibilityState = "hidden";
    listeners.visibilitychange();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(project.saves, 1);
});

test("a failed autosave waits 30 s before trying again", async () => {
    const { clock, project, scope } = autosaveHarness({ failSave: true });
    project.changes = 1;
    await clock.advance(18_000);
    assert.equal(project.saves, 1);
    assert.equal(scope.status().state, "error");
    await clock.advance(20_000);
    assert.equal(project.saves, 1, "no retry inside 30 s");
    await clock.advance(14_000);
    assert.equal(project.saves, 2);
});

test("autosave is wired to the project and the save button shows its state", () => {
    assert.match(bundle, /Th=c\.useCallback\(async\(O=!0,lwAuto=!1\)=>\{const K=\$\.current;lwSetSaveStatus\("saving"\);/);
    assert.match(bundle, /const Q=Zo\.current\?await zs\(O,lwAuto\):cacheSaved;if\(Q\)\{!Zo\.current&&!lwAuto&&e\.success/);
    assert.match(bundle, /c\.useEffect\(\(\)=>lwAutoSaveLoop\(We&&Me,\{changes:\(\)=>\$\.current,saved:\(\)=>j\.current,save:\(\)=>lwThRef\.current\?\.\(!1,!0\)\}\),\[We,Me\]\)/);
    assert.match(bundle, /new CustomEvent\("laowu-save-status"\)/);
    assert.match(polish, /window\.addEventListener\("laowu-save-status"/);
    assert.match(polish, /"有修改，稍后自动保存"/);
    assert.match(polish, /"自动保存失败，请手动保存"/);
    assert.match(polish, /\.lw-save-dot\[data-state="error"\]\{background:var\(--lw-red-600\)\}/);
});

test("text generation stops after 5 minutes without new text, and each chunk resets the clock", async () => {
    const clock = fakeClock();
    const scope = { AbortController, Promise, Error, Math, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout };
    const idle = vm.runInNewContext(`${block("const LW_TEXT_IDLE_MS=", "function ig(")};withCanvasIdleTimeout`, scope);
    let touch;
    let signal;
    const result = idle(undefined, (s, t) => { signal = s; touch = t; return new Promise(() => {}); });
    let error;
    result.catch((e) => { error = e; });
    await clock.advance(4 * 60_000);
    touch();
    await clock.advance(4 * 60_000);
    assert.equal(error, undefined, "a chunk 4 min in keeps it going");
    await clock.advance(61_000);
    assert.match(String(error?.message), /5 分钟没有收到新内容/);
    assert.equal(signal.aborted, true);
    assert.equal((bundle.match(/withCanvasIdleTimeout\((Cr|Ht)\.signal,\(lwSignal,lwTouch\)=>zL\(/g) || []).length, 2);
});

test("a submitted video task is remembered on the node and picked up again after a reload", async () => {
    // Submitting reports the task, then polling runs separately.
    const scope = { vW: async () => ({ provider: "apimart-video", model: "seedance-2.0-mini", id: "task-1" }), DOMException, Error,
        bW: async () => ({ status: "completed", result: { url: "https://x/v.mp4" } }), STe: async () => {},
        // 2026-12-08: FL first checks the video model belongs to the channel picked at the top.
        lwVideoSiteBlock: () => "", Xr: { getState: () => ({ config: {} }) } };
    vm.runInNewContext(`${block("async function FL(", "async function vW(")};this.FL=FL;`, scope);
    const seen = [];
    const result = await scope.FL({}, "p", [], [], [], { onSubmitted: (task) => seen.push(task.id) });
    assert.deepEqual(seen, ["task-1"]);
    assert.equal(result.url, "https://x/v.mp4");

    // Loading a project: a video still waiting on a task stays "loading"; anything else that was loading fails.
    // 12-11: images with a saved task are kept too (tests/canvas-image-resume.test.mjs); none here.
    const load = vm.runInNewContext(`${block("function n4e(", "function ZM(")};n4e`, { Ne: { Image: "image", Video: "video", Text: "text" }, ZM: (n) => n, lwResumableImageTask: () => null, lwResumableAudioTask: () => null, LW_RELOAD_INTERRUPTED: "页面刷新后生成已中断，请重新生成。" });
    const [video, image, oldVideo] = load([
        { type: "video", metadata: { status: "loading", videoPendingTask: { id: "task-1" } } },
        { type: "image", metadata: { status: "loading" } },
        { type: "video", metadata: { status: "loading" } },
    ]);
    assert.equal(video.metadata.status, "loading");
    assert.equal(image.metadata.status, "error");
    assert.equal(oldVideo.metadata.status, "error");

    assert.equal((bundle.match(/onSubmitted:lwTask=>lwMarkVideoTask\((Mn|O\.id),lwTask\)/g) || []).length, 2);
    assert.match(bundle, /videoPendingTask:\{provider:lwTask\.provider,model:lwTask\.model,id:lwTask\.id,submittedAt:/);
    // Whenever a project (re)opens, every loading video with a task and nothing polling it is picked up,
    // also when the folder copy still says "loading" after a resume already finished in the background.
    assert.match(bundle, /if\(n\.type!==Ne\.Video\|\|n\.metadata\?\.status!==ua\|\|!lwTask\?\.id\|\|Sa\.current\.has\(n\.id\)\)return;const lwCtl=Ca\(n\.id,n\.id,n\.id\);/);
    assert.doesNotMatch(bundle, /lwResumedVideoTasks/);
    assert.match(bundle, /await gM\(await lwPollVideoTask\(lwSe,lwTask,\{signal:lwCtl\.signal\}\)\)/);
});

test("finished videos show a hover bar with only Capture frame, Download and Save to assets", () => {
    assert.match(bundle, /y\.jsx\(Sze,\{node:pc\|\|mn\|\|pv\?\.type===Ne\.Video&&!pv\.metadata\?\.content\|\|pv\?\.metadata\?\.lwLayout\?null:pv,/);
    assert.match(bundle, /:J\?\[\.\.\.ye,\.\.\.Re\]\.filter\(je=>je\.id==="captureFrame"\|\|je\.id==="download"\|\|je\.id==="saveAsset"\|\|je\.id==="continueVideo"\)/);
    // 2026-12-03 截取帧：当前画面变成视频右边的新图片节点（和保存涂鸦一样）。
    assert.match(bundle, /onCaptureFrame:O=>\{lwCaptureFrame\(O\)\}/);
    assert.match(bundle, /lwCaptureFrame=c\.useCallback\(async O=>\{if\(!O\?\.metadata\?\.content\)return;try\{const K=await lwGrabVideoFrame\(O\)/);
    // Like finished images, it shows on plain hover (no need to select the node first).
    assert.match(bundle, /if\(\(lwNode\?\.type===Ne\.Image&&!QM\(lwNode\)\|\|lwNode\?\.type===Ne\.Video\)&&lwNode\.metadata\?\.content\)\{Zt\(K\),cv\(K\);return\}/);
});

test("the canvas price table lists Mart video prices per second", () => {
    assert.match(bundle, /window\.__lwMartVideo=\{models:APIMART_VIDEO_MODELS,options:apiMartVideoOptions,label:apiMartVideoModelLabel,resolutionLabel:apiMartVideoResolutionLabel,credits:martVideoCredits\}/);
    assert.match(priceTable, /const video = provider === "apimart" \? window\.__lwMartVideo : null;/);
    assert.match(priceTable, /return total == null \? null : total \/ seconds;/);
    assert.match(priceTable, /kind: "video", provider, site, currency, model: video\.label\(model\)/);
    assert.match(theme, /--lw-node-video: var\(--lw-video-accent\);/);
    assert.match(priceTable, /function videoCard\(entries, oneChannel\)/);
});

test("client logs keep only short plain fields and are rate limited per user", async () => {
    assert.throws(() => cleanClientLog({ kind: "other" }), /日志类型/);
    const entry = cleanClientLog({ kind: "error", message: "x".repeat(900), snap: { heapMB: 900, deep: { a: 1 } }, list: [1, 2] });
    assert.equal(entry.message.length, 600);
    assert.deepEqual(entry.snap, { heapMB: 900, deep: undefined });
    assert.equal("list" in entry, false);
    for (let i = 0; i < 30; i += 1) assert.equal(allowClientLog("u-rate", 0), true);
    assert.equal(allowClientLog("u-rate", 0), false);
    assert.equal(allowClientLog("u-rate", 3_600_001), true);
    const lines = [];
    await recordClientLog({ id: "u-log" }, new Request("http://x/", { method: "POST", body: JSON.stringify({ kind: "memory", level: 0.7 }) }), (line) => lines.push(line));
    assert.deepEqual(lines, ['[client-log] user=u-log {"kind":"memory","level":0.7}']);
    assert.match(http, /if \(path === "\/client-log" && method === "POST"\) \{\s*return json\(200, await recordClientLog\(me, request\)\);/);
});

test("the health recorder reports a page that never closed, and is loaded on the canvas", () => {
    assert.match(html, /<script src="\.\/canvas-health\.js\?v=[^"]+"><\/script>/);
    const store = new Map([
        ["lw-health:dead", JSON.stringify({ t: Date.now() - 10 * 60_000, clean: false, snap: { heapMB: 1900 } })],
        ["lw-health:fine", JSON.stringify({ t: Date.now() - 10 * 60_000, clean: true })],
        ["lw-health:other-tab", JSON.stringify({ t: Date.now() - 30_000, clean: false })],
    ]);
    const localStorage = {
        getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k),
    };
    const sent = [];
    const scope = {
        localStorage, performance: {}, location: { pathname: "/canvas" }, navigator: { userAgent: "test" }, Date, Math, JSON, String, Number, Object,
        document: { querySelector: () => null, querySelectorAll: () => [], visibilityState: "visible", addEventListener: () => {} },
        window: { addEventListener: () => {} }, globalThis: {}, ErrorEvent: class {}, setInterval: () => 0,
        fetch: (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return Promise.resolve(); },
    };
    Object.defineProperty(localStorage, "keys", { value: null });
    scope.Object = { keys: () => [...store.keys()], entries: Object.entries };
    vm.runInNewContext(health, scope);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, "/api/account/client-log");
    assert.equal(sent[0].body.kind, "unclean-exit");
    assert.equal(sent[0].body.last.heapMB, 1900);
    assert.equal(store.has("lw-health:dead"), false);
    assert.equal(store.has("lw-health:fine"), false);
    assert.equal(store.has("lw-health:other-tab"), true);
});

test("the health recorder reports a real freeze but not a computer that was asleep", () => {
    // 2026-12-06: most "stall" reports were laptops waking from sleep (wall clock jumps, performance.now() does not).
    function run(steps) {
        let wall = 1_000_000;
        let mono = 0;
        let tick = null;
        const sent = [];
        const scope = {
            localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
            performance: { now: () => mono }, location: { pathname: "/" }, navigator: { userAgent: "test" },
            Date: { now: () => wall }, Math, JSON, String, Number, Set, Array,
            Object: { keys: () => [], entries: Object.entries },
            document: { querySelector: () => null, querySelectorAll: () => [], visibilityState: "visible", addEventListener: () => {} },
            window: { addEventListener: () => {} }, globalThis: {}, ErrorEvent: class {},
            setInterval: (fn, ms) => { if (ms === 5_000) tick = fn; return 0; },
            fetch: (url, init) => { sent.push(JSON.parse(init.body)); return Promise.resolve(); },
        };
        vm.runInNewContext(health, scope);
        for (const [wallStep, monoStep] of steps) { wall += wallStep; mono += monoStep; tick(); }
        return sent.filter((b) => b.kind === "stall");
    }
    assert.equal(run([[5_000, 5_000], [600_000, 5_000], [5_000, 5_000]]).length, 0);
    const frozen = run([[5_000, 5_000], [40_000, 40_000]]);
    assert.equal(frozen.length, 1);
    assert.equal(frozen[0].lateSeconds, 35);
});

test("picture / video writes to browser storage retry a momentary failure and report a final one", async () => {
    // 2026-12-06: the health log caught "Failed to write blobs (IOError)" once; it is usually momentary.
    const reports = [];
    const scope = { globalThis: { __lwHealthReport: (kind, data) => reports.push({ kind, ...data }) }, setTimeout: (fn) => fn(), String };
    const wrap = vm.runInNewContext(`${block("function lwRetryStorageWrites(", "async function fetchImageBlobWithProgress(")};lwRetryStorageWrites`, scope);
    const ioError = Object.assign(new Error("Failed to write blobs (IOError)"), { name: "UnknownError" });
    const store = (failures, error = ioError) => { let calls = 0; return { get calls() { return calls; }, setItem: async () => { calls += 1; if (calls <= failures) throw error; return "ok"; } }; };

    const flaky = wrap(store(2), "image_files");
    assert.equal(await flaky.setItem("k", { size: 5 }), "ok");
    assert.equal(flaky.calls, 3);
    assert.equal(reports.length, 0);

    const full = wrap(store(9, Object.assign(new Error("quota"), { name: "QuotaExceededError" })), "image_files");
    await assert.rejects(full.setItem("k", {}), /quota/);
    assert.equal(full.calls, 1);

    const broken = wrap(store(9), "media_files");
    await assert.rejects(broken.setItem("k", { size: 7 }), /IOError/);
    assert.equal(broken.calls, 3);
    assert.deepEqual(reports, [{ kind: "storage-write", store: "media_files", message: "Failed to write blobs (IOError)", bytes: 7 }]);
});

test("the admin Generate button shows RH / Mart cost in yuan, like the price table", () => {
    const scope = { globalThis: { __lwIsAdmin: true }, localStorage: { getItem: () => null }, Number,
        bd: (t) => t, isApiMartSite: (c) => c.provider === "apimart", isRunningHubSite: (c) => c.provider === "runninghub" };
    const cny = vm.runInNewContext(`${block("function lwAdminCny(", "function martVideoCredits(")};lwAdminCny`, scope);
    assert.equal(cny(1.92, { provider: "apimart" }), 12.86);
    assert.equal(cny(0.1, { provider: "runninghub" }), 0.67);
    assert.equal(cny(0.2, { provider: "tudou" }), 0.2, "土豆 / Grsai are already in yuan");
    assert.equal(cny(null, { provider: "apimart" }), null);
    scope.localStorage.getItem = () => "7.2";
    assert.equal(cny(1, { provider: "apimart" }), 7.2, "same rate as the price table");
    scope.globalThis.__lwIsAdmin = false;
    assert.equal(cny(3.3, { provider: "apimart" }), 3.3, "users already see their yuan price");
    assert.match(bundle, /j=v==="image"\?lwAdminCny\(lwImagePriceWithRefs\(/);
    assert.match(bundle, /lwCredits=lwBase==null\|\|lwImgUnit==null\?null:lwAdminCny\(Number\(\(lwBase\+lwExtra\*lwImgUnit\)\.toFixed\(4\)\),t\)/);
});
