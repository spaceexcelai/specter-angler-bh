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
  // Password sign-in is the default; the emailed code stays as "forgot password".
  const [mode, setMode] = useState<"choose" | "login" | "signup" | "link">("choose");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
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

  const okEmail = () => {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) {
      setMsg(tt("اكتب بريدا صحيحا."));
      return null;
    }
    return e;
  };

  const login = async () => {
    const e = okEmail();
    if (!e) return;
    if (!pass) return setMsg(tt("اكتب كلمة السر."));
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: e, password: pass });
    setBusy(false);
    if (!error) return setMsg("");
    if (/confirm/i.test(error.message)) return setMsg(tt("أكد بريدك أولا من الرسالة التي أرسلناها عند إنشاء الحساب."));
    setMsg(tt("البريد أو كلمة السر غير صحيحة. إن سجلت سابقا بالرابط فقط، اختر \"نسيت كلمة السر\" ثم عين كلمة سر من صفحة حسابك."));
  };

  const signup = async () => {
    const e = okEmail();
    if (!e) return;
    if (pass.length < 8) return setMsg(tt("كلمة السر 8 أحرف على الأقل."));
    if (pass !== pass2) return setMsg(tt("كلمتا السر غير متطابقتين."));
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({ email: e, password: pass, options: { emailRedirectTo: Linking.createURL("/account") } });
    setBusy(false);
    if (error) return setMsg(/registered|exists/i.test(error.message) ? tt("لهذا البريد حساب. ادخل بكلمة السر، أو اختر \"نسيت كلمة السر\".") : tt("تعذر إنشاء الحساب. حاول بعد قليل."));
    if (data.session) return setMsg("");
    setMsg(tt("أرسلنا رسالة تأكيد إلى بريدك. اضغط الرابط فيها مرة واحدة، ثم ادخل ببريدك وكلمة السر."));
    setMode("login");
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
        <PasswordCard />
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

      {AUTH.email && mode === "choose" && (
        <Card>
          <H2>{tt("حسابك")}</H2>
          <Button title={tt("إنشاء حساب جديد")} onPress={() => { setMode("signup"); setMsg(""); }} />
          <Button title={tt("لدي حساب: تسجيل الدخول")} kind="ghost" onPress={() => { setMode("login"); setMsg(""); }} />
        </Card>
      )}

      {AUTH.email && mode !== "choose" && (
        <Card>
          <H2>{mode === "signup" ? tt("إنشاء حساب جديد") : mode === "login" ? tt("تسجيل الدخول") : tt("الدخول برابط على بريدك")}</H2>
          <TextInput
            style={st.in}
            placeholder={tt("بريدك الإلكتروني")}
            placeholderTextColor={C.mute}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            textContentType="username"
            value={email}
            onChangeText={setEmail}
          />
          {mode !== "link" && (
            <TextInput
              style={st.in}
              placeholder={tt("كلمة السر")}
              placeholderTextColor={C.mute}
              secureTextEntry
              autoCapitalize="none"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              textContentType={mode === "signup" ? "newPassword" : "password"}
              value={pass}
              onChangeText={setPass}
            />
          )}
          {mode === "signup" && (
            <TextInput
              style={st.in}
              placeholder={tt("أعد كتابة كلمة السر")}
              placeholderTextColor={C.mute}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              value={pass2}
              onChangeText={setPass2}
            />
          )}
          {mode === "login" && <Button title={busy ? tt("أتحقق...") : tt("تسجيل الدخول")} onPress={login} />}
          {mode === "signup" && <Button title={busy ? tt("أنشئ...") : tt("أنشئ حسابي")} onPress={signup} />}
          {mode === "login" && (
            <Pressable onPress={() => { setMode("link"); setStep("email"); setMsg(""); }} accessibilityRole="button">
              <Text style={st.link}>{tt("نسيت كلمة السر؟ ادخل برابط على بريدك")}</Text>
            </Pressable>
          )}
          {mode === "link" &&
            (step === "email" ? (
              <>
                <P mute>{tt("نرسل لك رابط دخول. بعد الدخول عين كلمة سر جديدة من صفحة حسابك.")}</P>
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
              </>
            ))}
          {mode === "link" && (
            <Pressable onPress={() => { setMode("login"); setMsg(""); }} accessibilityRole="button">
              <Text style={st.link}>{tt("رجوع إلى الدخول بكلمة السر")}</Text>
            </Pressable>
          )}
          {mode === "signup" && (
            <Pressable onPress={() => { setMode("login"); setMsg(""); }} accessibilityRole="button">
              <Text style={st.link}>{tt("لدي حساب: تسجيل الدخول")}</Text>
            </Pressable>
          )}
          {mode === "login" && (
            <Pressable onPress={() => { setMode("signup"); setMsg(""); }} accessibilityRole="button">
              <Text style={st.link}>{tt("ليس لدي حساب: إنشاء حساب جديد")}</Text>
            </Pressable>
          )}
          {!!msg && <P mute>{msg}</P>}
        </Card>
      )}
      <View />
    </Screen>
  );
}

/** Set a password (for accounts made with the emailed link) or change it. */
function PasswordCard() {
  const [open, setOpen] = useState(false);
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const save = async () => {
    if (p1.length < 8) return setMsg(tt("كلمة السر 8 أحرف على الأقل."));
    if (p1 !== p2) return setMsg(tt("كلمتا السر غير متطابقتين."));
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: p1 });
    setBusy(false);
    if (error) return setMsg(tt("تعذر حفظ كلمة السر. حاول بعد قليل."));
    setP1("");
    setP2("");
    setOpen(false);
    setMsg(tt("حفظنا كلمة السر. ادخل بها في المرة القادمة."));
  };
  return (
    <Card>
      <H2>{tt("كلمة السر")}</H2>
      {!open ? (
        <>
          <P mute>{tt("عين كلمة سر لتدخل ببريدك وكلمة السر دون انتظار رابط.")}</P>
          <Button title={tt("تعيين أو تغيير كلمة السر")} kind="ghost" onPress={() => { setOpen(true); setMsg(""); }} />
        </>
      ) : (
        <>
          <TextInput style={st.in} placeholder={tt("كلمة السر الجديدة")} placeholderTextColor={C.mute} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" value={p1} onChangeText={setP1} />
          <TextInput style={st.in} placeholder={tt("أعد كتابة كلمة السر")} placeholderTextColor={C.mute} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" value={p2} onChangeText={setP2} />
          <Button title={busy ? tt("أحفظ...") : tt("احفظ كلمة السر")} onPress={save} />
        </>
      )}
      {!!msg && <P mute>{msg}</P>}
    </Card>
  );
}

const st = StyleSheet.create({
  tabs: { flexDirection: "row", gap: 8 },
  tab: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: C.line },
  tabOn: { backgroundColor: C.accent, borderColor: C.accent },
  tabT: { color: C.text, fontFamily: F.semi, fontSize: 14 },
  legal: { color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: "center" },
  in: { backgroundColor: C.bg, color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontFamily: F.reg, fontSize: 15, textAlign: IS_RTL ? "right" : "left" },
  link: { color: C.accent, fontFamily: F.semi, fontSize: 14, textAlign: "left" },
  del: { color: C.bad, fontFamily: F.semi, fontSize: 14, textAlign: "center", marginTop: 8 },
});
