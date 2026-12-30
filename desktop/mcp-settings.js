// 「连接 AI 工具」窗口的页面脚本（窗口用 mcp-settings-preload.js 跟主程序说话）
const $ = (id) => document.getElementById(id);
const texts = {};

function render(state) {
    $("toggle").setAttribute("aria-checked", String(state.enabled));
    const status = $("status");
    status.classList.toggle("on", state.enabled && state.running);
    status.innerHTML = "<i></i>" + (!state.enabled ? "未开启" : state.error ? "开启失败：" + state.error : state.running ? (state.client ? "已开启 · 最近连接：" + state.client : "已开启，等待 AI 工具连接") : "正在开启…");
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
