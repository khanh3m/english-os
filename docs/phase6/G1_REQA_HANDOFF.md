# Handoff cho Antigravity · yêu cầu re-QA độc lập

**Không triển khai. Không dùng Supabase remote, secrets thật hoặc dữ liệu STUDY4.** Giữ NO-GO. Dùng bản sao riêng tại ba88a75 (mã Codex), 944fec8 (đối chứng WP6), c8b4787 (probe gốc). Lấy tài liệu và patch từ HEAD codex/dev-g1-stabilization-0015. Không sửa nhánh audit.

## Thiết lập

1. Dùng clone có lịch sử gồm cả f145047, Node 22+ và PostgreSQL 17/pgTAP. Lệnh dưới đây chạy từ thư mục gốc clone dùng một lần. Xác nhận mọi biến DB đều trỏ loopback, dữ liệu tổng hợp và không có cấu hình remote. Dùng đúng hướng dẫn local của từng module. Cài Chromium của Playwright với MV3. Giữ test gốc chạy đầu tiên ở 944fec8.
2. Trong clone ứng viên, từ root chạy `sha256sum -c docs/phase6/g1-0015-evidence/checksums.sha256`. Đối chiếu độc lập 0001–0014 và V3.6 với `git show c8b4787:docs/g1-audit/evidence/checksums-944fec8.sha256`. V3.7 đối chiếu manifest Phase 5B.
3. Không chạy song song rehearsal và DB suite trên cùng PostgreSQL cluster. Rehearsal dùng vai trò LOGIN, test pre-5b giả định NOLOGIN. Dùng cluster sạch riêng cho mỗi vòng. Chỉ chạy lệnh test khi đã xác nhận đây là DB test tạm được phép tạo lại.

```bash
set -e
for d in central-db lac-copilot backend; do (cd "$d" && npm ci); done
(cd central-db && npm test)
(cd lac-copilot && npx playwright install chromium && npm test)
(cd backend && node scripts/stack.mjs up && npm test && npm run edge:smoke)
(cd backend && node scripts/stack.mjs down)
```

Nếu dừng vì lỗi, vẫn dọn stack local. Chạy lại **cả file** WP6, E10 cần phiên do các test trước tạo. Ghi viewport, theme, ảnh, trace và vị trí từng nút nếu lỗi. So sánh với 944fec8 cùng browser. Không bỏ qua trường hợp mất nút thật hoặc tràn ngang.

## Probe trên clone tạm có DB riêng

```bash
set -e
git archive c8b4787 scripts/g1-audit | tar -x
# Trên 944fec8 chạy gốc. Trên 0015 đọc diff rồi mới áp vào bản sao probe.
git apply --check --unidiff-zero docs/phase6/g1-0015-evidence/antigravity-0015.patch
git apply --unidiff-zero docs/phase6/g1-0015-evidence/antigravity-0015.patch
node scripts/g1-audit/g1-migration-probes.mjs
node scripts/g1-audit/g1-srs-v2-adversarial.mjs
node scripts/g1-audit/g1-rehearsal-compat-probes.mjs
```

Đọc từng nhãn FINDING/FAIL và JSON, không dựa vào exit code. [Diff](g1-0015-evidence/antigravity-0015.patch) là biến thể do tác giả bản sửa chuẩn bị. Antigravity cần tự đánh giá tiêu chí và nên viết kiểm tra đối chứng riêng.

- G1M-01 gốc yêu cầu đúng 14 file. Biến thể ghim thêm SHA 0015, đòi 15.
- G1M-04 A giữ insert chưa commit trong khi đợi delete xong, nên lock_timeout 2 giây là kết quả mong đợi khi đã tuần tự hoá. Delete bị rollback thì K còn sống là hợp lệ. Biến thể yêu cầu thực sự bị chặn và B có deleted_on_server. Vẫn kiểm B/D không split-brain và C không lỗi. Test mới trong wp1_2_multidevice quan sát pg_blocking_pids rồi thả insert, yêu cầu delete commit và kiểm replay.
- SRS-06 từ 13 phải áp 2 file thay vì 1. SRS-07 giữ nguyên tiêu chí applied và parity. Kiểm thêm ID trùng trong các thứ tự khác nhau, ưu tiên effectiveAt, xác nhận không hồi sinh khi review đến muộn.
- REH thêm bước 15 và metadata SRS. REH-02 trước đó gọi privacy lần thứ sáu bằng cùng tài khoản và nhận 429 đúng hạn mức 5/giờ. Chỉ bước 15 dùng B cho thao tác xoá. Không sửa rate limiter. REH-03 tiếp tục 3 file từ 12. COMPAT-03 đòi full version 0.3.4. Một số nhãn cũ trong probe vẫn ghi 0013/0014, kiểm giá trị thực trong JSON.
- Kiểm lại 3 RPC xoá trên tài khoản Auth chưa có profile, Q1, xoá đồng thời, RLS, parity, export và restore. Xác minh không tăng quyền hoặc thay đổi chính sách thu thập. Ghi riêng giới hạn tải và mọi ca không chạy được. Chuyển kết quả cho PO, không tự cho phép G1.

## Vòng tích hợp WP8

Dùng HEAD codex/integration-g1-0015-wp8, kiểm tra mốc mã 914e748. So sánh với c1c7654 và e91401b. Lặp regression, FE8-1…7, P1…7, FE3 file://, WP6-E10 và trọn file sidepanelTabs (ca cuối cần dữ liệu của ca đầu). Đối chiếu ngày theo múi giờ hồ sơ, so thứ tự ôn với ReviewEngine, thử tenant B, kiểm endpoint từ chối POST. Xác nhận dashboard/demo không phát sinh ghi dữ liệu. Ghi riêng thời gian kho lớn WP8-F04, không thêm migration tối ưu.
