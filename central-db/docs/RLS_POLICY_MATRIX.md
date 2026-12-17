# RLS POLICY MATRIX — schema `eos` (v0.1.0)

Nguồn: `supabase/migrations/20261216000600_rls_grants.sql`; xác minh bằng catalog (`schema/eos_schema.json`: 19 policy, 18/18 bảng bật RLS) và test
`020_rls_ownership.test.sql`, `010_schema.test.sql`.

Ký hiệu: **own** = `user_id = (select auth.uid())` · **✘** = không có grant và không có policy (bị từ chối) · **fn** = chỉ qua hàm SECURITY DEFINER đã kiểm quyền ·
**all** = mọi dòng.

## 1. Bảng

| Bảng | anon SELECT | anon I/U/D | authenticated SELECT | authenticated INSERT | authenticated UPDATE | authenticated DELETE | service_role |
|---|---|---|---|---|---|---|---|
| `db_meta` | ✘ | ✘ | all (policy `db_meta_read`) | ✘ | ✘ | ✘ | all (BYPASSRLS) |
| `profiles` | ✘ | ✘ | own | fn (`upsert_my_profile`, `ensure_profile`) | own, **chỉ** cột `display_name, preferred_language, timezone, learning_preferences` | fn (`delete_my_account_data`) | all |
| `devices` | ✘ | ✘ | own | fn (`register_device`) | fn (`revoke_device`, `acknowledge_data_generation`) | cascade khi xoá tài khoản | all |
| `consent_records` | ✘ | ✘ | own | fn (`record_consent`) | ✘ (trigger chặn cả quản trị; ngoại lệ FK set-null) | cascade khi xoá tài khoản | all (UPDATE vẫn bị trigger chặn) |
| `learning_sessions` | ✘ | ✘ | own | fn (ingest) | fn (ingest, theo revision) | fn (`delete_my_records`, `delete_all…`) | all |
| `learning_session_instances` | ✘ | ✘ | own | fn | fn (thay theo ảnh chụp) | fn / cascade | all |
| `learning_time_intervals` | ✘ | ✘ | own | fn | fn | fn / cascade | all |
| `learning_events` | ✘ | ✘ | own | fn (`ingest_event_batch`) | fn (chỉ `test_data` false→true) | fn (xoá theo yêu cầu) | all |
| `exam_results` | ✘ | ✘ | own | fn | fn | fn | all |
| `learning_notes` | ✘ | ✘ | own | fn | fn | fn | all |
| `review_items` | ✘ | ✘ | own | fn | fn | fn | all |
| `knowledge_entries` | ✘ | ✘ | own | fn | fn | fn | all |
| `knowledge_tags` | ✘ | ✘ | own | fn | ✘ | fn | all |
| `knowledge_entry_tags` | ✘ | ✘ | own | fn | ✘ | fn / cascade | all |
| `sync_batches` | ✘ | ✘ | own | fn (ingest) | fn (đếm) | fn (`delete_all…`) / `purge_expired_sync_batches` (service_role) | all |
| `sync_receipts` | ✘ | ✘ | own | fn | ✘ | cascade | all |
| `data_tombstones` | ✘ | ✘ | own | fn (`delete_my_records`) | fn | fn (`delete_all…`) | all |
| `privacy_requests` | ✘ | ✘ | own | fn | fn | ✘ (giữ ẩn danh khi xoá tài khoản: `user_id → NULL`) | all |

anon: không có `USAGE` trên schema `eos`, không có quyền bảng, không thực thi được hàm nào (kiểm thử: 0 hàm).

## 2. View (đều `security_invoker = true`)

`v_consent_current, v_time_intervals_by_day, v_time_union_by_day, v_learning_time_daily, v_learning_time_weekly, v_learning_time_monthly,
v_time_completeness, v_completed_exam_sessions, v_practice_accuracy, v_practice_accuracy_summary, v_review_activity_daily, v_knowledge_added_daily,
v_error_category_frequency, v_knowledge_duplicates`

- Grant: SELECT cho `authenticated` (và `service_role`). anon ✘.
- Vì `security_invoker`, PostgreSQL kiểm RLS của **mọi** bảng gốc theo người gọi → người dùng B nhận 0 dòng của A (đã kiểm thử trên 6 view).
  Không giả định view an toàn chỉ vì bảng gốc có RLS: test `010_schema` khẳng định 100% view của `eos` có `security_invoker=true`.

## 3. Hàm

| Hàm | anon | authenticated | service_role | Kiểm quyền bên trong |
|---|---|---|---|---|
| `upsert_my_profile`, `register_device`, `revoke_device`, `record_consent` | ✘ | ✔ | (bypass) | `eos.require_user()`; thiết bị phải thuộc người gọi |
| `ingest_event_batch`, `ingest_entity_snapshots` | ✘ | ✔ | — | người dùng + thiết bị hoạt động + đồng ý + thế hệ dữ liệu + giới hạn lô |
| `delete_my_records`, `delete_all_my_learning_data`, `acknowledge_data_generation`, `delete_my_account_data`, `export_my_data` | ✘ | ✔ | — | chỉ dữ liệu của `auth.uid()`; xoá toàn bộ/tài khoản cần chuỗi xác nhận |
| `purge_expired_sync_batches` | ✘ | ✘ | ✔ | bảo trì backend |
| Nội bộ: `ensure_profile`, `assert_active_device`, `has_active_consent`, `begin_sync_batch`, `finish_sync_batch`, `batch_receipt`, `apply_snapshot`, `replace_session_children`, `replace_knowledge_tags` | ✘ | ✘ | ✘ (owner) | chỉ được gọi từ hàm SECURITY DEFINER khác |
| Hàm kiểm tra thuần (`is_*`, `*_error`, `map_*`, `f_*` …) | ✘ | một số ✔ (immutable, không truy cập bảng) | — | không đọc/ghi dữ liệu |

Mọi hàm SECURITY DEFINER: owner `postgres`, `set search_path = ''`, tên đối tượng đầy đủ schema (test khẳng định 100%).

## 4. Kịch bản đã kiểm thử

| Vai trò | Kịch bản | Kết quả mong đợi | Test |
|---|---|---|---|
| A | ingest event/phiên/kết quả/ghi chú/câu cần ôn/kiến thức qua hàm | nhận; `user_id` = JWT | 020 #1–8 |
| A | event chứa `userId` giả | từ chối (`sensitive_field`) | 020 #1 |
| B | SELECT mọi bảng học tập, thẻ, thiết bị, đồng ý, hồ sơ, lô | 0 dòng của A | 020 #9–21 |
| B | SELECT 6 view thống kê | 0 dòng của A | 020 #22 |
| B | dùng thiết bị của A / thu hồi thiết bị của A / xoá phiên của A | `device_not_registered` / 0 dòng xoá | 020 #23–25 |
| authenticated | INSERT/UPDATE/DELETE trực tiếp, sửa `data_generation` | `42501` | 020 #26–29 |
| authenticated | gọi hàm nội bộ / hàm bảo trì | `42501` | 020 #32–34 |
| anon | đọc bảng / view, gọi ingest | `42501` | 020 #37–39 |
| authenticated không `sub` | gọi hàm | `eos:not_authenticated` | 020 #40 |
| service_role | đọc nhiều người dùng; gọi bảo trì | được phép | 020 #41–42 |
