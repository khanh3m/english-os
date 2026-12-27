// Nhóm WP4 — eos-api 0.2.0 (Phase 6B Track B, Knowledge Sync). Stack CỤC BỘ thật (Postgres 13 migration + GoTrue + SMTP giả).
// Chỉ dữ liệu TỔNG HỢP. Không có thao tác remote nào.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gateway, signIn, api, uuid, superDb } from './helpers.js';
import { VERSION, MIN_DB_VERSION } from '../supabase/functions/_shared/eos/app.js';
import { semverCmp } from '../supabase/functions/_shared/eos/validate.js';
import { dbStateOkForBackend, KNOWN_BACKEND_VERSIONS } from '../scripts/remote-deploy.mjs';

const DAY = 86400000;
const D1 = Date.parse('2026-12-01T00:00:00Z');
const D10 = Date.parse('2026-12-10T00:00:00Z');
const D15 = Date.parse('2026-12-15T00:00:00Z');
const INSTALL = '00000000-0000-4000-8000-0000000000b4';

function k13(type, title, createdAt, over = {}) {
  return {
    knowledgeId: uuid(), type, title, fields: { term: title, meaning: 'nghĩa tổng hợp' }, note: '', tags: ['wp4'], errorCategory: null,
    source: null, mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
    createdAt, updatedAt: createdAt, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed',
    learningStatus: 'new', ...over,
  };
}
function rev(knowledgeId, seq, at) {
  return { reviewId: uuid(), knowledgeId, kind: 'graded', grade: 'good', status: null, reviewedAt: at, installId: INSTALL, clientSeq: seq,
    effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: at, testData: false };
}

// Người dùng 1.3: hồ sơ + thiết bị khai báo schema 1.3.0 + hai đồng ý.
async function user13(base) {
  const u = await signIn(base);
  await api(base, u.token, 'PATCH', '/v1/me', { timezone: 'Asia/Ho_Chi_Minh' });
  u.deviceId = (await api(base, u.token, 'POST', '/v1/devices', { label: 'Máy WP4', extensionVersion: '0.4.0', schemaVersion: '1.3.0' })).body.deviceId;
  for (const type of ['remote_sync_activity', 'remote_sync_knowledge']) {
    await api(base, u.token, 'POST', '/v1/consent', { type, granted: true, policyVersion: '2026-12-20' });
  }
  return u;
}
const pushK = (base, u, records, deviceId = u.deviceId) =>
  api(base, u.token, 'POST', '/v1/sync/entities/knowledge', { deviceId, batchId: uuid(), records: records.map((record) => ({ record })) });

async function withDbVersion(v, fn) {
  const cur = await superDb(async (c) => (await c.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value);
  await superDb((c) => c.query(`update eos.db_meta set value = $1 where key = 'db_version'`, [v]));
  try { return await fn(); } finally { await superDb((c) => c.query(`update eos.db_meta set value = $1 where key = 'db_version'`, [cur])); }
}

test('W0: phiên bản — backend 0.2.0, DB tối thiểu 0.3.0; remote-deploy chặn 0.2.0 trên DB 10/0.2.0, nhận 11–13; smoke nhận 0.1.0 (dev hiện tại) và 0.2.0', () => {
  assert.equal(VERSION, '0.3.0');
  assert.equal(MIN_DB_VERSION, '0.3.0');
  assert.equal(semverCmp('0.3.10', '0.3.2'), 1, 'so theo số, không theo chuỗi');
  assert.equal(semverCmp('0.3.2', '0.3.2'), 0);
  assert.equal(semverCmp('rác', '0.0.1'), -1);
  assert.equal(dbStateOkForBackend({ n: 10, v: '0.2.0' }), false, 'thứ tự phát hành: DB 0.3 trước backend 0.2');
  assert.equal(dbStateOkForBackend({ n: 15, v: '0.3.4', algo: '2' }), true);
  assert.equal(dbStateOkForBackend({ n: 16, v: '0.3.5', algo: '2' }), true);
  assert.equal(dbStateOkForBackend({ n: 17, v: '0.3.6', algo: '2' }), true);
  assert.equal(dbStateOkForBackend({ n: 17, v: '0.3.6', algo: '1' }), false);
  for (const algo of [undefined, '1']) assert.equal(dbStateOkForBackend({ n: 14, v: '0.3.3', algo }), false);
  for (const r of [{ n: 11, v: '0.3.0' }, { n: 12, v: '0.3.1' }, { n: 13, v: '0.3.2' }, { n: 14, v: '0.3.3', algo: '2' }]) assert.equal(dbStateOkForBackend(r), true, JSON.stringify(r));
  assert.equal(dbStateOkForBackend({ n: 13, v: '0.3.1' }), false, 'trạng thái lệch vẫn bị chặn');
  assert.deepEqual([...KNOWN_BACKEND_VERSIONS], ['0.1.0', '0.2.0', '0.3.0']);
});

test('W1: /health = 0.2.0; /v1/sync/status ghi đè capabilities (apiVersion, knowledgePull=client_schema, reviewLogSync) và giữ trường của DB', async () => {
  const g = await gateway();
  try {
    const h = await api(g.url, null, 'GET', '/health');
    assert.equal(h.body.version, '0.3.0');
    const u = await user13(g.url);
    const st = await api(g.url, u.token, 'GET', `/v1/sync/status?deviceId=${u.deviceId}`);
    assert.equal(st.status, 200, st.text);
    assert.equal(st.body.capabilities.apiVersion, '0.3.0');
    assert.equal(st.body.capabilities.knowledgePull, 'client_schema', 'DB báo legacy_1_2; backend 0.2 gọi bản có clientSchema nên ghi đè');
    assert.equal(st.body.capabilities.srsAlgorithmVersion, 2);
    assert.equal(st.body.capabilities.reviewLogSync, true);
    assert.equal(st.body.capabilities.reviewLog, true, 'trường của DB giữ nguyên');
    assert.equal(st.body.capabilities.knowledgeSchema, '1.3.0');
    assert.equal(typeof st.body.dataGeneration, 'number');
  } finally { await g.close(); }
});

test('W2: clientSchema — bỏ trống giữ hình dạng 1.2 (client 0.3.x không thấy loại mới); 1.3.0 thấy mọi loại + senseKey; sai dạng → 400', async () => {
  const g = await gateway();
  try {
    const u = await user13(g.url);
    const voc = k13('vocabulary', 'invoice', D10, { senseKey: 'n. hoá đơn' });
    const idi = k13('idiom', 'break the ice', D10);
    const p = await pushK(g.url, u, [voc, idi]);
    assert.equal(p.status, 200, p.text);
    assert.equal(p.body.counts.accepted, 2, p.text);

    const old = await api(g.url, u.token, 'GET', '/v1/sync/changes/knowledge?after=0&limit=100');
    assert.equal(old.status, 200);
    assert.deepEqual(old.body.items.map((i) => i.key), [voc.knowledgeId], 'client cũ: không lộ loại 1.3');
    assert.equal('knowledgeShape' in old.body, false, 'hình dạng phản hồi y như backend 0.1');
    assert.equal(old.body.items[0].record.schemaVersion, '1.2.0');

    const neu = await api(g.url, u.token, 'GET', '/v1/sync/changes/knowledge?after=0&limit=100&clientSchema=1.3.0');
    assert.equal(neu.status, 200, neu.text);
    assert.equal(neu.body.knowledgeShape, '1.3.0');
    assert.deepEqual(neu.body.items.map((i) => i.key).sort(), [voc.knowledgeId, idi.knowledgeId].sort());
    assert.equal(neu.body.items.find((i) => i.key === voc.knowledgeId).record.senseKey, 'n. hoá đơn');

    const bad = await api(g.url, u.token, 'GET', '/v1/sync/changes/knowledge?clientSchema=1.3');
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.reason, 'schema_version');

    assert.equal((await api(g.url, u.token, 'GET', `/v1/entities/knowledge/${idi.knowledgeId}`)).status, 404, 'client cũ: loại mới coi như không có');
    const one = await api(g.url, u.token, 'GET', `/v1/entities/knowledge/${idi.knowledgeId}?clientSchema=1.3.0`);
    assert.equal(one.status, 200, one.text);
    assert.equal(one.body.record.type, 'idiom');
    // note/review_item: clientSchema không đổi gì nhưng vẫn hợp lệ.
    assert.equal((await api(g.url, u.token, 'GET', '/v1/sync/changes/note?clientSchema=1.3.0')).status, 200);
  } finally { await g.close(); }
});

test('W3: nhật ký ôn — đẩy idempotent, kéo theo con trỏ (12 khoá), thiết bị khác thấy, người khác không; cần đồng ý kiến thức', async () => {
  const g = await gateway();
  try {
    const u = await user13(g.url);
    const voc = k13('vocabulary', 'deadline', D10);
    assert.equal((await pushK(g.url, u, [voc])).body.counts.accepted, 1);
    const batchId = uuid();
    const entries = [rev(voc.knowledgeId, 1, D10 + 1000), rev(voc.knowledgeId, 2, D15)];
    const r1 = await api(g.url, u.token, 'POST', '/v1/sync/review-log', { deviceId: u.deviceId, batchId, entries });
    assert.equal(r1.status, 200, r1.text);
    assert.equal(r1.body.counts.accepted, 2);
    const r2 = await api(g.url, u.token, 'POST', '/v1/sync/review-log', { deviceId: u.deviceId, batchId, entries });
    assert.equal(r1.body.replayed, false);
    assert.equal(r2.body.replayed, true, 'thử lại cùng batchId → phát lại kết quả đã lưu');
    assert.deepEqual({ ...r2.body, replayed: false }, r1.body, 'cùng ack/counts/serverReceivedAt (ack sau commit, không ghi đôi)');
    const r3 = await api(g.url, u.token, 'POST', '/v1/sync/review-log', { deviceId: u.deviceId, batchId: uuid(), entries: [entries[0]] });
    assert.equal(r3.body.counts.duplicate, 1, 'cùng reviewId ở lô khác → duplicate');
    assert.equal((await api(g.url, u.token, 'POST', '/v1/sync/review-log', { deviceId: u.deviceId, batchId: uuid(), entries: [] })).status, 400);

    // Thiết bị thứ hai của cùng người dùng kéo được.
    const d2 = (await api(g.url, u.token, 'POST', '/v1/devices', { label: 'Máy 2', extensionVersion: '0.4.0', schemaVersion: '1.3.0' })).body.deviceId;
    assert.ok(d2);
    const page1 = await api(g.url, u.token, 'GET', '/v1/sync/changes/review-log?after=0&limit=1');
    assert.equal(page1.status, 200, page1.text);
    assert.equal(page1.body.items.length, 1);
    assert.equal(page1.body.hasMore, true);
    assert.equal(Object.keys(page1.body.items[0].record).length, 12, 'bản ghi client 12 khoá');
    assert.equal(page1.body.items[0].sourceDeviceId, u.deviceId);
    const page2 = await api(g.url, u.token, 'GET', `/v1/sync/changes/review-log?after=${page1.body.nextCursor}&limit=500`);
    assert.equal(page2.body.items.length, 1);
    assert.equal(page2.body.hasMore, false);
    assert.equal((await api(g.url, u.token, 'GET', '/v1/sync/changes/review-log?limit=501')).status, 400);

    const other = await user13(g.url);
    assert.equal((await api(g.url, other.token, 'GET', '/v1/sync/changes/review-log')).body.items.length, 0, 'RLS: không thấy của người khác');

    await api(g.url, u.token, 'POST', '/v1/consent', { type: 'remote_sync_knowledge', granted: false, policyVersion: '2026-12-20' });
    const blocked = await api(g.url, u.token, 'POST', '/v1/sync/review-log', { deviceId: u.deviceId, batchId: uuid(), entries: [rev(voc.knowledgeId, 3, D15 + 5)] });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, 'consent_required');
    assert.equal((await api(g.url, u.token, 'POST', '/v1/sync/changes/review-log', {})).status, 405, 'route kéo chỉ GET');
  } finally { await g.close(); }
});

test('W4: xoá kiến thức theo bộ lọc — kiểm đầu vào, bia mộ, đẩy lại bị từ chối, nhật ký ôn đi kèm; /v1/knowledge có normalizedKey', async () => {
  // Giới hạn mặc định của nhóm privacy là 5 lần/giờ (đo trước khi kiểm đầu vào) — test gửi 9 yêu cầu nên nới riêng cho gateway này.
  const g = await gateway({ EOS_RATE_PRIVACY_LIMIT: '50' });
  try {
    const u = await user13(g.url);
    const a = k13('vocabulary', 'The Address', D1);
    const b = k13('idiom', 'give someone a hand', D10);
    const c = k13('vocabulary', 'invoice', D15);
    assert.equal((await pushK(g.url, u, [a, b, c])).body.counts.accepted, 3);
    assert.equal((await api(g.url, u.token, 'POST', '/v1/sync/review-log', { deviceId: u.deviceId, batchId: uuid(),
      entries: [rev(b.knowledgeId, 1, D10 + 10), rev(c.knowledgeId, 2, D15 + 10)] })).body.counts.accepted, 2);

    const list = await api(g.url, u.token, 'GET', '/v1/knowledge?limit=50');
    assert.equal(list.status, 200, list.text);
    assert.equal(list.body.items.length, 3);
    const byKey = Object.fromEntries(list.body.items.map((i) => [i.key, i.record]));
    assert.equal(byKey[a.knowledgeId].normalizedKey, 'address');
    assert.equal(byKey[b.knowledgeId].normalizedKey, 'give sb a hand');
    for (const r of Object.values(byKey)) assert.ok(typeof r.title === 'string' && typeof r.type === 'string' && Array.isArray(r.tags), 'V3.7 đọc title/type/tags');

    const del = (body) => api(g.url, u.token, 'POST', '/v1/privacy/delete-knowledge', body);
    const expect400 = async (body, reason) => { const r = await del(body); assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.body.error.reason, reason, JSON.stringify(r.body)); };
    await expect400({ types: ['idiom'] }, 'confirmation');
    await expect400({ confirm: 'DELETE_KNOWLEDGE_SELECTION' }, 'filter_required');
    await expect400({ confirm: 'DELETE_KNOWLEDGE_SELECTION', types: ['notAType'] }, 'invalid_types');
    await expect400({ confirm: 'DELETE_KNOWLEDGE_SELECTION', types: ['id iom'] }, 'enum');
    await expect400({ confirm: 'DELETE_KNOWLEDGE_SELECTION', from: '2026-12-10T00:00:00Z', to: '2026-12-01T00:00:00Z' }, 'invalid_range');
    await expect400({ confirm: 'DELETE_KNOWLEDGE_SELECTION', from: '2026-12-10' }, 'timestamp');
    await expect400({ confirm: 'DELETE_KNOWLEDGE_SELECTION', types: Array(11).fill('idiom') }, 'array');

    const r1 = await del({ confirm: 'DELETE_KNOWLEDGE_SELECTION', types: ['idiom'] });
    assert.equal(r1.status, 200, r1.text);
    assert.equal(r1.body.deleted, 1);
    const r2 = await del({ confirm: 'DELETE_KNOWLEDGE_SELECTION', types: ['vocabulary'], from: '2026-11-30T00:00:00Z', to: '2026-12-10T00:00:00+07:00' });
    assert.equal(r2.body.deleted, 1, 'chỉ "The Address" (01/12) trong [30/11, 10/12 +07:00)');

    const rest = await api(g.url, u.token, 'GET', '/v1/knowledge?limit=50');
    assert.deepEqual(rest.body.items.map((i) => i.key), [c.knowledgeId]);
    const tomb = await api(g.url, u.token, 'GET', '/v1/sync/tombstones?after=0');
    assert.deepEqual(tomb.body.items.filter((t) => t.entityType === 'knowledge').map((t) => t.entityKey).sort(), [a.knowledgeId, b.knowledgeId].sort());
    const again = await pushK(g.url, u, [{ ...b, updatedAt: D15 }]);
    assert.equal(again.body.rejected?.[0]?.reason, 'deleted_on_server', again.text);
    const logs = await api(g.url, u.token, 'GET', '/v1/sync/changes/review-log?after=0');
    assert.deepEqual(logs.body.items.map((i) => i.record.knowledgeId), [c.knowledgeId], 'nhật ký ôn của mục đã xoá đi theo (cascade)');
    assert.equal((await api(g.url, u.token, 'GET', `/v1/entities/knowledge/${b.knowledgeId}?clientSchema=1.3.0`)).status, 410);
  } finally { await g.close(); }
});

test('W4b: xoá kiến thức theo bộ lọc dùng giới hạn tần suất nhóm privacy (mặc định 5/giờ) → lần thứ 6 = 429', async () => {
  const g = await gateway();
  try {
    const u = await user13(g.url);
    const body = { confirm: 'DELETE_KNOWLEDGE_SELECTION', types: ['idiom'] };
    for (let i = 0; i < 5; i++) assert.equal((await api(g.url, u.token, 'POST', '/v1/privacy/delete-knowledge', body)).status, 200);
    const r = await api(g.url, u.token, 'POST', '/v1/privacy/delete-knowledge', body);
    assert.equal(r.status, 429);
    assert.equal(r.body.error.code, 'rate_limited');
  } finally { await g.close(); }
});

test('W5: DB thấp hơn yêu cầu → 503 db_version_unsupported (không 500); DB 0.3.1 và 0.3.0: route 0013 bị chặn, phần còn lại chạy; DB 0.2.0: mọi route /v1', async () => {
  // Mỗi gateway() dựng app mới → bộ nhớ đệm phiên bản DB mới. db_meta được khôi phục trong finally.
  let u;
  {
    const g = await gateway();
    try { u = await user13(g.url); } finally { await g.close(); }
  }
  // Phase 6B tích hợp (Q2): cả hai trạng thái dừng giữa chừng hợp lệ của G1 — 12/0.3.1 và 11/0.3.0.
  for (const v of ['0.3.1', '0.3.0']) await withDbVersion(v, async () => {
    const g = await gateway();
    try {
      const r = await api(g.url, u.token, 'GET', '/v1/sync/changes/review-log');
      assert.equal(r.status, 503, r.text);
      assert.equal(r.body.error.code, 'db_version_unsupported');
      assert.equal(r.body.error.retry, 'backoff');
      assert.equal(r.body.error.retryAfterSeconds, 300);
      assert.equal(r.headers.get('retry-after'), '300');
      assert.equal((await api(g.url, u.token, 'POST', '/v1/privacy/delete-knowledge', { confirm: 'DELETE_KNOWLEDGE_SELECTION', types: ['idiom'] })).status, 503);
      const st = await api(g.url, u.token, 'GET', `/v1/sync/status?deviceId=${u.deviceId}`);
      assert.equal(st.status, 200);
      assert.equal(st.body.capabilities.srsAlgorithmVersion, 1);
      assert.equal(st.body.capabilities.reviewLogSync, false, 'chưa kéo được nhật ký ôn → không quảng bá');
      assert.equal(st.body.capabilities.knowledgePull, 'client_schema');
      const k = await api(g.url, u.token, 'GET', '/v1/knowledge');
      assert.equal(k.status, 200, '/v1/knowledge (V3.7) lùi về pull_entities 1.3, không 503');
      assert.equal(k.body.knowledgeShape, '1.3.0');
      assert.equal((await api(g.url, u.token, 'POST', '/v1/sync/review-log', { deviceId: u.deviceId, batchId: uuid(), entries: [] })).status, 400, 'đẩy nhật ký ôn chỉ cần 0011');
    } finally { await g.close(); }
  });
  await withDbVersion('0.2.0', async () => {
    const g = await gateway();
    try {
      const me = await api(g.url, u.token, 'GET', '/v1/me');
      assert.equal(me.status, 503);
      assert.equal(me.body.error.code, 'db_version_unsupported');
      assert.equal((await api(g.url, null, 'GET', '/health')).status, 200, '/health không cần DB');
      assert.equal(g.logs.some((l) => l.code === 'db_version_unsupported' && l.status === 503), true);
    } finally { await g.close(); }
  });
  const g = await gateway();
  try { assert.equal((await api(g.url, u.token, 'GET', '/v1/sync/changes/review-log')).status, 200, 'khôi phục 0.3.2 → chạy lại'); } finally { await g.close(); }
});

test('W6: PATCH /v1/devices/{id} — báo phiên bản sau nâng cấp; upgradeRecommended chỉ khi máy chủ công bố bản mới hơn; kiểm đầu vào; thiết bị người khác/đã thu hồi bị chặn', async () => {
  const getRec = () => superDb(async (c) => (await c.query(`select value from eos.db_meta where key = 'extension_recommended_version'`)).rows[0].value);
  const setRec = (v) => superDb((c) => c.query(`update eos.db_meta set value = $1 where key = 'extension_recommended_version'`, [v]));
  const before = await getRec();
  const g = await gateway();
  try {
    const u = await user13(g.url);
    const other = await user13(g.url);
    const st = () => api(g.url, u.token, 'GET', `/v1/sync/status?deviceId=${u.deviceId}`);
    assert.equal((await st()).body.upgradeRecommended, false, 'chưa công bố bản khuyến nghị → không đề xuất');

    await setRec('0.5.0');
    let s = (await st()).body;
    assert.equal(s.recommendedExtensionVersion, '0.5.0');
    assert.equal(s.upgradeRecommended, true, 'thiết bị khai báo 0.4.0 < 0.5.0');

    const r = await api(g.url, u.token, 'PATCH', `/v1/devices/${u.deviceId}`, { extensionVersion: '0.5.0', schemaVersion: '1.3.0' });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.body, { deviceId: u.deviceId, extensionVersion: '0.5.0', schemaVersion: '1.3.0' });
    s = (await st()).body;
    assert.equal(s.upgradeRecommended, false, 'đã báo 0.5.0 → hết đề xuất');
    const row = await superDb(async (c) => (await c.query('select extension_version, schema_version from eos.devices where device_id = $1', [u.deviceId])).rows[0]);
    assert.deepEqual(row, { extension_version: '0.5.0', schema_version: '1.3.0' });

    for (const [body, field] of [
      [{ extensionVersion: '0.5', schemaVersion: '1.3.0' }, 'extensionVersion'],
      [{ extensionVersion: '0.5.0', schemaVersion: 'x' }, 'schemaVersion'],
      [{ extensionVersion: '0.5.0' }, 'schemaVersion'],
    ]) {
      const bad = await api(g.url, u.token, 'PATCH', `/v1/devices/${u.deviceId}`, body);
      assert.equal(bad.status, 400, JSON.stringify(body));
      assert.equal(bad.body.error.field, field);
    }
    assert.equal((await api(g.url, u.token, 'PATCH', '/v1/devices/not-a-uuid', { extensionVersion: '0.5.0', schemaVersion: '1.3.0' })).status, 400);
    const foreign = await api(g.url, other.token, 'PATCH', `/v1/devices/${u.deviceId}`, { extensionVersion: '9.9.9', schemaVersion: '1.3.0' });
    assert.equal(foreign.status, 403, 'thiết bị của người khác: ' + foreign.text);
    assert.equal((await superDb(async (c) => (await c.query('select extension_version from eos.devices where device_id = $1', [u.deviceId])).rows[0].extension_version)), '0.5.0', 'không bị người khác sửa');
    assert.equal((await api(g.url, null, 'PATCH', `/v1/devices/${u.deviceId}`, { extensionVersion: '0.5.0', schemaVersion: '1.3.0' })).status, 401);

    await api(g.url, u.token, 'POST', `/v1/devices/${u.deviceId}/revoke`, {});
    const revoked = await api(g.url, u.token, 'PATCH', `/v1/devices/${u.deviceId}`, { extensionVersion: '0.5.1', schemaVersion: '1.3.0' });
    assert.equal(revoked.status, 403);
    assert.equal(revoked.body.error.code, 'device_revoked');
  } finally {
    await setRec(before);
    await g.close();
  }
});
