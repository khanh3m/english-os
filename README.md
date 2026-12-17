# english-os
ENGLISH OS – Learn with LAC | Personal AI English Learning System

## Thành phần
| Thư mục / file | Mô tả | Trạng thái |
|---|---|---|
| `english-os-v3.6-animated-lac.html` | Ứng dụng ENGLISH OS V3.6 (baseline, không sửa) | baseline |
| `lac-copilot/` | Extension Chrome **LAC Copilot v0.2.0** — ghi nhận phiên luyện đề STUDY4 **cục bộ** trên máy (IndexedDB) | Phase 3 — CONDITIONAL PASS, chưa kiểm thử trên STUDY4 thật |
| `central-db/` | **ENGLISH OS Central Database v0.1.0** — schema PostgreSQL/Supabase-compatible, RLS, nhập idempotent, xoá/xuất, test | Phase 4 — chỉ chạy cục bộ |
| `STUDY4_*.md`, `LAC_COPILOT_ARCHITECTURE.md` | Tài liệu kỹ thuật Phase 1 | tham khảo |

> **Đồng bộ từ xa chưa hoạt động.** Extension không gửi dữ liệu ra ngoài; database trung tâm chưa được triển khai production và chưa có backend
> kết nối hai bên. Phần đó thuộc Phase 5 (`central-db/docs/PHASE5_BACKEND_CONTRACT.md`).

## Bắt đầu
- Extension: `lac-copilot/README.md`, `lac-copilot/INSTALL_GUIDE.md`.
- Database: `central-db/README.md`.
- Quy tắc làm việc trong repo: `CLAUDE.md`.
