import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

// 2026-12-03：上线新版本后，已经打开的页面还在用旧文件。用户要求弹窗提醒「先保存，再刷新」。

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const source = await readFile(new URL("../update-notice.js", import.meta.url), "utf8");

function load() {
    const tags = [...html.matchAll(/<(?:script|link)\b[^>]*?\s(src|href)="([^"]+)"/g)]
        .map(([, name, value]) => ({ getAttribute: (key) => (key === name ? value : null) }));
    const context = {
        document: {
            querySelectorAll: () => tags,
            createElement: () => ({}),
            head: { appendChild() {} },
            addEventListener() {},
            visibilityState: "visible",
        },
        location: { href: "https://www.vinsen.top/" },
        setInterval() {},
        URL,
        Set,
    };
    context.globalThis = context;
    vm.runInNewContext(source, context);
    return context;
}

test("the page loads the update reminder", () => {
    assert.match(html, /<script src="\.\/update-notice\.js\?v=[^"]+"><\/script>/);
});

test("same index.html means no update; a new ?v= or bundle name means one", async () => {
    const context = load();
    const { changedAssets, assetsInHtml } = context.__lwUpdateNotice;
    const loaded = assetsInHtml(html);
    assert.ok([...loaded].some((v) => v.startsWith("./assets/index-")));
    assert.deepEqual([...changedAssets(html, loaded)], []);
    const bumped = html.replace(/(index-B2KJ37fm\.js\?v=)[^"]+/g, "$1next-01");
    assert.deepEqual([...changedAssets(bumped, loaded)], ["./assets/index-B2KJ37fm.js?v=next-01"]);
    assert.equal(changedAssets(html.replace("./theme.css?v=", "./theme.css?v=x"), loaded).length, 1);
    assert.deepEqual([...changedAssets("<html>登录过期</html>", loaded)], [], "a page that is not the app is ignored");

    let shown = false;
    context.fetch = async () => ({ ok: true, text: async () => html });
    context.document.body = { appendChild() { shown = true; } };
    assert.equal(await context.__lwUpdateNotice.check(), false);
    assert.equal(shown, false);
    context.fetch = async () => { throw new Error("offline"); };
    assert.equal(await context.__lwUpdateNotice.check(), false, "offline: stay quiet");
});

// 2026-12-03：用户说「莫名弹新版本提示」。原因：脚本在 index.html 中间运行，当时下面的 theme.css 等还没解析，
// 被当成「新文件」，每次检查都弹。现在等页面解析完再记录已加载的文件。
test("stylesheets below the script are not mistaken for a new version", async () => {
    const all = [...html.matchAll(/<(?:script|link)\b[^>]*?\s(src|href)="([^"]+)"/g)]
        .map(([match, name, value]) => ({ index: html.indexOf(match), tag: { getAttribute: (key) => (key === name ? value : null) } }));
    const scriptAt = html.indexOf("update-notice.js");
    let parsed = all.filter((t) => t.index < scriptAt).map((t) => t.tag);
    const listeners = {};
    const context = {
        document: {
            readyState: "loading",
            querySelectorAll: () => parsed,
            createElement: () => ({}),
            head: { appendChild() {} },
            addEventListener(type, fn) { listeners[type] = fn; },
            visibilityState: "visible",
        },
        location: { href: "https://www.vinsen.top/" },
        setInterval() {},
        URL,
        Set,
    };
    context.globalThis = context;
    vm.runInNewContext(source, context);
    assert.ok(all.some((t) => t.index > scriptAt && /theme\.css\?v=/.test(t.tag.getAttribute("href") || "")), "theme.css really is below the script");
    parsed = all.map((t) => t.tag);
    context.document.readyState = "interactive";
    listeners.DOMContentLoaded();
    let shown = false;
    context.fetch = async () => ({ ok: true, text: async () => html });
    context.document.body = { appendChild() { shown = true; } };
    assert.equal(await context.__lwUpdateNotice.check(), false);
    assert.equal(shown, false);
});

// 2026-12-10：用户要求「以后这种更新可以跟着更新的弹窗吗」——弹窗里列出这次更新了什么。
// 内容写在 index.html 的 <script type="application/json" id="lw-update-notes">，for 必须是这次的打包文件版本。
test("index.html carries this release's notes, tied to the bundle it loads", () => {
    const { notesInHtml } = load().__lwUpdateNotice;
    const bundle = html.match(/\.\/assets\/(index-[^"]+\.js\?v=[^"]+)"/)[1];
    const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    assert.equal(block.for, bundle, "update the notes (and their for) whenever the bundle version changes");
    assert.ok(block.items.length >= 1 && block.items.length <= 6);
    for (const item of block.items) assert.ok(typeof item === "string" && item.length <= 80);
    assert.deepEqual([...notesInHtml(html)], block.items);
    // notes written for another bundle version are left out, so old notes never show for a newer release
    const bumped = html.replace(/(\.\/assets\/index-[^"?]+\.js\?v=)[^"]+/g, "$1next-01");
    assert.deepEqual([...notesInHtml(bumped)], []);
    assert.deepEqual([...notesInHtml("<html></html>")], []);
    assert.deepEqual([...notesInHtml(html.replace(/(id="lw-update-notes">)[\s\S]*?(<\/script>)/, "$1{oops$2"))], [], "broken JSON: no list");
});

test("the dialog lists the notes (escaped), and has no list when there are none", async () => {
    const context = load();
    const { dialogHtml } = context.__lwUpdateNotice;
    const withNotes = dialogHtml({ notes: ["分层结果按格子排", "<b>x</b>"] });
    assert.match(withNotes, /<div class="lw-update-notes"><p class="lw-update-notes-title">这次更新<\/p><ul><li>分层结果按格子排<\/li><li>&lt;b&gt;x&lt;\/b&gt;<\/li><\/ul><\/div>/);
    assert.doesNotMatch(dialogHtml({}), /lw-update-notes/);

    // a real check: the new index.html's notes reach the dialog
    let appended = null;
    const element = () => ({ addEventListener() {}, firstElementChild: { focus() {} }, querySelector: () => null });
    context.document.createElement = element;
    context.document.body = { appendChild(el) { appended = el; } };
    const next = html
        .replace(/(\.\/assets\/index-[^"?]+\.js\?v=)[^"]+/g, "$1next-01")
        .replace(/(id="lw-update-notes">)[\s\S]*?(<\/script>)/, `$1${JSON.stringify({ for: html.match(/\.\/assets\/(index-[^"?]+\.js)\?v=/)[1] + "?v=next-01", items: ["新功能一", "修好了二"] })}$2`);
    context.fetch = async () => ({ ok: true, text: async () => next });
    assert.equal(await context.__lwUpdateNotice.check(), true);
    assert.match(appended.innerHTML, /<li>新功能一<\/li><li>修好了二<\/li>/);
});

// 2026-12-11：用户定了版本号，从 v1.1 开始，每次上线加 0.1。只写在 lw-update-notes 的 version 里，
// 更新弹窗「这次更新」右边显示新版本号，设置弹窗左下角显示当前版本。
const notesOf = (page) => JSON.parse(page.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
const versionParts = (version) => version.slice(1).split(".").map(Number);

test("the release carries a version (v1.1 onward), shown in the update dialog", async () => {
    const context = load();
    const { versionInHtml, dialogHtml } = context.__lwUpdateNotice;
    const block = notesOf(html);
    assert.match(block.version, /^v\d+\.\d+$/, "version looks like v1.1");
    const [major, minor] = versionParts(block.version);
    assert.ok(major > 1 || (major === 1 && minor >= 1), "numbering starts at v1.1");
    assert.equal(versionInHtml(html), block.version);
    // tied to the bundle like the notes: an html whose notes are for another bundle shows no version
    assert.equal(versionInHtml(html.replace(/(\.\/assets\/index-[^"?]+\.js\?v=)[^"]+/g, "$1next-01")), "");
    assert.equal(versionInHtml("<html></html>"), "");
    assert.equal(versionInHtml(html.replace(/"version": "[^"]*"/, '"version": "<b>"')), "", "only v-numbers are shown");

    assert.match(dialogHtml({ notes: ["新功能"], version: "v1.2" }), /<p class="lw-update-notes-title">这次更新<span class="lw-update-ver">v1\.2<\/span><\/p>/);
    assert.match(dialogHtml({ notes: ["新功能"] }), /<p class="lw-update-notes-title">这次更新<\/p>/);

    // a real check: the new index.html's version reaches the dialog
    let appended = null;
    context.document.createElement = () => ({ addEventListener() {}, firstElementChild: { focus() {} }, querySelector: () => null });
    context.document.body = { appendChild(el) { appended = el; } };
    const next = html
        .replace(/(\.\/assets\/index-[^"?]+\.js\?v=)[^"]+/g, "$1next-01")
        .replace(/(id="lw-update-notes">)[\s\S]*?(<\/script>)/, `$1${JSON.stringify({ for: html.match(/\.\/assets\/(index-[^"?]+\.js)\?v=/)[1] + "?v=next-01", version: "v9.9", items: ["新功能一"] })}$2`);
    context.fetch = async () => ({ ok: true, text: async () => next });
    assert.equal(await context.__lwUpdateNotice.check(), true);
    assert.match(appended.innerHTML, /这次更新<span class="lw-update-ver">v9\.9<\/span>/);
});

test("the settings dialog shows the page's own version at the bottom of its left column", async () => {
    const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
    assert.match(bundle, /function lwAppVersion\(\)\{const e=globalThis\.__lwUpdateNotice\?\.version;return typeof e=="string"\?e:""\}/);
    assert.match(bundle, /label:"\\u5E94\\u7528\\u66F4\\u65B0",onClick:\(\)=>n\("updates"\)\}\):null\s*\]\}\),\s*lwAppVersion\(\)\?y\.jsx\("div",\{className:"lw-cfg-version",children:"版本 "\+lwAppVersion\(\)\+\(globalThis\.__lwDesktopVersion\?" · 客户端 "\+globalThis\.__lwDesktopVersion:""\)\}\):null/);
    // 12-30 用户：客户端里设置的版本要和客户端版本对得上，同时显示「· 客户端 x.x.x」
    const dl = await readFile(new URL("../desktop-download.js", import.meta.url), "utf8");
    assert.match(dl, /globalThis\.__lwDesktopVersion = String\(v \|\| ""\);/);
    assert.match(html, /\.laowu-config-sidebar \{\s*display: flex;\s*flex-direction: column;/);
    const theme = await readFile(new URL("../theme.css", import.meta.url), "utf8");
    assert.match(theme, /\.lw-cfg-version\{margin-top:auto;/);
    // update-notice.js reads this page's own version from the notes block (it sits just above the script)
    const context = load();
    assert.equal(context.__lwUpdateNotice.version, "", "no notes block in the test page: no version");
    context.document.getElementById = (id) => (id === "lw-update-notes" ? { textContent: JSON.stringify(notesOf(html)) } : null);
    vm.runInNewContext(source, context);
    assert.equal(context.__lwUpdateNotice.version, notesOf(html).version);
});

// 每次上线打包版本都会变；打包版本变了而版本号没跟着加，就是忘了改版本号。
// 和 GitHub 上的 main 比（拿不到就跳过）：for 变了，version 必须比 main 上的大。
test("a new release (new bundle version) also raises the version number", async (t) => {
    const { execFileSync } = await import("node:child_process");
    let mainHtml;
    try {
        mainHtml = execFileSync("git", ["show", "origin/main:index.html"], { cwd: new URL("..", import.meta.url), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch (_) {
        t.skip("no origin/main to compare with");
        return;
    }
    const before = notesOf(mainHtml);
    const now = notesOf(html);
    if (!before.version || before.for === now.for) return;
    const [a1, b1] = versionParts(before.version);
    const [a2, b2] = versionParts(now.version);
    assert.ok(a2 > a1 || (a2 === a1 && b2 > b1), `bundle changed (${before.for} -> ${now.for}) but version did not go up from ${before.version} (now ${now.version})`);
});

// 2026-12-17：用户说更新公告「文字明显一点，可以用不同色」。以 新增：/升级：/优化：/修复：/调整： 开头的一条
// 前面变成彩色小标签，「」里的名字变成蓝色粗体（去掉括号）；旧页面照原文显示，读起来也通顺。
test("update notes: coloured lead tags and blue names in 「」", async () => {
    const context = load();
    const { dialogHtml } = context.__lwUpdateNotice;
    const html = dialogHtml({ notes: ["新增：生图模型「Muse Image 2.0」（渠道 2）", "升级：「Muse Video」升到 2.0", "修复：<b>「x」</b>", "普通一条"] });
    assert.match(html, /<li class="has-tag"><span class="lw-update-tag is-new">新增<\/span><span>生图模型<strong class="lw-update-key">Muse Image 2\.0<\/strong>（渠道 2）<\/span><\/li>/);
    assert.match(html, /<span class="lw-update-tag is-up">升级<\/span><span><strong class="lw-update-key">Muse Video<\/strong>升到 2\.0<\/span>/);
    assert.match(html, /<span class="lw-update-tag is-fix">修复<\/span><span>&lt;b&gt;<strong class="lw-update-key">x<\/strong>&lt;\/b&gt;<\/span>/, "still escaped");
    assert.match(html, /<li>普通一条<\/li>/);
    assert.match(source, /\.lw-update-tag\.is-new\{/);
    assert.match(source, /max-width:420px/);
});
