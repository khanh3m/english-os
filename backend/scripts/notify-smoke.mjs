// Smoke: chạy ĐÚNG mã eos-notify trong supabase/edge-runtime (Deno), gửi qua SMTP giả có TLS thật trên cổng 465 cục bộ. Không gửi ra ngoài.
// Yêu cầu: container Postgres ở 54322, openssl, quyền mở cổng 465. Dữ liệu tổng hợp trong database eos_notify_smoke.
import { spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';
import { notifyDb, makeUser, addDue, readMail } from '../tests/notify-helpers.js';
import { signUnsubscribe } from '../supabase/functions/_shared/notify/app.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), NAME = 'eos-notify-smoke', PORT = 9011, IMAGE = 'supabase/edge-runtime:v1.82.0';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-notify-')), sh = (...a) => execFileSync('openssl', a, { cwd: tmp, stdio: 'pipe' });
const out = [], check = (name, pass) => { out.push({ name, pass: Boolean(pass) }); };
let d, srv; const mails = [], auths = [];
try {
  sh('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.crt', '-days', '2', '-subj', '/CN=eos test ca');
  sh('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 's.key', '-out', 's.csr', '-subj', '/CN=localhost');
  fs.writeFileSync(path.join(tmp, 'ext'), 'subjectAltName=DNS:localhost\n');
  sh('x509', '-req', '-in', 's.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 's.crt', '-days', '2', '-extfile', 'ext');
  srv = tls.createServer({ key: fs.readFileSync(path.join(tmp, 's.key')), cert: fs.readFileSync(path.join(tmp, 's.crt')) }, (s) => {
    let buf = '', data = null, to; const w = (x) => s.write(x + '\r\n'); w('220 sink'); s.on('error', () => {});
    s.on('data', (c) => { buf += c; for (let i; (i = buf.indexOf('\r\n')) >= 0;) { const l = buf.slice(0, i); buf = buf.slice(i + 2);
      if (data !== null) { if (l === '.') { mails.push({ to, raw: data }); data = null; w('250 OK'); } else data += l + '\r\n'; continue; }
      if (/^EHLO/.test(l)) s.write('250-sink\r\n250 AUTH PLAIN\r\n'); else if (/^AUTH/.test(l)) { auths.push(l); w('235 ok'); } else if (/^RCPT/.test(l)) { to = /<(.+?)>/.exec(l)[1]; w('250 OK'); } else if (l === 'DATA') { data = ''; w('354 go'); } else if (l === 'QUIT') { w('221 bye'); s.end(); } else w('250 OK'); } });
  });
  await new Promise((r, j) => { srv.once('error', j); srv.listen(465, '127.0.0.1', r); });
  d = await notifyDb('eos_notify_smoke');
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }).format(new Date());
  const u = await makeUser(d, { prefs: { study_time: hm, review_time: hm, weekly_on: false, quiet_start: '00:00', quiet_end: '00:00' } }); await addDue(d, u, 2);
  const bundle = [process.env.SSL_CERT_FILE, path.join(tmp, 'ca.crt')].filter((f) => f && fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n'); fs.writeFileSync(path.join(tmp, 'bundle.crt'), bundle);
  const key = 'smoke-trigger-key-'.padEnd(40, 'x'), link = 'smoke-link-key-'.padEnd(40, 'y');
  const env = { EOS_NOTIFY_MODE: 'live', EOS_NOTIFY_DB_URL: d.url.notifier, EOS_NOTIFY_TRIGGER_KEY: key, EOS_NOTIFY_LINK_KEY: link, EOS_NOTIFY_ALLOW_USERS: u.id, EOS_NOTIFY_SMTP_HOST: 'localhost', EOS_NOTIFY_SMTP_PORT: '465',
    EOS_NOTIFY_SMTP_USER: 'lac@example.test', EOS_NOTIFY_SMTP_PASS: 'local-only', SUPABASE_URL: 'https://project.example.test', HTTPS_PROXY: process.env.HTTPS_PROXY || '', NO_PROXY: '127.0.0.1,localhost', DENO_CERT: '/certs/ca.crt' };
  const base = `http://127.0.0.1:${PORT}/eos-notify`;
  const start = async (extra) => {
    spawnSync('docker', ['rm', '-f', NAME]);
    const r = spawnSync('docker', ['run', '-d', '--name', NAME, '--network', 'host', '-v', `${path.join(ROOT, 'supabase', 'functions')}:/home/deno/functions:ro`, '-v', `${path.join(tmp, 'bundle.crt')}:/certs/ca.crt:ro`,
      ...Object.entries({ ...env, ...extra }).filter(([, v]) => v).flatMap(([k, v]) => ['-e', `${k}=${v}`]), IMAGE, 'start', '--main-service', '/home/deno/functions/eos-notify', '-p', String(PORT), '-i', '127.0.0.1'], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
    for (let i = 0; i < 90; i++) { try { const x = await fetch(base + '/health'); if (x.ok) return x.json(); } catch { /* đang khởi động */ } await new Promise((q) => setTimeout(q, 1000)); }
    throw new Error('edge-runtime không phản hồi:\n' + spawnSync('docker', ['logs', NAME], { encoding: 'utf8' }).stderr.slice(-2000));
  };
  const run = async () => (await fetch(base + '/run', { method: 'POST', headers: { 'x-eos-notify-key': key } })).json();
  await start({});
  const bad = await run();
  check('chứng chỉ máy chủ thư không tin được → không gửi, không lộ mật khẩu', bad.retry === 1 && bad.sent === 0 && auths.length === 0 && mails.length === 0);
  await d.su.query('update eos.notification_outbox set next_attempt_at = now()');
  const h = await start({ EOS_NOTIFY_SMTP_CA_CERT: fs.readFileSync(path.join(tmp, 'ca.crt'), 'utf8') });
  check('khởi động trong Deno, chế độ live', h.mode === 'live');
  check('/run thiếu khoá → 401', (await fetch(base + '/run', { method: 'POST' })).status === 401 && mails.length === 0);
  const a = await run(), b = await run();
  check('gửi đúng một thư qua TLS 465, chạy lại không gửi thêm', a.sent === 1 && b.sent === 0 && mails.length === 1 && mails[0].to === u.email);
  check('đăng nhập SMTP', auths.length === 1);
  const m = mails[0] && readMail(mails[0].raw);
  check('tiêu đề tiếng Việt, nội dung, link huỷ đăng ký', m?.subject === '2 thẻ đến hạn hôm nay' && /2 thẻ đến hạn/.test(m.text) && /List-Unsubscribe: <https:\/\/project\.example\.test\/functions\/v1\/eos-notify\/unsubscribe/.test(m.headers));
  check('huỷ đăng ký', (await fetch(`${base}/unsubscribe?t=${await signUnsubscribe(link, u.id, ['study'])}`, { method: 'POST' })).status === 200 && !(await d.su.query('select study_on from eos.notification_prefs where user_id = $1', [u.id])).rows[0].study_on);
  const lg = spawnSync('docker', ['logs', NAME], { encoding: 'utf8' }), all = lg.stdout + lg.stderr;
  check('log không có email, user_id, khoá', /"outcome":"sent"/.test(all) && ![u.email, u.id, key, link, 'local-only'].some((x) => all.includes(x)));
} catch (e) { check('lỗi: ' + String(e.message || e).slice(0, 1500), false); }
finally { spawnSync('docker', ['rm', '-f', NAME]); srv?.close(); await d?.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(JSON.stringify(out, null, 1));
process.exit(out.length >= 8 && out.every((x) => x.pass) ? 0 : 1);
