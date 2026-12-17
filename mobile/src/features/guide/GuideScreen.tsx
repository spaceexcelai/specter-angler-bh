import { memo, useEffect, useMemo, useState } from "react";
import { Alert, Image, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { SvgXml } from "react-native-svg";
import { useLocalSearchParams } from "expo-router";
import { Card, H2, P, Rise, Screen, tap } from "../../components/ui";
import { FIRST_AID, GUIDE, commonsImg, commonsPage, isDanger, runs, youtube, type Fish, type Lure, type Photo } from "../../core/guide";
import { C, F } from "../../theme";
import { usePlace } from "../place";
import { GearSection } from "./GearSection";
import { myFishName, myFishPhoto, setMyFishName, setMyFishPhoto } from "../../lib/fishPrefs";
import { PICKER_BASE64, dropPhoto, keepPhoto } from "../../lib/photos";
import { IS_AR, IS_RTL, tt } from "../../i18n";
import { SEA_NAME, SEAS, seasFor, type Sea } from "../../core/seas";
import { LICENSE_NAME, loadSpecies, pageUrl, photoUrl, speciesFor, type Species } from "../../core/fishPhotos";

type Tab = "fish" | "lures" | "gear" | "terms";
const TABS: [Tab, string][] = [["fish", tt("الأسماك")], ["lures", tt("الطعوم")], ["gear", tt("المعدات")], ["terms", tt("المصطلحات")]];

/** The field guide from the first app: Gulf fish, lures, gear, terms. */
export function GuideScreen() {
  const p = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>((TABS.find(([k]) => k === p.tab)?.[0] as Tab) ?? "fish");
  return (
    <Screen underHeader>
      <View style={st.seg}>
        {TABS.map(([k, l]) => (
          <Pressable key={k} style={[st.segB, tab === k && st.segOn]} onPress={() => { tap(); setTab(k); }} accessibilityState={{ selected: tab === k }}>
            <Text style={[st.segT, tab === k && { color: C.onAccent }]}>{l}</Text>
          </Pressable>
        ))}
      </View>
      {tab === "fish" && <FishList />}
      {tab === "lures" && GUIDE.lures.map((l, i) => <LureCard key={l.id} l={l} delay={i * 40} />)}
      {tab === "gear" && <GearSection />}
      {tab === "terms" && <Terms />}
    </Screen>
  );
}

export function Rich({ s, style }: { s: string; style?: object }) {
  return (
    <Text style={[st.p, style]}>
      {runs(s).map((r, i) => (
        <Text key={i} style={r.b ? { fontFamily: F.bold, color: C.text } : undefined}>{r.t}</Text>
      ))}
    </Text>
  );
}

/** A real photo when one is licensed, else the drawing; a broken link falls back to the drawing. */
function Picture({ photo, svg, h, label, real }: { photo: Photo | null; svg: string | null; h: number; label: string; real?: Species }) {
  const [err, setErr] = useState(false);
  const [err2, setErr2] = useState(false);
  if (photo && !err) {
    return <Image source={{ uri: commonsImg(photo.file, 800) }} style={[st.pic, { height: h }]} resizeMode="cover" onError={() => setErr(true)} accessibilityLabel={label} />;
  }
  if (real && !err2) {
    return <Image source={{ uri: photoUrl(real) }} style={[st.pic, { height: h }]} resizeMode="cover" onError={() => setErr2(true)} accessibilityLabel={label} />;
  }
  return <View style={[st.pic, st.picBg, { height: h }]}>{svg ? <SvgXml xml={svg} width="80%" height={h * 0.8} /> : null}</View>;
}

const RealCredit = ({ s }: { s: Species }) => (
  <Pressable onPress={() => Linking.openURL(pageUrl(s))} accessibilityRole="link">
    <Text style={st.credit}>{tt("صورة:")} {s.credit.replace(/^\(c\)\s*/i, "")} · {LICENSE_NAME[s.license]} · iNaturalist</Text>
  </Pressable>
);

const Credit = ({ photo, real }: { photo: Photo | null; real?: Species }) =>
  !photo && real ? <RealCredit s={real} /> : photo ? (
    <Pressable onPress={() => Linking.openURL(commonsPage(photo.file))} accessibilityRole="link">
      <Text style={st.credit}>{tt("صورة:")} {photo.by || "Wikimedia Commons"}{photo.lic ? ` · ${photo.lic}` : ""} · Wikimedia Commons{photo.note ? ` · ${photo.note}` : ""}</Text>
    </Pressable>
  ) : (
    <Text style={st.credit}>{tt("رسم توضيحي، لا تتوفر صورة مرخصة لهذا النوع بعد.")}</Text>
  );

function FishList() {
  const { country } = usePlace();
  const mine = seasFor(country.id);
  const [filter, setFilter] = useState<"all" | "lure" | "danger">("all");
  const [sea, setSea] = useState<Sea | "all">(mine[0]);
  const [open, setOpen] = useState<string | null>(null);
  const seaOrder = [...mine, ...SEAS.filter((s) => !mine.includes(s))];
  const [species, setSpecies] = useState<Species[]>([]);
  useEffect(() => {
    let live = true;
    loadSpecies().then((l) => live && setSpecies(l));
    return () => { live = false; };
  }, []);
  const bySci = useMemo(() => new Map(species.map((x) => [x.sci, x])), [species]);
  const list = GUIDE.fish
    .filter((f) => sea === "all" || f.seas.includes(sea))
    .filter((f) => filter === "all" || (filter === "danger" ? isDanger(f) : f.tags.includes("lure")));
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.seaChips}>
        {[...seaOrder, "all" as const].map((k) => (
          <Pressable key={k} style={[st.chip, sea === k && st.chipOn]} onPress={() => { setSea(k); setOpen(null); }} accessibilityRole="button" accessibilityState={{ selected: sea === k }}>
            <Text style={[st.chipT, sea === k && { color: C.onAccent }]}>{k === "all" ? tt("كل البحار") : SEA_NAME[k]}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={st.chips}>
        {([["all", tt("الكل")], ["lure", tt("تصاد بالطعم الصناعي")], ["danger", tt("خطرة")]] as const).map(([k, l]) => (
          <Pressable key={k} style={[st.chip, filter === k && st.chipOn]} onPress={() => setFilter(k)}>
            <Text style={[st.chipT, filter === k && { color: C.onAccent }]}>{l}</Text>
          </Pressable>
        ))}
      </View>
      {list.map((f, i) => (
        <FishCard key={f.id} f={f} real={bySci.get(GROUP_PHOTO[f.sci] ?? f.sci)} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} delay={i * 40} />
      ))}
      {filter === "danger" && <FirstAid />}
      {filter === "all" && <AllSpecies list={species} sea={sea} />}
    </>
  );
}

const FishCard = memo(function FishCard({ f, real, open, onToggle, delay }: { f: Fish; real?: Species; open: boolean; onToggle: () => void; delay: number }) {
  const danger = isDanger(f);
  const fn = f.ar;
  const [name, setName] = useState(myFishName(f.id));
  const [mine, setMine] = useState(myFishPhoto(f.id));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name ?? "");

  const saveName = () => {
    setMyFishName(f.id, draft);
    setName(myFishName(f.id));
    setEditing(false);
  };
  const pickPhoto = async (camera: boolean) => {
    if (camera && Platform.OS !== "web") {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(tt("الكاميرا"), tt("اسمح للتطبيق باستخدام الكاميرا من إعدادات الجوال."));
        return;
      }
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.6, base64: PICKER_BASE64, allowsEditing: true, aspect: [16, 10] };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    const uri = await keepPhoto(PICKER_BASE64 && a.base64 ? `data:${a.mimeType ?? "image/jpeg"};base64,${a.base64}` : a.uri);
    if (mine) dropPhoto(mine);
    setMyFishPhoto(f.id, uri);
    setMine(uri);
  };
  const removePhoto = () => {
    if (mine) dropPhoto(mine);
    setMyFishPhoto(f.id, null);
    setMine(null);
  };

  return (
    <Rise delay={delay}>
      <Pressable onPress={onToggle} style={[st.card, danger && { borderColor: C.bad }]} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        {mine ? (
          <Image source={{ uri: mine }} style={[st.pic, { height: open ? 200 : 140 }]} resizeMode="cover" accessibilityLabel={name ?? fn} />
        ) : (
          <Picture photo={f.photo} svg={f.svg} h={open ? 200 : 140} label={fn} real={real} />
        )}
        <View style={st.cardBody}>
          <View style={st.row}>
            <Text style={st.name}>{name ?? fn}</Text>
            {danger && <Text style={st.danger}>{tt("خطرة")}</Text>}
          </View>
          {!!name && <Text style={st.orig}>{tt("الاسم في الدليل:")} {f.ar}</Text>}
          <Text style={st.en}>{f.en} · {f.sci}</Text>
          {open ? (
            <View style={{ gap: 10, marginTop: 6 }}>
              <Sec t={tt("كيف تميزها؟")} b={f.look} />
              <Sec t={tt("أين تجدها؟")} b={f.where} />
              <Sec t={tt("بماذا تصاد؟")} b={f.lure} />
              {!!f.warn && (
                <View style={[st.warn, danger && { borderColor: C.bad }]}>
                  <Text style={[st.secT, { color: danger ? C.bad : C.mid }]}>{tt("تنبيه")}</Text>
                  <Text style={st.p}>{f.warn}</Text>
                </View>
              )}
              {mine ? <Text style={st.credit}>{tt("صورتك. الصورة الأصلية تعود إذا حذفتها.")}</Text> : <Credit photo={f.photo} real={real} />}

              <View style={st.mineBox}>
                <Text style={st.secT}>{tt("اسمها عندكم وصورتك")}</Text>
                {editing ? (
                  <View style={{ gap: 8 }}>
                    <TextInput style={st.in} value={draft} onChangeText={setDraft} placeholder={tt("مثلا: اسمها في منطقتك بدل «{0}»", f.ar)} placeholderTextColor={C.mute} maxLength={40} autoFocus />
                    <View style={st.chips}>
                      <Small t={tt("حفظ")} on={saveName} strong />
                      <Small t={tt("إلغاء")} on={() => { setDraft(name ?? ""); setEditing(false); }} />
                      {!!name && <Small t={tt("الاسم الأصلي")} on={() => { setMyFishName(f.id, null); setName(null); setDraft(""); setEditing(false); }} />}
                    </View>
                  </View>
                ) : (
                  <View style={st.chips}>
                    <Small t={name ? tt("عدل الاسم") : tt("سمها باسمها عندكم")} on={() => setEditing(true)} />
                    <Small t={tt("صورة من الكاميرا")} on={() => pickPhoto(true)} />
                    <Small t={tt("من الصور")} on={() => pickPhoto(false)} />
                    {!!mine && <Small t={tt("احذف صورتي")} on={removePhoto} />}
                  </View>
                )}
                <Text style={st.credit}>{tt("يظهر اسمك في الدليل والسجل وبطاقة المشاركة، ويبقى على جوالك.")}</Text>
              </View>

              {danger && <FirstAid />}
            </View>
          ) : (
            <Text style={st.more}>{tt("اضغط للتفاصيل")}</Text>
          )}
        </View>
      </Pressable>
    </Rise>
  );
});

/** Guide entries that cover a group: the photo of one common member. */
const GROUP_PHOTO: Record<string, string> = {
  "Caranx / Carangoides spp.": "Caranx ignobilis",
  "Siganus spp.": "Siganus sutor",
  "Sphyraena spp.": "Sphyraena jello",
  "Pterois spp.": "Pterois miles",
  Dasyatidae: "Pastinachus sephen",
};

/** Arabic name in Arabic, else the English one (iNaturalist has Arabic names for a few). */
const spName = (x: Species) => (IS_AR ? x.ar || x.en : x.en || x.ar) || x.sci;

/** Every saltwater species of the sea with a real photo (the guide above covers the main ones in depth). */
function AllSpecies({ list, sea }: { list: Species[]; sea: Sea | "all" }) {
  const [q, setQ] = useState("");
  const [n, setN] = useState(24);
  const [pick, setPick] = useState<Species | null>(null);
  const all = useMemo(() => speciesFor(list, sea, q), [list, sea, q]);
  useEffect(() => setN(24), [sea, q]);
  if (!list.length) return null;
  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <H2>{sea === "all" ? tt("كل الأنواع بالصور ({0})", String(all.length)) : tt("كل أنواع {0} بالصور ({1})", SEA_NAME[sea], String(all.length))}</H2>
      <TextInput style={st.in} value={q} onChangeText={setQ} placeholder={tt("ابحث باسم السمكة بالعربي أو الإنجليزي أو العلمي")} placeholderTextColor={C.mute} />
      <View style={st.grid}>
        {all.slice(0, n).map((x) => (
          <Pressable key={x.id} style={st.tile} onPress={() => setPick(x)} accessibilityRole="button" accessibilityLabel={spName(x)}>
            <Image source={{ uri: photoUrl(x) }} style={st.tileImg} resizeMode="cover" />
            <View style={{ padding: 8, gap: 2 }}>
              <Text style={st.tileName} numberOfLines={2}>{spName(x)}</Text>
              <Text style={st.tileSci} numberOfLines={1}>{x.sci}</Text>
            </View>
          </Pressable>
        ))}
      </View>
      {all.length > n && <Small t={tt("عرض المزيد")} on={() => setN(n + 24)} />}
      <Text style={st.credit}>{tt("الصور من iNaturalist بتراخيص تسمح بالاستعمال، ولكل صورة اسم مصورها.")}</Text>
      <Modal visible={!!pick} transparent animationType="fade" onRequestClose={() => setPick(null)}>
        <Pressable style={st.dim} onPress={() => setPick(null)}>
          {pick && (
            <Pressable style={st.pop} onPress={() => undefined}>
              <Image source={{ uri: photoUrl(pick) }} style={{ width: "100%", height: 240 }} resizeMode="cover" />
              <View style={{ padding: 14, gap: 4 }}>
                <Text style={st.name}>{spName(pick)}</Text>
                <Text style={st.en}>{[spName(pick) !== pick.en && pick.en, pick.sci].filter(Boolean).join(" · ")}</Text>
                <Text style={st.p}>{pick.seas.map((k) => SEA_NAME[k as Sea]).filter(Boolean).join("، ")}</Text>
                <RealCredit s={pick} />
                <View style={st.chips}>
                  <Small t={tt("المزيد عن هذا النوع")} on={() => Linking.openURL(pageUrl(pick))} />
                  <Small t={tt("إغلاق")} on={() => setPick(null)} strong />
                </View>
              </View>
            </Pressable>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

const Small = ({ t, on, strong }: { t: string; on: () => void; strong?: boolean }) => (
  <Pressable onPress={() => { tap(); on(); }} style={[st.chip, strong && st.chipOn]} accessibilityRole="button">
    <Text style={[st.chipT, strong && { color: C.onAccent }]}>{t}</Text>
  </Pressable>
);

const Sec = ({ t, b }: { t: string; b: string }) => (
  <View style={{ gap: 2 }}>
    <Text style={st.secT}>{t}</Text>
    <Text style={st.p}>{b}</Text>
  </View>
);

function FirstAid() {
  const { country } = usePlace();
  const n = country.sea[0];
  return (
    <Card style={{ borderColor: C.bad }}>
      <H2>{tt("إسعاف أولي عند اللسع")}</H2>
      {FIRST_AID.map((s, i) => (
        <Text key={i} style={st.p}>{i + 1}. {s}</Text>
      ))}
      {n && (
        <Pressable onPress={() => Linking.openURL(`tel:${n.number}`)} accessibilityRole="button">
          <Text style={[st.link, { color: C.bad }]}>{tt("اتصل بالطوارئ في")} {country.name}: {n.number}</Text>
        </Pressable>
      )}
      <P mute>{tt("إرشادات عامة للتوعية، وليست بديلا عن الطبيب.")}</P>
    </Card>
  );
}

function LureCard({ l, delay }: { l: Lure; delay: number }) {
  return (
    <Rise delay={delay}>
      <View style={st.card}>
        <Picture photo={l.photo} svg={l.svg} h={130} label={l.name} />
        <View style={st.cardBody}>
          <Text style={st.name}>{l.name}</Text>
          <Text style={st.p}>{l.desc}</Text>
          {l.tip && <Sec t={tt("طريقة التحريك")} b={l.tip} />}
          <Pressable onPress={() => Linking.openURL(youtube(l.video))} accessibilityRole="link">
            <Text style={st.link}>{tt("شاهد طريقة استعماله على يوتيوب")}</Text>
          </Pressable>
          {l.photo && <Credit photo={l.photo} />}
        </View>
      </View>
    </Rise>
  );
}

function Terms() {
  const [q, setQ] = useState("");
  const list = GUIDE.terms.filter((t) => !q.trim() || t.t.includes(q.trim()) || t.d.includes(q.trim()));
  return (
    <>
      <TextInput style={st.in} placeholder={tt("ابحث عن مصطلح")} placeholderTextColor={C.mute} value={q} onChangeText={setQ} />
      <ScrollView scrollEnabled={false} contentContainerStyle={{ gap: 8 }}>
        {list.map((t) => (
          <View key={t.t} style={st.term}>
            <Text style={st.secT}>{t.t}</Text>
            <Text style={st.p}>{t.d}</Text>
          </View>
        ))}
      </ScrollView>
    </>
  );
}

const st = StyleSheet.create({
  seg: { flexDirection: "row", gap: 6, backgroundColor: C.card, borderRadius: 999, padding: 4, borderWidth: 1, borderColor: C.line },
  segB: { flex: 1, minHeight: 40, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  segOn: { backgroundColor: C.accent },
  segT: { color: C.text, fontFamily: F.semi, fontSize: 13 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  seaChips: { flexDirection: "row", gap: 6, paddingVertical: 2 },
  chip: { backgroundColor: C.cardHi, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipT: { color: C.text, fontFamily: F.semi, fontSize: 13 },
  card: { backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.line, overflow: "hidden" },
  cardBody: { padding: 14, gap: 4 },
  pic: { width: "100%", backgroundColor: C.cardHi },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: "48%", backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, overflow: "hidden" },
  tileImg: { width: "100%", height: 110, backgroundColor: C.cardHi },
  tileName: { color: C.text, fontFamily: F.bold, fontSize: 14, textAlign: "left" },
  tileSci: { color: C.mute, fontFamily: F.reg, fontSize: 11, fontStyle: "italic", textAlign: "left" },
  dim: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", padding: 18 },
  pop: { backgroundColor: C.card, borderRadius: 20, overflow: "hidden", borderWidth: 1, borderColor: C.line },
  picBg: { alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { color: C.text, fontFamily: F.display, fontSize: 21, lineHeight: 32, textAlign: "left", flexShrink: 1 },
  orig: { color: C.mute, fontFamily: F.semi, fontSize: 13, textAlign: "left" },
  en: { color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: "left" },
  danger: { color: "#fff", backgroundColor: C.bad, fontFamily: F.bold, fontSize: 11, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },
  more: { color: C.accent, fontFamily: F.semi, fontSize: 12, textAlign: "left", marginTop: 4 },
  secT: { color: C.accent, fontFamily: F.bold, fontSize: 14, textAlign: "left" },
  p: { color: C.text, fontFamily: F.reg, fontSize: 14, lineHeight: 23, textAlign: "left" },
  warn: { borderWidth: 1, borderColor: C.mid, borderRadius: 14, padding: 10, gap: 2 },
  credit: { color: C.mute, fontFamily: F.reg, fontSize: 11, textAlign: "left" },
  link: { color: C.accent, fontFamily: F.semi, fontSize: 14, textAlign: "left", marginTop: 4 },
  in: { backgroundColor: C.card, color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontFamily: F.reg, fontSize: 14, textAlign: IS_RTL ? "right" : "left" },
  mineBox: { borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 10, gap: 8 },
  term: { backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.line, padding: 12, gap: 2 },
});
