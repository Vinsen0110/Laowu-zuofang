// Mac 自己更新：没签名的软件不能用 electron-updater 自带的替换（它要求新旧版签名一致），
// 所以这里自己做：下载新版 zip → 校验 sha512 → 解压 → 退出后用脚本把 .app 换掉 → 重新打开。
const { app, net } = require("electron");
const { spawn, execFile } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { Readable } = require("stream");

// 正在运行的 .app，例如 /Applications/老屋作坊.app
function currentAppPath() {
    return path.resolve(process.execPath, "..", "..", "..");
}

// 在 dmg 里直接开、或被苹果「随机路径」隔离（没拖进应用程序就打开）时是只读的，换不了
function canReplaceInPlace() {
    const appPath = currentAppPath();
    if (!appPath.endsWith(".app")) return false;
    if (appPath.includes("/AppTranslocation/") || appPath.startsWith("/Volumes/")) return false;
    try {
        fs.accessSync(path.dirname(appPath), fs.constants.W_OK);
        fs.accessSync(appPath, fs.constants.W_OK);
        return true;
    } catch {
        return false;
    }
}

function pickFile(info, ext) {
    const files = info.files || [];
    return files.find((f) => f.url.endsWith(ext) && f.url.includes(`-${process.arch}.`))
        || files.find((f) => f.url.endsWith(ext) && !/-(arm64|x64)\./.test(f.url));
}

async function download(url, dest, expectedSha512, onProgress) {
    const response = await net.fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`下载失败 ${response.status}`);
    const total = Number(response.headers.get("content-length")) || 0;
    const hash = crypto.createHash("sha512");
    let received = 0;
    await new Promise((resolve, reject) => {
        const out = fs.createWriteStream(dest);
        const body = Readable.fromWeb(response.body);
        body.on("data", (chunk) => {
            hash.update(chunk);
            received += chunk.length;
            if (total) onProgress(received / total, received, total);
        });
        body.on("error", reject);
        out.on("error", reject);
        out.on("finish", resolve);
        body.pipe(out);
    });
    if (expectedSha512 && hash.digest("base64") !== expectedSha512) throw new Error("下载的文件不完整");
}

function unzip(zipPath, destDir) {
    return new Promise((resolve, reject) => {
        execFile("/usr/bin/ditto", ["-x", "-k", zipPath, destDir], (error) => (error ? reject(error) : resolve()));
    });
}

// 下载并解压好新版，返回新 .app 的路径
async function prepareUpdate(info, baseUrl, onProgress) {
    const zip = pickFile(info, ".zip");
    if (!zip) throw new Error("没有找到这台电脑能用的更新包");
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "laowu-update-"));
    const zipPath = path.join(work, "update.zip");
    await download(new URL(zip.url, baseUrl).toString(), zipPath, zip.sha512, onProgress);
    const extractDir = path.join(work, "app");
    fs.mkdirSync(extractDir);
    await unzip(zipPath, extractDir);
    const appName = fs.readdirSync(extractDir).find((name) => name.endsWith(".app"));
    if (!appName) throw new Error("更新包里没有软件");
    const newApp = path.join(extractDir, appName);
    if (!fs.existsSync(path.join(newApp, "Contents", "MacOS"))) throw new Error("更新包不完整");
    return newApp;
}

// 起一个独立脚本：等本软件退出 → 换掉 .app → 打开新版。换失败就把旧的放回去。
function installOnQuit(newApp) {
    const target = currentAppPath();
    const script = `
APP="$1"; NEW="$2"; PID="$3"
while kill -0 "$PID" 2>/dev/null; do sleep 0.3; done
OLD="$APP.old-$$"
if mv "$APP" "$OLD"; then
  if mv "$NEW" "$APP"; then
    rm -rf "$OLD"
  else
    mv "$OLD" "$APP"
  fi
fi
xattr -dr com.apple.quarantine "$APP" 2>/dev/null
open "$APP"
rm -rf "$(dirname "$(dirname "$NEW")")"
`;
    const child = spawn("/bin/bash", ["-c", script, "laowu-update", target, newApp, String(process.pid)], {
        detached: true,
        stdio: "ignore",
    });
    child.unref();
    app.quit();
}

module.exports = { canReplaceInPlace, pickFile, prepareUpdate, installOnQuit };
