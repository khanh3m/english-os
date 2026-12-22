# Phase 06–07 · Nghiệm thu độc lập giao diện và tích hợp local

**FAIL — đề nghị trả lại để sửa trước khi chấp nhận Final Stabilization.** Trên đúng bản bàn giao, một lần làm mới nền có thể thay đổi phạm vi xuất dữ liệu mà người dùng đã chọn. Tái hiện với JSON tải thực tế 5/5 lần phát sự kiện và cả khi chờ tự nhiên. Cài đặt cũng mất URL đang soạn sau khi rời ô. Kết quả regression xanh không bao phủ hai tình huống này. Chưa có bằng chứng rò rỉ qua mạng.

- Nguồn [ac005a5](https://github.com/khanh3m/english-os/commit/ac005a53c545dfeeb16c2d3d8cf2dd0be40daca3), feature/phase6c-final-stabilization. Nhánh QA codex/qa-phase06-07-final.
- Đối chiếu PHASE06_07_FINAL_QA_HANDOFF, PHASE6C_FINAL_FINDING_CLOSURE_MATRIX, PHASE6C_FINAL_STABILIZATION_REPORT và PHASE6C_FINAL_STABILIZATION_TEST_REPORT. Chỉ chạy trên snapshot local và dữ liệu tổng hợp.
- [Finding và cách tái hiện](FINDING_REGISTRY.md) · [môi trường và lệnh](TEST_EVIDENCE.md) · [kết quả](regression.txt) · [probe](../../../lac-copilot/tests/codex/final67).

## Regression và phạm vi

| Nhóm | Đạt / tổng |
|---|---:|
| Extension unit + DOM | 358/358 + 32/32 |
| Extension E2E | 82/82 |
| Backend và frontend | 101/101 |
| Edge smoke | 7/7 |
| DB pgTAP + Node, chỉ ghi nhận | 427/427 + 108/108 |
| Tổng theo cách đếm bàn giao | **1115/1115** |

**Lặp ổn định 225/225 lượt.** Đối chiếu tên xác nhận cùng 45 ca thuộc sidepanelTabs, noteDraft, wp5Review và wp6Summary đều đạt 5 vòng, không skip, không tăng timeout. Vòng đầu đã nằm trong 82 E2E, bốn vòng thêm không cộng vào 1115.

Tổng trên gồm 580 ca ngoài bộ DB và 535 ca DB. Kết quả DB chỉ để đối chiếu. Codex đã viết 0015, không ký nghiệm thu mã của mình. Antigravity phụ trách DB/G1, bao gồm 0015 và 0016. Không thay đổi NO-GO G1. Không deploy, merge hay truy cập Supabase remote.

## Ma trận kiểm lại

| Mục | Kết quả local | Bằng chứng và giới hạn |
|---|---|---|
| CX-G1-01 | PASS | sidepanelTabs với BAN_NHAP_CHUA_LUU, FS-B1–B3, note.jsonl. Gõ tiếp sau chuyển tab vẫn đúng một ghi chú. |
| WP6-F04 | PASS trên bản sửa UI của Claude | WP6-E10, E10b, mở Session Summary và tải lại. E10 là dữ liệu đối chiếu, không tự chứng nhận thay đổi cũ của Codex. |
| FS-RV-01 | PASS | WP5-E9/E13, Smart Review, nút chấm sau khi lật thẻ. |
| WP8-QA-F01 | PASS | FE8-9 đăng nhập cùng tab 5/5, thêm một lần CDP mạng chậm đạt. Probe A→B→A trả kết quả cũ đảo thứ tự 5/5, không ghi đè phiên mới. |
| WP8-QA-F02 | PASS | FE8-10, tuần/tháng cũ, giao năm và ngày nhuận. |
| WP8-QA-F03 | PASS trong phạm vi test | FE8-10 và hàm hiển thị theo UTC+14, +7, +5:45. Chưa rà thủ công từng màn hình ở mọi múi giờ. |
| WP8-QA-F04 | PASS | wp8 P3, clockAnomaly khớp mục lệch giờ, so ReviewEngine và API SRS v2. |
| WP8-QA-F05 | PASS | FE8-10 và probe biểu đồ giá trị không hữu hạn. |
| WP8-F01 | PASS V3.8 | FE8-8 và performance.now() hữu hạn. V3.7 đóng băng vẫn che performance. |
| Kho WP2–4 | PASS trong mẫu thử | Regression kiến thức, sửa/gộp/xoá và đồng bộ. #k-search giữ giá trị sau debounce cả khi blur. Giữ focus thì giữ vùng chọn, sau blur node được dựng lại. Không suy rộng cho mọi form. |
| Dữ liệu và Cài đặt | FAIL | CX-FS-01 và 02. Không nhầm mất nháp với mất dữ liệu đã lưu. |
| Backend khi chờ khóa | PASS native, FAIL biến thể | CX-FS-03, kiểm mapper độc lập, không kết luận lỗi migration. |

FE8-1/2/6 và P1 kiểm bản dựng, luồng đọc GET, dữ liệu và demo. Không suy rộng thành kiểm toán quyền riêng tư toàn hệ thống. Không dùng dữ liệu STUDY4 thật. Các thao tác trình duyệt tự động, chưa nghiệm thu thủ công trên máy PO. Không chạy Lighthouse/axe.

## Đề xuất cho PO

Ưu tiên giữ lựa chọn xuất và bản nháp chưa lưu qua tải nền. Bổ sung regression đọc nội dung JSON/CSV và kiểm tra sau blur. Xử lý 55P03 theo mã, thử lại biến thể không có từ timeout. Sau khi có SHA sửa, chạy lại probe kèm 5 vòng ổn định và regression. Không tự sửa source trong đợt QA này.
