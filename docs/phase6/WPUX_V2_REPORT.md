# WP-UX — Báo cáo prototype V2

Nhánh `feature/phase6-wpux`. Ngày 2026-12-18. Thực hiện theo brief WP-UX V2 của PO (duyệt định hướng V1 tại `18237b2`, chưa nghiệm thu để bắt đầu WP1).

> **Trạng thái: PO nghiệm thu V2 ngày 2026-12-18.** Chưa bắt đầu WP1: việc này cần PO cho phép riêng.

> **Ghi chú 2026-12-21 (quyết định PO, IDA-07-003):** prototype V2 (`frontend/prototype6/`) được **giữ nguyên** để bảo toàn lịch sử thiết
> kế. Thuật toán SRS mô phỏng trong prototype **không còn là nguồn sự thật** cho SRS/SRS-requirements — nguồn sự thật là ADR-0006,
> ADR-0007, `eos.srs_replay` (SRS v2) và `ReviewEngine` của extension. Guard phím tắt thiếu `isContentEditable` vẫn còn trong prototype;
> bản sửa chỉ có trên V3.8 (FIXED_LOCAL). Xem `WP8_FINDING_REGISTRY.md`.
> Ba câu hỏi ở §6 chưa có trả lời riêng, nên tạm giữ phương án của V2: câu nhắc nghỉ lấy từ V3.6; chế độ luyện cho thêm thẻ "ôn sớm"; "Nghe và đoán từ" chỉ là concept. PO có thể đổi các điểm này trước WP liên quan (WP3 với Lưu nhanh và mascot, WP5 với ôn tập).
> - Chưa bắt đầu WP1, chưa viết mã production cho Phase 6B.
> - Không merge PR, không đụng nhánh Codex, không chạy migration, không deploy Supabase, không đổi secret.
> - Prototype không gọi mạng, không có AI thật, không phát âm thanh. Mọi dữ liệu là dữ liệu minh hoạ do dự án tự soạn.

## 1. Bàn giao

| Thành phần | Đường dẫn | Ghi chú |
|---|---|---|
| **Prototype V2** (một file HTML, tự chứa) | `prototypes/english-os-phase6-knowledge-prototype-v2.html` | 186.750 byte · SHA-256 `758c5d785b5df6d830f8ba20ba2be36c508c400fb01cb2360d1a8eaf4e27b49a` |
| Prototype V1 (giữ nguyên để so sánh) | `prototypes/english-os-phase6-knowledge-prototype.html` | Đúng bản PO duyệt ở `18237b2`, SHA-256 `e65e2eab…c193` (có kiểm thử xác nhận) |
| Mã nguồn phần thêm | `frontend/prototype6/proto.js`, `frontend/prototype6/proto.css` | Chỉ thêm lớp `p6-*` và 3 mood mascot. Không sửa V3.6 |
| Script dựng | `node frontend/build-prototype6.mjs` | Kiểm SHA V3.6 trước khi dựng |
| Script kiểm | `AXE_CORE=<axe.min.js> node frontend/check-prototype6.mjs docs/phase6/wpux-v2` | Playwright + Chromium; thoát mã 1 nếu có kiểm trượt. Không có axe-core thì ghi SKIP và **không** tính là đạt |
| Ảnh chụp + kết quả kiểm | `docs/phase6/wpux-v2/*.png` (30 ảnh), `docs/phase6/wpux-v2/check-results.json` | Ảnh ở deviceScaleFactor 2 |
| Ảnh và kết quả V1 | `docs/phase6/wpux/` | Giữ nguyên như lúc commit `18237b2` |

Baseline `english-os-v3.6-animated-lac.html` **không đổi**: SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` (kiểm UX-1a).

**Về commit `71f2905` ("V2 bước đầu"):**
- Commit này dựng đè lên file V1 và sửa `WPUX_REPORT.md`.
- Ở vòng này, file V1, ảnh V1 và `WPUX_REPORT.md` được khôi phục về đúng bản `18237b2`. V2 nằm ở file riêng `-v2.html`.
- Nội dung V2 bước đầu (a11y, bàn phím, 280 px, phiếu kiểm phím tắt) đã được gộp vào V2 và được liệt kê ở §3.

## 2. Sửa lỗi bắt buộc (QA-UX-01…05) và hồi quy

Cả 5 lỗi có kiểm hồi quy, tổng cộng 23 kiểm, **đều đạt** (đã chạy thật, xem §5).

| Lỗi | Nguyên nhân ở V1 | Cách sửa ở V2 | Kiểm hồi quy |
|---|---|---|---|
| **QA-UX-01** Bộ lọc "Đến hạn hôm nay" chỉ đổi thứ tự | Nút là một kiểu sắp xếp, không có điều kiện lọc | Tách làm hai: chip bật/tắt "Đến hạn hôm nay (n)" có `aria-pressed` và lọc theo `isDue` (bỏ mục lưu trữ, Chờ bổ sung, nhận xét); ô "Sắp xếp" riêng | Số thẻ = đúng số mục đến hạn (33 → 22), mọi thẻ có nhãn "Đến hạn ôn"; đổi sắp xếp A–Z vẫn 22; bỏ chọn trả lại đủ 33 |
| **QA-UX-02** Mục thiếu nội dung tạo flashcard mặt sau trống | Không kiểm nội dung ôn; lỗi sai lưu nhanh ghi `right:''` | Trạng thái mới **Chờ bổ sung**. Quy tắc theo loại (`REVIEW_SPEC`): từ vựng/collocation/… cần nghĩa; ngữ pháp cần cấu trúc hoặc giải thích; mẹo cần nội dung; lỗi sai cần cách viết đúng. Mục thiếu thì không vào hàng ôn ở bất kỳ chế độ nào, không có "Ôn ngay" hay "Đánh dấu đã thuộc", có nút "Bổ sung ngay" | 9 kiểm: dữ liệu mẫu, lưu nhanh không nghĩa, lỗi sai thiếu cách đúng, hàng ôn của 5 chế độ, lật cả hàng flashcard (10 thẻ, không mặt sau trống), chi tiết, gọi ôn → mở ô bổ sung, bổ sung xong vào lịch ôn, gợi ý chưa có nghĩa → Chờ bổ sung |
| **QA-UX-03** Chống trùng chỉ chạy lúc tạo gợi ý | Cờ trùng tính một lần khi chạy luật | `acceptDraft` kiểm lại **tại lúc chấp nhận**: tên sau khi trim không rỗng, ≤ 200 ký tự, loại hợp lệ, chưa bị từ chối, chưa có trong kho theo `(type, khoá chuẩn hoá)`. Duyệt hàng loạt chạy tuần tự nên bắt được cả trùng trong cùng lô. Toast báo mục đã bỏ qua và lý do | Sửa tên thành mục đã có; hai gợi ý sửa thành cùng tên rồi duyệt hàng loạt → chỉ 1 mục; mục thêm vào kho sau khi tạo gợi ý → vẫn bỏ qua; tên rỗng → không thêm; có thông báo |
| **QA-UX-04** Các phiên mô phỏng dùng chung một ID | ID cố định | Mỗi lần "Bắt đầu phiên minh hoạ" sinh ID mới (`uid('ses')`) và nhãn "Phiên minh hoạ n · Part 6"; các phiên đã kết thúc được lưu trong danh sách để lọc | 3 phiên có 3 ID và 3 nhãn khác nhau; mục lưu ở phiên 2 và phiên 3 mang ID khác nhau; tóm tắt chỉ liệt kê mục của phiên vừa kết thúc; bộ lọc "Phiên học" tách được từng phiên |
| **QA-UX-05** Luật "look forward to" báo nhầm | Bắt mọi từ không đuôi -ing | Chỉ báo khi từ sau "to" là động từ nguyên mẫu **trong danh sách rõ ràng** (meet, see, hear, receive…). Từ vừa là danh từ vừa là động từ (work, visit, call…) chỉ báo khi có tân ngữ/giới từ đi kèm, và ở mức "Cần xem kỹ". Bỏ qua V-ing, mạo từ, từ hạn định, đại từ sở hữu và mọi từ lạ | 12 câu danh từ / cụm danh từ / V-ing không bị báo (the meeting, your reply, lunch with you, meeting you, our trip, it, a long partnership, his visit, work., the call with you, next week, Monday); 5 câu nguyên mẫu vẫn bị báo; "work with you" ở mức "Cần xem kỹ"; thử trên giao diện |

**Đánh đổi của QA-UX-05:** luật ưu tiên **bỏ sót hơn báo nhầm**. Một động từ không nằm trong danh sách (ví dụ "look forward to negotiate") sẽ không được gợi ý. Danh sách đầy đủ nằm trong `proto.js` (`LF_VERBS`, `LF_AMBIG`).

## 3. Danh sách thay đổi V1 → V2

### 3.1 Kho kiến thức
- Chọn loại bằng **ô chọn "Loại" có số đếm** (ví dụ "Tất cả loại (33)", "Từ vựng (n)"), thay cho hàng chip nhóm.
- Ba chip **xuống dòng**: "Đến hạn hôm nay n", "Chờ bổ sung n", "Lọc thêm". Không có hàng chip cuộn ngang ở bất kỳ bề rộng nào (kiểm ở 280 px).
- "Lọc thêm" mở 4 ô chọn: Trạng thái, Nguồn, Tag, Phiên học.
- Bỏ chip "Lỗi sai của tôi" vì trùng với loại "Lỗi thường gặp".
- Đầu danh sách: số mục, liên kết "Xoá lọc", ô "Sắp xếp" (Mới nhất / Đến hạn trước / A–Z / Cần ôn nhiều).
- Thẻ gọn hơn: chip loại, thuật ngữ + nghĩa phân biệt, một dòng nội dung (hoặc "Chưa có nghĩa"), **một** nhãn trạng thái, "+n nghĩa khác".
  - Bỏ thanh mức độ, ngày ôn tới và chấm "demo" trên từng thẻ.
  - Biểu tượng nguồn chỉ hiện cho mục từ gợi ý (🔧) hoặc nhập file (📥).
- Tìm không thấy: "Không thấy “…” trong kho." Trong side panel có thêm nút "＋ Lưu “…”" (điền sẵn chữ người dùng vừa gõ, vẫn là nhập thủ công).
- Ô tìm kiếm ngắn lại ("Tìm từ, nghĩa, ví dụ…") để vừa 280 px.

### 3.2 Lưu nhanh (Quick Capture)
- Chỉ hiện **3 trường thiết yếu**: Thuật ngữ, Loại (ô chọn 10 loại, kèm dòng "LAC đoán theo chữ bạn gõ — đổi nếu chưa đúng"), Nghĩa (nhãn đổi theo loại, ví dụ "Cách viết đúng" với lỗi sai).
- Dòng nhắc dưới ô Nghĩa: "Chưa nhớ ra? Cứ lưu — LAC để mục ở **Chờ bổ sung**."
- Mục thu gọn "Thêm chi tiết" chứa: từ loại / nghĩa phân biệt, ví dụ của bạn (kèm nhắc không chép câu hỏi, đáp án, transcript STUDY4), gắn vào phiên học. Mục này **tự mở** khi LAC cần hỏi "nghĩa mới hay cùng nghĩa".
- Màn "Đã lưu": LAC vui + lời thoại **"LAC cất vào kho rồi nè! 🌱"**. Nếu mục đang Chờ bổ sung, có hộp tím kèm nút "Bổ sung ngay".
- Vẫn 2 thao tác cho trường hợp nhanh nhất (mở → gõ → Enter). Số đo chuyển khỏi giao diện người dùng (§3.4).

### 3.3 Chi tiết, xoá, chỉ đọc
- Chi tiết mục Chờ bổ sung: hộp "Chờ bổ sung — thêm … để LAC đưa vào ôn", nút "Bổ sung ngay" mở chế độ sửa và đặt con trỏ vào ô còn trống.
- Hộp xác nhận xoá bằng lời thường: "…Nếu bạn đang bật đồng bộ kiến thức, mục cũng bị xoá trên các thiết bị khác và **không** tự khôi phục. Muốn giữ bản sao thì Xuất JSON trước nhé."
- Trang web: "Trang web chỉ để xem. Sửa, ôn hoặc xoá trong LAC Copilot." (thay "V3.8 chỉ đọc (Q1)").

### 3.4 Giảm nhãn kỹ thuật và số đo QA
- Đã bỏ khỏi giao diện người dùng: "Dashboard V3.8 (đề xuất)", "(Q1)", mã luật (PV-LIST, COL-LIST, ERR-…), "bia mộ", "v0.4 đề xuất", "Thao tác: n", dòng số đo thời gian.
- Có kiểm tự động trên 7 trang: không còn các nhãn này (`V2 không có nhãn kỹ thuật / số đo QA`).
- Số đo Lưu nhanh và thống kê luật chuyển vào Cài đặt → mục thu gọn **"Dành cho người duyệt prototype"**.
- Băng "DỮ LIỆU MINH HOẠ" và bản đồ 7 màn hình **vẫn giữ** ở mọi trang, theo yêu cầu WP-UX.

### 3.5 Mascot LAC — biểu cảm theo trạng thái
Giữ nguyên hình LAC của V3.6. Ba mood mới chỉ ghép **mặt có sẵn** với **keyframe có sẵn** của V3.6, không thêm animation mới (theo PHASE6_UX_PROPOSAL §1).

| Trạng thái người dùng | Mood | Mặt | Chuyển động (keyframe V3.6) |
|---|---|---|---|
| Lưu xong, ôn "Nhớ rồi", điền đúng, ghép khớp | `happy` (có sẵn) | vui | `lacJump` ×2 |
| Mục trùng, hỏi nghĩa, "Hơi nhớ" | `think` (có sẵn) | nghĩ | `lacTilt` ×2 |
| "Chưa nhớ", điền sai, ghép chưa khớp | **`oops`** (mới) | nghĩ | `lacWiggle` ×2 |
| Xong một lượt ôn | **`cheer`** (mới), rồi sau 1,6 giây `rest` | vui → ngủ | `lacJump` ×3 → `lacFloat` |
| Dữ liệu còn ít, tìm không thấy, luật không thấy gợi ý | **`curious`** (mới) | nghĩ | `lacTilt` ×1 |
| Không có gì đến hạn | `rest` (có sẵn) | ngủ | `lacFloat` |

- Nút "Tắt chuyển động" của V3.6 và `prefers-reduced-motion` dừng **cả ba mood mới**. Có 2 kiểm riêng cho việc này.
- Trên trang Tiến độ, khi dữ liệu còn ít, LAC tò mò xuất hiện cạnh câu "LAC cần thêm dữ liệu".

### 3.6 Câu nhắc nghỉ và lời thoại
- **Câu nhắc nghỉ** dùng nguyên văn câu ở "Góc nghỉ nhỏ của bạn" trong V3.6: "Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!". Câu này hiện khi LAC chuyển sang nghỉ sau một lượt ôn. Có kiểm so từng ký tự với V3.6.
- Khi không có gì đến hạn, dùng câu đã có trong PHASE6_UX_PROPOSAL §1: "Hôm nay nghỉ cũng được, kho kiến thức vẫn ở đây chờ bạn."
- V1 từng dùng vài biến thể tự viết; V2 bỏ hết các biến thể này.
- **Cần PO xác nhận:** "câu nhắc nghỉ đã chốt" được hiểu là câu trong V3.6 (xem §6, câu hỏi 1).

### 3.7 Session Summary
- Không đổi hành vi: không tự mở, không phát lời thoại, chỉ có chấm nhỏ trên tab "Bây giờ" và dòng "Phiên vừa rồi đã sẵn sàng để xem."
- Có thêm: mỗi phiên có ID riêng (QA-UX-04); mục Chờ bổ sung trong tóm tắt có nhãn.

### 3.8 Tiến độ
- Giữ **thanh tiến độ xếp chồng nằm ngang** (có kiểm). Thêm đoạn "Chờ bổ sung" màu tím.
- Nhận xét học tập không tính vào ôn và ghi riêng một dòng.
- 4 ô số: Tổng số mục, Lượt ôn 6 tuần, Đến hạn hôm nay, Chờ bổ sung.
- Màu "Chờ bổ sung": sáng `#9b6fe0`, tối `#a77ff0`. Đã chạy `validate_palette` với hai màu kề:
  - sáng: ΔE thường 18,5, mù màu 16,9;
  - tối (trên nền `#1c2940`): ΔE thường 18,4, mù màu 15,5; tương phản ≥ 3:1.
  - Màu "Lưu trữ" xám `#a3acb9` có sẵn từ V1 vẫn dưới 3:1 trên nền sáng. Đã bù bằng chú giải có số và "Xem dạng bảng".

### 3.9 Smart Review — 6 chế độ (tab "Ôn" của side panel)
Mỗi chế độ có huy hiệu rõ ràng: **"Dùng thử được"** (chạy thật trong prototype bằng dữ liệu minh hoạ) hoặc **"Concept — chưa hoạt động"**.

| # | Chế độ | Trạng thái | Cách chạy trong prototype |
|---|---|---|---|
| 1 | Flashcard từ vựng | Dùng thử được | Chỉ thẻ đến hạn và đủ nội dung, tối đa 10. Phím cách lật, 1/2/3 chấm |
| 2 | Điền từ còn thiếu | Dùng thử được | Che từ trong **câu ví dụ do chính người dùng viết** (không dùng nội dung STUDY4). Enter để kiểm tra, có gợi ý nghĩa. Thẻ đến hạn trước, thiếu thì thêm thẻ "ôn sớm" (ghi rõ số lượng) |
| 3 | Sửa lỗi sai | Dùng thử được | Lấy từ mục "Lỗi thường gặp". Chọn 1 trong 2 cách viết (phím 1/2), có giải thích |
| 4 | Nghe và đoán từ | **Concept — chưa hoạt động** | Nút vô hiệu. Không gọi `speechSynthesis`, `Audio`, `AudioContext` hay micro (có kiểm tĩnh) |
| 5 | Ghép từ và nghĩa | Dùng thử được | 4 cặp, mỗi thuật ngữ một nghĩa trong một lượt; ghép sai thì "Chưa nhớ" cho cặp đó |
| 6 | Ôn hỗn hợp 5 phút | Dùng thử được | Tối đa 10 thẻ **đến hạn**, trộn flashcard / điền từ / sửa lỗi |

- Mỗi lượt trả lời ghi vào nhật ký ôn chỉ-thêm như V1. Mục Chờ bổ sung không vào chế độ nào.
- Trang web "Ôn tập thông minh" vẫn **chỉ đọc** (phạm vi 6B không đổi): liệt kê 6 chế độ kèm huy hiệu, không có nút bắt đầu, chỉ có nút "Mở phần Ôn trong LAC Copilot".
- Không có API âm thanh, không có AI, không gọi mạng.

### 3.10 Gộp từ "V2 bước đầu" (`71f2905`)
- a11y: tương phản chế độ tối, tên truy cập thẻ và hộp thoại.
- Bàn phím: ARIA tabs (roving tabindex, ← → Home End), giữ focus khi vẽ lại, trả focus về thẻ khi đóng hộp.
- Tab side panel xuống dòng ở 280 px.
- Phiếu kiểm phím tắt `docs/phase6/WPUX_SHORTCUT_TEST_SHEET.md` và extension dò `prototypes/shortcut-probe/` (không xin quyền, không gọi mạng).
- Riêng "9 chip loại xuống dòng" trong Lưu nhanh đã được thay bằng ô chọn theo yêu cầu "không dùng hàng chip làm cách chọn loại duy nhất".

## 4. Ảnh chụp (`docs/phase6/wpux-v2/`)

| Màn hình | Sáng | Tối |
|---|---|---|
| 1 Kho tri thức | `01-kho-tri-thuc.png` | `10-kho-toi.png` |
| 2 Lưu nhanh | `02-luu-nhanh.png`, `03-da-luu.png`, `03-da-luu-cho-bo-sung.png`, `11-luu-nhanh-280.png` | `10-luu-nhanh-toi.png` |
| 3 Chi tiết | `04-chi-tiet.png`, `04b-chi-tiet-cho-bo-sung.png` | `10-chi-tiet-toi.png` |
| 4 Tóm tắt phiên | `05-tom-tat-phien.png` | `10-tom-tat-phien-toi.png` |
| 5 Ôn tập | `06-on-tap-6-che-do.png`, `06a-on-tap-6-che-do-day-du.png`, `06b-flashcard.png`, `06c-dien-tu.png`, `06d-sua-loi.png`, `06e-ghep-tu.png`, `12-on-tap-web.png` | `10-on-tap-toi.png` |
| 6 Tiến độ | `07-tien-do.png` | `10-tien-do-toi.png` |
| 7 Gợi ý / AI (concept) | `08-goi-y.png` | `10-goi-y-toi.png` |
| Side panel 280 / 400 / 600 px | `09-side-panel-280.png`, `-400`, `-600` | `09-side-panel-280-toi.png`, `-400-toi`, `-600-toi` |

- Ảnh được chụp trong lúc chạy kiểm, nên số mục, số đến hạn và số lượt ôn khác nhau giữa các ảnh.
- Ảnh `06a` tạm bỏ giới hạn chiều cao khung (chỉ khi chụp) để thấy đủ 6 chế độ.

## 5. Kết quả kiểm thử (đã chạy thật, 2026-12-18)

Lệnh: `AXE_CORE=…/axe-core/axe.min.js node frontend/check-prototype6.mjs docs/phase6/wpux-v2` → **118/118 kiểm đạt, 0 bỏ qua.** Chi tiết ở `docs/phase6/wpux-v2/check-results.json`.

| Nhóm | Số kiểm | Kết quả |
|---|---|---|
| 47 kiểm của V1, giữ nguyên ID; 9 kiểm đổi cách đo (§5.1) | 47 | đạt; có thêm 1 kiểm đối chiếu đủ 47 ID với `docs/phase6/wpux/check-results.json` |
| Hồi quy QA-UX-01…05 | 23 | đạt |
| UI/UX, Smart Review, mascot, a11y, bàn phím, bố cục, extension dò | 48 | đạt |

Các yêu cầu ở mục D của brief:

| Yêu cầu | Kết quả |
|---|---|
| Chạy lại 47 kiểm V1 | 47/47 đạt (9 kiểm đổi cách đo, xem §5.1) |
| Hồi quy cho lỗi mới | 23 kiểm QA-UX, đạt |
| 280 / 400 / 600 px | 6 tab + Lưu nhanh × 3 bề rộng × sáng/tối: không tràn ngang; 280 px thấy đủ 6 tab; bộ lọc Kho xuống dòng; cửa sổ 900 px không tràn |
| Sáng / tối | Mỗi màn hình có ảnh tối; bảng màu tối được áp dụng; axe chạy cả hai chế độ |
| Bàn phím, focus | ARIA tabs, Enter trên chip giữ focus, Esc đóng, focus trở về thẻ, phím cách/1/2/3 (flashcard), 1/2 (sửa lỗi), Enter (điền từ), viền focus ≥ 2 px trên chip |
| Reduced motion | `reducedMotion: 'reduce'` → LAC đứng yên ở 6 mood; nút "Tắt chuyển động" dừng cả mood mới |
| Khả năng đọc | Không có chữ < 11 px trên 7 màn hình (nhãn "khung minh hoạ" tăng từ 10 lên 11 px) |
| a11y tự động | axe-core 4.14.1 (WCAG 2.x A/AA): **0 vi phạm** trên 38 trạng thái (19 trạng thái × sáng/tối) |
| Không có request mạng | 0 request ra ngoài `file:`/`data:` (chặn và ghi lại mọi request); mã không chứa `fetch`, XHR, WebSocket, URL, `localStorage`, API âm thanh |
| Baseline V3.6 | SHA không đổi |

axe-core không phải phụ thuộc của repo. Bản dùng để kiểm được cài ở thư mục tạm của phiên, đường dẫn truyền qua biến môi trường `AXE_CORE`.

### 5.1 Kiểm V1 đổi cách đo
Danh sách này cũng được ghi trong `check-results.json`, khoá `adjustedV1Checks`.

| Kiểm V1 | Thay đổi |
|---|---|
| Chi tiết dạng chỉ đọc trên dashboard | Tìm câu "Trang web chỉ để xem" (nhãn "V3.8 chỉ đọc" đã bỏ); thêm điều kiện không có nút Xoá |
| Đoán loại theo luật (take over → Phrasal verb) | Đọc giá trị ô chọn Loại thay cho chip |
| K2 Lưu nhanh ≤ 3 thao tác | Đọc qua `p6.metrics()` vì số đo đã rời giao diện |
| Xoá có hộp xác nhận nêu phạm vi đồng bộ | Tìm "các thiết bị khác" thay cho "bia mộ" |
| UX-2.5 Smart Review | Thêm điều kiện có nút "Bắt đầu Flashcard" |
| E0 tạo gợi ý / Mục bị từ chối không được gợi ý lại | Nút đổi tên "Gợi ý theo luật" → "Tìm gợi ý" |
| Ít dữ liệu → "LAC cần thêm dữ liệu" | Nút quay lại đổi tên "Đủ dữ liệu" → "Đã học 6 tuần" |
| UX-5 side panel không tràn ngang | Mở rộng: 6 tab + Lưu nhanh × 3 bề rộng × sáng/tối |

## 6. Giới hạn còn lại và câu hỏi cho PO

**Giới hạn**
1. Đây là prototype: dữ liệu nằm trong bộ nhớ trang, tải lại thì mất. Hành vi đồng bộ, xoá, đồng ý chỉ được mô tả bằng chữ, không được thực thi.
2. Luật QA-UX-05 dựa vào danh sách từ, nên ưu tiên bỏ sót hơn báo nhầm (§2). Các luật E0 khác giữ như V1.
3. "Điền từ" tìm từ trong câu ví dụ bằng so khớp chữ và gốc từ đơn giản. Mục không có câu ví dụ, hoặc câu không chứa từ, thì không vào chế độ này.
4. "Nghe và đoán từ" chỉ là concept. Chưa chọn công nghệ giọng đọc; nếu sau này dùng giọng đọc của trình duyệt hay dịch vụ ngoài thì cần quyết định riêng về chi phí và quyền riêng tư.
5. Chỉ kiểm trên Chromium (Playwright) trên Linux. Chưa thử Firefox/Safari, chưa thử trình đọc màn hình thật. axe không thay được kiểm thủ công.
6. Phím tắt `Alt+Shift+L` vẫn **chưa chốt**: extension dò chỉ chứng minh Chrome gán được phím trên hồ sơ sạch. Người dùng cần chạy phiếu kiểm trên máy thật trước WP3.
7. Mood mới là CSS ghép mặt và keyframe có sẵn. `oops` dùng `lacWiggle` (vốn dùng cho ăng-ten) trên toàn thân; nên xem trực tiếp xem có hợp không.
8. Màu "Lưu trữ" xám dưới 3:1 trên nền sáng (có từ V1); đã bù bằng chú giải có số và dạng bảng.

**Câu hỏi cần PO quyết**
1. "Câu nhắc nghỉ đã chốt" có đúng là câu trong V3.6 ("Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!") không? Câu "Hôm nay nghỉ cũng được…" chỉ dùng khi không có gì đến hạn.
2. Các chế độ luyện (Điền từ, Sửa lỗi, Ghép) có được thêm thẻ **chưa đến hạn** ("ôn sớm") hay chỉ dùng thẻ đến hạn? V2 cho phép, có ghi số thẻ ôn sớm. Flashcard và Ôn hỗn hợp chỉ dùng thẻ đến hạn.
3. Có giữ chế độ "Nghe và đoán từ" trong lộ trình 6B không, hay để sang phase sau (cần quyết định về giọng đọc)?

## 7. Những gì **không** làm
- Không merge hay tạo PR; không force push; không đụng `origin/codex/independent-support`.
- Không bắt đầu WP1, không viết mã production 6B, không sửa extension hay `frontend/src`.
- Không chạy migration, không deploy, không đổi secret hay cấu hình Supabase; không gọi dịch vụ ngoài nào.
- Không sửa V3.6; không sửa file V1 đã duyệt (đã khôi phục về `18237b2`).
