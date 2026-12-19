'use strict';
/*
 * E2E (v0.2.0, mở rộng ở v0.3.0) — Cập nhật KHÔNG gỡ cài đặt trong Chromium thật (Playwright, headless), trên MOCK FIXTURE.
 *  1. Lấy mã extension phiên bản cũ từ git (v0.1.0 = b14868e, v0.1.1 = 3d5ebdc, v0.2.0 = aad77aa) ra một thư mục tạm.
 *  2. Mở Chromium với profile tạm, nạp bản cũ, tạo dữ liệu (phiên làm bài + mục kiến thức).
 *  3. Đóng Chromium, THAY mã trong CÙNG thư mục bằng bản hiện tại (v0.3.0; IndexedDB v1 → v2 chỉ THÊM store đồng bộ) (giữ nguyên extension ID + IndexedDB), mô phỏng
 *     bước "Tải lại" (đăng ký lại service worker — xem chú thích bên dưới), mở lại cùng profile. Không gỡ cài đặt.
 *  4. Kiểm tra: đúng phiên bản mới, dữ liệu cũ còn nguyên, migration đã chạy, dữ liệu hợp lệ theo DATA_SCHEMA 1.2.0.
 * Cần kho git có các commit trên; nếu chạy từ gói mã nguồn (không có .git) test được BỎ QUA kèm lý do — không tính là đạt.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { launch, URL } = require('../helpers/e2e.js');
const { ROOT, EXT } = require('../helpers/env.js');

// v0.3.1: thêm v0.3.0 (= 3b61dc5, gói phát hành Phase 5) — đúng đường cập nhật của máy nghiệm thu Phase 5B.
// v0.4.0 (WP1): thêm v0.3.1 (= 143db49, bản đang cài trên máy nghiệm thu) — IndexedDB v2 → v3, Knowledge 1.2 → 1.3.
const OLD = { '0.1.0': 'b14868e', '0.1.1': '3d5ebdc', '0.2.0': 'aad77aa', '0.3.0': '3b61dc5', '0.3.1': '143db49' };
const CURRENT = require('../../extension/manifest.json').version;

// git archive <tree>:<path> chạy từ thư mục con chỉ lấy phần dưới thư mục đó → luôn chạy từ gốc kho.
let TOP = null;
try {
  TOP = execFileSync('git', ['-C', ROOT, 'rev-parse', '--show-toplevel'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
} catch (_) {
  TOP = null;
}

function gitAvailable(commit) {
  if (!TOP) return false;
  try {
    execFileSync('git', ['-C', TOP, 'cat-file', '-e', `${commit}:lac-copilot/extension/manifest.json`], { stdio: 'ignore' });
    return true;
  } catch (_) {
    return false;
  }
}

function extractOld(commit, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const tar = execFileSync('git', ['-C', TOP, 'archive', '--format=tar', `${commit}:lac-copilot/extension`], { maxBuffer: 64 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-f', '-', '-C', dir], { input: tar });
}

function replaceWithCurrent(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(EXT, dir, { recursive: true });
}

for (const [ver, commit] of Object.entries(OLD)) {
  const skip = gitAvailable(commit) ? false : `không có commit ${commit} (chạy ngoài kho git) — không kiểm được cập nhật từ v${ver}`;
  test(`cập nhật v${ver} → v${CURRENT} không gỡ cài đặt: giữ nguyên dữ liệu, chạy migration, dữ liệu hợp lệ`, { skip, timeout: 120000 }, async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `lac-upd-${ver}-`));
    const extDir = path.join(tmp, 'ext');
    const profile = path.join(tmp, 'profile');
    try {
      extractOld(commit, extDir);
      // ---- bản cũ
      let b = await launch({ extPath: extDir, userDataDir: profile });
      const oldId = b.extId;
      assert.equal(await b.swEval(() => chrome.runtime.getManifest().version), ver);
      await b.consent();
      const p = await b.openStudy4(URL.practice);
      await p.waitForTimeout(1200);
      await p.check('input[data-type="question-answer"] >> nth=0');
      await p.waitForTimeout(800);
      await b.swEval(() => self.__LAC_SW__.exclusive(() => self.__LAC_SW__.tracker.saveKnowledge({ type: 'vocabulary', fields: { term: 'commute' }, masteryLevel: 1 })));
      await p.close();
      await new Promise((r) => setTimeout(r, 600));
      const before = {};
      for (const st of ['sessions', 'events', 'knowledge', 'results']) before[st] = await b.all(st);
      assert.ok(before.sessions.some((s) => s.kind === 'EXAM'), 'bản cũ đã tạo phiên làm bài');
      assert.equal(before.knowledge.length, 1);
      const preCompat = ver.startsWith('0.1.');
      if (preCompat) assert.ok(before.sessions.every((s) => !s.compat), 'dữ liệu bản cũ chưa có compat');
      // v0.3.1 (QA-02): bản v0.3.0 có thể đã lưu lỗi chẩn đoán chứa email/token (scrub cũ chỉ che URL + số dài).
      const legacyDiag = ver === '0.3.0';
      if (legacyDiag) {
        await b.swEval(() => self.__LAC_SW__.diag.recordError('cloud:CLOUD_SEND_OTP', new Error('Gửi mã thất bại cho legacy.user@example.com, refresh_token=v1.LegacyTok')));
        const raw = await b.swEval(async () => JSON.stringify(await chrome.storage.local.get('diagnostics')));
        assert.ok(raw.includes('legacy.user@example.com'), 'tiền đề: v0.3.0 lưu email trong chẩn đoán');
      }

      await b.close();

      // ---- thay mã bằng v0.2.0 trong CÙNG thư mục (giữ extension ID + IndexedDB), mở lại cùng profile.
      // Quan sát thực tế trong Chromium (Playwright) này:
      //  (a) chỉ thay file rồi mở lại trình duyệt → manifest mới được đọc nhưng service worker CŨ vẫn chạy từ bộ nhớ đệm;
      //  (b) bấm "Tải lại" (developerPrivate.reload / chrome.runtime.reload) → Chromium này TẮT extension unpacked
      //      (disableReasons.unsupportedDeveloperExtension) nên không dùng được trong test.
      // Vì vậy test MÔ PHỎNG việc đăng ký lại service worker mà nút "Tải lại" thực hiện bằng cách xoá bộ đệm
      // "Default/Service Worker" của profile. IndexedDB / chrome.storage của extension KHÔNG bị đụng tới.
      // Trên Chrome thật: người dùng thay file rồi bấm "Tải lại" ở chrome://extensions (REAL_WORLD_TEST_CHECKLIST.md).
      replaceWithCurrent(extDir);
      fs.rmSync(path.join(profile, 'Default', 'Service Worker'), { recursive: true, force: true });
      assert.ok(fs.existsSync(path.join(profile, 'Default', 'IndexedDB')), 'IndexedDB của profile vẫn còn');
      b = await launch({ extPath: extDir, userDataDir: profile });
      try {
        assert.equal(b.extId, oldId, 'cùng extension ID → cùng IndexedDB');
        assert.equal(await b.swEval(() => chrome.runtime.getManifest().version), CURRENT);
        assert.equal(await b.swEval(() => self.LAC.Db.DB_VERSION), 3);
        const stores = await b.swEval(async () => [...(await self.__LAC_SW__.db.open()).objectStoreNames]);
        for (const st of ['syncBatches', 'entitySync', 'conflicts', 'knowledgeDrafts', 'rejectedSuggestions', 'reviewLog']) assert.ok(stores.includes(st), 'store mới ' + st);
        // chờ boot() chạy xong migration
        let mig = null;
        for (let i = 0; i < 30; i++) {
          mig = await b.swEval(() => self.__LAC_SW__.db.get('meta', 'migrations'));
          if (mig && mig.applied && mig.applied['0001-session-compat-backfill'] && mig.applied['0002-knowledge-v13-backfill']) break;
          await new Promise((r) => setTimeout(r, 200));
        }
        assert.ok(mig && mig.applied['0001-session-compat-backfill'], 'migration 0001 đã chạy');
        assert.ok(mig && mig.applied['0002-knowledge-v13-backfill'], 'migration 0002 (Knowledge 1.3) đã chạy');
        const after = {};
        for (const st of ['sessions', 'events', 'knowledge', 'results']) after[st] = await b.all(st);
        // Không mất gì; chỉ được thêm (bản mới có thể ghi thêm event của chính nó nhưng không xoá cái cũ)
        for (const st of ['events', 'results']) {
          const ids = new Set(after[st].map((x) => JSON.stringify(x)));
          for (const x of before[st]) assert.ok(ids.has(JSON.stringify(x)), `${st}: bản ghi cũ còn nguyên`);
        }
        // v0.4.0: Knowledge được nâng 1.3 — mọi trường cũ giữ nguyên từng giá trị, chỉ THÊM trường 1.3 với giá trị mặc định.
        assert.equal(after.knowledge.length, before.knowledge.length, 'không mất mục kiến thức');
        for (const k of before.knowledge) {
          const n = after.knowledge.find((x) => x.knowledgeId === k.knowledgeId);
          assert.ok(n, 'mục kiến thức còn');
          for (const [key, val] of Object.entries(k)) if (key !== 'schemaVersion') assert.deepEqual(n[key], val, `knowledge.${key} giữ nguyên`);
          assert.equal(n.schemaVersion, '1.3.0');
          assert.equal(n.reviewState, 'confirmed');
          assert.equal(n.senseKey, '');
          assert.equal(n.normalizedKey, 'commute');
        }
        assert.equal(after.sessions.length, before.sessions.length);
        for (const s of before.sessions) {
          const n = after.sessions.find((x) => x.sessionId === s.sessionId);
          if (!preCompat) {
            assert.deepEqual(n, s, 'phiên v0.2.0 giữ nguyên hoàn toàn');
            continue;
          }
          const { compat, ...rest } = n;
          assert.deepEqual(rest, s, 'các trường cũ của phiên giữ nguyên');
          if (s.kind !== 'PERSONAL') assert.equal(compat.source, 'migration');
        }
        const exam = after.sessions.find((s) => s.kind === 'EXAM');
        assert.equal(exam.compat.examFamily, 'TOEIC');
        // dữ liệu sau cập nhật hợp lệ theo lược đồ mới (kiểm tra qua đúng đường side panel dùng)
        const panel = await b.openPanel(null);
        const v = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'LAC_VALIDATE_DATA' }));
        assert.equal(v.ok, true);
        assert.equal(v.valid, true, JSON.stringify(v.details));
        assert.deepEqual(v.migrations.pending, []);
        await panel.close();
        assert.deepEqual(b.external, [], 'không có request ra ngoài (đồng bộ đám mây mặc định tắt)');
        const cs = await b.swEval(() => self.__LAC_SW__.cloud.status());
        assert.equal(cs.state, 'local_only');
        if (legacyDiag) {
          let diag = '';
          for (let i = 0; i < 30; i++) {
            diag = await b.swEval(async () => JSON.stringify(await chrome.storage.local.get('diagnostics')));
            if (!diag.includes('@example.com')) break;
            await new Promise((r) => setTimeout(r, 200));
          }
          assert.ok(!diag.includes('legacy.user@example.com'), 'email cũ trong chẩn đoán đã được làm sạch sau cập nhật');
          assert.ok(!diag.includes('v1.LegacyTok'), 'refresh token cũ đã được làm sạch');
          assert.ok(diag.includes('cloud:CLOUD_SEND_OTP'), 'giữ vị trí lỗi kỹ thuật');
        }
      } finally {
        await b.close();
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
}
