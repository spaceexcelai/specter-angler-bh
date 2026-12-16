import { useEffect, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Linking from "expo-linking";
import type { Session } from "@supabase/supabase-js";
import { Button, Card, H2, P, Screen } from "../../components/ui";
import { AUTH } from "../../lib/config";
import { PRIVACY_URL, TERMS_URL } from "../../core/legal";
import { supabase } from "../../lib/supabase";
import { syncSpots } from "../../lib/sync";
import { C, F } from "../../theme";
import { usePlace } from "../place";
import { IS_RTL, tt } from "../../i18n";

// Optional account. The app is fully usable without it.
export function AccountScreen() {
  const { reloadSpots } = usePlace();
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // The sign-in link in the email opens the app here with the session in the address.
  const url = Linking.useURL();
  useEffect(() => {
    if (!url) return;
    const frag = url.split("#")[1] ?? url.split("?")[1] ?? "";
    const q = new URLSearchParams(frag);
    const access_token = q.get("access_token"), refresh_token = q.get("refresh_token");
    if (access_token && refresh_token) supabase.auth.setSession({ access_token, refresh_token }).then(() => setMsg(""));
  }, [url]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const sync = async () => {
    setBusy(true);
    try {
      const r = await syncSpots();
      await reloadSpots();
      setMsg(r.up || r.down ? tt("تمت المزامنة: رفعنا {0} وأضفنا {1} نقاط.", r.up, r.down) : tt("نقاطك متزامنة."));
    } catch {
      setMsg(tt("تعذرت المزامنة. تأكد من الإنترنت."));
    }
    setBusy(false);
  };

  useEffect(() => {
    if (session) sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id]);

  const sendCode = async () => {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return setMsg(tt("اكتب بريدا صحيحا."));
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: e,
      options: { shouldCreateUser: true, emailRedirectTo: Linking.createURL("/account") },
    });
    setBusy(false);
    if (error) return setMsg(tt("تعذر إرسال الرمز. حاول بعد قليل."));
    setStep("code");
    setMsg(tt("أرسلنا رسالة إلى بريدك: افتحها من هذا الجوال واضغط الرابط، أو اكتب الرمز إن وجدته فيها."));
  };

  const verify = async () => {
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) return setMsg(tt("الرمز غير صحيح أو انتهت صلاحيته."));
    setMsg("");
  };

  const apple = async () => {
    try {
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      if (!cred.identityToken) return;
      const { error } = await supabase.auth.signInWithIdToken({ provider: "apple", token: cred.identityToken });
      if (error) setMsg(tt("تعذر الدخول بحساب أبل."));
    } catch {
      /* cancelled */
    }
  };

  const deleteAccount = () => {
    const go = async () => {
      await supabase.rpc("delete_my_account");
      await supabase.auth.signOut();
      setMsg(tt("حذفنا حسابك ونسختك السحابية. نقاطك على هذا الجوال باقية."));
    };
    if (Platform.OS === "web") return void go();
    Alert.alert(tt("حذف الحساب"), tt("يحذف حسابك ونسختك السحابية نهائيا. نقاطك على هذا الجوال تبقى. هل أنت متأكد؟"), [
      { text: tt("إلغاء"), style: "cancel" },
      { text: tt("حذف"), style: "destructive", onPress: go },
    ]);
  };

  if (session) {
    return (
      <Screen underHeader>
        <Card>
          <H2>{tt("أنت مسجل")}</H2>
          <P>{session.user.email ?? tt("حساب أبل")}</P>
          <P mute>{tt("نقاطك تنسخ إلى حسابك تلقائيا، وتعود إليك إن غيرت جوالك.")}</P>
          <Button title={busy ? tt("أزامن...") : tt("زامن الآن")} onPress={sync} />
          {!!msg && <P mute>{msg}</P>}
        </Card>
        <Button title={tt("تسجيل الخروج")} kind="ghost" onPress={() => supabase.auth.signOut()} />
        <Pressable onPress={deleteAccount} accessibilityRole="button">
          <Text style={st.del}>{tt("حذف حسابي نهائيا")}</Text>
        </Pressable>
      </Screen>
    );
  }

  return (
    <Screen underHeader>
      <Card>
        <H2>{tt("التطبيق يعمل كاملا دون حساب")}</H2>
        <P>{tt("نقاطك وسجلك محفوظة على جهازك. الحساب اختياري، وفائدته:")}</P>
        <P>{tt("• نسخة احتياطية تلقائية، فلا تضيع نقاطك إن ضاع جوالك.")}</P>
        <P>{tt("• مزامنة بين جوالك وجهازك اللوحي.")}</P>
        <P>{tt("• نقل اشتراكك بين آيفون وأندرويد.")}</P>
        <P mute>{tt("نقاطك تبقى خاصة بك، ولا يراها أحد.")}</P>
      </Card>

      <Text style={st.legal}>
        {tt("بتسجيل الدخول توافق على")}{" "}
        <Text style={st.link} onPress={() => Linking.openURL(TERMS_URL)}>{tt("شروط الاستخدام")}</Text>
        {" · "}
        <Text style={st.link} onPress={() => Linking.openURL(PRIVACY_URL)}>{tt("سياسة الخصوصية")}</Text>
      </Text>

      {AUTH.apple && Platform.OS === "ios" && (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
          cornerRadius={25}
          style={{ height: 50 }}
          onPress={apple}
        />
      )}

      {AUTH.email && (
        <Card>
          <H2>{tt("الدخول عبر بريدك")}</H2>
          {step === "email" ? (
            <>
              <TextInput
                style={st.in}
                placeholder={tt("بريدك الإلكتروني")}
                placeholderTextColor={C.mute}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                value={email}
                onChangeText={setEmail}
              />
              <Button title={busy ? tt("أرسل...") : tt("أرسل رابط الدخول")} onPress={sendCode} />
            </>
          ) : (
            <>
              <TextInput
                style={[st.in, { letterSpacing: 6, textAlign: "center" }]}
                placeholder={tt("الرمز")}
                placeholderTextColor={C.mute}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChangeText={setCode}
              />
              <Button title={busy ? tt("أتحقق...") : tt("دخول")} onPress={verify} />
              <Pressable onPress={() => setStep("email")} accessibilityRole="button">
                <Text style={st.link}>{tt("غير البريد")}</Text>
              </Pressable>
            </>
          )}
          {!!msg && <P mute>{msg}</P>}
        </Card>
      )}
      <View />
    </Screen>
  );
}

const st = StyleSheet.create({
  legal: { color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: "center" },
  in: { backgroundColor: C.bg, color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontFamily: F.reg, fontSize: 15, textAlign: IS_RTL ? "right" : "left" },
  link: { color: C.accent, fontFamily: F.semi, fontSize: 14, textAlign: "left" },
  del: { color: C.bad, fontFamily: F.semi, fontSize: 14, textAlign: "center", marginTop: 8 },
});
