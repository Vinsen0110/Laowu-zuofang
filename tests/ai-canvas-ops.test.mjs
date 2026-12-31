// 12-31 用户：AI 权限开到最大，画布里能手动做的老屋 Agent 和连上的 AI 工具都能做。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");
const OPS = ["delete_nodes", "disconnect", "duplicate_node", "set_text", "resize_node", "crop_image", "split_image", "upscale_image", "mask_edit", "multi_angle", "reverse_prompt", "retry", "continue_video", "save_asset", "download", "canvas_undo", "view"];

test("画布把节点工具栏的操作开放出来（每次渲染都是最新回调）", async () => {
    const bundle = await read("assets/index-B2KJ37fm.js");
    assert.match(bundle, /\(globalThis\.__lwCanvasOps=\{crop:Hh,split:Ml,upscale:jf,angle:wc,mask:Ev,retry:Tf,reverse:Mf,saveAsset:Nf,download:xc,remove:O=>\$l\(new Set\(O\)\),undo:Fs,redo:bc,/);
    // 这些就是工具栏按钮用的同一批函数
    assert.match(bundle, /onMaskEdit:O=>pe\(O\.id\),onCrop:O=>ae\(O\.id\),onSplit:O=>Oe\(O\.id\),onUpscale:O=>Qe\(O\.id\)/);
    assert.match(bundle, /onConfirm:O=>\{Hh\(gf,O\)\}/);
    assert.match(bundle, /onConfirm:O=>\{Ev\(yf,O\)\}/);
    assert.match(bundle, /onConfirm:O=>\{Ml\(vf,O\)\}/);
    assert.match(bundle, /onConfirm:O=>\{jf\(Iu,O\)\}/);
    assert.match(bundle, /onConfirm:O=>\{wc\(Ls,O\)\}/);
});

test("Agent 和 MCP 都有这 17 个操作，MCP 把是谁调用的传过去", async () => {
    const agent = await read("canvas-assistant.js");
    const mcp = await read("mcp-bridge.js");
    for (const name of OPS) {
        assert.ok(agent.includes(`{ name: "${name}"`), `Agent 没有 ${name}`);
        assert.ok(mcp.includes(`reuse("${name}"`), `MCP 没有 ${name}`);
        assert.ok(mcp.includes(`"${name}"`), name);
    }
    assert.match(mcp, /const r = await tools\(\)\.run\(name, args, \{ client, mcp: true \}\);/);
    assert.match(agent, /run: \(name, args, ctx\) => runTool\(\{ name, args: args \|\| \{\}, \.\.\.\(ctx \|\| \{\}\) \}, \{\}\)/);
});

test("会扣费的操作（局部修改、多角度、重新生成）跟 generate 一样先确认，开了自动执行就直接做", async () => {
    const agent = await read("canvas-assistant.js");
    const mcp = await read("mcp-bridge.js");
    assert.match(agent, /async function spendGate\(call, info\) \{\n    if \(autoRun \|\| call\.approved\)/);
    // 12-31 实测漏洞：MCP 请求没带工具名时曾直接放行。现在按 call.mcp 判断，确认框不在、不在 Agent 对话里都不做
    assert.match(agent, /if \(call\.mcp\) \{\n      const confirm = globalThis\.__lwMcpConfirm;\n      return confirm && \(await confirm\(call\.client, \[info\]\)\) \? "go" : "cancel";/);
    assert.match(agent, /if \(!currentReply\) return "cancel";/);
    assert.doesNotMatch(agent, /if \(!currentReply\) return "go";/);
    assert.match(agent, /action: \{ name: call\.name, args: call\.args \}/);
    assert.match(agent, /if \(card\.action\) \{\n      card\.state = "run";\n      runSpend\(card\.action\.name, card\.action\.args\)/);
    assert.match(mcp, /globalThis\.__lwMcpConfirm = \(client, cards\) => confirmGenerate\(client, cards\);/);
    assert.match(mcp, /globalThis\.__lwMcpAutoBar = \(client, cards\) => showAutoBar\(client, cards\);/);
    // 不扣费的操作不经过确认
    const free = agent.slice(agent.indexOf('case "crop_image": case "split_image"'), agent.indexOf('case "mask_edit": case "multi_angle"'));
    assert.doesNotMatch(free, /spendGate/);
});

test("局部修改的蒙版跟画布「局部编辑」一样：白色不透明，要改的地方透明，跟原图一样大", async () => {
    const agent = await read("canvas-assistant.js");
    const bundle = await read("assets/index-B2KJ37fm.js");
    assert.match(bundle, /n\.fillStyle="#fff",n\.fillRect\(0,0,t\.width,t\.height\)[^]*?o\.data\[i\]>0&&\(a\.data\[i\]=0\)/);
    const mask = agent.slice(agent.indexOf("async function maskFor"), agent.indexOf("async function spendGate"));
    assert.match(mask, /c\.width = w; c\.height = h;/);
    assert.match(mask, /g\.fillStyle = "#fff"; g\.fillRect\(0, 0, w, h\);/);
    assert.match(mask, /g\.globalCompositeOperation = "destination-out";/);
});

test("Agent 说明里写了能做哪些、更新记录有 v4.6，更新提示是 v4.6", async () => {
    const agent = await read("canvas-assistant.js");
    const html = await read("index.html");
    assert.match(agent, /画布上能手动做的你都能做/);
    assert.match(agent, /\n  v4\.6：老屋 Agent 和连上的 AI 工具能用画布上的所有操作/);
    const notes = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    assert.equal(notes.version, "v4.6");
    assert.ok(html.includes(`./assets/${notes.for}"`));
});
