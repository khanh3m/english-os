# G1-B — phiếu hậu kiểm cho PO

Ngày 2026-12-27. PO báo G1-A và G1-B đã xong. **Trong repo chưa có nhật ký hay kết quả nào chứng minh**, và phiên cloud không đọc được dev (token quản trị cũ đã hết hạn, trả 401). Phiếu này lấy bằng chứng bằng **một câu SQL chỉ đọc**. Không cần token, không ghi gì.

**Giữ đồng bộ ở trạng thái tạm dừng trên mọi thiết bị cho tới khi Claude xác nhận đạt.**

## 1. Chạy câu hậu kiểm (2 phút)

1. Supabase Dashboard → `english-os-dev` → SQL Editor.
2. Dán toàn bộ [`g1-post-verify.sql`](https://github.com/khanh3m/english-os/blob/feature/mvp-release/central-db/scripts/sql/g1-post-verify.sql), bấm Run.
3. Sao chép ô `g1_post_verify`, gửi vào chat.

Kết quả chỉ có số đếm, phiên bản và mốc giờ. Không có email, định danh hay nội dung học.

| Trường | Phải là |
|---|---|
| `pass` | `true` |
| `migrations`, `checksum_ok` | 17 và 17 |
| `db_version`, `srs_version` | `0.3.6`, `2` |
| `dup_events`, `dup_results`, `resurrected`, `acked_but_missing` | 0 |
| `dup_knowledge` | Chỉ để xem: mục trùng có từ trước G1 được giữ nguyên |

## 2. So với trước G1

Chạy lại hai ảnh chụp của G1-A (`g1-integrity-snapshot.sql`, `g1-integrity-supplement.sql`), lưu thành `snapshot_sau_g1.json` và `supplement_sau_g1.json` trong thư mục `backups`, rồi chạy từng lệnh:

```powershell
(Get-Content -Raw backups\snapshot_truoc_g1.json).Trim() -ceq (Get-Content -Raw backups\snapshot_sau_g1.json).Trim()
```

```powershell
(Get-Content -Raw backups\supplement_truoc_g1.json).Trim() -ceq (Get-Content -Raw backups\supplement_sau_g1.json).Trim()
```

- [ ] Cả hai in `True`. `False` nghĩa là dữ liệu đã đổi: **không bật lại đồng bộ**, báo Claude.

Chỉ so được khi đồng bộ vẫn tạm dừng từ lúc sao lưu.

## 3. Ba mục còn lại

- [ ] [`g1-parity-check.sql`](https://github.com/khanh3m/english-os/blob/feature/mvp-release/central-db/scripts/sql/g1-parity-check.sql) cho `mismatches = 0`.
- [ ] Settings → Data API → Exposed schemas vẫn **không** có `eos`.
- [ ] Token dùng cho G1-B đã thu hồi.

## 4. Sau đó

Đạt đủ, và Antigravity rà xong `66c2f82`, thì mới bật lại đồng bộ: mở **một** thiết bị trước, chờ hàng đợi về 0, chạy lại câu ở mục 1, rồi mở các thiết bị còn lại.
