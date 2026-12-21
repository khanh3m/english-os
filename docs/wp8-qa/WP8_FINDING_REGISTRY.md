# ENGLISH OS — WP8 INDEPENDENT FINDING REGISTRY (ANTIGRAVITY QA)

- **Checkpoint nghiệm thu:** `feature/phase6c-wp8-dashboard-v38` @ `c1c765454fb6443f822f3121481e9774bf6e0523` (`c1c7654`)
- **QA Branch:** `antigravity/qa-wp8-dashboard-v38`
- **Ngày lập:** 2026-12-21
- **Mục đích:** Bàn giao danh sách finding đã chuẩn hoá cho PO điều phối Codex khắc phục trước khi gộp checkpoint tích hợp Phase 06–07 (`WP8 + migration 0015`).

---

## 1. Findings mới phát hiện bởi Antigravity trên `c1c7654`

| ID | Mức độ | Phân loại | Trạng thái | Tóm tắt ngắn | File / Dòng | Probe tái hiện | Khuyến nghị định tuyến |
|---|---|---|---|---|---|---|---|
| **`WP8-QA-F01`** | **MEDIUM** | NEW (Privacy / State Leak) | **OPEN** | Đổi tài khoản trong cùng tab sau `Đăng xuất` không reset `V38.displayName`, `V38.bank`, `V38.proto` → User B thấy `"Hello, Alice Secret!"` vĩnh viễn và ô tìm kiếm Kho giữ từ khoá của User A (ẩn thẻ User B). | `frontend/src/v38.js:13-17, 540, 565-566, 604-605` | `UI-03` (FAIL) | **Giao Codex sửa trước tích hợp Phase 06–07** |
| **`WP8-QA-F02`** | **MEDIUM** | NEW (Data Accuracy) | **OPEN** | Khi người dùng chỉ có phiên học ở tuần/tháng cũ (45 ngày trước) và 0 phút tuần/tháng này, `.filter(x <= today).pop()` lấy nhầm dòng cũ hiển thị thành `"Tuần này: 25 phút"` và `"Tháng này: 25 phút"` thay vì `"—"`. | `frontend/src/v38.js:414, 495-496` *(V3.7 `connected.js:223-224` cùng mẫu, giữ baseline V3.7 nguyên)* | `UI-04` (FAIL) | **Giao Codex sửa trước tích hợp Phase 06–07** |
| **`WP8-QA-F03`** | **MEDIUM** | NEW (Timezone / Data Accuracy) | **OPEN** | `v38Day()`, `v38When()` và `v38ReviewLoad` không truyền `timeZone: p.timezone` → khi múi giờ trình duyệt (`America/New_York`/`UTC`) lệch múi giờ hồ sơ (`Asia/Ho_Chi_Minh`), `"Lịch ôn 7 ngày tới"` lệch lùi 1 ngày (`21/12/2026` thay vì `22/12/2026`). | `frontend/src/v38.js:37-44, 368` | `UI-05` (FAIL) | **Giao Codex sửa trước tích hợp Phase 06–07** |
| **`WP8-QA-F04`** | **LOW** | NEW (Dead Code / Observability) | **OPEN** | `clock_anomaly` trong `knowledgeProgress.js:61` (`last_at > now + 5m`) không bao giờ kích hoạt với log đã qua `ingest_review_log` vì `effective_at` đã bị kẹp `<= server_received_at`; test `wp8.test.js:259` chỉ kiểm `0 === 0`. Không sai lịch ôn. | `backend/supabase/functions/_shared/eos/knowledgeProgress.js:61-63`, `frontend/src/v38.js:300`, `backend/tests/wp8.test.js:259` | `API-05` (observed) | Backlog / Codex tinh gọn nếu muốn hiển thị cờ `clock_skew` thật |
| **`WP8-QA-F05`** | **LOW** | NEW (Defense-in-Depth) | **OPEN** | `v38Bars` (`aria-label`) không bọc `esc()` cho `r.label`/`unit`; `v38ProgressLoad` nội suy trực tiếp giá trị số API vào `style=`/`title=` không qua `Number()`/`esc()`. Chưa khai thác được với backend hiện tại. | `frontend/src/v38.js:333, 419-425` | Code audit | Backlog / Codex bổ sung khi sửa `v38.js` |

---

## 2. Tái kiểm chứng `WP8-F01` đến `WP8-F08` (từ sổ Claude Code)

| ID | Mức độ | Trạng thái báo cáo gốc | Xác minh độc lập Antigravity (`c1c7654`) | Bằng chứng |
|---|---|---|---|---|
| `WP8-F01` | Low | OPEN (inherited V3.6) | **CONFIRMED_OPEN** | V3.6 bất biến (`UI-01`); `window.performance` bị gán đè kế thừa. |
| `WP8-F02` | Medium | FIXED | **VERIFIED_CLOSED** | 0 lỗi `axe-core` sáng/tối trên Connected (`FE8-2`, `UI-10`) & Demo (`UI-09`). |
| `WP8-F03` | Medium | FIXED | **VERIFIED_CLOSED** | `UI-08`: hết phiên giữ `unauthorized` qua chuyển trang; `signOut` reset về `signed_out`. |
| `WP8-F04` | Medium | OPEN (perf watch) | **CONFIRMED_OPEN** | `API-07`: 1.000 mục + 6.000 lượt ôn → `/progress` `937–955 ms`, `/due` 5 trang `4.764 ms` (< 15s, cần theo dõi/materialized state khi > 2.000 mục). |
| `WP8-F05` | High (guardrail) | VERIFIED | **VERIFIED_CLOSED** | `P2`, `FE8-2`, `UI-02`: 0 điểm TOEIC, 0 `%` năng lực, 0 `"điểm yếu"`. |
| `WP8-F06` | Low | FIXED | **VERIFIED_CLOSED** | `v38.js:568` (`Cần ôn hôm nay` = `counts.due`) nhất quán với `v38.js:375` (`dueToday` + `overdue`). |
| `WP8-F07` | Low | ACCEPTED | **CONFIRMED_ACCEPTED** | `V38.CAP = 2000` + nút `"Tải thêm từ máy chủ"` hiển thị rõ ràng. |
| `WP8-F08` | Low | FIXED | **VERIFIED_CLOSED** | `v38.js:662` gắn `aria-label` cho 3 ô nhập trang `coach`; 0 lỗi `axe-core` (`UI-09`, `UI-10`). |

---

## 3. Tái kiểm chứng `IDA-07-001` đến `IDA-07-004`

| ID | Mức độ gốc | Trạng thái trên V3.8 (`c1c7654`) | Bằng chứng & Lưu ý |
|---|---|---|---|
| `IDA-07-001` | Medium | **CLOSED_IN_V38** | `UI-07`: 8/8 `disTopics` trả URL `https://` hợp lệ & YouTube tìm đúng từ khoá (`b[5]`). V3.6 bất biến. |
| `IDA-07-002` | Low | **CLOSED_IN_V38** | `UI-07`: bấm LAC 4 lần → `happy → normal → happy → normal`. |
| `IDA-07-003` | Medium | **CLOSED_IN_V38** *(HISTORICAL_IN_PROTO6)* | `UI-07` & `UI-01`: V3.8 bỏ SRS mẫu và phím `/` bỏ qua `INPUT`/`TEXTAREA`/`SELECT`/`contentEditable`. File lịch sử `frontend/prototype6/proto.js` chưa đổi. |
| `IDA-07-004` | Medium | **CLOSED_IN_V38** | `UI-07`: mô phỏng `SecurityError` + `QuotaExceededError` trên `localStorage` → 0 uncaught error, toast 1 lần, hoạt động bình thường trong tab. |

---

## 4. Finding tồn đọng từ Phase trước tái hiện trên `c1c7654`

| ID | Mức độ | Trạng thái trên `c1c7654` | Bằng chứng |
|---|---|---|---|
| **`WP6-F04`** | Medium (test/layout E2E extension) | **STILL_OPEN (pre-existing, ngoài phạm vi WP8)** | `lac-copilot` E2E `WP6-E10` FAIL: `light/600 #sum-close nằm trong khung` (`docs/wp8-qa/evidence/regression-lac-copilot.txt`). Không phải hồi quy của WP8. |

---

## 5. Tổng hợp số lượng Finding mở cần chú ý

- **Critical:** `0`
- **High:** `0`
- **Medium (mới thuộc WP8 — khuyến nghị Codex sửa ngay):** **`3`** (`WP8-QA-F01`, `WP8-QA-F02`, `WP8-QA-F03`)
- **Medium (tồn đọng cũ đã biết):** `2` (`WP8-F04` theo dõi hiệu năng WP9+, `WP6-F04` extension E2E ngoài WP8)
- **Low (mới thuộc WP8):** **`2`** (`WP8-QA-F04`, `WP8-QA-F05`)
- **Low (kế thừa chấp nhận):** `1` (`WP8-F01`)
