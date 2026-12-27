-- EM1 — lịch gọi eos-notify mỗi 15 phút. CHỈ chạy trong SQL Editor sau khi PO duyệt EM1, 0018 đã áp và hàm đã deploy ở dry-run.
-- Trước đó tạo hai mục trong Vault (Dashboard → Integrations → Vault), không viết giá trị vào file này:
--   eos_notify_url  = https://<mã dự án>.supabase.co/functions/v1/eos-notify/run
--   eos_notify_key  = đúng giá trị secret EOS_NOTIFY_TRIGGER_KEY
-- Tắt lịch: select cron.unschedule('eos-notify');
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('eos-notify', '*/15 * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'eos_notify_url'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-eos-notify-key', (select decrypted_secret from vault.decrypted_secrets where name = 'eos_notify_key')),
    body := '{}'::jsonb, timeout_milliseconds := 120000)
$job$);
