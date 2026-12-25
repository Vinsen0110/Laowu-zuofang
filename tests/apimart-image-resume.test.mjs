// 2026-12-17 (v2.2): channel 2 pictures carry on after a page refresh, like channel 1 since 12-11.
// 12-16 a user refreshed while two channel 2 pictures were generating: both succeeded upstream and were
// charged, but the page marked them interrupted and the pictures were lost. One of the two had also
// stopped asking for progress 23 s in (a status check that never answered), so each check now has a
// time limit and a hung one is asked again.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
    APIMART_ORIGIN,
    queryApiMartVideo,
    resumeApiMartImageTask,
    runApiMartImageGeneration,
} from "../apimart-api.js";

const root = new URL("../", import.meta.url);
const bundle = await readFile(new URL("assets/index-B2KJ37fm.js", root), "utf8");
const pricing = await readFile(new URL("account-pricing.js", root), "utf8");

const jsonResponse = (payload, status = 200) => new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } });
const hang = (init) => new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal.reason), { once: true }));
const config = { provider: "apimart", model: "apimart::nano-banana-3", apiKey: "test-key", quality: "4k" };

test("a submitted channel 2 picture hands its task id to the canvas once", async () => {
    const progress = [];
    const responses = [
        { data: [{ task_id: "task-a", status: "submitted" }] },
        { data: { status: "processing", progress: 40 } },
        { data: { status: "completed", result: { images: [{ url: ["https://cdn.example/a.png"] }] } } },
    ];
    let clock = 0;
    const urls = await runApiMartImageGeneration(config, "红色陶瓷杯", [], {
        fetchImpl: async () => jsonResponse(responses.shift()),
        sleep: async () => {}, now: () => (clock += 1000),
        onProgress: (p) => progress.push(p),
    });
    assert.deepEqual(urls, ["https://cdn.example/a.png"]);
    const marked = progress.filter((p) => p.lwImageTask);
    assert.deepEqual(marked.map((p) => p.lwImageTask), [{ id: "task-a" }]);
    assert.equal(progress[0], marked[0]);
});

test("after a refresh the canvas asks for the same task again and gets its pictures", async () => {
    const calls = [];
    const responses = [
        { data: { status: "processing", progress: 80 } },
        { data: { status: "completed", result: { images: [{ url: ["https://cdn.example/one.png", "https://cdn.example/two.png"] }] } } },
    ];
    const progress = [];
    let clock = 0;
    const urls = await resumeApiMartImageTask(config, "task-b", {
        fetchImpl: async (url, init) => { calls.push({ url: String(url), method: init.method }); return jsonResponse(responses.shift()); },
        sleep: async () => {}, now: () => (clock += 1000),
        onProgress: (p) => progress.push(p),
    });
    assert.deepEqual(urls, ["https://cdn.example/one.png", "https://cdn.example/two.png"]);
    assert.deepEqual(calls, Array(2).fill({ url: `${APIMART_ORIGIN}/v1/tasks/task-b?language=zh`, method: "GET" }));
    // Nothing is submitted again, and the task is not stored a second time.
    assert.ok(progress.every((p) => !p.lwImageTask));
    await assert.rejects(resumeApiMartImageTask({ ...config, apiKey: "" }, "task-b"), /API Key/);
    await assert.rejects(resumeApiMartImageTask(config, " "), /task_id/);
});

test("a failed task found after a refresh is reported, not retried", async () => {
    await assert.rejects(resumeApiMartImageTask(config, "task-c", {
        fetchImpl: async () => jsonResponse({ data: { status: "failed", error: { message: "内容不合规" } } }),
        sleep: async () => {},
    }), /内容不合规/);
});

test("a status check that never answers is dropped and asked again", async () => {
    let calls = 0;
    const urls = await resumeApiMartImageTask(config, "task-d", {
        queryTimeoutMs: 20,
        fetchImpl: async (url, init) => {
            calls += 1;
            if (calls === 1) return hang(init);
            return jsonResponse({ data: { status: "completed", result: { images: [{ url: ["https://cdn.example/d.png"] }] } } });
        },
        sleep: async () => {},
    });
    assert.deepEqual(urls, ["https://cdn.example/d.png"]);
    assert.equal(calls, 2);
});

test("checks that keep failing are tried for two minutes, then the picture is given up", async () => {
    let calls = 0, clock = 0;
    await assert.rejects(resumeApiMartImageTask(config, "task-e", {
        queryTimeoutMs: 5,
        fetchImpl: async (url, init) => { calls += 1; clock += 20_000; return hang(init); },
        sleep: async () => { clock += 1500; }, now: () => clock,
    }), /查询生成进度没有响应/);
    // 20 s per hung check + 1.5 s pause: the 7th failure is past two minutes.
    assert.equal(calls, 7);
    // A short drop (8 checks with no line, about 12 s) no longer ends the picture.
    let drops = 0;
    assert.deepEqual(await resumeApiMartImageTask(config, "task-g", {
        fetchImpl: async () => {
            if (drops++ < 8) throw new TypeError("Failed to fetch");
            return jsonResponse({ data: { status: "completed", result: { images: [{ url: ["https://cdn.example/g.png"] }] } } });
        },
        sleep: async () => { clock += 1500; }, now: () => clock,
    }), ["https://cdn.example/g.png"]);
    // A refusal that is not about the line still ends it at once.
    await assert.rejects(resumeApiMartImageTask(config, "task-h", {
        fetchImpl: async () => jsonResponse({ error: { message: "任务不存在" } }, 404),
        sleep: async () => {},
    }), /任务不存在/);
});

test("stopping the picture while a check hangs stops at once", async () => {
    const controller = new AbortController();
    const pending = resumeApiMartImageTask(config, "task-f", {
        signal: controller.signal,
        fetchImpl: async (url, init) => hang(init),
        sleep: async () => {},
    });
    setTimeout(() => controller.abort(), 10);
    await assert.rejects(pending, (error) => error.name === "AbortError");
});

test("a video status check that hangs counts as still generating", async () => {
    const result = await queryApiMartVideo({ apiKey: "test-key" }, "video-task", {
        queryTimeoutMs: 10,
        fetchImpl: async (url, init) => hang(init),
    });
    assert.deepEqual(result, { status: "pending" });
});

test("the canvas resumes channel 2 pictures with the channel 2 poller, channel 1 as before", () => {
    assert.match(bundle, /runApiMartImageGeneration,resumeApiMartImageTask,/);
    assert.match(bundle, /lwAll=isApiMartSite\(lwSe\)\?\(await resumeApiMartImageTask\(lwSe,lwImg\.id,\{signal:lwCtl\.signal,onProgress:createGenerationProgressUpdater\(n\.id,_\)\}\)\)\.map\(u=>\(\{id:cn\(\),dataUrl:u\}\)\):isGrsaiSite\(lwSe\)\?.*?:\(await pollImageTask\(lwSe,lwImg\.id,/);
    // The new export only loads with a new tag (the module is cached for a year).
    assert.match(bundle, /apimart-api\.js\?v=20261224-shrink-01"/);
    assert.match(pricing, /apimart-api\.js\?v=20261224-shrink-01"/);
});
