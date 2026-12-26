/*
 * LAC AI Copilot — Side Panel · Gợi ý theo luật (Phase 6C WP8c, E0), mục con trong tab "Kho kiến thức".
 *   • Chỉ chạy khi người dùng tự dán văn bản và bấm "Tìm gợi ý". Không AI, không mạng, không đọc trang STUDY4.
 *   • Văn bản chỉ nằm trong bộ nhớ của panel (R.text). Bản nháp do service worker giữ trên máy; chỉ mục được chấp nhận mới vào kho.
 *   • Mọi nội dung chưa lưu nằm trong R; DOM là hình chiếu của R → làm mới nền không làm mất chữ đang gõ (bài học CX-FS-02).
 *   • Bật "Ẩn mọi tính năng AI và gợi ý": node() trả null và service worker từ chối chạy.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants;
  const { el, send, toast } = LAC.UI;
  const M = C.Msg;
  const MAX = C.SUGGEST_TEXT_MAX;
  const LIM = C.KnowledgeLimits;

  const REMINDER = 'Dán câu bạn tự viết. Đừng dán câu hỏi, đáp án hay transcript của STUDY4.';
  const TYPE_LABEL = Object.fromEntries(C.KnowledgeTypes.map((t) => [t.id, t.label]));
  const SIGNAL = { strong: 'Gợi ý chắc hơn', weak: 'Cần bạn xem kỹ' };
  const FIELDS = {
    phrasalVerb: [['meaningVi', 'Nghĩa tiếng Việt (bạn tự ghi)'], ['example', 'Ví dụ do bạn tự viết']],
    collocation: [['meaningVi', 'Nghĩa tiếng Việt (bạn tự ghi)'], ['example', 'Ví dụ do bạn tự viết']],
    errorPattern: [['wrong', 'Câu sai'], ['right', 'Câu đúng'], ['description', 'Vì sao sai'], ['remedy', 'Cách khắc phục']],
  };
  const ERR = {
    text_empty: 'Hãy dán hoặc gõ vài câu của bạn trước.',
    text_too_long: `Văn bản dài quá ${MAX.toLocaleString('vi-VN')} ký tự. Hãy chia nhỏ.`,
    draft_not_found: 'Gợi ý này không còn nữa.',
    title_empty: 'Tên mục không được để trống.',
    title_too_long: 'Tên mục quá dài (tối đa 200 ký tự).',
    sense_key_too_long: 'Phần "từ loại / nghĩa" quá dài (tối đa 40 ký tự).',
    field_too_long: 'Nội dung một ô quá dài (tối đa 1.000 ký tự).',
    duplicate_knowledge: 'Mục này đã có trong kho.',
    sense_ambiguous: 'Kho đã có từ này với nghĩa khác. Bấm Sửa và ghi "Từ loại / nghĩa" để phân biệt.',
    knowledge_limit: 'Kho đã đạt giới hạn 20.000 mục.',
    suggestions_hidden: 'Gợi ý đang được ẩn trong Cài đặt.',
  };
  const errText = (code) => ERR[code] || 'Không thực hiện được. Hãy thử lại.';

  function create(ctx) {
    const R = { open: false, text: '', busy: false, drafts: [], counts: {}, off: new Set(), edit: {}, ask: false, note: '', statsOpen: false };

    const hidden = () => ctx.hidden();
    const isOpen = () => R.open && !hidden();
    const editable = (d) => !d.existing;
    const selected = () => R.drafts.filter((d) => editable(d) && !R.off.has(d.draftId));

    function take(r) {
      R.drafts = r.drafts || [];
      if (r.counts) R.counts = r.counts;
      const ids = new Set(R.drafts.map((d) => d.draftId));
      for (const id of Object.keys(R.edit)) if (!ids.has(id)) delete R.edit[id];
      for (const id of [...R.off]) if (!ids.has(id)) R.off.delete(id);
    }
    /** Gọi ở mỗi lần làm mới nền: chỉ đọc. */
    async function load() {
      if (!isOpen() || R.busy) return;
      const r = await send({ type: M.SUGGEST_LIST });
      if (r.ok && !R.busy) take(r);
    }
    async function open() {
      if (hidden()) return;
      R.open = true;
      await load();
      ctx.rerender({ focus: 'sg-text' });
    }
    function close() {
      R.open = false;
      R.ask = false;
      ctx.rerender({ focus: 'k-suggest' });
    }
    /** Một thao tác tại một thời điểm: bấm nhanh hai lần chỉ chạy một lần. */
    async function once(fn) {
      if (R.busy) return;
      R.busy = true;
      try {
        await fn();
      } finally {
        R.busy = false;
      }
    }

    const run = (replace) =>
      once(async () => {
        const r = await send({ type: M.SUGGEST_RUN, data: { text: R.text, replace: !!replace } });
        if (!r.ok) {
          R.ask = r.error === 'drafts_pending';
          R.note = R.ask ? '' : errText(r.error);
          return ctx.rerender({ focus: R.ask ? 'sg-replace' : 'sg-text' });
        }
        R.ask = false;
        R.edit = {};
        R.off = new Set();
        take(r);
        const bits = [R.drafts.length ? `LAC tìm thấy ${R.drafts.length} gợi ý.` : 'LAC chưa tìm thấy gợi ý nào. Danh sách có sẵn còn ngắn, nên bạn vẫn có thể dùng "＋ Lưu nhanh".'];
        if (r.more) bits.push(`Còn ${r.more} gợi ý nữa; hãy duyệt xong rồi tìm lại.`);
        if (r.skipped) bits.push(`Bỏ qua ${r.skipped} mục bạn đã từ chối.`);
        R.note = bits.join(' ');
        ctx.rerender({ focus: 'sg-note' });
      });

    async function commitEdit(d) {
      const e = R.edit[d.draftId];
      if (!e) return true;
      const r = await send({ type: M.SUGGEST_EDIT, data: { draftId: d.draftId, title: e.title, senseKey: e.senseKey, fields: e.fields } });
      if (!r.ok) {
        R.note = `“${d.title}”: ${errText(r.error)}`;
        return false;
      }
      delete R.edit[d.draftId];
      R.drafts = R.drafts.map((x) => (x.draftId === d.draftId ? r.draft : x));
      return true;
    }
    const nextFocus = (i) => {
      const n = R.drafts[Math.min(i, R.drafts.length - 1)];
      return n ? `sg-title-${n.draftId}` : 'sg-note';
    };

    const accept = (list) =>
      once(async () => {
        const at = Math.max(0, R.drafts.findIndex((d) => list[0] && d.draftId === list[0].draftId));
        const ready = [];
        const bad = [];
        for (const d of list) {
          if (await commitEdit(d)) ready.push(d.draftId);
          else bad.push(R.note);
        }
        let saved = 0;
        if (ready.length) {
          const r = await send({ type: M.SUGGEST_ACCEPT, data: { draftIds: ready } });
          if (r.ok) {
            take(r);
            saved = r.saved;
            for (const x of r.results) if (!x.ok) bad.push(`“${x.title}”: ${errText(x.error)}`);
          } else bad.push(errText(r.error));
        }
        R.note = [saved ? `Đã lưu ${saved} mục vào kho.` : '', ...bad].filter(Boolean).join(' ');
        if (saved) {
          toast(`Đã lưu ${saved} mục vào kho`);
          await ctx.saved();
        }
        ctx.rerender({ focus: bad.length ? 'sg-note' : nextFocus(at) });
      });

    const reject = (d) =>
      once(async () => {
        const at = R.drafts.findIndex((x) => x.draftId === d.draftId);
        const r = await send({ type: M.SUGGEST_REJECT, data: { draftId: d.draftId } });
        if (r.ok) take(r);
        R.note = r.ok ? `Đã từ chối “${d.title}”. LAC sẽ không gợi ý lại cụm này.` : errText(r.error);
        ctx.rerender({ focus: nextFocus(at) });
      });

    function toggleEdit(d) {
      if (!R.edit[d.draftId]) {
        R.edit[d.draftId] = { title: d.title, senseKey: d.senseKey, fields: Object.fromEntries(FIELDS[d.type].map(([k]) => [k, d.fields[k] || ''])) };
        return ctx.rerender({ focus: `sg-et-${d.draftId}` });
      }
      return once(async () => {
        const ok = await commitEdit(d);
        if (ok) R.note = `Đã sửa bản nháp “${(R.drafts.find((x) => x.draftId === d.draftId) || d).title}”.`;
        ctx.rerender({ focus: ok ? `sg-edit-${d.draftId}` : 'sg-note' });
      });
    }

    // ------------------------------------------------------------------ giao diện
    function editForm(d) {
      const e = R.edit[d.draftId];
      const id = d.draftId;
      const input = (label, eid, value, max, set, long) =>
        el('label', { class: 'field' }, label, el(long ? 'textarea' : 'input', { type: long ? null : 'text', id: eid, value, maxlength: String(max), rows: long ? '2' : null, oninput: (ev) => set(ev.target.value) }));
      return el(
        'div',
        { class: 'sg-edit' },
        input(d.type === 'errorPattern' ? 'Tên lỗi' : 'Cụm từ', `sg-et-${id}`, e.title, LIM.titleMax, (v) => (e.title = v)),
        d.type === 'errorPattern' ? null : input('Từ loại / nghĩa này (tuỳ chọn)', `sg-es-${id}`, e.senseKey, LIM.senseKeyMax, (v) => (e.senseKey = v)),
        FIELDS[d.type].map(([k, label]) => input(label, `sg-ef-${k}-${id}`, e.fields[k], LIM.fieldValueMax, (v) => (e.fields[k] = v), k === 'example' || k === 'description' || k === 'remedy'))
      );
    }

    function draftRow(d) {
      const id = d.draftId;
      const editing = !!R.edit[id];
      return el(
        'li',
        { class: 'qitem sg-item', 'data-draft': id, 'data-rule': d.ruleId },
        el(
          'div',
          { class: 'row' },
          editable(d)
            ? el('input', { type: 'checkbox', id: `sg-sel-${id}`, checked: !R.off.has(id), 'aria-label': `Chọn “${d.title}”`, onchange: (e) => ((e.target.checked ? R.off.delete(id) : R.off.add(id)), ctx.rerender({ focus: `sg-sel-${id}` })) })
            : null,
          el('span', { class: 'tag', text: TYPE_LABEL[d.type] }),
          el('b', { id: `sg-title-${id}`, tabindex: '-1', text: d.title }),
          d.senseKey ? el('span', { class: 'muted small', text: `(${d.senseKey})` }) : null,
          el('span', { class: 'tag sg-' + d.signal, text: SIGNAL[d.signal] }),
          d.edited ? el('span', { class: 'muted small', text: 'đã sửa' }) : null,
          d.existing ? el('span', { class: 'tag saved', text: 'Đã có trong kho' }) : null
        ),
        el('p', { class: 'small', text: d.rationale }),
        d.otherSenses.length ? el('p', { class: 'small', text: `Kho đã có: ${d.otherSenses.map((x) => `${x.title} (${x.senseKey})`).join('; ')}. Nếu là nghĩa khác, bấm Sửa và ghi "Từ loại / nghĩa".` }) : null,
        !editing && d.type !== 'errorPattern' && !d.existing && !d.fields.meaningVi ? el('p', { class: 'muted small', text: 'Chưa có nghĩa. LAC không tự đặt nghĩa; mục sẽ nằm ở "Chờ bổ sung" cho tới khi bạn ghi.' }) : null,
        editing ? editForm(d) : null,
        el(
          'div',
          { class: 'row' },
          d.existing
            ? el('button', { class: 'btn small', type: 'button', id: `sg-open-${id}`, text: 'Mở mục đã có', onclick: () => ctx.openItem(d.existing.knowledgeId) })
            : el('button', { class: 'btn small primary', type: 'button', id: `sg-accept-${id}`, 'aria-label': `Chấp nhận “${d.title}”`, text: 'Chấp nhận', onclick: () => accept([d]) }),
          el('button', { class: 'btn small', type: 'button', id: `sg-edit-${id}`, 'aria-expanded': String(editing), 'aria-label': `${editing ? 'Xong sửa' : 'Sửa'} “${d.title}”`, text: editing ? 'Xong sửa' : 'Sửa', onclick: () => toggleEdit(d) }),
          el('button', { class: 'btn small', type: 'button', id: `sg-reject-${id}`, 'aria-label': `Từ chối “${d.title}”`, text: 'Từ chối', onclick: () => reject(d) })
        )
      );
    }

    function stats() {
      const rows = Object.entries(R.counts).sort(([a], [b]) => (a < b ? -1 : 1));
      if (!rows.length) return null;
      return el(
        'details',
        { class: 'small', id: 'sg-stats', open: R.statsOpen, ontoggle: (e) => (R.statsOpen = e.target.open) },
        el('summary', { text: 'Bạn đã duyệt thế nào (chỉ lưu trên máy này)' }),
        el('div', { class: 'sg-scroll', tabindex: '0', role: 'region', 'aria-label': 'Số lần duyệt theo luật' },
          el('table', { class: 'sg-table' },
            el('thead', {}, el('tr', {}, ['Luật', 'Chấp nhận', 'Sửa rồi nhận', 'Từ chối'].map((t) => el('th', { scope: 'col', text: t })))),
            el('tbody', {}, rows.map(([rule, c]) => el('tr', {}, el('th', { scope: 'row', text: rule }), [c.accepted, c.edited, c.rejected].map((n) => el('td', { text: String(n || 0) }))))))
        )
      );
    }

    function node() {
      if (!isOpen()) return null;
      const sel = selected();
      const count = el('span', { class: 'muted small', id: 'sg-count', text: `${R.text.length.toLocaleString('vi-VN')}/${MAX.toLocaleString('vi-VN')} ký tự` });
      const text = el('textarea', {
        id: 'sg-text', rows: '4', maxlength: String(MAX), value: R.text, 'aria-describedby': 'sg-remind sg-count', placeholder: 'vd. We had to put off the trip…',
        oninput: (e) => {
          R.text = e.target.value;
          const c = document.getElementById('sg-count');
          if (c) c.textContent = `${R.text.length.toLocaleString('vi-VN')}/${MAX.toLocaleString('vi-VN')} ký tự`;
        },
        onkeydown: (e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing && (e.preventDefault(), run(false)),
      });
      return el(
        'section',
        { class: 'card', id: 'sg-card', 'data-ai-feature': '', 'aria-labelledby': 'sg-h' },
        el('div', { class: 'card-head' }, el('h2', { id: 'sg-h', text: '🔧 Gợi ý từ câu của bạn' }), el('button', { class: 'btn small', type: 'button', id: 'sg-close', text: 'Đóng', onclick: close })),
        el('p', { class: 'small', id: 'sg-remind', text: REMINDER }),
        el('label', { class: 'field' }, 'Câu hoặc ghi chú của bạn (tiếng Anh)', text),
        el('div', { class: 'row' }, el('button', { class: 'btn primary', type: 'button', id: 'sg-run', text: 'Tìm gợi ý', onclick: () => run(false) }), count),
        el('p', { class: 'muted small', text: 'LAC dò theo danh sách có sẵn trên máy: không dùng AI, không gửi đi đâu, không lưu đoạn bạn dán.' }),
        R.ask
          ? el('div', { class: 'card soft', id: 'sg-ask', role: 'group', 'aria-label': 'Thay các gợi ý cũ' },
              el('p', { text: 'Vẫn còn gợi ý bạn chưa duyệt. Tìm mới sẽ thay chúng.' }),
              el('div', { class: 'row' },
                el('button', { class: 'btn small primary', type: 'button', id: 'sg-replace', text: 'Thay bằng kết quả mới', onclick: () => run(true) }),
                el('button', { class: 'btn small', type: 'button', id: 'sg-keep', text: 'Giữ lại để duyệt', onclick: () => ((R.ask = false), ctx.rerender({ focus: nextFocus(0) })) })))
          : null,
        el('p', { class: 'small', id: 'sg-note', role: 'status', tabindex: '-1', text: R.note }),
        R.drafts.length
          ? el('div', {},
              el('div', { class: 'row' }, el('button', { class: 'btn small primary', type: 'button', id: 'sg-accept-all', disabled: !sel.length, text: `Chấp nhận đã chọn (${sel.length})`, onclick: () => accept(selected()) })),
              el('ul', { class: 'qlist sg-list', id: 'sg-list', 'aria-label': 'Gợi ý chờ duyệt' }, R.drafts.map(draftRow)),
              el('p', { class: 'muted small', text: 'Gợi ý chưa duyệt và mục bị từ chối chỉ nằm trên máy này. Chúng không được đồng bộ, không vào file xuất.' }))
          : null,
        stats()
      );
    }

    return { load, open, close, isOpen, node, _state: R };
  }

  LAC.SuggestView = { create, REMINDER };
})(typeof globalThis !== 'undefined' ? globalThis : self);
