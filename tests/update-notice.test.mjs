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
