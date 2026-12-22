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
