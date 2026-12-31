// 12-31 排版节点（亚马逊主附图）：绘制函数、8 个模板、画布接入点、Agent / MCP 工具、AI 直接生成开关。
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import { activeSlots, assignSlots, fitBox, gradientLine, inch, inchList, productBox, renderLayout, resolve, topColor, wrapLines } from "../compose-render.js";
import { COMPOSE_TEMPLATES, newLayout, templateById } from "../compose-templates.js";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");

// 假图：w×h，fill(x,y) 返回 [r,g,b,a]
const pixels = (w, h, fill) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(fill(x, y), (y * w + x) * 4);
    return d;
};

test("尺寸只出英寸：数字加 \"，写了 cm / mm 的换算成英寸", () => {
    assert.equal(inch("15.9"), '15.9"');
    assert.equal(inch(12), '12"');
    assert.equal(inch('7.30"'), '7.3"');
    assert.equal(inch("12 in"), '12"');
    assert.equal(inch("30.5cm"), '12"');
    assert.equal(inch("18.5 厘米"), '7.3"');
    assert.equal(inch("89mm"), '3.5"');
    assert.equal(inch(""), "");
    assert.equal(inch("abc"), "");
    assert.equal(inchList(["12", "7.3", "3.5"]), '12" × 7.3" × 3.5"');
    assert.equal(inchList("6x7.3x7.9"), '6" × 7.3" × 7.9"');
});

test("产品边框：透明图按 alpha > 8，白底图按不是近白（min<235 或饱和度>14），只量不改像素", () => {
    // 透明图，产品在 (10..19, 5..14)，周围 alpha 0，边上一圈 alpha 6 的噪点不算
    const t = pixels(40, 30, (x, y) => (x >= 10 && x < 20 && y >= 5 && y < 15 ? [200, 50, 50, 255] : y === 0 ? [0, 0, 0, 6] : [0, 0, 0, 0]));
    const before = t.slice();
    assert.deepEqual(productBox(t, 40, 30), { x0: 10, y0: 5, x1: 20, y1: 15, transparent: true });
    assert.deepEqual(t, before, "不改像素");
    // 白底图：纯白 + 近白（240）都算背景；淡蓝（饱和度 > 14）算产品
    const w = pixels(40, 30, (x, y) => (x >= 3 && x < 8 && y >= 20 && y < 25 ? [225, 235, 250, 255] : x > 30 ? [240, 240, 240, 255] : [255, 255, 255, 255]));
    assert.deepEqual(productBox(w, 40, 30), { x0: 3, y0: 20, x1: 8, y1: 25, transparent: false });
    assert.equal(productBox(pixels(4, 4, () => [255, 255, 255, 255]), 4, 4), null);
    assert.equal(topColor(pixels(4, 10, (x, y) => (y < 2 ? [228, 220, 209, 255] : [0, 0, 0, 255])), 4, 10, 0.2), "rgb(228,220,209)");
});

test("crop 的计算：contain 等比居中，cover 铺满；CSS 120deg 渐变方向", () => {
    assert.deepEqual(fitBox({ x0: 0, y0: 0, x1: 100, y1: 200 }, { x: 0, y: 0, w: 400, h: 400 }), { x: 100, y: 0, w: 200, h: 400, s: 2 });
    const c = fitBox({ x0: 0, y0: 0, x1: 100, y1: 200 }, { x: 0, y: 0, w: 400, h: 400 }, "cover");
    assert.equal(c.w, 400); assert.equal(c.h, 800); assert.equal(c.y, -200);
    const [x0, y0, x1, y1] = gradientLine({ x: 0, y: 0, w: 1600, h: 380 }, 120);
    assert.ok(x1 > x0 && y1 > y0, "从左上到右下");
    assert.ok(Math.abs((x0 + x1) / 2 - 800) < 1e-6 && Math.abs((y0 + y1) / 2 - 190) < 1e-6);
});

test("自动换行：英文按空格、中文按字、\\n 手动换行", () => {
    const m = (t) => t.length * 10;
    assert.deepEqual(wrapLines("Keep Everything\nOrganized", 1000, m), ["Keep Everything", "Organized"]);
    assert.deepEqual(wrapLines("one two three four", 90, m), ["one two", "three", "four"]);
    assert.deepEqual(wrapLines("收纳盒防滑设计", 30, m), ["收纳盒", "防滑设", "计"]);
});

test("槽位：手动指定优先，其余按连线顺序；尺寸图的卡片槽位跟着卡片张数", () => {
    const slots = [{ key: "a" }, { key: "b" }, { key: "c" }];
    assert.deepEqual(assignSlots(slots, {}, ["n1", "n2"]), { a: "n1", b: "n2" });
    assert.deepEqual(assignSlots(slots, { b: "n1" }, ["n1", "n2", "n3"]), { b: "n1", a: "n2", c: "n3" });
    assert.deepEqual(assignSlots(slots, { a: "gone" }, ["n1"]), { a: "n1" }, "指定的节点断开了就回到自动");
    const dims = templateById("dimensions");
    const L = newLayout("dimensions");
    assert.deepEqual(activeSlots(dims, L).map((s) => s.key), ["set", "card1", "card2", "card3"]);
    L.text.cards.push({ label: "X", dims: [] });
    assert.equal(activeSlots(dims, L).length, 5);
});

test("8 个模板都是声明式配置：每个元素类型渲染器都认识，槽位、默认字齐全，坐标按 1600", () => {
    assert.deepEqual(COMPOSE_TEMPLATES.map((t) => t.name), ["白底主图", "尺寸图", "全图 + 居中标题", "全图 + 左上标题", "卖点 + 细节图", "多场景 2×2", "前后对比", "材质卖点"]);
    const known = ["bg", "rect", "gradient", "image", "headline", "pill", "dimV", "dimH", "arrow", "cards", "grid", "details", "band"];
    for (const t of COMPOSE_TEMPLATES) {
        assert.ok(t.slots.length && t.hint, t.id);
        for (const el of t.elements) assert.ok(known.includes(el.t), `${t.id} ${el.t}`);
        for (const el of t.elements.filter((e) => e.slot)) assert.ok(t.slots.some((s) => s.key === el.slot), `${t.id} 槽位 ${el.slot}`);
        const L = newLayout(t.id);
        assert.equal(L.size, 1600);
        assert.equal(L.format, "jpg");
        assert.deepEqual(L.overrides, {}, "第二期拖动预留");
    }
    const dims = templateById("dimensions");
    assert.deepEqual(dims.elements.find((e) => e.t === "image").box, [210, 230, 700, 1110]);
    assert.equal(dims.elements.find((e) => e.t === "headline").size, 80);
    const multi = templateById("multi-scene").elements.find((e) => e.t === "grid");
    assert.deepEqual([multi.x, multi.y, multi.w, multi.h, multi.dx, multi.dy, multi.radius], [40, 180, 750, 690, 770, 710, 26]);
    assert.deepEqual(templateById("main").elements[1].box, [80, 80, 1440, 1440], "产品高度约 90%（1440）");
    assert.equal(resolve("$accent", { theme: {} }), "#4f8a8b");
    assert.equal(resolve("$dark", { theme: {} }), "#3b6f70");
    assert.equal(resolve("$ink", { theme: { ink: "#000" } }), "#000");
    assert.equal(resolve("$tags.1", { text: { tags: ["a", "b"] } }), "b");
    // 默认字里没有 cm
    for (const t of COMPOSE_TEMPLATES) assert.doesNotMatch(JSON.stringify(t.defaults), /cm|厘米/);
});

// 记录调用的假 ctx，跑通 8 个模板（有图、缺图两种）
function fakeCtx() {
    const calls = [];
    const g = { addColorStop() {} };
    return new Proxy({ calls, letterSpacing: "0px" }, {
        get(t, k) {
            if (k in t) return t[k];
            if (k === "measureText") return (s) => ({ width: String(s).length * 20 });
            if (k === "createLinearGradient") return () => g;
            return (...args) => { calls.push([k, ...args]); };
        },
        set(t, k, v) { t[k] = v; return true; },
    });
}
test("渲染器把 8 个模板都画得出来；缺图画灰框写缺哪张；尺寸图贴着产品画尺寸线、只写英寸", () => {
    const img = { source: {}, width: 1000, height: 2000, box: { x0: 100, y0: 200, x1: 900, y1: 1800 }, topColor: "rgb(1,2,3)" };
    for (const t of COMPOSE_TEMPLATES) {
        const L = newLayout(t.id);
        const full = Object.fromEntries(t.slots.map((s) => [s.key, img]));
        const ctx = fakeCtx();
        renderLayout(ctx, L, full, t, 1600);
        assert.ok(ctx.calls.some((c) => c[0] === "drawImage"), `${t.id} 有图`);
        assert.ok(!ctx.calls.some((c) => c[0] === "fillText" && /缺图/.test(c[1])), `${t.id} 不缺图`);
        const empty = fakeCtx();
        renderLayout(empty, L, {}, t, 800);
        assert.ok(empty.calls.some((c) => c[0] === "fillText" && /^缺图：/.test(c[1])), `${t.id} 缺图提示`);
        assert.deepEqual(empty.calls.find((c) => c[0] === "setTransform"), ["setTransform", 0.5, 0, 0, 0.5, 0, 0], "预览按 800 缩放");
    }
    const ctx = fakeCtx();
    const dims = templateById("dimensions");
    const placed = renderLayout(ctx, newLayout("dimensions"), { set: img, card1: img, card2: img, card3: img }, dims);
    // 产品边框 800×1600 放进 700×1110：高度顶满
    assert.equal(Math.round(placed.set.h), 1110);
    const texts = ctx.calls.filter((c) => c[0] === "fillText").map((c) => c[1]);
    for (const s of ['15.9"', 'W 12"  ·  D 7.3"', '12" × 7.3" × 3.5"', "Large ×1", "Product Dimensions"]) assert.ok(texts.includes(s), s);
    assert.ok(!texts.some((s) => /cm/.test(s)));
    // 竖尺寸线在产品左边 46px
    const v = ctx.calls.find((c) => c[0] === "fillRect" && c[3] === 3 && Math.round(c[4]) === 1110);
    assert.equal(Math.round(v[1]), Math.round(placed.set.x - 46));
});

test("网页接入：脚本、字体、打包文件里的菜单项 / 预览 canvas / 不当生成节点 / 不弹生成栏 / createLayout", async () => {
    const html = await read("index.html");
    const bundle = await read("assets/index-B2KJ37fm.js");
    const node = await read("compose-node.js");
    assert.match(html, /<script type="module" src="\.\/compose-node\.js\?v=20261231-compose-02"><\/script>/);
    assert.match(node, /compose-render\.js\?v=20261231-compose-02/);
    assert.match(node, /compose-templates\.js\?v=20261231-compose-02/);
    for (const w of [500, 600, 700]) assert.ok((await stat(new URL(`../fonts/montserrat-${w}.woff2`, import.meta.url))).size > 10000);
    assert.match(await read("fonts/Montserrat-OFL.txt"), /SIL Open Font License/);
    assert.match(node, /font-family:"LW Montserrat"/);
    assert.match(bundle, /if\(e\.node\.metadata\?\.lwLayout\)return y\.jsx\("div",\{className:"lw-compose-body",children:y\.jsx\("canvas",\{"data-lw-compose-preview":e\.node\.id\}\)\}\)/);
    assert.match(bundle, /function vI\(e\)\{return e\.metadata\?\.lwLayout\?!1:/);
    assert.match(bundle, /showPanel:_n===O\.id&&!Ye&&!O\.metadata\?\.lwLayout&&/);
    assert.match(bundle, /label:"\\u6392\\u7248",onClick:\(\)=>t\("layout"\)/);
    assert.match(bundle, /title:"\\u6392\\u7248",color:"var\(--lw-compose-accent\)",onClick:\(\)=>t\("layout"\)/);
    assert.match(bundle, /if\(vt\(null\),O==="layout"\)\{const Q=Lu\(Ne\.Image,"\\u6392\\u7248"/);
    assert.match(bundle, /O==="layout"\?c1\("compose-node",Ge\)/);
    assert.match(bundle, /createLayout:\(pos,meta\)=>\{/);
    assert.match(bundle, /disconnect:\(from,to\)=>\{/);
    // 读图：先拿 blob，读不到走自己的图片代理，canvas 不会被污染
    assert.match(node, /\/api\/apimart-image\?url=/);
    assert.match(node, /\/api\/tudou-image\?url=/);
    assert.match(node, /createImageBitmap\(blob\)/);
    assert.match(node, /canvas\.toBlob\(r, png \? "image\/png" : "image\/jpeg", 0\.92\)/);
    // 面板里的按键不交给画布（打字时按删除不会删节点）
    assert.match(node, /for \(const ev of \["pointerdown", "mousedown", "wheel", "keydown"/);
    assert.match(node, /上游图片有更新，可以重新导出/);
    // 服务器照常放行 fonts/
    const server = await read("local-preview-server.mjs");
    assert.match(server, /"\.woff2": "font\/woff2"/);
    assert.doesNotMatch(server.match(/if \(\/\^\(\?:\\\.\|node_modules[^\n]+/)[0], /fonts/);
});

test("Agent / MCP：create_layout / update_layout / export_layout，排版节点不能 generate；说明和更新记录都写了", async () => {
    const agent = await read("canvas-assistant.js");
    const mcp = await read("mcp-bridge.js");
    for (const name of ["create_layout", "update_layout", "export_layout"]) {
        assert.ok(agent.includes(`{ name: "${name}"`), name);
        assert.ok(mcp.includes(`reuse("${name}"`), name);
    }
    assert.match(mcp, /\["create_node", "update_node", "connect", "capture_frame", "create_layout", "update_layout", "export_layout", [^\]]*\]\.includes\(name\)/);
    assert.match(agent, /是排版节点，不用生成，用 export_layout 导出/);
    assert.match(agent, /if \(md\.lwLayout\) return `- \$\{nodeLabel\(n\)\}：排版/);
    assert.match(agent, /· 做亚马逊主附图/);
    assert.match(agent, /\n  v4\.5：新增「排版」节点/);
    assert.match(agent, /只用英寸，不出现 cm/);
});

test("AI 直接生成（12-31 用户要求）：确认框能勾「以后直接生成」，Agent「自动执行」会记住，两边共用一个开关，底部提示能改回", async () => {
    const agent = await read("canvas-assistant.js");
    const mcp = await read("mcp-bridge.js");
    for (const src of [agent, mcp]) assert.match(src, /const AUTO_KEY = "lw-ai-auto-generate";/);
    assert.match(agent, /let autoRun = \(\(\) => \{ try \{ return localStorage\.getItem\(AUTO_KEY\) === "1"/);
    assert.match(agent, /if \(act === "auto"\) \{ setAutoRun\(!autoRun\);/);
    assert.match(mcp, /以后直接生成，不用再问我/);
    assert.match(mcp, /const ok = auto \|\| await confirmGenerate\(client, cards\);/);
    assert.match(mcp, /改回每次确认/);
    assert.match(mcp, /if \(ok && mask\.querySelector\("\.always"\)\?\.checked\) setAuto\(true\)/);
});
