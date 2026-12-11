// "Move to folder" for a saved recipe (Premium): one of the account's folders, a new one, or no folder.
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Chip, useTheme, useThemedStyles, type Palette } from "../ui/theme";

export function FolderSheet({
  title,
  current,
  folders,
  on_choose,
  on_close,
}: {
  /** The recipe being moved. */
  title: string;
  current: string | null;
  folders: string[];
  on_choose: (folder: string | null) => void;
  on_close: () => void;
}) {
  const { colors, type } = useTheme();
  const styles = useThemedStyles(create_styles);
  const insets = useSafeAreaInsets();
  const [name, set_name] = useState("");
  const typed = name.trim().slice(0, 40);
  return (
    <Modal transparent visible animationType="slide" onRequestClose={on_close} statusBarTranslucent>
      <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={on_close} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal>
        <Text style={type.heading} accessibilityRole="header">
          Move to folder
        </Text>
        <Text style={type.muted} numberOfLines={2}>
          {title}
        </Text>
        <ScrollView horizontal={false} style={{ maxHeight: 220 }} contentContainerStyle={styles.chips}>
          <Chip label="No folder" selected={current === null} onPress={() => on_choose(null)} />
          {folders.map((f) => (
            <Chip key={f} label={f} selected={current === f} onPress={() => on_choose(f)} />
          ))}
        </ScrollView>
        <TextInput
          value={name}
          onChangeText={set_name}
          placeholder="New folder, e.g. Weeknight"
          placeholderTextColor={colors.muted}
          style={styles.input}
          maxLength={40}
          accessibilityLabel="New folder name"
          returnKeyType="done"
          onSubmitEditing={() => typed && on_choose(typed)}
        />
        <Button label={typed ? `Move to “${typed}”` : "Create folder"} disabled={!typed} onPress={() => on_choose(typed)} />
      </View>
    </Modal>
  );
}

const create_styles = (colors: Palette) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
    sheet: { backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 8 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingVertical: 12 },
    input: {
      minHeight: 50,
      borderRadius: 14,
      backgroundColor: colors.surface,
      paddingHorizontal: 16,
      color: colors.text,
      fontSize: 16,
      marginTop: 8,
    },
  });
