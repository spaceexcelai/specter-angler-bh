// Anonymous usage counts and error reports. A random install id made on the phone, never linked
// to the account, no location. Fire and forget: nothing here may slow or break the app.
import { Platform } from "react-native";
import * as Updates from "expo-updates";
import { getSync, setSync } from "./kv";
import { LANG } from "../i18n";

export type EventName = "open" | "trip_logged" | "spot_saved" | "offline_saved" | "note_posted" | "export";

const uuid = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 3) | 8).toString(16);
  });

function install(): string {
  let id = getSync("tm.install");
  if (!id) {
    id = uuid();
    setSync("tm.install", id);
  }
  return id;
}

const version = () => `${Updates.runtimeVersion ?? "dev"}${Updates.updateId ? "+" + Updates.updateId.slice(0, 8) : ""}`.slice(0, 40);
const platform = () => (Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web");
const ON = () => !__DEV__;

async function insert(table: string, row: Record<string, unknown>) {
  if (!ON()) return;
  try {
    const { supabase } = await import("./supabase");
    await supabase.from(table).insert(row);
  } catch {
    /* offline or blocked: drop it */
  }
}

export function track(name: EventName) {
  const country = getSync("tm.country") ?? null;
  void insert("client_events", { install: install(), name, platform: platform(), version: version(), lang: LANG, country });
}

/** "open" once a day per phone, which is all daily and weekly active counts need. */
export function trackOpen(country: string) {
  setSync("tm.country", country.slice(0, 4));
  const day = new Date().toISOString().slice(0, 10);
  if (getSync("tm.openDay") === day) return;
  setSync("tm.openDay", day);
  track("open");
}

let sent = 0;
export function reportError(err: unknown, where?: string, fatal = false) {
  if (sent++ > 20) return; // one bad screen must not send hundreds
  const e = err instanceof Error ? err : new Error(String(err));
  void insert("client_errors", {
    install: install(),
    message: (e.message || e.name || "error").slice(0, 500),
    stack: (e.stack ?? "").slice(0, 4000),
    screen: where?.slice(0, 80) ?? null,
    fatal,
    platform: platform(),
    version: version(),
  });
}

/** Catch crashes that escape React: the native global handler, or the browser's. */
export function installErrorHandlers() {
  const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler(): (e: unknown, f?: boolean) => void; setGlobalHandler(h: (e: unknown, f?: boolean) => void): void } };
  if (g.ErrorUtils) {
    const prev = g.ErrorUtils.getGlobalHandler();
    g.ErrorUtils.setGlobalHandler((e, fatal) => {
      reportError(e, "global", !!fatal);
      prev(e, fatal);
    });
  } else if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("error", (ev) => reportError(ev.error ?? ev.message, "window"));
    window.addEventListener("unhandledrejection", (ev) => reportError(ev.reason, "promise"));
  }
}
