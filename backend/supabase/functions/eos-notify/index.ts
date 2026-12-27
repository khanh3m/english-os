// Supabase Edge Function `eos-notify` — email thông báo. Tách khỏi eos-api để khoá gửi thư không nằm chung chỗ với API công khai.
// Mặc định EOS_NOTIFY_MODE=off. Thiết kế: docs/mvp/EMAIL_NOTIFICATION_PLAN.md
import { buildNotifyFromEnv } from '../_shared/notify/app.js';

const { app } = buildNotifyFromEnv((k: string) => Deno.env.get(k));

Deno.serve((req: Request) => app.handle(req));
