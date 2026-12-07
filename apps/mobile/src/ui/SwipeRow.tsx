import { useMemo, type ReactNode } from "react";
import { PanResponder, View } from "react-native";

/** No extra native dependency. Only claim deliberate horizontal gestures; vertical scrolling stays with the list. */
export function SwipeRow({ children, on_delete }: { children?: ReactNode; on_delete: () => void }) {
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => gesture.dx < -16 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2,
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx < -64) on_delete();
        },
      }),
    [on_delete],
  );
  return <View {...responder.panHandlers}>{children}</View>;
}
