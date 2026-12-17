import { Linking, Text } from "react-native";
import { track } from "../../lib/telemetry";
import { Card, H2, P, Screen } from "../../components/ui";
import { FES_ATTRIBUTION } from "../../core/tide";
import { PRIVACY_URL, SUPPORT_EMAIL, TERMS_URL } from "../../core/legal";
import { collectMyData } from "../../core/exportData";
import { shareTextFile } from "../../lib/shareFile";
import { APP_VERSION_LINE } from "../../core/version";
import { C, F } from "../../theme";
import { tt } from "../../i18n";

const Link = ({ label, url }: { label: string; url: string }) => (
  <Text style={{ color: C.accent, fontFamily: F.semi, textAlign: "left" }} onPress={() => Linking.openURL(url)} accessibilityRole="link">
    {label}
  </Text>
);

export function AboutScreen() {
  return (
    <Screen underHeader>
      <Card>
        <H2>{tt("كيف يعمل التطبيق؟")}</H2>
        <P>
          {tt("يجمع مؤشر الصيد لكل ساعة سبعة عوامل: حركة المد والجزر، والإضاءة (الفجر والغروب)، والريح، والموج، واتجاه الضغط الجوي، وطور القمر، وحرارة الماء. ويضيف دفعة صغيرة في الفترات الشمسية القمرية.")}
        </P>
        <P>
          {tt("أوقات المد تحسب داخل الجوال دون إنترنت: من محطة ميناء سلمان قرب البحرين، ومن نموذج FES2022 لبقية سواحل العالم. الخليج والبحر الأحمر وبحر العرب داخل التطبيق، وبقية المناطق تنزل مرة واحدة عند أول استخدام ثم تعمل دون إنترنت. وتتحسن دقة نقطتك حين تعايرها بما تراه بعينك.")}
        </P>
        <P>
          {tt("حكم السلامة لكل وسيلة (الشاطئ، والكاياك، والجتسكي، والقارب، واليخت) يقارن الريح والهبات والموج بحدود ثابتة ومتحفظة، ويشدد ليلا للكاياك والجتسكي.")}
        </P>
        <P mute>{tt("نقاطك وسجلك محفوظة على جهازك. الحساب اختياري للنسخ الاحتياطي والمزامنة.")}</P>
      </Card>
      <Card>
        <H2>{tt("الخصوصية والشروط")}</H2>
        <Link label={tt("سياسة الخصوصية")} url={PRIVACY_URL} />
        <Link label={tt("شروط الاستخدام")} url={TERMS_URL} />
        <Text
          style={{ color: C.accent, fontFamily: F.semi, textAlign: "left" }}
          onPress={async () => { track("export"); await shareTextFile(`anglerfolk-data-${new Date().toISOString().slice(0, 10)}.json`, await collectMyData(), "application/json"); }}
          accessibilityRole="button"
        >
          {tt("صدر بياناتي (ملف JSON)")}
        </Text>
        <P mute>{tt("الملف فيه نقاطك ورحلاتك ومساراتك وإعداداتك، وملاحظاتك المنشورة إن كان لك حساب.")}</P>
      </Card>
      <Card>
        <H2>{tt("اقتراح أو مشكلة")}</H2>
        <P>{tt("أرسل اقتراحا أو أبلغ عن مشكلة. نقرأ كل رسالة ونستفيد منها في التحديثات.")}</P>
        <Link
          label={SUPPORT_EMAIL}
          url={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("ANGLERFOLK")}&body=${encodeURIComponent(`\n\n---\n${APP_VERSION_LINE()}`)}`}
        />
      </Card>
      <Card>
        <H2>{tt("مصادر البيانات")}</H2>
        <P>{tt("المد في البحرين: محطة ميناء سلمان من قاعدة TICON-4 للثوابت التوافقية.")}</P>
        <P>{FES_ATTRIBUTION}</P>
        <Link label={tt("ترخيص AVISO+")} url="https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf" />
        <P>{tt("الطقس والموج وحرارة الماء: Open-Meteo.")}</P>
        <P>{tt("الخرائط: OpenStreetMap عبر OpenFreeMap، والعلامات البحرية من OpenSeaMap.")}</P>
        <P>{tt("الموانئ والوقود والحطام والعوائق من OpenStreetMap (© OpenStreetMap contributors، ODbL)، وأسماء البحث الساحلية خارج الخليج من GeoNames (geonames.org) بترخيص CC BY 4.0.")}</P>
        <P>{tt("طبقة الأعماق مبنية من شبكة GEBCO العامة: GEBCO Compilation Group (2026) GEBCO 2026 Grid (doi: 10.5285/4f68d5c7-45eb-f999-e063-7086abc036fa). وقصت على خط الساحل من OpenStreetMap (© OpenStreetMap contributors، ODbL) ليظهر الردم والجزر الجديدة. لا تتبنى GEBCO هذا التطبيق، والطبقة للإرشاد فقط وليست خريطة ملاحية.")}</P>
      </Card>
      <Card>
        <H2>{tt("تنبيه")}</H2>
        <P mute>{tt("المعلومات في التطبيق للإرشاد. التطبيق ليس أداة ملاحة معتمدة، والالتزام بأنظمة الصيد والمناطق المحظورة مسؤولية المستخدم.")}</P>
      </Card>
      <P mute>{tt("SPACE EXCEL FOR AI W.L.L. · مملكة البحرين")}</P>
    </Screen>
  );
}
