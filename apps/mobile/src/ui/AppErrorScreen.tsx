// Shown in place of a screen that failed to open. The app's own settings may be what failed, so it follows the phone's
// light or dark setting and uses the default accent. It never shows the error, which could quote something private.
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, findNodeHandle, Image, ScrollView, Text, useColorScheme, View } from "react-native";
import { Button, Notice, theme_for, ThemeProvider, useTheme } from "./theme";

// The outline place setting from the Premium page.
const art = require("../../assets/paywall-art.png");

export function AppErrorScreen({ retry }: { retry: () => Promise<void> }) {
  const scheme = useColorScheme() === "light" ? "light" : "dark";
  return (
    <ThemeProvider scheme={scheme}>
      <ScrollView
        style={{ backgroundColor: theme_for(scheme).colors.background }}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: 64, paddingBottom: 40 }}
      >
        <Message retry={retry} />
      </ScrollView>
    </ThemeProvider>
  );
}

function Message({ retry }: { retry: () => Promise<void> }) {
  const { type, colors } = useTheme();
  const heading = useRef<React.ComponentRef<typeof Text>>(null);
  const [failed, set_failed] = useState(false);
  useEffect(() => {
    const id = findNodeHandle(heading.current);
    if (id) AccessibilityInfo.setAccessibilityFocus(id);
    else AccessibilityInfo.announceForAccessibility("Relish could not open this screen. Try again.");
  }, []);
  return (
    <>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
        <Image source={art} style={{ width: 260, height: 150 }} resizeMode="contain" accessible={false} />
        <Text ref={heading} accessibilityRole="header" style={[type.display, { textAlign: "center" }]}>
          Relish could not open this screen
        </Text>
        <Text style={[type.body, { color: colors.muted, textAlign: "center" }]}>
          Try opening it again. If it keeps happening, close Relish and open it again.
        </Text>
        {failed && <Notice tone="error">Still not working. Please close Relish and open it again.</Notice>}
      </View>
      <Button label="Try again" onPress={() => void retry().catch(() => set_failed(true))} />
    </>
  );
}
