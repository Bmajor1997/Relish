// What "Report this recipe" is about, handed from the recipe screen to the report screen (src/app/report.tsx).
// The report opens as its own screen, not a pop-up, because some Android phones never draw a pop-up opened over the
// recipe screen, so the tap looked like it did nothing. Kept in memory only: nothing here is saved on the phone.
import type { Kind, Recipe } from "./types";

/** The recipe being reported, as the person saw it: the version on screen and its serving size. */
export type ReportSubject = { kind: Kind; dish: string; diet?: string | null; recipe?: Recipe; servings?: number; result?: string };

let subject: ReportSubject | null = null;
const sent = new Set<string>();

/** One report per dish and version, so a sent report shows its thank-you on that recipe for the rest of the session. */
export const report_key = (s: Pick<ReportSubject, "kind" | "dish" | "diet" | "result">) =>
  `${s.kind}|${s.dish}|${s.diet ?? ""}|${s.result ?? ""}`;

export function start_report(next: ReportSubject): void {
  subject = next;
}

export function report_subject(): ReportSubject | null {
  return subject;
}

export function mark_report_sent(s: ReportSubject): void {
  sent.add(report_key(s));
}

export function report_was_sent(s: Pick<ReportSubject, "kind" | "dish" | "diet" | "result">): boolean {
  return sent.has(report_key(s));
}
