# WP1.2 — Báo cáo bảo mật và quyền riêng tư

> Mọi kết luận trong tài liệu này dựa trên test local và mã nguồn.
> - Không có thao tác cloud: không đổi secret, signup, cấu hình Supabase hay cron.
> - Không deploy. Không dùng dữ liệu STUDY4 thật.

## 1. TLS fail-closed tới database (IDA-06-001 + phát hiện mới)

File: `backend/supabase/functions/_shared/eos/db.js`, hàm `connectionConfig`.

### Lỗ hổng 1 — IDA-06-001: `sslmode` trùng lặp

- Kiểm tra cũ đọc tham số bằng `URLSearchParams.get`, hàm này lấy giá trị **đầu tiên**.
- `pg` lại dùng giá trị **cuối cùng**.
- Hệ quả: `?sslmode=verify-full&sslmode=disable` qua được kiểm tra, nhưng kết nối chạy với `ssl: false` (không mã hoá).

### Lỗ hổng 2 — phát hiện mới khi rà IDA-06-001

- `pg-connection-string` gán **mọi** tham số query vào cấu hình kết nối.
- Hệ quả: `postgresql://…@127.0.0.1/db?host=db.example.com` qua được kiểm tra "loopback không cần TLS", nhưng thực tế kết nối tới `db.example.com` **không TLS**.
- IDA chưa ghi nhận lỗ hổng này.

Cả hai đã được tái hiện trên mã `f64d572`, xem `wp1_2-evidence/wp12_D4_before_tls.txt`:

```
CHẤP NHẬN sslmode=verify-full&sslmode=disable → pg host db.example.com ssl false
CHẤP NHẬN host=db.example.com → pg host db.example.com ssl undefined
```

### Sửa

1. Query chứa `host`, `hostaddr` hoặc `port` (không phân biệt hoa thường) → **từ chối**. Quy tắc áp cho mọi cấu hình, có CA hay không.
2. Không có CA ghim, máy chủ không phải loopback → chỉ chấp nhận khi có **đúng một** tham số TLS và đó là `sslmode=verify-full` viết thường. Trùng lặp, khác hoa thường, kèm `ssl=` hoặc `uselibpqcompat` → từ chối.
3. Có CA ghim → xoá mọi tham số TLS trong URL (không phân biệt hoa thường). Tuỳ chọn `ssl: { ca, rejectUnauthorized: true }` trở thành nguồn cấu hình TLS duy nhất.

### Test

| Test | Nội dung |
|---|---|
| OPS1 | Các biến thể trùng lặp / hoa thường |
| OPS2 | Với mọi cấu hình được chấp nhận, đối chiếu bằng chính `pg-connection-string` rằng `ssl` thật sự bật |
| OPS3 | `?host=` / `hostaddr` / `port` |
| P06-01 (probe IDA) | PASS |

Không có tuỳ chọn nào tắt xác minh TLS.

## 2. Ranh giới tin cậy proxy và giới hạn tần suất (IDA-05-004)

**Lỗi cũ.** Bộ giới hạn theo IP lấy hop **trái nhất** của `X-Forwarded-For`, mà phần này do client tự ghi. Đổi phần đó ở mỗi request là né được giới hạn: probe đạt 20/20 request thành công trong khi giới hạn là 5. Kẻ tấn công còn có thể đẩy bucket hợp lệ ra khỏi bộ nhớ.

**Sửa.** Nguồn IP được cấu hình tường minh qua hai biến:

- `EOS_CLIENT_IP_SOURCE`, một trong các giá trị:
  - `xff-rightmost` (mặc định): lấy hop thứ N **từ bên phải**, tức hop do proxy tin cậy ghi;
  - `cf-connecting-ip`;
  - `x-real-ip`;
  - `none`.
- `EOS_TRUSTED_PROXY_HOPS`: mặc định `1`.

Quy tắc kèm theo:

- Giá trị lạ hoặc không hợp lệ → `unknown`, rơi vào một bucket chung.
- Cấu hình sai → từ chối khi khởi động.
- `trustForwardedFor:false` (cấu hình cũ) → `none`.

**Test.**

| Test | Nội dung |
|---|---|
| W12-3 | Xoay vòng phần trái không né được; hop phải bị chặn ở request thứ 6 |
| W12-4 | Hàm `clientIp` và việc kiểm cấu hình |
| P05-04 (probe) | 0/20 request lọt |

**Còn lại (TD-04).** Topology proxy thật của Supabase Edge Functions chưa được xác minh trên cloud. Cụ thể là chưa biết số hop, và header nào do nền tảng ghi. Mặc định `xff-rightmost`/1 là **giả định chưa xác minh** (mô hình một reverse proxy ghi hop cuối); phải đo trên dev trước khi coi là đóng hoàn toàn. Nếu giả định sai theo hướng có thêm proxy, mọi request có thể dùng chung một IP proxy (giới hạn quá chặt, không mở lỗ hổng); nếu không có proxy ghi XFF, hop phải nhất do client ghi → cần đổi nguồn.

## 3. Xoá tài khoản và dữ liệu sót (IDA-05-001, IDA-04-006)

- **Chạy lại an toàn.** Bước DB của quy trình xoá nay idempotent: hồ sơ đã bị xoá thì trả `alreadyDeleted`, ghi `privacy_requests` ẩn danh (`user_id NULL`) và không vi phạm FK. Nhờ vậy lần thử lại luôn đi tiếp được tới bước xoá danh tính Auth.
- **Không để lại định danh.** Bộ đếm `api_rate_counters` có khoá `uid:<uuid>` của người dùng bị xoá cùng lúc.
- **Bằng chứng:** S5 (pgTAP), W12-1, P05-01, P04-06.

## 4. Chống hồi sinh dữ liệu đã xoá (IDA-05-002)

Chi tiết ở `WP1_2_MULTI_DEVICE_SYNC_REPORT.md` §3.

Về quyền riêng tư:

- Dữ liệu đã xoá trên máy chủ **không** bị thiết bị offline hoặc lệch đồng hồ tự tải lên lại.
- Extension **không** tự xoá dữ liệu local. Bản ghi thuộc thế hệ cũ chỉ ngừng đồng bộ (`localOnly`).
- Khi không đo được lệch đồng hồ, extension chọn hướng bảo thủ: thà giữ dữ liệu trên máy còn hơn gửi lại dữ liệu người dùng đã xoá.

## 5. Dữ liệu thử nghiệm (testData) — cô lập end-to-end

| Lớp | Sửa | Test |
|---|---|---|
| Extension (IDA-03-001) | `flagTestData` lan cờ xuống event, ghi chú, mục ôn và kết quả. Gỡ cờ chỉ gỡ những bản ghi được gắn cờ vì phiên đó. `buildBundle` phòng thủ lớp 2 khi dữ liệu cũ đã lệch | D1 ×3, P03-01 |
| Extension views (IDA-03-004) | `knowledgeCount` không đếm testData | D1 |
| DB (IDA-04-005) | View phân tích loại bản ghi thuộc phiên `test_data`; `v_knowledge_duplicates` bỏ testData | S3, S4, P04-05 |
| API (IDA-05-003) | `/v1/analytics/overview` loại `test_data` và bản ghi thuộc phiên `test_data`, nên cờ `testDataExcluded: true` nay là đúng | W12-2, P05-03 |

## 6. Làm sạch chẩn đoán và công cụ dev (IDA-02-004, IDA-01-001, IDA-02-006)

- **`Util.scrubSensitive`** nay che thêm:
  - email Unicode (tiếng Việt);
  - giá trị có khoảng trắng nằm trong ngoặc;
  - `x-api-key`, `cookie`, `set-cookie`, csrf.

  Phần này đóng nốt CODEX-QA-02. Chẩn đoán vẫn chỉ lưu local.
- **`study4_dom_probe.js`** (công cụ DevTools thủ công) không chép `value` của input ẩn, mật khẩu, email, csrf hay token.
- **`deepMerge`** bỏ qua các khoá `__proto__`, `constructor`, `prototype` từ JSON không tin cậy.
- **Bằng chứng:** D1 (scrub, probe, deepMerge); P02-04, P02-06, P01-07 (canary bản quyền / quyền riêng tư: `leakedCanaries=[]`).

## 7. Toàn vẹn sao lưu / nhập (IDA-03-001, IDA-03-002, WP1-F-04)

- Bản xuất không còn bản ghi con mồ côi khi loại testData. Nhập lại bản xuất thành công.
- `saveManualResult` từ chối khi thiếu `testId` / `resultId` (`missing_test_id`) hoặc số liệu mâu thuẫn. Hàm không còn ghi `Result.testId = null` làm hỏng schema bản sao lưu.
- `reviewLog` mồ côi bị từ chối khi nhập (WP1-F-04, WP1.1). Đã kiểm lại bằng P03-06.

## 8. An toàn vận hành cloud (IDA-06-002, IDA-06-003, sao lưu)

- **`remote-deploy.mjs`** chấp nhận đúng các trạng thái DB 10/0.2.0, 11/0.3.0 và 12/0.3.1, khớp bảng `EXPECTED_BY_MIGRATIONS` của `remote.mjs` (OPS4). Trạng thái lạ → chặn deploy.
- **`remote.mjs`:**
  - `transactionControlStatements` phát hiện `BEGIN`, `COMMIT`, `ROLLBACK`, `END`, `START TRANSACTION` ở top-level, bỏ qua chú thích, chuỗi `'…'` / `E'…'`, định danh `"…"` và `$tag$`;
  - `BEGIN ATOMIC` bị coi là vi phạm (fail-closed, TD-07);
  - `buildMigrationRequest` ném `EOS_TX_CONTROL`;
  - `apply` kiểm **mọi** file trước khi gửi file đầu tiên (OPS5, P06-03).
- **Kế hoạch G1** (`WP1_G1_MIGRATION_PLAN.md`):
  - §1.5 — nhất quán giữa bản sao lưu và snapshot khi có thiết bị đang đồng bộ: tạm dừng đồng bộ, so `count(*), max(received_at)` của `sync_batches` trước dump và sau snapshot;
  - §1.6 — bảo vệ file sao lưu: `chmod 600`, không để trong thư mục đồng bộ đám mây, mã hoá 7-Zip AES / gpg, giữ 30 ngày rồi xoá;
  - §1.7 — phạm vi dữ liệu phục hồi được.
- **Không có thao tác cloud nào được thực hiện.**

## 9. Rà soát bí mật

- Không file nào trong WP1.2 chứa khoá service-role, PAT, mật khẩu thật hay email người dùng. Đã kiểm bằng `grep` các mẫu `sbp_`, `eyJhbGci`, `service_role` và email trên các file thêm mới / bằng chứng.
- Không commit `.env`.
- Thư mục bằng chứng `docs/phase6/wp1_2-evidence/` chỉ chứa đầu ra test và probe với dữ liệu tổng hợp.
