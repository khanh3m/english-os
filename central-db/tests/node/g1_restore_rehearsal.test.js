'use strict';
/* Nhóm G — WP1.1 F-03: bản sao lưu dữ liệu eos (pg_dump --data-only --schema=eos, plain SQL — đúng dạng PO lấy từ dev trước G1)
 * KHÔI PHỤC ĐƯỢC THẬT vào database mới ở trạng thái 10 migration, khớp ảnh chụp toàn vẹn của nguồn, và diễn tập 0011 trên bản
 * khôi phục đạt (snapshot trước = sau, parity 0). Dữ liệu TỔNG HỢP, chỉ database cục bộ dùng-một-lần. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawnSync } = require('child_process');
const L = require('../lib/db.js');
const F = require('../lib/fixtures.js');

const ROOT = path.resolve(__dirname, '../..');
const SRC = 'eos_g1_src';
const T0 = 1797386581000;
const quiet = { log: () => {} };
const urlFor = (name) => { const u = new URL(L.url()); u.pathname = '/' + name; return u.toString(); };
let db, bk, R, tmp, dumpFile, snapshot, supplement;

test.before(async () => {
  db = await import(path.join(ROOT, 'scripts', 'db.mjs'));
  bk = await import(path.join(ROOT, 'scripts', 'backup.mjs'));
  R = await import(path.join(ROOT, 'scripts', 'g1-restore-rehearsal.mjs'));
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eos-g1-'));
  // Nguồn giả lập english-os-dev trước G1: 10 migration + dữ liệu tổng hợp (sự kiện, kiến thức 1.1/1.2, bia mộ, 2 người dùng).
  await db.resetDb(SRC, { migrateAll: false, ...quiet });
  assert.equal(await db.migrate(SRC, { to: '20261217000100', ...quiet }), 10);
  const u = await L.connect(urlFor(SRC));
  try {
    for (let k = 0; k < 2; k++) {
      const { uid, device } = await L.syncReadyUser(u);
      const recs = Array.from({ length: 25 }, (_, i) => ({ knowledgeId: F.uuid(), type: ['vocabulary', 'grammar', 'tip'][i % 3],
        title: `mục ${k}.${i}`, fields: { term: `t${i}` }, note: '', tags: i % 4 ? [] : ['TOEIC'], errorCategory: null,
        mastery: { level: i % 6, label: null, reviewCount: 0, lastReviewedAt: null }, origin: 'user', testData: i === 2,
        createdAt: T0 + i, updatedAt: T0 + i, schemaVersion: i % 5 ? '1.2.0' : '1.1.0' }));
      assert.equal((await L.pushEntities(u, uid, device, 'knowledge', L.wrap(recs))).counts.rejected, 0);
      const sid = F.uuid();
      assert.equal((await L.pushEvents(u, uid, device, Array.from({ length: 5 }, (_, i) => F.event(sid, i + 1)))).acked.length, 5);
      await L.asUser(u, uid, (q) => q.query(`select eos.delete_my_records('knowledge', array[$1])`, [recs[24].knowledgeId]));
    }
    snapshot = (await u.query(fs.readFileSync(path.join(ROOT, 'scripts/sql/g1-integrity-snapshot.sql'), 'utf8'))).rows[0].g1_snapshot;
    supplement = (await u.query(fs.readFileSync(path.join(ROOT, 'scripts/sql/g1-integrity-supplement.sql'), 'utf8'))).rows[0].g1_supplement;
  } finally { await u.end(); }
  const r = spawnSync('docker', ['exec', process.env.EOS_DOCKER_CONTAINER || 'eosdb', 'pg_dump', '-U', 'postgres', '-d', SRC, '--data-only', '--schema=eos'], { maxBuffer: 1 << 28, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  dumpFile = path.join(tmp, 'eos_data.sql');
  fs.writeFileSync(dumpFile, r.stdout);
});
test.after(async () => {
  await bk.dropDisposable(SRC);
  for (const n of ['eos_rehearsal_t1', 'eos_rehearsal_t2', 'eos_rehearsal_t3', 'eos_rehearsal_t4', 'eos_rehearsal_t5']) await bk.dropDisposable(n);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('G1R-1: dump dữ liệu eos → khôi phục vào DB mới (10 migration) KHỚP ảnh chụp nguồn; diễn tập 0011 trên bản khôi phục đạt', async () => {
  assert.ok(snapshot.tables.knowledge_entries >= 48 && snapshot.tables.learning_events === 10, JSON.stringify(snapshot.tables));
  const out = await R.rehearse({ dump: dumpFile, snapshot, supplement, name: 'eos_rehearsal_t1', log: () => {} });
  assert.deepEqual(out.checks.filter((c) => !c.ok), [], JSON.stringify(out.checks));
  assert.equal(out.ok, true);
  assert.deepEqual(out.restoredSnapshot, snapshot);
  // RB-08: 16 bảng ngoài ảnh chụp chính cũng được so nội dung; dữ liệu nguồn phải có thật ở các bảng đồng bộ để phép so có nghĩa.
  assert.equal(out.checks.filter((c) => /16 bảng còn lại/.test(c.name) && c.ok).length, 2);
  for (const t of ['sync_batches', 'sync_receipts', 'devices', 'data_tombstones', 'knowledge_tags', 'learning_events']) assert.ok(out.supplement[t].n > 0, t);
  assert.equal((await L.connect(urlFor('postgres')).then(async (c) => {
    try { return (await c.query(`select count(*)::int n from pg_database where datname = 'eos_rehearsal_t1'`)).rows[0].n; } finally { await c.end(); }
  })), 0, 'DB diễn tập được xoá sau khi chạy (mặc định)');
});

test('G1R-2: ảnh chụp remote KHÁC bản khôi phục → diễn tập báo lệch (không báo đạt nhầm)', async () => {
  const tampered = JSON.parse(JSON.stringify(snapshot));
  tampered.tables.knowledge_entries += 1;
  const out = await R.rehearse({ dump: dumpFile, snapshot: tampered, name: 'eos_rehearsal_t2', log: () => {} });
  assert.equal(out.ok, false);
  const bad = out.checks.find((c) => !c.ok);
  assert.match(bad.name, /KHỚP ảnh chụp remote/);
  assert.deepEqual(bad.detail.lệch, ['tables.knowledge_entries']);
});

test('G1R-3: rào chắn — từ chối DB không phải eos_*, DB đã tồn tại, thiếu file dump; dump hỏng → báo lỗi nạp', async () => {
  await assert.rejects(R.rehearse({ dump: dumpFile, name: 'postgres', log: () => {} }), /eos_\*/);
  await assert.rejects(R.rehearse({ dump: dumpFile, name: SRC, log: () => {} }), /đã tồn tại/);
  await assert.rejects(R.rehearse({ dump: path.join(tmp, 'khong-co.sql'), name: 'eos_rehearsal_t3', log: () => {} }), /Thiếu --dump/);
  const broken = path.join(tmp, 'broken.sql');
  fs.writeFileSync(broken, fs.readFileSync(dumpFile, 'utf8').replace(/COPY eos\.knowledge_entries /, 'COPY eos.khong_ton_tai '));
  const out = await R.rehearse({ dump: broken, name: 'eos_rehearsal_t3', log: () => {} });
  assert.equal(out.ok, false);
  assert.equal(out.checks.find((c) => !c.ok).name, 'nạp bản dump không lỗi');
});

test('G1R-4 (OPS-F01): dump mất 1 bảng hoặc sai nội dung mà ảnh chụp chính không thấy → phép so bổ sung báo lệch; CLI thoát 1', async () => {
  const src = fs.readFileSync(dumpFile, 'utf8');
  const receipts = src.replace(/(COPY eos\.sync_receipts [^\n]*\n)[\s\S]*?\n\\\.\n/, '$1\\.\n');
  assert.ok(receipts.length < src.length, 'đối chứng: đã xoá biên nhận khỏi dump');
  const bad = path.join(tmp, 'mat_bien_nhan.sql');
  fs.writeFileSync(bad, receipts);
  const main = await R.rehearse({ dump: bad, snapshot, name: 'eos_rehearsal_t4', log: () => {} });
  assert.equal(main.ok, true, 'đối chứng: chỉ có ảnh chụp chính thì không thấy (đúng lỗi OPS-F01)');
  const out = await R.rehearse({ dump: bad, snapshot, supplement, name: 'eos_rehearsal_t4', log: () => {} });
  assert.equal(out.ok, false);
  assert.deepEqual(out.checks.filter((c) => !c.ok).map((c) => c.detail.lệch.sort()), [['sync_receipts.md5', 'sync_receipts.n']]);

  const files = { snap: path.join(tmp, 'snap.json'), supp: path.join(tmp, 'supp.json') };
  fs.writeFileSync(files.snap, '\uFEFF' + JSON.stringify(snapshot));
  fs.writeFileSync(files.supp, '\uFEFF' + JSON.stringify([{ g1_supplement: supplement }]));
  const cli = (dump) => spawnSync(process.execPath, [path.join(ROOT, 'scripts/g1-restore-rehearsal.mjs'), '--dump', dump, '--snapshot', files.snap,
    '--supplement', files.supp, '--db', 'eos_rehearsal_t5'], { encoding: 'utf8', env: { ...process.env, TZ: 'Asia/Ho_Chi_Minh' } });
  const good = cli(dumpFile);
  assert.equal(good.status, 0, good.stderr + good.stdout);
  assert.match(good.stdout, /"ok": true,\s+"comparedWithRemote": true/);
  assert.equal(cli(bad).status, 1);
});
