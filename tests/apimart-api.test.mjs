import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
    apiMartFixedQuality,
    apiMartGptImageQuality,
    APIMART_BACKEND_MODEL,
    APIMART_IMAGE_MODELS,
    APIMART_NANO21_FIXED_BACKEND_MODEL,
    APIMART_NANO21_UPLOAD_MAX_BYTES,
    APIMART_GPT_FIXED_BACKEND_MODEL,
    APIMART_GPT_FIXED_QUALITY,
    APIMART_GPT_OFFICIAL_BACKEND_MODEL,
    APIMART_GPT26_DEFAULT_BACKEND_MODEL,
    APIMART_GPT26_SUNBURST_BACKEND_MODEL,
    APIMART_GPT26_FIXED_BACKEND_MODEL,
    APIMART_ORIGIN,
    APIMART_SITE_NAME,
    APIMART_TEXT_MODELS,
    APIMART_UPLOAD_MAX_BYTES,
    apiMartGptBackground,
    apiMartGptOutputFormat,
    apiMartImagePrice,
    apiMartImageRequestSpec,
    fetchApiMartTokenBalance,
    fetchApiMartUserBalance,
    prepareApiMartReferenceBlob,
    runApiMartImageGeneration,
    uploadApiMartReferenceBlob,
    validateApiMartNano21ReferenceBytes,
} from "../apimart-api.js";

// These tests cover the admin view, where GPT Image 2.6 "official" mode is available.
globalThis.__lwGptOfficial = true;

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");

function jsonResponse(payload, status = 200) {
    return new Response(JSON.stringify(payload), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

test("APIMart keeps the shared canvas name but requests the standard backend model", () => {
    assert.equal(APIMART_SITE_NAME, "Mart");
    const spec = apiMartImageRequestSpec(
        { model: "apimart::nano-banana-pro", size: "16:9", quality: "2k" },
        "draw a poster",
        ["https://cdn.example/reference.png"],
    );

    assert.equal(APIMART_BACKEND_MODEL, "gemini-3-pro-image-preview");
    assert.equal(spec.endpoint, "/images/generations");
    assert.deepEqual(spec.body, {
        model: "gemini-3-pro-image-preview",
        prompt: "draw a poster",
        size: "16:9",
        resolution: "2K",
        n: 1,
        response_format: "url",
        image_urls: ["https://cdn.example/reference.png"],
    });
    assert.throws(
        () => apiMartImageRequestSpec(
            { model: "nano-banana-pro", size: "1:1", quality: "1k" },
            "draw",
            Array.from({ length: 15 }, (_, index) => `https://cdn.example/${index}.png`),
        ),
        /最多支持 14 张参考图/,
    );
});

test("APIMart Nano Banana Pro uses the discounted displayed dollar prices", () => {
    for (const quality of ["auto", "1k", "2k"]) {
        assert.equal(apiMartImagePrice({ quality }), 0.02);
    }
    assert.equal(apiMartImagePrice({ quality: "4k" }), 0.03);
});

test("APIMart Nano Banana 2.1 uses only the Ext contract and remains distinct from Pro", () => {
    assert.deepEqual(APIMART_IMAGE_MODELS, ["nano-banana-2.1", "nano-banana-pro", "gpt-image-2.6"]);
    const references = ["https://cdn.example/reference.png", "data:image/png;base64,AQID"];
    const spec = apiMartImageRequestSpec({
        model: "apimart::nano-banana-2.1", size: "1920x1080", quality: "2k", count: "4",
        gptImageQuality: "high", apimartBackground: "transparent", apimartOutputFormat: "jpeg",
    }, "  edit the poster  ", references);
    assert.equal(APIMART_NANO21_FIXED_BACKEND_MODEL, "gemini-nano-banana-2.1-ext");
    assert.deepEqual(spec, {
        endpoint: "/images/generations",
        body: {
            model: "gemini-nano-banana-2.1-ext", prompt: "edit the poster", size: "16:9",
            resolution: "2K", n: 1, image_urls: references,
        },
    });
    const defaultSpec = apiMartImageRequestSpec({ model: "nano-banana-2.1" }, "draw");
    assert.equal(defaultSpec.body.size, "auto");
    assert.equal(defaultSpec.body.resolution, "1K");
    assert.equal("image_urls" in defaultSpec.body, false);
    for (const [size, expected] of [["16x9", "16:9"], ["1024x1024", "1:1"], ["4096x3072", "4:3"]]) {
        assert.equal(apiMartImageRequestSpec({ model: "nano-banana-2.1", size }, "draw").body.size, expected);
    }
    for (const [quality, price] of [["auto", 0.012], ["1k", 0.012], ["2k", 0.014], ["4k", 0.018]]) {
        assert.equal(apiMartImagePrice({ model: "apimart::nano-banana-2.1", quality }), price);
    }
    assert.equal(apiMartImagePrice({ model: "nano-banana-pro", quality: "1k" }), 0.02);
    assert.equal(apiMartImagePrice({ model: "nano-banana-pro", quality: "2k" }), 0.02);
    assert.equal(apiMartImagePrice({ model: "nano-banana-pro", quality: "4k" }), 0.03);
});

test("APIMart Nano Banana 2.1 rejects unsupported inputs before submission", () => {
    const config = { model: "nano-banana-2.1", apiKey: "test-key" };
    for (const size of ["2:1", "9:21", "2048x1024", "1200x700", "0x1080", "custom"]) {
        assert.throws(() => apiMartImageRequestSpec({ ...config, size }, "draw"), /不支持尺寸比例/);
    }
    assert.throws(() => apiMartImageRequestSpec({ ...config, quality: "8k" }, "draw"), /不支持分辨率/);
    assert.throws(() => apiMartImageRequestSpec(config, "  "), /请输入提示词/);
    for (const reference of ["blob:local", "file:///tmp/image.png", "AQID", "data:image/png;base64,", null]) {
        assert.throws(() => apiMartImageRequestSpec(config, "draw", [reference]), /参考图必须/);
    }
    assert.throws(() => apiMartImageRequestSpec(config, "draw", Array(15).fill("https://cdn.example/r.png")), /本应用.*最多可选择 14/);
    assert.doesNotThrow(() => validateApiMartNano21ReferenceBytes(config, [20_000_000, 20_000_000, 10_000_000]));
    assert.throws(() => validateApiMartNano21ReferenceBytes(config, [20_000_000, 20_000_000, 10_000_001]), /总大小不能超过 50 MB/);
    assert.throws(() => validateApiMartNano21ReferenceBytes(config, [NaN]), /大小无效/);
    assert.doesNotThrow(() => validateApiMartNano21ReferenceBytes({ model: "nano-banana-pro" }, [60_000_000]));
});

test("APIMart Nano Banana 2.1 reuses one submission and returns all asynchronous result URLs", async () => {
    const calls = [];
    const responses = [
        { data: [{ task_id: "nano-21-task", status: "pending" }] },
        { data: { id: "internal-record", status: "processing", progress: 60 } },
        { data: { status: "completed", result: { images: [{ url: ["https://cdn.example/one.png", "https://cdn.example/two.png"] }] } } },
    ];
    let clock = 0;
    const urls = await runApiMartImageGeneration({ model: "apimart::nano-banana-2.1", apiKey: "test-key", quality: "4k" }, "draw", [], {
        fetchImpl: async (url, init) => {
            calls.push({ url: String(url), init });
            return jsonResponse(responses.shift());
        },
        sleep: async () => {}, now: () => (clock += 1000),
    });
    assert.deepEqual(urls, ["https://cdn.example/one.png", "https://cdn.example/two.png"]);
    assert.equal(calls.filter(({ init }) => init.method === "POST").length, 1);
    assert.deepEqual(JSON.parse(calls[0].init.body), {
        model: "gemini-nano-banana-2.1-ext", prompt: "draw", size: "auto", resolution: "4K", n: 1,
    });
    assert.deepEqual(calls.slice(1).map(({ url }) => url), Array(2).fill(`${APIMART_ORIGIN}/v1/tasks/nano-21-task?language=zh`));
});

test("APIMart Nano Banana 2.1 compresses above decimal 20 MB and exposes prepared upload sizes", async () => {
    const original = { size: APIMART_NANO21_UPLOAD_MAX_BYTES + 1, type: "image/png" };
    assert.ok(original.size < APIMART_UPLOAD_MAX_BYTES);
    const compressed = new Blob([Uint8Array.from([1, 2, 3])], { type: "image/webp" });
    let prepared;
    const uploaded = await uploadApiMartReferenceBlob({ model: "nano-banana-2.1", apiKey: "test-key" }, original, {
        decodeImage: async () => ({ image: {}, width: 4096, height: 4096, dispose() {} }),
        encodeImage: async () => compressed,
        onPrepared: (blob) => { prepared = blob; },
        fetchImpl: async (url, init) => {
            assert.equal(init.body.get("file").size, compressed.size);
            return jsonResponse({ data: { url: "https://cdn.example/upload.webp" } });
        },
    });
    assert.equal(uploaded, "https://cdn.example/upload.webp");
    assert.equal(prepared, compressed);
    assert.equal(original.size, APIMART_NANO21_UPLOAD_MAX_BYTES + 1);
});

test("APIMart GPT Image 2 uses fixed mode without quality and official mode for auto and quality tiers", () => {
    const fixed = apiMartImageRequestSpec(
        {
            model: "apimart::gpt-image-2",
            size: "16:9",
            quality: "2k",
            gptImageQuality: APIMART_GPT_FIXED_QUALITY,
        },
        "draw a product photo",
        ["https://cdn.example/reference.png"],
    );
    assert.deepEqual(fixed.body, {
        model: APIMART_GPT_FIXED_BACKEND_MODEL,
        prompt: "draw a product photo",
        size: "16:9",
        resolution: "2k",
        n: 1,
        image_urls: ["https://cdn.example/reference.png"],
    });
    assert.equal("quality" in fixed.body, false);

    for (const quality of ["auto", "low", "medium", "high"]) {
        const official = apiMartImageRequestSpec(
            {
                model: "gpt-image-2",
                size: "5:4",
                quality: "4k",
                gptImageQuality: quality,
            },
            "draw it",
        );
        assert.equal(official.body.model, APIMART_GPT_OFFICIAL_BACKEND_MODEL);
        assert.equal(official.body.quality, quality);
        assert.equal(official.body.resolution, "4k");
        assert.equal(official.body.output_format, "png");
        assert.equal(official.body.background, "auto");
    }

    const transparent = apiMartImageRequestSpec(
        {
            model: "gpt-image-2",
            size: "16:9",
            quality: "2k",
            gptImageQuality: "medium",
            apimartOutputFormat: "jpeg",
            apimartBackground: "transparent",
        },
        "separate the elements",
    );
    assert.equal(transparent.body.output_format, "png");
    assert.equal(transparent.body.background, "transparent");
    assert.equal(apiMartGptOutputFormat({ apimartOutputFormat: "webp", apimartBackground: "transparent" }), "webp");
    assert.equal(apiMartGptBackground({ apimartBackground: "opaque" }), "opaque");

    assert.equal(apiMartImagePrice({ model: "gpt-image-2", quality: "1k", gptImageQuality: "fixed" }), 0.0085);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2", quality: "2k", gptImageQuality: "fixed" }), 0.014);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2", quality: "4k", gptImageQuality: "fixed" }), 0.021);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2", size: "1:1", quality: "2k", gptImageQuality: "low" }), null);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2", size: "16:9", quality: "2k", gptImageQuality: "medium" }), null);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2", size: "auto", quality: "4k", gptImageQuality: "high" }), null);
});

test("APIMart GPT Image 2.6 sends the selected backend variant with its extended quality tiers", () => {
    for (const quality of ["auto", "low", "medium", "high", "xhigh", "max"]) {
        const spec = apiMartImageRequestSpec(
            {
                model: "gpt-image-2.6",
                size: "16:9",
                quality: "2k",
                gptImageQuality: quality,
            },
            "draw it",
        );
        assert.equal(spec.body.model, APIMART_GPT26_DEFAULT_BACKEND_MODEL);
        assert.equal(spec.body.quality, quality);
        assert.equal(spec.body.resolution, "2k");
    }
    const sunburst = apiMartImageRequestSpec(
        { model: "gpt-image-2.6", apimartGpt25Variant: "sunburst", quality: "2k", gptImageQuality: "xhigh" },
        "edit it",
    );
    assert.equal(sunburst.body.model, APIMART_GPT26_SUNBURST_BACKEND_MODEL);
});

test("APIMart GPT Image 2.6 fixed mode uses ext with the selected version and fixed price", () => {
    const spec = apiMartImageRequestSpec(
        {
            model: "gpt-image-2.6",
            apimartGpt25Variant: "sunburst",
            gptImageQuality: "fixed",
            quality: "2k",
            size: "auto",
        },
        "edit it",
    );
    assert.equal(spec.body.model, APIMART_GPT26_FIXED_BACKEND_MODEL);
    assert.equal(spec.body.version, "sunburst");
    assert.equal(spec.body.resolution, "2k");
    assert.equal(spec.body.size, "auto");
    assert.equal("quality" in spec.body, false);
    assert.equal("output_format" in spec.body, false);
    assert.equal("background" in spec.body, false);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2.6", gptImageQuality: "fixed", quality: "1k" }), 0.0085);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2.6", gptImageQuality: "fixed", quality: "2k" }), 0.03);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2.6", gptImageQuality: "fixed", quality: "4k" }), 0.04);
    assert.equal(apiMartImagePrice({ model: "gpt-image-2.6", gptImageQuality: "high", quality: "2k" }), null);
});

test("APIMart submits once and always polls the original task id", async () => {
    const calls = [];
    const responses = [
        { data: [{ task_id: "task-original", status: "pending" }] },
        { data: { id: "internal-record", status: "processing" } },
        {
            data: {
                id: "another-record",
                status: "completed",
                result: { images: [{ url: ["https://cdn.example/result.png"] }] },
            },
        },
    ];
    let clock = 0;
    const urls = await runApiMartImageGeneration(
        {
            baseUrl: APIMART_ORIGIN,
            apiKey: "apimart-key",
            model: "nano-banana-pro",
            size: "1:1",
            quality: "4k",
        },
        "draw it",
        [],
        {
            fetchImpl: async (url, init) => {
                calls.push({ url: String(url), init });
                return jsonResponse(responses.shift());
            },
            sleep: async () => {},
            now: () => (clock += 1_000),
        },
    );

    assert.deepEqual(urls, ["https://cdn.example/result.png"]);
    assert.equal(calls.filter(({ init }) => init.method === "POST").length, 1);
    assert.equal(calls[0].url, `${APIMART_ORIGIN}/v1/images/generations`);
    assert.deepEqual(JSON.parse(calls[0].init.body), {
        model: "gemini-3-pro-image-preview",
        prompt: "draw it",
        size: "1:1",
        resolution: "4K",
        n: 1,
        response_format: "url",
    });
    assert.equal(calls[1].url, `${APIMART_ORIGIN}/v1/tasks/task-original?language=zh`);
    assert.equal(calls[2].url, `${APIMART_ORIGIN}/v1/tasks/task-original?language=zh`);
});

test("APIMart upload keeps small originals and compresses only an oversized request copy", async () => {
    const small = new Blob([Uint8Array.from([1, 2, 3])], { type: "image/png" });
    assert.equal(await prepareApiMartReferenceBlob(small), small);

    const original = { size: APIMART_UPLOAD_MAX_BYTES + 1, type: "image/png" };
    const compressed = new Blob([Uint8Array.from([1, 2])], { type: "image/webp" });
    const prepared = await prepareApiMartReferenceBlob(original, {
        decodeImage: async () => ({ image: {}, width: 4096, height: 4096, dispose() {} }),
        encodeImage: async () => compressed,
    });
    assert.equal(prepared, compressed);
    assert.equal(original.size, APIMART_UPLOAD_MAX_BYTES + 1);

    const calls = [];
    const uploadedUrl = await uploadApiMartReferenceBlob(
        { baseUrl: APIMART_ORIGIN, apiKey: "apimart-key" },
        small,
        {
            fetchImpl: async (url, init) => {
                calls.push({ url: String(url), init });
                return jsonResponse({ data: { url: "https://cdn.example/upload.png" } });
            },
        },
    );
    assert.equal(uploadedUrl, "https://cdn.example/upload.png");
    assert.equal(calls[0].url, `${APIMART_ORIGIN}/v1/uploads/images`);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers.Authorization, "Bearer apimart-key");
    assert.deepEqual(Array.from(calls[0].init.body.keys()), ["file"]);
});

test("APIMart token and user balances use their documented endpoints", async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url: String(url), init });
        return jsonResponse({ data: { remain_balance: calls.length === 1 ? 12.34 : 56.78 } });
    };

    assert.equal(await fetchApiMartTokenBalance(
        { baseUrl: APIMART_ORIGIN, apiKey: "apimart-key" },
        { fetchImpl },
    ), 12.34);
    assert.equal(await fetchApiMartUserBalance(
        { baseUrl: APIMART_ORIGIN, apiKey: "apimart-key" },
        { fetchImpl },
    ), 56.78);
    assert.equal(calls[0].url, `${APIMART_ORIGIN}/v1/balance`);
    assert.equal(calls[1].url, `${APIMART_ORIGIN}/v1/user/balance`);
    assert.equal(calls[0].init.headers.Authorization, "Bearer apimart-key");
});

test("compiled app keeps APIMart isolated from the existing sites", () => {
    assert.match(bundle, /provider:"apimart",models:APIMART_SITE_MODELS/);
    assert.match(
        bundle,
        /e\?\.provider==="apimart"\?"apimart":e\?\.provider==="wandapi"\?"wandapi":""/,
        "APIMart must survive provider normalization",
    );
    assert.match(bundle, /apiKey:u\?\.apiKey\|\|"",apiKeys:u\?\.apiKeys,activeKeyId:u\?\.activeKeyId,apiFormat:"openai",provider:"apimart"/);
    assert.match(bundle, /isApiMartSite\(r\).*runApiMartImageGeneration\(r,t,\[\]/);
    assert.match(bundle, /isApiMartSite\(a\).*apiMartReferenceSource/);
    assert.match(bundle, /u=isApiMartSite\(e\)\|\|isApiMartSite\(r\).*u\?apiMartImagePrice\(e\)/);
    assert.match(bundle, /isApiMartSite\(K\).*fetchApiMartTokenBalance\(K\)/);
    assert.match(bundle, /isApiMartSite\(le\).*fetchApiMartUserBalance\(le\)/);
    assert.deepEqual(APIMART_TEXT_MODELS, ["gemini-3.8-flash", "gemini-4-hydrogen", "gemini-4-argon", "gpt-6.2-sol", "deepseek-v4.1-flash"]);
});

test("APIMart settings share multi-key controls without a billing panel", () => {
    assert.match(bundle, /onClick:addSiteKey,children:"\\u6DFB\\u52A0\\u5BC6\\u94A5"/);
    assert.match(bundle, /onClick:deleteSiteKey,children:"\\u5220\\u9664"/);
    assert.match(bundle, /children:siteKeys\.map/);
    assert.doesNotMatch(bundle, /g\?\.provider==="apimart"\?\[/);
    assert.doesNotMatch(bundle, /Nano Banana Pro \\u56FA\\u5B9A\\u6263\\u8D39/);
    assert.doesNotMatch(bundle, /api-billing-panel|children:"密钥计费组"/, "no site has a billing-group panel");
    assert.doesNotMatch(
        bundle,
        /g\?\.provider==="apimart"\|\|g\?\.provider==="grsai"/,
        "APIMart must not share the Grsai account-balance credential form",
    );
});

test("APIMart GPT Image 2 exposes isolated fixed and official controls", () => {
    // Users only get "fixed"; account-ui adds "official" to this shared list for admins.
    assert.match(bundle, /APIMART_GPT_MODE_OPTIONS=\(globalThis\.__lwGptModeOptions=\[\{value:"fixed",label:"固定"\}\]\)/);
    assert.match(bundle, /APIMART_GPT25_VARIANT_OPTIONS=\[\{value:"flare",label:"Flare"\},\{value:"sunburst",label:"Sunburst"\}\]/);
    assert.match(bundle, /APIMART_GPT_OFFICIAL_QUALITY_OPTIONS=\[\{value:"auto",label:"Auto"\},\.\.\.GPT_IMAGE_QUALITY_OPTIONS\]/);
    assert.match(bundle, /APIMART_GPT_OUTPUT_FORMAT_OPTIONS=\[\{value:"png",label:"PNG"\},\{value:"jpeg",label:"JPEG"\},\{value:"webp",label:"WebP"\}\]/);
    assert.match(bundle, /APIMART_GPT_BACKGROUND_OPTIONS=\[\{value:"auto",label:"自动"\},\{value:"opaque",label:"不透明"\},\{value:"transparent",label:"透明"\}\]/);
    assert.match(bundle, /\(!e\?\.model&&!e\?\.imageModel\|\|pr\(e\?\.model\|\|e\?\.imageModel\)==="gpt-image-2\.6"\?\["fixed","auto","low","medium","high","xhigh","max"\]:\["fixed","low","medium","high"\]\)\.includes\(r\)/);
    assert.match(bundle, /isApiMartGptImageConfig\?y\.jsxs\(y\.Fragment/);
    assert.match(bundle, /\(apiMartModeValue==="official"\)\?y\.jsxs\(y\.Fragment/);
    assert.match(bundle, /options:APIMART_GPT_OUTPUT_FORMAT_OPTIONS\.map/);
    assert.match(bundle, /apiMartBackgroundValue==="transparent"&&\$\.value==="jpeg"\?\{disabled:!0\}/);
    assert.match(bundle, /\$==="transparent"&&apiMartOutputValue==="jpeg"\?\{apimartOutputFormat:"png"\}/);
    assert.match(bundle, /gptImageQuality:"fixed"/);
    assert.match(bundle, /hideCredits=isApiMartGptImageModel&&apiMartModeValue!=="fixed"/);
    assert.match(bundle, /isApiMartGptImageModel&&apiMartModeValue==="official"&&"is-apimart-official"/);
    assert.match(bundle, /value:apiMartModeValue,items:APIMART_GPT_MODE_OPTIONS/);
    assert.match(bundle, /value:apiMart25VariantValue,items:APIMART_GPT25_VARIANT_OPTIONS/);
    assert.match(bundle, /widthClass:"w-\[72px\]"/);
    assert.match(bundle, /value:apiMartOutputValue,items:apiMartOutputOptions/);
    assert.match(bundle, /value:apiMartBackgroundValue,items:APIMART_GPT_BACKGROUND_OPTIONS/);
    assert.match(bundle, /disabled:!!g\.disabled,title:g\.title/);
    assert.match(bundle, /s\?null:n==null\?y\.jsx\("span"/);
    const modeOptions = bundle.match(/APIMART_GPT_MODE_OPTIONS=\(globalThis\.__lwGptModeOptions=(\[[^\]]+\])/)?.[1] || "";
    assert.doesNotMatch(modeOptions, /value:"auto"/);
});

test("APIMart official output settings survive generation, retry, and project restore", () => {
    assert.match(bundle, /function X0\([^)]*\).*apimartOutputFormat:t\.apimartOutputFormat,apimartBackground:t\.apimartBackground/);
    assert.match(bundle, /normalizeImageModelParams\(e\).*apimartGpt25Variant:u/);
    assert.match(bundle, /imageModelParamsFromConfig\(e\).*apimartGpt25Variant:e\.apimartGpt25Variant/);
    for (const functionName of ["Q0", "vke", "cPe"]) {
        const start = bundle.indexOf(`function ${functionName}(`);
        assert.notEqual(start, -1, `${functionName} must exist`);
        const body = bundle.slice(start, start + 1800);
        assert.match(body, /apimartOutputFormat:t\??\.metadata\?\.apimartOutputFormat\|\|e\.apimartOutputFormat\|\|an\.apimartOutputFormat/);
        assert.match(body, /apimartBackground:t\??\.metadata\?\.apimartBackground\|\|e\.apimartBackground\|\|an\.apimartBackground/);
        assert.match(body, /apimartGpt25Variant:t\??\.metadata\?\.apimartGpt25Variant\|\|e\.apimartGpt25Variant\|\|an\.apimartGpt25Variant/);
    }
    assert.match(bundle, /projectImageModelParams\(e\).*apimartOutputFormat:t\.apimartOutputFormat,apimartBackground:t\.apimartBackground/);
});

test("Mart GPT 2.6 fixed mode sends the chosen quality (auto sends none) without changing the price", () => {
    const fixed = (apimartFixedQuality) => ({ model: "apimart::gpt-image-2.6", gptImageQuality: "fixed", quality: "2k", size: "1:1", apimartFixedQuality });
    for (const q of ["low", "medium", "high", "xhigh", "max"]) {
        const spec = apiMartImageRequestSpec(fixed(q), "draw");
        assert.equal(spec.body.model, "gpt-image-2.6-ext");
        assert.equal(spec.body.quality, q);
        assert.equal(apiMartImagePrice(fixed(q)), 0.03);
    }
    for (const q of [undefined, "auto", "ultra"]) {
        assert.equal(apiMartFixedQuality(fixed(q)), "auto");
        assert.equal("quality" in apiMartImageRequestSpec(fixed(q), "draw").body, false);
    }
    // Regular users are forced to fixed mode and still get their quality.
    const user = apiMartImageRequestSpec({ ...fixed("high"), gptImageQuality: "max", allowOfficial: false }, "draw");
    assert.equal(user.body.model, "gpt-image-2.6-ext");
    assert.equal(user.body.quality, "high");
});

test("Mart GPT 2.6 fixed mode shows a quality picker in the node toolbar and settings, kept with the node", () => {
    assert.match(bundle, /isApiMartGpt25&&apiMartModeValue==="fixed"\?y\.jsx\(n\$,\{value:apiMartFixedQuality\(t\),items:GPT_IMAGE_25_QUALITY_OPTIONS,[^}]*\}\),widthClass:"w-\[68px\]",onOpenChange:f,onChange:C=>a\(e\.id,\{apimartFixedQuality:C\}\)\}\)/);
    assert.match(bundle, /isApiMartGpt25&&apiMartModeValue==="fixed"\?y\.jsx\(ur\.Item,\{label:"\\u8D28\\u91CF"[^]*?value:apiMartFixedQuality\(a\),options:GPT_IMAGE_25_QUALITY_OPTIONS,onChange:\$=>h\(\{apimartFixedQuality:\$\}\)/);
    assert.match(bundle, /apimartGpt25Variant:"flare",apimartFixedQuality:"auto"/);
    assert.match(bundle, /apimartGpt25Variant:u,apimartFixedQuality:apiMartFixedQuality\(e\)/);
    assert.equal((bundle.match(/apimartGpt25Variant:/g) || []).length, (bundle.match(/apimartFixedQuality:/g) || []).length);
    // Official 2.6 keeps Auto / XHigh / Max when params are normalized, as 2.5 did.
    assert.match(bundle, /pr\(e\?\.model\|\|e\?\.imageModel\)==="gpt-image-2\.6"\?\["fixed","auto","low","medium","high","xhigh","max"\]/);
});

test("GPT Image 2.6 official mode is admin-only", () => {
    const config = { provider: "apimart", model: "apimart::gpt-image-2.6", gptImageQuality: "high" };
    assert.equal(apiMartGptImageQuality(config), "high");
    globalThis.__lwGptOfficial = false;
    try {
        assert.equal(apiMartGptImageQuality(config), "fixed");
        assert.equal(apiMartGptImageQuality({ ...config, allowOfficial: true }), "high");
    } finally {
        globalThis.__lwGptOfficial = true;
    }
});
