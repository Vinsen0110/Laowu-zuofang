// 2026-12-18: the Agent has to know how the canvas works and what each release added. Every release that shows
// update notes must also add a line to 【更新记录】 in canvas-assistant.js (and a how-to when it adds a feature).
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const notesOf = (html) => JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);

test("the Agent's 【更新记录】 covers the release in index.html", async () => {
    const [html, agent] = await Promise.all([read("index.html"), read("canvas-assistant.js")]);
    const { version } = notesOf(html);
    const history = agent.slice(agent.indexOf("【更新记录】"));
    assert.ok(agent.includes("【更新记录】"), "Agent has no 【更新记录】");
    assert.match(history, new RegExp(`\\n\\s*${version.replace(".", "\\.")}：`), `【更新记录】 has no line for ${version}`);
});

test("the Agent has the canvas and video how-tos and reads the live update notes", async () => {
    const agent = await read("canvas-assistant.js");
    for (const part of ["【画布使用说明】", "【视频使用说明", "【音频使用说明】"]) assert.ok(agent.includes(part), part);
    for (const mode of ["首帧", "尾帧", "首尾帧", "智能帧", "首帧＋参考", "图生视频", "全能参考", "视频转视频", "改视频", "续拍", "尾帧续拍", "自动：让模型决定长度", "＋ PDF", "4K"]) {
        assert.ok(agent.includes(mode), `how-to misses ${mode}`);
    }
    assert.match(agent, /getElementById\("lw-update-notes"\)/);
    assert.match(agent, /makeSession\(active, convo, agentSystem\(\) \+ modelNote\(active\), TOOL_DEFS\)/);
});

test("the Agent's how-tos never name the upstream platform", async () => {
    const agent = await read("canvas-assistant.js");
    const prompt = agent.slice(agent.indexOf("const SYSTEM"), agent.indexOf("const agentSystem"));
    assert.doesNotMatch(prompt, /apimart|runninghub|grsai|tudou|土豆|\$\d/i);
});

test("the Agent answers task requests step by step (translate a video, doodle edit, voice clone …)", async () => {
    const agent = await read("canvas-assistant.js");
    const needs = agent.slice(agent.indexOf("【常见需求怎么做】"), agent.indexOf("【更新记录】"));
    for (const step of ["① 提取原文", "② 翻译", "用视频里原来的声音", "翻配", "涂鸦编辑", "按标注改图", "局部编辑", "AI 修改", "我的音色", "选一段录音",
        "分轨", "反推提示词", "生成放大图", "切图", "多角度", "配置快捷工具", "截取帧", "尾帧续拍", "存素材", "兑换码充值", "重试"]) {
        assert.ok(needs.includes(step), `【常见需求怎么做】 misses ${step}`);
    }
    // 「超分」 only opens a "暂未实现" box, so the Agent must not send people to it.
    assert.doesNotMatch(needs, /「超分」|AI 超分/);
});

test("the Agent panel steps aside while the full-screen picture viewer is open (it used to cover the right of the picture)", async () => {
    const src = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");
    assert.match(src, /body:has\(\.canvas-image-viewer\) \.lw-as,body:has\(\.canvas-image-viewer\) \.lw-as-edge\{transform:translateX\(calc\(100% \+ 24px\)\);opacity:0;pointer-events:none\}/);
    const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
    assert.match(bundle, /canvas-image-viewer fixed inset-0/, "the viewer still carries the class the rule looks for");
});

test("the Agent's reference chips use the canvas preview, not the original picture (five 8K pictures froze the page ~3 s)", async () => {
    const src = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");
    const thumb = src.slice(src.indexOf("const thumb = (n) =>"), src.indexOf("const dropped = new Set()"));
    assert.match(thumb, /\[data-node-id="\$\{CSS\.escape\(String\(n\.id\)\)\}"\] img`\)\?\.currentSrc/);
    assert.match(thumb, /> BIG_PIXELS\) src = ""/, "a big picture whose node is off screen shows the icon, not the original");
});

test("a video over 18 MB is no longer refused: it goes as a picture a second plus its sound (the site's own 720p videos are 21–26 MB)", async () => {
    const src = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");
    assert.doesNotMatch(src, /超过 18 MB，先剪短一点再引用/);
    assert.match(src, /if \(blob\.size <= MAX_VIDEO_BYTES\) return \{ parts: \[\{ kind: "video"/);
    assert.match(src, /const frames = await videoFrames\(blob, signal\);/);
    assert.match(src, /parts\.push\(\{ kind: "audio", mime: "audio\/wav", data: sound \}\)/);
    assert.match(src, /media: got\.parts \}\]/, "GPT / DeepSeek: the Gemini helper gets the same pictures and sound");
});

test("shot-by-shot copy of a reference video: capture_frame tool, the three steps, and the canvas side", async () => {
    const src = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");
    assert.match(src, /\{ name: "capture_frame", description:/);
    assert.match(src, /if \(call\.name === "capture_frame"\) \{/);
    assert.match(src, /await api\.captureFrame\(video\.id, sec,/);
    assert.match(src, /【按参考视频拆分镜、照着搭】/);
    assert.match(src, /这一步只出表、不建节点，等用户回复再动手/, "step 2 waits for the user before building");
    assert.match(src, /const MAX_ROUNDS = 20;/, "enough rounds for a frame and a node per shot");
    assert.match(src, /if \(round === MAX_ROUNDS - 1\) reply\.text =/, "the 'too many steps' note follows the limit");
    assert.match(src, /照着参考视频做一条 \/ 拆分镜/);
    const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
    assert.match(bundle, /captureFrame:async\(id,sec,pos\)=>\{/);
    assert.match(bundle, /async function lwGrabVideoFrameAt\(e,sec\)\{/);
});

test("a 429 from the model service is waited out and retried, then said in Chinese (12-23: 'undergoing an upgrade' mid-build)", async () => {
    const src = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");
    assert.match(src, /const BUSY_WAITS = \[4000, 8000, 15000\];/);
    assert.match(src, /if \(r\.status === 429 && attempt < BUSY_WAITS\.length\)/);
    assert.match(src, /if \(r\.status === 429\) throw new Error\("模型这会儿太忙，请稍等一会儿再试"\);/);
    assert.match(src, /上面打勾的 \$\{done\} 步已经做好了/, "work already done is not reported as lost");
});
