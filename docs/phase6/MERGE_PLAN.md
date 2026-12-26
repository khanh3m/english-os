# Kế hoạch đưa sản phẩm vào `main`

Ngày 2026-12-26. **Chưa merge gì. Claude không tự merge.** Mọi số dưới đây là Đã kiểm trong ngày qua Git và GitHub API.

## 1. Hiện trạng

- `main` @ `70e9cb8`: chỉ có baseline V3.6 và tài liệu Phase 1.
- `819adc6` hơn `main` 135 commit; `main` không có commit nào mà `819adc6` thiếu. **Merge không thể xung đột**: thử bằng `git merge-tree` cho đúng cây của `819adc6`.
- Bốn PR xếp chồng đang mở, đều merge được:

| PR | Nhánh → đích |
|---|---|
| [#1](https://github.com/khanh3m/english-os/pull/1) | `claude/zen-darwin-ww7sa7` → `main` |
| [#2](https://github.com/khanh3m/english-os/pull/2) | `feature/phase3-integration` → nhánh của #1 |
| [#3](https://github.com/khanh3m/english-os/pull/3) | `feature/phase4-central-database` → nhánh của #2 |
| [#4](https://github.com/khanh3m/english-os/pull/4) | `feature/phase5-backend-sync` → nhánh của #3 |

Từ Phase 5B trở đi chưa có PR. Mọi nhánh phát triển của Claude và nhánh Codex 0015 đã được chọn đều nằm trong lịch sử của `819adc6`. Ngoại lệ: `feature/g1-stabilization-0015` (4 commit), PO đã không chọn. **Không merge nhánh này.**

## 2. Đề xuất

**Một PR từ nhánh cuối vào `main`, bằng merge commit, sau G1-B.**

| Cách | Ưu | Nhược |
|---|---|---|
| **A. Một PR từ nhánh cuối** (đề xuất) | Một lần duyệt; đúng cây đã nghiệm thu; giữ đủ lịch sử | PR rất lớn (763 file tính tới `819adc6`), không rà từng dòng được. Dựa vào báo cáo QA |
| B. Merge #1 → #4 rồi thêm PR từ 5B | Từng bước nhỏ | Nhiều thao tác; các trạng thái giữa chừng chứa lỗi đã biết |
| C. Squash | Lịch sử gọn | **Không được**: mất liên kết tổ tiên, các nhánh còn lại sẽ xung đột; mất commit mà QA và lệnh rollback tham chiếu |

**Tại sao đợi G1-B:** `main` nên phản ánh database thật đang chạy, và mọi SHA QA đã ghim vẫn giữ nguyên. Việc đợi không chặn G1, G2 hay WP7, vì chúng chạy từ SHA cụ thể.

## 3. Điều kiện

1. Codex và Antigravity không còn finding chặn (đạt ở local cho `819adc6`; runbook mới chờ rà); PO chấp nhận.
2. G1-B đạt, có `WP1_G1_EXECUTION_LOG.md`.
3. Regression đầy đủ chạy lại trên đúng commit sẽ merge.
4. Quét secret đạt. Hôm nay: `819adc6` không có token thật; các chuỗi giống khoá đều nằm trong test hoặc tài liệu.
5. PO trả lời rõ: "Duyệt merge `<nhánh>` @ `<sha>` vào main bằng merge commit".

Nếu sau này có finding cần sửa mã: nhánh cuối sẽ là nhánh sửa mới, tách từ `feature/g1-readiness-preparation`.

## 4. Các bước khi được duyệt

| # | Việc | Ai |
|---|---|---|
| 1 | Đóng băng nhánh cuối, ghi SHA | Claude |
| 2 | Chạy regression; `git merge-tree --write-tree origin/main <sha>` phải ra đúng cây của `<sha>` | Claude |
| 3 | Tạo PR vào `main`, mô tả gồm phiên bản, báo cáo QA, giới hạn | Claude, khi PO yêu cầu |
| 4 | Xem PR, chọn **"Create a merge commit"**. Không chọn Squash hay Rebase; repo đang cho phép cả ba | PO |
| 5 | Kiểm `git diff <sha> origin/main` rỗng và SHA-256 của V3.6, V3.7, 17 migration | Claude |
| 6 | Đánh thẻ, ví dụ `g1-db-0.3.6` | PO duyệt |
| 7 | Xử lý PR cũ: #1 thường tự chuyển sang Merged vì commit của nó đã vào `main`. #2–#4 có đích khác nên phải đóng tay, ghi chú PR thay thế | PO |

Không xoá nhánh nào: báo cáo QA và lệnh `rollback` tham chiếu commit cũ.

## 5. Báo cáo QA

Báo cáo của Antigravity và Codex nằm trên nhánh riêng, không có trong nhánh cuối. Nhánh `antigravity/g1-final-remediation-reaudit` chỉ thêm 19 file báo cáo và script, thử merge không xung đột. Đề xuất: PR sản phẩm **dẫn link** tới các nhánh đó. Có đưa báo cáo vào `main` hay không là quyết định riêng của PO.

## 6. Quay lại

`git revert -m 1 <merge>` trả nội dung `main` về baseline. Việc này không ảnh hưởng database hay Edge Function, vì repo không có deploy tự động. Muốn đưa lại sau khi revert thì phải revert chính commit revert đó.

## 7. Rủi ro

- Repo **công khai**. Mọi nhánh vốn đã công khai, nên merge không lộ thêm dữ liệu nhưng dễ được chú ý hơn.
- Không có CI trên GitHub: "PR xanh" không chứng minh điều gì. Bằng chứng là log regression kèm theo.
- Người merge bấm nhầm Squash. PO có thể tắt Squash và Rebase trong Settings trước bước 4.
