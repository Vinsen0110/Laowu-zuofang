// Async generation tasks (GPT on Tudou, Mart, Grsai, RH). The charge happens
// at submit; when a later status check reports failure — or success without an
// image — the charge is refunded automatically, exactly once. Models that can
// return more images than were asked for (Nano Banana 3 layers) are charged for
// the extra images once, when the finished task comes back.

import { adjustBalance, chargeUpToBalance } from "./service.js";

export const TASK_SCHEMA = `
CREATE TABLE IF NOT EXISTS lw_tasks (
    channel      TEXT NOT NULL,
    task_id      TEXT NOT NULL,
    user_id      BIGINT NOT NULL REFERENCES lw_users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    ref          TEXT NOT NULL,
    amount_milli BIGINT NOT NULL,
    note         TEXT NOT NULL DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'pending',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (channel, task_id)
);
ALTER TABLE lw_tasks ADD COLUMN IF NOT EXISTS paid_images INT NOT NULL DEFAULT 1;
ALTER TABLE lw_tasks ADD COLUMN IF NOT EXISTS extra_image_milli BIGINT NOT NULL DEFAULT 0;
ALTER TABLE lw_tasks ADD COLUMN IF NOT EXISTS paid_seconds INT NOT NULL DEFAULT 0;
ALTER TABLE lw_tasks ADD COLUMN IF NOT EXISTS second_milli BIGINT NOT NULL DEFAULT 0;
ALTER TABLE lw_tasks ADD COLUMN IF NOT EXISTS upstream_micro BIGINT NOT NULL DEFAULT 0;
`;

const FAILED = new Set(["failed", "failure", "fail", "error", "cancelled", "canceled", "expired", "violation"]);
const SUCCEEDED = new Set(["completed", "succeeded", "success", "done", "finished"]);

const isObject = (v) => v && typeof v === "object" && !Array.isArray(v);

// The objects a provider may put the task in: root, data, data[0], result, data.data.
function candidates(payload) {
    const out = [];
    const push = (v) => { if (Array.isArray(v)) v = v[0]; if (isObject(v)) out.push(v); };
    push(payload?.data?.data);
    push(payload?.data);
    push(payload?.result);
    push(payload);
    return out;
}

export function findTaskId(payload) {
    for (const item of candidates(payload)) {
        for (const key of ["task_id", "taskId", "id"]) {
            const v = item[key];
            if ((typeof v === "string" && v.trim()) || typeof v === "number") return String(v).trim();
        }
    }
    return "";
}

function hasImage(record) {
    const text = JSON.stringify(record);
    return /https?:\/\/|"b64_json"|base64|"inline_?[dD]ata"/.test(text);
}

// "failed", "succeeded" or "pending" for a status response.
export function taskOutcome(payload) {
    for (const item of candidates(payload)) {
        const raw = item.status ?? item.state ?? item.task_status;
        if (typeof raw !== "string" || !raw.trim()) {
            if (typeof item.errorCode === "string" && item.errorCode.trim()) return "failed";
            continue;
        }
        const status = raw.trim().toLowerCase();
        if (FAILED.has(status)) return "failed";
        if (SUCCEEDED.has(status)) return hasImage(item) ? "succeeded" : "failed";
        return "pending";
    }
    return "pending";
}

// Number of result images in a finished Mart task (data.result.images[].url[]).
export function countResultImages(payload) {
    for (const item of candidates(payload)) {
        const images = item?.result?.images;
        if (!Array.isArray(images)) continue;
        return images.reduce((sum, image) => sum + (Array.isArray(image?.url) ? image.url.filter(Boolean).length : image?.url ? 1 : 0), 0);
    }
    return 0;
}

// Seconds of audio a finished task made (Mart: result.duration_ms, what it billed), or 0 when not said.
export function resultSeconds(payload) {
    for (const item of candidates(payload)) {
        const ms = Number(item?.result?.duration_ms ?? item?.duration_ms);
        if (Number.isFinite(ms) && ms > 0) return Math.ceil(ms / 1000);
    }
    return 0;
}

// paidImages / extraImageMilli: how many images the charge covered, and the price of each
// further image (0 = the model never returns extras, nothing more is charged).
// paidSeconds / secondMilli: audio charged up front for an estimated length, settled at the end
// against the seconds it really made (0 = not billed by length).
// upstreamMicro: what Mart was expected to charge (millionths of a dollar) for a video whose length is
// only known at the end (a connected video, edit / extend); the charge is then scaled by Mart's real cost.
export async function recordTask(db, { channel, taskId, userId, ref, amount, note, paidImages = 1, extraImageMilli = 0, paidSeconds = 0, secondMilli = 0, upstreamMicro = 0 }) {
    await db.query(
        `INSERT INTO lw_tasks (channel, task_id, user_id, ref, amount_milli, note, paid_images, extra_image_milli, paid_seconds, second_milli, upstream_micro)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (channel, task_id) DO NOTHING`,
        [channel, taskId, userId, ref, amount, note, paidImages, extraImageMilli, paidSeconds, secondMilli, Math.max(0, Math.round(Number(upstreamMicro) || 0))],
    );
}

// Mart's real charge for a finished task (USD, data.cost), or 0 when not said.
export function resultCost(payload) {
    for (const item of candidates(payload)) {
        const cost = Number(item?.cost);
        if (Number.isFinite(cost) && cost > 0) return cost;
    }
    return 0;
}

// Applies a status check. Refunds once when the task failed (refunded(milli) is told the amount);
// on success, charges once for images beyond the paid ones (never below a zero balance), and settles
// audio by its real length: gives back the seconds charged but not made, or charges the extra ones.
export async function settleTask(db, channel, taskId, outcome, refunded, payload = null) {
    if (!taskId || outcome === "pending") return null;
    const next = outcome === "failed" ? "refunded" : "done";
    const rows = await db.query(
        `UPDATE lw_tasks SET status = $3, updated_at = now()
         WHERE channel = $1 AND task_id = $2 AND status = 'pending'
         RETURNING user_id, ref, amount_milli, note, paid_images, extra_image_milli, paid_seconds, second_milli, upstream_micro`,
        [channel, taskId, next],
    );
    const task = rows[0];
    if (task && outcome !== "failed" && Number(task.extra_image_milli) > 0) {
        const extra = countResultImages(payload) - Number(task.paid_images || 1);
        if (extra > 0) {
            await chargeUpToBalance(db, Number(task.user_id), extra * Number(task.extra_image_milli), {
                kind: "usage",
                note: `${task.note}（分层多出 ${extra} 张）`,
                ref: `${task.ref}:extra`,
            }).catch((error) => console.error("Extra image charge failed:", task.ref, error));
        }
    }
    if (task && outcome !== "failed" && Number(task.second_milli) > 0) await settleSeconds(db, task, resultSeconds(payload));
    if (task && outcome !== "failed" && Number(task.upstream_micro) > 0) await settleCost(db, task, resultCost(payload));
    if (!task || outcome !== "failed") return task ? "done" : null;
    refunded?.(Number(task.amount_milli));
    await adjustBalance(db, Number(task.user_id), Number(task.amount_milli), {
        kind: "refund",
        note: `${task.note}（任务失败自动退回）`,
        ref: task.ref,
    });
    return "refunded";
}

async function settleSeconds(db, task, actual) {
    const paid = Number(task.paid_seconds || 0);
    if (!(actual > 0) || actual === paid) return;
    const userId = Number(task.user_id);
    const milli = Math.abs(actual - paid) * Number(task.second_milli);
    if (actual < paid) {
        await adjustBalance(db, userId, milli, { kind: "refund", note: `${task.note}（实际 ${actual} 秒，退回多扣）`, ref: `${task.ref}:settle` })
            .catch((error) => console.error("Audio settle refund failed:", task.ref, error));
    } else {
        await chargeUpToBalance(db, userId, milli, { kind: "usage", note: `${task.note}（实际 ${actual} 秒，补扣 ${actual - paid} 秒）`, ref: `${task.ref}:settle` })
            .catch((error) => console.error("Audio settle charge failed:", task.ref, error));
    }
}

// Scales the charge by what Mart really charged against what it was expected to (never more than 4×,
// in case of a wrong answer), and gives back or charges the difference once.
async function settleCost(db, task, actualUsd) {
    const expected = Number(task.upstream_micro) / 1e6;
    if (!(actualUsd > 0) || !(expected > 0)) return;
    const amount = Number(task.amount_milli);
    const final = Math.round(amount * Math.min(4, actualUsd / expected));
    const diff = final - amount;
    if (Math.abs(diff) < 1) return;
    const userId = Number(task.user_id);
    if (diff < 0) {
        await adjustBalance(db, userId, -diff, { kind: "refund", note: `${task.note}（按平台实际用量，退回多扣）`, ref: `${task.ref}:cost` })
            .catch((error) => console.error("Video cost refund failed:", task.ref, error));
    } else {
        await chargeUpToBalance(db, userId, diff, { kind: "usage", note: `${task.note}（按平台实际用量，补扣）`, ref: `${task.ref}:cost` })
            .catch((error) => console.error("Video cost charge failed:", task.ref, error));
    }
}
