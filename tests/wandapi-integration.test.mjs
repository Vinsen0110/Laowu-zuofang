import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { saveChannel, savePrice } from "../account/channels.js";
import { openMemoryDatabase } from "../account/db.js";
import { relay } from "../account/relay.js";
import { adjustBalance, login, register, userFromSession } from "../account/service.js";
import {
    WANDAPI_IMAGE_MODELS,
    WANDAPI_ORIGIN,
    WANDAPI_SITE_ID,
    WANDAPI_SITE_MODELS,
    WANDAPI_SITE_NAME,
    WANDAPI_TEXT_MODELS,
    fetchWandApiAccount,
    isWandApiSite,
} from "../wandapi-api.js";

const bundle = await readFile(new URL("../assets/index-B2KJ37fm.js", import.meta.url), "utf8");
const assistant = await readFile(new URL("../canvas-assistant.js", import.meta.url), "utf8");
const accountUi = await readFile(new URL("../account-ui.js", import.meta.url), "utf8");

test("wandapi-api exports expected site metadata and model lists (no 3.8 Flash on Wand)", () => {
    assert.equal(WANDAPI_ORIGIN, "https://wandapi.ai");
    assert.equal(WANDAPI_SITE_ID, "wandapi");
    assert.equal(WANDAPI_SITE_NAME, "Wand");
    assert.deepEqual(WANDAPI_IMAGE_MODELS, []);
    assert.deepEqual(WANDAPI_TEXT_MODELS, ["gemini-4-hydrogen", "gemini-4-argon", "gpt-6.2-sol", "deepseek-flash"]);
    assert.deepEqual(WANDAPI_SITE_MODELS, ["gemini-4-hydrogen", "gemini-4-argon", "gpt-6.2-sol", "deepseek-flash"]);
    assert.equal(isWandApiSite({ provider: "wandapi" }), true);
    assert.equal(isWandApiSite({ baseUrl: "https://wandapi.ai/v1beta" }), true);
    assert.equal(isWandApiSite({ provider: "apimart", baseUrl: "https://api.apimart.ai" }), false);
});

test("fetchWandApiAccount queries /v1/usage with Bearer token and validates balance", async () => {
    const calls = [];
    const info = await fetchWandApiAccount(
        { apiKey: "sk-wand-test" },
        {
            fetchImpl: async (url, init) => {
                calls.push({ url: String(url), init });
                return new Response(JSON.stringify({
                    remaining: 131.4,
                    used: 69.6,
                    total: 201,
                    unit: "Credits",
                }), { status: 200, headers: { "Content-Type": "application/json" } });
            },
        },
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://wandapi.ai/v1/usage");
    assert.equal(calls[0].init.headers.Authorization, "Bearer sk-wand-test");
    assert.deepEqual(info, { remaining: 131.4, used: 69.6, total: 201, unit: "Credits" });

    await assert.rejects(
        fetchWandApiAccount({ apiKey: "" }),
        /请先填写 WandAPI API Key/,
    );
    await assert.rejects(
        fetchWandApiAccount(
            { apiKey: "sk-wand-test" },
            { fetchImpl: async () => new Response(JSON.stringify({ message: "invalid key" }), { status: 401 }) },
        ),
        /invalid key/,
    );
});

test("compiled bundle wires Mart as default global text site and account-ui hides Wand from canvas balances", () => {
    assert.match(bundle, /provider:"wandapi",models:WANDAPI_SITE_MODELS/);
    assert.match(bundle, /isTudouSite\(e\)\|\|isWandApiSite\(e\)\|\|isApiMartSite\(e\)\?wA\(e,"application\/json"\)/);
    assert.match(bundle, /orderSiteChannels\(siteConfig\.channels\|\|\[\]\)\.filter\(f=>siteImageModelNames\(f\.id\)\.length\)\.map/);
    assert.match(bundle, /textSite:\(\)=>textSiteChannel\(Xr\.getState\(\)\.config\)\?\.id\|\|APIMART_SITE_ID/);
    assert.match(accountUi, /wandapi:\s*"Wand"/);
    assert.match(accountUi, /b\.id\s*!==\s*"wandapi"/);
});

test("canvas-assistant excludes 3.8 Flash on Wand and defaults to Mart via global text site", () => {
    assert.match(assistant, /canvasApi\(\)\?\.textSite\?\.\(\)\s*===\s*"wandapi"\s*\?\s*"wandapi"\s*:\s*"apimart"/);
    assert.match(assistant, /agentSite\(\)\s*===\s*"wandapi"\s*\?\s*MODELS\.filter\(\(m\)\s*=>\s*m\.id\s*!==\s*"gemini-3\.8-flash"\)\s*:\s*MODELS/);
    assert.match(assistant, /https:\/\/wandapi\.ai/);
    assert.match(assistant, /deepseek-flash/);
    assert.match(assistant, /SUPPLIER\s*=.*wandapi/i);
});

test("relay allows Wand's 4 Agent endpoints for 0-balance users, rejects 3.8 Flash on Wand, and charges :streamGenerateContent", async () => {
    const db = await openMemoryDatabase();
    try {
        await saveChannel(db, { id: "wandapi", apiKey: "sk-wand-site" });
        await savePrice(db, { channel: "wandapi", model: "gemini-4-hydrogen", spec: "", price: "0.02" });
        await register(db, { email: "wand-user@test.com", password: "password123" });
        const { token } = await login(db, { email: "wand-user@test.com", password: "password123" });
        const user = await userFromSession(db, token);

        const seen = [];
        const okUpstream = async (target, init) => {
            seen.push({ target: String(target), auth: init.headers.get("authorization") });
            return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
        };
        const makeReq = (target, body) => new Request(
            `http://127.0.0.1:4173/api/account/relay?url=${encodeURIComponent(target)}`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: "Bearer lw-balance" },
                body: JSON.stringify(body),
            },
        );

        const freeCalls = [
            ["https://wandapi.ai/v1/responses", { model: "gpt-6.2-sol", input: [] }],
            ["https://wandapi.ai/v1/responses", { model: "deepseek-flash", input: [] }],
            ["https://wandapi.ai/v1beta/models/gemini-4-hydrogen:generateContent", { contents: [] }],
            ["https://wandapi.ai/v1beta/models/gemini-4-argon:generateContent", { contents: [] }],
        ];
        for (const [target, body] of freeCalls) {
            const res = await relay(db, user, makeReq(target, body), { fetchImpl: okUpstream });
            assert.equal(res.status, 200, target);
        }
        assert.equal(seen.length, 4);
        assert.ok(seen.every((s) => s.auth === "Bearer sk-wand-site"));

        // 3.8 Flash is removed from Wand: unpriced and rejected.
        await assert.rejects(
            relay(db, user, makeReq("https://wandapi.ai/v1beta/models/gemini-3.8-flash:generateContent", { contents: [] }), { fetchImpl: okUpstream }),
            /还没开放余额生成/,
        );

        // Canvas text node (:streamGenerateContent on gemini-4-hydrogen) requires balance and charges catalog price (¥0.02 = 20 milli).
        await assert.rejects(
            relay(db, user, makeReq("https://wandapi.ai/v1beta/models/gemini-4-hydrogen:streamGenerateContent?alt=sse", { contents: [] }), { fetchImpl: okUpstream }),
            /余额不足/,
        );
        await adjustBalance(db, user.id, 100, { kind: "admin", note: "test" });
        const paidRes = await relay(
            db,
            await userFromSession(db, token),
            makeReq("https://wandapi.ai/v1beta/models/gemini-4-hydrogen:streamGenerateContent?alt=sse", { contents: [] }),
            {
                fetchImpl: async () => new Response('data: {"candidates":[{"content":{"parts":[{"text":"hi"}]}}]}\n\n', {
                    status: 200,
                    headers: { "Content-Type": "text/event-stream" },
                }),
            },
        );
        assert.equal(paidRes.status, 200);
        assert.equal((await userFromSession(db, token)).balanceMilli, 80);
        await new Promise((r) => setTimeout(r, 50));
    } finally {
        await db.close();
    }
});
