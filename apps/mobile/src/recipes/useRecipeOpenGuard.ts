import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";
const locks = new WeakSet<object>();
/** A synchronous screen lock shared by all cards using an account's recipe request owner. */
export function useRecipeOpenGuard(owner?: object) {
  const locked = useRef(false);
  useFocusEffect(
    useCallback(() => {
      locked.current = false;
      if (owner) locks.delete(owner);
    }, [owner]),
  );
  const claim = useCallback(() => {
    if (locked.current || (owner && locks.has(owner))) return false;
    locked.current = true;
    if (owner) locks.add(owner);
    return true;
  }, [owner]);
  const release = useCallback(() => {
    locked.current = false;
    if (owner) locks.delete(owner);
  }, [owner]);
  return { claim, release };
}
