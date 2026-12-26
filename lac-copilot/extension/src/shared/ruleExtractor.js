/*
 * LAC AI Copilot — Bộ trích gợi ý theo luật (Phase 6C WP8c, E0).
 * Hàm THUẦN: extract(text) → [{ type, title, fields, signal, ruleId, rationale }]. Không I/O, không mạng, không AI; cùng đầu vào → cùng đầu ra.
 * Khớp theo từ (không theo chuỗi con), không vượt qua dấu câu. Mỗi cụm đề xuất một lần; "strong" thắng "weak".
 * Kết quả KHÔNG chứa đoạn văn bản người dùng dán — chỉ có nội dung của ruleData.js.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const D = LAC.RuleData || (typeof require === 'function' ? require('./ruleData.js') : null);

  const DET = new Set('a an the this that these those my your his her its our their some any all each every no both'.split(' '));
  const PRONOUN = new Set('it them him me us you her'.split(' '));
  const NOMINAL = new Set('a an the my your our their his its this'.split(' ')); // đứng ngay trước → đang dùng như danh từ ("the set up")
  const MAX_GAP = 3;

  /** Câu → mảng từ chữ thường; dấu câu là phần tử null (không cụm nào khớp vượt qua). Từ có gạch nối giữ nguyên một từ. */
  function tokenize(sentence) {
    const out = [];
    for (const m of sentence.matchAll(/[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu)) out.push(/^[\p{L}\p{N}]/u.test(m[0]) ? m[0] : m[0] === ',' ? ',' : null);
    return out;
  }
  const normalize = (text) => String(text == null ? '' : text).normalize('NFC').replace(/[\u2018\u2019\u02BC]/g, "'").toLowerCase();

  const forms = (verb) => (Object.prototype.hasOwnProperty.call(D.VERBS, verb) ? [verb, ...D.VERBS[verb].split(' ')] : [verb]);

  /** Chỉ mục: từ đầu (mọi dạng) → danh sách luật. Dựng một lần. */
  const index = new Map();
  const put = (word, rule) => (index.get(word) || index.set(word, []).get(word)).push(rule);
  D.PHRASAL.forEach(([title, opts], order) => {
    const [verb, ...rest] = title.split(' ');
    const rule = { kind: 'pv', title, verb, rest, order, sep: !!opts.sep, intr: !!opts.intr, notPrev: opts.notPrev || [], notNext: opts.notNext || [] };
    for (const f of forms(verb)) put(f, rule);
  });
  D.COLLOCATIONS.forEach(([title, plural], order) => {
    const words = title.split(' ');
    const rule = { kind: 'col', title, words, plural, order };
    for (const f of forms(words[0])) put(f, rule);
  });

  const at = (t, i, words) => words.every((w, k) => t[i + k] === w);

  /** → 'strong' | 'weak' | null */
  function matchPhrasal(r, t, i) {
    const prev = t[i - 1];
    if (prev && (NOMINAL.has(prev) || r.notPrev.includes(prev))) return null;
    if (at(t, i + 1, r.rest)) {
      const next = t[i + 1 + r.rest.length];
      if (next && (r.notNext.includes(next) || (r.intr && DET.has(next)))) return null;
      // Số đo sau "over" ("take over an hour", "takes over 30 minutes") là "hơn", không phải cụm động từ.
      if (r.title === 'take over' && next && (/^\d/.test(next) || ((next === 'an' || next === 'a') && /^(?:hour|day|week|month|year|minute|dozen|hundred|thousand|million)$/.test(t[i + 3] || '')))) return null;
      return t[i] === r.verb ? 'strong' : 'weak';
    }
    if (!r.sep) return null;
    // Tân ngữ chen giữa: đại từ (đúng 1 từ), hoặc từ hạn định + 1–2 từ. Sau tiểu từ mà có từ hạn định/"of" thì tiểu từ là giới từ thật.
    const first = t[i + 1];
    if (!first) return null;
    for (let gap = 1; gap <= MAX_GAP; gap++) {
      if (!t[i + gap] || t[i + gap] === ',') return null;
      if (!(gap === 1 ? PRONOUN.has(first) : DET.has(first) && first !== 'that')) continue;
      if (!at(t, i + 1 + gap, r.rest)) continue;
      const next = t[i + 1 + gap + r.rest.length];
      if (gap > 1 && r.rest[0] === 'in' && next && next !== ',') return null; // "fill a position in sales": "in" là giới từ
      return next && (next === 'of' || DET.has(next) || PRONOUN.has(next)) ? null : 'weak';
    }
    return null;
  }

  function matchCollocation(r, t, i) {
    let j = i;
    let exact = true;
    for (let k = 0; k < r.words.length; k++) {
      const w = r.words[k];
      if (k > 0 && (w === 'a' || w === 'an' || w === 'the')) {
        if (t[j] !== w) exact = false;
        if (t[j] && DET.has(t[j])) j++;
        continue;
      }
      if (k === 0) {
        if (t[j] !== w) exact = false; // chỉ mục đã bảo đảm đây là một dạng chia hợp lệ
      } else if (t[j] !== w) {
        if (k === r.words.length - 1 && r.plural && t[j] === r.plural) exact = false;
        else return null;
      }
      j++;
    }
    // "the launch campaign…": từ đầu đang là danh từ/tính từ.
    if (NOMINAL.has(t[i - 1])) return null;
    return exact ? 'strong' : 'weak';
  }

  const RATIONALE = {
    'pv.exact': 'Khớp nguyên cụm động từ trong danh sách có sẵn.',
    'pv.inflected': 'Khớp dạng chia hoặc có tân ngữ chen giữa. Bạn xem lại giúp LAC.',
    'col.exact': 'Khớp nguyên cụm hay đi cùng nhau trong danh sách có sẵn.',
    'col.variant': 'Khớp gần đúng: khác mạo từ, số nhiều hoặc dạng chia. Bạn xem lại giúp LAC.',
  };

  function extract(text) {
    const found = new Map(); // ruleKey → gợi ý
    const add = (key, order, s) => {
      const cur = found.get(key);
      if (!cur) found.set(key, { ...s, _pos: order });
      else if (cur.signal === 'weak' && s.signal === 'strong') found.set(key, { ...s, _pos: cur._pos });
    };
    let pos = 0;
    for (const sentence of normalize(text).split(/[.!?;\n\r]+/)) {
      const t = tokenize(sentence);
      if (!t.length) continue;
      for (let i = 0; i < t.length; i++) {
        const rules = t[i] && index.get(t[i]);
        if (!rules) continue;
        for (const r of rules) {
          const signal = r.kind === 'pv' ? matchPhrasal(r, t, i) : matchCollocation(r, t, i);
          if (!signal) continue;
          const ruleId = r.kind === 'pv' ? (signal === 'strong' ? 'pv.exact' : 'pv.inflected') : signal === 'strong' ? 'col.exact' : 'col.variant';
          add(r.kind + '|' + r.title, pos + i, {
            type: r.kind === 'pv' ? 'phrasalVerb' : 'collocation',
            title: r.title,
            fields: r.kind === 'pv' ? { term: r.title, meaningVi: '' } : { phrase: r.title, meaningVi: '' },
            signal,
            ruleId,
            rationale: RATIONALE[ruleId],
          });
        }
      }
      const line = t.map((x) => (x === null ? '|' : x)).join(' ').replace(/ ,/g, ',');
      for (const e of D.ERRORS) {
        const signal = e.re.test(line) ? e.signal : e.weakRe && e.weakRe.test(line) ? 'weak' : null;
        if (!signal) continue;
        add('err|' + e.id, pos, {
          type: 'errorPattern',
          title: e.title,
          fields: { category: e.title, description: e.why, remedy: e.remedy, wrong: e.wrong, right: e.right },
          signal,
          ruleId: 'err.' + e.id,
          rationale: `Nên viết “${e.right}”. ${e.why}`,
        });
      }
      pos += t.length;
    }
    // Lỗi trước, rồi gợi ý chắc hơn, rồi thứ tự xuất hiện → khi có hơn 20 mục, phần quan trọng không bị cắt.
    const rank = (s) => (s.type === 'errorPattern' ? 0 : 2) + (s.signal === 'strong' ? 0 : 1);
    return [...found.values()].sort((a, b) => rank(a) - rank(b) || a._pos - b._pos || (a.title < b.title ? -1 : 1)).map(({ _pos, ...s }) => s);
  }

  LAC.RuleExtractor = Object.freeze({ extract, GENERATOR_VERSION: D.GENERATOR_VERSION });
  if (typeof module !== 'undefined' && module.exports) module.exports = LAC.RuleExtractor;
})(typeof globalThis !== 'undefined' ? globalThis : self);
