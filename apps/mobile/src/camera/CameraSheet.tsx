// A camera that slides up from the bottom, modelled on the ChatGPT app's camera:
// big white shutter in the middle, back on the left, a three-dot menu on the right.
import Ionicons from "@expo/vector-icons/Ionicons";
import { type CameraType, CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Image,
  Linking,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CAMERA_THEME } from "../ui/theme";
import {
  CAMERA_START_TIMEOUT_MS,
  CAPTURE_FAILED,
  camera_area,
  type FlashSetting,
  flash_label,
  next_flash,
  SHEET_CLOSE_MS,
  SHEET_SPRING,
  should_dismiss,
  shutter_flash,
  usable_capture,
} from "./cameraOptions";
import { pressed_style } from "../ui/pressed";
import { SheetModal } from "../ui/SheetModal";

// The camera keeps its dark look in light mode too, like every phone camera.
const { colors, type } = CAMERA_THEME;

export type Photo = { uri: string; width: number; height: number };

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Called when the person confirms the photo they took or chose. */
  onPhoto: (photo: Photo) => void;
  confirm_label?: string;
  /** A problem to show inside the sheet, such as "That doesn't look like food", so people can retake straight away. */
  message?: string | null;
  /** Shown under the shutter, for example "2 free recipe scans left". */
  footnote?: string | null;
  onViewUsage?: () => void;
};

export function CameraSheet({ visible, onClose, onPhoto, message, footnote, onViewUsage, confirm_label = "Find recipe" }: Props) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [permission, request_permission, read_permission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [mounted, set_mounted] = useState(visible);
  const [reduceMotion, set_reduce_motion] = useState(false);
  const [menuOpen, set_menu_open] = useState(false);
  const [flash, set_flash] = useState<FlashSetting>("off");
  const [facing, set_facing] = useState<CameraType>("back");
  const [ready, set_ready] = useState(false);
  const [capture_error, set_capture_error] = useState<string | null>(null);
  const [taken, set_taken] = useState<Photo | null>(null);
  // A camera that failed to start, one that never said it was ready, and the app being in the foreground.
  const [failed, set_failed] = useState(false);
  const [timed_out, set_timed_out] = useState(false);
  const [active, set_active] = useState(AppState.currentState === "active");
  // A new key starts a fresh preview (after a retry, or when the app comes back from the background).
  const [attempt, set_attempt] = useState(0);

  // Animated values and the drag gesture are created once and kept for the sheet's lifetime.
  const [slide] = useState(() => new Animated.Value(height));
  const [backdrop] = useState(() => new Animated.Value(0));
  const [glow] = useState(() => new Animated.Value(0));
  // A drag-to-close is recorded as state, then handed to onClose after render.
  const [dragClosed, set_drag_closed] = useState(0);
  useEffect(() => {
    if (dragClosed) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragClosed]);

  // When the sheet is asked to open, show it straight away with a fresh state (React's "adjust state on prop change" pattern).
  const [wasVisible, set_was_visible] = useState(visible);
  if (visible !== wasVisible) {
    set_was_visible(visible);
    if (visible) {
      set_mounted(true);
      set_taken(null);
      set_menu_open(false);
      set_failed(false);
      set_timed_out(false);
      set_capture_error(null);
    }
  }

  // Android lets go of the camera while the app is in the background, and a preview left mounted can come back
  // black. The preview is removed in the background and started fresh when the app is back.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      const now_active = state === "active";
      set_active(now_active);
      if (now_active) {
        set_ready(false);
        set_failed(false);
        set_timed_out(false);
        set_attempt((n) => n + 1);
      }
    });
    return () => sub.remove();
  }, []);
  // The permission can change while the app is in the background (turned on in the phone's Settings), so it is read
  // again each time the app comes back and each time the camera opens, never only once.
  const read_again = useRef(read_permission);
  useEffect(() => {
    read_again.current = read_permission;
  }, [read_permission]);
  useEffect(() => {
    if (active && visible) void read_again.current().catch(() => undefined);
  }, [active, visible]);

  const area = camera_area({ permission, taken: Boolean(taken), active, ready, failed, timed_out });
  // A preview that doesn't start in time is reported instead of staying black.
  useEffect(() => {
    if (!mounted || area !== "starting") return;
    const timer = setTimeout(() => set_timed_out(true), CAMERA_START_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [mounted, area, attempt]);

  function retry_camera() {
    set_ready(false);
    set_failed(false);
    set_timed_out(false);
    set_attempt((n) => n + 1);
  }

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(set_reduce_motion, () => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", set_reduce_motion);
    return () => sub.remove();
  }, []);

  // Open: slide up with a gentle spring (or fade in with Reduce Motion). Close: slide back down, then unmount.
  const open_now = useRef(visible);
  useEffect(() => {
    open_now.current = visible;
    if (visible) {
      slide.setValue(reduceMotion ? 0 : height);
      Animated.parallel([
        reduceMotion ? Animated.delay(0) : Animated.spring(slide, { toValue: 0, useNativeDriver: true, ...SHEET_SPRING }),
        Animated.timing(backdrop, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
      return;
    }
    // Nothing to close before the first opening. An animation here would finish while hidden, and React could apply
    // its set_mounted(false) after Snap had opened the camera, which hid it for good.
    if (!mounted) return;
    Animated.parallel([
      Animated.timing(slide, {
        toValue: reduceMotion ? 0 : height,
        duration: SHEET_CLOSE_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(backdrop, { toValue: 0, duration: SHEET_CLOSE_MS, useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (!finished || open_now.current) return;
      set_mounted(false);
      set_ready(false);
    });
    // Only react to opening and closing, not to every size or setting change while open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Drag the sheet down to close it, like a native bottom sheet.
  const [drag] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_e, g) => slide.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_e, g) => {
        if (should_dismiss(g.dy, g.vy)) set_drag_closed((n) => n + 1);
        else Animated.spring(slide, { toValue: 0, useNativeDriver: true, ...SHEET_SPRING }).start();
      },
    }),
  );

  function play_flash() {
    const f = shutter_flash(reduceMotion);
    glow.setValue(0);
    Animated.sequence([
      Animated.timing(glow, { toValue: f.peak, duration: f.riseMs, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0, duration: f.fadeMs, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
  }

  // After taking or choosing a photo, it stays on screen to check: Retake, or Send.
  function finish(photo: Photo) {
    set_taken(photo);
    AccessibilityInfo.announceForAccessibility("Photo taken. Retake it, or send it to find the recipe.");
  }

  function send() {
    if (taken) onPhoto(taken);
  }

  function retake() {
    set_taken(null);
    set_ready(false);
    set_capture_error(null);
  }

  async function take_photo() {
    if (!camera.current || !ready || taken) return;
    set_menu_open(false);
    // Two signals that the photo was taken: the shutter sound and a soft white flash.
    play_flash();
    set_capture_error(null);
    const photo = await camera.current.takePictureAsync({ quality: 0.9, shutterSound: true }).catch(() => null);
    // A capture that failed, or came back without a file or a size, is never sent (and uses no free photo).
    if (!photo || !usable_capture(photo)) return set_capture_error(CAPTURE_FAILED);
    await finish({ uri: photo.uri, width: photo.width, height: photo.height });
  }

  async function choose_from_photos() {
    set_menu_open(false);
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: "images", quality: 0.9 });
    // Closing the picker is a quiet cancel; a picked photo that can't be read says so.
    if (picked.canceled) return;
    const asset = picked.assets[0];
    if (!usable_capture(asset)) return set_capture_error("That photo couldn't be opened. Choose another one.");
    set_capture_error(null);
    await finish({ uri: asset.uri, width: asset.width, height: asset.height });
  }

  if (!visible && !mounted) return null;
  const sheetHeight = Math.min(height * 0.82, height - insets.top - 24);

  return (
    <SheetModal animation="none" on_close={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdrop }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close camera" accessibilityRole="button" />
      </Animated.View>

      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.sheet,
          { height: sheetHeight, bottom: insets.bottom + 12, transform: [{ translateY: slide }], opacity: reduceMotion ? backdrop : 1 },
        ]}
        {...drag.panHandlers}
      >
        <View style={styles.handle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />

        <View style={styles.preview}>
          {area === "photo" && taken && (
            <Image source={{ uri: taken.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel="The photo you took" />
          )}
          {(area === "starting" || area === "preview") && (
            <CameraView
              key={attempt}
              ref={camera}
              style={StyleSheet.absoluteFill}
              facing={facing}
              flash={flash}
              animateShutter={false}
              onCameraReady={() => set_ready(true)}
              onMountError={() => set_failed(true)}
              accessibilityLabel="Camera preview. Point it at a meal or a drink."
            />
          )}
          {(area === "starting" || area === "checking" || area === "paused") && (
            <View style={styles.permission} pointerEvents="none" accessibilityLiveRegion="polite">
              <ActivityIndicator color="#FFFFFF" />
              <Text style={[type.body, { textAlign: "center", marginTop: 12 }]}>Starting the camera…</Text>
            </View>
          )}
          {(area === "ask" || area === "settings" || area === "unavailable") && (
            <View style={styles.permission}>
              <Text style={[type.body, { textAlign: "center" }]}>
                {area === "ask"
                  ? "Allow camera access to photograph a meal or a cocktail."
                  : area === "settings"
                    ? "Camera access is turned off for Relish. Turn it on in your phone's Settings to take a photo."
                    : "The camera isn't available right now. It may be in use by another app. Try again, or choose a photo instead."}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (area === "ask") void request_permission();
                  else if (area === "settings") void Linking.openSettings().catch(() => {});
                  else retry_camera();
                }}
                style={styles.allow}
              >
                <Text style={styles.allowText}>
                  {area === "ask" ? "Allow camera" : area === "settings" ? "Open Settings" : "Try again"}
                </Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={choose_from_photos} style={{ marginTop: 16, padding: 8 }}>
                <Text style={[type.body, { textDecorationLine: "underline" }]}>Or choose from your photos</Text>
              </Pressable>
            </View>
          )}

          {/* The soft "photo taken" flash. Not focusable, and it never blocks touches. */}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, { opacity: glow }]} />
        </View>

        {menuOpen && (
          <View style={styles.menu} accessibilityRole="menu">
            <MenuItem icon="images-outline" label="Choose from photos" onPress={choose_from_photos} />
            <MenuItem icon="flash-outline" label={flash_label(flash)} onPress={() => set_flash(next_flash(flash))} />
            <MenuItem
              icon="camera-reverse-outline"
              label={facing === "back" ? "Use front camera" : "Use back camera"}
              onPress={() => set_facing(facing === "back" ? "front" : "back")}
            />
          </View>
        )}

        {!!(message ?? capture_error) && !taken && (
          <View style={styles.message} accessibilityLiveRegion="assertive">
            <Text style={styles.messageText}>{message ?? capture_error}</Text>
          </View>
        )}

        {taken ? (
          <View style={styles.controls}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retake"
              onPress={retake}
              style={({ pressed }) => [styles.reviewButton, styles.retake, pressed_style(pressed)]}
            >
              <Ionicons name="refresh" size={22} color="#FFFFFF" />
              <Text style={styles.reviewText}>Retake</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirm_label}
              onPress={send}
              style={({ pressed }) => [styles.reviewButton, styles.send, pressed_style(pressed)]}
            >
              <Text style={[styles.reviewText, { color: colors.accentText }]}>{confirm_label}</Text>
              <Ionicons name="arrow-forward" size={22} color={colors.accentText} />
            </Pressable>
          </View>
        ) : (
          <View style={styles.controls}>
            <RoundButton icon="chevron-back" label="Close camera" onPress={onClose} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Take photo"
              accessibilityHint="Takes a photo for you to review"
              accessibilityState={{ disabled: !ready || Boolean(taken) }}
              disabled={area !== "preview"}
              onPress={take_photo}
              style={({ pressed }) => [styles.shutterRing, pressed && { transform: [{ scale: 0.92 }] }]}
            >
              <View style={[styles.shutter, (!ready || taken) && { opacity: 0.5 }]} />
            </Pressable>
            <RoundButton
              icon="ellipsis-vertical"
              label="More options"
              hint="Choose from photos, flash, and switch camera"
              expanded={menuOpen}
              onPress={() => set_menu_open(!menuOpen)}
            />
          </View>
        )}
        {!!footnote && <Text style={styles.footnote}>{footnote}</Text>}
        {onViewUsage && (
          <Pressable accessibilityRole="button" onPress={onViewUsage} style={({ pressed }) => [styles.usageLink, pressed_style(pressed)]}>
            <Text style={styles.usageLinkText}>View AI usage</Text>
          </Pressable>
        )}
      </Animated.View>
    </SheetModal>
  );
}

function RoundButton({
  icon,
  label,
  hint,
  expanded,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint?: string;
  expanded?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.round, pressed_style(pressed)]}
    >
      <Ionicons name={icon} size={30} color="#FFFFFF" />
    </Pressable>
  );
}

function MenuItem({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.menuItem, pressed_style(pressed)]}
    >
      <Ionicons name={icon} size={24} color="#FFFFFF" />
      <Text style={styles.menuText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(0,0,0,0.6)" },
  sheet: { position: "absolute", left: 10, right: 10, borderRadius: 32, backgroundColor: "#000000", overflow: "hidden" },
  handle: {
    alignSelf: "center",
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.35)",
    marginTop: 12,
    marginBottom: 8,
  },
  preview: { flex: 1, marginHorizontal: 12, borderRadius: 24, overflow: "hidden", backgroundColor: "#111111" },
  glow: { backgroundColor: "#FFFFFF" },
  permission: { flex: 1, padding: 24, alignItems: "center", justifyContent: "center" },
  allow: {
    marginTop: 20,
    minHeight: 52,
    paddingHorizontal: 24,
    borderRadius: 26,
    backgroundColor: colors.accent,
    justifyContent: "center",
  },
  allowText: { color: colors.accentText, fontSize: 16, fontWeight: "700" },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 28,
    paddingTop: 20,
    paddingBottom: 12,
  },
  footnote: { color: "#D9D9D9", fontSize: 14, textAlign: "center", paddingBottom: 16 },
  usageLink: { alignSelf: "center", justifyContent: "center", minHeight: 48, paddingHorizontal: 16, marginTop: -12 },
  usageLinkText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", textDecorationLine: "underline" },
  reviewButton: { flex: 1, minHeight: 56, borderRadius: 28, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  retake: { backgroundColor: "rgba(255,255,255,0.14)", marginRight: 12 },
  send: { backgroundColor: colors.accent },
  reviewText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  message: { marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 14, backgroundColor: "#3A1A17" },
  messageText: { color: colors.danger, fontSize: 16, lineHeight: 22 },
  round: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  shutterRing: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 4,
    borderColor: "rgba(255,255,255,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  shutter: { width: 74, height: 74, borderRadius: 37, backgroundColor: "#FFFFFF" },
  menu: { position: "absolute", right: 22, bottom: 118, minWidth: 230, borderRadius: 18, backgroundColor: "#262626", paddingVertical: 8 },
  menuItem: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingHorizontal: 16 },
  menuText: { color: "#FFFFFF", fontSize: 16, marginLeft: 16 },
});
