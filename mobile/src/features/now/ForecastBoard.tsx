import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Path, Polyline } from "react-native-svg";
import { scoreHex, type Scored } from "../../core/score";
import { moonName } from "../../core/astro";
import { C, F } from "../../theme";
import { IS_RTL, LOCALE, tt } from "../../i18n";
import { usePro } from "../pro/pro";
import { fmtTime } from "../../components/ui";

// The week at a glance, the way anglers read it: pick a day from the strip, then slide along the
// hours. Every row (score, wind, waves, tide, air, light) lines up under the hour; tapping an hour
// updates the summary above with a score that counts up to its value.

const COL = 54;
const WEEKDAY = new Intl.DateTimeFormat(LOCALE, { weekday: "short" });
const HOUR = new Intl.DateTimeFormat(LOCALE, { hour: "numeric" });

type Day = { key: string; d: Date; hours: Scored[]; best: Scored };

function groupDays(scored: Scored[]): Day[] {
  const out: Day[] = [];
  for (const s of scored) {
    const key = s.row.t.toDateString();
    let d = out[out.length - 1];
    if (!d || d.key !== key) out.push((d = { key, d: s.row.t, hours: [], best: s }));
    d.hours.push(s);
    // best hour of the day, in daylight-ish hours first (night scores can be high but few fish at 3 am)
    if (s.score > d.best.score) d.best = s;
  }
  return out.filter((d) => d.hours.length >= 6);
}

const windHex = (w: number | null) => (w == null ? C.cardHi : w < 12 ? "#3aa57a" : w < 20 ? "#2f8fa3" : w < 30 ? "#d59b2f" : "#c9473b");
const waveHex = (w: number | null) => (w == null ? C.cardHi : w < 0.5 ? "#3aa57a" : w < 1 ? "#2f8fa3" : w < 1.6 ? "#d59b2f" : "#c9473b");
const airHex = (t: number | null) => (t == null ? C.cardHi : t < 15 ? "#4f86c6" : t < 24 ? "#3aa57a" : t < 32 ? "#d59b2f" : "#c9473b");

export function ForecastBoard({ scored, nowIdx }: { scored: Scored[]; nowIdx: number }) {
  const { unlocked, gate } = usePro();
  const days = useMemo(() => groupDays(scored), [scored]);
  const nowT = +scored[nowIdx]?.row.t;
  const [dayI, setDayI] = useState(0);
  const day = days[Math.min(dayI, days.length - 1)];
  const [sel, setSel] = useState<number>(() => {
    const i = day?.hours.findIndex((h) => +h.row.t === nowT) ?? -1;
    return i >= 0 ? i : 0;
  });
  const scroll = useRef<{ scrollTo: (o: { x: number; animated?: boolean }) => void } | null>(null);

  // A new day: start on "now" for today, on the best hour for the others.
  const pickDay = (i: number) => {
    if (i >= 2 && !unlocked) return gate("days");
    setDayI(i);
    const d = days[i];
    const n = d.hours.findIndex((h) => +h.row.t === nowT);
    setSel(n >= 0 ? n : d.hours.indexOf(d.best));
  };

  // The board is laid out left to right on every platform (scroll offsets differ between platforms
  // in right-to-left mode); in Arabic the hours run from the right, so the columns are reversed.
  const [vw, setVw] = useState(300);
  useEffect(() => {
    const n = day?.hours.length ?? 0;
    const W = n * COL;
    const x = IS_RTL ? (n - 1 - sel) * COL + 3 * COL - vw : (sel - 1) * COL;
    const t = setTimeout(() => scroll.current?.scrollTo({ x: Math.max(0, Math.min(W - vw, x)), animated: true }), 60);
    return () => clearTimeout(t);
    // only when the day changes; tapping an hour keeps the strip where the finger is
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayI, vw]);

  if (!day) return null;
  const h = day.hours[Math.min(sel, day.hours.length - 1)];
  const r = h.row;

  // tide curve for the whole day across the columns
  const sl = day.hours.map((x) => x.row.sl);
  const have = sl.filter((v): v is number => v != null);
  const lo = Math.min(...have), hi = Math.max(...have);
  const W = day.hours.length * COL;
  const TH = 46;
  const xAt = (i: number) => (IS_RTL ? W - (i + 0.5) * COL : (i + 0.5) * COL);
  const yAt = (v: number) => 6 + (1 - (v - lo) / Math.max(0.05, hi - lo)) * (TH - 12);
  const pts = have.length > 1 ? day.hours.map((x, i) => (x.row.sl == null ? null : `${xAt(i)},${yAt(x.row.sl)}`)).filter(Boolean).join(" ") : "";

  return (
    <View style={st.wrap}>
      {/* days */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }}>
        {days.map((d, i) => {
          const on = i === dayI;
          const locked = i >= 2 && !unlocked;
          return (
            <Pressable key={d.key} onPress={() => pickDay(i)} style={[st.day, on && st.dayOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[st.dayW, on && st.onT]}>{i === 0 ? tt("اليوم") : i === 1 ? tt("غدا") : WEEKDAY.format(d.d)}</Text>
              <Text style={[st.dayN, on && st.onT]}>{d.d.getDate()}</Text>
              <SkyIcon cloud={d.best.row.cloud} size={22} />
              {locked ? (
                <Text style={st.lock}>{tt("برو")}</Text>
              ) : (
                <View style={[st.dayScore, { backgroundColor: scoreHex(d.best.score) }]}>
                  <Text style={st.dayScoreT}>{d.best.score}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      {/* summary of the chosen hour */}
      <View style={st.sum}>
        <CountRing score={h.score} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={st.sumT}>{fmtTime(r.t)} · {h.score >= 70 ? tt("وقت ممتاز") : h.score >= 50 ? tt("وقت متوسط") : tt("وقت ضعيف")}</Text>
          <Text style={st.sumS}>{tt("أفضل ساعة في اليوم")} {fmtTime(day.best.row.t)} ({day.best.score})</Text>
          <View style={st.why}>
            {h.why.slice(0, 3).map(([sign, text], i) => (
              <Text key={i} style={[st.whyT, { color: sign === "+" ? C.good : C.bad }]} numberOfLines={1}>
                {sign === "+" ? "▲" : "▼"} {text}
              </Text>
            ))}
          </View>
        </View>
      </View>

      {/* the board */}
      <View style={st.board}>
        <View style={st.labels}>
          <Text style={[st.lab, { height: 34 }]}> </Text>
          <Text style={[st.lab, { height: 58 }]}>{tt("الصيد")}</Text>
          <Lab h={50} t={tt("الريح")} u={tt("كم/س")} />
          <Lab h={32} t={tt("الموج")} u={tt("م")} />
          <Text style={[st.lab, { height: TH }]}>{tt("المد")}</Text>
          <Lab h={32} t={tt("الجو")} u="°C" />
          <Text style={[st.lab, { height: 30 }]}>{tt("الضوء")}</Text>
        </View>
        <ScrollView ref={scroll as never} horizontal showsHorizontalScrollIndicator={false} style={{ direction: "ltr" }} onLayout={(e) => setVw(e.nativeEvent.layout.width)}>
          <View style={{ direction: "ltr" }}>
            <View style={{ flexDirection: "row", direction: "ltr" }}>
              {(IS_RTL ? [...day.hours].reverse() : day.hours).map((x) => {
                const i = day.hours.indexOf(x);
                return <HourCol key={+x.row.t} s={x} on={i === sel} now={+x.row.t === nowT} onPress={() => setSel(i)} />;
              })}
            </View>
            {/* tide row drawn over its own band, under the hour columns */}
            <View style={[st.tideBand, { top: 34 + 58 + 50 + 32, width: W, height: TH }]} pointerEvents="none">
              <Svg width={W} height={TH}>
                <Line x1={0} y1={TH - 1} x2={W} y2={TH - 1} stroke={C.line} strokeWidth={1} />
                {!!pts && <Polyline points={pts} fill="none" stroke="#3b8fd9" strokeWidth={2.5} strokeLinejoin="round" />}
                {r.sl != null && have.length > 1 && <Circle cx={xAt(sel)} cy={yAt(r.sl)} r={4.5} fill={C.accentHi} stroke="#fff" strokeWidth={1.5} />}
              </Svg>
            </View>
          </View>
        </ScrollView>
      </View>

      <View style={st.chips}>
        <Chip k={tt("المد")} v={h.tideState.split(" (")[0]} />
        <Chip k={tt("الضغط")} v={h.p3 != null ? tt("{0}{1} خلال 3 س", h.p3 > 0 ? "+" : "", h.p3.toFixed(1)) : "—"} />
        <Chip k={tt("القمر")} v={moonName(h.moon)} />
        <Chip k={tt("الماء")} v={r.sst != null ? `${Math.round(r.sst)}°` : "—"} />
        <Chip k={tt("الهبات")} v={r.gust != null ? tt("{0} كم/س", Math.round(r.gust)) : "—"} />
      </View>
    </View>
  );
}

const HourCol = memo(function HourCol({ s, on, now, onPress }: { s: Scored; on: boolean; now: boolean; onPress: () => void }) {
  const r = s.row;
  return (
    <Pressable onPress={onPress} style={[st.col, on && st.colOn]} accessibilityRole="button" accessibilityLabel={`${HOUR.format(r.t)} ${s.score}`}>
      <View style={{ height: 34, alignItems: "center", justifyContent: "center" }}>
        <Text style={[st.hr, on && { color: C.accent, fontFamily: F.bold }]}>{now ? tt("الآن") : HOUR.format(r.t)}</Text>
        {now && <View style={st.nowDot} />}
      </View>
      <View style={{ height: 58, justifyContent: "flex-end", alignItems: "center", paddingBottom: 4 }}>
        <Text style={st.scoreN}>{s.score}</Text>
        <View style={{ width: 26, height: Math.max(4, s.score * 0.32), borderRadius: 6, backgroundColor: scoreHex(s.score), opacity: on ? 1 : 0.8 }} />
      </View>
      <View style={{ height: 50, alignItems: "center", justifyContent: "center", gap: 2 }}>
        <View style={[st.windPill, { backgroundColor: windHex(r.wind) }]}>
          {r.wdir != null && (
            <Svg width={12} height={12} viewBox="0 0 12 12" style={{ transform: [{ rotate: `${(r.wdir + 180) % 360}deg` }] }}>
              <Path d="M6 1 L10 10 L6 8 L2 10 Z" fill="#fff" />
            </Svg>
          )}
          <Text style={st.windT}>{r.wind != null ? Math.round(r.wind) : "—"}</Text>
        </View>
        <Text style={st.small}>{r.gust != null ? Math.round(r.gust) : ""}</Text>
      </View>
      <View style={{ height: 32, alignItems: "center", justifyContent: "center" }}>
        <View style={[st.cell, { backgroundColor: waveHex(r.wave) }]}>
          <Text style={st.cellT}>{r.wave != null ? r.wave.toFixed(1) : "—"}</Text>
        </View>
      </View>
      <View style={{ height: 46 }} />
      <View style={{ height: 32, alignItems: "center", justifyContent: "center" }}>
        <View style={[st.cell, { backgroundColor: airHex(r.air) }]}>
          <Text style={st.cellT}>{r.air != null ? `${Math.round(r.air)}°` : "—"}</Text>
        </View>
      </View>
      <View style={{ height: 30, alignItems: "center", justifyContent: "center" }}>
        <LightIcon k={s.lightK} cloud={r.cloud} />
      </View>
    </Pressable>
  );
});

/** Score ring whose number counts up to the new value. */
const ACircle = Animated.createAnimatedComponent(Circle);
function CountRing({ score }: { score: number }) {
  const r = 28, len = 2 * Math.PI * r;
  const v = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = v.addListener(({ value }) => setShown(Math.round(value * 100)));
    Animated.timing(v, { toValue: score / 100, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [score, v]);
  return (
    <View style={st.ring} accessibilityLabel={tt("تقييم الصيد {0} من 100", score)}>
      <Svg width={70} height={70} viewBox="0 0 70 70">
        <Circle cx={35} cy={35} r={r} stroke={C.line} strokeWidth={6} fill="none" />
        <ACircle cx={35} cy={35} r={r} stroke={scoreHex(score)} strokeWidth={6} strokeLinecap="round" fill="none"
          strokeDasharray={`${len} ${len}`} strokeDashoffset={v.interpolate({ inputRange: [0, 1], outputRange: [len, 0] })} transform="rotate(-90 35 35)" />
      </Svg>
      <Text style={st.ringN}>{shown}</Text>
    </View>
  );
}

function SkyIcon({ cloud, size }: { cloud: number | null; size: number }) {
  const c = cloud ?? 0;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {c < 70 && <Circle cx={c < 25 ? 12 : 15} cy={c < 25 ? 12 : 9} r={5} fill="#f2b84b" />}
      {c >= 25 && <Path d="M6 18 h11 a4 4 0 0 0 0-8 a5 5 0 0 0-9.5 1.5 A3.3 3.3 0 0 0 6 18z" fill={c >= 70 ? "#9aa7ad" : "#e7ecee"} />}
    </Svg>
  );
}

function LightIcon({ k, cloud }: { k: Scored["lightK"]; cloud: number | null }) {
  if (k === "night") return <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M15 3a9 9 0 1 0 6 15 7 7 0 0 1-6-15z" fill="#c9d3e6" /></Svg>;
  if (k === "low") return <Svg width={20} height={18} viewBox="0 0 26 22"><Circle cx={13} cy={16} r={6} fill="#f08a4b" /><Line x1={1} y1={17} x2={25} y2={17} stroke={C.mute} strokeWidth={2} /></Svg>;
  return <SkyIcon cloud={cloud} size={20} />;
}

const Lab = ({ h, t, u }: { h: number; t: string; u: string }) => (
  <View style={{ height: h, justifyContent: "center", alignItems: "center" }}>
    <Text style={[st.lab, { paddingTop: 0 }]}>{t}</Text>
    <Text style={st.unit}>{u}</Text>
  </View>
);

const Chip = ({ k, v }: { k: string; v: string }) => (
  <View style={st.chip}>
    <Text style={st.chipK}>{k}</Text>
    <Text style={st.chipV} numberOfLines={1}>{v}</Text>
  </View>
);

const st = StyleSheet.create({
  wrap: { gap: 12 },
  day: { width: 66, paddingVertical: 8, borderRadius: 18, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, alignItems: "center", gap: 3 },
  dayOn: { backgroundColor: C.accent, borderColor: C.accent },
  onT: { color: C.onAccent },
  dayW: { color: C.mute, fontFamily: F.semi, fontSize: 12 },
  dayN: { color: C.text, fontFamily: F.display, fontSize: 18, lineHeight: 24 },
  dayScore: { minWidth: 30, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 1, alignItems: "center" },
  dayScoreT: { color: "#06121a", fontFamily: F.bold, fontSize: 12 },
  lock: { color: C.accentHi, fontFamily: F.semi, fontSize: 11 },
  sum: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 12 },
  ring: { width: 70, height: 70, alignItems: "center", justifyContent: "center" },
  ringN: { position: "absolute", color: C.text, fontFamily: F.display, fontSize: 22 },
  sumT: { color: C.text, fontFamily: F.bold, fontSize: 16, textAlign: "left" },
  sumS: { color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: "left" },
  why: { gap: 1 },
  whyT: { fontFamily: F.reg, fontSize: 12, textAlign: "left" },
  board: { flexDirection: "row", backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.line, overflow: "hidden" },
  labels: { width: 54, borderEndWidth: 1, borderEndColor: C.line, backgroundColor: C.cardHi },
  lab: { color: C.mute, fontFamily: F.semi, fontSize: 11, textAlign: "center", textAlignVertical: "center", paddingTop: 8 },
  unit: { color: C.mute, fontFamily: F.reg, fontSize: 9, textAlign: "center" },
  col: { width: COL, alignItems: "stretch" },
  colOn: { backgroundColor: C.cardHi },
  hr: { color: C.mute, fontFamily: F.reg, fontSize: 12 },
  nowDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent, marginTop: 2 },
  scoreN: { color: C.text, fontFamily: F.bold, fontSize: 11, marginBottom: 2 },
  windPill: { flexDirection: "row", alignItems: "center", gap: 2, borderRadius: 10, paddingHorizontal: 5, paddingVertical: 3, minWidth: 40, justifyContent: "center" },
  windT: { color: "#fff", fontFamily: F.bold, fontSize: 12 },
  small: { color: C.mute, fontFamily: F.reg, fontSize: 10 },
  cell: { minWidth: 40, borderRadius: 8, paddingVertical: 3, alignItems: "center" },
  cellT: { color: "#fff", fontFamily: F.bold, fontSize: 12 },
  tideBand: { position: "absolute", left: 0 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexGrow: 1, minWidth: "30%", backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingVertical: 7, paddingHorizontal: 10 },
  chipK: { color: C.mute, fontFamily: F.reg, fontSize: 11, textAlign: "left" },
  chipV: { color: C.text, fontFamily: F.semi, fontSize: 13, textAlign: "left" },
});
