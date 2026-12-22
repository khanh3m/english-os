# Phase 6C Final Stabilization — Ma trận đóng finding

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> **Trạng thái: Stabilization Complete (Local) — Independent QA Pending. G1 vẫn NO-GO.** `FIXED_LOCAL` = đã sửa và kiểm thử **ở mức
> local, dữ liệu tổng hợp**; không phải "đã nghiệm thu". Chỉ Codex (Independent QA) / Antigravity (Independent Deep Audit) và PO đổi
> trạng thái sang VERIFIED/CLOSED. Không thao tác Supabase remote, không deploy, không đổi secrets.
>
> Nhánh `feature/phase6c-final-stabilization` (từ `b433212`, mã nền Codex `914e748`). Commit sửa: A `1a2f27e` (DB 0016), B `52c7808`
> (side panel), C `33c5efc` (V3.8 + backend F04), D `39a085c` (tab Ôn tập cùng lớp WP6-F04 + hằng số OPS4). "Trước" = đo trên `b433212`/`HEAD` trước khi sửa; "Sau" = đo trên commit sửa.

## 1. Database / G1 (Nhiệm vụ A — migration tiến 0016, DB 0.3.5)

| ID | Mức | Vấn đề | Sửa | Trước | Sau | Trạng thái |
|---|---|---|---|---|---|---|
| **INT-G1-R01** | HIGH (lớp G1-F-01) | Xoá phiên chưa commit ↔ lô event muộn của phiên đó: lô không chờ, sau commit còn **1 event sống + bia mộ phiên** (split-brain, trái Q1) | 0016: một khoá tư vấn theo người dùng `eos:user_data:<uid>` — `begin_sync_batch` (đường vào duy nhất của 3 hàm nạp) lấy **chia sẻ**, 4 hàm xoá lấy **độc quyền** sau khoá loại của 0015; thứ tự khoá toàn cục cố định (không chu trình) | Probe late-event: `blockedBeforeCommit:false, acked:1, orphanEventsAfter:1` (`g1-0015-evidence/claude-comparison/probe-session-late-event.results.txt`, addendum §2) | `blockedBeforeCommit:true`, `deleted_on_server`, `orphanEventsAfter:0` (`fs-evidence/after-late-event.txt`); FS-14 (10 vòng × 2 thứ tự), FS-15…FS-18 (xoá event đơn, xoá toàn bộ, xoá tài khoản, bão đồng thời 12 vòng: 0 deadlock, 0 split-brain) | FIXED_LOCAL |
| **INT-G1-R02** | Thấp–TB | Nhật ký ôn đua với xoá mục kiến thức trả `constraint:…_fkey` thay vì `deleted_on_server` | Hệ quả của khoá R01: lô nhật ký chờ xoá commit rồi kiểm bia mộ → `deleted_on_server`. FK giữ nguyên | G1S-5 FAIL (`g1-0015-evidence/claude-comparison/g1_stabilization.probe.on-integration.log.txt`) | FS-5 đạt (cả hai thứ tự, không lượt ôn mồ côi); G1S-5 đạt (`fs-evidence/after-g1s.txt`) | FIXED_LOCAL |
| **INT-G1-R03** | Thấp | `srs_replay` gặp cùng `reviewId` khác nội dung trong đầu vào tự lập: chọn một bản, không báo | 0016: so nội dung (knowledgeId, kind, grade, status, reviewedAt, installId, clientSeq, testData) → `eos:review_conflict` (22023); `effectiveAt/clockSkew` không phải nội dung (hội tụ như JS). **Xác minh nghiệp vụ:** brief PO G1 "Không âm thầm chấp nhận hai bản ghi cùng ID nhưng khác nội dung" — đúng yêu cầu, không phải chỉ lựa chọn riêng của ứng viên Claude | G1S-11 FAIL | FS-11 đạt (40 hoán vị × bản trùng); pgTAP 120; Antigravity SRS-01…10 PASS (biến thể) | FIXED_LOCAL |
| **INT-G1-R04** | Thấp | Không chặn REPEATABLE READ/SERIALIZABLE cho hàm nạp/xoá | 0016: `begin_sync_batch` + 4 hàm xoá từ chối mức cô lập khác READ COMMITTED → `eos:isolation_unsupported` (0A000). **Xác minh nghiệp vụ:** bảo đảm Q1 ("bia mộ thắng") của R01 dựa trên việc câu lệnh sau khi chờ khoá thấy dữ liệu vừa commit — chỉ đúng ở READ COMMITTED; ở REPEATABLE READ ảnh chụp có thể lấy trước khi chờ khoá. Đây là **phân tích**, chưa dựng ca split-brain dưới REPEATABLE READ; Supabase/PostgREST/eos-api đều dùng READ COMMITTED nên chặn không ảnh hưởng đường chạy thật | G1S-9 FAIL | FS-9 đạt (nạp + xoá đều 0A000 ở RR/SERIALIZABLE; RC chạy bình thường) | FIXED_LOCAL |
| **INT-G1-R05** (BL-14) | Thấp | `package.json` 0.3.0 / `package-lock.json` 0.2.0 ≠ CHANGELOG / `db_version` | `package.json` = `package-lock.json` = CHANGELOG mới nhất = `db_version` = trạng thái cao nhất `remote.mjs` = **0.3.5** | G1S-12 FAIL | FS-12 đạt | FIXED_LOCAL |
| **INT-G1-R07 / WP12-F01** | LOW | `result_summary_bounds_error` không chặn `attemptedCount > totalQuestions` | 0016: trả `summary_counts_exceed_total`. Không CHECK bảng nào dùng hàm → khôi phục bản sao lưu cũ không bị ảnh hưởng | Antigravity G1M-06 ghi nhận | pgTAP 120; G1M-06 PASS (biến thể) | FIXED_LOCAL |
| **INT-G1-R07 / WP12-F02** | LOW | `remote.mjs`: nhận dạng thẻ đô-la chỉ ASCII → `END $việt$` trong thân hàm bị báo nhầm là lệnh giao dịch top-level | Regex thẻ nhận `\u0080-\uFFFF` | G1M-06 dương tính giả | OPS5b đạt (`$việt$`, `$ñ$`, `$bản_2$`, `$Đ9$`; lệnh thật bên ngoài vẫn bị bắt) | FIXED_LOCAL |

Không đổi: migration 0001–0015 và checksum (bảng ở §5), bảng/cột/RLS/grant, Q1, ADR-0006/0007, hợp đồng client. Backend `toApiError`
đã ánh xạ 55P03 (lock timeout) → 503 retry (FS-8) — không cần sửa.

## 2. Side Panel (Nhiệm vụ B)

| ID | Vấn đề | Nguyên nhân gốc | Sửa | Trước | Sau | Trạng thái |
|---|---|---|---|---|---|---|
| **WP6-F04 / INT-G1-R06** | E2E WP6-E10 thỉnh thoảng hụt nút (Codex chỉ đổi cách đo) | `STATE_CHANGED` → `reload()` → `renderNow` dùng `root.replaceChildren` thay **toàn bộ** cây `#view-now` → nút/ô đang dùng bị tách khỏi DOM giữa hai lần đo | `ui.js`: `sameTree` + `patchChildren` (vá cây theo nút, giữ nút không đổi — chọn lọc từ nhánh tham chiếu Claude, **không** merge ứng viên 0015 bị loại); `renderNow` dùng `patchChildren`, chỉ đặt lại focus khi phần tử đang focus không phải ô cần giữ | WP6-E10b (giữ tham chiếu nút qua STATE_CHANGED) FAIL trên `b433212` (`fs-evidence/before-wp6-E10b-on-b433212.txt`) | E10b đạt; wp6Summary + sidepanelTabs + noteDraft chạy lặp **5 vòng × 3 file, exit 0 cả 15** (`fs-evidence/after-sidepanel-e2e-loop-5x3.txt`); DOM `patchChildren` 3/3. Không tăng timeout, không đổi cách đo | FIXED_LOCAL |
| **FS-RV-01** (mới, cùng lớp WP6-F04) | Regression lần 1: WP5-E9 chập chờn — `#rv-g-again` không đo được ở 280 px | `review.js` `draw()` `replaceChildren` toàn bộ `#view-review` mỗi lần `load()` nền giữa phiên ôn → thẻ/nút chấm bị gỡ | `draw()` dùng `patchChildren`; chỉ đặt lại focus khi cần (commit `39a085c`) | WP5-E13 (STATE_CHANGED ×2 giữa flashcard đã lật): 4/4 nút bị gỡ (`fs-evidence/before-wp5-E13-review-detach.txt`); log regression lần 1 `regression-run1-extension-wp5-E9-flake.txt` | WP5 14/14; E9 + E13 lặp 5 vòng đạt (`after-wp5-E9-E13-loop-5x.txt`). Kho / Dữ liệu / Cài đặt cùng mẫu — chưa có ca tái hiện, **chưa đổi** (rủi ro còn lại) | FIXED_LOCAL |
| **CX-G1-01** | Bản nháp ghi chú ở tab "Hiện tại" đọc lại rỗng sau STATE_CHANGED; gõ tiếp sinh ghi chú thứ hai | `noteEditor` dựng lại mỗi lần vẽ; lưu xong xoá bản nháp trong khi `S.tabView` (GET_TAB_VIEW) còn trạng thái cũ → quay lại tab thấy rỗng; `noteId` cục bộ mất → lần lưu sau tạo ghi chú mới | Thành phần soạn bền theo `sessionId` (`noteEds`: noteId, văn bản đã lưu, thời điểm lưu, cờ đang lưu/bẩn; lưu tuần tự; không ghi đè bản nháp bằng dữ liệu cũ hơn lần lưu gần nhất) | FS-B1 (tái hiện tất định kịch bản Codex): ô `""`, ghi chú trùng `[" + thêm","BAN_NHAP_CHUA_LUU"]` (`fs-evidence/before-noteDraft-*.txt`) | noteDraft FS-B1/B2/B3 đạt (bản nháp qua 10 STATE_CHANGED khi đang gõ; cập nhật từ nơi khác không đè bản nháp) | FIXED_LOCAL |

## 3. Dashboard V3.8 (Nhiệm vụ C — finding Antigravity `9750a12` + WP8-F01)

| ID | Mức | Sửa (chỉ lớp V3.8 / backend; V3.6, V3.7, `connected.js` không đổi) | Trước | Sau | Trạng thái |
|---|---|---|---|---|---|
| **WP8-QA-F01** | MEDIUM | `v38AcctSync()` theo `EOSC.st.session.userId`: đổi tài khoản/đăng xuất → xoá tên hiển thị, từ khoá + bộ lọc + sắp xếp Kho, lựa chọn "xem bản mẫu", hộp thoại, múi giờ, bộ nhớ đệm V3.8. Mọi yêu cầu mang **vé** (tài khoản + thế hệ + đối tượng bộ nhớ đệm lúc gửi); trả về sau khi đổi tài khoản → bỏ, không ghi vào bộ nhớ đệm mới, không vẽ | FE8-9 FAIL (`name:'Nguoi Dung A', q:'alpha', sort:'az', proto:1` sau đăng xuất); probe yêu cầu muộn FAIL: bộ nhớ đệm của B chứa `alpha-chi-cua-A` (`fs-evidence/before-*.txt`) | FE8-9 đạt (cùng tab A→B→A→B; giữ `/v1/knowledge` + `/v1/me` của A tới khi B đăng nhập); probe đạt | FIXED_LOCAL |
| **WP8-QA-F02** | MEDIUM | Tuần/tháng lấy đúng kỳ hiện tại (`week_start` = thứ Hai theo `date_trunc('week')` của view, `month_start` = ngày 1); không có → "—" (Lịch sử và Tiến độ) | FE8-10: "1 giờ", "2 giờ" từ kỳ cũ | "—", "—"; có dòng kỳ hiện tại → hiện đúng dòng đó | FIXED_LOCAL (V3.8). V3.7 cùng mẫu — **không sửa** (V3.7 đóng băng) |
| **WP8-QA-F03** | MEDIUM | `v38Day/v38When/v38Clock`, nhãn thứ của lịch 7 ngày dùng `timeZone` hồ sơ (`V38.tz` từ `/progress`, `/analytics/*`, `/me`; múi giờ không hợp lệ → bỏ qua) | FE8-10 FAIL | Trình duyệt `America/Los_Angeles`, hồ sơ `Pacific/Kiritimati`: nhãn ngày = ngày theo hồ sơ | FIXED_LOCAL |
| **WP8-QA-F04** | LOW | Backend `knowledgeProgress.js`: `clockAnomaly` = mục có ít nhất một lượt ôn thật `clock_skew = true` (máy chủ đã kẹp `effective_at`); bỏ nhánh "tính lại hạn" không bao giờ chạy. Test so với oracle nhật ký kéo về thay cho `0 === 0` | wp8 P3 FAIL (`đồng hồ warehouse: expected true, actual false` — `fs-evidence/before-wp8-F04-on-HEAD.txt`) | wp8 7/7 | FIXED_LOCAL |
| **WP8-QA-F05** | LOW | Giá trị từ API dùng trong `aria-label`/`style`/`title`/SVG: ép `Number()` (`v38N`) và `esc()` toàn chuỗi | — (chưa khai thác được, theo QA) | FE8-10: bơm chuỗi `"><img onerror>` / `onmouseover` vào số liệu → không phần tử/thuộc tính lạ, `window.__xss` không đặt | FIXED_LOCAL |
| **WP8-F01** | LOW (kế thừa) | **Kiểm thực tế:** V3.6 khai báo `function performance(){…}` toàn cục → `typeof performance === 'function'`, `performance.now()/mark()` hỏng với mọi script trong trang. Bản dựng V3.8 đổi tên hàm trang thành `v36PerfPage` (3 thay thế trong `build-v38.mjs`, đảo ngược đúng byte V3.6) | FE8-8 FAIL trên V3.8 cũ (`type:'function', now:false, mark:false`) | V3.8 + demo: đối tượng gốc, `now/mark/PerformanceObserver` chạy, axe chạy **không** hoán đổi; trang Tiến độ bản mẫu vẫn vẽ. V3.7 vẫn còn lỗi (ghi nhận, không sửa) | FIXED_LOCAL (V3.8) |
| **WP8-F04** | LOW | Hiệu năng `/progress` `/due` phát lại toàn bộ kho | — | — | **DEFERRED** — PO: backlog Phase 10, không thêm migration tối ưu |

## 4. Probe độc lập chạy lại (chỉ đọc nhánh Antigravity `c8b4787`)
Probe gốc ghim hằng số gói 15/0.3.4 → chạy bằng biến thể `fs-evidence/antigravity-0016.patch` (chỉ đổi hằng số: 16 migration, 0.3.5,
`applied` 3, tài khoản B cho bước ≥ 15 vì giới hạn 5 yêu cầu privacy/giờ). G1M-01…06, SRS-01…10, REH-01…03, COMPAT-01…03: **PASS**
(`fs-evidence/after-ag-*.txt`, `probe-*.json`). Nhãn bên trong probe vẫn in "0.3.4/15" vì là chuỗi cố định của probe gốc.

## 5. Checksum migration (đã kiểm, `sha256sum`)
0001–0014 không đổi so với `c1c7654`; 0015 bản Codex `40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2` (không đổi);
0016 `20261222000200_final_stabilization.sql` = `051ad6e84d0da18f65cb358b76cba4dbd26e1021c565bd826d77adb6bdf29dcc`. Đầy đủ:
`fs-evidence/checksums.sha256`.

## 6. Còn mở / trì hoãn
| Mục | Lý do |
|---|---|
| G1 (áp 0011…0016 lên dev) | NO-GO — chờ tái nghiệm thu độc lập + PO; cần PAT mới (không yêu cầu ở phase này) |
| WP8-F04 | PO: Phase 10 |
| V3.7 kế thừa WP8-F01 + mẫu WP8-QA-F02 | V3.7 đóng băng (FE1 kiểm byte); V3.8 là bản thay thế |
| IDA-06-004 | Trì hoãn từ WP1.2 — cần phê duyệt cloud |
| Kho / Dữ liệu / Cài đặt vẽ lại toàn bộ khi `load()` nền | Cùng lớp WP6-F04, chưa có ca tái hiện; không mở rộng phạm vi khi chưa có bằng chứng — đề xuất QA thử bấm nút trong lúc nạp nền |
| Đồng bộ từ xa cho người dùng thật | Chưa hoạt động (dev vẫn DB 0.2.0 + backend v1) |
