// Whether the app could reach its server lately, for one calm "offline" line instead of red errors on every screen.
// The API client reports each request's outcome here: a network failure or timeout marks it unreachable, and any
// answer from the server (even an error answer) marks it reachable again.
import { useSyncExternalStore } from "react";

let reachable = true;
const listeners = new Set<() => void>();

export function report_reachable(next: boolean): void {
  if (next === reachable) return;
  reachable = next;
  for (const listener of listeners) listener();
}

export const server_reachable = () => reachable;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True while the last request reached the server. */
export function useServerReachable(): boolean {
  return useSyncExternalStore(subscribe, server_reachable, server_reachable);
}
