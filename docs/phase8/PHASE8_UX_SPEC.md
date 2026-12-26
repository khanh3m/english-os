# Phase 08 — Trải nghiệm Daily Discovery

Ngày 2026-12-26 · Wireframe bằng chữ. Dùng lại card, màu, font và hoạt ảnh LAC của V3.6.

## 1. Tinh thần

Giống mở một cuốn tạp chí nhỏ cuối ngày. Một bài đọc, một bài nghe, làm một trong hai cũng tốt.

- Không streak, không đếm ngược, không "bạn đã bỏ lỡ", không chấm đỏ.
- Thời lượng là gợi ý, không phải chỉ tiêu.
- Không ghi "AI chọn". Đổi nhãn "✦ AI chọn cho tôi" thành "✦ LAC gợi ý", vì đây là luật.

## 2. Màn chính

```
Daily Discovery                         Danh sách ngày 26/12
┌──────────────────────────────────────────────────────┐
│ (Animated LAC) Tối nay mình khám phá gì nhỉ?          │
│                Đọc một chút, hoặc chỉ nghe thôi cũng ổn│
└──────────────────────────────────────────────────────┘
┌ ĐỌC · Marketing ───────────┐ ┌ NGHE · Khoa học ──────────┐
│ [bìa chủ đề]               │ │ [bìa chủ đề]              │
│ Tiêu đề bài gốc (tiếng Anh)│ │ Tiêu đề bài nghe          │
│ The Conversation · hôm qua │ │ VOA · thời lượng chưa rõ  │
│ Vì bạn chọn Marketing      │ │ Hợp để shadowing          │
│ [Mở bài đọc ↗] [Đổi bài ↻] │ │ [Mở bài nghe ↗] [Đổi ↻]   │
│ ☐ Đã đọc    ♡ Để sau   ⋯   │ │ ☐ Đã nghe   ♡ Để sau   ⋯  │
└────────────────────────────┘ └───────────────────────────┘
┌ Gặp từ hay? ─────────────────────────────────────────┐
│ Mở LAC Copilot cạnh trang báo, bấm ＋ Lưu nhanh.      │
└──────────────────────────────────────────────────────┘
▸ Cách luyện (5–15 phút)      ▸ Sở thích      ▸ Đã lưu
```

"⋯" gồm: Ẩn bài này · Báo link hỏng (ẩn trên máy, không gửi đi) · Nguồn và giấy phép. Màn hẹp xếp một cột, bài đọc trước.

"Sở thích" là phần cài đặt hiện có, thu gọn sau lần đầu. Lần đầu mở, LAC hỏi một câu: "Bạn thích chủ đề nào?" kèm 6 chip và nút "Để LAC chọn".

## 3. LAC

| Lúc | Biểu cảm có sẵn | Lời |
|---|---|---|
| Mở trang | Bình thường | "Tối nay mình khám phá gì nhỉ?" |
| Đổi bài | Suy nghĩ | "Để mình tìm bài khác nha." |
| Đánh dấu xong | Vui | "Hay quá! Có từ nào muốn giữ lại không?" |
| Danh sách cũ | Buồn ngủ | "Hôm nay chưa có bài mới. Đây là bài hay từ 25/12." |
| Không làm gì | Không nhắc | — |

Không thêm hoạt ảnh mới. Tôn trọng `prefers-reduced-motion`.

## 4. Cách luyện

**Reading, khoảng 10 phút.** Đọc lướt tiêu đề và đoạn đầu → đọc hết, chưa tra từ → tìm một câu trả lời "bài này nói gì?" → chọn tối đa 3 cụm từ muốn giữ.

**Listening, khoảng 5–10 phút.** Nghe một lần không nhìn chữ → tự nói ý chính → nghe lại có chữ hoặc phụ đề nếu nguồn có.

**Shadowing, khoảng 5 phút.** Chọn đoạn 30–60 giây → nghe một lần → nói đè theo, chú ý nhịp và nối âm → lặp 3 lần. Không ghi âm và không chấm điểm ở MVP. Chỉ gợi ý mạnh khi có chữ kèm âm thanh; nếu không, ghi "Nghe là chính, shadowing thì tuỳ bạn".

Thời lượng trên là đề xuất thiết kế, chưa đo với người học.

## 5. Lưu từ vựng

1. Đang đọc bài, bấm biểu tượng LAC Copilot để mở bảng bên.
2. Bấm "＋ Lưu nhanh", tự gõ từ, nghĩa và câu của mình.
3. Từ vào Kho và ôn theo lịch bình thường.

Nếu một phiên đề STUDY4 đang mở ở tab đang xem, Lưu nhanh có thể gắn mục vào phiên đó; người dùng bỏ chọn được. Hướng dẫn nhắc: tự viết câu của mình, không cần chép câu trong báo.

Trang web không có nút "Lưu vào Kho", vì web chỉ đọc (Q1). Nút trông như lưu được mà không lưu sẽ gây hiểu nhầm.

## 6. Trạng thái

| Trạng thái | Hiện gì |
|---|---|
| Đang tải | Khung chờ, không chặn phần Đã lưu |
| Mất mạng | Danh sách đã tải và ngày của nó |
| Chủ đề không có bài mới | "Chủ đề này hôm nay chưa có bài mới, đây là một bài đọc bền lâu." |
| Hết bài để đổi | "Mình hết bài trong chủ đề này rồi. Thử chủ đề khác nha?" |
| Đã tắt tính năng | Nút bật lại và giải thích trang sẽ tải gì |

## 7. Tiếp cận

Đủ thao tác bằng bàn phím; tiêu đề tiếng Anh có `lang="en"`; link ghi rõ "mở trang ngoài"; thay đổi bài được thông báo cho trình đọc màn hình; tương phản theo WCAG AA; chủ đề không phân biệt chỉ bằng màu.

## 8. Thay đổi so với giao diện đã duyệt

Cần PO đồng ý cùng D24: đưa hai thẻ bài lên trên và thu gọn phần cài đặt; đổi nhãn "AI chọn cho tôi"; thêm "Đổi bài" theo từng bài (hiện là đổi chủ đề); thêm thẻ "Gặp từ hay?". Mọi phần khác giữ nguyên.
