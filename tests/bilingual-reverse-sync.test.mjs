import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const themeCss = await readFile(new URL("../theme.css", import.meta.url), "utf8");

function loadHelpers() {
    const start = bundle.indexOf("function lwParseBilingualPrompt(");
    const end = bundle.indexOf("function Kze(", start);
    assert.ok(start >= 0 && end > start, "bilingual helpers should exist before Kze");
    return new Function(
        `${bundle.slice(start, end)};return { lwParseBilingualPrompt, lwFormatBilingualPrompt, lwStripEnHeader, lwBuildSyncMessages };`,
    )();
}

test("bilingual reverse-prompt helpers parse, format, clean headers, and build incremental sync messages", () => {
    const {
        lwParseBilingualPrompt,
        lwFormatBilingualPrompt,
        lwStripEnHeader,
        lwBuildSyncMessages,
    } = loadHelpers();

    const sample = "【中文提示词】\n一双黑色防滑拖鞋放在浅灰水磨石地面。\n\n【English Prompt】\nA pair of black non-slip slippers on a light gray terrazzo floor.";
    const parsed = lwParseBilingualPrompt(sample);
    assert.deepEqual(parsed, {
        zh: "一双黑色防滑拖鞋放在浅灰水磨石地面。",
        en: "A pair of black non-slip slippers on a light gray terrazzo floor.",
    });
    assert.equal(lwFormatBilingualPrompt(parsed.zh, parsed.en), sample);
    assert.equal(lwParseBilingualPrompt("只有一段普通文本"), null);

    assert.equal(
        lwStripEnHeader("```text\n【English Prompt】\nWhite ceramic mug on wood table\n```"),
        "White ceramic mug on wood table",
    );

    const msgs = lwBuildSyncMessages("黑色拖鞋", "白色拖鞋", "black slippers");
    assert.equal(msgs.length, 2);
    assert.match(msgs[1].content, /【原中文提示词】\n黑色拖鞋/);
    assert.match(msgs[1].content, /【修改后的中文提示词】\n白色拖鞋/);
    assert.match(msgs[1].content, /【原英文提示词】\nblack slippers/);
});

test("Kze renders split Chinese/English editor, sync button, and keeps reverse theme contract classes", () => {
    const start = bundle.indexOf("function Kze(");
    const end = bundle.indexOf("function Xze(", start);
    assert.ok(start >= 0 && end > start);
    const kze = bundle.slice(start, end);

    assert.match(kze, /canvas-reverse-card/);
    assert.match(kze, /canvas-reverse-content/);
    assert.match(kze, /"aria-label":"同步英文"/);
    assert.match(kze, /"aria-label":"中文提示词"/);
    assert.match(kze, /"aria-label":"English Prompt"/);
    assert.match(kze, /zL\(Xr\.getState\(\)\.config,lwBuildSyncMessages/);
    assert.match(bundle, /__lwCanvasApi=\{setContent:Sv,/);
});

test("theme.css defines light/dark styles for bilingual prompt editor and sync button", () => {
    assert.match(themeCss, /\.lw-bilingual-sync\b/);
    assert.match(themeCss, /\.lw-bilingual-sync\.is-dirty\b/);
    assert.match(themeCss, /\.lw-bilingual-edit\b/);
    assert.match(themeCss, /\.dark \.lw-bilingual-sync\.is-dirty\b/);
});
