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
