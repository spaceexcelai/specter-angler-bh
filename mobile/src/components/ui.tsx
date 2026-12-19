import { memo, useEffect, useRef, type ReactNode } from "react";
import * as Haptics from "expo-haptics";
import { ActivityIndicator, Animated, Easing, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C, R, F } from "../theme";
import { LOCALE, tt } from "../i18n";

/** `underHeader`: the page sits below a navigation header, which already clears the status bar. */
export function Screen({ children, underHeader }: { children: ReactNode; underHeader?: boolean }) {
  const insets = useSafeAreaInsets();
  const ref = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>(null);
  const y = useRef(0);
  // The keyboard must never cover the field being typed in: when it opens, scroll the focused
  // field up just above it (Android does not do this on its own with edge-to-edge layouts).
  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = Keyboard.addListener("keyboardDidShow", (e) => {
      const input = TextInput.State.currentlyFocusedInput() as unknown as {
        measureInWindow?: (cb: (x: number, top: number, w: number, h: number) => void) => void;
      } | null;
      input?.measureInWindow?.((_x, top, _w, h) => {
        const over = top + h + 24 - e.endCoordinates.screenY;
        if (over > 0) ref.current?.scrollTo({ y: y.current + over, animated: true });
      });
    });
    return () => sub.remove();
  }, []);
  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        ref={ref as never}
        style={s.screen}
        contentContainerStyle={[s.content, { paddingTop: underHeader ? 12 : insets.top + 12 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={(e) => (y.current = e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={32}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Rises gently into place when it first appears. */
export function Rise({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: ViewStyle | ViewStyle[] }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 420, delay, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" }).start();
  }, [v, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

export const Card = memo(function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <Rise style={[s.card, style ?? {}]}>{children}</Rise>;
});

/** A light tap on the phone, for choices and buttons. */
export const tap = () => {
  if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
};

export const H1 = ({ children }: { children: ReactNode }) => <Text style={s.h1}>{children}</Text>;
export const H2 = ({ children }: { children: ReactNode }) => <Text style={s.h2}>{children}</Text>;
export const P = ({ children, mute }: { children: ReactNode; mute?: boolean }) => (
  <Text style={[s.p, mute && { color: C.mute }]}>{children}</Text>
);

export function Button({ title, onPress, kind = "primary" }: { title: string; onPress: () => void; kind?: "primary" | "ghost" | "danger" }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [s.btn, kind === "ghost" && s.btnGhost, kind === "danger" && s.btnDanger, pressed && { opacity: 0.7 }]}
    >
      <Text style={[s.btnText, kind === "ghost" && { color: C.accent }]}>{title}</Text>
    </Pressable>
  );
}

export function Loading({ label = tt("جار التحميل...") }: { label?: string }) {
  return (
    <View style={s.center}>
      <ActivityIndicator color={C.accent} />
      <P mute>{label}</P>
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card>
      <P>{message}</P>
      <Button title={tt("أعد المحاولة")} onPress={onRetry} kind="ghost" />
    </Card>
  );
}

export const fmtTime = (d: Date | number) =>
  new Date(d).toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit" });

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  card: {
    backgroundColor: C.card, borderRadius: R.card, padding: 16, gap: 8, borderWidth: 1, borderColor: C.line,
    shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 3,
  },
  h1: { color: C.text, fontFamily: F.display, fontSize: 30, lineHeight: 42, textAlign: "left" },
  h2: { color: C.text, fontFamily: F.display, fontSize: 20, lineHeight: 30, textAlign: "left" },
  p: { color: C.text, fontFamily: F.reg, fontSize: 15, lineHeight: 24, textAlign: "left" },
  btn: {
    backgroundColor: C.accent, borderRadius: 999, minHeight: 50, paddingVertical: 12, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", marginTop: 4,
    shadowColor: C.accent, shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4,
  },
  btnGhost: { backgroundColor: "transparent", borderWidth: 1, borderColor: C.accent, shadowOpacity: 0, elevation: 0 },
  btnDanger: { backgroundColor: C.bad },
  btnText: { color: C.onAccent, fontFamily: F.bold, fontSize: 15 },
  center: { alignItems: "center", padding: 32, gap: 8 },
});
