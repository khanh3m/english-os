# Extension 0.4.0-rc1 — gói ứng viên phát hành

Ngày 2026-12-26. PO duyệt D22. **Chưa phát hành.** Dùng cho WP7; nếu WP7 và phiếu kiểm Chrome thật đạt thì chính file này là gói R1.

| | |
|---|---|
| File | `lac-copilot-v0.4.0-rc1-install.zip` |
| SHA-256 | `b7cd654038babda8b87523821b2de8630ebe309e2856ed9a977094b2b13db6c3` |
| Số file extension | 56 |
| Phiên bản / schema / IndexedDB | 0.4.0 / 1.3.0 / v3 |
| Mã nguồn | Không đổi so với `819adc6` |

## Khác gì bản preview đã nghiệm thu

Chỉ `manifest.json` và tài liệu cài đặt:

1. `version_name` là `0.4.0`, bỏ nhãn "chưa phát hành".
2. Bỏ `127.0.0.1:54321` và `localhost:54321` khỏi quyền tuỳ chọn và CSP. Vì vậy gói này **không** nối được máy chủ thử trên localhost; dùng bản mã nguồn cho việc đó.
3. `INSTALL_GUIDE.md` viết lại cho 0.4.0. Thêm `SHA256SUMS.txt` cho từng file.

Không thêm quyền nào. Không có WP8c trong gói.

## Đã kiểm

| Kiểm | Kết quả |
|---|---|
| Unit + DOM chạy trên gói đã giải nén | 393/393, không bỏ qua test nào |
| E2E Chromium chạy trên gói đã giải nén | 91/91, gồm nâng cấp 0.3.1 → 0.4.0 và hạ cấp nhầm |
| Unit + DOM trên mã nguồn | 393/393 |
| Dựng lại hai lần | Cùng SHA-256 |
| So từng file với mã nguồn | Chỉ khác `manifest.json` |

Chưa kiểm: Chrome thật của PO, trang STUDY4 thật, đồng bộ với backend 0.2.0 trên cloud.

## Dựng và kiểm lại

```bash
cd lac-copilot && node tools/release.js --rc 1 --out /tmp/rc && sha256sum /tmp/rc/*.zip
```

```bash
LAC_EXT_DIR=<thư mục extension đã giải nén> node --test --test-concurrency=1 tests/unit/*.test.js tests/dom/*.test.js tests/e2e/*.test.js
```

SHA-256 phụ thuộc phiên bản công cụ `zip`; nếu lệch, so bằng `SHA256SUMS.txt` bên trong gói.

Bất kỳ thay đổi nào trong mã extension hoặc hướng dẫn cài đặt đều tạo gói mới (rc2) và phải chạy lại các kiểm ở trên.
