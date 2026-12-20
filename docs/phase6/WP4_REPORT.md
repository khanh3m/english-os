# WP4 — Knowledge Sync (Phase 6B, Track B) — Báo cáo

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6b-wp4` (worktree riêng), nhánh gốc `feature/phase6b-parallel-base` (từ checkpoint WP1.2 `4c8db4c`) |
| Commit | `6624c4e` DB 0013 · `f64ff7a` eos-api 0.2.0 · `fb7ebbc` extension đồng bộ nhật ký ôn + C-12 · `31ecf83` xoá theo nhóm, CSV, PATCH thiết bị, thông báo nâng cấp |
| Phiên bản | DB **0.3.2** (13 migration) · backend `eos-api` **0.2.0** · extension giữ **0.4.0** / schema 1.3.0 / IndexedDB v3 (C-01, C-10) |
| Trạng thái | Hoàn thành **ở mức local**. **Chưa** deploy, **chưa** áp migration lên Supabase, **chưa** tích hợp chính thức với Track A. Đồng bộ từ xa cho người dùng thật **chưa** hoạt động |
| Dữ liệu | Chỉ dữ liệu tổng hợp. Không dùng dữ liệu STUDY4 thật |
| Baseline V3.6 | SHA-256 `6f6f8724…ae89` không đổi |

## 1. Đã làm

### 1.1 Database — migration tiến 0013 (`20261221000100_knowledge_sync_v2.sql`, SHA-256 `e43551dd1e4d…6ebdcc`)
- `eos.pull_review_log(p_after, p_limit)` — kéo nhật ký ôn theo con trỏ cho thiết bị khác.
- `eos.list_my_knowledge(p_after, p_limit)` — kho kiến thức hình dạng 1.3 kèm `normalizedKey` cho trang web (T5).
- `eos.delete_my_knowledge_by_filter(p_types, p_from, p_to, p_confirm)` — xoá theo loại và/hoặc khoảng thời điểm tạo `[from, to)`, bia mộ
  `user_request`, nhật ký ôn đi kèm, ghi `privacy_requests` `delete_selected`. Lỗi `22023`: `confirmation_required`, `filter_required`,
  `invalid_types`, `invalid_range`, `invalid_cursor`.
- Không thêm bảng (không cần cập nhật RLS/catalog bảng). `db_version` 0.3.2. Mọi hàm `SECURITY DEFINER`, `search_path = ''`, chỉ `authenticated`.
- Công cụ: `remote.mjs` biết 13 migration / 0.3.2 (sửa thêm `history_rows` đếm từ `20261216000100`); `remote-deploy.mjs` DB_STATES 13;
  diễn tập G1 (`g1-restore-rehearsal`) LATEST 0.3.2. Không chạy lệnh remote nào.

### 1.2 Backend `eos-api` 0.2.0
| Hạng mục | Nội dung |
|---|---|
| Kiểm phiên bản DB (C7) | `MIN_DB_VERSION = 0.3.0`; route có `minDb` riêng (route 0013 → 0.3.2). Đọc `eos.db_meta` trong giao dịch người dùng, đệm 60 s. Thấp hơn → 503 `db_version_unsupported` + `Retry-After: 300`. `/health` không cần DB |
| `capabilities` | `GET /v1/sync/status` ghi đè: `apiVersion: "0.2.0"`, `knowledgePull: "client_schema"`, `reviewLogSync` = DB ≥ 0.3.2 |
| `clientSchema` | `GET /v1/sync/changes/{type}`, `GET /v1/entities/{type}/{key}` — bỏ trống = hình dạng 1.2 (client 0.3.x), `1.3.0` = đủ trường |
| Nhật ký ôn | `POST /v1/sync/review-log` (lô 1..50, idempotent, phát lại `replayed: true`), `GET /v1/sync/changes/review-log` (0.3.2) |
| Kho web | `GET /v1/knowledge` → `list_my_knowledge` khi DB ≥ 0.3.2; DB 0.3.0–0.3.1 lùi về `pull_entities(…, '1.3.0')` |
| Quyền riêng tư | `POST /v1/privacy/delete-knowledge` (0.3.2, `confirm: DELETE_KNOWLEDGE_SELECTION`, nhóm giới hạn `privacy` 5/giờ) |
| Thiết bị | `PATCH /v1/devices/{deviceId}` → `eos.touch_device` (đã có từ 0011): thiết bị báo phiên bản sau nâng cấp để `upgradeRecommended` đúng |
| Công cụ deploy | `remote-deploy.mjs check` chặn 0.2.0 trên DB 10/0.2.0, nhận 11–13 (cảnh báo khi < 0.3.2); smoke nhận 0.1.0 (dev hiện tại) và 0.2.0 |
| Tài liệu máy đọc | `docs/phase5/OPENAPI.json` 32 route; `docs/phase5/API_REFERENCE.md` §3.1 |

Không route 0.1 nào đổi hình dạng phản hồi.

### 1.3 Extension (giữ 0.4.0, không đổi schema/IDB/manifest)
- **Đồng bộ nhật ký ôn hai chiều** khi máy chủ báo `reviewLog` + `apiVersion ≥ 0.2.0` (đẩy) và `reviewLogSync` (kéo); phát lại SRS cục bộ;
  lượt ôn của mục cha đã xoá/không có → bỏ (`parent_missing`); vượt giới hạn → bỏ (`review_log_limit`). Lượt ôn bị từ chối vĩnh viễn không tạo thẻ xung đột.
- **Tự hợp nhất trường dẫn xuất**: hai máy cùng ôn (chỉ khác `learningStatus`/`mastery`/`updatedAt`) → không xung đột giả; sửa nội dung đồng thời
  vẫn là xung đột cho người dùng chọn (không LWW).
- **Kéo kiến thức theo schema client**: gửi `clientSchema=1.3.0` (lỗi thật lộ ra khi EXT3b chạy mã backend 0.1.0 thật — đã sửa).
- **C-12 lan truyền xoá**: mỗi `KNOWLEDGE_DELETED` khi đồng bộ kiến thức BẬT → lệnh xoá máy chủ bền (≤ 10 mục: `DELETE` từng khoá; > 10:
  một `POST /v1/privacy/delete-records` ≤ 500 khoá để không cạn hạn mức privacy). Không hồi tố mục xoá khi đồng bộ đang tắt. Lỗi → giữ lệnh, giãn cách.
- **Xoá kiến thức theo nhóm** trên máy (loại ≤ 10 và/hoặc khoảng ngày tạo; bắt buộc ≥ 1 điều kiện; một giao dịch; mỗi mục một
  `KNOWLEDGE_DELETED` kèm nhật ký ôn) và **xoá trên máy chủ theo bộ lọc** (kiểm bộ lọc trước khi gọi mạng; không xoá dữ liệu trên máy).
- **Xuất CSV** (C-07): UTF-8 BOM, CRLF, RFC 4180, chặn công thức (`= + - @`, tab, CR → thêm `'`), enum gốc, chỉ mục đã xác nhận.
- **Phiên bản thiết bị / thông báo nâng cấp**: `PATCH` một lần mỗi phiên bản; thông báo chỉ khi máy chủ khuyến nghị bản mới hơn; không chặn đồng bộ.
- **Thông điệp mới (C-09, chỉ trang extension)**: `LAC_PRIVACY_DELETE_KNOWLEDGE`, `LAC_EXPORT_CSV`, `LAC_CLOUD_DELETE_SERVER_KNOWLEDGE`.
- **Side panel** (chỉ trong `renderData()`/`cloudCard()` theo bảng sở hữu): thẻ "Kho kiến thức: xuất CSV & xoá theo nhóm" đặt **cuối** tab Dữ liệu
  (không đổi thứ tự thẻ có sẵn); form giữ trạng thái khi side panel render lại; hộp xác nhận nêu phạm vi (chỉ máy này / máy chủ + thiết bị khác
  khi đồng bộ kiến thức bật); phạm vi "Chỉ trên máy chủ" chỉ hiện khi đã đăng nhập. Thẻ đồng bộ: thông báo nâng cấp, lượt ôn/lệnh xoá chờ.
  Thông điệp tiếng Việt cho `db_version_unsupported`, `filter_required`, `invalid_types`, `invalid_range`. Ảnh: `lac-copilot/docs/screenshots/wp4/`.

## 2. Đối chiếu contract

| ID | Kết quả | Ghi chú / sai lệch |
|---|---|---|
| C-01 | Giữ | Không thêm trường/store, IDB v3, extension 0.4.0 |
| C-05 | Đạt, có bổ sung | (a) `reviewLogSync` = DB ≥ 0.3.2 thay vì luôn `true` — để backend 0.2 trên DB 0.3.0/0.3.1 không quảng bá route chưa có. (b) Kiểm `db_version` **theo request (đệm 60 s)** thay vì "khi khởi động": Edge Function không có pha khởi động chạy được truy vấn có danh tính; kết quả tương đương (503 trước mọi xử lý). (c) Thêm `PATCH /v1/devices/{id}` (không có trong danh sách C-05; dùng hàm `touch_device` sẵn có của 0011) |
| C-06 | Đạt | `db_version_unsupported` qua HTTP; `review_log_limit`, `review_conflict`… là lý do từ chối theo mục (không phải lỗi HTTP); mã client mới có thông điệp tiếng Việt |
| C-07 | Đạt | Test WP4-CSV (unit) + WP4-E1 (E2E tải file thật) |
| C-08 | Giữ | Không thêm khoá cài đặt |
| C-09 | Đạt | Thêm `CLOUD_DELETE_SERVER_KNOWLEDGE` (thuộc không gian `CLOUD_*` của Track B) |
| C-10 | Đạt | Backend 0.2.0, DB 0.3.2 |
| C-11 | Giữ | Không đổi giới hạn độ dài |
| C-12 | Đạt, **một điểm cần PO quyết** | Máy xoá → máy chủ có bia mộ → thiết bị khác nhận bia mộ qua **thẻ xung đột "đã xoá trên máy chủ"** và người dùng chọn xoá bản cục bộ (EXT10), chứ không tự xoá. Đây là hành vi sẵn có của Phase 5 (không bao giờ tự xoá dữ liệu trên máy khi chưa hỏi). Xem câu hỏi Q1 §6 |

Thay đổi kỳ vọng test có chủ ý (không nới assertion): `lac-copilot/tests/unit/cloudSync.test.js` "xoá trên máy không bị kéo về lại…" trước đây
khẳng định máy chủ **giữ** mục đã xoá trên máy; theo C-12 nay khẳng định máy chủ **xoá**, và thêm mục đối chứng không bị xoá.

## 3. Kiểm thử (đã chạy thật, cục bộ, 2026-12-20)

| Bộ | Môi trường | Kết quả |
|---|---|---|
| central-db pgTAP + Node | container riêng Track B `eosdb-wp4` (`supabase/postgres:17.12.0.006`, cổng 54332), DB test `eos_*` | **391/391** pgTAP + **78/78** Node (gồm `100_wp4_knowledge_sync` 34) |
| backend | stack local: Postgres 13 migration (DB 0.3.2) + GoTrue + SMTP giả + gateway; Chromium cho EXT/FE | **80/80** (gồm `wp4` W0–W6 + W4b; EXT3b mã eos-api **0.1.0 thật** từ git `4c8db4c`; EXT3c; EXT8–EXT11) |
| edge smoke | Supabase edge-runtime (Deno) local | **7/7** |
| extension | Node + fake-indexeddb; jsdom; Playwright Chromium + extension thật trên mock STUDY4, mạng ngoài bị chặn | **333/333** = 264 unit + 28 DOM + 41 E2E |

Test mới của WP4: pgTAP `100` (34); backend `wp4.test.js` (8), EXT3c, EXT8, EXT9, EXT10, EXT11 (EXT3b viết lại); extension `wp4TrackB` (9 unit),
`wp4Router` (1 DOM), `wp4Data` (1 E2E 280 px). Không test nào bị skip hay xoá. Ảnh E2E sinh lại trong `docs/screenshots` đã được khôi phục
(chỉ giữ ảnh mới `screenshots/wp4/`).

Lệnh tái hiện (Track B):
```bash
cd central-db && EOS_DOCKER_CONTAINER=eosdb-wp4 EOS_DB_ADMIN_URL=postgresql://postgres:postgres@127.0.0.1:54332/postgres EOS_DB_URL=postgresql://postgres:postgres@127.0.0.1:54332/eos_test npm test
```
```bash
cd backend && node scripts/stack.mjs up --recreate && npm test && npm run edge:smoke
```
```bash
cd lac-copilot && npm test
```

## 4. Tương thích
Cập nhật ở `docs/phase6/WP1_COMPATIBILITY_MATRIX.md`: C4 (EXT3b với mã 0.1.0 thật), C5 (đã test thật ở local), C6 (đã test ở tầng HTTP, chưa
chạy gói 0.3.1 thật qua 0.2), C7 (503 + chặn deploy), C8 mới (backend 0.2 trên DB 0.3.0/0.3.1: route 0013 → 503, client chỉ đẩy nhật ký ôn).

## 5. Bảo mật & quyền riêng tư
- Không đổi secret, cấu hình Supabase, signup, cron, manifest key. Không thêm quyền extension.
- Thông điệp ghi mới chỉ nhận từ trang extension (DOM `wp4Router`: content script → `extension_only`, không lộ CSV).
- Xoá trên máy chủ theo bộ lọc cần chuỗi xác nhận ở UI (`XOA KIEN THUC`) và ở API (`DELETE_KNOWLEDGE_SELECTION`); bộ lọc rỗng bị từ chối ở cả ba tầng
  (client, backend, DB). Không bao giờ "xoá tất cả" ngầm qua bộ lọc.
- CSV chặn công thức (CSV injection). CSV/JSON không chứa bản nháp, mục bị từ chối, email, token hay định danh STUDY4.
- Danh tính luôn từ JWT; không route nào nhận `user_id`. Mọi ghi qua hàm `SECURITY DEFINER`.

## 6. Câu hỏi cho PO
- **Q1 (C-12):** Khi một máy xoá mục kiến thức và đồng bộ kiến thức đang bật, thiết bị khác hiện **hỏi** trước khi xoá bản cục bộ (thẻ "đã xoá trên
  máy chủ"). Giữ như vậy (an toàn, khớp nguyên tắc "không tự xoá dữ liệu trên máy") hay cho phép **tự xoá** khi bản cục bộ không có sửa đổi chưa đồng bộ?
- **Q2:** Áp 0013 cùng đợt G1 (0011 + 0012 + 0013) hay tách G1 rồi một cửa riêng cho 0013 trước G2? Backend 0.2 chạy an toàn trên 0.3.0/0.3.1 (C8)
  nhưng thiếu kéo nhật ký ôn và xoá theo bộ lọc.

## 7. Giới hạn đã biết / chưa làm
- Chưa chạy gói extension **0.3.1 thật** qua backend 0.2 (C6 mới kiểm ở tầng HTTP).
- Khoảng ngày khi xoá theo nhóm dùng **nửa đêm giờ máy** của trình duyệt; máy chủ nhận mốc RFC 3339 tương ứng.
- Hạn mức `privacy` 5/giờ áp cho xoá theo bộ lọc và cho lệnh xoá hàng loạt > 10 mục (C-12) — người dùng xoá nhiều đợt lớn trong một giờ sẽ thấy lệnh
  chờ và thử lại sau (W4b).
- Thẻ "Kho kiến thức: xuất CSV & xoá theo nhóm" chưa có kiểm tra axe riêng; bố cục 280 px đã kiểm (không tràn ngang).
- V3.7 / `frontend/` không đổi ở WP4 (`/v1/knowledge` 0.2 vẫn trả các trường V3.7 dùng — W4); trang hiển thị kho 1.3 thuộc WP8.
- Chưa tích hợp với nhánh Track A (WP2/WP3). Việc tích hợp chính thức chờ WP1.2 được nghiệm thu và PO phê duyệt.

## 8. Việc cần phê duyệt riêng (không tự làm)
| Cửa | Việc | Trạng thái |
|---|---|---|
| G1 (+0013) | Áp migration 0011, 0012 (và 0013 theo Q2) lên `english-os-dev` theo `WP1_G1_MIGRATION_PLAN.md`; cần PAT mới quyền tối thiểu | Chờ PO |
| G2 | Deploy `eos-api` 0.2.0 lên dev (sau G1; `remote-deploy.mjs check` phải xanh) | Chờ PO |
| — | Phát hành extension 0.4.0 | Chỉ sau G2 |
