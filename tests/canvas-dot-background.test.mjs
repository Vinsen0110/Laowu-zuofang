import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// 2026-12-03：用户要求画布背景加细点阵。工程的 backgroundMode 一直是 "blank"，所以背景组件改成默认画点阵。

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");

test("the canvas draws a fine dot grid even for blank-mode projects", () => {
    const start = bundle.indexOf("function Nze({viewport:e,mode:t})");
    assert.ok(start > 0);
    const body = bundle.slice(start, bundle.indexOf("function Rze(", start));
    assert.doesNotMatch(body, /t==="blank"\)return null/);
    assert.match(body, /let r=24\*e\.k;for\(;r<12;\)r\*=2;/, "24px grid that never gets denser than 12px on screen");
    assert.match(body, /l=t!=="lines"\?`radial-gradient\(circle, \$\{n\.canvas\.dot\}/);
});
