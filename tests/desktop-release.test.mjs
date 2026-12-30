import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

async function startServer(desktopDir) {
    const port = 20000 + Math.floor(Math.random() * 20000);
    const child = spawn(process.execPath, ["local-preview-server.mjs"], {
        cwd: root,
        env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", LW_DESKTOP_DIR: desktopDir },
        stdio: ["ignore", "pipe", "pipe"],
    });
    await new Promise((resolve, reject) => {
        child.stdout.on("data", (chunk) => String(chunk).includes(`:${port}`) && resolve());
        child.on("exit", (code) => reject(new Error(`server exited ${code}`)));
        setTimeout(() => reject(new Error("server start timeout")), 10000);
    });
    return { base: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

test("/desktop/ 只给桌面版安装包和更新文件，支持断点续传", async () => {
    const dir = await mkdtemp(join(tmpdir(), "lw-desktop-"));
    await writeFile(join(dir, "latest-mac.yml"), "version: 1.0.1\n");
    await writeFile(join(dir, "LaowuZuofang-1.0.1-mac-arm64.dmg"), "0123456789");
    await writeFile(join(dir, "secret.txt"), "no");
    await writeFile(join(dir, "app-update.json"), '{"version":"1.0.2"}');
    await writeFile(join(dir, "other.json"), "{}");
    await writeFile(join(dir, "LaowuZuofang-1.0.2-mac-arm64.asar"), "asar");
    const server = await startServer(dir);
    try {
        const yml = await fetch(`${server.base}/desktop/latest-mac.yml`);
        assert.equal(yml.status, 200);
        assert.equal(yml.headers.get("cache-control"), "no-store");
        assert.equal(await yml.text(), "version: 1.0.1\n");

        const part = await fetch(`${server.base}/desktop/LaowuZuofang-1.0.1-mac-arm64.dmg`, { headers: { Range: "bytes=2-5" } });
        assert.equal(part.status, 206);
        assert.equal(part.headers.get("content-range"), "bytes 2-5/10");
        assert.equal(await part.text(), "2345");

        const full = await fetch(`${server.base}/desktop/LaowuZuofang-1.0.1-mac-arm64.dmg`);
        assert.equal(full.status, 200);
        assert.match(full.headers.get("content-disposition"), /attachment/);
        await full.arrayBuffer();

        // 小更新文件：app-update.json 不缓存，asar 能下
        const manifest = await fetch(`${server.base}/desktop/app-update.json`);
        assert.equal(manifest.status, 200);
        assert.equal(manifest.headers.get("cache-control"), "no-store");
        assert.deepEqual(await manifest.json(), { version: "1.0.2" });
        const patch = await fetch(`${server.base}/desktop/LaowuZuofang-1.0.2-mac-arm64.asar`);
        assert.equal(patch.status, 200);
        assert.equal(await patch.text(), "asar");

        // 别的类型、桌面版源码、目录穿越都不给
        for (const path of ["/desktop/other.json", "/desktop/secret.txt", "/desktop/main.js", "/desktop/package.json", "/desktop/%2e%2e%2Fpackage.json", "/desktop/missing.dmg"]) {
            const res = await fetch(`${server.base}${path}`);
            assert.equal(res.status, 404, path);
            await res.arrayBuffer();
        }
    } finally {
        server.stop();
    }
});

test("桌面版：只打开自己网站、更新地址指向 /desktop/", async () => {
    const main = await readFile(new URL("../desktop/main.js", import.meta.url), "utf8");
    const pkg = JSON.parse(await readFile(new URL("../desktop/package.json", import.meta.url), "utf8"));
    assert.match(main, /https:\/\/www\.vinsen\.top\//);
    assert.match(main, /\/desktop\//);
    assert.equal(pkg.build.publish[0].url, "https://www.vinsen.top/desktop/");
    assert.equal(pkg.build.appId, "top.vinsen.laowu");
    // 两边都先问再下载，下载时弹进度窗口；Mac 用自己的替换（没签名不能用 electron-updater 的）
    assert.match(main, /autoDownload = false/);
    assert.match(main, /openProgressWindow\(info\.version\)/);
    assert.match(main, /macUpdater\.installOnQuit/);
    assert.match(main, /updater\.quitAndInstall\(\)/);
    // 网页的 beforeunload 在 Electron 里会让窗口关不掉，要自己弹框问
    assert.match(main, /will-prevent-unload/);
    // 右键菜单 Electron 不自带：图片能复制 / 另存，文字能复制，输入框能剪切粘贴（12-30 大图里右键不能复制）
    assert.match(main, /wc\.on\("context-menu"/);
    assert.match(main, /label: "复制图片", click: \(\) => wc\.copyImageAt\(params\.x, params\.y\)/);
    assert.match(main, /label: "图片另存为…"/);
    assert.match(main, /label: "粘贴", role: "paste"/);
    // 下载更新的进度窗口不能挡住软件退出（12-30：下载中 ⌘Q 退不掉）
    assert.match(main, /app\.on\("before-quit", \(\) => \{\s*appQuitting = true;/);
    assert.match(main, /if \(done \|\| appQuitting\) return;/);
    // 开着不关也能收到更新：30 分钟查一次 + 切回软件时查；出错写 update.log 并报给服务器
    assert.match(main, /setInterval\(autoCheck, 30 \* 60 \* 1000\)/);
    assert.match(main, /app\.on\("browser-window-focus", autoCheck\)/);
    assert.match(main, /kind: "desktop-update"/);
    assert.match(main, /autoUpdater\.logger = \{/);
    // Windows 不要窗口顶上的菜单栏（用户 12-30）
    assert.match(main, /if \(!isMac\) mainWindow\.setMenuBarVisibility\(false\);/);
    assert.doesNotMatch(main, /autoHideMenuBar:\s*true/, "autoHide 按 Alt 会冒出来");
});

test("小更新：框架没变只下 app.asar（12-30 整包 120 MB 要下 10 分钟）", async () => {
    const main = await readFile(new URL("../desktop/main.js", import.meta.url), "utf8");
    const fast = await readFile(new URL("../desktop/fast-updater.js", import.meta.url), "utf8");
    const pkg = JSON.parse(await readFile(new URL("../desktop/package.json", import.meta.url), "utf8"));
    // 先试小更新，不行再走整包
    assert.match(main, /if \(await tryFastUpdate\(\)\) return;\s*const result = await getUpdater\(\)\.checkForUpdates\(\);/);
    // Electron 版本必须一致；用 original-fs（Electron 的 fs 会把 .asar 当文件夹）；校验 sha512
    assert.match(fast, /manifest\.electron !== process\.versions\.electron\) return null/);
    assert.match(fast, /require\("original-fs"\)/);
    assert.match(fast, /hash\.digest\("base64"\) !== entry\.sha512/);
    // Mac 换完重新做临时签名；Windows 退出后重试替换
    assert.match(fast, /codesign --force --deep --sign -/);
    assert.match(fast, /Move-Item -LiteralPath \$new -Destination \$dst -Force/);
    assert.ok(pkg.build.files.includes("fast-updater.js"));
    assert.match(pkg.scripts["dist:mac"], /make-app-update\.js/);
    assert.match(pkg.scripts["dist:win"], /make-app-update\.js/);
});
