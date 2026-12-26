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
| 2 | Codex đạt phần backend trên đúng commit sẽ deploy | Báo cáo Codex |
| 3 | Regression backend và edge smoke chạy lại trên commit đó | Log |
| 4 | **Đường quay lại đã chuẩn bị** (§5) | Kết quả thử ở local |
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

Bảng này cũng trả lời **RB-01** của G1: để bước 9 `check` chạy được, PAT của G1 cần thêm bốn quyền **đọc**: Edge Functions, secrets, Auth config, Data API.

## 4. Các bước

| # | Loại | Việc | Đạt khi |
|---|---|---|---|
| 0 | Local | Checkout commit được duyệt; `cd backend && npm ci && npm test`; `npm run edge:smoke` | 105/105, 7/7 |
| 1 | Chỉ đọc | `node scripts/remote-deploy.mjs check` | Mọi mục chặn đạt; DB 17/0.3.6 |
| 2 | Chỉ đọc | `node scripts/remote-deploy.mjs smoke` | 5/5, phiên bản **0.1.0**. Ghi làm mốc |
| 3 | Chỉ đọc | Đếm dòng các bảng (truy vấn ảnh chụp của G1) | Có số trước deploy |
| 4 | **Điểm xác nhận** | Báo PO kết quả 0–3 | PO trả lời "tiếp tục" |
| 5 | **Ghi** | `SUPABASE_CLI=<đường dẫn> node scripts/remote-deploy.mjs deploy --confirm jtcpsngwjogwugbesmiu` | CLI thành công; `verify_jwt = false`; smoke 5/5 |
| 6 | Chỉ đọc | `GET /health` | Phiên bản **0.2.0**. Smoke chấp nhận cả 0.1.0 và 0.2.0 nên phải đọc số |
| 7 | Chỉ đọc | Gọi không token 4 route mới (§6) | Đều 401, không phải 404 |
| 8 | Chỉ đọc | Lặp lại bước 3 | Số dòng không đổi |
| 9 | PO | Extension 0.3.1: trạng thái đồng bộ. V3.7: đăng nhập, xem lịch sử | Không lỗi |
| 10 | PO | Quan sát IP (§7) | Quyết định `EOS_CLIENT_IP_SOURCE` |
| 11 | PO | Thu hồi PAT; chạy lại `check` | 401 |
| 12 | Ghi repo | `G2_EXECUTION_LOG.md`, không secret | Đã push |

Chạy trong `backend/` với `NODE_USE_ENV_PROXY=1`. Phase 5B dùng Supabase CLI 3.6.0, cài ngoài repo; dùng lại đúng bản đó.

## 5. Quay lại 0.1.0 — cần chuẩn bị trước

**Phát hiện (đã thử ở local 2026-12-26):** sau G1, công cụ trong repo **không deploy lại được 0.1.0**.

| Cách thử | Kết quả |
|---|---|
| Công cụ hiện tại với mã 0.1.0 | Lỗi ngay khi nạp: mã 0.1.0 không có `MIN_DB_VERSION` |
| Công cụ ở commit `f145047` | Chỉ nhận DB 0.2.0/10 migration, nên sẽ chặn ở 0.3.6 (đọc mã; không gọi remote) |

Ba hướng:

| Hướng | Ưu | Nhược |
|---|---|---|
| **A. Sửa tiến:** sửa lỗi trong 0.2.x rồi deploy lại | Không cần đường riêng | Chậm hơn khi sự cố nặng |
| **B. Gọi Supabase CLI trực tiếp** từ thư mục checkout mã 0.1.0 | Không sửa mã; nhanh | Bỏ qua kiểm tra của công cụ; phải tự kiểm đúng dự án |
| C. Thêm lệnh `rollback` vào công cụ, có test | An toàn nhất | Sửa mã công cụ, cần PO duyệt và QA |

**Khuyến nghị:** duyệt C trước G2; nếu không kịp thì dùng B với lệnh dưới đây, PO xác nhận từng lần.

```bash
git worktree add ../eos-api-010 f145047
```
```bash
supabase functions deploy eos-api --remote=jtcpsngwjogwugbesmiu --use-api --no-verify-jwt --yes --workdir ../eos-api-010/backend
```

Lệnh thứ hai là lệnh công cụ đã dùng ở 5B, chỉ đổi thư mục. Mã trong `f145047` là mã đã deploy; commit cuối chạm vào function là `339b94b`.

Mã 0.1.0 chạy với DB 0.3.6 ra sao: xem §8. Quay lại 0.1.0 sẽ mất các bản sửa ở §1 và extension 0.4.0 chỉ đẩy lên, không kéo kiến thức về. Dữ liệu không mất.

**Quay lại khi:** `/health?deep=1` không đạt sau 5 phút; lỗi 5xx lặp lại trên route cũ; extension 0.3.1 không đồng bộ được; số dòng thay đổi ngoài dự kiến. Không quay lại vì một route mới lỗi, do chưa client nào dùng.

## 6. Bốn route mới cần kiểm

`GET /v1/sync/changes/review-log`, `GET /v1/knowledge/progress`, `GET /v1/knowledge/due`, `POST /v1/privacy/delete-knowledge` (không token thì không xoá gì). Kiểm có token để ở WP7, trên tài khoản thử.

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

Mở khoá: V3.8 với dữ liệu dev, WP7. **Chưa** phát hành extension 0.4.0. Đồng ý đồng bộ vẫn do PO bật lại (D12).
