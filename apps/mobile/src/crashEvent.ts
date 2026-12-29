// Construct a new event from a closed set of fields. Never serialize an Error, request, breadcrumb or props.
export function crash_event(
  stack: unknown,
  kind: "screen" | "fatal" | "unhandled",
  platform: string,
  os: string,
  version: string,
  build: string,
  tablet: boolean,
) {
  const numeric = (value: string) => (/^\d{1,9}(?:\.\d{1,9}){0,3}$/.test(value) ? value : "unknown");
  const frames =
    typeof stack === "string"
      ? stack
          .slice(0, 16384)
          .split("\n")
          .slice(1)
          .flatMap((line) => {
            const match = /^\s*at .{0,160}\(?(?:address at )?index\.android\.bundle:(\d{1,8}):(\d{1,9})\)?$/.exec(line);
            return match
              ? [
                  {
                    filename: "app:///index.android.bundle",
                    abs_path: "app:///index.android.bundle",
                    lineno: Number(match[1]),
                    colno: Number(match[2]),
                    in_app: true,
                  },
                ]
              : [];
          })
          .slice(0, 16)
          .reverse()
      : [];
  const system = platform === "ios" ? "iOS" : "Android";
  return {
    platform: "javascript",
    level: kind === "fatal" ? "fatal" : "error",
    release: "Relish@" + numeric(version) + "+" + numeric(build),
    contexts: {
      os: { name: system, version: numeric(os) },
      device: { family: tablet ? "tablet" : "phone" },
      app: { app_version: numeric(version), app_build: numeric(build) },
    },
    exception: { values: [{ type: "MobileError", value: kind, stacktrace: { frames } }] },
    fingerprint: ["mobile", kind, system, String(frames.at(-1)?.colno ?? 0)],
  };
}
