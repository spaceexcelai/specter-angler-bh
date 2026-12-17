import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { I18nManager, Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { ElMessiri_500Medium, ElMessiri_700Bold } from "@expo-google-fonts/el-messiri";
import {
  NotoKufiArabic_400Regular, NotoKufiArabic_500Medium, NotoKufiArabic_600SemiBold, NotoKufiArabic_700Bold,
} from "@expo-google-fonts/noto-kufi-arabic";
import { View } from "react-native";
import { PlaceProvider } from "../features/place";
import { ProProvider } from "../features/pro/pro";
import { C, F, IS_DAY } from "../theme";
import { IS_RTL, LANG, tt } from "../i18n";
import { Pressable, Text } from "react-native";
import { type ErrorBoundaryProps } from "expo-router";
import { installErrorHandlers, reportError } from "../lib/telemetry";

installErrorHandlers();

/** A screen that crashed: report it, and let the angler try again instead of a blank app. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  reportError(error, "boundary", true);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 }}>
      <Text style={{ color: C.text, fontFamily: F.bold, fontSize: 18, textAlign: "center" }}>{tt("حدث خطأ غير متوقع")}</Text>
      <Text style={{ color: C.mute, fontFamily: F.reg, fontSize: 14, textAlign: "center" }}>{tt("أرسلنا تقريرا بالخطأ دون أي بيانات شخصية. جرب مرة أخرى.")}</Text>
      <Pressable onPress={retry} style={{ backgroundColor: C.accent, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 22 }} accessibilityRole="button">
        <Text style={{ color: C.onAccent, fontFamily: F.bold, fontSize: 15 }}>{tt("أعد المحاولة")}</Text>
      </Pressable>
    </View>
  );
}

// Arabic: right-to-left; English: left-to-right. A change of direction shows after the app restarts.
I18nManager.allowRTL(IS_RTL);
if (Platform.OS !== "web") I18nManager.forceRTL(IS_RTL);
if (Platform.OS === "web" && typeof document !== "undefined") {
  document.documentElement.dir = IS_RTL ? "rtl" : "ltr";
  document.documentElement.lang = LANG;
}

export default function RootLayout() {
  const [fontsReady, fontError] = useFonts({
    ElMessiri_500Medium, ElMessiri_700Bold,
    NotoKufiArabic_400Regular, NotoKufiArabic_500Medium, NotoKufiArabic_600SemiBold, NotoKufiArabic_700Bold,
  });
  // A moment of plain night sea while the fonts load (they are bundled, so this is short).
  if (!fontsReady && !fontError) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider>
      <PlaceProvider>
        <ProProvider>
        <StatusBar style={IS_DAY ? "dark" : "light"} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="welcome" options={{ animation: "fade" }} />
          <Stack.Screen name="tour" options={{ animation: "fade" }} />
          {/* Secondary pages open over the tabs with a back button. */}
          {[["rig", tt("ماذا أربط؟")], ["trip", tt("خطة الرحلة")], ["country", tt("الدولة")], ["offline", tt("خرائط دون إنترنت")], ["pro", tt("الاشتراك")], ["guide", tt("الدليل")], ["knots", tt("العقد")], ["spots", tt("نقاطي")], ["account", tt("حسابي")], ["report", tt("تقارير الرحلات")], ["notes", tt("ملاحظات الصيادين")], ["language", "Language · اللغة"], ["about", tt("عن التطبيق")]].map(([name, title]) => (
            <Stack.Screen
              key={name}
              name={name}
              options={{ headerShown: true, title, headerStyle: { backgroundColor: C.card }, headerTintColor: C.text, headerTitleStyle: { fontFamily: F.display, fontSize: 19 } }}
            />
          ))}
        </Stack>
        </ProProvider>
      </PlaceProvider>
    </SafeAreaProvider>
  );
}
