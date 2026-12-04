import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const themeCss = await readFile(new URL("../theme.css", import.meta.url), "utf8");
const assistant = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");
const accountUi = await readFile(new URL("../account-ui.js", import.meta.url), "utf8");
const server = await readFile(new URL("../local-preview-server.mjs", import.meta.url), "utf8");

function extractFunction(name) {
    const start = bundle.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, `${name} must exist in bundle`);
    for (let end = bundle.indexOf("}", start); end !== -1; end = bundle.indexOf("}", end + 1)) {
        try {
            const script = new vm.Script(`(${bundle.slice(start, end + 1)})`);
            return script.runInNewContext({}, { timeout: 1000 });
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
        }
    }
    assert.fail(`could not extract ${name}`);
}

test("320px low-zoom preview tier uses preview-sm-v1 keys while keeping 1280px defaults", () => {
    const dimensions = extractFunction("canvasPreviewDimensions");
    assert.deepEqual({ ...dimensions(4000, 2000) }, { width: 1280, height: 640 });
    assert.deepEqual({ ...dimensions(4000, 2000, 320) }, { width: 320, height: 160 });

    const persistentKey = extractFunction("canvasPreviewPersistentKey");
    assert.equal(persistentKey("image:abc"), "preview-v2:image:abc");
    assert.equal(persistentKey("image:abc", 320), "preview-sm-v1:image:abc");

    assert.match(bundle, /laowu-zoom-tier/);
    assert.match(bundle, /ck=maxEdge===320\?`sm:\$\{e\}`:e/);
});

test("bilingual reverse-prompt node offers one-click 去生图 (pure text-to-image, no reference edge)", () => {
    const kze = bundle.slice(bundle.indexOf("function Kze("), bundle.indexOf("function Xze("));
    assert.match(kze, /"aria-label":"去生图"/);
    assert.match(kze, /className:"lw-bilingual-gen"/);
    assert.match(kze, /api\.create\("image",\{x:startX\+200,y:startY\+200\},\{prompt:enText\}\)/);
    assert.doesNotMatch(kze, /api\.connect/);
    assert.match(themeCss, /\.lw-bilingual-gen\b/);
    assert.match(themeCss, /\.dark \.lw-bilingual-gen\b/);
});

test("video node toolbar exposes 尾帧续拍 and seeks to end frame before creating next video node", () => {
    assert.match(bundle, /function lwGrabVideoFrame\(e,lwAtEnd=!1\)/);
    assert.match(bundle, /function LwContinueVideoIcon\(/);
    assert.match(bundle, /lwContinueFromLastFrame=c\.useCallback\(async O=>/);
    assert.match(bundle, /id:"continueVideo",title:"\\u622A\\u53D6\\u6700\\u540E\\u4E00\\u5E27\\u5E76\\u65B0\\u5EFA\\u4E0B\\u4E00\\u6BB5\\u89C6\\u9891\\u8282\\u70B9",label:"\\u5C3E\\u5E27\\u7EED\\u62CD"/);
    assert.match(bundle, /onContinueVideo:O=>\{lwContinueFromLastFrame\(O\)\}/);
});

test("Agent UI hides raw token counts from normal users and shows long-chat cost tip", () => {
    assert.match(assistant, /\.lw-as-longtip/);
    assert.match(assistant, /data-longtip hidden/);
    assert.match(assistant, /longTipEl\.hidden = chat\.messages\.length < 16/);
    assert.match(assistant, /const usageText = isAdmin && m\.usage/);
});

test("static server guard blocks /account/*.js and metadata while keeping /account/describe.js", () => {
    const guardMatch = server.match(/if \((\/\^[^\n]+?\/)\.test\(relativePath\)/);
    assert.ok(guardMatch, "static file guard regex should exist");
    const regex = new RegExp(guardMatch[1].slice(1, -1));
    assert.equal(regex.test("account/relay.js"), true);
    assert.equal(regex.test("account/service.js"), true);
    assert.equal(regex.test("local-preview-server.mjs"), true);
    assert.equal(regex.test("package.json"), true);
    assert.equal(regex.test("HANDOFF.md"), true);
    assert.equal(regex.test("account/describe.js"), false, "canvas pricing needs /account/describe.js");
    assert.equal(regex.test("canvas-assistant.js"), false);
});

test("folder open/create auto-initializes missing project.json regardless of button mode and prevents re-entry", () => {
    const svStart = bundle.indexOf("sv=c.useCallback(");
    const svEnd = bundle.indexOf(",Ah=c.useCallback(", svStart);
    assert.ok(svStart >= 0 && svEnd > svStart, "sv folder handler must exist");
    const svSrc = bundle.slice(svStart, svEnd);

    assert.match(svSrc, /if\(lwOpeningFolderRef\.current\)return;/);
    assert.match(svSrc, /lwOpeningFolderRef\.current=!1,Ke\(!1\)/);
    assert.doesNotMatch(svSrc, /\\u7F3A\\u5C11 project\.json|缺少 project\.json/);
    assert.doesNotMatch(svSrc, /\\u5DF2\\u7ECF\\u5305\\u542B\\u5DE5\\u7A0B|已经包含工程/);
    assert.match(svSrc, /if\(gt&&lwRawProject\)/);
    assert.match(svSrc, /\\u5DE5\\u7A0B\\u6587\\u4EF6 project\.json \\u5DF2\\u635F\\u574F\\uFF0C\\u65E0\\u6CD5\\u6253\\u5F00/);
    assert.match(svSrc, /if\(!await zs\(!1\)\)throw Zo\.current=null/);
});

test("account welcome screen skips redundant DOM repaints and recovers pointerdown action across repaints", () => {
    assert.match(accountUi, /let lastEntryHtml = "";/);
    assert.match(accountUi, /let pressedEntryAct = "";/);
    assert.match(accountUi, /entry\.addEventListener\("pointerdown"/);
    assert.match(accountUi, /const stableWelcome = Boolean\(user && gate && !entryRedeemOpen && !created\);/);
    assert.match(accountUi, /if \(!stableWelcome \|\| nextHtml\.replace\(" is-entering", ""\) !== lastEntryHtml\.replace\(" is-entering", ""\)\)/);
    assert.match(accountUi, /const fallbackAct = pressedEntryAct;/);
});
