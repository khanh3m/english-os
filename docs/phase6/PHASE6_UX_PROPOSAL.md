# Phase 6 — Đề xuất UI/UX

> Đã cập nhật theo quyết định UX của PO (Phase 6A review, 2026-12-17) — xem §5.
> Giữ nguyên design system đã duyệt: shell, card, bảng màu, font, mascot LAC và animation của V3.6, cùng side panel 280–600 px của LAC Copilot.
> Baseline `english-os-v3.6-animated-lac.html` **không sửa**. Trang dashboard mới dựng qua `frontend/src` thành file **V3.8 Connected**.
> Bản này là wireframe bằng chữ; prototype HTML tương tác làm ở **WP-UX** (`docs/phase6/WPUX_PROTOTYPE_PLAN.md`).

## 1. Giọng điệu LAC

- Thân thiện, thư giãn, không phán xét. Ví dụ: "Lưu lại rồi nè! Mai mình ôn nhẹ 1 phút nhé 🌱"; "Hôm nay nghỉ cũng được, kho kiến thức vẫn ở đây chờ bạn."
- Không đếm ngược, không "bạn đã bỏ lỡ", không xếp hạng, không streak gây áp lực.
- Animation của LAC (đã có `lacAnimationController`): vui khi lưu, gật đầu khi ôn đúng, động viên khi "Chưa nhớ". Không thêm animation mới ngoài bộ hiện có.

## 2. Màn hình

### 2.1 Quick Capture (extension, P0) — **chỉ nhập thủ công** (Q2)

- **Mở bằng:**
  - nút "＋ Lưu nhanh" cố định ở side panel;
  - phím tắt mở form **trống** (đề xuất `Alt+Shift+L`, chỉ gán sau khi qua kiểm xung đột §3.1).
- **Không có ở 6B:** menu chuột phải theo vùng chọn; điền sẵn từ vùng bôi đen; đọc nội dung trang STUDY4. Lý do: chưa xác minh quyền sử dụng nội dung STUDY4.
- **Form một màn hình:**
  - Ô **Thuật ngữ** (người dùng tự gõ).
  - Chip **Loại** (9 nhóm UI; "Từ vựng" có kiểu con "Paraphrase"). Đoán sẵn bằng luật trên chính chữ người dùng gõ, ví dụ có `sb/sth` → Idiom/Phrasal verb.
  - Ô **Từ loại / nghĩa này** (tuỳ chọn, dùng để phân biệt nghĩa — `senseKey`).
  - Ô **Nghĩa/ghi chú** (tuỳ chọn).
  - Ô **Ví dụ của bạn** (tuỳ chọn; placeholder "Viết một câu của riêng bạn…"). Trên trang STUDY4, dưới ô có nhắc nhỏ: "Đừng chép câu hỏi, đáp án hay transcript nhé — câu của bạn là tốt nhất."
  - Công tắc "Gắn vào phiên đang học" (mặc định bật nếu có phiên).
- **Lưu** = Enter. Kết quả kiểm trùng (Architecture §4):
  - trùng mục → thẻ mục cũ + "Mở để bổ sung";
  - cùng thuật ngữ, nghĩa khác → "Bạn đã có nghĩa: … — lưu thành nghĩa mới?" (mặc định cho lưu);
  - khác loại / gần trùng → dòng gợi ý nhẹ, không chặn.
- **Mục tiêu:** ≤ 3 thao tác, trung vị ≤ 10 giây.

### 2.2 Knowledge Bank (extension tab "Kho" + V3.8 trang "Kho tri thức", **chỉ đọc** ở V3.8)

- **Đầu trang:** ô tìm kiếm; chip lọc 9 nhóm (có số đếm); lọc nâng cao: trạng thái học, mức, nguồn "Bạn viết / Gợi ý tự động (đã duyệt) / Nhập file", tag, phiên/bài thi, khoảng ngày.
- **Danh sách thẻ:** thuật ngữ (+ nhãn nghĩa nếu có nhiều nghĩa), nhóm (màu theo bảng màu tab của V3.6), nghĩa ngắn; thanh mức 0–5; biểu tượng nguồn (✍️ bạn / 🔧 gợi ý tự động đã duyệt / 📥 nhập); nhãn "đến hạn ôn".
- **Sắp xếp:** mới nhất, đến hạn, A–Z, mức thấp nhất.
- **V3.8:** layout lưới card như trang "Vocabulary Bank" của V3.6; không có nút sửa/xoá/thêm (Q1). Nhãn "dữ liệu mẫu" chỉ gỡ ở trang đã nối dữ liệu thật.

### 2.3 Knowledge Detail

- Tiêu đề, nhóm, nút sửa (chỉ ở extension).
- Trường theo loại: Từ vựng = nghĩa, từ loại, IPA (tuỳ chọn); Ngữ pháp = cấu trúc, giải thích; Lỗi thường gặp = Sai → Đúng + vì sao; …
- **"Các nghĩa khác của từ này"** (cùng thuật ngữ, khác `senseKey`).
- **"Ví dụ của bạn"**, với nhãn nguồn ngữ cảnh.
- **Nguồn gốc:** "Bạn tạo ngày …, từ phiên *Mock Test A – Part 5*"; với mục từ gợi ý: "🔧 Gợi ý tự động theo luật, bạn đã duyệt ngày …" — **không** hiện % độ tin cậy.
- **Học tập:** trạng thái, mức, lần ôn gần nhất, lần ôn tới; "Ôn ngay", "Đánh dấu đã thuộc", "Lưu trữ".
- **Liên quan:** cùng tag, cùng phiên.
- **Xoá:** hộp xác nhận nói rõ phạm vi (máy này; nếu đang đồng bộ thì máy chủ và thiết bị khác qua bia mộ).

### 2.4 Session Learning Summary (extension) — **thông báo nhẹ**

- Khi phiên kết thúc: chỉ hiện **chấm nhỏ** trên tab "Bây giờ" và một dòng "Phiên vừa rồi đã sẵn sàng để xem". **Không** tự mở side panel, không popup, không âm thanh, không animation lớn.
- Khi người dùng mở: thẻ "Phiên vừa rồi" gồm thời lượng (hoặc "—"), kết quả nếu có (đúng/sai/bỏ qua của STUDY4, **không** quy đổi điểm), số câu đánh dấu cần ôn, "Bạn đã lưu N mục trong phiên này".
- N = 0 → LAC hỏi nhẹ: "Có điều gì bạn muốn nhớ từ bài này không?" + nút Quick Capture. Bỏ qua một chạm; chấm tự tắt.
- Không có câu nhận xét năng lực (PRD §6).

### 2.5 Gợi ý chờ duyệt (E0, 6C) và AI Extraction Review (chỉ **concept**)

- **E0 (sẽ làm):** ô "Dán ghi chú / câu của bạn" (≤ 4000 ký tự) → bộ luật trên máy đề xuất thuật ngữ, collocation, mẫu lỗi. Danh sách đề xuất có checkbox, nhóm, thuật ngữ, lý do ngắn, tín hiệu "Gợi ý chắc hơn / Cần bạn xem kỹ" (không %), nhãn "Đã có trong kho". Hành động: Chấp nhận / Sửa / Từ chối; "Chấp nhận đã chọn". Bản nháp và mục bị từ chối ở lại trên máy.
- **AI mô hình (E1/E2): chỉ concept trong prototype**, gắn băng rôn "Ý tưởng — chưa hoạt động, không có AI thật". Không có nút gọi dịch vụ nào.
- Ẩn toàn bộ khi bật "Ẩn mọi tính năng AI / gợi ý tự động" (§2.9).

### 2.6 Search & Filter

- Tìm theo tiền tố trên `title`, `fields.meaning`, `note`, `tags`, chạy cục bộ trên IndexedDB; bỏ dấu tiếng Việt khi so khớp ("nghia" khớp "nghĩa").
- Lưu bộ lọc gần nhất. Bộ lọc nhanh: "Đến hạn hôm nay", "Mới tuần này", "Lỗi sai của tôi".

### 2.7 Knowledge Progress (extension tab "Tiến độ kho" + V3.8, chỉ đọc)

- Vòng tròn theo trạng thái; cột chồng theo tuần (mục mới, lượt ôn); phân bố theo nhóm; "Đến hạn 7 ngày tới".
- Chỉ số liệu mô tả: "Tuần này bạn thêm 12 mục, ôn 30 lượt."
- **Chưa đủ dữ liệu** (dưới ngưỡng PRD §6: < 3 tuần hoạt động hoặc < 20 lượt ôn): không có câu nhận xét xu hướng; LAC nói "Mình cần thêm vài tuần dữ liệu để nhận xét nhé". Không bao giờ có điểm TOEIC dự đoán hay "điểm yếu".

### 2.8 Ôn tập nhẹ — "Ôn 5 phút với LAC" (Smart Review)

- Thẻ lật (mặt trước thuật ngữ, mặt sau nghĩa + ví dụ của bạn); 3 nút "Chưa nhớ / Hơi nhớ / Nhớ rồi".
- Dừng lúc nào cũng được; mỗi lượt lưu ngay (nhật ký ôn chỉ-thêm).
- Bản dashboard dùng lại khung "AI Training Center" của V3.6, thay câu hỏi mẫu bằng mục đến hạn thật — **chỉ xem** ở V3.8 6B (ôn diễn ra trong extension).

### 2.9 Cài đặt mới

- "Ẩn mọi tính năng AI / gợi ý tự động" — khi bật: ẩn §2.5; nhãn 🔧 vẫn hiện trên mục đã duyệt (minh bạch nguồn gốc) nhưng không còn nút hay hàng chờ nào.
- "Thông báo tóm tắt phiên": Bật (chấm nhỏ) / Tắt.

## 3. Trạng thái và khả năng tiếp cận

- **Trạng thái:** rỗng (LAC mời "lưu mục đầu tiên"); đang tải (skeleton); ngoại tuyến (chấm cam "đang lưu trên máy"); lỗi đồng bộ (liên kết tới "Dữ liệu → Đồng bộ").
- **Tiếp cận:** điều hướng bằng bàn phím trong Quick Capture và ôn tập; `aria-label` tiếng Việt; tương phản theo bảng màu hiện có; side panel kiểm ở 280 / 400 / 600 px.

### 3.1 Kiểm xung đột phím tắt (yêu cầu của PO)

Chrome không gán `suggested_key` nếu trùng phím tắt của trình duyệt hoặc extension khác; người dùng luôn đổi được ở `chrome://extensions/shortcuts`. Vẫn cần kiểm vì xung đột có thể đến từ hệ điều hành hoặc bộ gõ tiếng Việt.

| Môi trường cần kiểm | Điểm cần xác minh (**chưa kiểm** — làm ở WP-UX/WP3 trên máy thật) |
|---|---|
| Chrome trên Windows | Danh sách phím tắt Alt+Shift+… chính thức của Chrome (đối chiếu trang trợ giúp của Google tại thời điểm kiểm) |
| Windows có nhiều ngôn ngữ nhập | Tổ hợp Left Alt+Shift có thể chuyển ngôn ngữ bàn phím — kiểm xem nhấn Alt+Shift+L có làm đổi ngôn ngữ ngoài ý muốn không |
| Bộ gõ tiếng Việt (Unikey, EVKey, OpenKey) | Phím tắt bật/tắt tiếng Việt và chuyển bảng mã do người dùng cấu hình |
| macOS | Option+Shift+L sinh ký tự đặc biệt trong ô nhập; kiểm phím tắt extension có bị ô nhập "nuốt" không; cân nhắc khoá `mac` riêng |
| Trang STUDY4 | Phím tắt của chính trang (nếu có) khi đang làm bài |

**Quy tắc quyết định:** nếu một kiểm thất bại → **không** đặt `suggested_key`; onboarding mời người dùng tự chọn phím. Phương án dự phòng để thử: `Alt+Shift+K`, `Ctrl+Shift+Y` (qua cùng ma trận). Kết quả ghi vào báo cáo WP3.

## 4. Nguyên tắc cho prototype WP-UX

- Dựa trên baseline V3.6: dùng lại shell, card, màu, font, mascot, animation. Không thiết kế lại toàn app.
- Không kết nối cloud; mọi dữ liệu là **dữ liệu demo có nhãn** ("Dữ liệu minh hoạ").
- Không giả lập AI thật; concept AI có băng rôn "chưa hoạt động".
- Mỗi lần cập nhật gửi **đầy đủ file HTML**.

## 5. Quyết định UX của PO (2026-12-17)

| Câu hỏi cũ | Quyết định | Đã áp dụng ở |
|---|---|---|
| Phím tắt mặc định | Có thể đề xuất `Alt+Shift+L`, phải kiểm xung đột | §2.1, §3.1 |
| Session Summary tự bật? | Chỉ thông báo nhẹ, không tự bật | §2.4 |
| Ẩn mọi tính năng AI? | Cho phép | §2.5, §2.9 |
| Design system | Giữ nguyên design system, mascot, animation, baseline V3.6 | đầu tài liệu, §4 |
| Đánh giá năng lực | Không khi chưa đủ dữ liệu | §2.7 |

## 6. Kết quả WP-UX (prototype V1 → V2, 2026-12-18)

Nguồn: V1 `prototypes/english-os-phase6-knowledge-prototype.html` + `docs/phase6/WPUX_REPORT.md`; V2 `prototypes/english-os-phase6-knowledge-prototype-v2.html` + `docs/phase6/WPUX_V2_REPORT.md` (PO **nghiệm thu V2** ngày 2026-12-18; ba câu hỏi mở ở §6 của báo cáo V2 tạm theo phương án V2). PO duyệt V1 ngày 2026-12-18 nhưng không nêu góp ý riêng, nên các điểm lệch V1 đã liệt kê được coi là chấp nhận. Mục nào cần đổi, PO ghi ở vòng duyệt V2.

| Chủ đề | Quyết định đưa vào WP1–WP8 | Thay cho / bổ sung |
|---|---|---|
| Gợi ý chờ duyệt (E0) | Duyệt gợi ý ở **tab "Gợi ý" của side panel**; V3.8 không có nút ghi | §2.5 (trước đặt trên trang Kho tri thức) |
| Ôn 5 phút | Ôn tương tác ở **tab "Ôn" của side panel**; trang "Ôn tập thông minh" của V3.8 chỉ hiện lịch đến hạn | §2.8 |
| Biểu đồ trạng thái | **Thanh xếp chồng ngang** + chú giải + "Xem dạng bảng"; thang một sắc độ đã kiểm (sáng `#84b9f3 #519ced #2370cd #0f4a96`, tối `#1b64be #338ced #6aabf1 #9dc8f7`, Lưu trữ xám) | §2.7 (trước là vòng) |
| Nhãn menu | "Tiến độ kho" thay "Tiến độ & năng lực" (nhãn V3.8 chốt ở WP7) | §2.7 |
| Side panel 280 px | Thanh tab **xuống dòng**, không cuộn khuất tab nào | §3 |
| Chọn loại trong Lưu nhanh | **Ô chọn 10 loại** kèm dòng "LAC đoán theo chữ bạn gõ" (V2 theo yêu cầu PO; thay hàng chip) | §2.1 |
| Bàn phím | Thanh tab theo mẫu ARIA tabs (roving tabindex; ← → Home End); giữ focus khi vẽ lại; đóng hộp thì focus về thẻ vừa mở; Esc đóng; phím cách / 1 / 2 / 3 trong Ôn | §3 |
| Tiếp cận | Mỗi màn chạy axe-core (WCAG A/AA) cả sáng lẫn tối, 0 vi phạm là điều kiện xong của WP liên quan | §3, Acceptance |
| Phím tắt | Chưa chốt. Phiếu kiểm `docs/phase6/WPUX_SHORTCUT_TEST_SHEET.md` + extension dò `prototypes/shortcut-probe/`; người dùng chạy trên máy thật trước WP3 | §3.1 |
| Ghi chú kỹ thuật cho WP7 | V3.6 có hàm toàn cục `performance()` đè `window.performance`, và lớp `.bar` (`height:8px`). Mã V3.8 không được dùng `performance.now()` và không đặt tên lớp trùng | — |
| Trạng thái "Chờ bổ sung" (V2, QA-UX-02) | Mục thiếu nội dung ôn theo loại (`REVIEW_SPEC`) → **Chờ bổ sung**: không vào hàng ôn, không có flashcard mặt sau trống, có "Bổ sung ngay". Màu tím (sáng `#9b6fe0`, tối `#a77ff0`, đã kiểm validate_palette) | §2.1, §2.3, §2.7, §2.8 |
| Kho (V2) | Ô chọn "Loại" có số đếm; chip bật/tắt "Đến hạn hôm nay" (lọc thật, QA-UX-01) và "Chờ bổ sung"; "Lọc thêm" (trạng thái, nguồn, tag, phiên); sắp xếp riêng; thẻ chỉ một nhãn trạng thái | §2.2, §2.6 |
| Lưu nhanh (V2) | 3 trường thiết yếu (Thuật ngữ, Loại, Nghĩa); "Thêm chi tiết" thu gọn (từ loại, ví dụ, phiên); lời thoại "LAC cất vào kho rồi nè! 🌱" | §2.1 |
| Gợi ý (V2, QA-UX-03/05) | Kiểm hợp lệ và trùng **tại lúc chấp nhận** (kể cả sau khi sửa, duyệt hàng loạt); luật "look forward to" chỉ báo với động từ nguyên mẫu rõ ràng | §2.5 |
| Phiên học (V2, QA-UX-04) | Mỗi phiên một ID riêng; tóm tắt chỉ liệt kê mục của phiên đó | §2.4 |
| Smart Review (V2) | 6 chế độ ở tab "Ôn": Flashcard, Điền từ, Sửa lỗi, Ghép từ–nghĩa, Ôn hỗn hợp 5 phút (dùng thử được); **Nghe và đoán từ = concept** (không gọi API âm thanh). Web vẫn chỉ đọc | §2.8 |
| Mascot (V2) | Thêm mood `cheer` / `oops` / `curious` chỉ bằng mặt + keyframe có sẵn của V3.6; tắt được bằng nút V3.6 và reduced motion | §1 |
| Câu nhắc nghỉ (V2) | Dùng nguyên văn câu "Góc nghỉ" của V3.6 — **chờ PO xác nhận** cách hiểu "câu đã chốt" | §1 |
| Nhãn kỹ thuật (V2) | Không hiện mã luật, tên phiên bản, thuật ngữ nội bộ, số đo QA trên giao diện người dùng; số đo nằm ở Cài đặt → "Dành cho người duyệt prototype" | §2.9 |
