import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Keyboard, Modal } from "react-native";
import { claim_sheet, new_sheet_id, release_sheet } from "./sheetStack";

const ParentSheet = createContext<number | null>(null);

/**
 * The one Modal every bottom sheet and pop-up uses (KitchenSheet, the plan and recipe pickers, the edit sheets, the camera).
 * - Only one is open at a time: opening a sheet closes any other (but never the sheet it was opened from).
 * - Closing, by any path, hides the keyboard first, so no window is left holding keyboard focus.
 * - The root layout closes every sheet when the screen changes (close_all_sheets).
 * - The status and navigation bars are treated the same way by every sheet.
 */
export function SheetModal({
  visible = true,
  on_close,
  on_show,
  animation = "slide",
  transparent = true,
  children,
}: {
  visible?: boolean;
  /** False for a full-screen page (the onboarding tour's recipe and Premium pages). */
  transparent?: boolean;
  on_close: () => void;
  on_show?: () => void;
  animation?: "slide" | "none" | "fade";
  children: ReactNode;
}) {
  if (!visible) return null;
  return (
    <OpenSheet on_close={on_close} on_show={on_show} animation={animation} transparent={transparent}>
      {children}
    </OpenSheet>
  );
}

function OpenSheet({
  on_close,
  on_show,
  animation,
  transparent,
  children,
}: {
  on_close: () => void;
  on_show?: () => void;
  animation: "slide" | "none" | "fade";
  transparent: boolean;
  children: ReactNode;
}) {
  const parent = useContext(ParentSheet);
  const latest = useRef(on_close);
  useLayoutEffect(() => {
    latest.current = on_close;
  });
  const close = () => {
    hide_keyboard();
    latest.current();
  };
  // The id exists from the first render, so a sheet opened from inside this one knows not to close it.
  const [id] = useState(new_sheet_id);
  useLayoutEffect(() => {
    claim_sheet(
      id,
      () => {
        hide_keyboard();
        latest.current();
      },
      parent,
    );
    return () => {
      release_sheet(id);
      hide_keyboard();
    };
  }, [id, parent]);
  return (
    <ParentSheet.Provider value={id}>
      <Modal
        transparent={transparent}
        visible
        animationType={animation}
        onRequestClose={close}
        onShow={on_show}
        statusBarTranslucent
        navigationBarTranslucent
      >
        {children}
      </Modal>
    </ParentSheet.Provider>
  );
}

function hide_keyboard() {
  Keyboard.dismiss();
}
