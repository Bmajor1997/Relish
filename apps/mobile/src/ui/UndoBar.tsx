import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, Text, View } from "react-native";
import { useTheme } from "./theme";

/** How long Undo stays. Long enough to read the line, find the button and press it. */
export const UNDO_MS = 12_000;
const NOTICE_MS = 5000;

/** Without `on_undo` it is a passing notice ("Added ingredients for 1 recipe."): no Undo button, gone after 5 seconds. */
type UndoProps = { name: string; on_undo?: () => void; on_expire: () => void; message?: string; undo_label?: string };
const UndoContext = createContext<((bar: UndoProps | null) => void) | null>(null);
/** Hosts scroll-content notices above a measured screen footer (which includes its safe area). */
export function UndoHost({ children, bottom }: { children?: ReactNode; bottom: number }) {
  const [bar, set_bar] = useState<UndoProps | null>(null);
  return (
    <UndoContext.Provider value={set_bar}>
      {children}
      {bar && (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom, zIndex: 20 }}>
          <UndoNotice {...bar} />
        </View>
      )}
    </UndoContext.Provider>
  );
}
export function UndoBar(props: UndoProps) {
  const host = useContext(UndoContext);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  }, [props]);
  const { name, message, undo_label } = props;
  useEffect(() => {
    if (!host) return;
    const undoable = Boolean(latest.current.on_undo);
    host({
      name,
      message,
      undo_label,
      on_undo: undoable ? () => latest.current.on_undo?.() : undefined,
      on_expire: () => latest.current.on_expire(),
    });
    return () => host(null);
  }, [host, name, message, undo_label]);
  return host ? null : <UndoNotice {...props} />;
}
/** A single removal snapshot, owned by the caller. Failed restores keep the bar available. */
function UndoNotice({
  name,
  on_undo,
  on_expire,
  message,
  undo_label,
}: {
  name: string;
  on_undo?: () => void;
  on_expire: () => void;
  message?: string;
  undo_label?: string;
}) {
  const { colors, type } = useTheme();
  const text = message ?? `Removed ${name}`;
  const undoable = Boolean(on_undo);
  // Someone using a screen reader has to travel to the button, so it waits for them until the next change or screen.
  const [screen_reader, set_screen_reader] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled().then(
      (on) => live && set_screen_reader(on),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (undoable && screen_reader) return;
    const timer = setTimeout(on_expire, undoable ? UNDO_MS : NOTICE_MS);
    return () => clearTimeout(timer);
  }, [name, on_expire, undoable, screen_reader]);
  // A passing notice is read out once as it appears (it has no button to find later).
  useEffect(() => {
    if (!on_undo) AccessibilityInfo.announceForAccessibility(text);
  }, [on_undo, text]);
  return (
    <View
      accessibilityLiveRegion={on_undo ? "polite" : "none"}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        backgroundColor: colors.raised,
        borderRadius: 16,
        paddingHorizontal: 16,
        paddingVertical: 8,
        margin: 12,
      }}
    >
      <Text style={[type.body, { flex: 1, flexShrink: 1 }]}>{text}</Text>
      {on_undo && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={undo_label ?? `Undo removing ${name}`}
          onPress={on_undo}
          style={{ minWidth: 64, minHeight: 44, justifyContent: "center", alignItems: "center" }}
        >
          <Text style={[type.body, { fontWeight: "700", textDecorationLine: "underline" }]}>Undo</Text>
        </Pressable>
      )}
    </View>
  );
}
