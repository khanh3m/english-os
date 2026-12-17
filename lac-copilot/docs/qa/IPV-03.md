# ENGLISH OS · IPV-03 — Backend API, xác thực và đồng bộ

**Chưa nghiệm thu toàn bộ Phase 5 hoặc 5B.** API cục bộ xác thực người dùng thật bằng GoTrue trên dữ liệu
tổng hợp, ghi PostgreSQL, phát lại biên nhận và phân tách tài khoản đúng trong các ca đã chạy. QA-03 vẫn
làm một event hợp lệ khi import dừng ở máy. QA-01 và QA-02 đã xác minh sửa. FE2 còn lỗi console.
Không suy ra trạng thái production từ kết quả cục bộ.

## Mốc nguồn và phạm vi

- Đọc lại IPV-00-01, IPV-02 và FINDINGS. Đầu phiên codex/independent-support sạch, local và remote
  `642ce184955a53af02f6a5737134c6b942736e86`. Remote HEAD main `70e9cb8dc6e1bc9741b06915150ffa9a92ae664c`.
- **A** = feature/phase5-backend-sync `4a4cade2b0f451fc58dab64ee835f4faf2f89bf3` (archive riêng).
- **B** = feature/phase5b-supabase-cloud `143db491a6d144a60a5b71d773c7b175fd1fb1e0` (clone detached).
  Đã xác nhận cả hai đầu nhánh bằng ls-remote. B nối tiếp 2cc7caf với extension 0.3.1.
  Các phép thử riêng dưới đây đều trên B trừ khi ghi A. Hai bản dùng chung cluster dùng một lần,
  cùng 10 migration không có diff, người dùng UUID mới cho từng ca. Không dùng dữ liệu hoặc dịch vụ cloud.
- Đối chiếu docs/phase5/{PHASE5_ACCEPTANCE_REPORT,PHASE5B_CLOUD_INTEGRATION_REPORT,API_REFERENCE,
  SYNC_ARCHITECTURE}, gateway, routes.js, db.js, auth.js và tests. Không cộng số từ báo cáo Claude vào kết quả chạy.

## Môi trường và kiến trúc

**L** — Debian 13, Node 24.22.3, 2 CPU theo quota. PostgreSQL 17.12 Debian native, SCRAM loopback,
GoTrue v2.199.0 trong Docker, SMTP sink giả, OTP thật, JWT ES256 xác minh bằng JWKS.
Image supabase/postgres:17.12.0.006 không giải nén được do Docker vfs hết dung lượng.
Khởi tạo role cục bộ tương ứng, dùng bản sao bootstrap tạm bỏ riêng lệnh khởi động eosdb.
GoTrue tạo schema Auth thật. Runner áp 10/10 migration. Không thay schema, không dùng auth.users giả.
Gateway Node mô phỏng cổng Supabase, chạy mã eos-api 0.1.0 thật qua HTTP trên 127.0.0.1.
Client eos_api_local → transaction → SET LOCAL ROLE authenticated và claims → RPC/RLS → COMMIT rồi trả ack.
Khi lỗi có rollback. Chỉ dùng kết nối quản trị để setup và đối chiếu DB trong các probe độc lập.

**E** — Mã extension thật trong Node với fake-indexeddb và fetch thật đến L.
**C** — Chromium hệ thống 156.0.8078.79 qua Playwright từ lac-copilot, dùng NODE_PATH và liên kết executable
trong cache tạm. **S** — đối chiếu tĩnh. Không coi E là extension cài trong Chrome.

## Kết quả suite gốc

Đã chạy backend npm test trước probe riêng. Số thô gồm cả lỗi khởi động phụ thuộc.

| Mốc | Suite | PASS | FAIL theo runner | Phân tích |
|---|---|---:|---:|---|
| A | backend 45, 18,73 s |43|2|FE2 FAIL, FE3 BLOCKED|
| B | backend 49, 149,74 s |46|3|FE2 FAIL, FE3 và TLS3 BLOCKED|
| A | extension unit |173|0|0.3.0|
| B | extension unit |186|0|0.3.1|
| B | extension mock DOM |27|0|không dùng trang thật|

FE2 dừng tại assertion console sạch sau khi kiểm OTP, lịch sử và tài khoản trống.
Mở lại V3.7 bằng CDP trên B ghi nhận /favicon.ico trả 404. FE3 gặp ERR_BLOCKED_BY_ADMINISTRATOR khi mở file://.
Không chạy lại cả suite DB IPV-02. Không cộng trùng các test cùng tên ở A và B.

## Ma trận nghiệm thu

ID theo mục brief A và mục báo cáo tích hợp B. Mã AU, HT, EXT, SY, ISO, ACC, MT, FE, TLS là tên ca trong backend/tests.
A+B chỉ các ca thực sự chạy ở cả hai bản. PASS giới hạn ở phương pháp ghi trong dòng.

| ID | Mốc, môi trường | Kỳ vọng và phương pháp | Kết quả thực tế, bằng chứng | Trạng thái |
|---|---|---|---|---|
|0|A+B S|Xác minh HEAD, baseline|Refs và hash khớp|PASS|
|1|A+B L/E|Auth và HEARTBEAT|AU1, SY4, unit DB-009 không gửi heartbeat|PASS|
|1 phần còn lại|A+B|Đóng riêng DB-003…008|Chưa đối chiếu từng mục độc lập|NOT TESTED|
|2|A+B C|V3.6 giữ nguyên, dựng V3.7|FE1 tái lập thành công|PASS|
|3–4|A+B L|Migration tiến|10 migration mới trên DB chung, không thay migration|PASS|
|5–6|A+B L|HTTP, lỗi, giới hạn, phân trang|HT1–7, SY5/10/11 qua|PASS|
|7|A+B L|OTP, chữ ký, claims, refresh, logout|AU1–8, ACC1–3 qua|PASS|
|8|A+B L|Sở hữu và thu hồi máy|SY6 trả 403, ISO1 cách ly|PASS|
|9|A+B L/E|Không tự gửi lịch sử, đồng ý tách biệt|SY1, EXT1 và unit qua|PASS|
|10|A+B L/E|Lô, ack và giới hạn|SY2/5, EXT1 qua|PASS|
|10 tương thích|B E/L|Event hợp lệ sau import được nhận|QA-03, một event thành dead|FAIL|
|11–12|A+B E/L|Retry giữ batch, khởi động lại|EXT2 mất phản hồi thật sau commit, unit restart qua|PASS|
|13–14|A+B L/E|Đồng bộ thực thể và revision|EXT1/3, SY7, hai máy xung đột không ghi đè mù|PASS|
|15|A+B L/E|Xoá không tái nhập|EXT4, SY8/9/12 qua, yêu cầu xác nhận generation|PASS|
|16|A+B L|Export phân trang|SY11 đổi generation trả 409, không trộn dữ liệu|PASS|
|17–18|A+B L|Rate limit, lỗi tiếng Việt|HT4–6 trả 429, Retry-After, không lộ SQL|PASS|
|19|A+B C|V3.7 không lỗi console|FE2 nhận 404, FE4 giới hạn file đạt|FAIL|
|19 file|A+B C|Cảnh báo khi mở file://|FE3 bị chặn trước render|BLOCKED|
|20|A+B C|Side panel Chrome|Chưa chạy lại MV3, ENV-01 cũ chưa gỡ|BLOCKED|
|21|A+B L|Analytics và phân trang|SY10 ngày, tuần, tháng, lịch sử qua|PASS|
|22–23|A+B L|Request ID, log, cleanup|HT3, AU8, MT1–3 qua, chưa chạy cron cloud|PASS|
|24–28|A S|Bộ báo cáo|Có file, chưa nghiệm thu toàn bộ nội dung|NOT TESTED|
|29|A S|Lịch sử PR|Chỉ kiểm refs, chưa xác minh PR|NOT TESTED|
|31|A S|Checksum bàn giao|sha256sum -c đạt 6/6|PASS|
|B §1–7, 9–12|B cloud|Cấu hình, deploy, migration remote|Ngoài quyền, không gọi cloud|SKIPPED|
|B §8|B L|Ghim CA, fail closed|TLS1/2/4 qua với DB TLS tạm và CA thử|PASS|
|B §8 Deno|B Edge|TLS3 kiểm pin và không pin|Chạy lại với CA hệ thống đạt cả hai nhánh|PASS|
|B §13–15|B E|Bản 0.3.1 sửa ngày và diagnostics|Unit và 2 probe Codex qua|PASS|
|B §14 S1–4|B E/L|Trạng thái trống, đăng nhập, chỉ bật activity|OTP thật, activity only, không cài bản cloud|PASS|
|B §14 S5–7,9|B E/L|Nhập, đẩy, retry và xoá|Đếm DB như bảng dưới|PASS|
|B §14 S8|B L|Lịch sử đúng với fixture|API lọc 0/2, chưa đăng nhập lần hai trên UI với chính fixture này|NOT TESTED|
|Level B/C|A+B|Cloud, STUDY4 thật|Không dùng tài khoản thật|SKIPPED|

## Probe HTTP, bảo mật và dữ liệu trên B

- Gateway thật qua HTTP. /health?deep=1 trả 200 database ok. Dùng proxy TCP loopback ngắt riêng DB của
  gateway thử, health nông vẫn 200, deep 503 service_unavailable rồi 200 sau nối lại cùng gateway.
  GET /v1/me thiếu Bearer 401 auth_required, hợp lệ 200. /v2/me 404. POST /v1/sync/events với {} trả
  400 invalid_request. Cả 5 phản hồi giữ X-Request-Id thử nghiệm. Không gửi token ra ngoài.
- AU2–5 kiểm token sai, hết hạn, sai chữ ký, issuer, audience, role và token trong URL.
  AU7 xác minh thu hồi refresh, chưa chứng minh access token hết hiệu lực tức thì.
  HT2 kiểm CORS local. HT5/6 kiểm rate theo user và IP, SY5 kiểm 51 event, body lớn, JSON hỏng và Content-Type.
  MT1 hạn chế maintenance. SY12 từ chối khoá không đúng dạng. routes.js dùng tham số SQL cho RPC đã xem.
  Chưa đánh giá toàn bộ khả năng chống injection. AU8 và probe log không thấy email/token thử.
- ISO2 kiểm reset claims sau lỗi, ISO3 chạy xen kẽ 20 request. Không thấy truy cập chéo trong phạm vi này.
  Chưa tiêm lỗi giữa các câu SQL cùng giao dịch qua HTTP. Từ chối từng mục trong batch là hành vi có chủ đích.
- Với A/B là hai **người dùng** tổng hợp trên bản B, sau ma trận thời gian có 6 event ở người dùng A.
  Gửi sequence 3, 1 và một event schema 2.0.0, nhận 2 ack và incompatible_schema_major, DB lên 8.
  Replay cùng batch trả replayed=true, gửi hai ID trong batch mới trả duplicate=2, DB vẫn 8.
  B dùng máy A bị 403 device_not_registered, export B có 0 event. Bổ sung sequence 2 lên 9.
  Sáu lô x 10 lên 69. Sáu retry vẫn 69. Thu hồi consent trả 201, đẩy tiếp 403, DB giữ 69.

### Mô phỏng kịch bản Phase 5B bằng fixture tests/fixtures/phase5b/sample-import-39997781.json

| Bước | Phiên | Kết quả | Event |
|---|---:|---:|---:|
|S5 sau import và chạy khi chưa bật lịch sử|0|0|0|
|S6 bật lịch sử và chạy|2|1|7|
|S7 chạy lại|2|1|7|
|S8 sau đọc lịch sử|2|1|7|
|S9 tắt lịch sử, xoá server, chạy lại|0|0|0|

S8 includeTestData=0 trả 0 phiên, =1 trả 2. Đếm theo user_id qua kết nối độc lập.
Đây là mô phỏng cục bộ với code extension, không phải xác nhận số liệu cloud.

## QA-03 · Truy vết trên B

DATA_CONTRACT_MAPPING.md của central-db quy định timestamp là date-time, khớp ts trong ±1 giây.
Validator extension nhận t/z thường và yêu cầu giây. JsonExport ghi vào IndexedDB.
SyncPolicy.eventToWire giữ nguyên chuỗi, RemoteAdapter POST JSON. routes.js chuyển items sang JSONB
cho eos.ingest_event_batch. HTTP 200 chỉ xác nhận xử lý batch. Phải đọc acked và rejected từng mục.

Dùng fixture v12 mới cho từng hàng, đổi timestamp và ts event đầu, kiểm import, gửi payload và truy vấn theo ID.
Nếu import từ chối, gửi riêng event dựng trực tiếp qua eventToWire để kiểm biên API. Mọi phản hồi batch là 200.
Mốc T = 1772409600000 ms. Mọi trường hợp bị RPC từ chối bên dưới đều retryable=false và không có dòng DB.

| Timestamp | ts | Import | RPC và client_ts đọc lại |
|---|---:|---|---|
|2026-03-02T00:00:00Z|T|nhận|ack T|
|2026-03-02t00:00:00z|T|nhận|invalid_field:timestamp|
|2026-03-02T00:00Z|T|từ chối|ack T|
|2026-03-02T00:00:00.123Z|T+123|nhận|ack T+123|
|2026-03-02T07:00:00+07:00|T|nhận|ack T|
|2024-02-29T00:00:00Z|1709164800000|nhận|ack 1709164800000|
|2026-02-30T00:00:00Z|T|từ chối|invalid_field:timestamp|
|2026-03-02T00:00:00Z|T+1000|nhận|ack T+1000|
|2026-03-02T00:00:00Z|T+1001|nhận|timestamp_mismatch|

DB lưu theo epoch trong biên dung sai. Không thấy chuẩn hoá t/z tại backend hay cuộn ngày 30/2.
Lần chạy riêng dùng CloudSync thật trong E, chỉ đổi chữ hoa/thường event đầu. Trên dây còn nguyên
2026-12-16t02:00:00.000z. Trong 19 event, 18 ack và 1 rejected. DB 6 phiên, 3 kết quả, 18 event.
ID bị từ chối có 0 dòng trên server và vẫn ở IndexedDB với syncStatus=dead. Chưa chứng minh mất bản gốc.

## Trạng thái lỗi trên B

| ID | Trạng thái | Bằng chứng |
|---|---|---|
|QA-01|FIXED — VERIFIED|qa/repro-date.js từ chối exportedAt sai. Không thấy trường import này trong đường đẩy event. Export mới tự tạo metadata riêng.|
|QA-02|FIXED — VERIFIED|qa/privacy.js không còn identity trong diagnostic. Không tìm thấy đường sync diagnostics trong các module đã đọc. Chưa kiểm mọi log hay bảng với marker riêng.|
|QA-03|OPEN — CONFIRMED|Hai chiều lệch định dạng, một event dead trong luồng đầy đủ.|
|QA-04|OPEN — CONFIRMED|perf.mjs --max 1000 trên Debian 17.12 vẫn ghi image Supabase Docker.|
|QA-05 mới|OPEN — CONFIRMED|FE2 console 404 trên cả hai mốc, xác nhận request favicon trên B.|

Xem [sổ lỗi](FINDINGS.md) và [bàn giao để PO xem xét](CLAUDE-BUG-HANDOVER.md).
Đề nghị ưu tiên QA-03 trước phát hành luồng nhập lịch sử, giữ regression QA-01/02, xử lý QA-04/05 khi bảo trì.

## Đo thực tế trên B

HTTP loopback, giới hạn 30 giây cho probe, tối đa 3 đồng thời. p50 theo nearest rank, ms.
Không trừ chi phí client, không đo riêng thời gian SQL. Có tải khác cùng máy.

| Request | n | Đồng thời | p50 | Max | Lỗi |
|---|---:|---:|---:|---:|---:|
|GET /v1/me|12|1|4,27|5,89|0|
|GET /v1/me|12|3|8,84|23,32|0|
|POST 10 event mới|6|1|15,60|27,56|0|
|Replay lô 3 mục có 1 mục sai đã biết|6|1|6,81|12,32|0|

Lỗi ở bảng là kết quả khác kỳ vọng. Replay là chi phí gửi thêm một lần, không so sánh tốc độ hai loại batch khác nhau.
Không suy ra năng lực production hoặc regression hiệu năng.

## Edge Runtime và hướng dẫn chạy lại

Lần đầu B, TLS3 và edge:smoke bị UnknownIssuer khi lấy jose từ npm. Đã chạy lại bằng bản sao
harness tạm thêm hai tham số Docker bên dưới để dùng CA hệ thống. Smoke giảm số lượt chờ boot từ
90 xuống 28, không đổi assertion hoặc mã ứng dụng. TLS trên B đạt **4/4**, gồm kiểm có CA DB trả 200
và không ghim trả 503. Edge Runtime v1.82.0 **A 7/7, B 7/7**. Không tắt xác minh TLS.
Không cộng lại TLS1/2/4 vào tổng. Sau tái kiểm B có 47 ca backend đạt, FE2 FAIL và FE3 BLOCKED.

### Checklist cho Product Owner

1. Dùng clone dùng một lần ở SHA tương ứng, Node 24, Docker có đủ chỗ giải nén image và cổng loopback
   54321, 54322, 9999, 2500, 2501, 8787, 9010, 9011, 54398 trống. Không dùng chung container eosdb.
   Chỉ dùng thông tin thử của stack local. Theo đường chuẩn trong README, chạy từ gốc clone trên Linux.

```bash
for d in central-db backend lac-copilot; do (cd "$d" && npm ci --ignore-scripts); done
export NODE_PATH="$PWD/lac-copilot/node_modules"
(cd lac-copilot && npx playwright install chromium && npm run test:unit && npm run test:dom)
docker run -d --name eosdb -p 127.0.0.1:54322:5432 -e POSTGRES_PASSWORD=postgres supabase/postgres:17.12.0.006
cd backend
npm run stack:up
npm test
npm run edge:smoke
```

2. Nếu container cần CA của máy Linux, thêm vào docker run của bản sao harness TLS và smoke
   `-e DENO_TLS_CA_STORE=system -v /etc/ssl/certs/ca-certificates.crt:/etc/ssl/certs/ca-certificates.crt:ro`.
   Chạy lại `node --test tests/tls.test.js` trên B và smoke. Kiểm tra deep health, OTP trong SMTP sink,
   ack/DB, replay, xoá với dữ liệu tổng hợp. Sau đó `npm run stack:down` và `docker rm -fv eosdb`
   chỉ cho container vừa tạo. Đường image chuẩn chưa chạy trọn ở đây.
3. **Full Supabase CLI BLOCKED**. Thiếu CLI, image DB không giải nén được. GoTrue, Deno và PostgreSQL
   đã chạy riêng. Chưa xác minh Kong, PostgREST, toàn bộ dịch vụ CLI hay thiết lập cloud.
   Trên máy đủ dung lượng có CLI và cấu hình local tương thích, tách khỏi các cổng trên, kiểm tra
   `supabase --version`, rồi trong central-db dùng `supabase start`, `supabase status`,
   `supabase db reset --local` chỉ trên stack dùng một lần, xác minh 10 migration và role, cuối cùng
   `supabase stop`. Không dùng linked project. Các lệnh CLI là hướng dẫn chưa chạy, không tự deploy API.

## Audit và quyết định

SHA-256 V3.6 trước và sau `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`.
Suite FE tạo lại ba ảnh trong snapshot tạm. Đã dừng DB, GoTrue, SMTP, gateway, container test và dọn
snapshot, khoá, dữ liệu và image thử. Workspace chính chỉ có IPV-03.md, FINDINGS.md và
CLAUDE-BUG-HANDOVER.md thuộc lac-copilot/docs/qa. Không đổi sản phẩm, migration, hợp đồng, branch Claude,
roadmap hoặc main. Không gửi bàn giao ra ngoài. SHA commit báo cáo và trạng thái push ghi trong bản giao nhận.

**A** chưa xác nhận Level A đầy đủ do FE2, FE3 và phạm vi chưa chạy. **B** chưa đạt tương thích import
và chưa thể nghiệm thu cloud. Đề nghị PO xem xét QA-03 và kiểm tra lại bằng fixture 19 event sau khi có
bản sửa được phê duyệt. Dừng ở IPV-03.
