# Báo cáo kiểm thử — Phase 5

> Tất cả số dưới đây là **kết quả chạy thật** ngày 2026-12-17 trong container phát triển (Linux, Node v22.23.5, Chromium Playwright có sẵn,
> Docker `supabase/postgres:17.12.0.006` + GoTrue). **Chỉ dữ liệu tổng hợp** (email `@example.test`). Không test nào bị skip; runner thất bại
> khi có test thất bại. **Không** có test nào chạy trên Supabase cloud hay STUDY4 thật.

## 1. Tổng hợp

| Bộ | Lệnh | Kết quả | So với trước Phase 5 |
|---|---|---|---|
| Extension — unit | `cd lac-copilot && npm test` | **173/173** | Phase 3: 141 → +32 (cloudSync 22, syncPolicy 7, cập nhật securityStatic/queue) |
| Extension — DOM | (cùng lệnh) | **27/27** | giữ nguyên số, cập nhật quyền `alarms` |
| Extension — E2E (Chromium thật, trang STUDY4 giả lập) | (cùng lệnh) | **38/38** | giữ nguyên số, thêm kiểm thẻ đám mây/alarm/nâng cấp từ v0.2.0 |
| **Extension tổng** | | **238/238** | Phase 3: 206 → giữ toàn bộ + mới |
| Database — pgTAP | `cd central-db && npm test` | **208/208** (6 file) | Phase 4: 160 → +48 (`060_phase5_support`) |
| Database — Node | (cùng lệnh) | **30/30** | giữ nguyên |
| **Database tổng** | | **238/238** | Phase 4: 190 |
| Backend + tích hợp | `cd backend && npm test` | **45/45** | mới |
| Edge smoke (mã `eos-api` trong `supabase/edge-runtime:v1.82.0`, Deno, cục bộ) | `cd backend && npm run edge:smoke` | **7/7** | mới |

Bộ test cũ không bị xoá hay nới điều kiện; các thay đổi test cũ chỉ để phản ánh thay đổi có chủ đích (phiên bản 0.3.0, quyền `alarms`,
DB_VERSION 2, `syncStatus` cố định "pending" trên đường truyền).

## 2. Backend (45)

| Nhóm | Test | Nội dung chính |
|---|---|---|
| AU1–AU8 | xác thực | OTP thật → ES256; thiếu/rác/hết hạn/sai iss-aud-role-sub/ẩn danh; khoá khác cùng kid, HS256, none; token trong URL; refresh xoay vòng; đăng xuất thu hồi refresh; log sạch |
| SY1–SY12 | đồng bộ | chưa đồng ý → 403; hợp đồng biên nhận + phát lại; `batch_id_conflict`; từ chối theo mục (HEARTBEAT → unknown_event_type); giới hạn 51 event/1 MiB/JSON hỏng/content-type; thiết bị thu hồi; revision (`revision_required`/`revision_conflict`); xoá một bản ghi → 410 + bia mộ, gửi lại → `deleted_on_server`; xoá toàn bộ → `resync_required`; lịch sử + thống kê ngày + tổng quan; xuất phân trang + `export_restart_required`; xoá chọn lọc |
| ISO1–ISO3 | cô lập | B không đọc/sửa/xoá dữ liệu A qua mọi route; pool 1 kết nối xen kẽ A/B không rò vai trò/claims; 20 request song song đúng chủ |
| HT1–HT7 | HTTP | 404/405, CORS allowlist, request ID, lỗi DB không lộ, rate limit DB + IP, trần phân trang |
| ACC1–ACC3 | tài khoản | xoá tài khoản khi chưa bật → 501; khi bật → xoá dữ liệu eos + người dùng Auth; chuyển tài khoản: token/thiết bị A không dùng được cho B |
| EXT1–EXT5 | **mã extension thật** (Node + fake-indexeddb) trên stack thật | luồng đầy đủ (gồm session — bắt lỗi `nextSequence`), mất phản hồi sau commit, hai thiết bị + xung đột, EOS10, chuyển tài khoản, lượt rảnh bỏ qua kéo về |
| FE1–FE4 | **trang V3.7 trong Chromium** | V3.6 không đổi + bản dựng tái lập/đảo ngược được từng byte; đăng nhập OTP, lịch sử thật, "—" khi chưa có dữ liệu, không XSS, chỉ gọi origin cho phép; cảnh báo `file://`; CSP + máy chủ tĩnh |
| MT1–MT3 | bảo trì | chỉ service_role; dọn biên nhận hết hạn không xoá event, gửi lại lô đã dọn vẫn idempotent; dọn bộ đếm rate limit |

## 3. Lỗi thật do test tích hợp phát hiện trong Phase 5

| Lỗi | Phát hiện bởi | Sửa |
|---|---|---|
| Event gửi thiếu `syncStatus` (DB bắt buộc) → `invalid_field:syncStatus` | EXT1 | `eventToWire` luôn gửi `syncStatus: 'pending'` |
| Bản ghi tạo cùng mili-giây với lúc đăng xuất lọt sang tài khoản sau | EXT5 | cửa sổ đóng tính cả mốc (`t <= to`) |
| Session gửi thiếu `nextSequence` (DB bắt buộc) → mọi phiên bị từ chối | FE2 (rồi bổ sung vào EXT1) | không bỏ `nextSequence` khi gửi (`07ef948`) |
| Lượt rảnh tốn 5 yêu cầu/5 phút | phân tích chi phí | bỏ qua kéo về khi `changeCursor` không đổi (`90cff36`) |
| Xung đột kép bị ghi đè lý do | unit cloudSync | giữ lý do gốc |

Máy chủ giả của unit test không kiểm schema → hai lỗi trường bắt buộc chỉ lộ ra khi chạy mã extension thật với DB thật. Đây là lý do bộ EXT/FE là bắt buộc.

## 4. Kiểm tra khác (chạy thật)

- `npm audit` (kể cả dev) — `backend`, `lac-copilot`, `central-db`: 0 lỗ hổng.
- Quét bí mật trong file đã track: không có giá trị khoá/JWT/mật khẩu thật (chỉ chuỗi giả trong test từ chối khoá bí mật).
- SHA-256 V3.6 trước/sau: `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` (không đổi). V3.7: `e0b509203b2d162999822f59fbecab4a1852461df94f44e167ce21e43b08eaf5`.
- Ảnh chụp E2E của side panel được cập nhật có chủ đích cho UI v0.3.0 (`07ef948`); ảnh V3.7 ở `docs/phase5/screenshots/`.

## 5. Chưa kiểm thử

- Supabase cloud (`english-os-dev`) — Level B, chờ phê duyệt; STUDY4 thật — Level C. Checklist: `PHASE5_REAL_WORLD_CHECKLIST.md`.
- Trình duyệt khác Chromium; Chrome trên máy người dùng; nhiều giờ chạy liên tục của service worker thật.

## 6. Cách chạy lại

```bash
(nohup dockerd >/tmp/dockerd.log 2>&1 &) ; docker start eosdb eos-gotrue   # môi trường có Docker
cd backend && npm ci && node scripts/stack.mjs up && npm test && npm run edge:smoke
cd ../central-db && npm ci && npm test
cd ../lac-copilot && npm ci && npm test && git checkout -- docs/screenshots
```

## 7. Bổ sung Phase 5B (chạy thật 2026-12-17, nhánh `feature/phase5b-supabase-cloud`)

Các mục trên là ảnh chụp lúc kết thúc Phase 5. Phase 5B thêm:
- **central-db nhóm R** (`tests/node/remote_apply.test.js`, 6 test): diễn tập request áp migration từ xa. central-db: 208 pgTAP + **36** Node.
- **backend nhóm TLS** (`tests/tls.test.js`, 3 test): ghim CA khi kết nối DB, chạy trên cả Node và Deno edge-runtime. backend: **48/48**.
- Edge smoke: 7/7.
- Tổng test tự động: 238 (extension) + 244 (central-db) + 48 (backend) = **530**, cộng 7 edge smoke = **537**.
