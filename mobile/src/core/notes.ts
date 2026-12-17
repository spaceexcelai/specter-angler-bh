// Community notes on public places (marinas, marine fuel, slipways, harbours), kept in Supabase
// (table place_notes, migration 0003). Reading needs no account; writing, deleting and reporting
// need one. Private spots never get a key here, so they are never shared.

export const NOTE_TAGS = ["fuel_ok", "fuel_none", "open", "closed", "crowded", "good_fishing", "ramp_ok", "hazard", "facilities"] as const;
export type NoteTag = (typeof NOTE_TAGS)[number];
export const NOTE_TAG_NAME: Record<NoteTag, string> = {
  fuel_ok: "الوقود متوفر",
  fuel_none: "لا يوجد وقود",
  open: "مفتوح",
  closed: "مغلق",
  crowded: "مزدحم",
  good_fishing: "صيد جيد قريب",
  ramp_ok: "المنزل صالح للقوارب",
  hazard: "خطر أو عائق",
  facilities: "خدمات ومرافق",
};
export const REPORT_REASONS = ["wrong", "offensive", "spam", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_NAME: Record<ReportReason, string> = {
  wrong: "معلومة خاطئة",
  offensive: "مسيء",
  spam: "إعلان أو رسائل مزعجة",
  other: "سبب آخر",
};
export const NOTE_MIN = 3;
export const NOTE_MAX = 500;

export type PlaceNote = {
  id: string;
  author: string;
  rating: number | null;
  tags: NoteTag[];
  body: string;
  lang: string | null;
  createdAt: number;
};
export type NoteSummary = { notes: number; rating: number | null };

/** Stable key for a public place: same OSM point, same key (about 11 m of rounding). */
export const placeKey = (h: { kind: string; lat: number; lng: number }) => `osm:${h.kind}:${h.lat.toFixed(4)},${h.lng.toFixed(4)}`;

/** What the server will accept, checked before sending so the angler sees why at once. */
export function checkNote(body: string, rating: number | null, tags: string[]): string | null {
  const n = body.trim().length;
  if (n < NOTE_MIN) return "اكتب ملاحظة من 3 أحرف على الأقل";
  if (n > NOTE_MAX) return "الملاحظة أطول من 500 حرف";
  if (rating != null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) return "التقييم من 1 إلى 5";
  if (tags.length > 5) return "اختر 5 وسوم على الأكثر";
  if (tags.some((t) => !(NOTE_TAGS as readonly string[]).includes(t))) return "وسم غير معروف";
  return null;
}

type Row = { id: string; author: string; rating: number | null; tags: string[] | null; body: string; lang: string | null; created_at: string };
export const fromRow = (r: Row): PlaceNote => ({
  id: r.id,
  author: r.author,
  rating: r.rating,
  tags: (r.tags ?? []).filter((t): t is NoteTag => (NOTE_TAGS as readonly string[]).includes(t)),
  body: r.body,
  lang: r.lang,
  createdAt: Date.parse(r.created_at),
});

// The Supabase client is loaded only when notes are used, so the map does not pull it in at start.
const db = async () => (await import("../lib/supabase")).supabase;

export async function fetchNotes(key: string, blocked: ReadonlySet<string> = new Set()): Promise<PlaceNote[]> {
  const { data, error } = await (await db())
    .from("place_notes")
    .select("id,author,rating,tags,body,lang,created_at")
    .eq("place_key", key)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return ((data ?? []) as Row[]).map(fromRow).filter((n) => !blocked.has(n.author));
}

export async function fetchSummary(key: string): Promise<NoteSummary | null> {
  const { data, error } = await (await db()).from("place_note_summary").select("notes,rating").eq("place_key", key).maybeSingle();
  if (error || !data) return null;
  return { notes: Number(data.notes) || 0, rating: data.rating == null ? null : Number(data.rating) };
}

export async function myId(): Promise<string | null> {
  const { data } = await (await db()).auth.getSession();
  return data.session?.user.id ?? null;
}

export async function addNote(p: { key: string; lat: number; lng: number; body: string; rating: number | null; tags: NoteTag[]; lang: string }) {
  const bad = checkNote(p.body, p.rating, p.tags);
  if (bad) throw new Error(bad);
  const { error } = await (await db()).from("place_notes").insert({
    place_key: p.key,
    geom: `SRID=4326;POINT(${p.lng} ${p.lat})`,
    body: p.body.trim(),
    rating: p.rating,
    tags: p.tags,
    lang: p.lang.slice(0, 8),
  });
  if (error) throw new Error(/too many/i.test(error.message) ? "وصلت إلى حد 20 ملاحظة في اليوم" : error.message);
  void import("../lib/telemetry").then((m) => m.track("note_posted")).catch(() => {});
}

export async function deleteNote(id: string) {
  const { error } = await (await db()).from("place_notes").delete().eq("id", id);
  if (error) throw error;
}

export async function reportNote(id: string, reason: ReportReason) {
  const { error } = await (await db()).from("place_note_reports").insert({ note_id: id, reason });
  // Reporting the same note twice is not an error for the angler.
  if (error && !/duplicate|23505/i.test(`${error.code} ${error.message}`)) throw error;
}
