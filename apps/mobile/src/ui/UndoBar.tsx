import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import { useTheme } from "./theme";

/** A single removal snapshot, owned by the caller. Failed restores keep the bar available. */
export function UndoBar({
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
      <Text style={[type.body, { flex: 1 }]}>{message ?? `Removed ${name} · Undo`}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={undo_label ?? `Undo removing ${name}`}
        onPress={on_undo}
        style={{ minWidth: 64, minHeight: 44, justifyContent: "center", alignItems: "center" }}
      >
        <Text style={[type.body, { color: colors.accentInk, fontWeight: "700" }]}>Undo</Text>
      </Pressable>
    </View>
  );
}
