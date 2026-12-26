// Moves "today" forward by AHEAD_DAYS, so a weekly run finds tests that will start to fail on a later date.
//   AHEAD_DAYS=45 NODE_OPTIONS="--import /full/path/to/scripts/days-ahead.mjs" npm test
const ahead = Number(process.env.AHEAD_DAYS || 0) * 86_400_000;
const RealDate = Date;
const now = () => RealDate.now() + ahead;
if (ahead)
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, parts, caller) =>
      Reflect.construct(target, parts.length ? parts : [now()], caller),
    apply: () => new RealDate(now()).toString(),
    get: (target, name) => (name === "now" ? now : Reflect.get(target, name)),
  });
