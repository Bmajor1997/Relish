// Changes to one stored list run one at a time. Each change reads the list and writes it back, so two changes that
// overlap would each start from the same old list and the second write would lose the first. The queue belongs to the
// storage and the account's key, not to one store object: the app makes a new store when the account changes (or
// signs back in), and a write still pending from the old object must finish before the new one reads.
const queues = new WeakMap<object, Map<string, Promise<unknown>>>();

/** Runs `change` after every earlier change to `key` in `storage`, whichever store object started it. */
export function one_at_a_time_for(storage: object, key: string) {
  let pending = queues.get(storage);
  if (!pending) {
    pending = new Map();
    queues.set(storage, pending);
  }
  const keyed = pending;
  return <T>(change: () => Promise<T>): Promise<T> => {
    const run = (keyed.get(key) ?? Promise.resolve()).then(change);
    // A failed change doesn't stop the ones after it.
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    keyed.set(key, settled);
    void settled.then(() => {
      if (keyed.get(key) === settled) keyed.delete(key);
    });
    return run;
  };
}
