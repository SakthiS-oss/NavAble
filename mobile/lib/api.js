// A failed request. `kind` says what went wrong so the app can show a friendly message:
// "offline" (no response), "timeout", "canceled", "busy" (rate limited), "rejected" (the
// server refused the request) or "server" (the server failed). `message` is for logs only.
export class ApiError extends Error {
  constructor(kind, message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
}

function failureKind(status) {
  if (status === 429) return "busy";
  if (status >= 500) return "server";
  return "rejected";
}

// Requests have no automatic deadline by default. Callers can cancel with a signal.
export async function requestJson(baseUrl, path, options = {}, timeoutMs = null) {
  const controller = new AbortController();
  let timer;
  let cancelListener;
  const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const where = `${path.split("?")[0]} (reference ${requestId})`;
  try {
    const deadline =
      timeoutMs == null
        ? new Promise(() => {})
        : new Promise((_, reject) => {
            timer = setTimeout(() => {
              reject(new ApiError("timeout", `Timed out after ${timeoutMs / 1000}s: ${where}`));
              controller.abort();
            }, timeoutMs);
          });
    const cancellation = new Promise((_, reject) => {
      cancelListener = () => {
        controller.abort();
        reject(new ApiError("canceled", `Canceled: ${where}`));
      };
      if (options.signal?.aborted) cancelListener();
      else options.signal?.addEventListener("abort", cancelListener, { once: true });
    });
    const request = (async () => {
      let response;
      try {
        response = await fetch(`${baseUrl}${path}`, {
          ...options,
          headers: { ...options.headers, "X-NavAble-Request-ID": requestId },
          signal: controller.signal,
        });
      } catch (error) {
        throw new ApiError("offline", `No response: ${where}: ${error?.message}`);
      }
      let body = null;
      try {
        body = await response.json();
      } catch {
        // Not JSON (for example a proxy error page).
      }
      if (!response.ok || body === null) {
        const detail = typeof body?.detail === "string" ? body.detail : "";
        throw new ApiError(
          response.ok ? "server" : failureKind(response.status),
          `HTTP ${response.status}: ${where}${detail ? `: ${detail}` : ""}`,
          response.status,
        );
      }
      return body;
    })();
    return await Promise.race([request, deadline, cancellation]);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancelListener);
  }
}
