# ADR-0006 — Nhật ký ôn chỉ-thêm (reviewLog) là luồng riêng, SRS bằng phát lại xác định

- Trạng thái: **Đề xuất trong WP1**, chờ PO nghiệm thu (cùng WP1).
- Ngày: 2026-12-19 · Phase 6B WP1.
- Liên quan: `PHASE6_KNOWLEDGE_ARCHITECTURE.md` §2.3 và §3.2, `PHASE6_IMPLEMENTATION_PLAN.md` (WP1, WP4, WP5).

## Bối cảnh

Kiến trúc 6A (§2.3) dự kiến hai cách ghi lượt ôn:
- sự kiện `REVIEW_GRADED` trong `learning_events`;
- sự kiện `KNOWLEDGE_STATUS_SET` cho việc đặt trạng thái học bằng tay.

Khi thiết kế WP1, nhóm phát hiện cách làm này có 4 vấn đề:

1. **Đồng ý không khớp.** `learning_events` đi theo đồng ý `remote_sync_activity`. Lượt ôn lại là dữ liệu về kiến thức, nên phải đi theo `remote_sync_knowledge`. Nếu dùng event, người chỉ bật đồng ý kiến thức sẽ mất lịch sử ôn. Ngược lại, người chỉ bật hoạt động thì lượt ôn bị gửi đi dù họ chưa cho phép đồng bộ kiến thức.
2. **Ràng buộc không phù hợp.** Event yêu cầu `sessionId`, `sequence` và `globalSeq`. Ôn tập là hành động diễn ra trong side panel, không thuộc một phiên làm bài STUDY4 nào.
3. **Thiếu cơ chế thứ tự.** Event không có thứ tự xác định giữa nhiều thiết bị. Event cũng không có xử lý lệch đồng hồ hay thứ tự khi hai lượt có cùng thời điểm.
4. **Không xoá theo mục.** Khi xoá một mục kiến thức, lượt ôn của mục đó phải biến mất theo. Với event, việc này không làm được bằng FK.

## Quyết định

1. Nhật ký ôn là **luồng chỉ-thêm riêng**, không nằm trong `learning_events`:
   - Phía client: store IndexedDB `reviewLog`, khoá `reviewId`, index `byKnowledge`.
   - Phía máy chủ: bảng `eos.knowledge_review_log` cùng hàm `eos.ingest_review_log`. Hàm dùng `batch_kind = 'review_log'` và đồng ý `remote_sync_knowledge`.
2. Có hai loại mục:
   - `kind = 'graded'`: một lượt chấm điểm (again, hard hoặc good).
   - `kind = 'status_set'`: người dùng đặt trạng thái bằng tay. Loại này thay cho sự kiện `KNOWLEDGE_STATUS_SET`. Giá trị `status = null` nghĩa là bỏ trạng thái đã đặt tay.
3. **Idempotent theo `(user_id, review_id)`.** Khi máy chủ nhận lại một mục đã có:
   - Cùng nội dung → trả `duplicate`.
   - Khác nội dung → trả `review_conflict` và **không ghi đè**.
   - Nội dung được so bằng `content_hash` tính trên các trường `reviewId, knowledgeId, kind, grade, status, reviewedAt, installId, clientSeq, testData` (WP1.1 F-07 thêm `testData`: đổi cờ theo bất kỳ chiều nào là xung đột, không âm thầm bỏ cờ).
4. **Thứ tự toàn phần xác định:** sắp theo `(effectiveAt ?? reviewedAt, installId, clientSeq, reviewId)`, so chuỗi theo điểm mã (tương đương `COLLATE "C"`).
   - `installId` là uuid ngẫu nhiên của mỗi bản cài, không phải định danh phần cứng.
   - `reviewedAt` được ép tăng đơn điệu trong cùng một bản cài. Vì vậy đồng hồ chạy lùi không đảo được thứ tự.
5. **Lệch đồng hồ.** Mặc định `effective_at = reviewed_at`.
   - Nếu `reviewed_at` sớm hơn hoặc bằng lúc nhận + 5 phút, giữ nguyên. Ôn ngoại tuyến từ lâu trong quá khứ vẫn hợp lệ.
   - Nếu `reviewed_at` muộn hơn lúc nhận quá 5 phút, đặt `effective_at` = lúc nhận và gắn cờ `clock_skew = true`.
   - Client dùng `effectiveAt` do máy chủ trả về, nên mọi thiết bị hội tụ về cùng thứ tự.
6. **Bia mộ thắng.** Xoá mục kiến thức sẽ xoá nhật ký của mục đó (FK `on delete cascade`). Lượt ôn gửi đến muộn cho mục đã xoá bị từ chối với lý do `deleted_on_server`.
7. **SRS là trạng thái dẫn xuất**, không phải nguồn sự thật. Thuật toán phát lại dùng số nguyên, với ease nhân 100:
   - **again:** interval 1; lapses + 1; ease − 20 (tối thiểu 130); streak 0.
   - **hard:** interval = `min(3650, max(1, ⌊(max(iv,1)·120+50)/100⌋))`; streak 0.
   - **good:** interval 0 → 1, 1 → 3, còn lại `min(3650, ⌊(iv·ease+50)/100⌋)`; streak + 1.
   - (WP1.1 F-02) Phép nhân tính bằng số an toàn (`bigint` ở SQL; số nguyên JS < 2^53) **trước** khi kẹp `MAX_INTERVAL_DAYS = 3650`
     (`KnowledgeLimits.maxIntervalDays` = `db_meta.srs_max_interval_days`). Thời điểm ngoài [2000, 2100] bị loại (JS) / báo lỗi (SQL).
     Kiểm bằng vector dài 19/20/25/100/10 000 lượt (good/hard/again hỗn hợp) dùng chung JS ↔ SQL.
   - (WP1.1 F-07) Lượt `testData = true` không bao giờ được phát lại cho mục học thật; máy chủ từ chối gắn chúng vào mục thật
     (`test_data_mismatch`); `v_knowledge_progress` bỏ mục test.
   - (ADR-0007, PO duyệt 2026-12-21 — **SRS v2**, `SRS_ALGORITHM_VERSION = 2`, migration 0014) Lượt `good`/`hard` **sớm** —
     mục đã có lịch và `effAt < dueAt − 24 giờ` — chỉ được ghi nhận (reviewCount, lastGrade, lastReviewId, lastReviewedAt):
     **không** đổi interval, ease, dueAt; `hard` sớm đặt streak = 0. `again` sớm và mọi lượt không sớm như ba quy tắc trên.
     Nhật ký không đổi (chỉ-thêm); "sớm" được suy ra khi phát lại. Chi tiết: `ADR-0007_EARLY_REVIEW_NO_EXTENSION.md`.
   - Một lượt chấm điểm xoá trạng thái đặt tay, **trừ** `archived`.
   - `learningStatus`:
     - trạng thái đặt tay, nếu có;
     - `new` nếu chưa có lượt ôn;
     - `mastered` nếu iv ≥ 30 và streak ≥ 2;
     - `reviewing` nếu iv ≥ 7;
     - còn lại `learning`.
   - JS (`ReviewLog.replay`) và SQL (`eos.srs_replay`) cho cùng kết quả. Điều này được kiểm bằng bảng vector chung và bằng mô phỏng 60 lượt trên 2 thiết bị.
8. **Giới hạn:** tối đa 10.000 mục nhật ký cho mỗi mục kiến thức (`review_log_full`); tối đa 20.000 mục kiến thức/người dùng, an toàn
   đồng thời nhờ khoá tư vấn theo người dùng lấy ở đầu mỗi lô kiến thức (WP1.1 F-06). Bảng nhật ký có trigger cấm `UPDATE`, kể cả với
   service_role và chủ DB.
9. **Bất biến vs. xoá (WP1.1 F-01).** FK `source_device_id` là `ON DELETE SET NULL` để xoá thiết bị không xoá lịch sử ôn. Trigger
   chỉ-thêm (SECURITY DEFINER, `search_path = ''`) cho phép **duy nhất** UPDATE đó khi đồng thời: đang trong hành động RI
   (`pg_trigger_depth() > 1`), chỉ `source_device_id` đổi từ giá trị sang NULL, mọi cột khác giữ nguyên, và thiết bị đã không còn
   tồn tại. Không tắt trigger, không cấp UPDATE, không dựa riêng vào `pg_trigger_depth`. Xoá tài khoản / `auth.users` / thiết bị đều chạy được;
   mọi thử sửa nội dung (kể cả ở độ sâu trigger > 1 hay khi thiết bị còn tồn tại) vẫn bị chặn.

## Hệ quả

- (+) Đồng ý khớp đúng loại dữ liệu. Nhật ký không cần phiên làm bài. Thứ tự giống nhau trên mọi thiết bị. Xoá mục thì xoá luôn lịch sử ôn.
- (+) Gửi lại hay nhận trùng không làm sai SRS. Hai thiết bị ôn song song thì cả hai lượt đều được tính.
- (−) Thêm một luồng đồng bộ. Route backend và việc kéo nhật ký về thiết bị khác thuộc **WP4**. WP1 mới chỉ có hàm DB và `change_seq`.
- (−) Phát lại toàn bộ nhật ký tốn O(n) cho mỗi mục. Bộ đệm SRS phía máy chủ và `/due` để sang **WP5**.
- Khi xung đột cùng `reviewId`: máy chủ giữ bản ghi đầu tiên. Hàm `merge` phía client chọn bản có nội dung "nhỏ hơn", để mọi thiết bị ra cùng kết quả khi chưa có `effectiveAt` từ máy chủ.

## Phương án đã loại

- **Event `REVIEW_GRADED`:** bị loại vì các lý do đã nêu ở phần bối cảnh.
- **Chỉ lưu trạng thái SRS cuối (ghi đè, LWW):** bị loại vì làm mất lượt ôn khi hai thiết bị ôn song song, và không kiểm lại được.
- **Dùng thời gian máy chủ làm thứ tự:** bị loại vì lượt ôn ngoại tuyến sẽ bị xếp sai thứ tự.
