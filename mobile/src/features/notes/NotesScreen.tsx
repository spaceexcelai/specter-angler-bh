// Community notes for one public place (marina, marine fuel, slipway, harbour).
// Reading is open; writing needs the optional account. Report and block are here for every note,
// as the app stores require for content written by other people.
import { useCallback, useEffect, useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { Button, Card, ErrorBox, H2, Loading, P, Screen } from "../../components/ui";
import { getSync, setSync } from "../../lib/kv";
import { TERMS_URL } from "../../core/legal";
import {
  addNote, checkNote, deleteNote, fetchNotes, myId, NOTE_MAX, NOTE_TAG_NAME, NOTE_TAGS, reportNote,
  REPORT_REASON_NAME, REPORT_REASONS, type NoteTag, type PlaceNote,
} from "../../core/notes";
import { C, F, R } from "../../theme";
import { IS_RTL, LANG, LOCALE, tt } from "../../i18n";

const BLOCK_KEY = "notes.blocked";
// The author agrees to the terms once, before the first note (App Store rule for user content).
const TERMS_KEY = "notes.terms.v1";
const blockedSet = (): Set<string> => {
  try {
    return new Set(JSON.parse(getSync(BLOCK_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
};

const Stars = ({ n, onPick }: { n: number | null; onPick?: (v: number | null) => void }) => (
  <View style={st.stars} accessibilityLabel={n ? tt("التقييم {0} من 5", n) : tt("دون تقييم")}>
    {[1, 2, 3, 4, 5].map((i) => (
      <Pressable key={i} disabled={!onPick} onPress={() => onPick?.(n === i ? null : i)} hitSlop={6} accessibilityRole={onPick ? "button" : undefined}>
        <Text style={[st.star, { color: n && i <= n ? "#f5b301" : C.line }]}>★</Text>
      </Pressable>
    ))}
  </View>
);

export function NotesScreen() {
  const p = useLocalSearchParams<{ key: string; name?: string; lat: string; lng: string }>();
  const nav = useNavigation();
  const lat = Number(p.lat);
  const lng = Number(p.lng);
  const okParams = typeof p.key === "string" && /^osm:[mfshwor]:/.test(p.key) && Number.isFinite(lat) && Number.isFinite(lng);

  const [notes, setNotes] = useState<PlaceNote[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [tags, setTags] = useState<NoteTag[]>([]);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  useEffect(() => {
    if (p.name) nav.setOptions({ title: p.name });
  }, [nav, p.name]);

  const load = useCallback(async () => {
    if (!okParams) return;
    setErr(null);
    // Who is signed in does not depend on the notes loading: a failed read must not ask a
    // signed-in angler to sign in again.
    myId().then(setMe).catch(() => {});
    try {
      setNotes(await fetchNotes(p.key, blockedSet()));
    } catch (e) {
      void import("../../lib/telemetry").then((m) => m.reportError(e, "notes.load"));
      setErr(tt("تعذر تحميل الملاحظات. تأكد من اتصالك بالإنترنت."));
    }
  }, [okParams, p.key]);
  useEffect(() => {
    load();
  }, [load]);

  if (!okParams) {
    return (
      <Screen underHeader>
        <P>{tt("تعذر فتح الملاحظات لهذا المكان.")}</P>
      </Screen>
    );
  }

  const send = async () => {
    const bad = checkNote(body, rating, tags);
    if (bad) return setFormErr(tt(bad));
    if (!getSync(TERMS_KEY)) {
      return Alert.alert(
        tt("شروط نشر الملاحظات"),
        tt("ملاحظتك تظهر لكل الصيادين. بالنشر توافق على شروط الاستخدام: لا إساءة ولا تحريض ولا إعلانات، ولا بيانات شخصية أو أرقام هواتف، ولا ما يخالف أنظمة الصيد. نحذف المخالف ونحظر صاحبه."),
        [
          { text: tt("قراءة الشروط"), onPress: () => Linking.openURL(TERMS_URL) },
          { text: tt("إلغاء"), style: "cancel" },
          { text: tt("أوافق وأنشر"), onPress: () => { setSync(TERMS_KEY, "1"); void send(); } },
        ],
      );
    }
    setBusy(true);
    try {
      await addNote({ key: p.key, lat, lng, body, rating, tags, lang: LANG });
      setBody("");
      setRating(null);
      setTags([]);
      setFormErr(null);
      await load();
    } catch (e) {
      setFormErr(tt((e as Error).message) || tt("تعذر الإرسال، حاول مرة أخرى."));
    } finally {
      setBusy(false);
    }
  };

  const report = (n: PlaceNote) =>
    Alert.alert(tt("الإبلاغ عن ملاحظة"), tt("ما المشكلة في هذه الملاحظة؟"), [
      ...REPORT_REASONS.map((r) => ({
        text: tt(REPORT_REASON_NAME[r]),
        onPress: async () => {
          try {
            await reportNote(n.id, r);
            Alert.alert(tt("شكرا لك"), tt("وصلنا البلاغ وسنراجعه. تخفى الملاحظة تلقائيا إذا أبلغ عنها عدة صيادين."));
          } catch {
            Alert.alert(tt("تعذر الإبلاغ"), tt("سجل الدخول ثم حاول مرة أخرى."));
          }
        },
      })),
      { text: tt("إلغاء"), style: "cancel" as const },
    ]);

  const block = (n: PlaceNote) =>
    Alert.alert(tt("حظر هذا الكاتب؟"), tt("لن ترى ملاحظاته بعد الآن على هذا الجهاز."), [
      { text: tt("إلغاء"), style: "cancel" },
      {
        text: tt("حظر"),
        style: "destructive",
        onPress: () => {
          const b = blockedSet();
          b.add(n.author);
          setSync(BLOCK_KEY, JSON.stringify([...b]));
          setNotes((l) => l?.filter((x) => x.author !== n.author) ?? l);
        },
      },
    ]);

  const remove = (n: PlaceNote) =>
    Alert.alert(tt("حذف ملاحظتك؟"), undefined, [
      { text: tt("إلغاء"), style: "cancel" },
      {
        text: tt("حذف"),
        style: "destructive",
        onPress: async () => {
          try {
            await deleteNote(n.id);
            setNotes((l) => l?.filter((x) => x.id !== n.id) ?? l);
          } catch {
            Alert.alert(tt("تعذر الحذف، حاول مرة أخرى."));
          }
        },
      },
    ]);

  const rated = (notes ?? []).filter((n) => n.rating);
  const avg = rated.length ? rated.reduce((a, n) => a + (n.rating ?? 0), 0) / rated.length : null;

  return (
    <Screen underHeader>
      <Card>
        <H2>{tt("ملاحظات الصيادين")}</H2>
        {notes && (
          <P mute>
            {notes.length ? tt("{0} ملاحظة", notes.length) : tt("لا توجد ملاحظات بعد. كن أول من يكتب.")}
            {avg ? ` · ★ ${avg.toFixed(1)}` : ""}
          </P>
        )}
      </Card>

      <Card>
        {me ? (
          <>
            <Text style={st.label}>{tt("تقييمك (اختياري)")}</Text>
            <Stars n={rating} onPick={setRating} />
            <View style={st.chips}>
              {NOTE_TAGS.map((t) => {
                const on = tags.includes(t);
                return (
                  <Pressable
                    key={t}
                    onPress={() => setTags((l) => (on ? l.filter((x) => x !== t) : l.length < 5 ? [...l, t] : l))}
                    style={[st.chip, on && st.chipOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[st.chipT, on && st.chipTOn]}>{tt(NOTE_TAG_NAME[t])}</Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              style={st.in}
              multiline
              maxLength={NOTE_MAX}
              placeholder={tt("مثلا: الوقود متوفر صباحا فقط، والمنزل زلق عند الجزر.")}
              placeholderTextColor={C.mute}
              value={body}
              onChangeText={(v) => {
                setBody(v);
                if (formErr) setFormErr(null);
              }}
            />
            <Text style={st.count}>{body.trim().length}/{NOTE_MAX}</Text>
            {!!formErr && <Text style={st.err}>{formErr}</Text>}
            <Button title={busy ? tt("أرسل...") : tt("انشر الملاحظة")} onPress={busy ? () => undefined : send} />
            <P mute>{tt("الملاحظات علنية. اكتب عن المكان لا عن الأشخاص، ولا تنشر أرقاما أو معلومات خاصة.")}</P>
          </>
        ) : (
          <>
            <P>{tt("سجل الدخول لتكتب ملاحظة أو تبلغ عن ملاحظة.")}</P>
            <Button title={tt("حسابي")} kind="ghost" onPress={() => router.push("/account")} />
          </>
        )}
      </Card>

      {err ? (
        <ErrorBox message={err} onRetry={load} />
      ) : !notes ? (
        <Loading />
      ) : (
        notes.map((n) => (
          <Card key={n.id}>
            <View style={st.head}>
              {n.rating ? <Stars n={n.rating} /> : <View />}
              <Text style={st.date}>
                {n.author === me ? `${tt("أنت")} · ` : ""}
                {new Date(n.createdAt).toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" })}
              </Text>
            </View>
            {!!n.tags.length && (
              <View style={st.chips}>
                {n.tags.map((t) => (
                  <View key={t} style={[st.chip, st.chipStatic]}>
                    <Text style={st.chipT}>{tt(NOTE_TAG_NAME[t])}</Text>
                  </View>
                ))}
              </View>
            )}
            <Text style={st.body}>{n.body}</Text>
            <View style={st.actions}>
              {n.author === me ? (
                <Pressable onPress={() => remove(n)} accessibilityRole="button">
                  <Text style={st.danger}>{tt("حذف")}</Text>
                </Pressable>
              ) : (
                <>
                  <Pressable onPress={() => report(n)} accessibilityRole="button">
                    <Text style={st.link}>{tt("إبلاغ")}</Text>
                  </Pressable>
                  <Pressable onPress={() => block(n)} accessibilityRole="button">
                    <Text style={st.link}>{tt("حظر الكاتب")}</Text>
                  </Pressable>
                </>
              )}
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  label: { color: C.mute, fontFamily: F.med, fontSize: 13, textAlign: IS_RTL ? "right" : "left" },
  stars: { flexDirection: "row", gap: 4 },
  star: { fontSize: 24 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderWidth: 1, borderColor: C.line, borderRadius: R.chip, paddingHorizontal: 10, paddingVertical: 5 },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipStatic: { paddingVertical: 3 },
  chipT: { color: C.text, fontFamily: F.med, fontSize: 12 },
  chipTOn: { color: "#fff" },
  in: {
    backgroundColor: C.bg, color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12,
    minHeight: 96, fontFamily: F.reg, fontSize: 15, textAlign: IS_RTL ? "right" : "left", textAlignVertical: "top",
  },
  count: { color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: IS_RTL ? "left" : "right" },
  err: { color: C.bad, fontFamily: F.med, fontSize: 13, textAlign: IS_RTL ? "right" : "left" },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  date: { color: C.mute, fontFamily: F.reg, fontSize: 12 },
  body: { color: C.text, fontFamily: F.reg, fontSize: 15, lineHeight: 24, textAlign: IS_RTL ? "right" : "left" },
  actions: { flexDirection: "row", gap: 18 },
  link: { color: C.accent, fontFamily: F.semi, fontSize: 13 },
  danger: { color: C.bad, fontFamily: F.semi, fontSize: 13 },
});
