# Phase 6B — WP3: Quick Capture, trang chi tiết, tìm & lọc kho — Báo cáo (Track A)

| | |
|---|---|
| Nhánh | `feature/phase6b-wp2-wp3` (Track A), tiếp sau WP2 (`0351516`) |
| Trạng thái | **Hoàn thành ở mức local.** Chưa tích hợp chính thức (chờ WP1.2 được nghiệm thu và PO duyệt). Không deploy, không migration, không PR |
| Phiên bản | extension giữ **0.4.0**, schema **1.3.0**, IndexedDB **v3** — `DATA_SCHEMA.json` không đổi (SHA-256 `556151cc…8670`, chạy `npm run schema` rồi so `git diff`: không khác). DB/backend không đổi |
| Contract | C-01 (không đổi schema bản ghi), C-06 (mã lỗi mới `invalid_status` có thông điệp tiếng Việt), **C-08** (`settings.hideAiFeatures`), **C-09** (thông điệp `KNOWLEDGE_SET_STATUS`), C-12 (xoá: hộp xác nhận nêu phạm vi; lan truyền thuộc WP4) — `docs/phase6/PHASE6B_PARALLEL_PLAN.md` |
| Dữ liệu | Chỉ dữ liệu **tổng hợp**. Trang STUDY4 trong E2E là mock fixture. Không đọc gì từ trang STUDY4 cho Quick Capture |

## 1. Đã làm gì (UX §2.1–2.3, 2.6, 2.9, 3, 3.1; Acceptance K1, K2, K5, K13, K14)

| Yêu cầu | Kết quả |
|---|---|
| **Quick Capture** (UX §2.2, K2) | Nút **"＋ Lưu nhanh"** ở header (mọi tab; ≤ 360 px chỉ còn "＋", nhãn truy cập giữ nguyên) và trong thẻ Kho. Form một màn hình: Thuật ngữ (con trỏ đặt sẵn), chip **9 nhóm** (+ ô "Đây là một cách nói khác (paraphrase)" trong nhóm Từ vựng), Từ loại / nghĩa (senseKey), Nghĩa / ghi chú, **Ví dụ của bạn** → `context {text, authoredBy:'user', sourceKind:'own_sentence'}` kèm nhắc "Đừng chép câu hỏi, đáp án hay transcript nhé — câu của bạn là tốt nhất.", công tắc **"Gắn vào phiên đang học"** (chỉ hiện khi tab có phiên đề; mặc định bật). **Enter = Lưu** (ô ví dụ: Ctrl/⌘+Enter). Kiểm trùng WP2 trước khi lưu (trùng → "Mở để bổ sung"; cùng thuật ngữ chưa ghi nghĩa → hỏi). Mở → gõ → Enter = **3 thao tác** (E2E đếm) |
| Đoán loại | `KnowledgeSearch.guessType` — quy tắc đơn giản trên **chính chữ người dùng gõ** (particle → Phrasal verb, sb/sth → Idiom/Phrasal verb, 2–3 từ → Collocation, 1 từ → Từ vựng). Chỉ là gợi ý: bấm chip khác thì không đoán nữa. Tắt khi bật "Ẩn mọi tính năng AI và gợi ý" |
| Mục thiếu nghĩa | Lưu được, hiển thị **"Chờ bổ sung"** (dẫn xuất `KM.reviewReadiness`, không vào hàng ôn) |
| **Form đầy đủ 10 loại** (K1) | Thêm trường cho `phrasalVerb` (term, meaningVi, example), `idiom` (term, meaningVi, example), `insight` (content); chọn loại theo `C.KnowledgeTypes`. **Sửa lỗi cũ:** form trước đây không gửi `tags` → sửa một mục làm **mất thẻ**; nay có ô "Thẻ" và giữ thẻ khi sửa |
| **Trang chi tiết** (UX §2.3) | Bấm tiêu đề → thẻ chi tiết: loại, trạng thái, nguồn (✍️/🔧/📥), các trường, "Chờ bổ sung: thiếu …", **Ví dụ của bạn**, ghi chú, thẻ, **Các nghĩa khác của từ này** (cùng `termKey`), **Nguồn gốc** (tạo ngày, cách tạo, từ phiên/đề — không có %), **Học tập** (trạng thái, mức, lần ôn gần nhất, lần ôn tới), **Liên quan** (cùng thẻ / cùng phiên; "có thể liên quan" = gần trùng chính tả, ẩn khi bật ẩn gợi ý). Nút: Sửa, **Đánh dấu đã thuộc**, **Lưu trữ / Bỏ lưu trữ**, Xoá |
| Đặt trạng thái | Thông điệp mới **`KNOWLEDGE_SET_STATUS`** (khối Track A ở constants + service worker; chỉ từ trang extension; chỉ nhận `mastered` / `archived` / `null`) → `tracker.setLearningStatus` = **một mục nhật ký `status_set` chỉ-thêm** (không sửa trực tiếp bản ghi), `exclusive`, `scheduleSync` |
| Xoá (C-12) | Hộp xác nhận nêu **phạm vi**: chưa bật đồng bộ kiến thức → "trên máy này"; đã đăng nhập + bật → thêm "cũng sẽ bị xoá trên máy chủ và ở các thiết bị khác khi chúng đồng bộ". Luôn nói "Không tự khôi phục". Lan truyền xoá thực tế thuộc WP4. Câu chữ này khớp quyết định PO Q1 (2026-12-20) "thiết bị khác tự xoá theo" — không cần đổi mã WP3 |
| **Tìm** (K5) | `knowledgeSearch.js` (mới, chạy cục bộ, không mạng): không phân biệt hoa thường, **bỏ dấu** (NFD + đ→d), **tiền tố từng từ**; trên tiêu đề, senseKey, mọi trường, ghi chú, thẻ, ví dụ của bạn. Chỉ mục đệm theo `(knowledgeId, updatedAt)` |
| **Lọc** (UX §2.1) | Chip **9 nhóm có số đếm**, **lọc nhanh** (Đến hạn hôm nay / Mới tuần này / Lỗi sai của tôi, có số đếm), **sắp xếp** (Mới nhất / Đến hạn trước / A–Z / Mức thấp nhất), **Lọc nâng cao** (trạng thái 7 nhãn, mức từ–đến, nguồn, thẻ, đề, khoảng ngày tạo), "Xoá bộ lọc". Danh sách tối đa 200 thẻ, có câu nhắc thu hẹp |
| Nhớ bộ lọc | `chrome.storage.local["knowledgeFilter"]` — **chỉ** nhóm, trạng thái, mức, nguồn, lọc nhanh, sắp xếp. **Không** nhớ từ khoá, thẻ, đề, khoảng ngày (có thể là nội dung cá nhân). Khoá bị xoá cùng "Xoá dữ liệu cục bộ" (`clearAll` xoá mọi khoá khác ngoài settings). Không dùng `localStorage` (test bảo mật tĩnh cấm) |
| **Ẩn mọi tính năng AI và gợi ý** (C-08, K13) | `settings.hideAiFeatures` (boolean, mặc định `false`, khoá cấp gốc `DEFAULT_SETTINGS` — không thuộc `features`, không đổi DATA_SCHEMA). Công tắc ở Cài đặt › Kho kiến thức. Khi bật: `<html data-hide-ai>` + CSS ẩn mọi `[data-ai-feature]` (ghi chú đoán loại, công tắc "Giải thích lỗi sai bằng AI", gợi ý "có thể liên quan"), không đoán loại, toast sau khi lưu không nêu "có thể liên quan". Nhãn 🔧 nguồn gốc **vẫn hiện** |
| **Phím tắt** (UX §3.1, K14) | Manifest thêm `commands["quick-capture"]` **không có `suggested_key`** (chưa kiểm xung đột phím trên máy thật → theo K14 không đặt). Người dùng tự gán tại `chrome://extensions/shortcuts`. SW: `chrome.commands.onCommand` → mở side panel của tab + cờ `storage.session` (`C.QUICK_CAPTURE_FLAG`); side panel đọc cờ (≤ 15 giây) rồi mở Lưu nhanh. Không đổi `key`, `version`, quyền |
| Trạng thái rỗng / đang tải | "Đang tải kho kiến thức…" (phân biệt với kho trống), kho trống có hướng dẫn, không khớp có nút "Xoá bộ lọc và từ khoá" |
| Vẽ lại không cướp con trỏ | `renderKnowledge` ghi nhớ ô đang gõ (id + vị trí chọn) và trả lại sau khi vẽ (lỗi phát hiện bởi E2E: kho tải xong làm mất focus ô Thuật ngữ) |
| A11y | `aria-label` tiếng Việt, chip `aria-pressed`, nút lọc nâng cao `aria-expanded`/`aria-controls`, `role="status"` cho số đếm. Chế độ tối: nền nút đang chọn `#2f5fc4` để chữ trắng đạt tương phản (axe phát hiện `color-contrast` ở lần chạy đầu) |

**Không làm (ngoài phạm vi / để sau):** `settings.sessionSummaryNotice` (C-08 giao WP3) — gắn với thông báo tổng kết phiên, chưa có màn hình
dùng; đề xuất chuyển sang WP6 (ghi vào nhật ký contract khi tích hợp). Đo K2 "trung vị ≤ 10 giây trên 10 lần đo của người dùng" cần người
dùng thật — **chưa đo**.

## 2. Thay đổi mã (chỉ vùng Track A sở hữu + khối đánh dấu ở file dùng chung)

| File | Thay đổi |
|---|---|
| `extension/src/sidepanel/knowledgeSearch.js` | **Mới** — `fold`, `words`, `matchesQuery`, `normalizeFilter`, `activeCount`, `apply`, `facets`, `guessType` (hàm thuần) |
| `extension/src/sidepanel/sidepanel.js` | Bộ lọc/sắp xếp/lọc nhanh, Quick Capture, trang chi tiết, xoá nêu phạm vi, K_FIELDS 10 loại + thẻ, công tắc ẩn gợi ý, giữ con trỏ khi vẽ lại, cờ phím tắt. **Không** chạm `renderData()` / `cloudCard()` / `conflictsCard()` (Track B) |
| `extension/src/sidepanel/sidepanel.html` / `sidepanel.css` | Nút `#qcBtn` ở header; nạp `knowledgeSearch.js`; khối CSS "WP3 (Track A)" |
| `extension/src/shared/constants.js` | Khối Track A: `Msg.KNOWLEDGE_SET_STATUS`; `QUICK_CAPTURE_FLAG`; `DEFAULT_SETTINGS.hideAiFeatures: false` |
| `extension/src/background/service-worker.js` | Khối `// ── WP3 (Track A)`: `KNOWLEDGE_SET_STATUS`; `chrome.commands.onCommand` (có kiểm `chrome.commands` tồn tại) |
| `extension/manifest.json` | Chỉ khối `commands` (không `suggested_key`) |
| `tests/unit/wp3Search.test.js` (5), `tests/dom/wp3Router.test.js` (1), `tests/e2e/wp3Knowledge.e2e.test.js` (6) | **Mới** |
| `docs/screenshots/wp3/kho-280.png`, `kho-600.png` | **Mới**. Các ảnh `docs/screenshots/*` khác được E2E sinh lại vì header có thêm nút "＋ Lưu nhanh" (thay đổi UI có chủ ý) |

## 3. Kiểm thử (đã chạy thật, 2026-12-20, worktree Track A)

| Bộ | Kết quả | Ghi chú |
|---|---|---|
| Extension toàn bộ (`npm test`, `AXE_CORE` trỏ tới axe-core trong scratch) | **360/360** = 284 unit + 28 DOM + 48 E2E, **0 skip** | Trước WP3: 348. Log: scratchpad `evidence/tracka-wp3-full.log` |
| `wp3Search` (unit) | 5/5 | S1 bỏ dấu/tiền tố; S2 lọc + sắp xếp; S3 bộ lọc hỏng được chuẩn hoá; S4 đoán loại; **K5**: 1.000 mục — lần chạy cuối: lần đầu **12.8 ms**, đã đệm **15.4 ms** (lần trước 9.1 / 10.9 ms) — đều < 100 ms; Node trong container dev. Ở cỡ 1.000 mục bộ đệm không cho khác biệt đo được (dao động đo lớn hơn), nên không tuyên bố đệm nhanh hơn |
| `wp3Router` (DOM) | 1/1 | Từ content script → `extension_only`, không ghi nhật ký; giá trị lạ → `invalid_status`; id lạ → `unknown_knowledge`; từ trang extension → đúng 3 mục `status_set` (mastered, archived, null) |
| `wp3Knowledge` (E2E, Chromium thật) | 6/6 | E1 Quick Capture 3 thao tác + đoán loại + ví dụ + gắn phiên + chặn trùng; E2 tìm "dia ch" khớp "địa chỉ", chip đếm, lọc nhanh/nâng cao, nhớ bộ lọc không nhớ từ khoá; E3 chi tiết + đã thuộc/lưu trữ/bỏ lưu trữ + xoá nêu phạm vi (huỷ → không xoá); E4 K13 (đối chứng bật lại); E5 280/400/600 px không tràn ngang; **E6 axe 0 vi phạm WCAG 2.1 A/AA, sáng và tối** |
| Hồi quy WP2 / tab / hardening | đạt (trong 360) | Giữ selector cũ (`#k-search`, `+ Thêm`, `#k-save`, `.card .view input`, nút "Gộp…") |
| `npm run schema` | `DATA_SCHEMA.json` không đổi | C-01 |
| V3.6 | SHA-256 `6f6f8724…ae89` không đổi | |

E6 cần biến `AXE_CORE`; nếu thiếu, test **skip** (không tính đạt) và báo "kiểm axe CHƯA chạy". axe-core không được thêm vào `package.json`.

## 4. Chưa kiểm / cần người dùng

| Mục | Trạng thái |
|---|---|
| K2 thời gian (trung vị ≤ 10 giây, 10 lần đo) | Chưa đo — cần người dùng |
| K14 phím tắt trên máy thật (ma trận UX §3.1, xung đột phím) | **Chưa kiểm**; vì vậy không đặt `suggested_key`. `chrome.commands` chỉ kiểm tĩnh (không có test E2E bấm phím: Playwright không phát được lệnh extension) |
| STUDY4 thật | Không dùng. Chỉ fixture mock |
| Tích hợp **chính thức** với Track B | Chưa — chờ WP1.2 nghiệm thu + PO duyệt |

## 5. Thử tích hợp local A + B (2026-12-20, KHÔNG push, không phải tích hợp chính thức)

Nhánh tạm **chỉ trên máy** `local/trial-6b-ab` (worktree `english-os-wt/trial-ab`) = `feature/phase6b-wp4` (`71acc63`) merge
`feature/phase6b-wp2-wp3` (`f4d1a77`) → `2ea0d7f`.

| Hạng mục | Kết quả |
|---|---|
| Xung đột | **1**, đúng điểm dự kiến: `lac-copilot/CHANGELOG.md` (hai tiểu mục kề nhau) → giữ cả hai. `sidepanel.js`, `constants.js`, `service-worker.js`, `sessionTracker.js` tự merge sạch (khối riêng mỗi track) |
| `npm run schema` | DATA_SCHEMA không đổi |
| Extension (`npm test`, có `AXE_CORE`) | **371/371** = 293 unit + 29 DOM + 49 E2E, 0 skip (= 360 của A + 11 riêng của B) |
| Backend (stack 13 migration / DB 0.3.2, gồm EXT/FE chạy mã extension tích hợp + Chromium) | **80/80**; `edge:smoke` **ok** |
| Central DB | A không đổi DB → kết quả của B giữ nguyên (391 pgTAP + 78 Node, chạy ở Track B); không chạy lại trên bản thử |
| V3.6 | SHA-256 không đổi |

Kết luận: hai luồng ghép được mà không cần sửa mã. Khi PO duyệt tích hợp chính thức: lặp lại merge này trên nhánh tích hợp được chỉ
định, chạy lại toàn bộ regression (gồm central-db), cập nhật CLAUDE.md (số test, trạng thái) — Track không tự sửa CLAUDE.md.
