// "Export my data": everything the app keeps about the angler, in one readable JSON file.
// Photos stay as file references (they are already in his gallery or the app folder).
import { checklistStore, gearStore, spotsStore, tideCalStore, tracksStore, tripsStore } from "../lib/local";
import { supabase } from "../lib/supabase";

export async function collectMyData(): Promise<string> {
  const [spots, trips, tracks, tideCal, gear, checklist] = await Promise.all([
    spotsStore.all(), tripsStore.all(), tracksStore.all(), tideCalStore.all(), gearStore.get(), checklistStore.get(),
  ]);
  let account: { email?: string | null; created?: string } | null = null;
  let notes: unknown[] = [];
  try {
    const { data: u } = await supabase.auth.getUser();
    if (u.user) {
      account = { email: u.user.email ?? null, created: u.user.created_at };
      const { data } = await supabase.from("place_notes").select("place_key,rating,tags,body,lang,created_at,hidden").eq("author", u.user.id);
      notes = data ?? [];
    }
  } catch {
    /* offline: the file still has everything on the phone */
  }
  return JSON.stringify(
    { app: "anglerfolk", v: 1, exportedAt: new Date().toISOString(), account, spots, trips, tracks, tideCalibrations: tideCal, gear, checklist, notes },
    null,
    1,
  );
}
