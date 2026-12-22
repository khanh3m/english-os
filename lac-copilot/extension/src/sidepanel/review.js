/*
 * LAC AI Copilot — Side Panel · tab "Ôn tập" (Phase 6C WP5 — Smart Review Engine).
 * Theo prototype WP-UX V2 (§3.9): 6 chế độ — Flashcard, Điền từ, Sửa lỗi, Ghép từ, Ôn hỗn hợp 5 phút (chạy được) và Nghe và đoán từ
 * (CONCEPT — nút vô hiệu, không gọi âm thanh / giọng đọc / AI).
 *
 * Nguyên tắc:
 *   • Side panel không ghi IndexedDB: chỉ gửi REVIEW_RECORD (service worker ghi nhật ký chỉ-thêm, idempotent theo reviewId).
 *   • reviewId được sinh và LƯU vào phiên (chrome.storage.local, chỉ mã định danh + điểm, không nội dung học) TRƯỚC khi gửi → bấm liên
 *     tục, tải lại hoặc đóng side panel giữa chừng không bao giờ tạo hai lượt; lượt chưa có xác nhận được gửi lại đúng reviewId.
 *   • Lượt đầu tiên quyết định điểm (đúng → good, sai → again); "Thử lại" chỉ để luyện, không ghi thêm.
 *   • Không bịa nội dung: thẻ chỉ hiển thị trường người dùng đã lưu. Không nhận xét năng lực, không quy đổi TOEIC.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const C = LAC.Constants;
  const RE = LAC.ReviewEngine;
  const { el, toast, send, patchChildren } = LAC.UI;
  const M = C.Msg;

  const STORE_KEY = 'lac.reviewSession';
  const SESSION_MAX_AGE = 12 * 3600000;
  // Câu nhắc nghỉ — NGUYÊN VĂN "Góc nghỉ nhỏ của bạn" trong V3.6 (test so từng ký tự với baseline).
  const BREAK_LINE = 'Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!';
  // Khi không có gì đến hạn — nguyên văn PHASE6_UX_PROPOSAL §1.
  const REST_LINE = 'Hôm nay nghỉ cũng được, kho kiến thức vẫn ở đây chờ bạn.';
  const MODES = [
    { id: 'flash', name: 'Flashcard', desc: 'Lật thẻ rồi tự chấm 3 mức.', live: true },
    { id: 'cloze', name: 'Điền từ còn thiếu', desc: 'Điền lại từ vào chính câu ví dụ bạn đã viết.', live: true },
    { id: 'fix', name: 'Sửa lỗi sai', desc: 'Chọn hoặc nhớ lại cách viết đúng cho những lỗi bạn đã lưu.', live: true },
    { id: 'listen', name: 'Nghe và đoán từ', desc: 'Nghe phát âm rồi gõ lại từ. Cần giọng đọc — chưa có trong phiên bản này.', live: false },
    { id: 'match', name: 'Ghép từ và nghĩa', desc: 'Ghép tối đa 4 cặp từ với nghĩa bạn đã ghi.', live: true },
    { id: 'mix', name: 'Ôn hỗn hợp 5 phút', desc: 'Trộn flashcard, điền từ và sửa lỗi; tối đa 10 thẻ.', live: true },
  ];
  const MODE_NAME = Object.fromEntries(MODES.map((m) => [m.id, m.name]));
  const TYPE_LABEL = Object.fromEntries(C.KnowledgeTypes.map((t) => [t.id, t.label]));
  const ORIGIN_LABEL = { user: 'Tự nhập', rules: 'Gợi ý theo luật', import: 'Nhập từ tệp' };
  const ERR = {
    unknown_knowledge: 'Mục này vừa bị xoá — LAC bỏ qua thẻ này.',
    not_reviewable: 'Mục này vừa được lưu trữ hoặc đổi loại — LAC bỏ qua thẻ này.',
    knowledge_incomplete: 'Mục này đang chờ bổ sung — LAC bỏ qua thẻ này.',
    review_log_limit: 'Mục này đã đạt giới hạn 10.000 lượt ôn — lịch sử vẫn được giữ nguyên.',
    review_id_conflict: 'Lượt ôn này mâu thuẫn với bản đã lưu — LAC giữ bản đã lưu.',
    invalid_review_id: 'Lượt ôn này không hợp lệ — LAC bỏ qua.',
    invalid_grade: 'Lượt ôn này không hợp lệ — LAC bỏ qua.',
  };
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const KINDS = ['flash', 'cloze', 'fix', 'match'];
  /** Phiên đọc lại từ chrome.storage.local có thể bị sửa tay / hỏng → chỉ nhận đúng hình dạng mong đợi, còn lại bỏ phiên. */
  function validSession(s) {
    if (!s || typeof s !== 'object' || !Array.isArray(s.items) || s.items.length > 50 || !MODES.some((m) => m.id === s.mode && m.live)) return false;
    if (!Number.isFinite(s.createdAt) || !Number.isFinite(s.day)) return false;
    return s.items.every((x) => x && typeof x === 'object' && UUID_RE.test(String(x.knowledgeId)) && KINDS.includes(x.kind) && (x.reviewId == null || UUID_RE.test(String(x.reviewId))) && (x.grade == null || ['again', 'hard', 'good'].includes(x.grade)));
  }
  const SKIP_ERRORS = Object.keys(ERR);
  const fmtDay = (t) => new Date(t).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' });
  const newId = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : LAC.Util.uuid());

  function create(ctx) {
    const R = {
      ov: null,
      loading: false,
      error: null,
      filter: { groups: [], origins: [] },
      sessionLabel: '', // WP6.3: tên phiên khi lọc theo phiên (filter.sessionId)
      showFilter: false,
      sess: null,
      cards: {},
      ui: freshUi(),
      done: null, // tóm tắt phiên vừa xong
      busy: false,
      restored: false,
      say: '',
    };
    let restTimer = null;
    let root = null;

    function freshUi() {
      return { flipped: false, answer: '', checked: null, retryPick: null, reveal: false, note: '' };
    }
    const storage = () => (globalThis.chrome && chrome.storage && chrome.storage.local) || null;
    async function persist() {
      const s = storage();
      if (!s) return;
      if (!R.sess) await s.remove(STORE_KEY);
      else await s.set({ [STORE_KEY]: R.sess });
    }
    async function loadStored() {
      const s = storage();
      if (!s) return null;
      const got = await s.get(STORE_KEY);
      const v = got && got[STORE_KEY] ? got[STORE_KEY] : null;
      if (v && !validSession(v)) {
        await s.remove(STORE_KEY); // hỏng → bỏ; nhật ký ôn đã ghi không bị ảnh hưởng
        return null;
      }
      return v;
    }
    function lacSay(text, mood) {
      R.say = text;
      clearTimeout(restTimer);
      const MS = C.MascotState;
      if (mood === 'happy') ctx.anim.react(MS.CELEBRATE, { holdMs: 1600 });
      else if (mood === 'think') ctx.anim.react(MS.THINKING, { holdMs: 1600 });
      else if (mood === 'rest') ctx.anim.setBase(MS.RELAX);
      const live = root && root.querySelector('#rv-say');
      if (live) live.textContent = text;
    }

    // ------------------------------------------------------------------ dữ liệu
    async function refresh() {
      R.loading = !R.ov;
      R.error = null;
      draw();
      const r = await send({ type: M.REVIEW_OVERVIEW, filter: R.filter });
      R.loading = false;
      if (!r.ok) R.error = r.error || 'error';
      else R.ov = r.overview;
      if (!R.restored && R.ov) {
        R.restored = true;
        await restore();
      }
      const st = R.sess ? null : await loadStored();
      R.storedPaused = st && st.paused && Array.isArray(st.items) && st.items.some((x) => !x.done && !x.skipped) && R.ov && st.day === R.ov.today ? st : null;
      draw();
    }
    /** Phiên dở từ lần trước (tải lại / đóng side panel): còn trong ngày và < 12 giờ → tiếp tục; lượt chờ xác nhận được gửi lại. */
    async function restore() {
      const s = await loadStored();
      if (!s) return;
      const stale = !R.ov || s.day !== R.ov.today || Date.now() - (s.createdAt || 0) > SESSION_MAX_AGE;
      for (const it of s.items) if (it.pending && !it.done && it.reviewId && it.grade) await deliver(it, { quiet: true });
      if (stale) {
        R.sess = null;
        await persist();
        return;
      }
      if (s.paused) {
        // Phiên tạm dừng: chỉ cập nhật lượt vừa gửi lại; người dùng tự chọn "Tiếp tục" hoặc "Bỏ phiên".
        const st = storage();
        if (st) await st.set({ [STORE_KEY]: s });
        return;
      }
      R.sess = s;
      await loadCards();
      R.sess.i = nextIndex();
      if (R.sess.i >= R.sess.items.length && !matchOpen()) {
        R.sess = null;
        await persist();
      }
    }
    async function loadCards() {
      const items = R.sess.items.filter((x) => !x.done && !x.skipped);
      const r = await send({ type: M.REVIEW_CARDS, items: items.map((x) => ({ knowledgeId: x.knowledgeId, kind: x.kind })) });
      const cards = r.ok ? r.cards : {};
      for (const it of items) {
        if (cards[it.knowledgeId]) R.cards[it.knowledgeId] = cards[it.knowledgeId];
        else it.skipped = true; // đã bị xoá / lưu trữ / thiếu nội dung → bỏ qua, không ghi gì
      }
      await persist();
    }

    // ------------------------------------------------------------------ phiên
    async function start(mode, early) {
      if (R.busy) return;
      R.busy = true;
      const r = await send({ type: M.REVIEW_START, mode, early: !!early, filter: R.filter });
      R.busy = false;
      if (!r.ok) return toast('Không bắt đầu được phiên ôn — thử lại nhé.');
      const s = r.session;
      if (!s.items.length) {
        toast('Chưa có thẻ phù hợp cho chế độ này.');
        return refresh();
      }
      R.cards = r.cards || {};
      R.sess = { ...s, items: s.items.map((x) => ({ ...x })), i: 0, matchState: s.match ? { picked: null, done: [], misses: {} } : null };
      R.ui = freshUi();
      R.done = null;
      await persist();
      lacSay('Mình ôn nhẹ vài thẻ nhé. Dừng lúc nào cũng được!', null);
      draw({ focus: 'rv-card' });
    }
    function nextIndex() {
      const s = R.sess;
      if (!s) return 0;
      let i = Math.max(0, s.i || 0);
      while (i < s.items.length && (s.items[i].done || s.items[i].skipped)) i++;
      return i;
    }
    const matchOpen = () => R.sess && R.sess.mode === 'match' && R.sess.items.some((x) => !x.done && !x.skipped);
    const current = () => (R.sess ? R.sess.items[R.sess.i] : null);

    /** Ghi một lượt: lưu reviewId + điểm vào phiên TRƯỚC, rồi gửi. Lỗi mạng nội bộ → giữ "chờ" để gửi lại cùng reviewId. */
    async function grade(it, g) {
      if (!it || it.done || it.skipped) return false;
      if (it.grade && it.grade !== g) return false; // đã chọn điểm cho lượt này
      if (!it.reviewId) it.reviewId = newId();
      it.grade = g;
      it.pending = true;
      await persist();
      return deliver(it, {});
    }
    async function deliver(it, { quiet }) {
      const r = await send({ type: M.REVIEW_RECORD, knowledgeId: it.knowledgeId, grade: it.grade, reviewId: it.reviewId });
      if (r.ok) {
        it.done = true;
        it.pending = false;
        it.dueAt = r.dueAt;
        it.intervalDays = r.intervalDays;
        if (R.sess) await persist();
        return true;
      }
      if (SKIP_ERRORS.includes(r.error)) {
        it.skipped = true;
        it.pending = false;
        if (!quiet) toast(ERR[r.error]);
        if (R.sess) await persist();
        return false;
      }
      if (!quiet) toast('Chưa lưu được lượt ôn — LAC sẽ thử lại khi bạn bấm tiếp.');
      return false;
    }
    async function advance() {
      const s = R.sess;
      if (!s) return;
      const it = current();
      if (it && it.pending && !it.done) {
        const ok = await deliver(it, {});
        if (!ok && !it.skipped) return draw();
      }
      s.i = (s.i || 0) + 1;
      R.ui = freshUi();
      s.i = nextIndex();
      await persist();
      if (s.i >= s.items.length) return finish();
      draw({ focus: 'rv-card' });
    }
    async function finish() {
      const s = R.sess;
      const recorded = s.items.filter((x) => x.done);
      const soonest = recorded.map((x) => x.dueAt).filter(Number.isFinite).sort((a, b) => a - b)[0];
      R.done = { mode: s.mode, count: recorded.length, skipped: s.items.filter((x) => x.skipped).length, soonest };
      R.sess = null;
      R.cards = {};
      await persist();
      lacSay(recorded.length ? `Xong ${recorded.length} thẻ rồi! 🎉` : 'Phiên này không còn thẻ nào để ôn.', recorded.length ? 'happy' : null);
      restTimer = setTimeout(() => lacSay(BREAK_LINE, 'rest'), 1600);
      await refresh();
      const h = root && root.querySelector('#rv-done-title');
      if (h) h.focus();
    }
    async function pause() {
      R.ui = freshUi();
      const s = R.sess;
      if (s) {
        s.paused = true;
        await persist();
      }
      R.sess = null;
      R.cards = {};
      lacSay('Đã lưu tiến độ. Quay lại lúc nào cũng được nhé.', null);
      await refresh();
    }
    async function resume() {
      const s = await loadStored();
      if (!s) return refresh();
      R.sess = { ...s, paused: false };
      await loadCards();
      R.sess.i = nextIndex();
      R.ui = freshUi();
      await persist();
      if (R.sess.i >= R.sess.items.length && !matchOpen()) return finish();
      draw({ focus: 'rv-card' });
    }
    async function discard() {
      R.sess = null;
      R.cards = {};
      await persist();
      toast('Đã bỏ phiên dở. Các lượt đã chấm vẫn được giữ.');
      refresh();
    }

    // ------------------------------------------------------------------ hành động theo kiểu thẻ
    async function onFlashGrade(g) {
      const it = current();
      if (!it || it.kind !== 'flash' || !R.ui.flipped || R.busy) return;
      R.busy = true;
      const ok = await grade(it, g);
      R.busy = false;
      if (ok) {
        const d = it.intervalDays;
        lacSay(g === 'good' ? `Tuyệt! Gặp lại thẻ này sau ${d} ngày.` : g === 'hard' ? 'Ổn mà, mình gặp lại thẻ này sớm hơn chút.' : 'Không sao đâu, ngày mai mình gặp lại nhé.', g === 'good' ? 'happy' : 'think');
      }
      await advance();
    }
    async function onClozeSubmit() {
      const it = current();
      if (!it || it.kind !== 'cloze' || R.busy) return;
      if (R.ui.checked) return advance();
      const card = R.cards[it.knowledgeId];
      const ok = RE.checkCloze(card.cloze, R.ui.answer);
      if (ok === null) return toast('Gõ từ còn thiếu trước nhé');
      R.busy = true;
      R.ui.checked = { ok };
      await grade(it, ok ? 'good' : 'again');
      R.busy = false;
      lacSay(ok ? 'Chuẩn luôn!' : `Gần rồi! Đáp án là “${card.cloze.answer}”.`, ok ? 'happy' : 'think');
      draw({ focus: 'rv-next' });
    }
    async function onFixPick(key) {
      const it = current();
      if (!it || it.kind !== 'fix' || R.busy) return;
      if (R.ui.checked) {
        if (R.ui.checked.ok || !R.ui.retry) return;
        R.ui.retryPick = key; // thử lại: chỉ luyện, KHÔNG ghi thêm
        R.ui.retry = false;
        lacSay(key === 'right' ? 'Đúng rồi! Lần sau mình nhớ ngay nhé.' : 'Chưa đúng — xem lại cách viết đúng bên dưới nhé.', key === 'right' ? 'happy' : 'think');
        return draw({ focus: 'rv-next' });
      }
      const ok = key === 'right';
      R.busy = true;
      R.ui.checked = { ok, choice: key };
      await grade(it, ok ? 'good' : 'again');
      R.busy = false;
      lacSay(ok ? 'Đúng rồi!' : 'Chưa đúng — không sao, xem giải thích rồi thử lại nhé.', ok ? 'happy' : 'think');
      draw({ focus: ok ? 'rv-next' : 'rv-retry' });
    }
    async function onRecallGrade(ok) {
      const it = current();
      if (!it || it.kind !== 'fix' || !R.ui.reveal || R.busy) return;
      R.busy = true;
      await grade(it, ok ? 'good' : 'again');
      R.busy = false;
      lacSay(ok ? 'Đúng rồi!' : 'Không sao đâu, lần sau mình gặp lại lỗi này nhé.', ok ? 'happy' : 'think');
      await advance();
    }
    async function onMatchPick(side, id) {
      const s = R.sess;
      const ms = s && s.matchState;
      if (!ms || R.busy) return;
      const it = s.items.find((x) => x.knowledgeId === id);
      if (!it || it.done || it.skipped) return;
      if (side === 'term') {
        ms.picked = ms.picked === id ? null : id;
        await persist();
        return draw({ focus: 'rv-t-' + id });
      }
      if (!ms.picked) return toast('Chọn một từ ở cột trái trước nhé');
      const term = s.items.find((x) => x.knowledgeId === ms.picked);
      if (ms.picked === id) {
        R.busy = true;
        await grade(term, ms.misses[id] ? 'again' : 'good');
        R.busy = false;
        ms.picked = null;
        await persist();
        if (!matchOpen()) return finish();
        lacSay('Khớp rồi!', 'happy');
        const nextTerm = s.items.find((x) => !x.done && !x.skipped);
        return draw({ focus: nextTerm ? 'rv-t-' + nextTerm.knowledgeId : null });
      }
      ms.misses[ms.picked] = (ms.misses[ms.picked] || 0) + 1;
      await persist();
      lacSay('Chưa khớp, thử nghĩa khác nhé.', 'think');
      draw({ focus: 'rv-m-' + id });
    }

    // ------------------------------------------------------------------ phím tắt (chỉ khi tab Ôn đang mở)
    function onKey(e) {
      if (ctx.view() !== 'review' || !R.sess || e.altKey || e.ctrlKey || e.metaKey) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const it = current();
      if (!it) return;
      if (it.kind === 'flash') {
        if ((e.key === ' ' || e.key === 'Enter') && tag !== 'BUTTON') {
          e.preventDefault();
          R.ui.flipped = !R.ui.flipped;
          return draw({ focus: 'rv-card' });
        }
        const g = { 1: 'again', 2: 'hard', 3: 'good' }[e.key];
        if (g && R.ui.flipped) {
          e.preventDefault();
          onFlashGrade(g);
        }
      } else if (it.kind === 'fix') {
        const card = R.cards[it.knowledgeId];
        if (!card) return;
        if (card.fix.variant === 'choice' && (e.key === '1' || e.key === '2')) {
          e.preventDefault();
          onFixPick(card.fix.options[Number(e.key) - 1].key);
        } else if (card.fix.variant === 'recall') {
          if (e.key === ' ' && !R.ui.reveal && tag !== 'BUTTON') {
            e.preventDefault();
            R.ui.reveal = true;
            draw({ focus: 'rv-recall-ok' });
          } else if (R.ui.reveal && (e.key === '1' || e.key === '2')) {
            e.preventDefault();
            onRecallGrade(e.key === '2');
          }
        }
      }
    }
    document.addEventListener('keydown', onKey);

    // ------------------------------------------------------------------ vẽ
    function draw({ focus } = {}) {
      if (!root || ctx.view() !== 'review') return;
      const keep = focus || (document.activeElement && root.contains(document.activeElement) ? document.activeElement.id : null);
      // WP6-F04 cùng lớp (Phase 6C Final Stabilization, WP5-E13): load() nền (STATE_CHANGED, chu kỳ 15 giây) gọi draw() giữa phiên ôn.
      // replaceChildren thay TOÀN BỘ cây → thẻ/nút chấm người dùng đang bấm bị tách khỏi trang dù nội dung y hệt (cú bấm rơi vào nút
      // đã gỡ). patchChildren giữ nút giống hệt, chỉ thay phần đổi. Mọi handler ở đây chỉ dùng trạng thái R hoặc giá trị đã có trong
      // id/nội dung nút, nên giữ lại nút giống hệt không làm lệch hành vi.
      patchChildren(root, view());
      root.setAttribute('aria-busy', R.loading ? 'true' : 'false');
      if (keep && (!document.activeElement || document.activeElement.id !== keep)) {
        const t = root.querySelector('#' + CSS.escape(keep));
        if (t) t.focus({ preventScroll: false });
      }
    }
    function mount(container) {
      root = container;
      draw();
    }
    const sayBox = () => el('p', { id: 'rv-say', class: 'rv-say', 'aria-live': 'polite', text: R.say });

    function view() {
      if (R.sess && !R.sess.paused) return [sessionView()];
      if (R.loading) return [el('section', { class: 'card', id: 'rv-loading' }, el('p', { class: 'muted', text: 'Đang tải dữ liệu ôn tập…' }))];
      if (R.error && !R.ov) {
        return [el('section', { class: 'card', id: 'rv-error', role: 'alert' }, el('h2', { text: 'Không tải được dữ liệu ôn tập' }), el('p', { class: 'muted small', text: 'Dữ liệu trên máy vẫn an toàn. Thử lại nhé.' }), el('button', { class: 'btn', type: 'button', id: 'rv-retry-load', text: 'Thử lại', onclick: () => refresh() }))];
      }
      if (!R.ov) return [];
      return [R.done ? doneView() : null, homeView(), progressView()];
    }

    function offlineNote() {
      const cloud = ctx.cloud();
      const off = (typeof navigator !== 'undefined' && navigator.onLine === false) || (cloud && cloud.state === 'offline');
      if (!off) return null;
      return el('p', { class: 'small rv-note', id: 'rv-offline', role: 'status', text: 'Đang ngoại tuyến — bạn vẫn ôn được. Lượt ôn lưu trên máy này và chỉ đồng bộ khi có mạng nếu bạn đã bật đồng bộ kiến thức.' });
    }

    function homeView() {
      const ov = R.ov;
      const c = ov.counts;
      const empty = c.eligible === 0;
      const stored = R.storedPaused;
      const head = el(
        'div',
        { class: 'card-head' },
        el('h2', { text: 'Ôn 5 phút với LAC' }),
        el('button', { class: 'btn small', type: 'button', id: 'rv-filter-toggle', 'aria-expanded': String(R.showFilter), 'aria-controls': 'rv-filter', text: activeFilters() ? `Lọc (${activeFilters()})` : 'Lọc', onclick: () => ((R.showFilter = !R.showFilter), draw({ focus: 'rv-filter-toggle' })) })
      );
      let summary;
      if (empty && !ov.excluded.incomplete) summary = el('p', { text: activeFilters() ? 'Không có mục nào khớp bộ lọc.' : 'Kho kiến thức chưa có mục nào để ôn. Lưu một từ mới bằng “＋ Lưu nhanh”, LAC sẽ đưa vào lịch ôn.' });
      else if (c.due) summary = el('p', {}, 'Có ', el('b', { text: String(c.due) }), ` mục đến hạn hôm nay${c.overdue ? ` (trong đó ${c.overdue} mục quá hạn)` : ''}.`);
      else summary = el('p', { text: REST_LINE });
      return el(
        'section',
        { class: 'card', id: 'rv-home', 'aria-labelledby': 'rv-home-title' },
        el('div', { id: 'rv-home-title', class: 'sr-only', text: 'Ôn tập' }),
        head,
        R.showFilter ? filterBox() : null,
        sessionFilterBox(),
        summary,
        sayBox(),
        offlineNote(),
        el(
          'div',
          { class: 'rv-groups', role: 'list', 'aria-label': 'Nhóm ôn tập' },
          groupChip('Quá hạn', c.overdue, 'overdue'),
          groupChip('Đến hạn hôm nay', c.dueToday, 'today'),
          groupChip('Mới', c.new, 'new'),
          groupChip('Cần củng cố', c.consolidate, 'shaky'),
          groupChip('Đã vững', c.mastered, 'solid')
        ),
        stored ? resumeBox(stored) : null,
        empty && !ov.excluded.incomplete ? el('button', { class: 'btn primary', type: 'button', id: 'rv-open-qc', text: '＋ Lưu nhanh một mục', onclick: () => ctx.openQuickCapture() }) : modeCards(),
        ov.excluded.incomplete ? el('p', { class: 'small muted', id: 'rv-incomplete' }, `${ov.excluded.incomplete} mục đang chờ bổ sung nên chưa vào ôn. `, el('button', { class: 'linkish', type: 'button', text: 'Xem trong Kho', onclick: () => ctx.openKnowledge({ statuses: ['incomplete'], groups: [], quick: '' }) })) : null,
        // ADR-0007 (PO duyệt 2026-12-21): giải thích rõ ngưỡng ôn sớm 24 giờ — cùng quy tắc với ReviewLog (JS) và eos.srs_replay (SQL).
        el('p', { class: 'small muted', id: 'rv-early-rule', text: 'Chỉ thẻ đến hạn được tính là ôn đúng lịch. “Ôn sớm” là lựa chọn của bạn: lượt ôn sớm hơn hạn quá 24 giờ được ghi lại nhưng không làm giãn lịch ôn; trả lời “Chưa nhớ” thì LAC đưa mục về ôn sớm hơn. Ôn khi còn dưới 24 giờ tới hạn được tính như ôn đúng hạn.' })
      );
    }
    const activeFilters = () => R.filter.groups.length + R.filter.origins.length + (R.filter.sessionId ? 1 : 0);
    const clearFilters = () => {
      R.filter = { groups: [], origins: [] };
      R.sessionLabel = '';
      return refresh();
    };
    /** WP6.3: hộp "chỉ ôn mục của phiên …" — bỏ lọc phiên một chạm. */
    function sessionFilterBox() {
      if (!R.filter.sessionId) return null;
      return el(
        'div',
        { class: 'qitem rv-session-filter', id: 'rv-session-filter' },
        el('p', { class: 'small' }, el('b', { text: 'Chỉ mục đã lưu trong phiên: ' }), R.sessionLabel || 'phiên đã chọn'),
        el('button', { class: 'btn small', type: 'button', id: 'rv-f-session-clear', text: 'Ôn toàn bộ kho', onclick: () => clearFilters().then(() => draw({ focus: 'rv-filter-toggle' })) })
      );
    }
    /**
     * WP6.3 — "Ôn ngay kiến thức vừa học" (người dùng bấm ở tổng kết phiên): lọc theo phiên rồi bắt đầu "Ôn hỗn hợp" (ôn sớm nếu
     * người dùng chọn "Ôn sớm"). Có phiên ôn khác đang chạy → không cắt ngang, chỉ đặt bộ lọc cho lần sau.
     */
    async function focusSession({ sessionId, label = '', early = false } = {}) {
      R.filter = { groups: [], origins: [], sessionId };
      R.sessionLabel = String(label || '').slice(0, 120);
      R.done = null;
      R.showFilter = false;
      await refresh();
      if (R.sess && !R.sess.paused) return;
      await start('mix', !!early);
    }
    function groupChip(label, n, cls) {
      return el('span', { class: 'rv-g rv-g-' + cls, role: 'listitem' }, el('b', { text: String(n) }), ' ', label);
    }
    function filterBox() {
      const groups = C.KnowledgeGroups.filter((g) => g.id !== 'insight');
      const toggle = (key, v) => {
        const list = R.filter[key];
        R.filter[key] = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
        refresh().then(() => draw({ focus: `rv-f-${key}-${v}` }));
      };
      return el(
        'div',
        { class: 'kadv', id: 'rv-filter' },
        el('fieldset', {}, el('legend', { text: 'Loại kiến thức' }), el('div', { class: 'chips' }, groups.map((g) => el('button', { type: 'button', class: 'chip-btn' + (R.filter.groups.includes(g.id) ? ' on' : ''), id: `rv-f-groups-${g.id}`, 'aria-pressed': String(R.filter.groups.includes(g.id)), text: g.label, onclick: () => toggle('groups', g.id) })))),
        el('fieldset', {}, el('legend', { text: 'Nguồn' }), el('div', { class: 'chips' }, C.KnowledgeOrigin.map((o) => el('button', { type: 'button', class: 'chip-btn' + (R.filter.origins.includes(o) ? ' on' : ''), id: `rv-f-origins-${o}`, 'aria-pressed': String(R.filter.origins.includes(o)), text: ORIGIN_LABEL[o] || o, onclick: () => toggle('origins', o) })))),
        activeFilters() ? el('button', { class: 'btn small', type: 'button', id: 'rv-f-clear', text: 'Bỏ lọc', onclick: () => clearFilters() }) : null
      );
    }
    function resumeBox(s) {
      const left = s.items.filter((x) => !x.done && !x.skipped).length;
      return el('div', { class: 'qitem rv-resume', id: 'rv-resume-box' }, el('p', { class: 'small' }, el('b', { text: 'Phiên đang tạm dừng: ' }), `${MODE_NAME[s.mode] || s.mode} · còn ${left} thẻ.`), el('div', { class: 'row' }, el('button', { class: 'btn small primary', type: 'button', id: 'rv-resume', text: 'Tiếp tục', onclick: () => resume() }), el('button', { class: 'btn small', type: 'button', id: 'rv-discard', text: 'Bỏ phiên', onclick: () => discard() })));
    }
    function modeCards() {
      const av = R.ov.modes;
      return el(
        'div',
        { class: 'rv-modes', role: 'list', 'aria-label': 'Chế độ ôn' },
        MODES.map((m) => {
          const a = av[m.id] || { n: 0, early: 0 };
          return el(
            'div',
            { class: 'rv-mode' + (m.live ? '' : ' concept'), 'data-mode': m.id, role: 'listitem' },
            el('div', { class: 'row rv-mode-head' }, el('b', { text: m.name }), el('span', { class: 'rv-badge ' + (m.live ? 'live' : 'concept'), text: m.live ? 'Dùng được' : 'Concept — chưa hoạt động' })),
            el('p', { class: 'small muted', text: m.desc }),
            m.live
              ? el(
                  'div',
                  { class: 'row' },
                  el('button', { class: 'btn small' + (m.id === 'mix' ? ' primary' : ''), type: 'button', id: 'rv-start-' + m.id, disabled: !a.n, onclick: () => start(m.id, false) }, a.n ? `Bắt đầu · ${a.n} ${m.id === 'match' ? 'cặp' : 'thẻ'}` : 'Chưa có thẻ đến hạn', el('span', { class: 'sr-only', text: ' ' + m.name })),
                  a.early ? el('button', { class: 'btn small soft', type: 'button', id: 'rv-early-' + m.id, onclick: () => start(m.id, true) }, `Ôn sớm · +${a.early}`, el('span', { class: 'sr-only', text: ` thẻ chưa đến hạn, ${m.name}` })) : null
                )
              : el('button', { class: 'btn small', type: 'button', disabled: true, 'aria-disabled': 'true', text: 'Chưa có' })
          );
        })
      );
    }
    function doneView() {
      const d = R.done;
      return el(
        'section',
        { class: 'card mint', id: 'rv-done', 'aria-labelledby': 'rv-done-title' },
        el('h2', { id: 'rv-done-title', tabindex: '-1', text: d.count ? `Xong rồi! 🎉 Bạn đã ôn ${d.count} thẻ (${MODE_NAME[d.mode] || d.mode}).` : 'Phiên đã kết thúc.' }),
        d.skipped ? el('p', { class: 'small', text: `${d.skipped} thẻ được bỏ qua vì mục vừa bị xoá, lưu trữ hoặc thay đổi.` }) : null,
        Number.isFinite(d.soonest) ? el('p', { class: 'small', text: `Lần ôn tới sớm nhất: ${fmtDay(d.soonest)}.` }) : null,
        el('button', { class: 'btn small', type: 'button', id: 'rv-done-close', text: 'Đóng', onclick: () => ((R.done = null), draw()) })
      );
    }

    function sessionView() {
      const s = R.sess;
      if (s.mode === 'match') return matchView();
      const it = current();
      if (!it) return el('section', { class: 'card' }, el('p', { text: 'Đang chuẩn bị thẻ…' }));
      const card = R.cards[it.knowledgeId];
      const total = s.items.length;
      const pos = s.i + 1;
      const top = el(
        'div',
        {},
        el('div', { class: 'row rv-top' }, el('span', { class: 'small muted', text: `${MODE_NAME[s.mode]} · thẻ ${pos}/${total}${s.earlyCount ? ` · ${s.earlyCount} thẻ ôn sớm` : ''}` }), el('button', { class: 'btn small', type: 'button', id: 'rv-pause', text: 'Tạm dừng (đã lưu)', onclick: () => pause() })),
        el('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Tiến độ phiên ôn', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(s.i) }, el('i', { style: `width:${Math.round((s.i / total) * 100)}%` })),
        it.early ? el('p', { class: 'small rv-early', text: 'Ôn sớm — thẻ này chưa đến hạn. Nếu còn hơn 24 giờ mới tới hạn, lượt này được ghi lại nhưng không làm giãn lịch ôn.' }) : null
      );
      let body;
      if (!card) body = el('p', { class: 'muted', text: 'Thẻ này không còn — bấm Tiếp.' });
      else if (it.kind === 'flash') body = flashView(it, card);
      else if (it.kind === 'cloze') body = clozeView(it, card);
      else body = fixView(it, card);
      return el('section', { class: 'card rv-session', id: 'rv-session', 'aria-label': `Phiên ôn: ${MODE_NAME[s.mode]}` }, top, body, sayBox(), offlineNote(), !card ? el('button', { class: 'btn', type: 'button', id: 'rv-next', text: 'Tiếp', onclick: () => advance() }) : null);
    }
    const typeTag = (card) => el('span', { class: 'tag', text: TYPE_LABEL[card.type] || card.type });

    function flashView(it, card) {
      const f = R.ui.flipped;
      const face = f
        ? el('span', { class: 'rv-face' }, typeTag(card), el('span', { class: 'rv-back', text: card.back }), card.partOfSpeech ? el('span', { class: 'small muted', text: card.partOfSpeech }) : null, card.example ? el('i', { class: 'rv-ex', text: card.example }) : null, card.note ? el('span', { class: 'small muted', text: card.note }) : null)
        : el('span', { class: 'rv-face' }, typeTag(card), el('span', { class: 'rv-front', text: card.front }), card.senseKey ? el('span', { class: 'rv-sense', text: card.senseKey }) : null, el('span', { class: 'small muted', text: 'Bấm để lật' }));
      const gb = (g, label, key, cls) => el('button', { class: 'btn' + (cls ? ' ' + cls : ''), type: 'button', id: 'rv-g-' + g, disabled: !f || R.busy || !!it.grade, onclick: () => onFlashGrade(g) }, label, el('span', { class: 'kbd', 'aria-hidden': 'true', text: key }));
      return el(
        'div',
        {},
        el('button', { class: 'rv-card' + (f ? ' flipped' : ''), type: 'button', id: 'rv-card', 'aria-pressed': String(f), 'aria-describedby': 'rv-hint', onclick: () => ((R.ui.flipped = !R.ui.flipped), draw({ focus: 'rv-card' })) }, el('span', { class: 'sr-only', text: f ? 'Mặt sau: ' : 'Mặt trước: ' }), face),
        el('p', { id: 'rv-hint', class: 'small muted', text: 'Phím cách: lật thẻ · 1 / 2 / 3: chấm' }),
        el('div', { class: 'rv-grades', role: 'group', 'aria-label': 'Chấm mức nhớ' }, gb('again', 'Chưa nhớ', '1'), gb('hard', 'Hơi nhớ', '2'), gb('good', 'Nhớ rồi', '3', 'primary'))
      );
    }
    function clozeView(it, card) {
      const cz = card.cloze;
      const chk = R.ui.checked;
      const input = el('input', { type: 'text', id: 'rv-cloze-in', autocomplete: 'off', spellcheck: 'false', value: R.ui.answer, readonly: chk ? true : null, 'aria-describedby': 'rv-cloze-sentence', oninput: (e) => (R.ui.answer = e.target.value) });
      return el(
        'form',
        { class: 'rv-cloze', id: 'rv-card', tabindex: '-1', onsubmit: (e) => (e.preventDefault(), onClozeSubmit()) },
        el('p', { class: 'small' }, typeTag(card), ' Điền từ còn thiếu'),
        el('p', { class: 'rv-sentence', id: 'rv-cloze-sentence' }, cz.before, el('span', { class: 'rv-blank', text: chk ? cz.answer : '＿＿＿' }), cz.after),
        cz.meaning ? el('p', { class: 'small muted', text: 'Gợi ý nghĩa: ' + cz.meaning }) : null,
        el('label', { class: 'field', for: 'rv-cloze-in' }, 'Từ còn thiếu', input),
        chk ? el('div', { class: 'qitem ' + (chk.ok ? 'rv-ok' : 'rv-bad'), role: 'status' }, chk.ok ? 'Đúng rồi!' : el('span', {}, 'Đáp án: ', el('b', { text: cz.answer })), el('p', { class: 'small muted', text: `Câu của bạn: ${cz.before}${cz.answer}${cz.after}` })) : null,
        el('div', { class: 'row' }, el('button', { class: 'btn primary', type: 'submit', id: chk ? 'rv-next' : 'rv-check', disabled: R.busy }, chk ? 'Tiếp' : 'Kiểm tra'), el('span', { class: 'small muted', text: 'Enter' }))
      );
    }
    function fixView(it, card) {
      const fx = card.fix;
      const chk = R.ui.checked;
      const explain = (fx.explain || []).length ? el('p', { class: 'small', text: 'Giải thích: ' + fx.explain.join(' · ') }) : null;
      if (fx.variant === 'choice') {
        const shown = R.ui.retryPick || (chk && chk.choice);
        return el(
          'div',
          { id: 'rv-card', tabindex: '-1' },
          el('p', { class: 'small' }, typeTag(card), ' Sửa lỗi sai', fx.category ? ` · ${fx.category}` : ''),
          el('p', { class: 'rv-q', text: 'Cách viết nào đúng?' }),
          el(
            'div',
            { class: 'rv-grades two', role: 'group', 'aria-label': 'Chọn cách viết' },
            fx.options.map((o, i) => {
              const cls = chk && (chk.ok || R.ui.retryPick) && o.key === 'right' ? ' rv-ok' : chk && shown === o.key && o.key !== 'right' ? ' rv-bad' : '';
              const lock = !!chk && !(R.ui.retry && !chk.ok);
              return el('button', { class: 'btn' + cls, type: 'button', id: 'rv-opt-' + (i + 1), disabled: lock || R.busy, onclick: () => onFixPick(o.key) }, o.text, el('span', { class: 'kbd', 'aria-hidden': 'true', text: String(i + 1) }));
            })
          ),
          chk
            ? el(
                'div',
                { class: 'qitem ' + (chk.ok || R.ui.retryPick === 'right' ? 'rv-ok' : 'rv-bad'), role: 'status' },
                el('p', { class: 'small', text: chk.ok ? 'Đúng rồi!' : R.ui.retryPick === 'right' ? 'Thử lại: đúng rồi! (lượt đầu đã được ghi là “Chưa nhớ”)' : `Chưa đúng. Cách viết đúng: ${fx.right}` }),
                explain
              )
            : el('p', { class: 'small muted', text: 'Phím 1 / 2 để chọn.' }),
          chk ? el('div', { class: 'row' }, !chk.ok && !R.ui.retryPick ? el('button', { class: 'btn', type: 'button', id: 'rv-retry', text: 'Thử lại', onclick: () => ((R.ui.retry = true), draw({ focus: 'rv-opt-1' })) }) : null, el('button', { class: 'btn primary', type: 'button', id: 'rv-next', text: 'Tiếp', onclick: () => advance() })) : null
        );
      }
      return el(
        'div',
        { id: 'rv-card', tabindex: '-1' },
        el('p', { class: 'small' }, typeTag(card), ' Sửa lỗi sai', fx.category ? ` · ${fx.category}` : ''),
        el('p', { class: 'rv-q' }, 'Lỗi: ', el('b', { text: fx.problem })),
        el('label', { class: 'field', for: 'rv-recall-in' }, 'Bạn sẽ sửa thế nào? (không bắt buộc — chỉ để bạn tự nghĩ, không lưu)', el('textarea', { id: 'rv-recall-in', rows: '2', value: R.ui.note, oninput: (e) => (R.ui.note = e.target.value) })),
        R.ui.reveal
          ? el(
              'div',
              {},
              el('div', { class: 'qitem rv-ok', role: 'status' }, el('p', { class: 'small' }, 'Cách sửa: ', el('b', { text: fx.remedy })), explain),
              el('div', { class: 'rv-grades two', role: 'group', 'aria-label': 'Tự kiểm' }, el('button', { class: 'btn', type: 'button', id: 'rv-recall-no', disabled: R.busy, onclick: () => onRecallGrade(false) }, 'Chưa đúng', el('span', { class: 'kbd', 'aria-hidden': 'true', text: '1' })), el('button', { class: 'btn primary', type: 'button', id: 'rv-recall-ok', disabled: R.busy, onclick: () => onRecallGrade(true) }, 'Mình sửa đúng', el('span', { class: 'kbd', 'aria-hidden': 'true', text: '2' })))
            )
          : el('button', { class: 'btn primary', type: 'button', id: 'rv-reveal', text: 'Xem cách sửa', onclick: () => ((R.ui.reveal = true), draw({ focus: 'rv-recall-ok' })) })
      );
    }
    function matchView() {
      const s = R.sess;
      const ms = s.matchState;
      const live = s.items.filter((x) => !x.skipped);
      const order = (s.match && s.match.order) || live.map((x) => x.knowledgeId);
      const byId = Object.fromEntries(live.map((x) => [x.knowledgeId, x]));
      const doneN = live.filter((x) => x.done).length;
      return el(
        'section',
        { class: 'card rv-session', id: 'rv-session', 'aria-label': 'Phiên ôn: Ghép từ và nghĩa' },
        el('div', { class: 'row rv-top' }, el('span', { class: 'small muted', text: `Ghép từ và nghĩa · ${doneN}/${live.length} cặp${s.earlyCount ? ` · ${s.earlyCount} cặp ôn sớm` : ''}` }), el('button', { class: 'btn small', type: 'button', id: 'rv-pause', text: 'Tạm dừng (đã lưu)', onclick: () => pause() })),
        el('p', { class: 'small muted', id: 'rv-card', tabindex: '-1', text: 'Chọn một từ ở cột trái, rồi chọn nghĩa của nó.' }),
        el(
          'div',
          { class: 'rv-match' },
          el('div', { role: 'group', 'aria-label': 'Từ' }, live.map((x) => {
            const card = R.cards[x.knowledgeId];
            return el('button', { class: 'btn' + (x.done ? ' rv-ok' : ms.picked === x.knowledgeId ? ' on' : ''), type: 'button', id: 'rv-t-' + x.knowledgeId, disabled: x.done || R.busy, 'aria-pressed': String(ms.picked === x.knowledgeId), onclick: () => onMatchPick('term', x.knowledgeId) }, card ? card.term : '—', card && card.senseKey ? el('span', { class: 'rv-sense', text: card.senseKey }) : null);
          })),
          el('div', { role: 'group', 'aria-label': 'Nghĩa' }, order.filter((id) => byId[id]).map((id) => {
            const x = byId[id];
            const card = R.cards[id];
            return el('button', { class: 'btn' + (x.done ? ' rv-ok' : ''), type: 'button', id: 'rv-m-' + id, disabled: x.done || R.busy, onclick: () => onMatchPick('meaning', id) }, card ? card.meaning : '—');
          }))
        ),
        sayBox(),
        offlineNote()
      );
    }

    // ------------------------------------------------------------------ tiến độ (WP5.7)
    function progressView() {
      const p = R.ov.progress;
      const maxW = Math.max(1, ...p.weeks.map((w) => w.reviews));
      const trendText = p.trendReady
        ? `Tuần này bạn ôn ${p.trend.thisWeek} lượt — ${p.trend.direction === 'more' ? 'nhiều hơn' : p.trend.direction === 'less' ? 'ít hơn' : 'bằng'} tuần trước (${p.trend.lastWeek} lượt). Nhận xét chỉ mô tả việc ôn, không đánh giá năng lực.`
        : `LAC cần thêm dữ liệu để nhận xét nhé (hiện có ${p.activeWeeks} tuần có lượt ôn và ${p.totalReviews} lượt; cần ít nhất 3 tuần và 20 lượt). Các con số bên dưới vẫn chính xác.`;
      return el(
        'section',
        { class: 'card', id: 'rv-progress', 'aria-labelledby': 'rv-progress-title' },
        el('h2', { id: 'rv-progress-title', text: 'Tiến độ ôn tập' }),
        el('div', { class: 'grid2 rv-stats' }, stat(`${p.reviewsToday}`, `lượt ôn hôm nay (${p.itemsToday} mục)`, 'rv-st-today'), stat(`${p.due}`, 'mục đến hạn', 'rv-st-due'), stat(`${p.mastered}`, 'mục đã vững', 'rv-st-mastered'), stat(`${p.consolidate}`, 'mục cần củng cố', 'rv-st-shaky')),
        el('p', { class: 'small', id: 'rv-trend', text: trendText }),
        p.clockAnomalies ? el('p', { class: 'small warn-text', text: `${p.clockAnomalies} mục có lượt ôn ghi giờ ở tương lai (đồng hồ máy từng chạy nhanh) — LAC tính lịch từ bây giờ để không giấu mục.` }) : null,
        el('h3', { text: 'Lịch sử 6 tuần' }),
        el('table', { class: 't', id: 'rv-weeks' }, el('caption', { class: 'sr-only', text: 'Số lượt ôn theo tuần' }), el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Tuần' }), el('th', { scope: 'col', text: 'Lượt ôn' }))), el('tbody', {}, p.weeks.map((w) => el('tr', {}, el('td', { text: w.label }), el('td', { class: 'n' }, el('span', { class: 'rv-hbar', 'aria-hidden': 'true', style: `width:${Math.round((w.reviews / maxW) * 60)}px` }), String(w.reviews)))))),
        el('h3', { text: 'Lịch ôn 7 ngày tới' }),
        el('table', { class: 't', id: 'rv-upcoming' }, el('caption', { class: 'sr-only', text: 'Số mục đến hạn theo ngày' }), el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Ngày' }), el('th', { scope: 'col', text: 'Đến hạn' }))), el('tbody', {}, p.upcoming.map((u) => el('tr', {}, el('td', { text: fmtDay(u.from) }), el('td', { class: 'n', text: String(u.count) }))))),
        el('h3', { text: 'Theo nhóm kiến thức' }),
        el(
          'table',
          { class: 't', id: 'rv-bygroup' },
          el('caption', { class: 'sr-only', text: 'Tiến độ theo nhóm kiến thức' }),
          el('thead', {}, el('tr', {}, ['Nhóm', 'Tổng', 'Đến hạn', 'Mới', 'Củng cố', 'Vững'].map((h) => el('th', { scope: 'col', text: h })))),
          el('tbody', {}, p.byGroup.filter((g) => g.total).map((g) => el('tr', {}, el('td', { text: g.label }), el('td', { class: 'n', text: String(g.total) }), el('td', { class: 'n', text: String(g.due) }), el('td', { class: 'n', text: String(g.new) }), el('td', { class: 'n', text: String(g.consolidate) }), el('td', { class: 'n', text: String(g.mastered) }))))
        ),
        p.byGroup.every((g) => !g.total) ? el('p', { class: 'small muted', text: 'Chưa có mục nào trong lịch ôn.' }) : null
      );
    }
    const stat = (n, label, id) => el('div', { class: 'stat', id }, el('b', { text: n }), el('span', { text: label }));

    async function show() {
      await refresh();
    }
    /** Làm mới nền (STATE_CHANGED / 15 s): chỉ khi không có phiên đang chạy, để không làm gián đoạn thẻ đang xem. */
    function refreshIdle() {
      if (!R.sess && !R.busy) refresh().catch(() => {});
    }

    return { mount, show, draw, refresh, refreshIdle, focusSession, _state: R };
  }

  LAC.ReviewView = { create, BREAK_LINE, REST_LINE, MODES, STORE_KEY };
})(typeof globalThis !== 'undefined' ? globalThis : self);
