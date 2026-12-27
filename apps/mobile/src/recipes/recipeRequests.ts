// A response may publish only while the request that started it still owns the recipe flow.
export function create_recipe_requests() {
  let revision = 0;
  let running: AbortController | null = null;
  const invalidate = () => {
    revision += 1;
    // The server gives a free scan or recipe back when the phone stops waiting for the answer.
    running?.abort();
    running = null;
  };
  const capture = () => {
    const started = revision;
    return () => revision === started;
  };
  return {
    invalidate,
    capture,
    /** Takes over the flow. The result says whether it still owns it, and its signal ends a request nobody waits for. */
    begin: () => {
      invalidate();
      const controller = new AbortController();
      running = controller;
      return Object.assign(capture(), { signal: controller.signal });
    },
  };
}
export type RecipeRequests = ReturnType<typeof create_recipe_requests>;
