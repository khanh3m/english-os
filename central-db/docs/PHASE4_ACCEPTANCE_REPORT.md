# PHASE 4 — ACCEPTANCE REPORT

**ENGLISH OS Central Database v0.1.0** · nhánh `feature/phase4-central-database` · ngày 2026-12-17

## 1. Kết luận: **CONDITIONAL PASS** (cho phạm vi Phase 4, chỉ cục bộ)

Phạm vi Phase 4 đã được triển khai và kiểm thử thật trên PostgreSQL 17 dùng đúng image của Supabase: 190/190 test pass, 0 skip; hồi quy
extension 206/206 pass; baseline không đổi. **Có điều kiện** vì:
1. Stack Supabase đầy đủ (GoTrue/PostgREST qua `supabase start`) **chưa chạy được** trong môi trường phát triển → cần chạy lại `npm test` và
   `supabase db reset` trên máy kéo được đủ image Supabase.
2. Cần người dùng nghiệm thu độc lập (rà soát tài liệu, chạy lại test).
3. Điều kiện của Phase 3 vẫn còn nguyên: **extension chưa được kiểm thử trên STUDY4 thật**.

**Không** tuyên bố sẵn sàng production. Không có production, không có đồng bộ từ xa.

## 2. Trạng thái theo hạng mục
Ký hiệu: ✅ Implemented + Tested successfully · 🟦 Static validation only · ⬜ Not tested · ⏳ Pending user approval · ➖ Out of scope

| # | Hạng mục brief | Trạng thái | Bằng chứng |
|---|---|---|---|
| 0 | Pre-flight (git, PR, 206 test, baseline) | ✅ | `PHASE4_PREFLIGHT_REPORT.md` |
| 1 | Baseline giữ nguyên, extension v0.2.0 không đổi | ✅ | SHA khớp; `git diff aad77aa -- lac-copilot` rỗng |
| 2 | Lựa chọn nền tảng + ADR, không trả phí, không production | ✅ / ➖ | `DATABASE_ARCHITECTURE.md` §2 ADR-0001 |
| 3 | Ánh xạ hợp đồng 1.0/1.1/1.2, 1.x tương lai, từ chối major mới | ✅ | `DATA_CONTRACT_MAPPING.md` (178 trường, sinh tự động); test nhóm I |
| 4 | Mô hình miền, ERD, catalog | ✅ / 🟦 | `DATABASE_ERD.md` (Mermaid — chưa render kiểm tra), `DATABASE_TABLE_CATALOG.md`; test A |
| 5 | Danh tính, thiết bị (không fingerprint) | ✅ | test A, B, G |
| 6 | Event store idempotent, giới hạn, cấm trường nhạy cảm | ✅ | test C, D, I |
| 7 | Phiên, không gộp, ma trận tái dựng | ✅ | test E; `DATABASE_ARCHITECTURE.md` §6 |
| 8 | Kết quả: provenance, unknown ≠ 0, không điểm quy đổi, testData | ✅ | test E |
| 9 | Kiến thức người dùng, không AI/embedding | ✅ | test E |
| 10 | Thống kê thời gian: hợp khoảng, nửa đêm, múi giờ, mẫu số | ✅ | test F |
| 11 | Nền tảng đồng bộ: ack sau commit; không endpoint HTTP | ✅ / ➖ | test C7; không có mã HTTP |
| 12 | Chiến lược xung đột theo thực thể | ✅ | test E; `DATABASE_ARCHITECTURE.md` §11 |
| 13 | Quyền riêng tư, đồng ý (không tự cấp) | ✅ / 🟦 | test G; `CONSENT_MODEL.md`, `DATA_PRIVACY_POLICY_DRAFT.md` (nháp, chưa rà pháp lý) |
| 14 | RLS: User A/B/anon/backend; view không rò | ✅ | test A, B; `DATABASE_SECURITY_REPORT.md`, `RLS_POLICY_MATRIX.md` |
| 15 | Xoá: chọn lọc, toàn bộ, tài khoản; không tự khôi phục | ✅ | test G |
| 16 | Migration: tiến, checksum, lỗi rollback, không reset DB có dữ liệu | ✅ | test H1–H5; `DATABASE_MIGRATION_GUIDE.md` |
| 17 | Phát triển cục bộ: `.env.example`, không bí mật | ✅ / 🟦 | `.gitignore`; rà soát bí mật (tĩnh) |
| 18 | Sao lưu/khôi phục vào DB mới, rào chắn | ✅ | test H6–H7; `BACKUP_RECOVERY_GUIDE.md` |
| 19 | Hiệu năng đo thật 1k/10k/100k | ✅ | `DATABASE_PERFORMANCE_REPORT.md`, `perf/db-perf-v0.1.0.json` |
| 20 | Test A–J | ✅ | `DATABASE_TEST_REPORT.md` (J = đo hiệu năng, không có ngưỡng) |
| 21 | Hợp đồng backend Phase 5 | 🟦 | `PHASE5_BACKEND_CONTRACT.md` (đặc tả, không mã) |
| 22 | CLAUDE.md, README | ✅ | `/CLAUDE.md`, `/README.md`, `central-db/README.md` |
| 23 | Git: nhánh, PR xếp chồng, không merge, không force push | ✅ | §4 |
| — | Supabase stack đầy đủ (GoTrue/PostgREST) | ⬜ | KNOWN_LIMITATIONS §5 |
| — | Tạo dự án Supabase cloud / production / deploy | ⏳ | cần phê duyệt rõ ràng của người dùng |
| — | Backend HTTP, adapter đồng bộ, UI đăng nhập | ➖ | Phase 5 |

## 3. Kiểm thử (chạy thật, 2026-12-17)
| Bộ | Kết quả |
|---|---|
| pgTAP (A, B, E, F, G) | 160 / 160 pass, 0 fail, 0 skip |
| Node (C, D, H, I) | 30 / 30 pass, 0 fail, 0 skip |
| PostgreSQL 16.15 thuần (tính di động) | 9 migration áp được; 23/23 test Node (contract + idempotency) pass; pgTAP không chạy |
| Hồi quy extension v0.2.0 | unit 143/143, DOM 27/27, E2E 36/36 = **206/206** pass, 0 skip |
| Baseline `english-os-v3.6-animated-lac.html` | SHA-256 `6f6f8724…ae89` khớp |

Lỗi do test phát hiện và đã sửa: 5 lỗi chức năng/bảo mật (BUG-1…5), 1 lỗi thứ tự kiểm tra, 1 tối ưu hiệu năng, 1 đổi SQLSTATE — chi tiết
`DATABASE_TEST_REPORT.md` §4. Đáng chú ý nhất: BUG-1 (`anon` gọi được mọi hàm do quyền EXECUTE mặc định của PUBLIC) và BUG-4 (thu hồi đồng ý
trong cùng giao dịch không có hiệu lực).

## 4. Git
| Mục | Giá trị |
|---|---|
| Repo | https://github.com/khanh3m/english-os (public) |
| Nhánh | `feature/phase4-central-database` — tách từ `aad77aa` (đỉnh Phase 3) |
| PR | https://github.com/khanh3m/english-os/pull/3 — base `feature/phase3-integration`, mở, **chưa merge** |
| Chuỗi xếp chồng | `main` ← PR #1 (`claude/zen-darwin-ww7sa7`) ← PR #2 (`feature/phase3-integration`) ← PR #3 (`feature/phase4-central-database`) — cả ba đang mở, chưa merge |
| Khuyến nghị merge | theo thứ tự #1 → #2 → #3, bằng merge commit (không squash/rebase PR #1) — **chỉ khi người dùng duyệt** |

## 5. Điều kiện để chuyển thành PASS
1. Chạy `cd central-db && npm ci && npm test` trên máy có Docker kéo được đủ image Supabase, và chạy `supabase start && supabase db reset` (migration + seed) thành công.
2. Người dùng nghiệm thu tài liệu và kết quả test.
3. (Thuộc Phase 3, không chặn phạm vi database) kiểm thử extension trên STUDY4 thật theo `lac-copilot/REAL_WORLD_TEST_CHECKLIST.md`.
