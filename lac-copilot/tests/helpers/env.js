/* Helper kiểm thử: nạp các module dùng chung + background vào Node (fake-indexeddb, không cần Chrome). */
'use strict';
const path = require('path');
const { IDBFactory } = require('fake-indexeddb');

const ROOT = path.resolve(__dirname, '..', '..');
// LAC_EXT_DIR: chạy cùng bộ test trên gói phát hành đã giải nén (R1) thay cho mã nguồn.
const EXT = process.env.LAC_EXT_DIR ? path.resolve(process.env.LAC_EXT_DIR) : path.join(ROOT, 'extension');
const SRC = path.join(EXT, 'src');

const SHARED = ['constants', 'util', 'selectorConfig', 'selectorRegistry', 'pageDetector', 'compatibility', 'knowledgeModel', 'reviewLog', 'reviewEngine', 'sessionSummary', 'ruleData', 'ruleExtractor', 'resultParser', 'reviewDetector', 'timeAccumulator', 'lacArt', 'lacAnimationController', 'dataSchema', 'schemaValidator'];
const BACKGROUND = ['db', 'storageService', 'eventQueue', 'sessionTracker', 'migrations', 'syncPolicy', 'batchStore', 'syncEngine', 'jsonExport', 'diagnostics', 'views', 'authStore', 'authClient', 'apiClient', 'cloudSync', 'reviewService', 'summaryService', 'suggestionService'];

function loadAll() {
  for (const m of SHARED) require(path.join(SRC, 'shared', m + '.js'));
  for (const m of BACKGROUND) require(path.join(SRC, 'background', m + '.js'));
  return globalThis.LAC;
}

/** Đồng hồ giả điều khiển được. */
function clock(start = Date.UTC(2026, 11, 16, 2, 0, 0)) {
  let t = start;
  const now = () => t;
  now.set = (v) => (t = v);
  now.add = (ms) => (t += ms);
  return now;
}

let dbSeq = 0;
/** Một "backend" giống service worker: DB + queue + tracker + storage. factory có thể dùng lại để mô phỏng SW khởi động lại. */
function backend({ now = clock(), factory = new IDBFactory(), name, local, session } = {}) {
  const LAC = loadAll();
  const db = new LAC.Db(factory, name || 'lac-test-' + ++dbSeq);
  const queue = new LAC.EventQueue({ db, now });
  const tracker = new LAC.SessionTracker({ db, queue, now, selectorVersion: LAC.SelectorConfig.selectorVersion });
  const storage = new LAC.StorageService({ db, local, session });
  const reviews = new LAC.ReviewService({ db, tracker, now, offsetMinutes: 420 });
  const suggestions = new LAC.SuggestionService({ db, tracker, storage, now });
  return { LAC, db, queue, tracker, storage, reviews, suggestions, now, factory, name: db.name };
}

/** Bộ sinh event thô giống PageMonitor. */
function page(LAC, now, { pageType, testId = '900001', resultId = null, tabId = 1, detection = {}, instanceId } = {}) {
  const iid = instanceId || LAC.Util.uuid();
  let seq = 0;
  const mk = (eventType, payload = {}, extra = {}) => ({
    eventId: LAC.Util.uuid(),
    instanceId: iid,
    localSeq: ++seq,
    eventType,
    ts: now(),
    testId,
    resultId,
    pageType,
    schemaVersion: LAC.Constants.SCHEMA_VERSION,
    selectorVersion: LAC.SelectorConfig.selectorVersion,
    tabId,
    payload,
    ...extra,
  });
  return {
    instanceId: iid,
    tabId,
    mk,
    enter(navType = 'navigate', extraPayload = {}) {
      return mk(LAC.Constants.EventType.PAGE_ENTERED, { navType, detection: { pageType, ...detection }, ...extraPayload });
    },
  };
}

const EXAM_DET = { mode: 'PRACTICE', layout: '', partIds: ['19042', '19046'], testTitle: 'Mock TOEIC Test A', totalQuestions: 6, answeredCount: 0, markedCount: 0 };

module.exports = { ROOT, EXT, SRC, loadAll, clock, backend, page, EXAM_DET, IDBFactory };
