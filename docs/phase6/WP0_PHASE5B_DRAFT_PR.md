# WP0 — Nội dung Draft PR cho Phase 5B (chưa tạo PR)

> Chỉ chuẩn bị nội dung. PR **chưa** được tạo. Khi PO đồng ý, Claude tạo PR ở trạng thái **Draft**; Claude không merge.
> Repo không có PR template → dùng bố cục giống PR #1–#4.

**Head:** `feature/phase5b-supabase-cloud` (đầu nhánh `5a6c606`)
**Base:** `feature/phase5-backend-sync` (PR xếp chồng trên khanh3m/english-os#4)
**Trạng thái đề xuất:** Draft
**Quy mô:** 23 commit, 39 file, +4.327 / −47 dòng (đếm từ `origin/feature/phase5-backend-sync..5a6c606`)

---

**Tiêu đề:** Phase 5B — Tích hợp Supabase Cloud (dev): migration, deploy eos-api, kiểm thử đầu-cuối, đóng giai đoạn

**Nội dung:**

```markdown
## Tóm tắt
Phase 5B đưa ENGLISH OS lên dự án Supabase **dev** `english-os-dev` (eu-west-1, gói Free). PO đã chấp nhận trong phạm vi **Development** tại `f145047`; commit `5a6c606` đóng giai đoạn (cập nhật báo cáo §0, gói phát hành cuối). **Không phải production.**

## Thay đổi chính
- Công cụ remote: `central-db/scripts/remote.mjs` (preflight/status/verify chỉ đọc; `apply --confirm <ref>`), test nhóm R.
- Backend: ghim CA TLS cho kết nối DB (`EOS_DB_CA_CERT`), fail-closed khi host không phải loopback mà thiếu TLS có xác minh, test TLS1–4; `backend/scripts/remote-deploy.mjs` (check/smoke/deploy).
- Extension v0.3.1: sửa QA-01 (date-time theo lịch) và QA-02 (làm sạch chẩn đoán).
- `serve-frontend.mjs` chạy được trên Windows (test SF1–SF4); gói V3.7 handoff.
- Tài liệu: `docs/phase5/PHASE5B_CLOUD_INTEGRATION_REPORT.md` (nhật ký từng mốc, có ghi rõ đã chạy thật / kiểm tĩnh / chờ phê duyệt); `release/phase5b/` (manifest, SHA256SUMS, README).

## Thao tác cloud (đều đã được người dùng phê duyệt riêng)
- Áp 10/10 migration, verify 12/12.
- Deploy `eos-api` v1 (`verify_jwt=false`, JWT kiểm trong function); 4 secret do người dùng đặt trên Dashboard.
- Thu hồi PAT sau khi xong; Management API trả 401.

## Kiểm thử
- Đã chạy thật trên dev: smoke 5/5; ma trận CORS 8/8; S1–S9 bằng dữ liệu tổng hợp; E7–E9 với **1 bài luyện STUDY4 thật do Computer Use thao tác** (không phải dữ liệu học tập của người dùng); E10.
- Test tự động trong repo: extension 252; central-db 208 pgTAP + 36 Node; backend 49 (gồm TLS4) + edge smoke 7.

## Chưa làm / giới hạn (xem `docs/phase6/PHASE5B_CLOSEOUT_CHECKLIST.md` trên nhánh `feature/phase6a-discovery`)
- Dữ liệu bài E7 còn trên dev; đồng ý đồng bộ đang thu hồi; chưa cron; signup chưa tắt.
- Extension ID chưa cố định (kế hoạch: `docs/phase6/WP0_EXTENSION_ID_PLAN.md`).
- Đa thiết bị/ngoại tuyến và trùng lặp trên cloud chưa nghiệm thu trực tiếp.
- `devices.extension_version` không tự cập nhật.

## An toàn
Không có `.env`, khoá service-role, mật khẩu, token, dump hay dữ liệu học tập thật trong diff. Baseline V3.6 không đổi (SHA-256 `6f6f8724…ae89`).

## Merge
Không tự merge. Merge theo thứ tự PR xếp chồng từ dưới lên, bằng **merge commit**.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01WnpPJamwaUbj4GKUWNNDB3
```

**Lệnh tạo (chỉ chạy khi PO đồng ý):** `gh api repos/khanh3m/english-os/pulls -f head=feature/phase5b-supabase-cloud -f base=feature/phase5-backend-sync -F draft=true -f title=… -f body=…`
