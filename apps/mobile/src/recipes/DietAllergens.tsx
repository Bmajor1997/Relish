// "Diet & allergens" on the recipe page: soft green "Fits" tags with a check, neutral "Contains" tags with a small alert
// icon, the allergen notice, and the "Diet versions" sheet. Every tag says its status in words to screen readers
// ("Fits gluten-free", "Contains milk"), so nothing depends on the green or the icon alone.
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Pressable, Text, View } from "react-native";
import { ActionRow } from "../ui/ActionRow";
import { KitchenSheet } from "../ui/KitchenHeader";
import { pressed_style } from "../ui/pressed";
import { useTheme } from "../ui/theme";
import { DIETS, type Diet, type Kind, type Recipe } from "./types";
import { DESCRIPTIONS, version_icon, type MakeItChip, type MakeItKey } from "./makeIt";
import { possible_allergen_line } from "./allergenRisk";
import { type Plan, version_locked } from "./premiumVersions";
import { VersionIcon } from "./MakeItRow";

export const diet_name = (diet: string) => (diet === "non-alcoholic" ? "Non-alcoholic" : diet.replace(/^./, (c) => c.toUpperCase()));

/** A row's status in the Diet versions sheet, as shown and as read aloud. */
export type VersionStatus = "Viewing" | "Already fits" | "Premium" | "Version available" | "Not available";

/**
 * The rows of the Diet versions sheet. Non-alcoholic is only listed for drinks: a meal is never offered an alcohol-free
 * version, and isn't told it's "Not available" either. The "add meat / add dairy" versions follow the diets.
 */
export function version_rows(kind: Kind, versions: readonly MakeItChip[]): MakeItKey[] {
  const diets = DIETS.filter((d) => d !== "non-alcoholic" || kind === "cocktail");
  return [...diets, ...versions.filter((v) => v.key === "non-vegetarian" || v.key === "non-vegan").map((v) => v.key)];
}

/** One row's status: the version on screen is "Viewing"; a lock ("Premium") only when this person can't open it. */
export function version_status(key: MakeItKey, version: MakeItChip | undefined, fits: readonly Diet[], plan: Plan): VersionStatus {
  if (version?.selected) return "Viewing";
  if (fits.includes(key as Diet)) return "Already fits";
  if (!version) return "Not available";
  return version_locked(version, plan) ? "Premium" : "Version available";
}

export function DietAllergens({
  recipe,
  kind,
  fits,
  versions,
  plan,
  busy,
  mine,
  on_choose,
}: {
  recipe: Recipe;
  kind: Kind;
  fits: readonly Diet[];
  versions: readonly MakeItChip[];
  /** The account's plan, from the same allowance the version opening checks. */
  plan: Plan;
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
  const tag = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    minHeight: 32,
    maxWidth: "100%" as const,
  };
  const tag_text = { fontSize: 14, lineHeight: 20, fontWeight: "600" as const, flexShrink: 1 };
  const rows = version_rows(kind, versions);
  const maybe = possible_allergen_line(recipe);
  return (
    <View testID="diet-allergens">
      <Text style={type.heading} accessibilityRole="header">
        Diet & allergens
      </Text>
      {!!fits.length && (
        <>
          <Text style={type.label}>Fits</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {fits.map((diet) => (
              <View
                key={diet}
                testID={`fits-${diet}`}
                style={[tag, { backgroundColor: colors.fits_bg }]}
                accessible
                accessibilityLabel={`Fits ${diet_name(diet)}`}
              >
                <Ionicons name="checkmark" size={16} color={colors.fits_text} accessible={false} />
                <Text style={[tag_text, { color: colors.fits_text }]}>{diet_name(diet)}</Text>
              </View>
            ))}
          </View>
        </>
      )}
      <Text style={[type.label, { marginTop: 16 }]}>Contains</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
        {recipe.allergens.length ? (
          recipe.allergens.map((allergen) => (
            <View
              key={allergen}
              testID={`contains-${allergen}`}
              style={[tag, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }]}
              accessible
              accessibilityLabel={`Contains ${allergen}`}
            >
              <Ionicons name="alert-circle-outline" size={16} color={colors.muted} accessible={false} />
              <Text style={[tag_text, { color: colors.text }]}>{allergen}</Text>
            </View>
          ))
        ) : (
          <Text style={type.muted}>No major allergens listed</Text>
        )}
      </View>
      <Pressable
        ref={about_button}
        accessibilityRole="button"
        accessibilityLabel="About allergens"
        accessibilityHint="Opens the allergen notice"
        onPress={() => set_sheet("allergens")}
        style={({ pressed }) => [
          { minHeight: 44, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
          pressed_style(pressed),
        ]}
      >
        <Ionicons name="information-circle-outline" size={20} color={colors.muted} accessible={false} />
        <Text style={[type.muted, { textDecorationLine: "underline" }]}>About allergens</Text>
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
              const status = version_status(key, version, fits, plan);
              const viewing = status === "Viewing";
              const available = status === "Version available" || status === "Premium";
              const lock = status === "Premium";
              const name = version?.label ?? diet_name(key);
              const description = DESCRIPTIONS[key];
              return (
                <Pressable
                  testID={`diet-version-${key}`}
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={`${name}. ${description}. ${status}`}
                  accessibilityState={{ selected: viewing, disabled: !available || busy, busy }}
                  disabled={!available || busy}
                  accessibilityHint={available ? (lock ? "Opens Premium" : "Shows this diet version") : undefined}
                  onPress={() => {
                    close();
                    if (version) on_choose(version);
                  }}
                  style={({ pressed }) => [
                    { minHeight: 56, paddingVertical: 12, flexDirection: "row", gap: 12, alignItems: "center" },
                    pressed_style(pressed),
                  ]}
                >
                  <View style={{ width: 24, alignItems: "center" }}>
                    <VersionIcon icon={version_icon(key)} color={colors.muted} behind={colors.surface} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[type.body, viewing && { fontWeight: "700" }]}>{name}</Text>
                    <Text style={type.muted}>{description}</Text>
                  </View>
                  {(viewing || status === "Already fits" || lock) && (
                    <Ionicons
                      testID={lock ? `diet-version-lock-${key}` : undefined}
                      name={lock ? "lock-closed-outline" : "checkmark"}
                      size={18}
                      color={viewing ? colors.text : colors.muted}
                      accessible={false}
                    />
                  )}
                  <Text style={[type.muted, { flexShrink: 1, textAlign: "right" }, viewing && { color: colors.text, fontWeight: "700" }]}>
                    {status}
                  </Text>
                </Pressable>
              );
            })
          )}
        </KitchenSheet>
      )}
    </View>
  );
}
