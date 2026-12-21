import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
    GRSAI_ORIGIN,
    GRSAI_SITE_MODELS,
    grsaiImagePrice,
    fetchGrsaiAccountCredits,
    fetchGrsaiApiKeyCredits,
    grsaiImageRequestSpec,
    parseGrsaiTask,
    runGrsaiImageGeneration,
} from "../grsai-api.js";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");

test("builds asynchronous Nano Banana Pro request with shared canvas parameters", () => {
    const spec = grsaiImageRequestSpec({ model: "nano-banana-pro", size: "16:9", quality: "4k" }, "make a poster", ["https://imgbb.com/ref.png"]);
    assert.equal(spec.endpoint, "/v1/api/generate");
    assert.deepEqual(spec.body, {
        model: "nano-banana-pro",
        prompt: "make a poster",
        images: ["https://imgbb.com/ref.png"],
        aspectRatio: "16:9",
        replyType: "async",
        imageSize: "4K",
    });
});

test("routes Nano Banana Pro explicitly; 2.1 is no longer offered (2026-12-10)", () => {
    assert.deepEqual(GRSAI_SITE_MODELS, ["nano-banana-pro", "gpt-image-2.6"]);
    for (const quality of ["1k", "2k", "4k"]) {
        for (const size of ["auto", "1:1", "1:4", "4:1", "1:8", "8:1"]) {
            const config = { model: "grsai::nano-banana-pro", quality, size };
            const spec = grsaiImageRequestSpec(config, " draw ", ["https://example.com/ref.png"]);
            assert.equal(spec.endpoint, "/v1/api/generate");
            assert.equal(spec.body.model, "nano-banana-pro");
            assert.equal(spec.body.aspectRatio, size);
            assert.equal(spec.body.imageSize, quality.toUpperCase());
        }
    }
    assert.throws(() => grsaiImageRequestSpec({ model: "grsai::nano-banana-2.1" }, "draw"), /不支持/);
    assert.equal(grsaiImagePrice({ model: "nano-banana-pro" }), 0.18);
    assert.equal(grsaiImagePrice({ model: "gpt-image-2-vip" }), 0.26);
    assert.throws(() => grsaiImageRequestSpec({ model: "unknown-model" }, "draw"), /不支持/);
});

test("maps GPT Image VIP ratio and resolution to pixel size", () => {
    const spec = grsaiImageRequestSpec({ model: "default::gpt-image-2-vip", size: "16:9", quality: "4k" }, "draw it");
    assert.equal(spec.body.model, "gpt-image-2-vip");
    assert.equal(spec.body.aspectRatio, "3840x2160");
    assert.equal(spec.body.replyType, "async");
    assert.equal(spec.body.imageSize, undefined);
});

test("parses async result states and polls until success", async () => {
    assert.deepEqual(parseGrsaiTask({ data: { id: "task-1", status: "running" } }), { status: "pending", taskId: "task-1", progress: undefined });
    assert.deepEqual(parseGrsaiTask({ data: { id: "task-1", status: "violation", message: "blocked" } }), { status: "failed", taskId: "task-1", error: "blocked" });
    const calls = [];
    const urls = await runGrsaiImageGeneration(
        { baseUrl: GRSAI_ORIGIN, apiKey: "sk-test", model: "nano-banana-pro", size: "1:1", quality: "1k" },
        "draw it",
        [],
        {
            sleep: async () => {},
            fetchImpl: async (url, init) => {
                calls.push({ url, init });
                const payload = calls.length === 1
                    ? { data: { id: "task-1", status: "running" } }
                    : { data: { id: "task-1", status: "succeeded", results: [{ url: "https://cdn.example/result.png" }] } };
                return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
            },
        },
    );
    assert.deepEqual(urls, ["https://cdn.example/result.png"]);
    assert.equal(calls[0].url, `${GRSAI_ORIGIN}/v1/api/generate`);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(JSON.parse(calls[0].init.body).model, "nano-banana-pro");
    assert.equal(calls.filter(call => call.init.method === "POST").length, 1);
    assert.equal(calls[1].url, `${GRSAI_ORIGIN}/v1/api/result?id=task-1`);
    assert.equal(calls[1].init.method, "GET");
});

test("uses the documented API Key and account credit endpoints", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, init, body: JSON.parse(init.body) });
        return new Response(JSON.stringify({ success: true, data: { credits: 1234 } }), { status: 200 });
    };
    assert.equal(await fetchGrsaiApiKeyCredits({ baseUrl: GRSAI_ORIGIN, apiKey: "sk-test" }, { fetchImpl }), 1234);
    assert.equal(await fetchGrsaiAccountCredits({ baseUrl: GRSAI_ORIGIN, apiKey: "sk-test" }, "account-token", { fetchImpl }), 1234);
    assert.equal(calls[0].url, `${GRSAI_ORIGIN}/client/openapi/getAPIKeyCredits`);
    assert.deepEqual(calls[0].body, { apiKey: "sk-test" });
    assert.equal(calls[1].url, `${GRSAI_ORIGIN}/client/openapi/getCredits`);
    assert.deepEqual(calls[1].body, { token: "account-token" });
});

test("bundle keeps Grsai generation, balance, and settings branches", () => {
    assert.match(bundle, /isGrsaiSite\(K\).*fetchGrsaiApiKeyCredits/);
    assert.match(bundle, /isGrsaiSite\(le\).*fetchGrsaiAccountCredits/);
    assert.match(bundle, /\["gpt-image-2","gpt-image-2-vip","gpt-image-2\.6"\]/);
    assert.match(bundle, /s&&\(n==="nano-banana-pro"\|\|n==="nano-banana-2\.1"\|\|n==="gpt-image-2\.6"\)\?grsaiImagePrice\(e\)/);
    assert.match(bundle, /s&&\(n==="gpt-image-2"\|\|n==="gpt-image-2-vip"\)\?\.26/);
    assert.match(bundle, /pr\(t\)==="gpt-image-2-vip"\?"gpt-image-2"/);
    assert.match(bundle, /fetchGrsaiApiKeyCredits\(K\).*De\(le\/1e4\)/);
    assert.match(bundle, /fetchGrsaiAccountCredits\(le,K\).*Rt\(Mt\/1e4\)/);
    assert.match(bundle, /K=\(N\.grsaiTotalBalanceToken\|\|""\)\.trim\(\)/);
    assert.doesNotMatch(bundle, /totalBalanceToken|totalBalanceUserId/);
});

test("Grsai GPT image 2.6 sends Flare or Sunburst with a pixel size and the chosen quality", () => {
    const config = (patch) => ({ model: "grsai::gpt-image-2.6", quality: "2k", size: "16:9", ...patch });
    const flare = grsaiImageRequestSpec(config({ gptImageQuality: "xhigh" }), " draw ", []);
    assert.equal(flare.endpoint, "/v1/api/generate");
    assert.deepEqual(flare.body, { model: "gpt-image-2.6-flare", prompt: "draw", images: [], aspectRatio: "2048x1152", replyType: "async", quality: "high" });
    const sunburst = grsaiImageRequestSpec(config({ quality: "4k", size: "3:4", tudouGpt25Variant: "sunburst", gptImageQuality: "max" }), "edit", ["https://example.com/ref.png"]);
    assert.deepEqual(sunburst.body, { model: "gpt-image-2.6-sunburst", prompt: "edit", images: ["https://example.com/ref.png"], aspectRatio: "2448x3264", replyType: "async", quality: "high" });
    assert.equal(grsaiImageRequestSpec(config({ gptImageQuality: "low" }), "x").body.quality, "low");
    assert.equal(grsaiImageRequestSpec(config({ size: "auto", gptImageQuality: "ultra" }), "x").body.aspectRatio, "auto");
    assert.equal(grsaiImageRequestSpec(config({ gptImageQuality: "ultra" }), "x").body.quality, "auto");
    // 2,600 / 2,800 credits per call at any resolution or quality (10,000 credits = ¥1).
    for (const quality of ["1k", "2k", "4k"]) {
        assert.equal(grsaiImagePrice(config({ quality })), 0.26);
        assert.equal(grsaiImagePrice(config({ quality, tudouGpt25Variant: "sunburst", gptImageQuality: "max" })), 0.28);
    }
});

test("Grsai GPT image 2.6 has a catalog price per variant and resolution and is open to users", async () => {
    const { priceCatalog } = await import("../account/catalog.js");
    const { isAdminOnlyModel } = await import("../account/relay.js");
    const rows = priceCatalog().filter((r) => r.channel === "grsai" && r.model.startsWith("gpt-image-2.6"));
    assert.deepEqual(rows.map(({ label, model, spec, cost }) => ({ label, model, spec, cost })), [
        ...["1k", "2k", "4k"].map((spec) => ({ label: "GPT Image 2.6 · Flare", model: "gpt-image-2.6-flare", spec, cost: 0.26 })),
        ...["1k", "2k", "4k"].map((spec) => ({ label: "GPT Image 2.6 · Sunburst", model: "gpt-image-2.6-sunburst", spec, cost: 0.28 })),
    ]);
    // Same names as Mart's official models, which stay admin-only.
    assert.equal(isAdminOnlyModel("grsai", "gpt-image-2.6-flare"), false);
    assert.equal(isAdminOnlyModel("apimart", "gpt-image-2.6-flare"), true);
});

test("Grsai GPT image 2.6 shows its variant and six qualities in the canvas", () => {
    assert.match(bundle, /isGrsaiGpt26=pr\(t\.model\)==="gpt-image-2\.6"&&isGrsaiSite\(u\)/);
    assert.match(bundle, /isGrsaiGpt26\?grsaiGptQuality\(t\):tudouQuality\(t\)/);
    assert.match(bundle, /isGrsaiGpt26\?y\.jsxs\(y\.Fragment,\{children:\[y\.jsx\(n\$,\{value:tudouGpt25Variant\(t\),items:APIMART_GPT25_VARIANT_OPTIONS,[^]*?onChange:C=>a\(e\.id,\{tudouGpt25Variant:C\}\)\}\),y\.jsx\(n\$,\{value:w,items:GRSAI_GPT26_QUALITY_OPTIONS,/);
    assert.match(bundle, /gptQualityOptions=isGrsaiGpt26\?GRSAI_GPT26_QUALITY_OPTIONS:GPT_IMAGE_QUALITY_OPTIONS/);
    assert.ok(bundle.includes(`GRSAI_GPT26_QUALITY_OPTIONS=[{value:"auto",label:"Auto"},{value:"low",label:"Low"},{value:"medium",label:"Medium"},{value:"high",label:"High"}]`));
});

test("Grsai GPT image 2.6 is charged by the resolution its pixel size belongs to", async () => {
    const { describeRequest } = await import("../account/describe.js");
    const { lwSellPrice } = await import("../account-pricing.js");
    const target = new URL(`${GRSAI_ORIGIN}/v1/api/generate`);
    const ratios = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "5:4", "4:5", "21:9", "9:21", "1:3", "3:1", "2:1", "1:2"];
    for (const size of ratios) for (const quality of ["1k", "2k", "4k"]) {
        const { body } = grsaiImageRequestSpec({ model: "grsai::gpt-image-2.6", size, quality, gptImageQuality: "high" }, "x");
        // 1:3 and 3:1 have one size for both 2K and 4K, so they cost 2K.
        const expected = quality === "4k" && (size === "1:3" || size === "3:1") ? "2k" : quality;
        assert.equal(describeRequest(target, body).spec, `${expected}/high`, `${size} ${quality}`);
    }
    const auto = grsaiImageRequestSpec({ model: "grsai::gpt-image-2.6", size: "auto", quality: "4k", tudouGpt25Variant: "sunburst" }, "x").body;
    assert.deepEqual(describeRequest(target, auto), { model: "gpt-image-2.6-sunburst", spec: "1k/auto", count: 1 });
    // Ratio names (RunningHub) and Grsai Nano Banana keep their old specs.
    assert.equal(describeRequest(target, { model: "nano-banana-pro", aspectRatio: "16:9", imageSize: "2K" }).spec, "2k");
    assert.equal(describeRequest(target, { model: "rh", aspectRatio: "16:9" }).spec, "");
    const prices = [["1k", 0.3], ["2k", 0.4], ["4k", 0.5]].map(([spec, price]) => ({ channel: "grsai", model: "gpt-image-2.6-flare", spec, price }));
    const sell = (patch) => lwSellPrice({ model: "grsai::gpt-image-2.6", size: "16:9", ...patch }, { provider: "grsai" }, prices);
    assert.equal(sell({ quality: "1k" }), 0.3);
    assert.equal(sell({ quality: "2k", gptImageQuality: "high" }), 0.4);
    assert.equal(sell({ quality: "4k" }), 0.5);
    assert.equal(sell({ quality: "4k", size: "auto" }), 0.3);
});

test("Grsai balances are CNY (¥) and admin balance chips convert USD channels to ¥ via fx rate", async () => {
    const { CHANNELS } = await import("../account/channels.js");
    assert.equal(CHANNELS.find((c) => c.id === "grsai")?.unit, "¥");
    assert.equal(CHANNELS.find((c) => c.id === "apimart")?.unit, "$");
    const ui = await readFile(new URL("../account-ui.js", import.meta.url), "utf8");
    const fnStart = ui.indexOf('const FX_STORAGE_KEY = "vinsen-canvas-price-fx-rate";');
    const fnEnd = ui.indexOf("// A channel switched off", fnStart);
    assert.ok(fnStart !== -1 && fnEnd > fnStart);
    const makeHelpers = (stored) => new Function("localStorage", `${ui.slice(fnStart, fnEnd)}; return { siteBalanceText, siteBalanceHint };`)({
        getItem: (k) => (k === "vinsen-canvas-price-fx-rate" ? stored : null),
    });
    const def = makeHelpers(null);
    assert.equal(def.siteBalanceText({ id: "tudou", unit: "¥", balance: 0.00943 }), "¥0.01");
    assert.equal(def.siteBalanceText({ id: "apimart", unit: "$", balance: 18.32317 }), "¥122.77");
    assert.equal(def.siteBalanceText({ id: "grsai", unit: "¥", balance: 9.876 }), "¥9.88");
    assert.equal(def.siteBalanceHint({ id: "apimart", unit: "$", balance: 18.32317, detail: "账户余额" }), "原余额 $18.32（按汇率 6.7 折算） · 账户余额");
    assert.equal(def.siteBalanceHint({ id: "grsai", unit: "¥", balance: 9.876, detail: "98,760 积分" }), "98,760 积分");
    const custom = makeHelpers("7.2");
    assert.equal(custom.siteBalanceText({ id: "apimart", unit: "$", balance: 10 }), "¥72.00");
    const adminHtml = await readFile(new URL("../admin.html", import.meta.url), "utf8");
    const fmtLine = adminHtml.match(/const fxRate = .*?\n  const fmtBal = .*?;/);
    assert.ok(fmtLine);
    const adminFmt = new Function("localStorage", "fx", `${fmtLine[0]}; return fmtBal;`)({ getItem: () => null }, 6.7);
    assert.equal(adminFmt(18.32317, "$"), "¥122.77");
    assert.equal(adminFmt(9.876, "¥"), "¥9.88");
});
