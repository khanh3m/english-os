/*
 * LAC AI Copilot — SuggestionService (Phase 6C WP8c, gợi ý theo luật E0). Chạy trong service worker.
 *   • run: văn bản người dùng tự dán → RuleExtractor → tối đa 20 bản nháp trong `knowledgeDrafts`. Văn bản KHÔNG được lưu, không ghi log.
 *   • accept: lưu bằng SessionTracker.saveKnowledge (origin 'rules') — cùng kiểm hợp lệ và chặn trùng như mọi mục khác.
 *   • reject: chỉ giữ { id, inputHash, ruleId, rejectedAt } trong `rejectedSuggestions`; id = SHA-256(khoá mục), không có nội dung.
 *   • Bộ đếm theo luật + chuỗi ngẫu nhiên của máy: chrome.storage.local (STATE_KEY). Không đồng bộ, không xuất, mất khi xoá dữ liệu cục bộ.
 * Không mạng, không AI. Khi bật "Ẩn mọi tính năng AI và gợi ý" mọi thao tác bị từ chối (suggestions_hidden).
 * Gọi trong `exclusive` của service worker (đọc-sửa-ghi tuần tự).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const req = (p) => (typeof require === 'function' ? require(p) : null);
  const C = LAC.Constants || req('../shared/constants.js');
  const U = LAC.Util || req('../shared/util.js');
  const KM = LAC.KnowledgeModel || req('../shared/knowledgeModel.js');
  const RX = LAC.RuleExtractor || req('../shared/ruleExtractor.js');

  const STATE_KEY = 'lac.suggestions';
  /** Trường người dùng được sửa trên bản nháp, theo loại. */
  const EDITABLE = Object.freeze({
    phrasalVerb: ['meaningVi', 'example'],
    collocation: ['meaningVi', 'example'],
    errorPattern: ['description', 'remedy', 'wrong', 'right'],
  });
  const TITLE_FIELD = Object.freeze({ phrasalVerb: 'term', collocation: 'phrase', errorPattern: 'category' });

  class SuggestionError extends Error {
    constructor(code) {
      super(code);
      this.code = code;
    }
  }

  async function sha256(text) {
    const buf = await root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const byOrder = (a, b) => a.order - b.order;

  class SuggestionService {
    constructor({ db, tracker, storage, now = () => Date.now() } = {}) {
      this.db = db;
      this.tracker = tracker;
      this.storage = storage;
      this.now = now;
    }

    async _guard() {
      if ((await this.storage.getSettings()).hideAiFeatures) throw new SuggestionError('suggestions_hidden');
    }

    async _state() {
      const got = await this.storage.local.get(STATE_KEY);
      const s = got && got[STATE_KEY];
      return { salt: s && typeof s.salt === 'string' ? s.salt : null, counts: s && s.counts && typeof s.counts === 'object' ? s.counts : {} };
    }

    async _count(ruleId, key) {
      const st = await this._state();
      const cur = { accepted: 0, edited: 0, rejected: 0, ...(st.counts[ruleId] || {}) };
      cur[key]++;
      await this.storage.local.set({ [STATE_KEY]: { ...st, counts: { ...st.counts, [ruleId]: cur } } });
    }

    /** Băm kèm chuỗi ngẫu nhiên chỉ có trên máy: inputHash đi theo mục đã duyệt lên máy chủ, nên không được đoán ngược từ câu ngắn. */
    async _inputHash(text) {
      const st = await this._state();
      if (!st.salt) {
        st.salt = [...root.crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
        await this.storage.local.set({ [STATE_KEY]: st });
      }
      return sha256(st.salt + '\n' + text);
    }

    /** Gắn tình trạng "đã có trong kho" tại thời điểm xem (kho có thể đã đổi từ lúc tìm). */
    async _present(drafts) {
      const all = await this.db.getAll('knowledge');
      return drafts.sort(byOrder).map((d) => {
        const dup = KM.classifyDuplicates({ type: d.type, title: d.title, senseKey: d.senseKey }, all);
        return {
          draftId: d.draftId, type: d.type, title: d.title, senseKey: d.senseKey, fields: d.fields, signal: d.signal, ruleId: d.ruleId, rationale: d.rationale, edited: d.edited,
          existing: dup.exact ? { knowledgeId: dup.exact.knowledgeId, title: dup.exact.title } : null,
          otherSenses: dup.senseAmbiguous ? dup.otherSenses.map((x) => ({ title: x.title, senseKey: x.senseKey })) : [],
        };
      });
    }

    async list() {
      await this._guard();
      const [drafts, st] = [await this.db.getAll('knowledgeDrafts'), await this._state()];
      return { drafts: await this._present(drafts), counts: st.counts };
    }

    async run({ text, replace = false } = {}) {
      await this._guard();
      const src = typeof text === 'string' ? text : '';
      if (!src.trim()) throw new SuggestionError('text_empty');
      if (src.length > C.SUGGEST_TEXT_MAX) throw new SuggestionError('text_too_long');
      const old = await this.db.getAll('knowledgeDrafts');
      if (!replace) {
        const pending = (await this._present(old)).filter((d) => !d.existing || d.edited).length;
        if (pending) throw new SuggestionError('drafts_pending');
      }
      const now = this.now();
      const rejected = new Set((await this.db.getAll('rejectedSuggestions')).map((r) => r.id));
      const knowledge = await this.db.getAll('knowledge');
      const inputHash = await this._inputHash(src);
      const fresh = [];
      const known = [];
      let skipped = 0;
      for (const s of RX.extract(src)) {
        const key = KM.itemKey({ type: s.type, title: s.title, senseKey: '' });
        if (rejected.has(await sha256(key))) {
          skipped++;
          continue;
        }
        (KM.classifyDuplicates({ type: s.type, title: s.title, senseKey: '' }, knowledge).exact ? known : fresh).push(s);
      }
      const max = C.KnowledgeLimits.draftsPerRunMax;
      const total = fresh.length + known.length;
      const drafts = [...fresh, ...known].slice(0, max).map((s, order) => ({
        draftId: U.uuid(),
        knowledgeId: U.uuid(), // id của mục sẽ lưu: sinh sẵn → bấm đúp / thử lại không tạo hai mục
        type: s.type,
        title: s.title,
        senseKey: '',
        fields: { ...s.fields },
        signal: s.signal,
        ruleId: s.ruleId,
        rationale: s.rationale,
        ruleTitle: s.title,
        generatorVersion: RX.GENERATOR_VERSION,
        inputHash,
        origin: 'rules',
        reviewState: C.ReviewState.DRAFT,
        edited: false,
        order,
        createdAt: now,
      }));
      await this.db.write([{ store: 'knowledgeDrafts', type: 'clear' }, ...drafts.map((value) => ({ store: 'knowledgeDrafts', type: 'put', value }))]);
      return { drafts: await this._present(drafts), skipped, more: Math.max(0, total - max), counts: (await this._state()).counts };
    }

    async _draft(draftId) {
      const d = typeof draftId === 'string' ? await this.db.get('knowledgeDrafts', draftId) : null;
      if (!d) throw new SuggestionError('draft_not_found');
      return d;
    }

    async edit({ draftId, title, senseKey, fields } = {}) {
      await this._guard();
      const d = await this._draft(draftId);
      const next = { ...d, title: String(title == null ? d.title : title).trim(), senseKey: KM.normalizeSenseKey(senseKey == null ? d.senseKey : senseKey), fields: { ...d.fields } };
      if (!next.title) throw new SuggestionError('title_empty');
      if (next.title.length > C.KnowledgeLimits.titleMax) throw new SuggestionError('title_too_long');
      if (next.senseKey.length > C.KnowledgeLimits.senseKeyMax) throw new SuggestionError('sense_key_too_long');
      for (const k of EDITABLE[d.type]) {
        if (!fields || typeof fields[k] !== 'string') continue;
        const v = fields[k].trim();
        if (v.length > C.KnowledgeLimits.fieldValueMax) throw new SuggestionError('field_too_long');
        if (v || next.fields[k]) next.fields[k] = v;
      }
      next.fields[TITLE_FIELD[d.type]] = next.title;
      next.edited = d.edited || next.title !== d.title || next.senseKey !== d.senseKey || JSON.stringify(next.fields) !== JSON.stringify(d.fields);
      await this.db.write([{ store: 'knowledgeDrafts', type: 'put', value: next }]);
      return { draft: (await this._present([next]))[0] };
    }

    /** Lưu từng mục; một mục lỗi không chặn mục khác. → { saved, results: [{ draftId, title, ok, knowledgeId | error }] } */
    async accept({ draftIds } = {}) {
      await this._guard();
      const ids = [...new Set(Array.isArray(draftIds) ? draftIds : [])].slice(0, C.KnowledgeLimits.draftsPerRunMax);
      const results = [];
      for (const draftId of ids) {
        let title = '';
        try {
          const d = await this._draft(draftId);
          title = d.title;
          results.push({ draftId, title, ok: true, knowledgeId: await this._accept(d) });
        } catch (e) {
          results.push({ draftId, title, ok: false, error: (e && e.code) || 'save_failed' });
        }
      }
      return { saved: results.filter((r) => r.ok).length, results, ...(await this.list()) };
    }

    async _accept(d) {
      // Service worker bị dừng giữa "lưu mục" và "xoá bản nháp" → mục đã có đúng id này: chỉ dọn bản nháp, không lưu đè.
      if (!(await this.db.get('knowledge', d.knowledgeId))) {
        const item = {
          knowledgeId: d.knowledgeId,
          type: d.type,
          title: d.title,
          senseKey: d.senseKey,
          fields: d.fields,
          masteryLevel: 0,
          note: '',
          tags: [],
          origin: 'rules',
          provenance: { generator: 'rules', generatorVersion: d.generatorVersion, ruleId: d.ruleId, inputHash: d.inputHash, createdAt: d.createdAt, signal: d.signal, editedByUser: !!d.edited },
        };
        if ((await this.tracker.checkKnowledgeDuplicates(item)).senseAmbiguous) throw new SuggestionError('sense_ambiguous');
        await this.tracker.saveKnowledge(item);
      }
      await this.db.write([{ store: 'knowledgeDrafts', type: 'delete', key: d.draftId }]);
      await this._count(d.ruleId, d.edited ? 'edited' : 'accepted');
      return d.knowledgeId;
    }

    async reject({ draftId } = {}) {
      await this._guard();
      const d = await this._draft(draftId);
      const id = await sha256(KM.itemKey({ type: d.type, title: d.ruleTitle, senseKey: '' })); // cụm gốc của luật, kể cả khi bản nháp đã sửa
      await this.db.write([
        { store: 'rejectedSuggestions', type: 'put', value: { id, inputHash: d.inputHash, ruleId: d.ruleId, rejectedAt: this.now() } },
        { store: 'knowledgeDrafts', type: 'delete', key: d.draftId },
      ]);
      await this._count(d.ruleId, 'rejected');
      return this.list();
    }
  }

  SuggestionService.STATE_KEY = STATE_KEY;
  SuggestionService.EDITABLE = EDITABLE;
  LAC.SuggestionService = SuggestionService;
  if (typeof module !== 'undefined' && module.exports) module.exports = SuggestionService;
})(typeof globalThis !== 'undefined' ? globalThis : self);
