// HTTP của eos-notify: POST /run (chỉ lịch chạy, cần khoá) · POST /unsubscribe (mã ký, chỉ có quyền TẮT) · GET /health.
// Không có route nào nhận địa chỉ email. Log không có email, user_id, mã hay thông điệp lỗi gốc.
import { createDb } from '../eos/db.js';
import { createRunner, MODES } from './run.js';
import { createSmtp, smtpConfig } from './smtp.js';

export const VERSION = '0.1.0';
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const TOKEN_TTL_MS = 90 * 86400000;
const KINDS = ['study', 'review', 'weekly', 'test'];

async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
// So hai chuỗi qua HMAC: thời gian so không phụ thuộc vị trí ký tự sai đầu tiên.
async function same(key, a, b) {
  const [x, y] = await Promise.all([hmac(key, `cmp:${a}`), hmac(key, `cmp:${b}`)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

export async function signUnsubscribe(key, userId, kinds, now = Date.now()) {
  const body = `${userId}.${kinds.join('-')}.${(now + TOKEN_TTL_MS).toString(36)}`;
  return `${body}.${await hmac(key, `unsub:${body}`)}`;
}
export async function readUnsubscribe(key, token, now = Date.now()) {
  const m = /^([0-9a-f-]{36})\.([a-z-]{1,40})\.([0-9a-z]{6,12})\.([A-Za-z0-9_-]{43})$/.exec(token || '');
  if (!m || !(await same(key, m[4], await hmac(key, `unsub:${m[1]}.${m[2]}.${m[3]}`)))) return null;
  const kinds = m[2].split('-');
  return parseInt(m[3], 36) > now && kinds.every((k) => KINDS.includes(k)) ? { userId: m[1], kinds } : null;
}

const reply = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: {
  'Content-Type': `${typeof body === 'string' ? 'text/plain' : 'application/json'}; charset=utf-8`, 'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });

export function createNotifyApp({ run, db, mode, triggerKey, linkKey, log = defaultLog }) {
  return { async handle(req) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/functions\/v1(?=\/)/, '').replace(/^\/eos-notify(?=\/|$)/, '') || '/';
    try {
      if (path === '/health' && req.method === 'GET') return reply(200, { status: 'ok', service: 'eos-notify', version: VERSION, mode });
      if (path === '/run') {
        if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
        if (!(await same(triggerKey, req.headers.get('x-eos-notify-key') || '', triggerKey))) return reply(401, { error: 'auth_required' });
        const r = await run();
        log({ event: 'run', ...r });
        return reply(200, r);
      }
      if (path === '/unsubscribe') {
        // Bộ quét thư tự mở link bằng GET, nên GET không đổi gì. Trình đọc thư gửi POST khi người dùng bấm "Huỷ đăng ký" (RFC 8058).
        if (req.method === 'GET') return reply(200, 'Chưa có gì thay đổi. Để tắt thư, bấm "Huỷ đăng ký" cạnh tên người gửi trong hộp thư, hoặc mở trang Thông báo trong ENGLISH OS.');
        if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
        const t = await readUnsubscribe(linkKey, url.searchParams.get('t'));
        if (!t) return reply(400, 'Link không hợp lệ hoặc đã hết hạn. Hãy tắt thư ở trang Thông báo trong ENGLISH OS.');
        await db.pool.query('select eos.notify_unsubscribe($1, $2)', [t.userId, t.kinds]);
        log({ event: 'unsubscribe', kinds: t.kinds });
        return reply(200, 'Đã tắt loại thư này.');
      }
      return reply(404, { error: 'not_found' });
    } catch (e) {
      log({ event: 'error', path, code: /^[0-9A-Z]{5}$/.test(e?.code || '') ? e.code : 'internal' });
      return reply(500, { error: 'internal_error' });
    }
  } };
}

function defaultLog(entry) { console.log(JSON.stringify({ t: new Date().toISOString(), svc: 'eos-notify', ...entry })); }

/** Thiếu EOS_NOTIFY_MODE = off. Cấu hình live thiếu bất cứ thứ gì thì KHÔNG khởi động, không âm thầm chạy nửa vời. */
export function buildNotifyFromEnv(get, { log } = {}) {
  const mode = get('EOS_NOTIFY_MODE') || 'off';
  if (!MODES.includes(mode)) throw new Error('notify: EOS_NOTIFY_MODE phải là off, dry-run hoặc live');
  const need = (k, min = 1) => { const v = get(k) || ''; if (v.length < min) throw new Error(`notify: thiếu hoặc quá ngắn ${k}`); return v; };
  const triggerKey = need('EOS_NOTIFY_TRIGGER_KEY', 32), linkKey = need('EOS_NOTIFY_LINK_KEY', 32);
  if (triggerKey === linkKey) throw new Error('notify: hai khoá TRIGGER và LINK phải khác nhau');
  const db = createDb({ connectionString: need('EOS_NOTIFY_DB_URL'), caCert: get('EOS_DB_CA_CERT') || undefined, max: 2 });
  let send, from, allowUsers = [];
  if (mode === 'live') {
    allowUsers = need('EOS_NOTIFY_ALLOW_USERS').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!allowUsers.every((u) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(u))) throw new Error('notify: EOS_NOTIFY_ALLOW_USERS phải là danh sách user_id');
    send = createSmtp(smtpConfig({ host: get('EOS_NOTIFY_SMTP_HOST'), port: get('EOS_NOTIFY_SMTP_PORT') || 465, user: get('EOS_NOTIFY_SMTP_USER'), pass: get('EOS_NOTIFY_SMTP_PASS'),
      ca: get('EOS_NOTIFY_SMTP_CA_CERT') || undefined }));   // CA chỉ dùng cho máy chủ thử ở loopback
    from = get('EOS_NOTIFY_FROM') || need('EOS_NOTIFY_SMTP_USER');
  }
  const base = (get('EOS_SUPABASE_URL') || get('SUPABASE_URL') || '').replace(/\/$/, '');
  const say = log || defaultLog;
  const run = createRunner({ db, mode, send, from, allowUsers, log: say, appUrl: get('EOS_NOTIFY_APP_URL') || 'http://localhost:8787/v4.1',
    unsubscribeUrl: async (u, kinds) => (base ? `${base}/functions/v1/eos-notify/unsubscribe?t=${await signUnsubscribe(linkKey, u, kinds)}` : null) });
  return { app: createNotifyApp({ run, db, mode, triggerKey, linkKey, log: say }), run, db };
}
