// Nhóm LT — CX-FS-03 / G1-FINAL-F02: hết thời gian chờ khoá (SQLSTATE 55P03) = lỗi tạm thời. Ánh xạ theo SQLSTATE, không theo câu
// thông báo (máy chủ có thể đặt lc_messages khác tiếng Anh). Stack CỤC BỘ thật, dữ liệu tổng hợp.
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { toApiError } from '../supabase/functions/_shared/eos/errors.js';
import { gateway, readyUser, readStackEnv, superDb, api, event, uuid } from './helpers.js';

const TEXTS = {
  en: 'canceling statement due to lock timeout', fr: "annulation de la requête à cause du délai de verrou", de: 'storniere Anfrage wegen Zeitüberschreitung einer Sperre',
  ja: 'ロックのタイムアウトのためステートメントをキャンセルしています', vi: 'hủy câu lệnh do quá thời gian chờ khoá', es: 'cancelando la sentencia debido a que se agotó el tiempo de espera de candados', 'rỗng': '',
};

test('LT1: 55P03 với mọi ngôn ngữ thông báo (kể cả rỗng/thiếu) → 503 service_unavailable, backoff, Retry-After 30', () => {
  for (const [lang, message] of [...Object.entries(TEXTS), ['thiếu', undefined]]) {
    const e = toApiError({ code: '55P03', message });
    assert.deepEqual([e.status, e.code, e.retry, e.headers['Retry-After']], [503, 'service_unavailable', 'backoff', '30'], lang);
  }
});

test('LT2: các SQLSTATE tạm thời khác cũng không phụ thuộc thông báo; lỗi dữ liệu / quyền / mã lạ KHÔNG bị coi là tạm thời', () => {
  for (const code of ['57014', '40001', '40P01', '55P03', '57P01', '57P02', '57P03', '57P05', '25P03', '25P04', '53300', '08000', '08001', '08003', '08004', '08006']) {
    const e = toApiError({ code, message: 'thông báo đã dịch' });
    assert.deepEqual([e.status, e.retry], [503, 'backoff'], code);
  }
  assert.equal(toApiError({ code: '23514', message: 'x' }).status, 400);
  assert.equal(toApiError({ code: '42501', message: 'x' }).status, 403);
  assert.equal(toApiError({ code: '55000', message: 'x' }).status, 500, 'cùng lớp 55 nhưng không phải chờ khoá');
  assert.equal(toApiError({ code: '55P03', message: 'eos:consent_required' }).code, 'consent_required', 'mã eos: vẫn ưu tiên');
});

test('LT3: qua HTTP — lô event chờ khoá của thiết bị khác quá hạn → 503 + Retry-After, không ghi dở, không lộ chi tiết; gửi lại CÙNG batchId → 200', async () => {
  // Kết nối riêng của gateway này có lock_timeout ngắn (tham số khởi động), không đổi vai trò/DB dùng chung.
  const u = new URL(readStackEnv().EOS_DB_URL);
  u.searchParams.set('options', '-c lock_timeout=200');
  const g = await gateway({ EOS_DB_URL: u.toString() });
  try {
    const user = await readyUser(g.url);
    const sid = uuid(); const batchId = uuid(); const events = [event(sid, 1), event(sid, 2)];
    const send = () => api(g.url, user.token, 'POST', '/v1/sync/events', { deviceId: user.deviceId, batchId, events });
    const count = () => superDb(async (c) => (await c.query('select count(*)::int n from eos.learning_events where user_id = $1', [user.userId])).rows[0].n);
    await superDb(async (c) => {
      await c.query('begin');
      await c.query(`select pg_advisory_xact_lock(hashtextextended('eos:snapshot:event:' || $1::text, 0))`, [user.userId]);
      const r = await send();
      assert.equal(r.status, 503, r.text);
      assert.equal(r.body.error.code, 'service_unavailable');
      assert.equal(r.body.error.retry, 'backoff');
      assert.equal(r.headers.get('retry-after'), '30');
      assert.ok(!/lock|55P03|SQLSTATE|advisory|eos\./i.test(r.text), r.text);
      assert.equal(await count(), 0);
      await c.query('rollback');
    });
    const again = await send();
    assert.equal(again.status, 200, again.text);
    assert.equal(again.body.counts.accepted, 2);
    assert.equal(await count(), 2);
  } finally { await g.close(); }
});

test('LT4: 55P03 THẬT từ Postgres, thay thông báo bằng từng ngôn ngữ → cùng một ánh xạ', async () => {
  const [a, b] = [1, 2].map(() => new pg.Client({ connectionString: 'postgresql://supabase_admin:postgres@127.0.0.1:54322/eos_stack' }));
  await Promise.all([a.connect(), b.connect()]);
  try {
    await a.query('begin'); await a.query('select pg_advisory_xact_lock(671102)');
    await b.query("set lock_timeout = '150ms'");
    const err = await b.query('select pg_advisory_xact_lock(671102)').then(() => null, (e) => e);
    assert.equal(err && err.code, '55P03');
    const base = toApiError(err);
    for (const message of Object.values(TEXTS)) {
      const e = toApiError(Object.assign(Object.create(Object.getPrototypeOf(err)), err, { message }));
      assert.deepEqual([e.status, e.code, e.retry, e.headers], [base.status, base.code, base.retry, base.headers], message);
    }
    assert.equal(base.status, 503);
  } finally { await Promise.all([a.end(), b.end()]); }
});
