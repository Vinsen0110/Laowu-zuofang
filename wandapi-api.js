export const WANDAPI_ORIGIN = "https://wandapi.ai";
export const WANDAPI_SITE_ID = "wandapi";
export const WANDAPI_SITE_NAME = "Wand";
export const WANDAPI_SITE_MODELS = ["gemini-4-hydrogen", "gemini-4-argon", "gpt-6.2-sol", "deepseek-flash"];
export const WANDAPI_IMAGE_MODELS = [];
export const WANDAPI_TEXT_MODELS = ["gemini-4-hydrogen", "gemini-4-argon", "gpt-6.2-sol", "deepseek-flash"];

export function isWandApiSite(config) {
    return config?.provider === "wandapi"
        || String(config?.baseUrl || "").includes("wandapi.ai");
}

function wandApiOrigin(config) {
    return String(config?.baseUrl || WANDAPI_ORIGIN)
        .trim()
        .replace(/\/+$/, "")
        .replace(/\/v1beta$/i, "")
        .replace(/\/v1$/i, "");
}

export async function fetchWandApiAccount(config, { fetchImpl = fetch, signal } = {}) {
    const apiKey = String(config?.apiKey || "").trim();
    if (!apiKey) throw new Error("请先填写 WandAPI API Key");

    const response = await fetchImpl(`${wandApiOrigin(config)}/v1/usage`, {
        headers: {
            Accept: "application/json",
            Authorization: `Bearer ${apiKey}`,
        },
        signal,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(payload?.error?.message || payload?.message || `WandAPI 余额查询失败（HTTP ${response.status}）`);
    }
    const remaining = Number(payload?.remaining);
    if (!Number.isFinite(remaining)) {
        throw new Error("WandAPI 余额接口没有返回可用余额");
    }
    return {
        remaining,
        used: Number.isFinite(Number(payload?.used)) ? Number(payload.used) : null,
        total: Number.isFinite(Number(payload?.total)) ? Number(payload.total) : null,
        unit: String(payload?.unit || "Credits"),
    };
}
