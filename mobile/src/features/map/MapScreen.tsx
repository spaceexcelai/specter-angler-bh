import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { track } from "../../lib/telemetry";
import { Image, Linking, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, Vibration, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { OFFLINE_SUPPORTED, saveArea, tileEstimate } from "../../lib/offline";
import { Button } from "../../components/ui";
import Svg, { Path } from "react-native-svg";
import { spotsStore, type Spot } from "../../lib/local";
import { ensureTideFor, tideModelFor } from "../../core/tide";
import { fetchSummary, placeKey, type NoteSummary } from "../../core/notes";
import { hazardsForView, hazardsGeoJSON, HAZARD_KIND_NAME, HAZARD_LEVEL_NAME, type Hazard } from "../../core/hazards";
import { coastNamesForView } from "../../core/coastNames";
import { reliefFor, type ReliefImage } from "../../core/relief";
import { harboursForView, harboursGeoJSON, HARBOUR_KIND_NAME, type Harbour } from "../../core/harbours";
import { cardinal, crossTrack, drivingUrl, etaMinutes, fmtDistance, fmtDM, fmtDuration, guidance, xteText } from "../../core/nav";
import { CRUISE_KN } from "../../core/route";
import { CRAFT_NAME, type Craft } from "../../core/safety";
import { crossesLand, edgeIndex, lineSamples, needsLaunch, planLegs, type End, type Leg, type Pt } from "../../core/plan";
import type { LatLng } from "../../core/geo";
import { DEPTH_COLORS, DEPTH_LEGEND, depthForView, depthText, ensureDepth, type DepthData } from "../../core/depth";
import { C, F } from "../../theme";
import { usePlace } from "../place";
import SpotMap from "./SpotMap";
import type { MapView, SpotMapHandle } from "./mapConfig";
import { MapSearch } from "./MapSearch";
import { LayersSheet, type LayerKey } from "./LayersSheet";
import { PIN_IMAGES } from "./mapConfig";
import { AreaList } from "./AreaList";
import { DataQuality } from "./DataQuality";
import { oceanSource, satelliteCredit, satelliteReady, satelliteSource, zoomFromBounds, type SatSource } from "../../lib/satellite";
import { RouteCard } from "./RouteCard";
import { usePro } from "../pro/pro";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { addFix, backLegs, driftM, trackKm } from "../../core/track";
import { tracksStore } from "../../lib/local";
import { alertNow } from "../../lib/reminder";
import { EmergencyCard } from "../country/EmergencyCard";
import { useMyLocation } from "./useMyLocation";
import { IS_RTL, tt } from "../../i18n";

const SEA_CRAFTS: Craft[] = ["jetski", "boat", "yacht", "kayak"];
const CRAFT_WITH: Record<Craft, string> = { shore: "", jetski: tt("بالجتسكي"), boat: tt("بالقارب"), yacht: tt("باليخت"), kayak: tt("بالكاياك") };

type Plan = {
  dest: Pt;
  /** null = from my location */
  start: Pt | null;
  startLand: boolean | null;
  destLand: boolean | null;
  /** The angler corrected our guess: do not overwrite it. */
  fixed: { start?: boolean; dest?: boolean; launch?: boolean };
  launch: Pt | null;
  overLand: boolean;
  checking: boolean;
};
type Trip = { legs: Leg[]; i: number; launch: Pt | null; mob?: boolean };

export function MapScreen() {
  const insets = useSafeAreaInsets();
  const { spots, place, choose, reloadSpots, craft, setCraft, country } = usePlace();
  const loc = useMyLocation();
  const mapRef = useRef<SpotMapHandle>(null);
  const [pending, setPending] = useState<LatLng | null>(null);
  const [selected, setSelected] = useState<string | undefined>(place.spotId);
  const [name, setName] = useState("");
  const [seamarks, setSeamarks] = useState(true);
  const [sat, setSat] = useState<SatSource | null>(null);
  const [satBusy, setSatBusy] = useState(false);
  const [credit, setCredit] = useState("");
  const [satMsg, setSatMsg] = useState("");
  const oceanTiles = useMemo(() => oceanSource(), []);
  // Fetch the world tide pack for a new point so its card can show tide times.
  const [, setTideTick] = useState(0);
  useEffect(() => {
    if (pending) ensureTideFor(pending).then(() => setTideTick((n) => n + 1));
  }, [pending]);
  useEffect(() => {
    if (!satMsg) return;
    const t = setTimeout(() => setSatMsg(""), 5000);
    return () => clearTimeout(t);
  }, [satMsg]);
  const toggleSat = async () => {
    if (sat) return setSat(null);
    if (!satelliteReady()) {
      setSatMsg(tt("صور الأقمار الصناعية تعمل قريبا، بعد ربط حساب مزود الصور."));
      return;
    }
    setSatBusy(true);
    try {
      setSat(await satelliteSource());
    } catch {
      setSatMsg(tt("تعذر تحميل صور الأقمار الصناعية الآن. تأكد من الإنترنت وحاول مرة أخرى."));
    } finally {
      setSatBusy(false);
    }
  };
  // Google asks to show the imagery credit for the area on screen.
  useEffect(() => {
    if (!sat) return setCredit("");
    let last = "";
    const tick = async () => {
      const b = await mapRef.current?.bounds();
      if (!b) return;
      const k = b.map((n) => n.toFixed(2)).join();
      if (k === last) return;
      last = k;
      setCredit(await satelliteCredit(b, zoomFromBounds(b)));
    };
    tick();
    const id = setInterval(tick, 4000);
    return () => clearInterval(id);
  }, [sat]);
  const [depth, setDepth] = useState(false);
  const { gate } = usePro();
  const [depthData, setDepthData] = useState<DepthData | null>(null);
  const [depthBusy, setDepthBusy] = useState(false);
  const [view, setView] = useState<MapView | null>(null);
  // The Gulf layer ships with the app (works offline); elsewhere the coast's world pack is
  // downloaded the first time the map looks there, and kept.
  useEffect(() => {
    ensureDepth().then((d) => d && setDepthData((x) => x ?? d));
  }, []);
  useEffect(() => {
    if (!depth || !view) return;
    let live = true;
    setDepthBusy(true);
    depthForView(view.lng, view.lat, view.zoom, view.bounds)
      .then((d) => live && setDepthData(d))
      .finally(() => live && setDepthBusy(false));
    return () => {
      live = false;
    };
  }, [depth, view]);
  // Marinas, marine fuel and slipways (OpenStreetMap), fetched for the coast in view and kept.
  const [harb, setHarb] = useState(true);
  const [harbList, setHarbList] = useState<Harbour[] | null>(null);
  const [harbSel, setHarbSel] = useState<Harbour | null>(null);
  useEffect(() => {
    if (!harb || !view) return;
    let live = true;
    harboursForView(view.lng, view.lat, view.zoom, view.bounds).then((l) => live && setHarbList(l));
    return () => {
      live = false;
    };
  }, [harb, view]);
  const harbGeo = useMemo(() => (harbList ? harboursGeoJSON(harbList) : null), [harbList]);
  // Coastal names for offline search: fetched with the map and kept, nothing drawn.
  useEffect(() => {
    if (view) coastNamesForView(view.lng, view.lat, view.zoom, view.bounds).catch(() => undefined);
  }, [view]);
  // Wrecks, obstructions and rocks (OpenStreetMap), the same way.
  const [haz, setHaz] = useState(true);
  const [hazList, setHazList] = useState<Hazard[] | null>(null);
  const [hazSel, setHazSel] = useState<Hazard | null>(null);
  useEffect(() => {
    if (!haz || !view) return;
    let live = true;
    hazardsForView(view.lng, view.lat, view.zoom, view.bounds).then((l) => live && setHazList(l));
    return () => {
      live = false;
    };
  }, [haz, view]);
  const hazGeo = useMemo(() => (hazList ? hazardsGeoJSON(hazList) : null), [hazList]);
  useEffect(() => {
    if (pending || selected) {
      setHarbSel(null);
      setHazSel(null);
    }
  }, [pending, selected]);
  // Community notes count and rating for the open harbour or wreck card (online only; quiet when offline).
  const placeSel = harbSel ?? hazSel;
  const [harbSum, setHarbSum] = useState<NoteSummary | null>(null);
  useEffect(() => {
    setHarbSum(null);
    if (!placeSel) return;
    let live = true;
    fetchSummary(placeKey(placeSel)).then((s) => live && setHarbSum(s)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [placeSel]);
  const openNotes = (p: { kind: string; lat: number; lng: number }, name: string) =>
    router.push({ pathname: "/notes", params: { key: placeKey(p), name, lat: String(p.lat), lng: String(p.lng) } });
  // Sea-floor relief, made on the phone from the same depth grid (once per area, then kept).
  const [reliefOn, setReliefOn] = useState(true);
  const [relief, setRelief] = useState<ReliefImage[] | null>(null);
  useEffect(() => {
    if (!depth || !reliefOn || !depthData) return;
    let live = true;
    reliefFor(depthData).then((r) => live && setRelief(r));
    return () => {
      live = false;
    };
  }, [depth, reliefOn, depthData]);
  const depthAt = (p: LatLng) => depthText(depthData?.grid.at(p.lat, p.lng) ?? null);
  const [focus, setFocus] = useState<{ lat: number; lng: number; key: string; zoom?: number } | null>(null);
  const [fit, setFit] = useState<{ a: LatLng; b: LatLng; key: string } | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [picking, setPicking] = useState<null | "start" | "launch">(null);
  const [trip, setTrip] = useState<Trip | null>(null);
  // The way out, recorded while a trip runs, so the angler can come back the same way.
  const [rec, setRec] = useState<{ startedAt: number; points: LatLng[]; maxKn: number } | null>(null);
  // Anchor watch: where the anchor went down and how far the boat may swing.
  const [anchor, setAnchor] = useState<{ at: LatLng; r: number } | null>(null);
  const [anchorPick, setAnchorPick] = useState(false);
  // Saving the visible area for use without signal.
  const params = useLocalSearchParams<{ save?: string }>();
  const [saving, setSaving] = useState<null | { stage: "frame" } | { stage: "loading"; pct: number } | { stage: "done" } | { stage: "error"; msg: string }>(null);
  useEffect(() => {
    if (params.save === "1") setSaving({ stage: "frame" });
  }, [params.save]);
  const [areaName, setAreaName] = useState("");
  const saveVisible = async () => {
    const b = await mapRef.current?.bounds();
    if (!b) return setSaving({ stage: "error", msg: tt("تعذر قراءة حدود الخريطة.") });
    const n = tileEstimate(b);
    if (n > 50000) return setSaving({ stage: "error", msg: tt("المنطقة كبيرة جدا. قرب الخريطة على منطقتك ثم أعد المحاولة.") });
    setSaving({ stage: "loading", pct: 0 });
    try {
      await saveArea(areaName.trim() || tt("منطقتي"), b, (pct) =>
        setSaving(pct < 0 ? { stage: "error", msg: tt("انقطع التحميل. تأكد من الإنترنت وأعد المحاولة.") } : pct >= 100 ? { stage: "done" } : { stage: "loading", pct }),
      );
      track("offline_saved");
    } catch {
      setSaving({ stage: "error", msg: tt("تعذر بدء التحميل.") });
    }
  };
  const sel = useMemo(() => spots.find((s) => s.id === selected), [spots, selected]);

  // Changing the country moves the map there.
  const firstCountry = useRef(true);
  useEffect(() => {
    if (firstCountry.current) {
      firstCountry.current = false;
      return;
    }
    setFocus({ lat: country.lat, lng: country.lng, zoom: country.zoom, key: "c" + country.id + Date.now() });
  }, [country]);

  const [wantCentre, setWantCentre] = useState(false);
  useEffect(() => {
    if (wantCentre && loc.me) {
      setFocus({ lat: loc.me.lat, lng: loc.me.lng, key: "me" + Date.now() });
      setWantCentre(false);
    }
  }, [wantCentre, loc.me]);
  const myLocation = async () => {
    if (loc.me) return setFocus({ lat: loc.me.lat, lng: loc.me.lng, key: "me" + Date.now() });
    if (await loc.start()) setWantCentre(true);
  };

  // ---------- planning ----------
  const startPt: Pt | null = plan ? plan.start ?? (loc.me ? { lat: loc.me.lat, lng: loc.me.lng, name: tt("موقعي") } : null) : null;

  const openPlan = async (dest: Pt) => {
    setPending(null);
    setSelected(undefined);
    setPlan({ dest, start: null, startLand: null, destLand: null, fixed: {}, launch: null, overLand: false, checking: true });
    await loc.start();
  };

  // Guess land or sea at both ends and where the line meets the water, from what the base map draws.
  const planKey = plan && startPt ? `${startPt.lat.toFixed(4)},${startPt.lng.toFixed(4)}|${plan.dest.lat},${plan.dest.lng}` : "";
  useEffect(() => {
    if (!plan || !startPt) return;
    let alive = true;
    setFit({ a: startPt, b: plan.dest, key: "plan" + planKey });
    const t = setTimeout(async () => {
      const samples = lineSamples(startPt, plan.dest, 40);
      const water = (await mapRef.current?.waterAt(samples)) ?? samples.map(() => null);
      if (!alive) return;
      setPlan((p) => {
        if (!p) return p;
        const w0 = water[0], w1 = water[water.length - 1];
        const startLand = p.fixed.start ? p.startLand : w0 == null ? p.startLand ?? true : !w0;
        const destLand = p.fixed.dest ? p.destLand : w1 == null ? p.destLand ?? false : !w1;
        let launch = p.launch;
        if (!p.fixed.launch) {
          const e = edgeIndex(water);
          launch = e != null ? { ...samples[e], name: startLand ? tt("نقطة الإنزال") : tt("نقطة الوصول للبر") } : null;
        }
        const overLand = startLand === false && destLand === false && crossesLand(water);
        return { ...p, startLand, destLand, launch, overLand, checking: false };
      });
    }, 1200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey]);

  const ends =
    plan && startPt && plan.startLand != null && plan.destLand != null
      ? { s: { ...startPt, land: plan.startLand } as End, d: { ...plan.dest, land: plan.destLand } as End }
      : null;
  const legs = ends && plan ? planLegs(ends.s, ends.d, plan.launch) : null;
  const seaLeg = legs?.find((l) => l.mode === "sea");
  const seaCraft: Craft = craft === "shore" ? "boat" : craft;

  const startTrip = () => {
    if (!legs || !plan) return;
    if (seaLeg && craft === "shore") setCraft("boat");
    setTrip({ legs, i: 0, launch: plan.launch });
    setPlan(null);
    setPicking(null);
  };

  // ---------- navigating ----------
  const leg = trip ? trip.legs[trip.i] : null;
  const g = leg && loc.me ? guidance(loc.me, leg.to) : null;
  const xte = leg && leg.mode === "sea" && loc.me && !trip?.mob && leg.km > 0.2 ? crossTrack(leg.from, leg.to, loc.me) : null;
  const speed = loc.me?.speedKn != null && loc.me.speedKn > 1 ? loc.me.speedKn : null;
  const eta = g && leg?.mode === "sea" ? etaMinutes(g.km, speed ?? CRUISE_KN[seaCraft]) : null;

  const [more, setMore] = useState(false);
  // Drive mode takes the whole screen: hide the tab bar while a trip runs.
  const nav = useNavigation();
  useEffect(() => {
    nav.setOptions({ tabBarStyle: trip ? { display: "none" } : { backgroundColor: C.tabBg, borderTopColor: C.tabLine, height: 72, paddingTop: 6, paddingBottom: 8 } });
  }, [trip, nav]);
  // Course over ground once moving; until then the map faces the destination.
  const moving = speed != null && speed > 2;
  const heading = loc.me?.heading != null && moving ? loc.me.heading : null;
  // Arrow on the dot: course over ground when moving, the phone's compass when still.
  const arrow = heading ?? loc.compass ?? null;

  // Keep the screen on while navigating or watching the anchor.
  const awake = !!trip || !!anchor;
  useEffect(() => {
    if (!awake) return;
    activateKeepAwakeAsync("nav").catch(() => {});
    return () => {
      deactivateKeepAwake("nav").catch(() => {});
    };
  }, [awake]);

  // Record fixes while a trip runs.
  useEffect(() => {
    if (!trip || !loc.me) return;
    const kn = loc.me.speedKn != null && (loc.me.accuracy == null || loc.me.accuracy < 30) ? Math.min(loc.me.speedKn, 80) : 0;
    setRec((r) =>
      r
        ? { ...r, points: addFix(r.points, loc.me!), maxKn: Math.max(r.maxKn, kn) }
        : { startedAt: Date.now(), points: [{ lat: loc.me!.lat, lng: loc.me!.lng }], maxKn: kn },
    );
  }, [trip, loc.me]);

  const endTrip = async () => {
    let saved: { id: string } | null = null;
    if (rec && rec.points.length > 3) {
      saved = await tracksStore.save({
        name: trip?.legs[trip.legs.length - 1].to.name ?? tt("رحلة"),
        startedAt: rec.startedAt,
        endedAt: Date.now(),
        maxKn: rec.maxKn,
        craft: seaCraft,
        points: rec.points,
      });
    }
    setTrip(null);
    setMore(false);
    setRec(null);
    if (saved) router.push({ pathname: "/report", params: { id: saved.id } });
  };
  const backOnTrack = () => {
    if (!rec || rec.points.length < 3 || !loc.me) return;
    const legs = backLegs(rec.points, loc.me);
    if (legs.length) setTrip({ legs, i: 0, launch: trip?.launch ?? null });
    setMore(false);
  };

  // Anchor alarm.
  const drift = anchor && loc.me ? driftM(anchor.at, loc.me) : null;
  const dragging = drift != null && anchor != null && drift > anchor.r;
  const alerted = useRef(false);
  useEffect(() => {
    if (dragging) {
      Vibration.vibrate([0, 800, 400], true);
      if (!alerted.current) {
        alerted.current = true;
        alertNow(tt("المرساة تنجرف"), tt("ابتعد القارب {0} م عن موضع المرساة.", Math.round(drift!)));
      }
    } else {
      Vibration.cancel();
      alerted.current = false;
    }
    return () => Vibration.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging]);
  const driveBearing = trip && g ? Math.round((heading ?? g.deg) / 5) * 5 : null;
  const turn = (() => {
    if (!g) return { rotate: 0, text: tt("أحدد موقعك...") };
    const dir = `${cardinal(g.deg)} (${String(Math.round(g.deg)).padStart(3, "0")}°)`;
    if (heading == null) return { rotate: g.deg - (driveBearing ?? g.deg), text: tt("اتجه {0}", dir) };
    const rel = ((g.deg - heading + 540) % 360) - 180;
    if (Math.abs(rel) < 12) return { rotate: rel, text: tt("إلى الأمام · {0}", dir) };
    return { rotate: rel, text: tt("انعطف {0} {1}° · {2}", rel > 0 ? tt("يمينا") : tt("يسارا"), Math.round(Math.abs(rel)), dir) };
  })();

  useEffect(() => {
    if (!trip || !g?.arrived || !leg || leg.mode !== "sea") return;
    const nx = trip.legs[trip.i + 1];
    if (nx && nx.mode === "sea") {
      const t = setTimeout(() => setTrip((tr) => (tr && tr.i === trip.i ? { ...tr, i: tr.i + 1 } : tr)), 1200);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g?.arrived, trip?.i]);

  const nextLeg = () => setTrip((t) => (t && t.i < t.legs.length - 1 ? { ...t, i: t.i + 1 } : null));
  const backToLaunch = () => {
    if (!trip?.launch || !loc.me) return;
    const from = { lat: loc.me.lat, lng: loc.me.lng, name: tt("موقعي") };
    const gg = guidance(from, trip.launch);
    setTrip({ legs: [{ mode: "sea", from, to: trip.launch, km: gg.km, nm: gg.nm, deg: gg.deg }], i: 0, launch: trip.launch });
  };
  // Man overboard: mark this exact spot and steer straight back to it.
  const mob = useCallback(() => {
    if (!loc.me) return;
    Vibration.vibrate([0, 400, 200, 400]);
    const at = { lat: loc.me.lat, lng: loc.me.lng, name: tt("نقطة السقوط") };
    setTrip((t) => ({ legs: [{ mode: "sea", from: at, to: at, km: 0, nm: 0, deg: 0 }], i: 0, launch: t?.launch ?? null, mob: true }));
  }, [loc.me]);

  const sharePosition = async () => {
    if (!loc.me) return;
    const text = tt("موقعي الآن:\n{0}\nhttps://maps.google.com/?q={1},{2}", fmtDM(loc.me), loc.me.lat.toFixed(5), loc.me.lng.toFixed(5));
    try {
      await Share.share({ message: text });
    } catch {
      /* no share sheet (web preview) */
    }
  };

  const [spotKind, setSpotKind] = useState<Spot["kind"]>("user");
  const save = async () => {
    if (!pending) return;
    const s = await spotsStore.add({ name: name.trim() || tt("نقطة {0}", spots.length + 1), kind: spotKind, ...pending });
    track("spot_saved");
    await reloadSpots();
    setPending(null);
    setName("");
    setSelected(s.id);
    choose(s);
  };

  // ---------- what the map draws ----------
  const drawLegs = trip ? (trip.mob ? [] : trip.legs.slice(trip.i)) : legs ?? undefined;
  const launchMark = trip ? (trip.mob ? null : trip.launch) : ends && needsLaunch(ends.s, ends.d) ? plan?.launch ?? null : null;
  const marks = [
    ...(plan?.start ? [{ ...plan.start, kind: "start" as const }] : []),
    ...(launchMark ? [{ ...launchMark, kind: "launch" as const }] : []),
    ...(trip?.mob ? [{ ...trip.legs[0].to, kind: "mob" as const }] : []),
    ...(anchor ? [{ ...anchor.at, kind: "anchor" as const }] : []),
  ];
  const dest = trip && !trip.mob ? trip.legs[trip.legs.length - 1].to : plan?.dest;

  // ---------- layers sheet ----------
  const [layersOpen, setLayersOpen] = useState(false);
  const layersOnCount = [!!sat, seamarks, depth, depth && reliefOn, harb, haz].filter(Boolean).length;
  const setLayer = (k: LayerKey, on: boolean) => {
    if (k === "sat") return on !== !!sat && toggleSat();
    if (k === "seamarks") return setSeamarks(on);
    if (k === "depth") return on ? gate("depth") && setDepth(true) : setDepth(false);
    if (k === "relief") return setReliefOn(on);
    if (k === "harb") { setHarb(on); return setHarbSel(null); }
    if (k === "haz") { setHaz(on); return setHazSel(null); }
  };
  const resetLayers = () => {
    if (sat) setSat(null);
    setSeamarks(true); setDepth(false); setReliefOn(true); setHarb(true); setHaz(true);
    setHarbSel(null); setHazSel(null);
  };

  const onPressMap = (p: LatLng) => {
    if (trip) return;
    if (plan && picking === "start") {
      setPlan({ ...plan, start: { ...p, name: tt("نقطة البدء") }, fixed: {}, checking: true });
      return setPicking(null);
    }
    if (plan && picking === "launch") {
      setPlan({ ...plan, launch: { ...p, name: tt("نقطة الإنزال") }, fixed: { ...plan.fixed, launch: true } });
      return setPicking(null);
    }
    if (plan) return;
    setSelected(undefined);
    setName(""); // a name typed or found by search belongs to that place, not to a new tap
    setPending(p);
  };

  return (
    <View style={st.wrap}>
      <SpotMap
        ref={mapRef}
        home={country}
        spots={spots}
        selectedId={dest?.spotId ?? selected}
        pending={pending ?? (dest && !dest.spotId ? dest : null)}
        seamarks={seamarks}
        satellite={sat}
        ocean={oceanTiles}
        depth={depth}
        depthData={depthData}
        relief={reliefOn ? relief : null}
        onView={setView}
        focus={focus}
        me={loc.me}
        route={leg && loc.me && leg.mode === "sea" ? { from: loc.me, to: leg.to } : null}
        follow={!!trip}
        drive={driveBearing != null ? { bearing: driveBearing } : null}
        heading={arrow}
        track={rec?.points}
        ring={anchor ? { center: anchor.at, radiusM: anchor.r, alarm: dragging } : null}
        fit={fit}
        legs={drawLegs}
        marks={marks}
        harbours={harb ? harbGeo : null}
        onPressHarbour={(i) => {
          const h = harbList?.[i];
          if (!h || trip) return;
          if (plan && picking) return onPressMap({ lat: h.lat, lng: h.lng });
          if (plan) return;
          setPending(null);
          setSelected(undefined);
          setHazSel(null);
          setHarbSel(h);
        }}
        hazards={haz ? hazGeo : null}
        onPressHazard={(i) => {
          const h = hazList?.[i];
          if (!h || trip) return;
          if (plan && picking) return onPressMap({ lat: h.lat, lng: h.lng });
          if (plan) return;
          setPending(null);
          setSelected(undefined);
          setHarbSel(null);
          setHazSel(h);
        }}
        onPressMap={onPressMap}
        onPressSpot={(id) => {
          if (trip) return;
          const s = spots.find((x) => x.id === id);
          if (plan && picking && s) return onPressMap({ lat: s.lat, lng: s.lng });
          if (plan) return;
          setPending(null);
          setSelected(id);
        }}
      />

      {!trip && <View style={[st.top, { top: insets.top + 66 }]} pointerEvents="box-none">
        <View style={st.tools}>
          <Pressable style={st.layersBtn} onPress={() => setLayersOpen(true)} accessibilityRole="button" accessibilityLabel={tt("طبقات الخريطة")}>
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path d="M12 3 L22 8 L12 13 L2 8 Z" fill="none" stroke={C.text} strokeWidth={2} strokeLinejoin="round" />
              <Path d="M2 12.5 L12 17.5 L22 12.5 M2 17 L12 22 L22 17" fill="none" stroke={C.text} strokeWidth={2} strokeLinejoin="round" />
            </Svg>
            <Text style={st.pillT}>{tt("الطبقات")}</Text>
            {layersOnCount > 0 && <View style={st.badge}><Text style={st.badgeT}>{layersOnCount}</Text></View>}
          </Pressable>
          <Pill on={loc.status === "on"} label={loc.status === "asking" ? "..." : tt("موقعي")} onPress={myLocation} />
        </View>
      </View>}
      {!!satMsg && !trip && (
        <View style={[st.satMsg, { top: insets.top + 118 }]} pointerEvents="none">
          <Text style={st.satMsgT}>{satMsg}</Text>
        </View>
      )}
      {(sat || (depth && oceanTiles)) && (
        <View style={[st.credit, { top: insets.top + (trip ? 60 : 122) }]} pointerEvents="none">
          <Text style={st.google}>{!sat || sat.logo === "esri" ? "Powered by Esri" : "Google"}</Text>
          <Text style={st.creditT} numberOfLines={1}>{[sat && credit, !sat || !credit ? "Esri, GEBCO, NOAA, Garmin" : ""].filter(Boolean).join(" · ")}</Text>
        </View>
      )}
      {!trip && <View style={[st.search, { top: insets.top + 10 }]} pointerEvents="box-none">
        <MapSearch
          spots={spots}
          near={loc.me ?? place}
          onPick={(h) => {
            setFocus({ lat: h.lat, lng: h.lng, key: `${h.lat},${h.lng},${Date.now()}`, zoom: 13 });
            if (h.spotId) {
              setPending(null);
              setSelected(h.spotId);
            } else {
              setSelected(undefined);
              setPending({ lat: h.lat, lng: h.lng });
              setName(h.kind === "place" ? h.name : "");
            }
          }}
        />
      </View>}


      {loc.status === "denied" && !trip && (
        <View style={[st.toast, { top: insets.top + 60 }]}>
          <Text style={st.toastT}>{tt("اسمح للتطبيق بمعرفة موقعك من إعدادات الجوال لاستعمال موقعي والتوجيه.")}</Text>
        </View>
      )}

      {/* ---------- navigating: drive mode ---------- */}
      {trip && leg && (
        <>
          <View style={[st.banner, { top: insets.top + 8 }]}>
            <View style={[st.turn, { transform: [{ rotate: `${turn.rotate}deg` }] }]}>
              <Svg width={46} height={46} viewBox="0 0 24 24">
                <Path d="M12 2 L19 20 L12 15.5 L5 20 Z" fill={g?.arrived ? C.good : C.accentHi} />
              </Svg>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={st.bannerBig}>{g ? (g.arrived ? tt("وصلت") : leg.mode === "sea" && g.nm >= 0.3 ? tt("{0} ميل", g.nm.toFixed(1)) : fmtDistance(g.km)) : "..."}</Text>
              <Text style={st.bannerT} numberOfLines={2}>
                {trip.mob ? tt("عد إلى نقطة السقوط") : g?.arrived ? leg.to.name : turn.text}
              </Text>
            </View>
          </View>

          {loc.me && leg.mode === "sea" && (
            <Pressable style={[st.mob, { top: insets.top + 112 }]} onPress={mob} accessibilityRole="button" accessibilityLabel={tt("رجل في البحر")}>
              <Text style={st.mobT}>MOB</Text>
              <Text style={st.mobS}>{tt("رجل في البحر")}</Text>
            </Pressable>
          )}

          <View style={[st.dock, { paddingBottom: insets.bottom + 16 }]}>
            {trip.legs.length > 1 && !trip.mob && (
              <Text style={st.step}>
                {tt("المرحلة")} {trip.i + 1} {tt("من")} {trip.legs.length} · {leg.mode === "car" ? tt("بالسيارة") : CRAFT_WITH[seaCraft]} {tt("إلى")} {leg.to.name}
              </Text>
            )}
            {trip.mob && <EmergencyCard country={country} compact />}
            <View style={st.stats}>
              <Stat k={tt("الوصول")} v={eta != null ? fmtDuration(eta) : "—"} />
              <Stat k={tt("السرعة")} v={speed ? tt("{0} عقدة", speed.toFixed(1)) : "—"} />
              <Stat k={tt("المسار")} v={xte != null ? (Math.abs(xte) < 0.03 ? tt("على الخط") : `${fmtDistance(Math.abs(xte))} ${xte > 0 ? tt("يمين") : tt("يسار")}`) : "—"} warn={xte != null && Math.abs(xte) > 0.2} />
            </View>
            {leg.mode === "car" && (
              <View style={st.row}>
                <View style={{ flex: 1 }}>
                  <Button title={tt("طريق جوجل")} onPress={() => Linking.openURL(drivingUrl(leg.to, leg.from.name !== tt("موقعي") ? leg.from : undefined))} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button title={tt("ويز")} kind="ghost" onPress={() => Linking.openURL(`https://waze.com/ul?ll=${leg.to.lat},${leg.to.lng}&navigate=yes`)} />
                </View>
              </View>
            )}
            {trip.i < trip.legs.length - 1 && (
              <Button
                title={trip.legs[trip.i + 1].mode === "sea" ? tt("وصلت البحر: ابدأ الإبحار {0}", CRAFT_WITH[seaCraft]) : tt("وصلت البر: أكمل بالسيارة")}
                kind={leg.mode === "car" ? "ghost" : "primary"}
                onPress={nextLeg}
              />
            )}
            <View style={st.row}>
              {trip.launch && leg.mode === "sea" && (
                <View style={{ flex: 1 }}><Button title={tt("العودة")} kind="ghost" onPress={backToLaunch} /></View>
              )}
              <View style={{ flex: 1 }}><Button title={more ? tt("أقل") : tt("المزيد")} kind="ghost" onPress={() => setMore((v) => !v)} /></View>
              <View style={{ flex: 1 }}><Button title={tt("إنهاء")} kind="danger" onPress={endTrip} /></View>
            </View>
            {more && (
              <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ gap: 8 }}>
                {leg.mode === "sea" && !trip.mob && <RouteCard from={loc.me} to={leg.to} />}
                {!trip.mob && <EmergencyCard country={country} compact />}
                {rec && rec.points.length >= 3 && leg.mode === "sea" && (
                  <Button title={tt("العودة على مساري ({0})", fmtDistance(trackKm(rec.points)))} kind="ghost" onPress={backOnTrack} />
                )}
                {loc.me && !anchor && <Button title={tt("منبه المرساة هنا")} kind="ghost" onPress={() => setAnchorPick(true)} />}
                {loc.me && (
                  <Pressable onPress={sharePosition} accessibilityRole="button">
                    <Text style={st.coords}>{fmtDM(loc.me)}</Text>
                    <Text style={st.link}>{tt("أرسل موقعي (للتواصل أو الطوارئ)")}</Text>
                  </Pressable>
                )}
                <Text style={st.note}>{tt("للإرشاد فقط، وليس بديلا عن أدوات الملاحة البحرية المعتمدة. الخط مستقيم ولا يعرف الشعاب والفشوت.")}</Text>
              </ScrollView>
            )}
          </View>
        </>
      )}

      {/* ---------- save area for offline ---------- */}
      {saving && !trip && (
        <View style={[st.sheet, { gap: 10 }]}>
          <Text style={st.title}>{tt("حفظ منطقة دون إنترنت")}</Text>
          {saving.stage === "frame" && (
            <>
              <Text style={st.note}>{tt("حرك الخريطة وقربها حتى تظهر منطقة صيدك كلها في الشاشة، ثم احفظ.")}</Text>
              <TextInput style={st.in} placeholder={tt("اسم المنطقة (مثلا: شمال البحرين)")} placeholderTextColor={C.mute} value={areaName} onChangeText={setAreaName} />
              <View style={st.row}>
                <View style={{ flex: 1 }}><Button title={tt("احفظ ما يظهر")} onPress={saveVisible} /></View>
                <View style={{ flex: 1 }}><Button title={tt("إلغاء")} kind="ghost" onPress={() => setSaving(null)} /></View>
              </View>
            </>
          )}
          {saving.stage === "loading" && <Text style={st.v}>{tt("يتم التحميل")} {saving.pct}{tt("%... يمكنك الخروج، والتحميل يكمل.")}</Text>}
          {saving.stage === "done" && (
            <>
              <Text style={[st.v, { color: C.good }]}>{tt("تم الحفظ. الخريطة هنا تعمل الآن دون إنترنت.")}</Text>
              <Button title={tt("تم")} onPress={() => setSaving(null)} />
            </>
          )}
          {saving.stage === "error" && (
            <>
              <Text style={[st.v, { color: C.bad }]}>{saving.msg}</Text>
              <Button title={tt("حسنا")} kind="ghost" onPress={() => setSaving({ stage: "frame" })} />
            </>
          )}
          {!OFFLINE_SUPPORTED && <Text style={st.note}>{tt("حفظ الخرائط يعمل في تطبيق الجوال فقط.")}</Text>}
        </View>
      )}

      {/* ---------- anchor watch ---------- */}
      {anchorPick && loc.me && (
        <View style={[st.anchorBox, { top: insets.top + (trip ? 180 : 60) }]}>
          <Text style={st.title}>{tt("منبه المرساة")}</Text>
          <Text style={st.note}>{tt("نحفظ موضعك الآن موضعا للمرساة، وننبهك إن ابتعد القارب أكثر من:")}</Text>
          <View style={st.chips}>
            {[30, 50, 80, 120].map((r) => (
              <Chip key={r} on={false} label={tt("{0} م", r)} onPress={() => { setAnchor({ at: { lat: loc.me!.lat, lng: loc.me!.lng }, r }); setAnchorPick(false); }} />
            ))}
          </View>
          <Text style={st.note}>{tt("يبقى الجوال مضيئا والتطبيق مفتوحا أثناء المراقبة. اترك هامشا لطول حبل المرساة.")}</Text>
          <Pressable onPress={() => setAnchorPick(false)} accessibilityRole="button"><Text style={st.link}>{tt("إلغاء")}</Text></Pressable>
        </View>
      )}
      {anchor && !anchorPick && (
        <View style={[st.anchorBox, { top: insets.top + (trip ? 180 : 60) }, dragging && st.anchorAlarm]}>
          <Text style={[st.title, dragging && { color: "#fff" }]}>{dragging ? tt("المرساة تنجرف!") : tt("المرساة تحت المراقبة")}</Text>
          <Text style={[st.v, dragging && { color: "#fff" }]}>
            {drift != null ? tt("{0} م من موضع المرساة", Math.round(drift)) : tt("أحدد موقعك...")} {tt("· الحد")} {anchor.r} {tt("م")}
          </Text>
          <View style={st.row}>
            <Pressable onPress={() => setAnchor(null)} accessibilityRole="button"><Text style={[st.link, dragging && { color: "#fff" }]}>{tt("أوقف المنبه")}</Text></Pressable>
            {dragging && (
              <Pressable onPress={() => loc.me && setAnchor({ at: { lat: loc.me.lat, lng: loc.me.lng }, r: anchor.r })} accessibilityRole="button">
                <Text style={[st.link, { color: "#fff" }]}>{tt("أعدت الإرساء هنا")}</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}

      {/* ---------- planning ---------- */}
      {!trip && plan && (
        <View style={[st.sheet, { maxHeight: "66%" }]}>
          <ScrollView contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
            <Text style={st.title}>{tt("رحلة إلى")} {plan.dest.name}</Text>
            {!!depthAt(plan.dest) && <Text style={st.note}>{depthAt(plan.dest)} {tt("عند الوجهة")}</Text>}

            <Text style={st.k}>{tt("من أين تنطلق؟")}</Text>
            <View style={st.chips}>
              <Chip
                on={!plan.start && picking !== "start"}
                label={tt("موقعي")}
                onPress={() => { setPicking(null); setPlan({ ...plan, start: null, fixed: {}, checking: true }); }}
              />
              <Chip on={picking === "start" || (!!plan.start && !plan.start.spotId)} label={tt("نقطة على الخريطة")} onPress={() => setPicking("start")} />
              {spots
                .filter((s) => s.id !== plan.dest.spotId)
                .slice(0, 4)
                .map((s) => (
                  <Chip
                    key={s.id}
                    on={plan.start?.spotId === s.id}
                    label={s.name}
                    onPress={() => { setPicking(null); setPlan({ ...plan, start: { lat: s.lat, lng: s.lng, name: s.name, spotId: s.id }, fixed: {}, checking: true }); }}
                  />
                ))}
            </View>
            {picking === "start" && <Text style={st.ask}>{tt("اضغط على الخريطة حيث تبدأ رحلتك.")}</Text>}
            {!startPt && picking !== "start" && <Text style={st.hint}>{tt("أحدد موقعك...")}</Text>}

            {startPt && (
              <>
                <Ground label={tt("البداية")} value={plan.startLand} onChange={(v) => setPlan({ ...plan, startLand: v, fixed: { ...plan.fixed, start: true } })} />
                <Ground label={tt("الوجهة")} value={plan.destLand} onChange={(v) => setPlan({ ...plan, destLand: v, fixed: { ...plan.fixed, dest: true } })} />
                <Text style={st.note}>{plan.checking ? tt("أقرأ الخريطة لأعرف أين اليابسة وأين البحر...") : tt("قدرنا اليابسة والبحر من الخريطة، فصحح إن لزم.")}</Text>
              </>
            )}

            {ends && needsLaunch(ends.s, ends.d) && (
              <View style={st.box}>
                <Text style={st.v}>{ends.s.land ? tt("نقطة الإنزال إلى البحر") : tt("نقطة الوصول إلى البر")}</Text>
                <Text style={st.note}>
                  {plan.launch
                    ? plan.fixed.launch
                      ? tt("اخترتها أنت.")
                      : tt("أقرب حد للبحر على الخط، وقد لا يكون مرفأ. الأفضل أن تختار المرفأ أو منزلة القوارب التي تستعملها.")
                    : tt("لم نجد حد البحر على الخط. اختر المرفأ أو منزلة القوارب.")}
                </Text>
                <Pressable onPress={() => setPicking("launch")} accessibilityRole="button">
                  <Text style={st.link}>{picking === "launch" ? tt("اضغط على الخريطة عند المرفأ...") : tt("اختر المرفأ على الخريطة")}</Text>
                </Pressable>
              </View>
            )}

            {seaLeg && (
              <>
                <Text style={st.k}>{tt("تخرج للبحر بـ")}</Text>
                <View style={st.chips}>
                  {SEA_CRAFTS.map((c) => (
                    <Chip key={c} on={seaCraft === c} label={CRAFT_NAME[c]} onPress={() => setCraft(c)} />
                  ))}
                </View>
              </>
            )}

            {legs && (
              <View style={{ gap: 4 }}>
                {legs.map((l, i) => (
                  <Text key={i} style={st.v}>
                    {i + 1}. 
                    {l.mode === "car"
                      ? tt("بالسيارة إلى {0}: {1} خطا مستقيما", l.to.name, fmtDistance(l.km))
                      : tt("{0} إلى {1}: {2} ميل بحري باتجاه {3} ({4}°)، نحو {5}", CRAFT_WITH[seaCraft], l.to.name, l.nm.toFixed(1), cardinal(l.deg), Math.round(l.deg), fmtDuration(etaMinutes(l.km, CRUISE_KN[seaCraft]) ?? 0))}
                  </Text>
                ))}
                {legs.some((l) => l.mode === "car") && <Text style={st.note}>{tt("طريق السيارة الفعلي يفتح في خرائط الجوال.")}</Text>}
              </View>
            )}
            {plan.overLand && <Text style={[st.note, { color: C.mid }]}>{tt("الخط المستقيم يمر على يابسة (جزيرة أو جسر). خطط مسارك حولها.")}</Text>}
            {seaLeg && <RouteCard from={seaLeg.from} to={seaLeg.to} />}

            <View style={st.row}>
              <View style={{ flex: 1 }}><Button title={tt("ابدأ الرحلة")} onPress={startTrip} /></View>
              <View style={{ flex: 1 }}><Button title={tt("إلغاء")} kind="ghost" onPress={() => { setPlan(null); setPicking(null); }} /></View>
            </View>
            <Pressable
              onPress={() => router.navigate({ pathname: "/trip", params: { lat: String(plan.dest.lat), lng: String(plan.dest.lng), name: plan.dest.name } })}
              accessibilityRole="link"
            >
              <Text style={st.link}>{tt("أرسل خطة الرحلة لأهلك")}</Text>
            </Pressable>
          </ScrollView>
        </View>
      )}

      <LayersSheet
        visible={layersOpen}
        onClose={() => setLayersOpen(false)}
        state={{ sat: !!sat, satBusy, seamarks, depth, relief: reliefOn, harb, haz }}
        onSet={setLayer}
        onReset={resetLayers}
      />

      {/* ---------- browsing ---------- */}
      {!trip && !plan && !pending && !sel && !harbSel && !hazSel && !saving && (
        <View style={st.sheet}>
          <Text style={st.hint}>{tt("اضغط على أي مكان في الخريطة لتحفظه نقطة أو تخطط رحلة إليه.")}</Text>
          {depth && (
            <View style={{ gap: 4 }}>
              <View style={st.legend}>
                {DEPTH_LEGEND.map(([k, label]) => (
                  <View key={k} style={st.legendItem}>
                    <View style={[st.legendSw, { backgroundColor: DEPTH_COLORS[k] }]} />
                    <Text style={st.legendT}>{label}</Text>
                  </View>
                ))}
              </View>
              <Text style={st.note}>{depthData
                  ? tt("العمق بالمتر من GEBCO 2026، مقصوص على خط الساحل الحالي. الرملي فشت أو ساحل منخفض يظهر عند الجزر. بعيدا عن الساحل تظهر تضاريس القاع العامة من Esri. للإرشاد فقط، وليست خريطة ملاحية.")
                  : depthBusy
                    ? tt("أجهز طبقة الأعماق...")
                    : tt("قرب الخريطة على الساحل لتظهر الأعماق بالمتر، وتحفظ في جوالك أول مرة. حتى ذلك تظهر تضاريس القاع العامة من Esri.")}</Text>
            </View>
          )}
          {loc.me && (
            <View style={st.row}>
              <Pressable style={{ flex: 1 }} onPress={() => setPending({ lat: loc.me!.lat, lng: loc.me!.lng })} accessibilityRole="button">
                <Text style={st.link}>{tt("احفظ موقعي نقطة")}</Text>
              </Pressable>
              <Pressable style={{ flex: 1 }} onPress={sharePosition} accessibilityRole="button">
                <Text style={st.link}>{tt("أرسل موقعي")}</Text>
              </Pressable>
              <Pressable style={{ flex: 1 }} onPress={() => setAnchorPick(true)} accessibilityRole="button">
                <Text style={st.link}>{tt("منبه المرساة")}</Text>
              </Pressable>
            </View>
          )}
          <AreaList
            view={view}
            spots={spots}
            harbours={harb ? harbList : null}
            hazards={haz ? hazList : null}
            onSpot={(s) => { setSelected(s.id); setFocus({ lat: s.lat, lng: s.lng, key: s.id + Date.now() }); }}
            onHarbour={(h) => { setHazSel(null); setHarbSel(h); setFocus({ lat: h.lat, lng: h.lng, key: `h${h.lat},${h.lng},${Date.now()}` }); }}
            onHazard={(h) => { setHarbSel(null); setHazSel(h); setFocus({ lat: h.lat, lng: h.lng, key: `z${h.lat},${h.lng},${Date.now()}` }); }}
          />
          <DataQuality
            view={view}
            depthData={depthData}
            harbours={harb ? harbList : null}
            hazards={haz ? hazList : null}
          />
          <Pressable onPress={() => router.navigate("/spots")} accessibilityRole="link">
            <Text style={st.link}>{tt("إدارة نقاطي (")}{spots.length})</Text>
          </Pressable>
        </View>
      )}

      {!trip && !plan && !saving && pending && (
        <View style={st.sheet}>
          <Text style={st.title}>{tt("نقطة جديدة")}</Text>
          <Text style={st.coords}>{fmtDM(pending)}</Text>
          {!!depthAt(pending) && <Text style={st.v}>{depthAt(pending)}</Text>}
          {!tideModelFor(pending) && <Text style={st.note}>{tt("لا تتوفر أوقات المد لهذه النقطة، وقد تكون على اليابسة. التقييم يعمل في كل مكان.")}</Text>}
          <TextInput style={st.in} placeholder={tt("اسم النقطة (للحفظ)")} placeholderTextColor={C.mute} value={name} onChangeText={setName} />
          <View style={st.kinds} accessibilityRole="radiogroup">
            {([["user", tt("من الشاطئ"), PIN_IMAGES["pin-shore"]], ["boat", tt("قارب"), PIN_IMAGES["pin-boat"]], ["offshore", tt("عرض البحر"), PIN_IMAGES["pin-offshore"]]] as const).map(([k, label, img]) => (
              <Pressable key={k} style={[st.kind, spotKind === k && st.kindOn]} onPress={() => setSpotKind(k)} accessibilityRole="radio" accessibilityState={{ checked: spotKind === k }}>
                <Image source={img} style={{ width: 22, height: 28 }} resizeMode="contain" />
                <Text style={[st.kindT, spotKind === k && { color: C.onAccent }]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {loc.me && <Text style={st.note}>{guidance(loc.me, pending).text} {tt("من موقعك")}</Text>}
          <View style={st.row}>
            <View style={{ flex: 1 }}><Button title={tt("احفظ نقطتي")} onPress={save} /></View>
            <View style={{ flex: 1 }}>
              <Button title={tt("خطط وانطلق")} kind="ghost" onPress={() => openPlan({ ...pending, name: name.trim() || tt("النقطة المحددة") })} />
            </View>
          </View>
          <Pressable onPress={() => setPending(null)} accessibilityRole="button"><Text style={st.link}>{tt("إلغاء")}</Text></Pressable>
          <Text style={st.note}>{tt("الحفظ على جهازك فقط، ولا يراها أحد. ويمكنك الانطلاق إليها دون حفظها.")}</Text>
        </View>
      )}

      {!trip && !plan && !saving && hazSel && !pending && !sel && (
        <View style={st.sheet}>
          <Text style={st.title}>{hazSel.name || hazSel.nameEn || tt(HAZARD_KIND_NAME[hazSel.kind])}</Text>
          <Text style={[st.v, hazSel.info.danger ? { color: C.bad } : null]}>
            {[tt(HAZARD_KIND_NAME[hazSel.kind]), hazSel.info.danger ? tt("خطر على القوارب") : ""].filter(Boolean).join(" · ")}
          </Text>
          {hazSel.info.depth != null && <Text style={st.note}>{tt("العمق فوقه تقريبا {0} م", hazSel.info.depth)}</Text>}
          {!!hazSel.info.level && <Text style={st.note}>{tt(HAZARD_LEVEL_NAME[hazSel.info.level])}</Text>}
          <Text style={st.coords}>{fmtDM(hazSel)}</Text>
          {loc.me && <Text style={st.note}>{guidance(loc.me, hazSel).text} {tt("من موقعك")}</Text>}
          <Button
            title={tt("خطط وانطلق")}
            onPress={() => {
              const h = hazSel;
              setHazSel(null);
              openPlan({ lat: h.lat, lng: h.lng, name: h.name || h.nameEn || tt(HAZARD_KIND_NAME[h.kind]) });
            }}
          />
          <Pressable onPress={() => openNotes(hazSel, hazSel.name || hazSel.nameEn || tt(HAZARD_KIND_NAME[hazSel.kind]))} accessibilityRole="button">
            <Text style={st.link}>
              {harbSum?.notes ? tt("ملاحظات الصيادين ({0})", harbSum.notes) : tt("ملاحظات الصيادين")}
              {harbSum?.rating ? ` · ★ ${harbSum.rating.toFixed(1)}` : ""}
            </Text>
          </Pressable>
          <Pressable onPress={() => setHazSel(null)} accessibilityRole="button"><Text style={st.link}>{tt("إغلاق")}</Text></Pressable>
          <Text style={st.note}>{tt("من OpenStreetMap وليست خريطة ملاحية. قد يكون الموقع غير دقيق أو ناقصا، فخفف السرعة واحذر عند الاقتراب.")}</Text>
        </View>
      )}
      {!trip && !plan && !saving && harbSel && !pending && !sel && (
        <View style={st.sheet}>
          <Text style={st.title}>{harbSel.name || harbSel.nameEn || tt(HARBOUR_KIND_NAME[harbSel.kind])}</Text>
          <Text style={st.v}>{[tt(HARBOUR_KIND_NAME[harbSel.kind]), harbSel.kind !== "f" && harbSel.info.fuel ? tt("يتوفر وقود") : ""].filter(Boolean).join(" · ")}</Text>
          {!!harbSel.nameEn && !!harbSel.name && <Text style={st.note}>{harbSel.nameEn}</Text>}
          <Text style={st.coords}>{fmtDM(harbSel)}</Text>
          {!!harbSel.info.berths && <Text style={st.note}>{tt("عدد المراسي: {0}", harbSel.info.berths)}</Text>}
          {!!harbSel.info.hours && <Text style={st.note}>{tt("أوقات العمل: {0}", harbSel.info.hours)}</Text>}
          {!!harbSel.info.operator && <Text style={st.note}>{tt("الجهة المشغلة: {0}", harbSel.info.operator)}</Text>}
          {loc.me && <Text style={st.note}>{guidance(loc.me, harbSel).text} {tt("من موقعك")}</Text>}
          <View style={st.row}>
            <View style={{ flex: 1 }}>
              <Button title={tt("خطط وانطلق")} onPress={() => { const h = harbSel; setHarbSel(null); openPlan({ lat: h.lat, lng: h.lng, name: h.name || h.nameEn || tt(HARBOUR_KIND_NAME[h.kind]) }); }} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={tt("طريق جوجل")} kind="ghost" onPress={() => Linking.openURL(drivingUrl(harbSel))} />
            </View>
          </View>
          {(!!harbSel.info.phone || !!harbSel.info.web) && (
            <View style={st.row}>
              {!!harbSel.info.phone && (
                <Pressable style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${harbSel.info.phone!.split(/[;,]/)[0].replace(/[^+\d]/g, "")}`)} accessibilityRole="button">
                  <Text style={st.link}>{tt("اتصال")}</Text>
                </Pressable>
              )}
              {!!harbSel.info.web && /^https?:\/\//.test(harbSel.info.web) && (
                <Pressable style={{ flex: 1 }} onPress={() => Linking.openURL(harbSel.info.web!)} accessibilityRole="link">
                  <Text style={st.link}>{tt("الموقع الإلكتروني")}</Text>
                </Pressable>
              )}
            </View>
          )}
          <Pressable
            onPress={() => openNotes(harbSel, harbSel.name || harbSel.nameEn || tt(HARBOUR_KIND_NAME[harbSel.kind]))}
            accessibilityRole="button"
          >
            <Text style={st.link}>
              {harbSum?.notes ? tt("ملاحظات الصيادين ({0})", harbSum.notes) : tt("ملاحظات الصيادين")}
              {harbSum?.rating ? ` · ★ ${harbSum.rating.toFixed(1)}` : ""}
            </Text>
          </Pressable>
          <Pressable onPress={() => setHarbSel(null)} accessibilityRole="button"><Text style={st.link}>{tt("إغلاق")}</Text></Pressable>
          <Text style={st.note}>{tt("المعلومات من OpenStreetMap وقد تكون ناقصة أو قديمة. تأكد من توفر الوقود والخدمات قبل الذهاب.")}</Text>
        </View>
      )}
      {!trip && !plan && !saving && sel && !pending && (
        <View style={st.sheet}>
          <Text style={st.title}>{sel.name}</Text>
          <Text style={st.coords}>{fmtDM(sel)}</Text>
          {!!depthAt(sel) && <Text style={st.v}>{depthAt(sel)}</Text>}
          {loc.me && <Text style={st.note}>{guidance(loc.me, sel).text} {tt("من موقعك")}</Text>}
          <Button title={tt("خطط وانطلق")} onPress={() => openPlan({ lat: sel.lat, lng: sel.lng, name: sel.name, spotId: sel.id })} />
          <View style={st.row}>
            <View style={{ flex: 1 }}>
              <Button title={tt("تقييم الصيد هنا")} kind="ghost" onPress={() => { choose(sel); router.navigate("/"); }} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title={tt("المد هنا")} kind="ghost" onPress={() => { choose(sel); router.navigate("/tide"); }} />
            </View>
          </View>
          <Pressable onPress={() => setSelected(undefined)} accessibilityRole="button"><Text style={st.link}>{tt("إغلاق")}</Text></Pressable>
        </View>
      )}
    </View>
  );
}

function Stat({ k, v, warn }: { k: string; v: string; warn?: boolean }) {
  return (
    <View style={st.stat}>
      <Text style={st.statK}>{k}</Text>
      <Text style={[st.statV, warn && { color: C.mid }]} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
    </View>
  );
}

function Pill({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[st.pill, on && st.pillOn]} accessibilityRole="switch" accessibilityState={{ checked: on }}>
      <Text style={[st.pillT, on && { color: C.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

function Chip({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[st.chip, on && st.chipOn]} accessibilityState={{ selected: on }}>
      <Text style={[st.chipT, on && { color: C.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

function Ground({ label, value, onChange }: { label: string; value: boolean | null; onChange: (land: boolean) => void }) {
  return (
    <View style={st.ground}>
      <Text style={st.gk}>{label}</Text>
      <Chip on={value === true} label={tt("يابسة")} onPress={() => onChange(true)} />
      <Chip on={value === false} label={tt("بحر")} onPress={() => onChange(false)} />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  top: { position: "absolute", start: 0, end: 0 },
  satMsg: { position: "absolute", start: 12, end: 12, backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 14, padding: 10 },
  satMsgT: { color: C.text, fontFamily: F.reg, fontSize: 13, lineHeight: 22, textAlign: "left" },
  credit: { position: "absolute", start: 12, end: 12, flexDirection: "row", alignItems: "center", gap: 6 },
  creditT: { color: "#fff", fontSize: 10, textShadowColor: "#000", textShadowRadius: 3, flexShrink: 1, textAlign: "left" },
  google: { color: "#fff", fontSize: 13, fontWeight: "700", textShadowColor: "#000", textShadowRadius: 3 },
  search: { position: "absolute", start: 12, end: 12, zIndex: 5, elevation: 5 },
  tools: { flexDirection: "row", gap: 8, paddingHorizontal: 12 },
  kinds: { flexDirection: "row", gap: 8 },
  kind: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 7, borderRadius: 14, backgroundColor: C.cardHi, borderWidth: 1, borderColor: C.line },
  kindOn: { backgroundColor: C.accent, borderColor: C.accent },
  kindT: { color: C.text, fontFamily: F.semi, fontSize: 12 },
  layersBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12 },
  badge: { minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.accent, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  badgeT: { color: C.onAccent, fontFamily: F.bold, fontSize: 11 },
  pill: { backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12 },
  pillOn: { backgroundColor: C.accent, borderColor: C.accent },
  pillT: { color: C.text, fontFamily: F.semi, fontSize: 13 },
  mob: { position: "absolute", end: 12, backgroundColor: C.bad, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12, alignItems: "center" },
  mobT: { color: "#fff", fontFamily: F.bold, fontSize: 16 },
  mobS: { color: "#fff", fontFamily: F.reg, fontSize: 10 },
  toast: { position: "absolute", start: 12, end: 12, backgroundColor: C.card, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: C.line },
  toastT: { color: C.text, fontFamily: F.reg, fontSize: 13, textAlign: "left" },
  sheet: {
    position: "absolute", start: 12, end: 12, bottom: 12, backgroundColor: C.card, borderRadius: 18,
    borderWidth: 1, borderColor: C.line, padding: 16, gap: 8,
  },
  banner: {
    position: "absolute", start: 12, end: 12, flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 22,
    backgroundColor: C.overlay, borderWidth: 1, borderColor: C.overlayLine,
  },
  turn: { width: 56, height: 56, borderRadius: 28, backgroundColor: "rgba(217,179,108,0.12)", alignItems: "center", justifyContent: "center" },
  bannerBig: { color: C.text, fontFamily: F.display, fontSize: 30, lineHeight: 42, textAlign: "left" },
  bannerT: { color: C.accentHi, fontFamily: F.semi, fontSize: 14, textAlign: "left" },
  dock: {
    position: "absolute", start: 0, end: 0, bottom: 0, backgroundColor: C.overlay, borderTopLeftRadius: 26, borderTopRightRadius: 26,
    borderTopWidth: 1, borderColor: C.line, padding: 14, paddingBottom: 28, gap: 8,
  },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, backgroundColor: C.card, borderRadius: 14, paddingVertical: 8, alignItems: "center" },
  statK: { color: C.mute, fontFamily: F.reg, fontSize: 11 },
  statV: { color: C.text, fontFamily: F.bold, fontSize: 15 },
  legend: { flexDirection: "row", direction: "ltr", gap: 2 },
  legendItem: { flex: 1, alignItems: "center", gap: 2 },
  legendSw: { height: 10, alignSelf: "stretch", borderRadius: 2 },
  legendT: { color: C.mute, fontFamily: F.reg, fontSize: 9 },
  anchorBox: {
    position: "absolute", start: 12, end: 12, backgroundColor: C.overlay, borderRadius: 18, borderWidth: 1,
    borderColor: C.overlayLine, padding: 14, gap: 6,
  },
  anchorAlarm: { backgroundColor: C.bad, borderColor: "#fff" },
  hint: { color: C.text, fontFamily: F.reg, fontSize: 15, textAlign: "left" },
  ask: { color: C.mid, fontFamily: F.bold, fontSize: 14, textAlign: "left" },
  link: { color: C.accent, fontFamily: F.semi, fontSize: 14, textAlign: "left" },
  title: { color: C.text, fontFamily: F.bold, fontSize: 18, textAlign: "left" },
  step: { color: C.accent, fontFamily: F.bold, fontSize: 12, textAlign: "left" },
  big: { color: C.text, fontFamily: F.bold, fontSize: 22, textAlign: "left" },
  coords: { color: C.mute, fontFamily: F.reg, fontSize: 13, textAlign: "left", writingDirection: "ltr" },
  note: { color: C.mute, fontFamily: F.reg, fontSize: 13, textAlign: "left", lineHeight: 19 },
  k: { color: C.mute, fontFamily: F.reg, fontSize: 13, textAlign: "left" },
  v: { color: C.text, fontFamily: F.reg, fontSize: 14, textAlign: "left", lineHeight: 21 },
  box: { backgroundColor: C.bg, borderRadius: 12, padding: 10, gap: 4 },
  in: { backgroundColor: C.bg, color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontFamily: F.reg, fontSize: 15, textAlign: IS_RTL ? "right" : "left" },
  row: { flexDirection: "row", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { backgroundColor: C.cardHi, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line },
  chipOn: { backgroundColor: C.accent, borderColor: C.accent },
  chipT: { color: C.text, fontFamily: F.semi, fontSize: 13 },
  ground: { flexDirection: "row", alignItems: "center", gap: 6 },
  gk: { color: C.text, fontFamily: F.reg, fontSize: 14, width: 56, textAlign: "left" },
});
