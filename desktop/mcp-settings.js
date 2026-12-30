// 「连接 AI 工具」窗口的页面脚本（窗口用 mcp-settings-preload.js 跟主程序说话）
const $ = (id) => document.getElementById(id);
const texts = {};
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ago = (t) => {
    const min = Math.floor((Date.now() - t) / 60000);
    return min < 1 ? "刚刚" : min < 60 ? `${min} 分钟前` : "1 小时前";
};

function render(state) {
    $("toggle").setAttribute("aria-checked", String(state.enabled));
    const status = $("status");
    status.classList.toggle("on", state.enabled && state.running);
    const clients = (state.clients || []).map((c) => `${c.name}（${ago(c.lastSeen)}）`).join("、");
    status.innerHTML = "<i></i>" + (!state.enabled ? "未开启" : state.error ? "开启失败：" + esc(state.error) : state.running ? (clients ? "已连接：" + esc(clients) : "已开启，等待 AI 工具连接") : "正在开启…");
    $("detail").hidden = !(state.enabled && state.running);
    if (!state.url) return;
    texts.url = state.url;
    texts.claude = `claude mcp add --transport http laowu "${state.url}"`;
    texts.codex = `[mcp_servers.laowu]\nurl = "${state.url}"`;
    texts.cursor = JSON.stringify({ mcpServers: { laowu: { url: state.url } } }, null, 2);
    for (const key of ["url", "claude", "codex", "cursor"]) $(key).textContent = texts[key];
}

$("toggle").addEventListener("click", async () => {
    const on = $("toggle").getAttribute("aria-checked") !== "true";
    render(await window.lwMcpSettings.setEnabled(on));
});
$("regen").addEventListener("click", async () => render(await window.lwMcpSettings.regenerate()));
document.addEventListener("click", async (event) => {
    const key = event.target?.dataset?.copy;
    if (!key) return;
    await window.lwMcpSettings.copy(texts[key] || "");
    const old = event.target.textContent;
    event.target.textContent = "已复制";
    setTimeout(() => { event.target.textContent = old; }, 1200);
});
window.lwMcpSettings.onChange(render);
window.lwMcpSettings.get().then(render);
