// 网页端「下载电脑客户端」：登录页 / 欢迎页上的按钮（data-lw-dl），点开选 Mac / Windows 安装包。
// 只在浏览器里出现：桌面版（preload 里有 window.lwDesktop）和手机上不显示。
// 安装包名字带版本号，所以每次点开都去读 /desktop/latest*.yml 拿最新的，发新版不用改网页。
(function () {
    "use strict";
    var ua = navigator.userAgent || "";
    var inDesktop = Boolean(window.lwDesktop);
    if (inDesktop || /iPhone|iPad|iPod|Android|Mobile/i.test(ua)) {
        // 客户端 / 手机：把按钮藏起来（按钮写在 account-ui.js 的模板里）
        var hide = document.createElement("style");
        hide.textContent = "[data-lw-dl]{display:none!important}";
        document.head.appendChild(hide);
        if (!inDesktop) return;
    }

    var css = "" +
        ".lw-dl-banner{position:fixed;left:50%;top:72px;transform:translateX(-50%);z-index:2147482500;display:flex;align-items:center;gap:12px;max-width:calc(100vw - 32px);padding:10px 12px 10px 16px;border-radius:12px;background:#16181d;color:#fff;box-shadow:0 12px 32px rgba(0,0,0,.25);font:13px/1.5 var(--lw-font-ui,-apple-system,BlinkMacSystemFont,\"PingFang SC\",\"Microsoft YaHei\",sans-serif)}" +
        ".lw-dl-banner b{font-weight:600}.lw-dl-banner button{border:0;border-radius:8px;font:inherit;cursor:pointer;white-space:nowrap}" +
        ".lw-dl-banner .go{padding:6px 12px;background:#e0a040;color:#16181d;font-weight:600}.lw-dl-banner .x{padding:4px 8px;background:none;color:#aaa}" +
        ".lw-gate-dl{display:inline-flex;align-items:center;gap:6px;margin:14px auto 0;padding:7px 14px;border:1px solid var(--g-line,#e6e7eb);border-radius:999px;background:transparent;color:var(--g-ink,#16181d);font:inherit;font-size:12.5px;cursor:pointer;transition:background .15s,border-color .15s}" +
        ".lw-gate-dl:hover{background:rgba(127,127,127,.08);border-color:#cfd2d8}" +
        ".lw-gate-dl svg{width:14px;height:14px}" +
        ".lw-gate-dl-wrap{text-align:center}" +
        ".lw-dl-mask{position:fixed;inset:0;z-index:2147483000;background:rgba(15,17,21,.35);display:flex;align-items:center;justify-content:center;animation:lwDlFade .15s ease}" +
        ".lw-dl-card{width:340px;max-width:calc(100vw - 32px);background:#fff;color:#16181d;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.25);padding:22px 22px 18px;font-family:var(--lw-font-ui,-apple-system,BlinkMacSystemFont,\"PingFang SC\",\"Microsoft YaHei\",sans-serif)}" +
        ".dark .lw-dl-card{background:#1b1f27;color:#f1f5f9}" +
        ".lw-dl-card h3{margin:0;font-size:16px}.lw-dl-card .lw-dl-sub{margin:4px 0 14px;font-size:12.5px;color:#6b7280}" +
        ".lw-dl-opt{display:flex;align-items:center;justify-content:space-between;width:100%;box-sizing:border-box;margin-top:8px;padding:11px 14px;border-radius:10px;background:#f3f4f6;color:inherit;text-decoration:none;font-size:13.5px}" +
        ".dark .lw-dl-opt{background:#262b35}" +
        ".lw-dl-opt small{font-size:11.5px;opacity:.6}.lw-dl-opt:hover{filter:brightness(.97)}" +
        ".lw-dl-opt.is-rec{background:#16181d;color:#fff}.dark .lw-dl-opt.is-rec{background:#f1f5f9;color:#16181d}" +
        ".lw-dl-tip{margin:14px 0 0;font-size:11.5px;line-height:1.6;color:#6b7280}" +
        ".lw-dl-close{display:block;margin:12px auto 0;border:0;background:none;color:#6b7280;font:inherit;font-size:12.5px;cursor:pointer}" +
        "@keyframes lwDlFade{from{opacity:0}to{opacity:1}}";
    var style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);

    function esc(text) {
        return String(text).replace(/[&<>"']/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
        });
    }

    // 读 latest*.yml 里的「- url: 文件名 / size: 字节」
    function readFeed(name) {
        return fetch("/desktop/" + name, { cache: "no-store" }).then(function (res) {
            if (!res.ok) throw new Error(String(res.status));
            return res.text();
        }).then(function (text) {
            var files = [];
            var current = null;
            text.split(/\r?\n/).forEach(function (line) {
                var url = /^\s*-\s*url:\s*(\S+)/.exec(line);
                var size = /^\s*size:\s*(\d+)/.exec(line);
                if (url) files.push((current = { url: url[1], size: 0 }));
                else if (size && current) current.size = Number(size[1]);
            });
            return files;
        });
    }

    // Mac 分苹果芯片 / Intel。Chrome 能直接问到；Safari 问不到就看显卡名，有 Apple 就是苹果芯片
    function detect() {
        if (/Windows/i.test(ua)) return Promise.resolve("win");
        if (!/Mac/i.test(ua)) return Promise.resolve("other");
        var data = navigator.userAgentData;
        if (data && data.getHighEntropyValues) {
            return data.getHighEntropyValues(["architecture"]).then(function (v) {
                return v.architecture === "x86" ? "mac-x64" : "mac-arm64";
            }).catch(function () { return guessMacByGpu(); });
        }
        return Promise.resolve(guessMacByGpu());
    }
    function guessMacByGpu() {
        try {
            var gl = document.createElement("canvas").getContext("webgl");
            var ext = gl && gl.getExtension("WEBGL_debug_renderer_info");
            var name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "";
            if (/Intel|AMD|Radeon|NVIDIA/i.test(name)) return "mac-x64";
        } catch (e) {}
        return "mac-arm64";
    }

    var LABEL = { "mac-arm64": "Mac 苹果芯片（M1–M4）", "mac-x64": "Mac Intel 芯片", win: "Windows" };
    var WHO = { "mac-arm64": "Mac（苹果芯片）", "mac-x64": "Mac（Intel 芯片）", win: "Windows 电脑", other: "这台电脑" };

    function close() {
        var mask = document.querySelector(".lw-dl-mask");
        if (mask) mask.remove();
    }

    function open() {
        close();
        var mask = document.createElement("div");
        mask.className = "lw-dl-mask";
        mask.innerHTML = '<div class="lw-dl-card" role="dialog" aria-label="下载电脑客户端"><h3>下载老屋作坊客户端</h3><p class="lw-dl-sub">正在获取最新版本…</p></div>';
        mask.addEventListener("click", function (event) {
            if (event.target === mask || event.target.closest(".lw-dl-close")) close();
        });
        document.body.appendChild(mask);
        Promise.all([detect(), readFeed("latest-mac.yml").catch(function () { return []; }), readFeed("latest.yml").catch(function () { return []; })]).then(function (r) {
            var kind = r[0];
            var pick = function (files, test) { return files.filter(function (f) { return test.test(f.url); })[0]; };
            var options = [
                { kind: "mac-arm64", file: pick(r[1], /-mac-arm64\.dmg$/) },
                { kind: "mac-x64", file: pick(r[1], /-mac-x64\.dmg$/) },
                { kind: "win", file: pick(r[2], /-win-x64\.exe$/) },
            ].filter(function (o) { return o.file; });
            var card = mask.querySelector(".lw-dl-card");
            if (!card) return;
            if (!options.length) {
                card.innerHTML = '<h3>下载老屋作坊客户端</h3><p class="lw-dl-sub">暂时获取不到安装包，请稍后再试</p><button type="button" class="lw-dl-close">关闭</button>';
                return;
            }
            options.sort(function (a, b) { return (b.kind === kind) - (a.kind === kind); });
            // 12-30 起不做 Intel 芯片的 Mac 版：Intel Mac 上不推荐苹果芯片的包（装不上），说清楚用网页版
            var noIntel = kind === "mac-x64" && !options.some(function (o) { return o.kind === "mac-x64"; });
            var version = (/-(\d+\.\d+\.\d+)-/.exec(options[0].file.url) || [])[1] || "";
            var mb = function (size) { return size ? Math.round(size / 1048576) + " MB" : ""; };
            card.innerHTML = '<h3>下载老屋作坊客户端</h3>' +
                (noIntel ? '<p class="lw-dl-sub">检测到你用的是 Mac（Intel 芯片）。老屋作坊客户端只支持苹果芯片的 Mac 和 Windows，Intel 芯片的 Mac 请继续用网页版。</p>'
                    : '<p class="lw-dl-sub">' + (kind === "other" ? "选择你的电脑系统" : "检测到你用的是 " + esc(WHO[kind])) + (version ? " · 版本 " + esc(version) : "") + "</p>") +
                options.map(function (o) {
                    var rec = o.kind === kind;
                    // 客户端里：软件内下载没有进度、下完也没提示（12-30 用户下到一半就去打开，显示「已损坏」），
                    // 改用另一个地址打开——客户端会把别的网址交给系统浏览器，浏览器有进度条
                    var href = inDesktop ? DESKTOP_DL_ORIGIN + "/desktop/" + encodeURIComponent(o.file.url) : "/desktop/" + encodeURIComponent(o.file.url);
                    return '<a class="lw-dl-opt' + (rec ? " is-rec" : "") + '" href="' + href + '"' + (inDesktop ? ' target="_blank" rel="noopener"' : " download") + ">" +
                        "<span>" + esc(LABEL[o.kind]) + "</span><small>" + (rec ? "推荐 · " : "") + esc(mb(o.file.size)) + "</small></a>";
                }).join("") +
                (inDesktop ? '<p class="lw-dl-tip">点了会在浏览器里下载，<b>等浏览器显示下载完成</b>再打开安装包：Mac 把老屋作坊拖进「应用程序」选「替换」（先退出老屋作坊）；Windows 直接安装。装好后账号不用重新登录。</p>'
                    : '<p class="lw-dl-tip">装好后软件会自动更新，不用再来下载。<br>第一次打开如果被系统拦住：Mac 右键软件选「打开」；Windows 点「更多信息 → 仍要运行」。</p>') +
                '<button type="button" class="lw-dl-close">关闭</button>';
        });
    }

    // 12-30：1.0.2–1.0.4 打包时漏了自动更新要用的零件，这几个版本自己收不到更新。客户端里显示的就是网站，
    // 所以在页面上提示它们手动装一次新版（装好后自动更新就恢复了，账号不用重新登录）。
    var BROKEN_DESKTOP = ["1.0.2", "1.0.3", "1.0.4"];
    // 同一台服务器的另一个域名：客户端把「不是自己网站」的链接交给系统浏览器打开（老版本也这样）
    var DESKTOP_DL_ORIGIN = "https://test.vinsen.top";
    function showDesktopUpdateBanner() {
        if (document.querySelector(".lw-dl-banner")) return;
        try { if (sessionStorage.getItem("lw-dl-banner-off")) return; } catch (e) {}
        var bar = document.createElement("div");
        bar.className = "lw-dl-banner";
        bar.innerHTML = "<span><b>客户端需要手动更新一次</b>：当前版本收不到自动更新，下载新版装上后就恢复了，账号不用重新登录</span><button type=\"button\" class=\"go\">下载新版</button><button type=\"button\" class=\"x\" aria-label=\"关闭\">✕</button>";
        bar.querySelector(".go").addEventListener("click", open);
        bar.querySelector(".x").addEventListener("click", function () {
            bar.remove();
            try { sessionStorage.setItem("lw-dl-banner-off", "1"); } catch (e) {}
        });
        document.body.appendChild(bar);
    }
    if (inDesktop) {
        var ask = window.lwDesktop && typeof window.lwDesktop.version === "function" ? window.lwDesktop.version() : null;
        if (ask && typeof ask.then === "function") {
            ask.then(function (v) {
                globalThis.__lwDesktopVersion = String(v || ""); // 设置左下角显示「· 客户端 x.x.x」
                if (BROKEN_DESKTOP.indexOf(String(v)) < 0) return;
                if (document.body) showDesktopUpdateBanner();
                else document.addEventListener("DOMContentLoaded", showDesktopUpdateBanner);
            }).catch(function () {});
        }
        return;
    }

    document.addEventListener("click", function (event) {
        var button = event.target.closest && event.target.closest("[data-lw-dl]");
        if (!button) return;
        event.preventDefault();
        open();
    });
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") close();
    });
})();
