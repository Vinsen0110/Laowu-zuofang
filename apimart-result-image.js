const APIMART_RESULT_HOSTS = ["getapib.org", "upload.apimart.ai"];

export function isApiMartResultImageUrl(value) {
    try {
        const url = new URL(String(value || ""));
        return url.protocol === "https:"
            && APIMART_RESULT_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
    } catch {
        return false;
    }
}

export async function fetchApiMartResultImage(value, options = {}) {
    if (!isApiMartResultImageUrl(value)) {
        throw new Error("Unsupported APIMart result image URL");
    }
    const response = await (options.fetchImpl || fetch)(String(value), {
        headers: {
            Accept: "image/*",
            "Accept-Encoding": "identity",
        },
        redirect: "manual",
        signal: options.signal,
    });
    if (!response.ok) {
        throw new Error(`APIMart result image request failed (${response.status})`);
    }
    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    if (contentType && !contentType.startsWith("image/")) {
        throw new Error("APIMart result URL did not return an image");
    }
    return response;
}

// Finished Mart videos. The canvas downloads them through /api/apimart-video when the browser
// cannot read the link directly, so the file can be saved into the project folder.
export async function fetchApiMartResultVideo(value, options = {}) {
    if (!isApiMartResultImageUrl(value)) {
        throw new Error("Unsupported APIMart result video URL");
    }
    const response = await (options.fetchImpl || fetch)(String(value), {
        headers: {
            Accept: "video/*,application/octet-stream",
            "Accept-Encoding": "identity",
        },
        redirect: "manual",
        signal: options.signal,
    });
    if (!response.ok) {
        throw new Error(`APIMart result video request failed (${response.status})`);
    }
    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    if (contentType && !contentType.startsWith("video/") && !contentType.startsWith("application/octet-stream")) {
        throw new Error("APIMart result URL did not return a video");
    }
    return response;
}

// Finished Mart voice-overs, the same way: through /api/apimart-audio when the browser cannot read
// the link, so the file can be saved into the project folder before the link expires (3 days).
export async function fetchApiMartResultAudio(value, options = {}) {
    if (!isApiMartResultImageUrl(value)) {
        throw new Error("Unsupported APIMart result audio URL");
    }
    const response = await (options.fetchImpl || fetch)(String(value), {
        headers: {
            Accept: "audio/*,text/*,application/octet-stream",
            "Accept-Encoding": "identity",
        },
        redirect: "manual",
        signal: options.signal,
    });
    if (!response.ok) {
        throw new Error(`APIMart result audio request failed (${response.status})`);
    }
    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    // Subtitles (.srt / .jsonl) of a voice-over come from the same place.
    if (contentType && !/^(audio\/|application\/octet-stream|text\/plain|application\/(x-subrip|jsonl|x-ndjson))/.test(contentType)) {
        throw new Error("APIMart result URL did not return audio");
    }
    return response;
}
