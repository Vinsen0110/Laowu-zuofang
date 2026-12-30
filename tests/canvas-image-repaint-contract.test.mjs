import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");

test("canvas images repaint as soon as a new source finishes decoding", () => {
    assert.match(bundle, /function forceCanvasImageRepaint\(e\)/);
    assert.match(bundle, /onLoad:[a-z]=>\{const [a-z]=[a-z]\.currentTarget/);
    assert.match(bundle, /typeof [a-z]\.decode==="function"\?[a-z]\.decode\(\)\.catch\(\(\)=>\{\}\)\.finally\([a-z]\)/);
    assert.match(bundle, /requestAnimationFrame\(\(\)=>\{t\.style\.transform=n\}\)/);
    // 2026-12-30：img 不再用地址当 key（缩放换档时整个重建会闪），换图前先解码，见 canvas-image-no-original-flash.test.mjs
    assert.match(bundle, /style:\{objectFit:[^}]+\}\}\):y\.jsx\("div"/);
});
