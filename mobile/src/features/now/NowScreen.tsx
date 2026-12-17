import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { router } from "expo-router";
import { Button, ErrorBox, Loading, P, fmtTime } from "../../components/ui";
import { bestWindow, type Scored } from "../../core/score";
import { CRAFT_NAME, verdict } from "../../core/safety";
import { C, F } from "../../theme";
import { currentHour, useConditions } from "../useConditions";
import { PlacePicker } from "../spots/PlacePicker";
import { CraftPicker, SafetyCard } from "./SafetyCard";
import { usePlace } from "../place";
import { HeroScene, phaseAt } from "../scene/HeroScene";
import { AlertsCard } from "./AlertsCard";
import { ForecastBoard } from "./ForecastBoard";
import { LOCALE, tt } from "../../i18n";

const DAY = new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long" });

export function NowScreen() {
  const insets = useSafeAreaInsets();
  const { state, reload, place } = useConditions();
  const { country } = usePlace();
  const now = new Date();
  const cur = state.status === "ready" ? currentHour(state.scored) : null;
  const bw = state.status === "ready" ? bestWindow(state.scored) : null;

  return (
    <ScrollView style={st.screen} contentContainerStyle={{ paddingBottom: 40 }}>
      <HeroScene country={country.id} phase={phaseAt(now, place.lat, place.lng)} height={250 + insets.top}>
        <View style={[st.top, { paddingTop: insets.top + 14 }]}>
          <View style={{ flex: 1 }}>
            <Text style={st.date}>{DAY.format(now)}</Text>
            <Text style={st.place} numberOfLines={1}>{place.name}</Text>
          </View>
          <Pressable style={st.round} onPress={() => router.navigate("/map")} accessibilityRole="button" accessibilityLabel={tt("اختر مكانا من الخريطة")}>
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" stroke="#fdf6ea" strokeWidth={1.6} fill="none" />
              <Circle cx="12" cy="9.5" r="2.5" stroke="#fdf6ea" strokeWidth={1.6} fill="none" />
            </Svg>
          </Pressable>
        </View>
        <View style={st.glassWrap}>
          <View style={st.glass}>
            {cur ? <ScoreRing score={cur.score} /> : <View style={st.ringEmpty} />}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={st.verdict}>{cur ? tt("الصيد الآن {0}", cur.score >= 70 ? tt("ممتاز") : cur.score >= 50 ? tt("متوسط") : tt("ضعيف")) : state.status === "error" ? tt("تعذر جلب البيانات") : tt("أقرأ حالة البحر...")}</Text>
              {bw && <Text style={st.best}>{tt("أفضل وقت")} {fmtTime(bw.row.t)} {tt("إلى")} {fmtTime(+bw.row.t + 2 * 36e5)}</Text>}
            </View>
          </View>
        </View>
      </HeroScene>

      <View style={st.body}>
        <PlacePicker />
        <CraftPicker />
        {state.status === "loading" && <Loading label={tt("أقرأ حالة البحر...")} />}
        {state.status === "error" && <ErrorBox message={state.message} onRetry={reload} />}
        {state.status === "ready" && <NowBody scored={state.scored} />}
      </View>
    </ScrollView>
  );
}

/** Gold ring that fills to the score when the screen opens. */
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
function ScoreRing({ score }: { score: number }) {
  const r = 30, len = 2 * Math.PI * r;
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    Animated.timing(v, { toValue: score / 100, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [score, v]);
  return (
    <View style={st.ring} accessibilityLabel={tt("تقييم الصيد {0} من 100", score)}>
      <Svg width={76} height={76} viewBox="0 0 76 76">
        <Defs>
          <LinearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={C.accentHi} />
            <Stop offset="1" stopColor="#a9803e" />
          </LinearGradient>
        </Defs>
        <Circle cx={38} cy={38} r={r} stroke="rgba(253,246,234,0.18)" strokeWidth={6} fill="rgba(6,18,26,0.55)" />
        <AnimatedCircle
          cx={38}
          cy={38}
          r={r}
          stroke="url(#gold)"
          strokeWidth={6}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${len} ${len}`}
          strokeDashoffset={v.interpolate({ inputRange: [0, 1], outputRange: [len, 0] })}
          transform="rotate(-90 38 38)"
        />
      </Svg>
      <Text style={st.ringN}>{score}</Text>
    </View>
  );
}

function NowBody({ scored }: { scored: Scored[] }) {
  const { craft } = usePlace();
  const cur = currentHour(scored);
  if (!cur) return <P mute>{tt("لا توجد بيانات لهذه الساعة.")}</P>;
  const start = scored.indexOf(cur);
  const next = scored.slice(Math.max(0, start - 2), start + 30);
  const r = cur.row;
  const unsafe = craft !== "shore" && verdict(r, craft, cur.lightK === "night").level === "nogo";

  return (
    <>
      <ForecastBoard scored={scored} nowIdx={start} />

      <SafetyCard scored={scored} idx={start} />
      {unsafe && <P>{tt("للسمك وقت جيد، لكن البحر الآن غير مناسب لـ")}{CRAFT_NAME[craft]}.</P>}

      <Button title={tt("ماذا أربط الآن؟")} onPress={() => router.navigate("/rig")} />
      <AlertsCard scored={scored} />

    </>
  );
}

const glassBg = "rgba(6,18,26,0.42)";
const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  top: { flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 20, gap: 12 },
  date: { color: "rgba(253,246,234,0.85)", fontFamily: F.reg, fontSize: 13, textAlign: "left" },
  place: { color: "#fdf6ea", fontFamily: F.display, fontSize: 30, lineHeight: 44, textAlign: "left" },
  round: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: "rgba(253,246,234,0.4)",
    backgroundColor: "rgba(253,246,234,0.12)", alignItems: "center", justifyContent: "center",
  },
  glassWrap: { position: "absolute", left: 18, right: 18, bottom: 20 },
  glass: {
    flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 26,
    backgroundColor: glassBg, borderWidth: 1, borderColor: "rgba(253,246,234,0.28)",
  },
  ring: { width: 76, height: 76, alignItems: "center", justifyContent: "center" },
  ringEmpty: { width: 76, height: 76, borderRadius: 38, borderWidth: 6, borderColor: "rgba(253,246,234,0.18)" },
  ringN: { position: "absolute", color: "#fdf6ea", fontFamily: F.display, fontSize: 26 },
  verdict: { color: "#fdf6ea", fontFamily: F.display, fontSize: 21, lineHeight: 32, textAlign: "left" },
  best: { color: "rgba(253,246,234,0.9)", fontFamily: F.reg, fontSize: 13, textAlign: "left" },
  body: { padding: 16, gap: 12 },
  tiles: { flexDirection: "row", gap: 8 },
  tile: { flex: 1, backgroundColor: C.card, borderRadius: 18, borderWidth: 1, borderColor: C.line, paddingVertical: 12, paddingHorizontal: 6, alignItems: "center", gap: 2 },
  tileK: { color: C.mute, fontFamily: F.reg, fontSize: 12 },
  tileV: { color: C.text, fontFamily: F.display, fontSize: 22, lineHeight: 32 },
  tileU: { color: C.mute, fontFamily: F.reg, fontSize: 10 },
  bars: { flexDirection: "row", direction: "ltr", alignItems: "flex-end", gap: 2, height: 76 },
  bar: { flex: 1, borderRadius: 3 },
  barNow: { borderWidth: 1.5, borderColor: C.accentHi },
  ticks: { height: 16, direction: "ltr" },
  tick: { position: "absolute", color: C.mute, fontFamily: F.reg, fontSize: 11 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dayRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.line },
  dayName: { flex: 1, color: C.text, fontFamily: F.semi, fontSize: 15, textAlign: "left" },
  dayTime: { color: C.mute, fontFamily: F.reg, fontSize: 14 },
  dayPill: { minWidth: 40, borderRadius: 12, paddingVertical: 2, alignItems: "center" },
  dayPillT: { color: "#06121a", fontFamily: F.bold, fontSize: 14 },
  dayLock: { color: C.accent, fontFamily: F.semi, fontSize: 13 },
  chip: { flexGrow: 1, backgroundColor: C.cardHi, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12, minWidth: "30%" },
  chipK: { color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: "left" },
  chipV: { color: C.text, fontFamily: F.semi, fontSize: 14, textAlign: "left" },
});
