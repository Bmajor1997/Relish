import { test } from "node:test";
import assert from "node:assert/strict";
import { crash_event } from "../apps/mobile/src/crashEvent.ts";
import { watch_failures } from "../server/crash_events.js";

test("screen failures keep numeric bundle positions and discard sensitive context", () => {
  const secret = "person@example.invalid private question password token photo document answer";
  const event = crash_event(secret+"\n at hidden (address at index.android.bundle:1:456)\n at "+secret,"screen","android","15","1.0","9",false);
  assert.equal(event.exception.values[0].stacktrace.frames[0].colno,456);
  assert.doesNotMatch(JSON.stringify(event), /person|private|password|token|photo|document|answer|hidden/);
  assert.equal(event.contexts.app.app_build,"9");
});
test("server sends first and spike signals without repeated alerts or response bodies", () => {
  const events=[];
  const observe=watch_failures({SERVER_CRASH_DSN:"https://"+"a".repeat(32)+"@o1.ingest.sentry.io/1"},
    async (_url,init)=>events.push(JSON.parse(init.body)),()=>1000);
  observe(400);
  for(let i=0;i<15;i++)observe(502);
  assert.deepEqual(events.map(e=>e.tags.frequency),["new","spike"]);
});
