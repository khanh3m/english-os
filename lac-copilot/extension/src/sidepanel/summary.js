/*
 * LAC AI Copilot — Side Panel · Tổng kết phiên học (Phase 6C WP6 — Session Learning Summary), nằm trong tab "Hiện tại".
 * Theo UX §2.4 + WP-UX V2 §3.7:
 *   • Phiên kết thúc → CHỈ một chấm nhỏ trên tab "Hiện tại" + một dòng "Phiên vừa rồi đã sẵn sàng để xem." — không tự mở side panel,
 *     không popup trên STUDY4, không âm thanh, không phát lời thoại, không animation lặp.
 *   • Xem hoặc Bỏ qua một lần là hết (SUMMARY_ACK); chấm không quay lại cho phiên đó.
 *   • Chỉ thống kê mô tả từ dữ liệu có thật; không điểm năng lực, không phần trăm, không suy luận điểm yếu (cụm cấm — SessionSummary).
 *   • "Ôn ngay" chỉ khi người dùng bấm: mở tab "Ôn tập" lọc theo phiên (ReviewService WP5), ôn sớm được ghi rõ.
 *   • Nghỉ được bất cứ lúc nào: "Nghỉ thôi" đóng tổng kết và hiện câu nhắc nghỉ nguyên văn V3.6.
 * Side panel không ghi IndexedDB; trạng thái "đã xem" do service worker giữ (chrome.storage.local, không nội dung học tập).
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants;
  const { el, send } = LAC.UI;
  const M = C.Msg;

  const BREAK_LINE = 'Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!';
  const NOTICE_LINE = 'Phiên vừa rồi đã sẵn sàng để xem.';
  const ASK_LINE = 'Có điều gì bạn muốn nhớ từ bài này không?';
  const FOOT_LINE = 'LAC chỉ tóm tắt những gì bạn làm, không chấm điểm.';
  const KIND = { EXAM: 'Luyện đề', REVIEW: 'Xem lại bài', VISIT: 'Mở đề' };
  const PHASE = { completed: 'đã nộp bài', ended: 'đã dừng', active: 'đang học' };
  const TYPE_LABEL = Object.fromEntries(C.KnowledgeTypes.map((t) => [t.id, t.label]));
  const SOURCE = { manual: 'bạn tự nhập', collected: 'LAC đọc từ trang kết quả' };

  function minutes(ms) {
    if (ms == null) return null;
    if (ms < 60000) return 'dưới 1 phút';
    return `khoảng ${Math.round(ms / 60000)} phút`;
  }
  const when = (t) => (t ? new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '—');
  const hhmm = (t) => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
  // WP6-F03 (PO 2026-12-21): luôn ghi rõ CẢ giờ bắt đầu và giờ kết thúc của phiên (trước đây thẻ hiện giờ bắt đầu, lịch sử hiện giờ
  // kết thúc → dễ hiểu nhầm). Kết thúc cùng ngày chỉ ghi giờ; khác ngày ghi cả ngày. Phiên đang diễn ra: "đang học" (không bịa giờ kết thúc).
  const endText = (x) => (!x.ended ? 'đang học' : x.endedAt ? (x.startedAt && sameDay(x.startedAt, x.endedAt) ? hhmm(x.endedAt) : when(x.endedAt)) : '—');
  const span = (x) => `bắt đầu ${when(x.startedAt)} · kết thúc ${endText(x)}`;

  function create(ctx) {
    const R = {
      list: null, // { items, pending, notify }
      openId: null,
      detail: null,
      loading: false,
      error: null,
      historyOpen: false,
      say: '',
      gone: false, // phiên đang mở không còn dữ liệu (đã xoá)
    };

    async function load() {
      const r = await send({ type: M.SUMMARY_LIST });
      if (r && r.ok) R.list = { items: r.items || [], pending: r.pending || null, notify: !!r.notify };
      if (R.openId) await fetchDetail(R.openId, { quiet: true });
    }

    async function fetchDetail(id, { quiet = false } = {}) {
      if (!quiet) {
        R.loading = true;
        R.error = null;
        ctx.rerender();
      }
      const r = await send({ type: M.SUMMARY_GET, sessionId: id });
      R.loading = false;
      if (r && r.ok) {
        R.detail = r.summary;
        R.gone = false;
      } else if (r && r.error === 'summary_not_found') {
        R.detail = null;
        R.gone = true;
      } else if (!quiet) R.error = (r && r.error) || 'error';
    }

    async function open(id, { focus = true } = {}) {
      R.openId = id;
      R.say = '';
      R.gone = false;
      await fetchDetail(id);
      await send({ type: M.SUMMARY_ACK, sessionId: id }); // đã xem → chấm tắt, không báo lại
      if (R.list && R.list.pending && R.list.pending.sessionId === id) R.list = { ...R.list, pending: null, notify: false };
      // Vui nhẹ MỘT lần khi có mục đã lưu; không lặp, không âm thanh. Không lưu gì → không phản ứng (không trách).
      if (R.detail && R.detail.saved.total > 0) ctx.anim.react(C.MascotState.CELEBRATE, { holdMs: 1400 });
      ctx.rerender({ focus: focus ? 'sum-card-title' : null });
    }

    async function dismiss(id) {
      await send({ type: M.SUMMARY_ACK, sessionId: id });
      if (R.list) R.list = { ...R.list, pending: null, notify: false };
      ctx.rerender({ focus: 'sum-history-toggle' });
    }

    function close() {
      R.openId = null;
      R.detail = null;
      R.error = null;
      R.gone = false;
      ctx.rerender({ focus: 'sum-history-toggle' });
    }

    function rest() {
      R.openId = null;
      R.detail = null;
      R.say = BREAK_LINE;
      ctx.anim.setBase(C.MascotState.RELAX);
      ctx.rerender({ focus: 'sum-say' });
    }

    /** Chấm trên tab "Hiện tại": chỉ khi được phép (công tắc bật + đã đồng ý theo dõi) và chưa mở tổng kết đó. */
    function dot() {
      return !!(R.list && R.list.notify && R.list.pending && R.openId !== R.list.pending.sessionId);
    }

    // ------------------------------------------------------------------ giao diện
    function noticeBox() {
      if (!dot()) return null;
      const p = R.list.pending;
      return el(
        'div',
        { class: 'card soft sum-notice', id: 'sum-notice', role: 'status' },
        el('p', { text: NOTICE_LINE }),
        el('p', { class: 'muted small', text: `${p.title} · ${KIND[p.kind] || ''}${p.durationMs != null ? ' · ' + minutes(p.durationMs) : ''}` }),
        el(
          'div',
          { class: 'row' },
          el('button', { class: 'btn primary small', type: 'button', id: 'sum-open', text: 'Xem', onclick: () => open(p.sessionId) }),
          el('button', { class: 'btn small', type: 'button', id: 'sum-dismiss', text: 'Bỏ qua', onclick: () => dismiss(p.sessionId) })
        )
      );
    }

    function resultLine(x) {
      const r = x.result;
      if (!r) return null;
      const bits = [];
      if (r.correct != null) bits.push(`${r.correct} đúng`);
      if (r.wrong != null) bits.push(`${r.wrong} sai`);
      if (r.skipped != null) bits.push(`${r.skipped} bỏ qua`);
      return el('p', { class: 'small', id: 'sum-result' }, el('b', { text: 'Kết quả: ' }), bits.join(' · ') + (r.total != null ? ` / ${r.total} câu` : ''), el('span', { class: 'muted', text: ` (${SOURCE[r.source] || ''})` }));
    }

    function savedBlock(x) {
      const s = x.saved;
      if (!s.total) {
        if (x.testData) return el('p', { class: 'muted small', text: 'Phiên này không có mục kiến thức nào.' });
        return el(
          'div',
          { id: 'sum-empty' },
          el('p', { text: ASK_LINE }),
          el('button', { class: 'btn primary small', type: 'button', id: 'sum-capture', text: '＋ Lưu nhanh', onclick: () => ctx.openQuickCapture() }),
          el('p', { class: 'muted small', text: 'Không lưu gì cũng không sao — bạn có thể nghỉ ngay.' })
        );
      }
      return el(
        'div',
        { id: 'sum-saved' },
        el('p', {}, el('b', { text: `Bạn đã lưu ${s.total} mục trong phiên này` }), s.errors ? ` — có ${s.errors} lỗi sai bạn tự ghi lại.` : '.'),
        el('div', { class: 'chips', role: 'list', 'aria-label': 'Số mục theo nhóm' }, s.byGroup.map((g) => el('span', { class: 'chip', role: 'listitem', text: `${g.label} ${g.count}` }))),
        el(
          'ul',
          { class: 'sum-items' },
          s.items.map((i) =>
            el(
              'li',
              {},
              el('span', { class: 'sum-type', text: TYPE_LABEL[i.type] || i.type }),
              ' ',
              el('b', { text: i.title || '(chưa có tiêu đề)' }),
              i.sense ? el('span', { class: 'muted', text: ` — ${i.sense}` }) : null,
              i.incomplete ? el('span', { class: 'chip lav sum-pill', text: 'Chờ bổ sung' }) : null
            )
          )
        ),
        s.more ? el('p', { class: 'muted small', text: `… và ${s.more} mục khác trong Kho kiến thức.` }) : null
      );
    }

    function reviewBlock(x) {
      const r = x.reviewable;
      if (x.testData || (!r.total && !r.incomplete)) return null;
      const now = r.fresh + r.due;
      const parts = [];
      if (r.fresh) parts.push(`${r.fresh} mục mới`);
      if (r.due) parts.push(`${r.due} mục đến hạn`);
      if (r.early) parts.push(`${r.early} mục chưa đến hạn (ôn sớm)`);
      // Số thẻ thật của phiên ôn do ReviewEngine quyết định (tối đa 10, mục mới tối đa 5) → nhãn không hứa số cụ thể.
      const label = now ? 'Ôn ngay các mục này' : r.early ? 'Ôn sớm các mục này' : null;
      return el(
        'div',
        { class: 'sum-review', id: 'sum-review' },
        r.total ? el('p', { class: 'small', text: `Có thể ôn: ${parts.join(' · ')}.` }) : null,
        r.incomplete ? el('p', { class: 'muted small', text: `${r.incomplete} mục chờ bổ sung chưa vào ôn.` }) : null,
        label
          ? el('button', { class: 'btn ' + (now ? 'primary' : 'soft') + ' small', type: 'button', id: 'sum-review-now', text: label, onclick: () => ctx.openReview({ sessionId: x.sessionId, label: x.title, early: !now }) })
          : null,
        !now && r.early ? el('p', { class: 'muted small', text: 'Các mục này chưa đến hạn — ôn sớm là tuỳ bạn. Ôn sớm hơn hạn quá 24 giờ được ghi lại nhưng không làm giãn lịch ôn.' }) : null
      );
    }

    function card() {
      if (!R.openId) return null;
      const head = (title) =>
        el(
          'div',
          { class: 'card-head' },
          el('h2', { id: 'sum-card-title', tabindex: '-1', text: title }),
          el('button', { class: 'btn small', type: 'button', id: 'sum-close', 'aria-label': 'Đóng tổng kết', text: '✕', onclick: close })
        );
      if (R.loading) return el('section', { class: 'card', id: 'sum-card', 'aria-busy': 'true' }, head('Tổng kết phiên'), el('p', { class: 'muted', text: 'Đang tải tổng kết…' }));
      if (R.error) {
        return el('section', { class: 'card', id: 'sum-card', role: 'alert' }, head('Tổng kết phiên'), el('p', { class: 'muted small', text: 'Không mở được tổng kết. Dữ liệu trên máy vẫn an toàn.' }), el('button', { class: 'btn small', type: 'button', id: 'sum-retry', text: 'Thử lại', onclick: () => open(R.openId) }));
      }
      if (R.gone || !R.detail) {
        return el('section', { class: 'card', id: 'sum-card' }, head('Tổng kết phiên'), el('p', { class: 'muted small', id: 'sum-gone', text: 'Dữ liệu của phiên này không còn trên máy (có thể đã được xoá).' }));
      }
      const x = R.detail;
      const latest = R.list && R.list.items[0] && R.list.items[0].sessionId === x.sessionId;
      const off = typeof navigator !== 'undefined' && navigator.onLine === false;
      return el(
        'section',
        { class: 'card sum-card', id: 'sum-card', 'aria-labelledby': 'sum-card-title', 'data-session': x.shortId },
        head(latest && x.ended ? 'Phiên vừa rồi' : 'Tổng kết phiên'),
        el('p', { class: 'muted small', id: 'sum-meta', text: [x.title, KIND[x.kind], x.parts.length ? x.parts.join(', ') : null, x.durationMs != null ? minutes(x.durationMs) : 'thời lượng: —', PHASE[x.phase]].filter(Boolean).join(' · ') }),
        el('p', { class: 'muted small', id: 'sum-span', text: `${span(x).replace(/^b/, 'B')} · mã phiên ${x.shortId}` }),
        x.testData ? el('p', { class: 'chip warn', id: 'sum-testdata', text: 'Dữ liệu thử nghiệm — không tính vào thống kê' }) : null,
        !x.ended ? el('p', { class: 'small rv-note', id: 'sum-active', text: 'Phiên này vẫn đang mở — tổng kết sẽ đủ hơn khi bạn kết thúc.' }) : null,
        off ? el('p', { class: 'small rv-note', id: 'sum-offline', role: 'status', text: 'Đang ngoại tuyến — tổng kết được tính trên máy này, không cần mạng.' }) : null,
        resultLine(x),
        x.marked ? el('p', { class: 'small', id: 'sum-marked', text: `Bạn đã đánh dấu ${x.marked} câu để xem lại.` }) : null,
        savedBlock(x),
        reviewBlock(x),
        el('div', { class: 'row sum-foot' }, el('button', { class: 'btn small', type: 'button', id: 'sum-rest', text: 'Nghỉ thôi', onclick: rest })),
        el('p', { class: 'muted small', text: FOOT_LINE })
      );
    }

    function history() {
      const items = (R.list && R.list.items) || [];
      if (!items.length) return null;
      const toggle = el('button', {
        class: 'btn small',
        type: 'button',
        id: 'sum-history-toggle',
        'aria-expanded': String(R.historyOpen),
        'aria-controls': 'sum-history',
        text: R.historyOpen ? 'Ẩn tổng kết các phiên trước' : `Tổng kết các phiên trước (${items.length})`,
        onclick: () => {
          R.historyOpen = !R.historyOpen;
          ctx.rerender({ focus: 'sum-history-toggle' });
        },
      });
      return el(
        'section',
        { class: 'card', id: 'sum-history-card', 'aria-label': 'Tổng kết các phiên trước' },
        toggle,
        R.historyOpen
          ? el(
              'ul',
              { class: 'sum-history', id: 'sum-history' },
              items.slice(0, 15).map((i) =>
                el(
                  'li',
                  {},
                  el('button', { class: 'linkish', type: 'button', id: 'sum-h-' + i.shortId, onclick: () => open(i.sessionId) }, i.title),
                  el('span', { class: 'muted small', text: ` · ${KIND[i.kind] || ''} · ${span(i)} · ${i.savedTotal} mục${i.testData ? ' · thử nghiệm' : ''}` })
                )
              )
            )
          : null
      );
    }

    function nodes() {
      return [R.say ? el('p', { class: 'rv-say', id: 'sum-say', tabindex: '-1', 'aria-live': 'polite', text: R.say }) : null, noticeBox(), card(), history()];
    }

    return { load, open, dismiss, close, rest, dot, nodes, _state: R };
  }

  LAC.SummaryView = { create, BREAK_LINE, NOTICE_LINE, ASK_LINE, FOOT_LINE };
})(typeof globalThis !== 'undefined' ? globalThis : self);
