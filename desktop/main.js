// 老屋作坊桌面版：一个壳，窗口里直接打开线上网站。
// 网页上线就生效；只有壳本身改了才需要走下面的软件更新。
const { app, BrowserWindow, Menu, shell, dialog, session, ipcMain, screen, clipboard, net } = require("electron");
const path = require("path");
const fs = require("fs");

// 测试包可以在打包时用 -c.extraMetadata.lwSite=… 换成本地网站
const SITE = process.env.LW_SITE || require("./package.json").lwSite || "https://www.vinsen.top/";
const SITE_ORIGIN = new URL(SITE).origin;
// 测试包可以在打包时用 -c.extraMetadata.lwUpdateUrl=… 换成本地的更新地址
const UPDATE_URL = process.env.LW_UPDATE_URL || require("./package.json").lwUpdateUrl || `${SITE_ORIGIN}/desktop/`;
const isMac = process.platform === "darwin";

let mainWindow = null;

if (!app.requestSingleInstanceLock()) {
    app.quit();
}
app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
});

// ---------- 记住窗口大小和位置 ----------
const stateFile = () => path.join(app.getPath("userData"), "window-state.json");
function loadWindowState() {
    let state;
    try {
        state = JSON.parse(fs.readFileSync(stateFile(), "utf8"));
    } catch {
        state = {};
    }
    const area = screen.getPrimaryDisplay().workArea;
    const width = Math.min(Number(state.width) || 1440, area.width);
    const height = Math.min(Number(state.height) || 900, area.height);
    // 记住的位置要至少有一块（标题栏附近 200×100）落在某块屏幕里，不然（外接屏拔了等）放回主屏正中
    const visible = Number.isFinite(state.x) && Number.isFinite(state.y) && screen.getAllDisplays().some(({ workArea: w }) =>
        state.x + 200 > w.x && state.x + 200 < w.x + w.width && state.y + 50 > w.y && state.y + 50 < w.y + w.height);
    if (!visible) return { width, height, maximized: Boolean(state.maximized) };
    return { x: state.x, y: state.y, width, height, maximized: Boolean(state.maximized) };
}
function saveWindowState(win) {
    try {
        const bounds = win.getNormalBounds();
        fs.writeFileSync(stateFile(), JSON.stringify({ ...bounds, maximized: win.isMaximized() }));
    } catch {}
}

function isOwnSite(url) {
    try {
        return new URL(url).origin === SITE_ORIGIN;
    } catch {
        return false;
    }
}

// ---------- 权限：自己网站的麦克风、剪贴板、文件夹直接放行 ----------
function setupPermissions() {
    const allowed = new Set(["media", "clipboard-read", "clipboard-sanitized-write", "fileSystem", "notifications", "fullscreen"]);
    session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
        callback(allowed.has(permission) && isOwnSite(details.requestingUrl || wc.getURL()));
    });
    session.defaultSession.setPermissionCheckHandler((wc, permission, origin) => {
        return allowed.has(permission) && isOwnSite(origin || (wc && wc.getURL()) || "");
    });
}

function offlinePage(message) {
    const html = `<!doctype html><meta charset="utf-8"><title>老屋作坊</title>
<style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;flex-direction:column;
font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;background:#1a1a1a;color:#ddd}
button{margin-top:20px;padding:10px 28px;border:0;border-radius:8px;background:#e0a040;color:#222;font-size:15px;cursor:pointer}
p{color:#999;font-size:13px}</style>
<h2>连不上老屋作坊</h2><p>${message}</p><button onclick="location.href='${SITE}'">重新连接</button>`;
    return "data:text/html;charset=utf-8," + encodeURIComponent(html);
}

function createWindow() {
    const state = loadWindowState();
    mainWindow = new BrowserWindow({
        width: state.width,
        height: state.height,
        x: state.x,
        y: state.y,
        minWidth: 1000,
        minHeight: 640,
        title: "老屋作坊",
        backgroundColor: "#1a1a1a",
        show: false,
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            spellcheck: false,
        },
    });
    if (state.maximized) mainWindow.maximize();
    // Windows 窗口顶上那排「编辑 显示 窗口 帮助」用户不要（12-30）：藏起来，按 Alt 也不出来；菜单还挂着，Ctrl+R 等快捷键照样能用
    if (!isMac) mainWindow.setMenuBarVisibility(false);
    // 等网页说画布出来了再显示，免得先闪一下过渡页；网页卡住的话 5 秒后也显示
    const showOnce = () => {
        if (mainWindow && !mainWindow.isVisible()) mainWindow.show();
    };
    ipcMain.once("lw-page-ready", showOnce);
    setTimeout(showOnce, 5000);
    mainWindow.on("close", () => saveWindowState(mainWindow));
    mainWindow.on("closed", () => {
        mainWindow = null;
    });

    const wc = mainWindow.webContents;
    // 网页里写的是「老屋作坊」标题，保持不变
    mainWindow.on("page-title-updated", (event) => event.preventDefault());

    // 别的网站的链接用系统浏览器打开
    wc.setWindowOpenHandler(({ url }) => {
        if (isOwnSite(url)) return { action: "allow" };
        if (/^https?:/i.test(url)) shell.openExternal(url);
        return { action: "deny" };
    });
    wc.on("will-navigate", (event, url) => {
        if (isOwnSite(url) || url.startsWith("data:")) return;
        event.preventDefault();
        if (/^https?:/i.test(url)) shell.openExternal(url);
    });

    // 画布有没保存的改动时网页会拦住关闭（beforeunload）。浏览器会弹「离开此网站？」，
    // Electron 默认什么都不弹、直接不关，所以这里自己问一下。preventDefault = 不管拦截照样关。
    wc.on("will-prevent-unload", (event) => {
        const choice = dialog.showMessageBoxSync(mainWindow, {
            type: "question",
            title: "老屋作坊",
            message: "还有内容没保存完，或者正在生成",
            detail: "现在离开，最近的改动或正在生成的图片、视频可能会丢。等保存完、生成完再关更稳妥。",
            buttons: ["仍然离开", "留下"],
            defaultId: 1,
            cancelId: 1,
            noLink: true,
        });
        if (choice === 0) event.preventDefault();
    });

    // 右键菜单：浏览器自带的（复制图片、复制文字、粘贴……）Electron 没有，要自己做（12-30 用户：大图里右键不能复制了）。
    // 网页自己做了右键菜单的地方（画布节点）会 preventDefault，这里就不会触发。
    wc.on("context-menu", (event, params) => {
        const items = [];
        const add = (item) => items.push(item);
        const sep = () => items.length && items[items.length - 1].type !== "separator" && add({ type: "separator" });
        if (params.mediaType === "image" && params.srcURL) {
            add({ label: "复制图片", click: () => wc.copyImageAt(params.x, params.y) });
            add({ label: "图片另存为…", click: () => wc.downloadURL(params.srcURL) });
            if (/^https?:/i.test(params.srcURL)) add({ label: "复制图片地址", click: () => clipboard.writeText(params.srcURL) });
        }
        if (params.linkURL && /^https?:/i.test(params.linkURL)) {
            sep();
            add({ label: "复制链接地址", click: () => clipboard.writeText(params.linkURL) });
            add({ label: "在浏览器中打开", click: () => shell.openExternal(params.linkURL) });
        }
        const f = params.editFlags || {};
        if (params.isEditable) {
            sep();
            add({ label: "撤销", role: "undo", enabled: f.canUndo });
            add({ label: "重做", role: "redo", enabled: f.canRedo });
            add({ type: "separator" });
            add({ label: "剪切", role: "cut", enabled: f.canCut });
            add({ label: "复制", role: "copy", enabled: f.canCopy });
            add({ label: "粘贴", role: "paste", enabled: f.canPaste });
            add({ label: "全选", role: "selectAll", enabled: f.canSelectAll });
        } else if (params.selectionText && params.selectionText.trim()) {
            sep();
            add({ label: "复制", role: "copy" });
        }
        while (items.length && items[items.length - 1].type === "separator") items.pop();
        if (items.length) Menu.buildFromTemplate(items).popup({ window: mainWindow });
    });

    wc.on("did-fail-load", (event, code, desc, url, isMainFrame) => {
        if (!isMainFrame || code === -3) return; // -3 = 被取消，不算断网
        wc.loadURL(offlinePage("请检查网络后点下面的按钮重试"));
    });

    wc.loadURL(SITE);
}

// ---------- 菜单：Mac 上没有菜单的话 ⌘C / ⌘V 用不了 ----------
function buildMenu() {
    const template = [
        ...(isMac
            ? [{
                label: "老屋作坊",
                submenu: [
                    { role: "about", label: "关于老屋作坊" },
                    { label: "检查更新…", click: () => checkForUpdates(true) },
                    { label: "连接 AI 工具…", accelerator: "CmdOrCtrl+Shift+M", click: () => openMcpSettings() },
                    { type: "separator" },
                    { role: "hide", label: "隐藏老屋作坊" },
                    { role: "hideOthers", label: "隐藏其他" },
                    { role: "unhide", label: "全部显示" },
                    { type: "separator" },
                    { role: "quit", label: "退出老屋作坊" },
                ],
            }]
            : []),
        {
            label: "编辑",
            submenu: [
                { role: "undo", label: "撤销" },
                { role: "redo", label: "重做" },
                { type: "separator" },
                { role: "cut", label: "剪切" },
                { role: "copy", label: "复制" },
                { role: "paste", label: "粘贴" },
                { role: "selectAll", label: "全选" },
            ],
        },
        {
            label: "显示",
            submenu: [
                { label: "刷新", accelerator: "CmdOrCtrl+R", click: () => mainWindow && mainWindow.webContents.reload() },
                { label: "回到首页", click: () => mainWindow && mainWindow.loadURL(SITE) },
                { type: "separator" },
                { role: "resetZoom", label: "实际大小" },
                { role: "zoomIn", label: "放大" },
                { role: "zoomOut", label: "缩小" },
                { type: "separator" },
                { role: "togglefullscreen", label: "全屏" },
                { role: "toggleDevTools", label: "开发者工具", accelerator: isMac ? "Alt+Cmd+I" : "Ctrl+Shift+I" },
            ],
        },
        {
            label: "窗口",
            submenu: [
                { role: "minimize", label: "最小化" },
                ...(isMac ? [{ role: "zoom", label: "缩放" }, { role: "front", label: "全部置于顶层" }] : [{ role: "close", label: "关闭" }]),
            ],
        },
        ...(!isMac
            ? [{
                label: "帮助",
                submenu: [
                    { label: "检查更新…", click: () => checkForUpdates(true) },
                    { label: "连接 AI 工具…", accelerator: "CmdOrCtrl+Shift+M", click: () => openMcpSettings() },
                    { label: `关于（版本 ${app.getVersion()}）`, click: () => showAbout() },
                ],
            }]
            : []),
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function showAbout() {
    dialog.showMessageBox(mainWindow, { type: "info", title: "关于", message: "老屋作坊", detail: `桌面版 ${app.getVersion()}` });
}

// ---------- 软件更新 ----------
// 两边流程一样：弹「发现新版本 → 更新」→ 弹进度窗口下载 → 弹「立即重启」。
// Windows 用 electron-updater 下载安装；Mac 没签名不能用它替换，用 mac-updater.js 自己换。

// 软件在后台时提醒一下：Mac 程序坞图标跳一下，Windows 任务栏闪一下
function getAttention() {
    if (!mainWindow) return;
    if (isMac) app.dock.bounce("informational");
    else mainWindow.flashFrame(true);
}

async function askToUpdate(info, detail, okLabel = "更新") {
    getAttention();
    const { response } = await dialog.showMessageBox(mainWindow, {
        type: "info",
        title: "发现新版本",
        message: `老屋作坊有新版本 ${info.version}`,
        detail,
        buttons: [okLabel, "以后再说"],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
    });
    return response === 0;
}

async function askToRestart(info) {
    getAttention();
    const { response } = await dialog.showMessageBox(mainWindow, {
        type: "info",
        title: "新版本已下载好",
        message: `老屋作坊 ${info.version} 已下载好`,
        detail: "点「立即重启」换成新版本。",
        buttons: ["立即重启", "以后再说"],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
    });
    return response === 0;
}

// 下载进度小窗口。关掉它只是藏起来，下载照常进行（程序坞 / 任务栏图标上还有进度条）。
function openProgressWindow(version) {
    const win = new BrowserWindow({
        parent: mainWindow || undefined,
        width: 300,
        height: 250,
        resizable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        title: "正在更新老屋作坊",
        backgroundColor: "#ffffff",
        show: false,
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.setMenuBarVisibility(false);
    let done = false;
    win.on("close", (event) => {
        // 软件要退出时不拦（12-30：下载中按 ⌘Q / 关窗口退不掉）
        if (done || appQuitting) return;
        event.preventDefault();
        win.hide();
    });
    let kitty = "";
    try {
        kitty = "data:image/png;base64," + fs.readFileSync(path.join(__dirname, "kitty-112.png")).toString("base64");
    } catch {}
    // 样式 C：圆环进度包着小猫（用户 12-30 选的）
    const html = `<!doctype html><meta charset="utf-8"><title>正在更新老屋作坊</title>
<style>html,body{height:100%}body{margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;
font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1f1f1f;background:#fff;user-select:none}
.ring{width:110px;height:110px;position:relative;margin-bottom:12px}.ring svg{transform:rotate(-90deg)}
.ring img{position:absolute;left:27px;top:27px;width:56px;height:56px;border-radius:12px}
#arc{transition:stroke-dashoffset .25s}h3{margin:0;font-size:14px;font-weight:600}
p{margin:5px 0 0;font-size:12px;color:#8a8780;font-variant-numeric:tabular-nums}</style>
<div class="ring"><svg width="110" height="110"><circle cx="55" cy="55" r="48" stroke="#eee" stroke-width="8" fill="none"/>
<circle id="arc" cx="55" cy="55" r="48" stroke="#e0a040" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray="301.6" stroke-dashoffset="301.6"/></svg>
${kitty ? `<img src="${kitty}" alt="">` : ""}</div>
<h3>正在更新到 ${version}</h3><p id="text">准备下载…</p>
<script>function setProgress(pct,text){document.getElementById("arc").style.strokeDashoffset=301.6*(1-pct/100);document.getElementById("text").textContent=text}</script>`;
    win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
    win.once("ready-to-show", () => win.show());
    const mb = (bytes, total) => (bytes / 1048576).toFixed(total < 20 * 1048576 ? 1 : 0); // 小更新只有 2 MB 左右，留一位小数
    return {
        update(ratio, transferred, total) {
            const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
            if (mainWindow) mainWindow.setProgressBar(ratio);
            const text = total ? `${pct}%（${mb(transferred, total)} / ${mb(total, total)} MB）` : `${pct}%`;
            if (!win.isDestroyed()) win.webContents.executeJavaScript(`setProgress(${pct}, ${JSON.stringify(text)})`).catch(() => {});
        },
        close() {
            done = true;
            if (mainWindow) mainWindow.setProgressBar(-1);
            if (!win.isDestroyed()) win.destroy();
        },
    };
}

// 检查更新的过程和出错原因写进 用户数据文件夹/update.log（12-30：Windows 一直没来查更新，又看不到为什么）
function updateLog(level, ...parts) {
    try {
        const file = path.join(app.getPath("userData"), "update.log");
        if (fs.existsSync(file) && fs.statSync(file).size > 200 * 1024) fs.writeFileSync(file, "");
        const text = parts.map((x) => (x instanceof Error ? x.stack || x.message : typeof x === "string" ? x : JSON.stringify(x))).join(" ");
        fs.appendFileSync(file, `${new Date().toISOString()} [${level}] v${app.getVersion()} ${process.platform}-${process.arch} ${text}\n`);
        if (level === "error") reportUpdateError(text);
    } catch {}
}

// 出错也报给服务器（服务器日志 grep desktop-update），同一条 10 分钟内只报一次；没登录的报不上，不要紧
const reportedAt = new Map();
function reportUpdateError(text) {
    const key = text.slice(0, 120);
    if (Date.now() - (reportedAt.get(key) || 0) < 10 * 60 * 1000) return;
    reportedAt.set(key, Date.now());
    net.fetch(`${SITE_ORIGIN}/api/account/client-log`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "desktop-update", version: app.getVersion(), platform: `${process.platform}-${process.arch}`, message: text.slice(0, 600) }),
        credentials: "include",
    }).catch(() => {});
}

// 软件正在退出：进度窗口不再把「关闭」变成「藏起来」
let appQuitting = false;
app.on("before-quit", () => {
    appQuitting = true;
});

let updater = null;
let updating = false;
function getUpdater() {
    if (updater) return updater;
    const { autoUpdater } = require("electron-updater");
    autoUpdater.logger = {
        info: (...a) => updateLog("info", ...a),
        warn: (...a) => updateLog("warn", ...a),
        error: (...a) => updateLog("error", ...a),
        debug: () => {},
    };
    autoUpdater.on("error", (error) => updateLog("error", "updater error", error));
    autoUpdater.setFeedURL({ provider: "generic", url: UPDATE_URL });
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = !isMac; // Windows 下好了点「以后再说」的，退出时装
    autoUpdater.on("update-available", (info) => {
        if (isMac) macUpdate(info);
        else winUpdate(info);
    });
    updater = autoUpdater;
    return updater;
}

// Windows：electron-updater 下载，下完 quitAndInstall
async function winUpdate(info) {
    if (updating) return;
    if (!(await askToUpdate(info, "点「更新」开始下载，下好后重启就是新版本。"))) return;
    updating = true;
    const progress = openProgressWindow(info.version);
    const onProgress = (p) => progress.update((p.percent || 0) / 100, p.transferred, p.total);
    updater.on("download-progress", onProgress);
    try {
        await updater.downloadUpdate();
        progress.close();
        if (await askToRestart(info)) updater.quitAndInstall();
        else updating = false;
    } catch (error) {
        progress.close();
        updating = false;
        dialog.showMessageBox(mainWindow, { type: "warning", message: "更新没下载成功", detail: "请稍后在菜单「帮助 → 检查更新…」里再试" });
    } finally {
        updater.removeListener("download-progress", onProgress);
    }
}

// Mac：拖进了「应用程序」的，下载后自己替换重开；在 dmg 里直接开的换不了，改用浏览器下 dmg
async function macUpdate(info) {
    if (updating) return;
    const macUpdater = require("./mac-updater");
    const inPlace = macUpdater.canReplaceInPlace();
    const ok = await askToUpdate(
        info,
        inPlace
            ? "点「更新」开始下载，下好后软件自动重启成新版本。"
            : "现在的老屋作坊不在「应用程序」文件夹里，没法自动更新。点「下载」后打开安装包，把老屋作坊拖进「应用程序」。",
        inPlace ? "更新" : "下载",
    );
    if (!ok) return;
    if (!inPlace) {
        const dmg = macUpdater.pickFile(info, ".dmg");
        if (dmg) shell.openExternal(new URL(dmg.url, UPDATE_URL).toString());
        return;
    }
    updating = true;
    const progress = openProgressWindow(info.version);
    try {
        const newApp = await macUpdater.prepareUpdate(info, UPDATE_URL, (ratio, transferred, total) => progress.update(ratio, transferred, total));
        progress.close();
        if (await askToRestart(info)) macUpdater.installOnQuit(newApp);
        else updating = false;
    } catch (error) {
        progress.close();
        updating = false;
        dialog.showMessageBox(mainWindow, { type: "warning", message: "更新没下载成功", detail: "请稍后在菜单「老屋作坊 → 检查更新…」里再试" });
    }
}

// 小更新（fast-updater.js）：只换我们自己的代码约 2 MB。有就走它并返回 true；没有或失败返回 false，接着走整包更新。
// 12-30：香港服务器到用户那边只有每秒约 0.2 MB，120 MB 的整包要下 10 分钟。
async function tryFastUpdate() {
    if (updating) return true;
    const fast = require("./fast-updater");
    if (fast.cleanupLeftover()) updateLog("error", "上次的小更新没换上，这次改用整包");
    let found;
    try {
        found = await fast.check(UPDATE_URL);
    } catch (error) {
        updateLog("warn", "小更新检查失败，改查整包", error);
        return false;
    }
    if (!found) return false;
    updateLog("info", `小更新 ${found.version}（${found.entry.size} 字节）`);
    if (!(await askToUpdate(found, "这次只需下载很小的文件，几秒钟就好，重启后就是新版本。"))) return true;
    updating = true;
    const progress = openProgressWindow(found.version);
    try {
        await fast.download(found, UPDATE_URL, (ratio, transferred, total) => progress.update(ratio, transferred, total));
        progress.close();
        updateLog("info", `小更新 ${found.version} 已下载`);
        fast.install(found, await askToRestart(found)); // 点「以后再说」就等下次退出时换
        return true;
    } catch (error) {
        progress.close();
        updating = false;
        updateLog("error", "小更新失败，改用整包", error);
        return false;
    }
}

async function checkForUpdates(manual) {
    if (!app.isPackaged) {
        if (manual) dialog.showMessageBox(mainWindow, { message: "开发模式下不检查更新" });
        return;
    }
    try {
        if (await tryFastUpdate()) return;
        const result = await getUpdater().checkForUpdates();
        const latest = result && result.updateInfo && result.updateInfo.version;
        if (manual && (!latest || !require("./fast-updater").newer(latest, app.getVersion()))) {
            dialog.showMessageBox(mainWindow, { type: "info", message: "已经是最新版本", detail: `当前版本 ${app.getVersion()}` });
        }
    } catch (error) {
        updateLog("error", manual ? "手动检查失败" : "自动检查失败", error);
        if (manual) dialog.showMessageBox(mainWindow, { type: "warning", message: "检查更新失败", detail: "请稍后再试" });
    }
}

ipcMain.handle("lw-desktop-version", () => app.getVersion());

// ---------- 连接 AI 工具（本机 MCP 接口，12-30） ----------
// 用户电脑上的 Codex / Claude Code / Cursor 连 http://127.0.0.1:端口/mcp 操作画布；默认关，开关和密码存在用户数据文件夹。
const { createMcpServer, readImageForPage } = require("./mcp-server");
const mcpFile = () => path.join(app.getPath("userData"), "mcp.json");
let mcpConfig = null;
let mcpError = "";
function loadMcpConfig() {
    if (mcpConfig) return mcpConfig;
    try { mcpConfig = JSON.parse(fs.readFileSync(mcpFile(), "utf8")); } catch { mcpConfig = {}; }
    if (!mcpConfig.token) mcpConfig.token = require("crypto").randomBytes(18).toString("base64url");
    mcpConfig.enabled = Boolean(mcpConfig.enabled);
    if (!Array.isArray(mcpConfig.blocked)) mcpConfig.blocked = [];
    return mcpConfig;
}
function saveMcpConfig() {
    try { fs.writeFileSync(mcpFile(), JSON.stringify(mcpConfig)); } catch {}
}
// 页面（mcp-bridge.js）里执行；页面没准备好时给中文说明
async function callPage(name, args, client) {
    if (!mainWindow || mainWindow.isDestroyed()) throw new Error("老屋作坊的窗口没打开");
    if (name === "add_image") args = readImageForPage(args);
    const code = `globalThis.__lwMcp ? globalThis.__lwMcp.call(${JSON.stringify(name)}, ${JSON.stringify(args)}, ${JSON.stringify(client || "")}) : null`;
    const result = await mainWindow.webContents.executeJavaScript(code, true);
    if (!result) return { content: [{ type: "text", text: "老屋作坊还没准备好：请先登录并打开一个工程，再试一次" }], isError: true };
    return result;
}
async function listTools() {
    try {
        const tools = mainWindow && !mainWindow.isDestroyed() ? await mainWindow.webContents.executeJavaScript("globalThis.__lwMcp ? globalThis.__lwMcp.listTools() : null", true) : null;
        if (Array.isArray(tools) && tools.length) return tools;
    } catch {}
    return [{ name: "get_canvas", description: "看当前打开的画布（老屋作坊还没打开工程时会提示先打开）", inputSchema: { type: "object", properties: {} } }];
}
let mcpWindow = null;
const mcpServer = createMcpServer({
    version: app.getVersion(),
    callPage,
    listTools,
    onActivity: () => sendMcpState(),
    log: (level, ...a) => updateLog(level === "error" ? "warn" : level, "[mcp]", ...a),
});
const mcpFriendly = (n) => (/codex/i.test(n) ? "Codex" : /claude/i.test(n) ? "Claude Code" : /cursor/i.test(n) ? "Cursor" : n || "AI 工具");
// clients：1 小时内连过的 AI 工具（名字 + 最近一次动静），设置窗口和画布右上角都显示「已连接 …」
function mcpState() {
    const c = loadMcpConfig(), st = mcpServer.status();
    // id 是工具握手时报的原名（断开 / 恢复按它），name 是给人看的
    const clients = st.running ? st.clients.map((x) => ({ id: x.name, name: mcpFriendly(x.name), lastSeen: x.lastSeen })) : [];
    const blocked = c.blocked.map((id) => ({ id, name: mcpFriendly(id) }));
    return { enabled: c.enabled, running: st.running, client: st.client ? mcpFriendly(st.client) : "", clients, blocked, error: mcpError, url: st.running ? `http://127.0.0.1:${st.port}/mcp?token=${c.token}` : "" };
}
// 给网页的那份不带地址和密码
function mcpPageState() {
    const st = mcpState();
    return { enabled: st.enabled, running: st.running, clients: st.clients.map(({ name, lastSeen }) => ({ name, lastSeen })) };
}
function sendMcpState() {
    if (mcpWindow && !mcpWindow.isDestroyed()) mcpWindow.webContents.send("lw-mcp-state", mcpState());
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("lw-mcp-page-state", mcpPageState());
}
// 超过 1 小时没动静的要从「已连接」里去掉，每分钟刷新一次
setInterval(() => { if (mcpServer.status().running) sendMcpState(); }, 60 * 1000);
async function applyMcp() {
    const c = loadMcpConfig();
    mcpError = "";
    if (!c.enabled) { mcpServer.stop(); return mcpState(); }
    try {
        mcpServer.setToken(c.token);
        mcpServer.setBlocked(c.blocked);
        await mcpServer.start(c.token);
    } catch (error) {
        mcpError = error?.message || String(error);
        updateLog("warn", "[mcp] 开启失败", error);
    }
    return mcpState();
}
ipcMain.handle("lw-mcp-get", () => mcpState());
ipcMain.handle("lw-mcp-page-get", () => mcpPageState());
ipcMain.handle("lw-mcp-set-enabled", async (_e, on) => { loadMcpConfig().enabled = Boolean(on); saveMcpConfig(); const st = await applyMcp(); sendMcpState(); return st; });
ipcMain.handle("lw-mcp-regenerate", async () => { loadMcpConfig().token = require("crypto").randomBytes(18).toString("base64url"); saveMcpConfig(); mcpServer.setToken(mcpConfig.token); return mcpState(); });
// 单独断开 / 恢复某个 AI 工具（12-30 用户要能只关其中一个）
ipcMain.handle("lw-mcp-disconnect", (_e, id) => {
    const c = loadMcpConfig(), name = String(id || "");
    if (name && !c.blocked.includes(name)) c.blocked.push(name);
    saveMcpConfig();
    mcpServer.disconnect(name);
    sendMcpState();
    return mcpState();
});
ipcMain.handle("lw-mcp-allow", (_e, id) => {
    const c = loadMcpConfig(), name = String(id || "");
    c.blocked = c.blocked.filter((n) => n !== name);
    saveMcpConfig();
    mcpServer.allow(name);
    sendMcpState();
    return mcpState();
});
ipcMain.handle("lw-mcp-copy", (_e, text) => { clipboard.writeText(String(text || "")); return true; });
ipcMain.on("lw-open-mcp-settings", () => openMcpSettings());
function openMcpSettings() {
    if (mcpWindow && !mcpWindow.isDestroyed()) { mcpWindow.show(); mcpWindow.focus(); return; }
    mcpWindow = new BrowserWindow({
        parent: mainWindow || undefined,
        width: 560,
        height: 700,
        minWidth: 480,
        minHeight: 420,
        title: "连接 AI 工具",
        backgroundColor: "#ffffff",
        show: false,
        webPreferences: { preload: path.join(__dirname, "mcp-settings-preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    mcpWindow.setMenuBarVisibility(false);
    mcpWindow.loadFile(path.join(__dirname, "mcp-settings.html"));
    mcpWindow.once("ready-to-show", () => mcpWindow.show());
    mcpWindow.on("closed", () => { mcpWindow = null; });
}

// ---------- 软件里的下载（图片另存为等）：程序坞 / 任务栏显示进度，下完提示（12-30：以前下一半用户就去打开了） ----------
function setupDownloads() {
    session.defaultSession.on("will-download", (_event, item) => {
        item.on("updated", () => {
            const total = item.getTotalBytes();
            if (mainWindow && total > 0) mainWindow.setProgressBar(item.getReceivedBytes() / total);
        });
        item.once("done", async (_e, state) => {
            if (mainWindow) mainWindow.setProgressBar(-1);
            if (state !== "completed") {
                if (state === "interrupted") dialog.showMessageBox(mainWindow, { type: "warning", message: "下载没有完成", detail: `${item.getFilename()} 下载中断了，请重新下载` });
                return;
            }
            const file = item.getSavePath();
            const { response } = await dialog.showMessageBox(mainWindow, {
                type: "info",
                message: "下载完成",
                detail: `已保存到：${file}`,
                buttons: ["打开所在文件夹", "好"],
                defaultId: 1,
                cancelId: 1,
                noLink: true,
            });
            if (response === 0) shell.showItemInFolder(file);
        });
    });
}

app.whenReady().then(() => {
    setupPermissions();
    setupDownloads();
    applyMcp();
    buildMenu();
    createWindow();
    // 以前只在刚打开时查一次，开着不关的用户永远收不到更新（12-30）
    let lastCheck = 0;
    const autoCheck = () => {
        if (updating || Date.now() - lastCheck < 10 * 60 * 1000) return;
        lastCheck = Date.now();
        checkForUpdates(false);
    };
    setTimeout(autoCheck, 5000);
    setInterval(autoCheck, 30 * 60 * 1000);
    app.on("browser-window-focus", autoCheck);
    app.on("activate", () => {
        if (!mainWindow) createWindow();
    });
});

// 登录状态（cookie）和「记住的账号」（localStorage）在 userData 里，更新只换软件本身不碰它。
// 但它们是攒一会儿才写硬盘的，更新时退出得快，所以退出前先写一次，免得更新后要重新登录。
let flushedBeforeQuit = false;
app.on("before-quit", (event) => {
    if (flushedBeforeQuit) return;
    event.preventDefault();
    flushedBeforeQuit = true;
    const ses = session.defaultSession;
    Promise.allSettled([ses.cookies.flushStore(), Promise.resolve(ses.flushStorageData())])
        .finally(() => app.quit());
});

// 只有一个窗口，Mac 上点红叉也直接退出（不然留在程序坞里，用户以为关不掉）
app.on("window-all-closed", () => app.quit());
