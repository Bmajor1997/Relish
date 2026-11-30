// The recipe page's "Plant-packed" label (the same green badge as the cards): shown only for a meal that meets the rule in vegetableForward.ts,
// worked out from the version on screen (so a vegan version can have it when the regular one doesn't). "What counts?"
// opens the rules in place: pop-ups don't show over the recipe screen on some Android phones.
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { CardLabel } from "../ui/CardLabel";
import { useTheme } from "../ui/theme";
import type { Kind } from "./types";
import {
  is_vegetable_forward,
  type RuleRecipe,
  VEGETABLE_FORWARD,
  VEGETABLE_FORWARD_CRITERIA,
  VEGETABLE_FORWARD_NOTE,
} from "./vegetableForward";

export function VegetableForwardLabel({ recipe, kind }: { recipe: RuleRecipe; kind: Kind }) {
  const { colors, type } = useTheme();
  const [open, set_open] = useState(false);
  if (!is_vegetable_forward(recipe, kind)) return null;
  return (
    <View style={{ marginTop: 16 }}>
      <View accessible accessibilityLabel={`${VEGETABLE_FORWARD}. ${VEGETABLE_FORWARD_NOTE}`}>
        <CardLabel label={VEGETABLE_FORWARD} />
        <Text style={[type.muted, { marginTop: 6 }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {`Ingredient-based selection. ${VEGETABLE_FORWARD_NOTE}`}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel="What counts as plant-packed?"
        hitSlop={10}
        onPress={() => set_open((v) => !v)}
        style={{ alignSelf: "flex-start", marginTop: 6, minHeight: 32, justifyContent: "center" }}
      >
        <Text style={{ color: colors.accentInk, fontWeight: "600" }}>{open ? "Hide what counts" : "What counts?"}</Text>
      </Pressable>
      {open && (
        <View style={{ marginTop: 4, gap: 4 }}>
          {VEGETABLE_FORWARD_CRITERIA.map((line) => (
            <Text key={line} style={type.muted}>
              {`• ${line}`}
            </Text>
          ))}
          <Text style={[type.muted, { marginTop: 4 }]}>
            Based on USDA MyPlate (half your plate fruits and vegetables), American Heart Association advice on frying, and the World Health
            Organization on processed meat.
          </Text>
        </View>
      )}
    </View>
  );
}
