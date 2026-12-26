/* V3.9 BẢN DEMO: hộp "Xem thử trạng thái" để PO xem đủ màn hình mà không cần mạng. Không có trong bản connected.
 * Tiêu đề, link, nguồn và ngày đăng là thật (danh sách mẫu 26/12/2026). NGÀY CỦA DANH SÁCH là giả lập: chia mẫu thành 3 danh sách liên tiếp. */
const D39DEMO = (() => {
  const all = D39_DATA.lists[0].items, base = '2026-12-26', day = (n) => DailyCore.addDays(base, n);
  const lists = [-1, 0, 1].map((n, k) => ({ schemaVersion: 1, date: day(n), items: all.filter((i, j) => i.kind === 'audio' || j % 3 === k) }));
  const upTo = (d) => lists.filter((l) => l.date <= d);
  const fail = (code) => async () => { throw Object.assign(new Error(code), { code }); };
  const S = { shift: 0, mode: 'ok' };
  const loaders = { ok: async (d) => upTo(d), stale: async (d) => upTo(d).filter((l) => l.date < d), loading: () => new Promise(() => {}), offline: fail('offline'), error: fail('invalid'), evergreen: async () => [] };
  D39.now = () => Date.parse(day(S.shift) + 'T15:00:00Z');       // 22:00 giờ Việt Nam
  D39.adapter = { name: 'demo', load: (d) => loaders[S.mode](d) };
  D39.key = 'dailyV39demo'; D39.cacheKey = 'dailyListsV39demo'; // file:// có thể dùng chung localStorage với bản connected
  const reset = (keep) => { D39.loading = null; D39.tried = null; D39.listsDay = null; if (!keep) D39.lists = []; };
  function set(mode) { S.mode = mode; reset(mode === 'offline'); if (mode === 'offline') D39.lists = upTo(day(S.shift)).filter((l) => l.date < day(S.shift)).map((l) => DailyCore.cleanList(l, D39.sources)); render(); }
  function next() { S.shift = (S.shift + 1) % 2; S.mode = 'ok'; reset(); D39.st.log = S.shift ? D39.st.log : {}; render(); }
  const modes = [['ok', 'Bình thường'], ['loading', 'Đang tải'], ['stale', 'Chưa có bài mới'], ['offline', 'Mất mạng'], ['error', 'Lỗi danh sách'], ['evergreen', 'Chỉ bài bền lâu']];
  const panel = () => `<details class="card d39-demo" data-d39-open="demo" ${D39.open.demo ? 'open' : ''}><summary>Bảng xem thử (chỉ có ở bản demo)</summary><p class="v38-small">Ngày danh sách là giả lập; tiêu đề, link và ngày đăng là thật.</p><div class="d39-row">${modes.map(([m, n]) => `<button type="button" class="${S.mode === m ? 'on' : ''}" aria-pressed="${S.mode === m}" onclick="D39DEMO.set('${m}')">${n}</button>`).join('')}<button type="button" onclick="D39DEMO.next()">${S.shift ? '← Về ngày ' + d39Dm(base) : 'Sang ngày ' + d39Dm(day(1)) + ' →'}</button></div></details>`;
  const prev = render;
  render = function () { prev(); if (current !== 'daily') return; const b = document.querySelector('.v38-demo-fixed span'); if (b) b.textContent = 'Bản demo độc lập: tiêu đề và link bài là thật, ngày của danh sách là giả lập. Trang không gọi mạng; bấm mở bài sẽ sang trang gốc.'; document.querySelector('#main .top').insertAdjacentHTML('afterend', panel()); };
  return { set, next, S };
})();
