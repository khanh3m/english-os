// Nhóm WP8 — GET /v1/knowledge/progress và GET /v1/knowledge/due (Phase 6C WP8.2, chỉ đọc). Stack CỤC BỘ thật (Postgres 14 migration
// + GoTrue + SMTP giả). Chỉ dữ liệu TỔNG HỢP. Không có thao tác remote nào. Không thêm migration: API dùng bảng 0011 + hàm 0014.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gateway, signIn, api, uuid, superDb } from './helpers.js';
import { DUE_GROUPS, KNOWLEDGE_GROUPS } from '../supabase/functions/_shared/eos/knowledgeProgress.js';

const require = createRequire(import.meta.url);
const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'lac-copilot', 'extension', 'src', 'shared');
const RE = require(path.join(EXT, 'reviewEngine.js'));
const C = require(path.join(EXT, 'constants.js'));

const DAY = 86400000;
const HOUR = 3600000;
const INSTALL = '00000000-0000-4000-8000-0000000000b8';
const TZ_OFFSET_VN = 420; // Asia/Ho_Chi_Minh: UTC+7, không DST

function k13(type, title, createdAt, over = {}) {
  return {
    knowledgeId: uuid(), type, title, fields: { term: title, meaning: 'nghĩa tổng hợp' }, note: '', tags: ['wp8'], errorCategory: null,
    source: null, mastery: { level: 1, label: 'Đã xem', reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: false,
    createdAt, updatedAt: createdAt, schemaVersion: '1.3.0', senseKey: '', context: null, provenance: null, reviewState: 'confirmed',
    learningStatus: 'new', ...over,
  };
}
let seq = 0;
/** Cách đây `ms`, nhưng không lùi quá đầu ngày hôm nay giờ VN — nếu không, chạy test ngay sau nửa đêm VN (17:00Z) thì lượt ôn "vừa xong" rơi
 *  sang hôm qua và mục (hạn +1 ngày) thành "đến hạn hôm nay" một cách ĐÚNG ĐẮN, làm sai giả định của dữ liệu mẫu. */
const todayVN = (now, ms) => now - Math.min(ms, Math.floor(((now + 7 * 3600000) % 86400000) / 2));
function rev(knowledgeId, at, over = {}) {
  seq += 1;
  return { reviewId: uuid(), knowledgeId, kind: 'graded', grade: 'good', status: null, reviewedAt: at, installId: INSTALL, clientSeq: seq,
    effectiveAt: null, clockSkew: false, schemaVersion: '1.3.0', createdAt: at, testData: false, ...over };
}
async function user13(base, tz = 'Asia/Ho_Chi_Minh') {
  const u = await signIn(base);
  await api(base, u.token, 'PATCH', '/v1/me', { timezone: tz });
  u.deviceId = (await api(base, u.token, 'POST', '/v1/devices', { label: 'Máy WP8', extensionVersion: '0.4.0', schemaVersion: '1.3.0' })).body.deviceId;
  for (const type of ['remote_sync_activity', 'remote_sync_knowledge']) {
    await api(base, u.token, 'POST', '/v1/consent', { type, granted: true, policyVersion: '2026-12-20' });
  }
  return u;
}
async function pushK(base, u, records) {
  for (let i = 0; i < records.length; i += 50) {
    const r = await api(base, u.token, 'POST', '/v1/sync/entities/knowledge', { deviceId: u.deviceId, batchId: uuid(), records: records.slice(i, i + 50).map((record) => ({ record })) });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.counts.rejected, 0, r.text);
  }
}
async function pushR(base, u, entries) {
  for (let i = 0; i < entries.length; i += 50) {
    const r = await api(base, u.token, 'POST', '/v1/sync/review-log', { deviceId: u.deviceId, batchId: uuid(), entries: entries.slice(i, i + 50) });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.counts.rejected, 0, r.text);
  }
}
async function pullAll(base, u, p, extra = '') {
  const out = [];
  let after = 0;
  for (let i = 0; i < 100; i++) {
    const r = await api(base, u.token, 'GET', `${p}?after=${after}&limit=100${extra}`);
    assert.equal(r.status, 200, r.text);
    out.push(...r.body.items.map((x) => x.record));
    if (!r.body.hasMore) return out;
    after = r.body.nextCursor;
  }
  throw new Error('pullAll: quá nhiều trang');
}
async function dueAll(base, u, group, limit = 200) {
  const items = [];
  let after = '';
  let pages = 0;
  for (;;) {
    const r = await api(base, u.token, 'GET', `/v1/knowledge/due?group=${group}&limit=${limit}${after ? `&after=${encodeURIComponent(after)}` : ''}`);
    assert.equal(r.status, 200, r.text);
    items.push(...r.body.items);
    pages += 1;
    if (!r.body.hasMore) return { items, pages, total: r.body.total };
    assert.ok(r.body.nextCursor, 'hasMore thì phải có con trỏ');
    after = r.body.nextCursor;
    assert.ok(pages < 200);
  }
}
async function withDbVersion(v, fn) {
  const cur = await superDb(async (c) => (await c.query(`select value from eos.db_meta where key = 'db_version'`)).rows[0].value);
  await superDb((c) => c.query(`update eos.db_meta set value = $1 where key = 'db_version'`, [v]));
  try { return await fn(); } finally { await superDb((c) => c.query(`update eos.db_meta set value = $1 where key = 'db_version'`, [cur])); }
}

// Bộ dữ liệu đa dạng: đủ 6 nhóm ôn + 3 lý do loại + dữ liệu thử (mục và lượt ôn).
async function seedVaried(base, u) {
  const now = Date.now();
  const mk = (type, title, ageDays, over) => k13(type, title, now - ageDays * DAY, over);
  const K = {
    fresh: mk('vocabulary', 'invoice', 2),
    fresh2: mk('collocation', 'make a decision', 1),
    overdue: mk('vocabulary', 'receipt', 40),
    today: mk('phrasalVerb', 'carry out', 10),
    weak: mk('idiom', 'break the ice', 10),
    strong: mk('grammar', 'present perfect', 30, { fields: { pattern: 'have + V3', usage: 'kinh nghiệm' } }),
    manual: mk('vocabulary', 'deadline', 20),
    storedMastered: mk('vocabulary', 'agenda', 20, { learningStatus: 'mastered' }),
    archivedLog: mk('vocabulary', 'memo', 20),
    archivedStored: mk('vocabulary', 'fax', 20, { learningStatus: 'archived' }),
    incomplete: mk('vocabulary', 'ledger', 5, { fields: { term: 'ledger' } }),
    note: mk('insight', 'Tôi hay nhầm thì', 5, { fields: { text: 'nhận xét tổng hợp' } }),
    tip: mk('tip', 'Đọc câu hỏi trước', 3, { fields: { tipText: 'mẹo tổng hợp' } }),
    skew: mk('vocabulary', 'warehouse', 15),
    testItem: mk('vocabulary', 'testword', 3, { testData: true }),
  };
  await pushK(base, u, Object.values(K));
  const L = [];
  // overdue: 3 lượt "good" cách đây lâu → hạn đã qua trước hôm nay
  L.push(rev(K.overdue.knowledgeId, now - 35 * DAY), rev(K.overdue.knowledgeId, now - 33 * DAY), rev(K.overdue.knowledgeId, now - 25 * DAY));
  // today/overdue: một lượt "good" cách đây 1 ngày (khoảng 1 ngày → đến hạn quanh hôm nay)
  L.push(rev(K.today.knowledgeId, now - 1 * DAY - 2 * HOUR));
  // weak: trả lời "again" gần đây
  L.push(rev(K.weak.knowledgeId, now - 3 * DAY), rev(K.weak.knowledgeId, todayVN(now, 2 * HOUR), { grade: 'again' }));
  // strong: nhiều lượt good, hạn ở tương lai
  for (const d of [28, 26, 22, 14, 3]) L.push(rev(K.strong.knowledgeId, now - d * DAY));
  // manual: đánh dấu đã thuộc
  L.push(rev(K.manual.knowledgeId, now - 6 * DAY), rev(K.manual.knowledgeId, now - 5 * DAY, { kind: 'status_set', grade: null, status: 'mastered' }));
  // archivedLog: lưu trữ theo nhật ký
  L.push(rev(K.archivedLog.knowledgeId, now - 4 * DAY, { kind: 'status_set', grade: null, status: 'archived' }));
  // tip: một lượt hôm nay
  L.push(rev(K.tip.knowledgeId, now - 10 * 60000));
  // dữ liệu thử: lượt ôn trên mục thử không được tính (lượt ôn test_data trên mục THẬT bị máy chủ từ chối: test_data_mismatch — xem P7)
  L.push(rev(K.testItem.knowledgeId, now - HOUR, { testData: true }));
  // đồng hồ chạy nhanh: lượt ôn báo ở tương lai 2 ngày (máy chủ kẹp effectiveAt)
  L.push(rev(K.skew.knowledgeId, now + 2 * DAY));
  await pushR(base, u, L);
  return K;
}

test('P1: auth bắt buộc — thiếu/sai token → 401; chỉ GET (POST → 405)', async () => {
  const g = await gateway();
  try {
    for (const p of ['/v1/knowledge/progress', '/v1/knowledge/due', '/v1/knowledge/due?group=all']) {
      const a = await api(g.url, null, 'GET', p);
      assert.equal(a.status, 401, `${p}: ${a.text}`);
      const b = await api(g.url, 'garbage.not.valid', 'GET', p);
      assert.equal(b.status, 401, `${p}: ${b.text}`);
    }
    const u = await signIn(g.url);
    assert.equal((await api(g.url, u.token, 'POST', '/v1/knowledge/progress', {})).status, 405);
    assert.equal((await api(g.url, u.token, 'POST', '/v1/knowledge/due', {})).status, 405);
  } finally { await g.close(); }
});

test('P2: kho trống — số 0 thật (không null giả, không dữ liệu mẫu), SRS v2, múi giờ hồ sơ, lịch 6 tuần + 7 ngày', async () => {
  const g = await gateway();
  try {
    const u = await user13(g.url);
    const p = await api(g.url, u.token, 'GET', '/v1/knowledge/progress');
    assert.equal(p.status, 200, p.text);
    assert.equal(p.body.timezone, 'Asia/Ho_Chi_Minh');
    assert.equal(p.body.srsAlgorithmVersion, 2);
    assert.equal(p.body.testDataExcluded, true);
    assert.deepEqual(p.body.totals, { knowledge: 0, eligible: 0, testData: 0 });
    assert.deepEqual(p.body.counts, { overdue: 0, dueToday: 0, due: 0, new: 0, consolidate: 0, mastered: 0, upcoming: 0 });
    assert.equal(p.body.weeks.length, 6);
    assert.equal(p.body.weeks.at(-1).label, 'Tuần này');
    assert.equal(p.body.upcoming.length, 7);
    assert.equal(p.body.trendReady, false);
    assert.equal(p.body.trend, null);
    assert.equal(p.body.byGroup.length, KNOWLEDGE_GROUPS.length);
    assert.ok(!('percent' in p.body) && !JSON.stringify(p.body).match(/toeic\s*score|predict/i), 'không phần trăm năng lực / dự đoán điểm');
    // nửa đêm theo giờ VN = 17:00Z hôm trước
    assert.match(p.body.dayStart, /T17:00:00\.000Z$/);
    const d = await api(g.url, u.token, 'GET', '/v1/knowledge/due');
    assert.equal(d.status, 200, d.text);
    assert.deepEqual(d.body.items, []);
    assert.equal(d.body.group, 'due');
    assert.equal(d.body.hasMore, false);
    assert.equal(d.body.nextCursor, null);
    // Người dùng chưa có hồ sơ → múi giờ mặc định UTC
    const bare = await signIn(g.url);
    const pb = await api(g.url, bare.token, 'GET', '/v1/knowledge/progress');
    assert.equal(pb.status, 200, pb.text);
    assert.equal(pb.body.timezone, 'UTC');
    assert.match(pb.body.dayStart, /T00:00:00\.000Z$/);
  } finally { await g.close(); }
});

test('P3: so khớp ReviewEngine THẬT của extension (cùng dữ liệu kéo về): nhóm từng mục, đếm, loại trừ, lượt ôn, lịch 7 ngày, theo nhóm', async () => {
  const g = await gateway();
  try {
    const u = await user13(g.url);
    const K = await seedVaried(g.url, u);
    const p = await api(g.url, u.token, 'GET', '/v1/knowledge/progress');
    assert.equal(p.status, 200, p.text);
    const all = await dueAll(g.url, u, 'all', 7);
    const now = Date.parse(p.body.generatedAt);

    // Extension xem đúng dữ liệu máy chủ trả (kéo về như máy mới) rồi tính bằng mã thật.
    const knowledge = await pullAll(g.url, u, '/v1/sync/changes/knowledge', '&clientSchema=1.3.0');
    const reviewLog = await pullAll(g.url, u, '/v1/sync/changes/review-log');
    assert.equal(knowledge.length, Object.keys(K).length);
    const plan = RE.buildPlan({ knowledge, reviewLog, now, offsetMinutes: TZ_OFFSET_VN });
    const prog = RE.progress(plan, reviewLog);
    const skewed = new Set(reviewLog.filter((e) => e.clockSkew && !e.testData).map((e) => e.knowledgeId));

    // Đếm theo nhóm
    for (const k of ['overdue', 'dueToday', 'new', 'consolidate', 'mastered', 'upcoming', 'due']) {
      assert.equal(p.body.counts[k], plan.counts[k], `counts.${k}`);
    }
    assert.equal(p.body.totals.eligible, plan.counts.eligible);
    assert.equal(p.body.totals.testData, 1, 'mục dữ liệu thử chỉ được ĐẾM để báo đã loại, không vào thống kê');
    assert.equal(p.body.totals.knowledge, Object.keys(K).length - 1);
    assert.equal(p.body.excluded.archived, plan.excluded.archived);
    assert.equal(p.body.excluded.note, plan.excluded.not_reviewable);
    assert.equal(p.body.excluded.incomplete, plan.excluded.incomplete);
    assert.equal(plan.excluded.test_data, 1);
    // Lượt ôn
    assert.equal(p.body.reviewsToday, prog.reviewsToday);
    assert.equal(p.body.itemsToday, prog.itemsToday);
    assert.deepEqual(p.body.weeks.map((w) => w.reviews), prog.weeks.map((w) => w.reviews));
    assert.deepEqual(p.body.weeks.map((w) => Date.parse(w.from)), prog.weeks.map((w) => w.from));
    assert.equal(p.body.totalReviews, prog.totalReviews);
    assert.equal(p.body.activeWeeks, prog.activeWeeks);
    assert.equal(p.body.trendReady, prog.trendReady ?? !!prog.trend);
    assert.deepEqual(p.body.upcoming.map((x) => x.count), prog.upcoming.map((x) => x.count));
    assert.deepEqual(p.body.upcoming.map((x) => Date.parse(x.from)), prog.upcoming.map((x) => x.from));
    assert.deepEqual(p.body.byGroup.map(({ label, ...x }) => x), prog.byGroup.map(({ label, ...x }) => x));
    assert.deepEqual(p.body.byGroup.map((x) => x.label), C.KnowledgeGroups.filter((x) => x.id !== 'insight').map((x) => x.label));

    // Nhóm từng mục + hạn ôn
    const eng = new Map();
    for (const r of plan.rows) eng.set(r.k.knowledgeId, r);
    const srv = new Map(all.items.map((x) => [x.knowledgeId, x]));
    assert.equal(all.total, Object.keys(K).length - 1, 'group=all = mọi mục thật (gồm mục không vào ôn), không có mục thử');
    assert.equal(srv.size, all.total, 'phân trang không trùng/sót');
    assert.ok(all.pages >= 2, 'limit nhỏ phải sang nhiều trang');
    for (const [id, r] of eng) {
      const s = srv.get(id);
      assert.ok(s, `thiếu ${r.k.title}`);
      assert.equal(s.group, r.group, `nhóm ${r.k.title}`);
      assert.equal(s.dueAt, r.st.dueAt, `hạn ${r.k.title}`);
      // WP8-QA-F04: oracle độc lập = nhật ký kéo về có lượt ôn thật bị máy chủ kẹp (clockSkew). (ReviewEngine phát lại theo effectiveAt
      // nên luôn false ở đây — so với nó chỉ kiểm 0 === 0, đó là lỗi test cũ.)
      assert.equal(s.clockAnomaly, skewed.has(id), `đồng hồ ${r.k.title}`);
      assert.equal(s.reviewCount ?? 0, r.st.reviewCount, `số lượt ${r.k.title}`);
      assert.equal(s.learningStatus, r.st.learningStatus, `trạng thái ${r.k.title}`);
    }
    // Mục không vào ôn: nhóm = lý do
    assert.equal(srv.get(K.archivedLog.knowledgeId).group, 'archived');
    assert.equal(srv.get(K.archivedStored.knowledgeId).group, 'archived');
    assert.equal(srv.get(K.incomplete.knowledgeId).group, 'incomplete');
    assert.equal(srv.get(K.note.knowledgeId).group, 'note');
    assert.equal(srv.has(K.testItem.knowledgeId), false, 'mục dữ liệu thử không bao giờ xuất hiện');
    // Bộ dữ liệu thật sự phủ nhiều nhóm (test có ý nghĩa)
    const covered = new Set(plan.rows.map((r) => r.group));
    for (const gname of ['new', 'consolidate', 'mastered', 'upcoming']) assert.ok(covered.has(gname), `phủ nhóm ${gname}`);
    assert.ok(covered.has('overdue') || covered.has('dueToday'), 'phủ nhóm đến hạn');
    assert.equal(srv.get(K.weak.knowledgeId).lastGrade, 'again');
    assert.equal(srv.get(K.manual.knowledgeId).group, 'mastered');
    assert.equal(srv.get(K.storedMastered.knowledgeId).group, 'mastered');
    // Mục chưa có lượt ôn thật nào vẫn là "mới"
    assert.equal(srv.get(K.fresh.knowledgeId).group, 'new');
    assert.equal(srv.get(K.fresh.knowledgeId).reviewCount, null);
    assert.equal(p.body.clockAnomalies, skewed.size);
    assert.deepEqual([...skewed], [K.skew.knowledgeId], 'đúng một mục có lượt ôn bị kẹp đồng hồ (dữ liệu test có ý nghĩa, không phải 0 === 0)');
    assert.equal(srv.get(K.skew.knowledgeId).clockAnomaly, true);
    assert.ok(srv.get(K.skew.knowledgeId).lastReviewedAt <= Date.now() + 5 * 60000, 'lượt ôn bị kẹp không nằm ở tương lai');

    // Từng nhóm riêng = lọc của all; due = overdue ∪ dueToday
    for (const gname of DUE_GROUPS.filter((x) => x !== 'all')) {
      const one = await dueAll(g.url, u, gname, 3);
      const want = gname === 'due' ? all.items.filter((x) => x.group === 'overdue' || x.group === 'dueToday') : all.items.filter((x) => x.group === gname);
      assert.deepEqual(one.items.map((x) => x.knowledgeId).sort(), want.map((x) => x.knowledgeId).sort(), `group=${gname}`);
      assert.equal(one.total, want.length);
    }
    // Không có trường nội dung học tập ngoài tiêu đề/loại (danh sách nhẹ; chi tiết lấy từ /v1/knowledge)
    assert.deepEqual(Object.keys(all.items[0]).sort(), ['clockAnomaly', 'dueAt', 'group', 'intervalDays', 'knowledgeId', 'lapses', 'lastGrade',
      'lastReviewedAt', 'learningStatus', 'reviewCount', 'senseKey', 'streak', 'title', 'type'].sort());
  } finally { await g.close(); }
});

test('P4: cách ly tài khoản — B không thấy gì của A; chỉ số của A không đổi khi B có dữ liệu; con trỏ của A dùng cho B không lộ gì', async () => {
  const g = await gateway();
  try {
    const a = await user13(g.url);
    const b = await user13(g.url);
    await seedVaried(g.url, a);
    const pa1 = (await api(g.url, a.token, 'GET', '/v1/knowledge/progress')).body;
    const pb0 = await api(g.url, b.token, 'GET', '/v1/knowledge/progress');
    assert.equal(pb0.status, 200);
    assert.equal(pb0.body.totals.knowledge, 0, 'B không thấy mục của A');
    assert.equal(pb0.body.totalReviews, 0, 'B không thấy lượt ôn của A');
    const firstA = await api(g.url, a.token, 'GET', '/v1/knowledge/due?group=all&limit=2');
    assert.equal(firstA.body.hasMore, true);
    const leak = await api(g.url, b.token, 'GET', `/v1/knowledge/due?group=all&limit=50&after=${encodeURIComponent(firstA.body.nextCursor)}`);
    assert.equal(leak.status, 200);
    assert.deepEqual(leak.body.items, [], 'con trỏ của A không mở dữ liệu A cho B');
    await pushK(g.url, b, [k13('vocabulary', 'only-b', Date.now() - DAY)]);
    const pa2 = (await api(g.url, a.token, 'GET', '/v1/knowledge/progress')).body;
    assert.deepEqual(pa2.counts, pa1.counts);
    assert.deepEqual(pa2.totals, pa1.totals);
    const pb1 = (await api(g.url, b.token, 'GET', '/v1/knowledge/progress')).body;
    assert.equal(pb1.totals.knowledge, 1);
    assert.equal(pb1.counts.new, 1);
    const ids = (await dueAll(g.url, b, 'all')).items.map((x) => x.title);
    assert.deepEqual(ids, ['only-b']);
  } finally { await g.close(); }
});

test('P5: tham số sai → 400 có lý do; DB < 0.3.3 → 503 db_version_unsupported (UI báo, không vỡ)', async () => {
  const g = await gateway();
  try {
    const u = await user13(g.url);
    const cases = [
      ['/v1/knowledge/due?group=bogus', 'group'],
      ['/v1/knowledge/due?limit=0', 'limit'],
      ['/v1/knowledge/due?limit=201', 'limit'],
      ['/v1/knowledge/due?limit=abc', 'limit'],
      ['/v1/knowledge/due?after=123', 'after'],
      ['/v1/knowledge/due?after=12|not-a-uuid', 'after'],
      ["/v1/knowledge/due?after=1;drop table x|00000000-0000-4000-8000-000000000000", 'after'],
    ];
    for (const [p, field] of cases) {
      const r = await api(g.url, u.token, 'GET', p);
      assert.equal(r.status, 400, `${p}: ${r.text}`);
      assert.equal(r.body.error.field, field, `${p}: ${r.text}`);
    }
    await g.close(); // gateway dùng cổng cố định → đóng trước khi mở gateway đọc phiên bản DB đã đổi
    for (const v of ['0.3.2', '0.3.0']) {
      await withDbVersion(v, async () => {
        const g2 = await gateway(); // phiên bản DB được đọc khi khởi động/lưu đệm → gateway mới
        try {
          for (const p of ['/v1/knowledge/progress', '/v1/knowledge/due']) {
            const r = await api(g2.url, u.token, 'GET', p);
            assert.equal(r.status, 503, `${v} ${p}: ${r.text}`);
            assert.equal(r.body.error.code, 'db_version_unsupported');
            assert.ok(r.headers.get('retry-after'));
          }
        } finally { await g2.close(); }
      });
    }
    const g3 = await gateway();
    try {
      assert.equal((await api(g3.url, u.token, 'GET', '/v1/knowledge/progress')).status, 200, 'phiên bản trả lại → hoạt động lại');
    } finally { await g3.close(); }
  } finally { await g.close().catch(() => {}); }
});

test('P6: dữ liệu lớn — 600 mục + 1 200 lượt ôn: phân trang keyset 200/trang không trùng/sót, thứ tự ổn định; thời gian phản hồi đo thật', async () => {
  const g = await gateway();
  try {
    const u = await user13(g.url);
    const now = Date.now();
    const recs = [];
    for (let i = 0; i < 600; i++) recs.push(k13(i % 3 === 0 ? 'collocation' : 'vocabulary', `từ-${String(i).padStart(4, '0')}`, now - (i % 50) * DAY - i * 1000));
    await pushK(g.url, u, recs);
    const L = [];
    for (let i = 0; i < 400; i++) {
      const id = recs[i].knowledgeId;
      L.push(rev(id, now - 20 * DAY + i * 1000), rev(id, now - (10 + (i % 7)) * DAY), rev(id, now - (i % 5) * DAY - HOUR, { grade: i % 9 === 0 ? 'again' : 'good' }));
    }
    await pushR(g.url, u, L);
    const t0 = performance.now();
    const p = await api(g.url, u.token, 'GET', '/v1/knowledge/progress');
    const tp = performance.now() - t0;
    assert.equal(p.status, 200, p.text);
    assert.equal(p.body.totals.knowledge, 600);
    assert.equal(p.body.counts.new, 200);
    const sum = ['overdue', 'dueToday', 'new', 'consolidate', 'mastered', 'upcoming'].reduce((s, k) => s + p.body.counts[k], 0);
    assert.equal(sum, 600, 'mỗi mục đúng một nhóm');
    const t1 = performance.now();
    const all = await dueAll(g.url, u, 'all', 200);
    const td = performance.now() - t1;
    assert.equal(all.pages, 3);
    assert.equal(new Set(all.items.map((x) => x.knowledgeId)).size, 600);
    const keys = all.items.map((x) => [x.group === 'new' || x.dueAt == null ? null : x.dueAt, x.knowledgeId]);
    assert.ok(keys.length === 600);
    const fresh = await dueAll(g.url, u, 'new', 50);
    assert.equal(fresh.items.length, 200);
    assert.equal(fresh.pages, 4);
    const created = new Map(recs.map((r) => [r.knowledgeId, r.createdAt]));
    const cs = fresh.items.map((x) => created.get(x.knowledgeId));
    assert.deepEqual(cs, [...cs].sort((x, y) => x - y), 'mục mới: cũ trước (như ReviewEngine)');
    const due = await dueAll(g.url, u, 'due', 50);
    const ds = due.items.map((x) => x.dueAt);
    assert.deepEqual(ds, [...ds].sort((x, y) => x - y), 'đến hạn: theo hạn ôn tăng dần');
    console.log(`# P6 đo thật (stack cục bộ): progress ${tp.toFixed(0)} ms; due all 3 trang ${td.toFixed(0)} ms`);
    assert.ok(tp < 15000 && td < 15000, 'dưới statement_timeout 15 s');
  } finally { await g.close(); }
});

test('P7: mục xoá biến mất (bia mộ), không đọc dữ liệu bằng service-role — truy vấn chạy dưới vai trò authenticated', async () => {
  const g = await gateway();
  try {
    const u = await user13(g.url);
    const a = k13('vocabulary', 'to-delete', Date.now() - DAY);
    const b = k13('vocabulary', 'to-keep', Date.now() - DAY);
    await pushK(g.url, u, [a, b]);
    await pushR(g.url, u, [rev(a.knowledgeId, Date.now() - HOUR)]);
    assert.equal((await api(g.url, u.token, 'GET', '/v1/knowledge/progress')).body.reviewsToday >= 0, true);
    const del = await api(g.url, u.token, 'DELETE', `/v1/entities/knowledge/${a.knowledgeId}`);
    assert.equal(del.status, 200, del.text);
    const all = await dueAll(g.url, u, 'all');
    assert.deepEqual(all.items.map((x) => x.title), ['to-keep']);
    const p = (await api(g.url, u.token, 'GET', '/v1/knowledge/progress')).body;
    assert.equal(p.totals.knowledge, 1);
    assert.equal(p.reviewsToday, 0, 'nhật ký của mục đã xoá đi theo');
    // Bản nháp AI không bao giờ lên máy chủ → không thể có trong thống kê
    const draft = k13('vocabulary', 'ai-draft', Date.now(), { reviewState: 'draft', origin: 'rules' });
    const r = await api(g.url, u.token, 'POST', '/v1/sync/entities/knowledge', { deviceId: u.deviceId, batchId: uuid(), records: [{ record: draft }] });
    assert.equal(r.body.rejected[0].reason, 'draft_not_syncable');
    // Lượt ôn dữ liệu thử trên mục thật bị từ chối → không thể lẫn vào thống kê
    const mix = await api(g.url, u.token, 'POST', '/v1/sync/review-log', { deviceId: u.deviceId, batchId: uuid(), entries: [rev(b.knowledgeId, Date.now() - HOUR, { testData: true })] });
    assert.equal(mix.body.rejected[0].reason, 'test_data_mismatch');
    assert.equal((await api(g.url, u.token, 'GET', '/v1/knowledge/progress')).body.reviewsToday, 0);
  } finally { await g.close(); }
});
