// The one recipe card, everywhere (Home's rows, Explore's rows and grids, See all, search results, Saved, pantry
// matches, Related): the photo fills the card, a soft dark shade rises behind the words at the bottom, and the title
// (two lines at most) and one detail line ("30 min · 294 cal") are written over it in white. Badges ("Healthy
// choice", "Alcohol-free") are small dark pills on the photo's top-left corner; the bookmark, or the tick while choosing
// several, sits top-right. Without a photo, the app's art (RecipeCover) fills the card instead, with the same words over it.
//
// Readable on any photo: the words sit on at least PHOTO_SHADE black over the picture (white text then has 4.5:1 or
// more even over a white photo; tests/recipeCards checks it), and the pills use the same shade.
import { LinearGradient } from "expo-linear-gradient";
import { useState, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { compact_recipe_title } from "../recipes/compactRecipeTitle";
import { format_minutes } from "../recipes/format";
import type { Kind } from "../recipes/types";
import { RecipeCover } from "./RecipeCover";
import { BADGE_LABELS, type Badge } from "../health/badges";
import { spoken_badges } from "../health/HealthBadges";
import { breakable } from "./breakable";
import { title_size } from "./titleSize";
import { serif } from "./serif";
import { pressed_style } from "./pressed";

/** The black behind the words and the badge pills, as an opacity over the photo. */
export const PHOTO_SHADE = 0.72;
export const PHOTO_TEXT = "#FFFFFF";
export const PHOTO_DETAIL = "#E4E4E7";
const SHADE = `rgba(0, 0, 0, ${PHOTO_SHADE})`;

export function PhotoCard({
  title,
  kind,
  minutes,
  time,
  photoUri,
  photoSource,
  fallbackUri = null,
  render_fallback,
  cover_id,
  width,
  height,
  onPress,
  onLongPress,
  longPressHint,
  longPressLabel,
  checked,
  badges = [],
  details = [],
  match,
  spoken,
  hint,
  testID,
  children,
}: {
  title: string;
  kind: Kind;
  minutes: number;
  /** The time as written on the card, when not simply `minutes` ("Under 1 min", "Time unavailable"). Empty: no time. */
  time?: string;
  photoUri: string | null;
  /** A photo bundled with the app, used instead of photoUri. */
  photoSource?: number | null;
  /** Tried when photoUri can't be shown (a kept copy that's gone), before the app's art. */
  fallbackUri?: string | null;
  /** Custom art shown when neither URI is available. */
  render_fallback?: (height: number) => ReactNode;
  /** Picks the art's colour when there is no photo (defaults to the title). */
  cover_id?: string;
  width: number;
  /** Every card in a row has this height; very large text can make a card taller, and its row grows with it. */
  height: number;
  onPress: () => void;
  /** A second action (Saved: move to a folder), also offered to screen readers as a named action. */
  onLongPress?: () => void;
  longPressHint?: string;
  /** That action's short name in a screen reader's menu ("Move to folder"). Defaults to the hint. */
  longPressLabel?: string;
  /** While choosing several cards: whether this one is chosen. The card is then a checkbox. */
  checked?: boolean;
  /** Pills on the photo's top-left corner, said once by screen readers (already limited by card_badges). */
  badges?: readonly Badge[];
  /** More of the detail line after the time: "294 cal", "1.5 drinks". */
  details?: readonly string[];
  /** How much of it is in the pantry ("2 of 4 ✓"), on its own line so a narrow card never cuts it off. */
  match?: string;
  /** The whole spoken label, when the card has more to say than its title, kind, time and badges. */
  spoken?: string;
  hint?: string;
  testID?: string;
  /** Buttons over the photo's top-right corner (the bookmark, Saved's tick). */
  children?: ReactNode;
}) {
  const { fontScale } = useWindowDimensions();
  const display = compact_recipe_title(title);
  // Said by screen readers only: the photo already shows whether it is a meal or a drink (Ben, 2026-11-20).
  const kind_word = kind === "cocktail" ? "Drink" : "Meal";
  const shown_time = time ?? format_minutes(minutes);
  // Addresses that failed to load, so a missing photo falls back instead of leaving an empty card.
  const [failed, set_failed] = useState<string[]>([]);
  // The card's own height (bundled photos need an exact size on Android, or they are sized from the picture).
  const [card_height, set_card_height] = useState(height);
  const uri = [photoUri, fallbackUri].find((u): u is string => !!u && !failed.includes(u)) ?? null;
  const roomy = fontScale > 1.4;
  return (
    <View style={{ width, minHeight: height }} testID={testID}>
      <Pressable
        accessibilityRole={checked === undefined ? "button" : "checkbox"}
        accessibilityState={checked === undefined ? undefined : { checked }}
        accessibilityLabel={
          spoken ??
          [
            `${title}. ${kind_word}${spoken_badges(badges)}`,
            [shown_time, ...details.map((d) => d.replace(/ cal$/, " calories")), match].filter(Boolean).join(", "),
          ]
            .filter(Boolean)
            .join(". ") + "."
        }
        accessibilityHint={hint ?? longPressHint}
        accessibilityActions={onLongPress ? [{ name: "longpress", label: longPressLabel ?? longPressHint ?? "More" }] : undefined}
        onAccessibilityAction={onLongPress ? (e) => e.nativeEvent.actionName === "longpress" && onLongPress() : undefined}
        onPress={onPress}
        onLongPress={onLongPress}
        onLayout={(e) => set_card_height(e.nativeEvent.layout.height)}
        style={({ pressed }) => [styles.card, { width, minHeight: height }, pressed_style(pressed)]}
        testID="photo-card"
      >
        <View style={StyleSheet.absoluteFill} testID="photo-card-photo">
          {photoSource ? (
            <Image source={photoSource} style={[StyleSheet.absoluteFill, { width, height: card_height }]} resizeMode="cover" />
          ) : uri ? (
            <Image
              source={{ uri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              onError={() => set_failed((list) => [...list, uri])}
            />
          ) : (
            (render_fallback?.(card_height) ?? (
              <RecipeCover id={cover_id ?? title} title={title} kind={kind} width={width} height={card_height} />
            ))
          )}
        </View>
        {badges.length > 0 && (
          <View
            // Room for the bookmark on the right only when the card has one.
            style={[styles.badges, { right: children ? 52 : 8 }]}
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            testID="card-badges"
          >
            {badges.map((badge) => (
              <View key={badge} style={styles.pill} testID="card-badge">
                <Text style={styles.pillText}>{breakable(BADGE_LABELS[badge])}</Text>
              </View>
            ))}
          </View>
        )}
        {/* A soft fade into the shade, then the words on the shade itself. */}
        <View style={styles.footer} testID="photo-card-footer">
          <LinearGradient colors={["rgba(0,0,0,0)", SHADE]} style={styles.fade} pointerEvents="none" testID="photo-card-fade" />
          <Text style={[styles.title, { fontSize: title_size(display.name, width - 24, fontScale) }]} numberOfLines={roomy ? undefined : 2}>
            {display.name}
          </Text>
          <Text style={styles.meta} numberOfLines={roomy ? undefined : 1} testID="photo-card-detail">
            {[display.detail, shown_time, ...details].filter(Boolean).join(" · ")}
          </Text>
          {!!match && (
            <Text style={[styles.meta, styles.match]} testID="photo-card-match">
              {match}
            </Text>
          )}
        </View>
      </Pressable>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, overflow: "hidden", justifyContent: "flex-end", flexGrow: 1 },
  badges: { position: "absolute", top: 8, left: 8, flexDirection: "row", flexWrap: "wrap", gap: 4 },
  pill: { backgroundColor: SHADE, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, maxWidth: "100%" },
  pillText: { color: PHOTO_TEXT, fontSize: 12, lineHeight: 16, fontWeight: "700", flexShrink: 1 },
  footer: { backgroundColor: SHADE, paddingHorizontal: 12, paddingBottom: 12, paddingTop: 4, marginTop: 48 },
  fade: { position: "absolute", left: 0, right: 0, top: -48, height: 48 },
  title: { color: PHOTO_TEXT, fontSize: 16, ...serif },
  match: { color: PHOTO_TEXT, fontWeight: "700" },
  meta: { color: PHOTO_DETAIL, fontSize: 12, lineHeight: 16, marginTop: 2 },
});
