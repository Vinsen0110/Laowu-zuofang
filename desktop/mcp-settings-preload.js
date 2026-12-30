// 「连接 AI 工具」窗口专用：只开放这几个操作
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("lwMcpSettings", {
    get: () => ipcRenderer.invoke("lw-mcp-get"),
    setEnabled: (on) => ipcRenderer.invoke("lw-mcp-set-enabled", Boolean(on)),
    regenerate: () => ipcRenderer.invoke("lw-mcp-regenerate"),
    disconnect: (id) => ipcRenderer.invoke("lw-mcp-disconnect", String(id || "")),
    allow: (id) => ipcRenderer.invoke("lw-mcp-allow", String(id || "")),
    copy: (text) => ipcRenderer.invoke("lw-mcp-copy", String(text || "")),
    onChange: (fn) => ipcRenderer.on("lw-mcp-state", (_e, state) => fn(state)),
});
