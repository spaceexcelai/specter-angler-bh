create or replace function public.notify_report() returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare k text; to_addr text; n record; why text; cnt int; lat float8; lng float8; html text; txt text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key';
  select decrypted_secret into to_addr from vault.decrypted_secrets where name = 'moderation_email';
  if k is null or to_addr is null then return new; end if;
  select * into n from public.place_notes where id = new.note_id;
  if n.id is null then return new; end if;
  select count(*) into cnt from public.place_note_reports where note_id = new.note_id;
  lat := st_y(n.geom::geometry); lng := st_x(n.geom::geometry);
  why := case new.reason when 'wrong' then 'معلومة خاطئة' when 'offensive' then 'محتوى مسيء'
                         when 'spam' then 'إعلان أو إزعاج' else 'سبب آخر' end;
  html := format(
    '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.8">'
    '<h2 style="margin:0 0 12px">بلاغ جديد على ملاحظة</h2>'
    '<p><b>السبب:</b> %s<br><b>عدد البلاغات عليها:</b> %s من 3 (تختفي تلقائيا عند 3)<br><b>حالتها:</b> %s</p>'
    '<p style="background:#f3f0e8;padding:10px;border-radius:8px">%s</p>'
    '<p><a href="https://maps.google.com/?q=%s,%s">موقع المكان على الخريطة</a></p>'
    '<p><b>للمراجعة والقرار</b> افتح <a href="https://supabase.com/dashboard/project/mnphskjkudefjinosewk/sql/new">محرر SQL</a> والصق أحد السطرين:</p>'
    '<p dir="ltr" style="font-family:monospace;font-size:13px;background:#eee;padding:8px;border-radius:6px">'
    '-- حذف الملاحظة:<br>delete from place_notes where id = ''%s'';<br><br>'
    '-- إعادة إظهارها:<br>update place_notes set hidden = false, reports = 0 where id = ''%s'';</p></div>',
    why, cnt, case when n.hidden then 'مخفية' else 'ظاهرة' end,
    replace(replace(n.body, '<', '&lt;'), '>', '&gt;'),
    round(lat::numeric, 5), round(lng::numeric, 5), n.id, n.id);
  txt := format(E'بلاغ جديد على ملاحظة\nالسبب: %s\nعدد البلاغات: %s من 3\nالنص: %s\n\nحذف: delete from place_notes where id = ''%s'';\nإظهار: update place_notes set hidden = false, reports = 0 where id = ''%s'';',
    why, cnt, n.body, n.id, n.id);
  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', 'ANGLERFOLK <reports@spaceexcelai.com>', 'to', to_addr,
      'subject', 'بلاغ على ملاحظة: ' || why, 'html', html, 'text', txt)
  );
  return new;
exception when others then
  return new;
end $$;
