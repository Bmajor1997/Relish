// Moves "today" forward by AHEAD_DAYS, so a weekly run finds tests that will start to fail on a later date.
//   AHEAD_DAYS=45 NODE_OPTIONS="--import /full/path/to/scripts/days-ahead.mjs" npm test
const ahead = Number(process.env.AHEAD_DAYS || 0) * 86_400_000;
const RealDate = Date;
if (ahead)
  globalThis.Date = class extends RealDate {
    constructor(...parts) {
      if (parts.length) super(...parts);
      else super(RealDate.now() + ahead);
    }
    static now() {
      return RealDate.now() + ahead;
    }
  };
