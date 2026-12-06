// Requests have no automatic deadline by default. Callers can cancel with a signal.
export async function requestJson(baseUrl, path, options = {}, timeoutMs = null) {
  const controller = new AbortController();
  let timer;
  let cancelListener;
  let phase = "waiting for the server response";
  let serverTiming = "";
  const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const deadline =
      timeoutMs == null
        ? new Promise(() => {})
        : new Promise((_, reject) => {
            timer = setTimeout(() => {
              reject(
                new Error(
                  `Request to ${baseUrl}${path.split("?")[0]} timed out after ${timeoutMs / 1000} seconds. Timed out while ${phase}.${serverTiming} Reference: ${requestId}.`,
                ),
              );
              controller.abort();
            }, timeoutMs);
          });
    const cancellation = new Promise((_, reject) => {
      cancelListener = () => {
        controller.abort();
        reject(new Error("Route request canceled."));
      };
      if (options.signal?.aborted) cancelListener();
      else options.signal?.addEventListener("abort", cancelListener, { once: true });
    });
    const request = (async () => {
      const response = await fetch(`${baseUrl}${path}`, {
        ...options,
        headers: { ...options.headers, "X-NavAble-Request-ID": requestId },
        signal: controller.signal,
      });
      phase = "receiving the response body";
      const timing = response.headers?.get?.("Server-Timing");
      if (timing) serverTiming = ` Server timing: ${timing}.`;
      const body = await response.json();
      if (!response.ok)
        throw new Error(
          typeof body.detail === "string" ? body.detail : `Server returned ${response.status}`,
        );
      return body;
    })();
    return await Promise.race([request, deadline, cancellation]);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancelListener);
  }
}
