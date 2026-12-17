import { useEffect, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import * as Location from "expo-location";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fmtDM } from "../../core/nav";
import type { Country } from "../../core/countries";
import { listAreas, OFFLINE_SUPPORTED } from "../../lib/offline";
import { C, F } from "../../theme";
import { tt } from "../../i18n";

type State = "ok" | "warn" | "wait" | "self";
type Fix = { lat: number; lng: number; acc: number | null };

/** Emergency numbers last checked against official sources (Gulf) and national numbers (elsewhere). */
export const NUMBERS_REVIEWED = "ديسمبر 2026";

const tint: Record<State, string> = { ok: "#3aa57a", warn: "#d59b2f", wait: "#8a96a3", self: "#8a96a3" };

/** "Before you go": position to share, offline maps, numbers, and the things only the angler can check. */
export function ReadyCheck({ country }: { country: Country }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable style={st.open} onPress={() => setOpen(true)} accessibilityRole="button">
        <Text style={st.openT}>{tt("تحقق قبل الخروج")}</Text>
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        {open && <Sheet country={country} onClose={() => setOpen(false)} />}
      </Modal>
    </>
  );
}

function Sheet({ country, onClose }: { country: Country; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [fix, setFix] = useState<Fix | null>(null);
  const [gps, setGps] = useState<State>("wait");
  const [areas, setAreas] = useState<number | null>(null);
  const [done, setDone] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (!perm.granted) return live && setGps("warn");
        const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        if (!live) return;
        setFix({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy ?? null });
        setGps("ok");
      } catch {
        live && setGps("warn");
      }
    })();
    if (OFFLINE_SUPPORTED) listAreas().then((l) => live && setAreas(l.filter((a) => a.done).length)).catch(() => live && setAreas(0));
    return () => {
      live = false;
    };
  }, []);

  const share = async () => {
    if (!fix) return;
    const text = tt("موقعي الآن:\n{0}\nhttps://maps.google.com/?q={1},{2}", fmtDM(fix), fix.lat.toFixed(5), fix.lng.toFixed(5));
    if (Platform.OS === "web") {
      try { await (navigator as Navigator).clipboard?.writeText(text); } catch { /* no clipboard */ }
      return;
    }
    try { await Share.share({ message: text }); } catch { /* closed */ }
  };

  const self = (k: string, label: string) => (
    <Pressable key={k} style={st.row} onPress={() => setDone((d) => ({ ...d, [k]: !d[k] }))} accessibilityRole="checkbox" accessibilityState={{ checked: !!done[k] }}>
      <View style={[st.box, done[k] && st.boxOn]}>{done[k] && <Text style={st.tick}>✓</Text>}</View>
      <Text style={st.rT}>{label}</Text>
    </Pressable>
  );
  const auto = (state: State, title: string, sub: string, action?: { label: string; go: () => void }) => (
    <View style={st.row}>
      <View style={[st.dot, { backgroundColor: tint[state] }]} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.rT}>{title}</Text>
        <Text style={st.rS}>{sub}</Text>
      </View>
      {action && (
        <Pressable onPress={action.go} accessibilityRole="button"><Text style={st.link}>{action.label}</Text></Pressable>
      )}
    </View>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24, gap: 12 }}>
      <View style={st.top}>
        <Text style={st.h}>{tt("تحقق قبل الخروج")}</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={tt("إغلاق")}><Text style={st.x}>✕</Text></Pressable>
      </View>

      <View style={st.pos}>
        <Text style={st.posK}>{tt("موقعي الآن")}</Text>
        <Text style={st.posV} selectable>{fix ? fmtDM(fix) : gps === "warn" ? tt("لا يصل التطبيق إلى موقعك") : tt("أحدد موقعك...")}</Text>
        {fix && <Text style={st.rS} selectable>{fix.lat.toFixed(5)}, {fix.lng.toFixed(5)}{fix.acc != null ? ` · ±${Math.round(fix.acc)} ${tt("م")}` : ""}</Text>}
        {fix && (
          <Pressable style={st.btn} onPress={share} accessibilityRole="button">
            <Text style={st.btnT}>{Platform.OS === "web" ? tt("انسخ الإحداثيات") : tt("انسخ أو أرسل الإحداثيات")}</Text>
          </Pressable>
        )}
      </View>

      <View style={st.card}>
        {auto(gps, tt("تحديد الموقع"), gps === "ok" ? tt("يعمل") : gps === "warn" ? tt("اسمح للتطبيق بالموقع من إعدادات الجوال") : tt("جار الفحص"))}
        {OFFLINE_SUPPORTED &&
          auto(
            areas == null ? "wait" : areas > 0 ? "ok" : "warn",
            tt("خرائط دون إنترنت"),
            areas == null ? tt("جار الفحص") : areas > 0 ? tt("{0} منطقة محفوظة. تأكد أن منطقة رحلتك منها.", String(areas)) : tt("لم تحفظ منطقة بعد. الشبكة تضعف في البحر."),
            { label: tt("احفظ"), go: () => { onClose(); router.navigate("/offline"); } },
          )}
        {auto(
          country.unverified ? "warn" : "ok",
          tt("أرقام الطوارئ في {0}", country.name),
          country.unverified ? tt("رقم وطني عام. تأكد من الرقم البحري المحلي.") : tt("مراجعة من المصادر الرسمية، آخر مراجعة {0}", tt(NUMBERS_REVIEWED)),
        )}
        {auto("self", tt("خطة الرحلة"), tt("أخبر شخصا على البر أين تذهب ومتى تعود"), { label: tt("اكتبها"), go: () => { onClose(); router.navigate("/trip"); } })}
      </View>

      <View style={st.card}>
        <Text style={st.rS}>{tt("أشياء تتحقق منها بنفسك:")}</Text>
        {self("charge", tt("الجوال مشحون ومعي شاحن متنقل"))}
        {self("vest", tt("سترة نجاة لكل شخص"))}
        {self("vhf", tt("لاسلكي VHF على القناة 16، أو جهاز استغاثة"))}
        {self("water", tt("ماء وواق شمس"))}
        {self("weather", tt("راجعت الريح والموج لوقت عودتي"))}
      </View>
      <Text style={st.note}>{tt("التطبيق لا يغني عن أجهزة الاستغاثة ولا عن خدمات الإنقاذ الرسمية.")}</Text>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  open: { borderWidth: 1, borderColor: C.bad, borderRadius: 14, paddingVertical: 10, alignItems: "center" },
  openT: { color: C.bad, fontFamily: F.bold, fontSize: 14 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  h: { color: C.text, fontFamily: F.display, fontSize: 24, lineHeight: 36, textAlign: "left" },
  x: { color: C.mute, fontFamily: F.bold, fontSize: 20, padding: 6 },
  pos: { backgroundColor: C.card, borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 14, gap: 6, alignItems: "center" },
  posK: { color: C.mute, fontFamily: F.reg, fontSize: 13 },
  posV: { color: C.text, fontFamily: F.bold, fontSize: 20, textAlign: "center" },
  btn: { marginTop: 6, backgroundColor: C.accent, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 18 },
  btnT: { color: C.onAccent, fontFamily: F.bold, fontSize: 14 },
  card: { backgroundColor: C.card, borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 12, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  rT: { flex: 1, color: C.text, fontFamily: F.semi, fontSize: 14, textAlign: "left" },
  rS: { color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: "left" },
  link: { color: C.accent, fontFamily: F.semi, fontSize: 13 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: C.line, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: C.accent, borderColor: C.accent },
  tick: { color: C.onAccent, fontFamily: F.bold, fontSize: 14 },
  note: { color: C.mute, fontFamily: F.reg, fontSize: 12, lineHeight: 19, textAlign: "center" },
});
