import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
    APIMART_SITE_MODELS,
    apiMartVideoOptions,
    apiMartVideoPrice,
    apiMartVideoRatioLocked,
    apiMartVideoRequestSpec,
    queryApiMartVideo,
    submitApiMartVideo,
} from "../apimart-api.js";
import { lwSellPrice } from "../account-pricing.js";
import { priceCatalog } from "../account/catalog.js";
import { describeRequest } from "../account/describe.js";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const MINI = "apimart::seedance-2.0-mini";
const spec = (patch, prompt = "猫走过来", images = []) => apiMartVideoRequestSpec({ model: MINI, ...patch }, prompt, images);

test("Mart offers every Seedance 2.0+ model as a video model", () => {
    for (const m of ["seedance-2.5", "seedance-2-5-flash", "seedance-2.0", "seedance-2.0-fast", "seedance-2.0-mini"]) assert.ok(APIMART_SITE_MODELS.includes(m), m);
});

test("each Seedance model keeps its own resolutions, length and reference limits", () => {
    const body = (model, patch, images = []) => apiMartVideoRequestSpec({ model: `apimart::${model}`, ...patch }, "x", images).body;
    // 4K only on 2.0 and 2.5; fast/mini/flash fall back to 720p.
    assert.equal(body("seedance-2.5", { vquality: "4k" }).resolution, "4k");
    assert.equal(body("seedance-2.0", { vquality: "1080p" }).resolution, "1080p");
    for (const m of ["seedance-2-5-flash", "seedance-2.0-fast", "seedance-2.0-mini"]) assert.equal(body(m, { vquality: "1080p" }).resolution, "720p", m);
    // 2.5 family up to 30 s, 2.0 family up to 15 s.
    assert.equal(body("seedance-2.5", { videoSeconds: "30" }).duration, 30);
    assert.equal(body("seedance-2-5-flash", { videoSeconds: "40" }).duration, 30);
    assert.equal(body("seedance-2.0", { videoSeconds: "30" }).duration, 15);
    // All-round reference image limits: 2.5 = 30, Flash = 10, 2.0 family = 9.
    const imgs = (n) => Array.from({ length: n }, (_, i) => `https://u/${i}.png`);
    assert.equal(body("seedance-2.5", { videoRefMode: "reference" }, imgs(30)).image_urls.length, 30);
    assert.throws(() => body("seedance-2-5-flash", { videoRefMode: "reference" }, imgs(11)), /Seedance 2\.5 Flash 全能参考最多 10 张图/);
    assert.throws(() => body("seedance-2.0", { videoRefMode: "reference" }, imgs(10)), /最多 9 张图/);
    assert.deepEqual(apiMartVideoOptions("seedance-2-5-flash"), { label: "Seedance 2.5 Flash", resolutions: ["480p", "720p"], minSeconds: 4, maxSeconds: 30, maxImages: 10, soundToggle: true, promptRequired: false, frameRatio: false, seed: false, enhance: false, freeImages: Infinity, refModes: ["first", "firstlast", "reference"], ratios: null, referenceBytes: null, videoRefs: false, audioRefs: false, documents: false, hdr: false, maxAttachments: null, sourceModes: [], autoSeconds: false, watermark: false });
});

test("every Seedance model and resolution has a per-second price row", () => {
    const rows = priceCatalog().filter((r) => r.perSecond);
    assert.deepEqual(rows.map((r) => `${r.model} ${r.spec}`), [
        "seedance-2.5 480p", "seedance-2.5 720p", "seedance-2.5 1080p", "seedance-2.5 4k",
        "seedance-2-5-flash 480p", "seedance-2-5-flash 720p",
        "seedance-2.0 480p", "seedance-2.0 720p", "seedance-2.0 1080p", "seedance-2.0 4k",
        "seedance-2.0-fast 480p", "seedance-2.0-fast 720p",
        "seedance-2.0-mini 480p", "seedance-2.0-mini 720p",
        "MiniMax-H3-Max 480p", "MiniMax-H3-Max 768p", "MiniMax-H3-Max 1080p",
        "MiniMax-H3 768p", "MiniMax-H3 2k",
        "MiniMax-H3-Lite 480p", "MiniMax-H3-Lite 768p",
        "magi-2 1080p",
        "muse-video-ext 720p",
        "kling-v4.5-preview 480p", "kling-v4.5-preview 1080p",
        "happywan 480p", "happywan 720p", "happywan 1080p",
        "happywan-prime 480p", "happywan-prime 720p", "happywan-prime 1080p", "happywan-prime 4k", "happywan-prime 4k-hdr",
        // Seed Audio (2026-12-18) is sold per second too, by the seconds it really made.
        "seed-audio-1.5 ",
        // 分轨 and 视频翻配 (2026-12-18) have prices of their own.
        "seed-audio-1.5 separate", "seed-audio-1.5 dubbing",
    ]);
    assert.equal(apiMartVideoPrice({ model: "seedance-2.5", vquality: "4k" }), 0.8609);
    // The relay bills up to 30 s for the 2.5 family.
    assert.equal(describeRequest(new URL("https://api.apimart.ai/v1/videos/generations"), { model: "seedance-2.5", resolution: "1080p", duration: 30 }).count, 30);
});

test("text-to-video sends the chosen ratio, and landscape for adaptive", () => {
    const { endpoint, body } = spec({ size: "9:16", vquality: "480p", videoSeconds: "8", videoGenerateAudio: "false" });
    assert.equal(endpoint, "/videos/generations");
    assert.deepEqual(body, { model: "seedance-2.0-mini", prompt: "猫走过来", duration: 8, resolution: "480p", generate_audio: false, size: "9:16" });
    assert.equal(spec({ size: "adaptive" }).body.size, "16:9");
    assert.equal(spec({ size: "auto" }).body.size, "16:9");
});

test("Mini only has 480p and 720p, and 4–15 seconds", () => {
    assert.equal(spec({ vquality: "1080p" }).body.resolution, "720p");
    assert.equal(spec({ vquality: "low" }).body.resolution, "480p");
    assert.equal(spec({ vquality: "720" }).body.resolution, "720p");
    assert.equal(spec({ videoSeconds: "-1" }).body.duration, 5);
    assert.equal(spec({ videoSeconds: "2" }).body.duration, 5);
    assert.equal(spec({ videoSeconds: "30" }).body.duration, 15);
    assert.equal(spec({}).body.generate_audio, true);
});

test("first frame: one image as first_frame, ratio follows the image", () => {
    const { body } = spec({ size: "16:9" }, "动起来", ["https://u/a.png"]);
    assert.deepEqual(body.image_with_roles, [{ url: "https://u/a.png", role: "first_frame" }]);
    assert.equal(body.size, "adaptive");
    assert.equal(body.image_urls, undefined);
    assert.throws(() => spec({}, "x", ["https://u/a.png", "https://u/b.png"]), /首帧模式只能连 1 张图/);
});

test("first and last frame: two images, swappable", () => {
    const images = ["https://u/a.png", "https://u/b.png"];
    assert.deepEqual(spec({ videoRefMode: "firstlast" }, "x", images).body.image_with_roles, [
        { url: "https://u/a.png", role: "first_frame" },
        { url: "https://u/b.png", role: "last_frame" },
    ]);
    assert.deepEqual(spec({ videoRefMode: "firstlast", videoRefSwap: "true" }, "x", images).body.image_with_roles, [
        { url: "https://u/b.png", role: "first_frame" },
        { url: "https://u/a.png", role: "last_frame" },
    ]);
    assert.equal(spec({ videoRefMode: "firstlast", size: "1:1" }, "x", images).body.size, "adaptive");
    assert.throws(() => spec({ videoRefMode: "firstlast" }, "x", images.slice(0, 1)), /首尾帧模式要连 2 张图/);
});

test("all-round reference: up to 9 images with the chosen ratio", () => {
    const images = Array.from({ length: 9 }, (_, i) => `https://u/${i}.png`);
    const { body } = spec({ videoRefMode: "reference", size: "1:1" }, "x", images);
    assert.deepEqual(body.image_urls, images);
    assert.equal(body.size, "1:1");
    assert.equal(body.image_with_roles, undefined);
    assert.throws(() => spec({ videoRefMode: "reference" }, "x", [...images, "https://u/9.png"]), /最多 9 张图/);
});

test("a prompt is needed unless images are connected", () => {
    assert.throws(() => spec({}, "  "), /请输入视频提示词/);
    assert.equal(spec({}, "", ["https://u/a.png"]).body.prompt, undefined);
});

test("submit returns the task id; a finished task gives the first video url", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push([url, init]);
        const body = url.includes("/tasks/")
            ? { code: 200, data: { id: "task_1", status: "completed", result: { videos: [{ url: ["https://cdn/v.mp4"], expires_at: 1 }] } } }
            : { code: 200, data: [{ status: "submitted", task_id: "task_1" }] };
        return new Response(JSON.stringify(body), { status: 200 });
    };
    const config = { model: MINI, apiKey: "k", baseUrl: "https://api.apimart.ai" };
    assert.equal(await submitApiMartVideo(config, "x", [], { fetchImpl }), "task_1");
    assert.equal(calls[0][0], "https://api.apimart.ai/v1/videos/generations");
    assert.deepEqual(await queryApiMartVideo(config, "task_1", { fetchImpl }), { status: "completed", url: "https://cdn/v.mp4" });
});

test("a failed task reports its reason; a busy platform keeps waiting", async () => {
    const config = { model: MINI, apiKey: "k" };
    const failed = async () => new Response(JSON.stringify({ code: 200, data: { status: "failed", error: { message: "内容违规" } } }), { status: 200 });
    assert.deepEqual(await queryApiMartVideo(config, "t", { fetchImpl: failed }), { status: "failed", error: "内容违规" });
    const busy = async () => new Response("{}", { status: 503 });
    assert.equal((await queryApiMartVideo(config, "t", { fetchImpl: busy })).status, "pending");
});

test("the server bills video per second of output", () => {
    const target = new URL("https://api.apimart.ai/v1/videos/generations");
    assert.deepEqual(describeRequest(target, spec({ vquality: "480p", videoSeconds: "10" }).body),
        { model: "seedance-2.0-mini", spec: "480p", count: 10, unit: "秒" });
    // No duration: Mart makes 5 seconds.
    assert.equal(describeRequest(target, { model: "seedance-2.0-mini", resolution: "720p" }).count, 5);
    // Images stay one per image.
    assert.equal(describeRequest(new URL("https://api.apimart.ai/v1/images/generations"), { model: "x", n: 2 }).unit, undefined);
});

test("price rows: one per resolution, per second; the canvas price is per-second × seconds", () => {
    const rows = priceCatalog().filter((r) => r.model === "seedance-2.0-mini");
    assert.deepEqual(rows.map((r) => [r.spec, r.costText, r.wide]), [["480p", "$0.0182", true], ["720p", "$0.039", true]]);
    assert.equal(apiMartVideoPrice({ vquality: "720p" }), 0.039);
    const prices = [{ channel: "apimart", model: "seedance-2.0-mini", spec: "720p", price: 0.5 }];
    assert.equal(lwSellPrice({ model: MINI, vquality: "720p", videoSeconds: "6" }, { provider: "apimart" }, prices), 3);
});

test("the canvas sends Mart Seedance to Mart's video API before the Volcengine check", () => {
    assert.match(bundle, /if\(wW\(l,l\.model\),isApiMartSite\(l\)&&isApiMartVideoModel\(i\)\)return apiMartVideoSubmit\(l,i,t,n,r,o,a\);if\(MA\(l\)\)/);
    assert.match(bundle, /t\.provider==="apimart-video"\?apiMartVideoPoll\(r,t,n\)/);
    assert.match(bundle, /l=i\.provider==="apimart-video"\?8e3:/);
    assert.equal(bundle.match(/videoModels:APIMART_VIDEO_MODELS\.map\(lwM=>`\$\{APIMART_SITE_ID\}::\$\{lwM\}`\)/g)?.length, 2);
    // Node settings remember the reference mode.
    assert.equal(bundle.match(/videoRefMode:t\??\.metadata\?\.videoRefMode\|\|e\.videoRefMode\|\|"first"/g)?.length, 3);
    // Connected videos / recordings (12-18): checked on stand-in links first, then uploaded and sent as extra;
    // Muse edit / continue of an earlier Muse result reuses its task instead of uploading.
    assert.match(bundle, /apiMartVideoRequestSpec\(l,n,lwFakeUrls\(r\),extraOf\(lwFakeUrls\(o\),lwFakeUrls\(a\)\)\);/);
    assert.match(bundle, /m=await lwUploadMartMaterial\(l,src\?\[\]:o,a,sig\);return\{provider:"apimart-video",model:t,id:await submitApiMartVideo\(l,n,d,\{signal:sig,extra:extraOf\(m\.videos,m\.audios\)\}\)\}/);
});

test("saving a project writes videos into the folder and opening reads them back", () => {
    // Saving: video nodes go through lwSaveVideoNode (生成视频/ or 上传视频/), not just images.
    assert.match(bundle, /for\(const le of O\)\{try\{if\(\(le\.type===Ne\.Video\|\|le\.type===Ne\.Audio\)&&le\.metadata\?\.content\)\{Q\.push\(await lwSaveVideoNode\(K,le\)\);continue\}/);
    // Opening: video nodes are read back from the folder, or from the media store for older saves.
    assert.match(bundle, /if\(le\.type===Ne\.Video\|\|le\.type===Ne\.Audio\)return lwLoadVideoNode\(K,le\);if\(le\.type!==Ne\.Image\)return le;/);
    // Videos live in the media store (media_files), not the picture store.
    assert.match(bundle, /async function lwVideoBlob\(e\)\{const t=e\.metadata\|\|\{\};if\(t\.storageKey\)\{const n=await uA\(t\.storageKey\)/);
    assert.match(bundle, /return n\.storageKey\?\{\.\.\.t,metadata:\{\.\.\.n,content:await Og\(n\.storageKey,n\.content\|\|""\)\}\}:t/);
});

test("resizing a finished video keeps its proportions, like a picture", () => {
    assert.match(bundle, /Pt=\(e\.type===Ne\.Image\|\|e\.type===Ne\.Video\)&&!!e\.metadata\?\.content;let ke=Dt,qe=dt;if\(Pt\)\{const Vt=Math\.max\(\.01,\(Number\(e\.metadata\?\.naturalWidth\)/);
});

test("video nodes carry no 视频1-style reference badge", () => {
    assert.match(bundle, /m&&e\.type!==Ne\.Image&&e\.type!==Ne\.Video&&!oe\?y\.jsx\(Xze,\{reference:m\}\):null/);
});

// 2026-12-03：用户要求换播放方式——鼠标移到视频中间才出现播放/暂停，悬停时底部有进度条；点画面本身只是拖动节点。
test("canvas videos use the custom player: center play button, bottom bar, no native controls", () => {
    assert.match(bundle, /function nke\(\{node:e,theme:t\}\)\{return e\.metadata\?\.content\?y\.jsx\(LwVideoPlayer,\{node:e\}\):/);
    const player = bundle.slice(bundle.indexOf("function LwVideoPlayer("), bundle.indexOf("async function lwGrabVideoFrame("));
    assert.doesNotMatch(player, /controls:!0/);
    assert.match(player, /g\(Math\.hypot\(C,E\)<Math\.max\(36,Math\.min\(S\.width,S\.height\)\*\.22\)\)/, "play button only near the middle");
    assert.match(player, /className:"lw-vp-center",[^}]*onPointerDown:v,onMouseDown:v,onDoubleClick:v,onClick:w/, "buttons do not start a node drag");
    assert.match(player, /"data-lw-video-node":e\.id/);
});

test("generating from a video node regenerates in that node, keeping the old video until the new one arrives", () => {
    assert.match(bundle, /wn=Ee\?\.type===Ne\.Video,Mn=wn\?O:cn\(\)/);
    assert.match(bundle, /_\(Wr=>wn\?Wr\.map\(lr=>lr\.id===O\?\{\.\.\.lr,\.\.\.Dr,metadata:\{\.\.\.lr\.metadata,\.\.\.Dr\.metadata,generatedAt:void 0,errorDetails:void 0\}\}:lr\)/);
});

test("a focused video player does not block canvas shortcuts (Delete, undo, select all)", () => {
    assert.match(bundle, /const editable=!\(K\.target instanceof HTMLMediaElement\)&&\(K\.target instanceof HTMLInputElement/);
});

test("MiniMax H3 / H3-Max: own resolutions and lengths, always with sound, prompt required", () => {
    const body = (model, patch, images = [], prompt = "狗在跑") => apiMartVideoRequestSpec({ model: `apimart::${model}`, ...patch }, prompt, images).body;
    assert.deepEqual(body("MiniMax-H3", { vquality: "720p", videoSeconds: "8", size: "9:16" }),
        { model: "MiniMax-H3", prompt: "狗在跑", duration: 8, resolution: "768P", aspect_ratio: "9:16" });
    // Nearest resolution the model has, never higher; no generate_audio switch.
    assert.equal(body("MiniMax-H3", { vquality: "4k" }).resolution, "2K");
    assert.equal(body("MiniMax-H3-Max", { vquality: "4k" }).resolution, "1080P");
    assert.equal(body("MiniMax-H3-Max", { vquality: "720p" }).resolution, "768P");
    assert.equal(body("MiniMax-H3", {}).generate_audio, undefined);
    // H3-Max is 5–15 s; H3 4–15 s.
    assert.equal(body("MiniMax-H3-Max", { videoSeconds: "4" }).duration, 5);
    assert.equal(body("MiniMax-H3", { videoSeconds: "4" }).duration, 4);
    // Frames use first_frame_image / last_frame_image; the ratio follows the picture.
    assert.deepEqual(body("MiniMax-H3", { videoRefMode: "firstlast", size: "1:1" }, ["a", "b"]),
        { model: "MiniMax-H3", prompt: "狗在跑", duration: 5, resolution: "768P", first_frame_image: "a", last_frame_image: "b" });
    assert.deepEqual(body("MiniMax-H3-Max", { videoRefMode: "reference", size: "auto" }, ["a", "b", "c"]).image_urls, ["a", "b", "c"]);
    assert.throws(() => body("MiniMax-H3", {}, ["a"], ""), /MiniMax H3 必须填写提示词/);
});

test("MiniMax charges images beyond its free count, on the server and in the price list", () => {
    const target = new URL("https://api.apimart.ai/v1/videos/generations");
    assert.deepEqual(describeRequest(target, { model: "MiniMax-H3-Max", resolution: "1080P", duration: 8, image_urls: ["a", "b", "c", "d"] }),
        { model: "MiniMax-H3-Max", spec: "1080p", count: 8, unit: "秒", extraImages: 2 });
    // First + last frame (2 images) is within both free counts.
    assert.equal(describeRequest(target, { model: "MiniMax-H3", resolution: "2K", duration: 5, first_frame_image: "a", last_frame_image: "b" }).extraImages, undefined);
    assert.equal(describeRequest(target, { model: "MiniMax-H3", resolution: "2K", duration: 5, image_urls: ["1", "2", "3", "4", "5", "6", "7"] }).extraImages, 2);
    const imageRows = priceCatalog().filter((r) => r.perImage).map((r) => [r.model, r.spec, r.costText]);
    assert.deepEqual(imageRows, [["seedream-5-5", "image", "$0.0064"], ["MiniMax-H3-Max", "image", "$0.0571"], ["MiniMax-H3", "image", "$0.0229"], ["MiniMax-H3-Lite", "image", "$0.02"]]);
});

test("MiniMax H3 Lite: like H3 but 480P / 768P only, five free images, cheaper", () => {
    const body = (patch, images = [], prompt = "狗在跑") => apiMartVideoRequestSpec({ model: "apimart::MiniMax-H3-Lite", ...patch }, prompt, images).body;
    assert.deepEqual(body({ vquality: "480p", videoSeconds: "4", size: "21:9" }),
        { model: "MiniMax-H3-Lite", prompt: "狗在跑", duration: 4, resolution: "480P", aspect_ratio: "21:9" });
    // 1080p / 2K / 4K fall back to 768P; no sound switch; prompt required.
    assert.equal(body({ vquality: "4k" }).resolution, "768P");
    assert.equal(body({ vquality: "1080p" }).resolution, "768P");
    assert.equal(body({}).generate_audio, undefined);
    assert.throws(() => body({}, ["a"], ""), /MiniMax H3 Lite 必须填写提示词/);
    assert.deepEqual(body({ videoRefMode: "first", size: "16:9" }, ["a"]),
        { model: "MiniMax-H3-Lite", prompt: "狗在跑", duration: 5, resolution: "768P", first_frame_image: "a" });
    assert.equal(apiMartVideoPrice({ model: "MiniMax-H3-Lite", vquality: "768p" }), 0.04);
    const target = new URL("https://api.apimart.ai/v1/videos/generations");
    assert.deepEqual(describeRequest(target, { model: "MiniMax-H3-Lite", resolution: "768P", duration: 6, image_urls: ["1", "2", "3", "4", "5", "6", "7"] }),
        { model: "MiniMax-H3-Lite", spec: "768p", count: 6, unit: "秒", extraImages: 2 });
});

test("MAGI-2: fixed 1080p, 4–30 s, sound switch, prompt required, reference mode said explicitly", () => {
    const body = (patch, images = [], prompt = "狗在跑") => apiMartVideoRequestSpec({ model: "apimart::magi-2", ...patch }, prompt, images).body;
    assert.deepEqual(body({ vquality: "720p", videoSeconds: "30", size: "9:16" }),
        { model: "magi-2", prompt: "狗在跑", duration: 30, resolution: "1080p", generate_audio: true, aspect_ratio: "9:16" });
    assert.deepEqual(body({ videoRefMode: "firstlast", videoGenerateAudio: "false", size: "21:9" }, ["a", "b"]),
        { model: "magi-2", prompt: "狗在跑", duration: 5, resolution: "1080p", generate_audio: false, first_frame_image: "a", last_frame_image: "b" });
    const ref = body({ videoRefMode: "reference", size: "1:1" }, Array.from({ length: 10 }, (_, i) => `u${i}`));
    assert.equal(ref.omni_reference_task_type, "reference");
    assert.equal(ref.image_urls.length, 10);
    assert.throws(() => body({ videoRefMode: "reference" }, Array.from({ length: 11 }, (_, i) => `u${i}`)), /MAGI 2 全能参考最多 10 张图/);
    assert.throws(() => body({}, ["a"], ""), /MAGI 2 必须填写提示词/);
    assert.deepEqual(apiMartVideoOptions("magi-2").resolutions, ["1080p"]);
    assert.equal(describeRequest(new URL("https://api.apimart.ai/v1/videos/generations"), { model: "magi-2", resolution: "1080p", duration: 30 }).count, 30);
    assert.equal(apiMartVideoPrice({ model: "magi-2" }), 0.08);
});


test("MAGI-2 follows its official settings: ratio in first/last-frame mode, seed, prompt enhance", () => {
    const body = (patch, images = []) => apiMartVideoRequestSpec({ model: "apimart::magi-2", ...patch }, "狗在跑", images).body;
    // First/last frame: "auto" follows the picture (no field); a chosen ratio is sent, except 21:9.
    assert.equal(body({ videoRefMode: "first", size: "auto" }, ["a"]).aspect_ratio, undefined);
    assert.equal(body({ videoRefMode: "first", size: "9:16" }, ["a"]).aspect_ratio, "9:16");
    assert.equal(body({ videoRefMode: "firstlast", size: "3:4" }, ["a", "b"]).aspect_ratio, "3:4");
    assert.equal(body({ videoRefMode: "first", size: "21:9" }, ["a"]).aspect_ratio, undefined);
    // Never Seedance's fields on MAGI-2.
    assert.equal(body({ videoRefMode: "first", size: "9:16" }, ["a"]).image_with_roles, undefined);
    // Seed: 0–2147483647, otherwise random (not sent).
    assert.equal(body({ videoSeed: "42" }).seed, 42);
    assert.equal(body({ videoSeed: "" }).seed, undefined);
    assert.equal(body({ videoSeed: "99999999999" }).seed, undefined);
    // Prompt enhance: default sends nothing; on/off are sent (and route to the official channel).
    assert.equal(body({ videoEnhance: "" }).enhance_prompt, undefined);
    assert.equal(body({ videoEnhance: "true" }).enhance_prompt, true);
    assert.equal(body({ videoEnhance: "false" }).enhance_prompt, false);
    // Other models keep their rules: Seedance frames lock the ratio, no seed / enhance.
    const seed = apiMartVideoRequestSpec({ model: "apimart::seedance-2.0", videoRefMode: "first", size: "9:16", videoSeed: "42", videoEnhance: "true" }, "x", ["a"]).body;
    assert.equal(seed.size, "adaptive");
    assert.equal(seed.seed, undefined);
    assert.equal(seed.enhance_prompt, undefined);
});

// 2026-12-03：接 Mart 的 Muse Video（Meta，muse-video-ext）。2026-12-17：同一个编号已经是 2.0：
// 固定 720p、带声音，4–30 秒，最多 10 张图（合计 ≤11 MiB），可以 1 张当首帧（generation_type frame），
// 或全部只作参考（generation_type reference，不说的话 2.0 会把第 1 张当首帧），8 种比例（多了 21:9），$0.012/秒。
// 同天用户要了第三种「首帧＋参考」（firstref）：不发 generation_type，第 1 张当首帧、其余当参考，比例跟第 1 张。
test("Muse Video 2: 720p, sound switch, 4–30 s, first frame or references said explicitly, eight ratios", () => {
    const body = (patch, images = []) => apiMartVideoRequestSpec({ model: "apimart::muse-video-ext", ...patch }, "海浪", images).body;
    // 2026-12-18: sound can be switched off (generate_audio false); on is the default and not sent.
    assert.deepEqual(body({ videoSeconds: "8", vquality: "1080p", videoGenerateAudio: "false", size: "adaptive" }),
        { model: "muse-video-ext", prompt: "海浪", duration: 8, resolution: "720p", aspect_ratio: "16:9", generate_audio: false });
    assert.equal(body({}).generate_audio, undefined);
    assert.equal(body({ videoSeconds: "4" }).duration, 4);
    assert.equal(body({ videoSeconds: "3" }).duration, 5, "below 4 s falls back to the default");
    assert.equal(body({ videoSeconds: "45" }).duration, 30);
    assert.equal(body({ size: "3:2" }).aspect_ratio, "3:2");
    assert.equal(body({ size: "21:9" }).aspect_ratio, "21:9");
    // First frame (the default with images): exactly one image, no ratio (the video keeps its shape).
    assert.deepEqual(body({ size: "9:16" }, ["https://u/a.png"]),
        { model: "muse-video-ext", prompt: "海浪", duration: 5, resolution: "720p", image_urls: ["https://u/a.png"], generation_type: "frame" });
    assert.throws(() => body({ videoRefMode: "first" }, ["https://u/a.png", "https://u/b.png"]), /首帧模式只能连 1 张图/);
    // References: said explicitly, a chosen ratio is kept, none means "follow the images".
    assert.deepEqual(body({ videoRefMode: "reference", size: "adaptive" }, ["https://u/a.png", "https://u/b.png"]),
        { model: "muse-video-ext", prompt: "海浪", duration: 5, resolution: "720p", image_urls: ["https://u/a.png", "https://u/b.png"], generation_type: "reference" });
    assert.equal(body({ videoRefMode: "reference", size: "9:16" }, ["https://u/a.png"]).aspect_ratio, "9:16");
    // 2026-12-18: first + last frame (images 1 and 2 open and close it; swap turns them round).
    assert.deepEqual(body({ videoRefMode: "firstlast", videoRefSwap: "true" }, ["https://u/a.png", "https://u/b.png"]),
        { model: "muse-video-ext", prompt: "海浪", duration: 5, resolution: "720p", image_urls: ["https://u/b.png", "https://u/a.png"], generation_type: "first_last" });
    assert.throws(() => body({ videoRefMode: "firstlast" }, ["https://u/a.png"]), /首尾帧模式要连至少 2 张图/);
    // First frame plus references: no generation_type at all, image 1 opens the video, no ratio sent.
    assert.deepEqual(body({ videoRefMode: "firstref", size: "9:16" }, ["https://u/a.png", "https://u/b.png", "https://u/c.png"]),
        { model: "muse-video-ext", prompt: "海浪", duration: 5, resolution: "720p", image_urls: ["https://u/a.png", "https://u/b.png", "https://u/c.png"] });
    assert.deepEqual(body({ videoRefMode: "firstref" }, ["https://u/a.png"]).image_urls, ["https://u/a.png"]);
    assert.equal(apiMartVideoRatioLocked({ model: "muse-video-ext", videoRefMode: "firstref" }), true);
    assert.doesNotThrow(() => body({ videoRefMode: "firstref" }, Array.from({ length: 10 }, (_, i) => `https://u/${i}.png`)));
    assert.throws(() => body({ videoRefMode: "firstref" }, Array.from({ length: 11 }, (_, i) => `https://u/${i}.png`)), /Muse Video 2 (首帧＋参考最多 10 张图|一次最多 10 个素材)/);
    assert.throws(() => body({ videoRefMode: "first" }, ["https://u/a.png", "https://u/b.png"]), /切换到「首尾帧」「首帧＋参考」或「全能参考」/);
    // Other models never get it: an old firstref setting falls back to first frame.
    assert.equal(apiMartVideoRequestSpec({ model: "apimart::happywan", videoRefMode: "firstref" }, "x", ["https://u/a.png"]).body.image_with_roles[0].role, "first_frame");
    assert.doesNotThrow(() => body({ videoRefMode: "reference" }, Array.from({ length: 10 }, (_, i) => `https://u/${i}.png`)));
    assert.throws(() => body({ videoRefMode: "reference" }, Array.from({ length: 11 }, (_, i) => `https://u/${i}.png`)), /Muse Video 2 (全能参考最多 10 张图|一次最多 10 个素材)/);
    assert.throws(() => apiMartVideoRequestSpec({ model: "muse-video-ext" }, "", ["https://u/a.png"]), /Muse Video 2 必须填写提示词/);
    const opts = apiMartVideoOptions("muse-video-ext");
    assert.deepEqual([opts.label, opts.resolutions, opts.minSeconds, opts.maxSeconds, opts.maxImages, opts.soundToggle, opts.refModes, opts.referenceBytes],
        ["Muse Video 2", ["720p"], 4, 30, 10, true, ["first", "firstlast", "frames", "firstref", "i2v", "reference", "v2v", "edit", "extend"], 11534336]);
    assert.equal(apiMartVideoPrice({ model: "muse-video-ext", vquality: "720p" }), 0.012);
    // Billing: the seconds asked for, at least 4 (HappyWan still from 2), at most 30.
    const describe = (duration, model = "muse-video-ext") => describeRequest(new URL("https://api.apimart.ai/v1/videos/generations"), { model, resolution: "720p", duration });
    assert.deepEqual(describe(2), { model: "muse-video-ext", spec: "720p", count: 4, unit: "秒" });
    assert.equal(describe(30).count, 30);
    assert.equal(describe(2, "happywan").count, 2);
});

// 2026-12-09：接 Mart 的 HappyWan（阿里，happywan / happywan-prime 优速版）：480P/720P/1080P，2–45 秒，可关声音（字段 audio），
// 首帧/首尾帧用 image_with_roles，参考图要带 generation_type + omni_reference_task_type。
test("HappyWan and Prime: 480P–1080P, 2–45 s, sound switch, frames by role, references said explicitly", () => {
    const body = (model, patch, images = [], prompt = "海浪") => apiMartVideoRequestSpec({ model: `apimart::${model}`, ...patch }, prompt, images).body;
    assert.ok(APIMART_SITE_MODELS.includes("happywan") && APIMART_SITE_MODELS.includes("happywan-prime"));
    // Text to video: upper-case resolution, "audio" (not generate_audio), aspect_ratio, landscape for adaptive.
    assert.deepEqual(body("happywan", { vquality: "720p", videoSeconds: "8", videoGenerateAudio: "false", size: "9:16" }),
        { model: "happywan", prompt: "海浪", duration: 8, resolution: "720P", audio: false, return_last_frame: true, aspect_ratio: "9:16" });
    assert.equal(body("happywan", { size: "adaptive" }).aspect_ratio, "16:9");
    assert.equal(body("happywan", { size: "21:9" }).aspect_ratio, "21:9");
    assert.equal(body("happywan", {}).audio, true);
    assert.equal(body("happywan-prime", { vquality: "1080p" }).resolution, "1080P");
    assert.equal(body("happywan", { vquality: "4k" }).resolution, "1080P", "falls back to the nearest it has");
    // 2–45 seconds.
    assert.equal(body("happywan", { videoSeconds: "2" }).duration, 2);
    assert.equal(body("happywan", { videoSeconds: "45" }).duration, 45);
    assert.equal(body("happywan", { videoSeconds: "60" }).duration, 45);
    // First frame / first + last frame by role, ratio follows the images; prompt may be empty.
    assert.deepEqual(body("happywan", { videoRefMode: "first", size: "9:16" }, ["https://u/a.png"], ""),
        { model: "happywan", duration: 5, resolution: "720P", audio: true, return_last_frame: true, aspect_ratio: "adaptive", image_with_roles: [{ url: "https://u/a.png", role: "first_frame" }] });
    assert.deepEqual(body("happywan", { videoRefMode: "firstlast", videoRefSwap: "true" }, ["https://u/a.png", "https://u/b.png"]).image_with_roles,
        [{ url: "https://u/b.png", role: "first_frame" }, { url: "https://u/a.png", role: "last_frame" }]);
    assert.throws(() => body("happywan", { videoRefMode: "first" }, ["https://u/a.png", "https://u/b.png"]), /首帧模式只能连 1 张图/);
    // References: both fields, or the platform reads bare images as frames.
    const ref = body("happywan", { videoRefMode: "reference", size: "adaptive" }, ["https://u/a.png", "https://u/b.png", "https://u/c.png"]);
    assert.deepEqual([ref.image_urls.length, ref.generation_type, ref.omni_reference_task_type, ref.aspect_ratio], [3, "reference", "reference", "adaptive"]);
    assert.throws(() => body("happywan", { videoRefMode: "reference" }, Array.from({ length: 51 }, (_, i) => `https://u/${i}.png`)), /HappyWan 全能参考最多 50 张图/);
    const opts = apiMartVideoOptions("happywan-prime");
    // 2026-12-18: Prime adds 4K; both take a last frame alone, and edit / extend a video.
    assert.deepEqual([opts.label, opts.resolutions, opts.minSeconds, opts.maxSeconds, opts.soundToggle, opts.promptRequired, opts.refModes, opts.hdr],
        ["HappyWan Prime", ["480p", "720p", "1080p", "4k"], 2, 45, true, false, ["first", "last", "firstlast", "reference", "edit", "extend"], true]);
    assert.equal(apiMartVideoPrice({ model: "happywan", vquality: "720p" }), 0.0857144);
    assert.equal(apiMartVideoPrice({ model: "happywan-prime", vquality: "1080p" }), 0.2571432);
    // Billing: up to 45 s for HappyWan (others stay at 30), "let the model decide" at 45.
    const d = (b) => describeRequest(new URL("https://api.apimart.ai/v1/videos/generations"), b);
    assert.deepEqual(d({ model: "happywan", resolution: "1080P", duration: 45 }), { model: "happywan", spec: "1080p", count: 45, unit: "秒" });
    assert.equal(d({ model: "happywan-prime", resolution: "720P", duration: -1 }).count, 45);
    assert.equal(d({ model: "happywan", resolution: "720P", duration: 99 }).count, 45);
    assert.equal(d({ model: "seedance-2.5", resolution: "720p", duration: 45 }).count, 30);
    // Shown price = per-second price × seconds, the same row the relay charges.
    const prices = [{ channel: "apimart", model: "happywan", spec: "720p", price: "1.15" }];
    assert.equal(lwSellPrice({ model: "apimart::happywan", vquality: "720p", videoSeconds: "10" }, { provider: "apimart" }, prices), 11.5);
    // Menu group.
    assert.match(bundle, /r\.includes\("happywan"\)\?"Alibaba"/);
});

test("HappyWan shows the Alibaba icon in the model menu", async () => {
    const svg = await readFile(new URL("../icons/alibaba.svg", import.meta.url), "utf8");
    assert.match(svg, /^<svg[\s\S]*<title>Alibaba<\/title>[\s\S]*<\/svg>$/);
    assert.doesNotMatch(svg, /<script|href=|on\w+=/i);
    assert.match(bundle, /t\.includes\("happywan"\)\?"\.\/icons\/alibaba\.svg"/);
    assert.match(bundle, /e==="Alibaba"\?y\.jsx\("img",\{src:"\.\/icons\/alibaba\.svg"/);
    const names = await readFile(new URL("../display-model-names.js", import.meta.url), "utf8");
    assert.match(names, /\["happywan", "\.\/icons\/alibaba\.svg"\]/);
});
