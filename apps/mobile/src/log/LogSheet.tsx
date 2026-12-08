import type { ReactNode } from "react";
import { KitchenSheet } from "../ui/KitchenHeader";
import { useKeyboardHeight } from "../ui/useKeyboardHeight";

export function LogSheet({
  title,
  close,
  busy,
  footer,
  children,
}: {
  title: string;
  close: () => void;
  busy: boolean;
  footer: ReactNode;
  children: ReactNode;
}) {
  const keyboard_height = useKeyboardHeight();
  return (
    <KitchenSheet
      title={title}
      on_close={busy ? () => undefined : close}
      close_disabled={busy}
      keyboard_height={keyboard_height}
      animation="none"
      footer={footer}
    >
      {children}
    </KitchenSheet>
  );
}
