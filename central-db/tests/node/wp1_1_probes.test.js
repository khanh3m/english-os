'use strict';
/* WP1.1 — TÁI HIỆN 14 adversarial probe của Antigravity (báo cáo WP1_ANTIGRAVITY_QA_REPORT.md, QA commit 490b515).
 * Script gốc của Antigravity nằm ngoài repo → viết lại theo mô tả trong báo cáo, khẳng định HÀNH VI ĐÚNG (sau sửa).
 * Chạy trên decfbc8 → các probe B1/B2/B3/C1/C2/E/G/H/J thất bại (bằng chứng "trước sửa", xem WP1_1_REMEDIATION_REPORT.md).
 * PROBE-E4 (nhập JSON phía extension) ở lac-copilot/tests/unit/wp1_1Remediation.test.js (R04-1/R04-2).
 * Dữ liệu 100% tổng hợp, chỉ database cục bộ dùng-một-lần. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

const ROOT = path.resolve(__dirname, '../..');
const VECTORS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/extension/knowledge-v13-vectors.json'), 'utf8'));
const KM = require(path.resolve(ROOT, '../lac-copilot/extension/src/shared/knowledgeModel.js'));
const DAY = 86400000;
const T0 = 1797386581000;
const quiet = { log: () => {} };
const urlFor = (name) => { const u = new URL(L.url()); u.pathname = '/' + name; return u.toString(); };
let db, bk, c;

function k13(id, type, title, over = {}) {
  return {
    knowledgeId: id, type, title, fields: { term: title, meaning: 'nghĩa tổng hợp' }, note: '', tags: [], errorCategory: null,
    source: null, mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
    createdAt: T0, updatedAt: T0, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed',
    learningStatus: 'new', ...over,
  };
}
function rev(id, kid, grade, at, seq, install, over = {}) {
  return { reviewId: id, knowledgeId: kid, kind: 'graded', grade, status: null, reviewedAt: at, installId: install, clientSeq: seq,
           effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: at, testData: false, ...over };
}
const pushLog = (cc, uid, device, entries) =>
  L.asUser(cc, uid, async (q) => (await q.query('select eos.ingest_review_log($1, $2, $3::jsonb) r', [device, L.uuid(), JSON.stringify(entries)])).rows[0].r);
const asU = (uid, sql, params = [], cc = c) => L.asUser(cc, uid, async (q) => (await q.query(sql, params)).rows, { commit: false });
const reason = (r) => r.rejected[0] && r.rejected[0].reason;

/** Người dùng có 1 mục kiến thức + n lượt ôn (đẩy qua đường thật). */
async function userWithLog(n = 1, cc = c) {
  const { uid, device } = await L.syncReadyUser(cc);
  const kid = F.uuid();
  const r = await L.pushEntities(cc, uid, device, 'knowledge', L.wrap([k13(kid, 'vocabulary', 'probe ' + kid.slice(0, 8))]));
  assert.equal(r.counts.accepted, 1, JSON.stringify(r.rejected));
  const inst = F.uuid();
  const base = Date.now() - (n + 2) * DAY;
  if (n > 0) {
    const lr = await pushLog(cc, uid, device, Array.from({ length: n }, (_, i) => rev(F.uuid(), kid, 'good', base + i * DAY, i + 1, inst)));
    assert.equal(lr.counts.accepted, n, JSON.stringify(lr.rejected));
  }
  return { uid, device, kid, inst };
}
const logCount = async (uid) => (await c.query('select count(*)::int n from eos.knowledge_review_log where user_id = $1', [uid])).rows[0].n;

test.before(async () => {
  db = await import(path.join(ROOT, 'scripts', 'db.mjs'));
  bk = await import(path.join(ROOT, 'scripts', 'backup.mjs'));
  c = await L.connect();
});
test.after(async () => {
  await c.end();
  await bk.dropDisposable('eos_probe_upgrade');
});

test('PROBE-A: nâng cấp DB có dữ liệu 10 → 15 migration (0011 + 0012 + 0013 + 0014 + 0015) (1.1/1.2, trùng lịch sử, bia mộ) — snapshot toàn vẹn trước = sau; parity = 0', async () => {
  await db.resetDb('eos_probe_upgrade', { migrateAll: false, ...quiet });
  assert.equal(await db.migrate('eos_probe_upgrade', { to: '20261217000100', ...quiet }), 10);
  const u = await L.connect(urlFor('eos_probe_upgrade'));
  try {
    const { uid, device } = await L.syncReadyUser(u);
    const recs = [];
    for (let i = 0; i < 40; i++) {
      recs.push({ knowledgeId: F.uuid(), type: ['vocabulary', 'grammar', 'tip', 'paraphrase'][i % 4], title: i % 10 === 0 ? 'Trùng lịch sử' : `mục ${i}`,
        fields: { term: `t${i}`, meaningVi: 'x' }, note: '', tags: i % 5 ? [] : ['TOEIC'], errorCategory: null,
        mastery: { level: i % 6, label: null, reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: i === 3,
        createdAt: T0 + i, updatedAt: T0 + i, schemaVersion: i % 10 === 0 ? '1.1.0' : '1.2.0' });
    }
    assert.equal((await L.pushEntities(u, uid, device, 'knowledge', L.wrap(recs))).counts.rejected, 0);
    await L.asUser(u, uid, (q) => q.query(`select eos.delete_my_records('knowledge', array[$1])`, [recs[39].knowledgeId]));
    const snapSql = fs.readFileSync(path.join(ROOT, 'scripts/sql/g1-integrity-snapshot.sql'), 'utf8');
    const before = (await u.query(snapSql)).rows[0].g1_snapshot;
    const revBefore = (await u.query('select knowledge_id, revision, change_seq, mastery_level from eos.knowledge_entries order by knowledge_id')).rows;
    assert.equal(await db.migrate('eos_probe_upgrade', quiet), 5);
    const after = (await u.query(snapSql)).rows[0].g1_snapshot;
    assert.deepEqual(after, before, 'snapMatch');
    const parity = (await u.query(fs.readFileSync(path.join(ROOT, 'scripts/sql/g1-parity-check.sql'), 'utf8'))).rows[0];
    assert.equal(Number(parity.mismatches), 0, 'parityMismatches = 0');
    const revAfter = (await u.query('select knowledge_id, revision, change_seq, mastery_level, learning_status from eos.knowledge_entries order by knowledge_id')).rows;
    assert.deepEqual(revAfter.map((r) => r.revision), revBefore.map((r) => r.revision), 'revision không đổi');
    for (let i = 0; i < revAfter.length; i++) {
      const bumped = String(revAfter[i].change_seq) !== String(revBefore[i].change_seq);
      assert.equal(bumped, revBefore[i].mastery_level >= 4, 'chỉ dòng mastery ≥ 4 nhận change_seq mới');
      assert.equal(revAfter[i].learning_status, revBefore[i].mastery_level >= 4 ? 'reviewing' : 'new');
    }
  } finally { await u.end(); }
});

test('PROBE-B1: eos.delete_my_account_data khi người dùng có nhật ký ôn → THÀNH CÔNG, nhật ký bị xoá', async () => {
  const { uid } = await userWithLog(2);
  const r = await L.asUser(c, uid, async (q) => (await q.query(`select eos.delete_my_account_data('DELETE_MY_ACCOUNT') r`)).rows[0].r);
  assert.equal(r.deleted, true);
  assert.equal(await logCount(uid), 0);
});

test('PROBE-B2: DELETE FROM auth.users (Admin/Dashboard) khi có nhật ký ôn → THÀNH CÔNG, cascade sạch', async () => {
  const { uid } = await userWithLog(2);
  await c.query('delete from auth.users where id = $1', [uid]);
  assert.equal(await logCount(uid), 0);
  assert.equal((await c.query('select count(*)::int n from eos.profiles where user_id = $1', [uid])).rows[0].n, 0);
});

test('PROBE-B3: DELETE FROM eos.devices khi thiết bị là nguồn của nhật ký ôn → THÀNH CÔNG; nhật ký giữ nguyên nội dung, chỉ mất liên kết thiết bị', async () => {
  const { uid, device } = await userWithLog(3);
  const cols = 'review_id, knowledge_id, kind, grade, status, reviewed_at, effective_at, clock_skew, install_id, client_seq, content_hash, test_data, schema_version, received_at, change_seq';
  const before = (await c.query(`select ${cols} from eos.knowledge_review_log where user_id = $1 order by review_id`, [uid])).rows;
  await c.query('delete from eos.devices where user_id = $1 and device_id = $2', [uid, device]);
  const after = (await c.query(`select ${cols}, source_device_id from eos.knowledge_review_log where user_id = $1 order by review_id`, [uid])).rows;
  assert.equal(after.length, 3);
  assert.ok(after.every((r) => r.source_device_id === null));
  assert.deepEqual(after.map(({ source_device_id, ...r }) => r), before, 'mọi cột nội dung bất biến');
});

test('PROBE-C1: 20 lượt good liên tiếp (cách 1 ngày) — ingest 20/20; knowledge_srs_replay KHÔNG tràn số, khớp JS (vector srsLong, SRS v2)', async () => {
  const { uid, kid } = await userWithLog(20);
  const [{ r }] = await asU(uid, 'select eos.knowledge_srs_replay($1) r', [kid]);
  const v = VECTORS.srsLong.cases.find((x) => x[0] === 'g' && x[1] === 20);
  assert.deepEqual([r.srs.intervalDays, Math.round(r.srs.ease * 100), r.srs.lapses, r.srs.streak, r.learningStatus, r.masteryLevel], v.slice(2, 8));
});

test('PROBE-C2: biên 19 lượt good — nhật ký đã ingest khớp JS (v2: lượt cách 1 ngày phần lớn là ôn sớm); chuỗi đúng hạn chạm kẹp 3650 (không còn 18 673 833), dueAt ≤ năm 2100 + 10 năm', async () => {
  const { uid, kid } = await userWithLog(19);
  const [{ r }] = await asU(uid, 'select eos.knowledge_srs_replay($1) r', [kid]);
  const v = VECTORS.srsLong.cases.find((x) => x[0] === 'g' && x[1] === 19);
  assert.ok(v, 'vector srsLong g × 19');
  assert.deepEqual([r.srs.intervalDays, Math.round(r.srs.ease * 100), r.srs.lapses, r.srs.streak, r.learningStatus, r.masteryLevel], v.slice(2, 8));
  // Từ SRS v2 (ADR-0007) chỉ lượt ĐÚNG HẠN mới giãn khoảng; nhật ký ingest không thể ở tương lai xa → kiểm biên tràn số
  // trên hàm thuần eos.srs_replay với mỗi lượt đúng vào dueAt trước đó (vector srsOnTime dùng chung với JS).
  const es = [];
  let at = VECTORS.srsOnTime.t0;
  for (let i = 0; i < 16; i++) {
    es.push({ reviewId: '00000000-0000-4000-8000-' + i.toString(16).padStart(12, '0'), knowledgeId: kid, kind: 'graded', grade: 'good', status: null,
      reviewedAt: at, installId: VECTORS.srsOnTime.installId, clientSeq: i + 1 });
    at = (await c.query('select eos.srs_replay($1::jsonb) r', [JSON.stringify(es)])).rows[0].r.srs.dueAt;
  }
  const on = (await c.query('select eos.srs_replay($1::jsonb) r', [JSON.stringify(es)])).rows[0].r;
  assert.equal(on.srs.intervalDays, 3650);
  assert.ok(on.srs.dueAt <= 4102444800000 + 3650 * DAY);
});

test('PROBE-D: RLS / cách ly A–B / anon / security_invoker / hàm nội bộ bị revoke / export_page không lộ user_id', async () => {
  const a = await userWithLog(1);
  const b = await L.syncReadyUser(c);
  const seen = await asU(b.uid, `select (select count(*) from eos.knowledge_review_log)::int l, (select count(*) from eos.v_knowledge_progress)::int v,
    (select count(*) from eos.knowledge_entries)::int k, eos.knowledge_srs_replay($1) s, eos.get_entity('knowledge', $1::text) e`, [a.kid]);
  assert.deepEqual([seen[0].l, seen[0].v, seen[0].k, seen[0].s.srs, seen[0].e], [0, 0, 0, null, null]);
  const page = await asU(a.uid, `select eos.export_page('knowledge_review_log', null, 50, now(),
    (select coalesce(data_generation, 0) from eos.profiles where user_id = auth.uid())) p`);
  assert.equal(page[0].p.items.length, 1);
  assert.ok(!JSON.stringify(page[0].p).includes(a.uid), 'không lộ user_id');
  for (const sql of ['select 1 from eos.knowledge_review_log', 'select 1 from eos.v_knowledge_progress', `select eos.knowledge_srs_replay(gen_random_uuid())`,
                     `select eos.ingest_review_log(gen_random_uuid(), gen_random_uuid(), '[]')`]) {
    await assert.rejects(L.asRole(c, 'anon', (q) => q.query(sql)), /permission denied/, `anon: ${sql}`);
  }
  for (const sql of [`select eos.knowledge_precheck(gen_random_uuid(), '{}')`, 'select eos.ts_ms(now())']) {
    await assert.rejects(asU(a.uid, sql), /permission denied/, `authenticated: ${sql}`);
  }
  const inv = (await c.query(`select reloptions from pg_class where oid = 'eos.v_knowledge_progress'::regclass`)).rows[0].reloptions;
  assert.ok(inv.includes('security_invoker=true'));
});

test('PROBE-E: provenance_immutable — đổi generatorVersion bị chặn; ruleId:null (≡ không gửi) KHÔNG bị chặn nhầm; đổi type ở 1.3 được nhận', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const kid = F.uuid();
  const prov = { generator: 'import', generatorVersion: '1.0.0', createdAt: 1797386400000, editedByUser: false };
  const base = k13(kid, 'vocabulary', 'provenance probe', { origin: 'import', provenance: prov });
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([base]))).counts.accepted, 1);
  const bad = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([{ ...base, provenance: { ...prov, generatorVersion: '2.0.0' }, updatedAt: T0 + 1 }], 1));
  assert.equal(reason(bad), 'provenance_immutable');
  const ok = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([{ ...base, provenance: { ...prov, ruleId: null, editedByUser: true }, updatedAt: T0 + 2 }], 1));
  assert.equal(ok.counts.accepted, 1, JSON.stringify(ok.rejected));
  const row = (await c.query('select provenance from eos.knowledge_entries where knowledge_id = $1', [kid])).rows[0];
  assert.deepEqual(row.provenance, { ...prov, editedByUser: true }, 'lưu dạng chuẩn (không có khoá null)');
  const t = await L.pushEntities(c, uid, device, 'knowledge', L.wrap([{ ...base, type: 'collocation', provenance: { ...prov, editedByUser: true }, updatedAt: T0 + 3 }], 2));
  assert.equal(t.counts.accepted, 1, 'đổi type ở 1.3 được nhận (thiết kế)');
});

test('PROBE-F: parity chuẩn hoá khoá JS ↔ SQL trên Unicode (NFC/NFD tiếng Việt, "to the address", "ĐỊA CHỈ", emoji); T6 độ dài emoji', async () => {
  const cases = [['vocabulary', 'Địa chỉ'], ['vocabulary', 'Địa chỉ'.normalize('NFD')], ['vocabulary', 'to the address'], ['vocabulary', 'ĐỊA CHỈ'],
    ['phrasalVerb', 'To Look Into'], ['idiom', 'Pull Someone’s Leg'], ['collocation', 'make something clear…'], ['vocabulary', '😀 smile 😀'],
    ['grammar', '  Câu   điều kiện loại 2!! '], ['vocabulary', 'the cafe\u0301']];
  const diffs = [];
  for (const [type, title] of cases) {
    const sql = (await c.query('select eos.knowledge_normalized_key($1, $2) k', [type, title])).rows[0].k;
    if (sql !== KM.normalizeKey(type, title)) diffs.push({ type, title, sql, js: KM.normalizeKey(type, title) });
  }
  assert.deepEqual(diffs, []);
  const emoji = '😀'.repeat(30);
  assert.equal(KM.senseKeyError(emoji), 'invalid_sense_key', 'JS đếm UTF-16 (60) → chặn (T6, an toàn phía client)');
  assert.equal((await c.query('select char_length($1) n', [emoji])).rows[0].n, 30, 'SQL đếm code point (30)');
});

test('PROBE-G: lệch đồng hồ (biên 5 phút), chống giả mạo effectiveAt/clockSkew, testData là nội dung, bản nháp/ngữ cảnh', async () => {
  const { uid, device, kid, inst } = await userWithLog(1);
  const now = Date.now();
  const within = rev(F.uuid(), kid, 'good', now + 4 * 60000, 10, inst, { effectiveAt: 946684800000, clockSkew: true });
  const beyond = rev(F.uuid(), kid, 'good', now + 6 * 60000, 11, inst);
  assert.equal((await pushLog(c, uid, device, [within, beyond])).counts.accepted, 2);
  const rows = (await c.query('select review_id, clock_skew, effective_at, reviewed_at from eos.knowledge_review_log where review_id = any($1::uuid[]) order by client_seq',
    [[within.reviewId, beyond.reviewId]])).rows;
  assert.deepEqual(rows.map((r) => r.clock_skew), [false, true], '+4 phút: không kẹp; +6 phút: kẹp + cờ');
  assert.equal(rows[0].effective_at.getTime(), rows[0].reviewed_at.getTime(), 'effectiveAt/clockSkew client gửi bị bỏ qua');
  // testData: cùng reviewId, đổi cờ theo cả hai chiều → review_conflict (không âm thầm bỏ cờ)
  const e = rev(F.uuid(), kid, 'good', now - 1000, 12, inst);
  assert.equal((await pushLog(c, uid, device, [e])).counts.accepted, 1);
  assert.equal(reason(await pushLog(c, uid, device, [{ ...e, testData: true }])), 'review_conflict', 'false → true');
  const t = await userWithLog(0);
  const tk = F.uuid();
  await L.pushEntities(c, t.uid, t.device, 'knowledge', L.wrap([k13(tk, 'vocabulary', 'mục test', { testData: true, testDataReason: 'synthetic' })]));
  const te = rev(F.uuid(), tk, 'good', now - 1000, 1, inst, { testData: true });
  assert.equal((await pushLog(c, t.uid, t.device, [te])).counts.accepted, 1);
  assert.equal(reason(await pushLog(c, t.uid, t.device, [{ ...te, testData: false }])), 'review_conflict', 'true → false');
  assert.equal(reason(await pushLog(c, uid, device, [rev(F.uuid(), kid, 'good', now - 900, 13, inst, { testData: true })])), 'test_data_mismatch',
    'lượt ôn test trên mục thật bị từ chối');
  // bản nháp / gợi ý bị từ chối / ngữ cảnh > 500
  for (const st of ['draft', 'rejected']) {
    assert.equal(reason(await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(F.uuid(), 'tip', 'nháp ' + st, { reviewState: st })]))), 'draft_not_syncable');
  }
  const ctx = { text: 'x'.repeat(501), authoredBy: 'user', sourceKind: 'own_sentence' };
  assert.equal(reason(await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(F.uuid(), 'tip', 'ctx', { context: ctx })]))), 'invalid_context');
});

test('PROBE-H: remote.mjs verify — trạng thái sau Phase 5B (eos_api LOGIN) ĐẠT; vẫn chặn INHERIT/SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/quyền DB', async () => {
  const R = await import(path.join(ROOT, 'scripts', 'remote.mjs'));
  assert.equal(typeof R.verifyChecks, 'function', 'remote.mjs xuất verifyChecks (kiểm được không cần mạng)');
  const okRole = { login: true, inherit: false, super: false, bypassrls: false, createrole: false, createdb: false, replication: false, db_create: false, db_connect: true };
  const base = { history_rows: 15, db_version: '0.3.4', srs_algorithm_version: '2', tables: 21, tables_without_rls: 0, anon_usage: false, anon_select_tables: 0,
    authenticated_direct_write_tables: 0, definer_without_empty_search_path: 0, eos_api: okRole, eos_api_member_of: ['authenticated'], checksum_rows: 15 };
  const failed = (r, stage) => R.verifyChecks(r, { stage }).filter((x) => !x.ok).map((x) => x.name);
  const v1 = { srs_algorithm_version: null }; // trước 0014: khoá srs_algorithm_version phải vắng
  assert.deepEqual(failed(base, 'post-5b'), [], 'sau Phase 5B (LOGIN=true) đạt — G1 đầy đủ 0011–0015');
  assert.deepEqual(failed({ ...base, ...v1, history_rows: 10, db_version: '0.2.0', tables: 20, checksum_rows: 10 }, 'post-5b'), [], 'trước G1 (10 migration) đạt');
  assert.deepEqual(failed({ ...base, ...v1, history_rows: 11, db_version: '0.3.0', tables: 21, checksum_rows: 11 }, 'post-5b'), [], 'dừng giữa 0011 và 0012 là trạng thái hợp lệ');
  assert.ok(failed({ ...base, ...v1, history_rows: 12, db_version: '0.3.0' }, 'post-5b').length > 0, '12 migration mà db_version 0.3.0 → lệch');
  assert.deepEqual(failed({ ...base, ...v1, history_rows: 12, db_version: '0.3.1', checksum_rows: 12 }, 'post-5b'), [], 'dừng sau 0012 (G1 cũ) là trạng thái hợp lệ');
  assert.ok(failed({ ...base, ...v1, history_rows: 13, db_version: '0.3.1' }, 'post-5b').length > 0, '13 migration mà db_version 0.3.1 → lệch');
  assert.deepEqual(failed({ ...base, ...v1, history_rows: 13, db_version: '0.3.2', checksum_rows: 13 }, 'post-5b'), [], 'dừng sau 0013 là trạng thái hợp lệ');
  assert.deepEqual(failed({ ...base, history_rows: 14, db_version: '0.3.3', checksum_rows: 14 }, 'post-5b'), [], 'dừng sau 0014 là trạng thái hợp lệ');
  assert.ok(failed({ ...base, history_rows: 14, db_version: '0.3.2', checksum_rows: 14 }, 'post-5b').length > 0, '14 migration mà db_version 0.3.2 → lệch');
  assert.ok(failed({ ...base, history_rows: 15, db_version: '0.3.3' }, 'post-5b').length > 0, '15 migration mà db_version 0.3.3 → lệch');
  assert.ok(failed({ ...base, history_rows: 16, db_version: '0.3.4', checksum_rows: 16 }, 'post-5b').length > 0, 'số migration lạ → lệch');
  // G1-F-04: verify kiểm metadata thuật toán SRS (0014+ phải = '2'; trước 0014 phải vắng)
  assert.ok(failed({ ...base, srs_algorithm_version: null }, 'post-5b').length > 0, '15 migration mà thiếu srs_algorithm_version → lệch');
  assert.ok(failed({ ...base, srs_algorithm_version: '1' }, 'post-5b').length > 0, 'srs_algorithm_version 1 → lệch');
  assert.ok(failed({ ...base, history_rows: 14, db_version: '0.3.3', checksum_rows: 14, srs_algorithm_version: null }, 'post-5b').length > 0, '14 thiếu metadata v2 → lệch');
  assert.ok(failed({ ...base, history_rows: 13, db_version: '0.3.2', checksum_rows: 13 }, 'post-5b').length > 0, '13 mà đã có metadata v2 → lệch');
  assert.deepEqual(failed({ ...base, eos_api: { ...okRole, login: false, db_connect: true } }, 'pre-5b'), [], 'trước bước đặt mật khẩu đạt ở pre-5b');
  assert.ok(failed({ ...base, eos_api: { ...okRole, login: false } }, 'post-5b').length > 0, 'post-5b mà NOLOGIN → lệch trạng thái');
  assert.ok(failed(base, 'pre-5b').length > 0, 'pre-5b mà LOGIN → lệch trạng thái');
  for (const k of ['inherit', 'super', 'bypassrls', 'createrole', 'createdb', 'replication', 'db_create']) {
    assert.ok(failed({ ...base, eos_api: { ...okRole, [k]: true } }, 'post-5b').length > 0, `chặn ${k}`);
  }
  assert.ok(failed({ ...base, eos_api_member_of: ['authenticated', 'service_role'] }, 'post-5b').length > 0, 'chặn thành viên thêm');
  assert.ok(failed({ ...base, eos_api: null }, 'post-5b').length > 0, 'thiếu eos_api');
  assert.throws(() => R.verifyChecks(base, { stage: 'whatever' }), /stage/);
  // Chạy CHÍNH truy vấn verify trên DB cục bộ thật (không mạng): vừa áp migration = pre-5b đạt, post-5b lệch;
  // giả lập bước 5B (LOGIN) trong giao dịch rồi ROLLBACK: post-5b đạt; thêm CREATEDB → bị chặn.
  const live = async () => (await c.query(R.VERIFY_SQL)).rows[0];
  assert.deepEqual(R.verifyChecks(await live(), { stage: 'pre-5b' }).filter((x) => !x.ok).map((x) => x.name), [], 'DB cục bộ vừa áp: pre-5b đạt');
  assert.ok(R.verifyChecks(await live(), { stage: 'post-5b' }).some((x) => !x.ok), 'DB cục bộ vừa áp: post-5b lệch (NOLOGIN)');
  await c.query('begin');
  try {
    await c.query('alter role eos_api login');
    assert.deepEqual(R.verifyChecks(await live(), { stage: 'post-5b' }).filter((x) => !x.ok).map((x) => x.name), [], 'sau 5B giả lập: post-5b đạt');
    await c.query('alter role eos_api createdb');
    assert.ok(R.verifyChecks(await live(), { stage: 'post-5b' }).some((x) => !x.ok && /CREATEDB/.test(x.name)), 'CREATEDB bị chặn');
  } finally {
    await c.query('rollback');
  }
});

test('PROBE-I: bia mộ — xoá chọn lọc cascade nhật ký; đẩy muộn 1.2/1.3/nhật ký → deleted_on_server; UUID mới được nhận; xoá toàn bộ → EOS10', async () => {
  const { uid, device, kid, inst } = await userWithLog(2);
  await L.asUser(c, uid, (q) => q.query(`select eos.delete_my_records('knowledge', array[$1])`, [kid]));
  assert.equal(await logCount(uid), 0);
  const v12 = { ...k13(kid, 'vocabulary', 'late'), schemaVersion: '1.2.0' };
  for (const k of ['senseKey', 'context', 'provenance', 'reviewState', 'learningStatus']) delete v12[k];
  assert.equal(reason(await L.pushEntities(c, uid, device, 'knowledge', L.wrap([v12]))), 'deleted_on_server');
  assert.equal(reason(await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(kid, 'vocabulary', 'late')]))), 'deleted_on_server');
  assert.equal(reason(await pushLog(c, uid, device, [rev(F.uuid(), kid, 'good', Date.now() - 100, 9, inst)])), 'deleted_on_server');
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([k13(F.uuid(), 'vocabulary', 'late')]))).counts.accepted, 1, 'UUID mới được nhận');
  await L.asUser(c, uid, (q) => q.query(`select eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')`));
  await assert.rejects(pushLog(c, uid, device, [rev(F.uuid(), F.uuid(), 'good', Date.now() - 100, 10, inst)]), (e) => e.code === 'EOS10');
});

test('PROBE-J: hai thiết bị 0.3.1 (1.2) và 0.4.0 (1.3) — phép chiếu 1.2, cột 1.3 được giữ; upgradeRecommended KHÔNG bật trước khi có bản phát hành', async () => {
  const { uid, device } = await L.syncReadyUser(c);
  const d04 = await L.asUser(c, uid, async (q) => (await q.query(`select eos.register_device('Máy mới', '0.4.0', '1.3.0') id`)).rows[0].id);
  const kid = F.uuid();
  const ins = F.uuid();
  const ctx = { text: 'I will address the issue.', authoredBy: 'user', sourceKind: 'own_sentence' };
  await L.pushEntities(c, uid, d04, 'knowledge', L.wrap([k13(kid, 'vocabulary', 'address', { senseKey: 'v. giải quyết', context: ctx }), k13(ins, 'insight', 'nhận xét')]));
  const [{ p }] = await asU(uid, `select eos.pull_entities('knowledge', 0, 50) p`);
  assert.ok(p.items.every((i) => i.record.type !== 'insight' && !('senseKey' in i.record)), '0.3.1 không thấy insight / trường 1.3');
  const rec = p.items.find((i) => i.key === kid);
  assert.equal((await L.pushEntities(c, uid, device, 'knowledge', L.wrap([{ ...rec.record, note: 'sửa ở 0.3.1', updatedAt: T0 + 9 }], rec.revision))).counts.accepted, 1);
  const row = (await c.query('select sense_key, context, learning_status, note from eos.knowledge_entries where knowledge_id = $1', [kid])).rows[0];
  assert.deepEqual(row, { sense_key: 'v. giải quyết', context: ctx, learning_status: 'new', note: 'sửa ở 0.3.1' });
  const st = async (d) => (await asU(uid, 'select eos.sync_status($1) s', [d]))[0].s;
  assert.equal((await st(device)).upgradeRecommended, false, 'F-09: 0.3.1 không được nhắc nâng cấp khi chưa có bản phát hành tương thích');
  assert.equal((await st(d04)).upgradeRecommended, false);
});
