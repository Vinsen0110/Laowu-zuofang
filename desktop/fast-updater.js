// 12-30 小更新：Electron 框架没变时只换 resources/app.asar（我们自己的代码，约 2 MB），不用重下 120 MB 的整包。
// 服务器上 /desktop/app-update.json 写着新版本号、要求的 Electron 版本、每个平台 asar 的地址和 sha512（make-app-update.js 生成）。
// 框架版本对不上、没有这个平台、文件夹写不进去，就退回原来的整包更新。
const { app, net } = require("electron");
const { spawn } = require("child_process");
const crypto = require("crypto");
const fs = require("original-fs"); // Electron 自带的 fs 会把 .asar 当文件夹，这里要当普通文件读写
const path = require("path");
const { Readable } = require("stream");

const isMac = process.platform === "darwin";
const platformKey = () => `${isMac ? "mac" : "win"}-${process.arch}`;
const asarPath = () => path.join(process.resourcesPath, "app.asar");
const newAsarPath = () => asarPath() + ".new";

function newer(a, b) {
    const pa = String(a).split(".").map(Number);
    const pb = String(b).split(".").map(Number);
    for (let i = 0; i < 3; i += 1) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    }
    return false;
}

// 能不能原地换：Mac 要在「应用程序」里（不在 dmg、没被随机路径隔离），两边 resources 文件夹都要写得进去
function canApply() {
    if (isMac && !require("./mac-updater").canReplaceInPlace()) return false;
    try {
        fs.accessSync(asarPath(), fs.constants.W_OK);
        fs.accessSync(process.resourcesPath, fs.constants.W_OK);
        return true;
    } catch {
        return false;
    }
}

// 打开软件时还留着 app.asar.new（超过 2 分钟），说明上次退出后没换成功（比如 Windows 文件一直被占用）：
// 删掉它，这次改走整包更新，免得每次都下小更新又换不上。返回 true 表示出过问题。
let failedBefore = false;
function cleanupLeftover() {
    try {
        const stat = fs.statSync(newAsarPath());
        if (Date.now() - stat.mtimeMs < 2 * 60 * 1000) return false;
        fs.unlinkSync(newAsarPath());
        failedBefore = true;
        return true;
    } catch {
        return false;
    }
}

// 有能用的小更新就返回 { version, entry }，没有返回 null；服务器上没有 app-update.json 会抛错（调用方退回整包）
async function check(baseUrl) {
    const response = await net.fetch(new URL("app-update.json", baseUrl).toString(), { cache: "no-store" });
    if (!response.ok) throw new Error(`app-update.json ${response.status}`);
    const manifest = await response.json();
    const entry = manifest && manifest.files && manifest.files[platformKey()];
    if (!entry || !newer(manifest.version, app.getVersion())) return null;
    if (manifest.electron !== process.versions.electron) return null; // 框架升级了，要整包
    if (failedBefore || !canApply()) return null;
    return { version: String(manifest.version), entry };
}

async function download(found, baseUrl, onProgress) {
    const { entry } = found;
    const response = await net.fetch(new URL(entry.url, baseUrl).toString(), { cache: "no-store" });
    if (!response.ok) throw new Error(`下载失败 ${response.status}`);
    const total = Number(response.headers.get("content-length")) || entry.size || 0;
    const hash = crypto.createHash("sha512");
    const dest = newAsarPath();
    let received = 0;
    await new Promise((resolve, reject) => {
        const out = fs.createWriteStream(dest);
        const body = Readable.fromWeb(response.body);
        body.on("data", (chunk) => {
            hash.update(chunk);
            received += chunk.length;
            if (total) onProgress(Math.min(1, received / total), received, total);
        });
        body.on("error", reject);
        out.on("error", reject);
        out.on("finish", resolve);
        body.pipe(out);
    });
    if (hash.digest("base64") !== entry.sha512) {
        try { fs.unlinkSync(dest); } catch {}
        throw new Error("下载的文件不完整");
    }
}

// 起一个独立脚本：等本软件完全退出 → 用 app.asar.new 换掉 app.asar → relaunch 时重新打开。
// Mac 换完顺手改 Info.plist 的版本号和 asar 校验值，再重新做临时签名（跟整包更新后的状态一样）。
function spawnInstaller(found, relaunch) {
    const env = { ...process.env, LW_PID: String(process.pid), LW_RES: process.resourcesPath, LW_RELAUNCH: relaunch ? "1" : "", LW_VERSION: found.version, LW_HASH: found.entry.headerHash || "" };
    if (isMac) {
        const appPath = path.resolve(process.execPath, "..", "..", "..");
        const script = `
while kill -0 "$LW_PID" 2>/dev/null; do sleep 0.3; done
APP="$1"; PLIST="$APP/Contents/Info.plist"
if [ -f "$LW_RES/app.asar.new" ] && mv -f "$LW_RES/app.asar.new" "$LW_RES/app.asar"; then
  /usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $LW_VERSION" -c "Set :CFBundleVersion $LW_VERSION" "$PLIST" 2>/dev/null
  [ -n "$LW_HASH" ] && /usr/libexec/PlistBuddy -c "Set :ElectronAsarIntegrity:Resources/app.asar:hash $LW_HASH" "$PLIST" 2>/dev/null
  /usr/bin/codesign --force --deep --sign - "$APP" 2>/dev/null
  xattr -dr com.apple.quarantine "$APP" 2>/dev/null
fi
[ -n "$LW_RELAUNCH" ] && open "$APP"
`;
        spawn("/bin/bash", ["-c", script, "laowu-fast-update", appPath], { detached: true, stdio: "ignore", env }).unref();
        return;
    }
    // Windows：软件退出后几个子进程可能还拿着文件，换不了就隔半秒再试，最多 20 秒
    env.LW_EXE = process.execPath;
    const script = [
        "try { Wait-Process -Id ([int]$env:LW_PID) -Timeout 60 -ErrorAction SilentlyContinue } catch {}",
        "$new = Join-Path $env:LW_RES 'app.asar.new'; $dst = Join-Path $env:LW_RES 'app.asar'",
        "if (Test-Path -LiteralPath $new) { for ($i = 0; $i -lt 40; $i++) { try { Move-Item -LiteralPath $new -Destination $dst -Force -ErrorAction Stop; break } catch { Start-Sleep -Milliseconds 500 } } }",
        "if ($env:LW_RELAUNCH) { Start-Process -FilePath $env:LW_EXE }",
    ].join("\n");
    spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-Command", script], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        env,
    }).unref();
}

// 点「立即重启」：马上退出并换；点「以后再说」：下次退出软件时悄悄换好，下次打开就是新版
let pending = null;
function install(found, relaunch) {
    if (relaunch) {
        pending = null;
        spawnInstaller(found, true);
        app.quit();
        return;
    }
    if (!pending) app.once("will-quit", () => pending && spawnInstaller(pending, false));
    pending = found;
}

module.exports = { check, download, install, newer, platformKey, cleanupLeftover };
