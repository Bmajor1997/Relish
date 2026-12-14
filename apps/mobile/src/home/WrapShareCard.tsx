import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Rect, Text as SvgText } from "react-native-svg";
import type { SundayWrap } from "../log/sundayWrap";
import { Button } from "../ui/theme";
import { WRAP_INK, wrap_range } from "./WrapVisuals";

export function WrapShareCard({ wrap, show_calories }: { wrap: SundayWrap; show_calories: boolean }) {
  const picture = useRef<Svg>(null);
  const sharing = useRef(false);
  const [busy, set_busy] = useState(false);
  const [error, set_error] = useState("");
  const totals =
    show_calories && wrap.total !== null
      ? `${wrap.total_partial ? "At least " : wrap.total_estimated ? "About " : ""}${wrap.total.toLocaleString()} calories logged`
      : "";
  const on_track =
    show_calories && wrap.on_track !== null && wrap.complete_days > 0
      ? `On track ${wrap.on_track} of ${wrap.complete_days} ${wrap.complete_days === 1 ? "day" : "days"}`
      : "";

  const share = async () => {
    if (sharing.current || !picture.current) return;
    const image = picture.current;
    sharing.current = true;
    set_busy(true);
    set_error("");
    try {
      const [disk, system] = await Promise.all([import("expo-file-system"), import("expo-sharing")]);
      if (!(await system.isAvailableAsync())) throw new Error("Sharing unavailable");
      const png = await new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Image capture timed out")), 5000);
        try {
          image.toDataURL(
            (data) => {
              clearTimeout(timeout);
              if (data) resolve(data);
              else reject(new Error("Image is empty"));
            },
            { width: 960, height: 720 },
          );
        } catch (cause) {
          clearTimeout(timeout);
          reject(cause);
        }
      });
      const file = new disk.File(disk.Paths.cache, "Relish-weekly-wrap.png");
      await file.write(png.replace(/^data:image\/png;base64,/, ""), { encoding: "base64" });
      await system.shareAsync(file.uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: "Share your Relish wrap-up" });
    } catch {
      set_error("Couldn’t share your recap image. Please try again.");
    } finally {
      sharing.current = false;
      set_busy(false);
    }
  };

  return (
    <View style={styles.actions}>
      <Svg
        ref={picture}
        width="100%"
        height={216}
        viewBox="0 0 320 240"
        accessible
        accessibilityLabel={`Relish. ${wrap_range(wrap)}. ${wrap.logged_days} of 7 days logged. ${totals}. ${on_track}`}
      >
        <Rect width={320} height={240} fill="#482343" rx={18} />
        <Circle cx={309} cy={43} r={74} stroke="#CF806A" strokeWidth={2} fill="none" />
        <Circle cx={309} cy={43} r={57} stroke="#CF806A" strokeWidth={2} fill="none" />
        <SvgText x={20} y={38} fill={WRAP_INK} fontSize={28} fontFamily="serif">
          Relish
        </SvgText>
        <SvgText x={20} y={66} fill={WRAP_INK} fontSize={14}>
          {wrap_range(wrap)}
        </SvgText>
        <SvgText x={20} y={119} fill="#FFCD8B" fontSize={44} fontFamily="serif">{`${wrap.logged_days} of 7`}</SvgText>
        <SvgText x={20} y={144} fill={WRAP_INK} fontSize={16}>
          Days logged
        </SvgText>
        {!!totals && (
          <SvgText x={20} y={184} fill={WRAP_INK} fontSize={15}>
            {totals}
          </SvgText>
        )}
        {!!on_track && (
          <SvgText x={20} y={208} fill={WRAP_INK} fontSize={15}>
            {on_track}
          </SvgText>
        )}
      </Svg>
      <Button label="Share image" variant="secondary" busy={busy} onPress={() => void share()} />
      {!!error && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 8 },
  error: { color: WRAP_INK, fontSize: 14 },
});
