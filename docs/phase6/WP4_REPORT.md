# WP4 — Knowledge Sync (Phase 6B, Track B) — Báo cáo

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6b-wp4` (worktree riêng), nhánh gốc `feature/phase6b-parallel-base` (từ checkpoint WP1.2 `4c8db4c`) |
| Commit | `6624c4e` DB 0013 · `f64ff7a` eos-api 0.2.0 · `fb7ebbc` extension đồng bộ nhật ký ôn + C-12 · `31ecf83` xoá theo nhóm, CSV, PATCH thiết bị, thông báo nâng cấp · commit áp quyết định PO Q1/Q2 (2026-12-20, xem §6) |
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
  **Thiết bị khác tự xoá theo (PO Q1, 2026-12-20)** — xem §6.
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
| C-12 | Đạt (PO đã quyết Q1: tự xoá theo) | Máy xoá → máy chủ có bia mộ → thiết bị khác đang bật đồng bộ kiến thức **tự xoá** bản cục bộ ở lần kéo kế tiếp và hiện thông báo đếm số mục (EXT10, WP4-S2/S3). Ngoại lệ và chi tiết ở §6. Ghi chú lịch sử: bản đầu của WP4 dùng thẻ xung đột "đã xoá trên máy chủ" (hành vi Phase 5) và đưa câu hỏi Q1 cho PO |

Thay đổi kỳ vọng test có chủ ý (không nới assertion): `lac-copilot/tests/unit/cloudSync.test.js` "xoá trên máy không bị kéo về lại…" trước đây
khẳng định máy chủ **giữ** mục đã xoá trên máy; theo C-12 nay khẳng định máy chủ **xoá**, và thêm mục đối chứng không bị xoá.

## 3. Kiểm thử (đã chạy thật, cục bộ, 2026-12-20)

| Bộ | Môi trường | Kết quả |
|---|---|---|
| central-db pgTAP + Node | container riêng Track B `eosdb-wp4` (`supabase/postgres:17.12.0.006`, cổng 54332), DB test `eos_*` | **391/391** pgTAP + **78/78** Node (gồm `100_wp4_knowledge_sync` 34) |
| backend | stack local: Postgres 13 migration (DB 0.3.2) + GoTrue + SMTP giả + gateway; Chromium cho EXT/FE | **80/80** (gồm `wp4` W0–W6 + W4b; EXT3b mã eos-api **0.1.0 thật** từ git `4c8db4c`; EXT3c; EXT8–EXT11) |
| edge smoke | Supabase edge-runtime (Deno) local | **7/7** |
| extension | Node + fake-indexeddb; jsdom; Playwright Chromium + extension thật trên mock STUDY4, mạng ngoài bị chặn | **334/334** = 265 unit + 28 DOM + 41 E2E (sau Q1; trước Q1: 333/333) |

Test mới của WP4: pgTAP `100` (34); backend `wp4.test.js` (8), EXT3c, EXT8, EXT9, EXT10, EXT11 (EXT3b viết lại; EXT10/EXT11 viết lại theo Q1); extension `wp4TrackB` (10 unit, gồm WP4-S2 viết lại + WP4-S3 mới theo Q1),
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

## 6. Quyết định của PO (2026-12-20)

Câu hỏi đã gửi: **Q1 (C-12)** — thiết bị khác nhận bia mộ kiến thức thì hỏi (thẻ "đã xoá trên máy chủ") hay tự xoá? **Q2** — áp 0013 cùng G1
hay một cửa riêng trước G2?

**Q1 = "Tự xoá theo".** Đã cài đặt và kiểm thử ở local (`cloudSync.js` `_pullTombstones` → `_autoDeleteKnowledge`):
- Khi kéo bia mộ loại `knowledge` mà máy còn bản cục bộ và đồng bộ kiến thức đang BẬT → xoá bản cục bộ trong một giao dịch, kèm thẻ xung đột
  và nhật ký ôn của mục đó. **Không** ghi event `KNOWLEDGE_DELETED` → không sinh lệnh xoá ngược lên máy chủ.
- Ngoại lệ — **giữ** bản cục bộ, không hỏi: (a) mục đã được đánh dấu "chỉ trên máy này" (`localOnly`), gồm trường hợp chính máy này vừa ra lệnh
  "Chỉ trên máy chủ" (`deleteServerKnowledge` đánh dấu các mục khớp bộ lọc `kept_after_server_delete` → máy ra lệnh không tự xoá bản của mình và
  không gửi lại); (b) đồng ý đồng bộ kiến thức đang tắt → không kéo bia mộ kiến thức; bật lại thì lần kéo sau xoá theo (WP4-S3).
- Ghi chú và câu cần ôn (không phải kiến thức) **vẫn** dùng thẻ hỏi như Phase 5.
- Minh bạch: thẻ đồng bộ hiện `#cloud-remote-deletes` "N mục kiến thức đã được xoá trên máy này vì bạn đã xoá chúng ở thiết bị khác" + nút
  "Đã hiểu" (`CLOUD_DISMISS_NOTICE kind: 'remote_knowledge_deletes'`). Câu chữ hộp xác nhận xoá nêu rõ thiết bị khác sẽ tự xoá.
- Rủi ro chấp nhận: một lần xoá nhầm lan sang mọi thiết bị đang bật đồng bộ kiến thức; dữ liệu đã xoá không tự khôi phục (nguyên tắc dự án).
  Giảm thiểu: hộp xác nhận nêu phạm vi trước khi xoá; xuất JSON/CSV trước khi xoá hàng loạt.
- Test: unit `cloudSync` (bia mộ knowledge + localOnly giữ), `wp4TrackB` WP4-S2 (A server-only giữ bản, B tự xoá, không lệnh ngược) và
  WP4-S3 (consent tắt/bật lại); backend EXT10 (B tự xoá, không thẻ hỏi) và EXT11 (máy ra lệnh giữ bản, không thẻ hỏi).

**Q2 = "Gộp vào G1".** `WP1_G1_MIGRATION_PLAN.md` cập nhật: G1 = 0011 + 0012 + 0013 trong một phiên, một PAT; thêm SHA 0013
(`e43551dd…a6ebdcc`), bước 0/1/5/6 (13/13, DB 0.3.2, kiểm quyền EXECUTE 3 hàm mới), điều kiện dừng 12/0.3.1, phục hồi bằng migration 0014.
Công cụ `remote.mjs`, `remote-deploy.mjs`, `g1-restore-rehearsal.mjs` đã hỗ trợ 13/0.3.2 từ trước — không đổi mã. **Chưa chạy gì trên remote**;
G1 vẫn cần WP1.2 + 0013 được nghiệm thu, PO duyệt bằng câu ở §1.2 của kế hoạch và PAT mới ngắn hạn.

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
| G1 | Áp migration 0011 + 0012 + 0013 (PO Q2: gộp) lên `english-os-dev` theo `WP1_G1_MIGRATION_PLAN.md`; cần nghiệm thu + PAT mới quyền tối thiểu | Chờ PO |
| G2 | Deploy `eos-api` 0.2.0 lên dev (sau G1; `remote-deploy.mjs check` phải xanh) | Chờ PO |
| — | Phát hành extension 0.4.0 | Chỉ sau G2 |
