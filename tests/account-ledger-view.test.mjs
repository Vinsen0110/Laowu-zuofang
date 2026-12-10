import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { openMemoryDatabase } from "../account/db.js";
import { handleAccountRequest } from "../account/http.js";
import { describeLedgerEntry } from "../account/ledger-view.js";
import { adjustBalance, chargeUpToBalance, register } from "../account/service.js";

process.env.LW_ADMIN_EMAILS = "owner@test.com";
const db = await openMemoryDatabase();
test.after(() => db.close());

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

function call(path, { method = "GET", body, cookie } = {}) {
    const headers = new Headers({ "Content-Type": "application/json" });
    if (cookie) headers.set("Cookie", cookie);
    return handleAccountRequest(new Request(`http://127.0.0.1:4173/api/account${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
    }), { db });
}
const cookieOf = (response) => (response.headers.get("set-cookie") || "").split(";")[0];
const SUPPLIERS = /tudou|apimart|grsai|runninghub|rhart|wandapi|-ext\b|preview/i;

test("records read by the price table's model names, never the supplier's", () => {
    const cases = [
        ["usage", "apimart nano-banana-3-ext 1k", -0.3, { tag: "扣费", title: "Nano Banana 3 · 1K", detail: "" }],
        ["usage", "apimart nano-banana-3-ext 2k/high ×2", -0.6, { tag: "扣费", title: "Nano Banana 3 · 2K · High", detail: "2 张" }],
        ["usage", "apimart nano-banana-3-ext 1k（分层多出 2 张）", -0.6, { tag: "补扣", title: "Nano Banana 3 · 1K", detail: "分层多出 2 张" }],
        ["refund", "apimart nano-banana-3-ext 1k（任务失败自动退回）", 0.3, { tag: "退回", title: "Nano Banana 3 · 1K", detail: "任务失败" }],
        ["refund", "grsai nano-banana-pro 4k（平台返回 500）", 0.35, { tag: "退回", title: "Nano Banana Pro · 4K", detail: "生成失败" }],
        ["refund", "tudou gemini-3-pro-image-preview 2k（平台未返回图片）", 0.3, { tag: "退回", title: "Nano Banana Pro · 2K", detail: "没有出图" }],
        ["refund", "apimart gemini-nano-banana-2.1-ext 1k（连接失败）", 0.2, { tag: "退回", title: "Nano Banana 2.1 · 1K", detail: "连接失败" }],
        ["usage", "apimart seedance-2.0-mini 720p 6秒", -3, { tag: "扣费", title: "Seedance 2.0 Mini · 720p", detail: "6 秒" }],
        ["usage", "apimart MiniMax-H3-Max 1080p 8秒 +2张图", -5, { tag: "扣费", title: "MiniMax H3-Max · 1080p", detail: "8 秒 · 参考图 2 张" }],
        ["refund", "apimart MiniMax-H3-Max 1080p 8秒 +2张图（平台返回 500）", 5, { tag: "退回", title: "MiniMax H3-Max · 1080p", detail: "生成失败 · 8 秒 · 参考图 2 张" }],
        ["usage", "apimart gpt-image-2.6-ext 2k", -0.4, { tag: "扣费", title: "GPT Image 2.6 · 2K", detail: "" }],
        ["usage", "wandapi gemini-4-hydrogen 文本", -0.01, { tag: "扣费", title: "Gemini 4 Hydrogen · 对话", detail: "" }],
        ["usage", "runninghub rhart-image-n-pro 2k", -0.7, { tag: "扣费", title: "Nano Banana Pro · 2K", detail: "" }],
        // A model no longer in the price table still gets a plain name.
        ["usage", "tudou gpt-image-2 1k/low", -0.08, { tag: "扣费", title: "GPT Image 2 · 1K · Low", detail: "" }],
        ["usage", "something odd", -1, { tag: "扣费", title: "生成扣费", detail: "" }],
        ["redeem", "兑换码充值", 50, { tag: "充值", title: "兑换码充值", detail: "" }],
        ["admin", "管理员充值", 12.5, { tag: "补发", title: "管理员充值", detail: "" }],
        ["admin", "补偿 apimart 失败", 1, { tag: "补发", title: "补偿 渠道 2 失败", detail: "" }],
        ["admin", "", -2, { tag: "扣减", title: "管理员扣减", detail: "" }],
    ];
    for (const [kind, note, amount, want] of cases) {
        const got = describeLedgerEntry({ kind, note, amount });
        assert.deepEqual(got, want, note);
        assert.doesNotMatch(`${got.title} ${got.detail}`, SUPPLIERS, note);
    }
});

test("users page back through all their records; only the admin gets the stored note", async () => {
    await register(db, { email: "lin@test.com", password: "password123" });
    await register(db, { email: "owner@test.com", password: "password123" });
    const cookie = cookieOf(await call("/login", { method: "POST", body: { email: "lin@test.com", password: "password123" } }));
    const me = (await (await call("/me", { cookie })).json()).user;
    await adjustBalance(db, me.id, 50_000, { kind: "redeem", note: "兑换码充值", ref: "CODE1" });
    for (let i = 0; i < 25; i += 1) {
        await adjustBalance(db, me.id, -300, { kind: "usage", note: "apimart nano-banana-3-ext 1k", ref: `relay:${i}` });
    }
    await adjustBalance(db, me.id, 300, { kind: "refund", note: "apimart nano-banana-3-ext 1k（任务失败自动退回）", ref: "relay:24" });
    await chargeUpToBalance(db, me.id, 600, { note: "apimart nano-banana-3-ext 1k（分层多出 2 张）", ref: "relay:23:extra" });

    const first = await (await call("/ledger", { cookie })).json();
    assert.equal(first.items.length, 20);
    assert.equal(first.more, true);
    assert.deepEqual(first.items.slice(0, 3).map((i) => i.tag), ["补扣", "退回", "扣费"]);
    assert.equal(first.items[0].amount, -0.6);
    assert.equal(first.items[0].balanceAfter, (50_000 - 25 * 300 + 300 - 600) / 1000);
    assert.equal(first.items[0].detail, "分层多出 2 张");
    for (const item of first.items) {
        assert.equal("note" in item, false);
        assert.doesNotMatch(JSON.stringify(item), SUPPLIERS);
    }

    const older = await (await call(`/ledger?limit=30&before=${first.items.at(-1).id}`, { cookie })).json();
    assert.equal(older.more, false);
    assert.equal(older.items.length, 28 - 20);
    assert.ok(older.items.every((i) => i.id < first.items.at(-1).id));
    assert.deepEqual(older.items.at(-1), { ...older.items.at(-1), tag: "充值", title: "兑换码充值", amount: 50 });

    const charges = await (await call("/ledger?kind=usage&limit=100", { cookie })).json();
    assert.equal(charges.items.length, 26);
    assert.ok(charges.items.every((i) => i.tag === "扣费" || i.tag === "补扣"));
    const refunds = await (await call("/ledger?kind=refund", { cookie })).json();
    assert.deepEqual(refunds.items.map((i) => i.tag), ["退回"]);
    const topups = await (await call("/ledger?kind=topup", { cookie })).json();
    assert.deepEqual(topups.items.map((i) => i.title), ["兑换码充值"]);
    const olderCharges = await (await call(`/ledger?kind=usage&limit=5&before=${charges.items[2].id}`, { cookie })).json();
    assert.deepEqual(olderCharges.items.map((i) => i.id), charges.items.slice(3, 8).map((i) => i.id));
    assert.equal((await (await call("/ledger?kind=__proto__", { cookie })).json()).items.length, 20);

    const ownerCookie = cookieOf(await call("/login", { method: "POST", body: { email: "owner@test.com", password: "password123" } }));
    const owner = (await (await call("/me", { cookie: ownerCookie })).json()).user;
    await adjustBalance(db, owner.id, 1000, { kind: "admin", note: "apimart 测试", ref: "by:owner" });
    const mine = await (await call("/ledger", { cookie: ownerCookie })).json();
    assert.equal(mine.items[0].note, "apimart 测试");
});

test("the records open in their own window from the account menu", async () => {
    const ui = await read("account-ui.js");
    // The menu only has the entry; the list lives in a window of its own.
    assert.match(ui, /<button type="button" class="lw-am-item" data-act="ledger-open">\$\{ICON\.receipt\}扣费记录/);
    assert.doesNotMatch(ui, /lw-am-ledger/);
    assert.match(ui, /else if \(act === "ledger-open"\) \{ openLedger\(\); \}/);
    assert.match(ui, /ledgerHost\.className = "lw-ledger";\s*document\.body\.appendChild\(ledgerHost\);/);
    assert.match(ui, /role="dialog" aria-modal="true" aria-labelledby="lw-ledger-title"/);
    assert.match(ui, /const LEDGER_FILTERS = \[\["all", "全部"\], \["usage", "扣费"\], \["refund", "退回"\], \["topup", "充值"\]\];/);
    assert.match(ui, /api\(`\/ledger\?limit=30&before=\$\{encodeURIComponent\(last\.id\)\}\$\{ledgerQuery\(filter\)\}`\)/);
    // Near the end of the list the next page loads by itself; a button is there too.
    assert.match(ui, /list\.scrollHeight - list\.scrollTop - list\.clientHeight < 120\) loadMoreLedger\(\);/);
    assert.match(ui, /data-act="ledger-more">加载更早的记录/);
    assert.match(ui, /if \(ledgerOpen && e\.key === "Escape"\) \{ closeLedger\(\); return; \}/);
    assert.match(ui, /if \(user && ledgerOpen\) await loadLedger\(\{ merge: true \}\);/);
    // The stored note is only put on the page for the admin.
    assert.match(ui, /\$\{isAdmin && i\.note \? ` title="\$\{esc\(i\.note\)\}"` : ""\}/);
    const http = await read("account/http.js");
    assert.match(http, /\.\.\.\(me\.role === "admin" \? \{ note \} : \{\}\)/);
    assert.match(http, /const LEDGER_FILTERS = \{ usage: \["usage"\], refund: \["refund"\], topup: \["redeem", "admin"\] \};/);
    assert.doesNotMatch(http, /scrubText\(i\.note\)/);
});
