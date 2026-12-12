import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useTheme } from "./theme";

type UndoProps = { name: string; on_undo: () => void; on_expire: () => void; message?: string; undo_label?: string };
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
    host({ name, message, undo_label, on_undo: () => latest.current.on_undo(), on_expire: () => latest.current.on_expire() });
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
  on_undo: () => void;
  on_expire: () => void;
  message?: string;
  undo_label?: string;
}) {
  const { colors, type } = useTheme();
  useEffect(() => {
    const timer = setTimeout(on_expire, 5000);
    return () => clearTimeout(timer);
  }, [name, on_expire]);
  return (
    <View
      accessibilityLiveRegion="polite"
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
      <Text style={[type.body, { flex: 1, flexShrink: 1 }]}>{message ?? `Removed ${name}`}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={undo_label ?? `Undo removing ${name}`}
        onPress={on_undo}
        style={{ minWidth: 64, minHeight: 44, justifyContent: "center", alignItems: "center" }}
      >
        <Text style={[type.body, { fontWeight: "700", textDecorationLine: "underline" }]}>Undo</Text>
      </Pressable>
    </View>
  );
}
