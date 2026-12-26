'use strict';
/*
 * R1 — an toàn dữ liệu khi HẠ phiên bản trong Chromium thật (dữ liệu tổng hợp, profile tạm):
 *   v0.3.1 (IndexedDB v2) → v0.4.0 (v3) → chép nhầm lại v0.3.1 → v0.4.0.
 * Cần chứng minh: bản cũ không mở được DB v3 (VersionError) nhưng KHÔNG xoá gì; chép lại 0.4.0 thì đủ dữ liệu.
 * Kèm: JSON sao lưu xuất từ 0.3.1 nhập được vào 0.4.0 trên profile trống; JSON của 0.4.0 bị 0.3.1 từ chối trước khi ghi.
 * Mô phỏng nút "Tải lại" giống updateCompat.e2e.test.js (xoá bộ đệm Service Worker; không đụng IndexedDB).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { launch } = require('../helpers/e2e.js');
const { ROOT, EXT } = require('../helpers/env.js');

const COMMIT_031 = '143db49';
let TOP = null;
try {
  TOP = execFileSync('git', ['-C', ROOT, 'rev-parse', '--show-toplevel'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  execFileSync('git', ['-C', TOP, 'cat-file', '-e', `${COMMIT_031}:lac-copilot/extension/manifest.json`], { stdio: 'ignore' });
} catch (_) {
  TOP = null;
}
const skip = TOP ? false : `không có commit ${COMMIT_031} (chạy ngoài kho git)`;

function put(ver, dir, profile) {
  fs.rmSync(dir, { recursive: true, force: true });
  if (ver === '0.3.1') {
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('tar', ['-x', '-f', '-', '-C', dir], { input: execFileSync('git', ['-C', TOP, 'archive', '--format=tar', `${COMMIT_031}:lac-copilot/extension`], { maxBuffer: 1 << 26 }) });
  } else fs.cpSync(EXT, dir, { recursive: true });
  fs.rmSync(path.join(profile, 'Default', 'Service Worker'), { recursive: true, force: true });
}
const save = (b, term) =>
  b.swEval((t) => self.__LAC_SW__.exclusive(() => self.__LAC_SW__.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: t }, masteryLevel: 2, note: `ghi chú ${t}` })), term);
// Cùng lời gọi với nút "Xuất JSON" / "Nhập JSON" (service-worker.js, M.EXPORT / M.IMPORT): cài đặt thật, nhập từ chuỗi.
const exported = (b) => b.swEval(async () => self.LAC.JsonExport.buildBundle({ db: self.__LAC_SW__.db, settings: await self.__LAC_SW__.storage.getSettings(), selectorVersion: null, includeTestData: true }));
const imported = (b, bundle) =>
  b.swEval(async (x) => {
    try {
      return { ok: true, counts: await self.LAC.JsonExport.importText({ db: self.__LAC_SW__.db, text: x }) };
    } catch (e) {
      return { ok: false, code: e.code, name: e.name, errors: e.details || e.errors || null };
    }
  }, JSON.stringify(bundle));
const terms = async (b) => (await b.all('knowledge')).map((k) => k.fields.term).sort();

test('hạ 0.4.0 → 0.3.1 rồi trả lại 0.4.0: bản cũ không mở được DB v3, không mất dữ liệu; sao lưu 0.3.1 nhập được vào 0.4.0', { skip, timeout: 180000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lac-down-'));
  const dir = path.join(tmp, 'ext');
  const profile = path.join(tmp, 'profile');
  const open = (p = profile) => launch({ extPath: dir, userDataDir: p });
  let b = null;
  try {
    put('0.3.1', dir, profile);
    b = await open();
    const id = b.extId;
    await b.consent();
    await save(b, 'commute');
    await save(b, 'invoice');
    const backup031 = await exported(b);
    assert.equal(backup031.schemaVersion, '1.2.0');
    assert.equal(backup031.data.knowledge.length, 2);
    await b.close();

    put('0.4.0', dir, profile);
    b = await open();
    assert.equal(b.extId, id);
    assert.deepEqual(await terms(b), ['commute', 'invoice']);
    await save(b, 'deadline');
    const backup040 = await exported(b);
    const full = JSON.stringify((await b.all('knowledge')).sort((x, y) => x.knowledgeId.localeCompare(y.knowledgeId)));
    await b.close();

    put('0.3.1', dir, profile);
    b = await open();
    assert.equal(b.extId, id);
    assert.equal(await b.swEval(() => chrome.runtime.getManifest().version), '0.3.1');
    const err = await b.swEval(() => self.__LAC_SW__.db.open().then(() => null, (e) => e.name));
    assert.equal(err, 'VersionError', 'bản 0.3.1 không mở được IndexedDB v3');
    await b.close();

    put('0.4.0', dir, profile);
    b = await open();
    assert.equal(JSON.stringify((await b.all('knowledge')).sort((x, y) => x.knowledgeId.localeCompare(y.knowledgeId))), full, 'không mất, không đổi byte nào');
    await b.close();

    // profile trống = máy mới / phải cài lại
    const fresh = path.join(tmp, 'fresh040');
    b = await open(fresh);
    const r = await imported(b, backup031);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(await terms(b), ['commute', 'invoice']);
    await b.close();

    put('0.3.1', dir, path.join(tmp, 'fresh031'));
    b = await open(path.join(tmp, 'fresh031'));
    const bad = await imported(b, backup040);
    assert.equal(bad.ok, false, 'bản sao lưu 0.4.0 không nhập ngược được vào 0.3.1');
    assert.equal(bad.code, 'schema_invalid');
    assert.deepEqual(await terms(b), [], 'bị từ chối trước khi ghi');
  } finally {
    if (b) await b.close().catch(() => {});
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
