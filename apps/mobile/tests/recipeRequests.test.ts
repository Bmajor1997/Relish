// Closing the sheet has to end the request itself: the server gives the free scan back only when the phone hangs up.
import { expect, it, vi } from "vitest";
import { create_api } from "../src/api/client";
import { create_recipe_requests } from "../src/recipes/recipeRequests";

function waiting_api() {
  const fetch_impl = vi.fn(
    (_url: string, init: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")))),
  );
  const api = create_api({ baseUrl: "https://example.test", id_token: async () => "t", fetch_impl: fetch_impl as unknown as typeof fetch });
  return { api, sent: () => fetch_impl.mock.lastCall![1].signal };
}

it("ends a photo or recipe request that nobody waits for any more", async () => {
  const { api, sent } = waiting_api();
  const requests = create_recipe_requests();
  for (const start of [
    (signal: AbortSignal) => api.identify("data:image/jpeg;base64,x", signal),
    (signal: AbortSignal) => api.recipe("Soup", "meal", undefined, { signal }),
  ]) {
    const active = requests.begin();
    const answer = start(active.signal).catch(() => "ended");
    await vi.waitFor(() => expect(sent().aborted).toBe(false));
    requests.invalidate();
    expect(sent().aborted).toBe(true);
    expect(await answer).toBe("ended");
    expect(active()).toBe(false);
  }
});

it("never sends a request that ended while the sign-in was being read", async () => {
  const { api, sent } = waiting_api();
  const active = create_recipe_requests().begin;
  const controller = new AbortController();
  expect(active().signal.aborted).toBe(false);
  controller.abort();
  void api.identify("data:image/jpeg;base64,x", controller.signal).catch(() => {});
  await vi.waitFor(() => expect(sent().aborted).toBe(true));
});
