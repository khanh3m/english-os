# WP1.2 — Nợ kỹ thuật và hạng mục trì hoãn

Một hạng mục chỉ được trì hoãn khi rơi vào một trong các lý do brief §H cho phép:

- (a) phụ thuộc tính năng của WP2–WP9;
- (b) cần phê duyệt thao tác cloud;
- (c) cần kiểm thử trên máy thật;
- (d) thay đổi kiến trúc nằm ngoài phạm vi.

Không hạng mục nào dưới đây được đóng chỉ bằng tài liệu.

## Tổng quan

| ID | Hạng mục | Lý do | Rủi ro | WP chịu trách nhiệm |
|---|---|---|---|---|
| TD-01 | IDA-06-004: việc vận hành 5B còn mở (cron bảo trì C7, signup mở C11, dữ liệu E7, dung lượng Free Tier) | (b) | Trung bình | Phiên vận hành có PO duyệt (sau G1) |
| TD-02 | Bản sửa phía backend chưa có trên dev | (b) | Trung bình | WP4 (backend 0.2) / deploy có duyệt |
| TD-03 | EOS10: rủi ro còn lại của mốc resync | (d) | Thấp | WP4 + WP7 |
| TD-04 | IDA-05-004: topology proxy thật chưa xác minh | (b) | Thấp–Trung bình | Deploy có duyệt / WP4 |
| TD-05 | Vòng đời extension trên Chrome thật | (c) | Trung bình | WP7 (QA thiết bị thật) |
| TD-06 | `release/phase5b/SHA256SUMS.txt` lệch cây làm việc | (d) | Thấp | WP phát hành kế tiếp |
| TD-07 | `transactionControlStatements` coi `BEGIN ATOMIC` là vi phạm | (d) | Thấp | Khi có migration cần cú pháp này |
| TD-08 | Probe IDA gốc cần harness | (d) | Thấp | Nhóm IDA / Wave 3 |
| TD-09 | Phiên bản backend vẫn 0.1.0 | (a) | Thấp | WP4 |
| TD-10 | WP1-F-10 (ENV_ONLY) | — | Thấp | Không đổi so với WP1.1 |
| TD-11 | Hiệu năng của khoá tuần tự hoá và so sánh dữ liệu con trong 0012 chưa được đo | (d) | Thấp (dev) / Trung bình (khi nhiều người dùng) | Trước WP5 (cùng T12 của WP1) |
| TD-12 | Nợ kỹ thuật T1–T12 của WP1 vẫn mở (không thuộc phạm vi WP1.2) | (a) | Thấp–Trung bình | WP3 / WP4 / WP5 theo từng mục |

## Chi tiết từng hạng mục

### TD-01 — IDA-06-004: vận hành 5B (cron, signup, E7, dung lượng)

- **Lý do.** Mọi bước đều là thao tác trên Supabase cloud: tạo cron, đổi cấu hình signup, xoá dữ liệu E7. Brief cấm rõ: "Không tự động tạo cron, thay đổi signup hoặc thay đổi cấu hình cloud".
- **Rủi ro: Trung bình.**
  - `run_maintenance` không chạy định kỳ → `sync_receipts` / `sync_batches` / bia mộ tích tụ.
  - Signup mở → tài khoản lạ chiếm dung lượng Free Tier (500 MB).
  - Hiện chưa có dấu hiệu sự cố, vì dev chỉ có dữ liệu tổng hợp và một bài E7.
- **Giảm thiểu đã làm.**
  - `WP1_G1_MIGRATION_PLAN.md` §6 có quy trình O1–O5, theo thứ tự C2 → C11 → C7.
  - Câu lệnh cron đã soạn sẵn (`eos-maintenance-daily`, `17 3 * * *`) nhưng **chưa chạy**.
  - Theo dõi dung lượng với ngưỡng < 70%; kèm bước deploy lại.
  - Mọi bước đều yêu cầu phê duyệt riêng.
- **Tiêu chí nghiệm thu.**
  - PO duyệt từng bước.
  - Sau khi thực hiện: `cron.job` có đúng một job; `cron.job_run_details` có ít nhất một lần chạy thành công.
  - Signup đóng; kiểm bằng một yêu cầu OTP cho email lạ bị từ chối.
  - Dung lượng DB được ghi vào nhật ký.

### TD-02 — Bản sửa backend chưa có trên dev

Phạm vi: IDA-05-003, IDA-05-004, IDA-05-005, `serverTime`, TLS IDA-06-001.

- **Lý do.** Deploy `eos-api` lên dev cần phê duyệt (b). Thứ tự phát hành bắt buộc là DB 0.3 → backend 0.2 (WP4) → extension 0.4.0.
- **Rủi ro: Trung bình.** `eos-api` v1 trên dev vẫn có các lỗi:
  - overview đếm testData;
  - XFF trái nhất;
  - export generation 0 trả 400;
  - guard TLS cũ.

  Mức độ được giảm vì:
  - dev chỉ có dữ liệu tổng hợp;
  - secret `EOS_DB_CA_CERT` đã được đặt, nên nhánh có CA ghim (không bị ảnh hưởng bởi IDA-06-001) đang được dùng — theo nhật ký 5B, **chưa kiểm lại trong WP1.2**.
- **Giảm thiểu.** Mã đã sửa và có test (W12-*, OPS*). `remote-deploy.mjs` đã tương thích với trạng thái DB 11 và 12.
- **Tiêu chí nghiệm thu.**
  - Sau G1 và có phê duyệt: `remote-deploy check` đạt, `deploy --confirm <ref>`, smoke đạt.
  - Kiểm trên dev: `/v1/me` có `serverTime`; overview không đếm testData; export generation 0 trả 200 với tài khoản tổng hợp mới.

### TD-03 — EOS10: rủi ro còn lại

- **Lý do (d).** Loại bỏ hoàn toàn cần ghi `generation` của máy chủ vào **từng** bản ghi ngay lúc tạo, kể cả khi offline. Đó là thay đổi schema dữ liệu client và giao thức đồng bộ, nằm ngoài phạm vi ổn định hoá.
- **Rủi ro: Thấp.** Hai trường hợp còn lại:
  1. Đồng hồ thiết bị bị **chỉnh** giữa lúc tạo bản ghi (chưa từng đồng bộ) và lúc resync. Cutoff đo ở thời điểm resync có thể lệch so với giờ đã ghi.
  2. Với backend cũ (chưa có `serverTime`), extension ở chế độ bảo thủ. Dữ liệu tạo trước lần resync đầu tiên chỉ còn trên máy: **không mất**, nhưng không được đồng bộ.

  Bản ghi đã từng đồng bộ ở thế hệ cũ luôn được chặn, nhờ dấu `entitySync` revision.
- **Giảm thiểu.** Sai số khứ hồi cộng theo hướng an toàn. Chế độ bảo thủ khi không đo được. Không xoá dữ liệu local.
- **Tiêu chí nghiệm thu (WP4).**
  - Bản ghi mới mang `dataGeneration` lúc tạo.
  - Test: đổi đồng hồ giữa lúc tạo và lúc resync không làm hồi sinh dữ liệu.
  - Thêm luồng UI cho người dùng chủ động "gửi lại dữ liệu chỉ còn trên máy".

### TD-04 — IDA-05-004: topology proxy

- **Lý do (b).** Cần quan sát header thật (`X-Forwarded-For`, số hop, `cf-connecting-ip`) trên Supabase Edge Functions của dev. Muốn vậy phải deploy một bản ghi log header (đã che IP).
- **Rủi ro: Thấp–Trung bình.**
  - Nếu nền tảng không ghi XFF, hop phải nhất do client đặt → né được giới hạn theo IP.
  - Giới hạn theo người dùng (JWT) và theo email OTP vẫn hoạt động độc lập.
- **Giảm thiểu.** Nguồn IP cấu hình được bằng `EOS_CLIENT_IP_SOURCE` / `EOS_TRUSTED_PROXY_HOPS`. Giá trị lạ → `unknown`. Cấu hình sai bị từ chối khi khởi động.
- **Tiêu chí nghiệm thu.**
  - Ghi nhận cấu trúc header thật trên dev.
  - Đặt biến môi trường phù hợp (cần phê duyệt).
  - Chạy lại P05-04 qua URL dev với tài khoản tổng hợp.

### TD-05 — Vòng đời extension trên Chrome thật

Phạm vi: service worker restart, cold start, nhiều tab, nâng cấp extension.

- **Lý do (c).** Hiện mới kiểm bằng:
  - fake-indexeddb với `onversionchange` mô phỏng;
  - unit test `bootReady`;
  - E2E Playwright nạp extension (nâng cấp v0.1.1 → v0.4.0).

  SW bị Chrome kill thật, cập nhật qua "Load unpacked" khi đang mở side panel, và nhiều cửa sổ cần máy thật. Phiên này không có máy người dùng kết nối.
- **Rủi ro: Trung bình.** Mô phỏng có thể không phản ánh hết thời điểm thật của Chrome.
- **Giảm thiểu.**
  - Logic mở lại kết nối có test cả hai đường: sự kiện `onversionchange` và handle bị đóng bất ngờ.
  - Khoá tuần tự trong `StorageService` / `AuthStore`.
  - E2E nâng cấp 4 phiên bản PASS.
- **Tiêu chí nghiệm thu (WP7).** Trên Chrome thật, với dữ liệu tổng hợp:
  - `chrome://serviceworker-internals` → Stop, rồi thao tác side panel, không lỗi;
  - nâng cấp 0.3.1 → 0.4.0 khi side panel đang mở, dữ liệu giữ nguyên;
  - 3 tab STUDY4 mock đồng thời;
  - ghi kết quả vào checklist.

### TD-06 — `release/phase5b/SHA256SUMS.txt`

- **Lý do (d).** File là ảnh chụp đóng băng của bản phát hành 5B (`f145047`). Sửa nó sẽ làm sai lịch sử phát hành.
- **Rủi ro: Thấp.** P06-05 báo 7/8, vì `serve-frontend.mjs` đã đổi có chủ đích (CODEX-QA-05). `git show f145047:backend/scripts/serve-frontend.mjs` khớp hash đã ghi.
- **Giảm thiểu.** Ghi rõ trong ma trận đóng finding §5.
- **Tiêu chí nghiệm thu.** Bản phát hành kế tiếp tạo `SHA256SUMS` mới trong thư mục phát hành riêng; probe đối chiếu theo commit phát hành.

### TD-07 — `BEGIN ATOMIC` bị chặn

- **Lý do (d).** Bộ phân tích tối giản chọn fail-closed. Các migration 0001–0012 không dùng cú pháp này.
- **Rủi ro: Thấp.** Một migration tương lai dùng `create function … begin atomic` sẽ bị chặn nhầm. Khi đó lỗi báo rõ và không áp gì.
- **Tiêu chí nghiệm thu.** Khi cần: nhận diện `BEGIN ATOMIC … END` trong thân hàm SQL chuẩn, kèm test âm/dương.

### TD-08 — Probe IDA gốc cần harness

- **Lý do (d).** Probe thuộc commit của IDA (`4015272`). WP1.2 không sửa nhánh / commit đó.
- **Rủi ro: Thấp.** Người chạy lại có thể nhầm "probe gốc sập" với lỗi.
- **Giảm thiểu.** `scripts/wp1_2/make-ida-harness.py` và giải thích ở `WP1_2_TEST_REPORT.md` §4.
- **Tiêu chí nghiệm thu.** Wave 3 cập nhật probe để chấp nhận hành vi từ chối đúng (try/catch; commit theo từng lời gọi ở P04-03).

### TD-09 — Phiên bản backend

- **Lý do (a).** Backend 0.2 là phạm vi WP4. WP1.2 chỉ sửa lỗi, không phát hành.
- **Rủi ro: Thấp.** Mã thay đổi nhưng `VERSION` vẫn 0.1.0. Có thể nhầm khi đối chiếu bản đang chạy.
- **Tiêu chí nghiệm thu.** WP4 nâng 0.2.0, kèm CHANGELOG gộp các thay đổi WP1.2.

### TD-10 — WP1-F-10

Phân loại ENV_ONLY như WP1.1, không đổi.

### TD-11 — Hiệu năng của 0012 chưa được đo

- **Lý do (d).** 0012 thêm khoá advisory theo người dùng + loại thực thể cho **mọi** lô ảnh chụp, và so sánh thêm dữ liệu con (thẻ; instance + khoảng thời gian) trong `apply_snapshot`. WP1.2 chỉ kiểm tính đúng; chưa chạy `npm run bench` / `perf.mjs` để so trước–sau.
- **Rủi ro.** Thấp trên dev (vài người dùng tổng hợp). Khi một người dùng có nhiều thiết bị cùng đẩy lô, các lô cùng loại thực thể của **cùng người dùng** sẽ chạy tuần tự (giữa các người dùng khác nhau không bị ảnh hưởng). So sánh dữ liệu con thêm truy vấn đọc thẻ / instance + khoảng thời gian đã lưu cho mỗi bản ghi kiến thức / phiên đã tồn tại trong lô.
- **Giảm thiểu.** Khoá chỉ trong phạm vi một người dùng, giải phóng khi giao dịch kết thúc. Thứ tự khoá cố định nên không có deadlock giữa hai lô (MD1, MD8, P04-01/03 chạy đồng thời không treo).
- **Tiêu chí nghiệm thu.** Chạy benchmark local trước/sau 0012 (lô 100–500 mục, 1 và 3 thiết bị đồng thời); ghi p50/p95 vào báo cáo hiệu năng; ngưỡng chấp nhận do PO đặt trước WP5.

### TD-12 — Nợ kỹ thuật T1–T12 của WP1

- **Lý do (a).** Đây là nợ đã ghi trong `WP1_REPORT.md` §4 và được Antigravity đánh giá độc lập (`490b515` §5). WP1.2 không làm thay đổi các mục này.
- **Rủi ro.** Theo đánh giá của Antigravity, các mục cần chú ý nhất:
  - T6 — JS đếm UTF-16 code units, SQL đếm code points (fail-closed ở client; cần thống nhất);
  - T8 — khoá chuẩn hoá phụ thuộc collation/ICU khi đổi môi trường (đã rào bằng bước kiểm trong G1);
  - T11 — chưa có E2E qua HTTP với gói 0.3.1 thật trên DB 0.3 (trước backend 0.2 / extension 0.4.0);
  - T12 — chưa benchmark `knowledge_precheck` / `srs_replay` ở giới hạn 20k / 10k (trước WP5).
- **Tiêu chí nghiệm thu.** Theo từng mục trong `WP1_REPORT.md` §4; T11 bắt buộc trước khi phát hành backend 0.2.

## Ghi chú về G1

Mọi bản sửa DB (0012) chỉ có hiệu lực trên dev sau G1. G1 cần:

- PO duyệt;
- một PAT mới quyền tối thiểu, thời hạn ngắn, thu hồi sau G1.

Xem `WP1_G1_MIGRATION_PLAN.md`. WP1.2 **không** yêu cầu PAT và **không** thực hiện G1.
