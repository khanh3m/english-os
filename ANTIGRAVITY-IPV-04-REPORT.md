# ANTIGRAVITY-IPV-04-REPORT — Independent Product Validation (IPV-04 bổ sung)

> **Vai trò thực hiện:** Backup Development Agent (Antigravity) — theo phê duyệt Phương án A của Product Owner ngày 2026-12-18/19.  
> **Lưu ý phạm vi:** Đây là nhiệm vụ **IPV-04 bổ sung** do PO phê duyệt cho hai mốc **Phase 5B Closeout (`5a6c606`)** và **WP-UX V2 (`14653aa`)**. Báo cáo này **không** tuyên bố đã khôi phục brief IPV-04 gốc của Codex.  
> **Nguyên tắc trung thực:** Mọi mục đều tách bạch rõ **Kiểm thử thực tế (runtime)**, **Kiểm tra tĩnh / phân tích tài liệu**, **BLOCKED** và **NOT RUN**. Không đánh dấu `PASS` cho hạng mục chưa chạy. Không kết luận sẵn sàng production.

---

## 1. Executive Summary

- **Phase 5B Closeout (`5a6c606`):** **PASS** cho toàn bộ phần kiểm chứng cục bộ đã chạy. Checksum `SHA256SUMS.txt` đạt **8/8**; gói mã nguồn `english-os-phase5b-f145047-source.zip` (317 file) tái tạo được **trùng từng byte** bằng lệnh `git archive` từ `f145047`, khớp 100% manifest và git blob, 0 lỗi CRC, 0 symlink/path traversal, 0 bí mật thật. Baseline `english-os-v3.6-animated-lac.html` nguyên vẹn. Từ `f145047` tới `14653aa` **không có bất kỳ diff nào** trong mã production (`lac-copilot/`, `central-db/`, `backend/`, `frontend/src/`, V3.6, V3.7).
- **WP-UX V2 (`14653aa`):** **CONDITIONAL PASS (đạt luồng chuẩn & tái kiểm QA-UX-01…05, nhưng phát hiện 4 lỗi mới ở các kịch bản tương tác cạnh của người dùng)**.
  - Cả 5 lỗi cũ **`QA-UX-01` → `QA-UX-05`** đều đã được xác minh sửa đúng trên Chrome 158 trong các luồng chuẩn (riêng `QA-UX-02` còn một khe hở ở kịch bản chuyển tab sửa thẻ khi phiên ôn đang chạy — ghi thành `IPV04-UX-01`).
  - Prototype V2 tự chứa tái tạo được trùng từng byte (`186.750 byte`), không gọi mạng (`0` request ngoài `file:`/`data:`/`blob:`), không ghi `localStorage`, không gọi API âm thanh/AI, giữ nguyên V1 (`18237b2`) và baseline V3.6.
  - **4 lỗi mới phát hiện trong kiểm thử đối kháng độc lập (không chặn việc đã nghiệm thu prototype, nhưng cần thiết kế phòng tránh rõ trong WP1/WP3/WP5):**
    1. **`IPV04-UX-01` (P2):** Chuyển tab sang `Kho` khi phiên ôn đang chạy rồi xoá mục hoặc xoá ví dụ/nghĩa của thẻ đang ôn → quay lại tab `Ôn` gây lỗi `TypeError` làm sập tab `Ôn` (Flashcard, Cloze, Match) hoặc hiện flashcard mặt sau trống.
    2. **`IPV04-UX-02` (P2):** Bấm **"Đánh dấu đã thuộc"** (`mastered`) trên một mục đang đến hạn **không** gỡ trạng thái `Đến hạn ôn`: thẻ vẫn hiện nhãn `"Đến hạn ôn"`, chi tiết vẫn ghi `Lần ôn tới: hôm nay`, và mục vẫn bị đưa vào hàng ôn Flashcard/Mix.
    3. **`IPV04-UX-03` (P3):** Ở bề rộng side panel mặc định **`400px`**, khi mở **"Lọc thêm"** (`.p6-adv`), thẻ `<select>` bị tràn ngang **`+26px`** trong `.p6-fbody` (cả sáng và tối).
    4. **`IPV04-UX-04` (P3):** Ranh giới ít mục: khi chỉ còn 1 mục hợp lệ, nút `"Ghép từ và nghĩa"` vẫn mở (`Bắt đầu · 1 thẻ`) dù chế độ yêu cầu tối thiểu 2 cặp; khi còn < 3 mục, bấm `"3 Chi tiết"` trên bản đồ prototype gây `TypeError` (`S.items[2].id`).
- **Hạng mục chưa xác minh được trong môi trường VM:** `axe-core` (BLOCKED — không có sẵn thư viện offline), nạp unpacked extension `prototypes/shortcut-probe/` trong Chrome headless (BLOCKED — timeout service worker 5s, tương tự `ENV-01`), kiểm phím tắt trên Windows + bộ gõ tiếng Việt (NOT RUN — cần người dùng tự chạy), thao tác Supabase Cloud (NOT RUN — cấm theo ràng buộc).

---

## 2. Branch và Commit được kiểm chứng

### 2.1 Xác minh HEAD trước khi chạy (không có biến động mới)

Đối chiếu `git ls-remote --heads origin` thời điểm kiểm chứng (2026-12-19 UTC):

| Nhánh | Commit SHA | Khớp HANDOVER STATUS? | Vai trò trong IPV-04 bổ sung |
|---|---|---|---|
| `feature/phase5b-supabase-cloud` | `5a6c60624fafa2e39554991478875b63037c8d9c` | Khớp | Đối tượng kiểm chứng Phase 5B Closeout (snapshot detached riêng) |
| `feature/phase6-wpux` | `14653aada7b5341bd3d42b116a7eb0db38077e5e` | Khớp | Đối tượng kiểm chứng WP-UX V2 (snapshot detached riêng) |
| `feature/phase6a-discovery` | `ca3800434106af4a48291fc1358dab11854726a9` | Khớp | Đối chiếu lịch sử giữa `5a6c606` và `14653aa` |
| `codex/independent-support` | `23e9f02d397717570a4425b66882f899df80cec8` | Khớp | Mốc gốc tách nhánh `backup/ipv-04-validation` |
| `main` | `70e9cb8dc6e1bc9741b06915150ffa9a92ae664c` | Khớp | Baseline gốc |

### 2.2 Thay đổi mới kể từ mốc nghiệm thu IPV-02/03 (`f145047`)

Kiểm tra `git log --oneline f145047..14653aa` và `git diff --stat`:

- **9 commit mới** sau `f145047`:
  - `5a6c606`: Phase 5B WP0 closeout (`C1` cập nhật `PHASE5B_CLOUD_INTEGRATION_REPORT.md`, `C12` thêm gói `release/phase5b/english-os-phase5b-f145047-source.zip`, manifest, README, SHA256SUMS — 5 file).
  - `400e790`, `54eea57`, `60a7287`, `ca38004`: Phase 6A Discovery & WP0 (chỉ thêm tài liệu `docs/phase6/*` + gộp `5a6c606`).
  - `18237b2`, `71f2905`, `8d236c8`, `14653aa`: WP-UX V1 → V2 + nghiệm thu PO (thêm `frontend/build-prototype6.mjs`, `frontend/check-prototype6.mjs`, `frontend/prototype6/proto.{js,css}`, `prototypes/english-os-phase6-knowledge-prototype{,-v2}.html`, `prototypes/shortcut-probe/*`, `docs/phase6/WPUX*.md` và ảnh chụp `docs/phase6/wpux*`).
- **Kiểm tra cách ly mã production:**
  - `git diff --stat f145047..14653aa -- english-os-v3.6-animated-lac.html english-os-v3.7-connected-lac.html lac-copilot/ central-db/ backend/ frontend/src/ frontend/build-v37.mjs` → **rỗng (0 file thay đổi)**.
  - `git diff --stat 143db49..14653aa -- lac-copilot/` → **rỗng (0 file thay đổi)** — xác nhận extension v0.3.1 không đổi từ `143db49` qua `f145047`, `5a6c606` tới `14653aa`.
  - Vì không có thay đổi nào ở mã production của Phase 2–5B từ `f145047`, **không chạy lại** các bộ QA cũ của IPV-00/01/02/03.

### 2.3 Môi trường kiểm chứng độc lập

- Snapshot detached tạo trong thư mục scratch tách biệt hoàn toàn khỏi workspace chính (`/home/antigravity/khanh3m/english-os`).
- Hệ điều hành: Linux x64, `git 2.56.1`, `Node v22.23.5`, `Python 3.12.16`, `Playwright` (Python) + `Google Chrome 158.0.8127.36` (`/usr/bin/google-chrome`).
- Chặn toàn bộ request mạng ngoài `file:` / `data:` / `blob:` qua Playwright route interceptor. Không kết nối Supabase Cloud hay STUDY4.

---

## 3. Test Results

> Ký hiệu loại xác minh: **[Runtime]** = chạy thật bằng công cụ/trình duyệt; **[Static/Doc]** = đối chiếu mã nguồn, checksum, diff hoặc tài liệu.

### 3.1 Phase 5B Closeout (`5a6c606`) và Baseline V3.6

| ID | Hạng mục kiểm chứng | Loại | Kết quả | Tóm tắt bằng chứng |
|---|---|---|---|---|
| P5B-01 | Tính toàn vẹn baseline `english-os-v3.6-animated-lac.html` (local, `5a6c606`, `14653aa`, trong ZIP source & handoff) | [Runtime] | **PASS** | SHA-256 đồng nhất 5/5 vị trí: `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` (`77.211 byte`) |
| P5B-02 | `sha256sum -c release/phase5b/SHA256SUMS.txt` tại `5a6c606` và `14653aa` | [Runtime] | **PASS** | **8/8 OK** trên cả hai mốc |
| P5B-03 | Tái tạo gói C12 bằng lệnh `git archive` từ `f145047` | [Runtime] | **PASS** | Trùng từng byte (`cmp` exit 0), SHA-256 `0fea5387047df1037b469435fff0850373762cf66d9ceece3fdb00bacad8f250` trên `git 2.56.1` |
| P5B-04 | Đối chiếu `english-os-phase5b-f145047-source.zip` với `PHASE5B_RELEASE_MANIFEST.json` và `git ls-tree f145047` | [Runtime] | **PASS** | 317/317 file khớp tên, kích thước và SHA-256 từng git blob; `sourceTree` = `3345c2af90b281f6df06ca8d586b045840c8d7f5`; CRC = `None`; 0 trùng tên, 0 symlink, 0 path traversal, 0 `.env` |
| P5B-05 | Kiểm CRC các gói ZIP khác (`english-os-v3.7-connected-handoff.zip`, `lac-copilot-v0.3.1-{install,source}.zip`) | [Runtime] | **PASS** | `testzip()` = `None` cả 3 ZIP (handoff 5 file; install 133 file; source 182 file); disk hash khớp 5/5 mục `artifacts[]` trong manifest |
| P5B-06 | Quét bí mật & dữ liệu cá nhân trong ZIP C12 (317 file) và diff `f145047..14653aa` (75 file) | [Runtime] | **PASS** | 0 bí mật thật; 4 mẫu tổng hợp trong `lac-copilot/tests/` (`sb_secret_*` giả và JWT test trong `qaV031Regression.test.js` đã ghi rõ ở manifest); 0 phát hiện trong `f145047..14653aa` |
| P5B-07 | Xác minh C1 (`docs/phase5/PHASE5B_CLOUD_INTEGRATION_REPORT.md` §0, §12.5, §13.1, §15.5, §18) | [Static/Doc] | **PASS** | §0 khớp §12–§17, ghi rõ PO chấp nhận phạm vi Development tại `f145047`, không tuyên bố production; §18 ghi rõ trạng thái tồn (E7 còn trên dev, consent thu hồi, `extension_version` = `0.3.0`) |
| P5B-08 | Chạy lại unit/DB/backend test từ bản giải nén của ZIP C12 | — | **NOT RUN** | Không chạy lại do `git diff` xác nhận 0 thay đổi mã production so với mốc `f145047` đã kiểm ở IPV-02/03 |
| P5B-09 | Thao tác / xác minh trực tiếp trên Supabase Cloud (`english-os-dev`) | — | **NOT RUN** | Cấm thao tác cloud theo ràng buộc tuyệt đối; PAT deploy đã thu hồi tại E10 |

### 3.2 WP-UX V2 (`14653aa`)

| ID | Hạng mục kiểm chứng | Loại | Kết quả | Tóm tắt bằng chứng |
|---|---|---|---|---|
| UX-01 | Tái tạo bản dựng V2 (`frontend/build-prototype6.mjs` in-memory vs file commit) | [Runtime] | **PASS** | Khớp từng byte: `186.750 byte`, SHA-256 `758c5d785b5df6d830f8ba20ba2be36c508c400fb01cb2360d1a8eaf4e27b49a` |
| UX-02 | Bảo toàn bản V1 (`18237b2`) | [Runtime] | **PASS** | `prototypes/english-os-phase6-knowledge-prototype.html` khớp SHA-256 `e65e2eab...c193`; `WPUX_REPORT.md` chỉ thêm ghi chú 2 dòng |
| UX-03 | Tái kiểm **`QA-UX-01`** (Chip `"Đến hạn hôm nay"` lọc thật, tách khỏi sắp xếp) | [Runtime] | **PASS** | Dashboard: `33 → 22` mục (100% có nhãn `"Đến hạn ôn"`, `aria-pressed="true"`), đổi sắp xếp A–Z giữ `22`, bỏ chọn trả lại `33` |
| UX-04 | Tái kiểm **`QA-UX-02`** (Trạng thái `"Chờ bổ sung"`, không mặt sau flashcard trống) | [Runtime] | **PASS (luồng chuẩn)** | 2 mục seed + 2 mục tạo mới thiếu nghĩa/cách đúng vào `"Chờ bổ sung"`, không hiện nút Ôn/Đã thuộc, `reviewOne` mở ô sửa, `10/10` flashcard không mặt sau trống. *(Lưu ý: xem `IPV04-UX-01` cho kịch bản sửa trong lúc phiên ôn đang chạy)* |
| UX-05 | Tái kiểm **`QA-UX-03`** (Kiểm hợp lệ & chống trùng lúc chấp nhận gợi ý) | [Runtime] | **PASS** | Tên rỗng bị chặn (`+0`), sửa thành `"to take over"` (chuẩn hoá N3) bị chặn (`+0`), sửa 2 gợi ý thành `"hand over"` rồi duyệt hàng loạt chỉ thêm `1` và toast `"bỏ qua 1"`, thêm vào kho sau khi tạo gợi ý vẫn bị chặn (`+0`), từ chối `"despite of"` không gợi ý lại |
| UX-06 | Tái kiểm **`QA-UX-04`** (Mỗi phiên minh hoạ ID riêng, tóm tắt & lọc phiên tách biệt) | [Runtime] | **PASS** | 2 phiên liên tiếp mang ID khác nhau (`ses-3b`, `ses-3d`), tóm tắt chỉ liệt kê `ses2word` (không lẫn `ses1word`), bộ lọc `"Phiên học"` tách đúng từng phiên (1 mục/phiên) |
| UX-07 | Tái kiểm **`QA-UX-05`** (Luật `"look forward to"`) | [Runtime] | **PASS (theo đánh đổi đã nêu)** | `0/14` báo nhầm với danh từ / cụm danh từ / V-ing; `6/6` bắt đúng động từ nguyên mẫu (`strong`) và động từ lưỡng nghĩa kèm giới từ (`weak`). Xem thêm ghi nhận cạnh ở §4.3 |
| UX-08 | 7 màn hình, băng `"DỮ LIỆU MINH HOẠ"`, không `%` / phán xét năng lực / nhãn kỹ thuật | [Runtime] | **PASS** | Đủ 7 màn qua bản đồ trên cùng; 0 chuỗi cấm (`%`, `bạn yếu`, `band điểm`…) và 0 nhãn kỹ thuật (`V3.8`, `(Q1)`, `PV-LIST`, `bia mộ`, `ruleId`…) |
| UX-09 | Smart Review 6 chế độ (5 dùng thử + 1 concept) & Dashboard chỉ đọc | [Runtime] | **PASS** | Flashcard, Điền từ, Sửa lỗi, Ghép từ (4/4 cặp), Ôn hỗn hợp chạy thật không lỗi console; `"Nghe và đoán từ"` bị `disabled`; web `"Ôn tập thông minh"` có `0` nút bắt đầu hoạt động |
| UX-10 | Công tắc `"Ẩn mọi tính năng AI"` & đối chiếu số đếm Tiến độ | [Runtime] | **PASS** | Bật công tắc ẩn ngay tab `"Gợi ý"` và nút 7 trên bản đồ; tổng chú giải trạng thái (`37`) + nhận xét học tập (`1`) khớp tổng số mục (`38`) |
| UX-11 | Hành vi mạng, Web Storage & kiểm tĩnh bảo mật/quyền riêng tư | [Runtime] + [Static] | **PASS** | `0` request mạng ngoài `file:`/`data:`/`blob:`; `localStorage` không sinh khoá mới (`[] → []`); `0` API mạng, âm thanh/micro, storage, STUDY4 selector trong `proto.js` và phần tiêm V2; câu nhắc nghỉ khớp từng ký tự với V3.6 |
| UX-12 | Responsive (`280 / 400 / 600px` × 6 tab + Lưu nhanh × sáng/tối, desktop `900px`) & cỡ chữ ≥ `11px` | [Runtime] | **FAIL** | Trạng thái mặc định (`adv=false`) và `280/600px`, desktop `900px`, font ≥ `11px` đều đạt; **trượt tại `400px` tab `Kho` khi mở `"Lọc thêm"` (`+26px` tràn ngang cả sáng & tối)** — xem `IPV04-UX-03` |
| UX-13 | Accessibility: bàn phím, ARIA tabs/dialog, trả focus, giảm chuyển động (6 mood), tương phản WCAG AA | [Runtime] | **PASS** | ARIA tabs roving `tabindex` (`→`/`End`/`Home`), `role="dialog"`, `Esc` trả focus về thẻ vừa mở, `0` ID trùng; `prefers-reduced-motion: reduce` và `"Tắt chuyển động"` dừng animation cả 6 mood; `0` lỗi tương phản WCAG AA trên các nút/nhãn đã đo ở 5 màn × sáng/tối |
| UX-14 | Quét `axe-core` tự động trên 38 trạng thái | — | **BLOCKED** | Không có sẵn gói `axe-core` offline trong môi trường VM (không cài thêm dependency vào repo); chỉ đối chiếu tĩnh file kết quả Claude (`docs/phase6/wpux-v2/check-results.json`: ghi `118/118`, `axe-core 4.14.1`, `0` vi phạm) |
| UX-15 | Extension dò phím tắt `prototypes/shortcut-probe/` | [Static] / [Runtime] | **Static PASS / Runtime BLOCKED** | Kiểm tĩnh `manifest.json`, `sw.js`, `popup.js`: 0 permission, 0 host permission, 0 mạng, đủ 3 ứng viên phím. Chạy thực tế Chrome `--load-extension` trong VM bị timeout chờ service worker sau 5s (tương tự `ENV-01`). Kiểm Windows + bộ gõ tiếng Việt: **NOT RUN** (người dùng tự chạy trước WP3) |
| UX-16 | Kiểm thử đối kháng về dữ liệu & trải nghiệm học (`E1a–d`, `E2`, `E3`, `E4`, `E5`) | [Runtime] | **FAIL** | `E3` (dấu nháy/XSS ở tìm kiếm → Lưu nhanh) **PASS**; phát hiện 3 nhóm lỗi thật: `E1a–d` (`IPV04-UX-01`), `E2` (`IPV04-UX-02`), `E4` (`IPV04-UX-04`) |

---

## 4. Bằng chứng thực tế

### 4.1 Checksum & tính toàn vẹn

```text
Baseline V3.6 (local, 5a6c606, 14653aa, ZIP C12, handoff ZIP):
  6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89  english-os-v3.6-animated-lac.html (77,211 bytes)

Phase 5B Closeout (5a6c606 & 14653aa):
  sha256sum -c release/phase5b/SHA256SUMS.txt -> 8/8 OK
  git archive (git 2.56.1) from f145047 == release/phase5b/english-os-phase5b-f145047-source.zip (BYTE_IDENTICAL=YES)
  0fea5387047df1037b469435fff0850373762cf66d9ceece3fdb00bacad8f250  english-os-phase5b-f145047-source.zip (11,820,130 bytes, 317 files)
  sourceTree f145047^{tree} = 3345c2af90b281f6df06ca8d586b045840c8d7f5 (khớp manifest)

WP-UX V1 & V2 (14653aa):
  e65e2eab132d15ed4156f782ba4cacc72bca38af986caafb848cd514fea7c193  prototypes/english-os-phase6-knowledge-prototype.html (khớp 18237b2)
  758c5d785b5df6d830f8ba20ba2be36c508c400fb01cb2360d1a8eaf4e27b49a  prototypes/english-os-phase6-knowledge-prototype-v2.html (186,750 bytes, khớp build-prototype6.mjs)
```

### 4.2 Tóm tắt kết quả chạy bộ kiểm chứng độc lập trên Google Chrome `158.0.8127.36`

- Bộ kiểm chuẩn độc lập (23 kiểm): **22 PASS, 1 FAIL** (`V2-RESPONSIVE-LIGHT-DARK` tại `400px` khi `"Lọc thêm"` mở: `bw = 26`).
- Tổng số request mạng ngoài `file:`/`data:`/`blob:` trong toàn bộ phiên kiểm thử: **0**.
- Lỗi console / `pageerror` trong toàn bộ luồng chuẩn: **0**.
- Kiểm thử an toàn đầu vào (`E3`): tìm kiếm và bấm `＋ Lưu “...”` với `don't`, `"hello"`, `<img src=x onerror="__xss()">` đều truyền đúng nguyên văn vào `#p6-cap-title`, **0 XSS**, **0 lỗi JS**.

### 4.3 Ghi nhận cạnh cho `QA-UX-05` (không đánh dấu FAIL, cung cấp thêm ngữ cảnh cho WP8c)

Kiểm thử thêm 5 câu đối kháng trên `p6.lint(text)`:
- `"I look forward to help from your team."` → `[]` (tốt, `from` không có trong `LF_OBJ`).
- `"I look forward to support for our project."` → `[{word: "support", signal: "weak"}]` (báo mức `"Cần xem kỹ"` dù là cụm danh từ vì `support` ∈ `LF_AMBIG` và `for` ∈ `LF_OBJ`).
- `"I look forward to travel in June."` → `[{word: "travel", signal: "weak"}]` (tương tự với `travel` + `in`).
- `"I look forward to bring you the report."` → `[]` (bị bỏ qua do luật `if (/ing$/.test(w)) continue` trùng hậu tố với `"bring"`).
- `"I look forward to negotiate the deal."` → `[]` (ngoài danh sách `LF_VERBS` — đúng đánh đổi đã tài liệu hoá tại `WPUX_V2_REPORT.md §2`).

---

## 5. Các lỗi mới phát hiện

### `IPV04-UX-01` · P2 — Trạng thái phiên ôn (`S.review`) không kiểm tra lại tính tồn tại/đầy đủ của thẻ khi người dùng xoá hoặc sửa mục ở tab `Kho`

- **Vị trí (trong `14653aa`):** `frontend/prototype6/proto.js` — `tab()` (dòng 862), `reviewHtml()` (dòng 526–546), `matchHtml()` (dòng 558–559), `doDelete()` (dòng 809), `saveEdit()` (dòng 801–806).
- **Cách tái hiện (100% thao tác UI bình thường trên Chrome 158):**
  1. Mở Side panel → tab `Ôn` → bấm bắt đầu `Flashcard` (hoặc `Điền từ còn thiếu` / `Ghép từ và nghĩa`).
  2. Bấm chuyển sang tab `Kho` (lúc này `S.review.active` vẫn giữ `true`).
  3. Mở chi tiết mục đang ở vị trí đầu hàng ôn → thực hiện một trong ba thao tác:
     - **(a) Xoá mục** (khi đang ở `Flashcard` hoặc `Ghép từ`) → chuyển lại tab `Ôn`.
     - **(b) Xoá trống câu ví dụ** (khi đang ở `Điền từ còn thiếu`) → chuyển lại tab `Ôn`.
     - **(c) Xoá trống trường Nghĩa** để mục chuyển sang `Chờ bổ sung` (khi đang ở `Flashcard`) → chuyển lại tab `Ôn` và lật thẻ.
- **Kết quả thực tế (đã chạy thật):**
  - **(a) Flashcard:** `TypeError: Cannot read properties of undefined (reading 'fields') at backOf` → `render()` ném ngoại lệ, tab `Ôn` bị kẹt/hỏng vĩnh viễn cho tới khi tải lại trang.
  - **(a) Match:** `TypeError: Cannot read properties of undefined (reading 'title') at matchHtml` → tab `Ôn` hỏng tương tự.
  - **(b) Cloze:** `TypeError: Cannot read properties of null (reading 'before') at reviewHtml` → tab `Ôn` hỏng tương tự.
  - **(c) Flashcard sau khi xoá nghĩa:** Mục đã chuyển sang `status='incomplete'`, nhưng quay lại `Ôn` vẫn hiển thị thẻ và khi lật lên cho **mặt sau trống (`blank_back=True`)** — khe hở cạnh của `QA-UX-02`.
- **Nguyên nhân:** `S.review.queue` / `S.review.match` lưu mảng `id`, không lọc/cập nhật khi mục bị xoá hoặc sửa, và `reviewHtml()` / `matchHtml()` giả định `byId(q.id)` luôn tồn tại, luôn `complete(it)` và `clozeOf(it)` luôn khác `null`.

### `IPV04-UX-02` · P2 — `"Đánh dấu đã thuộc"` (`statusSet = 'mastered'`) không loại mục khỏi trạng thái `"Đến hạn ôn"` và hàng ôn

- **Vị trí (trong `14653aa`):** `frontend/prototype6/proto.js` — `isDue()` (dòng 175), `pill()` (dòng 192–198), `detailHtml()` (dòng 295), `setStatus()` (dòng 807).
- **Cách tái hiện (đã chạy thật trên Chrome 158):**
  1. Mở một mục đang đến hạn (ví dụ `invoice` ở đầu hàng ôn, hoặc `venue`).
  2. Bấm **"Đánh dấu đã thuộc"** → `it.statusSet = 'mastered'`.
  3. Đóng chi tiết, xem lại thẻ ở tab `Kho`, xem chip `"Đến hạn hôm nay"`, rồi mở tab `Ôn` → `Flashcard`.
- **Kết quả thực tế:**
  - `statusOf(invoice)` = `'mastered'` ("Đã vững"), nhưng `isDue(invoice)` vẫn trả **`true`** vì `isDue` chỉ loại `archived`, `incomplete`, `note` chứ không xử lý `statusSet === 'mastered'` và `setStatus` không đẩy lịch `due` ra xa.
  - Thẻ ngoài danh sách vẫn gắn nhãn **`"Đến hạn ôn"`** (do `pill()` ưu tiên `isDue` trước `STATUS_LABEL[st]`), màn Chi tiết vẫn ghi **`Lần ôn tới: hôm nay`**, và **`invoice` vẫn xuất hiện trong hàng ôn Flashcard (`still_in_flash_queue=True`)**.

### `IPV04-UX-03` · P3 — Tràn ngang `+26px` ở bề rộng side panel `400px` khi mở `"Lọc thêm"`

- **Vị trí (trong `14653aa`):** `frontend/prototype6/proto.css` — `.p6-adv` (dòng 16), `.p6-adv label` / `.p6-adv select` (dòng 103–104).
- **Cách tái hiện (đã chạy thật trên Chrome 158):**
  1. Mở Side panel ở bề rộng mặc định **`400px`**, tab `Kho`.
  2. Bấm chip **`"Lọc thêm"`** (cả chế độ sáng và tối).
- **Kết quả thực tế:**
  - `.p6-fbody` bị tràn ngang **`+26px`** (`scrollWidth - clientWidth = 26`). Phần tử gây tràn là `<select>` (`width = 183px`, `rightOver = 26px`) bên trong lưới 2 cột `.p6-adv` (`minmax(140px, 1fr)`), do `.p6-adv label` là `inline-flex` không co `min-width: 0` / `select` không giới hạn theo chiều rộng cột.
  - Khi `"Lọc thêm"` đóng, hoặc ở `280px` (1 cột) và `600px` (cột rộng), độ tràn là `0px`.

### `IPV04-UX-04` · P3 — Lỗi ranh giới khi kho còn rất ít mục (`< 3` mục) & rò rỉ timer `restTimer` khi đổi tab

- **Vị trí (trong `14653aa`):** `frontend/prototype6/proto.js` — `modeCards()` (dòng 508), `jump('detail')` (dòng 776), `tab()` (dòng 862) vs `finishReview()` (dòng 465).
- **Quan sát thực tế (Chrome 158):**
  1. Khi xoá chỉ còn 1 mục hợp lệ, nút `"Ghép từ và nghĩa"` vẫn được bật (`Bắt đầu · 1 thẻ`, `disabled=False`) thay vì tắt khi `n < 2`; bấm vào chỉ hiện thông báo `"Cần ít nhất 2 mục có nghĩa để ghép"`.
  2. Khi còn `< 3` mục, bấm `"3 Chi tiết"` trên thanh bản đồ prototype ném `pageerror: Cannot read properties of undefined (reading 'id')` do truy cập cứng `S.items[2].id`.
  3. *(Ghi nhận nhẹ — `E5`):* Sau khi ôn xong thẻ cuối, nếu người dùng chuyển sang tab `Kho` trong vòng 1,6 giây (không bấm `"Về kho"`), timer `S.restTimer` không bị huỷ trong `tab()` nên vẫn đổi mood LAC sang `rest` trên tab mới.

---

## 6. Đánh giá ảnh hưởng đến người dùng

| Lỗi / Hạng mục | Tác động ở Prototype V2 | Nguy cơ nếu mang sang Production (Phase 6B/6C) | Mức độ ưu tiên |
|---|---|---|---|
| `IPV04-UX-01` (sập tab Ôn / mặt sau trống khi sửa hoặc xoá thẻ đang ôn) | Trung bình — chỉ xảy ra khi người dùng chuyển tab sang `Kho` giữa phiên ôn để sửa/xoá đúng thẻ đó | **Cao** — trong thực tế (WP4/WP5), một mục đang ôn còn có thể bị xoá/sửa bởi **đồng bộ đa thiết bị** (tombstone hoặc revision mới). Nếu hàng ôn không lọc lại trạng thái hiện hành của mục trước khi render, UI extension thật sẽ crash hoặc mất mượt phiên ôn | **P2** — xử lý bắt buộc trong thiết kế WP5 |
| `IPV04-UX-02` (`Đánh dấu đã thuộc` vẫn bị báo `Đến hạn ôn`) | Trung bình — gây khó hiểu ngay cho người học khi bấm thử nút trong prototype | **Cao** — ảnh hưởng trực tiếp trải nghiệm học tập cốt lõi (WP1/WP5): người học chủ động đánh dấu đã thuộc nhưng vẫn bị nhắc ôn hôm nay và bị đẩy lại vào hàng ôn | **P2** — chốt quy tắc SRS + `statusSet` trước/trong WP5 |
| `IPV04-UX-03` (tràn ngang `+26px` ở `400px` khi mở `"Lọc thêm"`) | Thấp — xuất hiện thanh cuộn ngang nhẹ trong `.p6-fbody` ở bề rộng mặc định `400px` | Trung bình — `400px` là bề rộng phổ biến của Chrome Side Panel; nên tránh lặp lại quy tắc CSS `.p6-adv` khi làm WP3 | **P3** — lưu ý cho WP3 |
| `IPV04-UX-04` (ranh giới ít mục & `restTimer`) | Thấp — ít gặp với bộ seed 33 mục | Thấp–Trung bình — người dùng mới trong WP3/WP5 thường chỉ có 0–1 mục ban đầu; cần điều kiện `n >= 2` cho chế độ ghép và dọn timer khi đổi tab | **P3** — lưu ý cho WP5 |
| Phase 5B Closeout (`5a6c606`) | Không có lỗi mới phát hiện | Không ảnh hưởng thêm; các mục tồn cũ (`QA-03/04/05`, Closeout `C2/C3/C4/C7/C9/C11`) vẫn giữ nguyên trạng thái đã ghi ở IPV-02/03 và `PHASE5B_CLOSEOUT_CHECKLIST.md` | Theo dõi |

---

## 7. Xác nhận không thay đổi mã nguồn production

Kiểm chứng trực tiếp trên workspace `/home/antigravity/khanh3m/english-os`:
- **Nhánh làm việc:** `backup/ipv-04-validation` (tách từ `codex/independent-support` tại `23e9f02d397717570a4425b66882f899df80cec8`).
- **Không sửa bất kỳ file nào có sẵn trong repository:** không chỉnh sửa mã production, không sửa baseline V3.6, không sửa migration/DB/extension, không sửa QA Toolkit hay tài liệu của Codex/Claude.
- **Tệp duy nhất được thêm trên nhánh `backup/ipv-04-validation`:** `ANTIGRAVITY-IPV-04-REPORT.md`.
- **Không** commit lên nhánh Claude Code hoặc Codex, **không** merge, **không** force push, **không** tạo PR, **không** thao tác Supabase Cloud.
- Các snapshot tạm (`snap-5b`, `snap-wpux`) và script chạy thử chỉ nằm trong thư mục scratch ngoài repo và không được đưa vào git.

---

## 8. Đề xuất bàn giao cho Claude Code và Codex

### 8.1 Bàn giao cho Claude Code (khi mở khoá WP1–WP5, không cần mở lại vòng WP-UX V3 nếu PO đã chấp nhận V2)
1. **Trong thiết kế & triển khai WP5 (Smart Review / SRS):**
   - **Phòng tránh `IPV04-UX-01`:** Luôn đối chiếu mục hiện tại với kho hiện hành (kiểm tra tồn tại, chưa bị tombstone/archived, và đạt `complete(it)` / `clozeOf(it) != null`) trước khi render từng bước ôn; nếu mục không còn hợp lệ thì tự động bỏ qua sang thẻ kế tiếp hoặc kết thúc gọn gàng thay vì truy cập trực tiếp `byId(id)`.
   - **Chốt hành vi `IPV04-UX-02`:** Xác định rõ ngữ nghĩa của **"Đánh dấu đã thuộc"** đối với `isDue()` và lịch SRS (ví dụ: loại khỏi `isDue` trừ khi người dùng bỏ đánh dấu, hoặc đặt lịch ôn giãn dài theo quy tắc SRS được PO duyệt), đảm bảo nhất quán giữa nhãn trên thẻ, chi tiết và hàng ôn.
   - **Ranh giới ít mục (`IPV04-UX-04`):** Khoá nút `"Ghép từ và nghĩa"` khi số mục hợp lệ `< 2`; huỷ `restTimer` khi rời màn ôn.
2. **Trong WP3 (Search & Filter ở Side Panel):**
   - **Phòng tránh `IPV04-UX-03`:** Đặt `min-width: 0` cho cột grid `.p6-adv` và `width: 100%; max-width: 100%` cho `<select>` bên trong để không tràn ngang ở bề rộng `400px` khi mở `"Lọc thêm"`.
3. **Trong WP8c (bộ luật gợi ý E0):**
   - Cân nhắc tinh chỉnh `lookForwardHits` cho 2 nhóm cạnh đã ghi nhận ở §4.3 (`LF_AMBIG + for/in` dễ gặp ở cụm danh từ và động từ tận cùng `-ing` như `bring`).
4. **Cập nhật nhỏ tài liệu khi tiện:** Đồng bộ dòng `"Phase 6: chưa bắt đầu"` trong `CLAUDE.md` ở nhánh Phase 6 tiếp theo cho khớp thực tế.

### 8.2 Bàn giao cho Codex (khi tiếp tục QA độc lập)
1. Khi có môi trường hỗ trợ `axe-core`, tái chạy độc lập phép kiểm `axe-core` (38 trạng thái) trên `14653aa` để đóng mục **BLOCKED** `UX-14`.
2. Đưa 3 kịch bản kiểm thử mới (`IPV04-UX-01`: xoá/sửa thẻ đang ôn giữa chừng; `IPV04-UX-02`: `Đánh dấu đã thuộc` trên thẻ đang đến hạn; `IPV04-UX-03`: mở `"Lọc thêm"` ở `400px`) vào ma trận kiểm tra độc lập cho **WP3** và **WP5**.
3. Các lỗi tồn cũ từ IPV-02/03 (`QA-03` P2, `QA-04` P3, `QA-05` P3) không thay đổi trong phạm vi IPV-04 bổ sung và vẫn giữ nguyên trạng thái `OPEN`.
4. Kiểm tra phím tắt `prototypes/shortcut-probe/` trên Windows thật + bộ gõ tiếng Việt (`docs/phase6/WPUX_SHORTCUT_TEST_SHEET.md`) vẫn cần người dùng thực hiện trước **WP3**.
