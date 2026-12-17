'use strict';
/* Bộ dựng dữ liệu TỔNG HỢP cho test Node (không dữ liệu người dùng thật). */
const crypto = require('crypto');
const path = require('path');

const uuid = () => crypto.randomUUID();
const clone = (x) => JSON.parse(JSON.stringify(x));
const LAC = path.resolve(__dirname, '../../../lac-copilot/tests/fixtures');
const legacy = () => clone(require(path.join(LAC, 'legacy-v0.1.0-export.json')));
const v11 = () => clone(require(path.join(LAC, 'sample-import-39997781.json')));
const v12 = () => clone(require('../fixtures/synthetic-v1.2.0-export.json'));

function event(sessionId, seq, over = {}) {
  const id = uuid();
  const ts = over.ts || 1797386400000 + seq * 1000;
  return {
    eventId: id, sessionId, sequence: seq, globalSeq: seq, schemaVersion: '1.2.0', selectorVersion: 's4-default-2026.12.16.2',
    eventType: 'QUESTION_ANSWERED', timestamp: new Date(ts).toISOString(), ts, testId: '900001', resultId: null,
    pageType: 'EXAM_PRACTICE', instanceId: uuid(), localSeq: seq, source: 'content', payload: { qid: '310880', answeredCount: seq },
    testData: false, syncStatus: 'pending', syncAttempts: 0, nextAttemptAt: null, lastSyncError: null, syncedAt: null,
    idempotencyKey: id, createdAt: ts, ...over,
  };
}
/** Đổi mọi UUID của bản xuất sang UUID mới (để nhiều test dùng lại cùng fixture mà không đụng nhau). */
function remapIds(bundle) {
  const map = new Map();
  const re = /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g;
  const text = JSON.stringify(bundle).replace(re, (m) => {
    if (!map.has(m)) map.set(m, uuid());
    return map.get(m);
  });
  return JSON.parse(text);
}
module.exports = { uuid, clone, legacy, v11, v12, event, remapIds };
