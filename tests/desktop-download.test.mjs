import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("登录页、快速登录、欢迎页都有「下载电脑客户端」按钮，首页在 account-ui 之前加载脚本", async () => {
    const ui = await read("account-ui.js");
    assert.equal((ui.match(/data-lw-dl>/g) || []).length, 3);
    // 画布右上角（Agent 前面）也有一个，分隔线一起带 data-lw-dl，客户端里一起藏
    const layout = await read("canvas-layout.js");
    assert.match(layout, /<button type="button" data-lw-dl title="下载电脑客户端">\$\{svg\("download"\)\}客户端<\/button>\s*<span class="lw-l2-sep" data-lw-dl><\/span>\s*<button type="button" data-l2="mcp" data-lw-mcp[^>]*>\$\{svg\("plug"\)\}连接 AI<\/button>\s*<span class="lw-l2-sep" data-lw-mcp><\/span>\s*<button type="button" data-l2="agent"/);
    const html = await read("index.html");
    const dl = html.indexOf("desktop-download.js?v=");
    assert.ok(dl > 0 && dl < html.indexOf("account-ui.js?v="));
});

// 跑一遍脚本，看它往页面里加了什么样式
function run(env) {
    const styles = [];
    const context = {
        navigator: { userAgent: env.ua },
        window: env.desktop ? { lwDesktop: {} } : {},
        document: {
            createElement: () => ({}),
            head: { appendChild: (el) => styles.push(el.textContent) },
            addEventListener() {},
            documentElement: { classList: { toggle() {} } },
        },
        fetch: () => Promise.reject(new Error("no")),
    };
    vm.runInNewContext(env.src, context);
    return styles.join("\n");
}

test("桌面版和手机上把按钮藏起来；浏览器里有按钮样式", async () => {
    const src = await read("desktop-download.js");
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36";
    // 12-30 第一版在桌面版里直接 return，连隐藏样式也没加，按钮变成没样式的大图标
    assert.match(run({ src, ua: mac, desktop: true }), /\[data-lw-dl\]\{display:none!important\}/);
    assert.match(run({ src, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile", desktop: false }), /display:none!important/);
    const browser = run({ src, ua: mac, desktop: false });
    assert.match(browser, /\.lw-gate-dl\{/);
    assert.doesNotMatch(browser, /\[data-lw-dl\]\{display:none/);
});

test("安装包地址从 /desktop/latest*.yml 读，不写死版本号", async () => {
    const src = await read("desktop-download.js");
    assert.match(src, /readFeed\("latest-mac\.yml"\)/);
    assert.match(src, /readFeed\("latest\.yml"\)/);
    assert.doesNotMatch(src, /LaowuZuofang-\d/);
});

// 12-30：1.0.2–1.0.4 打包漏了 electron-updater 的依赖，自己收不到更新，网页里提示它们手动装一次
test("坏掉的客户端版本（1.0.2–1.0.4）在网页里提示手动更新，新版本不提示", async () => {
    const src = await read("desktop-download.js");
    assert.match(src, /var BROKEN_DESKTOP = \["1\.0\.2", "1\.0\.3", "1\.0\.4"\];/);
    assert.match(src, /客户端需要手动更新一次/);
    assert.match(src, /bar\.querySelector\("\.go"\)\.addEventListener\("click", open\)/);
});

// 12-30 用户：不要 Intel 芯片的 Mac 版
test("Mac 只打苹果芯片；Intel Mac 点下载时说明用网页版，不推荐装不上的包", async () => {
    const pkg = JSON.parse(await read("desktop/package.json"));
    for (const t of pkg.build.mac.target) assert.deepEqual(t.arch, ["arm64"]);
    const src = await read("desktop-download.js");
    assert.match(src, /var noIntel = kind === "mac-x64" && !options\.some/);
    assert.match(src, /Intel 芯片的 Mac 请继续用网页版/);
});

// 12-30：客户端里下载没有进度，用户下到一半就打开（「已损坏」）。客户端里改用另一个域名，交给系统浏览器下载
test("客户端里的下载链接交给系统浏览器（另一个域名 + 新窗口），浏览器里照旧直接下载", async () => {
    const src = await read("desktop-download.js");
    assert.match(src, /var DESKTOP_DL_ORIGIN = "https:\/\/test\.vinsen\.top";/);
    assert.match(src, /var href = inDesktop \? DESKTOP_DL_ORIGIN \+ "\/desktop\/"/);
    assert.match(src, /inDesktop \? ' target="_blank" rel="noopener"' : " download"/);
    assert.match(src, /等浏览器显示下载完成/);
    // 客户端把「不是自己网站」的链接交给系统浏览器——这是上面能成立的前提
    const main = await read("desktop/main.js");
    assert.match(main, /if \(isOwnSite\(url\)\) return \{ action: "allow" \};\s*if \(\/\^https\?:\/i\.test\(url\)\) shell\.openExternal\(url\);/);
});
