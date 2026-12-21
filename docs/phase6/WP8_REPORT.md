# Phase 6C / WP8 — Dashboard V3.8 Connected (báo cáo phát triển)

> **WP8 — Development Complete (Local) — Independent QA Pending.**
> Nhánh `feature/phase6c-wp8-dashboard-v38` (tách từ `feature/phase6c-wp6-session-summary` @ `944fec8`). Chỉ stack cục bộ, chỉ dữ liệu
> tổng hợp. **Không** truy cập Supabase remote, **không** G1/G2/G3, **không** migration mới, **không** đổi 0011–0014, **không** đổi secrets,
> **không** chạy mô hình AI. V3.6 (SHA `6f6f8724…ae89`) và V3.7 Connected (SHA `e0b50920…eaf5`) **không đổi**.
> Đồng bộ từ xa cho người dùng thật **chưa** hoạt động; dashboard đọc từ backend `eos-api` chạy cục bộ.

## 1. Kết quả theo hạng mục

| Hạng mục | Kết quả | Vị trí |
|---|---|---|
| WP8.2 API | `GET /v1/knowledge/progress`, `GET /v1/knowledge/due` — chỉ đọc, auth bắt buộc, RLS, phân trang keyset, loại testData, 503 khi DB < 0.3.3. **Không migration.** | `backend/supabase/functions/_shared/eos/knowledgeProgress.js`, `routes.js`; `docs/phase5/OPENAPI.json` (34 route) |
| WP8.1 Kho tri thức | Danh sách thẻ theo nhóm, tìm không dấu, lọc loại/trạng thái, sắp xếp, "+N nghĩa khác", chi tiết dạng hộp thoại (chỉ xem), tải theo lô 2 000 mục | `frontend/src/v38.js` (`v38Bank*`, `v38Detail`) |
| WP8.3 Ôn tập thông minh | 6 chỉ số từ API, danh sách đến hạn/quá hạn, cần củng cố, lịch 7 ngày, lịch sử 6 tuần (biểu đồ + bảng), giải thích SRS v2 / 24 giờ, hướng dẫn mở LAC Copilot. **Không có ôn tương tác, không nút chấm.** | `v38Review*` |
| WP8.4 Lịch sử học | Thời gian hôm nay/tuần/tháng, danh sách phiên (bắt đầu · kết thúc, trạng thái, thời lượng, kết quả, kiến thức theo phiên), phân tích khác biệt với tổng kết trong extension | `v38History*` |
| WP8.5 Hôm nay + phân loại widget | Ô "Tổng quan hôm nay" thật (cần ôn, mới, số mục, thời gian); mọi khối V3.6 có nhãn nguồn: **Dữ liệu thật / Chưa đủ dữ liệu / Concept / Dữ liệu minh hoạ**; Tiến độ kho không có % năng lực, không dự đoán TOEIC | `v38HomeEnhance`, `v38Progress*` — bảng §3 |
| WP8.6 Animated LAC | Giữ mascot V3.6; LAC nói theo số đến hạn, không chuỗi ngày, không thúc ép ("không cần vội"); **câu nhắc nghỉ V3.6 giữ nguyên văn** (test FE8-1/FE8-3 kiểm) | `v38LacSay` |
| WP8.7 IDA-07 | 001, 002, 004 sửa trong lớp V3.8; 003 sửa phần thuộc V3.8 (guard `isContentEditable`; V3.8 không dùng SRS của prototype). Trạng thái **FIXED_LOCAL**, không tự đánh dấu CLOSED | `build-v38.mjs`, `v38.js`; `WP8_FINDING_REGISTRY.md` |
| Bản dựng | `english-os-v3.8-connected-lac.html` = V3.6 + thay thế liệt kê + `connected.*` + `v38.*`; đảo ngược ra đúng từng byte V3.6 (FE8-1) | `frontend/build-v38.mjs` |
| Bản demo độc lập | `docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html` — 19 mục tổng hợp, **không gọi mạng**, nhãn "BẢN DEMO · DỮ LIỆU MINH HOẠ" mọi trang, mọi lệnh ghi bị từ chối | `frontend/src/v38-demo.js`, `build-v38.mjs --demo` |
| Máy chủ tĩnh | `/v3.8`, `/english-os-v3.8-connected-lac.html`, `/v3.8-demo` (CSP như V3.7); `/` vẫn là V3.7 | `backend/scripts/serve-frontend.mjs` |

## 2. WP8.2 — API

### 2.1 Thiết kế (không migration)
- Dùng lại bảng 0011 và hai hàm đã cấp `EXECUTE` cho `authenticated`: `eos.knowledge_srs_replay(uuid)` (SECURITY DEFINER, lọc
  `auth.uid()`, phát lại bằng `eos.srs_replay` = SRS v2 của 0014, bỏ lượt ôn `test_data` khi mục thật) và `eos.knowledge_review_readiness`.
- `eos.to_client_review_entry` **không** gọi được dưới `authenticated` (nó dùng `eos.ts_ms` chưa được cấp). Không đổi quyền vì 0011–0014
  đang kiểm toán — ghi nhận là thông tin cho Antigravity (WP8-F05).
- Truy vấn chạy trong giao dịch người dùng (`SET LOCAL ROLE authenticated` + claims) như mọi route khác; mọi CTE lọc thêm
  `user_id = auth.uid()`. Không service-role.
- Phân nhóm **giống hệt** `ReviewEngine` của extension (`eligibility / itemState / classify / progress`). Khác duy nhất: "hôm nay" theo
  **múi giờ hồ sơ** (`eos.profiles.timezone`, mặc định UTC) thay vì giờ máy. Có test so khớp với mã `reviewEngine.js` thật (P3).
- `items AS MATERIALIZED`: mỗi mục phát lại nhật ký đúng một lần (không có nó Postgres nhân bản biểu thức → chậm ~15×).
- `minDb: '0.3.3'` → DB thấp hơn trả 503 `db_version_unsupported` (`Retry-After`), giao diện báo "máy chủ chưa cập nhật".

### 2.2 Hợp đồng
- `GET /v1/knowledge/progress` → `{ generatedAt, timezone, today, dayStart, srsAlgorithmVersion, testDataExcluded, totals{knowledge,
  eligible, testData}, counts{overdue, dueToday, due, new, consolidate, mastered, upcoming}, excluded{archived, note, incomplete},
  status{new, learning, reviewing, mastered, archived, incomplete, note}, reviewsToday, itemsToday, weeks[6], activeWeeks, totalReviews,
  trendReady, trend|null, upcoming[7], byGroup[8], clockAnomalies, thresholds, notes }`.
- `GET /v1/knowledge/due?group=<due|overdue|dueToday|new|consolidate|mastered|upcoming|incomplete|note|archived|all>&limit=1..200&after=<cursor>`
  → `{ items[…], hasMore, nextCursor, group, total, timezone, today, srsAlgorithmVersion, testDataExcluded, generatedAt }`; mỗi mục có
  `knowledgeId, type, title, senseKey, group, dueAt, reviewCount, lastReviewedAt, lastGrade, clockAnomaly…`. Con trỏ `"<sortKey>|<uuid>"`
  (keyset `(sort_ms, knowledge_id)`), sai định dạng → 400 `after`.
- Chi tiết đầy đủ trong `docs/phase5/OPENAPI.json` (tag `knowledge`).

### 2.3 Hiệu năng (đo thật trên stack cục bộ, dữ liệu tổng hợp)
| Kích thước | `progress` | `due` (limit 200) | Ghi chú |
|---|---|---|---|
| 600 mục + 1 200 lượt ôn (P6) | ~133 ms SQL trực tiếp (trước MATERIALIZED: 2 312 ms) | phân trang 200/trang | test tự động |
| 5 000 mục (probe thủ công, `backend/.local/`, không commit) | ~1,2 s qua API | ~0,9–1,4 s/trang | tuyến tính; ước ~5 s ở 20 000 mục, dưới `statement_timeout` 15 s |

Mỗi trang `/due` tính lại toàn bộ trạng thái (không có bảng cache) — xem `WP8_KNOWN_LIMITATIONS.md` §2. Tối ưu thật cần bảng/hàm mới
(migration) → **chưa làm, cần PO quyết** (không thay đổi gói G1 đang kiểm toán).

## 3. WP8.5 — Phân loại widget (Connected Mode, đã đăng nhập)

| Trang / khối | Loại | Nguồn |
|---|---|---|
| Hôm nay · Tổng quan hôm nay (cần ôn, mới, số mục, thời gian hôm nay) | (1) Dữ liệu thật | `/v1/knowledge/progress`, `/v1/analytics/daily`; thời gian chưa có → "—" + "chưa có dữ liệu" (2) |
| Hôm nay · lời chào "Hello, …" | (1) | `/v1/me` `profile.displayName`; không có → "bạn" (UX-OBS-1: bỏ tên mẫu cố định) |
| Hôm nay · Hành trình hôm nay | Trên trình duyệt (cục bộ, thủ công) | checklist V3.6 lưu `localStorage`; không phải dữ liệu học |
| Hôm nay · Daily Discovery | (4) Dữ liệu minh hoạ · nguồn mẫu | chủ đề mẫu V3.6; tự động hoá thuộc Phase 08 — **không triển khai** |
| Hôm nay · Góc nghỉ nhỏ | giữ nguyên V3.6 | câu nhắc nghỉ nguyên văn |
| Hôm nay · Play Corner | (4) từ mẫu | |
| Kho tri thức | (1) / (2) khi kho trống | `/v1/knowledge`, `/v1/knowledge/due?group=all` |
| Ôn tập thông minh: chỉ số, đến hạn, củng cố | (1) | `/v1/knowledge/progress`, `/due?group=due`, `/due?group=consolidate` |
| Ôn tập · Lịch 7 ngày / Lịch sử 6 tuần | (1), (2) khi tổng = 0 | `progress.upcoming`, `progress.weeks`; nhận xét xu hướng chỉ khi ≥ 3 tuần và ≥ 20 lượt |
| Tiến độ kho: số mục, trạng thái học, theo nhóm, thời gian | (1) / (2) | `progress`, `/v1/analytics/daily`, `/weekly` |
| Tiến độ · Năng lực theo kỹ năng | (3) Concept | không có số; nút mở bảng mẫu V3.6 có nhãn minh hoạ |
| Lịch sử học | (1) / (2) | `/v1/analytics/daily|weekly|monthly`, `/v1/sessions`, `/v1/results`, kho |
| Daily Discovery, Góc giải trí, STUDY4 Copilot (mô phỏng) | (4) — banner "DỮ LIỆU MINH HOẠ" | prototype V3.6 |
| Trò chuyện với LAC | (3) Concept — banner "chưa kết nối mô hình AI nào" | |
| Kho/Ôn tập/Tiến độ khi người dùng chủ động bấm "Xem bản mẫu V3.6" | (4) — banner + nút "← Về dữ liệu của bạn" | |

Khi **chưa đăng nhập / chưa kết nối**: Kho, Ôn tập, Tiến độ, Lịch sử hiện thẻ "Chưa đăng nhập" (không hiện số mẫu thay cho dữ liệu thật);
trang Hôm nay giữ số mẫu V3.6 kèm nhãn "Dữ liệu minh hoạ". Test FE8-2 khẳng định trang Connected đã đăng nhập không có nhãn minh hoạ ở
các trang dữ liệu thật.

## 4. WP8.4 — Tổng kết phiên: local (WP6) và cloud (V3.8)

| Thông tin | Extension (WP6, `SessionSummary`) | V3.8 (máy chủ) | Lý do khác |
|---|---|---|---|
| Phiên, bắt đầu/kết thúc, trạng thái | IndexedDB | `/v1/sessions` (cần đồng ý "đồng bộ hoạt động") | không đồng ý → không có trên máy chủ |
| Thời gian | `TimeStats` từ phiên | `visibleMs`, `timeIsEstimate` của phiên; tổng ngày/tuần/tháng từ analytics | cùng nguồn đã đồng bộ |
| Kết quả đúng/sai/bỏ qua | `resultOf` (collected → manual) | `/v1/results` — **cùng quy tắc** (`v38Result`): số nguyên ≥ 0, đúng+sai+bỏ qua ≤ tổng; sai → không hiện | |
| Kiến thức theo phiên | mọi mục có `source.sessionId`, gồm mục chưa đồng bộ | chỉ mục đã đồng bộ (cần đồng ý "đồng bộ kiến thức"), không testData | đồng ý riêng |
| Lỗi sai tự ghi, thông báo đã xem, "Ôn ngay các mục này" | có | **không** (không có trên máy chủ / web chỉ đọc) | ghi từ web thuộc WP9 |
| Gợi ý "Có thể ôn: N mục mới" | có | không (trang Ôn tập có số tổng) | |

Trang Lịch sử nêu rõ khác biệt này cho người dùng; không suy diễn hay bù số.

## 5. An toàn dữ liệu và quyền riêng tư
- Dashboard chỉ gọi `GET` (FE8-2 chặn và đếm mọi yêu cầu khác: 0). Trang Tài khoản kế thừa V3.7 vẫn có thao tác của Phase 5 (đăng nhập,
  đồng ý, xoá dữ liệu) — **không** thuộc dashboard, không đổi.
- Không có câu hỏi/đáp án/transcript STUDY4 trong API hay giao diện. Không gọi API STUDY4. Không đọc cookie/token ngoài phiên ENGLISH OS
  của chính trang (V3.7 EOSC).
- Mọi chuỗi từ máy chủ đi qua `esc()`; test chèn tiêu đề dạng `<img onerror>` và kiểm hiển thị dạng chữ.
- Bản demo không có cấu hình máy chủ, không gọi mạng (FE8-6 đếm yêu cầu: 0), dữ liệu là tiếng Anh tổng hợp tự soạn.

## 6. Thay đổi giao diện so với V3.6 (bám V3.6 + WP-UX V2, không thiết kế lại)
- Thêm mục điều hướng "Lịch sử học"; "STUDY4 Copilot (mô phỏng)"; dòng phiên bản "V3.8 Connected".
- Nhãn nguồn dữ liệu (pill) ở mọi khối; trạng thái loading / trống / lỗi / ngoại tuyến / hết phiên / DB chưa nâng cấp / chưa đăng nhập.
- Biểu đồ cột mảnh, nhãn giá trị trực tiếp, có "Xem dạng bảng"; màu theo palette V3.6 (xanh lục) cho một chuỗi.
- A11y: nhãn cho ô nhập kế thừa V3.6 (trang Trò chuyện), tương phản `.warn`/`.eosc-live`/nút chính trong sáng/tối, hộp thoại có bẫy focus
  và trả focus, `prefers-reduced-motion` tắt spinner/hoạt ảnh. axe: 0 vi phạm trên 5 trang Connected × sáng/tối và mọi trang bản demo.
- Responsive 390 / 768 px không tràn ngang.

## 7. Commit
| Commit | Nội dung |
|---|---|
| `922a66d` | WP8.2 API + test P1–P7 + OpenAPI |
| `aa5ab88` | V3.8 Connected + bản demo + máy chủ tĩnh |
| `733d089` | test FE8-1…7, hết phiên, a11y/responsive, ảnh |
| `6b75848` | nhãn "Cần ôn hôm nay" khớp trang Ôn tập |
| `4906064` | axe trong FE8 chờ CSS transition kết thúc (WP8-F08); chụp lại ảnh |
| (commit tài liệu) | 5 tài liệu WP8, bằng chứng, CLAUDE.md, CHANGELOG, roadmap |

Kiểm thử: `WP8_TEST_REPORT.md`. Hạn chế: `WP8_KNOWN_LIMITATIONS.md`. Bàn giao QA: `WP8_ACCEPTANCE_HANDOFF.md`. Finding:
`WP8_FINDING_REGISTRY.md`.
