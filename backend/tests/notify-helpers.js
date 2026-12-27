// Database riêng `eos_notify` (17 migration + thư mục chờ) và SMTP giả cho test email thông báo. Dữ liệu tổng hợp, không gửi ra ngoài.
import net from 'node:net';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { resetDb, migrate } from '../../central-db/scripts/db.mjs';
import { createDb } from '../supabase/functions/_shared/eos/db.js';

const CENTRAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'central-db');
const at = (user, name) => `postgresql://${user}@127.0.0.1:54322/${name}`;
const quiet = { log: () => {} };

export async function notifyDb(name = 'eos_notify') {
  await resetDb(name, quiet);
  const su = new pg.Pool({ connectionString: at('supabase_admin:postgres', name), max: 4 });
  await su.query('alter table auth.users add column if not exists email_confirmed_at timestamptz');   // cột thật của GoTrue, bản giả lập không có
  await migrate(name, { dir: path.join(CENTRAL, 'supabase', 'migrations-next'), ...quiet });
  await su.query("alter role eos_notifier login password 'notify-local-only'");
  const db = createDb({ connectionString: at('eos_notifier:notify-local-only', name), max: 12 });
  const url = { notifier: at('eos_notifier:notify-local-only', name), api: at('eos_api_local:eos-api-local-only', name) };
  return { su, db, url, close: async () => { await db.end(); await su.end(); } };
}

/** Người dùng tổng hợp. asUser chạy bằng RLS thật. */
export async function makeUser(d, { tz = 'Asia/Ho_Chi_Minh', confirmed = true, consent = true, sync = true, prefs = {} } = {}) {
  const id = randomUUID(), email = `u-${id}@example.test`;
  await d.su.query('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, $3)', [id, email, confirmed ? new Date() : null]);
  const as = (sql, args) => d.db.withUser({ sub: id, role: 'authenticated' }, async (q) => (await q(sql, args)).rows);
  await as('select eos.upsert_my_profile(null, $1, null)', [tz]);
  if (prefs) await as('select eos.save_my_notification_prefs($1::jsonb)', [JSON.stringify(prefs)]);
  const grant = (type, on = true) => as('select eos.record_consent($1, $2, $3)', [type, on, 'test']);
  if (consent) await grant('email_notifications');
  if (sync) { await grant('remote_sync_activity'); await grant('remote_sync_knowledge'); }
  return { id, email, as, grant };
}

/** Thẻ đến hạn: mục đã ôn một lần "good" từ lâu, chèn thẳng bằng superuser (đường nạp thật đã có test riêng). */
export async function addDue(d, u, n = 1, { testData = false } = {}) {
  const dev = (await u.as("select eos.register_device('May thu', '0.4.0', '1.3.0') as id"))[0].id;
  const old = Date.now() - 40 * 86400000;
  for (let i = 0; i < n; i++) {
    const rec = { knowledgeId: randomUUID(), type: 'vocabulary', title: `BIMAT${i}x`, fields: { term: `BIMAT${i}x`, meaning: 'NGHIABIMAT' }, note: 'GHICHUBIMAT', tags: [], errorCategory: null, source: null,
      mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData, createdAt: old, updatedAt: old, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed', learningStatus: 'new' };
    const a = (await u.as('select eos.ingest_entity_snapshots($1, $2, $3, $4::jsonb) as r', [dev, randomUUID(), 'knowledge', JSON.stringify([{ record: rec }])]))[0].r;
    if (a.rejected?.length) throw new Error(JSON.stringify(a.rejected));
    const e = { reviewId: randomUUID(), knowledgeId: rec.knowledgeId, kind: 'graded', grade: 'good', status: null, reviewedAt: old + 60000, installId: randomUUID(), clientSeq: 1, effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: old + 60000, testData };
    const b = (await u.as('select eos.ingest_review_log($1, $2, $3::jsonb) as r', [dev, randomUUID(), JSON.stringify([e])]))[0].r;
    if (b.rejected?.length) throw new Error(JSON.stringify(b.rejected));
  }
}

/** SMTP giả có kịch bản lỗi. mode: ok | 451 | 550 | rcpt550 | auth535 | drop_after_data | drop_mid | silent */
export function startSmtp() {
  const s = { mode: 'ok', mails: [], conns: 0, logins: [] };
  const server = net.createServer((sock) => {
    s.conns++;
    let buf = '', data = null, rcpt = null, auth = 0;
    const w = (x) => sock.write(x + '\r\n');
    sock.on('error', () => {});
    if (s.mode === 'silent') return;
    w('220 sink ESMTP');
    sock.on('data', (c) => {
      if (data !== null && s.mode === 'drop_mid') { sock.destroy(); return; }
      buf += c.toString('utf8');
      for (let i; (i = buf.indexOf('\r\n')) >= 0;) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data !== null) {
          if (line !== '.') { data += (line.startsWith('..') ? line.slice(1) : line) + '\r\n'; continue; }
          const mail = { to: rcpt, raw: data }; data = null;
          if (s.mode === '451') w('451 4.3.0 try later'); else if (s.mode === '550') w('550 5.7.1 rejected user@secret.test');
          else { s.mails.push(mail); if (s.mode === 'drop_after_data') sock.destroy(); else w('250 OK'); }
          continue;
        }
        if (auth) { auth = 0; s.logins.push(line); w('235 ok'); continue; }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO') { sock.write('250-sink\r\n250 AUTH PLAIN\r\n'); }
        else if (cmd === 'AUTH') { if (s.mode === 'auth535') w('535 5.7.8 bad credentials'); else { s.logins.push(line); w('235 ok'); } }
        else if (cmd === 'RCPT') { if (s.mode === 'rcpt550') w('550 5.1.1 no such user'); else { rcpt = /<([^>]+)>/.exec(line)[1]; w('250 OK'); } }
        else if (cmd === 'DATA') { data = ''; w('354 go'); }
        else if (cmd === 'QUIT') { w('221 bye'); sock.end(); }
        else w('250 OK');
      }
    });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(Object.assign(s, { port: server.address().port, close: () => new Promise((x) => { server.close(x); server.closeAllConnections?.(); }) }))));
}
/** Giải mã quoted-printable/base64 của một thư thô → chuỗi đọc được. */
export function readMail(raw) {
  const { headers, parts } = { headers: raw.slice(0, raw.indexOf('\r\n\r\n')).replace(/\r\n[ \t]+/g, ' '), parts: {} };
  for (const m of raw.matchAll(/Content-Type: (text\/plain|text\/html)[^\r\n]*(?:\r\n[ \t][^\r\n]*)*\r\n(?:[A-Za-z-]+:[^\r\n]*\r\n)*\r\n([\s\S]*?)(?=\r\n----)/g)) {
    const enc = /Content-Transfer-Encoding: (\S+)/i.exec(m[0])?.[1].toLowerCase();
    parts[m[1]] = enc === 'base64' ? Buffer.from(m[2], 'base64').toString('utf8')
      : enc === 'quoted-printable' ? Buffer.from(m[2].replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8') : m[2];
  }
  const subject = /^Subject: (.*)$/m.exec(headers)[1].replace(/\?=\s+=\?/g, '?==?').replace(/=\?UTF-8\?([BQ])\?([^?]*)\?=/gi, (_, e, t) => (e.toUpperCase() === 'B' ? Buffer.from(t, 'base64') : Buffer.from(t.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/g, (x, h) => String.fromCharCode(parseInt(h, 16))), 'latin1')).toString('utf8'));
  return { headers, subject, text: parts['text/plain'], html: parts['text/html'] };
}
