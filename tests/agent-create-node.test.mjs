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
