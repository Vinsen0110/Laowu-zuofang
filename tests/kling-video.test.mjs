// 2026-12-17 (v2.2): Kling 4.5 Preview joins channel 2 as a video model (user: 「给我把可灵的这个也接一下吧」).
// Docs .../videos/kling-v4.5-preview/generation: text or 1–2 frame images (first / first + last), 480p or
// 1080p, 3–45 s, always with sound, prompt required, a ratio only without images (six of them).
// Member price $0.0529416/s (480p), $0.1985296/s (1080p).
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
    APIMART_VIDEO_MODELS,
    apiMartVideoOptions,
    apiMartVideoPrice,
    apiMartVideoRatioLocked,
    apiMartVideoRefMode,
    apiMartVideoRequestSpec,
    apiMartVideoSeconds,
    isApiMartVideoModel,
} from "../apimart-api.js";
import { priceCatalog } from "../account/catalog.js";
import { describeRequest } from "../account/describe.js";

const root = new URL("../", import.meta.url);
const bundle = await readFile(new URL("assets/index-B2KJ37fm.js", root), "utf8");
const names = await readFile(new URL("display-model-names.js", root), "utf8");

const model = "apimart::kling-v4.5-preview";
const kling = (patch = {}, images = [], prompt = "一只橘猫走过木地板") =>
    apiMartVideoRequestSpec({ provider: "apimart", model, ...patch }, prompt, images);

test("Kling 4.5 Preview is a channel 2 video model with its own limits", () => {
    assert.ok(APIMART_VIDEO_MODELS.includes("kling-v4.5-preview"));
    assert.ok(isApiMartVideoModel(model));
    const o = apiMartVideoOptions(model);
    assert.equal(o.label, "Kling 4.5 Preview");
    assert.deepEqual(o.resolutions, ["480p", "1080p"]);
    assert.deepEqual([o.minSeconds, o.maxSeconds, o.maxImages], [3, 45, 2]);
    assert.deepEqual(o.refModes, ["first", "firstlast"]);
    assert.deepEqual(o.ratios, ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"]);
    // Sound cannot be switched off, so the toolbar shows no sound switch; a prompt is always needed.
    assert.equal(o.soundToggle, false);
    assert.equal(o.promptRequired, true);
    assert.equal(apiMartVideoPrice({ model, vquality: "480p" }), 0.0529416);
    assert.equal(apiMartVideoPrice({ model, vquality: "1080p" }), 0.1985296);
});

test("text to video sends a ratio; anything it lacks becomes 16:9", () => {
    assert.deepEqual(kling({ vquality: "1080p", videoSeconds: 10, size: "21:9" }), {
        endpoint: "/videos/generations",
        body: { model: "kling-v4.5-preview", prompt: "一只橘猫走过木地板", duration: 10, resolution: "1080p", aspect_ratio: "21:9" },
    });
    assert.equal(kling({ size: "3:2" }).body.aspect_ratio, "16:9");
    assert.equal(kling({ size: "auto" }).body.aspect_ratio, "16:9");
    // No sound field (audio:false is refused upstream), no generation_type.
    assert.deepEqual(Object.keys(kling().body).sort(), ["aspect_ratio", "duration", "model", "prompt", "resolution"]);
});

test("frames go in image_urls and never with a ratio", () => {
    const first = kling({ vquality: "480p", size: "9:16" }, ["https://u/a.png"]).body;
    assert.deepEqual(first, { model: "kling-v4.5-preview", prompt: "一只橘猫走过木地板", duration: 5, resolution: "480p", image_urls: ["https://u/a.png"] });
    const both = kling({ videoRefMode: "firstlast", size: "16:9" }, ["https://u/a.png", "https://u/b.png"]).body;
    assert.deepEqual(both.image_urls, ["https://u/a.png", "https://u/b.png"]);
    assert.equal("aspect_ratio" in both, false);
    // The swap button puts the second picture first.
    assert.deepEqual(kling({ videoRefMode: "firstlast", videoRefSwap: "true" }, ["https://u/a.png", "https://u/b.png"]).body.image_urls, ["https://u/b.png", "https://u/a.png"]);
    assert.throws(() => kling({ videoRefMode: "first" }, ["https://u/a.png", "https://u/b.png"]), /切换到「首尾帧」/);
    assert.throws(() => kling({ videoRefMode: "firstlast" }, ["https://u/a.png"]), /要连 2 张图/);
    // A mode it lacks (left on the node by another model) means first frame.
    assert.equal(apiMartVideoRefMode({ model, videoRefMode: "reference" }), "first");
    assert.equal(apiMartVideoRatioLocked({ model, videoRefMode: "firstlast" }), true);
    assert.throws(() => kling({}, [], " "), /必须填写提示词/);
});

test("resolution and seconds stay inside what it takes", () => {
    assert.equal(kling({ vquality: "720p" }).body.resolution, "480p");
    assert.equal(kling({ vquality: "4k" }).body.resolution, "1080p");
    assert.equal(apiMartVideoSeconds({ model, videoSeconds: 3 }), 3);
    assert.equal(apiMartVideoSeconds({ model, videoSeconds: 60 }), 45);
    assert.equal(apiMartVideoSeconds({ model }), 5);
});

test("billing: per second, 3–45 s, one price row per resolution", () => {
    const target = new URL("https://api.apimart.ai/v1/videos/generations");
    const bill = (duration) => describeRequest(target, { model: "kling-v4.5-preview", duration, resolution: "1080p" });
    assert.deepEqual(bill(3), { model: "kling-v4.5-preview", spec: "1080p", count: 3, unit: "秒" });
    assert.equal(bill(45).count, 45);
    assert.equal(bill(1).count, 3);
    assert.equal(bill(90).count, 45);
    assert.equal(bill(-1).count, 45);
    const rows = priceCatalog().filter((r) => r.model === "kling-v4.5-preview");
    assert.deepEqual(rows.map((r) => [r.spec, r.label, r.costText]), [
        ["480p", "视频 · Kling 4.5 Preview · 480p（每秒）", "$0.0529416"],
        ["1080p", "视频 · Kling 4.5 Preview · 1080p（每秒）", "$0.1985296"],
    ]);
    assert.ok(rows.every((r) => r.channel === "apimart" && r.perSecond));
});

test("canvas: its name and maker in the model menu", () => {
    assert.match(names, /\["kling-v4\.5-preview", "Kling 4\.5 Preview"\]/);
    assert.match(bundle, /r\.includes\("muse"\)\?"Meta":r\.includes\("kling"\)\?"Kuaishou":/);
});

// Kling's coloured mark (blue-green-yellow), the user's pick on 12-17 — kling.ai itself now uses a black-and-white
// logo. Same lobe-icons set as the other model icons, so it is drawn in full colour on both themes.
test("canvas: the coloured Kling mark in menus and the toolbar", async () => {
    const svg = await readFile(new URL("icons/kling.svg", root), "utf8");
    assert.match(svg, /^<svg height="1em" style="flex:none;line-height:1" viewBox="0 0 24 24" width="1em" xmlns="http:\/\/www\.w3\.org\/2000\/svg"><title>Kling<\/title>/);
    assert.equal((svg.match(/<path d="/g) || []).length, 4);
    assert.match(svg, /stop-color="#FFF959"/);
    assert.match(svg, /stop-color="#003EFF"/);
    assert.doesNotMatch(svg, /<script|\son[a-z]+=|href=|<image|_R_0_/i);
    assert.match(bundle, /function Q2e\(e\)\{const t=e\.toLowerCase\(\);return t\.includes\("magi"\)\?"\.\/icons\/sand\.svg":t\.includes\("kling"\)\?"\.\/icons\/kling\.svg":/);
    assert.match(bundle, /t\.endsWith\("\/openai\.svg"\)\?" dark:invert":" dark:brightness-\[1\.3\] dark:saturate-\[1\.1\]"/);
    assert.match(bundle, /e==="Kuaishou"\?y\.jsx\("img",\{src:"\.\/icons\/kling\.svg",alt:"",width:16,height:16,className:"canvas-provider-icon size-4 shrink-0 object-contain"\}\)/);
    assert.match(names, /\["kling", "\.\/icons\/kling\.svg"\]/);
    assert.doesNotMatch(names, /INVERT_ICONS/);
});
