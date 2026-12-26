/* ===================================================================================================
 * ENGLISH OS V4.0 (MVP) — lõi thuần cho Nghe & nhắc lại và LAC Coach. Không DOM, không mạng, không AI. Test: MC-*.
 * =================================================================================================== */
const PracticeCore = (() => {
  'use strict';
  // Câu do ENGLISH OS tự viết (không lấy từ đề thi, báo hay trang nào). [mức, câu, nghĩa]
  const SENTENCES = [
    ['easy', 'I usually check my email in the morning.', 'Tôi thường xem email vào buổi sáng.'],
    ['easy', 'Could you say that again, please?', 'Bạn nói lại câu đó được không?'],
    ['easy', 'The meeting starts at ten o\'clock.', 'Cuộc họp bắt đầu lúc mười giờ.'],
    ['easy', 'Let\'s take a short break.', 'Mình nghỉ một chút nhé.'],
    ['easy', 'She works with customers every day.', 'Cô ấy làm việc với khách hàng mỗi ngày.'],
    ['easy', 'I\'m looking for a quiet place to read.', 'Tôi đang tìm một chỗ yên tĩnh để đọc.'],
    ['easy', 'We need more time for this project.', 'Chúng ta cần thêm thời gian cho dự án này.'],
    ['easy', 'The new office is near the station.', 'Văn phòng mới ở gần nhà ga.'],
    ['medium', 'Our team will send the report by Friday afternoon.', 'Nhóm chúng tôi sẽ gửi báo cáo trước chiều thứ Sáu.'],
    ['medium', 'The delivery was late because of the heavy rain.', 'Hàng giao trễ vì mưa lớn.'],
    ['medium', 'If you have any questions, feel free to ask me.', 'Nếu có câu hỏi nào, bạn cứ hỏi tôi.'],
    ['medium', 'We changed the design after talking to our users.', 'Chúng tôi đổi thiết kế sau khi nói chuyện với người dùng.'],
    ['medium', 'Learning a little every day is easier than learning a lot at once.', 'Học một chút mỗi ngày dễ hơn học thật nhiều một lúc.'],
    ['medium', 'The store offers free returns within thirty days.', 'Cửa hàng cho trả hàng miễn phí trong ba mươi ngày.'],
    ['medium', 'I would like to book a table for two people tonight.', 'Tôi muốn đặt bàn cho hai người tối nay.'],
    ['medium', 'Please make sure all the lights are off before you leave.', 'Nhớ tắt hết đèn trước khi ra về nhé.'],
    ['hard', 'Although sales were slow in spring, they recovered by the end of the year.', 'Dù doanh số chậm vào mùa xuân, đến cuối năm đã phục hồi.'],
    ['hard', 'The manager suggested that we test the idea with a small group first.', 'Quản lý đề nghị thử ý tưởng với một nhóm nhỏ trước.'],
    ['hard', 'Customers are more likely to return when the checkout process is simple.', 'Khách dễ quay lại hơn khi việc thanh toán đơn giản.'],
    ['hard', 'Not only was the hotel affordable, but it was also close to the beach.', 'Khách sạn không chỉ có giá hợp lý mà còn gần biển.'],
    ['hard', 'By the time we arrived, the train had already left the platform.', 'Lúc chúng tôi tới thì tàu đã rời sân ga.'],
    ['hard', 'What surprised me most was how quickly everyone adapted to the change.', 'Điều làm tôi ngạc nhiên nhất là mọi người thích nghi nhanh thế nào.'],
  ].map(([level, text, vi], i) => ({ id: 's' + (i + 1), level, text, vi }));
  const LEVELS = ['easy', 'medium', 'hard'], RATES = [0.7, 0.85, 1];
  const isDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const raw = (s) => String(s || '').normalize('NFC').replace(/[’‘`]/g, '\'').match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) || [];
  const words = (s) => raw(s).map((w) => w.toLowerCase());

  /** So câu chép với câu gốc theo từ (dãy con chung dài nhất). Trả từng từ GỐC: đã nghe ra hay chưa, và các từ gõ thừa. */
  function compare(target, typed) {
    const show = raw(target), a = words(target), b = words(typed).slice(0, 120), n = a.length, m = b.length;
    const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = [], extra = [];
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) { out.push({ w: show[i++], ok: true }); j++; }
      else if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) out.push({ w: show[i++], ok: false });
      else extra.push(b[j++]);
    }
    return { words: out, extra, right: out.filter((x) => x.ok).length, total: n };
  }

  /** Câu ví dụ của chính người dùng trong Kho: bỏ mục thử, đã cất, quá ngắn/dài, hoặc phần lớn không phải chữ Latin cơ bản. */
  function fromKnowledge(records) {
    const seen = new Set(), out = [];
    for (const k of records || []) {
      if (!k || k.testData || k.learningStatus === 'archived') continue;
      const f = k.fields || {}, text = typeof f.example === 'string' ? f.example.replace(/\s+/g, ' ').trim() : '';
      const w = words(text), key = w.join(' ');
      if (w.length < 3 || text.length > 200 || seen.has(key) || /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i.test(text) || !/[a-z]/i.test(text)) continue;
      seen.add(key);
      out.push({ id: 'k' + String(k.knowledgeId), level: null, text, vi: '', from: typeof k.title === 'string' ? k.title : '' });
    }
    return out;
  }

  /** Trạng thái trên trình duyệt. Không chứa câu người dùng gõ, không chứa bản ghi âm. */
  function cleanState(x) {
    const s = x && typeof x === 'object' ? x : {};
    const pos = s.pos && typeof s.pos === 'object' ? s.pos : {};
    return { v: 1, rate: RATES.includes(s.rate) ? s.rate : 0.85, level: LEVELS.includes(s.level) ? s.level : 'easy',
      pos: Object.fromEntries(LEVELS.map((l) => [l, Number.isInteger(pos[l]) && pos[l] >= 0 ? pos[l] % SENTENCES.filter((q) => q.level === l).length : 0])),
      day: isDay(s.day) ? s.day : null, count: isDay(s.day) && Number.isInteger(s.count) && s.count > 0 ? Math.min(s.count, 999) : 0 };
  }
  function addPractice(s, today) { if (s.day !== today) { s.day = today; s.count = 0; } s.count = Math.min(s.count + 1, 999); return s; }
  const practisedToday = (s, today) => (s.day === today ? s.count : 0);

  /* ---------- LAC Coach: luật cố định ---------- */
  const N = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
  /**
   * Tối đa 3 gợi ý cho hôm nay, mỗi gợi ý có lý do bằng số thật. x: { progress|null, dailyDone, practised, todayMs|null, goalMinutes }.
   * Số không biết thì không suy ra gợi ý từ nó (null khác 0).
   */
  function plan(x) {
    const out = [], c = (x.progress && x.progress.counts) || {}, due = N(c.due), over = N(c.overdue), weak = N(c.consolidate), fresh = N(c.new);
    const inc = N(x.progress && x.progress.excluded && x.progress.excluded.incomplete), min = x.todayMs == null ? null : Math.floor(x.todayMs / 60000);
    const enough = min !== null && min >= x.goalMinutes;
    if (enough) out.push({ id: 'rest', title: 'Hôm nay đủ rồi, nghỉ thôi', why: `Bạn đã học ${min} phút, mức bạn đặt là ${x.goalMinutes} phút.`, page: 'play', action: 'Vào góc giải trí' });
    if (due > 0) out.push({ id: 'due', title: due > 10 ? 'Ôn 10 thẻ đến hạn trước' : `Ôn ${due} thẻ đến hạn`, why: `Có ${due} thẻ đến hạn${over > 0 ? `, trong đó ${over} thẻ quá hạn` : ''}.${due > 10 ? ' Phần còn lại để mai cũng được.' : ''}`, page: 'review', action: 'Xem lịch ôn' });
    else if (fresh > 0) out.push({ id: 'new', title: `Làm quen ${Math.min(5, fresh)} mục mới`, why: `Không có thẻ nào đến hạn. Kho còn ${fresh} mục chưa ôn lần nào.`, page: 'review', action: 'Xem lịch ôn' });
    else if (weak > 0) out.push({ id: 'weak', title: 'Xem lại vài mục hay quên', why: `${weak} mục có lần ôn gần nhất là "Chưa nhớ" hoặc "Hơi nhớ".`, page: 'review', action: 'Xem mục cần củng cố' });
    if (!enough) {
      if (!x.dailyDone) out.push({ id: 'daily', title: 'Đọc hoặc nghe một bài Daily', why: 'Hôm nay bạn chưa đánh dấu bài nào. Đọc vài đoạn cũng tính.', page: 'daily', action: 'Mở Daily Discovery' });
      if (!x.practised) out.push({ id: 'practice', title: 'Nghe và nhắc lại 3 câu', why: 'Hôm nay bạn chưa luyện câu nào.', page: 'listen', action: 'Luyện nghe' });
      if (inc > 0) out.push({ id: 'incomplete', title: 'Bổ sung nghĩa cho mục đang chờ', why: `${inc} mục thiếu nghĩa nên chưa vào lịch ôn.`, page: 'vocab', action: 'Mở Kho tri thức' });
    }
    if (!out.length) out.push({ id: 'free', title: 'Hôm nay thong thả', why: 'Bạn đã đọc và luyện nghe. Muốn học tiếp hay nghỉ đều được.', page: 'play', action: 'Vào góc giải trí' });
    return out.slice(0, 3);
  }
  /** Trả lời các câu hỏi có sẵn, chỉ bằng số máy chủ trả về. Thiếu số liệu thì nói thiếu. */
  function answer(q, p, dayName) {
    if (!p) return 'Mình cần số liệu ôn tập để trả lời câu này. Hiện mình chưa đọc được.';
    if (q === 'weak') {
      const g = (p.byGroup || []).filter((r) => N(r.consolidate) > 0).sort((a, b) => b.consolidate - a.consolidate || String(a.label).localeCompare(String(b.label))).slice(0, 2);
      if (!g.length) return N(p.totalReviews) > 0 ? 'Chưa có mục nào bạn chấm "Chưa nhớ" hoặc "Hơi nhớ" ở lần ôn gần nhất.' : 'Bạn chưa ôn lượt nào trong 6 tuần gần đây nên mình chưa biết.';
      return `Nhiều mục cần củng cố nhất: ${g.map((r) => `${r.label} (${r.consolidate}/${r.total} mục)`).join(', ')}. Mình đếm theo lần ôn gần nhất của bạn, không phải điểm năng lực.`;
    }
    if (q === 'week') {
      const w = (p.weeks || []).find((r) => r.weeksAgo === 0);
      if (!w || N(w.reviews) === null) return 'Mình chưa có số lượt ôn của tuần này.';
      return `Tuần này bạn ôn ${w.reviews} lượt. ` + (p.trendReady && p.trend ? `Tuần trước ${p.trend.lastWeek} lượt.` : 'Mình cần ít nhất 3 tuần có ôn và 20 lượt mới so sánh được.');
    }
    if (q === 'next') {
      const u = (p.upcoming || []).filter((r) => N(r.count) !== null), top = u.reduce((a, r) => (r.count > (a ? a.count : 0) ? r : a), null);
      if (!top) return '7 ngày tới chưa có mục nào đến hạn.';
      return `7 ngày tới có ${u.reduce((s, r) => s + r.count, 0)} mục đến hạn. Nhiều nhất là ${dayName(top.from)}: ${top.count} mục.`;
    }
    return '';
  }
  return { SENTENCES, LEVELS, RATES, words, compare, fromKnowledge, cleanState, addPractice, practisedToday, plan, answer };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = PracticeCore;
