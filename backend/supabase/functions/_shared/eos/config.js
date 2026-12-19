// Đọc cấu hình từ biến môi trường (Deno.env.get hoặc process.env). Không có giá trị bí mật mặc định.
import { createApp } from './app.js';
import { createVerifier } from './auth.js';
import { createDb } from './db.js';
import { limitsFromEnv } from './ratelimit.js';

export function buildFromEnv(get, { log, fetchImpl } = {}) {
  const supabaseUrl = (get('EOS_SUPABASE_URL') || get('SUPABASE_URL') || '').replace(/\/$/, '');
  if (!supabaseUrl) throw new Error('Thiếu SUPABASE_URL');
  const dbUrl = get('EOS_DB_URL');
  if (!dbUrl) throw new Error('Thiếu EOS_DB_URL (chuỗi kết nối vai trò eos_api)');
  const issuer = get('EOS_JWT_ISSUER') || `${supabaseUrl}/auth/v1`;
  const verify = createVerifier({
    issuer,
    // EOS_JWKS_JSON: JWKS ghim sẵn (tài liệu signing-keys: khi backend không gọi được endpoint, hoặc cần thu hồi khoá ngay).
    jwks: get('EOS_JWKS_JSON') ? JSON.parse(get('EOS_JWKS_JSON')) : undefined,
    jwksUrl: get('EOS_JWKS_JSON') ? undefined : get('EOS_JWKS_URL') || `${supabaseUrl}/auth/v1/.well-known/jwks.json`,
    hs256Secret: get('EOS_JWT_HS256_SECRET') || undefined,
  });
  const db = createDb({ connectionString: dbUrl, caCert: get('EOS_DB_CA_CERT') || undefined, max: Number(get('EOS_DB_POOL_MAX')) || 3, statementTimeoutMs: Number(get('EOS_STATEMENT_TIMEOUT_MS')) || 15000 });
  const enabled = get('EOS_ENABLE_ACCOUNT_DELETION') === '1';
  const serviceKey = enabled ? get('EOS_SERVICE_ROLE_KEY') || get('SUPABASE_SERVICE_ROLE_KEY') : undefined;
  const app = createApp({
    config: {
      allowedOrigins: (get('EOS_ALLOWED_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean),
      limits: limitsFromEnv(get),
      accountDeletion: { enabled: Boolean(enabled && serviceKey), supabaseUrl, serviceKey },
      ipLimit: { limit: Number(get('EOS_RATE_IP_LIMIT')) || 600, windowMs: 60_000 },
      clientIpSource: get('EOS_CLIENT_IP_SOURCE') || undefined,
      trustedProxyHops: get('EOS_TRUSTED_PROXY_HOPS') || undefined,
    },
    db, verify, log, fetchImpl,
  });
  return { app, db };
}
