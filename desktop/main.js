// 老屋作坊桌面版：一个壳，窗口里直接打开线上网站。
// 网页上线就生效；只有壳本身改了才需要走下面的软件更新。
const { app, BrowserWindow, Menu, shell, dialog, session, ipcMain, screen } = require("electron");
const path = require("path");
const fs = require("fs");

const SITE = process.env.LW_SITE || "https://www.vinsen.top/";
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
// Windows：后台下载，下完问要不要重启安装。
// Mac：没有签名的软件苹果不让自己替换，所以只提示，点「下载」用浏览器下新的 dmg。
let updater = null;
function getUpdater() {
    if (updater) return updater;
    const { autoUpdater } = require("electron-updater");
    autoUpdater.setFeedURL({ provider: "generic", url: UPDATE_URL });
    autoUpdater.autoDownload = !isMac;
    autoUpdater.autoInstallOnAppQuit = !isMac;
    autoUpdater.on("update-available", (info) => {
        if (isMac) macUpdate(info); // Windows 等下载完再问
    });
    autoUpdater.on("update-downloaded", async (info) => {
        const { response } = await dialog.showMessageBox(mainWindow, {
            type: "info",
            title: "新版本已下载好",
            message: `老屋作坊 ${info.version} 已下载好`,
            detail: "现在重启就会装上新版本。",
            buttons: ["立即重启", "下次打开再装"],
            defaultId: 0,
            cancelId: 1,
        });
        if (response === 0) autoUpdater.quitAndInstall();
    });
    updater = autoUpdater;
    return updater;
}

// Mac：拖进了「应用程序」的，下载后自己替换重开；在 dmg 里直接开的换不了，改用浏览器下 dmg
let macUpdating = false;
async function macUpdate(info) {
    if (macUpdating) return;
    const macUpdater = require("./mac-updater");
    const inPlace = macUpdater.canReplaceInPlace();
    const { response } = await dialog.showMessageBox(mainWindow, {
        type: "info",
        title: "发现新版本",
        message: `老屋作坊有新版本 ${info.version}`,
        detail: inPlace
            ? "点「更新」会在后台下载，下好后软件自动重启成新版本。"
            : "现在的老屋作坊不在「应用程序」文件夹里，没法自动更新。点「下载」后打开安装包，把老屋作坊拖进「应用程序」。",
        buttons: [inPlace ? "更新" : "下载", "以后再说"],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
    });
    if (response !== 0) return;
    if (!inPlace) {
        const dmg = macUpdater.pickFile(info, ".dmg");
        if (dmg) shell.openExternal(new URL(dmg.url, UPDATE_URL).toString());
        return;
    }
    macUpdating = true;
    try {
        const newApp = await macUpdater.prepareUpdate(info, UPDATE_URL, (ratio) => {
            if (mainWindow) mainWindow.setProgressBar(ratio);
        });
        if (mainWindow) mainWindow.setProgressBar(-1);
        const { response: restart } = await dialog.showMessageBox(mainWindow, {
            type: "info",
            title: "新版本已下载好",
            message: `老屋作坊 ${info.version} 已下载好`,
            detail: "点「立即重启」换成新版本。",
            buttons: ["立即重启", "以后再说"],
            defaultId: 0,
            cancelId: 1,
            noLink: true,
        });
        if (restart === 0) macUpdater.installOnQuit(newApp);
        else macUpdating = false;
    } catch (error) {
        macUpdating = false;
        if (mainWindow) mainWindow.setProgressBar(-1);
        dialog.showMessageBox(mainWindow, { type: "warning", message: "更新没下载成功", detail: "请稍后在菜单「检查更新…」里再试" });
    }
}

async function checkForUpdates(manual) {
    if (!app.isPackaged) {
        if (manual) dialog.showMessageBox(mainWindow, { message: "开发模式下不检查更新" });
        return;
    }
    try {
        const result = await getUpdater().checkForUpdates();
        const latest = result && result.updateInfo && result.updateInfo.version;
        if (manual && (!latest || latest === app.getVersion())) {
            dialog.showMessageBox(mainWindow, { type: "info", message: "已经是最新版本", detail: `当前版本 ${app.getVersion()}` });
        }
    } catch (error) {
        if (manual) dialog.showMessageBox(mainWindow, { type: "warning", message: "检查更新失败", detail: "请稍后再试" });
    }
}

ipcMain.handle("lw-desktop-version", () => app.getVersion());

app.whenReady().then(() => {
    setupPermissions();
    buildMenu();
    createWindow();
    setTimeout(() => checkForUpdates(false), 5000);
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
