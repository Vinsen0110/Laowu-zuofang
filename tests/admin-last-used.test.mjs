// 2026-12-14（用户要求）：管理后台的用户列表加「上次使用」，方便找出很久没用的账号清理掉。
// 每次带登录状态的请求都会记下时间（几分钟最多写一次）；记录以前的老数据，用最后一次登录、
// 生成或兑换的时间补上。管理员调余额、失败退款不算用户在用。这个时间只给后台，用户自己拿不到。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import { openMemoryDatabase } from "../account/db.js";
import { handleAccountRequest } from "../account/http.js";
import { adjustBalance, listUsers, register } from "../account/service.js";

process.env.LW_ADMIN_EMAILS = "seen-boss@test.com";
const db = await openMemoryDatabase();
test.after(() => db.close());

function call(path, { method = "GET", body, cookie } = {}) {
    const headers = new Headers({ "Content-Type": "application/json" });
    if (cookie) headers.set("Cookie", cookie);
    return handleAccountRequest(new Request(`http://127.0.0.1:4173/api/account${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
    }), { db });
}
async function signIn(email) {
    const res = await call("/login", { method: "POST", body: { email, password: "password123" } });
    assert.equal(res.status, 200);
    return (res.headers.get("set-cookie") || "").split(";")[0];
}
const seenAt = async (id) => (await db.query("SELECT last_seen_at FROM lw_users WHERE id = $1", [id]))[0].last_seen_at;
const listed = async (email) => (await listUsers(db, { search: email })).find((u) => u.email === email);

test("signed-in requests record the last use, at most every few minutes, and only the admin sees it", async () => {
    await register(db, { email: "seen-boss@test.com", password: "password123" });
    const user = await register(db, { email: "seen-user@test.com", password: "password123" });
    assert.equal(await seenAt(user.id), null, "registering alone records nothing");

    const before = Date.now();
    const cookie = await signIn("seen-user@test.com");
    assert.ok(new Date(await seenAt(user.id)).getTime() >= before - 1000, "signing in counts as use");

    // long ago: the next request writes the new time
    await db.query("UPDATE lw_users SET last_seen_at = now() - interval '40 days' WHERE id = $1", [user.id]);
    await db.query("UPDATE lw_sessions SET created_at = now() - interval '40 days' WHERE user_id = $1", [user.id]);
    assert.equal((await call("/me", { cookie })).status, 200);
    const fresh = new Date(await seenAt(user.id)).getTime();
    assert.ok(Date.now() - fresh < 60_000, "a request after a long gap updates the time");

    // a minute ago: no new write
    await db.query("UPDATE lw_users SET last_seen_at = now() - interval '1 minute' WHERE id = $1", [user.id]);
    const minuteAgo = new Date(await seenAt(user.id)).getTime();
    await call("/me", { cookie });
    assert.equal(new Date(await seenAt(user.id)).getTime(), minuteAgo, "requests close together do not each write");

    // the admin list carries it; the user's own account never does
    const boss = await signIn("seen-boss@test.com");
    const { items } = await (await call("/admin/users?q=seen-user", { cookie: boss })).json();
    assert.equal(new Date(items[0].lastActiveAt).getTime(), minuteAgo);
    const me = await (await call("/me", { cookie })).text();
    assert.doesNotMatch(me, /lastActiveAt|last_seen|last_active/);
    const again = await call("/login", { method: "POST", body: { email: "seen-user@test.com", password: "password123" } });
    assert.doesNotMatch(await again.text(), /lastActiveAt|last_seen|last_active/);
});

test("before visits were recorded, the last sign-in, generation or redeemed code stands in; admin top-ups do not", async () => {
    const old = await register(db, { email: "seen-old@test.com", password: "password123" });
    assert.equal((await listed("seen-old@test.com")).lastActiveAt, null, "never used: no time");

    await adjustBalance(db, old.id, 10_000, { kind: "admin", note: "管理员充值" });
    await adjustBalance(db, old.id, -1_000, { kind: "usage", note: "生成图片" });
    await db.query("UPDATE lw_ledger SET created_at = '2026-11-02T08:00:00Z' WHERE user_id = $1 AND kind = 'usage'", [old.id]);
    await db.query("UPDATE lw_ledger SET created_at = '2026-12-01T08:00:00Z' WHERE user_id = $1 AND kind = 'admin'", [old.id]);
    assert.equal(new Date((await listed("seen-old@test.com")).lastActiveAt).toISOString(), "2026-11-02T08:00:00.000Z",
        "the generation counts, the later admin top-up does not");

    await db.query("INSERT INTO lw_sessions (token_hash, user_id, expires_at, created_at) VALUES ('seen-old-session', $1, now(), '2026-11-20T08:00:00Z')", [old.id]);
    assert.equal(new Date((await listed("seen-old@test.com")).lastActiveAt).toISOString(), "2026-11-20T08:00:00.000Z",
        "a later sign-in counts");
});

test("the admin user list shows the last use and filters the accounts unused for 30 days", async () => {
    const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
    assert.match(html, /<th>状态<\/th><th>上次使用<\/th><th>注册时间<\/th><th><\/th>/);
    assert.match(html, /chip\("idle", `\$\{IDLE_DAYS\} 天没用`, idle\)/);
    assert.match(html, /<tr><td colspan="7" class="empty">/, "the empty row spans the new column too");

    const pick = (re) => {
        const m = html.match(re);
        assert.ok(m, `admin.html still has ${re}`);
        return m[0];
    };
    const code = [
        pick(/const esc = [^\n]+/),
        pick(/const day = [^\n]+/),
        pick(/function ago\(t\) \{[\s\S]*?\n {2}\}/),
        pick(/const dayAgo = [^\n]+/),
        pick(/const sinceText = [^\n]+/),
        pick(/const IDLE_DAYS = [^\n]+/),
        pick(/const lastUse = [^\n]+/),
        pick(/const isIdle = [^\n]+/),
        "globalThis.out = { dayAgo, sinceText, isIdle };",
    ].join("\n");
    const ctx = { Date };
    vm.runInNewContext(code, ctx);
    const { dayAgo, sinceText, isIdle } = ctx.out;
    const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();

    assert.equal(isIdle({ role: "user", lastActiveAt: daysAgo(31), createdAt: daysAgo(90) }), true);
    assert.equal(isIdle({ role: "user", lastActiveAt: daysAgo(2), createdAt: daysAgo(90) }), false);
    assert.equal(isIdle({ role: "user", lastActiveAt: null, createdAt: daysAgo(40) }), true, "never used, signed up long ago");
    assert.equal(isIdle({ role: "user", lastActiveAt: null, createdAt: daysAgo(3) }), false, "never used, but new");
    assert.equal(isIdle({ role: "admin", lastActiveAt: daysAgo(60), createdAt: daysAgo(90) }), false, "admins are never cleaned up");

    // past 30 days the date is not written twice (it used to read 「2026/10/22 2026/10/22」)
    assert.doesNotMatch(dayAgo(daysAgo(60)), /<small>/);
    assert.match(dayAgo(daysAgo(4)), /<small>4 天前<\/small>$/);
    assert.equal(sinceText(daysAgo(60)), "");
    assert.equal(sinceText(daysAgo(4)), "，4 天前");
});

// v1.5 (2026-12-14) shipped last-used with the canvas bundle left alone (no update popup); later
// releases carry their own version, so only the bundle is checked here.
test("the update notes point at the bundle the page loads (last-used release)", async () => {
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
    const block = JSON.parse(html.match(/<script type="application\/json" id="lw-update-notes">([\s\S]*?)<\/script>/)[1]);
    const loaded = html.match(/\.\/assets\/(index-B2KJ37fm\.js\?v=[^"]+)"/)[1];
    assert.equal(block.for, loaded);
});
