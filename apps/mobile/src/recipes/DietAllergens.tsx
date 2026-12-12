import Ionicons from "@expo/vector-icons/Ionicons";
import { useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Pressable, Text, View } from "react-native";
import { ActionRow } from "../ui/ActionRow";
import { KitchenSheet } from "../ui/KitchenHeader";
import { useTheme } from "../ui/theme";
import { DIETS, type Diet, type Recipe } from "./types";
import type { MakeItChip } from "./makeIt";
import { possible_allergen_line } from "./allergenRisk";

export const diet_name = (diet: string) => (diet === "non-alcoholic" ? "Non-alcoholic" : diet.replace(/^./, (c) => c.toUpperCase()));

export function DietAllergens({
  recipe,
  fits,
  versions,
  locked,
  busy,
  mine,
  on_choose,
}: {
  recipe: Recipe;
  fits: readonly Diet[];
  versions: readonly MakeItChip[];
  locked: boolean;
  busy: boolean;
  mine: boolean;
  on_choose: (chip: MakeItChip) => void;
}) {
  const { colors, type } = useTheme();
  const [sheet, set_sheet] = useState<"versions" | "allergens" | null>(null);
  const versions_button = useRef<ComponentRef<typeof Pressable>>(null);
  const about_button = useRef<ComponentRef<typeof Pressable>>(null);
  function close() {
    const opener = sheet === "versions" ? versions_button : about_button;
    set_sheet(null);
    setTimeout(() => {
      if (opener.current) AccessibilityInfo.sendAccessibilityEvent(opener.current, "focus");
    }, 0);
  }
  const tag = { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.surface };
  const rows = [...DIETS, ...versions.filter((v) => v.key === "non-vegetarian" || v.key === "non-vegan").map((v) => v.key)];
  const maybe = possible_allergen_line(recipe);
  return (
    <View testID="diet-allergens">
      <Text style={type.heading} accessibilityRole="header">
        Diet & allergens
      </Text>
      {!!fits.length && (
        <>
          <Text style={type.body}>Fits</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {fits.map((diet) => (
              <View key={diet} style={tag} accessible accessibilityLabel={`Fits ${diet_name(diet)}`}>
                <Text style={type.body}>✓ {diet_name(diet)}</Text>
              </View>
            ))}
          </View>
        </>
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        {recipe.allergens.length ? (
          recipe.allergens.map((allergen) => (
            <View key={allergen} style={tag} accessible accessibilityLabel={`Contains ${allergen}`}>
              <Text style={type.body}>Contains: {allergen}</Text>
            </View>
          ))
        ) : (
          <Text style={type.body}>No major allergens listed</Text>
        )}
      </View>
      <Pressable
        ref={about_button}
        accessibilityRole="button"
        accessibilityLabel="About allergens"
        accessibilityHint="Opens the allergen notice"
        onPress={() => set_sheet("allergens")}
        style={{ minHeight: 44, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8 }}
      >
        <Ionicons name="information-circle-outline" size={20} color={colors.muted} accessible={false} />
        <Text style={type.muted}>About allergens</Text>
      </Pressable>
      <ActionRow
        button_ref={versions_button}
        icon="options-outline"
        title="Diet versions"
        hint="Opens all diet versions and their availability"
        onPress={() => set_sheet("versions")}
      />
      {sheet && (
        <KitchenSheet title={sheet === "versions" ? "Diet versions" : "About allergens"} on_close={close} animation="none">
          {sheet === "allergens" ? (
            <>
              {!!maybe && <Text style={type.body}>{maybe}</Text>}
              <Text style={type.body}>
                {mine
                  ? "Worked out from the ingredients you wrote. Check labels if allergies matter. Leaving an ingredient out doesn't remove traces of it from shared kitchens or packaged foods."
                  : "A photo can't show every ingredient. Check labels if allergies matter. Leaving an ingredient out doesn't remove traces of it from shared kitchens or packaged foods."}
              </Text>
            </>
          ) : (
            rows.map((key) => {
              const version = versions.find((v) => v.key === key);
              const already = fits.includes(key as Diet);
              const selected = Boolean(version?.selected);
              const lock = Boolean(version && locked && version.premium);
              const available = Boolean(version) && !already && !selected;
              const status = selected
                ? "Selected"
                : already
                  ? "Already fits"
                  : lock
                    ? "Premium"
                    : version
                      ? "Version available"
                      : "Not available";
              const name = version?.label ?? diet_name(key);
              return (
                <Pressable
                  testID={`diet-version-${key}`}
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={`${name}, ${status}`}
                  accessibilityState={{ selected, disabled: !available || busy, busy }}
                  disabled={!available || busy}
                  accessibilityHint={available ? (lock ? "Opens Premium" : "Shows this diet version") : undefined}
                  onPress={() => {
                    close();
                    if (version) on_choose(version);
                  }}
                  style={{ minHeight: 56, paddingVertical: 12, flexDirection: "row", gap: 12, alignItems: "center" }}
                >
                  <Text style={[type.body, { flex: 1 }]}>{name}</Text>
                  {(already || selected || lock) && (
                    <Ionicons
                      name={lock && !already && !selected ? "lock-closed" : "checkmark"}
                      size={18}
                      color={colors.muted}
                      accessible={false}
                    />
                  )}
                  <Text style={[type.muted, { flexShrink: 1 }]}>{status}</Text>
                </Pressable>
              );
            })
          )}
        </KitchenSheet>
      )}
    </View>
  );
}
