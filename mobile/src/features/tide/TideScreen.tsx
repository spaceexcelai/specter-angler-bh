import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from "react-native-svg";
import { Button, Card, H2, P, Screen, fmtTime } from "../../components/ui";
import { calibrationOffset, coefLabel, coefficient } from "../../core/tideExtra";
import { solunarPeriods } from "../../core/solunar";
import { moonName, moonPhase, sunTimes } from "../../core/astro";
import { tideCalStore } from "../../lib/local";
import { ensureTideFor, tideModelFor, type TideModel } from "../../core/tide";
import { Loading } from "../../components/ui";
import { C, F } from "../../theme";
import { usePlace } from "../place";
import { PlacePicker } from "../spots/PlacePicker";
import { IS_RTL, LOCALE, tt } from "../../i18n";

const DAY = 864e5;

export function TideScreen() {
  const { place } = usePlace();
  const [fesReady, setFesReady] = useState(false);
  useEffect(() => {
    setFesReady(false);
    ensureTideFor(place).then(() => setFesReady(true));
  }, [place]);
  const model = useMemo(() => tideModelFor(place), [place, fesReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(h);
  }, []);

  if (!model) {
    return (
      <Screen>
        <PlacePicker />
        {!fesReady ? (
          <Loading label={tt("أجهز بيانات المد...")} />
        ) : (
          <Card>
            <H2>{tt("المد والجزر")}</H2>
            <P>{tt("لا تتوفر أوقات المد لهذا المكان. قد يكون على اليابسة أو بعيدا عن البحر.")}</P>
          </Card>
        )}
      </Screen>
    );
  }
  return <TideBody now={now} off={place.tideOffsetMin} model={model} />;
}

function Calibrate({ model }: { model: TideModel }) {
  const { place, spots, choose } = usePlace();
  const [msg, setMsg] = useState("");
  const spot = spots.find((s) => s.id === place.spotId);
  if (!spot) return null;
  const mark = async (kind: "high" | "low") => {
    const off = calibrationOffset(model, kind);
    if (off == null) return setMsg(kind === "high" ? tt("لا يوجد مد عال متوقع قريب من الآن. سجل عند الذروة فعلا.") : tt("لا يوجد جزر متوقع قريب من الآن. سجل عند أدنى مستوى فعلا."));
    await tideCalStore.add(spot.lat, spot.lng, spot.name, off);
    choose(spot);
    setMsg(tt("سجلنا ملاحظتك: الفرق {0}{1} دقيقة عن التوقع. كل ملاحظة تحسن دقة نقطتك.", off > 0 ? "+" : "", off));
  };
  return (
    <Card>
      <H2>{tt("معايرة المد لنقطتك")}</H2>
      <P mute>{tt("إن رأيت الماء في أعلى مستوى أو أدناه الآن، اضغط الزر المناسب. نحسب الفرق ونصحح أوقات هذه النقطة.")}</P>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}><Button title={tt("أعلى مد الآن")} kind="ghost" onPress={() => mark("high")} /></View>
        <View style={{ flex: 1 }}><Button title={tt("أدنى جزر الآن")} kind="ghost" onPress={() => mark("low")} /></View>
      </View>
      {!!place.tideOffsetMin && (
        <Pressable onPress={async () => { await tideCalStore.clear(spot.lat, spot.lng); choose(spot); setMsg(tt("مسحنا معايرة هذه النقطة.")); }} accessibilityRole="button">
          <Text style={st.link}>{tt("امسح المعايرة (")}{place.tideOffsetMin > 0 ? "+" : ""}{place.tideOffsetMin} {tt("دقيقة)")}</Text>
        </Pressable>
      )}
      {!!msg && <P mute>{msg}</P>}
    </Card>
  );
}

const WEEKDAY = new Intl.DateTimeFormat(LOCALE, { weekday: "short" });
const coefHex = (c: number) => (c >= 90 ? "#1f7fbf" : c >= 70 ? "#3aa3c4" : c >= 45 ? "#6fbfc9" : "#a9d3d8");

function TideBody({ now, off, model }: { now: number; off: number; model: TideModel }) {
  const { place } = usePlace();
  const today = useMemo(() => {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return +d;
  }, [now]);
  const [dayI, setDayI] = useState(0);
  const dayStart = today + dayI * DAY;
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => ({ d: today + i * DAY, c: coefficient(model, today + i * DAY) })), [model, today]);
  const ex = useMemo(() => model.extremes(dayStart - DAY / 4, dayStart + DAY * 1.25, off), [model, dayStart, off]);
  const dayEx = ex.filter((e) => +e.t >= dayStart && +e.t < dayStart + DAY);
  const nextAll = useMemo(() => model.extremes(now, now + DAY, off), [model, now, off]);
  const next = nextAll[0];
  const level = model.level(now, off);
  const rising = next?.type === "high";
  const mins = next ? Math.max(0, Math.round((+next.t - now) / 6e4)) : 0;
  const c = days[dayI].c;
  const mid = new Date(dayStart + DAY / 2);
  const sun = sunTimes(mid, place.lat, place.lng);
  const per = solunarPeriods(dayStart, place.lat, place.lng);
  const [cal, setCal] = useState(false);

  return (
    <Screen>
      <PlacePicker />
      {/* now */}
      <View style={st.hero}>
        <View style={[st.arrow, { backgroundColor: rising ? "#2f8fa3" : "#b4713a" }]}>
          <Text style={st.arrowT}>{rising ? "▲" : "▼"}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={st.heroT}>{rising ? tt("الماء يرتفع") : tt("الماء ينخفض")}</Text>
          <Text style={st.heroS}>
            {tt("المستوى")} {level >= 0 ? "+" : ""}{level.toFixed(2)} {tt("م")}
            {next ? ` · ${next.type === "high" ? tt("أعلى مد") : tt("أدنى جزر")} ${fmtTime(next.t)}` : ""}
          </Text>
        </View>
        {next && (
          <View style={st.count}>
            <Text style={st.countN}>{Math.floor(mins / 60)}:{String(mins % 60).padStart(2, "0")}</Text>
            <Text style={st.countU}>{tt("متبق")}</Text>
          </View>
        )}
      </View>

      {/* days */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {days.map((d, i) => {
          const on = i === dayI;
          return (
            <Pressable key={d.d} onPress={() => setDayI(i)} style={[st.day, on && st.dayOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[st.dayW, on && st.onT]}>{i === 0 ? tt("اليوم") : i === 1 ? tt("غدا") : WEEKDAY.format(d.d)}</Text>
              <Text style={[st.dayN, on && st.onT]}>{new Date(d.d).getDate()}</Text>
              <View style={[st.dayC, { backgroundColor: coefHex(d.c) }]}><Text style={st.dayCT}>{d.c}</Text></View>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* the curve you drag along */}
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <H2>{dayI === 0 ? tt("منحنى اليوم") : WEEKDAY.format(dayStart) + " " + new Date(dayStart).getDate()}</H2>
          <View style={[st.dayC, { backgroundColor: coefHex(c), paddingHorizontal: 10 }]}><Text style={st.dayCT}>{tt("معامل")} {c} · {coefLabel(c)}</Text></View>
        </View>
        <Curve dayStart={dayStart} now={now} off={off} model={model} sun={sun} per={per} ex={dayEx} />
        <View style={st.legend}>
          <Text style={st.legT}><Text style={{ color: C.accentHi }}>■</Text> {tt("فترة كبرى")}</Text>
          <Text style={st.legT}><Text style={{ color: C.teal }}>■</Text> {tt("فترة صغرى")}</Text>
          <Text style={st.legT}><Text style={{ color: C.mute }}>■</Text> {tt("الليل")}</Text>
        </View>
        <P mute>{tt("اسحب إصبعك على المنحنى لترى مستوى الماء في أي ساعة.")}</P>
      </Card>

      {/* the day in chips */}
      <View style={st.chips}>
        {dayEx.map((e) => (
          <View key={+e.t} style={[st.chip, { borderColor: e.type === "high" ? "#2f8fa3" : "#b4713a" }]}>
            <Text style={[st.chipK, { color: e.type === "high" ? "#2f8fa3" : "#b4713a" }]}>{e.type === "high" ? tt("مد عال") : tt("جزر")}</Text>
            <Text style={st.chipV}>{fmtTime(e.t)}</Text>
            <Text style={st.chipK}>{e.h >= 0 ? "+" : ""}{e.h.toFixed(2)} {tt("م")}</Text>
          </View>
        ))}
        <View style={st.chip}>
          <Text style={st.chipK}>{tt("الشروق")} · {tt("الغروب")}</Text>
          <Text style={st.chipV}>{fmtTime(sun.sunrise)} · {fmtTime(sun.sunset)}</Text>
        </View>
        <View style={st.chip}>
          <Text style={st.chipK}>{tt("القمر")}</Text>
          <Text style={st.chipV}>{moonName(moonPhase(mid))}</Text>
        </View>
        {per.filter((p) => p.major).map((p) => (
          <View key={+p.center} style={st.chip}>
            <Text style={[st.chipK, { color: C.accent }]}>{tt("فترة كبرى")}</Text>
            <Text style={st.chipV}>{fmtTime(p.start)} - {fmtTime(p.end)}</Text>
          </View>
        ))}
      </View>

      <P mute>
        {model.kind === "gauge"
          ? tt("المصدر: محطة {0} (TICON-4)، على بعد {1} كم.", model.name, (model.km ?? 0).toFixed(0))
          : tt("المصدر: نموذج FES2022 العالمي. الأوقات تقريبية بفارق قد يصل إلى نصف ساعة قرب السواحل الضحلة.")}
        {off ? tt(" تصحيح نقطتك: {0}{1} دقيقة.", off > 0 ? "+" : "", off) : ""}
      </P>
      <Pressable onPress={() => setCal((v) => !v)} accessibilityRole="button">
        <Text style={st.link}>{cal ? "▾ " : "▸ "}{tt("معايرة المد لنقطتك")}</Text>
      </Pressable>
      {cal && <Calibrate model={model} />}
    </Screen>
  );
}

function Curve({ dayStart, now, off, model, sun, per, ex }: {
  dayStart: number; now: number; off: number; model: TideModel;
  sun: { sunrise: Date; sunset: Date }; per: ReturnType<typeof solunarPeriods>; ex: { t: Date; h: number; type: string }[];
}) {
  const { width } = useWindowDimensions();
  const W = Math.min(width - 64, 640), H = 190, pad = 10, top = 26, base = H - 30;
  const pts = useMemo(() => Array.from({ length: 145 }, (_, i) => {
    const t = dayStart + (i * DAY) / 144;
    return { t, v: model.level(t, off) };
  }), [model, dayStart, off]);
  const min = Math.min(...pts.map((p) => p.v)), max = Math.max(...pts.map((p) => p.v));
  const x = (t: number) => pad + ((t - dayStart) / DAY) * (W - 2 * pad);
  const y = (v: number) => top + (1 - (v - min) / Math.max(0.01, max - min)) * (base - top - 8);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const isToday = now >= dayStart && now < dayStart + DAY;
  const [scrub, setScrub] = useState<number | null>(null);
  const t = scrub ?? (isToday ? now : dayStart + DAY / 2);
  const v = model.level(t, off);
  const rising = model.level(t + 6e5, off) > v;
  const at = (lx: number) => setScrub(Math.max(dayStart, Math.min(dayStart + DAY - 1, dayStart + ((lx - pad) / (W - 2 * pad)) * DAY)));
  const clamp = (a: number) => Math.max(pad, Math.min(W - pad, a));
  const tipX = Math.max(52, Math.min(W - 52, x(t)));
  return (
    // Time runs left to right on charts, also in Arabic.
    <View style={{ direction: "ltr", alignItems: "center" }}>
      <View
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => at(e.nativeEvent.locationX)}
        onResponderMove={(e) => at(e.nativeEvent.locationX)}
        onResponderRelease={() => undefined}
      >
        <Svg width={W} height={H}>
          <Defs>
            <LinearGradient id="tideFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#3b8fd9" stopOpacity={0.45} />
              <Stop offset="1" stopColor="#3b8fd9" stopOpacity={0.02} />
            </LinearGradient>
          </Defs>
          {/* night */}
          <Rect x={pad} y={top - 6} width={Math.max(0, clamp(x(+sun.sunrise)) - pad)} height={base - top + 6} fill={C.mute} opacity={0.12} />
          <Rect x={clamp(x(+sun.sunset))} y={top - 6} width={Math.max(0, W - pad - clamp(x(+sun.sunset)))} height={base - top + 6} fill={C.mute} opacity={0.12} />
          <Path d={`${d} L${x(dayStart + DAY)},${base} L${x(dayStart)},${base} Z`} fill="url(#tideFill)" />
          <Path d={d} stroke="#2f7fc4" strokeWidth={3} fill="none" strokeLinecap="round" />
          {/* solunar bands */}
          {per.map((p) => (
            <Rect key={+p.center} x={clamp(x(+p.start))} y={base + 2} width={Math.max(2, clamp(x(+p.end)) - clamp(x(+p.start)))} height={6} rx={3} fill={p.major ? C.accentHi : C.teal} />
          ))}
          {/* highs and lows */}
          {ex.map((e) => (
            <SvgText key={+e.t} x={x(+e.t)} y={e.type === "high" ? y(e.h) - 8 : y(e.h) + 16} fill={C.text} fontSize={10} fontWeight="bold" textAnchor="middle">
              {fmtTime(e.t)}
            </SvgText>
          ))}
          {isToday && <Line x1={x(now)} x2={x(now)} y1={top - 6} y2={base} stroke={C.accent} strokeOpacity={0.5} strokeDasharray="3 4" />}
          <Line x1={x(t)} x2={x(t)} y1={top - 6} y2={base} stroke={C.text} strokeOpacity={0.35} />
          <Circle cx={x(t)} cy={y(v)} r={12} fill={C.accentHi} opacity={0.25} />
          <Circle cx={x(t)} cy={y(v)} r={6} fill={C.accentHi} stroke="#fff" strokeWidth={2} />
          <Rect x={tipX - 50} y={0} width={100} height={20} rx={10} fill={C.text} />
          <SvgText x={tipX} y={14} fill={C.bg} fontSize={11} fontWeight="bold" textAnchor="middle">
            {`${fmtTime(t)}  ${v >= 0 ? "+" : ""}${v.toFixed(2)} ${rising ? "▲" : "▼"}`}
          </SvgText>
          {[0, 6, 12, 18, 24].map((h) => (
            <SvgText key={h} x={x(dayStart + h * 36e5)} y={H - 6} fill={C.mute} fontSize={10} textAnchor={h === 0 ? "start" : h === 24 ? "end" : "middle"}>
              {h === 24 ? "24" : `${h}:00`}
            </SvgText>
          ))}
        </Svg>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.card, borderRadius: 22, borderWidth: 1, borderColor: C.line, padding: 14 },
  arrow: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  arrowT: { color: "#fff", fontSize: 22, fontFamily: F.bold },
  heroT: { color: C.text, fontFamily: F.display, fontSize: 22, lineHeight: 32, textAlign: "left" },
  heroS: { color: C.mute, fontFamily: F.reg, fontSize: 13, textAlign: "left" },
  count: { alignItems: "center", backgroundColor: C.cardHi, borderRadius: 16, paddingVertical: 6, paddingHorizontal: 10 },
  countN: { color: C.accent, fontFamily: F.display, fontSize: 22, lineHeight: 30, direction: "ltr" },
  countU: { color: C.mute, fontFamily: F.reg, fontSize: 10 },
  day: { width: 58, paddingVertical: 8, borderRadius: 16, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, alignItems: "center", gap: 3 },
  dayOn: { backgroundColor: C.accent, borderColor: C.accent },
  onT: { color: C.onAccent },
  dayW: { color: C.mute, fontFamily: F.semi, fontSize: 11 },
  dayN: { color: C.text, fontFamily: F.display, fontSize: 17, lineHeight: 24 },
  dayC: { minWidth: 32, borderRadius: 10, paddingVertical: 1, paddingHorizontal: 5, alignItems: "center" },
  dayCT: { color: "#06121a", fontFamily: F.bold, fontSize: 11 },
  legend: { flexDirection: "row", gap: 14, justifyContent: "center" },
  legT: { color: C.mute, fontFamily: F.reg, fontSize: 11 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexGrow: 1, minWidth: "30%", backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingVertical: 7, paddingHorizontal: 10, gap: 1 },
  chipK: { color: C.mute, fontFamily: F.reg, fontSize: 11, textAlign: "left" },
  chipV: { color: C.text, fontFamily: F.bold, fontSize: 14, textAlign: "left" },
  big: { color: C.text, fontFamily: F.bold, fontSize: 32 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.line },
  kind: { fontFamily: F.bold, width: 70, textAlign: "left", color: C.text },
  link: { color: C.accent, fontFamily: F.semi, fontSize: 13, textAlign: "left" },
  time: { color: C.text, fontFamily: F.semi, fontSize: 16 },
  h: { color: C.mute, width: 80, textAlign: IS_RTL ? "right" : "left" },
});
