# Gói phát hành cuối Phase 5B (WP0 — C12)

Phạm vi: **Development** (`english-os-dev`). Không phải bản production. Không chứa `.env`, khoá, token, dump database hay dữ liệu học tập thật.

| File | Nội dung |
|---|---|
| `english-os-phase5b-f145047-source.zip` | Toàn bộ mã nguồn tại commit `f145047` (trừ `release/` và `*.zip`) — 317 file |
| `PHASE5B_RELEASE_MANIFEST.json` | Commit, tree, phiên bản thành phần, danh sách file kèm SHA-256 |
| `SHA256SUMS.txt` | Checksum các file giao (gồm gói `lac-copilot` v0.3.1 và V3.7 handoff đã có từ trước) |
| `english-os-v3.7-connected-handoff.zip` | Gói bàn giao V3.7 (đã có từ §16.2) |

## Kiểm checksum (từ thư mục gốc repo)

```bash
sha256sum -c release/phase5b/SHA256SUMS.txt
```

## Tái tạo gói mã nguồn

```bash
git archive --format=zip --prefix=english-os-phase5b-f145047/ -o /tmp/eos-5b.zip f145047 -- . ':(exclude,glob)release/**' ':(exclude,glob)**/release/**' ':(exclude,glob)**/*.zip'
```

Với git 2.43.0 kết quả trùng từng byte (đã kiểm hai lần, cùng SHA-256). Phiên bản git khác có thể nén khác byte; khi đó so từng file với `files[]` trong manifest.

## Đã kiểm khi đóng gói (2026-12-18, đã chạy thật)
- Danh sách file trong zip khớp `git ls-tree f145047` (sau khi loại `release/` và `*.zip`); SHA-256 từng file khớp nội dung blob trong git.
- SHA-256 của baseline V3.6 trong gói = `6f6f8724…ae89` (không đổi).
- Quét chuỗi giống bí mật: chỉ có một JWT **giả** trong `lac-copilot/tests/unit/qaV031Regression.test.js` (dùng để test bộ làm sạch chẩn đoán).
- Mã extension không đổi từ `143db49` tới `f145047` → giữ nguyên `lac-copilot-v0.3.1-*.zip`.
- **Chưa** chạy lại các bộ test từ chính gói này.
