import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

// 2026-12-17: in a window narrower than the video toolbar (the app's browser pane, a tablet) the panel cannot
// grow, and the last buttons slid under 生成 — Kling's 时长 arrow, Seedance / HappyWan / MAGI's whole 有声 switch.
// The panel script now squeezes the row one step at a time until it fits.
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf('var panelSelector = ".canvas-generation-panel";', html.indexOf("var minWidth = 660;") - 400);
const panelScript = html.slice(start, html.indexOf("</script>", start));

function sourceFunction(name) {
    const head = `var ${name} = function`;
    const at = panelScript.indexOf(head);
    assert.ok(at >= 0, name);
    let depth = 0;
    for (let i = panelScript.indexOf("{", at); i < panelScript.length; i++) {
        if (panelScript[i] === "{") depth++;
        if (panelScript[i] === "}" && --depth === 0) return panelScript.slice(at + head.length - "function".length, i + 1);
    }
    throw new Error(name);
}

// A row whose overflow shrinks by a fixed amount per squeeze step.
function toolbarHarness({ natural, saved = { tight: 70, compact: 180, squeeze: 300, wrap: 10000 }, room = 514 }) {
    const attributes = new Map();
    const controls = { clientWidth: room };
    Object.defineProperty(controls, "scrollWidth", {
        get: () => natural - (saved[attributes.get("data-lw-fit")] || 0),
    });
    const toolbar = {
        firstElementChild: controls,
        lastElementChild: {},
        hasAttribute: key => attributes.has(key),
        removeAttribute: key => attributes.delete(key),
        setAttribute: (key, value) => attributes.set(key, value),
    };
    const panel = { querySelector: selector => (selector === ".canvas-generation-toolbar" ? toolbar : null) };
    const context = vm.createContext({ toolbarFitLevels: ["tight", "compact", "squeeze", "wrap"] });
    const clear = vm.runInContext(`(${sourceFunction("clearToolbarFit")})`, context);
    const fit = vm.runInContext(`(${sourceFunction("fitToolbar")})`, context);
    return { level: () => attributes.get("data-lw-fit") || "", run: () => fit(clear(panel)), attributes };
}

test("a row that fits keeps its normal look", () => {
    const app = toolbarHarness({ natural: 500 });
    app.run();
    assert.equal(app.level(), "");
});

test("the row squeezes only as far as it needs to", () => {
    const kling = toolbarHarness({ natural: 530 });                 // Kling 480p 6s: 16px over
    kling.run();
    assert.equal(kling.level(), "tight");
    const seedance = toolbarHarness({ natural: 514 + 147 });        // Seedance 2.5 Flash, worst case
    seedance.run();
    assert.equal(seedance.level(), "compact");
    const longer = toolbarHarness({ natural: 514 + 250 });
    longer.run();
    assert.equal(longer.level(), "squeeze");
    const widest = toolbarHarness({ natural: 514 + 400 });
    widest.run();
    assert.equal(widest.level(), "wrap", "a row that still does not fit goes onto two lines, never under 生成");
});

test("a wider window measures the full-size row again and drops the squeeze", () => {
    const narrow = toolbarHarness({ natural: 600 });
    narrow.run();
    assert.equal(narrow.level(), "compact");
    const wider = toolbarHarness({ natural: 600, room: 700 });
    wider.attributes.set("data-lw-fit", "compact");
    wider.run();
    assert.equal(wider.level(), "", "clearToolbarFit runs before measuring, so a wide window shows the normal row");
});

test("the full-size row is measured before the panel width, then squeezed", () => {
    assert.match(panelScript, /var toolbarFitLevels = \["tight", "compact", "squeeze", "wrap"\];/);
    assert.match(html, /\.canvas-generation-toolbar\[data-lw-fit="wrap"\] \{\s*height: auto !important;\s*min-height: 3rem;\s*\}\s*\.canvas-generation-toolbar\[data-lw-fit="wrap"\] > div:first-child \{\s*flex-wrap: wrap !important;\s*row-gap: 2px !important;\s*\}/);
    assert.match(panelScript, /syncPanelObservation\(element\);\s*var toolbar = clearToolbarFit\(element\);\s*updateAutoWidth\(element\);\s*fitToolbar\(toolbar\);/);
    // The toolbar observer must not watch data-lw-fit, or squeezing would schedule itself forever.
    assert.match(panelScript, /attributeFilter: \["class", "title", "style", "hidden"\]/);
});

test("squeeze steps: tighter spacing, then no arrows, then a shortened model name", () => {
    assert.match(html, /\.canvas-generation-toolbar\[data-lw-fit\] > div:first-child > \* \{\s*padding-left: 5px !important;\s*padding-right: 5px !important;\s*column-gap: 4px !important;\s*\}/);
    assert.match(html, /\.canvas-generation-toolbar\[data-lw-fit="compact"\] > div:first-child > \* > svg\.lucide-chevron-down,\s*\.canvas-generation-toolbar\[data-lw-fit="squeeze"\] > div:first-child > \* > svg\.lucide-chevron-down \{\s*display: none !important;\s*\}/);
    assert.match(html, /\.canvas-generation-toolbar\[data-lw-fit="squeeze"\] > div:first-child > \* \{\s*padding-left: 3px !important;\s*padding-right: 3px !important;\s*column-gap: 3px !important;\s*\}/);
    assert.match(html, /\.canvas-generation-toolbar\[data-lw-fit="squeeze"\] > div:first-child > \.canvas-model-select \{\s*flex: 0 1 auto !important;\s*min-width: 72px !important;\s*\}/);
});

// The cap is the window width in zoomed pixels: a panel at 47% zoom may be twice as wide as the window in its own
// pixels and still fit on screen. It was calc(100vw - 32px) in unzoomed pixels, which kept zoomed-out panels at 660.
test("the panel width cap follows the canvas zoom", () => {
    assert.match(html, /\.canvas-generation-panel \{[^}]*width: min\(var\(--canvas-panel-auto-width, 660px\), var\(--canvas-panel-max-width, calc\(100vw - 32px\)\)\) !important;[^}]*max-width: var\(--canvas-panel-max-width, calc\(100vw - 32px\)\) !important;/s);
    const properties = new Map();
    const panel = {
        dataset: {},
        querySelector: () => ({}),
        style: { getPropertyValue: key => properties.get(key) || "", setProperty: (key, value) => properties.set(key, value) },
    };
    let scale = 0.47;
    const context = vm.createContext({
        window: { innerWidth: 620 }, minWidth: 660,
        getMinimumWidth: () => 987,                       // GPT image 2.6 at full size
        getMetrics: () => ({ scaleX: scale }),
    });
    const update = vm.runInContext(`(${sourceFunction("updateAutoWidth")})`, context);
    update(panel);
    assert.equal(properties.get("--canvas-panel-max-width"), "1251px");   // (620 - 32) / 0.47
    assert.equal(properties.get("--canvas-panel-auto-width"), "987px");   // fits: no squeeze needed
    scale = 1;
    update(panel);
    assert.equal(properties.get("--canvas-panel-max-width"), "660px");    // never below the 660 floor
    assert.equal(properties.get("--canvas-panel-auto-width"), "660px");
});
