# WP1.2 — Báo cáo đồng bộ nhiều thiết bị

> **Phạm vi:** Mọi kết quả dưới đây chạy trên **PostgreSQL local** (`supabase/postgres:17.12.0.006`), qua đúng các hàm `SECURITY DEFINER` mà backend gọi. Phía extension dùng mô phỏng (`fakeEos`).
>
> Migration 0012 **chưa áp** lên `english-os-dev`. Không có tuyên bố nào ở đây rằng đồng bộ từ xa đã hoạt động.

## 1. Thay đổi trong migration 0012 liên quan tới đồng bộ

| # | Thay đổi | Finding |
|---|---|---|
| 1 | **Tuần tự hoá lô ảnh chụp theo người dùng + loại thực thể.** `ingest_entity_snapshots` lấy `pg_advisory_xact_lock(hashtextextended('eos:snapshot:'‖type‖':'‖uid))` trước khi xử lý lô. Riêng kiến thức giữ khoá `eos:knowledge_cap:` của WP1.1 F-06, nên không phát sinh thứ tự khoá mới.<br>Thứ tự khoá cố định: advisory (lô) → dòng thiết bị → dòng thực thể (`for update`) → khoá chặn trùng. Thứ tự này loại bỏ deadlock giữa hai lô.<br>Kết quả: hai thiết bị gửi cùng bản ghi mới không còn va chạm khoá chính (`23505`). Thiết bị đến sau thấy dòng đã có và đi qua nhánh so sánh / cập nhật bình thường. | IDA-04-001 |
| 2 | **So sánh cả dữ liệu con.** `apply_snapshot` tính `scalar_same` và `child_same`:<br>– Thẻ kiến thức: so `knowledge_tags_canon` với `knowledge_tags_stored`.<br>– Phiên: so instance + khoảng thời gian, qua `session_children_canon` với `session_children_stored`.<br>Quy tắc:<br>– Chỉ dữ liệu con khác, cùng `updatedAt` → **update**.<br>– Cùng `updatedAt` nhưng cột vô hướng khác → `stale_snapshot` (như cũ).<br>– Client cũ không gửi `_tags` / `_children` → không so dữ liệu con (giữ hành vi cũ). | IDA-04-002 |
| 3 | **Giới hạn thiết bị.** `register_device` khoá dòng `profiles … for update` trước khi đếm. Giới hạn 20 000 mục kiến thức đã được khoá ở WP1.1 F-06, nên WP1.2 không sửa lại. | IDA-04-003 |
| 4 | **Miền giá trị kết quả.** `result_summary_bounds_error`: số đếm ≥ 0; đúng / sai / bỏ trống ≤ tổng; tỷ lệ trong [0, 100]. Vi phạm → `invalid_field:summary` / `invalid_field:manualSummary`.<br>Quy tắc này chỉ áp cho dữ liệu nhận mới. CHECK của bảng giữ nguyên, nên khôi phục bản sao lưu cũ không bị hỏng. View lọc phòng thủ các dòng cũ nằm ngoài miền. | IDA-04-004 |
| 5 | **Dữ liệu thử nghiệm và senseKey.** Các view phân tích loại kết quả / mục ôn thuộc phiên `test_data`. `v_knowledge_duplicates` bỏ testData và nhóm theo `sense_key`, thêm cột `sense_key` ở cuối view. | IDA-04-005 |
| 6 | **Định dạng thời gian.** `try_timestamptz` dùng cùng hợp đồng RFC 3339 với `DATE_TIME` của extension. | CODEX-QA-03 |

## 2. Bảy kịch bản bắt buộc

Các kịch bản được kiểm bằng `central-db/tests/node/wp1_2_multidevice.test.js`.

| Kịch bản (brief §E) | Test | Kết quả trên `f64d572` | Kết quả trên `c2f11f9` | Điều được chứng minh |
|---|---|---|---|---|
| Hai thiết bị gửi cùng bản ghi | **MD1**: 2 thiết bị × 8 vòng, chèn đồng thời cùng phiên mới | **FAIL**: `constraint:learning_sessions_pkey`, `retryable:false` | PASS | Không còn lỗi khoá chính; đúng 1 dòng; không mục nào bị từ chối vĩnh viễn |
| | **MD9**: cùng `eventId` từ hai thiết bị đồng thời | PASS | PASS | 1 `accepted` + 1 `duplicate`; không có `event_conflict` sai |
| Hai thiết bị đồng thời sửa kiến thức | **MD2**: cả hai gửi `baseRevision 1` | PASS | PASS | Đúng 1 bên thắng; bên kia nhận `revision_conflict` (`retryable: true`); thử lại với revision mới thì được nhận |
| Mất phản hồi sau khi server đã commit | **MD3** | PASS | PASS | Gửi lại cùng `batchId` → phát lại đúng biên nhận đã lưu. Gửi lại 5 lần với `batchId` mới → `duplicate`, không tạo dòng mới |
| Retry nhiều lần không sinh bản ghi trùng | MD3 + MD1 + MD9 | — | PASS | Số dòng không đổi sau mọi lần thử lại |
| Không làm mất dữ liệu con | **MD4**: chỉ đổi thẻ / chỉ đổi khoảng thời gian | **FAIL**: coi là `unchanged`, thay đổi mất im lặng | PASS | Thay đổi được nhận và lưu; ảnh chụp cũ hơn → `stale_snapshot` |
| | **MD5** | PASS | PASS | Sửa cột vô hướng giữ nguyên thẻ và instance; client cũ không gửi khoá con thì không bị coi là đổi |
| Client cũ và client mới cùng hoạt động | **MD6**: client 1.2 và client 1.3 cùng sửa một mục | PASS | PASS | Các cột 1.3 (`senseKey`, `context`, `learningStatus`) không bị client cũ xoá (cơ chế F-02 của WP1.1, kiểm lại) |
| RLS và cách ly người dùng | **MD7** | PASS | PASS | Cùng khoá bản ghi ở hai người dùng → hai dòng riêng; RLS không cho đọc chéo |
| Concurrency giới hạn thiết bị | **MD8**: đang có 19 thiết bị, 8 lần `register_device` đồng thời | **FAIL**: vượt giới hạn 6 lần | PASS | Đúng 20 thiết bị hoạt động; 7 lần bị từ chối `too_many_devices` |

Bổ sung bằng probe IDA-04 (harness), 8/8 PASS:

- P04-01: 15 vòng, không có từ chối vĩnh viễn.
- P04-02: dữ liệu con.
- P04-03: thiết bị 19 → 20.
- P04-04: miền kết quả.
- P04-05: dữ liệu thử nghiệm và từ đồng âm.
- P04-08: RLS, SQL injection, DST, dump/restore không lệch.

## 3. EOS10: không hồi sinh dữ liệu đã xoá (IDA-05-002)

**Lỗi cũ.** `_handleResync` dùng `Math.min(clearedAt, this.now())` để quyết định bản ghi nào "thuộc thế hệ cũ". Trên thiết bị có đồng hồ nhanh 15 phút, dữ liệu tạo trước mốc xoá trên máy chủ mang giờ máy lớn hơn `clearedAt`. Vì vậy nó bị coi là dữ liệu mới và được gửi lại lên máy chủ: dữ liệu đã xoá bị "hồi sinh".

**Cách sửa: không chỉ sửa phép so sánh.**

1. **Đo lệch đồng hồ.** `GET /v1/me` nay trả `serverTime`. Extension ghi giờ máy `t0` (trước khi gửi) và `t1` (khi nhận), rồi tính `SyncPolicy.resyncCutoff`:
   - skew = (t0 + t1)/2 − serverTime;
   - cutoff = ceil(clearedAt + skew + (t1 − t0)/2), chặn trên bởi t1.

   Sai số khứ hồi được cộng theo hướng an toàn: nghi ngờ thì coi là dữ liệu cũ. Chế độ này ghi là `skew_corrected`.
2. **Chế độ bảo thủ.** Khi không đo được thì dùng cutoff = t1, tức mọi bản ghi đang có trên máy đều coi là thuộc thế hệ cũ. Các trường hợp không đo được:
   - máy chủ cũ không có `serverTime`;
   - RTT > 60 s;
   - `clearedAt` > `serverTime`;
   - giá trị không hợp lệ.
3. **Đánh dấu theo bằng chứng đồng bộ.** Bản ghi nào đã có `entitySync` revision (nghĩa là đã lên máy chủ ở thế hệ cũ) được đánh dấu `localOnly: true, localOnlyReason: 'before_server_deletion'`, **bất kể giờ máy**. Bản ghi đó không được gửi lại, kể cả khi người dùng sửa sau này.
4. **Không xoá dữ liệu local.** Bản ghi thuộc thế hệ cũ chỉ bị ngừng đồng bộ và vẫn nằm trên máy (không bị xoá — D3-3, D3-4, D3-5 kiểm bản ghi cũ vẫn còn trong IndexedDB). Đúng yêu cầu brief: "không tự động xoá vĩnh viễn dữ liệu local khi chưa chứng minh an toàn".
5. **Không mất dữ liệu mới hợp lệ.** Event / kiến thức tạo **sau** mốc xoá (sau khi đã hiệu chỉnh lệch) vẫn được gửi. Test EOS10 có từ trước (yêu cầu điều này) vẫn PASS.
6. Side panel hiển thị thông báo resync với `clearedAt`, `cutoff`, `cutoffMode`, `skewMs`.

**Bằng chứng.**

| Test | Nội dung | Trên `f64d572` | Sau sửa |
|---|---|---|---|
| D3-1 | Thiết bị nhanh / chậm | FAIL (hàm chưa có) | PASS |
| D3-2 | Chế độ bảo thủ | FAIL (hàm chưa có) | PASS |
| D3-3 | Thiết bị nhanh 15 phút: event trước mốc không quay lại; event sau mốc vẫn gửi | **FAIL — tái hiện hồi sinh** | PASS |
| D3-4 | Máy chủ cũ không có `serverTime` | FAIL | PASS |
| D3-5 | Kiến thức đã đồng bộ ở thế hệ cũ → `localOnly`, không gửi lại khi sửa | FAIL | PASS |
| W12-6 | `/v1/me` trả `serverTime` lệch < 5 s | FAIL (biến thể baseline: không có `serverTime`) | PASS |
| P05-02 (probe gốc) | — | FAIL | PASS |

Cả 5 test D3 đều FAIL trên `f64d572`: D3-3, D3-4, D3-5 do hành vi; D3-1, D3-2 vì hàm `resyncCutoff` chưa tồn tại. W12-6 FAIL trên mã cũ (biến thể chỉ dùng API cũ) vì `/v1/me` chưa trả `serverTime`.

**Rủi ro còn lại.** Xem `WP1_2_TECHNICAL_DEBT.md` TD-03.

- Nếu đồng hồ thiết bị được **chỉnh lại** giữa lúc tạo bản ghi (chưa đồng bộ) và lúc resync, cutoff đo được ở thời điểm resync có thể không khớp với giờ đã ghi lúc tạo.
- Trước khi deploy backend có `serverTime`, extension 0.4.0 chạy ở chế độ bảo thủ: an toàn về quyền riêng tư, nhưng dữ liệu tạo trước lần resync đầu tiên trên thiết bị đó sẽ chỉ còn trên máy.

## 4. Xoá tài khoản chạy lại được (IDA-05-001)

**Lỗi cũ.** Thứ tự xoá là: bước DB `delete_my_account_data` → bước xoá danh tính Auth. Nếu bước Auth lỗi, lần thử lại chạy lại bước DB, chèn `privacy_requests(user_id)` trong khi hồ sơ đã bị xoá → lỗi FK `23503`. Tài khoản bị kẹt vĩnh viễn.

**Sửa (0012).** `delete_my_account_data` khoá hồ sơ trước. Nếu hồ sơ đã bị xoá: ghi yêu cầu ẩn danh (`user_id NULL`) và trả `alreadyDeleted: true` để backend tiếp tục bước Auth. Hàm cũng xoá `api_rate_counters` của người dùng theo `uid:%` (IDA-04-006).

**Bằng chứng.**

- S5 (pgTAP): xoá hai lần.
- W12-1: Auth lỗi lần 1 → 503; thử lại → 200, Auth được xoá.
- P05-01, P04-06: PASS.

## 5. Điều kiện để có hiệu lực trên dev

| Thành phần | Điều kiện |
|---|---|
| §1, §4 (phía DB) | G1: áp 0011 + 0012. Cần PO duyệt theo `WP1_G1_MIGRATION_PLAN.md` |
| `serverTime`, analytics, IP limiter, export generation 0 | Deploy lại `eos-api`. Cần phê duyệt; backend vẫn 0.1.0 cho đến WP4 |
| EOS10 phía client | Phát hành extension 0.4.0. Thứ tự bắt buộc: DB 0.3 → backend 0.2 → extension 0.4.0 |
