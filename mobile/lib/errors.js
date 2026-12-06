// What to tell the traveler when something fails. Technical details (status codes, server
// messages, URLs) never reach the screen; they stay in error.message for logs.
//
// `fallbackKey` is the message for this action when the server refused the request or the
// cause is unknown. Returns "" for a cancellation, which needs no message.
// `t` is passed in so this file has no imports and the Node tests can load it directly.
const API_KINDS = {
  offline: "error.offline",
  timeout: "error.timeout",
  server: "error.server",
  busy: "error.busy",
};
const LOCATION_CODES = {
  off: "error.locationOff",
  timeout: "error.locationTimeout",
  failed: "error.locationFailed",
};

// Mark an error whose message was already written for the traveler (and translated).
export function friendlyError(message) {
  const error = new Error(message);
  error.friendly = true;
  return error;
}

export function userMessage(error, fallbackKey, t) {
  if (error?.kind === "canceled" || error?.code === "canceled") return "";
  if (error?.friendly) return error.message;
  const key = API_KINDS[error?.kind] || LOCATION_CODES[error?.code] || fallbackKey;
  return t(key);
}
