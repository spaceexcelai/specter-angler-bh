-- Explicit table grants. Projects that do not expose new tables to the API automatically left
-- place_notes (0003) and the client logs (0004) unreadable from the app. Row level security still
-- decides which rows each user can touch; these grants only open the doors RLS then guards.
grant select on public.place_notes to anon, authenticated;
grant insert, delete on public.place_notes to authenticated;
grant insert on public.place_note_reports to authenticated;
grant select on public.place_note_summary to anon, authenticated;
grant insert on public.client_events, public.client_errors to anon, authenticated;
