// 2026-12-18: a project no longer makes six empty media folders when it is created or opened; each one appears when a
// file is first saved into it, and opening a project removes the ones of them that are still empty.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const decoded = bundle.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

test("opening a project does not create the media folders up front", () => {
    assert.doesNotMatch(decoded, /getDirectoryHandle\("生成图",\{create:!0\}\)/);
    assert.doesNotMatch(decoded, /for\(const lwDir of\["生成视频","上传视频","生成音频","上传音频"\]\)/);
    assert.match(decoded, /await lwTidyProjectDirs\(Q\);const le=await lwProjectDir\(Q,"生成图"\),Ee=await lwProjectDir\(Q,"上传图"\);/);
});

test("saving a picture makes its folder and remembers it", () => {
    assert.match(decoded, /getDirectoryHandle\(K==="generated"\?"生成图":"上传图",\{create:!0\}\);K==="generated"\?le\.generatedAssets=Ee:le\.uploadedAssets=Ee;/);
});

test("only empty media folders of our own are tidied away", async () => {
    const start = decoded.indexOf("const LW_PROJECT_MEDIA_DIRS="), end = decoded.indexOf("async function lwSaveVideoNode(");
    const code = decoded.slice(start, end);
    const { lwTidyProjectDirs } = await import("data:text/javascript," + encodeURIComponent(code + "\nexport { lwTidyProjectDirs };"));
    const dir = (entries) => ({ async *keys() { yield* entries; } });
    const tree = { "生成图": dir(["图片1.png"]), "上传图": dir([]), "上传视频": dir([".DS_Store"]), "附件": dir([]), "我自己的": dir([]), "生成音频": dir(["a.wav", ".DS_Store"]) };
    const removed = [];
    await lwTidyProjectDirs({
        async getDirectoryHandle(name) { if (!tree[name]) throw new DOMException("missing", "NotFoundError"); return tree[name]; },
        async removeEntry(name) { removed.push(name); },
    });
    assert.deepEqual(removed.sort(), ["上传图", "上传视频", "附件"].sort());
});

test("opening a project clears old undo history and triggers browser image/media cache cleanup", () => {
    assert.match(bundle, /vn\.current=nt,Jr\.current=tt\.connections\|\|\[\],oo\.current=new Set,m\.current=\{past:\[\],future:\[\]\},h\.current=\{nodes:nt,connections:tt\.connections\|\|\[\],backgroundMode:"blank",showImageInfo:tt\.showImageInfo\|\|!1\},ye\(new Set\),ve\(null\),ln\(null\),mc\(\{canUndo:!1,canRedo:!1\}\),I\(a,\{nodes:nt,/);
    assert.match(bundle, /lt\(!0\),F\(\),e\.success\(Mt\?/);
    assert.match(bundle, /\},\[e,a,Ep,zs,Z\.height,Z\.width,I,Me,F\]\),Ah=c\.useCallback/);
});
