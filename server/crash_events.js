// Only status classes and a release identifier leave the server. No request, headers or thrown text.
export function watch_failures(env, send = fetch, now = Date.now) {
  const match = /^https:\/\/([a-f0-9]{32})@(o[0-9]+\.ingest(?:\.(?:us|de))?\.sentry\.io)\/([0-9]+)$/.exec(env.SERVER_CRASH_DSN || "");
  const windows = new Map();
  return (status) => {
    if (!match || !Number.isInteger(status) || status < 500 || status > 599) return;
    const time = now();
    let bucket = windows.get(status);
    if (!bucket || time - bucket.start >= 300000) {
      bucket = { start: time, count: 0 };
      windows.set(status, bucket);
    }
    bucket.count++;
    if (![1, 10, 100].includes(bucket.count)) return;
    const level = bucket.count === 1 ? "new" : "spike";
    const event = { platform: "node", level: "error", message: "HTTP " + status,
      fingerprint: ["server", String(status), level], tags: { frequency: level, count: String(bucket.count) } };
    void send("https://" + match[2] + "/api/" + match[3] + "/store/?sentry_version=7&sentry_key=" + match[1], {
      method: "POST", redirect: "error", signal: globalThis.AbortSignal.timeout(4000),
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(event)
    }).catch(() => undefined);
  };
}
