import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { getSync, setSync } from "../../lib/kv";
import { router, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Rise, tap } from "../../components/ui";
import { LogoMark } from "../../components/Logo";
import { COUNTRIES } from "../../core/countries";
import { CRAFT_NAME, type Craft } from "../../core/safety";
import { C, F } from "../../theme";
import { usePlace } from "../place";
import { HeroScene, phaseAt } from "../scene/HeroScene";
import { boatFor } from "../scene/boats";
import { LANG, LANGS, tt } from "../../i18n";

const CRAFTS: Craft[] = ["shore", "boat", "yacht", "jetski", "kayak"];

/** What brings the angler here; the first one picked decides the first screen after the tour. */
const INTERESTS: { id: string; label: string; href: Href }[] = [
  { id: "when", label: tt("متى أصطاد وأفضل وقت"), href: "/" },
  { id: "spots", label: tt("أماكن الصيد والأعماق"), href: "/map" },
  { id: "log", label: tt("تسجيل صيدي وتعلم منه"), href: "/log" },
  { id: "learn", label: tt("الأسماك والطعوم والعقد"), href: "/guide" },
  { id: "safety", label: tt("السلامة وخطة الرحلة"), href: "/trip" },
  { id: "community", label: tt("ملاحظات الصيادين"), href: "/map" },
];

/** First run: two questions, then the sea. The scene changes as the angler picks a country. */
export function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const { country, setCountry, craft, setCraft, finishWelcome } = usePlace();
  const [picked, setPicked] = useState<string[]>(() => {
    try { return JSON.parse(getSync("interests") ?? "[]") as string[]; } catch { return []; }
  });
  const toggle = (id: string) => {
    tap();
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 3 ? p : [...p, id]));
  };
  const go = () => {
    setSync("interests", JSON.stringify(picked));
    finishWelcome();
    router.replace(INTERESTS.find((x) => x.id === picked[0])?.href ?? "/");
    router.push("/tour");
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}>
      <HeroScene country={country.id} phase={phaseAt(new Date(), country.lat, country.lng)} height={300 + insets.top}>
        <View style={[st.logo, { paddingTop: insets.top + 36 }]}>
          <LogoMark size={84} />
        </View>
        <Pressable
          onPress={() => router.push("/language")}
          style={[st.lang, { top: insets.top + 12 }]}
          accessibilityRole="button"
          accessibilityLabel="Language · اللغة"
        >
          <Text style={st.langT}>🌐 {LANGS.find((l) => l.id === LANG)?.name}</Text>
        </Pressable>
      </HeroScene>
      <View style={st.body}>
        <Rise>
          <Text style={st.h1}>{tt("أهلا بك على البحر")}</Text>
          <Text style={st.p}>{tt("ثلاثة أسئلة لنجهز لك التطبيق.")}</Text>
        </Rise>

        <Rise delay={120} style={{ gap: 10 }}>
          <Text style={st.q}>{tt("أين تصطاد؟")}</Text>
          <View style={st.wrap}>
            {COUNTRIES.filter((c) => c.region === tt("الخليج") || c.id === country.id).map((c) => {
              const on = c.id === country.id;
              return (
                <Pressable key={c.id} onPress={() => { tap(); setCountry(c.id); }} style={[st.chip, on && st.chipOn]} accessibilityState={{ selected: on }}>
                  <Text style={[st.chipT, on && { color: C.onAccent }]}>{c.name}</Text>
                </Pressable>
              );
            })}
            <Pressable onPress={() => { tap(); router.push("/country"); }} style={st.chip} accessibilityRole="button">
              <Text style={st.chipT}>{tt("دولة أخرى…")}</Text>
            </Pressable>
          </View>
          <Text style={st.note}>{tt("سفينة بلدك على الشاشة:")} {boatFor(country.id).name}</Text>
        </Rise>

        <Rise delay={240} style={{ gap: 10 }}>
          <Text style={st.q}>{tt("كيف تخرج غالبا؟")}</Text>
          <View style={st.wrap}>
            {CRAFTS.map((c) => {
              const on = c === craft;
              return (
                <Pressable key={c} onPress={() => { tap(); setCraft(c); }} style={[st.chip, on && st.chipOn]} accessibilityState={{ selected: on }}>
                  <Text style={[st.chipT, on && { color: C.onAccent }]}>{CRAFT_NAME[c]}</Text>
                </Pressable>
              );
            })}
          </View>
        </Rise>

        <Rise delay={360} style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={st.q}>{tt("ما الذي يهمك أكثر؟")}</Text>
            <Text style={st.note}>{picked.length}/3</Text>
          </View>
          <View style={{ gap: 8 }}>
            {INTERESTS.map((x) => {
              const on = picked.includes(x.id);
              return (
                <Pressable key={x.id} onPress={() => toggle(x.id)} style={[st.box, on && st.boxOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                  <View style={[st.check, on && st.checkOn]}>{on && <Text style={st.checkT}>✓</Text>}</View>
                  <Text style={st.boxT}>{x.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Rise>

        <Rise delay={480} style={{ gap: 8, marginTop: 8 }}>
          <Button title={tt("ابدأ")} onPress={go} />
          <Text style={[st.note, { textAlign: "center" }]}>{tt("لا حاجة لحساب. تقدر تغير هذا لاحقا من المزيد.")}</Text>
        </Rise>
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  logo: { alignItems: "center" },
  lang: { position: "absolute", end: 16, backgroundColor: "rgba(0,0,0,0.35)", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  langT: { color: "#fff", fontFamily: F.semi, fontSize: 13 },
  body: { padding: 22, gap: 22 },
  h1: { color: C.text, fontFamily: F.display, fontSize: 30, lineHeight: 44, textAlign: "left" },
  p: { color: C.mute, fontFamily: F.reg, fontSize: 14, lineHeight: 24, textAlign: "left" },
  q: { color: C.text, fontFamily: F.semi, fontSize: 15, textAlign: "left" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipT: { color: C.text, fontFamily: F.semi, fontSize: 14 },
  box: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  boxOn: { borderColor: C.accent, backgroundColor: C.cardHi },
  boxT: { flex: 1, color: C.text, fontFamily: F.semi, fontSize: 15, textAlign: "left" },
  check: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: C.line, alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: C.accent, borderColor: C.accent },
  checkT: { color: C.onAccent, fontFamily: F.bold, fontSize: 14 },
  note: { color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: "left" },
});
