import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { kmBetween, type LatLng } from "../../core/geo";
import { fmtDistance } from "../../core/nav";
import { HARBOUR_KIND_NAME, type Harbour } from "../../core/harbours";
import { HAZARD_KIND_NAME, type Hazard } from "../../core/hazards";
import type { Spot } from "../../lib/local";
import { C, F } from "../../theme";
import { tt } from "../../i18n";
import type { MapView } from "./mapConfig";

// "In this area": what the map is showing, grouped by kind, nearest to the centre first. Folded it
// is one line of counts; opened it lists the closest few, and a tap opens that place's card.

type Tab = "spots" | "harb" | "haz";
type Row = { key: string; title: string; sub: string; lat: number; lng: number; km: number; pick: () => void };

export function inView(p: LatLng, b: MapView["bounds"]) {
  if (!b) return true;
  const [x1, y1, x2, y2] = b;
  return p.lng >= Math.min(x1, x2) && p.lng <= Math.max(x1, x2) && p.lat >= Math.min(y1, y2) && p.lat <= Math.max(y1, y2);
}

export function AreaList(p: {
  view: MapView | null;
  spots: Spot[];
  harbours: Harbour[] | null;
  hazards: Hazard[] | null;
  onSpot: (s: Spot) => void;
  onHarbour: (h: Harbour) => void;
  onHazard: (h: Hazard) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("spots");
  const lists = useMemo(() => {
    const c = p.view ? { lat: p.view.lat, lng: p.view.lng } : null;
    const b = p.view?.bounds ?? null;
    const near = (x: LatLng) => (c ? kmBetween(c, x) : 0);
    const by = (a: Row, z: Row) => a.km - z.km;
    return {
      spots: p.spots.filter((s) => inView(s, b)).map<Row>((s) => ({ key: s.id, title: s.name, sub: "", lat: s.lat, lng: s.lng, km: near(s), pick: () => p.onSpot(s) })).sort(by),
      harb: (p.harbours ?? []).filter((h) => inView(h, b)).map<Row>((h, i) => ({
        key: `h${i}`, title: h.name || h.nameEn || tt(HARBOUR_KIND_NAME[h.kind]), sub: tt(HARBOUR_KIND_NAME[h.kind]) + (h.kind !== "f" && h.info.fuel ? ` · ${tt("يتوفر وقود")}` : ""),
        lat: h.lat, lng: h.lng, km: near(h), pick: () => p.onHarbour(h),
      })).sort(by),
      haz: (p.hazards ?? []).filter((h) => inView(h, b)).map<Row>((h, i) => ({
        key: `z${i}`, title: h.name || h.nameEn || tt(HAZARD_KIND_NAME[h.kind]), sub: tt(HAZARD_KIND_NAME[h.kind]) + (h.info.depth != null ? ` · ${tt("{0} م", String(h.info.depth))}` : ""),
        lat: h.lat, lng: h.lng, km: near(h), pick: () => p.onHazard(h),
      })).sort(by),
    };
  }, [p.view, p.spots, p.harbours, p.hazards]);

  const tabs: [Tab, string][] = [["spots", tt("نقاطي")], ["harb", tt("الموانئ والوقود")], ["haz", tt("الحطام والعوائق")]];
  const rows = lists[tab].slice(0, 8);

  return (
    <View style={{ gap: 8 }}>
      <Pressable style={st.head} onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={st.title}>{tt("في هذه المنطقة")}</Text>
        <Text style={st.counts} numberOfLines={1}>
          {tt("{0} نقطة · {1} مرسى ووقود · {2} حطام وعائق", String(lists.spots.length), String(lists.harb.length), String(lists.haz.length))}
        </Text>
        <Text style={st.chev}>{open ? "⌃" : "⌄"}</Text>
      </Pressable>
      {open && (
        <>
          <View style={st.tabs}>
            {tabs.map(([k, label]) => (
              <Pressable key={k} style={[st.tab, tab === k && st.tabOn]} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
                <Text style={[st.tabT, tab === k && { color: C.onAccent }]} numberOfLines={2}>{label} ({lists[k].length})</Text>
              </Pressable>
            ))}
          </View>
          {rows.length === 0 ? (
            <Text style={st.empty}>
              {tab !== "spots" && (p.view?.zoom ?? 0) < 7 ? tt("قرب الخريطة لتظهر المراسي والحطام.") : tt("لا شيء هنا. حرك الخريطة أو كبرها.")}
            </Text>
          ) : (
            rows.map((r) => (
              <Pressable key={r.key} style={st.row} onPress={r.pick} accessibilityRole="button">
                <View style={{ flex: 1 }}>
                  <Text style={st.rT} numberOfLines={1}>{r.title}</Text>
                  {!!r.sub && <Text style={st.rS} numberOfLines={1}>{r.sub}</Text>}
                </View>
                <Text style={st.km}>{fmtDistance(r.km)}</Text>
              </Pressable>
            ))
          )}
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { color: C.text, fontFamily: F.bold, fontSize: 15 },
  counts: { flex: 1, color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: "left" },
  chev: { color: C.accent, fontFamily: F.bold, fontSize: 18 },
  tabs: { flexDirection: "row", gap: 6 },
  tab: { flex: 1, paddingVertical: 7, paddingHorizontal: 6, borderRadius: 999, backgroundColor: C.cardHi, alignItems: "center" },
  tabOn: { backgroundColor: C.accent },
  tabT: { color: C.text, fontFamily: F.semi, fontSize: 12, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.bg, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10 },
  rT: { color: C.text, fontFamily: F.semi, fontSize: 14, textAlign: "left" },
  rS: { color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: "left" },
  km: { color: C.accent, fontFamily: F.semi, fontSize: 13 },
  empty: { color: C.mute, fontFamily: F.reg, fontSize: 13, textAlign: "left" },
});
