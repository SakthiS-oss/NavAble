// Cancel timed-out requests, including response body reads, so polling cannot
// leave abandoned requests competing with live route requests.
export async function requestJson(baseUrl, path, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Request to ${baseUrl}${path.split('?')[0]} timed out after ${timeoutMs / 1000} seconds. Check the connection in Settings and retry.`));
        controller.abort();
      }, timeoutMs);
    });
    const request = (async () => {
      const response = await fetch(`${baseUrl}${path}`, {...options, signal: controller.signal});
      const body = await response.json();
      if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : `Server returned ${response.status}`);
      return body;
    })();
    return await Promise.race([request, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
