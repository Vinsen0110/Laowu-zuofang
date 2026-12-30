// 打包后检查：安装包里自动更新要用的零件齐不齐。12-30 在 git worktree 里打包（node_modules 是链接），
// electron-updater 的依赖（fs-extra 等）一个都没打进去，1.0.2–1.0.4 的自动更新全坏了却没人发现。
// npm run dist:mac / dist:win 打完会自动跑这个，缺了就报错退出。
const fs = require("fs");
const path = require("path");
const asar = require("@electron/asar");

const NEED = ["electron-updater", "builder-util-runtime", "fs-extra", "js-yaml", "lazy-val", "semver", "graceful-fs", "jsonfile", "universalify", "lodash.isequal", "lodash.escaperegexp", "sax", "tiny-typed-emitter", "debug", "ms", "argparse"];

const dist = path.join(__dirname, "dist");
const archives = [];
for (const dir of fs.existsSync(dist) ? fs.readdirSync(dist) : []) {
    for (const rel of ["Contents/Resources/app.asar", "resources/app.asar"]) {
        const base = path.join(dist, dir);
        const apps = dir.endsWith("-unpacked") ? [base] : fs.existsSync(base) && fs.statSync(base).isDirectory() ? fs.readdirSync(base).filter((n) => n.endsWith(".app")).map((n) => path.join(base, n)) : [];
        for (const app of apps) {
            const file = path.join(app, rel);
            if (fs.existsSync(file)) archives.push(file);
        }
    }
}
if (!archives.length) {
    console.error("check-package：dist 里没找到 app.asar");
    process.exit(1);
}
let bad = false;
for (const file of archives) {
    const have = new Set(asar.listPackage(file).map((p) => p.split(path.sep).join("/")).filter((p) => /^\/node_modules\/[^/]+$/.test(p)).map((p) => p.slice("/node_modules/".length)));
    const missing = NEED.filter((name) => !have.has(name));
    const label = path.relative(dist, file);
    if (missing.length) {
        bad = true;
        console.error(`✗ ${label} 缺少：${missing.join("、")}（自动更新会坏，不能发布）`);
    } else {
        console.log(`✓ ${label} 自动更新零件齐全`);
    }
}
process.exit(bad ? 1 : 0);
