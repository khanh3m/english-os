#!/usr/bin/env node
/*
 * Sinh lược đồ dữ liệu (JSON Schema draft-07) từ hằng số của extension → enum luôn khớp với code.
 * Đầu ra:
 *   DATA_SCHEMA.json                         — tài liệu + dùng cho kiểm thử (ajv)
 *   extension/src/shared/dataSchema.js       — cùng lược đồ, nhúng vào extension để kiểm tra khi NHẬP JSON
 *                                              (không tải gì từ mạng; CSP connect-src 'none').
 * v0.1.1 (schema 1.1.0): mọi object đều "strict" (additionalProperties: false), có giới hạn độ dài/số lượng/khoảng giá trị,
 * payload event chỉ nhận giá trị JSON an toàn với tên khoá không nhạy cảm.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('../extension/src/shared/constants.js');
const Compat = require('../extension/src/shared/compatibility.js');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'DATA_SCHEMA.json');
const OUT_JS = path.join(ROOT, 'extension', 'src', 'shared', 'dataSchema.js');
const vals = (o) => Object.values(o);

const TS_MIN = 946684800000; // 2000-01-01
const TS_MAX = 4102444800000; // 2100-01-01
const MAX_STR = 300;
const str = (max = MAX_STR) => ({ type: 'string', maxLength: max });
const nStr = (max = MAX_STR) => ({ type: ['string', 'null'], maxLength: max });
const int = (min = 0, max = 1e9) => ({ type: 'integer', minimum: min, maximum: max });
const nInt = { type: ['integer', 'null'], minimum: 0, maximum: 1e9 };
const nNum = { type: ['number', 'null'], minimum: -1e9, maximum: 1e9 };
const ms = { type: 'number', minimum: 0, maximum: 1e12 };
const uuid = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' };
const nUuid = { oneOf: [{ type: 'null' }, uuid] };
const idStr = { type: 'string', pattern: '^\\d{1,15}$' };
const nId = { type: ['string', 'null'], pattern: '^\\d{1,15}$' };
const ts = { type: 'number', minimum: TS_MIN, maximum: TS_MAX, description: 'Unix epoch (ms)' };
const nTs = { type: ['number', 'null'], minimum: TS_MIN, maximum: TS_MAX, description: 'Unix epoch (ms)' };
const ver = { type: 'string', pattern: '^1\\.\\d{1,3}\\.\\d{1,3}$' };
const fieldStatus = { type: 'string', enum: vals(C.FieldStatus) };
const obj = (properties, required = [], extra = {}) => ({ type: 'object', additionalProperties: false, required, properties, ...extra });
const arr = (items, maxItems = 1000) => ({ type: 'array', items, maxItems });

/** Từ khoá nhạy cảm KHÔNG được xuất hiện làm tên khoá trong payload (không phân biệt hoa thường). */
const SENSITIVE_WORDS = [
  'password', 'passwd', 'cookie', 'token', 'secret', 'csrf', 'xsrf', 'authorization', 'apikey', 'api_key', 'credential',
  'answerkey', 'correctanswer', 'transcript', 'explanation', 'innerhtml', 'outerhtml', 'userid', 'email', 'phone',
  '__proto__', 'constructor', 'prototype',
];
const ci = (w) => w.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`);
const SENSITIVE_PATTERN = '(' + SENSITIVE_WORDS.map(ci).join('|') + ')';
const safeKey = { type: 'string', minLength: 1, maxLength: 80, pattern: '^[^\\u0000-\\u001f<>]+$', not: { pattern: SENSITIVE_PATTERN } };

const TIME_FIELDS = ['wallClockMs', 'visibleMs', 'hiddenMs', 'interactionMs', 'audioMs', 'idleMs', 'estimatedFocusedMs', 'suspendedMs'];

const SUMMARY_FIELDS = [
  'totalQuestions',
  'correctCount',
  'wrongCount',
  'skippedCount',
  'attemptedCount',
  'study4ReportedAccuracy',
  'attemptedAccuracy',
  'overallAccuracy',
  'completionDurationSec',
  'scaledScore',
  'listeningScore',
  'readingScore',
];

const interval = { type: 'array', minItems: 2, maxItems: 2, items: ts };
const intervals = arr(interval, 400);

const schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  $id: 'https://english-os.local/schemas/lac-copilot/' + C.SCHEMA_VERSION + '/DATA_SCHEMA.json',
  title: 'LAC AI Copilot — Data Schema v' + C.SCHEMA_VERSION,
  description:
    'Lược đồ dữ liệu cục bộ của LAC AI Copilot (IndexedDB "lac-copilot") và định dạng JSON Export "lac-copilot-export". ' +
    'Quy ước: dữ liệu chưa biết = null kèm fieldStatus (missing/unverified/not_collected), KHÔNG dùng 0. ' +
    'Không có trường nào chứa nội dung câu hỏi, lựa chọn, đáp án, transcript, lời giải, cookie, token hay userId STUDY4. ' +
    'Schema 1.1.0 (v0.1.1): strict — thuộc tính ngoài lược đồ bị từ chối khi nhập; tương thích ngược với export 1.0.0. ' +
    'File này được sinh bởi tools/build-schema.js từ extension/src/shared/constants.js.',
  type: 'object',
  $ref: '#/definitions/ExportBundle',
  definitions: {
    SafeValue: {
      description: 'Giá trị JSON an toàn trong payload: chuỗi ≤ 2000 ký tự, mảng ≤ 500 phần tử, object ≤ 60 khoá với tên khoá không nhạy cảm. Độ sâu tối đa được kiểm tra khi nhập (≤ 12).',
      oneOf: [
        { type: 'null' },
        { type: 'boolean' },
        { type: 'number', minimum: -1e13, maximum: 1e13 },
        { type: 'string', maxLength: 2000 },
        { type: 'array', maxItems: 500, items: { $ref: '#/definitions/SafeValue' } },
        { type: 'object', maxProperties: 60, propertyNames: safeKey, additionalProperties: { $ref: '#/definitions/SafeValue' } },
      ],
    },
    Payload: {
      type: 'object',
      description: 'Payload của event: metadata học tập. Tên khoá chứa password/cookie/token/secret/csrf/transcript/explanation/html… bị từ chối.',
      maxProperties: 60,
      propertyNames: safeKey,
      additionalProperties: { $ref: '#/definitions/SafeValue' },
    },
    TimeStats: obj(
      {
        ...Object.fromEntries(TIME_FIELDS.map((f) => [f, ms])),
        perPartVisibleMs: { type: 'object', maxProperties: 20, propertyNames: { type: 'string', maxLength: 40 }, additionalProperties: ms },
        measuredFrom: ts,
        measuredUntil: ts,
        params: obj({ interactionWindowMs: ms, quietGraceMs: ms, maxGapMs: ms }),
        isEstimate: { type: 'boolean' },
        estimate: { type: 'object', maxProperties: 20, additionalProperties: { type: ['number', 'string', 'boolean', 'null'] } },
        focusIntervals: { ...intervals, description: 'v0.1.1: khoảng [start, end] (ms) ước tính tập trung — dùng để tính thời gian không trùng lặp' },
        visibleIntervals: { ...intervals, description: 'v0.1.1: khoảng [start, end] (ms) tab hiển thị' },
        intervalsApproximate: { type: 'boolean', description: 'true = đã gộp khoảng do vượt giới hạn → hợp các khoảng là cận trên' },
      },
      TIME_FIELDS,
      {
        description:
          'Thời gian đo tách biệt (§4.5). estimatedFocusedMs là ƯỚC TÍNH, không phải thời gian tập trung tuyệt đối. Bất biến: visibleMs = estimatedFocusedMs + idleMs.',
      }
    ),
    Event: obj(
      {
        eventId: uuid,
        sessionId: uuid,
        sequence: { ...int(1, 1e9), description: 'Tăng dần trong phạm vi phiên' },
        globalSeq: { ...int(1, 1e12), description: 'Tăng dần toàn cục (unique)' },
        importedGlobalSeq: { type: ['integer', 'null'], minimum: 0, maximum: 1e12 },
        schemaVersion: ver,
        selectorVersion: str(80),
        eventType: { type: 'string', enum: vals(C.EventType).filter((t) => !C.EPHEMERAL_EVENTS.includes(t)) },
        timestamp: { type: 'string', format: 'date-time', maxLength: 40 },
        ts,
        testId: nId,
        resultId: nId,
        pageType: { type: ['string', 'null'], enum: [...vals(C.PageType), null] },
        instanceId: { oneOf: [{ type: 'null' }, uuid] },
        localSeq: nInt,
        source: { type: 'string', enum: ['content', 'outbox', 'background', 'sidepanel', 'import'] },
        payload: { $ref: '#/definitions/Payload' },
        testData: { type: 'boolean' },
        testDataReason: nStr(60),
        syncStatus: { type: 'string', enum: vals(C.SyncStatus) },
        syncAttempts: int(0, 1e6),
        nextAttemptAt: nTs,
        lastSyncError: nStr(200),
        syncedAt: nTs,
        inflightAt: nTs,
        attemptId: nStr(60),
        idempotencyKey: uuid,
        createdAt: ts,
      },
      ['eventId', 'sessionId', 'sequence', 'globalSeq', 'schemaVersion', 'selectorVersion', 'eventType', 'timestamp', 'ts', 'testId', 'resultId', 'payload', 'syncStatus', 'idempotencyKey', 'testData'],
      { description: 'Bản ghi sự kiện (§4.6). idempotencyKey = eventId. HEARTBEAT không bao giờ được lưu thành event.' }
    ),
    SubmitIntent: obj(
      {
        intentId: str(60),
        eventId: uuid,
        at: ts,
        updatedAt: ts,
        outcome: { type: 'string', enum: vals(C.SubmitOutcome) },
        answeredCount: nInt,
      },
      ['intentId', 'eventId', 'at', 'outcome']
    ),
    Instance: obj(
      {
        instanceId: uuid,
        tabId: { type: ['integer', 'null'], minimum: -1, maximum: 1e10 },
        navType: nStr(40),
        startedAt: ts,
        lastSeenAt: ts,
        endedAt: nTs,
        time: { oneOf: [{ type: 'null' }, { $ref: '#/definitions/TimeStats' }] },
      },
      ['instanceId'],
      { description: 'Một lần tải trang thuộc phiên (instance). time = snapshot thời gian mới nhất của instance.' }
    ),
    ResultCandidate: obj(
      {
        resultId: idStr,
        at: ts,
        reason: str(60),
        matchedBy: arr(str(60), 10),
        sameTab: { type: 'boolean' },
        referrer: { type: 'boolean' },
        reviewSessionId: nUuid,
      },
      ['resultId', 'at', 'reason'],
      { description: 'v0.1.1: kết quả CÓ THỂ thuộc phiên này nhưng chưa đủ bằng chứng — chờ người dùng xác nhận hoặc đối soát muộn.' }
    ),
    Session: obj(
      {
        sessionId: uuid,
        kind: { type: 'string', enum: vals(C.SessionKind) },
        status: { type: 'string', enum: vals(C.SessionStatus) },
        startKind: { type: 'string', enum: vals(C.StartKind) },
        endReason: nStr(60),
        schemaVersion: ver,
        selectorVersion: nStr(80),
        createdAt: ts,
        updatedAt: ts,
        startedAt: ts,
        lastSeenAt: ts,
        endedAt: nTs,
        testId: nId,
        testTitle: nStr(300),
        mode: { type: ['string', 'null'], enum: ['PRACTICE', 'FULL', null] },
        layout: str(40),
        partIds: arr(idStr, 20),
        examKey: nStr(300),
        timeLimitMin: { type: ['number', 'null'], minimum: 0, maximum: 1000 },
        trackingLevel: { type: 'string', enum: ['full', 'time_only'] },
        examStarted: { type: ['boolean', 'null'] },
        instances: { type: 'object', maxProperties: 200, propertyNames: uuid, additionalProperties: { $ref: '#/definitions/Instance' } },
        tabIds: arr({ type: 'integer', minimum: -1, maximum: 1e10 }, 200),
        lastTabId: { type: ['integer', 'null'], minimum: -1, maximum: 1e10 },
        reloadCount: int(0, 1e6),
        concurrentWith: arr(uuid, 200),
        linkCandidates: arr(obj({ sessionId: uuid, reason: str(60) }, ['sessionId', 'reason']), 200),
        resultCandidates: arr({ $ref: '#/definitions/ResultCandidate' }, 5),
        study4RestoreUsed: { type: 'boolean' },
        progress: obj({
          totalQuestions: nInt,
          answeredCount: nInt,
          markedCount: nInt,
          fieldStatus: { type: 'object', maxProperties: 10, propertyNames: { enum: ['totalQuestions', 'answeredCount', 'markedCount'] }, additionalProperties: fieldStatus },
        }),
        markedQuestions: {
          type: 'object',
          maxProperties: 1000,
          propertyNames: { type: 'string', pattern: '^\\d{1,15}$' },
          additionalProperties: obj({ qid: idStr, questionNumber: nInt, partLabel: nStr(80), markedAt: ts }),
        },
        currentPart: nStr(80),
        partsVisited: arr(str(80), 50),
        submit: obj({ intents: arr({ $ref: '#/definitions/SubmitIntent' }, 20), confirmedAt: nTs }),
        resultId: nId,
        resultSummary: { oneOf: [{ type: 'null' }, { $ref: '#/definitions/ResultSummary' }] },
        manualResultSummary: { $ref: '#/definitions/ResultSummary' },
        linkedExamSessionId: nUuid,
        reviewPages: arr({ type: 'string', enum: ['RESULT', 'REVIEW'] }, 2),
        testData: { type: 'boolean', description: 'true = dữ liệu kiểm thử, không đưa vào phân tích năng lực mặc định (§4.7)' },
        testDataReason: nStr(60),
        compat: obj(
          {
            examFamily: { type: 'string', enum: vals(Compat.ExamFamily) },
            section: { type: ['string', 'null'], enum: ['LISTENING', 'READING', 'WRITING', 'SPEAKING', null] },
            layoutFamily: { type: 'string', enum: vals(Compat.LayoutFamily) },
            supportLevel: { type: 'string', enum: vals(Compat.SupportLevel) },
            source: { type: 'string', enum: ['detection', 'migration'] },
          },
          ['examFamily', 'layoutFamily', 'supportLevel', 'source'],
          { description: 'v0.2.0 (schema 1.2.0, tuỳ chọn): phân loại tương thích. source=migration: suy ra từ dữ liệu v0.1.x khi nâng cấp.' }
        ),
        time: { $ref: '#/definitions/TimeStats' },
        nextSequence: int(1, 1e9),
        eventCount: int(0, 1e9),
      },
      ['sessionId', 'kind', 'status', 'startKind', 'schemaVersion', 'createdAt', 'updatedAt', 'testId', 'time', 'testData', 'nextSequence'],
      {
        description:
          'Phiên học (§4.2). EXAM = làm bài (layout mặc định); VISIT = toeic-v2, chỉ ghi thời gian, examStarted=null; REVIEW = xem kết quả/chữa đề; PERSONAL = hành động không gắn phiên.',
      }
    ),
    ResultSummary: obj(
      {
        ...Object.fromEntries(SUMMARY_FIELDS.map((f) => [f, nNum])),
        fieldStatus: { type: 'object', maxProperties: 20, propertyNames: { enum: SUMMARY_FIELDS }, additionalProperties: fieldStatus },
        consistency: obj({ sumMatchesTotal: { type: ['boolean', 'null'] }, correctMatchesRatio: { type: ['boolean', 'null'] } }),
        source: { type: 'string', enum: ['study4_result_page', 'manual_entry', 'manual', 'not_collected'], description: "manual_entry = người dùng tự nhập (giá trị code ghi từ v0.1.0); 'manual' giữ để tương thích" },
        parserVersion: nStr(60),
        selectorVersion: nStr(80),
      },
      [...SUMMARY_FIELDS, 'fieldStatus', 'source'],
      { description: 'Tóm tắt kết quả (§4.4). Không tự quy đổi điểm TOEIC: scaledScore/listeningScore/readingScore = null + unverified.' }
    ),
    TagStats: obj({
      status: fieldStatus,
      parserVersion: nStr(60),
      groups: arr(
        obj({
          scope: str(40),
          rows: arr(
            obj(
              {
                tagLabel: str(120),
                correctCount: nInt,
                wrongCount: nInt,
                skippedCount: nInt,
                study4ReportedAccuracy: nNum,
                questions: arr(obj({ questionNumber: int(0, 1e6), status: { type: 'string', enum: ['correct', 'wrong', 'unanswered'] } }), 500),
              },
              ['tagLabel']
            ),
            200
          ),
        }),
        20
      ),
    }),
    QuestionStatuses: obj({
      total: int(0, 1e6),
      counts: obj({ correct: int(0, 1e6), wrong: int(0, 1e6), unanswered: int(0, 1e6), unknown: int(0, 1e6) }),
      questions: arr(obj({ qid: idStr, questionNumber: nInt, status: { type: ['string', 'null'], enum: ['correct', 'wrong', 'unanswered', null] } }), 2000),
    }),
    Result: obj(
      {
        resultId: idStr,
        testId: idStr,
        testTitle: nStr(300),
        modeHint: { type: ['string', 'null'], enum: ['PRACTICE', 'FULL', null] },
        origin: { type: 'string', enum: ['submitted', 'observed', 'observed_review', 'user_linked', 'manual', 'imported'] },
        sessionId: nUuid,
        candidateSessionIds: arr(uuid, 5),
        linkedAt: nTs,
        reviewSessionIds: arr(uuid, 30),
        firstSeenAt: ts,
        createdAt: ts,
        updatedAt: ts,
        summary: { $ref: '#/definitions/ResultSummary' },
        manualSummary: { $ref: '#/definitions/ResultSummary' },
        summaryStatus: { type: 'string', enum: ['not_collected', 'collected', 'manual'] },
        tagStats: { oneOf: [{ type: 'null' }, { $ref: '#/definitions/TagStats' }] },
        questionStatuses: { oneOf: [{ type: 'null' }, { $ref: '#/definitions/QuestionStatuses' }] },
        testData: { type: 'boolean' },
        testDataReason: nStr(60),
        schemaVersion: ver,
      },
      ['resultId', 'testId', 'origin', 'firstSeenAt', 'summary', 'summaryStatus', 'testData'],
      { description: 'Kết quả một lượt làm bài. resultId là khoá chống trùng.' }
    ),
    Note: obj(
      {
        noteId: uuid,
        sessionId: uuid,
        testId: nId,
        resultId: nId,
        scope: { type: 'string', enum: ['session', 'question'] },
        qid: nId,
        questionNumber: nInt,
        text: { type: 'string', maxLength: 5000, description: 'Ghi chú cá nhân do người dùng tự viết' },
        createdAt: ts,
        updatedAt: ts,
        testData: { type: 'boolean' },
        testDataReason: nStr(60),
        schemaVersion: ver,
      },
      ['noteId', 'sessionId', 'scope', 'text', 'createdAt', 'updatedAt']
    ),
    ReviewItem: obj(
      {
        reviewItemId: { type: 'string', maxLength: 80, pattern: '^[0-9A-Za-z-]{1,40}:[0-9A-Za-z]{1,20}$' },
        sessionId: uuid,
        resultId: nId,
        testId: nId,
        qid: nId,
        questionNumber: nInt,
        partLabel: nStr(80),
        sources: arr({ type: 'string', enum: ['marked', 'wrong', 'unanswered', 'manual', 'saved'] }, 5),
        errorCategory: { type: ['string', 'null'], enum: [...C.ErrorCategory.map((e) => e.id), null] },
        note: { type: 'string', maxLength: 2000 },
        status: { type: 'string', enum: ['todo', 'done'] },
        createdAt: ts,
        updatedAt: ts,
        testData: { type: 'boolean' },
        testDataReason: nStr(60),
        schemaVersion: ver,
      },
      ['reviewItemId', 'sessionId', 'status', 'createdAt', 'updatedAt'],
      { description: 'Câu cần ôn. Chỉ có metadata (số câu, qid, nguồn) + phân loại lỗi và ghi chú của người dùng; không có nội dung câu hỏi/đáp án.' }
    ),
    Knowledge: obj(
      {
        knowledgeId: uuid,
        type: { type: 'string', enum: C.KnowledgeTypes.map((k) => k.id), description: '1.3.0: 10 loại / 9 nhóm hiển thị (paraphrase thuộc nhóm Từ vựng, giữ enum cũ).' },
        title: { type: 'string', maxLength: 200 },
        fields: { type: 'object', maxProperties: 20, propertyNames: safeKey, additionalProperties: { type: 'string', maxLength: 1000 } },
        note: { type: 'string', maxLength: 3000 },
        tags: arr({ type: 'string', maxLength: 40 }, 10),
        errorCategory: nStr(40),
        source: obj({ sessionId: nUuid, testId: nId, resultId: nId, qid: nId, questionNumber: nInt, partLabel: nStr(80) }),
        mastery: obj(
          {
            level: int(0, 5),
            label: { type: 'string', enum: C.MasteryLevel.map((m) => m.label) },
            reviewCount: int(0, 1e6),
            lastReviewedAt: nTs,
          },
          ['level']
        ),
        origin: { type: 'string', enum: C.KnowledgeOrigin, description: "1.3.0: user | rules (gợi ý theo luật đã được xác nhận) | import. 'ai' để dành cho 6D." },
        // ---- 1.3.0 (tuỳ chọn để file 1.0–1.2 vẫn hợp lệ; client 1.3 luôn ghi đủ) ----
        senseKey: { type: 'string', maxLength: C.KnowledgeLimits.senseKeyMax, pattern: '^[^\\u0000-\\u001f<>A-Z]*$', description: 'Khoá nghĩa/từ loại (đã chuẩn hoá: chữ thường, gộp khoảng trắng). "" = chưa phân nghĩa.' },
        context: {
          oneOf: [
            { type: 'null' },
            obj(
              {
                text: { type: 'string', maxLength: C.KnowledgeLimits.contextTextMax },
                authoredBy: { const: 'user' },
                sourceKind: { type: 'string', enum: C.ContextSourceKind },
              },
              ['text', 'authoredBy', 'sourceKind']
            ),
          ],
          description: 'Ngữ cảnh do NGƯỜI DÙNG tự viết. Không có giá trị sourceKind nào cho nội dung STUDY4 tự động; không lưu URL.',
        },
        provenance: {
          oneOf: [
            { type: 'null' },
            obj(
              {
                generator: { type: 'string', enum: ['rules', 'import'] },
                generatorVersion: { type: 'string', pattern: '^[0-9A-Za-z._-]{1,20}$' },
                ruleId: { type: ['string', 'null'], pattern: '^[A-Za-z0-9._:-]{1,60}$' },
                inputHash: { type: ['string', 'null'], pattern: '^[0-9a-f]{64}$' },
                createdAt: ts,
                signal: { type: ['string', 'null'], enum: ['strong', 'weak', null] },
                editedByUser: { type: 'boolean' },
              },
              ['generator', 'generatorVersion', 'createdAt', 'editedByUser']
            ),
          ],
          description: 'Bắt buộc khi origin ≠ user. Không lưu văn bản đầu vào (chỉ sha256). signal KHÔNG phải xác suất.',
        },
        reviewState: { type: 'string', enum: ['confirmed'], description: 'Chỉ confirmed được nằm trong store knowledge và file xuất. draft/rejected chỉ ở store riêng trên máy.' },
        learningStatus: { type: 'string', enum: C.LearningStatus, description: '"Chờ bổ sung" không phải giá trị lưu (dẫn xuất từ nội dung).' },
        srs: {
          oneOf: [
            { type: 'null' },
            obj({
              dueAt: nTs,
              intervalDays: int(0, 100000),
              ease: { type: 'number', minimum: 1.3, maximum: 10 },
              lapses: int(0, 1e6),
              streak: int(0, 1e6),
              reviewCount: int(0, 1e6),
              lastGrade: { type: ['string', 'null'], enum: [...C.ReviewGrade, null] },
              lastReviewId: nUuid,
              lastReviewedAt: nTs,
            }),
          ],
          description: 'DẪN XUẤT từ reviewLog (không phải nguồn sự thật, không gửi lên máy chủ).',
        },
        normalizedKey: { type: 'string', maxLength: 400, description: 'DẪN XUẤT (N1–N4); máy chủ tự tính, không gửi.' },
        testData: { type: 'boolean' },
        testDataReason: nStr(60),
        createdAt: ts,
        updatedAt: ts,
        schemaVersion: ver,
      },
      ['knowledgeId', 'type', 'fields', 'mastery', 'createdAt', 'updatedAt'],
      { description: 'Kho kiến thức do người dùng tự ghi (Vocabulary, Grammar, Collocations, Paraphrases, Tips, Error Patterns + Mastery Levels).' }
    ),
    ReviewEntry: obj(
      {
        reviewId: uuid,
        knowledgeId: uuid,
        kind: { type: 'string', enum: ['graded', 'status_set'] },
        grade: { type: ['string', 'null'], enum: [...C.ReviewGrade, null] },
        status: { type: ['string', 'null'], enum: [...C.LearningStatus, null] },
        reviewedAt: ts,
        installId: uuid,
        clientSeq: int(1, 1e12),
        effectiveAt: nTs,
        clockSkew: { type: 'boolean' },
        schemaVersion: ver,
        createdAt: ts,
        testData: { type: 'boolean' },
      },
      ['reviewId', 'knowledgeId', 'kind', 'reviewedAt', 'installId', 'clientSeq'],
      { description: '1.3.0: một lượt ôn / đặt trạng thái — CHỈ-THÊM. Thứ tự phát lại (effectiveAt ?? reviewedAt, installId, clientSeq, reviewId).' }
    ),
    Settings: {
      type: 'object',
      description: 'chrome.storage.local["settings"] (KHÔNG được nhập từ file). Mọi tính năng thu thập mở rộng mặc định TẮT; aiAssist luôn false ở v0.1.',
      properties: {
        consentGiven: { type: 'boolean', default: false },
        consentAt: nTs,
        trackingPaused: { type: 'boolean', default: false },
        theme: { type: 'string', enum: ['auto', 'light', 'dark'] },
        mascot: { type: 'object' },
        time: {
          type: 'object',
          properties: { interactionWindowSec: { type: 'integer' }, quietGraceSec: { type: 'integer' }, heartbeatSec: { type: 'integer' } },
        },
        features: {
          type: 'object',
          properties: Object.fromEntries(Object.keys(C.DEFAULT_SETTINGS.features).map((k) => [k, { type: 'boolean', default: false }])),
        },
        sync: { type: 'object', properties: { adapter: { type: 'string', enum: ['local-only'] } } },
      },
    },
    ExportBundle: obj(
      {
        format: { const: 'lac-copilot-export' },
        schemaVersion: ver,
        extensionVersion: { type: 'string', pattern: '^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$' },
        selectorVersion: nStr(80),
        exportedAt: { type: 'string', format: 'date-time', maxLength: 40 },
        exportPurpose: { const: 'test_and_backup' },
        includesTestData: { type: 'boolean' },
        settings: {
          oneOf: [
            { type: 'null' },
            obj({
              theme: { type: 'string', enum: ['auto', 'light', 'dark'] },
              features: { type: 'object', maxProperties: 20, propertyNames: { enum: Object.keys(C.DEFAULT_SETTINGS.features) }, additionalProperties: { type: 'boolean' } },
              time: { type: 'object', maxProperties: 10, propertyNames: { enum: Object.keys(C.DEFAULT_SETTINGS.time) }, additionalProperties: { type: 'integer', minimum: 0, maximum: 86400 } },
            }),
          ],
          description: 'Chỉ để tham khảo; LAC KHÔNG nhập settings từ file.',
        },
        counts: { type: 'object', maxProperties: 20, propertyNames: { type: 'string', pattern: '^[A-Za-z]{1,30}$' }, additionalProperties: int(0, 1e7) },
        data: obj(
          {
            sessions: arr({ $ref: '#/definitions/Session' }, 50000),
            events: arr({ $ref: '#/definitions/Event' }, 200000),
            results: arr({ $ref: '#/definitions/Result' }, 50000),
            notes: arr({ $ref: '#/definitions/Note' }, 50000),
            reviewItems: arr({ $ref: '#/definitions/ReviewItem' }, 50000),
            knowledge: arr({ $ref: '#/definitions/Knowledge' }, 50000),
            reviewLog: arr({ $ref: '#/definitions/ReviewEntry' }, 500000),
          },
          ['sessions', 'events', 'results', 'notes', 'reviewItems', 'knowledge']
        ),
      },
      ['format', 'schemaVersion', 'extensionVersion', 'exportedAt', 'exportPurpose', 'includesTestData', 'counts', 'data'],
      { description: 'JSON Export — cơ chế KIỂM THỬ và DỰ PHÒNG (exportPurpose = test_and_backup), không phải kênh đồng bộ chính thức.' }
    ),
  },
};

const json = JSON.stringify(schema, null, 2) + '\n';
fs.writeFileSync(OUT, json);
const js =
  '/* AUTO-GENERATED bởi tools/build-schema.js — KHÔNG SỬA TAY. Lược đồ dữ liệu ' +
  C.SCHEMA_VERSION +
  ' nhúng trong extension để kiểm tra file JSON khi nhập (không tải từ mạng). */\n' +
  "(function (root) {\n  'use strict';\n  const LAC = (root.LAC = root.LAC || {});\n  const DataSchema = " +
  JSON.stringify(schema) +
  ";\n  LAC.DataSchema = DataSchema;\n  if (typeof module !== 'undefined' && module.exports) module.exports = DataSchema;\n})(typeof globalThis !== 'undefined' ? globalThis : self);\n";
fs.writeFileSync(OUT_JS, js);
console.log('DATA_SCHEMA.json + extension/src/shared/dataSchema.js written (schema ' + C.SCHEMA_VERSION + ')');
