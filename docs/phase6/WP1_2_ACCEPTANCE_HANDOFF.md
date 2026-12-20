# WP1.2 — Gói bàn giao nghiệm thu độc lập (Wave 3)

Tài liệu dành cho bên nghiệm thu độc lập (Codex / Antigravity / IDA Wave 3). Bên thực hiện WP1.2 **không** tự nghiệm thu.

## 1. Đối tượng nghiệm thu

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6b-wp1-2` |
| Commit nghiệm thu | `4c8db4c79a6229ba5394326766abeb061dfe71d8`, hoặc commit mới nhất của nhánh nếu sau này chỉ có thêm tài liệu |
| Baseline | `f64d572bf793f01652746f18d97af72543601bab` (WP1.1) |
| Phạm vi diff | `f64d572..4c8db4c`: 6 commit, 97 file |
| Commit mã | `aa7ca31` (D1), `080c832` (D2), `2efb1a7` (D3), `c2f11f9` (D4). Từ `cd309ab` trở đi chỉ có tài liệu và bằng chứng |
| Migration mới | `central-db/supabase/migrations/20261219000100_wp1_2_stabilization.sql`, SHA-256 `13f3154cfd4bc48efbb6452cef32e86289b8c4df2898e4a2536d4e3269a5a18f` |
| Migration không đổi | 0001–0011. 0011 giữ SHA-256 `ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff` |
| Baseline V3.6 | SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` |

Tài liệu cần đọc, theo thứ tự (đều trong `docs/phase6/`):

1. `WP1_2_REMEDIATION_REPORT.md`
2. `WP1_2_FINDING_CLOSURE_MATRIX.md`
3. `WP1_2_TEST_REPORT.md`
4. `WP1_2_MULTI_DEVICE_SYNC_REPORT.md`
5. `WP1_2_SECURITY_PRIVACY_REPORT.md`
6. `WP1_2_TECHNICAL_DEBT.md`
7. `WP1_G1_MIGRATION_PLAN.md`

Log gốc nằm ở `wp1_2-evidence/`.

## 2. Tái hiện

Mọi lệnh đều chạy local, dùng dữ liệu tổng hợp, không cần mạng ngoài hay quyền cloud.

**Cần có:** container `supabase/postgres:17.12.0.006` tại 127.0.0.1:54322, image `postgres:17-alpine` (cho TLS1–3), Docker và Node 22.

**Kết quả mong đợi:**

| Bộ | Kết quả |
|---|---|
| Extension | 322 (255 unit + 27 DOM + 40 E2E) |
| DB | 357 pgTAP + 78 Node |
| Backend | 67 |
| Smoke | 7 |
| **Tổng** | **831** |

```bash
cd lac-copilot && npm ci && npm test
```

```bash
cd central-db && npm ci && npm test
```

```bash
cd backend && npm ci && node scripts/stack.mjs up && npm test
```

```bash
cd backend && npm run edge:smoke
```

Sau khi chạy E2E và backend, khôi phục ảnh chụp màn hình được sinh lại:

```bash
git checkout -- lac-copilot/docs/screenshots docs/phase5/screenshots
```

### Probe IDA Wave 1 + 2

Kết quả mong đợi: **41/44**. Ba FAIL còn lại đã được giải thích ở ma trận §5.

Probe gốc thuộc commit `4015272`. Một số probe gốc sập hoặc tự kẹt khi gặp hành vi đúng sau khi sửa. `scripts/wp1_2/make-ida-harness.py` sinh harness cho các probe đó; phần đầu file có hướng dẫn. Harness chỉ bọc lời gọi, không đổi điều kiện PASS/FAIL. Đề nghị bên nghiệm thu **tự kiểm** điều này: so sánh probe gốc với file `*.harness.mjs` được sinh ra.

### Bằng chứng "trước" trên baseline

Với test gọi hàm mới chưa có trên baseline, file test gốc không nạp được trên `f64d572`. Có hai biến thể chỉ dùng API cũ trong `wp1_2-evidence/baseline-variants/`.

Cách chạy:

1. Tạo worktree tại `f64d572`.
2. Chép hai file biến thể vào `backend/tests/`.
3. Dựng stack **từ worktree đó**: xoá database `eos_stack` trước, rồi chạy `node scripts/stack.mjs up --recreate`.

Lưu ý: sau đó phải dừng tiến trình `smtp-sink.mjs` của worktree trước khi dựng lại stack từ nhánh chính. Nếu không, mã OTP rơi vào thư mục của worktree và test sẽ FAIL vì lý do môi trường.

## 3. Đề nghị soi kỹ

Đây là những chỗ rủi ro cao nhất, hoặc là quyết định thiết kế của bên thực hiện.

| # | Điểm | Vì sao |
|---|---|---|
| 1 | Thứ tự khoá trong 0012: advisory (người dùng + loại thực thể) → thiết bị → dòng thực thể | Kiểm deadlock, hiệu năng (TD-11), và tương tác với khoá F-06 `eos:knowledge_cap:` |
| 2 | `apply_snapshot` so dữ liệu con (`scalar_same` / `child_same`) | Đảm bảo không biến `stale_snapshot` hợp lệ thành `update`, và client cũ không gửi `_tags` / `_children` không bị coi là thay đổi |
| 3 | EOS10: `SyncPolicy.resyncCutoff` và đánh dấu `localOnly` | Biên RTT 60 s; chế độ bảo thủ khi backend cũ; rủi ro tồn dư TD-03 (đồng hồ bị chỉnh giữa lúc tạo và lúc resync) |
| 4 | TLS `connectionConfig` | Thử thêm đường vòng ngoài OPS1–OPS3: biến thể mã hoá URL, `options=`, socket Unix, IPv6 loopback |
| 5 | Nguồn IP `xff-rightmost` / 1 hop | Đây là **giả định chưa xác minh** trên Supabase thật (TD-04) |
| 6 | Đổi đặc tả `resultMatching` (IDA-03-002) | Xác nhận đây là đổi đặc tả hợp lý, không phải nới assertion (TEST_REPORT §3) |
| 7 | `transactionControlStatements` | Thử thêm cách che giấu `BEGIN` / `COMMIT`. `BEGIN ATOMIC` bị chặn có chủ đích (TD-07) |
| 8 | Lan cờ testData và gỡ cờ (IDA-03-001) | Dữ liệu cũ đã lệch; nhập lại bản xuất |
| 9 | `delete_my_account_data` chạy lại (`alreadyDeleted`) | Bản ghi `privacy_requests` ẩn danh có làm mất dấu vết kiểm toán cần thiết không |
| 10 | Nâng cấp DB có dữ liệu 10 → 12 và dừng ở 11 | M1, PROBE-A, G1R-1; kế hoạch G1 §3 |

## 4. Ranh giới khi nghiệm thu

Các ranh giới này giữ nguyên như các đợt trước:

- Không sửa nhánh `feature/phase6b-wp1-2`. Báo cáo đặt ở nhánh riêng của bên nghiệm thu.
- Không merge, không tạo PR vào `main`.
- Không kết nối, migration hay deploy lên Supabase cloud. Không đổi secret, signup hay cron.
- Không dùng dữ liệu STUDY4 thật.
- Không sửa baseline V3.6.

## 5. Trạng thái sau nghiệm thu

| Kết quả | Việc tiếp theo |
|---|---|
| Đạt | PO quyết định G1 (0011 + 0012) theo `WP1_G1_MIGRATION_PLAN.md`. G1 cần PO phê duyệt và một PAT mới quyền tối thiểu, thời hạn ngắn, thu hồi sau G1. Sau đó mới đến deploy backend (TD-02) và vận hành 5B (TD-01); mỗi bước cần phê duyệt riêng |
| Có finding mới | Sửa bằng migration tiến **0013**, nếu 0012 đã được nghiệm thu hoặc đã áp ở bất kỳ đâu ngoài local. Không sửa 0012 tại chỗ khi chưa được PO đồng ý |
