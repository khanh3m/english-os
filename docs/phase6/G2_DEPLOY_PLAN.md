# G2 — Hồ sơ deploy `eos-api` 0.2.0 lên dev

Ngày 2026-12-26. **Chuẩn bị, chưa được phê duyệt, chưa deploy.** G2 chỉ được xét sau khi G1 đạt.

## 1. G2 làm gì

Thay mã Edge Function `eos-api` trên `english-os-dev` từ 0.1.0 (version 1, deploy 2026-12-17) sang 0.2.0. Không đổi database, secret, cấu hình Auth hay extension đang cài.

| Có thêm sau G2 | Ghi chú |
|---|---|
| Kéo kiến thức 1.3, nhật ký ôn | Extension 0.4.0 mới dùng |
| Xoá theo nhóm, tiến độ kho, danh sách đến hạn | Cho V3.8 |
| Sửa các lỗi đã biết (TD-02) | Không đếm dữ liệu thử; xuất được khi chưa có dữ liệu; không lấy IP do client tự khai; TLS chặt hơn; lỗi khoá tạm thời trả 503 |

Extension 0.3.1 và V3.7 dùng tiếp được: các route cũ giữ nguyên (theo test local).

## 2. Điều kiện bắt đầu

| # | Điều kiện | Bằng chứng cần có |
|---|---|---|
| 1 | G1 đạt, DB 17/0.3.6 | Nhật ký G1 |
| 2 | Codex đạt phần backend trên đúng commit sẽ deploy | **Đạt ở local cho `819adc6`** (`c4f5fe3`: 105/105, edge smoke 7/7). Deploy commit khác thì cần xác nhận mã `backend/supabase` không đổi |
| 3 | Regression backend và edge smoke chạy lại trên commit đó | Log |
| 4 | **Đường quay lại đã chuẩn bị** (§5) | `rollback --dry-run` đạt trên máy sẽ deploy |
| 5 | PO duyệt bằng câu: "Duyệt G2: deploy eos-api 0.2.0 lên english-os-dev tại commit `<sha>`" | Tin nhắn của PO |
| 6 | PAT mới cho G2 | §3 |

**Không gộp G1 và G2 vào một lần duyệt.** G1 cần quyền ghi database, G2 cần quyền ghi function. Tách ra thì mỗi PAT hẹp hơn và biết rõ lỗi do bước nào.

## 3. Quyền PAT

Theo bộ quyền đã dùng thật ở Phase 5B §10.1:

| Nhóm | G2 | Dùng để |
|---|---|---|
| Project | Read | Đúng dự án, trạng thái |
| Edge Functions | **Read and write** | Deploy |
| Edge Function secrets | Read | Kiểm tên secret |
| Database | Read | Phiên bản DB, vai trò `eos_api` |
| Auth config | Read | OTP, template |
| Data API config | Read | `eos` không bị mở |
| Còn lại | Không | — |

Chỉ cho `english-os-dev`, hạn 1–3 ngày. PAT nhập qua biểu mẫu bảo mật, thu hồi khi xong.

**RB-01:** lệnh `check` cần bốn quyền đọc mà PAT của G1 không có, nên `check` chỉ chạy ở G2. Đây là lần đầu `check` chạy với DB 17/0.3.6 trên cloud: nếu mục không liên quan DB lỗi (secret, Auth, Data API), xử lý trước khi deploy.

## 4. Các bước

| # | Loại | Việc | Đạt khi |
|---|---|---|---|
| 0 | Local | Checkout commit được duyệt; `cd backend && npm ci && npm test`; `npm run edge:smoke`; `rollback --to 0.1.0 --dry-run` | 113/113, 7/7, dry-run đạt |
| 1 | Chỉ đọc | `node scripts/remote-deploy.mjs check` | Mọi mục chặn đạt; DB 17/0.3.6 |
| 2 | Chỉ đọc | `node scripts/remote-deploy.mjs smoke` | 5/5, phiên bản **0.1.0**. Ghi làm mốc |
| 3 | Chỉ đọc | Đếm dòng các bảng (truy vấn ảnh chụp của G1) | Có số trước deploy |
| 4 | **Điểm xác nhận** | Báo PO kết quả 0–3 | PO trả lời "tiếp tục" |
| 5 | **Ghi** | `SUPABASE_CLI=<đường dẫn> node scripts/remote-deploy.mjs deploy --confirm jtcpsngwjogwugbesmiu` | CLI thành công; `verify_jwt = false`; smoke 5/5 |
| 6 | Chỉ đọc | `GET /health` | Phiên bản **0.2.0** (lệnh `deploy` cũng tự kiểm) |
| 7 | Chỉ đọc | Gọi không token 4 route mới (§6) | Đều 401, không phải 404 |
| 8 | Chỉ đọc | Lặp lại bước 3 | Số dòng không đổi |
| 9 | PO | Extension 0.3.1: trạng thái đồng bộ. V3.7: đăng nhập, xem lịch sử | Không lỗi |
| 10 | PO | Quan sát IP (§7) | Quyết định `EOS_CLIENT_IP_SOURCE` |
| 11 | PO | Thu hồi PAT; chạy lại `check` | 401 |
| 12 | Ghi repo | `G2_EXECUTION_LOG.md`, không secret | Đã push |

Chạy trong `backend/` với `NODE_USE_ENV_PROXY=1`. Phase 5B dùng Supabase CLI 3.6.0, cài ngoài repo; dùng lại đúng bản đó.

## 5. Quay lại 0.1.0

**Phương án đã chọn:** lệnh `rollback --to 0.1.0`. Codex rà bản `cd05f38`, trước khi có lệnh này, và yêu cầu chốt một phương án có bằng chứng diễn tập. Bằng chứng hiện có là local 8/8; Codex chưa xem lại.

Công cụ deploy có lệnh `rollback` từ 2026-12-26 (PO duyệt D18). **Mới kiểm ở local với Management API và Supabase CLI giả; chưa chạy trên cloud.**

**Thử trước, không gọi mạng.** Làm ở bước 0 của G2, trên chính máy sẽ deploy:

```bash
node scripts/remote-deploy.mjs rollback --to 0.1.0 --dry-run
```

**Quay lại thật.** Cần PO phê duyệt riêng, cùng PAT của G2:

```bash
NODE_USE_ENV_PROXY=1 node scripts/remote-deploy.mjs rollback --to 0.1.0 --confirm jtcpsngwjogwugbesmiu
```

Lệnh này làm gì:

1. Lấy mã từ Git ở đúng commit đã deploy (`fa3f4a4`) và so với mã băm ghim sẵn. Sai hoặc thiếu lịch sử Git thì dừng.
2. Kiểm dự án, secret, vai trò `eos_api`, trạng thái DB, function đang có. Không đạt thì dừng. Cấu hình Auth và Data API vẫn được in ra nhưng **không chặn**, để không làm chậm việc khắc phục.
3. Dừng nếu function đang chạy đã là 0.1.0. Vẫn chạy tiếp nếu `/health` đang lỗi.
4. Deploy, chờ đúng phiên bản 0.1.0 trả lời, rồi chạy smoke 5 kiểm.

Lệnh không đổi database, secret hay dữ liệu.

Mã 0.1.0 chạy với DB 0.3.6 ra sao: xem §8. Quay lại 0.1.0 sẽ mất các bản sửa ở §1 và extension 0.4.0 chỉ đẩy lên, không kéo kiến thức về. Dữ liệu không mất.

**Điều kiện quay lại**

| Dấu hiệu | Quyết định |
|---|---|
| `/health?deep=1` không đạt sau 5 phút | Quay lại |
| Hai lần gọi liên tiếp, cách nhau 1 phút, có 5xx trên route cũ | Quay lại |
| Extension 0.3.1 hoặc V3.7 không đăng nhập, không đồng bộ được, và 0.1.0 trước đó làm được | Quay lại |
| Đọc được dữ liệu của tài khoản khác | Quay lại **ngay**, rồi tạm dừng đồng bộ và báo PO |
| Số dòng giảm ngoài dự kiến | Tạm dừng đồng bộ trước, giữ hiện trạng, rồi mới quay lại |
| Chỉ route mới lỗi | **Không** quay lại: trước R1 chưa client nào dùng. Sửa tiến |
| `/health` ổn nhưng DB lỗi | Quay lại không giúp được. Xem DB trước |

**Khi nào không còn nên quay lại.** Sau **R1**, extension 0.4.0 phụ thuộc 0.2.0. Quay về 0.1.0 lúc đó không làm mất dữ liệu, nhưng thiết bị không còn kéo kiến thức và lượt ôn của nhau. Từ R1, ưu tiên sửa tiến bằng 0.2.1; chỉ quay lại khi 0.2.0 không chạy hoặc lộ dữ liệu.

Quay lại 0.1.0 **không** đòi hạ database: 0.1.0 chạy được với 17/0.3.6 (§8). Không bao giờ hạ database để cứu backend.

**Thay đổi kèm theo ở lệnh `deploy`:** sau khi deploy, công cụ chờ và chỉ chấp nhận đúng phiên bản vừa gửi. Trước đây, bản 0.1.0 còn trả lời vẫn được tính là đạt.

## 6. Bốn route mới cần kiểm

`GET /v1/sync/changes/review-log`, `GET /v1/knowledge/progress`, `GET /v1/knowledge/due`, `POST /v1/privacy/delete-knowledge` (không token thì không xoá gì). Kiểm có token để ở WP7, trên tài khoản thử. Vì vậy smoke và 401 ở G2 **không** chứng minh đường đọc sau đăng nhập; M11 và M13 mới chứng minh.

## 7. Quan sát địa chỉ IP (TD-04)

0.2.0 lấy phần tử **ngoài cùng bên phải** của `X-Forwarded-For`. Chưa biết Supabase đặt bao nhiêu lớp proxy.

- Nếu phần tử đó là IP của proxy, mọi người dùng chung một hạn mức 600 yêu cầu/phút. Với một người dùng thử thì chưa thấy lỗi.
- Backend chủ ý không ghi IP vào log, nên **log hiện tại không trả lời được câu hỏi này**.
- Cách quan sát ít xâm phạm: từ một máy, gọi `/health` quá 600 lần trong một phút tới khi nhận 429, rồi gọi ngay từ mạng khác (4G). Nếu mạng khác cũng bị 429 thì đang gộp IP. Bộ đếm nằm trong bộ nhớ của từng isolate, nên không thấy 429 **chưa** chứng minh là không gộp. Việc này tạo tải trên dev nên cần PO đồng ý riêng.

Nếu gộp, PO đặt `EOS_CLIENT_IP_SOURCE` hoặc `EOS_TRUSTED_PROXY_HOPS`; không cần deploy lại (theo quan sát ở 5B về secret).

## 8. Bằng chứng tương thích và hiệu năng

Đã chạy ở local 2026-12-26: **đúng mã đã deploy** (`f145047`, backend 0.1.0, extension 0.3.1) trên DB 0.3.6, bằng bộ test của chính commit đó: **53/53 đạt**. Bộ TLS lỗi ở hai lần đầu do trùng cổng trên máy thử, lần ba đạt 4/4. Log: [`tdr14-evidence/deployed-010-on-036.txt`](tdr14-evidence/deployed-010-on-036.txt).

Nghĩa là sau G1, và khi phải quay lại 0.1.0, bản cũ được kỳ vọng vẫn chạy. Chưa kiểm trên cloud.

Số đo hiệu năng: [`TDR14_PERFORMANCE_REPORT.md`](TDR14_PERFORMANCE_REPORT.md).

## 9. Theo dõi 48 giờ đầu

| Xem gì | Ở đâu | Báo động khi |
|---|---|---|
| Mã trạng thái, thời gian | Log của function trên Dashboard, trường `status`, `ms`, `code` | Có 5xx, hoặc `service_unavailable` lặp lại |
| Phiên bản và DB | `/health?deep=1` | Khác 0.2.0 hoặc `database` khác `ok` |
| Lô bị từ chối | `select outcome, reason, count(*) from eos.sync_receipts group by 1, 2;` | Có lý do lạ |

Chưa có cảnh báo tự động.

## 10. Sau G2

Mở khoá: V3.8 với dữ liệu dev; WP7 khi PO duyệt G3. **Chưa** phát hành extension 0.4.0 (cổng **R1**, `RELEASE_0_4_0_PLAN.md`). Đồng ý đồng bộ vẫn do PO bật lại (D12).
