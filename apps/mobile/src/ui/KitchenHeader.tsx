import Ionicons from "@expo/vector-icons/Ionicons";
import { useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionRow } from "./ActionRow";
import { useTheme } from "./theme";

/** One trailing control: actions and help share a sheet when a tab has actions. */
export function KitchenHeader({
  count,
  help,
  note,
  actions = [],
  children,
  on_action,
  action_label,
}: {
  count: string;
  help: string;
  note?: string | null;
  actions?: { title: string; icon: string; onPress: () => void }[];
  children?: ReactNode;
  on_action?: () => void;
  action_label?: string;
}) {
  const { colors, type } = useTheme();
  const [open, set_open] = useState(false);
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 }}>
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <Text style={[type.body, { fontWeight: "600" }]} accessibilityRole="header">
            {count}
          </Text>
          {!!note && <Text style={type.muted}>{note}</Text>}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action_label ?? (actions.length ? "Kitchen actions and help" : "About this section")}
          accessibilityHint="Opens a sheet with help and available actions"
          onPress={on_action ?? (() => set_open(true))}
          style={{
            minWidth: 44,
            minHeight: 44,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 22,
            backgroundColor: colors.surface,
          }}
        >
          <Ionicons
            name={actions.length || on_action ? "ellipsis-horizontal" : "information-circle-outline"}
            size={22}
            color={colors.accentInk}
            accessible={false}
          />
        </Pressable>
      </View>
      {open && (
        <KitchenSheet title="Actions and help" on_close={() => set_open(false)}>
          {actions.map((action) => (
            <ActionRow
              key={action.title}
              {...action}
              onPress={() => {
                set_open(false);
                action.onPress();
              }}
            />
          ))}
          <Text style={[type.heading, { marginTop: 16 }]} accessibilityRole="header">
            About this section
          </Text>
          <Text style={type.body}>{help}</Text>
          {children}
        </KitchenSheet>
      )}
    </>
  );
}

export function KitchenSheet({ title, on_close, children }: { title: string; on_close: () => void; children: ReactNode }) {
  const { colors, type } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent visible animationType="slide" onRequestClose={on_close}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close sheet"
        onPress={on_close}
        style={{ flex: 1, backgroundColor: colors.scrim }}
      />
      <View
        accessibilityViewIsModal
        style={{
          backgroundColor: colors.background,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          padding: 20,
          paddingBottom: insets.bottom + 16,
          maxHeight: "85%",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={[type.heading, { flex: 1 }]} accessibilityRole="header">
            {title}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close sheet"
            onPress={on_close}
            style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="close" size={22} color={colors.text} accessible={false} />
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </View>
    </Modal>
  );
}
