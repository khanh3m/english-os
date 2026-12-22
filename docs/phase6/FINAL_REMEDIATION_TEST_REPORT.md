# Phase 6C Final Remediation — Báo cáo kiểm thử

Chạy thật 2026-12-22 ở local (PostgreSQL 17.12 image Supabase, GoTrue thật, Chromium, mã extension thật), dữ liệu tổng hợp. **Developer Verified —
Independent QA Pending.** Không chạy trên Supabase remote hay STUDY4 thật.

## 1. Regression

| Bộ | Kết quả | So với 1115 | Mã đã chạy | Log (`fr-evidence/`) |
|---|---|---|---|---|
| pgTAP | **433 / 433** | 427 → 433 | `4254be8` | `regression-db.txt` |
| Node DB | **118 / 118** | 108 → 118 (FR-1…FR-10) | `4254be8` | `regression-db.txt` |
| Extension unit | **358 / 358** | không đổi | `4254be8` | `regression-extension.txt` |
| Extension DOM | **32 / 32** | không đổi | `4254be8` | `regression-extension.txt` |
| Extension E2E | **90 / 90** | 82 → 90 (VD-1…VD-8) | `4254be8` | `regression-extension.txt` |
| Backend | **105 / 105** | 101 → 105 (LT1–LT4) | `d8e0f29` | `regression-backend.txt` |
| Edge smoke | **7 / 7** | không đổi | `4254be8` | `regression-edge-smoke.txt` |
| **Tổng** | **1143 / 1143**, 0 skip | +28 | | |

`d8e0f29` chỉ khác `4254be8` ở dữ liệu mẫu của hai test backend và tài liệu; mã sản phẩm, migration và extension giống hệt. Vì vậy DB, extension và
edge không chạy lại sau commit đó.

**Lần chạy backend đầu tiên: 103/105.** FE8-2 và P3 thất bại vì chạy lúc 00:10 giờ Việt Nam (lượt ôn mẫu "2–3 giờ trước" rơi sang hôm qua). Đã sửa dữ liệu
mẫu, không đổi assertion; đạt 105/105 lúc 00:11, trong chính khung giờ lỗi. Đây là lỗi test có sẵn, không phải lỗi sản phẩm.

## 2. Lặp E2E

Toàn bộ E2E (90 test) × **5 vòng liên tiếp**: **450 / 450**, 0 thất bại, 0 skip. `e2e-loop-5x.txt`.

## 3. Trước và sau

| Test mới | Trên mã cũ | Sau khi sửa |
|---|---|---|
| FR-1, FR-3, FR-4 | deadlock 30/30 vòng mỗi loại | 0 deadlock |
| FR-2 | đã đạt trên 0016 — giữ làm hồi quy, không phải bằng chứng sửa lỗi | đạt |
| VD-1…VD-8 | 0/8. VD-5 thất bại một phần do phụ thuộc bước cấu hình ở VD-4 | 8/8 |
| LT1, LT2, LT4 | thất bại | đạt |
| LT3 | đã đạt (thông báo tiếng Anh có chữ "timeout") | đạt |

Assertion cũ chỉ đổi ở hằng số gói: 16 → 17, `0.3.5` → `0.3.6`, danh sách SHA. Không test nào bị xoá, skip hay nới. Q2-2 chặt hơn: lỗi giả lập nay ở **mọi** bước
11…17.

## 4. Chạy lại probe QA

Lấy nguyên từ nhánh QA, chạy ở thư mục tạm, không sửa nhánh QA.

| Probe | Kết quả | Log |
|---|---|---|
| Codex `reload.cjs` | 18/18 | `after-codex-reload.txt` |
| Codex `reload.cjs` với `QA_TIMER=1` (chu kỳ nền thật) | 6/6 | `after-codex-reload-timer.txt` |
| Codex `panel.cjs` | 18/18 | `after-codex-panel.txt` |
| Codex `note.cjs` | ghi chú giữ đủ, đúng 1 bản | `after-codex-note.txt` |
| Codex `dashboard.mjs` | 13/13 | `after-codex-dashboard.txt` |
| Codex `retry.mjs` | 503 + backoff + Retry-After cả hai kiểu. Lần đầu dừng vì thiếu mật khẩu DB local; đạt khi đặt `PGPASSWORD` | `after-codex-retry.txt` |
| Antigravity DEEP-01…10 | 10/10 PASS; DEEP-04 0/30 deadlock | `after-ag-deep.txt` |
| Antigravity G1M | 6/6 PASS | `after-ag-g1-migration-probes.txt` |
| Antigravity SRS | 10/10 PASS | `after-ag-g1-srs-v2-adversarial.txt` |
| Antigravity REH/COMPAT | 6/6 PASS | `after-ag-g1-rehearsal-compat-probes.txt` |

Probe Antigravity ghim gói 16 file nên cần hai bản vá hằng số (`antigravity-deep-0017.patch`, `antigravity-g1-audit-0017.patch`). Đây là developer tự chạy probe của
QA, **không** thay cho nghiệm thu độc lập.

## 5. Diễn tập G1 (local)

- 10 → 17 từng bước, có dữ liệu; ở mỗi bước 11…17: lỗi giả lập → rollback nguyên vẹn → verify → áp tiếp (Q2-2).
- Sao lưu → khôi phục → áp gói trên bản khôi phục, đích 0.3.6; ảnh chụp trước = sau, parity 0 (G1R-1…3, DEEP-10, REH-01…03).
- Backend 0.1 và extension 0.3.1 thật chạy với DB sau gói (COMPAT-01, 02).

## 6. Checksum

`fr-evidence/checksums.sha256`: 0001–0016, V3.6, V3.7, V3.8 và demo trùng từng dòng với `fs-evidence/checksums.sha256`. Dòng mới: 0017 và gói xem trước.

## 7. Chưa kiểm

Supabase remote; STUDY4 thật; độ trễ xếp hàng của 0017 dưới tải nhiều thiết bị; bản nháp email/OTP trong bộ nhớ lưu trữ (mới rà mã nguồn); trình đọc màn hình thật.
