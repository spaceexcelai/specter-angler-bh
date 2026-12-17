// The place every screen is looking at: one of the angler's spots, or the default.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { trackOpen } from "../lib/telemetry";
import { spotsStore, tideCalStore, type Spot } from "../lib/local";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Craft } from "../core/safety";
import { countryById, type Country, type CountryId } from "../core/countries";

type Place = { name: string; lat: number; lng: number; spotId?: string; tideOffsetMin: number };

type Ctx = {
  place: Place;
  spots: Spot[];
  choose: (s: Spot | null) => void;
  reloadSpots: () => Promise<void>;
  craft: Craft;
  setCraft: (c: Craft) => void;
  country: Country;
  setCountry: (id: CountryId) => void;
  /** null while reading the device; false until the welcome screen is done. */
  onboarded: boolean | null;
  finishWelcome: () => void;
};

const PlaceCtx = createContext<Ctx | null>(null);

export function PlaceProvider({ children }: { children: ReactNode }) {
  const [spots, setSpots] = useState<Spot[]>([]);
  const [country, setCountryState] = useState<Country>(countryById("bh"));
  const home = (c: Country): Place => ({ name: c.name, lat: c.lat, lng: c.lng, tideOffsetMin: 0 });
  const [place, setPlace] = useState<Place>(home(countryById("bh")));
  useEffect(() => {
    AsyncStorage.getItem("sa.country").then((id) => {
      if (!id) return;
      const c = countryById(id);
      setCountryState(c);
      trackOpen(c.id);
      setPlace((p) => (p.spotId ? p : home(c)));
    });
  }, []);
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  useEffect(() => {
    AsyncStorage.getItem("sa.onboarded").then((v) => setOnboarded(v === "1"));
  }, []);
  const finishWelcome = useCallback(() => {
    setOnboarded(true);
    AsyncStorage.setItem("sa.onboarded", "1");
  }, []);
  const setCountry = useCallback((id: CountryId) => {
    const c = countryById(id);
    setCountryState(c);
    AsyncStorage.setItem("sa.country", id);
    setPlace((p) => (p.spotId ? p : home(c)));
  }, []);

  const reloadSpots = useCallback(async () => setSpots(await spotsStore.all()), []);

  // How the angler goes out (shore, boat, jet ski, kayak): remembered on the device.
  const [craft, setCraftState] = useState<Craft>("shore");
  useEffect(() => {
    AsyncStorage.getItem("sa.craft").then((c) => {
      if (c === "shore" || c === "boat" || c === "yacht" || c === "jetski" || c === "kayak") setCraftState(c);
    });
  }, []);
  const setCraft = useCallback((c: Craft) => {
    setCraftState(c);
    AsyncStorage.setItem("sa.craft", c);
  }, []);
  useEffect(() => {
    reloadSpots();
  }, [reloadSpots]);

  const choose = useCallback((s: Spot | null) => {
    if (!s) return setPlace(home(country));
    tideCalStore.offsetAt(s.lat, s.lng).then((off) =>
      setPlace({ name: s.name, lat: s.lat, lng: s.lng, spotId: s.id, tideOffsetMin: off }),
    );
  }, [country]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(
    () => ({ place, spots, choose, reloadSpots, craft, setCraft, country, setCountry, onboarded, finishWelcome }),
    [place, spots, choose, reloadSpots, craft, setCraft, country, setCountry, onboarded, finishWelcome],
  );
  return <PlaceCtx.Provider value={value}>{children}</PlaceCtx.Provider>;
}

export function usePlace() {
  const c = useContext(PlaceCtx);
  if (!c) throw new Error("usePlace outside PlaceProvider");
  return c;
}
