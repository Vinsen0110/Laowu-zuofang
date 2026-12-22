import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { resumeGrsaiImageTask, runGrsaiImageGeneration } from "../grsai-api.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const bundle = await read("assets/index-B2KJ37fm.js");
const json = (body) => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });

test("channel 3: the task id goes on the node (lwImageTask) as soon as the task is submitted", async () => {
    const seen = [];
    const urls = await runGrsaiImageGeneration({ apiKey: "k", model: "nano-banana-pro" }, "draw", [], {
        sleep: async () => {},
        onProgress: (p) => seen.push(p),
        fetchImpl: async (url) => url.includes("/generate")
            ? json({ code: 0, data: { id: "g-1" } })
            : json({ code: 0, data: { id: "g-1", status: "succeeded", results: [{ url: "https://x.test/a.png" }] } }),
    });
    assert.deepEqual(urls, ["https://x.test/a.png"]);
    assert.deepEqual(seen[0].lwImageTask, { id: "g-1" });
});

test("channel 3: after a refresh only the task is asked for, nothing is submitted again", async () => {
    const asked = [];
    let polls = 0;
    const urls = await resumeGrsaiImageTask({ apiKey: "k" }, "g-9", {
        sleep: async () => {},
        fetchImpl: async (url, init) => {
            asked.push(`${init.method} ${url}`);
            return ++polls < 2
                ? json({ code: 0, data: { id: "g-9", status: "running", progress: 40 } })
                : json({ code: 0, data: { id: "g-9", status: "succeeded", results: [{ url: "https://x.test/b.png" }] } });
        },
    });
    assert.deepEqual(urls, ["https://x.test/b.png"]);
    assert.ok(asked.every((line) => line.startsWith("GET ") && line.includes("/v1/api/result?id=g-9")), asked.join("\n"));
    await assert.rejects(resumeGrsaiImageTask({ apiKey: "k" }, " "), /任务 ID 为空/);
});

test("the canvas resumes channel 3 pictures with the channel 3 poller", () => {
    assert.match(bundle, /runGrsaiImageGeneration,resumeGrsaiImageTask,/);
    assert.match(bundle, /isGrsaiSite\(lwSe\)\?\(await resumeGrsaiImageTask\(lwSe,lwImg\.id,\{signal:lwCtl\.signal,onProgress:createGenerationProgressUpdater\(n\.id,_\)\}\)\)\.map\(u=>\(\{id:cn\(\),dataUrl:u\}\)\):/);
    assert.match(bundle, /grsai-api\.js\?v=20261221-v32-01"/);
});

test("pages wait as long as the server before calling a picture or audio failed (12-09: shown failed, charged later)", async () => {
    const sweeper = await read("account/task-sweeper.js");
    assert.match(sweeper, /giveUpMs = 30 \* 60_000/);
    assert.match(await read("grsai-api.js"), /const TASK_TIMEOUT_MS = 30 \* 60 \* 1000;/);
    const mart = await read("apimart-api.js");
    assert.match(mart, /const TASK_TIMEOUT_MS = 30 \* 60 \* 1000;/);
    assert.match(mart, /const AUDIO_TIMEOUT_MS = 30 \* 60 \* 1000;/);
    // The canvas's own limit sits just above, so the channel's message is the one people see.
    assert.match(bundle, /const CANVAS_IMAGE_TIMEOUT_MS=31\*60\*1e3;/);
});

test("4K HDR gets its own note: most browsers cannot play it (12-22, HDR now costs barely more than 4K)", async () => {
    assert.match(bundle, /apiMartVideoDynamicRange\(t\)==="hdr"\?"HDR 视频大多数浏览器放不出来，画面也可能发灰：建议下载后用支持 HDR 的播放器看；节点上会显示最后一帧当封面":"4K 成片是 H\.265 10-bit/);
    assert.match(await read("canvas-assistant.js"), /HDR 更麻烦：大多数浏览器放不出来/);
});
