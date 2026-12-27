// Nhóm NM — email thông báo (EN-1…EN-3) trên Postgres thật + SMTP giả. Dữ liệu TỔNG HỢP, không gửi thư ra ngoài.
// Thời gian truyền vào hàm DB nên test không phụ thuộc giờ chạy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { notifyDb, makeUser, addDue, startSmtp, readMail } from './notify-helpers.js';
import { v12 } from './helpers.js';
import { createRunner, loadFacts } from '../supabase/functions/_shared/notify/run.js';
import { createSmtp, smtpConfig } from '../supabase/functions/_shared/notify/smtp.js';
import { compose, coachTip, duration } from '../supabase/functions/_shared/notify/compose.js';
import { createNotifyApp, buildNotifyFromEnv, signUnsubscribe, readUnsubscribe } from '../supabase/functions/_shared/notify/app.js';
import { LAC_PNG_BASE64 } from '../supabase/functions/_shared/notify/lac.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EVENING = '2026-12-28T12:30:00Z';   // thứ Hai 19:30 giờ Việt Nam
const plus = (iso, min) => new Date(Date.parse(iso) + min * 60000).toISOString();
let d, smtp;
test.before(async () => { d = await notifyDb(); smtp = await startSmtp(); });
test.after(async () => { await d?.close(); await smtp?.close(); });
test.beforeEach(async () => { await d.su.query('delete from eos.notification_outbox'); await d.su.query('delete from eos.notification_prefs'); smtp.mode = 'ok'; smtp.mails.length = 0; smtp.conns = 0; });

const logs = [];
const runner = (users, o = {}) => createRunner({ db: d.db, mode: 'live', send: createSmtp(smtpConfig({ host: '127.0.0.1', port: smtp.port }), { timeoutMs: o.timeoutMs || 3000 }), from: 'lac@example.test',
  appUrl: 'http://localhost:8787/v4.1', allowUsers: users.map((u) => u.id), log: (e) => logs.push(e), ...o });
const box = async (u) => (await d.su.query('select * from eos.notification_outbox where user_id = $1 order by created_at, kind', [u.id])).rows;
const call = async (name, ...args) => (await d.db.pool.query(`select eos.${name}(${args.map((_, i) => `$${i + 1}`)}) as r`, args)).rows[0].r;

test('NM-1 nhắc học + nhắc ôn cùng giờ → đúng một thư gộp tới email đăng nhập; chạy lại bao nhiêu lần cũng không gửi thêm', async () => {
  const u = await makeUser(d); await addDue(d, u, 3);
  const run = runner([u]);
  assert.equal((await run({ now: plus(EVENING, -1) })).sent, 0, 'chưa tới giờ');
  const r = await run({ now: EVENING });
  assert.deepEqual([r.planned, r.sent], [2, 1]);
  for (const m of [1, 15, 119, 121]) assert.equal((await run({ now: plus(EVENING, m) })).sent, 0);
  assert.equal(smtp.mails.length, 1);
  assert.equal(smtp.mails[0].to, u.email);
  assert.match(readMail(smtp.mails[0].raw).subject, /^3 thẻ đến hạn hôm nay$/);
  assert.deepEqual((await box(u)).map((x) => [x.kind, x.status]), [['review', 'merged'], ['study', 'sent']]);
  assert.equal((await run({ now: plus(EVENING, 24 * 60) })).sent, 1, 'hôm sau có thư mới');
});

test('NM-2 mười lượt chạy cùng lúc → mỗi người đúng một thư', async () => {
  const us = []; for (let i = 0; i < 4; i++) us.push(await makeUser(d));
  const rs = await Promise.all(Array.from({ length: 10 }, () => runner(us)({ now: EVENING })));
  assert.equal(rs.reduce((n, r) => n + r.sent, 0), 4);
  assert.deepEqual(smtp.mails.map((m) => m.to).sort(), us.map((u) => u.email).sort());
});

test('NM-3 lỗi SMTP: từ chối tạm → thử lại; từ chối hẳn / sai mật khẩu → dừng; mất phản hồi sau khi truyền nội dung → không rõ, KHÔNG gửi lại', async () => {
  for (const [mode, status, reason, auth] of [['451', 'queued', 'smtp_busy'], ['550', 'failed', 'smtp_rejected'], ['rcpt550', 'failed', 'smtp_rejected'], ['auth535', 'failed', 'smtp_auth', true],
    ['drop_after_data', 'unknown', 'smtp_no_reply'], ['drop_mid', 'unknown', 'smtp_no_reply'], ['silent', 'queued', 'smtp_unreachable']]) {
    const u = await makeUser(d); smtp.mode = mode; smtp.mails.length = 0;
    const send = createSmtp({ ...smtpConfig({ host: '127.0.0.1', port: smtp.port }), auth: auth ? { user: 'a', pass: 'b' } : null }, { timeoutMs: 600 });
    await runner([u], { send })({ now: EVENING });
    const row = (await box(u)).find((x) => x.kind === 'study');
    assert.deepEqual([row.status, row.reason], [status, reason], mode);
    assert.equal(row.sending_at !== null, status === 'unknown', `${mode}: hạn mức chỉ giữ khi có thể đã gửi`);
    smtp.mode = 'ok'; const before = smtp.mails.length;
    await runner([u])({ now: plus(EVENING, 6) });
    assert.equal(smtp.mails.length - before, status === 'queued' ? 1 : 0, `${mode}: lần chạy sau`);
    await d.su.query('delete from eos.notification_outbox');
  }
  assert.doesNotMatch(JSON.stringify(logs), /@|secret\.test/, 'log không có địa chỉ hay câu lỗi gốc');
});

test('NM-4 thử lại 5, 15, 60 phút, tối đa 4 lần, không vượt hạn thư; máy chủ thư chết thì dừng lượt, không dồn dập', async () => {
  const u = await makeUser(d, { prefs: { weekly_time: '09:00', study_on: false, review_on: false, weekly_dow: 1 } });
  await d.su.query(`insert into eos.exam_results (user_id, source_namespace, origin, first_seen_at, summary, summary_status, schema_version)
    values ($1, 'manual', 'manual', '2026-12-25T00:00:00Z', $2, 'not_collected', '1.2.0')`, [u.id, JSON.stringify(v12().data.results.find((r) => r.summaryStatus === 'not_collected').summary)]);
  smtp.mode = '451';
  const run = runner([u]), t0 = '2026-12-28T02:00:00Z';
  const tries = [];
  for (let m = 0; m <= 200; m += 1) { const n = smtp.conns; await run({ now: plus(t0, m) }); if (smtp.conns > n) tries.push(m); }
  assert.deepEqual(tries, [0, 5, 20, 80]);
  assert.deepEqual((await box(u)).map((x) => [x.status, x.attempts]), [['failed', 4]]);
  const us = []; for (let i = 0; i < 3; i++) us.push(await makeUser(d));
  const dead = runner(us, { send: createSmtp({ host: '127.0.0.1', port: 1, secure: false, auth: null }, { timeoutMs: 500 }) });
  assert.equal((await dead({ now: EVENING })).retry, 1, 'chỉ thử một thư rồi dừng');
});

test('NM-5 tiến trình chết: trước khi gửi → việc được nhận lại; giữa lúc gửi → "không rõ", không gửi lại; mã giữ chỗ cũ vô hiệu', async () => {
  const u = await makeUser(d);
  await call('notify_plan', EVENING);
  const [a] = await call('notify_claim', 1, EVENING);
  assert.deepEqual(await call('notify_claim', 1, plus(EVENING, 4)), [], 'còn giữ chỗ');
  const [b] = await call('notify_claim', 1, plus(EVENING, 6));
  assert.equal(b.jobId, a.jobId); assert.notEqual(b.token, a.token);
  assert.equal((await call('notify_begin_send', a.jobId, a.token, ['study'], plus(EVENING, 6))).reason, 'lease_lost');
  const g = await call('notify_begin_send', b.jobId, b.token, ['study'], plus(EVENING, 6));
  assert.deepEqual(g, { ok: true, email: u.email });
  await runner([u])({ now: plus(EVENING, 12) });
  assert.equal(smtp.mails.length, 0);
  assert.deepEqual((await box(u)).filter((x) => x.kind === 'study').map((x) => [x.status, x.reason]), [['unknown', 'lease_lost']]);
  assert.equal(await call('notify_finish', b.jobId, b.token, 'sent', null, plus(EVENING, 13)), 'lease_lost');
});

test('NM-6 nội dung: chỉ số đếm, không từ vựng/ghi chú/email trong thân; LAC đính kèm; đủ header; người khác không lẫn số', async () => {
  const u = await makeUser(d), other = await makeUser(d); await addDue(d, u, 12); await addDue(d, other, 2);
  const key = 'k'.repeat(40);
  await runner([u, other], { unsubscribeUrl: async (id, kinds) => 'https://x.example.test/functions/v1/eos-notify/unsubscribe?t=' + await signUnsubscribe(key, id, kinds) })({ now: EVENING });
  const m = readMail(smtp.mails.find((x) => x.to === u.email).raw), o = readMail(smtp.mails.find((x) => x.to === other.email).raw);
  assert.equal(m.subject, '12 thẻ đến hạn hôm nay'); assert.equal(o.subject, '2 thẻ đến hạn hôm nay');
  for (const part of [m.text, m.html]) {
    assert.match(part, /12 thẻ đến hạn[\s\S]*Trong đó 12 thẻ đã quá hạn/); assert.match(part, /LAC gợi ý:/); assert.match(part, /LAC chưa thấy phiên học nào/);
    assert.doesNotMatch(part, /BIMAT|@example/); assert.ok(!part.includes(u.id));
  }
  assert.match(m.html, /src="cid:lac"/); assert.doesNotMatch(m.html, /<script|src="http|<form/);
  assert.match(m.headers, /List-Unsubscribe: <https:\/\/x\.example\.test/); assert.match(m.headers, /List-Unsubscribe-Post: List-Unsubscribe=One-Click/); assert.match(m.headers, /Auto-Submitted: auto-generated/);
  assert.equal(LAC_PNG_BASE64, fs.readFileSync(path.join(REPO, 'lac-copilot/extension/assets/icons/icon-128.png')).toString('base64'));
  assert.ok(smtp.mails[0].raw.length < 60000);
});

test('NM-7 không có gì để nói thì không gửi; dữ liệu thử không tính; chưa đồng ý đồng bộ thì không nói số liệu', async () => {
  const quiet = await makeUser(d, { prefs: { study_on: false } }); await addDue(d, quiet, 2, { testData: true });
  const noSync = await makeUser(d, { sync: false });
  const r = await runner([quiet, noSync])({ now: EVENING });
  assert.deepEqual([r.sent, r.skipped], [1, 1]);
  assert.equal((await box(quiet))[0].reason, 'nothing_to_say');
  const m = readMail(smtp.mails[0].raw);
  assert.equal(smtp.mails[0].to, noSync.email); assert.match(m.text, /Đây là giờ học bạn đã chọn/); assert.doesNotMatch(m.text, /thẻ|LAC gợi ý/);
  const j = { kinds: ['study', 'review'], coach: true }, base = { counts: { due: 0 }, activitySynced: true, knowledgeSynced: true, todayMs: 60000, sessionsToday: 1, week: {} }, o = { appUrl: 'http://localhost' };
  assert.equal(compose(j, base, o), null, 'đã học và không có thẻ');
  assert.equal(compose({ kinds: ['weekly'], coach: true }, base, o), null, 'tuần trống');
  assert.match(compose({ kinds: ['weekly'] }, { ...base, week: { ms: 5400000, activeDays: 3, reviews: 20, results: 1 } }, o).text, /1 giờ 30 phút\nThời gian học trong 3 ngày có học[\s\S]*Lượt ôn từ vựng: 20[\s\S]*Bài có kết quả mới: 1/);
  assert.equal(duration(3600000), '1 giờ');
});

test('NM-8 múi giờ, đổi giờ mùa hè, qua nửa đêm, giờ yên lặng', async () => {
  const ny = await makeUser(d, { tz: 'America/New_York' });
  const run = runner([ny]);
  assert.equal((await run({ now: '2027-03-13T23:30:00Z' })).planned, 0, '18:30 EST');
  assert.equal((await run({ now: '2027-03-14T00:30:00Z' })).sent, 1, '19:30 EST trước ngày đổi giờ');
  assert.equal((await run({ now: '2027-03-14T23:30:00Z' })).sent, 1, '19:30 EDT sau khi đổi giờ');
  const late = await makeUser(d, { prefs: { study_time: '23:30', review_on: false, quiet_start: '01:00', quiet_end: '06:00' } });
  assert.equal((await runner([late])({ now: '2026-12-28T17:10:00Z' })).sent, 1, '00:10 hôm sau vẫn thuộc cửa sổ 23:30');
  assert.equal((await box(late))[0].period_key, '2026-12-28');
  await d.su.query(`update eos.notification_outbox set status = 'queued' where user_id = $1`, [late.id]);
  assert.equal((await call('notify_claim', 1, '2026-12-28T17:10:00Z'))[0].today, '2026-12-28', 'số liệu tính cho ngày của kỳ');
  await d.su.query(`update eos.notification_outbox set status = 'sent', lease_token = null where user_id = $1`, [late.id]);
  assert.equal((await runner([late])({ now: '2026-12-28T18:10:00Z' })).sent, 0);
  await d.su.query('delete from eos.notification_outbox');
  assert.equal((await runner([late])({ now: '2026-12-28T18:10:00Z' })).skipped, 1, '01:10 là giờ yên lặng và quá hạn trước 06:00');
  assert.deepEqual((await box(late)).map((x) => x.reason), ['quiet_hours']);
  await assert.rejects(late.as(`select eos.save_my_notification_prefs('{"study_time":"02:00"}')`), /notification_time_in_quiet/);
});

test('NM-9 giới hạn: 3 thư/người/ngày, 20 thư/24 giờ toàn hệ thống kể cả khi chạy song song; gửi thử 3 lần/ngày', async () => {
  const us = []; for (let i = 0; i < 23; i++) us.push(await makeUser(d, { sync: false }));
  await Promise.all([1, 2, 3].map(() => runner(us)({ now: EVENING })));
  assert.equal(smtp.mails.length, 20);
  assert.equal((await d.su.query(`select count(*)::int n from eos.notification_outbox where reason = 'cap_global'`)).rows[0].n, 3);
  await d.su.query('delete from eos.notification_outbox');
  const u = us[0];
  await d.su.query(`insert into eos.notification_outbox (user_id, kind, period_key, includes, status, next_attempt_at, expires_at, sending_at, created_at)
    select $1, 'weekly', 'w' || i, array['weekly'], 'sent', $2::timestamptz, $2::timestamptz, $2::timestamptz, $2::timestamptz from generate_series(1, 3) i`, [u.id, plus(EVENING, -300)]);
  await runner([u])({ now: EVENING });
  assert.equal((await box(u)).find((x) => x.kind === 'study').reason, 'cap_user');
  for (let i = 0; i < 3; i++) await u.as('select eos.request_my_test_email()');
  await assert.rejects(u.as('select eos.request_my_test_email()'), /eos:test_email_limit/);
});

test('NM-10 tắt đồng ý, tắt loại hoặc email chưa xác minh: chặn cả thư đã vào hàng', async () => {
  const a = await makeUser(d), b = await makeUser(d), c = await makeUser(d), never = await makeUser(d, { consent: false }), unver = await makeUser(d, { confirmed: false });
  assert.equal(await call('notify_plan', EVENING), 6, 'người chưa đồng ý và email chưa xác minh không vào hàng');
  await a.grant('email_notifications', false);
  await b.as(`select eos.save_my_notification_prefs('{"study_on":false,"review_on":false}')`);
  const jobs = await call('notify_claim', 5, EVENING), jc = jobs.find((j) => j.userId === c.id);
  await d.su.query('update auth.users set email_confirmed_at = null where id = $1', [c.id]);
  assert.equal((await call('notify_begin_send', jc.jobId, jc.token, ['study'], EVENING)).reason, 'no_verified_email');
  await runner([a, b, c, never, unver])({ now: plus(EVENING, 6) });
  assert.equal(smtp.mails.length, 0);
  assert.equal((await box(a)).find((x) => x.kind === 'study').reason, 'consent_revoked');
  assert.equal((await box(b)).find((x) => x.kind === 'study').reason, 'turned_off');
  assert.deepEqual([(await box(never)).length, (await box(unver)).length], [0, 0]);
});

test('NM-11 quyền: người dùng chỉ thấy dòng của mình, không ghi trực tiếp, không gọi hàm gửi; eos_notifier không đọc được bảng nào', async () => {
  const a = await makeUser(d), b = await makeUser(d);
  await call('notify_plan', EVENING);
  assert.equal((await a.as('select user_id from eos.notification_outbox')).every((r) => r.user_id === a.id), true);
  assert.equal((await a.as('select * from eos.notification_prefs')).length, 1);
  for (const sql of ['select lease_token from eos.notification_outbox', `update eos.notification_prefs set study_on = false`, `delete from eos.notification_outbox`, `insert into eos.notification_prefs (user_id) values ('${b.id}')`,
    'select eos.notify_plan()', 'select eos.notify_claim(5)', `select eos.notify_begin_send('${randomUUID()}', '${randomUUID()}', array['study'])`, `select eos.notify_unsubscribe('${b.id}', array['study'])`]) {
    await assert.rejects(a.as(sql), (e) => e.code === '42501', sql);
  }
  await assert.rejects(a.as(`select eos.save_my_notification_prefs('{"email":"x@example.test"}')`), /eos:unknown_field/);
  await assert.rejects(a.as(`select eos.save_my_notification_prefs('{"user_id":"${b.id}"}')`), /eos:unknown_field/);
  for (const sql of ['select * from eos.profiles', 'select email from auth.users', 'select * from eos.notification_outbox', 'select * from eos.knowledge_entries']) await assert.rejects(d.db.pool.query(sql), (e) => e.code === '42501', sql);
  const s = await d.su.connect(); try { await s.query('begin; set local role anon'); await assert.rejects(s.query('select * from eos.notification_outbox'), (e) => e.code === '42501'); } finally { await s.query('rollback'); s.release(); }
  const r = (await d.su.query(`select rolinherit, rolsuper, rolbypassrls, rolcreaterole from pg_roles where rolname = 'eos_notifier'`)).rows[0];
  assert.deepEqual(r, { rolinherit: false, rolsuper: false, rolbypassrls: false, rolcreaterole: false });
});

test('NM-12 chế độ: off không đụng DB, dry-run không gửi, live chỉ gửi người trong danh sách; cấu hình thiếu thì không khởi động', async () => {
  const u = await makeUser(d), v = await makeUser(d);
  await createRunner({ db: { pool: { query() { throw new Error('off không được gọi DB'); } } }, mode: 'off', appUrl: '' })();
  const dry = await createRunner({ db: d.db, mode: 'dry-run', appUrl: 'http://localhost', send: () => { throw new Error('không được gửi'); } })({ now: EVENING });
  assert.equal(dry.skipped, 2); assert.equal(smtp.conns, 0); assert.equal((await box(u)).find((x) => x.kind === 'study').reason, 'dry_run');
  await d.su.query('delete from eos.notification_outbox');
  const live = await runner([u])({ now: EVENING });
  assert.deepEqual([live.sent, live.skipped], [1, 1]); assert.equal((await box(v)).find((x) => x.kind === 'study').reason, 'not_allowed');
  const ok = { EOS_NOTIFY_MODE: 'live', EOS_NOTIFY_TRIGGER_KEY: 't'.repeat(32), EOS_NOTIFY_LINK_KEY: 'l'.repeat(32), EOS_NOTIFY_DB_URL: d.url.notifier, EOS_NOTIFY_ALLOW_USERS: u.id, EOS_NOTIFY_SMTP_HOST: 'smtp.example.test', EOS_NOTIFY_SMTP_USER: 'a@example.test', EOS_NOTIFY_SMTP_PASS: 'p' };
  await buildNotifyFromEnv((k) => ok[k]).db.end();
  for (const [k, val] of [['EOS_NOTIFY_MODE', 'on'], ['EOS_NOTIFY_TRIGGER_KEY', 'ngắn'], ['EOS_NOTIFY_LINK_KEY', 't'.repeat(32)], ['EOS_NOTIFY_ALLOW_USERS', ''], ['EOS_NOTIFY_ALLOW_USERS', '*'], ['EOS_NOTIFY_SMTP_PASS', ''], ['EOS_NOTIFY_SMTP_PORT', '587'], ['EOS_NOTIFY_SMTP_PORT', '25'], ['EOS_NOTIFY_DB_URL', '']]) {
    assert.throws(() => buildNotifyFromEnv((x) => (x === k ? val : ok[x])), /notify:/, `${k}=${val}`);
  }
});

test('NM-13 HTTP: /run cần đúng khoá; huỷ đăng ký chỉ bằng POST có mã đúng, chỉ tắt, mã sửa hoặc hết hạn bị từ chối', async () => {
  const u = await makeUser(d), link = 'l'.repeat(32), trig = 't'.repeat(32), lines = []; let runs = 0;
  const app = createNotifyApp({ db: d.db, mode: 'live', triggerKey: trig, linkKey: link, log: (e) => lines.push(e), run: async () => { runs++; return { mode: 'live', sent: 0 }; } });
  const req = (m, p, h = {}) => app.handle(new Request('http://x' + p, { method: m, headers: h }));
  assert.equal((await req('POST', '/eos-notify/run')).status, 401); assert.equal((await req('POST', '/eos-notify/run', { 'x-eos-notify-key': trig + 'x' })).status, 401); assert.equal((await req('GET', '/eos-notify/run', { 'x-eos-notify-key': trig })).status, 405);
  assert.equal(runs, 0); assert.equal((await req('POST', '/functions/v1/eos-notify/run', { 'x-eos-notify-key': trig })).status, 200); assert.equal(runs, 1);
  const tk = await signUnsubscribe(link, u.id, ['study', 'review']), url = `/eos-notify/unsubscribe?t=${tk}`;
  const prefs = async () => (await u.as('select study_on, review_on, weekly_on from eos.notification_prefs'))[0];
  assert.equal((await req('GET', url)).status, 200); assert.equal((await prefs()).study_on, true, 'GET không đổi gì');
  for (const bad of [tk.slice(0, -1) + (tk.endsWith('A') ? 'B' : 'A'), tk.replace('study', 'weekly'), 'x', '', await signUnsubscribe('z'.repeat(32), u.id, ['study']), await signUnsubscribe(link, u.id, ['study'], Date.now() - 91 * 86400000)]) assert.equal((await req('POST', `/eos-notify/unsubscribe?t=${bad}`)).status, 400);
  assert.equal((await prefs()).study_on, true);
  assert.equal((await req('POST', url)).status, 200); assert.equal((await req('POST', url)).status, 200);
  assert.deepEqual(await prefs(), { study_on: false, review_on: false, weekly_on: true });
  assert.equal((await readUnsubscribe(link, tk)).userId, u.id);
  await req('POST', `/eos-notify/unsubscribe?t=${await signUnsubscribe(link, u.id, ['test'])}`);
  assert.equal((await u.as(`select status from eos.v_consent_current where consent_type = 'email_notifications'`))[0].status, 'revoked');
  assert.ok(!JSON.stringify(lines).includes(u.id));
});

test('NM-14 xoá toàn bộ dữ liệu → mất luôn hàng đợi và tuỳ chọn, không gửi nữa; xuất dữ liệu có hai phần mới', async () => {
  const u = await makeUser(d); await call('notify_plan', EVENING);
  const man = (await u.as('select eos.export_manifest() as m'))[0].m, asOf = (await d.su.query('select now() t')).rows[0].t;
  for (const [s, n] of [['notification_prefs', 1], ['notification_outbox', 2]]) {
    assert.ok(JSON.stringify(man).includes(s));
    const pg = (await u.as('select eos.export_page($1, null, 10, $2, $3) as r', [s, asOf, man.dataGeneration]))[0].r;
    assert.equal(pg.count, n, s); assert.ok(!JSON.stringify(pg).includes(u.email));
  }
  await u.as(`select eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')`);
  assert.equal((await box(u)).length, 0);
  assert.equal((await runner([u])({ now: plus(EVENING, 5) })).planned, 0); assert.equal(smtp.mails.length, 0);
});

test('NM-15 gợi ý của LAC trong thư cùng thứ tự và ngưỡng với trang LAC Coach', () => {
  const g = {}; vm.runInNewContext(fs.readFileSync(path.join(REPO, 'frontend/src/practice-core.js'), 'utf8') + '\n;this.P = PracticeCore;', g);
  for (const due of [0, 1, 10, 11]) for (const fresh of [0, 2, 9]) for (const consolidate of [0, 4]) {
    const counts = { due, overdue: 0, new: fresh, consolidate };
    const web = g.P.plan({ progress: { counts, excluded: { incomplete: 0 } }, dailyDone: true, practised: true, todayMs: null, goalMinutes: 80 })[0].id, mail = coachTip({ counts });
    assert.equal(mail ? mail.id : due > 0 ? 'due' : 'free', web, JSON.stringify(counts));
  }
});

test('NM-16 số liệu đúng ngày theo múi giờ và chỉ đọc', async () => {
  const u = await makeUser(d); await addDue(d, u, 1);
  const f = await loadFacts(d.db, u.id, '2026-12-28');
  assert.equal(f.counts.due, 1); assert.equal(f.todayMs, null); assert.equal(f.week.ms, null, 'không biết thì null, không phải 0'); assert.equal(f.week.reviews, 0);
});
