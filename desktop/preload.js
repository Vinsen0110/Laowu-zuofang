// 让网页知道自己在桌面版里（以后要针对桌面版做调整时用）
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("lwDesktop", {
    platform: process.platform,
    version: () => ipcRenderer.invoke("lw-desktop-version"),
    // 4.4 起：打开「连接 AI 工具」窗口（网页画布右上角的按钮用）
    openMcpSettings: () => ipcRenderer.send("lw-open-mcp-settings"),
    // 4.4.1 起：现在连着哪些 AI 工具（画布右上角显示「已连接 Claude Code」）
    mcpState: () => ipcRenderer.invoke("lw-mcp-page-get"),
    onMcpState: (fn) => ipcRenderer.on("lw-mcp-page-state", (_e, state) => fn(state)),
});

// 打开时网页先跳到最近的画布，中间会闪一下「正在打开画布...」。
// 等页面有内容、并且不是这个过渡页时，才告诉主进程把窗口显示出来（主进程那边最多等 5 秒）。
function watchUntilReady() {
    const timer = setInterval(() => {
        const text = document.body ? document.body.innerText.trim() : "";
        if (!text || text.includes("正在打开画布")) return;
        clearInterval(timer);
        ipcRenderer.send("lw-page-ready");
    }, 100);
}
window.addEventListener("DOMContentLoaded", watchUntilReady);
