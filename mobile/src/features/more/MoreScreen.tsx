import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { BRAND } from "../../lib/config";
import { router, type Href } from "expo-router";
import { Rise, Screen } from "../../components/ui";
import { LogoMark } from "../../components/Logo";
import { EmergencyCard } from "../country/EmergencyCard";
import { C, F, MODE, saveMode, type ThemeMode } from "../../theme";
import { Platform } from "react-native";
import * as Updates from "expo-updates";
import { usePlace } from "../place";
import { IS_RTL, LANG, LANGS, tt } from "../../i18n";

type Item = { title: string; sub: string; href: Href; icon: Icon; tint: string };
type Icon = "rig" | "trip" | "report" | "pin" | "book" | "knot" | "offline" | "user" | "crown" | "flag" | "lang" | "tour" | "info";

const SECTIONS: { title: string; items: Item[] }[] = [
  {
    title: tt("رحلتي"),
    items: [
      { title: tt("ماذا أربط؟"), sub: tt("الطعم واللون والوزن والخيط حسب ظروف البحر الآن"), href: "/rig", icon: "rig", tint: "#d59b2f" },
      { title: tt("خطة الرحلة"), sub: tt("أرسلها لأهلك مع موعد العودة، وتذكير، ومدى الوقود"), href: "/trip", icon: "trip", tint: "#2f8fa3" },
      { title: tt("تقارير الرحلات"), sub: tt("مسار كل رحلة ومدتها ومسافتها وصيدها"), href: "/report", icon: "report", tint: "#3aa57a" },
      { title: tt("نقاطي"), sub: tt("نقاط الصيد الخاصة بك"), href: "/spots", icon: "pin", tint: "#1a8c99" },
    ],
  },
  {
    title: tt("اكتشف"),
    items: [
      { title: tt("الدليل"), sub: tt("الأسماك، والطعوم، والمعدات وعدتي، والمصطلحات"), href: "/guide", icon: "book", tint: "#4f86c6" },
      { title: tt("العقد"), sub: tt("متى تستعمل كل عقدة، مع مقاطع تعليمية"), href: "/knots", icon: "knot", tint: "#8a6bbf" },
      { title: tt("خرائط دون إنترنت"), sub: tt("احفظ منطقتك لتعمل الخريطة في البحر بلا إرسال"), href: "/offline", icon: "offline", tint: "#1a4a8c" },
    ],
  },
];

function setMode(m: ThemeMode) {
  if (m === MODE) return;
  saveMode(m);
  if (Platform.OS === "web") (globalThis as { location?: Location }).location?.reload();
  else Updates.reloadAsync().catch(() => {});
}

export function MoreScreen() {
  const { country } = usePlace();
  const settings: Item[] = [
    { title: tt("حسابي"), sub: tt("اختياري: نسخ احتياطي ومزامنة"), href: "/account", icon: "user", tint: "#2f8fa3" },
    { title: tt("{0} برو", BRAND), sub: tt("أفضل الأيام، خرائط دون إنترنت، الأعماق"), href: "/pro", icon: "crown", tint: "#d59b2f" },
    { title: tt("الدولة"), sub: country.name, href: "/country", icon: "flag", tint: "#c9473b" },
    { title: `${tt("اللغة")} · Language`, sub: LANGS.find((l) => l.id === LANG)?.name ?? "", href: "/language", icon: "lang", tint: "#3aa57a" },
    { title: tt("جولة في التطبيق"), sub: tt("شرح سريع للشاشات وكلمات المبتدئ"), href: "/tour", icon: "tour", tint: "#8a6bbf" },
    { title: tt("عن التطبيق"), sub: tt("مصادر البيانات والتراخيص"), href: "/about", icon: "info", tint: "#56696f" },
  ];
  return (
    <Screen>
      <Rise style={st.head}>
        <LogoMark size={56} />
        <View style={{ flex: 1 }}>
          <Text style={st.brand}>{BRAND}</Text>
          <Text style={st.s}>{tt("رفيقك على البحر في")} {country.name}</Text>
        </View>
      </Rise>
      <EmergencyCard country={country} />
      {[...SECTIONS, { title: tt("الحساب والإعدادات"), items: settings }].map((sec) => (
        <View key={sec.title} style={{ gap: 8 }}>
          <Text style={st.sec}>{sec.title}</Text>
          <View style={st.group}>
            {sec.items.map((it, i) => (
              <Pressable key={it.title} style={({ pressed }) => [st.row, i > 0 && st.rowLine, pressed && { opacity: 0.7 }]} onPress={() => router.navigate(it.href)} accessibilityRole="link">
                <View style={[st.ic, { backgroundColor: it.tint }]}><Glyph k={it.icon} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={st.t}>{it.title}</Text>
                  <Text style={st.s} numberOfLines={1}>{it.sub}</Text>
                </View>
                <Text style={st.chev}>{IS_RTL ? "‹" : "›"}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      <View style={st.modeBox}>
        <Text style={st.t}>{tt("المظهر")}</Text>
        <View style={st.modes}>
          {(["auto", "day", "night"] as ThemeMode[]).map((m) => (
            <Pressable key={m} onPress={() => setMode(m)} style={[st.mode, m === MODE && st.modeOn]} accessibilityState={{ selected: m === MODE }}>
              <Text style={[st.modeT, m === MODE && { color: C.onAccent }]}>{m === "auto" ? tt("تلقائي") : m === "day" ? tt("نهاري") : tt("ليلي")}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={st.s}>{tt("التلقائي فاتح نهارا وداكن ليلا. يعاد فتح التطبيق عند التغيير.")}</Text>
      </View>
      <Text style={[st.s, { textAlign: "center", marginTop: 8 }]} selectable>
        {`${Updates.runtimeVersion ?? ""} · ${Updates.updateId ? Updates.updateId.slice(0, 8) : "build"}${Updates.createdAt ? " · " + Updates.createdAt.toISOString().slice(0, 16).replace("T", " ") : ""}`}
      </Text>
    </Screen>
  );
}

/** Small white line icons, one per row. */
function Glyph({ k }: { k: Icon }) {
  const p = { stroke: "#fff", strokeWidth: 2, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const d: Record<Icon, string> = {
    rig: "M12 3v10a4 4 0 1 1-4-4M12 3l3 3",
    trip: "M4 17h16l-2 3H6zM12 4v11M12 4l6 9h-6",
    report: "M5 19V9M11 19V5M17 19v-7",
    pin: "M12 21s6-5.5 6-10.5a6 6 0 0 0-12 0C6 15.5 12 21 12 21zM12 8.5v4",
    book: "M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z",
    knot: "M6 12c0-4 6-4 6 0s6 4 6 0M3 12h3M18 12h3",
    offline: "M4 9l8-5 8 5-8 5zM4 14l8 5 8-5",
    user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1.5-4 14.5-4 16 0",
    crown: "M4 18h16M5 16l-1-9 5 4 3-6 3 6 5-4-1 9z",
    flag: "M5 21V4M5 4h11l-2 4 2 4H5",
    lang: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
    tour: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z",
    info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.5",
  };
  return <Svg width={20} height={20} viewBox="0 0 24 24"><Path d={d[k]} {...p} /></Svg>;
}

const st = StyleSheet.create({
  modeBox: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16, gap: 10 },
  modes: { flexDirection: "row", gap: 8 },
  mode: { flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center", backgroundColor: C.cardHi },
  modeOn: { backgroundColor: C.accent, borderColor: C.accent },
  modeT: { color: C.text, fontFamily: F.semi, fontSize: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 6 },
  brand: { color: C.accentHi, fontFamily: F.display, fontSize: 26, lineHeight: 38, textAlign: "left" },
  sec: { color: C.mute, fontFamily: F.semi, fontSize: 13, textAlign: "left", marginTop: 6 },
  group: { backgroundColor: C.card, borderRadius: 18, borderWidth: 1, borderColor: C.line, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowLine: { borderTopWidth: 1, borderTopColor: C.line },
  ic: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  t: { color: C.text, fontFamily: F.bold, fontSize: 15, textAlign: "left" },
  s: { color: C.mute, fontFamily: F.reg, fontSize: 13, textAlign: "left", marginTop: 2 },
  chev: { color: C.mute, fontFamily: F.reg, fontSize: 24 },
});
