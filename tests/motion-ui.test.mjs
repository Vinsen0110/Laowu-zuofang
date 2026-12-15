// 2026-12-15 (v1.9): ideas taken from LiquidGlass-Vue and rewritten in our own style (none of its code):
// "thinking" / "generating" show three orbs that melt together, segmented switches (admin tabs, canvas settings)
// get a slider that glides over and can be dragged, numbers roll, buttons / switches / menus bounce.
// The frosted / liquid glass panels were tried and dropped: the canvas panels keep their old solid look.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("no glass: the canvas panels keep their old solid look", async () => {
    const theme = await read("theme.css");
    assert.doesNotMatch(theme, /--lw-glass|lw-liquid|磨砂玻璃/);
    const html = await read("index.html");
    assert.doesNotMatch(html, /liquid-glass\.js/);
});

test("orbs: the node shows them while generating, in the node's own colour, with the goo filter on the page", async () => {
    const bundle = await read("assets/index-B2KJ37fm.js");
    const start = bundle.indexOf("function uX({theme:e,accent:t,progress:n,stage:r})");
    const body = bundle.slice(start, bundle.indexOf("function dX(", start));
    assert.match(body, /y\.jsxs\("div",\{className:"lw-orbs is-lg","aria-hidden":"true",style:\{"--orb":o\},children:\[y\.jsx\("i",\{\}\),y\.jsx\("i",\{\}\),y\.jsx\("i",\{\}\)\]\}\)/);
    assert.doesNotMatch(body, /animate-spin/);
    assert.match(body, /"\\u751F\\u6210\\u4E2D"/, "the 生成中 label is still there");

    const theme = await read("theme.css");
    assert.match(theme, /\.lw-orbs \{ --orb: var\(--lw-brand-blue-500\);[^}]*filter: url\(#lw-goo\); \}/);
    assert.match(theme, /\.lw-orbs\.is-lg \{ font-size: 18px; filter: url\(#lw-goo-lg\); \}/);
    assert.match(theme, /@media \(prefers-reduced-motion: reduce\) \{\n  \.lw-orbs i \{ animation: none; \}/);

    const polish = await read("canvas-polish.js");
    assert.match(polish, /goo\("lw-goo", 2\.2, -7\)\}\$\{goo\("lw-goo-lg", 4\.4, -7\)/);
    assert.match(polish, /function start\(\) \{\n  addOrbFilters\(\);/);
});

test("orbs: the Agent's 思考中 step uses them, and the old dots only show while nothing else is running", async () => {
    const js = await read("canvas-assistant.js");
    assert.match(js, /const stepHtml = \(s\) => s\.think && s\.state === "run" \? `<li class="is-think">\$\{ORBS\}/);
    assert.match(js, /const think = step\(`\$\{active\.name\} 思考中`, undefined, true\);/);
    assert.match(js, /\$\{m\.pending && !m\.steps\?\.some\(\(s\) => s\.state === "run"\) \? `<span class="lw-as-typing" role="status" aria-label="思考中">\$\{ORBS\}<\/span>` : ""\}/);
    assert.match(js, /\.lw-as \.lw-orbs\{--orb:var\(--as-accent\)\}/);
    assert.doesNotMatch(js, /\.lw-as-typing i\{|lw-as-blink/, "the old dot styles would also hit the orbs");
});

test("glide: wired on the admin tabs, drawer tabs and filters, and on the canvas settings", async () => {
    const admin = await read("admin.html");
    assert.match(admin, /<script src="\.\/motion\.js\?v=20261215-glass-01"><\/script>/);
    assert.match(admin, /lwGlide\.attach\(app\.querySelector\("\.tabs"\), \{ items: ":scope > \.tab", active: "\.is-on", key: "tabs" \}\);/);
    assert.match(admin, /lwGlide\.attach\(app\.querySelector\("\.dr-tabs"\), \{ items: ":scope > button", active: "\.is-on", key: "drawer-tabs" \}\);/);
    assert.match(admin, /app\.querySelectorAll\("\.seg"\)\.forEach\(\(box\) => lwGlide\.attach\(box,/);
    assert.match(admin, /set\("codes", String\(s\.unusedCodes \?\? 0\), "badge", "未使用的兑换码"\);\n    glideAll\(\);/);
    assert.match(admin, /\.tabs\.has-glide::before\{border-radius:999px;background:#14171f;/);
    assert.match(admin, /\.tabs\.is-glide-drag \.tab\.is-glide-near\{color:#fff\}/, "the tab under a dragged dark slider turns white");

    const polish = await read("canvas-polish.js");
    assert.match(polish, /lwGlide\.attach\(nav, \{ items: ":scope > button", active: "\.lw-bg-nav-active-bg", key: "cfg-nav", axis: "auto" \}\);/);
    assert.match(polish, /lwGlide\.attach\(box, \{ items: ":scope > button", active: '\[aria-pressed="true"\]'/);
    assert.match(polish, /renderEmpty\(\); glideSettings\(\);/);
    const theme = await read("theme.css");
    assert.match(theme, /\.laowu-config-nav\.has-glide > button\.lw-bg-nav-active-bg \{ background-color: transparent; \}/);
    assert.match(theme, /\.dark \.laowu-config-nav\.has-glide > button\.lw-bg-nav-active-bg \{ background: transparent !important; \}/, "dark mode paints the old highlight with !important");
});

// A tiny stand-in for the DOM: enough for motion.js to measure, follow a change and handle a drag.
function fakePage() {
    const listeners = {};
    const observers = [];
    const head = { children: [], appendChild(el) { this.children.push(el); } };
    const classes = (initial = []) => {
        const set = new Set(initial);
        return { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c), toggle: (c, on) => (on ?? !set.has(c)) ? set.add(c) : set.delete(c), has: (c) => set.has(c) };
    };
    const el = (props) => {
        const node = {
            ...props, isConnected: true, children: [], clicks: 0,
            classList: classes(props.cls), handlers: {},
            style: { vars: {}, setProperty(k, v) { this.vars[k] = v; } },
            matches(sel) { return sel.startsWith(".") && this.classList.contains(sel.slice(1)); },
            contains(other) { return other === this || this.children.includes(other); },
            getAttribute() { return null; },
            addEventListener(type, fn) { this.handlers[type] = fn; },
            querySelectorAll() { return this.children; },
            click() { this.clicks++; },
        };
        return node;
    };
    const box = el({ offsetLeft: 0, offsetTop: 0, offsetWidth: 300, offsetHeight: 40 });
    box.children = [0, 1, 2].map((i) => el({ offsetLeft: 4 + i * 100, offsetTop: 4, offsetWidth: 90, offsetHeight: 32, cls: i === 0 ? ["is-on"] : [] }));
    const context = {
        document: { getElementById: () => null, createElement: () => ({}), head },
        MutationObserver: class { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} },
        addEventListener: (type, fn) => { (listeners[type] ||= new Set()).add(fn); },
        removeEventListener: (type, fn) => listeners[type]?.delete(fn),
        setTimeout,
    };
    context.window = context;
    const fire = (type, e) => [...(listeners[type] || [])].forEach((fn) => fn(e));
    const changed = (target) => observers.forEach((o) => o.fn([{ target }]));
    return { context, box, head, fire, changed };
}

test("motion.js lwGlide: puts the slider under the selected item, follows a change, and a drag picks the nearest item", async () => {
    const page = fakePage();
    vm.runInNewContext(await read("motion.js"), page.context);
    const { box } = page;
    const [a, b, c] = box.children;
    page.context.lwGlide.attach(box, { items: ":scope > button", active: ".is-on", key: "t" });
    assert.equal(page.head.children.length, 1, "the shared slider styles are added once");
    assert.ok(box.classList.contains("glide-box"), "the bar is the positioning reference before anything is measured");
    assert.ok(box.classList.contains("has-glide"));
    assert.deepEqual(box.style.vars, { "--glide-x": "4px", "--glide-y": "4px", "--glide-w": "90px", "--glide-h": "32px" });

    // the page selects another item itself: the slider follows
    a.classList.remove("is-on"); b.classList.add("is-on");
    page.changed(b);
    assert.equal(box.style.vars["--glide-x"], "104px");

    // drag the selected item (b) to the right, past c's middle: c gets clicked
    box.handlers.pointerdown({ button: 0, pointerType: "mouse", target: b, clientX: 150 });
    page.fire("pointermove", { clientX: 153, preventDefault() {} });
    assert.equal(box.classList.contains("is-glide-drag"), false, "a 3px wobble is still a click");
    page.fire("pointermove", { clientX: 245, preventDefault() {} });
    assert.ok(box.classList.contains("is-glide-drag"));
    assert.equal(box.style.vars["--glide-x"], "199px", "the slider follows the pointer (104 + 95)");
    assert.ok(c.classList.contains("is-glide-near"));
    page.fire("pointerup", {});
    assert.equal(box.style.vars["--glide-x"], "204px", "on release it springs onto the item it will pick");
    // the browser's own click after the drag is swallowed
    let stopped = false;
    page.fire("click", { preventDefault() {}, stopPropagation() { stopped = true; } });
    assert.ok(stopped);
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(c.clicks, 1, "the picked item is clicked, so the page's own logic runs");
    assert.equal(b.clicks, 0);
    assert.equal(c.classList.contains("is-glide-near"), false);
});

test("v1.9 notes: version bumped, bundle reloads so users get the update, no supplier names", async () => {
    const html = await read("index.html");
    const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    assert.equal(block.version, "v1.9");
    assert.equal(block.for, "index-B2KJ37fm.js?v=20261215-glass-01");
    assert.match(block.items.join(""), /小光球[\s\S]*滚到新值[\s\S]*回弹/);
    assert.doesNotMatch(block.items.join(""), /玻璃/);
    assert.doesNotMatch(block.items.join(""), /土豆|tudou|apimart|mart|runninghub|grsai|LiquidGlass/i);
    assert.match(html, /<script src="\.\/motion\.js\?v=20261215-glass-01"><\/script>\n      <script src="\.\/account-ui\.js/, "loaded before the account corner, which rolls the balance");
    assert.match(html, /<script src="\.\/canvas-polish\.js\?v=20261215-glass-01"><\/script>/);
    assert.match(html, /canvas-assistant\.js\?v=20261215-glass-01/);
    assert.match(html, /theme\.css\?v=20261215-glass-01/);
});

test("motion.js lwRoll: a changed number rolls from its old digits and settles back to plain text", async () => {
    const head = { children: [], appendChild(el) { this.children.push(el); } };
    const context = {
        document: { getElementById: (id) => head.children.find((c) => c.id === id) || null, createElement: () => ({}), head },
        MutationObserver: class { observe() {} },
        addEventListener() {}, removeEventListener() {}, setTimeout,
        matchMedia: () => ({ matches: false }),
    };
    context.window = context;
    vm.runInNewContext(await read("motion.js"), context);
    const stacks = [];
    const el = {
        textContent: "¥45.74", dataset: {}, offsetWidth: 60,
        set innerHTML(html) {
            this.html = html;
            stacks.length = 0;
            for (const m of html.matchAll(/<lw-roll-stack data-to="(\d)" style="transform:translateY\(([-\d.]+)em\)">/g)) stacks.push({ to: m[1], from: Number(m[2]), dataset: { to: m[1] }, style: {} });
        },
        querySelectorAll: () => stacks,
    };
    context.lwRoll(el, "bal");
    assert.equal(el.html, undefined, "the first value is only remembered");
    context.lwRoll(el, "bal");
    assert.equal(el.html, undefined, "an unchanged value does not roll");

    el.textContent = "¥45.14";
    context.lwRoll(el, "bal");
    assert.match(el.html, /^<lw-roll-sr>¥45\.14<\/lw-roll-sr>/, "screen readers get the whole new number");
    assert.match(el.html, /<lw-roll-ch aria-hidden="true">¥<\/lw-roll-ch>/);
    assert.deepEqual(stacks.map((s) => [s.to, Math.round(s.from / -1.2) + 0]), [["4", 4], ["5", 5], ["1", 7], ["4", 4]], "each digit starts at its old value");
    assert.deepEqual(stacks.map((s) => s.style.transform), ["translateY(-4.8em)", "translateY(-6em)", "translateY(-1.2em)", "translateY(-4.8em)"], "then moves to the new one");
    el.textContent = "¥45.14¥0123456789…"; // what a real element reads while its columns are showing
    context.lwRoll(el, "bal");
    assert.equal(stacks.length, 4, "a redraw mid-roll uses the real value and does not restart");
    await new Promise((resolve) => setTimeout(resolve, 1150));
    assert.equal(el.textContent, "¥45.14", "plain text again once it settles");
    assert.equal(el.dataset.rollText, undefined);

    // more digits than before: aligned on the right, the new leading digit rolls up from 0
    el.textContent = "¥145.14";
    context.lwRoll(el, "bal");
    assert.deepEqual(stacks.map((s) => [s.to, Math.round(s.from / -1.2) + 0]), [["1", 0], ["4", 4], ["5", 5], ["1", 1], ["4", 4]]);
});

test("rolling numbers: the canvas balance and channel rows, the admin overview, channel balances and the user drawer", async () => {
    const acct = await read("account-ui.js");
    assert.match(acct, /<span class="lw-acct-bal" data-roll="acct-bal">\$\{esc\(money\(user\.balance\)\)\}<\/span>/);
    assert.match(acct, /<b data-roll="site:\$\{esc\(b\.id\)\}">\$\{esc\(siteBalanceText\(b\)\)\}<\/b>/);
    assert.match(acct, /if \(window\.lwRoll\) host\.querySelectorAll\("\[data-roll\]"\)\.forEach\(\(el\) => lwRoll\(el, el\.dataset\.roll\)\);/);
    const admin = await read("admin.html");
    for (const key of ["ov-usage", "ov-left", "ov-unused", "ov-users", "ov-usage-total", "ov-codes"]) assert.ok(admin.includes(`data-roll="${key}"`), key);
    assert.match(admin, /\$\{splitMoney\(topup, "¥", "is-hero", "ov-topup"\)\}/);
    assert.match(admin, /splitMoney\(u\.balance, "¥", "is-lg", `dr-bal:\$\{u\.id\}`\)/);
    assert.match(admin, /data-roll="ch:\$\{esc\(c\.id\)\}"/);
    assert.match(admin, /glideAll\(\);\n    rollAll\(\);/);
});

test("bounce: menus pop from their button, main buttons squash on press, switches stretch", async () => {
    const theme = await read("theme.css");
    assert.match(theme, /@keyframes lw-pop-in \{ from \{ opacity: 0; transform: scale\(\.9\) translateY\(-6px\); \}/);
    assert.match(theme, /\.lw-acct-panel\.lw-pop-in \{ transform-origin: calc\(100% - 22px\) 0; \}/);
    assert.match(theme, /html \.lw-gen-btn:not\(:disabled\):active,\nhtml \.lw-as \.lw-as-send:not\(:disabled\):active \{ scale: \.93;/);
    assert.match(theme, /\.lw-cfg-switch\.is-on:active::after \{ left: 14px; \}/);
    const layout = await read("canvas-layout.js");
    assert.match(layout, /if \(key === "menu"\) \{ setMenu\(!menuOpen\); return; \}/, "a click while it fades out opens it again");
    assert.match(layout, /menuTimer = setTimeout\(\(\) => \{ ui\.menu\.hidden = true; ui\.menu\.classList\.remove\("lw-pop-out"\); \}, 140\);/);
    const acct = await read("account-ui.js");
    assert.match(acct, /const justOpened = open && !wasOpen;/, "redraws while open do not replay the pop");
    const admin = await read("admin.html");
    assert.match(admin, /button\.primary:active:not\(:disabled\),button\.dark:active:not\(:disabled\)\{transform:none;scale:\.95;/);
    assert.match(admin, /<label class="check-field is-switch"><input name="enabled" type="checkbox" \$\{c\.enabled === false \? "" : "checked"\}><i class="sw" aria-hidden="true"><\/i>/);
    assert.match(admin, /const still = document\.getElementById\("qa-combo-drop"\) \? " is-still" : "";/, "typing in the box does not replay the pop");
    assert.match(admin, /\.combo-drop\.is-still\{animation:none\}/);
});
