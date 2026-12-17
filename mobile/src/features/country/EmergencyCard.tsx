import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { tap } from "../../components/ui";
import type { Country } from "../../core/countries";
import { C, F } from "../../theme";
import { tt } from "../../i18n";
import { NUMBERS_REVIEWED, ReadyCheck } from "./ReadyCheck";

const call = (n: string) => {
  tap();
  Linking.openURL(`tel:${n}`).catch(() => {});
};

/** Who to call at sea in the chosen country, one tap each. */
export function EmergencyCard({ country, compact = false }: { country: Country; compact?: boolean }) {
  return (
    <View style={[st.box, compact && { padding: 10 }]}>
      {!compact && <Text style={st.h}>{tt("الطوارئ البحرية في")} {country.name}</Text>}
      <View style={st.row}>
        {country.sea.map((e) => (
          <Pressable key={e.number + e.label} style={st.btn} onPress={() => call(e.number)} accessibilityRole="button" accessibilityLabel={tt("اتصل {0} {1}", e.label, e.number)}>
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
            </Svg>
            <View>
              <Text style={st.num}>{e.number}</Text>
              <Text style={st.lab}>{e.label}</Text>
            </View>
          </Pressable>
        ))}
      </View>
      {country.sea.some((e) => e.note) && (
        <Text style={st.note}>{country.sea.filter((e) => e.note).map((e) => `${e.number}: ${e.note}`).join(" · ")}</Text>
      )}
      <Text style={st.note}>{tt("في البحر: نداء الاستغاثة على القناة 16 في جهاز اللاسلكي (VHF).")}</Text>
      {country.unverified && <Text style={st.note}>{tt("تأكد من رقم الطوارئ البحرية المحلي قبل الخروج، فالأرقام تختلف بين المناطق.")}</Text>}
      {!compact && !country.unverified && <Text style={st.note}>{tt("آخر مراجعة للأرقام: {0}", tt(NUMBERS_REVIEWED))}</Text>}
      {!compact && <ReadyCheck country={country} />}
      {!compact && (
        <Text style={st.note}>
          {tt("الالتزام بأنظمة الصيد في")} {country.name} {tt("ومواسم المنع والأحجام والتراخيص مسؤولية المستخدم، والجهة المختصة بها:")} {country.fisheries}.
        </Text>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  box: { backgroundColor: "rgba(229,103,90,0.08)", borderWidth: 1, borderColor: "rgba(229,103,90,0.4)", borderRadius: 18, padding: 14, gap: 10 },
  h: { color: C.text, fontFamily: F.display, fontSize: 18, lineHeight: 28, textAlign: "left" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  btn: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.bad, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12, minHeight: 48 },
  num: { color: "#fff", fontFamily: F.bold, fontSize: 16, textAlign: "left" },
  lab: { color: "#fff", fontFamily: F.reg, fontSize: 11, textAlign: "left" },
  note: { color: C.mute, fontFamily: F.reg, fontSize: 12, lineHeight: 19, textAlign: "left" },
});
