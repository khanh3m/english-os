# Kiến trúc đồng bộ — LAC Copilot v0.3.0 ↔ ENGLISH OS backend v0.1.0

> Trạng thái: **đã triển khai và kiểm thử trên stack CỤC BỘ** (PostgreSQL + GoTrue + gateway Node). **Chưa** chạy trên Supabase cloud,
> **chưa** kiểm thử trên STUDY4 thật. Không có đồng bộ từ xa nào đang hoạt động cho người dùng thật.

## 1. Nguyên tắc

| Nguyên tắc | Cách thực hiện |
|---|---|
| Cục bộ là nguồn đầu tiên | Mọi dữ liệu ghi vào IndexedDB `lac-copilot` trước; đồng bộ chỉ là bản sao có đồng ý. |
| Mặc định TẮT | Hai đồng ý riêng `remote_sync_activity` / `remote_sync_knowledge`, mặc định OFF. Đăng nhập ≠ đồng ý. |
| Không tự gửi lịch sử | Chỉ dữ liệu tạo **trong cửa sổ đồng ý** của đúng tài khoản được gửi. Lịch sử trước đó cần bật riêng "Gửi cả dữ liệu cũ". |
| Không bao giờ xoá âm thầm | Không event/thực thể chưa đồng bộ nào bị xoá do lỗi, quá số lần thử hay đổi tài khoản; chỉ đổi trạng thái (`dead`, `abandoned`) và hiển thị. |
| Không dữ liệu nào tự quay lại sau khi xoá | EOS10 `generationCutoff` + `localDeleted` + bia mộ (§7). |
| Không last-write-wins | Revision tối ưu (optimistic) + hàng xung đột cho người dùng quyết định (`SYNC_CONFLICT_MODEL.md`). |
| Ack sau COMMIT | Máy chủ chỉ trả biên nhận sau khi giao dịch commit; client chỉ đánh dấu `synced` khi có biên nhận. |

## 2. Thành phần (extension)

```
service-worker.js
 ├─ AuthStore (IndexedDB lac-auth)  — phiên Supabase, tài khoản, cửa sổ đồng ý; KHÔNG dùng chrome.storage cho token
 ├─ AuthClient                       — OTP email, làm mới token single-flight (biên 60 s), lỗi 4xx → xoá phiên + reauth
 ├─ ApiClient                        — fetch duy nhất tới /functions/v1/eos-api (Authorization: Bearer, apikey publishable)
 ├─ BatchStore (store syncBatches)   — lô bền: batchId, itemIds, payloadHash, attempts, nextAttemptAt, status
 ├─ SyncEngine.syncDurable           — đẩy event theo lô bền; lớp retry theo mã lỗi máy chủ
 ├─ CloudSync                        — điều phối: trạng thái, thiết bị, đồng ý, thực thể, kéo về, xung đột, EOS10, xuất
 └─ SyncPolicy                       — quyết định cửa sổ/đủ điều kiện, toWire/eventToWire, băm chuẩn hoá, đóng gói lô
```

Mọi lời gọi mạng chạy trong service worker. Side panel chỉ gửi message `LAC_CLOUD_*` (chỉ nhận từ trang của chính extension).
`securityStatic.test.js` kiểm: chỉ `authClient.js` và `apiClient.js` được gọi `fetch`.

## 3. Kích hoạt đồng bộ

| Nguồn | Hành vi |
|---|---|
| `chrome.alarms` `lac-sync` | mỗi 5 phút (lần đầu sau 1 phút) → `runSync('alarm')` |
| `runtime.onStartup` / khởi động SW | `ensureAlarm` → `runSync('boot')` → `continueExport()` |
| sự kiện `online` | `runSync('online')` |
| người dùng bấm "Đồng bộ ngay" | `LAC_CLOUD_SYNC_NOW` |
| sau khi bật đồng ý | lượt chạy ngay |

`CloudSync.run` là **single-flight**: nhiều trigger đồng thời dùng chung một lượt. `runSync` chạy tuần tự cloud → legacy (legacy chỉ
khi trạng thái `local_only/signed_out/paused/reauth`).

## 4. Một lượt `CloudSync.run`

1. Không cấu hình / không phiên → `local_only` / `signed_out`, không gọi mạng.
2. `GET /v1/sync/status?deviceId=` → thiết bị không còn (null) → đăng ký lại; `revoked` → dừng (`paused`), **giữ dữ liệu, không retry**;
   `resyncRequired` → xử lý EOS10 (§7); máy chủ đã thu hồi đồng ý → tắt đồng ý cục bộ tương ứng.
3. Event: tối đa 20 lô/lượt (`syncDurable`).
4. Thực thể theo `PUSH_ORDER = session → result → note → review_item → knowledge`, tối đa 10 lô/loại/lượt.
5. Kéo về `note`, `review_item`, `knowledge` (`/v1/sync/changes/{type}`, ≤ 20 trang/lượt) + bia mộ (`/v1/sync/tombstones`).
   Nếu `status.changeCursor` (bộ đếm thay đổi đơn điệu của người dùng) bằng `pullSeenCursor` ghi sau lượt kéo hoàn chỉnh trước →
   bỏ qua bước này (lượt rảnh chỉ còn 1 yêu cầu). Giá trị lấy ở đầu lượt nên thay đổi trong lượt luôn dẫn tới một lượt kéo sau đó;
   EOS10 đặt lại `pullSeenCursor`.
6. Trạng thái tổng: `synced` chỉ khi không còn gì chờ, không xung đột, không lỗi. Chip xanh **chỉ** cho `synced`.

## 5. Lô bền (batchId ổn định)

```
pending ──(due + đủ điều kiện)──► lô mới {batchId=uuid, itemIds, payloadHash} ──► markInflight(itemIds)
   ▲                                    │ POST /v1/sync/events {deviceId, batchId, events}
   │                                    ├─ 200 biên nhận → acked→synced, rejected→failed/dead, lô=done(receipt)
   │                                    ├─ lỗi mạng/5xx/429 → lô giữ NGUYÊN batchId + payload, attempts++, nextAttemptAt
   └────────── event về pending ◄───────┴─ reauth/consent → giữ lô, chờ
```

- Lô được ghi vào IndexedDB **trước** khi gửi → mất phản hồi, SW bị dừng, hay trigger đồng thời đều gửi lại **cùng batchId + cùng payload**.
  Máy chủ phát lại biên nhận (`replayed: true`) — kiểm bằng EXT2 trên máy chủ thật.
- Lô thuộc ngữ cảnh `(accountId, deviceId, epoch)`. Đổi thiết bị/epoch → `abandoned` (event về `pending`, không mất).
- Giới hạn: 50 mục/lô, ≤ 1 MiB − 16 KB/lô, ≤ 64 KB/event, ≤ 512 KB/thực thể. Event quá lớn → `dead` `event_too_large` (hiển thị, không xoá).

### Lớp retry (mã lỗi máy chủ → hành vi client)

| retry | Mã | Hành vi |
|---|---|---|
| `backoff` | network, 5xx, `rate_limited`, `service_unavailable` | attempts++, chờ `max(backoff, Retry-After)`; backoff = 30 s·2^(n−1), jitter ±20 %, tối đa 6 h |
| `reauth` | `auth_required`, `auth_invalid` | giữ lô, event về pending, trạng thái `reauth` |
| `consent` | `consent_required` | giữ lô, chờ đồng ý |
| `never` | `device_revoked`, `not_configured`, `permission_missing` | dừng (`stopped`), giữ dữ liệu |
| `never` (khác) | lỗi hợp lệ hoá | lô `abandoned`, event `dead` kèm mã (hiển thị, thử lại thủ công được) |
| `register_device` | `device_not_registered` | đăng ký thiết bị lại |
| `resync` | `resync_required` | EOS10 (§7) |
| `diagnose` | `batch_id_conflict` | bỏ lô, tạo lô mới với batchId mới, ghi chẩn đoán |
| `split` | `payload_too_large` | bỏ lô, giảm kích thước lô một nửa |
| `user_action` | `too_many_devices` | báo người dùng thu hồi thiết bị cũ |
| `restart_export` | `export_restart_required` | xuất lại từ đầu |

Quá 20 lần thử → lô `abandoned`, event `dead` với lý do `max_attempts:<mã>`; người dùng bấm "Thử lại" để đưa về pending.
Event `inflight` quá 120 s (SW chết giữa chừng) được đưa lại về pending.

## 6. Cửa sổ đồng ý và đủ điều kiện

- Mỗi tài khoản có danh sách cửa sổ `{scope: activity|knowledge, from, to|null}`. Bật đồng ý mở cửa sổ; tắt đồng ý / đăng xuất đóng cửa sổ.
- `inWindow(w, t) = t >= from && (to == null || t <= to)` — mốc đóng **tính cả** (bản ghi tạo cùng mili-giây với lúc đăng xuất thuộc
  tài khoản cũ; lỗi biên phát hiện bởi EXT5).
- `knownToAccount` (đã có revision máy chủ cho tài khoản đó) → được gửi cập nhật bất kể cửa sổ (vẫn cần đồng ý của loại đó đang bật).
- Thứ tự quyết định: chưa đồng ý → không; trước `generationCutoff` → không; knownToAccount → có; trong cửa sổ của tài khoản này → có; trong cửa sổ tài khoản khác → không; còn lại → chỉ khi `includeHistory`.
- "Gửi cả dữ liệu cũ" (`includeHistory`) chỉ áp dụng cho bản ghi **không thuộc cửa sổ của tài khoản khác**.
- Phiên `ACTIVE` chỉ gửi khi đứng yên ≥ 10 phút hoặc đã kết thúc. HEARTBEAT không bao giờ gửi (DB-009).
- Trường chỉ-trên-máy của session không gửi: `tabIds`, `lastTabId`, `eventCount`, `resultSummary`. `nextSequence` **được gửi** vì
  DATA_SCHEMA bắt buộc (lỗi phát hiện bởi FE2 — xem CHANGELOG).

## 7. EOS10 — xoá toàn bộ trên máy chủ

1. Người dùng (bất kỳ thiết bị nào) gọi `delete-all` → máy chủ tăng `dataGeneration`, ghi `dataClearedAt`.
2. Thiết bị khác nhận `resync_required` → `_handleResync`:
   lấy `/v1/me.profile.dataClearedAt` → abandon mọi lô của tài khoản → xoá `entitySync`/`conflicts` của tài khoản →
   đặt `generationCutoff = dataClearedAt` → con trỏ kéo về = 0 → hiển thị thông báo.
3. **Sau đó** mới `POST /v1/sync/acknowledge-generation`.
4. Bản ghi tạo trước `generationCutoff` không bao giờ được gửi lại; dữ liệu cục bộ vẫn còn trên máy.

Giới hạn đã biết: so sánh `createdAt` (đồng hồ client) với `dataClearedAt` (đồng hồ máy chủ) — lệch đồng hồ lớn có thể làm bản ghi sát
mốc bị xếp sai phía (`KNOWN_LIMITATIONS.md`).

## 8. Đăng xuất và chuyển tài khoản

- Đăng xuất: dừng đồng bộ, đóng cửa sổ, xoá phiên/token; **giữ** dữ liệu cục bộ và hàng đợi; không gửi hàng đợi sang tài khoản khác.
- Đăng nhập tài khoản B: lô của A không được dùng (khác `accountId`); dữ liệu trong cửa sổ của A không bao giờ gửi cho B (EXT5).

## 9. Xuất dữ liệu đám mây

Manifest `GET /v1/privacy/export` (asOf, dataGeneration, sections) → từng trang `GET /v1/privacy/export/{section}?asOf&generation&after`.
Tiến độ lưu bền → tiếp tục sau khi SW khởi động lại; thế hệ đổi giữa chừng → `export_restart_required` → xuất lại từ đầu.

## 10. Kiểm thử liên quan

Unit `cloudSync.test.js` (21), `syncPolicy.test.js` (7), `syncEngine`/`eventQueue` (Phase 3 + mới); tích hợp trên stack thật
`backend/tests/extension.test.js` EXT1–EXT5, `frontend.test.js` FE2. Chi tiết số liệu ở `PHASE5_TEST_REPORT.md`.
