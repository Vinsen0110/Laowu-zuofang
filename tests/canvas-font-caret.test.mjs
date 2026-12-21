import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), "utf8");
const [html, bundle, fonts, caret, theme] = await Promise.all([
    read("index.html"),
    read("assets/index-B2KJ37fm.js"),
    read("assets/fonts/fonts.css"),
    read("canvas-smooth-caret.js"),
    read("theme.css"),
]);

const STACK = '"Google Sans Flex Variable", -apple-system, BlinkMacSystemFont, "PingFang SC", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Noto Sans SC Variable", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif, "Segoe UI Symbol"';

test("default font: Google Sans Flex for English, PingFang on Mac, Noto Sans SC on Windows", () => {
    assert.ok(fonts.includes(`:root{--lw-font-ui:${STACK};--font-sans:var(--lw-font-ui)}`));
    assert.match(fonts, /html,body\{font-family:var\(--lw-font-ui\)\}/);
    assert.equal(bundle.split(STACK).length - 1, 2, "antd token and body font use the same stack");
    assert.doesNotMatch(fonts + bundle, /Inter Variable/);
    assert.match(html, /<link rel="stylesheet" href="\.\/assets\/fonts\/fonts\.css\?v=[\w-]+">/);
});

test("every @font-face points at a file that ships", async () => {
    const urls = [...fonts.matchAll(/url\(\.\/([^)]+\.woff2)\)/g)].map((m) => m[1]);
    assert.ok(urls.length >= 100);
    const have = new Set();
    for (const dir of ["google-sans-flex", "noto-sans-sc"]) {
        for (const f of await readdir(new URL(`../assets/fonts/${dir}/`, import.meta.url))) have.add(`${dir}/${f}`);
        assert.ok(have.has(`${dir}/LICENSE.txt`), `${dir} keeps its OFL licence`);
    }
    for (const u of urls) assert.ok(have.has(u), `${u} is missing`);
    assert.match(fonts, /font-family:'Google Sans Flex Variable'[^}]*google-sans-flex-latin-opsz-normal\.woff2/);
});

test("the static server sends woff2 as a font", async () => {
    assert.match(await read("local-preview-server.mjs"), /"\.woff2": "font\/woff2"/);
});

test("smooth caret: glowing line that slides and blinks softly, never switched off mid-blink", () => {
    assert.match(html, /<script src="\.\/canvas-smooth-caret\.js\?v=[\w-]+" defer><\/script>/);
    assert.match(caret, /\.lw-caret\{--lw-caret-c:var\(--lw-brand-blue-500,#2d6bf5\);[^}]*background:var\(--lw-caret-c\);box-shadow:0 0 3px color-mix\(in srgb,var\(--lw-caret-c\) 65%,transparent\),0 0 9px/);
    assert.match(caret, /\.lw-caret\.is-on\{opacity:1;animation:lw-caret-blink 1\.1s ease-in-out infinite\}/);
    assert.match(caret, /\.lw-caret\.is-on\.is-alt\{animation-name:lw-caret-blink-b\}/);
    assert.doesNotMatch(caret, /is-moving|animation:none/, "turning the blink off can leave the caret stuck dark");
    assert.match(caret, /translate3d\(\$\{pos\.x - 0\.5\}px/, "drawn from the gap, not over the letter before it");
    assert.match(caret, /"lw-smooth-caret"/);
    assert.match(caret, /prefers-reduced-motion/);
    assert.match(bundle, /globalThis\.lwSmoothCaret\?y\.jsx\(LwSwitchRow,\{title:"顺滑打字光标"/);
    // A dialog over the focused field hides the caret (it would float on top of it otherwise).
    assert.match(caret, /\.lw-caret\.is-covered\{visibility:hidden\}/);
    assert.match(caret, /const covered = !!hit && hit !== host && !host\.contains\(hit\) && !hit\.contains\(host\);/);
});

test("the caret takes the field's own (panel) colour, read before the native caret is hidden", () => {
    assert.match(caret, /const color = themeColor\(el\);[^]*?el\.classList\.add\("lw-caret-host"\)/);
    assert.match(caret, /caret\.style\.setProperty\("--lw-caret-c", color\)/);
    // theme.css panel rules are !important with 3 selectors' weight, so the hiding rule must outweigh them.
    assert.match(caret, /:root \.lw-caret-host\.lw-caret-host\.lw-caret-host\{caret-color:transparent!important\}/);
    assert.match(caret, /:root \.lw-caret-host\.lw-caret-host\.lw-caret-host\.is-composing\{caret-color:var\(--lw-caret-c,#2d6bf5\)!important\}/);
    // Input method composing keeps the same glowing caret; only with no single caret position does the native one show.
    assert.doesNotMatch(caret, /if \(!host \|\| composing/, "composing no longer hides the glowing caret");
    assert.match(caret, /if \(host\.selectionStart !== host\.selectionEnd\) \{\s*nativeCaret\(composing\);/);
    assert.match(caret, /if \(!pos\) \{\s*nativeCaret\(composing\);/);
});

test("the mouse follow ring and trail are gone (user found them odd)", async () => {
    assert.doesNotMatch(html + bundle + caret, /lw-follow|lw-trail|lwMouseFollow|lwSmoothCursor|鼠标跟随|canvas-mouse-follow|canvas-smooth-cursor/);
    await assert.rejects(readFile(new URL("../canvas-mouse-follow.js", import.meta.url)));
    await assert.rejects(readFile(new URL("../canvas-smooth-cursor.js", import.meta.url)));
});

test("prompt carets take the panel colour: picture pink, video blue, text green, audio amber", () => {
    assert.match(bundle, /className:no\("canvas-generation-panel rounded-2xl border p-3 shadow-2xl backdrop-blur",martVideo&&"is-video",martAudio&&"is-audio",v==="text"&&"lw-kind-text",v==="video"&&"lw-kind-video",v==="audio"&&"lw-kind-audio"\)/);
    assert.match(theme, /\.canvas-generation-panel\.lw-kind-audio textarea \{ caret-color: var\(--lw-amber-600\) !important; \}/);
    assert.match(bundle, /caretColor:"var\(--lw-prompt-caret\)"/);
    assert.match(theme, /\.canvas-generation-panel\.lw-kind-text textarea \{ caret-color: var\(--lw-node-text\) !important; \}/);
    assert.match(theme, /\.canvas-generation-panel\.lw-kind-text \[contenteditable\],/);
    assert.match(theme, /\.canvas-generation-panel\.lw-kind-video textarea \{ caret-color: var\(--lw-video-accent\) !important; \}/);
});

test("smooth caret matches textarea clientWidth and measures full text via Range without trailing-dot mirror shift", () => {
    assert.match(caret, /const innerW = Math\.max\(1, \(el\.clientWidth \|\| cssInner \|\| 1\)/);
    assert.match(caret, /s\.overflow = isInput \? "visible" : "hidden";/);
    assert.match(caret, /const range = document\.createRange\(\);/);
    assert.match(caret, /range\.getClientRects\(\)/);
    assert.match(caret, /\$\{host\.clientWidth\}\|\$\{host\.clientHeight\}/);
    assert.match(caret, /document\.fonts\?\.ready\?\.then\(onFonts/);
    assert.doesNotMatch(caret, /mark\.textContent = next && next !== "\\n" \? next : "\."/);
});

test("no custom mouse cursors: the user's own system pointer is used (user decided)", async () => {
    assert.doesNotMatch(html + bundle, /canvas-cursors|lwCustomCursor|老屋鼠标指针|data-lw-cur/);
    await assert.rejects(readFile(new URL("../canvas-cursors.js", import.meta.url)));
});
