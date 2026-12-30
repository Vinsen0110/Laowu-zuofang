import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const polish = await readFile(new URL("../canvas-polish.js", import.meta.url), "utf8");
const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("the polish script is loaded and waits for <body>", () => {
    assert.match(html, /<script src="\.\/canvas-polish\.js\?v=[^"]+"><\/script>/);
    assert.match(polish, /if \(document\.body\) start\(\);\s*else document\.addEventListener\("DOMContentLoaded", start, \{ once: true \}\);/);
});

test("an empty project (no nodes at all, not just none on screen) shows a one-line double-click hint", () => {
    // 12-30：空画布提示只剩一句「双击空白处选要生成什么」，看工程里实际节点数，空 1.5 秒才出
    assert.match(polish, /双击画布空白处，选择要生成什么/);
    assert.doesNotMatch(polish, /data-prompt=/);
    assert.match(polish, /globalThis\.__lwCanvasApi\?\.nodes\?\.\(\)/);
    assert.match(polish, /Date\.now\(\) - emptySince < 1500/);
    assert.match(bundle, /globalThis\.__lwStartFromPrompt=O=>\{Lu\(Ne\.Image,"\\u56FE\\u7247\\u751F\\u6210",Ji\(\),\{content:"",status:rd,prompt:O,/);
});

test("selected and connection-target nodes use the soft glow again", () => {
    assert.doesNotMatch(bundle, /const lwRing=/);
    assert.match(bundle, /,He=oe\?Pe\?"0 0 0 1px rgb\(var\(--lw-green-500-rgb\) \/ \.60\), 0 0 46px/);
});

test("a connection lands anywhere on the target box, not only near its edge", () => {
    assert.match(bundle, /if\(!en&&!Vt\)return;if\(gt=!0,st\.id===Q\.nodeId\|\|!ag\(Q\.nodeId,st\.id,vn\.current,Q\.handleType\)\)return;const ir=Rn\?0:Ht\*Ht\+bn\*bn;/);
});

test("the bottom-left switcher names the current channel; the top-left label is gone", () => {
    assert.match(bundle, /className:"canvas-site-switch-button canvas-site-switch-named/);
    assert.match(bundle, /children:y\.jsx\("span",\{className:"canvas-site-switch-name",children:activeSiteName\}\)/);
    assert.match(polish, /\.canvas-site-current-label\{display:none!important\}/);
});

test("toolbar hover tips, the ? shortcut panel and one look for pop-up messages", () => {
    assert.match(polish, /"保存": \["保存工程", `\$\{MOD\} S`\]/);
    assert.match(polish, /event\.key === "\?"/);
    for (const row of ["把选中的图片排成网格", "把选中的节点打包成分组", "拖出一份副本"]) assert.ok(polish.includes(row), row);
    assert.match(polish, /\.ant-message \.ant-message-notice-wrapper\{/);
});

test("tips follow the theme, replace the native title, and a visible ? opens the shortcuts", () => {
    assert.match(polish, /\.dark \.lw-tip\{/);
    assert.match(polish, /button\.dataset\.lwTitle = button\.title; button\.removeAttribute\("title"\);/);
    assert.match(polish, /globalThis\.__lwToggleKeys = \(\) => \{ hideTip\(\); toggleKeys\(\); \};/);
    assert.match(bundle, /y\.jsx\(tg,\{id:"tool-keys",label:"\\u5FEB\\u6377\\u952E",[^}]*onClick:\(\)=>globalThis\.__lwToggleKeys\?\.\(\)/);
});

test("image input nodes (not generation nodes) show the hover toolbar with crop and friends", () => {
    assert.match(bundle, /pv=vc&&!Ye&&!QM\(vc\)&&Yt===vc\.id\?vc:null/);
    // Finished videos too (their bar only has Download and Save to assets).
    assert.match(bundle, /if\(\(lwNode\?\.type===Ne\.Image&&!QM\(lwNode\)\|\|lwNode\?\.type===Ne\.Video\)&&lwNode\.metadata\?\.content\)\{Zt\(K\),cv\(K\);return\}/);
    // 12-10: 涂鸦编辑 is back on the bar (it had no way in since the 10-23 trim) — input pictures only, as the user asked.
    assert.match(bundle, /ge=new Set\(\["reversePrompt","doodle","crop","split"\]\)/);
    assert.match(bundle, /ve=ne\?\[\.\.\.ye,\.\.\.Re\]\.filter\(je=>ge\.has\(je\.id\)\)/);
});

test("the settings modal has a single frame on the newer antd markup", () => {
    assert.match(html, /\.laowu-config-modal \.ant-modal-content, \.laowu-config-modal \.ant-modal-container \{\s*overflow: hidden;\s*padding: 0 !important;/);
});

test("only one tooltip: the bundle's own toolbar label is switched off", () => {
    assert.match(bundle, /function Eke\(\{label:e,y:t,theme:n\}\)\{return null;/);
});

test("toasts are a single pill, without antd's outer white box", () => {
    assert.match(polish, /\.ant-message \.ant-message-notice\{padding:0!important;background:transparent!important;box-shadow:none!important;border:0!important\}/);
});

test("node toolbar tips use the theme's text colour instead of antd's white", () => {
    assert.match(bundle, /mouseEnterDelay:\.2,rootClassName:"laowu-node-tip",color:"var\(--lw-tooltip-bg\)"/);
    assert.match(polish, /\.laowu-node-tip \.ant-tooltip-inner,\.laowu-node-tip \.ant-tooltip-container\{color:var\(--lw-tooltip-text\)!important/);
});

test("the left toolbar has no undo button (Cmd+Z still works)", () => {
    assert.doesNotMatch(bundle, /id:"tool-undo"/);
});

test("while dragging, the draft line follows the cursor; it snaps to the port only after release", () => {
    assert.match(bundle, /re\?y\.jsx\(TTe,\{node:mo\.get\(re\.nodeId\),handle:re,mouseWorld:mt,target:void 0\}\):null/);
});

test("corner resize handles step aside while a connection is being dragged", () => {
    assert.match(bundle, /i\?null:y\.jsx\(q0,\{corner:"top-left",onMouseDown:Ge\}\)/);
});

test("the handle plus is a centred drawing, not a text glyph", () => {
    assert.match(bundle, /children:y\.jsx\("svg",\{viewBox:"0 0 24 24",width:"62%",height:"62%"[^]*?d:"M12 5v14M5 12h14"/);
});

test("unselected nodes carry only a light shadow, without a coloured halo", () => {
    assert.match(bundle, /:"0 8px 24px rgb\(var\(--lw-slate-900-rgb\) \/ \.07\)",re=c\.useRef\(null\)/);
    assert.doesNotMatch(bundle, /"0 0 38px rgb\(var\(--lw-link-blue-rgb\) \/ \.18\), 0 20px 60px/);
});

test("node toolbar tips are short: 反推提示词 / 自定义裁剪 / 切图", () => {
    const u = t => [...t].map(c => "\\u" + c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")).join("");
    for (const t of ["反推提示词", "自定义裁剪", "切图"]) assert.ok(bundle.includes(`title:"${u(t)}"`), t);
});

test("the DRAW price shows the ฿ unit once, without the bolt icon", () => {
    assert.doesNotMatch(bundle, /children:\[y\.jsx\(vM,\{\}\),n\.toLocaleString\(\)\]/);
    assert.equal(bundle.split('children:[(globalThis.__lwUnit||"\\u0E3F")+n.toLocaleString()]').length - 1, 1);
    // 2026-12-18: the prominent button puts 约 before an estimate (audio is charged on its estimated length).
    assert.equal(bundle.split('children:[(lwApprox?"\\u7EA6 ":"")+(globalThis.__lwUnit||"\\u0E3F")+n.toLocaleString()]').length - 1, 1);
});

test("the generation toolbar never reserves room for a horizontal scrollbar", () => {
    assert.match(html, /\.canvas-generation-toolbar > div:first-child \{\s*scrollbar-width: none !important;\s*\}/);
});

test("node images that arrive as a link stay hidden until fully downloaded, then fade in", () => {
    assert.match(polish, /\[data-node-id\] img\.lw-img-wait\{opacity:0!important\}/);
    assert.match(polish, /const src = img\.src;/);
    assert.match(polish, /attributeFilter: \["src"\]/);
});
