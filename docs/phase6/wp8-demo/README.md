# Gói demo WP8 — Dashboard V3.8 (dữ liệu tổng hợp)

| Tệp | Là gì |
|---|---|
| `english-os-v3.8-demo-lac.html` | **Bản demo độc lập** — mở trực tiếp bằng trình duyệt (`file://`), không cần máy chủ, **không gọi mạng**. Mọi trang có nhãn **"BẢN DEMO · DỮ LIỆU MINH HOẠ"**. 19 mục kiến thức tiếng Anh tổng hợp tự soạn (không có nội dung STUDY4), 3 phiên, lịch ôn/lịch sử 6 tuần. Mọi lệnh ghi bị từ chối (`demo_read_only`). |

- Dựng lại: `node frontend/build-v38.mjs --demo` (nguồn: `frontend/src/v38-demo.js` + `v38.js` + `connected.*` trên nền V3.6).
- Bản demo **không** phải dữ liệu của ai và không phản ánh năng lực. Ngày tháng tính tương đối theo lúc mở.
- Bản dùng dữ liệu thật (cục bộ): `english-os-v3.8-connected-lac.html` ở gốc repo — xem `docs/phase6/WP8_ACCEPTANCE_HANDOFF.md`.
- Ảnh chụp bản demo: `docs/phase6/wp8/v38-demo-*.png`.
