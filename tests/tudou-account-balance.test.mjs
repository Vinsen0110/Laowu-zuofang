// 渠道 1 account balance: with the console's system access token the admin page shows the
// real account balance in yuan (GET /api/user/self + /api/status); without it, the old
// per-key quota is used. The token stays on the server like every other key.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { openMemoryDatabase } from "../account/db.js";
import { channelBalances, listChannels, saveChannel } from "../account/channels.js";

const db = await openMemoryDatabase();
test.after(() => db.close());

const STATUS = { success: true, data: { quota_per_unit: 500000, quota_display_type: "CNY", usd_exchange_rate: 1 } };

function upstream({ self, status = STATUS, selfStatus = 200, statusFails = false } = {}) {
    const seen = [];
    const fetchImpl = async (url, init = {}) => {
        const u = new URL(String(url));
        const h = new Headers(init.headers);
        seen.push({ path: u.pathname, host: u.host, auth: h.get("Authorization"), user: h.get("New-Api-User") });
        if (u.pathname === "/api/user/self") return Response.json(self, { status: selfStatus });
        if (u.pathname === "/api/status") {
            if (statusFails) throw new Error("network down");
            return Response.json(status);
        }
        if (u.pathname === "/api/usage/token/") return Response.json({ data: { unlimited_quota: true } });
        throw new Error("unexpected " + u);
    };
    return { fetchImpl, seen };
}

const tudouOnly = (fetchImpl) => channelBalances(db, { ids: ["tudou"], fetchImpl }).then((r) => r.items[0]);

test("渠道 1 has a yuan unit and asks for the system access token", async () => {
    const tudou = (await listChannels(db)).find((c) => c.id === "tudou");
    assert.equal(tudou.unit, "¥");
    assert.match(tudou.extraKey, /系统访问令牌/);
    assert.match(tudou.extraKeyHint, /Access Token/);
    assert.match(tudou.extraKeyHint, /不是 sk-/);
    assert.match(tudou.accountIdLabel, /用户 ID/);
    assert.equal(tudou.accountId, "");
    // other channels don't get the user ID field
    assert.equal((await listChannels(db)).find((c) => c.id === "grsai").accountIdLabel, "");
});

test("without the access token the old per-key quota is still used", async () => {
    await saveChannel(db, { id: "tudou", apiKey: "sk-tudou-model-key", alertThreshold: 5 });
    const { fetchImpl, seen } = upstream();
    const item = await tudouOnly(fetchImpl);
    assert.deepEqual(seen.map((s) => s.path), ["/api/usage/token/"]);
    assert.equal(seen[0].auth, "Bearer sk-tudou-model-key");
    assert.equal(item.balance, -1);
    assert.match(item.detail, /填系统访问令牌/);
});

test("the access token alone is not enough: the user ID is asked for", async () => {
    await saveChannel(db, { id: "tudou", apiKey2: "access-token-abc123", alertThreshold: 5 });
    const { fetchImpl, seen } = upstream({ self: { success: true, data: { quota: 1 } } });
    const item = await tudouOnly(fetchImpl);
    assert.equal(item.status, "error");
    assert.match(item.message, /还没填土豆用户 ID/);
    assert.equal(seen.length, 0);
    await assert.rejects(saveChannel(db, { id: "tudou", accountId: "abc" }), /只能填数字/);
});

test("with the access token the account balance is shown in yuan", async () => {
    await saveChannel(db, { id: "tudou", accountId: " 10001 " });
    const { fetchImpl, seen } = upstream({ self: { success: true, message: "", data: { quota: 3750000, used_quota: 1250000 } } });
    const item = await tudouOnly(fetchImpl);
    assert.equal(item.status, "ok");
    assert.equal(item.balance, 7.5);
    assert.equal(item.detail, "账户余额，累计用 ¥2.50");
    const self = seen.find((s) => s.path === "/api/user/self");
    assert.equal(self.auth, "Bearer access-token-abc123");
    assert.equal(self.user, "10001");
    assert.equal(self.host, "api.ai-tudou.net");
    assert.equal(seen.find((s) => s.path === "/api/status").auth, null);
    assert.equal(seen.some((s) => s.path === "/api/usage/token/"), false);

    const saved = (await listChannels(db)).find((c) => c.id === "tudou");
    assert.equal(saved.lastBalance, 7.5);
    assert.equal(saved.hasKey2, true);
    assert.equal(saved.accountId, "10001");
    // saving other fields keeps the ID; an empty string clears it
    await saveChannel(db, { id: "tudou", alertThreshold: 5 });
    assert.equal((await listChannels(db)).find((c) => c.id === "tudou").accountId, "10001");
    await saveChannel(db, { id: "tudou", accountId: "" });
    assert.equal((await listChannels(db)).find((c) => c.id === "tudou").accountId, "");
    await saveChannel(db, { id: "tudou", accountId: "10001" });
    assert.equal(JSON.stringify(saved).includes("access-token-abc123"), false);
});

test("the conversion follows /api/status and falls back to 500,000 = ¥1", async () => {
    let r = upstream({ self: { success: true, data: { quota: 1000000, used_quota: 0 } }, status: { success: true, data: { quota_per_unit: 250000, usd_exchange_rate: 7 } } });
    assert.equal((await tudouOnly(r.fetchImpl)).balance, 28);
    r = upstream({ self: { success: true, data: { quota: 1000000 } }, statusFails: true });
    const item = await tudouOnly(r.fetchImpl);
    assert.equal(item.balance, 2);
    assert.equal(item.detail, "账户余额");
});

test("low balance and bad token are reported", async () => {
    let r = upstream({ self: { success: true, data: { quota: 1500000, used_quota: 0 } } });
    const low = await tudouOnly(r.fetchImpl);
    assert.equal(low.status, "low");
    assert.equal(low.message, "余额低于 ¥5，该充值了");

    r = upstream({ self: { success: false, message: "Unauthorized, invalid access token" } });
    const bad = await tudouOnly(r.fetchImpl);
    assert.equal(bad.status, "error");
    assert.match(bad.message, /invalid access token/);

    r = upstream({ self: {}, selfStatus: 401 });
    assert.match((await tudouOnly(r.fetchImpl)).message, /HTTP 401.*系统访问令牌/);
});

test("the admin dialog shows the hint under the extra key and a user ID field", async () => {
    const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
    assert.match(html, /c\.accountIdLabel \? `<label class="field">\$\{esc\(c\.accountIdLabel\)\}<input name="accountId" inputmode="numeric"/);
    assert.match(html, /if \("accountId" in data\) body\.accountId = data\.accountId\.trim\(\);/);
    assert.match(html, /c\.extraKeyHint \? `<small class="field-hint">\$\{esc\(c\.extraKeyHint\)\}<\/small>`/);
    assert.match(html, /label\.field \.field-hint\{/);
});

test("v1.8 notes: version bumped, no supplier names, bundle unchanged so no update popup", async () => {
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
    const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    assert.equal(block.version, "v1.8");
    assert.equal(block.for, "index-B2KJ37fm.js?v=20261215-ch5-01");
    assert.match(block.items.join(""), /渠道 1 的账户余额/);
    assert.doesNotMatch(block.items.join(""), /土豆|tudou|apimart|mart|runninghub|grsai|wand/i);
});
