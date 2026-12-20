# WP1.1 · Trích kết quả thực thi

Nguồn f64d572bf793f01652746f18d97af72543601bab. Dòng test lấy từ stdout, loại bỏ log HTTP, đường dẫn, giá trị kết nối và stack trace. Các lần chạy lại thay cho lần lỗi môi trường, không cộng hai lần.

## Unit và DOM

```text
✔ R02-1: vector dài dùng chung với SQL — 19/20/25/100/10 000 lượt good + chuỗi good/hard/again hỗn hợp; kẹp ≤ 3650 (109.872116ms)
✔ R02-2: bất biến trên 3 000 chuỗi giả ngẫu nhiên (≤ 400 lượt) — interval ∈ [1, 3650], dueAt ≤ năm 2100 + 3650 ngày, Date hợp lệ (1050.124139ms)
✔ R02-3: dấu thời gian ngoài [2000, 2100] bị từ chối (entryError) và không bao giờ được phát lại (0.519479ms)
✔ R04-1 (PROBE-E4): nhập bundle có reviewLog MỒ CÔI → từ chối cả file (orphan_review_log), DB giữ nguyên (32.124285ms)
✔ R04-2 (PROBE-E4): 5 lượt good → learningStatus/mastery/srs khớp ReviewLog.replay (mastered, level 5, 50 ngày) (9.737608ms)
✔ R04-3: nhập lặp lại → không nhân bản; xung đột cùng reviewId khác nội dung → GIỮ bản trên máy, báo reviewLogConflicts (9.517707ms)
✔ R04-4: bia mộ — mục máy chủ đã xoá (entitySync serverDeleted) không được nhập lại, kể cả lượt ôn của nó (35.001088ms)
✔ R04-5: giữ trạng thái đặt tay hợp lệ — status_set "archived" trong nhật ký thắng; archived không kèm status_set cũng được giữ (6.236839ms)
✔ R04-6: mục không có lượt ôn nào → srs = null, mastery/learningStatus giữ nguyên (không bịa trạng thái) (2.906357ms)
✔ R05-1: provenance dạng chuẩn — null ≡ không gửi; upgrade idempotent; mục có khoá null được nâng lại (0.696384ms)
✔ R07-1: testData là NỘI DUNG — cùng reviewId khác testData (false→true và true→false) là xung đột, không âm thầm bỏ cờ (0.249033ms)
✔ R07-2: lượt ôn testData không ảnh hưởng SRS/trạng thái của mục THẬT; mục test dùng mọi lượt (0.246179ms)
✔ R07-3: appendReview kế thừa testData của mục; xuất → nhập giữ cờ; lượt test gắn vào mục thật bị từ chối khi nhập (8.515806ms)
ℹ tests 224
ℹ pass 224
ℹ fail 0
ℹ skipped 0
ℹ tests 27
ℹ pass 27
ℹ fail 0
ℹ skipped 0
```

## DB sau khi giải phóng ổ đĩa

```text
✔ 010_schema.test.sql: 30/30 ok
✔ 020_rls_ownership.test.sql: 42/42 ok
✔ 030_learning_data.test.sql: 32/32 ok
✔ 040_time_analytics.test.sql: 26/26 ok
✔ 050_privacy_deletion.test.sql: 30/30 ok
✔ 060_phase5_support.test.sql: 48/48 ok
✔ 070_knowledge_v2.test.sql: 64/64 ok
✔ 080_wp1_1_remediation.test.sql: 50/50 ok
pgTAP: 322 pass, 0 fail, 0 skip / 322 planned trong 8 file.
✔ G1R-1: dump dữ liệu eos → khôi phục vào DB mới (10 migration) KHỚP ảnh chụp nguồn; diễn tập 0011 trên bản khôi phục đạt (1360.138712ms)
✔ G1R-2: ảnh chụp remote KHÁC bản khôi phục → diễn tập báo lệch (không báo đạt nhầm) (472.624812ms)
✔ G1R-3: rào chắn — từ chối DB không phải eos_*, DB đã tồn tại, thiếu file dump; dump hỏng → báo lỗi nạp (369.959483ms)
✔ W1 (F-06): 12 giao dịch đồng thời × (2 mục mới + 1 sửa) ở mốc 19 995 → đúng 20 000, không vượt, không deadlock (4967.796004ms)
✔ W1b (F-06): 3 vòng lặp lại, mỗi vòng 8 giao dịch × 3 mục mới ở mốc 19 990 → không vòng nào vượt 20 000 (14027.492066ms)
✔ W2 (F-06): lô kiến thức + lô nhật ký ôn của cùng người dùng xen kẽ đồng thời → không deadlock, số liệu nhất quán (420.426873ms)
✔ W3 (F-06): khoá giới hạn là THEO NGƯỜI DÙNG — giao dịch của A đang giữ khoá không chặn B (437.259255ms)
✔ W4 (F-02): parity SQL ↔ JS (srsLong: 19/20/25/100/10 000 lượt, good/hard/again hỗn hợp) — kẹp 3650, không tràn số (360.218158ms)
✔ PROBE-A: nâng cấp DB có dữ liệu 10 → 11 migration (1.1/1.2, trùng lịch sử, bia mộ) — snapshot toàn vẹn trước = sau; parity = 0 (517.022979ms)
✔ PROBE-B1: eos.delete_my_account_data khi người dùng có nhật ký ôn → THÀNH CÔNG, nhật ký bị xoá (63.537455ms)
✔ PROBE-B2: DELETE FROM auth.users (Admin/Dashboard) khi có nhật ký ôn → THÀNH CÔNG, cascade sạch (46.651201ms)
✔ PROBE-B3: DELETE FROM eos.devices khi thiết bị là nguồn của nhật ký ôn → THÀNH CÔNG; nhật ký giữ nguyên nội dung, chỉ mất liên kết thiết bị (47.662289ms)
✔ PROBE-C1: 20 lượt good liên tiếp — ingest 20/20; knowledge_srs_replay KHÔNG tràn số, khớp JS (vector, kẹp 3650) (56.865501ms)
✔ PROBE-C2: biên 19 lượt good — intervalDays = 3650 (không còn 18 673 833), dueAt ≤ năm 2100 + 10 năm (53.095883ms)
✔ PROBE-D: RLS / cách ly A–B / anon / security_invoker / hàm nội bộ bị revoke / export_page không lộ user_id (83.1934ms)
✔ PROBE-E: provenance_immutable — đổi generatorVersion bị chặn; ruleId:null (≡ không gửi) KHÔNG bị chặn nhầm; đổi type ở 1.3 được nhận (90.554642ms)
✔ PROBE-F: parity chuẩn hoá khoá JS ↔ SQL trên Unicode (NFC/NFD tiếng Việt, "to the address", "ĐỊA CHỈ", emoji); T6 độ dài emoji (5.664334ms)
✔ PROBE-G: lệch đồng hồ (biên 5 phút), chống giả mạo effectiveAt/clockSkew, testData là nội dung, bản nháp/ngữ cảnh (135.856748ms)
✔ PROBE-H: remote.mjs verify — trạng thái sau Phase 5B (eos_api LOGIN) ĐẠT; vẫn chặn INHERIT/SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/quyền DB (30.34867ms)
✔ PROBE-I: bia mộ — xoá chọn lọc cascade nhật ký; đẩy muộn 1.2/1.3/nhật ký → deleted_on_server; UUID mới được nhận; xoá toàn bộ → EOS10 (90.237881ms)
✔ PROBE-J: hai thiết bị 0.3.1 (1.2) và 0.4.0 (1.3) — phép chiếu 1.2, cột 1.3 được giữ; upgradeRecommended KHÔNG bật trước khi có bản phát hành (69.812816ms)
ℹ tests 64
ℹ pass 64
ℹ fail 0
ℹ skipped 0
```

## Backend chưa gồm TLS

```text
✔ ACC4 (F-01): có nhật ký ôn → xoá thiết bị nguồn giữ nhật ký (mất liên kết); xoá tài khoản qua API → 200, Auth user bị xoá, nhật ký sạch; vẫn không sửa được nhật ký (615.645472ms)
✔ EXT3b ma trận: client 0.4.0 × backend 0.1 × DB 0011 — kiến thức 1.3 được GỬI đủ trường; KHÔNG kéo kiến thức (phép chiếu 1.2) → không mất trường (721.673984ms)
✔ FE1 V3.6 không đổi; V3.7 = V3.6 + đúng các thay thế đã liệt kê; bản dựng tái lập được (2171.608011ms)
✖ FE2 trang V3.7 trong Chromium: prototype giữ nguyên; đăng nhập OTP; lịch sử thật; "—" khi chưa có dữ liệu; không XSS; chỉ gọi origin cho phép (5965.395408ms)
✖ FE3 mở bằng file:// → cảnh báo rõ ràng, phần prototype vẫn chạy (240.648652ms)
✔ FE4 máy chủ tĩnh: chỉ 127.0.0.1, CSP giới hạn connect-src, không phục vụ file khác (58.554481ms)
ℹ tests 51
ℹ pass 49
ℹ fail 2
ℹ skipped 0
```

## TLS ban đầu

```text
✔ TLS1: connectionConfig/normalizePem — bỏ tham số TLS trong URL khi ghim CA; PEM một dòng "\n" và CRLF; từ chối không phải PEM (2098.525686ms)
✔ TLS2: Node — sslmode=require (pg 8) bị từ chối với CA riêng; ghim đúng CA → TLS; ghim sai CA → từ chối (56.811364ms)
✖ TLS3: Deno edge-runtime chạy mã eos-api — /health?deep=1 với EOS_DB_CA_CERT → database ok; không ghim CA → 503 (3078.320506ms)
✔ TLS4: fail-closed — máy chủ từ xa không có CA ghim/verify-full → không kết nối (không lộ mật khẩu qua kênh rõ); /health nông vẫn chạy (2.428617ms)
ℹ tests 4
ℹ pass 3
ℹ fail 1
ℹ skipped 0
```

## TLS3 chạy lại bằng runtime native

```text
✔ TLS3: Deno edge-runtime chạy mã eos-api — /health?deep=1 với EOS_DB_CA_CERT → database ok; không ghim CA → 503 (2726.074998ms)
ℹ tests 1
ℹ pass 1
ℹ fail 0
ℹ skipped 0
```

## Codex import

```text
✔ Codex: orphan or test review must roll back the whole import (71.893812ms)
✔ Codex: valid limit, replay and duplicate file (7631.119614ms)
✖ Codex: import must respect WP1 per-item review limit (1549.069454ms)
ℹ bytes=3492392
ℹ stored=10001
✔ Codex E4: five good reviews plus orphan, then corrected backup (19.132537ms)
ℹ tests 4
ℹ pass 3
ℹ fail 1
ℹ skipped 0
```

## Đối chứng decfbc8

```text
✖ Codex: import must respect WP1 per-item review limit (3442.659979ms)
ℹ bytes=3492392
ℹ stored=10001
ℹ tests 1
ℹ pass 0
ℹ fail 1
ℹ skipped 0
```

## Codex nâng cấp

```text
✔ Codex: 0.3.1 to 0.4.0, preserve records and replay migration (134.264202ms)
ℹ sessions=6 events=19 results=3 notes=1 reviewItems=1 knowledge=2
ℹ tests 1
ℹ pass 1
ℹ fail 0
ℹ skipped 0
```

## Codex fallback

```text
✔ F10 local fallback: finish redirect and result fixture (564.615011ms)
ℹ tests 1
ℹ pass 1
ℹ fail 0
ℹ skipped 0
```

## Edge smoke native

```json
[
  {
    "name": "GET /health",
    "pass": true
  },
  {
    "name": "GET /v1/me (JWT ES256 qua JWKS)",
    "pass": true
  },
  {
    "name": "GET /v1/me không token → 401",
    "pass": true
  },
  {
    "name": "POST /v1/sync/events → ack",
    "pass": true
  },
  {
    "name": "đường dẫn có tiền tố /eos-api",
    "pass": true
  },
  {
    "name": "GET /v1/sync/status",
    "pass": true
  },
  {
    "name": "body quá lớn → 413",
    "pass": true
  }
]
```

## Chromium E2E

```text
# tests 40
# suites 0
# pass 0
# fail 40
# cancelled 0
# skipped 0
# todo 0
# duration_ms 116387.162855
40 × Timeout 15000ms exceeded while waiting for event "serviceworker"
```

Phân loại 40 BLOCKED do lỗi setup. FE2 có 404 trong console. FE3 bị ERR_BLOCKED_BY_ADMINISTRATOR.
