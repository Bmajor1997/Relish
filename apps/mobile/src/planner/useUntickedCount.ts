// How many shopping-list items aren't ticked off yet, kept current: read once, then updated by the store after every
// change made anywhere in the app (no polling). Null when signed out, while loading, or when the list can't be read.
import { useEffect, useState } from "react";
import { useApp } from "../AppContext";
import { unticked_count } from "../home/kitchenStatus";
import type { ShoppingList } from "./shoppingList";

export function useUntickedCount(): number | null {
  const { shopping } = useApp();
  // Kept with the list it came from, so another account's count is never shown after switching.
  const [state, set_state] = useState<{ list: ShoppingList | null; count: number | null }>({ list: null, count: null });
  useEffect(() => {
    if (!shopping) return;
    let live = true;
    const show = (count: number | null) => {
      if (live) set_state({ list: shopping, count });
    };
    shopping.list().then(
      (items) => show(unticked_count(items)),
      () => show(null),
    );
    const stop = shopping.subscribe((items) => show(unticked_count(items)));
    return () => {
      live = false;
      stop();
    };
  }, [shopping]);
  return shopping && state.list === shopping ? state.count : null;
}
