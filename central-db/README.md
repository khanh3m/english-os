# ENGLISH OS Central Database v0.2.0

Nền móng database trung tâm và bộ nhớ học tập cho ENGLISH OS – Learn with LAC (Phase 4, mở rộng ở Phase 5 bằng migration tiến 0010).
PostgreSQL, tương thích Supabase. **Chỉ chạy cục bộ** — chưa áp dụng lên Supabase cloud, chưa có production. Backend Phase 5 (`../backend`) và
extension v0.3.0 kết nối tới database này **trên stack cục bộ**; chưa có đồng bộ từ xa cho người dùng thật.

## Có gì
| Thư mục | Nội dung |
|---|---|
| `supabase/migrations/` | 17 migration, DB 0.3.6 (schema `eos`, 21 bảng, view, hàm — số đầy đủ ở `schema/eos_schema.json`; dev trên cloud vẫn 10 migration / 0.2.0; RLS, hàm nhập/xoá/xuất/kéo/bảo trì) |
| `supabase/tests/` | 13 file pgTAP |
| `supabase/seed.sql` | dữ liệu tổng hợp cho phát triển |
| `supabase/config.jsonc` | cấu hình Supabase CLI (sinh bằng CLI 3.6.0) |
| `tests/node/` | test Node (nhóm C, D, H, I) · `tests/fixtures/` dữ liệu tổng hợp |
| `scripts/` | `db.mjs` (reset/migrate/test/export), `backup.mjs`, `perf.mjs`, `gen-contract-mapping.mjs`, shim tương thích |
| `schema/` | bản xuất schema SQL + JSON (sinh tự động) |
| `docs/` | kiến trúc, ERD, catalog, ánh xạ hợp đồng, bảo mật, RLS, quyền riêng tư, đồng ý, migration, sao lưu, test, hiệu năng, hợp đồng Phase 5 |

## Chạy cục bộ
Cần: Docker, Node ≥ 20. Không cần tài khoản Supabase, không cần khoá API.

```bash
docker run -d --name eosdb -p 127.0.0.1:54322:5432 -e POSTGRES_PASSWORD=postgres supabase/postgres:17.12.0.006
```

```bash
npm ci
```

```bash
npm test
```

`npm test` xoá và tạo lại database dùng-một-lần `eos_test`, áp 17 migration, chạy 433 test pgTAP và 118 test Node
(runner tự `create extension if not exists pgtap` trong schema `extensions`; image Supabase có sẵn gói pgTAP).

Lệnh khác: `npm run db:migrate`, `npm run db:status`, `npm run schema:export`, `node scripts/backup.mjs backup|restore|verify …` (xem đầu file), `node scripts/perf.mjs`.
Với Supabase CLI đủ stack: `supabase start` rồi `supabase db reset` (áp migration + `seed.sql`) — **chưa kiểm thử** trong Phase 4 (xem KNOWN_LIMITATIONS).

## Nguyên tắc an toàn
- Script từ chối máy chủ không cục bộ; `reset` chỉ nhận database tên `eos_*`; khôi phục chỉ vào database **mới**.
- Không commit `.env`, khoá service-role, mật khẩu thật, bản dump hay bản xuất dữ liệu cá nhân (`.gitignore` chặn sẵn).
- Không sửa migration đã áp dụng — viết migration mới (runner kiểm checksum).
- Test chỉ dùng dữ liệu tổng hợp.

## Đọc tiếp
`docs/DATABASE_ARCHITECTURE.md` → `docs/DATA_CONTRACT_MAPPING.md` → `docs/DATABASE_SECURITY_REPORT.md` → `docs/PHASE5_BACKEND_CONTRACT.md`.
Kết quả kiểm thử: `docs/DATABASE_TEST_REPORT.md`. Giới hạn: `KNOWN_LIMITATIONS.md`. Nghiệm thu: `docs/PHASE4_ACCEPTANCE_REPORT.md`.
