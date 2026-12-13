import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Circle, Line } from "react-native-svg";
import { fmtDM } from "../../core/nav";
import { cityHits, countryHits, type CityRow, nominatimHits, nominatimUrl, parseCoords, photonHits, photonUrl, searchPlaces, type Hit, type PlaceRow } from "../../core/search";
import { COUNTRIES } from "../../core/countries";
import { indexedNames, loadedCoastNames } from "../../core/coastNames";
import type { LatLng } from "../../core/geo";
import type { Spot } from "../../lib/local";
import { tap } from "../../components/ui";
import { C, F } from "../../theme";
import { IS_RTL, tt } from "../../i18n";

// Coastal names bundled from OpenStreetMap: instant and offline. Loaded on first search.
let ROWS: PlaceRow[] | null = null;
const gulfRows = () => (ROWS ??= require("../../data/places/gulf.json") as PlaceRow[]);
// Plus the world names the map has fetched so far (kept on the phone, so they work offline).
let MERGED: { world: PlaceRow[]; all: PlaceRow[] } | null = null;
const rows = () => {
  const world = loadedCoastNames();
  if (MERGED?.world !== world) MERGED = { world, all: world.length ? [...gulfRows(), ...world] : gulfRows() };
  return MERGED.all;
};
/** The same place can come from a map tile and from the name index: keep one. */
const uniq = (hs: Hit[]) => hs.filter((h, i) => hs.findIndex((o) => o.name === h.name && Math.abs(o.lat - h.lat) < 0.01 && Math.abs(o.lng - h.lng) < 0.01) === i);
let CITIES: CityRow[] | null = null;
const cities = () => (CITIES ??= require("../../data/places/world_cities.json") as CityRow[]);

const timed = (url: string, outer: AbortSignal, ms = 6000) => {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  outer.addEventListener("abort", () => c.abort());
  return fetch(url, { signal: c.signal, headers: { "Accept-Language": "ar,en" } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .finally(() => clearTimeout(t));
};

/** Online results, minus the ones already found offline. */
const merge = (local: Hit[], remote: Hit[]) =>
  remote.filter((h) => !local.some((l) => l.name === h.name && Math.abs(l.lat - h.lat) < 0.02 && Math.abs(l.lng - h.lng) < 0.02));

const norm = (s: string) => s.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").trim();

/** Search bar over the map: your spots, typed coordinates, and places from OpenStreetMap. */
export function MapSearch({ spots, near, onPick }: { spots: Spot[]; near?: LatLng; onPick: (h: Hit & { spotId?: string }) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [places, setPlaces] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const [idx, setIdx] = useState<{ q: string; rows: PlaceRow[] }>({ q: "", rows: [] });
  const ctl = useRef<AbortController | null>(null);

  const coords = parseCoords(q);
  const short = coords || q.trim().length < 2;
  // Countries and major cities first: they are what a typed country or city name means.
  const ctry = short ? [] : [...countryHits(COUNTRIES, q), ...cityHits(cities(), q)];
  const pool = useMemo(() => (idx.rows.length ? [...rows(), ...idx.rows] : rows()), [idx]);
  const plc = useMemo(() => (short ? [] : uniq(searchPlaces(pool, q, near, 12)).slice(0, 8)), [pool, q, short, near]);
  const local = [...ctry, ...plc];
  const mine = q.trim().length < 1 ? [] : spots.filter((s) => norm(s.name).includes(norm(q))).slice(0, 5);

  // Names worldwide from the search index (works offline once a bucket has been fetched).
  useEffect(() => {
    if (coords || q.trim().length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      indexedNames(q)
        .then((r) => live && setIdx({ q, rows: r }))
        .catch(() => undefined);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => {
    ctl.current?.abort();
    setErr(false);
    if (coords || q.trim().length < 2) {
      setPlaces([]);
      setBusy(false);
      return;
    }
    const c = new AbortController();
    ctl.current = c;
    setBusy(true);
    const t = setTimeout(() => {
      timed(photonUrl(q.trim(), near), c.signal)
        .then((j) => setPlaces(merge(local, photonHits(j))))
        .catch((e) => {
          if ((e as Error).name !== "AbortError") setErr(true);
        })
        .finally(() => !c.signal.aborted && setBusy(false));
    }, 400);
    return () => {
      clearTimeout(t);
      c.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const pick = (h: Hit & { spotId?: string }) => {
    tap();
    Keyboard.dismiss();
    setOpen(false);
    setQ(h.name);
    onPick(h);
  };
  const clear = () => {
    setQ("");
    setPlaces([]);
  };

  const showList = open && q.trim().length > 0;
  return (
    <View>
      <View style={st.bar}>
        <Svg width={18} height={18} viewBox="0 0 24 24">
          <Circle cx={10.5} cy={10.5} r={6.5} stroke={C.mute as string} strokeWidth={2.2} fill="none" />
          <Line x1={15.5} y1={15.5} x2={21} y2={21} stroke={C.mute as string} strokeWidth={2.2} strokeLinecap="round" />
        </Svg>
        <TextInput
          style={st.in}
          value={q}
          onChangeText={(t) => { setQ(t); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder={tt("ابحث عن مكان أو نقطة أو إحداثيات")}
          placeholderTextColor={C.mute}
          returnKeyType="search"
          onSubmitEditing={() => {
            // Online search failed: one try with Nominatim (on submit only, per its usage policy).
            if (err && !ctry.length && !coords && !mine.length) {
              setBusy(true);
              const c = new AbortController();
              timed(nominatimUrl(q.trim()), c.signal, 8000)
                .then((j) => {
                  const hits = nominatimHits(j);
                  setPlaces(merge(local, hits));
                  setErr(false);
                  const best = hits.find((h) => h.big) ?? plc[0] ?? hits[0];
                  if (best) pick(best);
                })
                .catch(() => setErr(true))
                .finally(() => setBusy(false));
              return;
            }
            const first = coords ? { name: fmtDM(coords), sub: tt("إحداثيات"), ...coords, kind: "coords" as const } : mine[0] ? { name: mine[0].name, sub: tt("نقطتي"), lat: mine[0].lat, lng: mine[0].lng, kind: "spot" as const, spotId: mine[0].id } : ctry[0] ?? places.find((p) => p.big) ?? plc[0] ?? places[0];
            if (first) pick(first);
          }}
          accessibilityLabel={tt("بحث في الخريطة")}
        />
        {busy && <ActivityIndicator size="small" color={C.accent as string} />}
        {q.length > 0 && (
          <Pressable onPress={clear} hitSlop={10} accessibilityRole="button" accessibilityLabel={tt("مسح")}>
            <Text style={st.x}>×</Text>
          </Pressable>
        )}
      </View>
      {showList && (
        <ScrollView style={st.list} keyboardShouldPersistTaps="handled">
          {coords && <Row t={fmtDM(coords)} s={tt("انتقل إلى هذه الإحداثيات")} on={() => pick({ name: fmtDM(coords), sub: tt("إحداثيات"), ...coords, kind: "coords" })} />}
          {mine.map((s) => (
            <Row key={s.id} t={s.name} s={tt("من نقاطي")} gold on={() => pick({ name: s.name, sub: tt("نقطتي"), lat: s.lat, lng: s.lng, kind: "spot", spotId: s.id })} />
          ))}
          {[...ctry, ...places.filter((p) => p.big && !ctry.some((c) => c.name === p.name || (Math.abs(c.lat - p.lat) < 0.5 && Math.abs(c.lng - p.lng) < 0.5)))].map((h, i) => (
            <Row key={`b${h.name}${i}`} t={h.name} s={h.sub} on={() => pick(h)} />
          ))}
          {plc.map((h, i) => (
            <Row key={`l${h.name}${i}`} t={h.name} s={h.sub} on={() => pick(h)} />
          ))}
          {places.filter((p) => !p.big).map((h, i) => (
            <Row key={`${h.name}${i}`} t={h.name} s={h.sub} on={() => pick(h)} />
          ))}
          {!busy && !coords && !mine.length && !local.length && !places.length && q.trim().length >= 2 && (
            <Text style={st.empty}>{err ? tt("خدمة البحث بطيئة الآن. اضغط زر البحث في لوحة المفاتيح لأجرب خدمة أخرى، أو اكتب الإحداثيات.") : tt("لا نتائج. جرب اسما آخر أو بالإنجليزية.")}</Text>
          )}
          <Text style={st.credit}>{tt("الأماكن من OpenStreetMap")}</Text>
        </ScrollView>
      )}
    </View>
  );
}

const Row = ({ t, s, on, gold }: { t: string; s: string; on: () => void; gold?: boolean }) => (
  <Pressable onPress={on} style={({ pressed }) => [st.row, pressed && { backgroundColor: C.cardHi }]} accessibilityRole="button">
    <Text style={[st.rowT, gold && { color: C.accent }]} numberOfLines={1}>{t}</Text>
    {!!s && <Text style={st.rowS} numberOfLines={1}>{s}</Text>}
  </Pressable>
);

const st = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, height: 46 },
  in: { flex: 1, color: C.text, fontFamily: F.reg, fontSize: 15, textAlign: IS_RTL ? "right" : "left", paddingVertical: 0 },
  x: { color: C.mute, fontSize: 22, lineHeight: 24, paddingHorizontal: 2 },
  list: { marginTop: 6, maxHeight: 320, backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 18 },
  row: { paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  rowT: { color: C.text, fontFamily: F.semi, fontSize: 15, textAlign: "left" },
  rowS: { color: C.mute, fontFamily: F.reg, fontSize: 12, textAlign: "left" },
  empty: { color: C.mute, fontFamily: F.reg, fontSize: 13, padding: 14, textAlign: "left" },
  credit: { color: C.mute, fontFamily: F.reg, fontSize: 10, paddingHorizontal: 14, paddingVertical: 8, textAlign: "left" },
});
