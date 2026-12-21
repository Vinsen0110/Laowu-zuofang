// 2026-12-18 Mart 功能更新：HappyWan Prime 4K / 4K HDR，HappyWan 和 Muse Video 2 的尾帧、首尾帧、声音开关、
// 改视频、续拍、参考视频 / 录音 / PDF，Muse Image 2 的自定义比例和像素。连了视频的任务先估算扣，
// 做完按平台实际花费等比例多退少补。
import assert from "node:assert/strict";
import test from "node:test";

import { saveChannel, savePrice } from "../account/channels.js";
import { priceCatalog } from "../account/catalog.js";
import { openMemoryDatabase } from "../account/db.js";
import { describeRequest } from "../account/describe.js";
import { relay, videoUpstreamMicro } from "../account/relay.js";
import { adjustBalance, login, register, userFromSession } from "../account/service.js";
import { apiMartImagePrice, apiMartImageRequestSpec, apiMartVideoOptions, apiMartVideoPrice, apiMartVideoRequestSpec, queryApiMartVideo } from "../apimart-api.js";

const VIDEO = "https://api.apimart.ai/v1/videos/generations";
const spec = (patch, prompt = "x", images = [], extra = {}) => apiMartVideoRequestSpec({ ...patch }, prompt, images, extra).body;

test("HappyWan Prime 4K / 4K HDR: UHD or DCI, a still of the last frame, prices of their own", () => {
    const b = spec({ model: "apimart::happywan-prime", vquality: "4k", videoDynamicRange: "hdr", size: "dci", videoSeconds: 4 });
    assert.deepEqual([b.resolution, b.dynamic_range, b.aspect_ratio, b.return_last_frame], ["4K", "hdr", "DCI", true]);
    assert.equal(spec({ model: "happywan-prime", vquality: "4k", size: "uhd" }).dynamic_range, undefined, "SDR is the default");
    assert.equal(spec({ model: "happywan-prime", vquality: "1080p", videoDynamicRange: "hdr", size: "uhd" }).dynamic_range, undefined, "HDR only at 4K");
    assert.equal(spec({ model: "happywan-prime", vquality: "1080p", size: "uhd" }).aspect_ratio, "16:9", "UHD / DCI only at 4K");
    assert.equal(spec({ model: "happywan", vquality: "4k" }).resolution, "1080P", "4K is Prime only");
    assert.equal(spec({ model: "happywan-prime", vquality: "4k", videoRefMode: "first", size: "uhd" }, "x", ["https://i/1.png"]).aspect_ratio, "adaptive", "frames keep the usual shapes");
    assert.equal(apiMartVideoPrice({ model: "happywan-prime", vquality: "4k" }), 0.4852944);
    assert.equal(apiMartVideoPrice({ model: "happywan-prime", vquality: "4k", videoDynamicRange: "hdr" }), 0.5588232);
    assert.equal(describeRequest(new URL(VIDEO), b).spec, "4k-hdr");
    const rows = priceCatalog().filter((r) => r.model === "happywan-prime").map((r) => `${r.spec} ${r.costText}`);
    assert.ok(rows.includes("4k $0.4852944") && rows.includes("4k-hdr $0.5588232"));
});

test("HappyWan: last frame alone, reference videos / recordings, edit and extend a connected video", () => {
    const m = { model: "happywan", vquality: "720p" };
    assert.deepEqual(spec({ ...m, videoRefMode: "last" }, "x", ["https://i/1.png"]).image_with_roles, [{ url: "https://i/1.png", role: "last_frame" }]);
    const ref = spec({ ...m, videoRefMode: "reference" }, "x", ["https://i/1.png"], { videos: ["https://v/1.mp4"], videoSeconds: [6.2], audios: ["https://a/1.mp3"] });
    assert.deepEqual([ref.omni_reference_task_type, ref.generation_type, ref.video_urls, ref.audio_urls, ref.lw_input_seconds], ["reference", "reference", ["https://v/1.mp4"], ["https://a/1.mp3"], 7]);
    assert.throws(() => spec({ ...m, videoRefMode: "first" }, "x", ["https://i/1.png"], { videos: ["https://v/1.mp4"] }), /换成「全能参考」/);
    const edit = spec({ ...m, videoRefMode: "edit", videoSeconds: 9 }, "黏土风格", [], { videos: ["https://v/1.mp4"], videoSeconds: [8] });
    assert.deepEqual([edit.omni_reference_task_type, edit.aspect_ratio, edit.duration], ["edit", "adaptive", undefined], "editing keeps the video's length");
    const extend = spec({ ...m, videoRefMode: "extend", videoSeconds: 6 }, "往后延长", [], { videos: ["https://v/1.mp4"], videoSeconds: [8] });
    assert.deepEqual([extend.omni_reference_task_type, extend.duration], ["extend", 6]);
    assert.throws(() => spec({ ...m, videoRefMode: "extend" }, "x", [], { videos: ["https://v/1.mp4"], audios: ["https://a/1.mp3"] }), /不能连录音/);
    assert.throws(() => spec({ ...m, videoRefMode: "edit" }, "x", [], {}), /改视频要连 1 段/);
    assert.throws(() => spec({ ...m, videoRefMode: "reference" }, "x", [], { videos: ["a", "b"], videoSeconds: [30, 20] }), /不能超过 45 秒/);
    assert.throws(() => spec({ model: "seedance-2.0", videoRefMode: "reference" }, "x", [], { videos: ["https://v/1.mp4"] }), /不能连参考视频/);
});

test("Muse Video 2: sound switch, first + last frame, edit / extend (also from an earlier task), recordings and PDFs", () => {
    const m = { model: "muse-video-ext" };
    assert.equal(spec({ ...m, videoGenerateAudio: "false" }).generate_audio, false);
    assert.equal(apiMartVideoOptions("muse-video-ext").soundToggle, true);
    const fl = spec({ ...m, videoRefMode: "firstlast" }, "x", ["https://i/1.png", "https://i/2.png", "https://i/3.png"]);
    assert.deepEqual([fl.generation_type, fl.image_urls.length], ["first_last", 3]);
    const ext = spec({ ...m, videoRefMode: "extend", videoSeconds: 7 }, "x", [], { sourceTaskId: "task_abc" });
    assert.deepEqual([ext.generation_type, ext.extend_from_task_id, ext.video_urls, ext.duration], ["extend", "task_abc", undefined, 7]);
    const edit = spec({ ...m, videoRefMode: "edit" }, "换成雪景", [], { videos: ["https://v/1.mp4"], videoSeconds: [9] });
    assert.deepEqual([edit.generation_type, edit.video_urls, edit.duration, edit.lw_input_seconds], ["edit", ["https://v/1.mp4"], undefined, 9]);
    const docs = spec({ ...m, videoRefMode: "first" }, "按 @File1 做", [], { documents: ["data:application/pdf;base64,AA"], audios: ["data:audio/mpeg;base64,AA"] });
    assert.deepEqual([docs.generation_type, docs.document_urls.length, docs.audio_urls.length], ["reference", 1, 1], "no images: the material is a reference");
    assert.throws(() => spec({ ...m, videoRefMode: "first" }, "x", ["https://i/1.png"], { videos: ["https://v/1.mp4"] }), /换成「全能参考」/);
    assert.throws(() => spec({ ...m, videoRefMode: "reference" }, "x", Array.from({ length: 8 }, (_, i) => `https://i/${i}.png`), { audios: ["a", "b", "c"] }), /一次最多 10 个素材/);
});

test("Muse Image 2: any ratio from 1:4 to 4:1, exact pixels priced as 1K or 2K, recordings / videos / PDFs", () => {
    const b = (patch, extra) => apiMartImageRequestSpec({ model: "apimart::muse-image-2", ...patch }, "海报", [], extra).body;
    assert.equal(b({ size: "4:5" }).aspect_ratio, "4:5");
    assert.throws(() => b({ size: "1:5" }), /1:4 到 4:1/);
    const px = b({ museImagePixels: "1536 x 1536", size: "16:9" });
    assert.deepEqual([px.resolution, px.aspect_ratio], ["1536x1536", undefined], "exact pixels go alone");
    assert.equal(apiMartImagePrice({ model: "muse-image-2", museImagePixels: "1118x1118" }), 0.0072, "aligned to 1120×1120: 2K");
    assert.equal(apiMartImagePrice({ model: "muse-image-2", museImagePixels: "1024x1024" }), 0.0048);
    assert.equal(describeRequest(new URL("https://api.apimart.ai/v1/images/generations"), px).spec, "2k");
    assert.throws(() => b({ museImagePixels: "300x300" }), /太小/);
    assert.throws(() => b({ museImagePixels: "3000x3000" }), /太大/);
    const mat = b({}, { videos: ["https://v/1.mp4"], audios: ["data:audio/mpeg;base64,AA"], documents: ["data:application/pdf;base64,AA"] });
    assert.deepEqual([mat.video_urls.length, mat.audio_urls.length, mat.document_urls.length], [1, 1, 1]);
});

test("a finished 4K task answers the video and, apart, the still of its last frame", async () => {
    const answer = { data: { status: "completed", result: { videos: [{ url: ["https://cdn/v.mp4"] }], last_frame_url: "https://cdn/last.jpg" } } };
    assert.deepEqual(await queryApiMartVideo({ apiKey: "sk" }, "t1", { fetchImpl: async () => Response.json(answer) }),
        { status: "completed", url: "https://cdn/v.mp4", lastFrameUrl: "https://cdn/last.jpg" });
});

test("billing: HappyWan adds the connected video's seconds; editing is the source's length; marked to settle by cost", () => {
    const d = (body) => describeRequest(new URL(VIDEO), body);
    assert.deepEqual(d(spec({ model: "happywan", vquality: "720p", videoRefMode: "reference", videoSeconds: 5 }, "x", [], { videos: ["https://v/1.mp4"], videoSeconds: [8] })),
        { model: "happywan", spec: "720p", count: 13, unit: "秒", settleByCost: true, inputSeconds: 8 });
    assert.equal(d(spec({ model: "happywan", vquality: "720p", videoRefMode: "edit" }, "x", [], { videos: ["https://v/1.mp4"], videoSeconds: [8] })).count, 16, "8 s out + 8 s in");
    assert.equal(d(spec({ model: "muse-video-ext", videoRefMode: "edit" }, "x", [], { videos: ["https://v/1.mp4"], videoSeconds: [9] })).count, 9, "Muse: the material is free");
    assert.equal(d(spec({ model: "muse-video-ext", videoRefMode: "extend", videoSeconds: 6 }, "x", [], { sourceTaskId: "task_a" })).count, 6);
    assert.equal(d(spec({ model: "happywan", vquality: "720p" }, "x")).settleByCost, undefined, "plain videos keep their fixed price");
    // Expected upstream: Prime 1080p, 5 s out at $0.2571432 + 8 s in at $0.1542856.
    assert.equal(videoUpstreamMicro("happywan-prime", "1080p", 13, 8), Math.round((5 * 0.2571432 + 8 * 0.1542856) * 1e6));
    assert.equal(videoUpstreamMicro("happywan-prime", "4k-hdr", 4, 0), Math.round(4 * 0.5588232 * 1e6));
});

// ---------- relay ----------
const db = await openMemoryDatabase();
test.after(() => db.close());
await register(db, { email: "vid@test.com", password: "password123" });
const { token } = await login(db, { email: "vid@test.com", password: "password123" });
const buyer = await userFromSession(db, token);
await saveChannel(db, { id: "apimart", apiKey: "sk-mart", enabled: true });
await savePrice(db, { channel: "apimart", model: "happywan", spec: "720p", price: "0.2" });
await savePrice(db, { channel: "apimart", model: "seedance-2.0", spec: "720p", price: "1" });
await adjustBalance(db, buyer.id, 50000, { kind: "admin", note: "test" });
const balance = async () => (await userFromSession(db, token)).balanceMilli;
const req = (url, body) => new Request(`http://127.0.0.1:4173/api/account/relay?url=${encodeURIComponent(url)}`, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});

test("relay: a connected video is charged on the estimate, settled by Mart's real cost (both ways), lw_ fields never sent", async () => {
    const body = spec({ model: "happywan", vquality: "720p", videoRefMode: "reference", videoSeconds: 5 }, "x", [], { videos: ["https://v/1.mp4"], videoSeconds: [8] });
    let sent;
    let before = await balance();
    await (await relay(db, buyer, req(VIDEO, body), { fetchImpl: async (_u, init) => { sent = JSON.parse(new TextDecoder().decode(init.body)); return Response.json({ code: 200, data: [{ task_id: "hw-1" }] }); } })).text();
    assert.equal(await balance(), before - 2600, "13 s × ¥0.2");
    assert.equal(sent.lw_input_seconds, undefined);
    assert.deepEqual(sent.video_urls, ["https://v/1.mp4"]);
    // Expected upstream 13 s × $0.0857144 = $1.1142872; Mart really charged half of it → half back.
    const expected = 13 * 0.0857144;
    await (await relay(db, buyer, req("https://api.apimart.ai/v1/tasks/hw-1"), { fetchImpl: async () => Response.json({ data: { status: "completed", cost: expected / 2, result: { videos: [{ url: ["https://cdn/v.mp4"] }] } } }) })).text();
    assert.equal(await balance(), before - 1300);
    // Once only.
    await (await relay(db, buyer, req("https://api.apimart.ai/v1/tasks/hw-1"), { fetchImpl: async () => Response.json({ data: { status: "completed", cost: expected * 3 } }) })).text();
    assert.equal(await balance(), before - 1300);
    // Dearer than expected: the rest is charged.
    before = await balance();
    await (await relay(db, buyer, req(VIDEO, body), { fetchImpl: async () => Response.json({ code: 200, data: [{ task_id: "hw-2" }] }) })).text();
    await (await relay(db, buyer, req("https://api.apimart.ai/v1/tasks/hw-2"), { fetchImpl: async () => Response.json({ data: { status: "completed", cost: expected * 1.5, result: { videos: [{ url: ["https://cdn/v2.mp4"] }] } } }) })).text();
    assert.equal(await balance(), before - 3900);
});

test("relay: other video models still refuse reference videos", async () => {
    await assert.rejects(relay(db, buyer, req(VIDEO, { model: "seedance-2.0", prompt: "x", resolution: "720p", duration: 5, video_urls: ["https://v/1.mp4"] }), { fetchImpl: async () => Response.json({}) }), /暂不支持参考视频/);
});

// 2026-12-18 (later, at the owner's word): every way the platform pages list.
test("Muse Video 2: 智能帧, 图生视频 and 视频转视频", () => {
    const muse = (patch, images = [], extra = {}) => apiMartVideoRequestSpec({ model: "apimart::muse-video-ext", ...patch }, "动起来", images, extra).body;
    const frames = muse({ videoRefMode: "frames", size: "9:16" }, ["https://u/a.png", "https://u/b.png"]);
    assert.deepEqual([frames.generation_type, frames.image_urls.length, frames.aspect_ratio], ["frames", 2, "9:16"]);
    assert.equal(muse({ videoRefMode: "i2v" }, ["https://u/a.png"]).generation_type, "image_to_video");
    const v2v = muse({ videoRefMode: "v2v", videoSeconds: "6" }, ["https://u/style.png"], { videos: ["https://u/v.mp4"], videoSeconds: [8] });
    assert.deepEqual([v2v.generation_type, v2v.video_urls, v2v.duration, v2v.image_urls.length, v2v.lw_input_seconds], ["video_to_video", ["https://u/v.mp4"], 6, 1, 8]);
    assert.equal(muse({ videoRefMode: "v2v" }, [], { sourceTaskId: "task_old", videoSeconds: [5] }).extend_from_task_id, "task_old");
    assert.throws(() => muse({ videoRefMode: "v2v" }), /视频转视频要先连 1 段原视频/);
    assert.throws(() => muse({ videoRefMode: "first" }, ["https://u/a.png"], { videos: ["https://u/v.mp4"] }), /「视频转视频」/);
    // Billing: 视频转视频 counts the new video's seconds and is settled at the end.
    const d = describeRequest(new URL("https://api.apimart.ai/v1/videos/generations"), v2v);
    assert.deepEqual([d.count, d.settleByCost], [6, true]);
});

test("HappyWan: 自动 length, watermark, and the last frame on every result", () => {
    const wan = (patch, extra = {}) => apiMartVideoRequestSpec({ model: "apimart::happywan", vquality: "720p", ...patch }, "海浪", [], extra).body;
    assert.equal(wan({ videoSeconds: "-1" }).duration, -1);
    assert.equal(wan({ videoSeconds: "8" }).duration, 8);
    assert.equal(wan({ videoSeconds: "-1", videoRefMode: "extend" }, { videos: ["https://u/v.mp4"], videoSeconds: [5] }).duration, -1);
    assert.equal(wan({ videoWatermark: "true" }).watermark, true);
    assert.equal(wan({}).watermark, undefined);
    assert.equal(wan({}).return_last_frame, true);
    // Other models read "-1" as their default length.
    assert.equal(apiMartVideoRequestSpec({ model: "apimart::muse-video-ext", videoSeconds: "-1" }, "x").body.duration, 5);
    // 自动 is charged at 45 s up front and settled to what was made.
    const d = describeRequest(new URL("https://api.apimart.ai/v1/videos/generations"), wan({ videoSeconds: "-1" }));
    assert.deepEqual([d.count, d.settleByCost], [45, true]);
    assert.deepEqual([apiMartVideoOptions("happywan").autoSeconds, apiMartVideoOptions("happywan").watermark, apiMartVideoOptions("muse-video-ext").autoSeconds], [true, true, false]);
});

test("relay: extend_from_task_id only lets a user reuse their own video task (admins unrestricted)", async () => {
    await savePrice(db, { channel: "apimart", model: "muse-video-ext", spec: "720p", price: "0.2" });
    await register(db, { email: "other@test.com", password: "password123" });
    const { token: otherToken } = await login(db, { email: "other@test.com", password: "password123" });
    const other = await userFromSession(db, otherToken);
    await adjustBalance(db, other.id, 10000, { kind: "admin", note: "test" });
    // buyer generates a Muse video and gets task_id "muse-own"
    const first = spec({ model: "muse-video-ext", videoSeconds: 4 }, "海边日落");
    await (await relay(db, buyer, req(VIDEO, first), { fetchImpl: async () => Response.json({ code: 200, data: [{ task_id: "muse-own" }] }) })).text();
    // buyer extending their own task succeeds
    const ext = spec({ model: "muse-video-ext", videoRefMode: "extend", videoSeconds: 4 }, "继续往前走", [], { sourceTaskId: "muse-own" });
    const ownRes = await relay(db, buyer, req(VIDEO, ext), { fetchImpl: async () => Response.json({ code: 200, data: [{ task_id: "muse-own-2" }] }) });
    assert.equal(ownRes.status, 200);
    // another normal user trying to extend buyer's task (or an unknown task) is rejected before charging or calling upstream
    let upstreamCalls = 0;
    const otherBefore = (await userFromSession(db, otherToken)).balanceMilli;
    await assert.rejects(
        relay(db, other, req(VIDEO, ext), { fetchImpl: async () => { upstreamCalls += 1; return Response.json({}); } }),
        /只能续拍或修改自己生成的视频/,
    );
    await assert.rejects(
        relay(db, other, req(VIDEO, spec({ model: "muse-video-ext", videoRefMode: "extend", videoSeconds: 4 }, "x", [], { sourceTaskId: "unknown-id" })), { fetchImpl: async () => { upstreamCalls += 1; return Response.json({}); } }),
        /只能续拍或修改自己生成的视频/,
    );
    assert.equal(upstreamCalls, 0);
    assert.equal((await userFromSession(db, otherToken)).balanceMilli, otherBefore);
    // admin can still extend without being blocked
    const adminRes = await relay(db, { ...other, role: "admin" }, req(VIDEO, ext), { fetchImpl: async () => Response.json({ code: 200, data: [{ task_id: "muse-adm" }] }) });
    assert.equal(adminRes.status, 200);
});
