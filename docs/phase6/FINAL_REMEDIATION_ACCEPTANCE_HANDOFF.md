# Phase 6C Final Remediation — Bàn giao tái nghiệm thu

**Developer Verified — Independent QA Pending.** Developer không tự nghiệm thu. G1/G2/G3 chưa được phê duyệt.

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6c-final-remediation` (từ `ac005a5`) |
| Commit mã nguồn | `d8e0f296ba48859dedce27e45053ef59a152edf3` |
| DB | 17 migration, 0.3.6; 0017 SHA-256 `11a557e21d8d2e3fc7ceead8b64d20c1ce1b9df143578d4bb402734e848a0c6d` |
| Backend / extension | 0.2.0 / 0.4.0 — số phiên bản không đổi, chưa deploy, chưa phát hành |
| Gói extension xem trước | `fr-demo/lac-copilot-v0.4.0-final-remediation-preview-install.zip` (`fr-demo/SHA256SUMS.txt`). Thay bản `fs-demo` |
| Demo V3.8 | Không đổi: `wp8-demo/` |
| Checksum | `fr-evidence/checksums.sha256` |

Đọc theo thứ tự: [báo cáo](FINAL_REMEDIATION_REPORT.md), [ma trận](FINAL_REMEDIATION_CLOSURE_MATRIX.md), [kiểm thử](FINAL_REMEDIATION_TEST_REPORT.md).

## Antigravity — database, G1

1. **0017 là migration mới.** Nghiệm thu từ đầu, không kế thừa kết quả 0011–0016.
2. Tìm chu trình khoá còn sót: nạp ↔ nạp khác loại (event, session, result, knowledge, review-log), nạp ↔ bốn đường xoá.
3. Đánh giá việc xếp hàng theo loại dữ liệu có gây chờ quá mức không.
4. Kiểm SRS v2, Q1, consent, bia mộ, quyền và chữ ký hàm không đổi.
5. Đọc `WP1_G1_MIGRATION_PLAN.md` như người vận hành: có bước nào mâu thuẫn, thiếu hay chỉ sang gói cũ không.

Chạy lại probe của chính Antigravity. Hai bản vá **chỉ** đổi hằng số (17 file, 0.3.6, SHA, số bước); đọc diff trước khi áp:

```bash
git archive origin/antigravity/g1-final-requa scripts/g1-final-requa | tar -x && git archive c8b4787 scripts/g1-audit | tar -x
```
```bash
mkdir -p docs/g1-final-requa/evidence docs/g1-audit/evidence && git apply --unidiff-zero docs/phase6/fr-evidence/antigravity-deep-0017.patch && git apply --unidiff-zero docs/phase6/fr-evidence/antigravity-g1-audit-0017.patch
```
```bash
node scripts/g1-final-requa/g1-final-deep-probes.mjs
```
```bash
for f in g1-migration-probes g1-srs-v2-adversarial g1-rehearsal-compat-probes; do node scripts/g1-audit/$f.mjs; done
```

Bản vá `g1-audit` gồm cả phần đã có trong `fs-evidence/antigravity-0016.patch`; không áp cả hai. Một số nhãn in ra vẫn ghi "0.3.4/15": đó là chuỗi cố định của
probe gốc.

## Codex — side panel, backend

1. CX-FS-01: bỏ chọn dữ liệu thử, chờ làm mới nền, xuất JSON và CSV, đọc nội dung file.
2. CX-FS-02: nhập dở, blur, chuyển tab, chờ > 30 giây; Lưu, Huỷ, lưu lỗi; đổi tài khoản khi ô đang có và không có tiêu điểm.
3. Tìm ô nhập còn sót mà bản nháp vẫn mất. Danh sách đã rà ở báo cáo §3.
4. Khoá, email, OTP không xuất hiện trong `chrome.storage`, IndexedDB, console.
5. CX-FS-03: `retry.mjs`. Nếu PostgreSQL local yêu cầu mật khẩu, đặt `PGPASSWORD=postgres`.

## Chạy regression

```bash
cd central-db && npm ci && npm test
```
```bash
cd lac-copilot && npm ci && env -u AXE_CORE npm test
```
```bash
cd backend && npm ci && node scripts/stack.mjs up && npm test && npm run edge:smoke
```

`npm test` của `central-db` tự dựng lại `eos_test`. Muốn chạy riêng một file Node thì chạy `node scripts/db.mjs reset` trước: trên DB cũ ở 0.3.5, các test FR sẽ
thất bại (đúng như thiết kế). `eos_api` phải `NOLOGIN` trên cluster test.

## Cần PO

1. Chuyển Codex và Antigravity tái nghiệm thu.
2. Quyết định G1 chỉ sau khi 0017 được nghiệm thu độc lập. Developer dừng ở đây.
