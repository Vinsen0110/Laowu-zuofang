import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const src = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");

test("create_node: audio-only fields a model fills in anyway do not fail a picture or video node (12-22: six failures)", () => {
    assert.doesNotMatch(src, /只能用在音频节点/);
    // Those fields are read only in the audio branch of paramsFor.
    const audio = src.slice(src.indexOf('} else if (kind === "audio") {'), src.indexOf("return meta;", src.indexOf('} else if (kind === "audio") {')));
    for (const field of ["a.task", "a.language", "a.my_voice", "a.subtitles"]) assert.ok(audio.includes(field), field);
    const before = src.slice(0, src.indexOf('} else if (kind === "audio") {'));
    assert.doesNotMatch(before.slice(before.indexOf("const paramsFor")), /a\.(task|language|my_voice)\b/);
});

test("web search (12-22): GPT and Gemini search, DeepSeek does not; the Agent is told which; the relay bills each search", async () => {
    assert.match(src, /tools: \[\{ functionDeclarations: tools \}, \{ google_search: \{\} \}\]/);
    assert.match(src, /\{ type: "web_search" \}\] \}/);
    assert.match(src, /const canSearch = \(model\) => model\.api === "responses" \|\| model\.api === "gemini";/);
    assert.match(src, /step\("联网搜索", q\)/);
    const { countWebSearches, searchMilli } = await import("../account/relay.js");
    assert.equal(countWebSearches({ output: [{ type: "web_search_call", action: { type: "search" } }, { type: "web_search_call", action: { type: "open_page" } }, { type: "message" }] }), 1);
    assert.equal(countWebSearches({ candidates: [{ groundingMetadata: { webSearchQueries: ["a", "b"] } }] }), 1);
    assert.equal(countWebSearches({ candidates: [{ content: { parts: [{ text: "hi" }] } }] }), 0);
    assert.equal(searchMilli("gpt-6.2-sol", 2), 300);
    assert.equal(searchMilli("gemini-3.8-flash", 1), 300);
    assert.equal(searchMilli("deepseek-v4.1-flash", 1), 0);
});

test("the Agent names models like the menus do (12-22: it listed nano-banana-pro（Mart）)", async () => {
    const names = await readFile(new URL("../display-model-names.js", import.meta.url), "utf8");
    assert.match(names, /globalThis\.__lwModelDisplayName = \(id\) => DISPLAY_NAME_MAP\.get\(String\(id \|\| ""\)\.split\("::"\)\.pop\(\)\) \|\| "";/);
    const tidy = new Function("globalThis", `${src.slice(src.indexOf("const tidyLabel"), src.indexOf("// 分轨 / 翻配"))}; return tidyLabel;`)({ __lwModelDisplayName: (id) => ({ "nano-banana-pro": "Nano Banana Pro" })[id.split("::").pop()] || "" });
    assert.equal(tidy({ id: "tudou::nano-banana-pro", label: "nano-banana-pro（渠道 1）" }).label, "Nano Banana Pro（渠道 1）");
    assert.equal(tidy({ id: "apimart::seed-audio-1.5", label: "seed-audio-1.5（渠道 2）" }).label, "Seed Audio 1.5（渠道 2）");
    assert.equal(tidy({ id: "x::unknown-model", label: "unknown-model（渠道 2）" }).label, "unknown-model（渠道 2）");
});
