import { useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { C, F } from "../../theme";
import { tt } from "../../i18n";

// One sheet for every map layer, grouped in tabs, each layer a card with a picture, a line on what
// it shows and an (i) for more. Replaces the row of pills over the map, which got crowded.

type Thumb = "street" | "sat" | "depth" | "relief" | "marks" | "harb" | "haz";
export type LayerState = { sat: boolean; satBusy: boolean; seamarks: boolean; depth: boolean; relief: boolean; harb: boolean; haz: boolean };
export type LayerKey = "sat" | "seamarks" | "depth" | "relief" | "harb" | "haz";

type Props = {
  visible: boolean;
  onClose: () => void;
  state: LayerState;
  onSet: (k: LayerKey, on: boolean) => void;
  onReset: () => void;
};

const TABS = ["الخريطة", "البحر", "النقاط"] as const;

export function LayersSheet({ visible, onClose, state, onSet, onReset }: Props) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<(typeof TABS)[number]>("البحر");
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={st.dim} onPress={onClose} accessibilityLabel={tt("إغلاق")} />
      <View style={[st.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={st.grip} />
        <View style={st.head}>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button">
            <Text style={st.done}>{tt("تم")}</Text>
          </Pressable>
          <Text style={st.title}>{tt("طبقات الخريطة")}</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={st.tabs} accessibilityRole="tablist">
          {TABS.map((t) => (
            <Pressable key={t} style={[st.tab, tab === t && st.tabOn]} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
              <Text style={[st.tabT, tab === t && st.tabTOn]}>{tt(t)}</Text>
            </Pressable>
          ))}
        </View>
        <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 8 }}>
          {tab === "الخريطة" && (
            <>
              <Text style={st.group}>{tt("الخريطة الأساسية")}</Text>
              <Card thumb="street" title={tt("خريطة عادية")} sub={tt("الشوارع والأسماء والساحل")} on={!state.sat} radio onPress={() => onSet("sat", false)}
                info={tt("خريطة الشوارع والأسماء من OpenStreetMap. خفيفة وتعمل دون إنترنت في المناطق التي حفظتها.")} />
              <Card thumb="sat" title={tt("قمر صناعي")} sub={state.satBusy ? tt("أجهز الصور...") : tt("صور جوية حقيقية للساحل والفشوت")} on={state.sat} radio onPress={() => onSet("sat", true)}
                info={tt("صور الأقمار الصناعية من Esri. تحتاج إنترنت، وتفيد لرؤية الفشوت والقنوات والشعاب من فوق.")} />
            </>
          )}
          {tab === "البحر" && (
            <>
              <Card thumb="depth" title={tt("الأعماق")} sub={tt("ألوان وخطوط العمق بالمتر، دون إنترنت")} on={state.depth} onPress={() => onSet("depth", !state.depth)}
                info={tt("أعماق GEBCO 2026 لكل سواحل العالم، تنزل مع الخريطة وتحفظ في جوالك. للإرشاد فقط، وليست خريطة ملاحية.")} />
              <Card thumb="relief" title={tt("تضاريس القاع")} sub={state.depth ? tt("تظليل يبرز الحفر والمرتفعات تحت الماء") : tt("شغل الأعماق أولا")} on={state.depth && state.relief} disabled={!state.depth} onPress={() => onSet("relief", !state.relief)}
                info={tt("تظليل يحسبه جوالك من شبكة الأعماق، فتظهر الحواف والقنوات والمرتفعات. يقوى عند التصغير ويختفي عند التقريب الشديد.")} />
              <Card thumb="marks" title={tt("العلامات البحرية")} sub={tt("العوامات والأنوار وعلامات الملاحة")} on={state.seamarks} onPress={() => onSet("seamarks", !state.seamarks)}
                info={tt("العوامات والأنوار والعلامات من OpenSeaMap. تحتاج إنترنت، وقد تنقص في بعض المناطق.")} />
            </>
          )}
          {tab === "النقاط" && (
            <>
              <Card thumb="harb" title={tt("الموانئ والوقود")} sub={tt("المراسي ومحطات الوقود البحري والموانئ")} on={state.harb} onPress={() => onSet("harb", !state.harb)}
                info={tt("من OpenStreetMap لكل العالم، تظهر عند التقريب. اضغط أي نقطة لترى الوقود والمراسي والاتصال وملاحظات الصيادين.")} />
              <Card thumb="haz" title={tt("الحطام والعوائق")} sub={tt("حطام السفن والصخور والعوائق المغمورة")} on={state.haz} onPress={() => onSet("haz", !state.haz)}
                info={tt("من OpenStreetMap وOpenSeaMap. الحطام يجمع الأسماك، والصخور خطر على القارب. الحلقة الحمراء لما يشكل خطرا.")} />
            </>
          )}
          <Pressable onPress={onReset} style={{ alignSelf: "center", padding: 8 }} accessibilityRole="button">
            <Text style={st.reset}>{tt("إرجاع الوضع الافتراضي")}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

function Card(p: { thumb: Thumb; title: string; sub: string; on: boolean; onPress: () => void; info: string; radio?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      onPress={p.disabled ? undefined : p.onPress}
      style={[st.card, p.on && st.cardOn, p.disabled && { opacity: 0.5 }]}
      accessibilityRole={p.radio ? "radio" : "switch"}
      accessibilityState={{ checked: p.on, disabled: p.disabled }}
    >
      <ThumbPic kind={p.thumb} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.cTitle}>{p.title}</Text>
        <Text style={st.cSub}>{p.sub}</Text>
      </View>
      {!p.radio && <Switch value={p.on} disabled={p.disabled} onValueChange={p.onPress} trackColor={{ true: C.accent, false: C.line }} thumbColor="#fff" />}
      <Pressable onPress={() => Alert.alert(p.title, p.info)} hitSlop={10} accessibilityRole="button" accessibilityLabel={tt("معلومات")}>
        <View style={st.i}><Text style={st.iT}>i</Text></View>
      </Pressable>
    </Pressable>
  );
}

function ThumbPic({ kind }: { kind: Thumb }) {
  const sea = "#2f7f9a", deep = "#123f5c", land = "#d9c9a0";
  return (
    <View style={st.thumb}>
      <Svg width={56} height={56} viewBox="0 0 56 56">
        <Rect width={56} height={56} fill={kind === "street" ? "#a9d3e6" : sea} />
        {kind === "street" && (
          <>
            <Path d="M0 30 Q18 18 30 26 T56 20 V56 H0Z" fill="#eef0e6" />
            <Path d="M6 56 L22 32 M22 32 L50 40" stroke="#f2b84b" strokeWidth={2.5} fill="none" />
            <Path d="M14 44 H40" stroke="#c9c9c9" strokeWidth={1.5} />
          </>
        )}
        {kind === "sat" && (
          <>
            <Rect width={56} height={56} fill="#0f3a4a" />
            <Path d="M0 34 Q14 22 28 30 T56 24 V56 H0Z" fill="#8c7a55" />
            <Path d="M8 30 Q20 24 30 30" stroke="#4fb3b3" strokeWidth={5} fill="none" opacity={0.7} />
            <Circle cx={40} cy={44} r={4} fill="#5b6b3a" />
          </>
        )}
        {kind === "depth" && (
          <>
            <Rect width={56} height={56} fill={deep} />
            <Path d="M0 0 H56 V18 Q30 26 0 14Z" fill="#7fd0e0" />
            <Path d="M0 14 Q30 26 56 18 V32 Q28 40 0 30Z" fill="#3fa3c4" />
            <Path d="M0 30 Q28 40 56 32" stroke="#fff" strokeWidth={1} fill="none" opacity={0.7} />
            <Path d="M0 14 Q30 26 56 18" stroke="#fff" strokeWidth={1} fill="none" opacity={0.7} />
          </>
        )}
        {kind === "relief" && (
          <>
            <Rect width={56} height={56} fill="#5d7f8f" />
            <Path d="M0 40 Q14 20 26 30 T56 18 V56 H0Z" fill="#2c4a58" />
            <Path d="M0 40 Q14 20 26 30 T56 18" stroke="#c9dde4" strokeWidth={2} fill="none" />
          </>
        )}
        {kind === "marks" && (
          <>
            <Path d="M14 40 L18 22 L22 40Z" fill="#e5675a" />
            <Path d="M34 40 L38 22 L42 40Z" fill="#5fd39a" />
            <Circle cx={28} cy={14} r={4} fill="#f3dca8" />
          </>
        )}
        {kind === "harb" && (
          <>
            <Path d="M0 0 H22 V56 H0Z" fill={land} />
            <Path d="M22 18 H40 M22 30 H44 M22 42 H38" stroke="#eee" strokeWidth={3} />
            <Circle cx={44} cy={14} r={6} fill="#d9b36c" />
          </>
        )}
        {kind === "haz" && (
          <>
            <Circle cx={28} cy={28} r={13} fill="none" stroke="#e5675a" strokeWidth={3} />
            <Path d="M18 32 L28 24 L38 32 L34 34 L22 34Z" fill="#2b2b2b" />
          </>
        )}
      </Svg>
    </View>
  );
}

const st = StyleSheet.create({
  dim: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: {
    maxHeight: "78%", backgroundColor: C.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26,
    borderTopWidth: 1, borderColor: C.line, paddingHorizontal: 14, paddingTop: 8, gap: 10,
  },
  grip: { alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: C.line },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  done: { color: C.accent, fontFamily: F.bold, fontSize: 15 },
  title: { color: C.text, fontFamily: F.bold, fontSize: 18 },
  tabs: { flexDirection: "row", backgroundColor: C.card, borderRadius: 999, padding: 4, gap: 4 },
  tab: { flex: 1, paddingVertical: 9, borderRadius: 999, alignItems: "center" },
  tabOn: { backgroundColor: C.accent },
  tabT: { color: C.mute, fontFamily: F.semi, fontSize: 14 },
  tabTOn: { color: C.onAccent },
  group: { color: C.mute, fontFamily: F.semi, fontSize: 13, textAlign: "left" },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.card, borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 10 },
  cardOn: { borderColor: C.accent },
  thumb: { width: 56, height: 56, borderRadius: 12, overflow: "hidden" },
  cTitle: { color: C.text, fontFamily: F.bold, fontSize: 15, textAlign: "left" },
  cSub: { color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: "left", lineHeight: 18 },
  i: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: C.mute, alignItems: "center", justifyContent: "center" },
  iT: { color: C.mute, fontFamily: F.bold, fontSize: 13 },
  reset: { color: C.accent, fontFamily: F.semi, fontSize: 14 },
});
