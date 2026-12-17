import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { overall, rateArea, type Level, type QualityRow } from "../../core/quality";
import { depthCovers, type DepthData } from "../../core/depth";
import { C, F } from "../../theme";
import { tt } from "../../i18n";
import type { MapView } from "./mapConfig";
import type { LatLng } from "../../core/geo";
import { inView } from "./AreaList";

const COLOR: Record<Level, string> = { good: "#3aa57a", fair: "#d59b2f", low: "#d9772b", none: "#c4544b", zoom: "#8a96a3" };
const WORD: Record<Level, string> = {
  good: "جيدة",
  fair: "متوسطة",
  low: "محدودة",
  none: "لا بيانات",
  zoom: "قرب الخريطة",
};
const TITLE: Record<QualityRow["key"], string> = {
  depth: "الأعماق",
  tide: "المد والجزر",
  harb: "المراسي والوقود",
  haz: "الحطام والعوائق",
};
// Where each layer comes from and how old it is, shown next to its rating.
const SOURCE: Record<QualityRow["key"], string> = {
  depth: "GEBCO 2026، شبكة عالمية عامة",
  tide: "FES2022، توقع لا قياس",
  harb: "OpenStreetMap، ديسمبر 2026",
  haz: "OpenStreetMap، ديسمبر 2026",
};

/** "Data quality here": one line of coloured dots, opening to a row per layer with its source. */
export function DataQuality({ view, depthData, harbours, hazards }: {
  view: MapView | null;
  depthData: DepthData | null;
  harbours: LatLng[] | null;
  hazards: LatLng[] | null;
}) {
  const [open, setOpen] = useState(false);
  if (!view) return null;
  const rows = rateArea({
    lat: view.lat,
    lng: view.lng,
    zoom: view.zoom,
    depthCovered: depthCovers(depthData, view.lng, view.lat),
    harbours: harbours ? harbours.filter((h) => inView(h, view.bounds)).length : null,
    hazards: hazards ? hazards.filter((h) => inView(h, view.bounds)).length : null,
  });
  const all = overall(rows);
  return (
    <View style={{ gap: 6 }}>
      <Pressable style={st.head} onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={st.title}>{tt("جودة المعلومات هنا")}</Text>
        <View style={st.dots}>
          {rows.map((r) => <View key={r.key} style={[st.dot, { backgroundColor: COLOR[r.level] }]} />)}
        </View>
        <Text style={[st.word, { color: COLOR[all] }]}>{tt(WORD[all])}</Text>
        <Text style={st.chev}>{open ? "⌃" : "⌄"}</Text>
      </Pressable>
      {open && (
        <>
          {rows.map((r) => (
            <View key={r.key} style={st.row}>
              <View style={[st.dot, { backgroundColor: COLOR[r.level] }]} />
              <View style={{ flex: 1 }}>
                <Text style={st.rT}>{tt(TITLE[r.key])}</Text>
                <Text style={st.rS}>{tt(SOURCE[r.key])}</Text>
              </View>
              <Text style={[st.rL, { color: COLOR[r.level] }]}>{tt(WORD[r.level])}</Text>
            </View>
          ))}
          <Text style={st.warn}>
            {tt("عدم ظهور حطام أو عوائق يعني أن المصدر لا يعرفها، لا أن المكان آمن. التطبيق للإرشاد وليس أداة ملاحة معتمدة؛ اعتمد على الخرائط الملاحية الرسمية وأجهزة القارب.")}
          </Text>
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { color: C.text, fontFamily: F.bold, fontSize: 15 },
  dots: { flex: 1, flexDirection: "row", gap: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  word: { fontFamily: F.semi, fontSize: 12 },
  chev: { color: C.accent, fontFamily: F.bold, fontSize: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.bg, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10 },
  rT: { color: C.text, fontFamily: F.semi, fontSize: 14, textAlign: "left" },
  rS: { color: C.mute, fontFamily: F.reg, fontSize: 11, textAlign: "left" },
  rL: { fontFamily: F.semi, fontSize: 12 },
  warn: { color: C.mute, fontFamily: F.reg, fontSize: 12, lineHeight: 19, textAlign: "left" },
});
