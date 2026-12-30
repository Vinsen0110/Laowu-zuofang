// 打包后生成小更新文件（npm run dist:mac / dist:win 最后自动跑）：
// 把各平台的 app.asar 复制成 dist/LaowuZuofang-版本-平台.asar，并写 dist/app-update.json（版本号、Electron 版本、sha512）。
// 客户端 fast-updater.js 看到 Electron 版本一致，就只下这个 2 MB 左右的文件。
const asar = require("@electron/asar");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const pkg = require("./package.json");
const electron = require("electron/package.json").version;
const dist = path.join(__dirname, "dist");
const sources = {
    "mac-arm64": path.join(dist, "mac-arm64", `${pkg.build.productName}.app`, "Contents", "Resources", "app.asar"),
    "win-x64": path.join(dist, "win-unpacked", "resources", "app.asar"),
};

const manifestPath = path.join(dist, "app-update.json");
let manifest = {};
try { manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")); } catch {}
// 版本或框架变了就从头写，免得混进旧版本的条目
if (manifest.version !== pkg.version || manifest.electron !== electron) manifest = { version: pkg.version, electron, files: {} };

for (const [key, file] of Object.entries(sources)) {
    if (!fs.existsSync(file)) continue;
    // 只收这次打出来的（dist 里可能留着上次别的版本的 win-unpacked）
    const inner = JSON.parse(asar.extractFile(file, "package.json").toString("utf8"));
    if (inner.version !== pkg.version) {
        console.log(`  - ${key}：里面是 ${inner.version}，不是 ${pkg.version}，跳过`);
        continue;
    }
    const data = fs.readFileSync(file);
    const name = `LaowuZuofang-${pkg.version}-${key}.asar`;
    fs.writeFileSync(path.join(dist, name), data);
    manifest.files[key] = {
        url: name,
        size: data.length,
        sha512: crypto.createHash("sha512").update(data).digest("base64"),
        headerHash: crypto.createHash("sha256").update(asar.getRawHeader(file).headerString).digest("hex"),
    };
    console.log(`  ✓ ${name}（${(data.length / 1048576).toFixed(1)} MB）`);
}

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
console.log(`app-update.json：${pkg.version}，Electron ${electron}，平台 ${Object.keys(manifest.files).join(" ") || "无"}`);
