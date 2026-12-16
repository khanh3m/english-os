/*
 * LAC AI Copilot — JSON Export / Import
 * Định dạng trao đổi "lac-copilot-export" có schemaVersion để ENGLISH OS nhập ở giai đoạn sau.
 * JSON Export là cơ chế KIỂM THỬ và DỰ PHÒNG, không phải kiến trúc đồng bộ cuối cùng (xem SyncEngine).
 * Export không chứa: cookie, token, userId STUDY4, nội dung câu hỏi/đáp án/lời giải.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants || require('../shared/constants.js');
  const U = LAC.Util || require('../shared/util.js');

  const FORMAT = 'lac-copilot-export';

  async function buildBundle({ db, settings, selectorVersion, includeTestData = true, now = Date.now() }) {
    const [sessions, events, results, notes, reviewItems, knowledge] = await Promise.all(
      ['sessions', 'events', 'results', 'notes', 'reviewItems', 'knowledge'].map((s) => db.getAll(s))
    );
    const keep = (x) => includeTestData || !x.testData;
    const evs = events.filter(keep).sort((a, b) => a.globalSeq - b.globalSeq);
    const ss = sessions.filter(keep);
    return {
      format: FORMAT,
      schemaVersion: C.SCHEMA_VERSION,
      extensionVersion: C.EXTENSION_VERSION,
      selectorVersion: selectorVersion || null,
      exportedAt: new Date(now).toISOString(),
      exportPurpose: 'test_and_backup', // không phải kênh đồng bộ chính thức
      includesTestData: !!includeTestData,
      settings: settings
        ? {
            theme: settings.theme,
            features: settings.features,
            time: settings.time,
          }
        : null,
      counts: {
        sessions: ss.length,
        events: evs.length,
        results: results.filter(keep).length,
        notes: notes.filter(keep).length,
        reviewItems: reviewItems.filter(keep).length,
        knowledge: knowledge.filter(keep).length,
        testDataSessions: sessions.filter((s) => s.testData).length,
      },
      data: {
        sessions: ss,
        events: evs,
        results: results.filter(keep),
        notes: notes.filter(keep),
        reviewItems: reviewItems.filter(keep),
        knowledge: knowledge.filter(keep),
      },
    };
  }

  function validateBundle(bundle) {
    if (!bundle || bundle.format !== FORMAT) throw new Error('File không phải định dạng lac-copilot-export');
    const major = String(bundle.schemaVersion || '').split('.')[0];
    if (major !== C.SCHEMA_VERSION.split('.')[0]) throw new Error(`schemaVersion ${bundle.schemaVersion} không tương thích`);
    if (!bundle.data || typeof bundle.data !== 'object') throw new Error('Thiếu phần data');
    return true;
  }

  /**
   * Nhập bundle: không ghi đè dữ liệu đã có (chống trùng theo id), kết quả thuộc danh sách testData được gắn cờ.
   */
  async function importBundle({ db, bundle, knownTestDataResultIds = C.KNOWN_TEST_DATA_RESULT_IDS }) {
    validateBundle(bundle);
    const known = new Set(knownTestDataResultIds.map(String));
    const d = bundle.data;
    const counts = { sessions: 0, events: 0, results: 0, notes: 0, reviewItems: 0, knowledge: 0, skipped: 0, flaggedTestData: 0 };
    const ops = [];
    const meta = (await db.get('meta', 'tracker')) || { key: 'tracker', globalSeq: 0, instanceMap: {}, personalSessionId: null };

    const testDataSessions = new Set();
    for (const r of d.results || []) {
      if (known.has(String(r.resultId))) {
        if (r.sessionId) testDataSessions.add(r.sessionId);
        for (const id of r.reviewSessionIds || []) testDataSessions.add(id);
      }
    }
    const flag = (x, isTd) => {
      if (isTd && !x.testData) {
        x.testData = true;
        x.testDataReason = x.testDataReason || 'phase1_survey_result';
        counts.flaggedTestData++;
      }
      return x;
    };

    const simple = [
      ['sessions', 'sessionId', (s) => flag(s, testDataSessions.has(s.sessionId) || known.has(String(s.resultId)))],
      ['results', 'resultId', (r) => flag({ ...r, origin: r.origin || 'imported' }, known.has(String(r.resultId)))],
      ['notes', 'noteId', (n) => flag(n, testDataSessions.has(n.sessionId))],
      ['reviewItems', 'reviewItemId', (n) => flag(n, testDataSessions.has(n.sessionId) || known.has(String(n.resultId)))],
      ['knowledge', 'knowledgeId', (k) => k],
    ];
    for (const [store, key, prep] of simple) {
      for (const item of d[store] || []) {
        if (!item || !item[key]) {
          counts.skipped++;
          continue;
        }
        if (await db.get(store, item[key])) {
          counts.skipped++;
          continue;
        }
        ops.push({ store, type: 'put', value: prep(U.deepClone(item)) });
        counts[store]++;
      }
    }
    const evs = (d.events || []).slice().sort((a, b) => (a.globalSeq || 0) - (b.globalSeq || 0));
    for (const e of evs) {
      if (!e || !U.isUuid(e.eventId) || !U.isUuid(e.sessionId)) {
        counts.skipped++;
        continue;
      }
      if (await db.get('events', e.eventId)) {
        counts.skipped++;
        continue;
      }
      const copy = flag(U.deepClone(e), testDataSessions.has(e.sessionId) || known.has(String(e.resultId)));
      copy.importedGlobalSeq = e.globalSeq;
      copy.globalSeq = ++meta.globalSeq; // giữ unique index globalSeq
      ops.push({ store: 'events', type: 'put', value: copy });
      counts.events++;
    }
    ops.push({ store: 'meta', type: 'put', value: meta });
    await db.write(ops);
    return counts;
  }

  const JsonExport = { FORMAT, buildBundle, validateBundle, importBundle };
  LAC.JsonExport = JsonExport;
  if (typeof module !== 'undefined' && module.exports) module.exports = JsonExport;
})(typeof globalThis !== 'undefined' ? globalThis : self);
