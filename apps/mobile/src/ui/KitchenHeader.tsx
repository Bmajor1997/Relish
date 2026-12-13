import Ionicons from "@expo/vector-icons/Ionicons";
import { useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionRow } from "./ActionRow";
import { IconAction } from "./IconAction";
import { SheetModal } from "./SheetModal";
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
  action_word,
  extra,
  bare = false,
}: {
  /** A word written under the ⋯ button ("More"), for a header that also has other icon buttons with words. */
  action_word?: string;
  /** Other icon buttons, before ⋯ (the shopping list's Share). */
  extra?: ReactNode;
  /** Only the trailing button, for a card's own header row (the Log's Today card). */
  bare?: boolean;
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
  const button = action_word ? (
    <IconAction
      icon="ellipsis-horizontal"
      word={action_word}
      accessibility_label={action_label ?? action_word}
      hint="Opens a sheet with help and available actions"
      on_press={on_action ?? (() => set_open(true))}
    />
  ) : (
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
        color={colors.text}
        accessible={false}
      />
    </Pressable>
  );
  return (
    <>
      {bare ? (
        button
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
            {!!count && (
              <Text style={[type.body, { fontWeight: "600" }]} accessibilityRole="header">
                {count}
              </Text>
            )}
            {!!note && <Text style={type.muted}>{note}</Text>}
          </View>
          {extra}
          {button}
        </View>
      )}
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

export function KitchenSheet({
  title,
  on_close,
  children,
  footer,
  keyboard_height = 0,
  animation = "slide",
  close_disabled = false,
}: {
  title: string;
  on_close: () => void;
  children: ReactNode;
  footer?: ReactNode;
  keyboard_height?: number;
  animation?: "slide" | "none";
  close_disabled?: boolean;
}) {
  const { colors, type } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <SheetModal animation={animation} on_close={on_close} on_show={() => AccessibilityInfo.announceForAccessibility(title)}>
      <View style={{ flex: 1, paddingBottom: keyboard_height, backgroundColor: colors.scrim }}>
        <Pressable accessible={false} disabled={close_disabled} onPress={on_close} style={{ flex: 1 }} />
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: colors.background,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: keyboard_height > 0 ? 8 : insets.bottom + 16,
            maxHeight: keyboard_height > 0 ? "100%" : footer ? "90%" : "85%",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text style={[type.heading, { flex: 1 }]} accessibilityRole="header">
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close sheet"
              disabled={close_disabled}
              onPress={on_close}
              style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="close" size={22} color={colors.text} accessible={false} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }}>
            {children}
          </ScrollView>
          {footer && <View style={{ marginTop: 8, flexShrink: 0 }}>{footer}</View>}
        </View>
      </View>
    </SheetModal>
  );
}
