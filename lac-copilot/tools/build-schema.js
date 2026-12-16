#!/usr/bin/env node
/*
 * Sinh DATA_SCHEMA.json (JSON Schema draft-07) từ hằng số của extension → enum luôn khớp với code.
 * Mô tả: Event, Session, Result, ResultSummary, Note, ReviewItem, Knowledge, Settings, Export bundle.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('../extension/src/shared/constants.js');

const OUT = path.resolve(__dirname, '..', 'DATA_SCHEMA.json');
const vals = (o) => Object.values(o);
const nullable = (t) => ({ type: Array.isArray(t) ? [...t, 'null'] : [t, 'null'] });
const nInt = { type: ['integer', 'null'], minimum: 0 };
const nNum = { type: ['number', 'null'] };
const nStr = { type: ['string', 'null'] };
const uuid = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' };
const idStr = { type: 'string', pattern: '^\\d+$' };
const nId = { type: ['string', 'null'], pattern: '^\\d+$' };
const ts = { type: 'number', description: 'Unix epoch (ms)' };
const nTs = { type: ['number', 'null'], description: 'Unix epoch (ms)' };
const fieldStatus = { type: 'string', enum: vals(C.FieldStatus) };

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

const schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  $id: 'https://english-os.local/schemas/lac-copilot/' + C.SCHEMA_VERSION + '/DATA_SCHEMA.json',
  title: 'LAC AI Copilot — Data Schema v' + C.SCHEMA_VERSION,
  description:
    'Lược đồ dữ liệu cục bộ của LAC AI Copilot (IndexedDB "lac-copilot") và định dạng JSON Export "lac-copilot-export". ' +
    'Quy ước: dữ liệu chưa biết = null kèm fieldStatus (missing/unverified/not_collected), KHÔNG dùng 0. ' +
    'Không có trường nào chứa nội dung câu hỏi, lựa chọn, đáp án, transcript, lời giải, cookie, token hay userId STUDY4. ' +
    'File này được sinh bởi tools/build-schema.js từ extension/src/shared/constants.js.',
  type: 'object',
  $ref: '#/definitions/ExportBundle',
  definitions: {
    TimeStats: {
      type: 'object',
      description:
        'Thời gian đo tách biệt (§4.5). estimatedFocusedMs là ƯỚC TÍNH, không phải thời gian tập trung tuyệt đối. Bất biến: visibleMs = estimatedFocusedMs + idleMs.',
      required: TIME_FIELDS,
      properties: {
        ...Object.fromEntries(TIME_FIELDS.map((f) => [f, { type: 'number', minimum: 0 }])),
        perPartVisibleMs: { type: 'object', additionalProperties: { type: 'number', minimum: 0 } },
        estimate: { type: 'object' },
      },
    },
    Event: {
      type: 'object',
      description: 'Bản ghi sự kiện (§4.6). idempotencyKey = eventId. HEARTBEAT không bao giờ được lưu thành event.',
      required: ['eventId', 'sessionId', 'sequence', 'globalSeq', 'schemaVersion', 'selectorVersion', 'eventType', 'timestamp', 'ts', 'testId', 'resultId', 'payload', 'syncStatus', 'idempotencyKey', 'testData'],
      properties: {
        eventId: uuid,
        sessionId: uuid,
        sequence: { type: 'integer', minimum: 1, description: 'Tăng dần trong phạm vi phiên' },
        globalSeq: { type: 'integer', minimum: 1, description: 'Tăng dần toàn cục (unique)' },
        importedGlobalSeq: nInt,
        schemaVersion: { type: 'string' },
        selectorVersion: { type: 'string' },
        eventType: { type: 'string', enum: vals(C.EventType).filter((t) => !C.EPHEMERAL_EVENTS.includes(t)) },
        timestamp: { type: 'string', format: 'date-time' },
        ts,
        testId: nId,
        resultId: nId,
        pageType: { type: ['string', 'null'], enum: [...vals(C.PageType), null] },
        instanceId: { type: ['string', 'null'] },
        localSeq: nInt,
        source: { type: 'string', enum: ['content', 'outbox', 'background', 'sidepanel', 'import'] },
        payload: { type: 'object' },
        testData: { type: 'boolean' },
        syncStatus: { type: 'string', enum: vals(C.SyncStatus) },
        syncAttempts: { type: 'integer', minimum: 0 },
        nextAttemptAt: nTs,
        lastSyncError: nStr,
        syncedAt: nTs,
        inflightAt: nTs,
        attemptId: nStr,
        idempotencyKey: uuid,
        createdAt: ts,
      },
    },
    SubmitIntent: {
      type: 'object',
      required: ['intentId', 'eventId', 'at', 'outcome'],
      properties: {
        intentId: { type: 'string' },
        eventId: uuid,
        at: ts,
        updatedAt: ts,
        outcome: { type: 'string', enum: vals(C.SubmitOutcome) },
        answeredCount: nInt,
      },
    },
    Session: {
      type: 'object',
      description:
        'Phiên học (§4.2). EXAM = làm bài (layout mặc định); VISIT = toeic-v2, chỉ ghi thời gian, examStarted=null; REVIEW = xem kết quả/chữa đề; PERSONAL = hành động không gắn phiên.',
      required: ['sessionId', 'kind', 'status', 'startKind', 'schemaVersion', 'createdAt', 'updatedAt', 'testId', 'time', 'testData', 'nextSequence'],
      properties: {
        sessionId: uuid,
        kind: { type: 'string', enum: vals(C.SessionKind) },
        status: { type: 'string', enum: vals(C.SessionStatus) },
        startKind: { type: 'string', enum: vals(C.StartKind) },
        endReason: nStr,
        schemaVersion: { type: 'string' },
        selectorVersion: nStr,
        createdAt: ts,
        updatedAt: ts,
        startedAt: ts,
        lastSeenAt: ts,
        endedAt: nTs,
        testId: nId,
        testTitle: nStr,
        mode: { type: ['string', 'null'], enum: ['PRACTICE', 'FULL', null] },
        layout: { type: 'string' },
        partIds: { type: 'array', items: idStr },
        examKey: nStr,
        timeLimitMin: nNum,
        trackingLevel: { type: 'string', enum: ['full', 'time_only'] },
        examStarted: { type: ['boolean', 'null'] },
        instances: { type: 'object' },
        tabIds: { type: 'array', items: { type: 'integer' } },
        lastTabId: { type: ['integer', 'null'] },
        reloadCount: { type: 'integer', minimum: 0 },
        concurrentWith: { type: 'array', items: uuid },
        linkCandidates: { type: 'array', items: { type: 'object', required: ['sessionId', 'reason'], properties: { sessionId: uuid, reason: { type: 'string' } } } },
        study4RestoreUsed: { type: 'boolean' },
        progress: {
          type: 'object',
          properties: { totalQuestions: nInt, answeredCount: nInt, markedCount: nInt, fieldStatus: { type: 'object', additionalProperties: fieldStatus } },
        },
        markedQuestions: {
          type: 'object',
          additionalProperties: { type: 'object', properties: { qid: idStr, questionNumber: nInt, partLabel: nStr, markedAt: ts } },
        },
        currentPart: nStr,
        partsVisited: { type: 'array', items: { type: 'string' } },
        submit: { type: 'object', properties: { intents: { type: 'array', items: { $ref: '#/definitions/SubmitIntent' } }, confirmedAt: nTs } },
        resultId: nId,
        resultSummary: { oneOf: [{ type: 'null' }, { $ref: '#/definitions/ResultSummary' }] },
        manualResultSummary: { $ref: '#/definitions/ResultSummary' },
        linkedExamSessionId: { oneOf: [{ type: 'null' }, uuid] },
        reviewPages: { type: 'array', items: { type: 'string', enum: ['RESULT', 'REVIEW'] } },
        testData: { type: 'boolean', description: 'true = dữ liệu kiểm thử, không đưa vào phân tích năng lực mặc định (§4.7)' },
        testDataReason: nStr,
        time: { $ref: '#/definitions/TimeStats' },
        nextSequence: { type: 'integer', minimum: 1 },
        eventCount: { type: 'integer', minimum: 0 },
      },
    },
    ResultSummary: {
      type: 'object',
      description: 'Tóm tắt kết quả (§4.4). Không tự quy đổi điểm TOEIC: scaledScore/listeningScore/readingScore = null + unverified.',
      required: [...SUMMARY_FIELDS, 'fieldStatus', 'source'],
      properties: {
        ...Object.fromEntries(SUMMARY_FIELDS.map((f) => [f, nNum])),
        fieldStatus: { type: 'object', additionalProperties: fieldStatus },
        consistency: { type: 'object', properties: { sumMatchesTotal: { type: ['boolean', 'null'] }, correctMatchesRatio: { type: ['boolean', 'null'] } } },
        source: { type: 'string', enum: ['study4_result_page', 'manual', 'not_collected'] },
        parserVersion: nStr,
        selectorVersion: nStr,
      },
    },
    TagStats: {
      type: 'object',
      properties: {
        status: fieldStatus,
        parserVersion: nStr,
        groups: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              scope: { type: 'string' },
              rows: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['tagLabel'],
                  properties: {
                    tagLabel: { type: 'string', maxLength: 120 },
                    correctCount: nInt,
                    wrongCount: nInt,
                    skippedCount: nInt,
                    study4ReportedAccuracy: nNum,
                    questions: {
                      type: 'array',
                      items: { type: 'object', properties: { questionNumber: { type: 'integer' }, status: { type: 'string', enum: ['correct', 'wrong', 'unanswered'] } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    Result: {
      type: 'object',
      description: 'Kết quả một lượt làm bài. resultId là khoá chống trùng.',
      required: ['resultId', 'testId', 'origin', 'firstSeenAt', 'summary', 'summaryStatus', 'testData'],
      properties: {
        resultId: idStr,
        testId: idStr,
        testTitle: nStr,
        modeHint: { type: ['string', 'null'] },
        origin: { type: 'string', enum: ['submitted', 'observed', 'observed_review', 'manual', 'imported'] },
        sessionId: { oneOf: [{ type: 'null' }, uuid] },
        reviewSessionIds: { type: 'array', items: uuid },
        firstSeenAt: ts,
        createdAt: ts,
        updatedAt: ts,
        summary: { $ref: '#/definitions/ResultSummary' },
        manualSummary: { $ref: '#/definitions/ResultSummary' },
        summaryStatus: { type: 'string', enum: ['not_collected', 'collected', 'manual'] },
        tagStats: { oneOf: [{ type: 'null' }, { $ref: '#/definitions/TagStats' }] },
        questionStatuses: {
          oneOf: [
            { type: 'null' },
            {
              type: 'object',
              properties: {
                total: { type: 'integer' },
                counts: { type: 'object' },
                questions: { type: 'array', items: { type: 'object', properties: { qid: idStr, questionNumber: nInt, status: { type: ['string', 'null'] } } } },
              },
            },
          ],
        },
        testData: { type: 'boolean' },
        testDataReason: nStr,
        schemaVersion: { type: 'string' },
      },
    },
    Note: {
      type: 'object',
      required: ['noteId', 'sessionId', 'scope', 'text', 'createdAt', 'updatedAt'],
      properties: {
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
        schemaVersion: { type: 'string' },
      },
    },
    ReviewItem: {
      type: 'object',
      description: 'Câu cần ôn. Chỉ có metadata (số câu, qid, nguồn) + phân loại lỗi và ghi chú của người dùng; không có nội dung câu hỏi/đáp án.',
      required: ['reviewItemId', 'sessionId', 'status', 'createdAt', 'updatedAt'],
      properties: {
        reviewItemId: { type: 'string' },
        sessionId: uuid,
        resultId: nId,
        testId: nId,
        qid: nId,
        questionNumber: nInt,
        partLabel: nStr,
        sources: { type: 'array', items: { type: 'string', enum: ['marked', 'wrong', 'unanswered', 'manual', 'saved'] } },
        errorCategory: { type: ['string', 'null'], enum: [...C.ErrorCategory.map((e) => e.id), null] },
        note: { type: 'string', maxLength: 2000 },
        status: { type: 'string', enum: ['todo', 'done'] },
        createdAt: ts,
        updatedAt: ts,
        testData: { type: 'boolean' },
        schemaVersion: { type: 'string' },
      },
    },
    Knowledge: {
      type: 'object',
      description: 'Kho kiến thức do người dùng tự ghi (Vocabulary, Grammar, Collocations, Paraphrases, Tips, Error Patterns + Mastery Levels).',
      required: ['knowledgeId', 'type', 'fields', 'mastery', 'createdAt', 'updatedAt'],
      properties: {
        knowledgeId: uuid,
        type: { type: 'string', enum: C.KnowledgeType.map((k) => k.id) },
        title: { type: 'string', maxLength: 200 },
        fields: { type: 'object', additionalProperties: { type: 'string', maxLength: 1000 } },
        note: { type: 'string', maxLength: 3000 },
        tags: { type: 'array', items: { type: 'string', maxLength: 40 }, maxItems: 10 },
        errorCategory: nStr,
        source: {
          type: 'object',
          properties: { sessionId: { oneOf: [{ type: 'null' }, uuid] }, testId: nId, resultId: nId, qid: nId, questionNumber: nInt, partLabel: nStr },
        },
        mastery: {
          type: 'object',
          required: ['level'],
          properties: {
            level: { type: 'integer', minimum: 0, maximum: 5 },
            label: { type: 'string', enum: C.MasteryLevel.map((m) => m.label) },
            reviewCount: { type: 'integer', minimum: 0 },
            lastReviewedAt: nTs,
          },
        },
        origin: { type: 'string', enum: ['user'] },
        testData: { type: 'boolean' },
        createdAt: ts,
        updatedAt: ts,
        schemaVersion: { type: 'string' },
      },
    },
    Settings: {
      type: 'object',
      description: 'chrome.storage.local["settings"]. Mọi tính năng thu thập mở rộng mặc định TẮT; aiAssist luôn false ở v0.1.',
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
    ExportBundle: {
      type: 'object',
      description: 'JSON Export — cơ chế KIỂM THỬ và DỰ PHÒNG (exportPurpose = test_and_backup), không phải kênh đồng bộ chính thức.',
      required: ['format', 'schemaVersion', 'extensionVersion', 'exportedAt', 'exportPurpose', 'includesTestData', 'counts', 'data'],
      properties: {
        format: { const: 'lac-copilot-export' },
        schemaVersion: { type: 'string', pattern: '^1\\.' },
        extensionVersion: { type: 'string' },
        selectorVersion: nStr,
        exportedAt: { type: 'string', format: 'date-time' },
        exportPurpose: { const: 'test_and_backup' },
        includesTestData: { type: 'boolean' },
        settings: { oneOf: [{ type: 'null' }, { type: 'object', properties: { theme: { type: 'string' }, features: { type: 'object' }, time: { type: 'object' } }, additionalProperties: false }] },
        counts: { type: 'object', additionalProperties: { type: 'integer', minimum: 0 } },
        data: {
          type: 'object',
          required: ['sessions', 'events', 'results', 'notes', 'reviewItems', 'knowledge'],
          additionalProperties: false,
          properties: {
            sessions: { type: 'array', items: { $ref: '#/definitions/Session' } },
            events: { type: 'array', items: { $ref: '#/definitions/Event' } },
            results: { type: 'array', items: { $ref: '#/definitions/Result' } },
            notes: { type: 'array', items: { $ref: '#/definitions/Note' } },
            reviewItems: { type: 'array', items: { $ref: '#/definitions/ReviewItem' } },
            knowledge: { type: 'array', items: { $ref: '#/definitions/Knowledge' } },
          },
        },
      },
    },
  },
};

fs.writeFileSync(OUT, JSON.stringify(schema, null, 2) + '\n');
console.log('DATA_SCHEMA.json written:', path.relative(process.cwd(), OUT));
