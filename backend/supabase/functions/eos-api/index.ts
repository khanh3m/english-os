// Supabase Edge Function `eos-api` — entry cho Deno (edge-runtime). Toàn bộ logic ở ../_shared/eos (JS dùng chung với Node).
// Deploy: supabase functions deploy eos-api --no-verify-jwt  (JWT được xác minh trong hàm — ADR-0002 §2)
import { buildFromEnv } from '../_shared/eos/config.js';

const { app } = buildFromEnv((k: string) => Deno.env.get(k));

Deno.serve((req: Request) => app.handle(req));
